from __future__ import annotations

import hashlib
from dataclasses import dataclass
from pathlib import Path
from typing import List

import chromadb
from pypdf import PdfReader
from sentence_transformers import SentenceTransformer

from config import (
    CHROMA_DIR,
    COLLECTION_NAME,
    DEFAULT_CHUNK_OVERLAP,
    DEFAULT_CHUNK_SIZE,
    EMBEDDING_MODEL_NAME,
)


@dataclass
class DocumentChunk:
    chunk_id: str
    text: str
    source: str
    page: int
    chunk_index: int
    char_count: int


def extract_pages_from_file(file_path: Path) -> List[tuple[int, str]]:
    """Read text from .txt, .md, or .pdf files as (page_number, text) pairs."""
    suffix = file_path.suffix.lower()
    if suffix in {".txt", ".md"}:
        content = file_path.read_text(encoding="utf-8", errors="ignore").strip()
        return [(1, content)] if content else []

    if suffix == ".pdf":
        reader = PdfReader(str(file_path))
        pages: List[tuple[int, str]] = []
        for idx, page in enumerate(reader.pages, start=1):
            text = (page.extract_text() or "").strip()
            if text:
                pages.append((idx, text))
        return pages

    raise ValueError(f"Unsupported file format '{suffix}'. Use .txt, .md, or .pdf.")


def split_text_into_chunks(
    text: str,
    chunk_size: int = DEFAULT_CHUNK_SIZE,
    overlap: int = DEFAULT_CHUNK_OVERLAP,
) -> List[str]:
    """Split text into overlapping chunks, snapping to sentence/word boundaries when possible."""
    cleaned = " ".join(text.split())
    if not cleaned:
        return []

    if overlap >= chunk_size:
        raise ValueError("chunk_overlap must be smaller than chunk_size.")

    chunks: List[str] = []
    start = 0
    total_len = len(cleaned)

    while start < total_len:
        end = min(start + chunk_size, total_len)

        # Snap to the nearest sentence or whitespace boundary in the last 20% of the window
        if end < total_len:
            search_floor = start + int(chunk_size * 0.8)
            boundary = max(
                cleaned.rfind(". ", search_floor, end),
                cleaned.rfind("? ", search_floor, end),
                cleaned.rfind("! ", search_floor, end),
            )
            if boundary != -1:
                end = boundary + 1
            else:
                space_idx = cleaned.rfind(" ", search_floor, end)
                if space_idx != -1:
                    end = space_idx

        segment = cleaned[start:end].strip()
        if segment:
            chunks.append(segment)

        if end >= total_len:
            break
        start = max(end - overlap, start + 1)

    return chunks


def get_chroma_collection() -> chromadb.Collection:
    """Open or create a persistent ChromaDB collection configured with cosine similarity."""
    client = chromadb.PersistentClient(path=CHROMA_DIR)
    return client.get_or_create_collection(
        name=COLLECTION_NAME,
        metadata={"hnsw:space": "cosine"},
    )


def ingest_file(
    path_str: str,
    chunk_size: int = DEFAULT_CHUNK_SIZE,
    overlap: int = DEFAULT_CHUNK_OVERLAP,
) -> dict:
    """Parse a file, generate Sentence-Transformer embeddings, and upsert into ChromaDB."""
    file_path = Path(path_str).expanduser().resolve()
    if not file_path.exists():
        raise FileNotFoundError(f"File not found: {file_path}")

    pages = extract_pages_from_file(file_path)
    if not pages:
        raise ValueError(f"No readable text extracted from {file_path.name}")

    chunks: List[DocumentChunk] = []
    running_index = 0
    for page_num, page_text in pages:
        for piece in split_text_into_chunks(page_text, chunk_size=chunk_size, overlap=overlap):
            digest = hashlib.sha256(
                f"{file_path.name}:{page_num}:{running_index}:{piece}".encode("utf-8")
            ).hexdigest()[:16]
            chunks.append(
                DocumentChunk(
                    chunk_id=f"{file_path.stem}_{digest}",
                    text=piece,
                    source=file_path.name,
                    page=page_num,
                    chunk_index=running_index,
                    char_count=len(piece),
                )
            )
            running_index += 1

    embedder = SentenceTransformer(EMBEDDING_MODEL_NAME)
    embeddings = embedder.encode(
        [c.text for c in chunks],
        normalize_embeddings=True,
        show_progress_bar=False,
    ).tolist()

    collection = get_chroma_collection()
    collection.upsert(
        ids=[c.chunk_id for c in chunks],
        documents=[c.text for c in chunks],
        embeddings=embeddings,
        metadatas=[
            {
                "source": c.source,
                "page": c.page,
                "chunk_index": c.chunk_index,
                "char_count": c.char_count,
            }
            for c in chunks
        ],
    )

    return {
        "file": file_path.name,
        "pages": len(pages),
        "chunks_indexed": len(chunks),
        "collection_total": collection.count(),
    }

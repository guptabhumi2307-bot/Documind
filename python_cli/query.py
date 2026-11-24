from __future__ import annotations

import os
import time
from dataclasses import dataclass
from typing import List

from google import genai
from google.genai import types
from sentence_transformers import SentenceTransformer

from config import DEFAULT_TOP_K, EMBEDDING_MODEL_NAME, LLM_MODEL_NAME
from ingest import get_chroma_collection
from telemetry import RequestRecord, record_telemetry


@dataclass
class RetrievedChunk:
    chunk_id: str
    text: str
    source: str
    page: int
    chunk_index: int
    similarity: float


@dataclass
class RagResponse:
    answer: str
    chunks: List[RetrievedChunk]
    telemetry: RequestRecord


_EMBEDDER_CACHE: SentenceTransformer | None = None


def _get_embedder() -> SentenceTransformer:
    global _EMBEDDER_CACHE
    if _EMBEDDER_CACHE is None:
        _EMBEDDER_CACHE = SentenceTransformer(EMBEDDING_MODEL_NAME)
    return _EMBEDDER_CACHE


def retrieve_top_chunks(question: str, top_k: int = DEFAULT_TOP_K) -> tuple[List[RetrievedChunk], float]:
    """Embed the question and query ChromaDB for the closest chunks by cosine similarity."""
    t0 = time.perf_counter()
    embedder = _get_embedder()
    query_vec = embedder.encode([question], normalize_embeddings=True).tolist()

    collection = get_chroma_collection()
    if collection.count() == 0:
        raise RuntimeError("ChromaDB collection is empty. Ingest at least one document first.")

    results = collection.query(
        query_embeddings=query_vec,
        n_results=min(top_k, collection.count()),
        include=["documents", "metadatas", "distances"],
    )
    retrieval_ms = (time.perf_counter() - t0) * 1000

    ids = results["ids"][0]
    docs = results["documents"][0]
    metas = results["metadatas"][0]
    distances = results["distances"][0]

    chunks: List[RetrievedChunk] = []
    for cid, text, meta, dist in zip(ids, docs, metas, distances):
        # Chroma cosine distance = 1 - cosine_similarity
        similarity = max(0.0, min(1.0, 1.0 - float(dist)))
        chunks.append(
            RetrievedChunk(
                chunk_id=cid,
                text=text,
                source=str(meta.get("source", "unknown")),
                page=int(meta.get("page", 1)),
                chunk_index=int(meta.get("chunk_index", 0)),
                similarity=round(similarity, 4),
            )
        )
    return chunks, retrieval_ms


def ask_question(question: str, top_k: int = DEFAULT_TOP_K) -> RagResponse:
    """Run full RAG pipeline: retrieve chunks -> prompt LLM -> log latency, tokens, and cost."""
    total_start = time.perf_counter()
    chunks, retrieval_ms = retrieve_top_chunks(question, top_k=top_k)

    context_blocks = [
        f"[Source {i + 1}: {c.source}, p.{c.page}, chunk #{c.chunk_index}, sim={c.similarity:.3f}]\n{c.text}"
        for i, c in enumerate(chunks)
    ]
    context_payload = "\n\n---\n\n".join(context_blocks)

    system_instruction = (
        "You are DocuMind, a precise document Q&A assistant. "
        "Answer the user's question strictly using the provided document excerpts. "
        "Cite sources inline as [Source 1], [Source 2], etc. "
        "If the provided excerpts do not contain enough information, explicitly state what is missing."
    )

    api_key = os.getenv("GEMINI_API_KEY")
    if not api_key:
        raise EnvironmentError("GEMINI_API_KEY is not set in the environment or .env file.")

    client = genai.Client(api_key=api_key)

    llm_start = time.perf_counter()
    response = client.models.generate_content(
        model=LLM_MODEL_NAME,
        contents=f"Context excerpts:\n{context_payload}\n\nQuestion: {question}",
        config=types.GenerateContentConfig(system_instruction=system_instruction),
    )
    llm_ms = (time.perf_counter() - llm_start) * 1000
    total_ms = (time.perf_counter() - total_start) * 1000

    usage = response.usage_metadata
    prompt_tokens = int(getattr(usage, "prompt_token_count", 0) or 0)
    completion_tokens = int(getattr(usage, "candidates_token_count", 0) or 0)

    telemetry_entry = record_telemetry(
        question=question,
        model=LLM_MODEL_NAME,
        top_k=top_k,
        retrieval_ms=retrieval_ms,
        llm_ms=llm_ms,
        total_ms=total_ms,
        prompt_tokens=prompt_tokens,
        completion_tokens=completion_tokens,
    )

    return RagResponse(
        answer=response.text or "",
        chunks=chunks,
        telemetry=telemetry_entry,
    )

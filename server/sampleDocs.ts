export interface SampleDocumentDef {
  title: string;
  fileType: string;
  content: string;
}

export const SAMPLE_DOCUMENTS: SampleDocumentDef[] = [
  {
    title: "documind_architecture_spec.txt",
    fileType: "txt",
    content: `DocuMind Retrieval-Augmented Generation (RAG) Architecture Specification

1. System Purpose and Design Goals
DocuMind is a command-line document question-answering system designed to answer user questions strictly from local text and PDF files. Instead of relying on an LLM's parametric memory—which leads to hallucinations on private or recent documents—DocuMind indexes document text into a persistent local vector database and injects only the highest-scoring passages into each prompt.

2. Document Parsing and Overlapping Chunking
During ingestion, plain text (.txt, .md) files are read with UTF-8 decoding while PDF (.pdf) documents are parsed page by page using pypdf's PdfReader so every chunk preserves its exact source filename and page number. Raw page text is normalized and split into windows of 700 characters with a 120-character overlap. Overlapping windows ensure that sentences or technical definitions sitting near a split boundary are not severed across disconnected vectors.

3. Local Embeddings via Sentence-Transformers
Each chunk is converted into a 384-dimensional dense vector using the all-MiniLM-L6-v2 Sentence-Transformer model with L2 normalization enabled (normalize_embeddings=True). Because vectors are unit-normalized at ingestion time, cosine similarity reduces to a fast dot product inside ChromaDB's HNSW index.

4. Persistent Vector Storage in ChromaDB
DocuMind opens a PersistentClient pointing to ./chroma_db and stores records in the documind_chunks collection configured with hnsw:space set to cosine. Upserting deterministic SHA-256 chunk IDs guarantees idempotency: re-ingesting an unchanged file updates existing entries rather than creating duplicate chunks.

5. Grounded Retrieval and Telemetry Accounting
At query time, the user's question is embedded with the same model and compared against ChromaDB to retrieve the top-K nearest chunks (default K=4). A strict system instruction requires the LLM to cite [Source N] inline and explicitly state when retrieved passages lack the requested fact. Every request records wall-clock retrieval latency, LLM generation latency, prompt and completion token counts from usage_metadata, and approximate USD cost into logs/telemetry.jsonl.`,
  },
  {
    title: "chromadb_operations_runbook.md",
    fileType: "md",
    content: `# ChromaDB & Cost Optimization Operations Runbook

## Embedding Consistency Rule
Never query a ChromaDB collection with a different embedding model than the one used during ingestion. Changing from all-MiniLM-L6-v2 (384 dimensions) to a 768-dimensional model without rebuilding the collection causes a dimensionality mismatch exception or meaningless distance scores.

## Tuning Chunk Size and Overlap
For dense legal contracts or API specifications, smaller chunks (450 to 600 characters with 90-character overlap) improve retrieval precision because unrelated clauses do not dilute the embedding vector. For narrative whitepapers or handbooks, larger chunks (700 to 1,000 characters with 150-character overlap) preserve multi-sentence reasoning context.

## Distance vs. Similarity Conversion
ChromaDB returns cosine distance d = 1 - cosine_similarity when hnsw:space is set to cosine. A distance of 0.0 represents an exact semantic match (similarity 1.0000), while distances above 0.65 typically indicate weak topical overlap (similarity below 0.3500). DocuMind converts distance to similarity = max(0, min(1, 1 - distance)) for intuitive inspection.

## Token Budgets and Cost Control
Prompt tokens dominate RAG API expenses because top-K chunks are transmitted on every turn. Setting K=4 with 700-character chunks sends roughly 700 to 850 context tokens per query. Raising K from 4 to 12 triples input token cost without improving answer accuracy if the top 4 chunks already contain the target fact. Monitoring prompt_tokens and estimated_cost_usd in telemetry.jsonl helps teams detect oversized chunking configurations early.`,
  },
];

# DocuMind — Document Q&A using RAG

DocuMind is a Retrieval-Augmented Generation (RAG) workbench and Python CLI tool that lets you ingest text and PDF documents, split them into overlapping chunks, store dense vector embeddings, and ask grounded questions with per-request latency, token, and cost telemetry.

## Key Features
- **Document Ingestion & Smart Chunking:** Parses `.txt`, `.md`, and multi-page `.pdf` files into overlapping, sentence-aware chunks while preserving source filename and page metadata.
- **Persistent Vector Search:** Indexes normalized chunk embeddings in **ChromaDB** (with HNSW cosine similarity) in the Python CLI using local **Sentence-Transformers (`all-MiniLM-L6-v2`)**, alongside an       interactive web workbench powered by Express, React, and the Gemini API.
- **Grounded Q&A with Citations:** Retrieves the top-K most relevant chunks per question and constrains the LLM to answer strictly from retrieved context with inline `[Source N]` citations.
- **Request Telemetry & Cost Ledger:** Measures retrieval latency, LLM generation time, prompt/completion token counts, and approximate USD cost for every query.

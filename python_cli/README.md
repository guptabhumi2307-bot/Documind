# DocuMind Python CLI

Command-line RAG tool built with Python, ChromaDB, Sentence-Transformers, and the Gemini LLM API.

## Quickstart

```bash
python -m venv .venv
source .venv/bin/activate
pip install -r requirements.txt
cp .env.example .env
# Add your GEMINI_API_KEY to .env

# 1. Ingest a text or PDF document
python documind.py ingest path/to/document.pdf --chunk-size 700 --overlap 120

# 2. Ask a question
python documind.py ask "What are the key SLA guarantees?" --top-k 4

# 3. Interactive Q&A session
python documind.py chat

# 4. View recorded latency, token counts, and estimated cost
python documind.py stats
```

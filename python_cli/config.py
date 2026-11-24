import os
from pathlib import Path
from dotenv import load_dotenv

load_dotenv()

BASE_DIR = Path(__file__).resolve().parent
CHROMA_DIR = os.getenv("DOCUMIND_CHROMA_PATH", str(BASE_DIR / "chroma_db"))
COLLECTION_NAME = "documind_chunks"
TELEMETRY_LOG_PATH = BASE_DIR / "logs" / "telemetry.jsonl"

# Local embedding model powered by Sentence-Transformers (384-dimensional dense vectors)
EMBEDDING_MODEL_NAME = os.getenv("DOCUMIND_EMBED_MODEL", "all-MiniLM-L6-v2")

# Chunking defaults (character-based with overlap to preserve boundary context)
DEFAULT_CHUNK_SIZE = 700
DEFAULT_CHUNK_OVERLAP = 120
DEFAULT_TOP_K = 4

# LLM API configuration
LLM_MODEL_NAME = os.getenv("DOCUMIND_MODEL", "gemini-4-hydrogen")

# Approximate pricing per 1,000,000 tokens (USD) for cost estimation
PRICING_PER_1M_TOKENS = {
    "gemini-4-hydrogen": {"input": 0.15, "output": 0.60},
    "gemini-4-neon": {"input": 1.25, "output": 5.00},
}

from __future__ import annotations

import json
from dataclasses import asdict, dataclass
from datetime import datetime, timezone
from typing import List

from config import PRICING_PER_1M_TOKENS, TELEMETRY_LOG_PATH


@dataclass
class RequestRecord:
    timestamp: str
    question: str
    model: str
    top_k: int
    retrieval_ms: float
    llm_ms: float
    total_ms: float
    prompt_tokens: int
    completion_tokens: int
    total_tokens: int
    estimated_cost_usd: float


def estimate_cost_usd(model: str, prompt_tokens: int, completion_tokens: int) -> float:
    """Calculate approximate USD cost from token counts and configured per-1M rates."""
    rates = PRICING_PER_1M_TOKENS.get(model, {"input": 0.15, "output": 0.60})
    input_cost = (prompt_tokens / 1_000_000) * rates["input"]
    output_cost = (completion_tokens / 1_000_000) * rates["output"]
    return round(input_cost + output_cost, 8)


def record_telemetry(
    question: str,
    model: str,
    top_k: int,
    retrieval_ms: float,
    llm_ms: float,
    total_ms: float,
    prompt_tokens: int,
    completion_tokens: int,
) -> RequestRecord:
    """Append a request telemetry record to logs/telemetry.jsonl."""
    TELEMETRY_LOG_PATH.parent.mkdir(parents=True, exist_ok=True)
    total_tokens = prompt_tokens + completion_tokens
    entry = RequestRecord(
        timestamp=datetime.now(timezone.utc).isoformat(),
        question=question,
        model=model,
        top_k=top_k,
        retrieval_ms=round(retrieval_ms, 2),
        llm_ms=round(llm_ms, 2),
        total_ms=round(total_ms, 2),
        prompt_tokens=prompt_tokens,
        completion_tokens=completion_tokens,
        total_tokens=total_tokens,
        estimated_cost_usd=estimate_cost_usd(model, prompt_tokens, completion_tokens),
    )
    with TELEMETRY_LOG_PATH.open("a", encoding="utf-8") as fh:
        fh.write(json.dumps(asdict(entry)) + "\n")
    return entry


def load_telemetry_history() -> List[RequestRecord]:
    """Read all logged requests from disk."""
    if not TELEMETRY_LOG_PATH.exists():
        return []
    records: List[RequestRecord] = []
    with TELEMETRY_LOG_PATH.open("r", encoding="utf-8") as fh:
        for line in fh:
            line = line.strip()
            if not line:
                continue
            records.append(RequestRecord(**json.loads(line)))
    return records

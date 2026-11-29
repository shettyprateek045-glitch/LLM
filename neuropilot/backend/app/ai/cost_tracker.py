"""Cost, token, and latency telemetry calculator."""

from __future__ import annotations

from typing import Dict, Any
from ..config import settings


def estimate_tokens(text: str) -> int:
    """Accurate word-to-token ratio estimation (~1.33 tokens per word)."""
    if not text:
        return 0
    words = len(text.split())
    chars = len(text)
    # Hybrid calculation balancing word count and character count
    return max(1, int(max(words * 1.33, chars / 3.8)))


def calculate_metrics(
    model_name: str,
    prompt_text: str,
    completion_text: str,
    latency_seconds: float,
    usage: Dict[str, int] | None = None,
) -> Dict[str, Any]:
    """Calculate token counts, latency, and estimated cost in INR (₹)."""
    cfg = settings.MODELS_CATALOG.get(model_name, {})
    price_in = cfg.get("price_per_1k_in", 0.0)
    price_out = cfg.get("price_per_1k_out", 0.0)

    if usage and "prompt_tokens" in usage and "completion_tokens" in usage:
        prompt_tokens = usage["prompt_tokens"]
        completion_tokens = usage["completion_tokens"]
    else:
        prompt_tokens = estimate_tokens(prompt_text)
        completion_tokens = estimate_tokens(completion_text)

    total_tokens = prompt_tokens + completion_tokens
    cost_inr = (prompt_tokens / 1000.0 * price_in) + (completion_tokens / 1000.0 * price_out)

    return {
        "model": model_name,
        "prompt_tokens": prompt_tokens,
        "completion_tokens": completion_tokens,
        "total_tokens": total_tokens,
        "latency_seconds": round(latency_seconds, 2),
        "cost_inr": round(cost_inr, 4),
        "cost_formatted": f"₹{cost_inr:.2f}",
        "words": len(completion_text.split()),
    }

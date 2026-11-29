"""Semantic and token-aware text chunking."""

from __future__ import annotations

from typing import List


def chunk_text(text: str, chunk_words: int = 180, overlap_words: int = 40) -> List[str]:
    """Break text into meaningful overlapping chunks."""
    words = text.split()
    if not words:
        return []
    step = max(1, chunk_words - overlap_words)
    chunks = []
    for start in range(0, len(words), step):
        chunk = " ".join(words[start:start + chunk_words])
        if chunk.strip():
            chunks.append(chunk.strip())
        if start + chunk_words >= len(words):
            break
    return chunks

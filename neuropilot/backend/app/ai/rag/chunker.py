"""Sentence-boundary-aware overlapping text chunker."""

from __future__ import annotations

import re
from typing import List

_ABBREV_PATTERN = re.compile(
    r"\b(?:Dr|Mr|Mrs|Ms|Prof|Sr|Jr|St|Fig|Eq|No|Vol|Ch|vs|etc|e\.g|i\.e)\.",
    re.IGNORECASE,
)


def split_sentences(text: str) -> List[str]:
    """Split text into sentences without breaking common abbreviations or decimals."""
    protected = _ABBREV_PATTERN.sub(lambda m: m.group(0).replace(".", "<DOT>"), text.strip())
    protected = re.sub(r"(\d)\.(\d)", r"\1<DOT>\2", protected)
    raw_parts = re.split(r"(?<=[.!?])\s+", protected)
    return [p.replace("<DOT>", ".").strip() for p in raw_parts if p.strip()]


def chunk_text(text: str, chunk_words: int = 180, overlap_words: int = 40) -> List[str]:
    """Break text into meaningful overlapping chunks while preserving sentence boundaries."""
    cleaned = (text or "").strip()
    if not cleaned:
        return []

    sentences = split_sentences(cleaned)
    chunks: List[str] = []
    step = max(1, chunk_words - overlap_words)

    def _slice_long_segment(segment_words: List[str]) -> None:
        for start in range(0, len(segment_words), step):
            chunk = " ".join(segment_words[start:start + chunk_words]).strip()
            if chunk:
                chunks.append(chunk)
            if start + chunk_words >= len(segment_words):
                break

    current_sents: List[str] = []
    current_words = 0

    for sent in sentences:
        sent_words = sent.split()
        if not sent_words:
            continue

        if len(sent_words) > chunk_words:
            if current_sents:
                chunks.append(" ".join(current_sents).strip())
                current_sents = []
                current_words = 0
            _slice_long_segment(sent_words)
            continue

        if current_words + len(sent_words) > chunk_words and current_sents:
            chunks.append(" ".join(current_sents).strip())
            # Retain trailing whole sentences up to overlap_words
            overlap_sents: List[str] = []
            overlap_len = 0
            for prev in reversed(current_sents):
                plen = len(prev.split())
                if overlap_len + plen <= overlap_words:
                    overlap_sents.insert(0, prev)
                    overlap_len += plen
                else:
                    break
            current_sents = overlap_sents
            current_words = overlap_len

        current_sents.append(sent)
        current_words += len(sent_words)

    if current_sents:
        chunks.append(" ".join(current_sents).strip())

    return chunks

"""Hybrid Retrieval Engine: combines dense vector search with sparse BM25 keyword rankings via Reciprocal Rank Fusion (RRF)."""

from __future__ import annotations

from typing import List, Dict, Any
from .bm25 import BM25Index
from .vector_store import VectorStore


def reciprocal_rank_fusion(
    vector_results: List[Dict[str, Any]],
    bm25_results: List[Dict[str, Any]],
    k_rrf: int = 60,
    top_n: int = 4,
) -> List[Dict[str, Any]]:
    """Compute Reciprocal Rank Fusion score: RRF(d) = sum(1 / (k + rank))."""
    scores: Dict[str, float] = {}
    doc_map: Dict[str, Dict[str, Any]] = {}

    def get_key(item: Dict[str, Any]) -> str:
        return f"{item.get('document_id')}_{item.get('chunk_index')}_{item.get('content')[:40]}"

    # Process vector rankings
    for rank, item in enumerate(vector_results, 1):
        key = get_key(item)
        scores[key] = scores.get(key, 0.0) + (1.0 / (k_rrf + rank))
        if key not in doc_map:
            doc_map[key] = dict(item)

    # Process BM25 rankings
    for rank, item in enumerate(bm25_results, 1):
        key = get_key(item)
        scores[key] = scores.get(key, 0.0) + (1.0 / (k_rrf + rank))
        if key not in doc_map:
            doc_map[key] = dict(item)

    sorted_keys = sorted(scores.keys(), key=lambda k: scores[k], reverse=True)[:top_n]

    fused_results = []
    for idx, key in enumerate(sorted_keys, 1):
        passage = doc_map[key]
        passage["rrf_score"] = round(scores[key], 5)
        passage["tag"] = f"S{idx}"
        fused_results.append(passage)

    return fused_results


class HybridRAG:
    def __init__(self, user_id: int, all_user_chunks: List[Dict[str, Any]]) -> None:
        self.user_id = user_id
        self.vector_store = VectorStore(user_id)
        self.bm25 = BM25Index(all_user_chunks) if all_user_chunks else None

    def search(self, query: str, top_k: int = 4) -> List[Dict[str, Any]]:
        # 1. Vector Search
        vector_hits = self.vector_store.search(query, k=top_k * 2)

        # 2. BM25 Search
        bm25_hits = self.bm25.search(query, k=top_k * 2) if self.bm25 else []

        if not vector_hits and not bm25_hits:
            return []
        if vector_hits and not bm25_hits:
            for i, h in enumerate(vector_hits[:top_k], 1):
                h["tag"] = f"S{i}"
            return vector_hits[:top_k]
        if bm25_hits and not vector_hits:
            for i, h in enumerate(bm25_hits[:top_k], 1):
                h["tag"] = f"S{i}"
            return bm25_hits[:top_k]

        # 3. Reciprocal Rank Fusion
        return reciprocal_rank_fusion(vector_hits, bm25_hits, top_n=top_k)

"""Hybrid Retrieval Engine: combines dense vector search with sparse BM25 keyword rankings via Reciprocal Rank Fusion (RRF)."""

from __future__ import annotations

import re
from typing import List, Dict, Any
from .bm25 import BM25Index
from .vector_store import VectorStore

_OVERVIEW_RE = re.compile(
    r"\b(main topic|main subject|overview|summary|summarize|what is this (?:pdf|doc|document) about|table of contents)\b",
    re.IGNORECASE,
)
_MULTI_DOC_RE = re.compile(
    r"\b(compare|comparison|difference|differences|between|both|all docs|all pdfs|every document|versus|vs)\b",
    re.IGNORECASE,
)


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
        return f"{item.get('document_id')}_{item.get('chunk_index')}_{item.get('content', '')[:40]}"

    for rank, item in enumerate(vector_results, 1):
        key = get_key(item)
        scores[key] = scores.get(key, 0.0) + (1.0 / (k_rrf + rank))
        if key not in doc_map:
            doc_map[key] = dict(item)
        else:
            doc_map[key].update({k: v for k, v in item.items() if v is not None})

    for rank, item in enumerate(bm25_results, 1):
        key = get_key(item)
        scores[key] = scores.get(key, 0.0) + (1.0 / (k_rrf + rank))
        if key not in doc_map:
            doc_map[key] = dict(item)
        else:
            doc_map[key].update({k: v for k, v in item.items() if v is not None})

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
        self.all_user_chunks = all_user_chunks or []
        self.vector_store = VectorStore(user_id)
        self.bm25 = BM25Index(all_user_chunks) if all_user_chunks else None
        self._chunk_meta = {
            (str(c.get("document_id")), c.get("chunk_index")): c
            for c in self.all_user_chunks
        }

    def _enrich_hit(self, hit: Dict[str, Any]) -> Dict[str, Any]:
        h = dict(hit)
        meta = self._chunk_meta.get((str(h.get("document_id")), h.get("chunk_index")))
        if meta:
            if not h.get("filename"):
                h["filename"] = meta.get("filename", "Document")
            if not h.get("page_number"):
                h["page_number"] = meta.get("page_number")
        return h

    def search(self, query: str, top_k: int = 4) -> List[Dict[str, Any]]:
        if not self.all_user_chunks:
            return []

        distinct_docs = list(dict.fromkeys(str(c.get("document_id")) for c in self.all_user_chunks))
        effective_k = max(top_k, 6) if (len(distinct_docs) > 1 and _MULTI_DOC_RE.search(query)) else top_k

        # 1. Vector Search & BM25 Search
        vector_hits = [self._enrich_hit(h) for h in self.vector_store.search(query, k=effective_k * 2)]
        bm25_hits = self.bm25.search(query, k=effective_k * 2) if self.bm25 else []

        if vector_hits and bm25_hits:
            results = reciprocal_rank_fusion(vector_hits, bm25_hits, top_n=effective_k)
        elif bm25_hits:
            results = []
            for i, h in enumerate(bm25_hits[:effective_k], 1):
                item = dict(h)
                item["tag"] = f"S{i}"
                item["rrf_score"] = round(1.0 / (60 + i), 5)
                results.append(item)
        elif vector_hits:
            results = []
            for i, h in enumerate(vector_hits[:effective_k], 1):
                item = dict(h)
                item["tag"] = f"S{i}"
                item["rrf_score"] = round(1.0 / (60 + i), 5)
                results.append(item)
        else:
            results = []

        # Guarantee Page 1 opening chunks on summary / main topic queries
        if _OVERVIEW_RE.search(query):
            seen_keys = {(str(r.get("document_id")), r.get("chunk_index")) for r in results}
            early_candidates = sorted(
                self.all_user_chunks,
                key=lambda c: ((c.get("page_number") or 999), c.get("chunk_index", 0)),
            )
            prepended = []
            for c in early_candidates:
                k = (str(c.get("document_id")), c.get("chunk_index"))
                if k not in seen_keys and (c.get("page_number") in (1, None) or c.get("chunk_index") == 0):
                    seen_keys.add(k)
                    prepended.append(dict(c))
                    if len(prepended) >= max(2, len(distinct_docs)):
                        break
            if prepended:
                merged = (prepended + results)[:effective_k]
                for i, item in enumerate(merged, 1):
                    item["tag"] = f"S{i}"
                    item.setdefault("rrf_score", round(1.0 / (60 + i), 5))
                results = merged

        # Guarantee multi-document coverage when comparing or reviewing multiple PDFs
        if len(distinct_docs) > 1 and (_MULTI_DOC_RE.search(query) or _OVERVIEW_RE.search(query)):
            represented = {str(r.get("document_id")) for r in results}
            missing_docs = [d for d in distinct_docs if d not in represented]
            if missing_docs:
                all_pool = bm25_hits + vector_hits + self.all_user_chunks
                for doc_id in missing_docs:
                    match = next((dict(x) for x in all_pool if str(x.get("document_id")) == doc_id), None)
                    if match:
                        results.append(self._enrich_hit(match))
                results = results[:max(effective_k, len(distinct_docs) * 2)]
                for i, item in enumerate(results, 1):
                    item["tag"] = f"S{i}"
                    item.setdefault("rrf_score", round(1.0 / (60 + i), 5))

        return results

"""In-memory BM25 sparse keyword ranking engine."""

from __future__ import annotations

import math
import re
from collections import Counter
from typing import List, Dict, Any

_STOP = set("""a an and are as at be been but by can could did do does for from had has have
how i if in into is it its me my no not of on or our so than that the their them then there
these they this to was we were what when where which who why will with would you your""".split())


def tokenize(text: str) -> List[str]:
    tokens = re.findall(r"[A-Za-z0-9_]+", text.lower())
    return [t for t in tokens if len(t) > 1 and t not in _STOP]


class BM25Index:
    def __init__(self, passages: List[Dict[str, Any]], k1: float = 1.5, b: float = 0.75) -> None:
        self.passages = passages
        self.k1 = k1
        self.b = b
        self.doc_lens = [len(tokenize(p.get("content", ""))) for p in passages]
        self.avg_dl = sum(self.doc_lens) / max(len(self.doc_lens), 1)
        self.dfs: Counter = Counter()
        self.tfs: List[Counter] = []

        for p in passages:
            tf = Counter(tokenize(p.get("content", "")))
            self.tfs.append(tf)
            for term in tf:
                self.dfs[term] += 1

    def search(self, query: str, k: int = 5) -> List[Dict[str, Any]]:
        q_terms = tokenize(query)
        if not q_terms or not self.passages:
            return []
        scores = [0.0] * len(self.passages)
        n_docs = len(self.passages)

        for term in q_terms:
            df = self.dfs.get(term, 0)
            if not df:
                continue
            idf = math.log((n_docs - df + 0.5) / (df + 0.5) + 1.0)
            for idx, tf_map in enumerate(self.tfs):
                tf = tf_map.get(term, 0)
                if not tf:
                    continue
                denom = tf + self.k1 * (1 - self.b + self.b * (self.doc_lens[idx] / max(self.avg_dl, 1e-6)))
                scores[idx] += idf * (tf * (self.k1 + 1)) / denom

        ranked_indices = sorted(
            [i for i in range(len(scores)) if scores[i] > 0.0],
            key=lambda i: scores[i],
            reverse=True,
        )[:k]

        results = []
        for rank, idx in enumerate(ranked_indices, 1):
            p = dict(self.passages[idx])
            p["bm25_score"] = round(scores[idx], 4)
            p["bm25_rank"] = rank
            results.append(p)
        return results

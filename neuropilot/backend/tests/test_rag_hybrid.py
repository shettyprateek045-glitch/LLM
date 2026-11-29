"""Test Hybrid RAG: chunking, BM25 keyword search, and reciprocal rank fusion."""

from app.ai.rag.chunker import chunk_text
from app.ai.rag.bm25 import BM25Index
from app.ai.rag.hybrid import reciprocal_rank_fusion


def test_chunking():
    words = "word " * 500
    chunks = chunk_text(words, chunk_words=100, overlap_words=20)
    assert len(chunks) >= 5
    assert all(len(c.split()) <= 100 for c in chunks)


def test_bm25_search():
    passages = [
        {"content": "Python is a modern high-level programming language used in AI.", "doc": "p1"},
        {"content": "Photosynthesis is the process by which green plants make food.", "doc": "p2"},
        {"content": "PostgreSQL and SQLite are relational database systems.", "doc": "p3"},
    ]
    index = BM25Index(passages)
    results = index.search("AI programming in Python", k=2)

    assert len(results) > 0
    assert results[0]["doc"] == "p1"


def test_reciprocal_rank_fusion():
    vector_hits = [
        {"document_id": "doc1", "chunk_index": 0, "content": "Leave policy is 24 days."},
        {"document_id": "doc2", "chunk_index": 1, "content": "Work from home is allowed."},
    ]
    bm25_hits = [
        {"document_id": "doc1", "chunk_index": 0, "content": "Leave policy is 24 days."},
        {"document_id": "doc3", "chunk_index": 2, "content": "Travel claim allowance."},
    ]
    fused = reciprocal_rank_fusion(vector_hits, bm25_hits, top_n=2)

    assert len(fused) == 2
    # The chunk appearing in both should have highest combined score
    assert fused[0]["document_id"] == "doc1"
    assert fused[0]["tag"] == "S1"

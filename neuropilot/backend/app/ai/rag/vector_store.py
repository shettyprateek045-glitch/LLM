"""ChromaDB Vector Store wrapper with user collection isolation."""

from __future__ import annotations

import os
from typing import List, Dict, Any, Optional

from ...config import settings

_chroma_client: Optional[Any] = None


def get_chroma_client() -> Optional[Any]:
    global _chroma_client
    if _chroma_client is None:
        try:
            import chromadb
            from chromadb.config import Settings as ChromaSettings
            _chroma_client = chromadb.PersistentClient(
                path=settings.CHROMA_DIR,
                settings=ChromaSettings(allow_reset=True, anonymized_telemetry=False)
            )
        except Exception:
            return None
    return _chroma_client


def get_user_collection(user_id: int):
    client = get_chroma_client()
    if client is None:
        return None
    collection_name = f"user_{user_id}_knowledge"
    return client.get_or_create_collection(
        name=collection_name,
        metadata={"hnsw:space": "cosine", "user_id": str(user_id)}
    )


class VectorStore:
    def __init__(self, user_id: int) -> None:
        self.user_id = user_id
        self.collection = get_user_collection(user_id)

    def add_chunks(self, chunks: List[Dict[str, Any]]) -> None:
        if not chunks or self.collection is None:
            return
        ids = [f"doc_{c['document_id']}_c_{c['chunk_index']}" for c in chunks]
        documents = [c["content"] for c in chunks]
        metadatas = [
            {
                "document_id": str(c["document_id"]),
                "filename": c.get("filename", ""),
                "page": c.get("page_number") or 0,
                "chunk_index": c["chunk_index"],
            }
            for c in chunks
        ]
        self.collection.upsert(ids=ids, documents=documents, metadatas=metadatas)

    def delete_document(self, document_id: str) -> None:
        if self.collection is None:
            return
        try:
            self.collection.delete(where={"document_id": str(document_id)})
        except Exception:
            pass

    def search(self, query: str, k: int = 5) -> List[Dict[str, Any]]:
        if self.collection is None:
            return []
        try:
            count = self.collection.count()
            if count == 0:
                return []
            res = self.collection.query(
                query_texts=[query],
                n_results=min(k, count),
            )
            hits = []
            if res and res["documents"] and res["documents"][0]:
                docs = res["documents"][0]
                metas = res["metadatas"][0] if res["metadatas"] else [{}] * len(docs)
                distances = res["distances"][0] if res["distances"] else [0.0] * len(docs)
                for rank, (doc, meta, dist) in enumerate(zip(docs, metas, distances), 1):
                    hits.append({
                        "content": doc,
                        "document_id": meta.get("document_id"),
                        "filename": meta.get("filename"),
                        "page_number": meta.get("page"),
                        "chunk_index": meta.get("chunk_index"),
                        "vector_distance": dist,
                        "vector_rank": rank,
                    })
            return hits
        except Exception:
            return []

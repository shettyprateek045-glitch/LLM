"""Knowledge Base document management endpoints."""

from __future__ import annotations

import os
from typing import List, Optional
from fastapi import APIRouter, Depends, File, Form, HTTPException, UploadFile, status
from sqlalchemy.orm import Session

from ..config import settings
from ..database import get_db
from ..models.knowledge import Document, DocumentChunk
from ..models.user import User
from ..schemas.knowledge import DocumentDetailResponse, DocumentResponse
from ..security import get_current_user
from ..ai.rag.extractor import extract_pages, get_file_ext, SUPPORTED_EXTS
from ..ai.rag.chunker import chunk_text
from ..ai.rag.hybrid import HybridRAG
from ..ai.rag.vector_store import VectorStore

router = APIRouter(prefix="/knowledge", tags=["Knowledge Base & RAG"])


@router.post("/upload", response_model=DocumentResponse)
async def upload_document(
    file: UploadFile = File(...),
    folder: str = Form("General"),
    replace_doc_id: Optional[str] = Form(None),
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    filename = file.filename or "uploaded_document"
    ext = get_file_ext(filename)
    if ext not in SUPPORTED_EXTS:
        raise HTTPException(
            status_code=400,
            detail=f"Unsupported file format '{ext}'. Supported: {', '.join(sorted(SUPPORTED_EXTS))}",
        )

    data = await file.read()
    if not data or len(data.strip()) == 0:
        raise HTTPException(
            status_code=400,
            detail=f"Uploaded file '{filename}' is empty (0 bytes).",
        )
    if len(data) > settings.MAX_UPLOAD_MB * 1024 * 1024:
        raise HTTPException(
            status_code=400,
            detail=f"File exceeds maximum allowed size of {settings.MAX_UPLOAD_MB} MB",
        )

    # 1. Extract pages
    try:
        pages = extract_pages(filename, data)
    except Exception as e:
        raise HTTPException(status_code=400, detail=f"Text extraction failed: {e}")

    # 2. Chunk text
    chunks_to_create = []
    chunk_index = 0
    for page_num, text in pages:
        chunks = chunk_text(text, chunk_words=180, overlap_words=40)
        for c in chunks:
            chunks_to_create.append({
                "chunk_index": chunk_index,
                "page_number": page_num,
                "content": c,
            })
            chunk_index += 1

    if not chunks_to_create:
        raise HTTPException(
            status_code=400,
            detail=f"No text chunks could be extracted from '{filename}'.",
        )

    # Replace existing document cleanly if requested
    if replace_doc_id:
        old_doc = (
            db.query(Document)
            .filter(Document.id == replace_doc_id, Document.user_id == current_user.id)
            .first()
        )
        if old_doc:
            try:
                VectorStore(current_user.id).delete_document(old_doc.id)
            except Exception:
                pass
            db.delete(old_doc)
            db.commit()

    # 3. Create Document DB record
    doc = Document(
        user_id=current_user.id,
        folder=folder or "General",
        filename=filename,
        file_type=ext.lstrip("."),
        size_bytes=len(data),
        chunk_count=len(chunks_to_create),
    )
    db.add(doc)
    db.commit()
    db.refresh(doc)

    # 4. Insert Chunks into DB and VectorStore
    db_chunks = []
    for c in chunks_to_create:
        db_chunk = DocumentChunk(
            document_id=doc.id,
            user_id=current_user.id,
            chunk_index=c["chunk_index"],
            page_number=c["page_number"],
            content=c["content"],
        )
        db_chunks.append(db_chunk)
    db.add_all(db_chunks)
    db.commit()

    # 5. ChromaDB index
    try:
        vs = VectorStore(current_user.id)
        vs_chunks = [
            {
                "document_id": doc.id,
                "chunk_index": c["chunk_index"],
                "content": c["content"],
                "filename": doc.filename,
                "page_number": c["page_number"],
            }
            for c in chunks_to_create
        ]
        vs.add_chunks(vs_chunks)
    except Exception:
        pass  # ChromaDB indexing is best-effort fallback to BM25

    return doc


@router.get("/documents", response_model=List[DocumentResponse])
def list_documents(current_user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    return (
        db.query(Document)
        .filter(Document.user_id == current_user.id)
        .order_by(Document.created_at.desc())
        .all()
    )


@router.get("/documents/{doc_id}", response_model=DocumentDetailResponse)
def get_document(doc_id: str, current_user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    doc = db.query(Document).filter(Document.id == doc_id, Document.user_id == current_user.id).first()
    if not doc:
        raise HTTPException(status_code=404, detail="Document not found")
    return doc


@router.delete("/documents/{doc_id}")
def delete_document(doc_id: str, current_user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    doc = db.query(Document).filter(Document.id == doc_id, Document.user_id == current_user.id).first()
    if not doc:
        raise HTTPException(status_code=404, detail="Document not found")
    
    # Remove from ChromaDB
    try:
        vs = VectorStore(current_user.id)
        vs.delete_document(doc.id)
    except Exception:
        pass

    db.delete(doc)
    db.commit()
    return {"message": "Document and all vector embeddings deleted successfully"}


from pydantic import BaseModel
from ..ai.llm import LLMClient


class RetrieveRequest(BaseModel):
    query: str
    top_k: int = 6


@router.post("/retrieve")
def retrieve_relevant_passages(
    req: RetrieveRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """Retrieve top-K Hybrid RAG (ChromaDB Vector + BM25 RRF) chunks from the user's documents."""
    q = req.query.strip()
    if not q:
        return {"query": q, "results": []}

    docs = {
        d.id: d.filename
        for d in db.query(Document).filter(Document.user_id == current_user.id).all()
    }
    all_chunks = db.query(DocumentChunk).filter(DocumentChunk.user_id == current_user.id).all()
    if not all_chunks:
        return {"query": q, "results": []}

    chunk_dicts = [
        {
            "content": c.content,
            "document_id": c.document_id,
            "filename": docs.get(c.document_id, "Document"),
            "chunk_index": c.chunk_index,
            "page_number": c.page_number,
        }
        for c in all_chunks
    ]
    rag = HybridRAG(user_id=current_user.id, all_user_chunks=chunk_dicts)
    results = rag.search(q, top_k=min(max(req.top_k, 1), 15))
    return {"query": q, "results": results}


class DocCompareRequest(BaseModel):
    doc_id_1: str
    doc_id_2: str
    focus_topic: Optional[str] = None


@router.post("/compare")
def compare_documents(
    req: DocCompareRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """Side-by-side comparative synthesis of two knowledge base documents."""
    doc1 = db.query(Document).filter(Document.id == req.doc_id_1, Document.user_id == current_user.id).first()
    doc2 = db.query(Document).filter(Document.id == req.doc_id_2, Document.user_id == current_user.id).first()
    if not doc1 or not doc2:
        raise HTTPException(status_code=404, detail="One or both documents not found")

    chunks1 = db.query(DocumentChunk).filter(DocumentChunk.document_id == doc1.id).limit(8).all()
    chunks2 = db.query(DocumentChunk).filter(DocumentChunk.document_id == doc2.id).limit(8).all()

    text1 = "\n\n".join(c.content for c in chunks1)[:3500]
    text2 = "\n\n".join(c.content for c in chunks2)[:3500]

    prompt = [
        {
            "role": "system",
            "content": f"""You are a Principal Document Analyst. Perform an exhaustive side-by-side comparative analysis of Document A and Document B.
Structure your report with:
# 📑 Document Comparison: {doc1.filename} vs {doc2.filename}
## 1. Executive Summary & Core Objectives
## 2. Key Points of Agreement & Common Ground
## 3. Critical Divergences & Conflicting Logic
## 4. Side-by-Side Comparative Matrix (Markdown Table)
## 5. Strategic Tradeoffs & Actionable Recommendations
Focus on precision, contractual/technical differences, and tradeoffs."""
        },
        {
            "role": "user",
            "content": f"""Document A ({doc1.filename}):
{text1}

---
Document B ({doc2.filename}):
{text2}

Focus Area: {req.focus_topic or 'Comprehensive comparison'}"""
        }
    ]

    client = LLMClient(model="gemini-3.5-flash", provider="gemini")
    report = client.complete(prompt, temperature=0.2, max_tokens=1500)

    return {
        "doc1_name": doc1.filename,
        "doc2_name": doc2.filename,
        "report_markdown": report,
    }

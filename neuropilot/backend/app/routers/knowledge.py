"""Knowledge Base document management endpoints."""

from __future__ import annotations

import os
from typing import List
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
from ..ai.rag.vector_store import VectorStore

router = APIRouter(prefix="/knowledge", tags=["Knowledge Base & RAG"])


@router.post("/upload", response_model=DocumentResponse)
async def upload_document(
    file: UploadFile = File(...),
    folder: str = Form("General"),
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    ext = get_file_ext(file.filename)
    if ext not in SUPPORTED_EXTS:
        raise HTTPException(
            status_code=400,
            detail=f"Unsupported file format '{ext}'. Supported: {', '.join(sorted(SUPPORTED_EXTS))}",
        )

    data = await file.read()
    if len(data) > settings.MAX_UPLOAD_MB * 1024 * 1024:
        raise HTTPException(
            status_code=400,
            detail=f"File exceeds maximum allowed size of {settings.MAX_UPLOAD_MB} MB",
        )

    # 1. Extract pages
    try:
        pages = extract_pages(file.filename, data)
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

    # 3. Create Document DB record
    doc = Document(
        user_id=current_user.id,
        folder=folder or "General",
        filename=file.filename,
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

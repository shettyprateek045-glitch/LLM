"""Knowledge Base schemas."""

from __future__ import annotations

import datetime
from typing import Optional, List
from pydantic import BaseModel


class ChunkResponse(BaseModel):
    id: int
    chunk_index: int
    page_number: Optional[int]
    content: str

    class Config:
        from_attributes = True


class DocumentResponse(BaseModel):
    id: str
    folder: str
    filename: str
    file_type: str
    size_bytes: int
    chunk_count: int
    created_at: datetime.datetime

    class Config:
        from_attributes = True


class DocumentDetailResponse(DocumentResponse):
    chunks: List[ChunkResponse] = []

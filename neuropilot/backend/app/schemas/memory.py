"""Memory cards schemas."""

from __future__ import annotations

import datetime
from typing import Optional
from pydantic import BaseModel


class MemoryCreate(BaseModel):
    fact: str
    category: Optional[str] = "preference"
    pinned: bool = False
    scope: str = "global"
    source_session_id: Optional[str] = None


class MemoryUpdate(BaseModel):
    fact: Optional[str] = None
    category: Optional[str] = None
    pinned: Optional[bool] = None
    is_approved: Optional[bool] = None


class MemoryResponse(BaseModel):
    id: int
    fact: str
    category: str
    pinned: bool
    scope: str
    is_approved: bool
    created_at: datetime.datetime

    class Config:
        from_attributes = True

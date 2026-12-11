"""Chat, session, branching and council schemas."""

from __future__ import annotations

import datetime
from typing import Optional, List, Dict, Any
from pydantic import BaseModel


class SessionCreate(BaseModel):
    title: Optional[str] = "New Workspace Chat"
    persona: Optional[str] = "General Assistant"
    custom_prompt: Optional[str] = None


class SessionUpdate(BaseModel):
    title: Optional[str] = None
    persona: Optional[str] = None
    custom_prompt: Optional[str] = None


class MessageResponse(BaseModel):
    id: int
    session_id: str
    parent_id: Optional[int] = None
    role: str
    content: str
    meta: Dict[str, Any] = {}
    created_at: datetime.datetime

    class Config:
        from_attributes = True


class SessionResponse(BaseModel):
    id: str
    title: str
    persona: str
    custom_prompt: Optional[str] = None
    summary: Optional[str] = None
    created_at: datetime.datetime
    updated_at: datetime.datetime
    messages: List[MessageResponse] = []

    class Config:
        from_attributes = True


class ChatMessageRequest(BaseModel):
    session_id: Optional[str] = None
    message: str
    parent_id: Optional[int] = None
    model: Optional[str] = None
    provider: Optional[str] = None
    persona: Optional[str] = "default"
    language: Optional[str] = "en-US"
    temperature: Optional[float] = 0.5
    enable_tools: bool = True
    enable_web: bool = True
    enable_rag: bool = True
    strict_rag: bool = False
    enable_privacy_shield: bool = True
    enable_verifier: bool = False
    image_base64: Optional[str] = None
    image_mime: Optional[str] = None
    is_temporary: bool = False


class RewindRequest(BaseModel):
    target_message_id: int


class CouncilRequest(BaseModel):
    message: str
    models: List[str] = ["gemini-3.5-flash-lite", "llama-3.3-70b-versatile", "gpt-4o-mini"]

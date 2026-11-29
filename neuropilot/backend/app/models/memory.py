"""Personalized memory cards."""

from __future__ import annotations

import datetime
from sqlalchemy import Column, Integer, String, Text, Boolean, DateTime, ForeignKey
from sqlalchemy.orm import relationship

from ..database import Base


class MemoryCard(Base):
    __tablename__ = "memory_cards"

    id = Column(Integer, primary_key=True, index=True)
    user_id = Column(Integer, ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True)
    fact = Column(Text, nullable=False)
    category = Column(String(50), default="preference")  # profile, preference, project, learning
    pinned = Column(Boolean, default=False)
    scope = Column(String(20), default="global")         # global, chat
    source_session_id = Column(String(36), nullable=True)
    is_approved = Column(Boolean, default=True)
    created_at = Column(DateTime, default=datetime.datetime.utcnow)

    user = relationship("User", back_populates="memories")

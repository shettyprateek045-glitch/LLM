"""User model."""

from __future__ import annotations

import datetime
from sqlalchemy import Column, Integer, String, DateTime, JSON
from sqlalchemy.orm import relationship

from ..database import Base


class User(Base):
    __tablename__ = "users"

    id = Column(Integer, primary_key=True, index=True)
    email = Column(String(255), unique=True, index=True, nullable=False)
    name = Column(String(255), nullable=False)
    hashed_password = Column(String(255), nullable=False)
    settings = Column(JSON, default=lambda: {
        "theme": "dark",
        "default_model": "gemini-3.5-flash-lite",
        "enable_privacy_shield": True,
        "custom_redaction_names": [],
        "voice_language": "en",
    })
    created_at = Column(DateTime, default=datetime.datetime.utcnow)

    sessions = relationship("Session", back_populates="user", cascade="all, delete-orphan")
    documents = relationship("Document", back_populates="user", cascade="all, delete-orphan")
    memories = relationship("MemoryCard", back_populates="user", cascade="all, delete-orphan")
    tasks = relationship("TaskRun", back_populates="user", cascade="all, delete-orphan")
    quiz_results = relationship("QuizResult", back_populates="user", cascade="all, delete-orphan")

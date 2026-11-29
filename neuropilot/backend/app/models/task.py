"""Task automation with human-in-the-loop approval queue."""

from __future__ import annotations

import datetime
import uuid
from sqlalchemy import Column, Integer, String, Text, DateTime, JSON, ForeignKey
from sqlalchemy.orm import relationship

from ..database import Base


def gen_uuid() -> str:
    return uuid.uuid4().hex


class TaskRun(Base):
    __tablename__ = "task_runs"

    id = Column(String(36), primary_key=True, default=gen_uuid)
    user_id = Column(Integer, ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True)
    title = Column(String(255), nullable=False)
    template_name = Column(String(100), nullable=False)
    # status: pending_approval, approved, running, completed, rejected, failed
    status = Column(String(30), default="pending_approval")
    plan = Column(JSON, default=list)
    parameters = Column(JSON, default=dict)
    result = Column(JSON, default=dict)
    created_at = Column(DateTime, default=datetime.datetime.utcnow)
    updated_at = Column(DateTime, default=datetime.datetime.utcnow, onupdate=datetime.datetime.utcnow)

    user = relationship("User", back_populates="tasks")

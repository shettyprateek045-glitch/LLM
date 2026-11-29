"""Task automation schemas."""

from __future__ import annotations

import datetime
from typing import Optional, List, Dict, Any
from pydantic import BaseModel


class TaskCreate(BaseModel):
    title: str
    template_name: str
    parameters: Dict[str, Any] = {}


class TaskApprove(BaseModel):
    action: str = "approve"  # approve or reject


class TaskResponse(BaseModel):
    id: str
    title: str
    template_name: str
    status: str
    plan: List[Dict[str, Any]] = []
    parameters: Dict[str, Any] = {}
    result: Dict[str, Any] = {}
    created_at: datetime.datetime
    updated_at: datetime.datetime

    class Config:
        from_attributes = True

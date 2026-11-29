"""Analytics schemas."""

from __future__ import annotations

from typing import List, Dict, Any
from pydantic import BaseModel


class AnalyticsSummaryResponse(BaseModel):
    total_conversations: int
    total_messages: int
    total_documents: int
    total_memories: int
    total_tasks_completed: int
    average_latency_seconds: float
    total_tokens_consumed: int
    estimated_cost_inr: float
    route_distribution: Dict[str, int]
    model_usage: Dict[str, int]
    learning_stats: Dict[str, Any]
    daily_activity: List[Dict[str, Any]]

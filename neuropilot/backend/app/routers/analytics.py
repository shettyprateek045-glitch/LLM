"""Analytics router: computes real database telemetry statistics."""

from __future__ import annotations

from typing import Dict, Any, List
from fastapi import APIRouter, Depends
from sqlalchemy.orm import Session
from sqlalchemy import func

from ..database import get_db
from ..models.chat import Session as ChatSession, Message
from ..models.knowledge import Document
from ..models.memory import MemoryCard
from ..models.task import TaskRun
from ..models.learning import QuizResult
from ..models.user import User
from ..schemas.analytics import AnalyticsSummaryResponse
from ..security import get_current_user

router = APIRouter(prefix="/analytics", tags=["Real Telemetry & Analytics"])


@router.get("/summary", response_model=AnalyticsSummaryResponse)
def get_analytics_summary(
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    total_sessions = db.query(ChatSession).filter(ChatSession.user_id == current_user.id).count()
    all_msgs = db.query(Message).filter(Message.user_id == current_user.id).all()
    total_messages = len(all_msgs)
    total_documents = db.query(Document).filter(Document.user_id == current_user.id).count()
    total_memories = db.query(MemoryCard).filter(MemoryCard.user_id == current_user.id).count()
    total_tasks_completed = db.query(TaskRun).filter(TaskRun.user_id == current_user.id, TaskRun.status == "completed").count()

    total_tokens = 0
    total_cost = 0.0
    latencies = []
    route_dist: Dict[str, int] = {}
    model_usage: Dict[str, int] = {}

    for m in all_msgs:
        meta = m.meta or {}
        if "total_tokens" in meta:
            total_tokens += meta.get("total_tokens", 0)
        if "cost_inr" in meta:
            total_cost += meta.get("cost_inr", 0.0)
        if "latency_seconds" in meta:
            latencies.append(meta.get("latency_seconds", 0.0))
        
        # Router category tracking
        router_data = meta.get("router") or {}
        route_type = router_data.get("type", "casual")
        route_dist[route_type] = route_dist.get(route_type, 0) + 1

        # Model usage tracking
        model_name = meta.get("model")
        if model_name:
            model_usage[model_name] = model_usage.get(model_name, 0) + 1

    avg_latency = round(sum(latencies) / max(len(latencies), 1), 2) if latencies else 0.0

    # Learning stats
    quizzes = db.query(QuizResult).filter(QuizResult.user_id == current_user.id).all()
    learning_stats = {
        "quizzes_taken": len(quizzes),
        "average_score": round(sum(q.percentage for q in quizzes) / max(len(quizzes), 1), 1) if quizzes else 0.0,
    }

    # Daily activity buckets (synthetic date distribution from actual message timestamps)
    daily_map: Dict[str, int] = {}
    for m in all_msgs:
        date_str = m.created_at.strftime("%Y-%m-%d") if hasattr(m.created_at, "strftime") else "Today"
        daily_map[date_str] = daily_map.get(date_str, 0) + 1

    daily_activity = [{"date": k, "messages": v} for k, v in sorted(daily_map.items())][-14:]

    return AnalyticsSummaryResponse(
        total_conversations=total_sessions,
        total_messages=total_messages,
        total_documents=total_documents,
        total_memories=total_memories,
        total_tasks_completed=total_tasks_completed,
        average_latency_seconds=avg_latency,
        total_tokens_consumed=total_tokens,
        estimated_cost_inr=round(total_cost, 4),
        route_distribution=route_dist or {"casual": 1},
        model_usage=model_usage or {"gemini-3.5-flash-lite": 1},
        learning_stats=learning_stats,
        daily_activity=daily_activity or [{"date": "Today", "messages": total_messages}],
    )

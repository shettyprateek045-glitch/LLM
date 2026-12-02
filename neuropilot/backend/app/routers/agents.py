"""Multi-Agent Workspace endpoints."""

from __future__ import annotations

import json
from fastapi import APIRouter, Depends, HTTPException
from fastapi.responses import StreamingResponse
from pydantic import BaseModel

from ..models.user import User
from ..security import get_current_user
from ..ai.agents.graph import MultiAgentGraph
from ..ai.llm import LLMClient

router = APIRouter(prefix="/agents", tags=["Multi-Agent System"])


class AgentRunRequest(BaseModel):
    task: str


@router.post("/run")
def run_multi_agent_system(
    req: AgentRunRequest,
    current_user: User = Depends(get_current_user),
):
    """Executes Coordinator -> Researcher -> Analyst -> Coder -> Verifier state graph with real-time SSE progress."""
    if not req.task.strip():
        raise HTTPException(status_code=400, detail="Task description is required")

    llm = LLMClient()
    graph = MultiAgentGraph(llm=llm)

    def event_stream():
        try:
            for event in graph.run_stream(task=req.task.strip(), user_id=current_user.id):
                yield f"data: {json.dumps(event)}\n\n"
        except Exception as exc:
            yield f"data: {json.dumps({'type': 'error', 'error': f'{type(exc).__name__}: {str(exc)[:220]}'})}\n\n"

    return StreamingResponse(event_stream(), media_type="text/event-stream")

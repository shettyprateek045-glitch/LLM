"""State definitions for the Multi-Agent System."""

from __future__ import annotations

from typing import List, Dict, Any, Optional
from typing_extensions import TypedDict


class SubTask(TypedDict):
    id: int
    assigned_to: str  # research, analysis, coding, verification
    instruction: str
    status: str       # pending, running, completed


class AgentLog(TypedDict):
    agent: str
    action: str
    details: str
    timestamp: str


class AgentState(TypedDict):
    task: str
    user_id: int
    plan: List[SubTask]
    current_step: int
    agent_logs: List[AgentLog]
    research_findings: List[Dict[str, Any]]
    analysis_findings: List[Dict[str, Any]]
    code_artifacts: List[Dict[str, Any]]
    verification_report: Dict[str, Any]
    final_answer: str
    is_complete: bool

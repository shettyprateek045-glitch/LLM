"""Coordinator Agent: decomposes complex goals into structured subtask plans."""

from __future__ import annotations

import json
import re
from typing import List, Dict, Any
from .state import AgentState, SubTask
from ..llm import LLMClient


COORDINATOR_SYSTEM = """You are the Coordinator Agent of NeuroPilot.
Your role is to understand the user's objective and formulate an efficient, high-quality execution plan.
Break down the task into 2 to 4 concise subtasks.
Each subtask MUST be assigned to one of:
- 'research' (for facts, documentation search, web gathering, background info)
- 'analysis' (for comparison tables, evaluating options, tradeoffs, logical synthesis)
- 'coding' (for writing code, algorithms, configurations, tests)
- 'verification' (for auditing claims, checking correctness, edge cases)

You must output ONLY valid JSON in this format:
{
  "plan": [
    {"id": 1, "assigned_to": "research", "instruction": "Find details on X"},
    {"id": 2, "assigned_to": "analysis", "instruction": "Compare X with Y"},
    {"id": 3, "assigned_to": "verification", "instruction": "Validate feasibility"}
  ]
}
"""


def coordinator_node(state: AgentState, llm: LLMClient) -> AgentState:
    task = state["task"]
    prompt = [
        {"role": "system", "content": COORDINATOR_SYSTEM},
        {"role": "user", "content": f"User Task: {task}\nCreate the execution plan."}
    ]
    raw = llm.complete(prompt, temperature=0.2, max_tokens=400)
    
    # Clean possible markdown wrapping
    cleaned = raw.strip()
    if cleaned.startswith("```"):
        cleaned = re.sub(r"^```[a-zA-Z]*\n?", "", cleaned)
        cleaned = re.sub(r"\n?```$", "", cleaned)

    try:
        data = json.loads(cleaned)
        plan = data.get("plan", [])
    except Exception:
        # Fallback deterministic plan
        plan = [
            {"id": 1, "assigned_to": "research", "instruction": f"Gather relevant knowledge for: {task}"},
            {"id": 2, "assigned_to": "analysis", "instruction": "Analyze tradeoffs, key factors, and synthesize structure"},
            {"id": 3, "assigned_to": "verification", "instruction": "Audit claims and ensure factual rigor"},
        ]

    state["plan"] = plan
    state["agent_logs"].append({
        "agent": "Coordinator",
        "action": "Plan Formulated",
        "details": f"Created {len(plan)} subtasks",
        "timestamp": "now"
    })
    return state

"""Research Agent: discovers information and extracts key findings."""

from __future__ import annotations

from typing import Dict, Any
from .state import AgentState
from ..llm import LLMClient


RESEARCHER_SYSTEM = """You are the Research Agent of NeuroPilot.
Your role is to deeply investigate the given query or topic, gather factual evidence, and summarize verified findings.
Provide structured, evidence-grounded facts with source references where applicable."""


def researcher_node(state: AgentState, instruction: str, llm: LLMClient) -> AgentState:
    prompt = [
        {"role": "system", "content": RESEARCHER_SYSTEM},
        {"role": "user", "content": f"Main Goal: {state['task']}\nYour Subtask Instruction: {instruction}"}
    ]
    res = llm.complete(prompt, temperature=0.3, max_tokens=700)
    state["research_findings"].append({
        "instruction": instruction,
        "output": res,
    })
    state["agent_logs"].append({
        "agent": "Researcher",
        "action": "Research Completed",
        "details": f"Findings on '{instruction[:50]}...'",
        "timestamp": "now"
    })
    return state

"""Coding Agent: synthesizes production-grade code, tests, and configurations."""

from __future__ import annotations

from typing import Dict, Any
from .state import AgentState
from ..llm import LLMClient


CODER_SYSTEM = """You are the Coding Agent of NeuroPilot.
Your role is to author clean, modular, production-ready code with complete error handling and unit tests.
Always explain the architectural design and provide executable code blocks."""


def coder_node(state: AgentState, instruction: str, llm: LLMClient) -> AgentState:
    context = "\n".join(r["output"] for r in state.get("analysis_findings", []))
    prompt = [
        {"role": "system", "content": CODER_SYSTEM},
        {"role": "user", "content": f"Task: {state['task']}\nContext:\n{context}\n\nInstruction: {instruction}"}
    ]
    res = llm.complete(prompt, temperature=0.2, max_tokens=900)
    state["code_artifacts"].append({
        "instruction": instruction,
        "code_output": res,
    })
    state["agent_logs"].append({
        "agent": "Coder",
        "action": "Code Implemented",
        "details": f"Generated code for '{instruction[:50]}...'",
        "timestamp": "now"
    })
    return state

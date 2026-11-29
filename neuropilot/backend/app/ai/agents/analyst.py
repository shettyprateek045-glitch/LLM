"""Analysis Agent: synthesizes findings, compares options, and builds structured tables."""

from __future__ import annotations

from typing import Dict, Any
from .state import AgentState
from ..llm import LLMClient


ANALYST_SYSTEM = """You are the Analysis Agent of NeuroPilot.
Your role is to critically analyze information, extract patterns, compare alternatives (pros & cons, comparison tables), and synthesize actionable conclusions."""


def analyst_node(state: AgentState, instruction: str, llm: LLMClient) -> AgentState:
    context = "\n".join(r["output"] for r in state.get("research_findings", []))
    prompt = [
        {"role": "system", "content": ANALYST_SYSTEM},
        {"role": "user", "content": f"Task: {state['task']}\nPrior Research:\n{context}\n\nInstruction: {instruction}"}
    ]
    res = llm.complete(prompt, temperature=0.3, max_tokens=700)
    state["analysis_findings"].append({
        "instruction": instruction,
        "output": res,
    })
    state["agent_logs"].append({
        "agent": "Analyst",
        "action": "Analysis Synthesized",
        "details": f"Analysis on '{instruction[:50]}...'",
        "timestamp": "now"
    })
    return state

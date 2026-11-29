"""Multi-Agent State Graph Orchestrator."""

from __future__ import annotations

from typing import Iterator, Dict, Any
from .state import AgentState
from .coordinator import coordinator_node
from .researcher import researcher_node
from .analyst import analyst_node
from .coder import coder_node
from .verifier_node import verifier_node
from ..llm import LLMClient


class MultiAgentGraph:
    def __init__(self, llm: LLMClient | None = None) -> None:
        self.llm = llm or LLMClient()

    def run_stream(self, task: str, user_id: int = 1) -> Iterator[Dict[str, Any]]:
        """Execute state graph while streaming real-time timeline events."""
        state: AgentState = {
            "task": task,
            "user_id": user_id,
            "plan": [],
            "current_step": 0,
            "agent_logs": [],
            "research_findings": [],
            "analysis_findings": [],
            "code_artifacts": [],
            "verification_report": {},
            "final_answer": "",
            "is_complete": False,
        }

        # Step 1: Coordinator node creates plan
        yield {"type": "agent_start", "agent": "Coordinator", "status": "Formulating execution plan…"}
        state = coordinator_node(state, self.llm)
        yield {
            "type": "plan",
            "agent": "Coordinator",
            "plan": state["plan"],
            "logs": state["agent_logs"],
        }

        # Step 2: Iterate over plan subtasks
        for subtask in state["plan"]:
            agent_type = subtask["assigned_to"]
            instruction = subtask["instruction"]

            yield {
                "type": "agent_start",
                "agent": agent_type.capitalize(),
                "instruction": instruction,
                "status": f"Executing subtask #{subtask['id']}…",
            }

            if agent_type == "research":
                state = researcher_node(state, instruction, self.llm)
                output = state["research_findings"][-1]["output"]
            elif agent_type == "analysis":
                state = analyst_node(state, instruction, self.llm)
                output = state["analysis_findings"][-1]["output"]
            elif agent_type == "coding":
                state = coder_node(state, instruction, self.llm)
                output = state["code_artifacts"][-1]["code_output"]
            else:
                # Direct to analysis fallback
                state = analyst_node(state, instruction, self.llm)
                output = state["analysis_findings"][-1]["output"]

            yield {
                "type": "agent_result",
                "agent": agent_type.capitalize(),
                "instruction": instruction,
                "output": output,
                "logs": state["agent_logs"],
            }

        # Step 3: Verification Node produces final answer
        yield {"type": "agent_start", "agent": "Verifier", "status": "Auditing claims and producing verified synthesis…"}
        state = verifier_node(state, self.llm)

        yield {
            "type": "final",
            "agent": "Verifier",
            "final_answer": state["final_answer"],
            "verification_report": state["verification_report"],
            "logs": state["agent_logs"],
        }

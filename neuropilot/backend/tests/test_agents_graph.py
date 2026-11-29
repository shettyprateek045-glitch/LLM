"""Test Multi-Agent state graph execution flow."""

from app.ai.agents.graph import MultiAgentGraph
from app.ai.llm import FakeLLM


def test_multi_agent_graph_execution():
    fake_plan_json = '{"plan": [{"id": 1, "assigned_to": "research", "instruction": "Research topic"}, {"id": 2, "assigned_to": "analysis", "instruction": "Analyze tradeoffs"}]}'
    fake_llm = FakeLLM(canned_response=fake_plan_json)
    graph = MultiAgentGraph(llm=fake_llm)

    events = list(graph.run_stream(task="Build an automated trading system", user_id=1))
    
    event_types = [e["type"] for e in events]
    assert "agent_start" in event_types
    assert "plan" in event_types
    assert "agent_result" in event_types
    assert "final" in event_types

    # Verify final event has verified result
    final_event = [e for e in events if e["type"] == "final"][0]
    assert "final_answer" in final_event
    assert final_event["agent"] == "Verifier"

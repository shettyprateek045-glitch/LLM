import pytest

from core.storage import Store


class FakeLLM:
    """Scripted stand-in for LLMClient. Each script item is one model turn:
    a string (text reply) or a list of tool calls [{"name":..., "arguments":...}]."""

    provider, model = "fake", "fake-1"

    def __init__(self, script=None, summary="- user likes Python"):
        self.script = list(script or [])
        self.summary = summary
        self.calls = []  # messages sent on each stream call

    def stream(self, messages, tools=None, temperature=0.5, max_tokens=1500):
        self.calls.append({"messages": [dict(m) for m in messages], "tools": tools})
        step = self.script.pop(0) if self.script else "ok"
        if isinstance(step, list):
            yield "tool_calls", [dict(id="", **c) for c in step]
        else:
            for word in step.split(" "):
                yield "text", word + " "

    def complete(self, messages, temperature=0.3, max_tokens=600):
        return self.summary


@pytest.fixture
def store():
    return Store(":memory:")

from core.assistant import Assistant
from core.config import Settings
from core.rag import ingest_document

from .conftest import FakeLLM


def settings(**kw):
    base = dict(enable_web=False, history_window=4, summarize_after=8)
    base.update(kw)
    return Settings(**base)


def test_plain_reply_saved_and_titled(store):
    sid = store.create_session()
    bot = Assistant(FakeLLM(["Hello Prateek"]), store, settings())
    out = bot.ask(sid, "My name is Prateek")
    assert out["answer"] == "Hello Prateek"
    msgs = store.get_messages(sid)
    assert [m["role"] for m in msgs] == ["user", "assistant"]
    assert store.get_session(sid)["title"] == "My name is Prateek"


def test_history_is_sent_back(store):
    sid = store.create_session()
    llm = FakeLLM(["Nice to meet you", "Your name is Prateek"])
    bot = Assistant(llm, store, settings())
    bot.ask(sid, "My name is Prateek")
    bot.ask(sid, "What's my name?")
    sent = llm.calls[-1]["messages"]
    assert sent[0]["role"] == "system"
    assert [m["content"].strip() for m in sent[1:]] == ["My name is Prateek", "Nice to meet you",
                                                        "What's my name?"]


def test_tool_loop_executes_calculator(store):
    sid = store.create_session()
    llm = FakeLLM([[{"name": "calculator", "arguments": '{"expression": "1200*12"}'}],
                   "That is 14400 per year"])
    events = list(Assistant(llm, store, settings()).respond(sid, "1200 a month, yearly?"))
    tool_ev = [e for e in events if e["type"] == "tool_result"]
    assert tool_ev and "14400" in tool_ev[0]["result"]
    second = llm.calls[1]["messages"]
    assert second[-2]["tool_calls"][0]["function"]["name"] == "calculator"
    assert second[-1]["role"] == "tool" and "14400" in second[-1]["content"]
    meta = store.get_messages(sid)[-1]["meta"]
    assert meta["tools"][0]["name"] == "calculator"


def test_tool_loop_is_bounded(store):
    sid = store.create_session()
    call = [{"name": "current_datetime", "arguments": "{}"}]
    llm = FakeLLM([call] * 10 + ["final"])
    out = Assistant(llm, store, settings()).ask(sid, "loop forever")
    assert len(llm.calls) == 5 and llm.calls[-1]["tools"] is None  # last round has tools disabled
    assert out["answer"]


def test_rag_context_and_citations(store):
    sid = store.create_session(persona="Document Analyst")
    ingest_document(store, sid, "hr.txt",
                    b"Employees receive 24 paid leave days annually. " + b"other words here. " * 200)
    llm = FakeLLM(["You get 24 days [S1]"])
    out = Assistant(llm, store, settings()).ask(sid, "how many paid leave days?")
    system = llm.calls[0]["messages"][0]["content"]
    assert "[S1]" in system and "24 paid leave" in system
    assert out["sources"][0]["doc"] == "hr.txt"
    assert "search_documents" in [t["function"]["name"] for t in llm.calls[0]["tools"]]


def test_failed_call_saves_nothing(store):
    class Boom(FakeLLM):
        def stream(self, *a, **k):
            raise RuntimeError("network down")
            yield  # pragma: no cover
    sid = store.create_session()
    try:
        Assistant(Boom(), store, settings()).ask(sid, "hi")
    except RuntimeError:
        pass
    assert store.get_messages(sid) == []


def test_long_conversation_gets_summarized(store):
    sid = store.create_session()
    llm = FakeLLM(summary="- User is Prateek, learning GenAI")
    bot = Assistant(llm, store, settings())
    for i in range(5):  # 10 messages > summarize_after=8
        bot.ask(sid, f"message {i}")
    s = store.get_session(sid)
    assert "Prateek" in s["summary"] and s["summarized_upto"] > 0
    bot.ask(sid, "next")
    system = llm.calls[-1]["messages"][0]["content"]
    assert "long-term memory" in system and "Prateek" in system
    assert len(llm.calls[-1]["messages"]) <= 1 + 4 + 1  # system + window + new user msg


def test_custom_persona(store):
    sid = store.create_session(persona="Custom")
    store.update_session(sid, custom_prompt="You are a pirate.")
    llm = FakeLLM(["Arr"])
    Assistant(llm, store, settings(enable_tools=False)).ask(sid, "hi")
    assert llm.calls[0]["messages"][0]["content"].startswith("You are a pirate.")
    assert llm.calls[0]["tools"] is None

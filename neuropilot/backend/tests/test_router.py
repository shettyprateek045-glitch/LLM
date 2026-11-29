"""Test Smart Question Router classification."""

from app.ai.router import classify_query


def test_router_math():
    r1 = classify_query("Calculate 45 * 29 + 10")
    assert r1["type"] == "math"
    assert r1["enable_tools"] is True
    assert r1["temperature"] == 0.1

    r2 = classify_query("What is the formula for compound interest and solve for P=1000")
    assert r2["type"] == "math"


def test_router_code():
    r = classify_query("Write a python function to validate email addresses using regex")
    assert r["type"] == "code"
    assert r["persona"] == "Coding Assistant"


def test_router_document():
    r = classify_query("Summarize page 4 of the uploaded policy document")
    assert r["type"] == "document"
    assert r["enable_rag"] is True


def test_router_current_events():
    r = classify_query("Search the web for today's top tech news")
    assert r["type"] == "current_events"
    assert r["enable_tools"] is True


def test_router_casual():
    r = classify_query("Hello there, how are you feeling today?")
    assert r["type"] == "casual"

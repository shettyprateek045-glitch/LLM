import json

import pytest
from fastapi.testclient import TestClient

import api
from core.storage import Store

from .conftest import FakeLLM


@pytest.fixture
def client(monkeypatch):
    monkeypatch.setattr(api, "store", Store(":memory:"))
    monkeypatch.setattr(api, "get_llm", lambda p, m: FakeLLM(["Hi from the API"]))
    return TestClient(api.app)


def test_full_flow(client):
    assert client.get("/health").json()["status"] == "ok"
    sid = client.post("/sessions", json={"persona": "Study Tutor"}).json()["id"]
    up = client.post(f"/sessions/{sid}/documents",
                     files={"file": ("notes.txt", b"Photosynthesis converts light into energy.")})
    assert up.json()["passages"] == 1
    r = client.post(f"/sessions/{sid}/chat", json={"message": "hello", "enable_web": False})
    assert r.status_code == 200 and r.json()["answer"] == "Hi from the API"
    assert len(client.get(f"/sessions/{sid}/messages").json()) == 2
    assert "Hi from the API" in client.get(f"/sessions/{sid}/export").text
    assert client.delete(f"/sessions/{sid}").status_code == 200
    assert client.get(f"/sessions/{sid}/messages").status_code == 404


def test_streaming(client):
    sid = client.post("/sessions", json={}).json()["id"]
    r = client.post(f"/sessions/{sid}/chat", json={"message": "hi", "stream": True, "enable_web": False})
    events = [json.loads(l[6:]) for l in r.text.splitlines() if l.startswith("data: ")]
    assert events[-1]["type"] == "done"
    assert any(e["type"] == "text" for e in events)


def test_validation(client):
    assert client.post("/sessions", json={"persona": "Nope"}).status_code == 400
    sid = client.post("/sessions", json={}).json()["id"]
    assert client.post(f"/sessions/{sid}/chat", json={"message": ""}).status_code == 422
    bad = client.post(f"/sessions/{sid}/documents", files={"file": ("a.exe", b"x")})
    assert bad.status_code == 400


def test_api_key(client, monkeypatch):
    monkeypatch.setattr(api, "APP_API_KEY", "secret")
    assert client.get("/sessions").status_code == 401
    assert client.get("/sessions", headers={"X-API-Key": "secret"}).status_code == 200

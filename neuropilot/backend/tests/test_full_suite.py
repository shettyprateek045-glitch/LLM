"""Comprehensive End-to-End integration tests for NeuroPilot."""

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker
from sqlalchemy.pool import StaticPool

from app.main import app
from app.database import Base, get_db
from app.models.user import User
from app.security import hash_password, create_access_token

TEST_DB_URL = "sqlite:///:memory:"
engine = create_engine(
    TEST_DB_URL,
    connect_args={"check_same_thread": False},
    poolclass=StaticPool,
)
TestingSessionLocal = sessionmaker(autocommit=False, autoflush=False, bind=engine)


def override_get_db():
    db = TestingSessionLocal()
    try:
        yield db
    finally:
        db.close()


app.dependency_overrides[get_db] = override_get_db
Base.metadata.create_all(bind=engine)
client = TestClient(app)


@pytest.fixture(scope="module")
def auth_headers():
    db = TestingSessionLocal()
    user = User(
        name="Integration Test User",
        email="test_e2e@neuropilot.ai",
        hashed_password=hash_password("Pass123!"),
    )
    db.add(user)
    db.commit()
    db.refresh(user)
    token = create_access_token(user.id, user.email)
    db.close()
    return {"Authorization": f"Bearer {token}"}


def test_health_endpoint():
    res = client.get("/api/settings/health")
    assert res.status_code == 200
    data = res.json()
    assert data["status"] == "healthy"
    assert data["app"] == "NeuroPilot"


def test_models_catalog():
    res = client.get("/api/settings/models")
    assert res.status_code == 200
    data = res.json()
    assert "gemini-3.5-flash-lite" in data["models"]
    assert "tools" in data["models"]["gemini-3.5-flash-lite"]["capabilities"]


def test_chat_session_lifecycle(auth_headers):
    # 1. Create session
    res = client.post("/api/chat/sessions", json={"title": "E2E Test Session"}, headers=auth_headers)
    assert res.status_code == 200
    s_id = res.json()["id"]

    # 2. List sessions
    res_list = client.get("/api/chat/sessions", headers=auth_headers)
    assert res_list.status_code == 200
    assert any(s["id"] == s_id for s in res_list.json())

    # 3. Clear session messages & verify empty message rejection
    res_clear = client.delete(f"/api/chat/sessions/{s_id}/messages", headers=auth_headers)
    assert res_clear.status_code == 200
    res_empty = client.post("/api/chat/send", json={"session_id": s_id, "message": "   "}, headers=auth_headers)
    assert res_empty.status_code == 400

    # 4. Delete session
    res_del = client.delete(f"/api/chat/sessions/{s_id}", headers=auth_headers)
    assert res_del.status_code == 200


def test_memory_lifecycle(auth_headers):
    # 1. Add memory
    res = client.post(
        "/api/memory/cards",
        json={"fact": "User prefers dark mode and concise summaries", "category": "preference", "pinned": True},
        headers=auth_headers,
    )
    assert res.status_code == 200
    card_id = res.json()["id"]
    assert res.json()["pinned"] is True

    # 2. List memories
    res_cards = client.get("/api/memory/cards", headers=auth_headers)
    assert res_cards.status_code == 200
    assert any(c["id"] == card_id for c in res_cards.json())

    # 3. Delete memory
    res_del = client.delete(f"/api/memory/cards/{card_id}", headers=auth_headers)
    assert res_del.status_code == 200


def test_task_automation_approval_flow(auth_headers):
    # 1. Propose task
    res_prop = client.post(
        "/api/tasks/propose",
        json={
            "title": "Synthesize Quarterly Report",
            "template_name": "document_synthesis",
            "parameters": {"format": "markdown"},
        },
        headers=auth_headers,
    )
    assert res_prop.status_code == 200
    task_id = res_prop.json()["id"]
    assert res_prop.json()["status"] == "pending_approval"

    # 2. Approve and execute
    res_app = client.post(f"/api/tasks/{task_id}/decision", json={"action": "approve"}, headers=auth_headers)
    assert res_app.status_code == 200
    assert res_app.json()["status"] == "completed"
    assert res_app.json()["result"]["success"] is True


def test_learning_quiz_and_progress(auth_headers):
    # 1. Submit quiz
    submission = {
        "topic": "Machine Learning Foundations",
        "difficulty": "intermediate",
        "answers": {1: 0, 2: 1},
        "questions": [
            {
                "id": 1,
                "question": "What is overfitting?",
                "options": ["High variance on unseen data", "High bias", "Zero parameters", "Perfect generalization"],
                "correct_option_index": 0,
                "explanation": "Overfitting happens when a model learns training noise.",
                "topic": "Machine Learning Foundations",
                "difficulty": "intermediate",
            },
            {
                "id": 2,
                "question": "What does gradient descent do?",
                "options": ["Increases loss", "Minimizes cost function", "Deletes data", "Inverts matrix"],
                "correct_option_index": 1,
                "explanation": "Gradient descent iteratively steps towards minimum loss.",
                "topic": "Machine Learning Foundations",
                "difficulty": "intermediate",
            },
        ],
    }
    res_quiz = client.post("/api/learning/submit-quiz", json=submission, headers=auth_headers)
    assert res_quiz.status_code == 200
    data = res_quiz.json()
    assert data["score"] == 2
    assert data["percentage"] == 100.0
    assert len(data["revision_plan"]) > 0

    # 2. Get progress
    res_prog = client.get("/api/learning/progress", headers=auth_headers)
    assert res_prog.status_code == 200
    assert res_prog.json()["total_quizzes_taken"] >= 1


def test_code_execute_sandbox(auth_headers):
    res = client.post(
        "/api/code/execute",
        json={"language": "python", "code": "print(sum(range(1, 6)))"},
        headers=auth_headers,
    )
    assert res.status_code == 200
    data = res.json()
    assert data["exit_code"] == 0, f"Code sandbox failed: {data}"
    assert data["stdout"].strip() == "15"


def test_gemini_503_failover_stream_and_complete(monkeypatch):
    from app.ai.llm import LLMClient, _MODEL_COOLDOWN_UNTIL
    import httpx

    _MODEL_COOLDOWN_UNTIL.clear()
    llm = LLMClient(model="gemini-3.5-flash", provider="gemini")
    llm.api_key = "fake-test-key"

    calls = []

    class FakeStreamResp:
        def __init__(self, status_code, lines=None, body=b""):
            self.status_code = status_code
            self._lines = lines or []
            self._body = body

        def __enter__(self):
            return self

        def __exit__(self, *args):
            return False

        def read(self):
            return self._body

        def iter_lines(self):
            return iter(self._lines)

    def fake_stream(method, url, json=None, timeout=None):
        calls.append(url)
        if "gemini-3.5-flash:" in url:
            return FakeStreamResp(503, body=b'{"error":{"code":503,"message":"High demand"}}')
        return FakeStreamResp(
            200,
            lines=['data: {"candidates":[{"content":{"parts":[{"text":"Failover OK"}]}}]}'],
        )

    class FakePostResp:
        def __init__(self, status_code, payload):
            self.status_code = status_code
            self._payload = payload
            self.text = str(payload)

        def json(self):
            return self._payload

    def fake_post(url, json=None, timeout=None):
        calls.append(url)
        if "gemini-3.5-flash:" in url:
            return FakePostResp(503, {"error": {"code": 503}})
        return FakePostResp(200, {"candidates": [{"content": {"parts": [{"text": "Complete Failover OK"}]}}]})

    monkeypatch.setattr(httpx, "stream", fake_stream)
    monkeypatch.setattr(httpx, "post", fake_post)
    monkeypatch.setattr("time.sleep", lambda *_a, **_k: None)

    chunks = [val for kind, val in llm.stream([{"role": "user", "content": "hi"}]) if kind == "text"]
    assert "".join(chunks) == "Failover OK"
    assert llm.complete([{"role": "user", "content": "hi"}]) == "Complete Failover OK"
    assert any("gemini-3.5-flash:" in u for u in calls)
    assert any("gemini-3.1-flash-lite:" in u for u in calls)


def test_knowledge_compare_schema_and_endpoint(auth_headers, monkeypatch):
    from app.ai.llm import LLMClient

    monkeypatch.setattr(LLMClient, "complete", lambda self, *a, **k: "# Comparison Report\nBoth docs match.")

    r1 = client.post(
        "/api/knowledge/upload",
        files={"file": ("a.txt", b"Alpha content about hybrid retrieval.", "text/plain")},
        data={"folder": "Test"},
        headers=auth_headers,
    )
    r2 = client.post(
        "/api/knowledge/upload",
        files={"file": ("b.txt", b"Beta content about privacy shield.", "text/plain")},
        data={"folder": "Test"},
        headers=auth_headers,
    )
    assert r1.status_code == 200 and r2.status_code == 200
    d1, d2 = r1.json()["id"], r2.json()["id"]

    cmp = client.post(
        "/api/knowledge/compare",
        json={"doc_id_1": d1, "doc_id_2": d2, "focus_topic": "architecture"},
        headers=auth_headers,
    )
    assert cmp.status_code == 200, cmp.text
    assert "Comparison Report" in cmp.json()["report_markdown"]

    client.delete(f"/api/knowledge/documents/{d1}", headers=auth_headers)
    client.delete(f"/api/knowledge/documents/{d2}", headers=auth_headers)


def test_pdf_upload_and_retrieve_rag(auth_headers):
    stream_body = b"BT /F1 12 Tf 72 720 Td (NeuroPilot Week 3 RAG Guide: Hybrid search uses ChromaDB and BM25.) Tj ET"
    pdf_bytes = (
        b"%PDF-1.4\n"
        b"1 0 obj << /Type /Catalog /Pages 2 0 R >> endobj\n"
        b"2 0 obj << /Type /Pages /Kids [3 0 R] /Count 1 >> endobj\n"
        b"3 0 obj << /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Contents 4 0 R /Resources << /Font << /F1 5 0 R >> >> >> endobj\n"
        b"4 0 obj << /Length " + str(len(stream_body)).encode() + b" >> stream\n"
        + stream_body
        + b"\nendstream endobj\n"
        b"5 0 obj << /Type /Font /Subtype /Type1 /BaseFont /Helvetica >> endobj\n"
        b"xref\n0 6\n"
        b"0000000000 65535 f \n"
        b"0000000009 00000 n \n"
        b"0000000058 00000 n \n"
        b"0000000115 00000 n \n"
        b"0000000241 00000 n \n"
        b"trailer << /Size 6 /Root 1 0 R >>\nstartxref\n380\n%%EOF"
    )

    up = client.post(
        "/api/knowledge/upload",
        files={"file": ("week3_guide.pdf", pdf_bytes, "application/pdf")},
        data={"folder": "Week3"},
        headers=auth_headers,
    )
    assert up.status_code == 200, up.text
    doc_id = up.json()["id"]
    assert up.json()["file_type"] == "pdf"
    assert up.json()["chunk_count"] >= 1

    ret = client.post(
        "/api/knowledge/retrieve",
        json={"query": "Hybrid search ChromaDB BM25", "top_k": 4},
        headers=auth_headers,
    )
    assert ret.status_code == 200, ret.text
    results = ret.json()["results"]
    assert len(results) >= 1
    assert any("ChromaDB" in r["content"] and r.get("filename") == "week3_guide.pdf" for r in results)

    client.delete(f"/api/knowledge/documents/{doc_id}", headers=auth_headers)

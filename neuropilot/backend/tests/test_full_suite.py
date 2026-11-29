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

    # 3. Delete session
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

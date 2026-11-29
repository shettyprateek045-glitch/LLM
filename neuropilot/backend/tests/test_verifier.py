"""Test Self-Verification claim extraction and evidence auditing."""

from app.ai.verifier import SelfVerificationEngine
from app.ai.llm import FakeLLM


def test_verifier_engine_with_fake_llm():
    # FakeLLM provides deterministic JSON
    fake_json = '[{"id": 1, "claim": "Python was created by Guido van Rossum", "status": "Supported", "evidence_quote": "Guido van Rossum released Python in 1991"}]'
    fake_llm = FakeLLM(canned_response=fake_json)
    engine = SelfVerificationEngine(llm=fake_llm)

    res = engine.verify_answer(
        question="Who created Python?",
        initial_answer="Python was created by Guido van Rossum in 1991.",
        evidence_passages=[{"tag": "S1", "filename": "python_history.txt", "content": "Guido van Rossum released Python in 1991."}],
    )

    assert "claims" in res
    assert len(res["claims"]) == 1
    assert res["counts"]["Supported"] == 1
    assert "1 supported" in res["summary_text"]

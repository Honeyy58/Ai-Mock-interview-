"""API integration tests for AI Mock Interviewer (Fresher Edition)."""

from __future__ import annotations

from pathlib import Path

import pytest
from fastapi.testclient import TestClient


@pytest.fixture()
def client(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> TestClient:
    data_file = tmp_path / "sessions.json"
    monkeypatch.setenv("INTERVIEWER_DATA_PATH", str(data_file))
    monkeypatch.setenv("INTERVIEWER_ENV_PATH", str(tmp_path / ".env"))
    monkeypatch.delenv("GROQ_API_KEY", raising=False)
    monkeypatch.delenv("OPENAI_API_KEY", raising=False)
    monkeypatch.delenv("GEMINI_API_KEY", raising=False)
    monkeypatch.delenv("XAI_API_KEY", raising=False)

    from api.main import app

    return TestClient(app)


SAMPLE_RESUME = (
    "Aarav Sharma - Final Year B.Tech Computer Science\n"
    "Skills: Python, SQL, Pandas, FastAPI, Git, SQLite, Data Cleaning\n"
    "Project: Built an E-commerce Revenue Dashboard using SQL and Pandas to detect duplicate orders.\n"
)


def _mock_live_llm(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setenv("GROQ_API_KEY", "gsk-test-live-key")
    monkeypatch.setenv("LLM_PROVIDER", "auto")

    from core.llm_client import LLMClient
    from core.prompts import (
        EVALUATOR_CRITIC_SYSTEM,
        INTERVIEWER_QUESTION_SYSTEM,
        REPORT_COACH_SYSTEM,
        RESUME_ANALYST_SYSTEM,
    )

    def fake_complete(self: LLMClient, system_prompt: str, user_prompt: str) -> dict:
        if system_prompt == RESUME_ANALYST_SYSTEM:
            return {"skills": ["Python", "SQL"], "probe_areas": ["SQL deduplication", "FastAPI error handling"]}
        if system_prompt == INTERVIEWER_QUESTION_SYSTEM:
            return {
                "questions": [
                    {
                        "id": f"q-{i}",
                        "category": "Technical" if i % 2 else "HR",
                        "prompt": f"Tailored interview question {i} based on your resume.",
                        "hint": f"Hint for question {i}.",
                        "model_answer": f"Structured model answer for question {i} covering trade-offs and checks.",
                    }
                    for i in range(1, 6)
                ]
            }
        if system_prompt == EVALUATOR_CRITIC_SYSTEM:
            return {
                "clarity_structure": 8.0,
                "technical_depth": 7.5,
                "relevance_impact": 8.5,
                "role_readiness": 8.0,
                "gaps": ["Add a concrete metric check after deduplication."],
                "followup_question": None,
                "model_answer": "Structured model answer covering schema checks, deduplication, and validation.",
                "key_differences": ["Model answer explicitly mentions validating pre/post revenue totals."],
            }
        if system_prompt == REPORT_COACH_SYSTEM:
            return {
                "verdict": "Strong fresher readiness with clear SQL and validation reasoning.",
                "strong_areas": [
                    {
                        "title": "Structured Reasoning",
                        "detail": "Clear step-by-step approach across answers.",
                        "evidence_quote": "First, I inspect duplicate order IDs...",
                    }
                ],
                "weak_areas": [
                    {
                        "title": "Edge Case Metrics",
                        "detail": "Include specific sanity-check thresholds.",
                        "evidence_quote": "I validate revenue totals...",
                    }
                ],
                "practice_plan": [
                    {"day": d, "title": f"Day {d} Focus", "task": f"Practice task for day {d}."}
                    for d in range(1, 8)
                ],
                "resources": [
                    {
                        "title": "SQLBolt Interactive Lessons",
                        "provider": "SQLBolt",
                        "url": "https://sqlbolt.com/",
                        "focus": "SQL joins and deduplication",
                    }
                ],
            }
        return {}

    monkeypatch.setattr(LLMClient, "complete_json", fake_complete)


def test_health_and_settings_never_expose_secret(client: TestClient, monkeypatch: pytest.MonkeyPatch) -> None:
    res = client.get("/api/health")
    assert res.status_code == 200
    assert res.json()["status"] == "ok"
    assert res.json()["mode"] == "unconfigured"

    monkeypatch.setenv("GROQ_API_KEY", "gsk-super-secret-value")
    settings = client.get("/api/settings")
    assert settings.status_code == 200
    body = settings.json()
    assert body["configured"] is True
    assert body["provider"] == "Groq"
    assert body["mode"] == "live"
    assert "gsk-super-secret-value" not in str(body)

    # Also auto-detect a Groq gsk_ key if pasted on the OPENAI_API_KEY line
    monkeypatch.delenv("GROQ_API_KEY", raising=False)
    monkeypatch.setenv("OPENAI_API_KEY", "gsk_auto_detected_key")
    auto_settings = client.get("/api/settings").json()
    assert auto_settings["provider"] == "Groq"
    assert "gsk_auto_detected_key" not in str(auto_settings)


def test_requires_api_key_when_unconfigured(client: TestClient) -> None:
    res = client.post(
        "/api/interviews",
        json={
            "resume_text": SAMPLE_RESUME,
            "role": "Data Analyst",
            "mode": "Full mix",
            "level": "Beginner",
        },
    )
    assert res.status_code == 503
    assert "API key" in res.json()["detail"]


def test_resume_parse_validation_and_success(client: TestClient) -> None:
    bad = client.post(
        "/api/resume/parse",
        files={"file": ("resume.exe", b"binary", "application/octet-stream")},
    )
    assert bad.status_code == 400
    assert "Unsupported file type" in bad.json()["detail"]

    ok = client.post(
        "/api/resume/parse",
        files={"file": ("resume.txt", SAMPLE_RESUME.encode("utf-8"), "text/plain")},
    )
    assert ok.status_code == 200
    data = ok.json()
    assert "Python" in data["skills"]
    assert "SQL" in data["skills"]
    assert data["word_count"] > 10


def test_full_interview_flow_hint_report_pdf_progress_and_delete(
    client: TestClient, monkeypatch: pytest.MonkeyPatch
) -> None:
    _mock_live_llm(monkeypatch)

    start = client.post(
        "/api/interviews",
        json={
            "resume_text": SAMPLE_RESUME,
            "filename": "aarav.txt",
            "role": "Data Analyst",
            "mode": "Full mix",
            "level": "Final year",
            "job_description": "Entry level SQL and Python analyst role.",
        },
    )
    assert start.status_code == 200
    session = start.json()["session"]
    sid = session["id"]
    assert len(session["questions"]) == 5
    assert len(session["agent_trace"]) >= 3

    # Hint once per question
    h1 = client.post(f"/api/interviews/{sid}/hint")
    assert h1.status_code == 200
    assert h1.json()["already_used"] is False
    assert h1.json()["hint"]

    h2 = client.post(f"/api/interviews/{sid}/hint")
    assert h2.status_code == 200
    assert h2.json()["already_used"] is True

    # Answer all 5 questions
    for _ in range(5):
        ans = client.post(
            f"/api/interviews/{sid}/answer",
            json={
                "answer": (
                    "First, I inspect duplicate order IDs and null customer ages using SQL and Pandas. "
                    "I validate revenue totals before and after deduplication so metrics stay accurate."
                )
            },
        )
        assert ans.status_code == 200
        ev = ans.json()["evaluation"]
        assert ev["evaluator_mode"] == "live"
        assert len(ev["dimensions"]) == 4
        assert "comparison" in ev
        assert ev["overall_score"] == 8.0

    final_session = client.get(f"/api/interviews/{sid}").json()["session"]
    assert final_session["status"] == "completed"
    assert final_session["report"] is not None

    # Report & PDF
    rep = client.get(f"/api/interviews/{sid}/report")
    assert rep.status_code == 200
    report = rep.json()["report"]
    assert report["overall_score"] == 80
    assert len(report["practice_plan"]) == 7
    assert len(report["resources"]) >= 1

    pdf = client.get(f"/api/interviews/{sid}/report/pdf")
    assert pdf.status_code == 200
    assert pdf.headers["content-type"] == "application/pdf"
    assert pdf.content.startswith(b"%PDF")

    # Progress
    prog = client.get("/api/progress")
    assert prog.status_code == 200
    pdata = prog.json()
    assert pdata["completed_sessions"] == 1
    assert len(pdata["series"]) == 1
    assert len(pdata["recent_sessions"]) == 1

    # Delete all data
    wiped = client.delete("/api/data")
    assert wiped.status_code == 200
    assert wiped.json()["deleted_sessions"] == 1

    prog_after = client.get("/api/progress").json()
    assert prog_after["total_sessions"] == 0


def test_llm_failure_returns_503_cleanly(client: TestClient, monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setenv("OPENAI_API_KEY", "sk-invalid-test-key")
    monkeypatch.setenv("LLM_PROVIDER", "openai")

    from core.llm_client import LLMClient, LLMClientError

    def boom(self: LLMClient, system_prompt: str, user_prompt: str) -> dict:
        raise LLMClientError("OpenAI API request failed. Verify your API key and network connection.")

    monkeypatch.setattr(LLMClient, "complete_json", boom)

    res = client.post(
        "/api/interviews",
        json={
            "resume_text": SAMPLE_RESUME,
            "role": "Python Developer",
            "mode": "Technical",
            "level": "Beginner",
        },
    )
    assert res.status_code == 503
    assert "OpenAI API request failed" in res.json()["detail"]


def test_spa_routes_and_custom_role_validation(client: TestClient) -> None:
    for route in ["/", "/interview", "/reports", "/progress", "/settings"]:
        resp = client.get(route)
        assert resp.status_code == 200
        assert "<!doctype html>" in resp.text.lower()

    bad_custom = client.post(
        "/api/interviews",
        json={
            "resume_text": SAMPLE_RESUME,
            "role": "Custom",
            "custom_role": "   ",
            "mode": "HR",
            "level": "Beginner",
        },
    )
    assert bad_custom.status_code == 400
    assert "Custom" in bad_custom.json()["detail"]

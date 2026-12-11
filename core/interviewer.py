"""Interview session planner and AI-generated question/hint provider."""

from __future__ import annotations

from typing import Any, Dict, List, Tuple

from core.llm_client import LLMClient, LLMClientError
from core.prompts import HINT_COACH_SYSTEM, INTERVIEWER_QUESTION_SYSTEM
from core.question_bank import build_generation_brief


def plan_interview_questions(
    *,
    role: str,
    custom_role: str,
    mode: str,
    level: str,
    job_description: str,
    resume_profile: Dict[str, Any],
    llm: LLMClient | None = None,
) -> Tuple[List[Dict[str, Any]], List[Dict[str, str]]]:
    """Generate a 5-question interview agenda dynamically from the LLM."""
    client = llm or LLMClient()
    brief = build_generation_brief(role=role, custom_role=custom_role, mode=mode, level=level)

    user_prompt = (
        f"Target Role: {brief['display_role']}\n"
        f"Experience Level: {level} ({brief['level_guide']})\n"
        f"Interview Mode: {mode} ({brief['mode_guide']})\n"
        f"Role Competency Focus: {brief['competency_focus']}\n"
        f"Resume Skills: {', '.join(resume_profile.get('skills', [])) or 'Not explicitly listed'}\n"
        f"Resume Projects: {'; '.join(resume_profile.get('projects', [])) or 'Not explicitly listed'}\n"
        f"Resume Probe Areas: {', '.join(resume_profile.get('probe_areas', [])) or 'General role readiness'}\n"
        f"Resume Summary: {resume_profile.get('summary', '')}\n"
        f"Job Description: {job_description[:1200] or 'Not provided'}\n\n"
        "Generate exactly 5 original interview questions tailored to this candidate. "
        "Return strict JSON:\n"
        '{"questions": [{"id": "q-1", "category": "Technical|HR", "prompt": "...", '
        '"hint": "...", "model_answer": "..."}]}'
    )

    res = client.complete_json(INTERVIEWER_QUESTION_SYSTEM, user_prompt)
    raw_questions = res.get("questions") if isinstance(res, dict) else None

    questions: List[Dict[str, Any]] = []
    if isinstance(raw_questions, list):
        for idx, item in enumerate(raw_questions[:5]):
            if not isinstance(item, dict):
                continue
            prompt_text = str(item.get("prompt", "")).strip()
            hint_text = str(item.get("hint", "")).strip()
            model_text = str(item.get("model_answer", "")).strip()
            if not prompt_text or not model_text:
                continue
            questions.append({
                "id": str(item.get("id") or f"q-{idx + 1}"),
                "category": str(item.get("category") or ("HR" if mode == "HR" else "Technical")),
                "prompt": prompt_text,
                "hint": hint_text,
                "model_answer": model_text,
                "is_followup": False,
            })

    if not questions:
        raise LLMClientError(
            "The AI model returned an incomplete question list. Please try starting the interview again."
        )

    trace: List[Dict[str, str]] = [
        {
            "agent": "Agenda Planner Agent",
            "action": f"Designed {len(questions)} {mode} interview slots for {brief['display_role']} ({level}).",
        },
        {
            "agent": "Interviewer Agent",
            "action": f"Generated {len(questions)} custom resume-grounded questions via {client.status().provider}.",
        },
    ]
    return questions, trace


def get_question_hint(
    session: Dict[str, Any],
    llm: LLMClient | None = None,
) -> Tuple[str, bool]:
    """Return an AI-generated hint for the current question; enforced at most once per question."""
    idx = session.get("current_index", 0)
    questions = session.get("questions", [])
    if idx >= len(questions):
        raise ValueError("No active question remaining in this session.")

    question = questions[idx]
    q_key = f"{idx}:{question.get('id', idx)}"
    used = session.setdefault("hint_used_for", [])
    already_used = q_key in used

    hint_text = str(question.get("hint", "")).strip()
    if not already_used and not hint_text:
        client = llm or LLMClient()
        res = client.complete_json(
            HINT_COACH_SYSTEM,
            (
                f"Role: {session.get('role')} ({session.get('level')})\n"
                f"Question: {question.get('prompt')}\n"
                'Return JSON: {"hint": "..."}'
            ),
        )
        hint_text = str((res or {}).get("hint", "")).strip()
        if not hint_text:
            raise LLMClientError("The AI model could not generate a hint for this question.")
        question["hint"] = hint_text

    if not already_used:
        used.append(q_key)
    return hint_text, already_used

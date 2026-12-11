"""Agentic AI orchestrator coordinating Resume Analyst, Interviewer, Evaluator, and Coach agents."""

from __future__ import annotations

from typing import Any, Dict, List

from core.evaluator import evaluate_answer
from core.interviewer import get_question_hint, plan_interview_questions
from core.llm_client import LLMClient
from core.memory import build_memory_context, create_session, get_session, save_session
from core.prompts import RESUME_ANALYST_SYSTEM
from core.report import generate_session_report
from core.resume_parser import analyze_resume_text


class AgenticInterviewOrchestrator:
    """Multi-agent coordinator for resume-aware mock interviews using live LLM calls."""

    def __init__(self, llm: LLMClient | None = None) -> None:
        self.llm = llm or LLMClient()

    def start_interview(
        self,
        *,
        resume_text: str,
        filename: str,
        role: str,
        custom_role: str,
        mode: str,
        level: str,
        job_description: str,
    ) -> Dict[str, Any]:
        """Run Resume Analyst -> Agenda Planner -> Interviewer Agent to start a session."""
        resume_profile = analyze_resume_text(resume_text, filename=filename)
        trace: List[Dict[str, str]] = [
            {
                "agent": "Resume Analyst Agent",
                "action": f"Parsed {filename} ({resume_profile['word_count']} words).",
            }
        ]

        res = self.llm.complete_json(
            RESUME_ANALYST_SYSTEM,
            (
                f"Target role: {custom_role or role}\nResume:\n{resume_text[:3500]}\n\n"
                'Return JSON: {"skills": [...], "projects": [...], "probe_areas": ["...", "...", "..."]}'
            ),
        )
        if isinstance(res, dict):
            ai_skills = res.get("skills")
            ai_projects = res.get("projects")
            probe_areas = res.get("probe_areas") or []
            if isinstance(ai_skills, list) and ai_skills:
                resume_profile["skills"] = [str(s).strip() for s in ai_skills[:12] if str(s).strip()]
            if isinstance(ai_projects, list) and ai_projects:
                resume_profile["projects"] = [str(p).strip() for p in ai_projects[:4] if str(p).strip()]
            if isinstance(probe_areas, list) and probe_areas:
                resume_profile["probe_areas"] = [str(p).strip() for p in probe_areas[:3] if str(p).strip()]
                trace.append({
                    "agent": "Resume Analyst Agent",
                    "action": f"Identified {len(resume_profile['probe_areas'])} targeted probe areas via {self.llm.status().provider}.",
                })

        questions, plan_trace = plan_interview_questions(
            role=role,
            custom_role=custom_role,
            mode=mode,
            level=level,
            job_description=job_description,
            resume_profile=resume_profile,
            llm=self.llm,
        )
        trace.extend(plan_trace)

        return create_session(
            role=role,
            custom_role=custom_role,
            mode=mode,
            level=level,
            job_description=job_description,
            resume_profile=resume_profile,
            questions=questions,
            agent_trace=trace,
        )

    def request_hint(self, session_id: str) -> Dict[str, Any]:
        session = get_session(session_id)
        if not session:
            raise KeyError("Interview session not found.")
        hint, already_used = get_question_hint(session, llm=self.llm)
        if not already_used:
            session.setdefault("agent_trace", []).append({
                "agent": "Interviewer Agent",
                "action": f"Provided AI hint for question {session['current_index'] + 1}.",
            })
            save_session(session)
        return {"hint": hint, "already_used": already_used, "session": session}

    def submit_answer(self, session_id: str, answer: str) -> Dict[str, Any]:
        session = get_session(session_id)
        if not session:
            raise KeyError("Interview session not found.")

        idx = session.get("current_index", 0)
        questions = session.get("questions", [])
        if idx >= len(questions):
            raise ValueError("All questions in this interview have already been answered.")

        current_q = questions[idx]
        memory_ctx = build_memory_context(session)
        evaluation, eval_trace = evaluate_answer(
            question=current_q,
            answer=answer,
            role=session.get("role", "Candidate"),
            level=session.get("level", "Beginner"),
            memory_context=memory_ctx,
            llm=self.llm,
        )

        turn = {
            "question_index": idx,
            "question_id": current_q.get("id"),
            "category": current_q.get("category"),
            "is_followup": bool(current_q.get("is_followup")),
            "question": current_q.get("prompt"),
            "answer": answer.strip(),
            "evaluation": evaluation,
        }
        session.setdefault("turns", []).append(turn)

        # Agentic adaptive follow-up insertion (max 1 follow-up per base question, capped at 7 total Qs)
        followup = evaluation.get("followup_question")
        if followup and not current_q.get("is_followup") and len(questions) < 7:
            followup_q = {
                "id": f"{current_q.get('id')}-followup",
                "category": current_q.get("category"),
                "prompt": followup,
                "hint": evaluation.get("followup_hint") or "",
                "model_answer": evaluation.get("followup_model_answer") or evaluation.get("model_answer", ""),
                "is_followup": True,
            }
            questions.insert(idx + 1, followup_q)

        session["current_index"] = idx + 1
        session.setdefault("agent_trace", []).extend(eval_trace)

        if session["current_index"] >= len(questions):
            session["status"] = "completed"
            report, coach_trace = generate_session_report(session, llm=self.llm)
            session["report"] = report
            session["agent_trace"].extend(coach_trace)

        save_session(session)
        return {
            "turn": turn,
            "evaluation": evaluation,
            "session": session,
        }

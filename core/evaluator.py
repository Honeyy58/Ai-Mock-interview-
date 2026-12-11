"""Answer evaluation across 4 rubric dimensions powered by the configured LLM."""

from __future__ import annotations

import difflib
import re
from typing import Any, Dict, List, Tuple

from core.llm_client import LLMClient, LLMClientError
from core.prompts import EVALUATOR_CRITIC_SYSTEM

DIMENSIONS = [
    ("clarity_structure", "Clarity & Structure"),
    ("technical_depth", "Technical Depth"),
    ("relevance_impact", "Relevance & Impact"),
    ("role_readiness", "Role Readiness"),
]


def _tokenize_sentences(text: str) -> List[str]:
    parts = re.split(r"(?<=[.!?])\s+", text.strip())
    return [p.strip() for p in parts if p.strip()]


def build_side_by_side_diff(
    user_answer: str,
    model_answer: str,
    gaps: List[str],
    llm_differences: List[str] | None = None,
) -> Dict[str, Any]:
    """Produce structured comparison blocks and key differences between user and model answers."""
    user_words = set(re.findall(r"[a-zA-Z0-9_+#.-]{3,}", user_answer.lower()))
    model_sentences = _tokenize_sentences(model_answer)
    user_sentences = _tokenize_sentences(user_answer)

    model_highlights: List[Dict[str, Any]] = []
    for sentence in model_sentences:
        tokens = set(re.findall(r"[a-zA-Z0-9_+#.-]{3,}", sentence.lower()))
        overlap = len(tokens & user_words) / max(1, len(tokens))
        model_highlights.append({
            "text": sentence,
            "kind": "covered" if overlap >= 0.35 else "missing_concept",
        })

    user_highlights: List[Dict[str, Any]] = []
    model_words = set(re.findall(r"[a-zA-Z0-9_+#.-]{3,}", model_answer.lower()))
    for sentence in user_sentences:
        tokens = set(re.findall(r"[a-zA-Z0-9_+#.-]{3,}", sentence.lower()))
        overlap = len(tokens & model_words) / max(1, len(tokens))
        user_highlights.append({
            "text": sentence,
            "kind": "aligned" if overlap >= 0.28 else "needs_precision",
        })

    similarity = round(
        difflib.SequenceMatcher(None, user_answer.lower(), model_answer.lower()).ratio() * 100
    )

    key_differences = [str(d).strip() for d in (llm_differences or []) if str(d).strip()][:4]
    if not key_differences:
        key_differences = [g for g in gaps[:3]]

    return {
        "similarity_pct": similarity,
        "user_segments": user_highlights or [{"text": user_answer.strip(), "kind": "needs_precision"}],
        "model_segments": model_highlights or [{"text": model_answer.strip(), "kind": "missing_concept"}],
        "key_differences": key_differences,
    }


def evaluate_answer(
    *,
    question: Dict[str, Any],
    answer: str,
    role: str,
    level: str,
    memory_context: str,
    llm: LLMClient | None = None,
) -> Tuple[Dict[str, Any], List[Dict[str, str]]]:
    """Evaluate a candidate answer using the configured LLM provider."""
    client = llm or LLMClient()
    trace: List[Dict[str, str]] = []

    user_prompt = (
        f"Role: {role}\nLevel: {level}\n"
        f"Prior memory:\n{memory_context}\n\n"
        f"Question: {question.get('prompt')}\n"
        f"Reference model answer: {question.get('model_answer')}\n"
        f"Candidate answer: {answer}\n\n"
        "Respond with JSON keys: clarity_structure (number 0-10), technical_depth (number 0-10), "
        "relevance_impact (number 0-10), role_readiness (number 0-10), gaps (list of 2-3 strings), "
        "followup_question (string or null), followup_hint (string or null), followup_model_answer (string or null), "
        "model_answer (string), key_differences (list of 2-4 concise strings contrasting candidate vs model answer)."
    )

    raw = client.complete_json(EVALUATOR_CRITIC_SYSTEM, user_prompt)
    if not isinstance(raw, dict):
        raise LLMClientError("Evaluator agent returned an unexpected response format.")

    dims = []
    scores = []
    for key, label in DIMENSIONS:
        val = float(raw.get(key, 0.0))
        val = max(0.0, min(10.0, round(val, 1)))
        dims.append({"key": key, "label": label, "score": val})
        scores.append(val)

    overall = round(sum(scores) / len(scores), 1)
    gaps = [str(g).strip() for g in (raw.get("gaps") or []) if str(g).strip()][:3]
    model_ans = str(raw.get("model_answer") or question.get("model_answer", "")).strip()
    if not model_ans:
        raise LLMClientError("Evaluator agent omitted the model answer.")

    followup = raw.get("followup_question")
    followup_hint = raw.get("followup_hint")
    followup_model = raw.get("followup_model_answer")
    if question.get("is_followup"):
        followup = None
        followup_hint = None
        followup_model = None
    elif followup is not None:
        followup = str(followup).strip() or None
        followup_hint = str(followup_hint).strip() if followup_hint else ""
        followup_model = str(followup_model).strip() if followup_model else ""

    llm_diffs = raw.get("key_differences")
    diff = build_side_by_side_diff(
        answer,
        model_ans,
        gaps,
        llm_diffs if isinstance(llm_diffs, list) else None,
    )

    provider_name = client.status().provider
    trace.append({
        "agent": "Evaluator Critic Agent",
        "action": f"Scored 4 rubric dimensions via {provider_name} ({overall}/10).",
    })
    if followup:
        trace.append({
            "agent": "Adaptive Planner Agent",
            "action": "Generated an adaptive follow-up question from answer gaps.",
        })

    return {
        "overall_score": overall,
        "dimensions": dims,
        "gaps": gaps,
        "followup_question": followup,
        "followup_hint": followup_hint,
        "followup_model_answer": followup_model,
        "model_answer": model_ans,
        "comparison": diff,
        "evaluator_mode": "live",
    }, trace

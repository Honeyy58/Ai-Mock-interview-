"""Progress analytics across completed and active interview sessions."""

from __future__ import annotations

from typing import Any, Dict, List

from core.memory import list_sessions


def get_progress_summary() -> Dict[str, Any]:
    """Return chronological score series and recent sessions table rows."""
    sessions = list_sessions()

    completed = [s for s in sessions if s.get("report")]
    chronological = list(reversed(completed))

    series: List[Dict[str, Any]] = []
    for idx, s in enumerate(chronological, start=1):
        report = s.get("report") or {}
        series.append({
            "index": idx,
            "session_id": s["id"],
            "label": f"S{idx}",
            "date": s.get("created_at", "")[:10],
            "role": s.get("role", ""),
            "score": report.get("overall_score", 0),
        })

    recent: List[Dict[str, Any]] = []
    for s in sessions[:15]:
        report = s.get("report") or {}
        turns = s.get("turns", [])
        avg_ten = (
            round(sum(t.get("evaluation", {}).get("overall_score", 0) for t in turns) / len(turns), 1)
            if turns
            else None
        )
        score = report.get("overall_score") if report else (int(round(avg_ten * 10)) if avg_ten is not None else None)
        recent.append({
            "id": s["id"],
            "name": s.get("name", ""),
            "role": s.get("role", ""),
            "mode": s.get("mode", ""),
            "level": s.get("level", ""),
            "status": s.get("status", "in_progress"),
            "questions_answered": len(turns),
            "total_questions": len(s.get("questions", [])),
            "score": score,
            "created_at": s.get("created_at", ""),
        })

    scores = [pt["score"] for pt in series]
    average_score = round(sum(scores) / len(scores), 1) if scores else None
    best_score = max(scores) if scores else None

    return {
        "total_sessions": len(sessions),
        "completed_sessions": len(completed),
        "average_score": average_score,
        "best_score": best_score,
        "series": series,
        "recent_sessions": recent,
    }

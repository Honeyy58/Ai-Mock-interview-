"""Persistent session memory and JSON storage for interview transcripts and progress."""

from __future__ import annotations

import json
import os
import threading
import uuid
from datetime import datetime, timezone
from pathlib import Path
from typing import Any, Dict, List, Optional

_LOCK = threading.RLock()


def _storage_path() -> Path:
    custom = os.getenv("INTERVIEWER_DATA_PATH", "").strip()
    if custom:
        return Path(custom)
    return Path(__file__).resolve().parent.parent / "data" / "sessions.json"


def _ensure_parent(path: Path) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)


def _read_store() -> Dict[str, Any]:
    path = _storage_path()
    if not path.exists():
        return {"sessions": {}}
    try:
        data = json.loads(path.read_text(encoding="utf-8"))
        if isinstance(data, dict) and isinstance(data.get("sessions"), dict):
            return data
    except Exception:
        pass
    return {"sessions": {}}


def _write_store(data: Dict[str, Any]) -> None:
    path = _storage_path()
    _ensure_parent(path)
    tmp = path.with_suffix(".tmp")
    tmp.write_text(json.dumps(data, indent=2), encoding="utf-8")
    tmp.replace(path)


def create_session(
    *,
    role: str,
    custom_role: str,
    mode: str,
    level: str,
    job_description: str,
    resume_profile: Dict[str, Any],
    questions: List[Dict[str, Any]],
    agent_trace: List[Dict[str, str]],
) -> Dict[str, Any]:
    """Create and persist a new interview session."""
    with _LOCK:
        store = _read_store()
        session_id = uuid.uuid4().hex[:10]
        now = datetime.now(timezone.utc).isoformat()
        display_role = custom_role.strip() if role == "Custom" and custom_role.strip() else role
        session_name = f"{display_role} · {mode} ({level})"

        session: Dict[str, Any] = {
            "id": session_id,
            "name": session_name,
            "role": display_role,
            "role_key": role,
            "mode": mode,
            "level": level,
            "job_description": job_description.strip(),
            "resume_profile": resume_profile,
            "created_at": now,
            "updated_at": now,
            "status": "in_progress",
            "current_index": 0,
            "questions": questions,
            "turns": [],
            "hint_used_for": [],
            "agent_trace": agent_trace,
            "report": None,
        }
        store["sessions"][session_id] = session
        _write_store(store)
        return session


def get_session(session_id: str) -> Optional[Dict[str, Any]]:
    with _LOCK:
        store = _read_store()
        return store["sessions"].get(session_id)


def save_session(session: Dict[str, Any]) -> Dict[str, Any]:
    with _LOCK:
        store = _read_store()
        session["updated_at"] = datetime.now(timezone.utc).isoformat()
        store["sessions"][session["id"]] = session
        _write_store(store)
        return session


def list_sessions() -> List[Dict[str, Any]]:
    with _LOCK:
        store = _read_store()
        sessions = list(store["sessions"].values())
        sessions.sort(key=lambda s: s.get("created_at", ""), reverse=True)
        return sessions


def delete_all_data() -> int:
    """Erase all stored interview sessions and return count deleted."""
    with _LOCK:
        store = _read_store()
        count = len(store.get("sessions", {}))
        _write_store({"sessions": {}})
        return count


def build_memory_context(session: Dict[str, Any]) -> str:
    """Summarize prior turns so the Interviewer and Evaluator agents maintain continuity."""
    turns = session.get("turns", [])
    if not turns:
        return "No previous answers yet."
    lines: List[str] = []
    for idx, turn in enumerate(turns[-3:], start=max(1, len(turns) - 2)):
        score = turn.get("evaluation", {}).get("overall_score", 0)
        gaps = ", ".join(turn.get("evaluation", {}).get("gaps", [])[:2])
        lines.append(
            f"Q{idx}: {turn.get('question', '')[:110]} | Score: {score}/10 | Gaps: {gaps or 'None'}"
        )
    return "\n".join(lines)

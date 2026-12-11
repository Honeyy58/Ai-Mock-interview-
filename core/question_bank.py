"""Role and level competency guidelines for dynamic AI question generation.

No hardcoded interview questions, hints, or model answers are stored here;
all interview content is generated dynamically by the LLM via the configured API key.
"""

from __future__ import annotations

from typing import Dict

ROLE_COMPETENCY_FOCUS: Dict[str, str] = {
    "Data Analyst": (
        "SQL joins and aggregations, data cleaning (duplicates, missing values, outliers), "
        "metric diagnosis, summary statistics (mean vs median, percentiles), and stakeholder storytelling."
    ),
    "Python Developer": (
        "Core Python data structures and complexity, language semantics (mutability, scopes, generators), "
        "REST API design (FastAPI/Flask), concurrency vs CPU-bound work, debugging, and automated testing."
    ),
    "Custom": (
        "Core engineering problem-solving, project architecture trade-offs from the resume, "
        "debugging methodology, testing habits, and role-specific fundamentals."
    ),
}

MODE_DISTRIBUTION_GUIDE: Dict[str, str] = {
    "HR": "All 5 questions must be behavioral/situational (STAR format, teamwork, fast learning, feedback, motivation).",
    "Technical": "All 5 questions must be technical/problem-solving tailored to the role and resume.",
    "Full mix": "Include 3 Technical questions and 2 HR/behavioral questions interleaved cleanly.",
}


def build_generation_brief(role: str, custom_role: str, mode: str, level: str) -> Dict[str, str]:
    """Return dynamic focus instructions for the Interviewer Agent without hardcoded questions."""
    display_role = custom_role.strip() if role == "Custom" and custom_role.strip() else role
    competency = ROLE_COMPETENCY_FOCUS.get(role, ROLE_COMPETENCY_FOCUS["Custom"])
    mode_guide = MODE_DISTRIBUTION_GUIDE.get(mode, MODE_DISTRIBUTION_GUIDE["Full mix"])
    level_guide = (
        "Calibrate difficulty for an internship/entry-level beginner focusing on clarity and fundamentals."
        if level == "Beginner"
        else "Calibrate difficulty for a final-year candidate expecting capstone depth, trade-offs, and debugging."
    )
    return {
        "display_role": display_role,
        "competency_focus": competency,
        "mode_guide": mode_guide,
        "level_guide": level_guide,
    }

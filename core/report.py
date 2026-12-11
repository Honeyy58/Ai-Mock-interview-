"""Final interview report synthesis via Coach Agent and PDF generation."""

from __future__ import annotations

import io
from typing import Any, Dict, List, Tuple

from reportlab.lib.pagesizes import letter
from reportlab.lib.styles import ParagraphStyle, getSampleStyleSheet
from reportlab.lib.units import inch
from reportlab.platypus import Paragraph, SimpleDocTemplate, Spacer

from core.llm_client import LLMClient, LLMClientError
from core.prompts import REPORT_COACH_SYSTEM


def generate_session_report(
    session: Dict[str, Any],
    llm: LLMClient | None = None,
) -> Tuple[Dict[str, Any], List[Dict[str, str]]]:
    """Generate final diagnostic report, 7-day plan, and resources from the live LLM Coach Agent."""
    client = llm or LLMClient()
    turns = session.get("turns", [])

    if not turns:
        return {
            "overall_score": 0,
            "score_ten": 0.0,
            "verdict": "Complete at least one interview question to generate a full diagnostic report.",
            "strong_areas": [],
            "weak_areas": [],
            "practice_plan": [],
            "resources": [],
        }, []

    avg_ten = round(
        sum(t.get("evaluation", {}).get("overall_score", 0) for t in turns) / len(turns),
        1,
    )
    overall_pct = int(round(avg_ten * 10))

    transcript_lines = []
    for i, t in enumerate(turns, start=1):
        transcript_lines.append(
            f"Q{i}: {t.get('question')}\n"
            f"A{i}: {t.get('answer')}\n"
            f"Score: {t.get('evaluation', {}).get('overall_score')}/10\n"
            f"Gaps: {', '.join(t.get('evaluation', {}).get('gaps', []))}"
        )

    raw = client.complete_json(
        REPORT_COACH_SYSTEM,
        (
            f"Role: {session.get('role')} ({session.get('level')})\n"
            f"Average Score: {overall_pct}/100\n\n"
            + "\n\n".join(transcript_lines)
            + "\n\nReturn strict JSON with keys: verdict (1 concise sentence), "
            "strong_areas (list of {title, detail, evidence_quote}), "
            "weak_areas (list of {title, detail, evidence_quote}), "
            "practice_plan (list of 7 items {day, title, task}), "
            "resources (list of 4-5 free learning resources {title, provider, url, focus})."
        ),
    )

    if not isinstance(raw, dict):
        raise LLMClientError("Coach Report Agent returned an unexpected response format.")

    verdict = str(raw.get("verdict") or "").strip()
    if not verdict:
        raise LLMClientError("Coach Report Agent omitted the summary verdict.")

    strong_areas = [
        {
            "title": str(item.get("title", "Strength")),
            "detail": str(item.get("detail", "")),
            "evidence_quote": str(item.get("evidence_quote", "")),
        }
        for item in (raw.get("strong_areas") or [])[:3]
        if isinstance(item, dict)
    ]

    weak_areas = [
        {
            "title": str(item.get("title", "Growth Area")),
            "detail": str(item.get("detail", "")),
            "evidence_quote": str(item.get("evidence_quote", "")),
        }
        for item in (raw.get("weak_areas") or [])[:3]
        if isinstance(item, dict)
    ]

    practice_plan = []
    for idx, item in enumerate((raw.get("practice_plan") or [])[:7], start=1):
        if isinstance(item, dict):
            practice_plan.append({
                "day": int(item.get("day", idx)),
                "title": str(item.get("title", f"Day {idx}")),
                "task": str(item.get("task", "")),
            })

    raw_resources = raw.get("resources") or []
    resources = [
        {
            "title": str(r.get("title", "")).strip(),
            "provider": str(r.get("provider", "Resource")).strip(),
            "url": str(r.get("url", "")).strip(),
            "focus": str(r.get("focus", "")).strip(),
        }
        for r in raw_resources[:5]
        if isinstance(r, dict) and str(r.get("title", "")).strip() and str(r.get("url", "")).strip()
    ]

    report = {
        "overall_score": overall_pct,
        "score_ten": avg_ten,
        "verdict": verdict,
        "strong_areas": strong_areas,
        "weak_areas": weak_areas,
        "practice_plan": practice_plan,
        "resources": resources,
    }

    trace = [{
        "agent": "Coach Report Agent",
        "action": f"Synthesized final report ({overall_pct}/100) and 7-day plan via {client.status().provider}.",
    }]
    return report, trace


def build_report_pdf(session: Dict[str, Any]) -> bytes:
    """Render a clean downloadable PDF of the session report."""
    report = session.get("report")
    if not report:
        raise ValueError("Report has not been generated for this session yet.")

    buf = io.BytesIO()
    doc = SimpleDocTemplate(
        buf,
        pagesize=letter,
        leftMargin=0.75 * inch,
        rightMargin=0.75 * inch,
        topMargin=0.75 * inch,
        bottomMargin=0.75 * inch,
        title=f"Interview Report - {session.get('name', 'Session')}",
    )
    styles = getSampleStyleSheet()
    title_style = ParagraphStyle(
        "ReportTitle", parent=styles["Heading1"], fontSize=18, spaceAfter=6
    )
    sub_style = ParagraphStyle(
        "ReportSub", parent=styles["Normal"], fontSize=10, textColor="#525866", spaceAfter=14
    )
    h2_style = ParagraphStyle(
        "SectionH2", parent=styles["Heading2"], fontSize=13, spaceBefore=12, spaceAfter=6
    )
    body_style = ParagraphStyle(
        "Body", parent=styles["Normal"], fontSize=10, leading=14, spaceAfter=6
    )

    story = [
        Paragraph("PrepBench — AI Mock Interviewer (Fresher Edition)", sub_style),
        Paragraph(f"Final Report: {session.get('name', 'Interview Session')}", title_style),
        Paragraph(
            f"Overall Score: <b>{report.get('overall_score', 0)}/100</b> &mdash; {report.get('verdict', '')}",
            body_style,
        ),
        Spacer(1, 8),
        Paragraph("Strong Areas", h2_style),
    ]

    for item in report.get("strong_areas", []):
        story.append(Paragraph(f"<b>{item.get('title', '')}</b>: {item.get('detail', '')}", body_style))
        if item.get("evidence_quote"):
            story.append(Paragraph(f"<i>Evidence: \"{item['evidence_quote']}\"</i>", body_style))

    story.append(Paragraph("Areas to Improve", h2_style))
    for item in report.get("weak_areas", []):
        story.append(Paragraph(f"<b>{item.get('title', '')}</b>: {item.get('detail', '')}", body_style))
        if item.get("evidence_quote"):
            story.append(Paragraph(f"<i>Evidence: \"{item['evidence_quote']}\"</i>", body_style))

    story.append(Paragraph("7-Day Practice Plan", h2_style))
    for step in report.get("practice_plan", []):
        story.append(
            Paragraph(f"<b>Day {step.get('day')}: {step.get('title', '')}</b> — {step.get('task', '')}", body_style)
        )

    story.append(Paragraph("Free Resources", h2_style))
    for res in report.get("resources", []):
        story.append(
            Paragraph(f"<b>{res.get('title', '')}</b> ({res.get('provider', '')}) — {res.get('url', '')}", body_style)
        )

    doc.build(story)
    return buf.getvalue()

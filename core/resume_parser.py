"""Resume file parsing and structured skill/project extraction."""

from __future__ import annotations

import io
import re
from pathlib import Path
from typing import Any, Dict, List

from docx import Document
from pypdf import PdfReader

MAX_RESUME_BYTES = 5 * 1024 * 1024  # 5 MB
ALLOWED_EXTENSIONS = {".pdf", ".docx", ".txt", ".md"}

KNOWN_SKILLS = [
    "python", "sql", "pandas", "numpy", "excel", "power bi", "tableau",
    "fastapi", "flask", "django", "react", "javascript", "typescript",
    "html", "css", "postgresql", "mysql", "sqlite", "mongodb", "git",
    "docker", "aws", "statistics", "scikit-learn", "matplotlib", "pytest",
    "rest api", "etl", "data cleaning", "machine learning", "nlp",
]


class ResumeParseError(ValueError):
    """Raised on unsupported file type, size, or unreadable resume content."""


def extract_text_from_bytes(filename: str, content: bytes) -> str:
    """Extract plain text from uploaded PDF, DOCX, TXT, or MD bytes."""
    if not content:
        raise ResumeParseError("The uploaded file is empty.")
    if len(content) > MAX_RESUME_BYTES:
        raise ResumeParseError("Resume exceeds the 5 MB file size limit.")

    ext = Path(filename or "").suffix.lower()
    if ext not in ALLOWED_EXTENSIONS:
        raise ResumeParseError(
            "Unsupported file type. Upload a PDF, DOCX, TXT, or MD resume."
        )

    if ext in {".txt", ".md"}:
        text = content.decode("utf-8", errors="replace").strip()
    elif ext == ".pdf":
        try:
            reader = PdfReader(io.BytesIO(content))
            pages = [page.extract_text() or "" for page in reader.pages]
            text = "\n".join(pages).strip()
        except Exception as exc:
            raise ResumeParseError("Could not read text from this PDF file.") from exc
    elif ext == ".docx":
        try:
            doc = Document(io.BytesIO(content))
            text = "\n".join(p.text for p in doc.paragraphs if p.text.strip()).strip()
        except Exception as exc:
            raise ResumeParseError("Could not read text from this DOCX file.") from exc
    else:
        text = ""

    if len(text) < 20:
        raise ResumeParseError(
            "Could not extract enough readable text from the resume. Try a text-based PDF, DOCX, or TXT file."
        )
    return text


def analyze_resume_text(text: str, filename: str = "resume.txt") -> Dict[str, Any]:
    """Deterministically extract skills, projects, education, and summary metadata."""
    lower = text.lower()
    found_skills: List[str] = []
    for skill in KNOWN_SKILLS:
        pattern = r"\b" + re.escape(skill) + r"\b"
        if re.search(pattern, lower):
            found_skills.append(skill.title() if len(skill) > 3 else skill.upper())

    lines = [line.strip() for line in text.splitlines() if line.strip()]
    projects: List[str] = []
    for idx, line in enumerate(lines):
        if any(k in line.lower() for k in ["project", "built", "developed", "dashboard", "api", "pipeline"]):
            if 10 < len(line) <= 140 and line not in projects:
                projects.append(line)
            if len(projects) >= 3:
                break

    education = ""
    for line in lines:
        if any(k in line.lower() for k in ["b.tech", "b.e", "b.sc", "bca", "mca", "bachelor", "master", "university", "college"]):
            education = line[:120]
            break

    word_count = len(re.findall(r"\w+", text))
    snippet = " ".join(lines[:4])[:240]

    return {
        "filename": filename,
        "word_count": word_count,
        "skills": found_skills[:12],
        "projects": projects,
        "education": education or "Education details not explicitly matched",
        "summary": snippet,
        "raw_text": text[:6000],
    }

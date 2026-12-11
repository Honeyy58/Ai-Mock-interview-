"""FastAPI application exposing JSON endpoints and serving the React frontend."""

from __future__ import annotations

from dataclasses import asdict
from pathlib import Path
from typing import Optional

from fastapi import FastAPI, File, Form, HTTPException, Request, UploadFile
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse, HTMLResponse, JSONResponse, Response
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel, Field

from core.agent import AgenticInterviewOrchestrator
from core.llm_client import LLMClientError, get_provider_status
from core.memory import delete_all_data, get_session, list_sessions, save_session
from core.progress import get_progress_summary
from core.report import build_report_pdf, generate_session_report
from core.resume_parser import ResumeParseError, analyze_resume_text, extract_text_from_bytes

BASE_DIR = Path(__file__).resolve().parent.parent
FRONTEND_DIST = BASE_DIR / "frontend" / "dist"

app = FastAPI(
    title="AI Mock Interviewer (Fresher Edition)",
    version="2.0.0",
    docs_url="/api/docs",
    openapi_url="/api/openapi.json",
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=["http://localhost:5173", "http://127.0.0.1:5173", "http://localhost:8000", "http://127.0.0.1:8000"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


@app.exception_handler(LLMClientError)
async def llm_exception_handler(_request: Request, exc: LLMClientError) -> JSONResponse:
    return JSONResponse(status_code=503, content={"detail": str(exc)})


@app.exception_handler(Exception)
async def safe_exception_handler(_request: Request, exc: Exception) -> JSONResponse:
    if isinstance(exc, HTTPException):
        return JSONResponse(status_code=exc.status_code, content={"detail": str(exc.detail)})
    return JSONResponse(
        status_code=500,
        content={"detail": "Something went wrong while processing your request. Please try again."},
    )


class StartInterviewJson(BaseModel):
    resume_text: str = Field(..., min_length=20)
    filename: str = "resume.txt"
    role: str = "Data Analyst"
    custom_role: str = ""
    mode: str = "Full mix"
    level: str = "Beginner"
    job_description: str = ""


class AnswerSubmission(BaseModel):
    answer: str = Field(..., min_length=1)


def _orchestrator() -> AgenticInterviewOrchestrator:
    return AgenticInterviewOrchestrator()


@app.get("/api/health")
def health() -> dict:
    status = get_provider_status()
    return {"status": "ok", "mode": status.mode, "provider": status.provider}


@app.get("/api/settings")
def read_settings() -> dict:
    status = get_provider_status()
    return asdict(status)


@app.post("/api/resume/parse")
async def parse_resume(file: UploadFile = File(...)) -> dict:
    content = await file.read()
    try:
        text = extract_text_from_bytes(file.filename or "resume.txt", content)
        profile = analyze_resume_text(text, filename=file.filename or "resume.txt")
        return profile
    except ResumeParseError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc


@app.post("/api/interviews")
async def start_interview(
    request: Request,
    file: Optional[UploadFile] = File(default=None),
    resume_text: Optional[str] = Form(default=None),
    filename: str = Form(default="resume.txt"),
    role: str = Form(default="Data Analyst"),
    custom_role: str = Form(default=""),
    mode: str = Form(default="Full mix"),
    level: str = Form(default="Beginner"),
    job_description: str = Form(default=""),
) -> dict:
    content_type = request.headers.get("content-type", "")
    if "application/json" in content_type:
        body = await request.json()
        payload = StartInterviewJson(**body)
        extracted_text = payload.resume_text.strip()
        final_filename = payload.filename
        role = payload.role
        custom_role = payload.custom_role
        mode = payload.mode
        level = payload.level
        job_description = payload.job_description
    else:
        if file is not None:
            raw = await file.read()
            try:
                extracted_text = extract_text_from_bytes(file.filename or "resume.txt", raw)
            except ResumeParseError as exc:
                raise HTTPException(status_code=400, detail=str(exc)) from exc
            final_filename = file.filename or "resume.txt"
        elif resume_text and len(resume_text.strip()) >= 20:
            extracted_text = resume_text.strip()
            final_filename = filename
        else:
            raise HTTPException(
                status_code=400,
                detail="Please upload a resume file or provide at least 20 characters of resume text.",
            )

    if role == "Custom" and not custom_role.strip():
        raise HTTPException(
            status_code=400,
            detail="Please enter a target role name when Custom is selected.",
        )

    if role not in {"Data Analyst", "Python Developer", "Custom"}:
        raise HTTPException(status_code=400, detail="Unsupported role selected.")
    if mode not in {"HR", "Technical", "Full mix"}:
        raise HTTPException(status_code=400, detail="Unsupported interview mode selected.")
    if level not in {"Beginner", "Final year"}:
        raise HTTPException(status_code=400, detail="Unsupported experience level selected.")

    session = _orchestrator().start_interview(
        resume_text=extracted_text,
        filename=final_filename,
        role=role,
        custom_role=custom_role,
        mode=mode,
        level=level,
        job_description=job_description,
    )
    return {"session": session}


@app.get("/api/interviews")
def get_all_interviews() -> dict:
    sessions = list_sessions()
    summaries = [
        {
            "id": s["id"],
            "name": s["name"],
            "role": s["role"],
            "mode": s["mode"],
            "level": s["level"],
            "status": s["status"],
            "current_index": s["current_index"],
            "total_questions": len(s.get("questions", [])),
            "created_at": s["created_at"],
            "overall_score": (s.get("report") or {}).get("overall_score"),
        }
        for s in sessions
    ]
    return {"sessions": summaries}


@app.get("/api/interviews/{session_id}")
def get_interview(session_id: str) -> dict:
    session = get_session(session_id)
    if not session:
        raise HTTPException(status_code=404, detail="Interview session not found.")
    return {"session": session}


@app.post("/api/interviews/{session_id}/hint")
def request_hint(session_id: str) -> dict:
    try:
        return _orchestrator().request_hint(session_id)
    except KeyError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc


@app.post("/api/interviews/{session_id}/answer")
def submit_answer(session_id: str, payload: AnswerSubmission) -> dict:
    clean = payload.answer.strip()
    if len(clean) < 5:
        raise HTTPException(
            status_code=400,
            detail="Please write at least a brief sentence before submitting your answer.",
        )
    try:
        return _orchestrator().submit_answer(session_id, clean)
    except KeyError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc


@app.get("/api/interviews/{session_id}/report")
def get_interview_report(session_id: str) -> dict:
    session = get_session(session_id)
    if not session:
        raise HTTPException(status_code=404, detail="Interview session not found.")
    if not session.get("report"):
        report, trace = generate_session_report(session)
        if session.get("turns"):
            session["report"] = report
            session.setdefault("agent_trace", []).extend(trace)
            save_session(session)
        return {"session": session, "report": report}
    return {"session": session, "report": session["report"]}


@app.get("/api/interviews/{session_id}/report/pdf")
def download_report_pdf(session_id: str) -> Response:
    session = get_session(session_id)
    if not session:
        raise HTTPException(status_code=404, detail="Interview session not found.")
    try:
        pdf_bytes = build_report_pdf(session)
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc
    filename = f"interview-report-{session_id}.pdf"
    return Response(
        content=pdf_bytes,
        media_type="application/pdf",
        headers={"Content-Disposition": f'attachment; filename="{filename}"'},
    )


@app.get("/api/progress")
def read_progress() -> dict:
    return get_progress_summary()


@app.delete("/api/data")
def wipe_data() -> dict:
    deleted = delete_all_data()
    return {"deleted_sessions": deleted}


if (FRONTEND_DIST / "assets").exists():
    app.mount("/assets", StaticFiles(directory=str(FRONTEND_DIST / "assets")), name="assets")


@app.get("/{full_path:path}", include_in_schema=False)
def serve_spa(full_path: str) -> Response:
    if full_path.startswith("api/"):
        raise HTTPException(status_code=404, detail="Endpoint not found.")

    if FRONTEND_DIST.exists():
        candidate = FRONTEND_DIST / full_path
        if full_path and candidate.is_file():
            return FileResponse(str(candidate))
        index_file = FRONTEND_DIST / "index.html"
        if index_file.exists():
            return FileResponse(str(index_file))

    return HTMLResponse(
        content=(
            "<!doctype html><html lang='en'><head><title>AI Mock Interviewer</title></head>"
            "<body><h1>Frontend build not found</h1>"
            "<p>Run <code>npm --prefix frontend run build</code> to build the React UI.</p></body></html>"
        ),
        status_code=200,
    )

"""Provider-agnostic LLM client supporting Groq, OpenAI, Gemini, and xAI Grok via .env."""

from __future__ import annotations

import json
import os
import re
from dataclasses import dataclass
from pathlib import Path
from typing import Any

import httpx
from dotenv import load_dotenv

DEFAULT_ENV_PATH = Path(__file__).resolve().parent.parent / ".env"
DEFAULT_GROQ_MODEL = "openai/gpt-oss-120b"
_GROQ_PREFERRED_MODELS = [
    "openai/gpt-oss-120b",
    "llama-3.3-70b-versatile",
    "qwen/qwen3.8-27b",
    "openai/gpt-oss-20b",
    "llama-3.1-8b-instant",
]
_RESOLVED_GROQ_MODELS: dict[str, str] = {}


def _env_path() -> Path:
    custom = os.getenv("INTERVIEWER_ENV_PATH", "").strip()
    return Path(custom) if custom else DEFAULT_ENV_PATH


load_dotenv(dotenv_path=_env_path())


@dataclass(frozen=True)
class ProviderStatus:
    provider: str
    configured: bool
    model: str
    mode: str  # "live" or "unconfigured"
    message: str


def _clean_env(name: str) -> str:
    return os.getenv(name, "").strip()


def _detect_provider_from_key(key: str) -> str | None:
    if key.startswith("gsk_"):
        return "groq"
    if key.startswith("xai-"):
        return "xai"
    if key.startswith("AIza"):
        return "gemini"
    if key.startswith("sk-"):
        return "openai"
    return None


def get_provider_status() -> ProviderStatus:
    """Inspect .env without ever returning or logging the secret key value."""
    load_dotenv(dotenv_path=_env_path(), override=True)
    preferred = _clean_env("LLM_PROVIDER").lower() or "auto"
    groq_key = _clean_env("GROQ_API_KEY")
    openai_key = _clean_env("OPENAI_API_KEY")
    gemini_key = _clean_env("GEMINI_API_KEY")
    xai_key = _clean_env("XAI_API_KEY")

    # Auto-route if a Groq/Gemini/xAI key was pasted into OPENAI_API_KEY
    if not groq_key and openai_key and _detect_provider_from_key(openai_key) == "groq":
        groq_key = openai_key
        openai_key = ""
    if not xai_key and openai_key and _detect_provider_from_key(openai_key) == "xai":
        xai_key = openai_key
        openai_key = ""
    if not gemini_key and openai_key and _detect_provider_from_key(openai_key) == "gemini":
        gemini_key = openai_key
        openai_key = ""

    if preferred in {"groq", "auto"} and groq_key:
        model = _RESOLVED_GROQ_MODELS.get(groq_key) or _clean_env("GROQ_MODEL") or DEFAULT_GROQ_MODEL
        return ProviderStatus(
            provider="Groq",
            configured=True,
            model=model,
            mode="live",
            message=f"Connected to Groq ({model}) via .env configuration.",
        )

    if preferred in {"openai", "auto"} and openai_key:
        model = _clean_env("OPENAI_MODEL") or "gpt-4o-mini"
        return ProviderStatus(
            provider="OpenAI",
            configured=True,
            model=model,
            mode="live",
            message=f"Connected to OpenAI ({model}) via .env configuration.",
        )

    if preferred in {"gemini", "auto"} and gemini_key:
        model = _clean_env("GEMINI_MODEL") or "gemini-2.5-flash"
        return ProviderStatus(
            provider="Google Gemini",
            configured=True,
            model=model,
            mode="live",
            message=f"Connected to Google Gemini ({model}) via .env configuration.",
        )

    if preferred in {"xai", "grok", "auto"} and xai_key:
        model = _clean_env("XAI_MODEL") or "grok-3-mini"
        return ProviderStatus(
            provider="xAI Grok",
            configured=True,
            model=model,
            mode="live",
            message=f"Connected to xAI Grok ({model}) via .env configuration.",
        )

    return ProviderStatus(
        provider="Not configured",
        configured=False,
        model="—",
        mode="unconfigured",
        message="No API key detected in .env. Add GROQ_API_KEY, OPENAI_API_KEY, or GEMINI_API_KEY and restart the server.",
    )


def _extract_json(text: str) -> dict[str, Any]:
    cleaned = text.strip()
    fence = re.search(r"```(?:json)?\s*(\{.*?\})\s*```", cleaned, re.DOTALL)
    if fence:
        cleaned = fence.group(1)
    else:
        brace = re.search(r"(\{.*\})", cleaned, re.DOTALL)
        if brace:
            cleaned = brace.group(1)
    return json.loads(cleaned)


def _discover_groq_model(api_key: str, timeout: float) -> str | None:
    """Query Groq /v1/models and pick the best accessible text chat model."""
    try:
        with httpx.Client(timeout=timeout) as client:
            resp = client.get(
                "https://api.groq.com/openai/v1/models",
                headers={"Authorization": f"Bearer {api_key}"},
            )
            resp.raise_for_status()
            ids = [m.get("id", "") for m in resp.json().get("data", []) if isinstance(m, dict)]
    except Exception:
        return None

    for candidate in _GROQ_PREFERRED_MODELS:
        if candidate in ids:
            _RESOLVED_GROQ_MODELS[api_key] = candidate
            return candidate

    excluded = ("whisper", "guard", "orpheus", "safeguard")
    for mid in ids:
        if mid and not any(ex in mid.lower() for ex in excluded):
            _RESOLVED_GROQ_MODELS[api_key] = mid
            return mid
    return None


class LLMClientError(RuntimeError):
    """Raised when no API key is configured or an LLM provider request fails."""


class LLMClient:
    """Thin HTTP client for Groq, OpenAI, Gemini, and xAI Grok JSON completions."""

    def __init__(self, timeout: float = 45.0) -> None:
        self.timeout = timeout

    def status(self) -> ProviderStatus:
        return get_provider_status()

    def is_live(self) -> bool:
        return self.status().configured

    def complete_json(self, system_prompt: str, user_prompt: str) -> dict[str, Any]:
        status = self.status()
        if not status.configured:
            raise LLMClientError(
                "No LLM API key configured in .env. Add GROQ_API_KEY, OPENAI_API_KEY, or GEMINI_API_KEY to continue."
            )

        if status.provider == "Groq":
            api_key = _clean_env("GROQ_API_KEY") or _clean_env("OPENAI_API_KEY")
            return self._call_openai_compatible(
                url="https://api.groq.com/openai/v1/chat/completions",
                api_key=api_key,
                provider_name="Groq",
                system_prompt=system_prompt,
                user_prompt=user_prompt,
                model=status.model,
            )
        if status.provider == "OpenAI":
            return self._call_openai_compatible(
                url="https://api.openai.com/v1/chat/completions",
                api_key=_clean_env("OPENAI_API_KEY"),
                provider_name="OpenAI",
                system_prompt=system_prompt,
                user_prompt=user_prompt,
                model=status.model,
            )
        if status.provider == "xAI Grok":
            api_key = _clean_env("XAI_API_KEY") or _clean_env("OPENAI_API_KEY")
            return self._call_openai_compatible(
                url="https://api.x.ai/v1/chat/completions",
                api_key=api_key,
                provider_name="xAI Grok",
                system_prompt=system_prompt,
                user_prompt=user_prompt,
                model=status.model,
            )
        if status.provider == "Google Gemini":
            return self._call_gemini(system_prompt, user_prompt, status.model)
        raise LLMClientError(f"Unsupported LLM provider: {status.provider}")

    def _call_openai_compatible(
        self,
        *,
        url: str,
        api_key: str,
        provider_name: str,
        system_prompt: str,
        user_prompt: str,
        model: str,
    ) -> dict[str, Any]:
        headers = {
            "Authorization": f"Bearer {api_key}",
            "Content-Type": "application/json",
        }

        def _post(target_model: str) -> httpx.Response:
            payload = {
                "model": target_model,
                "temperature": 0.4,
                "response_format": {"type": "json_object"},
                "messages": [
                    {"role": "system", "content": system_prompt},
                    {"role": "user", "content": user_prompt},
                ],
            }
            with httpx.Client(timeout=self.timeout) as client:
                return client.post(url, headers=headers, json=payload)

        try:
            resp = _post(model)
            if resp.status_code == 404 and provider_name == "Groq":
                discovered = _discover_groq_model(api_key, self.timeout)
                if discovered and discovered != model:
                    resp = _post(discovered)

            if resp.status_code >= 400:
                detail = ""
                try:
                    detail = resp.json().get("error", {}).get("message", "")
                except Exception:
                    detail = ""
                suffix = f" ({detail})" if detail else f" (HTTP {resp.status_code})"
                raise LLMClientError(f"{provider_name} API request failed{suffix}.")

            data = resp.json()
            content = data["choices"][0]["message"]["content"]
            return _extract_json(content)
        except LLMClientError:
            raise
        except Exception as exc:
            raise LLMClientError(
                f"{provider_name} API request failed. Verify your API key, model name, and network connection."
            ) from exc

    def _call_gemini(self, system_prompt: str, user_prompt: str, model: str) -> dict[str, Any]:
        api_key = _clean_env("GEMINI_API_KEY")
        url = (
            f"https://generativelanguage.googleapis.com/v1beta/models/"
            f"{model}:generateContent?key={api_key}"
        )
        payload = {
            "systemInstruction": {"parts": [{"text": system_prompt}]},
            "contents": [{"role": "user", "parts": [{"text": user_prompt}]}],
            "generationConfig": {
                "temperature": 0.4,
                "responseMimeType": "application/json",
            },
        }
        try:
            with httpx.Client(timeout=self.timeout) as client:
                resp = client.post(url, json=payload)
                resp.raise_for_status()
                data = resp.json()
            text = data["candidates"][0]["content"]["parts"][0]["text"]
            return _extract_json(text)
        except Exception as exc:
            raise LLMClientError(
                "Gemini API request failed. Verify your API key, model name, and network connection."
            ) from exc

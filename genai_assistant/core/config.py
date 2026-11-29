"""Central configuration: providers, defaults and environment handling."""

from __future__ import annotations

import os
from dataclasses import dataclass

from dotenv import load_dotenv

load_dotenv()

# Every provider below speaks the OpenAI Chat Completions API (incl. tool calling).
PROVIDERS: dict[str, dict] = {
    "gemini": {
        "label": "Google Gemini (Official AI Studio)",
        "base_url": "https://generativelanguage.googleapis.com/v1beta",
        "key_env": "GEMINI_API_KEY",
        "default_model": "gemini-3.5-flash-lite",
        "models": ["gemini-3.5-flash-lite", "gemini-3.5-flash", "gemini-flash-latest"],
    },
    "groq": {
        "label": "Groq (free, very fast)",
        "base_url": "https://api.groq.com/openai/v1",
        "key_env": "GROQ_API_KEY",
        "default_model": "llama-3.3-70b-versatile",
        "models": ["llama-3.3-70b-versatile", "llama-3.1-8b-instant"],
    },
    "openai": {
        "label": "OpenAI",
        "base_url": None,
        "key_env": "OPENAI_API_KEY",
        "default_model": "gpt-4o-mini",
        "models": ["gpt-4o-mini", "gpt-4o"],
    },
    "ollama": {
        "label": "Ollama (local, offline)",
        "base_url": os.getenv("OLLAMA_BASE_URL", "http://localhost:11434/v1"),
        "key_env": None,
        "default_model": "llama3.2",
        "models": ["llama3.2"],
    },
}

DB_PATH = os.getenv("DB_PATH", "data/assistant.db")
APP_TIMEZONE = os.getenv("APP_TIMEZONE", "UTC")
APP_API_KEY = os.getenv("APP_API_KEY", "").strip()  # protects the REST API if set
MAX_UPLOAD_MB = int(os.getenv("MAX_UPLOAD_MB", "20"))


def api_key_for(provider: str) -> str | None:
    cfg = PROVIDERS[provider]
    if cfg["key_env"] is None:
        return "ollama"  # local server needs no key
    return os.getenv(cfg["key_env"], "").strip() or None


def configured_providers() -> list[str]:
    """Providers that have an API key available (Ollama always listed)."""
    return [p for p in PROVIDERS if api_key_for(p)]


@dataclass
class Settings:
    provider: str = os.getenv("LLM_PROVIDER", "gemini")
    model: str = os.getenv("LLM_MODEL", "")
    temperature: float = 0.5
    max_tokens: int = 1500
    history_window: int = 12      # most-recent messages sent verbatim
    summarize_after: int = 20     # compress older messages once this many are unsummarised
    rag_top_k: int = 4            # document passages injected per question
    enable_tools: bool = True
    enable_web: bool = True       # web_search + fetch_url tools

    def __post_init__(self) -> None:
        if self.provider not in PROVIDERS:
            self.provider = "groq"
        if self.summarize_after <= self.history_window:
            self.summarize_after = self.history_window + 4

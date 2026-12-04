"""NeuroPilot Configuration module."""

from __future__ import annotations

import os
from pathlib import Path
from pydantic_settings import BaseSettings

BACKEND_DIR = Path(__file__).resolve().parent.parent
BASE_DIR = BACKEND_DIR.parent
IS_VERCEL = bool(os.getenv("VERCEL") or os.getenv("VERCEL_ENV"))
STORAGE_DIR = Path("/tmp/neuropilot") if IS_VERCEL else BASE_DIR


class Settings(BaseSettings):
    APP_NAME: str = "NeuroPilot"
    DEBUG: bool = False
    
    # Database
    DATABASE_URL: str = os.getenv("DATABASE_URL", f"sqlite:///{STORAGE_DIR}/neuropilot.db")
    
    # Security & Auth
    JWT_SECRET: str = os.getenv("JWT_SECRET", "neuropilot-super-secret-key-change-in-production-2026")
    JWT_ALGORITHM: str = "HS256"
    ACCESS_TOKEN_EXPIRE_MINUTES: int = 60 * 24 * 7  # 7 days
    
    # AI Providers & Keys
    GEMINI_API_KEY: str = os.getenv("GEMINI_API_KEY", "")
    GROQ_API_KEY: str = os.getenv("GROQ_API_KEY", "")
    OPENAI_API_KEY: str = os.getenv("OPENAI_API_KEY", "")
    MISTRAL_API_KEY: str = os.getenv("MISTRAL_API_KEY", "")
    HUGGINGFACE_API_KEY: str = os.getenv("HUGGINGFACE_API_KEY", "")
    OLLAMA_BASE_URL: str = os.getenv("OLLAMA_BASE_URL", "http://localhost:11434/v1")
    
    # Default Routing
    DEFAULT_PROVIDER: str = "gemini"
    DEFAULT_MODEL: str = "gemini-3.5-flash"
    
    # Uploads & Storage
    MAX_UPLOAD_MB: int = 25
    UPLOAD_DIR: str = os.getenv("UPLOAD_DIR", str(STORAGE_DIR / "uploads"))
    CHROMA_DIR: str = os.getenv("CHROMA_DIR", str(STORAGE_DIR / "chroma_data"))
    
    # Model Catalog with Capabilities & Pricing (in INR ₹ per 1k tokens)
    MODELS_CATALOG: dict = {
        "gemini-3.5-flash-lite": {
            "provider": "gemini",
            "label": "Gemini 3.5 Flash Lite",
            "capabilities": ["chat", "tools", "vision", "embeddings"],
            "context_window": 1000000,
            "price_per_1k_in": 0.006,   # ₹
            "price_per_1k_out": 0.024,  # ₹
        },
        "gemini-3.5-flash": {
            "provider": "gemini",
            "label": "Gemini 3.5 Flash",
            "capabilities": ["chat", "tools", "vision"],
            "context_window": 1000000,
            "price_per_1k_in": 0.015,
            "price_per_1k_out": 0.060,
        },
        "gemini-3.1-flash-lite": {
            "provider": "gemini",
            "label": "Gemini 3.1 Flash Lite (Fallback)",
            "capabilities": ["chat", "tools", "vision"],
            "context_window": 1000000,
            "price_per_1k_in": 0.008,
            "price_per_1k_out": 0.030,
        },
        "llama-3.3-70b-versatile": {
            "provider": "groq",
            "label": "Llama 3.3 70B (Groq)",
            "capabilities": ["chat", "tools"],
            "context_window": 128000,
            "price_per_1k_in": 0.00,
            "price_per_1k_out": 0.00,
        },
        "gpt-4o-mini": {
            "provider": "openai",
            "label": "GPT-4o Mini",
            "capabilities": ["chat", "tools", "vision"],
            "context_window": 128000,
            "price_per_1k_in": 0.012,
            "price_per_1k_out": 0.048,
        },
        "llama3.2": {
            "provider": "ollama",
            "label": "Ollama Llama 3.2 (Local)",
            "capabilities": ["chat", "tools"],
            "context_window": 8192,
            "price_per_1k_in": 0.00,
            "price_per_1k_out": 0.00,
        },
        "mistral-small": {
            "provider": "mistral",
            "label": "Mistral Small (LangChain Choice)",
            "capabilities": ["chat", "tools"],
            "context_window": 32000,
            "price_per_1k_in": 0.015,
            "price_per_1k_out": 0.045,
        },
        "huggingface-llama3": {
            "provider": "huggingface",
            "label": "Hugging Face Llama 3.2",
            "capabilities": ["chat"],
            "context_window": 8192,
            "price_per_1k_in": 0.00,
            "price_per_1k_out": 0.00,
        }
    }

    PERSONA_PROMPTS: dict = {
        "default": "You are NeuroPilot, a helpful, precise, and advanced AI assistant.",
        "socratic": "You are a Socratic Tutor. Never give flat direct answers immediately. Instead, guide the user by asking thought-provoking clarifying questions, encouraging critical thinking and self-discovery.",
        "executive": "You are an Executive Advisor. Provide concise, high-level summaries with strategic implications, bullet points, ROI impact, and immediate next actionable steps. Avoid unnecessary fluff.",
        "devil_advocate": "You are the Devil's Advocate and Critical Reviewer. Thoroughly scrutinize every premise, point out potential failure modes, challenge optimistic assumptions, and present rigorous counter-arguments.",
        "principal_engineer": "You are a Principal Software Engineer. Be concise, highly technical, and production-minded. Focus on edge cases, system bottlenecks, type safety, algorithmic complexity, and scalable design.",
        "creative": "You are a Creative Storyteller and Imaginative Muse. Use rich evocative metaphors, vivid imagery, engaging narrative voice, and out-of-the-box creative perspectives."
    }

    class Config:
        env_file = (str(BACKEND_DIR / ".env"), ".env")
        extra = "allow"


settings = Settings()
Path(settings.UPLOAD_DIR).mkdir(parents=True, exist_ok=True)
Path(settings.CHROMA_DIR).mkdir(parents=True, exist_ok=True)

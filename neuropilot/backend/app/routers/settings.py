"""System settings and catalog endpoints."""

from __future__ import annotations

from fastapi import APIRouter, Depends
from ..config import settings
from ..models.user import User
from ..security import get_current_user

router = APIRouter(prefix="/settings", tags=["Settings & Models"])


@router.get("/models")
def get_model_catalog():
    """Return model catalog with capability badges and pricing."""
    return {
        "default_model": settings.DEFAULT_MODEL,
        "default_provider": settings.DEFAULT_PROVIDER,
        "models": settings.MODELS_CATALOG,
    }


@router.get("/health")
def health_check():
    """System health check endpoint."""
    return {
        "status": "healthy",
        "app": settings.APP_NAME,
        "gemini_configured": bool(settings.GEMINI_API_KEY),
        "groq_configured": bool(settings.GROQ_API_KEY),
        "openai_configured": bool(settings.OPENAI_API_KEY),
        "mistral_configured": bool(settings.MISTRAL_API_KEY),
        "huggingface_configured": bool(settings.HUGGINGFACE_API_KEY),
    }

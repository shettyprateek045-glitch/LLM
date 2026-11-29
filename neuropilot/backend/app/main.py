"""NeuroPilot FastAPI Application Entry Point."""

from __future__ import annotations

from fastapi import FastAPI, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse
from slowapi import Limiter, _rate_limit_exceeded_handler
from slowapi.errors import RateLimitExceeded
from slowapi.util import get_remote_address

from .config import settings
from .database import Base, engine
from .routers import (
    agents,
    analytics,
    auth,
    chat,
    code,
    knowledge,
    learning,
    memory,
    research,
    settings as sys_settings,
    tasks,
)

# Initialize database schema
Base.metadata.create_all(bind=engine)

# Rate limiter setup
limiter = Limiter(key_func=get_remote_address, default_limits=["300/minute"])

app = FastAPI(
    title=settings.APP_NAME,
    description="Advanced Intelligent AI Workspace featuring Multi-Agent Orchestration, Self-Verification, Hybrid RAG, Privacy Shield, and Personalized Memory.",
    version="2.0.0",
)

app.state.limiter = limiter
app.add_exception_handler(RateLimitExceeded, _rate_limit_exceeded_handler)

# CORS Middleware setup
app.add_middleware(
    CORSMiddleware,
    allow_origins=[
        "http://localhost:5173",
        "http://127.0.0.1:5173",
        "http://localhost:8000",
        "http://127.0.0.1:8000",
        "http://localhost:8501",
        "http://127.0.0.1:8501",
    ],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

# Mount API Routers under /api
api_prefix = "/api"
app.include_router(auth.router, prefix=api_prefix)
app.include_router(chat.router, prefix=api_prefix)
app.include_router(knowledge.router, prefix=api_prefix)
app.include_router(agents.router, prefix=api_prefix)
app.include_router(research.router, prefix=api_prefix)
app.include_router(code.router, prefix=api_prefix)
app.include_router(learning.router, prefix=api_prefix)
app.include_router(tasks.router, prefix=api_prefix)
app.include_router(memory.router, prefix=api_prefix)
app.include_router(analytics.router, prefix=api_prefix)
app.include_router(sys_settings.router, prefix=api_prefix)


@app.get("/")
def root():
    return {
        "message": f"Welcome to {settings.APP_NAME} API",
        "docs_url": "/docs",
        "status": "online",
        "version": "2.0.0",
    }

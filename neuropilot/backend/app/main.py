"""NeuroPilot FastAPI Application Entry Point."""

from __future__ import annotations

import os
from fastapi import FastAPI, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.middleware.gzip import GZipMiddleware
from fastapi.responses import JSONResponse
from slowapi import Limiter, _rate_limit_exceeded_handler
from slowapi.errors import RateLimitExceeded
from slowapi.util import get_remote_address

from .config import settings
from .database import Base, engine
from .ai.llm import LLMUnavailableError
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


@app.exception_handler(LLMUnavailableError)
async def llm_unavailable_handler(request: Request, exc: LLMUnavailableError):
    return JSONResponse(status_code=503, content={"detail": str(exc)})

# CORS Middleware setup
extra_origins = [o.strip() for o in os.getenv("CORS_ORIGINS", "").split(",") if o.strip()]
app.add_middleware(
    CORSMiddleware,
    allow_origins=[
        "http://localhost:5173",
        "http://127.0.0.1:5173",
        "http://localhost:8000",
        "http://127.0.0.1:8000",
        "http://localhost:8501",
        "http://127.0.0.1:8501",
        "https://llm-riibtthl.onslate.in",
        "https://ll-jmtxorrg.onslate.in",
        "https://llm-tau-umber.vercel.app",
        *extra_origins,
    ],
    allow_origin_regex=r"https://.*\.(vercel\.app|onslate\.in)",
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

# GZip compression middleware for high throughput and reduced latency
app.add_middleware(GZipMiddleware, minimum_size=500)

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

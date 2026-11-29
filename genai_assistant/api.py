"""
REST API for the GenAI Assistant — lets other apps (mobile, WhatsApp bot, website) use it.
Run:  uvicorn api:app --reload --port 8000      Docs: http://localhost:8000/docs
"""

from __future__ import annotations

import json
from functools import lru_cache

from fastapi import Depends, FastAPI, File, Header, HTTPException, UploadFile
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import PlainTextResponse, StreamingResponse
from pydantic import BaseModel, Field

from core.assistant import Assistant
from core.config import APP_API_KEY, DB_PATH, MAX_UPLOAD_MB, PROVIDERS, Settings
from core.llm import LLMClient, friendly_error
from core.prompts import PERSONAS
from core.rag import ingest_document
from core.storage import Store

app = FastAPI(title="GenAI Assistant API", version="1.0.0")
app.add_middleware(CORSMiddleware, allow_origins=["*"], allow_methods=["*"], allow_headers=["*"])
store = Store(DB_PATH)


def require_key(x_api_key: str | None = Header(default=None)) -> None:
    if APP_API_KEY and x_api_key != APP_API_KEY:
        raise HTTPException(401, "Invalid or missing X-API-Key header")


@lru_cache(maxsize=8)
def get_llm(provider: str, model: str) -> LLMClient:
    return LLMClient(provider, model or None)


def get_session_or_404(sid: str) -> dict:
    s = store.get_session(sid)
    if not s:
        raise HTTPException(404, "Session not found")
    return s


class NewSession(BaseModel):
    title: str = "New chat"
    persona: str = "General Assistant"
    custom_prompt: str = ""


class ChatRequest(BaseModel):
    message: str = Field(..., min_length=1, max_length=20000)
    stream: bool = False
    provider: str | None = None
    model: str | None = None
    temperature: float = Field(0.5, ge=0, le=2)
    enable_tools: bool = True
    enable_web: bool = True


@app.get("/health")
def health() -> dict:
    return {"status": "ok", "providers": list(PROVIDERS), "personas": list(PERSONAS)}


@app.post("/sessions", dependencies=[Depends(require_key)])
def create_session(body: NewSession) -> dict:
    if body.persona not in PERSONAS:
        raise HTTPException(400, f"Unknown persona. Choose from {list(PERSONAS)}")
    sid = store.create_session(title=body.title, persona=body.persona)
    if body.custom_prompt:
        store.update_session(sid, custom_prompt=body.custom_prompt)
    return store.get_session(sid)


@app.get("/sessions", dependencies=[Depends(require_key)])
def list_sessions() -> list[dict]:
    return store.list_sessions()


@app.get("/sessions/{sid}/messages", dependencies=[Depends(require_key)])
def get_messages(sid: str) -> list[dict]:
    get_session_or_404(sid)
    return store.get_messages(sid)


@app.get("/sessions/{sid}/export", dependencies=[Depends(require_key)], response_class=PlainTextResponse)
def export(sid: str) -> str:
    get_session_or_404(sid)
    return store.export_markdown(sid)


@app.delete("/sessions/{sid}", dependencies=[Depends(require_key)])
def delete_session(sid: str) -> dict:
    get_session_or_404(sid)
    store.delete_session(sid)
    return {"deleted": sid}


@app.post("/sessions/{sid}/documents", dependencies=[Depends(require_key)])
async def upload_document(sid: str, file: UploadFile = File(...)) -> dict:
    get_session_or_404(sid)
    data = await file.read()
    if len(data) > MAX_UPLOAD_MB * 1024 * 1024:
        raise HTTPException(413, f"File larger than {MAX_UPLOAD_MB} MB")
    try:
        n = ingest_document(store, sid, file.filename or "upload.txt", data)
    except ValueError as e:
        raise HTTPException(400, str(e))
    return {"document": file.filename, "passages": n}


@app.get("/sessions/{sid}/documents", dependencies=[Depends(require_key)])
def list_documents(sid: str) -> list[dict]:
    get_session_or_404(sid)
    return store.list_documents(sid)


@app.post("/sessions/{sid}/chat", dependencies=[Depends(require_key)])
def chat(sid: str, req: ChatRequest):
    get_session_or_404(sid)
    defaults = Settings()
    provider = req.provider or defaults.provider
    if provider not in PROVIDERS:
        raise HTTPException(400, f"Unknown provider. Choose from {list(PROVIDERS)}")
    settings = Settings(provider=provider, model=req.model or defaults.model,
                        temperature=req.temperature, enable_tools=req.enable_tools,
                        enable_web=req.enable_web)
    try:
        assistant = Assistant(get_llm(provider, settings.model), store, settings)
    except Exception as e:
        raise HTTPException(400, friendly_error(e))

    if req.stream:
        def events():
            try:
                for ev in assistant.respond(sid, req.message):
                    yield f"data: {json.dumps(ev, ensure_ascii=False)}\n\n"
            except Exception as e:
                yield f"data: {json.dumps({'type': 'error', 'error': friendly_error(e)})}\n\n"
        return StreamingResponse(events(), media_type="text/event-stream")

    try:
        return assistant.ask(sid, req.message)
    except Exception as e:
        raise HTTPException(502, friendly_error(e))

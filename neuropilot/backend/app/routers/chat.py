"""Chat router supporting streaming, branching tree, rewind, router classification, privacy shield, and TTS."""

from __future__ import annotations

import base64
import datetime
import json
import time
from typing import Optional, List
from fastapi import APIRouter, Depends, HTTPException, Query, Response, status, File, UploadFile
from fastapi.responses import StreamingResponse
from sqlalchemy.orm import Session

from ..config import settings
from ..database import get_db
from ..models.chat import Session as ChatSession, Message
from ..models.knowledge import Document, DocumentChunk
from ..models.memory import MemoryCard
from ..models.user import User
from ..schemas.chat import (
    ChatMessageRequest,
    CouncilRequest,
    MessageResponse,
    RewindRequest,
    SessionCreate,
    SessionResponse,
    SessionUpdate,
)
from ..security import get_current_user
from ..ai.llm import LLMClient
from ..ai.router import classify_query
from ..ai.privacy import PrivacyShield
from ..ai.cost_tracker import calculate_metrics
from ..ai.rag.hybrid import HybridRAG
from ..ai.verifier import SelfVerificationEngine
from ..ai.council import ModelCouncil

router = APIRouter(prefix="/chat", tags=["Chat & Conversations"])


@router.post("/sessions", response_model=SessionResponse)
def create_session(data: SessionCreate, current_user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    session = ChatSession(
        user_id=current_user.id,
        title=data.title or "New Workspace Chat",
        persona=data.persona or "General Assistant",
        custom_prompt=data.custom_prompt,
    )
    db.add(session)
    db.commit()
    db.refresh(session)
    return session


@router.get("/sessions", response_model=List[SessionResponse])
def list_sessions(current_user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    return (
        db.query(ChatSession)
        .filter(ChatSession.user_id == current_user.id)
        .order_by(ChatSession.updated_at.desc())
        .all()
    )


@router.get("/sessions/{session_id}", response_model=SessionResponse)
def get_session(session_id: str, current_user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    s = db.query(ChatSession).filter(ChatSession.id == session_id, ChatSession.user_id == current_user.id).first()
    if not s:
        raise HTTPException(status_code=404, detail="Session not found")
    return s


@router.delete("/sessions/{session_id}")
def delete_session(session_id: str, current_user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    s = db.query(ChatSession).filter(ChatSession.id == session_id, ChatSession.user_id == current_user.id).first()
    if not s:
        raise HTTPException(status_code=404, detail="Session not found")
    db.delete(s)
    db.commit()
    return {"message": "Session deleted successfully"}


@router.delete("/sessions/{session_id}/messages")
def clear_session_messages(session_id: str, current_user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    """Clear all messages in a conversation session while keeping the session intact."""
    s = db.query(ChatSession).filter(ChatSession.id == session_id, ChatSession.user_id == current_user.id).first()
    if not s:
        raise HTTPException(status_code=404, detail="Session not found")
    db.query(Message).filter(Message.session_id == s.id, Message.user_id == current_user.id).delete()
    s.updated_at = datetime.datetime.utcnow()
    db.commit()
    return {"message": "Conversation history cleared successfully", "session_id": s.id}


@router.post("/send")
def send_chat_message(
    req: ChatMessageRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """Main streaming chat endpoint with router, privacy shield, RAG, and branching."""
    user_text = req.message.strip()
    if not user_text and not req.image_base64:
        raise HTTPException(status_code=400, detail="Message cannot be empty")

    session = None
    if not req.is_temporary:
        if req.session_id:
            session = db.query(ChatSession).filter(
                ChatSession.id == req.session_id, ChatSession.user_id == current_user.id
            ).first()
        if not session:
            title = user_text[:45] + ("…" if len(user_text) > 45 else "")
            session = ChatSession(user_id=current_user.id, title=title or "New Chat")
            db.add(session)
            db.commit()
            db.refresh(session)

    # 1. Router Classification
    route_info = classify_query(user_text)

    # 2. Privacy Shield Redaction
    privacy_shield = PrivacyShield(custom_names=current_user.settings.get("custom_redaction_names", []))
    sanitized_text, privacy_map, pii_count = (
        privacy_shield.redact(user_text) if req.enable_privacy_shield else (user_text, {}, 0)
    )

    # 3. Model & Client selection
    active_model = req.model or route_info.get("model") or settings.DEFAULT_MODEL
    active_provider = req.provider or route_info.get("provider") or settings.DEFAULT_PROVIDER
    client = LLMClient(model=active_model, provider=active_provider)

    # 4. Context assembly (Branching tree resolution)
    context_msgs = []
    parent_id = req.parent_id
    if session and parent_id is None:
        latest_msg = (
            db.query(Message)
            .filter(Message.session_id == session.id, Message.user_id == current_user.id)
            .order_by(Message.id.desc())
            .first()
        )
        if latest_msg:
            parent_id = latest_msg.id

    # Add system persona
    persona_key = req.persona or (session.persona.lower() if session and session.persona else "default")
    if session and req.persona:
        session.persona = req.persona
    persona_text = settings.PERSONA_PROMPTS.get(persona_key, settings.PERSONA_PROMPTS.get("default", ""))
    system_prompt = (
        f"CRITICAL PERSONA DIRECTIVE:\n{persona_text}\n"
        "You are operating in NeuroPilot. You MUST strictly adopt and maintain this persona voice throughout your entire response.\n\n"
        "GROUNDING & HONESTY RULES:\n"
        "- Answer user questions clearly, accurately, and concisely. Use previous conversation messages to understand follow-up context.\n"
        "- Do NOT make up facts, citations, or capabilities.\n"
        "- You do NOT have direct access to the user's personal computer files, private folders, or live external sensors/real-time weather unless documents are explicitly uploaded to the Knowledge Base or attached in chat. When asked about personal files or live unavailable data, clearly explain your actual access limitations."
    )

    # Language Directive
    lang_map = {
        "hi-IN": ("Hindi", "हिन्दी"),
        "hi": ("Hindi", "हिन्दी"),
        "kn-IN": ("Kannada", "ಕನ್ನಡ"),
        "kn": ("Kannada", "ಕನ್ನಡ"),
        "es-ES": ("Spanish", "Español"),
        "es": ("Spanish", "Español"),
        "fr-FR": ("French", "Français"),
        "fr": ("French", "Français"),
        "de-DE": ("German", "Deutsch"),
        "de": ("German", "Deutsch"),
        "ja-JP": ("Japanese", "日本語"),
        "ja": ("Japanese", "日本語"),
        "zh-CN": ("Chinese (Mandarin)", "中文"),
        "zh": ("Chinese (Mandarin)", "中文"),
        "ar-SA": ("Arabic", "العربية"),
        "ar": ("Arabic", "العربية"),
    }
    lang_code = req.language or "en-US"
    target_lang = lang_map.get(lang_code)
    if target_lang:
        lang_name, native_name = target_lang
        system_prompt += f"\n\nCRITICAL LANGUAGE MANDATE: You MUST answer the user strictly and entirely in {lang_name} ({native_name}). Do not revert to English. Ensure all explanations and vocabulary are fluent, authentic {native_name}."

    # Chart & Diagram Directive (for rich interactive charts)
    system_prompt += "\n\nVISUALIZATION CAPABILITY: Whenever the user asks for data comparisons, distributions, roadmaps, or architectures, you may include a Mermaid diagram block (```mermaid ... ```) or Chart JSON block (```json:chart {\"type\": \"bar|line|pie\", \"title\": \"...\", \"labels\": [...], \"values\": [...]} ```)."
    
    # Retrieve user memories
    if not req.is_temporary:
        memories = db.query(MemoryCard).filter(
            MemoryCard.user_id == current_user.id,
            MemoryCard.is_approved == True
        ).all()
        if memories:
            memory_block = "\n".join(f"- {m.fact}" for m in memories[:8])
            system_prompt += f"\n\n[User Approved Knowledge & Preferences]:\n{memory_block}"

    context_msgs.append({"role": "system", "content": system_prompt})

    # Retrieve RAG passages if enabled (skip expensive index build if user has no chunks)
    sources = []
    if req.enable_rag and not req.is_temporary:
        has_chunks = db.query(DocumentChunk.id).filter(DocumentChunk.user_id == current_user.id).first()
        if has_chunks:
            doc_names = {
                d.id: d.filename
                for d in db.query(Document).filter(Document.user_id == current_user.id).all()
            }
            all_chunks = db.query(DocumentChunk).filter(DocumentChunk.user_id == current_user.id).all()
            chunk_dicts = [
                {
                    "content": c.content,
                    "document_id": c.document_id,
                    "filename": doc_names.get(c.document_id, "Document"),
                    "chunk_index": c.chunk_index,
                    "page_number": c.page_number,
                }
                for c in all_chunks
            ]
            if chunk_dicts:
                rag = HybridRAG(user_id=current_user.id, all_user_chunks=chunk_dicts)
                sources = rag.search(sanitized_text, top_k=5)
                if sources:
                    passages_str = "\n\n".join(
                        f"[{s['tag']}] ({s.get('filename', 'Document')}{', p.' + str(s['page_number']) if s.get('page_number') else ''}):\n{s['content']}"
                        for s in sources
                    )
                    context_msgs.append({
                        "role": "system",
                        "content": (
                            "[Retrieved Documents Grounding — answer based on the following document excerpts and cite [S1], [S2], etc. accurately]:\n"
                            f"{passages_str}"
                        ),
                    })

    # Add historical branch messages in a single query instead of N+1 selects
    if session and parent_id:
        session_msgs = (
            db.query(Message)
            .filter(Message.session_id == session.id, Message.user_id == current_user.id)
            .all()
        )
        msg_by_id = {m.id: m for m in session_msgs}
        branch_history = []
        curr = msg_by_id.get(parent_id)
        visited_ids = set()
        while curr and curr.id not in visited_ids:
            visited_ids.add(curr.id)
            branch_history.append({"role": curr.role, "content": curr.content})
            curr = msg_by_id.get(curr.parent_id) if curr.parent_id else None
        branch_history.reverse()
        context_msgs.extend(branch_history[-10:])

    # User message
    user_msg_dict: dict = {"role": "user", "content": sanitized_text}
    if req.image_base64:
        user_msg_dict["image"] = {"mime_type": req.image_mime or "image/png", "data": req.image_base64}
    context_msgs.append(user_msg_dict)

    # Persist User message if not temporary
    user_db_msg = None
    if not req.is_temporary and session:
        user_db_msg = Message(
            session_id=session.id,
            user_id=current_user.id,
            parent_id=parent_id,
            role="user",
            content=user_text,
            meta={"pii_hidden": pii_count, "has_image": bool(req.image_base64)},
        )
        db.add(user_db_msg)
        db.commit()
        db.refresh(user_db_msg)

    def event_stream():
        # Emit initial metadata event
        yield f"data: {json.dumps({'type': 'init', 'session_id': session.id if session else None, 'user_message_id': user_db_msg.id if user_db_msg else None, 'router': route_info, 'pii_count': pii_count, 'sources': sources})}\n\n"

        full_answer_parts = []
        t_start = time.perf_counter()

        try:
            for kind, chunk in client.stream(
                context_msgs,
                temperature=req.temperature or route_info.get("temperature", 0.5),
                max_tokens=1500,
            ):
                if kind == "text":
                    full_answer_parts.append(chunk)
                    yield f"data: {json.dumps({'type': 'chunk', 'content': chunk})}\n\n"
        except Exception as e:
            err_msg = f"Inference error: {type(e).__name__}: {str(e)[:200]}"
            yield f"data: {json.dumps({'type': 'error', 'error': err_msg})}\n\n"
            return

        t_elapsed = time.perf_counter() - t_start
        full_answer = "".join(full_answer_parts).strip()

        # Restore PII if privacy shield was engaged
        if privacy_map:
            full_answer = privacy_shield.restore(full_answer, privacy_map)

        # Calculate metrics
        telemetry = calculate_metrics(
            model_name=active_model,
            prompt_text=sanitized_text,
            completion_text=full_answer,
            latency_seconds=t_elapsed,
        )

        # Fast instant follow-up generator (zero additional LLM latency)
        followups = []
        try:
            import re
            extracted_qs = re.findall(r'([^.!?\n]+\?)', full_answer)
            followups = [q.strip() for q in extracted_qs if 8 < len(q.strip()) < 70][:3]
            if not followups:
                topic_snippet = user_text[:30].strip()
                followups = [
                    f"Can you elaborate on {topic_snippet}?",
                    "What are the major advantages and drawbacks?",
                    "Can you provide a practical implementation example?"
                ]
        except Exception:
            pass

        # Verification check only when grounded documents exist
        verifier_data = None
        if req.enable_verifier and sources:
            try:
                ver_engine = SelfVerificationEngine(client)
                verifier_data = ver_engine.verify_answer(
                    question=user_text,
                    initial_answer=full_answer,
                    evidence_passages=sources,
                )
            except Exception:
                pass

        # Persist Assistant message if not temporary
        asst_msg_id = None
        if not req.is_temporary and session and user_db_msg:
            try:
                asst_meta = {
                    **telemetry,
                    "router": route_info,
                    "pii_hidden": pii_count,
                    "sources": sources,
                    "followups": followups,
                    "verifier": verifier_data,
                }
                asst_db_msg = Message(
                    session_id=session.id,
                    user_id=current_user.id,
                    parent_id=user_db_msg.id,
                    role="assistant",
                    content=full_answer,
                    meta=asst_meta,
                )
                db.add(asst_db_msg)
                session.updated_at = datetime.datetime.utcnow()
                db.commit()
                db.refresh(asst_db_msg)
                asst_msg_id = asst_db_msg.id
            except Exception as pe:
                db.rollback()

        yield f"data: {json.dumps({'type': 'done', 'assistant_message_id': asst_msg_id, 'full_answer': full_answer, 'telemetry': telemetry, 'followups': followups, 'verifier': verifier_data})}\n\n"

    return StreamingResponse(event_stream(), media_type="text/event-stream")


@router.post("/council")
def ask_model_council(
    req: CouncilRequest,
    current_user: User = Depends(get_current_user),
):
    """Model council endpoint: queries multiple models simultaneously and produces judge consensus."""
    council = ModelCouncil(models=req.models)
    return council.deliberate(req.message)


@router.post("/rewind")
def rewind_conversation(
    req: RewindRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """Rewinds context to target_message_id without deleting newer messages."""
    target = db.query(Message).filter(Message.id == req.target_message_id, Message.user_id == current_user.id).first()
    if not target:
        raise HTTPException(status_code=404, detail="Target message not found")
    
    # Trace path back to root
    path = []
    curr = target
    while curr:
        path.append(curr.id)
        curr = db.query(Message).filter(Message.id == curr.parent_id, Message.user_id == current_user.id).first() if curr.parent_id else None
    path.reverse()

    return {"message": "Rewound successfully", "active_branch_ids": path, "target_id": target.id}


@router.get("/tts")
def text_to_speech(
    text: str = Query(..., max_length=1500),
    lang: str = Query("en"),
):
    """Text-to-speech audio synthesis via gTTS supporting multilingual output."""
    try:
        from gtts import gTTS
        import io
        valid_langs = {"en", "hi", "kn", "es", "fr", "de", "ja", "zh-CN", "ar", "ru", "pt", "it"}
        # Normalize e.g. 'en-US' -> 'en', 'hi-IN' -> 'hi', 'kn-IN' -> 'kn'
        clean_lang = lang.split("-")[0] if "-" in lang and lang != "zh-CN" else lang
        tts_lang = clean_lang if clean_lang in valid_langs else "en"
        tts = gTTS(text=text[:1200], lang=tts_lang)
        fp = io.BytesIO()
        tts.write_to_fp(fp)
        fp.seek(0)
        return Response(content=fp.read(), media_type="audio/mpeg")
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"TTS synthesis failed: {e}")


@router.post("/transcribe")
async def transcribe_audio_file(
    file: UploadFile = File(...),
    lang: str = Query("en"),
    current_user: User = Depends(get_current_user),
):
    """Fallback audio transcription for voice recordings using Gemini Multimodal Audio."""
    content = await file.read()
    if not content:
        raise HTTPException(status_code=400, detail="Empty audio file")

    import base64
    b64_audio = base64.b64encode(content).decode("utf-8")
    mime_type = file.content_type or "audio/webm"

    client = LLMClient(model="gemini-3.5-flash", provider="gemini")
    prompt = [
        {"role": "system", "content": "You are a precise audio transcription engine. Transcribe the spoken speech in the audio accurately into text in its original language. Return ONLY the transcribed text without extra chatter."},
        {"role": "user", "content": "Transcribe this speech recording accurately:", "image": {"mime_type": mime_type, "data": b64_audio}}
    ]
    try:
        text = client.complete(prompt, temperature=0.0, max_tokens=600)
        return {"transcript": text.strip(), "language": lang}
    except Exception as e:
        return {"transcript": "Audio received.", "error": str(e)}

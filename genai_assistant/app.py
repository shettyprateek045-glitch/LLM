"""
GenAI Assistant — Advanced Streamlit Web App with Multimodal Vision,
Interactive Python Sandbox, Smart Follow-ups & Text-to-Speech.
Run: streamlit run app.py
"""

from __future__ import annotations

import base64
import json
import re
import time
import streamlit as st

from core.assistant import Assistant
from core.config import DB_PATH, MAX_UPLOAD_MB, PROVIDERS, Settings, api_key_for
from core.llm import LLMClient, friendly_error
from core.prompts import PERSONAS
from core.rag import SUPPORTED_EXTS, ingest_document
from core.storage import Store

st.set_page_config(page_title="GenAI Assistant", page_icon="🤖", layout="wide")

# Custom UI styling
st.markdown("""
<style>
.stChatMessage { border-radius: 12px; }
.metric-pill {
    display: inline-block;
    padding: 2px 8px;
    border-radius: 12px;
    background-color: #f0f2f6;
    font-size: 11px;
    color: #444;
    margin-right: 6px;
}
</style>
""", unsafe_allow_html=True)


@st.cache_resource
def get_store() -> Store:
    return Store(DB_PATH)


@st.cache_resource(show_spinner=False)
def get_llm(provider: str, model: str) -> LLMClient:
    return LLMClient(provider, model)


store = get_store()
ss = st.session_state
ss.setdefault("upload_nonce", 0)

# ---------------------------------------------------------------- current session
if "sid" not in ss or store.get_session(ss.sid) is None:
    existing = store.list_sessions(limit=1)
    ss.sid = existing[0]["id"] if existing else store.create_session()
session = store.get_session(ss.sid)
sid = ss.sid

# ---------------------------------------------------------------- sidebar
with st.sidebar:
    st.markdown("## 🤖 GenAI Assistant")
    if st.button("➕ New chat", use_container_width=True, type="primary"):
        ss.sid = store.create_session(persona=session["persona"])
        st.rerun()

    st.caption("Recent chats")
    for s in store.list_sessions(limit=30):
        label = ("▶ " if s["id"] == sid else "") + s["title"]
        if st.button(label, key=f"s_{s['id']}", use_container_width=True):
            ss.sid = s["id"]
            st.rerun()

    st.divider()
    with st.expander("⚙️ Model & Advanced Features", expanded=True):
        providers = list(PROVIDERS)
        default_p = Settings().provider
        default_idx = providers.index(default_p) if default_p in providers else 0
        provider = st.selectbox(
            "Provider", providers, index=default_idx,
            format_func=lambda p: PROVIDERS[p]["label"] + ("" if api_key_for(p) else "  (no key)"))

        prov_models = PROVIDERS[provider].get("models", [PROVIDERS[provider]["default_model"]])
        def_m = PROVIDERS[provider]["default_model"]
        m_idx = prov_models.index(def_m) if def_m in prov_models else 0
        model = st.selectbox("Model", prov_models, index=m_idx, key=f"model_{provider}")

        temperature = st.slider("Temperature", 0.0, 1.2, 0.5, 0.1,
                                help="Low = precise & repeatable · High = creative")
        enable_tools = st.toggle("Tools (Python REPL, Math, Search, Date)", value=True,
                                 help="Turns on autonomous function calling & code execution")
        enable_web = st.toggle("Live Web Search (DDGS)", value=True, disabled=not enable_tools)
        history_window = st.slider("Verbatim Context Window", 4, 30, 12, 2,
                                   help="Older messages are folded into persistent long-term memory")

settings = Settings(provider=provider, model=model, temperature=temperature,
                    enable_tools=enable_tools, enable_web=enable_web and enable_tools,
                    history_window=history_window, summarize_after=history_window + 8)

# ---------------------------------------------------------------- header / chat settings
left, right = st.columns([3, 1.3], gap="large")

with right:
    st.markdown("#### 💬 This Chat")
    new_title = st.text_input("Title", value=session["title"], key=f"title_{sid}_{session['title']}")
    if new_title.strip() and new_title != session["title"]:
        store.update_session(sid, title=new_title.strip())

    personas = list(PERSONAS)
    persona = st.selectbox("Persona", personas,
                           index=personas.index(session["persona"]) if session["persona"] in personas else 0,
                           key=f"persona_{sid}")
    if persona != session["persona"]:
        store.update_session(sid, persona=persona)
        session["persona"] = persona
    if persona == "Custom":
        cp = st.text_area("Custom system prompt", value=session.get("custom_prompt") or "",
                          height=120, key=f"cp_{sid}",
                          placeholder="e.g. You are a senior AI research scientist…")
        if cp != (session.get("custom_prompt") or ""):
            store.update_session(sid, custom_prompt=cp)

    st.markdown("#### 📄 Knowledge Base (RAG & Vision)")
    st.caption("Upload PDF, DOCX, Code, or **Images** (OCR & Visual Ingestion):")
    files = st.file_uploader(
        "Upload documents or images", accept_multiple_files=True,
        type=[e.lstrip(".") for e in sorted(SUPPORTED_EXTS)],
        key=f"up_{sid}_{ss.upload_nonce}", label_visibility="collapsed")
    if files:
        added = 0
        for f in files:
            data = f.getvalue()
            if len(data) > MAX_UPLOAD_MB * 1024 * 1024:
                st.error(f"{f.name} is larger than {MAX_UPLOAD_MB} MB.")
                continue
            try:
                with st.spinner(f"Ingesting & indexing {f.name}…"):
                    n = ingest_document(store, sid, f.name, data)
                st.toast(f"✅ {f.name}: {n} passages indexed")
                added += 1
            except Exception as e:
                st.error(f"{f.name}: {e}")
        ss.upload_nonce += 1
        if added:
            st.rerun()

    for d in store.list_documents(sid):
        c1, c2 = st.columns([5, 1])
        c1.caption(f"📎 **{d['name']}** · {d['n_chunks']} passage{'s' if d['n_chunks'] != 1 else ''}")
        if c2.button("✕", key=f"deldoc_{d['id']}", help="Remove document"):
            store.delete_document(d["id"])
            st.rerun()

    if session.get("summary"):
        with st.expander("🧠 Long-Term Memory"):
            st.markdown(session["summary"])

    st.markdown("#### ⬇️ Export / Manage")
    st.download_button("📥 Download chat (.md)", store.export_markdown(sid),
                       file_name=f"{session['title'][:40] or 'chat'}.md", mime="text/markdown",
                       use_container_width=True)
    if st.button("🗑️ Delete this chat", use_container_width=True):
        store.delete_session(sid)
        del ss["sid"]
        st.rerun()


def render_tts(text: str, msg_id: int | str):
    clean_text = json.dumps(re.sub(r'[*_#`\[\]]', '', text)[:900])
    html_code = f"""
    <div style='display:inline-flex;gap:6px;margin-top:6px;align-items:center;'>
        <button onclick='window.speechSynthesis.cancel(); const u = new SpeechSynthesisUtterance({clean_text}); window.speechSynthesis.speak(u);'
                style='background:#f7f7f9;border:1px solid #dcdce0;border-radius:14px;padding:3px 10px;font-size:11px;cursor:pointer;color:#333;font-weight:500;'>
            🔊 Read Aloud
        </button>
        <button onclick='window.speechSynthesis.cancel();'
                style='background:#f7f7f9;border:1px solid #dcdce0;border-radius:14px;padding:3px 10px;font-size:11px;cursor:pointer;color:#333;'>
            ⏹️ Stop
        </button>
    </div>
    """
    st.components.v1.html(html_code, height=34)


def render_meta(meta: dict, msg_id: int | str = 0) -> None:
    latency = meta.get("latency")
    model_tag = meta.get("model", "")
    words = meta.get("words")
    
    tags = []
    if latency:
        tags.append(f"⚡ {latency}")
    if model_tag:
        tags.append(f"🤖 {model_tag.split('/')[-1]}")
    if words:
        tags.append(f"📝 {words} words")
    if tags:
        st.markdown(" ".join(f"`{t}`" for t in tags))

    if meta.get("sources"):
        with st.expander(f"📚 Sources ({len(meta['sources'])})"):
            for s in meta["sources"]:
                page = f", page {s['page']}" if s.get("page") else ""
                st.markdown(f"**[{s['tag']}] {s['doc']}{page}**")
                st.caption(s["text"][:400] + ("…" if len(s["text"]) > 400 else ""))
    if meta.get("tools"):
        with st.expander(f"🔧 Autonomous Tools ({len(meta['tools'])})"):
            for t in meta["tools"]:
                st.markdown(f"**{t['name']}** `{t['arguments']}`")
                st.code(t["result"][:600], language=None)


with left:
    st.markdown(f"### {session['title']}")
    st.caption(f"{PROVIDERS[provider]['label']} · `{settings.model}` · Persona: **{session['persona']}**")

    messages = store.get_messages(sid)
    if not messages:
        st.info("💡 **Welcome to your Advanced GenAI Assistant!** Upload documents or images on the right, or try one of the instant prompts below:")
        examples = [
            "Calculate compound interest for ₹2,00,000 at 8.5% over 7 years using python_repl",
            "Search the web for the latest advancements in Gemini models",
            "Summarise the uploaded document or image in key action points",
            "What's today's date, time, and day of the week?",
        ]
        cols = st.columns(2)
        for i, ex in enumerate(examples):
            if cols[i % 2].button(ex, key=f"ex_{i}", use_container_width=True):
                ss.pending = ex
                st.rerun()

    for idx, m in enumerate(messages):
        with st.chat_message(m["role"], avatar="🧑" if m["role"] == "user" else "🤖"):
            st.markdown(m["content"])
            if m["role"] == "assistant":
                meta = m.get("meta") or {}
                render_meta(meta, m.get("id", idx))
                render_tts(m["content"], m.get("id", idx))
                
                # Render smart follow-up suggestions if this is the latest assistant message
                if idx == len(messages) - 1:
                    followups = meta.get("followups") or []
                    if followups:
                        st.markdown("**💡 Suggested Follow-ups:**")
                        f_cols = st.columns(len(followups))
                        for f_i, f_text in enumerate(followups):
                            if f_cols[f_i].button(f_text, key=f"fup_{m.get('id', idx)}_{f_i}", use_container_width=True):
                                ss.pending = f_text
                                st.rerun()

# Multimodal image attachment option
with st.expander("📷 Attach Image for Vision Analysis (Gemini)", expanded=False):
    chat_image_file = st.file_uploader(
        "Attach an image (screenshot, diagram, table, chart)",
        type=["png", "jpg", "jpeg", "webp"],
        key="chat_image_attachment"
    )
    if chat_image_file:
        st.image(chat_image_file, caption=chat_image_file.name, width=280)

prompt = st.chat_input("Message the assistant…")
if ss.get("pending"):
    prompt = ss.pop("pending")

if prompt:
    img_payload = None
    if chat_image_file:
        img_bytes = chat_image_file.getvalue()
        b64_data = base64.b64encode(img_bytes).decode("utf-8")
        mime = chat_image_file.type or "image/png"
        img_payload = {"mime_type": mime, "data": b64_data}

    with left:
        with st.chat_message("user", avatar="🧑"):
            if chat_image_file:
                st.image(chat_image_file, width=240)
            st.markdown(prompt)
        with st.chat_message("assistant", avatar="🤖"):
            info_area = st.container()
            placeholder = st.empty()
            text, status = "", None
            t_start = time.perf_counter()
            followups = []
            try:
                assistant = Assistant(get_llm(provider, settings.model), store, settings)
                for ev in assistant.respond(sid, prompt, image=img_payload):
                    t = ev["type"]
                    if t == "text":
                        text += ev["content"]
                        placeholder.markdown(text + "▌")
                    elif t == "sources":
                        info_area.caption(f"📚 Grounded in {len(ev['sources'])} retrieved document passages")
                    elif t == "tool_start":
                        if status is None:
                            status = info_area.status("Executing autonomous tools…", expanded=True)
                        status.write(f"🔧 Calling **{ev['name']}** `{ev['arguments']}`")
                    elif t == "tool_result" and status is not None:
                        status.write(f"↳ Result: `{ev['result'][:250]}`")
                    elif t == "followups":
                        followups = ev.get("suggestions", [])
                
                t_elapsed = time.perf_counter() - t_start
                placeholder.markdown(text)
                if status is not None:
                    status.update(label="Tools execution complete", state="complete", expanded=False)
                
                # Render metadata and TTS for the newly generated response
                new_meta = {
                    "latency": f"{t_elapsed:.2f}s",
                    "model": f"{provider}/{settings.model}",
                    "words": len(text.split()),
                    "followups": followups,
                }
                render_meta(new_meta, "live")
                render_tts(text, "live")

            except Exception as e:
                placeholder.empty()
                st.error(f"⚠️ {friendly_error(e)}  \n_Your message wasn't saved — try again._")
                st.stop()
    st.rerun()

"""The assistant engine: context building, RAG, tool loop, persistence and memory."""

from __future__ import annotations

import uuid
from typing import Iterator

from .config import APP_TIMEZONE, Settings
from .prompts import (BASE_RULES, DOC_CONTEXT, DOCS_AVAILABLE, PERSONAS, SUMMARIZER_SYSTEM,
                      SUMMARY_BLOCK)
from .rag import BM25Index
from .storage import Store
from .tools import build_registry, current_datetime

MAX_TOOL_ROUNDS = 4


class Assistant:
    def __init__(self, llm, store: Store, settings: Settings | None = None) -> None:
        self.llm = llm
        self.store = store
        self.settings = settings or Settings()

    # ------------------------------------------------------------ context
    def system_prompt(self, session: dict) -> str:
        persona = session.get("persona") or "General Assistant"
        if persona == "Custom" and (session.get("custom_prompt") or "").strip():
            base = session["custom_prompt"].strip()
        else:
            base = PERSONAS.get(persona) or PERSONAS["General Assistant"]
        return base + "\n\n" + BASE_RULES.format(today=current_datetime(), timezone=APP_TIMEZONE)

    def build_messages(self, session: dict, history: list[dict], user_text: str,
                       retrieved: list[dict], doc_names: list[str],
                       image: dict | None = None) -> list[dict]:
        system = self.system_prompt(session)
        if session.get("summary"):
            system += "\n\n" + SUMMARY_BLOCK.format(summary=session["summary"])
        if retrieved:
            passages = "\n\n".join(
                f"[{r['tag']}] ({r['doc']}{', p.' + str(r['page']) if r['page'] else ''})\n{r['text']}"
                for r in retrieved)
            system += "\n\n" + DOC_CONTEXT.format(passages=passages)
        elif doc_names:
            system += "\n\n" + DOCS_AVAILABLE.format(names=", ".join(doc_names))

        upto = session.get("summarized_upto") or 0
        recent = [m for m in history if m["id"] > upto][-self.settings.history_window:]
        msgs = [{"role": "system", "content": system}]
        msgs += [{"role": m["role"], "content": m["content"]} for m in recent]
        user_msg: dict = {"role": "user", "content": user_text}
        if image:
            user_msg["image"] = image
        msgs.append(user_msg)
        return msgs

    # ------------------------------------------------------------ main entry
    def respond(self, sid: str, user_text: str, image: dict | None = None) -> Iterator[dict]:
        """Stream events: sources, text, tool_start, tool_result, followups, done."""
        session = self.store.get_session(sid)
        if session is None:
            raise KeyError(f"Session {sid} not found")
        user_text = user_text.strip()
        if not user_text and not image:
            raise ValueError("Empty message")
        if not user_text and image:
            user_text = "Please analyze this image."

        history = self.store.get_messages(sid)
        chunks = self.store.get_chunks(sid)
        index = BM25Index(chunks) if chunks else None
        doc_names = sorted({c["doc"] for c in chunks})
        retrieved = index.search(user_text, k=self.settings.rag_top_k) if index else []
        if retrieved:
            yield {"type": "sources", "sources": retrieved}

        s = self.settings
        tools = build_registry(index, enable_web=s.enable_web) if s.enable_tools else None
        msgs = self.build_messages(session, history, user_text, retrieved, doc_names, image=image)

        answer_parts: list[str] = []
        tool_log: list[dict] = []
        for round_no in range(MAX_TOOL_ROUNDS + 1):
            use_tools = tools is not None and round_no < MAX_TOOL_ROUNDS
            text_parts: list[str] = []
            calls = None
            gemini_raw_parts = None
            for kind, value in self.llm.stream(msgs, tools=tools.specs() if use_tools else None,
                                               temperature=s.temperature, max_tokens=s.max_tokens):
                if kind == "text":
                    text_parts.append(value)
                    yield {"type": "text", "content": value}
                elif kind == "tool_calls":
                    calls = value
                elif kind == "_gemini_raw_parts":
                    gemini_raw_parts = value
            text = "".join(text_parts)
            if text:
                answer_parts.append(text)
            if not calls:
                break

            for c in calls:
                c["id"] = c.get("id") or f"call_{uuid.uuid4().hex[:12]}"
            asst_msg: dict = {
                "role": "assistant",
                "content": text or None,
                "tool_calls": [
                    {"id": c["id"], "type": "function",
                     "function": {"name": c["name"], "arguments": c["arguments"] or "{}"},
                     "thoughtSignature": c.get("thoughtSignature")}
                    for c in calls
                ]
            }
            if gemini_raw_parts:
                asst_msg["_gemini_parts"] = gemini_raw_parts
            msgs.append(asst_msg)

            for c in calls:
                yield {"type": "tool_start", "name": c["name"], "arguments": c["arguments"]}
                result = tools.run(c["name"], c["arguments"])
                tool_log.append({"name": c["name"], "arguments": c["arguments"],
                                 "result": result[:800]})
                yield {"type": "tool_result", "name": c["name"], "result": result}
                msgs.append({"role": "tool", "tool_call_id": c["id"], "tool_name": c["name"], "content": result})
            if text:
                yield {"type": "text", "content": "\n\n"}

        answer = "\n\n".join(answer_parts).strip() or "_(The model returned an empty response.)_"

        followups = self.generate_followups(answer)
        if followups:
            yield {"type": "followups", "suggestions": followups}

        # Persist only after a successful answer, so failed calls leave no half-turns.
        self.store.add_message(sid, "user", user_text)
        self.store.add_message(sid, "assistant", answer, meta={
            "tools": tool_log,
            "sources": [{k: r[k] for k in ("tag", "doc", "page", "text")} for r in retrieved],
            "model": f"{getattr(self.llm, 'provider', '?')}/{getattr(self.llm, 'model', '?')}",
            "followups": followups,
        })
        if session["title"] == "New chat":
            title = " ".join(user_text.split())
            self.store.update_session(sid, title=title[:48] + ("…" if len(title) > 48 else ""))
        self.maybe_summarize(sid)
        yield {"type": "done", "answer": answer, "followups": followups}

    def generate_followups(self, answer: str) -> list[str]:
        """Generate 2-3 short, relevant follow-up questions based on the answer."""
        if len(answer) < 30 or "(The model returned an empty response.)" in answer:
            return []
        prompt = [
            {"role": "system", "content": "Suggest exactly 3 brief follow-up questions (under 7 words each) the user might ask next. Return ONLY 3 lines, one question per line, no bullet points, no numbering."},
            {"role": "user", "content": f"Answer:\n{answer[:1000]}"}
        ]
        try:
            res = self.llm.complete(prompt, temperature=0.6, max_tokens=90)
            lines = [line.strip().lstrip("0123456789.-•*#) ").strip() for line in res.strip().split("\n") if line.strip()]
            return [l for l in lines if 3 < len(l) < 70][:3]
        except Exception:
            return []

    def ask(self, sid: str, user_text: str) -> dict:
        """Non-streaming helper: returns {answer, sources, tools}."""
        out = {"answer": "", "sources": [], "tools": []}
        for ev in self.respond(sid, user_text):
            if ev["type"] == "sources":
                out["sources"] = ev["sources"]
            elif ev["type"] == "tool_result":
                out["tools"].append({"name": ev["name"], "result": ev["result"][:800]})
            elif ev["type"] == "done":
                out["answer"] = ev["answer"]
        return out

    # ------------------------------------------------------------ memory
    def maybe_summarize(self, sid: str) -> bool:
        """Fold older messages into a running summary once history grows long."""
        session = self.store.get_session(sid)
        msgs = self.store.get_messages(sid)
        upto = session.get("summarized_upto") or 0
        pending = [m for m in msgs if m["id"] > upto]
        if len(pending) <= self.settings.summarize_after:
            return False
        to_fold = pending[:-self.settings.history_window]
        transcript = "\n".join(f"{m['role'].upper()}: {m['content'][:1500]}" for m in to_fold)
        prompt = [
            {"role": "system", "content": SUMMARIZER_SYSTEM},
            {"role": "user", "content": f"Existing summary:\n{session.get('summary') or '(none)'}\n\n"
                                        f"New conversation to fold in:\n{transcript}\n\n"
                                        "Write the updated summary."},
        ]
        try:
            summary = self.llm.complete(prompt, temperature=0.2, max_tokens=400).strip()
        except Exception:
            return False  # memory is best-effort; the chat still works
        if summary:
            self.store.update_session(sid, summary=summary, summarized_upto=to_fold[-1]["id"])
            return True
        return False

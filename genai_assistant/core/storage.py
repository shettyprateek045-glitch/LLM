"""SQLite persistence for chat sessions, messages and documents."""

from __future__ import annotations

import json
import sqlite3
import threading
import time
import uuid
from pathlib import Path

SCHEMA = """
PRAGMA foreign_keys = ON;
CREATE TABLE IF NOT EXISTS sessions (
    id TEXT PRIMARY KEY,
    title TEXT NOT NULL,
    persona TEXT NOT NULL,
    custom_prompt TEXT DEFAULT '',
    summary TEXT DEFAULT '',
    summarized_upto INTEGER DEFAULT 0,
    created_at REAL,
    updated_at REAL
);
CREATE TABLE IF NOT EXISTS messages (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    session_id TEXT NOT NULL REFERENCES sessions(id) ON DELETE CASCADE,
    role TEXT NOT NULL,
    content TEXT NOT NULL,
    meta TEXT,
    created_at REAL
);
CREATE TABLE IF NOT EXISTS documents (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    session_id TEXT NOT NULL REFERENCES sessions(id) ON DELETE CASCADE,
    name TEXT NOT NULL,
    n_chunks INTEGER,
    n_chars INTEGER,
    created_at REAL
);
CREATE TABLE IF NOT EXISTS chunks (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    document_id INTEGER NOT NULL REFERENCES documents(id) ON DELETE CASCADE,
    page INTEGER,
    text TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS ix_messages_session ON messages(session_id, id);
CREATE INDEX IF NOT EXISTS ix_documents_session ON documents(session_id);
CREATE INDEX IF NOT EXISTS ix_chunks_document ON chunks(document_id);
"""

_SESSION_FIELDS = {"title", "persona", "custom_prompt", "summary", "summarized_upto"}


class Store:
    def __init__(self, path: str = "data/assistant.db") -> None:
        if path != ":memory:":
            Path(path).parent.mkdir(parents=True, exist_ok=True)
        self._conn = sqlite3.connect(path, check_same_thread=False)
        self._conn.row_factory = sqlite3.Row
        self._lock = threading.Lock()
        with self._lock:
            self._conn.executescript(SCHEMA)

    def _exec(self, sql: str, params: tuple = ()) -> sqlite3.Cursor:
        with self._lock:
            cur = self._conn.execute(sql, params)
            self._conn.commit()
            return cur

    def _all(self, sql: str, params: tuple = ()) -> list[dict]:
        with self._lock:
            return [dict(r) for r in self._conn.execute(sql, params).fetchall()]

    # ---------------- sessions ----------------
    def create_session(self, title: str = "New chat", persona: str = "General Assistant") -> str:
        sid = uuid.uuid4().hex
        now = time.time()
        self._exec("INSERT INTO sessions (id, title, persona, created_at, updated_at) "
                   "VALUES (?, ?, ?, ?, ?)", (sid, title, persona, now, now))
        return sid

    def get_session(self, sid: str) -> dict | None:
        rows = self._all("SELECT * FROM sessions WHERE id = ?", (sid,))
        return rows[0] if rows else None

    def list_sessions(self, limit: int = 100) -> list[dict]:
        return self._all("SELECT * FROM sessions ORDER BY updated_at DESC LIMIT ?", (limit,))

    def update_session(self, sid: str, **fields) -> None:
        fields = {k: v for k, v in fields.items() if k in _SESSION_FIELDS}
        if not fields:
            return
        cols = ", ".join(f"{k} = ?" for k in fields)
        self._exec(f"UPDATE sessions SET {cols}, updated_at = ? WHERE id = ?",
                   (*fields.values(), time.time(), sid))

    def delete_session(self, sid: str) -> None:
        self._exec("DELETE FROM sessions WHERE id = ?", (sid,))

    # ---------------- messages ----------------
    def add_message(self, sid: str, role: str, content: str, meta: dict | None = None) -> int:
        now = time.time()
        cur = self._exec("INSERT INTO messages (session_id, role, content, meta, created_at) "
                         "VALUES (?, ?, ?, ?, ?)",
                         (sid, role, content, json.dumps(meta) if meta else None, now))
        self._exec("UPDATE sessions SET updated_at = ? WHERE id = ?", (now, sid))
        return int(cur.lastrowid)

    def get_messages(self, sid: str) -> list[dict]:
        rows = self._all("SELECT * FROM messages WHERE session_id = ? ORDER BY id", (sid,))
        for r in rows:
            r["meta"] = json.loads(r["meta"]) if r["meta"] else {}
        return rows

    # ---------------- documents ----------------
    def add_document(self, sid: str, name: str, chunks: list[dict]) -> int:
        n_chars = sum(len(c["text"]) for c in chunks)
        cur = self._exec("INSERT INTO documents (session_id, name, n_chunks, n_chars, created_at) "
                         "VALUES (?, ?, ?, ?, ?)", (sid, name, len(chunks), n_chars, time.time()))
        doc_id = int(cur.lastrowid)
        with self._lock:
            self._conn.executemany(
                "INSERT INTO chunks (document_id, page, text) VALUES (?, ?, ?)",
                [(doc_id, c.get("page"), c["text"]) for c in chunks])
            self._conn.commit()
        return doc_id

    def list_documents(self, sid: str) -> list[dict]:
        return self._all("SELECT * FROM documents WHERE session_id = ? ORDER BY id", (sid,))

    def delete_document(self, doc_id: int) -> None:
        self._exec("DELETE FROM documents WHERE id = ?", (doc_id,))

    def get_chunks(self, sid: str) -> list[dict]:
        return self._all(
            "SELECT c.id, c.page, c.text, d.name AS doc FROM chunks c "
            "JOIN documents d ON d.id = c.document_id WHERE d.session_id = ? ORDER BY c.id",
            (sid,))

    # ---------------- export ----------------
    def export_markdown(self, sid: str) -> str:
        s = self.get_session(sid)
        if not s:
            return ""
        lines = [f"# {s['title']}", "", f"*Persona: {s['persona']}*", ""]
        for m in self.get_messages(sid):
            who = "**You**" if m["role"] == "user" else "**Assistant**"
            lines += [who, "", m["content"], ""]
            for src in m["meta"].get("sources", []):
                page = f", p.{src['page']}" if src.get("page") else ""
                lines.append(f"> [{src['tag']}] {src['doc']}{page}")
            lines.append("")
        return "\n".join(lines)

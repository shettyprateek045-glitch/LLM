"""Document Q&A (RAG): text extraction, chunking and BM25 retrieval.

BM25 is a strong keyword-ranking algorithm that needs no embedding API, no GPU and
no extra services, so document search works with every provider, even offline.
"""

from __future__ import annotations

import io
import math
import re
from collections import Counter

TEXT_EXTS = {".txt", ".md", ".csv", ".json", ".py", ".js", ".ts", ".java", ".c", ".cpp",
             ".html", ".css", ".sql", ".yaml", ".yml", ".log", ".xml", ".ipynb"}
IMAGE_EXTS = {".png", ".jpg", ".jpeg", ".webp"}
SUPPORTED_EXTS = TEXT_EXTS | {".pdf", ".docx"} | IMAGE_EXTS

_STOP = set("""a an and are as at be been but by can could did do does for from had has have
how i if in into is it its me my no not of on or our so than that the their them then there
these they this to was we were what when where which who why will with would you your""".split())


def _ext(name: str) -> str:
    m = re.search(r"\.[A-Za-z0-9]+$", name)
    return m.group(0).lower() if m else ""


def extract_pages(filename: str, data: bytes) -> list[tuple[int | None, str]]:
    """Return [(page_number_or_None, text), ...]."""
    ext = _ext(filename)
    if ext == ".pdf":
        from pypdf import PdfReader
        reader = PdfReader(io.BytesIO(data))
        return [(i + 1, page.extract_text() or "") for i, page in enumerate(reader.pages)]
    if ext == ".docx":
        import docx
        d = docx.Document(io.BytesIO(data))
        parts = [p.text for p in d.paragraphs]
        for table in d.tables:
            for row in table.rows:
                parts.append(" | ".join(cell.text for cell in row.cells))
        return [(None, "\n".join(parts))]
    if ext in TEXT_EXTS:
        return [(None, data.decode("utf-8", errors="ignore"))]
    if ext in IMAGE_EXTS:
        import base64
        import httpx
        from .config import api_key_for
        key = api_key_for("gemini")
        if key:
            b64 = base64.b64encode(data).decode("utf-8")
            mime = "image/png" if ext == ".png" else "image/webp" if ext == ".webp" else "image/jpeg"
            url = f"https://generativelanguage.googleapis.com/v1beta/models/gemini-3.5-flash-lite:generateContent?key={key}"
            payload = {
                "contents": [{
                    "role": "user",
                    "parts": [
                        {"text": "Extract all readable text, tables, data, and visual descriptions from this image for search indexing:"},
                        {"inline_data": {"mime_type": mime, "data": b64}}
                    ]
                }]
            }
            try:
                r = httpx.post(url, json=payload, timeout=25.0)
                if r.status_code == 200:
                    cand = r.json().get("candidates", [])
                    if cand:
                        text = "".join(p.get("text", "") for p in cand[0].get("content", {}).get("parts", []))
                        if text.strip():
                            return [(None, f"Visual Content & Transcription of {filename}:\n" + text)]
            except Exception:
                pass
        return [(None, f"[Image document: {filename}]")]
    raise ValueError(f"Unsupported file type '{ext}'. Supported: {', '.join(sorted(SUPPORTED_EXTS))}")


def chunk_text(text: str, chunk_words: int = 180, overlap_words: int = 40) -> list[str]:
    words = text.split()
    if not words:
        return []
    step = max(1, chunk_words - overlap_words)
    chunks = []
    for start in range(0, len(words), step):
        chunks.append(" ".join(words[start:start + chunk_words]))
        if start + chunk_words >= len(words):
            break
    return chunks


def build_chunks(filename: str, data: bytes) -> list[dict]:
    chunks: list[dict] = []
    for page, text in extract_pages(filename, data):
        for piece in chunk_text(text):
            chunks.append({"doc": filename, "page": page, "text": piece})
    return chunks


def ingest_document(store, sid: str, filename: str, data: bytes) -> int:
    """Extract, chunk and store a document for a session. Returns chunk count."""
    chunks = build_chunks(filename, data)
    if not chunks:
        raise ValueError(f"No readable text found in '{filename}' (scanned PDF? try OCR first).")
    store.add_document(sid, filename, chunks)
    return len(chunks)


def tokenize(text: str) -> list[str]:
    return [t for t in re.findall(r"[a-z0-9]+", text.lower()) if t not in _STOP and len(t) > 1]


class BM25Index:
    def __init__(self, chunks: list[dict], k1: float = 1.5, b: float = 0.75) -> None:
        self.chunks = chunks
        self.k1, self.b = k1, b
        self.docs = [Counter(tokenize(c["text"])) for c in chunks]
        self.lens = [sum(d.values()) for d in self.docs]
        self.avgdl = (sum(self.lens) / len(self.lens)) if self.lens else 0.0
        df: Counter = Counter()
        for d in self.docs:
            df.update(d.keys())
        n = len(self.docs)
        self.idf = {t: math.log(1 + (n - f + 0.5) / (f + 0.5)) for t, f in df.items()}

    def __len__(self) -> int:
        return len(self.chunks)

    def search(self, query: str, k: int = 4) -> list[dict]:
        q = tokenize(query)
        if not q or not self.chunks:
            return []
        scores = []
        for i, d in enumerate(self.docs):
            s = 0.0
            for t in q:
                tf = d.get(t)
                if not tf:
                    continue
                denom = tf + self.k1 * (1 - self.b + self.b * self.lens[i] / (self.avgdl or 1))
                s += self.idf.get(t, 0.0) * tf * (self.k1 + 1) / denom
            if s > 0:
                scores.append((s, i))
        scores.sort(reverse=True)
        results = []
        for rank, (s, i) in enumerate(scores[:k], start=1):
            c = self.chunks[i]
            results.append({"tag": f"S{rank}", "doc": c["doc"], "page": c.get("page"),
                            "text": c["text"], "score": round(s, 3)})
        return results

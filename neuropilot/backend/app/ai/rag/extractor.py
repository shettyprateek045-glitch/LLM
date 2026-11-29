"""Document text and page extraction."""

from __future__ import annotations

import io
import re
from typing import List, Tuple

TEXT_EXTS = {".txt", ".md", ".csv", ".json", ".py", ".js", ".ts", ".java", ".c", ".cpp",
             ".html", ".css", ".sql", ".yaml", ".yml", ".log", ".xml", ".ipynb"}
IMAGE_EXTS = {".png", ".jpg", ".jpeg", ".webp"}
SUPPORTED_EXTS = TEXT_EXTS | {".pdf", ".docx"} | IMAGE_EXTS


def get_file_ext(name: str) -> str:
    m = re.search(r"\.[A-Za-z0-9]+$", name)
    return m.group(0).lower() if m else ""


def extract_pages(filename: str, data: bytes) -> List[Tuple[int | None, str]]:
    """Return [(page_number_or_None, text), ...]."""
    ext = get_file_ext(filename)
    if ext == ".pdf":
        from pypdf import PdfReader
        reader = PdfReader(io.BytesIO(data))
        pages = []
        for i, page in enumerate(reader.pages):
            text = (page.extract_text() or "").strip()
            # Clean common pdf hyphenation and excessive spaces
            text = re.sub(r"(\w+)-\n(\w+)", r"\1\2", text)
            text = re.sub(r"\s+", " ", text).strip()
            if text:
                pages.append((i + 1, text))
        return pages or [(1, "[Scanned PDF: No extractable text layer found]")]

    if ext == ".docx":
        import docx
        doc = docx.Document(io.BytesIO(data))
        parts = [p.text.strip() for p in doc.paragraphs if p.text.strip()]
        for table in doc.tables:
            for row in table.rows:
                parts.append(" | ".join(cell.text.strip() for cell in row.cells if cell.text.strip()))
        return [(None, "\n".join(parts))]

    if ext in TEXT_EXTS:
        text = data.decode("utf-8", errors="ignore")
        return [(None, text)]

    if ext in IMAGE_EXTS:
        return [(None, f"[Image file {filename}: Indexed for multimodal inspection]")]

    raise ValueError(f"Unsupported file type '{ext}'. Supported: {', '.join(sorted(SUPPORTED_EXTS))}")

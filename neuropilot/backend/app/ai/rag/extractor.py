"""Document text and page extraction with validation for empty, corrupted, and encrypted PDFs."""

from __future__ import annotations

import base64
import io
import re
from typing import List, Tuple

TEXT_EXTS = {".txt", ".md", ".csv", ".json", ".py", ".js", ".ts", ".java", ".c", ".cpp",
             ".html", ".css", ".sql", ".yaml", ".yml", ".log", ".xml", ".ipynb"}
IMAGE_EXTS = {".png", ".jpg", ".jpeg", ".webp"}
SUPPORTED_EXTS = TEXT_EXTS | {".pdf", ".docx"} | IMAGE_EXTS


def get_file_ext(name: str) -> str:
    m = re.search(r"\.[A-Za-z0-9]+$", name or "")
    return m.group(0).lower() if m else ""


def _ocr_page_image_with_gemini(img_bytes: bytes, mime_type: str) -> str:
    """Best-effort OCR for scanned PDF page images when Gemini API key is configured."""
    from ...config import settings
    if not settings.GEMINI_API_KEY or not img_bytes:
        return ""
    try:
        from ..llm import LLMClient
        client = LLMClient(model="gemini-3.5-flash", provider="gemini")
        b64 = base64.b64encode(img_bytes).decode("utf-8")
        text = client.complete(
            [
                {
                    "role": "user",
                    "content": "Extract all readable text verbatim from this PDF page image. Return only the extracted text.",
                    "image": {"mime_type": mime_type or "image/png", "data": b64},
                }
            ],
            temperature=0.0,
            max_tokens=1500,
        )
        return (text or "").strip()
    except Exception:
        return ""


def _clean_page_text(raw: str) -> str:
    text = re.sub(r"(\w+)-\n(\w+)", r"\1\2", raw or "")
    return re.sub(r"\s+", " ", text).strip()


def extract_pages(filename: str, data: bytes) -> List[Tuple[int | None, str]]:
    """Return [(page_number_or_None, text), ...]. Rejects empty, corrupted, and locked PDFs."""
    ext = get_file_ext(filename)
    if ext not in SUPPORTED_EXTS:
        raise ValueError(f"Unsupported file type '{ext}'. Supported: {', '.join(sorted(SUPPORTED_EXTS))}")

    if not data or len(data.strip()) == 0:
        raise ValueError(f"Uploaded file '{filename}' is empty (0 bytes).")

    if ext == ".pdf":
        from pypdf import PdfReader
        from pypdf.errors import FileNotDecryptedError, PdfReadError

        try:
            reader = PdfReader(io.BytesIO(data))
        except PdfReadError as exc:
            raise ValueError(f"Corrupted or invalid PDF file '{filename}': {exc}") from exc
        except Exception as exc:
            raise ValueError(f"Unable to open PDF file '{filename}': {exc}") from exc

        if reader.is_encrypted:
            try:
                decrypted = reader.decrypt("")
            except Exception as exc:
                raise ValueError(
                    f"Password-protected PDF '{filename}' cannot be processed. Please unlock it and re-upload."
                ) from exc
            if not decrypted:
                raise ValueError(
                    f"Password-protected PDF '{filename}' cannot be processed. Please unlock it and re-upload."
                )

        try:
            total_pages = len(reader.pages)
        except FileNotDecryptedError as exc:
            raise ValueError(
                f"Password-protected PDF '{filename}' cannot be processed. Please unlock it and re-upload."
            ) from exc
        except PdfReadError as exc:
            raise ValueError(f"Corrupted PDF structure in '{filename}': {exc}") from exc

        if total_pages == 0:
            raise ValueError(f"PDF '{filename}' contains 0 pages.")

        pages: List[Tuple[int | None, str]] = []
        ocr_budget = 3
        for i, page in enumerate(reader.pages):
            try:
                raw_text = page.extract_text() or ""
            except FileNotDecryptedError as exc:
                raise ValueError(
                    f"Password-protected PDF '{filename}' cannot be read without a password."
                ) from exc
            except PdfReadError as exc:
                raise ValueError(f"Corrupted page content on page {i + 1} of '{filename}': {exc}") from exc

            text = _clean_page_text(raw_text)
            if not text and ocr_budget > 0:
                try:
                    imgs = list(getattr(page, "images", []) or [])
                    if imgs:
                        ocr_budget -= 1
                        img_obj = imgs[0]
                        mime = "image/jpeg" if getattr(img_obj, "name", "").lower().endswith((".jpg", ".jpeg")) else "image/png"
                        text = _clean_page_text(_ocr_page_image_with_gemini(img_obj.data, mime))
                except Exception:
                    pass

            if text:
                pages.append((i + 1, text))

        if not pages:
            raise ValueError(
                f"No readable text found in '{filename}'. The PDF is blank or a scanned image without an embedded OCR text layer."
            )
        return pages

    if ext == ".docx":
        import docx
        try:
            doc = docx.Document(io.BytesIO(data))
        except Exception as exc:
            raise ValueError(f"Corrupted or unreadable DOCX file '{filename}': {exc}") from exc
        parts = [p.text.strip() for p in doc.paragraphs if p.text.strip()]
        for table in doc.tables:
            for row in table.rows:
                row_text = " | ".join(cell.text.strip() for cell in row.cells if cell.text.strip())
                if row_text:
                    parts.append(row_text)
        joined = "\n".join(parts).strip()
        if not joined:
            raise ValueError(f"Document '{filename}' contains no extractable text.")
        return [(None, joined)]

    if ext in TEXT_EXTS:
        text = data.decode("utf-8", errors="ignore").strip()
        if not text:
            raise ValueError(f"Text file '{filename}' contains no readable content.")
        return [(None, text)]

    return [(None, f"[Image file {filename}: Indexed for multimodal inspection]")]

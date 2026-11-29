import io

import pytest

from core.rag import BM25Index, build_chunks, chunk_text, ingest_document
from core.tools import build_registry

DOC = (
    "Leave policy: employees get 24 paid leave days per year. Unused leave carries over up to 10 days.\n"
    + "filler text about the office canteen and parking. " * 80
    + "\nReimbursement: travel claims must be submitted within 30 days with receipts."
)


def test_chunking_overlap():
    chunks = chunk_text(" ".join(f"w{i}" for i in range(500)), chunk_words=100, overlap_words=20)
    assert len(chunks) == 6
    assert chunks[0].split()[-20:] == chunks[1].split()[:20]


def test_bm25_finds_right_passage():
    idx = BM25Index(build_chunks("policy.txt", DOC.encode()))
    hits = idx.search("How many paid leave days do I get?")
    assert hits and "24 paid leave" in hits[0]["text"] and hits[0]["tag"] == "S1"
    assert "30 days" in idx.search("deadline for travel reimbursement claims")[0]["text"]
    assert idx.search("the of and") == []


def test_docx_and_pdf_extraction():
    import docx
    d = docx.Document()
    d.add_paragraph("Quarterly revenue grew 18 percent.")
    buf = io.BytesIO()
    d.save(buf)
    assert "18 percent" in build_chunks("r.docx", buf.getvalue())[0]["text"]

    from pypdf import PdfWriter
    w = PdfWriter()
    w.add_blank_page(200, 200)
    pbuf = io.BytesIO()
    w.write(pbuf)
    assert build_chunks("blank.pdf", pbuf.getvalue()) == []


def test_unsupported_and_empty(store):
    sid = store.create_session()
    with pytest.raises(ValueError):
        ingest_document(store, sid, "x.exe", b"MZ")
    with pytest.raises(ValueError):
        ingest_document(store, sid, "empty.txt", b"   ")


def test_store_roundtrip_and_cascade(store):
    sid = store.create_session(persona="Coding Assistant")
    store.add_message(sid, "user", "hi")
    store.add_message(sid, "assistant", "hello", meta={"tools": []})
    n = ingest_document(store, sid, "policy.txt", DOC.encode())
    assert n == len(store.get_chunks(sid)) and n > 1
    assert store.get_messages(sid)[1]["meta"] == {"tools": []}
    assert "**You**" in store.export_markdown(sid)

    reg = build_registry(BM25Index(store.get_chunks(sid)), enable_web=False)
    assert "24 paid leave" in reg.run("search_documents", '{"query": "paid leave"}')

    store.delete_session(sid)
    assert store.get_session(sid) is None
    assert store.get_chunks(sid) == [] and store.get_messages(sid) == []

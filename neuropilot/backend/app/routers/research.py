"""Research Assistant router: generates structured deep research reports."""

from __future__ import annotations

import json
from typing import List, Dict, Any, Optional
from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel

from ..models.user import User
from ..security import get_current_user
from ..ai.llm import LLMClient
from ..ai.rag.hybrid import HybridRAG
from ..database import get_db
from ..models.knowledge import DocumentChunk
from sqlalchemy.orm import Session

router = APIRouter(prefix="/research", tags=["Research Assistant"])


class ResearchPlanRequest(BaseModel):
    query: str


class ResearchExecuteRequest(BaseModel):
    query: str
    sub_questions: List[str]
    use_documents: bool = True


@router.post("/plan")
def create_research_plan(
    req: ResearchPlanRequest,
    current_user: User = Depends(get_current_user),
):
    """Breaks down a complex research query into 3-5 structured sub-questions."""
    client = LLMClient()
    prompt = [
        {"role": "system", "content": "You are a Research Director. Decompose the research topic into 3 to 5 critical sub-questions that must be answered to form a comprehensive report. Return ONLY a JSON list of strings."},
        {"role": "user", "content": f"Topic: {req.query}"}
    ]
    raw = client.complete(prompt, temperature=0.3, max_tokens=300)
    try:
        cleaned = raw.strip().lstrip("```json").rstrip("```").strip()
        sub_qs = json.loads(cleaned)
    except Exception:
        sub_qs = [
            f"What are the foundational principles of {req.query}?",
            f"What are current real-world applications and benchmarks?",
            f"What are the major challenges and future directions?",
        ]
    return {"query": req.query, "sub_questions": sub_qs}


@router.post("/generate-report")
def generate_research_report(
    req: ResearchExecuteRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """Executes full research, queries knowledge base, and outputs comprehensive markdown report."""
    client = LLMClient()
    
    # Retrieve documents if requested
    evidence_text = ""
    if req.use_documents:
        chunks = db.query(DocumentChunk).filter(DocumentChunk.user_id == current_user.id).all()
        if chunks:
            chunk_dicts = [{"content": c.content, "document_id": c.document_id, "chunk_index": c.chunk_index, "page_number": c.page_number} for c in chunks]
            rag = HybridRAG(current_user.id, chunk_dicts)
            hits = rag.search(req.query, top_k=6)
            evidence_text = "\n\n".join(f"[{h['tag']}] {h['content']}" for h in hits)

    sub_q_str = "\n".join(f"- {q}" for q in req.sub_questions)
    report_prompt = [
        {"role": "system", "content": """You are an elite Research Fellow. Author an extensive, rigorous Research Report.
Include:
# Executive Summary
## Key Findings (addressing each sub-question)
## Comparative Analysis & Tradeoffs (markdown table)
## Verified Facts vs Assumptions
## Open Questions & Future Outlook
Ground all claims objectively. Use citation tags [S1], [S2] where document evidence is provided."""},
        {"role": "user", "content": f"Topic: {req.query}\n\nSub-questions:\n{sub_q_str}\n\nRetrieved Knowledge Evidence:\n{evidence_text or '(General scientific and industry knowledge)'}"}
    ]

    report = client.complete(report_prompt, temperature=0.3, max_tokens=1800)
    return {
        "query": req.query,
        "sub_questions": req.sub_questions,
        "report_markdown": report,
    }

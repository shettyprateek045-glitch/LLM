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


class SchemaExtractRequest(BaseModel):
    text: str
    schema_type: str = "movie"  # "movie", "resume", "invoice", "meeting", "custom"
    custom_schema: Optional[Dict[str, str]] = None


SCHEMA_TEMPLATES = {
    "movie": {
        "title": "Movie / Media Metadata (CineSage)",
        "fields": {
            "title": "string - film or media title",
            "release_year": "integer - release year (e.g. 2010)",
            "genre": "array of strings - primary genres (e.g. ['Sci-Fi', 'Thriller'])",
            "director": "string - director name",
            "cast": "array of strings - prominent cast actors",
            "rating": "number - rating out of 10 or 5",
            "summary": "string - 2-3 sentence plot/premise summary",
            "key_themes": "array of strings - central motifs or philosophical themes",
        }
    },
    "resume": {
        "title": "Resume & Candidate Profile",
        "fields": {
            "candidate_name": "string - full candidate name",
            "email": "string or null - contact email",
            "phone": "string or null - contact phone",
            "skills": "array of strings - core technical and domain skills",
            "years_of_experience": "number or null - estimated total years",
            "education": "array of strings - degrees and universities",
            "work_history": "array of objects with {company, role, duration, achievements}",
            "executive_summary": "string - short professional bio",
        }
    },
    "invoice": {
        "title": "Invoice & Financial Document",
        "fields": {
            "invoice_number": "string or null - invoice or receipt ID",
            "date": "string or null - date of invoice",
            "vendor_name": "string - seller or business name",
            "customer_name": "string or null - buyer name",
            "line_items": "array of objects with {description, quantity, unit_price, total}",
            "subtotal": "number or null - subtotal before tax",
            "tax": "number or null - tax amount",
            "total_amount": "number - final total paid or due",
            "currency": "string - currency symbol or code (e.g. USD, INR, EUR)",
        }
    },
    "meeting": {
        "title": "Meeting Notes & Action Items",
        "fields": {
            "meeting_title": "string - meeting subject",
            "date": "string or null - meeting date",
            "attendees": "array of strings - participants",
            "key_decisions": "array of strings - decisions agreed upon",
            "action_items": "array of objects with {task, owner, deadline}",
            "summary": "string - executive summary of discussion",
        }
    }
}


@router.get("/schemas")
def list_available_schemas():
    """Returns available structured extraction schemas."""
    return SCHEMA_TEMPLATES


@router.post("/extract-schema")
def extract_structured_schema(
    req: SchemaExtractRequest,
    current_user: User = Depends(get_current_user),
):
    """Pydantic-style structured data extraction from unstructured paragraphs."""
    if not req.text.strip():
        raise HTTPException(status_code=400, detail="Input text cannot be empty")

    template = SCHEMA_TEMPLATES.get(req.schema_type)
    fields = req.custom_schema if req.schema_type == "custom" and req.custom_schema else (template["fields"] if template else {})
    schema_label = template["title"] if template else "Custom Schema"

    schema_format_instructions = json.dumps(fields, indent=2)

    prompt = [
        {
            "role": "system",
            "content": f"""You are an expert Structured Output Parser.
Extract and parse data strictly according to this JSON schema specification:
{schema_format_instructions}

RULES:
1. Return ONLY valid, minified or indented JSON matching the schema.
2. If a field is not mentioned in the source, set it to null or empty list as appropriate.
3. Do not wrap in markdown or prose outside the JSON."""
        },
        {"role": "user", "content": f"Source Text to Parse:\n\"\"\"\n{req.text}\n\"\"\""}
    ]

    client = LLMClient()
    raw = client.complete(prompt, temperature=0.1, max_tokens=1000)

    try:
        import re
        cleaned = re.sub(r"^```[a-zA-Z]*\n?", "", raw.strip()).rstrip("```").strip()
        parsed_json = json.loads(cleaned)
    except Exception:
        # Fallback dictionary if model output is malformed
        parsed_json = {
            "error": "Failed to parse model output into JSON",
            "raw_output": raw,
            "fallback_extracted": True
        }

    return {
        "schema_type": req.schema_type,
        "schema_label": schema_label,
        "data": parsed_json,
        "raw_text_length": len(req.text),
    }

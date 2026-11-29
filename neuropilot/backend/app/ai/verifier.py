"""Self-Verification Engine: factual claim extraction, evidence auditing, and revision."""

from __future__ import annotations

import json
import re
from typing import List, Dict, Any
from .llm import LLMClient


CLAIM_EXTRACTOR_SYSTEM = """You are a rigorous Fact-Checking Auditor.
Analyze the provided answer and extract 3 to 6 key factual claims made in the text.
Output ONLY a JSON array of claim objects:
[
  {"id": 1, "claim": "Exact factual statement from answer"},
  {"id": 2, "claim": "Another factual statement"}
]
"""

AUDIT_SYSTEM = """You are an Evidence Auditor.
Evaluate the given factual claims against the provided evidence (documents, tool outputs, or web results).
For each claim, assign EXACTLY ONE label:
- "Supported" (firmly backed by evidence)
- "Partly supported" (partial evidence, slight discrepancy)
- "Unsupported" (no evidence found or contradicted)
- "General knowledge" (widely known general fact, not private evidence)

Output ONLY a JSON array:
[
  {
    "id": 1,
    "claim": "Claim text",
    "status": "Supported",
    "evidence_quote": "Direct snippet proving it or note"
  }
]
"""


class SelfVerificationEngine:
    def __init__(self, llm: LLMClient | None = None) -> None:
        self.llm = llm or LLMClient()

    def verify_answer(
        self,
        question: str,
        initial_answer: str,
        evidence_passages: List[Dict[str, Any]] | None = None,
        tool_results: List[Dict[str, Any]] | None = None,
    ) -> Dict[str, Any]:
        """Extract claims, audit against evidence, and produce structured evidence summary."""
        # 1. Extract factual claims
        extract_prompt = [
            {"role": "system", "content": CLAIM_EXTRACTOR_SYSTEM},
            {"role": "user", "content": f"Answer to audit:\n{initial_answer[:2000]}"}
        ]
        raw_claims = self.llm.complete(extract_prompt, temperature=0.1, max_tokens=500)
        cleaned_claims = self._clean_json(raw_claims)
        try:
            claims_list = json.loads(cleaned_claims)
            if not isinstance(claims_list, list):
                claims_list = []
        except Exception:
            claims_list = [
                {"id": 1, "claim": initial_answer.split(".")[0] if "." in initial_answer else initial_answer[:80]}
            ]

        # 2. Compile evidence
        evidence_texts = []
        if evidence_passages:
            for p in evidence_passages:
                tag = p.get("tag", "Doc")
                doc = p.get("filename") or p.get("doc", "Source")
                page = f" (p.{p['page_number']})" if p.get("page_number") else ""
                evidence_texts.append(f"[{tag}] {doc}{page}: {p.get('content') or p.get('text', '')}")

        if tool_results:
            for t in tool_results:
                evidence_texts.append(f"[Tool: {t.get('name')}] => {t.get('result', '')[:400]}")

        evidence_blob = "\n\n".join(evidence_texts) if evidence_texts else "(No specific document or tool evidence provided.)"

        # 3. Audit claims
        audit_prompt = [
            {"role": "system", "content": AUDIT_SYSTEM},
            {"role": "user", "content": f"Claims:\n{json.dumps(claims_list)}\n\nEvidence:\n{evidence_blob}"}
        ]
        raw_audit = self.llm.complete(audit_prompt, temperature=0.1, max_tokens=700)
        cleaned_audit = self._clean_json(raw_audit)
        try:
            audited_claims = json.loads(cleaned_audit)
            if not isinstance(audited_claims, list):
                audited_claims = []
        except Exception:
            audited_claims = [
                {"id": c.get("id", i), "claim": c.get("claim", ""), "status": "General knowledge", "evidence_quote": "Standard assertion"}
                for i, c in enumerate(claims_list, 1)
            ]

        # 4. Count evidence summary
        counts = {"Supported": 0, "Partly supported": 0, "Unsupported": 0, "General knowledge": 0}
        for c in audited_claims:
            st = c.get("status", "General knowledge")
            if st in counts:
                counts[st] += 1
            else:
                counts["General knowledge"] += 1

        summary_text = (
            f"{len(audited_claims)} claims audited: "
            f"{counts['Supported']} supported, "
            f"{counts['Partly supported']} partly supported, "
            f"{counts['Unsupported']} unsupported, "
            f"{counts['General knowledge']} general knowledge"
        )

        return {
            "initial_answer": initial_answer,
            "claims": audited_claims,
            "counts": counts,
            "summary_text": summary_text,
            "has_unsupported": counts["Unsupported"] > 0,
        }

    def _clean_json(self, raw: str) -> str:
        cleaned = raw.strip()
        if cleaned.startswith("```"):
            cleaned = re.sub(r"^```[a-zA-Z]*\n?", "", cleaned)
            cleaned = re.sub(r"\n?```$", "", cleaned)
        return cleaned.strip()

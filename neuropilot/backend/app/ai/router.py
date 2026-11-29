"""Smart Question Router: classifies queries and selects optimal models, tools, and personas."""

from __future__ import annotations

import re
from typing import Dict, Any


ROUTE_SPECS = {
    "math": {
        "icon": "🧮",
        "label": "Math & Calculations",
        "model": "gemini-3.5-flash-lite",
        "temperature": 0.1,
        "persona": "General Assistant",
        "enable_tools": True,
        "enable_rag": False,
    },
    "document": {
        "icon": "📄",
        "label": "Document Intelligence",
        "model": "gemini-3.5-flash-lite",
        "temperature": 0.2,
        "persona": "Document Analyst",
        "enable_tools": True,
        "enable_rag": True,
    },
    "code": {
        "icon": "💻",
        "label": "Software Engineering",
        "model": "gemini-3.5-flash-lite",
        "temperature": 0.2,
        "persona": "Coding Assistant",
        "enable_tools": True,
        "enable_rag": False,
    },
    "research": {
        "icon": "🔬",
        "label": "Deep Research",
        "model": "gemini-3.5-flash",
        "temperature": 0.4,
        "persona": "General Assistant",
        "enable_tools": True,
        "enable_rag": True,
    },
    "current_events": {
        "icon": "🌐",
        "label": "Live Web Search",
        "model": "gemini-3.5-flash-lite",
        "temperature": 0.3,
        "persona": "General Assistant",
        "enable_tools": True,
        "enable_rag": False,
    },
    "learning": {
        "icon": "🎓",
        "label": "Educational & Tutor",
        "model": "gemini-3.5-flash-lite",
        "temperature": 0.4,
        "persona": "Study Tutor",
        "enable_tools": True,
        "enable_rag": False,
    },
    "creative": {
        "icon": "🎨",
        "label": "Creative Writing",
        "model": "gemini-3.5-flash",
        "temperature": 0.8,
        "persona": "Writing Assistant",
        "enable_tools": False,
        "enable_rag": False,
    },
    "sensitive": {
        "icon": "🛡️",
        "label": "Privacy-Protected Query",
        "model": "gemini-3.5-flash-lite",
        "temperature": 0.3,
        "persona": "General Assistant",
        "enable_tools": True,
        "enable_rag": True,
    },
    "casual": {
        "icon": "💬",
        "label": "General Conversation",
        "model": "gemini-3.5-flash-lite",
        "temperature": 0.6,
        "persona": "General Assistant",
        "enable_tools": False,
        "enable_rag": False,
    },
}


def classify_query(text: str) -> Dict[str, Any]:
    """Fast, deterministic pattern matching router with confidence scoring."""
    t = text.strip().lower()

    # 1. Math check
    if re.search(r"(\bcalculate\b|\bformula\b|\bsolve\b|\bsum\b|\bemi\b|\binterest\b|\bmultiply\b|\bsqrt\b|\b[-+*/^]{2,}|\d+\s*[-+*/×÷%^]\s*\d+)", t):
        return {
            "type": "math",
            "confidence_label": "High (Rule-based)",
            "reason": "Mathematical operator or calculation request detected",
            **ROUTE_SPECS["math"]
        }

    # 2. Document Q&A check
    if re.search(r"(\bdocument\b|\bpdf\b|\bfile\b|\bpassage\b|\buploaded\b|\bsyllabus\b|\bpolicy\b|\battachment\b)", t):
        return {
            "type": "document",
            "confidence_label": "High (Rule-based)",
            "reason": "Explicit reference to documents, files, or attachments",
            **ROUTE_SPECS["document"]
        }

    # 3. Coding check
    if re.search(r"(\bdef\b|\bfunction\b|\bclass\b|\bcode\b|\bpython\b|\bjavascript\b|\btypescript\b|\bsql\b|\bbug\b|\berror\b|\bdebug\b|\bapi\b|\brefactor\b|\btest\b|```)", t):
        return {
            "type": "code",
            "confidence_label": "High (Rule-based)",
            "reason": "Programming syntax, language keyword, or coding instruction detected",
            **ROUTE_SPECS["code"]
        }

    # 4. Live / Web search / Current events check
    if re.search(r"(\bnews\b|\blatest\b|\brecent events\b|\bsearch the web\b|\bgoogle\b|\bcurrent weather\b|\bwhat date is it\b|\bwhat is the date\b|\bcurrent time\b|\btoday's date\b|\btoday's headlines\b|\bweather in\b)", t):
        return {
            "type": "current_events",
            "confidence_label": "High (Rule-based)",
            "reason": "Temporal or external web search indicators present",
            **ROUTE_SPECS["current_events"]
        }

    # 5. Research check
    if re.search(r"(\bresearch\b|\banalyze\b|\bcompare\b|\bliterature\b|\bsynthesis\b|\bpros and cons\b|\bcomprehensive report\b)", t):
        return {
            "type": "research",
            "confidence_label": "Medium (Semantic)",
            "reason": "Deep inquiry or comparative research prompt detected",
            **ROUTE_SPECS["research"]
        }

    # 6. Learning / Tutor check
    if re.search(r"(\bexplain\b|\bteach\b|\blearn\b|\bquiz\b|\bmcqs\b|\btutor\b|\bconcept\b|\bunderstand\b)", t):
        return {
            "type": "learning",
            "confidence_label": "High (Rule-based)",
            "reason": "Pedagogical explanation or study inquiry detected",
            **ROUTE_SPECS["learning"]
        }

    # 7. Creative check
    if re.search(r"(\bstory\b|\bpoem\b|\bdraft an email\b|\bessay\b|\bwrite a\b|\bcreativity\b|\bjoke\b|\bsong\b)", t):
        return {
            "type": "creative",
            "confidence_label": "Medium (Semantic)",
            "reason": "Creative generation or artistic text prompt detected",
            **ROUTE_SPECS["creative"]
        }

    # Default fallback: casual chat
    return {
        "type": "casual",
        "confidence_label": "Moderate",
        "reason": "Standard multi-turn dialogue query",
        **ROUTE_SPECS["casual"]
    }

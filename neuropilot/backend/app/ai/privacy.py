"""Privacy Shield: detects and masks sensitive personal information before cloud dispatch."""

from __future__ import annotations

import re
from typing import Dict, Tuple, List


# Regex patterns for sensitive identifiers
EMAIL_REGEX = r"[a-zA-Z0-9_.+-]+@[a-zA-Z0-9-]+\.[a-zA-Z0-9-.]+"
PHONE_IN_REGEX = r"(?:\+91[\-\s]?)?[6-9]\d{9}"
AADHAAR_REGEX = r"\b[2-9]\d{3}\s?\d{4}\s?\d{4}\b"
PAN_REGEX = r"\b[A-Z]{5}[0-9]{4}[A-Z]{1}\b"
CREDIT_CARD_REGEX = r"\b(?:\d{4}[-\s]?){3}\d{4}\b"
IPV4_REGEX = r"\b(?:\d{1,3}\.){3}\d{1,3}\b"


class PrivacyShield:
    def __init__(self, custom_names: List[str] | None = None) -> None:
        self.custom_names = [n.strip() for n in (custom_names or []) if n.strip()]

    def redact(self, text: str) -> Tuple[str, Dict[str, str], int]:
        """Redact PII from user text and return (sanitized_text, mapping, count)."""
        mapping: Dict[str, str] = {}
        counter = {"count": 0}

        def make_placeholder(kind: str, original: str) -> str:
            # Check if this exact original already has a placeholder
            for ph, orig in mapping.items():
                if orig == original:
                    return ph
            counter["count"] += 1
            ph = f"[[REDACTED_{kind}_{counter['count']}]]"
            mapping[ph] = original
            return ph

        redacted = text

        # 1. Email
        redacted = re.sub(EMAIL_REGEX, lambda m: make_placeholder("EMAIL", m.group(0)), redacted)
        # 2. PAN
        redacted = re.sub(PAN_REGEX, lambda m: make_placeholder("PAN", m.group(0)), redacted)
        # 3. Aadhaar
        redacted = re.sub(AADHAAR_REGEX, lambda m: make_placeholder("AADHAAR", m.group(0)), redacted)
        # 4. Indian Phone
        redacted = re.sub(PHONE_IN_REGEX, lambda m: make_placeholder("PHONE", m.group(0)), redacted)
        # 5. Credit Cards
        redacted = re.sub(CREDIT_CARD_REGEX, lambda m: make_placeholder("CARD", m.group(0)), redacted)
        # 6. IPv4
        redacted = re.sub(IPV4_REGEX, lambda m: make_placeholder("IP", m.group(0)), redacted)

        # 7. User Custom Names
        for name in self.custom_names:
            if re.search(re.escape(name), redacted, flags=re.IGNORECASE):
                redacted = re.sub(
                    re.escape(name),
                    lambda m: make_placeholder("NAME", m.group(0)),
                    redacted,
                    flags=re.IGNORECASE,
                )

        return redacted, mapping, counter["count"]

    def restore(self, text: str, mapping: Dict[str, str]) -> str:
        """Restore redacted placeholders back to original values."""
        if not mapping:
            return text
        result = text
        for placeholder, original in mapping.items():
            result = result.replace(placeholder, original)
        return result

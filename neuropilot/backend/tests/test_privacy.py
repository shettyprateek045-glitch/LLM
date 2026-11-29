"""Test Privacy Shield PII redaction and round-trip restoration."""

from app.ai.privacy import PrivacyShield


def test_privacy_shield_redaction():
    shield = PrivacyShield(custom_names=["Prateek", "AcmeCorp"])
    text = (
        "Hello, my name is Prateek and my email is test.user@gmail.com. "
        "Call me at +91 9876543210 or check my PAN ABCDE1234F. "
        "My server IP is 192.168.1.50 and I work at AcmeCorp."
    )
    redacted, mapping, count = shield.redact(text)

    assert count >= 5
    assert "test.user@gmail.com" not in redacted
    assert "+91 9876543210" not in redacted
    assert "ABCDE1234F" not in redacted
    assert "192.168.1.50" not in redacted
    assert "Prateek" not in redacted

    # Verify round-trip restoration
    restored = shield.restore(redacted, mapping)
    assert restored == text

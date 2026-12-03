"""Mask CNIC and phone numbers before anything is stored or logged."""
import re

# CNIC: 12345-1234567-1 (dashes optional). Phone: 03001234567, 0300-1234567, +92 300 1234567.
_CNIC = re.compile(r"(?<!\d)\d{5}[-\s]?\d{7}[-\s]?\d(?!\d)")
_PHONE = re.compile(r"(?<![\d+])(?:\+92|0092|0)[-\s]?3\d{2}[-\s]?\d{7}(?!\d)")
_DIGITS = re.compile(r"(?<!\d)\d{9,}(?!\d)")  # any other long number (account, PSID, tracking no.)


def mask(text: str) -> str:
    text = _CNIC.sub("[CNIC]", text)
    text = _PHONE.sub("[PHONE]", text)
    return _DIGITS.sub("[NUMBER]", text)

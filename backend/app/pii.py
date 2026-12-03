"""Mask CNIC and phone numbers before anything is stored or logged."""
import re

# Separators (space, dash, dot) may sit between any digits: 35202-1234567-1, 0300 123 4567, +92 300 1234567.
_CNIC = re.compile(r"(?<!\d)\d{5}(?:[-\s.]?\d){8}(?!\d)")
_PHONE = re.compile(r"(?<![\d+])(?:\+?92|0092|0)[-\s.]?3\d{2}(?:[-\s.]?\d){7}(?!\d)")
_DIGITS = re.compile(r"(?<!\d)\d{9,}(?!\d)")  # any other long number (account, PSID, tracking no.)


def mask(text: str) -> str:
    text = _CNIC.sub("[CNIC]", text)
    text = _PHONE.sub("[PHONE]", text)
    return _DIGITS.sub("[NUMBER]", text)

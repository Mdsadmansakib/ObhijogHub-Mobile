"""Suggested abuse types for text in Bangla, English and Banglish.

Joins the shared word lists and trained model (text_model.py), which know how abuse is written in
messages, with the phrases below, which also know how people describe it in a report.
"""

import re
import unicodedata
from datetime import UTC, datetime

from pydantic import BaseModel, Field

from app.services import text_model

MODEL = "word-lists-and-text-model"
VERSION = f"0.3.0+{text_model.version()}"
PHRASE_CONFIDENCE = 0.55


class Suggestion(BaseModel):
    label: str
    confidence: float = Field(ge=0, le=1)
    provider: str
    model_version: str
    analyzed_at: datetime
    evidence_reference: str
    human_review_state: str
    explanation: str


class TextOutput(BaseModel):
    suggestions: list[Suggestion]
    signals: list[str]
    warning: str


def _normalise(value: str) -> str:
    # Bangla letters such as "য়" have precomposed and decomposed encodings; NFC makes the
    # text and the patterns use the same form so keyboard differences don't hide a match.
    return unicodedata.normalize("NFC", value)


def _compile(pattern: str) -> re.Pattern:
    return re.compile(_normalise(pattern), re.IGNORECASE)


# Bangla, English and common Banglish spellings. Patterns favour clear phrases over single words
# so that everyday text is not flagged.
PATTERNS = {
    "threats": [
        r"\bkill (?:you|u|him|her|them|your)\b", r"\bhurt you\b", r"\bwill (?:beat|rape|burn) (?:you|u)\b",
        r"মেরে ফেল", r"মারব", r"খুন কর", r"দেখে নেব", r"\bmere fel", r"\bkhun kor",
    ],
    "sexual_harassment": [
        r"যৌন হয়রানি", r"sexual harassment", r"\bsend (?:me )?(?:your )?(?:nudes?|naked)\b",
        r"\bnudes? (?:pic|pathao|dao)", r"নগ্ন ছবি (?:দাও|পাঠাও)", r"কুপ্রস্তাব",
    ],
    "abusive_comments": [
        r"গালি", r"abuse you", r"insult", r"কুত্তার বাচ্চা", r"শুয়োরের বাচ্চা", r"হারামজাদা",
        r"\bkuttar bach", r"\bharamjada", r"\bbitch\b", r"\bwhore\b",
    ],
    "hate_speech": [
        r"\b(?:all|those) (?:hindus?|muslims?|christians?|buddhists?|hijras?) (?:should|must) (?:die|leave)\b",
        r"মালাউন", r"\bmalaun\b",
    ],
    "intimate_image_abuse": [
        r"\b(?:nude|naked|private|intimate) (?:photos?|pictures?|pics?|videos?)\b",
        r"(?:নগ্ন|আপত্তিকর|গোপন|অন্তরঙ্গ) (?:ছবি|ভিডিও)",
    ],
    "deepfake_abuse": [r"\bdeep ?fake", r"ডিপফেক", r"\bphotoshopped\b", r"এডিট করা ছবি", r"মুখ বসিয়ে"],
    "impersonation": [r"fake (?:profile|account|id)\b", r"নকল আইডি", r"ভুয়া আইডি", r"ফেক আইডি", r"\bfek id\b"],
    "hacking": [
        r"hacked my (?:account|facebook|id|phone)", r"অ্যাকাউন্ট হ্যাক", r"আইডি হ্যাক", r"\bid hack\b",
        r"password (?:was )?changed without",
    ],
    "cyberstalking": [r"stalking", r"অনুসরণ করছে", r"follow(?:s|ing) me everywhere", r"সবসময় নজর রাখ"],
    "defamation": [r"\bspread(?:ing)? (?:false )?rumou?rs?\b", r"গুজব ছড়", r"মিথ্যা রটাচ্ছে", r"মানহানি"],
    "body_shaming": [r"body ?sham", r"\bfat (?:pig|cow)\b", r"\bugly (?:pig|cow|face)\b", r"মোটা গরু", r"কালো পেত্নী"],
    "self_harm_incitement": [r"\b(?:go )?kill yourself\b", r"\bkys\b", r"আত্মহত্যা কর(?:ো|িস|ে ফেল)", r"\bgo(?: and)? die\b", r"মরে যা"],
    "child_grooming": [r"don'?t tell (?:your )?(?:parents|mom|mother|dad)", r"বাবা[- ]মাকে বলো না", r"আব্বু[- ]আম্মুকে বলো না"],
}
SELF_HARM = _compile(
    r"\b(?:i (?:want to|will|wanna) (?:die|kill myself|end my life)|suicid(?:e|al))\b"
    r"|আত্মহত্যা করতে|মরে যেতে চাই|বাঁচতে চাই না|বেঁচে থাকতে চাই না"
)
PHONE = re.compile(r"(?<!\d)(?:\+?88)?01[3-9]\d{8}(?!\d)")
EMAIL = re.compile(r"\b[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}\b", re.IGNORECASE)
# Bangladeshi NID numbers have exactly 10, 13 or 17 digits.
NID_LIKE = re.compile(r"(?<!\d)(?:\d{17}|\d{13}|\d{10})(?!\d)")
ADDRESS = _compile(r"\b(?:house|road|flat|holding)\s*(?:no\.?|#)?\s*\d+|(?:বাসা|বাড়ি|রোড|ফ্ল্যাট)\s*(?:নং|নম্বর)?\s*[০-৯\d]+")
BANGLA_DIGITS = str.maketrans("০১২৩৪৫৬৭৮৯", "0123456789")
MONEY = _compile(r"\b(?:money|pay|send cash|bikash|bkash)\b|\btaka (?:de|dao|pathao|na dile)\b|টাকা|বিকাশ")
LABELS = frozenset(PATTERNS) | {"doxxing", "sextortion", "extortion"}
EXPOSE = _compile(
    r"\b(?:expose|leak|publish|post) (?:your|ur|my|her|his|them|it)\b|\bleak|\bviral\b|\bchoriye\b"
    r"|ফাঁস|ছড়িয়ে|ছড়াব|ভাইরাল|ছেড়ে দেব"
)


def personal_data(text: str) -> list[str]:
    """Kinds of personal data present. `text` must already use ASCII digits."""
    kinds = []
    if PHONE.search(text):
        kinds.append("phone")
    if NID_LIKE.search(PHONE.sub(" ", text)):
        kinds.append("national_id")
    if EMAIL.search(text):
        kinds.append("email")
    if ADDRESS.search(text):
        kinds.append("address")
    return kinds


def redact(text: str) -> str:
    """Remove personal data so text can be kept as an anonymous training sample."""
    text = _normalise(text).translate(BANGLA_DIGITS)
    text = re.sub(r"https?://\S+", "[link]", text)
    for pattern, name in ((EMAIL, "email"), (PHONE, "phone"), (NID_LIKE, "id"), (ADDRESS, "address")):
        text = pattern.sub(f"[{name}]", text)
    return re.sub(r"@[\w.]+", "[handle]", text)


def analyze(text: str, reference: str) -> TextOutput:
    text = _normalise(text)
    digits = text.translate(BANGLA_DIGITS)
    lowered = text.lower()
    detected = text_model.detect(text)
    labels: set[str] = set(detected)
    matched: set[str] = set()
    signals: set[str] = set()
    for label, patterns in PATTERNS.items():
        if any(_compile(pattern).search(lowered) for pattern in patterns):
            matched.add(label)
    labels |= matched
    found = personal_data(digits)
    if found:
        labels.add("doxxing")
        signals.add("possible_personal_data_exposure")
        signals.update(f"contains_{kind}" for kind in found)
    if MONEY.search(text) and EXPOSE.search(text):
        labels.add("sextortion")
        signals.add("possible_sextortion_pattern")
    elif MONEY.search(text) and "threats" in labels:
        labels.add("extortion")
    if SELF_HARM.search(text):
        signals.add("possible_self_harm")
    if "threats" in labels:
        signals.add("possible_threat")
    phrases = matched | (labels - set(detected))
    timestamp = datetime.now(UTC)
    suggestions = [
        Suggestion(
            label=label,
            confidence=max(PHRASE_CONFIDENCE if label in phrases else 0, detected.get(label, 0)),
            provider=MODEL,
            model_version=VERSION,
            analyzed_at=timestamp,
            evidence_reference=reference,
            human_review_state="pending",
            explanation="Word list or trained model signal; human review required",
        )
        for label in sorted(labels)
    ]
    return TextOutput(
        suggestions=suggestions,
        signals=sorted(signals),
        warning="These are suggestions for a person to check, not findings of fact.",
    )

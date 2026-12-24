"""What the AI may do to a case on its own: raise its severity, never lower it.

It adds safety signals it found to the case, and the same rule table that handles the reporter's
own answers turns them into a severity. A reviewer still checks every case and can lower it.
"""

import json
import re

from sqlalchemy.orm import Session

from app.models import Case, CaseEvent, Notification
from app.services import rule_based
from app.services.audit import append_audit
from app.services.severity import ORDER, initial_severity

# The nudity model gives everyday photos scores near 0 and explicit ones scores near 1.
NUDITY_THRESHOLD = 0.5
# Below these a suggestion is too uncertain to change how fast people act on a case. People often
# write the abuser's own phone number in a report, so personal data alone is not doxxing.
CONFIDENT = 0.55
CONFIDENT_FOR = {"doxxing": 0.7}
SIGNAL_FOR = {
    "sextortion": "sextortion",
    "intimate_image_abuse": "intimate_image",
    "child_grooming": "under_18",
    "doxxing": "doxxing",
    "hacking": "account_hacking",
    "threats": "threatening_message",
}
LIFE_THREAT = re.compile(
    rule_based._normalise(
        r"\b(?:kill|murder|rape|stab|shoot|acid|burn)\b(?!\s*(?:time|joy))"
        r"|মেরে ?ফেল|খুন|জবাই|এসিড|অ্যাসিড|ধর্ষণ|পুড়িয়ে|প্রাণে মার|লাশ|mere ?fel|khun kor|jobai|dhorshon"
    ),
    re.IGNORECASE,
)


def find_signals(text: str) -> set[str]:
    result = rule_based.analyze(text, "unsaved")
    labels = {
        item.label
        for item in result.suggestions
        if item.confidence >= CONFIDENT_FOR.get(item.label, CONFIDENT)
    }
    found = {SIGNAL_FOR[label] for label in labels if label in SIGNAL_FOR}
    if "threats" in labels and LIFE_THREAT.search(rule_based._normalise(text)):
        found.add("threat_to_life")
    if "possible_self_harm" in result.signals:
        found.add("self_harm")
    return found


def all_signals(case: Case) -> list[str]:
    """The reporter's own answers together with what the AI found."""
    return sorted({*json.loads(case.safety_signals or "[]"), *json.loads(case.ai_signals or "[]")})


def raise_for_signals(db: Session, case: Case, found: set[str]) -> None:
    """Add new signals and raise the severity if the rules say so. The caller commits.

    Signals already known are skipped, so a severity a reviewer lowered stays lowered."""
    new = found - set(all_signals(case))
    if not new or case.status == "Closed":
        return
    case.ai_signals = json.dumps(sorted({*json.loads(case.ai_signals or "[]"), *new}))
    severity = initial_severity(db, sorted(new))
    if ORDER[severity] <= ORDER[case.severity]:
        return
    previous, case.severity = case.severity, severity
    db.add(
        CaseEvent(
            case_id=case.id,
            actor_role="system",
            old_status=case.status,
            new_status=case.status,
            reason=f"Severity raised from {previous} to {severity} by an automatic safety check. "
            "A reviewer will confirm it.",
        )
    )
    db.add(Notification(case_id=case.id, recipient_role="reviewer", text="A case needs review."))
    append_audit(db, "case.severity_raised_by_ai", case.id)


def check_text(db: Session, case: Case, text: str) -> None:
    raise_for_signals(db, case, find_signals(text))

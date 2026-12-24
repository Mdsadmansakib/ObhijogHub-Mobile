"""Opt-in training data: redacted text with a reviewer-confirmed label, removed on withdrawal."""

from sqlalchemy import delete, select
from sqlalchemy.orm import Session

from app.core.security import utcnow
from app.models import AbuseCategory, Case, ReviewDecision, TrainingSample
from app.services.audit import append_audit
from app.services.rule_based import redact


def store_training_sample(db: Session, case: Case, label: str) -> None:
    """Add or update this case's sample. Does nothing without consent. The caller commits."""
    if case.training_consent_at is None:
        return
    row = db.scalar(select(TrainingSample).where(TrainingSample.case_id == case.id))
    if row is None:
        db.add(
            TrainingSample(case_id=case.id, text_redacted=redact(case.description), label=label)
        )
    else:
        row.label = label


def set_training_consent(db: Session, case: Case, granted: bool) -> None:
    if granted == (case.training_consent_at is not None):
        return
    if granted:
        case.training_consent_at = utcnow()
        label = db.scalar(
            select(AbuseCategory.slug)
            .join(ReviewDecision, ReviewDecision.category_id == AbuseCategory.id)
            .where(ReviewDecision.case_id == case.id)
            .order_by(ReviewDecision.created_at.desc())
            .limit(1)
        )
        if label:
            store_training_sample(db, case, label)
    else:
        case.training_consent_at = None
        db.execute(delete(TrainingSample).where(TrainingSample.case_id == case.id))
    append_audit(db, f"case.training_consent_{'granted' if granted else 'withdrawn'}", case.id)
    db.commit()

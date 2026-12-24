"""Aggregate counts shared by the administrator and public views."""

from collections import Counter

from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.models import AbuseCategory, Case, ReviewDecision
from app.services.review_response import aware


def cases_by_type(db: Session) -> dict[str, int]:
    """Count by the reviewer's latest category, or the reporter's own choice before review."""
    slugs = dict(db.execute(select(AbuseCategory.id, AbuseCategory.slug)).all())
    decided: dict[str, str] = {}
    for case_id, category_id in db.execute(
        select(ReviewDecision.case_id, ReviewDecision.category_id)
        .where(ReviewDecision.category_id.is_not(None))
        .order_by(ReviewDecision.created_at)
    ):
        decided[case_id] = slugs[category_id]
    counts = Counter(
        decided.get(case_id) or abuse_type or "unclassified"
        for case_id, abuse_type in db.execute(select(Case.id, Case.abuse_type))
    )
    return dict(counts)


def _grouped(db: Session, column) -> dict[str, int]:
    return {
        key or "unspecified": count
        for key, count in db.execute(select(column, func.count()).group_by(column))
    }


def administrator_statistics(db: Session) -> dict:
    durations = [
        (aware(closed) - aware(created)).total_seconds() / 3600
        for created, closed in db.execute(
            select(Case.created_at, Case.closed_at).where(
                Case.closed_at.is_not(None), Case.merged_into_case_id.is_(None)
            )
        )
    ]
    return {
        "total": db.scalar(select(func.count(Case.id))) or 0,
        "status": _grouped(db, Case.status),
        "severity": _grouped(db, Case.severity),
        "type": cases_by_type(db),
        "district": _grouped(db, Case.district),
        "closed_cases": len(durations),
        "average_resolution_hours": (
            round(sum(durations) / len(durations), 1) if durations else None
        ),
    }

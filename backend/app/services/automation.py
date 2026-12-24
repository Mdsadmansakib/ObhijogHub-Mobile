"""Unit response clocks, retention, and the background task that runs every sweep."""

import asyncio
import logging
from datetime import timedelta

from sqlalchemy import select, text
from sqlalchemy.orm import Session

from app.core.config import settings
from app.core.security import utcnow
from app.models import Case, RetentionPolicy, StaffUser, UnitEscalation, UnitResponseTarget
from app.services.audit import append_audit
from app.services.delivery import send_waiting
from app.services.evidence import add_missing_timestamps
from app.services.pages import scan_pages
from app.services.review_response import aware, run_escalation_sweep
from app.services.uploads import remove_expired

logger = logging.getLogger(__name__)
DEFAULT_ARCHIVE_DAYS = 730


def _lock(db: Session, key: int) -> None:
    if db.bind and db.bind.dialect.name == "postgresql":
        db.execute(text("SELECT pg_advisory_xact_lock(:key)"), {"key": key})


def unit_due_at(case: Case, target: UnitResponseTarget | None):
    """When the unit must have claimed the case; None once claimed or with no target set."""
    if case.status != "Sent to unit" or target is None or case.unit_clock_started_at is None:
        return None
    return aware(case.unit_clock_started_at) + timedelta(minutes=target.minutes)


def run_unit_escalations(db: Session, staff: StaffUser | None = None) -> dict:
    """Raise unclaimed cases to the supervisor when overdue, then to the district head after as
    long again."""
    _lock(db, 1938475)
    actor_id = staff.id if staff else None
    targets = {row.severity: row for row in db.scalars(select(UnitResponseTarget))}
    now = utcnow()
    overdue = created = 0
    for case in db.scalars(select(Case).where(Case.status == "Sent to unit")):
        target = targets.get(case.severity)
        due = unit_due_at(case, target)
        if due is None or due > now:
            continue
        overdue += 1
        level = 2 if now >= due + timedelta(minutes=target.minutes) else 1
        done = set(
            db.scalars(
                select(UnitEscalation.level).where(
                    UnitEscalation.case_id == case.id,
                    UnitEscalation.clock_started_at == case.unit_clock_started_at,
                )
            )
        )
        for step in range(1, level + 1):
            if step in done:
                continue
            db.add(
                UnitEscalation(
                    case_id=case.id, clock_started_at=case.unit_clock_started_at, level=step
                )
            )
            append_audit(db, f"case.unit_escalated_level_{step}", case.id, actor_id)
            created += 1
    db.commit()
    return {"overdue": overdue, "newly_escalated": created}


def archive_after_days(db: Session) -> int:
    policy = db.get(RetentionPolicy, 1)
    return policy.archive_after_days if policy else DEFAULT_ARCHIVE_DAYS


def run_retention(db: Session, staff: StaffUser | None = None) -> dict:
    """Archive long-closed cases. Nothing is deleted, and cases under legal hold are skipped."""
    _lock(db, 1938476)
    before = utcnow() - timedelta(days=archive_after_days(db))
    rows = db.scalars(
        select(Case).where(
            Case.status == "Closed",
            Case.closed_at < before,
            Case.archived_at.is_(None),
            Case.legal_hold.is_(False),
        )
    ).all()
    for case in rows:
        case.archived_at = utcnow()
        append_audit(db, "case.archived", case.id, staff.id if staff else None)
    db.commit()
    return {"archived": len(rows)}


def run_all() -> None:
    from app.db.session import SessionLocal

    for sweep in (
        run_escalation_sweep,
        run_unit_escalations,
        run_retention,
        add_missing_timestamps,
        send_waiting,
        remove_expired,
        scan_pages,
    ):
        try:
            with SessionLocal() as db:
                sweep(db)
        except Exception:
            # One failed sweep, or a database that is briefly down, must not stop the others.
            logger.exception("Automatic sweep %s failed", sweep.__name__)


async def automation_loop() -> None:
    while True:
        await asyncio.sleep(settings().automation_interval_minutes * 60)
        await asyncio.to_thread(run_all)

"""Administrator tools: staff accounts, rule tables, clocks, retention and statistics."""

from typing import Annotated, Literal

from fastapi import APIRouter, HTTPException, Query
from pydantic import BaseModel, Field
from sqlalchemy import select

from app.api.deps import DB
from app.api.routes.admin import Admin
from app.core.config import settings
from app.core.security import encrypt_identity, hash_secret, totp_secret, utcnow
from app.models import (
    AbuseCategory,
    Case,
    ComplaintDraft,
    LegalRule,
    RetentionPolicy,
    SeverityRule,
    StaffUnit,
    StaffUser,
    SupportEntry,
    UnitEscalation,
    UnitResponseTarget,
)
from app.services import modules, pages
from app.services.audit import append_audit, verify_chain
from app.services.automation import archive_after_days, run_retention, run_unit_escalations
from app.services.delivery import email_configured, sms_configured
from app.services.review_response import SEVERITIES
from app.services.severity import CRITICAL
from app.services.staff import end_sessions
from app.services.statistics import administrator_statistics

router = APIRouter(prefix="/admin", tags=["administration"])
Limit = Annotated[int, Query(ge=1, le=100)]
Offset = Annotated[int, Query(ge=0)]


class StaffUpdateIn(BaseModel):
    active: bool
    role: Literal["reviewer", "officer", "supervisor", "administrator", "volunteer"]
    unit_id: str | None = None


class StaffResetIn(BaseModel):
    password: str = Field(min_length=12, max_length=200)


class ActiveIn(BaseModel):
    active: bool


class TargetIn(BaseModel):
    minutes: int = Field(ge=15, le=10080)


class RetentionIn(BaseModel):
    archive_after_days: int = Field(ge=30, le=3650)


class ModuleIn(BaseModel):
    enabled: bool


class LegalHoldIn(BaseModel):
    legal_hold: bool


def _staff(db, staff_id: str) -> StaffUser:
    row = db.get(StaffUser, staff_id)
    if row is None:
        raise HTTPException(404, "Staff account not found")
    return row


@router.put("/staff/{staff_id}")
def staff_update(staff_id: str, payload: StaffUpdateIn, db: DB, admin: Admin):
    row = _staff(db, staff_id)
    if row.id == admin.id:
        raise HTTPException(400, "Another administrator must change your own account")
    needs_unit = payload.role in ("officer", "supervisor")
    if needs_unit and (not payload.unit_id or db.get(StaffUnit, payload.unit_id) is None):
        raise HTTPException(400, "Officer and supervisor require a configured unit")
    row.active = payload.active
    row.role = payload.role
    row.unit_id = payload.unit_id if needs_unit else None
    end_sessions(db, row)
    append_audit(db, "staff.updated", row.id, admin.id)
    db.commit()
    return {"id": row.id, "role": row.role, "unit_id": row.unit_id, "active": row.active}


@router.post("/staff/{staff_id}/reset")
def staff_reset(staff_id: str, payload: StaffResetIn, db: DB, admin: Admin):
    """Set a new password and authenticator secret when a staff member has lost access."""
    row = _staff(db, staff_id)
    if row.id == admin.id:
        raise HTTPException(400, "Use the change-password option for your own account")
    secret = totp_secret()
    row.password_hash = hash_secret(payload.password)
    row.totp_secret_encrypted = encrypt_identity(secret)
    end_sessions(db, row)
    append_audit(db, "staff.credentials_reset", row.id, admin.id)
    db.commit()
    return {"id": row.id, "totp_setup_secret_once": secret}


@router.get("/categories")
def categories(db: DB, admin: Admin):
    rows = db.scalars(select(AbuseCategory).order_by(AbuseCategory.slug)).all()
    return {
        "items": [
            {
                "id": row.id,
                "slug": row.slug,
                "name_en": row.name_en,
                "name_bn": row.name_bn,
                "active": row.active,
            }
            for row in rows
        ]
    }


@router.get("/severity-rules")
def severity_rules(db: DB, admin: Admin):
    rows = db.scalars(select(SeverityRule).order_by(SeverityRule.signal)).all()
    return {
        "items": [
            {
                "signal": row.signal,
                "severity": row.severity,
                "active": row.active,
                "version": row.version,
                "locked": row.signal in CRITICAL,
            }
            for row in rows
        ]
    }


@router.get("/legal-rules")
def legal_rules(db: DB, admin: Admin):
    rows = db.execute(
        select(LegalRule, AbuseCategory.slug)
        .join(AbuseCategory, AbuseCategory.id == LegalRule.category_id)
        .order_by(AbuseCategory.slug, LegalRule.version.desc())
    ).all()
    return {
        "items": [
            {
                "id": row.id,
                "category_id": row.category_id,
                "category_slug": slug,
                "title_en": row.title_en,
                "title_bn": row.title_bn,
                "source_url": row.source_url,
                "effective_from": row.effective_from,
                "review_date": row.review_date,
                "legal_reviewer_signoff": row.legal_reviewer_signoff,
                "version": row.version,
                "active": row.active,
            }
            for row, slug in rows
        ]
    }


@router.put("/legal-rules/{rule_id}")
def legal_rule_active(rule_id: str, payload: ActiveIn, db: DB, admin: Admin):
    """Retire or restore a rule. Its text never changes; a correction is a new version."""
    row = db.get(LegalRule, rule_id)
    if row is None:
        raise HTTPException(404, "Legal rule not found")
    row.active = payload.active
    append_audit(db, "legal_rule.updated", row.id, admin.id)
    db.commit()
    return {"id": row.id, "active": row.active}


@router.get("/support")
def support_entries(db: DB, admin: Admin, limit: Limit = 50, offset: Offset = 0):
    """Every contact, including inactive ones the public directory hides."""
    rows = db.scalars(
        select(SupportEntry).order_by(SupportEntry.code).limit(limit).offset(offset)
    ).all()
    return {
        "items": [
            {
                "code": row.code,
                "name_en": row.name_en,
                "name_bn": row.name_bn,
                "phone": row.phone,
                "url": row.url,
                "source_url": row.source_url,
                "last_verified_at": row.last_verified_at,
                "kind": row.kind,
                "district": row.district,
                "active": row.active,
            }
            for row in rows
        ]
    }


@router.get("/cases/ready-to-route")
def ready_to_route(db: DB, admin: Admin, limit: Limit = 50, offset: Offset = 0):
    """Cases whose reporter has verified a phone and approved the latest draft."""
    rows = db.scalars(
        select(Case)
        .where(
            Case.status == "Draft ready",
            Case.privacy_level >= 2,
            select(ComplaintDraft.id)
            .where(ComplaintDraft.case_id == Case.id, ComplaintDraft.approved_at.is_not(None))
            .exists(),
        )
        .order_by(Case.created_at)
        .limit(limit)
        .offset(offset)
    ).all()
    return {
        "items": [
            {
                "id": row.id,
                "complaint_id": row.complaint_id,
                "title": row.title,
                "severity": row.severity,
                "district": row.district,
            }
            for row in rows
        ]
    }


@router.put("/cases/{case_id}/legal-hold")
def legal_hold(case_id: str, payload: LegalHoldIn, db: DB, admin: Admin):
    row = db.get(Case, case_id)
    if row is None:
        raise HTTPException(404, "Case not found")
    row.legal_hold = payload.legal_hold
    append_audit(db, f"case.legal_hold_{'set' if payload.legal_hold else 'released'}", row.id, admin.id)
    db.commit()
    return {"id": row.id, "legal_hold": row.legal_hold}


@router.get("/unit-response-targets")
def unit_targets(db: DB, admin: Admin):
    rows = {row.severity: row.minutes for row in db.scalars(select(UnitResponseTarget))}
    return {"items": [{"severity": name, "minutes": rows.get(name)} for name in SEVERITIES]}


@router.put("/unit-response-targets/{severity}")
def unit_target_update(severity: str, payload: TargetIn, db: DB, admin: Admin):
    if severity not in SEVERITIES:
        raise HTTPException(404, "Unknown severity")
    row = db.get(UnitResponseTarget, severity)
    if row is None:
        row = UnitResponseTarget(severity=severity)
        db.add(row)
    row.minutes = payload.minutes
    row.updated_by_staff_id = admin.id
    row.updated_at = utcnow()
    append_audit(db, "unit_response_target.updated", severity, admin.id)
    db.commit()
    return {"severity": severity, "minutes": row.minutes}


@router.post("/unit-escalations/run")
def unit_escalations_run(db: DB, admin: Admin):
    return run_unit_escalations(db, admin)


@router.get("/unit-escalations")
def unit_escalations(db: DB, admin: Admin, limit: Limit = 50, offset: Offset = 0):
    """Open escalations. Level 2 is for the district head, who has no account of their own."""
    rows = db.execute(
        select(UnitEscalation, Case)
        .join(Case, Case.id == UnitEscalation.case_id)
        .where(
            Case.status == "Sent to unit",
            UnitEscalation.clock_started_at == Case.unit_clock_started_at,
        )
        .order_by(UnitEscalation.level.desc(), UnitEscalation.escalated_at)
        .limit(limit)
        .offset(offset)
    ).all()
    return {
        "items": [
            {
                "id": row.id,
                "complaint_id": case.complaint_id,
                "severity": case.severity,
                "level": row.level,
                "escalated_at": row.escalated_at,
            }
            for row, case in rows
        ]
    }


@router.get("/retention")
def retention(db: DB, admin: Admin):
    return {"archive_after_days": archive_after_days(db)}


@router.put("/retention")
def retention_update(payload: RetentionIn, db: DB, admin: Admin):
    row = db.get(RetentionPolicy, 1)
    if row is None:
        row = RetentionPolicy(id=1)
        db.add(row)
    row.archive_after_days = payload.archive_after_days
    row.updated_by_staff_id = admin.id
    row.updated_at = utcnow()
    append_audit(db, "retention.updated", "retention", admin.id)
    db.commit()
    return {"archive_after_days": row.archive_after_days}


@router.post("/retention/run")
def retention_run(db: DB, admin: Admin):
    return run_retention(db, admin)


@router.get("/audit/verify")
def audit_verify(db: DB, admin: Admin):
    """Recompute the whole hash chain, so any edited or removed entry shows up."""
    return {"intact": verify_chain(db)}


@router.get("/statistics")
def statistics(db: DB, admin: Admin):
    return administrator_statistics(db)


@router.get("/modules")
def module_list(db: DB, admin: Admin):
    """Optional modules, and which outside services this server has been given."""
    config = settings()
    return {
        "items": [{"key": key, "enabled": value} for key, value in modules.states(db).items()],
        "services": {
            "sms": sms_configured(),
            "email": email_configured(),
            "trusted_timestamp": bool(config.timestamp_url),
            "malware_scan": bool(config.clamav_host),
            "media_models": bool(config.ml_service_url),
            "facebook": pages.configured(),
        },
    }


@router.put("/modules/{key}")
def module_switch(key: str, payload: ModuleIn, db: DB, admin: Admin):
    try:
        modules.switch(db, key, payload.enabled, admin)
    except ValueError as exc:
        raise HTTPException(404, str(exc))
    return {"key": key, "enabled": payload.enabled}

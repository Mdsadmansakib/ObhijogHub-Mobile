"""Help and information that needs no sign-in, and stores nothing."""

from fastapi import APIRouter, HTTPException
from pydantic import BaseModel, Field
from sqlalchemy import func, select

from app.api.deps import DB
from app.models import AbuseCategory, Case
from app.services import guidance, modules, rule_based
from app.services.statistics import cases_by_type

router = APIRouter(tags=["public help"])
MINIMUM_PUBLIC_COUNT = 5


class TextIn(BaseModel):
    text: str = Field(min_length=3, max_length=5000)


@router.get("/modules")
def module_states(db: DB):
    """Which optional modules the app should show."""
    return modules.states(db)


@router.get("/support/privacy-levels")
def privacy_levels():
    return {"items": guidance.PRIVACY_LEVELS}


@router.get("/support/guides")
def guides():
    return {"items": guidance.PLATFORM_GUIDES}


@router.get("/support/account-recovery")
def account_recovery():
    return guidance.ACCOUNT_RECOVERY


@router.get("/support/categories")
def categories(db: DB):
    query = select(AbuseCategory).where(AbuseCategory.active.is_(True))
    if not modules.enabled(db, "anti_corruption"):
        query = query.where(AbuseCategory.slug.not_in(modules.ANTI_CORRUPTION_TYPES))
    rows = db.scalars(query.order_by(AbuseCategory.name_en)).all()
    return {
        "items": [{"slug": row.slug, "name_en": row.name_en, "name_bn": row.name_bn} for row in rows]
    }


@router.get("/support/rights")
def rights(db: DB):
    return {
        "common": guidance.COMMON_RIGHTS,
        "items": [
            {**item, "tip": guidance.RIGHTS_TIPS.get(item["slug"])}
            for item in categories(db)["items"]
        ],
        "disclaimer": guidance.DISCLAIMER,
    }


@router.post("/analysis/text")
def analyse_text(payload: TextIn):
    """Suggest what kind of abuse a pasted message may contain. The text is not stored or logged."""
    result = rule_based.analyze(payload.text, "unsaved")
    signals = set(result.signals)
    return {
        "suggestions": [
            {"label": item.label, "confidence": item.confidence} for item in result.suggestions
        ],
        "personal_data": sorted(
            signal.removeprefix("contains_") for signal in signals if signal.startswith("contains_")
        ),
        "possible_self_harm": "possible_self_harm" in signals,
        "self_harm_support": (
            guidance.SELF_HARM_SUPPORT if "possible_self_harm" in signals else None
        ),
        "provider": rule_based.MODEL,
        "model_version": rule_based.VERSION,
        "needs_confirmation": True,
    }


@router.get("/public/statistics")
def public_statistics(db: DB):
    """Anonymous totals. Groups with fewer than five cases are left out so nobody stands out."""
    if not modules.enabled(db, "public_dashboard"):
        raise HTTPException(403, "The public dashboard is switched off")

    def visible(counts: dict) -> dict:
        return {key: value for key, value in counts.items() if key and value >= MINIMUM_PUBLIC_COUNT}

    by_district = dict(
        db.execute(select(Case.district, func.count()).group_by(Case.district)).all()
    )
    total = db.scalar(select(func.count(Case.id))) or 0
    return {
        "total": total if total >= MINIMUM_PUBLIC_COUNT else None,
        "by_type": visible(cases_by_type(db)),
        "by_district": visible(by_district),
        "minimum_group_size": MINIMUM_PUBLIC_COUNT,
    }

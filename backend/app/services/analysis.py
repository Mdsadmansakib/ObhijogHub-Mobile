"""Suggestions for reviewers, and the connection to the optional image and voice model service.

Every stored prediction is a versioned suggestion awaiting a human decision; nothing here changes
a case's status, severity or category.
"""

from typing import Any

import httpx
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.config import settings
from app.models import AbusePrediction, Case, StaffUser
from app.services import rule_based
from app.services.audit import append_audit

HEALTH_TIMEOUT_SECONDS = 2.0
MAX_TEXT_CHARS = 5000
REVIEW_STATES = ("confirmed", "dismissed")


class MLUnavailable(RuntimeError):
    """The ML service is unconfigured, or unreachable."""


def _headers() -> dict[str, str]:
    config = settings()
    if config.app_env != "development" and not config.ml_internal_token:
        raise MLUnavailable("ML service token is required outside development")
    return {"X-Internal-Token": config.ml_internal_token} if config.ml_internal_token else {}


def analyze_case(db: Session, case: Case, reviewer: StaffUser) -> list[AbusePrediction]:
    output = rule_based.analyze(case.description[:MAX_TEXT_CHARS], f"case:{case.id}")
    predictions = []
    for item in output.suggestions:
        row = AbusePrediction(
            case_id=case.id,
            review_state="pending",
            **item.model_dump(
                include={
                    "label",
                    "confidence",
                    "provider",
                    "model_version",
                    "analyzed_at",
                    "evidence_reference",
                }
            ),
        )
        db.add(row)
        predictions.append(row)
    append_audit(db, "case.analysis_requested", case.id, reviewer.id)
    db.commit()
    return predictions


def ml_status() -> dict[str, Any]:
    """The built-in text model, and whether the optional image and voice service answers."""
    config = settings()
    status: dict[str, Any] = {
        "configured": bool(config.ml_service_url),
        "available": True,
        "provider": rule_based.MODEL,
        "model_version": rule_based.VERSION,
        "media_available": False,
        "media_models": [],
        "decisional": False,
        "note": "Suggestions only; a human reviewer makes every decision.",
    }
    if not config.ml_service_url:
        return status
    try:
        response = httpx.get(
            config.ml_service_url.rstrip("/") + "/v1/forensics/status",
            headers=_headers(),
            timeout=HEALTH_TIMEOUT_SECONDS,
        )
        response.raise_for_status()
        models = response.json()["models"]
        status["media_models"] = sorted(
            str(name)[:40] for name, item in models.items() if item["configured"]
        )
        status["media_available"] = True
    except (httpx.HTTPError, ValueError, KeyError, TypeError, AttributeError, MLUnavailable):
        pass
    return status


def review_prediction(
    db: Session, case: Case, prediction_id: str, reviewer: StaffUser, state: str
) -> AbusePrediction:
    """Record a reviewer's judgement of one suggestion. It never changes the case itself."""
    if state not in REVIEW_STATES:
        raise ValueError("Review state must be confirmed or dismissed")
    row = db.scalar(
        select(AbusePrediction).where(
            AbusePrediction.id == prediction_id, AbusePrediction.case_id == case.id
        )
    )
    if row is None:
        raise LookupError("Prediction not found")
    if row.review_state == state and row.reviewer_id == reviewer.id:
        return row  # Repeating the same judgement is a no-op.
    row.review_state = state
    row.reviewer_id = reviewer.id
    append_audit(db, f"prediction.{state}", row.id, reviewer.id)
    db.commit()
    return row

"""Optional modules that an administrator can switch on and off."""

from sqlalchemy.orm import Session

from app.core.security import utcnow
from app.models import FeatureModule, StaffUser
from app.services.audit import append_audit

# On unless an administrator decides otherwise; the last two need a partner or a Meta app first.
DEFAULTS = {
    "vault": True,
    "verified_camera": True,
    "guardian": True,
    "think_again": True,
    "public_dashboard": True,
    "anti_corruption": False,
    "connect_page": False,
}
ANTI_CORRUPTION_TYPES = ("bribery", "official_extortion")


def states(db: Session) -> dict[str, bool]:
    saved = {row.key: row.enabled for row in db.query(FeatureModule)}
    return {key: saved.get(key, default) for key, default in DEFAULTS.items()}


def enabled(db: Session, key: str) -> bool:
    row = db.get(FeatureModule, key)
    return row.enabled if row else DEFAULTS[key]


def switch(db: Session, key: str, value: bool, admin: StaffUser) -> None:
    if key not in DEFAULTS:
        raise ValueError("Unknown module")
    row = db.get(FeatureModule, key)
    if row is None:
        row = FeatureModule(key=key, enabled=value)
        db.add(row)
    row.enabled = value
    row.updated_by_staff_id = admin.id
    row.updated_at = utcnow()
    append_audit(db, f"module.{'enabled' if value else 'disabled'}", key, admin.id)
    db.commit()

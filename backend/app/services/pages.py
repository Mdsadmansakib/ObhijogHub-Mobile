"""'Connect your Page': check comments on a Facebook Page its owner connected, through Meta's API.

Needs a Meta app that passed review for the permissions below. Comment writers are never stored.
"""

import base64
import hashlib
import hmac
import logging
import time
from datetime import UTC, datetime, timedelta
from urllib.parse import quote, urlencode

import httpx
from sqlalchemy import delete, func, select
from sqlalchemy.orm import Session

from app.core.config import settings
from app.core.security import _key, decrypt_identity, encrypt_identity, utcnow
from app.models import CitizenUser, PageComment, PageConnection
from app.services import modules, rule_based
from app.services.audit import append_audit
from app.services.review_response import aware

logger = logging.getLogger(__name__)
SCOPES = "pages_show_list,pages_read_engagement,pages_read_user_content,pages_manage_engagement"
TIMEOUT_SECONDS = 20
STATE_MINUTES = 15
CONFIDENT = 0.55
# This many abusive comments within an hour is a pile-on.
PILE_ON = 10
IGNORED = {"doxxing"}  # Shops and offices post phone numbers and addresses all the time.


class PagesUnavailable(RuntimeError):
    """The Meta app is not configured, or Facebook refused or did not answer."""


def configured() -> bool:
    config = settings()
    return bool(config.facebook_app_id and config.facebook_app_secret and config.public_api_url)


def _redirect_uri() -> str:
    return settings().public_api_url.rstrip("/") + "/api/v1/pages/callback"


def _sign(value: str) -> str:
    digest = hmac.new(_key("phone_hmac_key_base64"), f"page:{value}".encode(), hashlib.sha256)
    return base64.urlsafe_b64encode(digest.digest()).decode().rstrip("=")


def login_url(citizen: CitizenUser) -> str:
    if not configured():
        raise PagesUnavailable("The Facebook connection is not configured")
    value = f"{citizen.id}.{int(time.time()) + STATE_MINUTES * 60}"
    query = {
        "client_id": settings().facebook_app_id,
        "redirect_uri": _redirect_uri(),
        "state": f"{value}.{_sign(value)}",
        "scope": SCOPES,
        "response_type": "code",
    }
    return (
        f"https://www.facebook.com/{settings().facebook_graph_version}/dialog/oauth?"
        + urlencode(query)
    )


def citizen_from_state(db: Session, state: str) -> CitizenUser | None:
    value, _, signature = state.rpartition(".")
    owner, _, expires = value.partition(".")
    if not hmac.compare_digest(signature.encode(), _sign(value).encode()):
        return None
    if not expires.isdigit() or int(expires) < time.time():
        return None
    user = db.get(CitizenUser, owner)
    return user if user and user.active else None


def _call(method: str, path: str, token: str | None = None, **params) -> dict:
    config = settings()
    headers = {}
    if token:
        headers["Authorization"] = f"Bearer {token}"
        params["appsecret_proof"] = hmac.new(
            config.facebook_app_secret.encode(), token.encode(), hashlib.sha256
        ).hexdigest()
    url = f"https://graph.facebook.com/{config.facebook_graph_version}/{path}"
    sent = {"data": params} if method == "POST" else {"params": params}
    try:
        response = httpx.request(method, url, headers=headers, timeout=TIMEOUT_SECONDS, **sent)
        body = response.json()
    except (httpx.HTTPError, ValueError) as exc:
        raise PagesUnavailable("Facebook did not answer") from exc
    if response.is_error or not isinstance(body, dict) or "error" in body:
        raise PagesUnavailable("Facebook refused the request. Connect the Page again.")
    return body


def connect(db: Session, citizen: CitizenUser, code: str) -> int:
    """Save every Page the owner ticked in Facebook's own window."""
    app = {
        "client_id": settings().facebook_app_id,
        "client_secret": settings().facebook_app_secret,
    }
    # POST keeps the app secret and code out of addresses and logs.
    short = _call("POST", "oauth/access_token", redirect_uri=_redirect_uri(), code=code, **app)
    long = _call(
        "POST",
        "oauth/access_token",
        grant_type="fb_exchange_token",
        fb_exchange_token=short["access_token"],
        **app,
    )
    pages = _call(
        "GET", "me/accounts", long["access_token"], fields="id,name,access_token", limit=50
    )
    for page in pages.get("data", []):
        row = db.scalar(
            select(PageConnection).where(
                PageConnection.citizen_id == citizen.id, PageConnection.page_id == page["id"]
            )
        )
        if row is None:
            row = PageConnection(citizen_id=citizen.id, page_id=page["id"])
            db.add(row)
        row.page_name = page["name"][:200]
        row.token_encrypted = encrypt_identity(page["access_token"])
        row.last_error = None
    append_audit(db, "page.connected", citizen.id, citizen.id)
    db.commit()
    return len(pages.get("data", []))


def disconnect(db: Session, row: PageConnection) -> None:
    db.execute(delete(PageComment).where(PageComment.connection_id == row.id))
    append_audit(db, "page.disconnected", row.id, row.citizen_id)
    db.delete(row)
    db.commit()


def _abuse(text: str) -> tuple[str, float] | None:
    found = [
        (item.confidence, item.label)
        for item in rule_based.analyze(text[:5000], "page-comment").suggestions
        if item.label not in IGNORED and item.confidence >= CONFIDENT
    ]
    if not found:
        return None
    confidence, label = max(found)
    return label, confidence


def set_hidden(db: Session, connection: PageConnection, comment: PageComment, hidden: bool) -> None:
    _call(
        "POST",
        quote(comment.external_id, safe=""),
        decrypt_identity(connection.token_encrypted),
        is_hidden="true" if hidden else "false",
    )
    comment.hidden = hidden
    db.commit()


def scan(db: Session, connection: PageConnection) -> int:
    """Check the newest comments on the newest posts. Returns how many new ones look abusive."""
    token = decrypt_identity(connection.token_encrypted)
    feed = _call(
        "GET",
        f"{quote(connection.page_id, safe='')}/feed",
        token,
        fields=(
            "comments.order(reverse_chronological).filter(stream).limit(100)"
            "{id,message,created_time,is_hidden}"
        ),
        limit=10,
    )
    comments = [
        item
        for post in feed.get("data", [])
        for item in post.get("comments", {}).get("data", [])
        if item.get("message")
    ]
    known = set(
        db.scalars(
            select(PageComment.external_id).where(
                PageComment.connection_id == connection.id,
                PageComment.external_id.in_([item["id"] for item in comments]),
            )
        )
    )
    new = []
    for item in comments:
        if item["id"] in known or not (abuse := _abuse(item["message"])):
            continue
        known.add(item["id"])
        row = PageComment(
            connection_id=connection.id,
            external_id=item["id"],
            text_encrypted=encrypt_identity(item["message"][:5000]),
            label=abuse[0],
            confidence=abuse[1],
            hidden=bool(item.get("is_hidden")),
            commented_at=datetime.strptime(item["created_time"], "%Y-%m-%dT%H:%M:%S%z").astimezone(
                UTC
            ),
        )
        db.add(row)
        new.append(row)
    connection.last_scan_at = utcnow()
    connection.last_error = None
    db.flush()
    recent = db.scalar(
        select(func.count())
        .select_from(PageComment)
        .where(
            PageComment.connection_id == connection.id,
            PageComment.commented_at > utcnow() - timedelta(hours=1),
        )
    )
    if recent >= PILE_ON:
        connection.pile_on_at = utcnow()
    db.commit()
    if connection.auto_hide:
        for row in new:
            if not row.hidden:
                set_hidden(db, connection, row, True)
    return len(new)


def scan_pages(db: Session) -> dict:
    if not configured() or not modules.enabled(db, "connect_page"):
        return {"scanned": 0}
    scanned = 0
    for connection in db.scalars(select(PageConnection)).all():
        try:
            scan(db, connection)
            scanned += 1
        except (PagesUnavailable, KeyError, TypeError, ValueError) as exc:
            db.rollback()
            logger.warning("A connected Page could not be checked: %s", type(exc).__name__)
            connection.last_error = (
                str(exc) if isinstance(exc, PagesUnavailable) else "Facebook sent an unknown answer"
            )
            db.commit()
    return {"scanned": scanned}


def view(row: PageConnection) -> dict:
    return {
        "id": row.id,
        "name": row.page_name,
        "auto_hide": row.auto_hide,
        "last_scan_at": row.last_scan_at,
        "last_error": row.last_error,
        "pile_on": bool(row.pile_on_at and aware(row.pile_on_at) > utcnow() - timedelta(hours=24)),
    }

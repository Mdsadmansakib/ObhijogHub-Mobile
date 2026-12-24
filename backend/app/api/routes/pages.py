"""Optional "Connect your Page" module, for signed-in people who manage a Facebook Page."""

from typing import Annotated

from fastapi import APIRouter, Depends, HTTPException, Query
from fastapi.responses import HTMLResponse
from pydantic import BaseModel
from sqlalchemy import select

from app.api.deps import DB, require_citizen
from app.core.security import decrypt_identity
from app.models import CitizenUser, PageComment, PageConnection
from app.services import modules, pages

router = APIRouter(prefix="/pages", tags=["connect your page"])
Citizen = Annotated[CitizenUser, Depends(require_citizen)]


def module_on(db: DB) -> None:
    if not modules.enabled(db, "connect_page"):
        raise HTTPException(403, "Connect your Page is switched off")


class AutoHideIn(BaseModel):
    auto_hide: bool


class HiddenIn(BaseModel):
    hidden: bool


def _own(db, user: CitizenUser, page_id: str) -> PageConnection:
    row = db.get(PageConnection, page_id)
    if row is None or row.citizen_id != user.id:
        raise HTTPException(404, "Page not found")
    return row


@router.get("")
def connected(db: DB, user: Citizen):
    rows = db.scalars(
        select(PageConnection)
        .where(PageConnection.citizen_id == user.id)
        .order_by(PageConnection.page_name)
    )
    return {
        "available": pages.configured() and modules.enabled(db, "connect_page"),
        "items": [pages.view(row) for row in rows],
    }


@router.post("/connect", dependencies=[Depends(module_on)])
def connect(user: Citizen):
    """The address of Facebook's own sign-in window. The password never reaches this server."""
    try:
        return {"url": pages.login_url(user)}
    except pages.PagesUnavailable as exc:
        raise HTTPException(503, str(exc))


@router.get("/callback", response_class=HTMLResponse, dependencies=[Depends(module_on)])
def callback(db: DB, state: Annotated[str, Query(max_length=300)] = "", code: str = ""):
    """Facebook sends the person's browser here. The signed state proves who started it."""
    user = pages.citizen_from_state(db, state)
    if user is None or not code:
        return _page("সংযোগ করা যায়নি।", "The Page was not connected.", 400)
    try:
        pages.connect(db, user, code)
    except (pages.PagesUnavailable, KeyError, TypeError):
        db.rollback()
        return _page("ফেসবুক সাড়া দেয়নি। আবার চেষ্টা করুন।", "Facebook did not answer. Try again.", 502)
    return _page("সংযোগ হয়েছে। অ্যাপে ফিরে যান।", "Connected. Go back to the app.", 200)


def _page(bn: str, en: str, status: int) -> HTMLResponse:
    return HTMLResponse(
        '<!doctype html><html lang="bn"><meta charset="utf-8">'
        '<meta name="viewport" content="width=device-width"><title>ObhijogHub</title>'
        f'<body style="font:18px sans-serif;margin:48px 24px"><p>{bn}</p><p lang="en">{en}</p>',
        status_code=status,
        headers={"Cache-Control": "no-store", "Referrer-Policy": "no-referrer"},
    )


@router.post("/{page_id}/settings")
def page_settings(page_id: str, payload: AutoHideIn, db: DB, user: Citizen):
    row = _own(db, user, page_id)
    row.auto_hide = payload.auto_hide
    db.commit()
    return pages.view(row)


@router.post("/{page_id}/scan", dependencies=[Depends(module_on)])
def scan(page_id: str, db: DB, user: Citizen):
    row = _own(db, user, page_id)
    try:
        found = pages.scan(db, row)
    except pages.PagesUnavailable as exc:
        db.rollback()
        raise HTTPException(502, str(exc))
    return {"found": found, **pages.view(row)}


@router.post("/{page_id}/disconnect", status_code=204)
def disconnect(page_id: str, db: DB, user: Citizen):
    pages.disconnect(db, _own(db, user, page_id))


@router.get("/{page_id}/comments")
def comments(
    page_id: str,
    db: DB,
    user: Citizen,
    limit: Annotated[int, Query(ge=1, le=50)] = 30,
    offset: Annotated[int, Query(ge=0)] = 0,
):
    row = _own(db, user, page_id)
    rows = db.scalars(
        select(PageComment)
        .where(PageComment.connection_id == row.id)
        .order_by(PageComment.commented_at.desc())
        .limit(limit)
        .offset(offset)
    )
    return {
        "items": [
            {
                "id": item.id,
                "text": decrypt_identity(item.text_encrypted),
                "label": item.label,
                "confidence": item.confidence,
                "hidden": item.hidden,
                "at": item.commented_at,
            }
            for item in rows
        ]
    }


@router.post("/{page_id}/comments/{comment_id}")
def hide(page_id: str, comment_id: str, payload: HiddenIn, db: DB, user: Citizen):
    row = _own(db, user, page_id)
    comment = db.get(PageComment, comment_id)
    if comment is None or comment.connection_id != row.id:
        raise HTTPException(404, "Comment not found")
    try:
        pages.set_hidden(db, row, comment, payload.hidden)
    except pages.PagesUnavailable as exc:
        raise HTTPException(502, str(exc))
    return {"hidden": comment.hidden}

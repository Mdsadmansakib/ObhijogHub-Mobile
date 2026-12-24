"""Image and voice model checks. Internal only: the mobile API is the single caller."""

import hmac
from collections.abc import Callable
from typing import Any, Literal

from fastapi import FastAPI, Header, HTTPException, Request
from fastapi.concurrency import run_in_threadpool

from app import media
from app.config import settings

MAX_MEDIA_BYTES = 30 * 1024 * 1024
app = FastAPI(title="ObhijogHub media models", version="1.0.0")


@app.get("/health")
async def health():
    return {"status": "ok", "schema_version": media.MEDIA_SCHEMA_VERSION, "decisional": False}


def require_internal(token: str | None) -> None:
    required = settings().ml_internal_token
    if settings().app_env != "development" and not required:
        raise HTTPException(503, "Internal token is not configured")
    if required and not hmac.compare_digest((token or "").encode(), required.encode()):
        raise HTTPException(401, "Internal authentication required")


async def _check(request: Request, analyse: Callable[[bytes], dict[str, Any]]) -> dict[str, Any]:
    """Run one check. Bytes stay in memory and are never stored."""
    declared = request.headers.get("content-length", "")
    if declared.isdigit() and int(declared) > MAX_MEDIA_BYTES:
        raise HTTPException(413, "File is too large")
    content = await request.body()
    if not content:
        raise HTTPException(400, "Empty body")
    if len(content) > MAX_MEDIA_BYTES:
        raise HTTPException(413, "File is too large")
    try:
        return await run_in_threadpool(analyse, content)
    except media.UnreadableMedia as exc:
        raise HTTPException(422, str(exc))


@app.get("/v1/forensics/status")
async def forensics_status(x_internal_token: str | None = Header(default=None)):
    require_internal(x_internal_token)
    return {
        "schema_version": media.MEDIA_SCHEMA_VERSION,
        "decisional": False,
        "models": media.status(),
    }


@app.post("/v1/forensics/{kind}")
async def forensics(
    kind: Literal["image", "audio"],
    request: Request,
    x_internal_token: str | None = Header(default=None),
):
    require_internal(x_internal_token)
    analyse = media.analyse_image if kind == "image" else media.analyse_audio
    return {
        "schema_version": media.MEDIA_SCHEMA_VERSION,
        "decisional": False,
        "checks": await _check(request, analyse),
    }


@app.post("/v1/nudity")
async def nudity(request: Request, x_internal_token: str | None = Header(default=None)):
    require_internal(x_internal_token)
    return await _check(request, media.analyse_nudity)

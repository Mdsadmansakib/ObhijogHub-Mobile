"""Serves the screenshot tool that the mobile app opens in a web view.

Everything runs on the phone. These files are read-only, and the policy below stops the page
from sending anything except requests for its own files.
"""

import mimetypes
from pathlib import Path

from fastapi.staticfiles import StaticFiles

from app.core.config import settings

CAPTURE_DIR = Path(__file__).parent / "static" / "capture"

# Windows can map .js to text/plain, which browsers refuse to run as a module.
mimetypes.add_type("text/javascript", ".js")


def _policy() -> str:
    parents = " ".join(settings().allowed_frontend_origins()) or "'none'"
    return "; ".join(
        (
            "default-src 'none'",
            "script-src 'self' 'wasm-unsafe-eval'",
            "worker-src 'self'",
            "connect-src 'self'",
            "style-src 'self'",
            "img-src 'self' data: blob:",
            "base-uri 'none'",
            "form-action 'none'",
            f"frame-ancestors {parents}",
        )
    )


class CaptureFiles(StaticFiles):
    async def get_response(self, path, scope):
        response = await super().get_response(path, scope)
        response.headers.update(
            {
                "Content-Security-Policy": _policy(),
                "X-Content-Type-Options": "nosniff",
                "Referrer-Policy": "no-referrer",
                # Reuse the downloaded copy, but ask first so an update is never missed.
                "Cache-Control": "no-cache",
            }
        )
        return response


def capture_files() -> CaptureFiles:
    return CaptureFiles(directory=CAPTURE_DIR, html=True)

import hashlib
from pathlib import Path

import pytest
from fastapi.testclient import TestClient

from app.capture_page import CAPTURE_DIR
from app.main import app

client = TestClient(app)


@pytest.mark.parametrize(
    ("path", "content_type"),
    [
        ("", "text/html"),
        ("studio.js", "text/javascript"),
        ("studio.css", "text/css"),
        ("face-worker.js", "text/javascript"),
        ("lexicon.json", "application/json"),
        ("tesseract/core/tesseract-core-simd-lstm.wasm.js", "text/javascript"),
        ("tesseract/lang/ben.traineddata", ""),
    ],
)
def test_files_are_served_with_a_strict_policy(path, content_type):
    response = client.get(f"/capture/{path}")
    assert response.status_code == 200
    assert response.headers.get("content-type", "").startswith(content_type)
    assert response.headers["x-content-type-options"] == "nosniff"
    policy = response.headers["content-security-policy"]
    # The picture must have nowhere to go except back to the app.
    assert "default-src 'none'" in policy
    assert "connect-src 'self'" in policy
    assert "form-action 'none'" in policy
    assert "'unsafe-inline'" not in policy and "'unsafe-eval'" not in policy
    assert "frame-ancestors http" in policy and "*" not in policy


def test_unchanged_files_are_not_sent_again():
    first = client.get("/capture/lexicon.json")
    again = client.get("/capture/lexicon.json", headers={"If-None-Match": first.headers["etag"]})
    assert again.status_code == 304


@pytest.mark.parametrize("path", ["../main.py", "%2e%2e/main.py", "..%5cmain.py", "missing.js"])
def test_other_files_are_not_served(path):
    assert client.get(f"/capture/{path}").status_code == 404


def test_copied_files_match_their_recorded_hashes():
    lines = (CAPTURE_DIR / "SHA256SUMS").read_text(encoding="utf-8").splitlines()
    assert len(lines) >= 20
    for line in lines:
        expected, name = line.split("  ", 1)
        assert hashlib.sha256((CAPTURE_DIR / Path(name)).read_bytes()).hexdigest() == expected, name


def test_page_uses_no_inline_code_and_no_html_injection():
    page = (CAPTURE_DIR / "index.html").read_text(encoding="utf-8")
    assert "<script>" not in page and "style=" not in page
    studio = (CAPTURE_DIR / "studio.js").read_text(encoding="utf-8")
    assert "innerHTML" not in studio and "insertAdjacentHTML" not in studio

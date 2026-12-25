from logging import LogRecord

import httpx
import pytest
from fastapi.testclient import TestClient

from app.core.config import settings
from app.main import _VisitorCheckAccessLogFilter
from app.services import visitor_security


@pytest.fixture(autouse=True)
def clear_ephemeral_state():
    visitor_security.reset_visitor_security_state()
    yield
    visitor_security.reset_visitor_security_state()


class FakeResponse:
    def __init__(self, status_code=200, body=None):
        self.status_code = status_code
        self._body = body

    def json(self):
        return self._body


def internetdb_body(ip="8.8.8.8", **updates):
    body = {
        "ip": ip,
        "ports": [],
        "cpes": [],
        "hostnames": [],
        "tags": [],
        "vulns": [],
    }
    body.update(updates)
    return body


def visitor_client(client, ip="8.8.8.8"):
    return TestClient(client.app, client=(ip, 12345))


def test_no_known_matches_is_green_not_a_claim_of_safety(http_client, monkeypatch):
    base_client, _ = http_client
    client = visitor_client(base_client)
    monkeypatch.setattr(
        "app.services.visitor_security.httpx.get",
        lambda *args, **kwargs: FakeResponse(body=internetdb_body()),
    )

    response = client.get("/api/v1/security/visitor-check")

    assert response.status_code == 200
    assert response.json()["status"] == "green"
    assert response.json()["ip"] == "8.8.8.8"
    assert response.headers["cache-control"] == "no-store"


def test_ports_without_cves_are_yellow_and_cache_the_provider_response(http_client, monkeypatch):
    base_client, _ = http_client
    client = visitor_client(base_client)
    calls = []

    def provider(url, **kwargs):
        calls.append(url)
        return FakeResponse(body=internetdb_body(ports=[22, 443], cpes=["cpe:/a:example:sshd"]))

    monkeypatch.setattr("app.services.visitor_security.httpx.get", provider)
    first = client.get("/api/v1/security/visitor-check").json()
    second = client.get("/api/v1/security/visitor-check").json()
    assert first["status"] == "yellow"
    assert first["ports"] == [22, 443]
    assert first["services"] == []
    assert second["checked_at"] == first["checked_at"]
    assert calls == ["https://internetdb.shodan.io/8.8.8.8"]
    assert "8.8.8.8" not in str(visitor_security._cache)


def test_cve_matches_are_red_and_invalid_cve_references_are_ignored(http_client, monkeypatch):
    base_client, _ = http_client
    request_client = visitor_client(base_client, "8.8.4.4")
    monkeypatch.setattr(
        "app.services.visitor_security.httpx.get",
        lambda *args, **kwargs: FakeResponse(body=internetdb_body(
            ip="8.8.4.4", ports=[443], vulns=["CVE-2024-12345", "not-a-cve"],
        )),
    )
    result = request_client.get("/api/v1/security/visitor-check").json()

    assert result["status"] == "red"
    assert result["vulnerabilities"] == ["CVE-2024-12345"]


@pytest.mark.parametrize(
    "response,expected_status",
    [
        (FakeResponse(status_code=503), "grey"),
        (FakeResponse(body={"ip": "8.8.8.8"}), "grey"),
    ],
)
def test_unavailable_or_insufficient_records_are_grey(http_client, monkeypatch, response, expected_status):
    base_client, _ = http_client
    request_client = visitor_client(base_client)
    monkeypatch.setattr("app.services.visitor_security.httpx.get", lambda *args, **kwargs: response)
    result = request_client.get("/api/v1/security/visitor-check").json()

    assert result["status"] == expected_status
    assert result["ports"] == []


def test_an_address_without_a_record_is_not_reported_as_a_failed_check(http_client, monkeypatch):
    base_client, _ = http_client
    monkeypatch.setattr(
        "app.services.visitor_security.httpx.get", lambda *args, **kwargs: FakeResponse(status_code=404)
    )
    result = visitor_client(base_client).get("/api/v1/security/visitor-check").json()

    assert (result["status"], result["listed"]) == ("green", False)
    assert result["ip"] == "8.8.8.8"
    assert result["ports"] == [] and result["vulnerabilities"] == []


def test_timeout_is_grey_and_forwarded_headers_cannot_choose_another_ip(http_client, monkeypatch):
    base_client, _ = http_client
    request_client = visitor_client(base_client)
    requested_urls = []

    def timeout(url, **kwargs):
        requested_urls.append(url)
        raise httpx.ReadTimeout("simulated timeout")

    monkeypatch.setattr("app.services.visitor_security.httpx.get", timeout)
    result = request_client.get(
        "/api/v1/security/visitor-check",
        headers={"X-Forwarded-For": "1.1.1.1"},
    ).json()

    assert result["status"] == "grey"
    assert result["ip"] == "8.8.8.8"
    assert requested_urls == ["https://internetdb.shodan.io/8.8.8.8"]


def test_non_public_request_peer_is_not_sent_to_shodan(http_client, monkeypatch):
    client, _ = http_client
    monkeypatch.setattr(
        "app.services.visitor_security.httpx.get",
        lambda *args, **kwargs: pytest.fail("private request peer must not reach Shodan"),
    )

    response = client.get("/api/v1/security/visitor-check")

    assert response.status_code == 200
    assert response.json()["status"] == "grey"


def test_access_log_filter_suppresses_visitor_ip_lookup_records():
    log_filter = _VisitorCheckAccessLogFilter()
    visitor_record = LogRecord(
        "uvicorn.access", 20, "", 1, "%s - %s %s %s %s",
        ("8.8.8.8", "GET", "/api/v1/security/visitor-check", "1.1", 200), None,
    )
    other_record = LogRecord(
        "uvicorn.access", 20, "", 1, "%s - %s %s %s %s",
        ("8.8.8.8", "GET", "/api/v1/health", "1.1", 200), None,
    )

    assert not log_filter.filter(visitor_record)
    assert log_filter.filter(other_record)


def test_provider_rate_limit_returns_unable_to_verify_without_calling_shodan(monkeypatch):
    monkeypatch.setattr(visitor_security, "MAX_REQUESTS_PER_MINUTE", 0)
    monkeypatch.setattr(
        "app.services.visitor_security.httpx.get",
        lambda *args, **kwargs: pytest.fail("rate-limited requests must not call Shodan"),
    )

    result = visitor_security.check_visitor_ip("8.8.8.8")

    assert result["status"] == "grey"


@pytest.mark.parametrize(
    "sent, checked",
    [("8.8.8.8", "8.8.8.8"), ("10.0.0.5", None), ("8.8.8.8, 1.1.1.1", None), (None, None)],
)
def test_a_trusted_proxy_header_gives_the_visitor_address(
    http_client, monkeypatch, sent, checked
):
    client, _ = http_client
    monkeypatch.setenv("CLIENT_IP_HEADER", "CF-Connecting-IP")
    settings.cache_clear()
    monkeypatch.setattr(
        "app.services.visitor_security.httpx.get",
        lambda *args, **kwargs: FakeResponse(200, internetdb_body(ports=[443])),
    )
    headers = {"X-Forwarded-For": "1.1.1.1", **({"CF-Connecting-IP": sent} if sent else {})}
    result = client.get("/api/v1/security/visitor-check", headers=headers).json()
    assert result["ip"] == checked
    assert result["status"] == ("yellow" if checked else "grey")

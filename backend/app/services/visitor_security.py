"""Privacy-conscious visitor IP checks through Shodan InternetDB."""

from __future__ import annotations

import hashlib
import hmac
import ipaddress
import re
import secrets
import threading
import time
from collections import OrderedDict, deque
from datetime import UTC, datetime
from threading import Event
from typing import Any, Literal
from urllib.parse import quote

import httpx

SHODAN_URL = "https://internetdb.shodan.io"
TIMEOUT_SECONDS = 4.0
CACHE_TTL_SECONDS = 15 * 60
NOT_FOUND_TTL_SECONDS = 5 * 60
FAILURE_TTL_SECONDS = 15
MAX_CACHE_ENTRIES = 1024
MAX_REQUESTS_PER_MINUTE = 60
MIN_REQUEST_INTERVAL_SECONDS = 1.0
CVE_PATTERN = re.compile(r"^CVE-\d{4}-\d{4,}$", re.IGNORECASE)

_cache_secret = secrets.token_bytes(32)
_cache_lock = threading.Lock()
_cache: OrderedDict[str, tuple[float, dict[str, Any]]] = OrderedDict()
_in_flight: dict[str, Event] = {}
_provider_requests: deque[float] = deque()

Status = Literal["green", "yellow", "red", "grey"]


def _timestamp() -> str:
    return datetime.now(UTC).isoformat()


def unavailable_result() -> dict[str, Any]:
    return {
        "status": "grey",
        "listed": None,
        "checked_at": _timestamp(),
        "ports": [],
        "services": [],
        "cpes": [],
        "tags": [],
        "hostnames": [],
        "vulnerabilities": [],
    }


def not_listed_result() -> dict[str, Any]:
    """The database answered that it has no record of this address, so nothing is exposed in it.
    This is the usual answer for home and mobile connections."""
    return {**unavailable_result(), "status": "green", "listed": False}


def public_client_ip(host: str | None) -> str | None:
    """Accept only a public IP supplied as the ASGI server's resolved peer."""
    if not host:
        return None
    try:
        address = ipaddress.ip_address(host)
    except ValueError:
        return None
    return address.compressed if address.is_global else None


def _cache_key(ip: str) -> str:
    return hmac.new(_cache_secret, ip.encode("ascii"), hashlib.sha256).hexdigest()


def _string_list(value: Any, *, max_items: int, max_length: int) -> list[str] | None:
    if not isinstance(value, list) or len(value) > max_items:
        return None
    if any(not isinstance(item, str) or len(item) > max_length for item in value):
        return None
    return list(dict.fromkeys(item.strip() for item in value if item.strip()))


def _parse_response(ip: str, body: Any) -> dict[str, Any]:
    if not isinstance(body, dict):
        return unavailable_result()

    returned_ip = body.get("ip")
    if not isinstance(returned_ip, str):
        return unavailable_result()
    try:
        if ipaddress.ip_address(returned_ip) != ipaddress.ip_address(ip):
            return unavailable_result()
    except (TypeError, ValueError):
        return unavailable_result()

    cpes = _string_list(body.get("cpes"), max_items=100, max_length=300)
    tags = _string_list(body.get("tags"), max_items=100, max_length=120)
    hostnames = _string_list(body.get("hostnames"), max_items=100, max_length=253)
    raw_vulnerabilities = _string_list(body.get("vulns"), max_items=200, max_length=40)
    raw_ports = body.get("ports")
    if any(value is None for value in (cpes, tags, hostnames, raw_vulnerabilities)):
        return unavailable_result()
    if not isinstance(raw_ports, list) or len(raw_ports) > 256:
        return unavailable_result()
    if any(isinstance(port, bool) or not isinstance(port, int) or not 1 <= port <= 65535 for port in raw_ports):
        return unavailable_result()

    ports = sorted(set(raw_ports))
    vulnerabilities = sorted({
        cve.upper() for cve in raw_vulnerabilities if CVE_PATTERN.fullmatch(cve)
    })
    has_exposure_metadata = bool(ports or cpes or tags or hostnames)
    status: Status = "red" if vulnerabilities else "yellow" if has_exposure_metadata else "green"
    return {
        "status": status,
        "listed": True,
        "checked_at": _timestamp(),
        "ports": ports,
        "services": [],
        "cpes": cpes,
        "tags": tags,
        "hostnames": hostnames,
        "vulnerabilities": vulnerabilities,
    }


def _provider_result(ip: str) -> tuple[dict[str, Any], int]:
    url = f"{SHODAN_URL}/{quote(ip, safe=':')}"
    try:
        response = httpx.get(
            url,
            timeout=httpx.Timeout(TIMEOUT_SECONDS, connect=2.0),
            follow_redirects=False,
            headers={"User-Agent": "ObhijogHub visitor security check"},
        )
    except httpx.TimeoutException:
        return unavailable_result(), FAILURE_TTL_SECONDS
    except httpx.HTTPError:
        return unavailable_result(), FAILURE_TTL_SECONDS

    if response.status_code == 404:
        return not_listed_result(), NOT_FOUND_TTL_SECONDS
    if response.status_code != 200:
        return unavailable_result(), FAILURE_TTL_SECONDS
    try:
        body = response.json()
    except ValueError:
        return unavailable_result(), FAILURE_TTL_SECONDS
    result = _parse_response(ip, body)
    ttl = CACHE_TTL_SECONDS if result["status"] != "grey" else FAILURE_TTL_SECONDS
    return result, ttl


def _reserve_provider_request(now: float) -> bool:
    with _cache_lock:
        while _provider_requests and now - _provider_requests[0] >= 60:
            _provider_requests.popleft()
        if len(_provider_requests) >= MAX_REQUESTS_PER_MINUTE:
            return False
        if _provider_requests and now - _provider_requests[-1] < MIN_REQUEST_INTERVAL_SECONDS:
            return False
        _provider_requests.append(now)
        return True


def _cached_result(key: str, now: float) -> dict[str, Any] | None:
    entry = _cache.get(key)
    if not entry:
        return None
    expires_at, result = entry
    if expires_at <= now:
        del _cache[key]
        return None
    _cache.move_to_end(key)
    return result


def check_visitor_ip(ip: str) -> dict[str, Any]:
    """Check one validated public IP with process-local, bounded deduplication."""
    key = _cache_key(ip)
    now = time.monotonic()
    with _cache_lock:
        cached = _cached_result(key, now)
        if cached is not None:
            return cached
        event = _in_flight.get(key)
        is_owner = event is None
        if event is None:
            event = Event()
            _in_flight[key] = event

    if not is_owner:
        event.wait(TIMEOUT_SECONDS + 1)
        with _cache_lock:
            cached = _cached_result(key, time.monotonic())
        return cached if cached is not None else unavailable_result()

    try:
        if not _reserve_provider_request(time.monotonic()):
            result, ttl = unavailable_result(), FAILURE_TTL_SECONDS
        else:
            result, ttl = _provider_result(ip)
        with _cache_lock:
            _cache[key] = (time.monotonic() + ttl, result)
            _cache.move_to_end(key)
            while len(_cache) > MAX_CACHE_ENTRIES:
                _cache.popitem(last=False)
        return result
    finally:
        with _cache_lock:
            _in_flight.pop(key, None)
            event.set()


def reset_visitor_security_state() -> None:
    """Clear ephemeral state; used by isolated API tests."""
    with _cache_lock:
        _cache.clear()
        _in_flight.clear()
        _provider_requests.clear()

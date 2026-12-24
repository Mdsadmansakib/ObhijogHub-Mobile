"""Virus scanning (ClamAV) and trusted timestamps for evidence.

Each is off until configured, and the status text says so, so the app never presents a missing
service as a working one.
"""

import socket
import struct

from app.core.config import settings
from app.services import trusted_time

SCAN_TIMEOUT_SECONDS = 60
CHUNK = 64 * 1024
SCAN_CLEAN = "scanned; no known malware found"
SCAN_NOT_DONE = "not scanned; no malware scanner is configured"
TIMESTAMP_LOCAL_ONLY = "local timestamp only; RFC 3161 unavailable"
TIMESTAMP_PENDING = "local timestamp; trusted RFC 3161 timestamp will be added soon"


class ScannerUnavailable(RuntimeError):
    """A scanner is required or configured, but it did not give an answer."""


def scan_for_malware(content: bytes) -> bool:
    """True when scanned and clean, False when no scanner is configured. Raises ValueError for
    infected files and ScannerUnavailable when the scanner cannot answer."""
    config = settings()
    if not config.clamav_host:
        return False
    try:
        with socket.create_connection(
            (config.clamav_host, config.clamav_port), timeout=SCAN_TIMEOUT_SECONDS
        ) as link:
            link.sendall(b"zINSTREAM\0")
            for start in range(0, len(content), CHUNK):
                part = content[start : start + CHUNK]
                link.sendall(struct.pack(">I", len(part)) + part)
            link.sendall(struct.pack(">I", 0))
            answer = b""
            while not answer.endswith(b"\0") and len(answer) < 4096:
                received = link.recv(4096)
                if not received:
                    break
                answer += received
    except OSError as exc:
        raise ScannerUnavailable("The malware scanner did not answer. Try again later.") from exc
    result = answer.rstrip(b"\0").strip()
    if result.endswith(b" FOUND"):
        raise ValueError("The file was rejected by the malware scanner")
    if not result.endswith(b" OK"):
        raise ScannerUnavailable("The malware scanner could not check this file. Try again later.")
    return True


def request_trusted_timestamp(sha256_hex: str) -> trusted_time.TrustedTime | None:
    """A verified token, or None when unavailable. The background task asks again later."""
    if not settings().timestamp_url:
        return None
    try:
        return trusted_time.request(settings().timestamp_url, sha256_hex)
    except trusted_time.TimestampError:
        return None


def timestamp_status(row) -> str:
    if row.trusted_timestamp_at:
        return f"RFC 3161 trusted timestamp from {row.trusted_timestamp_reference}"
    return TIMESTAMP_PENDING if settings().timestamp_url else TIMESTAMP_LOCAL_ONLY


def scan_status(row) -> str:
    return SCAN_CLEAN if row.malware_scanned else SCAN_NOT_DONE

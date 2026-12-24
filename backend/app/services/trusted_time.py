"""RFC 3161 trusted timestamps: an independent authority signs the SHA-256 hash and the time.

Only the hash leaves this server, never the file. A token is accepted only after checking the
hash, the nonce, the signature, and the certificate chain up to a root in the public CA bundle.
"""

import hashlib
import secrets
from dataclasses import dataclass
from datetime import datetime

import certifi
import httpx
from asn1crypto import algos, cms, tsp
from cryptography import x509
from cryptography.exceptions import InvalidSignature
from cryptography.hazmat.primitives import hashes
from cryptography.hazmat.primitives.asymmetric import ec, padding, rsa

TIMEOUT_SECONDS = 8.0
MAX_TOKEN_BYTES = 64 * 1024
MAX_CHAIN = 6
HASHES = {"sha256": hashes.SHA256, "sha384": hashes.SHA384, "sha512": hashes.SHA512}


class TimestampError(ValueError):
    """The authority could not be reached or its answer cannot be trusted."""


class UntrustedAuthority(TimestampError):
    """The token is intact, but its authority is not in the current public CA bundle."""


@dataclass(frozen=True)
class TrustedTime:
    token: bytes
    time: datetime
    authority: str


def request(url: str, sha256_hex: str) -> TrustedTime:
    nonce = secrets.randbits(64)
    query = tsp.TimeStampReq(
        {
            "version": "v1",
            "message_imprint": {
                "hash_algorithm": algos.DigestAlgorithm({"algorithm": "sha256"}),
                "hashed_message": bytes.fromhex(sha256_hex),
            },
            "nonce": nonce,
            "cert_req": True,
        }
    )
    try:
        response = httpx.post(
            url,
            content=query.dump(),
            headers={"Content-Type": "application/timestamp-query"},
            timeout=TIMEOUT_SECONDS,
        )
        response.raise_for_status()
    except httpx.HTTPError as exc:
        raise TimestampError("The timestamp authority could not be reached") from exc
    if len(response.content) > MAX_TOKEN_BYTES:
        raise TimestampError("The timestamp answer is too large")
    try:
        answer = tsp.TimeStampResp.load(response.content)
        if answer["status"]["status"].native not in ("granted", "granted_with_mods"):
            raise TimestampError("The timestamp authority refused the request")
        token = answer["time_stamp_token"].dump()
    except (ValueError, TypeError, KeyError) as exc:
        raise TimestampError("The timestamp answer could not be read") from exc
    return verify(token, sha256_hex, nonce)


def verify(token: bytes, sha256_hex: str, nonce: int | None = None) -> TrustedTime:
    """Check a token against a file's hash. Also usable later, long after it was issued."""
    try:
        return _verify(token, sha256_hex, nonce)
    except TimestampError:
        raise
    except (ValueError, TypeError, KeyError, IndexError, StopIteration, InvalidSignature) as exc:
        raise TimestampError("The timestamp could not be verified") from exc


def _verify(token: bytes, sha256_hex: str, nonce: int | None) -> TrustedTime:
    signed = cms.ContentInfo.load(token)["content"]
    content = signed["encap_content_info"]["content"]
    info = content.parsed
    imprint = info["message_imprint"]
    if (
        imprint["hash_algorithm"]["algorithm"].native != "sha256"
        or imprint["hashed_message"].native != bytes.fromhex(sha256_hex)
    ):
        raise TimestampError("The timestamp is for a different file")
    if nonce is not None and info["nonce"].native != nonce:
        raise TimestampError("The timestamp answers a different request")
    if len(signed["signer_infos"]) != 1:
        raise TimestampError("The timestamp must have one signer")
    signer = signed["signer_infos"][0]
    digest = signer["digest_algorithm"]["algorithm"].native
    if digest not in HASHES:
        raise TimestampError("The timestamp uses an unsupported hash")
    attributes = {item["type"].native: item["values"][0].native for item in signer["signed_attrs"]}
    if (
        attributes["content_type"] != "tst_info"
        or attributes["message_digest"] != hashlib.new(digest, bytes(content)).digest()
    ):
        raise TimestampError("The timestamp was changed after signing")
    certificates = [
        x509.load_der_x509_certificate(choice.chosen.dump()) for choice in signed["certificates"]
    ]
    wanted = signer["sid"].chosen["serial_number"].native
    leaf = next(item for item in certificates if item.serial_number == wanted)
    # The signature covers the attributes as an explicit SET, not with their implicit tag.
    message = b"\x31" + signer["signed_attrs"].dump()[1:]
    _check_signature(leaf, signer["signature"].native, message, HASHES[digest]())
    time = info["gen_time"].native
    usage = leaf.extensions.get_extension_for_class(x509.ExtendedKeyUsage).value
    if x509.ExtendedKeyUsageOID.TIME_STAMPING not in usage:
        raise TimestampError("The certificate is not for timestamps")
    _check_chain(leaf, certificates, time)
    names = leaf.subject.get_attributes_for_oid(x509.NameOID.COMMON_NAME)
    return TrustedTime(token, time, str(names[0].value)[:200] if names else "Timestamp authority")


def _check_signature(certificate: x509.Certificate, signature: bytes, message: bytes, digest) -> None:
    key = certificate.public_key()
    if isinstance(key, rsa.RSAPublicKey):
        key.verify(signature, message, padding.PKCS1v15(), digest)
    elif isinstance(key, ec.EllipticCurvePublicKey):
        key.verify(signature, message, ec.ECDSA(digest))
    else:
        raise TimestampError("The timestamp uses an unsupported key")


def trusted_roots() -> list[x509.Certificate]:
    with open(certifi.where(), "rb") as file:
        blocks = file.read().split(b"-----BEGIN CERTIFICATE-----")[1:]
    roots = []
    for block in blocks:
        try:
            roots.append(x509.load_pem_x509_certificate(b"-----BEGIN CERTIFICATE-----" + block))
        except ValueError:
            continue
    return roots


def _check_chain(leaf: x509.Certificate, others: list[x509.Certificate], time: datetime) -> None:
    roots = trusted_roots()
    current = leaf
    for _ in range(MAX_CHAIN):
        if not current.not_valid_before_utc <= time <= current.not_valid_after_utc:
            raise TimestampError("A timestamp certificate was not valid at that time")
        if any(_issued_by(current, root) for root in roots):
            return
        issuer = next((item for item in others if item != current and _issued_by(current, item)), None)
        if issuer is None:
            break
        current = issuer
    raise UntrustedAuthority("The timestamp authority is not trusted")


def _issued_by(certificate: x509.Certificate, issuer: x509.Certificate) -> bool:
    if certificate.issuer != issuer.subject:
        return False
    try:
        if not issuer.extensions.get_extension_for_class(x509.BasicConstraints).value.ca:
            return False
        certificate.verify_directly_issued_by(issuer)
    except (x509.ExtensionNotFound, InvalidSignature, ValueError, TypeError):
        return False
    return True

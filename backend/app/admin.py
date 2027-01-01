"""Admin session tokens, password checks, and the require_admin guard."""

from datetime import datetime, timedelta, timezone
from functools import wraps
import hmac

import jwt
from flask import current_app, g, request
from werkzeug.security import check_password_hash

from .errors import ApiError

ADMIN_SESSION_ALGORITHM = "HS256"
ADMIN_SESSION_ISSUER = "campus-heatmap-admin"
ADMIN_SESSION_AUDIENCE = "campus-heatmap-admin"
ADMIN_SESSION_SCOPE = "admin"
_ADMIN_SESSION_MIN_SECRET_LENGTH = 32
_ADMIN_SESSION_REQUIRED_CLAIMS = ("exp", "iat", "sub", "scope")


def _admin_not_configured() -> ApiError:
    return ApiError(
        "admin_not_configured", "Admin access is not configured.", 503
    )


def _session_expired() -> ApiError:
    return ApiError(
        "admin_session_expired",
        "Admin session expired. Enter the admin password again.",
        401,
    )


def _normalized_admin_emails() -> tuple[str, ...]:
    raw = current_app.config.get("ADMIN_EMAILS") or ()
    if isinstance(raw, str):
        raw = raw.split(",")
    emails = []
    for item in raw:
        if not isinstance(item, str):
            continue
        email = item.strip().lower()
        if email:
            emails.append(email)
    return tuple(emails)


def _admin_password_hash() -> str:
    raw = current_app.config.get("ADMIN_PASSWORD_HASH") or ""
    return raw.strip() if isinstance(raw, str) else ""


def _admin_session_secret() -> str:
    raw = current_app.config.get("ADMIN_SESSION_SECRET") or ""
    return raw.strip() if isinstance(raw, str) else ""


def _valid_password_hash_format(password_hash: str) -> bool:
    if not password_hash:
        return False
    parts = password_hash.split("$")
    if len(parts) != 3 or not all(parts):
        return False
    scheme = parts[0].split(":", 1)[0].strip().lower()
    return scheme in ("scrypt", "pbkdf2")


def require_admin_config() -> tuple[tuple[str, ...], str, str]:
    """Validate and return admin config, raising 503 when incomplete."""
    emails = _normalized_admin_emails()
    password_hash = _admin_password_hash()
    session_secret = _admin_session_secret()
    if (
        not emails
        or not _valid_password_hash_format(password_hash)
        or len(session_secret) < _ADMIN_SESSION_MIN_SECRET_LENGTH
    ):
        raise _admin_not_configured()
    return emails, password_hash, session_secret


def email_in_allowlist(email, emails) -> bool:
    if not isinstance(email, str):
        return False
    candidate = email.strip().lower()
    if not candidate:
        return False
    candidate_bytes = candidate.encode("utf-8")
    allowed = False
    for entry in emails:
        if hmac.compare_digest(candidate_bytes, entry.encode("utf-8")):
            allowed = True
    return allowed


_MAX_ADMIN_SESSION_TTL = 3600


def _session_ttl() -> int:
    raw = current_app.config.get("ADMIN_SESSION_TTL", 900)
    try:
        ttl = int(raw)
    except (TypeError, ValueError):
        return 900
    if ttl <= 0:
        return 900
    return min(ttl, _MAX_ADMIN_SESSION_TTL)


def check_admin_password(password: str, password_hash: str) -> bool:
    try:
        return check_password_hash(password_hash, password)
    except (ValueError, TypeError) as exc:
        raise _admin_not_configured() from exc


def issue_admin_session(user_id: str, user_email: str) -> dict:
    emails, _password_hash, session_secret = require_admin_config()
    if not email_in_allowlist(user_email, emails):
        raise ApiError(
            "admin_forbidden",
            "You do not have access to the admin panel.",
            403,
        )
    now = datetime.now(timezone.utc)
    ttl = _session_ttl()
    expires = now + timedelta(seconds=ttl)
    claims = {
        "sub": str(user_id),
        "email": user_email,
        "scope": ADMIN_SESSION_SCOPE,
        "iss": ADMIN_SESSION_ISSUER,
        "aud": ADMIN_SESSION_AUDIENCE,
        "iat": int(now.timestamp()),
        "exp": int(expires.timestamp()),
    }
    token = jwt.encode(claims, session_secret, algorithm=ADMIN_SESSION_ALGORITHM)
    return {"token": token, "expires_at": expires.isoformat()}


def require_admin(view):
    """Require a valid admin session token for the signed-in user."""

    @wraps(view)
    def wrapped(*args, **kwargs):
        emails, _password_hash, session_secret = require_admin_config()
        if not email_in_allowlist(g.get("user_email"), emails):
            raise ApiError(
                "admin_forbidden",
                "You do not have access to the admin panel.",
                403,
            )

        header = request.headers.get("X-Admin-Token", "")
        token = header.strip() if isinstance(header, str) else ""
        if not token:
            raise ApiError(
                "admin_session_required", "Admin password required.", 401
            )

        expired = _session_expired()
        try:
            claims = jwt.decode(
                token,
                session_secret,
                algorithms=[ADMIN_SESSION_ALGORITHM],
                audience=ADMIN_SESSION_AUDIENCE,
                issuer=ADMIN_SESSION_ISSUER,
                options={"require": list(_ADMIN_SESSION_REQUIRED_CLAIMS)},
            )
        except jwt.PyJWTError as exc:
            raise expired from exc

        if not isinstance(claims, dict):
            raise expired
        if claims.get("scope") != ADMIN_SESSION_SCOPE:
            raise expired
        subject = claims.get("sub")
        current_user_id = g.get("user_id")
        if (
            not isinstance(subject, str)
            or not isinstance(current_user_id, str)
            or subject.lower() != current_user_id.lower()
        ):
            raise expired
        if not email_in_allowlist(claims.get("email"), emails):
            raise expired

        g.admin_session = claims
        return view(*args, **kwargs)

    return wrapped

"""Supabase access-token verification for API endpoints."""

from functools import wraps
import uuid

import jwt
from flask import current_app, g, request

from .errors import ApiError

_JWT_ALGORITHMS = ["ES256", "RS256"]
_VERIFIER_EXTENSION_KEY = "campus_token_verifier"
_REQUIRED_CLAIMS = ("exp", "sub", "aud", "iss")


def _unauthorized():
    return ApiError("unauthorized", "Invalid or expired access token.", 401)


def _build_supabase_verifier(supabase_url: str):
    base_url = supabase_url.rstrip("/")
    jwks_url = f"{base_url}/auth/v1/.well-known/jwks.json"
    issuer = f"{base_url}/auth/v1"
    jwks_client = jwt.PyJWKClient(jwks_url, timeout=10)

    def verify(token: str) -> dict:
        signing_key = jwks_client.get_signing_key_from_jwt(token)
        return jwt.decode(
            token,
            signing_key.key,
            algorithms=_JWT_ALGORITHMS,
            audience="authenticated",
            issuer=issuer,
            options={"require": list(_REQUIRED_CLAIMS)},
        )

    return verify


def get_token_verifier():
    """Return the configured verifier, or a lazily built Supabase JWKS verifier."""
    injected = current_app.config.get("VERIFY_TOKEN")
    if callable(injected):
        return injected

    verifier = current_app.extensions.get(_VERIFIER_EXTENSION_KEY)
    if verifier is None:
        supabase_url = (current_app.config.get("SUPABASE_URL") or "").rstrip("/")
        if not supabase_url:
            raise ApiError(
                "internal_error", "An unexpected error occurred.", 500
            )
        verifier = _build_supabase_verifier(supabase_url)
        current_app.extensions[_VERIFIER_EXTENSION_KEY] = verifier
    return verifier


def _validated_claims(claims) -> tuple[str, dict]:
    if not isinstance(claims, dict):
        raise _unauthorized()

    for claim in _REQUIRED_CLAIMS:
        if claim not in claims:
            raise _unauthorized()

    if claims.get("role") != "authenticated":
        raise _unauthorized()
    if claims.get("is_anonymous") is True:
        raise _unauthorized()

    subject = claims.get("sub")
    if not isinstance(subject, str):
        raise _unauthorized()
    try:
        parsed_subject = uuid.UUID(subject)
    except (ValueError, AttributeError, TypeError) as exc:
        raise _unauthorized() from exc

    return str(parsed_subject), claims


def require_user(view):
    """Require a valid Supabase access token and set g.user_id from its subject."""

    @wraps(view)
    def wrapped(*args, **kwargs):
        scheme, _, raw_token = request.headers.get("Authorization", "").partition(" ")
        token = raw_token.strip()
        if scheme.lower() != "bearer" or not token:
            raise ApiError("unauthorized", "Authentication required.", 401)

        verifier = get_token_verifier()
        try:
            claims = verifier(token)
        except ApiError:
            raise
        except jwt.PyJWKClientConnectionError as exc:
            raise ApiError(
                "auth_unavailable",
                "Authentication service unavailable.",
                503,
            ) from exc
        except (jwt.PyJWTError, ValueError, KeyError, TypeError) as exc:
            raise _unauthorized() from exc

        user_id, claims = _validated_claims(claims)
        g.user_id = user_id
        g.user_email = claims.get("email")
        g.token = token
        return view(*args, **kwargs)

    return wrapped

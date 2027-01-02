"""Environment configuration for the Flask API."""

import os
import re
from pathlib import Path
from urllib.parse import urlsplit

from dotenv import load_dotenv

BASE_DIR = Path(__file__).resolve().parent.parent
DEFAULT_WEB_ORIGIN = "http://localhost:3000"
VERCEL_HOST_ENV_VARS = (
    "VERCEL_PROJECT_PRODUCTION_URL",
    "VERCEL_BRANCH_URL",
    "VERCEL_URL",
)
_FALSY_FLAGS = frozenset({"", "0", "false", "no", "off"})
# flask-cors (core.probably_regex) compiles any origin containing one of these
# characters as a regex instead of matching it literally. Origins are limited
# to literal DNS/IPv4 hosts so nothing we hand to flask-cors is treated as a
# pattern (IPv6 brackets included, since they would become a regex char class).
_FLASK_CORS_REGEX_HINTS = frozenset("*\\]?$^[]()")
_DNS_LABEL_RE = re.compile(r"[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?")


def _int_env(name: str, default: int) -> int:
    raw = os.getenv(name)
    if raw is None or not raw.strip():
        return default
    try:
        return int(raw.strip())
    except ValueError:
        return default


def _email_list_env(name: str) -> tuple[str, ...]:
    raw = os.getenv(name) or ""
    return tuple(
        part.strip().lower()
        for part in raw.split(",")
        if part.strip()
    )


def _has_unsafe_chars(value: str) -> bool:
    return any(
        ch.isspace() or ord(ch) < 0x20 or ord(ch) == 0x7F
        for ch in value
    )


def _is_literal_host(host: str) -> bool:
    """Allow DNS-style hostnames and dotted-quad IPv4; reject IPv6/brackets."""
    if not host or len(host) > 253:
        return False
    if host.startswith(".") or host.endswith("."):
        return False
    return all(_DNS_LABEL_RE.fullmatch(label) for label in host.split("."))


def _normalize_origin_entry(raw, *, require_https: bool = False) -> str | None:
    """Return a canonical literal http(s) origin, or None when invalid."""
    if not isinstance(raw, str):
        return None
    origin = raw.strip()
    if not origin or "*" in origin or _has_unsafe_chars(origin):
        return None
    if any(ch in _FLASK_CORS_REGEX_HINTS for ch in origin):
        return None
    origin = origin.rstrip("/")
    if not origin:
        return None
    try:
        parsed = urlsplit(origin)
        port = parsed.port
    except ValueError:
        return None
    if parsed.scheme not in ("http", "https"):
        return None
    if require_https and parsed.scheme != "https":
        return None
    if parsed.username is not None or parsed.password is not None:
        return None
    if "@" in parsed.netloc:
        return None
    if not parsed.hostname:
        return None
    if "[" in parsed.netloc or "]" in parsed.netloc:
        return None
    if not _is_literal_host(parsed.hostname):
        return None
    if parsed.path not in ("", "/"):
        return None
    if parsed.query or parsed.fragment or "?" in origin or "#" in origin:
        return None
    if parsed.netloc.endswith(":"):
        return None
    # Browsers omit default ports from the Origin header, so drop them too.
    if (parsed.scheme == "http" and port == 80) or (
        parsed.scheme == "https" and port == 443
    ):
        port = None
    port_part = f":{port}" if port is not None else ""
    return f"{parsed.scheme}://{parsed.hostname}{port_part}"


def _origin_entries(value):
    if value is None or isinstance(value, (bytes, bytearray)):
        return []
    if isinstance(value, str):
        return value.split(",")
    try:
        items = list(value)
    except TypeError:
        return []
    entries = []
    for item in items:
        if isinstance(item, str):
            entries.extend(item.split(","))
    return entries


def normalize_web_origins(value) -> list[str]:
    """Return explicit, deduplicated origins; never allow a wildcard."""
    origins: list[str] = []
    for entry in _origin_entries(value):
        origin = _normalize_origin_entry(entry)
        if origin is not None and origin not in origins:
            origins.append(origin)
    return origins or [DEFAULT_WEB_ORIGIN]


def normalize_web_origin(value) -> str:
    """Return the first explicit origin; never allow a wildcard."""
    return normalize_web_origins(value)[0]


def _vercel_is_enabled(environ) -> bool:
    raw = environ.get("VERCEL")
    if raw is None:
        return False
    return str(raw).strip().lower() not in _FALSY_FLAGS


def resolve_web_origins(configured, environ=None) -> list[str]:
    """Normalize configured origins plus Vercel-provided hosts when hosted."""
    env = os.environ if environ is None else environ
    origins = normalize_web_origins(configured)
    if not _vercel_is_enabled(env):
        return origins
    for name in VERCEL_HOST_ENV_VARS:
        raw = env.get(name)
        if not isinstance(raw, str):
            continue
        value = raw.strip()
        if not value:
            continue
        if "://" not in value:
            value = f"https://{value}"
        origin = _normalize_origin_entry(value, require_https=True)
        if origin is not None and origin not in origins:
            origins.append(origin)
    return origins


def load_config() -> dict:
    """Load defaults from the backend/.env file and process environment.

    Only the publishable Supabase key is required by normal request paths.
    Server-only secrets in this mapping must never be sent to the browser.
    """
    load_dotenv(BASE_DIR / ".env")
    raw_web_origin = (os.getenv("WEB_ORIGIN") or "").strip()
    return {
        "SUPABASE_URL": (os.getenv("SUPABASE_URL") or "").strip().rstrip("/"),
        "SUPABASE_PUBLISHABLE_KEY": (os.getenv("SUPABASE_PUBLISHABLE_KEY") or "").strip(),
        "SUPABASE_SECRET_KEY": (os.getenv("SUPABASE_SECRET_KEY") or "").strip(),
        "WEB_ORIGIN": raw_web_origin or DEFAULT_WEB_ORIGIN,
        "SUPABASE_TIMEOUT": _int_env("SUPABASE_TIMEOUT", 10),
        "ADMIN_EMAILS": _email_list_env("ADMIN_EMAILS"),
        "ADMIN_PASSWORD_HASH": (os.getenv("ADMIN_PASSWORD_HASH") or "").strip(),
        "ADMIN_SESSION_SECRET": (os.getenv("ADMIN_SESSION_SECRET") or "").strip(),
        "ADMIN_SESSION_TTL": _int_env("ADMIN_SESSION_TTL", 900),
        "RATELIMIT_ENABLED": True,
        "VERIFY_TOKEN": None,
        "SUPABASE_CLIENT_FACTORY": None,
        "SUPABASE_ADMIN_CLIENT_FACTORY": None,
        "SUPABASE_STORAGE_FACTORY": None,
    }

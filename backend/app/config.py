"""Environment configuration for the Flask API."""

import os
from pathlib import Path

from dotenv import load_dotenv

BASE_DIR = Path(__file__).resolve().parent.parent
DEFAULT_WEB_ORIGIN = "http://localhost:3000"


def _int_env(name: str, default: int) -> int:
    raw = os.getenv(name)
    if raw is None or not raw.strip():
        return default
    try:
        return int(raw.strip())
    except ValueError:
        return default


def normalize_web_origin(value) -> str:
    """Return a single explicit origin; never allow a wildcard."""
    origin = str(value or "").strip()
    if not origin or "*" in origin:
        return DEFAULT_WEB_ORIGIN
    origin = origin.rstrip("/")
    return origin or DEFAULT_WEB_ORIGIN


def load_config() -> dict:
    """Load defaults from the backend/.env file and process environment.

    Only the publishable Supabase key is ever required by the request path.
    Secrets must never be placed in this mapping or sent to the browser.
    """
    load_dotenv(BASE_DIR / ".env")
    return {
        "SUPABASE_URL": (os.getenv("SUPABASE_URL") or "").strip().rstrip("/"),
        "SUPABASE_PUBLISHABLE_KEY": (os.getenv("SUPABASE_PUBLISHABLE_KEY") or "").strip(),
        "WEB_ORIGIN": normalize_web_origin(os.getenv("WEB_ORIGIN")),
        "SUPABASE_TIMEOUT": _int_env("SUPABASE_TIMEOUT", 10),
        "RATELIMIT_ENABLED": True,
        "VERIFY_TOKEN": None,
        "SUPABASE_CLIENT_FACTORY": None,
    }

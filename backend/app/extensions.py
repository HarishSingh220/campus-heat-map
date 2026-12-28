"""Shared Flask extensions."""

from flask_limiter import Limiter
from flask_limiter.util import get_remote_address

DEFAULT_RATE_LIMIT = "240 per minute"
WRITE_RATE_LIMIT = "30 per minute"

limiter = Limiter(
    key_func=get_remote_address,
    default_limits=[DEFAULT_RATE_LIMIT],
    storage_uri="memory://",
)

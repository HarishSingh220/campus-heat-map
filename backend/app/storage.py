"""Server-only Supabase Storage client for event media.

The Flask API is the only component that talks to Storage. It authenticates with
the server-only secret key, so the browser never receives storage credentials.
Every object lives in the private ``event-media`` bucket and is served through
short-lived signed URLs generated per request.
"""

import requests
from flask import current_app, g

from .errors import ApiError

MEDIA_BUCKET = "event-media"
MAX_MEDIA_BYTES = 5 * 1024 * 1024
MAX_MEDIA_PER_TOPIC = 6
ALLOWED_MEDIA_TYPES = {
    "image/jpeg": "jpg",
    "image/png": "png",
    "image/webp": "webp",
}
SIGNED_URL_TTL_SECONDS = 3600


class StorageClient:
    """Minimal Storage REST client using the service role secret key."""

    def __init__(
        self,
        supabase_url: str,
        secret_key: str,
        timeout: float = 30,
        session: requests.Session | None = None,
    ):
        self.base_url = f"{supabase_url.rstrip('/')}/storage/v1"
        self.timeout = timeout
        self.session = session or requests.Session()
        self.session.headers.update(
            {
                "apikey": secret_key,
                "Authorization": f"Bearer {secret_key}",
            }
        )

    def close(self) -> None:
        self.session.close()

    def upload(self, bucket: str, path: str, data: bytes, content_type: str) -> None:
        response = self.session.post(
            f"{self.base_url}/object/{bucket}/{path}",
            data=data,
            headers={
                "Content-Type": content_type,
                "x-upsert": "false",
                "Cache-Control": "3600",
            },
            timeout=self.timeout,
        )
        if response.status_code not in (200, 201):
            raise ApiError(
                "internal_error", "An unexpected error occurred.", 500
            )

    def remove(self, bucket: str, paths) -> bool:
        try:
            response = self.session.delete(
                f"{self.base_url}/object/{bucket}",
                json={"prefixes": list(paths)},
                timeout=self.timeout,
            )
            return response.status_code in (200, 204)
        except requests.RequestException:
            return False

    def sign_urls(self, bucket: str, paths, expires_in: int = SIGNED_URL_TTL_SECONDS):
        """Return {path: signed_url} for the given object paths.

        Uses the batch endpoint first and falls back to per-object signing.
        Failures return an empty dict so pages still render without media.
        """
        unique = []
        seen = set()
        for path in paths or []:
            if not isinstance(path, str) or not path or path in seen:
                continue
            seen.add(path)
            unique.append(path)
        if not unique:
            return {}

        signed = {}
        try:
            response = self.session.post(
                f"{self.base_url}/object/sign/{bucket}",
                json={"expiresIn": expires_in, "paths": unique},
                timeout=self.timeout,
            )
            if response.status_code == 200:
                payload = response.json()
                if isinstance(payload, list):
                    for item in payload:
                        if not isinstance(item, dict):
                            continue
                        path = item.get("path")
                        signed_url = item.get("signedURL") or item.get("signedUrl")
                        if path in seen and isinstance(signed_url, str):
                            signed[path] = self._absolute(signed_url)
                    if signed:
                        return signed
        except (requests.RequestException, ValueError):
            pass

        for path in unique:
            try:
                response = self.session.post(
                    f"{self.base_url}/object/sign/{bucket}/{path}",
                    json={"expiresIn": expires_in},
                    timeout=self.timeout,
                )
                if response.status_code != 200:
                    continue
                payload = response.json()
                signed_url = payload.get("signedURL") or payload.get("signedUrl")
                if isinstance(signed_url, str) and signed_url:
                    signed[path] = self._absolute(signed_url)
            except (requests.RequestException, ValueError):
                continue
        return signed

    def _absolute(self, signed_url: str) -> str:
        if signed_url.startswith("http://") or signed_url.startswith("https://"):
            return signed_url
        if signed_url.startswith("/"):
            return f"{self.base_url}{signed_url}"
        return f"{self.base_url}/{signed_url}"


def get_storage():
    """Per-request storage client (service role) or raise 503 if unconfigured."""
    existing = g.get("_storage_client") if hasattr(g, "get") else None
    if existing is not None:
        return existing

    secret_key = (current_app.config.get("SUPABASE_SECRET_KEY") or "").strip()
    factory = current_app.config.get("SUPABASE_STORAGE_FACTORY")
    if callable(factory):
        client = factory(secret_key or "service-role")
    else:
        supabase_url = (current_app.config.get("SUPABASE_URL") or "").rstrip("/")
        if not supabase_url or not secret_key:
            raise ApiError(
                "storage_not_configured", "Media storage is not configured.", 503
            )
        try:
            timeout = float(current_app.config.get("SUPABASE_TIMEOUT", 10))
        except (TypeError, ValueError):
            timeout = 10.0
        client = StorageClient(supabase_url, secret_key, timeout=timeout)

    g._storage_client = client
    return client


def sign_media_paths(paths) -> dict:
    """Best-effort signed URL lookup; returns {} when storage is unavailable."""
    try:
        client = get_storage()
    except ApiError:
        return {}
    return client.sign_urls(MEDIA_BUCKET, paths)

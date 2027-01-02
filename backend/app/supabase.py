"""Minimal PostgREST client using the caller's Supabase token."""

import requests
from flask import current_app, g

from .errors import ApiError


class SupabaseClient:
    """Per-request PostgREST client.

    Every request carries the user's access token so Row Level Security applies.
    The publishable (anon) key is used only as the ``apikey`` header; no secret
    key is ever needed here.
    """

    def __init__(
        self,
        supabase_url: str,
        publishable_key: str,
        user_token: str,
        timeout: float = 10,
        session: requests.Session | None = None,
    ):
        self.base_url = f"{supabase_url.rstrip('/')}/rest/v1"
        self.timeout = timeout
        self.session = session or requests.Session()
        self.session.headers.update(
            {
                "apikey": publishable_key,
                "Authorization": f"Bearer {user_token}",
                "Content-Type": "application/json",
                "Accept": "application/json",
            }
        )

    def close(self) -> None:
        self.session.close()

    @staticmethod
    def _map_error(status: int, payload) -> ApiError:
        pg_code = None
        message = None
        if isinstance(payload, dict):
            pg_code = payload.get("code")
            message = payload.get("message")

        rpc_messages = {
            "event_full": ("event_full", "This event is full.", 409),
            "event_closed": ("event_closed", "This event is closed.", 409),
            "topic_not_found": ("topic_not_found", "Topic not found.", 404),
            "society_not_found": ("society_not_found", "Society not found.", 404),
            "forbidden": (
                "forbidden",
                "You do not have permission to perform this action.",
                403,
            ),
            "invalid_status": (
                "validation_error",
                "status: Must be one of going, interested or not_going.",
                422,
            ),
            "topic_not_saveable": (
                "topic_not_saveable",
                "Only published events can be saved.",
                409,
            ),
            "invalid_checkin_code": (
                "invalid_checkin_code",
                "That check-in code is not correct.",
                422,
            ),
            "checkin_closed": (
                "checkin_closed",
                "Check-in is not open for this event.",
                409,
            ),
            "event_not_open": (
                "event_not_open",
                "This event is closed.",
                409,
            ),
            "not_checked_in": (
                "not_checked_in",
                "Only checked-in attendees can leave feedback.",
                403,
            ),
            "event_not_ended": (
                "event_not_ended",
                "Feedback opens after the event ends.",
                409,
            ),
            "cohost_invalid": (
                "cohost_invalid",
                "This society cannot be added as a co-host.",
                409,
            ),
            "invalid_input": (
                "validation_error",
                "Validation failed.",
                422,
            ),
        }
        if isinstance(message, str) and message in rpc_messages:
            code, msg, err_status = rpc_messages[message]
            return ApiError(code, msg, err_status)
        if pg_code == "P0002":
            return ApiError("not_found", "Resource not found.", 404)
        if pg_code == "23505":
            return ApiError("conflict", "Resource already exists.", 409)
        if pg_code == "PGRST116" or status == 404:
            return ApiError("not_found", "Resource not found.", 404)
        if status in (401, 403):
            # 42501 (insufficient_privilege, usually an RLS denial) and other
            # upstream authorization failures are reported as forbidden.
            return ApiError(
                "forbidden",
                "You do not have permission to perform this action.",
                403,
            )
        if status == 409:
            return ApiError("conflict", "Resource already exists.", 409)
        if status == 400:
            return ApiError("bad_request", "Malformed request.", 400)
        if status == 422:
            return ApiError("validation_error", "Validation failed.", 422)
        if status == 429:
            return ApiError(
                "rate_limited", "Rate limit exceeded. Please try again later.", 429
            )
        return ApiError("internal_error", "An unexpected error occurred.", 500)

    def _request(
        self,
        method: str,
        path: str,
        *,
        params=None,
        json_body=None,
        headers=None,
        with_headers: bool = False,
    ):
        url = f"{self.base_url}{path}"
        try:
            response = self.session.request(
                method,
                url,
                params=params,
                json=json_body,
                headers=headers or None,
                timeout=self.timeout,
            )
        except requests.Timeout as exc:
            raise ApiError(
                "internal_error", "An unexpected error occurred.", 500
            ) from exc
        except requests.RequestException as exc:
            raise ApiError(
                "internal_error", "An unexpected error occurred.", 500
            ) from exc

        # PostgREST returns 416 with Content-Range when an offset is past the
        # last row. Treat that as an empty page rather than an error.
        if response.status_code == 416 and "Content-Range" in response.headers:
            data = []
            return (data, response.headers) if with_headers else data

        if not (200 <= response.status_code < 300):
            payload = None
            try:
                payload = response.json()
            except ValueError:
                payload = None
            raise self._map_error(response.status_code, payload)

        if response.status_code == 204 or not response.content:
            data = None
        else:
            try:
                data = response.json()
            except ValueError as exc:
                raise ApiError(
                    "internal_error", "An unexpected error occurred.", 500
                ) from exc

        if with_headers:
            return data, response.headers
        return data

    def get(self, path, params=None, headers=None, with_headers=False):
        return self._request(
            "GET",
            path,
            params=params,
            headers=headers,
            with_headers=with_headers,
        )

    def post(self, path, payload=None, params=None, headers=None):
        return self._request(
            "POST", path, params=params, json_body=payload, headers=headers
        )

    def patch(self, path, payload=None, params=None, headers=None):
        return self._request(
            "PATCH", path, params=params, json_body=payload, headers=headers
        )

    def delete(self, path, params=None, headers=None):
        return self._request("DELETE", path, params=params, headers=headers)


def get_admin_client() -> SupabaseClient:
    """Return a service-role PostgREST client for admin RPCs (cached on g).

    This client never uses the caller's access token. It is built with the
    server-only secret key and is only used for service-role RPCs.
    """
    existing = g.get("_supabase_admin_client")
    if existing is not None:
        return existing

    secret_key = (current_app.config.get("SUPABASE_SECRET_KEY") or "").strip()
    factory = current_app.config.get("SUPABASE_ADMIN_CLIENT_FACTORY")
    if callable(factory):
        client = factory(secret_key or "service-role")
    else:
        supabase_url = (current_app.config.get("SUPABASE_URL") or "").rstrip("/")
        if not supabase_url or not secret_key:
            raise ApiError(
                "admin_not_configured", "Admin access is not configured.", 503
            )
        try:
            timeout = float(current_app.config.get("SUPABASE_TIMEOUT", 10))
        except (TypeError, ValueError):
            timeout = 10.0
        client = SupabaseClient(
            supabase_url, secret_key, secret_key, timeout=timeout
        )

    g._supabase_admin_client = client
    return client


def get_client() -> SupabaseClient:
    """Return this request's PostgREST client (cached on g)."""
    existing = g.get("_supabase_client")
    if existing is not None:
        return existing

    token = g.get("token")
    if not token:
        raise ApiError("unauthorized", "Authentication required.", 401)

    factory = current_app.config.get("SUPABASE_CLIENT_FACTORY")
    if callable(factory):
        client = factory(token)
    else:
        supabase_url = (current_app.config.get("SUPABASE_URL") or "").rstrip("/")
        publishable_key = current_app.config.get("SUPABASE_PUBLISHABLE_KEY") or ""
        if not supabase_url or not publishable_key:
            raise ApiError(
                "internal_error", "An unexpected error occurred.", 500
            )
        try:
            timeout = float(current_app.config.get("SUPABASE_TIMEOUT", 10))
        except (TypeError, ValueError):
            timeout = 10.0
        client = SupabaseClient(
            supabase_url, publishable_key, token, timeout=timeout
        )

    g._supabase_client = client
    return client


def close_client() -> None:
    for key in ("_supabase_client", "_supabase_admin_client", "_storage_client"):
        client = g.pop(key, None)
        if client is not None and hasattr(client, "close"):
            try:
                client.close()
            except Exception:
                pass

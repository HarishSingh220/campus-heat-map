"""Admin panel endpoints: session issuance, user listing and profile edits."""

import uuid

from flask import Blueprint, g, jsonify

from ..admin import (
    check_admin_password,
    email_in_allowlist,
    issue_admin_session,
    require_admin,
    require_admin_config,
)
from ..auth import require_user
from ..errors import ApiError
from ..extensions import WRITE_RATE_LIMIT, limiter
from ..schemas import (
    AdminLogin,
    AdminProfileUpdate,
    AdminUsersQuery,
    parse_body,
    parse_query,
)
from ..serializers import serialize_admin_user
from ..supabase import get_admin_client

bp = Blueprint("admin", __name__)


def _first_row(data):
    if isinstance(data, list):
        return data[0] if data and isinstance(data[0], dict) else None
    if isinstance(data, dict):
        return data
    return None


def _rows(data):
    if isinstance(data, list):
        return [row for row in data if isinstance(row, dict)]
    if isinstance(data, dict):
        return [data]
    return []


def _total_from_rows(rows) -> int:
    if not rows:
        return 0
    try:
        return max(0, int(rows[0].get("total_count") or 0))
    except (TypeError, ValueError):
        return 0


@bp.post("/api/admin/session")
@limiter.limit("5 per minute")
@limiter.limit("20 per hour")
@require_user
def create_admin_session():
    emails, password_hash, _secret = require_admin_config()
    if not email_in_allowlist(g.user_email, emails):
        raise ApiError(
            "admin_forbidden",
            "You do not have access to the admin panel.",
            403,
        )
    body = parse_body(AdminLogin)
    if not check_admin_password(body.password, password_hash):
        raise ApiError("invalid_admin_password", "Invalid admin password.", 403)
    session = issue_admin_session(g.user_id, g.user_email)
    return jsonify({"admin_session": session})


@bp.get("/api/admin/users")
@require_user
@require_admin
def list_admin_users():
    page = parse_query(AdminUsersQuery)
    client = get_admin_client()
    result = client.post(
        "/rpc/admin_list_users",
        {
            "p_search": page.q,
            "p_limit": page.limit,
            "p_offset": page.offset,
        },
    )
    rows = _rows(result)
    items = [serialize_admin_user(row) for row in rows]
    return jsonify({"items": items, "total": _total_from_rows(rows)})


@bp.patch("/api/admin/users/<user_id>")
@limiter.limit(WRITE_RATE_LIMIT)
@require_user
@require_admin
def update_admin_user(user_id):
    try:
        parsed_user_id = uuid.UUID(user_id)
    except (ValueError, AttributeError, TypeError) as exc:
        raise ApiError("profile_not_found", "Profile not found.", 404) from exc

    body = parse_body(AdminProfileUpdate)
    patch = body.model_dump(exclude_unset=True)

    client = get_admin_client()
    try:
        result = client.post(
            "/rpc/admin_update_profile",
            {
                "p_admin_id": g.user_id,
                "p_user_id": str(parsed_user_id),
                "p_patch": patch,
            },
        )
    except ApiError as exc:
        if exc.status == 404 or exc.code in ("not_found", "profile_not_found"):
            raise ApiError("profile_not_found", "Profile not found.", 404) from exc
        raise
    row = _first_row(result)
    if row is None:
        raise ApiError("profile_not_found", "Profile not found.", 404)
    return jsonify({"user": serialize_admin_user(row)})

"""Admin panel endpoints: session issuance, user listing and profile edits."""

from datetime import datetime, timezone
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
    AdminClaimDecision,
    AdminClaimsQuery,
    AdminEventUpdate,
    AdminEventsQuery,
    AdminLogin,
    AdminProfileUpdate,
    AdminSocietyCreate,
    AdminSocietyUpdate,
    AdminSocietiesQuery,
    AdminUsersQuery,
    parse_body,
    parse_query,
)
from ..serializers import (
    serialize_admin_event,
    serialize_admin_society,
    serialize_admin_society_claim,
    serialize_admin_user,
)
from ..supabase import get_admin_client
from ..topics import (
    ADMIN_EVENT_SELECT,
    filter_topics_by_view,
    parse_iso_datetime,
    to_utc_iso,
)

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


def _now_iso():
    return datetime.now(timezone.utc).isoformat()


def _audit(client, action, *, target_user_id=None, details=None):
    client.post(
        "/admin_audit_log",
        {
            "admin_id": g.user_id,
            "target_user_id": target_user_id,
            "action": action,
            "details": details or {},
            "created_at": _now_iso(),
        },
    )


def _society_counts(client):
    followers = {}
    for row in _rows(
        client.get("/society_followers", params={"select": "society_id"})
    ):
        key = str(row.get("society_id"))
        followers[key] = followers.get(key, 0) + 1
    members = {}
    for row in _rows(
        client.get("/society_members", params={"select": "society_id"})
    ):
        key = str(row.get("society_id"))
        members[key] = members.get(key, 0) + 1
    return followers, members


def _society_with_counts(client, row):
    followers, members = _society_counts(client)
    key = str(row.get("id"))
    return serialize_admin_society(
        row,
        follower_count=followers.get(key, 0),
        member_count=members.get(key, 0),
    )


def _find_admin_society(client, society_id):
    try:
        parsed = str(uuid.UUID(str(society_id)))
    except (ValueError, AttributeError, TypeError) as exc:
        raise ApiError("society_not_found", "Society not found.", 404) from exc
    row = _first_row(
        client.get(
            "/societies",
            params={"id": f"eq.{parsed}", "select": "*"},
        )
    )
    if row is None:
        raise ApiError("society_not_found", "Society not found.", 404)
    return row


@bp.get("/api/admin/societies")
@require_user
@require_admin
def admin_list_societies():
    page = parse_query(AdminSocietiesQuery)
    client = get_admin_client()
    rows = _rows(
        client.get(
            "/societies",
            params={"select": "*", "order": "name.asc"},
        )
    )
    if page.q:
        needle = page.q.lower()
        rows = [
            row
            for row in rows
            if needle in str(row.get("name") or "").lower()
            or needle in str(row.get("slug") or "").lower()
        ]
    rows.sort(
        key=lambda row: (
            str(row.get("name") or "").lower(),
            str(row.get("id") or ""),
        )
    )
    total = len(rows)
    page_rows = rows[page.offset : page.offset + page.limit]
    followers, members = _society_counts(client)
    items = [
        serialize_admin_society(
            row,
            follower_count=followers.get(str(row.get("id")), 0),
            member_count=members.get(str(row.get("id")), 0),
        )
        for row in page_rows
    ]
    return jsonify({"items": items, "total": total})


@bp.post("/api/admin/societies")
@limiter.limit(WRITE_RATE_LIMIT)
@require_user
@require_admin
def admin_create_society():
    body = parse_body(AdminSocietyCreate)
    client = get_admin_client()
    existing = client.get(
        "/societies",
        params={"slug": f"eq.{body.slug}", "select": "id"},
    )
    if _first_row(existing) is not None:
        raise ApiError(
            "conflict", "A society with this slug already exists.", 409
        )
    now = _now_iso()
    payload = {
        "name": body.name,
        "slug": body.slug,
        "description": body.description,
        "logo_url": body.logo_url,
        "contact_email": body.contact_email,
        "website_url": body.website_url,
        "instagram_url": body.instagram_url,
        "linkedin_url": body.linkedin_url,
        "verified_at": now if body.verified else None,
        "created_by": g.user_id,
        "created_at": now,
        "updated_at": now,
    }
    inserted = client.post(
        "/societies",
        payload,
        headers={"Prefer": "return=representation"},
    )
    row = _first_row(inserted)
    if row is None or row.get("id") is None:
        raise ApiError("internal_error", "An unexpected error occurred.", 500)
    _audit(
        client,
        "society.create",
        details={"society_id": str(row.get("id")), "slug": row.get("slug")},
    )
    return jsonify({"society": _society_with_counts(client, row)}), 201


@bp.patch("/api/admin/societies/<uuid:id>")
@limiter.limit(WRITE_RATE_LIMIT)
@require_user
@require_admin
def admin_update_society(id):
    body = parse_body(AdminSocietyUpdate)
    client = get_admin_client()
    existing = _find_admin_society(client, id)
    fields = body.model_dump(exclude_unset=True)
    if "slug" in fields and fields["slug"] != existing.get("slug"):
        taken = client.get(
            "/societies",
            params={"slug": f"eq.{fields['slug']}", "select": "id"},
        )
        row = _first_row(taken)
        if row is not None and str(row.get("id")) != str(id):
            raise ApiError(
                "conflict", "A society with this slug already exists.", 409
            )
    if "verified" in fields:
        verified = fields.pop("verified")
        fields["verified_at"] = _now_iso() if verified else None
    fields["updated_at"] = _now_iso()
    updated = client.patch(
        "/societies",
        fields,
        params={"id": f"eq.{id}"},
        headers={"Prefer": "return=representation"},
    )
    row = _first_row(updated) or _find_admin_society(client, id)
    _audit(
        client,
        "society.update",
        details={"society_id": str(id), "fields": sorted(fields.keys())},
    )
    return jsonify({"society": _society_with_counts(client, row)})


@bp.get("/api/admin/society-claims")
@require_user
@require_admin
def admin_list_society_claims():
    page = parse_query(AdminClaimsQuery)
    client = get_admin_client()
    rows = _rows(
        client.get(
            "/society_claims",
            params={"select": "*", "order": "created_at.desc"},
        )
    )
    if page.status != "all":
        rows = [row for row in rows if row.get("status") == page.status]
    total = len(rows)
    page_rows = rows[page.offset : page.offset + page.limit]
    society_ids = sorted({str(row.get("society_id")) for row in page_rows if row.get("society_id")})
    user_ids = sorted({str(row.get("user_id")) for row in page_rows if row.get("user_id")})
    societies = {}
    if society_ids:
        for row in _rows(
            client.get(
                "/societies",
                params={
                    "id": "in.(" + ",".join(society_ids) + ")",
                    "select": "id,name,slug,verified_at",
                },
            )
        ):
            societies[str(row.get("id")).lower()] = row
    profiles = {}
    if user_ids:
        for row in _rows(
            client.get(
                "/profiles",
                params={
                    "id": "in.(" + ",".join(user_ids) + ")",
                    "select": "id,display_name,avatar_url",
                },
            )
        ):
            profiles[str(row.get("id")).lower()] = row
    items = [
        serialize_admin_society_claim(
            row,
            societies.get(str(row.get("society_id")).lower()),
            profiles.get(str(row.get("user_id")).lower()),
        )
        for row in page_rows
    ]
    return jsonify({"items": items, "total": total})


@bp.patch("/api/admin/society-claims/<uuid:id>")
@limiter.limit(WRITE_RATE_LIMIT)
@require_user
@require_admin
def admin_review_society_claim(id):
    body = parse_body(AdminClaimDecision)
    client = get_admin_client()
    claim = _first_row(
        client.get(
            "/society_claims",
            params={"id": f"eq.{id}", "select": "*"},
        )
    )
    if claim is None:
        raise ApiError("claim_not_found", "Claim not found.", 404)
    if claim.get("status") != "pending":
        raise ApiError(
            "claim_already_reviewed",
            "Claim has already been reviewed.",
            409,
        )
    now = _now_iso()
    updated = client.patch(
        "/society_claims",
        {
            "status": body.decision,
            "reviewed_at": now,
            "reviewed_by": g.user_id,
        },
        params={"id": f"eq.{id}"},
        headers={"Prefer": "return=representation"},
    )
    updated_claim = _first_row(updated) or {
        **claim,
        "status": body.decision,
        "reviewed_at": now,
        "reviewed_by": g.user_id,
    }
    details = {
        "claim_id": str(id),
        "society_id": str(claim.get("society_id")),
    }
    final_role = None
    if body.decision == "approved":
        role = body.role or "editor"
        society_id = claim.get("society_id")
        user_id = claim.get("user_id")
        existing_member = _first_row(
            client.get(
                "/society_members",
                params={
                    "society_id": f"eq.{society_id}",
                    "user_id": f"eq.{user_id}",
                    "select": "*",
                },
            )
        )
        if existing_member is not None:
            final_role = (
                "owner"
                if existing_member.get("role") == "owner"
                else role
            )
            client.patch(
                "/society_members",
                {"role": final_role},
                params={
                    "society_id": f"eq.{society_id}",
                    "user_id": f"eq.{user_id}",
                },
                headers={"Prefer": "return=representation"},
            )
        else:
            final_role = role
            client.post(
                "/society_members",
                {
                    "society_id": society_id,
                    "user_id": user_id,
                    "role": final_role,
                },
                headers={"Prefer": "return=representation"},
            )
        details["role"] = final_role
    _audit(
        client,
        f"society_claim.{body.decision}",
        target_user_id=claim.get("user_id"),
        details=details,
    )
    society = _first_row(
        client.get(
            "/societies",
            params={
                "id": f"eq.{claim.get('society_id')}",
                "select": "id,name,slug,verified_at",
            },
        )
    )
    user = _first_row(
        client.get(
            "/profiles",
            params={
                "id": f"eq.{claim.get('user_id')}",
                "select": "id,display_name,avatar_url",
            },
        )
    )
    return jsonify(
        {
            "claim": serialize_admin_society_claim(
                updated_claim, society, user, role=final_role
            )
        }
    )


@bp.get("/api/admin/events")
@require_user
@require_admin
def admin_list_events():
    page = parse_query(AdminEventsQuery)
    client = get_admin_client()
    rows = _rows(
        client.get(
            "/forum_topics",
            params={"select": ADMIN_EVENT_SELECT, "order": "created_at.desc"},
        )
    )
    if page.view in ("upcoming", "past"):
        rows = filter_topics_by_view(rows, page.view)
    else:
        rows.sort(
            key=lambda row: (
                -(
                    parse_iso_datetime(row.get("created_at")).timestamp()
                    if parse_iso_datetime(row.get("created_at"))
                    else 0
                ),
                str(row.get("id") or ""),
            )
        )
    total = len(rows)
    page_rows = rows[page.offset : page.offset + page.limit]
    return jsonify(
        {
            "items": [serialize_admin_event(row) for row in page_rows],
            "total": total,
        }
    )


@bp.patch("/api/admin/events/<uuid:id>")
@limiter.limit(WRITE_RATE_LIMIT)
@require_user
@require_admin
def admin_update_event(id):
    body = parse_body(AdminEventUpdate)
    client = get_admin_client()
    existing = _first_row(
        client.get(
            "/forum_topics",
            params={"id": f"eq.{id}", "select": "*"},
        )
    )
    if existing is None:
        raise ApiError("not_found", "Topic not found.", 404)
    fields = body.model_dump(exclude_unset=True)

    existing_start = parse_iso_datetime(existing.get("starts_at"))
    existing_end = parse_iso_datetime(existing.get("ends_at"))
    final_start = fields.get("starts_at", existing_start)
    final_end = fields.get("ends_at", existing_end)
    if not isinstance(final_start, datetime):
        final_start = parse_iso_datetime(final_start)
    if not isinstance(final_end, datetime):
        final_end = parse_iso_datetime(final_end)
    if final_start is None or final_end is None:
        raise ApiError(
            "validation_error", "starts_at and ends_at are required.", 422
        )
    if final_end <= final_start:
        raise ApiError(
            "validation_error",
            "ends_at: ends_at must be after starts_at.",
            422,
        )

    existing_status = existing.get("status") or "published"
    final_status = fields.get("status", existing_status)
    if "status" in fields and fields.get("status") is None:
        final_status = existing_status
    existing_reason = existing.get("cancelled_reason")
    if final_status == "cancelled":
        final_reason = fields.get("cancelled_reason", existing_reason)
        if not final_reason:
            raise ApiError(
                "validation_error",
                "cancelled_reason: A reason is required when cancelling an event.",
                422,
            )
    else:
        if "cancelled_reason" in fields:
            final_reason = fields.get("cancelled_reason")
        elif "status" in fields and existing_status == "cancelled":
            final_reason = None
        else:
            final_reason = existing_reason

    patch = {}
    for key, value in fields.items():
        if key in ("starts_at", "ends_at") and isinstance(value, datetime):
            patch[key] = to_utc_iso(value)
        else:
            patch[key] = value
    if "status" in fields:
        patch["status"] = final_status
    if "cancelled_reason" in fields or final_reason != existing_reason:
        patch["cancelled_reason"] = final_reason
    if (
        "starts_at" in fields
        and existing_start is not None
        and final_start != existing_start
    ):
        raw_starts = existing.get("starts_at")
        patch["rescheduled_from"] = (
            raw_starts
            if isinstance(raw_starts, str)
            else to_utc_iso(existing_start)
        )
    patch["updated_at"] = _now_iso()

    updated = client.patch(
        "/forum_topics",
        patch,
        params={"id": f"eq.{id}"},
        headers={"Prefer": "return=representation"},
    )
    row = _first_row(updated) or _first_row(
        client.get(
            "/forum_topics",
            params={"id": f"eq.{id}", "select": ADMIN_EVENT_SELECT},
        )
    )
    if row is not None and row.get("society_ref") is None and row.get("society_id"):
        row = _first_row(
            client.get(
                "/forum_topics",
                params={"id": f"eq.{id}", "select": ADMIN_EVENT_SELECT},
            )
        )
    elif row is not None and "author" not in row:
        row = _first_row(
            client.get(
                "/forum_topics",
                params={"id": f"eq.{id}", "select": ADMIN_EVENT_SELECT},
            )
        )
    _audit(
        client,
        "event.override",
        target_user_id=existing.get("author_id"),
        details={
            "event_id": str(id),
            "changed_fields": sorted(fields.keys()),
        },
    )
    return jsonify({"topic": serialize_admin_event(row or existing)})

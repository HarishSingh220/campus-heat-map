"""Public societies, follow, claim, analytics and calendar endpoints."""

import csv
import io
import re
from datetime import datetime, timezone

from flask import Blueprint, Response, g, jsonify

from ..auth import require_user
from ..errors import ApiError
from ..extensions import WRITE_RATE_LIMIT, limiter
from ..ics import build_feed_calendar
from ..schemas import (
    PaginationParams,
    SocietyClaimCreate,
    SocietyFollowUpdate,
    parse_body,
    parse_query,
)
from ..serializers import serialize_society_public
from ..supabase import get_client
from ..topics import (
    MANAGER_ROLES,
    TOPIC_SELECT,
    enrich_and_serialize_topics,
    to_utc_iso,
)

bp = Blueprint("societies", __name__)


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


def _follow_summaries(client, society_ids):
    ids = []
    seen = set()
    for value in society_ids or []:
        if value is None:
            continue
        key = str(value)
        if key in seen:
            continue
        seen.add(key)
        ids.append(key)
    if not ids:
        return {}
    result = client.post(
        "/rpc/society_follow_summaries", {"p_society_ids": ids}
    )
    grouped = {}
    for row in _rows(result):
        if row.get("society_id") is not None:
            grouped[str(row["society_id"]).lower()] = row
    return grouped


def _caller_society_context(client, user_id):
    memberships = {}
    for row in _rows(
        client.get(
            "/society_members",
            params={"user_id": f"eq.{user_id}", "select": "society_id,role"},
        )
    ):
        if row.get("society_id") is not None:
            memberships[str(row["society_id"]).lower()] = row.get("role")
    claims = {}
    rows = _rows(
        client.get(
            "/society_claims",
            params={
                "user_id": f"eq.{user_id}",
                "select": "society_id,status,created_at",
                "order": "created_at.desc",
            },
        )
    )
    for row in rows:
        if row.get("society_id") is None:
            continue
        key = str(row["society_id"]).lower()
        if key not in claims:
            claims[key] = row.get("status")
    return memberships, claims


def _serialize_society(row, follow_row, memberships, claims):
    key = str(row.get("id")).lower()
    follow = follow_row if isinstance(follow_row, dict) else {}
    return serialize_society_public(
        row,
        follower_count=int(follow.get("follower_count") or 0),
        following=bool(follow.get("following", False)),
        membership_role=memberships.get(key),
        my_claim_status=claims.get(key),
    )


def _find_by_slug(client, slug):
    row = _first_row(
        client.get(
            "/societies",
            params={"slug": f"eq.{slug}", "select": "*"},
        )
    )
    if row is None:
        raise ApiError("society_not_found", "Society not found.", 404)
    return row


def _serialize_society_events(client, rows):
    if not rows:
        return []
    return enrich_and_serialize_topics(client, rows, g.user_id)


@bp.get("/api/societies")
@require_user
def list_societies():
    page = parse_query(PaginationParams)
    client = get_client()
    rows = _rows(
        client.get(
            "/societies",
            params={"select": "*", "order": "name.asc"},
        )
    )
    rows.sort(
        key=lambda row: (
            row.get("verified_at") is None,
            str(row.get("name") or "").lower(),
            str(row.get("id") or ""),
        )
    )
    total = len(rows)
    page_rows = rows[page.offset : page.offset + page.limit]
    summaries = _follow_summaries(client, [row.get("id") for row in page_rows])
    memberships, claims = _caller_society_context(client, g.user_id)
    items = [
        _serialize_society(
            row,
            summaries.get(str(row.get("id")).lower()),
            memberships,
            claims,
        )
        for row in page_rows
    ]
    return jsonify({"items": items, "total": total})


def _cohosted_topic_ids(client, society_id):
    ids = []
    seen = set()
    for row in _rows(
        client.get(
            "/event_cohosts",
            params={"society_id": f"eq.{society_id}", "select": "topic_id"},
        )
    ):
        topic_id = row.get("topic_id")
        if topic_id is None:
            continue
        key = str(topic_id).lower()
        if key in seen:
            continue
        seen.add(key)
        ids.append(str(topic_id))
    return ids


def _merge_topic_rows(primary, cohosted):
    merged = []
    seen = set()
    for row in list(primary or []) + list(cohosted or []):
        if not isinstance(row, dict) or row.get("id") is None:
            continue
        key = str(row["id"]).lower()
        if key in seen:
            continue
        seen.add(key)
        merged.append(row)
    return merged


def _upcoming_for_society(client, society_id, cohost_ids, now_iso, limit):
    """Upcoming primary + co-hosted events, starts_at ascending."""
    range_header = {"Range": f"0-{max(1, limit) - 1}"}
    primary = _rows(
        client.get(
            "/forum_topics",
            params={
                "society_id": f"eq.{society_id}",
                "status": "in.(published,rescheduled)",
                "ends_at": f"gt.{now_iso}",
                "select": TOPIC_SELECT,
                "order": "starts_at.asc",
            },
            headers=range_header,
        )
    )
    cohosted = []
    if cohost_ids:
        cohosted = _rows(
            client.get(
                "/forum_topics",
                params={
                    "id": "in.(" + ",".join(cohost_ids) + ")",
                    "status": "in.(published,rescheduled)",
                    "ends_at": f"gt.{now_iso}",
                    "select": TOPIC_SELECT,
                    "order": "starts_at.asc",
                },
                headers=range_header,
            )
        )
    upcoming = [
        item
        for item in _merge_topic_rows(primary, cohosted)
        if item.get("status") in ("published", "rescheduled")
    ]
    upcoming.sort(key=lambda row: str(row.get("starts_at") or ""))
    return upcoming[:limit]


def _past_for_society(client, society_id, cohost_ids, now_iso, limit):
    """Past/cancelled/completed primary + co-hosted events, newest first."""
    primary = _rows(
        client.get(
            "/forum_topics",
            params={
                "society_id": f"eq.{society_id}",
                "or": f"(ends_at.lte.{now_iso},status.in.(cancelled,completed))",
                "select": TOPIC_SELECT,
                "order": "ends_at.desc",
            },
            headers={"Range": "0-19"},
        )
    )
    cohosted = []
    if cohost_ids:
        cohosted = _rows(
            client.get(
                "/forum_topics",
                params={
                    "id": "in.(" + ",".join(cohost_ids) + ")",
                    "or": f"(ends_at.lte.{now_iso},status.in.(cancelled,completed))",
                    "select": TOPIC_SELECT,
                    "order": "ends_at.desc",
                },
                headers={"Range": "0-19"},
            )
        )
    past = [
        item
        for item in _merge_topic_rows(primary, cohosted)
        if item.get("status") != "draft"
    ]
    past.sort(key=lambda row: str(row.get("ends_at") or ""), reverse=True)
    return past[:limit]


def _society_event_lists(client, society_id, now):
    """Return (upcoming_rows, past_rows) for primary and co-hosted events."""
    cohost_ids = _cohosted_topic_ids(client, society_id)
    now_iso = to_utc_iso(now)
    return (
        _upcoming_for_society(client, society_id, cohost_ids, now_iso, 20),
        _past_for_society(client, society_id, cohost_ids, now_iso, 20),
    )


@bp.get("/api/societies/<slug>")
@require_user
def get_society(slug):
    client = get_client()
    row = _find_by_slug(client, slug)
    summaries = _follow_summaries(client, [row.get("id")])
    memberships, claims = _caller_society_context(client, g.user_id)
    society = _serialize_society(
        row, summaries.get(str(row.get("id")).lower()), memberships, claims
    )

    now = datetime.now(timezone.utc)
    upcoming, past = _society_event_lists(client, row.get("id"), now)
    return jsonify(
        {
            "society": society,
            "upcoming_events": _serialize_society_events(client, upcoming),
            "past_events": _serialize_society_events(client, past),
        }
    )


def _require_society_manager(client, row):
    memberships, _ = _caller_society_context(client, g.user_id)
    role = memberships.get(str(row.get("id")).lower())
    if role not in MANAGER_ROLES:
        raise ApiError(
            "forbidden",
            "You do not have permission to perform this action.",
            403,
        )


@bp.get("/api/societies/<slug>/analytics")
@require_user
def society_analytics(slug):
    client = get_client()
    row = _find_by_slug(client, slug)
    _require_society_manager(client, row)
    result = client.post(
        "/rpc/society_analytics",
        {"p_society_id": str(row.get("id"))},
    )
    analytics = result
    if isinstance(result, list):
        analytics = _first_row(result)
    if isinstance(analytics, dict) and "society_analytics" in analytics:
        analytics = analytics.get("society_analytics")
    if not isinstance(analytics, dict):
        raise ApiError("internal_error", "An unexpected error occurred.", 500)
    return jsonify({"analytics": analytics})


def _csv_number(value):
    if value is None:
        return ""
    if isinstance(value, float):
        return f"{value:.4f}".rstrip("0").rstrip(".") if value != 0 else "0"
    return str(value)


_CSV_FORMULA_PREFIXES = ("=", "+", "-", "@", "\t", "\r", "\n")


def _csv_text(value):
    """Neutralize spreadsheet formula injection in user-supplied text cells."""
    if value is None:
        return ""
    text = str(value)
    if text.startswith(_CSV_FORMULA_PREFIXES):
        return "'" + text
    return text


def _safe_filename_slug(row, fallback):
    raw = str(row.get("slug") or fallback or "")
    cleaned = re.sub(r"[^a-z0-9-]", "", raw.lower())
    return cleaned or "society"


@bp.get("/api/societies/<slug>/analytics.csv")
@require_user
def society_analytics_csv(slug):
    client = get_client()
    row = _find_by_slug(client, slug)
    _require_society_manager(client, row)
    result = client.post(
        "/rpc/society_analytics",
        {"p_society_id": str(row.get("id"))},
    )
    analytics = result
    if isinstance(result, list):
        analytics = _first_row(result)
    if isinstance(analytics, dict) and "society_analytics" in analytics:
        analytics = analytics.get("society_analytics")
    if not isinstance(analytics, dict):
        raise ApiError("internal_error", "An unexpected error occurred.", 500)

    buffer = io.StringIO()
    writer = csv.writer(buffer, lineterminator="\r\n")
    writer.writerow(
        [
            "event_name",
            "starts_at",
            "ends_at",
            "status",
            "views",
            "saves",
            "going",
            "interested",
            "waitlisted",
            "checkins",
            "attendance_rate",
            "rating_average",
            "rating_count",
        ]
    )
    for event in analytics.get("events") or []:
        if not isinstance(event, dict):
            continue
        writer.writerow(
            [
                _csv_text(event.get("event_name")),
                _csv_text(event.get("starts_at")),
                _csv_text(event.get("ends_at")),
                _csv_text(event.get("status")),
                _csv_number(event.get("view_count")),
                _csv_number(event.get("save_count")),
                _csv_number(event.get("going_count")),
                _csv_number(event.get("interested_count")),
                _csv_number(event.get("waitlisted_count")),
                _csv_number(event.get("checkin_count")),
                _csv_number(event.get("attendance_rate")),
                _csv_number(event.get("average_rating")),
                _csv_number(event.get("rating_count")),
            ]
        )
    response = Response(
        buffer.getvalue(), status=200, content_type="text/csv; charset=utf-8"
    )
    safe_slug = _safe_filename_slug(row, slug)
    response.headers["Content-Disposition"] = (
        f'attachment; filename="{safe_slug}-analytics.csv"'
    )
    response.headers["Cache-Control"] = "private, no-store"
    return response


@bp.get("/api/societies/<slug>/calendar.ics")
@require_user
def society_calendar(slug):
    client = get_client()
    row = _find_by_slug(client, slug)
    now = datetime.now(timezone.utc)
    cohost_ids = _cohosted_topic_ids(client, row.get("id"))
    events = _upcoming_for_society(
        client, row.get("id"), cohost_ids, to_utc_iso(now), 200
    )
    body = build_feed_calendar(events, row.get("name"), now=now)
    response = Response(
        body, status=200, content_type="text/calendar; charset=utf-8"
    )
    safe_slug = _safe_filename_slug(row, slug)
    response.headers["Content-Disposition"] = (
        f'attachment; filename="{safe_slug}.ics"'
    )
    response.headers["Cache-Control"] = "private, no-store"
    return response


@bp.put("/api/societies/<slug>/follow")
@limiter.limit(WRITE_RATE_LIMIT)
@require_user
def follow_society(slug):
    body = parse_body(SocietyFollowUpdate)
    client = get_client()
    row = _find_by_slug(client, slug)
    try:
        result = client.post(
            "/rpc/set_society_follow",
            {
                "p_society_id": str(row.get("id")),
                "p_follow": body.following,
            },
        )
    except ApiError as exc:
        if exc.code == "society_not_found" or exc.status == 404:
            raise ApiError(
                "society_not_found",
                "Only verified societies can be followed.",
                404,
            ) from exc
        raise
    data = result if isinstance(result, dict) else _first_row(result)
    if not isinstance(data, dict):
        raise ApiError("internal_error", "An unexpected error occurred.", 500)
    return jsonify(
        {
            "following": bool(data.get("following", body.following)),
            "follower_count": int(data.get("follower_count") or 0),
        }
    )


@bp.post("/api/societies/<slug>/claims")
@limiter.limit(WRITE_RATE_LIMIT)
@require_user
def create_society_claim(slug):
    body = parse_body(SocietyClaimCreate)
    client = get_client()
    row = _find_by_slug(client, slug)
    society_id = str(row.get("id"))

    memberships = _rows(
        client.get(
            "/society_members",
            params={
                "society_id": f"eq.{society_id}",
                "user_id": f"eq.{g.user_id}",
                "select": "role",
            },
        )
    )
    if any(item.get("role") in ("owner", "editor", "viewer") for item in memberships):
        raise ApiError(
            "already_manager", "You already manage this society.", 409
        )
    pending = _rows(
        client.get(
            "/society_claims",
            params={
                "society_id": f"eq.{society_id}",
                "user_id": f"eq.{g.user_id}",
                "status": "eq.pending",
                "select": "id",
            },
        )
    )
    if pending:
        raise ApiError(
            "claim_pending",
            "You already have a pending claim for this society.",
            409,
        )

    payload = {
        "society_id": society_id,
        "user_id": g.user_id,
        "message": body.message,
        "status": "pending",
    }
    try:
        inserted = client.post(
            "/society_claims",
            payload,
            headers={"Prefer": "return=representation"},
        )
    except ApiError as exc:
        if exc.status == 409 or exc.code == "conflict":
            raise ApiError(
                "claim_pending",
                "You already have a pending claim for this society.",
                409,
            ) from exc
        raise
    claim = _first_row(inserted)
    if claim is None or claim.get("id") is None:
        raise ApiError("internal_error", "An unexpected error occurred.", 500)
    return (
        jsonify(
            {
                "claim": {
                    "id": str(claim.get("id")),
                    "society_id": str(claim.get("society_id")),
                    "user_id": str(claim.get("user_id")),
                    "message": claim.get("message"),
                    "status": claim.get("status"),
                    "created_at": claim.get("created_at"),
                }
            }
        ),
        201,
    )

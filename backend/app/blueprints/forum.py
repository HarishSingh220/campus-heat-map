"""Campus events forum endpoints."""

import uuid
from datetime import datetime, timedelta, timezone

from flask import Blueprint, Response, g, jsonify

from ..auth import require_user
from ..errors import ApiError
from ..extensions import WRITE_RATE_LIMIT, limiter
from ..ics import build_event_calendar
from ..reactions import fetch_reaction_summaries
from ..schemas import (
    CommentCreate,
    RsvpUpdate,
    TopicCreate,
    TopicListQuery,
    TopicUpdate,
    parse_body,
    parse_query,
    validate_reaction_emoji,
)
from ..serializers import (
    normalize_rsvp,
    serialize_comment,
    serialize_topic,
    summarize_reactions,
)
from ..supabase import get_client
from ..topics import (
    MANAGER_ROLES,
    TOPIC_SELECT,
    enrich_and_serialize_topics,
    fetch_cohosts,
    fetch_manager_roles,
    parse_iso_datetime,
    to_utc_iso,
)

bp = Blueprint("forum", __name__)

COMMENT_SELECT = "*,author:profiles(id,display_name,avatar_url,is_verified)"


def _first_row(data):
    if isinstance(data, list):
        return data[0] if data and isinstance(data[0], dict) else None
    if isinstance(data, dict):
        return data
    return None


def _is_owner(author_id, user_id) -> bool:
    if author_id is None or user_id is None:
        return False
    return str(author_id).lower() == str(user_id).lower()


def _parse_total_from_headers(headers, fallback: int) -> int:
    raw = None
    if headers:
        for key in ("Content-Range", "content-range"):
            try:
                raw = headers.get(key)
            except AttributeError:
                raw = None
            if raw:
                break
    if not raw:
        return fallback
    total_part = str(raw).rsplit("/", 1)[-1].strip()
    if total_part.isdigit():
        return int(total_part)
    return fallback


def _require_topic_exists(client, topic_id) -> None:
    rows = client.get(
        "/forum_topics",
        params={"id": f"eq.{topic_id}", "select": "id"},
    )
    if _first_row(rows) is None:
        raise ApiError("not_found", "Topic not found.", 404)


def _reaction_summaries(client, topic_id):
    rpc_rows = fetch_reaction_summaries(client, [topic_id])
    summaries, _ = summarize_reactions(rpc_rows, topic_id)
    return summaries


def _serialize_one_topic(client, row):
    items = enrich_and_serialize_topics(client, [row], g.user_id)
    if not items:
        raise ApiError("internal_error", "An unexpected error occurred.", 500)
    return items[0]


@bp.get("/api/forum/topics")
@require_user
def list_topics():
    page = parse_query(TopicListQuery)
    client = get_client()
    headers = {
        "Prefer": "count=exact",
        "Range": f"{page.offset}-{page.offset + page.limit - 1}",
    }
    params = {"select": TOPIC_SELECT}
    if page.view == "upcoming":
        params["status"] = "in.(published,rescheduled)"
        params["ends_at"] = f"gt.{datetime.now(timezone.utc).isoformat()}"
        params["order"] = "starts_at.asc"
    elif page.view == "past":
        now = datetime.now(timezone.utc).isoformat()
        params["or"] = f"(ends_at.lte.{now},status.in.(cancelled,completed))"
        params["order"] = "ends_at.desc"
    else:
        params["order"] = "created_at.desc"
    data, response_headers = client.get(
        "/forum_topics",
        params=params,
        headers=headers,
        with_headers=True,
    )
    rows = data if isinstance(data, list) else []
    topic_rows = [row for row in rows if isinstance(row, dict)]
    total = _parse_total_from_headers(response_headers, len(rows))
    items = enrich_and_serialize_topics(client, topic_rows, g.user_id)
    return jsonify({"items": items, "total": total})


@bp.post("/api/forum/topics")
@limiter.limit(WRITE_RATE_LIMIT)
@require_user
def create_topic():
    body = parse_body(TopicCreate)
    client = get_client()

    stored_society = body.society
    if body.society_id is not None:
        society_id = str(body.society_id)
        societies = client.get(
            "/societies",
            params={
                "id": f"eq.{society_id}",
                "select": "id,name,slug,verified_at",
            },
        )
        society = _first_row(societies)
        if society is None:
            raise ApiError("society_not_found", "Society not found.", 404)
        memberships = client.get(
            "/society_members",
            params={
                "society_id": f"eq.{society_id}",
                "user_id": f"eq.{g.user_id}",
                "select": "role",
            },
        )
        member_rows = memberships if isinstance(memberships, list) else []
        if not any(
            isinstance(row, dict) and row.get("role") in MANAGER_ROLES
            for row in member_rows
        ):
            raise ApiError(
                "forbidden",
                "Only society owners and editors can post for this society.",
                403,
            )
        if not stored_society:
            stored_society = society.get("name")
    else:
        profiles = client.get(
            "/profiles",
            params={"id": f"eq.{g.user_id}", "select": "id,is_verified"},
        )
        profile = _first_row(profiles)
        if profile is None or not profile.get("is_verified"):
            raise ApiError(
                "not_verified",
                "Only verified accounts can create topics.",
                403,
            )

    now = datetime.now(timezone.utc)
    if body.ends_at <= now:
        raise ApiError(
            "event_ended",
            "Events that have already ended cannot be posted.",
            409,
        )

    location = body.location
    payload = {
        "author_id": g.user_id,
        "event_name": body.event_name,
        "description": body.description,
        "host": body.host,
        "society": stored_society,
        "society_id": str(body.society_id) if body.society_id else None,
        "location_name": location.name,
        "location_lat": location.lat,
        "location_lng": location.lng,
        "location_place_id": location.place_id,
        "starts_at": to_utc_iso(body.starts_at),
        "ends_at": to_utc_iso(body.ends_at),
        "all_day": body.all_day,
        "timezone": body.timezone,
        "status": body.status,
        "capacity": body.capacity,
        "waitlist_enabled": body.waitlist_enabled,
    }

    recurrence = body.recurrence
    if recurrence is not None and body.society_id is None:
        raise ApiError(
            "validation_error",
            "recurrence: recurrence is only allowed for society events.",
            422,
        )

    if recurrence is not None:
        series_id = str(uuid.uuid4())
        payloads = []
        for index in range(recurrence.count):
            occurrence = dict(payload)
            occurrence["starts_at"] = to_utc_iso(
                body.starts_at + timedelta(days=7 * index)
            )
            occurrence["ends_at"] = to_utc_iso(
                body.ends_at + timedelta(days=7 * index)
            )
            occurrence["series_id"] = series_id
            occurrence["series_index"] = index
            payloads.append(occurrence)
        inserted = client.post(
            "/forum_topics",
            payloads,
            headers={"Prefer": "return=representation"},
        )
        created_rows = (
            [row for row in inserted if isinstance(row, dict)]
            if isinstance(inserted, list)
            else ([inserted] if isinstance(inserted, dict) else [])
        )
        created_rows.sort(
            key=lambda row: (
                int(row.get("series_index") or 0),
                str(row.get("id")),
            )
        )
    else:
        inserted = client.post(
            "/forum_topics",
            payload,
            headers={"Prefer": "return=representation"},
        )
        created_row = _first_row(inserted)
        created_rows = [created_row] if created_row is not None else []

    if not created_rows or any(row.get("id") is None for row in created_rows):
        raise ApiError("internal_error", "An unexpected error occurred.", 500)

    ids = ",".join(str(row["id"]) for row in created_rows)
    fetched = client.get(
        "/forum_topics",
        params={"id": f"in.({ids})", "select": TOPIC_SELECT},
    )
    topic_rows = [
        row for row in (fetched if isinstance(fetched, list) else []) if isinstance(row, dict)
    ]
    order = {str(row["id"]): index for index, row in enumerate(created_rows)}
    topic_rows.sort(key=lambda row: order.get(str(row.get("id")), 0))
    if not topic_rows:
        raise ApiError("internal_error", "An unexpected error occurred.", 500)
    serialized = enrich_and_serialize_topics(client, topic_rows, g.user_id)
    return jsonify({"topic": serialized[0], "series": serialized}), 201


@bp.get("/api/forum/topics/<uuid:id>")
@require_user
def get_topic(id):
    client = get_client()
    rows = client.get(
        "/forum_topics",
        params={"id": f"eq.{id}", "select": TOPIC_SELECT},
    )
    topic_row = _first_row(rows)
    if topic_row is None:
        raise ApiError("not_found", "Topic not found.", 404)

    try:
        client.post("/rpc/record_topic_view", {"p_topic_id": str(id)})
    except Exception:
        # View counts are best-effort and must never block reading a topic.
        pass

    comments = client.get(
        "/forum_comments",
        params={
            "topic_id": f"eq.{id}",
            "select": COMMENT_SELECT,
            "order": "created_at.asc",
        },
    )
    comment_items = [
        serialize_comment(row)
        for row in (comments if isinstance(comments, list) else [])
        if isinstance(row, dict)
    ]
    return jsonify(
        {
            "topic": _serialize_one_topic(client, topic_row),
            "comments": comment_items,
        }
    )


@bp.patch("/api/forum/topics/<uuid:id>")
@limiter.limit(WRITE_RATE_LIMIT)
@require_user
def update_topic(id):
    body = parse_body(TopicUpdate)
    client = get_client()
    rows = client.get(
        "/forum_topics",
        params={"id": f"eq.{id}", "select": "*"},
    )
    existing = _first_row(rows)
    if existing is None:
        raise ApiError("not_found", "Topic not found.", 404)

    existing_sid = existing.get("society_id")
    is_author = _is_owner(existing.get("author_id"), g.user_id)
    if existing_sid is None:
        if not is_author:
            raise ApiError("forbidden", "You can only edit your own topics.", 403)
    else:
        manager_roles = fetch_manager_roles(client, g.user_id)
        is_primary_manager = (
            manager_roles.get(str(existing_sid).lower()) in MANAGER_ROLES
        )
        cohost_ids = [
            ref.get("id")
            for ref in fetch_cohosts(client, [existing.get("id")]).get(
                str(existing.get("id")).lower(), []
            )
        ]
        is_cohost_manager = any(
            manager_roles.get(str(cohost_id).lower()) in MANAGER_ROLES
            for cohost_id in cohost_ids
        )
        if not is_primary_manager and not is_cohost_manager:
            raise ApiError(
                "forbidden",
                "Only society owners and editors can edit this topic.",
                403,
            )

    fields = body.model_dump(exclude_unset=True)
    if "society_id" in fields:
        provided_sid = fields.pop("society_id")
        provided_key = str(provided_sid).lower() if provided_sid else None
        existing_key = str(existing_sid).lower() if existing_sid else None
        if provided_key != existing_key:
            raise ApiError(
                "validation_error",
                "society_id: Society cannot be changed.",
                422,
            )

    now = datetime.now(timezone.utc)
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

    existing_status = existing.get("status") or "published"
    final_status = fields.get("status", existing_status)
    existing_reason = existing.get("cancelled_reason")
    if final_status == "cancelled":
        reason = fields.get("cancelled_reason", existing_reason)
        if not reason:
            raise ApiError(
                "validation_error",
                "cancelled_reason: A reason is required when cancelling an event.",
                422,
            )
        final_reason = reason
    else:
        if "cancelled_reason" in fields and fields.get("cancelled_reason"):
            raise ApiError(
                "validation_error",
                "cancelled_reason: Only cancelled events can have a cancellation reason.",
                422,
            )
        final_reason = None

    if existing_end is not None and existing_end <= now and final_status not in (
        "cancelled",
        "completed",
    ):
        raise ApiError(
            "event_ended",
            "Events that have already ended cannot be edited.",
            409,
        )
    if final_status not in ("cancelled", "completed") and final_end <= now:
        raise ApiError(
            "event_ended",
            "Events that have already ended cannot be edited.",
            409,
        )
    if final_end <= final_start:
        raise ApiError(
            "validation_error",
            "ends_at: ends_at must be after starts_at.",
            422,
        )

    patch = {}
    for key, value in fields.items():
        if key in ("starts_at", "ends_at") and isinstance(value, datetime):
            patch[key] = to_utc_iso(value)
        else:
            patch[key] = value

    schedule_changed = (
        (
            "starts_at" in fields
            and existing_start is not None
            and final_start != existing_start
        )
        or (
            "ends_at" in fields
            and existing_end is not None
            and final_end != existing_end
        )
    )
    if schedule_changed and final_status not in ("cancelled", "completed"):
        if final_status in ("published", "rescheduled"):
            raw_starts = existing.get("starts_at")
            patch["rescheduled_from"] = (
                raw_starts
                if isinstance(raw_starts, str)
                else to_utc_iso(existing_start)
            )
            if "status" not in fields:
                final_status = "rescheduled"

    if final_status != existing_status or "status" in fields:
        patch["status"] = final_status
    if final_reason != existing_reason or "cancelled_reason" in fields:
        patch["cancelled_reason"] = final_reason

    if patch:
        updated = client.patch(
            "/forum_topics",
            patch,
            params={"id": f"eq.{id}"},
            headers={"Prefer": "return=representation"},
        )
        if isinstance(updated, list) and len(updated) == 0:
            raise ApiError(
                "forbidden",
                "You do not have permission to update this topic.",
                403,
            )

    fetched = client.get(
        "/forum_topics",
        params={"id": f"eq.{id}", "select": TOPIC_SELECT},
    )
    topic_row = _first_row(fetched)
    if topic_row is None:
        raise ApiError("not_found", "Topic not found.", 404)
    return jsonify({"topic": _serialize_one_topic(client, topic_row)})


@bp.delete("/api/forum/topics/<uuid:id>")
@limiter.limit(WRITE_RATE_LIMIT)
@require_user
def delete_topic(id):
    client = get_client()
    rows = client.get(
        "/forum_topics",
        params={"id": f"eq.{id}", "select": "id,author_id"},
    )
    existing = _first_row(rows)
    if existing is None:
        raise ApiError("not_found", "Topic not found.", 404)
    if not _is_owner(existing.get("author_id"), g.user_id):
        raise ApiError("forbidden", "You can only delete your own topics.", 403)

    deleted = client.delete(
        "/forum_topics",
        params={"id": f"eq.{id}", "author_id": f"eq.{g.user_id}"},
        headers={"Prefer": "return=representation"},
    )
    if isinstance(deleted, list) and len(deleted) == 0:
        raise ApiError("forbidden", "You can only delete your own topics.", 403)
    return "", 204


@bp.post("/api/forum/topics/<uuid:id>/comments")
@limiter.limit(WRITE_RATE_LIMIT)
@require_user
def create_comment(id):
    body = parse_body(CommentCreate)
    client = get_client()
    _require_topic_exists(client, id)

    payload = {
        "topic_id": str(id),
        "author_id": g.user_id,
        "body": body.body,
    }
    inserted = client.post(
        "/forum_comments",
        payload,
        headers={"Prefer": "return=representation"},
    )
    created_row = _first_row(inserted)
    if created_row is None or created_row.get("id") is None:
        raise ApiError("internal_error", "An unexpected error occurred.", 500)

    fetched = client.get(
        "/forum_comments",
        params={"id": f"eq.{created_row['id']}", "select": COMMENT_SELECT},
    )
    comment_row = _first_row(fetched)
    if comment_row is None:
        raise ApiError("internal_error", "An unexpected error occurred.", 500)
    return jsonify({"comment": serialize_comment(comment_row)}), 201


@bp.delete("/api/forum/comments/<uuid:id>")
@limiter.limit(WRITE_RATE_LIMIT)
@require_user
def delete_comment(id):
    client = get_client()
    rows = client.get(
        "/forum_comments",
        params={"id": f"eq.{id}", "select": "id,author_id"},
    )
    existing = _first_row(rows)
    if existing is None:
        raise ApiError("not_found", "Comment not found.", 404)
    if not _is_owner(existing.get("author_id"), g.user_id):
        raise ApiError("forbidden", "You can only delete your own comments.", 403)

    deleted = client.delete(
        "/forum_comments",
        params={"id": f"eq.{id}", "author_id": f"eq.{g.user_id}"},
        headers={"Prefer": "return=representation"},
    )
    if isinstance(deleted, list) and len(deleted) == 0:
        raise ApiError("forbidden", "You can only delete your own comments.", 403)
    return "", 204


@bp.put("/api/forum/topics/<uuid:id>/reactions/<emoji>")
@limiter.limit(WRITE_RATE_LIMIT)
@require_user
def add_reaction(id, emoji):
    emoji = validate_reaction_emoji(emoji)
    client = get_client()
    _require_topic_exists(client, id)

    payload = {
        "topic_id": str(id),
        "user_id": g.user_id,
        "emoji": emoji,
    }
    try:
        client.post(
            "/forum_reactions",
            payload,
            headers={"Prefer": "resolution=ignore-duplicates,return=minimal"},
        )
    except ApiError as exc:
        if exc.status != 409 and exc.code != "conflict":
            raise

    return jsonify({"reactions": _reaction_summaries(client, id)})


@bp.delete("/api/forum/topics/<uuid:id>/reactions/<emoji>")
@limiter.limit(WRITE_RATE_LIMIT)
@require_user
def remove_reaction(id, emoji):
    emoji = validate_reaction_emoji(emoji)
    client = get_client()
    _require_topic_exists(client, id)

    client.delete(
        "/forum_reactions",
        params={
            "topic_id": f"eq.{id}",
            "user_id": f"eq.{g.user_id}",
            "emoji": f"eq.{emoji}",
        },
    )
    return jsonify({"reactions": _reaction_summaries(client, id)})


def _rsvp_rpc_result(result):
    row = _first_row(result)
    if row is None:
        raise ApiError("internal_error", "An unexpected error occurred.", 500)
    return normalize_rsvp(row)


@bp.put("/api/forum/topics/<uuid:id>/rsvp")
@limiter.limit(WRITE_RATE_LIMIT)
@require_user
def set_rsvp(id):
    body = parse_body(RsvpUpdate)
    client = get_client()
    result = client.post(
        "/rpc/set_event_rsvp",
        {"p_topic_id": str(id), "p_status": body.status},
    )
    return jsonify({"rsvp": _rsvp_rpc_result(result)})


@bp.delete("/api/forum/topics/<uuid:id>/rsvp")
@limiter.limit(WRITE_RATE_LIMIT)
@require_user
def clear_rsvp(id):
    client = get_client()
    result = client.post(
        "/rpc/clear_event_rsvp",
        {"p_topic_id": str(id)},
    )
    return jsonify({"rsvp": _rsvp_rpc_result(result)})


@bp.get("/api/forum/topics/<uuid:id>/attendees")
@require_user
def list_attendees(id):
    client = get_client()
    exists = client.get(
        "/forum_topics",
        params={"id": f"eq.{id}", "select": "id"},
    )
    if _first_row(exists) is None:
        raise ApiError("topic_not_found", "Topic not found.", 404)
    result = client.post(
        "/rpc/event_attendees",
        {"p_topic_id": str(id)},
    )
    rows = result if isinstance(result, list) else ([result] if isinstance(result, dict) else [])
    items = []
    for row in rows:
        if not isinstance(row, dict):
            continue
        user_id = row.get("user_id", row.get("id"))
        created_at = row.get("created_at")
        if hasattr(created_at, "isoformat"):
            created_at = created_at.isoformat()
        checked_in_at = row.get("checked_in_at")
        if hasattr(checked_in_at, "isoformat"):
            checked_in_at = checked_in_at.isoformat()
        items.append(
            {
                "user": {
                    "id": str(user_id) if user_id is not None else None,
                    "display_name": row.get("display_name"),
                    "avatar_url": row.get("avatar_url"),
                    "is_verified": bool(row.get("is_verified", False)),
                },
                "status": row.get("status"),
                "waitlisted": bool(row.get("waitlisted", False)),
                "checked_in": bool(row.get("checked_in", False)),
                "checked_in_at": checked_in_at,
                "created_at": created_at,
            }
        )
    return jsonify({"items": items, "total": len(items)})


@bp.get("/api/forum/topics/<uuid:id>/calendar.ics")
@require_user
def topic_calendar(id):
    client = get_client()
    rows = client.get(
        "/forum_topics",
        params={"id": f"eq.{id}", "select": TOPIC_SELECT},
    )
    row = _first_row(rows)
    if row is None:
        raise ApiError("not_found", "Topic not found.", 404)
    body = build_event_calendar(row)
    response = Response(body, status=200, content_type="text/calendar; charset=utf-8")
    response.headers["Content-Disposition"] = f'attachment; filename="event-{id}.ics"'
    response.headers["Cache-Control"] = "private, no-store"
    return response

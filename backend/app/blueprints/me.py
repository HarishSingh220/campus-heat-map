"""Current-user profile and reaction history endpoints."""

from datetime import datetime, timezone

from flask import Blueprint, g, jsonify

from ..auth import require_user
from ..errors import ApiError
from ..extensions import WRITE_RATE_LIMIT, limiter
from ..reactions import fetch_reaction_summaries, group_reaction_summaries
from ..schemas import (
    NotificationReadInput,
    PaginationParams,
    ProfileUpdate,
    parse_body,
    parse_query,
)
from ..serializers import serialize_topic, serialize_user
from ..supabase import get_client
from ..topics import (
    TOPIC_SELECT,
    enrich_and_serialize_topics,
    fetch_manager_roles,
    fetch_rsvp_summaries,
    group_rsvp_summaries,
    permissions_for_topic,
)

bp = Blueprint("me", __name__)

_PROFILE_SELECT = "id,display_name,avatar_url,bio,is_verified,reputation,created_at"


def _first_row(data):
    if isinstance(data, list):
        return data[0] if data and isinstance(data[0], dict) else None
    if isinstance(data, dict):
        return data
    return None


def _timestamp_key(value) -> datetime:
    minimum = datetime.min.replace(tzinfo=timezone.utc)
    if isinstance(value, datetime):
        parsed = value
    elif isinstance(value, str):
        try:
            parsed = datetime.fromisoformat(value.replace("Z", "+00:00"))
        except ValueError:
            return minimum
    else:
        return minimum
    if parsed.tzinfo is None:
        parsed = parsed.replace(tzinfo=timezone.utc)
    return parsed


@bp.get("/api/me")
@require_user
def get_me():
    client = get_client()
    rows = client.get(
        "/profiles",
        params={"id": f"eq.{g.user_id}", "select": _PROFILE_SELECT},
    )
    row = _first_row(rows)
    if row is None:
        raise ApiError("profile_not_found", "Profile not found.", 404)
    return jsonify({"user": serialize_user(row, g.user_email)})


@bp.patch("/api/me")
@limiter.limit(WRITE_RATE_LIMIT)
@require_user
def update_me():
    body = parse_body(ProfileUpdate)
    allowed_fields = {"display_name", "avatar_url", "bio"}
    updates = {
        key: value
        for key, value in body.model_dump(exclude_unset=True).items()
        if key in allowed_fields
    }

    client = get_client()
    updated = client.patch(
        "/profiles",
        updates,
        params={"id": f"eq.{g.user_id}"},
        headers={"Prefer": "return=representation"},
    )
    row = _first_row(updated)
    if row is None:
        raise ApiError("profile_not_found", "Profile not found.", 404)
    return jsonify({"user": serialize_user(row, g.user_email)})


@bp.get("/api/me/reactions")
@require_user
def list_my_reactions():
    page = parse_query(PaginationParams)
    client = get_client()
    rows = client.get(
        "/forum_reactions",
        params={
            "user_id": f"eq.{g.user_id}",
            "select": "topic_id,created_at",
            "order": "created_at.desc",
        },
    )
    if not isinstance(rows, list):
        rows = []

    latest_by_topic = {}
    for row in rows:
        if not isinstance(row, dict):
            continue
        topic_id = row.get("topic_id")
        if topic_id is None:
            continue
        topic_key = str(topic_id)
        created_at = row.get("created_at")
        previous = latest_by_topic.get(topic_key)
        if previous is None or _timestamp_key(created_at) > _timestamp_key(previous):
            latest_by_topic[topic_key] = created_at

    ordered = sorted(
        latest_by_topic.items(),
        key=lambda item: (_timestamp_key(item[1]), item[0]),
        reverse=True,
    )
    total = len(ordered)
    page_items = ordered[page.offset : page.offset + page.limit]

    items = []
    if page_items:
        ids = [topic_key for topic_key, _ in page_items]
        id_filter = "in.(" + ",".join(ids) + ")"
        topic_rows = client.get(
            "/forum_topics",
            params={"id": id_filter, "select": TOPIC_SELECT},
        )
        rpc_rows = fetch_reaction_summaries(client, ids)
        grouped = group_reaction_summaries(rpc_rows)
        manager_roles = fetch_manager_roles(client, g.user_id)
        rsvp_rows = fetch_rsvp_summaries(client, ids)
        rsvp_grouped = group_rsvp_summaries(rsvp_rows)
        by_id = {}
        if isinstance(topic_rows, list):
            for row in topic_rows:
                if isinstance(row, dict) and row.get("id") is not None:
                    by_id[str(row["id"])] = row
        for topic_key, reacted_at in page_items:
            topic_row = by_id.get(topic_key)
            if topic_row is None:
                continue
            topic = serialize_topic(
                topic_row,
                grouped.get(topic_key, []),
                rsvp=rsvp_grouped.get(topic_key),
                permissions=permissions_for_topic(
                    topic_row, g.user_id, manager_roles
                ),
            )
            created_at = reacted_at
            if hasattr(created_at, "isoformat"):
                created_at = created_at.isoformat()
            topic["reacted_at"] = created_at
            items.append(topic)

    return jsonify({"items": items, "total": total})


def _total_from_headers(headers, fallback: int) -> int:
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
    return int(total_part) if total_part.isdigit() else fallback


@bp.get("/api/me/saved-events")
@require_user
def list_my_saved_events():
    page = parse_query(PaginationParams)
    client = get_client()
    rows = client.get(
        "/event_saves",
        params={
            "user_id": f"eq.{g.user_id}",
            "select": "topic_id,created_at",
            "order": "created_at.desc",
        },
    )
    if not isinstance(rows, list):
        rows = []
    ordered = [
        row
        for row in rows
        if isinstance(row, dict) and row.get("topic_id") is not None
    ]
    total = len(ordered)
    page_rows = ordered[page.offset : page.offset + page.limit]
    ids = [str(row["topic_id"]) for row in page_rows]
    items = []
    if ids:
        topic_rows = client.get(
            "/forum_topics",
            params={"id": "in.(" + ",".join(ids) + ")", "select": TOPIC_SELECT},
        )
        topic_list = (
            [row for row in topic_rows if isinstance(row, dict)]
            if isinstance(topic_rows, list)
            else []
        )
        order = {topic_id: index for index, topic_id in enumerate(ids)}
        topic_list.sort(key=lambda row: order.get(str(row.get("id")), len(order)))
        items = enrich_and_serialize_topics(client, topic_list, g.user_id)
    return jsonify({"items": items, "total": total})


def _unread_notification_count(client) -> int:
    _, response_headers = client.get(
        "/notifications",
        params={
            "user_id": f"eq.{g.user_id}",
            "read_at": "is.null",
            "select": "id",
        },
        headers={"Prefer": "count=exact", "Range": "0-0"},
        with_headers=True,
    )
    return _total_from_headers(response_headers, 0)


@bp.get("/api/me/notifications")
@require_user
def list_my_notifications():
    page = parse_query(PaginationParams)
    client = get_client()
    try:
        client.post("/rpc/generate_event_reminders", {})
    except ApiError:
        # Reminder generation is best-effort; the inbox still loads.
        pass
    headers = {
        "Prefer": "count=exact",
        "Range": f"{page.offset}-{page.offset + page.limit - 1}",
    }
    data, response_headers = client.get(
        "/notifications",
        params={
            "user_id": f"eq.{g.user_id}",
            "select": "*",
            "order": "created_at.desc",
        },
        headers=headers,
        with_headers=True,
    )
    rows = [row for row in (data if isinstance(data, list) else []) if isinstance(row, dict)]
    total = _total_from_headers(response_headers, len(rows))

    topic_ids = sorted({str(row.get("topic_id")) for row in rows if row.get("topic_id")})
    society_ids = sorted(
        {str(row.get("society_id")) for row in rows if row.get("society_id")}
    )
    topics_by_id = {}
    if topic_ids:
        topic_rows = client.get(
            "/forum_topics",
            params={
                "id": "in.(" + ",".join(topic_ids) + ")",
                "select": "id,event_name,starts_at",
            },
        )
        for row in topic_rows if isinstance(topic_rows, list) else []:
            if isinstance(row, dict) and row.get("id") is not None:
                topics_by_id[str(row["id"]).lower()] = row
    societies_by_id = {}
    if society_ids:
        society_rows = client.get(
            "/societies",
            params={
                "id": "in.(" + ",".join(society_ids) + ")",
                "select": "id,name,slug",
            },
        )
        for row in society_rows if isinstance(society_rows, list) else []:
            if isinstance(row, dict) and row.get("id") is not None:
                societies_by_id[str(row["id"]).lower()] = row

    items = []
    for row in rows:
        topic = topics_by_id.get(str(row.get("topic_id")).lower(), {})
        society = societies_by_id.get(str(row.get("society_id")).lower(), {})
        starts_at = topic.get("starts_at")
        if hasattr(starts_at, "isoformat"):
            starts_at = starts_at.isoformat()
        created_at = row.get("created_at")
        if hasattr(created_at, "isoformat"):
            created_at = created_at.isoformat()
        read_at = row.get("read_at")
        if hasattr(read_at, "isoformat"):
            read_at = read_at.isoformat()
        items.append(
            {
                "id": str(row.get("id")),
                "kind": row.get("kind"),
                "topic_id": str(row.get("topic_id")) if row.get("topic_id") else None,
                "society_id": str(row.get("society_id")) if row.get("society_id") else None,
                "event_name": topic.get("event_name"),
                "society_name": society.get("name"),
                "society_slug": society.get("slug"),
                "starts_at": starts_at,
                "created_at": created_at,
                "read_at": read_at,
            }
        )
    return jsonify(
        {
            "items": items,
            "total": total,
            "unread_count": _unread_notification_count(client),
        }
    )


@bp.post("/api/me/notifications/read")
@limiter.limit(WRITE_RATE_LIMIT)
@require_user
def mark_notifications_read():
    body = parse_body(NotificationReadInput)
    client = get_client()
    now = datetime.now(timezone.utc).isoformat()
    if body.all is True:
        params = {
            "user_id": f"eq.{g.user_id}",
            "read_at": "is.null",
        }
    else:
        ids = [str(item) for item in (body.ids or [])]
        params = {
            "user_id": f"eq.{g.user_id}",
            "id": "in.(" + ",".join(ids) + ")",
            "read_at": "is.null",
        }
    client.patch(
        "/notifications",
        {"read_at": now},
        params=params,
        headers={"Prefer": "return=representation"},
    )
    return jsonify({"unread_count": _unread_notification_count(client)})

"""Current-user profile and reaction history endpoints."""

from datetime import datetime, timezone

from flask import Blueprint, g, jsonify

from ..auth import require_user
from ..errors import ApiError
from ..extensions import WRITE_RATE_LIMIT, limiter
from ..reactions import fetch_reaction_summaries, group_reaction_summaries
from ..schemas import PaginationParams, ProfileUpdate, parse_body, parse_query
from ..serializers import serialize_topic, serialize_user
from ..supabase import get_client
from ..topics import (
    TOPIC_SELECT,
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

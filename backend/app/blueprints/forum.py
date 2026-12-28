"""Campus events forum endpoints."""

from flask import Blueprint, g, jsonify

from ..auth import require_user
from ..errors import ApiError
from ..extensions import WRITE_RATE_LIMIT, limiter
from ..schemas import (
    CommentCreate,
    PaginationParams,
    TopicCreate,
    parse_body,
    parse_query,
    validate_reaction_emoji,
)
from ..reactions import fetch_reaction_summaries, group_reaction_summaries
from ..serializers import (
    serialize_comment,
    serialize_topic,
    summarize_reactions,
)
from ..supabase import get_client

bp = Blueprint("forum", __name__)

TOPIC_SELECT = (
    "*," 
    "author:profiles!forum_topics_author_id_fkey(id,display_name,avatar_url,is_verified),"
    "comments:forum_comments(count)"
)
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


@bp.get("/api/forum/topics")
@require_user
def list_topics():
    page = parse_query(PaginationParams)
    client = get_client()
    headers = {
        "Prefer": "count=exact",
        "Range": f"{page.offset}-{page.offset + page.limit - 1}",
    }
    data, response_headers = client.get(
        "/forum_topics",
        params={"select": TOPIC_SELECT, "order": "created_at.desc"},
        headers=headers,
        with_headers=True,
    )
    rows = data if isinstance(data, list) else []
    topic_rows = [row for row in rows if isinstance(row, dict)]
    total = _parse_total_from_headers(response_headers, len(rows))
    rpc_rows = fetch_reaction_summaries(
        client, [row.get("id") for row in topic_rows]
    )
    grouped = group_reaction_summaries(rpc_rows)
    items = [
        serialize_topic(row, grouped.get(str(row.get("id")), []))
        for row in topic_rows
    ]
    return jsonify({"items": items, "total": total})


@bp.post("/api/forum/topics")
@limiter.limit(WRITE_RATE_LIMIT)
@require_user
def create_topic():
    body = parse_body(TopicCreate)
    client = get_client()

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

    location = body.location
    payload = {
        "author_id": g.user_id,
        "event_name": body.event_name,
        "description": body.description,
        "host": body.host,
        "society": body.society,
        "location_name": location.name,
        "location_lat": location.lat,
        "location_lng": location.lng,
        "location_place_id": location.place_id,
    }
    inserted = client.post(
        "/forum_topics",
        payload,
        headers={"Prefer": "return=representation"},
    )
    created_row = _first_row(inserted)
    if created_row is None or created_row.get("id") is None:
        raise ApiError("internal_error", "An unexpected error occurred.", 500)

    fetched = client.get(
        "/forum_topics",
        params={"id": f"eq.{created_row['id']}", "select": TOPIC_SELECT},
    )
    topic_row = _first_row(fetched)
    if topic_row is None:
        raise ApiError("internal_error", "An unexpected error occurred.", 500)
    rpc_rows = fetch_reaction_summaries(client, [topic_row.get("id")])
    return (
        jsonify(
            {"topic": serialize_topic(topic_row, rpc_rows)}
        ),
        201,
    )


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
    rpc_rows = fetch_reaction_summaries(client, [topic_row.get("id")])
    return jsonify(
        {
            "topic": serialize_topic(topic_row, rpc_rows),
            "comments": comment_items,
        }
    )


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

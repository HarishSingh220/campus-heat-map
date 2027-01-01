"""Convert PostgREST rows into the public API shapes."""


def _iso(value):
    if value is None:
        return None
    if hasattr(value, "isoformat"):
        return value.isoformat()
    return value


def serialize_user(row: dict, email):
    return {
        "id": str(row.get("id")),
        "email": email,
        "display_name": row.get("display_name"),
        "avatar_url": row.get("avatar_url"),
        "bio": row.get("bio"),
        "is_verified": bool(row.get("is_verified", False)),
        "reputation": int(row.get("reputation") or 0),
        "created_at": _iso(row.get("created_at")),
    }


def serialize_admin_user(row: dict):
    email = row.get("email")
    return {
        "id": str(row.get("id")),
        "email": str(email) if email is not None else None,
        "display_name": row.get("display_name"),
        "avatar_url": row.get("avatar_url"),
        "bio": row.get("bio"),
        "is_verified": bool(row.get("is_verified", False)),
        "reputation": int(row.get("reputation") or 0),
        "created_at": _iso(row.get("created_at")),
        "updated_at": _iso(row.get("updated_at")),
    }


def _unwrap_embedded(profile):
    if isinstance(profile, list):
        return profile[0] if profile else None
    return profile


def serialize_author(profile, fallback_id=None):
    profile = _unwrap_embedded(profile)
    if not isinstance(profile, dict):
        return {
            "id": str(fallback_id) if fallback_id is not None else None,
            "display_name": None,
            "avatar_url": None,
            "is_verified": False,
        }
    author_id = profile.get("id")
    if author_id is None:
        author_id = fallback_id
    return {
        "id": str(author_id) if author_id is not None else None,
        "display_name": profile.get("display_name"),
        "avatar_url": profile.get("avatar_url"),
        "is_verified": bool(profile.get("is_verified", False)),
    }


def summarize_reactions(rpc_rows, topic_id=None):
    """Build ReactionSummary items from aggregate RPC rows only.

    RPC rows have the shape {topic_id, emoji, reaction_count, reacted_by_me};
    raw forum_reactions rows (and any user_id values) are never accepted here.
    """
    summaries = []
    if not isinstance(rpc_rows, list):
        rpc_rows = []

    for row in rpc_rows:
        if not isinstance(row, dict):
            continue
        if topic_id is not None:
            row_topic_id = row.get("topic_id")
            if row_topic_id is None or str(row_topic_id) != str(topic_id):
                continue
        emoji = row.get("emoji")
        if not isinstance(emoji, str) or not emoji:
            continue
        try:
            count = int(row.get("reaction_count", 0))
        except (TypeError, ValueError):
            count = 0
        if count < 0:
            count = 0
        summaries.append(
            {
                "emoji": emoji,
                "count": count,
                "reacted_by_me": bool(row.get("reacted_by_me", False)),
            }
        )

    summaries.sort(key=lambda item: (-item["count"], item["emoji"]))
    my_reactions = [
        item["emoji"] for item in summaries if item["reacted_by_me"]
    ]
    return summaries, my_reactions


def _embedded_count(value) -> int:
    if isinstance(value, list):
        if not value:
            return 0
        first = value[0]
        if isinstance(first, dict) and "count" in first:
            try:
                return int(first["count"])
            except (TypeError, ValueError):
                return 0
        return len(value)
    if isinstance(value, dict) and "count" in value:
        try:
            return int(value["count"])
        except (TypeError, ValueError):
            return 0
    return 0


def serialize_topic(row: dict, reaction_rows=None):
    summaries, my_reactions = summarize_reactions(
        reaction_rows or [], row.get("id")
    )
    return {
        "id": str(row.get("id")),
        "event_name": row.get("event_name"),
        "description": row.get("description"),
        "host": row.get("host"),
        "society": row.get("society"),
        "location": {
            "name": row.get("location_name"),
            "lat": row.get("location_lat"),
            "lng": row.get("location_lng"),
            "place_id": row.get("location_place_id"),
        },
        "author": serialize_author(row.get("author"), row.get("author_id")),
        "created_at": _iso(row.get("created_at")),
        "comment_count": _embedded_count(row.get("comments")),
        "reaction_count": sum(item["count"] for item in summaries),
        "reactions": summaries,
        "my_reactions": my_reactions,
    }


def serialize_topic_with_reacted_at(row: dict, reacted_at, reaction_rows=None):
    topic = serialize_topic(row, reaction_rows)
    topic["reacted_at"] = _iso(reacted_at)
    return topic


def serialize_comment(row: dict):
    return {
        "id": str(row.get("id")),
        "topic_id": str(row.get("topic_id")),
        "body": row.get("body"),
        "author": serialize_author(row.get("author"), row.get("author_id")),
        "created_at": _iso(row.get("created_at")),
    }

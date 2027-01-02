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


def default_rsvp():
    return {
        "going_count": 0,
        "interested_count": 0,
        "waitlisted_count": 0,
        "my_status": None,
        "my_waitlisted": False,
    }


def normalize_rsvp(row):
    base = default_rsvp()
    if not isinstance(row, dict):
        return base
    for key in ("going_count", "interested_count", "waitlisted_count"):
        try:
            base[key] = max(0, int(row.get(key, 0) or 0))
        except (TypeError, ValueError):
            base[key] = 0
    status = row.get("my_status")
    base["my_status"] = status if status in ("going", "interested", "not_going") else None
    base["my_waitlisted"] = bool(row.get("my_waitlisted", False))
    return base


def serialize_society_ref(embedded):
    ref = _unwrap_embedded(embedded)
    if not isinstance(ref, dict):
        return None
    return {
        "id": str(ref.get("id")),
        "name": ref.get("name"),
        "slug": ref.get("slug"),
        "verified": ref.get("verified_at") is not None,
    }


def default_wave2():
    return {
        "cover_image_url": None,
        "media": [],
        "saved_by_me": False,
        "save_count": 0,
        "cohosts": [],
        "checked_in": False,
        "checkin_count": 0,
        "feedback_summary": {"average_rating": None, "rating_count": 0},
        "my_feedback": None,
        "series": None,
    }


def _int_or_zero(value) -> int:
    try:
        return max(0, int(value or 0))
    except (TypeError, ValueError):
        return 0


def _optional_rating(value):
    if value is None:
        return None
    try:
        return round(float(value), 2)
    except (TypeError, ValueError):
        return None


def serialize_event_media(row: dict, url=None):
    return {
        "id": str(row.get("id")),
        "url": url,
        "is_cover": bool(row.get("is_cover", False)),
        "position": _int_or_zero(row.get("position")),
        "created_at": _iso(row.get("created_at")),
    }


def serialize_topic(
    row: dict,
    reaction_rows=None,
    *,
    rsvp=None,
    permissions=None,
    wave2=None,
):
    summaries, my_reactions = summarize_reactions(
        reaction_rows or [], row.get("id")
    )
    perms = permissions if isinstance(permissions, dict) else {}
    extra = default_wave2()
    if isinstance(wave2, dict):
        extra.update(wave2)
    series_id = row.get("series_id")
    series = extra.get("series")
    if series is None and series_id is not None:
        series = {
            "id": str(series_id),
            "index": _int_or_zero(row.get("series_index")),
        }
    feedback_summary = extra.get("feedback_summary") or {}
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
        "starts_at": _iso(row.get("starts_at")),
        "ends_at": _iso(row.get("ends_at")),
        "all_day": bool(row.get("all_day", False)),
        "timezone": row.get("timezone") or "Asia/Kolkata",
        "status": row.get("status") or "published",
        "cancelled_reason": row.get("cancelled_reason"),
        "rescheduled_from": _iso(row.get("rescheduled_from")),
        "pinned_update": row.get("pinned_update"),
        "society_ref": serialize_society_ref(row.get("society_ref")),
        "capacity": row.get("capacity"),
        "waitlist_enabled": bool(row.get("waitlist_enabled", False)),
        "rsvp": normalize_rsvp(rsvp),
        "permissions": {
            "can_edit": bool(perms.get("can_edit", False)),
            "can_delete": bool(perms.get("can_delete", False)),
            "can_view_attendees": bool(perms.get("can_view_attendees", False)),
        },
        "comment_count": _embedded_count(row.get("comments")),
        "reaction_count": sum(item["count"] for item in summaries),
        "reactions": summaries,
        "my_reactions": my_reactions,
        "cover_image_url": extra.get("cover_image_url"),
        "media": list(extra.get("media") or []),
        "saved_by_me": bool(extra.get("saved_by_me", False)),
        "save_count": _int_or_zero(extra.get("save_count")),
        "cohosts": list(extra.get("cohosts") or []),
        "checked_in": bool(extra.get("checked_in", False)),
        "checkin_count": _int_or_zero(extra.get("checkin_count")),
        "feedback_summary": {
            "average_rating": _optional_rating(feedback_summary.get("average_rating")),
            "rating_count": _int_or_zero(feedback_summary.get("rating_count")),
        },
        "my_feedback": extra.get("my_feedback"),
        "series": series,
    }


def serialize_topic_with_reacted_at(
    row: dict,
    reacted_at,
    reaction_rows=None,
    *,
    rsvp=None,
    permissions=None,
    wave2=None,
):
    topic = serialize_topic(
        row,
        reaction_rows,
        rsvp=rsvp,
        permissions=permissions,
        wave2=wave2,
    )
    topic["reacted_at"] = _iso(reacted_at)
    return topic


def serialize_society_public(
    row: dict,
    *,
    follower_count=0,
    following=False,
    membership_role=None,
    my_claim_status=None,
):
    verified = row.get("verified_at") is not None
    return {
        "id": str(row.get("id")),
        "name": row.get("name"),
        "slug": row.get("slug"),
        "description": row.get("description"),
        "logo_url": row.get("logo_url"),
        "contact_email": row.get("contact_email") if verified else None,
        "website_url": row.get("website_url"),
        "instagram_url": row.get("instagram_url"),
        "linkedin_url": row.get("linkedin_url"),
        "verified": row.get("verified_at") is not None,
        "verified_at": _iso(row.get("verified_at")),
        "follower_count": int(follower_count or 0),
        "following": bool(following),
        "membership_role": membership_role,
        "my_claim_status": my_claim_status,
        "created_at": _iso(row.get("created_at")),
    }


def serialize_admin_society(row: dict, *, follower_count=0, member_count=0):
    return {
        "id": str(row.get("id")),
        "name": row.get("name"),
        "slug": row.get("slug"),
        "description": row.get("description"),
        "logo_url": row.get("logo_url"),
        "contact_email": row.get("contact_email"),
        "website_url": row.get("website_url"),
        "instagram_url": row.get("instagram_url"),
        "linkedin_url": row.get("linkedin_url"),
        "verified": row.get("verified_at") is not None,
        "verified_at": _iso(row.get("verified_at")),
        "created_by": (
            str(row.get("created_by")) if row.get("created_by") is not None else None
        ),
        "created_at": _iso(row.get("created_at")),
        "updated_at": _iso(row.get("updated_at")),
        "follower_count": int(follower_count or 0),
        "member_count": int(member_count or 0),
        "following": False,
        "membership_role": None,
        "my_claim_status": None,
    }


def serialize_admin_society_claim(row: dict, society, user, *, role=None):
    society = society if isinstance(society, dict) else {}
    user = user if isinstance(user, dict) else {}
    return {
        "id": str(row.get("id")),
        "society_id": str(row.get("society_id")),
        "society_name": society.get("name"),
        "society_slug": society.get("slug"),
        "user_id": str(row.get("user_id")),
        "user_display_name": user.get("display_name"),
        "message": row.get("message"),
        "status": row.get("status"),
        "role": role,
        "created_at": _iso(row.get("created_at")),
        "decided_at": _iso(row.get("reviewed_at")),
        "decided_by": (
            str(row.get("reviewed_by"))
            if row.get("reviewed_by") is not None
            else None
        ),
    }


def serialize_admin_event(row: dict):
    author = _unwrap_embedded(row.get("author"))
    if not isinstance(author, dict):
        author = {"id": row.get("author_id"), "display_name": None}
    return {
        "id": str(row.get("id")),
        "event_name": row.get("event_name"),
        "starts_at": _iso(row.get("starts_at")),
        "ends_at": _iso(row.get("ends_at")),
        "all_day": bool(row.get("all_day", False)),
        "timezone": row.get("timezone") or "Asia/Kolkata",
        "status": row.get("status") or "published",
        "cancelled_reason": row.get("cancelled_reason"),
        "rescheduled_from": _iso(row.get("rescheduled_from")),
        "pinned_update": row.get("pinned_update"),
        "society": row.get("society"),
        "society_ref": serialize_society_ref(row.get("society_ref")),
        "author": {
            "id": str(author.get("id")) if author.get("id") is not None else None,
            "display_name": author.get("display_name"),
        },
        "capacity": row.get("capacity"),
        "waitlist_enabled": bool(row.get("waitlist_enabled", False)),
        "created_at": _iso(row.get("created_at")),
        "updated_at": _iso(row.get("updated_at")),
    }


def serialize_comment(row: dict):
    return {
        "id": str(row.get("id")),
        "topic_id": str(row.get("topic_id")),
        "body": row.get("body"),
        "author": serialize_author(row.get("author"), row.get("author_id")),
        "created_at": _iso(row.get("created_at")),
    }

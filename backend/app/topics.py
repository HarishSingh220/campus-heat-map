"""Shared topic/event query and serialization helpers."""

from datetime import datetime, timezone

from .reactions import fetch_reaction_summaries, group_reaction_summaries
from .serializers import serialize_event_media, serialize_society_ref, serialize_topic
from .storage import sign_media_paths

TOPIC_SELECT = (
    "*," 
    "author:profiles!forum_topics_author_id_fkey(id,display_name,avatar_url,is_verified),"
    "comments:forum_comments(count),"
    "society_ref:societies!forum_topics_society_id_fkey(id,name,slug,verified_at)"
)

ADMIN_EVENT_SELECT = (
    "*," 
    "author:profiles!forum_topics_author_id_fkey(id,display_name),"
    "society_ref:societies!forum_topics_society_id_fkey(id,name,slug,verified_at)"
)

OPEN_STATUSES = ("published", "rescheduled")
CLOSED_STATUSES = ("cancelled", "completed")
MANAGER_ROLES = ("owner", "editor")


def parse_iso_datetime(value):
    if isinstance(value, datetime):
        parsed = value
    elif isinstance(value, str):
        try:
            parsed = datetime.fromisoformat(value.replace("Z", "+00:00"))
        except ValueError:
            return None
    else:
        return None
    if parsed.tzinfo is None:
        parsed = parsed.replace(tzinfo=timezone.utc)
    return parsed.astimezone(timezone.utc)


def to_utc_iso(value: datetime) -> str:
    if value.tzinfo is None:
        value = value.replace(tzinfo=timezone.utc)
    return value.astimezone(timezone.utc).isoformat()


def now_utc() -> datetime:
    return datetime.now(timezone.utc)


def now_iso() -> str:
    return now_utc().isoformat()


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


def fetch_manager_roles(client, user_id):
    """Return {society_id_lower: role} for callers who are owner/editor."""
    if not user_id:
        return {}
    rows = client.get(
        "/society_members",
        params={
            "user_id": f"eq.{user_id}",
            "select": "society_id,role",
        },
    )
    managers = {}
    for row in _rows(rows):
        role = row.get("role")
        if role in MANAGER_ROLES and row.get("society_id") is not None:
            managers[str(row["society_id"]).lower()] = role
    return managers


def fetch_rsvp_summaries(client, topic_ids):
    ids = []
    seen = set()
    for topic_id in topic_ids or []:
        if topic_id is None:
            continue
        key = str(topic_id)
        if key in seen:
            continue
        seen.add(key)
        ids.append(key)
    if not ids:
        return []
    data = client.post(
        "/rpc/forum_event_rsvp_summaries", {"p_topic_ids": ids}
    )
    if isinstance(data, dict):
        data = [data]
    if not isinstance(data, list):
        return []
    return [row for row in data if isinstance(row, dict)]


def group_rsvp_summaries(rows):
    grouped = {}
    for row in rows or []:
        if not isinstance(row, dict) or row.get("topic_id") is None:
            continue
        grouped.setdefault(str(row["topic_id"]), row)
    return grouped


def permissions_for_topic(row, user_id, manager_roles, cohost_society_ids=None):
    author_id = row.get("author_id")
    is_author = (
        author_id is not None
        and user_id is not None
        and str(author_id).lower() == str(user_id).lower()
    )
    society_id = row.get("society_id")
    is_manager = bool(
        society_id is not None
        and manager_roles.get(str(society_id).lower()) in MANAGER_ROLES
    )
    is_cohost_manager = any(
        manager_roles.get(str(cohost_id).lower()) in MANAGER_ROLES
        for cohost_id in (cohost_society_ids or [])
    )
    if society_id is None:
        can_edit = is_author
        can_view_attendees = is_author
    else:
        can_edit = is_manager or is_cohost_manager
        can_view_attendees = is_author or is_manager or is_cohost_manager
    return {
        "can_edit": can_edit,
        "can_delete": is_author,
        "can_view_attendees": can_view_attendees,
    }


def fetch_save_summaries(client, topic_ids):
    ids = _unique_ids(topic_ids)
    if not ids:
        return []
    data = client.post("/rpc/event_save_summaries", {"p_topic_ids": ids})
    return _rpc_rows(data)


def fetch_checkin_summaries(client, topic_ids):
    ids = _unique_ids(topic_ids)
    if not ids:
        return []
    data = client.post("/rpc/event_checkin_summaries", {"p_topic_ids": ids})
    return _rpc_rows(data)


def fetch_feedback_summaries(client, topic_ids):
    ids = _unique_ids(topic_ids)
    if not ids:
        return []
    data = client.post("/rpc/event_feedback_summaries", {"p_topic_ids": ids})
    return _rpc_rows(data)


def fetch_cohosts(client, topic_ids):
    """Return {topic_id_lower: [SocietyRef]} for the given topic ids."""
    ids = _unique_ids(topic_ids)
    if not ids:
        return {}
    try:
        rows = client.get(
            "/event_cohosts",
            params={
                "topic_id": f"in.({','.join(ids)})",
                "select": "topic_id,society:societies!event_cohosts_society_id_fkey(id,name,slug,verified_at)",
                "order": "created_at.asc",
            },
        )
    except Exception:
        return {}
    grouped = {}
    for row in _rows(rows):
        topic_key = str(row.get("topic_id") or "").lower()
        ref = serialize_society_ref(row.get("society"))
        if not topic_key or ref is None:
            continue
        grouped.setdefault(topic_key, []).append(ref)
    return grouped


def fetch_media(client, topic_ids):
    """Return {topic_id_lower: (media_items, cover_image_url)}."""
    ids = _unique_ids(topic_ids)
    if not ids:
        return {}
    try:
        rows = client.get(
            "/event_media",
            params={
                "topic_id": f"in.({','.join(ids)})",
                "select": "*",
                "order": "position.asc,created_at.asc",
            },
        )
    except Exception:
        return {}
    media_rows = _rows(rows)
    if not media_rows:
        return {}
    signed = sign_media_paths(
        [row.get("storage_path") for row in media_rows if row.get("storage_path")]
    )
    grouped = {}
    for row in media_rows:
        topic_key = str(row.get("topic_id") or "").lower()
        path = row.get("storage_path")
        serialized = serialize_event_media(row, signed.get(path))
        entry = grouped.setdefault(topic_key, {"media": [], "cover": None})
        entry["media"].append(serialized)
        if serialized["is_cover"]:
            entry["cover"] = serialized["url"]
    return grouped


def _unique_ids(values):
    ids = []
    seen = set()
    for value in values or []:
        if value is None:
            continue
        key = str(value)
        if key in seen:
            continue
        seen.add(key)
        ids.append(key)
    return ids


def _rpc_rows(data):
    if isinstance(data, dict):
        data = [data]
    if not isinstance(data, list):
        return []
    return [row for row in data if isinstance(row, dict)]


def serialize_topic_full(
    row,
    *,
    user_id,
    manager_roles,
    reaction_rows=None,
    rsvp_row=None,
    wave2=None,
    cohost_society_ids=None,
):
    return serialize_topic(
        row,
        reaction_rows,
        rsvp=rsvp_row,
        permissions=permissions_for_topic(
            row, user_id, manager_roles, cohost_society_ids
        ),
        wave2=wave2,
    )


def wave2_for_topic(
    topic_key,
    save_row,
    checkin_row,
    feedback_row,
    cohosts,
    media_entry,
):
    feedback_row = feedback_row if isinstance(feedback_row, dict) else {}
    my_rating = feedback_row.get("my_rating")
    my_feedback = None
    if my_rating is not None:
        my_feedback = {
            "rating": int(my_rating),
            "comment": feedback_row.get("my_comment"),
            "updated_at": _iso_value(feedback_row.get("my_updated_at")),
        }
    media_entry = media_entry if isinstance(media_entry, dict) else {}
    return {
        "cover_image_url": media_entry.get("cover"),
        "media": media_entry.get("media") or [],
        "saved_by_me": bool((save_row or {}).get("saved", False)),
        "save_count": int((save_row or {}).get("save_count") or 0),
        "cohosts": cohosts or [],
        "checked_in": bool((checkin_row or {}).get("checked_in", False)),
        "checkin_count": int((checkin_row or {}).get("checkin_count") or 0),
        "feedback_summary": {
            "average_rating": feedback_row.get("rating_average"),
            "rating_count": feedback_row.get("rating_count") or 0,
        },
        "my_feedback": my_feedback,
    }


def _iso_value(value):
    if value is None:
        return None
    if hasattr(value, "isoformat"):
        return value.isoformat()
    return value


def enrich_and_serialize_topics(client, rows, user_id):
    """Fetch aggregates/managers once and serialize a list of topic rows."""
    topic_rows = [row for row in (rows or []) if isinstance(row, dict)]
    topic_ids = [row.get("id") for row in topic_rows]
    manager_roles = fetch_manager_roles(client, user_id)
    rpc_rows = fetch_reaction_summaries(client, topic_ids)
    reaction_groups = group_reaction_summaries(rpc_rows)
    rsvp_rows = fetch_rsvp_summaries(client, topic_ids)
    rsvp_groups = group_rsvp_summaries(rsvp_rows)
    save_groups = {
        str(row.get("topic_id")).lower(): row
        for row in fetch_save_summaries(client, topic_ids)
        if row.get("topic_id") is not None
    }
    checkin_groups = {
        str(row.get("topic_id")).lower(): row
        for row in fetch_checkin_summaries(client, topic_ids)
        if row.get("topic_id") is not None
    }
    feedback_groups = {
        str(row.get("topic_id")).lower(): row
        for row in fetch_feedback_summaries(client, topic_ids)
        if row.get("topic_id") is not None
    }
    cohosts_map = fetch_cohosts(client, topic_ids)
    media_map = fetch_media(client, topic_ids)
    items = []
    for row in topic_rows:
        key = str(row.get("id")).lower()
        cohosts = cohosts_map.get(key, [])
        cohost_ids = [ref.get("id") for ref in cohosts if ref.get("id")]
        wave2 = wave2_for_topic(
            key,
            save_groups.get(key),
            checkin_groups.get(key),
            feedback_groups.get(key),
            cohosts,
            media_map.get(key),
        )
        items.append(
            serialize_topic_full(
                row,
                user_id=user_id,
                manager_roles=manager_roles,
                reaction_rows=reaction_groups.get(str(row.get("id")), []),
                rsvp_row=rsvp_groups.get(str(row.get("id"))),
                wave2=wave2,
                cohost_society_ids=cohost_ids,
            )
        )
    return items


def filter_topics_by_view(rows, view, now=None):
    """Python-side filter/sort for admin or fallback paths."""
    now = now or now_utc()
    items = [row for row in rows if isinstance(row, dict)]
    if view == "upcoming":
        filtered = []
        for row in items:
            ends = parse_iso_datetime(row.get("ends_at"))
            if row.get("status") in OPEN_STATUSES and ends is not None and ends > now:
                filtered.append(row)
        filtered.sort(
            key=lambda row: (
                parse_iso_datetime(row.get("starts_at")) or now,
                str(row.get("id")),
            )
        )
        return filtered
    if view == "past":
        filtered = []
        for row in items:
            ends = parse_iso_datetime(row.get("ends_at"))
            if (ends is not None and ends <= now) or row.get("status") in CLOSED_STATUSES:
                filtered.append(row)

        def _ends_key(row):
            parsed = parse_iso_datetime(row.get("ends_at"))
            return parsed.timestamp() if parsed is not None else 0.0

        filtered.sort(key=lambda row: (-_ends_key(row), str(row.get("id"))))
        return filtered
    return items

"""Shared topic/event query and serialization helpers."""

from datetime import datetime, timezone

from .reactions import fetch_reaction_summaries, group_reaction_summaries
from .serializers import serialize_topic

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


def permissions_for_topic(row, user_id, manager_roles):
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
    if society_id is None:
        can_edit = is_author
        can_view_attendees = is_author
    else:
        can_edit = is_manager
        can_view_attendees = is_author or is_manager
    return {
        "can_edit": can_edit,
        "can_delete": is_author,
        "can_view_attendees": can_view_attendees,
    }


def serialize_topic_full(
    row,
    *,
    user_id,
    manager_roles,
    reaction_rows=None,
    rsvp_row=None,
):
    return serialize_topic(
        row,
        reaction_rows,
        rsvp=rsvp_row,
        permissions=permissions_for_topic(row, user_id, manager_roles),
    )


def enrich_and_serialize_topics(client, rows, user_id):
    """Fetch aggregates/managers once and serialize a list of topic rows."""
    topic_rows = [row for row in (rows or []) if isinstance(row, dict)]
    manager_roles = fetch_manager_roles(client, user_id)
    rpc_rows = fetch_reaction_summaries(
        client, [row.get("id") for row in topic_rows]
    )
    reaction_groups = group_reaction_summaries(rpc_rows)
    rsvp_rows = fetch_rsvp_summaries(
        client, [row.get("id") for row in topic_rows]
    )
    rsvp_groups = group_rsvp_summaries(rsvp_rows)
    return [
        serialize_topic_full(
            row,
            user_id=user_id,
            manager_roles=manager_roles,
            reaction_rows=reaction_groups.get(str(row.get("id")), []),
            rsvp_row=rsvp_groups.get(str(row.get("id"))),
        )
        for row in topic_rows
    ]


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

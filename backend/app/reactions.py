"""Helpers for forum reaction aggregates through the PostgREST RPC."""

RPC_PATH = "/rpc/forum_reaction_summaries"


def fetch_reaction_summaries(client, topic_ids):
    """Return aggregate reaction rows for the given topic ids.

    The RPC is the only source of other users' reaction counts because direct
    SELECT on forum_reactions is restricted to the caller's own rows.
    """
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

    data = client.post(RPC_PATH, {"p_topic_ids": ids})
    if isinstance(data, dict):
        data = [data]
    if not isinstance(data, list):
        return []
    return [row for row in data if isinstance(row, dict)]


def group_reaction_summaries(rows):
    """Group RPC rows by topic_id for per-topic serialization."""
    grouped = {}
    for row in rows or []:
        if not isinstance(row, dict):
            continue
        topic_id = row.get("topic_id")
        if topic_id is None:
            continue
        grouped.setdefault(str(topic_id), []).append(row)
    return grouped

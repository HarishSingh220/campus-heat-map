"""Public societies, follow and claim endpoints."""

from datetime import datetime, timezone

from flask import Blueprint, g, jsonify

from ..auth import require_user
from ..errors import ApiError
from ..extensions import WRITE_RATE_LIMIT, limiter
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
    upcoming = _rows(
        client.get(
            "/forum_topics",
            params={
                "society_id": f"eq.{row.get('id')}",
                "status": "in.(published,rescheduled)",
                "ends_at": f"gt.{to_utc_iso(now)}",
                "select": TOPIC_SELECT,
                "order": "starts_at.asc",
            },
            headers={"Range": "0-19"},
        )
    )
    now_iso = to_utc_iso(now)
    past = _rows(
        client.get(
            "/forum_topics",
            params={
                "society_id": f"eq.{row.get('id')}",
                "or": f"(ends_at.lte.{now_iso},status.in.(cancelled,completed))",
                "select": TOPIC_SELECT,
                "order": "ends_at.desc",
            },
            headers={"Range": "0-19"},
        )
    )
    upcoming = [
        item for item in upcoming
        if item.get("status") in ("published", "rescheduled")
    ][:20]
    past = [
        item for item in past
        if item.get("status") not in ("draft",)
    ][:20]
    return jsonify(
        {
            "society": society,
            "upcoming_events": _serialize_society_events(client, upcoming),
            "past_events": _serialize_society_events(client, past),
        }
    )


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

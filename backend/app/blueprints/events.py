"""Event venue helper endpoints (venue clash warnings)."""

import math

from flask import Blueprint, jsonify

from ..auth import require_user
from ..schemas import VenueClashesQuery, parse_query
from ..supabase import get_client
from ..topics import OPEN_STATUSES, parse_iso_datetime, to_utc_iso

bp = Blueprint("events", __name__)

VENUE_CLASH_SELECT = (
    "id,event_name,location_name,location_lat,location_lng,"
    "starts_at,ends_at,status,timezone"
)
VENUE_CLASH_FETCH_LIMIT = 100
MAX_VENUE_CLASHES = 10
SAME_VENUE_RADIUS_M = 60.0
EARTH_RADIUS_M = 6371000.0


def normalize_venue_name(value) -> str:
    if not isinstance(value, str):
        return ""
    return " ".join(value.split()).lower()


def _as_finite_float(value):
    if value is None or isinstance(value, bool):
        return None
    try:
        number = float(value)
    except (TypeError, ValueError):
        return None
    if not math.isfinite(number):
        return None
    return number


def haversine_distance_m(lat1: float, lng1: float, lat2: float, lng2: float) -> float:
    phi1 = math.radians(lat1)
    phi2 = math.radians(lat2)
    delta_phi = math.radians(lat2 - lat1)
    delta_lambda = math.radians(lng2 - lng1)
    a = (
        math.sin(delta_phi / 2) ** 2
        + math.cos(phi1) * math.cos(phi2) * math.sin(delta_lambda / 2) ** 2
    )
    return 2 * EARTH_RADIUS_M * math.asin(min(1.0, math.sqrt(a)))


def _same_venue(query_name: str, query_lat: float, query_lng: float, row: dict) -> bool:
    candidate_name = normalize_venue_name(row.get("location_name"))
    if query_name and candidate_name and query_name == candidate_name:
        return True
    candidate_lat = _as_finite_float(row.get("location_lat"))
    candidate_lng = _as_finite_float(row.get("location_lng"))
    if candidate_lat is None or candidate_lng is None:
        return False
    if not (-90 <= candidate_lat <= 90 and -180 <= candidate_lng <= 180):
        return False
    distance = haversine_distance_m(query_lat, query_lng, candidate_lat, candidate_lng)
    return distance <= SAME_VENUE_RADIUS_M


def _clashing_rows(rows: list, query: VenueClashesQuery) -> list:
    exclude_id = str(query.exclude_id).lower() if query.exclude_id else None
    query_name = normalize_venue_name(query.location_name)
    matches = []
    for row in rows:
        if not isinstance(row, dict):
            continue
        if row.get("status") not in OPEN_STATUSES:
            continue
        raw_id = row.get("id")
        if raw_id is None:
            continue
        candidate_id = str(raw_id)
        if exclude_id is not None and candidate_id.lower() == exclude_id:
            continue
        candidate_start = parse_iso_datetime(row.get("starts_at"))
        candidate_end = parse_iso_datetime(row.get("ends_at"))
        if candidate_start is None or candidate_end is None:
            continue
        if not (candidate_start < query.ends_at and candidate_end > query.starts_at):
            continue
        if not _same_venue(query_name, query.lat, query.lng, row):
            continue
        matches.append((candidate_start, candidate_id.lower(), row))
    matches.sort(key=lambda item: (item[0], item[1]))
    return [row for _, _, row in matches[:MAX_VENUE_CLASHES]]


def _iso(value):
    if value is None:
        return None
    if hasattr(value, "isoformat"):
        return value.isoformat()
    return value


def serialize_venue_clash(row: dict) -> dict:
    return {
        "id": str(row.get("id")),
        "event_name": row.get("event_name"),
        "starts_at": _iso(row.get("starts_at")),
        "ends_at": _iso(row.get("ends_at")),
        "timezone": row.get("timezone") or "Asia/Kolkata",
        "status": row.get("status"),
        "location": {
            "name": row.get("location_name"),
            "lat": row.get("location_lat"),
            "lng": row.get("location_lng"),
        },
    }


@bp.get("/api/events/venue-clashes")
@require_user
def venue_clashes():
    query = parse_query(VenueClashesQuery)
    client = get_client()
    rows = client.get(
        "/forum_topics",
        params={
            "select": VENUE_CLASH_SELECT,
            "status": "in.(published,rescheduled)",
            "starts_at": f"lt.{to_utc_iso(query.ends_at)}",
            "ends_at": f"gt.{to_utc_iso(query.starts_at)}",
            "order": "starts_at.asc",
            "limit": str(VENUE_CLASH_FETCH_LIMIT),
        },
    )
    if isinstance(rows, dict):
        rows = [rows]
    if not isinstance(rows, list):
        rows = []
    clashes = [
        serialize_venue_clash(row) for row in _clashing_rows(rows, query)
    ]
    return jsonify({"clashes": clashes})

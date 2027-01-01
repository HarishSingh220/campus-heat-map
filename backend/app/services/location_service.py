"""Business logic for temporary, authenticated location sessions."""

from datetime import datetime, timedelta, timezone

from ..errors import ApiError

HEARTBEAT_TTL_SECONDS = 90
MAX_CAPTURE_AGE_SECONDS = 180
MAX_CLOCK_SKEW_SECONDS = 60


def utc_now() -> datetime:
    return datetime.now(timezone.utc)


def iso_utc(value: datetime) -> str:
    return value.astimezone(timezone.utc).isoformat()


def parse_timestamp(value) -> datetime | None:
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


def first_row(data):
    if isinstance(data, list):
        return data[0] if data and isinstance(data[0], dict) else None
    if isinstance(data, dict):
        return data
    return None


def create_session(client, user_id: str, duration_minutes: int) -> dict:
    now = utc_now()
    client.patch(
        "/location_sharing_sessions",
        {"stopped_at": iso_utc(now)},
        params={"user_id": "eq." + user_id, "stopped_at": "is.null"},
    )
    # A location from a previous session must not be carried into the next one.
    client.delete("/live_locations", params={"user_id": "eq." + user_id})
    expires_at = now + timedelta(minutes=duration_minutes)
    created = client.post(
        "/location_sharing_sessions",
        {"user_id": user_id, "expires_at": iso_utc(expires_at)},
        headers={"Prefer": "return=representation"},
    )
    row = first_row(created)
    if row is None or not row.get("id"):
        raise ApiError("internal_error", "Could not start location sharing.", 500)
    return row


def find_active_session(client, user_id: str, session_id: str, now: datetime):
    rows = client.get(
        "/location_sharing_sessions",
        params={
            "id": "eq." + session_id,
            "user_id": "eq." + user_id,
            "stopped_at": "is.null",
            "expires_at": "gt." + iso_utc(now),
            "select": "id,user_id,started_at,expires_at,stopped_at,last_heartbeat_at",
            "limit": "1",
        },
    )
    return first_row(rows)


def save_heartbeat(
    client, user_id: str, session_id: str, latitude: float, longitude: float,
    accuracy_m: float, captured_at: datetime | None,
) -> dict:
    now = utc_now()
    captured = captured_at.astimezone(timezone.utc) if captured_at else now

    if captured > now + timedelta(seconds=MAX_CLOCK_SKEW_SECONDS):
        raise ApiError("invalid_location_timestamp", "captured_at is too far in the future.", 422)
    if captured < now - timedelta(seconds=MAX_CAPTURE_AGE_SECONDS):
        raise ApiError("stale_location_timestamp", "Location update is too old. Request a fresh browser location.", 422)

    session = find_active_session(client, user_id, session_id, now)
    if session is None:
        raise ApiError("location_session_inactive", "The location-sharing session is missing, stopped or expired.", 409)

    previous_rows = client.get(
        "/live_locations",
        params={"user_id": "eq." + user_id, "select": "captured_at", "limit": "1"},
    )
    previous = first_row(previous_rows)
    previous_captured = parse_timestamp(previous.get("captured_at")) if previous else None
    if previous_captured is not None and captured <= previous_captured:
        raise ApiError("out_of_order_location", "An older location update cannot replace a newer one.", 409)

    session_expiry = parse_timestamp(session.get("expires_at"))
    if session_expiry is None:
        raise ApiError("internal_error", "Invalid location session.", 500)

    expires_at = min(session_expiry, now + timedelta(seconds=HEARTBEAT_TTL_SECONDS))
    payload = {
        "user_id": user_id,
        "session_id": session_id,
        "location": "POINT(" + str(longitude) + " " + str(latitude) + ")",
        "accuracy_m": accuracy_m,
        "captured_at": iso_utc(captured),
        "expires_at": iso_utc(expires_at),
    }
    client.post(
        "/live_locations",
        payload,
        params={"on_conflict": "user_id"},
        headers={"Prefer": "resolution=merge-duplicates,return=minimal"},
    )
    client.patch(
        "/location_sharing_sessions",
        {"last_heartbeat_at": iso_utc(now)},
        params={"id": "eq." + session_id, "user_id": "eq." + user_id},
    )
    return {"status": "accepted", "captured_at": iso_utc(captured), "expires_at": iso_utc(expires_at)}


def stop_session(client, user_id: str, session_id: str) -> None:
    rows = client.get(
        "/location_sharing_sessions",
        params={"id": "eq." + session_id, "user_id": "eq." + user_id, "select": "id,stopped_at", "limit": "1"},
    )
    session = first_row(rows)
    if session is None:
        raise ApiError("not_found", "Location session not found.", 404)

    if session.get("stopped_at") is None:
        client.patch(
            "/location_sharing_sessions",
            {"stopped_at": iso_utc(utc_now())},
            params={"id": "eq." + session_id, "user_id": "eq." + user_id, "stopped_at": "is.null"},
        )
    client.delete(
        "/live_locations",
        params={"user_id": "eq." + user_id, "session_id": "eq." + session_id},
    )


def update_location_preferences(client, user_id: str, updates: dict) -> dict:
    existing = client.get(
        "/location_preferences",
        params={
            "user_id": "eq." + user_id,
            "select": "user_id,heatmap_opt_in,global_map_opt_in,updated_at",
            "limit": "1",
        },
    )
    if first_row(existing) is None:
        result = client.post(
            "/location_preferences",
            {"user_id": user_id, **updates},
            headers={"Prefer": "return=representation"},
        )
    else:
        result = client.patch(
            "/location_preferences",
            updates,
            params={"user_id": "eq." + user_id},
            headers={"Prefer": "return=representation"},
        )
    row = first_row(result)
    if row is None:
        raise ApiError("internal_error", "Could not update location preferences.", 500)
    return row


def get_location_map_counts(client) -> list[dict]:
    rows = client.post("/rpc/location_map_counts", {})
    if not isinstance(rows, list):
        raise ApiError("internal_error", "Could not load campus map counts.", 500)

    tiles = []
    for row in rows:
        if not isinstance(row, dict):
            raise ApiError("internal_error", "Could not load campus map counts.", 500)
        tile_x = row.get("tile_x")
        tile_z = row.get("tile_z")
        people_count = row.get("people_count")
        if (
            type(tile_x) is not int
            or type(tile_z) is not int
            or type(people_count) is not int
            or not 0 <= tile_x <= 63
            or not 0 <= tile_z <= 63
            or people_count < 1
        ):
            raise ApiError("internal_error", "Could not load campus map counts.", 500)
        tiles.append({
            "tile_x": tile_x,
            "tile_z": tile_z,
            "count": people_count,
        })
    return tiles


def get_location_status(client, user_id: str) -> dict:
    now = utc_now()
    preferences = client.get(
        "/location_preferences",
        params={
            "user_id": "eq." + user_id,
            "select": "user_id,heatmap_opt_in,global_map_opt_in,updated_at",
            "limit": "1",
        },
    )
    sessions = client.get(
        "/location_sharing_sessions",
        params={
            "user_id": "eq." + user_id, "stopped_at": "is.null",
            "expires_at": "gt." + iso_utc(now),
            "select": "id,started_at,expires_at,last_heartbeat_at",
            "order": "started_at.desc", "limit": "1",
        },
    )
    live = client.get(
        "/live_locations",
        params={"user_id": "eq." + user_id, "expires_at": "gt." + iso_utc(now), "select": "user_id", "limit": "1"},
    )
    return {
        "preferences": first_row(preferences),
        "active_session": first_row(sessions),
        "has_fresh_location": first_row(live) is not None,
    }

"""Authenticated location sessions and explicit P2P location requests."""

from flask import Blueprint, g, jsonify, request

from ..auth import require_user
from ..errors import ApiError
from ..extensions import WRITE_RATE_LIMIT, limiter
from ..schemas import (
    LocationHeartbeat,
    LocationPreferenceUpdate,
    LocationRequestCreate,
   LocationSessionCreate,
    LocationShareApproval,
    PaginationParams,
    parse_body,
    parse_query,
)
from ..services.location_service import (
    create_session, get_location_status, save_heartbeat, stop_session,
    get_location_map_counts, update_location_preferences,
)
from ..supabase import get_client

bp = Blueprint("location", __name__)

LOCATION_REQUEST_SELECT = (
    "id,requester_id,target_id,status,created_at,responded_at"
)


def _first_row(data):
    if isinstance(data, list):
        return data[0] if data and isinstance(data[0], dict) else None
    if isinstance(data, dict):
        return data
    return None


def _serialize_request(row):
    return {
        "id": str(row["id"]),
        "requester_id": str(row["requester_id"]),
        "target_id": str(row["target_id"]),
        "status": row["status"],
        "created_at": row["created_at"],
        "responded_at": row.get("responded_at"),
    }


def _serialize_shared_location(row):
    return {
        "request_id": str(row["request_id"]),
        "lat": row["lat"],
        "lng": row["lng"],
        "shared_at": row["shared_at"],
    }


@bp.get("/api/location/requests")
@require_user
def list_location_requests():
    page = parse_query(PaginationParams)
    direction = request.args.get("direction", "incoming").strip().lower()
    if direction not in ("incoming", "outgoing"):
        raise ApiError(
            "validation_error",
            "direction: Must be incoming or outgoing.",
            422,
        )

    client = get_client()
    column = "target_id" if direction == "incoming" else "requester_id"
    rows = client.get(
        "/location_requests",
        params={
            column: f"eq.{g.user_id}",
            "select": LOCATION_REQUEST_SELECT,
            "order": "created_at.desc",
            "offset": str(page.offset),
            "limit": str(page.limit),
        },
    )
    items = [
        _serialize_request(row)
        for row in (rows if isinstance(rows, list) else [])
        if isinstance(row, dict)
    ]
    return jsonify({"items": items, "direction": direction})


@bp.post("/api/location/requests")
@limiter.limit(WRITE_RATE_LIMIT)
@require_user
def create_location_request():
    body = parse_body(LocationRequestCreate)
    target_id = str(body.target_user_id)
    if target_id.lower() == str(g.user_id).lower():
        raise ApiError(
            "invalid_target",
            "You cannot request your own location.",
            422,
        )

    client = get_client()
    target_rows = client.get(
        "/profiles",
        params={"id": f"eq.{target_id}", "select": "id"},
    )
    if not isinstance(target_rows, list) or not target_rows:
        raise ApiError("target_not_found", "The requested user was not found.", 404)

    pending = client.get(
        "/location_requests",
        params={
            "requester_id": f"eq.{g.user_id}",
            "target_id": f"eq.{target_id}",
            "status": "eq.pending",
            "select": "id",
            "limit": "1",
        },
    )
    if isinstance(pending, list) and pending:
        raise ApiError(
            "conflict",
            "A pending location request already exists for this user.",
            409,
        )

    payload = {
        "requester_id": g.user_id,
        "target_id": target_id,
        "status": "pending",
    }
    try:
        inserted = client.post(
            "/location_requests",
            payload,
            headers={"Prefer": "return=representation"},
        )
    except ApiError as exc:
        if exc.status == 409 or exc.code == "conflict":
            raise ApiError(
                "conflict",
                "A pending location request already exists for this user.",
                409,
            ) from exc
        raise

    created = _first_row(inserted)
    if created is None:
        raise ApiError("internal_error", "An unexpected error occurred.", 500)
    return jsonify({"request": _serialize_request(created)}), 201


@bp.post("/api/location/requests/<uuid:request_id>/approve")
@limiter.limit(WRITE_RATE_LIMIT)
@require_user
def approve_location_request(request_id):
    body = parse_body(LocationShareApproval)
    client = get_client()

    rows = client.get(
        "/location_requests",
        params={
            "id": f"eq.{request_id}",
            "target_id": f"eq.{g.user_id}",
            "status": "eq.pending",
            "select": LOCATION_REQUEST_SELECT,
        },
    )
    request_row = _first_row(rows)
    if request_row is None:
        raise ApiError(
            "not_found",
            "Pending location request not found.",
            404,
        )

    try:
        location_row = client.post(
            "/rpc/approve_location_request",
            {
                "p_request_id": str(request_id),
                "p_lat": body.lat,
                "p_lng": body.lng,
            },
        )
    except ApiError as exc:
        if exc.status == 404:
            raise ApiError(
                "not_found",
                "Pending location request not found.",
                404,
            ) from exc
        if exc.status == 403:
            raise ApiError(
                "forbidden",
                "Only the requested user can approve this request.",
                403,
            ) from exc
        raise

    location_row = _first_row(location_row)
    if location_row is None:
        raise ApiError("internal_error", "An unexpected error occurred.", 500)
    return jsonify({"location": _serialize_shared_location(location_row)})


@bp.post("/api/location/requests/<uuid:request_id>/deny")
@limiter.limit(WRITE_RATE_LIMIT)
@require_user
def deny_location_request(request_id):
    client = get_client()
    rows = client.get(
        "/location_requests",
        params={
            "id": f"eq.{request_id}",
            "target_id": f"eq.{g.user_id}",
            "status": "eq.pending",
            "select": LOCATION_REQUEST_SELECT,
        },
    )
    request_row = _first_row(rows)
    if request_row is None:
        raise ApiError(
            "not_found",
            "Pending location request not found.",
            404,
        )

    updated = client.patch(
        "/location_requests",
        {"status": "denied"},
        params={
            "id": f"eq.{request_id}",
            "target_id": f"eq.{g.user_id}",
            "status": "eq.pending",
        },
        headers={"Prefer": "return=representation"},
    )
    denied = _first_row(updated)
    if denied is None:
        raise ApiError("internal_error", "An unexpected error occurred.", 500)
    return jsonify({"request": _serialize_request(denied)})


@bp.get("/api/location/requests/<uuid:request_id>/location")
@require_user
def get_requested_location(request_id):
    client = get_client()
    requests = client.get(
        "/location_requests",
        params={
            "id": f"eq.{request_id}",
            "requester_id": f"eq.{g.user_id}",
            "status": "eq.approved",
            "select": "id",
        },
    )
    if not isinstance(requests, list) or not requests:
        raise ApiError(
            "location_not_available",
            "No approved location is available for this request.",
            404,
        )

    locations = client.get(
        "/location_shared_locations",
        params={
            "request_id": f"eq.{request_id}",
            "requester_id": f"eq.{g.user_id}",
            "select": "request_id,lat,lng,shared_at",
        },
    )
    location = _first_row(locations)
    if location is None:
        raise ApiError(
            "location_not_available",
            "No approved location is available for this request.",
            404,
        )
    return jsonify({"location": _serialize_shared_location(location)})


@bp.get("/api/location/me")
@require_user
def get_my_location_status():
    return jsonify(get_location_status(get_client(), g.user_id))


@bp.get("/api/location/map-counts")
@limiter.limit(WRITE_RATE_LIMIT)
@require_user
def get_campus_map_counts():
    return jsonify({"tiles": get_location_map_counts(get_client())})


@bp.post("/api/location/sessions")
@limiter.limit(WRITE_RATE_LIMIT)
@require_user
def start_location_session():
    body = parse_body(LocationSessionCreate)
    row = create_session(get_client(), g.user_id, body.duration_minutes)
    return jsonify({
        "session": {
            "id": str(row["id"]),
            "started_at": row.get("started_at"),
            "expires_at": row["expires_at"],
            "last_heartbeat_at": row.get("last_heartbeat_at"),
        }
    }), 201


@bp.put("/api/location/heartbeat")
@limiter.limit(WRITE_RATE_LIMIT)
@require_user
def receive_location_heartbeat():
    body = parse_body(LocationHeartbeat)
    result = save_heartbeat(
        get_client(), g.user_id, str(body.session_id), body.latitude,
        body.longitude, body.accuracy_m, body.captured_at,
    )
    return jsonify(result)


@bp.delete("/api/location/sessions/<uuid:session_id>")
@limiter.limit(WRITE_RATE_LIMIT)
@require_user
def stop_location_sharing_session(session_id):
    stop_session(get_client(), g.user_id, str(session_id))
    return "", 204


@bp.put("/api/location/preferences")
@limiter.limit(WRITE_RATE_LIMIT)
@require_user
def set_location_preferences():
    body = parse_body(LocationPreferenceUpdate)
    preference = update_location_preferences(
        get_client(), g.user_id, body.model_dump(exclude_unset=True)
    )
    return jsonify({"preferences": preference})

"""Authenticated location-session and heartbeat endpoints."""

from flask import Blueprint, g, jsonify

from ..auth import require_user
from ..extensions import WRITE_RATE_LIMIT, limiter
from ..schemas import LocationHeartbeat, LocationPreferenceUpdate, LocationSessionCreate, parse_body
from ..services.location_service import (
    create_session, get_location_status, save_heartbeat, stop_session,
    update_heatmap_preference,
)
from ..supabase import get_client

bp = Blueprint("location", __name__)


@bp.get("/api/location/me")
@require_user
def get_my_location_status():
    return jsonify(get_location_status(get_client(), g.user_id))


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
    preference = update_heatmap_preference(get_client(), g.user_id, body.heatmap_opt_in)
    return jsonify({"preferences": preference})

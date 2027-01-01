from datetime import datetime, timedelta, timezone
import uuid

import pytest

from app.services.location_service import iso_utc, parse_timestamp
from tests.fakes import TOKEN_A, TOKEN_B, USER_A_ID, auth, fake_verify_token


def utc_now():
    return datetime.now(timezone.utc)


def iso(value=None):
    return (value or utc_now()).isoformat()


class LocationDB:
    def __init__(self):
        self.sessions = []
        self.locations = []
        self.preferences = []
        self.map_counts = []


class LocationClient:
    """PostgREST fake with owner-only reads and writes, like the location RLS."""

    def __init__(self, db, token):
        self.db = db
        self.user_id = fake_verify_token(token)["sub"]

    def close(self):
        pass

    @staticmethod
    def _table(path):
        return path.lstrip("/").split("?", 1)[0]

    @staticmethod
    def _timestamp(value):
        return datetime.fromisoformat(str(value).replace("Z", "+00:00"))

    def _matches(self, row, params):
        for key, expression in (params or {}).items():
            if key in ("select", "order", "limit", "offset", "on_conflict"):
                continue
            value = row.get(key)
            text = str(expression)
            if text == "is.null":
                if value is not None:
                    return False
            elif text.startswith("eq."):
                if str(value).lower() != text[3:].lower():
                    return False
            elif text.startswith("gt."):
                if value is None or self._timestamp(value) <= self._timestamp(text[3:]):
                    return False
            elif text.startswith("lt."):
                if value is None or self._timestamp(value) >= self._timestamp(text[3:]):
                    return False
            elif str(value) != text:
                return False
        return True

    def _rows(self, table):
        return {
            "location_sharing_sessions": self.db.sessions,
            "live_locations": self.db.locations,
            "location_preferences": self.db.preferences,
        }[table]

    def get(self, path, params=None, headers=None, with_headers=False):
        table = self._table(path)
        rows = [
            row for row in self._rows(table)
            if row.get("user_id") == self.user_id and self._matches(row, params)
        ]
        if params and params.get("order"):
            field, _, direction = params["order"].partition(".")
            rows.sort(key=lambda row: row.get(field) or "", reverse=direction == "desc")
        if params and params.get("limit"):
            rows = rows[: int(params["limit"])]
        result = [dict(row) for row in rows]
        return (result, {}) if with_headers else result

    def post(self, path, payload=None, params=None, headers=None):
        table = self._table(path)
        payload = dict(payload or {})
        if table == "rpc/location_map_counts":
            return [dict(row) for row in self.db.map_counts]
        if payload.get("user_id") != self.user_id:
            from app.errors import ApiError
            raise ApiError("forbidden", "Forbidden.", 403)

        if table == "location_sharing_sessions":
            row = {
                **payload,
                "id": str(uuid.uuid4()),
                "started_at": iso(),
                "stopped_at": None,
                "last_heartbeat_at": None,
                "created_at": iso(),
            }
            self.db.sessions.append(row)
        elif table == "location_preferences":
            row = {
                "heatmap_opt_in": False,
                "global_map_opt_in": False,
                **payload,
                "updated_at": iso(),
            }
            self.db.preferences.append(row)
        elif table == "live_locations":
            active = next(
                (
                    session for session in self.db.sessions
                    if session["id"] == payload["session_id"]
                    and session["user_id"] == self.user_id
                    and session["stopped_at"] is None
                    and self._timestamp(session["expires_at"]) > utc_now()
                ),
                None,
            )
            if active is None:
                from app.errors import ApiError
                raise ApiError("forbidden", "Inactive session.", 403)
            existing = next(
                (item for item in self.db.locations if item["user_id"] == self.user_id),
                None,
            )
            if existing:
                existing.update(payload)
                existing["received_at"] = iso()
                row = existing
            else:
                row = {**payload, "received_at": iso()}
                self.db.locations.append(row)
        else:
            raise AssertionError("Unexpected table: " + table)

        return [dict(row)] if "return=representation" in str(headers) else None

    def patch(self, path, payload=None, params=None, headers=None):
        table = self._table(path)
        updated = []
        for row in self._rows(table):
            if row.get("user_id") == self.user_id and self._matches(row, params):
                row.update(payload or {})
                if table == "location_preferences":
                    row["updated_at"] = iso()
                updated.append(dict(row))
        return updated if "return=representation" in str(headers) else None

    def delete(self, path, params=None, headers=None):
        table = self._table(path)
        rows = self._rows(table)
        removed = [
            row for row in rows
            if row.get("user_id") == self.user_id and self._matches(row, params)
        ]
        removed_ids = {id(row) for row in removed}
        rows[:] = [row for row in rows if id(row) not in removed_ids]
        return [dict(row) for row in removed] if "return=representation" in str(headers) else None


def install_location_client(app):
    db = LocationDB()
    app.config["SUPABASE_CLIENT_FACTORY"] = lambda token: LocationClient(db, token)
    return db


def start_session(client, token=TOKEN_A, duration=30):
    response = client.post(
        "/api/location/sessions",
        headers=auth(token),
        json={"duration_minutes": duration},
    )
    assert response.status_code == 201
    return response.get_json()["session"]


def send_heartbeat(client, session_id, *, token=TOKEN_A, captured_at=None, **overrides):
    payload = {
        "session_id": session_id,
        "latitude": 28.6129,
        "longitude": 77.035,
        "accuracy_m": 12.5,
        "captured_at": iso(captured_at),
    }
    payload.update(overrides)
    return client.put("/api/location/heartbeat", headers=auth(token), json=payload)


@pytest.mark.parametrize(
    ("method", "path", "body"),
    [
        ("get", "/api/location/me", None),
        ("post", "/api/location/sessions", {}),
        ("put", "/api/location/heartbeat", {}),
        ("put", "/api/location/preferences", {"heatmap_opt_in": True}),
        ("delete", "/api/location/sessions/aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa", None),
    ],
)
def test_all_location_endpoints_require_auth(client, method, path, body):
    response = getattr(client, method)(path, json=body)
    assert response.status_code == 401
    assert response.get_json()["error"]["code"] == "unauthorized"


def test_map_counts_require_auth(client):
    response = client.get("/api/location/map-counts")
    assert response.status_code == 401
    assert response.get_json()["error"]["code"] == "unauthorized"


def test_start_session_uses_default_duration_and_binds_owner(app, client):
    db = install_location_client(app)
    response = client.post("/api/location/sessions", headers=auth(TOKEN_A), json={})
    assert response.status_code == 201
    session = response.get_json()["session"]
    assert session["id"]
    assert session["last_heartbeat_at"] is None
    duration = datetime.fromisoformat(session["expires_at"]) - datetime.fromisoformat(session["started_at"])
    assert timedelta(minutes=29, seconds=59) < duration <= timedelta(minutes=30)
    assert db.sessions[0]["user_id"] == USER_A_ID


@pytest.mark.parametrize("duration", [4, 121, "thirty", 0])
def test_start_session_rejects_invalid_duration(client, app, duration):
    install_location_client(app)
    response = client.post(
        "/api/location/sessions", headers=auth(TOKEN_A),
        json={"duration_minutes": duration},
    )
    assert response.status_code == 422
    assert response.get_json()["error"]["code"] == "validation_error"


def test_start_session_rejects_unknown_fields(client, app):
    install_location_client(app)
    response = client.post(
        "/api/location/sessions", headers=auth(TOKEN_A),
        json={"duration_minutes": 30, "user_id": "22222222-2222-2222-2222-222222222222"},
    )
    assert response.status_code == 422


def test_starting_new_session_stops_old_session_and_clears_old_position(app, client):
    db = install_location_client(app)
    old_session = start_session(client)
    send_heartbeat(client, old_session["id"])
    assert len(db.locations) == 1

    new_session = start_session(client, duration=60)
    assert db.sessions[0]["stopped_at"] is not None
    assert db.sessions[1]["stopped_at"] is None
    assert new_session["id"] != old_session["id"]
    assert db.locations == []


def test_heartbeat_persists_location_with_longitude_first_and_short_ttl(app, client):
    db = install_location_client(app)
    session = start_session(client)
    response = send_heartbeat(client, session["id"])

    assert response.status_code == 200
    assert response.get_json()["status"] == "accepted"
    assert db.locations[0]["user_id"] == USER_A_ID
    assert db.locations[0]["location"] == "POINT(77.035 28.6129)"
    assert db.locations[0]["accuracy_m"] == 12.5
    remaining_ttl = datetime.fromisoformat(db.locations[0]["expires_at"]) - utc_now()
    assert timedelta(seconds=85) < remaining_ttl <= timedelta(seconds=90)
    assert db.sessions[0]["last_heartbeat_at"] is not None


def test_heartbeat_upserts_one_latest_location_and_rejects_out_of_order(app, client):
    db = install_location_client(app)
    session = start_session(client)
    captured = utc_now() - timedelta(seconds=2)

    first = send_heartbeat(client, session["id"], captured_at=captured)
    assert first.status_code == 200
    second = send_heartbeat(
        client, session["id"], captured_at=captured + timedelta(seconds=1), latitude=28.613
    )
    assert second.status_code == 200
    assert len(db.locations) == 1
    assert db.locations[0]["location"] == "POINT(77.035 28.613)"
    assert db.locations[0]["captured_at"] == (captured + timedelta(seconds=1)).isoformat()

    older = send_heartbeat(client, session["id"], captured_at=captured)
    assert older.status_code == 409
    assert older.get_json()["error"]["code"] == "out_of_order_location"
    assert len(db.locations) == 1


def test_heartbeat_rejects_another_users_session(app, client):
    install_location_client(app)
    session = start_session(client, token=TOKEN_A)
    response = send_heartbeat(client, session["id"], token=TOKEN_B)
    assert response.status_code == 409
    assert response.get_json()["error"]["code"] == "location_session_inactive"


@pytest.mark.parametrize(
    "overrides",
    [
        {"latitude": 91}, {"latitude": -91}, {"longitude": 181}, {"longitude": -181},
        {"accuracy_m": -1}, {"accuracy_m": 10001},
        {"latitude": float("inf")}, {"longitude": float("nan")},
    ],
)
def test_heartbeat_rejects_invalid_coordinate_or_accuracy(app, client, overrides):
    install_location_client(app)
    session = start_session(client)
    response = send_heartbeat(client, session["id"], **overrides)
    assert response.status_code == 422
    assert response.get_json()["error"]["code"] == "validation_error"


def test_heartbeat_rejects_future_timestamp(app, client):
    install_location_client(app)
    session = start_session(client)
    response = send_heartbeat(client, session["id"], captured_at=utc_now() + timedelta(minutes=2))
    assert response.status_code == 422
    assert response.get_json()["error"]["code"] == "invalid_location_timestamp"


def test_heartbeat_rejects_stale_timestamp(app, client):
    install_location_client(app)
    session = start_session(client)
    response = send_heartbeat(client, session["id"], captured_at=utc_now() - timedelta(minutes=5))
    assert response.status_code == 422
    assert response.get_json()["error"]["code"] == "stale_location_timestamp"


def test_heartbeat_rejects_timezone_naive_timestamp(app, client):
    install_location_client(app)
    session = start_session(client)
    response = client.put(
        "/api/location/heartbeat", headers=auth(TOKEN_A),
        json={
            "session_id": session["id"], "latitude": 28.6129,
            "longitude": 77.035, "accuracy_m": 10,
            "captured_at": "2026-12-30T10:00:00",
        },
    )
    assert response.status_code == 422


def test_heartbeat_rejects_unknown_owner_field(app, client):
    install_location_client(app)
    session = start_session(client)
    response = send_heartbeat(client, session["id"], user_id="22222222-2222-2222-2222-222222222222")
    assert response.status_code == 422


def test_heartbeat_rejects_missing_or_inactive_session(app, client):
    install_location_client(app)
    response = send_heartbeat(client, str(uuid.uuid4()))
    assert response.status_code == 409
    assert response.get_json()["error"]["code"] == "location_session_inactive"


def test_heartbeat_rejects_expired_session(app, client):
    db = install_location_client(app)
    session = start_session(client)
    db.sessions[0]["expires_at"] = iso(utc_now() - timedelta(minutes=1))
    response = send_heartbeat(client, session["id"])
    assert response.status_code == 409
    assert db.locations == []


def test_stop_session_marks_stopped_and_deletes_latest_location(app, client):
    db = install_location_client(app)
    session = start_session(client)
    assert send_heartbeat(client, session["id"]).status_code == 200
    response = client.delete("/api/location/sessions/" + session["id"], headers=auth(TOKEN_A))
    assert response.status_code == 204
    assert db.sessions[0]["stopped_at"] is not None
    assert db.locations == []


def test_user_cannot_stop_another_users_session(app, client):
    db = install_location_client(app)
    session = start_session(client)
    response = client.delete("/api/location/sessions/" + session["id"], headers=auth(TOKEN_B))
    assert response.status_code == 404
    assert db.sessions[0]["stopped_at"] is None


def test_get_location_status_returns_only_current_users_data(app, client):
    db = install_location_client(app)
    session = start_session(client)
    assert send_heartbeat(client, session["id"]).status_code == 200

    own = client.get("/api/location/me", headers=auth(TOKEN_A)).get_json()
    assert own["active_session"]["id"] == session["id"]
    assert own["has_fresh_location"] is True
    assert own["preferences"] is None

    other = client.get("/api/location/me", headers=auth(TOKEN_B)).get_json()
    assert other["active_session"] is None
    assert other["has_fresh_location"] is False
    assert other["preferences"] is None
    assert db.locations[0]["user_id"] == USER_A_ID


def test_location_status_excludes_expired_session_and_position(app, client):
    db = install_location_client(app)
    session = start_session(client)
    assert send_heartbeat(client, session["id"]).status_code == 200
    db.sessions[0]["expires_at"] = iso(utc_now() - timedelta(seconds=1))
    db.locations[0]["expires_at"] = iso(utc_now() - timedelta(seconds=1))

    status = client.get("/api/location/me", headers=auth(TOKEN_A)).get_json()
    assert status["active_session"] is None
    assert status["has_fresh_location"] is False


def test_heatmap_preference_can_be_enabled_and_disabled_without_location_sharing(app, client):
    db = install_location_client(app)
    enabled = client.put("/api/location/preferences", headers=auth(TOKEN_A), json={"heatmap_opt_in": True})
    assert enabled.status_code == 200
    assert enabled.get_json()["preferences"]["heatmap_opt_in"] is True
    assert db.preferences[0]["user_id"] == USER_A_ID

    disabled = client.put("/api/location/preferences", headers=auth(TOKEN_A), json={"heatmap_opt_in": False})
    assert disabled.status_code == 200
    assert len(db.preferences) == 1
    assert db.preferences[0]["heatmap_opt_in"] is False
    assert client.get("/api/location/me", headers=auth(TOKEN_A)).get_json()["active_session"] is None


def test_global_map_preference_is_independent_and_defaults_off(app, client):
    db = install_location_client(app)

    enabled = client.put(
        "/api/location/preferences",
        headers=auth(TOKEN_A),
        json={"global_map_opt_in": True},
    )
    assert enabled.status_code == 200
    assert enabled.get_json()["preferences"]["global_map_opt_in"] is True
    assert enabled.get_json()["preferences"]["heatmap_opt_in"] is False

    disabled = client.put(
        "/api/location/preferences",
        headers=auth(TOKEN_A),
        json={"global_map_opt_in": False},
    )
    assert disabled.status_code == 200
    assert disabled.get_json()["preferences"]["global_map_opt_in"] is False
    assert len(db.preferences) == 1


def test_map_counts_return_only_aggregated_tile_data(app, client):
    db = install_location_client(app)
    db.map_counts = [{
        "tile_x": 14,
        "tile_z": 16,
        "people_count": 1,
        "user_id": USER_A_ID,
        "location": "POINT(77.0382 28.6108)",
        "display_name": "must not be returned",
    }]

    response = client.get("/api/location/map-counts", headers=auth(TOKEN_A))

    assert response.status_code == 200
    assert response.get_json() == {
        "tiles": [{"tile_x": 14, "tile_z": 16, "count": 1}],
    }


def test_map_counts_reject_malformed_aggregation_rows(app, client):
    db = install_location_client(app)
    db.map_counts = [{"tile_x": -1, "tile_z": 16, "people_count": 1}]

    response = client.get("/api/location/map-counts", headers=auth(TOKEN_A))

    assert response.status_code == 500
    assert response.get_json()["error"]["code"] == "internal_error"


def test_heatmap_preference_rejects_non_boolean_and_unknown_fields(app, client):
    install_location_client(app)
    for payload in ({"heatmap_opt_in": "yes"}, {"heatmap_opt_in": True, "user_id": USER_A_ID}, {}):
        response = client.put("/api/location/preferences", headers=auth(TOKEN_A), json=payload)
        assert response.status_code == 422


def test_global_map_preference_rejects_non_boolean_and_unknown_fields(client, app):
    install_location_client(app)
    for payload in (
        {"global_map_opt_in": "yes"},
        {"global_map_opt_in": True, "user_id": USER_A_ID},
        {"global_map_opt_in": None},
    ):
        response = client.put("/api/location/preferences", headers=auth(TOKEN_A), json=payload)
        assert response.status_code == 422


def test_malformed_location_json_returns_standard_error(app, client):
    install_location_client(app)
    response = client.put(
        "/api/location/heartbeat",
        headers={**auth(TOKEN_A), "Content-Type": "application/json"},
        data="{not valid json",
    )
    assert response.status_code == 400
    assert response.get_json()["error"]["code"] == "bad_request"


def test_timestamp_helpers_normalize_and_reject_invalid_values():
    instant = datetime(2026, 12, 30, 10, 0, tzinfo=timezone.utc)
    assert iso_utc(instant) == "2026-12-30T10:00:00+00:00"
    assert parse_timestamp("2026-12-30T10:00:00Z") == instant
    assert parse_timestamp("not-a-timestamp") is None

from datetime import datetime, timedelta, timezone
import uuid

from tests.fakes import TOKEN_A, TOKEN_B, USER_A_ID, auth


def now_iso():
    return datetime.now(timezone.utc).isoformat()


class LocationDB:
    def __init__(self):
        self.sessions = []
        self.locations = []
        self.preferences = []


class LocationClient:
    def __init__(self, db, token):
        from tests.fakes import fake_verify_token
        self.db = db
        self.user_id = fake_verify_token(token)["sub"]

    def close(self):
        pass

    def _table(self, path):
        return path.lstrip("/").split("?", 1)[0]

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
                expected = datetime.fromisoformat(text[3:].replace("Z", "+00:00"))
                actual = datetime.fromisoformat(str(value).replace("Z", "+00:00"))
                if actual <= expected:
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
            rows = rows[:int(params["limit"])]
        result = [dict(row) for row in rows]
        return (result, {}) if with_headers else result

    def post(self, path, payload=None, params=None, headers=None):
        table = self._table(path)
        payload = dict(payload or {})
        if payload.get("user_id") != self.user_id:
            from app.errors import ApiError
            raise ApiError("forbidden", "Forbidden.", 403)

        if table == "location_sharing_sessions":
            row = {
                **payload, "id": str(uuid.uuid4()), "started_at": now_iso(),
                "stopped_at": None, "last_heartbeat_at": None, "created_at": now_iso(),
            }
            self.db.sessions.append(row)
        elif table == "location_preferences":
            row = {**payload, "updated_at": now_iso()}
            self.db.preferences.append(row)
        elif table == "live_locations":
            existing = next((item for item in self.db.locations if item["user_id"] == self.user_id), None)
            if existing:
                existing.update(payload)
                row = existing
            else:
                row = {**payload, "received_at": now_iso()}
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
                    row["updated_at"] = now_iso()
                updated.append(dict(row))
        return updated if "return=representation" in str(headers) else None

    def delete(self, path, params=None, headers=None):
        table = self._table(path)
        rows = self._rows(table)
        removed = [
            row for row in rows
            if row.get("user_id") == self.user_id and self._matches(row, params)
        ]
        ids = {id(row) for row in removed}
        rows[:] = [row for row in rows if id(row) not in ids]
        return [dict(row) for row in removed] if "return=representation" in str(headers) else None


def make_client(app):
    db = LocationDB()
    app.config["SUPABASE_CLIENT_FACTORY"] = lambda token: LocationClient(db, token)
    return db


def test_location_session_requires_auth(client):
    response = client.post("/api/location/sessions", json={"duration_minutes": 30})
    assert response.status_code == 401


def test_start_session_creates_owner_bound_session(app, client):
    db = make_client(app)
    response = client.post("/api/location/sessions", headers=auth(TOKEN_A), json={"duration_minutes": 30})
    assert response.status_code == 201
    session = response.get_json()["session"]
    assert session["id"]
    assert session["expires_at"]
    assert db.sessions[0]["user_id"] == USER_A_ID


def test_starting_new_session_stops_the_previous_one(app, client):
    db = make_client(app)
    first = client.post("/api/location/sessions", headers=auth(TOKEN_A), json={})
    second = client.post("/api/location/sessions", headers=auth(TOKEN_A), json={})
    assert first.status_code == 201
    assert second.status_code == 201
    assert db.sessions[0]["stopped_at"] is not None
    assert db.sessions[1]["stopped_at"] is None


def test_heartbeat_saves_latest_position_with_longitude_first(app, client):
    db = make_client(app)
    started = client.post("/api/location/sessions", headers=auth(TOKEN_A), json={})
    session_id = started.get_json()["session"]["id"]
    response = client.put(
        "/api/location/heartbeat",
        headers=auth(TOKEN_A),
        json={
            "session_id": session_id, "latitude": 28.6129, "longitude": 77.035,
            "accuracy_m": 12.5, "captured_at": now_iso(),
        },
    )
    assert response.status_code == 200
    assert response.get_json()["status"] == "accepted"
    assert db.locations[0]["user_id"] == USER_A_ID
    assert db.locations[0]["location"] == "POINT(77.035 28.6129)"
    assert db.locations[0]["expires_at"]


def test_user_cannot_write_using_another_users_session(app, client):
    db = make_client(app)
    started = client.post("/api/location/sessions", headers=auth(TOKEN_A), json={})
    session_id = started.get_json()["session"]["id"]
    response = client.put(
        "/api/location/heartbeat",
        headers=auth(TOKEN_B),
        json={
            "session_id": session_id, "latitude": 28.6129, "longitude": 77.035,
            "accuracy_m": 12, "captured_at": now_iso(),
        },
    )
    assert response.status_code == 409
    assert db.locations == []


def test_heartbeat_rejects_invalid_coordinates(app, client):
    make_client(app)
    started = client.post("/api/location/sessions", headers=auth(TOKEN_A), json={})
    response = client.put(
        "/api/location/heartbeat",
        headers=auth(TOKEN_A),
        json={
            "session_id": started.get_json()["session"]["id"],
            "latitude": 91, "longitude": 77, "accuracy_m": 10,
        },
    )
    assert response.status_code == 422


def test_heartbeat_rejects_expired_session(app, client):
    db = make_client(app)
    started = client.post("/api/location/sessions", headers=auth(TOKEN_A), json={})
    session_id = started.get_json()["session"]["id"]
    db.sessions[0]["expires_at"] = (datetime.now(timezone.utc) - timedelta(minutes=1)).isoformat()
    response = client.put(
        "/api/location/heartbeat",
        headers=auth(TOKEN_A),
        json={
            "session_id": session_id, "latitude": 28.6129, "longitude": 77.035,
            "accuracy_m": 10,
        },
    )
    assert response.status_code == 409
    assert db.locations == []


def test_stop_session_removes_latest_live_location(app, client):
    db = make_client(app)
    started = client.post("/api/location/sessions", headers=auth(TOKEN_A), json={})
    session_id = started.get_json()["session"]["id"]
    client.put(
        "/api/location/heartbeat",
        headers=auth(TOKEN_A),
        json={
            "session_id": session_id, "latitude": 28.6129, "longitude": 77.035,
            "accuracy_m": 10, "captured_at": now_iso(),
        },
    )
    response = client.delete("/api/location/sessions/" + session_id, headers=auth(TOKEN_A))
    assert response.status_code == 204
    assert db.sessions[0]["stopped_at"] is not None
    assert db.locations == []


def test_heatmap_preference_is_created_and_updated_per_user(app, client):
    db = make_client(app)
    first = client.put("/api/location/preferences", headers=auth(TOKEN_A), json={"heatmap_opt_in": True})
    assert first.status_code == 200
    assert first.get_json()["preferences"]["heatmap_opt_in"] is True
    assert db.preferences[0]["user_id"] == USER_A_ID

    second = client.put("/api/location/preferences", headers=auth(TOKEN_A), json={"heatmap_opt_in": False})
    assert second.status_code == 200
    assert len(db.preferences) == 1
    assert db.preferences[0]["heatmap_opt_in"] is False

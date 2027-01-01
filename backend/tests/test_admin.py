"""Admin panel API tests: sessions, allowlist, listing, edits and audit log."""

from datetime import datetime, timezone

import jwt
import pytest

from tests.fakes import (
    ADMIN_SECRET_KEY,
    ADMIN_TEST_EMAIL,
    ADMIN_TEST_PASSWORD,
    TOKEN_A,
    TOKEN_B,
    USER_A_ID,
    USER_B_ID,
    USER_OAUTH_GITHUB_ID,
    USER_OAUTH_GOOGLE_ID,
    USER_OAUTH_NO_EMAIL_ID,
    USER_OAUTH_UNVERIFIED_ID,
    USER_UNVERIFIED_ID,
    auth,
)

ADMIN_SESSION_KEYS = {"token", "expires_at"}
ADMIN_USER_KEYS = {
    "id",
    "email",
    "display_name",
    "avatar_url",
    "bio",
    "is_verified",
    "reputation",
    "created_at",
    "updated_at",
}
MISSING_USER_ID = "99999999-9999-9999-9999-999999999999"


def _login(client, token=TOKEN_A, password=ADMIN_TEST_PASSWORD):
    return client.post(
        "/api/admin/session",
        headers=auth(token),
        json={"password": password},
    )


def _admin_token(client):
    response = _login(client)
    assert response.status_code == 200
    return response.get_json()["admin_session"]["token"]


def _admin_headers(client, token=TOKEN_A):
    return {**auth(token), "X-Admin-Token": _admin_token(client)}


def _crafted_token(app, **overrides):
    now = int(datetime.now(timezone.utc).timestamp())
    claims = {
        "sub": USER_A_ID,
        "email": ADMIN_TEST_EMAIL,
        "scope": "admin",
        "iss": "campus-heatmap-admin",
        "aud": "campus-heatmap-admin",
        "iat": now,
        "exp": now + 900,
    }
    claims.update(overrides)
    return jwt.encode(
        claims,
        app.config["ADMIN_SESSION_SECRET"],
        algorithm="HS256",
    )


# --- POST /api/admin/session ----------------------------------------------


def test_admin_session_requires_auth(client):
    response = client.post(
        "/api/admin/session", json={"password": ADMIN_TEST_PASSWORD}
    )
    assert response.status_code == 401
    assert response.get_json()["error"]["code"] == "unauthorized"


def test_admin_session_non_allowlisted_user_forbidden(client):
    response = _login(client, token=TOKEN_B, password=ADMIN_TEST_PASSWORD)
    assert response.status_code == 403
    error = response.get_json()["error"]
    assert error["code"] == "admin_forbidden"
    assert error["message"] == "You do not have access to the admin panel."


def test_admin_session_wrong_password_forbidden(client):
    response = _login(client, password="wrong-password")
    assert response.status_code == 403
    error = response.get_json()["error"]
    assert error["code"] == "invalid_admin_password"
    assert error["message"] == "Invalid admin password."


def test_admin_session_success_returns_token_and_expiry(app, client):
    response = _login(client)
    assert response.status_code == 200
    body = response.get_json()
    assert set(body.keys()) == {"admin_session"}
    session = body["admin_session"]
    assert set(session.keys()) == ADMIN_SESSION_KEYS
    assert isinstance(session["token"], str) and session["token"]
    assert isinstance(session["expires_at"], str)

    claims = jwt.decode(
        session["token"],
        app.config["ADMIN_SESSION_SECRET"],
        algorithms=["HS256"],
        audience="campus-heatmap-admin",
        issuer="campus-heatmap-admin",
    )
    assert claims["sub"] == USER_A_ID
    assert claims["email"] == ADMIN_TEST_EMAIL
    assert claims["scope"] == "admin"
    assert claims["exp"] - claims["iat"] == 900
    expires_at = datetime.fromisoformat(session["expires_at"])
    assert expires_at.tzinfo is not None
    assert int(expires_at.timestamp()) == claims["exp"]


def test_admin_session_respects_ttl_config(app, client, monkeypatch):
    monkeypatch.setitem(app.config, "ADMIN_SESSION_TTL", 120)
    response = _login(client)
    assert response.status_code == 200
    token = response.get_json()["admin_session"]["token"]
    claims = jwt.decode(
        token,
        app.config["ADMIN_SESSION_SECRET"],
        algorithms=["HS256"],
        audience="campus-heatmap-admin",
        issuer="campus-heatmap-admin",
    )
    assert claims["exp"] - claims["iat"] == 120


@pytest.mark.parametrize(
    "payload",
    [
        {},
        {"password": ""},
        {"password": "   "},
        {"password": 123},
        {"password": "x" * 201},
        {"password": "ok", "extra": "nope"},
    ],
)
def test_admin_session_validation_errors(client, payload):
    response = client.post(
        "/api/admin/session", headers=auth(TOKEN_A), json=payload
    )
    assert response.status_code == 422
    assert response.get_json()["error"]["code"] == "validation_error"


def test_admin_session_non_object_json_is_400(client):
    response = client.post(
        "/api/admin/session",
        headers={**auth(TOKEN_A), "Content-Type": "application/json"},
        data='["not", "an", "object"]',
    )
    assert response.status_code == 400
    assert response.get_json()["error"]["code"] == "bad_request"


@pytest.mark.parametrize(
    "key,value",
    [
        ("ADMIN_EMAILS", ""),
        ("ADMIN_EMAILS", " , "),
        ("ADMIN_PASSWORD_HASH", ""),
        ("ADMIN_PASSWORD_HASH", "not-a-hash"),
        ("ADMIN_PASSWORD_HASH", "invalid$salt$hash"),
        ("ADMIN_SESSION_SECRET", "too-short"),
    ],
)
def test_admin_session_misconfigured_returns_503(
    app, client, monkeypatch, key, value
):
    monkeypatch.setitem(app.config, key, value)
    response = _login(client)
    assert response.status_code == 503
    error = response.get_json()["error"]
    assert error["code"] == "admin_not_configured"
    assert error["message"] == "Admin access is not configured."


# --- Auth guards on admin endpoints ---------------------------------------


def test_admin_users_unauthenticated_is_401(client):
    response = client.get("/api/admin/users")
    assert response.status_code == 401
    assert response.get_json()["error"]["code"] == "unauthorized"


def test_admin_users_missing_admin_token_is_401(client):
    response = client.get("/api/admin/users", headers=auth(TOKEN_A))
    assert response.status_code == 401
    error = response.get_json()["error"]
    assert error["code"] == "admin_session_required"
    assert error["message"] == "Admin password required."


def test_admin_users_garbage_token_is_401(client):
    response = client.get(
        "/api/admin/users",
        headers={**auth(TOKEN_A), "X-Admin-Token": "not-a-jwt"},
    )
    assert response.status_code == 401
    error = response.get_json()["error"]
    assert error["code"] == "admin_session_expired"
    assert error["message"] == (
        "Admin session expired. Enter the admin password again."
    )


def test_admin_users_token_for_other_user_is_401(app, client):
    foreign_token = _crafted_token(app, sub=USER_B_ID, email=ADMIN_TEST_EMAIL)
    response = client.get(
        "/api/admin/users",
        headers={**auth(TOKEN_A), "X-Admin-Token": foreign_token},
    )
    assert response.status_code == 401
    assert response.get_json()["error"]["code"] == "admin_session_expired"


@pytest.mark.parametrize(
    "overrides",
    [
        {"exp": 1},
        {"scope": "user"},
        {"aud": "someone-else"},
        {"iss": "someone-else"},
        {"sub": None},
        {"email": "bob@campus.edu"},
    ],
)
def test_admin_users_rejects_invalid_admin_tokens(
    app, client, monkeypatch, overrides
):
    claims = {
        "sub": USER_A_ID,
        "email": ADMIN_TEST_EMAIL,
        "scope": "admin",
        "iss": "campus-heatmap-admin",
        "aud": "campus-heatmap-admin",
        "iat": int(datetime.now(timezone.utc).timestamp()),
        "exp": int(datetime.now(timezone.utc).timestamp()) + 900,
    }
    claims.update(overrides)
    if claims.get("sub") is None:
        claims.pop("sub", None)
    token = jwt.encode(
        claims,
        app.config["ADMIN_SESSION_SECRET"],
        algorithm="HS256",
    )
    response = client.get(
        "/api/admin/users",
        headers={**auth(TOKEN_A), "X-Admin-Token": token},
    )
    assert response.status_code == 401
    assert response.get_json()["error"]["code"] == "admin_session_expired"


def test_admin_users_non_allowlisted_user_with_token_is_403(app, client):
    token = _crafted_token(
        app, sub=USER_B_ID, email="bob@campus.edu"
    )
    response = client.get(
        "/api/admin/users",
        headers={**auth(TOKEN_B), "X-Admin-Token": token},
    )
    assert response.status_code == 403
    error = response.get_json()["error"]
    assert error["code"] == "admin_forbidden"
    assert error["message"] == "You do not have access to the admin panel."


def test_admin_users_non_allowlisted_user_with_valid_admin_token_is_403(client):
    admin_token = _admin_token(client)
    response = client.get(
        "/api/admin/users",
        headers={**auth(TOKEN_B), "X-Admin-Token": admin_token},
    )
    assert response.status_code == 403
    assert response.get_json()["error"]["code"] == "admin_forbidden"


def test_admin_patch_requires_auth_and_admin_session(client):
    response = client.patch(
        f"/api/admin/users/{USER_B_ID}", json={"bio": "Nope"}
    )
    assert response.status_code == 401
    assert response.get_json()["error"]["code"] == "unauthorized"

    response = client.patch(
        f"/api/admin/users/{USER_B_ID}",
        headers=auth(TOKEN_A),
        json={"bio": "Nope"},
    )
    assert response.status_code == 401
    assert response.get_json()["error"]["code"] == "admin_session_required"

    response = client.patch(
        f"/api/admin/users/{USER_B_ID}",
        headers={**auth(TOKEN_A), "X-Admin-Token": "garbage"},
        json={"bio": "Nope"},
    )
    assert response.status_code == 401
    assert response.get_json()["error"]["code"] == "admin_session_expired"


# --- GET /api/admin/users -------------------------------------------------


def test_admin_users_lists_users_with_email_reputation_and_total(client, db):
    response = client.get(
        "/api/admin/users", headers=_admin_headers(client)
    )
    assert response.status_code == 200
    body = response.get_json()
    assert set(body.keys()) == {"items", "total"}
    assert body["total"] == 7
    assert [item["id"] for item in body["items"]] == [
        USER_OAUTH_UNVERIFIED_ID,
        USER_OAUTH_NO_EMAIL_ID,
        USER_OAUTH_GITHUB_ID,
        USER_OAUTH_GOOGLE_ID,
        USER_UNVERIFIED_ID,
        USER_B_ID,
        USER_A_ID,
    ]
    for item in body["items"]:
        assert set(item.keys()) == ADMIN_USER_KEYS
        assert "total_count" not in item

    by_id = {item["id"]: item for item in body["items"]}
    alice = by_id[USER_A_ID]
    assert alice["email"] == "alice@campus.edu"
    assert alice["reputation"] == 12
    assert alice["display_name"] == "Alice"
    assert by_id[USER_B_ID]["email"] == "bob@campus.edu"
    assert by_id[USER_B_ID]["reputation"] == 5
    assert by_id[USER_OAUTH_GOOGLE_ID]["email"] == "grace@nsut.ac.in"
    assert by_id[USER_OAUTH_NO_EMAIL_ID]["email"] is None
    assert by_id[USER_OAUTH_GOOGLE_ID]["reputation"] == 0

    call = db.admin_rpc_calls[-1]
    assert call["name"] == "admin_list_users"
    assert call["token"] == ADMIN_SECRET_KEY
    assert call["payload"] == {
        "p_search": None,
        "p_limit": 20,
        "p_offset": 0,
    }


def test_admin_users_search_and_pagination(client, db):
    headers = _admin_headers(client)

    response = client.get("/api/admin/users?q=  BOB  ", headers=headers)
    assert response.status_code == 200
    body = response.get_json()
    assert body["total"] == 1
    assert [item["id"] for item in body["items"]] == [USER_B_ID]
    assert db.admin_rpc_calls[-1]["payload"]["p_search"] == "BOB"

    response = client.get("/api/admin/users?q=nsut", headers=headers)
    assert response.status_code == 200
    body = response.get_json()
    assert body["total"] == 2
    assert [item["id"] for item in body["items"]] == [
        USER_OAUTH_UNVERIFIED_ID,
        USER_OAUTH_GOOGLE_ID,
    ]

    response = client.get("/api/admin/users?limit=2&offset=1", headers=headers)
    assert response.status_code == 200
    body = response.get_json()
    assert body["total"] == 7
    assert [item["id"] for item in body["items"]] == [
        USER_OAUTH_NO_EMAIL_ID,
        USER_OAUTH_GITHUB_ID,
    ]

    response = client.get(
        "/api/admin/users?q=%20%20%20&limit=1", headers=headers
    )
    assert response.status_code == 200
    body = response.get_json()
    assert body["total"] == 7
    assert len(body["items"]) == 1
    assert db.admin_rpc_calls[-1]["payload"]["p_search"] is None


@pytest.mark.parametrize(
    "query",
    [
        "limit=0",
        "limit=51",
        "limit=abc",
        "offset=-1",
        "q=" + "x" * 101,
    ],
)
def test_admin_users_query_validation_errors(client, query):
    response = client.get(
        f"/api/admin/users?{query}", headers=_admin_headers(client)
    )
    assert response.status_code == 422
    assert response.get_json()["error"]["code"] == "validation_error"


def test_admin_users_missing_admin_client_config_returns_503(
    app, client, monkeypatch
):
    token = _admin_token(client)
    monkeypatch.setitem(app.config, "SUPABASE_ADMIN_CLIENT_FACTORY", None)
    monkeypatch.setitem(app.config, "SUPABASE_SECRET_KEY", "")
    response = client.get(
        "/api/admin/users",
        headers={**auth(TOKEN_A), "X-Admin-Token": token},
    )
    assert response.status_code == 503
    error = response.get_json()["error"]
    assert error["code"] == "admin_not_configured"
    assert error["message"] == "Admin access is not configured."


# --- PATCH /api/admin/users/<user_id> -------------------------------------


def test_admin_patch_updates_each_field_and_writes_audit_log(client, db):
    headers = _admin_headers(client)
    response = client.patch(
        f"/api/admin/users/{USER_B_ID}",
        headers=headers,
        json={
            "display_name": "  Bobby  ",
            "avatar_url": "  https://example.com/bob.png  ",
            "bio": "  Robot guy  ",
            "is_verified": False,
            "reputation": 42,
        },
    )
    assert response.status_code == 200
    user = response.get_json()["user"]
    assert set(user.keys()) == ADMIN_USER_KEYS
    assert user["id"] == USER_B_ID
    assert user["email"] == "bob@campus.edu"
    assert user["display_name"] == "Bobby"
    assert user["avatar_url"] == "https://example.com/bob.png"
    assert user["bio"] == "Robot guy"
    assert user["is_verified"] is False
    assert user["reputation"] == 42
    assert user["updated_at"] != "2026-01-01T09:05:00+00:00"

    stored = db.find_profile(USER_B_ID)
    assert stored["display_name"] == "Bobby"
    assert stored["avatar_url"] == "https://example.com/bob.png"
    assert stored["bio"] == "Robot guy"
    assert stored["is_verified"] is False
    assert stored["reputation"] == 42

    call = db.admin_rpc_calls[-1]
    assert call["name"] == "admin_update_profile"
    assert call["token"] == ADMIN_SECRET_KEY
    assert call["payload"]["p_admin_id"] == USER_A_ID
    assert call["payload"]["p_user_id"] == USER_B_ID
    assert call["payload"]["p_patch"] == {
        "display_name": "Bobby",
        "avatar_url": "https://example.com/bob.png",
        "bio": "Robot guy",
        "is_verified": False,
        "reputation": 42,
    }

    assert len(db.admin_audit_log) == 1
    audit = db.admin_audit_log[0]
    assert audit["admin_id"] == USER_A_ID
    assert audit["target_user_id"] == USER_B_ID
    assert audit["action"] == "profile.update"
    assert audit["details"]["fields"] == [
        "avatar_url",
        "bio",
        "display_name",
        "is_verified",
        "reputation",
    ]
    assert audit["details"]["patch"]["reputation"] == 42

    response = client.patch(
        f"/api/admin/users/{USER_B_ID}",
        headers=headers,
        json={"avatar_url": None, "bio": "   "},
    )
    assert response.status_code == 200
    user = response.get_json()["user"]
    assert user["avatar_url"] is None
    assert user["bio"] is None
    assert user["display_name"] == "Bobby"
    assert user["reputation"] == 42
    assert user["is_verified"] is False

    assert len(db.admin_audit_log) == 2
    audit = db.admin_audit_log[1]
    assert audit["details"]["fields"] == ["avatar_url", "bio"]
    assert audit["details"]["patch"] == {"avatar_url": None, "bio": None}


def test_admin_patch_accepts_reputation_boundaries_and_clears_avatar(client, db):
    headers = _admin_headers(client)
    response = client.patch(
        f"/api/admin/users/{USER_OAUTH_GOOGLE_ID}",
        headers=headers,
        json={"reputation": 0, "is_verified": True, "avatar_url": ""},
    )
    assert response.status_code == 200
    user = response.get_json()["user"]
    assert user["reputation"] == 0
    assert user["is_verified"] is True
    assert user["avatar_url"] is None
    assert db.find_profile(USER_OAUTH_GOOGLE_ID)["reputation"] == 0

    response = client.patch(
        f"/api/admin/users/{USER_OAUTH_GOOGLE_ID}",
        headers=headers,
        json={"reputation": 1000000},
    )
    assert response.status_code == 200
    assert response.get_json()["user"]["reputation"] == 1000000
    assert db.find_profile(USER_OAUTH_GOOGLE_ID)["is_verified"] is True


@pytest.mark.parametrize(
    "payload",
    [
        {},
        {"extra": "field"},
        {"display_name": "Bob", "role": "admin"},
        {"display_name": "   "},
        {"display_name": "x" * 81},
        {"display_name": None},
        {"display_name": 123},
        {"reputation": -1},
        {"reputation": 1000001},
        {"reputation": 1.5},
        {"reputation": "5"},
        {"reputation": True},
        {"reputation": None},
        {"is_verified": "yes"},
        {"is_verified": None},
        {"is_verified": 1},
        {"avatar_url": "http://example.com/a.png"},
        {"avatar_url": "ftp://example.com/a.png"},
        {"avatar_url": "javascript:alert(1)"},
        {"avatar_url": "https://exa mple.com/a.png"},
        {"avatar_url": "https://example.com/" + "a" * 500},
        {"bio": "x" * 301},
        {"bio": 123},
    ],
)
def test_admin_patch_validation_errors(client, db, payload):
    response = client.patch(
        f"/api/admin/users/{USER_B_ID}",
        headers=_admin_headers(client),
        json=payload,
    )
    assert response.status_code == 422
    assert response.get_json()["error"]["code"] == "validation_error"
    assert db.find_profile(USER_B_ID)["display_name"] == "Bob"
    assert db.find_profile(USER_B_ID)["reputation"] == 5
    assert db.admin_audit_log == []


def test_admin_patch_missing_user_returns_404(client, db):
    response = client.patch(
        f"/api/admin/users/{MISSING_USER_ID}",
        headers=_admin_headers(client),
        json={"bio": "No profile"},
    )
    assert response.status_code == 404
    error = response.get_json()["error"]
    assert error["code"] == "profile_not_found"
    assert error["message"] == "Profile not found."
    assert db.admin_audit_log == []


def test_admin_patch_invalid_uuid_returns_404(client, db):
    response = client.patch(
        "/api/admin/users/not-a-uuid",
        headers=_admin_headers(client),
        json={"bio": "No profile"},
    )
    assert response.status_code == 404
    error = response.get_json()["error"]
    assert error["code"] == "profile_not_found"
    assert error["message"] == "Profile not found."
    assert db.admin_audit_log == []


def test_admin_patch_missing_admin_client_config_returns_503(
    app, client, monkeypatch
):
    token = _admin_token(client)
    monkeypatch.setitem(app.config, "SUPABASE_ADMIN_CLIENT_FACTORY", None)
    monkeypatch.setitem(app.config, "SUPABASE_SECRET_KEY", "")
    response = client.patch(
        f"/api/admin/users/{USER_B_ID}",
        headers={**auth(TOKEN_A), "X-Admin-Token": token},
        json={"bio": "Nope"},
    )
    assert response.status_code == 503
    assert response.get_json()["error"]["code"] == "admin_not_configured"


def test_admin_patch_non_allowlisted_user_is_403(app, client):
    token = _crafted_token(app, sub=USER_B_ID, email="bob@campus.edu")
    response = client.patch(
        f"/api/admin/users/{USER_A_ID}",
        headers={**auth(TOKEN_B), "X-Admin-Token": token},
        json={"bio": "Nope"},
    )
    assert response.status_code == 403
    assert response.get_json()["error"]["code"] == "admin_forbidden"


# --- CORS -----------------------------------------------------------------


def test_cors_preflight_allows_admin_token_header(client):
    response = client.options(
        "/api/admin/users",
        headers={
            "Origin": "http://localhost:3000",
            "Access-Control-Request-Method": "GET",
            "Access-Control-Request-Headers": "Authorization, X-Admin-Token",
        },
    )
    assert response.status_code in (200, 204)
    assert response.headers.get(
        "Access-Control-Allow-Origin"
    ) == "http://localhost:3000"
    allow_headers = response.headers.get("Access-Control-Allow-Headers", "")
    assert "X-Admin-Token" in allow_headers


# --- Cache headers ---------------------------------------------------------


def test_private_api_responses_are_not_cached(client):
    me_response = client.get("/api/me", headers=auth(TOKEN_A))
    assert me_response.status_code == 200
    assert "no-store" in me_response.headers.get("Cache-Control", "")

    login = _login(client)
    assert login.status_code == 200
    token = login.get_json()["admin_session"]["token"]
    users_response = client.get(
        "/api/admin/users", headers={**auth(TOKEN_A), "X-Admin-Token": token}
    )
    assert users_response.status_code == 200
    assert "no-store" in users_response.headers.get("Cache-Control", "")
    assert users_response.headers.get("Pragma") == "no-cache"

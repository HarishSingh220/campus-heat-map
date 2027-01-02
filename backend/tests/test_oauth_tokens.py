"""Regression tests: OAuth-issued Supabase tokens work unchanged."""

import pytest

from tests.fakes import (
    TOKEN_EMAIL_PASSWORD,
    TOKEN_OAUTH_GITHUB,
    TOKEN_OAUTH_GITHUB_NO_EMAIL,
    TOKEN_OAUTH_GOOGLE,
    TOKEN_OAUTH_GOOGLE_NON_NSUT,
    TOKEN_OAUTH_UNVERIFIED_GITHUB,
    TOKEN_OAUTH_UNVERIFIED_GOOGLE,
    USER_A_ID,
    USER_OAUTH_GITHUB_ID,
    USER_OAUTH_GOOGLE_ID,
    USER_OAUTH_NO_EMAIL_ID,
    USER_OAUTH_UNVERIFIED_ID,
    auth,
)

USER_KEYS = {
    "id",
    "email",
    "display_name",
    "avatar_url",
    "bio",
    "is_verified",
    "reputation",
    "created_at",
}

UNVERIFIED_OAUTH_TOKENS = [
    TOKEN_OAUTH_UNVERIFIED_GOOGLE,
    TOKEN_OAUTH_UNVERIFIED_GITHUB,
]


def _valid_topic_payload():
    from datetime import datetime, timedelta, timezone

    now = datetime.now(timezone.utc)
    return {
        "event_name": "OAuth Mixer",
        "description": "Meet new people.",
        "host": "Student Union",
        "society": "Events Club",
        "location": {
            "name": "Main Quad",
            "lat": 12.9716,
            "lng": 77.5946,
        },
        "starts_at": (now + timedelta(days=2)).isoformat(),
        "ends_at": (now + timedelta(days=2, hours=2)).isoformat(),
    }


@pytest.mark.parametrize(
    "token,user_id,email",
    [
        (TOKEN_OAUTH_GOOGLE, USER_OAUTH_GOOGLE_ID, "grace@nsut.ac.in"),
        (
            TOKEN_OAUTH_GITHUB,
            USER_OAUTH_GITHUB_ID,
            "gabe@users.noreply.github.com",
        ),
    ],
)
def test_oauth_provider_token_get_me_returns_unchanged_shape(
    client, token, user_id, email
):
    response = client.get("/api/me", headers=auth(token))
    assert response.status_code == 200
    body = response.get_json()
    assert set(body.keys()) == {"user"}
    user = body["user"]
    assert set(user.keys()) == USER_KEYS
    assert user["id"] == user_id
    assert user["email"] == email
    assert user["is_verified"] is True


def test_oauth_token_without_email_claim_authenticates_with_null_email(
    client,
):
    response = client.get(
        "/api/me", headers=auth(TOKEN_OAUTH_GITHUB_NO_EMAIL)
    )
    assert response.status_code == 200
    body = response.get_json()
    assert set(body.keys()) == {"user"}
    user = body["user"]
    assert set(user.keys()) == USER_KEYS
    assert user["id"] == USER_OAUTH_NO_EMAIL_ID
    assert user["email"] is None
    assert user["display_name"] == "Noah"
    assert user["is_verified"] is True


def test_oauth_token_without_email_claim_can_patch_profile(client):
    response = client.patch(
        "/api/me",
        headers=auth(TOKEN_OAUTH_GITHUB_NO_EMAIL),
        json={"bio": "Still here"},
    )
    assert response.status_code == 200
    user = response.get_json()["user"]
    assert set(user.keys()) == USER_KEYS
    assert user["email"] is None
    assert user["bio"] == "Still here"


@pytest.mark.parametrize("token", UNVERIFIED_OAUTH_TOKENS)
def test_oauth_unverified_profile_reports_is_verified_false(client, token):
    response = client.get("/api/me", headers=auth(token))
    assert response.status_code == 200
    user = response.get_json()["user"]
    assert set(user.keys()) == USER_KEYS
    assert user["id"] == USER_OAUTH_UNVERIFIED_ID
    assert user["is_verified"] is False


@pytest.mark.parametrize("token", UNVERIFIED_OAUTH_TOKENS)
def test_oauth_unverified_profile_cannot_create_topic(client, db, token):
    before = len(db.topics)
    response = client.post(
        "/api/forum/topics",
        headers=auth(token),
        json=_valid_topic_payload(),
    )
    assert response.status_code == 403
    assert response.get_json()["error"]["code"] == "not_verified"
    assert len(db.topics) == before


@pytest.mark.parametrize("token", UNVERIFIED_OAUTH_TOKENS)
def test_oauth_unverified_profile_cannot_patch_is_verified(
    client, db, token
):
    response = client.patch(
        "/api/me",
        headers=auth(token),
        json={"display_name": "Una", "is_verified": True},
    )
    assert response.status_code == 422
    assert response.get_json()["error"]["code"] == "validation_error"
    assert db.find_profile(USER_OAUTH_UNVERIFIED_ID)["is_verified"] is False


def test_email_password_provider_is_rejected_on_me(client):
    response = client.get("/api/me", headers=auth(TOKEN_EMAIL_PASSWORD))
    assert response.status_code == 403
    error = response.get_json()["error"]
    assert error["code"] == "oauth_required"
    assert error["message"] == "Only Google and GitHub sign-in is supported."


def test_email_password_provider_is_rejected_on_forum(client, db):
    before = len(db.topics)
    response = client.get("/api/forum/topics", headers=auth(TOKEN_EMAIL_PASSWORD))
    assert response.status_code == 403
    assert response.get_json()["error"]["code"] == "oauth_required"
    assert len(db.topics) == before


def test_google_non_nsut_email_is_rejected_on_me(client):
    response = client.get(
        "/api/me", headers=auth(TOKEN_OAUTH_GOOGLE_NON_NSUT)
    )
    assert response.status_code == 403
    error = response.get_json()["error"]
    assert error["code"] == "google_domain_not_allowed"
    assert error["message"] == (
        "Google sign-in is limited to @nsut.ac.in accounts."
    )


def test_google_non_nsut_email_is_rejected_on_forum(client):
    response = client.get(
        "/api/forum/topics", headers=auth(TOKEN_OAUTH_GOOGLE_NON_NSUT)
    )
    assert response.status_code == 403
    assert response.get_json()["error"]["code"] == "google_domain_not_allowed"


def test_google_non_nsut_email_is_rejected_on_me_patch(client, db):
    response = client.patch(
        "/api/me",
        headers=auth(TOKEN_OAUTH_GOOGLE_NON_NSUT),
        json={"bio": "Should not save"},
    )
    assert response.status_code == 403
    assert response.get_json()["error"]["code"] == "google_domain_not_allowed"
    assert db.profile_patch_payloads == []


@pytest.mark.parametrize(
    "email",
    [
        None,
        "",
        "plainaddress",
        "@nsut.ac.in",
        "two@@nsut.ac.in",
        "user@sub.nsut.ac.in",
        "user@nsut.ac.in.evil.com",
        "user @nsut.ac.in",
    ],
)
def test_google_provider_requires_valid_nsut_email(
    app, client, monkeypatch, email
):
    base = {
        "sub": USER_OAUTH_GOOGLE_ID,
        "aud": "authenticated",
        "iss": "https://test-project.supabase.co/auth/v1",
        "exp": 4102444800,
        "role": "authenticated",
        "app_metadata": {"provider": "google", "providers": ["google"]},
    }
    if email is not None:
        base["email"] = email

    monkeypatch.setitem(app.config, "VERIFY_TOKEN", lambda token: base)
    response = client.get("/api/me", headers={"Authorization": "Bearer x"})
    assert response.status_code == 403
    assert response.get_json()["error"]["code"] == "google_domain_not_allowed"


def test_google_unverified_email_claim_is_rejected(app, client, monkeypatch):
    claims = {
        "sub": USER_OAUTH_GOOGLE_ID,
        "email": "grace@nsut.ac.in",
        "email_verified": False,
        "aud": "authenticated",
        "iss": "https://test-project.supabase.co/auth/v1",
        "exp": 4102444800,
        "role": "authenticated",
        "app_metadata": {"provider": "google", "providers": ["google"]},
    }
    monkeypatch.setitem(app.config, "VERIFY_TOKEN", lambda token: claims)
    response = client.get("/api/me", headers={"Authorization": "Bearer x"})
    assert response.status_code == 403
    assert response.get_json()["error"]["code"] == "google_domain_not_allowed"


def test_provider_falls_back_to_providers_list(app, client, monkeypatch):
    claims = {
        "sub": USER_A_ID,
        "email": "alice@campus.edu",
        "aud": "authenticated",
        "iss": "https://test-project.supabase.co/auth/v1",
        "exp": 4102444800,
        "role": "authenticated",
        "app_metadata": {"providers": ["github"]},
    }
    monkeypatch.setitem(app.config, "VERIFY_TOKEN", lambda token: claims)
    response = client.get("/api/me", headers={"Authorization": "Bearer x"})
    assert response.status_code == 200
    assert response.get_json()["user"]["id"] == USER_A_ID


@pytest.mark.parametrize(
    "app_metadata",
    [
        None,
        {},
        {"provider": ""},
        {"provider": "   ", "providers": []},
        {"provider": "email", "providers": ["email"]},
    ],
)
def test_missing_or_other_provider_is_rejected(
    app, client, monkeypatch, app_metadata
):
    claims = {
        "sub": USER_A_ID,
        "email": "alice@campus.edu",
        "aud": "authenticated",
        "iss": "https://test-project.supabase.co/auth/v1",
        "exp": 4102444800,
        "role": "authenticated",
    }
    if app_metadata is not None:
        claims["app_metadata"] = app_metadata
    monkeypatch.setitem(app.config, "VERIFY_TOKEN", lambda token: claims)
    response = client.get("/api/me", headers={"Authorization": "Bearer x"})
    assert response.status_code == 403
    assert response.get_json()["error"]["code"] == "oauth_required"

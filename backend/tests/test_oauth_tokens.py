"""Regression tests: OAuth-issued Supabase tokens work unchanged."""

import pytest

from tests.fakes import (
    TOKEN_OAUTH_GITHUB,
    TOKEN_OAUTH_GITHUB_NO_EMAIL,
    TOKEN_OAUTH_GOOGLE,
    TOKEN_OAUTH_UNVERIFIED_GITHUB,
    TOKEN_OAUTH_UNVERIFIED_GOOGLE,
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
    "created_at",
}

UNVERIFIED_OAUTH_TOKENS = [
    TOKEN_OAUTH_UNVERIFIED_GOOGLE,
    TOKEN_OAUTH_UNVERIFIED_GITHUB,
]


def _valid_topic_payload():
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
    }


@pytest.mark.parametrize(
    "token,user_id,email",
    [
        (TOKEN_OAUTH_GOOGLE, USER_OAUTH_GOOGLE_ID, "grace@gmail.com"),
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

import pytest

from tests.fakes import (
    TOKEN_A,
    TOKEN_B,
    TOKEN_NO_PROFILE,
    TOKEN_UNVERIFIED,
    TOPIC_A_ID,
    TOPIC_B_ID,
    TOPIC_C_ID,
    USER_A_ID,
    USER_B_ID,
    USER_NO_PROFILE_ID,
    USER_UNVERIFIED_ID,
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


def test_get_me_success(client, db):
    response = client.get("/api/me", headers=auth(TOKEN_A))
    assert response.status_code == 200
    user = response.get_json()["user"]
    assert set(user.keys()) == USER_KEYS
    assert user["id"] == USER_A_ID
    assert user["email"] == "alice@campus.edu"
    assert user["display_name"] == "Alice"
    assert user["is_verified"] is True
    assert user["reputation"] == 12
    assert user["created_at"] == "2026-01-01T09:00:00+00:00"
    assert db.profile_gets[-1]["select"] == (
        "id,display_name,avatar_url,bio,is_verified,reputation,created_at"
    )
    assert db.profile_gets[-1]["select"] != "*"


def test_get_me_is_scoped_to_token_user_not_query(client):
    response = client.get(
        f"/api/me?user_id={USER_A_ID}", headers=auth(TOKEN_B)
    )
    assert response.status_code == 200
    user = response.get_json()["user"]
    assert user["id"] == USER_B_ID
    assert user["email"] == "bob@campus.edu"
    assert user["display_name"] == "Bob"


def test_get_me_requires_auth(client):
    response = client.get("/api/me")
    assert response.status_code == 401
    assert response.get_json()["error"]["code"] == "unauthorized"


def test_get_me_missing_profile_returns_profile_not_found(client):
    response = client.get("/api/me", headers=auth(TOKEN_NO_PROFILE))
    assert response.status_code == 404
    assert response.get_json()["error"]["code"] == "profile_not_found"


def test_patch_me_success_updates_only_provided_fields(client, db):
    response = client.patch(
        "/api/me",
        headers=auth(TOKEN_A),
        json={
            "display_name": "  Alice Updated  ",
            "bio": "  New bio  ",
            "avatar_url": "https://example.com/avatar.jpg",
        },
    )
    assert response.status_code == 200
    user = response.get_json()["user"]
    assert set(user.keys()) == USER_KEYS
    assert user["id"] == USER_A_ID
    assert user["display_name"] == "Alice Updated"
    assert user["bio"] == "New bio"
    assert user["avatar_url"] == "https://example.com/avatar.jpg"

    stored = db.find_profile(USER_A_ID)
    assert stored["display_name"] == "Alice Updated"
    assert stored["bio"] == "New bio"
    assert stored["avatar_url"] == "https://example.com/avatar.jpg"
    assert stored["updated_at"] != "2026-01-01T09:00:00+00:00"
    sent_payload = db.profile_patch_payloads[-1]
    assert set(sent_payload.keys()) == {"display_name", "bio", "avatar_url"}
    assert "updated_at" not in sent_payload


def test_patch_me_partial_update_leaves_other_fields(client, db):
    response = client.patch(
        "/api/me",
        headers=auth(TOKEN_A),
        json={"bio": None, "avatar_url": "   "},
    )
    assert response.status_code == 200
    user = response.get_json()["user"]
    assert user["bio"] is None
    assert user["avatar_url"] is None
    assert user["display_name"] == "Alice"
    stored = db.find_profile(USER_A_ID)
    assert stored["display_name"] == "Alice"
    assert stored["is_verified"] is True
    sent_payload = db.profile_patch_payloads[-1]
    assert set(sent_payload.keys()) == {"bio", "avatar_url"}
    assert "updated_at" not in sent_payload


def test_patch_me_only_updates_token_user(client, db):
    response = client.patch(
        f"/api/me?user_id={USER_A_ID}",
        headers=auth(TOKEN_B),
        json={"display_name": "Bobby"},
    )
    assert response.status_code == 200
    assert response.get_json()["user"]["id"] == USER_B_ID
    assert response.get_json()["user"]["display_name"] == "Bobby"
    assert db.find_profile(USER_A_ID)["display_name"] == "Alice"


def test_patch_me_requires_auth_and_does_not_change_data(client, db):
    response = client.patch("/api/me", json={"display_name": "Hacker"})
    assert response.status_code == 401
    assert response.get_json()["error"]["code"] == "unauthorized"
    assert db.find_profile(USER_A_ID)["display_name"] == "Alice"


def test_patch_me_missing_profile_returns_404(client):
    response = client.patch(
        "/api/me", headers=auth(TOKEN_NO_PROFILE), json={"display_name": "Dan"}
    )
    assert response.status_code == 404
    assert response.get_json()["error"]["code"] == "profile_not_found"


@pytest.mark.parametrize(
    "payload",
    [
        {},
        {"display_name": "   "},
        {"display_name": "x" * 81},
        {"display_name": None},
        {"bio": "x" * 301},
        {"avatar_url": "http://example.com/a.png"},
        {"avatar_url": "ftp://example.com/a.png"},
        {"avatar_url": "javascript:alert(1)"},
        {"avatar_url": "data:image/png;base64,AAAA"},
        {"avatar_url": "https://example.com/" + "a" * 500},
        {"extra": "field"},
    ],
)
def test_patch_me_validation_errors(client, payload):
    response = client.patch("/api/me", headers=auth(TOKEN_A), json=payload)
    assert response.status_code == 422
    assert response.get_json()["error"]["code"] == "validation_error"


def test_patch_me_cannot_change_is_verified(client, db):
    response = client.patch(
        "/api/me",
        headers=auth(TOKEN_UNVERIFIED),
        json={"display_name": "Cara", "is_verified": True},
    )
    assert response.status_code == 422
    assert response.get_json()["error"]["code"] == "validation_error"
    assert db.find_profile(USER_UNVERIFIED_ID)["is_verified"] is False


def test_patch_me_cannot_change_reputation(client, db):
    response = client.patch(
        "/api/me",
        headers=auth(TOKEN_A),
        json={"reputation": 1000000},
    )
    assert response.status_code == 422
    assert response.get_json()["error"]["code"] == "validation_error"
    assert db.find_profile(USER_A_ID)["reputation"] == 12


def test_get_me_reputation_defaults_to_zero(client):
    response = client.get("/api/me", headers=auth(TOKEN_UNVERIFIED))
    assert response.status_code == 200
    user = response.get_json()["user"]
    assert set(user.keys()) == USER_KEYS
    assert user["reputation"] == 0


def test_patch_me_returns_reputation_and_preserves_it(client, db):
    response = client.patch(
        "/api/me", headers=auth(TOKEN_A), json={"bio": "Updated bio"}
    )
    assert response.status_code == 200
    user = response.get_json()["user"]
    assert set(user.keys()) == USER_KEYS
    assert user["reputation"] == 12
    assert db.find_profile(USER_A_ID)["reputation"] == 12


def test_my_reactions_dedupes_and_orders_by_latest_reaction(client, db):
    # Bob reacts to topic C; this must never appear in Alice's reaction history.
    db.reactions.append(
        {
            "topic_id": TOPIC_C_ID,
            "user_id": USER_B_ID,
            "emoji": "🔥",
            "created_at": "2026-01-07T10:00:00+00:00",
        }
    )

    response = client.get("/api/me/reactions", headers=auth(TOKEN_A))
    assert response.status_code == 200
    body = response.get_json()
    assert body["total"] == 2
    assert [item["id"] for item in body["items"]] == [TOPIC_B_ID, TOPIC_A_ID]

    first = body["items"][0]
    assert first["reacted_at"] == "2026-01-06T10:00:00+00:00"
    assert first["my_reactions"] == ["🎉"]
    assert first["reaction_count"] == 1

    second = body["items"][1]
    assert second["reacted_at"] == "2026-01-03T10:00:00+00:00"
    assert second["my_reactions"] == ["👍", "❤️"]
    assert second["reaction_count"] == 3
    assert second["reactions"] == [
        {"emoji": "👍", "count": 2, "reacted_by_me": True},
        {"emoji": "❤️", "count": 1, "reacted_by_me": True},
    ]
    for item in body["items"]:
        for summary in item["reactions"]:
            assert set(summary.keys()) == {"emoji", "count", "reacted_by_me"}
        assert "user_id" not in item
    assert db.rpc_calls == [[TOPIC_B_ID, TOPIC_A_ID]]


def test_my_reactions_pagination(client, db):
    response = client.get(
        "/api/me/reactions?limit=1&offset=0", headers=auth(TOKEN_A)
    )
    assert response.status_code == 200
    body = response.get_json()
    assert body["total"] == 2
    assert [item["id"] for item in body["items"]] == [TOPIC_B_ID]

    response = client.get(
        "/api/me/reactions?limit=1&offset=1", headers=auth(TOKEN_A)
    )
    assert response.status_code == 200
    body = response.get_json()
    assert body["total"] == 2
    assert [item["id"] for item in body["items"]] == [TOPIC_A_ID]

    response = client.get(
        "/api/me/reactions?limit=20&offset=10", headers=auth(TOKEN_A)
    )
    assert response.status_code == 200
    assert response.get_json() == {"items": [], "total": 2}
    assert db.rpc_calls == [[TOPIC_B_ID], [TOPIC_A_ID]]


@pytest.mark.parametrize("query", ["limit=0", "limit=51", "limit=abc", "offset=-1"])
def test_my_reactions_rejects_bad_pagination(client, query):
    response = client.get(f"/api/me/reactions?{query}", headers=auth(TOKEN_A))
    assert response.status_code == 422
    assert response.get_json()["error"]["code"] == "validation_error"


def test_my_reactions_requires_auth(client):
    response = client.get("/api/me/reactions")
    assert response.status_code == 401
    assert response.get_json()["error"]["code"] == "unauthorized"


def test_my_reactions_for_other_user_does_not_mix(client, db):
    response = client.get("/api/me/reactions", headers=auth(TOKEN_B))
    assert response.status_code == 200
    body = response.get_json()
    assert body["total"] == 1
    assert [item["id"] for item in body["items"]] == [TOPIC_A_ID]
    assert body["items"][0]["my_reactions"] == ["👍"]
    assert body["items"][0]["reacted_at"] == "2026-01-04T10:00:00+00:00"
    assert db.rpc_calls == [[TOPIC_A_ID]]

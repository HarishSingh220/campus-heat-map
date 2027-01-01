import pytest

from tests.fakes import (
    COMMENT_A_ID,
    COMMENT_B_ID,
    TOKEN_A,
    TOKEN_B,
    TOKEN_NO_PROFILE,
    TOKEN_UNVERIFIED,
    TOPIC_A_ID,
    TOPIC_B_ID,
    TOPIC_C_ID,
    USER_A_ID,
    USER_B_ID,
    USER_UNVERIFIED_ID,
    auth,
)

TOPIC_KEYS = {
    "id",
    "event_name",
    "description",
    "host",
    "society",
    "location",
    "author",
    "created_at",
    "starts_at",
    "ends_at",
    "all_day",
    "timezone",
    "status",
    "cancelled_reason",
    "rescheduled_from",
    "pinned_update",
    "society_ref",
    "capacity",
    "waitlist_enabled",
    "rsvp",
    "permissions",
    "comment_count",
    "reaction_count",
    "reactions",
    "my_reactions",
    "cover_image_url",
    "media",
    "saved_by_me",
    "save_count",
    "cohosts",
    "checked_in",
    "checkin_count",
    "feedback_summary",
    "my_feedback",
    "series",
}
AUTHOR_KEYS = {"id", "display_name", "avatar_url", "is_verified"}


def _future_iso(days=2, hours=0):
    from datetime import datetime, timedelta, timezone

    return (datetime.now(timezone.utc) + timedelta(days=days, hours=hours)).isoformat()


def valid_topic_payload(**overrides):
    payload = {
        "event_name": "Hack Night",
        "description": "Build something fun with friends.",
        "host": "Computer Science Society",
        "society": "CS Society",
        "location": {
            "name": "Library Steps",
            "lat": 12.9716,
            "lng": 77.5946,
            "place_id": "place-lib",
        },
        "starts_at": _future_iso(2),
        "ends_at": _future_iso(2, 3),
    }
    payload.update(overrides)
    return payload


def assert_no_key(obj, key):
    if isinstance(obj, dict):
        assert key not in obj
        for value in obj.values():
            assert_no_key(value, key)
    elif isinstance(obj, list):
        for value in obj:
            assert_no_key(value, key)


def test_list_topics_success_with_aggregates(client, db):
    response = client.get("/api/forum/topics", headers=auth(TOKEN_A))
    assert response.status_code == 200
    body = response.get_json()
    assert_no_key(body, "user_id")
    assert db.rpc_calls == [[TOPIC_B_ID, TOPIC_A_ID, TOPIC_C_ID]]
    assert body["total"] == 3
    assert [item["id"] for item in body["items"]] == [
        TOPIC_B_ID,
        TOPIC_A_ID,
        TOPIC_C_ID,
    ]

    topic_a = body["items"][1]
    assert set(topic_a.keys()) == TOPIC_KEYS
    assert set(topic_a["author"].keys()) == AUTHOR_KEYS
    assert topic_a["author"] == {
        "id": USER_A_ID,
        "display_name": "Alice",
        "avatar_url": "https://example.com/alice.png",
        "is_verified": True,
    }
    assert topic_a["location"] == {
        "name": "Main Quad",
        "lat": 12.9716,
        "lng": 77.5946,
        "place_id": "place-quad",
    }
    assert topic_a["comment_count"] == 2
    assert topic_a["reaction_count"] == 3
    assert topic_a["reactions"] == [
        {"emoji": "👍", "count": 2, "reacted_by_me": True},
        {"emoji": "❤️", "count": 1, "reacted_by_me": True},
    ]
    assert topic_a["my_reactions"] == ["👍", "❤️"]

    topic_b = body["items"][0]
    assert topic_b["author"]["id"] == USER_B_ID
    assert topic_b["author"]["is_verified"] is True
    assert topic_b["comment_count"] == 0
    assert topic_b["reaction_count"] == 1
    assert topic_b["reactions"] == [
        {"emoji": "🎉", "count": 1, "reacted_by_me": True}
    ]

    for item in body["items"]:
        for summary in item["reactions"]:
            assert set(summary.keys()) == {"emoji", "count", "reacted_by_me"}


def test_list_topics_pagination(client, db):
    response = client.get(
        "/api/forum/topics?limit=1&offset=0", headers=auth(TOKEN_A)
    )
    assert response.status_code == 200
    body = response.get_json()
    assert body["total"] == 3
    assert [item["id"] for item in body["items"]] == [TOPIC_B_ID]

    response = client.get(
        "/api/forum/topics?limit=1&offset=1", headers=auth(TOKEN_A)
    )
    assert response.status_code == 200
    body = response.get_json()
    assert body["total"] == 3
    assert [item["id"] for item in body["items"]] == [TOPIC_A_ID]

    response = client.get(
        "/api/forum/topics?limit=20&offset=10", headers=auth(TOKEN_A)
    )
    assert response.status_code == 200
    body = response.get_json()
    assert body == {"items": [], "total": 3}
    assert db.rpc_calls == [[TOPIC_B_ID], [TOPIC_A_ID]]


@pytest.mark.parametrize("query", ["limit=0", "limit=51", "limit=no", "offset=-2"])
def test_list_topics_rejects_bad_pagination(client, query):
    response = client.get(f"/api/forum/topics?{query}", headers=auth(TOKEN_A))
    assert response.status_code == 422
    assert response.get_json()["error"]["code"] == "validation_error"


def test_list_topics_requires_auth(client):
    response = client.get("/api/forum/topics")
    assert response.status_code == 401
    assert response.get_json()["error"]["code"] == "unauthorized"


def test_create_topic_success_as_verified_user(client, db):
    before = len(db.topics)
    response = client.post(
        "/api/forum/topics",
        headers=auth(TOKEN_A),
        json=valid_topic_payload(
            event_name="  Hack Night  ",
            description="  Build something fun  ",
            location={"name": "  Library Steps  ", "lat": -12.5, "lng": 77.5},
        ),
    )
    assert response.status_code == 201
    body = response.get_json()
    topic = body["topic"]
    assert body["series"] == [topic]
    assert set(topic.keys()) == TOPIC_KEYS
    assert topic["event_name"] == "Hack Night"
    assert topic["description"] == "Build something fun"
    assert topic["host"] == "Computer Science Society"
    assert topic["society"] == "CS Society"
    assert topic["location"] == {
        "name": "Library Steps",
        "lat": -12.5,
        "lng": 77.5,
        "place_id": None,
    }
    assert topic["author"] == {
        "id": USER_A_ID,
        "display_name": "Alice",
        "avatar_url": "https://example.com/alice.png",
        "is_verified": True,
    }
    assert topic["comment_count"] == 0
    assert topic["reaction_count"] == 0
    assert topic["reactions"] == []
    assert topic["my_reactions"] == []

    assert len(db.topics) == before + 1
    stored = next(row for row in db.topics if row["id"] == topic["id"])
    assert stored["author_id"] == USER_A_ID
    assert stored["location_lat"] == -12.5
    assert db.rpc_calls == [[topic["id"]]]


def test_create_topic_requires_auth(client, db):
    before = len(db.topics)
    response = client.post("/api/forum/topics", json=valid_topic_payload())
    assert response.status_code == 401
    assert response.get_json()["error"]["code"] == "unauthorized"
    assert len(db.topics) == before


def test_create_topic_unverified_user_forbidden(client, db):
    before = len(db.topics)
    response = client.post(
        "/api/forum/topics",
        headers=auth(TOKEN_UNVERIFIED),
        json=valid_topic_payload(),
    )
    assert response.status_code == 403
    body = response.get_json()
    assert body["error"]["code"] == "not_verified"
    assert body["error"]["message"] == "Only verified accounts can create topics."
    assert len(db.topics) == before


def test_create_topic_missing_profile_is_not_verified(client, db):
    before = len(db.topics)
    response = client.post(
        "/api/forum/topics",
        headers=auth(TOKEN_NO_PROFILE),
        json=valid_topic_payload(),
    )
    assert response.status_code == 403
    assert response.get_json()["error"]["code"] == "not_verified"
    assert len(db.topics) == before


@pytest.mark.parametrize(
    "payload",
    [
        valid_topic_payload(location={"name": "Quad", "lat": 91, "lng": 77}),
        valid_topic_payload(location={"name": "Quad", "lat": -90.01, "lng": 77}),
        valid_topic_payload(location={"name": "Quad", "lat": 12, "lng": 180.1}),
        valid_topic_payload(location={"name": "Quad", "lat": 12, "lng": -180.1}),
        valid_topic_payload(location={"name": "Quad", "lat": "north", "lng": 77}),
        {
            "event_name": "No location",
            "description": "Missing location object",
            "host": "Host",
            "society": "Society",
        },
        valid_topic_payload(event_name="   "),
        valid_topic_payload(event_name="x" * 121),
        valid_topic_payload(description="x" * 5001),
        valid_topic_payload(host="x" * 121),
        valid_topic_payload(society="x" * 121),
        valid_topic_payload(
            location={"name": "x" * 201, "lat": 12, "lng": 77}
        ),
        valid_topic_payload(
            location={"name": "Quad", "lat": 12, "lng": 77, "place_id": "p" * 256}
        ),
        valid_topic_payload(extra="field"),
        valid_topic_payload(author_id=USER_B_ID),
        valid_topic_payload(
            location={"name": "Quad", "lat": 12, "lng": 77, "extra": True}
        ),
    ],
)
def test_create_topic_validation_errors(client, db, payload):
    before = len(db.topics)
    response = client.post(
        "/api/forum/topics", headers=auth(TOKEN_A), json=payload
    )
    assert response.status_code == 422
    assert response.get_json()["error"]["code"] == "validation_error"
    assert len(db.topics) == before


def test_create_topic_malformed_json_is_400(client):
    response = client.post(
        "/api/forum/topics",
        headers={**auth(TOKEN_A), "Content-Type": "application/json"},
        data="{not valid json",
    )
    assert response.status_code == 400
    assert response.get_json()["error"]["code"] == "bad_request"


def test_get_topic_success_with_comments_oldest_first(client, db):
    response = client.get(
        f"/api/forum/topics/{TOPIC_A_ID}", headers=auth(TOKEN_B)
    )
    assert response.status_code == 200
    body = response.get_json()
    assert_no_key(body, "user_id")
    assert db.rpc_calls == [[TOPIC_A_ID]]
    topic = body["topic"]
    assert set(topic.keys()) == TOPIC_KEYS
    assert topic["id"] == TOPIC_A_ID
    assert topic["comment_count"] == 2
    # For Bob, ❤️ was only Alice's reaction and 👍 includes Bob's own reaction.
    assert topic["reactions"] == [
        {"emoji": "👍", "count": 2, "reacted_by_me": True},
        {"emoji": "❤️", "count": 1, "reacted_by_me": False},
    ]
    assert topic["my_reactions"] == ["👍"]

    comments = body["comments"]
    assert [comment["id"] for comment in comments] == [
        COMMENT_A_ID,
        COMMENT_B_ID,
    ]
    first = comments[0]
    assert set(first.keys()) == {
        "id",
        "topic_id",
        "body",
        "author",
        "created_at",
    }
    assert first["topic_id"] == TOPIC_A_ID
    assert first["body"] == "First comment"
    assert first["author"] == {
        "id": USER_A_ID,
        "display_name": "Alice",
        "avatar_url": "https://example.com/alice.png",
        "is_verified": True,
    }
    assert comments[1]["author"]["id"] == USER_B_ID


def test_get_topic_not_found(client):
    response = client.get(
        "/api/forum/topics/99999999-9999-9999-9999-999999999999",
        headers=auth(TOKEN_A),
    )
    assert response.status_code == 404
    assert response.get_json()["error"]["code"] == "not_found"


def test_get_topic_requires_auth(client):
    response = client.get(f"/api/forum/topics/{TOPIC_A_ID}")
    assert response.status_code == 401
    assert response.get_json()["error"]["code"] == "unauthorized"


def test_delete_topic_owner_success(client, db):
    response = client.delete(
        f"/api/forum/topics/{TOPIC_A_ID}", headers=auth(TOKEN_A)
    )
    assert response.status_code == 204
    assert response.data == b""
    assert all(row["id"] != TOPIC_A_ID for row in db.topics)
    assert all(row["topic_id"] != TOPIC_A_ID for row in db.comments)
    assert all(row["topic_id"] != TOPIC_A_ID for row in db.reactions)


def test_delete_topic_other_users_data_forbidden(client, db):
    response = client.delete(
        f"/api/forum/topics/{TOPIC_A_ID}", headers=auth(TOKEN_B)
    )
    assert response.status_code == 403
    assert response.get_json()["error"]["code"] == "forbidden"
    assert any(row["id"] == TOPIC_A_ID for row in db.topics)


def test_delete_topic_not_found(client):
    response = client.delete(
        "/api/forum/topics/99999999-9999-9999-9999-999999999999",
        headers=auth(TOKEN_A),
    )
    assert response.status_code == 404
    assert response.get_json()["error"]["code"] == "not_found"


def test_delete_topic_requires_auth(client, db):
    response = client.delete(f"/api/forum/topics/{TOPIC_A_ID}")
    assert response.status_code == 401
    assert response.get_json()["error"]["code"] == "unauthorized"
    assert any(row["id"] == TOPIC_A_ID for row in db.topics)

import pytest

from tests.fakes import (
    COMMENT_A_ID,
    COMMENT_B_ID,
    TOKEN_A,
    TOKEN_B,
    TOKEN_UNVERIFIED,
    TOPIC_A_ID,
    USER_A_ID,
    USER_B_ID,
    auth,
)

COMMENT_KEYS = {"id", "topic_id", "body", "author", "created_at"}


def test_create_comment_success_uses_token_author(client, db):
    before = len(db.comments)
    response = client.post(
        f"/api/forum/topics/{TOPIC_A_ID}/comments",
        headers=auth(TOKEN_B),
        json={"body": "  Nice event!  "},
    )
    assert response.status_code == 201
    comment = response.get_json()["comment"]
    assert set(comment.keys()) == COMMENT_KEYS
    assert comment["topic_id"] == TOPIC_A_ID
    assert comment["body"] == "Nice event!"
    assert comment["author"] == {
        "id": USER_B_ID,
        "display_name": "Bob",
        "avatar_url": None,
        "is_verified": True,
    }
    assert len(db.comments) == before + 1
    stored = next(row for row in db.comments if row["id"] == comment["id"])
    assert stored["author_id"] == USER_B_ID


def test_create_comment_unverified_user_can_comment(client):
    response = client.post(
        f"/api/forum/topics/{TOPIC_A_ID}/comments",
        headers=auth(TOKEN_UNVERIFIED),
        json={"body": "Can I still comment?"},
    )
    assert response.status_code == 201
    assert response.get_json()["comment"]["body"] == "Can I still comment?"


def test_create_comment_requires_auth(client, db):
    before = len(db.comments)
    response = client.post(
        f"/api/forum/topics/{TOPIC_A_ID}/comments", json={"body": "hello"}
    )
    assert response.status_code == 401
    assert response.get_json()["error"]["code"] == "unauthorized"
    assert len(db.comments) == before


def test_create_comment_topic_missing(client):
    response = client.post(
        "/api/forum/topics/99999999-9999-9999-9999-999999999999/comments",
        headers=auth(TOKEN_A),
        json={"body": "hello"},
    )
    assert response.status_code == 404
    assert response.get_json()["error"]["code"] == "not_found"


@pytest.mark.parametrize(
    "payload",
    [
        {},
        {"body": "   "},
        {"body": "x" * 2001},
        {"body": "hi", "extra": "no"},
        {"body": "hi", "author_id": USER_A_ID},
    ],
)
def test_create_comment_validation_errors(client, db, payload):
    before = len(db.comments)
    response = client.post(
        f"/api/forum/topics/{TOPIC_A_ID}/comments",
        headers=auth(TOKEN_A),
        json=payload,
    )
    assert response.status_code == 422
    assert response.get_json()["error"]["code"] == "validation_error"
    assert len(db.comments) == before


def test_delete_comment_owner_success(client, db):
    response = client.delete(
        f"/api/forum/comments/{COMMENT_A_ID}", headers=auth(TOKEN_A)
    )
    assert response.status_code == 204
    assert response.data == b""
    assert all(row["id"] != COMMENT_A_ID for row in db.comments)

    topic_response = client.get(
        f"/api/forum/topics/{TOPIC_A_ID}", headers=auth(TOKEN_A)
    )
    assert [c["id"] for c in topic_response.get_json()["comments"]] == [
        COMMENT_B_ID
    ]


def test_delete_comment_other_users_data_forbidden(client, db):
    response = client.delete(
        f"/api/forum/comments/{COMMENT_B_ID}", headers=auth(TOKEN_A)
    )
    assert response.status_code == 403
    assert response.get_json()["error"]["code"] == "forbidden"
    assert any(row["id"] == COMMENT_B_ID for row in db.comments)

    response = client.delete(
        f"/api/forum/comments/{COMMENT_A_ID}", headers=auth(TOKEN_B)
    )
    assert response.status_code == 403
    assert any(row["id"] == COMMENT_A_ID for row in db.comments)


def test_delete_comment_not_found(client):
    response = client.delete(
        "/api/forum/comments/99999999-9999-9999-9999-999999999999",
        headers=auth(TOKEN_A),
    )
    assert response.status_code == 404
    assert response.get_json()["error"]["code"] == "not_found"


def test_delete_comment_requires_auth(client, db):
    response = client.delete(f"/api/forum/comments/{COMMENT_A_ID}")
    assert response.status_code == 401
    assert response.get_json()["error"]["code"] == "unauthorized"
    assert any(row["id"] == COMMENT_A_ID for row in db.comments)

from urllib.parse import quote

import pytest

from tests.fakes import (
    TOKEN_A,
    TOKEN_B,
    TOPIC_A_ID,
    TOPIC_C_ID,
    USER_A_ID,
    USER_B_ID,
    auth,
)


def reaction_path(topic_id, emoji):
    return f"/api/forum/topics/{topic_id}/reactions/{quote(emoji, safe='')}"


def test_put_reaction_aggregates_and_is_idempotent(client, db):
    response = client.put(
        reaction_path(TOPIC_C_ID, "👍"), headers=auth(TOKEN_A)
    )
    assert response.status_code == 200
    assert response.get_json() == {
        "reactions": [
            {"emoji": "👍", "count": 1, "reacted_by_me": True}
        ]
    }

    # Same user, same emoji again: no duplicate row.
    response = client.put(
        reaction_path(TOPIC_C_ID, "👍"), headers=auth(TOKEN_A)
    )
    assert response.status_code == 200
    assert response.get_json()["reactions"] == [
        {"emoji": "👍", "count": 1, "reacted_by_me": True}
    ]
    assert (
        len(
            [
                row
                for row in db.reactions
                if row["topic_id"] == TOPIC_C_ID
            ]
        )
        == 1
    )

    # Another user reacts with a different emoji.
    response = client.put(
        reaction_path(TOPIC_C_ID, "❤️"), headers=auth(TOKEN_B)
    )
    assert response.status_code == 200
    reactions = response.get_json()["reactions"]
    assert reactions == [
        {"emoji": "❤️", "count": 1, "reacted_by_me": True},
        {"emoji": "👍", "count": 1, "reacted_by_me": False},
    ]

    # Another user adds the same emoji: count aggregates, mine is per caller.
    response = client.put(
        reaction_path(TOPIC_C_ID, "👍"), headers=auth(TOKEN_B)
    )
    assert response.status_code == 200
    reactions = response.get_json()["reactions"]
    assert reactions[0] == {
        "emoji": "👍",
        "count": 2,
        "reacted_by_me": True,
    }
    assert reactions[1] == {
        "emoji": "❤️",
        "count": 1,
        "reacted_by_me": True,
    }

    # Tie on count falls back to emoji ordering.
    response = client.put(
        reaction_path(TOPIC_C_ID, "❤️"), headers=auth(TOKEN_A)
    )
    assert response.status_code == 200
    reactions = response.get_json()["reactions"]
    assert reactions == [
        {"emoji": "❤️", "count": 2, "reacted_by_me": True},
        {"emoji": "👍", "count": 2, "reacted_by_me": True},
    ]

    # Never return other users' IDs.
    raw = response.get_data(as_text=True)
    assert USER_A_ID not in raw
    assert USER_B_ID not in raw
    for summary in reactions:
        assert set(summary.keys()) == {"emoji", "count", "reacted_by_me"}
    assert len(db.rpc_calls) == 5
    assert all(call == [TOPIC_C_ID] for call in db.rpc_calls)


def test_put_reaction_handles_409_as_already_present(client, db):
    db.simulate_reaction_409 = True
    payload = {"topic_id": TOPIC_C_ID, "user_id": USER_A_ID, "emoji": "👍"}
    db.reactions.append({**payload, "created_at": "2026-01-01T00:00:00+00:00"})

    response = client.put(
        reaction_path(TOPIC_C_ID, "👍"), headers=auth(TOKEN_A)
    )
    assert response.status_code == 200
    assert response.get_json() == {
        "reactions": [
            {"emoji": "👍", "count": 1, "reacted_by_me": True}
        ]
    }
    assert db.rpc_calls == [[TOPIC_C_ID]]


def test_put_reaction_requires_auth(client, db):
    before = len(db.reactions)
    response = client.put(reaction_path(TOPIC_C_ID, "👍"))
    assert response.status_code == 401
    assert response.get_json()["error"]["code"] == "unauthorized"
    assert len(db.reactions) == before


@pytest.mark.parametrize("emoji", ["💩", "like", "👍🏽", "❤"])
def test_put_reaction_invalid_emoji(client, db, emoji):
    before = len(db.reactions)
    response = client.put(
        reaction_path(TOPIC_C_ID, emoji), headers=auth(TOKEN_A)
    )
    assert response.status_code == 422
    assert response.get_json()["error"]["code"] == "validation_error"
    assert len(db.reactions) == before
    assert db.rpc_calls == []


def test_put_reaction_topic_missing(client, db):
    response = client.put(
        reaction_path("99999999-9999-9999-9999-999999999999", "👍"),
        headers=auth(TOKEN_A),
    )
    assert response.status_code == 404
    assert response.get_json()["error"]["code"] == "not_found"
    assert db.rpc_calls == []


def test_delete_reaction_removes_only_callers_reaction_and_is_idempotent(
    client, db
):
    # Alice and Bob both reacted 👍 to topic A; Alice also reacted ❤️.
    response = client.delete(
        reaction_path(TOPIC_A_ID, "👍"), headers=auth(TOKEN_A)
    )
    assert response.status_code == 200
    assert response.get_json()["reactions"] == [
        {"emoji": "❤️", "count": 1, "reacted_by_me": True},
        {"emoji": "👍", "count": 1, "reacted_by_me": False},
    ]
    bobs = [
        row
        for row in db.reactions
        if row["topic_id"] == TOPIC_A_ID
        and row["user_id"] == USER_B_ID
        and row["emoji"] == "👍"
    ]
    assert len(bobs) == 1
    assert not any(
        row["topic_id"] == TOPIC_A_ID
        and row["user_id"] == USER_A_ID
        and row["emoji"] == "👍"
        for row in db.reactions
    )

    # Deleting again is idempotent and still leaves Bob's reaction untouched.
    response = client.delete(
        reaction_path(TOPIC_A_ID, "👍"), headers=auth(TOKEN_A)
    )
    assert response.status_code == 200
    assert response.get_json()["reactions"] == [
        {"emoji": "❤️", "count": 1, "reacted_by_me": True},
        {"emoji": "👍", "count": 1, "reacted_by_me": False},
    ]

    response = client.delete(
        reaction_path(TOPIC_A_ID, "❤️"), headers=auth(TOKEN_A)
    )
    assert response.status_code == 200
    assert response.get_json()["reactions"] == [
        {"emoji": "👍", "count": 1, "reacted_by_me": False}
    ]

    raw = response.get_data(as_text=True)
    assert USER_A_ID not in raw
    assert USER_B_ID not in raw
    assert db.rpc_calls == [[TOPIC_A_ID], [TOPIC_A_ID], [TOPIC_A_ID]]


def test_delete_reaction_requires_auth(client, db):
    before = len(db.reactions)
    response = client.delete(reaction_path(TOPIC_A_ID, "👍"))
    assert response.status_code == 401
    assert response.get_json()["error"]["code"] == "unauthorized"
    assert len(db.reactions) == before


def test_delete_reaction_invalid_emoji(client, db):
    before = len(db.reactions)
    response = client.delete(
        reaction_path(TOPIC_C_ID, "💩"), headers=auth(TOKEN_A)
    )
    assert response.status_code == 422
    assert response.get_json()["error"]["code"] == "validation_error"
    assert len(db.reactions) == before
    assert db.rpc_calls == []


def test_delete_reaction_topic_missing(client, db):
    response = client.delete(
        reaction_path("99999999-9999-9999-9999-999999999999", "👍"),
        headers=auth(TOKEN_A),
    )
    assert response.status_code == 404
    assert response.get_json()["error"]["code"] == "not_found"
    assert db.rpc_calls == []

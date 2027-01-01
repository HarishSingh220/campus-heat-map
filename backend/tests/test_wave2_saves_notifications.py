import copy
from datetime import datetime, timedelta, timezone

from tests.fakes import (
    SOCIETY_A_ID,
    SOCIETY_A_SLUG,
    SOCIETY_B_ID,
    TOKEN_A,
    TOKEN_B,
    TOKEN_UNVERIFIED,
    TOPIC_A_ID,
    TOPIC_B_ID,
    USER_A_ID,
    USER_B_ID,
    USER_UNVERIFIED_ID,
    auth,
)

MISSING_ID = "99999999-9999-9999-9999-999999999999"
NOTIFICATION_KEYS = {
    "id",
    "kind",
    "topic_id",
    "society_id",
    "event_name",
    "society_name",
    "society_slug",
    "starts_at",
    "created_at",
    "read_at",
}


def _future_iso(days=3, hours=0):
    return (
        datetime.now(timezone.utc) + timedelta(days=days, hours=hours)
    ).isoformat()


def _society_event_payload(**overrides):
    payload = {
        "event_name": "Robo Wars",
        "description": "Bots fight in the arena.",
        "host": "Robotics Club",
        "society": "Robotics Club",
        "society_id": SOCIETY_A_ID,
        "location": {
            "name": "Arena",
            "lat": 12.97,
            "lng": 77.59,
            "place_id": None,
        },
        "starts_at": _future_iso(4),
        "ends_at": _future_iso(4, 2),
        "status": "published",
    }
    payload.update(overrides)
    return payload


# ---------------------------------------------------------------------------
# Saves
# ---------------------------------------------------------------------------


def test_save_toggle_and_saved_events_list(client, db):
    response = client.put(
        f"/api/forum/topics/{TOPIC_A_ID}/save",
        json={"saved": True},
        headers=auth(TOKEN_A),
    )
    assert response.status_code == 200
    assert response.get_json() == {"saved": True, "save_count": 1}

    # Topic serialization exposes save state.
    topic = client.get(
        f"/api/forum/topics/{TOPIC_A_ID}", headers=auth(TOKEN_A)
    ).get_json()["topic"]
    assert topic["saved_by_me"] is True
    assert topic["save_count"] == 1

    # Second saver increments the aggregate without changing the first caller.
    response = client.put(
        f"/api/forum/topics/{TOPIC_A_ID}/save",
        json={"saved": True},
        headers=auth(TOKEN_B),
    )
    assert response.status_code == 200
    assert response.get_json() == {"saved": True, "save_count": 2}

    saved_a = client.get("/api/me/saved-events", headers=auth(TOKEN_A)).get_json()
    assert saved_a["total"] == 1
    assert [item["id"] for item in saved_a["items"]] == [TOPIC_A_ID]
    assert saved_a["items"][0]["saved_by_me"] is True
    assert saved_a["items"][0]["save_count"] == 2

    # Idempotent save keeps a single row per user/topic.
    response = client.put(
        f"/api/forum/topics/{TOPIC_A_ID}/save",
        json={"saved": True},
        headers=auth(TOKEN_A),
    )
    assert response.get_json() == {"saved": True, "save_count": 2}

    response = client.put(
        f"/api/forum/topics/{TOPIC_A_ID}/save",
        json={"saved": False},
        headers=auth(TOKEN_A),
    )
    assert response.status_code == 200
    assert response.get_json() == {"saved": False, "save_count": 1}

    saved_a = client.get("/api/me/saved-events", headers=auth(TOKEN_A)).get_json()
    assert saved_a == {"items": [], "total": 0}

    # Unsave by a user who never saved is a no-op.
    response = client.put(
        f"/api/forum/topics/{TOPIC_A_ID}/save",
        json={"saved": False},
        headers=auth(TOKEN_UNVERIFIED),
    )
    assert response.status_code == 200
    assert response.get_json() == {"saved": False, "save_count": 1}


def test_saved_events_ordered_most_recent_first(client, db):
    for topic_id, token in (
        (TOPIC_A_ID, TOKEN_A),
        (TOPIC_C_ID := "10000000-0000-0000-0000-000000000003", TOKEN_A),
        (TOPIC_B_ID, TOKEN_A),
    ):
        assert (
            client.put(
                f"/api/forum/topics/{topic_id}/save",
                json={"saved": True},
                headers=auth(token),
            ).status_code
            == 200
        )
    saved = client.get("/api/me/saved-events", headers=auth(TOKEN_A)).get_json()
    assert saved["total"] == 3
    assert [item["id"] for item in saved["items"]] == [
        TOPIC_B_ID,
        TOPIC_C_ID,
        TOPIC_A_ID,
    ]


def test_save_validation_and_draft_rejected(client, db):
    draft = {
        **copy.deepcopy(db.topics[0]),
        "id": "10000000-0000-0000-0000-0000000000d1",
        "event_name": "Secret Draft",
        "status": "draft",
        "series_id": None,
        "series_index": 0,
        "view_count": 0,
    }
    db.topics.append(draft)

    response = client.put(
        f"/api/forum/topics/{draft['id']}/save",
        json={"saved": True},
        headers=auth(TOKEN_A),
    )
    assert response.status_code == 409
    assert response.get_json()["error"]["code"] == "topic_not_saveable"

    response = client.put(
        f"/api/forum/topics/{TOPIC_A_ID}/save",
        json={"saved": "yes"},
        headers=auth(TOKEN_A),
    )
    assert response.status_code == 422
    assert response.get_json()["error"]["code"] == "validation_error"

    response = client.put(
        f"/api/forum/topics/{TOPIC_A_ID}/save",
        json={},
        headers=auth(TOKEN_A),
    )
    assert response.status_code == 422

    response = client.put(
        f"/api/forum/topics/{MISSING_ID}/save",
        json={"saved": True},
        headers=auth(TOKEN_A),
    )
    assert response.status_code == 404
    assert response.get_json()["error"]["code"] == "topic_not_found"

    response = client.put(
        f"/api/forum/topics/{TOPIC_A_ID}/save", json={"saved": True}
    )
    assert response.status_code == 401


# ---------------------------------------------------------------------------
# Notification triggers
# ---------------------------------------------------------------------------


def test_new_society_event_notifies_primary_and_cohost_followers(client, db):
    db.society_followers.extend(
        [
            {
                "society_id": SOCIETY_A_ID,
                "user_id": USER_A_ID,
                "created_at": "2026-01-11T09:00:00+00:00",
            },
            {
                "society_id": SOCIETY_B_ID,
                "user_id": USER_UNVERIFIED_ID,
                "created_at": "2026-01-11T09:05:00+00:00",
            },
        ]
    )
    # Publish directly: primary followers are notified.
    response = client.post(
        "/api/forum/topics",
        json=_society_event_payload(),
        headers=auth(TOKEN_B),
    )
    assert response.status_code == 201
    new_id = response.get_json()["topic"]["id"]
    rows = [
        row
        for row in db.notifications
        if row["kind"] == "society_new_event" and row["topic_id"] == new_id
    ]
    assert [str(row["user_id"]) for row in rows] == [USER_A_ID]

    # Drafts never notify on insert.
    before = len(db.notifications)
    response = client.post(
        "/api/forum/topics",
        json=_society_event_payload(event_name="Draft Only", status="draft"),
        headers=auth(TOKEN_B),
    )
    assert response.status_code == 201
    draft_id = response.get_json()["topic"]["id"]
    assert len(db.notifications) == before

    # Add a co-host to the draft, then publish: both follower groups hear about it.
    response = client.post(
        f"/api/forum/topics/{draft_id}/cohosts",
        json={"society_slug": "arts-club"},
        headers=auth(TOKEN_B),
    )
    assert response.status_code == 201
    response = client.patch(
        f"/api/forum/topics/{draft_id}",
        json={"status": "published"},
        headers=auth(TOKEN_B),
    )
    assert response.status_code == 200
    published_rows = [
        row
        for row in db.notifications
        if row["kind"] == "society_new_event" and row["topic_id"] == draft_id
    ]
    assert {str(row["user_id"]) for row in published_rows} == {
        USER_A_ID,
        USER_UNVERIFIED_ID,
    }
    # One row per user even if they follow both host societies.
    assert len(published_rows) == 2


def test_reschedule_and_cancel_notify_savers_and_rsvps(client, db):
    db.event_saves.append(
        {
            "user_id": USER_A_ID,
            "topic_id": TOPIC_B_ID,
            "created_at": "2026-01-11T09:00:00+00:00",
        }
    )
    db.rsvps.extend(
        [
            {
                "topic_id": TOPIC_B_ID,
                "user_id": USER_A_ID,
                "status": "interested",
                "waitlisted": False,
                "created_at": "2026-01-11T09:01:00+00:00",
                "updated_at": "2026-01-11T09:01:00+00:00",
            },
            {
                "topic_id": TOPIC_B_ID,
                "user_id": USER_B_ID,
                "status": "going",
                "waitlisted": False,
                "created_at": "2026-01-11T09:02:00+00:00",
                "updated_at": "2026-01-11T09:02:00+00:00",
            },
            {
                "topic_id": TOPIC_B_ID,
                "user_id": USER_UNVERIFIED_ID,
                "status": "going",
                "waitlisted": False,
                "created_at": "2026-01-11T09:03:00+00:00",
                "updated_at": "2026-01-11T09:03:00+00:00",
            },
        ]
    )

    response = client.patch(
        f"/api/forum/topics/{TOPIC_B_ID}",
        json={"starts_at": _future_iso(6), "ends_at": _future_iso(6, 2)},
        headers=auth(TOKEN_B),
    )
    assert response.status_code == 200

    rescheduled = [
        row for row in db.notifications if row["kind"] == "event_rescheduled"
    ]
    assert {str(row["user_id"]) for row in rescheduled} == {
        USER_A_ID,
        USER_B_ID,
        USER_UNVERIFIED_ID,
    }
    # Saver + interested RSVP still produces a single notification.
    assert len(rescheduled) == 3

    response = client.patch(
        f"/api/forum/topics/{TOPIC_B_ID}",
        json={"status": "cancelled", "cancelled_reason": "Rain"},
        headers=auth(TOKEN_B),
    )
    assert response.status_code == 200
    cancelled = [row for row in db.notifications if row["kind"] == "event_cancelled"]
    assert {str(row["user_id"]) for row in cancelled} == {
        USER_A_ID,
        USER_B_ID,
        USER_UNVERIFIED_ID,
    }
    assert len(cancelled) == 3


# ---------------------------------------------------------------------------
# Inbox
# ---------------------------------------------------------------------------


def test_notifications_list_and_mark_read(client, db):
    db.notifications.extend(
        [
            {
                "id": "50000000-0000-0000-0000-000000000001",
                "user_id": USER_A_ID,
                "kind": "society_new_event",
                "topic_id": TOPIC_B_ID,
                "society_id": SOCIETY_A_ID,
                "created_at": "2026-01-12T10:00:00+00:00",
                "read_at": None,
            },
            {
                "id": "50000000-0000-0000-0000-000000000002",
                "user_id": USER_A_ID,
                "kind": "event_rescheduled",
                "topic_id": TOPIC_A_ID,
                "society_id": None,
                "created_at": "2026-01-12T11:00:00+00:00",
                "read_at": None,
            },
            {
                "id": "50000000-0000-0000-0000-000000000003",
                "user_id": USER_A_ID,
                "kind": "event_cancelled",
                "topic_id": TOPIC_B_ID,
                "society_id": SOCIETY_A_ID,
                "created_at": "2026-01-12T09:00:00+00:00",
                "read_at": "2026-01-12T09:30:00+00:00",
            },
            {
                "id": "50000000-0000-0000-0000-000000000004",
                "user_id": USER_B_ID,
                "kind": "society_new_event",
                "topic_id": TOPIC_B_ID,
                "society_id": SOCIETY_A_ID,
                "created_at": "2026-01-12T12:00:00+00:00",
                "read_at": None,
            },
        ]
    )

    response = client.get("/api/me/notifications", headers=auth(TOKEN_A))
    assert response.status_code == 200
    body = response.get_json()
    assert body["total"] == 3
    assert body["unread_count"] == 2
    assert [item["id"] for item in body["items"]] == [
        "50000000-0000-0000-0000-000000000002",
        "50000000-0000-0000-0000-000000000001",
        "50000000-0000-0000-0000-000000000003",
    ]
    first = body["items"][0]
    assert set(first.keys()) == NOTIFICATION_KEYS
    assert first["kind"] == "event_rescheduled"
    assert first["event_name"] == "Welcome Mixer"
    assert first["society_id"] is None
    assert first["society_name"] is None

    new_event = body["items"][1]
    assert new_event["event_name"] == "Robotics Demo"
    assert new_event["society_name"] == "Robotics Club"
    assert new_event["society_slug"] == SOCIETY_A_SLUG
    assert new_event["starts_at"] is not None
    assert new_event["read_at"] is None

    # Mark one read.
    response = client.post(
        "/api/me/notifications/read",
        json={"ids": ["50000000-0000-0000-0000-000000000001"]},
        headers=auth(TOKEN_A),
    )
    assert response.status_code == 200
    assert response.get_json() == {"unread_count": 1}

    # Mark all read for Alice; Bob's inbox is untouched.
    response = client.post(
        "/api/me/notifications/read",
        json={"all": True},
        headers=auth(TOKEN_A),
    )
    assert response.status_code == 200
    assert response.get_json() == {"unread_count": 0}

    bob = client.get("/api/me/notifications", headers=auth(TOKEN_B)).get_json()
    assert bob["total"] == 1
    assert bob["unread_count"] == 1

    # Invalid bodies.
    for payload in (
        {},
        {"all": False},
        {"ids": []},
        {"ids": "not-a-list"},
        {"ids": ["not-a-uuid"]},
        {"all": "yes"},
    ):
        response = client.post(
            "/api/me/notifications/read", json=payload, headers=auth(TOKEN_A)
        )
        assert response.status_code == 422, payload
        assert response.get_json()["error"]["code"] == "validation_error"

    assert (
        client.post("/api/me/notifications/read", json={"all": True}).status_code
        == 401
    )
    assert client.get("/api/me/notifications").status_code == 401


def test_notifications_generate_reminders_for_saved_and_going_events(client, db):
    starts = datetime.now(timezone.utc) + timedelta(minutes=30)
    soon = {
        **copy.deepcopy(db.topics[0]),
        "id": "10000000-0000-0000-0000-0000000000e1",
        "event_name": "Soon Event",
        "starts_at": starts.isoformat(),
        "ends_at": (starts + timedelta(hours=1)).isoformat(),
        "series_id": None,
        "series_index": 0,
        "view_count": 0,
    }
    db.topics.append(soon)
    db.event_saves.append(
        {
            "user_id": USER_A_ID,
            "topic_id": soon["id"],
            "created_at": "2026-01-13T09:00:00+00:00",
        }
    )
    db.rsvps.append(
        {
            "topic_id": soon["id"],
            "user_id": USER_B_ID,
            "status": "going",
            "waitlisted": False,
            "created_at": "2026-01-13T09:01:00+00:00",
            "updated_at": "2026-01-13T09:01:00+00:00",
        }
    )
    # A waitlisted RSVP must not trigger a reminder.
    db.rsvps.append(
        {
            "topic_id": soon["id"],
            "user_id": USER_UNVERIFIED_ID,
            "status": "going",
            "waitlisted": True,
            "created_at": "2026-01-13T09:02:00+00:00",
            "updated_at": "2026-01-13T09:02:00+00:00",
        }
    )

    body = client.get("/api/me/notifications", headers=auth(TOKEN_A)).get_json()
    assert any(
        item["kind"] == "event_reminder" and item["topic_id"] == soon["id"]
        for item in body["items"]
    )
    assert body["unread_count"] == 1

    # Calling again is idempotent (unique per user/kind/topic).
    again = client.get("/api/me/notifications", headers=auth(TOKEN_A)).get_json()
    assert again["unread_count"] == 1
    assert again["total"] == 1

    bob = client.get("/api/me/notifications", headers=auth(TOKEN_B)).get_json()
    assert bob["unread_count"] == 1
    assert bob["items"][0]["kind"] == "event_reminder"

    cara = client.get(
        "/api/me/notifications", headers=auth(TOKEN_UNVERIFIED)
    ).get_json()
    assert cara == {"items": [], "total": 0, "unread_count": 0}


def test_get_topic_records_view_best_effort(client, db):
    topic_a = next(row for row in db.topics if row["id"] == TOPIC_A_ID)
    topic_a["view_count"] = 0

    response = client.get(f"/api/forum/topics/{TOPIC_A_ID}", headers=auth(TOKEN_A))
    assert response.status_code == 200
    response = client.get(f"/api/forum/topics/{TOPIC_A_ID}", headers=auth(TOKEN_B))
    assert response.status_code == 200
    assert topic_a["view_count"] == 2

    # Drafts do not count views.
    draft = {
        **copy.deepcopy(topic_a),
        "id": "10000000-0000-0000-0000-0000000000d2",
        "status": "draft",
        "view_count": 0,
    }
    db.topics.append(draft)
    response = client.get(
        f"/api/forum/topics/{draft['id']}", headers=auth(TOKEN_A)
    )
    assert response.status_code == 200
    assert draft["view_count"] == 0

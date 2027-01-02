import copy
import re
from datetime import datetime, timedelta, timezone

from tests.fakes import (
    SOCIETY_A_ID,
    SOCIETY_B_ID,
    TOKEN_A,
    TOKEN_B,
    TOKEN_UNVERIFIED,
    TOPIC_A_ID,
    TOPIC_B_ID,
    TOPIC_C_ID,
    USER_A_ID,
    USER_B_ID,
    USER_UNVERIFIED_ID,
    auth,
)

MISSING_ID = "99999999-9999-9999-9999-999999999999"
ONGOING_ID = "10000000-0000-0000-0000-0000000000a1"
DRAFT_ID = "10000000-0000-0000-0000-0000000000a2"
ENDED_SOCIETY_ID = "10000000-0000-0000-0000-0000000000a3"


def _seed_topic(db, topic_id, *, starts_delta, ends_delta, status="published", **overrides):
    now = datetime.now(timezone.utc)
    base = copy.deepcopy(db.topics[0])
    base.update(
        {
            "id": topic_id,
            "author_id": USER_B_ID,
            "event_name": overrides.pop("event_name", "Seeded Event"),
            "society": "Robotics Club",
            "society_id": SOCIETY_A_ID,
            "starts_at": (now + starts_delta).isoformat(),
            "ends_at": (now + ends_delta).isoformat(),
            "status": status,
            "series_id": None,
            "series_index": 0,
            "view_count": 0,
            "created_at": "2026-01-10T09:00:00+00:00",
            "updated_at": "2026-01-10T09:00:00+00:00",
        }
    )
    base.update(overrides)
    db.topics.append(base)
    return base


def _topic_with_rsvps(client, db):
    _seed_topic(
        db,
        ONGOING_ID,
        starts_delta=timedelta(hours=-1),
        ends_delta=timedelta(hours=1),
        event_name="Ongoing Open House",
    )
    db.rsvps.append(
        {
            "topic_id": ONGOING_ID,
            "user_id": USER_A_ID,
            "status": "going",
            "waitlisted": False,
            "created_at": "2026-01-10T09:01:00+00:00",
            "updated_at": "2026-01-10T09:01:00+00:00",
        }
    )


# ---------------------------------------------------------------------------
# Check-in codes
# ---------------------------------------------------------------------------


def test_checkin_code_requires_manager_and_rotates(client, db):
    _topic_with_rsvps(client, db)

    # Non-managers are rejected.
    assert (
        client.get(
            f"/api/forum/topics/{ONGOING_ID}/checkin-code",
            headers=auth(TOKEN_UNVERIFIED),
        ).status_code
        == 403
    )
    assert (
        client.post(
            f"/api/forum/topics/{ONGOING_ID}/checkin-code",
            headers=auth(TOKEN_UNVERIFIED),
        ).status_code
        == 403
    )

    # Never generated yet -> null.
    response = client.get(
        f"/api/forum/topics/{ONGOING_ID}/checkin-code", headers=auth(TOKEN_B)
    )
    assert response.status_code == 200
    assert response.get_json() == {"checkin_code": {"code": None}}

    response = client.post(
        f"/api/forum/topics/{ONGOING_ID}/checkin-code", headers=auth(TOKEN_B)
    )
    assert response.status_code == 200
    code = response.get_json()["checkin_code"]["code"]
    assert re.fullmatch(r"[0-9]{6}", code)

    response = client.get(
        f"/api/forum/topics/{ONGOING_ID}/checkin-code", headers=auth(TOKEN_B)
    )
    assert response.get_json()["checkin_code"]["code"] == code

    # Rotate replaces the stored code.
    response = client.post(
        f"/api/forum/topics/{ONGOING_ID}/checkin-code", headers=auth(TOKEN_B)
    )
    assert response.status_code == 200
    rotated = response.get_json()["checkin_code"]["code"]
    assert re.fullmatch(r"[0-9]{6}", rotated)
    assert db.event_checkin_codes[0]["code"] == rotated

    # Nonexistent topic -> 404.
    response = client.get(
        f"/api/forum/topics/{MISSING_ID}/checkin-code", headers=auth(TOKEN_B)
    )
    assert response.status_code == 404
    assert response.get_json()["error"]["code"] == "topic_not_found"

    # Unauthenticated -> 401.
    assert (
        client.get(f"/api/forum/topics/{ONGOING_ID}/checkin-code").status_code
        == 401
    )


def test_cohost_manager_can_get_checkin_code(client, db):
    _topic_with_rsvps(client, db)
    db.society_members.append(
        {
            "society_id": SOCIETY_B_ID,
            "user_id": USER_UNVERIFIED_ID,
            "role": "editor",
            "created_at": "2026-01-11T09:00:00+00:00",
        }
    )
    db.event_cohosts.append(
        {
            "topic_id": ONGOING_ID,
            "society_id": SOCIETY_B_ID,
            "added_by": USER_B_ID,
            "created_at": "2026-01-11T10:00:00+00:00",
        }
    )
    response = client.post(
        f"/api/forum/topics/{ONGOING_ID}/checkin-code",
        headers=auth(TOKEN_UNVERIFIED),
    )
    assert response.status_code == 200
    assert re.fullmatch(r"[0-9]{6}", response.get_json()["checkin_code"]["code"])


# ---------------------------------------------------------------------------
# Check-in
# ---------------------------------------------------------------------------


def test_checkin_flow(client, db):
    _topic_with_rsvps(client, db)
    code = client.post(
        f"/api/forum/topics/{ONGOING_ID}/checkin-code", headers=auth(TOKEN_B)
    ).get_json()["checkin_code"]["code"]

    response = client.post(
        f"/api/forum/topics/{ONGOING_ID}/checkin",
        json={"code": "000000" if code != "000000" else "111111"},
        headers=auth(TOKEN_A),
    )
    assert response.status_code == 422
    assert response.get_json()["error"]["code"] == "invalid_checkin_code"

    response = client.post(
        f"/api/forum/topics/{ONGOING_ID}/checkin",
        json={"code": code},
        headers=auth(TOKEN_A),
    )
    assert response.status_code == 200
    checkin = response.get_json()["checkin"]
    assert checkin["already_checked_in"] is False
    assert checkin["checked_in_at"] is not None

    # Second check-in is idempotent.
    response = client.post(
        f"/api/forum/topics/{ONGOING_ID}/checkin",
        json={"code": code},
        headers=auth(TOKEN_A),
    )
    assert response.status_code == 200
    repeat = response.get_json()["checkin"]
    assert repeat["already_checked_in"] is True
    assert repeat["checked_in_at"] == checkin["checked_in_at"]

    topic = client.get(
        f"/api/forum/topics/{ONGOING_ID}", headers=auth(TOKEN_A)
    ).get_json()["topic"]
    assert topic["checked_in"] is True
    assert topic["checkin_count"] == 1

    other = client.get(
        f"/api/forum/topics/{ONGOING_ID}", headers=auth(TOKEN_B)
    ).get_json()["topic"]
    assert other["checked_in"] is False
    assert other["checkin_count"] == 1

    # Attendee list exposes check-in columns.
    attendees = client.get(
        f"/api/forum/topics/{ONGOING_ID}/attendees", headers=auth(TOKEN_B)
    ).get_json()
    row = next(item for item in attendees["items"] if item["user"]["id"] == USER_A_ID)
    assert row["checked_in"] is True
    assert row["checked_in_at"] == checkin["checked_in_at"]


def test_checkin_window_status_and_validation(client, db):
    code = client.post(
        f"/api/forum/topics/{TOPIC_B_ID}/checkin-code", headers=auth(TOKEN_B)
    ).get_json()["checkin_code"]["code"]

    # TOPIC_B starts in 5 days: outside the window.
    response = client.post(
        f"/api/forum/topics/{TOPIC_B_ID}/checkin",
        json={"code": code},
        headers=auth(TOKEN_A),
    )
    assert response.status_code == 409
    assert response.get_json()["error"]["code"] == "checkin_closed"

    # Draft events are not open.
    _seed_topic(
        db,
        DRAFT_ID,
        starts_delta=timedelta(hours=-1),
        ends_delta=timedelta(hours=1),
        status="draft",
    )
    draft_code = client.post(
        f"/api/forum/topics/{DRAFT_ID}/checkin-code", headers=auth(TOKEN_B)
    ).get_json()["checkin_code"]["code"]
    response = client.post(
        f"/api/forum/topics/{DRAFT_ID}/checkin",
        json={"code": draft_code},
        headers=auth(TOKEN_A),
    )
    assert response.status_code == 409
    assert response.get_json()["error"]["code"] == "event_not_open"

    # Validation and 404.
    for payload in (
        {"code": "12345"},
        {"code": "abcdef"},
        {"code": 123456.0},
        {},
    ):
        response = client.post(
            f"/api/forum/topics/{TOPIC_B_ID}/checkin",
            json=payload,
            headers=auth(TOKEN_A),
        )
        assert response.status_code == 422, payload
        assert response.get_json()["error"]["code"] == "validation_error"

    response = client.post(
        f"/api/forum/topics/{MISSING_ID}/checkin",
        json={"code": "123456"},
        headers=auth(TOKEN_A),
    )
    assert response.status_code == 404
    assert client.post(
        f"/api/forum/topics/{TOPIC_B_ID}/checkin", json={"code": "123456"}
    ).status_code == 401


# ---------------------------------------------------------------------------
# Feedback
# ---------------------------------------------------------------------------


def test_feedback_flow_for_checked_in_attendee(client, db):
    # TOPIC_C ended 9 days ago; seed a check-in for Alice.
    db.event_checkins.append(
        {
            "topic_id": TOPIC_C_ID,
            "user_id": USER_A_ID,
            "checked_in_at": "2026-01-02T10:00:00+00:00",
        }
    )

    response = client.put(
        f"/api/forum/topics/{TOPIC_C_ID}/feedback",
        json={"rating": 5, "comment": "  Great event  "},
        headers=auth(TOKEN_A),
    )
    assert response.status_code == 200
    body = response.get_json()
    assert body["feedback"]["rating"] == 5
    assert body["feedback"]["comment"] == "Great event"
    assert body["feedback"]["updated_at"] is not None
    assert body["feedback_summary"] == {"average_rating": 5.0, "rating_count": 1}

    # Updating replaces the rating and clears the comment.
    response = client.put(
        f"/api/forum/topics/{TOPIC_C_ID}/feedback",
        json={"rating": 4, "comment": None},
        headers=auth(TOKEN_A),
    )
    assert response.status_code == 200
    body = response.get_json()
    assert body["feedback"]["rating"] == 4
    assert body["feedback"]["comment"] is None
    assert body["feedback_summary"] == {"average_rating": 4.0, "rating_count": 1}
    assert len(db.event_feedback) == 1

    # Topic serialization exposes summary and my_feedback.
    topic = client.get(
        f"/api/forum/topics/{TOPIC_C_ID}", headers=auth(TOKEN_A)
    ).get_json()["topic"]
    assert topic["feedback_summary"] == {"average_rating": 4.0, "rating_count": 1}
    assert topic["my_feedback"]["rating"] == 4
    assert topic["my_feedback"]["comment"] is None
    assert topic["my_feedback"]["updated_at"] is not None

    other = client.get(
        f"/api/forum/topics/{TOPIC_C_ID}", headers=auth(TOKEN_B)
    ).get_json()["topic"]
    assert other["my_feedback"] is None
    assert other["feedback_summary"] == {"average_rating": 4.0, "rating_count": 1}


def test_feedback_errors(client, db):
    # Event not ended yet (TOPIC_A starts in 2 days).
    db.event_checkins.append(
        {
            "topic_id": TOPIC_A_ID,
            "user_id": USER_A_ID,
            "checked_in_at": "2026-01-02T09:00:00+00:00",
        }
    )
    response = client.put(
        f"/api/forum/topics/{TOPIC_A_ID}/feedback",
        json={"rating": 5, "comment": None},
        headers=auth(TOKEN_A),
    )
    assert response.status_code == 409
    assert response.get_json()["error"]["code"] == "event_not_ended"

    # TOPIC_C ended; Bob never checked in.
    response = client.put(
        f"/api/forum/topics/{TOPIC_C_ID}/feedback",
        json={"rating": 3},
        headers=auth(TOKEN_B),
    )
    assert response.status_code == 403
    assert response.get_json()["error"]["code"] == "not_checked_in"

    # Validation.
    db.event_checkins.append(
        {
            "topic_id": TOPIC_C_ID,
            "user_id": USER_A_ID,
            "checked_in_at": "2026-01-02T10:00:00+00:00",
        }
    )
    for payload in (
        {"rating": 0},
        {"rating": 6},
        {"rating": "5"},
        {"rating": True},
        {"rating": 5, "comment": "x" * 501},
        {},
    ):
        response = client.put(
            f"/api/forum/topics/{TOPIC_C_ID}/feedback",
            json=payload,
            headers=auth(TOKEN_A),
        )
        assert response.status_code == 422, payload
        assert response.get_json()["error"]["code"] == "validation_error"

    response = client.put(
        f"/api/forum/topics/{MISSING_ID}/feedback",
        json={"rating": 5},
        headers=auth(TOKEN_A),
    )
    assert response.status_code == 404
    assert (
        client.put(
            f"/api/forum/topics/{TOPIC_C_ID}/feedback", json={"rating": 5}
        ).status_code
        == 401
    )


def test_feedback_list_manager_only(client, db):
    _seed_topic(
        db,
        ENDED_SOCIETY_ID,
        starts_delta=timedelta(days=-9),
        ends_delta=timedelta(days=-8),
        status="completed",
        event_name="Ended Expo",
    )
    db.event_feedback.append(
        {
            "topic_id": ENDED_SOCIETY_ID,
            "user_id": USER_A_ID,
            "rating": 5,
            "comment": "Loved it",
            "created_at": "2026-01-03T10:00:00+00:00",
            "updated_at": "2026-01-03T10:00:00+00:00",
        }
    )

    # Manager (owner Bob) can read.
    response = client.get(
        f"/api/forum/topics/{ENDED_SOCIETY_ID}/feedback", headers=auth(TOKEN_B)
    )
    assert response.status_code == 200
    body = response.get_json()
    assert body["total"] == 1
    item = body["items"][0]
    assert item["user"]["id"] == USER_A_ID
    assert item["user"]["display_name"] == "Alice"
    assert item["rating"] == 5
    assert item["comment"] == "Loved it"
    assert item["created_at"] == "2026-01-03T10:00:00+00:00"
    assert item["updated_at"] == "2026-01-03T10:00:00+00:00"

    # Society editor (Alice) can read too.
    assert (
        client.get(
            f"/api/forum/topics/{ENDED_SOCIETY_ID}/feedback",
            headers=auth(TOKEN_A),
        ).status_code
        == 200
    )

    # Random user is forbidden.
    response = client.get(
        f"/api/forum/topics/{ENDED_SOCIETY_ID}/feedback",
        headers=auth(TOKEN_UNVERIFIED),
    )
    assert response.status_code == 403
    assert response.get_json()["error"]["code"] == "forbidden"

    response = client.get(
        f"/api/forum/topics/{MISSING_ID}/feedback", headers=auth(TOKEN_B)
    )
    assert response.status_code == 404

from datetime import datetime, timedelta, timezone

from tests.fakes import (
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

RSVP_KEYS = {
    "going_count",
    "interested_count",
    "waitlisted_count",
    "my_status",
    "my_waitlisted",
}
MISSING_ID = "99999999-9999-9999-9999-999999999999"


def test_put_rsvp_success_and_topic_summary(client, db):
    response = client.put(
        f"/api/forum/topics/{TOPIC_A_ID}/rsvp",
        headers=auth(TOKEN_A),
        json={"status": "going"},
    )
    assert response.status_code == 200
    rsvp = response.get_json()["rsvp"]
    assert set(rsvp.keys()) == RSVP_KEYS
    assert rsvp == {
        "going_count": 1,
        "interested_count": 0,
        "waitlisted_count": 0,
        "my_status": "going",
        "my_waitlisted": False,
    }

    response = client.put(
        f"/api/forum/topics/{TOPIC_A_ID}/rsvp",
        headers=auth(TOKEN_B),
        json={"status": "interested"},
    )
    assert response.status_code == 200
    assert response.get_json()["rsvp"]["interested_count"] == 1

    topic = client.get(
        f"/api/forum/topics/{TOPIC_A_ID}", headers=auth(TOKEN_A)
    ).get_json()["topic"]
    assert topic["rsvp"] == {
        "going_count": 1,
        "interested_count": 1,
        "waitlisted_count": 0,
        "my_status": "going",
        "my_waitlisted": False,
    }


def test_rsvp_invalid_status_and_unauth(client, db):
    response = client.put(
        f"/api/forum/topics/{TOPIC_A_ID}/rsvp",
        headers=auth(TOKEN_A),
        json={"status": "maybe"},
    )
    assert response.status_code == 422
    assert response.get_json()["error"]["code"] == "validation_error"

    response = client.put(
        f"/api/forum/topics/{TOPIC_A_ID}/rsvp",
        json={"status": "going"},
    )
    assert response.status_code == 401

    response = client.delete(f"/api/forum/topics/{TOPIC_A_ID}/rsvp")
    assert response.status_code == 401

    response = client.get(f"/api/forum/topics/{TOPIC_A_ID}/attendees")
    assert response.status_code == 401

    response = client.get(f"/api/forum/topics/{TOPIC_A_ID}/calendar.ics")
    assert response.status_code == 401


def test_rsvp_missing_topic_not_found(client, db):
    response = client.put(
        f"/api/forum/topics/{MISSING_ID}/rsvp",
        headers=auth(TOKEN_A),
        json={"status": "going"},
    )
    assert response.status_code == 404
    assert response.get_json()["error"]["code"] == "topic_not_found"

    response = client.delete(
        f"/api/forum/topics/{MISSING_ID}/rsvp", headers=auth(TOKEN_A)
    )
    assert response.status_code == 404
    assert response.get_json()["error"]["code"] == "topic_not_found"


def test_rsvp_closed_and_ended_events(client, db):
    topic = next(row for row in db.topics if row["id"] == TOPIC_A_ID)
    topic["status"] = "cancelled"
    response = client.put(
        f"/api/forum/topics/{TOPIC_A_ID}/rsvp",
        headers=auth(TOKEN_A),
        json={"status": "going"},
    )
    assert response.status_code == 409
    assert response.get_json()["error"]["code"] == "event_closed"

    topic["status"] = "published"
    past = (datetime.now(timezone.utc) - timedelta(hours=2)).isoformat()
    topic["starts_at"] = past
    topic["ends_at"] = (datetime.now(timezone.utc) - timedelta(hours=1)).isoformat()
    response = client.put(
        f"/api/forum/topics/{TOPIC_A_ID}/rsvp",
        headers=auth(TOKEN_A),
        json={"status": "going"},
    )
    assert response.status_code == 409
    assert response.get_json()["error"]["code"] == "event_closed"


def test_rsvp_capacity_waitlist_and_promotion(client, db):
    # TOPIC_B has capacity 2 and waitlist enabled.
    assert client.put(
        f"/api/forum/topics/{TOPIC_B_ID}/rsvp",
        headers=auth(TOKEN_B),
        json={"status": "going"},
    ).status_code == 200
    assert client.put(
        f"/api/forum/topics/{TOPIC_B_ID}/rsvp",
        headers=auth(TOKEN_UNVERIFIED),
        json={"status": "going"},
    ).status_code == 200
    third = client.put(
        f"/api/forum/topics/{TOPIC_B_ID}/rsvp",
        headers=auth(TOKEN_A),
        json={"status": "going"},
    )
    assert third.status_code == 200
    rsvp = third.get_json()["rsvp"]
    assert rsvp["going_count"] == 2
    assert rsvp["waitlisted_count"] == 1
    assert rsvp["my_waitlisted"] is True
    assert rsvp["my_status"] == "going"

    # Existing confirmed attendee changing status while full stays confirmed?
    # Clearing a confirmed spot promotes the earliest waitlisted attendee.
    cleared = client.delete(
        f"/api/forum/topics/{TOPIC_B_ID}/rsvp", headers=auth(TOKEN_UNVERIFIED)
    )
    assert cleared.status_code == 200
    body = cleared.get_json()["rsvp"]
    assert body["my_status"] is None
    assert body["going_count"] == 2
    assert body["waitlisted_count"] == 0

    rows = {
        str(row["user_id"]): row
        for row in db.rsvps
        if str(row["topic_id"]) == TOPIC_B_ID
    }
    assert rows[USER_A_ID]["waitlisted"] is False
    assert rows[USER_B_ID]["waitlisted"] is False


def test_rsvp_capacity_full_without_waitlist(client, db):
    topic = next(row for row in db.topics if row["id"] == TOPIC_B_ID)
    topic["capacity"] = 1
    topic["waitlist_enabled"] = False
    assert client.put(
        f"/api/forum/topics/{TOPIC_B_ID}/rsvp",
        headers=auth(TOKEN_B),
        json={"status": "going"},
    ).status_code == 200
    second = client.put(
        f"/api/forum/topics/{TOPIC_B_ID}/rsvp",
        headers=auth(TOKEN_A),
        json={"status": "going"},
    )
    assert second.status_code == 409
    assert second.get_json()["error"]["code"] == "event_full"
    # Existing attendee can keep their spot.
    keep = client.put(
        f"/api/forum/topics/{TOPIC_B_ID}/rsvp",
        headers=auth(TOKEN_B),
        json={"status": "going"},
    )
    assert keep.status_code == 200


def test_clear_rsvp_success(client, db):
    client.put(
        f"/api/forum/topics/{TOPIC_A_ID}/rsvp",
        headers=auth(TOKEN_A),
        json={"status": "going"},
    )
    response = client.delete(
        f"/api/forum/topics/{TOPIC_A_ID}/rsvp", headers=auth(TOKEN_A)
    )
    assert response.status_code == 200
    rsvp = response.get_json()["rsvp"]
    assert set(rsvp.keys()) == RSVP_KEYS
    assert rsvp["my_status"] is None
    assert rsvp["my_waitlisted"] is False
    assert rsvp["going_count"] == 0


def test_attendees_organizer_only_and_private_fields_excluded(client, db):
    client.put(
        f"/api/forum/topics/{TOPIC_A_ID}/rsvp",
        headers=auth(TOKEN_A),
        json={"status": "going"},
    )
    client.put(
        f"/api/forum/topics/{TOPIC_A_ID}/rsvp",
        headers=auth(TOKEN_B),
        json={"status": "interested"},
    )
    # Non-author cannot view attendees.
    denied = client.get(
        f"/api/forum/topics/{TOPIC_A_ID}/attendees", headers=auth(TOKEN_B)
    )
    assert denied.status_code == 403
    assert denied.get_json()["error"]["code"] == "forbidden"

    response = client.get(
        f"/api/forum/topics/{TOPIC_A_ID}/attendees", headers=auth(TOKEN_A)
    )
    assert response.status_code == 200
    body = response.get_json()
    assert body["total"] == 2
    assert {item["user"]["id"] for item in body["items"]} == {
        USER_A_ID,
        USER_B_ID,
    }
    for item in body["items"]:
        assert set(item.keys()) == {
            "user",
            "status",
            "waitlisted",
            "checked_in",
            "checked_in_at",
            "created_at",
        }
        assert set(item["user"].keys()) == {
            "id",
            "display_name",
            "avatar_url",
            "is_verified",
        }
        assert "email" not in item["user"]
        assert "reputation" not in item["user"]
        assert "bio" not in item["user"]
    serialized = str(body)
    assert "alice@campus.edu" not in serialized
    assert "bob@campus.edu" not in serialized


def test_attendees_society_manager_can_view(client, db):
    client.put(
        f"/api/forum/topics/{TOPIC_B_ID}/rsvp",
        headers=auth(TOKEN_B),
        json={"status": "going"},
    )
    # User A is editor of the society owning TOPIC_B but not the author.
    response = client.get(
        f"/api/forum/topics/{TOPIC_B_ID}/attendees", headers=auth(TOKEN_A)
    )
    assert response.status_code == 200
    assert response.get_json()["total"] == 1
    # Someone with no relation gets forbidden.
    denied = client.get(
        f"/api/forum/topics/{TOPIC_B_ID}/attendees",
        headers=auth(TOKEN_UNVERIFIED),
    )
    assert denied.status_code == 403


def test_attendees_missing_topic_404(client, db):
    response = client.get(
        f"/api/forum/topics/{MISSING_ID}/attendees", headers=auth(TOKEN_A)
    )
    assert response.status_code == 404
    assert response.get_json()["error"]["code"] == "topic_not_found"


def test_calendar_ics_success_and_headers(client, db):
    response = client.get(
        f"/api/forum/topics/{TOPIC_A_ID}/calendar.ics", headers=auth(TOKEN_B)
    )
    assert response.status_code == 200
    assert response.content_type.startswith("text/calendar")
    assert (
        response.headers["Content-Disposition"]
        == f'attachment; filename="event-{TOPIC_A_ID}.ics"'
    )
    assert response.headers["Cache-Control"] == "private, no-store"
    body = response.get_data(as_text=True)
    assert body.startswith("BEGIN:VCALENDAR\r\n")
    assert body.endswith("END:VCALENDAR\r\n")
    assert "BEGIN:VEVENT" in body
    assert "SUMMARY:Welcome Mixer" in body
    assert "LOCATION:Main Quad" in body
    assert "DTSTART:" in body and "DTEND:" in body
    assert "STATUS:CANCELLED" not in body
    assert "alice@campus.edu" not in body
    assert "bob@campus.edu" not in body
    assert "Going" not in body and "going" not in body


def test_calendar_ics_cancelled_status_and_escaping(client, db):
    db.topics[0]["status"] = "cancelled"
    db.topics[0]["cancelled_reason"] = "Rain, moved indoors"
    db.topics[0]["event_name"] = "Welcome, Mixer; Part 1"
    response = client.get(
        f"/api/forum/topics/{TOPIC_A_ID}/calendar.ics", headers=auth(TOKEN_B)
    )
    assert response.status_code == 200
    body = response.get_data(as_text=True)
    assert "STATUS:CANCELLED" in body
    assert "SUMMARY:Welcome\\, Mixer\\; Part 1" in body


def test_calendar_ics_hides_drafts_from_non_authors(client, db):
    draft = dict(db.topics[0])
    draft["id"] = "dddddddd-0000-4000-8000-00000000d001"
    draft["status"] = "draft"
    db.topics.append(draft)
    author = client.get(
        f"/api/forum/topics/{draft['id']}/calendar.ics", headers=auth(TOKEN_A)
    )
    assert author.status_code == 200
    other = client.get(
        f"/api/forum/topics/{draft['id']}/calendar.ics", headers=auth(TOKEN_B)
    )
    assert other.status_code == 404
    assert other.get_json()["error"]["code"] == "not_found"


def test_calendar_ics_missing_topic_404(client, db):
    response = client.get(
        f"/api/forum/topics/{MISSING_ID}/calendar.ics", headers=auth(TOKEN_A)
    )
    assert response.status_code == 404
    assert response.get_json()["error"]["code"] == "not_found"

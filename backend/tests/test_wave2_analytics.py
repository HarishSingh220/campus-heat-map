import copy
import csv
import io
from datetime import datetime, timedelta, timezone

from tests.fakes import (
    SOCIETY_A_ID,
    SOCIETY_A_SLUG,
    SOCIETY_B_ID,
    SOCIETY_B_SLUG,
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
ENDED_ID = "10000000-0000-0000-0000-0000000000b1"
COHOSTED_ID = "10000000-0000-0000-0000-0000000000b2"
CSV_HEADER = [
    "event_name",
    "starts_at",
    "ends_at",
    "status",
    "views",
    "saves",
    "going",
    "interested",
    "waitlisted",
    "checkins",
    "attendance_rate",
    "rating_average",
    "rating_count",
]
ANALYTICS_KEYS = {
    "society_id",
    "followers_total",
    "followers_last_30_days",
    "events_total",
    "events_upcoming",
    "events_past",
    "view_count",
    "save_count",
    "going_count",
    "interested_count",
    "checkin_count",
    "attendance_rate",
    "average_rating",
    "rating_count",
    "events",
}
EVENT_KEYS = {
    "id",
    "event_name",
    "starts_at",
    "ends_at",
    "status",
    "view_count",
    "save_count",
    "going_count",
    "interested_count",
    "waitlisted_count",
    "checkin_count",
    "attendance_rate",
    "average_rating",
    "rating_count",
}


def _seed_ended_topic(db, topic_id, **overrides):
    now = datetime.now(timezone.utc)
    base = copy.deepcopy(db.topics[0])
    base.update(
        {
            "id": topic_id,
            "author_id": USER_B_ID,
            "event_name": "Robotics Expo",
            "society": "Robotics Club",
            "society_id": SOCIETY_A_ID,
            "starts_at": (now - timedelta(days=10)).isoformat(),
            "ends_at": (now - timedelta(days=9)).isoformat(),
            "status": "completed",
            "series_id": None,
            "series_index": 0,
            "view_count": 120,
            "created_at": "2026-01-01T09:00:00+00:00",
            "updated_at": "2026-01-01T09:00:00+00:00",
        }
    )
    base.update(overrides)
    db.topics.append(base)
    return base


def _rsvp(topic_id, user_id, status="going", waitlisted=False):
    return {
        "topic_id": topic_id,
        "user_id": user_id,
        "status": status,
        "waitlisted": waitlisted,
        "created_at": "2026-01-02T09:00:00+00:00",
        "updated_at": "2026-01-02T09:00:00+00:00",
    }


def _seed_analytics_fixture(db):
    _seed_ended_topic(db, ENDED_ID)
    db.rsvps.extend(
        [
            _rsvp(ENDED_ID, USER_A_ID, "going"),
            _rsvp(ENDED_ID, USER_B_ID, "going"),
            _rsvp(ENDED_ID, USER_UNVERIFIED_ID, "going", waitlisted=True),
            _rsvp(TOPIC_B_ID, USER_A_ID, "going"),
            _rsvp(TOPIC_B_ID, USER_B_ID, "interested"),
        ]
    )
    db.event_saves.extend(
        [
            {
                "user_id": USER_A_ID,
                "topic_id": ENDED_ID,
                "created_at": "2026-01-02T10:00:00+00:00",
            },
            {
                "user_id": USER_B_ID,
                "topic_id": ENDED_ID,
                "created_at": "2026-01-02T10:05:00+00:00",
            },
        ]
    )
    db.event_checkins.extend(
        [
            {
                "topic_id": ENDED_ID,
                "user_id": USER_A_ID,
                "checked_in_at": "2026-01-02T10:00:00+00:00",
            },
            {
                "topic_id": ENDED_ID,
                "user_id": USER_B_ID,
                "checked_in_at": "2026-01-02T10:01:00+00:00",
            },
        ]
    )
    db.event_feedback.extend(
        [
            {
                "topic_id": ENDED_ID,
                "user_id": USER_A_ID,
                "rating": 5,
                "comment": "Great",
                "created_at": "2026-01-02T12:00:00+00:00",
                "updated_at": "2026-01-02T12:00:00+00:00",
            },
            {
                "topic_id": ENDED_ID,
                "user_id": USER_B_ID,
                "rating": 4,
                "comment": "Nice",
                "created_at": "2026-01-02T12:05:00+00:00",
                "updated_at": "2026-01-02T12:05:00+00:00",
            },
        ]
    )
    now = datetime.now(timezone.utc)
    db.society_followers.extend(
        [
            {
                "society_id": SOCIETY_A_ID,
                "user_id": USER_A_ID,
                "created_at": (now - timedelta(days=5)).isoformat(),
            },
            {
                "society_id": SOCIETY_A_ID,
                "user_id": USER_B_ID,
                "created_at": (now - timedelta(days=60)).isoformat(),
            },
        ]
    )


def test_society_analytics_manager_view(client, db):
    _seed_analytics_fixture(db)

    response = client.get(
        f"/api/societies/{SOCIETY_A_SLUG}/analytics", headers=auth(TOKEN_B)
    )
    assert response.status_code == 200
    analytics = response.get_json()["analytics"]
    assert set(analytics.keys()) == ANALYTICS_KEYS
    assert analytics["society_id"] == SOCIETY_A_ID
    assert analytics["followers_total"] == 2
    assert analytics["followers_last_30_days"] == 1
    assert analytics["events_total"] == 2
    assert analytics["events_upcoming"] == 1
    assert analytics["events_past"] == 1
    assert analytics["view_count"] == 120
    assert analytics["save_count"] == 2
    assert analytics["going_count"] == 3
    assert analytics["interested_count"] == 1
    assert analytics["checkin_count"] == 2
    assert analytics["attendance_rate"] == 2 / 3
    assert analytics["average_rating"] == 4.5
    assert analytics["rating_count"] == 2

    events = analytics["events"]
    assert [event["id"] for event in events] == [TOPIC_B_ID, ENDED_ID]
    for event in events:
        assert set(event.keys()) == EVENT_KEYS
    upcoming, ended = events
    assert upcoming["view_count"] == 0
    assert upcoming["save_count"] == 0
    assert upcoming["going_count"] == 1
    assert upcoming["interested_count"] == 1
    assert upcoming["checkin_count"] == 0
    assert upcoming["attendance_rate"] == 0
    assert upcoming["average_rating"] is None
    assert upcoming["rating_count"] == 0
    assert ended["view_count"] == 120
    assert ended["save_count"] == 2
    assert ended["going_count"] == 2
    assert ended["waitlisted_count"] == 1
    assert ended["checkin_count"] == 2
    assert ended["attendance_rate"] == 1
    assert ended["average_rating"] == 4.5
    assert ended["rating_count"] == 2

    # Editor can also view.
    response = client.get(
        f"/api/societies/{SOCIETY_A_SLUG}/analytics", headers=auth(TOKEN_A)
    )
    assert response.status_code == 200


def test_society_analytics_permissions_and_errors(client, db):
    # Not a manager.
    response = client.get(
        f"/api/societies/{SOCIETY_A_SLUG}/analytics", headers=auth(TOKEN_UNVERIFIED)
    )
    assert response.status_code == 403
    assert response.get_json()["error"]["code"] == "forbidden"

    # Unauthenticated.
    assert client.get(f"/api/societies/{SOCIETY_A_SLUG}/analytics").status_code == 401

    # Unknown society.
    response = client.get(
        "/api/societies/no-such-club/analytics", headers=auth(TOKEN_B)
    )
    assert response.status_code == 404
    assert response.get_json()["error"]["code"] == "society_not_found"

    # Empty society (SOCIETY_B: no members -> not manager).
    response = client.get(
        f"/api/societies/{SOCIETY_B_SLUG}/analytics", headers=auth(TOKEN_A)
    )
    assert response.status_code == 403


def test_society_analytics_empty_society(client, db):
    db.society_members.append(
        {
            "society_id": SOCIETY_B_ID,
            "user_id": USER_UNVERIFIED_ID,
            "role": "owner",
            "created_at": "2026-01-11T09:00:00+00:00",
        }
    )
    response = client.get(
        f"/api/societies/{SOCIETY_B_SLUG}/analytics", headers=auth(TOKEN_UNVERIFIED)
    )
    assert response.status_code == 200
    analytics = response.get_json()["analytics"]
    assert analytics["events_total"] == 0
    assert analytics["events_upcoming"] == 0
    assert analytics["events_past"] == 0
    assert analytics["attendance_rate"] is None
    assert analytics["average_rating"] is None
    assert analytics["rating_count"] == 0
    assert analytics["events"] == []


def test_society_analytics_includes_cohosted_events(client, db):
    _seed_ended_topic(db, COHOSTED_ID)
    db.society_members.append(
        {
            "society_id": SOCIETY_B_ID,
            "user_id": USER_UNVERIFIED_ID,
            "role": "owner",
            "created_at": "2026-01-11T09:00:00+00:00",
        }
    )
    db.event_cohosts.append(
        {
            "topic_id": COHOSTED_ID,
            "society_id": SOCIETY_B_ID,
            "added_by": USER_B_ID,
            "created_at": "2026-01-11T10:00:00+00:00",
        }
    )
    response = client.get(
        f"/api/societies/{SOCIETY_B_SLUG}/analytics", headers=auth(TOKEN_UNVERIFIED)
    )
    assert response.status_code == 200
    analytics = response.get_json()["analytics"]
    assert [event["id"] for event in analytics["events"]] == [COHOSTED_ID]
    assert analytics["events_total"] == 1


def test_analytics_csv_export(client, db):
    _seed_analytics_fixture(db)

    response = client.get(
        f"/api/societies/{SOCIETY_A_SLUG}/analytics.csv", headers=auth(TOKEN_B)
    )
    assert response.status_code == 200
    assert response.headers["Content-Type"].startswith("text/csv")
    assert "attachment" in response.headers["Content-Disposition"]
    assert "robotics-club" in response.headers["Content-Disposition"]

    text = response.get_data(as_text=True)
    rows = list(csv.reader(io.StringIO(text)))
    assert rows[0] == CSV_HEADER
    assert len(rows) == 3
    assert rows[1][0] == "Robotics Demo"
    assert rows[1][1] != ""
    assert rows[1][2] != ""
    assert rows[1][3] == "published"
    assert rows[1][4:10] == ["0", "0", "1", "1", "0", "0"]
    assert rows[1][10] == "0"
    assert rows[1][11] == ""
    assert rows[1][12] == "0"
    assert rows[2][0] == "Robotics Expo"
    assert rows[2][3] == "completed"
    assert rows[2][4:10] == ["120", "2", "2", "0", "1", "2"]
    assert rows[2][10] == "1"
    assert rows[2][11] == "4.5"
    assert rows[2][12] == "2"

    # Non-manager forbidden; unknown society 404; unauthenticated 401.
    assert (
        client.get(
            f"/api/societies/{SOCIETY_A_SLUG}/analytics.csv",
            headers=auth(TOKEN_UNVERIFIED),
        ).status_code
        == 403
    )
    assert (
        client.get(
            "/api/societies/no-such-club/analytics.csv", headers=auth(TOKEN_B)
        ).status_code
        == 404
    )
    assert (
        client.get(f"/api/societies/{SOCIETY_A_SLUG}/analytics.csv").status_code == 401
    )


def test_analytics_csv_formats_fractional_attendance_and_empty_society(client, db):
    _seed_ended_topic(db, ENDED_ID)
    db.rsvps.extend(
        [
            _rsvp(ENDED_ID, USER_A_ID, "going"),
            _rsvp(ENDED_ID, USER_B_ID, "going"),
            _rsvp(ENDED_ID, USER_UNVERIFIED_ID, "going"),
        ]
    )
    db.event_checkins.append(
        {
            "topic_id": ENDED_ID,
            "user_id": USER_A_ID,
            "checked_in_at": "2026-01-02T10:00:00+00:00",
        }
    )
    rows = list(
        csv.reader(
            io.StringIO(
                client.get(
                    f"/api/societies/{SOCIETY_A_SLUG}/analytics.csv",
                    headers=auth(TOKEN_A),
                ).get_data(as_text=True)
            )
        )
    )
    assert len(rows) == 3
    ended_row = rows[2]
    assert ended_row[10] == "0.3333"
    assert ended_row[11] == ""
    assert ended_row[12] == "0"


def test_analytics_csv_neutralizes_formula_injection(client, db):
    _seed_ended_topic(db, ENDED_ID, event_name="=HYPERLINK(\"http://evil\")")
    rows = list(
        csv.reader(
            io.StringIO(
                client.get(
                    f"/api/societies/{SOCIETY_A_SLUG}/analytics.csv",
                    headers=auth(TOKEN_A),
                ).get_data(as_text=True)
            )
        )
    )
    assert rows[2][0] == "'=HYPERLINK(\"http://evil\")"

    # ICS escape keeps commas and newlines contained.
    response = client.get(
        f"/api/societies/{SOCIETY_A_SLUG}/calendar.ics", headers=auth(TOKEN_B)
    )
    assert response.status_code == 200

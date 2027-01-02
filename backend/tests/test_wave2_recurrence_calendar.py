import copy
from datetime import datetime, timedelta, timezone

from tests.fakes import (
    SOCIETY_A_ID,
    SOCIETY_A_SLUG,
    SOCIETY_B_ID,
    SOCIETY_B_SLUG,
    TOKEN_A,
    TOKEN_B,
    TOKEN_UNVERIFIED,
    TOPIC_B_ID,
    TOPIC_C_ID,
    USER_A_ID,
    USER_B_ID,
    USER_UNVERIFIED_ID,
    auth,
)


def _iso(dt):
    return dt.astimezone(timezone.utc).isoformat()


def _society_payload(starts=None, ends=None, **overrides):
    now = datetime.now(timezone.utc)
    starts = starts or (now + timedelta(days=10))
    ends = ends or (starts + timedelta(hours=2))
    payload = {
        "event_name": "Weekly Workshop",
        "description": "Hands-on session.",
        "host": "Robotics Club",
        "society": "Robotics Club",
        "society_id": SOCIETY_A_ID,
        "location": {
            "name": "Lab 2",
            "lat": 12.97,
            "lng": 77.59,
            "place_id": None,
        },
        "starts_at": _iso(starts),
        "ends_at": _iso(ends),
        "status": "published",
    }
    payload.update(overrides)
    return payload


def _parse(ts):
    return datetime.fromisoformat(str(ts).replace("Z", "+00:00"))


def _seed_topic(db, topic_id, *, starts_delta, ends_delta, status="published", **overrides):
    now = datetime.now(timezone.utc)
    base = copy.deepcopy(db.topics[0])
    base.update(
        {
            "id": topic_id,
            "author_id": USER_B_ID,
            "event_name": "Seeded Event",
            "society": "Robotics Club",
            "society_id": SOCIETY_A_ID,
            "starts_at": (now + starts_delta).isoformat(),
            "ends_at": (now + ends_delta).isoformat(),
            "status": status,
            "series_id": None,
            "series_index": 0,
            "view_count": 0,
            "created_at": "2026-01-01T09:00:00+00:00",
            "updated_at": "2026-01-01T09:00:00+00:00",
        }
    )
    base.update(overrides)
    db.topics.append(base)
    return base


# ---------------------------------------------------------------------------
# Recurring events
# ---------------------------------------------------------------------------


def test_create_weekly_recurrence(client, db):
    now = datetime.now(timezone.utc)
    starts = now + timedelta(days=10)
    ends = starts + timedelta(hours=2)
    response = client.post(
        "/api/forum/topics",
        json=_society_payload(
            starts=starts,
            ends=ends,
            recurrence={"frequency": "weekly", "count": 3},
        ),
        headers=auth(TOKEN_B),
    )
    assert response.status_code == 201
    body = response.get_json()
    topic = body["topic"]
    series = body["series"]
    assert len(series) == 3
    assert series[0] == topic
    assert len({item["id"] for item in series}) == 3

    series_ids = {item["series"]["id"] for item in series}
    assert len(series_ids) == 1
    series_id = series_ids.pop()
    assert series_id
    assert [item["series"]["index"] for item in series] == [0, 1, 2]

    for index, item in enumerate(series):
        expected_start = starts + timedelta(days=7 * index)
        expected_end = ends + timedelta(days=7 * index)
        assert abs((_parse(item["starts_at"]) - expected_start).total_seconds()) < 1
        assert abs((_parse(item["ends_at"]) - expected_end).total_seconds()) < 1
        assert item["event_name"] == "Weekly Workshop"
        assert item["society_ref"]["id"] == SOCIETY_A_ID
        assert item["status"] == "published"

    stored = {row["id"]: row for row in db.topics if row.get("series_id")}
    assert len(stored) == 3
    assert {str(row["series_id"]) for row in stored.values()} == {series_id}

    # All occurrences show up in the topic feed.
    feed = client.get("/api/forum/topics", headers=auth(TOKEN_A)).get_json()
    feed_ids = {item["id"] for item in feed["items"]}
    assert {item["id"] for item in series} <= feed_ids


def test_recurrence_notifies_followers_for_each_occurrence(client, db):
    db.society_followers.append(
        {
            "society_id": SOCIETY_A_ID,
            "user_id": USER_A_ID,
            "created_at": "2026-01-11T09:00:00+00:00",
        }
    )
    response = client.post(
        "/api/forum/topics",
        json=_society_payload(recurrence={"frequency": "weekly", "count": 3}),
        headers=auth(TOKEN_B),
    )
    assert response.status_code == 201
    series_ids = {item["id"] for item in response.get_json()["series"]}
    notified_topics = {
        row["topic_id"]
        for row in db.notifications
        if row["kind"] == "society_new_event"
        and str(row["user_id"]).lower() == USER_A_ID
    }
    assert notified_topics == series_ids
    assert len(db.notifications) == 3


def test_recurrence_validation(client, db):
    # Personal events cannot recur.
    response = client.post(
        "/api/forum/topics",
        json={
            **_society_payload(
                society_id=None,
                society="Events Club",
                recurrence={"frequency": "weekly", "count": 2},
            )
        },
        headers=auth(TOKEN_A),
    )
    assert response.status_code == 422
    assert response.get_json()["error"]["code"] == "validation_error"

    for recurrence in (
        {"frequency": "weekly", "count": 1},
        {"frequency": "weekly", "count": 13},
        {"frequency": "weekly", "count": "3"},
        {"frequency": "daily", "count": 3},
        {"frequency": "weekly"},
        {"count": 3},
        {"frequency": "monthly", "count": 2},
    ):
        response = client.post(
            "/api/forum/topics",
            json=_society_payload(recurrence=recurrence),
            headers=auth(TOKEN_B),
        )
        assert response.status_code == 422, recurrence
        assert response.get_json()["error"]["code"] == "validation_error"

    # Recurrence still needs manager permission on the society.
    response = client.post(
        "/api/forum/topics",
        json=_society_payload(recurrence={"frequency": "weekly", "count": 2}),
        headers=auth(TOKEN_UNVERIFIED),
    )
    assert response.status_code == 403
    assert len(db.topics) == 3

    # Normal create returns a single-element series.
    response = client.post(
        "/api/forum/topics", json=_society_payload(), headers=auth(TOKEN_B)
    )
    assert response.status_code == 201
    body = response.get_json()
    assert body["series"] == [body["topic"]]
    assert body["topic"]["series"] is None


def test_recurrence_draft_does_not_notify(client, db):
    db.society_followers.append(
        {
            "society_id": SOCIETY_A_ID,
            "user_id": USER_A_ID,
            "created_at": "2026-01-11T09:00:00+00:00",
        }
    )
    response = client.post(
        "/api/forum/topics",
        json=_society_payload(
            status="draft", recurrence={"frequency": "weekly", "count": 2}
        ),
        headers=auth(TOKEN_B),
    )
    assert response.status_code == 201
    body = response.get_json()
    assert len(body["series"]) == 2
    assert all(item["status"] == "draft" for item in body["series"])
    assert db.notifications == []


# ---------------------------------------------------------------------------
# Society calendar feed
# ---------------------------------------------------------------------------


def _calendar_lines(response):
    text = response.get_data(as_text=True)
    return [line for line in text.split("\r\n") if line]


def test_society_calendar_feed(client, db):
    _seed_topic(
        db,
        "10000000-0000-0000-0000-0000000000c1",
        starts_delta=timedelta(days=-3),
        ends_delta=timedelta(days=-2),
        status="completed",
        event_name="Past Expo",
    )
    _seed_topic(
        db,
        "10000000-0000-0000-0000-0000000000c2",
        starts_delta=timedelta(days=8),
        ends_delta=timedelta(days=8, hours=2),
        status="cancelled",
        event_name="Cancelled Mixer",
    )
    _seed_topic(
        db,
        "10000000-0000-0000-0000-0000000000c3",
        starts_delta=timedelta(days=9),
        ends_delta=timedelta(days=9, hours=2),
        status="draft",
        event_name="Draft Thing",
    )
    # Co-hosted event hosted by Arts Club.
    _seed_topic(
        db,
        "10000000-0000-0000-0000-0000000000c4",
        starts_delta=timedelta(days=3),
        ends_delta=timedelta(days=3, hours=1),
        author_id=USER_UNVERIFIED_ID,
        society="Arts Club",
        society_id=SOCIETY_B_ID,
        event_name="Robotics, Arts Jam",
    )
    db.event_cohosts.append(
        {
            "topic_id": "10000000-0000-0000-0000-0000000000c4",
            "society_id": SOCIETY_A_ID,
            "added_by": USER_UNVERIFIED_ID,
            "created_at": "2026-01-11T10:00:00+00:00",
        }
    )

    response = client.get(
        f"/api/societies/{SOCIETY_A_SLUG}/calendar.ics", headers=auth(TOKEN_A)
    )
    assert response.status_code == 200
    assert response.headers["Content-Type"].startswith("text/calendar")
    assert (
        response.headers["Content-Disposition"]
        == 'attachment; filename="robotics-club.ics"'
    )
    lines = _calendar_lines(response)
    assert lines[0] == "BEGIN:VCALENDAR"
    assert lines[-1] == "END:VCALENDAR"
    assert "VERSION:2.0" in lines
    assert "PRODID:-//Campus Heatmap//Events//EN" in lines
    assert "X-WR-CALNAME:Robotics Club" in lines
    assert lines.count("BEGIN:VEVENT") == 2
    assert lines.count("END:VEVENT") == 2
    assert lines.count("BEGIN:VCALENDAR") == 1

    # Ordering: co-hosted (day 3) before TOPIC_B (day 5).
    uids = [line for line in lines if line.startswith("UID:")]
    assert uids == [
        "UID:10000000-0000-0000-0000-0000000000c4@campus-heatmap",
        f"UID:{TOPIC_B_ID}@campus-heatmap",
    ]
    assert "SUMMARY:Robotics\\, Arts Jam" in lines
    assert "SUMMARY:Robotics Demo" in lines
    assert any(line.startswith("DTSTART:") for line in lines)
    assert any(line.startswith("DTEND:") for line in lines)
    assert any(line.startswith("DTSTAMP:") for line in lines)
    assert not any("Past Expo" in line for line in lines)
    assert not any("Cancelled Mixer" in line for line in lines)
    assert not any("Draft Thing" in line for line in lines)

    # Auth required and unknown society 404.
    assert (
        client.get(f"/api/societies/{SOCIETY_A_SLUG}/calendar.ics").status_code
        == 401
    )
    response = client.get(
        "/api/societies/no-such-club/calendar.ics", headers=auth(TOKEN_A)
    )
    assert response.status_code == 404
    assert response.get_json()["error"]["code"] == "society_not_found"


def test_society_calendar_caps_at_200_events(client, db):
    base = datetime.now(timezone.utc) + timedelta(days=1)
    for index in range(205):
        start = base + timedelta(hours=index)
        _seed_topic(
            db,
            f"30000000-0000-0000-0000-{index:012d}",
            starts_delta=timedelta(0),
            ends_delta=timedelta(hours=1),
            event_name=f"Event {index}",
            starts_at=start.isoformat(),
            ends_at=(start + timedelta(hours=1)).isoformat(),
        )
    response = client.get(
        f"/api/societies/{SOCIETY_A_SLUG}/calendar.ics", headers=auth(TOKEN_A)
    )
    assert response.status_code == 200
    lines = _calendar_lines(response)
    assert lines.count("BEGIN:VEVENT") == 200


def test_society_calendar_includes_rescheduled_events(client, db):
    _seed_topic(
        db,
        "10000000-0000-0000-0000-0000000000c5",
        starts_delta=timedelta(days=4),
        ends_delta=timedelta(days=4, hours=1),
        status="rescheduled",
        event_name="Moved Workshop",
    )
    response = client.get(
        f"/api/societies/{SOCIETY_A_SLUG}/calendar.ics", headers=auth(TOKEN_A)
    )
    assert response.status_code == 200
    lines = _calendar_lines(response)
    assert "SUMMARY:Moved Workshop" in lines

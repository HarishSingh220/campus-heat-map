"""Tests for GET /api/events/venue-clashes."""

import uuid
from datetime import datetime, timedelta, timezone

import pytest

from tests.fakes import (
    TOKEN_A,
    TOKEN_B,
    USER_A_ID,
    USER_B_ID,
    auth,
)

MISSING = object()

BASE_QUERY = {
    "starts_at": "2035-06-01T10:00:00+00:00",
    "ends_at": "2035-06-01T12:00:00+00:00",
    "lat": 28.6108,
    "lng": 77.0382,
    "location_name": "Main Auditorium",
}

CLASH_KEYS = {
    "id",
    "event_name",
    "starts_at",
    "ends_at",
    "timezone",
    "status",
    "location",
}
LOCATION_KEYS = {"name", "lat", "lng"}


def make_query(**overrides):
    params = dict(BASE_QUERY)
    for key, value in overrides.items():
        if value is MISSING:
            params.pop(key, None)
        else:
            params[key] = value
    return params


def make_topic(
    *,
    topic_id=None,
    event_name="Overlap Event",
    location_name="Main Auditorium",
    lat=28.6108,
    lng=77.0382,
    starts_at="2035-06-01T10:30:00+00:00",
    ends_at="2035-06-01T11:30:00+00:00",
    status="published",
    author_id=USER_B_ID,
    timezone_name="Asia/Kolkata",
):
    return {
        "id": topic_id or str(uuid.uuid4()),
        "author_id": author_id,
        "event_name": event_name,
        "description": "Private description should never leak",
        "host": "Private Host",
        "society": "Private Society",
        "society_id": None,
        "location_name": location_name,
        "location_lat": lat,
        "location_lng": lng,
        "location_place_id": None,
        "starts_at": starts_at,
        "ends_at": ends_at,
        "all_day": False,
        "timezone": timezone_name,
        "status": status,
        "cancelled_reason": None,
        "rescheduled_from": None,
        "pinned_update": None,
        "capacity": None,
        "waitlist_enabled": False,
        "created_at": "2026-01-01T10:00:00+00:00",
        "updated_at": "2026-01-01T10:00:00+00:00",
    }


def get_clashes(client, token=TOKEN_A, params=None):
    headers = auth(token) if token else {}
    return client.get(
        "/api/events/venue-clashes",
        headers=headers,
        query_string=dict(BASE_QUERY if params is None else params),
    )


def assert_no_forbidden_keys(value, forbidden):
    if isinstance(value, dict):
        for key, item in value.items():
            assert key not in forbidden
            assert_no_forbidden_keys(item, forbidden)
    elif isinstance(value, list):
        for item in value:
            assert_no_forbidden_keys(item, forbidden)


def test_venue_clashes_requires_authentication(client):
    response = client.get(
        "/api/events/venue-clashes", query_string=BASE_QUERY
    )
    assert response.status_code == 401
    assert response.get_json() == {
        "error": {"code": "unauthorized", "message": "Authentication required."}
    }


def test_venue_clashes_rejects_invalid_token(client):
    response = client.get(
        "/api/events/venue-clashes",
        headers=auth("not-a-valid-token"),
        query_string=BASE_QUERY,
    )
    assert response.status_code == 401
    assert response.get_json()["error"]["code"] == "unauthorized"


def test_venue_clashes_success_response_shape(client, db):
    match_id = "30000000-0000-4000-8000-000000000001"
    db.topics.append(
        make_topic(
            topic_id=match_id,
            event_name="Jazz Night",
            starts_at="2035-06-01T10:30:00+00:00",
            ends_at="2035-06-01T11:30:00+00:00",
            status="rescheduled",
            timezone_name="Asia/Kolkata",
        )
    )

    response = get_clashes(client)
    assert response.status_code == 200
    body = response.get_json()
    assert set(body.keys()) == {"clashes"}
    assert len(body["clashes"]) == 1
    clash = body["clashes"][0]
    assert set(clash.keys()) == CLASH_KEYS
    assert set(clash["location"].keys()) == LOCATION_KEYS
    assert clash == {
        "id": match_id,
        "event_name": "Jazz Night",
        "starts_at": "2035-06-01T10:30:00+00:00",
        "ends_at": "2035-06-01T11:30:00+00:00",
        "timezone": "Asia/Kolkata",
        "status": "rescheduled",
        "location": {
            "name": "Main Auditorium",
            "lat": 28.6108,
            "lng": 77.0382,
        },
    }
    assert_no_forbidden_keys(
        body,
        {
            "author",
            "author_id",
            "host",
            "society",
            "society_id",
            "description",
            "email",
            "user_id",
            "attendees",
            "attendee_count",
            "location_place_id",
        },
    )
    raw = response.get_data(as_text=True)
    for secret in (
        USER_B_ID,
        "bob@campus.edu",
        "Private Host",
        "Private Society",
        "Private description",
    ):
        assert secret not in raw


def test_venue_clashes_excludes_closed_and_draft_statuses(client, db):
    included = set()
    for index, status in enumerate(
        ("published", "rescheduled", "cancelled", "draft", "completed")
    ):
        topic_id = f"30000000-0000-4000-8000-00000000010{index}"
        db.topics.append(
            make_topic(
                topic_id=topic_id,
                event_name=f"{status} event",
                status=status,
                author_id=USER_A_ID,
            )
        )
        if status in ("published", "rescheduled"):
            included.add(topic_id)

    response = get_clashes(client)
    assert response.status_code == 200
    ids = {clash["id"] for clash in response.get_json()["clashes"]}
    assert ids == included


def test_venue_clashes_does_not_leak_another_users_draft(client, db):
    published_id = "30000000-0000-4000-8000-000000000201"
    other_draft_id = "30000000-0000-4000-8000-000000000202"
    own_draft_id = "30000000-0000-4000-8000-000000000203"
    db.topics.extend(
        [
            make_topic(
                topic_id=published_id,
                event_name="Public Overlap",
                status="published",
                author_id=USER_B_ID,
            ),
            make_topic(
                topic_id=other_draft_id,
                event_name="Bob Private Draft",
                status="draft",
                author_id=USER_B_ID,
            ),
            make_topic(
                topic_id=own_draft_id,
                event_name="Alice Private Draft",
                status="draft",
                author_id=USER_A_ID,
            ),
        ]
    )

    for token in (TOKEN_A, TOKEN_B):
        response = get_clashes(client, token=token)
        assert response.status_code == 200
        body = response.get_json()
        assert [clash["id"] for clash in body["clashes"]] == [published_id]
        raw = response.get_data(as_text=True)
        assert other_draft_id not in raw
        assert own_draft_id not in raw
        assert "Private Draft" not in raw
        assert USER_A_ID not in raw
        assert USER_B_ID not in raw
        assert_no_forbidden_keys(
            body, {"author", "author_id", "host", "email", "user_id"}
        )


def test_venue_clashes_matches_normalized_location_name_even_when_far(client, db):
    match_id = "30000000-0000-4000-8000-000000000301"
    far_lat, far_lng = 12.9716, 77.5946
    db.topics.extend(
        [
            make_topic(
                topic_id=match_id,
                event_name="Far Name Match",
                location_name="  MAIN\t  Auditorium  ",
                lat=far_lat,
                lng=far_lng,
            ),
            make_topic(
                event_name="Far Other Name",
                location_name="Main Auditorium Annex",
                lat=far_lat,
                lng=far_lng,
            ),
        ]
    )

    response = get_clashes(
        client, params=make_query(location_name="  main   AUDITORIUM ")
    )
    assert response.status_code == 200
    body = response.get_json()
    assert [clash["id"] for clash in body["clashes"]] == [match_id]


def test_venue_clashes_matches_nearby_pin_and_ignores_outside_radius(client, db):
    near_id = "30000000-0000-4000-8000-000000000401"
    far_id = "30000000-0000-4000-8000-000000000402"
    far_name_match_id = "30000000-0000-4000-8000-000000000403"
    db.topics.extend(
        [
            make_topic(
                topic_id=near_id,
                event_name="Nearby Pin",
                location_name="North Gate",
                lat=28.6108 + 0.0005,
                lng=77.0382,
                starts_at="2035-06-01T10:10:00+00:00",
            ),
            make_topic(
                topic_id=far_id,
                event_name="Too Far Pin",
                location_name="North Gate",
                lat=28.6108 + 0.0006,
                lng=77.0382,
                starts_at="2035-06-01T10:20:00+00:00",
            ),
            make_topic(
                topic_id=far_name_match_id,
                event_name="Far Same Name",
                location_name="Different Query Hall",
                lat=28.6108 + 0.01,
                lng=77.0382,
                starts_at="2035-06-01T10:30:00+00:00",
            ),
        ]
    )

    response = get_clashes(
        client, params=make_query(location_name="Different Query Hall")
    )
    assert response.status_code == 200
    body = response.get_json()
    assert [clash["id"] for clash in body["clashes"]] == [
        near_id,
        far_name_match_id,
    ]


def test_venue_clashes_location_name_is_optional(client, db):
    near_id = "30000000-0000-4000-8000-000000000501"
    far_id = "30000000-0000-4000-8000-000000000502"
    db.topics.extend(
        [
            make_topic(
                topic_id=near_id,
                event_name="Unlisted Room Near",
                location_name="Unlisted Room",
                lat=28.6109,
                lng=77.0382,
            ),
            make_topic(
                topic_id=far_id,
                event_name="Unlisted Room Far",
                location_name="Unlisted Room",
                lat=28.7109,
                lng=77.0382,
            ),
        ]
    )

    response = get_clashes(client, params=make_query(location_name=MISSING))
    assert response.status_code == 200
    body = response.get_json()
    assert [clash["id"] for clash in body["clashes"]] == [near_id]


def test_venue_clashes_requires_strict_time_overlap(client, db):
    cases = [
        (
            "Overlap Before",
            "2035-06-01T09:00:00+00:00",
            "2035-06-01T11:00:00+00:00",
            True,
        ),
        (
            "Overlap After",
            "2035-06-01T11:00:00+00:00",
            "2035-06-01T13:00:00+00:00",
            True,
        ),
        (
            "Contains Window",
            "2035-06-01T09:00:00+00:00",
            "2035-06-01T13:00:00+00:00",
            True,
        ),
        (
            "Inside Window",
            "2035-06-01T10:30:00+00:00",
            "2035-06-01T11:30:00+00:00",
            True,
        ),
        (
            "Back To Back End",
            "2035-06-01T12:00:00+00:00",
            "2035-06-01T14:00:00+00:00",
            False,
        ),
        (
            "Back To Back Start",
            "2035-06-01T08:00:00+00:00",
            "2035-06-01T10:00:00+00:00",
            False,
        ),
        (
            "Later",
            "2035-06-01T13:00:00+00:00",
            "2035-06-01T14:00:00+00:00",
            False,
        ),
        (
            "Earlier",
            "2035-06-01T07:00:00+00:00",
            "2035-06-01T09:00:00+00:00",
            False,
        ),
    ]
    expected = set()
    for index, (name, start, end, included) in enumerate(cases):
        topic_id = f"31000000-0000-4000-8000-0000000000{index:02d}"
        db.topics.append(
            make_topic(
                topic_id=topic_id,
                event_name=name,
                starts_at=start,
                ends_at=end,
            )
        )
        if included:
            expected.add(topic_id)

    response = get_clashes(client)
    assert response.status_code == 200
    ids = {clash["id"] for clash in response.get_json()["clashes"]}
    assert ids == expected


def test_venue_clashes_accepts_z_and_offset_timestamps(client, db):
    topic_id = "32000000-0000-4000-8000-000000000001"
    db.topics.append(
        make_topic(
            topic_id=topic_id,
            starts_at="2035-06-01T09:00:00+00:00",
            ends_at="2035-06-01T11:00:00+00:00",
        )
    )

    windows = [
        ("2035-06-01T15:30:00+05:30", "2035-06-01T17:30:00+05:30"),
        ("2035-06-01T10:00:00Z", "2035-06-01T12:00:00Z"),
    ]
    for starts_at, ends_at in windows:
        response = get_clashes(
            client, params=make_query(starts_at=starts_at, ends_at=ends_at)
        )
        assert response.status_code == 200
        body = response.get_json()
        assert [clash["id"] for clash in body["clashes"]] == [topic_id]


def test_venue_clashes_excludes_exclude_id(client, db):
    first_id = "33000000-0000-4000-8000-000000000001"
    second_id = "33000000-0000-4000-8000-000000000002"
    db.topics.extend(
        [
            make_topic(topic_id=first_id, event_name="First Event"),
            make_topic(
                topic_id=second_id,
                event_name="Second Event",
                starts_at="2035-06-01T10:45:00+00:00",
            ),
        ]
    )

    response = get_clashes(client)
    assert response.status_code == 200
    assert [clash["id"] for clash in response.get_json()["clashes"]] == [
        first_id,
        second_id,
    ]

    for exclude_id in (first_id, first_id.upper()):
        response = get_clashes(
            client, params=make_query(exclude_id=exclude_id)
        )
        assert response.status_code == 200
        body = response.get_json()
        assert [clash["id"] for clash in body["clashes"]] == [second_id]


def test_venue_clashes_orders_by_starts_at_and_caps_at_ten(client, db):
    base = datetime(2035, 6, 1, 10, 0, tzinfo=timezone.utc)
    offsets = [300, 30, 0, 420, 150, 60, 240, 90, 360, 120, 480, 180, 210, 270]
    id_by_offset = {}
    plus_half = timezone(timedelta(hours=5, minutes=30))
    for index, offset in enumerate(offsets):
        topic_id = f"34000000-0000-4000-8000-0000000000{index:02d}"
        id_by_offset[offset] = topic_id
        start = base + timedelta(minutes=offset)
        starts_at = (
            start.astimezone(plus_half) if index % 2 else start
        ).isoformat()
        db.topics.append(
            make_topic(
                topic_id=topic_id,
                event_name=f"Cap {offset}",
                location_name="Cap Hall",
                starts_at=starts_at,
                ends_at="2035-06-01T23:00:00+00:00",
                status="rescheduled" if index % 3 == 0 else "published",
            )
        )

    response = get_clashes(
        client,
        params=make_query(
            starts_at="2035-06-01T10:00:00+00:00",
            ends_at="2035-06-01T22:00:00+00:00",
            location_name="Cap Hall",
        ),
    )
    assert response.status_code == 200
    clashes = response.get_json()["clashes"]
    assert len(clashes) == 10
    expected_offsets = sorted(offsets)[:10]
    assert [clash["id"] for clash in clashes] == [
        id_by_offset[offset] for offset in expected_offsets
    ]
    parsed_starts = [
        datetime.fromisoformat(clash["starts_at"]) for clash in clashes
    ]
    assert parsed_starts == sorted(parsed_starts)


@pytest.mark.parametrize(
    "overrides",
    [
        pytest.param({"starts_at": MISSING}, id="missing-starts_at"),
        pytest.param({"ends_at": MISSING}, id="missing-ends_at"),
        pytest.param({"lat": MISSING}, id="missing-lat"),
        pytest.param({"lng": MISSING}, id="missing-lng"),
        pytest.param(
            {"starts_at": "2035-06-01T10:00:00"}, id="naive-starts_at"
        ),
        pytest.param({"ends_at": "2035-06-01T12:00:00"}, id="naive-ends_at"),
        pytest.param({"starts_at": "2035-06-01"}, id="date-only-starts_at"),
        pytest.param({"starts_at": "not-a-datetime"}, id="malformed-starts_at"),
        pytest.param({"ends_at": "not-a-datetime"}, id="malformed-ends_at"),
        pytest.param(
            {"ends_at": "2035-06-01T10:00:00+00:00"},
            id="ends_at-equals-starts_at",
        ),
        pytest.param(
            {"ends_at": "2035-06-01T09:59:59+00:00"},
            id="ends_at-before-starts_at",
        ),
        pytest.param({"lat": "90.0001"}, id="lat-above-range"),
        pytest.param({"lat": "-90.0001"}, id="lat-below-range"),
        pytest.param({"lng": "180.0001"}, id="lng-above-range"),
        pytest.param({"lng": "-180.0001"}, id="lng-below-range"),
        pytest.param({"lat": "north"}, id="lat-not-a-number"),
        pytest.param({"lng": "east"}, id="lng-not-a-number"),
        pytest.param({"lat": "nan"}, id="lat-nan"),
        pytest.param({"lat": "inf"}, id="lat-inf"),
        pytest.param({"lng": "-inf"}, id="lng-negative-inf"),
        pytest.param({"exclude_id": "not-a-uuid"}, id="exclude-id-not-uuid"),
        pytest.param({"exclude_id": ""}, id="exclude-id-empty"),
        pytest.param({"foo": "bar"}, id="unknown-param-foo"),
        pytest.param({"author_id": USER_B_ID}, id="unknown-param-author-id"),
        pytest.param({"user_id": USER_A_ID}, id="unknown-param-user-id"),
        pytest.param({"location_name": "x" * 201}, id="location-name-too-long"),
    ],
)
def test_venue_clashes_rejects_invalid_query(client, overrides):
    response = client.get(
        "/api/events/venue-clashes",
        headers=auth(TOKEN_A),
        query_string=make_query(**overrides),
    )
    assert response.status_code == 422
    body = response.get_json()
    assert set(body.keys()) == {"error"}
    error = body["error"]
    assert set(error.keys()) == {"code", "message"}
    assert error["code"] == "validation_error"
    assert isinstance(error["message"], str) and error["message"]

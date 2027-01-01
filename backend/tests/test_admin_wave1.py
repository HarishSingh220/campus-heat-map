from datetime import datetime, timedelta, timezone

from tests.fakes import (
    ADMIN_TEST_PASSWORD,
    SOCIETY_A_ID,
    SOCIETY_A_SLUG,
    SOCIETY_B_ID,
    SOCIETY_CLAIM_ID,
    SOCIETY_B_SLUG,
    TOKEN_A,
    TOKEN_B,
    TOPIC_A_ID,
    TOPIC_B_ID,
    USER_A_ID,
    USER_B_ID,
    USER_UNVERIFIED_ID,
    auth,
)

ADMIN_SOCIETY_KEYS = {
    "id",
    "name",
    "slug",
    "description",
    "logo_url",
    "contact_email",
    "website_url",
    "instagram_url",
    "linkedin_url",
    "verified",
    "verified_at",
    "created_by",
    "created_at",
    "updated_at",
    "follower_count",
    "member_count",
    "following",
    "membership_role",
    "my_claim_status",
}
ADMIN_CLAIM_KEYS = {
    "id",
    "society_id",
    "society_name",
    "society_slug",
    "user_id",
    "user_display_name",
    "message",
    "status",
    "role",
    "created_at",
    "decided_at",
    "decided_by",
}
ADMIN_EVENT_KEYS = {
    "id",
    "event_name",
    "starts_at",
    "ends_at",
    "all_day",
    "timezone",
    "status",
    "cancelled_reason",
    "rescheduled_from",
    "pinned_update",
    "society",
    "society_ref",
    "author",
    "capacity",
    "waitlist_enabled",
    "created_at",
    "updated_at",
}


def _admin_headers(client, token=TOKEN_A):
    response = client.post(
        "/api/admin/session",
        headers=auth(token),
        json={"password": ADMIN_TEST_PASSWORD},
    )
    assert response.status_code == 200
    return {
        **auth(token),
        "X-Admin-Token": response.get_json()["admin_session"]["token"],
    }


def _non_admin_headers(client):
    return auth(TOKEN_B)


def test_admin_societies_require_non_admin_rejected(client, db):
    headers = _admin_headers(client)
    # Regular user token with admin session is rejected by allowlist/guard.
    response = client.get(
        "/api/admin/societies",
        headers={**auth(TOKEN_B), "X-Admin-Token": headers["X-Admin-Token"]},
    )
    assert response.status_code == 403
    # Missing admin session rejected.
    assert client.get(
        "/api/admin/societies", headers=auth(TOKEN_A)
    ).status_code in (401, 403)
    assert client.get("/api/admin/societies").status_code == 401
    assert client.get("/api/admin/events").status_code == 401
    assert client.get("/api/admin/society-claims").status_code == 401


def test_admin_list_and_create_society(client, db):
    headers = _admin_headers(client)
    response = client.get("/api/admin/societies", headers=headers)
    assert response.status_code == 200
    body = response.get_json()
    assert body["total"] == 2
    for item in body["items"]:
        assert set(item.keys()) == ADMIN_SOCIETY_KEYS
    robotics = next(item for item in body["items"] if item["id"] == SOCIETY_A_ID)
    assert robotics["follower_count"] == 0
    assert robotics["member_count"] == 2

    response = client.get("/api/admin/societies?q=robot", headers=headers)
    assert response.status_code == 200
    assert [item["slug"] for item in response.get_json()["items"]] == [
        SOCIETY_A_SLUG
    ]

    payload = {
        "name": "Drama Club",
        "slug": "drama-club",
        "description": "Stage and screen.",
        "website_url": "https://drama.example.com",
        "contact_email": "drama@campus.edu",
        "verified": True,
    }
    response = client.post(
        "/api/admin/societies", headers=headers, json=payload
    )
    assert response.status_code == 201
    society = response.get_json()["society"]
    assert set(society.keys()) == ADMIN_SOCIETY_KEYS
    assert society["slug"] == "drama-club"
    assert society["verified"] is True
    assert society["verified_at"] is not None
    assert len(db.societies) == 3
    audit = db.admin_audit_log[-1]
    assert audit["action"] == "society.create"
    assert audit["admin_id"] == USER_A_ID
    assert audit["details"]["society_id"] == society["id"]

    # Duplicate slug conflict.
    duplicate = client.post(
        "/api/admin/societies", headers=headers, json=payload
    )
    assert duplicate.status_code == 409
    assert duplicate.get_json()["error"]["code"] == "conflict"

    # Validation errors.
    for bad in (
        {"name": "Bad", "slug": "Bad Slug"},
        {"name": "Bad", "slug": "bad", "website_url": "http://not-https.example"},
        {"name": "Bad", "slug": "bad", "contact_email": "not-an-email"},
        {"name": "", "slug": "bad"},
    ):
        response = client.post("/api/admin/societies", headers=headers, json=bad)
        assert response.status_code == 422


def test_admin_update_society(client, db):
    headers = _admin_headers(client)
    response = client.patch(
        f"/api/admin/societies/{SOCIETY_B_ID}",
        headers=headers,
        json={"verified": True, "description": "Now official."},
    )
    assert response.status_code == 200
    society = response.get_json()["society"]
    assert set(society.keys()) == ADMIN_SOCIETY_KEYS
    assert society["verified"] is True
    assert society["verified_at"] is not None
    assert society["description"] == "Now official."
    assert db.admin_audit_log[-1]["action"] == "society.update"

    response = client.patch(
        f"/api/admin/societies/{SOCIETY_B_ID}",
        headers=headers,
        json={"verified": False},
    )
    assert response.status_code == 200
    assert response.get_json()["society"]["verified_at"] is None

    missing = client.patch(
        "/api/admin/societies/99999999-9999-9999-9999-999999999999",
        headers=headers,
        json={"name": "Nope"},
    )
    assert missing.status_code == 404
    assert missing.get_json()["error"]["code"] == "society_not_found"

    empty = client.patch(
        f"/api/admin/societies/{SOCIETY_B_ID}", headers=headers, json={}
    )
    assert empty.status_code == 422


def test_admin_list_claims_filter_and_privacy(client, db):
    headers = _admin_headers(client)
    response = client.get("/api/admin/society-claims", headers=headers)
    assert response.status_code == 200
    body = response.get_json()
    assert body["total"] == 1
    claim = body["items"][0]
    assert set(claim.keys()) == ADMIN_CLAIM_KEYS
    assert claim["id"] == SOCIETY_CLAIM_ID
    assert claim["society_id"] == SOCIETY_B_ID
    assert claim["society_name"] == "Arts Club"
    assert claim["society_slug"] == SOCIETY_B_SLUG
    assert claim["user_id"] == USER_UNVERIFIED_ID
    assert claim["user_display_name"] == "Cara"
    assert "email" not in str(body)
    assert "cara@campus.edu" not in str(body)

    response = client.get(
        "/api/admin/society-claims?status=approved", headers=headers
    )
    assert response.status_code == 200
    assert response.get_json() == {"items": [], "total": 0}

    response = client.get(
        "/api/admin/society-claims?status=bogus", headers=headers
    )
    assert response.status_code == 422


def test_admin_approve_claim_creates_membership_and_audit(client, db):
    headers = _admin_headers(client)
    response = client.patch(
        f"/api/admin/society-claims/{SOCIETY_CLAIM_ID}",
        headers=headers,
        json={"decision": "approved", "role": "owner"},
    )
    assert response.status_code == 200
    claim = response.get_json()["claim"]
    assert set(claim.keys()) == ADMIN_CLAIM_KEYS
    assert claim["status"] == "approved"
    assert claim["role"] == "owner"
    assert claim["decided_at"] is not None
    assert claim["decided_by"] == USER_A_ID
    stored = next(row for row in db.society_claims if row["id"] == SOCIETY_CLAIM_ID)
    assert stored["status"] == "approved"
    member = next(
        (
            row
            for row in db.society_members
            if row["society_id"] == SOCIETY_B_ID
            and row["user_id"] == USER_UNVERIFIED_ID
        ),
        None,
    )
    assert member is not None and member["role"] == "owner"
    audit = db.admin_audit_log[-1]
    assert audit["action"] == "society_claim.approved"
    assert audit["target_user_id"] == USER_UNVERIFIED_ID
    assert audit["details"]["role"] == "owner"

    again = client.patch(
        f"/api/admin/society-claims/{SOCIETY_CLAIM_ID}",
        headers=headers,
        json={"decision": "rejected"},
    )
    assert again.status_code == 409
    assert again.get_json()["error"]["code"] == "claim_already_reviewed"


def test_admin_reject_claim_default_and_validation(client, db):
    headers = _admin_headers(client)
    bad = client.patch(
        f"/api/admin/society-claims/{SOCIETY_CLAIM_ID}",
        headers=headers,
        json={"decision": "rejected", "role": "editor"},
    )
    assert bad.status_code == 422

    missing = client.patch(
        "/api/admin/society-claims/99999999-9999-9999-9999-999999999999",
        headers=headers,
        json={"decision": "approved"},
    )
    assert missing.status_code == 404
    assert missing.get_json()["error"]["code"] == "claim_not_found"

    response = client.patch(
        f"/api/admin/society-claims/{SOCIETY_CLAIM_ID}",
        headers=headers,
        json={"decision": "rejected"},
    )
    assert response.status_code == 200
    assert response.get_json()["claim"]["status"] == "rejected"
    assert db.admin_audit_log[-1]["action"] == "society_claim.rejected"


def test_admin_events_list_views_and_drafts(client, db):
    headers = _admin_headers(client)
    draft = {
        "id": "dddddddd-0000-4000-8000-000000000001",
        "author_id": USER_A_ID,
        "event_name": "Secret Draft",
        "description": "Not published yet.",
        "host": "Alice",
        "society": "Secret Society",
        "society_id": None,
        "location_name": "TBD",
        "location_lat": 12.9,
        "location_lng": 77.5,
        "location_place_id": None,
        "starts_at": (datetime.now(timezone.utc) + timedelta(days=3)).isoformat(),
        "ends_at": (datetime.now(timezone.utc) + timedelta(days=3, hours=1)).isoformat(),
        "all_day": False,
        "timezone": "Asia/Kolkata",
        "status": "draft",
        "cancelled_reason": None,
        "rescheduled_from": None,
        "pinned_update": None,
        "capacity": None,
        "waitlist_enabled": False,
        "created_at": "2026-01-08T10:00:00+00:00",
        "updated_at": "2026-01-08T10:00:00+00:00",
    }
    db.topics.append(draft)

    response = client.get("/api/admin/events", headers=headers)
    assert response.status_code == 200
    body = response.get_json()
    assert body["total"] == 4
    for item in body["items"]:
        assert set(item.keys()) == ADMIN_EVENT_KEYS
    assert any(item["id"] == draft["id"] for item in body["items"])

    upcoming = client.get(
        "/api/admin/events?view=upcoming", headers=headers
    ).get_json()
    assert {item["id"] for item in upcoming["items"]} == {
        TOPIC_A_ID,
        TOPIC_B_ID,
    }

    past = client.get("/api/admin/events?view=past", headers=headers).get_json()
    assert [item["id"] for item in past["items"]] == [
        "10000000-0000-0000-0000-000000000003"
    ]

    # Drafts are hidden from other users publicly.
    public = client.get(
        "/api/forum/topics", headers=auth(TOKEN_B)
    ).get_json()
    assert draft["id"] not in {item["id"] for item in public["items"]}
    # But the author sees their own draft.
    mine = client.get("/api/forum/topics", headers=auth(TOKEN_A)).get_json()
    assert draft["id"] in {item["id"] for item in mine["items"]}


def test_admin_event_override_past_event_and_audit(client, db):
    headers = _admin_headers(client)
    past_id = "10000000-0000-0000-0000-000000000003"
    old_start = next(row for row in db.topics if row["id"] == past_id)["starts_at"]
    new_start = datetime.now(timezone.utc) - timedelta(days=2)
    new_end = datetime.now(timezone.utc) - timedelta(days=1)
    response = client.patch(
        f"/api/admin/events/{past_id}",
        headers=headers,
        json={
            "starts_at": new_start.isoformat(),
            "ends_at": new_end.isoformat(),
            "pinned_update": "  Moved online.  ",
            "status": "published",
        },
    )
    assert response.status_code == 200
    event = response.get_json()["topic"]
    assert set(event.keys()) == ADMIN_EVENT_KEYS
    assert event["pinned_update"] == "Moved online."
    assert event["rescheduled_from"] == old_start
    audit = db.admin_audit_log[-1]
    assert audit["action"] == "event.override"
    assert audit["target_user_id"] == USER_A_ID
    assert audit["details"]["changed_fields"] == [
        "ends_at",
        "pinned_update",
        "starts_at",
        "status",
    ]

    # Clear optional fields with null.
    response = client.patch(
        f"/api/admin/events/{past_id}",
        headers=headers,
        json={"pinned_update": None, "capacity": None},
    )
    assert response.status_code == 200
    assert response.get_json()["topic"]["pinned_update"] is None

    # Cancelled requires a reason.
    response = client.patch(
        f"/api/admin/events/{past_id}",
        headers=headers,
        json={"status": "cancelled"},
    )
    assert response.status_code == 422
    assert response.get_json()["error"]["code"] == "validation_error"

    response = client.patch(
        f"/api/admin/events/{past_id}",
        headers=headers,
        json={"status": "cancelled", "cancelled_reason": "Weather"},
    )
    assert response.status_code == 200
    assert response.get_json()["topic"]["cancelled_reason"] == "Weather"

    # Ends before starts rejected.
    response = client.patch(
        f"/api/admin/events/{past_id}",
        headers=headers,
        json={
            "starts_at": new_end.isoformat(),
            "ends_at": new_start.isoformat(),
        },
    )
    assert response.status_code == 422

    empty = client.patch(
        f"/api/admin/events/{past_id}", headers=headers, json={}
    )
    assert empty.status_code == 422

    missing = client.patch(
        "/api/admin/events/99999999-9999-9999-9999-999999999999",
        headers=headers,
        json={"status": "published"},
    )
    assert missing.status_code == 404


def test_admin_write_routes_reject_non_admin_with_valid_admin_session(client, db):
    headers = _admin_headers(client, TOKEN_A)
    forbidden_headers = {
        **auth(TOKEN_B),
        "X-Admin-Token": headers["X-Admin-Token"],
    }
    response = client.patch(
        f"/api/admin/events/{TOPIC_A_ID}",
        headers=forbidden_headers,
        json={"status": "cancelled", "cancelled_reason": "Nope"},
    )
    assert response.status_code == 403
    response = client.patch(
        f"/api/admin/societies/{SOCIETY_A_ID}",
        headers=forbidden_headers,
        json={"name": "Hacked"},
    )
    assert response.status_code == 403
    assert db.admin_audit_log == []

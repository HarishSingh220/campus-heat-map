from datetime import datetime, timedelta, timezone

from tests.fakes import (
    SOCIETY_A_ID,
    SOCIETY_A_SLUG,
    SOCIETY_B_ID,
    SOCIETY_B_SLUG,
    SOCIETY_CLAIM_ID,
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

SOCIETY_KEYS = {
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
    "follower_count",
    "following",
    "membership_role",
    "my_claim_status",
    "created_at",
}
CLAIM_KEYS = {"id", "society_id", "user_id", "message", "status", "created_at"}
MISSING_SLUG = "does-not-exist"


def test_list_societies_success_and_privacy(client, db):
    db.society_followers.append(
        {
            "society_id": SOCIETY_A_ID,
            "user_id": USER_B_ID,
            "created_at": "2026-01-13T09:00:00+00:00",
        }
    )
    response = client.get("/api/societies", headers=auth(TOKEN_A))
    assert response.status_code == 200
    body = response.get_json()
    assert body["total"] == 2
    items = body["items"]
    assert [item["slug"] for item in items] == [
        SOCIETY_A_SLUG,
        SOCIETY_B_SLUG,
    ]
    for item in items:
        assert set(item.keys()) == SOCIETY_KEYS
    robotics = items[0]
    assert robotics["verified"] is True
    assert robotics["follower_count"] == 1
    assert robotics["following"] is False
    assert robotics["membership_role"] == "editor"
    arts = items[1]
    assert arts["verified"] is False
    assert arts["membership_role"] is None
    # Never expose created_by or membership identities.
    assert "created_by" not in str(body)
    assert "user_id" not in str(body)
    assert USER_B_ID not in str(body)
    assert "alice@campus.edu" not in str(body)

    response = client.get("/api/societies", headers=auth(TOKEN_B))
    robotics = response.get_json()["items"][0]
    assert robotics["membership_role"] == "owner"
    assert robotics["following"] is True


def test_list_societies_pagination_and_validation(client, db):
    response = client.get(
        "/api/societies?limit=1&offset=1", headers=auth(TOKEN_A)
    )
    assert response.status_code == 200
    body = response.get_json()
    assert body["total"] == 2
    assert [item["slug"] for item in body["items"]] == [SOCIETY_B_SLUG]

    response = client.get(
        "/api/societies?limit=100", headers=auth(TOKEN_A)
    )
    assert response.status_code == 422


def test_societies_requires_auth(client):
    assert client.get("/api/societies").status_code == 401
    assert client.get(f"/api/societies/{SOCIETY_A_SLUG}").status_code == 401
    assert (
        client.put(
            f"/api/societies/{SOCIETY_A_SLUG}/follow",
            json={"following": True},
        ).status_code
        == 401
    )
    assert (
        client.post(
            f"/api/societies/{SOCIETY_A_SLUG}/claims",
            json={"message": "I would like to help run this society."},
        ).status_code
        == 401
    )


def test_society_detail_success_and_events(client, db):
    topic_c = next(row for row in db.topics if row["id"] == TOPIC_C_ID)
    topic_c["society_id"] = SOCIETY_A_ID
    response = client.get(
        f"/api/societies/{SOCIETY_A_SLUG}", headers=auth(TOKEN_A)
    )
    assert response.status_code == 200
    body = response.get_json()
    assert set(body.keys()) == {"society", "upcoming_events", "past_events"}
    assert set(body["society"].keys()) == SOCIETY_KEYS
    assert [item["id"] for item in body["upcoming_events"]] == [TOPIC_B_ID]
    assert [item["id"] for item in body["past_events"]] == [topic_c["id"]]
    upcoming = body["upcoming_events"][0]
    assert "rsvp" in upcoming and "permissions" in upcoming
    assert upcoming["society_ref"]["slug"] == SOCIETY_A_SLUG
    assert upcoming["permissions"] == {
        "can_edit": True,
        "can_delete": False,
        "can_view_attendees": True,
    }


def test_society_detail_cancelled_excluded_from_upcoming(client, db):
    topic = next(row for row in db.topics if row["id"] == TOPIC_B_ID)
    topic["status"] = "cancelled"
    topic["cancelled_reason"] = "Venue closed"
    response = client.get(
        f"/api/societies/{SOCIETY_A_SLUG}", headers=auth(TOKEN_B)
    )
    assert response.status_code == 200
    body = response.get_json()
    assert body["upcoming_events"] == []
    assert [item["id"] for item in body["past_events"]] == [TOPIC_B_ID]


def test_society_detail_not_found(client, db):
    response = client.get(
        f"/api/societies/{MISSING_SLUG}", headers=auth(TOKEN_A)
    )
    assert response.status_code == 404
    assert response.get_json()["error"]["code"] == "society_not_found"


def test_follow_and_unfollow_verified_society(client, db):
    response = client.put(
        f"/api/societies/{SOCIETY_A_SLUG}/follow",
        headers=auth(TOKEN_A),
        json={"following": True},
    )
    assert response.status_code == 200
    assert response.get_json() == {"following": True, "follower_count": 1}

    detail = client.get(
        f"/api/societies/{SOCIETY_A_SLUG}", headers=auth(TOKEN_A)
    ).get_json()["society"]
    assert detail["following"] is True
    assert detail["follower_count"] == 1

    response = client.put(
        f"/api/societies/{SOCIETY_A_SLUG}/follow",
        headers=auth(TOKEN_A),
        json={"following": False},
    )
    assert response.status_code == 200
    assert response.get_json() == {"following": False, "follower_count": 0}


def test_follow_unverified_and_missing_society(client, db):
    response = client.put(
        f"/api/societies/{SOCIETY_B_SLUG}/follow",
        headers=auth(TOKEN_A),
        json={"following": True},
    )
    assert response.status_code == 404
    assert response.get_json()["error"]["code"] == "society_not_found"
    assert "verified" in response.get_json()["error"]["message"].lower()

    response = client.put(
        f"/api/societies/{MISSING_SLUG}/follow",
        headers=auth(TOKEN_A),
        json={"following": True},
    )
    assert response.status_code == 404
    assert response.get_json()["error"]["code"] == "society_not_found"

    response = client.put(
        f"/api/societies/{SOCIETY_A_SLUG}/follow",
        headers=auth(TOKEN_A),
        json={"following": "yes"},
    )
    assert response.status_code == 422


def test_create_claim_success(client, db):
    response = client.post(
        f"/api/societies/{SOCIETY_B_SLUG}/claims",
        headers=auth(TOKEN_B),
        json={"message": "  I run art workshops and want to help.  "},
    )
    assert response.status_code == 201
    claim = response.get_json()["claim"]
    assert set(claim.keys()) == CLAIM_KEYS
    assert claim["society_id"] == SOCIETY_B_ID
    assert claim["status"] == "pending"
    assert claim["message"] == "I run art workshops and want to help."
    stored = [
        row
        for row in db.society_claims
        if row["society_id"] == SOCIETY_B_ID and row["user_id"] == USER_B_ID
    ]
    assert len(stored) == 1

    # Another user's claims are not leaked in the response.
    assert USER_UNVERIFIED_ID not in str(claim)
    assert SOCIETY_CLAIM_ID not in str(claim)


def test_create_claim_blocked_for_manager_and_pending(client, db):
    response = client.post(
        f"/api/societies/{SOCIETY_A_SLUG}/claims",
        headers=auth(TOKEN_A),
        json={"message": "I already help manage this society."},
    )
    assert response.status_code == 409
    assert response.get_json()["error"]["code"] == "already_manager"

    response = client.post(
        f"/api/societies/{SOCIETY_B_SLUG}/claims",
        headers=auth(TOKEN_UNVERIFIED),
        json={"message": "I already sent a claim for the Arts Club."},
    )
    assert response.status_code == 409
    assert response.get_json()["error"]["code"] == "claim_pending"


def test_create_claim_validation_and_missing_society(client, db):
    response = client.post(
        f"/api/societies/{SOCIETY_B_SLUG}/claims",
        headers=auth(TOKEN_B),
        json={"message": "short"},
    )
    assert response.status_code == 422
    assert response.get_json()["error"]["code"] == "validation_error"

    response = client.post(
        f"/api/societies/{MISSING_SLUG}/claims",
        headers=auth(TOKEN_B),
        json={"message": "A valid length message to claim."},
    )
    assert response.status_code == 404
    assert response.get_json()["error"]["code"] == "society_not_found"

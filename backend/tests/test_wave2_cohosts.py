from tests.fakes import (
    SOCIETY_A_SLUG,
    SOCIETY_B_ID,
    SOCIETY_B_SLUG,
    TOKEN_A,
    TOKEN_B,
    TOKEN_UNVERIFIED,
    TOPIC_A_ID,
    TOPIC_B_ID,
    USER_B_ID,
    USER_UNVERIFIED_ID,
    auth,
)

MISSING_ID = "99999999-9999-9999-9999-999999999999"
COHOST_KEYS = {"id", "name", "slug", "verified"}


def test_add_and_remove_cohost(client, db):
    response = client.post(
        f"/api/forum/topics/{TOPIC_B_ID}/cohosts",
        json={"society_slug": SOCIETY_B_SLUG},
        headers=auth(TOKEN_B),
    )
    assert response.status_code == 201
    cohosts = response.get_json()["cohosts"]
    assert len(cohosts) == 1
    ref = cohosts[0]
    assert set(ref.keys()) == COHOST_KEYS
    assert ref == {
        "id": SOCIETY_B_ID,
        "name": "Arts Club",
        "slug": SOCIETY_B_SLUG,
        "verified": False,
    }
    assert len(db.event_cohosts) == 1
    row = db.event_cohosts[0]
    assert row["topic_id"] == TOPIC_B_ID
    assert row["society_id"] == SOCIETY_B_ID
    assert str(row["added_by"]).lower() == USER_B_ID

    # Serialized on the topic.
    topic = client.get(
        f"/api/forum/topics/{TOPIC_B_ID}", headers=auth(TOKEN_A)
    ).get_json()["topic"]
    assert topic["cohosts"] == [ref]

    # Society page lists co-hosted events under upcoming events.
    page = client.get(
        f"/api/societies/{SOCIETY_B_SLUG}", headers=auth(TOKEN_A)
    ).get_json()
    assert [event["id"] for event in page["upcoming_events"]] == [TOPIC_B_ID]
    assert page["upcoming_events"][0]["cohosts"] == [ref]

    # Duplicate rejected.
    response = client.post(
        f"/api/forum/topics/{TOPIC_B_ID}/cohosts",
        json={"society_slug": SOCIETY_B_SLUG},
        headers=auth(TOKEN_B),
    )
    assert response.status_code == 409
    assert response.get_json()["error"]["code"] == "cohost_invalid"

    # Remove by slug.
    response = client.delete(
        f"/api/forum/topics/{TOPIC_B_ID}/cohosts/{SOCIETY_B_SLUG}",
        headers=auth(TOKEN_B),
    )
    assert response.status_code == 200
    assert response.get_json() == {"cohosts": []}
    assert db.event_cohosts == []

    # Removing again -> 404.
    response = client.delete(
        f"/api/forum/topics/{TOPIC_B_ID}/cohosts/{SOCIETY_B_SLUG}",
        headers=auth(TOKEN_B),
    )
    assert response.status_code == 404
    assert response.get_json()["error"]["code"] == "not_found"


def test_cohost_validation_and_permissions(client, db):
    # Slug validation.
    response = client.post(
        f"/api/forum/topics/{TOPIC_B_ID}/cohosts",
        json={"society_slug": "Not A Slug!"},
        headers=auth(TOKEN_B),
    )
    assert response.status_code == 422
    assert response.get_json()["error"]["code"] == "validation_error"

    # Primary society cannot co-host itself.
    response = client.post(
        f"/api/forum/topics/{TOPIC_B_ID}/cohosts",
        json={"society_slug": SOCIETY_A_SLUG},
        headers=auth(TOKEN_B),
    )
    assert response.status_code == 409
    assert response.get_json()["error"]["code"] == "cohost_invalid"

    # Unknown society -> 404.
    response = client.post(
        f"/api/forum/topics/{TOPIC_B_ID}/cohosts",
        json={"society_slug": "no-such-club"},
        headers=auth(TOKEN_B),
    )
    assert response.status_code == 404
    assert response.get_json()["error"]["code"] == "society_not_found"

    # Non-manager forbidden.
    response = client.post(
        f"/api/forum/topics/{TOPIC_B_ID}/cohosts",
        json={"society_slug": SOCIETY_B_SLUG},
        headers=auth(TOKEN_UNVERIFIED),
    )
    assert response.status_code == 403

    # Unknown topic.
    response = client.post(
        f"/api/forum/topics/{MISSING_ID}/cohosts",
        json={"society_slug": SOCIETY_B_SLUG},
        headers=auth(TOKEN_B),
    )
    assert response.status_code == 404
    assert response.get_json()["error"]["code"] == "topic_not_found"

    # Personal event (no society) cannot have co-hosts, even by its author.
    response = client.post(
        f"/api/forum/topics/{TOPIC_A_ID}/cohosts",
        json={"society_slug": SOCIETY_B_SLUG},
        headers=auth(TOKEN_A),
    )
    assert response.status_code == 409
    assert response.get_json()["error"]["code"] == "cohost_invalid"
    assert db.event_cohosts == []

    # Unauthenticated.
    assert (
        client.post(
            f"/api/forum/topics/{TOPIC_B_ID}/cohosts",
            json={"society_slug": SOCIETY_B_SLUG},
        ).status_code
        == 401
    )
    assert (
        client.delete(
            f"/api/forum/topics/{TOPIC_B_ID}/cohosts/{SOCIETY_B_SLUG}"
        ).status_code
        == 401
    )


def test_cohost_limit_and_remove_permissions(client, db):
    for index in range(5):
        db.societies.append(
            {
                "id": f"cccccccc-0000-4000-8000-00000000000{index}",
                "name": f"Club {index}",
                "slug": f"club-{index}",
                "description": "",
                "logo_url": None,
                "contact_email": None,
                "website_url": None,
                "instagram_url": None,
                "linkedin_url": None,
                "verified_at": None,
                "created_by": USER_B_ID,
                "created_at": "2026-01-11T09:00:00+00:00",
                "updated_at": "2026-01-11T09:00:00+00:00",
            }
        )
    for index in range(5):
        response = client.post(
            f"/api/forum/topics/{TOPIC_B_ID}/cohosts",
            json={"society_slug": f"club-{index}"},
            headers=auth(TOKEN_B),
        )
        assert response.status_code == 201, index
    assert len(db.event_cohosts) == 5
    response = client.post(
        f"/api/forum/topics/{TOPIC_B_ID}/cohosts",
        json={"society_slug": SOCIETY_B_SLUG},
        headers=auth(TOKEN_B),
    )
    assert response.status_code == 409
    assert response.get_json()["error"]["code"] == "cohost_invalid"

    # Editor of the primary society can also manage co-hosts (Alice).
    response = client.delete(
        f"/api/forum/topics/{TOPIC_B_ID}/cohosts/club-0",
        headers=auth(TOKEN_A),
    )
    assert response.status_code == 200
    assert len(response.get_json()["cohosts"]) == 4

    # Non-manager cannot remove.
    response = client.delete(
        f"/api/forum/topics/{TOPIC_B_ID}/cohosts/club-1",
        headers=auth(TOKEN_UNVERIFIED),
    )
    assert response.status_code == 403

    # Unknown co-host slug -> 404 society_not_found.
    response = client.delete(
        f"/api/forum/topics/{TOPIC_B_ID}/cohosts/no-such-club",
        headers=auth(TOKEN_B),
    )
    assert response.status_code == 404
    assert response.get_json()["error"]["code"] == "society_not_found"


def test_cohost_manager_gains_edit_and_attendee_permissions(client, db):
    # Make Cara (unverified profile) an editor of Arts Club.
    db.society_members.append(
        {
            "society_id": SOCIETY_B_ID,
            "user_id": USER_UNVERIFIED_ID,
            "role": "editor",
            "created_at": "2026-01-11T09:00:00+00:00",
        }
    )
    before = client.get(
        f"/api/forum/topics/{TOPIC_B_ID}", headers=auth(TOKEN_UNVERIFIED)
    ).get_json()["topic"]
    assert before["permissions"]["can_edit"] is False
    assert before["permissions"]["can_view_attendees"] is False

    response = client.post(
        f"/api/forum/topics/{TOPIC_B_ID}/cohosts",
        json={"society_slug": SOCIETY_B_SLUG},
        headers=auth(TOKEN_B),
    )
    assert response.status_code == 201

    after = client.get(
        f"/api/forum/topics/{TOPIC_B_ID}", headers=auth(TOKEN_UNVERIFIED)
    ).get_json()["topic"]
    assert after["permissions"]["can_edit"] is True
    assert after["permissions"]["can_view_attendees"] is True
    assert after["permissions"]["can_delete"] is False

    # Co-host manager can PATCH the event.
    response = client.patch(
        f"/api/forum/topics/{TOPIC_B_ID}",
        json={"description": "Updated by co-host"},
        headers=auth(TOKEN_UNVERIFIED),
    )
    assert response.status_code == 200
    assert response.get_json()["topic"]["description"] == "Updated by co-host"

    # ...and read the attendee list via the RPC.
    attendees = client.get(
        f"/api/forum/topics/{TOPIC_B_ID}/attendees", headers=auth(TOKEN_UNVERIFIED)
    )
    assert attendees.status_code == 200

    # Removing the co-host revokes the permissions again.
    response = client.delete(
        f"/api/forum/topics/{TOPIC_B_ID}/cohosts/{SOCIETY_B_SLUG}",
        headers=auth(TOKEN_B),
    )
    assert response.status_code == 200
    revoked = client.get(
        f"/api/forum/topics/{TOPIC_B_ID}", headers=auth(TOKEN_UNVERIFIED)
    ).get_json()["topic"]
    assert revoked["permissions"]["can_edit"] is False
    assert revoked["permissions"]["can_view_attendees"] is False
    assert revoked["cohosts"] == []

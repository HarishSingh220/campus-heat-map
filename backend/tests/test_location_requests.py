import pytest

from tests.fakes import TOKEN_A, TOKEN_B, USER_A_ID, USER_B_ID, USER_UNVERIFIED_ID, auth


def test_request_location_success_and_duplicate(client, db):
    response = client.post(
        "/api/location/requests",
        headers=auth(TOKEN_A),
        json={"target_user_id": USER_B_ID},
    )
    assert response.status_code == 201
    location_request = response.get_json()["request"]
    assert location_request["requester_id"] == USER_A_ID
    assert location_request["target_id"] == USER_B_ID
    assert location_request["status"] == "pending"
    assert len(db.location_requests) == 1

    duplicate = client.post(
        "/api/location/requests",
        headers=auth(TOKEN_A),
        json={"target_user_id": USER_B_ID},
    )
    assert duplicate.status_code == 409
    assert duplicate.get_json()["error"]["code"] == "conflict"


def test_request_location_rejects_self_and_unknown_user(client, db):
    self_response = client.post(
        "/api/location/requests",
        headers=auth(TOKEN_A),
        json={"target_user_id": USER_A_ID},
    )
    assert self_response.status_code == 422

    unknown_response = client.post(
        "/api/location/requests",
        headers=auth(TOKEN_A),
        json={"target_user_id": "99999999-9999-9999-9999-999999999999"},
    )
    assert unknown_response.status_code == 404
    assert db.location_requests == []


def test_location_cannot_be_read_until_target_approves(client):
    created = client.post(
        "/api/location/requests",
        headers=auth(TOKEN_A),
        json={"target_user_id": USER_B_ID},
    )
    request_id = created.get_json()["request"]["id"]

    pending_location = client.get(
        f"/api/location/requests/{request_id}/location",
        headers=auth(TOKEN_A),
    )
    assert pending_location.status_code == 404
    assert pending_location.get_json()["error"]["code"] == "location_not_available"


def test_target_approves_and_requester_reads_coordinates(client):
    created = client.post(
        "/api/location/requests",
        headers=auth(TOKEN_A),
        json={"target_user_id": USER_B_ID},
    )
    request_id = created.get_json()["request"]["id"]

    approved = client.post(
        f"/api/location/requests/{request_id}/approve",
        headers=auth(TOKEN_B),
        json={"lat": 28.6139, "lng": 77.2090},
    )
    assert approved.status_code == 200
    assert approved.get_json()["location"] == {
        "request_id": request_id,
        "lat": 28.6139,
        "lng": 77.2090,
        "shared_at": approved.get_json()["location"]["shared_at"],
    }

    requester_result = client.get(
        f"/api/location/requests/{request_id}/location",
        headers=auth(TOKEN_A),
    )
    assert requester_result.status_code == 200
    location = requester_result.get_json()["location"]
    assert location["lat"] == 28.6139
    assert location["lng"] == 77.2090

    wrong_user = client.get(
        f"/api/location/requests/{request_id}/location",
        headers=auth(TOKEN_A + "-invalid"),
    )
    assert wrong_user.status_code == 401


def test_only_target_can_approve_or_deny(client, db):
    created = client.post(
        "/api/location/requests",
        headers=auth(TOKEN_A),
        json={"target_user_id": USER_B_ID},
    )
    request_id = created.get_json()["request"]["id"]

    wrong_approve = client.post(
        f"/api/location/requests/{request_id}/approve",
        headers=auth(TOKEN_A),
        json={"lat": 28.6, "lng": 77.2},
    )
    assert wrong_approve.status_code == 404

    denied = client.post(
        f"/api/location/requests/{request_id}/deny",
        headers=auth(TOKEN_B),
    )
    assert denied.status_code == 200
    assert denied.get_json()["request"]["status"] == "denied"

    approved_after_deny = client.post(
        f"/api/location/requests/{request_id}/approve",
        headers=auth(TOKEN_B),
        json={"lat": 28.6, "lng": 77.2},
    )
    assert approved_after_deny.status_code == 404
    assert db.location_shared_locations == []


@pytest.mark.parametrize(
    "payload",
    [
        {},
        {"lat": -91, "lng": 77},
        {"lat": 28.6, "lng": 181},
        {"lat": "28.6", "lng": 77},
        {"lat": 28.6, "lng": 77, "extra": True},
    ],
)
def test_location_approval_validation(client, payload):
    created = client.post(
        "/api/location/requests",
        headers=auth(TOKEN_A),
        json={"target_user_id": USER_B_ID},
    )
    request_id = created.get_json()["request"]["id"]
    response = client.post(
        f"/api/location/requests/{request_id}/approve",
        headers=auth(TOKEN_B),
        json=payload,
    )
    assert response.status_code in (422, 404)

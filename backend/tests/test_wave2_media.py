import io

from tests.fakes import (
    SOCIETY_B_ID,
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
MEDIA_KEYS = {"id", "url", "is_cover", "position", "created_at"}


def _png(name="photo.png"):
    return (io.BytesIO(b"\x89PNG\r\n\x1a\n" + b"0" * 64), name, "image/png")


def _jpg(name="photo.jpg"):
    return (io.BytesIO(b"\xff\xd8\xff\xe0" + b"0" * 64), name, "image/jpeg")


def _webp(name="photo.webp"):
    return (io.BytesIO(b"RIFF0000WEBP" + b"0" * 64), name, "image/webp")


def test_upload_media_as_editor_and_topic_exposes_it(client, db):
    response = client.post(
        f"/api/forum/topics/{TOPIC_B_ID}/media",
        data={"file": _jpg(), "is_cover": "true"},
        headers=auth(TOKEN_B),
        content_type="multipart/form-data",
    )
    assert response.status_code == 201
    media = response.get_json()["media"]
    assert set(media.keys()) == MEDIA_KEYS
    assert media["is_cover"] is True
    assert media["position"] == 0
    assert media["url"] == (
        f"https://storage.test/event-media/topics/{TOPIC_B_ID}/"
        f"{media['id']}.jpg?token=signed"
    ) or media["url"].startswith(
        f"https://storage.test/event-media/topics/{TOPIC_B_ID}/"
    )

    assert len(db.storage_uploads) == 1
    upload = db.storage_uploads[0]
    assert upload["bucket"] == "event-media"
    assert upload["path"].startswith(f"topics/{TOPIC_B_ID}/")
    assert upload["path"].endswith(".jpg")
    assert upload["content_type"] == "image/jpeg"
    assert upload["size"] == 68
    # Storage is always called with the server-only secret key.
    assert db.storage_tokens and db.storage_tokens[0]

    topic = client.get(
        f"/api/forum/topics/{TOPIC_B_ID}", headers=auth(TOKEN_A)
    ).get_json()["topic"]
    assert topic["cover_image_url"] == media["url"]
    assert topic["media"] == [media]

    # Second upload without cover gets the next position.
    response = client.post(
        f"/api/forum/topics/{TOPIC_B_ID}/media",
        data={"file": _png()},
        headers=auth(TOKEN_B),
        content_type="multipart/form-data",
    )
    assert response.status_code == 201
    second = response.get_json()["media"]
    assert second["is_cover"] is False
    assert second["position"] == 1
    assert second["url"].endswith(".png?token=signed")


def test_upload_webp_accepted_and_media_fields_validated(client, db):
    response = client.post(
        f"/api/forum/topics/{TOPIC_A_ID}/media",
        data={"file": _webp()},
        headers=auth(TOKEN_A),
        content_type="multipart/form-data",
    )
    assert response.status_code == 201

    # Wrong file type.
    response = client.post(
        f"/api/forum/topics/{TOPIC_A_ID}/media",
        data={"file": (io.BytesIO(b"hello"), "notes.txt", "text/plain")},
        headers=auth(TOKEN_A),
        content_type="multipart/form-data",
    )
    assert response.status_code == 422
    error = response.get_json()["error"]
    assert error["code"] == "validation_error"
    assert error["message"].startswith("file:")

    # Missing file.
    response = client.post(
        f"/api/forum/topics/{TOPIC_A_ID}/media",
        data={},
        headers=auth(TOKEN_A),
        content_type="multipart/form-data",
    )
    assert response.status_code == 422
    assert response.get_json()["error"]["message"].startswith("file:")

    # Empty file.
    response = client.post(
        f"/api/forum/topics/{TOPIC_A_ID}/media",
        data={"file": (io.BytesIO(b""), "empty.png", "image/png")},
        headers=auth(TOKEN_A),
        content_type="multipart/form-data",
    )
    assert response.status_code == 422

    # Oversized file (5 MB + 1 byte).
    big = io.BytesIO(b"0" * (5 * 1024 * 1024 + 1))
    response = client.post(
        f"/api/forum/topics/{TOPIC_A_ID}/media",
        data={"file": (big, "big.png", "image/png")},
        headers=auth(TOKEN_A),
        content_type="multipart/form-data",
    )
    assert response.status_code == 422
    assert "5 MB" in response.get_json()["error"]["message"]


def test_upload_media_permissions_and_limits(client, db):
    # Topic A belongs to Alice (personal event): Bob cannot upload.
    response = client.post(
        f"/api/forum/topics/{TOPIC_A_ID}/media",
        data={"file": _png()},
        headers=auth(TOKEN_B),
        content_type="multipart/form-data",
    )
    assert response.status_code == 403

    response = client.post(
        f"/api/forum/topics/{MISSING_ID}/media",
        data={"file": _png()},
        headers=auth(TOKEN_A),
        content_type="multipart/form-data",
    )
    assert response.status_code == 404
    assert response.get_json()["error"]["code"] == "topic_not_found"

    response = client.post(
        f"/api/forum/topics/{TOPIC_A_ID}/media",
        data={"file": _png()},
        content_type="multipart/form-data",
    )
    assert response.status_code == 401

    # Co-host manager can upload.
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
            "topic_id": TOPIC_B_ID,
            "society_id": SOCIETY_B_ID,
            "added_by": USER_B_ID,
            "created_at": "2026-01-11T10:00:00+00:00",
        }
    )
    response = client.post(
        f"/api/forum/topics/{TOPIC_B_ID}/media",
        data={"file": _png()},
        headers=auth(TOKEN_UNVERIFIED),
        content_type="multipart/form-data",
    )
    assert response.status_code == 201

    # Limit of six media items per topic.
    for index in range(5):
        db.event_media.append(
            {
                "id": f"60000000-0000-0000-0000-00000000000{index}",
                "topic_id": TOPIC_B_ID,
                "storage_path": f"topics/{TOPIC_B_ID}/seed-{index}.png",
                "is_cover": False,
                "position": index + 1,
                "created_by": USER_B_ID,
                "created_at": "2026-01-11T10:00:00+00:00",
            }
        )
    assert len(db.event_media) == 6
    uploads_before = len(db.storage_uploads)
    response = client.post(
        f"/api/forum/topics/{TOPIC_B_ID}/media",
        data={"file": _png()},
        headers=auth(TOKEN_B),
        content_type="multipart/form-data",
    )
    assert response.status_code == 409
    assert response.get_json()["error"]["code"] == "media_limit"
    assert len(db.storage_uploads) == uploads_before


def test_set_cover_switches_previous_cover(client, db):
    first = client.post(
        f"/api/forum/topics/{TOPIC_B_ID}/media",
        data={"file": _png(), "is_cover": "true"},
        headers=auth(TOKEN_B),
        content_type="multipart/form-data",
    ).get_json()["media"]
    second = client.post(
        f"/api/forum/topics/{TOPIC_B_ID}/media",
        data={"file": _jpg()},
        headers=auth(TOKEN_B),
        content_type="multipart/form-data",
    ).get_json()["media"]

    response = client.patch(
        f"/api/forum/topics/{TOPIC_B_ID}/media/{second['id']}",
        json={"is_cover": True},
        headers=auth(TOKEN_B),
    )
    assert response.status_code == 200
    updated = response.get_json()["media"]
    assert updated["id"] == second["id"]
    assert updated["is_cover"] is True
    assert updated["url"] == second["url"]

    topic = client.get(
        f"/api/forum/topics/{TOPIC_B_ID}", headers=auth(TOKEN_A)
    ).get_json()["topic"]
    flags = {item["id"]: item["is_cover"] for item in topic["media"]}
    assert flags == {first["id"]: False, second["id"]: True}
    assert topic["cover_image_url"] == second["url"]

    # Clearing cover on the current cover leaves no cover.
    response = client.patch(
        f"/api/forum/topics/{TOPIC_B_ID}/media/{second['id']}",
        json={"is_cover": False},
        headers=auth(TOKEN_B),
    )
    assert response.status_code == 200
    assert response.get_json()["media"]["is_cover"] is False
    topic = client.get(
        f"/api/forum/topics/{TOPIC_B_ID}", headers=auth(TOKEN_A)
    ).get_json()["topic"]
    assert topic["cover_image_url"] is None

    # Validation and permission errors.
    response = client.patch(
        f"/api/forum/topics/{TOPIC_B_ID}/media/{second['id']}",
        json={"is_cover": "yes"},
        headers=auth(TOKEN_B),
    )
    assert response.status_code == 422

    response = client.patch(
        f"/api/forum/topics/{TOPIC_B_ID}/media/{second['id']}",
        json={"is_cover": True},
        headers=auth(TOKEN_UNVERIFIED),
    )
    assert response.status_code == 403

    response = client.patch(
        f"/api/forum/topics/{TOPIC_B_ID}/media/{MISSING_ID}",
        json={"is_cover": True},
        headers=auth(TOKEN_B),
    )
    assert response.status_code == 404

    # Media must belong to the topic in the URL.
    response = client.patch(
        f"/api/forum/topics/{TOPIC_A_ID}/media/{second['id']}",
        json={"is_cover": True},
        headers=auth(TOKEN_A),
    )
    assert response.status_code == 404


def test_delete_media_removes_row_and_storage_object(client, db):
    media = client.post(
        f"/api/forum/topics/{TOPIC_B_ID}/media",
        data={"file": _png(), "is_cover": "true"},
        headers=auth(TOKEN_B),
        content_type="multipart/form-data",
    ).get_json()["media"]
    path = db.storage_uploads[0]["path"]

    response = client.delete(
        f"/api/forum/topics/{TOPIC_B_ID}/media/{media['id']}",
        headers=auth(TOKEN_UNVERIFIED),
    )
    assert response.status_code == 403

    response = client.delete(
        f"/api/forum/topics/{TOPIC_B_ID}/media/{media['id']}",
        headers=auth(TOKEN_B),
    )
    assert response.status_code == 204
    assert db.event_media == []
    assert db.storage_removed == [{"bucket": "event-media", "path": path}]

    response = client.delete(
        f"/api/forum/topics/{TOPIC_B_ID}/media/{media['id']}",
        headers=auth(TOKEN_B),
    )
    assert response.status_code == 404

    response = client.delete(
        f"/api/forum/topics/{MISSING_ID}/media/{media['id']}",
        headers=auth(TOKEN_B),
    )
    assert response.status_code == 404


def test_media_urls_null_when_signing_unavailable(client, db):
    db.simulate_signed_url_failure = True
    response = client.post(
        f"/api/forum/topics/{TOPIC_B_ID}/media",
        data={"file": _png(), "is_cover": "true"},
        headers=auth(TOKEN_B),
        content_type="multipart/form-data",
    )
    assert response.status_code == 201
    media = response.get_json()["media"]
    assert media["url"] is None
    assert media["is_cover"] is True

    topic = client.get(
        f"/api/forum/topics/{TOPIC_B_ID}", headers=auth(TOKEN_A)
    ).get_json()["topic"]
    assert topic["media"][0]["url"] is None
    assert topic["cover_image_url"] is None


def test_storage_upload_failure_leaves_no_media_row(client, db):
    db.simulate_storage_failure = True
    response = client.post(
        f"/api/forum/topics/{TOPIC_B_ID}/media",
        data={"file": _png()},
        headers=auth(TOKEN_B),
        content_type="multipart/form-data",
    )
    assert response.status_code == 500
    assert db.event_media == []

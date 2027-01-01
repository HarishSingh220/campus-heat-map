"""Wave 2 engagement endpoints: saves, media, check-in, feedback and co-hosts."""

import uuid

from flask import Blueprint, g, jsonify, request

from ..auth import require_user
from ..errors import ApiError
from ..extensions import WRITE_RATE_LIMIT, limiter
from ..schemas import (
    CheckinInput,
    CoHostUpdate,
    EventSaveUpdate,
    FeedbackInput,
    MediaCoverUpdate,
    parse_body,
)
from ..serializers import serialize_event_media
from ..storage import (
    ALLOWED_MEDIA_TYPES,
    MAX_MEDIA_BYTES,
    MAX_MEDIA_PER_TOPIC,
    MEDIA_BUCKET,
    get_storage,
)
from ..supabase import get_client
from ..topics import (
    MANAGER_ROLES,
    fetch_cohosts,
    fetch_manager_roles,
)

bp = Blueprint("engagement", __name__)


def _first_row(data):
    if isinstance(data, list):
        return data[0] if data and isinstance(data[0], dict) else None
    if isinstance(data, dict):
        return data
    return None


def _rows(data):
    if isinstance(data, list):
        return [row for row in data if isinstance(row, dict)]
    if isinstance(data, dict):
        return [data]
    return []


def _iso(value):
    if value is None:
        return None
    if hasattr(value, "isoformat"):
        return value.isoformat()
    return value


def _topic_or_none(client, topic_id):
    return _first_row(
        client.get(
            "/forum_topics",
            params={"id": f"eq.{topic_id}", "select": "*"},
        )
    )


def _is_primary_manager(client, user_id, topic):
    society_id = topic.get("society_id")
    if society_id is None:
        return False
    roles = fetch_manager_roles(client, user_id)
    return roles.get(str(society_id).lower()) in MANAGER_ROLES


def _can_manage_event(client, user_id, topic):
    if str(topic.get("author_id", "")).lower() == str(user_id).lower():
        return True
    if _is_primary_manager(client, user_id, topic):
        return True
    topic_id = topic.get("id")
    cohosts = fetch_cohosts(client, [topic_id]).get(str(topic_id).lower(), [])
    if not cohosts:
        return False
    roles = fetch_manager_roles(client, user_id)
    return any(
        roles.get(str(ref.get("id")).lower()) in MANAGER_ROLES
        for ref in cohosts
        if ref.get("id")
    )


def _find_society_by_slug(client, slug):
    return _first_row(
        client.get(
            "/societies",
            params={"slug": f"eq.{slug}", "select": "*"},
        )
    )


def _sign_one(client, row):
    storage = get_storage()
    signed = storage.sign_urls(MEDIA_BUCKET, [row.get("storage_path")])
    url = signed.get(row.get("storage_path"))
    return serialize_event_media(row, url)


# ---------------------------------------------------------------------------
# Feature 5: save an event
# ---------------------------------------------------------------------------


@bp.put("/api/forum/topics/<uuid:id>/save")
@limiter.limit(WRITE_RATE_LIMIT)
@require_user
def set_save(id):
    body = parse_body(EventSaveUpdate)
    client = get_client()
    result = client.post(
        "/rpc/set_event_save",
        {"p_topic_id": str(id), "p_saved": body.saved},
    )
    row = _first_row(result)
    if row is None:
        raise ApiError("internal_error", "An unexpected error occurred.", 500)
    return jsonify(
        {
            "saved": bool(row.get("saved", body.saved)),
            "save_count": int(row.get("save_count") or 0),
        }
    )


# ---------------------------------------------------------------------------
# Feature 6: event media
# ---------------------------------------------------------------------------


@bp.post("/api/forum/topics/<uuid:id>/media")
@limiter.limit(WRITE_RATE_LIMIT)
@require_user
def upload_media(id):
    client = get_client()
    topic = _topic_or_none(client, id)
    if topic is None:
        raise ApiError("topic_not_found", "Topic not found.", 404)
    if not _can_manage_event(client, g.user_id, topic):
        raise ApiError(
            "forbidden",
            "You do not have permission to perform this action.",
            403,
        )

    upload = request.files.get("file")
    if upload is None or not (upload.filename or "").strip():
        raise ApiError("validation_error", "file: A file is required.", 422)
    content_type = (upload.mimetype or "").lower()
    if content_type == "image/jpg":
        content_type = "image/jpeg"
    if content_type not in ALLOWED_MEDIA_TYPES:
        raise ApiError(
            "validation_error",
            "file: File must be a JPEG, PNG or WebP image.",
            422,
        )
    data = upload.read()
    if not data:
        raise ApiError("validation_error", "file: File is empty.", 422)
    if len(data) > MAX_MEDIA_BYTES:
        raise ApiError(
            "validation_error",
            "file: File must be 5 MB or smaller.",
            422,
        )

    existing = _rows(
        client.get(
            "/event_media",
            params={
                "topic_id": f"eq.{id}",
                "select": "id,position,is_cover",
                "order": "position.asc,created_at.asc",
            },
        )
    )
    if len(existing) >= MAX_MEDIA_PER_TOPIC:
        raise ApiError(
            "media_limit",
            f"An event can have at most {MAX_MEDIA_PER_TOPIC} media items.",
            409,
        )
    raw_cover = str(request.form.get("is_cover", "")).strip().lower()
    is_cover = raw_cover in ("true", "1", "yes", "on")
    position = max([int(row.get("position") or 0) for row in existing], default=-1) + 1
    position = max(0, min(position, 9))

    ext = ALLOWED_MEDIA_TYPES[content_type]
    storage_path = f"topics/{id}/{uuid.uuid4()}.{ext}"
    storage = get_storage()
    storage.upload(MEDIA_BUCKET, storage_path, data, content_type)
    try:
        if is_cover:
            client.patch(
                "/event_media",
                {"is_cover": False},
                params={"topic_id": f"eq.{id}", "is_cover": "eq.true"},
            )
        inserted = client.post(
            "/event_media",
            {
                "topic_id": str(id),
                "storage_path": storage_path,
                "is_cover": is_cover,
                "position": position,
                "created_by": g.user_id,
            },
            headers={"Prefer": "return=representation"},
        )
    except ApiError:
        storage.remove(MEDIA_BUCKET, [storage_path])
        raise
    row = _first_row(inserted)
    if row is None or row.get("id") is None:
        storage.remove(MEDIA_BUCKET, [storage_path])
        raise ApiError("internal_error", "An unexpected error occurred.", 500)
    return jsonify({"media": _sign_one(client, row)}), 201


@bp.patch("/api/forum/topics/<uuid:id>/media/<uuid:media_id>")
@limiter.limit(WRITE_RATE_LIMIT)
@require_user
def update_media(id, media_id):
    body = parse_body(MediaCoverUpdate)
    client = get_client()
    topic = _topic_or_none(client, id)
    if topic is None:
        raise ApiError("topic_not_found", "Topic not found.", 404)
    media = _first_row(
        client.get(
            "/event_media",
            params={"id": f"eq.{media_id}", "topic_id": f"eq.{id}", "select": "*"},
        )
    )
    if media is None:
        raise ApiError("not_found", "Media not found.", 404)
    if not _can_manage_event(client, g.user_id, topic):
        raise ApiError(
            "forbidden",
            "You do not have permission to perform this action.",
            403,
        )

    if body.is_cover:
        client.patch(
            "/event_media",
            {"is_cover": False},
            params={
                "topic_id": f"eq.{id}",
                "is_cover": "eq.true",
                "id": f"neq.{media_id}",
            },
        )
    updated = client.patch(
        "/event_media",
        {"is_cover": body.is_cover},
        params={"id": f"eq.{media_id}", "topic_id": f"eq.{id}"},
        headers={"Prefer": "return=representation"},
    )
    row = _first_row(updated) or dict(media)
    if isinstance(updated, list) and len(updated) == 0:
        raise ApiError("not_found", "Media not found.", 404)
    row = dict(row)
    row["is_cover"] = body.is_cover
    return jsonify({"media": _sign_one(client, row)})


@bp.delete("/api/forum/topics/<uuid:id>/media/<uuid:media_id>")
@limiter.limit(WRITE_RATE_LIMIT)
@require_user
def delete_media(id, media_id):
    client = get_client()
    topic = _topic_or_none(client, id)
    if topic is None:
        raise ApiError("topic_not_found", "Topic not found.", 404)
    media = _first_row(
        client.get(
            "/event_media",
            params={"id": f"eq.{media_id}", "topic_id": f"eq.{id}", "select": "*"},
        )
    )
    if media is None:
        raise ApiError("not_found", "Media not found.", 404)
    if not _can_manage_event(client, g.user_id, topic):
        raise ApiError(
            "forbidden",
            "You do not have permission to perform this action.",
            403,
        )
    deleted = client.delete(
        "/event_media",
        params={"id": f"eq.{media_id}", "topic_id": f"eq.{id}"},
        headers={"Prefer": "return=representation"},
    )
    if isinstance(deleted, list) and len(deleted) == 0:
        raise ApiError("not_found", "Media not found.", 404)
    try:
        get_storage().remove(MEDIA_BUCKET, [media.get("storage_path")])
    except ApiError:
        pass
    return "", 204


# ---------------------------------------------------------------------------
# Feature 7: check-in code, check-in and feedback
# ---------------------------------------------------------------------------


def _checkin_code_response(client, id, rotate):
    response = client.post(
        "/rpc/get_event_checkin_code",
        {"p_topic_id": str(id), "p_rotate": rotate},
    )
    code = response if isinstance(response, str) else None
    if isinstance(response, dict):
        code = response.get("get_event_checkin_code", response.get("code"))
    return jsonify({"checkin_code": {"code": code}})


@bp.get("/api/forum/topics/<uuid:id>/checkin-code")
@require_user
def get_checkin_code(id):
    return _checkin_code_response(get_client(), id, False)


@bp.post("/api/forum/topics/<uuid:id>/checkin-code")
@limiter.limit(WRITE_RATE_LIMIT)
@require_user
def rotate_checkin_code(id):
    return _checkin_code_response(get_client(), id, True)


@bp.post("/api/forum/topics/<uuid:id>/checkin")
@limiter.limit(WRITE_RATE_LIMIT)
@require_user
def checkin(id):
    body = parse_body(CheckinInput)
    client = get_client()
    result = client.post(
        "/rpc/check_in_event",
        {"p_topic_id": str(id), "p_code": body.code},
    )
    row = _first_row(result)
    if row is None:
        raise ApiError("internal_error", "An unexpected error occurred.", 500)
    return jsonify(
        {
            "checkin": {
                "checked_in_at": _iso(row.get("checked_in_at")),
                "already_checked_in": bool(row.get("already_checked_in", False)),
            }
        }
    )


@bp.put("/api/forum/topics/<uuid:id>/feedback")
@limiter.limit(WRITE_RATE_LIMIT)
@require_user
def set_feedback(id):
    body = parse_body(FeedbackInput)
    client = get_client()
    result = client.post(
        "/rpc/set_event_feedback",
        {
            "p_topic_id": str(id),
            "p_rating": body.rating,
            "p_comment": body.comment,
        },
    )
    row = _first_row(result)
    if row is None:
        raise ApiError("internal_error", "An unexpected error occurred.", 500)
    average = row.get("rating_average")
    if average is not None:
        try:
            average = round(float(average), 2)
        except (TypeError, ValueError):
            average = None
    return jsonify(
        {
            "feedback": {
                "rating": int(row.get("rating") or body.rating),
                "comment": row.get("comment"),
                "updated_at": _iso(row.get("updated_at")),
            },
            "feedback_summary": {
                "average_rating": average,
                "rating_count": int(row.get("rating_count") or 0),
            },
        }
    )


@bp.get("/api/forum/topics/<uuid:id>/feedback")
@require_user
def list_feedback(id):
    client = get_client()
    result = client.post(
        "/rpc/event_feedback_list",
        {"p_topic_id": str(id)},
    )
    items = []
    for row in _rows(result):
        user_id = row.get("user_id")
        items.append(
            {
                "user": {
                    "id": str(user_id) if user_id is not None else None,
                    "display_name": row.get("display_name"),
                    "avatar_url": row.get("avatar_url"),
                    "is_verified": bool(row.get("is_verified", False)),
                },
                "rating": int(row.get("rating") or 0),
                "comment": row.get("comment"),
                "created_at": _iso(row.get("created_at")),
                "updated_at": _iso(row.get("updated_at")),
            }
        )
    return jsonify({"items": items, "total": len(items)})


# ---------------------------------------------------------------------------
# Feature 9: co-hosts
# ---------------------------------------------------------------------------


@bp.post("/api/forum/topics/<uuid:id>/cohosts")
@limiter.limit(WRITE_RATE_LIMIT)
@require_user
def add_cohost(id):
    body = parse_body(CoHostUpdate)
    client = get_client()
    topic = _topic_or_none(client, id)
    if topic is None:
        raise ApiError("topic_not_found", "Topic not found.", 404)
    if topic.get("society_id") is None:
        is_author = str(topic.get("author_id", "")).lower() == str(g.user_id).lower()
        if not is_author:
            raise ApiError(
                "forbidden",
                "Only primary host owners and editors can manage co-hosts.",
                403,
            )
        raise ApiError(
            "cohost_invalid",
            "Only society events can have co-hosts.",
            409,
        )
    if not _is_primary_manager(client, g.user_id, topic):
        raise ApiError(
            "forbidden",
            "Only primary host owners and editors can manage co-hosts.",
            403,
        )
    society = _find_society_by_slug(client, body.society_slug)
    if society is None:
        raise ApiError("society_not_found", "Society not found.", 404)

    primary_id = str(topic.get("society_id")).lower()
    target_id = str(society.get("id")).lower()
    if target_id == primary_id:
        raise ApiError(
            "cohost_invalid",
            "A society cannot co-host its own event.",
            409,
        )
    existing = _rows(
        client.get(
            "/event_cohosts",
            params={"topic_id": f"eq.{id}", "select": "society_id"},
        )
    )
    existing_ids = {str(row.get("society_id")).lower() for row in existing}
    if target_id in existing_ids:
        raise ApiError("cohost_invalid", "This society is already a co-host.", 409)
    if len(existing_ids) >= 5:
        raise ApiError(
            "cohost_invalid",
            "An event can have at most 5 co-hosts.",
            409,
        )

    try:
        client.post(
            "/event_cohosts",
            {
                "topic_id": str(id),
                "society_id": str(society.get("id")),
                "added_by": g.user_id,
            },
            headers={"Prefer": "return=representation"},
        )
    except ApiError as exc:
        if exc.code == "cohost_invalid" or "cohost_invalid" in (exc.message or ""):
            raise ApiError(
                "cohost_invalid",
                "This society cannot be added as a co-host.",
                409,
            ) from exc
        raise
    cohosts = fetch_cohosts(client, [id]).get(str(id).lower(), [])
    return jsonify({"cohosts": cohosts}), 201


@bp.delete("/api/forum/topics/<uuid:id>/cohosts/<slug>")
@limiter.limit(WRITE_RATE_LIMIT)
@require_user
def remove_cohost(id, slug):
    client = get_client()
    topic = _topic_or_none(client, id)
    if topic is None:
        raise ApiError("topic_not_found", "Topic not found.", 404)
    if not _is_primary_manager(client, g.user_id, topic):
        raise ApiError(
            "forbidden",
            "Only primary host owners and editors can manage co-hosts.",
            403,
        )
    society = _find_society_by_slug(client, slug)
    if society is None:
        raise ApiError("society_not_found", "Society not found.", 404)
    deleted = client.delete(
        "/event_cohosts",
        params={
            "topic_id": f"eq.{id}",
            "society_id": f"eq.{society.get('id')}",
        },
        headers={"Prefer": "return=representation"},
    )
    if isinstance(deleted, list) and len(deleted) == 0:
        raise ApiError("not_found", "Co-host not found.", 404)
    cohosts = fetch_cohosts(client, [id]).get(str(id).lower(), [])
    return jsonify({"cohosts": cohosts})

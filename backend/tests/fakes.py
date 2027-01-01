"""In-memory PostgREST stand-in used by the API tests (no network)."""

import copy
import uuid
from datetime import datetime, timedelta, timezone
from urllib.parse import urlparse

import jwt

from app.errors import ApiError

USER_A_ID = "11111111-1111-1111-1111-111111111111"
USER_B_ID = "22222222-2222-2222-2222-222222222222"
USER_UNVERIFIED_ID = "33333333-3333-3333-3333-333333333333"
USER_NO_PROFILE_ID = "44444444-4444-4444-4444-444444444444"
USER_OAUTH_GOOGLE_ID = "55555555-5555-5555-5555-555555555555"
USER_OAUTH_GITHUB_ID = "66666666-6666-6666-6666-666666666666"
USER_OAUTH_NO_EMAIL_ID = "77777777-7777-7777-7777-777777777777"
USER_OAUTH_UNVERIFIED_ID = "88888888-8888-8888-8888-888888888888"
USER_OAUTH_GOOGLE_NON_NSUT_ID = "99999999-9999-9999-9999-999999999999"

TOKEN_A = "test-token-alice"
TOKEN_B = "test-token-bob"
TOKEN_UNVERIFIED = "test-token-cara"
TOKEN_NO_PROFILE = "test-token-dan"
TOKEN_OAUTH_GOOGLE = "test-token-oauth-google"
TOKEN_OAUTH_GITHUB = "test-token-oauth-github"
TOKEN_OAUTH_GITHUB_NO_EMAIL = "test-token-oauth-github-no-email"
TOKEN_OAUTH_UNVERIFIED_GOOGLE = "test-token-oauth-unverified-google"
TOKEN_OAUTH_UNVERIFIED_GITHUB = "test-token-oauth-unverified-github"
TOKEN_OAUTH_GOOGLE_NON_NSUT = "test-token-oauth-google-non-nsut"
TOKEN_EMAIL_PASSWORD = "test-token-email-password"

ADMIN_TEST_EMAIL = "alice@campus.edu"
ADMIN_TEST_PASSWORD = "test-admin-password-123"
ADMIN_SESSION_SECRET = "test-admin-session-secret-0123456789abcdef"
ADMIN_SECRET_KEY = "sb_secret_test"

PROFILE_A = "aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa"

TOPIC_A_ID = "10000000-0000-0000-0000-000000000001"
TOPIC_B_ID = "10000000-0000-0000-0000-000000000002"
TOPIC_C_ID = "10000000-0000-0000-0000-000000000003"

COMMENT_A_ID = "20000000-0000-0000-0000-000000000001"
COMMENT_B_ID = "20000000-0000-0000-0000-000000000002"


def auth(token: str) -> dict:
    return {"Authorization": f"Bearer {token}"}


def _claims(sub, email, **overrides):
    claims = {
        "sub": sub,
        "email": email,
        "aud": "authenticated",
        "iss": "https://test-project.supabase.co/auth/v1",
        "exp": 4102444800,
        "role": "authenticated",
        "is_anonymous": False,
        "app_metadata": {"provider": "github", "providers": ["github"]},
    }
    claims.update(overrides)
    return claims


def _oauth_claims(sub, email, provider, *, user_metadata=None, **overrides):
    claims = _claims(
        sub,
        email,
        app_metadata={"provider": provider, "providers": [provider]},
        user_metadata=user_metadata or {},
        **overrides,
    )
    # OAuth tokens are ordinary user tokens; they do not need is_anonymous.
    claims.pop("is_anonymous", None)
    return claims


def fake_verify_token(token):
    github_no_email_claims = _oauth_claims(
        USER_OAUTH_NO_EMAIL_ID,
        None,
        "github",
        user_metadata={
            "full_name": "Noah Private",
            "user_name": "nprivate",
        },
    )
    # GitHub private email: the access token has no email claim at all.
    github_no_email_claims.pop("email", None)

    claims = {
        TOKEN_A: _claims(USER_A_ID, "alice@campus.edu"),
        TOKEN_B: _claims(USER_B_ID, "bob@campus.edu"),
        TOKEN_UNVERIFIED: _claims(USER_UNVERIFIED_ID, "cara@campus.edu"),
        TOKEN_NO_PROFILE: _claims(USER_NO_PROFILE_ID, "dan@campus.edu"),
        TOKEN_OAUTH_GOOGLE: _oauth_claims(
            USER_OAUTH_GOOGLE_ID,
            "grace@nsut.ac.in",
            "google",
            user_metadata={
                "email": "grace@nsut.ac.in",
                "email_verified": True,
                "full_name": "Grace Hopper",
                "avatar_url": "https://example.com/grace.png",
            },
        ),
        TOKEN_OAUTH_GITHUB: _oauth_claims(
            USER_OAUTH_GITHUB_ID,
            "gabe@users.noreply.github.com",
            "github",
            user_metadata={
                "email": "gabe@users.noreply.github.com",
                "full_name": "Gabe Newell",
                "user_name": "gaben",
            },
        ),
        TOKEN_OAUTH_GITHUB_NO_EMAIL: github_no_email_claims,
        TOKEN_OAUTH_UNVERIFIED_GOOGLE: _oauth_claims(
            USER_OAUTH_UNVERIFIED_ID,
            "una@nsut.ac.in",
            "google",
            email_verified=True,
            user_metadata={
                "email_verified": True,
                "is_verified": True,
                "full_name": "Una Unverified",
            },
        ),
        TOKEN_OAUTH_GOOGLE_NON_NSUT: _oauth_claims(
            USER_OAUTH_GOOGLE_NON_NSUT_ID,
            "outsider@gmail.com",
            "google",
            email_verified=True,
            user_metadata={
                "email": "outsider@gmail.com",
                "email_verified": True,
                "full_name": "Outsider",
            },
        ),
        TOKEN_EMAIL_PASSWORD: _oauth_claims(
            USER_A_ID,
            "alice@campus.edu",
            "email",
            user_metadata={"full_name": "Alice"},
        ),
        TOKEN_OAUTH_UNVERIFIED_GITHUB: _oauth_claims(
            USER_OAUTH_UNVERIFIED_ID,
            "una@users.noreply.github.com",
            "github",
            email_verified=True,
            user_metadata={
                "email_verified": True,
                "is_verified": True,
                "full_name": "Una Unverified",
            },
        ),
    }
    if token not in claims:
        raise jwt.InvalidTokenError("invalid token")
    return dict(claims[token])


class FakeDB:
    def __init__(self):
        self.profiles = []
        self.topics = []
        self.comments = []
        self.reactions = []
        self.location_requests = []
        self.location_shared_locations = []
        self.admin_audit_log = []
        self._tick = 0
        self._base_time = datetime(2026, 3, 1, 12, 0, tzinfo=timezone.utc)
        self.simulate_reaction_409 = False
        self.rpc_calls = []
        self.profile_gets = []
        self.profile_patch_payloads = []
        self.admin_rpc_calls = []
        self.user_emails = {
            USER_A_ID: "alice@campus.edu",
            USER_B_ID: "bob@campus.edu",
            USER_UNVERIFIED_ID: "cara@campus.edu",
            USER_NO_PROFILE_ID: "dan@campus.edu",
            USER_OAUTH_GOOGLE_ID: "grace@nsut.ac.in",
            USER_OAUTH_GITHUB_ID: "gabe@users.noreply.github.com",
            USER_OAUTH_NO_EMAIL_ID: None,
            USER_OAUTH_UNVERIFIED_ID: "una@nsut.ac.in",
            USER_OAUTH_GOOGLE_NON_NSUT_ID: "outsider@gmail.com",
        }
        self.seed_basic()

    def next_timestamp(self) -> str:
        self._tick += 1
        return (self._base_time + timedelta(seconds=self._tick)).isoformat()

    def new_id(self) -> str:
        return str(uuid.uuid4())

    def seed_basic(self) -> None:
        self.profiles.extend(
            [
                {
                    "id": USER_A_ID,
                    "display_name": "Alice",
                    "avatar_url": "https://example.com/alice.png",
                    "bio": "CS student",
                    "is_verified": True,
                    "reputation": 12,
                    "created_at": "2026-01-01T09:00:00+00:00",
                    "updated_at": "2026-01-01T09:00:00+00:00",
                },
                {
                    "id": USER_B_ID,
                    "display_name": "Bob",
                    "avatar_url": None,
                    "bio": "Robotics club",
                    "is_verified": True,
                    "reputation": 5,
                    "created_at": "2026-01-01T09:05:00+00:00",
                    "updated_at": "2026-01-01T09:05:00+00:00",
                },
                {
                    "id": USER_UNVERIFIED_ID,
                    "display_name": "Cara",
                    "avatar_url": None,
                    "bio": "New member",
                    "is_verified": False,
                    "reputation": 0,
                    "created_at": "2026-01-01T09:10:00+00:00",
                    "updated_at": "2026-01-01T09:10:00+00:00",
                },
                {
                    "id": USER_OAUTH_GOOGLE_ID,
                    "display_name": "Grace",
                    "avatar_url": "https://example.com/grace.png",
                    "bio": "Google user",
                    "is_verified": True,
                    "reputation": 0,
                    "created_at": "2026-01-02T09:00:00+00:00",
                    "updated_at": "2026-01-02T09:00:00+00:00",
                },
                {
                    "id": USER_OAUTH_GITHUB_ID,
                    "display_name": "Gabe",
                    "avatar_url": None,
                    "bio": "GitHub user",
                    "is_verified": True,
                    "reputation": 0,
                    "created_at": "2026-01-02T09:05:00+00:00",
                    "updated_at": "2026-01-02T09:05:00+00:00",
                },
                {
                    "id": USER_OAUTH_NO_EMAIL_ID,
                    "display_name": "Noah",
                    "avatar_url": None,
                    "bio": "GitHub private email",
                    "is_verified": True,
                    "reputation": 0,
                    "created_at": "2026-01-02T09:10:00+00:00",
                    "updated_at": "2026-01-02T09:10:00+00:00",
                },
                {
                    "id": USER_OAUTH_UNVERIFIED_ID,
                    "display_name": "Una",
                    "avatar_url": None,
                    "bio": "New OAuth member",
                    "is_verified": False,
                    "reputation": 0,
                    "created_at": "2026-01-02T09:15:00+00:00",
                    "updated_at": "2026-01-02T09:15:00+00:00",
                },
            ]
        )
        self.topics.extend(
            [
                {
                    "id": TOPIC_A_ID,
                    "author_id": USER_A_ID,
                    "event_name": "Welcome Mixer",
                    "description": "Meet all the societies.",
                    "host": "Student Union",
                    "society": "Events Club",
                    "location_name": "Main Quad",
                    "location_lat": 12.9716,
                    "location_lng": 77.5946,
                    "location_place_id": "place-quad",
                    "created_at": "2026-01-01T10:00:00+00:00",
                    "updated_at": "2026-01-01T10:00:00+00:00",
                },
                {
                    "id": TOPIC_B_ID,
                    "author_id": USER_B_ID,
                    "event_name": "Robotics Demo",
                    "description": "Show and tell with robots.",
                    "host": "Bob",
                    "society": "Robotics Club",
                    "location_name": "Engineering Hall",
                    "location_lat": 12.972,
                    "location_lng": 77.595,
                    "location_place_id": None,
                    "created_at": "2026-01-05T10:00:00+00:00",
                    "updated_at": "2026-01-05T10:00:00+00:00",
                },
                {
                    "id": TOPIC_C_ID,
                    "author_id": USER_A_ID,
                    "event_name": "Old Fair",
                    "description": "An older event.",
                    "host": "Alice",
                    "society": "Arts Club",
                    "location_name": "North Lawn",
                    "location_lat": 12.97,
                    "location_lng": 77.59,
                    "location_place_id": None,
                    "created_at": "2025-12-31T10:00:00+00:00",
                    "updated_at": "2025-12-31T10:00:00+00:00",
                },
            ]
        )
        self.comments.extend(
            [
                {
                    "id": COMMENT_A_ID,
                    "topic_id": TOPIC_A_ID,
                    "author_id": USER_A_ID,
                    "body": "First comment",
                    "created_at": "2026-01-01T11:00:00+00:00",
                },
                {
                    "id": COMMENT_B_ID,
                    "topic_id": TOPIC_A_ID,
                    "author_id": USER_B_ID,
                    "body": "Second comment",
                    "created_at": "2026-01-01T12:00:00+00:00",
                },
            ]
        )
        self.reactions.extend(
            [
                {
                    "topic_id": TOPIC_A_ID,
                    "user_id": USER_A_ID,
                    "emoji": "👍",
                    "created_at": "2026-01-02T10:00:00+00:00",
                },
                {
                    "topic_id": TOPIC_A_ID,
                    "user_id": USER_A_ID,
                    "emoji": "❤️",
                    "created_at": "2026-01-03T10:00:00+00:00",
                },
                {
                    "topic_id": TOPIC_A_ID,
                    "user_id": USER_B_ID,
                    "emoji": "👍",
                    "created_at": "2026-01-04T10:00:00+00:00",
                },
                {
                    "topic_id": TOPIC_B_ID,
                    "user_id": USER_A_ID,
                    "emoji": "🎉",
                    "created_at": "2026-01-06T10:00:00+00:00",
                },
            ]
        )

    def find_profile(self, profile_id):
        for row in self.profiles:
            if str(row.get("id")) == str(profile_id):
                return row
        return None

    def email_for(self, profile_id):
        if profile_id is None:
            return None
        return self.user_emails.get(str(profile_id).lower())


_STORE_ATTRS = {
    "profiles": "profiles",
    "forum_topics": "topics",
    "forum_comments": "comments",
    "forum_reactions": "reactions",
    "location_requests": "location_requests",
    "location_shared_locations": "location_shared_locations",
}


def _table(path: str) -> str:
    return path.lstrip("/").split("?", 1)[0]


def _store(db, table):
    return getattr(db, _STORE_ATTRS[table])


def _header(headers, name):
    if not headers:
        return None
    target = name.lower()
    for key, value in headers.items():
        if str(key).lower() == target:
            return value
    return None


def _match_filter(row, column, expression) -> bool:
    if expression is None:
        return True
    expression = str(expression)
    if expression.startswith("eq."):
        expected = expression[3:]
        value = row.get(column)
        if column in ("id", "author_id", "user_id", "topic_id"):
            return str(value).lower() == expected.lower()
        if isinstance(value, bool):
            return str(value).lower() == expected.lower()
        return str(value) == expected
    if expression.startswith("in.(") and expression.endswith(")"):
        inner = expression[4:-1]
        values = [part.strip().strip('"') for part in inner.split(",") if part.strip()]
        if column in ("id", "author_id", "user_id", "topic_id"):
            return str(row.get(column)).lower() in {value.lower() for value in values}
        return str(row.get(column)) in values
    return str(row.get(column)) == expression


def _filter_rows(rows, params):
    result = []
    for row in rows:
        matched = True
        for key, value in (params or {}).items():
            if key in ("select", "order", "limit", "offset"):
                continue
            if not _match_filter(row, key, value):
                matched = False
                break
        if matched:
            result.append(row)
    return result


def _sort_rows(rows, order):
    if not order:
        return list(rows)
    clauses = [clause.strip() for clause in str(order).split(",") if clause.strip()]
    sorted_rows = list(rows)
    for clause in reversed(clauses):
        parts = clause.split(".")
        column = parts[0]
        descending = len(parts) > 1 and parts[1].lower() == "desc"

        def sort_key(row, column=column):
            value = row.get(column)
            return (value is None, "" if value is None else str(value))

        sorted_rows.sort(key=sort_key, reverse=descending)
    return sorted_rows


_ADMIN_PATCH_KEYS = {
    "display_name",
    "avatar_url",
    "bio",
    "is_verified",
    "reputation",
}


def _invalid_patch():
    return ApiError("validation_error", "Validation failed.", 422)


def _normalize_admin_patch(patch):
    if not isinstance(patch, dict) or not patch:
        raise _invalid_patch()
    if any(key not in _ADMIN_PATCH_KEYS for key in patch):
        raise _invalid_patch()

    normalized = {}
    if "display_name" in patch:
        value = patch["display_name"]
        if not isinstance(value, str):
            raise _invalid_patch()
        value = value.strip()
        if not 1 <= len(value) <= 80:
            raise _invalid_patch()
        normalized["display_name"] = value

    if "avatar_url" in patch:
        value = patch["avatar_url"]
        if value is None:
            normalized["avatar_url"] = None
        elif not isinstance(value, str):
            raise _invalid_patch()
        else:
            value = value.strip()
            if value == "":
                normalized["avatar_url"] = None
            else:
                if len(value) > 500 or any(ch.isspace() for ch in value):
                    raise _invalid_patch()
                parsed = urlparse(value)
                if parsed.scheme.lower() != "https" or not parsed.netloc:
                    raise _invalid_patch()
                normalized["avatar_url"] = value

    if "bio" in patch:
        value = patch["bio"]
        if value is None:
            normalized["bio"] = None
        elif not isinstance(value, str):
            raise _invalid_patch()
        else:
            value = value.strip()
            if len(value) > 300:
                raise _invalid_patch()
            normalized["bio"] = value or None

    if "is_verified" in patch:
        value = patch["is_verified"]
        if type(value) is not bool:
            raise _invalid_patch()
        normalized["is_verified"] = value

    if "reputation" in patch:
        value = patch["reputation"]
        if type(value) is not int:
            raise _invalid_patch()
        if not 0 <= value <= 1000000:
            raise _invalid_patch()
        normalized["reputation"] = value

    return normalized


class FakeClient:
    def __init__(self, db: FakeDB, token: str):
        self.db = db
        self.token = token

    def close(self):
        pass

    def _current_user_id(self):
        try:
            return str(fake_verify_token(self.token).get("sub", "")).lower()
        except Exception:
            return ""

    def _require_service_token(self):
        """Admin RPCs only work with the service-role/secret token, never a user token."""
        if not self.token:
            raise ApiError(
                "forbidden",
                "You do not have permission to perform this action.",
                403,
            )
        try:
            fake_verify_token(self.token)
        except Exception:
            return
        raise ApiError(
            "forbidden",
            "You do not have permission to perform this action.",
            403,
        )

    def _rpc_admin_list_users(self, payload):
        self._require_service_token()
        payload = payload or {}
        self.db.admin_rpc_calls.append(
            {
                "name": "admin_list_users",
                "token": self.token,
                "payload": copy.deepcopy(payload),
            }
        )
        search = payload.get("p_search")
        if search is not None:
            if not isinstance(search, str):
                raise ApiError("validation_error", "Validation failed.", 422)
            search = search.strip() or None
        limit = payload.get("p_limit", 20)
        offset = payload.get("p_offset", 0)
        if limit is None:
            limit = 20
        if offset is None:
            offset = 0
        if isinstance(limit, bool) or not isinstance(limit, int):
            raise ApiError("validation_error", "Validation failed.", 422)
        if isinstance(offset, bool) or not isinstance(offset, int):
            raise ApiError("validation_error", "Validation failed.", 422)
        limit = min(max(limit, 1), 50)
        offset = max(offset, 0)

        term = search.lower() if search else None
        filtered = []
        for profile in self.db.profiles:
            email = self.db.email_for(profile.get("id"))
            if term is not None:
                name = str(profile.get("display_name") or "").lower()
                mail = str(email or "").lower()
                if term not in name and term not in mail:
                    continue
            row = copy.deepcopy(profile)
            row["email"] = email
            filtered.append(row)

        # Newest created_at first, id ascending as the tie-breaker.
        filtered.sort(key=lambda row: str(row.get("id") or ""))
        filtered.sort(
            key=lambda row: str(row.get("created_at") or ""), reverse=True
        )
        total = len(filtered)
        page = filtered[offset : offset + limit]
        for row in page:
            row["total_count"] = total
        return page

    def _rpc_admin_update_profile(self, payload):
        self._require_service_token()
        payload = payload or {}
        self.db.admin_rpc_calls.append(
            {
                "name": "admin_update_profile",
                "token": self.token,
                "payload": copy.deepcopy(payload),
            }
        )
        admin_id = payload.get("p_admin_id")
        user_id = payload.get("p_user_id")
        if not isinstance(admin_id, str) or not isinstance(user_id, str):
            raise ApiError("validation_error", "Validation failed.", 422)
        try:
            uuid.UUID(admin_id)
            uuid.UUID(user_id)
        except (ValueError, AttributeError, TypeError) as exc:
            raise ApiError(
                "validation_error", "Validation failed.", 422
            ) from exc

        patch = _normalize_admin_patch(payload.get("p_patch"))
        profile = None
        for row in self.db.profiles:
            if str(row.get("id")).lower() == user_id.lower():
                profile = row
                break
        if profile is None:
            raise ApiError("not_found", "Resource not found.", 404)

        profile.update(patch)
        profile["updated_at"] = self.db.next_timestamp()
        self.db.admin_audit_log.append(
            {
                "admin_id": admin_id,
                "target_user_id": user_id,
                "action": "profile.update",
                "details": {
                    "fields": sorted(patch.keys()),
                    "patch": copy.deepcopy(patch),
                },
            }
        )
        return [
            {
                "id": str(profile.get("id")),
                "email": self.db.email_for(profile.get("id")),
                "display_name": profile.get("display_name"),
                "avatar_url": profile.get("avatar_url"),
                "bio": profile.get("bio"),
                "is_verified": bool(profile.get("is_verified", False)),
                "reputation": int(profile.get("reputation") or 0),
                "created_at": profile.get("created_at"),
                "updated_at": profile.get("updated_at"),
            }
        ]

    def _rpc_reaction_summaries(self, payload):
        payload = payload or {}
        requested = payload.get("p_topic_ids") or []
        if not isinstance(requested, list):
            raise ApiError("bad_request", "Malformed request.", 400)
        ids = [str(topic_id) for topic_id in requested]
        self.db.rpc_calls.append(list(ids))
        requested_set = set(ids)
        my_id = self._current_user_id()
        aggregates = {}
        for reaction in self.db.reactions:
            topic_id = str(reaction.get("topic_id"))
            if topic_id not in requested_set:
                continue
            emoji = reaction.get("emoji")
            key = (topic_id, emoji)
            if key not in aggregates:
                aggregates[key] = {
                    "topic_id": topic_id,
                    "emoji": emoji,
                    "reaction_count": 0,
                    "reacted_by_me": False,
                }
            aggregates[key]["reaction_count"] += 1
            if str(reaction.get("user_id", "")).lower() == my_id:
                aggregates[key]["reacted_by_me"] = True
        result = list(aggregates.values())
        result.sort(key=lambda row: (row["topic_id"], row["emoji"]))
        return result

    def _embed(self, table, row, select):
        if not select:
            return row
        if table == "forum_topics":
            if "author:profiles" in select:
                profile = self.db.find_profile(row.get("author_id"))
                row["author"] = (
                    {
                        key: profile.get(key)
                        for key in ("id", "display_name", "avatar_url", "is_verified")
                    }
                    if profile
                    else None
                )
            if "comments:forum_comments" in select:
                count = sum(
                    1
                    for comment in self.db.comments
                    if str(comment["topic_id"]) == str(row.get("id"))
                )
                row["comments"] = [{"count": count}]
        elif table == "forum_comments" and "author:profiles" in select:
            profile = self.db.find_profile(row.get("author_id"))
            row["author"] = (
                {
                    key: profile.get(key)
                    for key in ("id", "display_name", "avatar_url", "is_verified")
                }
                if profile
                else None
            )
        return row

    def get(self, path, params=None, headers=None, with_headers=False):
        table = _table(path)
        store = _store(self.db, table)
        params = params or {}
        rows = _filter_rows(store, params)
        if table == "forum_reactions":
            # RLS: direct SELECT returns only the caller's own rows.
            my_id = self._current_user_id()
            rows = [
                row
                for row in rows
                if str(row.get("user_id", "")).lower() == my_id
            ]
        if table == "location_requests":
            my_id = self._current_user_id()
            rows = [
                row
                for row in rows
                if str(row.get("requester_id", "")).lower() == my_id
                or str(row.get("target_id", "")).lower() == my_id
            ]
        if table == "location_shared_locations":
            my_id = self._current_user_id()
            rows = [
                row
                for row in rows
                if str(row.get("requester_id", "")).lower() == my_id
                or str(row.get("target_id", "")).lower() == my_id
            ]
        if table == "profiles":
            self.db.profile_gets.append(copy.deepcopy(params))
        rows = _sort_rows(rows, params.get("order"))
        total = len(rows)

        range_header = _header(headers, "Range")
        start = 0
        if range_header and "-" in str(range_header):
            start_raw, end_raw = str(range_header).split("-", 1)
            start = int(start_raw)
            end = int(end_raw)
            page = rows[start : end + 1]
        else:
            page = rows

        select = params.get("select")
        result = [
            self._embed(table, copy.deepcopy(row), select) for row in page
        ]

        response_headers = {}
        prefer = _header(headers, "Prefer") or ""
        if "count=exact" in str(prefer):
            if result and range_header:
                response_headers["Content-Range"] = (
                    f"{start}-{start + len(result) - 1}/{total}"
                )
            elif result:
                response_headers["Content-Range"] = f"0-{len(result) - 1}/{total}"
            else:
                response_headers["Content-Range"] = f"*/{total}"

        if with_headers:
            return result, response_headers
        return result

    def post(self, path, payload=None, params=None, headers=None):
        if _table(path) == "rpc/admin_list_users":
            return self._rpc_admin_list_users(payload)
        if _table(path) == "rpc/admin_update_profile":
            return self._rpc_admin_update_profile(payload)
        if _table(path) == "rpc/forum_reaction_summaries":
            return self._rpc_reaction_summaries(payload)
        if _table(path) == "rpc/approve_location_request":
            payload = payload or {}
            request_id = str(payload.get("p_request_id"))
            lat = payload.get("p_lat")
            lng = payload.get("p_lng")
            my_id = self._current_user_id()
            if not isinstance(lat, (int, float)) or not isinstance(lng, (int, float)):
                raise ApiError("validation_error", "Invalid coordinates.", 422)
            if not -90 <= lat <= 90 or not -180 <= lng <= 180:
                raise ApiError("validation_error", "Invalid coordinates.", 422)
            request_row = next(
                (
                    row
                    for row in self.db.location_requests
                    if str(row.get("id")) == request_id
                    and str(row.get("target_id")).lower() == my_id
                    and row.get("status") == "pending"
                ),
                None,
            )
            if request_row is None:
                raise ApiError("not_found", "Pending location request not found.", 404)
            request_row["status"] = "approved"
            request_row["responded_at"] = self.db.next_timestamp()
            location = {
                "request_id": request_id,
                "requester_id": request_row["requester_id"],
                "target_id": request_row["target_id"],
                "lat": float(lat),
                "lng": float(lng),
                "shared_at": self.db.next_timestamp(),
            }
            existing = next(
                (
                    row
                    for row in self.db.location_shared_locations
                    if str(row.get("request_id")) == request_id
                ),
                None,
            )
            if existing is None:
                self.db.location_shared_locations.append(location)
            else:
                existing.update(location)
            return [copy.deepcopy(location)]
        table = _table(path)
        payload = copy.deepcopy(payload or {})
        prefer = str(_header(headers, "Prefer") or "")
        representations = "return=representation" in prefer

        if table == "location_requests":
            my_id = self._current_user_id()
            if str(payload.get("requester_id", "")).lower() != my_id:
                raise ApiError("forbidden", "You can only create your own request.", 403)
            if str(payload.get("requester_id", "")).lower() == str(payload.get("target_id", "")).lower():
                raise ApiError("validation_error", "You cannot request your own location.", 422)
            duplicate = any(
                str(row.get("requester_id")).lower() == my_id
                and str(row.get("target_id")).lower()
                == str(payload.get("target_id", "")).lower()
                and row.get("status") == "pending"
                for row in self.db.location_requests
            )
            if duplicate:
                raise ApiError("conflict", "A pending location request already exists.", 409)
            row = {
                "id": self.db.new_id(),
                "requester_id": payload.get("requester_id"),
                "target_id": payload.get("target_id"),
                "status": "pending",
                "created_at": self.db.next_timestamp(),
                "responded_at": None,
            }
            self.db.location_requests.append(row)
            return [copy.deepcopy(row)] if representations else None

        if table == "forum_topics":
            row = {
                "id": self.db.new_id(),
                "author_id": payload.get("author_id"),
                "event_name": payload.get("event_name"),
                "description": payload.get("description"),
                "host": payload.get("host"),
                "society": payload.get("society"),
                "location_name": payload.get("location_name"),
                "location_lat": payload.get("location_lat"),
                "location_lng": payload.get("location_lng"),
                "location_place_id": payload.get("location_place_id"),
                "created_at": self.db.next_timestamp(),
                "updated_at": self.db.next_timestamp(),
            }
            self.db.topics.append(row)
            return [copy.deepcopy(row)] if representations else None

        if table == "forum_comments":
            row = {
                "id": self.db.new_id(),
                "topic_id": str(payload.get("topic_id")),
                "author_id": payload.get("author_id"),
                "body": payload.get("body"),
                "created_at": self.db.next_timestamp(),
            }
            self.db.comments.append(row)
            return [copy.deepcopy(row)] if representations else None

        if table == "forum_reactions":
            row = {
                "topic_id": str(payload.get("topic_id")),
                "user_id": str(payload.get("user_id")),
                "emoji": payload.get("emoji"),
                "created_at": self.db.next_timestamp(),
            }
            existing = None
            for reaction in self.db.reactions:
                if (
                    str(reaction["topic_id"]) == row["topic_id"]
                    and str(reaction["user_id"]) == row["user_id"]
                    and reaction["emoji"] == row["emoji"]
                ):
                    existing = reaction
                    break
            if existing is not None:
                if (
                    self.db.simulate_reaction_409
                    or "ignore-duplicates" not in prefer
                ):
                    raise ApiError("conflict", "Resource already exists.", 409)
                return [] if representations else None
            self.db.reactions.append(row)
            return [copy.deepcopy(row)] if representations else None

        raise ApiError("not_found", "Resource not found.", 404)

    def patch(self, path, payload=None, params=None, headers=None):
        table = _table(path)
        store = _store(self.db, table)
        if table == "profiles":
            self.db.profile_patch_payloads.append(copy.deepcopy(payload or {}))
        rows = _filter_rows(store, params)
        updated = []
        for row in rows:
            if table == "location_requests":
                my_id = self._current_user_id()
                if (
                    str(row.get("target_id", "")).lower() != my_id
                    or row.get("status") != "pending"
                ):
                    continue
            row.update(copy.deepcopy(payload or {}))
            if table == "profiles":
                # Emulates the database updated_at trigger.
                row["updated_at"] = self.db.next_timestamp()
            if table == "location_requests" and payload.get("status") in ("approved", "denied"):
                row["responded_at"] = self.db.next_timestamp()
            updated.append(copy.deepcopy(row))
        prefer = str(_header(headers, "Prefer") or "")
        if "return=representation" in prefer:
            return updated
        return None

    def delete(self, path, params=None, headers=None):
        table = _table(path)
        store = _store(self.db, table)
        matched = _filter_rows(store, params)
        if table == "forum_reactions":
            # RLS: callers can only delete their own reaction rows.
            my_id = self._current_user_id()
            matched = [
                row
                for row in matched
                if str(row.get("user_id", "")).lower() == my_id
            ]
        matched_ids = {id(row) for row in matched}
        store[:] = [row for row in store if id(row) not in matched_ids]

        if table == "forum_topics":
            removed_topic_ids = {str(row.get("id")) for row in matched}
            self.db.comments[:] = [
                comment
                for comment in self.db.comments
                if str(comment.get("topic_id")) not in removed_topic_ids
            ]
            self.db.reactions[:] = [
                reaction
                for reaction in self.db.reactions
                if str(reaction.get("topic_id")) not in removed_topic_ids
            ]

        prefer = str(_header(headers, "Prefer") or "")
        if "return=representation" in prefer:
            return [copy.deepcopy(row) for row in matched]
        return None

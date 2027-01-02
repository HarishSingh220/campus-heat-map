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

SOCIETY_A_ID = "aaaaaaaa-0000-4000-8000-000000000001"
SOCIETY_B_ID = "bbbbbbbb-0000-4000-8000-000000000002"
SOCIETY_A_SLUG = "robotics-club"
SOCIETY_B_SLUG = "arts-club"
SOCIETY_CLAIM_ID = "cccccccc-0000-4000-8000-000000000001"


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
        self.societies = []
        self.society_members = []
        self.society_claims = []
        self.society_followers = []
        self.rsvps = []
        self.event_saves = []
        self.notifications = []
        self.event_media = []
        self.event_cohosts = []
        self.event_checkin_codes = []
        self.event_checkins = []
        self.event_feedback = []
        self.location_requests = []
        self.location_shared_locations = []
        self.storage_uploads = []
        self.storage_removed = []
        self.storage_tokens = []
        self.simulate_storage_failure = False
        self.simulate_signed_url_failure = False
        self.admin_audit_log = []
        self._tick = 0
        self._base_time = datetime(2026, 3, 1, 12, 0, tzinfo=timezone.utc)
        self.simulate_reaction_409 = False
        self.rpc_calls = []
        self.rsvp_rpc_calls = []
        self.rsvp_write_calls = []
        self.attendee_rpc_calls = []
        self.society_rpc_calls = []
        self.society_write_calls = []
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
        now = datetime.now(timezone.utc)

        def _iso(delta_days, delta_hours=0):
            return (now + timedelta(days=delta_days, hours=delta_hours)).isoformat()

        self.societies.extend(
            [
                {
                    "id": SOCIETY_A_ID,
                    "name": "Robotics Club",
                    "slug": SOCIETY_A_SLUG,
                    "description": "Build and battle robots.",
                    "logo_url": None,
                    "contact_email": "robotics@campus.edu",
                    "website_url": "https://robotics.example.com",
                    "instagram_url": None,
                    "linkedin_url": None,
                    "verified_at": "2026-01-10T10:00:00+00:00",
                    "created_by": USER_B_ID,
                    "created_at": "2026-01-10T09:00:00+00:00",
                    "updated_at": "2026-01-10T09:00:00+00:00",
                },
                {
                    "id": SOCIETY_B_ID,
                    "name": "Arts Club",
                    "slug": SOCIETY_B_SLUG,
                    "description": "Paints and crafts.",
                    "logo_url": None,
                    "contact_email": None,
                    "website_url": None,
                    "instagram_url": None,
                    "linkedin_url": None,
                    "verified_at": None,
                    "created_by": USER_A_ID,
                    "created_at": "2026-01-11T09:00:00+00:00",
                    "updated_at": "2026-01-11T09:00:00+00:00",
                },
            ]
        )
        self.society_members.extend(
            [
                {
                    "society_id": SOCIETY_A_ID,
                    "user_id": USER_B_ID,
                    "role": "owner",
                    "created_at": "2026-01-10T09:30:00+00:00",
                },
                {
                    "society_id": SOCIETY_A_ID,
                    "user_id": USER_A_ID,
                    "role": "editor",
                    "created_at": "2026-01-10T09:35:00+00:00",
                },
            ]
        )
        self.society_claims.extend(
            [
                {
                    "id": SOCIETY_CLAIM_ID,
                    "society_id": SOCIETY_B_ID,
                    "user_id": USER_UNVERIFIED_ID,
                    "message": "I would like to help run the Arts Club.",
                    "status": "pending",
                    "created_at": "2026-01-12T09:00:00+00:00",
                    "reviewed_at": None,
                    "reviewed_by": None,
                }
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
                    "society_id": None,
                    "location_name": "Main Quad",
                    "location_lat": 12.9716,
                    "location_lng": 77.5946,
                    "location_place_id": "place-quad",
                    "starts_at": _iso(2),
                    "ends_at": _iso(2, 2),
                    "all_day": False,
                    "timezone": "Asia/Kolkata",
                    "status": "published",
                    "cancelled_reason": None,
                    "rescheduled_from": None,
                    "pinned_update": None,
                    "capacity": None,
                    "waitlist_enabled": False,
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
                    "society_id": SOCIETY_A_ID,
                    "location_name": "Engineering Hall",
                    "location_lat": 12.972,
                    "location_lng": 77.595,
                    "location_place_id": None,
                    "starts_at": _iso(5),
                    "ends_at": _iso(5, 2),
                    "all_day": False,
                    "timezone": "Asia/Kolkata",
                    "status": "published",
                    "cancelled_reason": None,
                    "rescheduled_from": None,
                    "pinned_update": None,
                    "capacity": 2,
                    "waitlist_enabled": True,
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
                    "society_id": None,
                    "location_name": "North Lawn",
                    "location_lat": 12.97,
                    "location_lng": 77.59,
                    "location_place_id": None,
                    "starts_at": _iso(-10),
                    "ends_at": _iso(-9),
                    "all_day": False,
                    "timezone": "Asia/Kolkata",
                    "status": "published",
                    "cancelled_reason": None,
                    "rescheduled_from": None,
                    "pinned_update": None,
                    "capacity": None,
                    "waitlist_enabled": False,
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
    "societies": "societies",
    "society_members": "society_members",
    "society_claims": "society_claims",
    "society_followers": "society_followers",
    "forum_event_rsvps": "rsvps",
    "event_saves": "event_saves",
    "notifications": "notifications",
    "event_media": "event_media",
    "event_cohosts": "event_cohosts",
    "event_checkin_codes": "event_checkin_codes",
    "event_checkins": "event_checkins",
    "event_feedback": "event_feedback",
    "location_requests": "location_requests",
    "location_shared_locations": "location_shared_locations",
    "admin_audit_log": "admin_audit_log",
}

_UUID_COLUMNS = {
    "id",
    "author_id",
    "user_id",
    "topic_id",
    "society_id",
    "society_ref_id",
    "admin_id",
    "target_user_id",
    "reviewed_by",
    "added_by",
    "created_by",
    "series_id",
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


def _parse_dt(value):
    if value is None:
        return None
    if isinstance(value, datetime):
        dt = value
    else:
        try:
            dt = datetime.fromisoformat(str(value).replace("Z", "+00:00"))
        except ValueError:
            return None
    if dt.tzinfo is None:
        dt = dt.replace(tzinfo=timezone.utc)
    return dt.astimezone(timezone.utc)


def _compare_values(column, value, expected):
    left_dt = _parse_dt(value)
    right_dt = _parse_dt(expected)
    if left_dt is not None and right_dt is not None:
        return left_dt, right_dt
    return str(value), str(expected)


def _match_filter(row, column, expression) -> bool:
    if expression is None:
        return True
    expression = str(expression)
    value = row.get(column)
    if expression == "is.null":
        return value is None
    if expression == "not.is.null":
        return value is not None
    for op in ("eq.", "neq."):
        if expression.startswith(op):
            expected = expression[len(op):]
            if column in _UUID_COLUMNS:
                equal = str(value).lower() == expected.lower()
            elif isinstance(value, bool):
                equal = str(value).lower() == expected.lower()
            else:
                equal = str(value) == expected
            return equal if op == "eq." else not equal
    for op in ("gt.", "gte.", "lt.", "lte."):
        if expression.startswith(op):
            expected = expression[len(op):]
            if value is None:
                return False
            left, right = _compare_values(column, value, expected)
            if op == "gt.":
                return left > right
            if op == "gte.":
                return left >= right
            if op == "lt.":
                return left < right
            return left <= right
    if expression.startswith("in.(") and expression.endswith(")"):
        inner = expression[4:-1]
        values = [part.strip().strip('"') for part in inner.split(",") if part.strip()]
        if column in _UUID_COLUMNS:
            return str(value).lower() in {item.lower() for item in values}
        return str(value) in values
    return str(value) == expression


def _split_or_clauses(inner):
    clauses = []
    depth = 0
    current = []
    for char in inner:
        if char == "(":
            depth += 1
        elif char == ")":
            depth -= 1
        if char == "," and depth == 0:
            clauses.append("".join(current))
            current = []
        else:
            current.append(char)
    if current:
        clauses.append("".join(current))
    return [clause.strip() for clause in clauses if clause.strip()]


def _match_or(row, expression) -> bool:
    text = str(expression)
    if text.startswith("or="):
        text = text[3:]
    if text.startswith("(") and text.endswith(")"):
        text = text[1:-1]
    for clause in _split_or_clauses(text):
        if "." not in clause:
            continue
        column, rest = clause.split(".", 1)
        if _match_filter(row, column.strip(), rest.strip()):
            return True
    return False


def _filter_rows(rows, params):
    result = []
    for row in rows:
        matched = True
        for key, value in (params or {}).items():
            if key in ("select", "order", "limit", "offset"):
                continue
            if key == "or":
                if not _match_or(row, value):
                    matched = False
                    break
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

    def _is_service(self):
        return self.token == ADMIN_SECRET_KEY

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

    def _find_topic(self, topic_id):
        for topic in self.db.topics:
            if str(topic.get("id")).lower() == str(topic_id).lower():
                return topic
        return None

    def _is_society_manager(self, user_id, society_id):
        if not user_id or not society_id:
            return False
        for member in self.db.society_members:
            if (
                str(member.get("society_id")).lower() == str(society_id).lower()
                and str(member.get("user_id")).lower() == str(user_id).lower()
                and member.get("role") in ("owner", "editor")
            ):
                return True
        return False

    def _visible_topic(self, topic_id, user_id):
        topic = self._find_topic(topic_id)
        if topic is None:
            return None
        if topic.get("status") == "draft" and not self._is_service():
            is_author = (
                str(topic.get("author_id")).lower() == str(user_id).lower()
            )
            is_manager = self._is_society_manager(
                user_id, topic.get("society_id")
            )
            if not is_author and not is_manager:
                return None
        return topic

    def _rsvp_summary(self, topic_id, user_id):
        topic_key = str(topic_id).lower()
        rows = [
            row
            for row in self.db.rsvps
            if str(row.get("topic_id")).lower() == topic_key
        ]
        going = sum(
            1
            for row in rows
            if row.get("status") == "going" and not row.get("waitlisted")
        )
        interested = sum(1 for row in rows if row.get("status") == "interested")
        waitlisted = sum(
            1
            for row in rows
            if row.get("status") == "going" and row.get("waitlisted")
        )
        mine = next(
            (
                row
                for row in rows
                if str(row.get("user_id")).lower() == str(user_id).lower()
            ),
            None,
        )
        return {
            "topic_id": str(topic_id),
            "going_count": going,
            "interested_count": interested,
            "waitlisted_count": waitlisted,
            "my_status": mine.get("status") if mine else None,
            "my_waitlisted": bool(mine.get("waitlisted", False)) if mine else False,
        }

    def _promote_waitlisted(self, topic, now_iso):
        capacity = topic.get("capacity")
        if capacity is None:
            return
        topic_key = str(topic.get("id")).lower()
        while True:
            rows = [
                row
                for row in self.db.rsvps
                if str(row.get("topic_id")).lower() == topic_key
            ]
            going = sum(
                1
                for row in rows
                if row.get("status") == "going" and not row.get("waitlisted")
            )
            if going >= capacity:
                return
            waiting = [
                row
                for row in rows
                if row.get("status") == "going" and row.get("waitlisted")
            ]
            if not waiting:
                return
            waiting.sort(
                key=lambda row: (
                    str(row.get("updated_at") or ""),
                    str(row.get("created_at") or ""),
                    str(row.get("user_id") or ""),
                )
            )
            waiting[0]["waitlisted"] = False
            waiting[0]["updated_at"] = now_iso

    def _rpc_forum_event_rsvp_summaries(self, payload):
        payload = payload or {}
        requested = payload.get("p_topic_ids") or []
        if not isinstance(requested, list):
            raise ApiError("bad_request", "Malformed request.", 400)
        ids = [str(topic_id) for topic_id in requested if topic_id is not None]
        self.db.rsvp_rpc_calls.append(list(ids))
        user_id = self._current_user_id()
        seen = set()
        result = []
        for topic_id in ids:
            key = topic_id.lower()
            if key in seen:
                continue
            seen.add(key)
            result.append(self._rsvp_summary(topic_id, user_id))
        return result

    def _require_rpc_user(self):
        user_id = self._current_user_id()
        if not user_id:
            raise ApiError(
                "forbidden",
                "You do not have permission to perform this action.",
                403,
            )
        return user_id

    def _rpc_set_event_rsvp(self, payload):
        payload = payload or {}
        user_id = self._require_rpc_user()
        topic_id = payload.get("p_topic_id")
        status = payload.get("p_status")
        self.db.rsvp_write_calls.append(
            {"name": "set_event_rsvp", "payload": copy.deepcopy(payload)}
        )
        if not topic_id:
            raise ApiError("topic_not_found", "Topic not found.", 404)
        if status not in ("going", "interested", "not_going"):
            raise ApiError(
                "validation_error",
                "status: Must be one of going, interested or not_going.",
                422,
            )
        topic = self._visible_topic(topic_id, user_id)
        if topic is None:
            raise ApiError("topic_not_found", "Topic not found.", 404)
        ends_at = _parse_dt(topic.get("ends_at"))
        now = datetime.now(timezone.utc)
        if topic.get("status") not in ("published", "rescheduled") or (
            ends_at is not None and ends_at <= now
        ):
            raise ApiError("event_closed", "This event is closed.", 409)

        topic_key = str(topic.get("id")).lower()
        existing = next(
            (
                row
                for row in self.db.rsvps
                if str(row.get("topic_id")).lower() == topic_key
                and str(row.get("user_id")).lower() == user_id
            ),
            None,
        )
        capacity = topic.get("capacity")
        waitlist_enabled = bool(topic.get("waitlist_enabled", False))
        waitlisted = False
        if status == "going" and capacity is not None:
            others_going = sum(
                1
                for row in self.db.rsvps
                if str(row.get("topic_id")).lower() == topic_key
                and row.get("status") == "going"
                and not row.get("waitlisted")
                and str(row.get("user_id")).lower() != user_id
            )
            if others_going >= capacity:
                keep_spot = bool(
                    existing is not None
                    and existing.get("status") == "going"
                    and not existing.get("waitlisted")
                )
                if keep_spot:
                    waitlisted = False
                elif waitlist_enabled:
                    waitlisted = True
                else:
                    raise ApiError("event_full", "This event is full.", 409)
        now_iso = self.db.next_timestamp()
        if existing is not None:
            existing["status"] = status
            existing["waitlisted"] = waitlisted
            existing["updated_at"] = now_iso
        else:
            self.db.rsvps.append(
                {
                    "topic_id": str(topic.get("id")),
                    "user_id": user_id,
                    "status": status,
                    "waitlisted": waitlisted,
                    "created_at": now_iso,
                    "updated_at": now_iso,
                }
            )
        self._promote_waitlisted(topic, self.db.next_timestamp())
        summary = self._rsvp_summary(topic_key, user_id)
        return {
            "topic_id": str(topic.get("id")),
            "my_status": summary["my_status"],
            "my_waitlisted": summary["my_waitlisted"],
            "going_count": summary["going_count"],
            "interested_count": summary["interested_count"],
            "waitlisted_count": summary["waitlisted_count"],
        }

    def _rpc_clear_event_rsvp(self, payload):
        payload = payload or {}
        user_id = self._require_rpc_user()
        topic_id = payload.get("p_topic_id")
        self.db.rsvp_write_calls.append(
            {"name": "clear_event_rsvp", "payload": copy.deepcopy(payload)}
        )
        if not topic_id:
            raise ApiError("topic_not_found", "Topic not found.", 404)
        topic = self._visible_topic(topic_id, user_id)
        if topic is None:
            raise ApiError("topic_not_found", "Topic not found.", 404)
        ends_at = _parse_dt(topic.get("ends_at"))
        now = datetime.now(timezone.utc)
        if topic.get("status") not in ("published", "rescheduled") or (
            ends_at is not None and ends_at <= now
        ):
            raise ApiError("event_closed", "This event is closed.", 409)
        topic_key = str(topic.get("id")).lower()
        before = len(self.db.rsvps)
        self.db.rsvps[:] = [
            row
            for row in self.db.rsvps
            if not (
                str(row.get("topic_id")).lower() == topic_key
                and str(row.get("user_id")).lower() == user_id
            )
        ]
        if len(self.db.rsvps) < before:
            self._promote_waitlisted(topic, self.db.next_timestamp())
        summary = self._rsvp_summary(topic_key, user_id)
        return {
            "topic_id": str(topic.get("id")),
            "my_status": None,
            "my_waitlisted": False,
            "going_count": summary["going_count"],
            "interested_count": summary["interested_count"],
            "waitlisted_count": summary["waitlisted_count"],
        }

    def _rpc_event_attendees(self, payload):
        payload = payload or {}
        user_id = self._require_rpc_user()
        topic_id = payload.get("p_topic_id")
        self.db.attendee_rpc_calls.append(copy.deepcopy(payload))
        topic = self._find_topic(topic_id) if topic_id else None
        if topic is None:
            raise ApiError(
                "forbidden",
                "You do not have permission to perform this action.",
                403,
            )
        if not self._can_manage_event(topic, user_id):
            raise ApiError(
                "forbidden",
                "You do not have permission to perform this action.",
                403,
            )
        topic_key = str(topic.get("id")).lower()
        checkins_by_user = {
            str(row.get("user_id")).lower(): row.get("checked_in_at")
            for row in self.db.event_checkins
            if str(row.get("topic_id")).lower() == topic_key
        }
        rows = []
        for rsvp in self.db.rsvps:
            if str(rsvp.get("topic_id")).lower() != topic_key:
                continue
            if rsvp.get("status") not in ("going", "interested"):
                continue
            profile = self.db.find_profile(rsvp.get("user_id"))
            if profile is None:
                continue
            checked_in_at = checkins_by_user.get(str(rsvp.get("user_id")).lower())
            rows.append(
                {
                    "user_id": profile.get("id"),
                    "display_name": profile.get("display_name"),
                    "avatar_url": profile.get("avatar_url"),
                    "is_verified": bool(profile.get("is_verified", False)),
                    "status": rsvp.get("status"),
                    "waitlisted": bool(rsvp.get("waitlisted", False)),
                    "checked_in": checked_in_at is not None,
                    "checked_in_at": checked_in_at,
                    "created_at": rsvp.get("created_at"),
                }
            )
        rows.sort(
            key=lambda row: (
                str(row.get("created_at") or ""),
                str(row.get("user_id") or ""),
            )
        )
        return rows

    def _rpc_society_follow_summaries(self, payload):
        payload = payload or {}
        requested = payload.get("p_society_ids") or []
        if not isinstance(requested, list):
            raise ApiError("bad_request", "Malformed request.", 400)
        ids = [str(item) for item in requested if item is not None]
        self.db.society_rpc_calls.append(
            {"name": "society_follow_summaries", "ids": list(ids)}
        )
        user_id = self._current_user_id()
        seen = set()
        result = []
        for society_id in ids:
            key = society_id.lower()
            if key in seen:
                continue
            seen.add(key)
            followers = [
                row
                for row in self.db.society_followers
                if str(row.get("society_id")).lower() == key
            ]
            result.append(
                {
                    "society_id": society_id,
                    "follower_count": len(followers),
                    "following": any(
                        str(row.get("user_id")).lower() == user_id
                        for row in followers
                    ),
                }
            )
        return result

    def _rpc_set_society_follow(self, payload):
        payload = payload or {}
        user_id = self._require_rpc_user()
        society_id = payload.get("p_society_id")
        follow = payload.get("p_follow")
        self.db.society_write_calls.append(
            {"name": "set_society_follow", "payload": copy.deepcopy(payload)}
        )
        if not isinstance(follow, bool):
            raise ApiError("validation_error", "Validation failed.", 422)
        if not society_id:
            raise ApiError("society_not_found", "Society not found.", 404)
        society = None
        for row in self.db.societies:
            if str(row.get("id")).lower() == str(society_id).lower():
                society = row
                break
        if society is None or society.get("verified_at") is None:
            raise ApiError("society_not_found", "Society not found.", 404)
        key = str(society.get("id")).lower()
        existing = next(
            (
                row
                for row in self.db.society_followers
                if str(row.get("society_id")).lower() == key
                and str(row.get("user_id")).lower() == user_id
            ),
            None,
        )
        if follow and existing is None:
            self.db.society_followers.append(
                {
                    "society_id": society.get("id"),
                    "user_id": user_id,
                    "created_at": self.db.next_timestamp(),
                }
            )
        elif not follow and existing is not None:
            self.db.society_followers[:] = [
                row for row in self.db.society_followers if row is not existing
            ]
        follower_count = sum(
            1
            for row in self.db.society_followers
            if str(row.get("society_id")).lower() == key
        )
        return {
            "society_id": str(society.get("id")),
            "following": follow,
            "follower_count": follower_count,
        }

    # ------------------------------------------------------------------
    # Wave 2 RPCs
    # ------------------------------------------------------------------

    def _can_manage_event(self, topic, user_id):
        if not topic or not user_id:
            return False
        if str(topic.get("author_id", "")).lower() == str(user_id).lower():
            return True
        if self._is_society_manager(user_id, topic.get("society_id")):
            return True
        topic_key = str(topic.get("id")).lower()
        for cohost in self.db.event_cohosts:
            if str(cohost.get("topic_id")).lower() == topic_key and self._is_society_manager(
                user_id, cohost.get("society_id")
            ):
                return True
        return False

    def _cohost_society_ref(self, society_id):
        society = next(
            (
                row
                for row in self.db.societies
                if str(row.get("id")).lower() == str(society_id).lower()
            ),
            None,
        )
        if society is None:
            return None
        return {
            "id": society.get("id"),
            "name": society.get("name"),
            "slug": society.get("slug"),
            "verified_at": society.get("verified_at"),
        }

    def _notify(self, user_id, kind, topic):
        if not user_id or not topic:
            return
        key = (str(user_id).lower(), kind, str(topic.get("id")).lower())
        for existing in self.db.notifications:
            if (
                str(existing.get("user_id")).lower(),
                existing.get("kind"),
                str(existing.get("topic_id")).lower(),
            ) == key:
                return
        self.db.notifications.append(
            {
                "id": self.db.new_id(),
                "user_id": user_id,
                "kind": kind,
                "topic_id": topic.get("id"),
                "society_id": topic.get("society_id"),
                "created_at": self.db.next_timestamp(),
                "read_at": None,
            }
        )

    def _event_follower_ids(self, topic):
        society_ids = []
        if topic.get("society_id"):
            society_ids.append(str(topic.get("society_id")).lower())
        topic_key = str(topic.get("id")).lower()
        for cohost in self.db.event_cohosts:
            if str(cohost.get("topic_id")).lower() == topic_key:
                society_ids.append(str(cohost.get("society_id")).lower())
        recipients = []
        seen = set()
        for follower in self.db.society_followers:
            if str(follower.get("society_id")).lower() in society_ids:
                uid = str(follower.get("user_id")).lower()
                if uid not in seen:
                    seen.add(uid)
                    recipients.append(follower.get("user_id"))
        return recipients

    def _event_engaged_user_ids(self, topic):
        topic_key = str(topic.get("id")).lower()
        recipients = []
        seen = set()
        for save in self.db.event_saves:
            if str(save.get("topic_id")).lower() == topic_key:
                uid = str(save.get("user_id")).lower()
                if uid not in seen:
                    seen.add(uid)
                    recipients.append(save.get("user_id"))
        for rsvp in self.db.rsvps:
            if (
                str(rsvp.get("topic_id")).lower() == topic_key
                and rsvp.get("status") in ("going", "interested")
            ):
                uid = str(rsvp.get("user_id")).lower()
                if uid not in seen:
                    seen.add(uid)
                    recipients.append(rsvp.get("user_id"))
        return recipients

    def _fire_new_event_notifications(self, topic):
        if topic.get("status") != "published":
            return
        if topic.get("society_id") is None:
            return
        for user_id in self._event_follower_ids(topic):
            self._notify(user_id, "society_new_event", topic)

    def _fire_lifecycle_notifications(self, topic, kind):
        if topic.get("status") in ("draft",):
            return
        for user_id in self._event_engaged_user_ids(topic):
            self._notify(user_id, kind, topic)

    def _rpc_set_event_save(self, payload):
        payload = payload or {}
        user_id = self._require_rpc_user()
        topic_id = payload.get("p_topic_id")
        saved = payload.get("p_saved")
        if not isinstance(saved, bool):
            raise ApiError("validation_error", "Validation failed.", 422)
        topic = self._find_topic(topic_id) if topic_id else None
        if topic is None:
            raise ApiError("topic_not_found", "Topic not found.", 404)
        topic_key = str(topic.get("id")).lower()
        if saved and topic.get("status") == "draft":
            raise ApiError(
                "topic_not_saveable", "Only published events can be saved.", 409
            )
        existing = next(
            (
                row
                for row in self.db.event_saves
                if str(row.get("topic_id")).lower() == topic_key
                and str(row.get("user_id")).lower() == user_id
            ),
            None,
        )
        if saved and existing is None:
            self.db.event_saves.append(
                {
                    "user_id": user_id,
                    "topic_id": topic.get("id"),
                    "created_at": self.db.next_timestamp(),
                }
            )
        elif not saved and existing is not None:
            self.db.event_saves[:] = [
                row for row in self.db.event_saves if row is not existing
            ]
        save_count = sum(
            1
            for row in self.db.event_saves
            if str(row.get("topic_id")).lower() == topic_key
        )
        return {
            "topic_id": str(topic.get("id")),
            "saved": saved,
            "save_count": save_count,
        }

    def _rpc_event_save_summaries(self, payload):
        payload = payload or {}
        requested = payload.get("p_topic_ids") or []
        if not isinstance(requested, list):
            raise ApiError("bad_request", "Malformed request.", 400)
        user_id = self._current_user_id()
        seen = set()
        result = []
        for topic_id in requested:
            if topic_id is None:
                continue
            key = str(topic_id).lower()
            if key in seen:
                continue
            seen.add(key)
            rows = [
                row
                for row in self.db.event_saves
                if str(row.get("topic_id")).lower() == key
            ]
            result.append(
                {
                    "topic_id": str(topic_id),
                    "save_count": len(rows),
                    "saved": any(
                        str(row.get("user_id")).lower() == user_id for row in rows
                    ),
                }
            )
        return result

    def _rpc_generate_event_reminders(self, payload=None):
        user_id = self._require_rpc_user()
        now = datetime.now(timezone.utc)
        horizon = now + timedelta(hours=1)
        inserted = 0
        for topic in self.db.topics:
            if topic.get("status") not in ("published", "rescheduled"):
                continue
            starts = _parse_dt(topic.get("starts_at"))
            if starts is None or not (now < starts <= horizon):
                continue
            topic_key = str(topic.get("id")).lower()
            engaged = any(
                str(row.get("topic_id")).lower() == topic_key
                and str(row.get("user_id")).lower() == user_id
                for row in self.db.event_saves
            ) or any(
                str(row.get("topic_id")).lower() == topic_key
                and str(row.get("user_id")).lower() == user_id
                and row.get("status") == "going"
                and not row.get("waitlisted")
                for row in self.db.rsvps
            )
            if not engaged:
                continue
            before = len(self.db.notifications)
            self._notify(user_id, "event_reminder", topic)
            if len(self.db.notifications) > before:
                inserted += 1
        return inserted

    def _rpc_record_topic_view(self, payload):
        payload = payload or {}
        user_id = self._require_rpc_user()
        topic_id = payload.get("p_topic_id")
        if not topic_id:
            return None
        topic = self._find_topic(topic_id)
        if topic is None or topic.get("status") == "draft":
            return None
        topic["view_count"] = int(topic.get("view_count") or 0) + 1
        return None

    def _rpc_get_event_checkin_code(self, payload):
        payload = payload or {}
        user_id = self._require_rpc_user()
        topic_id = payload.get("p_topic_id")
        rotate = bool(payload.get("p_rotate", False))
        topic = self._find_topic(topic_id) if topic_id else None
        if topic is None:
            raise ApiError("topic_not_found", "Topic not found.", 404)
        if not self._can_manage_event(topic, user_id):
            raise ApiError(
                "forbidden",
                "You do not have permission to perform this action.",
                403,
            )
        existing = next(
            (
                row
                for row in self.db.event_checkin_codes
                if str(row.get("topic_id")).lower() == str(topic.get("id")).lower()
            ),
            None,
        )
        if not rotate:
            return existing.get("code") if existing else None
        code = str(int(uuid.uuid4().int % 1000000)).zfill(6)
        while existing is not None and existing.get("code") == code:
            code = str(int(uuid.uuid4().int % 1000000)).zfill(6)
        if existing is None:
            self.db.event_checkin_codes.append(
                {
                    "topic_id": topic.get("id"),
                    "code": code,
                    "created_at": self.db.next_timestamp(),
                    "updated_at": self.db.next_timestamp(),
                }
            )
        else:
            existing["code"] = code
            existing["updated_at"] = self.db.next_timestamp()
        return code

    def _rpc_check_in_event(self, payload):
        payload = payload or {}
        user_id = self._require_rpc_user()
        topic_id = payload.get("p_topic_id")
        code = payload.get("p_code")
        topic = self._find_topic(topic_id) if topic_id else None
        if topic is None:
            raise ApiError("topic_not_found", "Topic not found.", 404)
        if topic.get("status") not in ("published", "rescheduled"):
            raise ApiError("event_not_open", "This event is closed.", 409)
        now = datetime.now(timezone.utc)
        starts = _parse_dt(topic.get("starts_at"))
        ends = _parse_dt(topic.get("ends_at"))
        if starts is not None and ends is not None and not (
            starts - timedelta(minutes=30) <= now <= ends + timedelta(hours=24)
        ):
            raise ApiError("checkin_closed", "Check-in is not open for this event.", 409)
        stored = next(
            (
                row
                for row in self.db.event_checkin_codes
                if str(row.get("topic_id")).lower() == str(topic.get("id")).lower()
            ),
            None,
        )
        if stored is None or str(code) != str(stored.get("code")):
            raise ApiError(
                "invalid_checkin_code", "That check-in code is not correct.", 422
            )
        topic_key = str(topic.get("id")).lower()
        existing = next(
            (
                row
                for row in self.db.event_checkins
                if str(row.get("topic_id")).lower() == topic_key
                and str(row.get("user_id")).lower() == user_id
            ),
            None,
        )
        if existing is not None:
            return {
                "checked_in_at": existing.get("checked_in_at"),
                "already_checked_in": True,
            }
        checked_in_at = self.db.next_timestamp()
        self.db.event_checkins.append(
            {
                "topic_id": topic.get("id"),
                "user_id": user_id,
                "checked_in_at": checked_in_at,
            }
        )
        return {"checked_in_at": checked_in_at, "already_checked_in": False}

    def _rpc_event_checkin_summaries(self, payload):
        payload = payload or {}
        requested = payload.get("p_topic_ids") or []
        if not isinstance(requested, list):
            raise ApiError("bad_request", "Malformed request.", 400)
        user_id = self._current_user_id()
        seen = set()
        result = []
        for topic_id in requested:
            if topic_id is None:
                continue
            key = str(topic_id).lower()
            if key in seen:
                continue
            seen.add(key)
            rows = [
                row
                for row in self.db.event_checkins
                if str(row.get("topic_id")).lower() == key
            ]
            result.append(
                {
                    "topic_id": str(topic_id),
                    "checkin_count": len(rows),
                    "checked_in": any(
                        str(row.get("user_id")).lower() == user_id for row in rows
                    ),
                }
            )
        return result

    def _rpc_set_event_feedback(self, payload):
        payload = payload or {}
        user_id = self._require_rpc_user()
        topic_id = payload.get("p_topic_id")
        rating = payload.get("p_rating")
        comment = payload.get("p_comment")
        topic = self._find_topic(topic_id) if topic_id else None
        if topic is None:
            raise ApiError("topic_not_found", "Topic not found.", 404)
        if topic.get("status") == "draft" and not self._can_manage_event(
            topic, user_id
        ):
            raise ApiError("topic_not_found", "Topic not found.", 404)
        if not isinstance(rating, int) or isinstance(rating, bool) or not 1 <= rating <= 5:
            raise ApiError("validation_error", "Validation failed.", 422)
        if comment is not None and len(str(comment)) > 500:
            raise ApiError("validation_error", "Validation failed.", 422)
        now = datetime.now(timezone.utc)
        ends = _parse_dt(topic.get("ends_at"))
        if ends is None or now < ends:
            raise ApiError("event_not_ended", "Feedback opens after the event ends.", 409)
        topic_key = str(topic.get("id")).lower()
        checked_in = any(
            str(row.get("topic_id")).lower() == topic_key
            and str(row.get("user_id")).lower() == user_id
            for row in self.db.event_checkins
        )
        if not checked_in:
            raise ApiError(
                "not_checked_in",
                "Only checked-in attendees can leave feedback.",
                403,
            )
        existing = next(
            (
                row
                for row in self.db.event_feedback
                if str(row.get("topic_id")).lower() == topic_key
                and str(row.get("user_id")).lower() == user_id
            ),
            None,
        )
        now_iso = self.db.next_timestamp()
        if existing is None:
            existing = {
                "topic_id": topic.get("id"),
                "user_id": user_id,
                "rating": rating,
                "comment": comment,
                "created_at": now_iso,
                "updated_at": now_iso,
            }
            self.db.event_feedback.append(existing)
        else:
            existing["rating"] = rating
            existing["comment"] = comment
            existing["updated_at"] = now_iso
        rows = [
            row
            for row in self.db.event_feedback
            if str(row.get("topic_id")).lower() == topic_key
        ]
        average = sum(int(row.get("rating") or 0) for row in rows) / len(rows)
        return {
            "topic_id": str(topic.get("id")),
            "rating": rating,
            "comment": comment,
            "created_at": existing.get("created_at"),
            "updated_at": existing.get("updated_at"),
            "rating_count": len(rows),
            "rating_average": average,
        }

    def _rpc_event_feedback_summaries(self, payload):
        payload = payload or {}
        requested = payload.get("p_topic_ids") or []
        if not isinstance(requested, list):
            raise ApiError("bad_request", "Malformed request.", 400)
        user_id = self._current_user_id()
        seen = set()
        result = []
        for topic_id in requested:
            if topic_id is None:
                continue
            key = str(topic_id).lower()
            if key in seen:
                continue
            seen.add(key)
            rows = [
                row
                for row in self.db.event_feedback
                if str(row.get("topic_id")).lower() == key
            ]
            mine = next(
                (
                    row
                    for row in rows
                    if str(row.get("user_id")).lower() == user_id
                ),
                None,
            )
            result.append(
                {
                    "topic_id": str(topic_id),
                    "rating_count": len(rows),
                    "rating_average": (
                        sum(int(row.get("rating") or 0) for row in rows) / len(rows)
                        if rows
                        else None
                    ),
                    "my_rating": mine.get("rating") if mine else None,
                    "my_comment": mine.get("comment") if mine else None,
                    "my_updated_at": mine.get("updated_at") if mine else None,
                }
            )
        return result

    def _rpc_event_feedback_list(self, payload):
        payload = payload or {}
        user_id = self._require_rpc_user()
        topic_id = payload.get("p_topic_id")
        topic = self._find_topic(topic_id) if topic_id else None
        if topic is None:
            raise ApiError("topic_not_found", "Topic not found.", 404)
        if not self._can_manage_event(topic, user_id):
            raise ApiError(
                "forbidden",
                "You do not have permission to perform this action.",
                403,
            )
        topic_key = str(topic.get("id")).lower()
        result = []
        for row in self.db.event_feedback:
            if str(row.get("topic_id")).lower() != topic_key:
                continue
            profile = self.db.find_profile(row.get("user_id")) or {}
            result.append(
                {
                    "user_id": row.get("user_id"),
                    "display_name": profile.get("display_name"),
                    "avatar_url": profile.get("avatar_url"),
                    "is_verified": bool(profile.get("is_verified", False)),
                    "rating": row.get("rating"),
                    "comment": row.get("comment"),
                    "created_at": row.get("created_at"),
                    "updated_at": row.get("updated_at"),
                }
            )
        result.sort(key=lambda row: str(row.get("created_at") or ""))
        return result

    def _rpc_society_analytics(self, payload):
        payload = payload or {}
        user_id = self._require_rpc_user()
        society_id = payload.get("p_society_id")
        society = next(
            (
                row
                for row in self.db.societies
                if str(row.get("id")).lower() == str(society_id).lower()
            ),
            None,
        )
        if society is None:
            raise ApiError("society_not_found", "Society not found.", 404)
        if not self._is_society_manager(user_id, society.get("id")):
            raise ApiError(
                "forbidden",
                "You do not have permission to perform this action.",
                403,
            )
        society_key = str(society.get("id")).lower()
        cohost_topic_keys = {
            str(row.get("topic_id")).lower()
            for row in self.db.event_cohosts
            if str(row.get("society_id")).lower() == society_key
        }
        topics = [
            topic
            for topic in self.db.topics
            if str(topic.get("society_id") or "").lower() == society_key
            or str(topic.get("id")).lower() in cohost_topic_keys
        ]
        topics.sort(key=lambda row: str(row.get("starts_at") or ""), reverse=True)
        now = datetime.now(timezone.utc)

        def event_stats(topic):
            key = str(topic.get("id")).lower()
            saves = sum(
                1
                for row in self.db.event_saves
                if str(row.get("topic_id")).lower() == key
            )
            rsvps = [
                row
                for row in self.db.rsvps
                if str(row.get("topic_id")).lower() == key
            ]
            going = sum(
                1
                for row in rsvps
                if row.get("status") == "going" and not row.get("waitlisted")
            )
            interested = sum(
                1 for row in rsvps if row.get("status") == "interested"
            )
            waitlisted = sum(
                1
                for row in rsvps
                if row.get("status") == "going" and row.get("waitlisted")
            )
            checkins = sum(
                1
                for row in self.db.event_checkins
                if str(row.get("topic_id")).lower() == key
            )
            feedback = [
                int(row.get("rating") or 0)
                for row in self.db.event_feedback
                if str(row.get("topic_id")).lower() == key
            ]
            ends = _parse_dt(topic.get("ends_at"))
            return {
                "id": str(topic.get("id")),
                "event_name": topic.get("event_name"),
                "starts_at": topic.get("starts_at"),
                "ends_at": topic.get("ends_at"),
                "status": topic.get("status"),
                "view_count": int(topic.get("view_count") or 0),
                "save_count": saves,
                "going_count": going,
                "interested_count": interested,
                "waitlisted_count": waitlisted,
                "checkin_count": checkins,
                "attendance_rate": (checkins / going) if going > 0 else None,
                "average_rating": (sum(feedback) / len(feedback)) if feedback else None,
                "rating_count": len(feedback),
                "_ended": ends is not None and ends <= now,
            }

        stats = [event_stats(topic) for topic in topics]
        upcoming = sum(
            1
            for row, topic in zip(stats, topics)
            if topic.get("status") in ("published", "rescheduled")
            and _parse_dt(topic.get("ends_at")) is not None
            and _parse_dt(topic.get("ends_at")) > now
        )
        past = sum(
            1
            for row, topic in zip(stats, topics)
            if topic.get("status") != "draft"
            and (
                (_parse_dt(topic.get("ends_at")) is not None and _parse_dt(topic.get("ends_at")) <= now)
                or topic.get("status") in ("cancelled", "completed")
            )
        )
        total_going = sum(row["going_count"] for row in stats)
        total_checkins = sum(row["checkin_count"] for row in stats)
        all_ratings = [
            int(row.get("rating") or 0)
            for row in self.db.event_feedback
            if str(row.get("topic_id")).lower()
            in {str(topic.get("id")).lower() for topic in topics}
        ]
        followers = [
            row
            for row in self.db.society_followers
            if str(row.get("society_id")).lower() == society_key
        ]
        cutoff = now - timedelta(days=30)
        recent_followers = 0
        for row in followers:
            created = _parse_dt(row.get("created_at"))
            if created is not None and created >= cutoff:
                recent_followers += 1
        events_json = []
        for row in stats:
            item = dict(row)
            item.pop("_ended", None)
            events_json.append(item)
        return {
            "society_id": str(society.get("id")),
            "followers_total": len(followers),
            "followers_last_30_days": recent_followers,
            "events_total": len(stats),
            "events_upcoming": upcoming,
            "events_past": past,
            "view_count": sum(row["view_count"] for row in stats),
            "save_count": sum(row["save_count"] for row in stats),
            "going_count": total_going,
            "interested_count": sum(row["interested_count"] for row in stats),
            "checkin_count": total_checkins,
            "attendance_rate": (
                total_checkins / total_going if total_going > 0 else None
            ),
            "average_rating": (
                sum(all_ratings) / len(all_ratings) if all_ratings else None
            ),
            "rating_count": len(all_ratings),
            "events": events_json,
        }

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
            if "society_ref:societies" in select:
                ref = None
                if row.get("society_id") is not None:
                    for society in self.db.societies:
                        if str(society.get("id")).lower() == str(
                            row.get("society_id")
                        ).lower():
                            ref = {
                                key: society.get(key)
                                for key in ("id", "name", "slug", "verified_at")
                            }
                            break
                row["society_ref"] = ref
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
        elif table == "event_cohosts" and "society:societies" in select:
            row["society"] = self._cohost_society_ref(row.get("society_id"))
        return row

    def get(self, path, params=None, headers=None, with_headers=False):
        table = _table(path)
        store = _store(self.db, table)
        params = params or {}
        rows = _filter_rows(store, params)
        service = self._is_service()
        my_id = self._current_user_id()
        if table == "forum_reactions":
            # RLS: direct SELECT returns only the caller's own rows.
            rows = [
                row
                for row in rows
                if str(row.get("user_id", "")).lower() == my_id
            ]
        elif table == "forum_topics" and not service:
            rows = [
                row
                for row in rows
                if row.get("status") != "draft"
                or str(row.get("author_id", "")).lower() == my_id
                or self._is_society_manager(my_id, row.get("society_id"))
            ]
        elif table in (
            "society_members",
            "society_claims",
            "society_followers",
            "forum_event_rsvps",
            "event_saves",
            "notifications",
            "event_checkins",
            "event_feedback",
            "location_requests",
            "location_shared_locations",
        ) and not service:
            if table == "location_requests":
                rows = [
                    row
                    for row in rows
                    if str(row.get("requester_id", "")).lower() == my_id
                    or str(row.get("target_id", "")).lower() == my_id
                ]
            elif table == "location_shared_locations":
                rows = [
                    row
                    for row in rows
                    if str(row.get("requester_id", "")).lower() == my_id
                    or str(row.get("target_id", "")).lower() == my_id
                ]
            else:
                rows = [
                    row
                    for row in rows
                    if str(row.get("user_id", "")).lower() == my_id
                ]
        elif table == "event_checkin_codes" and not service:
            rows = [
                row
                for row in rows
                if self._can_manage_event(
                    self._find_topic(row.get("topic_id")), my_id
                )
            ]
        elif table == "admin_audit_log" and not service:
            raise ApiError(
                "forbidden",
                "You do not have permission to perform this action.",
                403,
            )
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
        rpc_path = _table(path)
        rpc_handlers = {
            "rpc/forum_event_rsvp_summaries": self._rpc_forum_event_rsvp_summaries,
            "rpc/set_event_rsvp": self._rpc_set_event_rsvp,
            "rpc/clear_event_rsvp": self._rpc_clear_event_rsvp,
            "rpc/event_attendees": self._rpc_event_attendees,
            "rpc/society_follow_summaries": self._rpc_society_follow_summaries,
            "rpc/set_society_follow": self._rpc_set_society_follow,
            "rpc/event_save_summaries": self._rpc_event_save_summaries,
            "rpc/set_event_save": self._rpc_set_event_save,
            "rpc/generate_event_reminders": self._rpc_generate_event_reminders,
            "rpc/record_topic_view": self._rpc_record_topic_view,
            "rpc/get_event_checkin_code": self._rpc_get_event_checkin_code,
            "rpc/check_in_event": self._rpc_check_in_event,
            "rpc/event_checkin_summaries": self._rpc_event_checkin_summaries,
            "rpc/set_event_feedback": self._rpc_set_event_feedback,
            "rpc/event_feedback_summaries": self._rpc_event_feedback_summaries,
            "rpc/event_feedback_list": self._rpc_event_feedback_list,
            "rpc/society_analytics": self._rpc_society_analytics,
        }
        if rpc_path in rpc_handlers:
            return rpc_handlers[rpc_path](payload)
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
        service = self._is_service()
        my_id = self._current_user_id()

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
            payloads = payload if isinstance(payload, list) else [payload]
            created_rows = []
            for item in payloads:
                if not isinstance(item, dict):
                    raise ApiError(
                        "validation_error", "Validation failed.", 422
                    )
                if not service:
                    if str(item.get("author_id", "")).lower() != my_id:
                        raise ApiError(
                            "forbidden",
                            "You do not have permission to perform this action.",
                            403,
                        )
                    if item.get("status", "published") not in ("draft", "published"):
                        raise ApiError(
                            "forbidden",
                            "You do not have permission to perform this action.",
                            403,
                        )
                    starts = _parse_dt(item.get("starts_at"))
                    ends = _parse_dt(item.get("ends_at"))
                    now = datetime.now(timezone.utc)
                    if starts is None or ends is None or ends <= starts or ends <= now:
                        raise ApiError(
                            "forbidden",
                            "You do not have permission to perform this action.",
                            403,
                        )
                    if item.get("society_id"):
                        if not self._is_society_manager(
                            my_id, item.get("society_id")
                        ):
                            raise ApiError(
                                "forbidden",
                                "You do not have permission to perform this action.",
                                403,
                            )
                    else:
                        profile = self.db.find_profile(my_id)
                        if profile is None or not profile.get("is_verified"):
                            raise ApiError(
                                "forbidden",
                                "You do not have permission to perform this action.",
                                403,
                            )
                row = {
                    "id": self.db.new_id(),
                    "author_id": item.get("author_id"),
                    "event_name": item.get("event_name"),
                    "description": item.get("description"),
                    "host": item.get("host"),
                    "society": item.get("society"),
                    "society_id": item.get("society_id"),
                    "location_name": item.get("location_name"),
                    "location_lat": item.get("location_lat"),
                    "location_lng": item.get("location_lng"),
                    "location_place_id": item.get("location_place_id"),
                    "starts_at": item.get("starts_at"),
                    "ends_at": item.get("ends_at"),
                    "all_day": bool(item.get("all_day", False)),
                    "timezone": item.get("timezone") or "Asia/Kolkata",
                    "status": item.get("status") or "published",
                    "cancelled_reason": item.get("cancelled_reason"),
                    "rescheduled_from": item.get("rescheduled_from"),
                    "pinned_update": item.get("pinned_update"),
                    "capacity": item.get("capacity"),
                    "waitlist_enabled": bool(item.get("waitlist_enabled", False)),
                    "view_count": 0,
                    "series_id": item.get("series_id"),
                    "series_index": int(item.get("series_index") or 0),
                    "created_at": self.db.next_timestamp(),
                    "updated_at": self.db.next_timestamp(),
                }
                self.db.topics.append(row)
                self._fire_new_event_notifications(row)
                created_rows.append(row)
            if representations:
                return [copy.deepcopy(row) for row in created_rows]
            return None

        if table == "societies":
            if not service:
                raise ApiError(
                    "forbidden",
                    "You do not have permission to perform this action.",
                    403,
                )
            for existing in self.db.societies:
                if existing.get("slug") == payload.get("slug"):
                    raise ApiError("conflict", "Resource already exists.", 409)
            row = {
                "id": self.db.new_id(),
                "name": payload.get("name"),
                "slug": payload.get("slug"),
                "description": payload.get("description"),
                "logo_url": payload.get("logo_url"),
                "contact_email": payload.get("contact_email"),
                "website_url": payload.get("website_url"),
                "instagram_url": payload.get("instagram_url"),
                "linkedin_url": payload.get("linkedin_url"),
                "verified_at": payload.get("verified_at"),
                "created_by": payload.get("created_by"),
                "created_at": payload.get("created_at") or self.db.next_timestamp(),
                "updated_at": payload.get("updated_at") or self.db.next_timestamp(),
            }
            self.db.societies.append(row)
            return [copy.deepcopy(row)] if representations else None

        if table == "society_claims":
            if not service:
                if str(payload.get("user_id", "")).lower() != my_id:
                    raise ApiError(
                        "forbidden",
                        "You do not have permission to perform this action.",
                        403,
                    )
                payload["status"] = "pending"
            for existing in self.db.society_claims:
                if (
                    existing.get("status") == "pending"
                    and payload.get("status") == "pending"
                    and str(existing.get("society_id")).lower()
                    == str(payload.get("society_id")).lower()
                    and str(existing.get("user_id")).lower()
                    == str(payload.get("user_id")).lower()
                ):
                    raise ApiError("conflict", "Resource already exists.", 409)
            row = {
                "id": self.db.new_id(),
                "society_id": payload.get("society_id"),
                "user_id": payload.get("user_id"),
                "message": payload.get("message"),
                "status": payload.get("status") or "pending",
                "created_at": payload.get("created_at") or self.db.next_timestamp(),
                "reviewed_at": payload.get("reviewed_at"),
                "reviewed_by": payload.get("reviewed_by"),
            }
            self.db.society_claims.append(row)
            return [copy.deepcopy(row)] if representations else None

        if table == "society_members":
            if not service:
                raise ApiError(
                    "forbidden",
                    "You do not have permission to perform this action.",
                    403,
                )
            for existing in self.db.society_members:
                if (
                    str(existing.get("society_id")).lower()
                    == str(payload.get("society_id")).lower()
                    and str(existing.get("user_id")).lower()
                    == str(payload.get("user_id")).lower()
                ):
                    raise ApiError("conflict", "Resource already exists.", 409)
            row = {
                "society_id": payload.get("society_id"),
                "user_id": payload.get("user_id"),
                "role": payload.get("role"),
                "created_at": payload.get("created_at") or self.db.next_timestamp(),
            }
            self.db.society_members.append(row)
            return [copy.deepcopy(row)] if representations else None

        if table == "society_followers":
            if not service:
                raise ApiError(
                    "forbidden",
                    "You do not have permission to perform this action.",
                    403,
                )
            row = {
                "society_id": payload.get("society_id"),
                "user_id": payload.get("user_id"),
                "created_at": payload.get("created_at") or self.db.next_timestamp(),
            }
            self.db.society_followers.append(row)
            return [copy.deepcopy(row)] if representations else None

        if table == "forum_event_rsvps":
            if not service:
                raise ApiError(
                    "forbidden",
                    "You do not have permission to perform this action.",
                    403,
                )
            row = {
                "topic_id": payload.get("topic_id"),
                "user_id": payload.get("user_id"),
                "status": payload.get("status"),
                "waitlisted": bool(payload.get("waitlisted", False)),
                "created_at": payload.get("created_at") or self.db.next_timestamp(),
                "updated_at": payload.get("updated_at") or self.db.next_timestamp(),
            }
            self.db.rsvps.append(row)
            return [copy.deepcopy(row)] if representations else None

        if table == "admin_audit_log":
            if not service:
                raise ApiError(
                    "forbidden",
                    "You do not have permission to perform this action.",
                    403,
                )
            next_id = max(
                [int(row.get("id") or 0) for row in self.db.admin_audit_log]
                or [0]
            ) + 1
            row = {
                "id": next_id,
                "admin_id": payload.get("admin_id"),
                "target_user_id": payload.get("target_user_id"),
                "action": payload.get("action"),
                "details": copy.deepcopy(payload.get("details") or {}),
                "created_at": payload.get("created_at") or self.db.next_timestamp(),
            }
            self.db.admin_audit_log.append(row)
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

        if table == "event_cohosts":
            topic = self._find_topic(payload.get("topic_id"))
            if topic is None:
                raise ApiError("topic_not_found", "Topic not found.", 404)
            if not service and not self._is_society_manager(
                my_id, topic.get("society_id")
            ):
                raise ApiError(
                    "forbidden",
                    "You do not have permission to perform this action.",
                    403,
                )
            target_id = str(payload.get("society_id")).lower()
            if topic.get("society_id") is None:
                raise ApiError(
                    "cohost_invalid", "This society cannot be added as a co-host.", 409
                )
            if target_id == str(topic.get("society_id")).lower():
                raise ApiError(
                    "cohost_invalid", "This society cannot be added as a co-host.", 409
                )
            existing = [
                row
                for row in self.db.event_cohosts
                if str(row.get("topic_id")).lower() == str(topic.get("id")).lower()
            ]
            if any(str(row.get("society_id")).lower() == target_id for row in existing):
                raise ApiError(
                    "cohost_invalid", "This society cannot be added as a co-host.", 409
                )
            if len(existing) >= 5:
                raise ApiError(
                    "cohost_invalid", "This society cannot be added as a co-host.", 409
                )
            row = {
                "topic_id": topic.get("id"),
                "society_id": payload.get("society_id"),
                "added_by": payload.get("added_by") or my_id,
                "created_at": self.db.next_timestamp(),
            }
            self.db.event_cohosts.append(row)
            return [copy.deepcopy(row)] if representations else None

        if table == "event_media":
            topic = self._find_topic(payload.get("topic_id"))
            if topic is None:
                raise ApiError("topic_not_found", "Topic not found.", 404)
            if not service and not self._can_manage_event(topic, my_id):
                raise ApiError(
                    "forbidden",
                    "You do not have permission to perform this action.",
                    403,
                )
            row = {
                "id": self.db.new_id(),
                "topic_id": topic.get("id"),
                "storage_path": payload.get("storage_path"),
                "is_cover": bool(payload.get("is_cover", False)),
                "position": int(payload.get("position") or 0),
                "created_by": payload.get("created_by") or my_id,
                "created_at": self.db.next_timestamp(),
            }
            self.db.event_media.append(row)
            return [copy.deepcopy(row)] if representations else None

        raise ApiError("not_found", "Resource not found.", 404)

    def patch(self, path, payload=None, params=None, headers=None):
        table = _table(path)
        store = _store(self.db, table)
        if table == "profiles":
            self.db.profile_patch_payloads.append(copy.deepcopy(payload or {}))
        rows = _filter_rows(store, params)
        service = self._is_service()
        my_id = self._current_user_id()
        updated = []
        now = datetime.now(timezone.utc)
        for row in rows:
            previous = copy.deepcopy(row)
            if not service:
                if table == "forum_topics":
                    if not self._can_manage_event(row, my_id):
                        continue
                    candidate = {**row, **copy.deepcopy(payload or {})}
                    if not self._can_manage_event(candidate, my_id):
                        continue
                    ends = _parse_dt(candidate.get("ends_at"))
                    if (
                        candidate.get("status") not in ("cancelled", "completed")
                        and (ends is None or ends <= now)
                    ):
                        continue
                elif table == "event_media":
                    topic = self._find_topic(row.get("topic_id"))
                    if not self._can_manage_event(topic, my_id):
                        continue
                elif table == "notifications":
                    if str(row.get("user_id", "")).lower() != my_id:
                        continue
                    if set((payload or {}).keys()) - {"read_at"}:
                        continue
                elif table == "location_requests":
                    if (
                        str(row.get("target_id", "")).lower() != my_id
                        or row.get("status") != "pending"
                    ):
                        continue
                elif table in (
                    "societies",
                    "society_members",
                    "society_claims",
                    "society_followers",
                    "forum_event_rsvps",
                    "event_saves",
                    "event_cohosts",
                    "event_checkin_codes",
                    "event_checkins",
                    "event_feedback",
                    "admin_audit_log",
                ):
                    continue
            row.update(copy.deepcopy(payload or {}))
            if table in (
                "profiles",
                "forum_topics",
                "societies",
                "forum_event_rsvps",
            ):
                # Emulates the database updated_at trigger.
                row["updated_at"] = self.db.next_timestamp()
            if table == "forum_topics":
                old_start = _parse_dt(previous.get("starts_at"))
                new_start = _parse_dt(row.get("starts_at"))
                old_status = previous.get("status")
                new_status = row.get("status")
                schedule_changed = old_start != new_start
                status_changed = old_status != new_status
                if (
                    schedule_changed
                    and old_status in ("published", "rescheduled")
                    and new_status in ("published", "rescheduled")
                ):
                    self._fire_lifecycle_notifications(row, "event_rescheduled")
                if status_changed and new_status == "cancelled":
                    self._fire_lifecycle_notifications(row, "event_cancelled")
                if (
                    status_changed
                    and new_status == "published"
                    and old_status != "published"
                ):
                    self._fire_new_event_notifications(row)
            if table == "location_requests" and (payload or {}).get("status") in (
                "approved",
                "denied",
            ):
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
        service = self._is_service()
        my_id = self._current_user_id()
        if table == "forum_reactions":
            # RLS: callers can only delete their own reaction rows.
            matched = [
                row
                for row in matched
                if str(row.get("user_id", "")).lower() == my_id
            ]
        elif table == "forum_topics" and not service:
            matched = [
                row
                for row in matched
                if str(row.get("author_id", "")).lower() == my_id
            ]
        elif table == "event_media" and not service:
            matched = [
                row
                for row in matched
                if self._can_manage_event(
                    self._find_topic(row.get("topic_id")), my_id
                )
            ]
        elif table == "event_cohosts" and not service:
            matched = [
                row
                for row in matched
                if (
                    (topic := self._find_topic(row.get("topic_id"))) is not None
                    and self._is_society_manager(my_id, topic.get("society_id"))
                )
            ]
        elif table in (
            "societies",
            "society_members",
            "society_claims",
            "society_followers",
            "event_saves",
            "notifications",
            "event_checkin_codes",
            "event_checkins",
            "event_feedback",
            "admin_audit_log",
        ) and not service:
            matched = []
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
            self.db.rsvps[:] = [
                rsvp
                for rsvp in self.db.rsvps
                if str(rsvp.get("topic_id")) not in removed_topic_ids
            ]
            self.db.event_saves[:] = [
                save
                for save in self.db.event_saves
                if str(save.get("topic_id")) not in removed_topic_ids
            ]
            self.db.notifications[:] = [
                item
                for item in self.db.notifications
                if str(item.get("topic_id")) not in removed_topic_ids
            ]
            self.db.event_media[:] = [
                item
                for item in self.db.event_media
                if str(item.get("topic_id")) not in removed_topic_ids
            ]
            self.db.event_cohosts[:] = [
                item
                for item in self.db.event_cohosts
                if str(item.get("topic_id")) not in removed_topic_ids
            ]
            self.db.event_checkin_codes[:] = [
                item
                for item in self.db.event_checkin_codes
                if str(item.get("topic_id")) not in removed_topic_ids
            ]
            self.db.event_checkins[:] = [
                item
                for item in self.db.event_checkins
                if str(item.get("topic_id")) not in removed_topic_ids
            ]
            self.db.event_feedback[:] = [
                item
                for item in self.db.event_feedback
                if str(item.get("topic_id")) not in removed_topic_ids
            ]

        prefer = str(_header(headers, "Prefer") or "")
        if "return=representation" in prefer:
            return [copy.deepcopy(row) for row in matched]
        return None


class FakeStorageClient:
    """In-memory stand-in for app.storage.StorageClient (no network)."""

    def __init__(self, db: FakeDB, secret_key: str = ADMIN_SECRET_KEY):
        self.db = db
        self.secret_key = secret_key
        self.db.storage_tokens.append(secret_key)

    def close(self):
        pass

    def upload(self, bucket, path, data, content_type):
        if self.db.simulate_storage_failure:
            raise ApiError("internal_error", "An unexpected error occurred.", 500)
        self.db.storage_uploads.append(
            {
                "bucket": bucket,
                "path": path,
                "size": len(data),
                "content_type": content_type,
                "data": data,
            }
        )

    def remove(self, bucket, paths):
        for path in paths or []:
            if path is not None:
                self.db.storage_removed.append({"bucket": bucket, "path": path})
        return True

    def sign_urls(self, bucket, paths, expires_in=3600):
        if self.db.simulate_signed_url_failure:
            return {}
        signed = {}
        for path in paths or []:
            if not isinstance(path, str) or not path:
                continue
            signed[path] = f"https://storage.test/{bucket}/{path}?token=signed"
        return signed

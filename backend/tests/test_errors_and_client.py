import pytest
import requests

from app import create_app
from app.config import (
    DEFAULT_WEB_ORIGIN,
    normalize_web_origin,
    normalize_web_origins,
    resolve_web_origins,
)
from app.errors import ApiError
from app.extensions import limiter
from app.supabase import SupabaseClient
from tests.fakes import FakeClient, FakeDB, TOKEN_A, TOPIC_A_ID, auth, fake_verify_token


# --- JSON error envelopes -------------------------------------------------


def test_unknown_route_returns_json_404(client):
    response = client.get("/api/does-not-exist")
    assert response.status_code == 404
    body = response.get_json()
    assert body["error"]["code"] == "not_found"
    assert isinstance(body["error"]["message"], str)


def test_method_not_allowed_returns_json_405(client):
    response = client.post("/api/health")
    assert response.status_code == 405
    body = response.get_json()
    assert body["error"]["code"] == "method_not_allowed"


def test_malformed_json_returns_400_envelope(client):
    response = client.patch(
        "/api/me",
        headers={**auth(TOKEN_A), "Content-Type": "application/json"},
        data="{broken",
    )
    assert response.status_code == 400
    body = response.get_json()
    assert body["error"]["code"] == "bad_request"


def test_non_object_json_returns_400_envelope(client):
    response = client.patch(
        "/api/me", headers=auth(TOKEN_A), json=["not", "an", "object"]
    )
    assert response.status_code == 400
    assert response.get_json()["error"]["code"] == "bad_request"


def test_validation_error_includes_first_message(client):
    response = client.post(
        "/api/forum/topics",
        headers=auth(TOKEN_A),
        json={"event_name": "x"},
    )
    assert response.status_code == 422
    error = response.get_json()["error"]
    assert error["code"] == "validation_error"
    assert isinstance(error["message"], str) and error["message"]


def test_unexpected_exception_returns_generic_500(app, client):
    def exploding_factory(token):
        raise RuntimeError("database password is hunter2")

    app.config["SUPABASE_CLIENT_FACTORY"] = exploding_factory
    response = client.get("/api/me", headers=auth(TOKEN_A))
    assert response.status_code == 500
    body = response.get_json()
    assert body["error"]["code"] == "internal_error"
    assert "hunter2" not in response.get_data(as_text=True)
    assert "RuntimeError" not in response.get_data(as_text=True)


def test_missing_supabase_config_returns_500_without_network_testing():
    db = FakeDB()
    app = create_app(
        {
            "TESTING": True,
            "SUPABASE_URL": "",
            "SUPABASE_PUBLISHABLE_KEY": "",
            "VERIFY_TOKEN": fake_verify_token,
            "RATELIMIT_ENABLED": False,
        }
    )
    # No fake factory: config is empty, so get_client must fail before any request.
    response = app.test_client().get(
        "/api/me",
        headers={**auth(TOKEN_A), "Authorization": f"Bearer {TOKEN_A}"},
    )
    assert response.status_code == 500
    assert response.get_json()["error"]["code"] == "internal_error"
    assert db.profiles  # sanity: unrelated fake db untouched


# --- CORS -----------------------------------------------------------------


def test_cors_preflight_allows_configured_origin_and_authorization(client):
    response = client.options(
        "/api/me",
        headers={
            "Origin": "http://localhost:3000",
            "Access-Control-Request-Method": "GET",
            "Access-Control-Request-Headers": "Authorization",
        },
    )
    assert response.status_code in (200, 204)
    assert response.headers.get("Access-Control-Allow-Origin") == "http://localhost:3000"
    allow_headers = response.headers.get("Access-Control-Allow-Headers", "")
    assert "Authorization" in allow_headers


def test_cors_rejects_other_origin(client):
    response = client.get(
        "/api/health", headers={"Origin": "http://evil.example"}
    )
    assert response.headers.get("Access-Control-Allow-Origin") is None


def _make_origin_app(web_origin):
    return create_app(
        {
            "TESTING": True,
            "SUPABASE_URL": "https://test-project.supabase.co",
            "SUPABASE_PUBLISHABLE_KEY": "sb_publishable_test",
            "WEB_ORIGIN": web_origin,
            "RATELIMIT_ENABLED": False,
        }
    )


def test_web_origin_trailing_slash_is_normalized():
    app = _make_origin_app("http://localhost:3000/")
    assert app.config["WEB_ORIGIN"] == "http://localhost:3000"
    response = app.test_client().options(
        "/api/me",
        headers={
            "Origin": "http://localhost:3000",
            "Access-Control-Request-Method": "GET",
            "Access-Control-Request-Headers": "Authorization",
        },
    )
    assert response.headers.get("Access-Control-Allow-Origin") == "http://localhost:3000"


@pytest.mark.parametrize("value", ["*", "", "   ", "https://*"])
def test_web_origin_wildcard_or_empty_falls_back_to_localhost(value):
    app = _make_origin_app(value)
    assert app.config["WEB_ORIGIN"] == "http://localhost:3000"
    test_client = app.test_client()
    preflight = test_client.options(
        "/api/me",
        headers={
            "Origin": "http://localhost:3000",
            "Access-Control-Request-Method": "GET",
            "Access-Control-Request-Headers": "Authorization",
        },
    )
    assert preflight.headers.get("Access-Control-Allow-Origin") == "http://localhost:3000"
    evil = test_client.get("/api/health", headers={"Origin": "http://evil.example"})
    assert evil.headers.get("Access-Control-Allow-Origin") is None


@pytest.fixture(autouse=True)
def _clear_vercel_environment(monkeypatch):
    for name in (
        "VERCEL",
        "VERCEL_PROJECT_PRODUCTION_URL",
        "VERCEL_BRANCH_URL",
        "VERCEL_URL",
    ):
        monkeypatch.delenv(name, raising=False)


def _preflight_allow_origin(test_client, origin):
    response = test_client.options(
        "/api/me",
        headers={
            "Origin": origin,
            "Access-Control-Request-Method": "GET",
            "Access-Control-Request-Headers": "Authorization",
        },
    )
    assert response.status_code in (200, 204)
    return response.headers.get("Access-Control-Allow-Origin")


def test_web_origin_comma_separated_allows_each_and_rejects_other():
    app = _make_origin_app(
        "http://localhost:3000, https://campus-heat-map.vercel.app"
    )
    assert app.config["WEB_ORIGINS"] == [
        "http://localhost:3000",
        "https://campus-heat-map.vercel.app",
    ]
    assert app.config["WEB_ORIGIN"] == "http://localhost:3000"
    test_client = app.test_client()
    for origin in (
        "http://localhost:3000",
        "https://campus-heat-map.vercel.app",
    ):
        assert _preflight_allow_origin(test_client, origin) == origin
    evil = test_client.get("/api/health", headers={"Origin": "http://evil.example"})
    assert evil.headers.get("Access-Control-Allow-Origin") is None


def test_normalize_web_origins_strips_whitespace_trailing_slash_and_dedupes():
    assert normalize_web_origins(
        "  http://localhost:3000/ , https://campus-heat-map.vercel.app/ , "
        "http://localhost:3000 "
    ) == ["http://localhost:3000", "https://campus-heat-map.vercel.app"]
    assert normalize_web_origins(
        [
            " https://campus-heat-map.vercel.app/ ",
            "https://campus-heat-map.vercel.app",
            "http://localhost:3000/",
        ]
    ) == ["https://campus-heat-map.vercel.app", "http://localhost:3000"]
    assert (
        normalize_web_origin("http://localhost:3000/, https://example.com")
        == "http://localhost:3000"
    )


def test_normalize_web_origins_drops_wildcards_and_malformed_entries():
    value = (
        "https://*, http://localhost:3000, not-a-url, "
        "https://example.com/path, https://user:pass@example.com, "
        "https://example.com?x=1, https://example.com#frag, "
        "ftp://example.com, https://exa mple.com, https://example.com:99999, "
        "https://exa\tmple.com"
    )
    assert normalize_web_origins(value) == ["http://localhost:3000"]
    assert normalize_web_origins(
        "https://*, not-a-url, ftp://example.com, https://example.com/path"
    ) == [DEFAULT_WEB_ORIGIN]


@pytest.mark.parametrize(
    "rejected",
    [
        "http://[::1]:3000",
        "https://[2001:db8::1]",
        "https://exa(m)ple.com",
        "https://exa)mple.com",
        "https://exa\\mple.com",
        "https://exa[m]ple.com",
        "https://exa^mple.com",
        "https://exa$mple.com",
        "https://exa+ple.com",
        "https://exa|ple.com",
        "https://exa_ple.com",
        "https://exa{m}ple.com",
        "https://-example.com",
        "https://example-.com",
        "https://example..com",
        "https://example.com.",
    ],
)
def test_normalize_web_origins_rejects_non_literal_hosts(rejected):
    assert normalize_web_origins(rejected) == [DEFAULT_WEB_ORIGIN]


@pytest.mark.parametrize(
    ("value", "expected"),
    [
        ("http://localhost:3000", "http://localhost:3000"),
        (
            "https://campus-heat-map.vercel.app",
            "https://campus-heat-map.vercel.app",
        ),
        ("HTTPS://Campus-Heat-Map.Vercel.App", "https://campus-heat-map.vercel.app"),
        ("http://127.0.0.1:3000", "http://127.0.0.1:3000"),
        ("http://10.0.0.5", "http://10.0.0.5"),
        ("http://localhost:80", "http://localhost"),
        ("https://campus-heat-map.vercel.app:443", "https://campus-heat-map.vercel.app"),
        ("http://localhost:3000/", "http://localhost:3000"),
        (
            "https://campus-heat-map.vercel.app:8443",
            "https://campus-heat-map.vercel.app:8443",
        ),
    ],
)
def test_normalize_web_origins_accepts_literal_hosts_and_drops_default_port(
    value, expected
):
    assert normalize_web_origins(value) == [expected]


def test_non_literal_origins_never_reach_flask_cors():
    app = _make_origin_app(
        "http://[::1]:3000, https://exa(m)ple.com, https://exa\\mple.com, "
        "https://campus-heat-map.vercel.app:443, http://127.0.0.1:3000"
    )
    assert app.config["WEB_ORIGINS"] == [
        "https://campus-heat-map.vercel.app",
        "http://127.0.0.1:3000",
    ]
    assert app.config["WEB_ORIGIN"] == "https://campus-heat-map.vercel.app"
    test_client = app.test_client()
    for origin in app.config["WEB_ORIGINS"]:
        assert _preflight_allow_origin(test_client, origin) == origin
    for rejected in (
        "http://[::1]:3000",
        "https://exa(m)ple.com",
        "https://exa\\mple.com",
        "https://campus-heat-map.vercel.app:443",
    ):
        response = test_client.get("/api/health", headers={"Origin": rejected})
        assert response.headers.get("Access-Control-Allow-Origin") is None


def test_vercel_env_origins_reject_non_literal_hosts():
    assert resolve_web_origins(
        "http://localhost:3000",
        environ={
            "VERCEL": "1",
            "VERCEL_PROJECT_PRODUCTION_URL": "[::1]:3000",
            "VERCEL_BRANCH_URL": "exa(m)ple.vercel.app",
            "VERCEL_URL": "exa\\mple.vercel.app",
        },
    ) == ["http://localhost:3000"]
    assert resolve_web_origins(
        "http://localhost:3000",
        environ={
            "VERCEL": "1",
            "VERCEL_PROJECT_PRODUCTION_URL": "campus-heat-map.vercel.app",
            "VERCEL_URL": "preview-abc123.vercel.app:443",
        },
    ) == [
        "http://localhost:3000",
        "https://campus-heat-map.vercel.app",
        "https://preview-abc123.vercel.app",
    ]


def test_mixed_valid_and_invalid_web_origins_keeps_only_valid():
    app = _make_origin_app(
        "https://*, https://campus-heat-map.vercel.app, not-a-url"
    )
    assert app.config["WEB_ORIGINS"] == ["https://campus-heat-map.vercel.app"]
    test_client = app.test_client()
    assert (
        _preflight_allow_origin(test_client, "https://campus-heat-map.vercel.app")
        == "https://campus-heat-map.vercel.app"
    )
    for rejected in (
        "http://localhost:3000",
        "https://evil.example",
        "https://anything.vercel.app",
    ):
        response = test_client.get(
            "/api/health", headers={"Origin": rejected}
        )
        assert response.headers.get("Access-Control-Allow-Origin") is None


def test_vercel_env_origins_are_added_when_vercel_is_truthy(monkeypatch):
    monkeypatch.setenv("VERCEL", "1")
    monkeypatch.setenv(
        "VERCEL_PROJECT_PRODUCTION_URL", "campus-heat-map.vercel.app"
    )
    monkeypatch.setenv("VERCEL_BRANCH_URL", "git-jivesh-campus.vercel.app")
    monkeypatch.setenv("VERCEL_URL", "abc123-campus.vercel.app")
    app = create_app(
        {
            "TESTING": True,
            "SUPABASE_URL": "https://test-project.supabase.co",
            "SUPABASE_PUBLISHABLE_KEY": "sb_publishable_test",
            # A mistaken local origin on Vercel must not remove Vercel hosts.
            "WEB_ORIGIN": "http://localhost:3000",
            "RATELIMIT_ENABLED": False,
        }
    )
    expected = [
        "http://localhost:3000",
        "https://campus-heat-map.vercel.app",
        "https://git-jivesh-campus.vercel.app",
        "https://abc123-campus.vercel.app",
    ]
    assert app.config["WEB_ORIGINS"] == expected
    assert app.config["WEB_ORIGIN"] == "http://localhost:3000"
    test_client = app.test_client()
    for origin in expected:
        assert _preflight_allow_origin(test_client, origin) == origin
    evil = test_client.get(
        "/api/health", headers={"Origin": "https://evil.example"}
    )
    assert evil.headers.get("Access-Control-Allow-Origin") is None


def test_resolve_web_origins_dedupes_and_rejects_invalid_vercel_values():
    origins = resolve_web_origins(
        "https://campus-heat-map.vercel.app, http://localhost:3000",
        environ={
            "VERCEL": "1",
            "VERCEL_PROJECT_PRODUCTION_URL": "https://campus-heat-map.vercel.app",
            "VERCEL_BRANCH_URL": "*.vercel.app",
            "VERCEL_URL": "http://insecure.vercel.app",
        },
    )
    assert origins == [
        "https://campus-heat-map.vercel.app",
        "http://localhost:3000",
    ]

    assert resolve_web_origins(
        "http://localhost:3000",
        environ={
            "VERCEL": "1",
            "VERCEL_PROJECT_PRODUCTION_URL": "campus-heat-map.vercel.app/path",
            "VERCEL_BRANCH_URL": "https://evil.example@campus.vercel.app",
            "VERCEL_URL": " https://preview-abc.vercel.app/ ",
        },
    ) == ["http://localhost:3000", "https://preview-abc.vercel.app"]

    assert resolve_web_origins(
        "http://localhost:3000",
        environ={
            "VERCEL": "1",
            "VERCEL_URL": "*.vercel.app",
        },
    ) == ["http://localhost:3000"]


@pytest.mark.parametrize("vercel_value", [None, "", "0", "false"])
def test_vercel_unset_adds_no_vercel_origins(monkeypatch, vercel_value):
    if vercel_value is not None:
        monkeypatch.setenv("VERCEL", vercel_value)
    monkeypatch.setenv(
        "VERCEL_PROJECT_PRODUCTION_URL", "campus-heat-map.vercel.app"
    )
    monkeypatch.setenv("VERCEL_URL", "abc123-campus.vercel.app")
    assert resolve_web_origins("http://localhost:3000") == [
        "http://localhost:3000"
    ]
    app = _make_origin_app("http://localhost:3000")
    assert app.config["WEB_ORIGINS"] == ["http://localhost:3000"]
    test_client = app.test_client()
    response = test_client.get(
        "/api/health",
        headers={"Origin": "https://abc123-campus.vercel.app"},
    )
    assert response.headers.get("Access-Control-Allow-Origin") is None


# --- Rate limiting --------------------------------------------------------


def test_rate_limit_returns_json_429_envelope():
    db = FakeDB()
    app = create_app(
        {
            "TESTING": True,
            "SUPABASE_URL": "https://test-project.supabase.co",
            "SUPABASE_PUBLISHABLE_KEY": "sb_publishable_test",
            "WEB_ORIGIN": "http://localhost:3000",
            "RATELIMIT_ENABLED": True,
            "VERIFY_TOKEN": fake_verify_token,
            "SUPABASE_CLIENT_FACTORY": lambda token: FakeClient(db, token),
        }
    )
    client = app.test_client()
    last = None
    try:
        for _ in range(31):
            last = client.patch(
                "/api/me", headers=auth(TOKEN_A), json={"bio": "x"}
            )
    finally:
        limiter.reset()

    assert last is not None
    assert last.status_code == 429
    assert last.get_json()["error"]["code"] == "rate_limited"


# --- Supabase client error mapping ---------------------------------------


class DummyResponse:
    def __init__(self, status_code, payload=None, headers=None, content=b"{}"):
        self.status_code = status_code
        self._payload = payload
        self.headers = headers or {}
        if payload is None:
            self.content = b""
        elif isinstance(payload, bytes):
            self.content = payload
        else:
            self.content = content

    def json(self):
        if isinstance(self._payload, Exception):
            raise self._payload
        return self._payload


class DummySession:
    def __init__(self, response=None, exc=None):
        self.response = response
        self.exc = exc
        self.headers = {}
        self.calls = []

    def request(self, method, url, **kwargs):
        self.calls.append((method, url, kwargs))
        if self.exc is not None:
            raise self.exc
        return self.response

    def close(self):
        pass


def make_client(response=None, exc=None):
    session = DummySession(response=response, exc=exc)
    client = SupabaseClient(
        "https://test-project.supabase.co/",
        "sb_publishable_test",
        "user-access-token",
        timeout=10,
        session=session,
    )
    return client, session


def test_client_sets_headers_and_timeout_without_secret():
    client, session = make_client(DummyResponse(200, {"ok": True}))
    client.get("/profiles")
    method, url, kwargs = session.calls[0]
    assert method == "GET"
    assert url == "https://test-project.supabase.co/rest/v1/profiles"
    assert kwargs["timeout"] == 10
    assert session.headers["apikey"] == "sb_publishable_test"
    assert session.headers["Authorization"] == "Bearer user-access-token"


def test_client_maps_pgrst116_to_not_found():
    client, _ = make_client(
        DummyResponse(406, {"code": "PGRST116", "message": "no rows"})
    )
    try:
        client.get("/profiles", params={"id": "eq.x"})
        assert False, "expected ApiError"
    except ApiError as exc:
        assert exc.status == 404
        assert exc.code == "not_found"
        assert "no rows" not in exc.message


def test_client_maps_rls_42501_to_forbidden():
    client, _ = make_client(
        DummyResponse(403, {"code": "42501", "message": "permission denied"})
    )
    try:
        client.post("/forum_topics", {"x": 1})
        assert False, "expected ApiError"
    except ApiError as exc:
        assert exc.status == 403
        assert exc.code == "forbidden"
        assert "permission denied" not in exc.message


def test_client_maps_401_to_forbidden():
    client, _ = make_client(DummyResponse(401, {"message": "bad jwt"}))
    try:
        client.get("/profiles")
        assert False, "expected ApiError"
    except ApiError as exc:
        assert exc.status == 403
        assert exc.code == "forbidden"


def test_client_maps_404_to_not_found():
    client, _ = make_client(DummyResponse(404, {}))
    try:
        client.delete("/forum_topics", params={"id": f"eq.{TOPIC_A_ID}"})
        assert False, "expected ApiError"
    except ApiError as exc:
        assert exc.status == 404
        assert exc.code == "not_found"


def test_client_maps_500_without_leaking_details():
    client, _ = make_client(
        DummyResponse(500, {"message": "relation does not exist"})
    )
    try:
        client.get("/profiles")
        assert False, "expected ApiError"
    except ApiError as exc:
        assert exc.status == 500
        assert exc.code == "internal_error"
        assert "relation" not in exc.message


def test_client_timeout_maps_to_internal_error():
    client, _ = make_client(exc=requests.Timeout("timed out"))
    try:
        client.get("/profiles")
        assert False, "expected ApiError"
    except ApiError as exc:
        assert exc.status == 500
        assert exc.code == "internal_error"
        assert "timed out" not in exc.message


def test_client_handles_416_range_as_empty_page():
    client, _ = make_client(
        DummyResponse(416, None, headers={"Content-Range": "*/5"})
    )
    data, headers = client.get(
        "/forum_topics", headers={"Range": "20-39"}, with_headers=True
    )
    assert data == []
    assert headers["Content-Range"] == "*/5"

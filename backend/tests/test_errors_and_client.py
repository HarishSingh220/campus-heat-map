import pytest
import requests

from app import create_app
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

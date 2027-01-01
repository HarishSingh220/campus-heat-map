import jwt
import pytest

from tests.fakes import TOKEN_A, USER_A_ID, auth


def valid_claims(**overrides):
    claims = {
        "sub": USER_A_ID,
        "email": "alice@campus.edu",
        "aud": "authenticated",
        "iss": "https://test-project.supabase.co/auth/v1",
        "exp": 4102444800,
        "role": "authenticated",
        "is_anonymous": False,
        "app_metadata": {"provider": "github", "providers": ["github"]},
    }
    claims.update(overrides)
    return claims


def test_health_is_public(client):
    response = client.get("/api/health")
    assert response.status_code == 200
    assert response.get_json() == {"status": "ok"}


def test_invalid_token_is_rejected(client):
    response = client.get(
        "/api/me", headers={"Authorization": "Bearer not-a-real-token"}
    )
    assert response.status_code == 401
    body = response.get_json()
    assert body["error"]["code"] == "unauthorized"
    assert isinstance(body["error"]["message"], str)


def test_missing_bearer_scheme_is_rejected(client):
    response = client.get("/api/me", headers={"Authorization": "Basic abc"})
    assert response.status_code == 401
    assert response.get_json()["error"]["code"] == "unauthorized"


def test_corrupted_jwt_verification_failure_is_401(app, client, monkeypatch):
    def broken_verifier(token):
        raise jwt.InvalidSignatureError("bad signature")

    monkeypatch.setitem(app.config, "VERIFY_TOKEN", broken_verifier)
    response = client.get("/api/me", headers={"Authorization": "Bearer x"})
    assert response.status_code == 401
    assert response.get_json()["error"]["code"] == "unauthorized"


@pytest.mark.parametrize(
    "overrides",
    [
        {"exp": None},
        {"role": "anon"},
        {"role": None},
        {"is_anonymous": True},
        {"sub": "not-a-uuid"},
        {"sub": 12345},
        {"sub": ""},
    ],
)
def test_jwt_claim_hardening_rejects_bad_claims(
    app, client, monkeypatch, overrides
):
    claims = valid_claims()
    for key, value in overrides.items():
        if value is None:
            claims.pop(key, None)
        else:
            claims[key] = value

    monkeypatch.setitem(app.config, "VERIFY_TOKEN", lambda token: claims)
    response = client.get("/api/me", headers={"Authorization": "Bearer x"})
    assert response.status_code == 401
    assert response.get_json()["error"]["code"] == "unauthorized"


def test_missing_required_exp_claim_rejected(app, client, monkeypatch):
    claims = valid_claims()
    claims.pop("exp")

    monkeypatch.setitem(app.config, "VERIFY_TOKEN", lambda token: claims)
    response = client.get("/api/me", headers={"Authorization": "Bearer x"})
    assert response.status_code == 401
    assert response.get_json()["error"]["code"] == "unauthorized"


def test_subject_uuid_is_normalized(app, client, monkeypatch):
    claims = valid_claims(sub=USER_A_ID.upper())
    monkeypatch.setitem(app.config, "VERIFY_TOKEN", lambda token: claims)
    response = client.get("/api/me", headers={"Authorization": "Bearer x"})
    assert response.status_code == 200
    assert response.get_json()["user"]["id"] == USER_A_ID


def test_jwks_connection_error_returns_503(app, client, monkeypatch):
    def unavailable(token):
        raise jwt.PyJWKClientConnectionError("jwks unreachable")

    monkeypatch.setitem(app.config, "VERIFY_TOKEN", unavailable)
    response = client.get("/api/me", headers=auth(TOKEN_A))
    assert response.status_code == 503
    body = response.get_json()
    assert body["error"]["code"] == "auth_unavailable"
    assert body["error"]["message"] == "Authentication service unavailable."

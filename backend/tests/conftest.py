"""Pytest fixtures: an app wired to an in-memory fake PostgREST and fake JWT verifier."""

import pytest
from werkzeug.security import generate_password_hash

from app import create_app
from tests.fakes import (
    ADMIN_SECRET_KEY,
    ADMIN_SESSION_SECRET,
    ADMIN_TEST_EMAIL,
    ADMIN_TEST_PASSWORD,
    FakeClient,
    FakeDB,
    FakeStorageClient,
    fake_verify_token,
)

ADMIN_PASSWORD_HASH = generate_password_hash(ADMIN_TEST_PASSWORD)


@pytest.fixture
def db():
    return FakeDB()


@pytest.fixture
def app(db):
    config = {
        "TESTING": True,
        "SUPABASE_URL": "https://test-project.supabase.co",
        "SUPABASE_PUBLISHABLE_KEY": "sb_publishable_test",
        "SUPABASE_SECRET_KEY": ADMIN_SECRET_KEY,
        "WEB_ORIGIN": "http://localhost:3000",
        "RATELIMIT_ENABLED": False,
        "VERIFY_TOKEN": fake_verify_token,
        "SUPABASE_CLIENT_FACTORY": lambda token: FakeClient(db, token),
        "SUPABASE_ADMIN_CLIENT_FACTORY": lambda token: FakeClient(db, token),
        "SUPABASE_STORAGE_FACTORY": lambda token: FakeStorageClient(db, token),
        "ADMIN_EMAILS": ADMIN_TEST_EMAIL,
        "ADMIN_PASSWORD_HASH": ADMIN_PASSWORD_HASH,
        "ADMIN_SESSION_SECRET": ADMIN_SESSION_SECRET,
        "ADMIN_SESSION_TTL": 900,
    }
    application = create_app(config)
    application.config["FAKE_DB"] = db
    yield application


@pytest.fixture
def client(app):
    return app.test_client()


def auth_header(token: str) -> dict:
    return {"Authorization": f"Bearer {token}"}

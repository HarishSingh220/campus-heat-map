"""Pytest fixtures: an app wired to an in-memory fake PostgREST and fake JWT verifier."""

import pytest

from app import create_app
from tests.fakes import FakeClient, FakeDB, fake_verify_token


@pytest.fixture
def db():
    return FakeDB()


@pytest.fixture
def app(db):
    config = {
        "TESTING": True,
        "SUPABASE_URL": "https://test-project.supabase.co",
        "SUPABASE_PUBLISHABLE_KEY": "sb_publishable_test",
        "WEB_ORIGIN": "http://localhost:3000",
        "RATELIMIT_ENABLED": False,
        "VERIFY_TOKEN": fake_verify_token,
        "SUPABASE_CLIENT_FACTORY": lambda token: FakeClient(db, token),
    }
    application = create_app(config)
    application.config["FAKE_DB"] = db
    yield application


@pytest.fixture
def client(app):
    return app.test_client()


def auth_header(token: str) -> dict:
    return {"Authorization": f"Bearer {token}"}

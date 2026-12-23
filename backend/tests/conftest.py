import os

import pytest
from fastapi.testclient import TestClient

from app.config import Settings
from app.db import Base
from app.main import create_app

# Set TEST_DATABASE_URL to run the whole suite against a real Postgres (CI does this).
DATABASE_URL = os.environ.get("TEST_DATABASE_URL", "sqlite://")


@pytest.fixture
def app():
    application = create_app(Settings(database_url=DATABASE_URL))
    Base.metadata.drop_all(application.state.engine)
    Base.metadata.create_all(application.state.engine)
    yield application
    Base.metadata.drop_all(application.state.engine)
    application.state.engine.dispose()


@pytest.fixture
def client(app):
    with TestClient(app) as test_client:
        yield test_client


@pytest.fixture
def make_task(client):
    def make(title="Write report", **extra):
        response = client.post("/api/tasks", json={"title": title, **extra})
        assert response.status_code == 201, response.text
        return response.json()

    return make

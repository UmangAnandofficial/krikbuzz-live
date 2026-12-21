import pytest
from fastapi.testclient import TestClient

from backend.core.config import Settings
from backend.main import create_app


@pytest.fixture
def config(tmp_path):
    return Settings(
        database=str(tmp_path / "test.db"),
        seed=False,
        simulate=False,
        ai=False,
        redis_url=None,
        admin_email="admin@example.org",
        admin_password="admin-only-test",
    )


@pytest.fixture
def client(config):
    with TestClient(create_app(config)) as session:
        yield session

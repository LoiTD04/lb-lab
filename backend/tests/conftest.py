import pytest
from fastapi.testclient import TestClient
from sqlalchemy.orm import sessionmaker

from app.core.config import get_settings
from app.core.db import Base, get_db, make_engine
from app.main import app


def artifacts_ready() -> bool:
    s = get_settings()
    return (s.release_dir / "checkpoints").is_dir() and (s.upstream_dir / "configs").is_dir()


needs_artifacts = pytest.mark.skipif(not artifacts_ready(), reason="Chưa có artifacts/ hoặc upstream/")


@pytest.fixture(scope="session")
def synced_session(tmp_path_factory):
    """CSDL SQLite tạm, đã chạy đồng bộ registry với artifact thật."""
    from app.registry import sync

    get_settings().runs_dir = tmp_path_factory.mktemp("runs")  # không ghi vào runs/ thật
    engine = make_engine(f"sqlite:///{tmp_path_factory.mktemp('db') / 'test.sqlite'}")
    Base.metadata.create_all(engine)
    Session = sessionmaker(bind=engine, expire_on_commit=False)
    with Session() as db:
        report = sync.run(db)
    return Session, report


@pytest.fixture(scope="session")
def client(synced_session):
    Session, _ = synced_session

    def override():
        with Session() as db:
            yield db

    app.dependency_overrides[get_db] = override
    yield TestClient(app)
    app.dependency_overrides.clear()

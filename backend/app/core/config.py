"""Cấu hình đọc từ biến môi trường (tiền tố LAB_)."""
from functools import lru_cache
from pathlib import Path

from pydantic_settings import BaseSettings, SettingsConfigDict

LAB_ROOT = Path(__file__).resolve().parents[3]


class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_prefix="LAB_", env_file=".env", extra="ignore")

    database_url: str = "mysql+pymysql://lab:lab@localhost:3307/lblab"
    artifacts_dir: Path = LAB_ROOT / "artifacts"
    upstream_dir: Path = LAB_ROOT / "upstream" / "queue-state-observability"
    runs_dir: Path = LAB_ROOT / "runs"
    release: str = "v1.0.0"
    cors_origins: list[str] = ["http://localhost:5173"]
    warmup: bool = False   # True: biên dịch sẵn kernel numba khi khởi động (bật trong docker-compose)

    @property
    def release_dir(self) -> Path:
        return self.artifacts_dir / self.release

    @property
    def raw_dir(self) -> Path:
        return self.artifacts_dir / "raw"


@lru_cache
def get_settings() -> Settings:
    return Settings()

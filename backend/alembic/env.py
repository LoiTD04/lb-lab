"""Alembic: lấy URL CSDL từ cấu hình ứng dụng (biến LAB_DATABASE_URL)."""
from logging.config import fileConfig

from alembic import context

from app.core.config import get_settings
from app.core.db import Base, make_engine
import app.models  # noqa: F401  (nạp các bảng vào metadata)

if context.config.config_file_name:
    fileConfig(context.config.config_file_name)
target_metadata = Base.metadata


def run_offline():
    context.configure(url=get_settings().database_url, target_metadata=target_metadata, literal_binds=True)
    with context.begin_transaction():
        context.run_migrations()


def run_online():
    with make_engine().connect() as conn:
        context.configure(connection=conn, target_metadata=target_metadata)
        with context.begin_transaction():
            context.run_migrations()


run_offline() if context.is_offline_mode() else run_online()

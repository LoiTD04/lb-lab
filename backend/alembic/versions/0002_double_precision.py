"""số thực 8 byte (DOUBLE) thay cho FLOAT 4 byte của MySQL

FLOAT của MySQL chỉ giữ khoảng 7 chữ số, làm tròn mean/P95/P99 và tỉ lệ vi phạm lưu trong Lịch sử.

Revision ID: 0002_double
Revises: df7d0305708a
"""
from alembic import op
import sqlalchemy as sa

revision = "0002_double"
down_revision = "df7d0305708a"
branch_labels = None
depends_on = None

COLUMNS = {
    "functions": [("est_p50", False), ("est_p99", False), ("slo", True), ("share", False)],
    "workloads": [("duration_s", False), ("offered_load", False)],
    "experiment_arms": [("load_scale", False), ("bias", False)],
    "experiment_injections": [("t_sim", False), ("service_demand", False), ("deadline", False)],
    "arm_results": [("violation_rate", False), ("mean_ms", False), ("p95_ms", False), ("p99_ms", False),
                    ("override_rate", False), ("wait_bias_ms", True), ("wait_mae_ms", True), ("runtime_s", False)],
}


def _alter(to, frm):
    for table, cols in COLUMNS.items():
        with op.batch_alter_table(table) as b:
            for name, nullable in cols:
                b.alter_column(name, type_=to, existing_type=frm, existing_nullable=nullable)


def upgrade():
    _alter(sa.Double(), sa.Float())


def downgrade():
    _alter(sa.Float(), sa.Double())

"""Các bảng CSDL (theo docs/design/M0-02-design-lock.md, mục 6)."""
from datetime import datetime

from sqlalchemy import JSON, Boolean, DateTime, Double, ForeignKey, Integer, String, Text, UniqueConstraint, func
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.core.db import Base


class ArtifactFile(Base):
    """Một file trong release và kết quả kiểm SHA256."""
    __tablename__ = "artifact_files"
    id: Mapped[int] = mapped_column(primary_key=True)
    release: Mapped[str] = mapped_column(String(32))
    path: Mapped[str] = mapped_column(String(512))
    bytes: Mapped[int] = mapped_column(Integer)
    sha256_expected: Mapped[str | None] = mapped_column(String(64))
    sha256_actual: Mapped[str] = mapped_column(String(64))
    reference: Mapped[str] = mapped_column(String(128))  # nguồn của giá trị expected
    status: Mapped[str] = mapped_column(String(16))      # ok | mismatch | no_reference
    checked_at: Mapped[datetime] = mapped_column(DateTime, server_default=func.now())
    __table_args__ = (UniqueConstraint("release", "path"),)


class Workload(Base):
    __tablename__ = "workloads"
    id: Mapped[int] = mapped_column(primary_key=True)
    key: Mapped[str] = mapped_column(String(64), unique=True)  # vd 2019-d08-10675309
    dataset: Mapped[str] = mapped_column(String(8))            # 2019 | 2021
    day: Mapped[str] = mapped_column(String(8))
    window: Mapped[str] = mapped_column(String(32))
    group: Mapped[str] = mapped_column(String(32))              # guard2019 | temporal2019 | reserved2021
    n_requests: Mapped[int] = mapped_column(Integer)
    duration_s: Mapped[float] = mapped_column(Double)
    offered_load: Mapped[float] = mapped_column(Double)
    path: Mapped[str] = mapped_column(String(512))
    sha256: Mapped[str] = mapped_column(String(64))
    verified: Mapped[bool] = mapped_column(Boolean)


class Function(Base):
    __tablename__ = "functions"
    id: Mapped[int] = mapped_column(primary_key=True)
    dataset: Mapped[str] = mapped_column(String(8))
    func_id: Mapped[str] = mapped_column(String(8))
    bank_index: Mapped[int] = mapped_column(Integer)  # vị trí trong demand bank
    complexity: Mapped[str] = mapped_column(String(8))  # light | medium | heavy
    est_p50: Mapped[float] = mapped_column(Double)
    est_p99: Mapped[float] = mapped_column(Double)
    slo: Mapped[float | None] = mapped_column(Double)
    share: Mapped[float] = mapped_column(Double)  # tỉ trọng xuất hiện trong các workload đánh giá (%)
    __table_args__ = (UniqueConstraint("dataset", "func_id"),)


class Checkpoint(Base):
    __tablename__ = "checkpoints"
    id: Mapped[int] = mapped_column(primary_key=True)
    family: Mapped[str] = mapped_column(String(32))  # oracle_l2 | estimated_ft
    seed: Mapped[int] = mapped_column(Integer)
    path: Mapped[str] = mapped_column(String(512))
    sha256: Mapped[str] = mapped_column(String(64))
    verified: Mapped[bool] = mapped_column(Boolean)
    scales: Mapped[dict] = mapped_column(JSON)
    __table_args__ = (UniqueConstraint("family", "seed"),)


class CompatRule(Base):
    __tablename__ = "compat_rules"
    id: Mapped[int] = mapped_column(primary_key=True)
    policy: Mapped[str] = mapped_column(String(32))
    family: Mapped[str] = mapped_column(String(32))  # oracle_l2 | estimated_ft | none
    observer_router: Mapped[str] = mapped_column(String(4))  # O | E | -
    observer_guard: Mapped[str] = mapped_column(String(4))   # O | E | -
    workload_group: Mapped[str] = mapped_column(String(32))
    level: Mapped[str] = mapped_column(String(4))  # V | S
    ref_source: Mapped[str | None] = mapped_column(String(256))
    note: Mapped[str | None] = mapped_column(String(256))


class Experiment(Base):
    __tablename__ = "experiments"
    id: Mapped[int] = mapped_column(primary_key=True)
    mode: Mapped[str] = mapped_column(String(16))  # benchmark | verified | interactive
    kind: Mapped[str] = mapped_column(String(16))  # session | fast | visual
    title: Mapped[str | None] = mapped_column(String(256))
    status: Mapped[str] = mapped_column(String(16), default="pending")
    created_at: Mapped[datetime] = mapped_column(DateTime, server_default=func.now())
    finished_at: Mapped[datetime | None] = mapped_column(DateTime)
    error: Mapped[str | None] = mapped_column(Text)
    arms: Mapped[list["ExperimentArm"]] = relationship(back_populates="experiment", cascade="all, delete-orphan")
    injections: Mapped[list["ExperimentInjection"]] = relationship(cascade="all, delete-orphan")


class ExperimentArm(Base):
    __tablename__ = "experiment_arms"
    id: Mapped[int] = mapped_column(primary_key=True)
    experiment_id: Mapped[int] = mapped_column(ForeignKey("experiments.id"))
    label: Mapped[str] = mapped_column(String(64))
    policy: Mapped[str] = mapped_column(String(32))
    family: Mapped[str] = mapped_column(String(32))
    seed: Mapped[int | None] = mapped_column(Integer)
    observer_router: Mapped[str] = mapped_column(String(4))
    observer_guard: Mapped[str] = mapped_column(String(4))
    workload_id: Mapped[int] = mapped_column(ForeignKey("workloads.id"))
    slice_start: Mapped[int] = mapped_column(Integer, default=0)
    slice_end: Mapped[int | None] = mapped_column(Integer)
    load_scale: Mapped[float] = mapped_column(Double, default=1.0)
    bias: Mapped[float] = mapped_column(Double, default=1.0)
    experiment: Mapped[Experiment] = relationship(back_populates="arms")
    result: Mapped["ArmResult | None"] = relationship(cascade="all, delete-orphan", uselist=False)


class ExperimentInjection(Base):
    __tablename__ = "experiment_injections"
    id: Mapped[int] = mapped_column(primary_key=True)
    experiment_id: Mapped[int] = mapped_column(ForeignKey("experiments.id"))
    t_sim: Mapped[float] = mapped_column(Double)
    func_id: Mapped[str] = mapped_column(String(8))
    service_demand: Mapped[float] = mapped_column(Double)
    deadline: Mapped[float] = mapped_column(Double)
    kind: Mapped[str] = mapped_column(String(16))  # light | medium | heavy | burst | custom


class ArmResult(Base):
    __tablename__ = "arm_results"
    id: Mapped[int] = mapped_column(primary_key=True)
    arm_id: Mapped[int] = mapped_column(ForeignKey("experiment_arms.id"), unique=True)
    n: Mapped[int] = mapped_column(Integer)
    violations: Mapped[int] = mapped_column(Integer)
    violation_rate: Mapped[float] = mapped_column(Double)
    met_budget: Mapped[bool] = mapped_column(Boolean)
    mean_ms: Mapped[float] = mapped_column(Double)
    p95_ms: Mapped[float] = mapped_column(Double)
    p99_ms: Mapped[float] = mapped_column(Double)
    overrides: Mapped[int] = mapped_column(Integer)
    override_rate: Mapped[float] = mapped_column(Double)
    wait_bias_ms: Mapped[float | None] = mapped_column(Double)
    wait_mae_ms: Mapped[float | None] = mapped_column(Double)
    runtime_s: Mapped[float] = mapped_column(Double)
    ref_delta: Mapped[dict | None] = mapped_column(JSON)
    log_path: Mapped[str | None] = mapped_column(String(512))


class BenchmarkResult(Base):
    __tablename__ = "benchmark_results"
    id: Mapped[int] = mapped_column(primary_key=True)
    source_file: Mapped[str] = mapped_column(String(256))
    source_row: Mapped[int] = mapped_column(Integer)
    family_group: Mapped[str] = mapped_column(String(32))  # guard2019 | temporal | crossed | finetune | transfer2021 | feasibility
    dataset: Mapped[str] = mapped_column(String(8))
    day: Mapped[str | None] = mapped_column(String(8))
    workload_key: Mapped[str | None] = mapped_column(String(64))
    seed: Mapped[int | None] = mapped_column(Integer)
    method: Mapped[str | None] = mapped_column(String(64))
    checkpoint_family: Mapped[str | None] = mapped_column(String(32))
    observer_router: Mapped[str | None] = mapped_column(String(4))
    observer_guard: Mapped[str | None] = mapped_column(String(4))
    guard: Mapped[bool | None] = mapped_column(Boolean)
    metrics: Mapped[dict] = mapped_column(JSON)


class JobLog(Base):
    __tablename__ = "job_logs"
    id: Mapped[int] = mapped_column(primary_key=True)
    experiment_id: Mapped[int | None] = mapped_column(ForeignKey("experiments.id"))
    ts: Mapped[datetime] = mapped_column(DateTime, server_default=func.now())
    level: Mapped[str] = mapped_column(String(8))
    message: Mapped[str] = mapped_column(Text)

"""Kiểu dữ liệu trả về của API."""
from pydantic import BaseModel, ConfigDict


class ORM(BaseModel):
    model_config = ConfigDict(from_attributes=True)


class WorkloadOut(ORM):
    id: int
    key: str
    dataset: str
    day: str
    window: str
    group: str
    n_requests: int
    duration_s: float
    offered_load: float
    verified: bool


class FunctionOut(ORM):
    dataset: str
    func_id: str
    complexity: str
    est_p50: float
    est_p99: float
    slo: float | None
    share: float


class CheckpointOut(ORM):
    id: int
    family: str
    seed: int
    sha256: str
    verified: bool
    scales: dict


class CompatOut(ORM):
    policy: str
    family: str
    observer_router: str
    observer_guard: str
    workload_group: str
    level: str
    ref_source: str | None
    note: str | None


class ArtifactSummary(BaseModel):
    release: str
    total: int
    by_status: dict[str, int]
    mismatches: list[str]


class ArtifactFileOut(ORM):
    path: str
    bytes: int
    status: str
    reference: str
    sha256_actual: str

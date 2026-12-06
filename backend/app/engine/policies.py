"""Thuật toán định tuyến và cách ánh xạ sang tham số kernel."""
from dataclasses import dataclass

from app.engine import kernels


@dataclass(frozen=True)
class PolicySpec:
    name: str
    method: int
    guard: bool
    pred: str          # cột dự đoán dùng cho SED: p50 | p99
    uses_model: bool   # cần checkpoint DDQN
    oracle_only: bool  # chỉ chạy với trạng thái thật (đúng như source)
    label: str


POLICIES: dict[str, PolicySpec] = {p.name: p for p in [
    PolicySpec("Fixed-DDQN", kernels.DDQN, False, "p50", True, False, "Fixed-DDQN"),
    PolicySpec("Fixed-DDQN+Guard", kernels.DDQN, True, "p50", True, False, "Fixed-DDQN + Runtime Guard"),
    PolicySpec("SED-P50", kernels.SED, False, "p50", False, False, "SED-P50"),
    PolicySpec("SED-P50+Guard", kernels.SED, True, "p50", False, False, "SED-P50 + Runtime Guard"),
    PolicySpec("SED-P99", kernels.SED, False, "p99", False, False, "SED-P99"),
    PolicySpec("SED-P99+Guard", kernels.SED, True, "p99", False, False, "SED-P99 + Runtime Guard"),
    PolicySpec("RiskOnly", kernels.RISK_ONLY, False, "p50", False, False, "RiskOnly"),
    PolicySpec("LeastWork", kernels.LEAST_WORK, False, "p50", False, True, "Least Workload"),
    PolicySpec("WRR", kernels.WRR, False, "p50", False, True, "Weighted Round Robin"),
    PolicySpec("RoundRobin", kernels.ROUND_ROBIN, False, "p50", False, True, "Round Robin (bổ sung của demo)"),
]}


@dataclass(frozen=True)
class Observers:
    """Nguồn quan sát hàng đợi. router: O | E. guard: O | E | - (tắt guard)."""
    router: str
    guard: str

    @property
    def router_est(self) -> bool:
        return self.router == "E"

    @property
    def guard_est(self) -> bool:
        # Guard tắt: dùng cùng quan sát với router (giống tham số của replay_frozen_artifact)
        return (self.guard if self.guard != "-" else self.router) == "E"


def observers_for(spec: PolicySpec, router: str, guard: str | None = None) -> Observers:
    """Chuẩn hóa: thuật toán không có guard thì guard = '-'; có guard mà không chỉ định thì dùng như router."""
    if spec.oracle_only:
        return Observers("O", "-")
    has_guard = spec.guard or spec.method == kernels.RISK_ONLY
    if not has_guard:
        return Observers(router, "-")
    return Observers(router, guard if guard in ("O", "E") else router)

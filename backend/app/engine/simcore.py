"""SimCore: mô phỏng có trạng thái, định tuyến từng request, phát sự kiện cho giao diện.

Quyết định do kernels.dispatch đưa ra (trùng tuyệt đối với kernel gốc). Lớp này chỉ thêm:
  - hàng đợi sự kiện START / COMPLETE theo thời gian mô phỏng;
  - snapshot trạng thái 3 server;
  - đổi thuật toán / quan sát giữa phiên.
"""
import heapq
from dataclasses import asdict, dataclass, field

import numpy as np

from app.engine import kernels
from app.engine.policies import POLICIES, Observers, PolicySpec, observers_for

SPEEDS = np.array([1.5, 1.0, 0.7])
WORKERS = np.array([4, 3, 2])
SERVER_NAMES = ("A", "B", "C")
DUMMY_WEIGHTS = (np.zeros((256, 22), np.float32), np.zeros(256, np.float32), np.zeros((256, 256), np.float32),
                 np.zeros(256, np.float32), np.zeros((3, 256), np.float32), np.zeros(3, np.float32))


@dataclass
class Request:
    req_id: int
    arrival: float
    func_id: str
    group: int            # chỉ số hàm trong demand bank
    est_p50: float
    est_p99: float
    demand: float         # service demand (giây công việc ở tốc độ 1.0)
    deadline: float
    complexity: str | None = None
    source: str = "trace"  # trace | injected


@dataclass
class DispatchRecord:
    req_id: int
    t: float
    func_id: str
    complexity: str | None
    source: str
    deadline: float
    policy: str
    observer_router: str
    observer_guard: str
    q: list[float] | None
    risk: list[float]
    wait: list[float]
    delay: list[float]
    obs: list[list[float]]   # theo router, mỗi server: wait_min, backlog_mean, wait_max, busy_frac
    proposed: int
    chosen: int
    override: bool
    override_reason: str | None
    worker: int
    start: float
    end: float
    latency: float
    missed: bool


@dataclass(order=True)
class _Pending:
    t: float
    seq: int
    kind: str = field(compare=False)
    req_id: int = field(compare=False)
    server: int = field(compare=False)
    worker: int = field(compare=False)
    latency: float = field(compare=False, default=0.)
    missed: bool = field(compare=False, default=False)


class SimCore:
    def __init__(self, policy: str, observers: Observers, model, bank: dict, t0: float,
                 capacity: int = 200_000, trigger: float = .005, reduction: float = .005, bias: float = 1.):
        self.bank = (bank["bank"], bank["offsets"], bank["prefix"], bank["means"])
        self.trigger, self.reduction, self.bias = trigger, reduction, bias
        self.t0 = t0
        self._state = list(kernels.new_state(capacity, t0, WORKERS))
        self._rec = np.zeros(kernels.REC_WIDTH)
        self.n = 0
        self.now = t0
        self._events: list[_Pending] = []
        self._seq = 0
        self.queued = np.zeros(3, np.int64)
        self.busy = np.zeros(3, np.int64)
        self.received = np.zeros(3, np.int64)
        self.completed = 0
        self.missed = 0
        self.overrides = 0
        self._lat = np.zeros(4096)
        self.set_policy(policy, observers, model)

    # ---- cấu hình ----
    def set_policy(self, policy: str, observers: Observers, model=None) -> None:
        spec: PolicySpec = POLICIES[policy]
        if spec.uses_model and model is None and not hasattr(self, "_model"):
            raise ValueError(f"{policy} cần checkpoint DDQN")
        if model is not None:
            self._model = model
        self.spec = spec
        self.observers = observers_for(spec, observers.router, observers.guard)

    # ---- định tuyến ----
    def _grow(self) -> None:
        cap = len(self._state[3]) * 2
        for idx, fill in ((3, -1), (4, 0.), (5, 0.), (6, 0.), (7, 0)):
            old = self._state[idx]
            new = np.full(cap, fill, dtype=old.dtype)
            new[: len(old)] = old
            self._state[idx] = new

    def dispatch(self, r: Request) -> DispatchRecord:
        if self.n >= len(self._state[3]):
            self._grow()
        spec, obs = self.spec, self.observers
        model = getattr(self, "_model", None)
        scales, weights = (model.scales, model.weights) if model is not None else (np.ones(5), DUMMY_WEIGHTS)
        pred = r.est_p99 if spec.pred == "p99" else r.est_p50
        rec = self._rec
        kernels.dispatch(self.n, r.arrival, r.est_p50, r.est_p99, pred, r.deadline, r.demand, r.group,
                         *self._state, SPEEDS, WORKERS, scales, weights, spec.method, spec.guard,
                         obs.router_est, obs.guard_est, self.bias, *self.bank, self.trigger, self.reduction, rec)
        self.n += 1
        self.now = max(self.now, r.arrival)
        chosen, proposed = int(rec[kernels.ACTION]), int(rec[kernels.PROPOSAL])
        start, end, worker = float(rec[kernels.START]), float(rec[kernels.END]), int(rec[kernels.WORKER])
        latency = float(rec[kernels.LATENCY])
        missed = bool(latency > r.deadline)
        override = chosen != proposed
        self.received[chosen] += 1
        self.overrides += override
        if start > r.arrival:
            self.queued[chosen] += 1
            self._push(start, "START", r.req_id, chosen, worker)
        else:
            self.busy[chosen] += 1
        self._push(end, "COMPLETE", r.req_id, chosen, worker, latency, missed)
        return DispatchRecord(
            req_id=r.req_id, t=r.arrival, func_id=r.func_id, complexity=r.complexity, source=r.source,
            deadline=float(r.deadline), policy=spec.name, observer_router=obs.router, observer_guard=obs.guard,
            q=rec[kernels.Q0:kernels.Q0 + 3].tolist() if spec.uses_model else None,
            risk=rec[kernels.RISK0:kernels.RISK0 + 3].tolist(), wait=rec[kernels.WAIT0:kernels.WAIT0 + 3].tolist(),
            delay=rec[kernels.DELAY0:kernels.DELAY0 + 3].tolist(),
            obs=rec[kernels.OBS0:kernels.OBS0 + 12].reshape(3, 4).tolist(), proposed=proposed, chosen=chosen,
            override=override, override_reason=self._reason(spec, rec, override),
            worker=worker, start=start, end=end, latency=latency, missed=missed)

    def _reason(self, spec: PolicySpec, rec: np.ndarray, override: bool) -> str | None:
        """Lý do theo logic decide (dòng 91-102 của source gốc)."""
        if spec.method == kernels.RISK_ONLY:
            return "riskonly_policy"
        if not spec.guard or spec.method > kernels.RISK_ONLY:
            return None
        if override:
            return "risk_above_trigger"
        if rec[kernels.PROPOSAL_RISK] > self.trigger:
            return "insufficient_reduction"
        return None

    def _push(self, t, kind, req_id, server, worker, latency=0., missed=False) -> None:
        self._seq += 1
        heapq.heappush(self._events, _Pending(t, self._seq, kind, req_id, server, worker, latency, missed))

    # ---- thời gian ----
    def advance_to(self, t: float) -> list[dict]:
        """Lấy các sự kiện START/COMPLETE có thời điểm <= t (theo thứ tự thời gian)."""
        out = []
        while self._events and self._events[0].t <= t:
            e = heapq.heappop(self._events)
            if e.kind == "START":
                self.queued[e.server] -= 1
                self.busy[e.server] += 1
            else:
                self.busy[e.server] -= 1
                self.completed += 1
                self.missed += e.missed
                if self.completed > len(self._lat):
                    self._lat = np.concatenate([self._lat, np.zeros(len(self._lat))])
                self._lat[self.completed - 1] = e.latency
            out.append({"type": e.kind, "t": e.t, "req_id": e.req_id, "server": e.server, "worker": e.worker,
                        **({"latency": e.latency, "missed": e.missed} if e.kind == "COMPLETE" else {})})
        self.now = max(self.now, t)
        return out

    def snapshot(self) -> dict:
        truth = self._state[0]
        servers = []
        for j in range(3):
            free_at = truth[j, : WORKERS[j]]
            servers.append({
                "name": SERVER_NAMES[j], "speed": float(SPEEDS[j]), "workers": int(WORKERS[j]),
                "busy": int(self.busy[j]), "queue": int(self.queued[j]), "received": int(self.received[j]),
                "remaining_s": float(np.maximum(free_at - self.now, 0.).sum()),
            })
        lat = self.latencies
        return {
            "t": self.now, "servers": servers, "dispatched": self.n, "completed": self.completed,
            "metrics": {
                "mean_ms": float(lat.mean() * 1000) if lat.size else None,
                "p95_ms": float(np.quantile(lat, .95) * 1000) if lat.size else None,
                "p99_ms": float(np.quantile(lat, .99) * 1000) if lat.size else None,
                "violation_rate": self.missed / self.completed if self.completed else None,
                "override_rate": self.overrides / self.n if self.n else None,
            },
        }

    @property
    def latencies(self) -> np.ndarray:
        """Latency của các request đã hoàn tất, theo thứ tự hoàn tất."""
        return self._lat[: self.completed]

    @property
    def finished(self) -> bool:
        return not self._events

    @staticmethod
    def record_dict(r: DispatchRecord) -> dict:
        return asdict(r)

"""Phiên Interactive Simulation: SimCore + con trỏ trace + đồng hồ mô phỏng + request chèn vào.

Thời gian mô phỏng độc lập với thời gian hiển thị: tốc độ chỉ đổi lượng t_sim tăng mỗi tick,
không đổi thứ tự hay kết quả (có test). Request chèn vào lấy mẫu bằng RNG có seed của phiên,
nên phát lại cùng lịch chèn thì ra cùng kết quả.
Quy tắc chèn và co giãn tải: docs/design/M0-02-design-lock.md, mục 2 và 3.
"""
import hashlib
import heapq
import math
from collections import OrderedDict
from dataclasses import asdict, dataclass, field

import numpy as np

from app.engine import verified
from app.engine.policies import POLICIES, Observers
from app.engine.simcore import DispatchRecord, Request, SimCore
from app.registry import workloads

INJECT_ID0 = 10_000_000          # id của request chèn vào bắt đầu từ đây, tránh trùng id trace
BURST_SIZE = 20
LOAD_SCALES = (0.8, 1.0, 1.2)
DEADLINE_FACTORS = (0.5, 0.75, 1.0)
MAX_SAMPLE = 3                   # số request trace gửi kèm mỗi tick để vẽ (request chèn vào luôn được gửi)
MAX_RECORDS = 20_000             # số bản ghi dispatch giữ lại cho Decision Inspector
COMPLEXITY = ("light", "medium", "heavy")


@dataclass
class SessionConfig:
    policy: str
    workload_key: str
    router: str = "O"
    guard: str = "-"
    family: str = "none"
    seed: int | None = None
    start_minute: float = 0.0
    duration_minutes: float | None = None   # None = đến hết workload
    rng_seed: int = 2026


@dataclass
class FunctionInfo:
    func_id: str
    group: int
    complexity: str
    est_p50: float
    est_p99: float
    deadline: float
    share: float          # tỉ trọng trong đoạn trace đang chạy


@dataclass
class Injection:
    t: float
    kind: str             # light | medium | heavy | burst | function
    func_id: str | None
    deadline_factor: float
    req_ids: list[int] = field(default_factory=list)


class Session:
    def __init__(self, cfg: SessionConfig):
        wf, data = verified._workload(cfg.workload_key)
        self.rule = verified.validate(cfg.policy, cfg.family, cfg.seed, cfg.router, cfg.guard, wf.group)
        self.cfg, self.group, self.dataset = cfg, wf.group, wf.dataset
        spec = POLICIES[cfg.policy]
        self.model = verified._model(cfg.family, cfg.seed) if spec.uses_model else None
        self.bank = verified._bank(wf.dataset)
        x = data.x
        lo, hi = workloads.slice_indices(x, cfg.start_minute, cfg.duration_minutes)
        if hi <= lo:
            raise verified.ConfigError("Đoạn trace rỗng")
        self.x, self.ids = x[lo:hi], data.ids[lo:hi]
        self.func_ids = data.func_ids[lo:hi]
        self.complexity = data.complexity[lo:hi] if data.complexity is not None else None
        self.slice = {"start_index": lo, "end_index": hi, "workload_requests": len(x),
                      "duration_s": float(self.x[-1, 0] - self.x[0, 0])}
        self.functions = self._functions()
        self.reset()

    # ---------- thông tin hàm cho nút chèn ----------
    def _functions(self) -> list[FunctionInfo]:
        names, first, counts = np.unique(self.func_ids, return_index=True, return_counts=True)
        p50 = self.x[first, 1]
        if self.complexity is None:  # 2021: chia theo tam phân vị p50 (M0-02, mục 2)
            cut = np.quantile(p50, [1 / 3, 2 / 3])
            cx = ["light" if v <= cut[0] else "medium" if v <= cut[1] else "heavy" for v in p50]
        else:
            cx = [str(c) for c in self.complexity[first]]
        out = []
        for name, i, c, k in zip(names, first, counts, cx):
            p50_, p99_ = float(self.x[i, 1]), float(self.x[i, 2])
            # 2019: slo là hằng theo hàm; 2021: dùng cùng công thức max(0,1; 2 × p99)
            deadline = float(self.x[i, 4]) if self.dataset == "2019" else max(0.1, 2 * p99_)
            out.append(FunctionInfo(str(name), int(self.ids[i]), k, p50_, p99_, deadline,
                                    float(c / len(self.x))))
        return sorted(out, key=lambda f: f.est_p50)

    # ---------- vòng đời ----------
    def reset(self) -> None:
        cfg = self.cfg
        self.core = SimCore(cfg.policy, Observers(cfg.router, cfg.guard), self.model,
                            self.bank, t0=float(self.x[0, 0]), capacity=max(1024, len(self.x) + 1024))
        self.rng = np.random.default_rng(cfg.rng_seed)
        self.idx = 0
        self.t = float(self.x[0, 0])
        self.load_scale = 1.0
        self._trace_origin = self.t
        self._sim_origin = self.t
        self._pending: list[tuple[float, int, Request]] = []
        self.injections: list[Injection] = []
        self._next_inject = INJECT_ID0
        self.records: OrderedDict[int, DispatchRecord] = OrderedDict()
        self.misses = 0
        self.ever_scaled = False
        self.commands: list[dict] = []   # nhật ký can thiệp (thời gian tương đối), dùng để lưu và phát lại

    @property
    def t0(self) -> float:
        return float(self.x[0, 0])

    @property
    def mode(self) -> str:
        """verified: đúng giao thức (đoạn bắt đầu từ đầu workload, tải 1,0, không chèn request)."""
        clean = (self.cfg.start_minute == 0 and not self.ever_scaled and not self.injections)
        return "verified" if clean else "interactive"

    @property
    def finished(self) -> bool:
        return self.idx >= len(self.x) and not self._pending and self.core.finished

    # ---------- luồng request ----------
    def _arrival(self, i: int) -> float:
        return self._sim_origin + (self.x[i, 0] - self._trace_origin) / self.load_scale

    def _trace_request(self, i: int) -> Request:
        row = self.x[i]
        cx = None if self.complexity is None else str(self.complexity[i])
        return Request(i, self._arrival(i), str(self.func_ids[i]), int(self.ids[i]),
                       row[1], row[2], row[3], row[4], cx, "trace")

    def _next(self) -> tuple[float, str] | None:
        """Thời điểm đến của request kế tiếp (trace trước nếu trùng thời điểm)."""
        cand = []
        if self.idx < len(self.x):
            cand.append((self._arrival(self.idx), "trace"))
        if self._pending:
            cand.append((self._pending[0][0], "inject"))
        return min(cand, key=lambda c: (c[0], c[1] != "trace")) if cand else None

    def _dispatch_next(self, src: str) -> DispatchRecord:
        if src == "trace":
            r = self._trace_request(self.idx)
            self.idx += 1
        else:
            r = heapq.heappop(self._pending)[2]
        self.core.advance_to(r.arrival)
        rec = self.core.dispatch(r)
        self.records[r.req_id] = rec
        while len(self.records) > MAX_RECORDS:
            self.records.popitem(last=False)
        return rec

    def advance(self, dt: float) -> dict:
        """Tăng đồng hồ mô phỏng dt giây; định tuyến mọi request đến trong khoảng đó."""
        return self.advance_until(self.t + dt)

    def advance_until(self, target: float) -> dict:
        """Chạy tới mốc thời gian mô phỏng tuyệt đối target."""
        dispatched = []
        while (nxt := self._next()) is not None and nxt[0] <= target:
            dispatched.append(self._dispatch_next(nxt[1]))
        self.core.advance_to(target)
        self.t = target
        return self._batch(dispatched)

    def step(self) -> dict:
        """Định tuyến đúng một request kế tiếp."""
        nxt = self._next()
        if nxt is None:
            self.core.advance_to(np.inf)
            return self._batch([])
        rec = self._dispatch_next(nxt[1])
        self.t = max(self.t, rec.t)
        self.core.advance_to(self.t)
        return self._batch([rec])

    def run_to_end(self) -> dict:
        """Định tuyến hết phần còn lại và xả mọi sự kiện (dùng cho test và nút "Chạy đến hết")."""
        dispatched = []
        while (nxt := self._next()) is not None:
            dispatched.append(self._dispatch_next(nxt[1]))
        last_end = max((r.end for r in dispatched), default=self.t)
        self.core.advance_to(np.inf)
        self.t = max(self.t, last_end)
        self.core.now = self.t
        return self._batch(dispatched)

    # ---------- can thiệp của người dùng ----------
    def set_load_scale(self, k: float) -> None:
        if k not in LOAD_SCALES:
            raise ValueError(f"Hệ số tải phải thuộc {LOAD_SCALES}")
        # giữ nguyên vị trí hiện tại trên trace, chỉ đổi nhịp các request về sau
        self._trace_origin = self._trace_origin + (self.t - self._sim_origin) * self.load_scale
        self._sim_origin = self.t
        self.load_scale = k
        if k != 1.0:
            self.ever_scaled = True
        self.commands.append({"t": self.t - self.t0, "t_abs": self.t, "type": "load_scale", "value": k})

    def inject(self, kind: str, func_id: str | None = None, deadline_factor: float = 1.0) -> Injection:
        inj, reqs = self.make_injection(kind, func_id, deadline_factor)
        self.push(inj, reqs)
        return inj

    def make_injection(self, kind: str, func_id: str | None = None,
                       deadline_factor: float = 1.0) -> tuple[Injection, list[Request]]:
        """Lấy mẫu request chèn vào (hàm, service demand) bằng RNG của phiên; chưa đưa vào phiên."""
        if deadline_factor not in DEADLINE_FACTORS:
            raise ValueError(f"Hệ số deadline phải thuộc {DEADLINE_FACTORS}")
        if kind == "function":
            pool = [f for f in self.functions if f.func_id == func_id]
            if not pool:
                raise ValueError(f"Hàm {func_id} không có trong đoạn trace")
            picks, times = pool, [self.t]
        elif kind in COMPLEXITY:
            picks, times = [self._pick(kind)], [self.t]
        elif kind == "burst":
            picks = [self._pick(self.rng.choice(COMPLEXITY, p=self._complexity_mix())) for _ in range(BURST_SIZE)]
            times = list(self.t + np.sort(self.rng.uniform(0, 1, BURST_SIZE)))
        else:
            raise ValueError(f"Loại request không hợp lệ: {kind}")
        inj = Injection(self.t, kind, func_id, deadline_factor)
        reqs = []
        for f, t in zip(picks, times):
            lo, hi = self.bank["offsets"][f.group], self.bank["offsets"][f.group + 1]
            demand = float(self.bank["bank"][self.rng.integers(lo, hi)])
            rid = self._next_inject
            self._next_inject += 1
            reqs.append(Request(rid, float(t), f.func_id, f.group, f.est_p50, f.est_p99, demand,
                                float(f.deadline * deadline_factor), f.complexity, "injected"))
            inj.req_ids.append(rid)
        return inj, reqs

    def push(self, inj: Injection, reqs: list[Request]) -> None:
        """Đưa các request đã lấy mẫu vào phiên (So sánh trực quan đưa cùng request vào cả hai bên)."""
        for r in reqs:
            heapq.heappush(self._pending, (r.arrival, r.req_id, r))
        self._next_inject = max(self._next_inject, max((r.req_id for r in reqs), default=0) + 1)
        self.injections.append(inj)
        t0 = self.t0
        self.commands.append({"t": inj.t - t0, "t_abs": inj.t, "type": "inject", "kind": inj.kind,
                              "func_id": inj.func_id,
                              "deadline_factor": inj.deadline_factor,
                              "requests": [{"id": r.req_id, "arrival": r.arrival - t0, "arrival_abs": r.arrival,
                                            "func_id": r.func_id,
                                            "group": r.group, "est_p50": float(r.est_p50),
                                            "est_p99": float(r.est_p99), "demand": r.demand,
                                            "deadline": r.deadline, "complexity": r.complexity}
                                           for r in reqs]})

    def apply_command(self, cmd: dict) -> None:
        """Phát lại một lệnh đã ghi: đổi tải, hoặc đưa đúng các request đã lấy mẫu (không lấy mẫu lại)."""
        if cmd["type"] == "load_scale":
            self.set_load_scale(cmd["value"])
            return
        t0 = self.t0
        inj = Injection(cmd["t_abs"], cmd["kind"], cmd.get("func_id"), cmd["deadline_factor"])
        reqs = [Request(q["id"], q["arrival_abs"], q["func_id"], q["group"], q["est_p50"], q["est_p99"],
                        q["demand"], q["deadline"], q["complexity"], "injected") for q in cmd["requests"]]
        inj.req_ids = [r.req_id for r in reqs]
        self.push(inj, reqs)

    def result(self) -> dict:
        """Chỉ số tại thời điểm hiện tại, trên các request đã hoàn tất."""
        # sắp xếp để digest không phụ thuộc thứ tự hoàn tất của các sự kiện trùng thời điểm
        lat = np.sort(self.core.latencies)
        n = len(lat)
        return {"dispatched": self.core.n, "completed": n, "violations": int(self.core.missed),
                "violation_rate": self.core.missed / n if n else None,
                # fsum: tổng làm tròn chính xác, không phụ thuộc thứ tự cộng hay cách numpy chia khối SIMD
                "mean_ms": math.fsum(lat.tolist()) / n * 1000 if n else None,
                "p95_ms": float(np.quantile(lat, .95) * 1000) if n else None,
                "p99_ms": float(np.quantile(lat, .99) * 1000) if n else None,
                "overrides": int(self.core.overrides),
                "override_rate": self.core.overrides / self.core.n if self.core.n else None,
                "t": self.t - self.t0,
                "latency_digest": hashlib.sha256(lat.tobytes()).hexdigest()[:16]}

    def _pick(self, complexity: str) -> FunctionInfo:
        """Chọn hàm trong nhóm theo tỉ trọng xuất hiện trong đoạn trace."""
        pool = [f for f in self.functions if f.complexity == complexity]
        w = np.array([f.share for f in pool])
        return pool[int(self.rng.choice(len(pool), p=w / w.sum()))]

    def _complexity_mix(self) -> np.ndarray:
        w = np.array([sum(f.share for f in self.functions if f.complexity == c) for c in COMPLEXITY])
        return w / w.sum()

    # ---------- dữ liệu gửi giao diện ----------
    def _batch(self, recs: list[DispatchRecord]) -> dict:
        trace = [r for r in recs if r.source == "trace"]
        step = max(1, len(trace) // MAX_SAMPLE) if len(trace) > MAX_SAMPLE else 1
        sample = [r for r in recs if r.source == "injected"] + trace[::step][:MAX_SAMPLE]
        return {
            "t": self.t - self.t0,
            "dispatched": len(recs),
            "sample": [self.compact(r) for r in sorted(sample, key=lambda r: r.t)],
            "snapshot": self.snapshot(),
            "finished": self.finished,
        }

    def compact(self, r: DispatchRecord) -> dict:
        t0 = self.t0
        return {"id": r.req_id, "t": r.t - t0, "server": r.chosen, "proposed": r.proposed, "override": r.override,
                "start": r.start - t0, "end": r.end - t0, "worker": r.worker, "source": r.source,
                "complexity": r.complexity, "func_id": r.func_id, "missed": r.missed}

    def snapshot(self) -> dict:
        s = self.core.snapshot()
        s["t"] = self.t - self.t0
        s["progress"] = {"trace_index": self.idx, "trace_total": len(self.x), "pending_injected": len(self._pending)}
        s["mode"] = self.mode
        s["load_scale"] = self.load_scale
        return s

    def inspect(self, req_id: int) -> dict | None:
        r = self.records.get(req_id)
        if r is None:
            return None
        d = asdict(r)
        t0 = self.t0
        for k in ("t", "start", "end"):
            d[k] -= t0
        d["completed"] = r.end <= self.t
        d["queue_wait"] = r.start - r.t
        d["service"] = r.end - r.start
        d["trigger"], d["reduction"] = self.core.trigger, self.core.reduction
        d["guard_enabled"] = self.core.spec.guard or self.core.spec.method == 2
        return d

    def info(self) -> dict:
        return {
            "config": asdict(self.cfg),
            "group": self.group,
            "dataset": self.dataset,
            "level": self.rule.level,
            "uses_model": POLICIES[self.cfg.policy].uses_model,
            "guard_enabled": self.core.spec.guard or self.core.spec.method == 2,
            "observers": {"router": self.core.observers.router, "guard": self.core.observers.guard},
            "slice": self.slice,
            "functions": [asdict(f) for f in self.functions],
            "load_scales": LOAD_SCALES,
            "deadline_factors": DEADLINE_FACTORS,
            "burst_size": BURST_SIZE,
        }


def replay(cfg: SessionConfig, commands: list[dict], until_abs: float, finished: bool = False) -> Session:
    """Tái lập một phiên đã lưu: cùng cấu hình, cùng lệnh tại đúng mốc thời gian tuyệt đối, dừng ở until_abs.
    finished: phiên gốc đã chạy hết (mọi request đã xong), nên xả hết sự kiện như run_to_end."""
    s = Session(cfg)
    for cmd in commands:  # đã theo thứ tự thời gian lúc ghi
        if cmd["t_abs"] > s.t:
            s.advance_until(cmd["t_abs"])
        s.apply_command(cmd)
    if finished:
        s.run_to_end()
    elif until_abs > s.t:
        s.advance_until(until_abs)
    return s

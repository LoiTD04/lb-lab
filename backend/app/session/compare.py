"""Visual Comparison: hai phiên độc lập, cùng một luồng ngoại sinh và một đồng hồ mô phỏng chung.

Hai bên đọc cùng đoạn trace (arrival, hàm, service demand, deadline giống hệt). Request chèn vào được
lấy mẫu một lần ở bên trái rồi đưa đúng bản đó vào cả hai bên. Chỉ khác nhau ở thuật toán, checkpoint
và cách quan sát.
"""
from dataclasses import replace

from app.session.session import Injection, Session, SessionConfig

SIDES = ("left", "right")


class CompareSession:
    def __init__(self, left: SessionConfig, right: SessionConfig):
        # bên phải dùng chung workload, đoạn trace và seed với bên trái
        right = replace(right, workload_key=left.workload_key, start_minute=left.start_minute,
                        duration_minutes=left.duration_minutes, rng_seed=left.rng_seed)
        self.left, self.right = Session(left), Session(right)

    @property
    def sides(self) -> tuple[Session, Session]:
        return self.left, self.right

    @property
    def t0(self) -> float:
        return self.left.t0

    @property
    def finished(self) -> bool:
        return self.left.finished and self.right.finished

    @property
    def mode(self) -> str:
        return "verified" if all(s.mode == "verified" for s in self.sides) else "interactive"

    def _pair(self, a: dict, b: dict) -> dict:
        return {"t": a["t"], "finished": self.finished, "mode": self.mode, "left": a, "right": b}

    def advance(self, dt: float) -> dict:
        target = self.left.t + dt
        return self._pair(self.left.advance_until(target), self.right.advance_until(target))

    def step(self) -> dict:
        a, b = self.left.step(), self.right.step()
        # bước cùng một request ngoại sinh, nên hai đồng hồ trùng nhau; vẫn đồng bộ cho chắc
        t = max(self.left.t, self.right.t)
        return self._pair(a if self.left.t == t else self.left.advance_until(t),
                          b if self.right.t == t else self.right.advance_until(t))

    def run_to_end(self) -> dict:
        a, b = self.left.run_to_end(), self.right.run_to_end()
        return self._pair(a, b)

    def reset(self) -> None:
        for s in self.sides:
            s.reset()

    def set_load_scale(self, k: float) -> None:
        for s in self.sides:
            s.set_load_scale(k)

    def inject(self, kind: str, func_id: str | None = None, deadline_factor: float = 1.0) -> Injection:
        inj, reqs = self.left.make_injection(kind, func_id, deadline_factor)
        self.left.push(inj, reqs)
        self.right.push(replace(inj, req_ids=list(inj.req_ids)), [replace(r) for r in reqs])
        return inj

    def idle_batch(self) -> dict:
        return self._pair(self.left._batch([]), self.right._batch([]))

    def snapshot(self) -> dict:
        return {"left": self.left.snapshot(), "right": self.right.snapshot(), "mode": self.mode}

    def info(self) -> dict:
        return {"left": self.left.info(), "right": self.right.info()}

"""SimCore từng bước phải cho kết quả giống run_batch; chế độ Estimated không được lộ trạng thái thật."""
from functools import lru_cache

import numpy as np
import pytest

from app.core.config import get_settings
from app.engine import kernels, metrics
from app.engine.policies import POLICIES, Observers, observers_for
from app.engine.simcore import SPEEDS, WORKERS, Request, SimCore
from app.registry import checkpoints, workloads
from tests.conftest import needs_artifacts

pytestmark = needs_artifacts
N = 5_000


@lru_cache
def data():
    s = get_settings()
    wf = next(w for w in workloads.discover(s.release_dir) if w.group == "temporal2019")
    bank = workloads.load_bank(s.release_dir, wf.dataset)
    d = workloads.read(wf, bank["names"])
    return d.x[:N].copy(), d.ids[:N].copy(), bank


@lru_cache
def model(family="oracle_l2"):
    cf = next(c for c in checkpoints.discover(get_settings().release_dir) if c.family == family and c.seed == 42)
    return checkpoints.load(cf.path)


def batch(x, ids, bank, policy, router, guard):
    spec = POLICIES[policy]
    m = model()
    p = x[:, 2].copy() if spec.pred == "p99" else x[:, 1].copy()
    o = observers_for(spec, router, guard)
    return kernels.run_batch(x, ids, p, SPEEDS, WORKERS, m.scales, m.weights, spec.method, spec.guard,
                             o.router_est, o.guard_est, 1., bank["bank"], bank["offsets"], bank["prefix"],
                             bank["means"], .005, .005)


def requests(x, ids):
    return [Request(i, x[i, 0], f"f{ids[i]}", int(ids[i]), x[i, 1], x[i, 2], x[i, 3], x[i, 4]) for i in range(len(x))]


@pytest.mark.parametrize("policy,router,guard", [
    ("Fixed-DDQN+Guard", "O", "O"), ("Fixed-DDQN+Guard", "E", "E"), ("Fixed-DDQN+Guard", "E", "O"),
    ("SED-P99+Guard", "E", "E"), ("RiskOnly", "O", "O"), ("LeastWork", "O", "-"), ("RoundRobin", "O", "-"),
])
def test_stepwise_equals_batch(policy, router, guard):
    x, ids, bank = data()
    ref = batch(x, ids, bank, policy, router, guard)
    sim = SimCore(policy, Observers(router, guard), model(), bank, t0=x[0, 0], capacity=1000)  # ép _grow chạy
    events = 0
    for r in requests(x, ids):
        events += len(sim.advance_to(r.arrival))
        rec = sim.dispatch(r)
        assert rec.chosen == ref[r.req_id, kernels.ACTION]
        assert rec.latency == ref[r.req_id, kernels.LATENCY]
    events += len(sim.advance_to(np.inf))
    snap = sim.snapshot()
    assert snap["completed"] == N
    assert all(s["busy"] == 0 and s["queue"] == 0 for s in snap["servers"])
    assert abs(snap["metrics"]["violation_rate"] - metrics.summarize(x[:, 4], ref)["violation_rate"]) < 1e-12


def test_switch_policy_mid_session_matches_segments():
    """Đổi thuật toán giữa phiên: phần sau phải giống chạy tiếp cùng trạng thái."""
    x, ids, bank = data()
    sim = SimCore("SED-P50", Observers("O", "-"), model(), bank, t0=x[0, 0])
    reqs = requests(x, ids)
    for r in reqs[:2000]:
        sim.dispatch(r)
    sim.set_policy("Fixed-DDQN+Guard", Observers("E", "E"))
    out = [sim.dispatch(r) for r in reqs[2000:2100]]
    assert all(o.policy == "Fixed-DDQN+Guard" and o.observer_router == "E" for o in out)
    assert any(o.q is not None for o in out)


def test_estimated_mode_does_not_leak_true_demand():
    """Chế độ E/E: quyết định cho request k+1 không phụ thuộc service demand thật của request k đang chạy.
    Chế độ O/O thì có phụ thuộc (đối chứng để chắc test có ý nghĩa)."""
    x, ids, bank = data()
    base = batch(x, ids, bank, "Fixed-DDQN+Guard", "E", "E")
    checked, oracle_differs = 0, 0
    for k in range(100, 3000, 7):
        running = base[k, kernels.START] <= x[k + 1, 0] < base[k, kernels.END]
        if not running:
            continue
        x2 = x[: k + 2].copy()
        x2[k, 3] *= 3.0  # tăng demand thật của request k
        e1 = base[k + 1]
        e2 = batch(x2, ids[: k + 2], bank, "Fixed-DDQN+Guard", "E", "E")[k + 1]
        for col in (kernels.ACTION, kernels.PROPOSAL, kernels.RISK, kernels.PROPOSAL_RISK):
            assert e1[col] == e2[col]
        np.testing.assert_array_equal(e1[kernels.Q0:kernels.DELAY0 + 3], e2[kernels.Q0:kernels.DELAY0 + 3])
        o1 = batch(x[: k + 2], ids[: k + 2], bank, "Fixed-DDQN+Guard", "O", "O")[k + 1]
        o2 = batch(x2, ids[: k + 2], bank, "Fixed-DDQN+Guard", "O", "O")[k + 1]
        oracle_differs += not np.array_equal(o1[kernels.Q0:kernels.DELAY0 + 3], o2[kernels.Q0:kernels.DELAY0 + 3])
        checked += 1
        if checked >= 25:
            break
    assert checked >= 10
    assert oracle_differs > 0

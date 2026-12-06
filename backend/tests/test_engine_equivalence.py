"""Cổng chặn của M2: SimCore phải trùng tuyệt đối với kernel gốc (vendor/qso) trên dữ liệu thật.

Mặc định chạy trên 30.000 request đầu của một workload mỗi nhóm.
Đặt LAB_FULL_EQUIVALENCE=1 để chạy toàn bộ workload.
"""
import os
import sys
from functools import lru_cache
from pathlib import Path

import numpy as np
import pytest

from app.core.config import get_settings
from app.engine import kernels
from app.registry import checkpoints, workloads
from tests.conftest import needs_artifacts

pytestmark = needs_artifacts
sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "vendor" / "qso"))

N = None if os.environ.get("LAB_FULL_EQUIVALENCE") == "1" else 30_000
SPEED = np.array([1.5, 1.0, 0.7])
WORKERS = np.array([4, 3, 2])


@lru_cache
def case(group: str):
    s = get_settings()
    wf = next(w for w in workloads.discover(s.release_dir) if w.group == group)
    bank = workloads.load_bank(s.release_dir, wf.dataset)
    data = workloads.read(wf, bank["names"])
    x, ids = data.x[:N].copy(), data.ids[:N].copy()
    return x, ids, (bank["bank"], bank["offsets"], bank["prefix"], bank["means"])


@lru_cache
def model(family: str, seed: int = 42):
    cf = next(c for c in checkpoints.discover(get_settings().release_dir) if c.family == family and c.seed == seed)
    m = checkpoints.load(cf.path)
    return m.scales, m.weights


def preds_for(x, method, pred):
    return x[:, 2].copy() if pred == "p99" else x[:, 1].copy()


CASES = [  # (method, guard, router_est, guard_est, pred)
    (0, False, False, False, "p50"), (0, True, False, False, "p50"),
    (0, False, True, True, "p50"), (0, True, True, True, "p50"),
    (1, False, False, False, "p99"), (1, True, True, True, "p99"), (1, True, False, False, "p50"),
    (2, False, False, False, "p50"), (2, False, True, True, "p50"),
]


@pytest.mark.parametrize("group", ["guard2019", "temporal2019", "reserved2021"])
@pytest.mark.parametrize("method,guard,router_est,guard_est,pred", CASES)
def test_matches_replay(group, method, guard, router_est, guard_est, pred):
    from routing_simulator import replay

    x, ids, bank = case(group)
    scales, weights = model("oracle_l2")
    p = preds_for(x, method, pred)
    ref = replay(x, ids, p, SPEED, WORKERS, scales, weights, method, guard, router_est, 1., *bank, .005, .005)
    ours = kernels.run_batch(x, ids, p, SPEED, WORKERS, scales, weights, method, guard, router_est, guard_est,
                             1., *bank, .005, .005)
    np.testing.assert_array_equal(ours[:, :9], ref[:, :9])


@pytest.mark.parametrize("router_est,guard_est", [(False, True), (True, False), (True, True), (False, False)])
@pytest.mark.parametrize("family", ["oracle_l2", "estimated_ft"])
def test_matches_crossed_kernel(family, router_est, guard_est):
    from crossed_router import crossed_kernel

    x, ids, bank = case("temporal2019")
    scales, weights = model(family)
    p = x[:, 1].copy()
    kernel = crossed_kernel()
    ref = kernel(x, ids, p, SPEED, WORKERS, scales, weights, 0, True, router_est, 1., *bank, guard_est, .005, .005)
    ours = kernels.run_batch(x, ids, p, SPEED, WORKERS, scales, weights, 0, True, router_est, guard_est,
                             1., *bank, .005, .005)
    np.testing.assert_array_equal(ours[:, :9], ref[:, :9])


@pytest.mark.parametrize("kind,method", [(0, kernels.WRR), (1, kernels.LEAST_WORK)])
def test_matches_heuristics(kind, method):
    from simulation_baselines import _eval_heuristic

    x, ids, bank = case("guard2019")
    scales, weights = model("oracle_l2")
    p = x[:, 1].copy()
    lat, queue, action, _ = _eval_heuristic(x[:, 0].copy(), x[:, 3].copy(), x[:, 4].copy(), p, kind, SPEED, WORKERS)
    ours = kernels.run_batch(x, ids, p, SPEED, WORKERS, scales, weights, method, False, False, False,
                             1., *bank, .005, .005)
    np.testing.assert_array_equal(ours[:, kernels.LATENCY], lat)
    np.testing.assert_array_equal(ours[:, kernels.WAIT], queue)
    np.testing.assert_array_equal(ours[:, kernels.ACTION].astype(np.int64), action)


def test_round_robin_cycles():
    x, ids, bank = case("guard2019")
    scales, weights = model("oracle_l2")
    ours = kernels.run_batch(x[:300], ids[:300], x[:300, 1].copy(), SPEED, WORKERS, scales, weights,
                             kernels.ROUND_ROBIN, False, False, False, 1., *bank, .005, .005)
    np.testing.assert_array_equal(ours[:, kernels.ACTION], np.arange(300) % 3)


def _verified_cells():
    from app.registry import compat
    return [r for r in compat.rules() if r.level == "V"]


@pytest.mark.parametrize("rule", _verified_cells(), ids=lambda r: f"{r.policy}-{r.family}-{r.router}{r.guard}-{r.group}")
def test_every_verified_cell(rule):
    """Mọi ô mức V của ma trận tương thích: SimCore trùng tuyệt đối với kernel gốc tương ứng."""
    from app.engine import reference
    from app.engine.policies import POLICIES, observers_for

    spec = POLICIES[rule.policy]
    obs = observers_for(spec, rule.router, rule.guard)
    x, ids, bank = case(rule.group)
    scales, weights = model(rule.family if spec.uses_model else "oracle_l2")
    p = (x[:, 2] if spec.pred == "p99" else x[:, 1]).copy()
    ours = kernels.run_batch(x, ids, p, SPEED, WORKERS, scales, weights, spec.method, spec.guard,
                             obs.router_est, obs.guard_est, 1., *bank, .005, .005)
    names = ("bank", "offsets", "prefix", "means")
    ref = reference.original_kernel(x, ids, p, scales, weights, spec.method, spec.guard, obs.router_est,
                                    obs.guard_est, dict(zip(names, bank)))
    assert reference.kernel_match(ours, ref, spec.method)["status"] == "identical"

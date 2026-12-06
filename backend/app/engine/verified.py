"""Verified Simulation: chạy nguyên workload bằng SimCore, đối chiếu với kernel gốc và số paper."""
import hashlib
import logging
import time
from concurrent.futures import ThreadPoolExecutor
from datetime import datetime
from functools import lru_cache

import numpy as np
from sqlalchemy.orm import Session, sessionmaker

from app.core.config import get_settings
from app.engine import analysis, kernels, metrics, reference
from app.engine.policies import POLICIES, observers_for
from app.models import ArmResult, Experiment, ExperimentArm, JobLog, Workload
from app.registry import checkpoints, compat, workloads

log = logging.getLogger("verified")
_pool = ThreadPoolExecutor(max_workers=2, thread_name_prefix="verified")


class ConfigError(ValueError):
    pass


@lru_cache(maxsize=4)
def _bank(dataset: str) -> dict:
    return workloads.load_bank(get_settings().release_dir, dataset)


@lru_cache(maxsize=8)
def _workload(key: str):
    wf = next((w for w in workloads.discover(get_settings().release_dir) if w.key == key), None)
    if wf is None:
        raise ConfigError(f"Không có workload {key}")
    data = workloads.read(wf, _bank(wf.dataset)["names"])
    return wf, data


@lru_cache(maxsize=10)
def _model(family: str, seed: int):
    cf = next((c for c in checkpoints.discover(get_settings().release_dir)
               if c.family == family and c.seed == seed), None)
    if cf is None:
        raise ConfigError(f"Không có checkpoint {family} seed {seed}")
    return checkpoints.load(cf.path)


def validate(policy: str, family: str, seed: int | None, router: str, guard: str, group: str) -> compat.Rule:
    if policy not in POLICIES:
        raise ConfigError(f"Thuật toán không hợp lệ: {policy}")
    spec = POLICIES[policy]
    if spec.uses_model and (family not in ("oracle_l2", "estimated_ft") or seed is None):
        raise ConfigError("Fixed-DDQN cần chọn checkpoint (oracle_l2 | estimated_ft) và seed")
    if not spec.uses_model and family != "none":
        raise ConfigError(f"{policy} không dùng checkpoint (family phải là 'none')")
    rule = compat.lookup(policy, family, router, guard, group)
    if rule is None:
        raise ConfigError(f"Cấu hình không được hỗ trợ: {policy}/{family}/{router}{guard}/{group}")
    return rule


def create(db: Session, policy: str, family: str, seed: int | None, router: str, guard: str,
           workload_key: str, title: str | None = None) -> Experiment:
    wl = db.query(Workload).filter_by(key=workload_key).one_or_none()
    if wl is None:
        raise ConfigError(f"Không có workload {workload_key}")
    validate(policy, family, seed, router, guard, wl.group)
    exp = Experiment(mode="verified", kind="session", status="pending",
                     title=title or f"{policy} · {router}{guard} · {workload_key}")
    exp.arms.append(ExperimentArm(label=policy, policy=policy, family=family,
                                  seed=seed if POLICIES[policy].uses_model else None,
                                  observer_router=router, observer_guard=guard, workload_id=wl.id))
    db.add(exp)
    db.commit()
    return exp


MAX_ARMS = 6


def create_fast(db: Session, workload_key: str, arms: list[dict], start_minute: float = 0.,
                duration_minutes: float | None = None, title: str | None = None) -> Experiment:
    """Fast Comparison: nhiều arm, cùng workload và cùng đoạn trace (paired)."""
    if not 1 <= len(arms) <= MAX_ARMS:
        raise ConfigError(f"Cần từ 1 đến {MAX_ARMS} arm")
    wl = db.query(Workload).filter_by(key=workload_key).one_or_none()
    if wl is None:
        raise ConfigError(f"Không có workload {workload_key}")
    _, data = _workload(workload_key)
    lo, hi = workloads.slice_indices(data.x, start_minute, duration_minutes)
    if hi - lo < 10:
        raise ConfigError("Đoạn trace quá ngắn")
    exp = Experiment(mode="verified" if lo == 0 else "interactive", kind="fast", status="pending",
                     title=title or f"So sánh {len(arms)} arm · {workload_key}")
    for i, a in enumerate(arms):
        policy, family = a["policy"], a.get("family", "none")
        seed = a.get("seed") if POLICIES.get(policy) and POLICIES[policy].uses_model else None
        validate(policy, family, seed, a["router"], a.get("guard", "-"), wl.group)
        exp.arms.append(ExperimentArm(label=a.get("label") or f"Arm {i + 1}", policy=policy, family=family,
                                      seed=seed, observer_router=a["router"], observer_guard=a.get("guard", "-"),
                                      workload_id=wl.id, slice_start=lo, slice_end=hi))
    db.add(exp)
    db.commit()
    return exp


def submit(session_factory: sessionmaker, experiment_id: int):
    return _pool.submit(run, session_factory, experiment_id)


def execute(policy: str, family: str, seed: int | None, router: str, guard: str, workload_key: str,
            lo: int = 0, hi: int | None = None) -> dict:
    """Chạy một cấu hình trên đoạn [lo, hi) của workload, không ghi CSDL. Dùng chung cho job và test.
    Chỉ so với số paper khi chạy nguyên workload."""
    wf, data = _workload(workload_key)
    rule = validate(policy, family, seed, router, guard, wf.group)
    spec = POLICIES[policy]
    obs = observers_for(spec, router, guard)
    model = _model(family, seed) if spec.uses_model else _model("oracle_l2", 42)  # trọng số không dùng tới
    bank = _bank(wf.dataset)
    hi = len(data.x) if hi is None else hi
    full = lo == 0 and hi == len(data.x)
    x, ids = np.ascontiguousarray(data.x[lo:hi]), np.ascontiguousarray(data.ids[lo:hi])
    preds = (x[:, 2] if spec.pred == "p99" else x[:, 1]).copy()
    t0 = time.perf_counter()
    rec = kernels.run_batch(x, ids, preds, reference.SPEEDS, reference.WORKERS, model.scales, model.weights,
                            spec.method, spec.guard, obs.router_est, obs.guard_est, 1., bank["bank"],
                            bank["offsets"], bank["prefix"], bank["means"], .005, .005)
    runtime = time.perf_counter() - t0
    summary = metrics.summarize(x[:, 4], rec)
    # dấu vân tay của tập latency (đã sắp xếp): dùng để kiểm tái lập khi chạy lại
    summary["latency_digest"] = hashlib.sha256(np.sort(rec[:, kernels.LATENCY]).tobytes()).hexdigest()[:16]
    orig = reference.original_kernel(x, ids, preds, model.scales, model.weights, spec.method, spec.guard,
                                     obs.router_est, obs.guard_est, bank)
    kernel = reference.kernel_match(rec, orig, spec.method)
    paper, source = reference.paper_row(policy, family, router, guard, wf.group, workload_key, seed) if full         else (None, None)
    return {"summary": summary, "runtime_s": runtime, "rec": rec, "level": rule.level, "full": full,
            "kernel": kernel, "paper": reference.compare_with_paper(summary, paper), "paper_source": source,
            "analysis": analysis.analyze(rec, x)}


def run(session_factory: sessionmaker, experiment_id: int) -> None:
    with session_factory() as db:
        exp = db.get(Experiment, experiment_id)
        exp.status = "running"
        db.add(JobLog(experiment_id=exp.id, level="info", message="Bắt đầu chạy"))
        db.commit()
        try:
            for arm in exp.arms:
                wl = db.get(Workload, arm.workload_id)
                out = execute(arm.policy, arm.family, arm.seed, arm.observer_router, arm.observer_guard, wl.key,
                              arm.slice_start, arm.slice_end)
                path = _save(exp.id, arm.id, out["rec"])
                s = out["summary"]
                arm.result = ArmResult(
                    n=s["n"], violations=s["violations"], violation_rate=s["violation_rate"],
                    met_budget=s["met_budget"], mean_ms=s["mean_ms"], p95_ms=s["p95_ms"], p99_ms=s["p99_ms"],
                    overrides=s["overrides"], override_rate=s["override_rate"], wait_bias_ms=s["wait_bias_ms"],
                    wait_mae_ms=s["wait_MAE_ms"], runtime_s=out["runtime_s"], log_path=path,
                    ref_delta={"level": out["level"], "kernel": out["kernel"], "paper": out["paper"],
                               "paper_source": out["paper_source"], "summary": s, "full": out["full"],
                               "analysis": out["analysis"]})
                db.add(JobLog(experiment_id=exp.id, level="info",
                              message=f"{arm.label}: {s['n']} request, kernel gốc: {out['kernel']['status']}"))
                db.commit()  # giao diện thấy tiến độ từng arm
            exp.status = "done"
        except Exception as e:  # ghi lỗi để giao diện hiển thị
            log.exception("verified run %s failed", experiment_id)
            db.rollback()
            exp = db.get(Experiment, experiment_id)
            exp.status, exp.error = "failed", str(e)
            db.add(JobLog(experiment_id=exp.id, level="error", message=str(e)))
        exp.finished_at = datetime.now()
        db.commit()


def _save(exp_id: int, arm_id: int, rec: np.ndarray) -> str:
    """Lưu kết quả từng request (dùng cho xuất CSV và xem lại)."""
    d = get_settings().runs_dir / f"exp_{exp_id}"
    d.mkdir(parents=True, exist_ok=True)
    p = d / f"arm_{arm_id}.npz"
    np.savez_compressed(p, latency=rec[:, kernels.LATENCY], action=rec[:, kernels.ACTION].astype(np.int8),
                        proposal=rec[:, kernels.PROPOSAL].astype(np.int8), risk=rec[:, kernels.RISK],
                        wait=rec[:, kernels.WAIT])
    return p.relative_to(get_settings().runs_dir).as_posix()

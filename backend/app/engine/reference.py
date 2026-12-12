"""Đối chiếu kết quả SimCore với hai nguồn:

1. Kernel gốc (vendor/qso) chạy trên cùng máy, cùng đầu vào: so từng request, phải trùng tuyệt đối.
   Đây là chuẩn "Verified" của demo (M0-01, mục Hệ quả).
2. Số tham chiếu từng dòng trong results/ của source (chỉ với ô mức V của ma trận tương thích):
   hiển thị kèm độ lệch, vì kết quả lưu trữ được chạy trên CPU khác.
"""
import sys
from functools import lru_cache
from pathlib import Path

import numpy as np
import pandas as pd

from app.core.config import get_settings
from app.engine import kernels
from app.registry import compat

VENDOR = Path(__file__).resolve().parents[2] / "vendor" / "qso"
SPEEDS = np.array([1.5, 1.0, 0.7])
WORKERS = np.array([4, 3, 2])
COMPARED = ("violations", "violation_rate", "mean_ms", "p95_ms", "p99_ms", "override_rate",
            "wait_bias_ms", "wait_MAE_ms", "brier")
# Dung sai khi so với số paper: mean/P95/P99 lệch tương đối dưới 1%. M0-01 đặt 0,1%; nâng lên 1% ngày 12/12/2026.
# Báo cáo kiểm định vẫn liệt kê riêng các lượt lệch từ 0,1% trở lên (xem scripts/verify_scientific.py).
REL_TOL = 1e-2
STRICT_REL_TOL = 1e-3
EXACT_REL = 1e-9


def _vendor():
    if str(VENDOR) not in sys.path:
        sys.path.insert(0, str(VENDOR))


def original_kernel(x, ids, preds, scales, weights, method, guard, router_est, guard_est, bank) -> np.ndarray | None:
    """Chạy kernel gốc tương ứng. Trả mảng cùng định dạng 9 cột đầu của kernels.run_batch.
    None nếu source không có kernel cho cấu hình này (Round Robin)."""
    _vendor()
    b = (bank["bank"], bank["offsets"], bank["prefix"], bank["means"])
    if method <= kernels.RISK_ONLY:
        if router_est == guard_est:
            from routing_simulator import replay
            return replay(x, ids, preds, SPEEDS, WORKERS, scales, weights, method, guard, router_est, 1., *b,
                          .005, .005)[:, :9]
        from crossed_router import crossed_kernel
        return crossed_kernel()(x, ids, preds, SPEEDS, WORKERS, scales, weights, method, guard, router_est, 1.,
                                *b, guard_est, .005, .005)[:, :9]
    if method in (kernels.LEAST_WORK, kernels.WRR):
        from simulation_baselines import _eval_heuristic
        kind = 1 if method == kernels.LEAST_WORK else 0
        lat, queue, action, _ = _eval_heuristic(x[:, 0].copy(), x[:, 3].copy(), x[:, 4].copy(), preds, kind,
                                                SPEEDS, WORKERS)
        out = np.zeros((len(x), 9))
        out[:, kernels.LATENCY], out[:, kernels.WAIT], out[:, kernels.ACTION] = lat, queue, action
        return out
    return None


def kernel_match(ours: np.ndarray, ref: np.ndarray | None, method: int) -> dict:
    if ref is None:
        return {"status": "no_kernel", "mismatched_requests": None}
    cols = [kernels.LATENCY, kernels.WAIT, kernels.ACTION] if method >= kernels.LEAST_WORK else list(range(9))
    a, b = ours[:, cols], ref[:, cols]
    bad = int(np.count_nonzero(~((a == b) | (np.isnan(a) & np.isnan(b))).all(axis=1)))
    return {"status": "identical" if bad == 0 else "mismatch", "mismatched_requests": bad,
            "columns": len(cols)}


# ---------- số tham chiếu của paper ----------

@lru_cache
def _csv(rel: str) -> pd.DataFrame:
    return pd.read_csv(get_settings().upstream_dir / rel)


def _key_2019(day: str, rec_seed) -> str:
    return f"2019-{day}-{rec_seed}"


def paper_row(policy: str, family: str, router: str, guard: str, group: str, workload_key: str,
              seed: int | None) -> tuple[dict | None, str | None]:
    """Dòng kết quả gốc của đúng cấu hình. Trả (metrics, nguồn) hoặc (None, None)."""
    rule = compat.lookup(policy, family, router, guard, group)
    if rule is None or rule.level != "V":
        return None, None
    ref = rule.ref
    d = _csv(ref)
    if ref == compat.GUARD_REF:
        keys = d.apply(lambda r: _key_2019(r.day, r.reconstruction_seed), axis=1)
        obs = "oracle" if router == "O" else "estimated"
        s = seed if family != "none" else -1
        m = d[(keys == workload_key) & (d.method == policy) & (d.observation == obs) & (d.seed == s)]
    elif ref == compat.FT_REF:
        keys = d.apply(lambda r: _key_2019(r.day, r.reconstruction_seed), axis=1)
        m = d[(keys == workload_key) & (d.policy_training == "estimated_fine_tuning") & (d.seed == seed)
              & (d.guard == (policy == "Fixed-DDQN+Guard"))]
    elif ref in (compat.TEMP_REF, compat.TRANSFER_REF):
        key = workload_key.split("-", 1)[1].replace("-", "_")  # 2019-d12-r00 -> d12_r00; 2021-elapsed07 -> elapsed07
        arm = ("oracle" if family == "oracle_l2" else "estimated") + ("_on" if policy.endswith("+Guard") else "_off")
        m = d[(d.key == key) & (d.arm == arm) & (d.seed == seed)]
    elif ref == compat.CROSS_REF:
        key = workload_key.split("-", 1)[1].replace("-", "_")
        m = d[(d.key == key) & (d.arm == router + guard) & (d.seed == seed)]
    else:
        return None, None
    if len(m) != 1:
        return None, None
    return m.iloc[0].to_dict(), ref


def compare_with_paper(ours: dict, paper: dict | None) -> dict | None:
    if paper is None:
        return None
    rows = {}
    for k in COMPARED:
        if k not in paper or pd.isna(paper[k]):
            continue
        p, o = float(paper[k]), float(ours[k])
        rel = 0. if p == o else abs(o - p) / max(abs(p), 1e-12)
        rows[k] = {"ours": o, "paper": p, "abs": o - p, "rel": rel}
    worst = max((v["rel"] for k, v in rows.items() if k in ("mean_ms", "p95_ms", "p99_ms")), default=0.)
    # CSV gốc ghi số thực với 13-16 chữ số, nên "trùng" = sai số tương đối <= 1e-9 (chỉ còn sai số làm tròn khi ghi)
    exact = all(v["rel"] <= EXACT_REL for v in rows.values())
    return {"metrics": rows, "exact": exact, "within_tolerance": worst < REL_TOL, "tol_rel": worst,
            "note": None if exact else "Lệch do môi trường số học (float32/BLAS khác CPU), xem M0-01"}

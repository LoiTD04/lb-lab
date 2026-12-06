"""Nạp kết quả thực nghiệm gốc (results/ của source) vào bảng benchmark_results cho Benchmark Explorer.

Không tính lại, không sửa số: mỗi dòng CSV thành một dòng trong CSDL, kèm tên file và số dòng gốc.
Chỉ chuẩn hóa tên cấu hình (thuật toán, checkpoint, quan sát) để lọc được thống nhất.
"""
from dataclasses import dataclass
from pathlib import Path
from typing import Callable

import pandas as pd

from app.registry import compat

ID_COLS = {"day", "reconstruction_seed", "trace_sha256", "model_sha256", "key", "seed", "method", "observation",
           "arm", "guard", "policy_training", "policy", "interpretation", "corpus", "elapsed_seconds", "elapsed_s"}


@dataclass(frozen=True)
class Source:
    family_group: str
    path: str
    title: str
    normalize: Callable[[dict], dict]


def _key2019(r) -> str:
    return f"2019-{r['day']}-{r['reconstruction_seed']}"


def _guard(r):
    obs = "O" if r["observation"] == "oracle" else "E"
    m = r["method"]
    guarded = m.endswith("+Guard") or m == "RiskOnly"
    ddqn = m.startswith("Fixed-DDQN")
    return dict(dataset="2019", day=r["day"], workload_key=_key2019(r), seed=None if r["seed"] < 0 else r["seed"],
                method=m, checkpoint_family="oracle_l2" if ddqn else "none", observer_router=obs,
                observer_guard=obs if guarded else "-", guard=guarded)


def _finetune(r):
    g = bool(r["guard"])
    family = "estimated_ft" if r["policy_training"] == "estimated_fine_tuning" else "oracle_l2"
    return dict(dataset="2019", day=r["day"], workload_key=_key2019(r), seed=r["seed"],
                method="Fixed-DDQN+Guard" if g else "Fixed-DDQN", checkpoint_family=family,
                observer_router="E", observer_guard="E" if g else "-", guard=g)


def _temporal_like(dataset: str):
    def f(r):
        family, state = r["arm"].split("_")
        g = state == "on"
        key = f"2019-{r['key'].replace('_', '-')}" if dataset == "2019" else f"2021-{r['key']}"
        return dict(dataset=dataset, day=str(r["day"]), workload_key=key, seed=r["seed"],
                    method="Fixed-DDQN+Guard" if g else "Fixed-DDQN",
                    checkpoint_family="oracle_l2" if family == "oracle" else "estimated_ft",
                    observer_router="E", observer_guard="E" if g else "-", guard=g)
    return f


def _crossed(r):
    router, guard = r["arm"][0], r["arm"][1]
    g = guard != "-"
    return dict(dataset="2019", day=r["day"], workload_key=f"2019-{r['key'].replace('_', '-')}", seed=r["seed"],
                method="Fixed-DDQN+Guard" if g else "Fixed-DDQN", checkpoint_family="oracle_l2",
                observer_router=router, observer_guard=guard, guard=g)


def _feasibility_2019(r):
    return dict(dataset="2019", day=r["day"], workload_key=None, seed=None, method=r["policy"],
                checkpoint_family=None, observer_router="O", observer_guard="-", guard=False)


def _feasibility_2021(r):
    return dict(dataset="2021", day=str(r["day"]), workload_key=None, seed=None, method="audit",
                checkpoint_family=None, observer_router=None, observer_guard=None, guard=None)


HEURISTIC_NAMES = {"LeastWorkload": "LeastWork", "WeightedRR": "WRR"}


def _heuristics(r):
    return dict(dataset="2019", day=None, workload_key=None, seed=None,
                method=HEURISTIC_NAMES.get(r["policy"], r["policy"]), checkpoint_family="none",
                observer_router="O", observer_guard="-", guard=False)


SOURCES = [
    Source("guard2019", compat.GUARD_REF, "Runtime Guard, Azure 2019 d08–09", _guard),
    Source("finetune", compat.FT_REF, "Fine-tuning với Estimated State, d08–09", _finetune),
    Source("temporal", compat.TEMP_REF, "Đánh giá theo thời gian, d12–14", _temporal_like("2019")),
    Source("crossed", compat.CROSS_REF, "Tách quan sát router/guard (OO/OE/EO/EE), d12–14", _crossed),
    Source("transfer2021", compat.TRANSFER_REF, "Chuyển giao sang Azure 2021 (cửa sổ dự trữ)", _temporal_like("2021")),
    Source("heuristics", "results/baseline/heuristics_validation_summary.csv",
           "Heuristic (WRR, LeastWork, SED theo phân vị): bảng tổng hợp 10 trace của source", _heuristics),
    Source("feasibility", "results/baseline/sensitivity/feasibility_paired.csv",
           "Khả thi theo mức tải (cận dưới vi phạm bắt buộc), 2019", _feasibility_2019),
    Source("feasibility", "results/baseline/crossed_observations/feasibility_2021_by_day.csv",
           "Kiểm tra khả thi Azure 2021 theo ngày", _feasibility_2021),
]


def _clean(v):
    if isinstance(v, float) and pd.isna(v):
        return None
    if hasattr(v, "item"):
        return v.item()
    return v


def rows(upstream_dir: Path):
    """Sinh (source, số dòng, cột chuẩn hóa, metrics) cho mọi dòng của mọi nguồn."""
    for src in SOURCES:
        df = pd.read_csv(upstream_dir / src.path)
        for i, rec in enumerate(df.to_dict("records")):
            rec = {k: _clean(v) for k, v in rec.items()}
            norm = src.normalize(rec)
            metrics = {k: v for k, v in rec.items() if k not in ID_COLS and not isinstance(v, str)}
            for k in ("arm", "method", "policy", "observation", "policy_training", "interpretation"):
                if k in rec:
                    metrics[f"source_{k}"] = rec[k]
            yield src, i + 2, norm, metrics  # +2: dòng 1 là header, đếm từ 1

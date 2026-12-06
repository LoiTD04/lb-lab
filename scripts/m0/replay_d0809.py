"""Tái lập bảng đánh giá d08–d09 bằng kernel gốc, không cần dữ liệu thô Azure.

So với:
  results/baseline/guard_evaluation/paired.csv                (bỏ SED-P95: cần percentile p75 từ dữ liệu thô)
  results/finetuning_comparison/reference/results/paired.csv  (checkpoint estimated fine-tune)

Dùng: python replay_d0809.py <lb-lab root> <output dir> [--workers 8] [--limit N]
"""
import argparse
import json
import os
import sys
from concurrent.futures import ProcessPoolExecutor
from pathlib import Path

for _v in ("OPENBLAS_NUM_THREADS", "OMP_NUM_THREADS", "MKL_NUM_THREADS", "NUMBA_NUM_THREADS"):
    os.environ[_v] = "1"

import numpy as np
import pandas as pd

ARGS = None
CTX = {}
METHODS = {  # tên trong paired.csv -> (method, guard, cột dự đoán)
    "Fixed-DDQN": (0, False, "p50"), "Fixed-DDQN+Guard": (0, True, "p50"),
    "RiskOnly": (2, False, "p50"),
    "SED-P50": (1, False, "p50"), "SED-P50+Guard": (1, True, "p50"),
    "SED-P99": (1, False, "p99"), "SED-P99+Guard": (1, True, "p99"),
}
METRICS = ["n", "violations", "violation_rate", "met_budget", "mean_ms", "p95_ms", "p99_ms",
           "override_rate", "wait_bias_ms", "wait_MAE_ms", "brier"]


def paths(root):
    up = root / "upstream/queue-state-observability"
    rw = root / "artifacts/v1.0.0/reconstructed-workloads/outputs/shield_verified"
    ck = root / "artifacts/v1.0.0/checkpoints"
    return up, rw, ck


def init(root):
    import torch
    up, rw, ck = paths(root)
    sys.path.insert(0, str(up / "src/baseline"))
    from deadline_guard import _guard_service_bank
    from routing_simulator import replay
    from replay_io import results, XCOLS
    from simulation_baselines import SPEED, WORKERS
    names, bank, offsets = _guard_service_bank(rw / "inputs/train_d01_d07.csv")
    prefix = np.r_[0., np.cumsum(bank)]
    means = np.diff(prefix[offsets]) / np.diff(offsets)

    def load(path):
        c = torch.load(path, map_location="cpu", weights_only=True)
        w = tuple(np.ascontiguousarray(c["model"]["net." + k].numpy(), dtype=np.float32)
                  for k in ("0.weight", "0.bias", "2.weight", "2.bias", "4.weight", "4.bias"))
        s = np.array([c["scales"][k] for k in ("p50", "p99", "unc", "ia", "res")])
        return s, w

    models = {}
    for seed in range(42, 47):
        models["oracle", seed] = load(next((ck / "outputs/shield_verified/inputs").glob(f"fixed_seed{seed}_lambda2_*/final.pt")))
        models["estimated_fine_tuning", seed] = load(next((ck / "revision/reference/checkpoints").glob(f"seed-{seed}-*/final.pt")))
    CTX.update(names=names, bank=(bank, offsets, prefix, means), models=models, replay=replay,
               results=results, XCOLS=XCOLS, SPEED=SPEED, WORKERS=WORKERS,
               inputs=rw / "source_data/runs/deadline_guard_v1/inputs")


def run_trace(task):
    root, day, rec_seed, jobs = task
    if not CTX:
        init(Path(root))
    frame = pd.read_csv(CTX["inputs"] / f"{day}_{rec_seed}.csv.gz", dtype={"func_id": str},
                        float_precision="round_trip")
    x = np.ascontiguousarray(frame[CTX["XCOLS"]].to_numpy(np.float64))
    ids = frame.func_id.map(CTX["names"]).to_numpy(np.int64)
    preds = {"p50": x[:, 1].copy(), "p99": x[:, 2].copy()}
    rows = []
    for table, seed, family, label, method, guard, pred, estimated in jobs:
        # seed = -1: SED/RiskOnly không dùng mạng, trọng số chỉ để đủ tham số kernel
        scales, weights = CTX["models"][family, seed if seed >= 0 else 42]
        out = CTX["replay"](x, ids, preds[pred], CTX["SPEED"], CTX["WORKERS"], scales, weights,
                            method, guard, estimated, 1., *CTX["bank"], .005, .005)
        m = CTX["results"](x, out)[0]
        rows.append(dict(table=table, day=day, reconstruction_seed=rec_seed, seed=seed, label=label,
                         estimated=estimated, **{k: m[k] for k in METRICS}))
    return rows


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("root", type=Path)
    ap.add_argument("output", type=Path)
    ap.add_argument("--workers", type=int, default=8)
    ap.add_argument("--limit", type=int, default=0)
    a = ap.parse_args()
    up, _, _ = paths(a.root)
    guard_ref = pd.read_csv(up / "results/baseline/guard_evaluation/paired.csv")
    guard_ref = guard_ref[guard_ref.method.isin(METHODS)]
    ft_ref = pd.read_csv(up / "results/finetuning_comparison/reference/results/paired.csv")
    ft_ref = ft_ref[ft_ref.policy_training == "estimated_fine_tuning"]

    tasks = {}
    for r in guard_ref.itertuples():
        method, guard, pred = METHODS[r.method]
        tasks.setdefault((r.day, r.reconstruction_seed), []).append(
            ("guard", r.seed, "oracle", f"{r.method}|{r.observation}", method, guard, pred, r.observation == "estimated"))
    for r in ft_ref.itertuples():
        tasks.setdefault((r.day, r.reconstruction_seed), []).append(
            ("finetune", r.seed, "estimated_fine_tuning", f"ft|guard={r.guard}", 0, bool(r.guard), "p50", True))
    keys = sorted(tasks)[: a.limit or None]
    print(f"{len(keys)} traces, {sum(len(tasks[k]) for k in keys)} replays", flush=True)

    rows = []
    with ProcessPoolExecutor(a.workers) as pool:
        for i, part in enumerate(pool.map(run_trace, [(str(a.root), d, s, tasks[d, s]) for d, s in keys]), 1):
            rows += part
            print(f"  {i}/{len(keys)} traces done", flush=True)
    ours = pd.DataFrame(rows)
    a.output.mkdir(parents=True, exist_ok=True)
    ours.to_csv(a.output / "replays.csv", index=False)

    g = guard_ref.assign(table="guard", label=guard_ref.method + "|" + guard_ref.observation)
    f = ft_ref.assign(table="finetune", label="ft|guard=" + ft_ref.guard.astype(str))
    ref = pd.concat([g, f])[["table", "day", "reconstruction_seed", "seed", "label"] + METRICS]
    m = ours.merge(ref, on=["table", "day", "reconstruction_seed", "seed", "label"], suffixes=("", "_ref"))
    exact = np.ones(len(m), bool)
    for k in METRICS:
        a_, b_ = m[k].astype(float).to_numpy(), m[k + "_ref"].astype(float).to_numpy()
        exact &= np.isclose(a_, b_, rtol=1e-12, atol=0)
    m["exact"] = exact
    m.to_csv(a.output / "comparison.csv", index=False)
    m["group"] = m.table + ":" + m.label
    summary = m.groupby("group").agg(rows=("exact", "size"), exact=("exact", "sum"),
                                     viol_ours=("violation_rate", "mean"), viol_ref=("violation_rate_ref", "mean"),
                                     budget_ours=("met_budget", "sum"),
                                     budget_ref=("met_budget_ref", lambda s: s.astype(str).eq("True").sum()))
    print(summary.to_string())
    print(json.dumps({"rows": int(len(m)), "exact": int(m.exact.sum())}))


if __name__ == "__main__":
    main()

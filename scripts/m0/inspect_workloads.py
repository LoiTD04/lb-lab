"""Thống kê workload và 30 hàm trong release v1.0.0 (phục vụ M0).

Dùng: python inspect_workloads.py <lb-lab root>
"""
import glob
import json
import sys
from pathlib import Path

import numpy as np
import pandas as pd

root = Path(sys.argv[1])
art = root / "artifacts/v1.0.0"
d0809 = sorted(glob.glob(str(art / "reconstructed-workloads/outputs/shield_verified/source_data/runs/deadline_guard_v1/inputs/*.csv.gz")))
temporal = sorted(glob.glob(str(art / "temporal-replay-inputs/**/2019_R0/*.csv*"), recursive=True))
r2021 = sorted(glob.glob(str(art / "**/2021_reserved/*.npz"), recursive=True)) + \
    sorted(glob.glob(str(root / "upstream/queue-state-observability/data/temporal/evidence/inputs/2021_reserved/*.npz")))

print("d08/d09 files:", len(d0809), "| d12-14 files:", len(temporal), "| 2021 npz:", len(r2021))
for p in r2021:
    print("  2021:", Path(p).relative_to(root))

rows = []
funcs = []
for p in d0809 + temporal:
    f = pd.read_csv(p)
    name = Path(p).name.split(".")[0]
    dur = f.arrival.iloc[-1] - f.arrival.iloc[0]
    rows.append(dict(workload=name, n=len(f), minutes=round(dur / 60, 1), rps=round(len(f) / dur, 2),
                     load=round((f.service_demand.sum() / dur) / (1.5 * 4 + 1.0 * 3 + 0.7 * 2), 3)))
    funcs.append(f.groupby("func_id").agg(complexity=("complexity", "first"), est_p50=("est_p50", "first"),
                                          est_p99=("est_p99", "first"), slo=("slo", "first"),
                                          slo_nuniq=("slo", "nunique"), count=("arrival", "size")).assign(workload=name))
w = pd.DataFrame(rows)
w["day"] = w.workload.str[:3]
print(w.groupby("day").agg(files=("n", "size"), n_mean=("n", "mean"), minutes=("minutes", "mean"),
                           rps=("rps", "mean"), load=("load", "mean")).round(2).to_string())
F = pd.concat(funcs).reset_index()
print("slo constant within each workload:", (F.slo_nuniq == 1).all())
per = F.groupby("func_id").agg(complexity=("complexity", "first"), cplx_n=("complexity", "nunique"),
                               est_p50=("est_p50", "first"), est_p50_n=("est_p50", "nunique"),
                               est_p99=("est_p99", "first"), slo=("slo", "first"), slo_n=("slo", "nunique"),
                               share=("count", "sum"))
per["share"] = (per.share / per.share.sum() * 100).round(2)
print(per.sort_values("est_p50").to_string())
print(per.groupby("complexity").agg(funcs=("slo", "size"), share=("share", "sum"),
                                    p50_min=("est_p50", "min"), p50_max=("est_p50", "max")).to_string())
out = root / "work/m0/functions.csv"
per.to_csv(out)
w.to_csv(root / "work/m0/workloads.csv", index=False)
print("saved", out)

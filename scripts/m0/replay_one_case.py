"""Chạy lại một ca temporal (phase B) bằng kernel gốc, in số vi phạm deadline và override.

Dùng: python replay_one_case.py <workspace/temporal> <workload_key> <seed> <arm>
  arm: oracle_off | oracle_on | estimated_off | estimated_on
"""
import json
import sys
from pathlib import Path

import numpy as np
import pandas as pd
import torch

root = Path(sys.argv[1]).resolve()
key, seed, arm = sys.argv[2], int(sys.argv[3]), sys.argv[4]
sys.path.insert(0, str(root / "code/release"))
from replay_io import XCOLS, results  # noqa: E402
from routing_simulator import replay  # noqa: E402
from simulation_baselines import SPEED, WORKERS  # noqa: E402

evidence = root / "evidence"
protocol = json.loads((evidence / "protocol.json").read_text(encoding="utf-8"))
fixed = protocol["fixed"]
source = evidence / "inputs" / "2019_R0"
index = json.loads((source / "manifest.json").read_text(encoding="utf-8"))
rec = index["traces"][key]

mode, flag = arm.split("_")
ck = torch.load(root / f"inputs/checkpoints/{mode}/seed{seed}.pt", map_location="cpu", weights_only=True)
scales = np.asarray([ck["scales"][f] for f in ("p50", "p99", "unc", "ia", "res")])
weights = tuple(np.ascontiguousarray(ck["model"][f"net.{i}.{p}"].numpy(), dtype=np.float32)
                for i in (0, 2, 4) for p in ("weight", "bias"))
with np.load(root / "inputs/guard_demand_bank_2019.npz", allow_pickle=False) as saved:
    bank = tuple(saved[n] for n in ("bank", "offsets", "prefix", "means"))
    names = {f: j for j, f in enumerate(saved["functions"].tolist())}

frame = pd.read_csv(source / rec["filename"], dtype=rec["dtypes"], float_precision="round_trip")
x = np.ascontiguousarray(frame[XCOLS].to_numpy(np.float64))
ids = frame["func_id"].astype(str).map(names).to_numpy(np.int64)
out = replay(x, ids, x[:, 1].copy(), SPEED, WORKERS, scales, weights, 0, flag == "on", True,
             fixed["residual_scale"], *bank, fixed["guard_trigger"], fixed["guard_improvement"])
r = results(x, out[:, :10])[0]
print(json.dumps({k: r[k] for k in ("violations", "overrides", "mean_ms") if k in r}))

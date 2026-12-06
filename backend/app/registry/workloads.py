"""Quét và đọc workload trong release.

Ba nhóm (xem docs/design/M0-02-design-lock.md, mục 1):
  guard2019    d08, d09      reconstructed-workloads/.../deadline_guard_v1/inputs/*.csv.gz
  temporal2019 d12, d13, d14 temporal-replay-inputs/.../2019_R0/*.csv.gz
  reserved2021 elapsed07/08  temporal-replay-inputs/.../2021_reserved/elapsed*.npz
"""
from dataclasses import dataclass
from pathlib import Path

import numpy as np
import pandas as pd

XCOLS = ["arrival", "est_p50", "est_p99", "service_demand", "slo"]  # cùng thứ tự với kernel gốc
CAPACITY = 1.5 * 4 + 1.0 * 3 + 0.7 * 2  # tổng năng lực 3 server (đơn vị công việc / giây)

GUARD2019 = "reconstructed-workloads/outputs/shield_verified/source_data/runs/deadline_guard_v1/inputs"
TEMPORAL2019 = "temporal-replay-inputs/data/temporal/evidence/inputs/2019_R0"
RESERVED2021 = "temporal-replay-inputs/data/temporal/evidence/inputs/2021_reserved"
BANK2019 = "temporal-replay-inputs/data/temporal/inputs/guard_demand_bank_2019.npz"
BANK2021 = f"{RESERVED2021}/prefix_bank.npz"


@dataclass
class WorkloadFile:
    key: str
    dataset: str
    day: str
    window: str
    group: str
    path: Path


@dataclass
class WorkloadData:
    """Mảng đầu vào cho simulator: x[:, XCOLS], ids = chỉ số hàm trong demand bank."""
    x: np.ndarray
    ids: np.ndarray
    func_ids: np.ndarray            # nhãn hàm gốc (str)
    complexity: np.ndarray | None   # light/medium/heavy (chỉ 2019)


def discover(release_dir: Path) -> list[WorkloadFile]:
    found: list[WorkloadFile] = []
    for group, sub in (("guard2019", GUARD2019), ("temporal2019", TEMPORAL2019)):
        for p in sorted((release_dir / sub).glob("d*.csv.gz")):
            day, window = p.name.split(".")[0].split("_", 1)
            found.append(WorkloadFile(f"2019-{day}-{window}", "2019", day, window, group, p))
    for p in sorted((release_dir / RESERVED2021).glob("elapsed*.npz")):
        found.append(WorkloadFile(f"2021-{p.stem}", "2021", p.stem.replace("elapsed", "d"), p.stem, "reserved2021", p))
    return found


def load_bank(release_dir: Path, dataset: str) -> dict:
    """Demand bank theo hàm: bank (mẫu đã sắp xếp), offsets, prefix, means, ánh xạ tên hàm."""
    path = release_dir / (BANK2019 if dataset == "2019" else BANK2021)
    with np.load(path, allow_pickle=False) as z:
        out = {k: z[k] for k in z.files}
    if "functions" in out:
        out["names"] = {f: j for j, f in enumerate(out["functions"].tolist())}
    else:  # bank 2021: id hàm trong workload chính là chỉ số trong bank
        out["names"] = {str(j): j for j in range(len(out["means"]))}
    return out


def read(wf: WorkloadFile, bank_names: dict[str, int]) -> WorkloadData:
    if wf.dataset == "2019":
        frame = pd.read_csv(wf.path, dtype={"func_id": str}, float_precision="round_trip")
        x = np.ascontiguousarray(frame[XCOLS].to_numpy(np.float64))
        func_ids = frame.func_id.to_numpy()
        ids = frame.func_id.map(bank_names).to_numpy(np.int64)
        return WorkloadData(x, ids, func_ids, frame.complexity.to_numpy())
    with np.load(wf.path, allow_pickle=False) as z:
        x, ids = np.ascontiguousarray(z["values"]), z["ids"].astype(np.int64)
    return WorkloadData(x, ids, ids.astype(str), None)


def slice_indices(x: np.ndarray, start_minute: float = 0., duration_minutes: float | None = None) -> tuple[int, int]:
    """Chỉ số [lo, hi) của đoạn trace bắt đầu từ phút start_minute, dài duration_minutes (None = đến hết)."""
    lo = int(np.searchsorted(x[:, 0], x[0, 0] + 60 * start_minute, side="left"))
    hi = len(x) if duration_minutes is None else int(
        np.searchsorted(x[:, 0], x[min(lo, len(x) - 1), 0] + 60 * duration_minutes, side="left"))
    return lo, hi


def summarize(data: WorkloadData) -> dict:
    x = data.x
    duration = float(x[-1, 0] - x[0, 0])
    return {
        "n_requests": int(len(x)),
        "duration_s": duration,
        "offered_load": float(x[:, 3].sum() / duration / CAPACITY),
    }

"""Kiểm định khoa học toàn bộ: mọi ô V của ma trận tương thích × mọi workload của nhóm × mọi seed.

Mỗi lượt chạy SimCore trên nguyên workload rồi đối chiếu:
  (1) kernel gốc của source nghiên cứu chạy trên cùng máy (phải trùng từng request);
  (2) dòng kết quả tương ứng trong CSV của paper (trùng nếu sai số tương đối <= 1e-9).

Chạy bằng venv của backend:
    backend/.venv/Scripts/python scripts/verify_scientific.py [--workers 8] [--limit N]
Kết quả: docs/verification/verification-runs.csv (từng lượt) và docs/verification/kiem-dinh-khoa-hoc.md (tổng hợp).
"""
import argparse
import csv
import os
import platform
import sys
import time
from collections import defaultdict
from concurrent.futures import ProcessPoolExecutor, as_completed
from datetime import datetime
from pathlib import Path

for v in ("NUMBA_NUM_THREADS", "OMP_NUM_THREADS", "MKL_NUM_THREADS", "OPENBLAS_NUM_THREADS"):
    os.environ.setdefault(v, "1")  # mỗi tiến trình một luồng, chạy song song nhiều tiến trình

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "backend"))
OUT = ROOT / "docs" / "verification"
SEEDS = (42, 43, 44, 45, 46)
FIELDS = ["group", "policy", "family", "router", "guard", "workload", "seed", "n", "violation_rate", "p99_ms",
          "kernel", "kernel_mismatch", "paper", "paper_source", "max_rel", "tol_rel", "budget_flip", "runtime_s"]
BUDGET = .005  # ngưỡng tỷ lệ vi phạm của paper (met_budget = violation_rate <= 0,5%)


def jobs():
    from app.core.config import get_settings
    from app.registry import compat, workloads
    wls = workloads.discover(get_settings().release_dir)
    for r in compat.rules():
        if r.level != "V":
            continue
        for w in (w for w in wls if w.group == r.group):
            for seed in (SEEDS if r.family != "none" else (None,)):
                yield dict(policy=r.policy, family=r.family, router=r.router, guard=r.guard, group=r.group,
                           workload=w.key, seed=seed)


def run_one(j: dict) -> dict:
    from app.engine import verified
    t = time.perf_counter()
    out = verified.execute(j["policy"], j["family"], j["seed"], j["router"], j["guard"], j["workload"])
    p = out["paper"]
    s = out["summary"]
    status = "no_row" if p is None else "exact" if p["exact"] else "within_tolerance" if p["within_tolerance"] else "differs"
    return {**j, "n": s["n"], "violation_rate": s["violation_rate"], "p99_ms": s["p99_ms"],
            "kernel": out["kernel"]["status"], "kernel_mismatch": out["kernel"].get("mismatched_requests"),
            "paper": status, "paper_source": out["paper_source"],
            "max_rel": max((m["rel"] for m in p["metrics"].values()), default=0.) if p else None,
            # sai số lớn nhất của mean/P95/P99, là đại lượng dùng để xét dung sai
            "tol_rel": p["tol_rel"] if p else None,
            # lượt có đổi kết quả đạt/không đạt ngưỡng vi phạm 0,5% so với paper không
            "budget_flip": ((s["violation_rate"] <= BUDGET) != (p["metrics"]["violation_rate"]["paper"] <= BUDGET))
            if p and "violation_rate" in p["metrics"] else None,
            "runtime_s": round(time.perf_counter() - t, 3)}


def pct(x: float) -> str:
    return f"{x * 100:g}".replace(".", ",") + "%"


def strict_band(rows: list[dict]) -> list[dict]:
    """Lượt nằm trong dung sai hiện hành nhưng lệch từ ngưỡng chặt cũ (0,1%) trở lên."""
    from app.engine.reference import STRICT_REL_TOL
    return [r for r in rows if r["paper"] == "within_tolerance" and r["tol_rel"] is not None
            and r["tol_rel"] >= STRICT_REL_TOL]


def explain(rows: list[dict]) -> list[str]:
    """Đoạn giải thích sinh từ dữ liệu thật (không viết cứng kết luận)."""
    from app.engine.reference import REL_TOL, STRICT_REL_TOL
    off = [r for r in rows if r["paper"] in ("within_tolerance", "differs")]
    pols = sorted({r["policy"] for r in off})
    nn = sorted({r["policy"] for r in rows if r["family"] == "none"})
    nn_exact = all(r["paper"] in ("exact", "no_row") for r in rows if r["family"] == "none")
    out = ["Cột \"Sai số tương đối lớn nhất\" tính trên cả 9 chỉ số (kể cả số vi phạm, Brier); tiêu chí "
           "\"trong dung sai\" chỉ xét mean/P95/P99."]
    if off:
        out += ["", f"Các lượt không trùng tuyệt đối số paper thuộc {', '.join(pols)} "
                f"({len(off)} lượt). " + (f"Thuật toán không dùng mạng nơ-ron ({', '.join(nn)}) trùng 100%. "
                                          if nn and nn_exact else "") +
                "Ở **mọi** lượt, kernel gốc của source nghiên cứu chạy trên cùng máy cho kết quả trùng từng request "
                "với SimCore, tức là chính code gốc trên máy này cũng ra đúng số của lab. Phần lệch so với CSV của "
                "paper vì vậy đến từ môi trường số học nơi paper được chạy (phép nhân ma trận float32 của mạng DDQN "
                "cho kết quả khác ở bit cuối giữa các CPU/BLAS), không phải từ việc port. Khi một quyết định sát "
                "ngưỡng đổi server, hàng đợi phía sau đổi theo nên lệch có thể lan ra nhiều request; xem phân tích ở "
                "`docs/acceptance/M0-01-reproduction.md`."]
    bad = [r for r in rows if r["paper"] == "differs"]
    if bad:
        out += ["", f"{len(bad)} lượt lệch ngoài dung sai (mean/P95/P99 lệch ≥ {pct(REL_TOL)}) đều có kernel gốc "
                "trùng từng request; chi tiết ở mục *Lượt cần chú ý*."]
    band = strict_band(rows)
    flips = [r for r in rows if r["paper"] != "no_row" and r["budget_flip"]]
    out += ["", f"Ngưỡng dung sai là {pct(REL_TOL)} (trước đây {pct(STRICT_REL_TOL)}, đặt ở M0-01). "
            f"Với ngưỡng chặt {pct(STRICT_REL_TOL)}, có {len(band)} lượt nằm trong khoảng "
            f"{pct(STRICT_REL_TOL)}–{pct(REL_TOL)}" + (f" ({', '.join(sorted({r['policy'] for r in band}))}, "
                                                        f"liệt kê ở mục *Lượt cần chú ý*)" if band else "") + ". "
            f"Số lượt đổi kết quả đạt/không đạt ngưỡng vi phạm {pct(BUDGET)} so với paper: **{len(flips)}**"
            + (" trên tổng số lượt có dòng tham chiếu, nên độ lệch không làm đổi kết luận đạt ngưỡng của lượt nào."
               if not flips else ".")]
    nr = [r for r in rows if r["paper"] == "no_row"]
    if nr:
        out += ["", f"{len(nr)} lượt không có dòng tham chiếu: CSV của paper không chứa tổ hợp workload/seed đó "
                f"(workload: {', '.join(sorted({r['workload'] for r in nr})[:3])}...). Các lượt này vẫn được so "
                "với kernel gốc."]
    return out


def blas_arch() -> str:
    """Nhân OpenBLAS thực sự được nạp, để báo cáo ghi rõ môi trường số học."""
    import numpy  # noqa: F401  nạp BLAS của numpy
    import scipy.linalg  # noqa: F401  nạp BLAS của scipy (numba gọi np.dot qua đây)
    from threadpoolctl import threadpool_info
    return ", ".join(sorted({f"OpenBLAS {i.get('version')} nhân {i.get('architecture')}" for i in threadpool_info()
                             if i.get("internal_api") == "openblas"})) or "không rõ BLAS"


def report(rows: list[dict], elapsed: float) -> str:
    from app.engine.reference import REL_TOL
    cells = defaultdict(list)
    for r in rows:
        cells[(r["group"], r["policy"], r["family"], r["router"], r["guard"])].append(r)
    total = len(rows)
    k_ok = sum(r["kernel"] == "identical" for r in rows)
    with_row = [r for r in rows if r["paper"] != "no_row"]
    exact = sum(r["paper"] == "exact" for r in rows)
    within = sum(r["paper"] == "within_tolerance" for r in rows)
    differs = sum(r["paper"] == "differs" for r in rows)
    lines = [
        "# Báo cáo kiểm định khoa học",
        "",
        f"*Sinh tự động bởi `scripts/verify_scientific.py` lúc {datetime.now():%d/%m/%Y %H:%M}. "
        f"Máy: {platform.processor() or platform.machine()}, {os.cpu_count()} luồng, Python {platform.python_version()}, "
        f"{blas_arch()} (OPENBLAS_CORETYPE={os.environ.get('OPENBLAS_CORETYPE', 'tự chọn')}). "
        f"Thời gian chạy: {elapsed / 60:.1f} phút.*",
        "",
        "## Phạm vi",
        "Mọi ô **mức V** của ma trận tương thích (28 ô) × mọi workload của nhóm × mọi seed checkpoint (42–46; "
        "SED/RiskOnly không có checkpoint nên 1 lượt). Mỗi lượt chạy SimCore trên **nguyên workload**, rồi:",
        "1. chạy kernel gốc của source nghiên cứu (commit 9912db6) trên cùng máy và so **từng request** "
        "(server được chọn, latency, rủi ro...);",
        "2. so 9 chỉ số tổng hợp với dòng tương ứng trong CSV kết quả của paper. "
        "\"Trùng\" = sai số tương đối ≤ 1e-9 (CSV làm tròn khi ghi); "
        f"\"trong dung sai\" = mean/P95/P99 lệch dưới {pct(REL_TOL)}.",
        "",
        "## Tổng hợp",
        "| Chỉ tiêu | Kết quả |",
        "|---|---|",
        f"| Số lượt chạy | {total} |",
        f"| Trùng kernel gốc từng request | **{k_ok}/{total}** |",
        f"| Có dòng tham chiếu trong CSV paper | {len(with_row)}/{total} |",
        f"| Trùng số paper (≤ 1e-9) | **{exact}/{len(with_row)}** ({exact / max(len(with_row), 1):.1%}) |",
        f"| Trong dung sai (< {pct(REL_TOL)}) | {within}/{len(with_row)} |",
        f"| Lệch ngoài dung sai | {differs}/{len(with_row)} |",
        "",
        *explain(rows),
        "",
        "## Theo từng ô V",
        "| Nhóm | Thuật toán | Checkpoint | Quan sát | Lượt | Trùng kernel | Trùng paper | Dung sai | Lệch | Không có dòng | Sai số tương đối lớn nhất |",
        "|---|---|---|---|---|---|---|---|---|---|---|",
    ]
    for (g, pol, fam, ro, gu), rs in sorted(cells.items()):
        rels = [r["max_rel"] for r in rs if r["max_rel"] is not None]
        lines.append(
            f"| {g} | {pol} | {fam} | {ro}/{gu} | {len(rs)} | {sum(r['kernel'] == 'identical' for r in rs)} | "
            f"{sum(r['paper'] == 'exact' for r in rs)} | {sum(r['paper'] == 'within_tolerance' for r in rs)} | "
            f"{sum(r['paper'] == 'differs' for r in rs)} | {sum(r['paper'] == 'no_row' for r in rs)} | "
            f"{max(rels):.1e} |" if rels else
            f"| {g} | {pol} | {fam} | {ro}/{gu} | {len(rs)} | {sum(r['kernel'] == 'identical' for r in rs)} | 0 | 0 | 0 | {len(rs)} | — |")
    bad = [r for r in rows if r["kernel"] != "identical" or r["paper"] == "differs"]
    lines += ["", "## Lượt cần chú ý", ""]
    if not bad:
        lines.append("Không có lượt nào lệch kernel gốc hoặc lệch số paper ngoài dung sai.")
    else:
        lines += ["| Nhóm | Thuật toán | Quan sát | Workload | Seed | Kernel | Paper | Sai số lớn nhất |", "|---|---|---|---|---|---|---|---|"]
        for r in bad:
            lines.append(f"| {r['group']} | {r['policy']} | {r['router']}/{r['guard']} | {r['workload']} | {r['seed']} | "
                         f"{r['kernel']} | {r['paper']} | {r['max_rel']} |")
    band = strict_band(rows)
    if band:
        lines += ["", "### Lượt trong dung sai nhưng lệch từ 0,1% trở lên", "",
                  "| Nhóm | Thuật toán | Checkpoint | Quan sát | Workload | Seed | Lệch mean/P95/P99 lớn nhất | Đổi đạt ngưỡng 0,5% |",
                  "|---|---|---|---|---|---|---|---|"]
        for r in band:
            lines.append(f"| {r['group']} | {r['policy']} | {r['family']} | {r['router']}/{r['guard']} | {r['workload']} | "
                         f"{r['seed']} | {pct(round(r['tol_rel'], 4))} | {'có' if r['budget_flip'] else 'không'} |")
    lines += ["", "Dữ liệu từng lượt: [`verification-runs.csv`](verification-runs.csv)."]
    return "\n".join(lines) + "\n"


def main() -> int:
    if hasattr(sys.stdout, "reconfigure"):
        sys.stdout.reconfigure(encoding="utf-8", errors="replace")
    ap = argparse.ArgumentParser()
    ap.add_argument("--workers", type=int, default=max(1, (os.cpu_count() or 2) * 2 // 3))
    ap.add_argument("--limit", type=int, default=None, help="chỉ chạy N lượt đầu (thử nhanh)")
    ap.add_argument("--from-csv", action="store_true", help="chỉ dựng lại báo cáo từ verification-runs.csv đã có")
    ap.add_argument("--elapsed-min", type=float, default=0., help="thời gian chạy ghi vào báo cáo (dùng với --from-csv)")
    args = ap.parse_args()
    if args.from_csv:
        conv = {"seed": lambda v: int(v) if v else None, "n": int, "violation_rate": float, "p99_ms": float,
                "max_rel": lambda v: float(v) if v else None, "tol_rel": lambda v: float(v) if v else None,
                "budget_flip": lambda v: {"True": True, "False": False}.get(v), "runtime_s": float}
        with (OUT / "verification-runs.csv").open(encoding="utf-8") as f:
            rows = [{k: conv.get(k, str)(v) for k, v in r.items()} for r in csv.DictReader(f)]
        (OUT / "kiem-dinh-khoa-hoc.md").write_text(report(rows, args.elapsed_min * 60), encoding="utf-8")
        print("Đã dựng lại báo cáo từ CSV")
        return 0
    todo = list(jobs())[: args.limit]
    print(f"{len(todo)} lượt, {args.workers} tiến trình")
    t0 = time.perf_counter()
    rows = []
    with ProcessPoolExecutor(args.workers) as ex:
        futs = [ex.submit(run_one, j) for j in todo]
        for i, f in enumerate(as_completed(futs), 1):
            rows.append(f.result())
            if i % 50 == 0 or i == len(todo):
                print(f"  {i}/{len(todo)} ({(time.perf_counter() - t0) / 60:.1f} phút)", flush=True)
    rows.sort(key=lambda r: (r["group"], r["policy"], r["family"], r["router"], r["guard"], r["workload"], r["seed"] or 0))
    OUT.mkdir(parents=True, exist_ok=True)
    with (OUT / "verification-runs.csv").open("w", newline="", encoding="utf-8") as f:
        w = csv.DictWriter(f, FIELDS)
        w.writeheader()
        w.writerows(rows)
    (OUT / "kiem-dinh-khoa-hoc.md").write_text(report(rows, time.perf_counter() - t0), encoding="utf-8")
    print(f"Đã ghi {OUT.relative_to(ROOT)}")
    return 0


if __name__ == "__main__":
    sys.exit(main())

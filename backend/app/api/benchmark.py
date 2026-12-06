"""API của Benchmark Explorer: đọc kết quả gốc đã nạp vào benchmark_results."""
import csv
import io

import pandas as pd
from fastapi import APIRouter, Depends, HTTPException
from fastapi.responses import StreamingResponse
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.core.db import get_db
from app.models import BenchmarkResult
from app.registry.benchmarks import SOURCES

router = APIRouter(prefix="/api/benchmark", tags=["benchmark"])

CONFIG = ["method", "checkpoint_family", "observer_router", "observer_guard"]
SUMMARY_METRICS = ["violation_rate", "mean_ms", "p95_ms", "p99_ms", "override_rate", "wait_MAE_ms", "brier"]


@router.get("/sources")
def sources(db: Session = Depends(get_db)):
    counts = dict(db.execute(select(BenchmarkResult.source_file, func.count()).group_by(BenchmarkResult.source_file)).all())
    out: dict[str, dict] = {}
    for s in SOURCES:
        g = out.setdefault(s.family_group, {"family_group": s.family_group, "rows": 0, "files": []})
        g["files"].append({"path": s.path, "title": s.title, "rows": counts.get(s.path, 0)})
        g["rows"] += counts.get(s.path, 0)
    return list(out.values())


def _query(db: Session, family_group: str, day: str | None, seed: int | None, method: str | None,
           family: str | None, router_obs: str | None, guard_obs: str | None, workload_key: str | None):
    q = select(BenchmarkResult).where(BenchmarkResult.family_group == family_group)
    for col, val in ((BenchmarkResult.day, day), (BenchmarkResult.seed, seed), (BenchmarkResult.method, method),
                     (BenchmarkResult.checkpoint_family, family), (BenchmarkResult.observer_router, router_obs),
                     (BenchmarkResult.observer_guard, guard_obs), (BenchmarkResult.workload_key, workload_key)):
        if val is not None and val != "":
            q = q.where(col == val)
    return db.scalars(q.order_by(BenchmarkResult.source_file, BenchmarkResult.source_row)).all()


def _row(r: BenchmarkResult) -> dict:
    return {"id": r.id, "source_file": r.source_file, "source_row": r.source_row, "dataset": r.dataset,
            "day": r.day, "workload_key": r.workload_key, "seed": r.seed, "method": r.method,
            "checkpoint_family": r.checkpoint_family, "observer_router": r.observer_router,
            "observer_guard": r.observer_guard, "guard": r.guard, "metrics": r.metrics}


@router.get("/rows")
def rows(family_group: str, day: str | None = None, seed: int | None = None, method: str | None = None,
         family: str | None = None, router_obs: str | None = None, guard_obs: str | None = None,
         workload_key: str | None = None, db: Session = Depends(get_db)):
    return [_row(r) for r in _query(db, family_group, day, seed, method, family, router_obs, guard_obs, workload_key)]


@router.get("/summary")
def summary(family_group: str, day: str | None = None, seed: int | None = None, db: Session = Depends(get_db)):
    """Trung bình theo cấu hình (gộp mọi workload và seed đã lọc). Đúng cách tổng hợp của paper:
    trung bình tỉ lệ vi phạm của từng dòng, và đếm số dòng đạt ngưỡng 0,5%."""
    rs = _query(db, family_group, day, seed, None, None, None, None, None)
    if not rs:
        return []
    df = pd.DataFrame([{**{c: getattr(r, c) for c in CONFIG}, **r.metrics} for r in rs])
    for c in CONFIG:
        df[c] = df[c].fillna("-")
    out = []
    for keys, g in df.groupby(CONFIG, sort=False):
        item = dict(zip(CONFIG, keys))
        item["rows"] = len(g)
        for m in SUMMARY_METRICS:
            if m in g and g[m].notna().any():
                item[m] = float(g[m].mean())
        if "met_budget" in g:
            item["met_budget"] = int(g["met_budget"].astype(bool).sum())
        out.append(item)
    return out


@router.get("/export.csv")
def export(family_group: str, day: str | None = None, seed: int | None = None, method: str | None = None,
           db: Session = Depends(get_db)):
    rs = _query(db, family_group, day, seed, method, None, None, None, None)
    if not rs:
        raise HTTPException(404, "Không có dòng nào khớp bộ lọc")
    meta = ["source_file", "source_row", "dataset", "day", "workload_key", "seed", "method", "checkpoint_family",
            "observer_router", "observer_guard", "guard"]
    keys: list[str] = []
    for r in rs:
        keys += [k for k in r.metrics if k not in keys]
    buf = io.StringIO()
    w = csv.writer(buf)
    w.writerow(meta + keys)
    for r in rs:
        d = _row(r)
        w.writerow([d[k] for k in meta] + [r.metrics.get(k) for k in keys])
    buf.seek(0)
    return StreamingResponse(iter([buf.getvalue()]), media_type="text/csv",
                             headers={"Content-Disposition": f'attachment; filename="benchmark_{family_group}.csv"'})

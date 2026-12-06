"""API của Verified Simulation và lịch sử thí nghiệm."""
import csv
import io

import numpy as np
from fastapi import APIRouter, Depends, HTTPException
from fastapi.responses import StreamingResponse
from pydantic import BaseModel
from sqlalchemy import select
from sqlalchemy.orm import Session, sessionmaker

from app.core.config import get_settings
from app.core.db import SessionLocal, get_db
from app.engine import history, verified
from app.engine.policies import POLICIES
from app.models import Experiment, JobLog, Workload

router = APIRouter(prefix="/api", tags=["experiments"])


def get_session_factory() -> sessionmaker:
    return SessionLocal


class VerifiedRunIn(BaseModel):
    policy: str
    family: str = "none"
    seed: int | None = None
    router: str
    guard: str = "-"
    workload_key: str
    title: str | None = None


class FastArmIn(BaseModel):
    label: str | None = None
    policy: str
    family: str = "none"
    seed: int | None = None
    router: str
    guard: str = "-"


class FastRunIn(BaseModel):
    workload_key: str
    arms: list[FastArmIn]
    start_minute: float = 0.
    duration_minutes: float | None = None
    title: str | None = None


@router.get("/policies")
def policies():
    return [{"name": p.name, "label": p.label, "uses_model": p.uses_model, "oracle_only": p.oracle_only,
             "guard": p.guard or p.name == "RiskOnly"} for p in POLICIES.values()]


@router.post("/verified/runs", status_code=202)
def create_verified(body: VerifiedRunIn, db: Session = Depends(get_db),
                    factory: sessionmaker = Depends(get_session_factory)):
    try:
        exp = verified.create(db, body.policy, body.family, body.seed, body.router, body.guard,
                              body.workload_key, body.title)
    except verified.ConfigError as e:
        raise HTTPException(422, str(e))
    verified.submit(factory, exp.id)
    return {"id": exp.id, "status": exp.status}


@router.post("/compare/fast", status_code=202)
def create_fast(body: FastRunIn, db: Session = Depends(get_db),
                factory: sessionmaker = Depends(get_session_factory)):
    try:
        exp = verified.create_fast(db, body.workload_key, [a.model_dump() for a in body.arms], body.start_minute,
                                   body.duration_minutes, body.title)
    except (verified.ConfigError, KeyError) as e:
        raise HTTPException(422, str(e))
    verified.submit(factory, exp.id)
    return {"id": exp.id, "status": exp.status}


@router.post("/experiments/{exp_id}/rerun", status_code=202)
def rerun(exp_id: int, db: Session = Depends(get_db), factory: sessionmaker = Depends(get_session_factory)):
    try:
        new = history.start_rerun(db, factory, exp_id)
    except verified.ConfigError as e:
        raise HTTPException(422, str(e))
    return {"id": new.id, "status": new.status}


SLIM_DROP = ("analysis", "session")   # phần nặng, chỉ trả về ở trang chi tiết


def _arm(db: Session, a, slim: bool = False) -> dict:
    wl = db.get(Workload, a.workload_id)
    r = a.result
    return {
        "id": a.id, "label": a.label, "policy": a.policy, "family": a.family, "seed": a.seed,
        "observer_router": a.observer_router, "observer_guard": a.observer_guard,
        "workload_key": wl.key if wl else None, "workload_group": wl.group if wl else None,
        "result": None if r is None else {
            "n": r.n, "violations": r.violations, "violation_rate": r.violation_rate, "met_budget": r.met_budget,
            "mean_ms": r.mean_ms, "p95_ms": r.p95_ms, "p99_ms": r.p99_ms, "overrides": r.overrides,
            "override_rate": r.override_rate, "wait_bias_ms": r.wait_bias_ms, "wait_mae_ms": r.wait_mae_ms,
            "runtime_s": r.runtime_s, "has_log": bool(r.log_path),
            "live": "session" in (r.ref_delta or {}),   # lưu từ phiên tương tác (chạy lại bằng replay)
            "check": {**{k: v for k, v in (r.ref_delta or {}).items() if not (slim and k in SLIM_DROP)},
                      **({} if slim or "session" not in (r.ref_delta or {})
                         else {"session": history.session_payload(r.ref_delta)})}},
        "slice_start": a.slice_start, "slice_end": a.slice_end, "load_scale": a.load_scale,
    }


def _experiment(db: Session, e: Experiment, logs: bool = False, slim: bool = False) -> dict:
    d = {"id": e.id, "mode": e.mode, "kind": e.kind, "title": e.title, "status": e.status, "error": e.error,
         "created_at": e.created_at, "finished_at": e.finished_at, "arms": [_arm(db, a, slim) for a in e.arms],
         "injections": len(e.injections)}
    if logs:
        d["logs"] = [{"ts": j.ts, "level": j.level, "message": j.message} for j in
                     db.scalars(select(JobLog).where(JobLog.experiment_id == e.id).order_by(JobLog.id))]
    return d


@router.get("/experiments")
def list_experiments(mode: str | None = None, kind: str | None = None, limit: int = 50,
                     db: Session = Depends(get_db)):
    q = select(Experiment).order_by(Experiment.id.desc()).limit(min(limit, 500))
    if mode:
        q = q.where(Experiment.mode == mode)
    if kind:
        q = q.where(Experiment.kind == kind)
    return [_experiment(db, e, slim=True) for e in db.scalars(q)]


@router.get("/experiments/{exp_id}")
def get_experiment(exp_id: int, db: Session = Depends(get_db)):
    e = db.get(Experiment, exp_id)
    if e is None:
        raise HTTPException(404, "Không có thí nghiệm này")
    db.refresh(e)
    return _experiment(db, e, logs=True)


@router.get("/experiments/{exp_id}/arms/{arm_id}/requests.csv")
def export_requests(exp_id: int, arm_id: int, db: Session = Depends(get_db)):
    e = db.get(Experiment, exp_id)
    arm = next((a for a in e.arms if a.id == arm_id), None) if e else None
    if arm is None or arm.result is None or not arm.result.log_path:
        raise HTTPException(404, "Chưa có kết quả từng request")
    data = np.load(get_settings().runs_dir / arm.result.log_path)
    cols = ["latency", "action", "proposal", "risk", "wait"]
    buf = io.StringIO()
    w = csv.writer(buf)
    w.writerow(["request"] + cols)
    for i, row in enumerate(zip(*(data[c] for c in cols))):
        w.writerow([i, *(v.item() for v in row)])
    buf.seek(0)
    return StreamingResponse(iter([buf.getvalue()]), media_type="text/csv",
                             headers={"Content-Disposition": f'attachment; filename="exp{exp_id}_arm{arm_id}.csv"'})


BOM = "\ufeff"  # để Excel đọc đúng tiếng Việt
SUMMARY_COLS = ["label", "policy", "family", "seed", "observer_router", "observer_guard", "workload_key",
                "slice_start", "slice_end", "load_scale", "n", "violations", "violation_rate", "met_budget",
                "mean_ms", "p95_ms", "p99_ms", "overrides", "override_rate", "runtime_s", "level", "kernel",
                "paper_status"]


def _paper_status(p: dict | None) -> str | None:
    if p is None:
        return None
    return "exact" if p["exact"] else ("within_tolerance" if p["within_tolerance"] else "differs")


@router.get("/experiments/{exp_id}/summary.csv")
def export_summary(exp_id: int, db: Session = Depends(get_db)):
    """Bảng tổng hợp mỗi arm một dòng, kèm mode và trạng thái đối chiếu."""
    e = db.get(Experiment, exp_id)
    if e is None:
        raise HTTPException(404, "Không có thí nghiệm này")
    buf = io.StringIO()
    w = csv.writer(buf)
    w.writerow(["experiment", "mode", "kind", "title"])
    w.writerow([e.id, e.mode, e.kind, e.title])
    w.writerow([])
    w.writerow(SUMMARY_COLS)
    for a in e.arms:
        d = _arm(db, a, slim=True)
        r = d["result"] or {}
        chk = r.get("check") or {}
        row = {**d, **r, "level": chk.get("level"), "kernel": (chk.get("kernel") or {}).get("status"),
               "paper_status": _paper_status(chk.get("paper"))}
        w.writerow([row.get(c) for c in SUMMARY_COLS])
    return StreamingResponse(iter([BOM + buf.getvalue()]), media_type="text/csv; charset=utf-8",
                             headers={"Content-Disposition": f'attachment; filename="exp{exp_id}_summary.csv"'})

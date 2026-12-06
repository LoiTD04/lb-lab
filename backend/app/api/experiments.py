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
from app.engine import verified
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


def _arm(db: Session, a) -> dict:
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
            "runtime_s": r.runtime_s, "check": r.ref_delta},
    }


def _experiment(db: Session, e: Experiment, logs: bool = False) -> dict:
    d = {"id": e.id, "mode": e.mode, "kind": e.kind, "title": e.title, "status": e.status, "error": e.error,
         "created_at": e.created_at, "finished_at": e.finished_at, "arms": [_arm(db, a) for a in e.arms]}
    if logs:
        d["logs"] = [{"ts": j.ts, "level": j.level, "message": j.message} for j in
                     db.scalars(select(JobLog).where(JobLog.experiment_id == e.id).order_by(JobLog.id))]
    return d


@router.get("/experiments")
def list_experiments(mode: str | None = None, limit: int = 50, db: Session = Depends(get_db)):
    q = select(Experiment).order_by(Experiment.id.desc()).limit(min(limit, 500))
    if mode:
        q = q.where(Experiment.mode == mode)
    return [_experiment(db, e) for e in db.scalars(q)]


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

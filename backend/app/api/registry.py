"""API tra cứu tài nguyên thực nghiệm: artifact, workload, checkpoint, ma trận tương thích.
Danh sách hàm cho phiên mô phỏng được gửi qua WebSocket (app/session), không qua API này."""
from fastapi import APIRouter, Depends
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.api import schemas
from app.core.config import get_settings
from app.core.db import get_db
from app.models import ArtifactFile, Checkpoint, CompatRule, Workload
from app.registry import sync

router = APIRouter(prefix="/api", tags=["registry"])


@router.get("/artifacts", response_model=schemas.ArtifactSummary)
def artifact_summary(db: Session = Depends(get_db)):
    release = get_settings().release
    rows = db.execute(select(ArtifactFile.status, func.count()).where(ArtifactFile.release == release)
                      .group_by(ArtifactFile.status)).all()
    bad = db.scalars(select(ArtifactFile.path).where(ArtifactFile.release == release,
                                                    ArtifactFile.status == "mismatch")).all()
    by_status = {s: n for s, n in rows}
    return schemas.ArtifactSummary(release=release, total=sum(by_status.values()), by_status=by_status,
                                   mismatches=list(bad))


@router.post("/artifacts/sync")
def artifact_sync(db: Session = Depends(get_db)):
    """Kiểm lại checksum và nạp lại registry (mất khoảng 1 phút)."""
    return sync.run(db)


@router.get("/workloads", response_model=list[schemas.WorkloadOut])
def list_workloads(group: str | None = None, dataset: str | None = None, db: Session = Depends(get_db)):
    q = select(Workload)
    if group:
        q = q.where(Workload.group == group)
    if dataset:
        q = q.where(Workload.dataset == dataset)
    return db.scalars(q.order_by(Workload.key)).all()


@router.get("/checkpoints", response_model=list[schemas.CheckpointOut])
def list_checkpoints(db: Session = Depends(get_db)):
    return db.scalars(select(Checkpoint).order_by(Checkpoint.family, Checkpoint.seed)).all()


@router.get("/compat", response_model=list[schemas.CompatOut])
def list_compat(group: str | None = None, db: Session = Depends(get_db)):
    q = select(CompatRule)
    if group:
        q = q.where(CompatRule.workload_group == group)
    return db.scalars(q).all()

"""Đồng bộ artifact vào CSDL: kiểm checksum, nạp workload, hàm, checkpoint, ma trận tương thích.

Chạy: python -m app.registry.sync   (trong thư mục backend/)
"""
import logging

import numpy as np
from sqlalchemy import delete
from sqlalchemy.orm import Session

from app.core.config import Settings, get_settings
from app.core.db import SessionLocal
from app.models import ArtifactFile, BenchmarkResult, Checkpoint, CompatRule, Function, Workload
from app.registry import artifact_verifier, benchmarks, checkpoints, compat, workloads

log = logging.getLogger("sync")


def sync_artifacts(db: Session, s: Settings) -> dict:
    checks = artifact_verifier.verify_release(s.artifacts_dir, s.release, s.upstream_dir)
    db.execute(delete(ArtifactFile).where(ArtifactFile.release == s.release))
    db.add_all(ArtifactFile(release=s.release, path=c.path, bytes=c.bytes, sha256_expected=c.sha256_expected,
                            sha256_actual=c.sha256_actual, reference=c.reference, status=c.status) for c in checks)
    status = {}
    for c in checks:
        status[c.status] = status.get(c.status, 0) + 1
    return status


def sync_workloads(db: Session, s: Settings) -> int:
    hashes = {f.path: (f.sha256_actual, f.status) for f in db.query(ArtifactFile).filter_by(release=s.release)}
    banks = {d: workloads.load_bank(s.release_dir, d) for d in ("2019", "2021")}
    db.execute(delete(Workload))
    db.execute(delete(Function))
    counts: dict[tuple[str, str], int] = {}
    meta: dict[tuple[str, str], dict] = {}
    for wf in workloads.discover(s.release_dir):
        data = workloads.read(wf, banks[wf.dataset]["names"])
        rel = wf.path.relative_to(s.artifacts_dir).as_posix()
        sha, status = hashes.get(rel, (artifact_verifier.sha256_file(wf.path), "no_reference"))
        db.add(Workload(key=wf.key, dataset=wf.dataset, day=wf.day, window=wf.window, group=wf.group,
                        path=rel, sha256=sha, verified=status == "ok", **workloads.summarize(data)))
        fids, n = np.unique(data.func_ids, return_counts=True)
        for fid, c in zip(fids.tolist(), n.tolist()):
            counts[wf.dataset, fid] = counts.get((wf.dataset, fid), 0) + c
            if (wf.dataset, fid) not in meta:
                row = int(np.argmax(data.func_ids == fid))
                meta[wf.dataset, fid] = dict(
                    bank_index=int(data.ids[row]),
                    complexity=None if data.complexity is None else str(data.complexity[row]),
                    est_p50=float(data.x[row, 1]), est_p99=float(data.x[row, 2]), slo=float(data.x[row, 4]))
    _add_functions(db, banks, counts, meta)
    db.flush()
    return db.query(Workload).count()


def _add_functions(db: Session, banks: dict, counts: dict, meta: dict) -> None:
    for dataset in ("2019", "2021"):
        total = sum(c for (d, _), c in counts.items() if d == dataset) or 1
        items = {fid: m for (d, fid), m in meta.items() if d == dataset}
        if dataset == "2021":
            # 2021 không có cột complexity: chia nhóm theo tam phân vị p50 (M0-02, mục 2)
            p50 = np.array([m["est_p50"] for m in items.values()])
            cut = np.quantile(p50, [1 / 3, 2 / 3]) if len(p50) else (0, 0)
            for m in items.values():
                m["complexity"] = "light" if m["est_p50"] <= cut[0] else "medium" if m["est_p50"] <= cut[1] else "heavy"
            # slo của 2021 tính theo từng request, không cố định theo hàm
            for m in items.values():
                m["slo"] = None
        for fid, m in items.items():
            db.add(Function(dataset=dataset, func_id=fid, share=100 * counts[dataset, fid] / total, **m))


def sync_checkpoints(db: Session, s: Settings) -> int:
    hashes = {f.path: (f.sha256_actual, f.status) for f in db.query(ArtifactFile).filter_by(release=s.release)}
    db.execute(delete(Checkpoint))
    for cf in checkpoints.discover(s.release_dir):
        model = checkpoints.load(cf.path)
        rel = cf.path.relative_to(s.artifacts_dir).as_posix()
        sha, status = hashes.get(rel, (artifact_verifier.sha256_file(cf.path), "no_reference"))
        db.add(Checkpoint(family=cf.family, seed=cf.seed, path=rel, sha256=sha, verified=status == "ok",
                          scales=model.scales_dict))
    db.flush()
    return db.query(Checkpoint).count()


def sync_compat(db: Session) -> int:
    db.execute(delete(CompatRule))
    db.add_all(CompatRule(policy=r.policy, family=r.family, observer_router=r.router, observer_guard=r.guard,
                          workload_group=r.group, level=r.level, ref_source=r.ref, note=r.note)
               for r in compat.rules())
    return len(compat.rules())


def sync_benchmarks(db: Session, s: Settings) -> dict:
    db.execute(delete(BenchmarkResult))
    counts: dict[str, int] = {}
    for src, line, norm, metrics in benchmarks.rows(s.upstream_dir):
        db.add(BenchmarkResult(source_file=src.path, source_row=line, family_group=src.family_group,
                               metrics=metrics, **norm))
        counts[src.family_group] = counts.get(src.family_group, 0) + 1
    db.flush()
    return counts


def run(db: Session, s: Settings | None = None) -> dict:
    s = s or get_settings()
    report = {"artifacts": sync_artifacts(db, s)}
    db.flush()
    report["workloads"] = sync_workloads(db, s)
    report["checkpoints"] = sync_checkpoints(db, s)
    report["compat_rules"] = sync_compat(db)
    report["benchmarks"] = sync_benchmarks(db, s)
    db.commit()
    return report


if __name__ == "__main__":
    logging.basicConfig(level=logging.INFO)
    with SessionLocal() as session:
        print(run(session))

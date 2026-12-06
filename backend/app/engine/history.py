"""Lịch sử thí nghiệm: lưu phiên tương tác / so sánh trực quan, chạy lại và kiểm tái lập."""
import json
import logging
from dataclasses import asdict
from datetime import datetime

from sqlalchemy.orm import Session as DbSession, sessionmaker

from app.engine import verified
from app.models import ArmResult, Experiment, ExperimentArm, ExperimentInjection, JobLog, Workload
from app.session.session import Session, SessionConfig, replay

log = logging.getLogger("history")
COMPARED = ("dispatched", "completed", "violations", "mean_ms", "p95_ms", "p99_ms", "overrides", "latency_digest")
BATCH_COMPARED = ("n", "violations", "violation_rate", "p95_ms", "p99_ms", "overrides", "latency_digest")


def _arm_result(sess: Session) -> ArmResult:
    r = sess.result()
    if not r["completed"]:
        raise verified.ConfigError("Chưa có request nào hoàn tất, chưa thể lưu")
    return ArmResult(
        n=r["completed"], violations=r["violations"], violation_rate=r["violation_rate"],
        met_budget=r["violation_rate"] <= 0.005, mean_ms=r["mean_ms"], p95_ms=r["p95_ms"], p99_ms=r["p99_ms"],
        overrides=r["overrides"], override_rate=r["override_rate"] or 0., wait_bias_ms=None, wait_mae_ms=None,
        runtime_s=0.,
        ref_delta={"level": sess.rule.level, "summary": r,
                   # lưu dạng chuỗi: cột JSON của MySQL đổi số double khi phân tích (185.12345678901234 thành
                   # 185.12345678901232), làm lệch arrival/demand của request chèn khi phát lại
                   "session": json.dumps({"config": asdict(sess.cfg), "commands": sess.commands,
                                          "until_abs": sess.t, "finished": sess.finished, "mode": sess.mode})})


def session_payload(ref_delta: dict | None) -> dict | None:
    """Lịch phiên đã lưu (chuỗi JSON, hoặc dict ở các lượt cũ)."""
    v = (ref_delta or {}).get("session")
    return json.loads(v) if isinstance(v, str) else v


def save_sessions(db: DbSession, sides: list[tuple[str, Session]], kind: str, title: str | None = None) -> Experiment:
    """Lưu một phiên (kind=session) hoặc hai phiên của So sánh trực quan (kind=visual)."""
    first = sides[0][1]
    wl = db.query(Workload).filter_by(key=first.cfg.workload_key).one()
    mode = "verified" if all(s.mode == "verified" for _, s in sides) else "interactive"
    exp = Experiment(mode=mode, kind=kind, status="done", finished_at=datetime.now(),
                     title=title or " vs ".join(s.cfg.policy for _, s in sides) + f" · {first.cfg.workload_key}")
    for label, s in sides:
        arm = ExperimentArm(label=label, policy=s.cfg.policy, family=s.cfg.family, seed=s.cfg.seed,
                            observer_router=s.core.observers.router, observer_guard=s.core.observers.guard,
                            workload_id=wl.id, slice_start=s.slice["start_index"], slice_end=s.slice["end_index"],
                            load_scale=s.load_scale)
        arm.result = _arm_result(s)
        exp.arms.append(arm)
    for cmd in first.commands:  # lịch chèn dùng chung cho mọi bên
        if cmd["type"] == "inject":
            for q in cmd["requests"]:
                exp.injections.append(ExperimentInjection(t_sim=q["arrival"], func_id=str(q["func_id"]),
                                                          service_demand=q["demand"], deadline=q["deadline"],
                                                          kind=cmd["kind"]))
    db.add(exp)
    db.flush()
    db.add(JobLog(experiment_id=exp.id, level="info", message=f"Lưu từ giao diện ({kind}), {len(sides)} bên"))
    db.commit()
    return exp


def is_replay(exp: Experiment) -> bool:
    """Thí nghiệm lưu từ phiên tương tác (có lịch lệnh) thì chạy lại bằng replay, còn lại chạy batch."""
    return all(a.result is not None and "session" in (a.result.ref_delta or {}) for a in exp.arms)


def same(a: dict, b: dict) -> bool:
    return all(a.get(k) == b.get(k) for k in COMPARED)


def start_rerun(db: DbSession, factory: sessionmaker, exp_id: int) -> Experiment:
    """Tạo thí nghiệm mới cùng cấu hình (và cùng lịch can thiệp), chạy nền, rồi so với bản gốc."""
    old = db.get(Experiment, exp_id)
    if old is None:
        raise verified.ConfigError("Không có thí nghiệm này")
    if any(a.result is None for a in old.arms):
        raise verified.ConfigError("Thí nghiệm gốc chưa có kết quả")
    new = Experiment(mode=old.mode, kind=old.kind, status="pending", title=f"Chạy lại #{old.id}: {old.title}")
    for a in old.arms:
        new.arms.append(ExperimentArm(label=a.label, policy=a.policy, family=a.family, seed=a.seed,
                                      observer_router=a.observer_router, observer_guard=a.observer_guard,
                                      workload_id=a.workload_id, slice_start=a.slice_start, slice_end=a.slice_end,
                                      load_scale=a.load_scale, bias=a.bias))
    for inj in old.injections:
        new.injections.append(ExperimentInjection(t_sim=inj.t_sim, func_id=inj.func_id,
                                                  service_demand=inj.service_demand, deadline=inj.deadline,
                                                  kind=inj.kind))
    db.add(new)
    db.commit()
    verified._pool.submit(_rerun_job, factory, old.id, new.id)
    return new


def _rerun_job(factory: sessionmaker, old_id: int, new_id: int) -> None:
    with factory() as db:
        old, new = db.get(Experiment, old_id), db.get(Experiment, new_id)
        replayed = is_replay(old)
        try:
            if replayed:
                new.status = "running"
                db.commit()
                for oa, na in zip(old.arms, new.arms):
                    saved = session_payload(oa.result.ref_delta)
                    s = replay(SessionConfig(**saved["config"]), saved["commands"], saved["until_abs"],
                               saved.get("finished", False))
                    na.result = _arm_result(s)
                new.status = "done"
                new.finished_at = datetime.now()
                db.commit()
            else:
                db.commit()
                verified.run(factory, new_id)
            # nạp lại cả hai bản từ CSDL rồi mới so: bản gốc đã qua cột JSON (MySQL có thể làm tròn chữ số cuối
            # của số double), bản mới cũng phải qua đúng đường đó
            db.expire_all()
            old, new = db.get(Experiment, old_id), db.get(Experiment, new_id)
            if new.status != "done":
                return
            identical = True
            for oa, na in zip(old.arms, new.arms):
                a = oa.result.ref_delta.get("summary") or {}
                b = na.result.ref_delta.get("summary") or {}
                # so trên summary JSON (đủ độ chính xác double), không so cột CSDL
                keys = COMPARED if replayed else BATCH_COMPARED
                if "latency_digest" not in a:  # lượt lưu trước khi có digest: so mean
                    keys = tuple(k for k in keys if k != "latency_digest") + ("mean_ms",)
                ok = bool(a) and all(a.get(k) == b.get(k) for k in keys)
                identical &= ok
                na.result.ref_delta = {**na.result.ref_delta, "rerun_of": oa.id, "rerun_of_experiment": old.id,
                                        "identical": ok}
            db.add(JobLog(experiment_id=new.id, level="info" if identical else "error",
                          message=f"Chạy lại #{old.id}: " + ("trùng tuyệt đối với bản gốc" if identical
                                                            else "KHÁC bản gốc")))
            db.commit()
        except Exception as e:
            log.exception("rerun %s failed", old_id)
            db.rollback()
            new = db.get(Experiment, new_id)
            new.status, new.error = "failed", str(e)
            db.add(JobLog(experiment_id=new_id, level="error", message=str(e)))
            db.commit()

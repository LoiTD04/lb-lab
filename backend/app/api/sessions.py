"""WebSocket của Interactive Simulation (/api/ws/session) và Visual Comparison (/api/ws/compare).

Giao thức phiên bản 1. Mọi thông điệp là JSON có trường "type".
Client gửi:
  configure {config} | {left, right}   tạo lại phiên với cấu hình mới (session | compare)
  play | pause | step | reset | run_to_end
  speed {value}                        hệ số tốc độ hiển thị (giây mô phỏng / giây thật), 0,1 đến 500
  load_scale {value}                   0,8 | 1,0 | 1,2
  inject {kind, func_id?, deadline_factor?}
  inspect {req_id, side?}              side = left | right (chỉ với compare)
  save {title?}                        lưu vào Lịch sử
Server gửi:
  hello {v, session_id, info, snapshot}
  tick {t, dispatched, sample[], snapshot, finished}           (session)
  tick {t, finished, mode, left: {...}, right: {...}}          (compare)
  injected {injection}
  inspect {req_id, side?, record | null}
  saved {experiment_id}
  error {message}
"""
import asyncio
import contextlib
import time

from fastapi import APIRouter, Depends, WebSocket, WebSocketDisconnect
from sqlalchemy.orm import sessionmaker

from app.api.experiments import get_session_factory
from app.engine import history
from app.engine.verified import ConfigError
from app.session.compare import CompareSession
from app.session.manager import TooManySessions, manager
from app.session.session import Session, SessionConfig

router = APIRouter(tags=["sessions"])

PROTOCOL = 1
TICK_S = 0.05            # chu kỳ gửi cập nhật (giây thật)
MAX_STEP_S = 0.25        # một tick tiến tối đa ngần này giây thật (máy bận thì chậm lại thay vì nhảy cóc)
SPEED_RANGE = (0.1, 500.0)
IDLE_TIMEOUT_S = 30 * 60  # đóng phiên khi không có lệnh nào trong 30 phút


def _config(d: dict | None) -> SessionConfig:
    allowed = SessionConfig.__dataclass_fields__.keys()
    return SessionConfig(**{k: v for k, v in (d or {}).items() if k in allowed})


def _builder(kind: str, msg: dict):
    if kind == "compare":
        left, right = _config(msg.get("left")), _config(msg.get("right"))
        return lambda: CompareSession(left, right)
    cfg = _config(msg.get("config"))
    return lambda: Session(cfg)


def _idle(sess) -> dict:
    return sess.idle_batch() if isinstance(sess, CompareSession) else sess._batch([])


@router.get("/api/sessions/latest")
def latest():
    return {"active": manager.active, "latest": manager.latest}


@router.websocket("/api/ws/session")
async def session_ws(ws: WebSocket, factory: sessionmaker = Depends(get_session_factory)):
    await _serve(ws, "session", factory)


@router.websocket("/api/ws/compare")
async def compare_ws(ws: WebSocket, factory: sessionmaker = Depends(get_session_factory)):
    await _serve(ws, "compare", factory)


async def _serve(ws: WebSocket, kind: str, factory: sessionmaker) -> None:
    await ws.accept()
    sid = None
    try:
        first = await ws.receive_json()
        if first.get("type") != "configure":
            await ws.send_json({"type": "error", "message": "Thông điệp đầu tiên phải là configure"})
            return
        try:
            sid, sess = await asyncio.to_thread(manager.open, _builder(kind, first))
        except (ConfigError, TooManySessions, TypeError, ValueError) as e:
            await ws.send_json({"type": "error", "message": str(e)})
            return
        state = {"sess": sess, "kind": kind, "playing": False, "speed": 1.0, "last_cmd": time.monotonic(),
                 "factory": factory}
        await _hello(ws, sid, sess)
        ticker = asyncio.create_task(_tick_loop(ws, sid, state))
        try:
            while True:
                msg = await ws.receive_json()
                state["last_cmd"] = time.monotonic()
                await _handle(ws, sid, state, msg)
        finally:
            ticker.cancel()
            with contextlib.suppress(asyncio.CancelledError):
                await ticker
    except WebSocketDisconnect:
        pass
    finally:
        if sid is not None:
            manager.close(sid)
            if manager.latest and manager.latest.get("session_id") == sid:
                manager.latest["live"] = False


async def _hello(ws: WebSocket, sid: int, sess) -> None:
    await ws.send_json({"type": "hello", "v": PROTOCOL, "session_id": sid, "info": sess.info(),
                        "snapshot": sess.snapshot()})


async def _send_tick(ws: WebSocket, sid: int, state: dict, batch: dict) -> None:
    sess = state["sess"]
    if isinstance(sess, CompareSession):   # Tổng quan hiển thị bên trái
        manager.publish(sid, sess.left, batch["left"]["snapshot"])
    else:
        manager.publish(sid, sess, batch["snapshot"])
    await ws.send_json({"type": "tick", **batch})


async def _tick_loop(ws: WebSocket, sid: int, state: dict) -> None:
    last = time.monotonic()
    while True:
        await asyncio.sleep(TICK_S)
        now = time.monotonic()
        # tiến theo thời gian thật đã trôi qua (gồm cả thời gian tính và gửi), để tốc độ ×K đúng là K
        elapsed, last = min(now - last, MAX_STEP_S), now
        if now - state["last_cmd"] > IDLE_TIMEOUT_S:
            await ws.close(code=1000, reason="Phiên đã đóng do không hoạt động")
            return
        if not state["playing"]:
            continue
        batch = state["sess"].advance(elapsed * state["speed"])
        if batch["finished"]:
            state["playing"] = False
        await _send_tick(ws, sid, state, batch)


def _label(s: Session) -> str:
    c = s.cfg
    parts = [c.policy]
    if c.family != "none":
        parts.append(f"{'oracle' if c.family == 'oracle_l2' else 'est-ft'} s{c.seed}")
    o = s.core.observers
    if o.router != "-":
        parts.append(o.router + (o.guard if o.guard != "-" else ""))
    return " · ".join(parts)


def _save(state: dict, title: str | None) -> int:
    sess = state["sess"]
    if isinstance(sess, CompareSession):
        sides, kind = [(f"Trái · {_label(sess.left)}", sess.left), (f"Phải · {_label(sess.right)}", sess.right)], "visual"
    else:
        sides, kind = [(_label(sess), sess)], "session"
    with state["factory"]() as db:
        return history.save_sessions(db, sides, kind, title).id


async def _handle(ws: WebSocket, sid: int, state: dict, msg: dict) -> None:
    sess = state["sess"]
    kind = msg.get("type")
    try:
        if kind == "play":
            state["playing"] = not sess.finished
        elif kind == "pause":
            state["playing"] = False
        elif kind == "step":
            state["playing"] = False
            await _send_tick(ws, sid, state, sess.step())
        elif kind == "run_to_end":
            state["playing"] = False
            await _send_tick(ws, sid, state, await asyncio.to_thread(sess.run_to_end))
        elif kind == "reset":
            state["playing"] = False
            sess.reset()
            await _hello(ws, sid, sess)
        elif kind == "configure":
            state["playing"] = False
            state["sess"] = sess = await asyncio.to_thread(manager.replace, sid, _builder(state["kind"], msg))
            await _hello(ws, sid, sess)
        elif kind == "speed":
            v = float(msg["value"])
            state["speed"] = min(max(v, SPEED_RANGE[0]), SPEED_RANGE[1])
        elif kind == "load_scale":
            sess.set_load_scale(float(msg["value"]))
            await ws.send_json({"type": "tick", **_idle(sess)})
        elif kind == "inject":
            inj = sess.inject(msg.get("kind", "light"), msg.get("func_id"), float(msg.get("deadline_factor", 1.0)))
            await ws.send_json({"type": "injected", "injection": {"t": inj.t - sess.t0, "kind": inj.kind,
                                "func_id": inj.func_id, "deadline_factor": inj.deadline_factor,
                                "req_ids": inj.req_ids}})
            if not state["playing"]:
                await ws.send_json({"type": "tick", **_idle(sess)})
        elif kind == "inspect":
            rid = int(msg["req_id"])
            side = msg.get("side")
            target = getattr(sess, side) if isinstance(sess, CompareSession) and side in ("left", "right") \
                else (sess.left if isinstance(sess, CompareSession) else sess)
            await ws.send_json({"type": "inspect", "req_id": rid, "side": side, "record": target.inspect(rid)})
        elif kind == "save":
            state["playing"] = False
            exp_id = await asyncio.to_thread(_save, state, msg.get("title"))
            await ws.send_json({"type": "saved", "experiment_id": exp_id})
        else:
            await ws.send_json({"type": "error", "message": f"Lệnh không hợp lệ: {kind}"})
    except (ConfigError, ValueError, KeyError, TypeError) as e:
        await ws.send_json({"type": "error", "message": str(e)})

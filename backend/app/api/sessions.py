"""WebSocket của Interactive Simulation.

Giao thức phiên bản 1. Mọi thông điệp là JSON có trường "type".
Client gửi:
  configure {config}            tạo lại phiên với cấu hình mới
  play | pause | step | reset | run_to_end
  speed {value}                 hệ số tốc độ hiển thị (giây mô phỏng / giây thật), 0,1 đến 500
  load_scale {value}            0,8 | 1,0 | 1,2
  inject {kind, func_id?, deadline_factor?}
  inspect {req_id}
Server gửi:
  hello {v, session_id, info, snapshot}
  tick {t, dispatched, sample[], snapshot, finished}
  injected {injection}
  inspect {req_id, record | null}
  error {message}
"""
import asyncio
import contextlib
import time

from fastapi import APIRouter, WebSocket, WebSocketDisconnect

from app.engine.verified import ConfigError
from app.session.manager import TooManySessions, manager
from app.session.session import SessionConfig

router = APIRouter(tags=["sessions"])

PROTOCOL = 1
TICK_S = 0.05            # chu kỳ gửi cập nhật (giây thật)
SPEED_RANGE = (0.1, 500.0)
IDLE_TIMEOUT_S = 30 * 60  # đóng phiên khi không có lệnh nào trong 30 phút


def _config(d: dict) -> SessionConfig:
    allowed = SessionConfig.__dataclass_fields__.keys()
    return SessionConfig(**{k: v for k, v in d.items() if k in allowed})


@router.get("/api/sessions/latest")
def latest():
    return {"active": manager.active, "latest": manager.latest}


@router.websocket("/api/ws/session")
async def session_ws(ws: WebSocket):
    await ws.accept()
    sid = None
    try:
        first = await ws.receive_json()
        if first.get("type") != "configure":
            await ws.send_json({"type": "error", "message": "Thông điệp đầu tiên phải là configure"})
            return
        try:
            sid, sess = await asyncio.to_thread(manager.open, _config(first.get("config", {})))
        except (ConfigError, TooManySessions, TypeError, ValueError) as e:
            await ws.send_json({"type": "error", "message": str(e)})
            return
        state = {"sess": sess, "playing": False, "speed": 1.0, "last_cmd": time.monotonic()}
        await ws.send_json({"type": "hello", "v": PROTOCOL, "session_id": sid, "info": sess.info(),
                            "snapshot": sess.snapshot()})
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


async def _send_tick(ws: WebSocket, sid: int, state: dict, batch: dict) -> None:
    manager.publish(sid, state["sess"], batch["snapshot"])
    await ws.send_json({"type": "tick", **batch})


async def _tick_loop(ws: WebSocket, sid: int, state: dict) -> None:
    while True:
        await asyncio.sleep(TICK_S)
        if time.monotonic() - state["last_cmd"] > IDLE_TIMEOUT_S:
            await ws.close(code=1000, reason="Phiên đã đóng do không hoạt động")
            return
        if not state["playing"]:
            continue
        sess = state["sess"]
        batch = sess.advance(TICK_S * state["speed"])
        if batch["finished"]:
            state["playing"] = False
        await _send_tick(ws, sid, state, batch)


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
            await ws.send_json({"type": "hello", "v": PROTOCOL, "session_id": sid, "info": sess.info(),
                                "snapshot": sess.snapshot()})
        elif kind == "configure":
            state["playing"] = False
            state["sess"] = sess = await asyncio.to_thread(manager.replace, sid, _config(msg.get("config", {})))
            await ws.send_json({"type": "hello", "v": PROTOCOL, "session_id": sid, "info": sess.info(),
                                "snapshot": sess.snapshot()})
        elif kind == "speed":
            v = float(msg["value"])
            state["speed"] = min(max(v, SPEED_RANGE[0]), SPEED_RANGE[1])
        elif kind == "load_scale":
            sess.set_load_scale(float(msg["value"]))
            await ws.send_json({"type": "tick", **sess._batch([])})
        elif kind == "inject":
            inj = sess.inject(msg.get("kind", "light"), msg.get("func_id"), float(msg.get("deadline_factor", 1.0)))
            await ws.send_json({"type": "injected", "injection": {"t": inj.t - sess.t0, "kind": inj.kind,
                                "func_id": inj.func_id, "deadline_factor": inj.deadline_factor,
                                "req_ids": inj.req_ids}})
            if not state["playing"]:
                await ws.send_json({"type": "tick", **sess._batch([])})
        elif kind == "inspect":
            rid = int(msg["req_id"])
            await ws.send_json({"type": "inspect", "req_id": rid, "record": sess.inspect(rid)})
        else:
            await ws.send_json({"type": "error", "message": f"Lệnh không hợp lệ: {kind}"})
    except (ConfigError, ValueError, KeyError, TypeError) as e:
        await ws.send_json({"type": "error", "message": str(e)})

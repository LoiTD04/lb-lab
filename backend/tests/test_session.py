"""Interactive Simulation: tất định, khớp batch, điều khiển, chèn request, Decision Inspector, WebSocket."""
import numpy as np
import pytest

from app.engine import kernels, metrics, verified
from app.engine.policies import POLICIES, observers_for
from app.engine.simcore import SPEEDS, WORKERS
from app.session.session import INJECT_ID0, Session, SessionConfig
from tests.conftest import needs_artifacts

pytestmark = needs_artifacts
KEY = "2019-d08-10675309"
DDQN_GUARD = dict(policy="Fixed-DDQN+Guard", family="oracle_l2", seed=42, router="O", guard="O", workload_key=KEY)


def cfg(**kw):
    return SessionConfig(**{**DDQN_GUARD, "duration_minutes": 3.0, **kw})


def batch_reference(s: Session):
    spec = POLICIES[s.cfg.policy]
    o = observers_for(spec, s.cfg.router, s.cfg.guard)
    m = s.model or verified._model("oracle_l2", 42)
    b = s.bank
    p = (s.x[:, 2] if spec.pred == "p99" else s.x[:, 1]).copy()
    return kernels.run_batch(s.x, s.ids, p, SPEEDS, WORKERS, m.scales, m.weights, spec.method, spec.guard,
                             o.router_est, o.guard_est, 1., b["bank"], b["offsets"], b["prefix"], b["means"])


def log(s: Session):
    return [(r.req_id, r.chosen, r.latency) for r in s.records.values()]


@pytest.mark.parametrize("over", [{}, {"router": "E", "guard": "E"}, {"policy": "SED-P99+Guard", "family": "none",
                                                                        "seed": None, "router": "E", "guard": "E"}])
def test_session_to_end_matches_batch(over):
    s = Session(cfg(**over))
    while not s.finished:
        s.advance(5.0)
    ref = batch_reference(s)
    summary = metrics.summarize(s.x[:, 4], ref)
    snap = s.snapshot()
    assert snap["completed"] == len(s.x) == summary["n"]
    assert snap["metrics"]["violation_rate"] == summary["violation_rate"]
    assert snap["metrics"]["p99_ms"] == pytest.approx(summary["p99_ms"], abs=1e-9)
    np.testing.assert_array_equal([r.chosen for r in s.records.values()], ref[:, kernels.ACTION])
    assert snap["mode"] == "verified"


def test_speed_does_not_change_results():
    slow, fast = Session(cfg(duration_minutes=1.0)), Session(cfg(duration_minutes=1.0))
    while not slow.finished:
        slow.advance(0.05)          # ×1
    while not fast.finished:
        fast.advance(0.05 * 50)     # ×50
    assert log(slow) == log(fast)
    # server tiến theo thời gian thật đã trôi qua nên mỗi tick dài ngắn khác nhau
    jitter, rng = Session(cfg(duration_minutes=1.0)), np.random.default_rng(0)
    while not jitter.finished:
        jitter.advance(float(rng.uniform(0.001, 0.25)) * 50)
    assert log(jitter) == log(slow)


def test_step_pause_reset():
    s = Session(cfg(duration_minutes=1.0))
    b = s.step()
    assert b["dispatched"] == 1 and s.idx == 1
    s.step()
    s.advance(10)
    first = log(s)
    s.reset()
    assert s.idx == 0 and not s.records and s.snapshot()["dispatched"] == 0
    s.step()
    s.step()
    s.advance(10)
    assert log(s) == first


def _scripted(seed=7):
    s = Session(cfg(duration_minutes=1.0, rng_seed=seed))
    s.advance(5)
    s.inject("heavy")
    s.inject("burst")
    s.advance(3)
    f = next(f for f in s.functions if f.complexity == "light")
    s.inject("function", f.func_id, deadline_factor=0.5)
    while not s.finished:
        s.advance(2)
    return s, f


def test_injection_replay_is_deterministic():
    a, f = _scripted()
    b, _ = _scripted()
    assert log(a) == log(b)
    injected = [r for r in a.records.values() if r.source == "injected"]
    assert len(injected) == 1 + 20 + 1
    assert all(r.req_id >= INJECT_ID0 for r in injected)
    assert a.records[injected[0].req_id].complexity == "heavy"
    tight = injected[-1]
    assert tight.func_id == f.func_id and tight.deadline == pytest.approx(f.deadline * 0.5)
    assert a.mode == "interactive"
    c, _ = _scripted(seed=8)
    assert log(c) != log(a)   # seed khác thì mẫu demand khác


def test_load_scale_compresses_arrivals():
    s = Session(cfg(duration_minutes=2.0))
    s.advance(30)
    s.set_load_scale(1.2)
    i = s.idx
    a0, a1 = s._arrival(i), s._arrival(i + 100)
    assert a1 - a0 == pytest.approx((s.x[i + 100, 0] - s.x[i, 0]) / 1.2)
    assert a0 > s.t
    assert s.mode == "interactive"
    with pytest.raises(ValueError):
        s.set_load_scale(3.0)


def test_inspector_values_recomputed_independently():
    """Q-value tính lại từ feature quan sát bằng numpy phải khớp; rủi ro khớp survival của demand bank."""
    s = Session(cfg(duration_minutes=0.5))
    s.advance(20)
    m = s.model
    w0, b0, w1, b1, w2, b2 = m.weights
    sc = m.scales
    recs = list(s.records.values())
    for prev, r in zip(recs[:200], recs[1:201]):
        d = s.inspect(r.req_id)
        p50 = max(s.x[r.req_id, 1], 1e-6)
        p99 = max(p50, s.x[r.req_id, 2])
        obs = [np.log1p(p50) / sc[0], np.log1p(p99) / sc[1], p99 / p50 / sc[2],
               np.log1p(max(0., r.t - prev.t)) / sc[3]]
        for j in range(3):
            wmin, mean, wmax, busy = d["obs"][j]
            obs += [SPEEDS[j] / SPEEDS.max(), WORKERS[j] / WORKERS.max(), min(1., wmin / sc[4]),
                    min(1., mean / sc[4]), min(1., wmax / (2 * sc[4])), busy]
        obs = np.clip(np.array(obs, np.float32), 0, 1)
        h = np.maximum(w0 @ obs + b0, 0)
        h = np.maximum(w1 @ h + b1, 0)
        q = w2 @ h + b2
        np.testing.assert_allclose(d["q"], q, rtol=1e-5, atol=1e-5)
        assert d["proposed"] == int(np.argmax(d["q"]))
        g = r.req_id
        samples = s.bank["bank"][s.bank["offsets"][s.ids[g]]:s.bank["offsets"][s.ids[g] + 1]]
        for j in range(3):
            usable = (r.deadline - r.wait[j]) * SPEEDS[j]
            assert d["risk"][j] == 1. - np.searchsorted(samples, usable, side="right") / len(samples)
        assert d["service"] == pytest.approx(s.x[g, 3] / SPEEDS[d["chosen"]])
        assert d["wait"] == list(r.wait) and len(d["wait"]) == 3   # mảng theo server, không bị ghi đè
        assert d["queue_wait"] == pytest.approx(r.start - r.t)


def test_websocket_protocol(client):
    with client.websocket_connect("/api/ws/session") as ws:
        ws.send_json({"type": "configure", "config": {**DDQN_GUARD, "duration_minutes": 0.5}})
        hello = ws.receive_json()
        assert hello["type"] == "hello" and hello["v"] == 1 and hello["info"]["level"] == "V"
        assert hello["info"]["functions"]
        ws.send_json({"type": "step"})
        tick = ws.receive_json()
        assert tick["type"] == "tick" and tick["dispatched"] == 1 and tick["sample"][0]["id"] == 0
        ws.send_json({"type": "inspect", "req_id": 0})
        insp = ws.receive_json()
        assert insp["record"]["chosen"] in (0, 1, 2) and len(insp["record"]["q"]) == 3
        ws.send_json({"type": "inject", "kind": "medium"})
        inj = ws.receive_json()
        assert inj["type"] == "injected" and inj["injection"]["req_ids"] == [INJECT_ID0]
        assert ws.receive_json()["snapshot"]["mode"] == "interactive"
        ws.send_json({"type": "load_scale", "value": 5})
        assert ws.receive_json()["type"] == "error"
        ws.send_json({"type": "run_to_end"})
        end = ws.receive_json()
        assert end["finished"] is True
    latest = client.get("/api/sessions/latest").json()
    assert latest["latest"]["snapshot"]["completed"] > 0 and latest["latest"]["live"] is False


def test_websocket_rejects_unsupported(client):
    with client.websocket_connect("/api/ws/session") as ws:
        ws.send_json({"type": "configure", "config": {"policy": "LeastWork", "router": "E", "workload_key": KEY}})
        assert ws.receive_json()["type"] == "error"


def test_startup_warmup_compiles(caplog):
    """Bước làm nóng khi khởi động (bật bằng LAB_WARMUP) chạy hết, không rơi vào nhánh bỏ qua."""
    import logging

    from app.main import warmup
    with caplog.at_level(logging.INFO, logger="uvicorn.error"):
        warmup()
    assert any("đã biên dịch" in r.getMessage() for r in caplog.records)

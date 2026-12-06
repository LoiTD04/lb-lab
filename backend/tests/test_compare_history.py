"""M4: So sánh trực quan (cùng luồng vào), So sánh nhanh, lưu Lịch sử, chạy lại tái lập, xuất CSV."""
import json
import time

import numpy as np
import pytest

from app.api.experiments import get_session_factory
from app.engine import analysis, history, kernels, metrics, verified
from app.main import app
from app.session.compare import CompareSession
from app.session.session import Session, SessionConfig, replay
from tests.conftest import needs_artifacts
from tests.test_session import batch_reference

pytestmark = needs_artifacts
KEY = "2019-d08-10675309"
LEFT = dict(policy="Fixed-DDQN+Guard", family="oracle_l2", seed=42, router="O", guard="O", workload_key=KEY,
            duration_minutes=3.0)
RIGHT = dict(policy="SED-P99", family="none", seed=None, router="O", guard="-", workload_key=KEY,
             duration_minutes=3.0)


def inputs(s: Session) -> dict:
    """Đầu vào của từng request (không phụ thuộc thuật toán)."""
    return {r.req_id: (r.t, r.func_id, r.source, r.deadline) for r in s.records.values()}


def test_visual_same_exogenous_stream_and_each_side_equals_batch():
    c = CompareSession(SessionConfig(**LEFT), SessionConfig(**RIGHT))
    while not c.finished:
        c.advance(7.0)
    assert inputs(c.left) == inputs(c.right)
    assert c.mode == "verified"
    for s in c.sides:  # mỗi bên đúng bằng một lần chạy batch riêng
        ref = batch_reference(s)
        summary = metrics.summarize(s.x[:, 4], ref)
        assert s.result()["violations"] == summary["violations"]
        np.testing.assert_array_equal([r.chosen for r in s.records.values()], ref[:, kernels.ACTION])


def test_visual_injection_identical_on_both_sides():
    c = CompareSession(SessionConfig(**LEFT), SessionConfig(**{**RIGHT, "workload_key": "khác"}))
    assert c.right.cfg.workload_key == KEY  # bên phải bị ép dùng chung workload
    c.advance(20.0)
    c.inject("burst")
    c.set_load_scale(1.2)
    c.advance(10.0)
    c.inject("heavy", deadline_factor=0.5)
    c.run_to_end()
    a = [q for cmd in c.left.commands if cmd["type"] == "inject" for q in cmd["requests"]]
    b = [q for cmd in c.right.commands if cmd["type"] == "inject" for q in cmd["requests"]]
    assert a == b and len(a) == 21
    assert inputs(c.left) == inputs(c.right)
    assert c.mode == "interactive"
    ids = [q["id"] for q in a]
    assert all(c.left.records[i].deadline == c.right.records[i].deadline for i in ids)


def scripted(cfg: dict) -> Session:
    s = Session(SessionConfig(**cfg))
    s.advance(15.0)
    s.inject("burst")
    s.step()
    s.inject("light", deadline_factor=0.75)
    s.set_load_scale(0.8)
    s.advance(30.0)
    s.set_load_scale(1.2)
    s.inject("medium")
    s.advance(20.0)
    return s


@pytest.mark.parametrize("finish", [False, True])
def test_replay_with_injections_and_load_scale_is_identical(finish):
    s = scripted(LEFT)
    if finish:
        s.run_to_end()
    json.dumps(s.commands)  # phải lưu được vào cột JSON
    r = replay(s.cfg, s.commands, s.t, s.finished)
    assert history.same(s.result(), r.result())
    assert [(x.req_id, x.chosen, x.latency) for x in s.records.values()] == \
           [(x.req_id, x.chosen, x.latency) for x in r.records.values()]


def test_fast_arm_on_v_cell_matches_paper_and_slice_is_interactive():
    full = verified.execute("SED-P99+Guard", "none", None, "O", "O", KEY)
    assert full["full"] and full["paper"]["exact"] and full["kernel"]["status"] == "identical"
    a = full["analysis"]
    assert a["cdf"]["ms"][-1] == pytest.approx(full["rec"][:, kernels.LATENCY].max() * 1000)
    assert np.all(np.diff(a["cdf"]["ms"]) >= 0)
    o = a["overrides"]
    assert o["total"] == full["summary"]["overrides"] == sum(o["from_server"]) == sum(o["to_server"])
    assert sum(o["timeline"]["requests"]) == full["summary"]["n"]
    assert sum(o["proposal_risk_hist"]["override"]) == o["total"]
    part = verified.execute("SED-P99+Guard", "none", None, "O", "O", KEY, 100, 2000)
    assert not part["full"] and part["paper"] is None and part["summary"]["n"] == 1900
    assert part["kernel"]["status"] == "identical"


def test_override_analysis_recomputed():
    rec = np.zeros((4, kernels.REC_WIDTH))
    rec[:, kernels.ACTION] = [0, 1, 2, 2]
    rec[:, kernels.PROPOSAL] = [0, 0, 1, 2]
    rec[:, kernels.LATENCY] = [.1, .1, 5., .1]
    rec[:, kernels.DIRECT] = [0, 1, 0, 0]
    rec[:, kernels.PROPOSAL_RISK] = [0, .2, .002, 0]
    o = analysis.overrides(rec, np.array([0., 1., 2., 3.]), np.array([1., 1., 1., 1.]))
    assert o["total"] == 2 and o["saves"] == 1 and o["losses"] == 1 and o["override_missed"] == 1
    assert o["from_server"] == [1, 1, 0] and o["to_server"] == [0, 1, 1]


@pytest.fixture
def jobs(synced_session):
    Session_, _ = synced_session
    app.dependency_overrides[get_session_factory] = lambda: Session_
    yield Session_
    app.dependency_overrides.pop(get_session_factory, None)


def _wait(client, exp_id, timeout=300):
    end = time.time() + timeout
    while time.time() < end:
        e = client.get(f"/api/experiments/{exp_id}").json()
        if e["status"] in ("done", "failed"):
            return e
        time.sleep(.3)
    raise TimeoutError(exp_id)


def _rerun(client, exp_id):
    res = client.post(f"/api/experiments/{exp_id}/rerun")
    assert res.status_code == 202, res.text
    e = _wait(client, res.json()["id"])
    end = time.time() + 30  # cờ identical được ghi ngay sau khi job xong
    while "identical" not in (e["arms"][0]["result"]["check"]) and time.time() < end:
        time.sleep(.2)
        e = client.get(f"/api/experiments/{e['id']}").json()
    return e


def test_fast_api_rerun_and_csv(client, jobs):
    body = {"workload_key": KEY, "arms": [
        {"label": "SED-P99+Guard", "policy": "SED-P99+Guard", "router": "O", "guard": "O"},
        {"label": "DDQN+Guard OO", "policy": "Fixed-DDQN+Guard", "family": "oracle_l2", "seed": 42,
         "router": "O", "guard": "O"},
        {"label": "LeastWork", "policy": "LeastWork", "router": "O", "guard": "-"}]}
    res = client.post("/api/compare/fast", json=body)
    assert res.status_code == 202, res.text
    e = _wait(client, res.json()["id"])
    assert e["status"] == "done" and e["kind"] == "fast" and e["mode"] == "verified"
    first = e["arms"][0]["result"]["check"]
    assert first["paper"]["exact"] and "analysis" in first
    listed = client.get("/api/experiments", params={"kind": "fast"}).json()
    assert "analysis" not in listed[0]["arms"][0]["result"]["check"]  # danh sách gọn

    r = _rerun(client, e["id"])
    assert r["status"] == "done"
    assert all(a["result"]["check"]["identical"] for a in r["arms"])

    csv = client.get(f"/api/experiments/{e['id']}/summary.csv")
    assert csv.status_code == 200
    lines = csv.text.lstrip("﻿").splitlines()
    assert lines[3].startswith("label,policy") and len(lines) == 4 + 3
    assert ",exact" in lines[4]


def test_fast_api_rejects_bad_arms(client, jobs):
    bad = {"workload_key": KEY, "arms": [{"policy": "SED-P99", "router": "E", "guard": "O"}]}
    assert client.post("/api/compare/fast", json=bad).status_code == 422
    many = {"workload_key": KEY, "arms": [{"policy": "RoundRobin", "router": "-", "guard": "-"}] * 7}
    assert client.post("/api/compare/fast", json=many).status_code == 422


def test_saved_session_rerun_identical(client, jobs):
    s = scripted(LEFT)
    with jobs() as db:
        exp = history.save_sessions(db, [("A", s)], "session", None)
        # lịch phiên lưu dạng chuỗi JSON (cột JSON của MySQL làm lệch số double), phục hồi đúng từng bit
        stored = exp.arms[0].result.ref_delta["session"]
        assert isinstance(stored, str) and history.session_payload(exp.arms[0].result.ref_delta)["commands"] == s.commands
    e = client.get(f"/api/experiments/{exp.id}").json()
    assert e["mode"] == "interactive" and e["injections"] == 22 and e["status"] == "done"
    assert e["arms"][0]["result"]["check"]["session"]["commands"] == s.commands
    r = _rerun(client, exp.id)
    assert r["status"] == "done" and r["arms"][0]["result"]["check"]["identical"] is True
    assert r["arms"][0]["result"]["violations"] == e["arms"][0]["result"]["violations"]


def test_compare_websocket_save_and_rerun(client, jobs):
    with client.websocket_connect("/api/ws/compare") as ws:
        ws.send_json({"type": "configure", "left": LEFT, "right": RIGHT})
        hello = ws.receive_json()
        assert hello["type"] == "hello" and set(hello["info"]) == {"left", "right"}
        ws.send_json({"type": "inject", "kind": "heavy"})
        inj = ws.receive_json()
        assert inj["type"] == "injected"
        ws.receive_json()  # tick sau khi chèn
        ws.send_json({"type": "run_to_end"})
        tick = ws.receive_json()
        assert tick["type"] == "tick" and tick["finished"] and tick["mode"] == "interactive"
        assert tick["left"]["snapshot"]["completed"] == tick["right"]["snapshot"]["completed"]
        rid = inj["injection"]["req_ids"][0]
        ws.send_json({"type": "inspect", "req_id": rid, "side": "right"})
        insp = ws.receive_json()
        assert insp["side"] == "right" and insp["record"]["req_id"] == rid
        ws.send_json({"type": "save", "title": "test visual"})
        saved = ws.receive_json()
        assert saved["type"] == "saved"
    e = client.get(f"/api/experiments/{saved['experiment_id']}").json()
    assert e["kind"] == "visual" and [a["label"] for a in e["arms"]] == ["Trái · Fixed-DDQN+Guard · oracle s42 · OO",
                                                                           "Phải · SED-P99 · O"]
    r = _rerun(client, e["id"])
    assert all(a["result"]["check"]["identical"] for a in r["arms"])


def test_visual_replay_after_chunked_play_is_identical():
    """Kịch bản như trên giao diện: chạy theo nhịp 50 ms × tốc độ, burst giữa chừng, chạy đến hết, lưu, phát lại."""
    full = {**LEFT, "duration_minutes": 10.0}
    c = CompareSession(SessionConfig(**full), SessionConfig(**{**full, "router": "E", "guard": "E"}))
    for _ in range(80):
        c.advance(0.05 * 50)
    c.inject("burst")
    for _ in range(7):
        c.advance(0.05 * 50)
    c.run_to_end()
    for s in c.sides:
        r = replay(s.cfg, s.commands, s.t, s.finished)
        assert history.same(s.result(), r.result())

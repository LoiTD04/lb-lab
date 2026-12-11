"""Benchmark ETL, bảng tổng hợp và API Verified Simulation."""
import csv
import io
import time

import pytest

from app.api.experiments import get_session_factory
from app.main import app
from tests.conftest import needs_artifacts

pytestmark = needs_artifacts


def test_benchmark_etl_counts(synced_session):
    _, report = synced_session
    b = report["benchmarks"]
    assert b["guard2019"] == 2006
    assert b["finetune"] == 1180
    assert b["temporal"] == 600
    assert b["crossed"] == 450
    assert b["transfer2021"] == 40
    assert b["feasibility"] > 0


def _pick(rows, **kw):
    return next(r for r in rows if all(r[k] == v for k, v in kw.items()))


def test_summary_reproduces_paper_aggregates(client):
    """Các số tổng hợp đã đối chiếu ở M0-01 phải ra đúng từ bảng benchmark."""
    g = client.get("/api/benchmark/summary", params={"family_group": "guard2019"}).json()
    r = _pick(g, method="Fixed-DDQN", observer_router="O")
    assert r["rows"] == 295 and r["met_budget"] == 194
    assert round(r["violation_rate"] * 100, 4) == 0.4750
    r = _pick(g, method="Fixed-DDQN+Guard", observer_router="O")
    assert r["met_budget"] == 281 and round(r["violation_rate"] * 100, 4) == 0.3745

    t = client.get("/api/benchmark/summary", params={"family_group": "temporal"}).json()
    r = _pick(t, method="Fixed-DDQN", checkpoint_family="oracle_l2")
    assert r["met_budget"] == 20 and round(r["violation_rate"] * 100, 3) == 0.878
    r = _pick(t, method="Fixed-DDQN+Guard", checkpoint_family="estimated_ft")
    assert r["met_budget"] == 39 and round(r["violation_rate"] * 100, 3) == 0.711

    c = client.get("/api/benchmark/summary", params={"family_group": "crossed"}).json()
    assert {(x["observer_router"] + x["observer_guard"]): x["met_budget"] for x in c
            if x["method"] == "Fixed-DDQN+Guard"} == {"OO": 29, "OE": 19, "EO": 20, "EE": 9}


def test_benchmark_rows_and_export(client):
    rows = client.get("/api/benchmark/rows", params={"family_group": "transfer2021", "seed": 42}).json()
    assert len(rows) == 8 and all(r["source_file"].endswith("replays.csv") for r in rows)
    res = client.get("/api/benchmark/export.csv", params={"family_group": "crossed", "day": "d12"})
    assert res.status_code == 200 and res.text.startswith("source_file,source_row")
    assert len(res.text.strip().splitlines()) == 1 + 150


def test_benchmark_detail_filters_match_in_rows_summary_and_export(client):
    filters = {
        "family_group": "finetune",
        "workload_key": "2019-d08-10675309",
        "method": "Fixed-DDQN+Guard",
        "family": "estimated_ft",
        "seed": 42,
    }
    res = client.get("/api/benchmark/rows", params=filters)
    assert res.status_code == 200
    (row,) = res.json()
    assert row["method"] == filters["method"]
    assert row["checkpoint_family"] == filters["family"]
    assert row["workload_key"] == filters["workload_key"]
    assert row["seed"] == filters["seed"]

    res = client.get("/api/benchmark/summary", params=filters)
    assert res.status_code == 200
    (summary,) = res.json()
    assert summary["rows"] == 1
    assert summary["method"] == row["method"]
    assert summary["checkpoint_family"] == row["checkpoint_family"]
    assert summary["violation_rate"] == row["metrics"]["violation_rate"]

    res = client.get("/api/benchmark/export.csv", params=filters)
    assert res.status_code == 200
    (exported,) = csv.DictReader(io.StringIO(res.text))
    for column in ("source_file", "source_row", "method", "checkpoint_family", "workload_key", "seed"):
        assert exported[column] == str(row[column])


@pytest.fixture
def jobs(synced_session):
    Session, _ = synced_session
    app.dependency_overrides[get_session_factory] = lambda: Session
    yield
    app.dependency_overrides.pop(get_session_factory, None)


def _wait(client, exp_id, timeout=300):
    end = time.time() + timeout
    while time.time() < end:
        e = client.get(f"/api/experiments/{exp_id}").json()
        if e["status"] in ("done", "failed"):
            return e
        time.sleep(.5)
    raise TimeoutError(exp_id)


def test_verified_run_matches_kernel_and_paper(client, jobs):
    res = client.post("/api/verified/runs", json={"policy": "SED-P99+Guard", "router": "O", "guard": "O",
                                                  "workload_key": "2019-d08-10675309"})
    assert res.status_code == 202
    e = _wait(client, res.json()["id"])
    assert e["status"] == "done", e
    check = e["arms"][0]["result"]["check"]
    assert check["level"] == "V"
    assert check["kernel"]["status"] == "identical"
    assert check["paper"]["exact"] is True
    csv = client.get(f"/api/experiments/{e['id']}/arms/{e['arms'][0]['id']}/requests.csv")
    assert csv.status_code == 200 and len(csv.text.splitlines()) == 1 + e["arms"][0]["result"]["n"]


def test_verified_supported_level_without_paper_row(client, jobs):
    res = client.post("/api/verified/runs", json={"policy": "Fixed-DDQN+Guard", "family": "oracle_l2", "seed": 42,
                                                  "router": "O", "guard": "O", "workload_key": "2021-elapsed08"})
    e = _wait(client, res.json()["id"])
    check = e["arms"][0]["result"]["check"]
    assert check["level"] == "S" and check["paper"] is None and check["kernel"]["status"] == "identical"


@pytest.mark.parametrize("body", [
    {"policy": "LeastWork", "router": "E", "workload_key": "2019-d08-10675309"},          # chỉ có Oracle
    {"policy": "Fixed-DDQN", "router": "O", "workload_key": "2019-d08-10675309"},          # thiếu checkpoint
    {"policy": "SED-P50", "family": "oracle_l2", "router": "O", "workload_key": "2019-d08-10675309"},
    {"policy": "Nope", "router": "O", "workload_key": "2019-d08-10675309"},
    {"policy": "SED-P50", "router": "O", "workload_key": "khong-co"},
])
def test_verified_rejects_unsupported(client, jobs, body):
    assert client.post("/api/verified/runs", json=body).status_code == 422


def test_random_rows_equal_source_csv(client):
    """Lấy ngẫu nhiên dòng trong CSDL, so với đúng dòng đó trong file CSV gốc."""
    import random

    import pandas as pd

    from app.core.config import get_settings
    rng = random.Random(7)
    for group in ("guard2019", "finetune", "temporal", "crossed", "transfer2021", "heuristics", "feasibility"):
        rows = client.get("/api/benchmark/rows", params={"family_group": group}).json()
        assert rows, group
        for r in rng.sample(rows, min(5, len(rows))):
            src = pd.read_csv(get_settings().upstream_dir / r["source_file"])
            line = src.iloc[r["source_row"] - 2]
            for k, v in r["metrics"].items():
                if k.startswith("source_") or v is None:
                    continue
                assert v == (bool(line[k]) if isinstance(v, bool) else line[k]), (group, r["source_row"], k)

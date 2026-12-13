import numpy as np
from sqlalchemy import select

from app.core.config import get_settings
from app.models import Function
from app.registry import checkpoints, workloads
from tests.conftest import needs_artifacts

pytestmark = needs_artifacts


def test_sync_report(synced_session):
    _, report = synced_session
    assert report["artifacts"].get("mismatch", 0) == 0
    assert report["workloads"] == 59 + 30 + 2
    assert report["checkpoints"] == 10


def test_checkpoints_shape_and_shared_scales():
    found = checkpoints.discover(get_settings().release_dir)
    assert {(c.family, c.seed) for c in found} == {(f, s) for f in checkpoints.FAMILIES for s in checkpoints.SEEDS}
    scales = [checkpoints.load(c.path).scales for c in found]
    for s in scales[1:]:  # M0: scales giống nhau ở mọi checkpoint
        np.testing.assert_array_equal(s, scales[0])


def test_workload_2019_slo_rule():
    s = get_settings()
    bank = workloads.load_bank(s.release_dir, "2019")
    wf = next(w for w in workloads.discover(s.release_dir) if w.group == "guard2019")
    data = workloads.read(wf, bank["names"])
    # deadline = max(0,1 s; 2 x est_p99) (M0-02, mục 2)
    np.testing.assert_allclose(data.x[:, 4], np.maximum(0.1, 2 * data.x[:, 2]), rtol=1e-9)
    assert (data.ids >= 0).all()
    assert abs(workloads.summarize(data)["offered_load"] - 0.6) < 0.01


def test_api(client, synced_session):
    assert client.get("/api/health").json() == {"status": "ok"}
    summary = client.get("/api/artifacts").json()
    assert summary["mismatches"] == [] and summary["by_status"].get("ok", 0) > 0
    assert len(client.get("/api/workloads", params={"group": "temporal2019"}).json()) == 30
    # Danh mục hàm không còn API riêng (phiên mô phỏng gửi qua WebSocket) nhưng vẫn phải đủ ba nhóm
    Session, _ = synced_session
    with Session() as db:
        groups = set(db.scalars(select(Function.complexity).where(Function.dataset == "2019")))
    assert groups == {"light", "medium", "heavy"}
    cks = client.get("/api/checkpoints").json()
    assert all(c["verified"] for c in cks) and len(cks) == 10
    assert any(r["level"] == "V" for r in client.get("/api/compat", params={"group": "guard2019"}).json())

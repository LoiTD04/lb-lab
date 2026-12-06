"""Đo hiệu năng lab (yêu cầu phi chức năng).

Phần 1 — batch (trong tiến trình, 1 luồng như container api): thời gian SimCore chạy nguyên workload.
Phần 2 — phiên tương tác qua WebSocket của stack đang chạy (docker compose up): mở N phiên đồng thời ở
tốc độ ×K, đo khoảng cách giữa các tick nhận được và tốc độ mô phỏng thực tế so với tốc độ yêu cầu.

Chạy bằng venv của backend:
    backend/.venv/Scripts/python scripts/benchmark_perf.py [--api ws://localhost:8000] [--seconds 10]
Kết quả: docs/verification/hieu-nang.md
"""
import argparse
import asyncio
import json
import os
import platform
import statistics
import sys
import time
from datetime import datetime
from pathlib import Path

for v in ("NUMBA_NUM_THREADS", "OMP_NUM_THREADS", "MKL_NUM_THREADS", "OPENBLAS_NUM_THREADS"):
    os.environ.setdefault(v, "1")

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "backend"))
OUT = ROOT / "docs" / "verification" / "hieu-nang.md"

BIG = "2019-d14-r03"          # workload lớn nhất (159.677 request)
D08 = "2019-d08-10675309"
BATCH_CASES = [  # (nhãn, policy, family, seed, router, guard)
    ("Fixed-DDQN+Guard (OO)", "Fixed-DDQN+Guard", "oracle_l2", 42, "O", "O"),
    ("Fixed-DDQN (O)", "Fixed-DDQN", "oracle_l2", 42, "O", "-"),
    ("SED-P99+Guard (OO)", "SED-P99+Guard", "none", None, "O", "O"),
    ("LeastWork", "LeastWork", "none", None, "O", "-"),
]
SESSION_CFG = {"policy": "Fixed-DDQN+Guard", "family": "oracle_l2", "seed": 42, "router": "O", "guard": "O",
               "workload_key": D08}
TICK_S = 0.05


def vn(x: float, d: int = 0) -> str:
    """Số kiểu Việt Nam: dấu chấm hàng nghìn, dấu phẩy thập phân."""
    return f"{x:,.{d}f}".replace(",", "_").replace(".", ",").replace("_", ".")


def pct(xs: list[float], q: float) -> float:
    xs = sorted(xs)
    return xs[min(len(xs) - 1, int(q * len(xs)))]


def batch_part() -> list[str]:
    from app.engine import verified
    from app.registry import workloads
    from app.core.config import get_settings
    wl = {w.key: w for w in workloads.discover(get_settings().release_dir)}
    rows = []
    for label, pol, fam, seed, ro, gu in BATCH_CASES:
        group = wl[BIG].group
        key = BIG
        try:
            verified.validate(pol, fam, seed, ro, gu, group)
        except Exception:
            key = D08  # cấu hình không có cho nhóm temporal thì đo trên d08
        verified.execute(pol, fam, seed, ro, gu, key)  # lượt đầu: numba biên dịch, nạp checkpoint
        times = []
        for _ in range(3):
            out = verified.execute(pol, fam, seed, ro, gu, key)
            times.append(out["runtime_s"])
        n = out["summary"]["n"]
        t = statistics.median(times)
        rows.append(f"| {label} | {key} | {vn(n)} | {vn(t, 2)} | {vn(n / t)} |")
        print("  batch", label, key, n, f"{t:.2f}s", flush=True)
    return rows


async def one_session(api: str, speed: float, seconds: float, ready: asyncio.Event, go: asyncio.Event) -> dict:
    import websockets
    async with websockets.connect(f"{api}/api/ws/session", max_size=None) as ws:
        await ws.send(json.dumps({"type": "configure", "config": SESSION_CFG}))
        hello = json.loads(await ws.recv())
        if hello.get("type") != "hello":
            raise RuntimeError(hello)
        await ws.send(json.dumps({"type": "speed", "value": speed}))
        ready.set()
        await go.wait()
        await ws.send(json.dumps({"type": "play"}))
        arrivals, sim_t = [], []
        t_end = time.perf_counter() + seconds
        while time.perf_counter() < t_end:
            try:
                msg = json.loads(await asyncio.wait_for(ws.recv(), timeout=max(0.01, t_end - time.perf_counter())))
            except asyncio.TimeoutError:
                break
            if msg.get("type") == "tick":
                arrivals.append(time.perf_counter())
                sim_t.append(msg["t"])
        await ws.send(json.dumps({"type": "pause"}))
    gaps = [(b - a) * 1000 for a, b in zip(arrivals, arrivals[1:])]
    wall = arrivals[-1] - arrivals[0] if len(arrivals) > 1 else float("nan")
    return {"ticks": len(arrivals), "gap_mean": statistics.mean(gaps), "gap_p95": pct(gaps, .95),
            "gap_max": max(gaps), "rate": (sim_t[-1] - sim_t[0]) / wall / speed}


async def sessions_case(api: str, n: int, speed: float, seconds: float) -> dict:
    readies = [asyncio.Event() for _ in range(n)]
    go = asyncio.Event()
    tasks = [asyncio.create_task(one_session(api, speed, seconds, r, go)) for r in readies]
    await asyncio.gather(*(r.wait() for r in readies))
    go.set()
    res = await asyncio.gather(*tasks)
    return {"n": n, "speed": speed,
            "gap_mean": statistics.mean(r["gap_mean"] for r in res),
            "gap_p95": max(r["gap_p95"] for r in res),
            "gap_max": max(r["gap_max"] for r in res),
            "rate": min(r["rate"] for r in res)}


def session_part(api: str, seconds: float) -> list[str]:
    rows = []
    for n, speed in [(1, 1), (1, 50), (1, 500), (2, 50), (4, 50), (8, 50), (8, 500)]:
        r = asyncio.run(sessions_case(api, n, speed, seconds))
        ok = "đạt" if r["rate"] >= 0.95 and r["gap_p95"] <= 100 else "**không đạt**"
        rows.append(f"| {n} | ×{vn(speed)} | {vn(r['gap_mean'], 1)} | {vn(r['gap_p95'], 1)} | {vn(r['gap_max'])} | "
                    f"{vn(r['rate'] * 100)}% | {ok} |")
        print("  ws", n, speed, {k: round(v, 3) for k, v in r.items()}, flush=True)
    return rows


async def limit_check(api: str) -> str:
    """Mở 9 phiên cùng lúc: 8 phiên đầu phải mở được, phiên thứ 9 phải bị từ chối."""
    import websockets
    socks, results = [], []
    try:
        for _ in range(9):
            ws = await websockets.connect(f"{api}/api/ws/session", max_size=None)
            socks.append(ws)
            await ws.send(json.dumps({"type": "configure", "config": SESSION_CFG}))
            msg = json.loads(await ws.recv())
            results.append(msg.get("type") if msg.get("type") == "hello" else f"error: {msg.get('message')}")
    finally:
        for ws in socks:
            await ws.close()
    ok = results[:8] == ["hello"] * 8 and results[8].startswith("error")
    return (f"Mở 9 phiên cùng lúc: {sum(r == 'hello' for r in results)} phiên mở được, phiên thứ 9 nhận "
            f"\"{results[8]}\" → {'đạt' if ok else '**không đạt**'}.")


def main() -> int:
    if hasattr(sys.stdout, "reconfigure"):
        sys.stdout.reconfigure(encoding="utf-8", errors="replace")
    ap = argparse.ArgumentParser()
    ap.add_argument("--api", default="ws://localhost:8000")
    ap.add_argument("--seconds", type=float, default=10.0)
    ap.add_argument("--skip-batch", action="store_true")
    args = ap.parse_args()
    print("Phần 1: batch")
    batch = [] if args.skip_batch else batch_part()
    print("Phần 2: phiên WebSocket")
    ws = session_part(args.api, args.seconds)
    limit = asyncio.run(limit_check(args.api))
    print(" ", limit)
    lines = [
        "# Đo hiệu năng",
        "",
        f"*Sinh bởi `scripts/benchmark_perf.py` lúc {datetime.now():%d/%m/%Y %H:%M}. "
        f"Máy: {platform.processor() or platform.machine()}, {os.cpu_count()} luồng, {platform.system()} {platform.release()}.*",
        "",
        "## 1. Chạy batch (Verified, So sánh nhanh)",
        "Chỉ tính thời gian SimCore định tuyến nguyên workload (không gồm nạp dữ liệu, kernel gốc đối chiếu và "
        "ghi CSDL), 1 luồng như container api; trung vị 3 lần sau một lượt khởi động (numba biên dịch).",
        "",
        "| Thuật toán | Workload | Request | Thời gian (s) | Request/s |",
        "|---|---|---|---|---|",
        *batch,
        "",
        "## 2. Phiên tương tác đồng thời (WebSocket qua stack Docker)",
        f"Mỗi phiên: Fixed-DDQN+Guard OO, checkpoint oracle seed 42, workload {D08}. Server gửi một tick mỗi "
        f"{TICK_S * 1000:.0f} ms; mỗi lượt đo {args.seconds:g} giây. \"Tốc độ đạt\" = thời gian mô phỏng trôi qua / "
        "(thời gian thật × tốc độ yêu cầu), lấy phiên chậm nhất. Đạt khi tốc độ ≥ 95% và P95 khoảng cách tick ≤ 100 ms.",
        "",
        "| Số phiên | Tốc độ | Khoảng cách tick TB (ms) | P95 (ms) | Lớn nhất (ms) | Tốc độ đạt | Kết luận |",
        "|---|---|---|---|---|---|---|",
        *ws,
        "",
        "## 3. Giới hạn số phiên",
        "Server giới hạn 8 phiên mở cùng lúc (`SessionManager.MAX_SESSIONS`). " + limit,
    ]
    OUT.parent.mkdir(parents=True, exist_ok=True)
    OUT.write_text("\n".join(lines) + "\n", encoding="utf-8")
    print("Đã ghi", OUT.relative_to(ROOT))
    return 0


if __name__ == "__main__":
    sys.exit(main())

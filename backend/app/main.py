"""Điểm vào FastAPI."""
import logging
import threading
from contextlib import asynccontextmanager

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from app.api import benchmark, experiments, registry, sessions
from app.core.config import get_settings

log = logging.getLogger("uvicorn.error")


def warmup() -> None:
    """Mở một phiên nhỏ và chạy một batch ngắn để numba biên dịch kernel (và nạp workload, checkpoint mặc định)
    trước khi người dùng đầu tiên mở trang. Lỗi ở đây chỉ ghi log, không chặn API."""
    try:
        from app.engine import kernels
        from app.engine.policies import POLICIES, observers_for
        from app.engine.simcore import SPEEDS, WORKERS
        from app.session.session import Session, SessionConfig
        s = Session(SessionConfig(policy="Fixed-DDQN+Guard", workload_key="2019-d08-10675309", router="O",
                                  guard="O", family="oracle_l2", seed=42, duration_minutes=1.0))
        s.step()
        s.advance(5.0)
        spec, m, b = POLICIES[s.cfg.policy], s.model, s.bank
        o = observers_for(spec, "O", "O")
        x = s.x[:200]
        kernels.run_batch(x, s.ids[:200], x[:, 2].copy(), SPEEDS, WORKERS, m.scales, m.weights, spec.method,
                          spec.guard, o.router_est, o.guard_est, 1., b["bank"], b["offsets"], b["prefix"], b["means"])
        log.info("warmup: kernel đã biên dịch")
    except Exception as e:  # noqa: BLE001
        log.warning("warmup bỏ qua: %s", e)


@asynccontextmanager
async def lifespan(_: FastAPI):
    if get_settings().warmup:
        threading.Thread(target=warmup, name="warmup", daemon=True).start()
    yield


app = FastAPI(title="Interactive Load Balancing Lab", version="0.1.0", lifespan=lifespan)
app.add_middleware(CORSMiddleware, allow_origins=get_settings().cors_origins,
                   allow_methods=["*"], allow_headers=["*"])
app.include_router(registry.router)
app.include_router(benchmark.router)
app.include_router(experiments.router)
app.include_router(sessions.router)


@app.get("/api/health")
def health():
    return {"status": "ok"}

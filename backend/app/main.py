"""Điểm vào FastAPI."""
from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from app.api import benchmark, experiments, registry, sessions
from app.core.config import get_settings

app = FastAPI(title="Interactive Load Balancing Lab", version="0.1.0")
app.add_middleware(CORSMiddleware, allow_origins=get_settings().cors_origins,
                   allow_methods=["*"], allow_headers=["*"])
app.include_router(registry.router)
app.include_router(benchmark.router)
app.include_router(experiments.router)
app.include_router(sessions.router)


@app.get("/api/health")
def health():
    return {"status": "ok"}

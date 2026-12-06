"""Chỉ số tổng hợp. Cùng công thức với replay_io.results của source nghiên cứu."""
import numpy as np

from app.engine import kernels

BUDGET = 0.005  # ngưỡng tỉ lệ vi phạm deadline 0,5%


def summarize(deadlines: np.ndarray, rec: np.ndarray) -> dict:
    lat = rec[:, kernels.LATENCY]
    action, proposal = rec[:, kernels.ACTION], rec[:, kernels.PROPOSAL]
    risk, proposed_risk = rec[:, kernels.RISK], rec[:, kernels.PROPOSAL_RISK]
    error, direct, oracle_risk = rec[:, kernels.WAIT_ERROR], rec[:, kernels.DIRECT], rec[:, kernels.ORACLE_RISK]
    miss = lat > deadlines
    override = action != proposal
    return dict(
        n=len(lat), violations=int(miss.sum()), violation_rate=float(miss.mean()),
        met_budget=bool(miss.mean() <= BUDGET), mean_ms=float(lat.mean() * 1000),
        p95_ms=float(np.quantile(lat, .95) * 1000), p99_ms=float(np.quantile(lat, .99) * 1000),
        overrides=int(override.sum()), override_rate=float(override.mean()),
        wait_bias_ms=float(error.mean() * 1000), wait_MAE_ms=float(np.abs(error).mean() * 1000),
        risk_vs_oracle_MAE=float(np.abs(risk - oracle_risk).mean()),
        brier=float(np.mean(np.square(risk - miss))), risk_mean=float(risk.mean()),
        oracle_state_brier=float(np.mean(np.square(oracle_risk - miss))),
        direct_saves=int(np.count_nonzero(override & (direct > 0) & ~miss)),
        direct_losses=int(np.count_nonzero(override & (direct == 0) & miss)),
        risk_drop_mean=float(np.mean(proposed_risk[override] - risk[override])) if override.any() else 0.,
        requests_per_server=[int(np.count_nonzero(action == j)) for j in range(3)],
    )

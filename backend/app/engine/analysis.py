"""Phân tích kết quả một arm từ log thật của SimCore: CDF latency và Guard override."""
import numpy as np

from app.engine import kernels

CDF_PROBS = np.concatenate([np.linspace(0, .99, 100), [.995, .999, 1.]])
RISK_BINS = [0., 1e-4, 1e-3, 5e-3, 1e-2, 5e-2, .1, .5, 1.0000001]   # 5e-3 = ngưỡng θ của guard
TIME_BINS = 60


def latency_cdf(rec: np.ndarray) -> dict:
    lat = rec[:, kernels.LATENCY] * 1000
    return {"p": CDF_PROBS.tolist(), "ms": np.quantile(lat, CDF_PROBS).tolist()}


def overrides(rec: np.ndarray, arrivals: np.ndarray, deadlines: np.ndarray) -> dict:
    """Guard đổi server bao nhiêu, ở đâu, khi nào, và có giúp tránh trễ hạn không.

    direct = 1 nếu request sẽ trễ hạn khi gửi tới server đề xuất (tính với trạng thái thật lúc quyết định,
    giống cột direct của source). "Cứu được" = override, server đề xuất sẽ trễ, server được chọn đúng hạn.
    """
    action = rec[:, kernels.ACTION].astype(int)
    proposal = rec[:, kernels.PROPOSAL].astype(int)
    over = action != proposal
    miss = rec[:, kernels.LATENCY] > deadlines
    direct = rec[:, kernels.DIRECT] > 0
    t = arrivals - arrivals[0]
    edges = np.linspace(0, max(t[-1], 1e-9), TIME_BINS + 1)
    idx = np.clip(np.searchsorted(edges, t, side="right") - 1, 0, TIME_BINS - 1)
    n_bin = np.bincount(idx, minlength=TIME_BINS)
    o_bin = np.bincount(idx, weights=over, minlength=TIME_BINS)
    m_bin = np.bincount(idx, weights=miss, minlength=TIME_BINS)
    prisk = rec[:, kernels.PROPOSAL_RISK]
    hist_over, _ = np.histogram(prisk[over], bins=RISK_BINS)
    hist_keep, _ = np.histogram(prisk[~over], bins=RISK_BINS)
    return {
        "total": int(over.sum()),
        "rate": float(over.mean()),
        "from_server": [int(np.count_nonzero(over & (proposal == j))) for j in range(3)],
        "to_server": [int(np.count_nonzero(over & (action == j))) for j in range(3)],
        "saves": int(np.count_nonzero(over & direct & ~miss)),
        "losses": int(np.count_nonzero(over & ~direct & miss)),
        "override_missed": int(np.count_nonzero(over & miss)),
        "timeline": {
            "t": ((edges[:-1] + edges[1:]) / 2).tolist(),
            "override_rate": np.divide(o_bin, n_bin, out=np.zeros(TIME_BINS), where=n_bin > 0).tolist(),
            "violation_rate": np.divide(m_bin, n_bin, out=np.zeros(TIME_BINS), where=n_bin > 0).tolist(),
            "requests": n_bin.tolist(),
        },
        "proposal_risk_hist": {"bins": RISK_BINS[:-1] + [1.0], "override": hist_over.tolist(),
                               "keep": hist_keep.tolist()},
    }


def analyze(rec: np.ndarray, x: np.ndarray) -> dict:
    return {"cdf": latency_cdf(rec), "overrides": overrides(rec, x[:, 0], x[:, 4])}

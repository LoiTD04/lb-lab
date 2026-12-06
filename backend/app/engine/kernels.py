"""Kernel số của SimCore: định tuyến từng request một.

Port từ source nghiên cứu (vendor/qso, commit 9912db6):
  - routing_simulator.decide / replay       (DDQN, SED, RiskOnly, Runtime Guard, estimator)
  - crossed_router.crossed_kernel           (tách quan sát của router và guard: OO/OE/EO/EE)
  - simulation_baselines._eval_heuristic    (LeastWork, WRR)
Giữ nguyên thứ tự phép tính để kết quả trùng tuyệt đối (kiểm bằng tests/test_engine_equivalence.py).
Bổ sung so với gốc, chỉ để hiển thị, không ảnh hưởng quyết định:
  - trả Q-value, wait, delay, rủi ro và feature quan sát của cả 3 server cho Decision Inspector;
  - Round Robin (baseline bổ sung của demo, không có trong paper).
"""
import numpy as np
from numba import njit

# method
DDQN, SED, RISK_ONLY, LEAST_WORK, WRR, ROUND_ROBIN = 0, 1, 2, 3, 4, 5

# Cột của bản ghi dispatch. 0..8 trùng ý nghĩa với output `replay` gốc
LATENCY, ACTION, PROPOSAL, RISK, PROPOSAL_RISK, WAIT_ERROR, DIRECT, WAIT, ORACLE_RISK = range(9)
START, END, WORKER = 10, 11, 12
Q0, RISK0, WAIT0, DELAY0 = 13, 16, 19, 22
OBS0 = 25          # 4 feature thô theo quan sát của router, mỗi server: wait_min, backlog_mean, wait_max, busy_frac
REC_WIDTH = 37


@njit(cache=True)
def survival(samples, usable_demand):
    return 1. - np.searchsorted(samples, usable_demand, side="right") / len(samples)


@njit(cache=True)
def remaining_demand(group, elapsed, bank, digits, prefix, means):
    lo, hi = digits[group], digits[group + 1]
    first = lo + np.searchsorted(bank[lo:hi], elapsed, side="right")
    if first == hi:

        return means[group]
    return max(0., (prefix[hi] - prefix[first]) / (hi - first) - elapsed)


@njit(cache=True)
def estimated_calendar(now, speeds, workers, heads, begins, ids,
                       pending, bank, offsets, prefix, means, bias, result):
    """Estimated State: chỉ biết start/complete đã xảy ra, phần còn lại ước lượng từ profile lịch sử."""
    for j in range(len(workers)):
        residual = np.zeros(workers[j])
        for k in range(workers[j]):
            event = heads[j, k]
            if event >= 0 and begins[event] <= now:
                elapsed = (now - begins[event]) * speeds[j]
                residual[k] = remaining_demand(ids[event], elapsed, bank, offsets,
                                               prefix, means) / speeds[j]

        ordered = np.sort(residual)
        level = ordered[0]
        queued = max(0., pending[j]) / speeds[j]
        for k in range(1, workers[j]):
            fill = (ordered[k] - level) * k
            if queued < fill:
                level += queued / k
                queued = 0.
                break
            queued -= fill
            level = ordered[k]
        level += queued / workers[j]
        for k in range(workers[j]):
            result[j, k] = now + bias * max(level, residual[k])


@njit(cache=True)
def decide(now, last, p50, p99, pred, deadline, samples, avail, risk_avail, speeds, workers,
           scales, weights, method, guard, trigger, reduction, q_out, wait, delay, risk_all):
    """Quyết định của router (avail) và guard (risk_avail). Giống decide của crossed_kernel."""
    q = np.zeros(len(speeds), np.float32)
    if method == 0:
        obs = np.empty(4 + 6 * len(speeds), np.float32)
        p50 = max(p50, 1e-6)
        p99 = max(p50, p99)
        obs[0] = min(1., max(0., np.log1p(p50) / scales[0]))
        obs[1] = min(1., max(0., np.log1p(p99) / scales[1]))
        obs[2] = min(1., max(0., p99 / p50 / scales[2]))
        obs[3] = min(1., max(0., np.log1p(max(0., now - last)) / scales[3]))
    for j in range(len(speeds)):
        rmin, rmax, total, busy = np.inf, 0., 0., 0.
        for k in range(workers[j]):
            r = max(0., avail[j, k] - now)
            rmin = min(rmin, r)
            rmax = max(rmax, r)
            total += r
            busy += r > 0
        wait[j] = max(0., np.min(risk_avail[j, :workers[j]]) - now)
        delay[j] = rmin + pred / speeds[j]
        if method == 0:
            pos = 4 + 6 * j
            obs[pos] = speeds[j] / np.max(speeds)
            obs[pos + 1] = workers[j] / np.max(workers)
            obs[pos + 2] = min(1., rmin / scales[4])
            obs[pos + 3] = min(1., total / workers[j] / scales[4])
            obs[pos + 4] = min(1., rmax / (2 * scales[4]))
            obs[pos + 5] = busy / workers[j]
    if method == 0:
        w0, b0, w1, b1, w2, b2 = weights
        h = np.maximum(np.dot(w0, obs) + b0, np.float32(0.))
        h = np.maximum(np.dot(w1, h) + b1, np.float32(0.))
        q = np.dot(w2, h) + b2
        proposal = np.argmax(q)
    else:
        proposal = np.argmin(delay)
    original_risk = survival(samples, (deadline - wait[proposal]) * speeds[proposal])
    pick, risk = proposal, original_risk
    if method == 2 or (guard and original_risk > trigger):
        for j in range(len(speeds)):
            if j == proposal:
                continue
            alternative = survival(samples, (deadline - wait[j]) * speeds[j])
            better = q[j] > q[pick] if method == 0 else delay[j] < delay[pick]
            if alternative < risk or (alternative == risk and better):
                pick, risk = j, alternative
    if method != 2 and original_risk - risk < reduction - 1e-15:
        pick, risk = proposal, original_risk
    for j in range(len(speeds)):
        q_out[j] = q[j]
        risk_all[j] = survival(samples, (deadline - wait[j]) * speeds[j])
    return pick, proposal, risk, original_risk, wait[pick]


@njit(cache=True)
def dispatch(i, now, p50, p99, pred, deadline, demand, group,
             truth, head, tail, links, starts, ends, flags, ids, pending, predicted, last, wrr_cur, rr_next,
             speeds, workers, scales, weights, method, guard, router_est, guard_est, bias,
             bank, offsets, prefix, means, trigger, reduction, rec):
    """Định tuyến request thứ i (thân vòng lặp của replay gốc). Ghi kết quả vào rec (REC_WIDTH)."""
    m = len(workers)
    # Sổ sách của estimator luôn được cập nhật (không ảnh hưởng chế độ Oracle),
    # nhờ vậy có thể đổi Oracle <-> Estimated giữa phiên mà trạng thái vẫn nhất quán.
    for j in range(m):
        for k in range(workers[j]):
            event = head[j, k]
            while event >= 0 and starts[event] <= now:
                if flags[event] == 1.:
                    pending[j] -= means[ids[event]]
                    flags[event] = 0.
                if ends[event] > now:
                    break
                event = links[event]
            head[j, k] = event
    if router_est or guard_est:
        estimated_calendar(now, speeds, workers, head, starts, ids,
                           pending, bank, offsets, prefix, means, bias, predicted)
    avail = predicted if router_est else truth
    risk_avail = predicted if guard_est else truth
    samples = bank[offsets[group]:offsets[group + 1]]
    for j in range(m):  # chỉ để hiển thị trong Decision Inspector
        rmin, rmax, total, busy = np.inf, 0., 0., 0.
        for k in range(workers[j]):
            r = max(0., avail[j, k] - now)
            rmin = min(rmin, r)
            rmax = max(rmax, r)
            total += r
            busy += r > 0
        rec[OBS0 + 4 * j] = rmin
        rec[OBS0 + 4 * j + 1] = total / workers[j]
        rec[OBS0 + 4 * j + 2] = rmax
        rec[OBS0 + 4 * j + 3] = busy / workers[j]
    q = rec[Q0:Q0 + 3]
    risk_all = rec[RISK0:RISK0 + 3]
    wait = rec[WAIT0:WAIT0 + 3]
    delay = rec[DELAY0:DELAY0 + 3]

    if method <= 2:
        qq = np.zeros(m, np.float32)
        action, proposal, risk, proposal_risk, expected = decide(
            now, last[0], p50, p99, pred, deadline, samples, avail, risk_avail,
            speeds, workers, scales, weights, method, guard, trigger, reduction, qq, wait, delay, risk_all)
        for j in range(m):
            q[j] = qq[j]
    else:
        # Heuristic chỉ dùng trạng thái thật (Oracle), không có guard (đúng như source)
        if method == 3:  # LeastWork
            best = 1e300
            action = 0
            for h in range(m):
                score = 0.
                for k in range(workers[h]):
                    score += max(truth[h, k] - now, 0.)
                if score < best:
                    best = score
                    action = h
        elif method == 4:  # WRR
            weights_wrr = speeds * workers
            wrr_cur += weights_wrr
            action = np.argmax(wrr_cur)
            wrr_cur[action] -= weights_wrr.sum()
        else:  # Round Robin
            action = rr_next[0] % m
            rr_next[0] += 1
        proposal = action
        for j in range(m):
            q[j] = 0.
            wait[j] = max(0., np.min(truth[j, :workers[j]]) - now)
            delay[j] = wait[j] + pred / speeds[j]
            risk_all[j] = survival(samples, (deadline - wait[j]) * speeds[j])
        risk = risk_all[action]
        proposal_risk = risk
        expected = wait[action]

    k = np.argmin(truth[action, :workers[action]])
    start = max(now, truth[action, k])
    end = start + demand / speeds[action]
    hypothetical_wait = max(0., np.min(truth[proposal, :workers[proposal]]) - now)
    rec[0] = end - now
    rec[1] = action
    rec[2] = proposal
    rec[3] = risk
    rec[4] = proposal_risk
    rec[5] = expected - (start - now)
    rec[6] = hypothetical_wait + demand / speeds[proposal] > deadline
    rec[7] = start - now
    rec[8] = survival(samples, (deadline - (start - now)) * speeds[action])
    rec[9] = 0.
    rec[START] = start
    rec[END] = end
    rec[WORKER] = k
    truth[action, k] = end
    starts[i], ends[i] = start, end
    ids[i] = group
    flags[i] = 0.
    if head[action, k] < 0:
        head[action, k] = i
    else:
        links[tail[action, k]] = i
    tail[action, k] = i
    if start > now:
        pending[action] += means[group]
        flags[i] = 1.
    last[0] = now


@njit(cache=True)
def new_state(capacity, t0, workers):
    m, width = len(workers), np.max(workers)
    truth = np.full((m, width), np.inf)
    for j in range(m):
        truth[j, :workers[j]] = t0
    head = np.full((m, width), -1)
    tail = np.full((m, width), -1)
    links = np.full(capacity, -1)
    starts = np.empty(capacity)
    ends = np.empty(capacity)
    flags = np.zeros(capacity)
    ids = np.zeros(capacity, np.int64)
    pending = np.zeros(m)
    predicted = np.full((m, width), np.inf)
    last = np.array([t0])
    wrr_cur = np.zeros(m)
    rr_next = np.zeros(1, np.int64)
    return truth, head, tail, links, starts, ends, flags, ids, pending, predicted, last, wrr_cur, rr_next


@njit(cache=True)
def run_batch(x, group, preds, speeds, workers, scales, weights, method, guard, router_est, guard_est,
              bias, bank, offsets, prefix, means, trigger=.005, reduction=.005):
    """Chạy cả workload (Verified / Fast Comparison). x có cột arrival, est_p50, est_p99, service_demand, slo."""
    n = len(x)
    state = new_state(n, x[0, 0], workers)
    truth, head, tail, links, starts, ends, flags, ids, pending, predicted, last, wrr_cur, rr_next = state
    out = np.zeros((n, REC_WIDTH))
    for i in range(n):
        dispatch(i, x[i, 0], x[i, 1], x[i, 2], preds[i], x[i, 4], x[i, 3], group[i],
                 truth, head, tail, links, starts, ends, flags, ids, pending, predicted, last, wrr_cur, rr_next,
                 speeds, workers, scales, weights, method, guard, router_est, guard_est, bias,
                 bank, offsets, prefix, means, trigger, reduction, out[i])
    return out

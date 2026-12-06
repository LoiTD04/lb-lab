# M0-02: Khóa thiết kế (ma trận tương thích, quy tắc dữ liệu, sự kiện, DB)

*06/12/2026 · Dựa trên source @ `9912db6`, release v1.0.0 · Mục nào ghi **(đề xuất)** là chờ user duyệt*

## 1. Dữ liệu có sẵn
| Nhóm | Số file | Request mỗi file | Thời lượng | Nguồn |
|---|---|---|---|---|
| Azure 2019 d08 | 28 | ~122k | 180 phút | `reconstructed-workloads/.../deadline_guard_v1/inputs/d08_*.csv.gz` |
| Azure 2019 d09 | 31 | ~122k | 180 phút | như trên |
| Azure 2019 d12 / d13 / d14 | 10 / 10 / 10 | 121k / 142k / 157k | 180 phút | `temporal-replay-inputs/data/temporal/evidence/inputs/2019_R0/` |
| Azure 2021 (reserved) | 2 (`elapsed07`, `elapsed08`) | 17k / 26,5k | ~43 phút | `temporal-replay-inputs/.../2021_reserved/*.npz` |

- Tải danh nghĩa của mọi workload là **0,6**: tổng service demand trên tổng năng lực (1,5×4 + 1,0×3 + 0,7×2 = 10,4).
- Tốc độ đến trung bình khoảng 11–14,5 request/giây.
- Các đoạn 2021 ngày 9–13 trong paper **không có** trong release (cần dữ liệu thô), nên demo chỉ dùng 2 đoạn reserved.
- Guard demand bank:
  - 2019: `guard_demand_bank_2019.npz`, trùng với dữ liệu sinh từ `train_d01_d07.csv`;
  - 2021: `prefix_bank.npz` (30 hàm, kèm `profiles`).

## 2. Hàm và quy tắc request chèn vào
- Có 30 hàm; 28 hàm xuất hiện trong các workload đánh giá. Bảng chi tiết ở `work/m0/functions.csv`.
- Cột `complexity` có sẵn:
  - **light**: 10 hàm, p50 từ 2 đến 35 ms, chiếm 28% request;
  - **medium**: 8 hàm, p50 từ 86 đến 255 ms, chiếm 27%;
  - **heavy**: 10 hàm, p50 từ 0,26 đến 1,6 s, chiếm 44%.
- Deadline (`slo`) là hằng số theo từng hàm, đúng công thức `max(0,1 s; 2 × est_p99)`.

**Quy tắc (đề xuất)**
1. Nút "Request nhẹ/vừa/nặng": chọn ngẫu nhiên một hàm trong nhóm `complexity` tương ứng, **theo tỉ trọng xuất hiện** trong workload đang chạy. Dùng RNG có seed của phiên.
2. "Nâng cao": chọn một hàm cụ thể trong danh sách 28 hàm (2019) hoặc các hàm có trong workload (2021).
3. `service_demand` lấy mẫu từ demand bank của hàm, tức phân phối thực nghiệm d01–d07 (2019) hoặc prefix bank (2021). `est_p50`, `est_p99` và `slo` lấy theo hàm.
4. "Deadline chặt": deadline = k × slo, với k ∈ {0,5; 0,75}. Request được gắn cờ "tùy chỉnh"; không áp dụng ở chế độ Verified.
5. Workload 2021 không có cột complexity, nên chia nhóm theo tam phân vị p50 của `profiles`.
6. Burst = N request cùng nhóm trộn (mặc định 20), đến liền nhau trong 1 giây thời gian mô phỏng.

## 3. Co giãn tải (đề xuất)
- Hệ số k ∈ {0,8; 1,0; 1,2}: chia khoảng cách giữa các request đến cho k (`arrival' = t0 + (arrival − t0) / k`). Service demand giữ nguyên.
- k ≠ 1, có request chèn vào, hoặc deadline chặt sẽ chuyển sang chế độ **Interactive** và hiện cảnh báo: "Cấu hình khác giao thức thực nghiệm; feature inter-arrival và mức tải khác điều kiện train (tải 0,6)".

## 4. Ma trận tương thích
Ký hiệu:
- **V** (Verified): có số tham chiếu từng dòng và đã tái lập (M0-01, M0-03).
- **S** (Supported): chạy được bằng kernel gốc hoặc port tương đương, không có số tham chiếu từng dòng.
- **—**: không hỗ trợ.

Quan sát ghi theo dạng router/guard: O = Oracle, E = Estimated, − = tắt guard.

| Thuật toán | Checkpoint | Quan sát | 2019 d08–09 | 2019 d12–14 | 2021 reserved |
|---|---|---|---|---|---|
| Fixed-DDQN | oracle λ=2 | O/− | V (paired) | V (crossed O−) | S |
| Fixed-DDQN | oracle λ=2 | E/− | V (paired) | V (temporal oracle_off, crossed E−) | V (oracle_off) |
| Fixed-DDQN + Guard | oracle λ=2 | O/O | V | V (crossed OO) | S |
| Fixed-DDQN + Guard | oracle λ=2 | E/E | V | V (temporal oracle_on, crossed EE) | V (oracle_on) |
| Fixed-DDQN + Guard | oracle λ=2 | O/E, E/O | S | V (crossed OE, EO) | S |
| Fixed-DDQN ± Guard | estimated fine-tune | E/−, E/E | V (finetune paired) | V (temporal estimated_off/on) | V (estimated_off/on) |
| Fixed-DDQN ± Guard | estimated fine-tune | O/·, mix | S | S | S |
| SED-P99 ± Guard | (không dùng mạng) | O, E | V (paired) | S | S |
| SED-P50 ± Guard | (không dùng mạng) | O, E | V (paired) | S | S |
| RiskOnly | (không dùng mạng) | O, E | V (paired) | S | S |
| LeastWork, WRR | (không dùng mạng) | O, không guard | S (chỉ có summary 10 trace) | S | S |
| Round Robin | (không dùng mạng) | không cần quan sát | S, **baseline bổ sung của demo** | S | S |
| SED-P95 | — | — | — (cần dữ liệu thô) | — | — |

Ghi chú:
- Seed 42–46 có đủ cho cả hai loại checkpoint. `latency_ddqn` (λ=0, Stage 1) không đưa vào demo.
- `residual_scale` (bias của estimator): bản baseline dùng 1,0; bản temporal lấy từ `protocol.json` (`fixed.residual_scale`). Engine nhận bias theo cấu hình preset.
- LeastWork/WRR/RR có thể chạy với observer Estimated nếu viết thêm, nhưng source không có, nên **không làm** để tránh tự suy diễn.
- Chuẩn V theo M0-01: SimCore trùng tuyệt đối kernel gốc trên cùng máy; so với số paper thì hiện kèm độ lệch.

## 5. Lược đồ sự kiện (SimCore → WebSocket)
```text
Arrival  {seq, t, req_id, func_id, complexity, source: trace|injected, deadline}
Dispatch {seq, t, req_id,
          observer_router: O|E, observer_guard: O|E|-,
          obs: {server[3]: {wait_min, backlog_mean, wait_max, busy_frac}},  # theo avail của router
          q: [3] | null,              # chỉ DDQN
          risk: [3],                  # survival((deadline - wait_j) * speed_j) theo observer guard; tính đủ 3 server cho Inspector
          proposed, chosen, override, override_reason,
          trigger: 0.005, reduction: 0.005}
Start    {seq, t, req_id, server, worker}
Complete {seq, t, req_id, server, worker, wait, service, latency, deadline, missed}
Snapshot {t, server[3]: {busy_workers, queue_len, remaining_work, speed, workers, received}, metrics: {...}}
```

- **Nguồn giá trị:** bản copy `decide` trong `engine/` trả thêm `q`, `wait` và `delay`. Có test: lựa chọn và rủi ro phải trùng `decide` gốc trên toàn workload.
- `risk` của các server không được duyệt trong vòng guard được tính thêm, chỉ để hiển thị, không ảnh hưởng quyết định.
- Request được gán vào một worker cụ thể ngay lúc dispatch (`argmin truth`). Vì vậy "hàng đợi" của server là các request đã gán nhưng `start > t`.
- `override_reason`, lấy theo logic `decide` dòng 91–102:
  - `risk_above_trigger`: rủi ro của server đề xuất lớn hơn θ và tìm được server có rủi ro thấp hơn ít nhất δ;
  - `riskonly_policy`: thuật toán RiskOnly;
  - `insufficient_reduction`: guard có kích hoạt nhưng giữ server đề xuất.

## 6. Lược đồ DB (bản đầu, MySQL 8)
| Bảng | Cột chính |
|---|---|
| `artifact_files` | id, release, path, sha256_expected, sha256_actual, ok, checked_at |
| `workloads` | id, dataset(2019/2021), day, window_key, n_requests, duration_s, offered_load, path, sha256 |
| `functions` | id, dataset, func_id, complexity, est_p50, est_p99, slo, share |
| `checkpoints` | id, family(oracle_l2/estimated_ft), seed, path, sha256, scales_json |
| `compat_rules` | policy, family, observer_router, observer_guard, dataset_group, level(V/S), ref_source |
| `experiments` | id, mode(benchmark/verified/interactive), kind(session/fast/visual), status, created_at, finished_at, error |
| `experiment_arms` | id, experiment_id, label, policy, family, seed, observer_router, observer_guard, guard, workload_id, slice_start, slice_end, load_scale, bias |
| `experiment_injections` | experiment_id, t_sim, func_id, service_demand, deadline, kind |
| `arm_results` | arm_id, n, violations, violation_rate, met_budget, mean_ms, p95_ms, p99_ms, overrides, override_rate, wait_bias_ms, wait_mae_ms, runtime_s, ref_delta_json |
| `arm_logs` | arm_id, parquet_path, n_events |
| `benchmark_results` | id, source_file, source_row, family_group(guard2019/temporal/crossed/finetune/transfer2021/feasibility), dataset, day, workload_key, seed, method, checkpoint_family, observer_router, observer_guard, guard, metrics_json |
| `job_logs` | experiment_id, ts, level, message |

## 7. Việc còn lại sang M1
- Khung repo, FastAPI, MySQL, Docker (M1).
- Port SimCore và test tương đương (M2).

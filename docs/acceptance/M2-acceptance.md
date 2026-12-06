# Nghiệm thu M2: SimCore, Verified Simulation, Benchmark Explorer

*06/12/2026 · Trạng thái: **xong, chờ duyệt** (có 2 đề xuất ở cuối)*

## Đã làm
| Hạng mục | Kết quả | Vị trí |
|---|---|---|
| Kernel SimCore | Port `decide`/`replay` (DDQN, SED, RiskOnly, Guard, estimator), `crossed_kernel` (tách quan sát router/guard) và `_eval_heuristic` (LeastWork, WRR) thành hàm `dispatch` xử lý **từng request**. Thêm Round Robin. Ghi thêm Q-value, wait, delay, rủi ro của cả 3 server cho Decision Inspector (chỉ để hiển thị, không ảnh hưởng quyết định) | `backend/app/engine/kernels.py` |
| 10 thuật toán | Fixed-DDQN, Fixed-DDQN+Guard, SED-P50±Guard, SED-P99±Guard, RiskOnly, LeastWork, WRR, RoundRobin (bổ sung của demo). Quan sát router và guard chọn riêng (O/E) | `backend/app/engine/policies.py` |
| SimCore có trạng thái | Dispatch từng request, hàng đợi sự kiện START/COMPLETE, `advance_to(t)`, `snapshot()`, đổi thuật toán hoặc quan sát giữa phiên. Dùng cho M3 | `backend/app/engine/simcore.py` |
| Chỉ số | Cùng công thức với `replay_io.results` của source | `backend/app/engine/metrics.py` |
| Đối chiếu | (1) Chạy kernel gốc trên cùng đầu vào, so từng request. (2) Tra đúng dòng tham chiếu trong `results/` của source (chỉ với cấu hình mức V) và tính độ lệch | `backend/app/engine/reference.py` |
| Verified Simulation | `POST /api/verified/runs` chỉ nhận cấu hình nằm trong ma trận tương thích, chạy nền. Kết quả lưu vào `experiments`, `experiment_arms`, `arm_results`, `job_logs`. Kết quả từng request lưu ở `runs/` (npz) và tải được dạng CSV | `backend/app/engine/verified.py`, `backend/app/api/experiments.py` |
| Benchmark ETL | Nạp 4.699 dòng từ 8 file CSV gốc vào `benchmark_results`, giữ nguyên số và lưu file:dòng gốc. Chạy cùng lệnh đồng bộ registry | `backend/app/registry/benchmarks.py` |
| Benchmark API | `/api/benchmark/sources`, `/rows`, `/summary`, `/export.csv` | `backend/app/api/benchmark.py` |
| Giao diện | Trang Thực nghiệm có 3 tab. **Benchmark Explorer**: 7 nhóm dữ liệu, lọc theo ngày và seed, biểu đồ tỉ lệ vi phạm có vạch ngưỡng 0,5%, bảng tổng hợp, bảng dữ liệu gốc, xuất CSV, cảnh báo riêng cho 2021/heuristics/feasibility. **Verified Simulation**: chọn cấu hình theo ma trận, chạy, xem chỉ số, kết quả đối chiếu kernel gốc và bảng lệch so với paper, lịch sử lượt chạy. Link trực tiếp: `/benchmark?tab=verified&run=<id>` | `frontend/src/pages/benchmark/` |

### Các nhóm trong Benchmark Explorer
| Nhóm | File gốc | Dòng |
|---|---|---|
| Runtime Guard 2019 | `results/baseline/guard_evaluation/paired.csv` | 2006 |
| Estimated fine-tuning | `results/finetuning_comparison/reference/results/paired.csv` | 1180 |
| Temporal d12–14 | `results/temporal/temporal_evaluation/replays.csv` | 600 |
| Crossed OO/OE/EO/EE | `results/temporal/crossed_observations/replays.csv` | 450 |
| Transfer Azure 2021 | `results/temporal/reserved_window_transfer/replays.csv` | 40 |
| Heuristics | `results/baseline/heuristics_validation_summary.csv` (bảng tổng hợp 10 trace) | 18 |
| Feasibility | `results/baseline/sensitivity/feasibility_paired.csv` và `results/baseline/crossed_observations/feasibility_2021_by_day.csv` | 400 + 5 |

## Kết quả cổng chặn
| Kiểm tra | Kết quả |
|---|---|
| SimCore so với `replay` gốc: 9 tổ hợp thuật toán/quan sát × 3 nhóm workload, **toàn bộ workload** (khoảng 120 nghìn request) | **Trùng tuyệt đối** cả 9 cột kết quả của từng request |
| SimCore so với `crossed_kernel`: 2 loại checkpoint × OO/OE/EO/EE, toàn bộ workload | **Trùng tuyệt đối** |
| SimCore so với `_eval_heuristic` (WRR, LeastWork), toàn bộ workload | **Trùng tuyệt đối** (latency, wait, server được chọn) |
| **Cả 28 ô mức V** của ma trận tương thích | **28/28 trùng tuyệt đối** với kernel gốc |
| SimCore chạy từng bước so với chạy batch (7 cấu hình, có ép tăng dung lượng bộ nhớ giữa chừng) | Trùng từng request; sau khi xả hết sự kiện thì hàng đợi và worker về 0 |
| Chặn rò rỉ Oracle: chế độ E/E, tăng gấp 3 demand thật của request đang chạy | Quyết định, Q-value, rủi ro của request kế tiếp **không đổi**. Đối chứng: chế độ O/O thì có đổi (test có ý nghĩa) |
| Bảng tổng hợp Explorer so với các số tổng hợp đã đối chiếu ở M0 | Khớp: Guard 2019 Oracle 0,4750% (194/295 đạt ngưỡng), +Guard 0,3745% (281/295); Temporal 0,878% (20) và 0,711% (39); Crossed OO/OE/EO/EE đạt ngưỡng 29/19/20/9 |
| 35 dòng ngẫu nhiên trong CSDL so với CSV gốc | Trùng từng giá trị |

### Verified so với số paper
Chạy thử 9 cấu hình đủ cả 5 file tham chiếu (Guard, fine-tune, temporal, crossed, transfer 2021). Kết quả: cả 9 trùng kernel gốc, và cả 7 cấu hình mức V trùng số paper. Chênh lệch còn lại cỡ 1e-13 là do CSV gốc làm tròn khi ghi, nên demo coi sai số tương đối ≤ 1e-9 là trùng. Với các workload đã ghi ở M0-01 là lệch do môi trường số học, giao diện hiện bảng độ lệch kèm ghi chú.

## Kiểm thử
| Bộ | Kết quả |
|---|---|
| Backend pytest | **95/95 đạt** (mặc định chạy đoạn 30.000 request; đặt `LAB_FULL_EQUIVALENCE=1` để chạy toàn bộ workload: 38/38 đạt, log ở `work/m2/full-equivalence.log`) |
| Frontend vitest | **4/4 đạt** |
| Frontend build | Đạt (JS 889 KB, gzip 294 KB; ECharts chỉ nạp các phần dùng tới) |
| Docker + MySQL | Đồng bộ trong container: 197/197 artifact OK, 91 workload, 10 checkpoint, 75 quy tắc, 4.699 dòng benchmark. Lượt Verified #1 (Fixed-DDQN+Guard, estimated_ft seed 42, E/E, 2019-d12-r00): 120.685 request, trùng kernel gốc, trùng paper |
| Giao diện | Đã chụp màn hình bằng Edge headless và kiểm bố cục cả hai tab |

## Hạn chế
- Test frontend mới ở mức component (vitest). Playwright E2E làm ở M3.
- Lần chạy Verified đầu tiên sau khi khởi động container chậm hơn (khoảng 7 giây với 120 nghìn request) vì numba phải biên dịch. Các lần sau khoảng 1 giây.
- Chế độ Verified chỉ chạy nguyên workload, hệ số tải 1,0. Tăng giảm tải và chèn request thuộc Interactive Simulation (M3).

## ĐỀ XUẤT (chờ duyệt)
1. **SED-P95 trong Benchmark Explorer.** Theo quyết định đã chốt, SED-P95 không có trong danh sách thuật toán chạy được, vì cần phân vị p75 từ dữ liệu thô. Hiện Explorer vẫn **hiển thị** các dòng SED-P95 có sẵn trong `paired.csv` của paper. Lý do: đây là số liệu gốc, lược bỏ thì có thể bị xem là che bớt kết quả. Nếu bạn muốn ẩn thì chỉ cần sửa 1 dòng.
2. **Vị trí Verified Simulation.** Đặt thành tab thứ hai của trang Thực nghiệm, vì đây là chạy batch có đối chiếu số, gần với khai thác kết quả hơn là với trang Mô phỏng tương tác. Trang Mô phỏng (M3) dành cho chế độ Interactive.

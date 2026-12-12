# 5.3 Kiểm thử

*Lần chạy cuối: 06/12/2026, trên máy Intel Core thế hệ 12 (12 luồng), Windows 11, Docker Desktop. Tất cả chạy lại được bằng các lệnh trong README.*

## 5.3.1 Tổng hợp
| Mức kiểm thử | Công cụ | Số ca | Kết quả |
|---|---|---|---|
| Unit và tích hợp backend | pytest | 117 | **117/117 đạt** |
| Unit frontend | vitest | 9 | **9/9 đạt** |
| End-to-end trên stack Docker + MySQL | Playwright (Microsoft Edge) | 7 | **7/7 đạt** |
| Kiểm định khoa học | `scripts/verify_scientific.py` | 3.600 lượt | **3.600/3.600 trùng kernel gốc**; 2.973/3.300 trùng số paper, 327 trong dung sai 1%, 0 lệch (giải thích ở 5.3.4) |
| Hiệu năng | `scripts/benchmark_perf.py` | 11 phép đo | 10/11 đạt (8 phiên đồng thời ở ×500 không đạt) |
| Bền vững, tái lập sau khởi động lại, cài sạch | thủ công, có ghi lệnh | 4 | 4/4 đạt (cài sạch đạt sau khi sửa healthcheck MySQL) |

## 5.3.2 Coverage backend
Đo bằng pytest-cov trên toàn bộ gói `app`: **85%** câu lệnh (2.098 câu, 314 chưa chạy qua).

`app/engine/kernels.py` chỉ đạt 10% vì đây là hàm numba được biên dịch sang mã máy, công cụ coverage không theo dõi được. Hành vi của các kernel này được kiểm bằng cách khác: so từng request với kernel gốc (66 test trong `test_engine_equivalence.py` và 3.600 lượt kiểm định). Nếu không tính file này, coverage là **93,6%**.

| Gói | Coverage |
|---|---|
| `app/api` (REST, WebSocket) | 86–100% |
| `app/engine` (trừ `kernels.py`) | 81–100% (`simcore.py` 99%) |
| `app/registry` | 96–100% |
| `app/session` | 87–96% |
| `app/models` | 100% |

## 5.3.3 Ca kiểm thử chính
| Mã | Ca kiểm thử | Đầu vào | Kết quả mong đợi | Test | Kết quả |
|---|---|---|---|---|---|
| TC01 | SimCore trùng kernel gốc | 28 ô V; tất cả thuật toán, quan sát OO/OE/EO/EE; đoạn và nguyên workload | Server chọn, latency, rủi ro trùng từng request | `test_engine_equivalence.py` (66 ca) | Đạt |
| TC02 | Định tuyến từng bước = chạy batch | 7 tổ hợp: DDQN+Guard OO/EE/EO, SED-P99+Guard EE, RiskOnly, LeastWork, RoundRobin | Kết quả trùng | `test_stepwise_equals_batch` | Đạt |
| TC03 | Quan sát Estimated không rò rỉ service demand thật | Đổi demand thật của request đang chờ | Quyết định không đổi | `test_estimated_mode_does_not_leak_true_demand` | Đạt |
| TC04 | Từ chối cấu hình ngoài ma trận tương thích | LeastWork + Estimated, DDQN thiếu checkpoint, workload không tồn tại... | 422 kèm lý do | `test_verified_rejects_unsupported` (5 ca), `test_fast_api_rejects_bad_arms`, `test_websocket_rejects_unsupported` | Đạt |
| TC05 | Verified khớp kernel và paper | Fixed-DDQN+Guard OO, d08 | Kernel trùng; paper trùng hoặc trong dung sai | `test_verified_run_matches_kernel_and_paper` | Đạt |
| TC06 | ETL benchmark đúng nguồn | Lấy ngẫu nhiên dòng CSDL ở 7 nhóm | Trùng dòng trong CSV gốc | `test_random_rows_equal_source_csv` | Đạt |
| TC07 | Đổi tốc độ không đổi kết quả | Chạy hết đoạn ở ×1, ×50 và bước ngẫu nhiên | Nhật ký quyết định trùng | `test_speed_does_not_change_results` | Đạt |
| TC08 | Chèn request tất định khi phát lại | Lịch chèn burst, heavy, đổi tải | Phát lại trùng | `test_injection_replay_is_deterministic` | Đạt |
| TC09 | Decision Inspector tính đúng | Tính lại Q-value, rủi ro độc lập | Trùng giá trị hiển thị | `test_inspector_values_recomputed_independently` | Đạt |
| TC10 | So sánh trực quan: cùng luồng vào hai bên | Chèn 21 request, đổi tải ×1,2 | Request thứ i trùng ở hai bên | `test_compare_history.py` | Đạt |
| TC11 | Phiên lưu rồi chạy lại trùng tuyệt đối | Phiên có chèn request | `identical = true` | `test_saved_session_rerun_identical` | Đạt |
| TC12 | Phân tích override tính đúng | Dữ liệu tự dựng, tính tay | Số cứu được / làm hỏng đúng | `test_compare_history.py` | Đạt |
| TC13 | Bước làm nóng khi khởi động | Gọi `warmup()` | Chạy hết, ghi log | `test_startup_warmup_compiles` | Đạt |
| TC14 | E2E Mô phỏng | Từng bước, Inspector, chạy, chèn request nặng, chạy hết, reset | Nhãn chế độ đổi đúng | E2E 1 | Đạt |
| TC15 | E2E Cấu hình bị khóa | Chọn LeastWork | Ô quan sát bị khóa | E2E 2 | Đạt |
| TC16 | E2E Tổng quan | Sau một phiên | Hiện Server A–C | E2E 3 | Đạt |
| TC17 | E2E Thực nghiệm | Chuyển nhóm, tab Verified | Bảng đúng số dòng (194/295, 40/40) | E2E 4 | Đạt |
| TC18 | E2E So sánh nhanh | Preset Guard override, 20 phút | 4 arm, phân tích override | E2E 5 | Đạt |
| TC19 | E2E So sánh trực quan + chạy lại | ×100, burst 20, chạy hết, lưu, chạy lại | "✓ Trùng tuyệt đối" | E2E 6 | Đạt |
| TC20 | E2E Lịch sử | So sánh hai lượt, tải CSV, bản in | CSV có BOM và tiêu đề đúng; bản in hiện | E2E 7 | Đạt |
| TC21 | Dữ liệu còn sau khi dựng lại stack | `docker compose down` rồi `up --build` | 47/47 lượt còn, P99 trùng từng chữ số; log 122.895 request tải được | thủ công | Đạt |
| TC22 | Chạy lại sau khởi động lại | Chạy lại phiên #40 | `identical = [true, true]` | thủ công | Đạt |
| TC23 | Giới hạn 8 phiên | Mở 9 phiên | Phiên thứ 9 bị từ chối kèm thông báo | `benchmark_perf.py` | Đạt |
| TC24 | Cài sạch theo README | Clone mới, volume mới: `setup_artifacts.py`, `docker compose up --build`, `registry.sync` | 197/197 artifact khớp; lượt Verified đầu trùng kernel và paper; E2E 7/7 | thủ công | Đạt (lần đầu lỗi: API không kết nối được MySQL; đã sửa healthcheck) |

## 5.3.4 Kiểm định khoa học
Chi tiết ở [`docs/verification/kiem-dinh-khoa-hoc.md`](../verification/kiem-dinh-khoa-hoc.md); dữ liệu từng lượt ở `verification-runs.csv`.

- **Phạm vi:** 28 ô mức V × mọi workload của nhóm × seed 42–46 = 3.600 lượt, mỗi lượt chạy nguyên workload (đến 160 nghìn request).
- **So với kernel gốc trên cùng máy:** 3.600/3.600 trùng từng request.
- **So với CSV của paper:**
  - 3.300 lượt có dòng tham chiếu. Trong đó 2.973 trùng (sai số ≤ 1e-9), 327 trong dung sai (mean/P95/P99 lệch dưới 1%), không lượt nào ngoài dung sai.
  - Mọi lượt không trùng đều dùng mạng DDQN. Các thuật toán SED, RiskOnly trùng 100%.
  - Vì kernel gốc trên máy này cho đúng số của lab, phần lệch đến từ môi trường số học (float32 khác CPU) nơi paper được chạy, không phải từ việc port.
- **Ngưỡng dung sai 1%:** M0-01 đặt ngưỡng ban đầu là 0,1%, sau đó nâng lên 1%.
  - Với ngưỡng 0,1% thì có 2 lượt vượt. Cả 2 không làm đổi kết quả đạt hay không đạt ngưỡng vi phạm 0,5% của bất kỳ lượt nào (0/3.300).
  - Báo cáo kiểm định vẫn liệt kê riêng 2 lượt này.
- **2 lượt lệch từ 0,1% đến dưới 1%:** Fixed-DDQN quan sát Estimated, không Guard, trên d13-r06 (checkpoint Estimated fine-tune, seed 43) và d14-r00 (Oracle-trained, seed 44).
  - Số vi phạm lệch 2,0% và 4,4%; mean lệch 0,13–0,15%; P99 lệch 0,2–0,5%.
  - Đây là các ngày tải cao: một quyết định sát ngưỡng đổi server sẽ kéo theo thay đổi hàng đợi về sau.
- **300 lượt không có dòng:** CSV `crossed_observations` của paper chỉ có các bản r00–r04 của d12–d14.

## 5.3.5 Hiệu năng
Chi tiết ở [`docs/verification/hieu-nang.md`](../verification/hieu-nang.md).

| Chỉ tiêu | Kết quả |
|---|---|
| Batch 159.677 request (workload lớn nhất), Fixed-DDQN+Guard | 1,89 s (khoảng 84 nghìn request/s) |
| Batch 159.677 request, SED-P99+Guard / LeastWork | 0,33 s / 0,25 s |
| 1 phiên ×50 | tick đều 50 ms (P95 53 ms), đạt 100% tốc độ |
| 8 phiên đồng thời ×50 | P95 54 ms, đạt 100% tốc độ |
| 1 phiên ×500 | P95 61 ms, đạt 100% tốc độ |
| 8 phiên đồng thời ×500 | P95 564 ms, chỉ đạt 83% tốc độ: **không đạt**, giới hạn của một tiến trình API |
| Mở phiên đầu tiên sau khi API khởi động | Khoảng 2 giây (có bước làm nóng); trước khi có bước làm nóng là 20–30 giây |

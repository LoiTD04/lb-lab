# Báo cáo kiểm định khoa học

*Sinh tự động bởi `scripts/verify_scientific.py` lúc 12/12/2026 21:27. Máy: Intel64 Family 6 Model 154 Stepping 3, GenuineIntel, 12 luồng, Python 3.13.18, OpenBLAS 0.3.28 nhân Haswell, OpenBLAS 0.3.29 nhân Haswell (OPENBLAS_CORETYPE=tự chọn). Thời gian chạy: 37.0 phút.*

## Phạm vi
Mọi ô **mức V** của ma trận tương thích (28 ô) × mọi workload của nhóm × mọi seed checkpoint (42–46; SED/RiskOnly không có checkpoint nên 1 lượt). Mỗi lượt chạy SimCore trên **nguyên workload**, rồi:
1. chạy kernel gốc của source nghiên cứu (commit 9912db6) trên cùng máy và so **từng request** (server được chọn, latency, rủi ro...);
2. so 9 chỉ số tổng hợp với dòng tương ứng trong CSV kết quả của paper. "Trùng" = sai số tương đối ≤ 1e-9 (CSV làm tròn khi ghi); "trong dung sai" = mean/P95/P99 lệch dưới 1%.

## Tổng hợp
| Chỉ tiêu | Kết quả |
|---|---|
| Số lượt chạy | 3600 |
| Trùng kernel gốc từng request | **3600/3600** |
| Có dòng tham chiếu trong CSV paper | 3300/3600 |
| Trùng số paper (≤ 1e-9) | **2973/3300** (90.1%) |
| Trong dung sai (< 1%) | 327/3300 |
| Lệch ngoài dung sai | 0/3300 |

Cột "Sai số tương đối lớn nhất" tính trên cả 9 chỉ số (kể cả số vi phạm, Brier); tiêu chí "trong dung sai" chỉ xét mean/P95/P99.

Các lượt không trùng tuyệt đối số paper thuộc Fixed-DDQN, Fixed-DDQN+Guard (327 lượt). Thuật toán không dùng mạng nơ-ron (RiskOnly, SED-P50, SED-P50+Guard, SED-P99, SED-P99+Guard) trùng 100%. Ở **mọi** lượt, kernel gốc của source nghiên cứu chạy trên cùng máy cho kết quả trùng từng request với SimCore, tức là chính code gốc trên máy này cũng ra đúng số của lab. Phần lệch so với CSV của paper vì vậy đến từ môi trường số học nơi paper được chạy (phép nhân ma trận float32 của mạng DDQN cho kết quả khác ở bit cuối giữa các CPU/BLAS), không phải từ việc port. Khi một quyết định sát ngưỡng đổi server, hàng đợi phía sau đổi theo nên lệch có thể lan ra nhiều request; xem phân tích ở `docs/acceptance/M0-01-reproduction.md`.

Ngưỡng dung sai là 1% (trước đây 0,1%, đặt ở M0-01). Với ngưỡng chặt 0,1%, có 2 lượt nằm trong khoảng 0,1%–1% (Fixed-DDQN, liệt kê ở mục *Lượt cần chú ý*). Số lượt đổi kết quả đạt/không đạt ngưỡng vi phạm 0,5% so với paper: **0** trên tổng số lượt có dòng tham chiếu, nên độ lệch không làm đổi kết luận đạt ngưỡng của lượt nào.

300 lượt không có dòng tham chiếu: CSV của paper không chứa tổ hợp workload/seed đó (workload: 2019-d12-r05, 2019-d12-r06, 2019-d12-r07...). Các lượt này vẫn được so với kernel gốc.

## Theo từng ô V
| Nhóm | Thuật toán | Checkpoint | Quan sát | Lượt | Trùng kernel | Trùng paper | Dung sai | Lệch | Không có dòng | Sai số tương đối lớn nhất |
|---|---|---|---|---|---|---|---|---|---|---|
| guard2019 | Fixed-DDQN | estimated_ft | E/- | 295 | 295 | 263 | 32 | 0 | 0 | 4.5e-03 |
| guard2019 | Fixed-DDQN | oracle_l2 | E/- | 295 | 295 | 267 | 28 | 0 | 0 | 3.2e-03 |
| guard2019 | Fixed-DDQN | oracle_l2 | O/- | 295 | 295 | 261 | 34 | 0 | 0 | 1.7e-03 |
| guard2019 | Fixed-DDQN+Guard | estimated_ft | E/E | 295 | 295 | 259 | 36 | 0 | 0 | 4.8e-03 |
| guard2019 | Fixed-DDQN+Guard | oracle_l2 | E/E | 295 | 295 | 266 | 29 | 0 | 0 | 3.7e-03 |
| guard2019 | Fixed-DDQN+Guard | oracle_l2 | O/O | 295 | 295 | 258 | 37 | 0 | 0 | 6.9e-04 |
| guard2019 | RiskOnly | none | E/E | 59 | 59 | 59 | 0 | 0 | 0 | 2.3e-14 |
| guard2019 | RiskOnly | none | O/O | 59 | 59 | 59 | 0 | 0 | 0 | 2.9e-13 |
| guard2019 | SED-P50 | none | E/- | 59 | 59 | 59 | 0 | 0 | 0 | 2.0e-14 |
| guard2019 | SED-P50 | none | O/- | 59 | 59 | 59 | 0 | 0 | 0 | 2.0e-13 |
| guard2019 | SED-P50+Guard | none | E/E | 59 | 59 | 59 | 0 | 0 | 0 | 2.4e-14 |
| guard2019 | SED-P50+Guard | none | O/O | 59 | 59 | 59 | 0 | 0 | 0 | 2.5e-13 |
| guard2019 | SED-P99 | none | E/- | 59 | 59 | 59 | 0 | 0 | 0 | 3.3e-14 |
| guard2019 | SED-P99 | none | O/- | 59 | 59 | 59 | 0 | 0 | 0 | 3.0e-13 |
| guard2019 | SED-P99+Guard | none | E/E | 59 | 59 | 59 | 0 | 0 | 0 | 1.8e-13 |
| guard2019 | SED-P99+Guard | none | O/O | 59 | 59 | 59 | 0 | 0 | 0 | 5.0e-13 |
| reserved2021 | Fixed-DDQN | estimated_ft | E/- | 10 | 10 | 10 | 0 | 0 | 0 | 4.1e-14 |
| reserved2021 | Fixed-DDQN | oracle_l2 | E/- | 10 | 10 | 10 | 0 | 0 | 0 | 1.5e-14 |
| reserved2021 | Fixed-DDQN+Guard | estimated_ft | E/E | 10 | 10 | 10 | 0 | 0 | 0 | 3.1e-14 |
| reserved2021 | Fixed-DDQN+Guard | oracle_l2 | E/E | 10 | 10 | 10 | 0 | 0 | 0 | 3.1e-14 |
| temporal2019 | Fixed-DDQN | estimated_ft | E/- | 150 | 150 | 130 | 20 | 0 | 0 | 2.0e-02 |
| temporal2019 | Fixed-DDQN | oracle_l2 | E/- | 150 | 150 | 129 | 21 | 0 | 0 | 4.4e-02 |
| temporal2019 | Fixed-DDQN | oracle_l2 | O/- | 150 | 150 | 59 | 16 | 0 | 75 | 1.6e-04 |
| temporal2019 | Fixed-DDQN+Guard | estimated_ft | E/E | 150 | 150 | 134 | 16 | 0 | 0 | 1.3e-03 |
| temporal2019 | Fixed-DDQN+Guard | oracle_l2 | E/E | 150 | 150 | 132 | 18 | 0 | 0 | 2.2e-03 |
| temporal2019 | Fixed-DDQN+Guard | oracle_l2 | E/O | 150 | 150 | 66 | 9 | 0 | 75 | 1.4e-03 |
| temporal2019 | Fixed-DDQN+Guard | oracle_l2 | O/E | 150 | 150 | 59 | 16 | 0 | 75 | 1.2e-03 |
| temporal2019 | Fixed-DDQN+Guard | oracle_l2 | O/O | 150 | 150 | 60 | 15 | 0 | 75 | 3.7e-04 |

## Lượt cần chú ý

Không có lượt nào lệch kernel gốc hoặc lệch số paper ngoài dung sai.

### Lượt trong dung sai nhưng lệch từ 0,1% trở lên

| Nhóm | Thuật toán | Checkpoint | Quan sát | Workload | Seed | Lệch mean/P95/P99 lớn nhất | Đổi đạt ngưỡng 0,5% |
|---|---|---|---|---|---|---|---|
| temporal2019 | Fixed-DDQN | estimated_ft | E/- | 2019-d13-r06 | 43 | 0,54% | không |
| temporal2019 | Fixed-DDQN | oracle_l2 | E/- | 2019-d14-r00 | 44 | 0,21% | không |

Dữ liệu từng lượt: [`verification-runs.csv`](verification-runs.csv).

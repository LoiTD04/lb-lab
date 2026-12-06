# Đo hiệu năng

*Sinh bởi `scripts/benchmark_perf.py` lúc 06/12/2026 21:12. Máy: Intel64 Family 6 Model 154 Stepping 3, GenuineIntel, 12 luồng, Windows 11.*

## 1. Chạy batch (Verified, So sánh nhanh)
Chỉ tính thời gian SimCore định tuyến nguyên workload (không gồm nạp dữ liệu, kernel gốc đối chiếu và ghi CSDL), 1 luồng như container api; trung vị 3 lần sau một lượt khởi động (numba biên dịch).

| Thuật toán | Workload | Request | Thời gian (s) | Request/s |
|---|---|---|---|---|
| Fixed-DDQN+Guard (OO) | 2019-d14-r03 | 159.677 | 1,89 | 84.281 |
| Fixed-DDQN (O) | 2019-d14-r03 | 159.677 | 1,94 | 82.449 |
| SED-P99+Guard (OO) | 2019-d14-r03 | 159.677 | 0,33 | 487.670 |
| LeastWork | 2019-d14-r03 | 159.677 | 0,25 | 635.281 |

## 2. Phiên tương tác đồng thời (WebSocket qua stack Docker)
Mỗi phiên: Fixed-DDQN+Guard OO, checkpoint oracle seed 42, workload 2019-d08-10675309. Server gửi một tick mỗi 50 ms; mỗi lượt đo 10 giây. "Tốc độ đạt" = thời gian mô phỏng trôi qua / (thời gian thật × tốc độ yêu cầu), lấy phiên chậm nhất. Đạt khi tốc độ ≥ 95% và P95 khoảng cách tick ≤ 100 ms.

| Số phiên | Tốc độ | Khoảng cách tick TB (ms) | P95 (ms) | Lớn nhất (ms) | Tốc độ đạt | Kết luận |
|---|---|---|---|---|---|---|
| 1 | ×1 | 51,0 | 51,7 | 52 | 100% | đạt |
| 1 | ×50 | 52,8 | 53,0 | 226 | 100% | đạt |
| 1 | ×500 | 58,5 | 61,0 | 64 | 100% | đạt |
| 2 | ×50 | 52,7 | 53,4 | 216 | 100% | đạt |
| 4 | ×50 | 51,9 | 53,5 | 57 | 100% | đạt |
| 8 | ×50 | 53,6 | 54,1 | 263 | 100% | đạt |
| 8 | ×500 | 214,8 | 563,5 | 638 | 83% | **không đạt** |

## 3. Giới hạn số phiên
Server giới hạn 8 phiên mở cùng lúc (`SessionManager.MAX_SESSIONS`). Mở 9 phiên cùng lúc: 8 phiên mở được, phiên thứ 9 nhận "error: Đã đủ 8 phiên đang mở, hãy đóng bớt tab mô phỏng" → đạt.

# Nghiệm thu M3: Interactive Simulation và Dashboard

*06/12/2026 · Trạng thái: **xong, chờ duyệt** (có 2 đề xuất ở cuối)*

## Đã làm
| Hạng mục | Kết quả | Vị trí |
|---|---|---|
| Phiên tương tác | SimCore + con trỏ trace + đồng hồ mô phỏng. Hỗ trợ chạy, tạm dừng, từng bước, reset, chạy đến hết; tốc độ ×0,1 đến ×500; chọn đoạn trace (phút bắt đầu, độ dài) | `backend/app/session/session.py` |
| Chèn request | Nhẹ / vừa / nặng chọn hàm theo tỉ trọng xuất hiện trong đoạn trace; Burst 20 request trong 1 giây mô phỏng; Nâng cao: chọn hàm cụ thể, deadline chặt 0,5 hoặc 0,75 × slo. Service demand lấy mẫu từ demand bank bằng RNG có seed của phiên | như trên |
| Co giãn tải | ×0,8 / ×1,0 / ×1,2, đổi được giữa phiên; giữ vị trí hiện tại trên trace, chỉ đổi nhịp các request về sau | như trên |
| Nhãn chế độ | Verified Simulation khi đoạn trace bắt đầu từ phút 0, chưa đổi tải, chưa chèn request. Ngược lại là Interactive Simulation, kèm cảnh báo nêu lý do. Reset thì về lại Verified | như trên, `SimulationPage.tsx` |
| WebSocket | Giao thức v1 tại `/api/ws/session`: `configure`, `play`, `pause`, `step`, `reset`, `run_to_end`, `speed`, `load_scale`, `inject`, `inspect`. Tối đa 8 phiên cùng lúc; phiên tự đóng sau 30 phút không có lệnh | `backend/app/api/sessions.py`, `backend/app/session/manager.py` |
| Feature quan sát | Bản ghi dispatch có thêm 4 feature thô của router cho từng server (chờ ngắn nhất, backlog TB, chờ dài nhất, tỉ lệ worker bận). Chỉ để hiển thị; 9 cột kết quả vẫn trùng kernel gốc | `backend/app/engine/kernels.py` |
| Trang Mô phỏng | Bảng cấu hình theo ma trận tương thích (lựa chọn không hỗ trợ bị khóa, có tooltip); thanh điều khiển; sơ đồ SVG có animation (nguồn → Load Balancer → 3 server, worker bận và hàng đợi lấy từ trạng thái thật, đường đi được tô sáng, hiện "Guard override: B → C" khi guard đổi server, dấu đúng hạn / trễ hạn khi request mẫu hoàn tất); 5 thẻ chỉ số; biểu đồ hàng đợi từng server và tỉ lệ trễ hạn tích lũy so với ngưỡng 0,5%; nhật ký quyết định | `frontend/src/pages/simulation/` |
| Decision Inspector | Bấm một dòng nhật ký để xem: thông tin request; bảng 3 server gồm feature quan sát, Q-value (DDQN), thời gian chờ theo guard, rủi ro trễ hạn; server đề xuất và server được chọn; câu giải thích theo đúng nhánh logic của `decide` (dòng 91–102); kết quả khi hoàn tất (chờ + xử lý = latency so với deadline). Thuật toán không có Q-value thì ghi "không áp dụng" | `DecisionInspector.tsx` |
| Trang Tổng quan | Trạng thái phiên đang chạy hoặc phiên gần nhất: 3 server (worker, hàng đợi, việc còn lại, speed, số request đã nhận), 5 chỉ số; tóm tắt tài nguyên; các lượt Verified gần đây | `frontend/src/pages/dashboard/DashboardPage.tsx` |
| Bảng màu server | A #2563eb, B #0d9488, C #ea580c. Đạt validator của skill dataviz (độ sáng, độ bão hòa, mù màu, tương phản); biểu đồ có thêm nhãn A/B/C trực tiếp trên đường | `frontend/src/index.css` |

## Kết quả theo success criteria
| Tiêu chí | Kết quả |
|---|---|
| Chạy phiên d08 DDQN+Guard seed 42 đến hết đoạn; chỉ số cuối khớp chạy batch cùng đoạn | **Đạt.** Tỉ lệ vi phạm trùng tuyệt đối, P99 trùng, server được chọn trùng từng request. Kiểm thêm với quan sát E/E và với SED-P99+Guard |
| Inspector hiện đúng Q-value và rủi ro | **Đạt.** Test tính lại Q-value độc lập bằng numpy từ feature quan sát rồi so (sai số ≤ 1e-5, cùng server đề xuất). Rủi ro trùng tuyệt đối với survival của demand bank |
| Tốc độ không đổi kết quả | **Đạt.** Chạy cùng đoạn ở ×1 và ×50 cho nhật ký quyết định trùng nhau |
| Pause / step / reset | **Đạt.** "Từng bước" định tuyến đúng 1 request; reset rồi chạy lại cho kết quả trùng |
| Phát lại theo lịch chèn | **Đạt.** Cùng seed và cùng lịch chèn thì ra cùng kết quả; seed khác thì mẫu demand khác. Deadline chặt áp dụng đúng hệ số |

## Kiểm thử
| Bộ | Kết quả |
|---|---|
| Backend pytest | **105/105 đạt** (thêm 10 test cho phiên và WebSocket) |
| Frontend vitest | **6/6 đạt** (thêm test cho câu giải thích của Inspector và chuẩn hóa cấu hình) |
| E2E Playwright (Edge có sẵn trên máy, chạy trên stack Docker) | **4/4 đạt**: (1) từng bước → mở Inspector → chạy ×100 → tạm dừng → chèn request nặng (chuyển sang Interactive) → Inspector của request chèn vào → chạy đến hết → reset về Verified; (2) LeastWork khóa ô quan sát, áp dụng được, Guard OFF; (3) Tổng quan hiện 3 server của phiên gần nhất; (4) Benchmark Explorer và Verified Simulation |
| Lỗi phát hiện nhờ E2E | Trường `wait` (mảng 3 server) trong dữ liệu Inspector bị ghi đè bằng thời gian chờ của request, làm trang lỗi. Đã sửa (đổi tên thành `queue_wait`) và thêm kiểm tra vào test backend |
| Hiệu năng | Dispatch khoảng 20 nghìn request mỗi giây, đủ cho tốc độ ×500 (workload 2019 có khoảng 11 request mỗi giây mô phỏng) |

Ảnh chụp màn hình do E2E sinh ra nằm ở `work/e2e/screenshots/` (không đưa vào git).

## Hạn chế
- **Phiên tương tác chưa được lưu vào CSDL.** Lịch sử, xem lại và so sánh các lần chạy thuộc M4 (trang Lịch sử).
- **Đổi cấu hình là mở phiên mới.** Không đổi thuật toán giữa chừng trên giao diện (SimCore hỗ trợ việc này, M4 có thể dùng cho so sánh).
- **Nhật ký chỉ ghi request mẫu:** mỗi nhịp 50 ms tối đa 3 request trace, cộng mọi request chèn vào. Animation vẽ tối đa 30 request trace mỗi giây. Chỉ số luôn tính trên toàn bộ request.
- **Lần mở phiên đầu tiên** sau khi khởi động container mất vài giây vì numba phải biên dịch.
- **Chưa có ngưỡng số cho cảnh báo "ngoài vùng train".** Hiện cảnh báo bật theo điều kiện: đổi tải, chèn request, hoặc đoạn trace không bắt đầu từ phút 0.

## ĐỀ XUẤT (chờ duyệt)
1. **Deadline của request chèn vào trên workload 2021.** Dữ liệu 2021 không có `slo` cố định theo hàm (slo tính theo từng request). Demo dùng cùng công thức của paper, `max(0,1 s; 2 × est_p99)`, với `est_p99` lấy từ lần xuất hiện đầu tiên của hàm trong đoạn trace.
2. **Cách tính chế độ Verified trong phiên tương tác.** Phiên được coi là Verified khi đoạn trace bắt đầu từ phút 0, tải ×1,0 và chưa chèn request. Đoạn ngắn hơn toàn bộ workload vẫn tính là Verified, vì kết quả trùng tuyệt đối với chạy batch trên cùng đoạn. Đã từng đổi tải thì phiên giữ nhãn Interactive cho đến khi reset, kể cả khi đã đổi về ×1,0.

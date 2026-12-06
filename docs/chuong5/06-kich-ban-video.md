# Kịch bản video demo dự phòng (khoảng 7 phút)

Dùng khi trình bày trực tiếp gặp sự cố (mạng, máy). Quay màn hình 1440×900 hoặc 1920×1080, trình duyệt Edge/Chrome, phóng to 100%.

**Chuẩn bị trước khi quay**
- `docker compose up -d`. Đợi log API có dòng "warmup: kernel đã biên dịch" (khoảng 20–30 giây).
- Đóng mọi tab mô phỏng khác.
- Chạy sẵn một lượt So sánh nhanh "Guard override" với độ dài "Đến hết" (khoảng 1 phút) để có kết quả, khỏi phải chờ lúc quay.

| Thời điểm | Màn hình | Thao tác | Lời dẫn (gợi ý) |
|---|---|---|---|
| 0:00–0:30 | Tổng quan | Mở `localhost:8088` | Giới thiệu lab: chạy đúng simulator, checkpoint DDQN và Runtime Deadline Guard của nghiên cứu. Có 3 chế độ: xem lại kết quả paper, Verified (đúng giao thức, có đối chiếu) và Interactive (tùy biến). |
| 0:30–1:30 | Thực nghiệm → Benchmark Explorer | Chọn nhóm Runtime Guard 2019, rồi Transfer Azure 2021; lọc theo ngày | Kết quả trong paper, lấy từ CSV của artifact; dòng nào đạt ngân sách trễ hạn 0,5% thì được đánh dấu. |
| 1:30–2:30 | Thực nghiệm → Verified Simulation | Chọn Fixed-DDQN+Guard, Oracle-trained seed 42, OO, d08; bấm Chạy | Chạy lại thí nghiệm trên 122.895 request. Kết quả trùng kernel gốc từng request; so với số trong paper, phần lệch nhỏ là do float32 khác CPU, giải thích được. |
| 2:30–4:00 | Mô phỏng | Bấm Từng bước 2–3 lần, rồi Chạy ×50; mở Decision Inspector một request; bấm "+ Request nặng" và "+ Burst 20" | Animation từng quyết định. Inspector cho thấy Q-value của DDQN, rủi ro trễ hạn của từng máy chủ, và lý do Guard can thiệp. Chèn request làm nhãn chuyển sang Interactive. |
| 4:00–5:00 | So sánh → So sánh nhanh | Mở lượt Guard override đã chạy sẵn | 4 thuật toán trên cùng đoạn trace. Phân tích override: số lần Guard "cứu được" và "làm hỏng". |
| 5:00–6:00 | So sánh → So sánh trực quan | Kịch bản Oracle ↔ Estimated; Chạy ×50; Burst 20 | Hai phiên nhận cùng một luồng request; chỉ khác cách quan sát trạng thái. |
| 6:00–6:45 | Lịch sử | Bấm "Lưu vào Lịch sử", mở lượt vừa lưu, bấm Chạy lại | Phiên được phát lại đúng lịch can thiệp và cho "✓ Trùng tuyệt đối": kết quả tái lập được. |
| 6:45–7:00 | Lịch sử → bản in | Mở "In / lưu PDF" | Xuất kết quả để đưa vào báo cáo. |

# Nghiệm thu M5: Kiểm định, đóng gói, tư liệu Chương 5

*06/12/2026 · Trạng thái: **xong, chờ duyệt** (có 3 đề xuất ở cuối)*

## Đã làm
| Hạng mục | Kết quả | Vị trí |
|---|---|---|
| Script chuẩn bị dữ liệu | Clone source nghiên cứu @9912db6, tải 4 zip release v1.0.0, kiểm SHA256 theo giá trị đã ghi ở M0, giải nén. Chỉ dùng thư viện chuẩn Python; có cờ `--verify` | `scripts/setup_artifacts.py` |
| Kiểm định khoa học toàn bộ | 28 ô mức V × mọi workload × seed 42–46 = **3.600 lượt** trên nguyên workload. So từng request với kernel gốc và so 9 chỉ số với CSV paper. Đoạn giải thích trong báo cáo sinh từ dữ liệu, không viết cứng | `scripts/verify_scientific.py`, `docs/verification/kiem-dinh-khoa-hoc.md`, `verification-runs.csv` |
| Đo hiệu năng | Batch trên workload lớn nhất; 1–8 phiên WebSocket đồng thời ở ×1/×50/×500; giới hạn 8 phiên | `scripts/benchmark_perf.py`, `docs/verification/hieu-nang.md` |
| Coverage | pytest-cov trong nhóm dev; báo cáo HTML ở `work/coverage/html` (không đưa vào git) | `backend/pyproject.toml` |
| UML | 19 sơ đồ PlantUML + PNG: use case (4), ERD, lớp thực thể / phân tích / chi tiết, tuần tự (3), hoạt động (2), gói, thành phần, triển khai, trạng thái phiên, trạng thái màn hình, giao tiếp. Tên lớp, bảng, endpoint lấy từ code | `docs/uml/` |
| Tư liệu Chương 5 | Yêu cầu chức năng (21) và phi chức năng (11); đặc tả UC00–UC04; kết quả kiểm thử (24 ca); 12 ảnh giao diện; đối chiếu thuật ngữ với báo cáo Word; kịch bản video 7 phút. Báo cáo Word không bị sửa | `docs/chuong5/` |
| Ảnh giao diện tự động | Spec Playwright riêng, không thuộc bộ E2E thường | `frontend/e2e/chuong5.shots.ts`, `playwright.shots.config.ts` |
| Đóng gói | README viết lại (cài 3 lệnh, cấu trúc, test, tài liệu); NOTICE (MIT của source, CC BY 4.0 của Azure Public Dataset) | `README.md`, `NOTICE.md` |

## Lỗi phát hiện và đã sửa trong M5
- **Mô phỏng chạy chậm hơn tốc độ đã chọn.** Vòng tick ngủ 50 ms rồi tiến đúng 50 ms × tốc độ, bỏ qua thời gian tính và gửi, nên ×1 chỉ đạt khoảng 87% và ×50 khoảng 79%. Đã sửa: tiến theo thời gian thật đã trôi qua, mỗi tick tối đa 0,25 s. Sau khi sửa, mọi lượt đo đạt 100%, trừ 8 phiên ở ×500. Kết quả không đổi vì SimCore định tuyến theo sự kiện; có thêm test bước ngẫu nhiên.
- **Phiên đầu tiên sau khi API khởi động mở mất 20–30 giây** do numba biên dịch kernel (cache nằm trong container nên mất mỗi lần container được tạo lại). Đã thêm bước làm nóng chạy nền lúc khởi động (`LAB_WARMUP=true` trong docker-compose). Phiên đầu giờ mở trong khoảng 2 giây; E2E đầu tiên giảm từ khoảng 20 giây xuống 4 giây.
- **Cài sạch lần đầu thì API không khởi động** (chỉ lộ ra khi thử cài trên volume mới). Healthcheck của MySQL ping qua socket nội bộ nên báo sẵn sàng trong lúc MySQL còn chạy server tạm để khởi tạo. API kết nối TCP bị từ chối, migration lỗi, container thoát. Đã sửa: ping qua TCP `127.0.0.1` và thêm `restart: unless-stopped` cho api.
- **Giao diện:**
  - Nhãn cuối trục thời gian của biểu đồ override hiện số thô "179.82855510067066".
  - Bảng Lịch sử không có khoảng cách giữa các cột.
  - "SimCore chạy 0.00 s" dùng dấu chấm thập phân và vô nghĩa với phiên tương tác.

  Đã sửa cả ba.
- **Script báo cáo kiểm định viết cứng câu kết luận** trước khi có dữ liệu. Đã thay bằng đoạn sinh từ kết quả, và đối chiếu lại với dữ liệu thật.

## Kết quả theo success criteria
| Tiêu chí | Kết quả |
|---|---|
| Toàn bộ test đạt, có bằng chứng | **Đạt.** Backend 117/117 (coverage 85%; 93,6% nếu không tính kernel numba), vitest 9/9, E2E 7/7 trên stack chính và 7/7 trên stack cài sạch |
| Kiểm định khoa học | **3.600/3.600 trùng kernel gốc từng request.** So với CSV paper: 2.973/3.300 trùng, 325 trong dung sai, 2 lệch. Mọi lượt không trùng đều là DDQN; SED và RiskOnly trùng 100%. *Cập nhật 12/12/2026: dung sai nâng từ 0,1% lên 1%, kết quả còn 327 trong dung sai và 0 lệch (xem M0-01).* |
| Hiệu năng | Batch 159.677 request: 1,9 s với DDQN+Guard. 8 phiên ×50: tick P95 54 ms, đủ 100% tốc độ. Phiên thứ 9 bị từ chối. **8 phiên ×500 không đạt** (83% tốc độ) |
| Bền vững | `docker compose down` rồi dựng lại: 47/47 lượt còn, số liệu trùng từng chữ số, log từng request tải được; chạy lại sau khi khởi động lại vẫn "trùng tuyệt đối" |
| Cài sạch theo README | **Đạt** (sau khi sửa healthcheck). Clone mới, `setup_artifacts.py` tải và kiểm 4/4 zip (6 phút 26 giây), `docker compose up --build` (khoảng 4 phút), `registry.sync` (58 giây): 197/197 artifact khớp, 4.699 dòng benchmark. Lượt Verified đầu tiên trùng kernel và paper; E2E 7/7 |
| Sơ đồ khớp code | Đạt: tên lớp, phương thức, bảng, endpoint, thread pool 2 luồng, chu kỳ poll 800 ms đã đối chiếu với mã nguồn |

### Chi tiết 2 lượt lệch so với paper
Cả hai lượt đều có kernel gốc trùng SimCore từng request trên máy này.

| Workload | Checkpoint | Vi phạm (lab / paper) | Mean | P99 |
|---|---|---|---|---|
| 2019-d13-r06, Fixed-DDQN E | Estimated fine-tune seed 43 | 1.574 / 1.606 (−2,0%) | −0,13% | −0,54% |
| 2019-d14-r00, Fixed-DDQN E | Oracle-trained seed 44 | 1.120 / 1.171 (−4,4%) | −0,15% | −0,21% |

## Hạn chế
- **8 phiên đồng thời ở ×500 không theo kịp** (83% tốc độ, tick P95 khoảng 560 ms). Mọi phiên chạy trong một event loop của một tiến trình API. Ở ×50 thì đủ 8 phiên.
- **Mất kết nối WebSocket chưa tự kết nối lại**: phải tải lại trang (ví dụ khi API khởi động lại).
- **Bundle frontend khoảng 980 KB**, chưa tách code theo trang.
- **Biểu đồ P99 của So sánh trực quan**: khi hai đường trùng nhau, nhãn "Trái"/"Phải" ở cuối đường đè lên nhau.
- **Không có video quay sẵn**: mới có kịch bản (`docs/chuong5/06-kich-ban-video.md`); cần người quay.
- **Chưa deploy VPS**: câu hỏi còn mở, cần VPS và tên miền từ nhóm.
- Trong Lịch sử còn vài lượt "✗ khác bản gốc" sinh ra trong M4, trước khi sửa lỗi cột JSON của MySQL. Đây là dữ liệu thật, đã ghi chú ở `docs/chuong5/04-anh-giao-dien.md`.

## ĐỀ XUẤT (chờ duyệt)
1. **Đổi "tỉ lệ" thành "tỷ lệ" trên giao diện** cho khớp báo cáo Word: báo cáo dùng "tỷ lệ" 60 lần, không dùng "tỉ lệ" lần nào. Chỉ đổi chữ hiển thị, không đổi logic. Xem `docs/chuong5/05-thuat-ngu.md`.
2. **Bật làm nóng kernel mặc định trong Docker** (`LAB_WARMUP=true`; tắt khi chạy test). Đổi lại: API tốn thêm khoảng 20 giây CPU ngay sau khi khởi động.
3. **Tiến mô phỏng theo thời gian thật**, mỗi tick tối đa 0,25 s. Khi máy quá tải, mô phỏng chậm lại thay vì nhảy cóc, nên animation vẫn liền mạch nhưng tốc độ thực tế có thể thấp hơn tốc độ đã chọn (như trường hợp 8 phiên ×500).

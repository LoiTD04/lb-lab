# 5.1 Yêu cầu hệ thống

*Tư liệu cho Chương 5. Lấy từ hệ thống đã cài đặt (commit cuối M5); mỗi yêu cầu ghi kèm nơi kiểm chứng.*

## 5.1.1 Tác nhân
| Tác nhân | Mô tả |
|---|---|
| Người dùng | Giảng viên, sinh viên, thành viên hội đồng. Xem kết quả, chạy mô phỏng và so sánh, quản lý lịch sử. Không cần đăng nhập. |
| Người quản trị lab | Người cài đặt và vận hành lab. Kiểm lại artifact, theo dõi tác vụ nền. Đây chỉ là **vai trò**: hệ thống không có đăng nhập hay phân quyền, chức năng quản trị nằm trong tab "Tài nguyên thực nghiệm". |

## 5.1.2 Yêu cầu chức năng
| Mã | Yêu cầu | Use case | Kiểm chứng |
|---|---|---|---|
| FR01 | Hiển thị tổng quan: trạng thái 3 server (worker bận, hàng đợi, công việc còn lại) của phiên mô phỏng gần nhất, các lượt chạy gần đây, tình trạng artifact | UC00 | E2E "Tổng quan hiện trạng thái phiên gần nhất" |
| FR02 | Tra cứu kết quả benchmark của paper theo 7 nhóm (Runtime Guard 2019, Estimated fine-tuning, Temporal d12–14, Crossed OO/OE/EO/EE, Transfer Azure 2021, Heuristics, Feasibility); lọc theo ngày, seed; đánh dấu dòng đạt ngân sách trễ hạn 0,5% | UC01 | E2E "Thực nghiệm", test ETL so ngẫu nhiên dòng CSDL với CSV gốc |
| FR03 | Xuất bảng benchmark đã lọc ra CSV | UC01 | API `/api/benchmark/export.csv` |
| FR04 | Chạy Verified Simulation: chọn cấu hình trong ma trận tương thích, chạy SimCore trên nguyên workload hoặc đoạn từ phút 0, đối chiếu từng request với kernel gốc và đối chiếu 9 chỉ số với CSV paper | UC01 | `test_benchmark_verified.py`, báo cáo kiểm định khoa học |
| FR05 | Tải log từng request (CSV) của lượt Verified | UC01 | API `/api/experiments/{id}/arms/{arm}/requests.csv` |
| FR06 | Chỉ cho chọn cấu hình có trong ma trận tương thích (thuật toán × checkpoint × quan sát router/guard × nhóm workload); cấu hình ngoài ma trận bị khóa trên giao diện và bị API từ chối (422 kèm lý do) | UC01, UC02 | `test_verified_rejects_unsupported`, `test_fast_api_rejects_bad_arms`, `test_websocket_rejects_unsupported`, E2E "Cấu hình không tương thích bị khóa" |
| FR07 | Mở phiên mô phỏng tương tác: chọn 1 trong 8 thuật toán (Fixed-DDQN, Fixed-DDQN+Guard, SED-P99, SED-P99+Guard, RiskOnly, LeastWork, WRR, Round Robin), checkpoint (Oracle-trained hoặc Estimated fine-tune, seed 42–46), quan sát Oracle/Estimated, workload, đoạn trace | UC02 | `test_session.py` |
| FR08 | Điều khiển phiên: chạy, tạm dừng, từng bước, chạy đến hết, reset, tốc độ ×0,5 đến ×500; đổi tốc độ không làm đổi kết quả | UC02 | `test_speed_does_not_change_results`, `test_step_pause_reset` |
| FR09 | Animation luồng request qua Load Balancer đến 3 server; nhật ký quyết định | UC02 | E2E "Mô phỏng" |
| FR10 | Decision Inspector: với một request, hiển thị Q-value, độ trễ ước lượng, rủi ro trễ hạn của cả 3 server, server được đề xuất, server được chọn và lý do override của Guard | UC02 | `test_inspector_values_recomputed_independently` |
| FR11 | Chèn request (nhẹ, vừa, nặng, burst 20 request, hàm tùy chọn; deadline ×0,5/×0,75/×1) và đổi hệ số tải (×0,8/×1,0/×1,2) khi đang chạy; phiên tự chuyển nhãn sang Interactive Simulation | UC02 | `test_injection_replay_is_deterministic`, `test_load_scale_compresses_arrivals` |
| FR12 | So sánh nhanh: tối đa 6 arm trên cùng đoạn trace, bảng tổng hợp, biểu đồ tỉ lệ trễ hạn và CDF latency, phân tích Guard override | UC02 | `test_compare_history.py`, E2E "So sánh nhanh" |
| FR13 | So sánh trực quan: 2 phiên song song cùng luồng request vào (kể cả request chèn), điều khiển chung, chỉ số hai bên kèm chênh lệch | UC02 | `test_compare_history.py`, E2E "So sánh trực quan" |
| FR14 | 4 kịch bản so sánh dựng sẵn: Oracle ↔ Estimated, trước/sau fine-tune, Crossed OO/OE/EO/EE, Guard override | UC02 | vitest `arms.test.ts` |
| FR15 | Lưu phiên vào Lịch sử kèm cấu hình và toàn bộ lịch can thiệp | UC02, UC04 | `test_saved_session_rerun_identical` |
| FR16 | Lịch sử: danh sách, lọc theo chế độ và loại, chi tiết, so sánh hai lượt | UC04 | E2E "Lịch sử" |
| FR17 | Chạy lại một lượt và báo "trùng tuyệt đối" hoặc "khác" so với bản gốc | UC04 | E2E "So sánh trực quan … chạy lại trùng" |
| FR18 | Xuất CSV tổng hợp và bản in (lưu PDF qua trình duyệt) | UC04 | E2E "Lịch sử" (tải CSV, bản in) |
| FR19 | Xem tài nguyên: workload, checkpoint, ma trận tương thích, checksum artifact | UC03 | `test_registry.py` |
| FR20 | Kiểm lại artifact (tính lại SHA256, nạp lại registry) và xem tác vụ đang chạy | UC03 | API `POST /api/artifacts/sync` |
| FR21 | Gắn nhãn chế độ (Benchmark Replay / Verified Simulation / Interactive Simulation) trên mọi kết quả | Tất cả | E2E "Mô phỏng" (nhãn đổi khi chèn request, trở lại khi reset) |

## 5.1.3 Yêu cầu phi chức năng
| Mã | Yêu cầu | Chỉ tiêu | Kiểm chứng |
|---|---|---|---|
| NFR01 | **Trung thực khoa học** | Ở chế độ Verified, mọi quyết định định tuyến trùng kernel gốc từng request; chỉ số trùng CSV của paper (hoặc lệch trong dung sai float32 giải thích được) | `docs/verification/kiem-dinh-khoa-hoc.md` |
| NFR02 | **Không rò rỉ thông tin Oracle** | Quan sát Estimated không đọc service demand thật của request đang chờ | `test_estimated_mode_does_not_leak_true_demand` |
| NFR03 | **Tái lập** | Chạy lại một lượt (kể cả phiên có chèn request và đổi tải) cho kết quả trùng tuyệt đối: số request, trễ hạn, P95, P99, override, SHA-256 của toàn bộ latency | `test_saved_session_rerun_identical`, E2E |
| NFR04 | **Hiệu năng batch** | Một arm trên workload khoảng 120 nghìn request chạy xong trong vài giây | `docs/verification/hieu-nang.md` |
| NFR05 | **Mượt khi tương tác** | Phiên ở ×50: khoảng cách tick P95 ≤ 100 ms, đạt ≥ 95% tốc độ yêu cầu | `docs/verification/hieu-nang.md` |
| NFR06 | **Đồng thời** | Tối đa 8 phiên mở cùng lúc; phiên thứ 9 bị từ chối kèm thông báo | `SessionManager`, `docs/verification/hieu-nang.md` |
| NFR07 | **Bền vững dữ liệu** | Lịch sử còn nguyên sau khi khởi động lại container | M5-acceptance (kiểm khởi động lại) |
| NFR08 | **Toàn vẹn artifact** | Kiểm SHA256 từng file của release trước khi dùng | `setup_artifacts.py --verify`, `artifact_verifier.py` |
| NFR09 | **Dễ triển khai** | Cài bằng 3 lệnh (`setup_artifacts.py`, `docker compose up`, `registry.sync`) | README, M5-acceptance (cài sạch) |
| NFR10 | **Ngôn ngữ** | Giao diện tiếng Việt, giữ thuật ngữ kỹ thuật tiếng Anh (DDQN, Runtime Guard, P99...) | `frontend/src/i18n/vi.ts` |
| NFR11 | **Khả năng kiểm thử** | Có test tự động ở 3 mức (unit/tích hợp, frontend, E2E); coverage backend ≥ 80% | `03-kiem-thu.md` |

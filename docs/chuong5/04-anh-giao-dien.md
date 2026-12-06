# 5.4 Giao diện hệ thống

Ảnh chụp từ stack Docker thật, khung rộng 1440 px. Sinh lại bằng lệnh `cd frontend && npx playwright test --config playwright.shots.config.ts` (cần stack đang chạy; script tự tạo một lượt Verified và một lượt So sánh nhanh trên nguyên workload d08).

| Hình | Trang | Nội dung | Tệp |
|---|---|---|---|
| 5.x | 01 Tổng quan | Trạng thái 3 máy chủ của phiên gần nhất (worker bận, hàng đợi, việc còn lại, số request đã nhận), chỉ số latency, trễ hạn, override; tài nguyên thực nghiệm; lượt chạy gần đây | [01-tong-quan](anh/01-tong-quan.png) |
| 5.x | 02 Mô phỏng | Cấu hình phiên, điều khiển (chạy, từng bước, tốc độ, cường độ tải), animation Load Balancer → 3 máy chủ, chỉ số, biểu đồ hàng đợi và tỷ lệ trễ hạn tích lũy | [02a-mo-phong](anh/02a-mo-phong.png) |
| 5.x | 02 Mô phỏng | Sau khi chèn một request nặng: nhãn chuyển sang Interactive Simulation; Decision Inspector của request chèn (Q-value, chờ, rủi ro của 3 máy chủ, ngưỡng θ) | [02b-decision-inspector](anh/02b-decision-inspector.png) |
| 5.x | 03 So sánh nhanh | Kịch bản "Guard override" trên nguyên workload d08: bảng tổng hợp có cột Kernel gốc và Paper, biểu đồ tỷ lệ trễ hạn, CDF latency, phân tích Guard override | [03a-so-sanh-nhanh](anh/03a-so-sanh-nhanh.png) |
| 5.x | 03 So sánh trực quan | Hai phiên song song cùng luồng request, sau khi chèn burst 20 request; chỉ số hai bên kèm chênh lệch; biểu đồ chồng; nhật ký hai bên | [03b-so-sanh-truc-quan](anh/03b-so-sanh-truc-quan.png) |
| 5.x | 04 Thực nghiệm | Benchmark Explorer: bảng tổng hợp kết quả paper theo thuật toán | [04a-benchmark-explorer](anh/04a-benchmark-explorer.png) |
| 5.x | 04 Thực nghiệm | Verified Simulation: Fixed-DDQN+Guard OO seed 42 trên nguyên workload d08, trùng kernel gốc 122.895/122.895 request, bảng đối chiếu 9 chỉ số với CSV paper | [04b-verified-simulation](anh/04b-verified-simulation.png) |
| 5.x | 04 Thực nghiệm | Tài nguyên thực nghiệm: checksum artifact, workload, checkpoint, ma trận tương thích (mức V/S) | [04c-tai-nguyen](anh/04c-tai-nguyen.png) |
| 5.x | 05 Lịch sử | Danh sách mọi lượt, lọc theo chế độ và loại, cột tái lập | [05a-lich-su](anh/05a-lich-su.png) |
| 5.x | 05 Lịch sử | Chi tiết một lượt chạy lại: "✓ Trùng tuyệt đối với lượt gốc", lịch can thiệp, bảng tổng hợp | [05b-chi-tiet-chay-lai](anh/05b-chi-tiet-chay-lai.png) |
| 5.x | 05 Lịch sử | So sánh hai lượt cạnh nhau | [05c-so-sanh-hai-luot](anh/05c-so-sanh-hai-luot.png) |
| 5.x | 05 Lịch sử | Bản in (In → Lưu thành PDF) | [05d-ban-in](anh/05d-ban-in.png) |

Ghi chú khi đưa vào báo cáo:
- Ảnh 04c rất dài vì có toàn bộ ma trận tương thích. Khi đưa vào báo cáo có thể chỉ cắt phần trên (thẻ tóm tắt, Workload, Checkpoint).
- Trong danh sách Lịch sử có vài dòng "✗ khác bản gốc" (#8, #11, #15–#17). Đây là dữ liệu thật, sinh ra trong M4 **trước khi** sửa lỗi cột JSON của MySQL làm lệch số double (xem `docs/acceptance/M4-acceptance.md`). Sau khi sửa, mọi lần chạy lại đều trùng. Có thể giữ để minh họa cơ chế kiểm tái lập, hoặc chụp lại trên CSDL sạch.

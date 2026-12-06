# 5.2 Đặc tả Use Case

Sơ đồ: [`docs/uml/png/01`–`04`](../uml/README.md). Hệ thống không có đăng nhập. "Người quản trị lab" chỉ là vai trò (người cài đặt, vận hành) và kế thừa mọi use case của Người dùng.

---

## UC00 Xem tổng quan trạng thái hệ thống
| Mục | Nội dung |
|---|---|
| Tác nhân | Người dùng |
| Mô tả | Xem nhanh trạng thái của phiên mô phỏng gần nhất và các lượt chạy gần đây |
| Tiền điều kiện | Hệ thống đang chạy |
| Luồng chính | 1. Người dùng mở trang **Tổng quan** (`/`). 2. Hệ thống hiển thị trạng thái 3 server (Server A, B, C: tốc độ, số worker bận, hàng đợi, công việc còn lại) của phiên gần nhất, kèm chỉ số trễ hạn, P99 và chế độ. 3. Hệ thống hiển thị các lượt chạy gần đây và tình trạng artifact. |
| Luồng thay thế | 2a. Chưa có phiên nào: hiển thị hướng dẫn mở trang Mô phỏng. 3a. Người dùng bấm một lượt gần đây: chuyển sang chi tiết lượt đó (UC04). |
| Hậu điều kiện | Không thay đổi dữ liệu |

## UC01 Khai thác kết quả thực nghiệm (Benchmark)
| Mục | Nội dung |
|---|---|
| Tác nhân | Người dùng |
| Mô tả | Xem lại kết quả đã lưu trong artifact của paper (chế độ Benchmark Replay) và tự chạy lại một ô thí nghiệm để đối chiếu (Verified Simulation) |
| Tiền điều kiện | Registry đã nạp (đã chạy `app.registry.sync`) |
| Luồng chính (Benchmark Explorer) | 1. Người dùng mở **Thực nghiệm** → tab *Benchmark Explorer*. 2. Chọn nhóm thí nghiệm (một trong 7 nhóm). 3. Hệ thống hiển thị bảng tổng hợp theo thuật toán (trung bình các seed, số dòng đạt ngân sách 0,5%) và bảng từng dòng kèm tệp, dòng nguồn trong CSV gốc. 4. Người dùng lọc theo ngày, seed. 5. *(mở rộng)* Bấm **Xuất CSV** để tải bảng đã lọc. |
| Luồng chính (Verified Simulation) | 1. Người dùng chọn tab *Verified Simulation*. 2. Chọn thuật toán, checkpoint và seed, quan sát router/guard, workload. Các lựa chọn không có trong ma trận tương thích bị khóa. 3. Bấm **Chạy**. 4. Hệ thống tạo lượt (`pending`), chạy nền SimCore trên nguyên workload, chạy kernel gốc trên cùng máy và so từng request, tìm dòng tương ứng trong CSV paper và so 9 chỉ số. 5. Hệ thống hiển thị kết quả, trạng thái *Kernel gốc* (trùng / lệch) và *Paper* (trùng / trong dung sai / lệch / không có dòng). 6. *(mở rộng)* Tải log từng request. |
| Luồng ngoại lệ | 3a. Cấu hình gửi trực tiếp qua API mà không có trong ma trận: trả 422 kèm lý do (ví dụ "Cấu hình không được hỗ trợ: …"). 4a. Lỗi khi chạy: lượt chuyển `failed`, ghi lỗi vào nhật ký job và hiển thị trên giao diện. |
| Hậu điều kiện | Lượt Verified được lưu vào Lịch sử (bảng `experiments`, `experiment_arms`, `arm_results`, `job_logs`) |

## UC02 Mô phỏng và so sánh thuật toán
Gồm 3 use case con.

### UC02.1 Mô phỏng tương tác
| Mục | Nội dung |
|---|---|
| Tác nhân | Người dùng |
| Mô tả | Quan sát từng quyết định định tuyến của một thuật toán theo thời gian, can thiệp vào luồng request |
| Tiền điều kiện | Số phiên đang mở < 8 |
| Luồng chính | 1. Người dùng mở **Mô phỏng**. Hệ thống mở WebSocket `/api/ws/session` với cấu hình mặc định (Fixed-DDQN+Guard, Oracle-trained seed 42, OO, Azure 2019 d08, 10 phút đầu). 2. Người dùng đổi cấu hình (thuật toán, checkpoint, seed, quan sát, workload, đoạn bắt đầu và độ dài) rồi bấm **Áp dụng**. Hệ thống kiểm ma trận tương thích và dựng phiên mới. 3. Người dùng bấm **▶ Chạy** và chọn tốc độ (×0,5 đến ×500). 4. Mỗi 50 ms, hệ thống tiến thời gian mô phỏng, định tuyến các request đến, gửi mẫu request và trạng thái server về giao diện. 5. Giao diện vẽ animation request qua Load Balancer đến 3 server, cập nhật chỉ số (trễ hạn, P95, P99, override) và nhật ký. 6. Người dùng bấm một dòng nhật ký: **Decision Inspector** hiển thị Q-value, độ trễ ước lượng và rủi ro của cả 3 server, server đề xuất, server được chọn, lý do override. |
| Luồng mở rộng | 3a. **Từng bước**: định tuyến đúng 1 request. 3b. **Chạy đến hết**: chạy hết đoạn ngay. 3c. **Reset**: về đầu đoạn, xóa can thiệp. 4a. **Chèn request** (nhẹ, vừa, nặng, burst 20, hàm chọn; deadline ×0,5/×0,75/×1) hoặc **đổi hệ số tải** (×0,8/×1,2): nhãn phiên chuyển từ *Verified Simulation* sang *Interactive Simulation*. 6a. **Lưu vào Lịch sử**: lưu cấu hình, toàn bộ lịch can thiệp và chỉ số hiện tại. |
| Luồng ngoại lệ | 1a. Đã đủ 8 phiên: báo "Đã đủ 8 phiên đang mở…". 2a. Cấu hình không hợp lệ: báo lỗi, giữ phiên cũ. 4b. Mất kết nối (API khởi động lại hoặc không có thao tác trong 30 phút): báo mất kết nối, người dùng tải lại trang. |
| Hậu điều kiện | Phiên được đóng khi rời trang. Nếu đã lưu thì có một bản ghi trong Lịch sử. |

### UC02.2 So sánh nhanh
| Mục | Nội dung |
|---|---|
| Tác nhân | Người dùng |
| Mô tả | Chạy batch nhiều thuật toán (arm) trên cùng một đoạn trace và so kết quả |
| Luồng chính | 1. Người dùng mở **So sánh** → tab *So sánh nhanh*. 2. Chọn kịch bản dựng sẵn hoặc tự thêm arm (tối đa 6), chọn workload và đoạn. 3. Bấm **Chạy so sánh**. 4. Hệ thống kiểm từng arm theo ma trận tương thích, tạo lượt và chạy nền từng arm. Arm nào trùng ô mức V và chạy nguyên workload thì được so với số paper. 5. Hệ thống hiển thị bảng tổng hợp (request, trễ hạn, đạt/vượt 0,5%, mean, P95, P99, override, mức, kernel, paper), biểu đồ tỉ lệ trễ hạn, CDF latency và phân tích Guard override (cứu được, làm hỏng, theo thời gian, theo mức rủi ro). |
| Luồng ngoại lệ | 4a. Arm không hợp lệ hoặc quá 6 arm: 422 kèm lý do. |
| Hậu điều kiện | Lượt được lưu vào Lịch sử với loại "So sánh nhanh" |

### UC02.3 So sánh trực quan
| Mục | Nội dung |
|---|---|
| Tác nhân | Người dùng |
| Mô tả | Hai phiên chạy song song, cùng luồng request vào, để thấy hai thuật toán xử lý khác nhau thế nào |
| Luồng chính | 1. Người dùng mở tab *So sánh trực quan*, chọn kịch bản hoặc cấu hình hai bên. Bên phải dùng chung workload, đoạn và seed RNG với bên trái. 2. Hệ thống mở một WebSocket `/api/ws/compare` chứa 2 phiên độc lập với một đồng hồ chung. 3. Người dùng điều khiển chung (như UC02.1). 4. Hệ thống hiển thị hai sơ đồ animation, bảng chỉ số hai cột kèm chênh lệch, biểu đồ chồng, nhật ký và Decision Inspector riêng mỗi bên. |
| Luồng mở rộng | 3a. Chèn request: được lấy mẫu **một lần** rồi đưa đúng bản đó vào cả hai bên. 4a. Lưu vào Lịch sử. |
| Hậu điều kiện | Như UC02.1 |

## UC03 Quản lý tài nguyên thực nghiệm
| Mục | Nội dung |
|---|---|
| Tác nhân | Người quản trị lab |
| Mô tả | Kiểm tra dữ liệu mà lab dùng: workload, checkpoint, ma trận tương thích, checksum |
| Tiền điều kiện | Đã chạy `setup_artifacts.py` |
| Luồng chính | 1. Mở **Thực nghiệm** → tab *Tài nguyên thực nghiệm*. 2. Hệ thống hiển thị tóm tắt artifact (số file, số khớp SHA256), danh sách workload (nhóm, số request, thời lượng, tải), checkpoint (họ, seed, trạng thái kiểm), ma trận tương thích (mức V / S) và các tác vụ đang chạy. 3. Bấm **Kiểm lại artifact**. 4. Hệ thống tính lại SHA256 từng file, so với giá trị kỳ vọng, nạp lại registry và hiển thị báo cáo. |
| Luồng ngoại lệ | 4a. File thiếu hoặc sai checksum: đánh dấu trạng thái lỗi trên từng file; các cấu hình dùng file đó không được chạy Verified. |
| Hậu điều kiện | Bảng `artifact_files`, `workloads`, `checkpoints`, `compat_rules` được cập nhật |

## UC04 Quản lý lịch sử thí nghiệm
| Mục | Nội dung |
|---|---|
| Tác nhân | Người dùng |
| Mô tả | Xem, so sánh, chạy lại và xuất các lượt đã chạy |
| Luồng chính | 1. Mở **Lịch sử**. Hệ thống liệt kê mọi lượt (Verified, So sánh nhanh, phiên tương tác, So sánh trực quan), lọc theo chế độ và loại. 2. Bấm một lượt: trang chi tiết gồm cấu hình, lịch can thiệp, kết quả từng arm, đối chiếu kernel và paper, nhật ký job. |
| Luồng mở rộng | 1a. **So sánh hai lượt**: đánh dấu 2 lượt, hiển thị cạnh nhau kèm cảnh báo khi khác đoạn trace, có can thiệp hoặc khác chế độ. 2a. **Chạy lại**: tạo lượt mới cùng cấu hình. Phiên tương tác được phát lại đúng lịch can thiệp, không lấy mẫu lại. Xong thì hệ thống so với bản gốc và hiển thị "✓ Trùng tuyệt đối" hoặc "✗ Khác". 2b. **Tải CSV tổng hợp**. 2c. **In / lưu PDF**: mở bản in trong tab mới. |
| Luồng ngoại lệ | 2a1. Chạy lại lỗi: lượt mới chuyển `failed`, lý do ghi trong nhật ký job. |
| Hậu điều kiện | Chạy lại tạo bản ghi mới; bản gốc không đổi |

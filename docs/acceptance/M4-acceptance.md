# Nghiệm thu M4: So sánh thuật toán, phân tích nâng cao, Lịch sử

*06/12/2026 · Trạng thái: **xong, chờ duyệt** (có 3 đề xuất ở cuối)*

## Đã làm
| Hạng mục | Kết quả | Vị trí |
|---|---|---|
| Fast Comparison | Tối đa 6 arm, chỉ chọn được cấu hình có trong ma trận tương thích; mọi arm chạy batch trên **cùng đoạn trace** (paired). Bảng tổng hợp: request, tỉ lệ trễ hạn, đạt/vượt ngưỡng 0,5%, mean, P95, P99, override, mức V/S, đối chiếu kernel gốc, cột Paper. Biểu đồ cột tỉ lệ trễ hạn và CDF latency (trục log) | `backend/app/engine/verified.py` (`create_fast`), `frontend/src/pages/comparison/FastPanel.tsx`, `FastResults.tsx` |
| Cột Paper | Chỉ so khi chạy **nguyên workload** và cấu hình mức V. Chạy một đoạn thì ghi "một đoạn" (số paper tính trên nguyên workload) | `verified.execute` |
| Phân tích Guard override | Lấy từ log thật của SimCore: tổng override; "cứu được" (server đề xuất sẽ trễ, server guard chọn đúng hạn); "làm hỏng" (ngược lại); override vẫn trễ; tỉ lệ override và trễ hạn theo 60 khoảng thời gian; đổi từ server nào sang server nào; tỉ lệ bị override theo mức rủi ro của server đề xuất (ngưỡng θ = 0,5%) | `backend/app/engine/analysis.py` |
| Visual Comparison | Hai phiên SimCore độc lập, một socket `/api/ws/compare`, một đồng hồ chung. Bên phải bị ép dùng chung workload, đoạn trace và seed RNG với bên trái. Request chèn vào được lấy mẫu **một lần** rồi đưa đúng bản đó vào cả hai bên. Giao diện: hai sơ đồ animation cạnh nhau, điều khiển chung, bảng chỉ số 2 cột kèm chênh lệch, biểu đồ chồng (tỉ lệ trễ hạn, P99 theo thời gian), nhật ký và Decision Inspector riêng từng bên | `backend/app/session/compare.py`, `backend/app/api/sessions.py`, `frontend/src/pages/comparison/VisualPanel.tsx` |
| 4 kịch bản dựng sẵn | Oracle ↔ Estimated; trước/sau fine-tune; Crossed OO/OE/EO/EE (Azure 2019 d12–d14); Guard override (bật/tắt guard với DDQN và SED-P99). Dùng chung cho cả hai chế độ so sánh | `frontend/src/pages/comparison/arms.tsx` |
| Lưu vào Lịch sử | Nút trên trang Mô phỏng và So sánh trực quan (lệnh `save` qua WebSocket). Lưu cấu hình, **toàn bộ lịch can thiệp** (đổi tải, các request chèn vào với hàm, service demand, deadline, thời điểm) và chỉ số tại lúc lưu | `backend/app/engine/history.py` |
| Trang Lịch sử | Danh sách mọi lượt (Verified batch, So sánh nhanh, phiên tương tác, So sánh trực quan), lọc theo chế độ và loại; đánh dấu 2 lượt để so sánh cạnh nhau (kèm cảnh báo khi khác đoạn trace, có can thiệp hoặc khác chế độ); trang chi tiết: cấu hình, lịch can thiệp, kết quả, đối chiếu, nhật ký job | `frontend/src/pages/history/` |
| Chạy lại | Tạo lượt mới cùng cấu hình. Phiên tương tác được **phát lại đúng lịch can thiệp** (không lấy mẫu lại); lượt batch chạy lại bằng SimCore. Xong thì so với bản gốc và hiện "✓ Trùng tuyệt đối" hoặc "✗ Khác" | `history.start_rerun` |
| Xuất dữ liệu | CSV tổng hợp mỗi arm một dòng (có BOM để Excel đọc đúng tiếng Việt, gồm mức, trạng thái kernel, trạng thái paper); CSV từng request (đã có từ M2); bản in `/history/:id/print` để "In → Lưu thành PDF" | `backend/app/api/experiments.py`, `PrintPage.tsx` |
| Quản trị | Trong tab Tài nguyên thực nghiệm: nút "Kiểm lại artifact" (tính lại SHA256, nạp lại registry) và danh sách tác vụ đang chạy | `ResourcesPanel.tsx` |
| Bảng màu arm | 6 màu categorical theo thứ tự cố định, đạt validator của skill dataviz (độ sáng, độ bão hòa, mù màu, phân biệt khi nhìn thường). Cảnh báo tương phản < 3:1 của 4 màu nhạt được bù bằng nhãn trực tiếp và bảng số | `arms.tsx` |

## Kết quả theo success criteria
| Tiêu chí | Kết quả |
|---|---|
| Visual: request thứ i trùng đầu vào ở hai bên | **Đạt.** Test so `(thời điểm, hàm, nguồn, deadline)` của từng request hai bên, gồm cả 21 request chèn vào (burst + heavy deadline 0,5 × slo) và đổi tải ×1,2 giữa chừng. Demand của request chèn trùng nhau (so lịch can thiệp hai bên) |
| Visual: metric mỗi bên khớp chạy batch đơn lẻ | **Đạt.** Mỗi bên (DDQN+Guard OO và SED-P99) chạy đến hết có server được chọn trùng từng request và số vi phạm trùng một lần chạy batch riêng |
| Fast: arm trùng ô Verified thì khớp số paper | **Đạt.** SED-P99+Guard OO trên d08 nguyên workload: trùng kernel gốc và trùng số paper. Trên MySQL thật, lượt 3 arm: Fixed-DDQN O và SED-P99+Guard OO trùng paper; Fixed-DDQN+Guard OO "trong dung sai" (lệch float32 khác CPU, đúng như đã ghi ở M0-01) |
| Chạy lại từ Lịch sử trùng tuyệt đối | **Đạt** cho cả lượt batch (So sánh nhanh 3 arm) và phiên tương tác / So sánh trực quan có chèn request và đổi tải. Tiêu chí "trùng": số request, trễ hạn, P95, P99, override và dấu vân tay SHA-256 của toàn bộ tập latency |

## Kiểm thử
| Bộ | Kết quả |
|---|---|
| Backend pytest | **116/116 đạt** (thêm 11 test: luồng vào chung, chèn request hai bên, phát lại có chèn và đổi tải, Fast so paper và chạy một đoạn, phân tích override tính tay, API Fast + chạy lại + CSV, từ chối arm sai, lưu phiên rồi chạy lại, WebSocket so sánh + lưu + chạy lại) |
| Frontend vitest | **9/9 đạt** (thêm test cho preset: arm không trùng, tối đa 6, seed chỉ có khi dùng checkpoint) |
| E2E Playwright trên stack Docker + MySQL | **7/7 đạt** (lượt cuối, sau mọi thay đổi): thêm (5) So sánh nhanh preset Guard override 20 phút → bảng 4 arm, phân tích override; (6) So sánh trực quan: mở hai phiên, chạy ×100, burst 20, chạy đến hết, lưu, chạy lại → "✓ Trùng tuyệt đối"; (7) Lịch sử: so sánh hai lượt, bản in |

## Lỗi phát hiện và đã sửa trong M4
- **Cột JSON của MySQL làm lệch số double.** MySQL đọc `185.12345678901234` thành một số double khác (`…232`). Lịch can thiệp lưu trong cột JSON vì vậy lệch ở chữ số cuối, làm phiên phát lại lệch latency ở mức 1e-13 (SQLite trong test không có hiện tượng này nên test không bắt được, E2E trên MySQL bắt được). Sửa: lưu lịch phiên dạng chuỗi JSON do Python sinh (bảo toàn từng bit), và nạp lại cả hai bản từ CSDL trước khi so. Đã thêm test kiểm lịch phục hồi đúng từng bit.
- **Cột số thực là FLOAT 4 byte.** MySQL chỉ giữ khoảng 7 chữ số cho mean/P95/P99 lưu trong Lịch sử. Sửa: đổi mọi cột số thực sang DOUBLE (migration Alembic `0002_double`).
- **Tính mean không tất định giữa các lần cấp phát bộ nhớ.** Chỉ số của phiên dùng `math.fsum` (tổng làm tròn chính xác) và digest trên latency đã sắp xếp, nên không phụ thuộc thứ tự cộng.

Ảnh chụp do E2E sinh ra nằm ở `work/e2e/screenshots/` (không đưa vào git).

## Hạn chế
- **Phiên tương tác lưu lại không có phân tích CDF/override.** Chỉ có số tổng hợp tại lúc lưu; phân tích đầy đủ có ở So sánh nhanh và Verified chạy batch.
- **"Từng bước" rồi chèn request ở đúng thời điểm của một request trace khác có cùng arrival** có thể phát lại khác thứ tự (rất hiếm; chưa gặp trong test). Chạy lại sẽ báo "✗ Khác" chứ không im lặng.
- **Đổi cấu hình Visual là mở hai phiên mới**; không đổi thuật toán giữa chừng.
- **Build lại container web cũng khởi động lại API** (khoảng 10 giây). Trang Mô phỏng mở trong lúc đó sẽ báo mất kết nối và phải tải lại trang; chưa có tự kết nối lại.
- **Bundle frontend khoảng 980 KB** (chưa tách code theo trang).

## ĐỀ XUẤT (chờ duyệt)
1. **PDF qua bản in của trình duyệt** thay cho WeasyPrint: giữ đúng font tiếng Việt, không thêm thư viện. Bản in gồm cấu hình, lịch can thiệp, bảng kết quả, đối chiếu; chưa có biểu đồ.
2. **Đoạn trace bắt đầu từ phút 0 trong So sánh nhanh vẫn gắn nhãn Verified** (giống quy tắc phiên tương tác ở M3), nhưng không so số paper vì paper tính trên nguyên workload. Đoạn không bắt đầu từ phút 0 là Interactive.
3. **Tiêu chí "trùng tuyệt đối" khi chạy lại:** số request, trễ hạn, P95, P99, override và dấu vân tay SHA-256 của toàn bộ latency (thay cho so mean trực tiếp). Các lượt lưu trước khi có dấu vân tay thì so mean.

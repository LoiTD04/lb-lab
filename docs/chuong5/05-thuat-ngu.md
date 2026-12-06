# Thuật ngữ: đối chiếu giao diện lab với báo cáo Word

Chương 5 của báo cáo có tiêu đề "Xây dựng hệ thống minh họa cân bằng tải thích nghi". Bảng dưới đây đếm số lần xuất hiện của từng thuật ngữ trong file `Do_an_Can_bang_tai_Nguyen_Tat_Thang.docx` (chỉ đọc, không sửa) để chọn cách viết trong Chương 5.

| Khái niệm | Báo cáo Word (số lần) | Giao diện lab | Đề nghị dùng trong Chương 5 |
|---|---|---|---|
| Máy chủ backend | "máy chủ" (83) | "Server A/B/C" | "máy chủ", lần đầu kèm "(server)"; tên riêng giữ "Server A/B/C" như trên giao diện |
| Yêu cầu | "yêu cầu" (112), "request" (51) | "request" | "yêu cầu (request)" lần đầu, sau đó "request" khi nói về thao tác trên giao diện |
| Bộ bảo vệ deadline | "Deadline Guard" (13), "Guard" (194) | "Runtime Deadline Guard", "Guard" | "Runtime Deadline Guard (Guard)" |
| Trễ hạn | "trễ hạn" (41), "vi phạm" (17), "deadline" (54) | "trễ hạn", "Deadline miss", "Tỉ lệ vi phạm" | "tỷ lệ trễ hạn" |
| Tỷ lệ | "tỷ lệ" (60), "tỉ lệ" (0) | "tỉ lệ" | "tỷ lệ" (theo báo cáo) |
| Quan sát | "quan sát" (118), Oracle (29), Estimated (32) | "Quan sát router / guard", Oracle, Estimated | giữ nguyên |
| Checkpoint đã huấn luyện | "checkpoint" (36) | "Oracle-trained (λ=2)", "Estimated fine-tune" | giữ nguyên tên trên giao diện |
| Tinh chỉnh | "tinh chỉnh" (21), "fine-tune" (5) | "fine-tune" | "tinh chỉnh (fine-tune)" |
| Độ trễ đuôi | "độ trễ đuôi" (6), P95 (73), P99 (43) | "P95 latency", "P99 latency" | "độ trễ P95/P99" |
| Ghi đè của Guard | "override" (7) | "Guard override" | "override" |
| Tải công việc | "workload" (70) | "workload" | giữ nguyên |
| Worker | "worker" (71) | "Worker bận" | giữ nguyên |
| Ba chế độ của lab | (chưa có) | Benchmark Replay, Verified Simulation, Interactive Simulation | giữ tiếng Anh, giải thích một lần ở 5.1 |

## ĐỀ XUẤT (chờ duyệt)
1. **Đổi "tỉ lệ" thành "tỷ lệ" trên giao diện** cho khớp báo cáo: báo cáo dùng "tỷ lệ" 60 lần và không dùng "tỉ lệ" lần nào. Việc đổi chỉ chạm vào chữ hiển thị, không đổi logic.
2. **Giữ "Server A/B/C" trên giao diện**: ngắn, khớp ảnh chụp và sơ đồ. Trong Chương 5, lần đầu nhắc tới thì viết "máy chủ (Server A, B, C)".

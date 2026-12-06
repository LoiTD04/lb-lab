# Bộ sơ đồ UML

Nguồn PlantUML nằm trong `src/`, ảnh trong `png/`. Tên lớp, bảng và endpoint trong sơ đồ lấy đúng từ code.

| # | Sơ đồ | Tệp |
|---|---|---|
| 1 | Use case tổng quan | [01-usecase-tong-quan](png/01-usecase-tong-quan.png) |
| 2 | Use case chi tiết UC01: Khai thác benchmark | [02-usecase-uc01-benchmark](png/02-usecase-uc01-benchmark.png) |
| 3 | Use case chi tiết UC02: Mô phỏng và so sánh | [03-usecase-uc02-mo-phong-so-sanh](png/03-usecase-uc02-mo-phong-so-sanh.png) |
| 4 | Use case chi tiết UC03: Tài nguyên thực nghiệm, UC04: Lịch sử | [04-usecase-uc03-uc04](png/04-usecase-uc03-uc04.png) |
| 5 | ERD (theo migration 0001 + 0002) | [05-erd](png/05-erd.png) |
| 6 | Lớp thực thể | [06-class-thuc-the](png/06-class-thuc-the.png) |
| 7 | Lớp phân tích (boundary / control / entity) | [07-class-phan-tich](png/07-class-phan-tich.png) |
| 8 | Lớp chi tiết: lõi mô phỏng và phiên | [08-class-thiet-ke](png/08-class-thiet-ke.png) |
| 9 | Tuần tự: phiên mô phỏng tương tác | [09-seq-phien-mo-phong](png/09-seq-phien-mo-phong.png) |
| 10 | Tuần tự: So sánh nhanh | [10-seq-so-sanh-nhanh](png/10-seq-so-sanh-nhanh.png) |
| 11 | Tuần tự: chạy lại và kiểm tái lập | [11-seq-chay-lai](png/11-seq-chay-lai.png) |
| 12 | Hoạt động: định tuyến một request | [12-activity-dinh-tuyen](png/12-activity-dinh-tuyen.png) |
| 13 | Hoạt động: Verified Simulation / So sánh nhanh | [13-activity-verified](png/13-activity-verified.png) |
| 14 | Gói | [14-package](png/14-package.png) |
| 15 | Thành phần | [15-component](png/15-component.png) |
| 16 | Triển khai (Docker Compose) | [16-deployment](png/16-deployment.png) |
| 17 | Trạng thái: phiên mô phỏng và lượt batch | [17-state](png/17-state.png) |
| 18 | Trạng thái màn hình: điều hướng 5 trang | [18-state-man-hinh](png/18-state-man-hinh.png) |
| 19 | Giao tiếp: chèn request trong phiên | [19-communication-chen-request](png/19-communication-chen-request.png) |

## Sinh lại ảnh
Cần Docker. Chạy trong thư mục `docs/uml` (Git Bash):
```bash
MSYS_NO_PATHCONV=1 docker run --rm -v "$(pwd -W):/data" -w /data/src plantuml/plantuml -tpng -charset UTF-8 -o /data/png *.puml
```
Trên Linux/macOS thay `$(pwd -W)` bằng `$(pwd)` và bỏ `MSYS_NO_PATHCONV=1`.

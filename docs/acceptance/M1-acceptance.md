# Nghiệm thu M1: System Foundation

*06/12/2026 · Trạng thái: **xong***

## Đã làm
| Hạng mục | Kết quả | Vị trí |
|---|---|---|
| Backend FastAPI | `/api/health`, `/api/artifacts`, `/api/artifacts/files`, `POST /api/artifacts/sync`, `/api/workloads`, `/api/functions`, `/api/checkpoints`, `/api/compat` | `backend/app/` |
| CSDL | 11 bảng theo M0-02; migration Alembic `0001_initial_schema` | `backend/app/models/entities.py`, `backend/alembic/` |
| Artifact Verifier | Kiểm SHA256 cho 4 zip và từng file giải nén, đối chiếu với manifest của source gốc | `backend/app/registry/artifact_verifier.py` |
| Workload Manager | 91 workload (59 guard2019, 30 temporal2019, 2 reserved2021), demand bank 2019/2021, bảng hàm | `backend/app/registry/workloads.py` |
| Checkpoint Registry | 10 checkpoint (oracle_l2, estimated_ft × seed 42–46), kiểm shape 22→256→256→3, đọc scales | `backend/app/registry/checkpoints.py` |
| Ma trận tương thích | 75 cấu hình: 28 mức V, 47 mức S | `backend/app/registry/compat.py` |
| Kernel gốc vendored | Copy nguyên vẹn 4 file @ `9912db6`, kèm MIT LICENSE | `backend/vendor/qso/` |
| Frontend | React + TS + Tailwind, sidebar 5 trang, huy hiệu chế độ (Benchmark/Verified/Interactive), trang Thực nghiệm có tab "Tài nguyên thực nghiệm" hiển thị dữ liệu thật | `frontend/src/` |
| Docker Compose | mysql 8.4 (cổng 3307), api (8000), web nginx (8088); nginx chuyển tiếp `/api` và WebSocket | `docker-compose.yml`, `*/Dockerfile` |

## Kiểm thử
| Bộ | Kết quả |
|---|---|
| Backend pytest (SQLite tạm và artifact thật) | **9/9 đạt**: ma trận tương thích, đồng bộ (0 file lệch, 91 workload, 10 checkpoint), shape và scales checkpoint, quy tắc deadline 2019, tải 0,6, các API |
| Frontend vitest | **2/2 đạt**: đủ 5 mục menu, huy hiệu chế độ |
| Frontend build | Đạt (302 KB JS, gzip 96 KB) |
| Docker smoke test | `docker compose up` đủ 3 service; đồng bộ trong container cho 197/197 file OK, 91 workload, 10 checkpoint; `/api/health` = ok; web trả 200 |

## Hạn chế và việc dời lại
- **Cổng:** máy đã có dịch vụ khác chiếm 3306 và 8080, nên MySQL dùng 3307 và web dùng 8088.
- **Chưa có repo GitHub** (Q2), nên chưa có CI GitHub Actions. Git hiện chỉ ở máy cục bộ, chưa commit.
- **Playwright E2E** dời sang M3, khi đã có giao diện tương tác để test.
- **Đồng bộ registry** chạy thủ công (CLI hoặc `POST /api/artifacts/sync`), chưa tự chạy khi khởi động.

# Interactive Load Balancing Lab

Website mô phỏng cân bằng tải cho cụm backend không đồng nhất (3 server khác tốc độ). Lab chạy **đúng** simulator, checkpoint DDQN và Runtime Deadline Guard của source nghiên cứu [queue-state-observability](https://github.com/thacanh/queue-state-observability) (release v1.0.0). Lab không dùng kết quả dựng sẵn: mọi số liệu đều do SimCore chạy ra và được đối chiếu với kernel gốc.

Ba chế độ, gắn nhãn rõ trên giao diện:

| Chế độ | Ý nghĩa |
|---|---|
| **Benchmark Replay** | Xem lại kết quả đã lưu trong artifact của paper (không chạy lại) |
| **Verified Simulation** | Chạy đúng giao thức của paper (nguyên workload hoặc đoạn từ phút 0, tải ×1, không chèn request); kết quả được đối chiếu với kernel gốc và CSV của paper |
| **Interactive Simulation** | Chạy tùy biến (đổi tải, chèn request, đoạn bất kỳ); **không** tương đương số liệu paper |

Năm trang: **Tổng quan**, **Mô phỏng** (animation, Decision Inspector), **So sánh** (nhanh và trực quan), **Thực nghiệm** (Benchmark Explorer, Verified Simulation, tài nguyên), **Lịch sử** (chạy lại, xuất CSV, bản in).

## Yêu cầu
- Docker Desktop (Docker Compose v2)
- Git, Python 3.10 trở lên (chỉ để chạy script tải dữ liệu)
- Khoảng 2 GB đĩa trống (artifact khoảng 0,8 GB sau khi giải nén, cộng image Docker)

## Cài đặt và chạy
```bash
git clone https://github.com/LoiTD04/lb-lab.git && cd lb-lab
python scripts/setup_artifacts.py                      # clone source nghiên cứu @9912db6, tải 4 zip release v1.0.0, kiểm SHA256, giải nén
docker compose up -d --build                           # mysql (cổng 3307), api (8000), web (8088)
docker compose exec api python -m app.registry.sync    # lần đầu: kiểm checksum, nạp workload/checkpoint/kết quả benchmark (khoảng 1 phút)
```
Mở http://localhost:8088. Dữ liệu MySQL và log từng request nằm trong volume Docker, vẫn còn sau khi `docker compose down` hoặc khởi động lại máy. Lệnh `docker compose down -v` sẽ xóa cả volume, tức là xóa toàn bộ dữ liệu.

Nếu cổng 3307, 8000 hoặc 8088 đã bị chiếm, sửa phần `ports` trong `docker-compose.yml`. Nếu đổi cổng web, sửa cả `LAB_CORS_ORIGINS`.

## Cấu trúc thư mục
| Thư mục | Nội dung | Đưa vào git |
|---|---|---|
| `backend/` | FastAPI: API, SimCore (`app/engine`), phiên WebSocket (`app/session`), registry, Alembic | Có |
| `frontend/` | React + TypeScript: 5 trang; `e2e/` là test Playwright | Có |
| `scripts/` | `setup_artifacts.py` (tải, kiểm dữ liệu), `verify_scientific.py` (kiểm định toàn bộ ô V), `benchmark_perf.py` (đo hiệu năng) | Có |
| `docs/acceptance/` | Biên bản nghiệm thu từng milestone M0–M5 | Có |
| `docs/design/` | Thiết kế đã chốt ở M0 | Có |
| `docs/uml/` | Nguồn PlantUML (`src/`) và ảnh (`png/`) | Có |
| `docs/verification/` | Báo cáo kiểm định khoa học, hiệu năng, kết quả kiểm thử | Có |
| `docs/chuong5/` | Tư liệu cho Chương 5 của báo cáo (yêu cầu, use case, kiểm thử, ảnh màn hình) | Có |
| `upstream/queue-state-observability/` | Bản clone source nghiên cứu, **chỉ đọc** | Không |
| `artifacts/` | `raw/`: 4 zip + `SHA256SUMS.txt`; `v1.0.0/<tên zip>/`: đã giải nén | Không |
| `work/` | Output tạm (log kiểm định, ảnh E2E, báo cáo coverage) | Không |

## Chạy khi phát triển
Cần [uv](https://docs.astral.sh/uv/) (`pip install uv`, rồi dùng `uv` hoặc `python -m uv`) và Node.js 22 trở lên.
```bash
docker compose up -d mysql
cd backend && uv sync --group dev && .venv/Scripts/alembic upgrade head
.venv/Scripts/python -m app.registry.sync
.venv/Scripts/uvicorn app.main:app --reload             # http://localhost:8000/docs
cd ../frontend && npm install && npm run dev            # http://localhost:5173 (proxy /api sang 8000)
```
Trên Linux/macOS thay `.venv/Scripts/` bằng `.venv/bin/`.

## Kiểm thử và kiểm định
```bash
cd backend && .venv/Scripts/python -m pytest -q                          # unit + tích hợp (cần artifacts/ và upstream/)
.venv/Scripts/python -m pytest -q --cov=app --cov-report=term            # kèm đo coverage
LAB_FULL_EQUIVALENCE=1 .venv/Scripts/python -m pytest -q tests/test_engine_equivalence.py   # so kernel gốc trên toàn bộ workload
cd frontend && npm test                                                  # vitest
cd frontend && npx playwright test                                       # E2E trên stack Docker (http://localhost:8088), dùng Microsoft Edge có sẵn
backend/.venv/Scripts/python scripts/verify_scientific.py --workers 8    # mọi ô V × workload × seed (khoảng 1 giờ với 8 tiến trình)
backend/.venv/Scripts/python scripts/benchmark_perf.py                   # cần stack Docker đang chạy
```
Sau `docker compose up --build`, API cần khoảng 10 giây để khởi động lại. Đợi `curl localhost:8000/api/health` trả về OK rồi mới chạy E2E.

## Tài liệu
- Nghiệm thu từng milestone: [`docs/acceptance/`](docs/acceptance/)
- Kiểm định khoa học: [`docs/verification/kiem-dinh-khoa-hoc.md`](docs/verification/kiem-dinh-khoa-hoc.md)
- Hiệu năng: [`docs/verification/hieu-nang.md`](docs/verification/hieu-nang.md)
- UML: [`docs/uml/`](docs/uml/)
- Tư liệu Chương 5: [`docs/chuong5/`](docs/chuong5/)

## Nguồn và giấy phép
Xem [`NOTICE.md`](NOTICE.md).

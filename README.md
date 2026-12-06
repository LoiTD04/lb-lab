# Interactive Load Balancing Lab

Website mô phỏng cân bằng tải. Chạy simulator, checkpoint DDQN và Runtime Guard từ source nghiên cứu [queue-state-observability](https://github.com/thacanh/queue-state-observability).

Kế hoạch: [`../docs/ke-hoach-demo.md`](../docs/ke-hoach-demo.md).

## Cấu trúc thư mục
| Thư mục | Nội dung | Đưa vào git |
|---|---|---|
| `backend/` | FastAPI: API, engine mô phỏng (SimCore), registry, experiment | Có |
| `frontend/` | React + TypeScript: 5 trang giao diện | Có |
| `docs/` | Tài liệu kỹ thuật, báo cáo nghiệm thu từng milestone (`docs/acceptance/`) | Có |
| `scripts/` | Script tiện ích: tải và kiểm artifact, chạy kiểm định | Có |
| `upstream/queue-state-observability/` | Bản clone source nghiên cứu, **chỉ đọc**, không sửa | Không |
| `artifacts/raw/` | 4 file zip release v1.0.0 và `SHA256SUMS.txt` | Không |
| `artifacts/v1.0.0/<tên zip>/` | Nội dung đã giải nén | Không |
| `work/` | Output tạm khi chạy kiểm định (vd `work/m0/`) | Không |
| `.venv/` | Môi trường Python 3.13 | Không |

## Chạy bằng Docker
```bash
docker compose up -d --build                           # mysql (cổng 3307), api (8000), web (8088)
docker compose exec api python -m app.registry.sync    # kiểm checksum, nạp workload/checkpoint/kết quả benchmark (lần đầu, khoảng 1 phút)
```
Mở http://localhost:8088.

## Chạy khi phát triển
```bash
docker compose up -d mysql
cd backend && uv sync --group dev && .venv/Scripts/alembic upgrade head
.venv/Scripts/python -m app.registry.sync
.venv/Scripts/uvicorn app.main:app --reload             # http://localhost:8000/docs
cd ../frontend && npm install && npm run dev            # http://localhost:5173 (proxy /api sang 8000)
```

## Kiểm thử
```bash
cd backend && .venv/Scripts/python -m pytest -q         # cần artifacts/ và upstream/
LAB_FULL_EQUIVALENCE=1 .venv/Scripts/python -m pytest -q tests/test_engine_equivalence.py   # so với kernel gốc trên toàn bộ workload
cd frontend && npx playwright test                        # E2E trên stack Docker (http://localhost:8088), dùng Microsoft Edge có sẵn
cd frontend && npm test
```

## Môi trường nghiên cứu (M0)
- Python **3.13** (numba 0.61 chưa hỗ trợ 3.14). Tạo bằng `uv venv --python 3.13 .venv`.
- Cài thư viện của source gốc: `uv pip install --index-strategy unsafe-best-match -r upstream/queue-state-observability/requirements-level2.txt`.

## Nguồn và giấy phép
- Source nghiên cứu: MIT License, "The Queue Replay authors".
- Dữ liệu dẫn xuất từ Microsoft Azure Public Dataset (Azure Functions 2019, 2021): CC BY 4.0.

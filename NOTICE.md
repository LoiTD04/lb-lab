# Nguồn và giấy phép

## Source nghiên cứu
Lab dùng mã nguồn và artifact của [queue-state-observability](https://github.com/thacanh/queue-state-observability) (commit `9912db6`, release `v1.0.0`):
- Mã nguồn: **MIT License**, Copyright (c) 2026 The Queue Replay authors.
- `backend/vendor/` chứa phần mã của source gốc mà lab gọi trực tiếp, giữ nguyên nội dung. Kernel numba trong `backend/app/engine/kernels.py` được port từ source gốc và được kiểm là trùng từng request với kernel gốc (xem `docs/verification/kiem-dinh-khoa-hoc.md`).
- Checkpoint DDQN, workload tái dựng và kết quả benchmark được tải từ release v1.0.0 bằng `scripts/setup_artifacts.py`. Chúng **không** nằm trong repo này.

## Dữ liệu workload
Workload trong release là dữ liệu dẫn xuất (tái dựng hoặc chọn lọc, biến đổi) từ **Microsoft Azure Public Dataset**, phân phối theo giấy phép [CC BY 4.0](https://github.com/Azure/AzurePublicDataset/blob/master/LICENSE):
- Microsoft Azure Functions Trace 2019: Shahrad et al., *Serverless in the Wild: Characterizing and Optimizing the Serverless Workload at a Large Cloud Provider*, USENIX ATC 2020. Dùng arrival và service demand tái dựng từ dữ liệu tổng hợp đã công bố.
- Microsoft Azure Functions Invocation Trace 2021: Zhang et al., *Faster and Cheaper Serverless Computing on Harvested Resources*, SOSP 2021. Dùng các cửa sổ invocation đã chọn và biến đổi.

Khi tái sử dụng dữ liệu dẫn xuất, cần giữ ghi nhận Microsoft, thông báo giấy phép và mô tả các phép biến đổi.

## Thư viện
Các thư viện mã nguồn mở được cài qua `backend/pyproject.toml` (`uv.lock`) và `frontend/package.json` (`package-lock.json`), mỗi thư viện theo giấy phép riêng. Gồm: FastAPI, SQLAlchemy, Alembic, NumPy, SciPy, pandas, numba, PyTorch, React, Vite, Tailwind CSS, TanStack Query, Apache ECharts, Playwright.

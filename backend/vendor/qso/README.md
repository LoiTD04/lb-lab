# Kernel gốc (vendored)

Bản copy **nguyên vẹn, không sửa** của một số file trong [thacanh/queue-state-observability](https://github.com/thacanh/queue-state-observability).

- Commit: `9912db6a0bfc74291f997a68dcba0a839d040a58` (27/11/2026)
- Thư mục nguồn: `src/baseline/`
- Giấy phép: MIT (xem `LICENSE`)

| File | Dùng để |
|---|---|
| `routing_simulator.py` | `replay`, `decide`, `estimated_calendar`, `survival`: kernel tham chiếu cho test tương đương của SimCore |
| `simulation_baselines.py` | `_eval_heuristic` (WRR, LeastWork), hằng số `SPEED`, `WORKERS` |
| `deadline_guard.py` | `_guard_service_bank`: dựng demand bank từ dữ liệu train |
| `replay_io.py` | `results`: công thức tính chỉ số, dùng để đối chiếu |
| `crossed_router.py` | `crossed_kernel`: bản replay tách quan sát router và guard (OO/OE/EO/EE), tham chiếu cho test |

Không import các file này trong đường chạy chính của demo. Chúng chỉ là chuẩn tham chiếu khi kiểm thử và chạy batch Verified.

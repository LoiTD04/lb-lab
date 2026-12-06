# Nghiệm thu M0: Research Audit và Design Lock

*06/12/2026 · Trạng thái: **xong, chờ user duyệt các mục (đề xuất)***

## Đã làm
| Việc | Kết quả | Tài liệu |
|---|---|---|
| Tải source và release vào `lb-lab/` | Commit `9912db6`; 4 zip khớp SHA256; giải nén vào `artifacts/v1.0.0/` | [README](../../README.md) |
| Môi trường | Python 3.13.18 trong `.venv`; thư viện đúng `requirements-level2.txt` | M0-01 |
| Verify, smoke | 658 file khớp; 8/8 test đạt | M0-01 |
| Tái lập Transfer 2021 | 40/40 dòng khớp tuyệt đối | M0-01 |
| Tái lập Temporal d12–14 | 524/600 khớp tuyệt đối; tổng hợp trùng | M0-01 |
| Tái lập Crossed | 369/450 khớp tuyệt đối; tổng hợp trùng | M0-01 |
| Tái lập d08–09 (guard, fine-tune) | 2164/2360 khớp tuyệt đối; tổng hợp trùng; không cần dữ liệu thô | M0-01 |
| Phân tích chênh lệch | Ổn định trên máy này (Windows = Linux, không đổi theo phiên bản thư viện). Chênh lệch đến từ sai số float32 trên CPU khác | M0-01 |
| Ma trận tương thích, quy tắc dữ liệu, sự kiện, DB | Hoàn thành | [M0-02](../design/M0-02-design-lock.md) |

## Kiểm thử và bằng chứng
- Log và output: `work/m0/` (temporal, crossed, transfer, d0809; các thí nghiệm phụ trong `experiments/`).
- Script tái lập được: `scripts/m0/replay_one_case.py`, `replay_d0809.py`, `inspect_workloads.py`.

## Hạn chế
- Khoảng 8–17% dòng (chỉ ở các arm có DDQN) lệch nhẹ so với số lưu trữ, do môi trường số học. Không khắc phục được trên CPU này.
- WRR và LeastWork không có số tham chiếu từng trace.
- Các đoạn Azure 2021 ngày 9–13 không có trong release, nên demo chỉ có 2 đoạn reserved.

## Cần user duyệt
1. Chuẩn **Verified** (M0-01, mục "Hệ quả").
2. Quy tắc request chèn vào và co giãn tải (M0-02, mục 2–3).
3. Ma trận tương thích (M0-02, mục 4). Riêng LeastWork/WRR/RR **chỉ có chế độ Oracle**.
4. Sang **M1**: dựng khung repo, FastAPI, React, MySQL, Docker trong `lb-lab/`. Repo GitHub private (Q2) chỉ cần khi push; trước đó mọi thứ để trong git cục bộ.

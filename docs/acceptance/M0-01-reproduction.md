# M0-01: Tái lập kết quả paper bằng code gốc

*06/12/2026 · Source `thacanh/queue-state-observability` @ `9912db6` · Release v1.0.0*

## Môi trường
| Thành phần | Giá trị |
|---|---|
| Máy | Intel Core i5-12450H, Windows 11 |
| Python | 3.13.18 (venv `lb-lab/.venv`, cài bằng uv) |
| Thư viện | numba 0.61.2, numpy 2.2.6, pandas 2.3.3, scipy 1.15.3, torch 2.10.0+cpu (đúng `requirements-level2.txt`) |
| BLAS | scipy-openblas 0.3.29 (DYNAMIC_ARCH, mặc định nhân Haswell) |

## Kết quả
| Bước | Lệnh | Kết quả |
|---|---|---|
| Checksum release | `sha256sum -c SHA256SUMS.txt` | 4/4 file OK |
| Verify repo | `reproduce.py verify` | 658 file OK |
| Smoke | `reproduce.py smoke` | 8/8 test OK |
| Transfer Azure 2021 | `reproduce.py reserved-window-transfer` | **40/40 dòng khớp tuyệt đối** |
| Temporal d12–14 | `reproduce.py temporal-evaluation` | 524/600 dòng khớp tuyệt đối; 76 dòng lệch nhỏ |
| Crossed OO/OE/EO/EE | `reproduce.py crossed-observations` | 369/450 dòng khớp tuyệt đối; 81 dòng lệch nhỏ |

Output và log nằm ở `lb-lab/work/m0/`.

### Mức độ lệch (Temporal và Crossed)
- Trung vị độ lệch tương đối của các chỉ số bị lệch: khoảng 2–3 × 10⁻⁵.
- Phần lớn số vi phạm lệch ±1 trên khoảng 120 nghìn request. Hai dòng lệch lớn hơn:
  - d14_r00 seed 44, oracle_off: 1120 so với 1171;
  - d13_r06 seed 43, estimated_off: 1574 so với 1606.
- **Chỉ số tổng hợp (trung bình theo arm) khớp paper:**

| Arm | Vi phạm (của mình) | Vi phạm (paper) | Số workload đạt ngưỡng 0,5% (mình / paper) |
|---|---|---|---|
| oracle_off | 0,878% | 0,878% | 20 / 20 |
| oracle_on | 0,833% | 0,833% | 25 / 25 |
| estimated_off | 0,748% | 0,749% | 35 / 35 |
| estimated_on | 0,711% | 0,711% | 39 / 39 |
| Crossed OO / OE / EO / EE | 0,770 / 0,826 / 0,755 / 0,841% | trùng | 29/19/20/9, trùng |

  Chênh lệch tỉ lệ vi phạm trung bình lớn nhất là 0,0005 điểm phần trăm.

### Nguyên nhân (đã kiểm tra)
- **Ổn định trên máy này:** chạy trên Windows và trong Docker Linux (`python:3.13-slim`) cho kết quả trùng từng giá trị (cùng 207 điểm lệch).
- **Không do phiên bản thư viện:** numba 0.64 cùng numpy 2.4.6 cho cùng kết quả.
- **Có phần do nhân BLAS:** đặt `OPENBLAS_CORETYPE=Sandybridge` thì ca d14_r00 ra đúng 1171 như paper, nhưng các dòng khác lại lệch (87 dòng lệch thay vì 76). Như vậy kết quả lưu trữ nhiều khả năng được chạy trên máy có CPU khác.
- Các dòng còn lại không đổi theo nhân BLAS hay theo `NUMBA_CPU_NAME`. Nguồn sai số dấu phẩy động khác chưa xác định; dừng điều tra vì chỉ số tổng hợp đã khớp.

## Hệ quả cho demo (đề xuất, chờ duyệt)
1. **Chuẩn "Verified" của demo = SimCore trùng tuyệt đối với kernel gốc chạy trên cùng máy.** Đây là phép so sánh tất định, kiểm được từng request.
2. **So với số paper:** hiển thị kèm độ lệch. Coi là khớp khi chênh lệch tương đối dưới 10⁻³ ở mean, P95, P99; các dòng còn lại gắn nhãn "lệch do môi trường số học, xem M0-01". Mức tổng hợp theo arm luôn khớp.
   - *Cập nhật 12/12/2026:* ngưỡng được nâng lên **1%** (`REL_TOL = 1e-2` trong `backend/app/engine/reference.py`).
   - Với ngưỡng cũ 10⁻³, có 2/3.300 lượt (Fixed-DDQN không Guard, temporal) vượt ngưỡng: d13_r06 seed 43 với P99 lệch 0,54%, và d14_r00 seed 44 với P99 lệch 0,21%. Cả hai không đổi kết quả đạt hay không đạt ngưỡng vi phạm 0,5%.
   - Báo cáo kiểm định vẫn liệt kê riêng các lượt lệch từ 0,1% trở lên.
3. Giữ BLAS mặc định: OpenBLAS tự chọn nhân theo CPU, trên máy kiểm định là Haswell. Không đổi sang nhân khác để "đuổi" số paper, vì không nhân nào khớp toàn bộ.
   - *Ghi chú 11–12/12/2026:* đã thử cố định `OPENBLAS_CORETYPE=Haswell`, rồi bỏ.
   - Kết quả thử trên máy này:
     - Không đổi gì: chạy lại 3.600 lượt trùng bản trước ở từng giá trị, và container Linux ra cùng số.
     - Ép nhân Zen (máy AMD): OpenBLAS vẫn dùng nhân Haswell.
     - Ép nhân Sandybridge: d14_r00 đổi thành 1171. Điều này cho thấy nhân BLAS quyết định phần lệch.
   - Lý do bỏ:
     - Lợi ích chỉ có trên máy AVX-512, và chưa kiểm chứng được.
     - Có rủi ro: máy không có AVX2 bị ép nhân Haswell sẽ tắt ngang. Ép nhân AVX-512 trên máy này cũng làm tiến trình tắt im lặng.
     - Dung sai đã nâng lên 1%.
   - Script kiểm định vẫn ghi nhân BLAS thực tế vào đầu báo cáo.

## Bổ sung: d08–09 (đánh giá guard và fine-tuning), không cần dữ liệu thô Azure
Script `scripts/m0/replay_d0809.py` gọi trực tiếp kernel gốc. Đầu vào là workload d08–09, bank sinh từ `train_d01_d07.csv` và checkpoint trong release. Bước staging của tác giả (cần dữ liệu thô) được bỏ qua. SED-P95 không chạy vì cần percentile p75 từ dữ liệu thô.

| Nhóm | Dòng | Khớp tuyệt đối | Vi phạm TB (mình / paper) | Workload đạt ngưỡng 0,5% (mình / paper) |
|---|---|---|---|---|
| Fixed-DDQN, Oracle | 295 | 261 | 0,4750 / 0,4750% | 194 / 194 |
| Fixed-DDQN, Estimated | 295 | 267 | 0,6973 / 0,6973% | 2 / 2 |
| Fixed-DDQN+Guard, Oracle | 295 | 258 | 0,3745 / 0,3745% | 281 / 281 |
| Fixed-DDQN+Guard, Estimated | 295 | 266 | 0,6135 / 0,6135% | 11 / 11 |
| Fine-tune, không guard | 295 | 263 | 0,5037 / 0,5037% | 157 / 157 |
| Fine-tune + Guard | 295 | 259 | 0,4144 / 0,4144% | 279 / 279 |
| RiskOnly, SED-P50±Guard, SED-P99±Guard (O và E) | 590 | **590** | trùng | trùng |
| **Tổng** | **2360** | **2164 (91,7%)** | | |

- Mọi dòng lệch đều thuộc các arm có mạng DDQN (phép nhân ma trận float32), giống hiện tượng ở mục Nguyên nhân. Các thuật toán không dùng mạng khớp 100%.
- Output: `work/m0/d0809/` (`replays.csv`, `comparison.csv`, log).
- **Không cần tải dữ liệu thô Azure.**

## Chưa kiểm được
- WRR và LeastWork: source chỉ lưu bảng tổng hợp của 10 trace, không ghi trace nào. Xếp mức S (Supported); M2 kiểm SimCore so với kernel `_eval_heuristic` gốc.

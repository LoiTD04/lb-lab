"""Interactive Load Balancing Lab - backend.

Ép thư viện số học chạy 1 luồng (giống source nghiên cứu) để kết quả tất định.
Phải đặt trước khi numpy/torch được import.
"""
import os

for _var in ("OPENBLAS_NUM_THREADS", "OMP_NUM_THREADS", "MKL_NUM_THREADS", "NUMBA_NUM_THREADS"):
    os.environ.setdefault(_var, "1")

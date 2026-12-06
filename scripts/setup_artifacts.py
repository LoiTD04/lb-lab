"""Chuẩn bị dữ liệu cho lab: clone source nghiên cứu và tải artifact release v1.0.0, kiểm SHA256, giải nén.

Chỉ dùng thư viện chuẩn, chạy được với mọi Python 3.10+ (không cần venv):
    python scripts/setup_artifacts.py            # tải những gì còn thiếu
    python scripts/setup_artifacts.py --verify   # chỉ kiểm checksum các file đã có

Kết quả:
    upstream/queue-state-observability/          source gốc, đúng commit đã kiểm ở M0
    artifacts/raw/*.zip, SHA256SUMS.txt          file release
    artifacts/v1.0.0/<tên zip>/                  nội dung đã giải nén
"""
import argparse
import hashlib
import shutil
import subprocess
import sys
import urllib.request
import zipfile
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
REPO = "https://github.com/thacanh/queue-state-observability.git"
COMMIT = "9912db6"
RELEASE = "v1.0.0"
BASE = f"https://github.com/thacanh/queue-state-observability/releases/download/{RELEASE}"
ZIPS = ["checkpoints", "diagnostic-replay-inputs", "reconstructed-workloads", "temporal-replay-inputs"]
# Checksum đã ghi lại ở M0 (docs/acceptance/M0-01-reproduction.md); dùng để phát hiện release bị thay đổi
EXPECTED = {
    "checkpoints.zip": "2548532daba016c1ed7b2df2048f33ee778da77f9e0306c06c744fed238ca2a7",
    "diagnostic-replay-inputs.zip": "1bb4b828ca46e8d8075244073ec8e0fe54d80ab6adc80998a18abdac738504f5",
    "reconstructed-workloads.zip": "ca0a6a4ee7675c983c9c27ec2d4000709bf6690cadccebcc94dd629729ffcbf5",
    "temporal-replay-inputs.zip": "c9d824b9fb67fdac97fe8952caa10e8b1b66a4f52686d8a9793c7ddabe3c5923",
}


def sha256(p: Path) -> str:
    h = hashlib.sha256()
    with p.open("rb") as f:
        for chunk in iter(lambda: f.read(1 << 20), b""):
            h.update(chunk)
    return h.hexdigest()


def download(url: str, dest: Path) -> None:
    tmp = dest.with_suffix(dest.suffix + ".part")
    print(f"  tải {url}")
    with urllib.request.urlopen(url) as r, tmp.open("wb") as f:
        total = int(r.headers.get("Content-Length") or 0)
        done = 0
        while chunk := r.read(1 << 20):
            f.write(chunk)
            done += len(chunk)
            if total:
                print(f"\r    {done / total:6.1%} của {total / 1e6:.0f} MB", end="", flush=True)
    print()
    tmp.replace(dest)


def upstream() -> None:
    dest = ROOT / "upstream" / "queue-state-observability"
    if dest.is_dir():
        head = subprocess.run(["git", "-C", str(dest), "rev-parse", "--short=7", "HEAD"], capture_output=True, text=True)
        print(f"[source] đã có, HEAD {head.stdout.strip() or '?'}")
        return
    print(f"[source] clone {REPO} @ {COMMIT}")
    dest.parent.mkdir(parents=True, exist_ok=True)
    subprocess.run(["git", "clone", REPO, str(dest)], check=True)
    subprocess.run(["git", "-C", str(dest), "checkout", "--quiet", COMMIT], check=True)


def artifacts(verify_only: bool) -> bool:
    raw = ROOT / "artifacts" / "raw"
    raw.mkdir(parents=True, exist_ok=True)
    ok = True
    if not verify_only and not (raw / "SHA256SUMS.txt").exists():
        download(f"{BASE}/SHA256SUMS.txt", raw / "SHA256SUMS.txt")
    for name in ZIPS:
        z = raw / f"{name}.zip"
        if not z.exists():
            if verify_only:
                print(f"[artifact] THIẾU {z.name}")
                ok = False
                continue
            download(f"{BASE}/{z.name}", z)
        digest = sha256(z)
        good = digest == EXPECTED[z.name]
        print(f"[artifact] {z.name}: {'khớp SHA256' if good else 'SAI SHA256 ' + digest}")
        ok &= good
        out = ROOT / "artifacts" / RELEASE / name
        if good and not verify_only and not out.is_dir():
            print(f"  giải nén vào {out.relative_to(ROOT)}")
            tmp = out.with_name(name + ".tmp")
            shutil.rmtree(tmp, ignore_errors=True)
            with zipfile.ZipFile(z) as zf:
                zf.extractall(tmp)
            tmp.replace(out)
    return ok


def main() -> int:
    if hasattr(sys.stdout, "reconfigure"):  # console Windows mặc định cp1252
        sys.stdout.reconfigure(encoding="utf-8", errors="replace")
    ap = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    ap.add_argument("--verify", action="store_true", help="chỉ kiểm checksum, không tải")
    args = ap.parse_args()
    if not args.verify:
        upstream()
    ok = artifacts(args.verify)
    print("Xong." if ok else "Có lỗi checksum hoặc thiếu file, xem ở trên.")
    return 0 if ok else 1


if __name__ == "__main__":
    sys.exit(main())

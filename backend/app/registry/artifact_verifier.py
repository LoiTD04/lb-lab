"""Kiểm SHA256 của release và từng file đã giải nén.

Giá trị chuẩn lấy từ chính source nghiên cứu:
  - artifacts/raw/SHA256SUMS.txt                                   (4 file zip)
  - configs/release_assets.json -> members                         (temporal, diagnostic)
  - configs/finetuning_comparison/ASSET_SHA256_MANIFEST.json       (checkpoints, workloads)
"""
import hashlib
import json
from dataclasses import dataclass
from pathlib import Path


@dataclass
class FileCheck:
    path: str            # tương đối so với artifacts/
    bytes: int
    sha256_actual: str
    sha256_expected: str | None
    reference: str

    @property
    def status(self) -> str:
        if self.sha256_expected is None:
            return "no_reference"
        return "ok" if self.sha256_expected == self.sha256_actual else "mismatch"


def sha256_file(path: Path) -> str:
    with path.open("rb") as f:
        return hashlib.file_digest(f, "sha256").hexdigest()


def expected_hashes(upstream: Path, raw_dir: Path) -> dict[str, tuple[str, str]]:
    """Trả về {đường dẫn tương đối trong artifacts/: (sha256, nguồn)}."""
    out: dict[str, tuple[str, str]] = {}
    sums = raw_dir / "SHA256SUMS.txt"
    if sums.is_file():
        for line in sums.read_text(encoding="utf-8").splitlines():
            if line.strip():
                sha, name = line.split()
                out[f"raw/{name}"] = (sha, "SHA256SUMS.txt")
    release = json.loads((upstream / "configs/release_assets.json").read_text(encoding="utf-8"))
    for zip_name, info in release.items():
        for member, sha in (info.get("members") or {}).items():
            out[f"{{release}}/{Path(zip_name).stem}/{member}"] = (sha, "release_assets.json")
    assets = json.loads((upstream / "configs/finetuning_comparison/ASSET_SHA256_MANIFEST.json").read_text(encoding="utf-8"))
    for zip_name, info in assets["assets"].items():
        for member, meta in (info.get("files") or {}).items():
            out.setdefault(f"{{release}}/{Path(zip_name).stem}/{member}", (meta["sha256"], "ASSET_SHA256_MANIFEST.json"))
    return out


def verify_release(artifacts_dir: Path, release: str, upstream: Path) -> list[FileCheck]:
    expected = {k.replace("{release}", release): v for k, v in expected_hashes(upstream, artifacts_dir / "raw").items()}
    checks: list[FileCheck] = []
    roots = [artifacts_dir / "raw", artifacts_dir / release]
    for root in roots:
        if not root.is_dir():
            continue
        for path in sorted(p for p in root.rglob("*") if p.is_file()):
            rel = path.relative_to(artifacts_dir).as_posix()
            if rel.endswith("SHA256SUMS.txt"):
                continue
            sha, ref = expected.get(rel, (None, "none"))
            checks.append(FileCheck(rel, path.stat().st_size, sha256_file(path), sha, ref))
    return checks

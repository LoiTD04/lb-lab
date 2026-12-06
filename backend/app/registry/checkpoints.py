"""Checkpoint DDQN trong checkpoints.zip.

  oracle_l2     Fixed-penalty DDQN, train với Oracle State, lambda = 2 (kết quả chính của paper)
  estimated_ft  Bản fine-tune trên Estimated State
"""
from dataclasses import dataclass
from pathlib import Path

import numpy as np

FAMILIES = {
    "oracle_l2": "checkpoints/outputs/shield_verified/inputs/fixed_seed{seed}_lambda2_*/final.pt",
    "estimated_ft": "checkpoints/revision/reference/checkpoints/seed-{seed}-*/final.pt",
}
SEEDS = (42, 43, 44, 45, 46)
SCALE_KEYS = ("p50", "p99", "unc", "ia", "res")
LAYER_KEYS = ("0.weight", "0.bias", "2.weight", "2.bias", "4.weight", "4.bias")
EXPECTED_SHAPES = ((256, 22), (256,), (256, 256), (256,), (3, 256), (3,))


@dataclass
class CheckpointFile:
    family: str
    seed: int
    path: Path


@dataclass
class LoadedModel:
    scales: np.ndarray                 # 5 hệ số chuẩn hóa feature, đúng thứ tự kernel gốc
    weights: tuple[np.ndarray, ...]    # (w0, b0, w1, b1, w2, b2) float32
    scales_dict: dict


def discover(release_dir: Path) -> list[CheckpointFile]:
    found = []
    for family, pattern in FAMILIES.items():
        for seed in SEEDS:
            matches = sorted(release_dir.glob(pattern.format(seed=seed)))
            if len(matches) == 1:
                found.append(CheckpointFile(family, seed, matches[0]))
    return found


def load(path: Path) -> LoadedModel:
    import torch

    ck = torch.load(path, map_location="cpu", weights_only=True)
    weights = tuple(np.ascontiguousarray(ck["model"]["net." + k].numpy(), dtype=np.float32) for k in LAYER_KEYS)
    shapes = tuple(w.shape for w in weights)
    if shapes != EXPECTED_SHAPES:
        raise ValueError(f"Checkpoint {path} có shape {shapes}, cần {EXPECTED_SHAPES}")
    scales_dict = {k: float(v) for k, v in ck["scales"].items()}
    return LoadedModel(np.array([scales_dict[k] for k in SCALE_KEYS]), weights, scales_dict)

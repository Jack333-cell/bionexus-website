"""BioNexus DNA sequence classifiers: a compact convolutional network on one-hot DNA.

Architecture (≈ 0.3 M parameters): 3 × [Conv1d → BatchNorm → ReLU → MaxPool] with 64/96/128 filters
(kernel 15/9/5), global max + mean pooling, dropout, linear layer. Reverse-complement averaging at
prediction time. Weights are stored as safetensors.
"""
from __future__ import annotations

import json
import os
import re

import numpy as np
import torch
from torch import nn

MODELS = os.path.join(os.path.dirname(__file__), "..", "models")
LUT = np.full(256, 4, dtype=np.int64)
for i, b in enumerate("ACGT"):
    LUT[ord(b)] = LUT[ord(b.lower())] = i


def one_hot(seqs: list[str], length: int) -> torch.Tensor:
    x = np.zeros((len(seqs), 4, length), dtype=np.float32)
    for i, s in enumerate(seqs):
        s = s[:length]
        idx = LUT[np.frombuffer(s.encode("ascii", "replace"), dtype=np.uint8)]
        pos = np.arange(len(idx))
        ok = idx < 4
        x[i, idx[ok], pos[ok]] = 1.0
        x[i, :, pos[~ok]] = 0.25  # N or other: uniform
    return torch.from_numpy(x)


def revcomp(x: torch.Tensor) -> torch.Tensor:
    return torch.flip(x, dims=[1, 2])  # A<->T, C<->G by channel flip, and reverse positions


class DnaCnn(nn.Module):
    def __init__(self, n_classes: int):
        super().__init__()
        def block(i, o, k):
            return nn.Sequential(nn.Conv1d(i, o, k, padding=k // 2), nn.BatchNorm1d(o), nn.ReLU(), nn.MaxPool1d(2))
        self.conv = nn.Sequential(block(4, 64, 15), block(64, 96, 9), block(96, 128, 5))
        self.drop = nn.Dropout(0.3)
        self.fc = nn.Linear(256, n_classes)

    def forward(self, x):
        h = self.conv(x)
        h = torch.cat([h.amax(dim=2), h.mean(dim=2)], dim=1)
        return self.fc(self.drop(h))


class DnaClassifier:
    def __init__(self, name: str):
        from safetensors.torch import load_file
        meta = json.load(open(os.path.join(MODELS, f"{name}.json")))
        self.meta = meta
        self.length, self.classes = meta["length"], meta["classes"]
        self.net = DnaCnn(len(self.classes))
        self.net.load_state_dict(load_file(os.path.join(MODELS, f"{name}.safetensors")))
        self.net.eval()

    @torch.no_grad()
    def predict(self, seqs: list[str]) -> np.ndarray:
        x = one_hot([re.sub(r"[^ACGTNacgtn]", "N", s) for s in seqs], self.length)
        p = (torch.softmax(self.net(x), 1) + torch.softmax(self.net(revcomp(x)), 1)) / 2
        return p.numpy()

    def scan(self, seq: str, step: int = 25) -> list[dict]:
        """Slide a window along a longer sequence; returns the class probabilities per window."""
        L = self.length
        seq = re.sub(r"[^ACGTN]", "N", seq.upper())
        if len(seq) <= L:
            starts = [0]
        else:
            starts = list(range(0, len(seq) - L + 1, step))
            if starts[-1] != len(seq) - L:
                starts.append(len(seq) - L)
        out = []
        for i in range(0, len(starts), 256):
            batch = starts[i:i + 256]
            p = self.predict([seq[s:s + L] for s in batch])
            for s, row in zip(batch, p):
                out.append({"start": s + 1, "end": min(s + L, len(seq)), **{c: round(float(v), 4) for c, v in zip(self.classes, row)}})
        return out

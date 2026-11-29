"""Fair-use limits for the BioNexus API (sliding one-hour window, in memory).

Visitors are keyed by a one-way hash of their IP address; raw IPs are never stored.
On serverless hosting each warm instance keeps its own counters, so limits are
best-effort protection for the free AI/NCBI allowances, not a hard quota.
"""
from __future__ import annotations

import hashlib
import os
import threading
import time
from collections import defaultdict, deque

WINDOW = 3600
_lock = threading.Lock()
_hits: dict[str, deque] = defaultdict(deque)


def _limit(name: str, default: int) -> int:
    try:
        return int(os.getenv(name, default))
    except ValueError:
        return default


class LimitReached(RuntimeError):
    def __init__(self, message: str, retry_after: int):
        super().__init__(message)
        self.retry_after = retry_after


def visitor_key(ip: str | None) -> str:
    return hashlib.sha256(f"bionexus:{ip or 'unknown'}".encode()).hexdigest()[:16]


def _prune(q: deque, now: float) -> None:
    while q and now - q[0] >= WINDOW:
        q.popleft()


def consume(kind: str, visitor: str, now: float | None = None) -> int:
    """Record one request; return remaining quota or raise LimitReached."""
    now = time.time() if now is None else now
    per = _limit("AI_LIMIT_PER_HOUR", 20) if kind == "ai" else _limit("NCBI_LIMIT_PER_HOUR", 60)
    with _lock:
        q = _hits[f"{kind}:{visitor}"]
        _prune(q, now)
        if len(q) >= per:
            wait = max(60, int(WINDOW - (now - q[0])) + 1)
            label = "AI requests" if kind == "ai" else "database searches"
            raise LimitReached(
                f"You've reached the beta limit of {per} {label} per hour. Please try again in about "
                f"{max(1, wait // 60)} minutes. Computed analyses keep working.", wait)
        if kind == "ai":
            g = _hits["ai:__global__"]
            _prune(g, now)
            if len(g) >= _limit("AI_GLOBAL_PER_HOUR", 300):
                raise LimitReached("BioNexus is very busy and the free AI allowance for this hour is used up. "
                                   "Please try again later — computed analyses still work.", 600)
            g.append(now)
        q.append(now)
        return per - len(q)


def remaining(kind: str, visitor: str) -> int:
    now = time.time()
    per = _limit("AI_LIMIT_PER_HOUR", 20) if kind == "ai" else _limit("NCBI_LIMIT_PER_HOUR", 60)
    with _lock:
        q = _hits[f"{kind}:{visitor}"]
        _prune(q, now)
        return max(0, per - len(q))

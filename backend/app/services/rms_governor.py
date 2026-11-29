"""RMS Waveform Toggle R3 -- the resource governor of the RMS display (process-local, no infrastructure).

One uvicorn process serves everything (design 4.1), its 40 request threads are shared by every endpoint, and the DEV VPS has 2 vCPU,
about 3.8 GiB, no swap and no container limits while hosting other applications. The governor therefore protects the process from the
RMS display's own work: it never lets the RMS (or the eligibility checks that precede it) take more than a small, configured share.

What it limits (all values from `app.config.RmsDisplayLimits`)
-------------------------------------------------------------
* **In-flight requests** -- RMS requests (waiters included) and eligibility requests are counted separately; one more than the limit is
  refused at once with `RmsBusyError` (HTTP 503 `rms_busy`), so waiting never occupies more than a few request threads.
* **Compute slots** -- how many RMS computations run at once (initially one: the irregular path is a Python loop, and the host has
  two vCPU).
* **One aggregate transient-memory budget** -- every computation, every eligibility step run and every result still held by a request
  after eviction reserves its ESTIMATED bytes first (`bytes_per_sample x samples`), waiting at most the queue timeout. A reservation that
  could never fit, or a record above any admissible size, is refused as `RmsTooLargeError` (HTTP 422 `rms_too_large`) BEFORE any
  expensive work (owner decision D4: refuse, never chunk).
* **Release on every path** -- reservations, slots and in-flight counts are released in `finally` blocks and are idempotent.

Admission estimates are never an underestimate (the owner's requirement). The engine chooses its uniform (cumulative-sum) or irregular
(Python loop) path from the spacing of `time` with `np.allclose(diffs, median, rtol=1e-6, atol=1e-12)`. `classify_spacing` decides
without a median and without any array larger than one block, and it is deliberately one-sided: it says UNIFORM only when every spacing is
within 2e-7 of the smallest (which implies the engine's test passes), IRREGULAR only when the spread is beyond twice the engine's
tolerance (which implies the engine's test fails), and AMBIGUOUS otherwise -- and an ambiguous record is charged the dearer uniform
estimate AND held to the irregular sample cap. So the estimate can only be too high, never too low.
"""

from __future__ import annotations

import threading
import time
from contextlib import contextmanager
from dataclasses import dataclass
from enum import StrEnum

import numpy as np

from app.config import RmsDisplayLimits
from app.services.errors import RmsBusyError, RmsTooLargeError

#: A retained RMS series is float64.
SAMPLE_BYTES = 8
#: Spacing is examined in blocks this long, so the check never allocates more than one block's worth.
_BLOCK = 1 << 16

#: The engine's own uniformity test (`evaluate_rms`): |d - median| <= ATOL + RTOL * |median| for every spacing d.
_ENGINE_RTOL = 1e-6
_ENGINE_ATOL = 1e-12
#: UNIFORM only when the whole spread is at most this fraction of the smallest spacing (implies the engine's test).
_STRICT_UNIFORM_SPREAD = 2e-7
_RETRY_AFTER_S = 5


class Spacing(StrEnum):
    UNIFORM = "uniform"
    IRREGULAR = "irregular"
    AMBIGUOUS = "ambiguous"


def classify_spacing(time_values: np.ndarray) -> Spacing:
    """One-sided classification of the sample spacing (see the module docstring). Memory: one block."""
    n = time_values.shape[0]
    if n < 3:
        return Spacing.UNIFORM                      # nothing to loop over; the estimate is irrelevant at this size
    lo, hi = np.inf, -np.inf
    for start in range(0, n - 1, _BLOCK):
        spacing = np.diff(time_values[start:start + _BLOCK + 1])
        if not np.isfinite(spacing).all():
            return Spacing.AMBIGUOUS
        lo, hi = min(lo, float(spacing.min())), max(hi, float(spacing.max()))
    if lo <= 0.0:
        return Spacing.AMBIGUOUS
    spread = hi - lo
    if spread <= _STRICT_UNIFORM_SPREAD * lo:
        return Spacing.UNIFORM
    if spread > 2.0 * (_ENGINE_ATOL + _ENGINE_RTOL * hi):
        return Spacing.IRREGULAR
    return Spacing.AMBIGUOUS


@dataclass(frozen=True, slots=True)
class Admission:
    """What one RMS computation is charged. `reserve_bytes` covers the whole transient allocation of the real path (inputs are views and
    are not charged); `retained_bytes` is what stays if the result is kept."""

    spacing: Spacing
    samples: int
    reserve_bytes: int
    retained_bytes: int


def refuse_if_oversize(samples: int, limits: RmsDisplayLimits) -> None:
    """The size gate: more samples than the largest cacheable entry can never be admitted. Reads no sample."""
    if samples * SAMPLE_BYTES > limits.max_entry_bytes:
        raise RmsTooLargeError(
            f"This channel has {samples:,} samples; the largest RMS series that can be kept is {limits.max_entry_bytes // SAMPLE_BYTES:,}.")


def assess_admission(time_values: np.ndarray, limits: RmsDisplayLimits) -> Admission:
    """Refuse (`RmsTooLargeError`) what can never be admitted; otherwise the charge. Cheapest tests first: the size test reads no sample."""
    n = int(time_values.shape[0])
    retained = n * SAMPLE_BYTES
    refuse_if_oversize(n, limits)
    spacing = classify_spacing(time_values)
    if spacing is not Spacing.UNIFORM and n > limits.max_irregular_samples:
        raise RmsTooLargeError(
            f"This channel's sample spacing is not uniform and it has {n:,} samples; the largest such record is "
            f"{limits.max_irregular_samples:,}.")
    if spacing is Spacing.UNIFORM:
        per_sample = limits.uniform_bytes_per_sample
    elif spacing is Spacing.IRREGULAR:
        per_sample = limits.irregular_bytes_per_sample
    else:                                                         # AMBIGUOUS: the dearer of the two paths
        per_sample = max(limits.uniform_bytes_per_sample, limits.irregular_bytes_per_sample)
    reserve = per_sample * n
    if reserve > limits.transient_budget_bytes:
        raise RmsTooLargeError(
            f"The RMS of {n:,} samples needs about {reserve // (1024 * 1024)} MiB of working memory; the limit is "
            f"{limits.transient_budget_mb} MiB.")
    return Admission(spacing, n, reserve, retained)


def within_capacity(time_values: np.ndarray, limits: RmsDisplayLimits) -> bool:
    """True when `assess_admission` would admit the record (the eligibility checks use the SAME answer, so they never offer an RMS the
    series service would refuse)."""
    try:
        assess_admission(time_values, limits)
    except RmsTooLargeError:
        return False
    return True


class Reservation:
    """An amount of the transient budget held by one piece of work. `release` is idempotent; `shrink` returns the excess."""

    __slots__ = ("_governor", "nbytes")

    def __init__(self, governor: "ResourceGovernor", nbytes: int) -> None:
        self._governor = governor
        self.nbytes = nbytes

    def shrink(self, to_bytes: int) -> "Reservation":
        if self.nbytes and to_bytes < self.nbytes:
            self._governor._give_back(self.nbytes - to_bytes)
            self.nbytes = to_bytes
        return self

    def release(self) -> None:
        if self.nbytes:
            self._governor._give_back(self.nbytes)
            self.nbytes = 0

    def __enter__(self) -> "Reservation":
        return self

    def __exit__(self, *exc) -> None:
        self.release()


class ResourceGovernor:
    """All counters under one condition variable. It never calls into the cache (the cache calls the governor, never the reverse), so
    the lock order is always cache -> governor."""

    def __init__(self, limits: RmsDisplayLimits, *, clock=time.monotonic) -> None:
        self.limits = limits
        self._clock = clock
        self._cond = threading.Condition()
        self._inflight_rms = 0
        self._inflight_eligibility = 0
        self._slots = 0
        self._reserved = 0
        self._orphan = 0                       # bytes of evicted series that some request still holds
        self._counters = {"busy_refusals": 0, "too_large_refusals": 0, "reservations": 0, "reservation_waits": 0}

    # ---- in-flight requests (fast failure, never queued) ----
    @contextmanager
    def rms_request(self):
        self._enter("_inflight_rms", self.limits.max_inflight, "RMS requests")
        try:
            yield
        finally:
            self._leave("_inflight_rms")

    @contextmanager
    def eligibility_request(self):
        self._enter("_inflight_eligibility", self.limits.eligibility_max_inflight, "RMS eligibility requests")
        try:
            yield
        finally:
            self._leave("_inflight_eligibility")

    def _enter(self, counter: str, limit: int, what: str) -> None:
        with self._cond:
            if getattr(self, counter) >= limit:
                self._counters["busy_refusals"] += 1
                raise RmsBusyError(f"The server is already handling the maximum number of {what}. Try again shortly.",
                                   retry_after_s=_RETRY_AFTER_S)
            setattr(self, counter, getattr(self, counter) + 1)

    def _leave(self, counter: str) -> None:
        with self._cond:
            setattr(self, counter, getattr(self, counter) - 1)
            self._cond.notify_all()

    # ---- compute slots (bounded wait) ----
    @contextmanager
    def compute_slot(self, timeout: float | None = None):
        deadline = self._clock() + (self.limits.queue_timeout_s if timeout is None else timeout)
        with self._cond:
            while self._slots >= self.limits.max_concurrency:
                remaining = deadline - self._clock()
                if remaining <= 0:
                    self._counters["busy_refusals"] += 1
                    raise RmsBusyError("Another RMS computation is still running. Try again shortly.", retry_after_s=_RETRY_AFTER_S)
                self._cond.wait(remaining)
            self._slots += 1
        try:
            yield
        finally:
            with self._cond:
                self._slots -= 1
                self._cond.notify_all()

    # ---- the aggregate transient-memory budget (bounded wait) ----
    def reserve(self, nbytes: int, *, timeout: float | None = None) -> Reservation:
        budget = self.limits.transient_budget_bytes
        if nbytes > budget:
            with self._cond:
                self._counters["too_large_refusals"] += 1
            raise RmsTooLargeError(f"This work needs about {nbytes // (1024 * 1024)} MiB of working memory; the limit is "
                                   f"{self.limits.transient_budget_mb} MiB.")
        deadline = self._clock() + (self.limits.queue_timeout_s if timeout is None else timeout)
        with self._cond:
            waited = False
            while self._reserved + self._orphan + nbytes > budget:
                remaining = deadline - self._clock()
                if remaining <= 0:
                    self._counters["busy_refusals"] += 1
                    raise RmsBusyError("The RMS working memory is in use by other requests. Try again shortly.",
                                       retry_after_s=_RETRY_AFTER_S)
                waited = True
                self._cond.wait(remaining)
            self._reserved += nbytes
            self._counters["reservations"] += 1
            if waited:
                self._counters["reservation_waits"] += 1
        return Reservation(self, nbytes)

    def _give_back(self, nbytes: int) -> None:
        with self._cond:
            self._reserved -= nbytes
            self._cond.notify_all()

    # ---- evicted-but-still-referenced series (called by the cache, which holds its own lock) ----
    def add_orphan(self, nbytes: int) -> None:
        with self._cond:
            self._orphan += nbytes

    def remove_orphan(self, nbytes: int) -> None:
        with self._cond:
            self._orphan -= nbytes
            self._cond.notify_all()

    def note_too_large(self) -> None:
        with self._cond:
            self._counters["too_large_refusals"] += 1

    def note_busy(self) -> None:
        with self._cond:
            self._counters["busy_refusals"] += 1

    def stats(self) -> dict:
        with self._cond:
            return {
                "inflight_rms": self._inflight_rms, "inflight_eligibility": self._inflight_eligibility, "compute_slots_in_use": self._slots,
                "reserved_bytes": self._reserved, "orphan_bytes": self._orphan, "transient_budget_bytes": self.limits.transient_budget_bytes,
                **self._counters,
            }

"""RMS Waveform Toggle R3 -- the process-local caches of the RMS display.

Two caches, deliberately separate, both in memory only (no Redis, no disk, no new infrastructure) and both discardable:

1. `RmsSeriesCache` -- the full-length, read-only RMS series (float64, 8 bytes per sample) of one channel at one nominal frequency, so a
   zoom, a cursor drag, a peak or a toggle back to RMS does not recompute it. Byte-capped LRU with a per-workspace quota; an entry
   bigger than the configured maximum is never admitted (the service refuses it first).
2. `EligibilityStepCache` -- the output of the PURE, expensive part of the eligibility decision (capacity, window prerequisites and the
   form classification: a function of the samples and the frequency only). It never holds a decision that depends on live metadata
   (calibration, frequency origin and revision, staleness, the calculated channel's time-base validity): those steps are recomputed on
   every request, so a cached step can never make a decision stale.

Keys and validity
-----------------
Series key: (workspace, owner kind, owner id, channel, nominal frequency, algorithm version). A different frequency is a different entry;
PU base, unit mode, alignment, t0 and viewport are not in the key because the series is engineering-domain and full length. The
algorithm version is a hash of the RMS kernel's source: editing the kernel changes every key (and `test_rms_series_cache` pins the
expected value, so the edit cannot go unnoticed).

An entry is also bound to the IDENTITY of the owner's sample arrays (a weak reference to the DataFrame or array that holds them) and to
the first/last sample time and the length: an entry whose owner is gone, replaced or time-shifted is a miss and is dropped. Sample arrays
are never mutated after import, and a time-reference reinterpretation reuses the same record, so these are belt and braces.

Lifecycle and late computations
-------------------------------
`evict_owner` (source, calculated channel) and `evict_workspace` remove entries and bump the workspace's EPOCH (a process-unique number).
A computation captures the epoch before it starts and `insert`/`store` refuse its result if the epoch has moved, so a computation that
finishes after its owner was deleted can never repopulate the cache.

Active-array accounting
-----------------------
A request that is serving a series holds a LEASE (a reference count). Evicting a leased entry removes it from the cache but its bytes stay
counted, as ORPHAN bytes charged to the governor's transient budget, until the last lease is released; an uncached result keeps its
reservation until then. Total memory of the feature is therefore bounded by the cache cap plus the transient budget.

Lock order: cache lock -> governor lock; the governor never calls the cache.
"""

from __future__ import annotations

import hashlib
import inspect
import itertools
import threading
import weakref
from collections import OrderedDict
from dataclasses import dataclass, field
from typing import Any

import numpy as np

from app.config import RmsDisplayLimits
from app.domain.calculated_channel import evaluate_rms
from app.services.rms_governor import Reservation, ResourceGovernor


def _algorithm_version() -> str:
    source = inspect.getsource(evaluate_rms).replace("\r\n", "\n")
    return hashlib.sha256(source.encode("utf-8")).hexdigest()[:16]


#: Identifies the RMS kernel the cached series were computed with.
RMS_ALGORITHM_VERSION = _algorithm_version()


def fingerprint_of(time_values: np.ndarray) -> tuple[int, float, float]:
    """Length and first/last sample time of an owner's time array: a cheap guard against an array that is not the one a result was made from."""
    n = int(time_values.shape[0])
    return (n, float(time_values[0]), float(time_values[-1])) if n else (0, 0.0, 0.0)


class Epochs:
    """Per-workspace epochs drawn from one process-wide counter, so an epoch is never reused (a deleted and re-created workspace id gets a
    different one)."""

    def __init__(self) -> None:
        self._lock = threading.Lock()
        self._counter = itertools.count(1)
        self._epochs: dict[str, int] = {}

    def current(self, workspace_id: str) -> int:
        with self._lock:
            if workspace_id not in self._epochs:
                self._epochs[workspace_id] = next(self._counter)
            return self._epochs[workspace_id]

    def bump(self, workspace_id: str) -> None:
        with self._lock:
            self._epochs[workspace_id] = next(self._counter)

    def drop(self, workspace_id: str) -> None:
        with self._lock:
            self._epochs.pop(workspace_id, None)

    def is_current(self, workspace_id: str, epoch: int) -> bool:
        with self._lock:
            return self._epochs.get(workspace_id) == epoch


@dataclass(eq=False)
class RmsSeriesEntry:
    """One RMS series. `series` is read-only; `refs` counts the leases (and the single-flight's pending hand-overs)."""

    key: tuple
    series: np.ndarray | None
    nbytes: int
    owner_ref: weakref.ref
    fingerprint: tuple
    refs: int = 0
    cached: bool = False
    orphan_counted: bool = False
    #: The transient reservation an UNCACHED result keeps while it is referenced.
    hold: Reservation | None = field(default=None, repr=False)


class RmsSeriesCache:
    def __init__(self, limits: RmsDisplayLimits, governor: ResourceGovernor, epochs: Epochs) -> None:
        self._limits = limits
        self._governor = governor
        self._epochs = epochs
        self._lock = threading.RLock()
        self._entries: OrderedDict[tuple, RmsSeriesEntry] = OrderedDict()
        self._bytes = 0
        self._workspace_bytes: dict[str, int] = {}
        self._counters = {"hits": 0, "misses": 0, "inserts": 0, "lru_evictions": 0, "lifecycle_evictions": 0,
                          "stale_drops": 0, "late_discards": 0, "orphaned_evictions": 0}

    # ---- reading ----
    def lookup(self, key: tuple, owner: Any, fingerprint: tuple) -> RmsSeriesEntry | None:
        """A hit takes one reference for the caller (release it with `release`). An entry whose owner or time axis changed is dropped."""
        with self._lock:
            entry = self._entries.get(key)
            if entry is None:
                self._counters["misses"] += 1
                return None
            if entry.owner_ref() is not owner or entry.fingerprint != fingerprint:
                self._counters["stale_drops"] += 1
                self._counters["misses"] += 1
                self._evict(entry)
                return None
            self._entries.move_to_end(key)
            entry.refs += 1
            self._counters["hits"] += 1
            return entry

    def add_refs(self, entry: RmsSeriesEntry, count: int) -> None:
        with self._lock:
            entry.refs += count

    def release(self, entry: RmsSeriesEntry) -> None:
        with self._lock:
            entry.refs -= 1
            if entry.refs <= 0:
                self._finalise(entry)

    # ---- writing ----
    def insert(self, entry: RmsSeriesEntry, epoch: int) -> bool:
        """Keep `entry` (a result the caller already references) unless its workspace's epoch moved since the computation began."""
        workspace_id = entry.key[0]
        with self._lock:
            if not self._epochs.is_current(workspace_id, epoch):
                self._counters["late_discards"] += 1
                return False
            old = self._entries.get(entry.key)
            if old is not None:
                self._evict(old)
            quota = self._limits.workspace_quota_bytes
            while self._workspace_bytes.get(workspace_id, 0) + entry.nbytes > quota:
                oldest = next((e for e in self._entries.values() if e.key[0] == workspace_id), None)
                if oldest is None:
                    return False
                self._counters["lru_evictions"] += 1
                self._evict(oldest)
            while self._bytes + entry.nbytes > self._limits.cache_bytes and self._entries:
                self._counters["lru_evictions"] += 1
                self._evict(next(iter(self._entries.values())))
            if self._bytes + entry.nbytes > self._limits.cache_bytes:
                return False
            self._entries[entry.key] = entry
            entry.cached = True
            self._bytes += entry.nbytes
            self._workspace_bytes[workspace_id] = self._workspace_bytes.get(workspace_id, 0) + entry.nbytes
            self._counters["inserts"] += 1
            return True

    # ---- lifecycle ----
    def evict_owner(self, workspace_id: str, owner_kind: str, owner_id: str) -> int:
        """Remove every entry of one source or calculated channel and invalidate computations that started before this call."""
        with self._lock:
            self._epochs.bump(workspace_id)
            doomed = [e for e in self._entries.values() if e.key[:3] == (workspace_id, owner_kind, owner_id)]
            for entry in doomed:
                self._counters["lifecycle_evictions"] += 1
                self._evict(entry)
            return len(doomed)

    def evict_workspace(self, workspace_id: str) -> int:
        with self._lock:
            self._epochs.drop(workspace_id)
            doomed = [e for e in self._entries.values() if e.key[0] == workspace_id]
            for entry in doomed:
                self._counters["lifecycle_evictions"] += 1
                self._evict(entry)
            return len(doomed)

    # ---- internals (the lock is held) ----
    def _evict(self, entry: RmsSeriesEntry) -> None:
        if not entry.cached:
            return
        self._entries.pop(entry.key, None)
        entry.cached = False
        self._bytes -= entry.nbytes
        remaining = self._workspace_bytes.get(entry.key[0], 0) - entry.nbytes
        if remaining > 0:
            self._workspace_bytes[entry.key[0]] = remaining
        else:
            self._workspace_bytes.pop(entry.key[0], None)
        if entry.refs > 0:
            entry.orphan_counted = True
            self._counters["orphaned_evictions"] += 1
            self._governor.add_orphan(entry.nbytes)
        else:
            self._finalise(entry)

    def _finalise(self, entry: RmsSeriesEntry) -> None:
        """No reference is left: free what the entry still accounts for (an evicted entry's orphan bytes, an uncached result's hold)."""
        if entry.cached:
            return
        if entry.orphan_counted:
            entry.orphan_counted = False
            self._governor.remove_orphan(entry.nbytes)
        if entry.hold is not None:
            entry.hold.release()
            entry.hold = None
        entry.series = None

    def stats(self) -> dict:
        with self._lock:
            return {"entries": len(self._entries), "bytes": self._bytes, "cap_bytes": self._limits.cache_bytes,
                    "workspace_bytes": dict(self._workspace_bytes), **self._counters}


@dataclass(frozen=True, slots=True)
class _StepRecord:
    owner_ref: weakref.ref
    fingerprint: tuple
    value: Any


class EligibilityStepCache:
    """The pure, expensive part of the eligibility decision, keyed like the series cache plus the declared waveform form (the
    classification depends on it) and the frequency. Count-bounded LRU (each record is a few small objects)."""

    def __init__(self, limits: RmsDisplayLimits, epochs: Epochs) -> None:
        self._limits = limits
        self._epochs = epochs
        self._lock = threading.Lock()
        self._records: OrderedDict[tuple, _StepRecord] = OrderedDict()
        self._counters = {"hits": 0, "misses": 0, "stores": 0, "lru_evictions": 0, "lifecycle_evictions": 0, "stale_drops": 0,
                          "late_discards": 0}

    def lookup(self, key: tuple, owner: Any, fingerprint: tuple) -> Any | None:
        with self._lock:
            record = self._records.get(key)
            if record is None:
                self._counters["misses"] += 1
                return None
            if record.owner_ref() is not owner or record.fingerprint != fingerprint:
                self._counters["stale_drops"] += 1
                self._counters["misses"] += 1
                del self._records[key]
                return None
            self._records.move_to_end(key)
            self._counters["hits"] += 1
            return record.value

    def store(self, key: tuple, owner: Any, fingerprint: tuple, value: Any, epoch: int) -> bool:
        with self._lock:
            if not self._epochs.is_current(key[0], epoch):
                self._counters["late_discards"] += 1
                return False
            self._records[key] = _StepRecord(weakref.ref(owner), fingerprint, value)
            self._records.move_to_end(key)
            self._counters["stores"] += 1
            while len(self._records) > self._limits.eligibility_cache_entries:
                self._records.popitem(last=False)
                self._counters["lru_evictions"] += 1
            return True

    def evict_owner(self, workspace_id: str, owner_kind: str, owner_id: str) -> int:
        with self._lock:
            doomed = [k for k in self._records if k[:3] == (workspace_id, owner_kind, owner_id)]
            for key in doomed:
                del self._records[key]
            self._counters["lifecycle_evictions"] += len(doomed)
            return len(doomed)

    def evict_workspace(self, workspace_id: str) -> int:
        with self._lock:
            doomed = [k for k in self._records if k[0] == workspace_id]
            for key in doomed:
                del self._records[key]
            self._counters["lifecycle_evictions"] += len(doomed)
            return len(doomed)

    def stats(self) -> dict:
        with self._lock:
            return {"entries": len(self._records), "max_entries": self._limits.eligibility_cache_entries, **self._counters}

"""Synchronised tables (Table Page Redesign S5a-1): the bounded, revision-aware cache of union indexes.

The patterns are the RMS display's (`rms_series_cache`, `rms_governor`) -- byte-capped LRU, per-workspace quota, leases with orphan
accounting, late-discard epochs -- but the budget is a SEPARATE one (`TableSyncLimits`): the two features differ in size, lifetime and
failure mode, and one must not be able to starve the other. All state is under ONE condition variable, so there is no lock order to get wrong.

What it guarantees
------------------
* **Validity is the key.** An entry is found only by the exact key the service derived from the CURRENT group revision (workspace, page
  session, group id, participant token -- which already carries every participant's axis identity, relative origin and timing revision). A
  changed membership, participant, axis or timing is simply a different key, so a stale entry can never be returned. An entry additionally
  proves it was built from the very arrays the request holds (weak references), and is dropped when it was not.
* **No historical accumulation.** Inserting a new revision of a slot (workspace, session, group id) removes the older revisions of that slot
  at once; a source removal, a time-reference change, a session clear or a workspace reset evicts what they affect and bumps the workspace
  epoch, so a build that was running for them is discarded instead of inserted.
* **Bounded memory, accounted in full.** Retained bytes (cache cap, workspace quota, largest entry), transient bytes of the builds in flight
  (a reservation made BEFORE any allocation, from an estimate that errs high), and ORPHAN bytes (an evicted entry some request still holds a
  lease on) all count against explicit limits. An entry that cannot be admitted is refused with `TableSyncResourceLimitError`; nothing is ever
  built uncached or without a reservation.
* **One build per key.** Concurrent requests for the same key wait for the single builder (bounded by the queue timeout); a deterministic
  build refusal reaches every waiter, any other failure lets the next waiter retry. Different keys build concurrently up to `max_builds`.
* **Every path releases.** Reservations, build slots, flights and leases are released in `finally` blocks and are idempotent.
"""

from __future__ import annotations

import itertools
import threading
import time
import weakref
from collections import OrderedDict
from dataclasses import dataclass, field
from typing import Any, Callable

from app.config import TableSyncLimits
from app.services.errors import (
    TableGroupRevisionChangedError,
    TableSyncBusyError,
    TableSyncResourceLimitError,
)

_RETRY_AFTER_S = 5


@dataclass(eq=False)
class SyncEntry:
    """One cached union index. `key` is `(workspace_id, page_session, group_id, participant_token)`; `source_ids` are the participating
    recordings (for eviction by source); `frame_refs` prove the entry was built from the arrays a request now holds."""

    key: tuple
    index: Any
    nbytes: int
    source_ids: frozenset
    frame_refs: tuple
    build_ms: float
    refs: int = 0
    cached: bool = False
    orphan_counted: bool = False


@dataclass(frozen=True, slots=True)
class PreparedInfo:
    """A read-only snapshot of a cached union index (what `peek` reports): never the index itself, never a lease."""

    rows: int
    key_min: int
    key_max: int
    coincident_keys: int
    nbytes: int
    build_ms: float


@dataclass(eq=False)
class _Flight:
    done: bool = False
    error: BaseException | None = None


class Lease:
    """A request's hold on one entry. The entry cannot lose its memory accounting while a lease is open (an evicted entry becomes an orphan
    whose bytes stay counted until the last lease is released)."""

    __slots__ = ("_cache", "entry", "state", "_open")

    def __init__(self, cache: "TableSyncCache", entry: SyncEntry, state: str) -> None:
        self._cache = cache
        self.entry = entry
        self.state = state                       # "hit" | "built"
        self._open = True

    @property
    def index(self):
        return self.entry.index

    def release(self) -> None:
        if self._open:
            self._open = False
            self._cache._release(self.entry)

    def __enter__(self) -> "Lease":
        return self

    def __exit__(self, *exc) -> None:
        self.release()


class TableSyncCache:
    def __init__(self, limits: TableSyncLimits, *, clock: Callable[[], float] = time.monotonic, timer: Callable[[], float] = time.perf_counter) -> None:
        self.limits = limits
        self._clock = clock            # deadlines: the queue timeout (unchanged)
        self._timer = timer            # DIAGNOSTICS ONLY: how long a build took (`build_ms`). A high-resolution timer: the monotonic clock ticks every 15.6 ms on Windows
        self._cond = threading.Condition()
        self._entries: OrderedDict[tuple, SyncEntry] = OrderedDict()
        self._flights: dict[tuple, _Flight] = {}
        self._epochs: dict[str, int] = {}
        self._counter = itertools.count(1)
        self._bytes = 0
        self._workspace_bytes: dict[str, int] = {}
        self._orphan = 0
        self._building = 0                       # transient bytes reserved by the builds in flight
        self._builds_running = 0
        self._counters = {
            "hits": 0, "misses": 0, "builds": 0, "build_failures": 0, "single_flight_waits": 0, "late_discards": 0,
            "lru_evictions": 0, "slot_evictions": 0, "lifecycle_evictions": 0, "stale_drops": 0, "orphaned_evictions": 0, "stale_refusals": 0, "peeks": 0,
            "resource_refusals": 0, "busy_refusals": 0, "peak_cached_bytes": 0, "peak_building_bytes": 0, "last_build_ms": 0.0,
        }

    # ---- epochs ------------------------------------------------------------------------------------------------------------------------

    def _epoch(self, workspace_id: str) -> int:
        if workspace_id not in self._epochs:
            self._epochs[workspace_id] = next(self._counter)
        return self._epochs[workspace_id]

    def _bump(self, workspace_id: str) -> None:
        self._epochs[workspace_id] = next(self._counter)

    def epoch(self, workspace_id: str) -> int:
        """The workspace's current epoch. A request reads it BEFORE it looks at the workspace (the group, its recordings), and `acquire` refuses to build or
        insert for a request whose epoch has moved: a source removal, reset or time-reference change that happened after the request read the workspace
        can then never be followed by an index built from the removed or reinterpreted recording."""
        with self._cond:
            return self._epoch(workspace_id)

    # ---- acquiring an entry ---------------------------------------------------------------------------------------------------------

    def acquire(
        self, key: tuple, *, frames: tuple, source_ids: frozenset, retained_estimate: int, peak_estimate: int,
        build: Callable[[], tuple[Any, int]], epoch: int | None = None,
    ) -> Lease:
        """A lease on the entry for `key`, built by `build()` -> (index, retained_bytes) when it is not cached.

        `retained_estimate` and `peak_estimate` are the admission figures (never an underestimate): the largest the entry can retain and the
        most the build holds at once. `frames` are the arrays the request holds; the entry must have been built from those very objects.
        `epoch` is the workspace epoch the request read before it looked at the workspace (see `epoch()`); None reads it now."""
        workspace_id = key[0]
        deadline = self._clock() + self.limits.queue_timeout_s
        with self._cond:
            request_epoch = self._epoch(workspace_id) if epoch is None else epoch
            while True:
                if self._epoch(workspace_id) != request_epoch:
                    self._counters["stale_refusals"] += 1
                    raise TableGroupRevisionChangedError(
                        "The recordings of this group changed after the request read them; read the group again.")
                entry = self._entries.get(key)
                if entry is not None:
                    if all(ref() is frame for ref, frame in zip(entry.frame_refs, frames)) and len(entry.frame_refs) == len(frames):
                        self._entries.move_to_end(key)
                        entry.refs += 1
                        self._counters["hits"] += 1
                        return Lease(self, entry, "hit")
                    self._counters["stale_drops"] += 1
                    self._evict(entry)
                flight = self._flights.get(key)
                if flight is None:
                    break
                self._counters["single_flight_waits"] += 1
                while not flight.done:
                    remaining = deadline - self._clock()
                    if remaining <= 0:
                        self._counters["busy_refusals"] += 1
                        raise TableSyncBusyError("The synchronised table is still being prepared for another request. Try again shortly.",
                                                 retry_after_s=_RETRY_AFTER_S)
                    self._cond.wait(remaining)
                if isinstance(flight.error, TableSyncResourceLimitError):
                    raise flight.error                       # deterministic: the same inputs would be refused again
            # we are the builder. The flight is registered BEFORE any wait (a wait releases the lock), so another request for the same key
            # waits for this one instead of starting a second build of the same index.
            self._counters["misses"] += 1
            flight = _Flight()
            self._flights[key] = flight
            try:
                self._admit(retained_estimate)
                while self._builds_running >= self.limits.max_builds or self._building + self._orphan + peak_estimate > self.limits.transient_budget_bytes:
                    if peak_estimate > self.limits.transient_budget_bytes:
                        self._counters["resource_refusals"] += 1
                        raise TableSyncResourceLimitError(
                            f"Preparing this synchronised table needs about {peak_estimate // (1024 * 1024)} MiB of working memory; "
                            f"the limit is {self.limits.transient_budget_mb} MiB.")
                    remaining = deadline - self._clock()
                    if remaining <= 0:
                        self._counters["busy_refusals"] += 1
                        raise TableSyncBusyError("The synchronised-table working memory is in use by other requests. Try again shortly.",
                                                 retry_after_s=_RETRY_AFTER_S)
                    self._cond.wait(remaining)
            except BaseException as exc:
                flight.done = True
                flight.error = exc
                self._flights.pop(key, None)
                self._cond.notify_all()
                raise
            self._builds_running += 1
            self._building += peak_estimate
            self._counters["peak_building_bytes"] = max(self._counters["peak_building_bytes"], self._building)
        started = self._timer()
        try:
            index, nbytes = build()
        except BaseException as exc:
            with self._cond:
                self._finish_flight(key, flight, peak_estimate, error=exc)
                self._counters["build_failures"] += 1
            raise
        build_ms = (self._timer() - started) * 1000.0           # reported (diagnostics, `last_build_ms`); nothing decides anything from it
        entry = SyncEntry(key=key, index=index, nbytes=nbytes, source_ids=source_ids,
                          frame_refs=tuple(weakref.ref(f) for f in frames), build_ms=build_ms)
        with self._cond:
            try:
                if self._epoch(workspace_id) != request_epoch:
                    self._counters["late_discards"] += 1
                    raise TableGroupRevisionChangedError(
                        "The recordings of this group changed while its synchronised table was being prepared; read the group again.")
                self._insert(entry)
            except BaseException as exc:
                self._finish_flight(key, flight, peak_estimate, error=exc)
                raise
            self._finish_flight(key, flight, peak_estimate, error=None)
            self._counters["builds"] += 1
            self._counters["last_build_ms"] = build_ms
            entry.refs += 1
            return Lease(self, entry, "built")

    def peek(self, key: tuple, *, frames: tuple) -> PreparedInfo | None:
        """Is a valid union index for `key` cached right now? A READ-ONLY question (assessment-only eligibility, DEC-221 Amendment 11, C-8): it takes no lease, does not move
        the entry in the LRU order (so repeated assessments never extend an entry's life), does not count as a hit or a miss, builds nothing, admits nothing, evicts
        nothing and drops nothing -- a stale-looking entry is simply reported as absent. Only the separate `peeks` counter changes."""
        with self._cond:
            self._counters["peeks"] += 1
            entry = self._entries.get(key)
            if entry is None or len(entry.frame_refs) != len(frames) or not all(ref() is frame for ref, frame in zip(entry.frame_refs, frames)):
                return None
            index = entry.index
            if index is None:
                return None
            return PreparedInfo(rows=index.rows, key_min=index.key_min, key_max=index.key_max, coincident_keys=index.coincident_keys,
                                nbytes=entry.nbytes, build_ms=entry.build_ms)

    def _finish_flight(self, key: tuple, flight: _Flight, peak_estimate: int, *, error: BaseException | None) -> None:
        flight.done = True
        flight.error = error
        self._flights.pop(key, None)
        self._builds_running -= 1
        self._building -= peak_estimate
        self._cond.notify_all()

    # ---- admission and insertion (the lock is held) ----------------------------------------------------------------------------------

    def _admit(self, retained_estimate: int) -> None:
        if retained_estimate > self.limits.max_entry_bytes:
            self._counters["resource_refusals"] += 1
            raise TableSyncResourceLimitError(
                f"This synchronised table's index would retain about {retained_estimate // (1024 * 1024)} MiB; the largest that can be "
                f"kept is {self.limits.max_entry_mb} MiB.")

    def _insert(self, entry: SyncEntry) -> None:
        workspace_id, session, group_id = entry.key[0], entry.key[1], entry.key[2]
        if entry.nbytes > self.limits.max_entry_bytes:
            self._counters["resource_refusals"] += 1
            raise TableSyncResourceLimitError(
                f"This synchronised table's index retains {entry.nbytes // (1024 * 1024)} MiB; the largest that can be kept is "
                f"{self.limits.max_entry_mb} MiB.")
        for older in [e for e in self._entries.values() if e.key[:3] == (workspace_id, session, group_id)]:
            self._counters["slot_evictions"] += 1
            self._evict(older)                   # a newer revision of the slot replaces every older one at once
        quota = self.limits.workspace_quota_bytes
        while self._workspace_bytes.get(workspace_id, 0) + entry.nbytes > quota:
            oldest = next((e for e in self._entries.values() if e.key[0] == workspace_id), None)
            if oldest is None:
                break
            self._counters["lru_evictions"] += 1
            self._evict(oldest)
        while self._bytes + entry.nbytes > self.limits.cache_bytes and self._entries:
            self._counters["lru_evictions"] += 1
            self._evict(next(iter(self._entries.values())))
        if self._bytes + entry.nbytes > self.limits.cache_bytes or self._workspace_bytes.get(workspace_id, 0) + entry.nbytes > quota:
            self._counters["resource_refusals"] += 1
            raise TableSyncResourceLimitError("The synchronised-table cache cannot hold this index within its limits.")
        self._entries[entry.key] = entry
        entry.cached = True
        self._bytes += entry.nbytes
        self._workspace_bytes[workspace_id] = self._workspace_bytes.get(workspace_id, 0) + entry.nbytes
        self._counters["peak_cached_bytes"] = max(self._counters["peak_cached_bytes"], self._bytes)

    def _evict(self, entry: SyncEntry) -> None:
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
            self._orphan += entry.nbytes
            self._counters["orphaned_evictions"] += 1
        else:
            entry.index = None
        self._cond.notify_all()

    def _release(self, entry: SyncEntry) -> None:
        with self._cond:
            entry.refs -= 1
            if entry.refs <= 0 and not entry.cached:
                if entry.orphan_counted:
                    entry.orphan_counted = False
                    self._orphan -= entry.nbytes
                entry.index = None
                self._cond.notify_all()

    # ---- lifecycle --------------------------------------------------------------------------------------------------------------------

    def evict_source(self, workspace_id: str, source_id: str) -> int:
        """A recording was removed or its timing changed: drop every entry it participates in and invalidate builds in flight for the workspace."""
        with self._cond:
            self._bump(workspace_id)
            doomed = [e for e in self._entries.values() if e.key[0] == workspace_id and source_id in e.source_ids]
            for entry in doomed:
                self._counters["lifecycle_evictions"] += 1
                self._evict(entry)
            return len(doomed)

    def evict_session(self, workspace_id: str, page_session: str) -> int:
        with self._cond:
            self._bump(workspace_id)
            doomed = [e for e in self._entries.values() if e.key[0] == workspace_id and e.key[1] == page_session]
            for entry in doomed:
                self._counters["lifecycle_evictions"] += 1
                self._evict(entry)
            return len(doomed)

    def evict_workspace(self, workspace_id: str) -> int:
        with self._cond:
            self._epochs.pop(workspace_id, None)
            doomed = [e for e in self._entries.values() if e.key[0] == workspace_id]
            for entry in doomed:
                self._counters["lifecycle_evictions"] += 1
                self._evict(entry)
            self._bump(workspace_id)
            return len(doomed)

    # ---- diagnostics ------------------------------------------------------------------------------------------------------------------

    def stats(self) -> dict:
        with self._cond:
            return {
                "entries": len(self._entries), "retained_bytes": self._bytes, "orphan_bytes": self._orphan, "building_bytes": self._building,
                "builds_running": self._builds_running, "cache_cap_bytes": self.limits.cache_bytes,
                "transient_budget_bytes": self.limits.transient_budget_bytes, "workspace_bytes": dict(self._workspace_bytes),
                **self._counters,
            }


class TableSyncRuntime:
    """The process-local runtime of the synchronised tables (`app.state.table_sync`): the limits and the cache. Memory only; discardable."""

    def __init__(self, limits: TableSyncLimits) -> None:
        self.limits = limits
        self.cache = TableSyncCache(limits)

    def evict_source(self, workspace_id: str, source_id: str) -> int:
        return self.cache.evict_source(workspace_id, source_id)

    def evict_session(self, workspace_id: str, page_session: str) -> int:
        return self.cache.evict_session(workspace_id, page_session)

    def evict_workspace(self, workspace_id: str) -> int:
        return self.cache.evict_workspace(workspace_id)

    def stats(self) -> dict:
        return self.cache.stats()

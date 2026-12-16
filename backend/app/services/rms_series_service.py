"""RMS Waveform Toggle R3 -- the governed, cached source of the RMS display's series, and the runtime that ties the pieces together.

`RmsSeriesService.lease_series` is what slice R2 will call for every display request. It returns a LEASE on a read-only, full-length,
trailing one-cycle RMS series that is bit-for-bit what the unchanged kernel `evaluate_rms` returns for the channel's own time and values
at the given nominal frequency (the same call a Calculated Channel RMS makes, with the propagate null policy). It adds no mathematics: the
kernel is called exactly once per distinct (channel, frequency) however many requests ask, and no caller can change the result.

The order of every request (cheapest and most protective first)
---------------------------------------------------------------
 1. in-flight limit (waiters count): one request too many is refused at once, `rms_busy`;
 2. the channel is resolved (the existing resolver, which also enforces calculated-channel time-base validity);
 3. cache lookup: a hit costs no computation and no reservation (an oversize series can never have been cached);
 4. admission (`assess_admission`): SIZE first -- a series larger than the largest cacheable entry is refused (`rms_too_large`, owner
    decision D4) before a single sample is read -- then the spacing classification (one block of memory), the irregular-record cap and the
    transient estimate; a record that could never be admitted is refused before any allocation;
 5. single-flight: concurrent requests for the same (channel, frequency) share ONE computation; the others wait (still counted as in
    flight) and are given the same result;
 6. the leader waits (bounded by the queue timeout) for the compute slot and for its transient reservation, computes, keeps the result in
    the cache when the workspace has not been invalidated since the computation began, and releases everything in `finally` blocks.

A failure is never cached and is reported to the leader and to every waiter once. Nothing here changes a recording, a calculated channel or
the original waveform display; a refusal only means the caller keeps showing the recorded values.
"""

from __future__ import annotations

import logging
import threading
import weakref
from dataclasses import dataclass, field

import numpy as np

from app.config import RmsDisplayLimits
from app.domain.calculated_channel import ChannelRef, evaluate_rms, nominal_frequency_valid
from app.services.calculated_channel_registry import CalculatedChannelRegistry
from app.services.calculated_channel_service import _resolve_input
from app.services.errors import (
    CalculatedChannelNotFoundError,
    ImportServiceError,
    InvalidNominalFrequencyError,
    RmsBusyError,
    RmsComputationError,
    RmsNotReleasedError,
    RmsTooLargeError,
    SourceNotFoundError,
)
from app.services.rms_governor import ResourceGovernor, assess_admission
from app.services.rms_series_cache import (
    RMS_ALGORITHM_VERSION,
    EligibilityStepCache,
    Epochs,
    RmsSeriesCache,
    RmsSeriesEntry,
    fingerprint_of,
)
from app.domain import timing_capability as tcap
from app.services.timing_access import require_operation
from app.services.workspace_registry import WorkspaceRegistry

logger = logging.getLogger(__name__)

KIND_SOURCE = "source"
KIND_CALCULATED = "calculated"


@dataclass(frozen=True, slots=True)
class OwnerIdentity:
    """What a cache record is bound to: the owner's kind and id, the channel, and the object that holds its samples (weak-referenced)."""

    kind: str
    owner_id: str
    channel: str
    samples_owner: object


def owner_identity(
    workspace_id: str, ref: ChannelRef, *, source_registry: WorkspaceRegistry, calc_registry: CalculatedChannelRegistry,
) -> OwnerIdentity:
    """Raises `SourceNotFoundError` / `CalculatedChannelNotFoundError`. A source's samples live in its record's DataFrame; a calculated
    channel's in its stored `values` array (both are replaced, never edited, so a different object means different samples)."""
    if ref.kind == KIND_SOURCE:
        active = source_registry.get(workspace_id, ref.source_id)
        if active is None:
            raise SourceNotFoundError(f"No source '{ref.source_id}' in workspace '{workspace_id}'.")
        return OwnerIdentity(KIND_SOURCE, ref.source_id, ref.channel_name, active.record.waveform_data)
    channel = calc_registry.get(workspace_id, ref.calculated_channel_id)
    if channel is None:
        raise CalculatedChannelNotFoundError(f"No calculated channel '{ref.calculated_channel_id}' in this workspace.")
    return OwnerIdentity(KIND_CALCULATED, ref.calculated_channel_id, "", channel.values)


class RmsSeriesLease:
    """A held reference to one RMS series. Use as a context manager (`with service.lease_series(...) as lease`) and read `series` only
    inside it. `series` is read-only and aligned sample-for-sample with `time` (the owner's own time array, not a copy)."""

    __slots__ = ("series", "time", "frequency_hz", "from_cache", "_cache", "_entry")

    def __init__(self, cache: RmsSeriesCache, entry: RmsSeriesEntry, time: np.ndarray, frequency_hz: float, from_cache: bool) -> None:
        self._cache, self._entry = cache, entry
        self.series, self.time = entry.series, time
        self.frequency_hz, self.from_cache = frequency_hz, from_cache

    def release(self) -> None:
        entry, self._entry = self._entry, None
        if entry is not None:
            self.series = None
            self._cache.release(entry)

    def __enter__(self) -> "RmsSeriesLease":
        return self

    def __exit__(self, *exc) -> None:
        self.release()


@dataclass(eq=False)
class _Flight:
    """One in-progress computation that concurrent requests for the same key share."""

    event: threading.Event = field(default_factory=threading.Event)
    waiters: int = 0
    entry: RmsSeriesEntry | None = None
    error: Exception | None = None


class RmsSeriesService:
    def __init__(
        self, cache: RmsSeriesCache, governor: ResourceGovernor, epochs: Epochs, limits: RmsDisplayLimits, *, released: bool = True,
    ) -> None:
        self._cache, self._governor, self._epochs, self._limits = cache, governor, epochs, limits
        self._released = released
        self._lock = threading.Lock()
        self._flights: dict[tuple, _Flight] = {}
        self._counters = {"computations": 0, "computation_failures": 0, "shared_results": 0}

    def _count(self, name: str) -> None:
        with self._lock:
            self._counters[name] += 1

    def lease_series(
        self, workspace_id: str, ref: ChannelRef, frequency_hz: float, *, source_registry: WorkspaceRegistry,
        calc_registry: CalculatedChannelRegistry,
    ) -> RmsSeriesLease:
        """`frequency_hz` is the recording's EFFECTIVE nominal frequency as the central accessor reports it (the caller, slice R2, asks the
        accessor; this service has no frequency of its own and refuses an unusable one)."""
        if not self._released:
            raise RmsNotReleasedError("The RMS display is not released in this environment.")
        if not nominal_frequency_valid(frequency_hz):
            raise InvalidNominalFrequencyError("Nominal frequency must be a finite number in a sensible range (e.g. 50 or 60).")
        frequency = float(frequency_hz)
        with self._governor.rms_request():
            resolved = _resolve_input(ref, workspace_id=workspace_id, source_registry=source_registry, calc_registry=calc_registry)
            require_operation(resolved.coordinate_basis, tcap.OP_RMS)
            owner = owner_identity(workspace_id, ref, source_registry=source_registry, calc_registry=calc_registry)
            try:
                fingerprint = fingerprint_of(resolved.time)
                key = (workspace_id, owner.kind, owner.owner_id, owner.channel, frequency, RMS_ALGORITHM_VERSION)
                epoch = self._epochs.current(workspace_id)
                hit = self._cache.lookup(key, owner.samples_owner, fingerprint)
                if hit is not None:
                    return RmsSeriesLease(self._cache, hit, resolved.time, frequency, True)
                admission = assess_admission(resolved.time, self._limits)
            except RmsTooLargeError:
                self._governor.note_too_large()
                raise
            return self._through_single_flight(
                key, owner, fingerprint, epoch, admission.reserve_bytes, resolved.time, resolved.values, frequency)

    # ---- single flight ----
    def _through_single_flight(self, key, owner, fingerprint, epoch, reserve_bytes, time_values, values, frequency) -> RmsSeriesLease:
        with self._lock:
            flight = self._flights.get(key)
            leader = flight is None
            if leader:
                flight = self._flights[key] = _Flight()
            else:
                flight.waiters += 1
        if leader:
            entry = self._lead(flight, key, owner, fingerprint, epoch, reserve_bytes, time_values, values, frequency)
            return RmsSeriesLease(self._cache, entry, time_values, frequency, False)
        return self._wait(flight, time_values, frequency)

    def _wait(self, flight: _Flight, time_values: np.ndarray, frequency: float) -> RmsSeriesLease:
        if not flight.event.wait(self._limits.queue_timeout_s):
            with self._lock:
                if flight.entry is None and flight.error is None:                             # still pending: leave the queue
                    flight.waiters -= 1
                    self._governor.note_busy()
                    raise RmsBusyError("The RMS for this channel is still being prepared. Try again shortly.", retry_after_s=5)
        if flight.error is not None:
            raise self._copy_error(flight.error)
        self._count("shared_results")
        return RmsSeriesLease(self._cache, flight.entry, time_values, frequency, False)       # the reference was added at publication

    @staticmethod
    def _copy_error(error: Exception) -> Exception:
        if isinstance(error, RmsBusyError):
            return RmsBusyError(error.message, retry_after_s=error.retry_after_s)
        if isinstance(error, ImportServiceError):
            return type(error)(error.message)
        return RmsComputationError("The RMS could not be computed for this channel.")

    def _lead(self, flight, key, owner, fingerprint, epoch, reserve_bytes, time_values, values, frequency) -> RmsSeriesEntry:
        try:
            entry = self._compute(key, owner, fingerprint, epoch, reserve_bytes, time_values, values, frequency)
        except BaseException as exc:
            with self._lock:
                flight.error = exc if isinstance(exc, Exception) else RmsComputationError("The RMS computation was interrupted.")
                self._flights.pop(key, None)
            flight.event.set()
            raise
        with self._lock:
            self._cache.add_refs(entry, flight.waiters)                  # one reference per waiter, taken before the leader can release
            flight.entry = entry
            self._flights.pop(key, None)
        flight.event.set()
        return entry

    def _compute(self, key, owner, fingerprint, epoch, reserve_bytes, time_values, values, frequency) -> RmsSeriesEntry:
        with self._governor.compute_slot():
            reservation = self._governor.reserve(reserve_bytes)
            try:
                try:
                    series = evaluate_rms(time_values, values, frequency)
                except Exception:
                    logger.exception("RMS display computation failed for %s", key[:4])
                    self._count("computation_failures")
                    raise RmsComputationError("The RMS could not be computed for this channel.") from None
                self._count("computations")
                series.flags.writeable = False
                entry = RmsSeriesEntry(key, series, int(series.nbytes), weakref.ref(owner.samples_owner), fingerprint, refs=1)
                if self._cache.insert(entry, epoch):
                    reservation.release()
                else:                                                        # invalidated while computing: serve it, do not keep it
                    entry.hold = reservation.shrink(entry.nbytes)
                return entry
            except BaseException:
                reservation.release()
                raise

    def stats(self) -> dict:
        with self._lock:
            return {"flights_in_progress": len(self._flights), **self._counters}


class RmsDisplayRuntime:
    """The RMS display's process-local runtime: one governor, one epoch source, the two caches and the series service."""

    def __init__(self, limits: RmsDisplayLimits, *, released: bool = True) -> None:
        self.limits = limits
        #: False in a production environment whose RMS sizing the owner has not approved: the display computes nothing there.
        self.released = released
        self.governor = ResourceGovernor(limits)
        self.epochs = Epochs()
        self.series_cache = RmsSeriesCache(limits, self.governor, self.epochs)
        self.step_cache = EligibilityStepCache(limits, self.epochs)
        self.series_service = RmsSeriesService(self.series_cache, self.governor, self.epochs, limits, released=released)

    def evict_owner(self, workspace_id: str, owner_kind: str, owner_id: str) -> None:
        """A source or calculated channel was deleted: forget everything derived from it."""
        self.series_cache.evict_owner(workspace_id, owner_kind, owner_id)
        self.step_cache.evict_owner(workspace_id, owner_kind, owner_id)

    def evict_workspace(self, workspace_id: str) -> None:
        self.series_cache.evict_workspace(workspace_id)
        self.step_cache.evict_workspace(workspace_id)

    def stats(self) -> dict:
        return {"governor": self.governor.stats(), "series_cache": self.series_cache.stats(), "eligibility_step_cache": self.step_cache.stats(),
                "series_service": self.series_service.stats()}

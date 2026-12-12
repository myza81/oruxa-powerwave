"""Table S8: the bounded, in-memory cache of the OUTCOME of the calculated-channel timing comparison (DEC-221 Amendment 32).

The cache may skip exactly one thing: the element-by-element comparison of two recordings' sample instants (`timebases_aligned`). What is established here:
  * a first request is a miss and performs the existing full validation; the answer is the one the uncached check gives (compatible AND refused);
  * a repeated request on an unchanged state reuses the proof and compares no sample;
  * every fact the proof depends on forces revalidation when it changes: a recording's effective start instant, a replaced recording (same id, new arrays), a
    transitive calculated parent replaced or removed, a recording removed, a tolerance change, a workspace reset;
  * a state that moves WHILE the proof is computed is never stored; concurrent readers and a mutator never see an error or a mixed answer;
  * the storage is bounded in total and per workspace, least recently used first, and never holds an array (a dead anchor is dropped);
  * everything else the resolver decides (revision, calibration provenance, staleness, axis identity, ownership) still runs on a hit.
Synthetic recordings only (DEC-222).
"""

from __future__ import annotations

import gc
import threading
from dataclasses import replace
from datetime import datetime, timedelta, timezone
from unittest import mock

import numpy as np
import pytest

from app.domain.calculated_channel import CalculatedChannel, ChannelRef
from app.domain.source import ActiveSource
from app.services import calculated_timing_service as timing
from app.services.calculated_channel_registry import CalculatedChannelRegistry
from app.services.calculated_timing_proof_cache import DEFAULT_TIMING_PROOF_CACHE, TimingProof, TimingProofCache, evict_workspace
from app.services.calculated_timing_service import calculated_timing_metadata
from app.services.nominal_frequency_access import NominalFrequencyAccess
from app.services.nominal_frequency_registry import NominalFrequencyRegistry
from app.services.table_calculated import CalculatedReadContext, resolve_calculated_column
from app.services.workspace_registry import WorkspaceRegistry
from tests.table_s5_oracle.production_bridge import make_active

WS = "ws-proof"
BASE = 1_772_791_500 * 10**9
N = 2_000
MADE = datetime(2026, 12, 12, tzinfo=timezone.utc)


def _keys(shift_ns: int = 0):
    return [BASE + shift_ns + i * 1_000 for i in range(N)]


def _source(source_id: str, shift_ns: int = 0, workspace_id: str = WS):
    return make_active(source_id, _keys(shift_ns), workspace_id=workspace_id, analog={"VA": np.arange(N, dtype=np.float64)})


def _src(source_id: str):
    return ChannelRef(kind="source", source_id=source_id, channel_name="VA")


def _calc_channel(channel_id: str, reference: ActiveSource, inputs, *, workspace_id: str = WS, created_at=MADE, dependency_ids=()):
    time_axis = reference.record.waveform_data["time"].to_numpy()
    return CalculatedChannel(id=channel_id, workspace_id=workspace_id, name=channel_id, unit="V", operation="addition", inputs=list(inputs), parameters={},
                             dependency_ids=list(dependency_ids), reference_source_id=reference.metadata.source_id, time=time_axis,
                             values=np.arange(N, dtype=np.float64), created_at=created_at)


class World:
    """Two compatible recordings A and B, a channel c1 calculated from both (reference A), a channel c2 calculated from c1."""

    def __init__(self, *, b_shift_ns: int = 0):
        self.sources = WorkspaceRegistry()
        self.calcs = CalculatedChannelRegistry()
        self.a = _source("A")
        self.b = _source("B", b_shift_ns)
        self.sources.add(self.a)
        self.sources.add(self.b)
        self.c1 = _calc_channel("c1", self.a, [_src("A"), _src("B")])
        self.c2 = _calc_channel("c2", self.a, [ChannelRef(kind="calculated", calculated_channel_id="c1")], dependency_ids=["c1"])
        self.calcs.add(self.c1)
        self.calcs.add(self.c2)

    def metadata(self, channel, cache):
        return calculated_timing_metadata(channel, source_registry=self.sources, calc_registry=self.calcs, proof_cache=cache)

    def replace_b(self, shift_ns: int = 0) -> ActiveSource:
        fresh = _source("B", shift_ns)
        self.sources.add(fresh)
        self.b = fresh
        return fresh


@pytest.fixture()
def comparisons():
    """Counts every element-by-element comparison and every full check, wrapping (never replacing) the real ones."""
    calls = {"aligned": 0, "inspect": 0}
    real_aligned, real_inspect = timing.timebases_aligned, timing._inspect

    def aligned(*args, **kwargs):
        calls["aligned"] += 1
        return real_aligned(*args, **kwargs)

    def inspect(*args, **kwargs):
        calls["inspect"] += 1
        return real_inspect(*args, **kwargs)

    with mock.patch.object(timing, "timebases_aligned", aligned), mock.patch.object(timing, "_inspect", inspect):
        yield calls


# ---------------------------------------------------------------------------------------------------- miss, hit, refusal


def test_the_first_request_is_a_miss_and_performs_the_existing_full_validation(comparisons):
    world, cache = World(), TimingProofCache()
    answer = world.metadata(world.c1, cache)
    assert answer["timing_status"] == "valid" and answer["timing_error"] is None
    assert comparisons["inspect"] == 1 and comparisons["aligned"] >= 1
    assert cache.stats() | {"entries": 1} == {"entries": 1, "hits": 0, "misses": 1, "stores": 1, "evictions": 0}
    # identical to the answer without a cache
    assert answer == world.metadata(world.c1, None)


def test_a_repeated_request_on_an_unchanged_state_reuses_the_proof_and_compares_no_sample(comparisons):
    world, cache = World(), TimingProofCache()
    first = world.metadata(world.c1, cache)
    spent = dict(comparisons)
    for _ in range(5):
        assert world.metadata(world.c1, cache) == first
    assert comparisons == spent, "a hit performs no full validation and compares no sample"
    assert cache.stats()["hits"] == 5 and cache.stats()["stores"] == 1


def test_a_refusal_is_cached_too_and_is_the_same_refusal(comparisons):
    world, cache = World(b_shift_ns=1_000_000), TimingProofCache()          # B started 1 ms later: its sample instants are not A's
    uncached = world.metadata(world.c1, None)
    assert uncached["timing_status"] == "incompatible" and "compatible" in uncached["timing_error"]
    first = world.metadata(world.c1, cache)
    spent = dict(comparisons)
    again = world.metadata(world.c1, cache)
    assert first == again == uncached
    assert comparisons == spent and cache.stats()["hits"] == 1


# ---------------------------------------------------------------------------------------------------- what forces revalidation


def test_a_changed_effective_start_instant_of_a_recording_forces_revalidation_and_the_new_answer(comparisons):
    world, cache = World(), TimingProofCache()
    assert world.metadata(world.c1, cache)["timing_status"] == "valid"
    # the SAME arrays, a different clock (the time interpretation of a page session, or a corrected start): only the live epoch differs
    moved = replace(world.b.metadata, start_time=world.b.metadata.start_time + timedelta(milliseconds=1))
    world.sources.add(ActiveSource(metadata=moved, record=world.b.record))
    before = comparisons["inspect"]
    answer = world.metadata(world.c1, cache)
    assert comparisons["inspect"] == before + 1, "revalidated, not served from the earlier proof"
    assert answer["timing_status"] == "incompatible"
    assert answer == world.metadata(world.c1, None)
    # and back: the original clock is a different key again, valid again, proved again (or still held)
    world.sources.add(ActiveSource(metadata=world.b.metadata, record=world.b.record))
    assert world.metadata(world.c1, cache)["timing_status"] == "valid"


def test_a_replaced_recording_with_the_same_id_and_new_arrays_is_a_miss(comparisons):
    world, cache = World(), TimingProofCache()
    world.metadata(world.c1, cache)
    world.replace_b()                                                          # same id, same instants, but NEW arrays: a new owner, a new proof
    before = comparisons["inspect"]
    assert world.metadata(world.c1, cache)["timing_status"] == "valid"
    assert comparisons["inspect"] == before + 1
    world.replace_b(shift_ns=1_000_000)                                         # and now incompatible: must be refused, not served from the first proof
    assert world.metadata(world.c1, cache)["timing_status"] == "incompatible"


def test_a_transitive_dependency_change_cannot_reuse_an_invalid_proof(comparisons):
    world, cache = World(), TimingProofCache()
    assert world.metadata(world.c2, cache)["timing_status"] == "valid"          # c2 -> c1 -> (A, B)
    spent = comparisons["inspect"]
    assert world.metadata(world.c2, cache)["timing_status"] == "valid" and comparisons["inspect"] == spent
    # the root recording of the chain, two levels away from c2, becomes incompatible
    world.replace_b(shift_ns=1_000_000)
    answer = world.metadata(world.c2, cache)
    assert answer["timing_status"] == "incompatible" and comparisons["inspect"] == spent + 1
    # the parent replaced by another stored result of the same id (new object, new creation instant): a different key
    world.replace_b()
    assert world.metadata(world.c2, cache)["timing_status"] == "valid"
    spent = comparisons["inspect"]
    world.calcs.add(_calc_channel("c1", world.a, [_src("A"), _src("B")], created_at=MADE + timedelta(seconds=1)))
    assert world.metadata(world.c2, cache)["timing_status"] == "valid"
    assert comparisons["inspect"] == spent + 1


def test_a_removed_recording_or_parent_is_never_served_from_the_cache(comparisons):
    world, cache = World(), TimingProofCache()
    assert world.metadata(world.c2, cache)["timing_status"] == "valid"
    world.sources.remove(WS, "B")
    answer = world.metadata(world.c2, cache)
    assert answer["timing_status"] == "incompatible" and "no longer available" in answer["timing_error"]
    assert answer == world.metadata(world.c2, None)
    world.sources.add(world.b)
    assert world.metadata(world.c2, cache)["timing_status"] == "valid"
    world.calcs.remove(WS, "c1")
    answer = world.metadata(world.c2, cache)
    assert answer["timing_status"] == "incompatible" and "no longer available" in answer["timing_error"]


def test_a_different_tolerance_is_a_different_proof(comparisons):
    world, cache = World(), TimingProofCache()
    world.metadata(world.c1, cache)
    spent = comparisons["inspect"]
    with mock.patch.object(timing, "TIME_ALIGNMENT_TOLERANCE_SECONDS", 1.0):
        world.metadata(world.c1, cache)
    assert comparisons["inspect"] == spent + 1


def test_workspace_reset_evicts_and_a_recording_removal_leaves_no_live_entry():
    world, cache = World(), TimingProofCache()
    world.metadata(world.c1, cache)
    world.metadata(world.c2, cache)
    assert len(cache) == 2
    assert cache.evict_workspace("another-workspace") == 0 and len(cache) == 2
    assert cache.evict_workspace(WS) == 2 and len(cache) == 0
    # the application-wide cache has the same explicit eviction, which the workspace reset endpoint calls
    DEFAULT_TIMING_PROOF_CACHE.clear()
    world.metadata(world.c1, DEFAULT_TIMING_PROOF_CACHE)
    assert evict_workspace(WS) == 1 and len(DEFAULT_TIMING_PROOF_CACHE) == 0


def test_entries_of_a_released_recording_are_dropped_and_hold_no_array():
    world, cache = World(), TimingProofCache()
    world.metadata(world.c1, cache)
    assert len(cache) == 1
    world.sources.remove_workspace(WS)
    world.calcs.remove_workspace(WS)
    world.a = world.b = world.c1 = world.c2 = None
    gc.collect()
    other = World()
    other.metadata(other.c1, cache)                                             # any write sweeps the dead entry of the released recordings
    assert len(cache) == 1 and cache.stats()["evictions"] >= 1


# ---------------------------------------------------------------------------------------------------- concurrency


def test_a_state_that_moves_while_the_proof_is_computed_is_never_stored(comparisons):
    world, cache = World(), TimingProofCache()
    real = timing._inspect
    moved = []

    def inspect_then_move(*args, **kwargs):
        try:
            return real(*args, **kwargs)
        finally:
            if not moved:
                moved.append(world.replace_b())                                 # a recording is replaced between the check and its storage

    with mock.patch.object(timing, "_inspect", inspect_then_move):
        answer = world.metadata(world.c1, cache)
    assert answer["timing_status"] == "valid"                                   # the answer of the check that ran, exactly as without a cache
    assert len(cache) == 0 and cache.stats()["stores"] == 0, "no proof of a state that changed under it"
    # the next request proves the NEW state and stores it
    world.metadata(world.c1, cache)
    assert len(cache) == 1 and cache.stats()["stores"] == 1


def test_concurrent_readers_and_a_mutator_never_error_and_the_settled_state_is_exact():
    world, cache = World(), TimingProofCache()
    compatible, incompatible = _source("B"), _source("B", 1_000_000)
    stop = threading.Event()
    failures: list[str] = []

    def mutator():
        flip = False
        while not stop.is_set():
            world.sources.add(incompatible if flip else compatible)
            flip = not flip

    def reader():
        for _ in range(300):
            try:
                answer = world.metadata(world.c2, cache)
                if answer["timing_status"] not in ("valid", "incompatible"):
                    failures.append(str(answer))
            except Exception as exc:                                            # noqa: BLE001 - any exception is the failure under test
                failures.append(repr(exc))

    writer = threading.Thread(target=mutator)
    readers = [threading.Thread(target=reader) for _ in range(4)]
    writer.start()
    for thread in readers:
        thread.start()
    for thread in readers:
        thread.join()
    stop.set()
    writer.join()
    assert failures == []
    for settled, expected in ((compatible, "valid"), (incompatible, "incompatible")):
        world.sources.add(settled)
        for _ in range(3):                                                      # cold, then warm: both are the exact answer of the settled state
            assert world.metadata(world.c2, cache)["timing_status"] == expected
            assert world.metadata(world.c2, None)["timing_status"] == expected


# ---------------------------------------------------------------------------------------------------- bounds


def test_the_cache_is_bounded_in_total_and_per_workspace_and_drops_the_least_recently_used():
    cache = TimingProofCache(capacity=5, per_workspace=3)
    anchors = [np.arange(3.0) for _ in range(12)]
    key = lambda ws, i: (ws, f"c{i}", 3e-7, (i,))                                # noqa: E731
    for i in range(5):
        cache.store(key("w1", i), (anchors[i],), TimingProof(None))
    assert len(cache) == 3, "per-workspace bound"
    assert cache.lookup(key("w1", 0), (anchors[0],)) is None, "the oldest went first"
    assert cache.lookup(key("w1", 4), (anchors[4],)) is not None
    for i in range(5, 12):
        cache.store(key(f"w{i}", i), (anchors[i],), TimingProof(None))
    assert len(cache) <= 5, "total bound"
    stats = cache.stats()
    assert stats["stores"] == 12 and stats["evictions"] >= 7
    # recency: a lookup refreshes an entry
    small = TimingProofCache(capacity=2, per_workspace=2)
    small.store(key("w", 1), (anchors[1],), TimingProof(None))
    small.store(key("w", 2), (anchors[2],), TimingProof(None))
    assert small.lookup(key("w", 1), (anchors[1],)) is not None
    small.store(key("w", 3), (anchors[3],), TimingProof(None))
    assert small.lookup(key("w", 2), (anchors[2],)) is None and small.lookup(key("w", 1), (anchors[1],)) is not None


def test_a_hit_requires_the_same_live_array_not_an_equal_one():
    cache = TimingProofCache()
    original, equal = np.arange(5.0), np.arange(5.0)
    cache.store(("w", "c", 3e-7, ()), (original,), TimingProof("refused"))
    assert cache.lookup(("w", "c", 3e-7, ()), (equal,)) is None
    cache.store(("w", "c", 3e-7, ()), (original,), TimingProof("refused"))
    assert cache.lookup(("w", "c", 3e-7, ()), (original,)) == TimingProof("refused")
    del original
    gc.collect()
    assert cache.lookup(("w", "c", 3e-7, ()), (equal,)) is None


def test_the_cache_holds_no_array_a_released_one_is_collectable():
    cache = TimingProofCache()
    anchor = np.arange(1_000_000.0)
    cache.store(("w", "c", 3e-7, ()), (anchor,), TimingProof(None))
    import weakref
    watcher = weakref.ref(anchor)
    del anchor
    gc.collect()
    assert watcher() is None, "the cache keeps only a weak reference"


# ---------------------------------------------------------------------------------------------------- the resolver's other steps still run on a hit


def _context(world, cache):
    frequency = NominalFrequencyAccess(world.sources, NominalFrequencyRegistry(), manual_override_enabled=False)
    return CalculatedReadContext(WS, world.sources, world.calcs, frequency, cache)


def test_on_a_hit_ownership_axis_revision_and_the_refusal_conditions_are_still_decided(comparisons):
    world, cache = World(), TimingProofCache()
    ctx = _context(world, cache)
    native = world.a.record.waveform_data["time"].to_numpy()
    first = resolve_calculated_column(ctx, calculated_channel_id="c1", reference_source_id="A", native_time=native)
    assert first.state == "available"
    spent = dict(comparisons)
    again = resolve_calculated_column(ctx, calculated_channel_id="c1", reference_source_id="A", native_time=native)
    assert again.state == "available" and again.revision == first.revision and comparisons == spent, "the proof was reused"
    # ownership: another recording's table
    wrong = resolve_calculated_column(ctx, calculated_channel_id="c1", reference_source_id="B", native_time=native)
    assert wrong.state == "unavailable" and wrong.reason == "reference_recording_mismatch"
    # revision: an expected revision that no longer matches
    stale_revision = resolve_calculated_column(ctx, calculated_channel_id="c1", reference_source_id="A", native_time=native, expected_revision="c1@old@x")
    assert stale_revision.reason == "result_revision_changed"
    # axis identity: a different time array of the same length is not the reference recording's axis
    other_axis = native + 1e-3
    axis = resolve_calculated_column(ctx, calculated_channel_id="c1", reference_source_id="A", native_time=other_axis)
    assert axis.state == "unavailable" and axis.reason == "reference_axis_mismatch"
    # a missing channel
    assert resolve_calculated_column(ctx, calculated_channel_id="nope", reference_source_id="A", native_time=native).reason == "calculated_channel_not_found"
    # the timing refusal after a change: never the earlier proof
    world.replace_b(shift_ns=1_000_000)
    refused = resolve_calculated_column(ctx, calculated_channel_id="c1", reference_source_id="A", native_time=native)
    assert refused.state == "unavailable" and refused.reason == "timing_incompatible"
    # a cold cache gives the same answers
    plain = resolve_calculated_column(_context(world, TimingProofCache(capacity=1, per_workspace=1)), calculated_channel_id="c1", reference_source_id="A", native_time=native)
    assert (plain.state, plain.reason, plain.revision) == (refused.state, refused.reason, refused.revision)

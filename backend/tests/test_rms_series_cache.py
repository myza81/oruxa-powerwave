"""RMS Waveform Toggle R3 -- the RMS series cache and the eligibility-step cache (`app.services.rms_series_cache`)."""

from __future__ import annotations

import gc
import hashlib
import inspect
from dataclasses import replace

import numpy as np
import pandas as pd
import pytest

from app.config import RmsDisplayLimits
from app.domain.calculated_channel import evaluate_rms
from app.services.rms_governor import ResourceGovernor
from app.services.rms_series_cache import (
    RMS_ALGORITHM_VERSION,
    EligibilityStepCache,
    Epochs,
    RmsSeriesCache,
    RmsSeriesEntry,
    fingerprint_of,
)

MIB = 1024 * 1024
#: 2 MiB of cache, 1 MiB per workspace, entries up to 1 MiB: four 480 kB series fill it, two fit one workspace's quota.
SMALL = RmsDisplayLimits(cache_mb=2, workspace_quota_percent=50, max_entry_mb=1, transient_budget_mb=8, eligibility_cache_entries=3, queue_timeout_s=0.3)
N = 60_000                                                                                  # 480,000 bytes


class Owner:
    """Anything weak-referenceable: stands for the DataFrame or array that holds a channel's samples."""


def make(governor_limits=SMALL):
    governor = ResourceGovernor(governor_limits)
    epochs = Epochs()
    return RmsSeriesCache(governor_limits, governor, epochs), governor, epochs


def entry(key, owner, *, n=N, fingerprint=(N, 0.0, 1.0), refs=1):
    series = np.zeros(n)
    series.flags.writeable = False
    return RmsSeriesEntry(key, series, series.nbytes, __import__("weakref").ref(owner), fingerprint, refs=refs)


def key(ws="ws", owner_id="src", channel="VA", f=50.0):
    return (ws, "source", owner_id, channel, f, RMS_ALGORITHM_VERSION)


def insert(cache, epochs, k, owner, **kw):
    e = entry(k, owner, **kw)
    ok = cache.insert(e, epochs.current(k[0]))
    cache.release(e)                                                                         # the producer's own reference
    return e, ok


class TestHitsAndMisses:
    def test_a_miss_then_a_hit_and_a_hit_takes_a_reference(self):
        cache, _, epochs = make()
        owner = Owner()
        assert cache.lookup(key(), owner, (N, 0.0, 1.0)) is None
        e, ok = insert(cache, epochs, key(), owner)
        assert ok
        hit = cache.lookup(key(), owner, (N, 0.0, 1.0))
        assert hit is e and hit.refs == 1
        cache.release(hit)
        assert cache.stats()["hits"] == 1 and cache.stats()["misses"] == 1 and cache.stats()["entries"] == 1

    def test_a_different_frequency_is_a_different_entry(self):
        cache, _, epochs = make()
        owner = Owner()
        insert(cache, epochs, key(f=50.0), owner)
        assert cache.lookup(key(f=60.0), owner, (N, 0.0, 1.0)) is None
        assert cache.lookup(key(f=50.0), owner, (N, 0.0, 1.0)) is not None

    def test_a_different_channel_recording_or_workspace_is_a_different_entry(self):
        cache, _, epochs = make()
        owner = Owner()
        insert(cache, epochs, key(), owner)
        for other in (key(channel="VB"), key(owner_id="other"), key(ws="ws2")):
            assert cache.lookup(other, owner, (N, 0.0, 1.0)) is None

    def test_a_different_algorithm_version_is_a_miss(self):
        cache, _, epochs = make()
        owner = Owner()
        insert(cache, epochs, key(), owner)
        assert cache.lookup(key()[:5] + ("another-kernel",), owner, (N, 0.0, 1.0)) is None

    def test_the_algorithm_version_is_the_hash_of_the_kernel_and_is_pinned(self):
        source = inspect.getsource(evaluate_rms).replace("\r\n", "\n")
        assert RMS_ALGORITHM_VERSION == hashlib.sha256(source.encode()).hexdigest()[:16]
        # Tripwire: editing `evaluate_rms` changes this value and every cache key. It forces a conscious update here, and the golden
        # vectors of R0 (`test_rms_golden_vectors.py`) must be regenerated and re-approved first.
        assert RMS_ALGORITHM_VERSION == "88fe29a0f31f0f84"


class TestWaveformIdentityAndTimeBase:
    def test_a_replaced_sample_owner_is_a_miss_and_the_stale_entry_is_dropped(self):
        cache, _, epochs = make()
        old, new = Owner(), Owner()
        insert(cache, epochs, key(), old)
        assert cache.lookup(key(), new, (N, 0.0, 1.0)) is None
        assert cache.stats()["stale_drops"] == 1 and cache.stats()["entries"] == 0

    def test_a_collected_owner_is_a_miss(self):
        cache, _, epochs = make()
        owner = Owner()
        insert(cache, epochs, key(), owner)
        del owner
        gc.collect()
        assert cache.lookup(key(), Owner(), (N, 0.0, 1.0)) is None

    @pytest.mark.parametrize("fingerprint", [(N + 1, 0.0, 1.0), (N, 0.5, 1.0), (N, 0.0, 2.0)])
    def test_a_changed_length_or_time_axis_is_a_miss(self, fingerprint):
        cache, _, epochs = make()
        owner = Owner()
        insert(cache, epochs, key(), owner)
        assert cache.lookup(key(), owner, fingerprint) is None

    def test_the_fingerprint_is_the_length_and_the_first_and_last_time(self):
        assert fingerprint_of(np.array([0.5, 1.0, 2.5])) == (3, 0.5, 2.5) and fingerprint_of(np.array([])) == (0, 0.0, 0.0)

    def test_a_dataframe_can_be_the_owner(self):
        frame = pd.DataFrame({"time": np.arange(5.0), "VA": np.arange(5.0)})
        cache, _, epochs = make()
        insert(cache, epochs, key(), frame)
        assert cache.lookup(key(), frame, (N, 0.0, 1.0)) is not None


class TestByteCapAndQuota:
    def test_the_least_recently_used_entry_goes_when_the_cache_is_full(self):
        cache, _, epochs = make()
        owner = Owner()
        for i in range(4):
            insert(cache, epochs, key(ws=f"w{i}", owner_id=f"s{i}"), owner)                    # 4 x 480 kB = 1.92 MB of 2 MiB
        assert cache.stats()["entries"] == 4
        touched = cache.lookup(key(ws="w0", owner_id="s0"), owner, (N, 0.0, 1.0))
        cache.release(touched)                                                                   # w0 is now the most recently used
        insert(cache, epochs, key(ws="w9", owner_id="s9"), owner)
        assert cache.lookup(key(ws="w1", owner_id="s1"), owner, (N, 0.0, 1.0)) is None          # the oldest was evicted
        assert cache.lookup(key(ws="w0", owner_id="s0"), owner, (N, 0.0, 1.0)) is not None
        assert cache.stats()["bytes"] <= SMALL.cache_bytes and cache.stats()["lru_evictions"] == 1

    def test_the_cache_never_exceeds_its_cap(self):
        cache, _, epochs = make()
        owner = Owner()
        for i in range(30):
            insert(cache, epochs, key(ws=f"w{i % 6}", owner_id=f"s{i}"), owner)
            assert cache.stats()["bytes"] <= SMALL.cache_bytes

    def test_one_workspace_cannot_take_more_than_its_quota_and_cannot_evict_another(self):
        cache, _, epochs = make()
        owner = Owner()
        insert(cache, epochs, key(ws="other", owner_id="o"), owner)
        for i in range(5):
            insert(cache, epochs, key(ws="busy", owner_id=f"s{i}"), owner)
        stats = cache.stats()
        assert stats["workspace_bytes"]["busy"] <= SMALL.workspace_quota_bytes                  # 1 MiB: two 480 kB entries
        assert cache.lookup(key(ws="other", owner_id="o"), owner, (N, 0.0, 1.0)) is not None   # untouched
        assert sum(1 for i in range(5) if cache.lookup(key(ws="busy", owner_id=f"s{i}"), owner, (N, 0.0, 1.0)) is not None) == 2
        assert cache.lookup(key(ws="busy", owner_id="s4"), owner, (N, 0.0, 1.0)) is not None   # the newest survive

    def test_an_entry_larger_than_the_cap_is_not_kept(self):
        cache, _, epochs = make()
        owner = Owner()
        e, ok = insert(cache, epochs, key(), owner, n=400_000)                                    # 3.2 MB > 2 MiB
        assert not ok and cache.stats()["entries"] == 0


class TestLifecycleInvalidation:
    def test_evicting_an_owner_removes_all_its_entries_only(self):
        cache, _, epochs = make()
        owner = Owner()
        insert(cache, epochs, key(f=50.0), owner, n=20_000)
        insert(cache, epochs, key(f=60.0), owner, n=20_000)
        insert(cache, epochs, key(owner_id="keep"), owner, n=20_000)
        assert cache.evict_owner("ws", "source", "src") == 2
        assert cache.lookup(key(owner_id="keep"), owner, (N, 0.0, 1.0)) is not None and cache.stats()["entries"] == 1

    def test_evicting_a_workspace_removes_everything_in_it(self):
        cache, _, epochs = make()
        owner = Owner()
        insert(cache, epochs, key(ws="a"), owner)
        insert(cache, epochs, key(ws="a", owner_id="x"), owner)
        insert(cache, epochs, key(ws="b"), owner)
        assert cache.evict_workspace("a") == 2 and cache.stats()["entries"] == 1 and cache.stats()["bytes"] == N * 8

    def test_a_calculated_owner_is_evicted_by_its_own_kind_only(self):
        cache, _, epochs = make()
        owner = Owner()
        insert(cache, epochs, ("ws", "calculated", "same-id", "", 50.0, RMS_ALGORITHM_VERSION), owner)
        insert(cache, epochs, ("ws", "source", "same-id", "VA", 50.0, RMS_ALGORITHM_VERSION), owner)
        assert cache.evict_owner("ws", "calculated", "same-id") == 1 and cache.stats()["entries"] == 1


class TestLateComputationProtection:
    def test_a_result_that_finishes_after_its_owner_was_deleted_is_not_cached(self):
        cache, _, epochs = make()
        owner = Owner()
        captured = epochs.current("ws")                                                           # the computation starts here
        cache.evict_owner("ws", "source", "src")                                                  # ... the source is deleted meanwhile
        late = entry(key(), owner)
        assert cache.insert(late, captured) is False
        assert cache.stats()["entries"] == 0 and cache.stats()["late_discards"] == 1

    def test_a_workspace_deleted_and_recreated_does_not_accept_a_computation_from_its_previous_life(self):
        cache, _, epochs = make()
        owner = Owner()
        before = epochs.current("ws")
        cache.evict_workspace("ws")
        assert epochs.current("ws") != before                                                     # a fresh, never reused epoch
        assert cache.insert(entry(key(), owner), before) is False

    def test_a_computation_started_after_the_deletion_is_cached_normally(self):
        cache, _, epochs = make()
        owner = Owner()
        cache.evict_owner("ws", "source", "src")
        assert cache.insert(entry(key(), owner), epochs.current("ws")) is True

    def test_epochs_are_unique_across_workspaces_and_bumps(self):
        epochs = Epochs()
        seen = {epochs.current("a"), epochs.current("b")}
        epochs.bump("a")
        seen.add(epochs.current("a"))
        epochs.drop("b")
        seen.add(epochs.current("b"))
        assert len(seen) == 4


class TestActiveArrayAccounting:
    def test_a_leased_entry_that_is_evicted_stays_counted_until_the_lease_is_released(self):
        cache, governor, epochs = make()
        owner = Owner()
        e = entry(key(), owner)                                                                    # refs=1: the lease
        assert cache.insert(e, epochs.current("ws"))
        cache.evict_owner("ws", "source", "src")
        assert e.series is not None and governor.stats()["orphan_bytes"] == e.nbytes and cache.stats()["entries"] == 0
        cache.release(e)
        assert governor.stats()["orphan_bytes"] == 0 and e.series is None

    def test_an_unleased_evicted_entry_frees_its_array_at_once(self):
        cache, governor, epochs = make()
        owner = Owner()
        e = entry(key(), owner, refs=1)
        cache.insert(e, epochs.current("ws"))
        cache.release(e)
        cache.evict_owner("ws", "source", "src")
        assert e.series is None and governor.stats()["orphan_bytes"] == 0

    def test_lru_eviction_of_a_leased_entry_is_accounted_too(self):
        cache, governor, epochs = make()
        owner = Owner()
        first = entry(key(ws="a", owner_id="1"), owner)
        cache.insert(first, epochs.current("a"))                                                  # keeps its lease
        for i in range(5):
            insert(cache, epochs, key(ws=f"w{i}", owner_id=f"s{i}"), owner)
        assert not first.cached and governor.stats()["orphan_bytes"] == first.nbytes
        cache.release(first)
        assert governor.stats()["orphan_bytes"] == 0

    def test_an_uncached_result_keeps_its_reservation_until_the_last_reference_goes(self):
        cache, governor, epochs = make()
        owner = Owner()
        reservation = governor.reserve(4 * MIB)
        e = entry(key(), owner, refs=2)                                                            # leader + one waiter
        assert cache.insert(e, epoch=-1) is False                                                  # invalidated: not kept
        e.hold = reservation.shrink(e.nbytes)
        cache.release(e)
        assert governor.stats()["reserved_bytes"] == e.nbytes
        cache.release(e)
        assert governor.stats()["reserved_bytes"] == 0 and e.series is None

    def test_references_are_counted(self):
        cache, _, epochs = make()
        owner = Owner()
        e = entry(key(), owner, refs=1)
        cache.insert(e, epochs.current("ws"))
        cache.add_refs(e, 3)
        assert e.refs == 4
        for _ in range(4):
            cache.release(e)
        assert e.refs == 0 and e.cached and e.series is not None                                   # cached and unreferenced: kept


class TestEligibilityStepCache:
    def test_hits_misses_and_the_count_bound(self):
        epochs = Epochs()
        cache = EligibilityStepCache(SMALL, epochs)
        owner = Owner()
        keys = [("ws", "source", f"s{i}", "VA", 50.0, "unknown") for i in range(4)]
        for i, k in enumerate(keys[:3]):
            assert cache.store(k, owner, (N, 0.0, 1.0), f"value{i}", epochs.current("ws"))
        assert cache.lookup(keys[0], owner, (N, 0.0, 1.0)) == "value0"                          # touches keys[0]
        cache.store(keys[3], owner, (N, 0.0, 1.0), "value3", epochs.current("ws"))
        assert cache.lookup(keys[1], owner, (N, 0.0, 1.0)) is None and cache.lookup(keys[0], owner, (N, 0.0, 1.0)) == "value0"
        assert cache.stats()["entries"] == 3 and cache.stats()["lru_evictions"] == 1

    def test_the_key_distinguishes_frequency_and_declared_form(self):
        epochs = Epochs()
        cache = EligibilityStepCache(SMALL, epochs)
        owner = Owner()
        cache.store(("ws", "source", "s", "VA", 50.0, "unknown"), owner, (N, 0.0, 1.0), "A", epochs.current("ws"))
        assert cache.lookup(("ws", "source", "s", "VA", 60.0, "unknown"), owner, (N, 0.0, 1.0)) is None
        assert cache.lookup(("ws", "source", "s", "VA", 50.0, "instantaneous"), owner, (N, 0.0, 1.0)) is None

    def test_identity_and_time_axis_are_checked(self):
        epochs = Epochs()
        cache = EligibilityStepCache(SMALL, epochs)
        owner, other = Owner(), Owner()
        k = ("ws", "source", "s", "VA", 50.0, "unknown")
        cache.store(k, owner, (N, 0.0, 1.0), "A", epochs.current("ws"))
        assert cache.lookup(k, other, (N, 0.0, 1.0)) is None and cache.stats()["stale_drops"] == 1
        cache.store(k, owner, (N, 0.0, 1.0), "A", epochs.current("ws"))
        assert cache.lookup(k, owner, (N, 0.0, 2.0)) is None

    def test_owner_and_workspace_eviction_and_late_stores(self):
        epochs = Epochs()
        cache = EligibilityStepCache(SMALL, epochs)
        owner = Owner()
        a, b = ("ws", "source", "a", "VA", 50.0, "u"), ("ws", "calculated", "b", "", 50.0, "u")
        for k in (a, b):
            cache.store(k, owner, (N, 0.0, 1.0), "v", epochs.current("ws"))
        assert cache.evict_owner("ws", "source", "a") == 1 and cache.lookup(a, owner, (N, 0.0, 1.0)) is None
        started = epochs.current("ws")
        epochs.bump("ws")                                                                          # a deletion (done by the series cache too)
        assert cache.store(a, owner, (N, 0.0, 1.0), "late", started) is False and cache.stats()["late_discards"] == 1
        assert cache.evict_workspace("ws") == 1 and cache.stats()["entries"] == 0

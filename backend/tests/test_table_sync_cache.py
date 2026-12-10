"""S5a-1: the bounded, revision-aware union-index cache (`app.services.table_sync_cache`) with stand-in indexes (the cache never looks inside one).

The sizes are whole mebibytes because the limits are configured in MiB. Threads are real; every wait is bounded, so a regression fails a test instead of
hanging it.
"""

from __future__ import annotations

import threading
import time

import pytest

from app.config import TableSyncLimits
from app.services.errors import (
    TableGroupRevisionChangedError,
    TableSyncBusyError,
    TableSyncResourceLimitError,
)
from app.services.table_sync_cache import TableSyncCache, TableSyncRuntime

MIB = 1024 * 1024


class Frame:
    """Stands in for a recording's DataFrame: anything weak-referenceable and unique."""


def limits(**kw) -> TableSyncLimits:
    base = dict(cache_mb=8, workspace_quota_percent=50, max_entry_mb=4, transient_budget_mb=16, max_builds=1, queue_timeout_s=1.0, build_bytes_per_row=64)
    base.update(kw)
    return TableSyncLimits(**base)


def key(token="t1", ws="w", session="s", group="g"):
    return (ws, session, group, token)


def get(cache, k, frames, *, nbytes=MIB, retained=None, peak=MIB, sources=("A", "B"), build=None):
    built = build or (lambda: (object(), nbytes))
    return cache.acquire(k, frames=tuple(frames), source_ids=frozenset(sources), retained_estimate=nbytes if retained is None else retained, peak_estimate=peak,
                         build=built)


def get_with_epoch(cache, k, frames, epoch, *, nbytes=MIB, peak=MIB, sources=("A", "B"), build=None):
    built = build or (lambda: (object(), nbytes))
    return cache.acquire(k, frames=tuple(frames), source_ids=frozenset(sources), retained_estimate=nbytes, peak_estimate=peak, build=built, epoch=epoch)


class TestHitsMissesAndIdentity:
    def test_a_second_request_for_the_same_revision_is_a_hit_on_the_same_object(self):
        cache, frames = TableSyncCache(limits()), (Frame(), Frame())
        with get(cache, key(), frames) as first:
            assert first.state == "built"
        with get(cache, key(), frames) as second:
            assert second.state == "hit" and second.entry is first.entry
        stats = cache.stats()
        assert (stats["hits"], stats["misses"], stats["builds"]) == (1, 1, 1) and stats["entries"] == 1 and stats["retained_bytes"] == MIB

    def test_an_entry_built_from_other_arrays_is_never_returned(self):
        cache = TableSyncCache(limits())
        old = (Frame(), Frame())
        get(cache, key(), old).release()
        new = (Frame(), Frame())                                  # same key, but the recordings were replaced
        with get(cache, key(), new) as lease:
            assert lease.state == "built"
        assert cache.stats()["stale_drops"] == 1 and cache.stats()["entries"] == 1

    def test_a_different_session_workspace_group_or_token_is_a_different_entry(self):
        cache, frames = TableSyncCache(limits(cache_mb=16, max_entry_mb=4)), (Frame(),)
        for k in (key(), key(session="s2"), key(ws="w2"), key(group="g2"), key(token="t2")):
            with get(cache, k, frames) as lease:
                assert lease.state == "built"
        assert cache.stats()["builds"] == 5

    def test_a_newer_revision_of_a_slot_replaces_every_older_one(self):
        cache, frames = TableSyncCache(limits()), (Frame(),)
        for token in ("r1", "r2", "r3"):
            get(cache, key(token=token), frames).release()
        stats = cache.stats()
        assert stats["entries"] == 1 and stats["slot_evictions"] == 2 and stats["retained_bytes"] == MIB      # no historical accumulation


class TestBounds:
    def test_lru_eviction_keeps_the_cache_within_its_cap(self):
        cache = TableSyncCache(limits(cache_mb=4, workspace_quota_percent=100, max_entry_mb=2))
        frames = (Frame(),)
        for i in range(10):
            get(cache, key(group=f"g{i}"), frames, nbytes=MIB).release()
            assert cache.stats()["retained_bytes"] <= 4 * MIB
        stats = cache.stats()
        assert stats["entries"] == 4 and stats["lru_evictions"] == 6 and stats["peak_cached_bytes"] <= 4 * MIB
        with get(cache, key(group="g9"), frames) as newest:                      # the most recent survive, the oldest do not
            assert newest.state == "hit"
        with get(cache, key(group="g0"), frames) as oldest:
            assert oldest.state == "built"

    def test_the_workspace_quota_isolates_workspaces(self):
        cache = TableSyncCache(limits(cache_mb=8, workspace_quota_percent=50, max_entry_mb=2))
        frames = (Frame(),)
        get(cache, key(ws="other"), frames, nbytes=2 * MIB).release()
        for i in range(6):
            get(cache, key(ws="mine", group=f"g{i}"), frames, nbytes=2 * MIB).release()
        stats = cache.stats()
        assert stats["workspace_bytes"]["mine"] <= 4 * MIB and stats["workspace_bytes"]["other"] == 2 * MIB      # one workspace cannot take the whole cache

    def test_an_entry_over_the_largest_allowed_is_refused_before_anything_is_built(self):
        cache, calls = TableSyncCache(limits(max_entry_mb=2, cache_mb=8)), []
        with pytest.raises(TableSyncResourceLimitError):
            get(cache, key(), (Frame(),), retained=3 * MIB, build=lambda: calls.append(1) or (object(), MIB))
        assert calls == [] and cache.stats()["resource_refusals"] == 1 and cache.stats()["building_bytes"] == 0

    def test_an_entry_that_turns_out_larger_than_estimated_is_refused_and_not_cached(self):
        cache = TableSyncCache(limits(max_entry_mb=2, cache_mb=8))
        with pytest.raises(TableSyncResourceLimitError):
            get(cache, key(), (Frame(),), nbytes=3 * MIB, retained=MIB)
        stats = cache.stats()
        assert stats["entries"] == 0 and stats["retained_bytes"] == 0 and stats["building_bytes"] == 0 and stats["builds_running"] == 0

    def test_a_build_needing_more_working_memory_than_the_budget_is_refused_not_attempted(self):
        cache, calls = TableSyncCache(limits(transient_budget_mb=4)), []
        with pytest.raises(TableSyncResourceLimitError):
            get(cache, key(), (Frame(),), peak=5 * MIB, build=lambda: calls.append(1) or (object(), MIB))
        assert calls == []

    def test_working_memory_in_use_by_another_build_makes_the_next_wait_then_report_busy(self):
        cache = TableSyncCache(limits(transient_budget_mb=4, max_builds=2, queue_timeout_s=0.3))
        started, release = threading.Event(), threading.Event()

        def slow():
            started.set()
            assert release.wait(5)
            return object(), MIB
        worker = threading.Thread(target=lambda: get(cache, key(group="slow"), (Frame(),), peak=3 * MIB, build=slow).release())
        worker.start()
        assert started.wait(5)
        began = time.monotonic()
        with pytest.raises(TableSyncBusyError) as caught:
            get(cache, key(group="other"), (Frame(),), peak=3 * MIB)
        assert 0.25 <= time.monotonic() - began < 3 and caught.value.retry_after_s > 0
        release.set()
        worker.join(5)
        assert cache.stats()["building_bytes"] == 0 and cache.stats()["busy_refusals"] == 1
        with get(cache, key(group="other"), (Frame(),), peak=3 * MIB) as lease:                 # the resource is back
            assert lease.state == "built"

    def test_build_slots_serialise_builds_of_different_groups(self):
        cache = TableSyncCache(limits(max_builds=1, transient_budget_mb=64, queue_timeout_s=5))
        inside, overlap = [0], [0]
        guard = threading.Lock()

        def build():
            with guard:
                inside[0] += 1
                overlap[0] = max(overlap[0], inside[0])
            time.sleep(0.05)
            with guard:
                inside[0] -= 1
            return object(), MIB
        threads = [threading.Thread(target=lambda i=i: get(cache, key(group=f"g{i}"), (Frame(),), build=build).release()) for i in range(4)]
        [t.start() for t in threads]
        [t.join(10) for t in threads]
        assert overlap[0] == 1 and cache.stats()["builds"] == 4


class TestSingleFlight:
    def test_concurrent_requests_for_one_index_build_it_once(self):
        cache, frames = TableSyncCache(limits(queue_timeout_s=5)), (Frame(),)
        builds, gate, states = [], threading.Event(), []

        def build():
            builds.append(1)
            assert gate.wait(5)
            return object(), MIB

        def worker():
            with get(cache, key(), frames, build=build) as lease:
                states.append(lease.state)
        threads = [threading.Thread(target=worker) for _ in range(6)]
        [t.start() for t in threads]
        time.sleep(0.2)
        gate.set()
        [t.join(10) for t in threads]
        assert len(builds) == 1 and sorted(states) == ["built"] + ["hit"] * 5
        stats = cache.stats()
        assert stats["builds"] == 1 and stats["single_flight_waits"] >= 1 and stats["builds_running"] == 0 and stats["building_bytes"] == 0

    def test_requests_for_one_key_that_wait_for_a_build_slot_still_build_it_once(self):
        # the slot is held by another group's slow build; four requests for the SAME key queue for it. They must share one build, not start four.
        cache = TableSyncCache(limits(max_builds=1, transient_budget_mb=64, queue_timeout_s=10))
        started, release, builds, states = threading.Event(), threading.Event(), [], []

        def slow():
            started.set()
            assert release.wait(10)
            return object(), MIB

        holder = threading.Thread(target=lambda: get(cache, key(group="holder"), (Frame(),), build=slow).release())
        holder.start()
        assert started.wait(5)
        frames = (Frame(),)

        def worker():
            with get(cache, key(group="shared"), frames, build=lambda: builds.append(1) or (object(), MIB)) as lease:
                states.append(lease.state)
        threads = [threading.Thread(target=worker) for _ in range(4)]
        [t.start() for t in threads]
        time.sleep(0.3)
        release.set()
        [t.join(10) for t in threads]
        holder.join(10)
        assert len(builds) == 1 and sorted(states) == ["built", "hit", "hit", "hit"]
        assert cache.stats()["builds"] == 2 and cache.stats()["slot_evictions"] == 0

    def test_a_builder_that_gives_up_waiting_lets_the_next_request_try_instead_of_wedging_the_key(self):
        cache = TableSyncCache(limits(max_builds=1, transient_budget_mb=64, queue_timeout_s=0.2))
        started, release = threading.Event(), threading.Event()
        holder = threading.Thread(target=lambda: get(cache, key(group="holder"), (Frame(),), build=lambda: (started.set(), release.wait(10), (object(), MIB))[2]).release())
        holder.start()
        assert started.wait(5)
        with pytest.raises(TableSyncBusyError):
            get(cache, key(group="k"), (Frame(),))
        release.set()
        holder.join(10)
        with get(cache, key(group="k"), (Frame(),)) as lease:
            assert lease.state == "built"
        assert cache.stats()["builds_running"] == 0

    def test_a_deterministic_refusal_reaches_every_waiter_without_rebuilding(self):
        cache, frames = TableSyncCache(limits(queue_timeout_s=5)), (Frame(),)
        gate, outcomes, builds = threading.Event(), [], []

        def build():
            builds.append(1)
            gate.wait(5)
            raise TableSyncResourceLimitError("too big")

        def worker():
            try:
                get(cache, key(), frames, build=build).release()
            except TableSyncResourceLimitError:
                outcomes.append("refused")
        threads = [threading.Thread(target=worker) for _ in range(4)]
        [t.start() for t in threads]
        time.sleep(0.2)
        gate.set()
        [t.join(10) for t in threads]
        assert outcomes == ["refused"] * 4 and len(builds) == 1

    def test_an_unexpected_failure_releases_everything_and_the_next_request_rebuilds(self):
        cache, frames = TableSyncCache(limits()), (Frame(),)
        with pytest.raises(RuntimeError):
            get(cache, key(), frames, build=lambda: (_ for _ in ()).throw(RuntimeError("boom")))
        stats = cache.stats()
        assert (stats["entries"], stats["builds_running"], stats["building_bytes"], stats["build_failures"]) == (0, 0, 0, 1)
        with get(cache, key(), frames) as lease:
            assert lease.state == "built"

    def test_a_waiter_retries_after_an_unexpected_failure_of_the_builder(self):
        cache, frames = TableSyncCache(limits(queue_timeout_s=5)), (Frame(),)
        gate, result = threading.Event(), []

        def failing():
            gate.wait(5)
            raise RuntimeError("boom")

        def first():
            try:
                get(cache, key(), frames, build=failing).release()
            except RuntimeError:
                result.append("failed")

        def second():
            with get(cache, key(), frames) as lease:
                result.append(lease.state)
        t1 = threading.Thread(target=first)
        t1.start()
        time.sleep(0.15)
        t2 = threading.Thread(target=second)
        t2.start()
        time.sleep(0.15)
        gate.set()
        t1.join(10)
        t2.join(10)
        assert sorted(result) == ["built", "failed"]


class TestLifecycleAndStaleness:
    def test_a_source_removal_evicts_only_what_it_took_part_in(self):
        cache, frames = TableSyncCache(limits(cache_mb=16, max_entry_mb=4)), (Frame(),)
        get(cache, key(group="g1"), frames, sources=("A", "B")).release()
        get(cache, key(group="g2"), frames, sources=("C", "D")).release()
        assert cache.evict_source("w", "A") == 1
        assert cache.stats()["entries"] == 1 and cache.stats()["retained_bytes"] == MIB
        with get(cache, key(group="g2"), frames, sources=("C", "D")) as survivor:
            assert survivor.state == "hit"

    def test_a_session_clear_evicts_only_that_page(self):
        cache, frames = TableSyncCache(limits(cache_mb=16, max_entry_mb=4)), (Frame(),)
        get(cache, key(session="p1"), frames).release()
        get(cache, key(session="p2"), frames).release()
        assert cache.evict_session("w", "p1") == 1 and cache.stats()["entries"] == 1

    def test_a_workspace_reset_releases_every_entry_and_its_accounting(self):
        cache, frames = TableSyncCache(limits(cache_mb=16, max_entry_mb=4)), (Frame(),)
        for g in ("g1", "g2"):
            get(cache, key(group=g), frames).release()
        get(cache, key(ws="keep"), frames).release()
        assert cache.evict_workspace("w") == 2
        stats = cache.stats()
        assert stats["entries"] == 1 and stats["retained_bytes"] == MIB and "w" not in stats["workspace_bytes"]

    def test_a_build_that_was_invalidated_while_running_is_discarded_not_inserted(self):
        cache, frames = TableSyncCache(limits(queue_timeout_s=5)), (Frame(),)
        started, proceed, outcome = threading.Event(), threading.Event(), []

        def build():
            started.set()
            assert proceed.wait(5)
            return object(), MIB

        def worker():
            try:
                get(cache, key(), frames, build=build).release()
            except TableGroupRevisionChangedError:
                outcome.append("stale")
        thread = threading.Thread(target=worker)
        thread.start()
        assert started.wait(5)
        cache.evict_source("w", "A")                            # a source of the workspace was removed meanwhile
        proceed.set()
        thread.join(10)
        stats = cache.stats()
        assert outcome == ["stale"] and stats["entries"] == 0 and stats["late_discards"] == 1 and stats["building_bytes"] == 0

    def test_a_workspace_reset_during_a_build_also_discards_it(self):
        cache, frames = TableSyncCache(limits(queue_timeout_s=5)), (Frame(),)
        started, proceed, outcome = threading.Event(), threading.Event(), []

        def build():
            started.set()
            proceed.wait(5)
            return object(), MIB

        def worker():
            try:
                get(cache, key(), frames, build=build).release()
            except TableGroupRevisionChangedError:
                outcome.append("stale")
        thread = threading.Thread(target=worker)
        thread.start()
        started.wait(5)
        cache.evict_workspace("w")
        proceed.set()
        thread.join(10)
        assert outcome == ["stale"] and cache.stats()["entries"] == 0

    def test_an_evicted_entry_still_in_use_stays_accounted_until_its_lease_is_released(self):
        cache = TableSyncCache(limits(cache_mb=4, workspace_quota_percent=100, max_entry_mb=2, transient_budget_mb=16))
        frames = (Frame(),)
        lease = get(cache, key(group="g0"), frames, nbytes=2 * MIB)
        cache.evict_source("w", "A")
        stats = cache.stats()
        assert stats["entries"] == 0 and stats["retained_bytes"] == 0 and stats["orphan_bytes"] == 2 * MIB and lease.index is not None
        lease.release()
        lease.release()                                          # idempotent
        assert cache.stats()["orphan_bytes"] == 0 and lease.entry.index is None

    def test_orphan_memory_counts_against_the_working_memory_budget(self):
        cache = TableSyncCache(limits(cache_mb=4, workspace_quota_percent=100, max_entry_mb=2, transient_budget_mb=4, queue_timeout_s=0.2))
        frames = (Frame(),)
        lease = get(cache, key(group="g0"), frames, nbytes=2 * MIB, peak=MIB)
        cache.evict_source("w", "A")
        with pytest.raises(TableSyncBusyError):                  # 2 MiB orphan + 3 MiB wanted > 4 MiB
            get(cache, key(group="g1"), frames, peak=3 * MIB)
        lease.release()
        with get(cache, key(group="g1"), frames, peak=3 * MIB) as ok:
            assert ok.state == "built"


class TestRuntimeAndStress:
    def test_the_runtime_exposes_the_lifecycle_operations_and_its_limits(self):
        runtime = TableSyncRuntime(limits())
        frames = (Frame(),)
        get(runtime.cache, key(), frames).release()
        assert runtime.stats()["entries"] == 1 and runtime.limits.max_entry_mb == 4
        assert runtime.evict_source("w", "A") == 1
        get(runtime.cache, key(), frames).release()
        assert runtime.evict_session("w", "s") == 1
        get(runtime.cache, key(), frames).release()
        assert runtime.evict_workspace("w") == 1 and runtime.stats()["entries"] == 0

    def test_concurrent_mixed_traffic_never_exceeds_the_limits_and_always_settles(self):
        config = limits(cache_mb=6, workspace_quota_percent=100, max_entry_mb=2, transient_budget_mb=8, max_builds=2, queue_timeout_s=10)
        cache = TableSyncCache(config)
        frames = {i: (Frame(),) for i in range(6)}
        errors, peak_seen = [], [0]

        def worker(seed):
            import random
            rng = random.Random(seed)
            for _ in range(40):
                group = rng.randrange(6)
                try:
                    with get(cache, key(group=f"g{group}", token=f"t{rng.randrange(2)}"), frames[group], nbytes=rng.choice((MIB, 2 * MIB)),
                             peak=MIB, sources=(f"s{group}",)) as lease:
                        peak_seen[0] = max(peak_seen[0], cache.stats()["retained_bytes"])
                        assert lease.index is not None
                        time.sleep(0.001)
                    if rng.random() < 0.1:
                        cache.evict_source("w", f"s{rng.randrange(6)}")
                except (TableGroupRevisionChangedError, TableSyncBusyError):
                    pass
                except BaseException as exc:                     # noqa: BLE001 - collected and asserted below
                    errors.append(repr(exc))
        threads = [threading.Thread(target=worker, args=(s,)) for s in range(8)]
        [t.start() for t in threads]
        [t.join(60) for t in threads]
        stats = cache.stats()
        assert errors == [] and peak_seen[0] <= 6 * MIB
        assert stats["building_bytes"] == 0 and stats["builds_running"] == 0 and stats["orphan_bytes"] == 0 and stats["retained_bytes"] <= 6 * MIB
        assert sum(stats["workspace_bytes"].values()) == stats["retained_bytes"]


class TestARequestThatReadTheWorkspaceBeforeAnEvictionNeverInsertsAfterIt:
    def test_an_acquire_with_a_stale_epoch_is_refused_and_builds_nothing(self):
        cache, calls = TableSyncCache(limits()), []
        epoch = cache.epoch("w")                                    # the request read the workspace at this epoch ...
        cache.evict_source("w", "A")                                # ... then a source was removed
        with pytest.raises(TableGroupRevisionChangedError):
            get_with_epoch(cache, key(), (Frame(),), epoch, build=lambda: calls.append(1) or (object(), MIB))
        stats = cache.stats()
        assert calls == [] and stats["entries"] == 0 and stats["retained_bytes"] == 0 and stats["stale_refusals"] == 1 and stats["builds_running"] == 0

    def test_a_workspace_reset_between_the_read_and_the_acquire_is_refused_too(self):
        cache = TableSyncCache(limits())
        epoch = cache.epoch("w")
        cache.evict_workspace("w")
        with pytest.raises(TableGroupRevisionChangedError):
            get_with_epoch(cache, key(), (Frame(),), epoch)
        assert cache.stats()["entries"] == 0

    def test_a_request_that_read_after_the_eviction_is_served_normally(self):
        cache = TableSyncCache(limits())
        cache.evict_source("w", "A")
        with get_with_epoch(cache, key(), (Frame(),), cache.epoch("w")) as lease:
            assert lease.state == "built"

    def test_a_waiter_whose_epoch_moved_while_it_waited_is_refused_instead_of_becoming_the_builder(self):
        cache, frames = TableSyncCache(limits(queue_timeout_s=5)), (Frame(),)
        started, proceed, outcome = threading.Event(), threading.Event(), []

        def slow():
            started.set()
            proceed.wait(5)
            return object(), MIB

        def builder():
            try:
                get_with_epoch(cache, key(), frames, cache.epoch("w"), build=slow).release()
            except TableGroupRevisionChangedError:
                outcome.append("builder stale")

        def waiter():
            epoch = cache.epoch("w")
            try:
                get_with_epoch(cache, key(), frames, epoch).release()
                outcome.append("waiter served")
            except TableGroupRevisionChangedError:
                outcome.append("waiter stale")
        t1 = threading.Thread(target=builder)
        t1.start()
        assert started.wait(5)
        t2 = threading.Thread(target=waiter)
        t2.start()
        time.sleep(0.2)
        cache.evict_source("w", "A")
        proceed.set()
        t1.join(10)
        t2.join(10)
        assert sorted(outcome) == ["builder stale", "waiter stale"] and cache.stats()["entries"] == 0


class TestPeekIsReadOnly:
    def test_peek_reports_a_valid_entry_without_touching_anything_and_nothing_for_a_stale_one(self):
        class Index:
            rows, key_min, key_max, coincident_keys = 3, 0, 9, 1
        cache, frames = TableSyncCache(limits()), (Frame(),)
        assert cache.peek(key(), frames=frames) is None
        cache.acquire(key(), frames=frames, source_ids=frozenset({"A"}), retained_estimate=MIB, peak_estimate=MIB, build=lambda: (Index(), MIB)).release()
        cache.acquire(key(group="g2"), frames=frames, source_ids=frozenset({"A"}), retained_estimate=MIB, peak_estimate=MIB, build=lambda: (Index(), MIB)).release()
        order, before = list(cache._entries), cache.stats()
        info = cache.peek(key(), frames=frames)
        assert info is not None and (info.rows, info.key_max, info.nbytes) == (3, 9, MIB)
        assert list(cache._entries) == order                                             # the LRU order is untouched (the first entry stays the oldest)
        assert cache.peek(key(), frames=(Frame(),)) is None and cache.stats()["entries"] == 2      # other arrays: reported absent, NOT dropped
        after = cache.stats()
        assert {k: v for k, v in after.items() if k != "peeks"} == {k: v for k, v in before.items() if k != "peeks"} and after["peeks"] == 3


class TestBuildDiagnosticTimer:
    """S5c-6 OP-B2: `build_ms` is a diagnostic read from its own high-resolution timer; the queue deadlines keep the cache's `clock`, and no decision uses it."""

    def test_build_ms_is_the_timer_elapsed_in_milliseconds_and_never_negative(self):
        ticks = iter([10.0, 10.025])
        cache = TableSyncCache(limits(), timer=lambda: next(ticks))
        with get(cache, key(), (Frame(),)) as lease:
            assert lease.entry.build_ms == pytest.approx(25.0)
        assert cache.stats()["last_build_ms"] == pytest.approx(25.0)
        real = TableSyncCache(limits())                                  # the real timer: a non-negative number of milliseconds
        with get(real, key(), (Frame(),)) as lease:
            assert lease.entry.build_ms >= 0.0

    def test_the_timer_and_the_clock_are_independent(self):
        # a stuck deadline clock does not change build_ms, and a stuck timer does not change the queue behaviour
        clock_calls = []
        cache = TableSyncCache(limits(), clock=lambda: clock_calls.append(1) or 100.0, timer=lambda: 7.0)
        with get(cache, key(), (Frame(),)) as lease:
            assert lease.entry.build_ms == 0.0
        assert clock_calls, "the deadline still reads the clock"

    def test_build_ms_does_not_influence_admission_or_the_cache_outcome(self):
        slow = TableSyncCache(limits(cache_mb=16, max_entry_mb=4), timer=iter([0.0, 5000.0]).__next__)      # a build that "took" five seconds
        fast = TableSyncCache(limits(cache_mb=16, max_entry_mb=4), timer=iter([0.0, 0.0]).__next__)
        with get(slow, key(), (Frame(),)) as a, get(fast, key(), (Frame(),)) as b:
            assert (a.state, a.entry.nbytes, a.entry.cached) == (b.state, b.entry.nbytes, b.entry.cached)
        assert {k: v for k, v in slow.stats().items() if k != "last_build_ms"} == {k: v for k, v in fast.stats().items() if k != "last_build_ms"}

    def test_the_default_timer_is_finer_than_the_millisecond(self):
        # the point of the correction: the default resolves a sub-millisecond build (the monotonic clock of Windows ticks every 15.6 ms)
        samples = set()
        deadline = time.perf_counter() + 0.5
        while len(samples) < 3 and time.perf_counter() < deadline:
            samples.add(time.perf_counter())
        steps = sorted(b - a for a, b in zip(sorted(samples), sorted(samples)[1:]))
        assert steps and steps[0] < 1e-3

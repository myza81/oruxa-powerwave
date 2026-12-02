"""RMS Waveform Toggle R3 -- the governed, cached RMS series service (`app.services.rms_series_service`).

Covers: the series is bit-for-bit the unchanged kernel's (and a propagate-policy Calculated Channel RMS's), the size and admission
refusals happen before any expensive work, one computation is shared by concurrent requests, the limits are enforced and every
reservation, slot and count is released on every path, and a computation that finishes after its owner was deleted is not kept.
"""

from __future__ import annotations

import random
import threading
import time
from dataclasses import replace

import numpy as np
import pytest

import app.services.rms_governor as governor_module
import app.services.rms_series_service as service_module
from app.config import RmsDisplayLimits
from app.domain.calculated_channel import OP_RMS, OP_REVERSE_POLARITY, evaluate_rms
from app.services.calculated_channel_service import create_calculated_channel
from app.services.errors import (
    InvalidNominalFrequencyError,
    RmsBusyError,
    RmsComputationError,
    RmsNotReleasedError,
    RmsTooLargeError,
)
from app.services.rms_series_service import RmsDisplayRuntime
from tests.rms_display_support import F0, new_world, single_source, sine, src_ref, timebase

MIB = 1024 * 1024
T = timebase(3.0)                                                                            # 15,000 samples at 5 kHz
LIMITS = RmsDisplayLimits()


def runtime_and_world(values=None, time_axis=T, *, released=True, extra=None, source_kwargs=None, **limit_overrides):
    runtime = RmsDisplayRuntime(replace(LIMITS, **limit_overrides), released=released)
    world = new_world()
    world.add(single_source(sine(time_axis) if values is None else values, time_axis, extra_channels=extra, **(source_kwargs or {})))
    return runtime, world


def lease(runtime, world, ref=None, f=F0):
    return runtime.series_service.lease_series(world.workspace, ref or src_ref(), f, source_registry=world.sources, calc_registry=world.calcs)


def quiescent(runtime):
    """Nothing is in flight and no slot is held. (Reserved bytes are asserted where a test knows whether a result is still held.)"""
    stats = runtime.stats()
    governor = stats["governor"]
    assert governor["inflight_rms"] == 0 and governor["inflight_eligibility"] == 0 and governor["compute_slots_in_use"] == 0, governor
    return stats


class Kernel:
    """A spy around the kernel that can be gated, made to fail, and counts its calls."""

    def __init__(self, monkeypatch):
        self.calls, self.gate, self.entered, self.error = 0, threading.Event(), threading.Event(), None
        self.gate.set()
        self._lock = threading.Lock()
        self._real = evaluate_rms
        monkeypatch.setattr(service_module, "evaluate_rms", self)

    def hold(self):
        self.gate.clear()

    def __call__(self, *args):
        with self._lock:
            self.calls += 1
        self.entered.set()
        assert self.gate.wait(30), "the test never released the kernel"
        if self.error is not None:
            raise self.error
        return self._real(*args)


def run_in_threads(count, target):
    results = [None] * count

    def runner(i):
        try:
            results[i] = ("ok", target(i))
        except BaseException as exc:                                                         # noqa: BLE001 -- the outcome is the thing recorded
            results[i] = ("error", exc)

    threads = [threading.Thread(target=runner, args=(i,)) for i in range(count)]
    for t in threads:
        t.start()
    return threads, results


def join(threads, timeout=30):
    for t in threads:
        t.join(timeout)
        assert not t.is_alive(), "a worker thread never finished"


def wait_for(condition, timeout=10.0):
    deadline = time.monotonic() + timeout
    while time.monotonic() < deadline:
        if condition():
            return
        time.sleep(0.005)
    raise AssertionError("the condition was never met")


class TestTheSeriesIsTheUnchangedKernelsResult:
    def test_it_is_bit_for_bit_the_kernel_applied_to_the_channels_own_samples(self):
        runtime, world = runtime_and_world()
        with lease(runtime, world) as held:
            source = world.sources.get(world.workspace, "src1").record.waveform_data
            expected = evaluate_rms(source["time"].to_numpy(), source["VA"].to_numpy(), F0)
            assert np.array_equal(held.series, expected, equal_nan=True) and held.series.tobytes() == expected.tobytes()
            assert np.shares_memory(held.time, source["time"].to_numpy()) and held.frequency_hz == F0 and not held.from_cache

    def test_it_equals_a_calculated_channel_rms_created_with_the_default_propagate_policy(self):
        runtime, world = runtime_and_world()
        channel = create_calculated_channel(
            workspace_id=world.workspace, name="RMS(VA)", operation=OP_RMS, inputs=[src_ref()],
            parameters={"nominal_frequency_hz": F0}, source_registry=world.sources, calc_registry=world.calcs)
        with lease(runtime, world) as held:
            assert held.series.tobytes() == channel.values.tobytes()

    def test_it_holds_for_an_irregular_record_too(self):
        half = 6000
        t = np.concatenate([np.arange(half) / 5000.0, half / 5000.0 + np.arange(4000) / 2000.0])
        runtime, world = runtime_and_world(sine(t), t)
        with lease(runtime, world) as held:
            assert held.series.tobytes() == evaluate_rms(t, sine(t), F0).tobytes()

    def test_a_calculated_channel_is_served_from_its_own_stored_samples(self):
        runtime, world = runtime_and_world()
        negated = create_calculated_channel(
            workspace_id=world.workspace, name="neg", operation=OP_REVERSE_POLARITY, inputs=[src_ref()], parameters={},
            source_registry=world.sources, calc_registry=world.calcs)
        from app.domain.calculated_channel import ChannelRef
        with lease(runtime, world, ChannelRef(kind="calculated", calculated_channel_id=negated.id)) as held:
            assert held.series.tobytes() == evaluate_rms(negated.time, negated.values, F0).tobytes()

    def test_the_series_is_read_only_and_a_released_lease_gives_nothing_back(self):
        runtime, world = runtime_and_world()
        held = lease(runtime, world)
        with pytest.raises(ValueError):
            held.series[0] = 1.0
        held.release()
        held.release()                                                                       # idempotent
        assert held.series is None

    def test_the_context_releases_the_lease_when_the_caller_raises(self):
        runtime, world = runtime_and_world()
        with pytest.raises(RuntimeError):
            with lease(runtime, world):
                raise RuntimeError("the caller failed")
        entry = next(iter(runtime.series_cache._entries.values()))
        assert entry.refs == 0

    def test_the_kernel_is_not_modified_and_not_called_by_anything_else(self):
        import inspect
        source = inspect.getsource(service_module)
        assert source.count("evaluate_rms(") == 1                                             # the one call, in `_compute`


class TestRequestValidationAndRelease:
    def test_an_unusable_frequency_is_refused_and_nothing_is_computed(self, monkeypatch):
        runtime, world = runtime_and_world()
        kernel = Kernel(monkeypatch)
        for bad in (0.0, -50.0, float("nan"), float("inf"), 0.5, 1001.0):
            with pytest.raises(InvalidNominalFrequencyError):
                lease(runtime, world, f=bad)
        assert kernel.calls == 0
        quiescent(runtime)

    def test_production_computes_nothing_until_its_sizing_is_approved(self, monkeypatch):
        runtime, world = runtime_and_world(released=False)
        kernel = Kernel(monkeypatch)
        with pytest.raises(RmsNotReleasedError) as caught:
            lease(runtime, world)
        assert caught.value.code == "rms_display_not_released" and kernel.calls == 0
        quiescent(runtime)

    def test_an_unknown_channel_is_the_existing_not_found_and_leaks_nothing(self):
        runtime, world = runtime_and_world()
        from app.services.errors import ChannelNotFoundError
        with pytest.raises(ChannelNotFoundError):
            lease(runtime, world, src_ref(channel="NOPE"))
        quiescent(runtime)


class TestCachingBehaviour:
    def test_the_second_request_is_a_hit_that_computes_nothing_and_returns_the_same_array(self, monkeypatch):
        runtime, world = runtime_and_world()
        kernel = Kernel(monkeypatch)
        with lease(runtime, world) as first:
            with lease(runtime, world) as second:
                assert kernel.calls == 1 and second.from_cache and second.series is first.series
        stats = runtime.stats()
        assert stats["series_cache"]["hits"] == 1 and stats["series_cache"]["entries"] == 1 and stats["series_service"]["computations"] == 1

    def test_a_different_frequency_is_computed_again_and_both_are_kept(self, monkeypatch):
        runtime, world = runtime_and_world()
        kernel = Kernel(monkeypatch)
        with lease(runtime, world, f=50.0) as a, lease(runtime, world, f=60.0) as b:
            assert kernel.calls == 2 and not np.array_equal(a.series, b.series, equal_nan=True)
        assert runtime.stats()["series_cache"]["entries"] == 2

    def test_returning_to_an_earlier_frequency_hits_its_own_entry(self, monkeypatch):
        runtime, world = runtime_and_world()
        kernel = Kernel(monkeypatch)
        for f in (50.0, 60.0, 50.0, 60.0):
            with lease(runtime, world, f=f):
                pass
        assert kernel.calls == 2 and runtime.stats()["series_cache"]["hits"] == 2

    def test_replacing_the_recordings_samples_is_a_miss_even_with_the_same_ids(self, monkeypatch):
        runtime, world = runtime_and_world()
        kernel = Kernel(monkeypatch)
        with lease(runtime, world):
            pass
        world.sources.remove(world.workspace, "src1")
        world.add(single_source(sine(T) * 2.0, T))                                          # re-uploaded: same ids, new samples
        with lease(runtime, world) as again:
            assert not again.from_cache and kernel.calls == 2
            assert again.series.tobytes() == evaluate_rms(T, sine(T) * 2.0, F0).tobytes()

    def test_a_changed_time_axis_is_a_miss(self, monkeypatch):
        runtime, world = runtime_and_world()
        kernel = Kernel(monkeypatch)
        with lease(runtime, world):
            pass
        frame = world.sources.get(world.workspace, "src1").record.waveform_data
        frame["time"] = frame["time"] * 1.01                                                 # same DataFrame object, different time axis
        with lease(runtime, world) as again:
            assert not again.from_cache and kernel.calls == 2


class TestOversizeRefusal:
    def test_a_series_above_the_largest_cacheable_entry_is_refused_before_any_work(self, monkeypatch):
        runtime, world = runtime_and_world(extra=None, max_entry_mb=1)
        n = (1 * MIB) // 8 + 1
        world.sources.remove(world.workspace, "src1")
        world.add(single_source(np.zeros(n), np.arange(n) / 5000.0))
        kernel = Kernel(monkeypatch)
        monkeypatch.setattr(governor_module, "classify_spacing", lambda *_: pytest.fail("the spacing must not be examined"))
        with pytest.raises(RmsTooLargeError) as caught:
            lease(runtime, world)
        assert caught.value.code == "rms_too_large" and kernel.calls == 0
        stats = quiescent(runtime)
        assert stats["governor"]["reserved_bytes"] == 0 and stats["governor"]["too_large_refusals"] == 1 and stats["series_cache"]["entries"] == 0

    def test_at_the_approved_limits_the_uniform_capacity_boundary_is_refused_without_computing(self, monkeypatch):
        n = 2 * 1024 * 1024 + 1
        t = np.arange(n) / 5000.0
        runtime, world = runtime_and_world(np.zeros(n), t)
        kernel = Kernel(monkeypatch)
        with pytest.raises(RmsTooLargeError):
            lease(runtime, world)
        assert kernel.calls == 0
        quiescent(runtime)

    def test_an_irregular_record_above_the_cap_is_refused_without_computing(self, monkeypatch):
        n = 1_000_002
        half = n // 2
        t = np.concatenate([np.arange(half) / 5000.0, half / 5000.0 + np.arange(n - half) / 2000.0])
        runtime, world = runtime_and_world(np.zeros(n), t)
        kernel = Kernel(monkeypatch)
        with pytest.raises(RmsTooLargeError):
            lease(runtime, world)
        assert kernel.calls == 0
        quiescent(runtime)

    def test_the_refusal_leaves_the_recording_untouched_and_other_channels_servable(self):
        n = (1 * MIB) // 8 + 5
        t = np.arange(n) / 5000.0
        runtime, world = runtime_and_world(
            np.ones(n), t, extra={"VB": np.arange(n, dtype=float)}, max_entry_mb=1, cache_mb=1, workspace_quota_percent=100)
        with pytest.raises(RmsTooLargeError):
            lease(runtime, world, src_ref(channel="VA"))
        with pytest.raises(RmsTooLargeError):
            lease(runtime, world, src_ref(channel="VB"))
        frame = world.sources.get(world.workspace, "src1").record.waveform_data
        assert np.array_equal(frame["VA"].to_numpy(), np.ones(n)) and np.array_equal(frame["time"].to_numpy(), t)
        # a source small enough for the same limits is served by the same runtime
        world.add(single_source(sine(T), T, source_id="small"))
        with lease(runtime, world, src_ref("small", "VA")) as held:
            assert held.series.shape == T.shape
        assert runtime.stats()["governor"]["too_large_refusals"] == 2


class TestSingleFlightAndTheInFlightLimit:
    def test_sixteen_callers_with_eight_in_flight_compute_once_and_the_rest_are_refused_not_duplicated(self, monkeypatch):
        runtime, world = runtime_and_world(max_inflight=8, queue_timeout_s=20.0)
        kernel = Kernel(monkeypatch)
        kernel.hold()
        barrier = threading.Barrier(16)

        def call(i):
            barrier.wait(10)
            with lease(runtime, world) as held:
                return held.series.tobytes()

        threads, results = run_in_threads(16, call)
        wait_for(lambda: runtime.stats()["governor"]["busy_refusals"] == 8)
        wait_for(kernel.entered.is_set)
        assert runtime.stats()["governor"]["inflight_rms"] == 8                                # the leader and seven waiters
        kernel.gate.set()
        join(threads)
        served = [r for r in results if r[0] == "ok"]
        refused = [r for r in results if r[0] == "error"]
        assert len(served) == 8 and len(refused) == 8
        assert all(isinstance(r[1], RmsBusyError) and r[1].code == "rms_busy" and r[1].retry_after_s >= 1 for r in refused)
        assert len({r[1] for r in served}) == 1                                                # every served caller got the same series
        assert kernel.calls == 1
        stats = runtime.stats()
        assert stats["series_service"]["computations"] == 1 and stats["series_service"]["shared_results"] == 7
        assert stats["series_cache"]["entries"] == 1 and stats["governor"]["reserved_bytes"] == 0
        quiescent(runtime)

    def test_a_waiter_that_times_out_is_refused_and_does_not_disturb_the_computation(self, monkeypatch):
        runtime, world = runtime_and_world(queue_timeout_s=0.3)
        kernel = Kernel(monkeypatch)
        kernel.hold()
        leader_threads, leader = run_in_threads(1, lambda i: lease(runtime, world).series.tobytes())
        wait_for(kernel.entered.is_set)
        with pytest.raises(RmsBusyError):
            lease(runtime, world)
        assert runtime.series_service.stats()["flights_in_progress"] == 1
        kernel.gate.set()
        join(leader_threads)
        assert leader[0][0] == "ok" and kernel.calls == 1
        with lease(runtime, world) as again:
            assert again.from_cache
        quiescent(runtime)

    def test_a_computation_failure_reaches_the_leader_and_every_waiter_once_and_is_never_cached(self, monkeypatch):
        runtime, world = runtime_and_world(max_inflight=8, queue_timeout_s=20.0)
        kernel = Kernel(monkeypatch)
        kernel.hold()
        kernel.error = ValueError("the kernel failed")
        threads, results = run_in_threads(3, lambda i: lease(runtime, world))
        wait_for(kernel.entered.is_set)
        wait_for(lambda: next(iter(runtime.series_service._flights.values())).waiters == 2)
        kernel.gate.set()
        join(threads)
        assert [type(r[1]) for r in results] == [RmsComputationError] * 3 and all(r[0] == "error" for r in results)
        assert kernel.calls == 1 and runtime.stats()["series_cache"]["entries"] == 0
        assert runtime.stats()["series_service"]["computation_failures"] == 1
        quiescent(runtime)
        assert runtime.stats()["governor"]["reserved_bytes"] == 0 and runtime.stats()["governor"]["orphan_bytes"] == 0
        kernel.error = None                                                                    # the failure was not remembered
        with lease(runtime, world) as retry:
            assert not retry.from_cache and kernel.calls == 2

    def test_an_interrupt_in_the_leader_releases_everything_and_fails_the_waiters(self, monkeypatch):
        runtime, world = runtime_and_world(max_inflight=8, queue_timeout_s=20.0)
        kernel = Kernel(monkeypatch)
        kernel.hold()
        kernel.error = KeyboardInterrupt()
        threads, results = run_in_threads(3, lambda i: lease(runtime, world))
        wait_for(kernel.entered.is_set)
        wait_for(lambda: next(iter(runtime.series_service._flights.values())).waiters == 2)
        kernel.gate.set()
        join(threads)
        kinds = sorted(type(r[1]).__name__ for r in results)
        assert kinds == ["KeyboardInterrupt", "RmsComputationError", "RmsComputationError"]
        assert runtime.series_service.stats()["flights_in_progress"] == 0 and runtime.stats()["governor"]["reserved_bytes"] == 0
        quiescent(runtime)

    def test_a_request_over_the_in_flight_limit_is_refused_at_once_without_queueing(self):
        runtime, world = runtime_and_world(max_inflight=1)
        with runtime.governor.rms_request():
            started = time.monotonic()
            with pytest.raises(RmsBusyError):
                lease(runtime, world)
            assert time.monotonic() - started < 0.2
        quiescent(runtime)


class TestComputeSlotAndTransientBudget:
    def test_a_computation_for_another_channel_waits_for_the_single_slot_and_is_refused_after_the_timeout(self, monkeypatch):
        runtime, world = runtime_and_world(extra={"VB": sine(T)}, queue_timeout_s=0.3)
        kernel = Kernel(monkeypatch)
        kernel.hold()
        first_threads, first = run_in_threads(1, lambda i: lease(runtime, world, src_ref(channel="VA")).series.tobytes())
        wait_for(kernel.entered.is_set)
        started = time.monotonic()
        with pytest.raises(RmsBusyError):
            lease(runtime, world, src_ref(channel="VB"))
        assert 0.25 <= time.monotonic() - started < 3.0
        assert runtime.stats()["governor"]["inflight_rms"] == 1                                # only the first is still in flight
        kernel.gate.set()
        join(first_threads)
        assert first[0][0] == "ok"
        with lease(runtime, world, src_ref(channel="VB")):                                      # the slot is free again
            pass
        quiescent(runtime)

    def test_transient_memory_in_use_elsewhere_makes_the_computation_wait_then_be_refused(self, monkeypatch):
        runtime, world = runtime_and_world(queue_timeout_s=0.3, transient_budget_mb=4)
        kernel = Kernel(monkeypatch)
        elsewhere = runtime.governor.reserve(3 * MIB)                                           # leaves 1 MiB; this channel needs ~1.9 MB
        with pytest.raises(RmsBusyError):
            lease(runtime, world)
        assert kernel.calls == 0 and runtime.stats()["governor"]["reserved_bytes"] == 3 * MIB
        elsewhere.release()
        with lease(runtime, world):
            assert kernel.calls == 1
        quiescent(runtime)

    def test_a_cache_hit_needs_neither_the_slot_nor_the_budget(self, monkeypatch):
        runtime, world = runtime_and_world(queue_timeout_s=0.3, transient_budget_mb=4)
        with lease(runtime, world):
            pass
        kernel = Kernel(monkeypatch)
        with runtime.governor.compute_slot(), runtime.governor.reserve(4 * MIB):                 # everything is taken
            started = time.monotonic()
            with lease(runtime, world) as hit:
                assert hit.from_cache and time.monotonic() - started < 0.2
        assert kernel.calls == 0

    def test_the_reservation_is_returned_when_the_result_is_cached_and_when_it_is_not(self):
        runtime, world = runtime_and_world()
        with lease(runtime, world):
            assert runtime.stats()["governor"]["reserved_bytes"] == 0                           # cached: the cache accounts for it
        runtime.evict_workspace(world.workspace)
        assert runtime.stats()["series_cache"]["entries"] == 0 and runtime.stats()["governor"]["reserved_bytes"] == 0


class TestLateComputationProtection:
    @pytest.mark.parametrize("deletion", ["source", "workspace"])
    def test_a_result_that_finishes_after_its_owner_was_deleted_is_served_to_its_caller_but_never_kept(self, monkeypatch, deletion):
        runtime, world = runtime_and_world()
        kernel = Kernel(monkeypatch)
        kernel.hold()
        threads, results = run_in_threads(1, lambda i: lease(runtime, world))
        wait_for(kernel.entered.is_set)
        if deletion == "source":
            runtime.evict_owner(world.workspace, "source", "src1")
        else:
            runtime.evict_workspace(world.workspace)
        kernel.gate.set()
        join(threads)
        assert results[0][0] == "ok"
        held = results[0][1]
        expected = evaluate_rms(T, sine(T), F0)
        assert held.series.tobytes() == expected.tobytes()
        stats = runtime.stats()
        assert stats["series_cache"]["entries"] == 0 and stats["series_cache"]["late_discards"] == 1
        assert stats["governor"]["reserved_bytes"] == held.series.nbytes                          # held, uncached, until released
        held.release()
        assert runtime.stats()["governor"]["reserved_bytes"] == 0
        quiescent(runtime)

    def test_a_request_started_after_the_deletion_is_cached_normally(self):
        runtime, world = runtime_and_world()
        runtime.evict_owner(world.workspace, "source", "src1")
        with lease(runtime, world):
            pass
        assert runtime.stats()["series_cache"]["entries"] == 1

    def test_deleting_an_owner_forgets_its_series(self):
        runtime, world = runtime_and_world()
        with lease(runtime, world):
            pass
        runtime.evict_owner(world.workspace, "source", "src1")
        assert runtime.stats()["series_cache"]["entries"] == 0


class TestActiveArrayAccounting:
    def test_a_series_in_use_after_eviction_counts_against_the_budget_until_it_is_released(self):
        runtime, world = runtime_and_world(transient_budget_mb=4, queue_timeout_s=0.3)
        held = lease(runtime, world)
        nbytes = held.series.nbytes
        runtime.evict_owner(world.workspace, "source", "src1")
        governor = runtime.stats()["governor"]
        assert governor["orphan_bytes"] == nbytes and runtime.stats()["series_cache"]["entries"] == 0
        with pytest.raises(RmsBusyError):
            runtime.governor.reserve(4 * MIB - nbytes + 1)                                      # the orphan makes it not fit
        held.release()
        assert runtime.stats()["governor"]["orphan_bytes"] == 0
        runtime.governor.reserve(4 * MIB - nbytes + 1).release()
        quiescent(runtime)

    def test_the_results_of_waiters_are_all_accounted(self, monkeypatch):
        runtime, world = runtime_and_world(max_inflight=8, queue_timeout_s=20.0)
        kernel = Kernel(monkeypatch)
        kernel.hold()
        leases = []
        threads, results = run_in_threads(4, lambda i: leases.append(lease(runtime, world)) or True)
        wait_for(kernel.entered.is_set)
        wait_for(lambda: next(iter(runtime.series_service._flights.values())).waiters == 3)
        kernel.gate.set()
        join(threads)
        assert len(leases) == 4
        entry = next(iter(runtime.series_cache._entries.values()))
        assert entry.refs == 4
        for held in leases:
            held.release()
        assert entry.refs == 0 and entry.cached
        quiescent(runtime)


class TestStress:
    def test_many_threads_over_many_keys_never_exceed_the_limits_deadlock_or_leak(self, monkeypatch):
        extra = {f"V{i}": sine(T, 100.0 + i) for i in range(5)}
        runtime, world = runtime_and_world(extra=extra, max_inflight=6, queue_timeout_s=2.0, transient_budget_mb=8, cache_mb=2,
                                          workspace_quota_percent=100, max_entry_mb=1)
        channels = ["VA"] + list(extra)
        peak = [0]
        guard = threading.Lock()
        real = governor_module.ResourceGovernor.reserve

        def watching(self_, nbytes, **kw):
            reservation = real(self_, nbytes, **kw)
            with guard:
                peak[0] = max(peak[0], self_.stats()["reserved_bytes"] + self_.stats()["orphan_bytes"])
            return reservation

        monkeypatch.setattr(governor_module.ResourceGovernor, "reserve", watching)

        def work(i):
            rng = random.Random(i)
            outcomes = {"ok": 0, "busy": 0}
            for _ in range(40):
                try:
                    with lease(runtime, world, src_ref(channel=rng.choice(channels)), f=rng.choice([50.0, 60.0])) as held:
                        time.sleep(rng.random() * 0.003)
                        assert held.series.shape == T.shape
                    outcomes["ok"] += 1
                except RmsBusyError:
                    outcomes["busy"] += 1
                if rng.random() < 0.05:
                    runtime.evict_owner(world.workspace, "source", "src1")
            return outcomes

        threads, results = run_in_threads(12, work)
        join(threads, timeout=120)
        assert all(r[0] == "ok" for r in results), [r for r in results if r[0] != "ok"]
        assert sum(r[1]["ok"] for r in results) > 0
        assert peak[0] <= runtime.limits.transient_budget_bytes
        stats = runtime.stats()
        assert stats["series_cache"]["bytes"] <= runtime.limits.cache_bytes
        quiescent(runtime)
        assert stats["governor"]["orphan_bytes"] == 0 and stats["series_service"]["flights_in_progress"] == 0
        runtime.evict_workspace(world.workspace)
        assert runtime.stats()["governor"]["reserved_bytes"] == 0

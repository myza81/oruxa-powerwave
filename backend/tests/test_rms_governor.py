"""RMS Waveform Toggle R3 -- the resource governor and the admission classification (`app.services.rms_governor`)."""

from __future__ import annotations

import threading
import time
from dataclasses import replace

import numpy as np
import pytest

import app.services.rms_governor as governor_module
from app.config import RmsDisplayLimits
from app.services.errors import RmsBusyError, RmsTooLargeError
from app.services.rms_governor import (
    ResourceGovernor,
    Spacing,
    assess_admission,
    classify_spacing,
    refuse_if_oversize,
    within_capacity,
)

MIB = 1024 * 1024
LIMITS = RmsDisplayLimits()
FAST = replace(LIMITS, queue_timeout_s=0.3)


def uniform_time(n, fs=5000.0):
    return np.arange(n) / fs


def engine_says_uniform(time_values) -> bool:
    """The kernel's own test, copied verbatim from `evaluate_rms` (the oracle for the one-sided classification)."""
    diffs = np.diff(time_values)
    return len(time_values) >= 2 and bool(np.allclose(diffs, np.median(diffs), rtol=1e-6, atol=1e-12))


class TestSpacingClassificationIsOneSided:
    def test_a_uniform_record_is_uniform(self):
        assert classify_spacing(uniform_time(50_000)) is Spacing.UNIFORM

    def test_a_multi_rate_record_is_irregular(self):
        t = np.concatenate([np.arange(5000) / 5000.0, 1.0 + np.arange(5000) / 2000.0])
        assert classify_spacing(t) is Spacing.IRREGULAR

    @pytest.mark.parametrize("relative_jitter", [1e-12, 1e-9, 1e-8, 1e-7, 5e-7, 1.5e-6, 1e-5, 1e-4, 1e-3, 1e-2])
    def test_it_never_says_uniform_when_the_engine_would_loop_and_never_irregular_when_the_engine_would_vectorise(self, relative_jitter):
        """The property that makes the memory estimate honest, over the whole range of jitter around the engine's 1e-6 tolerance."""
        rng = np.random.default_rng(7)
        for trial in range(20):
            dt = 1.0 / 5000.0
            spacing = dt * (1.0 + relative_jitter * rng.uniform(-1.0, 1.0, 9_999))
            t = np.concatenate(([0.0], np.cumsum(spacing)))
            verdict = classify_spacing(t)
            if verdict is Spacing.UNIFORM:
                assert engine_says_uniform(t), (relative_jitter, trial)
            if verdict is Spacing.IRREGULAR:
                assert not engine_says_uniform(t), (relative_jitter, trial)

    def test_a_record_in_the_gap_between_the_two_thresholds_is_ambiguous(self):
        base = 1.0 / 5000.0
        spacing = np.full(9_999, base)
        spacing[::2] *= 1.0 + 1e-6                          # spread 1e-6: above the strict bound, below twice the engine tolerance
        assert classify_spacing(np.concatenate(([0.0], np.cumsum(spacing)))) is Spacing.AMBIGUOUS

    def test_non_finite_or_non_increasing_time_is_ambiguous_never_cheap(self):
        t = uniform_time(1000)
        t[500] = np.nan
        assert classify_spacing(t) is Spacing.AMBIGUOUS
        flat = np.zeros(100)
        assert classify_spacing(flat) is Spacing.AMBIGUOUS

    def test_tiny_records_have_nothing_to_loop_over(self):
        assert classify_spacing(np.array([0.0, 1.0])) is Spacing.UNIFORM and classify_spacing(np.array([])) is Spacing.UNIFORM

    def test_it_looks_at_the_record_in_blocks_and_never_makes_a_record_sized_array(self, monkeypatch):
        seen = []
        real = np.diff
        monkeypatch.setattr(governor_module.np, "diff", lambda a, *args, **kw: seen.append(len(a)) or real(a, *args, **kw))
        classify_spacing(uniform_time(300_000))
        assert seen and max(seen) <= (1 << 16) + 1 and len(seen) > 1


class TestAdmission:
    def test_the_size_gate_reads_no_sample_and_refuses_before_any_classification(self, monkeypatch):
        monkeypatch.setattr(governor_module, "classify_spacing", lambda *_: pytest.fail("the spacing must not be examined"))
        oversize = LIMITS.max_entry_bytes // 8 + 1
        with pytest.raises(RmsTooLargeError) as caught:
            assess_admission(np.zeros(oversize), LIMITS)
        assert caught.value.code == "rms_too_large" and "4,194,304" in caught.value.message
        refuse_if_oversize(LIMITS.max_entry_bytes // 8, LIMITS)                           # exactly the maximum is allowed

    def test_the_theoretical_two_point_two_four_million_uniform_samples_are_not_admitted(self):
        with pytest.raises(RmsTooLargeError):
            assess_admission(uniform_time(2_236_962), LIMITS)

    def test_uniform_capacity_is_exactly_what_the_budget_pays_for(self):
        n = LIMITS.transient_budget_bytes // LIMITS.uniform_bytes_per_sample
        admission = assess_admission(uniform_time(n), LIMITS)
        assert (admission.spacing, admission.reserve_bytes, admission.retained_bytes) == (Spacing.UNIFORM, 128 * n, 8 * n)
        with pytest.raises(RmsTooLargeError):
            assess_admission(uniform_time(n + 1), LIMITS)

    def test_an_irregular_record_is_capped_and_charged_its_own_lower_estimate(self):
        def irregular(n):
            half = n // 2
            return np.concatenate([np.arange(half) / 5000.0, half / 5000.0 + np.arange(n - half) / 2000.0])
        admission = assess_admission(irregular(1_000_000), LIMITS)
        assert admission.spacing is Spacing.IRREGULAR and admission.reserve_bytes == 58 * 1_000_000
        with pytest.raises(RmsTooLargeError):
            assess_admission(irregular(1_000_002), LIMITS)

    def test_an_ambiguous_record_is_charged_the_dearer_estimate_and_held_to_the_irregular_cap(self):
        spacing = np.full(1_099_999, 1.0 / 5000.0)
        spacing[::2] *= 1.0 + 1e-6
        t = np.concatenate(([0.0], np.cumsum(spacing)))
        assert classify_spacing(t) is Spacing.AMBIGUOUS
        with pytest.raises(RmsTooLargeError):                                             # above the irregular cap
            assess_admission(t, LIMITS)
        small = assess_admission(t[:100_000], LIMITS)
        assert small.spacing is Spacing.AMBIGUOUS and small.reserve_bytes == 128 * 100_000

    def test_within_capacity_is_the_same_answer_without_the_exception(self):
        assert within_capacity(uniform_time(1000), LIMITS) and not within_capacity(np.zeros(LIMITS.max_entry_bytes // 8 + 1), LIMITS)


class TestInFlightLimits:
    def test_the_request_after_the_limit_is_refused_at_once_and_counts_are_released(self):
        governor = ResourceGovernor(replace(LIMITS, max_inflight=2))
        with governor.rms_request(), governor.rms_request():
            started = time.monotonic()
            with pytest.raises(RmsBusyError) as caught:
                with governor.rms_request():
                    pass
            assert time.monotonic() - started < 0.1 and caught.value.code == "rms_busy" and caught.value.retry_after_s >= 1
            assert governor.stats()["inflight_rms"] == 2
        assert governor.stats()["inflight_rms"] == 0

    def test_the_count_is_released_when_the_work_raises(self):
        governor = ResourceGovernor(LIMITS)
        with pytest.raises(ValueError):
            with governor.rms_request():
                raise ValueError("boom")
        with pytest.raises(KeyboardInterrupt):
            with governor.eligibility_request():
                raise KeyboardInterrupt
        assert governor.stats()["inflight_rms"] == 0 and governor.stats()["inflight_eligibility"] == 0

    def test_rms_and_eligibility_are_counted_separately(self):
        governor = ResourceGovernor(replace(LIMITS, max_inflight=1, eligibility_max_inflight=1))
        with governor.rms_request():
            with governor.eligibility_request():
                with pytest.raises(RmsBusyError):
                    with governor.eligibility_request():
                        pass

    def test_the_eligibility_limit_is_two_by_default(self):
        governor = ResourceGovernor(LIMITS)
        with governor.eligibility_request(), governor.eligibility_request():
            with pytest.raises(RmsBusyError):
                with governor.eligibility_request():
                    pass


class TestComputeSlots:
    def test_a_second_computation_waits_then_is_refused_after_the_queue_timeout(self):
        governor = ResourceGovernor(FAST)
        with governor.compute_slot():
            started = time.monotonic()
            with pytest.raises(RmsBusyError):
                with governor.compute_slot():
                    pass
            assert 0.25 <= time.monotonic() - started < 2.0
        with governor.compute_slot():                                                      # released: free again
            assert governor.stats()["compute_slots_in_use"] == 1
        assert governor.stats()["compute_slots_in_use"] == 0

    def test_a_waiter_proceeds_when_the_slot_is_released(self):
        governor = ResourceGovernor(replace(LIMITS, queue_timeout_s=5.0))
        order = []
        holder_in, release = threading.Event(), threading.Event()

        def holder():
            with governor.compute_slot():
                holder_in.set()
                release.wait(5)
                order.append("holder done")

        def waiter():
            holder_in.wait(5)
            with governor.compute_slot():
                order.append("waiter ran")

        threads = [threading.Thread(target=holder), threading.Thread(target=waiter)]
        for t in threads:
            t.start()
        holder_in.wait(5)
        time.sleep(0.1)
        assert order == []
        release.set()
        for t in threads:
            t.join(5)
        assert order == ["holder done", "waiter ran"]

    def test_the_slot_is_released_when_the_work_raises(self):
        governor = ResourceGovernor(FAST)
        with pytest.raises(RuntimeError):
            with governor.compute_slot():
                raise RuntimeError("boom")
        with governor.compute_slot():
            pass


class TestTransientBudget:
    def test_reservations_add_up_and_are_returned(self):
        governor = ResourceGovernor(FAST)
        a = governor.reserve(100 * MIB)
        b = governor.reserve(100 * MIB)
        assert governor.stats()["reserved_bytes"] == 200 * MIB
        a.release()
        a.release()                                                                         # idempotent
        assert governor.stats()["reserved_bytes"] == 100 * MIB
        b.release()
        assert governor.stats()["reserved_bytes"] == 0

    def test_work_that_could_never_fit_is_too_large_not_busy(self):
        governor = ResourceGovernor(FAST)
        with pytest.raises(RmsTooLargeError):
            governor.reserve(LIMITS.transient_budget_bytes + 1)
        assert governor.stats()["reserved_bytes"] == 0

    def test_a_request_that_does_not_fit_now_waits_and_then_is_refused_busy(self):
        governor = ResourceGovernor(FAST)
        held = governor.reserve(200 * MIB)
        started = time.monotonic()
        with pytest.raises(RmsBusyError):
            governor.reserve(100 * MIB)
        assert 0.25 <= time.monotonic() - started < 2.0
        held.release()
        governor.reserve(100 * MIB).release()
        assert governor.stats()["reserved_bytes"] == 0

    def test_a_waiting_reservation_proceeds_when_memory_is_returned(self):
        governor = ResourceGovernor(replace(LIMITS, queue_timeout_s=5.0))
        held = governor.reserve(200 * MIB)
        got = []
        thread = threading.Thread(target=lambda: got.append(governor.reserve(100 * MIB)))
        thread.start()
        time.sleep(0.15)
        assert got == []
        held.release()
        thread.join(5)
        assert len(got) == 1 and governor.stats()["reserved_bytes"] == 100 * MIB
        got[0].release()

    def test_shrinking_returns_the_excess_and_keeps_the_rest(self):
        governor = ResourceGovernor(FAST)
        reservation = governor.reserve(100 * MIB)
        reservation.shrink(8 * MIB)
        assert governor.stats()["reserved_bytes"] == 8 * MIB
        reservation.shrink(50 * MIB)                                                        # never grows
        assert governor.stats()["reserved_bytes"] == 8 * MIB
        reservation.release()
        assert governor.stats()["reserved_bytes"] == 0

    def test_a_reservation_context_releases_on_an_exception(self):
        governor = ResourceGovernor(FAST)
        with pytest.raises(ValueError):
            with governor.reserve(10 * MIB):
                raise ValueError("boom")
        assert governor.stats()["reserved_bytes"] == 0

    def test_bytes_of_evicted_arrays_still_in_use_count_against_the_budget(self):
        governor = ResourceGovernor(FAST)
        governor.add_orphan(250 * MIB)
        with pytest.raises(RmsBusyError):
            governor.reserve(10 * MIB)
        governor.remove_orphan(250 * MIB)
        governor.reserve(10 * MIB).release()
        assert governor.stats()["orphan_bytes"] == 0

    def test_the_budget_is_never_oversubscribed_by_concurrent_reservations(self):
        governor = ResourceGovernor(replace(LIMITS, queue_timeout_s=5.0))
        peak, current, lock = [0], [0], threading.Lock()

        def worker():
            for _ in range(20):
                with governor.reserve(60 * MIB):
                    with lock:
                        current[0] += 60 * MIB
                        peak[0] = max(peak[0], current[0])
                    time.sleep(0.002)
                    with lock:
                        current[0] -= 60 * MIB

        threads = [threading.Thread(target=worker) for _ in range(8)]
        for t in threads:
            t.start()
        for t in threads:
            t.join(30)
        assert peak[0] <= LIMITS.transient_budget_bytes and governor.stats()["reserved_bytes"] == 0

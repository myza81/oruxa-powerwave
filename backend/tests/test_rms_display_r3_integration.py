"""RMS Waveform Toggle R3 -- the runtime inside the real application: governed and cached eligibility, lifecycle eviction through the
delete endpoints, and an oversize refusal that leaves the original waveform alone."""

from __future__ import annotations

import itertools
import threading
from contextlib import ExitStack
from dataclasses import replace

import numpy as np
import pytest
from fastapi.testclient import TestClient

import app.domain.rms_prerequisites as shared
import app.services.rms_display_service as display_service
from app.config import RmsDisplayLimits, Settings
from app.domain.calculated_channel import ChannelRef
from app.main import create_app
from app.services.errors import RmsBusyError, RmsNotReleasedError, RmsTooLargeError
from app.services.rms_series_service import RmsDisplayRuntime
from tests import nf3d_baseline_scenarios as scn
from tests import nf3e_baseline_scenarios as nf3e
from tests.rms_baseline_scenarios import WS, _AUTHORITIES
from tests.rms_display_support import F0, new_world, single_source, sine, src_ref, timebase

_ids = itertools.count(1)
MIB = 1024 * 1024
T = timebase(3.0)
URL = "/api/v1/workspaces/{ws}/rms-display/eligibility"


def make_client(tmp_path, **limit_overrides):
    settings = Settings(environment="development", storage_type="local", storage_path=str(tmp_path), cors_origins=("http://localhost:8101",),
                        database_url=None, max_event_upload_size_mb=100, git_sha="local", version="local",
                        nominal_frequency_manual_override_enabled=True, rms_display=replace(RmsDisplayLimits(), **limit_overrides))
    return TestClient(create_app(settings), raise_server_exceptions=False)


@pytest.fixture()
def client(tmp_path):
    with make_client(tmp_path) as c:
        yield c


@pytest.fixture()
def ws():
    return f"ws-rms-r3-{next(_ids)}"


def rec(client, ws, key="r50"):
    fs, f, lf = scn.RECORDINGS[key]
    return scn.upload(client, ws, key, fs, f, lf)


def va(sid, name="VA"):
    return {"kind": "source", "source_id": sid, "channel_name": f"ALPHA1_{name}"}


def eligibility(client, ws, refs):
    return client.post(URL.format(ws=ws), json={"channels": refs})


def one(client, ws, ref):
    r = eligibility(client, ws, [ref])
    assert r.status_code == 200, r.text
    return r.json()["results"][0]


def runtime_of(client) -> RmsDisplayRuntime:
    return client.app.state.rms_display


def detector_counter(monkeypatch):
    calls = []
    real = shared.classify_waveform_form
    monkeypatch.setattr(shared, "classify_waveform_form", lambda *a, **k: calls.append(1) or real(*a, **k))
    return calls


def lease(client, ws, ref: ChannelRef, f=50.0):
    return runtime_of(client).series_service.lease_series(
        ws, ref, f, source_registry=client.app.state.workspace_registry, calc_registry=client.app.state.calculated_channel_registry)


class TestTheRuntimeIsWired:
    def test_the_application_builds_it_from_the_settings(self, client):
        runtime = runtime_of(client)
        assert runtime.limits == client.app.state.settings.rms_display == RmsDisplayLimits()
        assert runtime.series_service is not None and runtime.step_cache is not None

    def test_production_computes_nothing_until_its_sizing_is_approved(self, tmp_path):
        settings = Settings(environment="production", storage_type="local", storage_path=str(tmp_path), cors_origins=("https://powerwave.oruxa.uk",),
                            database_url=None, max_event_upload_size_mb=100, git_sha="abc", version="abc",
                            relay_review_signing_key="test-only-relay-review-signing-key-0123456789")
        with TestClient(create_app(settings)) as production:
            world = new_world()
            world.add(single_source(sine(T), T))
            with pytest.raises(RmsNotReleasedError):
                production.app.state.rms_display.series_service.lease_series(
                    WS, src_ref(), 50.0, source_registry=world.sources, calc_registry=world.calcs)


class TestEligibilityIsGovernedAndBoundedByTheInFlightLimit:
    def test_a_request_beyond_the_two_in_flight_slots_is_a_503_with_retry_after_and_nothing_runs(self, client, ws, monkeypatch):
        sid = rec(client, ws)
        calls = detector_counter(monkeypatch)
        with ExitStack() as held:
            for _ in range(2):
                held.enter_context(runtime_of(client).governor.eligibility_request())
            r = eligibility(client, ws, [va(sid)])
        assert r.status_code == 503 and r.headers["Retry-After"] == "5"
        assert r.json()["detail"]["code"] == "rms_busy" and calls == []
        assert eligibility(client, ws, [va(sid)]).status_code == 200                              # slots released
        assert runtime_of(client).governor.stats()["inflight_eligibility"] == 0

    def test_concurrent_eligibility_cannot_exceed_the_limit_even_while_work_is_in_progress(self, tmp_path, monkeypatch):
        with make_client(tmp_path) as client:
            ws = f"ws-rms-r3-{next(_ids)}"
            sid = rec(client, ws)
            gate, entered = threading.Event(), threading.Event()
            real = shared.classify_waveform_form
            monkeypatch.setattr(shared, "classify_waveform_form", lambda *a, **k: (entered.set(), gate.wait(20), real(*a, **k))[2])
            registry, calcs = client.app.state.workspace_registry, client.app.state.calculated_channel_registry
            access = client.app.state.nominal_frequency_access
            runtime = runtime_of(client)
            outcomes = []

            def call(name):
                try:
                    display_service.evaluate_rms_display_eligibility(
                        ws, [ChannelRef(kind="source", source_id=sid, channel_name=f"ALPHA1_{name}")], source_registry=registry, calc_registry=calcs,
                        frequency_access=access, runtime=runtime)
                    outcomes.append("ok")
                except RmsBusyError:
                    outcomes.append("busy")

            threads = [threading.Thread(target=call, args=(n,)) for n in ("VA", "VB")]
            for t in threads:
                t.start()
            assert entered.wait(10)
            while runtime.governor.stats()["inflight_eligibility"] < 2:
                pass
            call("VC")                                                                                  # the third, while two are working
            gate.set()
            for t in threads:
                t.join(20)
            assert sorted(outcomes) == ["busy", "ok", "ok"]
            stats = runtime.governor.stats()
            assert stats["inflight_eligibility"] == 0 and stats["reserved_bytes"] == 0

    def test_a_failure_inside_eligibility_releases_the_slot_and_the_reservation(self, client, ws, monkeypatch):
        sid = rec(client, ws)
        monkeypatch.setattr(shared, "classify_waveform_form", lambda *a, **k: (_ for _ in ()).throw(RuntimeError("boom")))
        assert eligibility(client, ws, [va(sid)]).status_code == 500
        stats = runtime_of(client).governor.stats()
        assert stats["inflight_eligibility"] == 0 and stats["reserved_bytes"] == 0


class TestEligibilityCannotBypassTheTransientBudget:
    def test_a_cache_miss_needs_budget_and_is_refused_busy_when_none_is_left_but_a_hit_is_not(self, tmp_path, monkeypatch):
        with make_client(tmp_path, queue_timeout_s=0.3) as client:
            ws = f"ws-rms-r3-{next(_ids)}"
            sid = rec(client, ws)
            assert one(client, ws, va(sid, "VA"))["eligible"]                                           # warms the step cache for VA only
            everything = runtime_of(client).governor.reserve(runtime_of(client).limits.transient_budget_bytes)
            hit = eligibility(client, ws, [va(sid, "VA")])
            miss = eligibility(client, ws, [va(sid, "IA")])
            everything.release()
        assert hit.status_code == 200 and miss.status_code == 503 and miss.json()["detail"]["code"] == "rms_busy"

    def test_the_reservation_is_taken_for_the_work_and_returned_afterwards(self, client, ws, monkeypatch):
        sid = rec(client, ws)
        governor = runtime_of(client).governor
        seen = []
        real = governor.reserve
        monkeypatch.setattr(governor, "reserve", lambda nbytes, **kw: seen.append(nbytes) or real(nbytes, **kw))
        assert one(client, ws, va(sid))["eligible"]
        assert seen == [runtime_of(client).limits.eligibility_bytes_per_sample * 5000] and governor.stats()["reserved_bytes"] == 0


class TestTheEligibilityStepCache:
    def test_the_second_identical_request_runs_neither_the_window_checks_nor_the_detector(self, client, ws, monkeypatch):
        sid = rec(client, ws)
        calls = detector_counter(monkeypatch)
        first = one(client, ws, va(sid))
        second = one(client, ws, va(sid))
        assert first == second and len(calls) == 1
        assert runtime_of(client).step_cache.stats()["hits"] == 1

    def test_a_manual_frequency_is_a_different_key_and_returning_to_auto_hits_the_first(self, client, ws, monkeypatch):
        sid = rec(client, ws)
        calls = detector_counter(monkeypatch)
        one(client, ws, va(sid))
        nf3e.put_manual(client, ws, sid, 60.0)
        manual = one(client, ws, va(sid))
        assert manual["nominal_frequency_origin"] == "manual" and len(calls) == 2
        nf3e.put_auto(client, ws, sid)
        one(client, ws, va(sid))
        assert len(calls) == 2                                                                         # the Auto entry was still there

    def test_calibration_stays_current_because_it_is_never_cached(self, client, ws):
        sid = rec(client, ws)
        assert one(client, ws, va(sid))["eligible"]
        record = client.app.state.workspace_registry.get(ws, sid).record
        from app.domain.channels import AnalogChannel
        record.analog_channels[:] = [AnalogChannel(name="ALPHA1_VA", unit="V", index=0, calibration_authority=_AUTHORITIES["invalid"])]
        assert one(client, ws, va(sid))["reason_code"] == "calibration_invalid"

    def test_staleness_stays_current_because_it_is_never_cached(self, client, ws):
        sid = rec(client, ws)
        created = nf3e.create(client, ws, "rms", "rms", [nf3e.src(sid, "VA")], {"nominal_frequency_hz": 50, "nominal_frequency_basis": "recording"})
        ref = {"kind": "calculated", "calculated_channel_id": created["id"]}
        assert one(client, ws, ref)["reason_code"] == "already_rms"
        nf3e.put_manual(client, ws, sid, 60.0)
        assert one(client, ws, ref)["reason_code"] == "calculated_channel_stale"
        nf3e.put_auto(client, ws, sid)
        assert one(client, ws, ref)["reason_code"] == "already_rms"

    def test_a_calculated_channels_time_base_validity_stays_current_because_it_is_never_cached(self, client, ws, monkeypatch):
        sid = rec(client, ws)
        created = nf3e.create(client, ws, "neg", "reverse_polarity", [nf3e.src(sid, "VA")])
        ref = {"kind": "calculated", "calculated_channel_id": created["id"]}
        assert one(client, ws, ref)["eligible"]                                                         # the step cache is warm
        from app.services.errors import IncompatibleTimeBaseError
        monkeypatch.setattr(display_service, "get_calculated_result", lambda *a, **k: (_ for _ in ()).throw(IncompatibleTimeBaseError("x")))
        assert one(client, ws, ref)["reason_code"] == "channel_unavailable"

    def test_replaced_samples_are_a_miss_and_decide_afresh(self, client, ws):
        world_source = single_source(sine(T), T, source_id="s1")
        client.app.state.workspace_registry.add(world_source)
        ref = {"kind": "source", "source_id": "s1", "channel_name": "VA"}
        assert one(client, WS, ref)["eligible"]
        client.app.state.workspace_registry.remove(WS, "s1")
        client.app.state.workspace_registry.add(single_source(np.full(T.shape, 110.0), T, source_id="s1"))   # re-uploaded: DC now
        replaced = one(client, WS, ref)
        assert (replaced["eligible"], replaced["reason_code"]) == (False, "detector_magnitude_or_rms")      # decided afresh, not the cached "eligible"
        client.app.state.workspace_registry.remove(WS, "s1")

    def test_a_changed_time_axis_is_a_miss_and_decides_afresh(self, client):
        source = single_source(sine(T), T, source_id="s2")
        client.app.state.workspace_registry.add(source)
        ref = {"kind": "source", "source_id": "s2", "channel_name": "VA"}
        assert one(client, WS, ref)["eligible"]
        frame = source.record.waveform_data
        frame["time"] = frame["time"] * 400.0                                                          # the same object, a 400-times slower axis
        assert one(client, WS, ref)["reason_code"] == "sampling_too_sparse"
        client.app.state.workspace_registry.remove(WS, "s2")


class TestCapacityIsTheSameAnswerEverywhere:
    def test_eligibility_reports_rms_too_large_for_exactly_what_the_series_service_refuses(self):
        small = replace(RmsDisplayLimits(), transient_budget_mb=1, max_entry_mb=1, cache_mb=1, workspace_quota_percent=100)   # 8,192 uniform samples
        capacity = small.transient_budget_bytes // small.uniform_bytes_per_sample
        runtime = RmsDisplayRuntime(small)
        for n in (capacity - 1, capacity, capacity + 1, capacity + 500):
            t = np.arange(n) / 5000.0
            world = new_world()
            world.add(single_source(sine(t), t))
            (result,) = display_service.evaluate_rms_display_eligibility(
                world.workspace, [src_ref()], source_registry=world.sources, calc_registry=world.calcs,
                frequency_access=world.access, runtime=runtime)
            try:
                runtime.series_service.lease_series(world.workspace, src_ref(), 50.0, source_registry=world.sources, calc_registry=world.calcs).release()
                refused = False
            except RmsTooLargeError:
                refused = True
            assert (result.decision.reason is not None and result.decision.reason.value == "rms_too_large") == refused, n
            assert refused == (n > capacity)

    def test_an_oversize_record_is_not_examined_by_the_window_checks_or_the_detector(self, tmp_path, monkeypatch):
        with make_client(tmp_path, max_entry_mb=1, cache_mb=1, workspace_quota_percent=100) as client:
            n = (1 * MIB) // 8 + 100
            t = np.arange(n) / 5000.0
            client.app.state.workspace_registry.add(single_source(sine(t), t, source_id="big"))
            calls = detector_counter(monkeypatch)
            monkeypatch.setattr(shared, "check_rms_window_prerequisites", lambda *a: pytest.fail("the window checks must not run"))
            result = one(client, WS, {"kind": "source", "source_id": "big", "channel_name": "VA"})
        assert (result["eligible"], result["reason_code"]) == (False, "rms_too_large") and calls == []
        assert result["native_form"] is None and result["nominal_frequency_hz"] == 50.0 and "rms" in result["message"].lower()

    def test_the_metadata_steps_still_come_first(self, tmp_path):
        with make_client(tmp_path, max_entry_mb=1, cache_mb=1, workspace_quota_percent=100) as client:
            n = (1 * MIB) // 8 + 100
            t = np.arange(n) / 5000.0
            client.app.state.workspace_registry.add(single_source(sine(t), t, source_id="big", nominal=0.0))      # unusable declared frequency
            client.app.state.workspace_registry.add(single_source(sine(t), t, source_id="power", engineering_type="Power"))
            assert one(client, WS, {"kind": "source", "source_id": "big", "channel_name": "VA"})["reason_code"] == "nominal_frequency_unusable"
            assert one(client, WS, {"kind": "source", "source_id": "power", "channel_name": "VA"})["reason_code"] == "quantity_not_supported"


class TestLifecycleEvictionThroughTheEndpoints:
    def _fill(self, client, ws, sid):
        registry, calcs = client.app.state.workspace_registry, client.app.state.calculated_channel_registry
        created = nf3e.create(client, ws, "neg", "reverse_polarity", [nf3e.src(sid, "VA")])
        with lease(client, ws, ChannelRef(kind="source", source_id=sid, channel_name="ALPHA1_VA")), \
                lease(client, ws, ChannelRef(kind="source", source_id=sid, channel_name="ALPHA1_IA")), \
                lease(client, ws, ChannelRef(kind="calculated", calculated_channel_id=created["id"])):
            pass
        for ref in (va(sid), va(sid, "IA"), {"kind": "calculated", "calculated_channel_id": created["id"]}):
            one(client, ws, ref)
        runtime = runtime_of(client)
        assert runtime.series_cache.stats()["entries"] == 3 and runtime.step_cache.stats()["entries"] == 3
        return created["id"], registry, calcs

    def test_deleting_a_source_forgets_it_and_the_calculated_channels_that_went_with_it(self, client, ws):
        sid = rec(client, ws)
        self._fill(client, ws, sid)
        assert client.delete(f"/api/v1/workspaces/{ws}/sources/{sid}").status_code == 204
        runtime = runtime_of(client)
        assert runtime.series_cache.stats()["entries"] == 0 and runtime.step_cache.stats()["entries"] == 0
        assert runtime.governor.stats()["orphan_bytes"] == 0

    def test_deleting_a_calculated_channel_forgets_only_that_channel(self, client, ws):
        sid = rec(client, ws)
        calculated_id, _, _ = self._fill(client, ws, sid)
        assert client.delete(f"/api/v1/workspaces/{ws}/calculated-channels/{calculated_id}").status_code == 204
        runtime = runtime_of(client)
        assert runtime.series_cache.stats()["entries"] == 2 and runtime.step_cache.stats()["entries"] == 2

    def test_a_refused_delete_forgets_nothing(self, client, ws):
        sid = rec(client, ws)
        base = nf3e.create(client, ws, "base", "reverse_polarity", [nf3e.src(sid, "VA")])["id"]
        nf3e.create(client, ws, "dep", "reverse_polarity", [nf3e.calc(base)])
        with lease(client, ws, ChannelRef(kind="calculated", calculated_channel_id=base)):
            pass
        assert client.delete(f"/api/v1/workspaces/{ws}/calculated-channels/{base}").status_code == 400
        assert runtime_of(client).series_cache.stats()["entries"] == 1

    def test_deleting_the_workspace_forgets_everything_in_it_and_nothing_elsewhere(self, client, ws):
        sid = rec(client, ws)
        self._fill(client, ws, sid)
        other = f"{ws}-other"
        other_sid = rec(client, other)
        with lease(client, other, ChannelRef(kind="source", source_id=other_sid, channel_name="ALPHA1_VA")):
            pass
        assert client.delete(f"/api/v1/workspaces/{ws}").status_code == 204
        stats = runtime_of(client).series_cache.stats()
        assert stats["entries"] == 1 and list(stats["workspace_bytes"]) == [other]
        assert one(client, other, va(other_sid))["eligible"]

    def test_deleting_something_unknown_is_unchanged(self, client, ws):
        assert client.delete(f"/api/v1/workspaces/{ws}/sources/nope").status_code == 404
        assert client.delete(f"/api/v1/workspaces/{ws}").status_code == 204


class TestAnOversizeRefusalDoesNotTouchTheOriginalWaveform:
    def test_the_recorded_waveform_is_served_before_and_after_the_refusal(self, tmp_path):
        with make_client(tmp_path, max_entry_mb=1, cache_mb=1, workspace_quota_percent=100) as client:
            n = (1 * MIB) // 8 + 100
            t = np.arange(n) / 5000.0
            client.app.state.workspace_registry.add(single_source(sine(t), t, source_id="big"))
            url = f"/api/v1/workspaces/{WS}/sources/big/waveform"
            before = client.get(url, params={"channel_name": "VA"})
            with pytest.raises(RmsTooLargeError):
                lease(client, WS, ChannelRef(kind="source", source_id="big", channel_name="VA"))
            after = client.get(url, params={"channel_name": "VA"})
            summary = client.get(f"/api/v1/workspaces/{WS}/sources/big")
        assert before.status_code == after.status_code == 200 and before.json() == after.json() and summary.status_code == 200

    def test_upload_and_other_analysis_work_after_a_refusal(self, tmp_path):
        with make_client(tmp_path, max_entry_mb=1, cache_mb=1, workspace_quota_percent=100) as client:
            ws = f"ws-rms-r3-{next(_ids)}"
            n = (1 * MIB) // 8 + 100
            t = np.arange(n) / 5000.0
            client.app.state.workspace_registry.add(single_source(sine(t), t, source_id="big"))
            with pytest.raises(RmsTooLargeError):
                lease(client, WS, ChannelRef(kind="source", source_id="big", channel_name="VA"))
            sid = rec(client, ws)
            assert sid is not None
            created = nf3e.create(client, ws, "rms", "rms", [nf3e.src(sid, "VA")], {"nominal_frequency_hz": 50, "nominal_frequency_basis": "recording"})
            assert created["status"] == 201


class TestExistingRmsNumericalBehaviour:
    def test_the_display_series_of_an_uploaded_recording_equals_the_calculated_channel_rms_bit_for_bit(self, client, ws):
        sid = rec(client, ws)
        created = nf3e.create(client, ws, "rms", "rms", [nf3e.src(sid, "VA")], {"nominal_frequency_hz": 50, "nominal_frequency_basis": "recording"})
        stored = client.app.state.calculated_channel_registry.get(ws, created["id"]).values
        with lease(client, ws, ChannelRef(kind="source", source_id=sid, channel_name="ALPHA1_VA")) as held:
            assert held.series.tobytes() == stored.tobytes()

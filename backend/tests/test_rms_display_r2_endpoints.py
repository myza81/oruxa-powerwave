"""RMS Waveform Toggle R2 -- `value_representation=native|rms` on the eight waveform, cursor, peak and annotation-anchor endpoints.

The contract under test (owner decision D5 and the R2 authorisation): `native` is the default and changes nothing, byte for byte; `rms` serves
the authoritative full-resolution RMS series (R3 lease on the unchanged kernel) through the same clip, reduction and per-unit code, computed
before display reduction and before PU, with the recording's effective nominal frequency; a channel the display may not convert is returned
as recorded and says so; oversize, busy, failure and an unreleased environment are typed refusals; and nothing is mutated.
"""

from __future__ import annotations

import hashlib
import itertools
import json

import numpy as np
import pandas as pd
import pytest

import app.services.rms_series_service as series_module
import app.services.waveform_service as waveform_module
from app.domain.calculated_channel import ChannelRef, evaluate_rms
from app.domain.measurement_group import KIND_VOLTAGE, STATUS_MANUAL
from app.domain.waveform_reduction import build_min_max_envelope
from app.services.measurement_group_service import create_group
from app.services.voltage_group_config_service import set_voltage_base
from tests import nf3d_baseline_scenarios as scn
from tests import nf3e_baseline_scenarios as nf3e
from tests.rms_baseline_scenarios import WS
from tests.rms_display_support import make_client, single_source, sine, timebase

_ids = itertools.count(1)
FS = 5000.0
ENDPOINTS_BATCH = "cursor-values"


@pytest.fixture()
def client(tmp_path):
    with make_client(tmp_path) as c:
        yield c


@pytest.fixture()
def ws():
    return f"ws-rms-r2-{next(_ids)}"


def upload(client, ws, key="r50"):
    fs, f, lf = scn.RECORDINGS[key]
    return scn.upload(client, ws, key, fs, f, lf)


def long_record(client, source_id="long", seconds=12.0, fault_at=6.0):
    """12 s at 5 kHz = 60,000 samples (above the 10,000-sample full-resolution display threshold): 100 V rms, 300 V rms from `fault_at`."""
    t = timebase(seconds)
    v = np.where(t < fault_at, sine(t, 100.0), sine(t, 300.0))
    client.app.state.workspace_registry.add(single_source(v, t, source_id=source_id, extra_channels={"VB": sine(t, 80.0, phase=2.0)}))
    return source_id


def wave(client, ws, sid, channel="VA", **params):
    return client.get(f"/api/v1/workspaces/{ws}/sources/{sid}/waveform", params={"channel_name": channel, **params})


def post(client, ws, path, body):
    return client.post(f"/api/v1/workspaces/{ws}{path}", json=body)


def arr(values):
    return np.array([np.nan if v is None else v for v in values], dtype=float)


def frame(client, ws, sid):
    return client.app.state.workspace_registry.get(ws, sid).record.waveform_data


def kernel(client, ws, sid, channel, hz=50.0):
    data = frame(client, ws, sid)
    return evaluate_rms(data["time"].to_numpy(), data[channel].to_numpy(), hz)


def fingerprint(client, ws, sid):
    active = client.app.state.workspace_registry.get(ws, sid)
    digest = hashlib.sha256(pd.util.hash_pandas_object(active.record.waveform_data, index=True).to_numpy().tobytes()).hexdigest()
    return digest, repr(active.metadata), repr(active.record.analog_channels)


def stats(client):
    return client.app.state.rms_display.stats()


def clean(client):
    s = stats(client)
    assert s["governor"]["inflight_rms"] == 0 and s["governor"]["inflight_eligibility"] == 0 and s["governor"]["compute_slots_in_use"] == 0, s
    assert s["governor"]["reserved_bytes"] == 0 and s["governor"]["orphan_bytes"] == 0, s
    for entry in client.app.state.rms_display.series_cache._entries.values():
        assert entry.refs == 0, "a lease was left behind"


# ============================================================================================ native compatibility
class TestNativeIsTheDefaultAndUnchanged:
    def test_waveform_bytes_are_identical_without_the_parameter_and_with_native_and_carry_no_new_field(self, client, ws):
        sid = upload(client, ws)
        plain = wave(client, ws, sid, "ALPHA1_VA")
        native = wave(client, ws, sid, "ALPHA1_VA", value_representation="native")
        assert plain.status_code == native.status_code == 200 and plain.content == native.content
        assert "display_representation" not in plain.json()
        assert list(plain.json()) == ["source_id", "channel_name", "unit", "start_time", "end_time", "original_sample_count",
                                      "returned_point_count", "representation", "time", "values", "per_unit_status",
                                      "per_unit_reference_compatibility", "per_unit_verification_state"]
        assert stats(client)["series_cache"]["entries"] == 0 and stats(client)["series_service"]["computations"] == 0     # nothing was computed

    def test_the_native_values_are_the_recorded_samples(self, client, ws):
        sid = upload(client, ws)
        body = wave(client, ws, sid, "ALPHA1_VA").json()
        assert np.array_equal(arr(body["values"]), frame(client, ws, sid)["ALPHA1_VA"].to_numpy())

    @pytest.mark.parametrize("path, body", [
        ("/sources/{sid}/cursor-values", {"analog_channel_names": ["ALPHA1_VA"], "digital_channel_names": [], "cursor_a_time": 0.1}),
        ("/sources/{sid}/annotation-anchor", {"channel_name": "ALPHA1_VA", "approximate_elapsed_seconds": 0.1}),
        ("/sources/{sid}/peak-values", {"requests": [{"channel_name": "ALPHA1_VA", "mode": "max"}], "start_time": 0.0, "end_time": 0.5}),
    ])
    def test_every_batch_and_anchor_response_is_identical_with_and_without_the_field(self, client, ws, path, body):
        sid = upload(client, ws)
        url = path.format(sid=sid)
        plain, native = post(client, ws, url, body), post(client, ws, url, {**body, "value_representation": "native"})
        assert plain.status_code == native.status_code == 200 and plain.content == native.content
        assert "display_representation" not in json.dumps(plain.json())

    def test_the_calculated_channel_endpoints_are_unchanged_too(self, client, ws):
        sid = upload(client, ws)
        cid = nf3e.create(client, ws, "neg", "reverse_polarity", [nf3e.src(sid, "VA")])["id"]
        base = f"/api/v1/workspaces/{ws}/calculated-channels"
        plain, native = client.get(f"{base}/{cid}/waveform"), client.get(f"{base}/{cid}/waveform", params={"value_representation": "native"})
        assert plain.content == native.content and "display_representation" not in plain.json()
        for path, body in (("/cursor-values", {"calculated_channel_ids": [cid], "cursor_a_time": 0.1}),
                           ("/peak-values", {"requests": [{"calculated_channel_id": cid, "mode": "max"}], "start_time": 0.0, "end_time": 0.5}),
                           (f"/{cid}/annotation-anchor", {"approximate_elapsed_seconds": 0.1})):
            a, b = post(client, ws, f"/calculated-channels{path}", body), post(client, ws, f"/calculated-channels{path}", {**body, "value_representation": "native"})
            assert a.status_code == b.status_code == 200 and a.content == b.content

    def test_an_unknown_representation_is_a_validation_error_everywhere(self, client, ws):
        sid = upload(client, ws)
        assert wave(client, ws, sid, "ALPHA1_VA", value_representation="instantaneous").status_code == 422
        assert post(client, ws, f"/sources/{sid}/cursor-values", {"analog_channel_names": [], "digital_channel_names": [],
                                                                  "value_representation": "magnitude"}).status_code == 422

    def test_the_existing_response_field_named_representation_is_not_repurposed(self, client, ws):
        sid = upload(client, ws)
        for params in ({}, {"value_representation": "rms"}):
            body = wave(client, ws, sid, "ALPHA1_VA", **params).json()
            assert body["representation"] == "full_resolution"                                 # how the samples were reduced, never RMS-or-not

    def test_the_openapi_documents_the_parameter_on_the_waveform_endpoints_and_the_body_field(self, client):
        spec = client.app.openapi()
        for path in ("/api/v1/workspaces/{workspace_id}/sources/{source_id}/waveform",
                     "/api/v1/workspaces/{workspace_id}/calculated-channels/{calculated_channel_id}/waveform"):
            params = {p["name"]: p for p in spec["paths"][path]["get"]["parameters"]}
            assert params["value_representation"]["schema"]["default"] == "native" and params["value_representation"]["schema"]["enum"] == ["native", "rms"]
        for schema in ("CursorValuesRequest", "AnnotationAnchorRequest", "PeakValueBatchRequest", "CalculatedCursorValuesRequest",
                       "CalculatedPeakBatchRequest", "CalculatedAnnotationAnchorRequest"):
            assert spec["components"]["schemas"][schema]["properties"]["value_representation"]["default"] == "native", schema


# ============================================================================================ numerical equivalence
class TestRmsWaveformIsTheAuthoritativeSeries:
    def test_the_source_values_equal_the_kernel_bit_for_bit_and_say_what_they_are(self, client, ws):
        sid = upload(client, ws)
        body = wave(client, ws, sid, "ALPHA1_VA", value_representation="rms").json()
        assert np.array_equal(arr(body["values"]), kernel(client, ws, sid, "ALPHA1_VA"), equal_nan=True)
        assert np.array_equal(np.array(body["time"]), frame(client, ws, sid)["time"].to_numpy())             # the time axis is the recording's own
        info = body["display_representation"]
        assert (info["requested"], info["applied"], info["reason_code"]) == ("rms", "rms", None)
        assert info["window"] == {"kind": "trailing_one_cycle_true_rms", "seconds": 0.02} and info["first_valid_time"] == pytest.approx(0.02)
        assert (info["nominal_frequency_hz"], info["nominal_frequency_origin"], info["nominal_frequency_revision"]) == (50.0, "recording_metadata", 0)
        assert info["native_form"] == "instantaneous" and info["native_form_basis"] == "detector" and "form_inferred" in info["qualifiers"]
        assert body["unit"] == "V" and body["representation"] == "full_resolution"
        clean(client)

    def test_it_equals_a_calculated_channel_rms_created_with_the_default_policy(self, client, ws):
        sid = upload(client, ws)
        created = nf3e.create(client, ws, "RMS(VA)", "rms", [nf3e.src(sid, "VA")], {"nominal_frequency_hz": 50, "nominal_frequency_basis": "recording"})
        stored = client.app.state.calculated_channel_registry.get(ws, created["id"]).values
        body = wave(client, ws, sid, "ALPHA1_VA", value_representation="rms").json()
        assert np.array_equal(arr(body["values"]), stored, equal_nan=True)

    def test_the_calculated_channel_endpoint_serves_the_rms_of_its_own_samples(self, client, ws):
        sid = upload(client, ws)
        cid = nf3e.create(client, ws, "neg", "reverse_polarity", [nf3e.src(sid, "VA")])["id"]
        channel = client.app.state.calculated_channel_registry.get(ws, cid)
        body = client.get(f"/api/v1/workspaces/{ws}/calculated-channels/{cid}/waveform", params={"value_representation": "rms"}).json()
        assert np.array_equal(arr(body["values"]), evaluate_rms(channel.time, channel.values, 50.0), equal_nan=True)
        assert body["display_representation"]["applied"] == "rms"

    def test_the_leading_window_is_null_never_zero(self, client, ws):
        sid = upload(client, ws)
        values = arr(wave(client, ws, sid, "ALPHA1_VA", value_representation="rms").json()["values"])
        lead = int(np.argmax(np.isfinite(values)))
        assert lead == 100 and np.isnan(values[:lead]).all() and (values[lead:] > 0).all()

    def test_a_channel_in_per_unit_mode_is_converted_after_the_rms(self, client, ws):
        """Engineering-domain RMS first, PU second (linear: PU(RMS(x)) at every sample is the engineering RMS times one constant)."""
        t = timebase(2.0)
        client.app.state.workspace_registry.add(single_source(sine(t, 100.0), t, source_id="pu"))
        group = create_group(workspace_id=WS, source_id="pu", kind=KIND_VOLTAGE, display_name="V", status=STATUS_MANUAL,
                             channel_refs=[ChannelRef(kind="source", source_id="pu", channel_name="VA")],
                             registry=client.app.state.measurement_group_registry, source_registry=client.app.state.workspace_registry)
        set_voltage_base(workspace_id=WS, measurement_group_id=group.id, nominal_voltage_ll_kv=400.0,
                         group_registry=client.app.state.measurement_group_registry, voltage_config_registry=client.app.state.voltage_group_config_registry)
        eng = wave(client, WS, "pu", "VA", value_representation="rms").json()
        pu = wave(client, WS, "pu", "VA", value_representation="rms", unit_mode="per_unit").json()
        native_eng, native_pu = wave(client, WS, "pu", "VA").json(), wave(client, WS, "pu", "VA", unit_mode="per_unit").json()
        assert native_pu["per_unit_status"] == pu["per_unit_status"] == "configured" and pu["unit"] == "pu" and eng["unit"] == "kV"
        scale = arr(native_pu["values"])[10] / arr(native_eng["values"])[10]                                # the group's base, measured on native data
        assert np.isfinite(scale) and scale != 0
        rms_eng, rms_pu = arr(eng["values"]), arr(pu["values"])
        finite = np.isfinite(rms_eng)
        assert np.allclose(rms_pu[finite], rms_eng[finite] * scale, rtol=1e-12) and np.isnan(rms_pu[~finite]).all()
        assert pu["display_representation"]["applied"] == "rms" and eng["display_representation"] == pu["display_representation"]

    def test_a_current_channel_keeps_its_existing_per_unit_policy_in_rms_mode(self, client, ws):
        """DEC-212: raw Current is not converted to per-unit by the waveform page; the RMS display must not change that."""
        sid = upload(client, ws)
        native = wave(client, ws, sid, "ALPHA1_IA", unit_mode="per_unit").json()
        rms = wave(client, ws, sid, "ALPHA1_IA", unit_mode="per_unit", value_representation="rms").json()
        assert (native["per_unit_status"], native["unit"]) == (rms["per_unit_status"], rms["unit"]) and rms["unit"] == "A"
        assert np.array_equal(arr(rms["values"]), kernel(client, ws, sid, "ALPHA1_IA"), equal_nan=True)

    def test_a_per_unit_native_request_is_unchanged_by_the_feature(self, client, ws):
        sid = upload(client, ws)
        a = wave(client, ws, sid, "ALPHA1_VA", unit_mode="per_unit")
        b = wave(client, ws, sid, "ALPHA1_VA", unit_mode="per_unit", value_representation="native")
        assert a.content == b.content and a.json()["per_unit_status"] == "base_required"


class TestFullResolutionIsComputedBeforeDownsampling:
    def test_the_displayed_envelope_is_the_reduction_of_the_full_length_rms_not_the_rms_of_a_reduction(self, client):
        sid = long_record(client)
        body = wave(client, WS, sid, "VA", value_representation="rms", point_budget=1000).json()
        assert body["representation"] == "min_max_envelope" and body["original_sample_count"] == 60_000
        full = kernel(client, WS, sid, "VA")
        data = frame(client, WS, sid)
        _, _, _, _, expected_t, expected_v = waveform_module._clip_and_reduce(
            data["time"].to_numpy(), full, start_time=None, end_time=None, point_budget=1000)
        assert np.array_equal(np.array(body["time"]), expected_t) and np.array_equal(arr(body["values"]), expected_v, equal_nan=True)
        # the wrong order (reduce the samples, then take the RMS of that) gives a different answer
        env_t, env_v = build_min_max_envelope(data["time"].to_numpy(), data["VA"].to_numpy(), 1000)
        wrong = evaluate_rms(env_t, env_v, 50.0)
        assert not np.array_equal(arr(body["values"]), wrong, equal_nan=True)

    def test_a_visible_range_uses_the_history_before_it_so_it_has_no_leading_gap(self, client):
        sid = long_record(client)
        body = wave(client, WS, sid, "VA", value_representation="rms", start_time=5.0, end_time=5.2).json()
        values = arr(body["values"])
        assert np.isfinite(values).all() and len(values) == 1001 and body["start_time"] == 5.0
        assert np.allclose(values, 100.0, atol=1e-6)                                                      # steady RMS of the 100 V part
        # the same samples alone, treated as a record of their own, would have started with a gap
        data = frame(client, WS, sid)
        mask = (data["time"] >= 5.0) & (data["time"] <= 5.2)
        alone = evaluate_rms(data["time"].to_numpy()[mask.to_numpy()], data["VA"].to_numpy()[mask.to_numpy()], 50.0)
        assert np.isnan(alone[:100]).all()

    def test_the_step_in_amplitude_shows_the_full_resolution_rms(self, client):
        sid = long_record(client)
        values = arr(wave(client, WS, sid, "VA", value_representation="rms", start_time=5.9, end_time=6.1).json()["values"])
        assert values[0] == pytest.approx(100.0, abs=1e-6) and values[-1] == pytest.approx(300.0, abs=1e-6)


class TestOriginalSamplesAreNeverModified:
    def test_no_request_mode_changes_a_sample_the_metadata_or_the_native_response(self, client, ws):
        sid = upload(client, ws)
        before, native_before = fingerprint(client, ws, sid), wave(client, ws, sid, "ALPHA1_VA").content
        cursor = {"analog_channel_names": ["ALPHA1_VA", "ALPHA1_IA"], "digital_channel_names": [], "cursor_a_time": 0.3, "cursor_b_time": 0.7,
                  "value_representation": "rms"}
        for _ in range(2):
            assert wave(client, ws, sid, "ALPHA1_VA", value_representation="rms").status_code == 200
            assert post(client, ws, f"/sources/{sid}/cursor-values", cursor).status_code == 200
            assert post(client, ws, f"/sources/{sid}/peak-values", {"requests": [{"channel_name": "ALPHA1_IA", "mode": "max"}], "start_time": 0.0,
                                                                    "end_time": 1.0, "value_representation": "rms"}).status_code == 200
            assert post(client, ws, f"/sources/{sid}/annotation-anchor", {"channel_name": "ALPHA1_VA", "approximate_elapsed_seconds": 0.5,
                                                                          "value_representation": "rms"}).status_code == 200
        assert fingerprint(client, ws, sid) == before and wave(client, ws, sid, "ALPHA1_VA").content == native_before
        assert not np.shares_memory(frame(client, ws, sid)["ALPHA1_VA"].to_numpy(), next(iter(client.app.state.rms_display.series_cache._entries.values())).series)
        clean(client)

    def test_the_rms_arrays_handed_to_the_services_are_read_only(self, client, ws, monkeypatch):
        sid = upload(client, ws)
        seen = []
        real = waveform_module.extract_waveform_range
        monkeypatch.setattr("app.api.v1.sources.extract_waveform_range", lambda *a, **k: seen.append(k["rms_series"]) or real(*a, **k))
        wave(client, ws, sid, "ALPHA1_VA", value_representation="rms")
        assert len(seen) == 1 and not seen[0].flags.writeable


# ============================================================================================ measurements agree with the waveform
class TestMeasurementsUseTheSameSeries:
    def _series(self, client, ws, sid, channel="ALPHA1_VA"):
        body = wave(client, ws, sid, channel, value_representation="rms").json()
        return np.array(body["time"]), arr(body["values"])

    def test_cursor_values_are_the_waveform_samples_at_the_nearest_recorded_sample(self, client, ws):
        sid = upload(client, ws)
        t, v = self._series(client, ws, sid)
        body = post(client, ws, f"/sources/{sid}/cursor-values", {"analog_channel_names": ["ALPHA1_VA"], "digital_channel_names": [],
                                                                  "cursor_a_time": 0.3001, "cursor_b_time": 0.7, "value_representation": "rms"}).json()
        item = body["channels"][0]
        ia, ib = int(np.argmin(np.abs(t - 0.3001))), int(np.argmin(np.abs(t - 0.7)))
        assert item["a_value"] == v[ia] and item["b_value"] == v[ib]
        assert item["display_representation"]["applied"] == "rms"
        assert item["display_representation"]["a_unavailable_reason"] is None and body["cursor_a"]["sample_time"] == t[ia]

    def test_a_cursor_inside_the_leading_window_is_null_with_the_reason_never_zero(self, client, ws):
        sid = upload(client, ws)
        body = post(client, ws, f"/sources/{sid}/cursor-values", {"analog_channel_names": ["ALPHA1_VA"], "digital_channel_names": [],
                                                                  "cursor_a_time": 0.01, "cursor_b_time": 99.0, "value_representation": "rms"}).json()
        info = body["channels"][0]["display_representation"]
        assert body["channels"][0]["a_value"] is None and info["a_unavailable_reason"] == "rms_window_incomplete"
        assert body["channels"][0]["b_value"] is None and info["b_unavailable_reason"] is None            # outside the recording: not a window problem

    def test_peak_values_are_the_maximum_and_minimum_of_the_waveform_series_with_earliest_ties(self, client, ws):
        sid = upload(client, ws)
        t, v = self._series(client, ws, sid, "ALPHA1_IA")
        body = post(client, ws, f"/sources/{sid}/peak-values", {"requests": [{"channel_name": "ALPHA1_IA", "mode": "max"},
                                                                             {"channel_name": "ALPHA1_IA", "mode": "min"}],
                                                                "start_time": 0.0, "end_time": 1.0, "value_representation": "rms"}).json()
        finite = np.isfinite(v)
        assert body["results"][0]["value"] == np.nanmax(v) and body["results"][0]["elapsed_seconds"] == t[finite][np.argmax(v[finite])]
        assert body["results"][1]["value"] == np.nanmin(v)
        assert all(r["display_representation"]["applied"] == "rms" for r in body["results"])

    def test_a_peak_interval_inside_the_leading_window_is_unavailable_with_the_reason(self, client, ws):
        sid = upload(client, ws)
        body = post(client, ws, f"/sources/{sid}/peak-values", {"requests": [{"channel_name": "ALPHA1_VA", "mode": "max"}],
                                                                "start_time": 0.0, "end_time": 0.015, "value_representation": "rms"}).json()
        item = body["results"][0]
        assert item["available"] is False and item["value"] is None and item["display_representation"]["unavailable_reason"] == "rms_window_incomplete"

    def test_the_annotation_anchor_is_the_waveform_sample_and_a_null_value_in_the_window_says_why(self, client, ws):
        sid = upload(client, ws)
        t, v = self._series(client, ws, sid)
        ok = post(client, ws, f"/sources/{sid}/annotation-anchor", {"channel_name": "ALPHA1_VA", "approximate_elapsed_seconds": 0.4,
                                                                    "value_representation": "rms"}).json()
        i = int(np.argmin(np.abs(t - 0.4)))
        assert ok["value"] == v[i] and ok["sample_index"] == i and ok["display_representation"]["unavailable_reason"] is None
        early = post(client, ws, f"/sources/{sid}/annotation-anchor", {"channel_name": "ALPHA1_VA", "approximate_elapsed_seconds": 0.005,
                                                                       "value_representation": "rms"}).json()
        assert early["value"] is None and early["display_representation"]["unavailable_reason"] == "rms_window_incomplete"
        assert post(client, ws, f"/sources/{sid}/annotation-anchor", {"channel_name": "ALPHA1_VA", "approximate_elapsed_seconds": 99.0,
                                                                      "value_representation": "rms"}).status_code == 400    # unchanged contract

    def test_calculated_channel_measurements_use_its_own_rms_series(self, client, ws):
        sid = upload(client, ws)
        cid = nf3e.create(client, ws, "neg", "reverse_polarity", [nf3e.src(sid, "IA")])["id"]
        channel = client.app.state.calculated_channel_registry.get(ws, cid)
        series = evaluate_rms(channel.time, channel.values, 50.0)
        base = f"/api/v1/workspaces/{ws}/calculated-channels"
        cursor = post(client, ws, "/calculated-channels/cursor-values", {"calculated_channel_ids": [cid], "cursor_a_time": 0.7, "value_representation": "rms"}).json()
        i = int(np.argmin(np.abs(channel.time - 0.7)))
        assert cursor["channels"][0]["a_value"] == series[i] and cursor["channels"][0]["display_representation"]["applied"] == "rms"
        peak = post(client, ws, "/calculated-channels/peak-values", {"requests": [{"calculated_channel_id": cid, "mode": "max"}], "start_time": 0.0,
                                                                      "end_time": 1.0, "value_representation": "rms"}).json()
        assert peak["results"][0]["value"] == np.nanmax(series)
        anchor = post(client, ws, f"/calculated-channels/{cid}/annotation-anchor", {"approximate_elapsed_seconds": 0.7, "value_representation": "rms"}).json()
        assert anchor["value"] == series[i] and anchor["display_representation"]["applied"] == "rms"
        assert base


# ============================================================================================ effective nominal frequency
class TestEffectiveNominalFrequency:
    def test_a_manual_frequency_changes_the_window_and_the_series_and_auto_restores_it(self, client, ws):
        sid = upload(client, ws)
        assert nf3e.put_manual(client, ws, sid, 60.0)["status"] == 200
        body = wave(client, ws, sid, "ALPHA1_VA", value_representation="rms").json()
        info = body["display_representation"]
        assert (info["nominal_frequency_hz"], info["nominal_frequency_origin"], info["nominal_frequency_revision"]) == (60.0, "manual", 1)
        assert info["window"]["seconds"] == pytest.approx(1 / 60) and np.array_equal(arr(body["values"]), kernel(client, ws, sid, "ALPHA1_VA", 60.0), equal_nan=True)
        assert nf3e.put_auto(client, ws, sid)["status"] == 200
        auto = wave(client, ws, sid, "ALPHA1_VA", value_representation="rms").json()
        assert np.array_equal(arr(auto["values"]), kernel(client, ws, sid, "ALPHA1_VA", 50.0), equal_nan=True)
        assert auto["display_representation"]["nominal_frequency_origin"] == "recording_metadata"

    def test_a_declared_60_hz_recording_and_an_assumed_frequency_report_their_provenance(self, client, ws):
        sid60, sidx = upload(client, ws, "r60"), upload(client, ws, "assumed_50")
        info60 = wave(client, ws, sid60, "ALPHA1_VA", value_representation="rms").json()["display_representation"]
        assert (info60["nominal_frequency_hz"], info60["nominal_frequency_origin"]) == (60.0, "recording_metadata")
        infox = wave(client, ws, sidx, "ALPHA1_VA", value_representation="rms").json()["display_representation"]
        assert (infox["nominal_frequency_hz"], infox["nominal_frequency_origin"]) == (50.0, "assumed_default")
        assert "nominal_frequency_assumed" in infox["qualifiers"]

    def test_an_unusable_declared_frequency_leaves_the_channel_as_recorded_and_says_so(self, client, ws):
        sid = upload(client, ws, "declared_zero")
        native = wave(client, ws, sid, "ALPHA1_VA")
        body = wave(client, ws, sid, "ALPHA1_VA", value_representation="rms")
        assert body.status_code == 200
        info = body.json()["display_representation"]
        assert (info["applied"], info["reason_code"]) == ("native", "nominal_frequency_unusable") and info["nominal_frequency_hz"] is None
        assert info["window"] is None and info["first_valid_time"] is None
        assert body.json()["values"] == native.json()["values"]                                           # recorded values, honestly labelled
        nf3e.put_manual(client, ws, sid, 50.0)                                                             # an engineer repairs it
        assert wave(client, ws, sid, "ALPHA1_VA", value_representation="rms").json()["display_representation"]["applied"] == "rms"

    def test_a_stale_calculated_channel_is_left_as_recorded_until_the_frequency_returns(self, client, ws):
        sid = upload(client, ws)
        cid = nf3e.create(client, ws, "rms", "rms", [nf3e.src(sid, "VA")], {"nominal_frequency_hz": 50, "nominal_frequency_basis": "recording"})["id"]
        url = f"/api/v1/workspaces/{ws}/calculated-channels/{cid}/waveform"
        nf3e.put_manual(client, ws, sid, 60.0)
        info = client.get(url, params={"value_representation": "rms"}).json()["display_representation"]
        assert (info["applied"], info["reason_code"]) == ("native", "calculated_channel_stale")
        nf3e.put_auto(client, ws, sid)
        assert client.get(url, params={"value_representation": "rms"}).json()["display_representation"]["reason_code"] == "already_rms"


# ============================================================================================ nothing is silently substituted
class TestNotEligibleIsRecordedAndLabelled:
    def test_a_calculated_rms_channel_is_never_converted_again_and_is_labelled_native(self, client, ws):
        sid = upload(client, ws)
        cid = nf3e.create(client, ws, "RMS(VA)", "rms", [nf3e.src(sid, "VA")], {"nominal_frequency_hz": 50, "nominal_frequency_basis": "recording"})["id"]
        url = f"/api/v1/workspaces/{ws}/calculated-channels/{cid}/waveform"
        native, rms = client.get(url).json(), client.get(url, params={"value_representation": "rms"}).json()
        assert rms["values"] == native["values"] and rms["time"] == native["time"]
        info = rms["display_representation"]
        assert (info["requested"], info["applied"], info["reason_code"], info["native_form_basis"]) == ("rms", "native", "already_rms", "declared_waveform_form")
        assert info["window"] is None and info["first_valid_time"] is None

    def test_an_invalid_calibration_leaves_the_channel_as_recorded(self, client, ws):
        sid = upload(client, ws)
        from app.domain.channels import AnalogChannel
        from tests.rms_baseline_scenarios import _AUTHORITIES
        client.app.state.workspace_registry.get(ws, sid).record.analog_channels[:] = [
            AnalogChannel(name="ALPHA1_VA", unit="V", index=0, calibration_authority=_AUTHORITIES["invalid"])]
        native = wave(client, ws, sid, "ALPHA1_VA")
        body = wave(client, ws, sid, "ALPHA1_VA", value_representation="rms")
        assert native.status_code == body.status_code == 200 and body.json()["values"] == native.json()["values"]     # as recorded, never RMS
        info = body.json()["display_representation"]
        assert (info["applied"], info["reason_code"]) == ("native", "calibration_invalid") and info["first_valid_time"] is None

    def test_a_mixed_batch_converts_what_may_be_converted_and_labels_the_rest(self, client, ws):
        sid = upload(client, ws)
        body = post(client, ws, f"/sources/{sid}/cursor-values", {"analog_channel_names": ["ALPHA1_VA", "NO_SUCH", "ALPHA1_IA"], "digital_channel_names": [],
                                                                  "cursor_a_time": 0.7, "value_representation": "rms"}).json()
        assert [c["channel_name"] for c in body["channels"]] == ["ALPHA1_VA", "ALPHA1_IA"]                 # the existing skip of an unknown name
        assert all(c["display_representation"]["applied"] == "rms" for c in body["channels"])

    def test_a_peak_batch_for_an_unknown_channel_still_degrades_that_one_item_and_labels_it(self, client, ws):
        sid = upload(client, ws)
        body = post(client, ws, f"/sources/{sid}/peak-values", {"requests": [{"channel_name": "ALPHA1_VA", "mode": "max"}, {"channel_name": "NO_SUCH", "mode": "max"}],
                                                                "start_time": 0.0, "end_time": 1.0, "value_representation": "rms"}).json()
        assert [r["available"] for r in body["results"]] == [True, False]
        assert body["results"][1]["display_representation"]["reason_code"] == "channel_not_found" and body["results"][1]["display_representation"]["applied"] == "native"

    def test_an_unknown_channel_keeps_the_existing_404(self, client, ws):
        sid = upload(client, ws)
        assert wave(client, ws, sid, "NO_SUCH", value_representation="rms").status_code == 404 == wave(client, ws, sid, "NO_SUCH").status_code


# ============================================================================================ typed refusals
class TestTypedRefusals:
    def test_oversize_is_a_422_for_the_waveform_and_for_a_batch_and_native_is_unaffected(self, tmp_path):
        with make_client(tmp_path, max_entry_mb=1, cache_mb=1, workspace_quota_percent=100) as client:
            n = (1 << 20) // 8 + 50
            t = np.arange(n) / FS
            client.app.state.workspace_registry.add(single_source(sine(t), t, source_id="big", extra_channels={"VB": sine(t, 90.0)}))
            before = wave(client, WS, "big", "VA")
            refused = wave(client, WS, "big", "VA", value_representation="rms")
            assert refused.status_code == 422 and refused.json()["detail"]["code"] == "rms_too_large"
            batch = post(client, WS, "/sources/big/cursor-values", {"analog_channel_names": ["VA", "VB"], "digital_channel_names": [],
                                                                    "cursor_a_time": 0.5, "value_representation": "rms"})
            assert batch.status_code == 422 and batch.json()["detail"]["code"] == "rms_too_large"
            assert wave(client, WS, "big", "VA").content == before.content and before.status_code == 200
            assert post(client, WS, "/sources/big/cursor-values", {"analog_channel_names": ["VA"], "digital_channel_names": [], "cursor_a_time": 0.5}).status_code == 200
            clean(client)

    def test_busy_is_a_503_with_retry_after_for_the_in_flight_limit_and_for_eligibility(self, client, ws):
        from contextlib import ExitStack
        sid = upload(client, ws)
        governor = client.app.state.rms_display.governor
        with ExitStack() as held:
            for _ in range(governor.limits.eligibility_max_inflight):
                held.enter_context(governor.eligibility_request())
            busy = wave(client, ws, sid, "ALPHA1_VA", value_representation="rms")
            assert busy.status_code == 503 and busy.headers["Retry-After"] == "5" and busy.json()["detail"]["code"] == "rms_busy"
            assert wave(client, ws, sid, "ALPHA1_VA").status_code == 200                                    # native never queues behind RMS
        with ExitStack() as held:
            for _ in range(governor.limits.max_inflight):
                held.enter_context(governor.rms_request())
            busy = wave(client, ws, sid, "ALPHA1_VA", value_representation="rms")
            assert busy.status_code == 503 and busy.json()["detail"]["code"] == "rms_busy"
        assert wave(client, ws, sid, "ALPHA1_VA", value_representation="rms").status_code == 200
        clean(client)

    def test_a_failing_computation_is_a_500_that_is_never_cached_and_leaks_nothing(self, client, ws, monkeypatch):
        sid = upload(client, ws)
        real = series_module.evaluate_rms
        monkeypatch.setattr(series_module, "evaluate_rms", lambda *a: (_ for _ in ()).throw(ValueError("boom")))
        failed = wave(client, ws, sid, "ALPHA1_VA", value_representation="rms")
        assert failed.status_code == 500 and failed.json()["detail"]["code"] == "rms_computation_failed"
        assert stats(client)["series_cache"]["entries"] == 0
        clean(client)
        monkeypatch.setattr(series_module, "evaluate_rms", real)
        assert wave(client, ws, sid, "ALPHA1_VA", value_representation="rms").status_code == 200

    def test_an_unreleased_environment_refuses_rms_with_403_and_leaves_native_alone(self, client, ws):
        sid = upload(client, ws)
        runtime = client.app.state.rms_display
        runtime.released = False
        runtime.series_service._released = False
        refused = wave(client, ws, sid, "ALPHA1_VA", value_representation="rms")
        assert refused.status_code == 403 and refused.json()["detail"]["code"] == "rms_display_not_released"
        assert wave(client, ws, sid, "ALPHA1_VA").status_code == 200
        assert stats(client)["series_service"]["computations"] == 0

    def test_an_unreleased_environment_refuses_at_once_whatever_the_channel_and_does_no_work(self, client, ws):
        """The refusal comes before eligibility, so even a channel that would only have been left as recorded is refused (403) and nothing runs."""
        sid = upload(client, ws)
        cid = nf3e.create(client, ws, "RMS(VA)", "rms", [nf3e.src(sid, "VA")], {"nominal_frequency_hz": 50, "nominal_frequency_basis": "recording"})["id"]
        runtime = client.app.state.rms_display
        runtime.released = False
        runtime.series_service._released = False
        refused = client.get(f"/api/v1/workspaces/{ws}/calculated-channels/{cid}/waveform", params={"value_representation": "rms"})
        assert refused.status_code == 403 and refused.json()["detail"]["code"] == "rms_display_not_released"
        assert runtime.stats()["governor"]["reservations"] == 0 and runtime.step_cache.stats()["stores"] == 0       # eligibility never ran
        assert client.get(f"/api/v1/workspaces/{ws}/calculated-channels/{cid}/waveform").status_code == 200

    def test_a_bad_request_in_rms_mode_keeps_its_existing_error_and_releases_the_lease(self, client, ws):
        sid = upload(client, ws)
        r = wave(client, ws, sid, "ALPHA1_VA", value_representation="rms", start_time=0.9, end_time=0.1)
        assert r.status_code == 400 and r.json()["detail"]["code"] == "invalid_time_range"
        clean(client)
        bad = post(client, ws, f"/sources/{sid}/peak-values", {"requests": [], "start_time": 5.0, "end_time": 1.0, "value_representation": "rms"})
        assert bad.status_code == 400
        clean(client)


# ============================================================================================ caching, resources and lease lifetime
class TestResourcesAndLeaseLifetime:
    def test_repeated_requests_compute_once_and_every_consumer_shares_the_series(self, client, ws):
        sid = upload(client, ws)
        wave(client, ws, sid, "ALPHA1_VA", value_representation="rms")
        post(client, ws, f"/sources/{sid}/cursor-values", {"analog_channel_names": ["ALPHA1_VA"], "digital_channel_names": [], "cursor_a_time": 0.5,
                                                           "value_representation": "rms"})
        post(client, ws, f"/sources/{sid}/peak-values", {"requests": [{"channel_name": "ALPHA1_VA", "mode": "max"}], "start_time": 0.0, "end_time": 1.0,
                                                         "value_representation": "rms"})
        post(client, ws, f"/sources/{sid}/annotation-anchor", {"channel_name": "ALPHA1_VA", "approximate_elapsed_seconds": 0.5, "value_representation": "rms"})
        s = stats(client)
        assert s["series_service"]["computations"] == 1 and s["series_cache"]["hits"] == 3 and s["series_cache"]["entries"] == 1
        clean(client)

    def test_the_lease_is_held_for_the_whole_service_call_and_released_after_it(self, client, ws, monkeypatch):
        sid = upload(client, ws)
        runtime = client.app.state.rms_display
        observed = {}
        real = waveform_module.extract_waveform_range

        def watching(*args, **kwargs):
            entry = next(iter(runtime.series_cache._entries.values()))
            observed["refs_during"] = entry.refs
            return real(*args, **kwargs)

        monkeypatch.setattr("app.api.v1.sources.extract_waveform_range", watching)
        assert wave(client, ws, sid, "ALPHA1_VA", value_representation="rms").status_code == 200
        assert observed["refs_during"] == 1
        clean(client)

    def test_the_series_stays_valid_when_its_owner_is_deleted_while_it_is_being_used(self, client, ws, monkeypatch):
        sid = upload(client, ws)
        runtime = client.app.state.rms_display
        expected = kernel(client, ws, sid, "ALPHA1_VA")
        real = waveform_module.extract_waveform_range

        def deleting(*args, **kwargs):
            runtime.evict_owner(ws, "source", sid)                                                       # the owner goes away mid-request
            assert runtime.stats()["governor"]["orphan_bytes"] > 0 and runtime.stats()["series_cache"]["entries"] == 0
            return real(*args, **kwargs)

        monkeypatch.setattr("app.api.v1.sources.extract_waveform_range", deleting)
        body = wave(client, ws, sid, "ALPHA1_VA", value_representation="rms").json()
        assert np.array_equal(arr(body["values"]), expected, equal_nan=True)                             # still the right numbers
        clean(client)

    def test_a_batch_holds_every_channels_lease_and_releases_them_all(self, client, ws):
        sid = upload(client, ws)
        post(client, ws, f"/sources/{sid}/cursor-values", {"analog_channel_names": ["ALPHA1_VA", "ALPHA1_VB", "ALPHA1_IA"], "digital_channel_names": [],
                                                           "cursor_a_time": 0.5, "value_representation": "rms"})
        assert stats(client)["series_cache"]["entries"] == 3
        clean(client)

    def test_only_the_requested_channels_are_computed(self, client, ws):
        sid = upload(client, ws)
        wave(client, ws, sid, "ALPHA1_VA", value_representation="rms")
        assert stats(client)["series_service"]["computations"] == 1

    def test_deleting_the_source_forgets_what_the_display_cached(self, client, ws):
        sid = upload(client, ws)
        wave(client, ws, sid, "ALPHA1_VA", value_representation="rms")
        assert stats(client)["series_cache"]["entries"] == 1
        assert client.delete(f"/api/v1/workspaces/{ws}/sources/{sid}").status_code == 204
        assert stats(client)["series_cache"]["entries"] == 0

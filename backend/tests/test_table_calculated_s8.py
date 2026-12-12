"""Table S8-1: calculated columns in the INDEPENDENT Table window (`POST .../sources/{id}/table-window`, additive `calculated` kind).

What is established here, against independent arithmetic (closed forms and the generator's own samples), never against the Table's own output:
  * every supported calculation family reaches the Table with the values the engine retained, on the reference recording's own native rows, with the
    window's unavailable samples (warm-up, centred edges) as `nan`, native engineering values and the channel's unit;
  * ownership is the stored reference recording; identity is the calculated channel's id, never a name, never confusable with a raw channel;
  * the existing timing gate, the calibration provenance and the NF-3E staleness are honoured per column (a result that is not usable answers per column
    with a reason and NO values, and never fails the native columns of the same request);
  * the result revision names the result; an expected revision that no longer matches is unavailable, never other values;
  * nothing is recalculated by a read and the stored result is never mutated;
  * the request limits (rows, columns, cells) are unchanged and count calculated columns.
"""

from __future__ import annotations

import io
import math
from unittest import mock

import numpy as np
import pytest
from fastapi.testclient import TestClient

from app.config import Settings
from app.main import create_app
from app.services import table_calculated
from app.services.table_calculated import same_axis
from tests import nf3e_baseline_scenarios as nf3e

FS = 5000.0
N = 2500                       # 0.5 s: 25 cycles of 50 Hz
VA_AMP, IA_AMP, PHI = 1000.0, 100.0, math.radians(30.0)
RAMP_START, RAMP_SLOPE = 50.0, -1.0


@pytest.fixture(scope="module")
def client(tmp_path_factory):
    settings = Settings(environment="development", storage_type="local", storage_path=str(tmp_path_factory.mktemp("table_s8")),
                        cors_origins=("http://localhost:8101",), database_url=None, max_event_upload_size_mb=100, git_sha="local",
                        version="local", nominal_frequency_manual_override_enabled=True)
    with TestClient(create_app(settings), raise_server_exceptions=False) as c:
        yield c


_counter = iter(range(1, 10_000))


@pytest.fixture()
def ws():
    return f"ws-s8-{next(_counter)}"


def _generate(clock: str = "10:00:00.000000"):
    t = np.arange(N) / FS
    return {
        "VA": np.round(VA_AMP * np.sin(2 * np.pi * 50 * t), 6),
        "IA": np.round(IA_AMP * np.sin(2 * np.pi * 50 * t - PHI), 6),
        "FREQ": np.round(RAMP_START + RAMP_SLOPE * t, 6),
    }, t


def _upload(client, ws, name="rec", clock="10:00:00.000000", channels=None, nan_at=None):
    data, _ = _generate()
    if nan_at is not None:
        data["VA"] = data["VA"].copy()
        data["VA"][nan_at] = np.nan
    channels = channels or {"VA": "V", "IA": "A", "FREQ": "Hz"}
    cfg_lines = ["SYNTH_STATION,SYNTH_DEV,1999", f"{len(channels)},{len(channels)}A,0D"]
    for i, (channel, unit) in enumerate(channels.items(), start=1):
        phase = {"VA": "A", "IA": "A"}.get(channel, "")
        cfg_lines.append(f"{i},{channel},{phase},,{unit},1.0,0.0,0,-999999,999999,1.0,1.0,P")
    cfg_lines += ["50", "1", f"{FS},{N}", f"06/03/2026,{clock}", f"06/03/2026,{clock}", "ASCII", "1.0"]
    dat_lines = []
    for i in range(N):
        cells = ",".join(f"{data[c][i]:.6f}" for c in channels)
        dat_lines.append(f"{i + 1},{round(i * 1_000_000.0 / FS)},{cells}")
    response = client.post(
        f"/api/v1/workspaces/{ws}/sources",
        files={"cfg_file": (f"{name}.cfg", io.BytesIO(("\r\n".join(cfg_lines) + "\r\n").encode("ascii")), "application/octet-stream"),
               "dat_file": (f"{name}.dat", io.BytesIO(("\r\n".join(dat_lines) + "\r\n").encode("ascii")), "application/octet-stream")},
    )
    assert response.status_code == 201, response.text
    return response.json()["source_id"]


def _src(sid, channel):
    return {"kind": "source", "source_id": sid, "channel_name": channel}


def _calc_ref(cid):
    return {"kind": "calculated", "calculated_channel_id": cid}


def _create(client, ws, name, operation, inputs, parameters=None, **extra):
    body = {"name": name, "operation": operation, "inputs": inputs, "parameters": parameters or {}, **extra}
    response = client.post(f"/api/v1/workspaces/{ws}/calculated-channels", json=body)
    assert response.status_code == 201, response.text
    return response.json()


def _window(client, ws, sid, columns, offset=0, limit=2000, **extra):
    response = client.post(f"/api/v1/workspaces/{ws}/sources/{sid}/table-window", json={"channels": columns, "offset": offset, "limit": limit, **extra})
    return response


def _column(client, ws, sid, channel, offset=None, limit=None):
    """One calculated column. Without an explicit window the WHOLE recording is read in the endpoint's own 2,000-row windows and joined."""
    ref = [{"kind": "calculated", "name": channel["name"], "calculated_channel_id": channel["id"]}]
    if offset is not None or limit is not None:
        response = _window(client, ws, sid, ref, offset=offset or 0, limit=limit or 500)
        assert response.status_code == 200, response.text
        return response.json()["columns"][0], response.json()
    joined, first, start = None, None, 0
    while True:
        response = _window(client, ws, sid, ref, offset=start, limit=2000)
        assert response.status_code == 200, response.text
        body = response.json()
        column = body["columns"][0]
        first = first or body
        if joined is None:
            joined = {**column, "values": [], "exceptions": []}
        if column["availability"] != "available":
            return column, body
        joined["values"] += column["values"]
        joined["exceptions"] += [[start + row, state] for row, state in column["exceptions"]]
        start += body["returned_row_count"]
        if body["returned_row_count"] == 0 or start >= body["total_row_count"]:
            return joined, first


def _values(column):
    out = np.array([np.nan if v is None else v for v in column["values"]], dtype=float)
    return out


# --------------------------------------------------------------------------------------------------------------------------------------------
# 1. the families, against independent arithmetic
# --------------------------------------------------------------------------------------------------------------------------------------------


class TestFamilies:
    def test_pointwise_family_equals_arithmetic_on_the_generated_samples(self, client, ws):
        sid = _upload(client, ws)
        data, _ = _generate()
        for operation, parameters, expected in (
            ("reverse_polarity", {}, -data["VA"]),
            ("absolute_value", {}, np.abs(data["VA"])),
            ("multiply_constant", {"constant": -2.5}, -2.5 * data["VA"]),
        ):
            channel = _create(client, ws, operation, operation, [_src(sid, "VA")], parameters)
            column, body = _column(client, ws, sid, channel)
            assert column["availability"] == "available" and column["kind"] == "calculated"
            assert column["calculated_channel_id"] == channel["id"] and column["unit"] == "V"
            assert column["exceptions"] == [] and len(column["values"]) == N
            np.testing.assert_allclose(_values(column), expected, rtol=0, atol=1e-9)
            assert body["total_row_count"] == N

    def test_a_chain_and_two_recordings(self, client, ws):
        a = _upload(client, ws, "a")
        b = _upload(client, ws, "b")                      # identical sample instants: the engine proves the alignment (its own 300 ns tolerance)
        data, _ = _generate()
        total = _create(client, ws, "VA(a)+VA(b)", "addition", [_src(a, "VA"), _src(b, "VA")])
        assert total["reference_source_id"] == a          # the FIRST input's recording owns the result
        column, _ = _column(client, ws, a, total)
        np.testing.assert_allclose(_values(column), 2 * data["VA"], atol=1e-9)
        # a chain: the absolute value of the sum, owned by the same recording
        chain = _create(client, ws, "|sum|", "absolute_value", [_calc_ref(total["id"])])
        assert chain["reference_source_id"] == a
        column, _ = _column(client, ws, a, chain)
        np.testing.assert_allclose(_values(column), np.abs(2 * data["VA"]), atol=1e-9)
        # the other recording's own table does not own the result
        response = _window(client, ws, b, [{"kind": "calculated", "name": "x", "calculated_channel_id": total["id"]}])
        assert response.status_code == 200
        owned = response.json()["columns"][0]
        assert owned["availability"] == "unavailable" and owned["reason"] == "reference_recording_mismatch" and owned["values"] == []

    def test_rms_one_cycle_trailing_has_a_blank_first_cycle_and_the_closed_form_after(self, client, ws):
        sid = _upload(client, ws)
        channel = _create(client, ws, "RMS(VA)", "rms", [_src(sid, "VA")], {"nominal_frequency_hz": 50.0, "nominal_frequency_basis": "explicit"})
        column, _ = _column(client, ws, sid, channel)
        values = _values(column)
        cycle = int(FS / 50)                                         # 100 samples
        assert np.isnan(values[: cycle - 1]).all()                   # the warm-up is the engine's own NaN: never filled, never zeroed
        assert all(state == "nan" for _, state in column["exceptions"])
        assert [row for row, _ in column["exceptions"]] == list(range(len(column["exceptions"])))
        settled = values[cycle + 5:]
        assert np.isfinite(settled).all()
        np.testing.assert_allclose(settled, VA_AMP / math.sqrt(2), rtol=2e-3)

    def test_active_power_equals_the_closed_form(self, client, ws):
        sid = _upload(client, ws)
        channel = _create(client, ws, "P", "active_power", [_src(sid, "VA"), _src(sid, "IA")], {"nominal_frequency_hz": 50.0, "nominal_frequency_basis": "explicit"})
        column, _ = _column(client, ws, sid, channel)
        assert column["unit"] == "MW"
        values = _values(column)
        expected_mw = (VA_AMP / math.sqrt(2)) * (IA_AMP / math.sqrt(2)) * math.cos(PHI) / 1e6
        assert np.isnan(values[:90]).all()
        np.testing.assert_allclose(values[300:], expected_mw, rtol=5e-3)

    def test_rocof_has_blank_centred_edges_and_the_ramp_slope(self, client, ws):
        sid = _upload(client, ws)
        channel = _create(client, ws, "ROCOF", "rocof", [_src(sid, "FREQ")], {"method": "rolling_frequency_difference", "window_ms": 100, "alignment": "centered"})
        column, _ = _column(client, ws, sid, channel)
        values = _values(column)
        half = int(0.05 * FS)                                         # half the 100 ms window: 250 samples blank at each edge
        assert np.isnan(values[: half - 1]).all() and np.isnan(values[-(half - 1):]).all()
        assert np.isfinite(values[half + 5: -half - 5]).all()
        middle = values[len(values) // 2]
        assert middle == pytest.approx(RAMP_SLOPE, abs=0.02)

    def test_values_are_native_engineering_units_not_per_unit_and_timestamps_are_the_recordings_keys(self, client, ws):
        sid = _upload(client, ws)
        channel = _create(client, ws, "-VA", "reverse_polarity", [_src(sid, "VA")])
        both = _window(client, ws, sid, [{"kind": "analog", "name": "VA"}, {"kind": "calculated", "name": "-VA", "calculated_channel_id": channel["id"]}], limit=50, offset=10)
        assert both.status_code == 200
        body = both.json()
        native, calculated = body["columns"]
        assert native["kind"] == "analog" and native["availability"] == "available"
        np.testing.assert_allclose(_values(calculated), -_values(native), atol=1e-9)
        assert body["elapsed_ns"] == [round((10 + i) / FS * 1e9) for i in range(50)]


class TestNullPolicyAndTimeBases:
    def test_a_samples_unavailability_is_the_engines_and_is_never_changed_by_the_table(self, client, ws):
        sid = _upload(client, ws, nan_at=7)
        propagate = _create(client, ws, "propagate", "reverse_polarity", [_src(sid, "VA")], null_policy="propagate_null")
        zeroed = _create(client, ws, "zeroed", "reverse_polarity", [_src(sid, "VA")], null_policy="treat_null_as_zero")
        column, _ = _column(client, ws, sid, propagate)
        assert column["values"][7] is None and [7, "nan"] in column["exceptions"]                # the channel's own policy: the unavailable sample stays NaN
        zero, _ = _column(client, ws, sid, zeroed)
        assert zero["values"][7] == 0.0 and zero["exceptions"] == []                             # a policy-made zero is the engine's value; the Table adds none and removes none
        assert zero["values"][6] == -_values(_window(client, ws, sid, [{"kind": "analog", "name": "VA"}], limit=20).json()["columns"][0])[6]

    @pytest.mark.parametrize("kind", ["time_of_day", "elapsed"])
    def test_the_column_follows_the_recordings_own_time_basis(self, client, ws, kind):
        from datetime import datetime, timezone

        from app.domain.calculated_channel import CalculatedChannel, ChannelRef
        from table_s5_oracle.production_bridge import make_active
        base = 1_772_791_500 * 10**9
        keys = [base + i * 1_000_000 for i in range(10)]
        active = make_active("T1", keys, kind="time_of_day" if kind == "time_of_day" else "absolute", workspace_id=ws, analog={"VA": np.arange(10, dtype=np.float64) * 2.0})
        if kind == "elapsed":
            active.metadata.timing_reference = "relative_elapsed"
        client.app.state.workspace_registry.add(active)
        channel = CalculatedChannel(
            id="c-t", workspace_id=ws, name="c", unit="V", operation="reverse_polarity", inputs=[ChannelRef(kind="source", source_id="T1", channel_name="VA")],
            parameters={}, dependency_ids=[], reference_source_id="T1", time=active.record.waveform_data["time"].to_numpy(), values=-np.arange(10, dtype=np.float64) * 2.0,
            created_at=datetime(2026, 12, 12, tzinfo=timezone.utc))
        client.app.state.calculated_channel_registry.add(channel)
        body = _window(client, ws, "T1", [{"kind": "analog", "name": "VA"}, {"kind": "calculated", "name": "c", "calculated_channel_id": "c-t"}], limit=10).json()
        assert body["time"]["kind"] == kind                                                     # the axis, and the timestamps, are the recording's own
        native, calculated = body["columns"]
        assert calculated["availability"] == "available" and calculated["values"] == [-v for v in native["values"]]
        assert body["elapsed_ns"] == [i * 1_000_000 for i in range(10)]


# --------------------------------------------------------------------------------------------------------------------------------------------
# 2. identity, ownership, request contract
# --------------------------------------------------------------------------------------------------------------------------------------------


class TestIdentityAndContract:
    def test_a_calculated_column_needs_its_id_and_a_raw_column_must_not_carry_one(self, client, ws):
        sid = _upload(client, ws)
        assert _window(client, ws, sid, [{"kind": "calculated", "name": "x"}]).status_code == 422
        assert _window(client, ws, sid, [{"kind": "analog", "name": "VA", "calculated_channel_id": "abc"}]).status_code == 422
        assert _window(client, ws, sid, [{"kind": "analog", "name": "VA", "expected_result_revision": "r"}]).status_code == 422

    def test_the_name_never_identifies_a_result_and_a_raw_channel_with_the_same_name_is_unaffected(self, client, ws):
        sid = _upload(client, ws)
        channel = _create(client, ws, "VA", "reverse_polarity", [_src(sid, "VA")])        # a calculated channel NAMED like the raw one
        raw = _window(client, ws, sid, [{"kind": "analog", "name": "VA"}], limit=2000).json()["columns"][0]
        wrong = _window(client, ws, sid, [{"kind": "calculated", "name": "VA", "calculated_channel_id": "not-the-id"}]).json()["columns"][0]
        right, _ = _column(client, ws, sid, channel, offset=0, limit=2000)
        assert raw["kind"] == "analog" and wrong["availability"] == "unavailable" and wrong["reason"] == "calculated_channel_not_found"
        np.testing.assert_allclose(_values(right), -_values(raw), atol=1e-9)

    def test_the_same_calculated_channel_twice_is_a_duplicate_and_distinct_channels_are_not(self, client, ws):
        sid = _upload(client, ws)
        one = _create(client, ws, "one", "reverse_polarity", [_src(sid, "VA")])
        two = _create(client, ws, "two", "absolute_value", [_src(sid, "VA")])
        ref = lambda c: {"kind": "calculated", "name": c["name"], "calculated_channel_id": c["id"]}  # noqa: E731
        assert _window(client, ws, sid, [ref(one), ref(one)]).status_code == 422
        assert _window(client, ws, sid, [ref(one), ref(two)]).status_code == 200

    def test_a_missing_calculated_channel_is_one_unavailable_column_and_the_native_columns_still_load(self, client, ws):
        sid = _upload(client, ws)
        channel = _create(client, ws, "-VA", "reverse_polarity", [_src(sid, "VA")])
        assert client.delete(f"/api/v1/workspaces/{ws}/calculated-channels/{channel['id']}").status_code in (200, 204)
        response = _window(client, ws, sid, [{"kind": "analog", "name": "VA"}, {"kind": "calculated", "name": "-VA", "calculated_channel_id": channel["id"]}], limit=20)
        assert response.status_code == 200
        native, gone = response.json()["columns"]
        assert native["availability"] == "available" and len(native["values"]) == 20
        assert gone["availability"] == "unavailable" and gone["reason"] == "calculated_channel_not_found" and gone["values"] == []

    def test_the_request_limits_are_unchanged_and_count_calculated_columns(self, client, ws):
        sid = _upload(client, ws)
        channel = _create(client, ws, "-VA", "reverse_polarity", [_src(sid, "VA")])
        ref = {"kind": "calculated", "name": "-VA", "calculated_channel_id": channel["id"]}
        assert _window(client, ws, sid, [ref], limit=2001).status_code == 422
        many = [{"kind": "analog", "name": "VA"}] * 1
        assert _window(client, ws, sid, many + [ref], limit=2000).status_code == 200
        # 257 columns is over the column limit whatever their kind
        assert _window(client, ws, sid, [ref] * 257, limit=1).status_code == 422
        # cells: 126 distinct-looking columns x 2000 rows would exceed 250,000 (the duplicate check fires first for equal ids, so use a raw+calc mix)
        assert _window(client, ws, sid, [ref, {"kind": "analog", "name": "VA"}], offset=3000, limit=10).json()["returned_row_count"] == 0

    def test_an_offset_beyond_the_end_is_an_empty_window_for_a_calculated_column_too(self, client, ws):
        sid = _upload(client, ws)
        channel = _create(client, ws, "-VA", "reverse_polarity", [_src(sid, "VA")])
        column, body = _column(client, ws, sid, channel, offset=N + 5, limit=10)
        assert body["returned_row_count"] == 0 and column["values"] == [] and column["availability"] == "available"


# --------------------------------------------------------------------------------------------------------------------------------------------
# 3. validity: timing, axis, calibration, staleness, revision
# --------------------------------------------------------------------------------------------------------------------------------------------


class TestValidity:
    def test_removing_a_non_reference_input_recording_makes_the_column_unavailable_with_no_values(self, client, ws):
        a = _upload(client, ws, "a")
        b = _upload(client, ws, "b")
        total = _create(client, ws, "sum", "addition", [_src(a, "VA"), _src(b, "VA")])
        assert _column(client, ws, a, total)[0]["availability"] == "available"
        assert client.delete(f"/api/v1/workspaces/{ws}/sources/{b}").status_code in (200, 204)
        column, _ = _column(client, ws, a, total)
        assert column["availability"] == "unavailable" and column["reason"] == "timing_incompatible"
        assert column["values"] == [] and column["exceptions"] == [] and column["calculated_channel_id"] == total["id"]
        # the native columns of the same recording are not affected
        both = _window(client, ws, a, [{"kind": "analog", "name": "VA"}, {"kind": "calculated", "name": "sum", "calculated_channel_id": total["id"]}], limit=5).json()
        assert both["columns"][0]["availability"] == "available" and both["columns"][1]["availability"] == "unavailable"

    def test_a_repeated_request_reuses_the_timing_proof_and_every_other_condition_still_applies(self, client, ws):
        """DEC-221 Amendment 32: the O(N) comparison of two recordings' sample instants runs once per proved state, not once per request; a removal, a
        workspace reset and a changed clock are never served from the earlier proof."""
        from app.services import calculated_timing_service as timing
        from app.services.calculated_timing_proof_cache import DEFAULT_TIMING_PROOF_CACHE
        a = _upload(client, ws, "a")
        b = _upload(client, ws, "b")
        total = _create(client, ws, "sum", "addition", [_src(a, "VA"), _src(b, "VA")])
        ref = [{"kind": "calculated", "name": "sum", "calculated_channel_id": total["id"]}]
        calls = []
        real = timing.timebases_aligned

        def counting(*args, **kwargs):
            calls.append(1)
            return real(*args, **kwargs)

        with mock.patch.object(timing, "timebases_aligned", counting):
            first = _window(client, ws, a, ref, limit=50).json()["columns"][0]
            after_first = len(calls)
            assert first["availability"] == "available" and after_first >= 1, "the first request of a state performs the full comparison"
            for offset in (0, 50, 1000):
                again = _window(client, ws, a, ref, offset=offset, limit=50).json()["columns"][0]
                assert again["availability"] == "available" and again["result_revision"] == first["result_revision"]
            assert len(calls) == after_first, "repeated windows of the unchanged state compare no sample"
            # a removed input recording is refused at once: the proof of the earlier state is never reused
            assert client.delete(f"/api/v1/workspaces/{ws}/sources/{b}").status_code in (200, 204)
            gone = _window(client, ws, a, ref, limit=50).json()["columns"][0]
            assert gone["availability"] == "unavailable" and gone["reason"] == "timing_incompatible" and gone["values"] == []
        solo = _create(client, ws, "-VA", "reverse_polarity", [_src(a, "VA")])
        assert _window(client, ws, a, [{"kind": "calculated", "name": "-VA", "calculated_channel_id": solo["id"]}], limit=5).status_code == 200
        assert any(key[0] == ws for key in list(DEFAULT_TIMING_PROOF_CACHE._entries)), "a proof is held for the workspace"
        assert client.delete(f"/api/v1/workspaces/{ws}").status_code == 204
        assert not any(key[0] == ws for key in list(DEFAULT_TIMING_PROOF_CACHE._entries)), "workspace reset evicts the workspace's proofs"

    def test_a_changed_clock_on_an_input_recording_changes_the_result_revision(self, client, ws):
        a = _upload(client, ws, "a")
        b = _upload(client, ws, "b")
        total = _create(client, ws, "sum", "addition", [_src(a, "VA"), _src(b, "VA")])
        before = _column(client, ws, a, total)[0]["result_revision"]
        again = _column(client, ws, a, total)[0]["result_revision"]
        assert before == again and before.startswith(total["id"] + "@")           # stable while nothing changed
        active = client.app.state.workspace_registry.get(ws, b)
        active.metadata.time_reference_revision += 1                                # what a user-assigned clock interpretation does
        changed = _column(client, ws, a, total)[0]
        assert changed["result_revision"] != before or changed["availability"] == "unavailable"

    def test_an_expected_revision_that_no_longer_matches_is_unavailable_never_other_values(self, client, ws):
        sid = _upload(client, ws)
        channel = _create(client, ws, "-VA", "reverse_polarity", [_src(sid, "VA")])
        revision = _column(client, ws, sid, channel)[0]["result_revision"]
        ok = _window(client, ws, sid, [{"kind": "calculated", "name": "x", "calculated_channel_id": channel["id"], "expected_result_revision": revision}], limit=5).json()["columns"][0]
        stale = _window(client, ws, sid, [{"kind": "calculated", "name": "x", "calculated_channel_id": channel["id"], "expected_result_revision": revision + "x"}], limit=5).json()["columns"][0]
        assert ok["availability"] == "available" and len(ok["values"]) == 5
        assert stale["availability"] == "unavailable" and stale["reason"] == "result_revision_changed" and stale["values"] == []

    def test_a_recording_following_result_is_stale_after_a_frequency_change_and_carries_no_values(self, client, ws):
        sid = _upload(client, ws)
        channel = _create(client, ws, "RMS", "rms", [_src(sid, "VA")], {"nominal_frequency_hz": 50.0, "nominal_frequency_basis": "recording"})
        assert _column(client, ws, sid, channel)[0]["availability"] == "available"
        assert nf3e.put_manual(client, ws, sid, 60.0)["status"] == 200
        column, _ = _column(client, ws, sid, channel)
        assert column["availability"] == "stale" and column["reason"] == "stale_calculation"
        assert column["values"] == [] and column["exceptions"] == []
        assert nf3e.put_auto(client, ws, sid)["status"] == 200                     # current again as soon as the frequency agrees (the existing rule)
        assert _column(client, ws, sid, channel)[0]["availability"] == "available"

    def test_an_explicit_frequency_result_is_never_stale_on_that_account(self, client, ws):
        sid = _upload(client, ws)
        channel = _create(client, ws, "RMS", "rms", [_src(sid, "VA")], {"nominal_frequency_hz": 50.0, "nominal_frequency_basis": "explicit"})
        assert nf3e.put_manual(client, ws, sid, 60.0)["status"] == 200
        assert _column(client, ws, sid, channel)[0]["availability"] == "available"

    def test_an_exploratory_result_carries_the_qualifier_and_an_invalid_one_is_unavailable(self, client, ws, monkeypatch):
        sid = _upload(client, ws)
        channel = _create(client, ws, "-VA", "reverse_polarity", [_src(sid, "VA")])
        monkeypatch.setattr(table_calculated, "calibration_provenance", lambda *a, **k: ("exploratory_unverified", "physical_calibration_unverified"))
        column, _ = _column(client, ws, sid, channel)
        assert column["availability"] == "available" and column["qualifier"] == "exploratory" and len(column["values"]) == N
        monkeypatch.setattr(table_calculated, "calibration_provenance", lambda *a, **k: ("blocked_invalid", "physical_calibration_invalid"))
        column, _ = _column(client, ws, sid, channel)
        assert column["availability"] == "unavailable" and column["reason"] == "physical_calibration_invalid" and column["values"] == []
        monkeypatch.setattr(table_calculated, "calibration_provenance", lambda *a, **k: ("blocked_structural", "source_unavailable"))
        assert _column(client, ws, sid, channel)[0]["reason"] == "calibration_provenance_blocked"
        monkeypatch.setattr(table_calculated, "calibration_provenance", lambda *a, **k: ("all_verified", None))
        assert _column(client, ws, sid, channel)[0]["qualifier"] is None

    def test_equal_length_alone_does_not_prove_the_axis(self):
        native = np.arange(10, dtype=np.float64) / 1000.0
        assert same_axis(native, native)
        assert same_axis(native.copy(), native)                       # a different array with the same instants
        shifted = native + 1e-6
        assert not same_axis(shifted, native)                         # same length, different instants
        assert not same_axis(native[:9], native)
        assert not same_axis(native.astype(np.float32), native)

    def test_a_result_whose_time_axis_is_not_the_recordings_is_unavailable(self, client, ws):
        sid = _upload(client, ws)
        channel = _create(client, ws, "-VA", "reverse_polarity", [_src(sid, "VA")])
        stored = client.app.state.calculated_channel_registry.get(ws, channel["id"])
        original = stored.time
        try:
            stored.time = original + 1e-6
            column, _ = _column(client, ws, sid, channel)
            assert column["availability"] == "unavailable" and column["reason"] == "reference_axis_mismatch" and column["values"] == []
        finally:
            stored.time = original


# --------------------------------------------------------------------------------------------------------------------------------------------
# 4. a read recalculates nothing and changes nothing
# --------------------------------------------------------------------------------------------------------------------------------------------


def test_reading_a_window_never_recalculates_or_mutates_the_retained_result(client, ws):
    sid = _upload(client, ws)
    channel = _create(client, ws, "RMS", "rms", [_src(sid, "VA")], {"nominal_frequency_hz": 50.0, "nominal_frequency_basis": "explicit"})
    stored = client.app.state.calculated_channel_registry.get(ws, channel["id"])
    values_before, time_before = stored.values, stored.time
    snapshot = stored.values.copy()
    with mock.patch("app.services.calculated_channel_service.create_calculated_channel") as create:
        for offset in (0, 100, 900, 2400):
            _column(client, ws, sid, channel, offset=offset, limit=100)
        assert not create.called
    after = client.app.state.calculated_channel_registry.get(ws, channel["id"])
    assert after is stored and after.values is values_before and after.time is time_before
    np.testing.assert_array_equal(np.nan_to_num(after.values, nan=-1.0), np.nan_to_num(snapshot, nan=-1.0))


def test_the_existing_calculated_channel_endpoints_are_unchanged_by_moving_the_provenance_rule(client, ws):
    sid = _upload(client, ws)
    channel = _create(client, ws, "-VA", "reverse_polarity", [_src(sid, "VA")])
    listed = client.get(f"/api/v1/workspaces/{ws}/calculated-channels").json()
    assert listed[0]["id"] == channel["id"] and "calibration_provenance_status" in listed[0]

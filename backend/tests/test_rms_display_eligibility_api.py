"""RMS Waveform Toggle R1 -- `POST /api/v1/workspaces/{ws}/rms-display/eligibility` through the real application.

Recordings are uploaded as COMTRADE through the normal endpoint (the NF-3D synthetic fault recording), so the frequency provenance seen here
is exactly what an engineer's recording produces: declared, assumed (unparseable `lf`), declared-but-unusable and Manual.
"""

from __future__ import annotations

import itertools
import json

import pytest
from fastapi.testclient import TestClient

import app.domain.rms_prerequisites as shared
from app.config import Settings
from app.domain.calculated_channel import OP_ACTIVE_POWER, CalculatedChannel, ChannelRef
from app.domain.channel_classification import POWER
from app.main import create_app
from app.schemas.rms_display import MAX_CHANNELS_PER_REQUEST
from tests import nf3d_baseline_scenarios as scn
from tests import nf3e_baseline_scenarios as nf3e

_ids = itertools.count(1)
URL = "/api/v1/workspaces/{ws}/rms-display/eligibility"


@pytest.fixture(scope="module")
def client(tmp_path_factory):
    settings = Settings(environment="development", storage_type="local", storage_path=str(tmp_path_factory.mktemp("rms_r1")),
                        cors_origins=("http://localhost:8101",), database_url=None, max_event_upload_size_mb=100, git_sha="local",
                        version="local", nominal_frequency_manual_override_enabled=True)
    with TestClient(create_app(settings), raise_server_exceptions=False) as c:
        yield c


@pytest.fixture()
def ws(client):
    return f"ws-rms-r1-{next(_ids)}"


def rec(client, ws, key="r50"):
    fs, f, lf = scn.RECORDINGS[key]
    sid = scn.upload(client, ws, key, fs, f, lf)
    assert sid is not None
    return sid


def channel(sid, name="VA"):
    return {"kind": "source", "source_id": sid, "channel_name": f"ALPHA1_{name}"}


def post(client, ws, channels):
    return client.post(URL.format(ws=ws), json={"channels": channels})


def results(client, ws, channels):
    r = post(client, ws, channels)
    assert r.status_code == 200, r.text
    return r.json()["results"]


def one(client, ws, ref):
    (result,) = results(client, ws, [ref])
    return result


def rms_following(client, ws, sid, hz=50):
    created = nf3e.create(client, ws, "rms", "rms", [nf3e.src(sid, "VA")], {"nominal_frequency_hz": hz, "nominal_frequency_basis": "recording"})
    assert created["status"] == 201, created
    return created["id"]


class TestTheWireContract:
    def test_a_voltage_and_a_current_channel_of_a_declared_recording_are_eligible_in_request_order(self, client, ws):
        sid = rec(client, ws)
        got = results(client, ws, [channel(sid, "IA"), channel(sid, "VA")])
        assert [g["channel"]["channel_name"] for g in got] == ["ALPHA1_IA", "ALPHA1_VA"]
        for g in got:
            assert g["eligible"] is True and g["reason_code"] is None and g["message"] is None
            assert (g["native_form"], g["native_form_basis"], g["detector_result"]) == ("instantaneous", "detector", "likely_instantaneous")
            assert g["qualifiers"] == ["form_inferred"]
            assert (g["nominal_frequency_hz"], g["nominal_frequency_origin"], g["nominal_frequency_revision"]) == (50.0, "recording_metadata", 0)

    def test_the_response_has_exactly_the_documented_fields(self, client, ws):
        sid = rec(client, ws)
        (got,) = results(client, ws, [channel(sid)])
        assert sorted(got) == sorted([
            "channel", "eligible", "reason_code", "message", "native_form", "native_form_basis", "detector_result", "qualifiers",
            "nominal_frequency_hz", "nominal_frequency_origin", "nominal_frequency_revision"])

    def test_the_request_has_no_frequency_field_and_a_supplied_one_changes_nothing(self, client, ws):
        sid = rec(client, ws)
        plain = results(client, ws, [channel(sid)])
        r = client.post(URL.format(ws=ws), json={"channels": [channel(sid)], "nominal_frequency_hz": 7.0, "override": True})
        assert r.status_code == 200 and r.json()["results"] == plain
        schema = client.app.openapi()["components"]["schemas"]["RmsDisplayEligibilityRequest"]
        assert sorted(schema["properties"]) == ["channels"]

    def test_it_is_one_post_endpoint_and_nothing_else_was_added_for_the_feature(self, client):
        paths = {p: sorted(ops) for p, ops in client.app.openapi()["paths"].items() if "rms-display" in p}
        assert paths == {"/api/v1/workspaces/{workspace_id}/rms-display/eligibility": ["post"]}


class TestBatchValidation:
    def test_64_channels_are_accepted(self, client, ws):
        sid = rec(client, ws)
        refs = [channel(sid, f"V{i}") for i in range(MAX_CHANNELS_PER_REQUEST)]
        assert MAX_CHANNELS_PER_REQUEST == 64
        got = results(client, ws, refs)
        assert len(got) == 64 and {g["reason_code"] for g in got} == {"channel_not_found"}

    def test_more_than_64_channels_are_rejected_with_the_standard_validation_response_before_any_detector_runs(self, client, ws, monkeypatch):
        sid = rec(client, ws)
        monkeypatch.setattr(shared, "classify_waveform_form", lambda *a, **k: pytest.fail("the detector must not run"))
        r = post(client, ws, [channel(sid, f"V{i}") for i in range(65)])
        assert r.status_code == 422
        assert r.json()["detail"][0]["loc"][-1] == "channels" and "at most 64" in r.json()["detail"][0]["msg"]

    def test_a_duplicate_channel_is_rejected_before_any_detector_runs(self, client, ws, monkeypatch):
        sid = rec(client, ws)
        monkeypatch.setattr(shared, "classify_waveform_form", lambda *a, **k: pytest.fail("the detector must not run"))
        r = post(client, ws, [channel(sid, "VA"), channel(sid, "IA"), channel(sid, "VA")])
        assert r.status_code == 422 and "only once" in json.dumps(r.json())

    def test_the_same_channel_of_two_recordings_is_not_a_duplicate(self, client, ws):
        a, b = rec(client, ws), rec(client, ws, "r60")
        assert [g["eligible"] for g in results(client, ws, [channel(a), channel(b)])] == [True, True]

    @pytest.mark.parametrize("channels", [[], [{"kind": "source", "source_id": "x"}], [{"kind": "calculated"}], "not-a-list"])
    def test_an_empty_or_malformed_batch_is_a_validation_error(self, client, ws, channels):
        assert post(client, ws, channels).status_code == 422

    def test_a_blank_workspace_is_the_established_400(self, client):
        r = client.post(URL.format(ws="%20"), json={"channels": [channel("x")]})
        assert r.status_code == 400 and r.json()["detail"]["code"] == "invalid_workspace"


class TestFrequencyProvenance:
    def test_a_declared_60_hz_recording_reports_60_hz(self, client, ws):
        got = one(client, ws, channel(rec(client, ws, "r60")))
        assert (got["eligible"], got["nominal_frequency_hz"], got["nominal_frequency_origin"]) == (True, 60.0, "recording_metadata")

    def test_an_assumed_frequency_keeps_its_provenance_and_is_flagged(self, client, ws):
        got = one(client, ws, channel(rec(client, ws, "assumed_50")))
        assert got["eligible"] is True and (got["nominal_frequency_hz"], got["nominal_frequency_origin"]) == (50.0, "assumed_default")
        assert got["qualifiers"] == ["nominal_frequency_assumed", "form_inferred"]

    @pytest.mark.parametrize("key", ["declared_zero", "declared_nan", "declared_inf", "declared_negative_50", "declared_0_5", "declared_1001"])
    def test_an_unusable_declared_frequency_is_a_typed_not_eligible_result_never_a_50_hz_default(self, client, ws, key):
        got = one(client, ws, channel(rec(client, ws, key)))
        assert (got["eligible"], got["reason_code"]) == (False, "nominal_frequency_unusable")
        assert (got["nominal_frequency_hz"], got["nominal_frequency_origin"]) == (None, "unusable")
        assert got["native_form"] is None and got["detector_result"] is None

    def test_a_manual_value_is_used_and_reported_and_auto_restores_the_declared_one(self, client, ws):
        sid = rec(client, ws)
        assert nf3e.put_manual(client, ws, sid, 60.0)["status"] == 200
        manual = one(client, ws, channel(sid))
        assert (manual["nominal_frequency_hz"], manual["nominal_frequency_origin"], manual["nominal_frequency_revision"]) == (60.0, "manual", 1)
        assert "nominal_frequency_assumed" not in manual["qualifiers"]
        assert nf3e.put_auto(client, ws, sid)["status"] == 200
        auto = one(client, ws, channel(sid))
        assert (auto["nominal_frequency_hz"], auto["nominal_frequency_origin"]) == (50.0, "recording_metadata")

    def test_a_manual_value_repairs_an_unusable_declaration(self, client, ws):
        sid = rec(client, ws, "declared_zero")
        assert one(client, ws, channel(sid))["reason_code"] == "nominal_frequency_unusable"
        nf3e.put_manual(client, ws, sid, 50.0)
        assert one(client, ws, channel(sid))["eligible"] is True


class TestChannels:
    def test_a_calculated_rms_channel_is_not_converted_again(self, client, ws):
        sid = rec(client, ws)
        got = one(client, ws, {"kind": "calculated", "calculated_channel_id": rms_following(client, ws, sid)})
        assert (got["eligible"], got["reason_code"], got["native_form_basis"]) == (False, "already_rms", "declared_waveform_form")

    def test_a_stale_recording_following_channel_is_reported_stale_until_the_frequency_returns(self, client, ws):
        sid = rec(client, ws)
        ref = {"kind": "calculated", "calculated_channel_id": rms_following(client, ws, sid)}
        nf3e.put_manual(client, ws, sid, 60.0)
        stale = one(client, ws, ref)
        assert (stale["eligible"], stale["reason_code"]) == (False, "calculated_channel_stale")
        assert (stale["nominal_frequency_hz"], stale["nominal_frequency_origin"]) == (60.0, "manual")
        nf3e.put_auto(client, ws, sid)
        assert one(client, ws, ref)["reason_code"] == "already_rms"

    def test_a_calculated_power_channel_is_an_unsupported_quantity(self, client, ws):
        sid = rec(client, ws)
        base = client.app.state.calculated_channel_registry.get(ws, rms_following(client, ws, sid))
        client.app.state.calculated_channel_registry.add(CalculatedChannel(
            id="calc-power", workspace_id=ws, name="P", unit="W", operation=OP_ACTIVE_POWER,
            inputs=[ChannelRef(kind="calculated", calculated_channel_id=base.id)] * 2, parameters={}, dependency_ids=[base.id],
            reference_source_id=base.reference_source_id, time=base.time, values=base.values, created_at=base.created_at,
            engineering_type=POWER, waveform_form="rms"))
        got = one(client, ws, {"kind": "calculated", "calculated_channel_id": "calc-power"})
        assert (got["eligible"], got["reason_code"]) == (False, "quantity_not_supported")

    def test_an_unknown_channel_recording_calculated_channel_or_workspace_is_a_result_not_an_error(self, client, ws):
        sid = rec(client, ws)
        got = results(client, ws, [channel(sid, "NOPE"), channel("no-such-recording"), {"kind": "calculated", "calculated_channel_id": "x"}, channel(sid)])
        assert [g["reason_code"] for g in got] == ["channel_not_found"] * 3 + [None]
        assert one(client, "ws-that-does-not-exist", channel("a"))["reason_code"] == "channel_not_found"

    def test_a_channel_that_fails_a_metadata_step_reads_no_sample_and_runs_no_detector(self, client, ws, monkeypatch):
        sid = rec(client, ws, "declared_zero")
        monkeypatch.setattr(shared, "classify_waveform_form", lambda *a, **k: pytest.fail("the detector must not run"))
        assert one(client, ws, channel(sid))["reason_code"] == "nominal_frequency_unusable"


class TestReadOnly:
    def _state(self, client, ws, sid):
        calcs = [(c["id"], c["name"], c["parameters"], c["waveform_form"]) for c in nf3e.inventory_raw(client, ws)]
        sources = client.get(f"/api/v1/workspaces/{ws}/sources").json()
        channels = client.get(f"/api/v1/workspaces/{ws}/sources/{sid}/channels").json()
        wave = client.get(f"/api/v1/workspaces/{ws}/sources/{sid}/waveform", params={"channel_name": "ALPHA1_VA"}).json()
        return json.dumps([calcs, sources, channels, wave, nf3e.nominal(client, ws, sid)], sort_keys=True, default=str)

    def test_calling_it_changes_nothing_a_client_can_observe(self, client, ws):
        sid = rec(client, ws)
        rms_following(client, ws, sid)
        refs = [channel(sid, "VA"), channel(sid, "IA"), channel(sid, "NOPE")]
        before = self._state(client, ws, sid)
        first = results(client, ws, refs)
        for _ in range(3):
            assert results(client, ws, refs) == first
        assert self._state(client, ws, sid) == before

    def test_the_stored_channel_metadata_is_never_rewritten_with_a_detector_verdict(self, client, ws):
        sid = rec(client, ws)
        one(client, ws, channel(sid))
        meta = client.app.state.workspace_registry.get(ws, sid).metadata
        assert {c.waveform_form for c in meta.analog_channels} == {"unknown"}

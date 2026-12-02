"""RMS Waveform Toggle R5 -- the OpenAPI description of the RMS display response.

Two promises are checked. The document must describe what an RMS response and a typed refusal really are (every documented member is validated
against a real response), and the description must change nothing else: native schemas, parameters and request bodies are identical to the document
the application generated before the description existed, and a native response is byte for byte what it was and carries none of the RMS members.
"""

from __future__ import annotations

import copy
import itertools
from contextlib import ExitStack

import pytest
from fastapi import FastAPI

import app.services.rms_series_service as series_module
from app.api.v1 import rms_display_openapi as doc
from tests import nf3e_baseline_scenarios as nf3e
from tests import nf3d_baseline_scenarios as scn
from tests.rms_display_support import make_client

_ids = itertools.count(1)
SRC = "/api/v1/workspaces/{workspace_id}/sources/{source_id}"
CALC = "/api/v1/workspaces/{workspace_id}/calculated-channels"
EIGHT = [
    ("get", f"{SRC}/waveform", "WaveformRangeOut", "WaveformRangeRmsOut"),
    ("post", f"{SRC}/cursor-values", "CursorValuesOut", "CursorValuesRmsOut"),
    ("post", f"{SRC}/peak-values", "PeakValueBatchOut", "PeakValueBatchRmsOut"),
    ("post", f"{SRC}/annotation-anchor", "AnnotationAnchorOut", "AnnotationAnchorRmsOut"),
    ("get", f"{CALC}/{{calculated_channel_id}}/waveform", "CalculatedWaveformRangeOut", "CalculatedWaveformRangeRmsOut"),
    ("post", f"{CALC}/cursor-values", "CalculatedCursorValuesOut", "CalculatedCursorValuesRmsOut"),
    ("post", f"{CALC}/peak-values", "CalculatedPeakBatchOut", "CalculatedPeakBatchRmsOut"),
    ("post", f"{CALC}/{{calculated_channel_id}}/annotation-anchor", "CalculatedAnnotationAnchorOut", "CalculatedAnnotationAnchorRmsOut"),
]
RMS_MEMBERS = {"display_representation"}


@pytest.fixture()
def client(tmp_path):
    with make_client(tmp_path) as c:
        yield c


@pytest.fixture()
def ws():
    return f"ws-rms-r5-{next(_ids)}"


@pytest.fixture()
def documents(client):
    """(the document the application generated before the description existed, the document it serves now)."""
    app = client.app
    app.openapi_schema = None
    plain = copy.deepcopy(FastAPI.openapi(app))
    app.openapi_schema = None
    return plain, app.openapi()


def upload(client, ws):
    fs, f, lf = scn.RECORDINGS["r50"]
    return scn.upload(client, ws, "r50", fs, f, lf)


def wave(client, ws, sid, **params):
    return client.get(f"/api/v1/workspaces/{ws}/sources/{sid}/waveform", params={"channel_name": "ALPHA1_VA", **params})


def post(client, ws, path, body):
    return client.post(f"/api/v1/workspaces/{ws}{path}", json=body)


# ============================================================================================ the description changes nothing else
class TestNativeDocumentIsUnchanged:
    def test_every_native_schema_parameter_and_request_body_is_exactly_what_it_was(self, documents):
        plain, served = documents
        for name, definition in plain["components"]["schemas"].items():
            assert served["components"]["schemas"][name] == definition, name
        for path, item in plain["paths"].items():
            for method, operation in item.items():
                other = served["paths"][path][method]
                assert other.get("parameters") == operation.get("parameters"), (method, path)
                assert other.get("requestBody") == operation.get("requestBody"), (method, path)
                assert other["operationId"] == operation["operationId"]
        assert set(served["paths"]) == set(plain["paths"])

    def test_only_the_eight_display_operations_gain_responses(self, documents):
        plain, served = documents
        changed = {(path, method) for path, item in plain["paths"].items() for method, op in item.items() if served["paths"][path][method]["responses"] != op["responses"]}
        assert changed == {(path, method) for method, path, *_ in EIGHT}

    def test_no_native_response_model_declares_an_rms_member(self, documents):
        _, served = documents
        for _, _, native, _ in EIGHT:
            assert not RMS_MEMBERS & set(served["components"]["schemas"][native]["properties"]), native


# ============================================================================================ the eight operations describe the RMS response
class TestRmsResponseIsDescribed:
    @pytest.mark.parametrize(("method", "path", "native", "variant"), EIGHT)
    def test_the_200_is_the_unchanged_native_schema_or_the_rms_variant(self, documents, method, path, native, variant):
        plain, served = documents
        schema = served["paths"][path][method]["responses"]["200"]["content"]["application/json"]["schema"]
        assert schema["anyOf"] == [plain["paths"][path][method]["responses"]["200"]["content"]["application/json"]["schema"],
                                   {"$ref": f"#/components/schemas/{variant}"}]
        assert schema["anyOf"][0] == {"$ref": f"#/components/schemas/{native}"}

    def test_the_variants_add_only_optional_members_and_inherit_every_native_one(self, documents):
        _, served = documents
        schemas = served["components"]["schemas"]
        for _, _, native, variant in EIGHT:
            added = set(schemas[variant]["properties"]) - set(schemas[native]["properties"])
            assert added <= RMS_MEMBERS, (variant, added)
            if "channels" not in schemas[native]["properties"] and "results" not in schemas[native]["properties"]:
                assert "display_representation" in added, variant                                          # the batch variants carry it on their items
            assert set(schemas[native]["properties"]) - {"channels", "results"} <= set(schemas[variant]["properties"]), variant
            assert not RMS_MEMBERS & set(schemas[variant].get("required", [])), variant                    # optional: absent on a native response

    def test_the_nested_items_of_a_batch_carry_the_members(self, documents):
        _, served = documents
        schemas = served["components"]["schemas"]
        for item in ("ChannelCursorValuesRmsOut", "CalculatedCursorValuesItemRmsOut", "PeakValueResultRmsOut", "CalculatedPeakResultRmsOut"):
            assert "display_representation" in schemas[item]["properties"], item

    def test_the_display_representation_members_are_described(self, documents):
        _, served = documents
        schemas = served["components"]["schemas"]
        assert set(schemas["DisplayRepresentationOut"]["properties"]) >= {
            "requested", "applied", "reason_code", "message", "native_form", "native_form_basis", "detector_result", "qualifiers",
            "nominal_frequency_hz", "nominal_frequency_origin", "nominal_frequency_revision", "window", "first_valid_time",
            "unavailable_reason", "a_unavailable_reason", "b_unavailable_reason"}
        assert schemas["DisplayRepresentationOut"]["properties"]["applied"]["enum"] == ["rms", "native"]
        assert "kind" in schemas["RmsWindowOut"]["properties"] and "seconds" in schemas["RmsWindowOut"]["properties"]

    @pytest.mark.parametrize(("method", "path", "native", "variant"), EIGHT)
    def test_the_typed_refusals_are_documented_with_the_retry_after_header(self, documents, method, path, native, variant):
        _, served = documents
        responses = served["paths"][path][method]["responses"]
        assert {"200", "403", "422", "500", "503"} <= set(responses)
        assert responses["503"]["headers"]["Retry-After"]["schema"] == {"type": "integer"}
        assert "rms_busy" in responses["503"]["description"] and "rms_display_not_released" in responses["403"]["description"]
        assert "rms_computation_failed" in responses["500"]["description"] and "rms_too_large" in responses["422"]["description"]
        assert {"$ref": "#/components/schemas/RmsDisplayErrorOut"} in responses["422"]["content"]["application/json"]["schema"]["anyOf"]
        assert len(responses["422"]["content"]["application/json"]["schema"]["anyOf"]) == 2                  # the standard validation error stays


# ============================================================================================ the description matches real responses
class TestDescriptionMatchesRealResponses:
    def test_real_rms_responses_validate_against_the_variants_and_carry_the_members(self, client, ws):
        sid = upload(client, ws)
        wave_body = wave(client, ws, sid, value_representation="rms").json()
        doc.WaveformRangeRmsOut.model_validate(wave_body)
        assert wave_body["display_representation"]["applied"] == "rms"
        cursor = post(client, ws, f"/sources/{sid}/cursor-values", {"analog_channel_names": ["ALPHA1_VA", "ALPHA1_IA"], "digital_channel_names": [],
                                                                    "cursor_a_time": 0.05, "cursor_b_time": 0.001, "value_representation": "rms"}).json()
        parsed = doc.CursorValuesRmsOut.model_validate(cursor)
        assert all(c.display_representation.applied == "rms" for c in parsed.channels)
        assert any(c.display_representation.b_unavailable_reason == "rms_window_incomplete" for c in parsed.channels)   # the leading window is null, never zero
        peaks = post(client, ws, f"/sources/{sid}/peak-values", {"requests": [{"channel_name": "ALPHA1_VA", "mode": "max"}], "start_time": 0.0,
                                                                  "end_time": 1.0, "value_representation": "rms"}).json()
        assert doc.PeakValueBatchRmsOut.model_validate(peaks).results[0].display_representation.applied == "rms"
        anchor = post(client, ws, f"/sources/{sid}/annotation-anchor", {"channel_name": "ALPHA1_VA", "approximate_elapsed_seconds": 0.2,
                                                                         "value_representation": "rms"}).json()
        assert doc.AnnotationAnchorRmsOut.model_validate(anchor).display_representation.applied == "rms"

    def test_real_calculated_channel_rms_responses_validate_against_the_variants(self, client, ws):
        sid = upload(client, ws)
        cid = nf3e.create(client, ws, "neg", "reverse_polarity", [nf3e.src(sid, "VA")])["id"]
        base = f"/api/v1/workspaces/{ws}/calculated-channels"
        body = client.get(f"{base}/{cid}/waveform", params={"value_representation": "rms"}).json()
        assert doc.CalculatedWaveformRangeRmsOut.model_validate(body).display_representation.applied == "rms"
        cursor = client.post(f"{base}/cursor-values", json={"calculated_channel_ids": [cid], "cursor_a_time": 0.05, "value_representation": "rms"}).json()
        assert doc.CalculatedCursorValuesRmsOut.model_validate(cursor).channels[0].display_representation.applied == "rms"
        peaks = client.post(f"{base}/peak-values", json={"requests": [{"calculated_channel_id": cid, "mode": "max"}], "start_time": 0.0, "end_time": 1.0,
                                                          "value_representation": "rms"}).json()
        assert doc.CalculatedPeakBatchRmsOut.model_validate(peaks).results[0].display_representation.applied == "rms"
        anchor = client.post(f"{base}/{cid}/annotation-anchor", json={"approximate_elapsed_seconds": 0.2, "value_representation": "rms"}).json()
        assert doc.CalculatedAnnotationAnchorRmsOut.model_validate(anchor).display_representation.applied == "rms"

    def test_a_native_response_has_none_of_the_members_and_validates_against_the_native_model(self, client, ws):
        sid = upload(client, ws)
        native = wave(client, ws, sid).json()
        assert not RMS_MEMBERS & set(native)
        from app.schemas.waveform import WaveformRangeOut
        WaveformRangeOut.model_validate(native)
        doc.WaveformRangeRmsOut.model_validate(native)                                                          # a native body is also a valid variant
        cursor = post(client, ws, f"/sources/{sid}/cursor-values", {"analog_channel_names": ["ALPHA1_VA"], "digital_channel_names": [], "cursor_a_time": 0.05}).json()
        assert not any(RMS_MEMBERS & set(channel) for channel in cursor["channels"])
        assert "display_representation" not in wave(client, ws, sid, value_representation="native").json()

    def test_the_documented_refusals_are_what_the_endpoints_answer(self, client, ws, monkeypatch):
        sid = upload(client, ws)
        governor = client.app.state.rms_display.governor
        with ExitStack() as held:
            for _ in range(governor.limits.eligibility_max_inflight):
                held.enter_context(governor.eligibility_request())
            busy = wave(client, ws, sid, value_representation="rms")
        assert busy.status_code == 503 and busy.headers["Retry-After"].isdigit()
        assert doc.RmsDisplayErrorOut.model_validate(busy.json()).detail.code == "rms_busy"
        real = series_module.evaluate_rms
        monkeypatch.setattr(series_module, "evaluate_rms", lambda *a: (_ for _ in ()).throw(ValueError("boom")))
        failed = wave(client, ws, sid, value_representation="rms")
        monkeypatch.setattr(series_module, "evaluate_rms", real)
        assert failed.status_code == 500 and doc.RmsDisplayErrorOut.model_validate(failed.json()).detail.code == "rms_computation_failed"
        runtime = client.app.state.rms_display
        runtime.released = False
        runtime.series_service._released = False
        refused = wave(client, ws, sid, value_representation="rms")
        assert refused.status_code == 403 and doc.RmsDisplayErrorOut.model_validate(refused.json()).detail.code == "rms_display_not_released"
        invalid = wave(client, ws, sid, value_representation="instantaneous")
        assert invalid.status_code == 422 and "detail" in invalid.json()                                        # the standard validation error remains

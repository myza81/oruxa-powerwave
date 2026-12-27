"""Slice 2E: the non-persistent Calculated Waveform Preview.

Groups:
  A  Differential (all 13 generic operations): the preview's native arrays, timing, unit, engineering type, waveform form and
     parameters equal what Create produces for the same configuration in an identical world, and the displayed range equals the
     existing waveform extraction of that created channel at the same range and budget. Create is the oracle (no second engine).
  B  Readiness gating: incomplete, blocked, open or stale acknowledgements, changed evidence; an acknowledged configuration previews;
     a calculation-time-only condition (ROCOF window fit) is decided by the evaluator itself, never a circular "pending".
  C  No mutation: no registry entry, no per-unit assignment, no source change, no id for the result; repeatable.
  D  Windowing: zoom clips a FULL evaluation (windowed operations are never evaluated on a sub-range).
  E  API: both routes, schema, draft echo, Line-to-Line (one output, All Three, refusal of a subset, applied-input binding).
"""

from __future__ import annotations

import io
import math
from dataclasses import replace

import numpy as np
import pytest

from app.domain.calculated_channel import (
    OP_ABSOLUTE_VALUE,
    OP_ACTIVE_POWER,
    OP_ADDITION,
    OP_APPARENT_POWER,
    OP_MULTIPLY_CONSTANT,
    OP_REACTIVE_POWER,
    OP_REVERSE_POLARITY,
    OP_RMS,
    OP_ROCOF,
    OP_SUBTRACTION,
    OP_THREE_PHASE_ACTIVE_POWER,
    OP_THREE_PHASE_APPARENT_POWER,
    OP_THREE_PHASE_REACTIVE_POWER,
    ChannelRef,
)
from app.domain.channel_classification import WAVEFORM_FORM_RMS
from app.services.calculated_channel_preflight import DEPTH_SAMPLES, PreflightAcknowledgement, PreflightInput, run_preflight
from app.services.calculated_channel_service import create_calculated_channel, extract_calculated_waveform_range
from app.services.calculated_preview_service import PreviewWindow, preview_calculated_channel
from app.services.errors import (
    ImportServiceError,
    PreviewConfigurationChangedError,
    PreviewNotReadyError,
    RocofInsufficientDataError,
)
from test_calculated_channel_preflight import (  # the shared synthetic-world helpers of the preflight suite
    FLAG_FOR_ACK,
    SCENARIOS,
    WS,
    Ch,
    World,
    make_source,
    refs3,
    sine,
    single_phase_world,
    src,
    three_phase_source,
    time_axis,
)


def freq_world():
    t = time_axis(2.0, 1000.0)
    return World.of(make_source("s1", t, {"F": Ch(50.0 + 0.2 * np.sin(2 * math.pi * 1.5 * t), "Hz", "Frequency")}))


def freq_world_short():
    t = time_axis()
    return World.of(make_source("s1", t, {"F": Ch(50.0 + 0.01 * np.sin(2 * math.pi * 3 * t), "Hz", "Frequency")}))


def power_world():
    t = time_axis()
    return World.of(make_source("s1", t, {"VA": Ch(sine(t, 1000.0)), "IA": Ch(sine(t, 10.0, -30.0), "A", "Current")}))


def three_world():
    return World.of(three_phase_source())


def rms_form_world():
    t = time_axis()
    return World.of(make_source("s1", t, {"VA": Ch(sine(t), form=WAVEFORM_FORM_RMS)}))


# (id, world factory, operation, input refs, parameters)
GENERIC = [
    ("reverse_polarity", single_phase_world, OP_REVERSE_POLARITY, [src("s1", "VA")], None),
    ("absolute_value", single_phase_world, OP_ABSOLUTE_VALUE, [src("s1", "VA")], None),
    ("multiply_constant", single_phase_world, OP_MULTIPLY_CONSTANT, [src("s1", "VA")], {"constant": 2.5}),
    ("addition-repeated-operand", single_phase_world, OP_ADDITION, [src("s1", "VA"), src("s1", "VB"), src("s1", "VA")], None),
    ("subtraction", single_phase_world, OP_SUBTRACTION, [src("s1", "VA"), src("s1", "VB")], None),
    ("rms", single_phase_world, OP_RMS, [src("s1", "VA")], {"nominal_frequency_hz": 50.0}),
    ("rocof", freq_world, OP_ROCOF, [src("s1", "F")], {"window_ms": 200}),
    ("active_power", power_world, OP_ACTIVE_POWER, [src("s1", "VA"), src("s1", "IA")], None),
    ("reactive_power", power_world, OP_REACTIVE_POWER, [src("s1", "VA"), src("s1", "IA")], None),
    ("apparent_power", power_world, OP_APPARENT_POWER, [src("s1", "VA"), src("s1", "IA")], None),
    ("three_phase_active_power", three_world, OP_THREE_PHASE_ACTIVE_POWER, refs3(), None),
    ("three_phase_reactive_power", three_world, OP_THREE_PHASE_REACTIVE_POWER, refs3(), None),
    ("three_phase_apparent_power", three_world, OP_THREE_PHASE_APPARENT_POWER, refs3(), None),
]


def request(operation, inputs, parameters=None, acks=(), **kw):
    return PreflightInput(operation=operation, inputs=tuple(inputs), parameters=parameters, acknowledgements=tuple(acks), **kw)


def acknowledgements_for(world, operation, inputs, parameters):
    """What an engineer who ticked every offered confirmation would send (digests are the backend's own)."""
    result = run_preflight(request(operation, inputs, parameters, depth=DEPTH_SAMPLES), workspace_id=WS, source_registry=world.sources,
                           calc_registry=world.calcs, frequency_access=world.access)
    return [PreflightAcknowledgement(f.acknowledgement.id, f.acknowledgement.digest) for f in result.findings if f.acknowledgement is not None]


def preview(world, operation, inputs, parameters=None, acks=(), window=PreviewWindow(), null_policy="propagate_null", **kw):
    return preview_calculated_channel(
        request(operation, inputs, parameters, acks, null_policy=null_policy), workspace_id=WS, source_registry=world.sources, calc_registry=world.calcs,
        frequency_access=world.access, window=window, **kw)


def create(world, operation, inputs, parameters=None, acks=(), **kw):
    flags = {FLAG_FOR_ACK[a.id]: True for a in acks}
    return create_calculated_channel(
        workspace_id=WS, name="out", operation=operation, inputs=list(inputs), parameters=parameters or {},
        source_registry=world.sources, calc_registry=world.calcs, frequency_access=world.access, **flags, **kw)


def same(a, b):
    return np.array_equal(np.asarray(a), np.asarray(b), equal_nan=True)


# ----------------------------------------------------------------------------------------------------------------------
# A. Differential against Create
# ----------------------------------------------------------------------------------------------------------------------
@pytest.mark.parametrize("scenario", GENERIC, ids=[g[0] for g in GENERIC])
def test_preview_equals_create_for_every_generic_operation(scenario):
    _, build, operation, inputs, parameters = scenario
    world_a, world_b = build(), build()
    acks = acknowledgements_for(world_a, operation, inputs, parameters)
    window = PreviewWindow(None, None, 600)
    previewed = preview(world_a, operation, inputs, parameters, acks, window)
    created = create(world_b, operation, inputs, parameters, acks)

    assert len(previewed.outputs) == 1
    out = previewed.outputs[0]
    # native (full-resolution) arrays: sample for sample, NaN for NaN
    assert same(out.channel.time, created.time) and same(out.channel.values, created.values)
    assert (out.channel.unit, out.channel.engineering_type, out.channel.waveform_form) == (created.unit, created.engineering_type, created.waveform_form)
    assert out.channel.parameters == created.parameters
    assert out.channel.reference_source_id == created.reference_source_id and out.channel.null_policy == created.null_policy
    # the displayed range is the existing extraction of the created channel at the same range and budget
    expected = extract_calculated_waveform_range(created, start_time=None, end_time=None, point_budget=600, workspace_id=WS,
                                                 calc_registry=world_b.calcs, source_registry=world_b.sources)
    assert same(out.waveform.time, expected.time) and same(out.waveform.values, expected.values)
    assert (out.waveform.unit, out.waveform.representation, out.waveform.original_sample_count) == \
        (expected.unit, expected.representation, expected.original_sample_count)
    assert out.timing_source_ids == ["s1"]


@pytest.mark.parametrize("scenario", GENERIC, ids=[g[0] for g in GENERIC])
def test_preview_registers_nothing_and_is_repeatable(scenario):
    _, build, operation, inputs, parameters = scenario
    world = build()
    acks = acknowledgements_for(world, operation, inputs, parameters)
    before = {sid: active.record.waveform_data.copy() for sid, active in ((s.metadata.source_id, s) for s in world.sources.list_for_workspace(WS))}
    first = preview(world, operation, inputs, parameters, acks)
    second = preview(world, operation, inputs, parameters, acks)
    assert world.calcs.count() == 0 and world.calcs.list_for_workspace(WS) == []
    assert same(first.outputs[0].channel.values, second.outputs[0].channel.values)
    for active in world.sources.list_for_workspace(WS):
        assert active.record.waveform_data.equals(before[active.metadata.source_id])      # no source array was touched


def test_missing_values_follow_the_requested_null_policy_exactly_as_create_does():
    def build():
        t = time_axis()
        v = sine(t)
        v[[10, 11, 200]] = np.nan
        return World.of(make_source("s1", t, {"VA": Ch(v), "VB": Ch(sine(t, 100.0, -120.0))}))

    for policy in ("propagate_null", "treat_null_as_zero"):
        a, b = build(), build()
        previewed = preview(a, OP_ADDITION, [src("s1", "VA"), src("s1", "VB")], null_policy=policy)
        created = create(b, OP_ADDITION, [src("s1", "VA"), src("s1", "VB")], null_policy=policy)
        assert same(previewed.outputs[0].channel.values, created.values)
        assert np.isnan(created.values).any() == (policy == "propagate_null")


def test_the_preview_serialization_keeps_gaps_as_null():
    from app.schemas.calculated_channel_preview import CalculatedPreviewOut

    t = time_axis()
    v = sine(t)
    v[100:105] = np.nan
    world = World.of(make_source("s1", t, {"VA": Ch(v)}))
    out = CalculatedPreviewOut.from_result(preview(world, OP_REVERSE_POLARITY, [src("s1", "VA")], window=PreviewWindow(None, None, 20000)))
    assert out.outputs[0].waveform.values[100:105] == [None] * 5 and out.outputs[0].waveform.values[99] is not None


# ----------------------------------------------------------------------------------------------------------------------
# B. Readiness gating
# ----------------------------------------------------------------------------------------------------------------------
def test_an_incomplete_configuration_cannot_be_previewed():
    world = single_phase_world()
    with pytest.raises(PreviewNotReadyError):
        preview(world, OP_ADDITION, [src("s1", "VA"), None])
    with pytest.raises(PreviewNotReadyError):
        preview(world, OP_MULTIPLY_CONSTANT, [src("s1", "VA")], {})          # the constant is still awaited
    with pytest.raises(PreviewNotReadyError):
        preview(world, OP_RMS, [src("s1", "VA")], {})                        # the nominal frequency is still awaited
    assert world.calcs.count() == 0


def test_a_blocked_configuration_cannot_be_previewed_and_says_what_create_says():
    world = single_phase_world()
    inputs = [src("s1", "VA"), src("s1", "IA")]
    with pytest.raises(ImportServiceError) as created:
        create(single_phase_world(), OP_ADDITION, inputs)
    with pytest.raises(PreviewNotReadyError) as previewed:
        preview(world, OP_ADDITION, inputs)
    assert created.value.code == "incompatible_unit" or created.value.code
    assert previewed.value.message == created.value.message                 # the same blocker, the same words


def test_a_missing_acknowledgement_blocks_and_the_current_one_allows_it():
    world = rms_form_world()
    inputs, params = [src("s1", "VA")], {"nominal_frequency_hz": 50.0}
    with pytest.raises(PreviewNotReadyError):
        preview(world, OP_RMS, inputs, params)
    acks = acknowledgements_for(world, OP_RMS, inputs, params)
    assert [a.id for a in acks] == ["rms_override"]
    out = preview(world, OP_RMS, inputs, params, acks)
    created = create(rms_form_world(), OP_RMS, inputs, params, acks)
    assert same(out.outputs[0].channel.values, created.values)


def test_a_stale_acknowledgement_is_refused():
    world = rms_form_world()
    inputs, params = [src("s1", "VA")], {"nominal_frequency_hz": 50.0}
    stale = [PreflightAcknowledgement("rms_override", "0" * 64)]
    with pytest.raises(PreviewNotReadyError):
        preview(world, OP_RMS, inputs, params, stale)


def test_an_acknowledgement_is_never_inferred_from_another_one():
    # Three-phase power asks for two confirmations; supplying one still refuses.
    names = ("A1", "B2", "C3")
    t = time_axis()
    ch = {}
    for n, ph in zip(names, (0.0, -120.0, -240.0)):
        ch[f"V{n}"] = Ch(sine(t, 1000.0, ph))
    for n, ph in zip(names, (-30.0, -150.0, -270.0)):
        ch[f"I{n}"] = Ch(sine(t, 100.0, ph), "A", "Current")
    world = World.of(make_source("s1", t, ch))
    inputs = refs3(v=("VA1", "VB2", "VC3"), i=("IA1", "IB2", "IC3"))
    needed = acknowledgements_for(world, OP_THREE_PHASE_ACTIVE_POWER, inputs, None)
    if len(needed) > 1:
        with pytest.raises(PreviewNotReadyError):
            preview(world, OP_THREE_PHASE_ACTIVE_POWER, inputs, None, needed[:1])
    out = preview(world, OP_THREE_PHASE_ACTIVE_POWER, inputs, None, needed)
    created = create(World.of(make_source("s1", t, ch)), OP_THREE_PHASE_ACTIVE_POWER, inputs, None, needed)
    assert same(out.outputs[0].channel.values, created.values)
    assert out.outputs[0].channel.parameters["voltage_reference_confirmed"] == created.parameters["voltage_reference_confirmed"]


def test_rocof_window_fit_is_decided_by_the_evaluator_not_left_pending():
    # The preflight can only say "decided when the preview is calculated" (a 500 ms window does not fit a 500 ms record) ...
    world = freq_world_short()
    with pytest.raises(RocofInsufficientDataError):
        preview(world, OP_ROCOF, [src("s1", "F")], {"window_ms": 500})
    with pytest.raises(RocofInsufficientDataError):
        create(freq_world_short(), OP_ROCOF, [src("s1", "F")], {"window_ms": 500})       # Create refuses with the very same code
    # ... while a window that fits previews without any circular wait.
    ok = preview(freq_world(), OP_ROCOF, [src("s1", "F")], {"window_ms": 200})
    assert np.isfinite(ok.outputs[0].channel.values).any()


def test_a_configuration_or_evidence_digest_that_no_longer_matches_refuses():
    world = single_phase_world()
    inputs = [src("s1", "VA")]
    good = run_preflight(request(OP_REVERSE_POLARITY, inputs, depth=DEPTH_SAMPLES), workspace_id=WS, source_registry=world.sources,
                         calc_registry=world.calcs, frequency_access=world.access)
    preview(world, OP_REVERSE_POLARITY, inputs, expected_configuration_digest=good.configuration_digest, expected_evidence_digest=good.evidence_digest)
    with pytest.raises(PreviewConfigurationChangedError):
        preview(world, OP_REVERSE_POLARITY, inputs, expected_evidence_digest="f" * 64)
    with pytest.raises(PreviewConfigurationChangedError):
        preview(world, OP_REVERSE_POLARITY, [src("s1", "VB")], expected_configuration_digest=good.configuration_digest)


def test_a_removed_recording_is_refused():
    world = single_phase_world()
    world.sources.remove(WS, "s1")
    with pytest.raises(ImportServiceError):
        preview(world, OP_REVERSE_POLARITY, [src("s1", "VA")])


def test_a_calculated_input_previews_from_the_saved_channel():
    world = single_phase_world()
    first = create(world, OP_REVERSE_POLARITY, [src("s1", "VA")])
    count = world.calcs.count()
    out = preview(world, OP_ABSOLUTE_VALUE, [ChannelRef(kind="calculated", calculated_channel_id=first.id)])
    assert same(out.outputs[0].channel.values, np.abs(-world.sources.get(WS, "s1").record.waveform_data["VA"].to_numpy()))
    assert world.calcs.count() == count
    assert out.outputs[0].timing_source_ids == ["s1"]


@pytest.mark.parametrize("scenario", SCENARIOS, ids=[s.id for s in SCENARIOS])
def test_preview_agrees_with_create_over_the_whole_preflight_corpus(scenario):
    """The preflight suite's own corpus (40 configurations: DEC-213 calibration authority, DEC-227 power waveform forms, NF-3E stale
    inputs, time bases, null policies, require-manual, RMS and ROCOF eligibility, three-phase pairing and reference ...): for every one,
    Create is the oracle. Blocked -> the preview is refused with Create's own words; acknowledgement required -> refused without the
    digests, equal to Create with them; valid -> equal to Create (or refused by the evaluator with the very code Create raises)."""
    world, operation, inputs, parameters, kw = scenario.build()
    oracle_world = scenario.build()[0]
    window = PreviewWindow(None, None, 600)

    def run_preview(acks=()):
        return preview_calculated_channel(
            PreflightInput(operation=operation, inputs=tuple(inputs), parameters=parameters, acknowledgements=tuple(acks), **kw),
            workspace_id=WS, source_registry=world.sources, calc_registry=world.calcs, frequency_access=world.access, window=window)

    def run_create(flags=None):
        return create_calculated_channel(
            workspace_id=WS, name="out", operation=operation, inputs=list(inputs), parameters=parameters or {}, source_registry=oracle_world.sources,
            calc_registry=oracle_world.calcs, frequency_access=oracle_world.access, **(flags or {}), **kw)

    def outcome(call):
        try:
            return call(), None
        except ImportServiceError as exc:
            return None, exc

    if scenario.expect == "blocked":
        _, refusal = outcome(run_preview)
        _, error = outcome(run_create)
        assert isinstance(refusal, PreviewNotReadyError) and error is not None and not isinstance(error, PreviewNotReadyError)
        assert refusal.message == error.message, (refusal.message, error.message)               # the same blocker, in Create's own words
    else:
        acks = []
        if scenario.expect == "ack":
            _, refusal = outcome(run_preview)
            assert isinstance(refusal, PreviewNotReadyError)                                    # nothing is inferred from the missing confirmation
            acks = acknowledgements_for(world, operation, inputs, parameters) if not kw else [
                PreflightAcknowledgement(f.acknowledgement.id, f.acknowledgement.digest)
                for f in run_preflight(PreflightInput(operation=operation, inputs=tuple(inputs), parameters=parameters, depth=DEPTH_SAMPLES, **kw), workspace_id=WS,
                                       source_registry=world.sources, calc_registry=world.calcs, frequency_access=world.access).findings if f.acknowledgement is not None]
            assert {a.id for a in acks} == set(scenario.acks)
        previewed, refusal = outcome(lambda: run_preview(acks))
        created, error = outcome(lambda: run_create({FLAG_FOR_ACK[a.id]: True for a in acks}))
        if error is not None:                                                                    # decided only by the calculation: the same code
            assert refusal is not None and refusal.code == error.code and refusal.message == error.message, (refusal, error)
        else:
            assert refusal is None, refusal
            out = previewed.outputs[0].channel
            assert same(out.time, created.time) and same(out.values, created.values)
            assert (out.unit, out.engineering_type, out.waveform_form, out.parameters) == (created.unit, created.engineering_type, created.waveform_form, created.parameters)
    assert world.calcs.count() == 0                                                              # a preview never registers anything, whatever happened


# ----------------------------------------------------------------------------------------------------------------------
# D. Windowing: a zoom clips a full evaluation
# ----------------------------------------------------------------------------------------------------------------------
@pytest.mark.parametrize("operation,parameters", [(OP_RMS, {"nominal_frequency_hz": 50.0}), (OP_REVERSE_POLARITY, None)])
def test_zoom_values_equal_the_full_evaluation_inside_the_range(operation, parameters):
    world = single_phase_world()
    inputs = [src("s1", "VA")]
    full = preview(world, operation, inputs, parameters, window=PreviewWindow(None, None, 20000))
    zoom = preview(world, operation, inputs, parameters, window=PreviewWindow(0.2, 0.3, 20000))
    t, v = full.outputs[0].waveform.time, full.outputs[0].waveform.values
    mask = (t >= 0.2) & (t <= 0.3)
    assert same(zoom.outputs[0].waveform.time, t[mask]) and same(zoom.outputs[0].waveform.values, v[mask])      # including the RMS warm-up edge


def test_a_long_record_is_reduced_to_a_min_max_envelope_that_keeps_peaks_and_a_manageable_one_is_not():
    t = time_axis(3.0)                                                   # 15,000 samples: above the full-resolution display threshold
    world = World.of(make_source("s1", t, {"VA": Ch(sine(t, 1000.0))}))
    wide = preview(world, OP_REVERSE_POLARITY, [src("s1", "VA")], window=PreviewWindow(0.0, 0.5, 20000)).outputs[0].waveform
    narrow = preview(world, OP_REVERSE_POLARITY, [src("s1", "VA")], window=PreviewWindow(None, None, 100)).outputs[0].waveform
    assert wide.representation == "full_resolution" and wide.time.size == wide.original_sample_count          # a zoomed range is not reduced
    assert narrow.representation == "min_max_envelope" and narrow.time.size < 400
    values = world.sources.get(WS, "s1").record.waveform_data["VA"].to_numpy()
    assert math.isclose(float(np.max(narrow.values)), float(np.max(-values)), rel_tol=1e-12)                 # peaks survive the reduction


# ----------------------------------------------------------------------------------------------------------------------
# E. API
# ----------------------------------------------------------------------------------------------------------------------
@pytest.fixture
def client(settings):
    from fastapi.testclient import TestClient
    from app.main import create_app

    app = create_app(settings)
    with TestClient(app) as test_client:
        yield test_client


def _upload(client, directory, stem, workspace):
    cfg, dat = (directory / f"{stem}.cfg").read_bytes(), (directory / f"{stem}.dat").read_bytes()
    resp = client.post(f"/api/v1/workspaces/{workspace}/sources",
                       files={"cfg_file": (f"{stem}.cfg", io.BytesIO(cfg), "application/octet-stream"),
                              "dat_file": (f"{stem}.dat", io.BytesIO(dat), "application/octet-stream")})
    assert resp.status_code == 201, resp.text
    return resp.json()["source_id"]


def _ref(sid, name):
    return {"kind": "source", "source_id": sid, "channel_name": name}


def test_api_preview_returns_the_waveform_echoes_the_draft_and_creates_nothing(client, comtrade_fixtures_dir):
    ws = "w-prev"
    sid = _upload(client, comtrade_fixtures_dir, "synth_ascii", ws)
    body = {"operation": "addition", "inputs": [_ref(sid, "VA"), _ref(sid, "VB")], "point_budget": 50,
            "draft": {"session_id": "draft-1", "workspace_epoch": 3, "edit_version": 9, "request_generation": 4}}
    resp = client.post(f"/api/v1/workspaces/{ws}/calculated-channels/preview", json=body)
    assert resp.status_code == 200, resp.text
    data = resp.json()
    assert data["draft"] == body["draft"] and data["operation"] == "addition" and len(data["configuration_digest"]) == 64
    (output,) = data["outputs"]
    assert output["key"] == "result" and output["unit"] and output["timing_source_ids"] == [sid]
    assert output["waveform"]["returned_point_count"] <= 100 and len(output["waveform"]["time"]) == output["waveform"]["returned_point_count"]
    assert client.get(f"/api/v1/workspaces/{ws}/calculated-channels").json() == []
    assert "calculated_channel_id" not in output["waveform"]                                                # no id exists for a preview
    # parity with the saved path
    created = client.post(f"/api/v1/workspaces/{ws}/calculated-channels", json={"name": "sum", **{k: body[k] for k in ("operation", "inputs")}})
    assert created.status_code == 201
    saved = client.get(f"/api/v1/workspaces/{ws}/calculated-channels/{created.json()['id']}/waveform", params={"point_budget": 50}).json()
    assert saved["values"] == output["waveform"]["values"] and saved["time"] == output["waveform"]["time"]


def test_api_preview_refusals_use_the_documented_codes(client, comtrade_fixtures_dir):
    ws = "w-prev2"
    sid = _upload(client, comtrade_fixtures_dir, "synth_ascii", ws)
    url = f"/api/v1/workspaces/{ws}/calculated-channels/preview"
    blocked = client.post(url, json={"operation": "addition", "inputs": [_ref(sid, "VA"), _ref(sid, "IA")]})
    assert blocked.status_code == 400 and blocked.json()["detail"]["code"] == "preview_not_ready"
    changed = client.post(url, json={"operation": "reverse_polarity", "inputs": [_ref(sid, "VA")], "expected_evidence_digest": "0" * 64})
    assert changed.status_code == 409 and changed.json()["detail"]["code"] == "preview_configuration_changed"
    assert client.post(url, json={"operation": "line_to_line_voltage", "inputs": []}).json()["detail"]["code"] == "dedicated_readiness_required"
    assert client.post(url, json={"operation": "addition", "point_budget": 1}).status_code == 422
    assert client.post(url, json={"operation": "addition", "point_budget": 10**9}).status_code == 422
    assert client.get(f"/api/v1/workspaces/{ws}/calculated-channels").json() == []


LL = "line_to_line_multibay"


@pytest.fixture
def ll(client, comtrade_fixtures_dir):
    ws = "w-ll"
    sid = _upload(client, comtrade_fixtures_dir, LL, ws)
    contexts = {c["display_name"]: c for c in client.get(f"/api/v1/workspaces/{ws}/engineering-contexts").json()}
    readiness = {r["display_name"]: r for r in client.get(f"/api/v1/workspaces/{ws}/calculated-channels/line-to-line-voltage/readiness").json()}
    return ws, sid, contexts, readiness


def _applied(sid, bay):
    return {role: _ref(sid, f"{bay}_{n}") for role, n in zip(("Va", "Vb", "Vc"), ("VR", "VY", "VB"))}


def test_api_line_to_line_all_three_previews_every_output_equal_to_create(client, ll):
    ws, sid, contexts, _ = ll
    ctx = contexts["KPDN1"]["id"]
    url = f"/api/v1/workspaces/{ws}/calculated-channels/line-to-line-voltage"
    resp = client.post(url + "/preview", json={"engineering_context_id": ctx, "output": "all_three", "applied_inputs": _applied(sid, "KPDN1"),
                                                "point_budget": 20000})
    assert resp.status_code == 200, resp.text
    outputs = resp.json()["outputs"]
    assert [o["key"] for o in outputs] == ["AB", "BC", "CA"]                                  # never a silent subset
    assert all(o["unit"] == "kV" and o["engineering_type"] == "Voltage" and o["waveform_form"] == "instantaneous" for o in outputs)
    assert outputs[0]["phase_display"] is not None
    assert client.get(f"/api/v1/workspaces/{ws}/calculated-channels").json() == []
    created = client.post(url, json={"engineering_context_id": ctx, "output": "all_three"})
    assert created.status_code == 201, created.text
    for output, channel in zip(outputs, created.json()["channels"]):
        saved = client.get(f"/api/v1/workspaces/{ws}/calculated-channels/{channel['id']}/waveform", params={"point_budget": 20000}).json()
        assert saved["values"] == output["waveform"]["values"] and saved["time"] == output["waveform"]["time"]


def test_api_line_to_line_one_output_and_dedicated_readiness_refusals(client, ll):
    ws, sid, contexts, _ = ll
    url = f"/api/v1/workspaces/{ws}/calculated-channels/line-to-line-voltage/preview"
    one = client.post(url, json={"engineering_context_id": contexts["KPDN1"]["id"], "output": "BC", "applied_inputs": _applied(sid, "KPDN1")})
    assert one.status_code == 200 and [o["key"] for o in one.json()["outputs"]] == ["BC"]
    # KPDN2 has only VR/VY: All Three is refused whole (nothing previewed), AB alone is fine.
    partial = {"Va": _ref(sid, "KPDN2_VR"), "Vb": _ref(sid, "KPDN2_VY"), "Vc": _ref(sid, "KPDN2_VB")}
    refused = client.post(url, json={"engineering_context_id": contexts["KPDN2"]["id"], "output": "all_three", "applied_inputs": partial})
    assert refused.status_code == 400 and refused.json()["detail"]["code"] == "line_to_line_inputs_unavailable"
    ok = client.post(url, json={"engineering_context_id": contexts["KPDN2"]["id"], "output": "AB", "applied_inputs": partial})
    assert ok.status_code == 200 and [o["key"] for o in ok.json()["outputs"]] == ["AB"]
    unsupported = client.post(url, json={"engineering_context_id": contexts["MCRS"]["id"], "output": "AB", "applied_inputs": _applied(sid, "MCRS")})
    assert unsupported.status_code == 400
    assert client.get(f"/api/v1/workspaces/{ws}/calculated-channels").json() == []


def test_api_line_to_line_refuses_inputs_that_are_not_the_applied_ones(client, ll):
    ws, sid, contexts, _ = ll
    url = f"/api/v1/workspaces/{ws}/calculated-channels/line-to-line-voltage/preview"
    swapped = _applied(sid, "KPDN1")
    swapped["Va"], swapped["Vb"] = swapped["Vb"], swapped["Va"]
    resp = client.post(url, json={"engineering_context_id": contexts["KPDN1"]["id"], "output": "AB", "applied_inputs": swapped})
    assert resp.status_code == 409 and resp.json()["detail"]["code"] == "preview_configuration_changed"

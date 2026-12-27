"""Slice 2F: Create and Save a reviewed calculated channel.

Groups:
  A  Differential (all 13 generic operations): the channel the reviewed-create gate saves equals the Slice 2E preview of the same
     configuration sample for sample (and equals the legacy Create), so Preview, the gate and Create are one calculation.
  B  Gating: stale digests, missing/open acknowledgements, blocked or incomplete configurations create nothing; every acknowledged
     confirmation reaches Create as the flag it always was (and three-phase confirmations stay persisted in `parameters`); Create's own
     naming and evaluation refusals propagate unchanged and register nothing; ROCOF window-fit is decided by the evaluator.
  C  Wire contract: no acknowledgement booleans are accepted, both digests are required, the legacy route is unchanged.
  D  API end to end, concurrency (one name, many requests) and Line-to-Line (atomic All Three, applied-input binding, names).
"""

from __future__ import annotations

import threading
import time

import numpy as np
import pytest

from app.domain.calculated_channel import OP_ACTIVE_POWER, OP_ADDITION, OP_MULTIPLY_CONSTANT, OP_RMS, OP_ROCOF, OP_THREE_PHASE_ACTIVE_POWER
from app.domain.channel_classification import WAVEFORM_FORM_RMS
from app.services.calculated_channel_preflight import DEPTH_SAMPLES, PreflightAcknowledgement, run_preflight
from app.services.calculated_channel_service import create_calculated_channel
from app.services.calculated_creation_service import create_reviewed_calculated_channel
from app.services.errors import (
    CreationConfigurationChangedError,
    CreationNotReadyError,
    DuplicateCalculatedChannelNameError,
    ImportServiceError,
    InvalidCalculatedChannelNameError,
    RocofInsufficientDataError,
)
from app.services.per_unit_registry import PerUnitRegistry
from test_calculated_channel_preflight import FLAG_FOR_ACK, WS, make_source, refs3, sine, single_phase_world, src, time_axis, three_phase_source, Ch, World
from test_calculated_preview import (  # noqa: F401  (fixtures and shared helpers of the preview suite)
    GENERIC,
    LL,
    _applied,
    _ref,
    _upload,
    acknowledgements_for,
    client,
    create,
    freq_world_short,
    ll,
    preview,
    request,
    rms_form_world,
    same,
)


def review(world, operation, inputs, parameters=None, **kw):
    """What the editor holds after a successful validation: the backend's own digests and every offered acknowledgement given."""
    result = run_preflight(request(operation, inputs, parameters, depth=DEPTH_SAMPLES, **kw), workspace_id=WS, source_registry=world.sources,
                           calc_registry=world.calcs, frequency_access=world.access)
    acks = [PreflightAcknowledgement(f.acknowledgement.id, f.acknowledgement.digest) for f in result.findings if f.acknowledgement is not None]
    return result.configuration_digest, result.evidence_digest, acks


def reviewed_create(world, operation, inputs, parameters=None, *, name="out", digests=None, acks=None, per_unit=None, **kw):
    cfg, evidence, given = review(world, operation, inputs, parameters, **kw)
    if digests is not None:
        cfg, evidence = digests
    return create_reviewed_calculated_channel(
        request(operation, inputs, parameters, given if acks is None else acks, **kw), name=name, workspace_id=WS, source_registry=world.sources,
        calc_registry=world.calcs, per_unit_registry=per_unit, frequency_access=world.access, expected_configuration_digest=cfg,
        expected_evidence_digest=evidence)


# ----------------------------------------------------------------------------------------------------------------------
# A. Differential
# ----------------------------------------------------------------------------------------------------------------------
@pytest.mark.parametrize("scenario", GENERIC, ids=[g[0] for g in GENERIC])
def test_reviewed_create_equals_preview_and_legacy_create_for_every_generic_operation(scenario):
    _, build, operation, inputs, parameters = scenario
    world_a, world_b, world_c = build(), build(), build()
    acks = acknowledgements_for(world_a, operation, inputs, parameters)
    previewed = preview(world_a, operation, inputs, parameters, acks).outputs[0].channel
    created = reviewed_create(world_b, operation, inputs, parameters, name="saved")
    legacy = create(world_c, operation, inputs, parameters, acks)

    assert world_b.calcs.count() == 1 and world_b.calcs.get(WS, created.id) is created and created.name == "saved"
    for other in (previewed, legacy):
        assert same(created.time, other.time) and same(created.values, other.values)
        assert (created.unit, created.engineering_type, created.waveform_form) == (other.unit, other.engineering_type, other.waveform_form)
        assert created.parameters == other.parameters
        assert created.reference_source_id == other.reference_source_id and created.null_policy == other.null_policy
        assert [(r.kind, r.source_id, r.channel_name) for r in created.inputs] == [(r.kind, r.source_id, r.channel_name) for r in other.inputs]


def test_ordered_repeated_operands_are_preserved_exactly():
    world = single_phase_world()
    inputs = [src("s1", "VA"), src("s1", "VB"), src("s1", "VA")]
    created = reviewed_create(world, OP_ADDITION, inputs)
    assert [r.channel_name for r in created.inputs] == ["VA", "VB", "VA"]


def test_the_per_unit_assignment_is_seeded_exactly_as_create_does():
    world, per_unit = single_phase_world(), PerUnitRegistry()
    created = reviewed_create(world, OP_ADDITION, [src("s1", "VA"), src("s1", "VB")], per_unit=per_unit)
    legacy_world, legacy_per_unit = single_phase_world(), PerUnitRegistry()
    legacy = create_calculated_channel(
        workspace_id=WS, name="legacy", operation=OP_ADDITION, inputs=[src("s1", "VA"), src("s1", "VB")], parameters={},
        source_registry=legacy_world.sources, calc_registry=legacy_world.calcs, per_unit_registry=legacy_per_unit, frequency_access=legacy_world.access)
    assert per_unit.profile_for_calculated_channel(WS, created.id) == legacy_per_unit.profile_for_calculated_channel(WS, legacy.id)


# ----------------------------------------------------------------------------------------------------------------------
# B. Gating
# ----------------------------------------------------------------------------------------------------------------------
def test_stale_digests_create_nothing():
    world = single_phase_world()
    inputs = [src("s1", "VA"), src("s1", "VB")]
    for digests in (("0" * 64, review(world, OP_ADDITION, inputs)[1]), (review(world, OP_ADDITION, inputs)[0], "0" * 64)):
        with pytest.raises(CreationConfigurationChangedError):
            reviewed_create(world, OP_ADDITION, inputs, digests=digests)
    assert world.calcs.count() == 0


def test_a_changed_configuration_since_the_review_is_refused():
    world = single_phase_world()
    cfg, evidence, acks = review(world, OP_MULTIPLY_CONSTANT, [src("s1", "VA")], {"constant": 2.0})
    with pytest.raises(CreationConfigurationChangedError):       # the constant was edited after the review
        reviewed_create(world, OP_MULTIPLY_CONSTANT, [src("s1", "VA")], {"constant": 3.0}, digests=(cfg, evidence))
    with pytest.raises(CreationConfigurationChangedError):       # an input was replaced after the review
        reviewed_create(world, OP_MULTIPLY_CONSTANT, [src("s1", "VB")], {"constant": 2.0}, digests=(cfg, evidence))
    assert world.calcs.count() == 0


def test_incomplete_and_blocked_configurations_create_nothing_and_say_what_create_says():
    world = single_phase_world()
    with pytest.raises(CreationNotReadyError):
        reviewed_create(world, OP_ADDITION, [src("s1", "VA"), None])
    with pytest.raises(CreationNotReadyError):
        reviewed_create(world, OP_MULTIPLY_CONSTANT, [src("s1", "VA")], {})
    blocked = [src("s1", "VA"), src("s1", "IA")]
    with pytest.raises(ImportServiceError) as legacy:
        create(single_phase_world(), OP_ADDITION, blocked)
    with pytest.raises(CreationNotReadyError) as gated:
        reviewed_create(world, OP_ADDITION, blocked)
    assert gated.value.message == legacy.value.message
    assert world.calcs.count() == 0


def test_a_missing_acknowledgement_creates_nothing_and_the_current_one_flows_into_create_as_its_flag():
    world = rms_form_world()
    inputs, params = [src("s1", "VA")], {"nominal_frequency_hz": 50.0}
    with pytest.raises(CreationNotReadyError) as refused:
        reviewed_create(world, OP_RMS, inputs, params, acks=[])
    assert "before creating" in refused.value.message
    assert world.calcs.count() == 0
    created = reviewed_create(world, OP_RMS, inputs, params)
    assert world.calcs.count() == 1 and created.waveform_form == "rms"
    assert "override" not in created.parameters          # the raw flag is never stored; since 2G the confirmation is recorded as a structured, context-bearing acknowledgement
    assert [a["id"] for a in created.parameters["acknowledgements"]] == ["rms_override"]


def test_a_stale_acknowledgement_digest_creates_nothing():
    world = rms_form_world()
    inputs, params = [src("s1", "VA")], {"nominal_frequency_hz": 50.0}
    with pytest.raises(CreationNotReadyError):
        reviewed_create(world, OP_RMS, inputs, params, acks=[PreflightAcknowledgement("rms_override", "f" * 64)])
    assert world.calcs.count() == 0


def _generic_three_phase():
    """Generic channel names: the preflight REQUIRES both confirmations (the p3-generic-names scenario of the preflight corpus)."""
    v, i = ("CH1", "CH3", "CH5"), ("CH2", "CH4", "CH6")
    return World.of(three_phase_source(v=v, i=i)), refs3(v=v, i=i)


def test_three_phase_confirmations_that_are_required_are_withheld_without_them_and_persisted_when_given():
    world, refs = _generic_three_phase()
    cfg, evidence, offered = review(world, OP_THREE_PHASE_ACTIVE_POWER, refs)
    assert sorted(a.id for a in offered) == ["phase_pairing", "voltage_reference"]            # they really are asked for here
    with pytest.raises(CreationNotReadyError):                                              # not given: nothing is created
        reviewed_create(world, OP_THREE_PHASE_ACTIVE_POWER, refs, acks=[])
    assert world.calcs.count() == 0
    created = reviewed_create(world, OP_THREE_PHASE_ACTIVE_POWER, refs)                      # given: created, and persisted as the legacy path persists them
    legacy_world, legacy_refs = _generic_three_phase()
    legacy = create(legacy_world, OP_THREE_PHASE_ACTIVE_POWER, legacy_refs, acks=offered)          # the legacy path with the same two confirmations given as flags
    assert created.parameters["phase_pairing_confirmed"] is True and created.parameters["voltage_reference_confirmed"] is True
    for key in ("voltage_reference_confirmed", "phase_pairing_confirmed", "voltage_reference", "voltage_reference_evidence_names"):
        assert created.parameters[key] == legacy.parameters[key], key
    assert same(created.values, legacy.values)


def test_only_the_confirmation_that_was_asked_for_is_given_to_create():
    """Cross-convention names ask for the phase pairing only: the voltage-reference flag must stay False (a flag is never set without its acknowledged finding)."""
    v, i = ("VR", "VY", "VB"), ("IA", "IB", "IC")
    world = World.of(three_phase_source(v=v, i=i))
    refs = refs3(v=v, i=i)
    _, _, offered = review(world, OP_THREE_PHASE_ACTIVE_POWER, refs)
    assert [a.id for a in offered] == ["phase_pairing"]
    created = reviewed_create(world, OP_THREE_PHASE_ACTIVE_POWER, refs)
    assert created.parameters["phase_pairing_confirmed"] is True and created.parameters["voltage_reference_confirmed"] is False


def test_a_known_rms_input_is_refused_for_power_by_the_shared_validator_and_creates_nothing():
    """DEC-227: the shared validator blocks a known RMS/magnitude input for P/Q/S; the gate reports Create's own words and creates nothing."""
    def build():
        t = time_axis()
        return World.of(make_source("s1", t, {"VA": Ch(sine(t, 1000.0), form=WAVEFORM_FORM_RMS), "IA": Ch(sine(t, 10.0, -30.0), "A", "Current")}))

    inputs = [src("s1", "VA"), src("s1", "IA")]
    with pytest.raises(ImportServiceError) as legacy:
        create(build(), OP_ACTIVE_POWER, inputs)
    world = build()
    with pytest.raises(CreationNotReadyError) as gated:
        reviewed_create(world, OP_ACTIVE_POWER, inputs)
    assert gated.value.message == legacy.value.message and world.calcs.count() == 0


@pytest.mark.parametrize("name, error", [("", InvalidCalculatedChannelNameError), ("   ", InvalidCalculatedChannelNameError),
                                         ("x" * 500, InvalidCalculatedChannelNameError)])
def test_create_owns_every_naming_refusal_and_nothing_is_registered(name, error):
    world = single_phase_world()
    with pytest.raises(error):
        reviewed_create(world, OP_ADDITION, [src("s1", "VA"), src("s1", "VB")], name=name)
    assert world.calcs.count() == 0


def test_a_duplicate_name_is_refused_and_never_overwrites():
    world = single_phase_world()
    first = reviewed_create(world, OP_ADDITION, [src("s1", "VA"), src("s1", "VB")], name="same")
    with pytest.raises(DuplicateCalculatedChannelNameError):
        reviewed_create(world, OP_ADDITION, [src("s1", "VB"), src("s1", "VA")], name="same")
    assert world.calcs.count() == 1 and world.calcs.get(WS, first.id) is first


def test_a_rocof_window_that_cannot_fit_is_decided_by_the_evaluator_and_creates_nothing():
    world = freq_world_short()
    with pytest.raises(RocofInsufficientDataError):
        reviewed_create(world, OP_ROCOF, [src("s1", "F")], {"window_ms": 2000})
    assert world.calcs.count() == 0


def _race(world, inputs, cfg, evidence, threads=6):
    """Overlapping creations of one name, with the registry write slowed so the unlocked check-then-add window is wide."""
    original = world.calcs.add

    def slow_add(channel):
        time.sleep(0.15)
        original(channel)

    world.calcs.add = slow_add
    outcomes: list[str] = []
    barrier = threading.Barrier(threads)

    def attempt():
        barrier.wait()
        try:
            reviewed_create(world, OP_ADDITION, inputs, name="one-name", digests=(cfg, evidence))
            outcomes.append("created")
        except DuplicateCalculatedChannelNameError:
            outcomes.append("duplicate")

    workers = [threading.Thread(target=attempt) for _ in range(threads)]
    [w.start() for w in workers]
    [w.join() for w in workers]
    return outcomes


def test_the_gate_serialises_overlapping_requests_for_one_name(monkeypatch):
    """2G: the REGISTRY is now the authority on the name (an atomic, name-unique add), so even with the gate's own lock bypassed the same race
    creates exactly one channel; the lock remains a second layer (it also serialises the preflight) and must not change that."""
    import contextlib

    from app.services import calculated_creation_service as gate

    inputs = [src("s1", "VA"), src("s1", "VB")]
    unlocked_world = single_phase_world()
    cfg, evidence, _ = review(unlocked_world, OP_ADDITION, inputs)
    with monkeypatch.context() as bypass:
        bypass.setattr(gate, "_workspace_lock", lambda workspace_id: contextlib.nullcontext())
        unlocked = _race(unlocked_world, inputs, cfg, evidence)
    assert unlocked.count("created") == 1 and unlocked_world.calcs.count() == 1               # the registry alone keeps the name unique

    locked_world = single_phase_world()
    cfg, evidence, _ = review(locked_world, OP_ADDITION, inputs)
    outcomes = _race(locked_world, inputs, cfg, evidence)
    assert sorted(outcomes) == ["created"] + ["duplicate"] * 5 and locked_world.calcs.count() == 1


# ----------------------------------------------------------------------------------------------------------------------
# C/D. API
# ----------------------------------------------------------------------------------------------------------------------
def _review_api(client, ws, body):
    resp = client.post(f"/api/v1/workspaces/{ws}/calculated-channels/preflight", json={**body, "depth": "samples"})
    assert resp.status_code == 200, resp.text
    data = resp.json()
    acks = [{"id": f["acknowledgement"]["id"], "digest": f["acknowledgement"]["digest"]} for f in data["findings"] if f["acknowledgement"]]
    return {**body, "acknowledgements": acks, "expected_configuration_digest": data["configuration_digest"],
            "expected_evidence_digest": data["evidence_digest"]}


def test_api_creates_the_reviewed_configuration_equal_to_its_preview(client, comtrade_fixtures_dir):
    ws = "w-create"
    sid = _upload(client, comtrade_fixtures_dir, "synth_ascii", ws)
    base = {"operation": "addition", "inputs": [_ref(sid, "VA"), _ref(sid, "VB"), _ref(sid, "VA")]}
    reviewed = _review_api(client, ws, base)
    previewed = client.post(f"/api/v1/workspaces/{ws}/calculated-channels/preview", json={**reviewed, "point_budget": 20000}).json()
    resp = client.post(f"/api/v1/workspaces/{ws}/calculated-channels/create-reviewed", json={**reviewed, "name": "A + B + A"})
    assert resp.status_code == 201, resp.text
    data = resp.json()
    (channel,) = data["channels"]
    assert data["operation"] == "addition" and data["creation_batch_id"] is None and channel["name"] == "A + B + A"
    assert [i["channel_name"] for i in channel["inputs"]] == ["VA", "VB", "VA"]
    saved = client.get(f"/api/v1/workspaces/{ws}/calculated-channels/{channel['id']}/waveform", params={"point_budget": 20000}).json()
    assert saved["values"] == previewed["outputs"][0]["waveform"]["values"] and saved["time"] == previewed["outputs"][0]["waveform"]["time"]
    assert [c["id"] for c in client.get(f"/api/v1/workspaces/{ws}/calculated-channels").json()] == [channel["id"]]


def test_api_refusals_use_the_documented_codes_and_create_nothing(client, comtrade_fixtures_dir):
    ws = "w-create2"
    sid = _upload(client, comtrade_fixtures_dir, "synth_ascii", ws)
    url = f"/api/v1/workspaces/{ws}/calculated-channels/create-reviewed"
    reviewed = _review_api(client, ws, {"operation": "reverse_polarity", "inputs": [_ref(sid, "VA")]})
    stale = client.post(url, json={**reviewed, "name": "n", "expected_evidence_digest": "0" * 64})
    assert stale.status_code == 409 and stale.json()["detail"]["code"] == "creation_configuration_changed"
    blocked = {"operation": "addition", "inputs": [_ref(sid, "VA"), _ref(sid, "IA")], "expected_configuration_digest": "a", "expected_evidence_digest": "b"}
    refused = client.post(url, json={**blocked, "name": "n"})
    assert refused.status_code in (400, 409) and refused.json()["detail"]["code"] in ("creation_not_ready", "creation_configuration_changed")
    blocked_reviewed = _review_api(client, ws, {"operation": "addition", "inputs": [_ref(sid, "VA"), _ref(sid, "IA")]})
    assert client.post(url, json={**blocked_reviewed, "name": "n"}).json()["detail"]["code"] == "creation_not_ready"
    assert client.post(url, json={**reviewed, "name": ""}).json()["detail"]["code"] == "invalid_calculated_channel_name"
    assert client.get(f"/api/v1/workspaces/{ws}/calculated-channels").json() == []
    ok = client.post(url, json={**reviewed, "name": "n"})
    assert ok.status_code == 201
    dup = client.post(url, json={**reviewed, "name": "n"})
    assert dup.status_code == 400 and dup.json()["detail"]["code"] == "duplicate_calculated_channel_name"
    assert len(client.get(f"/api/v1/workspaces/{ws}/calculated-channels").json()) == 1


def test_api_accepts_no_acknowledgement_booleans_and_requires_both_digests(client, comtrade_fixtures_dir):
    ws = "w-create3"
    sid = _upload(client, comtrade_fixtures_dir, "synth_ascii", ws)
    url = f"/api/v1/workspaces/{ws}/calculated-channels/create-reviewed"
    reviewed = _review_api(client, ws, {"operation": "reverse_polarity", "inputs": [_ref(sid, "VA")]})
    for flag in ("override", "voltage_reference_confirmed", "phase_pairing_confirmed"):
        assert client.post(url, json={**reviewed, "name": "n", flag: True}).status_code == 422
    for field in ("expected_configuration_digest", "expected_evidence_digest"):
        assert client.post(url, json={**{k: v for k, v in reviewed.items() if k != field}, "name": "n"}).status_code == 422, field
    assert client.post(url, json=reviewed).status_code == 422                       # a name is required
    assert client.get(f"/api/v1/workspaces/{ws}/calculated-channels").json() == []


def test_api_the_legacy_create_route_is_unchanged(client, comtrade_fixtures_dir):
    ws = "w-legacy"
    sid = _upload(client, comtrade_fixtures_dir, "synth_ascii", ws)
    resp = client.post(f"/api/v1/workspaces/{ws}/calculated-channels", json={"name": "legacy", "operation": "reverse_polarity", "inputs": [_ref(sid, "VA")]})
    assert resp.status_code == 201 and resp.json()["name"] == "legacy"


def test_api_overlapping_requests_for_one_name_create_exactly_one_channel(client, comtrade_fixtures_dir):
    ws = "w-race"
    sid = _upload(client, comtrade_fixtures_dir, "synth_ascii", ws)
    reviewed = _review_api(client, ws, {"operation": "reverse_polarity", "inputs": [_ref(sid, "VA")]})
    url = f"/api/v1/workspaces/{ws}/calculated-channels/create-reviewed"
    codes: list[int] = []
    barrier = threading.Barrier(5)

    def attempt():
        barrier.wait()
        codes.append(client.post(url, json={**reviewed, "name": "race"}).status_code)

    threads = [threading.Thread(target=attempt) for _ in range(5)]
    [t.start() for t in threads]
    [t.join() for t in threads]
    assert sorted(codes) == [201, 400, 400, 400, 400]
    assert len(client.get(f"/api/v1/workspaces/{ws}/calculated-channels").json()) == 1


def test_api_line_to_line_creates_all_three_atomically_in_the_default_order_and_names(client, ll):
    ws, sid, contexts, _ = ll
    ctx = contexts["KPDN1"]["id"]
    base = f"/api/v1/workspaces/{ws}/calculated-channels/line-to-line-voltage"
    body = {"engineering_context_id": ctx, "output": "all_three", "applied_inputs": _applied(sid, "KPDN1")}
    previewed = client.post(base + "/preview", json={**body, "point_budget": 20000}).json()["outputs"]
    resp = client.post(base + "/create-reviewed", json=body)
    assert resp.status_code == 201, resp.text
    data = resp.json()
    assert data["operation"] == "line_to_line_voltage" and data["creation_batch_id"]
    assert [c["phase_member"] for c in data["channels"]] == ["AB", "BC", "CA"]
    assert len({c["creation_batch_id"] for c in data["channels"]}) == 1
    for output, channel in zip(previewed, data["channels"]):
        saved = client.get(f"/api/v1/workspaces/{ws}/calculated-channels/{channel['id']}/waveform", params={"point_budget": 20000}).json()
        assert saved["values"] == output["waveform"]["values"] and saved["time"] == output["waveform"]["time"]
    again = client.post(base + "/create-reviewed", json=body)             # the default names are now taken: nothing more is created
    assert again.status_code == 400 and again.json()["detail"]["code"] == "duplicate_calculated_channel_name"
    assert len(client.get(f"/api/v1/workspaces/{ws}/calculated-channels").json()) == 3


def test_api_line_to_line_one_output_uses_the_supplied_name_and_refuses_changed_or_unavailable_inputs(client, ll):
    ws, sid, contexts, _ = ll
    base = f"/api/v1/workspaces/{ws}/calculated-channels/line-to-line-voltage"
    ctx = contexts["KPDN1"]["id"]
    swapped = _applied(sid, "KPDN1")
    swapped["Va"], swapped["Vb"] = swapped["Vb"], swapped["Va"]
    changed = client.post(base + "/create-reviewed", json={"engineering_context_id": ctx, "output": "AB", "applied_inputs": swapped})
    assert changed.status_code == 409 and changed.json()["detail"]["code"] == "creation_configuration_changed"
    partial = {"Va": _ref(sid, "KPDN2_VR"), "Vb": _ref(sid, "KPDN2_VY"), "Vc": _ref(sid, "KPDN2_VB")}
    unavailable = client.post(base + "/create-reviewed", json={"engineering_context_id": contexts["KPDN2"]["id"], "output": "all_three", "applied_inputs": partial})
    assert unavailable.status_code == 400 and unavailable.json()["detail"]["code"] == "line_to_line_inputs_unavailable"
    assert client.get(f"/api/v1/workspaces/{ws}/calculated-channels").json() == []          # nothing, not even a subset
    one = client.post(base + "/create-reviewed", json={"engineering_context_id": ctx, "output": "BC", "applied_inputs": _applied(sid, "KPDN1"),
                                                         "names": {"BC": "My BC"}})
    assert one.status_code == 201 and [c["name"] for c in one.json()["channels"]] == ["My BC"] and one.json()["creation_batch_id"] is None
    assert client.post(base + "/create-reviewed", json={"engineering_context_id": ctx, "output": "all_three",
                                                         "applied_inputs": _applied(sid, "KPDN1"), "names": {"AB": "My BC"}}).status_code == 400
    assert len(client.get(f"/api/v1/workspaces/{ws}/calculated-channels").json()) == 1       # the atomic refusal left no member behind
    assert client.post(base + "/create-reviewed", json={"engineering_context_id": ctx, "output": "AB", "applied_inputs": _applied(sid, "KPDN1"),
                                                         "override": True}).status_code == 422

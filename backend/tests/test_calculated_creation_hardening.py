"""2G creation hardening: the atomic name-unique registration, the creation-attempt identity and its idempotent replay, and the RMS / ROCOF
acknowledgement provenance.

Groups:
  A  Registry: one lock covers the duplicate-name check and the write (single and all-or-nothing batch); many threads, one winner.
  B  Every reachable creation route is covered, including the legacy API routes that never took the reviewed gate's lock.
  C  Creation attempt identity: a lost response is recognised by the attempt id, never by a name another request could also have created;
     replay is idempotent (no duplicate, no second evaluation), a different request under the same attempt is refused, and concurrent same-
     attempt requests converge on one stored result. Historical channels and paths without an attempt id are unchanged.
  D  Line-to-Line All Three stays atomic and is replayed as a whole.
  E  Acknowledgement provenance: only a confirmation that was required AND supplied is recorded (RMS input form, ROCOF input quantity);
     none for a configuration that needed none; the three-phase confirmations stay as they were.
"""

from __future__ import annotations

import threading

import numpy as np
import pytest

from app.domain.calculated_channel import OP_RMS, OP_ROCOF, CalculatedChannel, ChannelRef
from app.services.calculated_channel_registry import CalculatedChannelRegistry
from app.services.errors import DuplicateCalculatedChannelNameError
from test_calculated_channel_preflight import WS as WS_ID, Ch, World, make_source, single_phase_world, sine, src, time_axis
from test_calculated_creation import _review_api, reviewed_create
from test_calculated_preview import (  # noqa: F401  (fixtures shared with the creation suite)
    LL,
    _applied,
    _ref,
    _upload,
    client,
    create,
    ll,
    rms_form_world,
)

WS = "w-hard"


def channel(name, *, workspace="w1", attempt=None, cid=None):
    from datetime import datetime, timezone

    return CalculatedChannel(
        id=cid or f"id-{name}", workspace_id=workspace, name=name, unit="kV", operation="reverse_polarity", inputs=[ChannelRef(kind="source", source_id="s", channel_name="VA")],
        parameters={}, dependency_ids=[], reference_source_id="s", time=np.zeros(2), values=np.zeros(2), created_at=datetime.now(timezone.utc),
        creation_attempt_id=attempt)


# ---- A. registry ---------------------------------------------------------------------------------------------------------------------
def test_add_unique_refuses_a_duplicate_name_in_the_same_workspace_only():
    registry = CalculatedChannelRegistry()
    registry.add_unique(channel("a"))
    with pytest.raises(DuplicateCalculatedChannelNameError):
        registry.add_unique(channel("a", cid="other"))
    registry.add_unique(channel("a", workspace="w2", cid="in-another-workspace"))       # names are unique per workspace
    assert registry.count() == 2


def test_add_batch_unique_is_all_or_nothing():
    registry = CalculatedChannelRegistry()
    registry.add_unique(channel("taken"))
    with pytest.raises(DuplicateCalculatedChannelNameError):
        registry.add_batch_unique([channel("x"), channel("taken", cid="dup"), channel("y")])
    assert [c.name for c in registry.list_for_workspace("w1")] == ["taken"]               # not even the free names were added
    with pytest.raises(DuplicateCalculatedChannelNameError):
        registry.add_batch_unique([channel("p"), channel("p", cid="again")])               # a duplicate inside the batch itself
    assert registry.count() == 1
    registry.add_batch_unique([channel("p"), channel("q")])
    assert registry.count() == 3


def test_many_threads_one_name_exactly_one_winner():
    registry, outcomes, barrier = CalculatedChannelRegistry(), [], threading.Barrier(16)

    def attempt(n):
        barrier.wait()
        try:
            registry.add_unique(channel("race", cid=f"c{n}"))
            outcomes.append("ok")
        except DuplicateCalculatedChannelNameError:
            outcomes.append("duplicate")

    threads = [threading.Thread(target=attempt, args=(n,)) for n in range(16)]
    [t.start() for t in threads]
    [t.join() for t in threads]
    assert outcomes.count("ok") == 1 and outcomes.count("duplicate") == 15 and registry.count() == 1


def test_find_by_attempt_is_scoped_to_the_workspace_and_the_attempt():
    registry = CalculatedChannelRegistry()
    registry.add_unique(channel("a", attempt="attempt-0001"))
    registry.add_unique(channel("b", attempt="attempt-0002"))
    registry.add_unique(channel("c", workspace="w2", attempt="attempt-0001"))
    assert [c.name for c in registry.find_by_attempt("w1", "attempt-0001")] == ["a"]
    assert registry.find_by_attempt("w1", "missing-attempt") == []


# ---- B. every reachable route ---------------------------------------------------------------------------------------------------------
def test_the_legacy_create_route_cannot_race_a_duplicate_name(client, comtrade_fixtures_dir):
    """POST /calculated-channels never took the reviewed gate's lock: its check-then-add must now be atomic too."""
    ws = "w-legacy-race"
    sid = _upload(client, comtrade_fixtures_dir, "synth_ascii", ws)
    url, codes, barrier = f"/api/v1/workspaces/{ws}/calculated-channels", [], threading.Barrier(6)
    body = {"name": "legacy-race", "operation": "reverse_polarity", "inputs": [_ref(sid, "VA")], "parameters": {}}

    def attempt():
        barrier.wait()
        codes.append(client.post(url, json=body).status_code)

    threads = [threading.Thread(target=attempt) for _ in range(6)]
    [t.start() for t in threads]
    [t.join() for t in threads]
    assert sorted(codes) == [201, 400, 400, 400, 400, 400]
    assert len(client.get(url).json()) == 1


def test_a_reviewed_create_cannot_race_a_legacy_create_for_the_same_name(client, comtrade_fixtures_dir):
    ws = "w-mixed-race"
    sid = _upload(client, comtrade_fixtures_dir, "synth_ascii", ws)
    reviewed = _review_api(client, ws, {"operation": "reverse_polarity", "inputs": [_ref(sid, "VA")]})
    base, codes, barrier = f"/api/v1/workspaces/{ws}/calculated-channels", [], threading.Barrier(2)
    legacy = {"name": "mixed", "operation": "reverse_polarity", "inputs": [_ref(sid, "VA")], "parameters": {}}

    def via_legacy():
        barrier.wait()
        codes.append(client.post(base, json=legacy).status_code)

    def via_reviewed():
        barrier.wait()
        codes.append(client.post(base + "/create-reviewed", json={**reviewed, "name": "mixed"}).status_code)

    threads = [threading.Thread(target=via_legacy), threading.Thread(target=via_reviewed)]
    [t.start() for t in threads]
    [t.join() for t in threads]
    assert sorted(codes) == [201, 400] and len(client.get(base).json()) == 1


# ---- C. creation attempt identity ----------------------------------------------------------------------------------------------------
def _reviewed(client, comtrade_fixtures_dir, ws):
    sid = _upload(client, comtrade_fixtures_dir, "synth_ascii", ws)
    return sid, _review_api(client, ws, {"operation": "reverse_polarity", "inputs": [_ref(sid, "VA")]})


def test_the_attempt_identity_is_stored_listed_and_a_replay_returns_the_same_result_without_a_duplicate(client, comtrade_fixtures_dir):
    ws = "w-attempt"
    _, reviewed = _reviewed(client, comtrade_fixtures_dir, ws)
    base = f"/api/v1/workspaces/{ws}/calculated-channels"
    first = client.post(base + "/create-reviewed", json={**reviewed, "name": "once", "creation_attempt_id": "attempt-aaaa1111"})
    assert first.status_code == 201 and first.json()["replayed"] is False
    (created,) = first.json()["channels"]
    assert created["creation_attempt_id"] == "attempt-aaaa1111"
    replay = client.post(base + "/create-reviewed", json={**reviewed, "name": "once", "creation_attempt_id": "attempt-aaaa1111"})
    assert replay.status_code == 201 and replay.json()["replayed"] is True
    assert [c["id"] for c in replay.json()["channels"]] == [created["id"]]
    listed = client.get(base).json()
    assert [c["id"] for c in listed] == [created["id"]] and listed[0]["creation_attempt_id"] == "attempt-aaaa1111"


def test_a_name_alone_is_never_proof_of_a_creation_attempt(client, comtrade_fixtures_dir):
    """Another request created the name first (no attempt, or another attempt). This attempt's own request is refused as a duplicate and
    nothing in the list carries this attempt id, so a client that reconciles by attempt id correctly concludes it created nothing."""
    ws = "w-name-proof"
    sid, reviewed = _reviewed(client, comtrade_fixtures_dir, ws)
    base = f"/api/v1/workspaces/{ws}/calculated-channels"
    other = client.post(base + "/create-reviewed", json={**reviewed, "name": "shared-name", "creation_attempt_id": "attempt-other-1"})
    assert other.status_code == 201
    mine = client.post(base + "/create-reviewed", json={**reviewed, "name": "shared-name", "creation_attempt_id": "attempt-mine-01"})
    assert mine.status_code == 400 and mine.json()["detail"]["code"] == "duplicate_calculated_channel_name"
    listed = client.get(base).json()
    assert [c["creation_attempt_id"] for c in listed] == ["attempt-other-1"]
    assert not any(c["creation_attempt_id"] == "attempt-mine-01" for c in listed)


def test_reusing_an_attempt_for_a_different_request_is_refused_and_creates_nothing(client, comtrade_fixtures_dir):
    ws = "w-attempt-conflict"
    _, reviewed = _reviewed(client, comtrade_fixtures_dir, ws)
    base = f"/api/v1/workspaces/{ws}/calculated-channels"
    assert client.post(base + "/create-reviewed", json={**reviewed, "name": "first", "creation_attempt_id": "attempt-cccc3333"}).status_code == 201
    other = client.post(base + "/create-reviewed", json={**reviewed, "name": "second", "creation_attempt_id": "attempt-cccc3333"})
    assert other.status_code == 409 and other.json()["detail"]["code"] == "creation_attempt_conflict"
    assert [c["name"] for c in client.get(base).json()] == ["first"]


def test_concurrent_requests_with_one_attempt_converge_on_one_stored_result(client, comtrade_fixtures_dir):
    ws = "w-attempt-race"
    _, reviewed = _reviewed(client, comtrade_fixtures_dir, ws)
    base, results, barrier = f"/api/v1/workspaces/{ws}/calculated-channels", [], threading.Barrier(5)

    def attempt():
        barrier.wait()
        response = client.post(base + "/create-reviewed", json={**reviewed, "name": "converge", "creation_attempt_id": "attempt-race-01"})
        results.append((response.status_code, [c["id"] for c in response.json().get("channels", [])], response.json().get("replayed")))

    threads = [threading.Thread(target=attempt) for _ in range(5)]
    [t.start() for t in threads]
    [t.join() for t in threads]
    assert all(status == 201 for status, _, _ in results), results
    assert len({tuple(ids) for _, ids, _ in results}) == 1                                  # every response names the same channel
    assert sorted(replayed for _, _, replayed in results) == [False, True, True, True, True]
    assert len(client.get(base).json()) == 1


def test_a_request_without_an_attempt_id_behaves_as_before(client, comtrade_fixtures_dir):
    ws = "w-no-attempt"
    _, reviewed = _reviewed(client, comtrade_fixtures_dir, ws)
    base = f"/api/v1/workspaces/{ws}/calculated-channels"
    ok = client.post(base + "/create-reviewed", json={**reviewed, "name": "plain"})
    assert ok.status_code == 201 and "creation_attempt_id" not in ok.json()["channels"][0] and ok.json()["replayed"] is False
    assert client.post(base + "/create-reviewed", json={**reviewed, "name": "plain"}).status_code == 400


@pytest.mark.parametrize("bad", ["short", "has space 12345", "x" * 65, "bad/chars-12345"])
def test_the_attempt_id_is_bounded_and_character_limited(client, comtrade_fixtures_dir, bad):
    ws = "w-attempt-bounds"
    _, reviewed = _reviewed(client, comtrade_fixtures_dir, ws)
    refused = client.post(f"/api/v1/workspaces/{ws}/calculated-channels/create-reviewed", json={**reviewed, "name": "n", "creation_attempt_id": bad})
    assert refused.status_code == 422
    assert client.get(f"/api/v1/workspaces/{ws}/calculated-channels").json() == []


# ---- D. Line-to-Line -------------------------------------------------------------------------------------------------------------------
def test_line_to_line_all_three_is_replayed_as_a_whole_and_never_partial(client, ll):
    ws, sid, contexts, _ = ll
    base = f"/api/v1/workspaces/{ws}/calculated-channels/line-to-line-voltage"
    body = {"engineering_context_id": contexts["KPDN1"]["id"], "output": "all_three", "applied_inputs": _applied(sid, "KPDN1"),
            "creation_attempt_id": "attempt-ll-0001"}
    first = client.post(base + "/create-reviewed", json=body)
    assert first.status_code == 201 and first.json()["replayed"] is False and len(first.json()["channels"]) == 3
    replay = client.post(base + "/create-reviewed", json=body)
    assert replay.status_code == 201 and replay.json()["replayed"] is True
    assert [c["id"] for c in replay.json()["channels"]] == [c["id"] for c in first.json()["channels"]]
    assert replay.json()["creation_batch_id"] == first.json()["creation_batch_id"]
    assert len(client.get(f"/api/v1/workspaces/{ws}/calculated-channels").json()) == 3
    one = client.post(base + "/create-reviewed", json={**body, "output": "AB"})
    assert one.status_code == 409 and one.json()["detail"]["code"] == "creation_attempt_conflict"


def test_line_to_line_all_three_creates_nothing_when_any_name_is_taken(client, ll):
    ws, sid, contexts, _ = ll
    base = f"/api/v1/workspaces/{ws}/calculated-channels"
    ctx, applied = contexts["KPDN1"]["id"], _applied(sid, "KPDN1")
    assert client.post(base + "/line-to-line-voltage/create-reviewed", json={"engineering_context_id": ctx, "output": "AB", "applied_inputs": applied}).status_code == 201
    refused = client.post(base + "/line-to-line-voltage/create-reviewed", json={"engineering_context_id": ctx, "output": "all_three", "applied_inputs": applied,
                                                                                 "creation_attempt_id": "attempt-ll-0002"})
    assert refused.status_code == 400 and refused.json()["detail"]["code"] == "duplicate_calculated_channel_name"
    assert len(client.get(base).json()) == 1                                            # the one earlier channel only: All Three is never a subset


# ---- E. acknowledgement provenance ---------------------------------------------------------------------------------------------------
def test_an_rms_confirmation_that_was_required_and_given_is_recorded_with_its_context():
    world = rms_form_world()
    created = reviewed_create(world, OP_RMS, [src("s1", "VA")], {"nominal_frequency_hz": 50.0})
    (ack,) = created.parameters["acknowledgements"]
    assert ack["id"] == "rms_override" and ack["kind"] == "input_waveform_form" and ack["confirmed"] is True
    assert ack["input_waveform_form"] == "rms" and ack["status"] and ack["reason"]


def test_no_rms_acknowledgement_is_recorded_when_none_was_required():
    world = single_phase_world()
    created = reviewed_create(world, OP_RMS, [src("s1", "VA")], {"nominal_frequency_hz": 50.0})
    assert "acknowledgements" not in created.parameters


def test_a_rocof_confirmation_that_was_required_and_given_is_recorded_and_none_otherwise():
    t = time_axis()
    undefined = World.of(make_source("s1", t, {"F": Ch(50.0 + 0.01 * np.sin(2 * np.pi * 3 * t), "Hz")}))
    created = reviewed_create(undefined, OP_ROCOF, [src("s1", "F")], {"window_ms": 200})
    (ack,) = created.parameters["acknowledgements"]
    assert ack["id"] == "rocof_override" and ack["kind"] == "input_quantity" and ack["confirmed"] is True
    assert ack["input_engineering_type"] and ack["status"] and ack["reason"]
    proven = World.of(make_source("s1", t, {"F": Ch(50.0 + 0.01 * np.sin(2 * np.pi * 3 * t), "Hz", "Frequency")}))
    assert "acknowledgements" not in reviewed_create(proven, OP_ROCOF, [src("s1", "F")], {"window_ms": 200}).parameters


def test_the_legacy_api_path_stores_exactly_what_it_always_stored():
    """DEC-190: the legacy path takes a bare `override` flag, not an evidence-bound acknowledgement. Its stored result is unchanged (no
    `acknowledgements` key), and a Create that was never given the confirmation still refuses and registers nothing."""
    world = rms_form_world()
    with pytest.raises(Exception):
        create(world, OP_RMS, [src("s1", "VA")], {"nominal_frequency_hz": 50.0}, acks=[])
    assert world.calcs.count() == 0
    from app.services.calculated_channel_service import create_calculated_channel

    legacy = create_calculated_channel(
        workspace_id=WS_ID, name="legacy-rms", operation=OP_RMS, inputs=[src("s1", "VA")], parameters={"nominal_frequency_hz": 50.0},
        source_registry=world.sources, calc_registry=world.calcs, override=True, frequency_access=world.access)
    assert "acknowledgements" not in legacy.parameters and legacy.creation_attempt_id is None

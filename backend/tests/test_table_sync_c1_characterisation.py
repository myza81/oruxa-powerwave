"""S5a-1 final closure, C-1 (DEC-221 Amendment 11): the APPROVED inactive-member policy, pinned condition by condition, with the authoritative Time Group derivation
(which S5 never changes) shown beside it.

History (kept for traceability): the S5a-1 closure assessment recorded that, before this correction, an inactive member whose native sample axis was non-finite or
longer than the transport range was refused at Gate 1 as `timing_coverage_not_established` because Gate 1 scanned the whole unused axis. The approved correction
checks an inactive member's TIMING (anchor, provenance, origin, coverage endpoints) and leaves its sample axis to Gate 2, which applies only to participants.

A member is the inactive bridge BR (5..24 ms) between A (0..9 ms) and C (20..29 ms), which do not overlap each other.
"""

from __future__ import annotations

from datetime import datetime, timezone

import numpy as np
import pytest

from app.config import TableSyncLimits
from app.domain.source_timezone import TimeBasis
from app.domain.time_reference import TimeReferenceInterpretation
from app.services.synchronization_service import list_time_groups
from app.services.table_sync_eligibility import evaluate_group, resolve_group, validate_participants
from app.services.workspace_registry import WorkspaceRegistry
from table_s5_oracle.production_bridge import make_active

WS = "ws"
BASE = 1_772_791_500 * 10**9
MS = 10**6
DAY = 86_400 * 10**9
BAD_DATE = bytes((126, 13, 40, 2, 5, 0, 12, 34, 56))


def grid(start_ms, n, step_ms=1, base=BASE):
    return [base + (start_ms + i * step_ms) * MS for i in range(n)]


def bridge_kwargs(condition):
    """-> (BR keys, make_active kwargs, metadata patch) for the bridge with the stated condition."""
    keys, kw, patch = grid(5, 20), {}, {}
    if condition == "invalid_anchor":
        kw = dict(basis=TimeBasis.UNKNOWN, naive_start=True, interpretation=TimeReferenceInterpretation(0, datetime(2026, 1, 1, tzinfo=timezone.utc)),
                  provenance={"source_format": "BEN", "layout_family": "BEN32 BEN5K Legacy", "record_class": "BEN32 BEN5K Legacy", "diagnostics": [],
                              "trigger_timestamp_raw": BAD_DATE.hex(" ")})
    elif condition == "non_finite_sample_inside_the_axis":
        kw = dict(elapsed=np.array([0.0, 0.001, np.nan] + [0.002 + i * 0.001 for i in range(17)]))
    elif condition == "non_finite_coverage_endpoint":
        patch = dict(elapsed_end_seconds=float("nan"))
    elif condition == "missing_start_time":
        patch = dict(start_time=None)
    elif condition == "duplicate_keys":
        keys[7] = keys[6]
    elif condition == "non_monotonic_axis":
        keys[7], keys[8] = keys[8], keys[7]
    elif condition == "native_axis_longer_than_104_days":
        keys = [BASE + 5 * MS, BASE + 110 * DAY]
    return keys, kw, patch


def build(condition, bridge_active, c_offset_ms=20):
    keys, kw, patch = bridge_kwargs(condition)
    bridge = make_active("BR", keys, workspace_id=WS, **kw)
    for name, value in patch.items():
        setattr(bridge.metadata, name, value)
    registry = WorkspaceRegistry()
    registry.add(make_active("A", grid(0, 10), workspace_id=WS))
    registry.add(bridge)
    registry.add(make_active("C", grid(c_offset_ms, 10), workspace_id=WS))
    return registry


def outcome(condition, participants):
    registry = build(condition, bridge_active=participants == ("A", "BR"))
    groups = {tuple(g.source_ids) for g in list_time_groups(workspace_id=WS, source_registry=registry)}
    group_of_a = next(g for g in list_time_groups(workspace_id=WS, source_registry=registry) if "A" in g.source_ids)
    bridge_is_member = "BR" in group_of_a.source_ids
    asked = [p for p in participants if p in group_of_a.source_ids]
    if len(asked) < len(participants):
        return bridge_is_member, "participant not in A's authoritative group", groups
    group, actives = resolve_group(WS, group_of_a.group_id, registry)
    result = evaluate_group(WS, group, actives, validate_participants(group, list(participants), TableSyncLimits()))
    return bridge_is_member, result.status + ("" if not result.refusals else " " + ",".join(sorted({f"{r.code}(gate {r.gate})" for r in result.refusals}))), groups


#: condition -> (is BR still a member of the authoritative group?, outcome with BR INACTIVE (A and C participate), outcome with BR a PARTICIPANT (with A))
CASES = {
    "invalid_anchor": (True, "refused timestamp_anchor_not_authoritative(gate 1)", "refused timestamp_anchor_not_authoritative(gate 1)"),
    "non_finite_sample_inside_the_axis": (True, "eligible", "refused unsupported_time_axis(gate 2)"),
    "duplicate_keys": (True, "eligible", "refused duplicate_timestamp_keys(gate 2)"),
    "non_monotonic_axis": (True, "eligible", "refused non_monotonic_timestamp_axis(gate 2)"),
    "native_axis_longer_than_104_days": (True, "eligible", "refused unsupported_time_axis(gate 2)"),
}


@pytest.mark.parametrize("condition", list(CASES))
def test_the_approved_behaviour_per_condition(condition):
    member, inactive, active = CASES[condition]
    is_member, got_inactive, _ = outcome(condition, ("A", "C"))
    assert is_member is member, condition
    assert got_inactive == inactive, condition
    assert outcome(condition, ("A", "BR"))[1] == active, condition


def test_invalid_timing_provenance_of_an_inactive_member_refuses_the_group_like_any_other_anchor_failure():
    """A prepared (CSV-style) inactive member whose axis was reconstructed: its timing provenance is not authoritative, so it cannot establish a relationship (C-5 unchanged)."""
    registry = WorkspaceRegistry()
    registry.add(make_active("A", grid(0, 10), workspace_id=WS))
    registry.add(make_active("BR", grid(5, 20), workspace_id=WS, provenance={
        "source_format": "csv", "time_family": "absolute", "time_provenance": "reconstructed", "reconstructed": True, "time_interval_seconds": 0.001}))
    registry.add(make_active("C", grid(20, 10), workspace_id=WS))
    group = next(g for g in list_time_groups(workspace_id=WS, source_registry=registry) if "A" in g.source_ids)
    result = evaluate_group(WS, group, resolve_group(WS, group.group_id, registry)[1], ("A", "C"))
    assert set(group.source_ids) == {"A", "BR", "C"} and result.status == "refused"
    assert [(r.code, r.source_id, r.reason, r.gate) for r in result.refusals] == [("timestamp_anchor_not_authoritative", "BR", "reconstructed_timestamp_axis", 1)]


@pytest.mark.parametrize("condition", ["non_finite_sample_inside_the_axis", "duplicate_keys", "non_monotonic_axis", "native_axis_longer_than_104_days"])
def test_activating_a_sample_ineligible_member_refuses_the_group_and_keeps_the_membership(condition):
    registry = build(condition, bridge_active=True)
    group = next(g for g in list_time_groups(workspace_id=WS, source_registry=registry) if "A" in g.source_ids)
    before = list(group.source_ids)
    inactive = evaluate_group(WS, group, resolve_group(WS, group.group_id, registry)[1], ("A", "C"))
    activated = evaluate_group(WS, group, resolve_group(WS, group.group_id, registry)[1], ("A", "BR", "C"))
    assert inactive.status == "eligible" and activated.status == "refused"
    assert all(r.gate == 2 and r.source_id == "BR" for r in activated.refusals)
    assert activated.group.source_ids == before == inactive.group.source_ids                # nobody removed, no other group derived


def test_unrelated_time_groups_are_independent_of_a_refused_group():
    registry = build("duplicate_keys", bridge_active=True)
    registry.add(make_active("X", grid(900_000, 10), workspace_id=WS))
    registry.add(make_active("Y", grid(900_002, 10), workspace_id=WS))
    groups = {g.group_id: g for g in list_time_groups(workspace_id=WS, source_registry=registry)}
    actives = resolve_group(WS, "A", registry)[1]
    assert evaluate_group(WS, groups["A"], actives, ("A", "BR")).status == "refused"
    assert evaluate_group(WS, groups["X"], resolve_group(WS, "X", registry)[1], ("X", "Y")).status == "eligible"


@pytest.mark.parametrize("condition", ["non_finite_sample_inside_the_axis", "duplicate_keys", "non_monotonic_axis", "native_axis_longer_than_104_days"])
def test_the_inactive_members_native_axis_is_never_scanned_and_never_contributes_rows(condition, monkeypatch):
    """No full-axis scan: neither the S3 profile function nor the cache is touched for the inactive member's frame; and the union of the participants is exactly the
    union of A and C alone (no row and no value of the inactive member)."""
    from app.services import table_data_service
    from app.services.table_sync_cache import TableSyncRuntime
    from app.services.table_sync_service import SyncColumnRequest, evaluate, fetch_window, read_timeline
    registry = build(condition, bridge_active=False)
    inactive_frame = registry.get(WS, "BR").record.waveform_data
    scanned = []
    real = table_data_service._compute_profile
    monkeypatch.setattr(table_data_service, "_compute_profile", lambda time_seconds, base_ns: scanned.append(len(time_seconds)) or real(time_seconds, base_ns))
    table_data_service._PROFILE_CACHE.clear()
    runtime = TableSyncRuntime(TableSyncLimits())
    ev = evaluate(WS, "A", ["A", "C"], registry, runtime.limits)
    timeline = read_timeline(ev, runtime)
    assert ev.status == "eligible" and scanned == [10, 10]                                  # exactly A and C were profiled (10 rows each), never BR
    assert all(entry[0]() is not inactive_frame for entry in table_data_service._PROFILE_CACHE.values())
    page = fetch_window(ev, runtime, columns=[SyncColumnRequest("A", "analog", "VA"), SyncColumnRequest("C", "analog", "VA")], offset=0, limit=100)
    assert timeline.rows == 20 and set(page.native_indices) == {"A", "C"}                  # A 0..9 ms and C 20..29 ms: no row of BR (5..24 ms) exists
    assert page.elapsed_ns == [i * MS for i in list(range(10)) + list(range(20, 30))]


def test_the_union_of_the_participants_equals_oracle_b_with_a_sample_ineligible_inactive_member_present():
    from table_s5_oracle import oracle_b
    from table_s5_oracle.oracle_b import Member

    def base_keys(start, n):
        return tuple(BASE + (start + i) * MS for i in range(n))
    dup = list(base_keys(5, 20))
    dup[7] = dup[6]
    members = [Member("A", base_keys(0, 10)), Member("BR", tuple(dup), active=False), Member("C", base_keys(20, 10))]
    expected = oracle_b.synchronise(members)
    assert expected.eligible and [r.key for r in expected.rows] == list(base_keys(0, 10)) + list(base_keys(20, 10))
    registry = WorkspaceRegistry()
    for m in members:
        registry.add(make_active(m.member_id, list(m.keys), workspace_id=WS))
    group = next(g for g in list_time_groups(workspace_id=WS, source_registry=registry) if "A" in g.source_ids)
    result = evaluate_group(WS, group, resolve_group(WS, group.group_id, registry)[1], ("A", "C"))
    assert result.status == "eligible"


def test_a_non_finite_coverage_endpoint_stops_the_shared_time_group_derivation_itself():
    """Pre-existing, shared and NOT changed: `derive_time_groups` raises on a NaN `elapsed_end_seconds` (it cannot add NaN seconds to a datetime), for Waveform
    exactly as for the Table. No importer produces one today; it is reported, not repaired."""
    registry = build("non_finite_coverage_endpoint", bridge_active=False)
    with pytest.raises(ValueError):
        list_time_groups(workspace_id=WS, source_registry=registry)


def test_a_missing_start_time_demotes_the_member_to_an_elapsed_only_singleton_before_S5_sees_it():
    registry = build("missing_start_time", bridge_active=False)
    groups = {tuple(g.source_ids): g.time_reference_type for g in list_time_groups(workspace_id=WS, source_registry=registry)}
    assert groups[("BR",)] == "elapsed_only" and ("A",) in groups and ("C",) in groups


def test_an_inactive_member_far_from_the_group_origin_is_not_subject_to_the_group_relative_transport_check():
    """Gate 2's group-relative check (`group_span_exceeds_transport`) iterates PARTICIPANTS only. Two inactive members of 90 days each chain the group to 180 days
    from its origin; the participants A and P are near the origin, so the group is eligible: the inactive far member's transport limitation does not matter."""
    registry = WorkspaceRegistry()
    registry.add(make_active("A", grid(0, 10), workspace_id=WS))
    registry.add(make_active("P", grid(2, 10), workspace_id=WS))
    registry.add(make_active("I1", [BASE + 5 * MS, BASE + 90 * DAY], workspace_id=WS))
    registry.add(make_active("I2", [BASE + 89 * DAY, BASE + 179 * DAY], workspace_id=WS))
    group = next(g for g in list_time_groups(workspace_id=WS, source_registry=registry) if "A" in g.source_ids)
    assert set(group.source_ids) == {"A", "P", "I1", "I2"}
    result = evaluate_group(WS, group, resolve_group(WS, group.group_id, registry)[1], ("A", "P"))
    assert result.status == "eligible" and result.members["I2"].offset_ns == 89 * DAY       # 89 days away, inactive: accepted
    far = evaluate_group(WS, group, resolve_group(WS, group.group_id, registry)[1], ("A", "I2"))
    assert "group_span_exceeds_transport" in {r.code for r in far.refusals}             # the same member as a PARTICIPANT would be refused

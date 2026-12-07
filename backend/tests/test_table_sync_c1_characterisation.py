"""S5a-1 closure, owner clarification C-1 (READ-ONLY): what the CURRENT implementation does with an INACTIVE member that has each of nine conditions, and
what the same condition does to a PARTICIPANT, set beside what the authoritative Time Group derivation (which S5 never changes) does with the member.

This is a characterisation, not a specification: it pins today's behaviour so the owner's decision on C-1 changes a visible, reviewed line. Nothing in the
application was changed to write it. A member is the inactive bridge BR (5..24 ms) between A (0..9 ms) and C (20..29 ms), which do not overlap each other.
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


#: condition -> (is BR still a member of the authoritative group?, inactive BR with A and C participating, BR itself participating with A)
CASES = {
    "invalid_anchor": (True, "refused timestamp_anchor_not_authoritative(gate 1)", "refused timestamp_anchor_not_authoritative(gate 1)"),
    "non_finite_sample_inside_the_axis": (True, "refused timing_coverage_not_established(gate 1)", "refused unsupported_time_axis(gate 2)"),
    "duplicate_keys": (True, "eligible", "refused duplicate_timestamp_keys(gate 2)"),
    "non_monotonic_axis": (True, "eligible", "refused non_monotonic_timestamp_axis(gate 2)"),
    "native_axis_longer_than_104_days": (True, "refused timing_coverage_not_established(gate 1)", "refused unsupported_time_axis(gate 2)"),
}


@pytest.mark.parametrize("condition", list(CASES))
def test_the_current_behaviour_per_condition(condition):
    member, inactive, active = CASES[condition]
    is_member, got_inactive, _ = outcome(condition, ("A", "C"))
    assert is_member is member, condition
    assert got_inactive == inactive, condition
    assert outcome(condition, ("A", "BR"))[1] == active, condition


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

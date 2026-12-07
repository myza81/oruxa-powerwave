"""S5a-1: the two-gate eligibility service (`app.services.table_sync_eligibility` + `table_sync_provenance`).

Gate 1 -- every authoritative member's timing (inactive bridges included); Gate 2 -- the participants' native sample integrity. The groups are the
AUTHORITATIVE ones (`list_time_groups`) derived from synthetic recordings with exact canonical keys; nothing here re-derives a group.
"""

from __future__ import annotations

from dataclasses import replace
from datetime import datetime, timezone

import numpy as np
import pytest

from app.config import TableSyncLimits
from app.domain.source_timezone import TimeBasis
from app.domain.time_grouping import TimeGroup
from app.domain.time_reference import TimeReferenceInterpretation
from app.services.errors import TableGroupNotFoundError, TableGroupParticipantInvalidError
from app.services.synchronization_service import list_time_groups
from app.services.table_sync_eligibility import (
    GATE_INTEGRITY,
    GATE_TIMING,
    REFUSAL_ANCHOR,
    REFUSAL_DUPLICATE_KEYS,
    REFUSAL_MIXED_BASES,
    REFUSAL_NON_MONOTONIC,
    REFUSAL_SPAN,
    REFUSAL_TIMING_COVERAGE,
    REFUSAL_UNSUPPORTED_AXIS,
    STATUS_ELIGIBLE,
    STATUS_NOT_APPLICABLE,
    STATUS_REFUSED,
    STATUS_SINGLE_PARTICIPANT,
    evaluate_group,
    resolve_group,
    validate_participants,
)
from app.services.table_sync_provenance import assess_anchor, ben5k_trigger_is_valid
from app.services.workspace_registry import WorkspaceRegistry
from app.services.workspace_session import page_session_id
from table_s5_oracle.production_bridge import make_active

WS = "ws"
BASE = 1_772_791_500 * 10**9
MS = 1_000_000
LIMITS = TableSyncLimits()


def grid(start_ms: int, n: int, step_ms: int = 1, base: int = BASE) -> list[int]:
    return [base + (start_ms + i * step_ms) * MS for i in range(n)]


def registry_of(*actives) -> WorkspaceRegistry:
    registry = WorkspaceRegistry()
    for active in actives:
        registry.add(active)
    return registry


def run(registry, group_id, participant_ids):
    group, actives = resolve_group(WS, group_id, registry)
    return evaluate_group(WS, group, actives, validate_participants(group, list(participant_ids), LIMITS))


def codes(evaluation, gate=None):
    return sorted((r.code, r.source_id) for r in evaluation.refusals if gate is None or r.gate == gate)


def ben5k(raw: bytes | None, **extra) -> dict:
    provenance = {"source_format": "BEN", "layout_family": "BEN32 BEN5K Legacy", "record_class": "BEN32 BEN5K Legacy", "time_basis": "unknown", "diagnostics": [], **extra}
    if raw is not None:
        provenance["trigger_timestamp_raw"] = raw.hex(" ")
    return provenance


def ben5k_active(source_id, keys, raw, *, offset_minutes=0, **kwargs):
    """A BEN5K recording the way the importer leaves it: naive clock digits, an UNKNOWN time basis, and (so that it can take part in a group at all)
    the user's explicit UTC-offset interpretation (UTC by default, so its instant equals the digits)."""
    return make_active(source_id, keys, basis=TimeBasis.UNKNOWN, naive_start=True, provenance=ben5k(raw), provider_type="COMTRADE",
                       interpretation=TimeReferenceInterpretation(offset_minutes=offset_minutes, assigned_at=datetime(2026, 1, 1, tzinfo=timezone.utc)), **kwargs)


GOOD_TRIGGER = bytes((126, 3, 6, 2, 5, 0, 12, 34, 56))
CORRUPT_DATE = bytes((126, 13, 40, 2, 5, 0, 12, 34, 56))
GENUINE_1970 = bytes((70, 1, 1, 0, 0, 0, 0, 0, 0))
BAD_FRACTION = bytes((126, 3, 6, 2, 5, 0, 12, 200, 56))


class TestTheAuthoritativeGroupIsReused:
    def test_the_group_comes_from_list_time_groups_and_membership_ignores_active_channels(self):
        registry = registry_of(make_active("A", grid(0, 10)), make_active("B", grid(5, 10)), make_active("Z", grid(900_000, 5)))
        authoritative = {g.group_id: g for g in list_time_groups(workspace_id=WS, source_registry=registry)}
        group, _ = resolve_group(WS, "A", registry)
        assert group == authoritative["A"] and group.source_ids == ["A", "B"] and "Z" not in group.source_ids
        # the same group whichever recordings participate: activity never changes membership
        for chosen in (("A",), ("B",), ("A", "B")):
            assert run(registry, "A", chosen).group.source_ids == ["A", "B"]

    def test_unknown_group_missing_or_outside_participants_are_request_errors(self):
        registry = registry_of(make_active("A", grid(0, 10)), make_active("B", grid(5, 10)))
        with pytest.raises(TableGroupNotFoundError):
            resolve_group(WS, "NOPE", registry)
        group, _ = resolve_group(WS, "A", registry)
        for bad in ([], ["A", "A"], ["A", "X"], [f"s{i}" for i in range(LIMITS.max_participants + 1)]):
            with pytest.raises(TableGroupParticipantInvalidError):
                validate_participants(group, bad, LIMITS)

    def test_elapsed_only_recordings_are_independent_and_two_of_them_are_never_grouped(self):
        a, b = make_active("A", grid(0, 5)), make_active("B", grid(0, 5))
        a.metadata.timing_reference = b.metadata.timing_reference = "relative_elapsed"
        registry = registry_of(a, b)
        assert [g.source_ids for g in list_time_groups(workspace_id=WS, source_registry=registry)] == [["A"], ["B"]]
        assert run(registry, "A", ["A"]).status == STATUS_NOT_APPLICABLE

    def test_an_absolute_and_a_time_of_day_recording_never_share_a_group(self):
        registry = registry_of(make_active("A", grid(0, 5)), make_active("T", [10**13 + i * MS for i in range(5)], kind="time_of_day"))
        assert sorted(g.source_ids[0] for g in list_time_groups(workspace_id=WS, source_registry=registry)) == ["A", "T"]

    def test_a_group_of_mixed_bases_is_refused_defensively(self):
        absolute, tod = make_active("A", grid(0, 5)), make_active("T", [10**13 + i * MS for i in range(5)], kind="time_of_day")
        forged = TimeGroup(group_id="A", time_reference_type="recorded_absolute", origin_source_id="A", source_ids=["A", "T"])
        result = evaluate_group(WS, forged, {"A": absolute, "T": tod}, ("A", "T"))
        assert result.status == STATUS_REFUSED and (REFUSAL_MIXED_BASES, "T") in codes(result)


def bridge_group(bridge_keys=None, bridge_kwargs=None, a_kwargs=None, c_kwargs=None):
    """A (0..9 ms) and C (20..29 ms) do not overlap; BRIDGE (5..24 ms) overlaps both, so all three form ONE authoritative group (origin A)."""
    bridge = make_active("BRIDGE", bridge_keys if bridge_keys is not None else grid(5, 20), **(bridge_kwargs or {}))
    return registry_of(make_active("A", grid(0, 10), **(a_kwargs or {})), bridge, make_active("C", grid(20, 10), **(c_kwargs or {})))


class TestGateOneEveryMemberTiming:
    def test_a_valid_inactive_bridge_establishes_the_group_and_contributes_no_rows(self):
        registry = bridge_group()
        assert [g.source_ids for g in list_time_groups(workspace_id=WS, source_registry=registry)] == [["A", "BRIDGE", "C"]]
        result = run(registry, "A", ["A", "C"])
        assert result.status == STATUS_ELIGIBLE and result.refusals == () and result.participant_ids == ("A", "C")
        assert not result.members["BRIDGE"].participating and result.members["C"].offset_ns == 20 * MS

    def test_an_inactive_bridge_with_a_fallback_anchor_refuses_the_whole_group_and_removes_nobody(self):
        registry = bridge_group(bridge_kwargs=dict(basis=TimeBasis.UNKNOWN, naive_start=True, provenance=ben5k(CORRUPT_DATE),
                                                   interpretation=TimeReferenceInterpretation(0, datetime(2026, 1, 1, tzinfo=timezone.utc))))
        result = run(registry, "A", ["A", "C"])
        assert result.status == STATUS_REFUSED and codes(result) == [(REFUSAL_ANCHOR, "BRIDGE")]
        refusal = result.refusals[0]
        assert refusal.gate == GATE_TIMING and refusal.reason == "importer_fallback_timestamp" and "inactive" in refusal.message
        assert result.group.source_ids == ["A", "BRIDGE", "C"]                          # membership untouched; no replacement group computed

    def test_an_inactive_member_with_duplicate_keys_is_still_a_valid_member(self):
        dup = grid(5, 20)
        dup[7] = dup[6]
        result = run(bridge_group(bridge_keys=dup), "A", ["A", "C"])
        assert result.status == STATUS_ELIGIBLE and result.refusals == ()

    def test_activating_that_member_applies_the_complete_integrity_checks(self):
        dup = grid(5, 20)
        dup[7] = dup[6]
        result = run(bridge_group(bridge_keys=dup), "A", ["A", "BRIDGE"])
        assert result.status == STATUS_REFUSED and codes(result) == [(REFUSAL_DUPLICATE_KEYS, "BRIDGE")] and result.refusals[0].gate == GATE_INTEGRITY

    def test_an_inactive_member_with_a_non_finite_interior_sample_is_still_a_valid_bridge(self):
        """C-1 (DEC-221 Amendment 11): its coverage endpoints are finite, so its timing relationship is established; its unused sample axis is not read."""
        registry = bridge_group(bridge_kwargs=dict(elapsed=np.array([0.0, 0.001, np.nan] + [0.002 + i * 0.001 for i in range(17)])))
        result = run(registry, "A", ["A", "C"])
        assert result.status == STATUS_ELIGIBLE and result.refusals == ()

    @pytest.mark.parametrize("start, end", [(0.0, float("nan")), (float("nan"), 0.02), (0.02, 0.0), (0.0, float("inf"))])
    def test_a_member_whose_coverage_endpoints_cannot_establish_coverage_refuses_the_group(self, start, end):
        """Forged metadata (the shared derivation would raise on NaN before S5 is reached): the gate itself refuses, participating or not."""
        for participating in (False, True):
            bridge = make_active("BRIDGE", grid(5, 20))
            bridge.metadata.elapsed_start_seconds, bridge.metadata.elapsed_end_seconds = start, end
            actives = {"A": make_active("A", grid(0, 10)), "BRIDGE": bridge, "C": make_active("C", grid(20, 10))}
            group = TimeGroup(group_id="A", time_reference_type="recorded_absolute", origin_source_id="A", source_ids=["A", "BRIDGE", "C"])
            chosen = ("A", "BRIDGE") if participating else ("A", "C")
            result = evaluate_group(WS, group, actives, chosen)
            assert result.status == STATUS_REFUSED and (REFUSAL_TIMING_COVERAGE, "BRIDGE") in codes(result)
            assert next(r for r in result.refusals if r.code == REFUSAL_TIMING_COVERAGE).gate == GATE_TIMING

    def test_an_inactive_member_whose_axis_is_longer_than_the_transport_range_is_a_valid_bridge(self):
        result = run(bridge_group(bridge_keys=[BASE + 5 * MS, BASE + 110 * 86_400 * 10**9]), "A", ["A", "C"])
        assert result.status == STATUS_ELIGIBLE

    def test_activating_such_a_member_applies_gate_two_in_full(self):
        registry = bridge_group(bridge_keys=[BASE + 5 * MS, BASE + 110 * 86_400 * 10**9])
        result = run(registry, "A", ["A", "BRIDGE"])
        assert result.status == STATUS_REFUSED and (REFUSAL_UNSUPPORTED_AXIS, "BRIDGE") in codes(result)

    def test_a_participant_with_a_fallback_anchor_is_refused_by_gate_one_only(self):
        registry = registry_of(make_active("A", grid(0, 10)), ben5k_active("T", grid(5, 10), CORRUPT_DATE))
        result = run(registry, "A", ["A", "T"])
        assert codes(result) == [(REFUSAL_ANCHOR, "T")] and result.refusals[0].gate == GATE_TIMING

    def test_gate_one_and_gate_two_failures_are_both_reported(self):
        dup = grid(5, 10)
        dup[3] = dup[2]
        registry = registry_of(make_active("A", grid(0, 10)), ben5k_active("T", dup, CORRUPT_DATE))
        assert codes(run(registry, "A", ["A", "T"])) == sorted([(REFUSAL_ANCHOR, "T"), (REFUSAL_DUPLICATE_KEYS, "T")])


class TestGateTwoParticipantIntegrity:
    def test_duplicate_keys_refuse_the_group(self):
        dup = grid(0, 10)
        dup[4] = dup[3]
        result = run(registry_of(make_active("A", grid(0, 10)), make_active("B", dup)), "A", ["A", "B"])
        assert result.status == STATUS_REFUSED and codes(result) == [(REFUSAL_DUPLICATE_KEYS, "B")]

    def test_a_non_monotonic_axis_with_non_adjacent_repeats_reports_both_codes(self):
        keys = grid(0, 4)
        result = run(registry_of(make_active("A", grid(0, 10)), make_active("B", keys, elapsed=np.array([0.001, 0.003, 0.002, 0.001]))), "A", ["A", "B"])
        assert codes(result) == [(REFUSAL_DUPLICATE_KEYS, "B"), (REFUSAL_NON_MONOTONIC, "B")]

    def test_a_non_monotonic_axis_without_repeats_reports_only_that(self):
        result = run(registry_of(make_active("A", grid(0, 10)), make_active("B", grid(0, 4), elapsed=np.array([0.001, 0.003, 0.002, 0.004]))), "A", ["A", "B"])
        assert codes(result) == [(REFUSAL_NON_MONOTONIC, "B")]

    def test_a_non_finite_participant_axis_is_unsupported(self):
        result = run(registry_of(make_active("A", grid(0, 10)), make_active("B", grid(0, 4), elapsed=np.array([0.0, np.inf, 0.002, 0.003]))), "A", ["A", "B"])
        assert (REFUSAL_UNSUPPORTED_AXIS, "B") in codes(result)

    def test_an_axis_longer_than_the_transportable_range_is_unsupported(self):
        long = [BASE, BASE + 10**16]
        result = run(registry_of(make_active("A", grid(0, 10)), make_active("B", long)), "A", ["A", "B"])
        assert (REFUSAL_UNSUPPORTED_AXIS, "B") in codes(result)

    def test_an_offset_beyond_the_safe_integer_range_is_refused_without_a_shift(self):
        days = 110 * 86_400 * 10**9
        a = make_active("A", [BASE + i * 10**9 for i in range(3)])
        b = make_active("B", [BASE + days + i for i in range(2)])
        bridge = make_active("BR", [BASE + k * 86_400 * 10**9 for k in range(0, 111)])
        result = run(registry_of(a, b, bridge), "A", ["A", "B"])
        assert (REFUSAL_SPAN, "B") in codes(result) and result.members["B"].offset_ns == days

    def test_missing_coincidence_is_not_a_refusal(self):
        result = run(registry_of(make_active("A", grid(0, 10)), make_active("B", [BASE + 1_500_000 + i * 2 * MS for i in range(5)])), "A", ["A", "B"])
        assert result.status == STATUS_ELIGIBLE

    def test_fewer_than_two_participants_is_an_ordinary_table(self):
        result = run(registry_of(make_active("A", grid(0, 10)), make_active("B", grid(5, 10))), "A", ["A"])
        assert result.status == STATUS_SINGLE_PARTICIPANT and result.refusals == ()

    def test_sub_microsecond_near_misses_are_not_coincident_and_do_not_refuse(self):
        result = run(registry_of(make_active("A", grid(0, 10)), make_active("B", [k + 1 for k in grid(0, 10)])), "A", ["A", "B"])
        assert result.status == STATUS_ELIGIBLE


class TestTimeOfDay:
    def tod(self, source_id, start_ns, n=10, step_ns=MS, **kw):
        return make_active(source_id, [start_ns + i * step_ns for i in range(n)], kind="time_of_day", **kw)

    def test_time_of_day_recordings_group_and_synchronise_without_a_date(self):
        registry = registry_of(self.tod("A", 3600 * 10**9), self.tod("B", 3600 * 10**9 + 4 * MS))
        result = run(registry, "A", ["A", "B"])
        assert result.kind == "time_of_day" and result.status == STATUS_ELIGIBLE and result.origin_epoch_s is None
        assert result.origin_time_of_day_ns == 3600 * 10**9 and result.members["B"].offset_ns == 4 * MS

    def test_a_clock_only_axis_that_wraps_a_day_is_refused_for_both_reasons(self):
        wrapped = np.concatenate([np.arange(0, 3 * 3600, 600, dtype=np.float64) + 82_800.0 - 82_800.0 for _ in range(1)])
        keys = [82_800 * 10**9 + int(t * 1e9) for t in wrapped]
        wrap = make_active("B", keys, kind="time_of_day", elapsed=np.array([0.0, 7200.0, 3600.0, 0.0]))
        result = run(registry_of(self.tod("A", 82_800 * 10**9, n=4, step_ns=1800 * 10**9), wrap), "A", ["A", "B"])
        assert (REFUSAL_NON_MONOTONIC, "B") in codes(result) and (REFUSAL_DUPLICATE_KEYS, "B") in codes(result)

    def test_a_time_of_day_member_with_a_fallback_anchor_refuses_the_group(self):
        registry = registry_of(self.tod("A", 3600 * 10**9), self.tod("B", 3600 * 10**9 + 4 * MS, provenance={
            "source_format": "csv", "time_family": "partial", "time_provenance": "reconstructed", "reconstructed": True, "time_interval_seconds": 0.001}))
        assert (REFUSAL_ANCHOR, "B") in codes(run(registry, "A", ["A", "B"]))


class TestTheInterimProvenanceGuard:
    def anchor(self, provenance, **kw):
        return assess_anchor(make_active("X", grid(0, 5), provenance=provenance, **kw))

    def test_comtrade_has_no_provenance_and_is_eligible_with_the_gap_reported(self):
        verdict = self.anchor(None)
        assert verdict.ok and "comtrade_has_no_timestamp_provenance" in verdict.gaps

    def test_ben_subben_is_eligible_unless_its_trigger_fraction_was_undecodable(self):
        assert self.anchor({"source_format": "BEN", "layout_family": "BEN32 SubBen", "diagnostics": []}).ok
        degraded = self.anchor({"source_format": "BEN", "layout_family": "BEN32 SubBen", "diagnostics": [{"code": "trigger_fraction_undecodable"}]})
        assert not degraded.ok and degraded.reason == "anchor_sub_second_dropped"

    @pytest.mark.parametrize("raw, ok, reason", [
        (GOOD_TRIGGER, True, None),
        (GENUINE_1970, True, None),                                   # a genuine 1970 trigger is valid: 1970-01-01 is never blacklisted
        (CORRUPT_DATE, False, "importer_fallback_timestamp"),
        (BAD_FRACTION, False, "anchor_sub_second_dropped"),
        (None, False, "timestamp_provenance_not_established"),       # the original bytes are not retained
    ])
    def test_ben5k_trigger_bytes_are_validated_with_the_ben_decoder(self, raw, ok, reason):
        verdict = self.anchor(ben5k(raw))
        assert (verdict.ok, verdict.reason) == (ok, reason)

    def test_unreadable_ben5k_bytes_fail_closed(self):
        provenance = ben5k(None)
        provenance["trigger_timestamp_raw"] = "zz"
        assert self.anchor(provenance).reason == "timestamp_provenance_not_established"
        provenance["trigger_timestamp_raw"] = GOOD_TRIGGER[:4].hex(" ")
        assert self.anchor(provenance).reason == "timestamp_provenance_not_established"

    def test_the_decoder_is_the_ben_parsers_own(self):
        assert ben5k_trigger_is_valid(GOOD_TRIGGER.hex(" ")) == (True, True) and ben5k_trigger_is_valid(CORRUPT_DATE.hex(" ")) == (False, False)
        assert ben5k_trigger_is_valid(BAD_FRACTION.hex(" ")) == (True, False)

    def test_assigning_a_timezone_does_not_repair_an_invalid_ben5k_date(self):
        for offset in (0, 480, -300):
            shifted = BASE - offset * 60 * 10**9                           # the instant the interpretation gives the clock digits
            registry = registry_of(make_active("A", grid(0, 10, base=shifted)), ben5k_active("T", grid(5, 10), CORRUPT_DATE, offset_minutes=offset))
            result = run(registry, "A", ["A", "T"])
            assert result.group.source_ids == ["A", "T"]
            assert result.status == STATUS_REFUSED and (REFUSAL_ANCHOR, "T") in codes(result)

    def test_two_unrelated_corrupt_date_recordings_are_not_synchronised(self):
        registry = registry_of(ben5k_active("T1", grid(0, 10), CORRUPT_DATE), ben5k_active("T2", grid(5, 10), CORRUPT_DATE))
        result = run(registry, "T1", ["T1", "T2"])
        assert result.status == STATUS_REFUSED and codes(result) == [(REFUSAL_ANCHOR, "T1"), (REFUSAL_ANCHOR, "T2")]

    def test_a_valid_ben5k_recording_with_an_explicit_interpretation_is_eligible(self):
        registry = registry_of(make_active("A", grid(0, 10)), ben5k_active("T", grid(5, 10), GOOD_TRIGGER))
        assert run(registry, "A", ["A", "T"]).status == STATUS_ELIGIBLE

    @pytest.mark.parametrize("provenance, ok, reason", [
        ({"source_format": "csv", "time_family": "absolute", "time_provenance": "native", "reconstructed": False, "time_interval_seconds": None}, True, None),
        ({"source_format": "csv", "time_family": "absolute", "time_provenance": "user_specified", "reconstructed": False, "time_interval_seconds": None}, True, None),
        ({"source_format": "csv", "time_family": "absolute", "time_provenance": "reconstructed", "reconstructed": True, "time_interval_seconds": 0.0002}, False, "reconstructed_timestamp_axis"),
        # the flag gap: a USER-SUPPLIED interval spreads repeated stamps while `reconstructed` stays False -> fail closed on the interval itself
        ({"source_format": "csv", "time_family": "absolute", "time_provenance": "user_specified", "reconstructed": False, "time_interval_seconds": 0.0002}, False, "reconstructed_timestamp_axis"),
        ({"source_format": "xlsx", "time_family": "partial", "time_provenance": "native", "reconstructed": False, "time_interval_seconds": 0.001}, False, "reconstructed_timestamp_axis"),
        ({"source_format": "csv", "time_family": "sample_index", "time_provenance": "index_only", "reconstructed": False, "time_interval_seconds": None}, False, "reconstructed_timestamp_axis"),
        ({"source_format": "xlsx", "time_family": "absolute", "time_provenance": "native", "reconstructed": False, "time_interval_seconds": None}, True, None),
        ({"source_format": "mystery"}, False, "timestamp_provenance_not_established"),
    ])
    def test_csv_and_excel_provenance_never_trusts_the_reconstructed_flag_alone(self, provenance, ok, reason):
        verdict = self.anchor(provenance)
        assert (verdict.ok, verdict.reason) == (ok, reason)
        if provenance.get("time_interval_seconds") and provenance.get("time_provenance") == "user_specified":
            assert "reconstructed_flag_false_when_user_interval_given" in verdict.gaps

    def test_an_excel_recording_with_millisecond_resolution_is_eligible_and_reports_its_own_resolution(self):
        excel = {"source_format": "xlsx", "time_family": "absolute", "time_provenance": "native", "reconstructed": False, "time_interval_seconds": None}
        a = make_active("A", grid(0, 10))
        x = make_active("X", [BASE + 3 * MS + i * 5 * MS for i in range(10)], provenance=excel)
        result = run(registry_of(a, x), "A", ["A", "X"])
        assert result.status == STATUS_ELIGIBLE and "excel_numeric_date_resolution_not_recorded" in assess_anchor(x).gaps
        assert result.members["X"].info.profile.fraction_digits_exact == 3             # never presented as finer than it is

    def test_excel_duplicate_canonical_keys_are_refused_like_any_other(self):
        excel = {"source_format": "xlsx", "time_family": "absolute", "time_provenance": "native", "reconstructed": False, "time_interval_seconds": None}
        dup = [BASE + i * MS for i in (0, 1, 1, 2)]
        result = run(registry_of(make_active("A", grid(0, 10)), make_active("X", dup, provenance=excel)), "A", ["A", "X"])
        assert codes(result) == [(REFUSAL_DUPLICATE_KEYS, "X")]


class TestTokens:
    def test_tokens_separate_membership_participants_and_timing_and_ignore_column_order(self):
        registry = registry_of(make_active("A", grid(0, 10)), make_active("B", grid(5, 10)))
        first, reordered = run(registry, "A", ["A", "B"]), run(registry, "A", ["B", "A"])
        assert first.tokens == reordered.tokens                                          # column order is not part of any token
        only_a = run(registry, "A", ["A"])
        assert only_a.tokens.membership == first.tokens.membership and only_a.tokens.timing == first.tokens.timing
        assert only_a.tokens.participants != first.tokens.participants and only_a.tokens.revision != first.tokens.revision

    def test_a_new_member_changes_membership_and_a_new_interpretation_changes_timing(self):
        a, b = make_active("A", grid(0, 10)), make_active("B", grid(5, 10))
        before = run(registry_of(a, b), "A", ["A", "B"]).tokens
        with_c = run(registry_of(a, b, make_active("C", grid(8, 10))), "A", ["A", "B"]).tokens
        assert with_c.membership != before.membership and with_c.participants == before.participants
        assert with_c.timing != before.timing                                           # the member set is part of the timing signature too
        b2 = replace(b.metadata, time_reference_revision=7)
        after = run(registry_of(a, type(b)(metadata=b2, record=b.record)), "A", ["A", "B"]).tokens
        assert after.timing != before.timing and after.participants != before.participants and after.membership == before.membership

    def test_the_page_session_is_part_of_every_token(self):
        registry = registry_of(make_active("A", grid(0, 10)), make_active("B", grid(5, 10)))
        token = page_session_id.set("page-1")
        try:
            one = run(registry, "A", ["A", "B"]).tokens
        finally:
            page_session_id.reset(token)
        token = page_session_id.set("page-2")
        try:
            two = run(registry, "A", ["A", "B"]).tokens
        finally:
            page_session_id.reset(token)
        assert one.membership != two.membership and one.participants != two.participants and one.timing != two.timing and one.revision != two.revision

    def test_a_group_origin_change_changes_the_participant_token(self):
        a, b = make_active("A", grid(0, 10)), make_active("B", grid(5, 10))
        before = run(registry_of(a, b), "A", ["A", "B"])
        earlier = make_active("E", grid(-5, 8))                                       # starts earlier, overlaps A: E becomes the origin
        after = run(registry_of(a, b, earlier), "E", ["A", "B"])
        assert after.group.group_id == "E" and before.group.group_id == "A"
        assert after.tokens.participants != before.tokens.participants
        assert after.members["A"].offset_ns == 5 * MS and before.members["A"].offset_ns == 0


class TestInactiveMemberChanges:
    def test_a_timing_change_of_an_inactive_bridge_changes_only_the_timing_token(self):
        registry = bridge_group()
        before = run(registry, "A", ["A", "C"])
        bridge = registry.get(WS, "BRIDGE")
        registry.add(type(bridge)(metadata=replace(bridge.metadata, time_reference_revision=3), record=bridge.record))
        after = run(registry, "A", ["A", "C"])
        assert after.tokens.timing != before.tokens.timing and after.tokens.revision != before.tokens.revision
        assert after.tokens.participants == before.tokens.participants and after.tokens.membership == before.tokens.membership      # the union index is still valid

    def test_removing_the_inactive_bridge_splits_the_group_and_its_membership_changes(self):
        registry = bridge_group()
        assert run(registry, "A", ["A", "C"]).status == STATUS_ELIGIBLE
        registry.remove(WS, "BRIDGE")
        with pytest.raises(TableGroupParticipantInvalidError):
            run(registry, "A", ["A", "C"])                             # C is no longer in A's group

    def test_an_inactive_member_becoming_a_participant_changes_the_participant_token(self):
        registry = bridge_group()
        assert run(registry, "A", ["A", "C"]).tokens.participants != run(registry, "A", ["A", "BRIDGE", "C"]).tokens.participants

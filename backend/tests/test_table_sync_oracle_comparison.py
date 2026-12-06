"""S5a-1: the PRODUCTION synchronisation engine against the independent S5a-0 reference (Oracle B, the brute-force union and the dense O1 reference).

Two categories are kept apart (S5a-0 section 13):

  1. source -> canonical : what an importer retains of a recording's time (Oracle A). Known importer limits live there and are NOT union-engine defects.
  2. canonical -> production : given the SAME canonical keys, does the production engine produce exactly the union the policies demand? This file is
     category 2 and must show ZERO unexplained discrepancies. To keep the categories apart, every member's keys are first PROVEN equal to the production
     S3 / S4 canonical authority (`production_bridge.production_keys`); Oracle B is then fed those keys, never the source truth.

Every comparison is exact: statuses, refusal codes and recordings, union keys, row count and order, per-participant native indices, missing-cell placement,
row identities, window boundaries, inclusive ranges, nearest rows and determinism under input reordering. A failure names the seed.
"""

from __future__ import annotations

import os
import random
from datetime import datetime, timezone

import numpy as np
import pytest

from app.config import TableSyncLimits
from app.domain.source_timezone import TimeBasis
from app.domain.time_reference import TimeReferenceInterpretation
from app.services.synchronization_service import list_time_groups
from app.services.table_data_service import TIME_KIND_ABSOLUTE
from app.services.table_sync_cache import TableSyncRuntime
from app.services.table_sync_eligibility import STATUS_ELIGIBLE, STATUS_REFUSED, STATUS_SINGLE_PARTICIPANT
from app.services.table_sync_service import (
    SyncColumnRequest,
    evaluate,
    fetch_window,
    read_timeline,
    resolve_nearest,
    resolve_range,
)
from app.services.table_time_service import TableTimeSpec
from app.services.workspace_registry import WorkspaceRegistry
from table_s5_oracle import benchmark, canonical, oracle_b, scenario
from table_s5_oracle.oracle_b import Member
from table_s5_oracle.production_bridge import make_active, production_keys

WS = "ws"
UNSUPPORTED_ELAPSED_S = 1e7          # 10^7 s x 1e9 = 1e16 ns: more than the 2**53 - 1 ns a JavaScript number holds exactly
BAD_DATE = bytes((126, 13, 40, 2, 5, 0, 12, 34, 56))
SEEDS = range(0, int(os.environ.get("TABLE_S5_PROPERTY_SEEDS", "300")))
STATUS_OF = {oracle_b.STATUS_SYNCHRONISED: STATUS_ELIGIBLE, oracle_b.STATUS_REFUSED: STATUS_REFUSED, oracle_b.STATUS_SINGLE_PARTICIPANT: STATUS_SINGLE_PARTICIPANT}
RUNTIME_LIMITS = TableSyncLimits(cache_mb=256, max_entry_mb=128, workspace_quota_percent=100, transient_budget_mb=512, queue_timeout_s=30)


def build_active(member: Member, values: list[float] | None = None):
    """A production recording whose canonical keys are exactly `member.keys`, with the defect the member's flags describe."""
    n = len(member.keys)
    analog = {"VA": np.array(values if values is not None else np.arange(n, dtype=np.float64), dtype=np.float64)}
    kwargs: dict = {}
    if not member.anchor_ok:
        kwargs = dict(basis=TimeBasis.UNKNOWN, naive_start=True, provenance={
            "source_format": "BEN", "layout_family": "BEN32 BEN5K Legacy", "record_class": "BEN32 BEN5K Legacy", "diagnostics": [],
            "trigger_timestamp_raw": BAD_DATE.hex(" ")}, interpretation=TimeReferenceInterpretation(0, datetime(2026, 1, 1, tzinfo=timezone.utc)))
    active = make_active(member.member_id, member.keys, kind=member.kind, analog=analog, **kwargs)
    if not member.axis_supported:
        frame = active.record.waveform_data.copy()
        frame.loc[frame.index[-1], "time"] = UNSUPPORTED_ELAPSED_S
        active.record.waveform_data = frame
        active.metadata.elapsed_end_seconds = UNSUPPORTED_ELAPSED_S
    return active


def keys_agree_with_the_production_authority(member: Member, active) -> bool:
    """Category separation: the member's keys ARE what the production S3 / S4 key authority composes for the recording we built from them."""
    return tuple(production_keys(active)) == tuple(member.keys)


class Harness:
    def __init__(self) -> None:
        self.registry = WorkspaceRegistry()
        self.runtime = TableSyncRuntime(RUNTIME_LIMITS)

    def load(self, members: list[Member], values: dict[str, list[float]] | None = None) -> dict:
        actives = {}
        for member in members:
            actives[member.member_id] = build_active(member, (values or {}).get(member.member_id))
            self.registry.add(actives[member.member_id])
        return actives

    def evaluation(self, members: list[Member], order: list[str] | None = None):
        groups = list_time_groups(workspace_id=WS, source_registry=self.registry)
        by_member = {sid: g for g in groups for sid in g.source_ids}
        if len({by_member[m.member_id].group_id for m in members}) != 1:
            return None
        group_id = by_member[members[0].member_id].group_id
        participants = order or [m.member_id for m in members if m.active]
        return evaluate(WS, group_id, participants, self.registry, self.runtime.limits)

    def whole_union(self, evaluation, columns: list[SyncColumnRequest]):
        timeline = read_timeline(evaluation, self.runtime)
        keys, native, values = [], {sid: [] for sid in evaluation.participant_ids}, {c.source_id: [] for c in columns}
        offset = 0
        while offset < timeline.rows:
            page = fetch_window(evaluation, self.runtime, columns=columns, offset=offset, limit=2000, include_row_ids=False)
            keys.extend(page.elapsed_ns)
            for sid in evaluation.participant_ids:
                native[sid].extend(page.native_indices[sid])
            for column in page.columns:
                values[column.source_id].extend(column.values)
            offset += page.returned_row_count
        return timeline, keys, native, values


NS_PER_DAY = 86_400 * 10**9


def spec_for(key: int, kind: str = "absolute") -> TableTimeSpec:
    """A time in the group's own basis: an absolute instant, or (time of day) the clock reading of an unwrapped key -- never a date."""
    if kind == "time_of_day":
        return TableTimeSpec(kind="time_of_day", time_of_day_ns=key % NS_PER_DAY)
    epoch, frac = divmod(key, 10**9)
    return TableTimeSpec(kind="absolute", epoch_s=epoch, frac_ns=frac)


def compare(members: list[Member], *, label: str, values: dict[str, list[float]] | None = None, rng: random.Random | None = None, deep: bool = True) -> str:
    """Run production and Oracle B on the same canonical keys and assert exact agreement. Returns the status compared (or 'skipped' when the members
    do not form one authoritative group, which the group derivation, not the union, decides)."""
    harness = Harness()
    actives = harness.load(members, values)
    for member in members:
        if member.axis_supported:
            assert keys_agree_with_the_production_authority(member, actives[member.member_id]), f"{label}: {member.member_id} keys are not the S3/S4 key authority"
    evaluation = harness.evaluation(members)
    if evaluation is None:
        return "skipped"
    expected = oracle_b.synchronise(members)
    wanted = {(r.code, r.member_id) for r in expected.refusals}
    # Oracle B (S5a-0) did not model that an INACTIVE member whose axis cannot be carried has no establishable timing coverage; DEC-221 Amendment 9
    # (U-1, "cannot establish trustworthy timing coverage") makes that a Gate 1 refusal. The extra expected reason is derived from the member flags alone.
    if expected.status != oracle_b.STATUS_SINGLE_PARTICIPANT:
        wanted |= {("timing_coverage_not_established", m.member_id) for m in members if not m.active and not m.axis_supported}
    expected_status = STATUS_REFUSED if wanted else STATUS_OF[expected.status]
    assert evaluation.status == expected_status, f"{label}: status {evaluation.status} != expected {expected_status} (oracle {expected.status})"
    produced = {(r.code, r.source_id) for r in evaluation.refusals}
    assert produced == wanted, f"{label}: refusals {sorted(produced)} != {sorted(wanted)}"
    if evaluation.status != STATUS_ELIGIBLE:
        for member in members:                                       # a refused group leaves every native sample available
            assert actives[member.member_id].record.waveform_data.shape[0] == len(member.keys)
        return evaluation.status
    columns = [SyncColumnRequest(sid, "analog", "VA") for sid in evaluation.participant_ids]
    timeline, keys, native, got_values = harness.whole_union(evaluation, columns)
    origin_ns = evaluation.origin_ns
    assert timeline.rows == len(expected.rows) == len(keys), f"{label}: row count"
    assert [origin_ns + k for k in keys] == [row.key for row in expected.rows], f"{label}: union keys / order"
    for column, sid in enumerate(evaluation.participant_ids):
        assert native[sid] == [row.cells[column] for row in expected.rows], f"{label}: native indices of {sid}"
    for column, sid in enumerate(evaluation.participant_ids):           # values: present where the oracle has a cell, missing otherwise, never moved
        member = next(m for m in members if m.member_id == sid)
        source = (values or {}).get(sid, list(range(len(member.keys))))
        assert got_values[sid] == [None if row.cells[column] is None else float(source[row.cells[column]]) for row in expected.rows], f"{label}: values of {sid}"
    assert evaluation.participant_ids == expected.participants
    if not deep:
        return STATUS_ELIGIBLE
    rng = rng or random.Random(0)
    union_keys = [row.key for row in expected.rows]
    page = fetch_window(evaluation, harness.runtime, columns=columns, offset=0, limit=2000, include_row_ids=True)
    assert page.row_ids == [oracle_b.SyncResult.row_id(row.key, evaluation.kind) for row in expected.rows[:2000]], f"{label}: row identities"
    for _ in range(6):                                                    # window boundaries
        offset = rng.randrange(0, len(union_keys) + 3)
        limit = rng.randrange(1, 40)
        window = fetch_window(evaluation, harness.runtime, columns=columns, offset=offset, limit=limit)
        assert [origin_ns + k for k in window.elapsed_ns] == [row.key for row in expected.window(offset, limit)], f"{label}: window({offset},{limit})"
        for column, sid in enumerate(evaluation.participant_ids):
            assert window.native_indices[sid] == [row.cells[column] for row in expected.window(offset, limit)]
    def inside(key: int) -> int:                                          # a clock reading outside the coverage is a refusal (S4), so a time-of-day query stays inside
        return key if evaluation.kind == TIME_KIND_ABSOLUTE else min(max(key, union_keys[0]), union_keys[-1])
    for _ in range(8):                                                    # inclusive ranges and nearest rows, in the group's own basis
        lower = inside(rng.choice(union_keys) + rng.choice((-3, -1, 0, 1, 3)))
        upper = inside(lower + rng.choice((0, 1, 400_000, 3_000_000, 10**10)))
        got = resolve_range(evaluation, harness.runtime, start=spec_for(lower, evaluation.kind), end=spec_for(upper, evaluation.kind))
        assert (got.row_start, got.row_end) == expected.range_rows(lower, upper), f"{label}: range [{lower},{upper}]"
        target = inside(rng.choice(union_keys) + rng.choice((-2, -1, 0, 0, 1, 2, 123_456)))
        start = rng.randrange(0, len(union_keys))
        end = rng.randrange(start, len(union_keys) + 1)
        want = expected.nearest(target, start, end)
        near = resolve_nearest(evaluation, harness.runtime, target=spec_for(target, evaluation.kind), row_start=start, row_end=end)
        assert near.status == want["status"], f"{label}: nearest({target},{start},{end})"
        if near.status == "found":
            assert (near.row, origin_ns + near.key_ns) == (want["row"], want["key"]), f"{label}: nearest({target},{start},{end})"
    shuffled = list(evaluation.participant_ids)                           # input order changes only the column order, never the rows or the correspondence
    rng.shuffle(shuffled)
    other = harness.evaluation(members, order=shuffled)
    _, other_keys, other_native, _ = harness.whole_union(other, [SyncColumnRequest(sid, "analog", "VA") for sid in shuffled])
    assert other_keys == keys and {sid: other_native[sid] for sid in shuffled} == native, f"{label}: input-order independence"
    return STATUS_ELIGIBLE


class TestRandomisedScenarios:
    @pytest.mark.parametrize("seed", SEEDS)
    def test_clean_groups_agree_with_oracle_b_everywhere(self, seed):
        built = scenario.build(seed, inject=None)
        outcome = compare(built.members, label=f"seed {seed}", values=built.values, rng=random.Random(seed))
        if outcome == "skipped":
            pytest.skip("the members do not form one authoritative group")

    @pytest.mark.parametrize("seed", range(1000, 1000 + int(os.environ.get("TABLE_S5_INJECTED_SEEDS", "150"))))
    def test_groups_with_injected_defects_are_refused_with_the_same_reasons(self, seed):
        built = scenario.build(seed, inject="random")
        outcome = compare(built.members, label=f"seed {seed}", values=built.values, rng=random.Random(seed))
        if outcome == "skipped":
            pytest.skip("the members do not form one authoritative group")

    def test_enough_random_seeds_formed_one_group_to_mean_something(self):
        formed = sum(1 for seed in range(0, 120) if compare(scenario.build(seed, inject=None).members, label=f"seed {seed}", deep=False) != "skipped")
        assert formed >= 60, formed


def grid(member_id: str, n: int, step_ns: int, start_ns: int = 0, base: int = canonical.absolute_key(1_772_791_500, 123_456_000, 0.0), **kw) -> Member:
    return Member(member_id, tuple(base + start_ns + i * step_ns for i in range(n)), **kw)


class TestDeterministicShapes:
    CASES = {
        "identical axes": lambda: [grid("a", 20, 1_000_000), grid("b", 20, 1_000_000)],
        "5 kHz and 1 kHz, partial coincidence, different durations": lambda: [grid("a", 100, 200_000), grid("b", 25, 1_000_000, 1_000_000)],
        "non-coincident pair": lambda: [grid("a", 30, 1_000_000), grid("b", 30, 1_000_000, 500_000)],
        "three recordings share one instant": lambda: [grid("a", 10, 1_000_000), grid("b", 10, 1_000_000, 3_000_000), grid("c", 10, 1_000_000, 3_000_000, columns=("x", "y"))],
        "1 ns, 100 ns and 1 us near misses": lambda: [grid("a", 12, 1_000_000), grid("b", 12, 1_000_000, 1), grid("c", 12, 1_000_000, 100), grid("d", 12, 1_000_000, 1000)],
        "4800 Hz non-integer interval": lambda: [Member("a", tuple(canonical.absolute_key(1_772_791_500, 123_456_000, k / 4800.0) for k in range(200))), grid("b", 50, 1_000_000)],
        "mixed rates 1200 / 4096 / 9600": lambda: [Member(m, tuple(canonical.absolute_key(1_772_791_500, 0, k / r) for k in range(120)))
                                                    for m, r in (("a", 1200.0), ("b", 4096.0), ("c", 9600.0))],
        "negative native offsets": lambda: [grid("a", 10, 1_000_000, -5_000_000), grid("b", 10, 1_000_000, -2_000_000)],
        "pre-1970 instants": lambda: [grid("a", 10, 1_000_000, base=-86_400 * 10**9), grid("b", 10, 1_000_000, 4_000_000, base=-86_400 * 10**9)],
        "far-future instants": lambda: [grid("a", 10, 1_000_000, base=4_102_444_800 * 10**9), grid("b", 10, 1_000_000, 2_000_000, base=4_102_444_800 * 10**9)],
        "crosses midnight UTC": lambda: [grid("a", 10, 1_000_000, base=1_772_841_600 * 10**9 - 5_000_000), grid("b", 10, 1_000_000, 1_000_000, base=1_772_841_600 * 10**9 - 5_000_000)],
        "different lengths": lambda: [grid("a", 500, 1_000_000), grid("b", 7, 1_000_000, 400_000_000)],
        "an inactive bridge": lambda: [grid("a", 10, 1_000_000), grid("bridge", 25, 1_000_000, 5_000_000, active=False), grid("c", 10, 1_000_000, 20_000_000)],
        "an inactive member with duplicate keys": lambda: [grid("a", 10, 1_000_000), Member("dup", tuple(grid("x", 8, 1_000_000, 4_000_000).keys[:3] * 2 + grid("x", 8, 1_000_000, 4_000_000).keys[3:]), active=False),
                                                           grid("c", 10, 1_000_000, 6_000_000)],
        "a single participant": lambda: [grid("a", 10, 1_000_000), grid("b", 10, 1_000_000, 3_000_000, active=False)],
    }

    @pytest.mark.parametrize("name", list(CASES))
    def test_production_equals_oracle_b(self, name):
        members = self.CASES[name]()
        outcome = compare(members, label=name, rng=random.Random(11))
        assert outcome != "skipped", name

    def test_a_duplicate_in_a_participant_refuses_and_names_it(self):
        keys = list(grid("b", 10, 1_000_000, 2_000_000).keys)
        keys[5] = keys[4]
        assert compare([grid("a", 10, 1_000_000), Member("b", tuple(keys))], label="dup") == STATUS_REFUSED

    def test_a_disordered_participant_is_refused_not_sorted(self):
        keys = list(grid("b", 10, 1_000_000, 2_000_000).keys)
        keys[3], keys[4] = keys[4], keys[3]
        assert compare([grid("a", 10, 1_000_000), Member("b", tuple(keys))], label="disorder") == STATUS_REFUSED

    def test_a_participant_beyond_the_integer_range_is_refused(self):
        assert compare([grid("a", 10, 1_000_000), grid("b", 10, 1_000_000, 2_000_000, axis_supported=False)], label="unsupported") == STATUS_REFUSED

    def test_an_inactive_member_with_an_unsupported_axis_refuses_the_group_by_gate_one(self):
        members = [grid("a", 10, 1_000_000), grid("bridge", 20, 1_000_000, 5_000_000, active=False, axis_supported=False), grid("c", 10, 1_000_000, 8_000_000)]
        assert compare(members, label="inactive unsupported") == STATUS_REFUSED

    def test_an_invalid_anchor_refuses_whether_or_not_the_member_is_active(self):
        for active in (True, False):
            members = [grid("a", 10, 1_000_000), grid("t", 20, 1_000_000, 5_000_000, active=active, anchor_ok=False, anchor_reason="fallback"), grid("c", 10, 1_000_000, 8_000_000)]
            assert compare(members, label=f"anchor active={active}") == STATUS_REFUSED


class TestTimeOfDay:
    def tod(self, member_id, start_s, n, step_ns=1_000_000, **kw):
        return Member(member_id, tuple(int(start_s * 1e9) + i * step_ns for i in range(n)), kind="time_of_day", **kw)

    def test_clock_time_recordings_synchronise_in_the_date_neutral_frame(self):
        harness = Harness()
        members = [self.tod("a", 3600, 20), self.tod("b", 3600, 10, 2_000_000)]
        assert compare(members, label="tod") == STATUS_ELIGIBLE
        harness.load(members)
        evaluation = harness.evaluation(members)
        assert evaluation.kind == "time_of_day" and evaluation.origin_epoch_s is None
        window = fetch_window(evaluation, harness.runtime, columns=[], offset=0, limit=3, include_row_ids=True)
        assert window.row_ids[0] == f"t:{3600 * 10**9}" and all(r.startswith("t:") for r in window.row_ids)       # a row identity carries no date

    def test_a_group_crossing_midnight_keeps_the_native_unwrapped_chronology(self):
        members = [self.tod("a", 86_399.9, 300), self.tod("b", 86_399.95, 100)]
        assert compare(members, label="tod midnight") == STATUS_ELIGIBLE


class TestTheBenchmarkFixtureOnTheProductionEngine:
    @pytest.fixture(scope="class")
    def loaded(self):
        fixture = benchmark.build(1)
        harness = Harness()
        members = []
        for rid, rec in fixture.items():
            keys = tuple(benchmark.BASE_KEY + int(k) for k in rec.relative_keys)
            member = Member(rid, keys)
            members.append(member)
            harness.registry.add(make_active(rid, keys, workspace_id=WS, analog={"VA": np.array([benchmark.sample_value(rid, 0, i) for i in range(rec.rows)])}))
        return harness, members

    def test_the_pinned_counts_and_the_full_union_agree_with_oracle_b(self, loaded):
        harness, members = loaded
        evaluation = harness.evaluation(members)
        assert evaluation.status == STATUS_ELIGIBLE and len(evaluation.group.source_ids) == 7
        timeline = read_timeline(evaluation, harness.runtime)
        counts = benchmark.expected_counts(1)
        assert timeline.rows == counts["union_rows"] == benchmark.DISTINCT_KEYS == 223_883
        assert timeline.coincident_keys == counts["coincident_rows"] == 5_093
        expected = oracle_b.synchronise(members)
        assert len(expected.rows) == timeline.rows
        columns = [SyncColumnRequest("R3", "analog", "VA"), SyncColumnRequest("R7", "analog", "VA")]
        rng = random.Random(benchmark.SEED)
        for offset in [0, timeline.rows - 1, timeline.rows // 2] + [rng.randrange(0, timeline.rows) for _ in range(40)]:
            window = fetch_window(evaluation, harness.runtime, columns=columns, offset=offset, limit=200)
            rows = expected.rows[offset: offset + 200]
            assert [evaluation.origin_ns + k for k in window.elapsed_ns] == [r.key for r in rows], offset
            for position, sid in enumerate(evaluation.participant_ids):
                assert window.native_indices[sid] == [r.cells[position] for r in rows], (offset, sid)
            for column in window.columns:
                position = evaluation.participant_ids.index(column.source_id)
                assert column.values == [None if r.cells[position] is None else benchmark.sample_value(column.source_id, 0, r.cells[position]) for r in rows]

    def test_every_missing_cell_is_counted_exactly(self, loaded):
        harness, members = loaded
        evaluation = harness.evaluation(members)
        timeline = read_timeline(evaluation, harness.runtime)
        missing = 0
        offset = 0
        while offset < timeline.rows:
            page = fetch_window(evaluation, harness.runtime, columns=[SyncColumnRequest("R1", "analog", "VA")], offset=offset, limit=2000, include_native_indices=False)
            missing += sum(1 for state in page.columns[0].exceptions if state[1] == "missing")
            offset += page.returned_row_count
        assert missing == timeline.rows - 151_713                                   # R1 has a sample at 151,713 of the union rows and none at the rest

"""Table Page Redesign S5a-0 -- seeded property tests of the oracle (S5a-0 section 16).

No new dependency: scenarios come from `random.Random(seed)` through `table_s5_oracle.scenario`. The seed is in the test id, so a failure
reproduces with `pytest -k "seed-123"`; `python -c "from table_s5_oracle import scenario; print(scenario.describe(123))"` (run from
`backend/tests`) prints the scenario. `TABLE_S5_PROPERTY_SEEDS` (default 300) and `TABLE_S5_PROPERTY_SEED_START` (default 0) widen or move the range.

What is tested is the ORACLE itself (Oracle B against an independent brute-force union and the ten approved properties), so that S5a-1 can
rely on it. The future production engine is not involved and nothing here depends on it.

SYNTHETIC data only (DEC-222).
"""

from __future__ import annotations

import os
import random
from fractions import Fraction

import numpy as np
import pytest

from table_s5_oracle import canonical, oracle_b, scenario, transport, verify

from app.services.table_data_service import _elapsed_ns_array

SEEDS = int(os.environ.get("TABLE_S5_PROPERTY_SEEDS", "300"))
START = int(os.environ.get("TABLE_S5_PROPERTY_SEED_START", "0"))
SEED_RANGE = [pytest.param(s, id=f"seed-{s}") for s in range(START, START + SEEDS)]


@pytest.mark.parametrize("seed", SEED_RANGE)
def test_the_oracle_satisfies_every_approved_property_for_a_random_group(seed):
    s = scenario.build(seed, inject="random")
    result = oracle_b.synchronise(s.members, anchor_policy=s.anchor_policy)
    label = f"seed={seed} injected={s.injected}"
    assert result.status == s.expected_status(), label
    rng = random.Random(seed ^ 0x5EED)
    if result.status == oracle_b.STATUS_SYNCHRONISED:
        verify.check_all_properties(s.members, result, scenario=label, rng=rng, values=s.values)
    elif result.status == oracle_b.STATUS_REFUSED:
        verify.check_refusal(s.members, result, expected_codes=s.expected_refusal_codes(), scenario=label)
        assert all(r.member_id is not None for r in result.refusals)                         # a refusal always names the member that caused it
    else:
        assert result.rows == () and len(s.participants()) < 2


@pytest.mark.parametrize("seed", [pytest.param(s, id=f"clean-seed-{s}") for s in range(START, START + SEEDS // 2)])
def test_clean_groups_always_synchronise_and_agree_with_the_brute_force_union(seed):
    s = scenario.build(seed, inject=None)
    if len(s.participants()) < 2:
        pytest.skip("fewer than two participants")
    result = oracle_b.synchronise(s.members)
    assert result.eligible, f"seed={seed}"
    verify.check_all_properties(s.members, result, scenario=f"seed={seed}", rng=random.Random(seed), values=s.values)


def test_the_generated_scenarios_are_not_vacuous():
    """The ten properties are only worth anything if the random scenarios actually exercise them."""
    counts = {"synchronised": 0, "refused": 0, "single": 0}
    codes: set[str] = set()
    shared_rows = 0
    missing_cells = 0
    inactive_with_rows = 0
    for seed in range(START, START + SEEDS):
        s = scenario.build(seed, inject="random")
        result = oracle_b.synchronise(s.members, anchor_policy=s.anchor_policy)
        counts["synchronised" if result.eligible else "refused" if result.status == oracle_b.STATUS_REFUSED else "single"] += 1
        codes |= {r.code for r in result.refusals}
        if result.eligible:
            shared_rows += sum(1 for row in result.rows if row.cells.count(None) < len(row.cells) - 1)
            missing_cells += sum(row.cells.count(None) for row in result.rows)
        inactive_with_rows += sum(1 for m in s.members if not m.active)
    assert min(counts.values()) > 0
    assert counts["synchronised"] > SEEDS // 4
    assert codes == {oracle_b.REFUSAL_DUPLICATE_KEYS, oracle_b.REFUSAL_NON_MONOTONIC, oracle_b.REFUSAL_ANCHOR, oracle_b.REFUSAL_UNSUPPORTED_AXIS}
    assert shared_rows > 0 and missing_cells > 0 and inactive_with_rows > 0
    assert SEEDS < 100 or shared_rows > 100                                           # genuine coincidences (not just interleaving) occur across the range


def test_a_failing_seed_is_reproducible_byte_for_byte():
    assert scenario.describe(7) == scenario.describe(7)
    a, b = scenario.build(7, inject="random"), scenario.build(7, inject="random")
    assert [m.keys for m in a.members] == [m.keys for m in b.members] and a.injected == b.injected


# ---- the canonical composition, as a property --------------------------------------------------------------------------------------------
def _float_cases(rng: random.Random, n: int) -> np.ndarray:
    values = [rng.uniform(-5.0, 5.0) for _ in range(n // 4)]
    values += [rng.randint(0, 10**6) / rate for rate in (1000.0, 1200.0, 4096.0, 4800.0, 9600.0) for _ in range(n // 20)]            # grid values
    values += [k / 4096 for k in range(0, 4096, 4)]                                                                                  # exact-half products
    values += [rng.randint(-10**9, 10**9) / 1e9 for _ in range(n // 4)]                                                              # whole nanoseconds
    return np.array(values, dtype=np.float64)


def test_the_canonical_rule_equals_the_production_axis_and_the_exact_half_even_rounding_of_the_float_product():
    values = _float_cases(random.Random(SEED_FOR_FLOATS), 20_000)
    production = _elapsed_ns_array(values)
    for x, p in zip(values.tolist(), production.tolist()):
        assert canonical.elapsed_ns(x) == p                                                   # the oracle's rule is the production rule
        assert p == round(Fraction(x * 1e9))                                                  # ... and is the exact half-to-even rounding of that float product
    halves = np.array([k / 4096 for k in range(0, 4096, 4)], dtype=np.float64)
    assert all(int(v) % 2 == 0 for v, k in zip(_elapsed_ns_array(halves), range(len(halves))) if Fraction(float(halves[k]) * 1e9).denominator == 2)


SEED_FOR_FLOATS = 20261206


def test_the_exact_integer_transport_round_trips_random_keys_and_refuses_what_it_cannot_hold():
    rng = random.Random(SEED_FOR_FLOATS)
    origin = canonical.absolute_key(1_772_791_500, rng.randrange(10**9), 0.0)
    for _ in range(5000):
        offset = rng.randint(-(2**53 - 1), 2**53 - 1)
        assert transport.from_relative(transport.to_relative(origin + offset, origin), origin) == origin + offset
        key = origin + rng.randint(-10**15, 10**15)
        assert transport.from_split(*transport.to_split(key)) == key
    for _ in range(100):
        with pytest.raises(transport.NotTransportable):
            transport.to_relative(origin + rng.choice((-1, 1)) * rng.randint(2**53, 2**62), origin)


# ---- the checkers must be able to FAIL: deliberately defective unions are all detected -----------------------------------------------------
class TestTheCheckersDetectDefects:
    @staticmethod
    def _good():
        base = canonical.absolute_key(1_772_791_500, 0, 0.0)
        members = [oracle_b.Member("a", tuple(base + k * 1_000_000 for k in range(12))),
                   oracle_b.Member("b", tuple(base + 2_000_000 + k * 3_000_000 for k in range(5))),
                   oracle_b.Member("c", tuple(base + 500_000 + k * 1_000_000 for k in range(4)))]
        result = oracle_b.synchronise(members)
        assert any(row.cells.count(None) == 1 for row in result.rows)                              # there ARE coincident rows to break
        return members, result

    @staticmethod
    def _mutate(result, rows):
        from dataclasses import replace
        return replace(result, rows=tuple(rows))

    def _assert_detected(self, mutation):
        members, good = self._good()
        verify.check_all_properties(members, good, scenario="control", rng=random.Random(1))       # the unmodified union passes
        bad = self._mutate(good, mutation(list(good.rows)))
        with pytest.raises(AssertionError):
            verify.check_all_properties(members, bad, scenario="mutant", rng=random.Random(1))

    def test_a_dropped_row(self):
        self._assert_detected(lambda rows: rows[:3] + rows[4:])

    def test_a_duplicated_row(self):
        self._assert_detected(lambda rows: rows[:4] + [rows[3]] + rows[4:])

    def test_two_rows_out_of_order(self):
        self._assert_detected(lambda rows: rows[:2] + [rows[3], rows[2]] + rows[4:])

    def test_a_cell_pointing_at_the_wrong_native_sample(self):
        def mutate(rows):
            from table_s5_oracle.oracle_b import UnionRow
            first = rows[0]
            rows[0] = UnionRow(first.key, (1,) + first.cells[1:])
            return rows
        self._assert_detected(mutate)

    def test_a_present_sample_shown_as_missing(self):
        def mutate(rows):
            from table_s5_oracle.oracle_b import UnionRow
            i = next(i for i, r in enumerate(rows) if r.cells[0] is not None)
            rows[i] = UnionRow(rows[i].key, (None,) + rows[i].cells[1:])
            return rows
        self._assert_detected(mutate)

    def test_a_tolerance_merge_of_neighbouring_instants(self):
        def mutate(rows):
            from table_s5_oracle.oracle_b import UnionRow
            merged = UnionRow(rows[0].key, tuple(x if x is not None else y for x, y in zip(rows[0].cells, rows[1].cells)))
            return [merged] + rows[2:]
        self._assert_detected(mutate)

    def test_a_defective_union_with_the_wrong_column_set(self):
        from dataclasses import replace
        members, good = self._good()
        with pytest.raises(AssertionError):
            verify.check_all_properties(members, replace(good, participants=good.participants[:2]), scenario="mutant", rng=random.Random(1))

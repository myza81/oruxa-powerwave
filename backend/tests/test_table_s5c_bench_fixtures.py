"""S5c: the deterministic synthetic benchmark fixtures are what the benchmarks say they are (identity, counts, strict monotonicity, independent union).

Test support only -- the fixtures never touch the application. The pinned identities guard against an accidental change of a fixture that earlier
benchmark evidence refers to."""

from __future__ import annotations

import numpy as np
import pytest

from table_s5c_bench import fixtures as F
from table_s5c_bench import measure

F0_IDENTITY = "ccc98914462f5a3aa5adc534a45c649d7198e8658c3098ea9208e9d5e6de6ebb"
F1_IDENTITY = "6b8551cc1166a1efe113e161f829d9945ea4a5fadbc2924debc93856db5688c4"


def test_f0_is_the_s5b_browser_fixture():
    f0 = F.f0()
    assert f0.native_rows == 190_007
    assert f0.union_rows() == 101_801                       # recomputed independently with numpy.union1d, as the S5b record states
    assert f0.identity() == F0_IDENTITY


def test_f1_is_the_pinned_s5a_fixture_and_matches_its_arithmetic_expectation():
    f1 = F.pinned_fixture(1)
    expected = F.pinned_expected(1)
    assert f1.native_rows == expected["native_rows"] == 228_976
    assert f1.union_rows() == expected["union_rows"] == 223_883
    assert f1.identity() == F1_IDENTITY


@pytest.mark.parametrize("scale", [2, 4])
def test_scaled_pinned_fixtures_match_their_arithmetic_expectation(scale):
    fixture = F.pinned_fixture(scale)
    expected = F.pinned_expected(scale)
    assert (fixture.native_rows, fixture.union_rows()) == (expected["native_rows"], expected["union_rows"])


@pytest.mark.parametrize("pattern,union", [("coincident", 1000), ("partial", 2000), ("noncoincident", 3000), ("irregular", 3000)])
def test_shaped_patterns_have_the_designed_coincidence(pattern, union):
    fixture = F.shaped("T", recordings=3, rows=1000, rate_hz=1000.0, pattern=pattern)
    assert fixture.union_rows() == union
    for member in fixture.members:
        assert member.keys.dtype == np.int64 and (np.diff(member.keys) > 0).all()


def test_fixtures_are_deterministic_and_identity_depends_on_every_key():
    a = F.shaped("T", recordings=2, rows=500, rate_hz=2000.0, pattern="irregular")
    b = F.shaped("T", recordings=2, rows=500, rate_hz=2000.0, pattern="irregular")
    assert a.identity() == b.identity()
    changed = F.shaped("T", recordings=2, rows=500, rate_hz=2000.0, pattern="noncoincident")
    assert changed.identity() != a.identity()


def test_value_is_a_pure_function_of_its_coordinates():
    index = np.arange(10)
    assert np.array_equal(F.value("M00", 3, index), F.value("M00", 3, index))
    assert not np.array_equal(F.value("M00", 3, index), F.value("M01", 3, index))
    assert not np.array_equal(F.value("M00", 3, index), F.value("M00", 4, index))


def test_percentile_method_is_linear_and_labels_small_samples():
    summary = measure.summarise([1, 2, 3, 4, 5])
    assert summary["median"] == 3 and summary["n"] == 5 and "tail_label" in summary and "p99" not in summary
    assert abs(measure.percentile(list(range(101)), 95) - 95.0) < 1e-9
    assert "p99" in measure.summarise(list(range(100)))

"""D3-S0 (ER-D3 / D3-OD2): the characterisation baseline for the shared timing-capability foundation.

Everything here passes on the UNCHANGED production code (`a964f1fe`) and must keep passing after D3-S1:

* the golden vectors of today's seconds-basis behaviour (conversion families, Time Group typing, Table time origin, RMS / ROCOF numbers, ER
  eligibility) -- D3-S1 is additive and default-identical, so none of these may move;
* independent closed-form checks of the same numbers (the golden file alone would only prove stability, not correctness);
* what the pure numerical functions do with an index axis (the reason the gates exist: they are NOT gated themselves);
* a pinned inventory of every reader of the native time column and of the seconds-named metadata fields, so a new reader cannot appear unclassified.
"""

from __future__ import annotations

import ast
import json
import re
from pathlib import Path

import numpy as np
import pytest

from app.domain.calculated_channel import evaluate_rms, rms_sampling_dense_enough
from app.services.oscillation_spectrum_service import _median_rate
from tests.d3_timing_baseline_capture import GOLDEN_PATH, capture

APP = Path(__file__).resolve().parents[1] / "app"


@pytest.fixture(scope="module")
def captured() -> dict:
    return capture()


@pytest.fixture(scope="module")
def golden() -> dict:
    return json.loads(GOLDEN_PATH.read_text(encoding="utf-8"))


def _assert_same(actual, expected, path="$"):
    if isinstance(expected, dict):
        assert set(actual) == set(expected), path
        for key in expected:
            _assert_same(actual[key], expected[key], f"{path}.{key}")
    elif isinstance(expected, list):
        assert len(actual) == len(expected), path
        for index, (a, e) in enumerate(zip(actual, expected)):
            _assert_same(a, e, f"{path}[{index}]")
    elif isinstance(expected, float):
        assert actual == pytest.approx(expected, rel=1e-12, abs=1e-15), path
    else:
        assert actual == expected, path


class TestGoldenVectors:
    @pytest.mark.parametrize("section", ["conversions", "type_mapping", "time_groups", "table_time", "numbers"])
    def test_section_matches_the_committed_golden(self, captured, golden, section):
        _assert_same(captured[section], golden[section], section)

    def test_every_known_time_family_is_present(self, golden):
        assert set(golden["conversions"]) == {"absolute", "elapsed_seconds", "time_of_day", "index_known_interval"}


class TestIndependentMathematics:
    """Closed-form checks that do not read the golden file."""

    def test_rms_of_a_sine_is_amplitude_over_root_two(self):
        fs, amplitude = 5000.0, 100.0
        t = np.arange(int(fs)) / fs
        out = evaluate_rms(t, amplitude * np.sin(2 * np.pi * 50.0 * t), 50.0)
        valid = out[np.isfinite(out)]
        assert valid.size > 4000
        assert np.max(np.abs(valid - amplitude / np.sqrt(2.0))) < 1e-9

    def test_known_interval_index_converts_to_exactly_index_minus_first_times_interval(self, captured):
        indices = np.array([5000.0, 5001.0, 5002.0, 5003.0])
        expected = (indices - indices[0]) * 0.02
        assert captured["conversions"]["index_known_interval"]["time"] == pytest.approx(expected.tolist(), abs=1e-15)

    def test_median_sampling_rate_of_a_uniform_axis_is_the_reciprocal_step(self):
        assert _median_rate(np.arange(1000) / 4000.0) == pytest.approx(4000.0, rel=1e-9)


class TestWhyTheGatesExist:
    """The pure numerical functions read `time` as seconds and are deliberately left untouched by D3-S1 (the gates sit above them), so what
    they do with a unit-step index axis is the hazard the gates close."""

    def test_unit_step_index_reads_as_a_one_hertz_recording(self):
        assert _median_rate(np.arange(2000, dtype=float)) == 1.0

    def test_rms_window_collapses_to_one_sample_on_a_unit_step_axis(self):
        index = np.arange(2000, dtype=float)
        values = 10.0 * np.sin(2 * np.pi * index / 40.0)
        out = evaluate_rms(index, values, 50.0)
        finite = np.isfinite(out)
        assert finite.any()
        np.testing.assert_allclose(out[finite], np.abs(values)[finite], atol=1e-9)

    def test_density_rule_refuses_a_unit_step_axis_only_by_accident(self):
        index = np.arange(2000, dtype=float)
        assert rms_sampling_dense_enough(index, 50.0) is False
        assert rms_sampling_dense_enough(index * 0.001, 50.0) is True


_READ_COUNTS_PIN = {
    "domain/disturbance_record.py": 5,
    "domain/timestamp_ownership.py": 1,
    "services/analysis_input_resolution_service.py": 1,
    "services/calculated_channel_service.py": 1,
    "services/calculated_timing_service.py": 2,
    "services/compliance_alignment_service.py": 1,
    "services/compliance_measurement_service.py": 1,
    "services/compliance_series.py": 1,
    "services/overcurrent_analysis_service.py": 1,
    "services/phasor_analysis_service.py": 1,
    "services/rms_display_service.py": 1,
    "services/synchronization_service.py": 1,
    "services/table_data_service.py": 4,
    "services/table_export_service.py": 1,
    "services/table_sync_eligibility.py": 1,
    "services/table_sync_service.py": 2,
    "services/table_time_service.py": 1,
    "services/waveform_service.py": 5,
}

_METADATA_FIELD_READERS = {
    "schemas/source.py",
    "services/event_reconstruction_service.py",
    "services/import_service.py",
    "services/preparation_conversion_service.py",
    "services/synchronization_service.py",
    "services/table_sync_eligibility.py",
}


def _time_column_reads() -> dict[str, int]:
    found: dict[str, int] = {}
    for path in APP.rglob("*.py"):
        for node in ast.walk(ast.parse(path.read_text(encoding="utf-8"))):
            literal = isinstance(node, ast.Subscript) and isinstance(node.slice, ast.Constant) and node.slice.value == "time"
            getter = (
                isinstance(node, ast.Call) and isinstance(node.func, ast.Attribute) and node.func.attr == "get"
                and node.args and isinstance(node.args[0], ast.Constant) and node.args[0].value == "time"
            )
            if literal or getter:
                key = path.relative_to(APP).as_posix()
                found[key] = found.get(key, 0) + 1
    return found


class TestReaderInventory:
    def test_every_reader_of_the_native_time_column_is_pinned(self):
        assert _time_column_reads() == _READ_COUNTS_PIN

    def test_every_reader_of_the_seconds_named_metadata_fields_is_pinned(self):
        pattern = re.compile(r"\.(duration_seconds|elapsed_start_seconds|elapsed_end_seconds)\b")
        found = set()
        for path in APP.rglob("*.py"):
            rel = path.relative_to(APP).as_posix()
            if rel.startswith("providers/") or rel == "domain/disturbance_record.py":
                continue
            if pattern.search(path.read_text(encoding="utf-8")) and rel != "services/overcurrent_analysis_service.py":
                found.add(rel)
        assert found == _METADATA_FIELD_READERS

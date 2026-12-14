"""D3-S0: capture of today's seconds-basis behaviour (golden vectors) for the timing-capability work (ER-D3 / D3-OD2).

`capture()` runs ONLY existing production entry points on synthetic inputs. The committed `data/d3_timing_baseline/golden.json` was produced
by `python -m tests.d3_timing_baseline_capture` on the unchanged D3-S0 code (`a964f1fe`) and must keep matching after D3-S1: every
default-basis (seconds) recording is byte-for-byte what it was.
"""

from __future__ import annotations

import asyncio
import json
from pathlib import Path

import numpy as np

from app.domain.calculated_channel import evaluate_rms, evaluate_rocof, rms_recording_long_enough, rms_sampling_dense_enough, rocof_median_interval
from app.domain.event_reconstruction import reconstruction_eligibility
from app.domain.time_grouping import derive_time_groups, time_reference_type_for_source
from app.services.oscillation_spectrum_service import _median_rate
from app.services.preparation_session_registry import PreparationSessionRegistry
from app.services.table_data_service import build_time_info
from app.services.time_axis_service import set_time_axis_configuration
from app.services.workspace_registry import WorkspaceRegistry
from tests.d3_timing_support import seconds_source, sine
from tests.test_preparation_conversion_service import _add_csv, _convert, _mark_time_axis, _mark_waveform

GOLDEN_PATH = Path(__file__).parent / "data" / "d3_timing_baseline" / "golden.json"

_FAMILIES = {
    "absolute": (b"2026-08-31 13:00:00.000,1.0\n2026-08-31 13:00:00.020,2.0\n2026-08-31 13:00:00.040,3.0\n2026-08-31 13:00:00.060,4.0\n", dict(interpreter_id="absolute_datetime", confirmed=True)),
    "elapsed_seconds": (b"0.00,1.0\n0.02,2.0\n0.04,3.0\n0.06,4.0\n", dict(interpreter_id="elapsed_numeric", unit="seconds", confirmed=True)),
    "time_of_day": (b"18:04:00.000,1.0\n18:04:00.020,2.0\n18:04:00.040,3.0\n18:04:00.060,4.0\n", dict(interpreter_id="time_of_day", confirmed=True)),
    "index_known_interval": (b"5000,1.0\n5001,2.0\n5002,3.0\n5003,4.0\n", dict(interpreter_id="sample_index", interval_seconds=0.02, confirmed=True)),
}


def _conversion(content: bytes, config: dict) -> dict:
    prep, ws = PreparationSessionRegistry(), WorkspaceRegistry()
    sid = _add_csv(prep, content)
    _mark_time_axis(prep, sid, 0)
    _mark_waveform(prep, sid, 1)
    set_time_axis_configuration(workspace_id="ws-1", source_id=sid, column_indices=(0,), registry=prep, **config)
    metadata = _convert(prep, ws, sid)
    active = ws.get("ws-1", metadata.source_id)
    return {
        "time": [float(v) for v in active.record.waveform_data["time"]],
        "timing_reference": metadata.timing_reference,
        "start_time": metadata.start_time.isoformat() if metadata.start_time else None,
        "time_of_day_reference_seconds": metadata.time_of_day_reference_seconds,
        "sampling_rates": list(metadata.sampling_rates),
        "samples_per_rate": list(metadata.samples_per_rate),
        "is_uniform": active.record.sampling_info.is_uniform,
        "duration_seconds": metadata.duration_seconds,
        "elapsed_start_seconds": metadata.elapsed_start_seconds,
        "elapsed_end_seconds": metadata.elapsed_end_seconds,
        "time_reference_type": time_reference_type_for_source(metadata.timing_reference),
    }


def _table_time(timing_reference: str) -> dict:
    t = np.arange(50) / 1000.0
    active = seconds_source("s", t, {"IA": sine(t)}, timing_reference=timing_reference)
    if timing_reference == "time_of_day":
        active.metadata.time_of_day_reference_seconds = 18 * 3600 + 4 * 60.0
    info = build_time_info(active)
    return {"kind": info.kind, "elapsed_reason": info.elapsed_reason, "origin_epoch_s": info.origin_epoch_s,
            "origin_frac_ns": info.origin_frac_ns, "origin_time_of_day_ns": info.origin_time_of_day_ns}


def _numbers() -> dict:
    fs = 5000.0
    t = np.arange(int(fs)) / fs
    x = sine(t)
    rms = evaluate_rms(t, x, 50.0)
    ok = np.isfinite(rms)
    ft = np.arange(1000) / 1000.0
    ramp = 50.0 + 0.5 * ft
    rocof = evaluate_rocof(ft, ramp, 0.2)
    rok = np.isfinite(rocof)
    return {
        "rms_dense_enough": bool(rms_sampling_dense_enough(t, 50.0)),
        "rms_long_enough": bool(rms_recording_long_enough(t, 50.0)),
        "rms_valid_count": int(ok.sum()),
        "rms_valid_min": float(rms[ok].min()), "rms_valid_max": float(rms[ok].max()),
        "rms_at_2500": float(rms[2500]),
        "rocof_median_interval": float(rocof_median_interval(ft, ramp)),
        "rocof_valid_count": int(rok.sum()), "rocof_at_500": float(rocof[500]),
        "median_rate_hz": float(_median_rate(t)),
        "er_eligibility": {k: [v.eligible, v.reason_code, v.reason_message] for k, v in
                           ((k, reconstruction_eligibility(k)) for k in ("recorded_absolute", "time_of_day", "elapsed_only", "bogus"))},
    }


def capture() -> dict:
    from datetime import datetime, timezone
    day = datetime(2026, 1, 1, tzinfo=timezone.utc)
    groups = derive_time_groups(
        [("a", "absolute", day, 0.0, 1.0), ("b", "absolute", day.replace(second=30), 0.0, 1.0), ("c", "relative_elapsed", None, 0.0, 1.0),
         ("d", "time_of_day", None, 0.0, 1.0), ("e", "gps_synchronized", None, 0.0, 1.0)],
        time_of_day_reference_seconds={"d": 100.0},
    )
    return {
        "conversions": {name: _conversion(*spec) for name, spec in _FAMILIES.items()},
        "type_mapping": {k: time_reference_type_for_source(k) for k in ("absolute", "relative_elapsed", "time_of_day", "elapsed", "gps_synchronized")},
        "time_groups": [[g.group_id, g.time_reference_type, g.source_ids] for g in groups],
        "table_time": {k: _table_time(k) for k in ("absolute", "relative_elapsed", "time_of_day")},
        "numbers": _numbers(),
    }


if __name__ == "__main__":
    GOLDEN_PATH.parent.mkdir(parents=True, exist_ok=True)
    GOLDEN_PATH.write_text(json.dumps(capture(), indent=1, sort_keys=True) + "\n", encoding="utf-8", newline="\n")
    print("wrote", GOLDEN_PATH)

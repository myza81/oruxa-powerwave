"""The ONLY module of the oracle package that imports the application. It lets a test feed the oracle's retained values to the production code
and read the production S3 / S4 canonical keys back, so that "the S5 key is the existing canonical representation" is a checked fact.

Test support only; the oracle modules themselves (`oracle_a`, `oracle_b`, `canonical`, `eligibility`, `verify`, `scenario`) never import it.
"""

from __future__ import annotations

from datetime import datetime, timedelta, timezone
from pathlib import Path

import numpy as np
import pandas as pd

from app.domain.disturbance_record import DisturbanceRecord
from app.domain.metadata import RecordingMetadata
from app.domain.source import ActiveSource, AnalogChannelSummary, SourceMetadata
from app.domain.source_timezone import TimeBasis
from app.domain.time_reference import TimeReferenceInterpretation
from app.domain.timing import SamplingInformation, TimingInformation
from app.services.table_data_service import _elapsed_ns_array, build_time_info

from . import oracle_a

UTC = timezone.utc
_EPOCH = datetime(1970, 1, 1, tzinfo=UTC)


def active_for(retained: oracle_a.Retained, *, source_id: str = "src", basis: TimeBasis | None = TimeBasis.VERIFIED_UTC,
               interpretation: TimeReferenceInterpretation | None = None, naive_start: bool = False) -> ActiveSource:
    """An ActiveSource whose stored time array and anchor are exactly the oracle's retained values."""
    time = np.asarray(retained.elapsed, dtype=np.float64)
    n = len(time)
    if retained.kind == "absolute":
        start_time = _EPOCH + timedelta(seconds=retained.origin_epoch_s, microseconds=retained.origin_frac_ns // 1000)
        if naive_start:
            start_time = start_time.replace(tzinfo=None)
        timing_reference, tod = "absolute", None
    else:
        start_time, timing_reference, tod = None, "time_of_day", retained.anchor_seconds
    frame = pd.DataFrame({"time": time, "VA": np.arange(n, dtype=np.float64)})
    record = DisturbanceRecord(
        metadata=RecordingMetadata(station_name="S", recorder_name="R", source_file="s.cfg", provider_type="COMTRADE", nominal_frequency=50.0),
        waveform_data=frame, analog_channels=[], digital_channels=[],
        sampling_info=SamplingInformation(sampling_rates=[1000.0], samples_per_rate=[n]),
        timing_info=TimingInformation(start_time=start_time, trigger_time=None),
    )
    metadata = SourceMetadata(
        source_id=source_id, workspace_id="ws", provider_type="COMTRADE", original_filenames=("s.cfg",),
        created_at=datetime(2026, 1, 1, tzinfo=UTC), station_name="S", recorder_name="R", nominal_frequency=50.0,
        timing_reference=timing_reference, start_time=start_time, trigger_time=None, sample_count=n,
        duration_seconds=float(time[-1] - time[0]) if n else 0.0,
        elapsed_start_seconds=float(time[0]) if n else 0.0, elapsed_end_seconds=float(time[-1]) if n else 0.0,
        sampling_rates=(1000.0,), samples_per_rate=(n,),
        analog_channels=[AnalogChannelSummary(name="VA", index=0, unit="kV", engineering_type="Voltage")],
        time_of_day_reference_seconds=tod, time_basis=basis, time_reference_interpretation=interpretation,
    )
    return ActiveSource(metadata=metadata, record=record)


def production_keys(active: ActiveSource) -> tuple[int, ...]:
    """The S3 / S4 canonical key of every native row, composed from the production time authority (`build_time_info` + `_elapsed_ns_array`)."""
    info = build_time_info(active)
    elapsed = [int(v) for v in _elapsed_ns_array(active.record.waveform_data["time"].to_numpy())]
    if info.kind == "absolute":
        base = info.origin_epoch_s * 1_000_000_000 + info.origin_frac_ns
    elif info.kind == "time_of_day":
        base = info.origin_time_of_day_ns
    else:
        raise AssertionError(f"not a synchronisable basis: {info.kind}")
    return tuple(base + e for e in elapsed)


def write_comtrade(spec: oracle_a.ComtradeSpec, directory: Path) -> Path:
    """An ASCII COMTRADE 1999 file pair that states `spec` exactly (start AND trigger carry the spec's fractional digits)."""
    d, m, y = spec.date.split("/")
    stamp = f"{d}/{m}/{y},{spec.clock}" + (f".{spec.fraction_digits}" if spec.fraction_digits else "")
    cfg = "\n".join([
        f"{spec.label},DEV,1999", "2,1A,1D", "1,VA,A,,V,1.0,0.0,0,-32767,32767,1.0,1.0,P", "1,BRK,,,0",
        "50", "1", f"1000.0,{len(spec.ts)}", stamp, stamp, "ASCII", spec.timemult, "",
    ])
    dat = "\n".join(f"{i + 1},{t},{i},0" for i, t in enumerate(spec.ts)) + "\n"
    cfg_path = directory / f"{spec.label}.cfg"
    cfg_path.write_text(cfg, encoding="latin-1")
    (directory / f"{spec.label}.dat").write_text(dat, encoding="latin-1")
    return cfg_path

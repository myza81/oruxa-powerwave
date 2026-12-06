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
from app.domain.source import ActiveSource, AnalogChannelSummary, DigitalChannelSummary, SourceMetadata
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


# ---- S5a-1: building production recordings whose canonical keys are EXACTLY given ones --------------------------------------------------

def retained_from_keys(keys, *, kind: str = "absolute", origin_key: int | None = None) -> oracle_a.Retained:
    """The retained form (origin + float elapsed seconds) whose production canonical key at every row equals `keys[i]` exactly.

    The origin is the first key floored to a whole microsecond (the stored start has microsecond resolution); each elapsed time is the exact
    nanosecond offset from it as a float64, which `round(elapsed x 1e9)` returns to the same integer for any offset below about 2**52 ns."""
    if isinstance(keys, np.ndarray):                    # a large fixture: the same arithmetic on an int64 array (integer subtraction, then one exact float division)
        origin = ((int(keys[0]) if origin_key is None else int(origin_key)) // 1000) * 1000
        elapsed = (keys - np.int64(origin)).astype(np.float64) / 1e9
    else:
        keys = [int(k) for k in keys]
        origin = ((keys[0] if origin_key is None else int(origin_key)) // 1000) * 1000        # `origin_key` earlier / later than the samples gives negative / positive elapsed times
        elapsed = tuple((k - origin) / 1e9 for k in keys)
    if kind == "absolute":
        epoch_s, frac = divmod(origin, 1_000_000_000)
        return oracle_a.Retained("absolute", epoch_s, frac, None, elapsed)
    return oracle_a.Retained("time_of_day", None, None, origin / 1e9, elapsed)


def make_active(source_id: str, keys, *, kind: str = "absolute", workspace_id: str = "ws", analog: dict | None = None, digital: dict | None = None,
                provenance: dict | None = None, basis: TimeBasis | None = TimeBasis.VERIFIED_UTC, provider_type: str = "COMTRADE",
                interpretation: TimeReferenceInterpretation | None = None, naive_start: bool = False, created_at: datetime | None = None,
                elapsed: np.ndarray | None = None, origin_key: int | None = None) -> ActiveSource:
    """A complete ActiveSource for the production Table services: stored `time` column, one or more analog / digital channels, and the metadata
    the shared timing authority reads. `keys` are canonical integer-nanosecond keys (absolute epoch ns, or time-of-day ns); pass `elapsed` to
    store a specific float64 time column instead (to engineer duplicates, disorder or non-finite values)."""
    retained = retained_from_keys(keys, kind=kind, origin_key=origin_key)
    time = np.asarray(retained.elapsed if elapsed is None else elapsed, dtype=np.float64)
    n = len(time)
    if kind == "absolute":
        start_time = _EPOCH + timedelta(seconds=retained.origin_epoch_s, microseconds=retained.origin_frac_ns // 1000)
        if naive_start:
            start_time = start_time.replace(tzinfo=None)
        timing_reference, tod = "absolute", None
    else:
        start_time, timing_reference, tod = None, "time_of_day", retained.anchor_seconds
    analog = {"VA": np.arange(n, dtype=np.float64)} if analog is None else analog
    digital = {} if digital is None else digital
    frame = pd.DataFrame({"time": time, **{k: np.asarray(v) for k, v in analog.items()}, **{k: np.asarray(v) for k, v in digital.items()}})
    finite = time[np.isfinite(time)]
    record = DisturbanceRecord(
        metadata=RecordingMetadata(station_name="S", recorder_name="R", source_file="s.cfg", provider_type=provider_type, nominal_frequency=50.0),
        waveform_data=frame, analog_channels=[], digital_channels=[],
        sampling_info=SamplingInformation(sampling_rates=[1000.0], samples_per_rate=[n]),
        timing_info=TimingInformation(start_time=start_time, trigger_time=None),
    )
    metadata = SourceMetadata(
        source_id=source_id, workspace_id=workspace_id, provider_type=provider_type, original_filenames=("s.cfg",),
        created_at=created_at or datetime(2026, 1, 1, tzinfo=UTC), station_name="S", recorder_name="R", nominal_frequency=50.0,
        timing_reference=timing_reference, start_time=start_time, trigger_time=None, sample_count=n,
        duration_seconds=float(finite.max() - finite.min()) if finite.size else 0.0,
        elapsed_start_seconds=float(finite.min()) if finite.size else 0.0, elapsed_end_seconds=float(finite.max()) if finite.size else 0.0,
        sampling_rates=(1000.0,), samples_per_rate=(n,),
        analog_channels=[AnalogChannelSummary(name=name, index=i, unit="kV", engineering_type="Voltage") for i, name in enumerate(analog)],
        digital_channels=[DigitalChannelSummary(name=name, index=i) for i, name in enumerate(digital)],
        time_of_day_reference_seconds=tod, time_basis=basis, time_reference_interpretation=interpretation, preparation_provenance=provenance,
    )
    return ActiveSource(metadata=metadata, record=record)

"""Synthetic recordings for the D3 timing-foundation tests (ER-D3 / D3-OD2).

Builds `ActiveSource` objects directly -- no file, no owner recording (DEC-222). The default basis is physical seconds; D3-S1 adds the
sample-index builder alongside it.
"""

from __future__ import annotations

from datetime import datetime, timezone

import numpy as np
import pandas as pd

from app.domain.disturbance_record import DisturbanceRecord
from app.domain.metadata import RecordingMetadata
from app.domain.source import ActiveSource, AnalogChannelSummary, SourceMetadata
from app.domain.timing import SamplingInformation, TimingInformation

WS = "ws-d3"
START = datetime(2026, 1, 1, 12, 0, 0, tzinfo=timezone.utc)


def sine(time: np.ndarray, *, frequency_hz: float = 50.0, amplitude: float = 100.0) -> np.ndarray:
    return amplitude * np.sin(2.0 * np.pi * frequency_hz * time)


def seconds_source(
    source_id: str,
    time: np.ndarray,
    channels: dict[str, np.ndarray],
    *,
    timing_reference: str = "absolute",
    nominal_frequency: float = 50.0,
    engineering_type: str = "Current",
    unit: str = "A",
    workspace_id: str = WS,
) -> ActiveSource:
    """A recording on a physical seconds axis (the default basis), uniformly sampled."""
    rate = 1.0 / float(np.median(np.diff(time)))
    start = START if timing_reference == "absolute" else None
    record = DisturbanceRecord(
        metadata=RecordingMetadata(station_name="S", recorder_name="R", source_file="s.cfg", provider_type="COMTRADE", nominal_frequency=nominal_frequency),
        waveform_data=pd.DataFrame({"time": time, **channels}),
        analog_channels=[], digital_channels=[],
        sampling_info=SamplingInformation(sampling_rates=[rate], samples_per_rate=[len(time)]),
        timing_info=TimingInformation(start_time=start, trigger_time=start, timing_reference=timing_reference),
    )
    metadata = SourceMetadata(
        source_id=source_id, workspace_id=workspace_id, provider_type="COMTRADE", original_filenames=("s.cfg", "s.dat"),
        created_at=START, station_name="S", recorder_name="R", nominal_frequency=nominal_frequency,
        timing_reference=timing_reference, start_time=start, trigger_time=start, sample_count=len(time),
        duration_seconds=float(time[-1] - time[0]), elapsed_start_seconds=float(time[0]), elapsed_end_seconds=float(time[-1]),
        sampling_rates=(rate,), samples_per_rate=(len(time),),
        analog_channels=[AnalogChannelSummary(name=n, index=i, unit=unit, engineering_type=engineering_type) for i, n in enumerate(channels)],
        digital_channels=[],
    )
    return ActiveSource(metadata=metadata, record=record)

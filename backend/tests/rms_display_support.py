"""Test helper (not a test module): registries, the nominal-frequency accessor and the synthetic signal corpus for the RMS display
eligibility tests (RMS Waveform Toggle R1).

The corpus is the one the stage-2 design probed (section 7.5): synthetic 5 kHz records at 50 Hz through the UNCHANGED detector. Generated
here with a fixed seed so the expectations the tests pin are reproducible.
"""

from __future__ import annotations

import math
from dataclasses import dataclass

import numpy as np

from app.domain.calculated_channel import ChannelRef
from app.services.calculated_channel_registry import CalculatedChannelRegistry
from app.services.nominal_frequency_access import NominalFrequencyAccess
from app.services.nominal_frequency_registry import NominalFrequencyRegistry
from app.services.rms_display_service import evaluate_rms_display_eligibility
from app.services.workspace_registry import WorkspaceRegistry
from tests.rms_baseline_scenarios import WS, build_source

FS = 5000.0
F0 = 50.0
SQRT2 = math.sqrt(2.0)


@dataclass
class World:
    sources: WorkspaceRegistry
    calcs: CalculatedChannelRegistry
    frequency_registry: NominalFrequencyRegistry
    access: NominalFrequencyAccess
    workspace: str = WS

    def add(self, source) -> None:
        self.sources.add(source)

    def evaluate(self, *refs: ChannelRef):
        return evaluate_rms_display_eligibility(
            self.workspace, list(refs), source_registry=self.sources, calc_registry=self.calcs, frequency_access=self.access)

    def one(self, ref: ChannelRef):
        (result,) = self.evaluate(ref)
        return result


def new_world(*, manual_override_enabled: bool = True, workspace: str = WS) -> World:
    sources, calcs, registry = WorkspaceRegistry(), CalculatedChannelRegistry(), NominalFrequencyRegistry()
    return World(sources, calcs, registry, NominalFrequencyAccess(sources, registry, manual_override_enabled=manual_override_enabled),
                 workspace)


def src_ref(source_id: str = "src1", channel: str = "VA") -> ChannelRef:
    return ChannelRef(kind="source", source_id=source_id, channel_name=channel)


def timebase(seconds: float, fs: float = FS) -> np.ndarray:
    return np.arange(int(round(seconds * fs))) / fs


def sine(t: np.ndarray, rms: float = 100.0, f: float = F0, phase: float = 0.0) -> np.ndarray:
    return rms * SQRT2 * np.sin(2 * np.pi * f * t + phase)


def single_source(values: np.ndarray, t: np.ndarray, *, source_id: str = "src1", nominal: float = F0, provenance: dict | None = None,
                  **kwargs):
    """A one-channel source (`VA`, Voltage) whose declared frequency is `nominal`."""
    source = build_source(source_id, t, values, **kwargs)
    source.metadata.nominal_frequency = nominal
    source.record.metadata.nominal_frequency = nominal
    if provenance is not None:
        source.metadata.preparation_provenance = dict(provenance)
    return source


# ------------------------------------------------------------------------------------------------------------- the detector corpus
def _fault(t: np.ndarray, *, pre=0.2, post=0.7, tail=0.0) -> np.ndarray:
    """Pre-fault load, a fault with a decaying DC offset, then collapse to zero."""
    out = sine(t, 1.0)
    fault = (t >= pre) & (t < post)
    out[fault] = 10.0 * SQRT2 * (np.sin(2 * np.pi * F0 * t[fault]) - np.exp(-(t[fault] - pre) / 0.05))
    out[t >= post] = tail
    return out


def corpus() -> dict[str, tuple[np.ndarray, np.ndarray, float]]:
    """name -> (time, values, nominal frequency in use). Every record is a Voltage channel."""
    rng = np.random.default_rng(20261129)
    t3 = timebase(3.0)
    out: dict[str, tuple[np.ndarray, np.ndarray, float]] = {}

    def add(name, values, t=t3, nominal=F0):
        out[name] = (t, np.asarray(values, dtype=float), nominal)

    add("clean_sine", sine(t3))
    add("fault_with_decaying_dc_then_collapse", _fault(t3))
    add("short_fault_then_zero", np.where((t3 >= 0.05) & (t3 < 0.15), 10 * SQRT2 * np.sin(2 * np.pi * F0 * t3), 0.0))
    add("harmonics_3rd_5th", sine(t3) + 0.3 * sine(t3, f=150.0) + 0.2 * sine(t3, f=250.0))
    add("ct_saturation_clipped_with_dc", np.clip(sine(t3, 10.0) + 20.0 * np.exp(-t3 / 0.1), -25.0, 25.0))
    for f in (45.0, 47.0, 48.5, 52.0):
        add(f"off_nominal_{f:g}hz", sine(t3, f=f))
    add("voltage_collapse_to_3_percent", np.where(t3 < 1.0, sine(t3), 0.03 * sine(t3)))
    add("voltage_collapse_to_zero", np.where(t3 < 1.0, sine(t3), 0.0))
    add("quantised_plus_minus_2_lsb", np.round(sine(t3, 100.0) / 0.05) * 0.05 + rng.integers(-2, 3, t3.size) * 0.05)
    t960 = timebase(3.0, 960.0)
    add("sine_960hz_sampling", sine(t960), t960)
    add("square_wave", 100.0 * np.sign(np.sin(2 * np.pi * F0 * t3)))
    add("amplitude_modulated", sine(t3) * (1.0 + 0.3 * np.sin(2 * np.pi * 2.0 * t3)))
    add("beat_50_and_50_5hz", sine(t3, 50.0) + sine(t3, 50.5))
    # --- the four documented false rejections (existing detector limitations, NOT desired behaviour)
    idle = _fault(t3, pre=2.0, post=2.5)
    idle[t3 < 2.0] = 0.05 * rng.standard_normal(int((t3 < 2.0).sum()))
    add("FALSE_REJECTION_idle_noise_for_two_seconds_then_fault", idle)
    add("FALSE_REJECTION_inrush_unipolar_decaying", 40.0 * np.exp(-t3 / 0.4) * (1.0 + 0.9 * np.sin(2 * np.pi * F0 * t3)) / 1.9)
    add("FALSE_REJECTION_60hz_record_evaluated_at_50hz", sine(t3, f=60.0))
    t_short = timebase(0.05)
    add("FALSE_REJECTION_record_shorter_than_three_cycles", sine(t_short), t_short)
    # --- must NOT be eligible (the detector does not vote them instantaneous)
    add("dc_battery_with_1_percent_ripple", 110.0 * (1.0 + 0.01 * rng.standard_normal(t3.size)))
    add("flat_dc_plus_noise", 110.0 + 0.2 * rng.standard_normal(t3.size))
    add("dc_plus_5_percent_50hz_ripple", 110.0 + 5.5 * np.sin(2 * np.pi * F0 * t3))
    add("dc_biased_ac", 110.0 + 150.0 * np.sin(2 * np.pi * F0 * t3))
    add("rms_step_100_400_100", np.where((t3 > 1.0) & (t3 < 2.0), 400.0, 100.0))
    add("full_wave_rectified_sine", np.abs(sine(t3)))
    add("magnitude_with_small_ripple", 100.0 + 0.5 * np.sin(2 * np.pi * 7.0 * t3))
    return out


def make_client(tmp_path, **limit_overrides):
    """A development application (Manual nominal frequency open, as on DEV) whose RMS display limits are the approved ones unless overridden."""
    from dataclasses import replace

    from fastapi.testclient import TestClient

    from app.config import RmsDisplayLimits, Settings
    from app.main import create_app

    settings = Settings(environment="development", storage_type="local", storage_path=str(tmp_path), cors_origins=("http://localhost:8101",),
                        database_url=None, max_event_upload_size_mb=100, git_sha="local", version="local",
                        nominal_frequency_manual_override_enabled=True, rms_display=replace(RmsDisplayLimits(), **limit_overrides))
    return TestClient(create_app(settings), raise_server_exceptions=False)

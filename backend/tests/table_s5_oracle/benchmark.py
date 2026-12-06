"""The pinned SYNTHETIC multi-recorder benchmark fixture (no `app` import; deterministic; nothing is stored on disk).

It reproduces the COMPUTATIONAL and COINCIDENCE shape of the assessed seven-recorder event, using the anonymised aggregates the design
specification already publishes (section 8.1): seven recordings, 228,976 native rows in total (1,854 to 151,713 per recording), 223,883
distinct canonical instants, exactly two coinciding recording pairs of 3,239 and 1,854 samples, analog and digital channel counts in the
published ranges, mixed sampling rates. It reproduces NO private value, name, timestamp or waveform: every number below is chosen here.

Construction (all offsets are fixed constants, so the fixture is identical on every machine; `SEED` only drives the channel-value generator):

    R1  5 kHz  151,713 rows   the long reference grid
    R2  4.8 kHz 30,000 rows   interleaved by a 37 us phase: never lands on another grid
    R3  5 kHz   22,000 rows   continues R1's grid: its first 3,239 rows ARE R1's last 3,239 rows        (pair 1: 3,239 coincidences)
    R4  5 kHz   12,000 rows   its own 5 kHz grid (61 us phase), 10.0 s into R1: never on R1's grid
    R5  9.6 kHz  6,409 rows   interleaved by a 91 us phase
    R6  1.2 kHz  5,000 rows   interleaved by a 153 us phase
    R7  5 kHz    1,854 rows   lies on R4's grid, wholly inside it                                        (pair 2: 1,854 coincidences)

`scale` multiplies every row count (and the overlaps) to give the scalable variant used for the later large-recording measurements; the
coincidence RATIO is preserved. Keys are returned relative to `BASE_KEY` as int64 arrays (a group-origin-relative axis), the form the
recommended transport uses; `absolute_keys()` adds the origin back as Python integers.
"""

from __future__ import annotations

from dataclasses import dataclass

import numpy as np

from . import canonical

SEED = 20261206
BASE_KEY = canonical.absolute_key(1_772_791_500, 123_456_000, 0.0)           # an arbitrary synthetic instant (2026-03-06T02:05:00.123456Z)

# member id, rate (Hz), rows, start offset from R1's first sample in ns (None: derived from the construction rule), analog channels, digital channels
_ROWS = {"R1": 151_713, "R2": 30_000, "R3": 22_000, "R4": 12_000, "R5": 6_409, "R6": 5_000, "R7": 1_854}
_RATE = {"R1": 5000.0, "R2": 4800.0, "R3": 5000.0, "R4": 5000.0, "R5": 9600.0, "R6": 1200.0, "R7": 5000.0}
_ANALOG = {"R1": 42, "R2": 60, "R3": 126, "R4": 50, "R5": 45, "R6": 48, "R7": 42}
_DIGITAL = {"R1": 88, "R2": 200, "R3": 420, "R4": 150, "R5": 120, "R6": 100, "R7": 88}
OVERLAP_R1_R3 = 3_239
OVERLAP_R4_R7 = 1_854
STEP_5K_NS = 200_000
TOTAL_ROWS = sum(_ROWS.values())                         # 228,976
DISTINCT_KEYS = TOTAL_ROWS - OVERLAP_R1_R3 - OVERLAP_R4_R7   # 223,883


@dataclass(frozen=True)
class Recording:
    member_id: str
    rate_hz: float
    rows: int
    start_offset_ns: int                  # from R1's first sample
    analog_channels: int
    digital_channels: int
    relative_keys: np.ndarray             # int64, native order, relative to BASE_KEY (R1's first sample is 0)

    def absolute_keys(self) -> list[int]:
        return [BASE_KEY + int(k) for k in self.relative_keys]


def _grid(rows: int, rate_hz: float, start_ns: int) -> np.ndarray:
    if rate_hz == 5000.0:
        return start_ns + np.arange(rows, dtype=np.int64) * STEP_5K_NS
    # the canonical rule: round-half-to-even of the float product, exactly `canonical.elapsed_ns`
    return start_ns + np.rint(np.arange(rows, dtype=np.float64) / rate_hz * 1e9).astype(np.int64)


def build(scale: int = 1) -> dict[str, Recording]:
    rows = {k: v * scale for k, v in _ROWS.items()}
    o13, o47 = OVERLAP_R1_R3 * scale, OVERLAP_R4_R7 * scale
    start = {
        "R1": 0,
        "R2": 1_000_000_000 + 37_000,
        "R3": (rows["R1"] - o13) * STEP_5K_NS,
        "R4": 10_000_000_000 + 61_000,
        "R5": 3_000_000_000 + 91_000,
        "R6": 7_000_000_000 + 153_000,
        "R7": 10_000_000_000 + 61_000 + 500 * STEP_5K_NS,
    }
    assert o47 <= rows["R7"] and start["R7"] + (rows["R7"] - 1) * STEP_5K_NS <= start["R4"] + (rows["R4"] - 1) * STEP_5K_NS
    out: dict[str, Recording] = {}
    for member_id in _ROWS:
        out[member_id] = Recording(member_id, _RATE[member_id], rows[member_id], start[member_id], _ANALOG[member_id], _DIGITAL[member_id],
                                   _grid(rows[member_id], _RATE[member_id], start[member_id]))
    return out


def sample_value(member_id: str, channel: int, native_index: int) -> float:
    """A deterministic engineering value for (recording, channel, native row): a cheap integer hash scaled to +-1000. Pure function, so a fixture
    of hundreds of channels needs no storage; two cells differ whenever their coordinates differ (modulo hash collisions)."""
    h = (SEED * 1_000_003 + sum(map(ord, member_id)) * 7919 + channel * 104_729 + native_index * 1_299_709) % 2_147_483_647
    return (h % 200_001 - 100_000) / 100.0


def channel_names(member: Recording, analog: int | None = None, digital: int | None = None) -> list[str]:
    a = member.analog_channels if analog is None else analog
    d = member.digital_channels if digital is None else digital
    return [f"{member.member_id}_A{i:03d}" for i in range(a)] + [f"{member.member_id}_D{i:03d}" for i in range(d)]


# ---- the pinned expectations (derived from the construction above, NOT from running any union) --------------------------------------
EXPECTED_PAIR_COINCIDENCES = {("R1", "R3"): OVERLAP_R1_R3, ("R4", "R7"): OVERLAP_R4_R7}
EXPECTED_GROUP = ("R1", "R2", "R3", "R4", "R5", "R6", "R7")        # one authoritative group: every recording overlaps R1 or R3 in time


def expected_counts(scale: int = 1, participants: tuple[str, ...] = EXPECTED_GROUP) -> dict[str, int]:
    """Union size and missing-cell structure for a participant subset, by arithmetic on the construction."""
    rows = {k: v * scale for k, v in _ROWS.items()}
    coincide = 0
    if "R1" in participants and "R3" in participants:
        coincide += OVERLAP_R1_R3 * scale
    if "R4" in participants and "R7" in participants:
        coincide += OVERLAP_R4_R7 * scale
    native = sum(rows[m] for m in participants)
    union = native - coincide
    return {"native_rows": native, "union_rows": union, "coincident_rows": coincide,
            "present_cells": native, "missing_cells": union * len(participants) - native, "participants": len(participants)}


def describe() -> str:
    c = expected_counts()
    return (f"seed={SEED} members=7 native_rows={c['native_rows']} union_rows={c['union_rows']} coincident_rows={c['coincident_rows']} "
            f"missing_cells(1 column each)={c['missing_cells']}")

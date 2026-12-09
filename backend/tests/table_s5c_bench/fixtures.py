"""S5c deterministic SYNTHETIC benchmark fixtures (DEC-222: nothing here derives from a real recording; every number is chosen in this file).

A fixture is a list of `Member`s: a member id, the canonical integer-nanosecond keys of its native rows relative to `BASE_KEY` (int64, strictly
increasing -- the form the production time authority produces) and a deterministic engineering value for every (member, channel, native row).
Everything is a pure function of its arguments, so a fixture is identical on every machine and its identity is a SHA-256 over the key arrays.

Independent expectations: the union is recomputed here with `numpy.union1d` and the window values with the pure `value()` function; no
production module computes an expected value. The F0 / F1..F6 families reuse the S5a pinned construction (`table_s5_oracle.benchmark`) whose
expected counts are derived by arithmetic on the construction.
"""

from __future__ import annotations

import hashlib
from dataclasses import dataclass

import numpy as np

from table_s5_oracle import benchmark as pinned

BASE_KEY = pinned.BASE_KEY                    # an arbitrary synthetic instant (2026-03-06T02:05:00.123456Z)
SEED = 20261209
_M = np.uint64(0xFFFFFFFFFFFFFFFF)


@dataclass(frozen=True)
class Member:
    member_id: str
    rate_hz: float
    keys: np.ndarray            # int64, strictly increasing, relative to BASE_KEY
    channels: int               # analog channel columns that exist (values are pure functions: see value())

    @property
    def rows(self) -> int:
        return int(self.keys.shape[0])


@dataclass(frozen=True)
class Fixture:
    fixture_id: str
    seed: int
    members: tuple[Member, ...]
    description: str

    @property
    def native_rows(self) -> int:
        return sum(m.rows for m in self.members)

    def union_rows(self, participants: tuple[str, ...] | None = None) -> int:
        """The distinct-instant count, recomputed independently with numpy (never by a production module)."""
        chosen = [m.keys for m in self.members if participants is None or m.member_id in participants]
        return int(_union(chosen).shape[0])

    def identity(self) -> str:
        """SHA-256 over member ids, rates, channel counts and the little-endian int64 key bytes: the fixture's identity."""
        h = hashlib.sha256()
        for m in self.members:
            h.update(f"{m.member_id}|{m.rate_hz}|{m.channels}|{m.rows}|".encode())
            h.update(np.ascontiguousarray(m.keys, dtype="<i8").tobytes())
        return h.hexdigest()


def _union(arrays: list[np.ndarray]) -> np.ndarray:
    out = arrays[0]
    for a in arrays[1:]:
        out = np.union1d(out, a)
    return out


def _mix(x: np.ndarray) -> np.ndarray:
    """splitmix64 finaliser on uint64 (wrapping arithmetic): a stable, platform-independent pseudo-random stream."""
    with np.errstate(over="ignore"):
        x = (x + np.uint64(0x9E3779B97F4A7C15)) & _M
        x = ((x ^ (x >> np.uint64(30))) * np.uint64(0xBF58476D1CE4E5B9)) & _M
        x = ((x ^ (x >> np.uint64(27))) * np.uint64(0x94D049BB133111EB)) & _M
        return x ^ (x >> np.uint64(31))


def member_tag(member_id: str) -> int:
    return sum(ord(c) * (31 ** i) for i, c in enumerate(member_id)) % 1_000_003


def value(member_id: str, channel: int, native_index: np.ndarray) -> np.ndarray:
    """The engineering value of (member, channel, native row): a cheap integer hash scaled to +-1000.00 (float64, exact to two decimals)."""
    idx = np.asarray(native_index, dtype=np.int64)
    h = (np.int64(member_tag(member_id)) * 7919 + np.int64(channel) * 104_729 + idx * 1_299_709 + np.int64(SEED % 1_000_003)) % 2_147_483_647
    return (h % 200_001 - 100_000).astype(np.float64) / 100.0


def regular_keys(rows: int, rate_hz: float, start_ns: int) -> np.ndarray:
    """The canonical regular grid: round-half-to-even of the float product (exactly `canonical.elapsed_ns`), plus the start offset."""
    if rate_hz == 5000.0:
        return start_ns + np.arange(rows, dtype=np.int64) * 200_000
    return start_ns + np.rint(np.arange(rows, dtype=np.float64) / rate_hz * 1e9).astype(np.int64)


def irregular_keys(rows: int, rate_hz: float, start_ns: int, tag: int) -> np.ndarray:
    """Strictly increasing keys with a pseudo-random step of 50 % .. 150 % of the nominal one (never zero, so strictly increasing)."""
    step = int(round(1e9 / rate_hz))
    raw = _mix(np.arange(rows, dtype=np.uint64) + np.uint64(tag * 1_000_003 + SEED))
    jitter = (raw % np.uint64(step + 1)).astype(np.int64) - step // 2                  # -step/2 .. +step/2
    steps = np.maximum(step + jitter, 1)
    steps[0] = 0
    return start_ns + np.cumsum(steps, dtype=np.int64)


# ---- the families -------------------------------------------------------------------------------------------------------------------

F0_RATES = (5000, 4000, 3000, 2500, 2000, 1500, 1000)


def f0() -> Fixture:
    """The S5b browser fixture: seven recordings of one group at 5000..1000 Hz, 10 s each, starting 100 ms apart (190,007 native rows, union 101,801)."""
    members = []
    for i, rate in enumerate(F0_RATES):
        rows = int(rate * 10) + 1
        members.append(Member(f"P{i}", float(rate), regular_keys(rows, float(rate), i * 100_000_000), 1))
    return Fixture("F0", SEED, tuple(members), "S5b performance fixture: 7 recordings, 5000..1000 Hz, 10 s, 100 ms stagger")


def pinned_fixture(scale: int, channels: int = 1) -> Fixture:
    """F1 (scale 1) .. F6: the pinned S5a seven-recording construction, every row count (and the overlaps) multiplied by `scale`."""
    built = pinned.build(scale)
    members = tuple(Member(k, v.rate_hz, v.relative_keys, channels) for k, v in built.items())
    return Fixture(f"F1x{scale}", pinned.SEED, members, f"pinned S5a multi-recorder construction x{scale}")


def pinned_expected(scale: int, participants=pinned.EXPECTED_GROUP) -> dict:
    return pinned.expected_counts(scale, tuple(participants))


FIXTURE_SCALES = {"F1": 1, "F2": 2, "F3": 4, "F4": 11, "F5": 22, "F6": 44}      # about 0.23 M, 0.46 M, 0.92 M, 2.5 M, 5.0 M, 10.1 M native rows


def shaped(fixture_id: str, *, recordings: int, rows: int, rate_hz: float, pattern: str, channels: int = 4, group_offset_ns: int = 0) -> Fixture:
    """A parametric shape: `recordings` members of `rows` rows each at `rate_hz`.

    pattern 'coincident'     every member on the SAME grid (a two-ended line fault with common time): every instant is shared by all members
            'partial'        the same grid, each member starting at half the previous member's span: coincident only in the overlaps
            'noncoincident'  the same rate but a different prime phase per member: no two members ever share an instant
            'irregular'      a pseudo-random step per member (strictly increasing): no designed coincidence
    """
    span = int(round((rows - 1) / rate_hz * 1e9))
    members = []
    for i in range(recordings):
        mid = f"M{i:02d}"
        if pattern == "coincident":
            start, keys = group_offset_ns, regular_keys(rows, rate_hz, group_offset_ns)
        elif pattern == "partial":                                      # needs a whole-nanosecond step so every member stays on the common grid
            step = int(round(1e9 / rate_hz))
            assert step * rate_hz == 1e9, "pattern 'partial' needs a rate whose period is a whole number of nanoseconds"
            keys = group_offset_ns + (i * (rows // 2) + np.arange(rows, dtype=np.int64)) * step
        elif pattern == "noncoincident":
            start = group_offset_ns + [0, 7_919, 15_013, 22_031, 29_077, 36_097, 43_103, 50_123][i % 8] * (1 + i // 8)
            keys = regular_keys(rows, rate_hz, start)
        elif pattern == "irregular":
            keys = irregular_keys(rows, rate_hz, group_offset_ns + i * (span // 3), i + 1)
        else:
            raise ValueError(pattern)
        members.append(Member(mid, rate_hz, keys, channels))
    return Fixture(fixture_id, SEED, tuple(members), f"{recordings} x {rows} rows @ {rate_hz:g} Hz, {pattern}")

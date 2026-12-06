"""Oracle A -- source-level mathematical truth (no `app` import).

For each synthetic SOURCE description it states, in exact rational arithmetic:

* the TRUTH: the instant (seconds since the Unix epoch, a `Fraction`) of every sample as the source file itself supports it
  (all source-supported fractional digits, integer timestamp fields, exact decimal `timemult`, the declared sampling rate);
* what the importer RETAINS of it -- a clearly labelled model of documented importer behaviour (each rule names the production line it
  models; `test_table_s5a0_oracle_a.py` runs the real importers on the same synthetic sources and fails if a model drifts);
* the CANONICAL key (the S3 / S4 composition, `canonical.py`) and its exact decomposition into three independent loss terms:

      key - truth  =  start_loss  +  float_elapsed_error  +  key_rounding            (all in nanoseconds, exact `Fraction`s)

  start_loss           what the importer did to the absolute anchor (COMTRADE truncation to us, BEN derived-start rounding, Excel to ms)
  float_elapsed_error  what float64 elapsed seconds do to the exact elapsed time
  key_rounding         the final round-half-even to an integer nanosecond

Nothing here decides eligibility and nothing here merges recordings; those are Oracle B and `eligibility`.
"""

from __future__ import annotations

from dataclasses import dataclass
from decimal import Decimal
from fractions import Fraction
from typing import Sequence

from . import canonical

NS = canonical.NS_PER_SECOND
KUALA_LUMPUR_OFFSET_MINUTES = 480            # DEC-121: a naive stamp is read as Asia/Kuala_Lumpur (UTC+8, no daylight saving)
EXCEL_EPOCH_SERIAL_DAYS = 25569              # days from 1899-12-30 (Excel serial 0) to 1970-01-01


# ---- independent calendar arithmetic (proleptic Gregorian; not `calendar`, not `datetime`) -------------------------------------------
def days_from_civil(year: int, month: int, day: int) -> int:
    year -= month <= 2
    era = (year if year >= 0 else year - 399) // 400
    yoe = year - era * 400
    doy = (153 * (month + (-3 if month > 2 else 9)) + 2) // 5 + day - 1
    doe = yoe * 365 + yoe // 4 - yoe // 100 + doy
    return era * 146097 + doe - 719468


def epoch_seconds(year: int, month: int, day: int, hour: int, minute: int, second: int, offset_minutes: int = 0) -> int:
    """Whole epoch seconds of a wall clock that is `offset_minutes` ahead of UTC."""
    return days_from_civil(year, month, day) * 86400 + hour * 3600 + minute * 60 + second - offset_minutes * 60


def _digits_fraction(digits: str) -> Fraction:
    return Fraction(int(digits), 10 ** len(digits)) if digits else Fraction(0)


@dataclass(frozen=True)
class Retained:
    """What an importer + the Table's time authority hold for a recording (the canonical stored form)."""

    kind: str                                  # "absolute" | "time_of_day"
    origin_epoch_s: int | None
    origin_frac_ns: int | None
    anchor_seconds: float | None
    elapsed: tuple[float, ...]                 # float64 elapsed seconds, exactly what `waveform_data["time"]` holds

    def keys(self) -> tuple[int, ...]:
        if self.kind == "absolute":
            return tuple(canonical.absolute_key(self.origin_epoch_s, self.origin_frac_ns, t) for t in self.elapsed)
        return tuple(canonical.time_of_day_key(self.anchor_seconds, t) for t in self.elapsed)

    def origin_ns(self) -> int:
        if self.kind == "absolute":
            return self.origin_epoch_s * NS + self.origin_frac_ns
        return canonical.time_of_day_origin_ns(self.anchor_seconds)


@dataclass(frozen=True)
class Decomposition:
    """Source truth versus canonical key for one sample (exact)."""

    index: int
    truth_ns: Fraction
    key: int
    start_loss_ns: Fraction
    float_elapsed_error_ns: Fraction
    key_rounding_ns: Fraction

    @property
    def total_ns(self) -> Fraction:
        return self.key - self.truth_ns


class SourceSpec:
    """Common behaviour; the subclasses state truth and the retained model."""

    label: str

    def truth_seconds(self) -> list[Fraction]:  # pragma: no cover - abstract
        raise NotImplementedError

    def truth_anchor_seconds(self) -> Fraction:  # pragma: no cover - abstract
        """The exact instant the retained anchor is meant to represent (the thing `start_loss` is measured against)."""
        raise NotImplementedError

    def exact_elapsed_seconds(self) -> list[Fraction]:  # pragma: no cover - abstract
        """Exact elapsed time of each sample from `truth_anchor_seconds()`."""
        raise NotImplementedError

    def retained(self) -> Retained:  # pragma: no cover - abstract
        raise NotImplementedError

    def keys(self) -> tuple[int, ...]:
        return self.retained().keys()

    def decompose(self) -> list[Decomposition]:
        retained = self.retained()
        truth = self.truth_seconds()
        anchor_truth = self.truth_anchor_seconds()
        exact_elapsed = self.exact_elapsed_seconds()
        stored_origin = retained.origin_ns()
        out: list[Decomposition] = []
        for index, (t_truth, elapsed_float, key, exact_e) in enumerate(zip(truth, retained.elapsed, retained.keys(), exact_elapsed)):
            start_loss = Fraction(stored_origin) - anchor_truth * NS
            float_error = Fraction(elapsed_float) * NS - exact_e * NS
            rounding = key - (stored_origin + Fraction(elapsed_float) * NS)
            out.append(Decomposition(index, t_truth * NS, key, start_loss, float_error, rounding))
        return out


# ---- COMTRADE -------------------------------------------------------------------------------------------------------------------------
@dataclass(frozen=True)
class ComtradeSpec(SourceSpec):
    """A COMTRADE recording as the CFG / DAT text states it.

    `fraction_digits` are ALL the fractional digits the CFG start carries (the standard defines microseconds; files in the wild carry up
    to nine). `ts` are the integer timestamp fields of the DAT, `timemult` the decimal text of the time multiplier.
    """

    label: str
    date: str                      # "dd/mm/yyyy"
    clock: str                     # "hh:mm:ss"
    fraction_digits: str
    ts: tuple[int, ...]
    timemult: str = "1"
    offset_minutes: int = KUALA_LUMPUR_OFFSET_MINUTES

    def _civil(self) -> tuple[int, int, int, int, int, int]:
        d, m, y = (int(x) for x in self.date.split("/"))
        h, mi, s = (int(x) for x in self.clock.split(":"))
        return y, m, d, h, mi, s

    def truth_anchor_seconds(self) -> Fraction:
        return Fraction(epoch_seconds(*self._civil(), self.offset_minutes)) + _digits_fraction(self.fraction_digits)

    def exact_elapsed_seconds(self) -> list[Fraction]:
        multiplier = Decimal(self.timemult)
        return [Fraction(Decimal(t) * multiplier) / 10**6 for t in self.ts]

    def truth_seconds(self) -> list[Fraction]:
        anchor = self.truth_anchor_seconds()
        return [anchor + e for e in self.exact_elapsed_seconds()]

    def retained(self) -> Retained:
        # MODELS providers/comtrade.py:349 -- digits beyond the sixth are TRUNCATED (not rounded); the original digits are not kept.
        microsecond = int(self.fraction_digits.ljust(6, "0")[:6]) if self.fraction_digits else 0
        # MODELS providers/comtrade.py:597 / :657 -- time = (raw_ts * timemult) / 1e6 in float64.
        multiplier = float(Decimal(self.timemult))
        elapsed = tuple((float(t) * multiplier) / 1_000_000.0 for t in self.ts)
        return Retained("absolute", epoch_seconds(*self._civil(), self.offset_minutes), microsecond * 1000, None, elapsed)


# ---- BEN32 SubBen (declared rate; the sample times are derived, not recorded) ------------------------------------------------------------
@dataclass(frozen=True)
class BenSpec(SourceSpec):
    label: str
    trigger: tuple[int, int, int, int, int, int]       # year, month, day, hour, minute, second -- UTC, as the header states it
    fraction_digits: tuple[int, int, int]              # three base-100 digits: hundredths, 1e-4 s, 1e-6 s
    rate_field: int                                    # the u32 header field; the rate is rate_field / 1000 Hz
    pre_trigger: int                                   # samples before the trigger
    sample_count: int

    def _trigger_seconds(self) -> Fraction:
        h1, h2, h3 = self.fraction_digits
        return Fraction(epoch_seconds(*self.trigger)) + Fraction(h1 * 10_000 + h2 * 100 + h3, 10**6)

    def _interval(self) -> Fraction:
        return Fraction(1000, self.rate_field)

    def truth_anchor_seconds(self) -> Fraction:
        return self._trigger_seconds() - self.pre_trigger * self._interval()

    def exact_elapsed_seconds(self) -> list[Fraction]:
        return [k * self._interval() for k in range(self.sample_count)]

    def truth_seconds(self) -> list[Fraction]:
        anchor = self.truth_anchor_seconds()
        return [anchor + e for e in self.exact_elapsed_seconds()]

    def retained(self) -> Retained:
        rate_hz = self.rate_field / 1000
        # MODELS providers/ben/model.py:116-119 -- start = trigger - round(pre_trigger * 1e6 / rate_hz) microseconds, a DERIVED, ROUNDED value.
        offset_us = round(self.pre_trigger * 1_000_000 / rate_hz)
        h1, h2, h3 = self.fraction_digits
        trigger_us = epoch_seconds(*self.trigger) * 1_000_000 + h1 * 10_000 + h2 * 100 + h3
        start_us = trigger_us - offset_us
        epoch_s, micro = divmod(start_us, 1_000_000)
        # MODELS providers/ben/model.py:225-227 -- time = arange(n) / rate_hz in float64.
        elapsed = tuple(k / rate_hz for k in range(self.sample_count))
        return Retained("absolute", epoch_s, micro * 1000, None, elapsed)


# ---- CSV / Excel absolute timestamps ---------------------------------------------------------------------------------------------------
@dataclass(frozen=True)
class CsvAbsoluteSpec(SourceSpec):
    """Absolute time cells that are TEXT (CSV, or an Excel text cell): the importer keeps microseconds (`datetime`)."""

    label: str
    stamps_us: tuple[int, ...]                 # naive wall-clock stamps in integer microseconds since 1970-01-01 00:00:00 (wall clock, not UTC)
    offset_minutes: int = KUALA_LUMPUR_OFFSET_MINUTES

    def _utc_seconds(self) -> list[Fraction]:
        return [Fraction(us, 10**6) - self.offset_minutes * 60 for us in self.stamps_us]

    def truth_anchor_seconds(self) -> Fraction:
        return self._utc_seconds()[0]

    def exact_elapsed_seconds(self) -> list[Fraction]:
        first = self.stamps_us[0]
        return [Fraction(us - first, 10**6) for us in self.stamps_us]

    def truth_seconds(self) -> list[Fraction]:
        return self._utc_seconds()

    def retained(self) -> Retained:
        first = self.stamps_us[0]
        utc_us = first - self.offset_minutes * 60 * 1_000_000
        epoch_s, micro = divmod(utc_us, 1_000_000)
        # MODELS services/time_axis_normalization.py: (n - anchor).total_seconds() -- one correctly rounded division of exact integers.
        elapsed = tuple((us - first) / 10**6 for us in self.stamps_us)
        return Retained("absolute", epoch_s, micro * 1000, None, elapsed)


EXCEL_RETAINED_RESOLUTION_US = 1000            # openpyxl 3.1.x converts a numeric date serial to a datetime at MILLISECOND resolution


@dataclass(frozen=True)
class ExcelSerialSpec(SourceSpec):
    """Absolute time stored as a NUMERIC Excel date serial (a date-formatted cell). The truth is the stored double itself."""

    label: str
    serials: tuple[float, ...]                 # the stored float64 serial days
    offset_minutes: int = KUALA_LUMPUR_OFFSET_MINUTES

    def _wall_seconds(self) -> list[Fraction]:
        return [(Fraction(v) - EXCEL_EPOCH_SERIAL_DAYS) * 86400 for v in self.serials]

    def truth_seconds(self) -> list[Fraction]:
        return [w - self.offset_minutes * 60 for w in self._wall_seconds()]

    def truth_anchor_seconds(self) -> Fraction:
        return self.truth_seconds()[0]

    def exact_elapsed_seconds(self) -> list[Fraction]:
        wall = self._wall_seconds()
        return [w - wall[0] for w in wall]

    def retained_stamps_us(self) -> tuple[int, ...]:
        # MODELS the openpyxl read the import path uses (services/preparation_import_service.py:145): resolution 1 ms, round-half-even.
        return tuple(int(round(w * 10**6 / EXCEL_RETAINED_RESOLUTION_US)) * EXCEL_RETAINED_RESOLUTION_US for w in self._wall_seconds())

    def retained(self) -> Retained:
        return CsvAbsoluteSpec(self.label, self.retained_stamps_us(), self.offset_minutes).retained()


# ---- Time of Day (date-neutral clock) -------------------------------------------------------------------------------------------------
MIDNIGHT_ROLLOVER_WINDOW_S = 2.0               # MODELS services/time_axis_normalization.py `_MIDNIGHT_ROLLOVER_WINDOW_SECONDS`


@dataclass(frozen=True)
class TimeOfDaySpec(SourceSpec):
    """Clock-only cells ("HH:MM:SS.ffffff"), no date. `clocks_us` are microseconds since midnight, in file order."""

    label: str
    clocks_us: tuple[int, ...]

    def _unwrapped_us(self) -> list[int]:
        """The native chronology: a backward step is a midnight rollover ONLY within 2 s of the day boundary on both sides; any other backward
        step is left as a (negative) step -- never reinterpreted. Mirrors the documented rule; exact integer arithmetic."""
        window = int(MIDNIGHT_ROLLOVER_WINDOW_S * 1_000_000)
        out: list[int] = []
        previous = self.clocks_us[0]
        offset = 0
        for clock in self.clocks_us:
            if clock < previous and previous >= 86_400_000_000 - window and clock <= window:
                offset += 86_400_000_000
            out.append(clock + offset)
            previous = clock
        return out

    def truth_anchor_seconds(self) -> Fraction:
        return Fraction(self.clocks_us[0], 10**6)

    def exact_elapsed_seconds(self) -> list[Fraction]:
        first = self._unwrapped_us()[0]
        return [Fraction(u - first, 10**6) for u in self._unwrapped_us()]

    def truth_seconds(self) -> list[Fraction]:
        """Seconds on the unwrapped clock frame (NOT an epoch instant: there is no date)."""
        return [Fraction(u, 10**6) for u in self._unwrapped_us()]

    def retained(self) -> Retained:
        # MODELS services/time_axis_normalization.py: anchor = float seconds-from-midnight of the first row; elapsed = raw + cumulative - anchor.
        window = MIDNIGHT_ROLLOVER_WINDOW_S
        anchor = _seconds_from_midnight(self.clocks_us[0])
        previous = anchor
        cumulative = 0.0
        elapsed: list[float] = []
        for clock in self.clocks_us:
            raw = _seconds_from_midnight(clock)
            if raw < previous and previous >= 86400.0 - window and raw <= window:
                cumulative += 86400.0
            elapsed.append(raw + cumulative - anchor)
            previous = raw
        return Retained("time_of_day", None, None, anchor, tuple(elapsed))

    def decompose(self) -> list[Decomposition]:
        # The truth of a Time-of-Day source is on the clock frame, so the "start loss" is the anchor's float conversion only.
        retained = self.retained()
        anchor_truth = self.truth_anchor_seconds()
        out = []
        for index, (t_truth, elapsed_float, key, exact_e) in enumerate(zip(self.truth_seconds(), retained.elapsed, retained.keys(), self.exact_elapsed_seconds())):
            stored_origin = retained.origin_ns()
            out.append(Decomposition(index, t_truth * NS, key, Fraction(stored_origin) - anchor_truth * NS,
                                     Fraction(elapsed_float) * NS - exact_e * NS, key - (stored_origin + Fraction(elapsed_float) * NS)))
        return out


def _seconds_from_midnight(clock_us: int) -> float:
    """hour*3600 + minute*60 + second + microsecond/1_000_000, summed left to right in float exactly as the production helper does."""
    seconds_total, micro = divmod(clock_us, 1_000_000)
    hour, rest = divmod(seconds_total, 3600)
    minute, second = divmod(rest, 60)
    return hour * 3600 + minute * 60 + second + micro / 1_000_000


# ---- source-versus-canonical report across recordings -------------------------------------------------------------------------------------
@dataclass(frozen=True)
class PairVerdict:
    """For two recordings: the sample pairs the SOURCE TRUTH says coincide, the pairs the canonical keys say coincide, and the differences."""

    true_pairs: frozenset[tuple[int, int]]
    key_pairs: frozenset[tuple[int, int]]

    @property
    def false_coincidences(self) -> frozenset[tuple[int, int]]:       # canonical says equal, source says not: importer precision loss
        return self.key_pairs - self.true_pairs

    @property
    def missed_coincidences(self) -> frozenset[tuple[int, int]]:      # source says equal, canonical says not: importer / derivation rounding
        return self.true_pairs - self.key_pairs


def compare_pairs(a: SourceSpec, b: SourceSpec) -> PairVerdict:
    """Exact comparison of two recordings. Duplicate keys within a recording produce all index pairs (the policy of what to DO about them is
    Oracle B's refusal, not a pairing rule)."""
    def pairs(left: Sequence, right: Sequence) -> frozenset[tuple[int, int]]:
        positions: dict = {}
        for j, value in enumerate(right):
            positions.setdefault(value, []).append(j)
        return frozenset((i, j) for i, value in enumerate(left) for j in positions.get(value, ()))
    return PairVerdict(pairs(a.truth_seconds(), b.truth_seconds()), pairs(a.keys(), b.keys()))

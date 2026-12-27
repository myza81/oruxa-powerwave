"""Calculated Channels domain model (Phase 5A, DEC-047).

A calculated channel is a workspace-scoped, derived analog channel
produced by applying one of a small set of basic arithmetic operations to
one or more existing analog-like channels (real source channels, or other
calculated channels). This module owns the pure, framework-free pieces:
operation identifiers/arity, the typed channel reference used everywhere
a channel identity is needed (section 57 of the Phase 5A task -- never
string-prefix parsing), the `CalculatedChannel` record itself, the five
evaluation functions, and the timebase/unit compatibility rules. Zero
framework dependencies, per the domain/ layer contract (see
app.domain.source's own module docstring for the same convention).

Orchestration (resolving a `ChannelRef` against the live source/
calculated-channel registries, running the compatibility checks below,
and storing the result) lives in
app.services.calculated_channel_service -- this module never touches a
registry or raises an HTTP-mappable error itself.
"""

from __future__ import annotations

from dataclasses import dataclass, field
from datetime import datetime

import numpy as np

from app.domain.channel_classification import UNDEFINED, WAVEFORM_FORM_UNKNOWN

OP_REVERSE_POLARITY = "reverse_polarity"
OP_ABSOLUTE_VALUE = "absolute_value"
OP_MULTIPLY_CONSTANT = "multiply_constant"
OP_ADDITION = "addition"
OP_SUBTRACTION = "subtraction"
OP_RMS = "rms"
OP_ROCOF = "rocof"
# DEC-202 (Slice 3): single-phase fundamental power from instantaneous V+I.
# Each takes exactly TWO inputs: [voltage_ref, current_ref] in that order.
# Output unit is fixed (MW / Mvar / MVA regardless of input scaling).
OP_ACTIVE_POWER = "active_power"
OP_REACTIVE_POWER = "reactive_power"
OP_APPARENT_POWER = "apparent_power"
# DEC-208 (Phase E): three-phase fundamental power from instantaneous V+I.
# Exactly SIX inputs: [V1, I1, V2, I2, V3, I3] in phase order.
# Output unit is fixed (MW / Mvar / MVA regardless of input scaling).
OP_THREE_PHASE_ACTIVE_POWER = "three_phase_active_power"
OP_THREE_PHASE_REACTIVE_POWER = "three_phase_reactive_power"
OP_THREE_PHASE_APPARENT_POWER = "three_phase_apparent_power"

#: Exactly one channel input (Multiply also takes a scalar `constant`
#: parameter alongside its one channel input -- section 28). RMS
#: (Phase 5B, DEC-048) joins this group: exactly one channel input plus a
#: scalar `nominal_frequency_hz` parameter, the same "1 input + 1 scalar
#: parameter" shape as Multiply by Constant.
#: ROCOF (DEC-190) joins this group too: exactly one frequency channel
#: input, with optional scalar smoothing parameters.
UNARY_OPERATIONS = frozenset({OP_REVERSE_POLARITY, OP_ABSOLUTE_VALUE, OP_MULTIPLY_CONSTANT, OP_RMS, OP_ROCOF})
#: Two or more ordered channel inputs (section 8/30/31 -- never hard-coded
#: to exactly two).
MULTI_OPERATIONS = frozenset({OP_ADDITION, OP_SUBTRACTION})
#: DEC-202: exactly two inputs, voltage then current; fixed output unit.
#: Distinct from MULTI_OPERATIONS -- different units are intentional and
#: unit_compatible() is NOT called for this group.
POWER_OPERATIONS = frozenset({OP_ACTIVE_POWER, OP_REACTIVE_POWER, OP_APPARENT_POWER})
#: DEC-208: exactly six inputs, alternating voltage/current per phase;
#: fixed output unit. Distinct from POWER_OPERATIONS (two-input single-phase).
THREE_PHASE_POWER_OPERATIONS = frozenset({
    OP_THREE_PHASE_ACTIVE_POWER,
    OP_THREE_PHASE_REACTIVE_POWER,
    OP_THREE_PHASE_APPARENT_POWER,
})
ALL_OPERATIONS = UNARY_OPERATIONS | MULTI_OPERATIONS | POWER_OPERATIONS | THREE_PHASE_POWER_OPERATIONS

#: DEC-202: fixed output unit per power operation. Always MW/Mvar/MVA
#: (SI base units scaled to mega, regardless of the input kV/kA scaling --
#: the evaluator normalises inputs to volts/amperes internally via
#: engineering_units.parse_engineering_unit()).
POWER_OUTPUT_UNITS: dict[str, str] = {
    OP_ACTIVE_POWER: "MW",
    OP_REACTIVE_POWER: "Mvar",
    OP_APPARENT_POWER: "MVA",
    OP_THREE_PHASE_ACTIVE_POWER: "MW",
    OP_THREE_PHASE_REACTIVE_POWER: "Mvar",
    OP_THREE_PHASE_APPARENT_POWER: "MVA",
}

#: Phase 5B (DEC-048) RMS parameters -- see evaluate_rms() below. A soft
#: plausibility bound, NOT a 50/60 Hz whitelist (the owner's spec allows
#: any sensible nominal frequency, defaulting to 50 Hz).
MIN_NOMINAL_FREQUENCY_HZ = 1.0
MAX_NOMINAL_FREQUENCY_HZ = 1000.0
#: Conservative, explicitly revisitable minimum density for a "one-cycle
#: RMS" to be meaningful at all (owner section 41: "do not calculate a
#: misleading RMS from 2-3 points/cycle").
MIN_SAMPLES_PER_CYCLE = 4

# ---- ROCOF (DEC-190): Rate of Change of Frequency ----
#
# See evaluate_rocof() below for the algorithm. These are the named,
# explicitly revisitable limits it (and its service-level validation) use.

#: Fixed output unit of every ROCOF channel.
ROCOF_UNIT = "Hz/s"
#: The two estimators (owner-approved ROCOF specification). Both use a
#: MEASUREMENT WINDOW of fixed duration T that is part of the estimate
#: itself -- it is NOT a smoothing stage applied after differentiation.
ROCOF_METHOD_FREQUENCY_DIFFERENCE = "rolling_frequency_difference"
ROCOF_METHOD_LINEAR_REGRESSION = "rolling_linear_regression"
ROCOF_ALL_METHODS = frozenset({ROCOF_METHOD_FREQUENCY_DIFFERENCE, ROCOF_METHOD_LINEAR_REGRESSION})
ROCOF_DEFAULT_METHOD = ROCOF_METHOD_FREQUENCY_DIFFERENCE
#: Window time alignment. Only centered exists in this offline-analysis
#: slice (ROCOF(t) uses [t - T/2, t + T/2]); recorded so a future
#: trailing (real-time style) alignment is an explicit, distinct value.
ROCOF_ALIGNMENT_CENTERED = "centered"
#: The supported measurement windows (milliseconds) and the default.
ROCOF_WINDOWS_MS = (100, 200, 500, 1000, 2000)
ROCOF_DEFAULT_WINDOW_MS = 500
#: Recorded in `parameters`: where a complete centered window cannot be
#: formed, the output is unavailable -- the window is never shortened.
ROCOF_EDGE_POLICY = "unavailable_when_window_incomplete"
#: A sampling interval longer than this multiple of the recording's own
#: median valid interval is a DISCONTINUITY (a recording gap), never
#: measured across. Conservative on purpose: a legitimately slower
#: section of a multi-rate recording more than 10x slower than the median
#: is also treated as a gap (its ROCOF stays blank -- visible and safe,
#: never a silently wrong value).
ROCOF_GAP_FACTOR = 10.0
#: Fewer valid samples than this cannot produce a meaningful result.
ROCOF_MIN_SAMPLES = 3
#: The measurement window must span at least this many median sample
#: intervals, so the window is a real measurement window and not a
#: restatement of the adjacent-sample spacing (and a regression has
#: >= 3 points).
ROCOF_MIN_WINDOW_INTERVALS = 2
#: Absorbs floating-point noise in window-boundary comparisons only
#: (same role as RMS's `_BOUNDARY_EPS`).
_ROCOF_BOUNDARY_EPS = 1e-9

#: Minimum honest tolerance for the improved comparison formula:
#: `elapsed_diff + epoch_diff` vs 0.  `elapsed_diff` (small values, 0-10 s)
#: is computed with sub-femtosecond float64 precision.  `epoch_diff` is
#: limited by the float64 ULP at Unix-epoch magnitude (~1.7e9 s in 2024):
#: ULP ≈ 2^(30-52) ≈ 238 ns.  300 ns is just above that bound, so the
#: tolerance is achievable and honest -- it cannot be finer without a
#: higher-precision epoch representation.  COMTRADE timestamps have 1 μs
#: string resolution, so this tolerance still rejects any real misalignment
#: larger than the COMTRADE clock tick, while accepting the floating-point
#: noise floor.  Section 11 of the owner's guardrail: no loose tolerance
#: that papers over genuine misalignment.
TIME_ALIGNMENT_TOLERANCE_SECONDS = 3e-7

#: Section 35 -- a sensible, generous cap; not a hard product requirement,
#: just guards against a pathological/accidental paste.
MAX_NAME_LENGTH = 120

# ---- DEC-084 Calc Slice 1: calculated-channel null-handling policy ----
#
# Each calculated channel explicitly declares its OWN null-handling
# policy (DEC-084 point 7) -- never inherited/mutated from a source, and
# never silently chosen by the engine. This module owns the policy
# identifiers and the pure, calculation-local value-substitution/
# validation helpers; app.services.calculated_channel_service owns
# where in the create-channel flow each policy is applied/enforced
# (resolve inputs -> validate alignment -> apply null policy -> evaluate,
# DEC-084/DEC-047 point 12).

#: Any null input -> null output; the safe default (DEC-084 point 7.1).
#: For simple pointwise operations this is already NumPy's natural
#: NaN-propagation behavior -- this policy is still applied explicitly
#: (see apply_null_policy_to_values() below) so correctness never
#: depends on that being an accident of the evaluator.
NULL_POLICY_PROPAGATE = "propagate_null"
#: Each null input sample is substituted with 0.0 in a calculation-local
#: temporary array before the operation runs -- the source/parent
#: calculated-channel arrays are never mutated (DEC-084 point 7.2/9).
NULL_POLICY_ZERO = "treat_null_as_zero"
#: Interpolation/estimation (DEC-084 point 7.3/8). Recognized as a valid
#: policy VALUE for forward compatibility only -- Calc Slice 1
#: deliberately does not implement an estimation engine; selecting it
#: must be rejected outright at creation time, never silently
#: downgraded to another policy (see UNIMPLEMENTED_NULL_POLICIES below).
NULL_POLICY_ESTIMATE = "estimate_missing_data"
#: Any null/NaN anywhere in any required (already-aligned) input array
#: blocks creation outright (DEC-084 point 7.4/9/10) -- the engine never
#: creates an unresolved/half-created calculated channel.
NULL_POLICY_REQUIRE_MANUAL = "require_manual_value"

ALL_NULL_POLICIES = frozenset(
    {NULL_POLICY_PROPAGATE, NULL_POLICY_ZERO, NULL_POLICY_ESTIMATE, NULL_POLICY_REQUIRE_MANUAL}
)
#: Backward-compatibility default (DEC-084 point 4 / this task's section
#: 4): an existing request that omits `null_policy` entirely gets this --
#: it matches current NumPy behavior for every pre-DEC-084 calculated
#: channel, so no existing API/frontend caller's output changes.
DEFAULT_NULL_POLICY = NULL_POLICY_PROPAGATE
#: Policy values that are recognized (pass schema/domain enum validation)
#: but have no working engine yet in this slice. Empty as of DEC-084 Calc
#: Slice 2: `NULL_POLICY_ESTIMATE` now has a real engine (see
#: app.domain.missing_data_estimation) -- the still-unimplemented PCHIP
#: method is rejected one level down, via `UNIMPLEMENTED_ESTIMATION_
#: METHODS` below, never by blocking the policy itself.
UNIMPLEMENTED_NULL_POLICIES: frozenset[str] = frozenset()

# ---- DEC-084 Calc Slice 2 / missing-value fill/estimation enhancement:
# missing-data estimation configuration ----
#
# Only meaningful when `null_policy == NULL_POLICY_ESTIMATE`. Owner
# hardening pass (2026-09-10): these method-name/max-gap constants and
# `*_valid()` predicates USED to be defined here, with
# `app.domain.missing_data_estimation` importing them backwards from
# this calculated-channel-specific module -- correct while estimation
# was calculated-channel-only, but once Data Preparation's own missing-
# value fill/estimation enhancement needed the SAME configuration shape,
# that direction became exactly the "Data Preparation depends on the
# Calculated Channel domain merely to obtain generic estimation
# constants" coupling the hardening pass explicitly forbids. Relocated
# to `app.domain.missing_data_estimation` itself (the true shared/
# neutral home -- it already owns the actual array-filling ENGINE these
# constants configure) and re-exported here UNCHANGED so every existing
# import of these names from THIS module (this file's own docstring
# below, `app.services.calculated_channel_service`, and their own
# existing tests) keeps working without modification -- same objects,
# same values, zero behavior change. NEW code should import directly
# from `app.domain.missing_data_estimation` instead (see that module's
# own docstring) -- `app.services.working_overlay_service` (Data
# Preparation) already does.
from app.domain.missing_data_estimation import (  # noqa: E402
    ALL_ESTIMATION_METHODS,
    ALL_MAX_GAP_UNITS,
    ESTIMATION_METHOD_HOLD_LAST,
    ESTIMATION_METHOD_LINEAR,
    ESTIMATION_METHOD_LOCAL_MEAN,
    ESTIMATION_METHOD_NEAREST,
    ESTIMATION_METHOD_PCHIP,
    MAX_GAP_UNIT_SAMPLES,
    UNIMPLEMENTED_ESTIMATION_METHODS,
    estimation_method_valid,
    local_mean_radius_valid,
    max_gap_unit_valid,
    max_gap_value_valid,
)


@dataclass(slots=True, frozen=True)
class ChannelRef:
    """A stable, typed reference to any analog-like channel -- a real
    source channel, or another calculated channel (section 57 of the
    Phase 5A task). Used uniformly for builder inputs, stored
    dependencies, and resolution -- never parsed from a string prefix.
    """

    kind: str  # "source" | "calculated"
    source_id: str | None = None
    channel_name: str | None = None
    calculated_channel_id: str | None = None

    def __post_init__(self) -> None:
        if self.kind == "source":
            if not self.source_id or not self.channel_name:
                raise ValueError("A 'source' ChannelRef requires both source_id and channel_name.")
        elif self.kind == "calculated":
            if not self.calculated_channel_id:
                raise ValueError("A 'calculated' ChannelRef requires calculated_channel_id.")
        else:
            raise ValueError(f"Unknown ChannelRef kind: {self.kind!r}")


@dataclass(slots=True)
class CalculatedChannel:
    """One evaluated, immutable-after-creation calculated channel (section
    47: no edit-in-place this phase -- create another one instead).

    `time`/`values` are the full-resolution, authoritative result (section
    15/46 -- eager evaluation at creation time, retained here exactly like
    `ActiveSource.record` retains a source's own full-resolution arrays;
    never re-evaluated on a later waveform/cursor/peak request).

    `reference_source_id` is this channel's own timebase identity (section
    9/10 of the owner's time-alignment guardrail) -- the id of whichever
    real source ultimately grounds its (unmodified, inherited) `time`
    array. Every Phase 5A operation only transforms VALUES, never timing,
    so this is always exactly one of its own inputs' `reference_source_id`
    (proven identical to every other input's at creation time -- see
    app.services.calculated_channel_service.create_calculated_channel).
    This is what lets `remove_calculated_channels_for_source()` cascade a
    source removal through an arbitrarily deep calculated-channel chain
    with one flat filter, never a graph walk (section 64).

    `dependency_ids` is this channel's own DIRECT calculated-channel
    dependencies only (never transitive) -- section 23/61: used both for
    the Annotation-List-style human-readable dependency summary and for
    "who depends on me" reverse lookups at delete time (section 25/63).
    """

    id: str
    workspace_id: str
    name: str
    unit: str
    operation: str
    inputs: list[ChannelRef]
    parameters: dict
    dependency_ids: list[str]
    reference_source_id: str
    time: np.ndarray
    values: np.ndarray
    created_at: datetime
    # Phase 5A-UAT4 (DEC-047 clarification): the inherited engineering
    # classification (app.domain.channel_classification.KNOWN_CATEGORIES),
    # computed once at creation time by derive_engineering_type() below --
    # never re-derived from this channel's own (user-editable) `name`.
    engineering_type: str = UNDEFINED
    # Phase 5B (DEC-048): this channel's own waveform-form classification
    # (app.domain.channel_classification.KNOWN_WAVEFORM_FORMS), computed
    # once at creation time by
    # app.domain.channel_classification.derive_waveform_form() -- an RMS
    # channel is always WAVEFORM_FORM_RMS unconditionally (never inherited
    # from its input); every other operation follows its own propagation
    # rule (see derive_waveform_form()'s own docstring). This is the
    # TRUSTED metadata a later RMS-eligibility check reads first, before
    # ever running the algorithmic detector (owner section 11/14).
    waveform_form: str = WAVEFORM_FORM_UNKNOWN
    # DEC-084 Calc Slice 1: this channel's own declared null-handling
    # policy (one of ALL_NULL_POLICIES above) -- a property of THIS
    # calculated channel's definition, never of its source/inputs. Two
    # calculated channels reading the same source may each retain a
    # different policy here simultaneously (DEC-084 point 7).
    null_policy: str = NULL_POLICY_PROPAGATE
    # DEC-084 Calc Slice 2: only meaningful when
    # null_policy == NULL_POLICY_ESTIMATE -- `None` for every other
    # policy (section 18: "clean representation... preferably null/None
    # for irrelevant estimation fields"), enforced by
    # app.services.calculated_channel_service before a channel is ever
    # constructed. `local_mean_radius` is additionally `None` whenever
    # `estimation_method != ESTIMATION_METHOD_LOCAL_MEAN`, even under
    # NULL_POLICY_ESTIMATE.
    estimation_method: str | None = None
    max_gap_value: int | None = None
    max_gap_unit: str | None = None
    local_mean_radius: int | None = None
    # DEC-115 (Line-to-Line Voltage): explicit engineering semantics an
    # operation may DECLARE about its own output, so Per-Unit/Analysis/
    # Compliance never infer them from the channel's (editable) name.
    # `None` for every generic operation -- unchanged behaviour there.
    # `voltage_representation` is one of app.domain.voltage_reference.
    # KNOWN_VOLTAGE_REFERENCES (`line_to_line`/`line_to_ground`);
    # `phase_member` is an app.domain.phase_identity canonical value
    # (`AB`/`BC`/`CA` for a line-to-line output).
    voltage_representation: str | None = None
    phase_member: str | None = None
    # DEC-115: optional id shared by channels created together by one
    # logical operation (e.g. "All Three" VAB/VBC/VCA) -- UI grouping
    # only. Never a dependency: each member stays an ordinary, individually
    # deletable calculated channel.
    creation_batch_id: str | None = None
    # 2G: the client-supplied identity of the CREATION ATTEMPT that produced this channel (reviewed Create only; None for historical channels
    # and for creation paths that supply none). It lets a client whose response was lost recognise its own result reliably, which a channel
    # name alone cannot do when another request could have created the same name.
    creation_attempt_id: str | None = None
    # H1 (2026-12-27): the canonical identity of the REQUEST (not merely the attempt) that produced this channel, bound at create time. It
    # pairs with `creation_attempt_id`: a retry of the same attempt with the same request identity replays; any attempt reused for a
    # materially different request is refused (409 creation_attempt_conflict) before replay. None for legacy / non-reviewed paths and for
    # channels created before H1. Never surfaced in the API response; internal replay authority only.
    creation_request_identity: str | None = None


def evaluate_reverse_polarity(values: np.ndarray) -> np.ndarray:
    return -values


def evaluate_absolute_value(values: np.ndarray) -> np.ndarray:
    return np.abs(values)


def evaluate_multiply_constant(values: np.ndarray, constant: float) -> np.ndarray:
    return values * constant


def evaluate_addition(value_arrays: list[np.ndarray]) -> np.ndarray:
    """`input1 + input2 + ... + inputN` (section 30). Order is preserved
    in the stored definition for reproducibility/expression-display/
    naming (section 10) even though addition is itself commutative --
    but the SUM is naturally order-independent regardless."""
    out = value_arrays[0].copy()
    for arr in value_arrays[1:]:
        out = out + arr
    return out


def evaluate_subtraction(value_arrays: list[np.ndarray]) -> np.ndarray:
    """`input1 - input2 - input3 - ... - inputN`, explicitly LEFT-
    ASSOCIATIVE (section 9/31): `A - B - C`, never `A - (B + C)` (though
    arithmetically these happen to coincide -- computed via sequential
    subtraction, matching the stated semantics directly rather than
    relying on that coincidence)."""
    out = value_arrays[0].copy()
    for arr in value_arrays[1:]:
        out = out - arr
    return out


def evaluate_rms(time: np.ndarray, values: np.ndarray, nominal_frequency_hz: float) -> np.ndarray:
    """Trailing one-cycle TRUE RMS (owner sections 3-9): `RMS(t) =
    sqrt(mean(x^2))` over the trailing window `[t - window, t]`, where
    `window = 1 / nominal_frequency_hz`. The ONLY evaluator in this module
    that reads `time` as well as `values` -- a deliberate, narrow
    exception to every other evaluator's pure `values -> values` contract,
    because RMS is inherently a function of elapsed-TIME window
    membership, never a fixed sample count (section 6/7 -- sample spacing
    is not guaranteed uniform across a whole source recording; see
    app.providers.comtrade's own per-row timestamp construction, which
    means a COMTRADE file's declared multi-rate sections do not force a
    single fixed samples-per-cycle count).

    Output has the SAME LENGTH as the input, never cycle-boundary
    downsampled -- see `CalculatedChannel`'s own docstring for why this
    invariant matters (verbatim `time`/`reference_source_id` inheritance,
    calculated-from-calculated support). Before a complete trailing window
    is available (`time[i] - time[0] < window`), the output is NaN
    (section 8: never a partial/shorter window). A window containing ANY
    non-finite input sample also outputs NaN for that window (section 39:
    never silently drop the invalid sample and renormalize over fewer
    samples -- that would silently change the window's own meaning).

    Two algorithms, chosen automatically by inspecting the actual spacing
    of `time` (never assumed from `nominal_frequency_hz` alone):

    - **Near-uniform sample spacing** (the common case for one COMTRADE
      sampling-rate section): a fully vectorized cumulative-sum rolling
      window, O(N), zero Python-level loop -- satisfying the owner's own
      explicit efficiency requirement (section 38: "rolling sum of
      squares... avoid O(N * window_size)").
    - **Genuinely irregular/multi-rate spacing**: an O(N) two-pointer
      sliding window. Correct because `time` is always monotonic
      non-decreasing (COMTRADE per-row timestamps), so the window's own
      lower bound is itself monotonic non-decreasing as the trailing edge
      advances -- this is what makes one forward pass sufficient, rather
      than a per-sample `searchsorted` (a valid, but strictly more
      expensive, O(N log N) fallback).

    Non-finite samples are tracked as a SEPARATE running/cumulative count,
    never accumulated into the running sum-of-squares directly: a naive
    rolling sum that adds a NaN and later "subtracts it back out" is
    broken (IEEE754 `NaN - NaN = NaN`, so one NaN would poison every
    subsequent window forever, not just the windows that actually contain
    it).
    """
    n = time.shape[0]
    out = np.full(n, np.nan, dtype=np.float64)
    if n == 0:
        return out

    window = 1.0 / nominal_frequency_hz
    finite_mask = np.isfinite(values)
    sq_safe = np.where(finite_mask, values.astype(np.float64) * values.astype(np.float64), 0.0)
    nonfinite_flag = (~finite_mask).astype(np.int64)

    diffs = np.diff(time) if n >= 2 else np.array([], dtype=np.float64)
    uniform = n >= 2 and bool(np.allclose(diffs, np.median(diffs), rtol=1e-6, atol=1e-12))

    # A half-open trailing window, `(t[i] - window, t[i]]` -- excluding the
    # exact left boundary sample, rather than the naively "more inclusive"
    # closed interval `[t[i] - window, t[i]]`. For UNIFORM spacing where
    # `window` happens to be an exact multiple of the sample interval
    # (e.g. exactly 100 samples/cycle at 5 kHz for a 50 Hz window), a
    # closed interval double-counts one sample: the boundary sample at
    # `t[i] - window` and the current sample at `t[i]` are exactly one
    # full period apart and so share the SAME sinusoidal phase, and
    # including both over-weights that phase as the window slides,
    # producing a spurious ~1/N ripple in an otherwise-steady sinusoid's
    # RMS (verified numerically: ripple shrinks linearly as N grows,
    # confirming a discretization artifact of the closed-interval choice,
    # not sensor noise). The half-open interval is exactly one full
    # window's worth of NON-redundant samples (`window / dt` of them,
    # never `+ 1`) and is bit-for-bit ripple-free for a steady nominal-
    # frequency sinusoid -- matching both real digital-relay one-cycle
    # RMS estimator convention and this task's own worked example
    # (section 6: "~100 samples per 20ms" for 5 kHz, not ~101).
    #
    # `_BOUNDARY_EPS` absorbs ordinary floating-point noise in the
    # boundary comparison itself (`t[i] - window` computed by subtraction
    # vs. `t[lo]` computed by the time array's own independent
    # construction can differ by a ULP even when mathematically equal),
    # which would otherwise make the trim fire inconsistently from one
    # sample to the next at an exact cycle boundary and reintroduce the
    # same ripple by a different route.
    _BOUNDARY_EPS = 1e-9

    if uniform:
        dt = float(np.median(diffs))
        window_samples = max(int(round(window / dt)), 1)
        cumsum_sq = np.concatenate(([0.0], np.cumsum(sq_safe)))
        cumsum_nonfinite = np.concatenate(([0], np.cumsum(nonfinite_flag)))

        idx = np.arange(n)
        lo = idx - window_samples + 1
        lo_clipped = np.clip(lo, 0, n)
        count = idx - lo_clipped + 1
        window_sumsq = cumsum_sq[idx + 1] - cumsum_sq[lo_clipped]
        window_nonfinite = cumsum_nonfinite[idx + 1] - cumsum_nonfinite[lo_clipped]

        # Availability is governed by genuinely ELAPSED history, never by
        # `window_samples` alone (section 6/7's own "time-based, not
        # fixed-N" requirement applies even inside this vectorized fast
        # path) -- `lo >= 0` alone would falsely mark one extra leading
        # sample "available" a step early (it has `window_samples` samples
        # accumulated, but they only span `window - dt` of real elapsed
        # time, one sample short of a genuine full window).
        time_available = (time - time[0]) >= (window - _BOUNDARY_EPS)
        available = (lo >= 0) & time_available & (window_nonfinite == 0)

        with np.errstate(invalid="ignore", divide="ignore"):
            rms_values = np.sqrt(window_sumsq / count)
        out[available] = rms_values[available]
        return out

    # Irregular/multi-rate spacing: O(N) two-pointer sliding accumulator.
    lo = 0
    running_sumsq = 0.0
    running_nonfinite = 0
    t0 = time[0]
    for i in range(n):
        while time[lo] <= time[i] - window + _BOUNDARY_EPS:
            running_sumsq -= sq_safe[lo]
            running_nonfinite -= nonfinite_flag[lo]
            lo += 1
        running_sumsq += sq_safe[i]
        running_nonfinite += nonfinite_flag[i]
        if running_nonfinite > 0 or (time[i] - t0) < window - _BOUNDARY_EPS:
            continue
        count = i - lo + 1
        out[i] = np.sqrt(running_sumsq / count)
    return out


def _rocof_valid_intervals(time: np.ndarray, values: np.ndarray) -> tuple[np.ndarray, np.ndarray]:
    """Per-interval `(dt, ok)` for `evaluate_rocof()`.

    Interval `k` (between samples `k` and `k+1`) is usable (`ok`) only if
    both timestamps are finite and strictly increasing (`dt > 0` -- which
    rejects duplicate AND non-monotonic timestamps), both frequency
    samples are finite, and `dt` is not a recording discontinuity
    (`dt <= ROCOF_GAP_FACTOR x median(valid dt)`).
    """
    dt = np.diff(time)
    finite_values = np.isfinite(values)
    with np.errstate(invalid="ignore"):
        basic = np.isfinite(dt) & (dt > 0) & finite_values[:-1] & finite_values[1:]
    if not basic.any():
        return dt, basic
    median_dt = float(np.median(dt[basic]))
    return dt, basic & (dt <= ROCOF_GAP_FACTOR * median_dt)


def rocof_median_interval(time: np.ndarray, values: np.ndarray) -> float | None:
    """Median of the usable sampling intervals (seconds), or `None` if
    there is none -- used by the service to validate a measurement window
    against the recording's real sample spacing."""
    dt, ok = _rocof_valid_intervals(np.asarray(time, dtype=np.float64), np.asarray(values, dtype=np.float64))
    return float(np.median(dt[ok])) if ok.any() else None


def _rocof_axis(t: np.ndarray, f: np.ndarray):
    """The continuous-segment structure `evaluate_rocof()` works on, or
    `None` when no interval is usable.

    A segment is a maximal run of usable intervals. The record is laid on
    a surrogate time axis `key` (cumulative usable `dt`, plus a tiny fixed
    jump across every unusable interval): strictly increasing even when
    the real timestamps are not (duplicates / backwards steps), so one
    global vectorised `searchsorted`/`interp` is valid, while float
    magnitudes stay bounded by the recording duration. Returns
    `(key, valid, seg_lo_key, seg_hi_key, eps)`; `valid` marks samples
    that belong to a segment, `seg_*_key` the key of their segment's
    first / last sample.
    """
    n = t.shape[0]
    dt, ok = _rocof_valid_intervals(t, f)
    if not ok.any():
        return None
    left = np.zeros(n, dtype=bool)
    left[1:] = ok
    right = np.zeros(n, dtype=bool)
    right[:-1] = ok
    valid = left | right
    eps = min(_ROCOF_BOUNDARY_EPS, 0.25 * float(dt[ok].min()))
    key = np.concatenate(([0.0], np.cumsum(np.where(ok, dt, 10.0 * eps))))
    idx = np.arange(n)
    seg_start = np.maximum.accumulate(np.where(right & ~left, idx, -1))
    seg_end = np.minimum.accumulate(np.where(left & ~right, idx, n)[::-1])[::-1]
    seg_start = np.where(valid, seg_start, idx)
    seg_end = np.where(valid, np.minimum(seg_end, n - 1), idx)
    return key, valid, key[seg_start], key[seg_end], eps


def evaluate_rocof(
    time: np.ndarray,
    values: np.ndarray,
    window_s: float,
    method: str = ROCOF_METHOD_FREQUENCY_DIFFERENCE,
) -> np.ndarray:
    """ROCOF in Hz/s from a frequency channel in Hz sampled at `time`
    (seconds), over a CENTERED measurement window of duration `window_s`
    = T. Output has the SAME LENGTH as the input (verbatim `time` /
    `reference_source_id` inheritance, like RMS).

    The window is the measurement itself: ROCOF(t) describes how the
    frequency changed across [t - T/2, t + T/2]. It is not a smoothing
    window applied to a sample-to-sample derivative -- the adjacent-sample
    spacing plays no role beyond placing the window edges.

    **Rolling frequency difference** (`ROCOF_METHOD_FREQUENCY_DIFFERENCE`):

        ROCOF(t) = [f(t + T/2) - f(t - T/2)] / T

    The two window edges rarely coincide with sample instants, so f is
    taken by linear interpolation between the two neighbouring measured
    samples -- valid because the window lies wholly inside one continuous
    run of valid, strictly increasing samples (no gap is bridged). Linear
    interpolation is exact for a linear ramp and second-order accurate
    otherwise. The recorded frequency is differenced only at the two
    edges (that is what this estimator is); it is noise-sensitive to those
    two points -- use the regression for noisy / quantised data.

    **Rolling linear regression** (`ROCOF_METHOD_LINEAR_REGRESSION`): the
    least-squares line f ~ a + b t over the measured samples with
    `|t_k - t| <= T/2` (actual timestamps, never indices; irregular
    spacing weights each sample equally); ROCOF(t) = b, the slope.
    Fewer than 3 samples in the window gives NaN. Computed from windowed
    sums (n, Sx, Sxx, Sy, Sxy) of cumulative sums taken about a per-block
    time origin, so the result stays accurate over long recordings.

    **Availability / boundaries.** The output is calculated at each
    input timestamp where the COMPLETE centered window lies inside one
    continuous segment; everywhere else it is NaN. The window is never
    shortened or shifted. Segments are split by anything unusable -- a
    non-finite sample or timestamp, a duplicate or decreasing timestamp,
    or a gap longer than `ROCOF_GAP_FACTOR x` the median interval -- so
    nothing is ever calculated across invalid data, and a record (or
    segment) shorter than T yields no output at all.
    """
    t = np.asarray(time, dtype=np.float64)
    f = np.asarray(values, dtype=np.float64)
    n = t.shape[0]
    out = np.full(n, np.nan, dtype=np.float64)
    if n < 2:
        return out
    axis = _rocof_axis(t, f)
    if axis is None:
        return out
    key, valid, seg_lo, seg_hi, eps = axis
    half = 0.5 * float(window_s)
    eligible = valid & (key - half >= seg_lo - eps) & (key + half <= seg_hi + eps)
    if not eligible.any():
        return out
    f0 = np.where(valid & np.isfinite(f), f, 0.0)

    if method == ROCOF_METHOD_FREQUENCY_DIFFERENCE:
        upper_q = np.minimum(key[eligible] + half, seg_hi[eligible])
        lower_q = np.maximum(key[eligible] - half, seg_lo[eligible])
        out[eligible] = (np.interp(upper_q, key, f0) - np.interp(lower_q, key, f0)) / (upper_q - lower_q)
        return out

    if method != ROCOF_METHOD_LINEAR_REGRESSION:
        raise ValueError(f"Unknown ROCOF method: {method!r}")

    # Windowed least squares from cumulative sums, taken about a per-block
    # time origin (block length 2T, so a window touches at most 2 blocks)
    # to avoid the catastrophic cancellation of raw sums of large times.
    block_len = 2.0 * float(window_s)
    block = np.floor(key / block_len).astype(np.int64)
    d = key - block * block_len
    y = np.where(valid, f0 - float(f0[valid].mean()), 0.0)
    w = valid.astype(np.float64)

    def cum(v):
        return np.concatenate(([0.0], np.cumsum(v)))

    c_n, c_x, c_xx, c_y, c_xy = cum(w), cum(w * d), cum(w * d * d), cum(y), cum(w * d * y)
    k = key[eligible]
    lo = np.searchsorted(key, k - half - eps, side="left")
    hi = np.searchsorted(key, k + half + eps, side="right")
    mid = np.searchsorted(block, block[hi - 1], side="left")
    mid = np.maximum(mid, lo)  # window inside one block -> piece A is empty
    shift = (block[lo] - block[hi - 1]) * block_len  # piece A's origin -> piece B's origin

    def piece(a, b):
        return c_n[b] - c_n[a], c_x[b] - c_x[a], c_xx[b] - c_xx[a], c_y[b] - c_y[a], c_xy[b] - c_xy[a]

    na, sxa, sxxa, sya, sxya = piece(lo, mid)
    nb, sxb, sxxb, syb, sxyb = piece(mid, hi)
    count = na + nb
    sx = sxa + na * shift + sxb
    sxx = sxxa + 2.0 * shift * sxa + na * shift * shift + sxxb
    sy = sya + syb
    sxy = sxya + shift * sya + sxyb
    with np.errstate(invalid="ignore", divide="ignore"):
        denominator = sxx - sx * sx / count
        slope = (sxy - sx * sy / count) / denominator
    slope[(count < ROCOF_MIN_SAMPLES) | ~(denominator > 0)] = np.nan
    out[eligible] = slope
    return out


def rocof_method_valid(method: object) -> bool:
    return isinstance(method, str) and method in ROCOF_ALL_METHODS


def rocof_window_ms_valid(window_ms: object) -> bool:
    """One of the supported windows exactly (`bool` is rejected explicitly:
    `True == 1` must not pass as a window)."""
    return bool(
        isinstance(window_ms, (int, float))
        and not isinstance(window_ms, bool)
        and window_ms in ROCOF_WINDOWS_MS
    )


def nominal_frequency_valid(nominal_frequency_hz: float) -> bool:
    """Section 30/41: a sensible numeric plausibility bound -- NOT a
    50/60 Hz whitelist. `bool` is explicitly rejected even though Python
    treats it as an `int` subtype (`isinstance(True, int) is True`),
    since a stray boolean in a JSON payload should never silently pass as
    a frequency."""
    return bool(
        isinstance(nominal_frequency_hz, (int, float))
        and not isinstance(nominal_frequency_hz, bool)
        and np.isfinite(nominal_frequency_hz)
        and MIN_NOMINAL_FREQUENCY_HZ <= nominal_frequency_hz <= MAX_NOMINAL_FREQUENCY_HZ
    )


def rms_recording_long_enough(time: np.ndarray, nominal_frequency_hz: float) -> bool:
    """Section 40: True only if the recording spans strictly more than one
    full RMS window -- i.e. at least one output sample would be non-NaN.
    Creation is rejected outright when this is False, rather than
    silently producing an all-NaN channel."""
    if time.shape[0] < 2:
        return False
    window = 1.0 / nominal_frequency_hz
    duration = float(time[-1] - time[0])
    return duration > window


def rms_sampling_dense_enough(time: np.ndarray, nominal_frequency_hz: float) -> bool:
    """Section 41: True only if the median sample spacing implies at least
    MIN_SAMPLES_PER_CYCLE samples within one RMS window -- guards against
    a misleading RMS computed from only 2-3 points per cycle."""
    if time.shape[0] < 2:
        return False
    window = 1.0 / nominal_frequency_hz
    median_dt = float(np.median(np.diff(time)))
    if median_dt <= 0:
        return False
    return (window / median_dt) >= MIN_SAMPLES_PER_CYCLE


def units_compatible(units: list[str | None], engineering_types: list[str] | None = None) -> bool:
    """Phase 1 unit-compatibility rule (section 32/33): every input's unit
    string must be equal (no dimensional conversion -- `kV` and `V` are
    NOT treated as compatible without a proven existing conversion layer,
    which does not exist in this codebase). Missing units get the
    conservative treatment section 33 asks for: ALL missing -> allowed
    (caller then leaves the output unit blank); a MIXTURE of known and
    missing -> rejected outright, never silently allowed through.

    Pre-advanced-features Slice F1 (dimensional-safety guardrail):
    when NO input has a usable unit string at all, this used to fail
    OPEN unconditionally -- numerically possible but dimensionally
    meaningless for e.g. a blank-unit Voltage channel added to a
    blank-unit Current channel. `engineering_types`, when supplied,
    is consulted ONLY in that all-units-blank case, using the exact
    same "known value(s) present -> every input must share the one
    known value" shape as the unit check above (never a second/looser
    rule): a genuine mismatch among KNOWN (non-`UNDEFINED`) engineering
    types -- including a known type mixed with an unclassified
    (`UNDEFINED`) one, since that unclassified input's true dimension
    is simply unproven -- is rejected; all-`UNDEFINED` (nothing known
    about any input) preserves the original permissive behavior.
    Omitting `engineering_types` entirely (the default) preserves the
    exact original behavior for any other caller -- this parameter is
    additive, never a breaking change to this function's own contract.
    """
    known = [u for u in units if u]
    if known:
        return len(known) == len(units) and len(set(known)) == 1
    if not engineering_types:
        return True
    known_types = [t for t in engineering_types if t and t != UNDEFINED]
    if not known_types:
        return True
    return len(known_types) == len(engineering_types) and len(set(known_types)) == 1


def apply_null_policy_to_values(values: np.ndarray, null_policy: str) -> np.ndarray:
    """Return the CALCULATION-LOCAL effective array for one already-
    resolved input, per `null_policy` (DEC-084 point 7/9) -- never
    mutates `values`, never writes back anywhere; the caller's own
    (source or calculated-channel) retained array is always used
    unchanged for every OTHER purpose (display, another calculated
    channel's own evaluation, etc).

    - `NULL_POLICY_ZERO`: every non-finite sample becomes `0.0` in a new
      array (`np.where` -- never a per-sample Python loop, section 27).
    - Every other recognized policy (`NULL_POLICY_PROPAGATE`,
      `NULL_POLICY_REQUIRE_MANUAL`) is an identity pass-through: Propagate
      relies on NumPy's own NaN-propagation for pointwise ops and this
      module's existing windowed-NaN handling for RMS (both already
      correct without transformation); Require Manual has already been
      proven all-finite by the caller before this is ever reached, so
      there is nothing to substitute. Returning `values` itself (no copy)
      keeps Propagate Null's common case allocation-free (section 27).
    """
    if null_policy == NULL_POLICY_ZERO:
        return np.where(np.isfinite(values), values, 0.0)
    return values


def values_all_finite(values: np.ndarray) -> bool:
    """True only if every sample in `values` is finite (DEC-084 point 9:
    `Require Manual Value` creation-time gate) -- a single vectorized
    `np.isfinite(...).all()`, never a per-sample Python loop (section
    27)."""
    return bool(np.isfinite(values).all())


def derive_engineering_type(input_types: list[str]) -> str:
    """Phase 5A-UAT4: the inherited engineering-classification rule for
    every current Phase 5A operation. Deliberately ONE rule, not five --
    it happens to cover Reverse Polarity/Absolute Value/Multiply by
    Constant (exactly one input, so "the common type" trivially IS that
    input's own type) and Addition/Subtraction (2+ inputs, common type
    required) identically, with no per-operation branching needed.

    Never guesses from a calculated channel's own (user-editable) `name`
    -- the owner's own explicit requirement. Reuses
    app.domain.channel_classification.UNDEFINED as the one shared
    "not confidently known" sentinel, never a second/local definition of
    the same idea; a calculated-from-calculated channel is classified by
    passing its own already-derived `engineering_type` back into this
    function as one of its inputs, so the inheritance rule composes
    correctly through arbitrarily deep chains with no separate
    transitive-propagation logic required.

    Conservative by construction (mirrors classify_analog_channel's own
    "never guess" philosophy): every input must share the exact same
    KNOWN (non-UNDEFINED) type for that type to be inherited; an empty
    list, any UNDEFINED input, or a genuine mismatch (e.g. Voltage
    combined with Current -- unreachable today since units_compatible()
    already rejects that pairing for multi-input operations before this
    is even called, but never assumed here) all conservatively yield
    UNDEFINED rather than a guess.
    """
    if not input_types:
        return UNDEFINED
    first = input_types[0]
    if first == UNDEFINED:
        return UNDEFINED
    if all(t == first for t in input_types):
        return first
    return UNDEFINED


#: Outcomes of `timebase_alignment_screen`: the part of the alignment proof that needs no sample comparison.
ALIGNMENT_PROVEN = "proven"
ALIGNMENT_REFUTED = "refuted"
ALIGNMENT_NEEDS_SAMPLES = "needs_samples"


def timebase_alignment_screen(
    ref_a: str,
    elapsed_a: np.ndarray,
    start_epoch_a: float | None,
    ref_b: str,
    elapsed_b: np.ndarray,
    start_epoch_b: float | None,
) -> str:
    """The sample-free first part of `timebases_aligned`, factored out of it unchanged so a read-only preflight can tell
    "proven" and "refuted" apart from "the sample coordinates must still be compared" (D-5: metadata equality never
    substitutes for that comparison). `timebases_aligned` itself is this screen followed by the sample comparison, so the
    two cannot disagree. Reads no array element: only the shapes."""
    if ref_a == ref_b:
        return ALIGNMENT_PROVEN
    if start_epoch_a is None or start_epoch_b is None:
        return ALIGNMENT_REFUTED
    if elapsed_a.shape != elapsed_b.shape:
        return ALIGNMENT_REFUTED
    return ALIGNMENT_NEEDS_SAMPLES


def timebases_aligned(
    ref_a: str,
    elapsed_a: np.ndarray,
    start_epoch_a: float | None,
    ref_b: str,
    elapsed_b: np.ndarray,
    start_epoch_b: float | None,
) -> bool:
    """The owner's explicit time-alignment guardrail, section 1-8: two
    channels may participate in the SAME multi-input calculation only if
    every one of their sample instants is PROVEN to correspond -- same
    sample count and same nominal sampling rate are explicitly
    insufficient (section 5/6/7), and no interpolation/resampling/
    cropping-to-overlap is ever performed to make an otherwise-
    incompatible pair usable (section 8).

    Two fast, honest paths, in order:

    1. **Same `reference_source_id`** -- structurally, PROVABLY aligned,
       not merely assumed (section 3 of the guardrail: "Verify this
       guarantee in the current backend"). Every analog channel of one
       COMTRADE source shares exactly one `waveform_data["time"]` pandas
       column (see app.domain.disturbance_record's own docstring/module
       structure) -- there is no per-channel time array anywhere in this
       codebase's source model. Every Phase 5A operation only transforms
       VALUES, never `time`, so a calculated channel's own `elapsed_time`
       is always numerically IDENTICAL to (never a modified copy of)
       whichever input first established it -- so this identity check is
       sufficient on its own, with no array comparison needed, for any
       two channels (source or calculated) sharing one
       `reference_source_id`.

    2. **Different `reference_source_id`** -- section 4: rejected UNLESS
       the backend can PROVE identical sample instants. "Proof" here means
       comparing true ABSOLUTE instants (`source.start_time + elapsed`),
       not raw elapsed arrays (section 2: "Do not compare merely what is
       visually displayed on the X axis" -- two independently-triggered
       recordings can trivially have numerically identical ELAPSED arrays,
       e.g. both starting at t=0 at the same rate, without representing
       the same physical instants at all). If either source's own
       `start_time` is unknown (`None`), there is nothing to prove
       alignment with, so this returns `False` -- never optimistically
       `True`. Compared with `TIME_ALIGNMENT_TOLERANCE_SECONDS` (see
       constant comment -- the minimum honest value given float64 precision
       at Unix-epoch magnitudes). Never a loose tolerance that papers over
       genuine misalignment.

       Comparison formula: `elapsed_diff + epoch_diff` vs 0 -- NOT
       `(start_epoch + elapsed)` per source.  The latter loses sub-ULP
       precision in the elapsed component (adding a small elapsed value to
       a large epoch rounds the sum to ~238 ns precision at 1.7e9 s).  The
       improved form preserves elapsed precision (sub-femtosecond for
       typical 0-10 s recording durations); only epoch_diff is limited to
       ~238 ns, which is covered by the tolerance.
    """
    screen = timebase_alignment_screen(ref_a, elapsed_a, start_epoch_a, ref_b, elapsed_b, start_epoch_b)
    if screen is not ALIGNMENT_NEEDS_SAMPLES:
        return screen is ALIGNMENT_PROVEN
    epoch_diff = start_epoch_a - start_epoch_b    # scalar; ~238 ns precision at 1.7e9 s
    elapsed_diff = elapsed_a - elapsed_b           # array; sub-femtosecond precision
    return bool(np.allclose(elapsed_diff + epoch_diff, 0.0, rtol=0.0, atol=TIME_ALIGNMENT_TOLERANCE_SECONDS))


def would_create_cycle(dependency_map: dict[str, list[str]], candidate_id: str, new_dependency_ids: list[str]) -> bool:
    """True if adding edges `candidate_id -> each of new_dependency_ids`
    would introduce a cycle into `dependency_map` (a directed graph:
    calculated-channel id -> its own DIRECT dependency ids) -- section
    24/85.

    Structurally unreachable via the real one-shot creation API today
    (see `CalculatedChannel`'s own docstring on immutability: every
    referenced dependency must already exist as a stored, immutable
    channel before `candidate_id` is even minted, so no back-edge to a
    not-yet-existing id can ever be formed) -- kept as an explicit,
    correctly-implemented, independently-testable guard for defense in
    depth and for any future mutation path, per the task's own explicit
    instruction ("Even if current UI creation flow makes cycles unlikely,
    backend/domain validation must reject them").

    Plain reachability DFS from the proposed new dependencies back toward
    `candidate_id` -- O(V+E) in the dependency graph, never recursive
    (an explicit stack, so a very deep chain cannot exhaust the Python
    call stack).
    """
    visited: set[str] = set()
    stack = list(new_dependency_ids)
    while stack:
        node = stack.pop()
        if node == candidate_id:
            return True
        if node in visited:
            continue
        visited.add(node)
        stack.extend(dependency_map.get(node, []))
    return False


# ---------------------------------------------------------------------------
# DEC-202 (Slice 3): single-phase fundamental power evaluator
# ---------------------------------------------------------------------------

def evaluate_power_channel(
    operation: str,
    v_time: np.ndarray,
    v_values: np.ndarray,
    v_scale_to_si: float,
    i_values: np.ndarray,
    i_scale_to_si: float,
    nominal_frequency_hz: float,
) -> np.ndarray:
    """Time-varying P(t) [MW], Q(t) [Mvar] or |S|(t) [MVA] from
    instantaneous voltage and current waveforms.

    Algorithm (DEC-201 + DEC-PWR-003):
      1. Scale both waveforms to SI base units (V, A) using the supplied
         scale factors (from engineering_units.parse_engineering_unit).
      2. Compute sliding fundamental RMS phasors V_1(t) and I_1(t) via
         the trailing one-cycle DFT window (compute_sliding_phasor).
         Both share the same time array -- alignment was proven by the
         service layer before this is ever called.
      3. Compute complex power S(t) = V_1(t) × conj(I_1(t)) element-wise.
      4. Extract Re(S) / Im(S) / |S| and convert to MW / Mvar / MVA by
         dividing by 1e6.

    NaN propagation: wherever either phasor is unavailable (NaN+NaN*j), the
    power output is also NaN -- the sliding phasor's own availability mask
    already handles the leading warm-up region and non-finite input samples.

    Sign convention: passive (DEC-PWR-003).
      P > 0 = element absorbs active power.
      Q > 0 = inductive load (lagging).
    Reversing the current phasor negates both P and Q (the conjugate
    operand is always I, never V -- reversing I reverses the phasor,
    not the conjugate side).
    """
    from app.domain.sliding_phasor import compute_sliding_phasor

    v_si = v_values * v_scale_to_si if v_scale_to_si != 1.0 else v_values
    i_si = i_values * i_scale_to_si if i_scale_to_si != 1.0 else i_values

    vr = compute_sliding_phasor(v_time, v_si, nominal_frequency_hz)
    ir = compute_sliding_phasor(v_time, i_si, nominal_frequency_hz)

    s_complex = vr.phasor * np.conj(ir.phasor)

    if operation == OP_ACTIVE_POWER:
        raw = np.real(s_complex)
    elif operation == OP_REACTIVE_POWER:
        raw = np.imag(s_complex)
    else:
        raw = np.abs(s_complex)

    return raw / 1_000_000.0


# ---------------------------------------------------------------------------
# DEC-208 (Phase E-2A): three-phase fundamental power evaluator
# ---------------------------------------------------------------------------

def evaluate_three_phase_power_channel(
    operation: str,
    time: np.ndarray,
    v1_values: np.ndarray,
    v1_scale_to_si: float,
    i1_values: np.ndarray,
    i1_scale_to_si: float,
    v2_values: np.ndarray,
    v2_scale_to_si: float,
    i2_values: np.ndarray,
    i2_scale_to_si: float,
    v3_values: np.ndarray,
    v3_scale_to_si: float,
    i3_values: np.ndarray,
    i3_scale_to_si: float,
    nominal_frequency_hz: float,
) -> np.ndarray:
    """Time-varying three-phase P(t) [MW], Q(t) [Mvar] or |S|(t) [MVA].

    Algorithm (DEC-208, DEC-PWR-002/003):
      1. Scale each waveform to SI (V, A) with its supplied scale factor.
      2. Compute six sliding fundamental RMS phasors — V1(t), I1(t), V2(t),
         I2(t), V3(t), I3(t) — via the trailing one-cycle DFT window.
         All share one `time` array; caller proves alignment (timebases_aligned)
         before invoking this function.
      3. S_total(t) = Σ V_k(t) · conj(I_k(t))  (complex, element-wise sum).
      4. P = Re(S_total), Q = Im(S_total), |S| = abs(S_total) (geometric, DEC-PWR-002).
      5. Convert to MW / Mvar / MVA by dividing by 1e6.

    Null policy (DEC-208 propagate):
      If ANY of the six phasors is unavailable (NaN+NaN·j) at sample t, the
      output is NaN at t.  The sliding phasor engine sets phasor to NaN+NaN·j
      wherever .available is False, so NaN arithmetic propagates automatically
      through step 3-4; no partial sum of <3 phases is ever silently returned.

    Sign convention: passive (DEC-PWR-003).
      P > 0 = three-phase element absorbs active power.
      Q > 0 = inductive (lagging) load.

    Inputs:
      operation         -- OP_ACTIVE_POWER | OP_REACTIVE_POWER | OP_APPARENT_POWER
                           or their THREE_PHASE_POWER_OPERATIONS equivalents
      time              -- shared elapsed-time array (seconds)
      v1/i1, v2/i2, v3/i3 -- phase 1/2/3 voltage and current raw sample arrays,
                             each paired with its SI scale factor
      nominal_frequency_hz -- fundamental frequency for the DFT window (default 50 Hz)

    Returns:
      np.ndarray, same length as `time`, in MW/Mvar/MVA.
    """
    from app.domain.sliding_phasor import compute_sliding_phasor

    def _si(values: np.ndarray, scale: float) -> np.ndarray:
        return values * scale if scale != 1.0 else values

    v1r = compute_sliding_phasor(time, _si(v1_values, v1_scale_to_si), nominal_frequency_hz)
    i1r = compute_sliding_phasor(time, _si(i1_values, i1_scale_to_si), nominal_frequency_hz)
    v2r = compute_sliding_phasor(time, _si(v2_values, v2_scale_to_si), nominal_frequency_hz)
    i2r = compute_sliding_phasor(time, _si(i2_values, i2_scale_to_si), nominal_frequency_hz)
    v3r = compute_sliding_phasor(time, _si(v3_values, v3_scale_to_si), nominal_frequency_hz)
    i3r = compute_sliding_phasor(time, _si(i3_values, i3_scale_to_si), nominal_frequency_hz)

    s_total = (
        v1r.phasor * np.conj(i1r.phasor)
        + v2r.phasor * np.conj(i2r.phasor)
        + v3r.phasor * np.conj(i3r.phasor)
    )

    if operation in (OP_ACTIVE_POWER, OP_THREE_PHASE_ACTIVE_POWER):
        raw = np.real(s_total)
    elif operation in (OP_REACTIVE_POWER, OP_THREE_PHASE_REACTIVE_POWER):
        raw = np.imag(s_total)
    else:
        raw = np.abs(s_total)

    return raw / 1_000_000.0

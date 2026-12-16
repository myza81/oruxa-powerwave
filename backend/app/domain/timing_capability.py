"""The shared timing-capability resolver (ER-D3 / D3-OD2, D3-S1).

ONE pure place that answers "what may a recording's timing support?" -- the timing-basis dimension of the engineering-capability architecture
that RICI-2B (DEC-223) and the measurement-availability work will extend. There is no ER-specific and no index-specific engine: every consumer
asks `evaluate_operation(facts, operation)` and acts on the verdict.

Design (D3-OD2, Option D):

* `waveform_data["time"]` stays the single authoritative NATIVE COORDINATE array; nothing is copied, renumbered or mutated.
* `coordinate_basis` says what a coordinate IS: `seconds` (the default, every recording that exists today) or `sample_index` (a position in
  the recorded sequence; no physical time scale). It is additive and defaults to `seconds`, so every existing recording is unchanged.
* A verdict uses the DEC-223 disposition vocabulary (normal / qualified / refused). This dimension decides ONLY what is mathematically
  forced: an operation that computes a rate, a window in seconds or a duration cannot be performed on a coordinate that has no physical time
  scale. No qualified (approximate) disposition is decided here -- those belong to the owner reviews that follow (RICI-2B-2, RICI-2C, ER-D5).
* Other dimensions (conversion evidence, calibration, timing provenance) attach later as further inputs to the same `evaluate_operation`;
  the BEN5K conversion-evidence input is carried through unchanged (DEC-213 status handling is not touched).

Cost: a verdict is a dictionary lookup and a string comparison. Frequent interactions (range retrieval, cursor lookup, rendering) are
unit-agnostic primitives and never call the resolver.
"""

from __future__ import annotations

from dataclasses import dataclass

COORDINATE_BASIS_SECONDS = "seconds"
COORDINATE_BASIS_SAMPLE_INDEX = "sample_index"
ALL_COORDINATE_BASES = (COORDINATE_BASIS_SECONDS, COORDINATE_BASIS_SAMPLE_INDEX)

#: `TimingInformation.timing_reference` / `SourceMetadata.timing_reference` value of a sample-index recording. It maps to its own
#: `index_only` Time Group bucket (app.domain.time_grouping), never to the elapsed-seconds bucket.
TIMING_REFERENCE_SAMPLE_INDEX = "sample_index"

# DEC-223 disposition vocabulary.
DISPOSITION_NORMAL = "normal"
DISPOSITION_QUALIFIED = "qualified"
DISPOSITION_REFUSED = "refused"

REASON_NO_PHYSICAL_TIME_SCALE = "no_physical_time_scale"
REASON_INDEX_AXIS_NOT_SUPPORTED_YET = "index_axis_not_supported_yet"
REASON_UNKNOWN_COORDINATE_BASIS = "unknown_coordinate_basis"

# Operations. Each is a distinct consumer family so a typed refusal can name what was refused.
OP_NATIVE_SAMPLE_ACCESS = "native_sample_access"
OP_COORDINATE_DELTA = "coordinate_delta"
OP_SAME_RECORDING_ARITHMETIC = "same_recording_arithmetic"
OP_TIME_DELTA = "time_delta_seconds"
OP_RMS = "rms"
OP_FREQUENCY_ROCOF = "frequency_rocof"
OP_PHASOR = "phasor"
OP_OVERCURRENT = "overcurrent"
OP_IMPEDANCE_DISTANCE = "impedance_distance"
OP_OSCILLATION = "oscillation"
OP_EVENT_DETECTION = "event_detection"
OP_COMPLIANCE = "compliance_measurement"
OP_ALIGNMENT_OFFSET = "alignment_offset_seconds"
OP_TABLE_TIME_AXIS = "table_time_axis"


@dataclass(frozen=True, slots=True)
class _Rule:
    #: True when the operation is mathematically undefined without a physical time scale (a rate, a window or an offset in seconds).
    needs_physical_time_scale: bool
    #: A refusal that is a limitation of the CURRENT presentation, not of the mathematics (the operation becomes possible later).
    interim_reason: str | None = None
    label: str = ""


_RULES: dict[str, _Rule] = {
    OP_NATIVE_SAMPLE_ACCESS: _Rule(False, label="reading native samples"),
    OP_COORDINATE_DELTA: _Rule(False, label="a coordinate difference in native units"),
    OP_SAME_RECORDING_ARITHMETIC: _Rule(False, label="sample-wise arithmetic within one recording"),
    OP_TIME_DELTA: _Rule(True, label="a time difference in seconds"),
    OP_RMS: _Rule(True, label="an RMS over a window of one nominal cycle"),
    OP_FREQUENCY_ROCOF: _Rule(True, label="a rate of change of frequency"),
    OP_PHASOR: _Rule(True, label="a phasor estimate"),
    OP_OVERCURRENT: _Rule(True, label="an overcurrent analysis"),
    OP_IMPEDANCE_DISTANCE: _Rule(True, label="an impedance or distance analysis"),
    OP_OSCILLATION: _Rule(True, label="an oscillation spectrum"),
    OP_EVENT_DETECTION: _Rule(True, label="event detection"),
    OP_COMPLIANCE: _Rule(True, label="a compliance measurement"),
    OP_ALIGNMENT_OFFSET: _Rule(True, label="an alignment offset or t0 in seconds"),
    OP_TABLE_TIME_AXIS: _Rule(False, interim_reason=REASON_INDEX_AXIS_NOT_SUPPORTED_YET, label="a time-addressed table"),
}
ALL_OPERATIONS = tuple(_RULES)


@dataclass(frozen=True, slots=True)
class TimingFacts:
    """What the resolver needs from a recording. Only the coordinate basis today; further timing facts attach here."""

    coordinate_basis: str = COORDINATE_BASIS_SECONDS

    @property
    def has_physical_time_scale(self) -> bool:
        return self.coordinate_basis == COORDINATE_BASIS_SECONDS


@dataclass(frozen=True, slots=True)
class CapabilityVerdict:
    operation: str
    disposition: str
    reason_code: str | None = None
    message: str | None = None

    @property
    def allowed(self) -> bool:
        return self.disposition != DISPOSITION_REFUSED


def evaluate_operation(facts: TimingFacts, operation: str) -> CapabilityVerdict:
    """The verdict for one operation. An unknown basis is refused for every operation that is not a basis-free primitive (fail closed); an
    unknown operation is a programming error."""
    rule = _RULES[operation]
    basis = facts.coordinate_basis
    if basis not in ALL_COORDINATE_BASES:
        if not rule.needs_physical_time_scale and rule.interim_reason is None:
            return CapabilityVerdict(operation, DISPOSITION_NORMAL)
        return CapabilityVerdict(operation, DISPOSITION_REFUSED, REASON_UNKNOWN_COORDINATE_BASIS,
                                 f"This recording's coordinate basis ('{basis}') is not recognised, so {rule.label} is not available.")
    if basis == COORDINATE_BASIS_SECONDS:
        return CapabilityVerdict(operation, DISPOSITION_NORMAL)
    if rule.needs_physical_time_scale:
        return CapabilityVerdict(
            operation, DISPOSITION_REFUSED, REASON_NO_PHYSICAL_TIME_SCALE,
            f"This recording's samples are positioned by sample index and have no physical time scale, so {rule.label} cannot be computed.",
        )
    if rule.interim_reason is not None:
        return CapabilityVerdict(
            operation, DISPOSITION_REFUSED, rule.interim_reason,
            f"{rule.label[0].upper()}{rule.label[1:]} is not available for a sample-index recording yet.",
        )
    return CapabilityVerdict(operation, DISPOSITION_NORMAL)


def timing_capabilities(facts: TimingFacts) -> dict[str, CapabilityVerdict]:
    """Every operation's verdict for a recording (the capability summary; for display or API, never for a hot path)."""
    return {operation: evaluate_operation(facts, operation) for operation in ALL_OPERATIONS}

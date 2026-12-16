"""API response/error DTOs for the Phase 1 COMTRADE source/channel API.

Deliberately excludes any waveform/sample array field -- see
docs/project-memory/MIGRATION_PLAN.md Sec 8 (API response size discipline).
Converts explicitly from app.domain.source.SourceMetadata rather than
relying on blanket from_attributes mapping, since the wire shape nests
timing/sampling information under "timebase" while the domain object keeps
those fields flat.
"""

from __future__ import annotations

from datetime import datetime

from pydantic import BaseModel, ConfigDict, computed_field, field_serializer, Field

from app.domain.time_reference import source_timestamp_utc, effective_timing_reference
from app.domain.channel_classification import UNDEFINED
from app.domain.engineering_units import DisplayAxis, resolve_display_axis, resolve_per_unit_display_axis
from app.domain.source import SourceMetadata
from app.domain.reference_side import ReferenceSide
from app.domain.source_timezone import TimeBasis, canonical_utc, resolve_time_basis


class AnalogChannelOut(BaseModel):
    """Full analog channel record, including engineering fields (scale/offset)
    that the Phase 1 frontend's primary browsing table deliberately does not
    display (UAT feedback: little browsing value) but which stay in the API
    and domain model -- see
    docs/project-memory/MIGRATION_PLAN.md's Phase 1 refinement record.
    `engineering_type` is computed once, backend-side (app.domain.channel_classification),
    never re-derived client-side.

    `engineering_quantity` (Engineering Quantity enhancement, DEC-077) is a
    trailing, fully additive field carrying the richer, user-selected
    quantity (e.g. "Voltage Angle") a CSV/Excel Waveform column may now
    carry -- `"Undefined"` for every COMTRADE/calculated channel today
    (neither provider sets it), and for a CSV/Excel channel the engineer
    never classified. Always resolves to the same `engineering_type` via
    `app.domain.channel_classification.broad_engineering_type()`.
    """

    model_config = ConfigDict(from_attributes=True)

    name: str
    index: int
    unit: str
    engineering_type: str
    engineering_quantity: str = UNDEFINED
    phase: str | None = None
    scale: float
    offset: float
    primary_ratio: float | None = None
    secondary_ratio: float | None = None
    measurement_side: ReferenceSide = "unknown"
    # Stage 3B-1 (DEC-213): calibration authority summary; null = not assessed.
    calibration_status: str | None = None
    calibration_reason: str | None = None

    def _display_axis(self) -> DisplayAxis:
        return resolve_display_axis(self.engineering_type, self.engineering_quantity, self.unit)

    def _per_unit_display_axis(self) -> DisplayAxis:
        return resolve_per_unit_display_axis(self.engineering_type, self.engineering_quantity)

    # Event Reconstruction Grouped Measurement View (DEC-131): additive,
    # computed by app.domain.engineering_units.resolve_display_axis() from
    # this channel's own engineering_type/engineering_quantity/unit.
    # Channels with the same non-null `display_axis_key` may share one Y
    # axis; quantity/unit are the axis title parts. Every pre-existing
    # field is unchanged.
    @computed_field
    @property
    def display_axis_key(self) -> str | None:
        return self._display_axis().key

    @computed_field
    @property
    def display_axis_quantity(self) -> str:
        return self._display_axis().quantity

    @computed_field
    @property
    def display_axis_unit(self) -> str:
        return self._display_axis().unit

    # Event Reconstruction Per-Unit Display (DEC-138): additive -- the
    # display axis this channel's values take once converted to per unit
    # (app.domain.engineering_units.resolve_per_unit_display_axis()).
    # Meaningful only when the channel's per-unit resolution is
    # "configured"; whether it is converted is never decided here.
    @computed_field
    @property
    def per_unit_display_axis_key(self) -> str | None:
        return self._per_unit_display_axis().key

    @computed_field
    @property
    def per_unit_display_axis_quantity(self) -> str:
        return self._per_unit_display_axis().quantity

    @computed_field
    @property
    def per_unit_display_axis_unit(self) -> str:
        return self._per_unit_display_axis().unit


class DigitalChannelOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    name: str
    index: int
    normal_state: int
    # Phase 4A: "triggered" | "never_triggered" | "spare" -- computed once
    # at import time (app.domain.digital_classification), never re-derived
    # per request. See DigitalChannelSummary's own docstring.
    classification: str


#: DEC-122: the canonical instant of a stored recording timestamp, as
#: timezone-aware UTC (serialized "...Z"). `start_time`/`trigger_time`
#: stay exactly as stored (naive for COMTRADE without time_code, aware for
#: BEN/declared offsets); these companions resolve the source timezone
#: (DEC-121, app.domain.source_timezone) so a display layer can convert
#: verified instants to ONE display timezone without re-implementing that policy.
#: Explicit UNKNOWN has no canonical companions, even if raw clock digits exist.
def _canonical(value: datetime | None, time_basis: TimeBasis | None = None) -> datetime | None:
    return canonical_utc(value, time_basis=time_basis) if value is not None else None


class TimeReferenceUpdateRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")
    # Required: null explicitly restores raw time; an omitted field is not a reset.
    offset_minutes: int | None = Field(..., strict=True, ge=-720, le=840, multiple_of=15)


class TimeReferenceInterpretationOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)
    offset_minutes: int
    assigned_at: datetime
    provenance: str


class _RecorderClockOut(BaseModel):
    """Keep the normalized microsecond clock precision, including zero fractions.

    Verified-source serialization and Python-mode model dumps are unchanged.
    """

    @field_serializer("start_time", "trigger_time", mode="wrap", check_fields=False)
    def serialize_recorder_clock(self, value, handler, info):
        if info.mode == "json" and self.time_basis == TimeBasis.UNKNOWN and value is not None:
            return value.isoformat(timespec="microseconds")
        return handler(value)


class TimebaseOut(_RecorderClockOut):
    timing_reference: str
    start_time: datetime | None
    trigger_time: datetime | None
    start_time_utc: datetime | None = None
    trigger_time_utc: datetime | None = None
    time_basis: TimeBasis | None = None
    time_reference_interpretation: TimeReferenceInterpretationOut | None = None
    time_reference_revision: int = 0
    effective_timing_reference: str | None = None
    sample_count: int
    #: None for a sample-index recording (D3-S1): its coordinates are positions, never seconds. Read `coordinate_basis`.
    duration_seconds: float | None
    elapsed_start_seconds: float | None
    elapsed_end_seconds: float | None
    #: What a native coordinate IS: `seconds` (default; every recording today) or `sample_index` (no physical time scale; D3-S1).
    coordinate_basis: str = "seconds"
    #: D3-S3: first/last native coordinate of a `sample_index` recording (presentation extent); None for a seconds recording.
    coordinate_start: float | None = None
    coordinate_end: float | None = None
    sampling_rates: list[float]
    samples_per_rate: list[int]
    # Time of Day (additive): mirrors `SourceMetadata.time_of_day_
    # reference_seconds` verbatim -- `None` for every source except a
    # `timing_reference == "time_of_day"` one. This is the ONE piece of
    # metadata the frontend needs to derive its own Time-of-Day clock-
    # time presentation (waveform axis/cursor/ruler) without recomputing
    # or guessing it; never combined with a real calendar date.
    time_of_day_reference_seconds: float | None = None


class SourceSummaryOut(_RecorderClockOut):
    """Identity/status summary -- the shape returned by upload, list, and get-one.

    Phase 3B: `duration_seconds`/`sample_count` were added here (purely
    additive -- both already existed on `SourceMetadata`/`ActiveSource`,
    computed once at import time; no new storage, no new computation, no
    change to any existing field) so the Recordings page's list table can
    show a real Duration column without an extra per-row `.../channels`
    request for every listed recording.

    Phase 3B-UAT5: `timing_reference`/`start_time`/`trigger_time`/
    `sampling_rates` were added the same way -- all four already existed
    on `SourceMetadata` (mirrored on `TimebaseOut` below), computed once
    at import time; no new storage, no new computation. This lets the
    Recordings page's per-recording "Details" panel render from the
    SAME already-fetched `GET .../sources` list response, with zero
    additional `.../channels` request needed just to show recording
    metadata.

    Slice 1 (CSV/Excel ingestion, DEC-072): `file_size_bytes` was added
    the same way -- already existed on `SourceMetadata` (captured once
    at import time as the combined cfg+dat byte size, since the raw
    upload bytes themselves are never retained past the request), no new
    storage, no new computation. Lets the Recording Events table's File
    Size column render for COMTRADE sources from this SAME response, the
    same way it already does for a preparation-source row (see
    `app.schemas.preparation_session.PreparationSessionSummaryOut`, a
    deliberately separate, smaller schema for that different resource
    kind rather than reshaping this one).
    """

    source_id: str
    workspace_id: str
    provider_type: str
    original_filenames: list[str]
    status: str = "ready"
    created_at: datetime
    file_size_bytes: int
    station_name: str
    recorder_name: str
    nominal_frequency: float
    analog_channel_count: int
    digital_channel_count: int
    duration_seconds: float | None
    elapsed_start_seconds: float | None
    elapsed_end_seconds: float | None
    sample_count: int
    timing_reference: str
    start_time: datetime | None
    trigger_time: datetime | None
    # DEC-122 canonical companions -- see `_canonical()` above.
    start_time_utc: datetime | None = None
    trigger_time_utc: datetime | None = None
    time_basis: TimeBasis | None = None
    time_reference_interpretation: TimeReferenceInterpretationOut | None = None
    time_reference_revision: int = 0
    effective_timing_reference: str | None = None
    sampling_rates: list[float]
    # Time of Day (Recording Events metadata display fix): mirrors
    # `SourceMetadata.time_of_day_reference_seconds` verbatim, same as
    # `TimebaseOut` above -- `None` for every source except a
    # `timing_reference == "time_of_day"` one. Added so the Recording
    # Events list row (which renders from THIS summary shape, not
    # `TimebaseOut`) can display a Time of Day source's clock-time
    # origin without a fabricated date, instead of the `start_time`
    # field alone (deliberately `None` for a non-absolute source).
    time_of_day_reference_seconds: float | None = None
    # Time-identity presentation fix: `timing_reference` alone collapses
    # `elapsed_numeric`/`sample_index`/`repeated_timestamp_precision_loss`
    # (reconstructed-but-not-absolute)/`manual` into one generic
    # "relative_elapsed" bucket -- there is no way for a display-layer
    # consumer to tell these apart, or to know a CSV/Excel source even
    # HAD a named interpreter, from `timing_reference` alone. Mirrors
    # `SourceMetadata.preparation_provenance["interpreter_id"]` verbatim
    # (already computed at conversion time, never re-derived) -- `None`
    # for every COMTRADE source (native import, no CSV/Excel interpreter
    # concept exists). Populated for every CSV/Excel source regardless of
    # family; a display-layer consumer only ever consults it once
    # `start_time`/`time_of_day_reference_seconds` are both already
    # absent, so it is simply unused (harmless) for `absolute`/
    # `time_of_day` sources, which are already fully disambiguated by
    # those two fields.
    preparation_interpreter_id: str | None = None

    @classmethod
    def from_domain(cls, source: SourceMetadata) -> "SourceSummaryOut":
        return cls(
            source_id=source.source_id,
            workspace_id=source.workspace_id,
            provider_type=source.provider_type,
            original_filenames=list(source.original_filenames),
            created_at=source.created_at,
            file_size_bytes=source.file_size_bytes,
            station_name=source.station_name,
            recorder_name=source.recorder_name,
            nominal_frequency=source.nominal_frequency,
            analog_channel_count=len(source.analog_channels),
            digital_channel_count=len(source.digital_channels),
            duration_seconds=source.duration_seconds,
            elapsed_start_seconds=source.elapsed_start_seconds,
            elapsed_end_seconds=source.elapsed_end_seconds,
            sample_count=source.sample_count,
            timing_reference=source.timing_reference,
            effective_timing_reference=effective_timing_reference(source),
            time_reference_revision=source.time_reference_revision,
            time_basis=resolve_time_basis(source.start_time or source.trigger_time, source.time_basis),
            time_reference_interpretation=(TimeReferenceInterpretationOut.model_validate(source.time_reference_interpretation) if source.time_reference_interpretation else None),
            start_time=source.start_time,
            trigger_time=source.trigger_time,
            start_time_utc=source_timestamp_utc(source, "start_time"),
            trigger_time_utc=source_timestamp_utc(source, "trigger_time"),
            sampling_rates=list(source.sampling_rates),
            time_of_day_reference_seconds=source.time_of_day_reference_seconds,
            preparation_interpreter_id=(
                source.preparation_provenance.get("interpreter_id")
                if source.preparation_provenance else None
            ),
        )


class SourceChannelsOut(BaseModel):
    """The Phase 1 payload: one source's summary + timebase + full channel list."""

    source: SourceSummaryOut
    timebase: TimebaseOut
    analog_channels: list[AnalogChannelOut]
    digital_channels: list[DigitalChannelOut]

    @classmethod
    def from_domain(cls, source: SourceMetadata) -> "SourceChannelsOut":
        return cls(
            source=SourceSummaryOut.from_domain(source),
            timebase=TimebaseOut(
                timing_reference=source.timing_reference,
                effective_timing_reference=effective_timing_reference(source),
                time_reference_revision=source.time_reference_revision,
                time_basis=resolve_time_basis(source.start_time or source.trigger_time, source.time_basis),
                time_reference_interpretation=(TimeReferenceInterpretationOut.model_validate(source.time_reference_interpretation) if source.time_reference_interpretation else None),
                start_time=source.start_time,
                trigger_time=source.trigger_time,
                start_time_utc=source_timestamp_utc(source, "start_time"),
                trigger_time_utc=source_timestamp_utc(source, "trigger_time"),
                sample_count=source.sample_count,
                duration_seconds=source.duration_seconds,
                elapsed_start_seconds=source.elapsed_start_seconds,
                elapsed_end_seconds=source.elapsed_end_seconds,
                coordinate_basis=source.coordinate_basis,
                coordinate_start=source.coordinate_start, coordinate_end=source.coordinate_end,
                sampling_rates=list(source.sampling_rates),
                samples_per_rate=list(source.samples_per_rate),
                time_of_day_reference_seconds=source.time_of_day_reference_seconds,
            ),
            analog_channels=[
                AnalogChannelOut.model_validate(ch) for ch in source.analog_channels
            ],
            digital_channels=[
                DigitalChannelOut.model_validate(ch) for ch in source.digital_channels
            ],
        )


class ErrorOut(BaseModel):
    """User-safe structured error. Never carries a raw traceback -- see
    docs/project-memory/MIGRATION_PLAN.md Sec 9 and app.services.errors.
    """

    code: str
    message: str

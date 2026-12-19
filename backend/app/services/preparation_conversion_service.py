"""Canonical Conversion to Powerwave `DisturbanceRecord` (CSV/Excel
ingestion Slice 10, DEC-072).

The canonical-boundary crossing this feature has been building toward
since Slice 7:

    Slice 8  -> interpret (time-axis interpretation)
    Slice 9  -> validate  (Full Powerwave Readiness Validator)
    Slice 10 -> convert   (THIS module)

**No new inference happens here.** Every per-row time value comes from
re-calling the ALREADY-CONFIRMED time-axis interpreter's own
`build_preview_rows()` (the exact same Protocol method the Time Axis
review UI already uses) over the FULL active region -- never a second,
divergent parsing/reconstruction/cadence-estimation implementation.
This module's own job is narrowly: re-verify readiness, walk the
already-decided per-row strings into canonical floats, assemble a
`DisturbanceRecord`, validate it, and register it -- never decide what
a value MEANS.

**Re-checks readiness fresh, every time** (task's own explicit "never
trust stale frontend state" rule): `app.services.preparation_issue_
service.build_issue_summary()` is called again here, live, regardless
of whatever the frontend last displayed. A single revision is captured
at the START and re-verified immediately before registration (task
section V) -- if the working overlay changed in between, the whole
attempt is discarded (`ConversionRevisionChangedError`) and preparation
state is left completely untouched.

**Index-only is not canonical-seconds-ready** (task's own explicit
owner decision, section 2): `sample_index` + `provenance=index_only`
is a legitimate, Slice-9-approved READY (with warning) state -- but it
is a CONVERSION capability constraint, not a readiness failure, that
this specific combination cannot honestly become a seconds-based
`waveform_data["time"]` column. `ConversionRequiresIntervalError` is
raised instead of ever pretending `sample 5 = 5 seconds`.

**`manual`/`unsupported` interpreters cannot convert either** -- for a
different, related reason: neither ever parses a real per-row value
from the source's own columns at all (see `app.services.time_axis_
service._ManualInterpreter`), so there is nothing honest for this
module to "consume." `ConversionUnsupportedInterpreterError` covers
this.

**No fake dates, ever** (task's own explicit rule): `TimingInformation.
start_time`/`.trigger_time` are `None` whenever genuinely unknown (see
`app.domain.timing`'s own Slice 10 hardening note) -- never `1970-01-
01`, never `2000-01-01`, never `trigger_time = start_time`. CSV/Excel
recordings carry no trigger concept at all today, so `trigger_time` is
always `None` for a source converted here.

**Row selection**: exactly `active data region - excluded rows +
current working cell overrides` (task section B) -- powered by
`app.services.preparation_preview_service.iterate_active_region_rows()`,
the SAME single-pass streaming generator Slice 9's own readiness
validator uses, filtered here to non-excluded, non-header, in-region
rows only. The raw source is never touched.

**Waveform channels**: only columns CURRENTLY carrying the Waveform
Channel role, in source column order (task section K, never
alphabetical). Duplicate display labels never collapse channels (task
section J) -- the first column to use a given label keeps it verbatim;
every later column sharing that label gets a stable `__{Spreadsheet
Letter}` suffix (`Voltage`, `Voltage__C`, `Voltage__D`), with the
ORIGINAL display label preserved separately on `AnalogChannel.
description` so it is never lost. Digital channels are always `[]` --
Slice 9 already established that the column-role model has no
dedicated digital role yet (see `app.services.readiness_service`'s own
docstring); nothing here invents one.

**Sampling metadata is honest about irregularity** (task sections M/N):
`SamplingInformation.is_uniform` (Slice 10's own additive hardening) is
`True` only when every consecutive canonical-time delta stays within
`_UNIFORM_INTERVAL_RELATIVE_TOLERANCE` (±1%, the SAME convention
`non_uniform_elapsed_interval` already established in Slice 8B) of the
sequence's own median delta -- `sampling_rates`/`samples_per_rate`
still carry a best-effort nominal single-section summary either way
(for display), but the AUTHORITATIVE per-sample timing is always
`waveform_data["time"]` itself, never a fabricated average passed off
as uniform.

**Provenance** (task section O): a small, generic, JSON-safe dict on
`SourceMetadata.preparation_provenance` (Slice 10's own additive
field) -- source format, original filename, worksheet name/index,
preparation revision, time family/provenance/interpreter id/unit/
interval, reconstruction status, header row, data region, excluded row
count. Never written into `waveform_data` itself.

**Idempotency** (task section S): conversion REMOVES the preparation
session on success (mirroring how a COMTRADE upload never leaves a
"Needs Preparation" row behind either) -- a repeated conversion request
against the same (now-gone) `source_id` simply 404s with the ordinary
`SourceNotFoundError` every other endpoint already uses for an unknown
source. No separate duplicate-detection table, no elaborate
persistence -- the registry's own existing removal semantics are the
entire idempotency story.

**Never repairs anything**: no row is ever deleted, inserted, sorted,
or reordered by this module; no timestamp is ever synthesized; no
waveform value is ever interpolated or coerced. A contradiction found
during canonical construction (task section E) is reported via
`ConversionValidationError`, never silently corrected.

**Explicit null (DEC-084, Slice 2)**: an explicit-null Waveform cell
(`app.domain.working_overlay.OVERRIDE_KIND_NULL`, surfaced per-row as
`PreviewRow.explicit_null_columns`) is accepted here as an intentional
missing sample -- `float("nan")`, never zero, never a
`ConversionValidationError`. The row is still fully converted (present
in `waveform_data["time"]` and every OTHER channel's own column); only
that one channel's value for that one row becomes `NaN`. Time Axis gets
no equivalent acceptance: Slice 1's readiness gate already keeps an
explicit-null Time Axis cell permanently blocking, so `issue_summary.
is_ready` above is always `False` first for any source that has one --
this module never even reaches its own row loop in that case.

**Performance** (task section AB): one single-pass stream
(`iterate_active_region_rows`) builds only the two in-memory
structures conversion actually needs (the time-axis sample list, and a
`row_number -> {column_index: float}` waveform-value map) -- the final
`pandas.DataFrame` is constructed exactly once, from those, at the very
end. No raw-copy + working-copy + normalized-copy + canonical-copy
ever coexist.
"""

from __future__ import annotations

import datetime as dt
import statistics
import uuid
from typing import Any

import pandas as pd

from app.domain.channel_classification import UNDEFINED, canonical_engineering_quantity, classify_analog_channel
from app.domain.channels import AnalogChannel
from app.domain.disturbance_record import DisturbanceRecord
from app.domain.metadata import DEFAULT_NOMINAL_FREQUENCY_HZ, RecordingMetadata
from app.domain.preparation_issue import SEVERITY_BLOCKING
from app.domain.preparation_session import PreparationSession
from app.domain.source import ActiveSource, AnalogChannelSummary, SourceMetadata, utc_now
from app.domain.time_axis import (
    FAMILY_ABSOLUTE,
    FAMILY_ELAPSED,
    FAMILY_PARTIAL,
    FAMILY_SAMPLE_INDEX,
    INTERPRETER_ID_MANUAL,
    INTERPRETER_ID_ROW_ORDER,
    INTERPRETER_ID_UNSUPPORTED,
    PROVENANCE_RECONSTRUCTED,
    TimeAxisSampleRow,
)
from app.domain.timing import SamplingInformation, TimingInformation
from app.domain.timing_capability import COORDINATE_BASIS_SAMPLE_INDEX, COORDINATE_BASIS_SECONDS, TIMING_REFERENCE_SAMPLE_INDEX
from app.domain.working_overlay import ROLE_WAVEFORM
from app.services.errors import (
    ConversionNotReadyError,
    ConversionRequiresIntervalError,
    ConversionRevisionChangedError,
    ConversionUnsupportedInterpreterError,
    ConversionValidationError,
    SourceNotFoundError,
    WorksheetNotSelectedError,
)
from app.services.preparation_issue_service import build_issue_summary
from app.services.preparation_preview_service import (
    _spreadsheet_column_label,
    iterate_active_region_rows,
    preview_preparation_source,
)
from app.services.preparation_session_registry import PreparationSessionRegistry
from app.services.time_axis_interpreters import (
    SAMPLE_INDEX_NOT_EXACT, SAMPLE_INDEX_TOO_LARGE, _to_float, classify_sample_index,
)
from app.services.time_axis_normalization import (
    parse_native_time_value,
    relative_seconds,
    relative_seconds_with_anchor,
    seconds_from_midnight,
)
from app.services.time_axis_service import get_time_axis_summary, resolve_interpreter
from app.services.workspace_registry import WorkspaceRegistry

#: CSV/Excel sources declare no nominal system frequency at all -- this
#: is a CONVENTIONAL DEFAULT (never a detected value), recorded as such
#: in `preparation_provenance` (`nominal_frequency_assumed: True`) so
#: nothing downstream mistakes it for a real, source-declared value.
#: `RecordingMetadata.nominal_frequency`/`SourceMetadata.
#: nominal_frequency` stay REQUIRED fields (unlike `TimingInformation`'s
#: own `start_time`/`trigger_time`) because `app.services.
#: synchronization_service`'s event-detection sensitivity calculation
#: already consumes them as a real float -- widening those to Optional
#: would be exactly the "existing waveform integration" redesign this
#: slice must not perform.
_DEFAULT_NOMINAL_FREQUENCY_HZ = DEFAULT_NOMINAL_FREQUENCY_HZ  # shared with BEN import

#: A transition is treated as "uniform" when every consecutive
#: canonical-time delta stays within this RELATIVE tolerance of the
#: sequence's own median delta -- the SAME ±1% convention Slice 8B's
#: own `non_uniform_elapsed_interval` already established. Loose enough
#: to tolerate ordinary floating-point jitter from the string-round-
#: tripped conversion below, tight enough that genuinely irregular
#: timing is still correctly reported as non-uniform (never claimed
#: uniform merely by averaging it away).
_UNIFORM_INTERVAL_RELATIVE_TOLERANCE = 0.01


def _resolve_session(*, workspace_id: str, source_id: str, registry: PreparationSessionRegistry) -> PreparationSession:
    session = registry.get(workspace_id, source_id)
    if session is None:
        raise SourceNotFoundError(f"No preparation source '{source_id}' in workspace '{workspace_id}'.")
    return session


def _resolve_worksheet_index(session: PreparationSession) -> int | None:
    worksheets = session.summary.worksheets
    if not worksheets:
        return None
    if session.summary.selected_worksheet_index is None:
        raise WorksheetNotSelectedError(
            "This workbook has more than one worksheet; select one with "
            "PATCH .../preparation-sources/{source_id} before converting it."
        )
    return session.summary.selected_worksheet_index


def _canonical_time_and_anchor(preview_rows, *, family: str) -> tuple[list[float], dt.datetime | None]:
    """Turns the CONFIRMED interpreter's own already-resolved `interpreted`
    strings into canonical `time` floats -- via `app.services.time_axis_
    normalization`'s own shared `parse_native_time_value()`/
    `relative_seconds()`/`relative_seconds_with_anchor()` (task section
    C's own "preferred direction" for every family). For every family
    except `FAMILY_ELAPSED`, this stays relative to the FIRST active row
    (also reused verbatim by `app.services.preparation_export_service`'s
    own resolved-Time-Axis export, so the two features can never
    silently disagree about what a configured Time Axis means).
    `FAMILY_ELAPSED` is the one exception (native-coordinate preservation
    fix): its own native value is already the true, unit-converted
    source-provided elapsed second, so it is anchored at `0.0` (a no-op)
    instead, preserving a genuine non-zero/negative source origin.
    Returns `(canonical_seconds_per_row, anchor)` where `anchor` is the
    real first-row `datetime` for `FAMILY_ABSOLUTE` (used by the caller
    to populate `TimingInformation.start_time` honestly) and `None`
    otherwise. Raises
    `ConversionValidationError` defensively for any row Slice 9's own
    readiness pass should already have prevented from reaching here
    (task section E) -- never silently skipped or dropped.
    """
    natives: list[tuple[int, Any]] = []
    for row in preview_rows:
        if row.interpreted is None:
            raise ConversionValidationError(
                f"Row {row.row_number}'s Time Axis value could not be interpreted under the confirmed configuration."
            )
        native = parse_native_time_value(row.interpreted, family=family)
        if native is None:
            raise ConversionValidationError(
                f"Row {row.row_number}'s Time Axis value '{row.interpreted}' could not be parsed during conversion."
            )
        natives.append((row.row_number, native))

    if not natives:
        raise ConversionValidationError("No active rows with a Time Axis value were found to convert.")

    anchor = natives[0][1] if family == FAMILY_ABSOLUTE else None
    values_only = [native for _row_number, native in natives]
    try:
        if family == FAMILY_ELAPSED:
            # Native-coordinate preservation fix: `elapsed_numeric`'s own
            # native value is ALREADY the true, unit-converted
            # source-provided elapsed second -- unlike every other
            # non-absolute family, it is not an ordinal/clock quantity
            # that needs anchoring against the first active row to become
            # meaningful. Anchoring at 0.0 (a no-op relative_seconds_with_
            # anchor() call) instead of `natives[0]` preserves a genuine
            # non-zero/negative source origin (e.g. a pre-trigger sample
            # explicitly recorded as "-0.002") into the canonical `time`
            # column this DisturbanceRecord will actually plot/cursor/
            # synchronize on -- COMTRADE pre-trigger sources already
            # exercise this same negative-origin path end-to-end.
            # `FAMILY_SAMPLE_INDEX` deliberately keeps the existing
            # `relative_seconds()` (anchor-to-first-active-row) behavior:
            # a plain ordinal index is not itself a duration, so this
            # anchoring remains the correct, necessary way to derive a
            # real elapsed second from it via the configured interval.
            canonical = relative_seconds_with_anchor(values_only, 0.0, family=family)
        else:
            canonical = relative_seconds(values_only, family=family)
    except TypeError as exc:
        raise ConversionValidationError(
            "A row mixes a timezone-aware timestamp with the first active row's own naive (or vice-versa) "
            "timestamp -- cannot compute relative time."
        ) from exc

    return canonical, anchor


def _index_coordinates(
    samples: list[TimeAxisSampleRow], *, row_order: bool,
) -> tuple[list[float], dict[str, Any]]:
    """D3-S2 (ER-D3 / D3-OD1): the native coordinate of an index-only recording and how it was obtained.

    * Row order (explicit; no coordinate column): the position of each active row in the file, base 1 (1, 2, 3 ...).
    * A file's own index column: its values EXACTLY as recorded -- the starting value, gaps and repeats are kept; nothing is renumbered,
      sorted, interpolated or filled. A value that is missing, non-numeric, non-finite, beyond the exactly representable range (judged on the
      value AS RECORDED, before any float64 rounding -- 2**53 + 1 must not become 2**53), or that steps BACKWARD cannot serve as a coordinate:
      the column is refused (readiness normally catches this first), never silently replaced -- the engineer chooses Row order explicitly.

    Never a fabricated interval, rate or second. Returns `(coordinates, qualification)`; the qualification is recorded in the provenance."""
    if row_order:
        return [float(position) for position in range(1, len(samples) + 1)], {
            "coordinate_source": "row_order", "coordinate_base": 1, "repeated_coordinates": 0, "uniform_steps": True,
        }
    coordinates: list[float] = []
    for sample in samples:
        raw = sample.values[0] if sample.values else None
        value, reason = classify_sample_index(raw)
        if reason == SAMPLE_INDEX_TOO_LARGE:
            raise ConversionValidationError(
                f"Row {sample.row_number}'s sample index is too large to be preserved exactly; choose Row order instead."
            )
        if reason == SAMPLE_INDEX_NOT_EXACT:
            raise ConversionValidationError(
                f"Row {sample.row_number}'s sample index cannot be preserved exactly (a number this large cannot hold a fraction); choose Row order instead."
            )
        if value is None:
            raise ConversionValidationError(
                f"Row {sample.row_number}'s sample index could not be read as a finite number; choose Row order to use the file's row sequence instead."
            )
        if coordinates and value < coordinates[-1]:
            raise ConversionValidationError(
                f"Row {sample.row_number}'s sample index goes backward ({value:g} after {coordinates[-1]:g}), so the column cannot be used as the coordinate; "
                "choose Row order to use the file's row sequence instead."
            )
        coordinates.append(value)
    steps = [b - a for a, b in zip(coordinates, coordinates[1:])]
    return coordinates, {
        "coordinate_source": "file_index_column", "coordinate_first_value": coordinates[0],
        "repeated_coordinates": sum(1 for s in steps if s == 0.0),
        "uniform_steps": all(s == steps[0] for s in steps) if steps else True,
    }


def _unique_channel_names(column_labels: list[str], waveform_column_indices: list[int]) -> dict[int, tuple[str, str]]:
    """One `(canonical_name, display_label)` pair per waveform column,
    in SOURCE column order (task section K -- callers must iterate
    `waveform_column_indices` in ascending order, never re-sort). The
    FIRST column to use a given display label keeps it verbatim; every
    LATER column sharing that same label gets a stable
    `__{SpreadsheetLetter}` suffix (task section J's own suggested
    strategy: `Voltage`, `Voltage__C`, `Voltage__D`) -- deterministic
    (keyed by the column's own stable position, never a fragile
    incrementing counter alone) and NEVER an unpredictable rename. The
    original display label is always still returned alongside, so the
    caller can preserve it (via `AnalogChannel.description`) even when
    the canonical name itself had to be disambiguated."""
    seen: dict[str, int] = {}
    result: dict[int, tuple[str, str]] = {}
    for column_index in waveform_column_indices:
        label = (
            column_labels[column_index]
            if column_index < len(column_labels)
            else _spreadsheet_column_label(column_index)
        )
        count = seen.get(label, 0)
        seen[label] = count + 1
        canonical = label if count == 0 else f"{label}__{_spreadsheet_column_label(column_index)}"
        result[column_index] = (canonical, label)
    return result


def convert_preparation_source(
    *,
    workspace_id: str,
    source_id: str,
    preparation_registry: PreparationSessionRegistry,
    workspace_registry: WorkspaceRegistry,
    index_recordings_enabled: bool = False,
) -> SourceMetadata:
    """Convert one READY CSV/Excel preparation source into a canonical
    `DisturbanceRecord`, register it into `workspace_registry` exactly
    like a COMTRADE upload already does, and release the preparation
    session. Raises an `ImportServiceError` subclass (never a
    `PreparationIssue`) for every runtime/capability failure -- see
    this module's own docstring and `app.services.errors`'s own new
    `Conversion*` classes. On ANY failure, the preparation session (and
    its own current working state) is left completely untouched.
    """
    session = _resolve_session(workspace_id=workspace_id, source_id=source_id, registry=preparation_registry)
    worksheet_index = _resolve_worksheet_index(session)
    captured_revision = session.working_overlay.revision

    # 1. Readiness must be rechecked at conversion time -- never trust
    # stale frontend state (task's own explicit rule).
    issue_summary = build_issue_summary(workspace_id=workspace_id, source_id=source_id, registry=preparation_registry)
    if not issue_summary.is_ready:
        blocking_messages = [i.message for i in issue_summary.issues if i.severity == SEVERITY_BLOCKING]
        raise ConversionNotReadyError(
            "This source is not yet ready to convert to Powerwave: " + " ".join(blocking_messages)
        )

    time_axis_summary = get_time_axis_summary(workspace_id=workspace_id, source_id=source_id, registry=preparation_registry)

    if time_axis_summary.interpreter_id in (INTERPRETER_ID_MANUAL, INTERPRETER_ID_UNSUPPORTED):
        raise ConversionUnsupportedInterpreterError(
            "The active Time Axis configuration does not parse real per-row values from this source's own "
            "columns -- assign a real interpreter (Absolute Datetime, Date + Time, Time of Day, Elapsed Time, "
            "Sample Index, or Repeated Timestamp) before converting to Powerwave."
        )

    index_only = time_axis_summary.family == FAMILY_SAMPLE_INDEX and time_axis_summary.interval_seconds is None
    if index_only and not index_recordings_enabled:  # D3-S2: closed by default -- the refusal below is exactly as it always was
        raise ConversionRequiresIntervalError(
            "A sampling interval or sampling rate is required before this sample-index dataset can be "
            "converted to Powerwave time in seconds. Return to Time Axis configuration and provide one."
        )

    interpreter = resolve_interpreter(
        column_count=len(time_axis_summary.column_indices), requested_interpreter_id=time_axis_summary.interpreter_id,
    )

    # 2. Resolve the current working dataset: active data region, minus
    # excluded rows, with current working cell overrides already
    # applied by iterate_active_region_rows() -- one single streaming
    # pass builds both the time-axis sample list and the waveform
    # value map together.
    waveform_column_indices = sorted(
        c for (ws, c), role in session.working_overlay.column_roles.items()
        if ws == worksheet_index and role == ROLE_WAVEFORM
    )

    time_axis_samples: list[TimeAxisSampleRow] = []
    waveform_values_by_row: dict[int, dict[int, float]] = {}
    row_order: list[int] = []
    for row in iterate_active_region_rows(session, worksheet_index=worksheet_index):
        if row.excluded or row.is_header or not row.in_active_region:
            continue
        values = tuple(row.cells[c] if c < len(row.cells) else None for c in time_axis_summary.column_indices)
        time_axis_samples.append(TimeAxisSampleRow(row_number=row.row_number, values=values))
        row_values: dict[int, float] = {}
        for column_index in waveform_column_indices:
            # DEC-084 (Slice 2): an explicit-null waveform cell is an
            # intentional, engineer-affirmed missing sample -- accepted
            # here, never a conversion failure. `float("nan")` is the
            # SAME internal missing-value representation
            # `app.services.waveform_service`/`app.domain.per_unit`/
            # (formerly `app.services.table_service`)/`app.services.
            # calculated_channel_service` already use throughout the
            # waveform pipeline (all `np.isfinite`-gated, all converting
            # NaN -> `None` at their own JSON boundary) -- never zero,
            # never dropped, never interpolated. The row itself is still
            # appended to `row_order`/`waveform_values_by_row` normally
            # below, so row and channel alignment are both fully
            # preserved -- only THIS column's value for THIS row becomes
            # NaN.
            if column_index in row.explicit_null_columns:
                row_values[column_index] = float("nan")
                continue
            raw_value = row.cells[column_index] if column_index < len(row.cells) else None
            parsed = _to_float(raw_value)
            if parsed is None:
                raise ConversionValidationError(
                    f"Row {row.row_number}'s Waveform Channel value at column {column_index} could not be "
                    "interpreted as numeric during conversion."
                )
            row_values[column_index] = parsed
        waveform_values_by_row[row.row_number] = row_values
        row_order.append(row.row_number)

    if not row_order:
        raise ConversionValidationError("No active rows were found to convert.")

    # 3. Construct the canonical time axis -- reusing the CONFIRMED
    # interpreter's own build_preview_rows() over the FULL active
    # region (never a bounded sample, never a second reconstruction).
    coordinate_qualification: dict[str, Any] = {}
    if index_only:
        # D3-S2: a native index-only recording keeps its coordinates as recorded (or the row position, base 1). Nothing is converted to seconds.
        canonical_time, coordinate_qualification = _index_coordinates(
            time_axis_samples, row_order=time_axis_summary.interpreter_id == INTERPRETER_ID_ROW_ORDER,
        )
        preview_rows = []
        absolute_anchor = None
    else:
        preview_rows = interpreter.build_preview_rows(
            samples=time_axis_samples,
            resolved_options=time_axis_summary.options,
            resolved_unit=time_axis_summary.unit,
            resolved_interval_seconds=time_axis_summary.interval_seconds,
            limit=len(time_axis_samples),
        )
        canonical_time, absolute_anchor = _canonical_time_and_anchor(preview_rows, family=time_axis_summary.family)

    if len(canonical_time) != len(row_order):
        raise ConversionValidationError("Canonical time values did not align one-to-one with active waveform rows.")

    # 4. Construct waveform channels -- source column order, duplicate
    # labels preserved via stable unique names (task sections H-K).
    preview = preview_preparation_source(
        workspace_id=workspace_id, source_id=source_id, offset=0, limit=1, registry=preparation_registry,
    )
    name_by_column = _unique_channel_names(preview.column_labels, waveform_column_indices)

    data: dict[str, list[float]] = {"time": canonical_time}
    analog_channels: list[AnalogChannel] = []
    for position, column_index in enumerate(waveform_column_indices):
        canonical_name, display_label = name_by_column[column_index]
        data[canonical_name] = [waveform_values_by_row[row_number][column_index] for row_number in row_order]
        # Engineering Quantity enhancement (DEC-077): the engineer's own
        # per-column selection, if any, becomes AnalogChannel.parameter_
        # type -- classify_analog_channel()'s existing Tier 1 already
        # resolves it to a broad engineering_type (task section K); no
        # new inference happens here, and an "Undefined" selection stores
        # `None` (matches every other column's own default), never the
        # literal string "Undefined" as a parameter_type value.
        engineering_quantity = session.working_overlay.column_engineering_quantities.get(
            (worksheet_index, column_index), UNDEFINED,
        )
        # Measured Unit enhancement (DEC-080, task section L): the
        # engineer's own per-column selection, if any, becomes
        # AnalogChannel.unit directly -- the exact string
        # app.domain.per_unit._measured_unit_scale()/apply_per_unit_to_
        # value()/array() already normalize case-insensitively for
        # Voltage/Current PU conversion (unchanged by this enhancement).
        # No downstream CSV-specific handling is needed: COMTRADE's own
        # unit already flows into AnalogChannel.unit the same way (task
        # section H). Defaults to "" (matches every other column's own
        # blank-unit default) when no Measured Unit was ever selected.
        measured_unit = session.working_overlay.column_measured_units.get(
            (worksheet_index, column_index), "",
        )
        analog_channels.append(
            AnalogChannel(
                name=canonical_name, unit=measured_unit, index=position, description=display_label,
                parameter_type=engineering_quantity if engineering_quantity != UNDEFINED else None,
            )
        )
    waveform_data = pd.DataFrame(data)

    if not analog_channels:
        # Already guaranteed by readiness's own waveform_channel_missing
        # check -- defensive only (task section E).
        raise ConversionValidationError("No Waveform Channel columns were found to convert.")

    # 5. Sampling metadata -- honest about irregularity (task sections M/N).
    deltas = [canonical_time[i + 1] - canonical_time[i] for i in range(len(canonical_time) - 1)]
    positive_deltas = [d for d in deltas if d > 0] if not index_only else []
    is_uniform = True
    nominal_interval_seconds: float | None = None
    if positive_deltas:
        nominal_interval_seconds = statistics.median(positive_deltas)
        tolerance = max(1e-9, nominal_interval_seconds * _UNIFORM_INTERVAL_RELATIVE_TOLERANCE)
        is_uniform = all(abs(d - nominal_interval_seconds) <= tolerance for d in deltas)
    nominal_rate_hz = (1.0 / nominal_interval_seconds) if nominal_interval_seconds else 0.0
    if index_only:
        # No physical sampling rate exists: no rate list, never a fabricated 1 Hz or 0.0 sentinel (D3-S1 representation).
        sampling_info = SamplingInformation(
            sampling_rates=[], samples_per_rate=[], nominal_frequency=None,
            is_uniform=bool(coordinate_qualification.get("uniform_steps", True)), rate_known=False,
        )
    else:
        sampling_info = SamplingInformation(
            sampling_rates=[nominal_rate_hz], samples_per_rate=[len(row_order)],
            nominal_frequency=None, is_uniform=is_uniform,
        )

    # 6. Timing metadata -- no fake dates, no fake trigger (task
    # sections F/G). Time of Day (FAMILY_PARTIAL) gets its OWN
    # `timing_reference` literal, distinct from plain elapsed/sample-
    # index timing -- see `app.domain.time_grouping`'s own docstring for
    # why this THIRD bucket must never be conflated with either
    # `"absolute"` or the generic `"relative_elapsed"` (Absolute DateTime
    # and Time of Day must never auto-synchronize just because their
    # clock portions look similar, and Time of Day sources should still
    # be able to auto-synchronize with EACH OTHER by clock-time overlap,
    # which a plain elapsed-only source never can). `start_time` stays
    # `None` here exactly as it always has for a non-absolute family --
    # no date is ever invented for a Time of Day source.
    timing_reference = (
        TIMING_REFERENCE_SAMPLE_INDEX if index_only
        else "absolute" if time_axis_summary.family == FAMILY_ABSOLUTE
        else "time_of_day" if time_axis_summary.family == FAMILY_PARTIAL
        else "relative_elapsed"
    )
    start_time = absolute_anchor if time_axis_summary.family == FAMILY_ABSOLUTE else None
    time_of_day_reference_seconds: float | None = None
    if time_axis_summary.family == FAMILY_PARTIAL:
        first_native = parse_native_time_value(preview_rows[0].interpreted, family=FAMILY_PARTIAL)
        if first_native is not None:
            time_of_day_reference_seconds = seconds_from_midnight(first_native)
    timezone_label: str | None = None
    if start_time is not None and start_time.tzinfo is not None:
        offset_text = start_time.strftime("%z")
        timezone_label = f"{offset_text[:3]}:{offset_text[3:]}" if offset_text else None
    timing_info = TimingInformation(
        start_time=start_time, trigger_time=None,
        timezone=timezone_label, timing_reference=timing_reference, time_axis_unit=time_axis_summary.unit,
        time_of_day_reference_seconds=time_of_day_reference_seconds,
        coordinate_basis=COORDINATE_BASIS_SAMPLE_INDEX if index_only else COORDINATE_BASIS_SECONDS,
    )

    # 7. Provenance/source metadata (task section O).
    region = session.working_overlay.data_region.get(worksheet_index)
    provenance: dict[str, Any] = {
        "source_format": session.summary.source_format,
        "original_filename": session.summary.original_filename,
        "worksheet_name": session.summary.worksheets[worksheet_index].name if worksheet_index is not None else None,
        "worksheet_index": worksheet_index,
        "preparation_revision": captured_revision,
        "time_family": time_axis_summary.family,
        "time_provenance": time_axis_summary.provenance,
        "interpreter_id": time_axis_summary.interpreter_id,
        "time_unit": time_axis_summary.unit,
        "time_interval_seconds": time_axis_summary.interval_seconds,
        "reconstructed": time_axis_summary.provenance == PROVENANCE_RECONSTRUCTED,
        "header_row_number": session.working_overlay.header_row.get(worksheet_index),
        "data_region": (
            {"start_row": region.start_row, "end_mode": region.end_mode, "end_row": region.end_row}
            if region is not None else None
        ),
        "excluded_row_count": sum(1 for (ws, _rn) in session.working_overlay.excluded_rows if ws == worksheet_index),
        "nominal_frequency_assumed": True,
    }
    provenance.update(coordinate_qualification)
    if preview_rows and time_axis_summary.family != FAMILY_ABSOLUTE and preview_rows[0].interpreted is not None and preview_rows[0].interpreted.endswith(" s"):
        provenance["source_time_offset_seconds"] = parse_native_time_value(
            preview_rows[0].interpreted, family=time_axis_summary.family,
        )

    recording_metadata = RecordingMetadata(
        station_name=session.summary.original_filename,
        recorder_name="CSV/Excel Import",
        source_file=session.summary.original_filename,
        provider_type=session.summary.source_format.lower(),
        nominal_frequency=_DEFAULT_NOMINAL_FREQUENCY_HZ,
    )

    record = DisturbanceRecord(
        metadata=recording_metadata,
        waveform_data=waveform_data,
        analog_channels=analog_channels,
        digital_channels=[],
        sampling_info=sampling_info,
        timing_info=timing_info,
    )

    validation_errors = record.validate()
    if validation_errors:
        raise ConversionValidationError("Canonical record failed validation: " + "; ".join(validation_errors))

    # 8. Revision race protection (task section V) -- verify the
    # working overlay has not changed since conversion began, right
    # before this attempt becomes visible to the rest of the workspace.
    if session.working_overlay.revision != captured_revision:
        raise ConversionRevisionChangedError(
            "This preparation source changed while conversion was in progress -- please retry."
        )

    new_source_id = str(uuid.uuid4())
    metadata = SourceMetadata(
        source_id=new_source_id,
        workspace_id=workspace_id,
        provider_type=recording_metadata.provider_type,
        original_filenames=(session.summary.original_filename,),
        created_at=utc_now(),
        file_size_bytes=session.summary.original_byte_size,
        station_name=recording_metadata.station_name,
        recorder_name=recording_metadata.recorder_name,
        nominal_frequency=recording_metadata.nominal_frequency,
        timing_reference=timing_info.timing_reference,
        time_basis=timing_info.time_basis,
        start_time=timing_info.start_time,
        trigger_time=timing_info.trigger_time,
        time_of_day_reference_seconds=timing_info.time_of_day_reference_seconds,
        sample_count=record.sample_count(),
        duration_seconds=record.duration_seconds(),
        elapsed_start_seconds=record.elapsed_start_seconds(),
        elapsed_end_seconds=record.elapsed_end_seconds(),
        coordinate_basis=timing_info.coordinate_basis,
        coordinate_start=record.coordinate_start(), coordinate_end=record.coordinate_end(),
        sampling_rates=tuple(sampling_info.sampling_rates),
        samples_per_rate=tuple(sampling_info.samples_per_rate),
        analog_channels=[
            AnalogChannelSummary(
                name=ch.name, index=ch.index, unit=ch.unit,
                engineering_type=classify_analog_channel(parameter_type=ch.parameter_type, unit=ch.unit),
                engineering_quantity=canonical_engineering_quantity(ch.parameter_type),
                phase=ch.phase, scale=ch.scale, offset=ch.offset,
            )
            for ch in analog_channels
        ],
        digital_channels=[],
        preparation_provenance=provenance,
    )

    workspace_registry.add(ActiveSource(metadata=metadata, record=record))
    preparation_registry.remove(workspace_id, source_id)
    return metadata

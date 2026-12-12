"""Per-table export (Table Page Redesign, Slice S6): a completed CSV or XLSX file of ONE Table, generated in bounded chunks and delivered by a short-lived ticket.

What this module is. A REPRESENTATION and DELIVERY layer over the existing, accepted Table engineering model. It owns no timestamp authority, no
synchronisation engine, no Time Group derivation, no calculation, no unit conversion and no sample transformation: every value, key, unit, row range and group
revision comes from the same services the Table page itself calls (`fetch_table_window`, `resolve_table_range`, `evaluate` / `check_revision`,
`fetch_window`, `resolve_range`, the O3 union index and its cache). It never reads rendered HTML, never reads the frontend's cached window, never applies a
Waveform offset, never converts to per-unit, and never interpolates, resamples, fills, substitutes or truncates.

Architecture (DEC-221 Amendment 20, E-4 / E-5):
  1. ADMISSION (`plan_export`, in the request): validate the request, re-resolve the applied range from the user's own From / To (the backend never trusts a row
     number sent by a client), check the group revision, the format limits and the resource limits, and fix an immutable snapshot (`ExportPlan`).
  2. GENERATION (`TableExportRuntime`, one background thread per export, at most one at a time per process): rows are fetched in bounded chunks and written to
     `<STORAGE_PATH>/temporary/table-exports/<job>/export.part`. Before EVERY chunk the recordings (independent) or the group (synchronised) are re-validated against
     the snapshot; a mismatch aborts the export, and a file of two revisions is never produced. The thread runs in a copy of the request's context, so the page
     session the Table's own windows use is the page session the export uses -- the same O3 union index is hit, not rebuilt.
  3. COMPLETION: the writer is closed, the row and column counts are verified, the part file is renamed to its final name, a ticket is issued.
  4. DELIVERY: a plain GET of the ticket streams the completed file with `Content-Disposition: attachment`. The ticket is an unguessable 256-bit capability scoped to
     the workspace in the path; it expires; it may be redeemed a bounded number of times (an interrupted transfer is retried, and the Download button of the status
     line works again), and the file stays until the ticket expires, the user dismisses the export or a participating recording changes. The server cannot tell a
     browser that saved the file from one that stopped reading just after the last byte was written, so a completed transfer deliberately does not consume the ticket.
  5. CLEANUP: every failure path removes the job's directory (including openpyxl's temporary sheet XML, which is routed into it); expired, dismissed, cancelled and
     invalidated files are removed; the whole export directory is purged at start-up and shut-down (it belongs to this module alone).

Nothing here is durable: jobs, tickets and files live only for the life of the process (the platform keeps recordings in memory, DEC-015).
"""

from __future__ import annotations

import contextvars
import csv
import logging
import os
import re
import secrets
import shutil
import threading
import time
import uuid
from dataclasses import dataclass, field
from datetime import datetime, timezone
from pathlib import Path
from typing import Callable, Iterator

import openpyxl.worksheet._writer as _openpyxl_writer
from openpyxl import Workbook
from openpyxl.cell import WriteOnlyCell

from app.config import TableExportLimits
from app.services.errors import (
    ImportServiceError,
    InvalidTableExportError,
    TableExportBusyError,
    TableExportCalculatedUnavailableError,
    TableExportCancelledError,
    TableExportEmptyError,
    TableExportError,
    TableExportFormatLimitError,
    TableExportGoneError,
    TableExportInvalidatedError,
    TableExportNotFoundError,
    TableExportResourceLimitError,
    TableExportStorageError,
    TableExportUnsupportedColumnError,
    TableExportValueUnrepresentableError,
    TableGroupNotFoundError,
    TableGroupNotSynchronisableError,
    TableGroupParticipantInvalidError,
    TableGroupRevisionChangedError,
    TableSyncBusyError,
    TableSyncResourceLimitError,
    TableTimeReferenceChangedError,
    UnsupportedTableSignalError,
)
from app.services.table_data_service import (
    TABLE_WINDOW_MAX_CELLS,
    TABLE_WINDOW_MAX_CHANNELS,
    TABLE_WINDOW_MAX_LIMIT,
    TIME_KIND_ABSOLUTE,
    TIME_KIND_ELAPSED,
    TIME_KIND_TIME_OF_DAY,
    TableSignalRequest,
    _resolve_signal,
    build_time_info,
    fetch_table_window,
)
from app.services.table_export_format import (
    ExportPrecisionError,
    TimestampFormatter,
    clean_label,
    column_header,
    day_span_of,
    safe_filename_part,
    timestamp_header,
    unique_headers,
    validate_zone,
    value_texts,
    xlsx_cell_value,
)
from app.services.table_calculated import AVAILABLE, STALE, CalculatedReadContext, resolve_calculated_column
from app.services.table_sync_cache import TableSyncRuntime
from app.services.table_sync_service import (
    SyncColumnRequest,
    check_revision,
    evaluate,
    fetch_window,
    read_timeline,
    require_eligible,
    resolve_range,
)
from app.services.table_time_service import TableTimeSpec, resolve_table_range
from app.services.workspace_registry import WorkspaceRegistry
from app.services.workspace_session import page_session_id

logger = logging.getLogger(__name__)


# ---- the ticket in the application's access log ------------------------------------------------------------------------------------

_TICKET_IN_PATH = re.compile(r"(/table-exports/downloads/)[^/?#\s\"]+")


def redact_download_ticket(text: str) -> str:
    """A download ticket is a bearer credential carried in the URL path (a navigation cannot carry a header), so the request line that uvicorn's access log
    writes would contain it for as long as the log is kept. The ticket is replaced by a fixed marker; the rest of the path is untouched."""
    return _TICKET_IN_PATH.sub(r"\1<redacted>", text)


class TicketRedactionFilter(logging.Filter):
    """Rewrites the request path of uvicorn's access records (`record.args == (client, method, full_path, http_version, status)`; the tuple keeps its shape, which
    `uvicorn.logging.AccessFormatter` unpacks) and any pre-formatted message, so no handler of the logger ever sees a ticket."""

    def filter(self, record: logging.LogRecord) -> bool:
        if isinstance(record.args, tuple):
            record.args = tuple(redact_download_ticket(a) if isinstance(a, str) else a for a in record.args)
        if isinstance(record.msg, str):
            record.msg = redact_download_ticket(record.msg)
        return True


def install_access_log_redaction() -> None:
    """Idempotent; called by `create_app`. uvicorn's access log is on by default (`backend/Dockerfile` does not disable it)."""
    access_logger = logging.getLogger("uvicorn.access")
    if not any(isinstance(f, TicketRedactionFilter) for f in access_logger.filters):
        access_logger.addFilter(TicketRedactionFilter())


FORMAT_CSV = "csv"
FORMAT_XLSX = "xlsx"
SCOPE_APPLIED = "applied"
SCOPE_ENTIRE = "entire"
TABLE_INDEPENDENT = "independent"
TABLE_SYNCHRONISED = "synchronised"

#: Worksheet limits of the XLSX format (including the header row and the Timestamp column).
XLSX_MAX_ROWS = 1_048_576
XLSX_MAX_COLUMNS = 16_384

CONTENT_TYPES = {
    FORMAT_CSV: "text/csv; charset=utf-8",
    FORMAT_XLSX: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
}

#: Largest number of columns one export request may carry (a request-size bound; the real limits are the cell cap and the XLSX worksheet limit).
MAX_EXPORT_COLUMNS = 20_000
_BUSY_RETRIES = 6
#: A download that has sent nothing for this long is treated as dead (the client left without the server noticing); its hold no longer protects the file.
TRANSFER_STALL_S = 180.0


# ---- the request and its immutable snapshot ----------------------------------------------------------------------------------------


@dataclass(frozen=True, slots=True)
class ExportColumnSpec:
    source_id: str
    kind: str
    name: str
    display_name: str = ""
    recording_label: str = ""
    #: S8: a `calculated` column is identified by the calculated channel's id (the name only labels it).
    calculated_channel_id: str | None = None


@dataclass(frozen=True, slots=True)
class ExportSpec:
    """The validated request, as captured when the user confirmed Export."""

    workspace_id: str
    page_session: str
    table: str                                   # TABLE_INDEPENDENT | TABLE_SYNCHRONISED
    columns: tuple[ExportColumnSpec, ...]
    scope: str                                   # SCOPE_APPLIED | SCOPE_ENTIRE
    fmt: str                                     # FORMAT_CSV | FORMAT_XLSX
    zone: str | None
    table_label: str
    start: TableTimeSpec | None = None
    end: TableTimeSpec | None = None
    source_id: str | None = None                 # independent
    group_id: str | None = None                  # synchronised
    participant_ids: tuple[str, ...] = ()
    expected_time_reference_revision: int | None = None
    expected_group_revision: str | None = None


@dataclass(frozen=True, slots=True)
class RecordingFact:
    label: str
    station: str
    files: tuple[str, ...]
    time_basis: str | None


@dataclass(frozen=True, slots=True)
class CalculatedExportFact:
    """What the file says about one calculated column, taken from the authoritative result at admission (S8-O6): never invented, never re-read from the frontend.
    `revision` is the result revision every block of every chunk is read under; a change while generating fails the export whole."""

    column_index: int
    channel_id: str
    revision: str
    qualifier: str | None
    name: str
    operation: str
    unit: str
    reference: str
    inputs: tuple[str, ...]
    parameters: tuple[str, ...]
    provenance: str


@dataclass(frozen=True, slots=True)
class ExportPlan:
    """The snapshot: everything generation needs, fixed at admission. Nothing here is re-read from the frontend while the file is written."""

    spec: ExportSpec
    kind: str                                    # the table's time kind
    time_basis: str | None
    elapsed_reason: str | None
    total_rows: int
    row_start: int
    row_end: int
    column_count: int
    first_key_ns: int
    last_key_ns: int
    digits: int
    origin_epoch_s: int | None
    origin_frac_ns: int | None
    origin_time_of_day_ns: int | None
    day_prefix: bool
    revision: int | str                          # the time reference revision (independent) or the group revision token (synchronised)
    participating: frozenset[str]                # every recording the export reads
    timestamp_header: str
    headers: tuple[str, ...]                     # final, unique, format-specific (neutralised for CSV)
    recordings: tuple[RecordingFact, ...]
    filename: str
    calculated: tuple[CalculatedExportFact, ...] = ()
    #: The registries the calculated columns are read through (references to the application's own state; no result data is held here).
    calculated_context: CalculatedReadContext | None = None

    @property
    def row_count(self) -> int:
        return self.row_end - self.row_start

    @property
    def cell_count(self) -> int:
        return self.row_count * (self.column_count + 1)

    def formatter(self) -> TimestampFormatter:
        return TimestampFormatter(
            self.kind, self.digits, origin_epoch_s=self.origin_epoch_s, origin_frac_ns=self.origin_frac_ns,
            origin_time_of_day_ns=self.origin_time_of_day_ns, zone=self.spec.zone, day_prefix=self.day_prefix)


@dataclass(slots=True)
class ExportChunk:
    keys: list[int]
    columns: list[tuple[str, list, list]]        # per column in logical order: (kind, values, exceptions)


# ---- admission ---------------------------------------------------------------------------------------------------------------------


def _sanitise_columns(columns: tuple[ExportColumnSpec, ...], allowed_sources: set[str]) -> None:
    if not columns:
        raise TableExportEmptyError("Select at least one channel to export.")
    if len(columns) > MAX_EXPORT_COLUMNS:
        raise InvalidTableExportError(f"At most {MAX_EXPORT_COLUMNS} columns can be exported at once.")
    seen: set[tuple[str, str, str]] = set()
    for column in columns:
        if column.kind == "calculated" and not column.calculated_channel_id:
            raise InvalidTableExportError("A calculated column needs its calculated channel id.")
        identity = (column.source_id, column.kind, (column.calculated_channel_id or "") if column.kind == "calculated" else column.name)
        if identity in seen:
            raise InvalidTableExportError(f"Channel '{clean_label(column.name, 120)}' of one recording was requested more than once.")
        seen.add(identity)
        if column.source_id not in allowed_sources:
            raise InvalidTableExportError("A requested column belongs to a recording that is not part of this table.")


def _recording_facts(columns: tuple[ExportColumnSpec, ...], active_of) -> tuple[RecordingFact, ...]:
    facts: dict[str, RecordingFact] = {}
    for column in columns:
        if column.source_id in facts:
            continue
        active = active_of(column.source_id)
        metadata = active.metadata
        basis = metadata.time_basis
        facts[column.source_id] = RecordingFact(
            label=clean_label(column.recording_label) or clean_label(metadata.station_name) or "Recording",
            station=clean_label(metadata.station_name),
            files=tuple(clean_label(name, 200) for name in metadata.original_filenames),
            time_basis=basis.value if basis is not None else None)
    return tuple(facts.values())


#: The qualifier a current EXPLORATORY result carries in its column header (S8-O6), after the unit and the recording label.
EXPLORATORY_HEADER_SUFFIX = " [Exploratory]"

_REFUSAL_TEXT = {
    STALE: "Stale \u2014 recalculation required",
}
_UNAVAILABLE_TEXT = {
    "calculated_channel_not_found": "the calculated channel no longer exists",
    "reference_recording_mismatch": "it does not belong to this table",
    "reference_recording_not_participating": "its reference recording is not part of this table",
    "timing_incompatible": "its input recordings no longer have compatible sample times",
    "reference_axis_mismatch": "it no longer shares its reference recording's sample times",
    "physical_calibration_invalid": "the calibration of an input recording is invalid",
    "calibration_provenance_blocked": "its calibration provenance cannot be established",
    "result_revision_changed": "the result changed",
}


def _headers_for(spec: ExportSpec, units: list[str | None], qualifiers: dict[int, str | None] | None = None) -> tuple[str, ...]:
    qualifiers = qualifiers or {}
    raw = []
    for index, (column, unit) in enumerate(zip(spec.columns, units)):
        text = column_header(column.display_name or column.name, unit, column.recording_label)
        if qualifiers.get(index) == "exploratory":
            text += EXPLORATORY_HEADER_SUFFIX
        raw.append(text)
    return tuple(unique_headers(raw, neutralise=spec.fmt == FORMAT_CSV))


def _input_text(ref, ctx: CalculatedReadContext) -> str:
    if ref.kind == "source":
        active = ctx.source_registry.get(ctx.workspace_id, ref.source_id)
        station = clean_label(active.metadata.station_name) if active is not None else ""
        return clean_label(ref.channel_name, 120) + (f" ({station})" if station else "")
    dependency = ctx.calc_registry.get(ctx.workspace_id, ref.calculated_channel_id)
    return "calculated: " + (clean_label(dependency.name, 120) if dependency is not None else "unavailable")


def _parameter_texts(parameters: dict) -> tuple[str, ...]:
    out = []
    for key in sorted(parameters):
        value = parameters[key]
        if isinstance(value, (str, int, float, bool)) or value is None:
            out.append(f"{clean_label(str(key), 60)}={clean_label(str(value), 80)}")
    return tuple(out)


def _resolve_calculated_columns(spec: ExportSpec, ctx: CalculatedReadContext | None, active_of, *, participants: frozenset[str] | None):
    """-> (units by column index, qualifiers by column index, facts). A calculated column whose result may not be exported refuses the WHOLE export (atomic,
    never an omitted column): every refusing column is named. Called once, at admission; the revisions found here bind every later read."""
    units: dict[int, str | None] = {}
    qualifiers: dict[int, str | None] = {}
    facts: list[CalculatedExportFact] = []
    refused: list[dict] = []
    memo: dict = {}
    for index, column in enumerate(spec.columns):
        if column.kind != "calculated":
            continue
        if ctx is None:
            raise TableExportUnsupportedColumnError("A calculated channel cannot be exported here: no calculated-channel context is available.",
                                                    details={"channel": clean_label(column.name, 120)})
        active = active_of(column.source_id)
        resolution = resolve_calculated_column(
            ctx, calculated_channel_id=column.calculated_channel_id or "", reference_source_id=column.source_id,
            native_time=active.record.waveform_data["time"].to_numpy(), participants=participants, memo=memo)
        if resolution.state != AVAILABLE:
            reason = _REFUSAL_TEXT.get(resolution.state) or ("Unavailable \u2014 " + _UNAVAILABLE_TEXT.get(resolution.reason or "", "the result cannot be read"))
            refused.append({"channel": clean_label(column.display_name or column.name, 120), "state": resolution.state, "reason": resolution.reason, "text": reason})
            continue
        channel = resolution.channel
        units[index] = channel.unit
        qualifiers[index] = resolution.qualifier
        reference = ctx.source_registry.get(ctx.workspace_id, channel.reference_source_id)
        facts.append(CalculatedExportFact(
            column_index=index, channel_id=channel.id, revision=resolution.revision, qualifier=resolution.qualifier,
            name=clean_label(channel.name, 200), operation=clean_label(channel.operation, 60), unit=clean_label(channel.unit, 40),
            reference=clean_label(column.recording_label) or (clean_label(reference.metadata.station_name) if reference is not None else "") or "Recording",
            inputs=tuple(_input_text(ref, ctx) for ref in channel.inputs), parameters=_parameter_texts(channel.parameters),
            provenance=("exploratory: an input recording's calibration is unverified" if resolution.qualifier == "exploratory" else "current")))
    if refused:
        names = "; ".join(f"{item['channel']}: {item['text']}" for item in refused[:5]) + (f"; and {len(refused) - 5} more" if len(refused) > 5 else "")
        raise TableExportCalculatedUnavailableError(
            f"This table contains calculated results that cannot be exported ({names}). Nothing was exported; remove or recalculate them and try again.",
            details={"channels": refused[:50]})
    return units, qualifiers, tuple(facts)


def _file_name(spec: ExportSpec, first_text: str | None, kind: str) -> str:
    extension = "csv" if spec.fmt == FORMAT_CSV else "xlsx"
    stamp = ""
    if kind == TIME_KIND_ABSOLUTE and first_text:
        digits = re.sub(r"\D", "", first_text[:19])
        if len(digits) >= 14:
            stamp = f"_{digits[:8]}-{digits[8:14]}"
    return f"{safe_filename_part(spec.table_label)}{stamp}_table.{extension}"


def _check_limits(spec: ExportSpec, rows: int, columns: int, limits: TableExportLimits) -> None:
    if rows <= 0:
        raise TableExportEmptyError("The chosen time range holds no samples, so there is nothing to export.")
    cells = rows * (columns + 1)
    if spec.fmt == FORMAT_XLSX:
        if rows + 1 > XLSX_MAX_ROWS or columns + 1 > XLSX_MAX_COLUMNS:
            raise TableExportFormatLimitError(
                f"This table has {rows:,} rows and {columns:,} channel columns; an Excel worksheet holds at most {XLSX_MAX_ROWS - 1:,} data rows "
                f"and {XLSX_MAX_COLUMNS - 1:,} channel columns. Export as CSV, or apply a shorter time range.",
                details={"rows": rows, "columns": columns, "max_rows": XLSX_MAX_ROWS - 1, "max_columns": XLSX_MAX_COLUMNS - 1})
        cap = limits.xlsx_max_cells
    else:
        cap = limits.csv_max_cells
    if cells > cap:
        raise TableExportResourceLimitError(
            f"This export has {cells:,} data cells ({rows:,} rows x {columns + 1:,} columns including the timestamp); the limit for "
            f"{'Excel' if spec.fmt == FORMAT_XLSX else 'CSV'} on this server is {cap:,}. Apply a shorter time range or select fewer channels"
            f"{' or export as CSV' if spec.fmt == FORMAT_XLSX and cells <= limits.csv_max_cells else ''}.",
            details={"rows": rows, "columns": columns, "cells": cells, "max_cells": cap})


def plan_independent(spec: ExportSpec, registry: WorkspaceRegistry, limits: TableExportLimits, calculated: CalculatedReadContext | None = None) -> ExportPlan:
    if not spec.source_id:
        raise InvalidTableExportError("An independent table export needs the recording it belongs to.")
    _sanitise_columns(spec.columns, {spec.source_id})
    active = registry.get(spec.workspace_id, spec.source_id)
    if active is None:
        raise TableExportNotFoundError("This recording is no longer in the workspace.")
    calc_units, qualifiers, facts = _resolve_calculated_columns(spec, calculated, lambda sid: active, participants=None)
    units: list[str | None] = []
    for index, column in enumerate(spec.columns):
        if column.kind == "calculated":
            units.append(calc_units[index])
            continue
        try:
            _kind, unit = _resolve_signal(active, TableSignalRequest(kind=column.kind, name=column.name))
        except UnsupportedTableSignalError as exc:
            raise TableExportUnsupportedColumnError(str(exc)) from exc
        units.append(unit)
    info = build_time_info(active)
    if spec.expected_time_reference_revision is not None and spec.expected_time_reference_revision != info.time_reference_revision:
        raise TableTimeReferenceChangedError("This recording's time reference changed after the export was prepared; open Export again.")
    total = info.profile.row_count
    if spec.scope == SCOPE_APPLIED:
        result = resolve_table_range(active, start=spec.start, end=spec.end, expected_time_reference_revision=spec.expected_time_reference_revision)
        row_start, row_end = result.row_start, result.row_end
        first_key = result.first_elapsed_ns if result.first_elapsed_ns is not None else 0
        last_key = result.last_elapsed_ns if result.last_elapsed_ns is not None else 0
    else:
        row_start, row_end = 0, total
        first_key = info.profile.elapsed_ns_min if info.profile.elapsed_ns_min is not None else 0
        last_key = info.profile.elapsed_ns_max if info.profile.elapsed_ns_max is not None else 0
    _check_limits(spec, row_end - row_start, len(spec.columns), limits)
    return _finish_plan(
        spec, kind=info.kind, time_basis=info.time_basis, elapsed_reason=info.elapsed_reason, total=total, row_start=row_start, row_end=row_end,
        first_key=first_key, last_key=last_key, digits=info.profile.fraction_digits_exact, origin_epoch_s=info.origin_epoch_s,
        origin_frac_ns=info.origin_frac_ns, origin_tod_ns=info.origin_time_of_day_ns, revision=info.time_reference_revision,
        participating=frozenset({spec.source_id}), units=units, active_of=lambda sid: registry.get(spec.workspace_id, sid) or active,
        qualifiers=qualifiers, facts=facts, calculated_context=calculated)


def plan_synchronised(spec: ExportSpec, registry: WorkspaceRegistry, runtime: TableSyncRuntime, limits: TableExportLimits,
                       calculated: CalculatedReadContext | None = None) -> ExportPlan:
    if not spec.group_id or len(spec.participant_ids) < 2:
        raise InvalidTableExportError("A synchronised table export needs its group and at least two participating recordings.")
    _sanitise_columns(spec.columns, set(spec.participant_ids))
    evaluation = evaluate(spec.workspace_id, spec.group_id, list(spec.participant_ids), registry, runtime.limits, epoch=runtime.cache.epoch(spec.workspace_id))
    check_revision(evaluation, spec.expected_group_revision)
    require_eligible(evaluation)
    calc_units, qualifiers, facts = _resolve_calculated_columns(
        spec, calculated, lambda sid: evaluation.members[sid].active, participants=frozenset(spec.participant_ids))
    units: list[str | None] = []
    for index, column in enumerate(spec.columns):
        if column.kind == "calculated":
            units.append(calc_units[index])
            continue
        try:
            _kind, unit = _resolve_signal(evaluation.members[column.source_id].active, TableSignalRequest(kind=column.kind, name=column.name))
        except UnsupportedTableSignalError as exc:
            raise TableExportUnsupportedColumnError(str(exc)) from exc
        units.append(unit)
    if spec.scope == SCOPE_APPLIED:
        ranged = resolve_range(evaluation, runtime, start=spec.start, end=spec.end, expected_revision=spec.expected_group_revision)
        timeline, row_start, row_end = ranged.timeline, ranged.row_start, ranged.row_end
        first_key = ranged.first_key_ns if ranged.first_key_ns is not None else 0
        last_key = ranged.last_key_ns if ranged.last_key_ns is not None else 0
    else:
        timeline = read_timeline(evaluation, runtime, spec.expected_group_revision)
        row_start, row_end = 0, timeline.rows
        first_key, last_key = timeline.key_min, timeline.key_max
    _check_limits(spec, row_end - row_start, len(spec.columns), limits)
    time = timeline.time
    return _finish_plan(
        spec, kind=time.kind, time_basis=time.time_basis, elapsed_reason=None, total=timeline.rows, row_start=row_start, row_end=row_end,
        first_key=first_key, last_key=last_key, digits=time.profile.fraction_digits_exact, origin_epoch_s=time.origin_epoch_s,
        origin_frac_ns=time.origin_frac_ns, origin_tod_ns=time.origin_time_of_day_ns, revision=evaluation.tokens.revision,
        participating=frozenset(spec.participant_ids), units=units, active_of=lambda sid: evaluation.members[sid].active,
        qualifiers=qualifiers, facts=facts, calculated_context=calculated)


def _finish_plan(spec: ExportSpec, *, kind, time_basis, elapsed_reason, total, row_start, row_end, first_key, last_key, digits, origin_epoch_s, origin_frac_ns,
                 origin_tod_ns, revision, participating, units, active_of, qualifiers=None, facts=(), calculated_context=None) -> ExportPlan:
    zone = spec.zone
    if kind == TIME_KIND_ABSOLUTE:
        if not zone:
            raise InvalidTableExportError("An absolute-time table needs its display timezone.")
        try:
            validate_zone(zone)
        except ValueError as exc:
            raise InvalidTableExportError(f"Unknown display timezone '{clean_label(zone, 80)}'.") from exc
    day_prefix = False
    if kind == TIME_KIND_TIME_OF_DAY and origin_tod_ns is not None:
        first_day, last_day = day_span_of(origin_tod_ns, first_key, last_key)
        day_prefix = not (first_day == 0 and last_day == 0)
    plan_zone = zone if kind == TIME_KIND_ABSOLUTE else None
    formatter = TimestampFormatter(kind, digits, origin_epoch_s=origin_epoch_s, origin_frac_ns=origin_frac_ns, origin_time_of_day_ns=origin_tod_ns,
                                   zone=plan_zone, day_prefix=day_prefix)
    first_text = formatter.text(first_key) if row_end > row_start else None
    return ExportPlan(
        spec=spec, kind=kind, time_basis=time_basis, elapsed_reason=elapsed_reason, total_rows=total, row_start=row_start, row_end=row_end,
        column_count=len(spec.columns), first_key_ns=first_key, last_key_ns=last_key, digits=formatter.digits, origin_epoch_s=origin_epoch_s,
        origin_frac_ns=origin_frac_ns, origin_time_of_day_ns=origin_tod_ns, day_prefix=day_prefix, revision=revision, participating=participating,
        timestamp_header=timestamp_header(kind, zone=plan_zone, elapsed_reason=elapsed_reason, day_prefix=day_prefix),
        headers=_headers_for(spec, units, qualifiers), recordings=_recording_facts(spec.columns, active_of), filename=_file_name(spec, first_text, kind),
        calculated=facts, calculated_context=calculated_context)


# ---- chunk sources (the existing retrieval services, one bounded window at a time) -------------------------------------------------


def _chunk_rows(column_count: int) -> int:
    widest_block = min(max(1, column_count), TABLE_WINDOW_MAX_CHANNELS)
    return max(1, min(TABLE_WINDOW_MAX_LIMIT, TABLE_WINDOW_MAX_CELLS // widest_block))


def _blocks(columns: tuple[ExportColumnSpec, ...]) -> list[tuple[ExportColumnSpec, ...]]:
    return [columns[i:i + TABLE_WINDOW_MAX_CHANNELS] for i in range(0, len(columns), TABLE_WINDOW_MAX_CHANNELS)]


def _expected_revisions(plan: ExportPlan) -> dict[int, str]:
    return {fact.column_index: fact.revision for fact in plan.calculated}


def _check_calculated(block, results) -> None:
    """Every calculated column of a block must still be the admitted result: an unavailable, stale or changed one invalidates the export (nothing partial)."""
    for column, result in zip(block, results):
        if column.kind == "calculated" and result.availability != AVAILABLE:
            raise TableExportInvalidatedError("A calculated result changed or became unavailable while the export was being generated; no file was produced.")


def _merge_blocks(parts: list[tuple[list[int], list[tuple[str, list, list]]]]) -> ExportChunk:
    """Join the column blocks of one row window. Every block was fetched for the same rows; the integer keys of the blocks must be identical, which is the
    proof that column `n` of block B and column `m` of block A describe the same rows."""
    keys = parts[0][0]
    columns: list[tuple[str, list, list]] = []
    for block_keys, block_columns in parts:
        if block_keys != keys:
            raise TableExportInvalidatedError("The table changed while its columns were being read; no file was produced.")
        columns.extend(block_columns)
    return ExportChunk(keys, columns)


def iter_independent_chunks(plan: ExportPlan, registry: WorkspaceRegistry, before_chunk: Callable[[], None]) -> Iterator[ExportChunk]:
    spec = plan.spec
    blocks = _blocks(spec.columns)
    rows_per = _chunk_rows(len(spec.columns))
    offset = plan.row_start
    while offset < plan.row_end:
        before_chunk()
        active = registry.get(spec.workspace_id, spec.source_id)
        if active is None:
            raise TableExportInvalidatedError("The recording was removed while the export was being generated; no file was produced.")
        limit = min(rows_per, plan.row_end - offset)
        parts = []
        expected = _expected_revisions(plan)
        position = 0
        for block in blocks:
            requests = [TableSignalRequest(kind=c.kind, name=c.name, calculated_channel_id=c.calculated_channel_id,
                                           expected_result_revision=expected.get(position + i)) for i, c in enumerate(block)]
            position += len(block)
            result = fetch_table_window(active, channels=requests, offset=offset, limit=limit, include_timestamps=True, calculated=plan.calculated_context)
            if result.time.time_reference_revision != plan.revision or result.total_row_count != plan.total_rows:
                raise TableExportInvalidatedError("The recording's timing changed while the export was being generated; no file was produced.")
            _check_calculated(block, result.columns)
            parts.append((result.elapsed_ns or [], [(c.kind, c.values, c.exceptions) for c in result.columns]))
        yield _merge_blocks(parts)
        offset += limit


def iter_synchronised_chunks(plan: ExportPlan, registry: WorkspaceRegistry, runtime: TableSyncRuntime, before_chunk: Callable[[], None]) -> Iterator[ExportChunk]:
    spec = plan.spec
    blocks = _blocks(spec.columns)
    rows_per = _chunk_rows(len(spec.columns))
    offset = plan.row_start
    while offset < plan.row_end:
        before_chunk()
        limit = min(rows_per, plan.row_end - offset)
        for attempt in range(_BUSY_RETRIES):
            try:
                # Re-evaluated for every window, exactly as the Table page's own windows are: a group that changed since the snapshot is refused by `check_revision`.
                evaluation = evaluate(spec.workspace_id, spec.group_id, list(spec.participant_ids), registry, runtime.limits, epoch=runtime.cache.epoch(spec.workspace_id))
                check_revision(evaluation, plan.revision)
                parts = []
                expected = _expected_revisions(plan)
                position = 0
                for block in blocks:
                    requests = [SyncColumnRequest(c.source_id, c.kind, c.name, c.calculated_channel_id, expected.get(position + i)) for i, c in enumerate(block)]
                    position += len(block)
                    result = fetch_window(
                        evaluation, runtime, columns=requests, offset=offset, limit=limit,
                        include_timestamps=True, include_native_indices=False, expected_revision=plan.revision, calculated=plan.calculated_context)
                    if result.timeline.rows != plan.total_rows:
                        raise TableExportInvalidatedError("The synchronised table changed while the export was being generated; no file was produced.")
                    _check_calculated(block, result.columns)
                    parts.append((result.elapsed_ns or [], [(c.kind, c.values, c.exceptions) for c in result.columns]))
                break
            except TableSyncBusyError as exc:                # the cache is momentarily in use: wait and retry the same window, a bounded number of times
                if attempt == _BUSY_RETRIES - 1:
                    raise
                before_chunk()
                time.sleep(min(float(exc.retry_after_s), 2.0))
        yield _merge_blocks(parts)
        offset += limit


# ---- writers -----------------------------------------------------------------------------------------------------------------------


class CsvFileWriter:
    """UTF-8 with a byte-order mark, comma separated, CRLF line ends, RFC 4180 quoting; one header row; no metadata lines."""

    def __init__(self, path: Path, plan: ExportPlan) -> None:
        self._plan = plan
        self._file = open(path, "w", encoding="utf-8", newline="")
        self._file.write("﻿")
        self._writer = csv.writer(self._file, lineterminator="\r\n")
        self._writer.writerow([plan.timestamp_header, *plan.headers])
        self._formatter = plan.formatter()
        self.rows = 0

    def write(self, chunk: ExportChunk) -> None:
        stamps = self._formatter.texts(chunk.keys)
        columns = [value_texts(kind, values, exceptions) for kind, values, exceptions in chunk.columns]
        self._writer.writerows(zip(stamps, *columns))
        self.rows += len(stamps)

    def close(self) -> None:
        self._file.close()

    def abandon(self) -> None:
        self._file.close()                     # an open handle would keep the work directory from being removed on Windows


_TEMP_ROUTE = threading.local()
_original_create_temporary_file = _openpyxl_writer.create_temporary_file


def _routed_temporary_file(suffix: str = "") -> str:
    """openpyxl streams a write-only sheet's XML into a temporary file in the SYSTEM temporary directory and removes it only on a successful save. While an
    export is generated on this thread, the file is created inside the export's own directory instead, so a failure's `rmtree` removes it; any other caller of
    openpyxl is untouched."""
    directory = getattr(_TEMP_ROUTE, "directory", None)
    if directory is None:
        return _original_create_temporary_file(suffix)
    import tempfile
    handle, name = tempfile.mkstemp(suffix=suffix, prefix="openpyxl.", dir=directory)
    os.close(handle)
    _openpyxl_writer.ALL_TEMP_FILES.append(name)
    return name


_openpyxl_writer.create_temporary_file = _routed_temporary_file


def _text_cell(sheet, value: str) -> WriteOnlyCell:
    cell = WriteOnlyCell(sheet, value=value)
    cell.data_type = "s"                       # an explicit string: a text that begins with "=" is never a formula
    return cell


class XlsxFileWriter:
    """An openpyxl write-only workbook: sheet `Table` (one header row; Timestamp first; finite values numeric; timestamps and non-finite tokens text; a missing
    sample no cell) and sheet `Export information`. No styling, chart, formula, macro or calculated column."""

    def __init__(self, path: Path, plan: ExportPlan, workdir: Path, info_rows: list[tuple[str, object]]) -> None:
        self._path = path
        self._plan = plan
        self._info_rows = info_rows
        _TEMP_ROUTE.directory = str(workdir)
        self._workbook = Workbook(write_only=True)
        self._sheet = self._workbook.create_sheet("Table")
        self._info = self._workbook.create_sheet("Export information")
        self._sheet.append([_text_cell(self._sheet, plan.timestamp_header), *[_text_cell(self._sheet, h) for h in plan.headers]])
        self._formatter = plan.formatter()
        self.rows = 0

    def write(self, chunk: ExportChunk) -> None:
        sheet = self._sheet
        stamps = [_text_cell(sheet, text) for text in self._formatter.texts(chunk.keys)]
        columns = []
        for kind, values, exceptions in chunk.columns:
            cells: list = []
            try:
                for v in values:
                    cells.append(None if v is None else xlsx_cell_value(v))
            except ValueError as exc:
                raise TableExportValueUnrepresentableError(
                    f"A finite value ({exc}) cannot be stored as an Excel number (Excel accepts magnitudes from about 2.2E-308 to 9.99999999999999E+307). "
                    "Export as CSV to keep it exactly.") from exc
            for index, state in exceptions:
                cells[index] = None if state == "missing" else _text_cell(sheet, {"nan": "NaN", "pos_inf": "Inf", "neg_inf": "-Inf"}.get(state, "N/A"))
            columns.append(cells)
        for row in zip(stamps, *columns):
            sheet.append(list(row))
        self.rows += len(stamps)

    def close(self) -> None:
        info = self._info
        for label, value in self._info_rows:
            info.append([_text_cell(info, label), _text_cell(info, value) if isinstance(value, str) else value])
        self._workbook.save(self._path)
        self._workbook.close()

    def abandon(self) -> None:
        """A failed or cancelled export: close every sheet's open temporary file (an open handle would keep the work directory from being removed on Windows)."""
        for sheet in list(self._workbook._sheets):
            try:
                sheet.close()
            except Exception:                  # noqa: BLE001 - the work directory is removed next
                pass
        try:
            self._workbook.close()
        except Exception:                      # noqa: BLE001
            pass


def info_rows(plan: ExportPlan, application_version: str, generated_at: datetime) -> list[tuple[str, object]]:
    """The `Export information` sheet: only facts the authoritative model holds (never an invented one) and no path, credential or infrastructure detail."""
    spec = plan.spec
    formatter = plan.formatter()
    kind_text = {TIME_KIND_ABSOLUTE: "Absolute (verified calendar date and time)", TIME_KIND_TIME_OF_DAY: "Time of day (no calendar date)",
                 TIME_KIND_ELAPSED: "Elapsed seconds from the recording start"}[plan.kind]
    rows: list[tuple[str, object]] = [
        ("Application", "Powerwave"),
        ("Build", application_version),
        ("Export format", "Excel (.xlsx)" if spec.fmt == FORMAT_XLSX else "CSV"),
        ("Export generated at (UTC)", generated_at.strftime("%Y-%m-%dT%H:%M:%SZ") + " (generation time, not a recording time)"),
        ("Table type", "Synchronised group (union of exact native timestamps)" if spec.table == TABLE_SYNCHRONISED else "Independent recording"),
        ("Timing basis", kind_text),
        ("Recorder time basis", plan.time_basis or "not stated"),
        ("Display timezone", spec.zone if plan.kind == TIME_KIND_ABSOLUTE else "not applicable (no calendar date)"),
        ("Export scope", "Applied time range" if spec.scope == SCOPE_APPLIED else "Entire table"),
        ("First exported timestamp", formatter.text(plan.first_key_ns)),
        ("Last exported timestamp", formatter.text(plan.last_key_ns)),
        ("Data rows", plan.row_count),
        ("Channel columns", plan.column_count),
        ("Timestamp precision", f"{plan.digits} fractional-second digits: the exact canonical key of every row. The digits describe the stored key, "
                                "not the physical accuracy of the recorder's clock."),
    ]
    if plan.day_prefix:
        rows.append(("Time-of-day days", "D0 is the recording's reference day; D1 the next day, D-1 the previous day. The clock time repeats every 24 hours; the prefix keeps the key unambiguous."))
    for index, recording in enumerate(plan.recordings, start=1):
        rows.append((f"Recording {index}", f"{recording.label} | station: {recording.station or 'not stated'} | file: {', '.join(recording.files) or 'not stated'}"
                                           f" | time basis: {recording.time_basis or 'not stated'}"))
    for index, (column, header) in enumerate(zip(spec.columns, plan.headers), start=1):
        rows.append((f"Column {index}", f"{header} | channel: {clean_label(column.name, 120)} | type: {column.kind}"))
    for fact in plan.calculated:
        number = fact.column_index + 1
        rows.append((f"Calculated column {number}", f"{plan.headers[fact.column_index]} | channel: {fact.name} | calculation: {fact.operation} | unit: {fact.unit or 'none'}"
                                                  f" | reference recording: {fact.reference}"))
        rows.append((f"Calculated column {number} inputs", "; ".join(fact.inputs) or "not stated"))
        rows.append((f"Calculated column {number} parameters", "; ".join(fact.parameters) or "none"))
        rows.append((f"Calculated column {number} result", f"revision {fact.revision} | validity: {fact.provenance}"))
    rows.extend([
        ("Blank cell", "No native sample exists at that timestamp (synchronised tables). A recorded zero is written as 0; a missing sample is never zero."),
        ("Non-finite values", "NaN, Inf and -Inf are text cells; N/A marks a value whose classification is unknown."),
        ("Alignment", "Rows are exact native timestamps. No interpolation, resampling, downsampling, nearest-sample substitution or sample-and-hold was applied."),
        ("Excel numeric precision", "Excel stores and displays at most 15 significant digits; a value that needs 16 or 17 digits may differ in its last digit. "
                                    "Use the CSV export when the lossless numerical value is required."),
    ])
    return rows


# ---- jobs, tickets and the runtime -------------------------------------------------------------------------------------------------

STATUS_GENERATING = "generating"
STATUS_READY = "ready"
STATUS_FAILED = "failed"
STATUS_CANCELLED = "cancelled"
STATUS_EXPIRED = "expired"
STATUS_INVALIDATED = "invalidated"


@dataclass(eq=False)
class ExportJob:
    id: str
    workspace_id: str
    page_session: str
    plan: ExportPlan
    created: float
    status: str = STATUS_GENERATING
    rows_written: int = 0
    finished: float | None = None
    ready_at: float | None = None
    error_code: str | None = None
    error_message: str | None = None
    error_details: dict = field(default_factory=dict)
    directory: Path | None = None
    file: Path | None = None
    size: int = 0
    reserved: int = 0
    ticket: str | None = None
    redemptions: int = 0
    active_downloads: int = 0
    last_transfer_at: float = 0.0
    cancel: threading.Event = field(default_factory=threading.Event)
    invalidated: bool = False

    @property
    def filename(self) -> str:
        return self.plan.filename


@dataclass(frozen=True, slots=True)
class DownloadHandle:
    path: Path
    size: int
    filename: str
    content_type: str
    release: Callable[[bool], None]
    touch: Callable[[], None]                 # called as each chunk is sent: a hold that stops being touched is a dead connection


class TableExportRuntime:
    """The process-local export registry (`app.state.table_export`): one active generation at a time, a bounded set of completed files, and the tickets."""

    def __init__(self, limits: TableExportLimits, root: Path, *, application_version: str = "local", clock: Callable[[], float] = time.monotonic) -> None:
        self.limits = limits
        self.root = Path(root)
        self.application_version = application_version
        self._clock = clock
        self._lock = threading.RLock()
        self._jobs: dict[str, ExportJob] = {}
        self._tickets: dict[str, str] = {}
        self._active: ExportJob | None = None
        self._counters = {"started": 0, "completed": 0, "failed": 0, "cancelled": 0, "invalidated": 0, "expired": 0, "transfers_sent": 0, "busy_refusals": 0}
        #: test seam: called with (job, chunk_index) before every chunk is read
        self.chunk_hook: Callable[[ExportJob, int], None] | None = None

    # ---- lifecycle ----------------------------------------------------------------------------------------------------------------

    def startup_cleanup(self) -> None:
        """The export directory belongs to this module alone, and no job survives a process: whatever is in it was left by a process that died."""
        with self._lock:
            shutil.rmtree(self.root, ignore_errors=True)
            self.root.mkdir(parents=True, exist_ok=True)
            try:
                os.chmod(self.root, 0o700)
            except OSError:
                pass

    def shutdown(self) -> None:
        with self._lock:
            for job in list(self._jobs.values()):
                job.cancel.set()
        deadline = time.monotonic() + 5.0
        while time.monotonic() < deadline:
            with self._lock:
                if self._active is None:
                    break
            time.sleep(0.05)
        with self._lock:
            self._jobs.clear()
            self._tickets.clear()
            shutil.rmtree(self.root, ignore_errors=True)

    # ---- bookkeeping --------------------------------------------------------------------------------------------------------------

    def _retained_bytes(self) -> int:
        return sum(j.size if j.status == STATUS_READY else j.reserved for j in self._jobs.values() if j.status in (STATUS_READY, STATUS_GENERATING))

    def _completed(self) -> list[ExportJob]:
        return [j for j in self._jobs.values() if j.status == STATUS_READY]

    def _remove_files(self, job: ExportJob) -> None:
        if job.directory is not None:
            shutil.rmtree(job.directory, ignore_errors=True)
        job.file = None
        job.size = 0
        job.reserved = 0
        if job.ticket:
            self._tickets.pop(job.ticket, None)
            job.ticket = None

    def _finish(self, job: ExportJob, status: str, *, code: str | None = None, message: str | None = None, details: dict | None = None) -> None:
        job.status = status
        job.finished = self._clock()
        job.error_code, job.error_message, job.error_details = code, message, details or {}

    def _purge_locked(self) -> None:
        now = self._clock()
        for job in list(self._jobs.values()):
            if job.active_downloads and now - job.last_transfer_at > TRANSFER_STALL_S:
                job.active_downloads = 0                       # the transfer's connection died without releasing its hold: it must not keep a file for ever
            if job.status == STATUS_READY and job.ready_at is not None and now - job.ready_at > self.limits.ticket_ttl_s and job.active_downloads == 0:
                self._remove_files(job)
                self._finish(job, STATUS_EXPIRED, code="table_export_gone", message="The export expired; start it again.")
                self._counters["expired"] += 1
            elif job.status not in (STATUS_GENERATING, STATUS_READY) and job.finished is not None and now - job.finished > self.limits.job_record_ttl_s:
                self._remove_files(job)
                del self._jobs[job.id]

    def purge(self) -> None:
        with self._lock:
            self._purge_locked()

    def is_busy(self) -> bool:
        with self._lock:
            self._purge_locked()
            return self._active is not None

    # ---- admission ----------------------------------------------------------------------------------------------------------------

    def _estimate(self, plan: ExportPlan) -> int:
        cells = plan.cell_count
        if plan.spec.fmt == FORMAT_XLSX:
            return cells * (self.limits.xlsx_temp_bytes_per_cell + self.limits.xlsx_final_bytes_per_cell)
        return cells * self.limits.csv_bytes_per_cell + 4096

    def start(self, plan: ExportPlan, registry: WorkspaceRegistry, sync_runtime: TableSyncRuntime) -> ExportJob:
        estimate = self._estimate(plan)
        with self._lock:
            self._purge_locked()
            if self._active is not None:
                self._counters["busy_refusals"] += 1
                raise TableExportBusyError("Another export is being generated. Try again when it has finished.", retry_after_s=10)
            if len(self._completed()) >= self.limits.max_completed_files:
                self._counters["busy_refusals"] += 1
                raise TableExportBusyError("Completed exports are waiting to be downloaded. Download one, or try again shortly.", retry_after_s=30)
            if estimate > self.limits.storage_budget_bytes:
                raise TableExportResourceLimitError(
                    f"This export would need about {estimate // (1024 * 1024):,} MiB of export storage; the limit on this server is "
                    f"{self.limits.storage_budget_mb:,} MiB. Apply a shorter time range or select fewer channels.",
                    details={"estimated_bytes": estimate, "storage_budget_bytes": self.limits.storage_budget_bytes})
            if self._retained_bytes() + estimate > self.limits.storage_budget_bytes:
                self._counters["busy_refusals"] += 1
                raise TableExportBusyError("The export storage is in use by other exports. Try again shortly.", retry_after_s=30)
            try:
                self.root.mkdir(parents=True, exist_ok=True)
                free = shutil.disk_usage(self.root).free
            except OSError as exc:
                raise TableExportStorageError("The export storage is not available.") from exc
            if free - estimate < self.limits.min_free_disk_bytes:
                raise TableExportResourceLimitError(
                    "There is not enough free disk space for this export. Apply a shorter time range or select fewer channels.",
                    details={"estimated_bytes": estimate})
            job = ExportJob(id=secrets.token_urlsafe(24), workspace_id=plan.spec.workspace_id, page_session=plan.spec.page_session, plan=plan,
                            created=self._clock(), reserved=estimate)
            job.directory = self.root / uuid.uuid4().hex
            self._jobs[job.id] = job
            self._active = job
            self._counters["started"] += 1
        context = contextvars.copy_context()
        thread = threading.Thread(target=context.run, args=(self._generate, job, registry, sync_runtime), name=f"table-export-{job.id[:6]}", daemon=True)
        try:
            thread.start()
        except Exception:                                     # noqa: BLE001 - never leave the slot taken
            with self._lock:
                self._active = None
                self._jobs.pop(job.id, None)
            raise
        return job

    # ---- generation ---------------------------------------------------------------------------------------------------------------

    def _check_live(self, job: ExportJob, started: float) -> None:
        if job.cancel.is_set():
            raise TableExportInvalidatedError("The export was invalidated.") if job.invalidated else TableExportCancelledError("The export was cancelled.")
        if self._clock() - started > self.limits.generation_timeout_s:
            raise TableExportResourceLimitError("The export took longer than the time allowed on this server and was stopped.")

    def _account_actual_bytes(self, job: ExportJob) -> None:
        """The reservation made at admission is an ESTIMATE (bytes per cell); this makes the storage budget a mechanism rather than a heuristic. Before every chunk
        the bytes really on disk for this job (the part file and, for XLSX, openpyxl's temporary sheet XML) are added to the accounting: the reservation never
        stays below them, and an export that has grown past the budget -- or into the free-disk reserve -- stops, removes its directory and publishes no file.
        An XLSX is projected with the workbook it has yet to zip, so the peak of its final save is inside the check."""
        assert job.directory is not None
        actual = 0
        try:
            actual = sum(entry.stat().st_size for entry in job.directory.iterdir() if entry.is_file())
        except OSError:
            pass
        if job.plan.spec.fmt == FORMAT_XLSX:
            actual += job.plan.cell_count * self.limits.xlsx_final_bytes_per_cell
        with self._lock:
            if actual > job.reserved:
                job.reserved = actual
            over_budget = self._retained_bytes() > self.limits.storage_budget_bytes
        if over_budget:
            raise TableExportResourceLimitError(
                f"The export has grown beyond the {self.limits.storage_budget_mb:,} MiB of export storage allowed on this server and was stopped; no file was produced. "
                "Apply a shorter time range or select fewer channels.", details={"actual_bytes": actual, "storage_budget_bytes": self.limits.storage_budget_bytes})
        try:
            free = shutil.disk_usage(self.root).free
        except OSError:
            return
        if free < self.limits.min_free_disk_bytes:
            raise TableExportResourceLimitError("The server is running out of disk space; the export was stopped and no file was produced.",
                                                details={"actual_bytes": actual})

    def _generate(self, job: ExportJob, registry: WorkspaceRegistry, sync_runtime: TableSyncRuntime) -> None:
        plan = job.plan
        page_session_id.set(job.page_session)
        started = self._clock()
        writer = None
        chunk_index = 0
        try:
            assert job.directory is not None
            job.directory.mkdir(parents=True, exist_ok=False)
            part = job.directory / "export.part"
            if plan.spec.fmt == FORMAT_XLSX:
                writer = XlsxFileWriter(part, plan, job.directory, info_rows(plan, self.application_version, datetime.now(timezone.utc)))
            else:
                writer = CsvFileWriter(part, plan)

            def before_chunk() -> None:
                nonlocal chunk_index
                self._check_live(job, started)
                self._account_actual_bytes(job)
                if self.chunk_hook is not None:
                    self.chunk_hook(job, chunk_index)
                chunk_index += 1

            source = (iter_independent_chunks(plan, registry, before_chunk) if plan.spec.table == TABLE_INDEPENDENT
                      else iter_synchronised_chunks(plan, registry, sync_runtime, before_chunk))
            for chunk in source:
                writer.write(chunk)
                with self._lock:
                    job.rows_written = writer.rows
            self._check_live(job, started)
            self._account_actual_bytes(job)
            writer.close()
            if writer.rows != plan.row_count:
                raise TableExportInvalidatedError("The export did not read every requested row; no file was produced.")
            final = job.directory / ("export.csv" if plan.spec.fmt == FORMAT_CSV else "export.xlsx")
            os.replace(part, final)
            size = final.stat().st_size
            with self._lock:
                if job.cancel.is_set():
                    raise TableExportInvalidatedError("The export was invalidated.") if job.invalidated else TableExportCancelledError("The export was cancelled.")
                job.file, job.size, job.reserved = final, size, 0
                job.ready_at = self._clock()
                job.ticket = secrets.token_urlsafe(32)
                self._tickets[job.ticket] = job.id
                self._finish(job, STATUS_READY)
                self._counters["completed"] += 1
        except BaseException as exc:                           # noqa: BLE001 - every failure ends the job; nothing incomplete is published
            if writer is not None and hasattr(writer, "abandon"):
                writer.abandon()
            code, message, details = self._failure(exc)
            with self._lock:
                self._remove_files(job)
                if isinstance(exc, TableExportCancelledError):
                    self._finish(job, STATUS_CANCELLED, code=code, message=message, details=details)
                    self._counters["cancelled"] += 1
                elif code == "table_export_invalidated":
                    self._finish(job, STATUS_INVALIDATED, code=code, message=message, details=details)
                    self._counters["invalidated"] += 1
                else:
                    self._finish(job, STATUS_FAILED, code=code, message=message, details=details)
                    self._counters["failed"] += 1
        finally:
            if getattr(_TEMP_ROUTE, "directory", None) is not None:
                prefix = str(job.directory)
                _openpyxl_writer.ALL_TEMP_FILES[:] = [n for n in _openpyxl_writer.ALL_TEMP_FILES if not n.startswith(prefix)]
                _TEMP_ROUTE.directory = None
            with self._lock:
                if job.status != STATUS_READY and job.directory is not None:
                    shutil.rmtree(job.directory, ignore_errors=True)
                if self._active is job:
                    self._active = None

    @staticmethod
    def _failure(exc: BaseException) -> tuple[str, str, dict]:
        if isinstance(exc, TableExportError):
            return exc.code, str(exc), exc.details
        if isinstance(exc, (TableGroupRevisionChangedError, TableTimeReferenceChangedError, TableGroupNotFoundError, TableGroupParticipantInvalidError,
                            TableGroupNotSynchronisableError)):
            return "table_export_invalidated", "The recordings or their timing changed while the export was being generated; no file was produced.", {}
        if isinstance(exc, (TableSyncBusyError, TableSyncResourceLimitError)):
            return "table_export_busy", "The server was too busy to read the table; no file was produced. Try again shortly.", {}
        if isinstance(exc, ImportServiceError):
            return "table_export_invalidated", "The table could not be read as it was when the export was requested; no file was produced.", {}
        if isinstance(exc, OSError):
            logger.exception("Table export storage failure")
            return "table_export_storage_unavailable", "The export file could not be written; no file was produced.", {}
        if isinstance(exc, ExportPrecisionError):
            return "table_export_failed", "A timestamp could not be written exactly; no file was produced.", {}
        logger.exception("Table export failed")
        return "table_export_failed", "The export failed; no file was produced.", {}

    # ---- status, cancel, download -------------------------------------------------------------------------------------------------

    def get(self, job_id: str, workspace_id: str, page_session: str) -> ExportJob:
        with self._lock:
            self._purge_locked()
            job = self._jobs.get(job_id)
            if job is None or job.workspace_id != workspace_id or job.page_session != page_session:
                raise TableExportNotFoundError("No such export.")
            return job

    def snapshot(self, job: ExportJob) -> dict:
        with self._lock:
            remaining = None
            if job.status == STATUS_READY and job.ready_at is not None:
                remaining = max(0, int(self.limits.ticket_ttl_s - (self._clock() - job.ready_at)))
            return {
                "id": job.id, "status": job.status, "format": job.plan.spec.fmt, "rows_total": job.plan.row_count, "rows_written": job.rows_written,
                "columns": job.plan.column_count, "cells": job.plan.cell_count, "filename": job.filename, "size": job.size or None,
                "ticket": job.ticket if job.status == STATUS_READY else None, "ticket_expires_in_s": remaining,
                "downloads_left": max(0, self.limits.max_redemptions - job.redemptions) if job.status == STATUS_READY else None,
                "error_code": job.error_code, "error_message": job.error_message, "error_details": job.error_details,
            }

    def cancel(self, job_id: str, workspace_id: str, page_session: str) -> ExportJob:
        with self._lock:
            job = self.get(job_id, workspace_id, page_session)
            if job.status == STATUS_GENERATING:
                job.cancel.set()
            elif job.status == STATUS_READY and job.active_downloads == 0:
                self._remove_files(job)
                self._finish(job, STATUS_CANCELLED, code="table_export_cancelled", message="The export was cancelled.")
                self._counters["cancelled"] += 1
            return job

    def open_download(self, ticket: str, workspace_id: str, validate: Callable[[ExportJob], None] | None = None) -> DownloadHandle:
        with self._lock:
            self._purge_locked()
            job_id = self._tickets.get(ticket)
            job = self._jobs.get(job_id) if job_id else None
            if job is None or job.workspace_id != workspace_id:
                raise TableExportNotFoundError("No such export download.")
            if job.status != STATUS_READY or job.file is None or job.redemptions >= self.limits.max_redemptions:
                raise TableExportGoneError("This export is no longer available; start it again.")
            if validate is not None:
                try:
                    validate(job)
                except TableExportError:
                    self._remove_files(job)
                    self._finish(job, STATUS_INVALIDATED, code="table_export_invalidated", message="The recordings changed; the export was removed.")
                    self._counters["invalidated"] += 1
                    raise
            job.redemptions += 1
            job.active_downloads += 1
            job.last_transfer_at = self._clock()
            path, size = job.file, job.size

        def touch() -> None:
            job.last_transfer_at = self._clock()

        def release(sent_to_the_end: bool) -> None:
            with self._lock:
                job.active_downloads = max(0, job.active_downloads - 1)
                if sent_to_the_end:
                    self._counters["transfers_sent"] += 1            # a statistic only: the file stays until its ticket expires or the export is dismissed

        return DownloadHandle(path=path, size=size, filename=job.filename, content_type=CONTENT_TYPES[job.plan.spec.fmt], release=release, touch=touch)

    # ---- workspace lifecycle ------------------------------------------------------------------------------------------------------

    def _invalidate(self, predicate: Callable[[ExportJob], bool]) -> int:
        count = 0
        with self._lock:
            for job in list(self._jobs.values()):
                if not predicate(job):
                    continue
                if job.status == STATUS_GENERATING:
                    job.invalidated = True
                    job.cancel.set()
                    count += 1
                elif job.status == STATUS_READY:
                    self._remove_files(job)
                    self._finish(job, STATUS_INVALIDATED, code="table_export_invalidated",
                                 message="The recordings changed after the export was prepared, so it was removed.")
                    self._counters["invalidated"] += 1
                    count += 1
        return count

    def invalidate_source(self, workspace_id: str, source_id: str, page_session: str | None = None) -> int:
        """A recording was removed or its time reference changed: an export that reads it is aborted (generating) or removed (completed, not yet downloaded).
        A time reference is interpreted per page session, so that change passes its `page_session` and leaves other pages' exports alone."""
        return self._invalidate(lambda j: j.workspace_id == workspace_id and source_id in j.plan.participating
                                and (page_session is None or j.page_session == page_session))

    def invalidate_session(self, workspace_id: str, page_session: str) -> int:
        """The page's time-reference interpretations were cleared: every export of that page was made under them."""
        return self._invalidate(lambda j: j.workspace_id == workspace_id and j.page_session == page_session)

    def invalidate_workspace(self, workspace_id: str) -> int:
        return self._invalidate(lambda j: j.workspace_id == workspace_id)

    def stats(self) -> dict:
        with self._lock:
            return {**self._counters, "active": 0 if self._active is None else 1, "completed_files": len(self._completed()), "retained_bytes": self._retained_bytes(),
                    "jobs": len(self._jobs), "tickets": len(self._tickets)}

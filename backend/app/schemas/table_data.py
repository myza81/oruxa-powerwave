"""Wire shape for the Table data service (Table Page Redesign, Slice S3): `POST .../sources/{source_id}/table-window`.

Additive; the existing `GET .../sources/{source_id}/table` (`app.schemas.table`) is unchanged. Column-oriented, JSON-first and standards
compliant: no NaN or Infinity literal is ever emitted (a non-finite cell is `null` plus an explicit entry in `exceptions`), and every
native timestamp is an integer number of nanoseconds that a JavaScript number holds exactly (see `app.services.table_data_service`).
"""

from __future__ import annotations

from typing import Literal

from pydantic import BaseModel, Field, model_validator

from app.services.table_data_service import (
    TABLE_WINDOW_DEFAULT_LIMIT,
    TABLE_WINDOW_MAX_CHANNELS,
    TABLE_WINDOW_MAX_LIMIT,
    TableWindowResult,
)


class TableSignalRef(BaseModel):
    """One requested column, by the channel's own name inside the recording named in the URL -- never a displayed or renamed name. The
    frontend's stable catalogue key `raw:<kind>:<sourceId>::<name>` maps onto exactly `(kind, name)` here."""

    kind: Literal["analog", "digital", "calculated"]
    name: str = Field(min_length=1, max_length=512)
    calculated_channel_id: str | None = Field(
        None, min_length=1, max_length=128,
        description="Required for (and only for) a `calculated` column: the calculated channel's own id. The name never identifies a calculated result.",
    )
    expected_result_revision: str | None = Field(
        None, max_length=512, description="Optional, `calculated` only: the result revision the caller expects; a different current revision answers the column as unavailable.",
    )

    @model_validator(mode="after")
    def _calculated_identity(self) -> "TableSignalRef":
        if self.kind == "calculated" and not self.calculated_channel_id:
            raise ValueError("A calculated column needs its calculated_channel_id.")
        if self.kind != "calculated" and (self.calculated_channel_id is not None or self.expected_result_revision is not None):
            raise ValueError("calculated_channel_id and expected_result_revision belong to a calculated column only.")
        return self


class TableWindowRequest(BaseModel):
    channels: list[TableSignalRef] = Field(
        default_factory=list,
        max_length=TABLE_WINDOW_MAX_CHANNELS,
        description="The columns to return, in this order. An empty list returns the timestamps only.",
    )
    offset: int = Field(0, ge=0, description="0-based native row index of the first returned row.")
    limit: int = Field(
        TABLE_WINDOW_DEFAULT_LIMIT, ge=1, le=TABLE_WINDOW_MAX_LIMIT,
        description=f"Maximum rows to return (at most {TABLE_WINDOW_MAX_LIMIT}).",
    )
    include_timestamps: bool = Field(True, description="False omits `elapsed_ns` (the caller already holds these rows' timestamps).")


class TableTimeOut(BaseModel):
    """The recording's timestamp authority, as the shared timestamp layer states it right now.

    kind `absolute`     `origin_epoch_s` + `origin_frac_ns` is the canonical UTC start instant; the frontend shows it in the display timezone.
    kind `time_of_day`  `origin_time_of_day_ns` is a date-neutral clock origin (nanoseconds after midnight); no date exists.
    kind `elapsed`      seconds since the recording's own origin. `elapsed_reason` is `clock_unverified` (a recorder clock exists but its
                        time basis is unverified, so no absolute time is shown) or `no_clock_reference`.
    A row's native timestamp is `origin + elapsed_ns[i]`; `time_reference_revision` changes whenever the user assigns or clears a clock
    interpretation, so a cached copy can be recognised as out of date.
    """

    kind: Literal["absolute", "time_of_day", "elapsed"]
    time_basis: str | None
    time_reference_revision: int
    elapsed_reason: str | None = None
    origin_epoch_s: int | None = None
    origin_frac_ns: int | None = None
    origin_time_of_day_ns: int | None = None
    total_row_count: int
    elapsed_ns_min: int | None = None
    elapsed_ns_max: int | None = None
    monotonic: bool
    has_duplicate_timestamps: bool
    min_step_ns: int | None = None
    fraction_digits_exact: int = Field(
        description="The fewest fractional-second digits (0..9) at which every native timestamp of the recording is written exactly."
    )


class TableColumnDataOut(BaseModel):
    """One column of the window. `values[i]` is the native value of window row `i` (an integer for a digital channel) or `null` where the
    cell is not a finite number; every `null` has an entry `[i, state]` in `exceptions`, state being `nan`, `pos_inf`, `neg_inf`,
    `invalid` (unknown classification) or `missing` (no native sample). A valid zero is the number 0."""

    kind: Literal["analog", "digital", "calculated"]
    name: str
    unit: str | None = None
    values: list[float | int | None]
    exceptions: list[tuple[int, Literal["nan", "pos_inf", "neg_inf", "invalid", "missing"]]]
    # S8 (calculated columns). A raw column is always `available`; a `stale` or `unavailable` calculated result carries no values (`values == []`).
    availability: Literal["available", "stale", "unavailable"] = "available"
    reason: str | None = None
    message: str | None = None
    calculated_channel_id: str | None = None
    result_revision: str | None = None
    qualifier: Literal["exploratory"] | None = None


class TableWindowOut(BaseModel):
    source_id: str
    offset: int
    limit: int
    returned_row_count: int
    total_row_count: int
    time: TableTimeOut
    elapsed_ns: list[int] | None = None
    columns: list[TableColumnDataOut]

    @classmethod
    def from_result(cls, result: TableWindowResult) -> "TableWindowOut":
        info = result.time
        profile = info.profile
        return cls(
            source_id=result.source_id,
            offset=result.offset,
            limit=result.limit,
            returned_row_count=result.returned_row_count,
            total_row_count=result.total_row_count,
            time=TableTimeOut(
                kind=info.kind,
                time_basis=info.time_basis,
                time_reference_revision=info.time_reference_revision,
                elapsed_reason=info.elapsed_reason,
                origin_epoch_s=info.origin_epoch_s,
                origin_frac_ns=info.origin_frac_ns,
                origin_time_of_day_ns=info.origin_time_of_day_ns,
                total_row_count=profile.row_count,
                elapsed_ns_min=profile.elapsed_ns_min,
                elapsed_ns_max=profile.elapsed_ns_max,
                monotonic=profile.monotonic,
                has_duplicate_timestamps=profile.has_duplicate_timestamps,
                min_step_ns=profile.min_step_ns,
                fraction_digits_exact=profile.fraction_digits_exact,
            ),
            elapsed_ns=result.elapsed_ns,
            columns=[
                TableColumnDataOut(
                    kind=c.kind, name=c.name, unit=c.unit, values=c.values, exceptions=c.exceptions, availability=c.availability, reason=c.reason,
                    message=c.message, calculated_channel_id=c.calculated_channel_id, result_revision=c.result_revision, qualifier=c.qualifier,
                )
                for c in result.columns
            ],
        )

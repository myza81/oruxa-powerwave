"""Wire shapes of the per-table export endpoints (Table Page Redesign S6): `/api/v1/workspaces/{workspace_id}/table-exports/...`.

The request is the Table the user was looking at when they pressed Export, as the LOGICAL model (the ordered selected columns of an independent table or of a
synchronised group), never rendered HTML and never the frontend's cached window. The applied time range is sent as the user's own From / To (exact, in the table's
basis) and is re-resolved by the backend through the same range services the Table page uses; a client never supplies a row number. The expected revision
(`expected_time_reference_revision` / `expected_group_revision`) guards the export against a recording or group that changed after the Table was read.

The display name and the recording label of a column are the frontend's own presentation text (custom channel names exist only there): untrusted, bounded and
sanitised by the backend. The unit is the backend's.
"""

from __future__ import annotations

from typing import Literal

from pydantic import BaseModel, Field, model_validator

from app.schemas.table_time import TableTimeIn, to_spec
from app.services.table_export_service import MAX_EXPORT_COLUMNS, ExportColumnSpec, ExportPlan, ExportSpec


class ExportColumnIn(BaseModel):
    source_id: str = Field(min_length=1, max_length=512)
    kind: Literal["analog", "digital", "calculated"]
    name: str = Field(min_length=1, max_length=512)
    display_name: str = Field("", max_length=400, description="The channel's name as the Table shows it (untrusted presentation text).")
    recording_label: str = Field("", max_length=400, description="The recording's label as the Table shows it (untrusted presentation text).")
    calculated_channel_id: str | None = Field(None, min_length=1, max_length=128, description="Required for (and only for) a `calculated` column.")

    @model_validator(mode="after")
    def _calculated_identity(self) -> "ExportColumnIn":
        if self.kind == "calculated" and not self.calculated_channel_id:
            raise ValueError("A calculated column needs its calculated_channel_id.")
        if self.kind != "calculated" and self.calculated_channel_id is not None:
            raise ValueError("calculated_channel_id belongs to a calculated column only.")
        return self


class TableExportRequest(BaseModel):
    table: Literal["independent", "synchronised"]
    source_id: str | None = Field(None, max_length=512, description="The recording of an independent table.")
    group_id: str | None = Field(None, max_length=512, description="The authoritative Time Group of a synchronised table.")
    participant_ids: list[str] = Field(default_factory=list, max_length=64, description="The declared participants of a synchronised table, in order.")
    columns: list[ExportColumnIn] = Field(min_length=1, max_length=MAX_EXPORT_COLUMNS, description="The table's logical columns in their order.")
    scope: Literal["applied", "entire"] = "applied"
    start: TableTimeIn | None = Field(None, description="The applied From (inclusive); required when `scope` is `applied`.")
    end: TableTimeIn | None = Field(None, description="The applied To (inclusive); required when `scope` is `applied`.")
    format: Literal["csv", "xlsx"]
    display_timezone: str | None = Field(None, max_length=80, description="The display timezone the absolute timestamps are written in (an IANA name).")
    table_label: str = Field("table", max_length=200, description="The table's name; the basis of the downloaded file's name.")
    expected_time_reference_revision: int | None = None
    expected_group_revision: str | None = Field(None, max_length=256)

    def to_spec(self, workspace_id: str, page_session: str) -> ExportSpec:
        return ExportSpec(
            workspace_id=workspace_id, page_session=page_session, table=self.table, scope=self.scope, fmt=self.format, zone=self.display_timezone,
            table_label=self.table_label, start=to_spec(self.start), end=to_spec(self.end), source_id=self.source_id, group_id=self.group_id,
            participant_ids=tuple(self.participant_ids), expected_time_reference_revision=self.expected_time_reference_revision,
            expected_group_revision=self.expected_group_revision,
            columns=tuple(ExportColumnSpec(c.source_id, c.kind, c.name, c.display_name, c.recording_label, c.calculated_channel_id) for c in self.columns))


class TableExportPlanOut(BaseModel):
    """What an export of this table, in this format and range, would contain -- validated against the limits, nothing generated."""

    rows: int
    columns: int
    cells: int
    format: Literal["csv", "xlsx"]
    scope: Literal["applied", "entire"]
    total_rows: int
    filename: str
    timestamp_header: str
    busy: bool

    @classmethod
    def from_plan(cls, plan: ExportPlan, busy: bool) -> "TableExportPlanOut":
        return cls(rows=plan.row_count, columns=plan.column_count, cells=plan.cell_count, format=plan.spec.fmt, scope=plan.spec.scope,
                   total_rows=plan.total_rows, filename=plan.filename, timestamp_header=plan.timestamp_header, busy=busy)


class TableExportJobOut(BaseModel):
    id: str
    status: Literal["generating", "ready", "failed", "cancelled", "expired", "invalidated"]
    format: Literal["csv", "xlsx"]
    rows_total: int
    rows_written: int
    columns: int
    cells: int
    filename: str
    size: int | None = None
    download_path: str | None = Field(None, description="Relative path of the native download (a short-lived ticket); present only while `ready`.")
    ticket_expires_in_s: int | None = None
    downloads_left: int | None = Field(None, description="How many more times the ticket can be redeemed (an interrupted transfer is retried); present only while `ready`.")
    error_code: str | None = None
    error_message: str | None = None
    error_details: dict = Field(default_factory=dict)

    @classmethod
    def from_snapshot(cls, snapshot: dict, workspace_id: str) -> "TableExportJobOut":
        ticket = snapshot.pop("ticket")
        from urllib.parse import quote
        path = f"/api/v1/workspaces/{quote(workspace_id, safe='')}/table-exports/downloads/{ticket}" if ticket else None
        return cls(**snapshot, download_path=path)

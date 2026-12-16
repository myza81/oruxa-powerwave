"""Application configuration.

All environment reads happen here. The rest of the application receives a
``Settings`` instance and never touches ``os.environ`` directly, which keeps
configuration testable and makes the full set of knobs discoverable in one
place.
"""

import os
from dataclasses import dataclass, field
from typing import Mapping

DEFAULT_CORS_ORIGINS = ("http://localhost:8101", "http://127.0.0.1:8101")

# MVP operating assumption, not a permanent technical limit -- see
# docs/project-memory/MIGRATION_PLAN.md's Phase 1 update. Deployment-specific
# values belong in configuration, not hard-coded business logic.
DEFAULT_MAX_EVENT_UPLOAD_SIZE_MB = 100

# Relay Import Slice 3: relay setting sheets (text/table PDFs, even scanned
# ones) are orders of magnitude smaller than COMTRADE/BEN recordings, so the
# recording limit above is deliberately NOT reused. Configurable via
# MAX_RELAY_IMPORT_UPLOAD_SIZE_MB.
DEFAULT_MAX_RELAY_IMPORT_UPLOAD_SIZE_MB = 20

# Event Reconstruction (DEC-124): a gap of at least this many seconds in a
# reconstruction timeline produces an advisory warning, never a rejection.
# Central default only -- deliberately not read from the environment and
# not user-facing yet (owner direction); change it here.
DEFAULT_EVENT_RECONSTRUCTION_LARGE_GAP_WARNING_S = 3600.0

# Relay review integrity (DEC-198 Amendment 5): the upload returns a signed, opaque validation token
# (HMAC-SHA256 with RELAY_REVIEW_SIGNING_KEY) that validation and Apply verify before trusting the
# interpretation it carries. A token expires after this many hours (RELAY_REVIEW_TOKEN_TTL_HOURS);
# the user then uploads the setting file again.
DEFAULT_RELAY_REVIEW_TOKEN_TTL_HOURS = 24
# A shorter key is refused: the key is a shared secret, not a password to remember.
MIN_RELAY_REVIEW_SIGNING_KEY_LENGTH = 32


class ConfigurationError(RuntimeError):
    """Raised when the environment does not describe a usable configuration."""


@dataclass(frozen=True, slots=True)
class RmsDisplayLimits:
    """RMS Waveform Toggle R3: the resource limits of the process-local RMS display cache and governor.

    The defaults are the owner's INITIAL DEV values (2026-11-29, DEV VPS: 2 vCPU, 3,819 MiB, no swap, no container limits, other
    applications on the host); they are neither permanent engineering limits nor approved production sizing, which is why the RMS display
    computes nothing in a production environment until the owner's approval of production sizing is stated (see
    `Settings.rms_display_released`). The three bytes-per-sample figures are the
    admission ESTIMATES of the transient memory of the real code paths, measured on the application's own DataFrame-backed arrays
    (uniform 115-117, irregular 49-52, eligibility steps 17 bytes per sample) plus a margin of roughly 10%.
    """

    cache_mb: int = 128
    eligibility_cache_entries: int = 4096
    workspace_quota_percent: int = 50
    max_entry_mb: int = 32
    transient_budget_mb: int = 256
    max_concurrency: int = 1
    max_inflight: int = 8
    eligibility_max_inflight: int = 2
    max_irregular_samples: int = 1_000_000
    queue_timeout_s: float = 15.0
    uniform_bytes_per_sample: int = 128
    irregular_bytes_per_sample: int = 58
    eligibility_bytes_per_sample: int = 20

    def __post_init__(self) -> None:
        for name in self.__dataclass_fields__:
            if getattr(self, name) <= 0:
                raise ConfigurationError(f"RMS display limit {name} must be positive (got {getattr(self, name)!r})")
        if self.workspace_quota_percent > 100:
            raise ConfigurationError("RMS display workspace quota must be at most 100 percent")
        if self.max_entry_bytes > self.workspace_quota_bytes:
            raise ConfigurationError("RMS display largest cacheable entry must fit in one workspace's cache quota")
        if self.max_inflight < self.max_concurrency:
            raise ConfigurationError("RMS display in-flight limit must be at least the number of compute slots")

    @property
    def cache_bytes(self) -> int:
        return self.cache_mb * 1024 * 1024

    @property
    def workspace_quota_bytes(self) -> int:
        return self.cache_bytes * self.workspace_quota_percent // 100

    @property
    def max_entry_bytes(self) -> int:
        return self.max_entry_mb * 1024 * 1024

    @property
    def transient_budget_bytes(self) -> int:
        return self.transient_budget_mb * 1024 * 1024


#: Environment variable -> RmsDisplayLimits field. All optional.
RMS_DISPLAY_ENV_FIELDS = {
    "RMS_DISPLAY_CACHE_MB": ("cache_mb", int),
    "RMS_DISPLAY_ELIGIBILITY_CACHE_ENTRIES": ("eligibility_cache_entries", int),
    "RMS_DISPLAY_WORKSPACE_QUOTA_PERCENT": ("workspace_quota_percent", int),
    "RMS_DISPLAY_MAX_ENTRY_MB": ("max_entry_mb", int),
    "RMS_DISPLAY_TRANSIENT_BUDGET_MB": ("transient_budget_mb", int),
    "RMS_DISPLAY_MAX_CONCURRENCY": ("max_concurrency", int),
    "RMS_DISPLAY_MAX_INFLIGHT": ("max_inflight", int),
    "RMS_DISPLAY_ELIGIBILITY_MAX_INFLIGHT": ("eligibility_max_inflight", int),
    "RMS_DISPLAY_MAX_IRREGULAR_SAMPLES": ("max_irregular_samples", int),
    "RMS_DISPLAY_QUEUE_TIMEOUT_S": ("queue_timeout_s", float),
    "RMS_DISPLAY_UNIFORM_BYTES_PER_SAMPLE": ("uniform_bytes_per_sample", int),
    "RMS_DISPLAY_IRREGULAR_BYTES_PER_SAMPLE": ("irregular_bytes_per_sample", int),
    "RMS_DISPLAY_ELIGIBILITY_BYTES_PER_SAMPLE": ("eligibility_bytes_per_sample", int),
}


def load_rms_display_limits(env: Mapping[str, str]) -> RmsDisplayLimits:
    """The RMS display limits from the environment; anything not stated keeps the initial DEV value."""
    values = {}
    for name, (field_name, kind) in RMS_DISPLAY_ENV_FIELDS.items():
        raw = env.get(name, "").strip()
        if not raw:
            continue
        try:
            values[field_name] = kind(raw)
        except ValueError:
            raise ConfigurationError(f"{name} must be a number (got {raw!r})") from None
    return RmsDisplayLimits(**values)


@dataclass(frozen=True, slots=True)
class TableSyncLimits:
    """Table Page Redesign S5a-1: the resource limits of the process-local synchronised-table union-index cache.

    A SEPARATE budget from the RMS display's (the two features have different sizes, lifetimes and failure modes, and one must not be able
    to starve the other), built on the same patterns: byte-capped LRU, per-workspace quota, leases, late-discard epochs and an admission
    estimate that errs high. The defaults are the S5a-1 INITIAL DEV values, justified by measurement in the S5a-1 record: the DEV VPS has
    2 vCPU and about 3.8 GiB with no swap and no container limits while hosting other applications, and the RMS display already reserves
    up to 128 MiB of cache plus 256 MiB of transient memory, so the synchronised tables ask for a smaller share. They are neither
    permanent engineering limits nor approved production sizing.

    What is retained per entry: one int64 key array per participating recording (8 bytes per native row) plus the coincidence index
    (18 bytes per key shared by two or more recordings). What is transient while an entry is built: see `build_bytes_per_row`.
    """

    cache_mb: int = 64
    workspace_quota_percent: int = 50
    max_entry_mb: int = 32
    transient_budget_mb: int = 128
    max_builds: int = 1
    max_participants: int = 64
    queue_timeout_s: float = 10.0
    #: Admission estimate (bytes per participating native row) of the TRANSIENT memory of building one entry. Measured on the S5a-1
    #: benchmark and its scaled variants (see the S5a-1 record), plus a margin of about 25%.
    build_bytes_per_row: int = 64

    def __post_init__(self) -> None:
        for name in self.__dataclass_fields__:
            if getattr(self, name) <= 0:
                raise ConfigurationError(f"Table sync limit {name} must be positive (got {getattr(self, name)!r})")
        if self.workspace_quota_percent > 100:
            raise ConfigurationError("Table sync workspace quota must be at most 100 percent")
        if self.max_entry_bytes > self.workspace_quota_bytes:
            raise ConfigurationError("Table sync largest cacheable entry must fit in one workspace's cache quota")
        if self.max_entry_bytes > self.cache_bytes:
            raise ConfigurationError("Table sync largest cacheable entry must fit in the cache")

    @property
    def cache_bytes(self) -> int:
        return self.cache_mb * 1024 * 1024

    @property
    def workspace_quota_bytes(self) -> int:
        return self.cache_bytes * self.workspace_quota_percent // 100

    @property
    def max_entry_bytes(self) -> int:
        return self.max_entry_mb * 1024 * 1024

    @property
    def transient_budget_bytes(self) -> int:
        return self.transient_budget_mb * 1024 * 1024


#: Environment variable -> TableSyncLimits field. All optional.
TABLE_SYNC_ENV_FIELDS = {
    "TABLE_SYNC_CACHE_MB": ("cache_mb", int),
    "TABLE_SYNC_WORKSPACE_QUOTA_PERCENT": ("workspace_quota_percent", int),
    "TABLE_SYNC_MAX_ENTRY_MB": ("max_entry_mb", int),
    "TABLE_SYNC_TRANSIENT_BUDGET_MB": ("transient_budget_mb", int),
    "TABLE_SYNC_MAX_BUILDS": ("max_builds", int),
    "TABLE_SYNC_MAX_PARTICIPANTS": ("max_participants", int),
    "TABLE_SYNC_QUEUE_TIMEOUT_S": ("queue_timeout_s", float),
    "TABLE_SYNC_BUILD_BYTES_PER_ROW": ("build_bytes_per_row", int),
}


def load_table_sync_limits(env: Mapping[str, str]) -> TableSyncLimits:
    """The synchronised-table limits from the environment; anything not stated keeps the initial DEV value."""
    values = {}
    for name, (field_name, kind) in TABLE_SYNC_ENV_FIELDS.items():
        raw = env.get(name, "").strip()
        if not raw:
            continue
        try:
            values[field_name] = kind(raw)
        except ValueError:
            raise ConfigurationError(f"{name} must be a number (got {raw!r})") from None
    return TableSyncLimits(**values)


@dataclass(frozen=True, slots=True)
class TableExportLimits:
    """Table Page Redesign S6: the resource limits of the per-table export (a completed file generated in the background and delivered by a short-lived ticket).

    Initial DEV values, deliberately BELOW the owner's investigation ceilings (CSV 50,000,000 and XLSX 10,000,000 data cells, one active generation per process),
    which may not be raised without owner approval -- the constructor refuses a value above them. They are provisional like `TableSyncLimits`: measured on a
    developer laptop, not on the 2 vCPU DEV VPS, and not an approved production sizing. A data cell is one value or one timestamp cell (the Timestamp column counts).

    The byte estimates err high: CSV writes the final file only (about 12 to 20 bytes per cell measured); an openpyxl write-only workbook also writes the sheet XML to a
    temporary file (about 54 bytes per cell measured) before zipping it into the workbook (about 14 bytes per cell measured), so an XLSX export reserves both.
    """

    csv_max_cells: int = 20_000_000
    xlsx_max_cells: int = 4_000_000
    storage_budget_mb: int = 1024
    min_free_disk_mb: int = 512
    max_completed_files: int = 4
    ticket_ttl_s: int = 300
    max_redemptions: int = 3
    job_record_ttl_s: int = 900
    generation_timeout_s: int = 3600
    csv_bytes_per_cell: int = 24
    xlsx_temp_bytes_per_cell: int = 64
    xlsx_final_bytes_per_cell: int = 16

    CSV_CELL_CEILING = 50_000_000
    XLSX_CELL_CEILING = 10_000_000

    def __post_init__(self) -> None:
        for name in self.__dataclass_fields__:
            if getattr(self, name) <= 0:
                raise ConfigurationError(f"Table export limit {name} must be positive (got {getattr(self, name)!r})")
        if self.csv_max_cells > self.CSV_CELL_CEILING:
            raise ConfigurationError(f"Table export CSV cell limit may not exceed the approved ceiling of {self.CSV_CELL_CEILING}")
        if self.xlsx_max_cells > self.XLSX_CELL_CEILING:
            raise ConfigurationError(f"Table export XLSX cell limit may not exceed the approved ceiling of {self.XLSX_CELL_CEILING}")

    @property
    def storage_budget_bytes(self) -> int:
        return self.storage_budget_mb * 1024 * 1024

    @property
    def min_free_disk_bytes(self) -> int:
        return self.min_free_disk_mb * 1024 * 1024


#: Environment variable -> TableExportLimits field. All optional.
TABLE_EXPORT_ENV_FIELDS = {
    "TABLE_EXPORT_CSV_MAX_CELLS": "csv_max_cells",
    "TABLE_EXPORT_XLSX_MAX_CELLS": "xlsx_max_cells",
    "TABLE_EXPORT_STORAGE_BUDGET_MB": "storage_budget_mb",
    "TABLE_EXPORT_MIN_FREE_DISK_MB": "min_free_disk_mb",
    "TABLE_EXPORT_MAX_COMPLETED_FILES": "max_completed_files",
    "TABLE_EXPORT_TICKET_TTL_S": "ticket_ttl_s",
    "TABLE_EXPORT_MAX_REDEMPTIONS": "max_redemptions",
    "TABLE_EXPORT_JOB_RECORD_TTL_S": "job_record_ttl_s",
    "TABLE_EXPORT_GENERATION_TIMEOUT_S": "generation_timeout_s",
}


def load_table_export_limits(env: Mapping[str, str]) -> TableExportLimits:
    """The export limits from the environment; anything not stated keeps the initial DEV value."""
    values = {}
    for name, field_name in TABLE_EXPORT_ENV_FIELDS.items():
        raw = env.get(name, "").strip()
        if not raw:
            continue
        try:
            values[field_name] = int(raw)
        except ValueError:
            raise ConfigurationError(f"{name} must be an integer (got {raw!r})") from None
    return TableExportLimits(**values)


@dataclass(frozen=True, slots=True)
class Settings:
    environment: str
    storage_type: str
    storage_path: str
    cors_origins: tuple[str, ...]
    database_url: str | None
    max_event_upload_size_mb: int
    # Phase 4A-UAT3: build provenance. Sourced ONLY from the APP_VERSION
    # environment variable (compose.yaml passes through the exact value
    # deploy.yml sets to `github.sha` -- the full 40-character commit SHA),
    # never computed by running `git` inside the running container/process.
    # "local" is the deliberate, truthful fallback when no deployment set
    # it (bare `docker run`, a plain `uvicorn` dev session) -- same
    # convention scripts/deploy.sh's own `APP_VERSION="${APP_VERSION:-local}"`
    # already uses, never a fabricated commit hash.
    git_sha: str
    version: str
    event_reconstruction_large_gap_warning_s: float = DEFAULT_EVENT_RECONSTRUCTION_LARGE_GAP_WARNING_S
    max_relay_import_upload_size_mb: int = DEFAULT_MAX_RELAY_IMPORT_UPLOAD_SIZE_MB
    # DEC-198 Amendment 5. The shared secret that signs relay review validation tokens; every
    # instance serving one deployment must use the same value. Never logged, never in a response.
    # ``None`` only outside a deployment (local development / tests): the application then signs
    # with a random per-process key (see app.services.relay_review_token.signer_from_settings).
    relay_review_signing_key: str | None = field(default=None, repr=False)
    relay_review_token_ttl_hours: int = DEFAULT_RELAY_REVIEW_TOKEN_TTL_HOURS
    # Stage 7: legacy BEN5K experimental decoder. Off by default; enable with
    # BEN5K_EXPERIMENTAL_ENABLED=1 in the environment. Never frontend-controlled.
    ben5k_experimental_enabled: bool = False
    # D3-S2 (ER-D3 / D3-OD1, D3-OD3): the SERVER-SIDE gate for converting a CSV/Excel file that has a meaningful ordered sample sequence but no
    # sampling interval or rate (a native index-only recording) and for the explicit Row order Time Axis. Closed (False) by default; open only
    # through INDEX_RECORDING_INGESTION_ENABLED=1. It carries no environment-specific behaviour. It stays closed in every deployed environment
    # until the index presentation (D3-S3) exists and its DEV UAT is separately authorised. Never frontend-controlled.
    index_recording_ingestion_enabled: bool = False
    # NF-3B (NF-001 / DEC-217, owner decision O-1): the SERVER-SIDE release gate for a Manual nominal-frequency override. Closed
    # (False) by default; open only through NOMINAL_FREQUENCY_MANUAL_OVERRIDE_ENABLED, which is accepted only when ENVIRONMENT=development
    # (a local process, an isolated test process or the DEV deployment; NF-3I, owner 2026-11-28) and refused anywhere else, PROD included.
    # While closed the backend refuses to store a Manual value (409), reports and uses the Auto value for
    # every recording, and no engineering consumer can be influenced by a stored override. Never frontend-controlled: the UI
    # flag only shows or hides a control, it is not enforcement.
    nominal_frequency_manual_override_enabled: bool = False
    # RMS Waveform Toggle R3: the cache and resource-governor limits (initial DEV values by default; every one explicit in production).
    rms_display: RmsDisplayLimits = field(default_factory=RmsDisplayLimits)
    # RMS Waveform Toggle R3: the owner has approved PRODUCTION sizing of those limits (RMS_DISPLAY_PRODUCTION_LIMITS_APPROVED=1). False
    # by default; only consulted when ENVIRONMENT=production. Never frontend-controlled.
    rms_display_production_approved: bool = False
    # Table Page Redesign S5a-1: the synchronised-table union-index cache limits (initial DEV values by default).
    table_sync: TableSyncLimits = field(default_factory=TableSyncLimits)
    # Table Page Redesign S6: the per-table export limits (initial DEV values by default, below the approved ceilings).
    table_export: TableExportLimits = field(default_factory=TableExportLimits)

    @property
    def rms_display_released(self) -> bool:
        """The RMS display may compute: any non-production environment (the limits are DEV sizing), or production once approved."""
        return not self.is_production or self.rms_display_production_approved

    @property
    def is_production(self) -> bool:
        return self.environment == "production"

    @property
    def is_deployed(self) -> bool:
        """A deployed build: production, or any build the deploy workflows started (they set
        APP_VERSION to the deployed commit; it is "local" otherwise). DEV on the VPS runs with
        ENVIRONMENT=development, so the environment name alone does not say "deployed"."""
        return self.is_production or self.git_sha != "local"

    @property
    def max_event_upload_size_bytes(self) -> int:
        return self.max_event_upload_size_mb * 1024 * 1024

    @property
    def max_relay_import_upload_size_bytes(self) -> int:
        return self.max_relay_import_upload_size_mb * 1024 * 1024


def _split_origins(raw: str) -> tuple[str, ...]:
    return tuple(origin.strip() for origin in raw.split(",") if origin.strip())


def load_settings(env: Mapping[str, str] | None = None) -> Settings:
    """Build ``Settings`` from a mapping, defaulting to the process environment.

    Reading configuration is deliberately separate from acting on it: this
    function performs no filesystem or network access, so importing the
    application is always side-effect free.
    """
    env = os.environ if env is None else env

    environment = env.get("ENVIRONMENT", "development").strip().lower()

    storage_type = env.get("STORAGE_TYPE", "local").strip().lower()
    if storage_type != "local":
        raise ConfigurationError(
            f"Unsupported storage backend: {storage_type!r} (expected 'local')"
        )

    storage_path = env.get("STORAGE_PATH", "").strip()
    if not storage_path:
        raise ConfigurationError(
            "STORAGE_PATH must be set to a writable directory for local storage"
        )

    raw_origins = env.get("CORS_ORIGINS", "").strip()
    cors_origins = _split_origins(raw_origins) if raw_origins else DEFAULT_CORS_ORIGINS
    if environment == "production" and not raw_origins:
        raise ConfigurationError(
            "CORS_ORIGINS must be set explicitly when ENVIRONMENT=production"
        )

    database_url = env.get("DATABASE_URL", "").strip() or None

    raw_max_upload = env.get("MAX_EVENT_UPLOAD_SIZE_MB", "").strip()
    if raw_max_upload:
        try:
            max_event_upload_size_mb = int(raw_max_upload)
        except ValueError as exc:
            raise ConfigurationError(
                f"MAX_EVENT_UPLOAD_SIZE_MB must be an integer, got {raw_max_upload!r}"
            ) from exc
        if max_event_upload_size_mb <= 0:
            raise ConfigurationError("MAX_EVENT_UPLOAD_SIZE_MB must be a positive integer")
    else:
        max_event_upload_size_mb = DEFAULT_MAX_EVENT_UPLOAD_SIZE_MB

    raw_relay_max = env.get("MAX_RELAY_IMPORT_UPLOAD_SIZE_MB", "").strip()
    if raw_relay_max:
        try:
            max_relay_import_upload_size_mb = int(raw_relay_max)
        except ValueError as exc:
            raise ConfigurationError(
                f"MAX_RELAY_IMPORT_UPLOAD_SIZE_MB must be an integer, got {raw_relay_max!r}"
            ) from exc
        if max_relay_import_upload_size_mb <= 0:
            raise ConfigurationError("MAX_RELAY_IMPORT_UPLOAD_SIZE_MB must be a positive integer")
    else:
        max_relay_import_upload_size_mb = DEFAULT_MAX_RELAY_IMPORT_UPLOAD_SIZE_MB

    # Phase 4A-UAT3: APP_VERSION is the full deployed Git commit SHA
    # (deploy.yml sets it to `github.sha`; compose.yaml passes it through
    # unchanged) -- read verbatim, never derived by running `git` here.
    # "local" (blank/unset) is the truthful fallback, never a fabricated
    # hash; `version` is simply its short (7-char) form, matching `git rev-parse
    # --short` convention, except "local" itself is already short enough to
    # pass through unchanged rather than being truncated into nonsense.
    git_sha = env.get("APP_VERSION", "").strip() or "local"
    version = git_sha if git_sha == "local" else git_sha[:7]

    # DEC-198 Amendment 5: required in every deployed build (never generated there, so all instances
    # of a deployment verify each other's tokens); optional for local development and tests. The
    # value is never echoed in an error.
    signing_key = env.get("RELAY_REVIEW_SIGNING_KEY", "").strip() or None
    deployed = environment == "production" or git_sha != "local"
    if signing_key is None and deployed:
        raise ConfigurationError(
            "RELAY_REVIEW_SIGNING_KEY must be set in a deployed environment "
            f"(a random secret of at least {MIN_RELAY_REVIEW_SIGNING_KEY_LENGTH} characters, the same for every instance)"
        )
    if signing_key is not None and len(signing_key) < MIN_RELAY_REVIEW_SIGNING_KEY_LENGTH:
        raise ConfigurationError(
            f"RELAY_REVIEW_SIGNING_KEY must be at least {MIN_RELAY_REVIEW_SIGNING_KEY_LENGTH} characters long"
        )

    raw_ttl = env.get("RELAY_REVIEW_TOKEN_TTL_HOURS", "").strip()
    if raw_ttl:
        try:
            relay_review_token_ttl_hours = int(raw_ttl)
        except ValueError as exc:
            raise ConfigurationError(
                f"RELAY_REVIEW_TOKEN_TTL_HOURS must be an integer, got {raw_ttl!r}"
            ) from exc
        if relay_review_token_ttl_hours <= 0:
            raise ConfigurationError("RELAY_REVIEW_TOKEN_TTL_HOURS must be a positive integer")
    else:
        relay_review_token_ttl_hours = DEFAULT_RELAY_REVIEW_TOKEN_TTL_HOURS

    ben5k_experimental_enabled = env.get("BEN5K_EXPERIMENTAL_ENABLED", "").strip().lower() in (
        "1", "true", "yes"
    )
    index_recording_ingestion_enabled = env.get("INDEX_RECORDING_INGESTION_ENABLED", "").strip().lower() in (
        "1", "true", "yes"
    )

    # NF-3B (O-1) / NF-3I (O-12): the Manual nominal-frequency override is closed by default and released for DEV only. The variable is
    # accepted when ENVIRONMENT=development (a local process, an isolated test process, or the DEV deployment, whose overlay sets it
    # deliberately) and refused outright for any other environment, so a production environment file that carries it can never open the
    # gate unnoticed. Outside DEV the default stays closed.
    nominal_frequency_manual_override_enabled = env.get(
        "NOMINAL_FREQUENCY_MANUAL_OVERRIDE_ENABLED", "").strip().lower() in ("1", "true", "yes")
    if nominal_frequency_manual_override_enabled and environment != "development":
        raise ConfigurationError(
            "NOMINAL_FREQUENCY_MANUAL_OVERRIDE_ENABLED is released for ENVIRONMENT=development only "
            f"(got ENVIRONMENT={environment!r}); the Manual nominal-frequency override is not released there"
        )

    return Settings(
        environment=environment,
        storage_type=storage_type,
        storage_path=storage_path,
        cors_origins=cors_origins,
        database_url=database_url,
        max_event_upload_size_mb=max_event_upload_size_mb,
        max_relay_import_upload_size_mb=max_relay_import_upload_size_mb,
        git_sha=git_sha,
        version=version,
        relay_review_signing_key=signing_key,
        relay_review_token_ttl_hours=relay_review_token_ttl_hours,
        ben5k_experimental_enabled=ben5k_experimental_enabled,
        index_recording_ingestion_enabled=index_recording_ingestion_enabled,
        nominal_frequency_manual_override_enabled=nominal_frequency_manual_override_enabled,
        rms_display=load_rms_display_limits(env),
        table_sync=load_table_sync_limits(env),
        table_export=load_table_export_limits(env),
        rms_display_production_approved=env.get("RMS_DISPLAY_PRODUCTION_LIMITS_APPROVED", "").strip().lower() in ("1", "true", "yes"),
    )

"""Powerwave API application.

Served via uvicorn's factory mode (``app.main:create_app --factory``) so that
importing this module has no side effects at all: no environment reads, no
filesystem access, and nothing to stub out in tests.
"""

from contextlib import asynccontextmanager
from pathlib import Path

from fastapi import FastAPI, Request
from fastapi.middleware.cors import CORSMiddleware
from starlette.responses import JSONResponse

from app.api.v1.calculator import router as calculator_v1_router
from app.api.v1.calculated_channels import router as calculated_channels_v1_router
from app.api.v1.compliance import router as compliance_v1_router
from app.api.v1.engineering_contexts import router as engineering_contexts_v1_router
from app.api.v1.event_reconstruction import router as event_reconstruction_v1_router
from app.api.v1.measurement_groups import router as measurement_groups_v1_router
from app.api.v1.measurement_side import router as measurement_side_v1_router
from app.api.v1.nominal_frequency import router as nominal_frequency_v1_router
from app.api.v1.rms_display import router as rms_display_v1_router
from app.api.v1.table_groups import router as table_groups_v1_router
from app.api.v1.table_exports import router as table_exports_v1_router
from app.api.v1.rms_display_openapi import install_rms_display_openapi
from app.api.v1.oscillation import router as oscillation_v1_router
from app.api.v1.per_unit import router as per_unit_v1_router
from app.api.v1.preparation_sources import router as preparation_sources_v1_router
from app.api.v1.protection_instrument_context import router as protection_instrument_context_v1_router
from app.api.v1.reference_profiles import router as reference_profiles_v1_router
from app.api.v1.relay_import import RELAY_IMPORT_UPLOAD_PATH, router as relay_import_v1_router
from app.api.v1.sources import router as sources_v1_router
from app.api.v1.vi_pairs import router as vi_pairs_v1_router
from app.api.v1.synchronization import router as synchronization_v1_router
from app.api.v1.workspaces import router as workspaces_v1_router
from app.config import Settings, load_settings
from app.domain.parameter_catalog.loader import verify_shipped_catalogs
from app.services.calculated_channel_registry import CalculatedChannelRegistry
from app.services.current_group_config_registry import CurrentGroupConfigRegistry
from app.services.engineering_context_registry import EngineeringContextRegistry
from app.services.event_reconstruction_registry import EventReconstructionRegistry
from app.services.measurement_group_registry import MeasurementGroupRegistry
from app.services.measurement_side_registry import MeasurementSideRegistry
from app.services.nominal_frequency_access import NominalFrequencyAccess
from app.services.nominal_frequency_registry import NominalFrequencyRegistry
from app.services.rms_series_service import RmsDisplayRuntime
from app.services.table_sync_cache import TableSyncRuntime
from app.services.table_export_service import TableExportRuntime, install_access_log_redaction
from app.services.per_unit_registry import PerUnitRegistry
from app.services.preparation_session_registry import PreparationSessionRegistry
from app.services.compliance_alignment_registry import ComplianceAlignmentRegistry
from app.services.reference_layer_registry import ReferenceLayerRegistry
from app.services.reference_profile_registry import ReferenceProfileRegistry
from app.services.relay_review_token import signer_from_settings
from app.services.synchronization_registry import SynchronizationRegistry
from app.services.voltage_group_config_registry import VoltageGroupConfigRegistry
from app.services.workspace_registry import WorkspaceRegistry
from app.services.workspace_session import page_session_id
from app.storage import StorageBackend, get_storage

# Multipart body overhead (boundaries, part headers) beyond the raw file
# bytes -- generous margin so a legitimate upload right at the configured
# limit is never rejected by this fast pre-check.
_MULTIPART_OVERHEAD_BYTES = 1024 * 1024


def create_app(settings: Settings | None = None) -> FastAPI:
    """Build the application.

    Settings are resolved here rather than at module scope so tests can supply
    their own, and storage is constructed during startup rather than at import
    time so importing this module never touches the filesystem.
    """
    settings = load_settings() if settings is None else settings

    @asynccontextmanager
    async def lifespan(app: FastAPI):
        # DEC-195: the shipped parameter catalogs are validated before the service accepts a request; an
        # invalid catalog is never partly activated (this raises, naming every problem).
        verify_shipped_catalogs()
        app.state.storage = get_storage(settings)
        # In-memory only, per docs/project-memory/MIGRATION_PLAN.md's
        # Critical New Storage Decision: source metadata lives here for the
        # life of the process; nothing about an uploaded event file is ever
        # written to StorageBackend. See app/services/workspace_registry.py.
        app.state.workspace_registry = WorkspaceRegistry()
        # Phase 5A (DEC-047): a separate, sibling in-memory registry for
        # calculated channels -- see app.services.calculated_channel_registry's
        # own module docstring for why this is not folded into
        # WorkspaceRegistry itself.
        app.state.calculated_channel_registry = CalculatedChannelRegistry()
        # Phase 5C (DEC-049): a third sibling in-memory registry, same
        # structural shape as the two above -- see
        # app.services.per_unit_registry's own module docstring.
        app.state.per_unit_registry = PerUnitRegistry()
        # Slice 1 (DEC-050): a fourth sibling in-memory registry -- internal
        # scaffolding for the future measurement-group-aware Per-Unit
        # redesign, not yet wired into any API router. See
        # app.services.measurement_group_registry's own module docstring.
        app.state.measurement_group_registry = MeasurementGroupRegistry()
        # Slice 3 (DEC-050): a fifth sibling in-memory registry -- Voltage
        # measurement-group base configuration, not yet wired into any API
        # router. See app.services.voltage_group_config_registry's own
        # module docstring.
        app.state.voltage_group_config_registry = VoltageGroupConfigRegistry()
        # Slice 4 (DEC-050): a sixth sibling in-memory registry -- Current
        # measurement-group base configuration, not yet wired into any API
        # router. See app.services.current_group_config_registry's own
        # module docstring.
        app.state.current_group_config_registry = CurrentGroupConfigRegistry()
        # Slice 1 of waveform time synchronization: a seventh sibling
        # in-memory registry -- manual per-source alignment offsets. See
        # app.services.synchronization_registry's own module docstring.
        app.state.synchronization_registry = SynchronizationRegistry()
        # CSV/Excel ingestion Slice 1 (DEC-072): an eighth sibling
        # in-memory registry -- raw, immutable CSV preparation sessions.
        # Deliberately NOT the WorkspaceRegistry (a preparation session
        # is not a SourceMetadata/ActiveSource -- it has no parsed
        # DisturbanceRecord) -- see
        # app.services.preparation_session_registry's own module
        # docstring for why an in-memory sibling registry, not
        # StorageBackend, was chosen for Slice 1.
        app.state.preparation_session_registry = PreparationSessionRegistry()
        # Analysis Guardrail Slice 1: a ninth sibling in-memory registry --
        # Engineering Context (physical/logical bay) identity and durable
        # phase metadata, the foundation a later slice's automatic
        # analysis-input resolver builds on. See
        # app.services.engineering_context_registry's own module
        # docstring.
        app.state.engineering_context_registry = EngineeringContextRegistry()
        # D5A-2B2A: in-memory, ephemeral engineer decisions for the unified
        # measurement side (Level 1 per recording, Level 2 per bay). See
        # app.services.measurement_side_registry's own module docstring.
        app.state.measurement_side_registry = MeasurementSideRegistry()
        # NF-1: in-memory, ephemeral engineer value for a recording's nominal frequency (Auto is never stored). See
        # app.services.nominal_frequency_registry's own module docstring.
        app.state.nominal_frequency_registry = NominalFrequencyRegistry()
        # NF-3B (O-1): the one release-gated accessor of a recording's effective nominal frequency. The gate comes from
        # `Settings` (never from the frontend) and is closed unless a local/isolated process opened it explicitly.
        app.state.nominal_frequency_access = NominalFrequencyAccess(
            app.state.workspace_registry, app.state.nominal_frequency_registry,
            manual_override_enabled=settings.nominal_frequency_manual_override_enabled)
        # RMS Waveform Toggle R3: the process-local RMS display runtime -- the resource governor and the two discardable caches (RMS
        # series, eligibility steps). Memory only; limits from `Settings.rms_display`. Evicted on every source, calculated-channel and
        # workspace deletion (see the delete endpoints). See app.services.rms_series_service's module docstring.
        app.state.rms_display = RmsDisplayRuntime(settings.rms_display, released=settings.rms_display_released)
        # Table Page Redesign S5a-1: the process-local runtime of the synchronised tables -- the bounded union-index cache and its limits
        # (`Settings.table_sync`). Memory only and discardable; evicted on source removal, time-reference change, session clear and workspace
        # reset. A separate budget from the RMS display's. See app.services.table_sync_cache.
        app.state.table_sync = TableSyncRuntime(settings.table_sync)
        # Table Page Redesign S6: the process-local per-table export registry -- at most one file being generated, a bounded set of completed files and their
        # download tickets. Its files live in a directory of their own under the storage root's `temporary` category (purged at start-up and shut-down, since no
        # export survives a process); nothing about a recording is stored there except the exported rows. See app.services.table_export_service.
        app.state.table_export = TableExportRuntime(
            settings.table_export, Path(settings.storage_path).resolve() / "temporary" / "table-exports", application_version=settings.version)
        app.state.table_export.startup_cleanup()
        # Compliance Slice 3: a tenth/eleventh sibling in-memory registry
        # pair -- custom Reference Profiles and active Reference Layers.
        # Deliberately independent of every recording/Measurement
        # registry above (no source_id, no MeasurementGroup, no
        # EngineeringContext anywhere in either) -- see
        # app.services.reference_profile_service's own module docstring
        # for why: Reference Layers must work in a workspace that has
        # never had a source uploaded.
        app.state.reference_profile_registry = ReferenceProfileRegistry()
        app.state.reference_layer_registry = ReferenceLayerRegistry()
        # Compliance Event Alignment (DEC-170): one assessment-local offset per
        # workspace; shares no state with Waveform t0 / SynchronizationRegistry.
        app.state.compliance_alignment_registry = ComplianceAlignmentRegistry()
        # Event Reconstruction (DEC-123/DEC-124): one reconstruction
        # definition per workspace -- analysis state only, never source
        # data and never Synchronise Sources state. See
        # app.services.event_reconstruction_registry.
        app.state.event_reconstruction_registry = EventReconstructionRegistry()
        try:
            yield
        finally:
            app.state.table_export.shutdown()

    app = FastAPI(title="Powerwave API", lifespan=lifespan)
    install_access_log_redaction()      # Table Page Redesign S6: a download ticket (a bearer credential in the URL path) never reaches the access log
    app.state.settings = settings
    # DEC-198 Amendment 5: one signer per process, built before the app serves anything -- a deployed
    # build without RELAY_REVIEW_SIGNING_KEY fails here, at start-up, never on a later request.
    app.state.relay_review_signer = signer_from_settings(settings)

    app.add_middleware(
        CORSMiddleware,
        allow_origins=list(settings.cors_origins),
        allow_credentials=True,
        allow_methods=["*"],
        allow_headers=["*"],
        # CSV/Excel ingestion Slice 12 (DEC-072): `Content-Disposition`
        # is NOT one of the CORS-safelisted response headers browsers
        # expose to JavaScript by default -- without this, the frontend's
        # cross-origin `fetch()` to `.../export` can read the response
        # BODY but `response.headers.get("content-disposition")` silently
        # returns `null`, so every downloaded file falls back to the
        # generic "recording_cleaned.zip" name regardless of the real
        # source filename. Caught live by the Slice 12 browser UAT (the
        # backend's own synchronous TestClient check does not enforce
        # CORS at all, so this gap was invisible to every non-browser
        # test) -- see docs/project-memory/CSV_EXCEL_INGESTION_
        # ARCHITECTURE.md item 12 for the full defect/fix account.
        expose_headers=["Content-Disposition"],
    )

    @app.middleware("http")
    async def scope_page_session(request: Request, call_next):
        # A browser page generates a fresh nonce on every load; it is not an auth token.
        session = request.headers.get("x-powerwave-session", "")
        if len(session) > 128 or any(not (c.isascii() and (c.isalnum() or c in "-_")) for c in session):
            return JSONResponse(status_code=400, content={"detail": {"code": "invalid_session", "message": "Invalid page session identifier."}})
        token = page_session_id.set(session)
        try:
            response = await call_next(request)
            if request.url.path.startswith("/api/v1/workspaces/"):
                response.headers["Cache-Control"] = "no-store"
                response.headers.append("Vary", "X-Powerwave-Session")
            return response
        finally:
            page_session_id.reset(token)

    @app.middleware("http")
    async def reject_oversized_uploads(request: Request, call_next):
        """Fast-path rejection using Content-Length, before any multipart parsing.

        This is a pre-check, not the authoritative enforcement -- Content-Length
        can be absent or (in principle) inaccurate. The authoritative check is
        in app.services.import_service, based on bytes actually read. See
        docs/project-memory/MIGRATION_PLAN.md's Phase 1 update and this
        phase's final report for the full investigation of what Starlette
        itself does with multipart uploads before either check runs.
        """
        is_workspace_upload = request.url.path.startswith("/api/v1/workspaces/")
        is_relay_import_upload = request.url.path == RELAY_IMPORT_UPLOAD_PATH
        if (is_workspace_upload or is_relay_import_upload) and request.method == "POST":
            content_length = request.headers.get("content-length")
            if content_length is not None:
                try:
                    declared_size = int(content_length)
                except ValueError:
                    declared_size = None
                if declared_size is not None:
                    # Relay setting files have their own (much smaller)
                    # limit -- Relay Import Slice 3.
                    if is_relay_import_upload:
                        limit_mb = settings.max_relay_import_upload_size_mb
                        limit = settings.max_relay_import_upload_size_bytes + _MULTIPART_OVERHEAD_BYTES
                    else:
                        limit_mb = settings.max_event_upload_size_mb
                        limit = settings.max_event_upload_size_bytes + _MULTIPART_OVERHEAD_BYTES
                    if declared_size > limit:
                        # Same {"detail": {"code", "message"}} shape FastAPI's
                        # HTTPException produces (app/api/v1/sources.py), so
                        # the frontend has exactly one error shape to parse
                        # regardless of which layer rejected the request.
                        return JSONResponse(
                            status_code=413,
                            content={
                                "detail": {
                                    "code": "upload_too_large",
                                    "message": (
                                        "Declared upload size exceeds the "
                                        f"{limit_mb} MB limit."
                                    ),
                                }
                            },
                        )
        return await call_next(request)

    app.include_router(calculator_v1_router)
    app.include_router(sources_v1_router)
    app.include_router(workspaces_v1_router)
    app.include_router(calculated_channels_v1_router)
    app.include_router(per_unit_v1_router)
    app.include_router(measurement_groups_v1_router)
    app.include_router(measurement_side_v1_router)
    app.include_router(nominal_frequency_v1_router)
    app.include_router(rms_display_v1_router)
    app.include_router(table_groups_v1_router)
    app.include_router(table_exports_v1_router)
    app.include_router(synchronization_v1_router)
    app.include_router(event_reconstruction_v1_router)
    app.include_router(preparation_sources_v1_router)
    app.include_router(engineering_contexts_v1_router)
    app.include_router(protection_instrument_context_v1_router)
    app.include_router(compliance_v1_router)
    app.include_router(reference_profiles_v1_router)
    app.include_router(oscillation_v1_router)
    app.include_router(relay_import_v1_router)
    app.include_router(vi_pairs_v1_router)
    install_rms_display_openapi(app)    # RMS Waveform Toggle R5: documents the additive RMS response members (the native models are untouched)

    @app.get("/health")
    def health():
        # Phase 4A-UAT3: build provenance -- both fields come straight from
        # Settings (itself sourced only from the APP_VERSION environment
        # variable, see app.config.load_settings), never computed here by
        # inspecting the filesystem or running `git`.
        return {
            "status": "ok",
            "environment": settings.environment,
            "version": settings.version,
            "git_sha": settings.git_sha,
        }

    return app


def get_storage_backend(request: Request) -> StorageBackend:
    """FastAPI dependency exposing the storage backend to route handlers."""
    return request.app.state.storage


# Note: app.api.v1.sources and app.api.v1.workspaces each define their own
# get_workspace_registry(request) dependency (same request.app.state.
# workspace_registry pattern as above) rather than importing it from here,
# to avoid a circular import (this module imports both routers).

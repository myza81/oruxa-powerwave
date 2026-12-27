"""Structured service errors.

Originally "import errors" only (Phase 1); Phase 2A extends the same
taxonomy/base class to app.services.waveform_service's errors too, rather
than inventing a parallel hierarchy -- both are ImportServiceError
subclasses so app.api.v1.sources's single `_http_error()` mapping and
`_STATUS_BY_ERROR_CODE` table keep working unchanged for both.

Maps to the error taxonomy in docs/project-memory/MIGRATION_PLAN.md Sec 9,
extended with `upload_too_large` (not anticipated in the original Phase 0
taxonomy; added here to satisfy the size-limit requirement introduced for
this implementation task -- see docs/project-memory/MIGRATION_PLAN.md's
Phase 1 update).

Every error carries a `code` and a user-safe `message`. Internal exception
detail (the original traceback) is logged server-side by the API layer,
never included in the response body -- see
docs/project-memory/POWERWAVE_DISCOVERY.md's finding that powerwave's own
COMTRADE path leaks raw exception text, which this migration explicitly
does not preserve (docs/project-memory/MIGRATION_PLAN.md Sec 15).
"""

from __future__ import annotations


class ImportServiceError(Exception):
    """Base class for all structured import-service errors."""

    code = "internal_error"

    def __init__(self, message: str) -> None:
        super().__init__(message)
        self.message = message


class UnsupportedFileTypeError(ImportServiceError):
    code = "unsupported_file_type"


class InvalidFileError(ImportServiceError):
    code = "invalid_file"


class EmptyFileError(ImportServiceError):
    code = "empty_file"


class ParseError(ImportServiceError):
    code = "parse_error"


class MissingCompanionFileError(ImportServiceError):
    code = "missing_companion_file"


class UnsupportedComtradeVariantError(ImportServiceError):
    code = "unsupported_comtrade_variant"


class UnsupportedBenVariantError(ImportServiceError):
    """A recognized BEN file whose layout/record class has not been
    validated (DEC-119/DEC-120) -- e.g. the older BEN layout."""

    code = "unsupported_ben_variant"


class AmbiguousSourceUploadError(ImportServiceError):
    """A source upload mixed the COMTRADE pair with a BEN file -- exactly
    one recording format per request (DEC-120)."""

    code = "ambiguous_source_upload"


class UploadTooLargeError(ImportServiceError):
    code = "upload_too_large"


class InvalidWorkspaceError(ImportServiceError):
    code = "invalid_workspace"


class SourceNotFoundError(ImportServiceError):
    code = "source_not_found"


class ChannelNotFoundError(ImportServiceError):
    """Requested channel name does not exist on this source (Phase 2A)."""

    code = "channel_not_found"


class ChannelNotAnalogError(ImportServiceError):
    """Requested channel exists but is digital, not analog (Phase 2A).

    The waveform endpoint only serves analog channels in Phase 2A -- see
    docs/project-memory/MIGRATION_PLAN.md's Phase 2 design, "No digital
    waveform implementation" (deliberately deferred, not an oversight).
    """

    code = "channel_not_analog"


class InvalidTimeRangeError(ImportServiceError):
    """start_time/end_time are malformed (e.g. start_time > end_time)."""

    code = "invalid_time_range"


class ChannelNotDigitalError(ImportServiceError):
    """Requested channel exists but is analog, not digital (Phase 4A).

    Symmetric with ChannelNotAnalogError -- the digital-waveform endpoint
    only serves digital channels, exactly as the analog waveform endpoint
    only serves analog ones.
    """

    code = "channel_not_digital"


# ---- Phase 5A: Calculated Channels (DEC-047) ----


class CalculatedChannelNotFoundError(ImportServiceError):
    """Requested calculated_channel_id does not exist in this workspace."""

    code = "calculated_channel_not_found"


class InvalidOperationArityError(ImportServiceError):
    """Wrong number of inputs for the requested operation (section 7/8)."""

    code = "invalid_operation_arity"


class InvalidConstantError(ImportServiceError):
    """Multiply-by-constant's own `constant` parameter is missing/non-finite (section 28/83)."""

    code = "invalid_constant"


class IncompatibleUnitError(ImportServiceError):
    """Multi-input operation's operands do not share a compatible unit (section 32/33)."""

    code = "incompatible_unit"


class IncompatibleTimeBaseError(ImportServiceError):
    """Multi-input operation's operands are not proven to share one authoritative
    synchronized sample-time axis (section 19-21 of Phase 5A, tightened by the
    owner's explicit time-alignment guardrail) -- never resolved via
    interpolation/resampling/cropping, only accepted or rejected outright."""

    code = "incompatible_time_base"


class DuplicateCalculatedChannelNameError(ImportServiceError):
    """A calculated channel with this display name already exists in the workspace (section 35)."""

    code = "duplicate_calculated_channel_name"


class InvalidCalculatedChannelNameError(ImportServiceError):
    """Calculated-channel name is empty/whitespace-only/too long (section 35)."""

    code = "invalid_calculated_channel_name"


class CalculatedChannelHasDependentsError(ImportServiceError):
    """Attempted to delete a calculated channel that another calculated
    channel still depends on (section 25/63) -- deletion is blocked, never
    a silent cascade, in Phase 5A."""

    code = "calculated_channel_has_dependents"


class CyclicDependencyError(ImportServiceError):
    """A calculated channel's own dependency graph would contain a cycle
    (section 24/85) -- structurally unreachable via the one-shot creation
    API today (calculated channels are immutable and every referenced
    dependency must already exist), but validated defensively anyway."""

    code = "cyclic_dependency"


class InvalidCalculatedOperationError(ImportServiceError):
    """Requested operation is not one of this project's supported
    calculated-channel operations."""

    code = "invalid_calculated_operation"


class InvalidCalibrationAuthorityError(ImportServiceError):
    """A calculated channel cannot be created or evaluated because one or more
    source-channel leaves in its dependency tree carry an explicitly Invalid
    physical calibration authority (DEC-213 Stage 3B-2B-2, OD-7).

    ``reason`` is the machine-readable reason from
    ``evaluate_calibration_eligibility()`` or the traversal blocked_reason
    string from ``_collect_leaf_authorities()``.

    ``input_ref`` (optional) names the specific input reference — a channel
    name or calculated-channel id — that triggered the rejection, for
    user-facing error messages."""

    code = "invalid_calibration_authority"

    def __init__(
        self, message: str, *, reason: str, input_ref: str | None = None
    ) -> None:
        super().__init__(message)
        self.reason = reason
        self.input_ref = input_ref


# ---- Phase 5B: RMS Calculated Channel (DEC-048) ----


class InvalidNominalFrequencyError(ImportServiceError):
    """RMS's own `nominal_frequency_hz` parameter is missing/non-finite/
    outside the sensible plausibility bound (owner section 30/41)."""

    code = "invalid_nominal_frequency"


class MixedNominalFrequencyError(ImportServiceError):
    """NF-3F (O-2): a calculation that combines inputs from several recordings (power: voltage and current) was asked to use
    recordings whose effective nominal frequencies do not agree. No frequency is chosen from them; nothing was written. The message
    names each input and its frequency and what to do."""

    code = "nominal_frequency_mixed"


class StaleCalculatedInputError(ImportServiceError):
    """NF-3E (Option B): a NEW calculation was asked to use a calculated channel that is stale -- computed with a nominal frequency its
    recording no longer has, directly or through an input it depends on. Nothing was written; the message names the stale channel, why
    it is stale and what to do. The stored channel itself is untouched and stays viewable."""

    code = "stale_calculated_input"


class ManualNominalFrequencyDisabledError(ImportServiceError):
    """NF-3B (O-1): a Manual nominal-frequency value was offered while the server-side release gate is closed. Nothing was
    stored. Returning to Auto is never refused."""

    code = "manual_nominal_frequency_disabled"


class RmsRecordingTooShortError(ImportServiceError):
    """The input recording does not span even one full RMS window, so no
    output sample could ever be non-NaN (owner section 40) -- rejected
    outright rather than silently creating an all-NaN channel."""

    code = "rms_recording_too_short"


class RmsSamplingTooSparseError(ImportServiceError):
    """The input's sample spacing is too coarse relative to one RMS window
    to produce a meaningful one-cycle RMS (owner section 41)."""

    code = "rms_sampling_too_sparse"


class RmsOverrideRequiredError(ImportServiceError):
    """RMS eligibility came back non-`suitable` (trusted metadata already
    says RMS/magnitude, or the algorithmic detector is uncertain/negative)
    and the request did not set `override=True` (owner section 14/23/24/
    43): the backend never silently proceeds, and never trusts a client-
    supplied eligibility result -- it re-derives eligibility itself here,
    identically to the dedicated eligibility-check endpoint."""

    code = "rms_override_required"


# ---- ROCOF (DEC-190) ----


class RocofOverrideRequiredError(ImportServiceError):
    """The ROCOF input is not metadata-proven to be a frequency channel
    (engineering type Undefined, or a known non-frequency type) and the
    request did not set `override=True`. The backend re-derives this
    itself -- it never trusts a client-supplied eligibility verdict (same
    anti-bypass rule as RmsOverrideRequiredError)."""

    code = "rocof_override_required"


class RocofInsufficientDataError(ImportServiceError):
    """The input has too few usable samples (or no usable consecutive
    sample pair -- every interval is a gap / duplicate / non-finite) for
    a ROCOF to be calculated at all. Rejected outright rather than
    silently creating an all-NaN channel."""

    code = "rocof_insufficient_data"


class InvalidRocofParametersError(ImportServiceError):
    """The ROCOF `method` / `window_ms` / `alignment` parameters are
    unsupported, or the measurement window is too short for this
    recording's sample spacing."""

    code = "invalid_rocof_parameters"


# ---- DEC-202 (Slice 3): Single-Phase Power Calculated Channels ----


class InvalidPowerInputTypeError(ImportServiceError):
    """A power operation's voltage or current slot received a channel with
    an incompatible engineering type (e.g. a Current channel in the voltage
    slot, or a Frequency channel in either slot)."""

    code = "invalid_power_input_type"


class InvalidPowerInputUnitError(ImportServiceError):
    """A power operation's voltage or current input carries a unit that
    cannot be resolved to SI base units (V or A) via the engineering-unit
    alias table -- blank units, unrecognised prefixes, or the wrong
    quantity family are all rejected here."""

    code = "invalid_power_input_unit"


class InvalidPowerInputWaveformFormError(ImportServiceError):
    """DEC-227 (D-3): a power operation's voltage or current input is authoritatively known to be an RMS or magnitude series
    (a declared waveform form), not the instantaneous waveform the sliding-phasor power kernel needs. Not overridable."""

    code = "invalid_power_input_waveform_form"


# ---- DEC-208 (Phase E): Three-Phase Power Calculated Channels ----


class InvalidThreePhasePhaseMismatchError(ImportServiceError):
    """Two channels in the same V/I pair carry recognizable phase tokens from
    the same convention but the tokens differ (e.g. V_R paired with I_B).
    Confirmed mismatch — creation is rejected."""

    code = "invalid_three_phase_phase_mismatch"


class LineToLineVoltageRejectedError(ImportServiceError):
    """One or more voltage inputs carry line-to-line (phase-to-phase) naming
    evidence. Line-to-line voltage inputs are not supported for three-phase
    power calculations (DEC-208-D)."""

    code = "line_to_line_voltage_rejected"


class UnconfirmedVoltageReferenceError(ImportServiceError):
    """Voltage reference is unknown or conflicting. Three-phase power
    requires an explicit ``voltage_reference_confirmed=True`` to proceed
    when reference detection is inconclusive (DEC-208-D)."""

    code = "unconfirmed_voltage_reference"


class UnconfirmedPhasePairingError(ImportServiceError):
    """A (V, I) pair could not be confirmed as representing the same physical
    phase from channel names alone (one or both phase tokens absent, tokens
    from different naming conventions, or same token from different equipment
    contexts). Three-phase power requires an explicit
    ``phase_pairing_confirmed=True`` to proceed with manually assigned phase
    channels (DEC-208)."""

    code = "unconfirmed_phase_pairing"


class DuplicatePhaseAssignmentError(ImportServiceError):
    """The same channel reference or deterministically identified phase
    identity appears in more than one phase slot of a three-phase power
    operation. Each slot must represent a physically distinct channel.
    This is unconditionally rejected and cannot be overridden by
    ``phase_pairing_confirmed=True`` (DEC-208)."""

    code = "duplicate_phase_assignment"


# ---- DEC-084 Calc Slice 1: Calculated-Channel Null-Handling Policy ----


class InvalidNullPolicyError(ImportServiceError):
    """`null_policy` is not one of the recognized calculated-channel
    null-handling policy values (DEC-084 point 7) -- the engine must
    never silently choose a policy on the caller's behalf."""

    code = "invalid_null_policy"


class NullPolicyNotImplementedError(ImportServiceError):
    """`null_policy = Estimate Missing Data` is a recognized policy VALUE,
    kept for forward compatibility (DEC-084 point 8), but this slice ships
    no interpolation/estimation engine yet -- creation is rejected
    outright, never silently downgraded to another policy."""

    code = "null_policy_not_implemented"


class DedicatedReadinessRequiredError(ImportServiceError):
    """C3 preflight: the operation has its own context/readiness contract (Line-to-Line Voltage), so the generic preflight does
    not validate it and never competes with that authority."""

    code = "dedicated_readiness_required"


class RequireManualValueNullError(ImportServiceError):
    """`null_policy = Require Manual Value` and at least one required
    input's own resolved array (a source channel or another calculated
    channel -- DEC-084 point 9/10 apply identically to both) still
    contains a null/NaN value. Creation is rejected outright rather than
    creating an unresolved/half-created calculated channel; the source/
    parent array is never mutated or auto-filled."""

    code = "require_manual_value_null"


# ---- DEC-084 Calc Slice 2: Missing-Data Estimation Configuration ----


class InvalidEstimationMethodError(ImportServiceError):
    """`estimation_method` is missing or is not one of the recognized
    method names (`app.domain.calculated_channel.ALL_ESTIMATION_METHODS`)
    while `null_policy = Estimate Missing Data` -- this task's section 2/20."""

    code = "invalid_estimation_method"


class EstimationMethodNotImplementedError(ImportServiceError):
    """`estimation_method` is recognized (e.g. `"pchip"`) but this slice
    ships no engine for it yet (`app.domain.calculated_channel.
    UNIMPLEMENTED_ESTIMATION_METHODS`) -- rejected outright, never
    silently downgraded to another method (this task's section 19)."""

    code = "estimation_method_not_implemented"


class InvalidMaxGapValueError(ImportServiceError):
    """`max_gap_value` is missing, non-integer, or not strictly positive
    while `null_policy = Estimate Missing Data` -- this task's section 2/20."""

    code = "invalid_max_gap_value"


class InvalidMaxGapUnitError(ImportServiceError):
    """`max_gap_unit` is missing or is not `"samples"` (this slice's only
    supported unit -- this task's section 1/2/20)."""

    code = "invalid_max_gap_unit"


class InvalidLocalMeanRadiusError(ImportServiceError):
    """`estimation_method = "local_mean"` but `local_mean_radius` is
    missing, non-integer, or not strictly positive -- this task's section
    2/20."""

    code = "invalid_local_mean_radius"


class EstimationFieldsNotApplicableError(ImportServiceError):
    """One or more estimation-configuration fields (`estimation_method`/
    `max_gap_value`/`max_gap_unit`/`local_mean_radius`) were supplied
    while `null_policy` is something other than Estimate Missing Data --
    rejected outright rather than silently ignored (this task's section
    2: "Prefer strict validation rather than silently accepting
    meaningless configuration")."""

    code = "estimation_fields_not_applicable"


# ---- Phase 5C: Global Per-Unit Measurement Mode (DEC-049; source-bound
# redesign following owner UAT -- PerUnitProfileNotFoundError/
# ChannelAlreadyAssignedError/InvalidChannelAssignmentError were retired
# with the old profile/channel-assignment workflow: a source-bound
# configuration has no separate identity to "not find" (PUT upserts by
# source_id, DELETE is idempotent) and no assignment conflict is
# possible any more (every eligible channel of a source uses that
# source's own configuration automatically, never explicitly assigned).
# ----


class InvalidPerUnitBaseError(ImportServiceError):
    """A submitted voltage/apparent-power/direct-current base value, or
    voltage-reference mode/override, is missing, non-finite, non-
    positive, or not a recognized value (app.domain.per_unit's own
    validators)."""

    code = "invalid_per_unit_base"


# ---- Slice 1 (DEC-050): Measurement Group domain foundation --
# internal scaffolding for the future measurement-group-aware Per-Unit
# redesign (docs/project-memory/PER_UNIT_MEASUREMENT_MODEL.md). Not
# exposed through any public API endpoint yet -- these are raised only
# by app.services.measurement_group_service, consumed directly by
# domain/service tests.
# ----


class MeasurementGroupNotFoundError(ImportServiceError):
    """Requested measurement_group_id does not exist in this workspace."""

    code = "measurement_group_not_found"


class MeasurementGroupAlreadyExistsError(ImportServiceError):
    """`MeasurementGroupRegistry.add()` was called with a
    (workspace_id, measurement_group_id) pair that already exists.
    `add()` is create-only -- an existing group's fields/membership can
    only be changed through `update()`, which already performs
    validation and de-index/re-index correctly. Raised before any
    mutation; the existing stored group and its reverse-index entries
    are left completely untouched (Slice 1 follow-up: the previous
    behaviour silently overwrote the stored group without releasing its
    old channel-index entries first, which would have left stale
    reverse-index entries for any channel present in the old membership
    but not the new one -- normal service-layer creation always
    generates a fresh UUID so this was unreachable through ordinary use,
    but Slice 2's deterministic/suggested grouping must not be allowed
    to rely on that accident)."""

    code = "measurement_group_already_exists"


class InvalidMeasurementGroupKindError(ImportServiceError):
    """A submitted group `kind` is not one of the known Slice 1 kinds
    (`voltage`/`current`)."""

    code = "invalid_measurement_group_kind"


class InvalidMeasurementGroupStatusError(ImportServiceError):
    """A submitted group `status` is not one of the known lifecycle
    states (`suggested`/`confirmed`/`needs_review`/`manual`)."""

    code = "invalid_measurement_group_status"


class UnsupportedChannelReferenceKindError(ImportServiceError):
    """A `ChannelRef` of kind `"calculated"` was submitted as group
    membership -- Slice 1 scope restricts measurement-group membership
    to real source channels only (calculated-channel membership is
    Slice 7 scope, canonical document section 19)."""

    code = "unsupported_channel_reference_kind"


class ChannelWrongSourceError(ImportServiceError):
    """A submitted channel does not belong to the same source as the
    measurement group it is being added to (canonical document's
    same-source invariant)."""

    code = "channel_wrong_source"


class ChannelWrongEngineeringTypeError(ImportServiceError):
    """A submitted channel's engineering type does not match the
    measurement group's own kind (e.g. a Current channel submitted to a
    Voltage group)."""

    code = "channel_wrong_engineering_type"


class ChannelAlreadyGroupedError(ImportServiceError):
    """A submitted channel already belongs to a different measurement
    group in this workspace. Initial Slice 1 policy is to reject this
    outright -- no explicit reassignment mechanism exists yet (unlike
    DEC-049's own now-retired channel-assignment-conflict workflow, this
    is not expected to need one, since group membership is expected to
    be edited through `update_group_membership`, not by fighting over
    ownership from a second group)."""

    code = "channel_already_grouped"


class DuplicateChannelReferenceError(ImportServiceError):
    """The same channel reference was submitted more than once within a
    single measurement group's own membership list."""

    code = "duplicate_channel_reference"


# ---- Slice 3 (DEC-050): Voltage measurement-group base configuration --
# internal scaffolding for the group-aware voltage PU resolver
# (app.domain.voltage_group_config). Not exposed through any public API
# endpoint yet -- raised only by
# app.services.voltage_group_config_service, consumed directly by
# domain/service tests.
# ----


class VoltageConfigurationNotApplicableError(ImportServiceError):
    """A voltage-base configuration operation was attempted against a
    measurement group whose `kind` is not `voltage` (e.g. a Current
    group). Voltage base configuration is only ever meaningful for a
    Voltage group -- rejected explicitly, never silently accepted or
    silently ignored (canonical document section 23's own
    "reject incorrect configuration explicitly" requirement)."""

    code = "voltage_configuration_not_applicable"


class InvalidVoltageBaseValueError(ImportServiceError):
    """A submitted nominal line-to-line voltage base value is missing,
    non-finite, or non-positive (app.domain.voltage_group_config's own
    `voltage_base_valid()`)."""

    code = "invalid_voltage_base_value"


class InvalidVoltageReferenceOverrideError(ImportServiceError):
    """A submitted manual voltage-reference override is not one of the
    known values (`line_to_ground`/`line_to_line`)."""

    code = "invalid_voltage_reference_override"


# ---- Slice 4 (DEC-050): Current measurement-group base configuration --
# internal scaffolding for the group-aware current PU resolver
# (app.domain.current_group_config). Not exposed through any public API
# endpoint yet -- raised only by
# app.services.current_group_config_service, consumed directly by
# domain/service tests.
# ----


class CurrentConfigurationNotApplicableError(ImportServiceError):
    """A current-base configuration operation was attempted against a
    measurement group whose `kind` is not `current` (e.g. a Voltage
    group). Current base configuration is only ever meaningful for a
    Current group -- rejected explicitly, never silently accepted or
    silently ignored (same "reject incorrect configuration explicitly"
    principle as `VoltageConfigurationNotApplicableError`)."""

    code = "current_configuration_not_applicable"


class InvalidEquipmentRatingValueError(ImportServiceError):
    """A submitted equipment rated apparent power (`equipment_rating_mva`)
    is missing, non-finite, or non-positive."""

    code = "invalid_equipment_rating_value"


class InvalidManualCurrentBaseValueError(ImportServiceError):
    """A submitted manual current base (`manual_ibase_ka`) is missing,
    non-finite, or non-positive."""

    code = "invalid_manual_current_base_value"


class InvalidManualVoltageBaseValueError(ImportServiceError):
    """A submitted manual applicable voltage base
    (`manual_voltage_base_kv`) for an equipment-rated Current group is
    missing, non-finite, or non-positive."""

    code = "invalid_manual_voltage_base_value"


class AmbiguousCurrentVoltageSourceError(ImportServiceError):
    """Both `linked_voltage_group_id` and `manual_voltage_base_kv` were
    submitted together for an equipment-rated Current group. The
    applicable voltage base must come from exactly one source -- this
    codebase prefers rejecting ambiguous input over defining a silent
    precedence between the two (task section 8)."""

    code = "ambiguous_current_voltage_source"


class MissingCurrentVoltageSourceError(ImportServiceError):
    """Neither `linked_voltage_group_id` nor `manual_voltage_base_kv` was
    submitted for an equipment-rated Current group -- exactly one
    applicable-voltage-base source is required for this method."""

    code = "missing_current_voltage_source"


class InvalidLinkedVoltageGroupError(ImportServiceError):
    """A submitted `linked_voltage_group_id` exists but fails one of the
    link-validity requirements (task section 4): different source,
    wrong kind (not `voltage`), or no usable nominal LL voltage base
    configured. A `linked_voltage_group_id` that does not exist at all
    raises `MeasurementGroupNotFoundError` instead (same distinction
    `voltage_group_config_service._get_voltage_group()` already makes
    between "not found" and "wrong kind"). Never silently falls back to
    a manual value when raised (task section 4's own explicit
    instruction)."""

    code = "invalid_linked_voltage_group"


class InvalidInstrumentTransformerValueError(ImportServiceError):
    """A submitted VT or CT instrument-transformer value is invalid.

    Raised for: a partial pair (primary supplied without secondary or
    vice versa, which is never persisted); a non-finite or non-positive
    primary/secondary value; or combining `clear_vt`/`clear_ct` with an
    explicit value pair.  422 Unprocessable Entity at the API layer,
    matching the owner's D1 partial-pair contract (OQ-1)."""

    code = "invalid_instrument_transformer_value"


# ---- Slice 1 of waveform time synchronization: manual per-source
# alignment offsets (app.domain.synchronization,
# app.services.synchronization_registry/_service). ----


class InvalidAlignmentOffsetError(ImportServiceError):
    """A submitted `alignment_offset_s` is missing/non-finite/non-numeric
    (app.domain.synchronization.alignment_offset_valid)."""

    code = "invalid_alignment_offset"


class ReferenceSourceAlignmentError(ImportServiceError):
    """An attempt was made to set a non-zero alignment offset on the
    workspace's own reference source. The reference source's offset is
    always `0` by construction (task section 9: "the reference offset is
    always 0; other sources are shifted relative to it") -- rejected
    outright rather than silently ignored or silently re-normalizing
    every other source's offset around a new reference."""

    code = "reference_source_alignment_not_allowed"


# ---- Slice 2 of waveform time synchronization: one workspace-wide
# event origin, t0 (app.domain.synchronization, app.services.
# synchronization_registry/_service). ----


class InvalidT0Error(ImportServiceError):
    """A submitted `t0_workspace_time` is missing/non-finite/non-numeric
    (app.domain.synchronization.alignment_offset_valid, reused for t0 --
    see that function's own docstring for why)."""

    code = "invalid_t0"


# ---- Slice 3 of waveform time synchronization: assisted event-origin
# detection (app.domain.event_detection, app.services.
# synchronization_service.detect_event_candidate). ----


class InvalidDetectionSensitivityError(ImportServiceError):
    """A submitted `sensitivity` is not one of the three supported tiers
    (app.domain.event_detection.VALID_SENSITIVITIES) -- task section 8:
    a deliberately small, closed set, never a free-text/raw-parameter
    field."""

    code = "invalid_sensitivity"


# ---- CSV/Excel ingestion Slice 2 (DEC-072): Excel upload/worksheet
# discovery (app.services.preparation_import_service). No new severity
# model here -- these reuse the exact same binary
# ImportServiceError/HTTP-status taxonomy Slice 1's CSV path already
# uses (see app.api.v1.preparation_sources's own module docstring). ----


class AmbiguousPreparationUploadError(ImportServiceError):
    """Neither `csv_file` nor `excel_file` was submitted, or both were --
    exactly one file field is required per request (section: "format-
    aware upload handling" evolved from Slice 1's single `csv_file`
    field without breaking it -- see the API's own docstring)."""

    code = "ambiguous_preparation_upload"


class WorkbookParseError(ImportServiceError):
    """The uploaded bytes could not be opened as a valid Excel workbook
    (corrupt, malformed, or not actually an .xlsx container at all --
    e.g. a renamed non-Excel file). Mirrors
    app.services.errors.ParseError's role for COMTRADE -- reuses the
    existing runtime/import-error model verbatim, never a new severity
    tier (that is Slice 6 scope, not this one)."""

    code = "workbook_parse_error"


class EmptyWorkbookError(ImportServiceError):
    """A workbook opened successfully but contains zero worksheets --
    structurally invalid as a preparation source (mirrors
    app.services.errors.InvalidFileError's "empty file" role for
    CSV/COMTRADE)."""

    code = "empty_workbook"


class WorksheetSelectionNotApplicableError(ImportServiceError):
    """A worksheet-selection request (PATCH) was made against a
    preparation source that has no worksheet concept at all (a CSV
    source) -- rejected explicitly, never silently ignored, matching
    this codebase's established "reject incorrect configuration
    explicitly" convention (see e.g.
    VoltageConfigurationNotApplicableError)."""

    code = "worksheet_selection_not_applicable"


class InvalidWorksheetIndexError(ImportServiceError):
    """A submitted `selected_worksheet_index` is missing, non-integer, or
    outside this workbook's own discovered worksheet range -- never
    silently clamped to a valid index."""

    code = "invalid_worksheet_index"


# ---- CSV/Excel ingestion Slice 3 (DEC-072): paged raw-data preview
# (app.services.preparation_preview_service). `offset`/`limit`
# themselves are validated by FastAPI's own Query(ge=..., le=...)
# constraints at the API layer (matching
# app.api.v1.sources.get_source_waveform's own `point_budget: int =
# Query(..., gt=0)` precedent) -- no separate service-level "invalid
# range" error class was needed, since that precedent already fully
# covers "reject negative offsets / non-positive or excessive limits"
# with a single, simple bound per field. ----


class WorksheetNotSelectedError(ImportServiceError):
    """A row-preview request was made against an Excel preparation
    source that has worksheets but no `selected_worksheet_index` yet
    (a multi-worksheet workbook the user has not chosen a sheet for) --
    the preview endpoint never guesses which sheet to show."""

    code = "worksheet_not_selected"


# ---- CSV/Excel ingestion Slice 4 (DEC-072): Working Dataset / non-
# destructive overlay (app.domain.working_overlay,
# app.services.working_overlay_service). Still no severity model here
# -- ordinary request/runtime errors, exactly like every prior slice
# (task's own explicit "do NOT introduce Slice 6 severity findings
# yet"). ----


class InvalidWorkingCoordinateError(ImportServiceError):
    """A submitted `row_number`/`column_index` is out of range -- either
    structurally invalid (`row_number < 1`, `column_index < 0`) or
    outside this source's own known raw dimensions (checked against
    `PreparationSession.cached_row_count`/`cached_column_count` for CSV,
    or the selected worksheet's own `WorksheetInfo.row_count`/
    `column_count` for Excel -- only enforced when that total is
    actually known; a `None`/unknown total is never treated as "no
    limit," but a *missing best-effort* total for Excel is not
    fabricated into a false bound either). Never silently clamped."""

    code = "invalid_working_coordinate"


class InvalidWorkingCellValueError(ImportServiceError):
    """A submitted cell working value exceeds
    `app.domain.working_overlay`'s own maximum length -- a sanity bound
    against a pathological/accidental paste, not an engineering-content
    validation (task's own "do not infer engineering types" guardrail
    stays fully intact; any string within the length bound is accepted
    verbatim)."""

    code = "invalid_working_cell_value"


# ---- CSV/Excel ingestion Slice 5 (DEC-072): Header/Data Region + Column
# Role Mapping (app.domain.working_overlay, app.services.
# working_overlay_service). A submitted header/data-region row_number
# outside this source's own known dimensions reuses
# InvalidWorkingCoordinateError above (it is the same "row_number out of
# range" check, not a distinct failure mode) -- only the two genuinely
# new failure modes below get their own error class. Still no severity
# model -- ordinary request/runtime errors, per this slice's own
# explicit "do NOT introduce readiness severity yet" guardrail. ----


class InvalidDataRegionError(ImportServiceError):
    """A submitted data-region `start_row`/`end_row` pair is internally
    inconsistent (`start_row > end_row`) -- a semantic error distinct
    from either bound being out of this source's own known dimensions
    (that case raises `InvalidWorkingCoordinateError` instead)."""

    code = "invalid_data_region"


class InvalidColumnRoleError(ImportServiceError):
    """A submitted column `role` is not one of
    `app.domain.working_overlay.KNOWN_COLUMN_ROLES` -- a deliberately
    small, closed set (task section: "use stable internal enum-like
    values"), never a free-text field."""

    code = "invalid_column_role"


class InvalidEngineeringQuantityError(ImportServiceError):
    """A submitted `engineering_quantity` is not one of
    `app.domain.channel_classification.KNOWN_ENGINEERING_QUANTITIES` --
    a deliberately closed set (DEC-077), never a free-text field."""

    code = "invalid_engineering_quantity"


class InvalidMeasuredUnitError(ImportServiceError):
    """A submitted `measured_unit` is not a valid member of
    `app.domain.channel_classification.MEASURED_UNIT_OPTIONS` for the
    column's CURRENT Engineering Quantity (DEC-080) -- a deliberately
    closed, quantity-dependent set (task section AE/AF: the backend
    validates the pair itself, never trusting a frontend dropdown
    alone), never a free-text field. Blank (`""`) is always valid for
    every quantity and never raises this error."""

    code = "invalid_measured_unit"


# ---- CSV/Excel ingestion Slice 7 (DEC-072): Time-Axis interpretation
# FRAMEWORK (app.domain.time_axis, app.services.time_axis_service). Still
# no promotion into the Slice 6 severity/PreparationIssue model -- these
# are ordinary request/runtime validation errors, exactly like every
# prior slice's own configuration-input errors above. ----


class InvalidTimeAxisConfigurationError(ImportServiceError):
    """A submitted Time-Axis configuration is structurally or
    referentially invalid: `column_indices` is empty, contains a
    duplicate, or references a column index outside this source's own
    known dimensions; one or more referenced columns does not currently
    carry the Time Axis column role (task section N -- a
    `TimeAxisConfiguration` may only reference columns presently marked
    Time Axis); `family`/`provenance` is not one of the known closed
    sets (`app.domain.time_axis.KNOWN_TIME_FAMILIES`/
    `KNOWN_PROVENANCES`); or a submitted `interval_seconds` is present
    but not finite/positive. One consolidated error class for every one
    of these input-shape failures, matching this file's own established
    "minimal evolution" precedent for a single configuration object
    (`InvalidDataRegionError`) rather than one class per field."""

    code = "invalid_time_axis_configuration"


class UnknownTimeAxisInterpreterError(ImportServiceError):
    """A submitted `interpreter_id` is not registered in
    `app.services.time_axis_service`'s own explicit interpreter
    registry. Kept distinct from `InvalidTimeAxisConfigurationError`
    because it names a specific, separately-documented registry lookup
    failure (task sections F/G: "interpreter id exists" is its own
    schema-validation requirement), not a malformed configuration
    shape."""

    code = "unknown_time_axis_interpreter"


# ---- CSV/Excel ingestion Slice 10 (DEC-072): canonical conversion ----
# Every one of these is a RUNTIME/capability failure, never a
# `PreparationIssue` (task section U's own explicit "do not blur
# readiness issues with runtime exceptions" rule) -- readiness policy
# (blocking/warning/info) stays entirely `app.services.readiness_
# service`'s job; these classes only ever fire from
# `app.services.preparation_conversion_service`, at the moment an
# actual `POST .../convert` request cannot be honored.


class ConversionNotReadyError(ImportServiceError):
    """Readiness was re-checked at conversion time (task's own explicit
    "never trust stale frontend state" rule) and at least one BLOCKING
    issue is present. Distinct from a stale readiness read on the
    frontend -- this is the backend's own authoritative, freshly
    recomputed verdict, always evaluated again immediately before
    conversion, never assumed from an earlier request."""

    code = "conversion_not_ready"


class ConversionRequiresIntervalError(ImportServiceError):
    """The active Time Axis is `sample_index` with no real interval/rate
    (`provenance=index_only`) -- an explicit, owner-approved CONVERSION
    capability constraint (task section 2), distinct from Slice 9's own
    readiness policy: `index_only` is legitimately Preparation-Ready
    (a WARNING, not blocking), but it is NOT canonical-seconds-ready --
    converting it would mean pretending `sample 5 = 5 seconds`, which
    this codebase never does. The user can return to Time Axis
    configuration and supply a real interval/rate, or accept a
    different interpreter, then retry conversion."""

    code = "conversion_requires_interval"


class ConversionUnsupportedInterpreterError(ImportServiceError):
    """The active Time Axis resolved to `manual` (or `unsupported`) --
    an interpreter that never parses real per-row values from the
    source columns at all (see `app.services.time_axis_service`'s own
    `_ManualInterpreter`). Slice 10 must not infer anything new (task's
    own explicit rule) -- there is nothing for conversion to honestly
    consume from a manual family/provenance declaration alone. The user
    must assign a real, sample-based interpreter (Absolute Datetime,
    Elapsed Time, Sample Index, Date + Time, or Repeated Timestamp)
    before conversion can proceed."""

    code = "conversion_unsupported_interpreter"


class ConversionRevisionChangedError(ImportServiceError):
    """The preparation source's own `WorkingOverlay.revision` changed
    between when conversion began (readiness re-check, canonical
    construction) and the moment it was about to register the result
    (task section V's own explicit revision-race protection). Never
    converts "half from one revision and half from another" -- the
    entire attempt is discarded and the preparation state is left
    completely untouched; the user simply retries."""

    code = "conversion_revision_changed"


class ConversionValidationError(ImportServiceError):
    """Canonical `DisturbanceRecord` construction produced a record that
    fails `DisturbanceRecord.validate()`'s own consistency checks --
    an UNEXPECTED contradiction Slice 9's readiness policy should
    already have prevented (task section E's own "readiness should
    already guarantee this, but conversion must still fail defensively"
    instruction). Never silently repaired (no sorting, no coercion) --
    the attempt is discarded and preparation state is left untouched."""

    code = "conversion_validation_failed"


# ---- CSV/Excel ingestion Slice 12 (DEC-072): cleaned data export ----


class ExportRevisionChangedError(ImportServiceError):
    """The preparation source's own `WorkingOverlay.revision` changed
    while a cleaned export was being built (task section W's own
    explicit revision-race protection, mirroring Slice 10's
    `ConversionRevisionChangedError` exactly). Export never persists or
    registers anything, so there is no partial state to leave behind
    either way -- this simply refuses to hand back a ZIP that may mix
    rows/manifest fields from two different working-overlay states. The
    user simply retries."""

    code = "export_revision_changed"


# ---- UAT enhancement (2026-09-04, DEC-074): export the resolved/
# configured Time Axis -- cleaned export now serializes a normalized
# Time column instead of the original source Time Axis cell text, so a
# usable, resolved Time Axis is now a REQUIRED precondition (previously
# export was available regardless of readiness at all). These three
# mirror Slice 10's own `ConversionNotReadyError`/
# `ConversionRequiresIntervalError`/`ConversionUnsupportedInterpreterError`
# almost exactly, for the identical underlying reason: a reusable,
# standardized Time column can only be built from an already-resolved,
# sample-based interpretation, never from an unconfigured/unresolved/
# manual/index-only-without-a-real-interval one.


class ExportNotReadyError(ImportServiceError):
    """Readiness was checked at export time and at least one BLOCKING
    issue is present -- unlike the earlier Slice 12 policy (export
    always available regardless of readiness), a reusable cleaned
    export now REQUIRES a usable Time Axis and at least one Waveform
    Channel, since every current readiness `blocking` issue is already
    exactly a Time-Axis or Waveform-Channel finding (see
    `app.services.readiness_service`'s own module docstring) -- this
    reuses that verdict directly rather than re-deriving a second,
    narrower "export readiness" policy."""

    code = "export_not_ready"


class ExportRequiresIntervalError(ImportServiceError):
    """The active Time Axis is `sample_index` with no real interval/rate
    (`provenance=index_only`) -- legitimately Preparation-Ready (a
    WARNING, not blocking), but not reusable-export-ready: a
    standardized `Time (s)` column can only honestly be built from a
    real interval/rate, never by pretending `sample 5 = 5 seconds`.
    Mirrors `ConversionRequiresIntervalError` exactly, for the same
    reason."""

    code = "export_requires_interval"


class ExportUnsupportedInterpreterError(ImportServiceError):
    """The active Time Axis resolved to `manual` (or `unsupported`) --
    an interpreter that never parses a real per-row value from the
    source's own columns at all, so there is nothing to standardize
    into a resolved Time column. Mirrors
    `ConversionUnsupportedInterpreterError` exactly, for the same
    reason."""

    code = "export_unsupported_interpreter"


class ExportTimeAxisValueError(ImportServiceError):
    """Resolved Time Axis construction produced a row Slice 9's own
    readiness pass should already have prevented from reaching here
    (an unparseable/missing interpreted value, or a mix of timezone-
    aware and naive absolute timestamps) -- an UNEXPECTED defensive
    failure, mirroring `ConversionValidationError` exactly. Never
    silently repaired; the export attempt is discarded."""

    code = "export_time_axis_invalid"


class InvalidBulkNullIssueCodeError(ImportServiceError):
    """DEC-084 (Slice 5): a bulk explicit-null request's own `issue_code`
    is not one of the two Waveform-scoped codes
    (`waveform_value_missing`/`waveform_value_invalid`) bulk resolution
    is eligible for -- covers both a genuinely unsupported/unknown
    string AND a real-but-out-of-scope Time Axis code
    (`time_value_missing`/`time_value_invalid`). This is a real request
    error (400), never a silent zero-eligible-count outcome, because
    Time Axis explicit null is DEC-084's own permanent, never-relaxed
    guardrail (Slice 1) -- requesting it here is a genuine client
    mistake to surface loudly, unlike a column that simply happens to
    have zero eligible cells right now (which returns a normal
    `eligible_count=0`/`applied_count=0` response instead, see
    `app.services.readiness_service.eligible_bulk_null_rows()`)."""

    code = "invalid_bulk_null_issue_code"


class InvalidEstimationConfigurationError(ImportServiceError):
    """Missing-value fill/estimation enhancement: the requested
    `method`/`max_gap_value`/`max_gap_unit`/`local_mean_radius`/
    `constant_value` combination is not a valid estimation/fill request
    -- an unrecognized or unimplemented method (PCHIP), a non-positive
    `max_gap_value`/`local_mean_radius`, a `max_gap_unit` other than
    `"samples"`, a missing `local_mean_radius` when `method="local_mean"`,
    a missing/non-finite `constant_value` when `method="constant"`, or
    Linear Interpolation requested while the current Time Axis is not
    yet resolved enough to supply real time coordinates. A genuine
    request error (400), never silently downgraded to a different
    method or a zero-eligible-count outcome."""

    code = "invalid_estimation_configuration"


class InvalidFillTargetError(ImportServiceError):
    """Missing-value fill/estimation enhancement: the requested column
    does not currently carry the Waveform role, or (for a single-cell
    estimate) the targeted cell is not itself a currently-unresolved
    `waveform_value_missing`/`waveform_value_invalid` cell -- covers both
    a genuinely out-of-scope column/cell AND an attempt to target a Time
    Axis column (DEC-084's own permanent guardrail: estimation never
    applies to `time_value_missing`/`time_value_invalid`, backend-
    enforced here, never only in the frontend). A real request error
    (400), never a silent no-op."""

    code = "invalid_fill_target"


# ---- Analysis Guardrail Slice 1: Engineering Context / durable phase
# identity. Mirrors the Measurement Group error taxonomy above exactly --
# see app.domain.engineering_context / app.services.engineering_context_
# service / app.services.engineering_context_registry for the behaviour
# each of these is raised by.
# ----


class EngineeringContextNotFoundError(ImportServiceError):
    """Requested engineering_context_id does not exist in this workspace."""

    code = "engineering_context_not_found"


class EngineeringContextAlreadyExistsError(ImportServiceError):
    """`EngineeringContextRegistry.add()` was called with a
    (workspace_id, id) pair that already exists -- create-only, mirrors
    `MeasurementGroupAlreadyExistsError`'s own rationale."""

    code = "engineering_context_already_exists"


class InvalidEngineeringContextStatusError(ImportServiceError):
    """A submitted context `status` is not one of the known lifecycle
    states (`suggested`/`confirmed`/`needs_review`/`manual`)."""

    code = "invalid_engineering_context_status"


class InvalidPhaseError(ImportServiceError):
    """A submitted member `phase` is not one of
    `app.domain.phase_identity.KNOWN_PHASES`."""

    code = "invalid_phase"


class InvalidPhaseSourceError(ImportServiceError):
    """A submitted member `phase_source` is not one of
    `app.domain.phase_identity.KNOWN_PHASE_SOURCES`."""

    code = "invalid_phase_source"


class EngineeringContextChannelNotFoundError(ImportServiceError):
    """A submitted member's `channel_ref` does not resolve to a real
    channel (neither an existing source channel nor an existing
    calculated channel) in this workspace."""

    code = "engineering_context_channel_not_found"


class ChannelAlreadyInContextError(ImportServiceError):
    """A submitted channel already belongs to a different Engineering
    Context in this workspace -- mirrors
    `ChannelAlreadyGroupedError`'s own initial policy of rejecting this
    outright rather than silently reassigning ownership."""

    code = "channel_already_in_context"


class DuplicateChannelReferenceInContextError(ImportServiceError):
    """The same channel reference was submitted more than once within a
    single Engineering Context's own membership list."""

    code = "duplicate_channel_reference_in_context"


class UnknownAnalysisRequirementError(ImportServiceError):
    """A requested `(analysis_kind, mode)` pair does not match any
    declared `app.domain.analysis_requirements.AnalysisRequirement`."""

    code = "unknown_analysis_requirement"


class PhaseAssignmentLockedError(ImportServiceError):
    """An attempt to overwrite a member's own `engineer_confirmed`/
    `manual` phase assignment through an automatic (non-explicit-
    correction) path -- see
    `app.domain.phase_identity.may_overwrite_phase_assignment()`. Not
    currently reachable through any API endpoint in this slice (only the
    explicit member-phase-correction endpoint writes phase, and that
    endpoint always writes as `engineer_confirmed`), defined now so a
    later automatic-resolver slice has a ready-made, already-tested
    guardrail to raise rather than needing a destructive addition then."""

    code = "phase_assignment_locked"


class UnknownComplianceQuantityError(ImportServiceError):
    """A requested Compliance assessment `quantity_id` does not match any
    entry in `app.domain.compliance_measurement.VOLTAGE_QUANTITIES`."""

    code = "unknown_compliance_quantity"


class ComplianceMeasurementGroupNotVoltageKindError(ImportServiceError):
    """A `measurement_group_id` supplied to the Compliance measurement
    endpoint resolves to a real Measurement Group, but its `kind` is
    `current`, not `voltage` -- distinct from `InvalidMeasurementGroupKindError`
    (an invalid kind STRING at creation time); this group is a valid
    Current group, just not usable for Voltage assessment."""

    code = "compliance_measurement_group_not_voltage_kind"


class ReferenceProfileNotFoundError(ImportServiceError):
    """No Reference Profile (built-in or custom) with the requested id
    exists for this workspace -- see
    `app.services.reference_profile_service.get_profile_or_404()`."""

    code = "reference_profile_not_found"


class ReferenceProfileAlreadyExistsError(ImportServiceError):
    """`ReferenceProfileRegistry.add()`'s own CREATE-ONLY guard --
    mirrors `MeasurementGroupAlreadyExistsError`'s own rationale. Not
    expected to be reachable through normal UUID-generated-id service
    usage."""

    code = "reference_profile_already_exists"


class ReferenceProfileIsBuiltInError(ImportServiceError):
    """An edit/delete was attempted against a built-in Reference Profile
    -- built-ins are read-only (task section 8: "View, Duplicate only").
    Duplicating a built-in into a new custom profile is the correct way
    to get an editable copy."""

    code = "reference_profile_is_built_in"


class ReferenceProfileValidationServiceError(ImportServiceError):
    """Wraps `app.domain.reference_profile.ReferenceProfileValidationError`
    for the service/API boundary -- carries the same `reason_code`/
    `boundary`/`segment_index`/`field_name` so a table-first editor UI
    can highlight the exact offending row/field (task section 13),
    without the pure domain layer needing to depend on this module's own
    `ImportServiceError` base class."""

    code = "reference_profile_invalid"

    def __init__(self, message: str, *, reason_code: str, boundary: str | None = None, segment_index: int | None = None, field_name: str | None = None) -> None:
        super().__init__(message)
        self.reason_code = reason_code
        self.boundary = boundary
        self.segment_index = segment_index
        self.field_name = field_name


class UnsupportedReferenceProfileSchemaVersionServiceError(ImportServiceError):
    """Wraps `app.domain.reference_profile.
    UnsupportedReferenceProfileSchemaVersionError` for the service/API
    boundary (task section 17: "unsupported versions fail explicitly")."""

    code = "unsupported_reference_profile_schema_version"


class ReferenceLayerNotFoundError(ImportServiceError):
    """No Reference Layer with the requested id exists for this
    workspace."""

    code = "reference_layer_not_found"


class ReferenceLayerAlreadyExistsError(ImportServiceError):
    """`ReferenceLayerRegistry.add()`'s own CREATE-ONLY guard."""

    code = "reference_layer_already_exists"


class InvalidLineToLineOutputError(ImportServiceError):
    """DEC-115: Line-to-Line Voltage `output` is not one of AB/BC/CA/all_three."""

    code = "invalid_line_to_line_output"


class LineToLineInputsUnavailableError(ImportServiceError):
    """DEC-115: the selected Engineering Context cannot supply the phase
    voltages the requested Line-to-Line output needs (missing/ambiguous
    phase, unsupported representation such as RMS magnitude only,
    incompatible units, or unaligned timebases). Raised BEFORE anything is
    written -- an All Three request with one unavailable pair creates
    nothing."""

    code = "line_to_line_inputs_unavailable"


# ---- Event Reconstruction (DEC-123/DEC-124): app.domain.
# event_reconstruction, app.services.event_reconstruction_registry/
# _service. ----


class RecordNotEligibleError(ImportServiceError):
    """A record cannot join an Event Reconstruction (V1: only
    `recorded_absolute` records are eligible). The message names the
    reason; the records listing carries the reason code. An unknown
    record id is `SourceNotFoundError` (a record is a source)."""

    code = "record_not_eligible"


class InvalidReconstructionDefinitionError(ImportServiceError):
    """A reconstruction definition request is structurally invalid, e.g.
    it selects no record."""

    code = "invalid_reconstruction_definition"


class DuplicateReconstructionMemberError(ImportServiceError):
    """The same record is selected more than once -- rejected rather
    than silently de-duplicated."""

    code = "duplicate_reconstruction_member"


class ReconstructionReferenceNotMemberError(ImportServiceError):
    """The requested reference record is not one of the selected
    members."""

    code = "reconstruction_reference_not_member"


class ReconstructionNotDefinedError(ImportServiceError):
    """The operation needs an Event Reconstruction definition, but this
    workspace has none."""

    code = "reconstruction_not_defined"


class InvalidReconstructionAnnotationError(ImportServiceError):
    """An Event Reconstruction annotation's time is not a finite number of
    seconds, or its label is empty or too long (DEC-136)."""

    code = "invalid_reconstruction_annotation"


class ReconstructionAnnotationNotFoundError(ImportServiceError):
    """No annotation with that id in this workspace's reconstruction."""

    code = "reconstruction_annotation_not_found"


class ReconstructionMemberNotFoundError(ImportServiceError):
    """No member with this `record_id` exists in the workspace's
    reconstruction."""

    code = "reconstruction_member_not_found"


class ReconstructionMemberStaleError(ImportServiceError):
    """The member's record no longer exists in the workspace. Its state
    stays frozen (never applied to another record) until the engineer
    removes it from the reconstruction."""

    code = "reconstruction_member_stale"


class InvalidReconstructionCorrectionError(ImportServiceError):
    """A submitted Event Reconstruction correction is missing/non-finite/
    non-numeric (app.domain.event_reconstruction.correction_valid)."""

    code = "invalid_reconstruction_correction"


class InvalidComplianceAlignmentError(ImportServiceError):
    """A Compliance Event Alignment request that cannot be applied -- a
    non-finite origin, or a measurement with no samples to align to (DEC-170)."""

    code = "invalid_compliance_alignment"


# ---- D5A-2B2A: unified measurement-side configuration ----


class GroupHasNoMeasurementChannelsError(ImportServiceError):
    """A group-level measurement side was requested for a Measurement Group that has no recorded
    Voltage/Current channel for it to apply to."""

    code = "group_has_no_measurement_channels"


# ---- RMS Waveform Toggle R3: cache and resource governor ----


class RmsTooLargeError(ImportServiceError):
    """An RMS series (or the eligibility work for it) larger than the governor can ever admit: more samples than the largest cacheable
    entry, a uniform series whose transient computation exceeds the whole budget, or an irregular record above the irregular cap
    (owner decision D4: refuse, never chunk). Nothing was computed. The recorded waveform is unaffected."""

    code = "rms_too_large"


class RmsBusyError(ImportServiceError):
    """The RMS resource limits are momentarily exhausted (too many requests in flight, no compute slot or transient memory within the
    queue timeout). Nothing was computed or cached; the caller may retry after `retry_after_s` seconds."""

    code = "rms_busy"

    def __init__(self, message: str, *, retry_after_s: int = 5) -> None:
        super().__init__(message)
        self.retry_after_s = retry_after_s


class RmsComputationError(ImportServiceError):
    """The RMS computation itself failed. Nothing was cached; every reservation was released."""

    code = "rms_computation_failed"


class RmsNotReleasedError(ImportServiceError):
    """The RMS display is not released in this environment: production runs it only after the owner has approved production sizing of its
    resource limits (`RMS_DISPLAY_PRODUCTION_LIMITS_APPROVED`). Nothing was computed."""

    code = "rms_display_not_released"


# ---- Table Page Redesign S3: independent recording data viewer (additive; the existing /table endpoint is untouched) ----
class InvalidTableWindowError(ImportServiceError):
    """The requested row window or channel list is malformed or exceeds the bounded request size."""

    code = "invalid_table_window"


class DuplicateTableChannelError(ImportServiceError):
    """The same channel was requested twice in one table window request."""

    code = "duplicate_table_channel"


class UnsupportedTableSignalError(ImportServiceError):
    """The signal kind is not retrievable by the Table data service yet (calculated channels arrive in a later slice)."""

    code = "unsupported_table_signal"


class TimingCapabilityRefusedError(ImportServiceError):
    """D3-S1 (ER-D3 / D3-OD2): the shared timing-capability resolver refused an operation for this recording (for example an RMS, a rate or a
    spectrum on a sample-index recording, whose coordinates have no physical time scale). `code` is the verdict's reason code
    (`no_physical_time_scale`, `index_axis_not_supported_yet`, `unknown_coordinate_basis`); `operation` names what was refused."""

    code = "no_physical_time_scale"

    def __init__(self, verdict) -> None:
        super().__init__(verdict.message or "This operation is not available for this recording's timing.")
        self.code = verdict.reason_code or "no_physical_time_scale"
        self.operation = verdict.operation


class UnsupportedTimeAxisError(ImportServiceError):
    """The recording's native time axis cannot be carried exactly (non-finite, or beyond the exactly representable integer-nanosecond range)."""

    code = "unsupported_time_axis"


# Table Page Redesign S4 (per-table time range and Go to Time). Additive codes; no existing code is changed.
class InvalidTableTimeRangeError(ImportServiceError):
    """A time range is incomplete (From or To missing) or From is later than To. The values are never swapped or corrected."""

    code = "invalid_table_time_range"


class TableTimeBasisMismatchError(ImportServiceError):
    """A time was given in a different basis (absolute / Time-of-Day / elapsed) than the table's own authoritative time basis."""

    code = "table_time_basis_mismatch"


class TableTimeReferenceChangedError(ImportServiceError):
    """The recording's time reference (clock interpretation) changed after the time was entered; the entry is stale."""

    code = "table_time_reference_changed"


class TableTimeAxisNotOrderedError(ImportServiceError):
    """The recording's native timestamps are not in non-decreasing order, so a binary-search lookup would not be reliable."""

    code = "table_time_axis_not_ordered"


class TableTimeAmbiguousError(ImportServiceError):
    """A Time-of-Day clock value occurs more than once in the recording, so the intended occurrence cannot be determined."""

    code = "table_time_ambiguous"


class TableTimeOutsideCoverageError(ImportServiceError):
    """A Time-of-Day clock value does not occur anywhere within the recording's native time coverage."""

    code = "table_time_outside_coverage"


# Table Page Redesign S4 (per-table time range and Go to Time). Additive codes; no existing code is changed.
class InvalidTableTimeRangeError(ImportServiceError):
    """A time range is incomplete (From or To missing) or From is later than To. The values are never swapped or corrected."""

    code = "invalid_table_time_range"


class TableTimeBasisMismatchError(ImportServiceError):
    """A time was given in a different basis (absolute / Time-of-Day / elapsed) than the table's own authoritative time basis."""

    code = "table_time_basis_mismatch"


class TableTimeReferenceChangedError(ImportServiceError):
    """The recording's time reference (clock interpretation) changed after the time was entered; the entry is stale."""

    code = "table_time_reference_changed"


class TableTimeAxisNotOrderedError(ImportServiceError):
    """The recording's native timestamps are not in non-decreasing order, so a binary-search lookup would not be reliable."""

    code = "table_time_axis_not_ordered"


class TableTimeAmbiguousError(ImportServiceError):
    """A Time-of-Day clock value occurs more than once in the recording, so the intended occurrence cannot be determined."""

    code = "table_time_ambiguous"


class TableTimeOutsideCoverageError(ImportServiceError):
    """A Time-of-Day clock value does not occur anywhere within the recording's native time coverage."""

    code = "table_time_outside_coverage"

# Table Page Redesign S5a-1 (synchronised tables, backend). Additive codes; no existing code is changed.
class TableGroupNotFoundError(ImportServiceError):
    """The requested Time Group does not exist in this workspace (it may have changed or been removed)."""

    code = "table_group_not_found"


class TableGroupParticipantInvalidError(ImportServiceError):
    """A declared participant is not a member of the Time Group, is declared twice, has no active channel, or the declared set is too large."""

    code = "table_group_participant_invalid"


class TableGroupNotSynchronisableError(ImportServiceError):
    """The group cannot be shown as one synchronised table: the engineering refusals (stable codes, each naming its recording) are carried
    in `refusals`. Nothing is partially synchronised; every recording stays available as an independent table."""

    code = "table_group_not_synchronisable"

    def __init__(self, message: str, *, status: str, refusals: tuple = (), tokens: dict | None = None) -> None:
        super().__init__(message)
        self.status = status
        self.refusals = tuple(refusals)
        self.tokens = tokens


class TableGroupRevisionChangedError(ImportServiceError):
    """The group's membership, participants or timing changed after the caller read them; `tokens` are the CURRENT ones."""

    code = "table_group_revision_changed"

    def __init__(self, message: str, *, tokens: dict | None = None) -> None:
        super().__init__(message)
        self.tokens = tokens


class TableSyncResourceLimitError(ImportServiceError):
    """The union index of this group cannot be built or retained within the configured limits (owner decision: refuse, never allocate
    without bound). Nothing was built; every recording stays available as an independent table."""

    code = "table_sync_resource_limit"


class TableSyncBusyError(ImportServiceError):
    """The synchronised-table resources are momentarily in use by other requests (build slot or transient memory within the queue timeout).
    Nothing was built or cached; the caller may retry after `retry_after_s` seconds."""

    code = "table_sync_busy"

    def __init__(self, message: str, *, retry_after_s: int = 5) -> None:
        super().__init__(message)
        self.retry_after_s = retry_after_s


# Table Page Redesign S6 (per-table export). Additive codes; no existing code is changed.
class TableExportError(ImportServiceError):
    """Base of the export errors. `details` carries the actual counts and limits of a refusal (never a path or an internal identifier)."""

    code = "table_export_error"

    def __init__(self, message: str, *, details: dict | None = None) -> None:
        super().__init__(message)
        self.details = details or {}


class InvalidTableExportError(TableExportError):
    """The export request is malformed, or names a column, participant or table that cannot be exported."""

    code = "invalid_table_export"


class TableExportEmptyError(TableExportError):
    """There is nothing to export: no selected column, or no native row in the chosen time range."""

    code = "table_export_empty"


class TableExportUnsupportedColumnError(TableExportError):
    """The selection contains a column the export cannot carry yet (calculated channels arrive with a later slice). Never silently omitted."""

    code = "table_export_unsupported_column"


class TableExportCalculatedUnavailableError(TableExportError):
    """A selected calculated column has no result that may be exported (S8-O5): it is pending, failed or incompatible (unavailable), or stale. The whole export is
    refused: a column is never silently omitted and an unavailable or stale result is never written as numbers."""

    code = "table_export_calculated_unavailable"


class TableExportFormatLimitError(TableExportError):
    """The table does not fit one XLSX worksheet (1,048,576 rows including the header, 16,384 columns including Timestamp). Never truncated or split."""

    code = "table_export_format_limit"


class TableExportResourceLimitError(TableExportError):
    """The export exceeds the configured cell cap or the available export storage. Nothing was generated."""

    code = "table_export_resource_limit"


class TableExportBusyError(TableExportError):
    """An export is already being generated (or the completed-file store is full). Nothing was started; the caller may retry after `retry_after_s`."""

    code = "table_export_busy"

    def __init__(self, message: str, *, retry_after_s: int = 10, details: dict | None = None) -> None:
        # also in the body: a cross-origin browser cannot read the `Retry-After` header (it is not a CORS-exposed header), but it can read this
        super().__init__(message, details={**(details or {}), "retry_after_s": retry_after_s})
        self.retry_after_s = retry_after_s


class TableExportNotFoundError(TableExportError):
    """No such export job or download ticket in this workspace (or for this page session)."""

    code = "table_export_not_found"


class TableExportGoneError(TableExportError):
    """The export existed but is no longer available (expired, consumed, or its recordings or workspace changed)."""

    code = "table_export_gone"


class TableExportValueUnrepresentableError(TableExportError):
    """A finite value cannot be stored as a valid Excel numeric cell (its magnitude is outside Excel's range). Nothing is substituted; use CSV."""

    code = "table_export_value_unrepresentable"


class TableExportInvalidatedError(TableExportError):
    """The recordings, group or timing the export was started from changed or went away while it was being generated. No file was published."""

    code = "table_export_invalidated"


class TableExportCancelledError(TableExportError):
    """The export was cancelled before it completed. No file was published."""

    code = "table_export_cancelled"


class TableExportStorageError(TableExportError):
    """The export file could not be written (storage unavailable or full). No file was published."""

    code = "table_export_storage_unavailable"


# ---- Calculated Waveform Preview (Slice 2E) ----


class PreviewNotReadyError(ImportServiceError):
    """The configuration cannot be previewed yet: it is incomplete, blocked, or a required acknowledgement is missing or stale.
    The preview re-derives this from the same authoritative validation Create runs; it never trusts the client's own status."""

    code = "preview_not_ready"


class PreviewConfigurationChangedError(ImportServiceError):
    """The configuration or the evidence it was validated against is no longer what the request says it was (a changed recording,
    calibration, frequency, or the applied Line-to-Line inputs). Nothing was calculated."""

    code = "preview_configuration_changed"


# ---- Create and Save Calculated Channels (Slice 2F) ----


class CreationNotReadyError(ImportServiceError):
    """The configuration cannot be created yet: it is incomplete, blocked, or a required acknowledgement is missing or stale. Create
    re-derives this from the same authoritative validation Preview and the preflight run; it never trusts the client's own status."""

    code = "creation_not_ready"


class CreationAttemptConflictError(ImportServiceError):
    """The creation attempt identity was already used for a different request (another operation or other names). Nothing was created."""

    code = "creation_attempt_conflict"


class CreationConfigurationChangedError(ImportServiceError):
    """The configuration or the evidence it was reviewed against is no longer what the request says it was (a changed recording,
    calibration, frequency, or the applied Line-to-Line inputs). Nothing was created."""

    code = "creation_configuration_changed"

"""Calculated columns in the Table (Table Page Redesign, Slice S8): ONE resolver, shared by the independent Table window (S3), the synchronised
Table window (S5) and the export (S6). It reads the EXISTING calculated-channel authorities and adds no calculation, cache or time axis.

What it guarantees for one column of the table of recording R:
  * the channel exists in the workspace and is GROUNDED ON R (`reference_source_id == R`): ownership is the stored reference recording, never a name,
    a creation order or an input choice (S8-O1);
  * the existing timing gate passes (`calculated_timing_metadata`: every transitive input recording is still available and its sample instants are
    proved aligned, the existing 300 ns calculation-engine tolerance applies HERE and nowhere in the Table): a column the gate refuses is unavailable;
  * the stored time array IS the recording's own native time array (the calculated result keeps the reference recording's axis). Equal length alone
    proves nothing, so the axis itself is checked: the same memory (O(1)), else element by element (O(N), only when the memory differs);
  * the calibration provenance is not blocked (an INVALID leaf makes the result unavailable; an UNVERIFIED leaf makes it `exploratory`, a qualifier);
  * the result is not stale (NF-3E): a stale result is never presented as current values (owner decision S8-O5, 2026-12-12: "Stale -- recalculation
    required"; refused by export and copy);
  * the RESULT REVISION (`<id>@<created_at>@<timing fingerprint>`) names exactly the result the values come from, so a response can be matched against
    the revision a client, an export snapshot or a clipboard operation expects, and a changed result is never merged into an earlier one.

Nothing is recalculated here (the array of the retained result is only read), the only thing cached is the OUTCOME of the existing O(N) timing comparison
(`calculated_timing_proof_cache`, bounded, in memory, keyed on every identity the comparison reads; every other step below runs on every request), and no
Table-level interpolation, resampling, nearest-sample substitution, forward fill or zero fill exists: a sample the engine marks unavailable (a window
warm-up, a null policy) is a NaN of the result and stays one.
"""

from __future__ import annotations

from dataclasses import dataclass

import numpy as np

from app.services.calculated_channel_registry import CalculatedChannelRegistry
from app.services.calculated_channel_service import calibration_provenance
from app.services.calculated_channel_staleness import frequency_staleness
from app.services.calculated_timing_proof_cache import DEFAULT_TIMING_PROOF_CACHE, TimingProofCache
from app.services.calculated_timing_service import calculated_timing_metadata
from app.services.nominal_frequency_access import NominalFrequencyAccess
from app.services.workspace_registry import WorkspaceRegistry

AVAILABLE = "available"
STALE = "stale"
UNAVAILABLE = "unavailable"

#: Reason codes (machine readable; the client words them).
REASON_NOT_FOUND = "calculated_channel_not_found"
REASON_NOT_GROUNDED = "reference_recording_mismatch"
REASON_TIMING = "timing_incompatible"
REASON_AXIS = "reference_axis_mismatch"
REASON_CALIBRATION_INVALID = "physical_calibration_invalid"
REASON_PROVENANCE_BLOCKED = "calibration_provenance_blocked"
REASON_STALE = "stale_calculation"
REASON_REVISION_CHANGED = "result_revision_changed"
REASON_NOT_PARTICIPANT = "reference_recording_not_participating"

QUALIFIER_EXPLORATORY = "exploratory"


@dataclass(frozen=True, slots=True)
class CalculatedReadContext:
    """The registries one request reads the calculated results through (all of them the application's own)."""

    workspace_id: str
    source_registry: WorkspaceRegistry
    calc_registry: CalculatedChannelRegistry
    frequency_access: NominalFrequencyAccess
    #: The bounded in-memory proof cache of the timing check; None = the application's. Only the OUTCOME of the O(N) timing comparison is reused (DEC-221 Amendment 32).
    timing_proof_cache: TimingProofCache | None = None


@dataclass(slots=True)
class CalculatedResolution:
    channel_id: str
    state: str
    reason: str | None = None
    message: str | None = None
    revision: str | None = None
    qualifier: str | None = None
    #: The retained result, present only when the state is `available` (the values of a stale or unavailable result are never handed on).
    channel: object | None = None


def result_revision(channel, fingerprint: str) -> str:
    return f"{channel.id}@{channel.created_at.isoformat()}@{fingerprint}"


def same_axis(stored: np.ndarray, native: np.ndarray) -> bool:
    """The stored time array is the recording's native time array. Same memory (what a calculated result retains) is an O(1) proof; any other pair is
    compared element by element. Never decided by the length alone."""
    if stored.shape != native.shape or stored.dtype != native.dtype:
        return False
    if stored is native:
        return True
    if (stored.__array_interface__["data"][0] == native.__array_interface__["data"][0]
            and stored.strides == native.strides):
        return True
    return bool(np.array_equal(stored, native))


def resolve_calculated_column(
    ctx: CalculatedReadContext,
    *,
    calculated_channel_id: str,
    reference_source_id: str,
    native_time: np.ndarray,
    participants: frozenset[str] | None = None,
    expected_revision: str | None = None,
    memo: dict | None = None,
) -> CalculatedResolution:
    """`participants` is None for an independent table (the channel must be grounded on `reference_source_id`); a synchronised table passes the declared
    participants and `reference_source_id` is then the channel's own reference recording, whose axis is `native_time`."""
    channel = ctx.calc_registry.get(ctx.workspace_id, calculated_channel_id)
    if channel is None:
        return CalculatedResolution(calculated_channel_id, UNAVAILABLE, REASON_NOT_FOUND, "The calculated channel no longer exists.")
    if channel.reference_source_id != reference_source_id:
        return CalculatedResolution(calculated_channel_id, UNAVAILABLE, REASON_NOT_GROUNDED,
                                    "The calculated channel belongs to the table of its reference recording.")
    if participants is not None and channel.reference_source_id not in participants:
        return CalculatedResolution(calculated_channel_id, UNAVAILABLE, REASON_NOT_PARTICIPANT,
                                    "The reference recording of this calculated channel is not part of the table.")
    timing = calculated_timing_metadata(channel, source_registry=ctx.source_registry, calc_registry=ctx.calc_registry,
                                        proof_cache=DEFAULT_TIMING_PROOF_CACHE if ctx.timing_proof_cache is None else ctx.timing_proof_cache)
    revision = result_revision(channel, timing["timing_fingerprint"])
    if timing["timing_status"] != "valid":
        return CalculatedResolution(calculated_channel_id, UNAVAILABLE, REASON_TIMING, timing["timing_error"], revision)
    if expected_revision is not None and expected_revision != revision:
        return CalculatedResolution(calculated_channel_id, UNAVAILABLE, REASON_REVISION_CHANGED,
                                    "The calculated result changed since it was requested.", revision)
    if not same_axis(channel.time, native_time):
        return CalculatedResolution(calculated_channel_id, UNAVAILABLE, REASON_AXIS,
                                    "The calculated result does not share its reference recording's sample times.", revision)
    status, reason = calibration_provenance(channel, ctx.workspace_id, ctx.source_registry, ctx.calc_registry)
    if status == "blocked_invalid":
        return CalculatedResolution(calculated_channel_id, UNAVAILABLE, REASON_CALIBRATION_INVALID,
                                    "The calibration of an input recording is invalid.", revision)
    if status == "blocked_structural":
        return CalculatedResolution(calculated_channel_id, UNAVAILABLE, REASON_PROVENANCE_BLOCKED,
                                    "The calibration provenance of this result cannot be established.", revision)
    staleness = frequency_staleness(channel, workspace_id=ctx.workspace_id, calc_registry=ctx.calc_registry,
                                    frequency_access=ctx.frequency_access, _memo=memo)
    if staleness.stale:
        return CalculatedResolution(calculated_channel_id, STALE, REASON_STALE,
                                    "The nominal frequency changed after this result was calculated.", revision)
    qualifier = QUALIFIER_EXPLORATORY if status == "exploratory_unverified" else None
    return CalculatedResolution(calculated_channel_id, AVAILABLE, None, None, revision, qualifier, channel)

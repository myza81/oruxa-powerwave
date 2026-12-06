"""Synchronised tables (Table Page Redesign S5a-1): INTERIM timestamp-anchor authority checks (Gate 1).

**This module is a deliberately small, clearly separate and REPLACEABLE stand-in.** The owner approved (DEC-221 Amendment 9, U-7) a future,
separate workstream that gives every importer an explicit, shared timestamp-provenance contract (COMTRADE original fractional digits, BEN
derived-start precision, BEN5K timestamp validity, CSV reconstruction provenance, Excel resolution). Until it exists, today's retained
metadata is the only evidence, and where it cannot establish an authoritative anchor the answer is FAIL CLOSED. Nothing here changes an
importer, the shared timestamp authority or the Time Group derivation, and nothing here is a Table-specific timestamp interpretation: the
canonical key is still the S3 / S4 composition; this module only says whether a recording's anchor is trustworthy enough to relate it to others.

Policy (owner P-1C / P-1D, U-2, U-3):

* eligibility follows the authority and integrity of the timestamp axis, never the file format;
* an invalid, fabricated, placeholder or importer-fallback anchor is never authoritative -- a timezone assignment does not repair an invalid
  calendar date -- and `1970-01-01` is NOT blacklisted (a genuine 1970 trigger passes);
* original native timestamps, and timestamps derived from authoritative source timing metadata, are eligible;
* sample times reconstructed on unsupported assumptions, or spread to hide repeated stamps, are not.

Evidence used (all retained by the existing importers, none invented here):

* COMTRADE: no provenance bag exists; the DAT's own `ts` values and the CFG start are the native timing -> eligible (a gap, reported).
* BEN SubBen: a verified-UTC trigger and a declared rate; sample times derived from them. Eligible unless the importer recorded that the
  trigger sub-second digits were undecodable (`trigger_fraction_undecodable`) -- the anchor is then degraded.
* BEN5K legacy: the clock basis is explicitly UNKNOWN, and a corrupt trigger date is replaced by a 1970 sentinel with no indicator. The ORIGINAL
  nine trigger bytes are retained (`trigger_timestamp_raw`) and are validated here with the BEN parser's own trigger-date decoder
  (`app.providers.ben.parser._read_trigger_time`, the validation the SubBen path applies to the very same bytes) -- not a second decoder.
  Missing bytes mean provenance cannot be established -> refuse.
* CSV / Excel: `preparation_provenance` -> `time_provenance`, `time_family`, `time_interval_seconds`, `reconstructed`. `reconstructed` alone is
  NOT trusted: a user-supplied interval spreads repeated stamps while `reconstructed` stays False, so a recorded interval on an absolute or
  time-of-day axis is itself treated as reconstruction. An Excel numeric-date column read at millisecond resolution is NOT a reason to refuse
  (U-3); its resolution is reported through the recording's own `fraction_digits_exact`, never as finer.
"""

from __future__ import annotations

from dataclasses import dataclass

from app.domain.source import ActiveSource
from app.providers.ben import layout
from app.providers.ben.errors import BenFormatError
from app.providers.ben.parser import _read_trigger_time
from app.providers.ben.reader import ByteView

# stable assessment codes (also the refusal codes the API reports for a Gate 1 anchor failure)
ANCHOR_NOT_AUTHORITATIVE = "timestamp_anchor_not_authoritative"

REASON_IMPORTER_FALLBACK = "importer_fallback_timestamp"
REASON_DEGRADED_ANCHOR = "anchor_sub_second_dropped"
REASON_RECONSTRUCTED_AXIS = "reconstructed_timestamp_axis"
REASON_UNVERIFIABLE = "timestamp_provenance_not_established"

#: known limitations of today's retained metadata, reported with an assessment so the gap is visible and a future provenance contract can close it
GAP_NO_PROVENANCE_FOR_COMTRADE = "comtrade_has_no_timestamp_provenance"
GAP_NO_FALLBACK_INDICATOR = "no_explicit_importer_fallback_indicator"
GAP_BEN5K_RAW_BYTES_ONLY = "ben5k_integrity_decidable_only_from_raw_trigger_bytes"
GAP_RECONSTRUCTION_FLAG_INCOMPLETE = "reconstructed_flag_false_when_user_interval_given"
GAP_EXCEL_RESOLUTION_NOT_RECORDED = "excel_numeric_date_resolution_not_recorded"

_BEN5K_LAYOUT_FAMILY = "BEN32 BEN5K Legacy"
_EXCEL_SOURCE_FORMATS = {"excel", "xlsx", "xls"}


@dataclass(frozen=True, slots=True)
class AnchorAssessment:
    """`reason` is one of the `REASON_*` codes when `ok` is False (and None when True); `detail` is a short human sentence; `gaps` name
    the metadata limitations that applied (informational)."""

    ok: bool
    reason: str | None
    detail: str
    gaps: tuple[str, ...] = ()


def _ok(detail: str, gaps: tuple[str, ...] = ()) -> AnchorAssessment:
    return AnchorAssessment(True, None, detail, gaps)


def _refuse(reason: str, detail: str, gaps: tuple[str, ...] = ()) -> AnchorAssessment:
    return AnchorAssessment(False, reason, detail, gaps)


def ben5k_trigger_is_valid(raw_hex: str) -> tuple[bool, bool]:
    """-> (the date and clock are a valid calendar instant, the three sub-second digits are decodable), decided by the BEN parser's own
    trigger-date decoder applied to the retained original bytes (placed at their original file offsets so the existing reader is used as is)."""
    raw = bytes.fromhex(raw_hex.replace(" ", ""))
    start = layout.TRIGGER_TIME_OFFSET
    expected = layout.TRIGGER_FRACTION_OFFSET + layout.TRIGGER_FRACTION_DIGITS - start
    if len(raw) != expected:
        raise ValueError("unexpected length of the retained trigger bytes")
    view = ByteView.whole(bytes(start) + raw)
    diagnostics: list = []
    try:
        trigger = _read_trigger_time(view, diagnostics)
    except BenFormatError:
        return False, False
    return True, trigger.microsecond is not None


def assess_anchor(active: ActiveSource) -> AnchorAssessment:
    """Is this recording's timestamp anchor authoritative enough to relate it to other recordings? Pure; reads retained metadata only."""
    provenance = active.metadata.preparation_provenance

    if provenance is None:
        # COMTRADE (the only importer that sets no provenance bag): timing is the DAT's own timestamps and the CFG start time.
        return _ok("native recorded timestamps and a recorded start time", (GAP_NO_PROVENANCE_FOR_COMTRADE,))

    source_format = str(provenance.get("source_format", "")).strip()

    if source_format == "BEN":
        if provenance.get("layout_family") == _BEN5K_LAYOUT_FAMILY or provenance.get("record_class") == _BEN5K_LAYOUT_FAMILY:
            raw = provenance.get("trigger_timestamp_raw")
            if not isinstance(raw, str) or not raw.strip():
                return _refuse(REASON_UNVERIFIABLE, "the original BEN5K trigger bytes are not retained, so the recorded date cannot be verified",
                               (GAP_NO_FALLBACK_INDICATOR, GAP_BEN5K_RAW_BYTES_ONLY))
            try:
                date_valid, fraction_valid = ben5k_trigger_is_valid(raw)
            except ValueError:
                return _refuse(REASON_UNVERIFIABLE, "the retained BEN5K trigger bytes are not readable", (GAP_BEN5K_RAW_BYTES_ONLY,))
            if not date_valid:
                return _refuse(REASON_IMPORTER_FALLBACK,
                               "the recorded trigger date is invalid and the importer substituted 1970-01-01; no timezone interpretation can make it authoritative",
                               (GAP_NO_FALLBACK_INDICATOR, GAP_BEN5K_RAW_BYTES_ONLY))
            if not fraction_valid:
                return _refuse(REASON_DEGRADED_ANCHOR, "the trigger sub-second digits are undecodable and were dropped",
                               (GAP_BEN5K_RAW_BYTES_ONLY,))
            return _ok("valid recorded trigger; the clock basis is the user's explicit interpretation", (GAP_BEN5K_RAW_BYTES_ONLY,))
        codes = {d.get("code") for d in provenance.get("diagnostics", []) if isinstance(d, dict)}
        if "trigger_fraction_undecodable" in codes:
            return _refuse(REASON_DEGRADED_ANCHOR, "the trigger sub-second digits are undecodable; only the whole second was kept")
        return _ok("verified-UTC trigger and a declared sampling rate; sample times derived from them")

    if "time_family" in provenance or "time_provenance" in provenance:
        gaps: tuple[str, ...] = (GAP_EXCEL_RESOLUTION_NOT_RECORDED,) if source_format.lower() in _EXCEL_SOURCE_FORMATS else ()
        if provenance.get("reconstructed") is True or provenance.get("time_provenance") in ("reconstructed", "index_only"):
            return _refuse(REASON_RECONSTRUCTED_AXIS, "the sample times were reconstructed, not recorded", gaps)
        if provenance.get("time_family") in ("absolute", "partial") and provenance.get("time_interval_seconds") is not None:
            return _refuse(REASON_RECONSTRUCTED_AXIS, "sample times follow a supplied sampling interval, not the recorded stamps",
                           gaps + (GAP_RECONSTRUCTION_FLAG_INCOMPLETE,))
        return _ok("native recorded timestamps", gaps)

    return _refuse(REASON_UNVERIFIABLE, "the recording's timestamp provenance is not recognised")

"""Timestamp-axis AUTHORITY classification -- the recommended conservative S5 eligibility policy, as a test-support reference (no `app` import).

Owner principle (P-1C): eligibility follows the authority and integrity of the timestamp axis, not the file format and not whether sample
times are recorded or derived. Original native timestamps and timestamps derived from authoritative source timing metadata MAY be eligible;
reconstruction built on unsupported assumptions, reconstruction that hides duplicate stamps, an importer fallback date and an axis whose
provenance cannot be established are NOT.

Input is `TimingFacts`, a plain snapshot of what the EXISTING metadata carries (`SourceMetadata` + `preparation_provenance`). The policy only
reads facts that exist today; where today's metadata cannot decide, the decision is FAIL-CLOSED and `GAP_*` names the missing evidence --
nothing is guessed and nothing is changed in the importers or the shared authority.
"""

from __future__ import annotations

from dataclasses import dataclass, field

# decision codes
ELIGIBLE = "eligible"
NOT_A_GROUP_DOMAIN = "not_in_a_synchronisable_time_domain"      # elapsed-only: independent (P-5)
INVALID_ANCHOR_FALLBACK = "importer_fallback_timestamp"
DEGRADED_ANCHOR = "anchor_sub_second_dropped"
RECONSTRUCTED_AXIS = "reconstructed_timestamp_axis"
UNVERIFIABLE_PROVENANCE = "timestamp_provenance_not_established"

# metadata gaps (reported, not repaired)
GAP_NO_FALLBACK_INDICATOR = "no_explicit_importer_fallback_indicator"
GAP_BEN5K_RAW_BYTES_ONLY = "ben5k_integrity_decidable_only_from_raw_trigger_bytes"
GAP_RECONSTRUCTION_FLAG_INCOMPLETE = "reconstructed_flag_false_when_user_interval_given"
GAP_NO_PROVENANCE_FOR_COMTRADE = "comtrade_has_no_timestamp_provenance"
GAP_EXCEL_RESOLUTION_NOT_RECORDED = "excel_numeric_date_resolution_not_recorded"


@dataclass(frozen=True)
class TimingFacts:
    provider: str                         # "COMTRADE" | "BEN" | "BEN5K" | "CSV" | "EXCEL"
    effective_reference: str              # "absolute" | "time_of_day" | "relative_elapsed"  (the shared effective timing reference)
    interpreted_by_user: bool = False     # a user-assigned UTC offset is in force
    provenance: dict | None = None        # SourceMetadata.preparation_provenance (None for COMTRADE)
    numeric_excel_date: bool = False      # the time column was a numeric Excel date serial (not knowable from metadata today -- see the gap)


@dataclass(frozen=True)
class Assessment:
    eligible: bool
    code: str
    reason: str
    gaps: tuple[str, ...] = ()


def ben5k_trigger_bytes_decode(raw_hex: str) -> tuple[bool, tuple[int, int, int]]:
    """Independent restatement of the BEN trigger-time validity rule: (valid calendar date and clock?, the three base-100 sub-second digits).
    Bytes: YY MM DD hh mm ss h1 h2 h3 with the year offset from 1900."""
    b = bytes.fromhex(raw_hex.replace(" ", ""))
    yy, mo, dy, hh, mi, ss, h1, h2, h3 = b[:9]
    year = 1900 + yy
    days_in_month = [31, 29 if (year % 4 == 0 and (year % 100 != 0 or year % 400 == 0)) else 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31]
    valid = 1 <= mo <= 12 and 1 <= dy <= days_in_month[mo - 1] and hh < 24 and mi < 60 and ss < 60 and 1 <= year <= 9999
    return valid, (h1, h2, h3)


def assess(facts: TimingFacts) -> Assessment:
    if facts.effective_reference not in ("absolute", "time_of_day"):
        return Assessment(False, NOT_A_GROUP_DOMAIN, "an elapsed-only recording stays independent")

    provenance = facts.provenance or {}

    if facts.provider == "BEN5K":
        raw = provenance.get("trigger_timestamp_raw")
        if raw is None:
            return Assessment(False, UNVERIFIABLE_PROVENANCE, "the original BEN5K trigger bytes are not retained", (GAP_NO_FALLBACK_INDICATOR,))
        valid, digits = ben5k_trigger_bytes_decode(raw)
        if not valid:
            return Assessment(False, INVALID_ANCHOR_FALLBACK,
                              "the recorded trigger date is invalid; the importer substituted 1970-01-01, so no timezone interpretation can make it authoritative",
                              (GAP_NO_FALLBACK_INDICATOR, GAP_BEN5K_RAW_BYTES_ONLY))
        if any(d >= 100 for d in digits):
            return Assessment(False, DEGRADED_ANCHOR, "the trigger sub-second digits are undecodable and were dropped silently", (GAP_BEN5K_RAW_BYTES_ONLY,))
        return Assessment(True, ELIGIBLE, "valid recorded trigger; the clock basis is the user's explicit interpretation", (GAP_BEN5K_RAW_BYTES_ONLY,))

    if facts.provider == "BEN":
        codes = {d.get("code") for d in provenance.get("diagnostics", [])}
        if "trigger_fraction_undecodable" in codes:
            return Assessment(False, DEGRADED_ANCHOR, "the trigger sub-second digits are undecodable; only the whole second was kept")
        return Assessment(True, ELIGIBLE, "verified-UTC trigger and a declared sampling rate; sample times derived from them")

    if facts.provider in ("CSV", "EXCEL"):
        if not provenance:
            return Assessment(False, UNVERIFIABLE_PROVENANCE, "no preparation provenance is retained")
        gaps: tuple[str, ...] = (GAP_EXCEL_RESOLUTION_NOT_RECORDED,) if facts.provider == "EXCEL" else ()
        if provenance.get("reconstructed") is True or provenance.get("time_provenance") in ("reconstructed", "index_only"):
            return Assessment(False, RECONSTRUCTED_AXIS, "the sample times were reconstructed, not recorded", gaps)
        family = provenance.get("time_family")
        if family in ("absolute", "partial") and provenance.get("time_interval_seconds") is not None:
            # an interval was supplied to spread repeated stamps; `reconstructed` is False for a user-given interval (a gap in the flag)
            return Assessment(False, RECONSTRUCTED_AXIS, "sample times follow a supplied sampling interval, not the recorded stamps", gaps + (GAP_RECONSTRUCTION_FLAG_INCOMPLETE,))
        return Assessment(True, ELIGIBLE, "native recorded timestamps", gaps)

    if facts.provider == "COMTRADE":
        # timestamps are the DAT's own `ts` field (never reconstructed); no provenance exists to contradict that
        return Assessment(True, ELIGIBLE, "native DAT timestamps and a CFG start", (GAP_NO_PROVENANCE_FOR_COMTRADE,))

    return Assessment(False, UNVERIFIABLE_PROVENANCE, f"unknown provider {facts.provider!r}")

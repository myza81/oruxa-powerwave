"""Table Page Redesign S5a-0 -- timestamp provenance, fallback and eligibility: what the EXISTING metadata can and cannot say.

CHARACTERISATION tests of the current importers and shared authority (read-only: nothing is changed), plus the conservative eligibility
reference (`table_s5_oracle.eligibility`) applied to real `SourceMetadata` produced by the real providers. Where a test records a hazard or a
gap it says so in its name and comment: it pins what IS true today so that S5a-1 designs against facts, and it fails if an importer later
adds the missing indicator (at which point the S5 policy should use it).

SYNTHETIC data only (DEC-222). Neutral names. No owner recording is read.
"""

from __future__ import annotations

import struct
import sys
from dataclasses import replace
from datetime import datetime, timezone
from pathlib import Path

import numpy as np
import pytest

from table_s5_oracle import eligibility, oracle_a
from table_s5_oracle.eligibility import TimingFacts, assess
from table_s5_oracle.production_bridge import write_comtrade

from app.domain.source import ActiveSource
from app.domain.source_timezone import TimeBasis
from app.domain.time_grouping import derive_time_groups
from app.domain.time_reference import TimeReferenceInterpretation, effective_timing_reference, source_timestamp_utc, validate_interpretation
from app.providers.ben import BenProvider
from app.providers.comtrade import ComtradeProvider
from app.services.import_service import _build_source_metadata
from app.services.table_data_service import build_time_info
from app.services.time_axis_interpreters import detect_repeated_timestamp_precision_loss

sys.path.insert(0, str(Path(__file__).parent / "ben"))
from synthetic_ben import SynthBen, SynthValue  # noqa: E402

KL = TimeReferenceInterpretation(offset_minutes=480, assigned_at=datetime(2026, 12, 6, tzinfo=timezone.utc))


def _metadata(record, provenance, source_id="s"):
    return _build_source_metadata(record=record, workspace_id="w", source_id=source_id, original_filenames=("a",), file_size_bytes=1, provenance=provenance)


def _facts(metadata, provider: str, **extra) -> TimingFacts:
    return TimingFacts(provider, effective_timing_reference(metadata), metadata.time_reference_interpretation is not None, metadata.preparation_provenance, **extra)


def _ben_bytes(trigger=(2026, 3, 6, 2, 5, 0, 12, 34, 56), rate_field=1_200_000, pre_trigger=10) -> bytes:
    n = 30
    words = np.zeros((n, 2), dtype=np.uint16)
    spec = SynthBen(record_class="fast", rate_field=rate_field, pre_trigger=pre_trigger, words_per_sample=2,
                    values=[SynthValue(10000, "BAY1 VR", word=1)], digitals=[], samples=words, trigger=trigger)
    return spec.build()[0]


# the minimal BEN5K file the existing API test builds (copied, with the trigger bytes parameterised)
def _ben5k_bytes(trigger9: bytes) -> bytes:
    def analog(name: str) -> bytes:
        b = bytearray(58); b[0] = 0x00; b[1] = 1; struct.pack_into("<H", b, 2, 0x0528); b[4:4 + len(name)] = name.encode(); struct.pack_into("<f", b, 28, 0.01)
        struct.pack_into("<f", b, 36, -100.0); struct.pack_into("<f", b, 40, 100.0); b[53] = 0; b[57] = 0xFF
        return bytes(b)

    def digital(name: str) -> bytes:
        b = bytearray(58); b[0] = 0x01; b[1] = 1; b[3] = 0xFF; b[4:4 + len(name)] = name.encode(); b[57] = 0xFF
        return bytes(b)

    n, words = 20, 40
    header = bytearray(0xDC)
    header[0:4] = b"\x01\x00\x04\x00"
    header[4:12] = b"\x28\xff\x03\x00\x6e\x00\xca\x00"
    header[14:16] = b"\x05\x00"
    struct.pack_into("<H", header, 0x0C, 1234)
    header[0x10:0x10 + 10] = b"SYNTH STN1"
    struct.pack_into("<I", header, 0x54, 5000 * 1000)
    struct.pack_into("<I", header, 0x58, 10)
    struct.pack_into("<I", header, 0x5C, n)
    struct.pack_into("<H", header, 0x60, words)
    header[0x64:0x6D] = trigger9
    struct.pack_into("<I", header, 0x7A, n - 1)
    config = bytes(0xAAE - 0xDC) + bytes(12 * 22) + bytes(4) + analog("SYNTH VR") + digital("SYNTH CB")
    payload = np.zeros((n, words), dtype=">u2")
    payload[:, 0] = 1000
    return bytes(header) + config + payload.tobytes()


VALID_TRIGGER = bytes([126, 10, 16, 18, 3, 14, 53, 54, 0])       # 2026-10-16 18:03:14.xxxxxx
CORRUPT_MONTH = bytes([126, 13, 16, 18, 3, 14, 53, 54, 0])       # month 13: not a calendar date
CORRUPT_DAY = bytes([126, 2, 30, 18, 3, 14, 53, 54, 0])          # 30 February
GENUINE_1970 = bytes([70, 1, 1, 0, 0, 5, 0, 0, 0])               # a REAL 1970-01-01 00:00:05 trigger (not a fallback)


def _load_ben5k(tmp_path: Path, trigger9: bytes, name: str = "b5.ben"):
    path = tmp_path / name
    path.write_bytes(_ben5k_bytes(trigger9))
    record, provenance = BenProvider(ben5k_experimental_enabled=True).load_with_provenance(path)
    return record, provenance, _metadata(record, provenance, source_id=name)


# ---- COMTRADE ----------------------------------------------------------------------------------------------------------------------
class TestComtrade:
    def test_native_dat_timestamps_a_declared_start_and_no_provenance(self, tmp_path):
        spec = oracle_a.ComtradeSpec("cx", "06/03/2026", "10:05:00", "123456789", tuple(range(0, 4000, 200)))
        record, provenance = ComtradeProvider().load_with_provenance(write_comtrade(spec, tmp_path))
        metadata = _metadata(record, provenance)
        assert provenance is None and metadata.preparation_provenance is None                     # GAP: nothing to inspect, nothing contradicts it
        assert metadata.time_basis is None and effective_timing_reference(metadata) == "absolute"  # naive digits -> DEC-121 zone policy
        assessment = assess(_facts(metadata, "COMTRADE"))
        assert assessment.eligible and eligibility.GAP_NO_PROVENANCE_FOR_COMTRADE in assessment.gaps

    def test_an_invalid_start_date_is_rejected_at_import_so_no_fallback_exists(self, tmp_path):
        from app.providers.base import ProviderLoadError
        spec = oracle_a.ComtradeSpec("bad", "31/02/2026", "10:05:00", "", (0, 1000))
        with pytest.raises(ProviderLoadError):
            ComtradeProvider().load_with_provenance(write_comtrade(spec, tmp_path))


# ---- BEN32 SubBen ------------------------------------------------------------------------------------------------------------------
class TestBenSubBen:
    def test_verified_utc_trigger_declared_rate_and_derived_sample_times(self, tmp_path):
        path = tmp_path / "s.ben"
        path.write_bytes(_ben_bytes())
        record, provenance = BenProvider().load_with_provenance(path)
        metadata = _metadata(record, provenance)
        assert metadata.time_basis == TimeBasis.VERIFIED_UTC and effective_timing_reference(metadata) == "absolute"
        assert provenance["time_basis"] == "UTC" and provenance["pre_trigger_samples"] == 10
        assert "trigger_timestamp_raw" not in provenance                                        # only BEN5K keeps the raw bytes
        assessment = assess(_facts(metadata, "BEN"))
        assert assessment.eligible                                                              # derived from authoritative metadata: eligible by the owner's principle

    def test_an_invalid_subben_trigger_date_is_rejected_at_import(self, tmp_path):
        from app.providers.base import ProviderLoadError
        path = tmp_path / "bad.ben"
        path.write_bytes(_ben_bytes(trigger=(2026, 13, 6, 2, 5, 0, 12, 34, 56)))
        with pytest.raises(Exception) as caught:
            BenProvider().load_with_provenance(path)
        assert "valid date" in str(caught.value) or "BenStructureError" in type(caught.value).__name__

    def test_undecodable_subsecond_digits_are_kept_as_a_diagnostic_and_the_whole_second_is_used(self, tmp_path):
        path = tmp_path / "u.ben"
        path.write_bytes(_ben_bytes(trigger=(2026, 3, 6, 2, 5, 0, 12, 200, 56)))               # a base-100 digit of 200
        record, provenance = BenProvider().load_with_provenance(path)
        metadata = _metadata(record, provenance)
        assert [d["code"] for d in provenance["diagnostics"] if d["code"] == "trigger_fraction_undecodable"] == ["trigger_fraction_undecodable"]
        assert metadata.trigger_time.microsecond == 0                                           # the sub-second part is gone from the stored anchor
        assessment = assess(_facts(metadata, "BEN"))
        assert not assessment.eligible and assessment.code == eligibility.DEGRADED_ANCHOR       # the indicator exists, so the policy can use it


# ---- BEN5K and the 1970 fallback -----------------------------------------------------------------------------------------------------
class TestBen5kFallbackTimestamp:
    def test_a_valid_ben5k_trigger_is_unknown_basis_elapsed_only_and_keeps_its_raw_bytes(self, tmp_path):
        record, provenance, metadata = _load_ben5k(tmp_path, VALID_TRIGGER)
        assert metadata.time_basis == TimeBasis.UNKNOWN and effective_timing_reference(metadata) == "relative_elapsed"
        assert provenance["trigger_timestamp_raw"] == VALID_TRIGGER.hex(" ")
        assert source_timestamp_utc(metadata, "start_time") is None                               # unverified digits never become an instant on their own
        assert not assess(_facts(metadata, "BEN5K")).eligible                                    # elapsed-only: independent (P-5)

    @pytest.mark.parametrize("trigger", [CORRUPT_MONTH, CORRUPT_DAY], ids=["month-13", "30-february"])
    def test_a_corrupt_trigger_date_is_replaced_by_1970_with_no_fallback_indicator(self, tmp_path, trigger):
        record, provenance, metadata = _load_ben5k(tmp_path, trigger)
        # the stored anchor is a SENTINEL (1970-01-01 minus the pre-trigger interval), indistinguishable by its fields from a genuine early date
        assert metadata.trigger_time.replace(tzinfo=None) == datetime(1970, 1, 1)
        assert metadata.start_time < datetime(1970, 1, 1)
        assert not any("fallback" in d["code"] or "date" in d["code"] for d in provenance["diagnostics"])      # GAP: no indicator of any kind
        assert provenance["trigger_timestamp_raw"] == trigger.hex(" ")                          # ... but the ORIGINAL bytes survive (BEN5K only)
        assert eligibility.ben5k_trigger_bytes_decode(provenance["trigger_timestamp_raw"])[0] is False

    def test_a_user_utc_offset_turns_the_fallback_into_an_authoritative_absolute_time_hazard(self, tmp_path):
        record, provenance, metadata = _load_ben5k(tmp_path, CORRUPT_MONTH)
        validate_interpretation(metadata, KL)                                                   # accepted: the interface carries an offset only, never a date
        assert set(KL.__dataclass_fields__) == {"offset_minutes", "assigned_at", "provenance"}  # CAPABILITY: no date field, so it cannot correct a date
        interpreted = replace(metadata, time_reference_interpretation=KL, time_reference_revision=1)
        assert effective_timing_reference(interpreted) == "absolute"                            # now an absolute member of the shared grouping ...
        instant = source_timestamp_utc(interpreted, "start_time")
        assert instant == datetime(1969, 12, 31, 15, 59, 59, 998000, tzinfo=timezone.utc)        # ... on a fabricated date (1970-01-01 00:00 +08:00, minus 10 samples at 5 kHz)
        info = build_time_info(ActiveSource(metadata=interpreted, record=record))
        assert info.kind == "absolute" and info.origin_epoch_s == -28_801 and info.origin_frac_ns == 998_000_000                           # the Table treats it as a real instant too
        # two UNRELATED recordings with corrupt dates share the fabricated 1970 interval and are grouped by the authoritative derivation
        other_record, other_prov, other = _load_ben5k(tmp_path, CORRUPT_DAY, "b5b.ben")
        other = replace(other, time_reference_interpretation=KL, time_reference_revision=1)
        groups = derive_time_groups([(m.source_id, effective_timing_reference(m), source_timestamp_utc(m, "start_time"), m.elapsed_start_seconds, m.elapsed_end_seconds)
                                     for m in (interpreted, other)])
        assert len(groups) == 1 and sorted(groups[0].source_ids) == sorted([interpreted.source_id, other.source_id])

    def test_the_conservative_policy_refuses_the_fallback_even_after_interpretation_and_accepts_a_valid_one(self, tmp_path):
        _, _, bad = _load_ben5k(tmp_path, CORRUPT_MONTH)
        _, _, good = _load_ben5k(tmp_path, VALID_TRIGGER, "g.ben")
        bad = replace(bad, time_reference_interpretation=KL)
        good = replace(good, time_reference_interpretation=KL)
        refused, accepted = assess(_facts(bad, "BEN5K")), assess(_facts(good, "BEN5K"))
        assert not refused.eligible and refused.code == eligibility.INVALID_ANCHOR_FALLBACK
        assert eligibility.GAP_NO_FALLBACK_INDICATOR in refused.gaps and eligibility.GAP_BEN5K_RAW_BYTES_ONLY in refused.gaps
        assert accepted.eligible

    def test_a_genuine_1970_trigger_is_not_blacklisted(self, tmp_path):
        _, provenance, metadata = _load_ben5k(tmp_path, GENUINE_1970, "e.ben")
        assert eligibility.ben5k_trigger_bytes_decode(provenance["trigger_timestamp_raw"])[0] is True
        assert metadata.trigger_time.replace(tzinfo=None) == datetime(1970, 1, 1, 0, 0, 5)
        assert assess(_facts(replace(metadata, time_reference_interpretation=KL), "BEN5K")).eligible       # the DATE is not the criterion; its validity is

    def test_the_raw_bytes_are_the_only_evidence_so_the_policy_fails_closed_without_them(self):
        facts = TimingFacts("BEN5K", "absolute", True, {"source_format": "BEN"})
        assert not assess(facts).eligible and assess(facts).code == eligibility.UNVERIFIABLE_PROVENANCE


# ---- CSV / Excel -----------------------------------------------------------------------------------------------------------------------
def _rows(stamps: list[str]) -> list[tuple[int, str]]:
    return [(i + 2, s) for i, s in enumerate(stamps)]


class TestCsvAndExcelTimeProvenance:
    MS = [f"2026-03-06 10:05:00.{ms:03d}" for ms in range(6) for _ in range(5)]            # 5 kHz recorded to the millisecond: runs of five repeats

    def test_repeated_stamps_without_a_user_interval_are_flagged_reconstructed(self):
        result = detect_repeated_timestamp_precision_loss(_rows(self.MS), requested_interval_seconds=None, requested_options={})
        assert result.provenance == "reconstructed" and result.resolved_interval_seconds is not None
        provenance = {"reconstructed": result.provenance == "reconstructed", "time_provenance": result.provenance, "time_family": result.family,
                      "time_interval_seconds": result.resolved_interval_seconds}
        assert not assess(TimingFacts("CSV", "absolute", False, provenance)).eligible

    def test_repeated_stamps_with_a_user_interval_are_NOT_flagged_reconstructed_a_metadata_gap(self):
        result = detect_repeated_timestamp_precision_loss(_rows(self.MS), requested_interval_seconds=0.0002, requested_options={})
        assert result.provenance == "user_specified"                                           # the spreading is applied, yet the provenance says "user_specified"
        provenance = {"reconstructed": result.provenance == "reconstructed", "time_provenance": result.provenance, "time_family": result.family,
                      "time_interval_seconds": result.resolved_interval_seconds}
        assert provenance["reconstructed"] is False                                            # GAP: the conversion service's `reconstructed` flag would be False
        verdict = assess(TimingFacts("CSV", "absolute", False, provenance))
        assert not verdict.eligible and eligibility.GAP_RECONSTRUCTION_FLAG_INCOMPLETE in verdict.gaps       # the interval field closes it

    @pytest.mark.parametrize("provenance, eligible", [
        ({"time_family": "absolute", "time_provenance": "native", "reconstructed": False, "time_interval_seconds": None}, True),
        ({"time_family": "absolute", "time_provenance": "user_specified", "reconstructed": False, "time_interval_seconds": None}, True),   # a chosen date order
        ({"time_family": "partial", "time_provenance": "native", "reconstructed": False, "time_interval_seconds": None}, True),
        ({"time_family": "absolute", "time_provenance": "reconstructed", "reconstructed": True, "time_interval_seconds": 0.0002}, False),
        ({"time_family": "sample_index", "time_provenance": "index_only", "reconstructed": False, "time_interval_seconds": None}, False),
    ])
    def test_the_policy_by_time_provenance(self, provenance, eligible):
        assert assess(TimingFacts("CSV", "absolute", False, provenance)).eligible is eligible

    def test_excel_numeric_date_cells_are_millisecond_resolution_and_nothing_records_it(self):
        verdict = assess(TimingFacts("EXCEL", "absolute", False, {"time_family": "absolute", "time_provenance": "native", "reconstructed": False,
                                                                   "time_interval_seconds": None, "source_format": "excel"}))
        assert verdict.eligible and eligibility.GAP_EXCEL_RESOLUTION_NOT_RECORDED in verdict.gaps       # eligible, with the gap named, not hidden

    def test_a_csv_without_retained_provenance_fails_closed(self):
        assert assess(TimingFacts("CSV", "absolute", False, None)).code == eligibility.UNVERIFIABLE_PROVENANCE

    def test_elapsed_only_recordings_stay_independent(self):
        assert assess(TimingFacts("CSV", "relative_elapsed", False, {})).code == eligibility.NOT_A_GROUP_DOMAIN

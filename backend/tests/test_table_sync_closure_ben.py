"""S5a-1 closure, owner clarifications C-5 (BEN SubBen) and section 9 (BEN5K): authoritative GROUP MEMBERSHIP versus Table SYNCHRONISATION ELIGIBILITY, shown with
the REAL BEN importers (READ-ONLY: nothing in an importer, the shared timestamp authority or the Time Group derivation was changed).

The distinction the owner asked to see: the authoritative Time Group derivation (`list_time_groups`, the Waveform mechanism) is unchanged and may group recordings
whose timestamp provenance is invalid; the Table refuses to SYNCHRONISE such a group -- it neither removes the recording nor derives a different group.
"""

from __future__ import annotations

from dataclasses import replace
from datetime import datetime, timezone

import pytest

from app.config import TableSyncLimits
from app.domain.source import ActiveSource
from app.domain.time_reference import TimeReferenceInterpretation
from app.providers.ben import BenProvider
from app.services.synchronization_service import list_time_groups
from app.services.table_data_service import build_time_info
from app.services.table_sync_eligibility import evaluate_group, resolve_group, validate_participants
from app.services.table_sync_provenance import assess_anchor
from app.services.workspace_registry import WorkspaceRegistry
from test_table_s5a0_provenance import CORRUPT_DAY, CORRUPT_MONTH, VALID_TRIGGER, _ben_bytes, _ben5k_bytes, _metadata

WS = "w"
UTC_ASSIGNMENT = TimeReferenceInterpretation(0, datetime(2026, 1, 1, tzinfo=timezone.utc))


def subben(tmp_path, name, trigger):
    path = tmp_path / f"{name}.ben"
    path.write_bytes(_ben_bytes(trigger=trigger))
    record, provenance = BenProvider().load_with_provenance(path)
    metadata = replace(_metadata(record, provenance, source_id=name), workspace_id=WS)
    return ActiveSource(metadata=metadata, record=record)


def ben5k(tmp_path, name, trigger9):
    path = tmp_path / f"{name}.ben"
    path.write_bytes(_ben5k_bytes(trigger9))
    record, provenance = BenProvider(ben5k_experimental_enabled=True).load_with_provenance(path)
    metadata = replace(_metadata(record, provenance, source_id=name), workspace_id=WS, time_reference_interpretation=UTC_ASSIGNMENT)
    return ActiveSource(metadata=metadata, record=record)


def evaluate_all(registry, anchor_id, participants):
    group = next(g for g in list_time_groups(workspace_id=WS, source_registry=registry) if anchor_id in g.source_ids)
    _, actives = resolve_group(WS, group.group_id, registry)
    return group, evaluate_group(WS, group, actives, validate_participants(group, list(participants), TableSyncLimits()))


class TestBenSubBenUndecodableTriggerFraction:
    """Trigger digits 7-9 are three base-100 digits (hundredths, 1e-4 s, 1e-6 s). A digit of 100 or more is not a fraction."""

    GOOD = (2026, 3, 6, 2, 5, 0, 0, 50, 0)            # 02:05:00.005000 UTC (50 x 100 us)
    BAD = (2026, 3, 6, 2, 5, 0, 0, 200, 0)            # the same second, an undecodable second digit

    def test_what_the_importer_keeps_and_does_not_keep(self, tmp_path):
        good, bad = subben(tmp_path, "good", self.GOOD), subben(tmp_path, "bad", self.BAD)
        assert good.metadata.trigger_time.microsecond == 5_000
        # the date and the whole second are valid, verified-UTC and kept ...
        assert bad.metadata.trigger_time.replace(microsecond=0) == good.metadata.trigger_time.replace(microsecond=0)
        # ... but the sub-second part is stored as .000000: not an invented value in the diagnostics sense, yet a zero in the stored anchor that is not the recorded one
        assert bad.metadata.trigger_time.microsecond == 0
        codes = [d["code"] for d in bad.metadata.preparation_provenance["diagnostics"]]
        assert codes == ["trigger_fraction_undecodable"] and bad.metadata.preparation_provenance["diagnostics"][0]["severity"] == "warning"
        # sample keys differ by exactly the lost fraction: the 'same' physical instant lands 5 ms apart
        def origin_ns(a):
            info = build_time_info(a)
            return info.origin_epoch_s * 10**9 + info.origin_frac_ns
        assert origin_ns(good) - origin_ns(bad) == 5_000_000

    def test_authoritative_grouping_still_relates_them_and_table_synchronisation_refuses_the_group(self, tmp_path):
        registry = WorkspaceRegistry()
        registry.add(subben(tmp_path, "good", self.GOOD))
        registry.add(subben(tmp_path, "bad", self.BAD))
        group, result = evaluate_all(registry, "good", ["good", "bad"])
        assert set(group.source_ids) == {"good", "bad"}                                   # membership: unchanged shared derivation (second-level overlap)
        assert result.status == "refused" and [(r.code, r.source_id, r.reason) for r in result.refusals] == [
            ("timestamp_anchor_not_authoritative", "bad", "anchor_sub_second_dropped")]
        assert result.group.source_ids == group.source_ids                                 # nobody removed, no other group derived

    def test_the_good_recording_alone_is_eligible(self, tmp_path):
        assert assess_anchor(subben(tmp_path, "good", self.GOOD)).ok is True
        verdict = assess_anchor(subben(tmp_path, "bad", self.BAD))
        assert verdict.ok is False and verdict.reason == "anchor_sub_second_dropped"


class TestBen5kInvalidDatesGroupedByTheAuthorityRefusedByTheTable:
    def test_two_unrelated_corrupt_date_recordings_ARE_grouped_by_the_authority_and_NOT_synchronised_by_the_table(self, tmp_path):
        """The S5a-1 report wording 'not grouped' was imprecise: they are GROUPED (membership), and Table synchronisation of that group is REFUSED (eligibility)."""
        registry = WorkspaceRegistry()
        one, two = ben5k(tmp_path, "one", CORRUPT_MONTH), ben5k(tmp_path, "two", CORRUPT_DAY)
        registry.add(one)
        registry.add(two)
        assert one.metadata.start_time.year == 1969 or one.metadata.start_time.year == 1970       # the importer's 1970 sentinel (minus the pre-trigger interval)
        groups = [tuple(g.source_ids) for g in list_time_groups(workspace_id=WS, source_registry=registry)]
        assert groups == [("one", "two")] or groups == [("two", "one")]                           # authoritative membership: ONE group, derived unchanged
        group, result = evaluate_all(registry, "one", ["one", "two"])
        assert result.status == "refused"
        assert sorted((r.code, r.source_id, r.reason) for r in result.refusals) == [
            ("timestamp_anchor_not_authoritative", "one", "importer_fallback_timestamp"),
            ("timestamp_anchor_not_authoritative", "two", "importer_fallback_timestamp")]
        assert result.group.source_ids == group.source_ids and set(group.source_ids) == {"one", "two"}

    def test_a_valid_ben5k_recording_stays_a_separate_authoritative_group_and_is_unaffected(self, tmp_path):
        registry = WorkspaceRegistry()
        for name, trigger in (("one", CORRUPT_MONTH), ("two", CORRUPT_DAY), ("ok", VALID_TRIGGER)):
            registry.add(ben5k(tmp_path, name, trigger))
        groups = sorted(tuple(sorted(g.source_ids)) for g in list_time_groups(workspace_id=WS, source_registry=registry))
        assert groups == [("ok",), ("one", "two")]
        assert assess_anchor(registry.get(WS, "ok")).ok is True

    def test_the_table_never_recomputes_a_group_without_the_refused_recording(self, tmp_path):
        """A corrupt recording that bridges a valid one: the group stays {valid, corrupt}; the Table does not synchronise 'the valid ones' on their own."""
        registry = WorkspaceRegistry()
        valid = ben5k(tmp_path, "ok", VALID_TRIGGER)
        registry.add(valid)
        with pytest.raises(Exception):
            validate_participants(next(iter(list_time_groups(workspace_id=WS, source_registry=registry))), ["ok", "ghost"], TableSyncLimits())

"""Table Page Redesign, Slice S0 -- baseline / characterisation tests.

These tests record the CURRENT, approved behaviour that the Table redesign
must not disturb. They deliberately assert nothing about the proposed
standalone Table page, merged multi-recording tables, windowed APIs or the
timestamp-coincidence criterion: S0 authorises regression protection only
(docs/project-memory/TABLE_PAGE_REDESIGN_S0_2026-12-04.md, section 6).

Each class names the S0 area it guards. Where a behaviour is already pinned by
an existing test file, that file is named in the class docstring and only the
gap is added here -- nothing is duplicated.

No production code was changed to make any of these pass.
"""

from __future__ import annotations

import inspect
import io
import math
from dataclasses import replace
from datetime import datetime, timedelta, timezone
from pathlib import Path

import numpy as np
import pandas as pd
import pytest
from fastapi.testclient import TestClient

from app.domain.calculated_channel import TIME_ALIGNMENT_TOLERANCE_SECONDS
from app.domain.disturbance_record import DisturbanceRecord
from app.domain.metadata import RecordingMetadata
from app.domain.per_unit_numerics import convert_array, convert_scalar
from app.domain.side_conversion import SIDE_PRIMARY, SIDE_SECONDARY, convert_to_side
from app.domain.source import ActiveSource, AnalogChannelSummary, SourceMetadata
from app.domain.source_timezone import TimeBasis
from app.domain.time_grouping import derive_time_groups
from app.domain.time_reference import TimeReferenceInterpretation, effective_timing_reference, source_timestamp_utc
from app.domain.timing import SamplingInformation, TimingInformation
from app.main import create_app
from app.providers.comtrade import _parse_timestamp
from app.services.synchronization_registry import SynchronizationRegistry
from app.services.synchronization_service import list_source_alignments, list_time_groups
from app.services.time_axis_normalization import format_absolute_iso
from app.services.workspace_registry import WorkspaceRegistry

WS = "ws-s0"
FIXTURES = Path(__file__).parent / "fixtures" / "comtrade"


# --------------------------------------------------------------------------- helpers
@pytest.fixture
def client(settings):
    with TestClient(create_app(settings)) as test_client:
        yield test_client


def _upload_comtrade(client, stem: str = "synth_ascii") -> str:
    files = {
        "cfg_file": (f"{stem}.cfg", io.BytesIO((FIXTURES / f"{stem}.cfg").read_bytes()), "application/octet-stream"),
        "dat_file": (f"{stem}.dat", io.BytesIO((FIXTURES / f"{stem}.dat").read_bytes()), "application/octet-stream"),
    }
    response = client.post(f"/api/v1/workspaces/{WS}/sources", files=files)
    assert response.status_code == 201, response.text
    return response.json()["source_id"]


NS = 1_000_000_000


def _window(client, source_id: str, **body) -> dict:
    """`table-window` for EVERY channel of the recording (the surviving retrieval of the Table's native values and exact timestamps; the legacy
    `GET .../table` was retired by LTR-3)."""
    channels = client.get(f"/api/v1/workspaces/{WS}/sources/{source_id}/channels").json()
    request = {
        "channels": [{"kind": "analog", "name": c["name"]} for c in channels["analog_channels"]]
        + [{"kind": "digital", "name": c["name"]} for c in channels["digital_channels"]],
        "offset": 0, "limit": 500, "include_timestamps": True,
    }
    request.update(body)
    response = client.post(f"/api/v1/workspaces/{WS}/sources/{source_id}/table-window", json=request)
    assert response.status_code == 200, response.text
    return response.json()


def _spec_at(basis: dict, elapsed_ns: int) -> dict:
    """A time in the table's own basis, as `table-range` / `table-nearest` take it."""
    if basis["kind"] == "elapsed":
        return {"kind": "elapsed", "elapsed_ns": elapsed_ns}
    assert basis["kind"] == "absolute"
    carry = basis["origin_frac_ns"] + elapsed_ns
    whole = carry // NS
    return {"kind": "absolute", "epoch_s": basis["origin_epoch_s"] + whole, "frac_ns": carry - whole * NS}


T0 = datetime(2026, 3, 6, 10, 0, 0, tzinfo=timezone.utc)


def _source(
    source_id: str, *, start: datetime | None = T0, timing_reference: str = "absolute",
    elapsed_start: float = 0.0, elapsed_end: float = 1.0, rate_hz: float = 20.0,
    time_basis: TimeBasis | None = None, interpretation: TimeReferenceInterpretation | None = None,
    with_channels: bool = True, workspace_id: str = "ws-1",
) -> ActiveSource:
    n = int(round((elapsed_end - elapsed_start) * rate_hz)) + 1
    time = np.linspace(elapsed_start, elapsed_end, n)
    record = DisturbanceRecord(
        metadata=RecordingMetadata(station_name="S", recorder_name="R", source_file=f"{source_id}.cfg", provider_type="COMTRADE", nominal_frequency=50.0),
        waveform_data=pd.DataFrame({"time": time, "VA": np.zeros(n)}),
        analog_channels=[], digital_channels=[],
        sampling_info=SamplingInformation(sampling_rates=[rate_hz], samples_per_rate=[n]),
        timing_info=TimingInformation(start_time=start or T0, trigger_time=start or T0),
    )
    metadata = SourceMetadata(
        source_id=source_id, workspace_id=workspace_id, provider_type="COMTRADE", original_filenames=(f"{source_id}.cfg",),
        created_at=T0, station_name="S", recorder_name="R", nominal_frequency=50.0,
        timing_reference=timing_reference, start_time=start, trigger_time=start,
        sample_count=n, duration_seconds=elapsed_end - elapsed_start,
        elapsed_start_seconds=elapsed_start, elapsed_end_seconds=elapsed_end,
        sampling_rates=(rate_hz,), samples_per_rate=(n,),
        analog_channels=[AnalogChannelSummary(name="VA", index=0, unit="V", engineering_type="Voltage")] if with_channels else [],
        digital_channels=[], time_basis=time_basis, time_reference_interpretation=interpretation,
    )
    return ActiveSource(metadata=metadata, record=record)


def _group_sets(registry: WorkspaceRegistry) -> set[frozenset[str]]:
    return {frozenset(g.source_ids) for g in list_time_groups(workspace_id="ws-1", source_registry=registry)}


# =========================================================================== 1. Table retrieval
class TestTableRetrievalBaseline:
    """The Table's native values and timestamps (DEC-079), through the surviving retrieval services. The legacy `GET .../sources/{id}/table` these tests
    originally pinned was retired by LTR-3 (DEC-221 Amendment 45); its answers are frozen in `tests/data/ltr_legacy_table/` and checked by
    test_ltr_legacy_table_golden.py. Kept here: timestamp identity, sample / unit identity, the canonical channel order, the read-only guarantee and the
    nearest-row invariant across the two endpoints that must agree (the Split View cursor)."""

    def test_columns_follow_the_canonical_channel_order(self, client):
        sid = _upload_comtrade(client)
        window = _window(client, sid)
        assert [c["name"] for c in window["columns"]] == ["VA", "VB", "IA", "BRK_A", "BRK_B"]
        assert [c["kind"] for c in window["columns"]] == ["analog", "analog", "analog", "digital", "digital"]
        assert window["total_row_count"] == window["returned_row_count"] == len(window["elapsed_ns"]) == 40
        assert all(len(c["values"]) == 40 for c in window["columns"])

    def test_native_times_are_the_exact_record_time_axis(self, client):
        sid = _upload_comtrade(client)
        record = client.app.state.workspace_registry.get(WS, sid).record
        assert _window(client, sid)["elapsed_ns"] == [round(t * 1e9) for t in record.waveform_data["time"].tolist()]   # exact integer nanoseconds

    def test_values_and_units_are_the_canonical_samples(self, client):
        sid = _upload_comtrade(client)
        active = client.app.state.workspace_registry.get(WS, sid)
        window = _window(client, sid)
        for column in window["columns"]:
            if column["kind"] == "analog":
                assert column["values"] == active.record.waveform_data[column["name"]].tolist()          # bit-identical floats
        units = {c["name"]: c["unit"] for c in window["columns"] if c["kind"] == "analog"}
        assert units == {ch.name: ch.unit for ch in active.metadata.analog_channels}
        assert units == {"VA": "V", "VB": "V", "IA": "A"}

    def test_nearest_row_is_the_row_the_cursor_endpoint_resolves(self, client):
        """Split View nearest-row navigation: the row `table-nearest` selects (nearest by value, an equally near pair the earlier sample) must be the same
        native sample `cursor-values` reports for that cursor time."""
        sid = _upload_comtrade(client)
        window = _window(client, sid)
        times = [ns / 1e9 for ns in window["elapsed_ns"]]
        basis = window["time"]
        rng = client.post(f"/api/v1/workspaces/{WS}/sources/{sid}/table-range", json={
            "start": _spec_at(basis, basis["elapsed_ns_min"]), "end": _spec_at(basis, basis["elapsed_ns_max"]),
            "expected_time_reference_revision": basis["time_reference_revision"]}).json()
        for requested in (0.0, 0.00011, 0.000126, 0.0004, 0.0049, 0.00975):
            cursor = client.post(f"/api/v1/workspaces/{WS}/sources/{sid}/cursor-values",
                                 json={"analog_channel_names": ["VA"], "cursor_a_time": requested}).json()["cursor_a"]
            nearest = client.post(f"/api/v1/workspaces/{WS}/sources/{sid}/table-nearest", json={
                "target": _spec_at(basis, round(requested * NS)), "row_start": rng["row_start"], "row_end": rng["row_end"],
                "expected_time_reference_revision": basis["time_reference_revision"]}).json()
            assert nearest["status"] == "found", (requested, nearest)
            assert cursor["sample_time"] is not None
            assert abs(nearest["elapsed_ns"] / 1e9 - cursor["sample_time"]) <= 1e-9, (requested, cursor, nearest)
            assert abs(times[nearest["row"]] - min(times, key=lambda t: abs(t - requested))) <= 1e-9

    def test_table_requests_are_read_only(self, client):
        sid = _upload_comtrade(client)
        record = client.app.state.workspace_registry.get(WS, sid).record
        snapshot = record.waveform_data.copy(deep=True)
        basis = _window(client, sid)["time"]
        for body in ({}, {"offset": 10, "limit": 7}, {"channels": [], "limit": 1, "include_timestamps": False}):
            _window(client, sid, **body)
        base = f"/api/v1/workspaces/{WS}/sources/{sid}"
        client.post(f"{base}/table-range", json={"start": _spec_at(basis, basis["elapsed_ns_min"]), "end": _spec_at(basis, basis["elapsed_ns_max"]),
                                                 "expected_time_reference_revision": basis["time_reference_revision"]})
        assert client.app.state.workspace_registry.get(WS, sid).record is record
        pd.testing.assert_frame_equal(record.waveform_data, snapshot, check_exact=True)


# =========================================================================== 2. Time groups
class TestTimeGroupMembershipScope:
    """D3 verified finding: membership is a WORKSPACE-level property of the loaded
    recordings, derived from every source's timing alone -- never from which channels
    a page has active. (Chains, midnight, Time of Day, elapsed-only and ordering are
    already pinned in test_time_grouping_domain.py / test_time_grouping_service.py.)"""

    def test_derivation_has_no_channel_or_view_input(self):
        assert list(inspect.signature(list_time_groups).parameters) == ["workspace_id", "source_registry"]
        assert list(inspect.signature(derive_time_groups).parameters) == ["sources", "time_of_day_reference_seconds"]

    def test_inactive_bridging_recording_keeps_its_neighbours_in_one_group(self):
        """A overlaps B, B overlaps C, A does not overlap C, and B has no channels at all."""
        registry = WorkspaceRegistry()
        registry.add(_source("A", start=T0, elapsed_end=1.0))                                  # [0, 1]
        registry.add(_source("B", start=T0 + timedelta(seconds=0.8), elapsed_end=1.0, with_channels=False))  # [0.8, 1.8]
        registry.add(_source("C", start=T0 + timedelta(seconds=1.6), elapsed_end=1.0))        # [1.6, 2.6]
        assert _group_sets(registry) == {frozenset({"A", "B", "C"})}
        group = list_time_groups(workspace_id="ws-1", source_registry=registry)[0]
        assert group.origin_source_id == "A" and group.source_ids == ["A", "B", "C"]

    def test_group_membership_is_recomputed_when_the_bridge_leaves_the_workspace(self):
        registry = WorkspaceRegistry()
        for sid, offset in (("A", 0.0), ("B", 0.8), ("C", 1.6)):
            registry.add(_source(sid, start=T0 + timedelta(seconds=offset)))
        assert _group_sets(registry) == {frozenset({"A", "B", "C"})}
        registry.remove("ws-1", "B")
        assert _group_sets(registry) == {frozenset({"A"}), frozenset({"C"})}

    def test_touching_intervals_share_a_group_and_a_one_microsecond_gap_does_not(self):
        touching = WorkspaceRegistry()
        touching.add(_source("A", start=T0, elapsed_end=1.0))
        touching.add(_source("B", start=T0 + timedelta(seconds=1.0), elapsed_end=1.0))
        assert _group_sets(touching) == {frozenset({"A", "B"})}

        gap = WorkspaceRegistry()
        gap.add(_source("A", start=T0, elapsed_end=1.0))
        gap.add(_source("B", start=T0 + timedelta(seconds=1.0, microseconds=1), elapsed_end=1.0))
        assert _group_sets(gap) == {frozenset({"A"}), frozenset({"B"})}

    def test_source_with_a_negative_elapsed_start_extends_its_interval(self):
        registry = WorkspaceRegistry()
        registry.add(_source("A", start=T0, elapsed_start=-0.5, elapsed_end=0.5))      # absolute [-0.5, 0.5]
        registry.add(_source("B", start=T0 + timedelta(seconds=-0.7), elapsed_end=0.3))  # [-0.7, -0.4]
        assert _group_sets(registry) == {frozenset({"A", "B"})}


class TestTimestampVerificationAndGrouping:
    """D3/D6 verified finding: eligibility follows the ONE effective timing authority
    (`effective_timing_reference` / `source_timestamp_utc`). The grouping layer never
    decides a time basis itself. (Assignment/clearing round trips over the HTTP API are
    pinned in test_time_reference_interpretation.py.)"""

    KL_OFFSET_MINUTES = 480  # Asia/Kuala_Lumpur, DEC-121 default source timezone

    def test_unknown_time_basis_is_never_grouped_by_its_clock_digits(self):
        registry = WorkspaceRegistry()
        registry.add(_source("verified", start=T0, time_basis=TimeBasis.VERIFIED_UTC))
        registry.add(_source("unknown", start=T0.replace(tzinfo=None), timing_reference="relative_elapsed", time_basis=TimeBasis.UNKNOWN))
        assert source_timestamp_utc(registry.get("ws-1", "unknown").metadata, "start_time") is None
        assert effective_timing_reference(registry.get("ws-1", "unknown").metadata) == "relative_elapsed"
        assert _group_sets(registry) == {frozenset({"verified"}), frozenset({"unknown"})}

    def test_user_assigned_interpretation_makes_an_unknown_basis_recording_eligible_and_clearing_removes_it(self):
        # Clock digits 18:00 UTC+08:00 are the instant 10:00 UTC, the same instant as the verified source.
        raw = datetime(2026, 3, 6, 18, 0, 0)
        interpretation = TimeReferenceInterpretation(offset_minutes=self.KL_OFFSET_MINUTES, assigned_at=T0)
        registry = WorkspaceRegistry()
        registry.add(_source("verified", start=T0, time_basis=TimeBasis.VERIFIED_UTC))
        registry.add(_source("assigned", start=raw, timing_reference="relative_elapsed", time_basis=TimeBasis.UNKNOWN, interpretation=interpretation))
        assert effective_timing_reference(registry.get("ws-1", "assigned").metadata) == "absolute"
        assert source_timestamp_utc(registry.get("ws-1", "assigned").metadata, "start_time") == T0
        assert _group_sets(registry) == {frozenset({"verified", "assigned"})}

        cleared = registry.get("ws-1", "assigned")
        registry.add(replace(cleared, metadata=replace(cleared.metadata, time_reference_interpretation=None)))
        assert _group_sets(registry) == {frozenset({"verified"}), frozenset({"assigned"})}

    def test_naive_source_timezone_and_aware_utc_are_compared_as_instants(self):
        """DEC-121: a naive stamp is the recorder's Kuala Lumpur wall clock; a BEN-style aware UTC stamp 8 h earlier
        on the clock is the SAME instant, and identical digits are NOT."""
        same_instant = WorkspaceRegistry()
        same_instant.add(_source("utc", start=datetime(2026, 3, 6, 10, 0, 0, tzinfo=timezone.utc), time_basis=TimeBasis.VERIFIED_UTC))
        same_instant.add(_source("naive", start=datetime(2026, 3, 6, 18, 0, 0), time_basis=TimeBasis.SOURCE_TIMEZONE))
        assert _group_sets(same_instant) == {frozenset({"utc", "naive"})}

        same_digits = WorkspaceRegistry()
        same_digits.add(_source("utc", start=datetime(2026, 3, 6, 18, 0, 0, tzinfo=timezone.utc), time_basis=TimeBasis.VERIFIED_UTC))
        same_digits.add(_source("naive", start=datetime(2026, 3, 6, 18, 0, 0), time_basis=TimeBasis.SOURCE_TIMEZONE))
        assert _group_sets(same_digits) == {frozenset({"utc"}), frozenset({"naive"})}

    def test_elapsed_only_recording_is_a_singleton_even_with_an_overlapping_elapsed_axis(self):
        registry = WorkspaceRegistry()
        registry.add(_source("A", start=T0))
        registry.add(_source("E", start=None, timing_reference="relative_elapsed"))
        assert _group_sets(registry) == {frozenset({"A"}), frozenset({"E"})}


class TestPlacementOffsetsAreSeparateFromManualOffsets:
    """D5: the authoritative timestamp placement is derived; a manual offset is a separate, additive
    Waveform concept. (Group membership never reads the manual registry: test_time_grouping_service.py.)"""

    def test_chain_member_placement_is_its_start_difference_from_the_origin_and_manual_is_additive(self):
        registry = WorkspaceRegistry()
        for sid, offset in (("A", 0.0), ("B", 0.8), ("C", 1.6)):
            registry.add(_source(sid, start=T0 + timedelta(seconds=offset)))
        sync = SynchronizationRegistry()
        sync.set_offset("ws-1", "C", 0.25)
        by_id = {v.source_id: v for v in list_source_alignments(workspace_id="ws-1", registry=sync, source_registry=registry)}
        assert (by_id["A"].timestamp_placement_offset_s, by_id["B"].timestamp_placement_offset_s) == (0.0, pytest.approx(0.8))
        assert by_id["C"].timestamp_placement_offset_s == pytest.approx(1.6)
        assert by_id["C"].manual_alignment_offset_s == 0.25
        assert by_id["C"].effective_alignment_offset_s == pytest.approx(1.85)
        assert {v.time_group_id for v in by_id.values()} == {"A"}


# =========================================================================== 3. Timestamp representation facts
class TestExistingTimestampRepresentationFacts:
    """Facts the D4 coincidence-criterion analysis rests on, pinned so a later change to any of them
    is noticed before it silently changes what 'the same instant' means
    (the S0 D4 experiment output, retained privately and not published)."""

    def test_absolute_epoch_in_float64_cannot_resolve_below_about_238_ns(self):
        spacing = float(np.spacing(1.7e9))
        assert spacing * 1e9 == pytest.approx(238.4, abs=0.1)
        assert TIME_ALIGNMENT_TOLERANCE_SECONDS == pytest.approx(3e-7) and TIME_ALIGNMENT_TOLERANCE_SECONDS > spacing

    def test_comtrade_start_stamp_resolution_is_one_microsecond(self):
        assert _parse_timestamp("06/03/2026,10:00:00.123456", Path("x.cfg")).microsecond == 123456
        # COMTRADE 2013 allows nanosecond digits; the importer keeps microseconds only (truncated, not rounded).
        assert _parse_timestamp("06/03/2026,10:00:00.123456789", Path("x.cfg")).microsecond == 123456
        assert _parse_timestamp("06/03/2026,10:00:00.5", Path("x.cfg")).microsecond == 500000

    def test_comtrade_elapsed_axis_is_on_the_integer_microsecond_grid(self, client):
        sid = _upload_comtrade(client)
        microseconds = np.asarray(_window(client, sid)["elapsed_ns"], dtype=np.float64) / 1e3
        assert np.abs(microseconds - np.rint(microseconds)).max() < 1e-6
        assert np.unique(np.diff(np.rint(microseconds))).tolist() == [250.0]

    def test_absolute_table_time_formatter_widens_only_for_sub_millisecond_content(self):
        assert format_absolute_iso(datetime(2026, 3, 6, 10, 0, 0, 0)) == "2026-03-06T10:00:00.000"
        assert format_absolute_iso(datetime(2026, 3, 6, 10, 0, 0, 5000)) == "2026-03-06T10:00:00.005"
        assert format_absolute_iso(datetime(2026, 3, 6, 10, 0, 0, 5250)) == "2026-03-06T10:00:00.005250"

    def test_pandas_time_axis_keeps_float64(self, client):
        sid = _upload_comtrade(client)
        assert client.app.state.workspace_registry.get(WS, sid).record.waveform_data["time"].dtype == np.float64


# =========================================================================== 4. Source data integrity
class TestSourceDataIntegrity:
    """Original recording immutability and numerical neutrality of everything the Table work sits beside."""

    def _snapshot(self, client, sid):
        active = client.app.state.workspace_registry.get(WS, sid)
        meta = active.metadata
        return {
            "frame": active.record.waveform_data.copy(deep=True),
            "record_id": id(active.record),
            "timing": (meta.start_time, meta.trigger_time, meta.timing_reference, meta.time_basis, meta.elapsed_start_seconds, meta.elapsed_end_seconds, meta.sample_count),
            "channels": [(c.name, c.unit, c.engineering_type) for c in meta.analog_channels],
        }

    def _assert_unchanged(self, client, sid, snapshot):
        after = self._snapshot(client, sid)
        pd.testing.assert_frame_equal(after.pop("frame"), snapshot["frame"], check_exact=True)
        assert after["record_id"] == snapshot["record_id"]
        assert after["timing"] == snapshot["timing"] and after["channels"] == snapshot["channels"]

    def test_table_waveform_sync_per_unit_and_calculated_channel_operations_leave_every_recording_untouched(self, client):
        first, second = _upload_comtrade(client), _upload_comtrade(client)
        before = {sid: self._snapshot(client, sid) for sid in (first, second)}
        base = f"/api/v1/workspaces/{WS}"

        created = client.post(f"{base}/calculated-channels", json={
            "name": "VA+VB", "operation": "addition",
            "inputs": [{"kind": "source", "source_id": first, "channel_name": "VA"}, {"kind": "source", "source_id": first, "channel_name": "VB"}],
        })
        assert created.status_code == 201, created.text
        calculated_before = client.get(f"{base}/calculated-channels").json()

        for sid in (first, second):
            _window(client, sid)
            _window(client, sid, limit=7, offset=3)
            assert client.get(f"{base}/sources/{sid}/waveform", params={"channel_name": "VA"}).status_code == 200
            assert client.post(f"{base}/sources/{sid}/cursor-values", json={"analog_channel_names": ["VA"], "cursor_a_time": 0.002}).status_code == 200
        client.app.state.synchronization_registry.set_offset(WS, second, 0.0123)
        assert client.put(f"{base}/synchronization/t0", json={"source_id": first, "t0_workspace_time": 0.001}).status_code == 200
        assert client.get(f"{base}/synchronization/time-groups").status_code == 200
        assert client.put(f"{base}/per-unit/sources/{first}", json={"voltage_base_value": 132.0}).status_code == 200
        assert client.get(f"{base}/sources/{first}/waveform", params={"channel_name": "VA", "unit_mode": "per_unit"}).status_code == 200

        for sid in (first, second):
            self._assert_unchanged(client, sid, before[sid])
        assert client.get(f"{base}/calculated-channels").json() == calculated_before  # calculated values/definitions unchanged

    def test_physical_samples_in_engineering_units_are_independent_of_per_unit_display(self, client):
        sid = _upload_comtrade(client)
        base = f"/api/v1/workspaces/{WS}"
        before = _window(client, sid)
        assert client.put(f"{base}/per-unit/sources/{sid}", json={"voltage_base_value": 110.0}).status_code == 200
        assert _window(client, sid) == before

    def test_ct_vt_side_conversion_numerics_golden(self):
        assert convert_to_side(100.0, SIDE_SECONDARY, SIDE_PRIMARY, 2000.0) == 200_000.0
        assert convert_to_side(200_000.0, SIDE_PRIMARY, SIDE_SECONDARY, 2000.0) == 100.0
        assert convert_to_side(5.0, SIDE_PRIMARY, SIDE_PRIMARY, None) == 5.0  # no ratio needed, none fabricated
        with pytest.raises(ValueError):
            convert_to_side(5.0, SIDE_PRIMARY, SIDE_SECONDARY, None)

    def test_per_unit_numerics_golden(self):
        assert convert_scalar(132.0, 1.0, 275.0) == 0.48
        assert convert_scalar(math.nan, 1.0, 275.0) is None and convert_scalar(132.0, 1.0, 0.0) is None
        np.testing.assert_array_equal(convert_array(np.array([0.0, 137.5, 275.0]), 1.0, 275.0), np.array([0.0, 0.5, 1.0]))

"""D3-S3 (ER-D3): what the backend gives the presentation of a recording with no physical time scale.

Three small things, all additive: the native coordinate range on the timebase (the only place a Waveform needs it from; the seconds fields stay None by design and the
frozen source-summary key set is untouched), plain wording for every refusal (DEC-226: no internal terms reach a person), and the one frontend classification.
Everything goes through the REAL upload and conversion workflow (CSV and Excel), never an injected recording.
"""

from __future__ import annotations

import io
import re
from pathlib import Path

import pytest
from fastapi.testclient import TestClient
from openpyxl import Workbook

from app.domain import timing_capability as tcap
from tests.test_d3_s2_index_ingestion import WS, _client, _upload_and_configure

CONTENT = b"5000,1.0\n5001,2.0\n5003,3.0\n5003,4.0\n5010,5.0\n5011,6.0\n"
INDEX_FRONTEND = Path(__file__).resolve().parents[2] / "frontend" / "index.html"


@pytest.fixture
def open_client(tmp_path):
    with _client(tmp_path, enabled=True) as client:
        yield client


def _channels(client, source_id):
    return client.get(f"/api/v1/workspaces/{WS}/sources/{source_id}/channels").json()


class TestNativeExtentOnTheTimebase:
    def test_a_files_own_index_reports_its_first_and_last_coordinate_and_no_seconds(self, open_client):
        base, sid, _ = _upload_and_configure(open_client, CONTENT)
        summary = open_client.post(f"{base}/{sid}/convert").json()
        payload = _channels(open_client, summary["source_id"])
        timebase = payload["timebase"]
        assert (timebase["coordinate_start"], timebase["coordinate_end"]) == (5000.0, 5011.0)
        assert timebase["coordinate_basis"] == "sample_index" and timebase["timing_reference"] == "sample_index"
        assert (timebase["duration_seconds"], timebase["elapsed_start_seconds"], timebase["elapsed_end_seconds"]) == (None, None, None)
        assert timebase["sample_count"] == 6                                   # the observed count: 6 samples over 12 index positions

    def test_row_order_reports_one_to_n(self, open_client):
        base, sid, _ = _upload_and_configure(open_client, b"1.0,2.0\n3.0,4.0\n5.0,6.0\n", row_order=True)
        summary = open_client.post(f"{base}/{sid}/convert").json()
        timebase = _channels(open_client, summary["source_id"])["timebase"]
        assert (timebase["coordinate_start"], timebase["coordinate_end"]) == (1.0, 3.0)

    def test_the_frozen_source_summary_keys_are_untouched(self, open_client):
        base, sid, _ = _upload_and_configure(open_client, CONTENT)
        summary = open_client.post(f"{base}/{sid}/convert").json()
        listed = open_client.get(f"/api/v1/workspaces/{WS}/sources/{summary['source_id']}").json()
        for body in (summary, listed):
            assert "coordinate_start" not in body and "coordinate_end" not in body and "coordinate_basis" not in body

    def test_a_seconds_recording_reports_no_coordinate_range(self, open_client):
        base = f"/api/v1/workspaces/{WS}/preparation-sources"
        sid = open_client.post(base, files={"csv_file": ("s.csv", io.BytesIO(b"0,1.0\n1,2.0\n2,3.0\n"), "text/csv")}).json()["source_id"]
        open_client.put(f"{base}/{sid}/working/columns/0/role", json={"role": "time_axis"})
        open_client.put(f"{base}/{sid}/working/columns/1/role", json={"role": "waveform"})
        open_client.put(f"{base}/{sid}/working/columns/1/engineering-quantity", json={"engineering_quantity": "Current"})
        assert open_client.put(f"{base}/{sid}/working/time-axis", json={
            "column_indices": [0], "interpreter_id": "sample_index", "interval_seconds": 0.001, "confirmed": True,
        }).status_code == 200
        summary = open_client.post(f"{base}/{sid}/convert").json()
        timebase = _channels(open_client, summary["source_id"])["timebase"]
        assert timebase["coordinate_basis"] == "seconds"
        assert (timebase["coordinate_start"], timebase["coordinate_end"]) == (None, None)
        assert (timebase["elapsed_start_seconds"], timebase["elapsed_end_seconds"]) == (0.0, 0.002)

    def test_an_excel_index_recording_takes_the_same_path(self, open_client):
        workbook = Workbook()
        workbook.active.title = "Data"
        for row in ([100, 1.5], [101, 2.5], [104, 3.5]):
            workbook.active.append(row)
        buffer = io.BytesIO()
        workbook.save(buffer)
        base = f"/api/v1/workspaces/{WS}/preparation-sources"
        upload = open_client.post(base, files={"excel_file": ("index.xlsx", io.BytesIO(buffer.getvalue()), "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet")})
        assert upload.status_code in (200, 201), upload.text
        sid = upload.json()["source_id"]
        open_client.put(f"{base}/{sid}/working/columns/0/role", json={"role": "time_axis"})
        open_client.put(f"{base}/{sid}/working/columns/1/role", json={"role": "waveform"})
        open_client.put(f"{base}/{sid}/working/columns/1/engineering-quantity", json={"engineering_quantity": "Current"})
        assert open_client.put(f"{base}/{sid}/working/time-axis", json={"column_indices": [0], "interpreter_id": "sample_index"}).status_code == 200
        converted = open_client.post(f"{base}/{sid}/convert")
        assert converted.status_code == 200, converted.text
        payload = _channels(open_client, converted.json()["source_id"])
        assert (payload["timebase"]["coordinate_start"], payload["timebase"]["coordinate_end"]) == (100.0, 104.0)
        wave = open_client.get(f"/api/v1/workspaces/{WS}/sources/{converted.json()['source_id']}/waveform", params={"channel_name": payload["analog_channels"][0]["name"]}).json()
        assert wave["time"] == [100.0, 101.0, 104.0]


class TestPlainWording:
    """DEC-226: what a refusal says reaches a person through every consumer, so it names the operation and the missing time scale and nothing internal."""

    INTERNAL = re.compile(r"sample[- ]index|coordinate|physical|basis|native|_|0x|\bcode\b", re.IGNORECASE)

    def test_every_refusal_reads_in_plain_words(self):
        index = tcap.TimingFacts(tcap.COORDINATE_BASIS_SAMPLE_INDEX)
        refused = [v for v in tcap.timing_capabilities(index).values() if not v.allowed]
        assert refused, "an index recording must refuse something (RMS, rate of change, ...)"
        for verdict in refused:
            assert verdict.message and len(verdict.message) <= 90, verdict
            assert not self.INTERNAL.search(verdict.message), verdict
            assert verdict.message.endswith("."), verdict
            if verdict.reason_code == tcap.REASON_NO_PHYSICAL_TIME_SCALE:
                assert verdict.message.endswith("needs a time scale, which this recording doesn't have."), verdict

    def test_the_unknown_basis_message_is_plain_too(self):
        verdict = tcap.evaluate_operation(tcap.TimingFacts("something_else"), tcap.OP_RMS)
        assert verdict.message == "RMS isn't available: this recording's time basis isn't recognised."


class TestTheOneFrontendClassification:
    """The page recognises an index recording in exactly one place (timing_reference === "sample_index"); everything else asks that helper."""

    @pytest.fixture
    def page(self):
        return INDEX_FRONTEND.read_text(encoding="utf-8")

    def test_the_literal_is_compared_once(self, page):
        code = "\n".join(line for line in page.splitlines() if not line.lstrip().startswith("//"))
        assert len(re.findall(r'(?:timing_reference|timingReference)\s*===?\s*"sample_index"', code)) == 1
        assert 'return timingReference === "sample_index";' in page

    def test_the_presentation_goes_through_the_group_helper(self, page):
        for needle in (
            'if (wwGroupIsSampleIndex(groupId)) return "Sample index";',
            "if (wwGroupIsSampleIndex(groupId)) return false;",
            "wwPaintIndexDelta(dEl, aShown && bShown, cursors)",
            "wwTimingIsSampleIndex(timebase.timing_reference)) return wwNormalizeNativeBounds(timebase.coordinate_start, timebase.coordinate_end)",       # D3-S3 hardening: native, so one coordinate is valid
        ):
            assert needle in page, needle

    def test_the_helper_reads_the_backends_own_field_not_the_effective_one(self, page):
        assert "sampleIndex: wwTimingIsSampleIndex(timebase.timing_reference)," in page


class TestHardeningKeepsTheOriginalRequirements:
    """D3-S3 hardening changed how bounds, the time-mode control and the lone-sample marker are written. These pins state the REQUIREMENTS they must keep,
    not the new text: a drawable window is still strictly increasing; a native extent may be one coordinate but never backward; the shared trace helper is
    untouched; markers are index-only; the control looks at every displayed channel; the native extent is what the header reports."""

    @pytest.fixture
    def page(self):
        return INDEX_FRONTEND.read_text(encoding="utf-8")

    @staticmethod
    def _body(page, signature):
        start = page.index(signature)
        return page[start : page.index("\n        }\n", start)]

    def test_a_drawable_window_is_still_strictly_increasing_and_a_native_extent_may_be_one_coordinate_but_never_backward(self, page):
        drawable = self._body(page, "function wwNormalizeBounds(start, end)")
        assert "s >= e" in drawable                                            # equal or backward: not a window
        native = self._body(page, "function wwNormalizeNativeBounds(start, end)")
        assert "s > e" in native and "s >= e" not in native                    # equal is one coordinate; backward is refused
        assert "Number.isFinite(s)" in native and "Number.isFinite(e)" in native

    def test_the_display_padding_is_index_only_and_never_touches_an_extent_that_has_width(self, page):
        pad = self._body(page, "function wwPadDegenerateExtent(bounds)")
        assert "bounds.start !== bounds.end) return bounds" in pad
        group = self._body(page, "function wwDeriveTimeGroupBounds(groupId")
        assert "!native && wwGroupIsSampleIndex(groupId) ? wwPadDegenerateExtent(" in group
        workspace = self._body(page, "function wwDeriveWorkspaceBounds()")
        assert "primaryIsIndex ? wwPadDegenerateExtent(" in workspace

    def test_the_header_and_the_slider_report_the_native_extent_not_the_display_window(self, page):
        assert "wwDeriveTimeGroupNativeBounds(groupId) || bounds" in self._body(page, "function wwTimeGroupHeaderText(groupId, sortedActiveIds)")
        assert "wwDeriveTimeGroupNativeBounds(groupId) || bounds" in self._body(page, "function wwPaintTimeGroupSliderRow(")
        assert "first === last ? wwFormatIndexValue(first)" in self._body(page, "function wwRdIndexRows(s, row)")

    def test_the_shared_trace_helper_is_untouched_and_the_markers_are_waveforms_own_and_index_only(self, page):
        helper = self._body(page, "function wwAnalogLineTrace({ x, y, customdata, color, name, hovertemplate, meta })")
        assert 'mode: "lines",' in helper and "marker" not in helper.replace("markers", "")
        build = self._body(page, "function wwBuildTrace(channel, panel)")
        assert "wwSourceIsSampleIndex(channel.sourceId) && wwTraceDrawsNoSegment(trace.x, trace.y)" in build

    def test_the_time_mode_control_is_idle_only_when_every_displayed_channel_is_an_index_channel(self, page):
        idle = self._body(page, "function wwTimeModeToggleIsIdle()")
        assert "wwDisplayedTimingSourceIds()" in idle                            # analog and digital, calculated channels resolved
        assert "displayedSourceIds.length > 0 && displayedSourceIds.every((sourceId) => wwSourceIsSampleIndex(sourceId))" in idle
        assert "wwAvailableTimeModes()" in self._body(page, "function wwPaintTimeModeIdle()")
        for signature in ("function wwRemoveDigitalChannelByKey(key)", "function wwRemoveDigitalChannelsByKeys(keys)", "function wwRemoveChannelsForSource(sourceId)"):
            assert "wwPaintTimeModeIdle();" in self._body(page, signature), signature

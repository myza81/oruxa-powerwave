"""D3-S3 Hardening, finding C (independent review): a native index extent of zero width.

A single-sample recording, or one whose every index is equal, has coordinate_start == coordinate_end. The backend must carry that exactly (the native
extent, the real sample count, every sample in file order) and never invent a width, an interval or a rate to make it look like a range; the frontend draws
it in a separate, display-only window (see browser-tests/d3-s3-hardening-degenerate.spec.js). Everything goes through the real preparation and conversion
workflow and the application's own routes.
"""

from __future__ import annotations

import pytest

from tests.test_d3_s2_index_ingestion import WS, _client, _upload_and_configure


@pytest.fixture
def client(tmp_path):
    with _client(tmp_path, enabled=True) as c:
        yield c


def _convert(client, content: bytes, *, row_order=False):
    base, sid, response = _upload_and_configure(client, content, row_order=row_order)
    assert response.status_code == 200, response.text
    converted = client.post(f"{base}/{sid}/convert")
    assert converted.status_code == 200, converted.text
    summary = converted.json()
    source_id = summary["source_id"]
    api = f"/api/v1/workspaces/{WS}/sources/{source_id}"
    channels = client.get(f"{api}/channels").json()
    return api, summary, channels, channels["analog_channels"][0]["name"]


def _cursor(client, api, channel, time):
    body = client.post(f"{api}/cursor-values", json={"cursor_a_time": time, "analog_channel_names": [channel], "digital_channel_names": []}).json()
    return body["cursor_a"]["sample_time"], body["channels"][0]["a_value"]


class TestSingleSample:
    def test_the_native_extent_is_the_one_coordinate_and_the_count_is_one(self, client):
        api, summary, channels, _ = _convert(client, b"5000,1.5\n")
        timebase = channels["timebase"]
        assert (timebase["coordinate_start"], timebase["coordinate_end"]) == (5000.0, 5000.0)
        assert timebase["coordinate_basis"] == "sample_index" and timebase["timing_reference"] == "sample_index"
        assert summary["sample_count"] == 1
        # nothing is invented to give it a width: no duration, no seconds extent, no rate
        assert (timebase["duration_seconds"], timebase["elapsed_start_seconds"], timebase["elapsed_end_seconds"]) == (None, None, None)
        assert timebase["sampling_rates"] == [] and summary["sampling_rates"] == []

    def test_the_sample_is_served_whole_and_a_zero_width_window_at_its_coordinate_returns_it(self, client):
        api, _, _, channel = _convert(client, b"5000,1.5\n")
        full = client.get(f"{api}/waveform", params={"channel_name": channel}).json()
        assert full["time"] == [5000.0] and full["values"] == [1.5]
        at = client.get(f"{api}/waveform", params={"channel_name": channel, "start_time": 5000.0, "end_time": 5000.0}).json()
        assert at["time"] == [5000.0] and at["values"] == [1.5]
        padded = client.get(f"{api}/waveform", params={"channel_name": channel, "start_time": 4999.5, "end_time": 5000.5}).json()   # the frontend's display window
        assert padded["time"] == [5000.0] and padded["values"] == [1.5]
        elsewhere = client.get(f"{api}/waveform", params={"channel_name": channel, "start_time": 5001.0, "end_time": 5002.0}).json()
        assert elsewhere["time"] == [] and elsewhere["values"] == []

    def test_the_cursor_reads_the_sample_at_its_coordinate_and_nothing_extrapolated_elsewhere(self, client):
        api, _, _, channel = _convert(client, b"5000,1.5\n")
        assert _cursor(client, api, channel, 5000.0) == (5000.0, 1.5)
        assert _cursor(client, api, channel, 5000.3) == (None, None)
        assert _cursor(client, api, channel, 4999.7) == (None, None)

    def test_row_order_with_one_row_is_the_coordinate_one(self, client):
        api, summary, channels, channel = _convert(client, b"3.25,9.0\n", row_order=True)
        assert (channels["timebase"]["coordinate_start"], channels["timebase"]["coordinate_end"]) == (1.0, 1.0) and summary["sample_count"] == 1
        assert _cursor(client, api, channel, 1.0)[1] == 3.25


class TestEveryIndexEqual:
    CONTENT = b"7,1.0\n7,2.0\n7,3.0\n"

    def test_the_native_extent_is_one_coordinate_and_every_sample_is_counted(self, client):
        _, summary, channels, _ = _convert(client, self.CONTENT)
        assert (channels["timebase"]["coordinate_start"], channels["timebase"]["coordinate_end"]) == (7.0, 7.0)
        assert summary["sample_count"] == 3                                       # the actual number of samples, not the number of distinct indices
        assert summary["sampling_rates"] == []

    def test_every_sample_is_kept_in_file_order_for_a_window_at_or_around_the_coordinate(self, client):
        api, _, _, channel = _convert(client, self.CONTENT)
        for window in ({}, {"start_time": 7.0, "end_time": 7.0}, {"start_time": 6.5, "end_time": 7.5}):
            body = client.get(f"{api}/waveform", params={"channel_name": channel, **window}).json()
            assert body["time"] == [7.0, 7.0, 7.0] and body["values"] == [1.0, 2.0, 3.0], window

    def test_the_cursor_lookup_is_deterministic_and_resolves_to_a_real_sample(self, client):
        api, _, _, channel = _convert(client, self.CONTENT)
        reads = {_cursor(client, api, channel, 7.0) for _ in range(5)}
        assert len(reads) == 1 and reads.pop()[0] == 7.0                         # the same sample every time, a real one
        assert _cursor(client, api, channel, 7.2) == (None, None)                 # off the coordinate: outside the recording, never extrapolated


class TestOrdinaryExtentsAreUnaffected:
    def test_a_recording_with_width_still_reports_its_range(self, client):
        _, summary, channels, _ = _convert(client, b"10,1.0\n11,2.0\n13,1.5\n")
        assert (channels["timebase"]["coordinate_start"], channels["timebase"]["coordinate_end"]) == (10.0, 13.0) and summary["sample_count"] == 3

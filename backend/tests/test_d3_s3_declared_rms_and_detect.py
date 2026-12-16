"""D3-S3 closing verification: imported engineering quantities stay viewable; only the operations that need a time scale are restricted.

Everything goes through the REAL upload and conversion workflow and the REAL HTTP endpoints. No importer sets a channel's declared form today, so
the declaration (RMS, magnitude) is made on the registered recording the way a future importer would, and only that one attribute is set by the test.
"""

from __future__ import annotations

import pytest

from tests.test_d3_s2_index_ingestion import WS, _client, _upload_and_configure
from tests.test_d3_s3_index_presentation import CONTENT, _channels

ELIGIBILITY = f"/api/v1/workspaces/{WS}/rms-display/eligibility"
NO_SCALE = "RMS needs a time scale, which this recording doesn't have."


@pytest.fixture
def open_client(tmp_path):
    with _client(tmp_path, enabled=True) as client:
        yield client


def _converted(client):
    base, sid, _ = _upload_and_configure(client, CONTENT)
    source_id = client.post(f"{base}/{sid}/convert").json()["source_id"]
    return source_id, _channels(client, source_id)["analog_channels"][0]["name"]


def _eligibility(client, source_id, channel):
    response = client.post(ELIGIBILITY, json={"channels": [{"kind": "source", "source_id": source_id, "channel_name": channel}]})
    assert response.status_code == 200, response.text
    return response.json()["results"][0]


def _declare(client, source_id, channel, form):
    active = client.app.state.workspace_registry.get(WS, source_id)
    analog = next(ch for ch in active.metadata.analog_channels if ch.name == channel)
    analog.waveform_form = form


class TestDeclaredFormOnAnIndexRecording:
    @pytest.mark.parametrize("form, reason", [("rms", "already_rms"), ("magnitude", "already_magnitude")])
    def test_a_declared_rms_or_magnitude_channel_keeps_its_own_reason_and_stays_viewable(self, open_client, form, reason):
        source_id, channel = _converted(open_client)
        _declare(open_client, source_id, channel, form)
        got = _eligibility(open_client, source_id, channel)
        assert (got["eligible"], got["reason_code"]) == (False, reason)
        wave = open_client.get(f"/api/v1/workspaces/{WS}/sources/{source_id}/waveform", params={"channel_name": channel})
        assert wave.status_code == 200
        assert wave.json()["time"] == [5000.0, 5001.0, 5003.0, 5003.0, 5010.0, 5011.0]       # the recorded index and values, unchanged
        assert wave.json()["values"] == [1.0, 2.0, 3.0, 4.0, 5.0, 6.0]

    @pytest.mark.parametrize("form", ["unknown", "instantaneous"])
    def test_an_undeclared_or_instantaneous_channel_needs_a_time_scale_for_a_new_rms(self, open_client, form):
        source_id, channel = _converted(open_client)
        _declare(open_client, source_id, channel, form)
        got = _eligibility(open_client, source_id, channel)
        assert (got["eligible"], got["reason_code"], got["message"]) == (False, "no_physical_time_scale", NO_SCALE)


class TestDetectEvent:
    def test_detect_event_is_refused_in_plain_words_and_the_recording_stays_viewable(self, open_client):
        source_id, channel = _converted(open_client)
        refused = open_client.post(f"/api/v1/workspaces/{WS}/synchronization/detect-event",
                                   json={"source_id": source_id, "channel_name": channel, "sensitivity": "normal"})
        assert refused.status_code == 400
        assert refused.json()["detail"]["message"] == "Event detection needs a time scale, which this recording doesn't have."
        assert open_client.get(f"/api/v1/workspaces/{WS}/sources/{source_id}/waveform", params={"channel_name": channel}).status_code == 200

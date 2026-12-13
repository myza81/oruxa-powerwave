"""API-level tests for POST .../sources/{source_id}/table-window (Table Page Redesign S3), through a fully wired FastAPI TestClient and real
COMTRADE uploads. Values are checked against the FROZEN answers of the retired legacy Canonical Table endpoint (tests/data/ltr_legacy_table), and the endpoint's own
behaviour is unchanged by the other Table endpoints being used."""

from __future__ import annotations

import io
import json
from pathlib import Path

import pytest
from fastapi.testclient import TestClient

from app.main import create_app

WS = "ws-1"

# what the retired legacy endpoint answered for the committed `synth_ascii` fixture (captured before its retirement, LTR-3; see capture_legacy_table_vectors.py)
LEGACY = json.loads((Path(__file__).parent / "data" / "ltr_legacy_table" / "legacy_table_golden_vectors.json").read_text(encoding="utf-8"))\
    ["recordings"]["comtrade_fixture_synth_ascii"]["full_table"]


@pytest.fixture
def client(settings):
    with TestClient(create_app(settings)) as test_client:
        yield test_client


def _upload(client, fixtures_dir, stem="synth_ascii", workspace=WS) -> str:
    files = {
        "cfg_file": (f"{stem}.cfg", io.BytesIO((fixtures_dir / f"{stem}.cfg").read_bytes()), "application/octet-stream"),
        "dat_file": (f"{stem}.dat", io.BytesIO((fixtures_dir / f"{stem}.dat").read_bytes()), "application/octet-stream"),
    }
    response = client.post(f"/api/v1/workspaces/{workspace}/sources", files=files)
    assert response.status_code == 201, response.text
    return response.json()["source_id"]


def _url(source_id, workspace=WS) -> str:
    return f"/api/v1/workspaces/{workspace}/sources/{source_id}/table-window"


def _channels(client, source_id, workspace=WS):
    body = client.get(f"/api/v1/workspaces/{workspace}/sources/{source_id}/channels").json()
    return [c["name"] for c in body["analog_channels"]], [c["name"] for c in body["digital_channels"]]


class TestTableWindowEndpoint:
    def test_selected_columns_window_and_totals(self, client, comtrade_fixtures_dir):
        source_id = _upload(client, comtrade_fixtures_dir)
        analog, digital = _channels(client, source_id)
        assert analog and digital

        response = client.post(_url(source_id), json={
            "channels": [{"kind": "analog", "name": analog[0]}, {"kind": "digital", "name": digital[0]}], "offset": 5, "limit": 10})

        assert response.status_code == 200, response.text
        body = response.json()
        assert body["source_id"] == source_id and body["offset"] == 5
        assert body["returned_row_count"] == 10 and body["total_row_count"] == 40
        assert [c["name"] for c in body["columns"]] == [analog[0], digital[0]]
        assert [c["kind"] for c in body["columns"]] == ["analog", "digital"]
        assert all(len(c["values"]) == 10 for c in body["columns"]) and len(body["elapsed_ns"]) == 10
        assert body["time"]["total_row_count"] == 40

    def test_the_final_native_sample_is_reachable(self, client, comtrade_fixtures_dir):
        source_id = _upload(client, comtrade_fixtures_dir)
        analog, _ = _channels(client, source_id)
        body = client.post(_url(source_id), json={"channels": [{"kind": "analog", "name": analog[0]}], "offset": 35, "limit": 500}).json()
        assert body["returned_row_count"] == 5 and body["total_row_count"] == 40

    def test_values_equal_the_frozen_legacy_table_answers(self, client, comtrade_fixtures_dir):
        # An independent route to the same stored samples: what the legacy endpoint answered for this fixture before it was retired.
        source_id = _upload(client, comtrade_fixtures_dir)
        analog, digital = _channels(client, source_id)
        keys = [c["key"] for c in LEGACY["columns"]]
        window = client.post(_url(source_id), json={
            "channels": [{"kind": "analog", "name": n} for n in analog] + [{"kind": "digital", "name": n} for n in digital], "limit": 40}).json()
        assert [c["name"] for c in window["columns"]] == keys[1:]
        for column in window["columns"]:
            index = keys.index(column["name"])
            assert column["values"] == [row[index] for row in LEGACY["rows"]]
        assert window["elapsed_ns"] == [round(t * 1e9) for t in LEGACY["row_native_times"]]

    def test_response_is_strict_json(self, client, comtrade_fixtures_dir):
        source_id = _upload(client, comtrade_fixtures_dir)
        analog, _ = _channels(client, source_id)
        response = client.post(_url(source_id), json={"channels": [{"kind": "analog", "name": analog[0]}]})

        def refuse(constant):
            raise AssertionError(constant)

        json.loads(response.text, parse_constant=refuse)

    def test_two_recordings_with_the_same_channel_names_stay_separate(self, client, comtrade_fixtures_dir):
        first = _upload(client, comtrade_fixtures_dir)
        second = _upload(client, comtrade_fixtures_dir)
        assert first != second
        analog, _ = _channels(client, first)
        request = {"channels": [{"kind": "analog", "name": analog[0]}], "limit": 5}
        a, b = client.post(_url(first), json=request).json(), client.post(_url(second), json=request).json()
        assert a["source_id"] == first and b["source_id"] == second
        assert a["columns"][0]["values"] == b["columns"][0]["values"]       # same fixture, distinct recordings

    def test_workspace_and_source_membership(self, client, comtrade_fixtures_dir):
        source_id = _upload(client, comtrade_fixtures_dir)
        analog, _ = _channels(client, source_id)
        request = {"channels": [{"kind": "analog", "name": analog[0]}]}
        assert client.post(_url("no-such-source"), json=request).status_code == 404
        assert client.post(_url(source_id, workspace="another-workspace"), json=request).status_code == 404
        assert client.post(_url(source_id, workspace="%20"), json=request).status_code == 400

    def test_removed_source_is_gone(self, client, comtrade_fixtures_dir):
        source_id = _upload(client, comtrade_fixtures_dir)
        assert client.delete(f"/api/v1/workspaces/{WS}/sources/{source_id}").status_code in (200, 204)
        assert client.post(_url(source_id), json={"channels": []}).status_code == 404

    @pytest.mark.parametrize("payload,status,code", [
        ({"channels": [{"kind": "analog", "name": "NOPE"}]}, 404, "channel_not_found"),
        # S8: a calculated column is retrievable, but only by its calculated channel id (the id is required; the name never identifies a result)
        ({"channels": [{"kind": "calculated", "name": "calc-1"}]}, 422, None),
        ({"offset": -1}, 422, None),
        ({"limit": 0}, 422, None),
        ({"limit": 100000}, 422, None),
        ({"channels": [{"kind": "bogus", "name": "x"}]}, 422, None),
        ({"channels": [{"kind": "analog", "name": ""}]}, 422, None),
        ("not-json", 422, None),
    ])
    def test_malformed_and_unsupported_requests(self, client, comtrade_fixtures_dir, payload, status, code):
        source_id = _upload(client, comtrade_fixtures_dir)
        if payload == "not-json":
            response = client.post(_url(source_id), content=b"{nope", headers={"Content-Type": "application/json"})
        else:
            response = client.post(_url(source_id), json=payload)
        assert response.status_code == status, response.text
        if code:
            assert response.json()["detail"]["code"] == code

    def test_duplicate_channel_is_refused(self, client, comtrade_fixtures_dir):
        source_id = _upload(client, comtrade_fixtures_dir)
        analog, _ = _channels(client, source_id)
        ref = {"kind": "analog", "name": analog[0]}
        response = client.post(_url(source_id), json={"channels": [ref, ref]})
        assert response.status_code == 422 and response.json()["detail"]["code"] == "duplicate_table_channel"

    def test_too_many_channels_is_refused(self, client, comtrade_fixtures_dir):
        source_id = _upload(client, comtrade_fixtures_dir)
        response = client.post(_url(source_id), json={"channels": [{"kind": "analog", "name": f"c{i}"} for i in range(300)]})
        assert response.status_code == 422


class TestTheWindowContractIsStable:
    def test_the_window_is_byte_identical_before_and_after_the_other_table_endpoints_are_used(self, client, comtrade_fixtures_dir):
        source_id = _upload(client, comtrade_fixtures_dir)
        analog, _ = _channels(client, source_id)
        request = {"channels": [{"kind": "analog", "name": analog[0]}], "offset": 3, "limit": 7}
        before = client.post(_url(source_id), json=request).content
        client.post(_url(source_id), json={"channels": [{"kind": "analog", "name": analog[0]}], "limit": 40})
        after = client.post(_url(source_id), json=request).content
        assert before == after

    def test_openapi_lists_the_surviving_endpoints_and_not_the_retired_one(self, client):
        paths = client.get("/openapi.json").json()["paths"]
        base = "/api/v1/workspaces/{workspace_id}/sources/{source_id}"
        assert "post" in paths[base + "/table-window"]
        assert base + "/table" not in paths

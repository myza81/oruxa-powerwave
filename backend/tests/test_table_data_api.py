"""API-level tests for POST .../sources/{source_id}/table-window (Table Page Redesign S3), through a fully wired FastAPI TestClient and real
COMTRADE uploads (the pattern test_table_api.py established). Also proves the existing Canonical Table endpoint is untouched."""

from __future__ import annotations

import io
import json

import pytest
from fastapi.testclient import TestClient

from app.main import create_app

WS = "ws-1"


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

    def test_values_equal_the_existing_canonical_table_endpoint(self, client, comtrade_fixtures_dir):
        # An independent route to the same stored samples: the existing endpoint, which this slice does not touch.
        source_id = _upload(client, comtrade_fixtures_dir)
        analog, digital = _channels(client, source_id)
        table = client.get(f"/api/v1/workspaces/{WS}/sources/{source_id}/table", params={"offset": 0, "limit": 40}).json()
        keys = [c["key"] for c in table["columns"]]
        window = client.post(_url(source_id), json={
            "channels": [{"kind": "analog", "name": n} for n in analog] + [{"kind": "digital", "name": n} for n in digital], "limit": 40}).json()
        for column in window["columns"]:
            index = keys.index(column["name"])
            assert column["values"] == [row[index] for row in table["rows"]]
        assert window["elapsed_ns"] == [round(t * 1e9) for t in table["row_native_times"]]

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


class TestExistingTableApiIsUnchanged:
    def test_get_table_contract_is_byte_identical_before_and_after_the_new_endpoint_is_used(self, client, comtrade_fixtures_dir):
        source_id = _upload(client, comtrade_fixtures_dir)
        analog, _ = _channels(client, source_id)
        before = client.get(f"/api/v1/workspaces/{WS}/sources/{source_id}/table", params={"offset": 3, "limit": 7, "center_time": 0.01}).content
        client.post(_url(source_id), json={"channels": [{"kind": "analog", "name": analog[0]}], "limit": 40})
        after = client.get(f"/api/v1/workspaces/{WS}/sources/{source_id}/table", params={"offset": 3, "limit": 7, "center_time": 0.01}).content
        assert before == after

    def test_openapi_lists_both_endpoints(self, client):
        paths = client.get("/openapi.json").json()["paths"]
        assert "get" in paths["/api/v1/workspaces/{workspace_id}/sources/{source_id}/table"]
        assert "post" in paths["/api/v1/workspaces/{workspace_id}/sources/{source_id}/table-window"]
        assert "post" not in paths["/api/v1/workspaces/{workspace_id}/sources/{source_id}/table"]

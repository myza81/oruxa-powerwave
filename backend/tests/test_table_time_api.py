"""API-level tests for POST .../sources/{source_id}/table-range and .../table-nearest (Table Page Redesign S4), through a fully wired FastAPI
TestClient and a real COMTRADE upload (the pattern test_table_data_api.py established).

Row timestamps are read from the S3 `table-window` endpoint (`elapsed_ns` and the origin), which is an independent route to the same axis; the
expected row bounds are then brute force over those integers. The service's own arithmetic is covered in test_table_time_service.py.
"""

from __future__ import annotations

import io

import pytest
from fastapi.testclient import TestClient

from app.main import create_app

WS = "ws-1"
NS = 1_000_000_000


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


def _base(source_id, workspace=WS) -> str:
    return f"/api/v1/workspaces/{workspace}/sources/{source_id}"


def _axis(client, source_id):
    """-> (the table's time block, every native row's elapsed_ns) from the S3 endpoint."""
    body = client.post(_base(source_id) + "/table-window", json={"channels": [], "offset": 0, "limit": 2000}).json()
    return body["time"], body["elapsed_ns"]


def _absolute(time, elapsed_ns):
    total = time["origin_frac_ns"] + elapsed_ns
    return {"kind": "absolute", "epoch_s": time["origin_epoch_s"] + total // NS, "frac_ns": total % NS}


class TestTableRangeEndpoint:
    def test_inclusive_native_interval(self, client, comtrade_fixtures_dir):
        source_id = _upload(client, comtrade_fixtures_dir)
        time, axis = _axis(client, source_id)
        assert time["kind"] == "absolute" and len(axis) == 40
        response = client.post(_base(source_id) + "/table-range", json={"start": _absolute(time, axis[5]), "end": _absolute(time, axis[12])})
        assert response.status_code == 200, response.text
        body = response.json()
        assert (body["row_start"], body["row_end"], body["row_count"]) == (5, 13, 8)
        assert (body["first_elapsed_ns"], body["last_elapsed_ns"]) == (axis[5], axis[12])
        assert body["total_row_count"] == 40 and body["kind"] == "absolute"
        assert body["time_reference_revision"] == time["time_reference_revision"]

    def test_between_samples_and_no_samples(self, client, comtrade_fixtures_dir):
        source_id = _upload(client, comtrade_fixtures_dir)
        time, axis = _axis(client, source_id)
        inside = client.post(_base(source_id) + "/table-range", json={"start": _absolute(time, axis[5] + 1), "end": _absolute(time, axis[7] - 1)}).json()
        assert (inside["row_start"], inside["row_end"]) == (6, 7)
        none = client.post(_base(source_id) + "/table-range", json={"start": _absolute(time, axis[5] + 1), "end": _absolute(time, axis[5] + 2)}).json()
        assert none["row_count"] == 0 and none["first_elapsed_ns"] is None
        before = client.post(_base(source_id) + "/table-range", json={"start": _absolute(time, -9 * NS), "end": _absolute(time, -8 * NS)}).json()
        assert before["row_count"] == 0

    def test_a_bound_far_outside_the_recording_resolves_exactly_but_is_not_echoed_as_an_inexact_number(self, client, comtrade_fixtures_dir):
        source_id = _upload(client, comtrade_fixtures_dir)
        time, axis = _axis(client, source_id)
        far_past = {"kind": "absolute", "epoch_s": 631152000, "frac_ns": 1}                       # 1990: ~1.1e18 ns before the recording
        response = client.post(_base(source_id) + "/table-range", json={"start": far_past, "end": _absolute(time, axis[9])})
        body = response.json()
        assert response.status_code == 200
        assert (body["row_start"], body["row_end"]) == (0, 10)                                    # still exact: the bound is below the first sample
        assert body["from_elapsed_ns"] is None and body["to_elapsed_ns"] == axis[9]               # the unsafe number is withheld, the safe one kept
        outside = client.post(_base(source_id) + "/table-nearest", json={"target": far_past}).json()
        assert outside["status"] == "outside_range" and outside["requested_elapsed_ns"] is None

    def test_invalid_inputs_get_explicit_errors(self, client, comtrade_fixtures_dir):
        source_id = _upload(client, comtrade_fixtures_dir)
        time, axis = _axis(client, source_id)
        url = _base(source_id) + "/table-range"
        reversed_ = client.post(url, json={"start": _absolute(time, axis[9]), "end": _absolute(time, axis[2])})
        assert reversed_.status_code == 422 and reversed_.json()["detail"]["code"] == "invalid_table_time_range"
        missing = client.post(url, json={"start": _absolute(time, axis[2])})
        assert missing.status_code == 422 and missing.json()["detail"]["code"] == "invalid_table_time_range"
        wrong_basis = client.post(url, json={"start": {"kind": "elapsed", "elapsed_ns": 0}, "end": {"kind": "elapsed", "elapsed_ns": 1}})
        assert wrong_basis.status_code == 422 and wrong_basis.json()["detail"]["code"] == "table_time_basis_mismatch"
        stale = client.post(url, json={"start": _absolute(time, 0), "end": _absolute(time, axis[3]), "expected_time_reference_revision": 41})
        assert stale.status_code == 409 and stale.json()["detail"]["code"] == "table_time_reference_changed"

    @pytest.mark.parametrize(
        "bad",
        [
            {"kind": "absolute", "epoch_s": 1.0e12, "frac_ns": 0},
            {"kind": "absolute", "epoch_s": 1772791500, "frac_ns": 1_000_000_000},
            {"kind": "absolute", "epoch_s": 1772791500, "frac_ns": -1},
            {"kind": "time_of_day", "time_of_day_ns": 86_400_000_000_000},
            {"kind": "calendar", "epoch_s": 1},
            {"kind": "elapsed"},
        ],
    )
    def test_malformed_time_values_are_rejected_by_the_schema(self, client, comtrade_fixtures_dir, bad):
        source_id = _upload(client, comtrade_fixtures_dir)
        assert client.post(_base(source_id) + "/table-range", json={"start": bad, "end": bad}).status_code == 422

    def test_workspace_and_source_membership(self, client, comtrade_fixtures_dir):
        source_id = _upload(client, comtrade_fixtures_dir)
        body = {"start": {"kind": "elapsed", "elapsed_ns": 0}, "end": {"kind": "elapsed", "elapsed_ns": 1}}
        assert client.post(_base("no-such-source") + "/table-range", json=body).status_code == 404
        assert client.post(_base(source_id, workspace="another-workspace") + "/table-range", json=body).status_code == 404
        assert client.post(_base(source_id, workspace="%20") + "/table-range", json=body).status_code == 400


class TestTableNearestEndpoint:
    def test_nearest_and_tie_and_edges(self, client, comtrade_fixtures_dir):
        source_id = _upload(client, comtrade_fixtures_dir)
        time, axis = _axis(client, source_id)
        url = _base(source_id) + "/table-nearest"
        exact = client.post(url, json={"target": _absolute(time, axis[17])}).json()
        assert (exact["status"], exact["row"], exact["elapsed_ns"]) == ("found", 17, axis[17])
        near = client.post(url, json={"target": _absolute(time, axis[17] + (axis[18] - axis[17]) // 4)}).json()
        assert near["row"] == 17
        tie_ns = axis[17] + (axis[18] - axis[17]) // 2
        if (axis[18] - axis[17]) % 2 == 0:
            assert client.post(url, json={"target": _absolute(time, tie_ns)}).json()["row"] == 17          # the earlier sample
        assert client.post(url, json={"target": _absolute(time, axis[0])}).json()["row"] == 0
        assert client.post(url, json={"target": _absolute(time, axis[39])}).json()["row"] == 39

    def test_filtered_bounds_and_outside_range(self, client, comtrade_fixtures_dir):
        source_id = _upload(client, comtrade_fixtures_dir)
        time, axis = _axis(client, source_id)
        url = _base(source_id) + "/table-nearest"
        outside = client.post(url, json={"target": _absolute(time, axis[3]), "row_start": 10, "row_end": 20}).json()
        assert outside["status"] == "outside_range" and outside["row"] is None
        assert (outside["coverage_first_elapsed_ns"], outside["coverage_last_elapsed_ns"]) == (axis[10], axis[19])
        inside = client.post(url, json={"target": _absolute(time, axis[15]), "row_start": 10, "row_end": 20}).json()
        assert (inside["status"], inside["row"]) == ("found", 15)
        assert client.post(url, json={"target": _absolute(time, 0), "row_start": 30, "row_end": 10}).status_code == 422
        assert client.post(url, json={"target": _absolute(time, 0), "row_start": 0, "row_end": 41}).status_code == 422

    def test_target_required_and_basis_checked(self, client, comtrade_fixtures_dir):
        source_id = _upload(client, comtrade_fixtures_dir)
        url = _base(source_id) + "/table-nearest"
        assert client.post(url, json={}).json()["detail"]["code"] == "invalid_table_time_range"
        assert client.post(url, json={"target": {"kind": "time_of_day", "time_of_day_ns": 5}}).json()["detail"]["code"] == "table_time_basis_mismatch"


class TestAdditiveContract:
    def test_existing_contracts_are_untouched_by_the_new_endpoints(self, client, comtrade_fixtures_dir):
        source_id = _upload(client, comtrade_fixtures_dir)
        legacy_before = client.get(_base(source_id) + "/table", params={"offset": 0, "limit": 40}).content
        window_before = client.post(_base(source_id) + "/table-window", json={"channels": [], "offset": 0, "limit": 40}).content
        time, axis = _axis(client, source_id)
        client.post(_base(source_id) + "/table-range", json={"start": _absolute(time, axis[1]), "end": _absolute(time, axis[9])})
        client.post(_base(source_id) + "/table-nearest", json={"target": _absolute(time, axis[9])})
        assert client.get(_base(source_id) + "/table", params={"offset": 0, "limit": 40}).content == legacy_before
        assert client.post(_base(source_id) + "/table-window", json={"channels": [], "offset": 0, "limit": 40}).content == window_before

    def test_openapi_lists_the_new_endpoints_alongside_the_existing_ones(self, client):
        paths = client.get("/openapi.json").json()["paths"]
        base = "/api/v1/workspaces/{workspace_id}/sources/{source_id}"
        for suffix, method in (("/table", "get"), ("/table-window", "post"), ("/table-range", "post"), ("/table-nearest", "post")):
            assert method in paths[base + suffix]

    def test_the_lookups_read_without_creating_or_changing_anything(self, client, comtrade_fixtures_dir):
        source_id = _upload(client, comtrade_fixtures_dir)
        time, axis = _axis(client, source_id)
        summary_before = client.get(_base(source_id)).json()
        client.post(_base(source_id) + "/table-range", json={"start": _absolute(time, axis[1]), "end": _absolute(time, axis[9])})
        assert client.get(_base(source_id)).json() == summary_before

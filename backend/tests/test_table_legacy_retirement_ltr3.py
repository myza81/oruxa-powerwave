"""LTR-3 (DEC-221 Amendment 45): `GET /sources/{id}/table` is retired, and the regression coverage its own tests carried that is not already held by the surviving services
or by the frozen golden vectors (test_ltr_legacy_table_golden.py) lives here, against `table-window`.

Two kinds of test: the retirement itself (the route, the service and the schema are gone and nothing in the application refers to them), and two properties of the
Table's values that the retired endpoint's tests pinned -- agreement with the DEC-074 cleaned export, and independence from the workspace's per-unit configuration.
"""

from __future__ import annotations

import ast
import csv
import importlib.util
import io
import re
from pathlib import Path

import pytest
from fastapi.testclient import TestClient

from app.main import create_app

WS = "ws-ltr3"
NS = 1_000_000_000
BACKEND = Path(__file__).resolve().parents[1]
ROOT = BACKEND.parent


@pytest.fixture
def client(settings):
    with TestClient(create_app(settings)) as test_client:
        yield test_client


def _upload_comtrade(client, fixtures_dir, stem="synth_ascii") -> str:
    files = {
        "cfg_file": (f"{stem}.cfg", io.BytesIO((fixtures_dir / f"{stem}.cfg").read_bytes()), "application/octet-stream"),
        "dat_file": (f"{stem}.dat", io.BytesIO((fixtures_dir / f"{stem}.dat").read_bytes()), "application/octet-stream"),
    }
    response = client.post(f"/api/v1/workspaces/{WS}/sources", files=files)
    assert response.status_code == 201, response.text
    return response.json()["source_id"]


def _prepare_csv(client, content: bytes, *, quantities: dict[int, str]) -> str:
    """A CSV prepared through the supported flow up to (not including) the conversion; returns the preparation source id."""
    prep = client.post(f"/api/v1/workspaces/{WS}/preparation-sources", files={"csv_file": ("e.csv", content, "text/csv")}).json()["source_id"]
    base = f"/api/v1/workspaces/{WS}/preparation-sources/{prep}/working"
    rows = content.count(b"\n")
    assert client.put(f"{base}/header", json={"row_number": 1}).status_code == 200
    assert client.put(f"{base}/data-region", json={"start_row": 2, "end_row": rows}).status_code == 200
    assert client.put(f"{base}/columns/0/role", json={"role": "time_axis"}).status_code == 200
    for column, quantity in quantities.items():
        assert client.put(f"{base}/columns/{column}/role", json={"role": "waveform"}).status_code == 200
        assert client.put(f"{base}/columns/{column}/engineering-quantity", json={"engineering_quantity": quantity}).status_code == 200
    axis = {"column_indices": [0], "interpreter_id": "elapsed_numeric", "unit": "seconds", "confirmed": True}
    assert client.put(f"{base}/time-axis", json=axis).status_code == 200
    return prep


def _convert(client, prep: str) -> str:
    converted = client.post(f"/api/v1/workspaces/{WS}/preparation-sources/{prep}/convert")
    assert converted.status_code in (200, 201), converted.text
    return converted.json()["source_id"]


def _window(client, source_id: str, names: list[str]) -> dict:
    response = client.post(
        f"/api/v1/workspaces/{WS}/sources/{source_id}/table-window",
        json={"channels": [{"kind": "analog", "name": name} for name in names], "offset": 0, "limit": 500, "include_timestamps": True},
    )
    assert response.status_code == 200, response.text
    return response.json()


class TestTheLegacyEndpointIsRetired:
    def test_the_route_answers_not_found_and_is_absent_from_openapi(self, client, comtrade_fixtures_dir):
        source_id = _upload_comtrade(client, comtrade_fixtures_dir)
        base = f"/api/v1/workspaces/{WS}/sources/{source_id}/table"
        assert client.get(base).status_code == 404
        assert client.get(base, params={"offset": 0, "limit": 5, "start_time": 0.0, "end_time": 1.0, "center_time": 0.5}).status_code == 404
        paths = client.get("/openapi.json").json()["paths"]
        assert "/api/v1/workspaces/{workspace_id}/sources/{source_id}/table" not in paths
        for survivor in ("table-window", "table-range", "table-nearest"):
            assert "post" in paths[f"/api/v1/workspaces/{{workspace_id}}/sources/{{source_id}}/{survivor}"], survivor
        schemas = client.get("/openapi.json").json()["components"]["schemas"]
        assert "SourceTableOut" not in schemas

    def test_the_legacy_service_and_schema_modules_are_gone(self) -> None:
        assert importlib.util.find_spec("app.services.table_service") is None
        assert importlib.util.find_spec("app.schemas.table") is None

    def test_no_application_code_depends_on_the_retired_route_service_or_schema(self) -> None:
        """Executable dependencies only (imports, names, route paths); a comment or docstring may still name the retired module as history."""
        retired_modules = {"app.services.table_service", "app.schemas.table"}
        retired_names = {"fetch_table_rows", "TableRowsResult", "SourceTableOut", "get_source_table", "TableColumn", "table_service"}
        offenders = []
        for path in sorted((BACKEND / "app").rglob("*.py")):
            tree = ast.parse(path.read_text(encoding="utf-8"))
            for node in ast.walk(tree):
                if isinstance(node, ast.ImportFrom) and node.module in retired_modules:
                    offenders.append((path.name, "import", node.module))
                elif isinstance(node, ast.Import) and any(alias.name in retired_modules for alias in node.names):
                    offenders.append((path.name, "import", [alias.name for alias in node.names]))
                elif isinstance(node, ast.ImportFrom) and node.module == "app.services" and any(alias.name == "table_service" for alias in node.names):
                    offenders.append((path.name, "import", "app.services.table_service"))
                elif isinstance(node, (ast.Name, ast.Attribute)) and getattr(node, "id", getattr(node, "attr", None)) in retired_names:
                    offenders.append((path.name, "name", getattr(node, "id", getattr(node, "attr", None))))
                elif isinstance(node, ast.Constant) and isinstance(node.value, str) and node.value == "/{source_id}/table":
                    offenders.append((path.name, "route", node.value))
        assert offenders == []

    def test_no_frontend_code_calls_the_retired_endpoint(self) -> None:
        call = re.compile(r"""["'`]/table(["'`?]|\s*\+)""")
        sources = [ROOT / "frontend" / name for name in ("index.html",)] + sorted((ROOT / "frontend").glob("*.js"))
        assert [p.name for p in sources if call.search(p.read_text(encoding="utf-8"))] == []

    def test_the_other_application_services_never_depended_on_it(self) -> None:
        # the surviving retrieval services are independent modules; none imports the legacy one (comments may name it as history)
        for name in ("table_data_service", "table_time_service", "table_sync_service", "table_export_service"):
            tree = ast.parse((BACKEND / "app" / "services" / f"{name}.py").read_text(encoding="utf-8"))
            imported = {node.module for node in ast.walk(tree) if isinstance(node, ast.ImportFrom) and node.module}
            imported |= {alias.name for node in ast.walk(tree) if isinstance(node, ast.Import) for alias in node.names}
            assert "app.services.table_service" not in imported and "app.schemas.table" not in imported, name


class TestTableValuesAgreeWithTheCleanedExport:
    """Task section 50 of the retired endpoint's tests, now against `table-window`: for a prepared CSV recording the Table agrees with the canonical cleaned export
    (DEC-074) on the active samples, the configured time semantics, the waveform values and the channel order."""

    def test_table_window_and_cleaned_export_agree_on_time_values_channel_order_and_data(self, client):
        content = b"Time,V1,V1 Angle\n0.00,132.1,10.0\n0.02,132.2,10.1\n0.04,132.0,9.9\n"
        prep = _prepare_csv(client, content, quantities={1: "Voltage", 2: "Voltage Angle"})
        # export BEFORE conversion: the preparation session is deleted once conversion succeeds
        export = client.post(f"/api/v1/workspaces/{WS}/preparation-sources/{prep}/export")
        assert export.status_code == 200, export.text
        exported = list(csv.reader(io.StringIO(export.content.decode("utf-8"))))
        header, data = exported[0], exported[1:]
        assert header == ["Time (s)", "V1 (Voltage)", "V1 Angle (Voltage Angle)"]

        source_id = _convert(client, prep)
        channels = client.get(f"/api/v1/workspaces/{WS}/sources/{source_id}/channels").json()
        assert [c["name"] for c in channels["analog_channels"]] == ["V1", "V1 Angle"]        # the export's channel order, with the quantity as a separate field
        assert [c["engineering_quantity"] for c in channels["analog_channels"]] == ["Voltage", "Voltage Angle"]
        window = _window(client, source_id, ["V1", "V1 Angle"])
        assert window["total_row_count"] == window["returned_row_count"] == len(data) == 3
        for r, exported_row in enumerate(data):
            assert float(exported_row[0]) == pytest.approx(window["elapsed_ns"][r] / NS)             # the same configured time semantics
            assert float(exported_row[1]) == pytest.approx(window["columns"][0]["values"][r])
            assert float(exported_row[2]) == pytest.approx(window["columns"][1]["values"][r])


class TestPerUnitDoesNotAffectTheTable:
    def test_table_window_ignores_the_workspace_per_unit_configuration(self, client):
        prep = _prepare_csv(client, b"Time,V1\n0.00,132.1\n0.02,132.2\n0.04,132.0\n", quantities={1: "Voltage"})
        source_id = _convert(client, prep)
        assert client.put(f"/api/v1/workspaces/{WS}/per-unit/sources/{source_id}", json={"voltage_base_value": 132.0}).status_code == 200
        # no unit mode is accepted by the endpoint: it always serves the canonical engineering values, never a per-unit display
        window = _window(client, source_id, ["V1"])
        assert window["columns"][0]["values"] == pytest.approx([132.1, 132.2, 132.0])
        assert window["columns"][0]["unit"] in (None, "")

"""D3 Stage B -- the deployment-file guard for the native index-recording ingestion gate (INDEX_RECORDING_INGESTION_ENABLED).

The gate is a backend setting, closed by default, with no environment-specific behaviour (DEC-225, D3-OD1/D3-OD3; `test_d3_s2_index_ingestion.py`).
For the D3 DEV UAT it is opened by exactly one line in the DEV overlay, under the backend service. This guard keeps that the ONLY deployment file that
can open it, in the style of the nominal-frequency guard (`test_nf3b_server_side_release_gate.py`, NF-3I). It is the guard half only: there is no
refusal at start-up for another environment, because that would add environment-specific behaviour the owner did not approve.

What it cannot see: the backend container also loads an optional `.env` from the host (`env_file`, `required: false`). A hand-edited server file could
carry the variable without any repository file doing so. That path is covered by observation, not by this test: after a deployment the interpreter list
(`GET /api/v1/workspaces/<id>/preparation-sources/<id>/time-axis/interpreters`) must not include `row_order` unless D3 was released on purpose.
"""

from __future__ import annotations

from pathlib import Path

import pytest
import yaml

ROOT = Path(__file__).resolve().parents[2]
ENV_VAR = "INDEX_RECORDING_INGESTION_ENABLED"
ALLOWED = ["compose.dev.yaml"]


def _deployment_files():
    files = [*ROOT.glob("compose*.yaml"), *ROOT.glob("compose*.yml"), *ROOT.glob(".env*"), *ROOT.glob("Dockerfile*"),
             *(ROOT / ".github" / "workflows").glob("*"), *(ROOT / "scripts").rglob("*"),
             *(ROOT / "frontend" / "docker-entrypoint.d").glob("*"), *(ROOT / "backend").glob("Dockerfile*"),
             ROOT / "frontend" / "config.js"]
    return [f for f in files if f.is_file()]


def _services(name: str) -> dict:
    return yaml.safe_load((ROOT / name).read_text(encoding="utf-8"))["services"]


class TestOnlyTheDevOverlayCanOpenTheIndexIngestionGate:
    def test_there_are_deployment_files_to_check(self):
        names = {f.name for f in _deployment_files()}
        assert {"compose.yaml", "compose.dev.yaml", "compose.prod.yaml", ".env.example", "config.js", "deploy.sh"} <= names
        assert any(f.parent.name == "workflows" for f in _deployment_files())

    def test_only_the_dev_overlay_mentions_the_gate_variable(self):
        offenders = sorted(f.relative_to(ROOT).as_posix() for f in _deployment_files()
                           if ENV_VAR in f.read_text(encoding="utf-8", errors="ignore"))
        assert offenders == ALLOWED

    def test_the_dev_overlay_opens_it_for_the_backend_service_only(self):
        services = _services("compose.dev.yaml")
        assert services["backend"]["environment"][ENV_VAR] == "1"
        assert ENV_VAR not in (services["frontend"].get("environment") or {})
        assert sorted(name for name, service in services.items() if ENV_VAR in (service.get("environment") or {})) == ["backend"]

    def test_the_dev_overlay_stays_a_development_environment(self):
        services = _services("compose.dev.yaml")
        assert services["backend"]["environment"]["ENVIRONMENT"] == "development"
        assert services["frontend"]["environment"]["ENVIRONMENT"] == "development"

    @pytest.mark.parametrize("name", ["compose.yaml", "compose.prod.yaml", ".env.example"])
    def test_the_base_the_prod_overlay_and_the_env_example_do_not_carry_it(self, name):
        assert ENV_VAR not in (ROOT / name).read_text(encoding="utf-8")

    def test_the_prod_overlay_declares_production_and_no_gate(self):
        for name, service in _services("compose.prod.yaml").items():
            environment = service.get("environment") or {}
            assert environment.get("ENVIRONMENT") == "production", name
            assert ENV_VAR not in environment, name

    def test_the_backend_reads_the_variable_in_exactly_one_place(self):
        readers = sorted(p.relative_to(ROOT).as_posix() for p in (ROOT / "backend" / "app").rglob("*.py")
                         if f'"{ENV_VAR}"' in p.read_text(encoding="utf-8"))          # the quoted name: a read, not a comment that mentions it
        assert readers == ["backend/app/config.py"]

    def test_the_frontend_page_cannot_open_the_server_gate(self):
        index = (ROOT / "frontend" / "index.html").read_text(encoding="utf-8")
        assert ENV_VAR not in index

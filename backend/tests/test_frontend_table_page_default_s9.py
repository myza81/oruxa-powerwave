"""The Table page release gate: the standalone Table page and its "Table" entry on DEV, and nowhere else (Table S9-2, DEC-221 Amendment 36; the one gate retained by
LTR-2, Amendment 45 -- the legacy Table is retired, so a closed gate has no Table entry at all; a frontend exposure control, not an API boundary).

The flag `tablePageDefault` is produced by the container entrypoint from TABLE_PAGE_DEFAULT_ENABLED, accepted only for ENVIRONMENT=development (any other
environment that carries it refuses to start, exactly like the nominal-frequency control), set only by compose.dev.yaml, and read by table-page.js -- never from
the page URL. Environment isolation, PROD invariance and the static wiring are pinned here; the navigation behaviour is exercised by
browser-tests/table-page-default.spec.js.
"""

from __future__ import annotations

import re
from pathlib import Path

import pytest

from test_frontend_entrypoint import config_js, run

ROOT = Path(__file__).resolve().parents[2]
FRONTEND = ROOT / "frontend"
VAR = "TABLE_PAGE_DEFAULT_ENABLED"
FLAG = "tablePageDefault: true"
PROD_URL = "https://api.example.test"


class TestEntrypointFlag:
    def test_no_variable_emits_no_flag(self, tmp_path):
        assert run(tmp_path).returncode == 0
        assert "tablePage" not in config_js(tmp_path)

    @pytest.mark.parametrize("value", ["", "0", "false", "no", "off", "enabled", "2", "on", "y"])
    def test_anything_but_an_explicit_affirmative_emits_no_flag(self, tmp_path, value):
        assert run(tmp_path, ENVIRONMENT="development", **{VAR: value}).returncode == 0
        assert "tablePage" not in config_js(tmp_path)

    @pytest.mark.parametrize("value", ["1", "true", "TRUE", "yes", " Yes "])
    def test_an_explicit_affirmative_in_development_emits_the_flag(self, tmp_path, value):
        result = run(tmp_path, ENVIRONMENT="development", API_BASE_URL="http://localhost:9999", **{VAR: value})
        assert result.returncode == 0, result.stderr
        content = config_js(tmp_path)
        assert FLAG in content and 'apiBaseUrl: "http://localhost:9999"' in content and 'environment: "development"' in content
        assert "tablePage:" not in content                                         # the explicit preview flag is a different flag and stays unemitted

    def test_the_default_environment_is_development_so_the_variable_opens_it(self, tmp_path):
        assert run(tmp_path, **{VAR: "1"}).returncode == 0
        assert FLAG in config_js(tmp_path)

    @pytest.mark.parametrize("environment", ["production", "Production", " production ", "staging", "test", "dev"])
    def test_any_other_environment_that_carries_it_refuses_to_start_and_writes_nothing(self, tmp_path, environment):
        result = run(tmp_path, ENVIRONMENT=environment, API_BASE_URL=PROD_URL, **{VAR: "1"})
        assert result.returncode != 0 and "development only" in result.stderr
        assert not (tmp_path / "config.js").exists()

    def test_production_without_the_variable_is_byte_for_byte_what_it_was(self, tmp_path):
        assert run(tmp_path, ENVIRONMENT="production", API_BASE_URL=PROD_URL, APP_VERSION="abc").returncode == 0
        content = config_js(tmp_path)
        assert "featureFlags" not in content and "tablePage" not in content and PROD_URL in content

    def test_production_that_carries_the_other_flags_still_does_not_get_this_one(self, tmp_path):
        assert run(tmp_path, ENVIRONMENT="production", API_BASE_URL=PROD_URL, RMS_DISPLAY_PRODUCTION_LIMITS_APPROVED="1").returncode == 0
        assert "tablePage" not in config_js(tmp_path) and "rmsDisplay: true" in config_js(tmp_path)

    def test_the_existing_flags_and_their_order_are_unchanged_and_this_one_is_last(self, tmp_path):
        assert run(tmp_path, ENVIRONMENT="development", NOMINAL_FREQUENCY_MANUAL_OVERRIDE_ENABLED="1", **{VAR: "1"}).returncode == 0
        assert "featureFlags: { nominalFrequencyOverride: true, rmsDisplay: true, tablePageDefault: true }," in config_js(tmp_path)
        assert run(tmp_path, ENVIRONMENT="development", NOMINAL_FREQUENCY_MANUAL_OVERRIDE_ENABLED="1").returncode == 0
        assert "featureFlags: { nominalFrequencyOverride: true, rmsDisplay: true }," in config_js(tmp_path)       # exactly the pre-S9-2 output

    def test_the_generated_flag_is_a_strict_boolean_in_a_valid_script(self, tmp_path):
        run(tmp_path, ENVIRONMENT="development", **{VAR: "yes"})
        content = config_js(tmp_path)
        assert content.startswith("window.POWERWAVE_CONFIG = {") and content.rstrip().endswith("};")
        assert re.search(r"tablePageDefault: true[ ,}]", content)


class TestEnvironmentIsolationInConfiguration:
    def _services(self, name):
        import yaml
        return yaml.safe_load((ROOT / name).read_text(encoding="utf-8")).get("services", {})

    def test_only_the_dev_overlay_sets_the_variable_and_only_on_the_frontend(self):
        assert self._services("compose.dev.yaml")["frontend"]["environment"][VAR] == "1"
        assert VAR not in self._services("compose.dev.yaml")["backend"]["environment"]
        for name in ("compose.yaml", "compose.prod.yaml"):
            for service in self._services(name).values():
                assert VAR not in (service.get("environment") or {}), name
        assert self._services("compose.dev.yaml")["frontend"]["environment"]["ENVIRONMENT"] == "development"

    def test_the_variable_is_not_in_any_other_tracked_deployment_configuration(self):
        for path in [ROOT / ".github" / "workflows" / n for n in ("ci.yml", "deploy.yml", "deploy-dev.yml")] + [ROOT / "scripts" / "deploy.sh", FRONTEND / "config.js"]:
            assert VAR not in path.read_text(encoding="utf-8"), path

    def test_the_checked_in_config_js_does_not_carry_the_flag(self):
        assert "tablePage" not in (FRONTEND / "config.js").read_text(encoding="utf-8")


class TestStaticWiring:
    JS = (FRONTEND / "table-page.js").read_text(encoding="utf-8")

    def test_the_gate_is_read_from_the_config_only_never_from_the_url(self):
        body = self.JS[self.JS.index("function wwTpPageExposed()"):]
        body = body[: body.index("\n}\n")]
        assert "featureFlags" in body and "tablePageDefault === true" in body
        assert "location" not in body and "URLSearchParams" not in body

    def test_the_retired_preview_gate_and_legacy_fallback_are_gone(self):
        assert "wwTpPreviewEnabled" not in self.JS and "wwTpDefaultEnabled" not in self.JS and "previewEnabled" not in self.JS
        assert "flags.tablePage " not in self.JS and "URLSearchParams" not in self.JS
        for retired in ("Table (preview)", "Table (legacy)", "legacy.before", "legacy.after"):
            assert retired not in self.JS, retired

    def test_the_single_entry_is_created_right_after_event_reconstruction_only_while_the_gate_is_open(self):
        create = self.JS[self.JS.index("function wwTpCreateNavEntry()"):]
        create = create[: create.index("\n}\n")]
        assert 'document.getElementById("mainNavEventReconstructionBtn")' in create and "anchor.after(button)" in create
        assert 'button.title = "Table"' in create and 'label.textContent = "Table"' in create
        init = self.JS[self.JS.index("(function wwTpInit()"):]
        assert init.index("wwTpPageExposed()") < init.index("wwTpCreateNavEntry()")
        html = (FRONTEND / "index.html").read_text(encoding="utf-8")
        assert 'id="mainNavTablePageBtn"' not in html and "mainNavTableBtn" not in html          # the static markup has no Table entry: closed environments see none

    def test_direct_navigation_is_refused_while_the_gate_is_closed(self):
        html = (FRONTEND / "index.html").read_text(encoding="utf-8")
        assert 'if (page === "table-page" && !(typeof wwTpPageExposed === "function" && wwTpPageExposed())) return;' in html

    def test_nothing_else_in_the_frontend_reads_the_flag(self):
        readers = [p.name for p in FRONTEND.glob("*.js") if "tablePageDefault" in p.read_text(encoding="utf-8")]
        assert readers == ["table-page.js"]
        assert "tablePageDefault" not in (FRONTEND / "index.html").read_text(encoding="utf-8")

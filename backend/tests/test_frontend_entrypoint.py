"""Coverage for the frontend container entrypoint.

The script lives under frontend/, but this is the repository's only test
harness, so it runs here. It is executed with a real ``sh`` and a controlled
environment; ``POWERWAVE_CONFIG_DIR`` redirects its output into tmp_path.
"""

import os
import shutil
import subprocess
from pathlib import Path

import pytest

SCRIPT = (
    Path(__file__).resolve().parents[2]
    / "frontend"
    / "docker-entrypoint.d"
    / "10-powerwave-config.sh"
)

FALLBACK_URL = "http://127.0.0.1:8000"
PROD_URL = "https://api.powerwave.example"

pytestmark = pytest.mark.skipif(
    shutil.which("sh") is None, reason="requires a POSIX sh"
)


def run(config_dir: Path, **env: str) -> subprocess.CompletedProcess:
    """Run the entrypoint with only the variables a container would supply."""
    base = {"PATH": os.environ.get("PATH", "")}
    if "SYSTEMROOT" in os.environ:  # sh.exe needs this on Windows
        base["SYSTEMROOT"] = os.environ["SYSTEMROOT"]
    base["POWERWAVE_CONFIG_DIR"] = config_dir.as_posix()

    return subprocess.run(
        ["sh", SCRIPT.as_posix()],
        env={**base, **env},
        capture_output=True,
        text=True,
    )


def config_js(config_dir: Path) -> str:
    return (config_dir / "config.js").read_text(encoding="utf-8")


def test_script_exists_and_is_the_one_the_dockerfile_copies():
    assert SCRIPT.is_file()
    dockerfile = (SCRIPT.parents[2] / "frontend" / "Dockerfile").read_text()
    assert "docker-entrypoint.d/10-powerwave-config.sh" in dockerfile


class TestDevelopmentFallback:
    def test_no_environment_and_no_url_uses_fallback(self, tmp_path):
        result = run(tmp_path)

        assert result.returncode == 0, result.stderr
        assert FALLBACK_URL in config_js(tmp_path)

    def test_development_without_url_uses_fallback(self, tmp_path):
        result = run(tmp_path, ENVIRONMENT="development")

        assert result.returncode == 0, result.stderr
        assert FALLBACK_URL in config_js(tmp_path)

    def test_development_respects_an_explicit_url(self, tmp_path):
        result = run(
            tmp_path, ENVIRONMENT="development", API_BASE_URL="http://localhost:9999"
        )

        assert result.returncode == 0, result.stderr
        assert "http://localhost:9999" in config_js(tmp_path)
        assert FALLBACK_URL not in config_js(tmp_path)


class TestProductionFailsFast:
    @pytest.mark.parametrize(
        "env",
        [
            pytest.param({}, id="unset"),
            pytest.param({"API_BASE_URL": ""}, id="empty"),
            pytest.param({"API_BASE_URL": "   "}, id="whitespace"),
            pytest.param({"API_BASE_URL": "\t"}, id="tab"),
        ],
    )
    def test_production_without_a_usable_url_fails(self, tmp_path, env):
        result = run(tmp_path, ENVIRONMENT="production", **env)

        assert result.returncode != 0
        assert "API_BASE_URL" in result.stderr

    def test_failure_does_not_write_a_config_file(self, tmp_path):
        run(tmp_path, ENVIRONMENT="production")

        assert not (tmp_path / "config.js").exists()

    def test_failure_does_not_leak_a_localhost_url(self, tmp_path):
        result = run(tmp_path, ENVIRONMENT="production")

        assert FALLBACK_URL not in result.stdout
        assert FALLBACK_URL not in result.stderr


class TestProductionSucceedsWhenConfigured:
    def test_production_with_url_writes_that_url(self, tmp_path):
        result = run(tmp_path, ENVIRONMENT="production", API_BASE_URL=PROD_URL)

        assert result.returncode == 0, result.stderr
        assert PROD_URL in config_js(tmp_path)
        assert FALLBACK_URL not in config_js(tmp_path)

    def test_written_config_defines_the_expected_global(self, tmp_path):
        run(tmp_path, ENVIRONMENT="production", API_BASE_URL=PROD_URL)

        content = config_js(tmp_path)
        assert "window.POWERWAVE_CONFIG" in content
        assert "apiBaseUrl" in content

    def test_no_production_hostname_is_baked_into_the_script(self):
        """The script must stay configuration-driven."""
        source = SCRIPT.read_text(encoding="utf-8")

        assert "oruxa.uk" not in source
        assert "https://" not in source


class TestBuildProvenance:
    """Phase 4A-UAT3: APP_VERSION/ENVIRONMENT -> config.js.

    Never computed by running `git` inside the container -- APP_VERSION is
    whatever deploy.sh/CI already set as the deployed image tag's own
    version (github.sha), passed straight through.
    """

    FULL_SHA = "331cca07555c09edd24f09589b59c5cae0aa200b"

    def test_app_version_is_written_verbatim_into_config_js(self, tmp_path):
        result = run(tmp_path, APP_VERSION=self.FULL_SHA)

        assert result.returncode == 0, result.stderr
        assert self.FULL_SHA in config_js(tmp_path)

    def test_missing_app_version_falls_back_to_local_not_a_fabricated_hash(self, tmp_path):
        result = run(tmp_path)

        assert result.returncode == 0, result.stderr
        content = config_js(tmp_path)
        assert 'buildVersion: "local"' in content

    def test_environment_is_written_into_config_js(self, tmp_path):
        result = run(tmp_path, ENVIRONMENT="production", API_BASE_URL=PROD_URL)

        assert result.returncode == 0, result.stderr
        assert 'environment: "production"' in config_js(tmp_path)

    def test_written_config_includes_the_build_provenance_fields(self, tmp_path):
        run(tmp_path, APP_VERSION=self.FULL_SHA)

        content = config_js(tmp_path)
        assert "buildVersion" in content
        assert "environment" in content


class TestNominalFrequencyOverrideFlag:
    """NF-3I: the Manual nominal-frequency control is shown only for an explicit DEV variable; PROD (and any non-development environment) that
    carries it fails the container start, exactly as the backend refuses it."""

    VAR = "NOMINAL_FREQUENCY_MANUAL_OVERRIDE_ENABLED"
    FLAG = "nominalFrequencyOverride: true"

    def test_no_variable_emits_no_flag(self, tmp_path):
        result = run(tmp_path)

        assert result.returncode == 0, result.stderr
        assert "nominalFrequencyOverride" not in config_js(tmp_path)          # R5: the RMS release flag may be present; this one never is

    @pytest.mark.parametrize("value", ["", "0", "false", "no", "off", "enabled", "2", "on", "y"])
    def test_anything_but_an_explicit_affirmative_emits_no_flag(self, tmp_path, value):
        result = run(tmp_path, ENVIRONMENT="development", **{self.VAR: value})

        assert result.returncode == 0, result.stderr
        assert "nominalFrequencyOverride" not in config_js(tmp_path)

    @pytest.mark.parametrize("value", ["1", "true", "TRUE", "yes", " Yes "])
    def test_an_explicit_affirmative_in_development_emits_the_flag(self, tmp_path, value):
        result = run(tmp_path, ENVIRONMENT="development", API_BASE_URL="http://localhost:9999", **{self.VAR: value})

        assert result.returncode == 0, result.stderr
        content = config_js(tmp_path)
        assert self.FLAG in content
        assert 'apiBaseUrl: "http://localhost:9999"' in content and 'environment: "development"' in content

    def test_the_default_environment_is_development_so_the_variable_opens_it(self, tmp_path):
        assert run(tmp_path, **{self.VAR: "1"}).returncode == 0
        assert self.FLAG in config_js(tmp_path)

    @pytest.mark.parametrize("environment", ["production", "staging", "test"])
    def test_any_other_environment_that_carries_it_refuses_to_start(self, tmp_path, environment):
        result = run(tmp_path, ENVIRONMENT=environment, API_BASE_URL=PROD_URL, **{self.VAR: "1"})

        assert result.returncode != 0
        assert "development only" in result.stderr
        assert not (tmp_path / "config.js").exists()

    def test_production_without_the_variable_is_unchanged(self, tmp_path):
        result = run(tmp_path, ENVIRONMENT="production", API_BASE_URL=PROD_URL)

        assert result.returncode == 0, result.stderr
        assert "featureFlags" not in config_js(tmp_path) and PROD_URL in config_js(tmp_path)

    def test_the_generated_file_is_valid_javascript_with_the_flag_a_strict_boolean(self, tmp_path):
        run(tmp_path, ENVIRONMENT="development", **{self.VAR: "1"})
        content = config_js(tmp_path)
        assert content.startswith("window.POWERWAVE_CONFIG = {") and content.rstrip().endswith("};")
        assert content.count("{") == content.count("}")


class TestRmsDisplayReleaseFlag:
    """RMS Waveform Toggle R5: the Waveform / RMS control is shown only where the backend releases the RMS display. The entrypoint restates the
    backend's own rule (`Settings.rms_display_released`); this class pins the two to each other over the whole environment x approval matrix, so
    the frontend flag can never disagree with the server's release policy."""

    APPROVAL = "RMS_DISPLAY_PRODUCTION_LIMITS_APPROVED"
    ENVIRONMENTS = ["development", "production", "Production", " production ", "staging", "test", "DEV", ""]
    APPROVALS = [None, "", "0", "false", "no", "off", "2", "1", "true", "TRUE", "yes", " Yes ", "enabled"]
    CASES = (
        # every environment, without and with an explicit approval (the approval only matters in production)
        [(environment, approval) for environment in ENVIRONMENTS for approval in (None, "1")]
        # every approval spelling in production (and in a non-production environment, where it must change nothing)
        + [("production", approval) for approval in APPROVALS if approval not in (None, "1")]
        + [("development", approval) for approval in ("0", "enabled")]
    )

    @staticmethod
    def flag_is_open(content: str) -> bool:
        return "rmsDisplay: true" in content

    @staticmethod
    def backend_released(environment: str, approval) -> bool:
        import sys

        sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
        from app.config import load_settings

        env = {"ENVIRONMENT": environment, "STORAGE_PATH": "x", "CORS_ORIGINS": "https://example.test",
               "RELAY_REVIEW_SIGNING_KEY": "k" * 32}      # a deployed (production) environment requires it; irrelevant to the release rule
        if approval is not None:
            env["RMS_DISPLAY_PRODUCTION_LIMITS_APPROVED"] = approval
        return load_settings(env).rms_display_released

    @pytest.mark.parametrize("environment,approval", CASES)
    def test_the_flag_follows_the_backend_release_policy_exactly(self, tmp_path, environment, approval):
        env = {"ENVIRONMENT": environment, "API_BASE_URL": PROD_URL}
        if approval is not None:
            env[self.APPROVAL] = approval

        result = run(tmp_path, **env)

        assert result.returncode == 0, result.stderr
        assert self.flag_is_open(config_js(tmp_path)) == self.backend_released(environment, approval)

    def test_the_default_development_container_releases_it(self, tmp_path):
        assert run(tmp_path).returncode == 0
        assert "featureFlags: { rmsDisplay: true }" in config_js(tmp_path)

    def test_production_without_approval_emits_no_flag_and_is_otherwise_unchanged(self, tmp_path):
        assert run(tmp_path, ENVIRONMENT="production", API_BASE_URL=PROD_URL).returncode == 0
        content = config_js(tmp_path)
        assert "featureFlags" not in content and "rmsDisplay" not in content and PROD_URL in content

    def test_approved_production_emits_it(self, tmp_path):
        assert run(tmp_path, ENVIRONMENT="production", API_BASE_URL=PROD_URL, **{self.APPROVAL: "1"}).returncode == 0
        assert "featureFlags: { rmsDisplay: true }" in config_js(tmp_path)

    def test_both_flags_are_one_object_and_the_file_stays_valid(self, tmp_path):
        run(tmp_path, ENVIRONMENT="development", NOMINAL_FREQUENCY_MANUAL_OVERRIDE_ENABLED="1")
        content = config_js(tmp_path)
        assert "featureFlags: { nominalFrequencyOverride: true, rmsDisplay: true }," in content
        assert content.count("featureFlags") == 1 and content.count("{") == content.count("}")

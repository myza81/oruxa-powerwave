"""RMS Waveform Toggle R3 -- the configuration of the RMS display's resource limits.

The defaults are the owner's approved INITIAL DEV values (2026-11-29; DEV VPS: 2 vCPU, 3,819 MiB, no swap, no container limits, other
applications on the host). They are configurable, they are not production sizing, and the three admission estimates are the figures this
slice VERIFIED against the real allocation path (DataFrame-backed inputs, isolated process, peak working set) and enlarged by a margin.
"""

from __future__ import annotations

from dataclasses import replace

import pytest

from app.config import RMS_DISPLAY_ENV_FIELDS, ConfigurationError, RmsDisplayLimits, Settings, load_settings

MIB = 1024 * 1024
BASE_ENV = {"STORAGE_PATH": "/data"}
SIGNING_KEY = {"RELAY_REVIEW_SIGNING_KEY": "test-only-relay-review-signing-key-0123456789"}
PRODUCTION = {**BASE_ENV, **SIGNING_KEY, "ENVIRONMENT": "production", "CORS_ORIGINS": "https://powerwave.oruxa.uk"}

#: Measured by `backend/tests/perf` style isolated processes on DataFrame-backed arrays (Windows peak working set), the WORST of the repeats:
#: uniform 115.1-117.4, irregular 49.1-52.4, eligibility steps 17.1-17.4 bytes per sample. See RMS_DISPLAY_R3_CACHE_GOVERNOR_2026-11-29.md.
MEASURED_WORST = {"uniform": 117.4, "irregular": 52.4, "eligibility": 17.4}


class TestApprovedInitialValues:
    def test_the_defaults_are_the_owners_initial_dev_limits(self):
        limits = RmsDisplayLimits()
        assert limits.cache_bytes == 128 * MIB
        assert limits.eligibility_cache_entries == 4096
        assert limits.workspace_quota_percent == 50 and limits.workspace_quota_bytes == 64 * MIB
        assert limits.max_entry_bytes == 32 * MIB
        assert limits.transient_budget_bytes == 256 * MIB
        assert limits.max_concurrency == 1
        assert limits.max_inflight == 8
        assert limits.eligibility_max_inflight == 2
        assert limits.max_irregular_samples == 1_000_000
        assert limits.queue_timeout_s == 15.0

    def test_settings_carry_them_and_load_settings_keeps_them_when_nothing_is_stated(self):
        assert Settings.__dataclass_fields__["rms_display"].default_factory is RmsDisplayLimits
        assert load_settings(BASE_ENV).rms_display == RmsDisplayLimits()

    def test_every_limit_has_an_environment_variable(self):
        assert sorted(f for f, _ in RMS_DISPLAY_ENV_FIELDS.values()) == sorted(RmsDisplayLimits.__dataclass_fields__)

    def test_every_limit_can_be_overridden_from_the_environment(self):
        env = {**BASE_ENV, "RMS_DISPLAY_CACHE_MB": "64", "RMS_DISPLAY_ELIGIBILITY_CACHE_ENTRIES": "100", "RMS_DISPLAY_WORKSPACE_QUOTA_PERCENT": "75",
               "RMS_DISPLAY_MAX_ENTRY_MB": "16", "RMS_DISPLAY_TRANSIENT_BUDGET_MB": "128", "RMS_DISPLAY_MAX_CONCURRENCY": "2",
               "RMS_DISPLAY_MAX_INFLIGHT": "5", "RMS_DISPLAY_ELIGIBILITY_MAX_INFLIGHT": "3", "RMS_DISPLAY_MAX_IRREGULAR_SAMPLES": "500000",
               "RMS_DISPLAY_QUEUE_TIMEOUT_S": "2.5", "RMS_DISPLAY_UNIFORM_BYTES_PER_SAMPLE": "150",
               "RMS_DISPLAY_IRREGULAR_BYTES_PER_SAMPLE": "70", "RMS_DISPLAY_ELIGIBILITY_BYTES_PER_SAMPLE": "25"}
        limits = load_settings(env).rms_display
        assert (limits.cache_mb, limits.eligibility_cache_entries, limits.workspace_quota_percent, limits.max_entry_mb) == (64, 100, 75, 16)
        assert (limits.transient_budget_mb, limits.max_concurrency, limits.max_inflight, limits.eligibility_max_inflight) == (128, 2, 5, 3)
        assert (limits.max_irregular_samples, limits.queue_timeout_s) == (500_000, 2.5)
        assert (limits.uniform_bytes_per_sample, limits.irregular_bytes_per_sample, limits.eligibility_bytes_per_sample) == (150, 70, 25)

    @pytest.mark.parametrize("name, value", [
        ("RMS_DISPLAY_CACHE_MB", "abc"), ("RMS_DISPLAY_CACHE_MB", "0"), ("RMS_DISPLAY_CACHE_MB", "-4"), ("RMS_DISPLAY_QUEUE_TIMEOUT_S", "0"),
        ("RMS_DISPLAY_WORKSPACE_QUOTA_PERCENT", "101"), ("RMS_DISPLAY_MAX_CONCURRENCY", "0"), ("RMS_DISPLAY_MAX_INFLIGHT", "0"),
        ("RMS_DISPLAY_MAX_ENTRY_MB", "100"),                  # larger than one workspace's quota
        ("RMS_DISPLAY_UNIFORM_BYTES_PER_SAMPLE", "x"),
    ])
    def test_an_unusable_value_is_a_configuration_error(self, name, value):
        with pytest.raises(ConfigurationError):
            load_settings({**BASE_ENV, name: value})

    def test_the_in_flight_limit_cannot_be_below_the_compute_slots(self):
        with pytest.raises(ConfigurationError):
            RmsDisplayLimits(max_concurrency=4, max_inflight=3)


class TestTheAdmissionEstimatesCoverTheMeasuredAllocation:
    """The owner approved 120 / 45 bytes per sample 'subject to verification that they cover the actual allocation path'. The verification
    (R3) measured 117.4 and 52.4: 45 did not cover the irregular path and 120 covered the uniform one by 2%, so the defaults are the
    measured worst case plus roughly 10%. They stay configurable."""

    def test_the_defaults_cover_the_worst_measured_figure_with_a_margin(self):
        limits = RmsDisplayLimits()
        assert limits.uniform_bytes_per_sample >= MEASURED_WORST["uniform"] * 1.08
        assert limits.irregular_bytes_per_sample >= MEASURED_WORST["irregular"] * 1.08
        assert limits.eligibility_bytes_per_sample >= MEASURED_WORST["eligibility"] * 1.08

    def test_the_owners_original_irregular_figure_would_not_have_covered_it(self):
        assert 45 < MEASURED_WORST["irregular"]

    def test_the_uniform_capacity_is_two_mebi_samples_not_the_theoretical_2_24_million(self):
        limits = RmsDisplayLimits()
        assert limits.transient_budget_bytes // limits.uniform_bytes_per_sample == 2 * 1024 * 1024
        assert limits.transient_budget_bytes // 120 == 2_236_962                        # the theoretical figure at the owner's 120

    def test_the_largest_cacheable_series_fits_the_largest_eligibility_reservation(self):
        limits = RmsDisplayLimits()
        samples = limits.max_entry_bytes // 8
        assert samples * limits.eligibility_bytes_per_sample <= limits.transient_budget_bytes


class TestProductionIsNotReleasedUntilTheOwnerApprovesItsSizing:
    def test_development_and_test_environments_are_released(self):
        assert load_settings(BASE_ENV).rms_display_released

    def test_production_is_not_released_by_default_and_still_starts(self):
        settings = load_settings(PRODUCTION)
        assert settings.is_production and not settings.rms_display_production_approved and not settings.rms_display_released

    def test_production_is_released_only_by_the_explicit_approval(self):
        assert load_settings({**PRODUCTION, "RMS_DISPLAY_PRODUCTION_LIMITS_APPROVED": "1"}).rms_display_released
        assert not load_settings({**PRODUCTION, "RMS_DISPLAY_PRODUCTION_LIMITS_APPROVED": "0"}).rms_display_released

    def test_the_approval_variable_changes_nothing_outside_production(self):
        assert load_settings({**BASE_ENV, "RMS_DISPLAY_PRODUCTION_LIMITS_APPROVED": "1"}).rms_display_released

    def test_limits_can_be_replaced_without_touching_the_rest(self):
        assert replace(RmsDisplayLimits(), cache_mb=64).cache_bytes == 64 * MIB

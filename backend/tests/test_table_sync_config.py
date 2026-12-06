"""S5a-1: the synchronised-table limits (`TableSyncLimits`) and their environment variables -- defaults, overrides and refusal of nonsense at start-up."""

from __future__ import annotations

import pytest

from app.config import ConfigurationError, Settings, TableSyncLimits, load_settings, load_table_sync_limits


def test_defaults_are_the_documented_initial_dev_values():
    d = TableSyncLimits()
    assert (d.cache_mb, d.workspace_quota_percent, d.max_entry_mb, d.transient_budget_mb, d.max_builds, d.max_participants, d.queue_timeout_s,
            d.build_bytes_per_row) == (64, 50, 32, 128, 1, 64, 10.0, 64)
    assert d.cache_bytes == 64 * 2**20 and d.workspace_quota_bytes == 32 * 2**20 and d.max_entry_bytes == 32 * 2**20 and d.transient_budget_bytes == 128 * 2**20


def test_every_variable_overrides_its_field():
    env = {"TABLE_SYNC_CACHE_MB": "256", "TABLE_SYNC_WORKSPACE_QUOTA_PERCENT": "75", "TABLE_SYNC_MAX_ENTRY_MB": "100", "TABLE_SYNC_TRANSIENT_BUDGET_MB": "512",
           "TABLE_SYNC_MAX_BUILDS": "3", "TABLE_SYNC_MAX_PARTICIPANTS": "16", "TABLE_SYNC_QUEUE_TIMEOUT_S": "2.5", "TABLE_SYNC_BUILD_BYTES_PER_ROW": "48"}
    limits = load_table_sync_limits(env)
    assert (limits.cache_mb, limits.workspace_quota_percent, limits.max_entry_mb, limits.transient_budget_mb, limits.max_builds, limits.max_participants,
            limits.queue_timeout_s, limits.build_bytes_per_row) == (256, 75, 100, 512, 3, 16, 2.5, 48)
    assert load_table_sync_limits({}) == TableSyncLimits()
    assert load_table_sync_limits({"TABLE_SYNC_CACHE_MB": "  "}) == TableSyncLimits()          # blank means "not stated"


@pytest.mark.parametrize("env", [
    {"TABLE_SYNC_CACHE_MB": "lots"},
    {"TABLE_SYNC_QUEUE_TIMEOUT_S": "soon"},
    {"TABLE_SYNC_CACHE_MB": "0"},
    {"TABLE_SYNC_MAX_BUILDS": "-1"},
    {"TABLE_SYNC_WORKSPACE_QUOTA_PERCENT": "101"},
    {"TABLE_SYNC_MAX_ENTRY_MB": "40"},                                   # larger than one workspace's quota (50% of 64)
    {"TABLE_SYNC_CACHE_MB": "16", "TABLE_SYNC_WORKSPACE_QUOTA_PERCENT": "100", "TABLE_SYNC_MAX_ENTRY_MB": "32"},        # larger than the cache itself
])
def test_nonsense_is_refused_at_start_up(env):
    with pytest.raises(ConfigurationError):
        load_table_sync_limits(env)


def test_settings_carry_the_limits_from_the_environment(tmp_path):
    settings = load_settings({"ENVIRONMENT": "development", "STORAGE_TYPE": "local", "STORAGE_PATH": str(tmp_path), "TABLE_SYNC_CACHE_MB": "96",
                              "TABLE_SYNC_MAX_ENTRY_MB": "24"})
    assert isinstance(settings, Settings) and settings.table_sync.cache_mb == 96 and settings.table_sync.max_entry_mb == 24
    assert load_settings({"ENVIRONMENT": "development", "STORAGE_TYPE": "local", "STORAGE_PATH": str(tmp_path)}).table_sync == TableSyncLimits()


def test_a_bad_value_stops_the_application_from_starting(tmp_path):
    with pytest.raises(ConfigurationError):
        load_settings({"ENVIRONMENT": "development", "STORAGE_TYPE": "local", "STORAGE_PATH": str(tmp_path), "TABLE_SYNC_MAX_BUILDS": "0"})

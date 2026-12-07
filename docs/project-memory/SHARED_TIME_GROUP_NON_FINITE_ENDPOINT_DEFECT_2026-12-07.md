# Shared defect — a non-finite coverage endpoint makes the Time Group derivation raise (registered 2026-12-07)

Status: **registered, not changed** (DEC-221 Amendment 11). Kept distinct from the C-1 correction; no Table-specific workaround or replacement grouping exists.

**Affected shared component.** `app.domain.time_grouping.derive_time_groups`, through `_absolute_interval` (`start_time + timedelta(seconds=elapsed_end_seconds)`), reached by `app.services.synchronization_service.list_time_groups`, `_group_lookup` and every caller of them (Waveform synchronisation, the Time Group endpoint, the synchronised Table).

**Reproduction (synthetic).** A recording in the workspace whose metadata has `elapsed_end_seconds = float("nan")` (or `inf`) and a recorded absolute `start_time`; call `list_time_groups(workspace_id=…, source_registry=…)`. Test: `backend/tests/test_table_sync_c1_characterisation.py::test_a_non_finite_coverage_endpoint_stops_the_shared_time_group_derivation_itself`.

**Existing behaviour.** `ValueError: cannot convert float NaN to integer` (an infinity raises `OverflowError`) propagates out of the derivation.

**Potential impact.** The derivation takes the whole workspace's recordings, so one such recording would make every group-dependent request of that workspace fail (Waveform time groups and manual alignment, the synchronised Table), not only the recording's own. **No current importer produces the condition** (per the S5a-1 closure assessment); it needs a hand-built or future importer's metadata.

**Suggested future investigation scope.** (1) Confirm in each importer that `elapsed_start_seconds` / `elapsed_end_seconds` are always finite (and what happens for an all-NaN time column); (2) decide where a non-finite endpoint should be refused — at import, or by demoting the recording to an elapsed-only singleton in the derivation like a missing `start_time`; (3) add a regression test for the chosen behaviour. The time-of-day pass uses plain float arithmetic and is not affected the same way.

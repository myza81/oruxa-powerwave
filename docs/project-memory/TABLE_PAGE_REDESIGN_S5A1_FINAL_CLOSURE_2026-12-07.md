# Table Page Redesign — S5a-1 final closure: C-1 correction and C-8 assessment-only mode (2026-12-07)

Status: **S5a-1 backend: COMPLETE** (all approved requirements implemented and verified; see section 11 for what is not claimed). Local only: nothing pushed, merged or deployed; DEV stays on `4db7cd911ac757580328986a7340e6c520cc1835`. S5b (frontend) is **not authorised**. Authority: [DEC-221 Amendment 11](DECISIONS.md#amendment-11-2026-12-07-s5a-1-final-closure--c-1-through-c-8-approved-c-1-correction-and-c-8-demand-driven-index-construction-authorised). Supersedes sections 3 (C-1) and 5 (C-8) of the [closure record](TABLE_PAGE_REDESIGN_S5A1_CLOSURE_2026-12-07.md), which stay unedited as the history of the pre-correction behaviour. Frontend contract: [TABLE_PAGE_REDESIGN_S5B_BACKEND_CONTRACT_2026-12-07.md](TABLE_PAGE_REDESIGN_S5B_BACKEND_CONTRACT_2026-12-07.md).

Tags: `[DECISION]` owner-approved · `[FACT]` implemented / measured · `[LIMITATION]`.

## 1. Final decision record `[DECISION]`

| # | Decision | State |
|---|---|---|
| C-1 | Gate 1 = authoritative timing of every member (anchor, provenance, basis, origin, finite coverage endpoints); no scan of an inactive member's native axis. Gate 2 = participants only, in full at activation | **implemented** (`54b39d2`) |
| C-2, C-3, C-4, C-7 | accepted as implemented | unchanged |
| C-5 | accepted as implemented; importer behaviour preserved | **no production change** |
| C-6 | shared `_PROFILE_LOCK`, computed outside the lock, no S5-specific serialisation | unchanged (`dc93d6c`) |
| C-8 | additive assessment-only mode inside the existing eligibility API; full preparation stays the default | **implemented** (`3619cd0`) |
| Shared defect | the shared Time Group derivation raises on a non-finite `elapsed_end_seconds` | registered separately ([record](SHARED_TIME_GROUP_NON_FINITE_ENDPOINT_DEFECT_2026-12-07.md)); **algorithm not changed** |

## 2. C-1 correction

`table_sync_eligibility._gate_timing` no longer calls `build_time_info` for a non-participating member. For every member it checks, in order: time-basis mismatch (`mixed_time_bases`), anchor authority (`timestamp_anchor_not_authoritative` with the provenance reason), a missing origin and **finite, ordered coverage endpoints** (`timing_coverage_not_established`). `_gate_integrity` (Gate 2) is unchanged and applies to participants only. A group whose timing authority or coverage cannot be established is refused with its membership preserved and no replacement group. Provenance, anchor and coverage rules were not relaxed. 12 tests that encoded the old behaviour were updated (exactly the expected set); Oracle B (written for S5a-0, unmodified) now agrees with production on inactive members with no derived difference.

## 3. Inactive-member test matrix `[FACT]`

Bridge BR (5–24 ms) between A (0–9 ms) and C (20–29 ms), which do not overlap each other (`test_table_sync_c1_characterisation.py`).

| Condition on BR | BR inactive (A, C participate) | BR a participant (with A) |
|---|---|---|
| invalid anchor | refused, Gate 1 `timestamp_anchor_not_authoritative` | same |
| reconstructed timing provenance (CSV style) | refused, Gate 1 `timestamp_anchor_not_authoritative` / `reconstructed_timestamp_axis` | same |
| non-finite interior sample, finite endpoints | **eligible** | refused, Gate 2 `unsupported_time_axis` |
| duplicate keys | **eligible** | refused, Gate 2 `duplicate_timestamp_keys` |
| non-monotonic axis | **eligible** | refused, Gate 2 `non_monotonic_timestamp_axis` |
| native axis longer than 104 days | **eligible** | refused, Gate 2 `unsupported_time_axis` |
| non-finite / reversed coverage endpoint (forged metadata) | refused, Gate 1 `timing_coverage_not_established` | same |

Also proved: the inactive member's axis is never profiled (the profile function is instrumented; only A and C are profiled) and contributes no row (the union equals A + C exactly and equals Oracle B); activating a sample-ineligible member refuses the group with membership unchanged; an unrelated Time Group is independent of a refused one.

## 4. Grouping unchanged `[FACT]`

`git diff 080201c HEAD -- backend/app/domain/time_grouping.py backend/app/services/synchronization_service.py` is empty. The BEN5K corrupt-date group is still **one authoritative group that Table eligibility refuses** (closure record section 6, test unchanged and passing).

## 5. C-5 safeguards unchanged `[FACT]`

`git diff e019478 HEAD -- backend/app/services/table_sync_provenance.py backend/app/providers` is empty; the eight C-5 characterisation tests and the six BEN tests pass unchanged. Assessment-only cannot bypass provenance or sample integrity (test 18).

## 6. C-8 architecture

One additive request field, `build_index` (default `true`), on the existing `eligibility` endpoint; no new endpoint, service, job framework or infrastructure.

* **Mode B (default, omitted or `true`) — full preparation:** unchanged behaviour: assess, then `acquire_index` (single-flight, epoch, limits). It always re-validates the **current** state.
* **Mode A (`false`) — assessment only:** `assess()` runs both gates, derives a **static** `PreparationEstimate` from participant row counts, and calls `cache.peek()`, a read-only lookup that touches nothing but a `peeks` counter. It does not construct a `UnionIndex`, admit, evict, reserve a build slot or working memory, materialise a union timeline or value matrix, or extend an existing entry's life; it never fabricates a union row count (`exact_union_available` is true, and `timeline` present, only when a valid index already existed).

## 7. Final eligibility contract `[FACT]`

Request `{participants, build_index?, expected_group_revision?}`. Response: `status`, `refusals`, `tokens`, `group`, `participants`, plus `preparation {mode, state, exact_union_available, estimate}`; `timeline`, `time` and (full mode only) `diagnostics` only when an exact index exists. Full field list: [S5b contract](TABLE_PAGE_REDESIGN_S5B_BACKEND_CONTRACT_2026-12-07.md).

**Three separate dimensions:** engineering status (`status`, `refusals`) · preparation state (`prepared_new`, `prepared_existing`, `not_prepared`, `not_applicable`) · operational errors (HTTP: `409` revision, `422 table_sync_resource_limit`, `503 table_sync_busy`). `eligible` is never a promise that preparation succeeds.

## 8. Proof that assessment-only builds and admits nothing `[FACT]`

`test_table_sync_c8_assessment.py` (22 tests) and `TestPeekIsReadOnly`. Construction is counted by wrapping `UnionIndex.__init__`; admissions, evictions, leases, hits and LRU order come from the cache's own counters. Tests: no construction or admission (4/5); no eviction to make room, with a tight cache holding other groups (6); repeated assessments cause no churn and never extend an entry's life (7); an existing valid index is reported with its exact timeline without being touched (9); explicit refusals, no bypass of provenance or integrity (3, 18); missing union metadata is explicit (19). A deliberately broken assessment (one that secretly prepares) **is caught** by the counters (`TestTheInstrumentationCanFail`).

## 9. Full-preparation lifecycle and resources `[FACT]`

Preparation after assessments builds exactly one valid index (8); an invalid group cannot be prepared (10); a change after an assessment is detected before preparation, which uses the current state (11); a participant change replaces the slot's index (12); a channel-only change keeps reuse (13); `window` / `range` / `nearest` still obtain an index on demand (20); limits are enforced by preparation and only reported by assessment (14); a busy system is a `503` for preparation and not an assessment matter (15); single-flight holds with assessments running concurrently (16); workspace and page-session isolation (17); a workspace reset releases prepared indexes (additional test).

## 10. Measured comparison `[FACT]`

Source: `scripts/diagnostics/table_s5a1_c8_comparison.py`, evidence `evidence/table-s5a1-c8-comparison.txt` (stdout only, synthetic data, in-process API, Windows 11, 14 logical CPUs, no network / browser / DEV). Constructions are counted, not inferred. Sequence: activate recordings 2…7 of the seven-recording benchmark one at a time, then Synchronise and fetch the first window. Default provisional limits throughout, except the ×10 rows (cache 128 MiB, quota 75 %, entry 48 MiB, working memory 192 MiB — the defaults refuse ×10; **the defaults are unchanged**).

| | FULL (every selection builds) | ASSESSMENT-ONLY + one preparation |
|---|---|---|
| ×1 (228,976 rows): index constructions / admissions / evictions | 6 / 6 / 5 | **1 / 1 / 0** |
| ×1 per-step API latency (median, warm steps) | 66.5 ms | **34.7 ms** |
| ×1 final preparation / first window / whole sequence | – / 56.8 ms / 439 ms | 67.0 ms / 51.1 ms / **338 ms** |
| ×10 (2,289,760 rows): constructions / evictions | 6 / 5 | **1 / 0** |
| ×10 per-step latency (median warm) | 306.7 ms | **40.4 ms** |
| ×10 whole sequence | 1,946 ms | **770 ms** (final preparation 301 ms) |
| 4 groups × 6 selection changes: constructions / evictions | 24 / 20 | **4 / 0** (4 explicit preparations) |
| 40 random subsets of the benchmark group, then Synchronise | 40 builds, 39 evictions, 1,779 ms | **1 build, 0 evictions, 735 ms** |
| dense / sparse coincidence ×1 (224,000 rows): constructions | 6 / 6 | **1 / 1** |

Assessment latency: warm API about 15 ms (framework floor about 8 ms; service level 0.5–0.7 ms), cold (profiles not yet computed) 41 ms at ×1 and 258 ms at ×10; reporting an existing index adds nothing measurable. Memory: the tracemalloc peak and the reserved working-memory peak are **the same for both patterns** (×1 5.9 MiB / 14.0 MiB; ×10 58.0 MiB / 139.8 MiB) because the final preparation dominates it — C-8 does **not** lower peak memory, it removes five wasted constructions, their evictions and the CPU they cost. Resource-limit refusal under the defaults at ×10: assessment answers `eligible`, `not_prepared`, `within_configured_limits: false` with the reason in 180 ms and no construction; full preparation is refused `422 table_sync_resource_limit` in 14 ms with nothing built. Concurrency (8 threads, 40 requests, half preparing): one construction (single-flight), four waits; the median assessment latency under that load (87 ms) equals the control without any preparation (84 ms), so it reflects eight threads sharing one interpreter and not waiting for a build.

## 11. O3 cache and shared profile-cache results; independent oracle

The 30 O3 cache tests (single-flight, epoch invalidation, leases, budgets), the 14 shared profile-cache concurrency tests (9 of which fail on the unfixed code) and the lock-discipline guards pass unchanged. The oracle comparison (Oracle A / B / O1, seeded randomised scenarios) passes with no derived difference. See closure record sections 1–2 for the lock numbers.

## 12. Regression

**Full backend** (code at the final tip before this record, `pytest -p no:cacheprovider --junitxml … `): **19,819 collected — 19,312 passed, 507 skipped, 0 failed, 0 errors, 28 warnings** (67 min 43 s). Per-test comparison with the accepted baseline (`080201c`: 18,705 tests, 0 failures, 434 skipped): **no baseline test missing, no test changed outcome; 1,114 tests added, none failed.** The 28 warnings come from seven pre-existing files (COMTRADE import / distance zones / compliance); none from an S5 test. **Focused browser** (Table specs, time-reference interpretation, source removal lifecycle, post-upload readiness, UAT-002 / UAT-003; isolated ports; frontend untouched): **238 passed, 15 skipped by design, 0 failed**; no tracked file modified. The earlier 53 baseline-identical failures of the full browser suite (NF recording-details 40, RMS toggle 7, data-issues 4, sticky header 1, sampling-rate 1) are not in this subset and are unchanged, since no frontend file changed. S3 / S4 independent tables and Waveform are unaffected: no file of theirs changed except the lock in `table_data_service._profile_for`; their suites pass.

## 13. Registered defects and technical debt

Shared Time Group `ValueError` on a non-finite `elapsed_end_seconds` (not changed); private-helper coupling S3 / S4 ↔ S5; duplicated S4 error classes; importer provenance limits (U-7); the baseline browser failures above; the remaining browser performance assessments; mandatory production sizing and release-readiness assessment before PROD (limits are provisional DEV settings).

## 14. Files and commits

Production: `app/api/v1/table_groups.py`, `app/schemas/table_sync.py`, `app/services/table_data_service.py` (lock, earlier), `table_sync_cache.py` (`peek`, epoch), `table_sync_eligibility.py` (C-1), `table_sync_service.py` (assessment). Commits on `feature/table-s5a1-sync-engine-20261206` after `e019478`: `dc93d6c` shared lock · `0db353a` characterisations · `76baafa` fixture warning · `2ca5a13` closure docs · `efc8b01` scan record · `cee7d2a` decisions · `54b39d2` C-1 + tests · `3619cd0` C-8 + tests · `a02075b` comparison script and evidence · (this record).

## 14a. DEC-222 `[FACT]`

`scripts/publication_confidentiality_scan.py --range 4db7cd9..HEAD --baseline 4db7cd9` (the published S4 candidate as baseline; the private deny-list kept in a scratch directory outside the repository, matched text never printed), run on the tip `2f5471c` before this paragraph: **28 commits scanned (messages, every added line of every file version, file names), 922 deny-list terms, 10 generic rules — no findings; 0 binary files added or modified.** 14 distinct deny-list terms occur in the published baseline tree itself (generic words) and are reported as already public, not as findings. Every fixture and benchmark is synthetic; the comparison evidence is derived figures printed to stdout. No private identifier, path, event data or configuration was introduced. This paragraph is the only text added after the scan.

## 15. Not claimed `[LIMITATION]`

Browser-side rendering performance of a synchronised table; behaviour on a production host or under production concurrency; the numbers are one machine, in-process; the estimate is static and cannot predict momentary cache or slot availability; the importers' provenance limits stand.

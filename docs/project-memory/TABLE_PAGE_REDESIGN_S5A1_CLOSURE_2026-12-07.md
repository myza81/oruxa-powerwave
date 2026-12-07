# Table Page Redesign — S5a-1 closure: shared-cache correction and implementation confirmations (2026-12-07)

> **Superseded in part (2026-12-07):** sections 3 (C-1) and 5 (C-8) describe the behaviour BEFORE the owner-approved correction and are kept for traceability; the implemented state is in the [final closure](TABLE_PAGE_REDESIGN_S5A1_FINAL_CLOSURE_2026-12-07.md).

Status: **S5a-1 remains COMPLETE WITH CONDITIONS.** The owner-authorised shared-cache correction is implemented and validated locally; the accepted confirmations are recorded; C-1, C-5 and C-8 are clarified **without any behaviour change** and await owner review. Nothing pushed, merged or deployed; DEV unchanged. S5b is not authorised. Authority: [DEC-221 Amendment 10](DECISIONS.md#amendment-10-2026-12-07-s5a-1-closure--the-shared-axis-profile-cache-correction-authorised-c-2-c-3-c-4-c-6-c-7-dispositioned-c-1-c-5-c-8-under-review). Parent record: [TABLE_PAGE_REDESIGN_S5A1_2026-12-06.md](TABLE_PAGE_REDESIGN_S5A1_2026-12-06.md).

Tags: `[DECISION]` owner-approved · `[FACT]` implemented / measured · `[REVIEW]` clarification awaiting the owner · `[LIMITATION]`.

## 1. The shared profile-cache correction (owner-authorised)

**Defect.** `table_data_service._profile_for` kept per-recording axis profiles in the module dict `_PROFILE_CACHE` and pruned it by iterating the dict while other request threads inserted. It is used by every Table service (independent window / range / nearest, the synchronised path).

**Reproduction against the unmodified shared code (tip `e019478`).** 8 threads × 400 operations each = 3,200 operations per scenario, a 1 µs interpreter switch interval, 40 groups = 80 profiles against a 64-entry cache (constant pruning):

| Scenario | Errors before | Errors after |
|---|---|---|
| 1 independent versus independent (profile, window, range, nearest) | **123** (`dictionary changed size` 92, `keys changed` 31) | **0** |
| 2 independent versus synchronised | **35** (the S5-only lock never covered the independent callers) | **0** |
| 3 synchronised versus synchronised | 0 (protected by the S5-only lock) | **0** |

No deadlock or timeout (every thread finished) in any run. The earlier 1,264-error figure (8 threads, 16,000 calls, direct `build_time_info`) is the same defect measured with a different workload.

**Correction (commit `dc93d6c`).** One `threading.Lock`, `_PROFILE_LOCK`, guards every access to `_PROFILE_CACHE` — the lookup, the pruning iteration, the eviction and the insertion. It is a **leaf lock**: nothing else is acquired while it is held and no profile computation, `build_time_info` or `_profile_for` call happens inside it (AST test), so there is no lock ordering to get wrong. It is **not held across `_compute_profile`** (one pass over a time axis): a cold profile of one recording never delays a lookup of another. Two threads that miss on the same recording may both compute its profile — the computation is pure and the results are equal — and the later insertion replaces the earlier (tested: eight simultaneous misses give eight equal profiles and one cache entry). The computation, the returned profiles, the cache key (revision, base, row count), the FIFO eviction at 64 entries and every public function are **unchanged**; no importer, timestamp authority, Time Group or Waveform file was touched; no new concurrency framework.

**Removal of the S5-specific lock.** The `_PROFILE_LOCK` / `_time_info` wrapper added in `8c98315` to `table_sync_eligibility` is **removed** (a test asserts it no longer exists): it was only a partial, duplicate protection, and it serialised the whole profile computation. The synchronised path now calls `build_time_info` directly, like every other caller. No second lock remains; the O3 cache keeps its own single condition variable for its own, distinct purpose (single-flight, leases, epochs, budgets); its lock is never held while `build_time_info` runs, and `_PROFILE_LOCK` is a leaf, so the two cannot deadlock.

**Validation (all pass; 9 of the 14 new tests FAIL on the unmodified code).** `tests/test_shared_profile_cache_concurrency.py` and `tests/profile_cache_harness.py`: independent / independent, independent / synchronised, synchronised / synchronised, three workspaces at once, pruning while reading, simultaneous cold creation of 40 profiles (a barrier releases all threads at the same instant) compared with the single-threaded profiles, eight threads missing on one recording, **response and profile equivalence** during a stress run (`fetch_table_window` and the profile equal their single-threaded values in every comparison of the 1,200 stress operations), a time-reference change recomputing the profile, and lifecycle churn through the HTTP API (six reader threads on independent and synchronised endpoints while another deletes recordings and resets a workspace: only `200 / 404 / 409 / 422` appear, never a `500`, and every thread finishes). Three structural guards pin the lock discipline: every use of the dict is inside the lock; the lock is not held while a profile is computed (a warm lookup completes while a cold profile is being computed); it is a leaf lock. The existing 30 O3 cache tests (single-flight, epoch invalidation, resource budgets, leases) and the lifecycle tests pass unchanged, so those guarantees are intact.

**Contention and latency (in-process, 14 logical CPUs; `scratchpad` harness, numbers reproducible with `profile_cache_harness.py`).**

| | original (no lock) | shared lock |
|---|---|---|
| warm lookup, 229k-row recording / 2.29M rows | 4.0 µs / 4.5 µs | 4.2 µs / 4.5 µs |
| cold profile, 229k rows / 2.29M rows (one thread) | 7.97 ms / 92.9 ms | 8.01 ms / 76.8 ms |

Mixed independent + synchronised workload, 80 profiles / 64 entries, default switch interval: 1 / 4 / 8 / 16 threads — about 1,000 lock acquisitions per run; **mean wait 0.3 / 0.6 / 0.9 / 0.6 µs, p95 ≤ 1.7 µs, maximum 22.7 µs; mean hold 3.5–8.0 µs, maximum 199 µs; time spent waiting 0.01–0.12 % of thread time; zero errors at every thread count.** A pathological artificial case (eight threads doing nothing but warm lookups in a tight loop while one cold profile is computed) completes 2.06 million lookups in the window without the lock and 32 thousand with it, and the cold profile takes 2.4 s without and 14 ms with: the lock hands the interpreter to the computing thread more often. This is an artefact of the spin loop (no request thread behaves so), reported for completeness; it shows no contention cost on realistic traffic. Under the 1 µs stress the synchronised-only scenario took 95 s instead of 125 s: the old S5-only lock held across the whole profile computation was the more expensive protection.

`[FACT]` The correction is complete for every caller the application has (`grep` finds one consumer of `_PROFILE_CACHE`, `_profile_for`, itself reached only through `build_time_info`); it does not claim to cover scenarios that do not exist, and the matrix above is the set of scenarios it was exercised in, not a proof of absence. The pre-existing, **separate** observation that the shared Time Group derivation raises on a non-finite `elapsed_end_seconds` is reported in section 6 and not changed.

## 2. Accepted confirmations

| # | Disposition | Implementation state |
|---|---|---|
| **C-2** explicit participants | accepted | The client declares participants and channels; the backend validates every participant against the authoritative group derived for that workspace (`table_group_participant_invalid`), every channel against its recording, and a window column against the declared set. A client never supplies or overrides a group relationship (a test sends a participant of another group, another workspace's id, a duplicate, none, too many). |
| **C-3** `group_span_exceeds_transport` | accepted | Retained, with explicit refusal naming the recording and every recording staying available as an independent table. |
| **C-4** transport margin | accepted in principle | Documented below. The frontend formatter is not changed. |
| **C-6** temporary serialisation lock | superseded | Removed (section 1). |
| **C-7** workspace epoch invalidation | accepted | Retained; recovery contract below. |

**C-4 — the exact boundary.** The S3 / S4 formatter computes `origin_frac_ns + elapsedNs` (absolute) or `origin_time_of_day_ns + elapsedNs` in one JavaScript number, then `Math.floor(total / 1e9)`. For that sum to be an exactly represented integer, `|origin part + key|` must not exceed `2^53 − 1 = 9,007,199,254,740,991`. Gate 2 therefore refuses a participant when `|offset|`, `|offset + first key|` or `|offset + last key|` exceeds, **in nanoseconds**:

| Basis | Limit `L` | Why |
|---|---|---|
| absolute | `2^53 − 1 − 999,999,999 = 9,007,198,254,740,992` (about 104.25 days) | the largest origin sub-second part is 999,999,999 ns |
| time of day | `2^53 − 1 − 86,399,999,999,999 = 8,920,799,254,740,992` (about 103.25 days) | the largest origin clock part is 86,399,999,999,999 ns |

The bound is **symmetric** (`abs()`): a key before the group origin (a recording whose samples precede its own start) is limited to `−L`. For a negative total the formatter's floor division carries correctly (`floor(−1.5) = −2`; tested with exact integers), and `|frac + key| ≤ |key| + 999,999,999 ≤ 2^53 − 1`. Boundary tests: at `L` accepted, `L + 1 ns` refused (absolute, positive); one millisecond inside accepted and one millisecond outside refused (negative; a millisecond margin because a float64 time axis cannot carry a single nanosecond near 9e15); 120 days refused; nothing is truncated or shifted; the independent tables show every sample unchanged. Positive and negative offsets of the ORIGIN itself are non-negative by construction (the group origin is the earliest recorded start).

**C-7 — stale-revision behaviour and the S5b recovery contract.** `[FACT]` No stale index is inserted after an invalidation: a request reads the workspace epoch **before** it reads the workspace; the cache refuses to build or insert for a request whose epoch has moved (also for a waiter), and a build that finishes after an invalidation is discarded. No stale result is returned as current: `expected_group_revision` is compared with the freshly derived tokens on every operation. The response is `409 table_group_revision_changed` carrying the **current** `tokens`. `[S5b]` Recovery: on that `409` the client performs **one** `eligibility` call to obtain the current status and tokens, applies the state rules (section 6 of the parent record), and retries the user's action **once**; a second consecutive `409`, a `table_sync_busy`, or a `table_sync_resource_limit` is shown to the user (with `Retry-After` honoured, at most once automatically) and never retried in a loop. A spurious `409` can occur only in a race with a removal / re-interpretation / reset in the same workspace and costs one extra request.

## 3. Clarification C-1 — inactive-member axis `[REVIEW]`

**Principle (U-1).** Gate 1: authoritative timing anchors and coverage of every member. Gate 2: native sample-union integrity of participants. An inactive member contributes no samples.

**Where the timing relationship comes from.** The authoritative Time Group derivation (`derive_time_groups`) uses only three metadata facts of a member: its timing reference, its `start_time`, and its `elapsed_start_seconds` / `elapsed_end_seconds` (the interval `[start + elapsed_start, start + elapsed_end]`, plain `datetime` arithmetic). It never reads a sample. So "can this member relate other recordings" is decided by those endpoints and the anchor, not by its sample axis. **Where the implementation goes beyond it:** `table_sync_eligibility._gate_timing` additionally calls `build_time_info(active)` for a non-participating member, which scans the WHOLE native axis (`table_data_service._compute_profile`) and raises for a non-finite value or a value beyond the transport range.

| Condition (inactive member) | Timing relationship invalid? | Sample-union / transport representation invalid? | Current behaviour (inactive) | Same member as participant | Test |
|---|---|---|---|---|---|
| invalid timestamp anchor | **yes** — the anchor is the relationship | yes (anchor untrusted) | refused, Gate 1 `timestamp_anchor_not_authoritative` | same | `c1_characterisation[invalid_anchor]` |
| non-finite sample inside the axis (finite endpoints) | **no** — the interval comes from the endpoints; the member still bridges | **yes** | **refused**, Gate 1 `timing_coverage_not_established` | refused, Gate 2 `unsupported_time_axis` | `[non_finite_sample_inside_the_axis]` |
| missing / unreliable coverage endpoints | **yes** — but the shared derivation already excludes such a member: no `start_time` → an elapsed-only singleton, never a bridge | n/a | never reaches S5 as a member | — | `test_a_missing_start_time_demotes…` |
| non-finite `elapsed_end_seconds` | **yes** | n/a | **the shared derivation raises** (`cannot convert float NaN to integer`) for the whole workspace — pre-existing, shared with Waveform, no importer produces it today; **not changed** | — | `test_a_non_finite_coverage_endpoint_stops…` |
| duplicate canonical keys | no | yes (participants only) | **eligible** | refused Gate 2 `duplicate_timestamp_keys` | `[duplicate_keys]` |
| non-monotonic axis | no | yes (participants only) | **eligible** | refused Gate 2 `non_monotonic_timestamp_axis` | `[non_monotonic_axis]` |
| "unsupported canonical precision" | — | — | not a separate condition: the canonical key is an exact integer; importer precision limits are never refusals. The only "unsupported axis" tests are the two rows above and below | — | — |
| native elapsed values beyond the transport range (> 104 days) | **no** — datetime arithmetic is exact; the member still bridges | **yes** (its samples could not be transported) | **refused**, Gate 1 `timing_coverage_not_established` | refused, Gate 2 `unsupported_time_axis` | `[native_axis_longer_than_104_days]` |
| group-relative offset beyond the transport range | no | participants only | **not checked** for an inactive member (two inactive 90-day members chain a group to 180 days; participants near the origin → eligible) | refused Gate 2 `group_span_exceeds_transport` | `test_an_inactive_member_far_from_the_group_origin…` |
| valid anchor and coverage, otherwise unsupported sample axis | **no** | yes | same as rows 2 and 7: **refused at Gate 1** | refused Gate 2 | — |

**Comparison with the principle.** Duplicate keys, non-monotonic axes and a group-relative offset already follow it (inactive: not an obstacle). **Rows 2, 7 and the last row do not:** an inactive member with a valid anchor and valid coverage endpoints is refused only because its samples (which are never read) could not be transported. `[REVIEW]` Recommended policy for the owner's decision (not implemented): for a **non-participating** member Gate 1 checks the anchor, the origin and **finite coverage endpoints** (the facts the shared derivation uses) and does **not** scan the sample axis; the whole-axis profile is then required only when the member becomes a participant (Gate 2, as today). Effect: rows 2, 7 and "valid anchor with an unsupported axis" become eligible for an inactive bridge; nothing else changes. Risk: none for the union (an inactive member contributes no key and its axis is never read); the group relationship it establishes is exactly the one the shared derivation already trusts. Code touched if approved: the non-participant branch of `_gate_timing` (about eight lines) and its tests. **C-1 behaviour is unchanged until the owner decides.**

## 4. Clarification C-5 — CSV / Excel and BEN provenance `[REVIEW]`

**The earlier statement is corrected.** The S5a-1 record said the guard refuses "any recorded interval on an absolute or time-of-day axis" and that this is conservative — "some genuine recordings … refused". The end-to-end analysis below shows that, for an absolute or time-of-day axis, **a recorded interval exists only when the source's repeated timestamps were spread**; no known legitimate native recording is refused. The statement of conservatism is withdrawn.

**Evidence (real conversion path; `test_table_sync_c5_characterisation.py`, 8 tests).** In `time_axis_interpreters`, `resolved_interval_seconds` is produced only by `detect_repeated_timestamp_precision_loss` for the absolute and time-of-day (`partial`) families: when no timestamp repeats it returns `interval None` (a requested interval is dropped), and the conversion then builds every sample time as `stamp + position-in-bucket × interval`.

| Case asked | Possible in metadata? | What the importer records | Guard |
|---|---|---|---|
| 1 original authoritative timestamps preserved unchanged | yes | `time_provenance native`, interval **None**, `reconstructed False` | **eligible** (tested, CSV and Excel) |
| 2 interval supplied only as supplementary metadata | not retained | the interval is **dropped** when nothing repeats (tested: interval `None`) | eligible |
| 3 interval used to reconstruct missing timestamps | no such operation for absolute / time-of-day | — | — |
| 4 interval used to spread repeated timestamps | yes — the only case | inferred: `reconstructed`, `reconstructed True`, interval set; user-supplied: `user_specified`, **`reconstructed False`**, interval set | **refused** (`reconstructed_timestamp_axis`); the duplicates the spreading removed would otherwise look like a clean axis |
| 5 interval inferred from original timing | yes, same detector | `reconstructed True` | refused |
| 6 original native timestamps independently available | in the preparation session only (raw bytes, never mutated); **not** in the recording metadata or provenance | no flag says the stamps repeated; no copy kept | cannot be consulted |

So the cases are distinguishable **by the interval itself**, which is the only retained evidence, and the `reconstructed` flag is wrong only for the user-supplied-interval variant of case 4 (the documented gap). No heuristic is needed and no importer is touched; the fail-closed principle applies to case 4 only, correctly. Affected cases of the guard, exactly: a CSV / Excel recording whose source timestamps repeated and were spread (inferred or user interval).

**BEN SubBen undecodable trigger fraction (`test_table_sync_closure_ben.py`).** The trigger time is nine bytes: six calendar bytes and three base-100 sub-second digits (hundredths, 1e-4 s, 1e-6 s). *Undecodable* means a digit ≥ 100. The importer then keeps the validated date and whole second (verified UTC) and emits the warning `trigger_fraction_undecodable`; **the stored anchor's sub-second part is `.000000`** (`BenTriggerTime.microsecond is None` and `as_utc()` uses `microsecond or 0`): the importer states "no sub-second value is invented", but the stored instant is a zero that is not the recorded fraction, indistinguishable from a genuine `.000000` except through the diagnostic. The date and second remain valid; the authoritative derivation still places the recording (second-level interval overlap); the sub-second part is lost, so every canonical key is wrong by the lost fraction (tested: 5 ms for a 5 ms fraction; up to just under 1 s in general), which makes exact-key alignment meaningless. **The refusal is consistent with the approved invalid-timestamp policy** (a placeholder / fabricated component of the anchor is never authoritative). Exact affected cases: SubBen files whose trigger digits include a value ≥ 100 (the file imports; the recording is shown as independent tables; a synchronised group containing it is refused with reason `anchor_sub_second_dropped`). Recommended policy: **keep as is.** C-5 eligibility is **not** broadened or relaxed.

## 5. Clarification C-8 — eligibility, index construction and the S5b request pattern `[REVIEW]`

**What the current `eligibility` request does, in order** (measured, in-process, benchmark 7 recordings): (1) resolve the authoritative group (`list_time_groups`); (2) validate the declared participants and every channel; (3) the **lightweight assessment** — Gate 1 for all members and Gate 2 for participants, using the shared S3 profiles: **0.4–0.9 ms warm** (first call with cold profiles 17.7 ms at ×1, 119.7 ms at ×10 — the same profiles an independent Table page computes when it opens, so normally warm); (4) **full participating-axis validation** is part of (3) (profiles are whole-axis); (5) **union-index construction + cache admission** — **20.0 ms at ×1, 196.7 ms at ×10** (a hit: 0.02 ms), transient memory up to 14 MiB (×1) / 140 MiB (×10 estimate); (6) the response. The **first window** then costs 13–15 ms. `window`, `range` and `nearest` already build the index on demand: a first window with no prior `eligibility` costs 33 ms (×1) / 211 ms (×10). Under the default limits a ×10 group is refused after 272 ms (assessment, then refusal before any allocation).

**Costs of the two patterns** (a user activating recordings 2 to 7 one at a time; every participant-set change is a new revision):

| | Pattern A: every `eligibility` builds | Pattern B: assessment only until Synchronise / first window |
|---|---|---|
| per toggle ×1 / ×10 | 16–22 ms / 145–209 ms | 0.4–0.9 ms / 0.4–0.7 ms |
| six toggles total ×1 / ×10 | 120 ms / 1,104 ms (six builds, peak working memory up to 140 MiB at ×10) | 3.2 ms / 2.7 ms (no build) |
| Synchronise button responsiveness | the cost of a build on every selection change | immediate; the build is paid once, when synchronisation is requested |
| channel activate / deactivate (same participant set) | a hit, 0.02 ms | same |
| speculative / background construction | every toggle builds an index that the next toggle discards | none |
| repeated eligibility, unchanged selection | a hit; both gates re-run (12 ms API, ≈ 8 ms framework floor) | same, cheaper (no cache touch) |
| cache churn | one slot per group, each toggle replaces the previous revision (builds ×6, memory bounded, CPU wasted) | none until needed |
| memory | transient build memory at every toggle | transient memory only at the build |
| duplicate validation work | the window re-runs the gates (0.5 ms) either way | same |
| first-window latency | 13–15 ms after the build | the build (20 / 197 ms) plus the window, in one request |
| resource-limit feedback | at every toggle (late, after the assessment) | at the Synchronise request; the retained / working-memory estimate is computable from row counts without any array, so an estimate-only answer is possible without building |
| loading / cancellation | a build in flight per toggle; the cache coalesces identical requests (single-flight) but a superseded selection still finishes its build | one explicit loading state; nothing to cancel before the user asks |
| several simultaneous groups | N builds queue through one build slot on every selection change | builds only for groups the user synchronises |

`[REVIEW]` Assessment: S5b should **not** call a building `eligibility` on every channel-selection event. Pattern B matches the owner's wish to avoid expensive work before synchronisation is requested and costs about 0.5 ms per toggle against 20–210 ms. It needs **no endpoint redesign to be usable**: the existing `eligibility` is the right call **at the moment the user presses Synchronise** (Pattern A semantics, once), and a purely lightweight answer for the selection-change events would be a small additive option on `eligibility` (for example "assess without building") — a design change the owner has not approved, so **nothing was changed**. Until the owner decides, the contract for S5b is: do not issue `eligibility` per toggle; issue it when synchronisation is requested.

## 6. Authoritative grouping versus Table eligibility (BEN5K; report wording corrected)

The S5a-1 report said two unrelated corrupt-date recordings "are not grouped". **That wording was imprecise and is corrected: they ARE grouped by the authoritative Time Group derivation, and Table synchronisation of that group is REFUSED.** Demonstrated with the real BEN5K importer (`test_table_sync_closure_ben.py`): two recordings with corrupt trigger dates (month 13; 30 February) and a user-assigned UTC offset both carry the importer's 1970 sentinel; `list_time_groups` returns **one** group `{one, two}` (membership: unchanged, shared); `evaluate` returns `refused` with `timestamp_anchor_not_authoritative` / `importer_fallback_timestamp` for each, **the group's member list is exactly the authoritative one** (nobody removed, no other group derived); a third, valid BEN5K recording stays its own authoritative group and is eligible. For BEN SubBen the same holds (section 4). **No change to the shared Time Group algorithm was introduced:** `git diff 080201c HEAD -- backend/app/domain/time_grouping.py backend/app/services/synchronization_service.py` is empty; the only shared code changed in S5a-1 and its closure is the lock inside `table_data_service._profile_for` (and additive wiring).

## 7. Provisional DEV resource limits and the production assessment

`[DECISION]` The defaults are retained provisionally and unchanged: cache 64 MiB; workspace quota 50 %; largest entry 32 MiB; working memory 128 MiB; one build slot; 64 participants; queue timeout 10 s; construction estimate 64 B per native row. They are initial DEV validation settings, **not production sizing**; no limit was raised to accommodate a larger synthetic benchmark; no infrastructure file was changed; no deployment gate was added. **Registered, mandatory before any PROD release:** a production sizing and release-readiness assessment covering actual host resources, the existing application workloads (including the RMS display's cache and working memory), concurrent users, cache memory, temporary construction allocations and the safe-refusal behaviour (`422` / `503`) under those limits, with the owner's approval of the resulting values.

## 8. Technical debt registered (not resolved here)

Private-helper coupling between S3 / S4 and S5 (`_time_origin`, `_elapsed_ns_array`, `_resolve_signal`, `_resolve_elapsed`, `schemas.table_time._exact`, `providers.ben.parser._read_trigger_time` — it avoids duplicated engineering rules; a future interface-hardening task may expose public interfaces); the duplicated S4 error classes in `errors.py`; the importer provenance limitations (U-7); the existing baseline browser failures (NF recording-details 40, RMS toggle 7, data-issues 4, data-preparation sticky header 1, sampling-rate format 1); the remaining browser performance and compatibility assessments; and the shared Time Group derivation's `ValueError` on a non-finite `elapsed_end_seconds` (section 3).

## 9. Regression and DEC-222

**Final full backend suite** (the code at `0db353a`, the project's own invocation `pytest -p no:cacheprovider --junitxml … -q`, run after the NF-3B guard reconciliation and the configuration tests, as the owner required): **19,779 tests, 0 failures, 0 errors, 507 skipped.** Compared by test id with the accepted baseline (S5a-0 tip `080201c`: 18,705 tests, 0 failures, 434 skipped): **no baseline test is missing, no test changed outcome, 1,074 tests were added and every one passed or skipped by design** (the 73 additional skips are the seeded random scenarios that have fewer than two participants or do not form one authoritative group). **Warnings:** the same two pre-existing sources as the baseline (`test_distance_dynamic_zones.py`: 10, `test_explicit_rx_geometry.py`: 1); one new warning source this run exposed (a class-scoped fixture in my oracle-comparison test) was fixed in `76baafa` — a test-only change; that file was re-run with warnings enabled and shows none. The NF-3B inventory guard, the configuration tests, the independent S3 / S4 services, the existing timestamp profiles, native sample-value equivalence, the time-range and nearest-row operations, the O3 union tests, and the cache lifecycle and concurrency tests are all part of this run and pass. The previous full run (19,731 tests, 1 failure) preceded the guard reconciliation; it is superseded.

**Focused browser regression against the corrected backend** (isolated ports, frontend byte-identical to the baseline; the Table specs `table-*`, the time-reference interpretation, source-removal lifecycle and post-upload readiness specs, which exercise the independent Table path that uses the corrected shared cache, the source-delete / time-reference hooks and UAT-002 / UAT-003): **238 passed, 15 skipped by design, 0 failed.** (The one intermittent of the previous run, `table-s3-data-viewer:139`, passed.) A further full browser run was not repeated: the correction is a lock inside one backend function and no frontend or endpoint changed; the 53 baseline-identical failures of the earlier full run are recorded in the parent record. Specs that write evidence screenshots into the repository were restored with `git checkout`; no screenshot is committed.

**DEC-222.** The reconstructed scan (`scripts/publication_confidentiality_scan.py`, the private deny-list kept in a scratch directory outside the repository, matched text never printed) was run over the **complete unpublished range against the published baseline**: `--range 4db7cd9..HEAD --baseline 4db7cd9` (the published S4 candidate, not an unpublished commit): 22 commits scanned (every message, every added line of every file version, file names, added binaries), 922 deny-list terms, 10 generic rules — **no findings; no binary file added or modified.** 13 deny-list terms occur in the published tree itself (generic words) and are reported as already public, not as findings. No private identifier, event data, private path or sensitive diagnostic output was introduced: every fixture is synthetic, and the new evidence consists of derived timing figures printed from stdout.

## 10. Files and commits

Branch `feature/table-s5a1-sync-engine-20261206` (tip before this record: `76baafa`; accepted tip at the start: `e019478`). Local only; the corrected S4 branch (`84477d3`) and the S5a-0 branch (`080201c`) are untouched; no earlier commit was rewritten.

| Commit | Content |
|---|---|
| `dc93d6c` | **the shared correction:** `table_data_service._PROFILE_LOCK`; the S5-only lock removed; `tests/profile_cache_harness.py` and `tests/test_shared_profile_cache_concurrency.py` (14 tests, 9 fail on the unfixed code) |
| `0db353a` | read-only characterisations: `test_table_sync_c1_characterisation.py` (8), `test_table_sync_c5_characterisation.py` (8), `test_table_sync_closure_ben.py` (6); the symmetric negative transport-bound test |
| `76baafa` | module-scoped benchmark fixture (warning fix, test only) |
| (final) | this record, DEC-221 Amendment 10, the S5a-1 record corrections, current state, handoff |

Production files changed in the closure: `app/services/table_data_service.py` (the lock, 9 lines of code) and `app/services/table_sync_eligibility.py` (the S5-only lock removed). No other application file.

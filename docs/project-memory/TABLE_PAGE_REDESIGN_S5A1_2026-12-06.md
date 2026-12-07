# Table Page Redesign — S5a-1: production backend synchronisation engine (2026-12-06)

> **Final state (2026-12-07):** the C-1 correction and the C-8 assessment-only mode are implemented; see the [final closure](TABLE_PAGE_REDESIGN_S5A1_FINAL_CLOSURE_2026-12-07.md) and the [S5b backend contract](TABLE_PAGE_REDESIGN_S5B_BACKEND_CONTRACT_2026-12-07.md). Where this record describes an inactive member's axis or a building `eligibility`, the final closure governs.

Status: **implemented and validated locally; nothing pushed, merged or deployed; DEV unchanged.** Authority: [DEC-221 Amendment 9](DECISIONS.md#amendment-9-2026-12-06-slice-s5a-1--u-1-to-u-8-approved-the-identity--lifecycle-and-transport-contracts-approved-s5a-1-production-backend-synchronisation-engine-authorised). Predecessor: [TABLE_PAGE_REDESIGN_S5A0_2026-12-06.md](TABLE_PAGE_REDESIGN_S5A0_2026-12-06.md). Frontend S5b is **not authorised and not started**; S5 is not complete because the backend is.

Tags: `[DECISION]` owner-approved · `[FACT]` implemented and verified · `[INTERPRETATION]` the implementation's reading of a decision (listed in Amendment 9) · `[LIMITATION]` · `[S5b]` what the frontend slice must do.

## 1. What was built

| Layer | Module | Role |
|---|---|---|
| Provenance (interim, replaceable) | `app/services/table_sync_provenance.py` | Is a recording's timestamp **anchor** authoritative? Reads retained metadata only; fails closed |
| Eligibility | `app/services/table_sync_eligibility.py` | The two gates, stable refusal codes, the revision tokens |
| Union index (O3) | `app/services/table_sync_union.py` | Implicit union of int64 key arrays + coincidence index: rank, key-at-row, windows, inclusive ranges, nearest row |
| Cache | `app/services/table_sync_cache.py` | Bounded, revision-aware, leased, single-flight, epoch-invalidated; its own budget (`TableSyncLimits`) |
| Service | `app/services/table_sync_service.py` | Timeline, window, range, nearest on top of the above; reuses S3 / S4 helpers |
| API | `app/api/v1/table_groups.py`, `app/schemas/table_sync.py` | Four additive POST operations; lifecycle hooks in the source / workspace routers |

`[FACT]` The group is **never derived here**: `resolve_group` calls the authoritative `list_time_groups` (the Waveform mechanism) and the declared participants must be members of it. The canonical key is the S3 / S4 composition (`build_time_info`, `_time_origin`, `_elapsed_ns_array`); a time the user chose is resolved by the S4 `_resolve_elapsed`; a column's values and non-finite states are the S3 ones plus `missing`. No importer, shared timestamp authority, Time Group derivation, Waveform endpoint or frontend file was changed (`git diff 84477d3 -- frontend` is empty; the only edits to existing backend files are the additive wiring listed in section 14).

## 2. Two-gate eligibility (U-1)

`[FACT]` Gate 1 — **every** member of the authoritative group (inactive bridges included): the member's time basis is the group's; its anchor is authoritative (section 3); it has a usable origin; a member that is *not* participating must also have an establishable timing coverage (its native axis is finite and carried exactly). Gate 2 — **participants only**: the axis is finite and exact (S3 profile), every key is representable relative to the group origin (section 5), it is non-decreasing and has no duplicate canonical key (Policy C). One failure refuses the **whole** group; no member is removed and no replacement group is computed; every native sample stays in the independent tables; other groups are unaffected. Fewer than two participants is `single_participant` (an ordinary table, nothing to refuse); an elapsed-only group is `not_applicable` (P-5). No coincident timestamp is not a reason to refuse.

`[FACT]` An inactive member with **duplicate or unordered keys remains a valid member** (its anchor and coverage are authoritative); activating it applies Gate 2 in full. Tested: valid bridge, invalid bridge (fallback anchor, non-finite axis), inactive duplicate, activation of an ineligible inactive member, invalid participant, unaffected independent groups.

`[INTERPRETATION]` An inactive member whose axis is non-finite or cannot be carried exactly "cannot establish trustworthy timing coverage" (U-1) and refuses the group at Gate 1 as `timing_coverage_not_established`. Oracle B (S5a-0) did not model this; the comparison tests derive the extra expected refusal from the member flags alone and the oracle was **not** modified.

## 3. Importer-specific provenance safeguards (U-2, U-3, P-1C, P-1D) and what remains open

`[FACT]` Eligibility follows the authority of the axis, not the format. All guards are in one module that a future shared provenance contract can replace.

| Source | Evidence used (existing, retained) | Result | Remaining gap (not repaired — importers unchanged) |
|---|---|---|---|
| COMTRADE | none exists; the DAT's own timestamps and the CFG start | eligible | no provenance: truncated fractional start digits (CFG digits 7–9) cannot be detected or recovered |
| BEN SubBen | `preparation_provenance.diagnostics` | eligible, except `trigger_fraction_undecodable` → refused (`anchor_sub_second_dropped`) | derived-start rounding (±1000/3 ns) is an importer property (Oracle A) |
| BEN5K | `trigger_timestamp_raw` (the original 9 bytes) validated with the **BEN parser's own trigger-date decoder** (`parser._read_trigger_time`) | valid date → eligible (a genuine 1970 passes); invalid date → refused `importer_fallback_timestamp`; undecodable fraction → refused; **bytes missing or unreadable → refused** `timestamp_provenance_not_established` | the importer sets no fallback indicator; validity is decidable only from the raw bytes |
| CSV / Excel | `time_provenance`, `time_family`, `time_interval_seconds`, `reconstructed` | native or user-specified date order → eligible; `reconstructed`, `index_only`, or **any recorded interval on an absolute / time-of-day axis** → refused `reconstructed_timestamp_axis` (the `reconstructed` flag alone is never trusted) | `reconstructed` is False when the user supplied the interval. **Corrected by the closure ([TABLE_PAGE_REDESIGN_S5A1_CLOSURE_2026-12-07.md](TABLE_PAGE_REDESIGN_S5A1_CLOSURE_2026-12-07.md) section 4): on an absolute / time-of-day axis an interval exists only when repeated stamps were spread, so no known native recording is refused.** |
| Excel numeric dates | as CSV; resolution is read from the recording's own `fraction_digits_exact` | **eligible** (U-3); millisecond resolution is reported as 3 digits and never as finer | the resolution is not recorded by the importer |

`[FACT]` BEN5K chain (the dangerous one) is tested end to end: a corrupt trigger date becomes a 1970 sentinel with no indicator; assigning a UTC offset makes it a valid absolute instant and would group two unrelated corrupt-date files; the guard refuses both whether the recording is active or inactive, for any offset. No second decoder was written (the oracle's own `ben5k_trigger_bytes_decode` is not imported by `app`).

`[LIMITATION]` Affected cases of the guards (see the closure record for the corrected analysis): a CSV / Excel recording whose repeated source stamps were spread (inferred or user interval); a BEN SubBen whose trigger fraction was undecodable (the stored anchor has a zero sub-second part that is not the recorded one); a BEN5K whose raw trigger bytes are not retained; and a recording whose provenance bag is not recognised (neither BEN nor a prepared CSV / Excel source). Everything else follows the evidence above. Importer metadata enhancements remain the separate U-7 workstream.

## 4. The O3 union index (U-4)

`[FACT]` One strictly increasing int64 key array per participant (group-origin-relative) plus the coincidence index: the sorted keys that two or more recordings share, their multiplicity and the running surplus. `rank(k)` = Σ_m count_m(< k) − surplus(k); `key_at(row)` is a binary search over the key space on `rank`; a window merges the next `n` keys of each recording (vectorised); a range is two ranks; nearest row resolves a tie to the earlier row and reports `outside_range` / `no_rows`. No dense value matrix exists anywhere. Preconditions (non-empty, int64, strictly increasing, within ±(2^53−1)) are asserted; arbitrary Python-integer bounds are clamped before any int64 operation; the union and eligibility modules contain no float conversion of a key (static test).

`[FACT]` Retained memory is the **canonical key arrays (8 B per participating native row)** plus **18–20 B per shared key** — the prototype's 0.09–2.6 MB figure counted only the second term. Both are accounted in the cache budget (section 7).

## 5. Timestamp transport (U-6)

`[FACT]` Exactly the S3 / S4 shape: `time.origin_epoch_s` + `time.origin_frac_ns` (absolute) or `time.origin_time_of_day_ns`, and every key a **signed integer number of nanoseconds relative to the group origin** in `elapsed_ns` (window) / `first_elapsed_ns`, `last_elapsed_ns`, `elapsed_ns` (range, nearest). The existing formatter (`origin_frac_ns + elapsedNs`, `Math.floor`) reproduces the canonical key exactly — tested with that arithmetic in integers, including negative keys, a UTC midnight crossing and a group-origin change. An absolute epoch nanosecond key is never one JavaScript number (it is about 1.77e18).

`[FACT]` Gate 2 refuses (`group_span_exceeds_transport`) a participant whose origin offset or whose first / last key relative to the group origin exceeds `2^53 − 1 −` the origin addend of the basis (999,999,999 ns absolute; 86,399,999,999,999 ns time of day — Amendment 9, interpretation 5). Tested at the limit (accepted), one nanosecond beyond (refused) and 120 days (refused); nothing is truncated or shifted; the independent tables still show every sample at its own native timestamp. A caller's own bound is resolved in Python integers and echoed only when exactly representable.

`[FACT]` Five things are kept apart: the **source precision** and the **importer-retained precision** (Oracle A, S5a-0), the **canonical comparison resolution** (1 ns, exact integer equality — no tolerance), the **transport safety** (the bound above, which does not establish nanosecond source precision) and the **recorder clock accuracy** (unknowable here; equal keys never prove physical simultaneity).

## 6. Group identity and revision contract

`[FACT]` `group_id` is the authoritative Time Group id (the earliest-starting member); the presentation namespace is `sync:<group_id>` (reported, never accepted). Backend validity is established by tokens derived from the **current** state on every request (every token includes the page-session identity; a display timezone is in none):

| Token | Covers | Use |
|---|---|---|
| `membership` | group id, origin recording, basis, the sorted member ids | did the authoritative group change |
| `participants` | per participant: id, created-at, native row count, **origin offset relative to the group origin**, timing revision; **order-independent** | exactly what the union index depends on — also the cache key |
| `timing` | every member's basis, origin, revision, interpretation | an inactive bridge's timing change is visible |
| `revision` | the three together | the single value a caller echoes as `expected_group_revision` |

| Change | membership | participants | timing | Index |
|---|---|---|---|---|
| a channel added / removed on a participating recording; column order | = | = | = | cache hit (no union work) |
| a participant added / removed | = | **≠** | = | new revision; the older revisions of the slot are removed |
| an inactive member joins the group | ≠ | = | ≠ | still valid unless the group origin moves |
| an inactive member's timing changes (its time basis, interpretation) | = | = | ≠ | still valid; Gate 1 is re-run on every request |
| the group origin changes (an earlier recording joins) | ≠ | **≠** | ≠ | rebuild; the old group id is `404`; **row ids are unchanged** |
| a recording's time interpretation changes | ≠ if the group changes | ≠ if it participates | ≠ | evicted by the hook and unreachable by key |
| a recording is removed / the workspace is reset | ≠ | ≠ | ≠ | evicted; a build in flight is discarded |
| another page session | all differ | all differ | all differ | separate entries and separate interpretations |
| the display timezone | = | = | = | cache hit |

`[S5b]` A row's identity is `row_id` (`a:<epoch_s>:<9-digit ns>` or `t:<unwrapped ns>`): it does **not** depend on the group origin, so a scroll anchor survives a group-origin migration; a retained filter is the canonical interval (resolved again with `range`), never a row index; a new, merged or split group starts with its complete native duration; a retained filter that now contains no sample yields an empty table and is never widened.

## 7. Cache, bounds and the default budget (section 11 of the brief)

`[FACT]` A separate budget from the RMS display's, on the same patterns (byte-capped LRU, per-workspace quota, leases with orphan accounting, late-discard epochs). Key: `(workspace, page session, group id, participants token)`. An entry is also proven to have been built from the very arrays the request holds (weak references). Inserting a new revision of a slot removes the older ones at once (no historical accumulation). Source removal, a time-reference change, a session clear and a workspace reset evict what they affect and bump the workspace epoch, so a build running for them is discarded (`409 table_group_revision_changed`) instead of inserted. Concurrent requests for one key share **one** build (a duplicate-build defect found by the lifecycle test and fixed: the flight is registered before the admission wait); different groups build concurrently up to `max_builds`. An index that cannot be admitted is refused (`422 table_sync_resource_limit`) **before** any allocation; one that is only momentarily blocked is `503 table_sync_busy` with `Retry-After`; nothing is ever built uncached or without a reservation, and every path releases (tested with an injected failure).

Configuration (`Settings.table_sync`, environment variables `TABLE_SYNC_*`; defaults are initial DEV values, **not** approved production sizing):

| Setting | Default | Meaning |
|---|---|---|
| `TABLE_SYNC_CACHE_MB` | 64 | total retained index memory |
| `TABLE_SYNC_WORKSPACE_QUOTA_PERCENT` | 50 | one workspace's share of the cache |
| `TABLE_SYNC_MAX_ENTRY_MB` | 32 | largest single index (about 3–4 million participating rows) |
| `TABLE_SYNC_TRANSIENT_BUDGET_MB` | 128 | working memory of builds in flight plus orphaned (evicted but leased) indexes |
| `TABLE_SYNC_MAX_BUILDS` | 1 | concurrent builds |
| `TABLE_SYNC_MAX_PARTICIPANTS` | 64 | participants in one synchronised table |
| `TABLE_SYNC_QUEUE_TIMEOUT_S` | 10 | bounded wait before `503` |
| `TABLE_SYNC_BUILD_BYTES_PER_ROW` | 64 | admission estimate of the transient memory of a build |

**Why these defaults (measured, section 10; evidence `evidence/table-s5a1-performance.txt`).** *Retained* memory per index is 8 bytes per participating native row (the key arrays) plus 18–20 bytes per shared key: 1.84 MiB for the 229k-row benchmark event (8.4 B per native row), 2.3 MiB for a worst-case fully coincident group of the same size, 18.4 MiB at ten times the benchmark, 55.3 MiB at thirty times. The 64 MiB cache therefore holds about 35 benchmark-size groups, and the 32 MiB workspace quota about 17. *Transient* memory while a build runs was measured at 18.1 B per native row (typical) and **at most 41.9 B** (a fully coincident group, tracemalloc; the process working set rose by 17.5 B per row at thirty times); the admission estimate is 64 B per row, 53 % above the worst measured, so that it never under-estimates. With one build slot the working-memory budget of 128 MiB admits about 2.09 million participating rows at once, which is also the figure the default limits accept (the benchmark event ×9 builds, ×10 is refused). One build slot because the process has two vCPU and shares the GIL: measured with 1 and with 2 slots, four cold groups took the same time (section 10). *Fit to the deployment model:* the DEV host has 2 vCPU and about 3.8 GiB without swap or container limits and hosts other applications; the RMS display already reserves up to 128 MiB of cache plus 256 MiB of working memory, so the synchronised tables add at most 192 MiB (64 + 128), 576 MiB in total for both features, about 15 % of the host, and only while they are in use. A larger group is refused explicitly and stays available as independent tables. To accept the 10× event the owner would set, for example, `TABLE_SYNC_CACHE_MB=128`, `TABLE_SYNC_WORKSPACE_QUOTA_PERCENT=75`, `TABLE_SYNC_MAX_ENTRY_MB=48`, `TABLE_SYNC_TRANSIENT_BUDGET_MB=192` (verified: the 10× event then builds an 18.4 MiB index). No compose, VPS or deployment file was changed.

## 8. API contract (the contract S5b consumes)

All operations are `POST /api/v1/workspaces/{workspace_id}/table-groups/{group_id}/…`, additive, read-only; `{group_id}` is the authoritative Time Group id. A client never supplies a group relationship, only the participants it declares; every participant must be a member of the group the server derives for that workspace. Every response repeats `group` (`group_id`, `sync_table_id`, `time_reference_type`, `kind`, `origin_source_id`, `member_ids`, `participant_ids`, `calendar_dates_verified`) and `tokens`.

| Operation | Request | Response |
|---|---|---|
| `eligibility` | `participants: [{source_id, channels: [{kind, name}]}]` (each ≥ 1 raw analog / digital channel), `expected_group_revision?` | `status` (`eligible` · `refused` · `single_participant` · `not_applicable`), `refusals[]`, `participants[]` (native rows, **own** `fraction_digits_exact`, `origin_offset_ns`, basis, `interpreted_by_user`), `time` (the S3 `TableTimeOut` of the group), `timeline` (`row_count`, `key_min_ns`, `key_max_ns`, `coincident_key_count`), `diagnostics` (`index_cache` hit / built, `build_ms`, `index_bytes`) |
| `window` | `participant_ids`, `columns: [{source_id, kind, name}]`, `offset`, `limit` ≤ 2000, `include_timestamps`, `include_native_indices`, `include_row_ids`, `expected_group_revision?` | `total_row_count`, `returned_row_count`, `time`, `elapsed_ns[]`, `row_ids[]?`, `native_indices {source_id: [row \| null]}`, `columns[]` (`source_id`, `kind`, `name`, `unit`, `values`, `exceptions [[row, state]]`), `diagnostics` |
| `range` | `participant_ids`, `start`, `end` (S4 absolute or time-of-day), `expected_group_revision?` | `row_start`, `row_end` (half-open), `row_count`, `from/to_elapsed_ns` (null when not exactly representable), `first/last_elapsed_ns`, `first/last_row_id` |
| `nearest` | `participant_ids`, `target`, `row_start`, `row_end?`, `expected_group_revision?` | `status` (`found` · `outside_range` · `no_rows`), `row`, `elapsed_ns`, `row_id`, `requested_elapsed_ns`, `coverage_first/last_elapsed_ns` |

Cell states: a finite number; `null` + `nan` / `pos_inf` / `neg_inf` (existing S3 states); `null` + **`missing`** (no native sample of that recording at that timestamp — never a zero, for analog and digital columns alike). Limits: ≤ 2000 rows, ≤ 256 columns, ≤ 250,000 cells, ≤ 64 participants. A column is identified by `(source_id, kind, name)`; two recordings may share a channel name.

Errors (`detail.code`):

| Code | HTTP | When |
|---|---|---|
| refusals (in `eligibility`, and in `table_group_not_synchronisable`) | 200 / — | `timestamp_anchor_not_authoritative` (+ `reason`: `importer_fallback_timestamp`, `anchor_sub_second_dropped`, `reconstructed_timestamp_axis`, `timestamp_provenance_not_established`), `timing_coverage_not_established`, `mixed_time_bases`, `unsupported_time_axis`, `group_span_exceeds_transport`, `duplicate_timestamp_keys`, `non_monotonic_timestamp_axis` — each with `gate` (1 / 2) and the recording id |
| `table_group_not_synchronisable` | 409 | a data operation on a refused / single-participant / elapsed-only group; carries `status`, `refusals`, `tokens` |
| `table_group_revision_changed` | 409 | `expected_group_revision` is stale, or the workspace changed during a build; carries the current `tokens` |
| `table_group_not_found` | 404 | unknown group id (also another workspace's) |
| `table_group_participant_invalid` | 422 | not a member, duplicate, none, more than the maximum, a window column of a non-participant |
| `table_sync_resource_limit` | 422 | the index cannot be built or retained within the limits |
| `table_sync_busy` | 503 + `Retry-After` | resources momentarily in use |
| reused S3 / S4 codes | 400 / 404 / 422 | `invalid_table_window`, `duplicate_table_channel`, `unsupported_table_signal`, `channel_not_found`, `channel_not_analog` / `_digital`, `invalid_table_time_range`, `table_time_basis_mismatch`, `table_time_ambiguous`, `table_time_outside_coverage` |
| unexpected | 500 `internal_error` | everything the request held is released |

## 9. Independent validation

**Oracle A (source → canonical).** Unchanged and re-run: the 588 S5a-0 oracle tests (including the importer-model checks against the real COMTRADE provider, BEN header / record, shared normalisation and openpyxl) pass in the full suite. The source-to-canonical limitations stay where S5a-0 recorded them and are **not** union-engine defects: COMTRADE CFG fractional digits 7–9 are truncated; BEN's derived start carries an exact ±1000/3 ns rounding (two physically coincident 4,800 Hz grids end up about 667 ns apart); Excel numeric dates are read at millisecond resolution. Nothing in S5a-1 changes an importer, so these remain.

**Oracle B and the O1 reference (canonical → production).** `tests/test_table_sync_oracle_comparison.py` (475 tests) feeds the production engine and Oracle B the **same canonical keys**, after proving that each member's keys equal what the production S3 / S4 authority composes for the recording built from them (so Oracle A's source effects cannot leak into this category). It compares exactly: eligibility status and refusal codes with the recording named, union keys, row count and order, per-participant native indices, missing-cell placement, values, row identities, window boundaries, inclusive ranges, nearest rows and independence of the input order. Cases: 300 clean and 150 defect-injected seeded scenarios (the seed is in the test id), 15 deterministic shapes (identical axes; 5 kHz against 1 kHz; non-coincident; three recordings on one instant; 1 ns / 100 ns / 1 µs near misses; 4,800 Hz non-integer interval; mixed 1,200 / 4,096 / 9,600 Hz; negative offsets; pre-1970 and far-future instants; a UTC-midnight crossing; different lengths; an inactive bridge; an inactive member with duplicate keys; a single participant), duplicate / disorder / unsupported-axis / invalid-anchor refusals, time of day (including a midnight crossing), and the pinned seven-recorder benchmark (223,883 union rows, 5,093 shared keys, windows at 43 positions compared with Oracle B). **Zero unexplained discrepancies.** One expected difference is derived from the member flags, not from the code under test: Oracle B (written before U-1) does not refuse an inactive member whose axis cannot be carried; Amendment 9 does (C-1). The oracle was **not modified**. `tests/test_table_sync_union.py` (398 tests) compares the bare engine with Oracle B, the brute-force union and a dense O1 reference built from numpy set arithmetic, including safe-integer boundaries (±(2^53 − 1)), arbitrary Python-integer bounds, 32 members and key sharing by five recordings.

**The comparison can fail.** `tests/test_table_sync_mutation_guard.py` (10 tests) breaks the production engine in nine ways (off-by-one native index, an exclusive upper bound, the later tie, lost coincidences, a one-nanosecond key shift, a missing cell filled with zero, a skipped Policy C refusal, a skipped anchor refusal) and requires the comparison to fail each time; the unmutated engine passes the same scenarios.

**Eligibility, lifecycle and concurrency.** `test_table_sync_eligibility.py` (53): both gates, every importer guard, the BEN5K chain, tokens. `test_table_sync_cache.py` (30): hits, identity, slot replacement, LRU, quotas, refusal before allocation, working-memory waits and 503, single flight (including the duplicate-build regression), deterministic refusal reaching every waiter, failure cleanup, orphan accounting, late discard, the stale-epoch regression. `test_table_sync_lifecycle.py` (25): source removal, workspace reset, workspace isolation, channel-only change, participant add / remove, new member, group-origin change, split, display timezone, time interpretation (page-local, session clear), concurrent builds and windows, resource limits through HTTP, an injected build failure that releases everything, the S3 profile-cache stress, and stale requests never resurrected. `test_table_sync_api.py` (23) and `test_table_sync_transport.py` (12): the endpoints, the missing-cell and non-finite states, revision guards, the Waveform alignment / t0 independence, time-of-day ambiguity, the openapi contract, the independent endpoints unchanged, and the transport contract with the frontend formatter arithmetic. `test_table_sync_config.py` (11): the limits. **1,037 new tests; 0 failures; the randomised ones skip a seed only when its scenario has fewer than two participants or the members do not form one authoritative group (73 skips of the first full run).**

## 10. Performance and resources

Evidence: `evidence/table-s5a1-performance.txt` (script `scripts/diagnostics/table_s5a1_performance.py`). All figures: **synthetic data, one process, one 14-logical-CPU Windows machine, warm file cache, medians of 7 runs, taken while two other long test suites were running**; "API" means a complete HTTP response through FastAPI's in-process TestClient (routing, validation, JSON), **not** a network or DEV measurement. Internal index latency and complete API latency are reported separately. Prototype figures of S5a-0 are not used.

| Representative workload (7 recordings, 228,976 rows) | Result |
|---|---|
| eligibility, both gates — first call (computes each axis profile) / warm | 43.8 ms / 0.6 ms |
| union index cold build / warm reuse (lookup + lease) | 29.6 ms / 0.03 ms |
| internal window of 200 rows (first / middle / distant) | 2.7 / 2.1 / 2.1 ms |
| internal window of 2,000 rows (maximum) | 5.7 ms each |
| internal inclusive range / nearest row / one key selection | 0.08 / 6.1 / 1.6 ms |
| service window, 14 columns × 500 rows: first / sequential page / distant | 12.9 / ≈ 10 / 9.0 ms |
| **API** cold eligibility + index build + timeline | 58.0 ms |
| **API** first window (8 columns × 500 rows, 96 KB) | 28.7 ms — **cold total 87 ms** |
| API warm window 500 rows / 2,000 rows × 8 columns (390 KB) | 27.6 / 55.1 ms |
| API range / nearest / eligibility warm (a cache hit, both gates re-run) | 20.5 / 26.2 / 19.3 ms |
| baselines: framework floor `GET /health` / independent S3 `table-window` (2 columns × 500) | 7.3 / 12.5 ms |
| **the first synchronised request of a fresh process** (framework warm-up + cold eligibility + build), then the first window | **322 ms + 22 ms = 344 ms** |
| add / remove a participant (whole index rebuilt) / group-origin change / channel-only change | 20.7 / 19.5 / 17.7 ms / a hit (0.03 ms) |

**The provisional 500 ms first-window target is met on the representative workload** (87 ms in a warm process, 344 ms for the very first request after a restart, including the framework's one-off warm-up of about 250–350 ms) **and at ten times the size** (API cold eligibility 361 ms + first window 28 ms = 389 ms). It is a provisional engineering acceptance target for this workload only; nothing is claimed for DEV, a network or a browser.

| Scale (fresh process each) | Native rows | Cold eligibility | Cold build | Window of 200 rows | Nearest |
|---|---|---|---|---|---|
| benchmark ×1 | 228,976 | 43.8 ms | 29.6 ms | 2.7 ms | 6.1 ms |
| ×10 | 2,289,760 | 237.6 ms | 297.5 ms | 3.2 ms | 7.1 ms |
| ×30 | 6,869,280 | 617.7 ms | 718.2 ms | 3.0 ms | 8.9 ms |

Window latency is **flat in the size** of the union (the merge reads only the next `n` keys of each participant); build time is linear (about 0.1 µs per row). Other workloads (scale-1 sized): fully coincident 33.7 ms build and 2.1 ms window; fully non-coincident and irregular similar; with **16 / 32 / 64 participants** the window of 200 rows takes 4.7 / 9.5 / 17.6 ms, the nearest row 11 / 21 / 47 ms and the build 30 / 53 / 103 ms — cost grows with the participant count, as documented.

**Memory, kept apart (fresh process per scale; working set sampled every 2 ms during the build).**

| | Native waveform arrays (existing, all columns) | Canonical key arrays (added) | Coincidence index (added) | Cached entry | Build transient (tracemalloc, typical / worst) | Process working set during the build | A 2,000-row window |
|---|---|---|---|---|---|---|---|
| ×1 | 7.0 MiB | 1.75 MiB | 0.10 MiB | 1.84 MiB | 4.0 MiB (18.1 B/row) / 41.9 B/row | +3.0 MiB | +2.7 MiB |
| ×10 | 69.9 MiB | 17.5 MiB | 0.97 MiB | 18.4 MiB | 39.5 MiB | +37.7 MiB | +2.8 MiB |
| ×30 | 209.6 MiB | 52.4 MiB | 2.9 MiB | 55.3 MiB | 118.5 MiB | +120.0 MiB (527 MiB peak) | +3.0 MiB |

After the build the process holds the cached entry (+19.3 MiB at ×10, +56.3 MiB at ×30); the response of a 500-row, 8-column window is 96 KB of JSON, of 2,000 rows 390 KB. The admission estimates are never below the measurement (14.0 / 139.8 / 419.3 MiB against 4.0 / 39.5 / 118.5 MiB).

**Default limits, explicitly.** ×1 to ×9 of the benchmark event build; **×10 is refused with `422 table_sync_resource_limit`** (estimated working memory 139.8 MiB against 128 MiB; estimated retained 32.2 MiB against 32 MiB) and **×30 is refused** (estimated retained 96.6 MiB against the 32 MiB entry limit; its real index would be 55.3 MiB). Both stay available as independent tables; the configuration in section 7 accepts them.

**Cache churn** (default limits, 120 groups of 2 × 60,000 rows): 34 entries and 31.1 MiB retained against a 32 MiB workspace quota after 86 LRU evictions, the limit never exceeded; a build that evicts costs the same as one that does not (8.2 against 8.5 ms median); re-requesting an evicted group is a 15 ms rebuild.

**Concurrency (one process, GIL-bound).** Four cold groups requested at once took 503 ms with one build slot and 473 ms with two (the framework warm-up dominates; builds are small): a second slot does not help on two vCPU. With a 1 ms queue timeout and one slot, two cold groups at once gave one `200` and one `503` with `Retry-After`, the retry succeeded and every reservation was released. One group requested cold by 16 threads built **once** (15 single-flight waits). 160 warm window requests across four groups sustained **38.9 requests/s** (8 client threads) with a median latency of 190 ms, p95 295 ms and a maximum of 530 ms: throughput does not scale with threads in this process, and a burst of simultaneous users queues. **Not measured:** the browser (frontend not built), the network, DEV, and the 150 MB browser-heap target.

## 11. Regression

**Backend, full suite, per test id against the accepted baseline.** Baseline = the S5a-0 tip `080201c`, run with `pytest -p no:cacheprovider --junitxml … -q` (the project's own options): **18,705 tests, 0 failures, 0 errors, 434 skipped**. S5a-1 = the code at `7cde2a3` (the last code change; every later commit adds only tests, a pin reconciliation, evidence and documents), the identical invocation: **19,731 tests, 1 failure, 507 skipped**. Comparison by test id: **no baseline test is missing; 1,026 tests were added and none of them failed; exactly one test changed outcome** — `test_nf3b_frequency_call_path_guard.py::TestTheInventoryIsExact::test_hard_coded_fifty_sixty_and_window_literals`. That guard pins the inventory of hard-coded `50` / `60` / window literals in `app/`; the new quota default `workspace_quota_percent = 50` (a cache share, unrelated to a frequency) is a second such literal in `config.py`, exactly like the RMS one. It is a contract pin, not a defect: the inventory entry was updated from 1 to 2 and classified `K` with a note naming both limits — the mechanism the guard documents — and the file then passes (22 tests). No other pin (routes, OpenAPI, copy) failed. The 11 configuration tests were written after that run and pass; a final run of every `test_table_sync_*` file, the guard and `test_main.py` on the tip passes (995 passed, 73 by-design skips). The related subset (timestamp, Time Group, Table, importer, source, workspace, synchronisation, per-unit-reference tests; 4,410 tests) also passed on an earlier tip (4,185 passed, 225 skipped, 0 failed).

**Browser, existing suites against the modified backend** (isolated ports, a frontend copy, no S5 frontend exists; 175 spec files, about 2,197 tests; the frontend is byte-identical to the baseline and never calls the new endpoints, so this exercises start-up, the new settings, and the source-delete / time-reference / workspace-reset hooks). Because the run was long and the host was suspended once, it was executed in two halves in parallel plus targeted re-runs; every spec file was executed. Result: **2,119 passed, 24 skipped by design, 54 failed in 7 spec files**:

| Spec file | Failed | Same failure on the S5a-0 baseline backend? |
|---|---|---|
| `nf2_recording_details_nominal_frequency.spec.js` | 40 | **yes** — identical in isolation (43 failed / 1 passed / 1 skipped on both, together with the two files below) |
| `data-issues-panel.spec.js` | 2 | **yes** (identical; the CSV recording item never appears) |
| `data-issues-estimate-fill.spec.js` | 2 | **yes** |
| `data-preparation-sticky-header.spec.js` | 1 | **yes** |
| `rms_waveform_toggle.spec.js` | 7 | **yes** — the same 7 tests, identical sets on both backends |
| `sampling-rate-format.spec.js` | 1 | **yes** (the 1/60 Hz rendering) |
| `waveform-top-toolbar-migration.spec.js` | 1 | **no failure on re-run** (48 / 48 passed on both backends in the re-run): a timing failure in the parallel half, not reproducible |

So **53 failures are pre-existing, reproduced identically on the baseline backend, and unrelated to S5a-1; 1 did not reproduce.** They are the already-known baseline failure families of the NF / RMS / data-preparation UI (see the accepted S3 / S4 records); none touches a Table, synchronisation, time-reference, source-removal or workspace-reset flow. The focused Table / time-reference / source-removal / upload specs were run again on the final tip: 237 passed, 15 skipped by design, 1 failed — `table-s3-data-viewer.spec.js:139` (scrolling to the final native sample), the intermittent already recorded for the accepted S3 / S4 work, which **passes when run alone on the same tip** (1 passed). It is an independent-table frontend spec and does not touch a synchronised endpoint. Specs that write evidence screenshots into the repository modified tracked PNG files during the run; they were restored (`git checkout`) and no screenshot is part of any commit.

**Existing S3 / S4 and Waveform compatibility.** The independent `table-window`, `table-range`, `table-nearest` and `GET …/table` endpoints are untouched (tests compare a window before and after synchronised operations, byte for byte); no Waveform file or endpoint changed, and the synchronisation (manual alignment, `t0`) tests show the synchronised table ignores them; UAT-002 / UAT-003 behaviour is covered by the passing `table-s4-*` specs.

## 12. DEC-222 confidentiality

`[FACT]` Only synthetic recordings and the pinned synthetic fixture are used; no private identifier, path, hostname or recording-derived value appears in a test, a document or an evidence file. The S5a-0 scan (`scripts/publication_confidentiality_scan.py`, private deny-list at run time, matched text never printed) was run over the whole unpublished range; result in section 13.

## 13. Files and commits

Branch `feature/table-s5a1-sync-engine-20261206` in its own worktree, from the S5a-0 tip `080201c`; all local, nothing pushed. The corrected S4 branch (`feature/table-s4-uat-cosmetic-01-20261206`, `84477d3`) and the S5a-0 branch are untouched.

| Commit | Content |
|---|---|
| `fc1e98f` | decisions: DEC-221 Amendment 9, plan section 10, specification note (documents only, before any production code) |
| `c26bad1` | two-gate eligibility, interim provenance guards, tokens, error classes, `TableSyncLimits` |
| `c162240` | production O3 union index |
| `8172473` | bounded revision-aware cache and runtime |
| `bc1dc42` | fix: single-flight registered before the admission wait |
| `5174a18` | service, schemas, four endpoints, lifecycle hooks, API and lifecycle tests |
| `feb806a` | oracle comparison, mutation guards, transport tests |
| `8c98315` | fix: serialise own calls into the S3 profile cache |
| `7cde2a3` | fix: epoch read before the workspace; stale requests never resurrect an index |
| `97c0d26` | performance evidence and harness, configuration tests, NF-3B literal-inventory reconciliation |
| (final) | this record, the DEC-221 interpretations, current state, handoff |

Production files: `app/services/table_sync_{provenance,eligibility,union,cache,service}.py`, `app/schemas/table_sync.py`, `app/api/v1/table_groups.py`; edits to `config.py`, `main.py`, `errors.py`, `api/v1/sources.py`, `api/v1/workspaces.py`. Tests: nine `tests/test_table_sync_*.py` files (1,037 tests), additions to `tests/table_s5_oracle/production_bridge.py`, one pin in `test_nf3b_frequency_call_path_guard.py`. Evidence: `evidence/table-s5a1-performance.txt`, `scripts/diagnostics/table_s5a1_performance.py`.

**DEC-222.** The reconstructed scan (`scripts/publication_confidentiality_scan.py`, private deny-list of 922 terms read at run time, never printed) was run over the **whole unpublished range against the published tree**: `--range 4db7cd9..HEAD --baseline 4db7cd9` (every commit message, every added line of every file version, file names, added binaries): **no findings; no binary file added.** 12 deny-list terms occur in the published tree itself (generic words) and are reported as already public, not as findings. The private S0–S3 history stays excluded: of the 18 commit ids in the private archive's mapping, 9 are absent from this repository (the original private stack) and 9 are the sanitised commits already on published branches. The performance evidence was captured from stdout only, so no warning or traceback carries a path.

## 14. Existing files touched (all additive)

`app/config.py` (`TableSyncLimits`, env loader, `Settings.table_sync`) · `app/main.py` (runtime on `app.state`, router) · `app/services/errors.py` (new classes at the end) · `app/api/v1/sources.py` (cache eviction on source delete, time-reference change, session clear; one dependency getter) · `app/api/v1/workspaces.py` (cache eviction on workspace reset). No S3 / S4 service, importer, Time Group, Waveform or frontend file is modified.

## 15. Limitations, risks and deviations

### 15.1 Readings of the approved decisions (dispositions of 2026-12-07: C-2, C-3, C-4, C-7 accepted; C-6 superseded; C-1, C-5, C-8 under review — see the closure record)

These are stricter than, or beyond, the words of the decisions; none blocks engineering; each is listed in Amendment 9 as an `[INTERPRETATION]`.

| # | Reading | Effect | Alternative |
|---|---|---|---|
| C-1 | An **inactive** member whose axis is non-finite or cannot be carried exactly refuses the group at Gate 1 (`timing_coverage_not_established`) — "cannot establish trustworthy timing coverage" | such a member also stays unusable as a bridge | tolerate it as long as its metadata interval is finite |
| C-2 | The participant set is **declared explicitly** by the caller and carried in every operation | a window of a column subset cannot change the union | infer it from the columns of each request (rejected: changes the row count) |
| C-3 | Group-relative transport failure is its own refusal `group_span_exceeds_transport` | S5b can tell "this recording is unusable" from "this group is too wide" | reuse `unsupported_time_axis` |
| C-4 | The transport bound leaves room for the origin part the existing formatter adds | stricter than `2^53 − 1` by ≤ 1 s (absolute) / ≤ 1 day (time of day) | the bare bound (a key at the edge would display inexactly) |
| C-5 | CSV / Excel with a recorded interval on an absolute / time-of-day axis (= spread repeated stamps), and a BEN SubBen with an undecodable trigger fraction, are refused | **under owner review (closure section 4): the CSV / Excel guard refuses only spread axes; the SubBen refusal follows the invalid-timestamp policy** | — |
| C-6 | ~~The synchronised path serialises its own calls into the S3 axis-profile cache~~ — **superseded 2026-12-07: the shared cache is corrected at its source and the S5-only lock is removed** (closure section 1) | — | — |
| C-7 | **Accepted 2026-12-07.** Cache invalidation is per **workspace epoch**: a source removal / time-reference change / session clear discards a build in flight for any group of that workspace (`409`, the caller reads again) | rare spurious `409` in a race; never a stale or resurrected index | finer-grained epochs |
| C-8 | The eligibility operation **builds** the index (a cold first call costs the build) | the first window is then cheap | build lazily on the first window |

### 15.2 Items outside this slice that need a decision

* **Production sizing.** The defaults are initial DEV values justified by measurement (section 7), not approved production sizing. Unlike the RMS display, **no production release gate was added** (the deployed PROD is a health skeleton; adding a gate would have been unrequested scope). Before any production release the owner must approve the limits, and a gate like `rms_display_released` should be added then.
* **The S3 axis-profile cache race** (15.3) — approval requested.
* The U-7 importer-metadata workstream (the gaps of section 3) remains separate and unstarted.

### 15.3 Change-governance report: the S3 axis-profile cache is not thread-safe — **RESOLVED 2026-12-07 (owner-authorised correction, commit `dc93d6c`; see the closure record)**

1. **Issue.** `app.services.table_data_service._profile_for` keeps per-recording axis profiles in the module-level dict `_PROFILE_CACHE` and prunes it by iterating the dict (`[k for k, … in _PROFILE_CACHE.items() if ref() is None]`) while other request threads may insert or pop.
2. **Evidence.** Reproduced (not hypothetical): 8 threads calling `build_time_info` on 80 recordings with a 1 µs switch interval gave **1,264 `RuntimeError: dictionary changed size during iteration` / `dictionary keys changed during iteration`** in 16,000 calls; with the lock described below, 0. The path is used by the independent S3 / S4 endpoints today (it is latent there: one user rarely produces simultaneous requests) and by the synchronised path on every request for every member.
3. **Proposed solution.** Guard the read-modify-write of `_PROFILE_CACHE` in `_profile_for` with a `threading.Lock` (and iterate over a copy). About five lines, no change of any returned value.
4. **Benefits.** The independent and synchronised paths become safe under concurrent requests; the synchronised path's own lock becomes unnecessary and can be removed.
5. **Risks.** A lock held for a dict operation (microseconds) and, on a cache miss, for the O(N) profile of one recording (about 25 ms for 229k rows); negligible.
6. **Expected impact.** None on any result. **Not implemented** (existing S3 function; approval required).

**Superseded interim mitigation.** `table_sync_eligibility._PROFILE_LOCK` (commit `8c98315`) protected only synchronised-versus-synchronised calls; it has been removed. The correction is the one proposed above, applied at `_profile_for`.

### 15.4 Limitations and risks (verified)

* **Private helper coupling** (registered technical debt, not resolved). The synchronised path imports the underscore-private `table_data_service._time_origin`, `_elapsed_ns_array`, `_resolve_signal`, `table_time_service._resolve_elapsed`, `schemas.table_time._exact` and `providers.ben.parser._read_trigger_time` so that no second rule exists. A rename in those modules breaks the synchronised path; the oracle comparison and the API tests would fail at once. A later slice may promote them to public names (requires approval, they are existing functions).
* **Concurrency model.** One process; request threads share the GIL, so concurrent throughput does not scale with cores (section 10).
* **Window cost grows with the participant count** (the merge reads the next `n` keys of every participant) and `nearest` performs about four key selections; measured in section 10. The default limit is 64 participants.
* **Gate 1 reads every member's axis once.** The first evaluation of a recording computes its S3 profile (one pass over its time axis); later calls are dictionary hits.
* **Defaults are small by design**: about 2.0 million participating native rows fit the working-memory budget, about 3–4 million the entry limit; the pinned benchmark event is 229 thousand, so the headroom is about 9×. A larger group is refused explicitly (`422 table_sync_resource_limit`) and stays available as independent tables.
* **Slots.** When a group id changes (a new earliest recording), the old group's entry is not touched until the LRU removes it (bounded by the cache cap).
* **Measurements** are in-process (FastAPI TestClient) on one machine with synthetic data: no network, no DEV, no browser. Frontend performance and the 150 MB browser-heap target are **not measured** (no frontend exists).
* `errors.py` contains duplicated S4 error classes from an earlier merge; they are not touched (a report item, not a fix).
* The importer-metadata gaps of section 3 remain; two recordings that are physically simultaneous but whose retained keys differ by importer rounding (for example a BEN-derived start versus a COMTRADE start) will not share rows — by decision (Option A, no tolerance).


## 16. Contract for S5b (frontend)

`[S5b]` The frontend slice (not authorised) consumes exactly the contract of sections 6 and 8. In particular:

1. **Declare** the participants (recordings with at least one active raw channel) with `eligibility`; show `refusals` with their recording and reason when `status` is `refused`; keep the recordings as independent tables then. `single_participant` / `not_applicable` are not errors.
2. **Send `expected_group_revision`** with every `window`, `range` and `nearest`; on `409 table_group_revision_changed` read the group again (the response carries the current tokens) and apply the state rules below.
3. **State** (U-5): compare `tokens`. Equal `participants` and `timing` → the table, filter and scroll anchor are valid. A group whose `membership` evolved coherently may keep valid state after `eligibility`; a new, merged or split group starts with its complete duration. A filter is kept as its canonical interval (the two times) and resolved again with `range`; a scroll anchor is a `row_id`. A filter that now contains no sample is an empty table, never silently widened.
4. **Render** with the existing formatter: `time` has the S3 `TableTimeOut` shape of the group; `elapsed_ns` values are signed offsets from the group origin. Time-of-Day: `group.calendar_dates_verified` is false and `time.kind` is `time_of_day`; show the date-neutral header and the approved note. Per participant `fraction_digits_exact` is the recording's own resolution; the table uses the largest, and never implies finer resolution for a coarser recording (the approved tooltip says so).
5. **Blank cells** are `values[i] === null` with `exceptions` state `missing`; `nan`, `pos_inf`, `neg_inf` keep their existing presentation; a valid zero is `0`. Use `native_indices` (null where missing) for the per-recording row correspondence.
6. **Errors** to display or handle: `table_group_not_synchronisable` (the 409 `refusals`), `table_sync_resource_limit` (show the message; the recordings stay independent), `table_sync_busy` (retry after `Retry-After`), `table_group_not_found` / `table_group_participant_invalid` (read the groups again).
7. **Row identity** across a group-origin migration is `row_id`; the transported offsets change by one constant when the origin changes.
8. Limits: `limit` ≤ 2000 rows, ≤ 256 columns, ≤ 250,000 cells per request, ≤ 64 participants.
9. The Waveform presentation (manual alignment, event t0, cursor, viewport) must stay out of every request: the backend ignores it and proves it (test), so sending it would be a defect.


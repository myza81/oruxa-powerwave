# Table Page Redesign — S5c: performance, scalability and lifecycle hardening (2026-12-09)

Status: **S5c-0 to S5c-5 executed; regression completed; verdict COMPLETE WITH CONDITIONS (section 21). Nothing pushed, merged or deployed** Local only: branch `feature/table-s5c-hardening-20261209` (a sibling worktree), created from the accepted S5b candidate `453d380`. Nothing pushed, merged or deployed; DEV stays on `4db7cd911ac757580328986a7340e6c520cc1835`; PROD unchanged. Authority: [DEC-221 Amendment 14](DECISIONS.md#amendment-14-2026-12-09-s5c--s5b-accepted-complete-at-453d380-s5c-methodology-p1p8-approved-s5c-performance-scalability-and-lifecycle-hardening-authorised) (P1 to P8). Parents: [S5b final closure](TABLE_PAGE_REDESIGN_S5B_CLOSURE_2026-12-07.md), [S5b acceptance](TABLE_PAGE_REDESIGN_S5B_ACCEPTANCE_2026-12-07.md), [S5a-1 final closure](TABLE_PAGE_REDESIGN_S5A1_FINAL_CLOSURE_2026-12-07.md), [S5 plan](TABLE_PAGE_REDESIGN_S5_PLAN_2026-12-06.md), [Design Specification](TABLE_PAGE_DESIGN_SPECIFICATION.md).

**Closure (2026-12-10).** The conditions of this record were taken up by S5c-6: OP-F1A, OP-B2, the WebKit root causes, the OP-B1 characterisation, the 60-minute soak and the closure regression are in the [S5c-6 closure record](TABLE_PAGE_REDESIGN_S5C_CLOSURE_2026-12-10.md) (DEC-221 Amendments 15 and 16). The measurements and conclusions in this record describe the tree `041aa83` and are not rewritten.

Central principle: **measure first, optimise second, preserve engineering correctness throughout.** Tags: `[FACT]` verified in this session · `[MEASURED]` a local measurement · `[PROVISIONAL]` a target, not a capability · `[LIMIT]` a stated limitation · `[DECISION]` an owner decision · `[PROPOSAL]` needs owner approval.

## 1. Baseline, references and isolation `[FACT]`

| Reference | Commit | State |
|---|---|---|
| Final S5b candidate (S5c base) | `453d380` | preserved; S5c branches from it |
| Sanitised S5b reference | `52ce4e2e` | preserved |
| Accepted S5a-1 backend | `f0a7c99` | preserved; `backend/app` is identical at the S5c start (tree `93758cbf…`) |
| S5a-0 | `080201c` | preserved |
| Corrected S4 | `84477d3` | preserved |
| Published DEV candidate | `4db7cd9` | unchanged |
| `origin/main` | `930c782` | fetched read-only; not touched |

The S5c worktree is a sibling of the others; no commit of the original private S5b lineage is an ancestor of it (`5886b15`, `5151a2b`, `1b619fc`, `aec8af8` are not ancestors), and no history was rewritten. IC01, IC03, Timestamp Display Standardisation and every other worktree were not touched.

## 2. Methodology decisions `[DECISION]`

P1 to P8 are recorded in DEC-221 Amendment 14 (workload classes W1 to W4, benchmarks BM-01 to BM-06, fixtures F0 to F6; provisional targets and mandatory invariants; environments E1 to E4, cache conditions C0 to C5, statistics; resources and memory; concurrency and lifecycle; browsers and network; evidence-driven optimisation governance; final acceptance). They are not restated here.

## 3. Reference benchmark environment `[FACT]`

Recorded without private identifiers or paths.

| Item | Value |
|---|---|
| CPU | Intel Core Ultra 7 265U, 12 cores / 14 logical processors (hybrid, thin-and-light class) |
| Memory | 15.4 GiB installed; **about 2.4 GiB available at the start** (a developer workstation with a browser, an editor, endpoint-security and sync software resident) |
| Storage | one NVMe-class SSD |
| Operating system | Windows 11 Pro, build 10.0.26300 |
| Python / libraries | CPython 3.12.10, numpy 2.4.6, pandas 3.0.2, FastAPI 0.141.1 (the repository's existing backend environment; nothing was installed) |
| Browsers (Playwright 1.62.1) | Chromium 151.0.7922.34 (headless shell and full); Firefox 153.0 and WebKit 26.5 downloaded in S5c-0 (the system certificate store was trusted; no verification was disabled) |
| Node | 24.15.0 |
| Execution | native on the host; backend and browser on one machine (E1 / E2); no container |
| Display | one integrated-graphics display at 60 Hz |
| Power | **on battery** from 19:48 on 2026-12-09 until 00:05 on 2026-12-10 (all backend, scale, lifecycle, soak, network and cross-scale measurements), on mains afterwards (the cross-browser specification runs and the regressions); Balanced power plan, not changed; the Kernel-Power log shows no sleep or resume event inside any run (hybrid-CPU frequency scaling and the power state are known sources of variability; comparisons were run in sequence on the same state) |
| Competing load | the workstation's ordinary resident software; no other heavy workload was run during a measurement |
| Application commit | `453d380` plus the S5c test-only harness |
| Runtime resource configuration | the accepted defaults of section 4 (no environment override) unless a run is labelled an alternative configuration |

`[LIMIT]` A 12-core hybrid laptop on battery with 2.4 GiB of free memory is **not** a production host. Local results characterise the implementation; they do not size production.

## 4. Resource defaults verified against the source `[FACT]`

Read from `backend/app/config.py` (`TableSyncLimits`) and `backend/app/services/table_data_service.py`. The owner's list omitted one value (`build_bytes_per_row`), recorded here.

| Limit | Value | Meaning |
|---|---|---|
| `cache_mb` | 64 MiB | total retained union-index cache |
| `workspace_quota_percent` | 50 % (32 MiB) | one workspace's share of the cache |
| `max_entry_mb` | 32 MiB | largest single retained index (compared with the **estimated** retention) |
| `transient_budget_mb` | 128 MiB | working memory for index builds |
| `max_builds` | 1 | concurrent builds |
| `max_participants` | 64 | participants in one request |
| `queue_timeout_s` | 10 s | wait for a build slot or a single flight before `503 table_sync_busy` |
| `build_bytes_per_row` | 64 | **admission estimate** of transient bytes per participating native row |
| window rows | default 500, maximum 2,000 | rows per request |
| window columns / cells | 256 / 250,000 | columns per request; rows × columns per request |
| retention estimate | 8 B per native row + 18 B × (rows − rows of the largest recording) + 4,096 B | the admission figure for the retained index |

**Predicted admission (before measuring).** Entry size: 8 T + 18 (T − max) + 4 KiB ≤ 32 MiB, so about 1.8 M native rows for two equal non-coincident recordings and about 2.4 M for a seven-recording shape in which the largest holds two thirds. Transient: 64 B × T ≤ 128 MiB, so T ≤ 2.10 M. The entry-size estimate therefore binds first. F3 is expected to be admitted, F4 and above refused.

## 5. Existing instrumentation reused `[FACT]`

* The eligibility and window responses carry `diagnostics`: `index_cache` (`hit` / `built`), `build_ms`, `index_bytes`. `[LIMIT]` `build_ms` is taken with `time.monotonic`, whose resolution on Windows is about 15.6 ms: a build of a few ms reports 0 and a 31 ms build can read 31 ms in steps. Client-side `perf_counter` timing is used for all latency statistics; the server value is shown only as the server's own account.
* The cache's own counters (`app.state.table_sync.stats()`: entries, retained / building / orphan bytes, workspace bytes, hits, misses, builds, single-flight waits, late discards, LRU / slot / lifecycle evictions, stale drops, busy and resource refusals, peak cached and building bytes, last build ms). Not exposed over HTTP; read in process by the harness. Cache conditions C0 to C5 are **proved from these counters**, never inferred from latency.
* Frontend: `wwTpSyncSnapshot()` (mode, controllers, `stats`: eligibility, assessments, preparations, discarded, recoveries, refusals) and the data layer's store registry; the S5b performance specification and its evidence.
* Playwright (Chromium CDP: heap, tracing, network emulation; Resource Timing and Playwright request sizes). No telemetry, diagnostic service or monitoring endpoint is added.

## 6. Fixtures and identities `[FACT]`

Deterministic synthetic fixtures (`backend/tests/table_s5c_bench/fixtures.py`, DEC-222: every number chosen there); identity is a SHA-256 over member ids, rates, channel counts and the little-endian int64 key bytes. Union counts are recomputed independently with `numpy.union1d`; the F1 family is also checked against the S5a arithmetic expectation. Pinned by `backend/tests/test_table_s5c_bench_fixtures.py`. The identity includes the channel count: the F1 identity below is for one channel; the benchmarks use 4 channels per recording (identity `6acfc63a…`), F2 and F3 two (`9117d1c2…`, `fed03ad3…`).

| Fixture | Construction | Native rows | Union rows | Identity (SHA-256) |
|---|---|---:|---:|---|
| F0 | S5b performance fixture: 7 recordings, 5000 to 1000 Hz, 10 s, 100 ms stagger | 190,007 | 101,801 | `ccc98914…de6ebb` |
| F1 | pinned S5a seven-recorder construction, scale 1 | 228,976 | 223,883 | `6b8551cc…5688c4` |
| F2 | same, scale 2 | 457,952 | 447,766 | `a10b7c7f…` |
| F3 | same, scale 4 | 915,904 | 895,532 | `7b31213e…` |
| F4 | same, scale 11 | 2,518,736 | 2,462,713 | generated on demand |
| F5 | same, scale 22 | 5,037,472 | 4,925,426 | generated on demand |
| F6 | same, scale 44 (optional boundary) | 10,074,944 | not generated unless safe | — |
| W1a / W1b | shaped: 2 × 50,001 rows coincident at 5 kHz (6 columns); 4 × 50,001 partial (24 columns) | 100,002 / 200,004 | 50,001 / 125,001 | `d722e630…` / `b715b309…` |
| W2 | shaped: 8 × 80,001 partial at 4 kHz, 10 channels each (80 columns) | 640,008 | 360,001 | `276c6152…` |
| W3 | shaped: 24 × 40,001 partial at 2 kHz, 7 channels each (168 columns) | 960,024 | 500,001 | `161167bb…` |

Other shapes (`coincident`, `partial`, `noncoincident`, `irregular`) are parametric and deterministic. The seed is a constant; values are a pure hash of (member, channel, native row), so the expected value of any cell is recomputed independently and never read from production output.

## 7. Starting test inventory `[FACT]`

At `453d380`: **backend 19,827 tests collected** (identical to the S5b closure run); **browser 2,279 tests in 186 files** (identical). The browser inventory by test identity is stored outside the repository. No aggregate pass count is claimed for the S5b polish tip: the polish was validated by the targeted runs recorded in the S5b closure record, not by a new full run. The final S5c regression is compared by test identity with the S5b closure runs (backend 19,827 / 19,320 passed / 507 skipped / 0 failed; browser 2,279 / 2,187 passed / 55 failed / 37 skipped, of which 53 are the registered baseline failures and 2 are the registered intermittents `three-phase-power` and `waveform-pane-drawer-clearance`, causes not established).

## 8. Practical benchmark matrix `[DECISION]`-bounded

A proportionate matrix, not a Cartesian product. Observation counts follow P3 and are raised where a result is variable or near a threshold.

| Slice | Experiment | Fixtures / shapes | Conditions | Observations |
|---|---|---|---|---|
| S5c-1 | union-index build (engine) | F0 to F5 | in process | 30 / 30 / 30 / 20 / 10 / 5 |
| S5c-1 | cold preparation (C1), warm reuse (C2), channel-only (C5) | W1a, W1b, W2, W3, F0 to F3 | counter-verified | cold 50 / 50 / 50 / 20 / 50 / 30 / 20 / 20; warm 100 |
| S5c-1 | window retrieval (offset × limit × columns) | same | C2 | 50 per cell, first observation verified against the independent oracle |
| S5c-1 | admission and refusal | F3 to F5, two-recording boundary sweep 1.7 M to 2.2 M | defaults | 1 each, memory sampled every 4 ms |
| S5c-1 | alternative configuration (test-only) | F4 to F6 | enlarged limits | exploratory |
| S5c-1 | cold process | F1 | C0 | 10 |
| S5c-1 | concurrent workspaces | F2 shape | CT-01 to CT-16 | 1 round cold + 1 warm per level, interference 8 builds |
| S5c-2 | first usable table, scrolling, wide columns, heap, DOM, requests | F0, F1, W-shapes through the real UI | C0 to C5 | per P3 |
| S5c-3 | lifecycle volumes and soak | F0 / small shapes | deterministic seeds | per P5 (30-minute mixed stress; 60-minute soak only if the host stays safe) |
| S5c-4 | Firefox and WebKit critical workflows; N0 to N4 | F0 and small shapes | | per P6 |

## 9. Measurement definitions `[FACT]`

Latency is the monotonic (`perf_counter` / `performance.now`) interval between two named events in one clock domain. Server-side and browser-side times are never subtracted. Acknowledgement (the click handler updated the sidebar and scheduled work) is separate from preparation (eligibility, index build or reuse), window retrieval, rendering and "first usable table" (the first current window rendered). A previous retained result is not completion for the latest participant set; an independent fallback is a valid outcome but not successful synchronisation. Percentiles use linear interpolation between closest ranks (numpy `linear`, Hyndman–Fan type 7); p99 only from at least 100 observations, otherwise tails are labelled exploratory; every observation, error, timeout and refusal is kept in the raw JSONL.

## 10. Safe-abort criteria `[FACT]`

The host is never intentionally exhausted. Checked between observations by `measure.check_safety`: stop when **available host memory falls below 1.5 GiB** or the benchmark process holds more than **2 GiB** of private memory; no single operation may exceed 5 minutes; free disk space of the evidence drive at least 5 GiB. Every benchmark and soak run holds the system awake (`SetThreadExecutionState`), and the Kernel-Power / Power-Troubleshooter event log is queried for the run window, so a run may be called interrupted **only on evidence**; otherwise it stays in the statistics. Escalating levels (F5 and above, CT-08 and above, long soaks) start only when the margin allows.

## 10a. Evidence storage and confidentiality `[FACT]`

Raw observations, traces and screenshots are stored **outside the repository**. The repository receives deterministic generators, safe benchmark scripts and sanitised summaries only. No private path, recording identifier or machine-specific trace is committed; the private deny-list stays outside the repository; DEC-222 is run over `4db7cd9..HEAD` before closure.

## 11. S5c-1 — backend characterisation `[MEASURED]`

Environment E1 (the real application in process, ASGI test client, **no network and no socket**), accepted default limits, synthetic fixtures, `backend/app` unchanged. Full tables: [evidence/table-s5c/s5c1-backend-results.md](evidence/table-s5c/s5c1-backend-results.md). Raw observations (JSONL, per-observation) are kept outside the repository. Every cache condition below is proved from the cache's own counters (a cold observation asserts one more miss; a warm one asserts one more hit; a channel-only change asserts no new build).

**Harness floor.** A trivial `GET` through the in-process client costs a median 6.2 ms (p95 8.3, p99 8.8). Every API figure below includes it. `[LIMIT]` The in-process client is not a socket: JSON encoding is included, kernel networking and TLS are not.

| Finding | Evidence |
|---|---|
| The union index build is linear in the native rows: about 70 ns per row (F3 0.92 M rows 65 ms; F4 2.5 M 192 ms; F5 5.0 M 366 ms median) | engine build, 5 to 30 observations per fixture |
| Retained memory is 8 B per native row plus 18 B per shared key (F4 20.3 MiB, F5 40.6 MiB; F6 81.1 MiB in the alternative configuration) | engine and alternative configuration |
| The measured transient peak of a build is **10 B per native row** (26.8 for the heavily coinciding F0) against the **64 B per row** admission estimate | `tracemalloc` peak on the engine; process private-memory peak of the whole request 14 MiB for 0.92 M rows and 26 MiB for 1.7 M rows |
| Cold preparation (C1) takes 27 ms (W1a) to 150 ms (W3) and 37 ms (F0) to 103 ms (F3) median; a warm reuse (C2) 10 to 17 ms median, i.e. 4 to 10 ms above the harness floor | 20 to 50 cold and 100 warm observations per case |
| A channel-only change reuses the index in every case (`hit`, no new build) | counter-verified |
| Window retrieval scales with cells (about 20 bytes per cell): 600 cells 12 to 14 ms; 12,000 cells 21 to 39 ms; 48,000 cells 64 to 110 ms; 160,000 cells 219 to 263 ms; the 250,000-cell maximum (24 recordings, 168 columns) 385 ms median, 5.1 MB | 50 observations per cell; **180 of 180 windows exact** against the independent oracle (keys against `numpy.union1d`; values and missing cells against the pure value function) |

**Admission under the accepted defaults.** F3 (0.92 M native rows) is admitted (retained 7.4 MiB). **F4 (2.52 M) and F5 (5.04 M) are refused with `422 table_sync_resource_limit`**, and a sweep of two non-coincident recordings admits 1.7 M participating rows and refuses 1.9 M and above. As predicted in section 4 the binding limit is the **32 MiB maximum-entry estimate, not the 128 MiB working-memory budget**: the estimate is a worst-case bound (`8 T + 18 (T − largest)`) and for F4 it is 35 MiB although the index actually retains 20.3 MiB. A refusal costs 10 to 13 ms, allocates nothing measurable (process peak 0.0 to 0.2 MiB), leaves the application serving (a small group prepared normally after every refusal) and is deterministic. `[FINDING OP-B1]` see section 16.

**Alternative configuration (isolated test process; cache 1,024 MiB, quota 100 %, entry 512 MiB, working memory 1,024 MiB; the defaults are not changed).** F4 prepares in 275 to 347 ms, F5 in 524 to 823 ms and F6 (10.07 M native rows, 9.85 M union rows) in 1.65 s; the transient peak above the process start is 43 to 64 MiB (F4), 86 to 128 MiB (F5) and 255 MiB (F6); every checked window is exact. The first observation of each fixture is the slowest and largest (allocator and first-call effects).

**Cold process (C0, ten fresh processes, F1).** Importing the application takes a median 8.6 s, creating it 0.31 s, loading the recordings 0.04 s and the **first** preparation 0.31 s, against 0.037 s for a cold index in a warm process: the first call carries about 0.27 s of one-off cost. `[LIMIT]` The 8.6 s import is dominated by the host (endpoint-security scanning of a large dependency tree is the probable cause; not established) and is not an application figure.

**Concurrent workspaces (CT-01 to CT-16).** Each workspace prepares its own 0.46 M-row group at the same moment (threads in one process, so one interpreter lock): the single build slot serialises cold builds. All 16 cold preparations completed in 1.07 s of wall-clock (median 0.72 s, maximum 1.01 s) with no `503` or `422`; the ten-second queue timeout was never approached. Warm reuse for 16 workspaces took 0.43 s of wall-clock. **Fairness:** the median is about two thirds of the maximum from CT-04 upwards, consistent with first-come service, but this is an observation and not a guarantee. **Interference:** the window latency of an unaffected workspace rose from a median 29 ms to 36 ms (p95 34 to 65 ms) while another workspace built a 0.92 M-row index, with a worst case of 240 ms. `[LIMIT]` threads share one interpreter here; real separate requests on a multi-worker host may differ.

**Backend lifecycle and cache pressure (defaults).** 300 cycles of register, prepare, window, then source removal (two thirds) or workspace reset (one third) through the real routes left **zero cache entries after every cycle** (asserted), 300 lifecycle evictions, no orphan or building bytes, and a flat process memory: 535.0 MiB at the first sample, 533.5 MiB at the last, maximum 537.4 MiB, slope 0.00003 MiB per cycle. Twelve workspaces each holding a 7.4 MiB group peaked at 59.0 MiB retained against the 64 MiB cap (never above it) with least-recently-used eviction from the ninth, and evicted groups returned by rebuilding (about 0.16 s) without error.

`[LIMIT]` `build_ms` in the responses uses `time.monotonic`, whose resolution on Windows is about 15.6 ms; it reads 0 for a build of a few ms. All latency statistics here use client-side `perf_counter`. `[FINDING OP-B2]` low priority, section 16.

## 12. S5c-2 — frontend scalability `[MEASURED]`

Environment E2: the real application behind uvicorn (the same `create_app` factory) with a synthetic fixture pre-registered in a named workspace by the test-only bench server, the real frontend served statically, Chromium (headless shell, 1600 × 900, device-pixel ratio 1, nominal 60 Hz), commit `ae067b8` (test support only; production code identical to `453d380`). Cold (C1) = a new page session with the backend running and no index for it; warm (C2) = Unsynchronise then Synchronise in the same session, proved by `diagnostics.index_cache` (`built` then `hit`). All figures are in-page `performance.now()` / `event.timeStamp` intervals. Full tables: [evidence/table-s5c/s5c2-frontend-results.md](evidence/table-s5c/s5c2-frontend-results.md).

**Counts, not latencies (mandatory invariants).** Every window response is bounded (median 29 KB for 50 k union rows, 67 KB for 102 k, 140 KB for 0.9 M, 356 KB for 80 columns; the largest single response was 678 KB); the whole timeline is never transferred (a jump costs about one to four window requests); the rendered rows of the synchronised table are bounded by the viewport (about 50 plus overscan) whatever the union size (50 k to 0.9 M rows) and the data store count stays at one per recording plus one; a channel-only change performs **no eligibility request** in every fixture where it changes only channels (W1a to W3, F1 to F3: counter-verified through the browser's request log) and re-uses the index; the union row count the table reports equals the independently recomputed union of the fixture in every case (50,001; 125,001; 360,001; 500,001; 101,801; 223,883; 447,766; 895,532).

**Provisional objectives against the measurements (p95, local, Chromium).**

| Objective (provisional) | Result | Verdict |
|---|---|---|
| First usable table, W1 class, cold ≤ 500 ms / warm ≤ 200 ms | W1a (6 columns) 168 / 192 ms; W1b (24 columns) 281 / 266 ms | cold met; **warm met for 6 columns, missed for 24 columns (266 ms)** |
| First usable table, W2 class, cold ≤ 1,000 / warm ≤ 300 ms | W2 (8 recordings, 80 columns) 533 / 511 ms | cold met; **warm missed** |
| First usable table, W3 class, cold ≤ 3,000 / warm ≤ 500 ms | W3 (24 recordings, 168 columns) 988 / 790 ms | cold met; **warm missed** |
| The F-family (7 recordings, 7 to 28 columns, 0.19 to 0.9 M native rows) | cold 206 to 243 ms; warm 198 to 261 ms | met for a 300 ms warm objective |
| Synchronise acknowledgement ≤ 100 ms preferred / 200 ms threshold | 29 to 68 ms for 6 to 28 columns; **138 ms (80 columns) and 261 ms (168 columns)** | met to 28 columns; 80 columns above preferred; **168 columns above the investigation threshold** |
| Bulk selection ("Show all") feedback ≤ 50 / 100 ms | 31 to 42 ms to 28 columns, 65 ms (80), 99 ms (168) | within the threshold everywhere |
| Cached visible-window rendering ≤ 50 / 100 ms | 35 to 74 ms to 24 columns; 155 ms (80), 334 ms (168) | met to 24 columns; **missed for wide tables** |
| Uncached navigation ≤ 300 ms | 174 ms (6 columns), 192 to 219 ms (F0, F2, F3), 346 ms (F1, 28 columns), 347 ms (24 columns), **938 ms (80), 1,412 ms (168)** | met for the narrow fixtures; **missed from 24 to 28 columns upwards** |
| Channel-only change ≤ 300 ms | 44 to 170 ms to 80 columns; 305 ms (168) | met except the widest table (marginal) |
| Cached page restoration ≤ 150 / 300 ms | 113 ms (100 Table / Waveform cycles, F0) | met |
| Scrolling, about 60 FPS, nothing sustained below 30 FPS (ordinary wheel notch of 100 px, 120 events) | p95 frame interval 16.7 ms for 7 to 28 columns; **33 ms (80 columns); 100 ms (168 columns, 122 long tasks)** | met to 28 columns; 80 columns at the 30 FPS limit; **168 columns not met** |
| Display-timezone reformatting; Unsynchronise, Hide All and workspace-reset acknowledgement; Apply / Reset / Go to Time latency | not separately timed in S5c (Unsynchronise shares the acknowledgement figure above; the others are exercised for correctness and cleanup in S5c-3) | `[NOT MEASURED]` — carried to S5 UAT |

**Why the first usable table is the same cold and warm.** The backend index build is 30 to 150 ms (section 11); what the browser waits for is the eligibility round trip, the first window (up to 0.68 MB) and the render of every visible cell. A warm index therefore saves little (cold median 137 / 228 / 460 / 797 ms and warm 157 / 227 / 459 / 709 ms for W1a / W1b / W2 / W3). The warm targets that are missed are missed by the **rendering of wide tables, not by the index**.

**Diagnosis of the wide-table cost (`[FINDING B1]`, the principal measured bottleneck).** The per-scroll cost is proportional to the number of cells the table holds, not to the rows a scroll adds: about 9 to 13 µs of main-thread time per rendered cell per render. Instrumenting the grid (the wrappers call the originals and change nothing) for 120 ordinary wheel events: 168 columns, 122 renders, 13.2 s of main-thread task time and 122 long tasks (about 108 ms per render); 80 columns 4.4 s (37 ms); 28 columns 2.4 s, no long task. Of the 13 s on 168 columns, script is 0.85 s, layout 1.9 s and style 0.8 s (Chromium's own counters); the remainder is paint and compositing of the whole table. Three CSS containment candidates (cell containment, row `content-visibility`, scroller `contain: strict`) were A/B-tested on that case against the baseline in a frontend copy and **changed nothing measurable** (task time 12.3 to 14.5 s against 13.0 to 13.9 s for the baseline): rejected. A full Chromium in its new headless mode and GPU flags also changed nothing, so the cost is not a software-compositing artefact of the headless shell. The structural remedy, rendering only the columns in and near the horizontal viewport, is a change to the S3 grid design decision "no column virtualisation: measured not to be needed" and is not a narrow correction: **proposal OP-F1 (section 16), not implemented**.

**Other frontend observations.** The retained DOM grows with the number of recordings because hidden independent tables keep their last rendered rows (W3: 24 hidden tables, 22,463 DOM nodes, 550 rows in total); they cost memory only (a hidden table is not laid out) and are bounded by the recordings count. The JS heap after a session is 5.9 to 19.7 MiB for the F-family and 42 to 60 MiB for the wide tables (cached window data bounded by the data layer's cell budget). `[NOTE]` the F0 "channel-only change" row in the tables is in fact a participant change (F0 has one channel per recording, so toggling it adds or removes a participant): it correctly re-prepares the group (a new index, 10 eligibility requests for 10 changes).

**Wide-column boundary.** The 256-column limit of one window request is exceeded by a 288-column fixture (W4c: 12 recordings of 24 channels): the table reached the `ready` state with **all 288 columns shown** (the frontend splits the columns over several requests); nothing is silently truncated. W3 (168 columns) is the widest case measured for latency.

## 13. S5c-3 — concurrency, lifecycle and isolation `[MEASURED]`

Backend concurrency (CT-01 to CT-16), the backend lifecycle and the cache pressure are in section 11. Browser lifecycle: real uploads against the ordinary local backend, deterministic operation sequences (seeded generator), Chromium, commit `ae067b8`; heap by DevTools after a forced collection. Raw observations outside the repository.

| Phase | Volume | Result |
|---|---|---|
| L1 Synchronise / Unsynchronise | 100 cycles | exactly one eligibility request per cycle; one controller, no retained lineage, 4 stores; DOM 4,480 → 4,480; heap 6.06 MiB flat; 0 outstanding requests when idle |
| L2 Table ↔ Waveform navigation, mode ON | 100 cycles | **0 eligibility and 0 window requests while the Table page was hidden or on return** (nothing speculative, nothing re-prepared); restoration to a usable table median 101 ms, p95 113 ms (objective ≤ 150 ms) |
| L3 activation / deactivation churn | 500 actions | 102 eligibility requests dispatched; the final table has exactly the expected 4 columns |
| L4 rapid-selection bursts | 100 bursts | four toggles inside the 120 ms interval: median **1** request dispatched (maximum 2); with 220 ms pauses (outside the interval): **4** dispatched, one per toggle; late answers discarded: 1 in total (inside), 0 (outside) — suppressed intermediate requests are never sent, dispatched obsolete ones are rejected |
| L5 Apply / Reset / Go to Time | 100 sequences | **0 mismatches** between the shown row count and the independent arithmetic of the two recordings |
| L6 source addition / removal | 50 cycles | one controller and no retained lineage records after every cycle; DOM 3,962 → 3,987; heap 5.64 → 7.31 MiB |
| L7 workspace creation / reset | 50 cycles | every reset forgets everything synchronised (asserted: controllers + retained = 0); heap 7.67 MiB, 3 stores, DOM 3,962 |
| L8 mixed-workflow stress | **30.1 minutes, 7,073 operations**, 31 probes | 0 page errors; requests always settled to 0 outstanding; one controller, 4 stores, no retained records; DOM 4,480 → 4,456 (slope −1 node per minute); heap 5.83 MiB at the start, 6.5 MiB after 4 minutes and 6.66 to 6.99 MiB for the rest (about +5 KB per minute after warm-up; 8 KB per minute over all samples) |
| Session | reload with the mode ON; a second tab of the same workspace | the mode and the Table selection are **page-local and not persisted** (a reload starts OFF with no controller); a second tab is an independent page session (its own `built` index) and unsynchronising it leaves the first tab's table ready |

**Isolation and cleanup.** Workspace isolation is exercised by the backend lifecycle (zero entries after every removal or reset, per-workspace byte accounting, 12 workspaces under pressure) and by the browser resets (L7); stale presentation, controller resurrection and unbounded queues were not observed (outstanding requests 0 at every probe). The existing B-C1 to B-C5, D8 and V1 to V5 specifications are part of the final regression (section 19).

**Coalescing interval (benchmarked, not changed).** Four-toggle bursts of one recording at spacings of 0, 60, 120 and 240 ms between toggles, ten bursts per spacing, three frontend copies that differ only in `WW_TP_SYNC_COALESCE_MS`: 60 ms coalesces only the burst with no spacing; **120 ms coalesces spacings up to 60 ms; 240 ms up to 120 ms**, at the price of about 100 ms more time to the final table when the toggles are back to back (settle median 711 ms at 240 ms against 592 to 621 ms at 60 and 120 ms). A longer interval trades latency for fewer requests; no case showed a correctness difference. The production 120 ms is **kept**; a permanent change would need separate approval.

`[LIMIT]` The 60-minute soak was not run (the host was on battery and the work was time-boxed). The heap figures show a bounded, small drift on a 30-minute workload; they do not prove the absence of a slower leak.

## 14. S5c-4 — browsers and network `[MEASURED]`

**Browsers.** Chromium 151.0.7922.34, Firefox 153.0 and WebKit 26.5 (the Playwright engine builds; **not Safari and not iOS**). Firefox and WebKit were downloaded in S5c-0 through the system certificate store. The scale specification (first usable table, uncached and cached navigation, wheel scrolling, bounded payloads and DOM) was run on F0 and W2 on all three; the existing Table specifications were run on all three (section 19). Selected results (p95, local):

| | Chromium | Firefox | WebKit |
|---|---|---|---|
| F0 first usable table, cold | 206 ms | 315 ms | 411 ms |
| W2 first usable table, cold | 533 ms | 497 ms | 682 ms |
| W2 uncached navigation | 938 ms | 502 ms | 840 ms |
| F0 wheel scrolling frame interval p95 (stress pattern) | 16.8 ms | 16.7 ms | 60 ms (median 21.5) |
| W2 wheel scrolling frame interval p95 | 117 ms | 50 ms | 181 ms |
| bulk selection feedback W2 p95 | 65 ms | 37 ms | 146 ms |

Firefox is at least as fast as Chromium on the wide table; WebKit is slower throughout (frame pacing 21 ms median even on the narrow table). `[LIMIT]` the two other engines have no equivalent of Chromium's long-task and heap instrumentation, so heap and long-task figures are recorded for Chromium only.

**Network.** Chromium: the DevTools protocol `Network.emulateNetworkConditions` (added latency per request and real download / upload throughput limits), applied after the page and the channel list had loaded so only the Table's traffic is measured. Firefox and WebKit: **a per-response delay of the profile's latency by `page.route` and nothing else; it is not bandwidth throttling and not a round trip**, and the records say so. Profiles as in decision P6; N4 is an interruption profile.

| Fixture | Profile | First usable table median (Chromium) | Uncached navigation median (Chromium) | Requests for the first usable table |
|---|---|---|---|---|
| F0 | N0 | 138 ms | 191 ms | 1 eligibility, 1 window |
| F0 | N1 (20 ms, 100 / 20 Mbps) | 193 ms | 161 ms | 1 / 1 |
| F0 | N2 (80 ms, 20 / 5 Mbps) | 318 ms | 268 ms | 1 / 1 |
| F0 | N3 (150 ms, 5 / 1 Mbps) | 568 ms | 501 ms | 1 / 1 |
| W2 | N0 | 466 ms | 673 ms | 1 / 2 |
| W2 | N1 | 540 ms | 711 ms | 1 / 2 |
| W2 | N2 | 796 ms | 1,062 ms | 1 / 2 |
| W2 | N3 | 1,927 ms | 2,877 ms | 1 / 2 |

Two sequential round trips (eligibility, then the first window) set the floor: the first usable table adds roughly twice the added latency plus the transfer of the window (the F0 first window is 67 KB; the W2 first window 0.36 to 0.68 MB, which explains the large N3 figure: 5 Mbps carries it in about 0.6 to 1.1 s). The local objectives are not applied to constrained profiles: these figures are the additional contribution. Firefox (N0 to N3, F0, response delay only) 171 / 234 / 343 / 471 ms and WebKit 302 / 318 / 431 / 550 ms median first usable table.

**N4 interruption (Chromium).** Cut during preparation: the group falls back to independent tables with a concise network note and a Retry, the mode stays ON, **no automatic retry while offline** (asserted over 3 s), Retry succeeds after the connection returns. Cut while rows are being fetched: the controller treats the failed window as a network failure of the group, falls back to the independent tables with the note and Retry (no error cells, no loading cells left, no page error), and Retry recovers the synchronised table after restoration. `[LIMIT]` Firefox and WebKit have no equivalent offline emulation here; their N4 behaviour is not claimed.

**Not measured (E4).** Actual DEV, internet and TLS behaviour are deferred to S5 UAT.

**Cross-browser run of the existing Table specifications (not only the S5c scale specification).** The 273 Table specifications of the shell, S0 baseline, S2a / S2b, S3, S4 (lifecycle, time controls, toolbar, UAT-001, UAT-003) and S5b (closure backend, lineage, timing, core, evolution, gaps, lifecycle, presentation, state) slices, run unchanged on each engine against the real local backend, one engine at a time:

| Engine | Passed | Failed | Skipped |
|---|---:|---:|---:|
| Chromium 151 | 273 | 0 | 2 (capture-only evidence tests) |
| Firefox 153 | 273 | 0 | 2 |
| WebKit 26.5 (Playwright build) | 267 | **6** | 2 |

The six WebKit failures were re-run (twice each) and classified. **One was a test race, now corrected:** the B-C5 hidden-page test began counting requests while a slower engine had not yet dispatched the window prefetch of the table that had just been applied (the request is made before the page is left, so it is not a hidden-page request); it now waits for the data layer to settle first. WebKit failed 3 of 8 repetitions before and 0 of 6 after; Chromium 0 of 6. An experiment that guarded the data layer's request pump on the page being displayed did **not** change the result (5 of 8 still failed) and was reverted — the hypothesis was wrong, and no application change was made. A separate Chromium test (`table-s5c-hidden-requests`, 12 rounds that scroll and leave the page inside the grid's throttle interval) found **0 requests leaving while the page was hidden**. **Five WebKit failures remain, deterministic, not caused by the Table's data flow:** (a) four specifications that click a digital-channel row (UAT-001 gridlines ×2, S5b gaps, S5b presentation "digital channel") time out because the actionability check reports the row covered by the sidebar (`#wwTpSidebar` / the station header) — a WebKit sticky-header scroll-into-view interaction of the shared channel sidebar, which this phase may not change (D10); (b) one S1 shell specification ("entering, using and leaving the Table page never changes Waveform … state") reads an empty Waveform state snapshot after returning from the Table page although the chart is visible; whether that is the application or the snapshot helper under WebKit is **not established**. `[UNRESOLVED, WebKit only]` Playwright WebKit is not Safari and not iOS; no Safari claim is made.

## 15. Identified bottlenecks, ranked by measured impact

| Rank | Bottleneck | Measured impact | Disposition |
|---|---|---|---|
| 1 | **B1** wide-table render cost: main-thread time per scroll event proportional to the cells of the table (about 9 to 13 µs per cell; 168 columns ≈ 108 ms per event) | wheel scrolling p95 100 ms (168 columns) and 33 ms (80 columns) against 16.7 ms to 28 columns; uncached navigation 938 to 1,412 ms; first usable table warm 511 / 790 ms; acknowledgement 138 / 261 ms | `[PROPOSAL OP-F1]` render only the columns near the horizontal viewport; not implemented |
| 2 | **B2** the maximum-entry admission estimate is a worst-case bound | F4 (2.52 M rows, actual retention 20.3 MiB) refused at an estimate of 35 MiB against 32 MiB; F5 refused | `[PROPOSAL OP-B1]` backend; needs separate approval |
| 3 | **B3** first-call cost of a new process | about 0.27 s on the first preparation; 8.6 s import (host-dominated) | characterisation only |
| 4 | **B4** retained DOM of hidden independent tables | 22 k DOM nodes at 24 recordings; memory only, no layout cost | observation, bounded; not changed |
| 5 | **B5** server `build_ms` has a 15.6 ms resolution on Windows | cosmetic (diagnostic only) | `[PROPOSAL OP-B2]` backend; low priority |

## 16. Optimisation decision register

| ID | Candidate | Evidence | Decision |
|---|---|---|---|
| OP-F1 | render only the columns within and near the horizontal viewport (column windowing) for wide tables | B1: cost proportional to rendered cells; at 168 columns 8.6 k cells per render. The expected benefit is a reduction of the cells per render by about the ratio of total to visible columns (about 10 to 15 times at 168 columns). It changes the S3 grid design decision "no column virtualisation: measured not to be needed", whose measurement did not cover this width | **deferred for the owner**: a design change to an approved UI structure, not a narrow correction; requires approval, a design for the frozen Timestamp column and sticky header, and the same before / after protocol |
| OP-F2 | CSS containment (`contain` on cells, row `content-visibility`, scroller `contain: strict`) | A/B on W3, ordinary wheel, frontend copies: main-thread task 12.3 / 14.5 / 13.3 s against 13.0 to 13.9 s baseline; long tasks unchanged | **rejected** (no measurable gain) |
| OP-F3 | full Chromium in new headless mode, GPU flags | task time unchanged (13.8 to 14.4 s) | **rejected** (not a software-compositing artefact) |
| OP-F4 | coalescing interval 60 ms or 240 ms | section 13: 60 ms coalesces less; 240 ms adds about 100 ms to back-to-back bursts; no correctness difference | **kept at 120 ms**; no change proposed |
| OP-F5 | guard the data layer's request pump on the Table page being displayed (to stop a suspected late request in WebKit) | WebKit B-C5: 5 of 8 failures with the guard against 3 of 8 without | **rejected and reverted**; the failure was a test race, corrected in the test |
| OP-F6 | drop the retained rows of hidden independent tables | B4: memory only | deferred (not material) |
| OP-B1 | tighten the retained-size admission estimate (a bound from the actual time overlap of the recordings instead of `T − largest`) | engine + admission: F4 retains 20.3 MiB against an estimate of 35 MiB | **proposal, needs approval** (`backend/app`, resource semantics); any change must stay an upper bound |
| OP-B2 | time builds with `perf_counter` | server `build_ms` reads 0 for builds under about 16 ms | **proposal, low priority, needs approval** (`backend/app`) |

**Implemented in production code: none.** No evidence-supported narrow correction was found: every confirmed bottleneck is either a design change (OP-F1) or in `backend/app` (OP-B1, OP-B2). The final source diff against `453d380` therefore contains **no production file** (section 20). The test-only corrections are the B-C5 test robustness fix and the new specifications.

**Controlled before / after comparisons.** CSS candidates A/B (OP-F2, section 12: three variants against the baseline, same fixture, same wheel pattern, same machine, headless Chromium, run in sequence; 120 renders each); coalescing intervals (section 13: ten bursts per spacing per interval, one run repeated for the 120 ms baseline: 592 to 621 ms and 612 ms at spacing 0); the WebKit pump guard (OP-F5, eight repetitions each); no candidate reached the 10 % screening objective above the variability.

## 17. Engineering invariants and oracle results

| Invariant | Evidence | Result |
|---|---|---|
| Exact native timestamp keys and accepted values | 180 of 180 windows (keys against `numpy.union1d`, values and missing cells against the pure value function) at 0.05 to 0.9 M union rows and under the default limits; the alternative-configuration windows of F4 to F6 (2.5 to 10 M native rows); the S5a oracle suites in the full backend run | pass |
| Missing and non-finite semantics, Time-of-Day, elapsed-only, refusals | the S5b closure specifications V1 to V5 on all three engines (section 14) and in the full regression | pass (WebKit exceptions as listed) |
| No full-timeline transfer; bounded windows and DOM | largest window response 678 KB; one to four window requests per jump; rendered rows of the table bounded by the viewport | pass |
| No speculative preparation while OFF or hidden | L2: 0 eligibility and 0 window requests over 100 hidden periods; B-C5 specifications; `table-s5c-hidden-requests`: 0 of 12 | pass |
| Union-index reuse for channel-only changes | counter-verified in 8 of 8 backend cases and in the browser (0 eligibility requests) | pass |
| Latest-request-wins, bounded 409 recovery, bulk-selection coordination | L4 (rapid bursts, discarded late answers), D8 specifications in the full regression | pass |
| Safe resource refusal; unaffected group usable | admission sweep (refusal 10 to 13 ms, application serving afterwards); the S5b V5 and "a group that is refused leaves the other group synchronised" specifications | pass |
| Workspace isolation, cleanup, bounded retention | 300 backend lifecycle cycles (0 entries after each, flat memory), cache pressure (never above the cap), 50 workspace resets, 30-minute stress (bounded DOM and heap, no controller or retained state beyond the groups that exist) | pass |
| 256-column request limit never truncates silently | W4c (288 columns): all 288 shown, table ready | pass |

`[NOT RUN]` The 60-minute soak; CT-16 under real separate worker processes; Firefox and WebKit heap and long-task instrumentation; a real Safari or iOS device; actual DEV and internet measurements (S5 UAT); the production-sized host (before PROD).

## 18. Regression validation

Heavy suites were run sequentially, one at a time, with the host held awake, on the final S5c tree (production code identical to `453d380`; see section 20). Compared by test identity with the S5b closure runs.

| Run | Result |
|---|---|
| **Full backend** | **19,838 collected — 19,331 passed, 507 skipped, 0 failed, 0 errors** (39 min). Against the S5b closure run (19,827 / 19,320 / 507 / 0): **11 added** (the S5c fixture self-tests), **0 missing, 0 status changed** |
| **Full browser** | **2,294 tests — 2,235 passed, 12 failed, 47 skipped** (2.6 h, Chromium, ordinary configuration, all ports free). Against the S5b closure run (2,279 / 2,187 / 55 / 37), by test identity: **15 added** (the S5c specifications), **0 missing**, **50 status changes** (48 failed to passed, 2 passed to failed). Accounting below |
| Cross-browser (existing Table specifications, 273 per engine) | Chromium 273 passed, Firefox 273 passed, WebKit 267 passed and 6 failed (section 14) |
| S5c capture specifications | scale (first usable table, navigation, scrolling, boundary), render profile, session, hidden-page requests, network and lifecycle: run against their fixtures as recorded in sections 12 to 14; under the ordinary configuration they skip unless a bench fixture is named, except the lifecycle acceptance run, which executes at one tenth of the P5 volumes |

The full browser suite is **not** claimed green while the registered failures remain.

### Full browser run, accounted by test identity

* **15 added tests** (S5c specifications): 2 lifecycle acceptance tests passed (L8 skips without a soak duration); 9 skipped because they need a bench fixture (scale 3, profile 1, network 5); **3 failed through a gating defect of the specifications themselves** (hidden-page requests ×1, session lifecycle ×2): their F0 guard defaulted to on when no fixture was named, so they ran against the ordinary backend, which holds no seeded group, and timed out (10 and 20 minutes). Corrected in the S5c tree (test-only: the guard now requires an explicit `TABLE_S5C_FIXTURE`); the three tests skip under the ordinary configuration and were re-run as such (12 skipped, 0 failed). They ran correctly, with their fixture, in the S5c-3 captures of section 13.
* **48 failed to passed:** 40 `nf2_recording_details_nominal_frequency`, 6 `rms_waveform_toggle`, and the two registered intermittents (`three-phase-power`, `waveform-pane-drawer-clearance`). The 46 NF / RMS tests also pass in a control run on the unchanged `453d380` tree with the ports free (63 passed, 1 failed: the RMS control test, which stays failing). **They are not claimed as fixed:** the S5b closure run is the only one in which they failed, the Table code is not involved, and the most likely explanation is the environment of that run (the registered gotcha of a stale server on the default ports being reused); that explanation is **not confirmed**. The registered baseline therefore has an environment-dependent part.
* **2 passed to failed:**
  * `table-s3-data-viewer` "native samples: scrolling reaches the final native sample and every row on the way is the right one": a 10 s poll timeout in one full-run execution; **passed 3 of 3** when repeated in isolation. A load-sensitive timing observation in a Table specification of the accepted S5b tree; production code unchanged; cause not established. **Not claimed explained.**
  * `waveform-legend-visibility` "Custom: legend and sidebar synchronize hidden members and overflow": failed in the full run and **again in isolation, 2 of 6 executions (Custom and Grouped)**; a **control on the unchanged `453d380` tree failed 1 of 8** (Custom). A Waveform layout assertion that is intermittent independently of S5c; recorded as a **third registered intermittent**, cause unexplained.
* **Persisting registered failures: 7** (data-issues ×4, data-preparation sticky header ×1, sampling-rate format ×1, RMS control ×1), unchanged.
* 47 skipped (37 as before plus the 9 fixture-gated S5c tests plus the L8 soak, which needs a duration).
* Test count by status in the S5c run: 2,235 + 12 + 47 = 2,294; after the gating correction the three S5c specifications move from failed to skipped (expected 2,235 passed, 9 failed, 50 skipped; the nine are the seven persisting failures and the two intermittents above). A repeat of the full run was not made.

## 19. Registered failures and intermittent observations

* The 53 registered baseline browser failures (NF recording-details 40, RMS Waveform toggle 7, data-issues 4, data-preparation sticky header 1, sampling-rate format 1) are unchanged and unrelated to the Table. **In the S5c run, 46 of the 53 pass** (see section 18: the NF recording-details and RMS toggle tests passed here and in a control run on `453d380`); 7 persist. Treat the registered baseline as environment-dependent; no claim of repair is made.
* `[NEW]` A third intermittent, `waveform-legend-visibility` ("legend and sidebar synchronize hidden members and overflow", Custom and Grouped), is registered: it fails intermittently in this S5c run and reproduces on the unchanged `453d380` tree (1 of 8); cause unexplained. Also observed once: `table-s3-data-viewer` "scrolling reaches the final native sample" (10 s poll timeout in the full run; 3 of 3 pass in isolation).
* The two registered intermittents are preserved as in the S5b closure polish: `three-phase-power` "manual voltage dropdowns group Voltage channels first" (possible host or browser interruption; cause unconfirmed) and `waveform-pane-drawer-clearance` "pane controls remain reachable beside Annotations in Custom" (unexplained intermittent layout assertion failure). `[NEW EVIDENCE]` The host's Kernel-Power log shows that the machine was in Modern Standby for about 6.5 hours of the 9.9-hour wall-clock of the S5b closure full browser run (entries and exits at 02:01 to 03:00, 03:00 to 08:29 and 10:34 to 10:45 on 2026-12-08). That is consistent with the stall explanation for the 10.4-minute `three-phase-power` failure, but the failing test's own time is not logged, so the link is **not established**, and it says nothing about the 4.6-second `waveform-pane-drawer-clearance` failure, which stays unexplained. Neither is resolved by S5c.
* During the S5c measurements (2026-12-09 19:48 to 2026-12-10) the system log shows no sleep or resume event; the host was on battery power until 00:05 on 2026-12-10 and on mains power afterwards. No run was excluded from any statistic.

## 20. Source diff, files changed and candidate identity

**Production code: unchanged.** `backend/app` is identical to the accepted S5a-1 backend and `frontend/` is identical to `453d380` (empty diff for both). The S5c commits add test support, specifications, one test-only robustness correction (B-C5) and documentation:

* `backend/tests/table_s5c_bench/` (fixtures, measurement plumbing, in-process harness, bench server, backend experiments, summariser) and `backend/tests/test_table_s5c_bench_fixtures.py`;
* `browser-tests/playwright.s5c.config.js`, `playwright.s5c-browsers.config.js`, `support/table_s5c_helpers.js` and the specifications `table-s5c-scale`, `-profile`, `-lifecycle`, `-lifecycle-session`, `-hidden-requests` and `-network`;
* `browser-tests/table-s5b-closure-lineage.spec.js` (one added settle step);
* `docs/project-memory/`: DEC-221 Amendment 14, this record, `evidence/table-s5c/` (sanitised result tables), CURRENT_STATE, HANDOFF, the S5 plan and the Design Specification.

Raw observations, traces and screenshots are kept outside the repository; none is committed. DEC-222: all fixtures are synthetic and deterministic; no relay data, owner file name or private path appears in any committed file; raw evidence stays outside the repository. The publication-confidentiality scan of `4db7cd9..HEAD` (50 commits, 922 private deny-list terms held outside the repository, 10 generic rules) reported **0 findings** and no binary files added or modified; 15 distinct private terms already public at the baseline `4db7cd9` are not findings. None of the contaminated-lineage commits (`5886b15`, `5151a2b`, `1b619fc`, `aec8af8`) is an ancestor of the S5c branch.

## 21. Final findings (decision P8)

**1. Mandatory invariants:** all pass on the evidence of section 17 (exact values, bounded windows and DOM, no speculative or hidden preparation, index reuse, latest-request-wins, safe refusal, workspace isolation, cleanup, DEC-222), with the WebKit exceptions of section 14 recorded.

**2. Provisional performance objectives.**
*Achieved:* first usable table cold for every class (W1 168 / 281 ms, W2 533 ms, W3 988 ms against 500 / 1,000 / 3,000 ms); synchronise acknowledgement to 28 columns; bulk selection feedback everywhere within the investigation threshold; cached page restoration (113 ms); channel-only change to 80 columns; navigation and scrolling to about 28 columns; zero requests for hidden pages.
*Missed (provisional, wide tables only):* warm first usable table for W1b, W2 and W3 (266 / 511 / 790 ms against 200 / 300 / 500 ms); synchronise acknowledgement at 168 columns (261 ms against 200 ms); cached rendering and uncached navigation from 80 columns (155 and 938 ms against 100 and 300 ms); wheel scrolling at 80 and 168 columns (33 and 100 ms frame interval). All trace to bottleneck B1.

**3. Characterisation only:** W4 stress scale (24 recordings, 168 to 288 columns), F5 / F6 under an enlarged configuration, the concurrency levels, the cold process, N0 to N4, Firefox and WebKit performance, the coalescing intervals.

**4. Environment-blocked or not run:** the 60-minute soak; real separate-worker concurrency; Firefox and WebKit heap and long-task instrumentation; WebKit offline emulation; Safari and iOS; DEV and internet.

**5. Unresolved defects and limitations:** B1 (wide-table rendering, proposal OP-F1); the default maximum-entry estimate refusing F4 although it fits (proposal OP-B1); five WebKit specification failures (sidebar sticky-header interaction ×4, an undiagnosed Waveform-state snapshot difference ×1); the two registered intermittents; the 53 baseline failures.

**6. Deferred operational requirements:** production sizing and release-readiness before PROD (the local figures characterise the implementation and are not capacities: a hybrid-CPU laptop, mostly on battery, 2.4 GiB free); actual DEV and internet measurements (S5 UAT); production resource configuration (separate approval); S6 to S9 and the legacy Table retirement.

**Owner decisions requested.** (D-1) OP-F1: approve a design for column windowing of wide tables, or accept the measured wide-table limits (for example by documenting a recommended maximum of about 28 columns for smooth scrolling and 80 for acceptable use); (D-2) OP-B1: approve a tighter retained-size estimate or accept the 32 MiB entry limit (about 1.8 M participating rows for two non-coincident recordings under the defaults); (D-3) the WebKit failures: accept as a known limitation or authorise investigation of the shared sidebar's sticky headers; (D-4) whether a 60-minute soak and an interactive headed frame-pacing run are required before S5 UAT.

**Verdict: COMPLETE WITH CONDITIONS.**

S5c delivered what it was authorised to deliver: the readiness package, the measurements and characterisations of the backend, the frontend, the lifecycle, the browsers and the network profiles, the evidence-based findings, a clean regression comparison, and no change to production code. The conditions: (1) the wide-table objectives are missed and are explained by bottleneck B1 (decision D-1); (2) the entry-size estimate refuses a group that fits (decision D-2); (3) five WebKit specification failures and the open questions D-3 and D-4; (4) the registered failures and intermittents remain, with a third intermittent recorded and the registered baseline shown to be partly environment-dependent; (5) the 60-minute soak and an interactive headed frame-pacing run were not obtained. No fix was made without evidence and none changed `backend/app` or `frontend/`.

## 22. S5 UAT handoff

The local candidate is the S5c branch tip (production code identical to the accepted `453d380`): publication for DEV is a decision for the owner and is **not** done. For the UAT on DEV the first checks are: the Synchronise flow on a W1 / F-class workload (expected: first usable table within a few hundred milliseconds; a 24-column table scrolls smoothly); a wide selection (80 columns and above) to confirm the B1 behaviour on the hosted machine; a 1 M-row group (admitted) and a 2.5 M-row group (refused with the documented message); the network path (N1 to N3 behave as the simulated profiles suggest, plus the real TLS cost); the Retry flow after an interruption. Production sizing of the Table limits stays a separate, mandatory step before PROD.

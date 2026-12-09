# Table Page Redesign — S5c: performance, scalability and lifecycle hardening (2026-12-09)

Status: **S5c-0 (readiness) recorded; S5c-1 backend characterisation measured; S5c-2 onward in progress.** Local only: branch `feature/table-s5c-hardening-20261209` (a sibling worktree), created from the accepted S5b candidate `453d380`. Nothing pushed, merged or deployed; DEV stays on `4db7cd911ac757580328986a7340e6c520cc1835`; PROD unchanged. Authority: [DEC-221 Amendment 14](DECISIONS.md#amendment-14-2026-12-09-s5c--s5b-accepted-complete-at-453d380-s5c-methodology-p1p8-approved-s5c-performance-scalability-and-lifecycle-hardening-authorised) (P1 to P8). Parents: [S5b final closure](TABLE_PAGE_REDESIGN_S5B_CLOSURE_2026-12-07.md), [S5b acceptance](TABLE_PAGE_REDESIGN_S5B_ACCEPTANCE_2026-12-07.md), [S5a-1 final closure](TABLE_PAGE_REDESIGN_S5A1_FINAL_CLOSURE_2026-12-07.md), [S5 plan](TABLE_PAGE_REDESIGN_S5_PLAN_2026-12-06.md), [Design Specification](TABLE_PAGE_DESIGN_SPECIFICATION.md).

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
| Power | **on battery at the start**, Balanced power plan; not changed (hybrid-CPU frequency scaling is a known source of variability; benchmark runs alternate A / B conditions where a comparison is made) |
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

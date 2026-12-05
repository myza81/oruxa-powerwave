# Table Page Redesign — Slice S3: Full-Resolution Independent Tables and Virtualised Data Rendering

Date: 2026-12-05. Status: **implemented locally, awaiting owner review and the first interactive UAT** (nothing pushed, merged or deployed). Authorised by the owner's S3 instruction of the same
date ([DEC-221 Amendment 4](DECISIONS.md#amendment-4-2026-12-05-slice-s3--table-ordering-group-selection-o-3-o-4-o-5-and-o-10-decided-independent-data-viewer-authorised)), which accepts the S2b
completion report as COMPLETE WITH CONDITIONS, decides the S3 gate items and authorises S3 **only**. S4 and later slices are not authorised. Governing documents:
[TABLE_PAGE_DESIGN_SPECIFICATION.md](TABLE_PAGE_DESIGN_SPECIFICATION.md) (section 15 is the contract), [TABLE_PAGE_REDESIGN_S2B_2026-12-05.md](TABLE_PAGE_REDESIGN_S2B_2026-12-05.md),
[S2A](TABLE_PAGE_REDESIGN_S2A_2026-12-05.md), [S1](TABLE_PAGE_REDESIGN_S1_2026-12-04.md), [S0](TABLE_PAGE_REDESIGN_S0_2026-12-04.md).

Labels follow [README.md](README.md): `[DECISION]` owner-approved, `[FACT]` verified, `[PROPOSAL]` implementation choice / not owner-approved, `[OPEN]` unresolved.

## A. Repository readiness and development baseline

| Item | State (verified 2026-12-05) |
|---|---|
| Stack | `main` `930c782` → S0 `1498380` → S1 `8e27c04` → S2a `54a972a` → S2b `e460ebe` → **S3** (this slice) |
| Branch / worktree | `feature/table-s3-data-viewer-20261205`, `.local-data/table-s3` (new, isolated), created from S2b `e460ebe`; the S2b worktree was clean at `e460ebe` and was not touched afterwards |
| Commits | checkpoint `3df68ba`, implementation `ec89854`, then this documentation commit |
| `origin/main` | `930c782`, unchanged after `git fetch origin` at the start and again before the documentation; S0–S3 are **local only** |
| IC01 (`integration/calculated-channels-ic01`) | tip `7f66c74`, local only, **not touched** (its worktree holds another agent's uncommitted changes). Fresh overlap assessment against its merge base `f120f9b`: of the files S3 changes, IC01 changes only `frontend/index.html`, where it adds ten script tags at the end of the document — the same place S3 adds three — so a textual conflict is to be expected at reconciliation; it changes neither `Dockerfile`, `sources.py`, `errors.py` nor any Table file. Reconciliation still needs its own assessment and explicit approval; nothing was integrated |
| Concurrent development | no new `origin/main` commit and no new branch touches the sidebar, the Table page, the signal catalogue, the table service or the timestamp authority; all other worktrees (about 60) were left alone; the primary checkout's untracked files were not touched |

## B. Governance and owner decision updates

Recorded in [DEC-221 Amendment 4](DECISIONS.md#amendment-4-2026-12-05-slice-s3--table-ordering-group-selection-o-3-o-4-o-5-and-o-10-decided-independent-data-viewer-authorised) (append-only; the historical records are unchanged):
table ordering (the S2b `[PROPOSAL]`, now `[DECISION]`), Show all / Hide all under a search filter (the S2b `[OPEN]`, closed), **O-3**, **O-4** (direction approved, visual acceptance subject to UAT), **O-5**,
**O-10** (provisional targets), and the S3 scope. The specification carries the same decisions in sections 4, 6.5, 6.6, 8.2, 13 and 14, plus the new section 15 (the data service contract);
`CURRENT_STATE`, `HANDOFF` and `MIGRATION_PLAN` are updated.

| Decision | Disposition |
|---|---|
| Recording-table ordering | `[DECISION]` sidebar recording order; a deactivated-then-reactivated recording returns to its place; never activation order; columns in activation order; Timestamp first; no further ordering control (reordering is S7) |
| Show all / Hide all under search | `[DECISION]` the Waveform convention is retained (the whole applicable group, including search-hidden channels); search never activates or deactivates; no different Waveform / Table semantics |
| O-3 | `[DECISION]` empty / `0` / `NaN` / `Inf` / `-Inf` / `N/A` — implemented and tested end to end |
| O-4 | `[DECISION]` shortest round-trip kept; **visual acceptance `[OPEN]` — owner UAT** (evidence in section L) |
| O-5 | `[DECISION]` implemented and tested (section E) |
| O-10 | `[DECISION]` provisional targets adopted; measured verdicts in section J; **final acceptance `[OPEN]`** |

## C. Actual data architecture and API contracts

`[FACT]` Authority split, unchanged in spirit from the instruction. **Backend** (`backend/app/services/table_data_service.py`, `backend/app/schemas/table_data.py`, one route in
`backend/app/api/v1/sources.py`, four additive error codes in `errors.py`): native values, units, channel identity, native row order and count, each row's native timestamp, the time basis and its
revision, sample validity. It reads `ActiveSource.record.waveform_data` (the same frame the existing endpoint reads), never copies it and never calls the existing table service (a static test pins both).
**Frontend** (`frontend/table-format.js`, `table-data.js`, `table-grid.js`, wired by `table-workspace.js`): which columns are shown and their order, the visible window, formatting, scroll position, the
bounded caches, and the loading / empty / error states. It never re-derives a value, a timestamp or a time basis.

The request and response contracts are documented in [TABLE_PAGE_DESIGN_SPECIFICATION.md](TABLE_PAGE_DESIGN_SPECIFICATION.md) **section 15**, written before the frontend integration and kept in step with the code. In short:

- `POST /api/v1/workspaces/{workspace}/sources/{source}/table-window` with `{ channels: [{kind: analog|digital|calculated, name}], offset, limit (1–2,000, default 500), include_timestamps }`;
  bounds: ≤ 256 channels, ≤ 250,000 cells, names 1–512 characters, no duplicates; unknown workspace / source / channel → 404, wrong kind → 400, `calculated` → 422 `unsupported_table_signal`,
  malformed or oversized → 422; an offset past the end is an empty window.
- Column-oriented response: `values` (a finite number, an integer for digital, or `null`) and a sparse `exceptions` list `[row, state]`; `elapsed_ns` integers; a recording-wide `time` block
  (kind, basis, revision, origin as two integers, extent, monotonic / duplicate flags, `min_step_ns`, `fraction_digits_exact`), computed once per recording and revision.
- Existing API protection: `GET .../sources/{id}/table`, its defaults, its time filtering, `center_time` and Split View are **unchanged**. Evidence: the S0 characterisation suite passes unmodified;
  `test_table_data_api.py::TestExistingTableApiIsUnchanged` shows the response bytes of the existing endpoint are identical before and after the new endpoint is used; `test_frontend_table_data_viewer_s3.py`
  pins that the new service neither imports nor is imported by the old one and that `index.html` still references the old endpoint for the legacy view and Split View only.

`[FACT]` Calculated-channel metadata and selection structures remain supported (a `calculated:<id>` catalogue key joins its reference recording's table); the API contract is kind-agnostic; retrieval is refused
explicitly and the grid shows such a column's cells as "Unavailable" with a tooltip — never a silent blank — and never requests it (browser-tested).

## D. Full-resolution sample retrieval and engineering fidelity

`[FACT]` No decimation, interpolation, averaging, forward fill, nearest-sample substitution, Per-Unit or CT/VT conversion, Waveform offset or t0: the service slices `waveform_data[name][offset:offset+limit]` and converts
that window to Python values. Only raw analog and digital channels are retrievable. Verified by independent oracles (not by the code under test):

- `test_table_data_service.py::TestNumericalFidelity`: 16 literal doubles — positive, negative, zero, −0.0, `0.30000000000000004`, `12.700000000000001`, `1e-300`, `5e-324`, `1.7976931348623157e308`, `1e21`, `1e-7` — come back bit for bit
  (compared with `float.hex()`), the JSON text round-trips every one, a valid zero is a number and never an exception, NaN / +Inf / −Inf are `null` plus the right state, exception indices are window-relative, digital values are integers,
  and the recording frame is unchanged by retrieval (`assert_frame_equal` against a deep copy).
- `test_table_data_api.py::test_values_equal_the_existing_canonical_table_endpoint`: values for every analog and digital channel equal the **existing endpoint's** values (a different code path over the same stored samples) and `elapsed_ns`
  equals `round(row_native_times × 1e9)`.
- Browser (`table-s3-data-viewer.spec.js`): the displayed text of rows 0…28 of two channels equals the sine the synthetic recording was generated from (`raw × scale`, computed in the test) and the existing endpoint's values.
- Row windows: selected columns only, requested order, first and final native rows, totals, empty and out-of-range windows, an empty recording, and every invalid request (negative offset, zero / oversized limit, too many channels, too many cells, duplicate,
  unknown, wrong kind, calculated, malformed JSON) — 52 service tests and 19 API tests. Same-named channels of different recordings stay separate (service and API tests; browser test with a stub numbering recordings).

## E. Timestamp representation and timezone compliance

`[FACT]` (specification 6.6.) A row's native timestamp is `origin + elapsed_ns[i]`, all integers: the backend sends `round(elapsed_s × 1e9)` — the same formula as the approved coincidence key — and the origin as
`origin_epoch_s` + `origin_frac_ns` from the shared authority (`source_timestamp_utc` / `effective_timing_reference`), so no floating-point epoch and no `Date`-millisecond value is involved; the browser formats the whole-second instant
with the shared `wwDisplayWallClockFormatter()` (DEC-122 / DEC-220 Amendment 1) and the fraction from the integer nanoseconds, truncated, never rounded. A time axis that cannot be carried exactly (non-finite, or beyond ±2^53 ns ≈ 104 days) is
refused with `unsupported_time_axis`; native duplicates and a non-monotonic axis are reported (`has_duplicate_timestamps`, `monotonic`) and kept in native order — never collapsed.

| Case | Result (test) |
|---|---|
| Verified UTC / verified local / source-timezone (naive digits read as Asia/Kuala_Lumpur, DEC-121) | origin is the canonical UTC instant (service tests, independent `datetime` oracle) |
| Unverified basis, no interpretation | `elapsed` + `clock_unverified`; **no date or timezone manufactured** (service and browser tests) |
| User-assigned interpretation, and a later change | becomes `absolute`; revision and origin change; the page drops its cache and refetches (browser tests with a stub: by catalogue event, by a revision seen only in a response, by a changed row count) |
| Time of Day | `HH:mm:ss.fraction`, no date |
| Elapsed-only | seconds, "no clock reference" |
| One calendar date | date and zone once in the header; rows `HH:mm:ss.fraction` (real backend on an owner recording and on synthetic recordings; the real timestamps are not reproduced here) |
| Crossing midnight in the display timezone | `YYYY-MM-DD HH:mm:ss.fraction` in every cell, `data-time-spans-dates="true"` (real backend, 23:59:59.500 → 00:00:00.000) |
| Display timezone changed to UTC | rows follow the shared display timezone (10:05 +08:00 → 02:05) |
| High / odd rates | 9600 Hz: `elapsed_ns` equals exact rational arithmetic (`fractions.Fraction`) for 2,000 rows; 2 MHz: 1,000 distinct sub-microsecond timestamps; native multi-rate and non-uniform axes preserved |
| Fraction digits | the fewest that write every native timestamp exactly (gcd over the whole axis, including the origin's microseconds), at most 6 unless the recording's own spacing is finer; one count per recording (1 Hz → 0, 50 Hz → 2, 1 kHz → 3, 5 kHz + µs origin → 6, 2 MHz → 7) |
| Waveform alignment | the endpoint reads only the recording and its own time-reference metadata; no manual offset or t0 can reach it |

`[PROPOSAL]` (implementation choice) An unverified-basis recording is shown in elapsed seconds, labelled "Elapsed (s) · clock unverified" with a tooltip, exactly as the existing Table shows it — not as the recorder's raw clock digits with
"(timezone unverified)" (the Waveform sidebar's convention). It is the more conservative reading of "do not manufacture absolute dates" and "preserve the existing applicable time basis"; the owner may prefer the raw-digit presentation.

## F. Numerical display and invalid-value handling

`[FACT]` A finite number is `String(value)` — the shortest round-trip text — with no rounding, no precision control and never the lossy waveform formatter (static test). Browser tests: `12.700000000000001`, `0.1`, `1e-7`, `5e-324`,
`123456789.12345679`, `-0.0001`, `1e21` and `3` are shown exactly as stored and every shown text parses back to its stored double. States (browser test, one table): `0` valid zero, `NaN`, `Inf`, `-Inf`, `N/A`, and an empty cell for a
missing sample are six different things — different text, classes, tooltips and colours — and no missing or invalid value is ever shown as `0`. Loading placeholders carry no text. A failed request shows "Unavailable" cells, a status line and a Retry
button, with no automatic retry loop.

`[FACT]` What an independent recording can produce: NaN and ±Inf (preserved distinctly by `waveform_data`). `invalid` (a stored calculated value of unknown classification, S8) and `missing` (a merged-table cell with no native sample, S5) are in the contract and rendered
but have no producer yet; nothing reconstructs a classification the engine does not hold.

`[OPEN O-4]` **Readability on the owner's recordings** (`numerical_readability_owner_recordings.txt` (retained privately; not published), the page's own formatter over the first 500 rows of every analog channel): Recording A median 10 / p95 17 significant digits, 14.9 % of cells
need 15 or more; Recording E median 11 / p95 17, 24.7 %; Recording F median 11 / p95 17, 24.7 % — consistent with the S0 estimate (15–23 %). Examples of such values are shown on screen; they are real sample values and are not reproduced here. Every shown text parses back to its stored double. Nothing was
rounded to make them look cleaner; the displayed digits are not a claim about instrument accuracy. Screens: retained privately (not published). **The owner judges acceptability in UAT.**

## G. Frontend virtualisation

`[FACT]` `table-grid.js`: fixed 22 px rows, two spacer rows and only the rows near the viewport (overscan 8) — a table's DOM does not grow with the recording (browser tests: 10,001 and 60,001 rows give the same DOM row count, < 80; a 1,000,000-row recording renders 40 rows /
82 cells and 3,432 live elements in the whole page). Rows are keyed by native row index: a row that stays keeps its element and is rewritten only if what it shows changed, so a scroll touches only the rows that entered or left and adding a column rewrites the visible rows of that one
table. No third-party grid (static test); column virtualisation was not needed (100 columns × ~49 rows ≈ 4,900 cells measured, section J). The header row is sticky and the Timestamp column is frozen, with the corner above both (browser test measures that both stay put while the table scrolls
both ways and a channel column scrolls away).

`[FACT]` **Scroll geometry.** A browser caps a scrollable element's height (about 17.9 million px in Firefox, 33.5 million px in Chrome and Safari). Up to `WW_TP_GRID_MAX_SCROLL_PX` = 8,000,000 `[PROPOSAL]` the scroll range is exact (one pixel is one pixel; ≈ 363,000 rows); above it
the range is held at the cap and the scroll position maps **linearly** onto the row range, so the first native row is at the top and the final native row is at the bottom and every row is reachable by wheel or thumb; nothing is truncated or skipped. Browser tests: 300,000 rows (exact), 5,000,000 rows
(scaled: the scroll fraction equals the row fraction to within 1 %; the final row 4,999,999 is rendered on screen and the first row returns on scrolling back), 1,000,000 rows. Safari and Firefox were not available to confirm the limits empirically; the cap is below both documented limits.

## H. Caching, request lifecycle and race protection

`[FACT]` `table-data.js` (all covered by `table-s3-lifecycle.spec.js` with a controlled endpoint): one store per recording; chunks of 500 rows `[PROPOSAL]`; one request per (chunk, missing columns) — activating a channel fetches that one column, with no timestamps when the chunk's are cached (test asserts the request
body); hiding a column removes nothing, so re-showing is served from the cache with no request (test counts requests) and activates in ≈ 60 ms; pending work is replaced by every window change so the queue cannot grow, at most 4 requests are in flight (test: max observed 4 under 200 random toggles and jumps),
requests for chunks or columns no longer needed are aborted (247–289 of ~310 aborted in that run), identical windows are never requested twice, and two columns activated together are one request per chunk. A response is applied only to the store generation that asked for it in the same workspace; therefore:
out-of-order responses cannot put a value on another row (test with earlier chunks answered later), a recording removed while its data is in flight is never restored (and neither is its column), a workspace reset leaves nothing cached or selected, leaving the Table page aborts its requests and returning loads the window, a changed
`time_reference_revision` (by catalogue event, or noticed only in a response) or a changed total row count drops the store and refetches, and one recording's data never reaches another recording's table. Cache bound: 3,000,000 value cells and 1,000,000 timestamps `[PROPOSAL]`; eviction takes the oldest data not on screen and never the window being shown
(test fills the cache past its budget; a 1,000,000-row walk of 24 positions stays within it). Failures are recorded per (column, chunk), shown, and retried only on the user's Retry.

`[FACT]` One S2b defect found and fixed because the spec required it: `wwTpWsRender` re-appended **every** table container whenever any changed, which resets every table's scroll position. `wwTpWsPlaceSections` now moves only containers that are out of place (browser tests: adding a column, adding a table after or before an
existing one, and removing and recreating a table leave the others' scroll positions exactly).

## I. Adaptive layout and responsive behaviour

`[FACT]` No layout rule changed (the S1 flexbox rule still counts `section.ww-tp-table`). Browser test on real data-filled tables: one table fills the workspace, two share it equally with no outer scroll, three scroll in the workspace with each ≥ 240 px, and a filled table scrolls inside itself, not the page. Sticky header and frozen column are
measured while scrolling. Tables narrower than their container keep exact column widths (the S2b CSS stretched them). The responsive Sources drawer (S2a / S2b) is unchanged and its tests pass; screens `12a` / `12b` show 640 px with the drawer closed and open. The S2b structure tests (32) pass with three adaptations (section K).

## J. Measured performance against the provisional targets

**Methodology** (`browser-tests/table-s3-performance.spec.js`, `scripts/diagnostics/table_s3_performance.py`; raw output in the original evidence (retained privately; not published)):

- *Representative recordings*: the owner's seven BEN recordings of a real multi-recorder disturbance event (all 5 kHz; 1,854–151,713 rows; 42–126 analog and 88–420 digital channels; `.dat` 1.2–97 MB) — the S0 set; the representative cases are Recording A (smallest), Recording E (32,693 rows, long) and Recording F (32,815 rows, 126 analog / 420 digital: the widest). A **synthetic** 1,000,001-row recording (5 kHz × 200 s, uploaded as ASCII COMTRADE) and synthetic 100 k / 1 M-row frames (backend script only) supplement them and are labelled as such.
- *Selected channel counts*: 1, 10, 16 (uncached walk), 20, 60 and 100 columns; three tables × 20 columns.
- *Hardware and browser*: Windows 11 (10.0.26300) x64, Intel Core Ultra 7 265U, 14 logical CPUs, 16.6 GB; Chromium 151.0.7922.34 headless (Playwright), one worker; Node v24.15.0; Python 3.12.10, pandas 3.0.2, numpy 2.4.6.
- *Backend*: uvicorn (the Playwright web server) on loopback, one process; the script also times the endpoint in-process through `TestClient`.
- *Cold / warm*: "cold page cache" = nothing cached by the page; "cold backend" = the first request on a recording, which also builds its timestamp profile; warm = cached. *Network*: loopback only; no latency or bandwidth limit was simulated, so real-network figures are **not measured**.
- *Measurement boundaries*: an in-page `performance.now()` delta from the click (or scroll) to **two animation frames after** the condition holds, so layout and paint are included. "Feedback" = the sidebar row is pressed and the column header exists; "first rows" = ≥ 10 rendered rows show a real value in the new column and a real timestamp. Frame times are `requestAnimationFrame` deltas; long tasks come from a `PerformanceObserver`.
- *Repetitions*: 15 per scenario (30 for the backend script, after one discarded warm-up); median, 95th percentile and maximum are reported. *Baseline*: the S0 harnesses and recordings; the S0 table endpoint was re-timed in the same process (below) because the machine state differs from the S0 run.

**Browser, owner recordings (Chromium, loopback; 15 runs each; ms — median / p95 / max):**

| Scenario | Recording | Visual feedback | First visible rows |
|---|---|---|---|
| First activation after upload (page and backend cold; 1 run) | Recording A (1,854 rows, 42 analog) | 67 | 136 |
| First activation after upload (page and backend cold; 1 run) | Recording E (32,693 rows, 42 analog) | 25 | 100 |
| First activation after upload (page and backend cold; 1 run) | Recording F (32,815 rows, 126 analog, 420 digital) | 23 | 89 |
| Initial load, page cache cold / backend warm | Recording A (1,854 rows, 42 analog) | 24 / 29 / 32 | 97 / 99 / 148 |
| Initial load, page cache cold / backend warm | Recording E (32,693 rows, 42 analog) | 24 / 34 / 36 | 98 / 99 / 114 |
| Initial load, page cache cold / backend warm | Recording F (32,815 rows, 126 analog, 420 digital) | 25 / 33 / 39 | 98 / 100 / 115 |
| Cached column activation (hide, show again) | Recording A (1,854 rows, 42 analog) | 30 / 32 / 32 | 63 / 64 / 65 |
| Cached column activation (hide, show again) | Recording E (32,693 rows, 42 analog) | 30 / 32 / 34 | 63 / 65 / 67 |
| Cached column activation (hide, show again) | Recording F (32,815 rows, 126 analog, 420 digital) | 30 / 31 / 31 | 63 / 65 / 67 |
| Uncached column activation (a further channel, 15 different channels) | Recording A (1,854 rows, 42 analog) | 37 / 48 / 50 | 106 / 124 / 127 |
| Uncached column activation (a further channel, 15 different channels) | Recording E (32,693 rows, 42 analog) | 32 / 40 / 53 | 94 / 110 / 122 |
| Uncached column activation (a further channel, 15 different channels) | Recording F (32,815 rows, 126 analog, 420 digital) | 32 / 37 / 41 | 95 / 110 / 113 |

**Scrolling, large workloads and the 1,000,000-row case (browser):**

| Workload | Result |
|---|---|
| Recording E, 10 columns, 240 frames scrolling 30 rows per frame | frame time 17 / 22 / 27 ms (median / p95 / max); 0 frames over 50 ms; 0 long tasks; DOM 48 rows / 530 cells; JS heap 7.5 MB |
| Recording E, 15 random jumps: time until the window shows real values | 66 / 199 / 200 ms |
| Recording F, 100 columns activated at once | ready in 344 ms; 2 requests, 0.77 MB; DOM 40 rows / 4042 cells, 16,341 live elements; JS heap 6.6 MB |
| Recording F, 100 columns, 15 random jumps to a filled window | 146 / 447 / 496 ms; JS heap 10.8 MB |
| Three recordings × 20 columns, activated together | ready in 236 ms; 3 requests; DOM 14,301 live elements; JS heap 6.8 MB |
| 200 random channel toggles and jumps, 12 ms apart (Recording E) | 4588 ms; 0 long tasks; 319 requests, 310 aborted, 0 failed; at most 4 in flight; cache 17,000 cells; JS heap 6.2 MB |
| **SYNTHETIC** 1,000,001-row recording, upload | 8837 ms |
| 1M rows, first activation (page and backend cold) | feedback 22 ms, first rows 121 ms |
| 1M rows, 15 random jumps across the scaled range | 49 / 196 / 196 ms; final row rendered: 1000000; DOM 39 rows, 3,429 live elements; JS heap 5.9 MB |
| 1M rows, 240-frame sweep across the scaled range | frame time 17 / 18 / 22 ms; 0 frames over 50 ms |

**Backend** (`backend_performance.txt` (retained privately; not published); in-process `TestClient`, 30 runs after a warm-up; median / p95 in ms — payload):
a 500-row window of 1 column (with timestamps) 2–4 / 3–6 ms — about 13 KB; of 10 columns 3–4 / 4–6 ms — about 80 KB; of 20 columns 3–5 / 5–9 ms — about 155 KB; of 60 columns (Recording F, 126 analog channels) about 10 / 11–13 ms — about 460 KB. First/mid/last windows are indistinguishable (the cost scales with
cells, not with position or recording length: the 1,000,000-row synthetic frame is 3–6 ms for the same windows). The first request on a recording builds its timestamp profile: 3–8 ms on the owner recordings, 44 ms on 1,000,000 rows, then cached. RSS did not grow across the timed requests (the frame is sliced, never copied).

**Verdicts** (provisional O-10 targets; local, synthetic-supplemented, not production guarantees):

| Target | Verdict | Basis |
|---|---|---|
| Sidebar activation visual feedback ≤ 100 ms | **MET** | warm: median 24–37 ms, p95 ≤ 48 ms, max 53 ms (owner recordings, 15 runs each); first activation after upload (page and backend cold, one run): 23–67 ms; 1,000,001 rows: 22 ms |
| First visible sample rows ≤ 1 s (representative local case) | **MET** | warm backend, cold page cache: median 94–106 ms, max 148 ms; first activation after upload (cold, one run each): 89 ms (Recording F), 100 ms (Recording E), 136 ms (Recording A); 1,000,001 rows cold: 121 ms |
| Cached column activation ≤ 100 ms | **MET** | first rows again after hide / show: median 63 ms, max 67 ms; sidebar feedback median 30 ms, max 34 ms |
| Uncached column activation ≤ 500 ms (representative local case) | **MET** | a further channel: median 94–106 ms, p95 ≤ 124 ms, max 127 ms (Recording A / Recording E / Recording F, 15 different channels each); a 100-column jump to an uncached window peaked at 496 ms |
| Scrolling responsive, no sustained UI blocking | **MET** (local) | 240 frames of 30 rows: frame time 17 / 22 / 27 ms (median / p95 / max), 0 frames over 50 ms, 0 long tasks; the same on 1,000,001 rows (17 / 18 / 22 ms); 200 random toggles and jumps: 0 long tasks, 0 failed requests, at most 4 in flight |
| Rendered rows bounded by viewport and overscan | **MET** | 40–49 body rows whatever the recording (10 k → 1 M rows) |
| Retrieval limited to selected columns and row windows | **MET** | request bodies carry only the missing columns and one 500-row chunk |
| No full-dataset DOM rendering | **MET** | same as above |
| No downsampling | **MET** | values bit-for-bit equal to stored samples |
| Real-network behaviour, other browsers, production-scale recordings | **NOT MEASURED** | loopback only; Chromium only; the largest owner recording is 151,713 rows |

**S0 comparison.** The existing Table sent every column of 200 rows (26 k–109 k cells, 0.2–0.6 MB) and rendered 47 k–131 k DOM elements in 0.7–2.9 s (S0 browser baseline). The new viewer asks for the selected columns of one chunk (12.6 KB with timestamps for one column, 157 KB for 20 columns, 462 KB for 60 columns of Recording F) and keeps the DOM at a few thousand elements. In-process on this run, the existing default page took 14–59 ms; the same process serves a 500-row window of 20 columns in 3–5 ms (60 columns: ≈ 10 ms).

**Bottlenecks and observations.** The first request on a recording builds its timestamp profile in one pass over the time axis (3–8 ms on the owner recordings, 44 ms on 1,000,000 rows) and is cached afterwards. The 100-column activation spends its time in two 64-column requests (0.77 MB) and
rendering ≈ 4,100 cells (≈ 210 ms). Jumping to an uncached window with 100 columns takes a median 106 ms (p95 307 ms), dominated by the round trip and the cell rendering. No target was missed, so no remedial action is recommended; the browser JS heap stayed at 6–12 MB. Backend memory: the request slices the frame; the process RSS did not grow across the timed requests.

## K. Automated tests and regression results

All results are for the committed implementation `ec89854` (a clean worktree apart from the documentation of this slice), Windows 11, one Playwright worker.

| # | Command | Result |
|---|---|---|
| 1 | `backend/` — `pytest -q` (main checkout's venv; the whole backend suite) | **17,606 passed, 411 skipped, 28 warnings, 0 failed** (20 min 23 s). S2b `e460ebe` recorded 17,524 passed; the net increase is 82, of which the three new S3 files account for 79 tests (52 service, 19 API, 8 static guards); the other 3 were not traced. The warning count (28) is unchanged from S2b. |
| 2 | `browser-tests/` — `playwright test --reporter=list` (the whole browser suite) | **2,078 passed, 9 failed, 23 skipped** (1.2 h). Classified below. |
| 3 | `browser-tests/` — `playwright test waveform-legend-visibility.spec.js` ×2 | 14 passed, 14 passed (S3) |
| 4 | `browser-tests/` — `playwright test waveform-legend-visibility.spec.js -g "legend and sidebar synchronize hidden members" --repeat-each=20 --workers=1` | **S3 `ec89854`: 39 passed, 1 failed**; **S2b `e460ebe` (no S3 code): 37 passed, 3 failed** |

**S3-specific browser tests** (inside run 2): `table-s3-data-viewer.spec.js` 17 passed + 1 evidence test skipped without `TABLE_S3_EVIDENCE_DIR`; `table-s3-lifecycle.spec.js` 22 passed; `table-s2b-channel-selection.spec.js` 31 passed (adapted in three places, see N) + 1 evidence test skipped; `table-page-shell.spec.js` 20 passed (unchanged by S3; its asset-loading test also passes). `table-s3-performance.spec.js` (7) and `table-s3-evidence.spec.js` (3) are skipped in a plain run by design: they need `TABLE_S3_REFERENCE_DIR` (and `TABLE_S3_EVIDENCE_DIR`) and were run separately; their output is in the original evidence (retained privately; not published) (the performance run followed the implementation commit by two minutes). The other 11 skips are the existing environment- or data-gated ones (`ben5k-*`, `table-redesign-s0-performance`, `waveform-measurement-values`, `nf2_recording_details_nominal_frequency:678`).

**Classification of the 9 browser failures** (none is assumed pre-existing because it passes in isolation; each was compared with the recorded baseline and, where it was not on it, tested on a tree without S3):

| Failure | Classification | Evidence |
|---|---|---|
| `data-issues-estimate-fill` ×2, `data-issues-panel` ×2, `data-preparation-sticky-header`, `sampling-rate-format` (6) | **Confirmed baseline** | Each fails in its CSV-upload set-up (`#wwRdRecordingList … [data-source-kind="csv"]` not found), the same six tests and the same step as the S2b full run (the S2b record's failure classification; the CSV set-up failure was also seen on S1 and S2a) |
| `rms_waveform_toggle.spec.js:98` | **Confirmed baseline** | Fails identically on S1 and S2a (S2b record) and on the S2b full run |
| `waveform-legend-visibility.spec.js:9` — *Grouped* and *Custom* ("legend and sidebar synchronize hidden members and overflow") | **New in this run's list; intermittent, and not caused by S3** | The assertion is a geometry check of the legend (`assertLegend`: every legend item must stay inside the legend box). The whole file passed twice on S3 (14 + 14); with the same two tests repeated 20 ×, S3 failed 1 of 40 and **S2b `e460ebe`, which has none of the S3 code, failed 3 of 40**. They passed in the S2b full run by chance. The S3 scripts are loaded app-wide but act only on the Table page's own DOM (`#wwTpWorkspace`), and the `table-page.css` additions are scoped to `.ww-tp-*`, so nothing in the Waveform legend's markup or styling is touched. Recommended: record as baseline-intermittent, and treat the test as timing-sensitive (a follow-up outside this slice). |

No failure was introduced by S3. The two S2a-era unexplained tests (`pu-voltage-base-side-retirement:92`, `ui_rec_001_recording_info:142`) and the S2b-run intermittents (`nf2_recording_details_nominal_frequency:172` / `:196`, `calculated-current-manual-pu:205`) passed in this run.

**Not run:** Firefox and WebKit (not installed here), an actual `docker build` of the frontend image (no Docker; covered by the static Dockerfile guard), an Alembic / database check (no migration in this slice).

## L. Actual application screenshots and owner UAT evidence

Real application, the owner's recordings, written by `table-s3-evidence.spec.js` (commands in section K). The original screenshots and measurement files are derived from the owner's recordings and are **retained privately, not published**; the spec reads its recording list from a private configuration file (`browser-tests/support/table_reference_recordings.js`). Synthetic recordings are labelled as such in the private files. Mapping to the UAT list of the instruction:

| # | UAT item | Image / file |
|---|---|---|
| 1 | Empty Table workspace | retained privately; not published |
| 2 | Single recording, active analog channels (Recording E) | retained privately; not published |
| 3 | Analog and digital together | retained privately; not published |
| 4 | Two stacked tables / | retained privately; not published |
| 5 | Three or more tables with outer scrolling | retained privately; not published |
| 6 | Independent internal scrolling | retained privately; not published |
| 7, 8 | Frozen Timestamp column; sticky headers | retained privately; not published |
| 9 | Channel activation and deactivation | retained privately; not published |
| 10 | Long recording navigation (Recording G, 151,713 rows) | retained privately; not published |
| 11 | Timestamps at different sampling rates (owner 5 kHz; **synthetic** 50 Hz, 1 kHz, 9600 Hz) | retained privately; not published |
| 12 | Single-date and cross-midnight (**synthetic**) | retained privately; not published |
| 13 | Numerical display on the owner's recordings | retained privately; not published |
| 14 | Responsive Sources drawer | retained privately; not published |
| 15 | Waveform / Table selection independence | retained privately; not published |
| 16 | Comparison against the approved minimalist HTML mockup | **NOT PERFORMED** — the mockup was not available to the agent in S1 and is still not in the repository or on the machine; the owner should compare during UAT (the layout follows the instruction's list and the existing toolbar, table and theme conventions) |

Carried forward, **not performed**: the provisional 240 px minimum height as an owner acceptance, Firefox and Safari, an actual Docker image build with asset HTTP verification (no Docker here; the static Dockerfile guard now covers all five table scripts), numerical-readability acceptance, interactive owner UAT.

## M. Complete files changed

21 files changed, 4,277 insertions, 31 deletions against S2b `e460ebe` (`git diff --stat e460ebe..ec89854`), plus the documentation and evidence of this record.

| Area | File | Change |
|---|---|---|
| Backend | `backend/app/services/table_data_service.py` | new — windowed raw-sample retrieval, exact nanosecond timestamps, value states, timestamp profile |
| Backend | `backend/app/schemas/table_data.py` | new — request / response contract |
| Backend | `backend/app/api/v1/sources.py` | the additive `POST …/table-window` route and its error-status map (the existing `GET …/table` is unchanged) |
| Backend | `backend/app/services/errors.py` | four additive error classes |
| Frontend | `frontend/table-format.js` | new — value and timestamp formatting |
| Frontend | `frontend/table-data.js` | new — bounded cache, request lifecycle, race protection |
| Frontend | `frontend/table-grid.js` | new — virtualised grid |
| Frontend | `frontend/table-workspace.js` | grid hookup, minimal-move section placement, status span, header structure |
| Frontend | `frontend/table-page.css` | grid, states, frozen column, sticky header (the responsive block stays last) |
| Frontend | `frontend/index.html` | three script tags |
| Frontend | `frontend/Dockerfile` | three `COPY` lines |
| Tests | `backend/tests/test_table_data_service.py`, `test_table_data_api.py`, `test_frontend_table_data_viewer_s3.py` | new |
| Tests | `backend/tests/test_frontend_table_selection_s2b.py` | adapted (two guards, see N) |
| Tests | `browser-tests/table-s3-data-viewer.spec.js`, `table-s3-lifecycle.spec.js`, `table-s3-performance.spec.js`, `table-s3-evidence.spec.js` | new |
| Tests | `browser-tests/table-s2b-channel-selection.spec.js` | adapted in three places (see N) |
| Scripts | `scripts/diagnostics/table_s3_performance.py` | new — backend benchmark |
| Documentation | `docs/project-memory/DECISIONS.md` (DEC-221 Amendment 4), `TABLE_PAGE_DESIGN_SPECIFICATION.md` (section 15), this record, `CURRENT_STATE.md`, `HANDOFF.md`, `MIGRATION_PLAN.md` | updated / new |
| Evidence | the original evidence (retained privately; not published) | 17 screenshots, performance and numerical / timestamp output |

Not touched: the legacy Table endpoint and page, Split View, the signal catalogue, the Waveform, HCG, CT/VT, Per-Unit, calculated channels, IC01, infrastructure, dependencies.

## N. Engineering integrity and scope compliance

**Integrity.** Original recordings are immutable (a test compares the frame before and after retrieval; the service only reads). Native values are unchanged and unrounded; no CT/VT, Per-Unit, calculation, calculated-channel engine, authoritative timestamp verification or interpretation, time-group, alignment or existing-API change; no new dependency; no infrastructure change. The timestamp authority is consumed, not reimplemented; new numerical and timestamp logic is tested against independent oracles (`Fraction`, `datetime`, `float.hex`, the sine the fixture was generated from, the existing endpoint).

**Scope.** Done: the additive endpoint and service, full-resolution raw analog and digital retrieval, selected-column and windowed retrieval, the virtualised grid, the bounded cache, native timestamp presentation, the approved numeric formatting, loading / empty / error / unavailable states, the sticky header and frozen Timestamp column, tests, measurements, documentation. **Not done (not authorised):** time-range filtering, Go to Time, synchronised merging, export, column resizing / reordering, cell and range copying, calculated-channel retrieval, search / expansion consolidation, Waveform / Table toggle controls, any change to the legacy Table (kept, with its API), new dependencies, IC01, push, merge, deployment, and S4 or later. The toolbar controls (Time Range, Apply, Reset, Go to Time, Synchronise, Export) stay disabled; the feature gate is unchanged; the obsolete S2b "not shown yet" note is removed.

**Adapted existing tests (the only ones, each because S3 supersedes the S2b statement it made):** `backend/tests/test_frontend_table_selection_s2b.py` — the workspace-script guard now says the script still draws only containers and headers (empty `<tbody>`) and that the S2b note is gone, and the stylesheet guard no longer requires `.ww-tp-pending` and asserts it is gone; `browser-tests/table-s2b-channel-selection.spec.js` — the `tables()` helper no longer reads the note or counts rows, the "structure only" test asserts the header structure and that selecting a column asks only `table-window` (never the legacy endpoint), and the Timestamp header is read through `.ww-tp-col-name`. No assertion about the Waveform, HCG, the catalogue, Split View, the existing Table API, timestamp verification, CT/VT, Per-Unit, drawers or Docker packaging was weakened.

## O. Remaining limitations and unresolved decisions

- `[OPEN]` O-4 numerical-display acceptance (UAT); O-10 final performance acceptance; O-7 before S4; O-1 collision and unsupported-precision handling before S5; the unverified-basis presentation choice (E).
- Not performed: owner UAT, the mockup comparison, the 240 px acceptance, Firefox / Safari, a Docker image build with HTTP asset verification, real-network measurements, recordings beyond 151,713 rows (a 1 M-row result is synthetic).
- Known limits: a time axis longer than ≈ 104 days at nanosecond resolution is refused rather than rounded; above ≈ 363,000 rows one scroll pixel moves a fraction of a row (the range is scaled); calculated channels are refused until S8; a table narrower than its container leaves the remainder empty; `-0.0` is shown as `0`.
- Provisional implementation parameters (not owner requirements, not settings): 500-row chunk, 64 columns per request, 4 concurrent requests, 90 ms scroll throttle, 3,000,000-cell and 1,000,000-timestamp budgets, 22 px rows, overscan 8, 8,000,000 px scroll cap, 152 px channel columns.
- Regression findings: see K.

## P. Recommended controlled UAT strategy

`[PROPOSAL]` — nothing is deployed; the owner decides.

1. **Local first.** The owner opens the feature-gated page against local code (`?tablePage=1`, backend from the worktree) with their own recordings, walking the list in section L. This needs no deployment and no change to DEV.
2. **A short-lived DEV branch deployment, only if the owner wants it on a shared surface**: publish the S3 branch (or an integration branch of S0–S3) as a `uat/dev-table-s3-<date>` ref and use the existing **Deploy Powerwave** `workflow_dispatch` with target `dev`, exactly as the earlier PU / NF / RMS slices did, with the gate opened by `?tablePage=1` (no environment emits the flag, so ordinary DEV users see nothing). Verify by `/health`, `/config.js` and `openapi.json` containing `table-window`, then a smoke of the Table page. Roll back by re-running the previous DEV deploy. Do not disturb other DEV activity: schedule a window, and note that IC01 is **not** part of this stack.
3. **Order**: S0–S2b are unmerged local commits, so a deployment needs a published stack (S0 → S3) and a fresh IC01 reconciliation assessment first; that is the owner's call and is not made here.
4. **Cross-browser and Docker**: run the S3 browser specs in Firefox and WebKit (not installed in this environment) and build the frontend image once, then request `table-format.js`, `table-data.js`, `table-grid.js` over HTTP.
5. **Acceptance record**: the owner's UAT findings go into DEC-221 as an amendment (O-4 acceptance, the 240 px minimum, O-10 final acceptance, the mockup comparison).

## Q. Verdict

**COMPLETE WITH CONDITIONS. Every required element is delivered and verified on `ec89854` (backend 17,606 passed / 0 failed; browser 2,078 passed, of which the 9 failures are the 7 confirmed baseline failures plus 2 intermittent Waveform-legend tests that fail at a comparable rate on S2b without any S3 code). The conditions: owner UAT and O-4 numerical-display acceptance; O-10 final performance acceptance from loopback / Chromium measurements only; the approved mockup comparison, the 240 px minimum, Firefox / Safari and a Docker image build are not performed; and nothing is pushed, merged or deployed.**

# Table Page Redesign — S5c-6 final optimisation and closure (2026-12-10)

Status: **COMPLETE** (local candidate; the conditions of the first closure report, finding F-1 above all, are closed in [section 18](#18-final-targeted-closure-addendum-f-1-corrected-2026-12-11); awaiting owner acceptance and a separate DEV publication authorisation; nothing pushed, merged or deployed). Governing decisions: [DEC-221 Amendment 15](DECISIONS.md#amendment-15-2026-12-10-s5c-6--s5c-report-reviewed-d-1-to-d-4-and-op-b2-decided-s5c-6a-to-s5c-6d-final-optimisation-and-closure-authorised) and [Amendment 16](DECISIONS.md#amendment-16-2026-12-10-s5c-6--risk-based-proportionate-regression-strategy-adopted-for-the-s5c-closure-owner-approved-governance-decision). Predecessor: [S5c record](TABLE_PAGE_REDESIGN_S5C_2026-12-09.md) (benchmarked reference `041aa83`).

Central principle: **measure first, optimise second, preserve engineering correctness.** Nothing is pushed, merged or deployed; DEV (`4db7cd9`) and PROD are unchanged; S6 is not started. Every number below is a measurement on one local machine (a hybrid-CPU laptop, mostly on battery power, headless Chromium, 60 Hz display, 2.4 GiB free memory) with synthetic data; none is a capacity, a guarantee or a hosted-environment result. Raw observations, traces and screenshots are kept outside the repository; the sanitised tables referenced here are in `evidence/table-s5c/`.

## 1. Baseline, branch and worktree isolation

| Item | Verified value |
|---|---|
| Closure branch / worktree | `feature/table-s5c-closure-20261210`, a separate git worktree created from `041aa83` (the benchmarked S5c reference; its own worktree and branch are untouched) |
| Accepted S5b reference | `453d380` (production `backend/app` and `frontend/` of `041aa83` are **identical** to it: empty diff) |
| Other preserved references | `52ce4e2e` (sanitised S5b candidate), `f0a7c99` (accepted S5a-1 backend), `080201c` (S5a-0), `84477d3` (S4), DEV `4db7cd9`, `origin/main` `930c782` (fetched; unchanged) |
| Contaminated S5b lineage | `5886b15`, `5151a2b`, `1b619fc`, `aec8af8` are not ancestors of the closure branch; no history rewrite |
| Tested source of the S5c benchmark | The S5c evidence was recorded at commits `3d4b44c`, `904732b` and `ae067b8` (test support and documentation only). The production tree under test was the `453d380` tree throughout. The measurement definitions are those of the S5c record, sections 7 to 9 |

## 2. Owner-approved closure decisions

Recorded in DEC-221 Amendment 15: D-1 (staged horizontal column virtualisation, OP-F1A first; OP-F1B not authorised), D-2 (OP-B1 characterisation only), D-3 (WebKit investigation and narrow, confirmed Table-related corrections), D-4 (60-minute soak on the final candidate; headed testing deferred only if genuinely environment-blocked), OP-B2 (conditional, diagnostic-only `build_ms` timer).

## 3. Existing rendering architecture (characterised before any change)

Read from the source of `041aa83` and measured on the benchmark fixtures:

* **One grid for both presentations.** Independent and synchronised tables are the same container (`.ww-tp-table`) created by `table-workspace.js` and drawn by the same `wwTpGrid*` functions in `table-grid.js`; a synchronised table is a grid whose store is a prepared revision. One change therefore covers both.
* **Rows were already virtualised** (fixed 22 px rows, two spacer rows, a window plus 8 rows of overscan, scroll height capped at 8,000,000 px). **Columns were not:** every logical column had a `<col>`, a header cell and a cell in every rendered row. At the 1,600 x 900 benchmark viewport 39 rows were drawn, so the DOM held 39 x (columns + 1) cells: 273 (6 columns), 1,131 (28), 3,159 (80), 6,591 (168) and 11,271 (288).
* **Column width authority:** `WW_TP_GRID_CHANNEL_COLUMN_PX` (152 px, in a `<colgroup>`, fixed table layout); the horizontal scroll extent is the table width. The Timestamp column is frozen at the left edge by `position: sticky` (UAT-003 semantics untouched).
* **Header cells** were made and kept by `table-workspace.js` (keyed, two-line header) and all of them were always in the DOM.
* **Data:** `wwTpGridRequest` hands the data layer every available column for the row window, so the data windows already contain all selected columns (that is the S5b retrieval design and is unchanged).
* **Cost model (S5c record, section 12, re-measured):** the cost of a render is proportional to the cells it writes. In the 120-event vertical stress on the 288-column fixture the baseline wrote 1,121,609 cells (3,881 row rebuilds) and spent 5.85 s in the row synchroniser; the same run on the final candidate wrote 64,480 cells and spent 0.69 s.
* **Insertion points:** `wwTpGridSetColumns` (the logical column list), `wwTpGridRender` (once per frame, where the viewport is measured) and `wwTpGridSyncRows` (the row signature).

## 4. OP-F1A design (S5c-6A)

**Logical model and rendered model are separate.** `grid.columns` is the complete logical column list in activation order, unchanged. The grid adds one number pair, `colFirst .. colLast`, the **rendered run**: the channel columns it draws. Nothing else changed: activation, order, group participation, the union, values and the data requests belong to the logical model and do not depend on the run.

* **Run placement** (`wwTpGridUpdateWindow`): the viewport's columns follow from `scrollLeft`, the viewport width, the frozen Timestamp width and the 152 px column width. The run is those columns plus **6 columns of overscan** each side, and it is kept (not recomputed) while the viewport stays at least **1 column** inside it, so a slow scroll rewrites the rows once per several columns. A table whose columns all fit the run draws exactly the cells it always drew (no gap cell, no `aria-colindex`).
* **Scroll extent and scrollbar:** the `<colgroup>` keeps one `<col>` per logical column and the table keeps its full width, so the scroll extent, the thumb and every column position are exactly those of the full table. The columns outside the run are stood for by **one gap cell per row** (`td.ww-tp-gap`, `colspan` = the number of columns it stands for) and one gap header cell; with fixed layout the colspan puts the run's cells at the exact x position of the full table.
* **Headers:** `table-workspace.js` still makes and keeps the header cell of every logical column (keyed, now detached when not drawn) and hands them to the grid; the grid places the run's headers (two-line design, colour, recording label and accessible title unchanged) between the Timestamp header and the gap cells. Header and body use the same run, so they stay aligned.
* **Timestamp column:** unchanged and frozen (`sticky; left: 0`); its authority, format, precision, timezone, Time-of-Day and elapsed-only behaviour are untouched.
* **Accessibility:** `aria-colcount` states the logical width (columns + 1); when the run is partial every drawn header and cell carries `aria-colindex` (its logical position), and the gap cells are `aria-hidden`, so assistive technology reads the logical table and never a spacer. The scroll region stays one focusable region, native keyboard scrolling is unchanged, and no focusable control is inside a cell, so ordinary scrolling cannot remove focus.
* **Dynamic changes:** a change of columns places the run from the viewport the last render measured (no layout read in the click path; a first version read layout there and added about 24 ms to the Synchronise acknowledgement, found by the narrow-table check and corrected). Viewport resize, drawer and sidebar changes (a `ResizeObserver` already queues a render), channel addition, removal and reactivation, Show all / Hide all, Synchronise / Unsynchronise, participant changes, Apply / Reset / Go to Time, Table / Waveform navigation and workspace reset all go through the same render, which re-measures; the browser clamps `scrollLeft` when the logical width shrinks. No listener, observer, controller or retained node was added.
* **Not touched:** the backend, the API, the row-window sizes, the data layer, the O3 index and cache, the 120 ms coalescing, and viewport-aware retrieval (OP-F1B). The complete logical column model stays independent of the DOM, so S6 export and S7 column resizing, reordering and copying can work on the logical columns; none of them is implemented.

The overscan was chosen from a measured trade-off (`evidence/table-s5c/s5c6a-overscan-tradeoff.md`): a larger run draws more cells per vertical scroll step but is rewritten less often by a horizontal one. With the stress patterns (300 to 900 px per 16 ms) a smaller run is better; with ordinary 120 px wheel notches 6 and 12 are equal. 6 was kept: the simplest bounded strategy, no adaptive behaviour.

## 5. OP-F1A correctness verification

* `table-s5c6-column-window.spec.js` (new, part of the ordinary suite, 9 tests) against the generator's own arithmetic: a 64-channel independent table and a two-recording 64-column synchronised table. For every position of a sweep from the first to the last column it asserts: fewer than half the columns drawn; header and every sampled cell share their left and right edges; the header at logical column *k* is channel *k*; every non-placeholder cell equals the generator's value for that channel and row (and the blank for a missing native sample); rows span the full logical width; **no request** during the sweep; every logical column was shown at some position; the final column is inside the viewport at the end; the final row and final column are shown together; the frozen Timestamp column stays at the left edge; a column scrolled out of view stays active and shows its data again; deactivating and reactivating a channel while scrolled keeps the position, the order and the alignment; narrower and wider viewports; Table to Waveform to Table; and a narrow table has no gap cell and no `aria-colindex`. A verifier that compared nothing would fail (the compared-cell count is asserted).
* **Cell equivalence** (`table-s5c6-bench.spec.js`): at 16 fixed (vertical, horizontal) positions on each of five fixtures the cells of the candidate were compared by row and column key with the baseline's cells at the same position: **0 mismatches in 51,000 compared cells**, no visible column left undrawn (6, 28, 80, 168 and 288 logical columns; the candidate drew at most 21).
* **Final row and final column** (all five fixtures, both trees): the final native row is drawn, the final column is inside the viewport, and the last cell of the last row is identical between the trees (including the blank of a missing native sample in the 28-column fixture).
* Values, headers and the NaN, zero and digital cases are covered by the existing S3 to S5b specifications (283 passed, section 12).

## 6. Before and after (S5c-6A)

Same host, backend, viewport (1,600 x 900), fixtures, active participants, scroll sequences and instrumentation; baseline = `041aa83`, candidate = the final frontend; the trees alternated in order. n = 5 repetitions for latency rows, so a p95 is a maximum (exploratory). Full tables: `evidence/table-s5c/s5c6a-opf1a-before-after.md`.

| Logical columns | 6 | 28 | 80 | 168 | 288 |
|---|---|---|---|---|---|
| Rendered rows (both) | 39 | 39 | 39 | 39 | 39 |
| Channel headers drawn, baseline → candidate | 6 → 6 | 28 → 14 | 80 → 14 | 168 → 14 | 288 → 14 |
| DOM cells, baseline → candidate | 273 → 273 | 1,131 → 624 | 3,159 → 624 | 6,591 → 624 | 11,271 → 624 |
| DOM nodes, baseline → candidate | 3,998 → 3,998 | 6,597 → 6,035 | 11,252 → 8,454 | 21,103 → 14,521 | 29,882 → 15,533 |
| **Vertical stress**, frame p95 ms (frames over 33 ms) | 16.8 → 16.8 (1 → 0) | 50 → 33 (30 → 9) | 100 → 33 (116 → 19) | 233 → 50 (134 → 62) | 383 → 50 (133 → 75) |
| **Diagonal stress**, frame p95 ms | 16.7 → 16.7 | 33 → 33 | 83 → 50 | 200 → 50 | 250 → 50 |
| **Vertical, ordinary notches**, frame p95 ms | 16.7 → 16.8 | 16.7 → 16.7 | 33 → 16.7 | 100 → 33 | 100 → 16.8 |
| **Horizontal, ordinary notches**, frame p95 ms (long tasks) | 16.8 → 16.7 | 16.7 → 16.8 | 16.8 → 16.8 (0 → 2) | 16.7 → 16.8 (0 → 5) | 16.8 → 16.8 (0 → 8) |
| **Horizontal stress**, frame p95 ms (long tasks) | 16.7 → 16.7 | 16.8 → 16.8 | 16.8 → 33 (0 → 3) | 16.7 → 37 (0 → 11) | 33 → 50 (0 → 26) |
| Uncached navigation p95 ms | 177 → 189 | 347 → 277 | 893 → 538 | 1,450 → 796 | 2,481 → 682 |
| Cached navigation p95 ms | 39 → 37 | 72 → 57 | 158 → 56 | 247 → 68 | 522 → 65 |
| Go to Time median ms | 61 → 70 | 97 → 95 | 169 → 98 | 289 → 116 | 446 → 109 |
| Apply median ms | 63 → 74 | 67 → 81 | 177 → 78 | 267 → 86 | 416 → 65 |
| Reset median ms | 39 → 41 | 60 → 51 | 118 → 56 | 206 → 61 | 317 → 62 |
| Channel-only change p95 ms | 62 → 48 | 93 → 79 | 196 → 76 | 360 → 92 | 506 → 92 |
| First usable table, cold p95 ms | 157 → 157 | 254 → 241 | 724 → 602 | 1,081 → 933 | 1,391 → 1,030 |
| First usable table, warm p95 ms | 160 → 166 | 405 → 389 | 506 → 403 | 848 → 754 | 1,146 → 844 |
| Synchronise acknowledgement p95 ms | 32 → 31 | 73 → 72 | 159 → 150 | 274 → 274 | 396 → 278 |
| Browser heap after the run, MiB | 6.1 → 6.2 | 14.5 → 14.3 | 26.8 → 25.4 | 51.7 → 46.4 | 58.8 → 51.6 |
| Window requests during the horizontal runs | 0 → 0 | 0 → 0 | 0 → 0 | 0 → 0 | 0 → 0 |
| Largest window response, bytes (unchanged) | 29,006 | 273,468 | 677,618 | 678,311 | 677,665 |

Reading the table:

* **Achieved:** the rendered cells of a wide table are bounded by the viewport (624 whatever the width, against 11,271 for 288 columns); every wide-table operation that rewrites rows improved by a factor of two to six (vertical and diagonal scrolling, uncached and cached navigation, Go to Time, Apply, Reset, channel-only change); **ordinary mouse-wheel scrolling of a 288-column table** went from a 100 ms p95 frame interval (120 long tasks of 120) to 16.8 ms with none; the browser heap after the run fell by 1 to 7 MiB (the widest tables most); **the narrow table is unchanged within the noise** (6 columns identical; the narrow-table first-usable check was repeated with 30 observations per cell, twice, alternating trees: cold median 264 → 248 ms, warm 283 → 267 ms, Synchronise acknowledgement median 37 → 38 ms).
* **Misses against the provisional objectives:** under the 300 to 900 px per 16 ms **stress** patterns a table of 80 or more columns still has a 33 to 50 ms p95 frame interval (about 20 to 30 frames per second in the worst percentile) against the 16.7 ms objective, and first usable table for W2 and W3 stays above the P2 warm objectives (403 and 754 ms against 300 and 500 ms). They are mandatory-invariant neutral.
* **A cost of virtualisation, stated plainly:** a stress horizontal scroll (600 px per 16 ms, about 37,500 px per second) of an 80 to 288 column table is *worse* than the baseline (p95 16.8 → 33 to 50 ms, 3 to 26 long tasks instead of none): the baseline moves the compositor's scroll without any main-thread work, while the candidate has to draw a new run every second wheel event. With ordinary 120 px notches the difference is a handful of isolated long tasks (2, 5 and 8 of 120 for 80, 168 and 288 columns) and the p95 frame interval is unchanged (16.8 ms). Larger overscan reduces the stress-pattern cost but costs vertical scrolling more (`s5c6a-overscan-tradeoff.md`), so it was not changed.
* **Not measured:** an interactive headed run (section 11 of the S5c record: headed Chromium hangs on this host) and real mouse or trackpad momentum scrolling. Headless frame pacing is a characterisation of the main thread, not the complete experience a person has on a hosted deployment; the visual smoothness assessment is deferred to S5 DEV UAT.

## 7. OP-F1B necessity assessment (S5c-6A, decision boundary)

The remaining cost of a wide table is no longer the rendering of its cells. The final-candidate profile of the 120-event vertical stress on 288 columns spends 0.69 s of its 0.90 s of script time writing 64,480 cells, and 1.7 s in layout; the data layer's ingestion of the 678 KB windows is not visible in the profile. What remains proportional to the *logical* column count is (a) the **transfer** of every window (678 KB for 80 to 288 columns, 273 KB for 28; 27 window requests of 678 KB, about 17 MiB, fetched during one W3 stress run) and (b) the browser heap (46 to 52 MiB for 168 to 288 columns).

`evidence/table-s5c/s5c6a-network-opf1b-assessment.md` (candidate, Chromium network emulation): the first usable W3 (168-column) table takes 801 ms unrestricted, 884 ms at 20 ms / 100 Mbps, 1,396 ms at 80 ms / 20 Mbps and **3,624 ms at 150 ms / 5 Mbps** (the provisional P2 objective for W3 is 3,000 ms); uncached navigation at that profile is 4,384 ms. For W2 (80 columns) the same cells are 478, 510, 787 and 1,883 ms. These are the cases in which fetching only the viewport's columns could help (the response would carry about 21 of 168 columns), and they are the only ones: unrestricted and fast networks are already within objective for the data transfer.

**Assessment:** OP-F1B is **not needed** for the practical rendering problem, which OP-F1A resolves. It is a **conditional optimisation for constrained networks and for memory** (at 168 columns and above). It would add request amplification (a request per horizontal run change, plus the cache and lifecycle rules for partially loaded columns), a column-range dimension in the data store, and probably an API parameter, and it would have to keep the O3 index, the latest-request-wins rules and the engineering values untouched. It is therefore **not proposed now**; the owner can decide after the S5 DEV UAT, when hosted network behaviour is measured. If OP-F1B is wanted, the proposal must include: the measured bottleneck (transfer at N2/N3, heap at 168+ columns), the expected benefit (about an eight-fold smaller window payload at 168 columns), the cache design (the data layer's chunk key gains a column block), the request-amplification budget (at most one extra request per run move, already coalesced), the lifecycle rules (columns released with their run, stale-response rejection per revision), the API change (an optional column subset on the existing window request, which already accepts a column list), and acceptance tests (the equivalence and sweep tests of section 5 plus a requests-per-scroll budget).

## 8. WebKit compatibility (S5c-6B)

Current status before any correction (candidate tree, WebKit project, the five specification files that failed in the S5c run): 6 failures out of 54 tests; the Waveform-state snapshot test and the B-C5 test of the S5c run behaved differently (see below). Root causes, with browser evidence:

1. **Digital-channel row clicks (UAT-001 x2, gaps x2, presentation x2; reported as "sticky-sidebar click interception").** The activation helper expanded a collapsed channel group only when Playwright's `isVisible()` said the row was hidden. Hit tests in the three engines (element rectangle, `elementFromPoint` at its centre, `details.open`, `checkVisibility()`): before expanding, in **all three** the row has a layout box of 300 x 22, `details.channel-group.open` is false, `checkVisibility()` is false and the element at the row's centre is the sidebar `<aside>`; after clicking the group's summary the row is the element at its centre in all three. The only engine difference is Playwright's `isVisible()`: false in Chromium and Firefox, **true in WebKit**, so only in WebKit did the helper skip the expansion and the click report `<aside id="wwTpSidebar"> intercepts pointer events`. This is **not a sticky-header, stacking or geometry defect and not a real usability defect**: a person cannot click a row inside a closed group in any engine and expands the group first. Correction (test-only): the helper (and three S5b closure specifications with the same line) now decide by the group's own `open` state. No forced click, no weakened assertion, sticky headers untouched.
2. **Waveform-state snapshot (`table-page-shell`, "never changes Waveform, alignment, reference or other analysis state"; 6 of 15 on WebKit).** The two snapshots differed in exactly one key: `legendFitFrame`, null before and 53 to 55 after. It is the `requestAnimationFrame` handle of the Waveform's own legend fit, which the Waveform schedules after its page becomes visible again; it is a transient scheduler handle, not analysis state, and whether it is pending when the snapshot is taken depends on engine timing. **Not a Table / Waveform state-isolation defect** and not a Waveform production defect. Correction (test-only): the snapshot leaves that one key out; every other state key is still compared. 30 of 30 pass on WebKit and Chromium (6 of 15 failed before).
3. **B-C5 hidden-request test** (a test race, corrected in S5c): passed in the current run.

After the corrections the six failures pass on WebKit; the full Table inventory in the three engines is in section 13.

## 9. OP-B1 resource-admission characterisation (S5c-6C)

Characterisation only; the estimates, the admission algorithm, the cache policy and every default are unchanged. Sanitised table: `evidence/table-s5c/s5c6c-opb1-admission.md`.

**The equations** (`backend/app/services/table_sync_service.py`, `table_sync_cache.py`, `config.py`), for N participating native rows over all participants and L the largest participant:

* retained estimate = 8 N + 20 (N − L) + 4,096 bytes (key arrays, plus the coincidence index for the keys shared by two or more recordings; the code constant is 20 bytes per shared key, the configuration docstring says 18);
* working-memory estimate = `build_bytes_per_row` x N = 64 N;
* admission order (`estimate_preparation` and `TableSyncCache.acquire`): (1) retained estimate against the maximum entry (32 MiB); (2) working-memory estimate against the transient budget (128 MiB), also while waiting for the single build slot (10 s queue timeout, then a retry-later answer); at insertion (3) the **actual** index size against the maximum entry, then the workspace quota (32 MiB) and the cache (64 MiB) by LRU eviction. Every refusal is the same `table_sync_resource_limit` code with a message naming the figure.

**F4** (2,518,736 participating native rows): under the defaults it is refused at step (1): "the index would retain about 35 MiB; the largest that can be kept is 32 MiB" (equation 35.43 MiB). With the entry limit alone raised to 64 MiB it is **still refused**, now at step (2): "needs about 153 MiB of working memory; the limit is 128 MiB" (equation 153.73 MiB). With only the working budget raised it is refused at step (1). **Both limits are independent decisive conditions; relaxing either alone does not admit F4.** With both relaxed it is admitted and measured: retained 20.3 MiB, transient peak 40.3 MiB.

| N rows (two non-coincident recordings unless stated) | Equation retained / working MiB | Defaults | Entry limit relaxed only | Measured retained / transient MiB |
|---|---|---|---|---|
| 1.7 M | 29.2 / 103.8 | admitted | | 13.0 / 26.1 |
| 1.9 M | 32.6 / 116.0 | refused (retained) | admitted | 14.5 / 29.1 |
| 2.0 M | 34.3 / 122.1 | refused (retained) | admitted | 15.3 / 32.6 |
| 2.1 M | 36.1 / 128.2 | refused | refused (working) | 16.0 / 32.2 (both relaxed) |
| F4 2.52 M | 35.4 / 153.7 | refused | refused (working) | 20.3 / 40.3 (both relaxed) |
| F5 5.04 M | 70.9 / 307.5 | refused | refused | 40.6 / 83.3 (both relaxed) |

**Estimate against measurement.** The retained estimate is exact for the worst-case timestamp distribution (1.6 M rows, fully coincident: 27.47 MiB estimated, 27.5 MiB measured) and over-estimates every other distribution (partially coincident 19.8, non-coincident and irregular 12.2 MiB: 1.4 and 2.3 times). The working-memory estimate is 64 B/row; the measured transient peak is 16 to 17 B/row for F4, F5 and the non-coincident and irregular groups, 30 B/row for partial overlap and **42 B/row (64.1 MiB for 1.6 M rows) for the fully coincident worst case**, so the estimate has a margin of 1.5 to 4 and is never an under-estimate in any measured distribution. More participants (4 to 64 recordings at 1.6 M rows, partial overlap) raise the retained estimate (35 to 42 MiB, because L shrinks) while the measured retained size grows only from 23.7 to 27.2 MiB; at 4 recordings and above the default refuses a 1.6 M-row group that actually retains 24 to 27 MiB (under the 32 MiB limit), because the estimate cannot know the coincidence before building.

**Is the estimate materially over-conservative?** For non-coincident or sparsely coincident groups, yes (1.4 to 2.3 times retained, 1.5 to 4 times working). For the fully coincident worst case no: it is tight by design, and a pre-build estimate cannot distinguish the two. **Would a tighter retained estimate alone admit F4?** No: the working-memory estimate (153.7 MiB against 128 MiB) refuses it independently, and so does the measured 16 B/row only if the 64 B/row figure is also relaxed. The earlier S5c wording (a tighter retained-size estimate would admit a group "that fits") is therefore **qualified by this finding**: it applies to groups of up to about 2.0 M rows (where only the retained estimate binds), not to F4 and beyond.

**Not assessed here:** multiple active workspaces and cache pressure (S5c-1 measured them under the defaults: peak 59.0 MiB of the 64 MiB cap, LRU evictions, 16 concurrent cold builds without a 503; unchanged), the native recordings' own memory (the index is built from the recordings already loaded; it is not part of the estimates), the build-slot queue (one slot; characterised in S5c-1). **Proposed future correction (not implemented, needs separate approval):** estimate from a cheap pre-pass over the participants' key arrays (a coincidence bound), or measure and learn the bytes-per-row; a safety proof would need the fully coincident case, adversarial distributions, concurrent builds and the regression tests of the S5a-1 cache. Production sizing stays a separate, mandatory step before any PROD release.

## 10. OP-B2 diagnostic timer (S5c-6C)

**Usage audit of `build_ms`.** It is computed in `TableSyncCache.acquire` (the elapsed time of one build), stored in `SyncEntry.build_ms` and the `last_build_ms` counter, and written into the eligibility response's `diagnostics.build_ms` (rounded to 3 decimals). Nothing else reads it: no admission, queue, timeout, revision, cache-policy, engineering or frontend code uses it (the only frontend references are test helpers). **Diagnostic only: confirmed.** The cache's injectable `clock` (`time.monotonic`) also drives the queue deadlines, so it was **not** replaced; a separate `timer` (default `time.perf_counter`) is used for the two build-elapsed lines only.

**Measured resolution on this host:** `time.monotonic` is `GetTickCount64` with steps of 15.0 ms (15.6 ms reported); `time.perf_counter` is `QueryPerformanceCounter` with steps of 0.0003 ms. Before the change a 10 ms build read 0 or 15.6 ms.

**Change** (commit `b71540e`): `backend/app/services/table_sync_cache.py`, 9 lines: the `timer` parameter and its two uses. Field name, unit (milliseconds), meaning, API and cache, queue, admission, timeout and engineering behaviour are unchanged. **Tests** (`test_table_sync_cache.py::TestBuildDiagnosticTimer`, 4 tests): the elapsed value is the timer's difference in milliseconds and never negative; the timer and the clock are independent; a build that "took" five seconds and one that took none produce identical admission, cache state and counters (except `last_build_ms`); the default timer resolves below a millisecond. The 1,045 `test_table_sync_*` tests pass. The backend production diff against `f0a7c99` is this file only; against `041aa83` the same.

## 11. 60-minute mixed-workflow soak (S5c-6D)

Sanitised summary and one-minute probe table: [evidence/table-s5c/s5c6d-soak.md](evidence/table-s5c/s5c6d-soak.md). Final candidate production code (`3bd172e` and `b71540e` onward), headless Chromium, the real local backend, synthetic recordings (three 48-channel recordings of 80,001 / 40,001 / 20,001 rows and one 4-channel recording, one Time Group), seeded and reproducible, on battery power with the host kept awake.

| Item | Result |
|---|---|
| Operations in 60 minutes | **6,110**, one-minute probes 60, wide / narrow phase changes every 6 minutes, workspace resets at minutes 15, 30, 45 |
| Page errors / console errors / backend 5xx | **0 / 0 / 0**; table requests 7,958; union index built 445 times and reused 543 times; largest index 2.14 MiB |
| Final state | every channel hidden, one shown, first five rows equal the generator's own sine: **exact** |
| Failed scripted interactions | **15 of 6,110**, all `wheel`: Playwright's `hover` could not complete its *visible and stable* check on the scroll region within 15 s (15 of 356 wheel operations; 102 of 102 in a wheel-only 3-minute run). No page error accompanied any of them. **Cause not established** (section 14, observation O-1) |
| Heap after forced GC (MiB), blocks 0–14 / 15–29 / 30–44 / 45–60 min | maxima 26.1 / 27.0 / 29.1 / 32.4; lows after each reset 9.4 to 9.8; slope after minute 6: +61 KB per minute; DOM nodes +5 per minute on 6,800 to 9,600 |
| Stores / controllers / retained lineage | at most 5 / 1 / 1 in every block: nothing accumulated |
| Backend memory series | **absent for the final run** (the sampling call timed out under load); the earlier 60-minute run of the same workload (same production code, a faulty `range` operation in the script) measured 596 to 607 MiB private memory throughout |

**Assessment of the slow rise in heap maxima (owner instruction: use the existing evidence and proportionate targeted measurements; the soak is not repeated).** The maxima rose together with the maximum number of cached cells (1.55 M, 1.68 M, 1.70 M, 1.92 M), and the data cache is budgeted (3,000,000 cells). A targeted 12-minute run of the soak specification in its random-jump mode (17,431 operations, 0 errors; [evidence/table-s5c/s5c6f-cache-fill-and-scaled-end.md](evidence/table-s5c/s5c6f-cache-fill-and-scaled-end.md)) drove the cache to its budget: cells reached exactly **3,000,000 in the third minute and stayed there; the heap rose with them to 51.8 MiB and then held at 52.4 to 52.5 MiB** (no growth over the next three minutes at the budget); the narrow phase settled at 13.5 MiB with a constant cell count; stores, controllers, lineage and DOM were flat. About 17 bytes per cached cell (the soak's 32.4 MiB at 1.92 M cells is 17.7 bytes per cell). **The rise is the cache filling towards its budget, and the heap it can occupy is bounded at about 52 MiB for this cell width.** What this does not show, and what stays a watch item for the S5 DEV UAT: a retention growing more slowly than the probe can resolve over many hours, other column counts or cell widths, and the full mixed workload's interactions.

**Frame pacing and heap of Firefox / WebKit.** Not measured: the local environment offers headless engines only (software compositing), and the existing tooling has no heap or long-task facility for Firefox or WebKit. Headed frame pacing on the real display is **deferred to the S5 DEV UAT** with this reason recorded (owner decision D-4); the headless numbers in section 6 are not presented as the headed experience.

## 12. Final native sample: the registered intermittent and the final-row verification

**12.1 The registered `table-s3-data-viewer` intermittent is a test race, not a product defect.** After a scroll, `data-state="ready"` is still true for the previous rows until the next animation frame draws the new ones; the test read the last row in that window. Root cause evidence and the fix (the test waits until the drawn rows reflect the scroll position, `rowsReflectScroll`) are in commit `b7c000a`; before the fix the test failed 11 of 40 and 24 of 40 times on two repeats, after it 0 of 40, in this tree's full run it passed. The 120 ms coalescing and every timeout are unchanged (the fix did not raise a timeout).

**12.2 Final-row and final-column verification** (`table-s5c6-final-row.spec.js`, 5 tests; expectations are the generator's arithmetic, never the frontend's or the backend's output). All pass in Chromium on the final tree (and, in the three-browser inventory run before the test correction, the wide and synchronised tests passed in Chromium, Firefox and WebKit):

* **Exact geometry** (60,001 rows, 5,000 Hz, 12 s): eight end-and-start cycles at 1280 × 900, 1024 × 768 and 1900 × 1000: the final native row (row 60,000) is drawn, nothing follows it, it lies fully inside the scroll box, its channel values equal the generator's, its timestamp is exactly (rows − 1) / rate after the first row's.
* **Wide table** (64 channels): eight cycles of the final row and the final column together (the last header and the last cell right-aligned inside the box; the last cell's value exact). This is OP-F1A's own end-of-range check.
* **Synchronised table**: eight cycles of the final union row (row count, per-source values and blanks equal the arithmetic union).
* **Scaled geometry** (400,001 rows, 80 s at 5,000 Hz): the final native row (row 400,000) is drawn with the right values and timestamp in every cycle at the three viewports — but see 12.3.

Two defects of **the new test itself** were found by its first run and corrected (test-only, commit `576480a`): it addressed the two recordings by sidebar position although the sidebar orders them by station (the expected 60,001 and 400,001 row counts were right; the table shown was the other one), and its 900 × 700 viewport is below the 973 px at which the Table sidebar stops being a column and becomes an off-canvas drawer (by design; the probe shows the identical off-canvas position at `041aa83`), so the viewport was changed to 1024 × 768.

**12.3 Finding F-1 — in the scaled geometry the final native row is not fully visible (pre-existing; owner decision required; not implemented).** *Change-governance report.* **Update (2026-12-11): approved by the owner and corrected as a consistent scroll geometry; see section 18. The proposal below is kept as the record of the first report; the implemented correction differs in detail (a continuous end lift and an exact inverse instead of an end-anchored window).**

1. **Issue.** For a table of more than 363,636 rows (rows × 22 px above the 8,000,000 px scroll cap) the final native row is drawn correctly but only 3 to 17 px of its 22 px lie inside the scroll box, and the end of the scroll range is not stable: every scroll gesture at the end enlarges the scroll height by about 19 px.
2. **Evidence.** [evidence/table-s5c/s5c6f-cache-fill-and-scaled-end.md](evidence/table-s5c/s5c6f-cache-fill-and-scaled-end.md), section 2: three viewports and a six-step scroll series at 1280 × 900. **Identical numbers at `041aa83`** (the unchanged accepted baseline) and at this tree: the behaviour pre-dates S5c-6 and OP-F1A did not change the vertical mapping. The exact geometry is correct.
3. **Proposed solution** (frontend, `table-grid.js` scaled branch only): anchor the last window to the end of the virtual extent (when the top row reaches `rowCount − visibleRows`, place the window so that the final row ends at the extent and never overhangs it), keep the bottom spacer from clamping, and give the scroll-to-row inverse the same end condition; add the strict exact-geometry assertion to the scaled case of the final-row spec.
4. **Benefits.** The final native sample is fully visible and the scroll end is stable for recordings above about 363,000 rows (a 5,000 Hz recording of 73 s or more; a 1,000 Hz recording above 6 minutes); no behaviour change below that.
5. **Risks.** A discontinuity in the linear scroll-to-row map over the last window; interaction with Go to Time and row anchoring (the inverse mapping, `wwTpGridScrollToRow`); thumb-drag feel at the end; it touches the mapping that the accepted S4 / S5 timestamp-stability tests exercise.
6. **Expected impact.** One function pair in one frontend file, scaled tables only; the data requests, API, cache and the exact geometry are untouched. Regression: the Table grid, scale, navigation and timestamp specs plus the new strict final-row assertion (proportionate; no full run).

**Not changed in this slice:** the S5c-6 authorisation covers OP-F1A and narrow, confirmed WebKit compatibility corrections only. Decision requested; until it is given, the S5 DEV UAT must be told that a recording above about 363,000 rows shows its final sample only in part.

## 13. Regression strategy and results

The owner replaced the S5c-6 requirement of repeated comprehensive regression by a **risk-based, proportionate strategy** while the final comprehensive run was in progress (DEC-221 [Amendment 16](DECISIONS.md#amendment-16-2026-12-10-s5c-6--risk-based-proportionate-regression-strategy-adopted-for-the-s5c-closure-owner-approved-governance-decision)). The results are therefore reported in five groups.

### 13.1 Tested production-tree identities

| Identity | Value |
|---|---|
| Tested commit of the comprehensive regression | `1e0e1805` (the closure record up to section 10 on top of `cf6d4b1`) |
| `backend/app` tree | `56a2dda6addf7089c3fb73415a17162577b5eafc` at the tested commit **and at the final tip** (the same object) |
| `frontend/` tree | `edad91b6e5df751e8d8ee6af16b439acbcf00f9d` at the tested commit **and at the final tip** (the same object) |
| Accepted baseline `041aa83` | `backend/app` `93758cb…`, `frontend/` `dce31d3…` |
| Production difference to the baseline | `backend/app/services/table_sync_cache.py` (OP-B2, 9 lines), `frontend/table-grid.js` (123), `frontend/table-workspace.js` (17), `frontend/table-page.css` (3): nothing else |
| Commits after the tested commit | `376eb64` (documentation: Amendment 16, soak summary), `576480a` (test only: the final-row spec), then this record and its evidence (documentation): **no production file changed** |

### 13.2 Results of the original comprehensive regression (tested commit `1e0e1805`, run sequentially, ports verified free before each step)

| Run | Result |
|---|---|
| Full backend (`pytest`, junit) | **19,842 tests: 0 failures, 0 errors, 578 skipped** (19,838 of the S5c run plus the 4 `TestBuildDiagnosticTimer` tests); 50.9 minutes |
| Table inventory, Chromium (all `table-*.spec.js`) | 288 passed, 43 skipped, **3 failed** — the three viewport tests of the new final-row spec (a defect of the test, section 12.2) |
| Table inventory, Firefox | 287 passed, 43 skipped, **4 failed** — the same three, and `table-s5b-performance` seven-recording group (section 14.2) |
| Table inventory, WebKit | 287 passed, 43 skipped, **4 failed** — the same four (3.6 hours: the slowest of the three; cause not investigated) |
| Full browser suite (Chromium; 2,310 tests) | **2,246 passed, 12 failed, 52 skipped**, 1.8 hours |

Per test identity against the full browser runs of the S5b closure (55 failed, 2,187 passed, 37 skipped of 2,279) and of S5c (12 failed, 2,235 passed, 47 skipped of 2,294): **no test disappeared**; 31 and 16 tests were added (the S5c and S5c-6 specs: column-window 9, final-row 5, bench 1, soak 1 and the S5c-1..5 specs). The 12 failures of the final run are:

* **3** — the final-row spec's viewport tests (a test defect, corrected afterwards: 13.3);
* **7** — failures present in the S5b closure run, in the S5c run and now (`data-issues-estimate-fill` ×2, `data-issues-panel` ×2, `data-preparation-sticky-header`, `rms_waveform_toggle` "control: Voltage and Current panes…", `sampling-rate-format` "1/60 Hz"): none touches the Table page; **unchanged**;
* **2** — registered intermittents: `waveform-legend-visibility` "Grouped" (the S5c run failed the "Custom" one instead) and `recording_timestamp_badge_modal` "the badge follows the Start time value" (13.4 and section 14).

Against the S5b closure run: 48 tests that failed there pass now (40 `nf2_recording_details_nominal_frequency`, 6 `rms_waveform_toggle`, `three-phase-power` and `waveform-pane-drawer-clearance`), exactly as in the S5c run; **this is not claimed to be a consequence of any production change** (section 14: the stale-server explanation stays an unconfirmed hypothesis). The three corrected S5c fixture-gated specs **skip** in this ordinary run (`table-s5c-hidden-requests` 1, `table-s5c-lifecycle-session` 2), instead of failing against the wrong backend.

### 13.3 Subsequent test-only corrections

* `table-s5c6-final-row.spec.js` (commit `576480a`): recordings addressed by station; the narrow viewport 900 × 700 replaced by 1024 × 768; the scaled-geometry end documents finding F-1 (it asserts the row is drawn with the right values and timestamp and starts inside the viewport, and records the visible height as an annotation) instead of asserting the full-visibility the product does not yet provide. **No production code and no other test changed.**

### 13.4 Targeted verification after the corrections (no full run repeated)

| Check | Tree | Result |
|---|---|---|
| Final-row spec, Chromium, all 5 tests | final tip (production tree identical to the tested one) | **5 passed** |
| Scaled end at three viewports and the scroll-end series | final tip and `041aa83` | **identical numbers** (F-1 pre-existing) |
| The three S5c fixture-gated specs under their fixture configuration (`playwright.s5c.config.js`, `TABLE_S5C_FIXTURE=F0`, Chromium, bench backend) | final tip | **3 passed**: `table-s5c-hidden-requests` 1, `table-s5c-lifecycle-session` 2 |
| `table-s5b-performance` seven-recording group | `041aa83`, Chromium / Firefox / WebKit | Chromium **passes**; Firefox and WebKit **fail with the same error as the final tree**: `browserContext.newCDPSession: CDP session is only available in Chromium` (section 14.2) |
| `recording_timestamp_badge_modal` "the badge follows the Start time value" | final tip ×5, `041aa83` ×10 | final tip 1 of 5 failed; `041aa83` **1 of 10 failed**: pre-existing intermittent, not Table code (section 14) |
| `waveform-legend-visibility` ×8 per test | final tip, `041aa83` | final tip 4 of 16 failed (both tests), `041aa83` 3 of 16: registered intermittent, same rate |
| Static guards and Table backend tests (`test_frontend_table*`, `test_table_*`, `test_user_facing_copy`, `test_nf3b_frequency_call_path_guard`; 36 files) | final tip | **2,105 tests: 0 failures, 0 errors, 96 skipped** |
| Heap plateau at the cache budget (section 11) | `576480a3` | 12 minutes, 17,431 operations, 0 errors; heap plateaus at 52.5 MiB at the 3,000,000-cell budget |

### 13.5 Remaining unverified conditions

* The three-browser Table inventory and the full browser suite were **not repeated** after the test-only correction (owner decision): the five final-row tests were run in Chromium only on the final tip; in Firefox and WebKit the wide and synchronised tests passed in the inventory run and the independent tests were not rerun after the correction.
* Firefox / WebKit frame pacing, heap and long tasks; headed frame pacing on the real display.
* A backend memory series for the final soak; a soak longer than 60 minutes; behaviour at other column counts and cell widths.
* The WebKit inventory's 3.6-hour duration (about five times Chromium's) was not investigated.
* The finding F-1 correction (section 12.3) is a proposal, not an implemented or verified change.
* Any hosted or production environment: every measurement is local and synthetic.

## 14. Historical failures, intermittents and observations

**14.1 Classification kept accurate.** The 53 browser failures registered at the S5b closure remain **historical**. 46 of them passed in the S5c run and in a control run on `453d380`, and 48 of the S5b closure run's 55 failures pass in this run; the explanation that a stale server or port reuse caused them is an **unconfirmed hypothesis**, and **no S5c or S5c-6 production change is claimed to have fixed them.** Seven failures persist unchanged (section 13.2).

**14.2 The seven-recording group in Firefox and WebKit** (`table-s5b-performance`, "seven-recording group: selection feedback, Synchronise to first usable table…"): the test calls `browserContext.newCDPSession` (line 101), which exists only in Chromium; in Firefox and WebKit it throws `CDP session is only available in Chromium` before any Table behaviour is exercised. The spec is **byte-identical to `041aa83`** (empty diff), it passes in Chromium on `041aa83`, and Firefox and WebKit fail on `041aa83` with the same error. **A test limitation of the accepted baseline, not a regression and not a product defect**; the S5b closure and S5c ran Chromium only, so it never surfaced. Not changed (a browser-specific CDP substitute would be a new test design); registered as technical debt TD-1 (**closed in section 18.6**: the heap measurement is now gated to Chromium and the functional scenario runs in all three engines).

**14.3 Registered intermittents** (all four retained; each reproduced on an unchanged baseline): `three-phase-power` and `waveform-pane-drawer-clearance` (passed in this run), `waveform-legend-visibility` (both variants fail 3 to 4 times in 16 repeats on `041aa83` and on the final tree alike), and `table-s3-data-viewer` final native sample (**root-caused as a test race and corrected**, 12.1). Newly observed and **added to the register** with its baseline evidence: `recording_timestamp_badge_modal` "the badge follows the Start time value, is a labelled keyboard-reachable button…" (assertion `expect(received).not.toBe("rgba(0, 0, 0, 0)")`: a computed colour read before the style resolves; 1 of 5 on the final tip, 1 of 10 on `041aa83`; Recording Details, not Table).

**14.4 Observations without an established cause** (honest limits):

* **O-1** — 15 of 356 soak `wheel` operations timed out in Playwright's `hover` *visible and stable* check on the scroll region; no page error, console error or data difference accompanied them; not reproduced in a 3-minute wheel-only run (102 of 102). To be watched in the S5 DEV UAT with a real wheel.
* **O-2** — the heap maxima's slow rise in the soak: explained as the cache filling to its budget (section 11); retained as a watch item.
* **O-3** — the WebKit inventory's duration (3.6 h against 35 to 39 minutes).

**14.5 Technical-debt register (S5c closure).**

| ID | Item | Status |
|---|---|---|
| TD-1 | Table specs that use Chromium-only CDP (`table-s5b-performance` seven-recording group) fail in Firefox and WebKit; gate them to Chromium or provide a portable measurement | **closed (section 18.6)**: the heap measurement is gated on the engine, the functional scenario runs in all three; other perf specs that use CDP are fixture-gated and skip |
| TD-2 | F-1 — the final native row is only partly visible in the scaled geometry | **closed (section 18.2)**: corrected and verified in three engines |
| TD-3 | The estimate in `TableSyncLimits` over-reserves for non-coincident groups (OP-B1, section 9) | open; deferred; separate approval |
| TD-4 | OP-F1B (viewport-aware data retrieval) not needed on the evidence of section 7; reassess after the S5 DEV UAT | deferred |
| TD-5 | Horizontal stress scrolling of very wide tables costs more than before OP-F1A (p95 33 to 50 ms); notch scrolling is fine | accepted; watch in UAT |
| TD-6 | No backend memory series for the final soak (the sampler timed out under load) | covered by the earlier run; repeat only if the owner wants it |
| TD-7 | The WebKit inventory's duration | open, unexplained |
| TD-8 | Registered intermittents (legend visibility, badge modal, three-phase power, pane drawer clearance) | open; none is Table code |

## 15. DEC-222 confidentiality scan

`scripts/publication_confidentiality_scan.py --range 4db7cd9..HEAD --baseline 4db7cd9` with the private deny-list (not reproduced here, and kept outside the repository): **62 commits scanned, 922 private deny-list terms, 10 generic rules, binary files added or modified: 0, result: no findings (0).** The scan covers every introduced or modified file version, the commit messages and the objects a push would send, at the commit that carried the section 11 to 17 documentation (`cdb7a9e`); it was run again at the final tip, whose only addition is this paragraph (result: 0 findings). The scanner also reports, separately and as *not findings*, deny-list terms that are already public in the DEV baseline `4db7cd9` (a count only; they belong to the separate confidentiality review item of DEC-222 for older published evidence). All data of this slice is synthetic (generated fixtures; the soak, bench and final-row recordings are produced by the specifications themselves); no private recording, identifier, screenshot or trace is in the repository, and the evidence files cite only sanitised aggregates. **A clean scan does not authorise publication**: publication, push, merge and deployment remain unauthorised.

## 16. Files, commits and candidate identity

Branch `feature/table-s5c-closure-20261210` from `041aa83`; nothing pushed, merged or deployed; the contaminated S5b lineage (`5886b15`, `5151a2b`, `1b619fc`, `aec8af8`) is **not an ancestor** (verified with `git merge-base --is-ancestor`); no history rewrite.

| Commit | Content |
|---|---|
| `56c0c60` | DEC-221 Amendment 15; closure record opened |
| `b7c000a` | OP-F1A (`table-grid.js`, `table-workspace.js`, `table-page.css`); the final-native-sample test-race fix; static guard updated |
| `3bd172e` | column run placed from the last measured viewport (no forced layout in the click path); capture specs |
| `cadc1c1` | WebKit compatibility corrections (test assumptions; no production change) |
| `b71540e` | OP-B2 diagnostic `build_ms` timer (`table_sync_cache.py`) and its 4 tests |
| `ed14f49`, `cf6d4b1` | soak specification debugged by trial runs |
| `1e0e180` | closure record sections 1 to 10, sanitised before/after, overscan, network and OP-B1 evidence |
| `376eb64` | DEC-221 Amendment 16; sanitised soak summary |
| `576480a` | test only: final-row spec corrected; F-1 documented |
| tip | this record, the evidence of section 11 / 12.3, the design specification, S5 plan, CURRENT_STATE and HANDOFF updates (documentation only) |

**Production code that differs from `041aa83`:** four files (section 13.1). **Sanitised evidence added:** `evidence/table-s5c/s5c6a-opf1a-before-after.md`, `s5c6a-overscan-tradeoff.md`, `s5c6a-network-opf1b-assessment.md`, `s5c6c-opb1-admission.md`, `s5c6d-soak.md`, `s5c6f-cache-fill-and-scaled-end.md`. **Kept outside the repository:** every raw benchmark, trace, screenshot, memory series, regression log and JSON, and the private deny-list.

## 17. S5 UAT handoff and verdict

**For the S5 DEV UAT** (after owner acceptance and a separate DEV publication authorisation): (a) wide-table scrolling by hand on the real display, including horizontal scrolling with the wheel (TD-5, O-1); (b) a recording above about 363,000 rows: the final row is only partly visible until F-1 is decided (TD-2); (c) a long session with the Table state hooks watched for the data cache's cells and heap (O-2); (d) headed frame pacing, and Firefox and WebKit by hand (13.5); (e) the owner's recordings only through the private configuration (DEC-222).

**Verdict of the first closure report at `01a32b7`: COMPLETE WITH CONDITIONS (superseded by section 18: COMPLETE).** All authorised work is implemented and verified to the extent of section 13: OP-F1A (correct, bounded DOM, no extra requests, 2 to 6 times faster on wide tables, no cost on narrow ones), the WebKit root causes, the OP-B1 characterisation, OP-B2, the 60-minute soak, the final-native-sample test race, and a comprehensive regression whose only failures are the corrected final-row spec, seven historical failures and two registered intermittents. **It is not COMPLETE because mandatory items remain open:** finding F-1 (a pre-existing product defect in the scaled geometry that needs an owner decision), the unverified conditions of 13.5 and the open observations of 14.4. **Awaiting owner acceptance and a separate DEV publication authorisation. Nothing is pushed, merged or deployed; S6 is not started; no further performance optimisation is authorised.**

## 18. Final targeted closure addendum (F-1 corrected; 2026-12-11)

Governing decisions: [DEC-221 Amendment 17](DECISIONS.md#amendment-17-2026-12-11-s5c-6--s5c-6-report-accepted-subject-to-f-1-remaining-performance-observations-dispositioned-f-1-correction-authorised-as-a-consistent-scroll-geometry-seven-recording-instrumentation-separated) (the owner's dispositions and the F-1 authorisation) and [Amendment 16](DECISIONS.md#amendment-16-2026-12-10-s5c-6--risk-based-proportionate-regression-strategy-adopted-for-the-s5c-closure-owner-approved-governance-decision) (proportionate regression: no full backend, full browser, complete three-browser inventory, benchmark series or soak was repeated). This section supersedes the verdict of section 17 and the "open" statements of sections 12.3, 13.3, 13.5 and 14.2; those sections are kept as the record of the first closure report.

### 18.1 Owner dispositions recorded

Accepted: OP-F1A performance, cell equivalence, the WebKit test-assumption corrections, the OP-B1 characterisation, OP-B2 and the existing comprehensive regression. Stress horizontal-scrolling degradation: accepted subject to the DEV UAT. OP-F1B, OP-B1 estimate changes: deferred. Backend resource defaults and the 120 ms coalescing: preserved. The 60-minute soak: accepted with its observations; heap drift: a UAT watch item supported by the cache-fill plateau; the fifteen wheel-hover timeouts: unresolved observations (O-1); the missing backend memory series: an evidence limitation; headed frame pacing: DEV UAT; Firefox / WebKit heap instrumentation: a documented limitation; the WebKit duration: not investigated further. No further optimisation cycle; the soak is not repeated.

### 18.2 F-1: root cause and the exact correction

**Root cause (arithmetic, confirmed by measurement).** In the scaled geometry the grid maps the scroll position linearly onto the row range and draws a window of rows whose first row sits at the top edge of the viewport. The window that ends at the final row has `ceil(viewport / 22)` rows, so it is taller than the viewport by **overshoot = ceil(viewport / 22) × 22 − viewport** (0 to 21 px; 19, 5 and 7 px in the three measured viewports). With the first row at the top edge the final row therefore ended **overshoot px below the extent**: only 22 − overshoot px of it were visible (3, 17 and 15 px). The bottom spacer clamps at 0 and the scroll position clamps at the end of the *mapped* range, so the surplus lengthened the scroll height by the overshoot, the position could move on, the window moved with it, and the extent grew again: **+19 px per gesture** at 1280 × 900. The overscan rows below the viewport made the overhang larger still (about 37 px) over the last 180 px of travel. Identical at `041aa83`.

**Correction** (`frontend/table-grid.js`, scaled branch only; the exact geometry is byte-for-byte the same computation; row height 22 px and the 8,000,000 px limit unchanged):

1. **One pure forward map** `wwTpGridMappedRow(m, scrollTop)` (the existing formula, extracted). The render, the timestamp anchor and Go to Time all read it, so the forward map and its inverse cannot disagree.
2. **End lift** `wwTpGridEndLift`: over the last `WW_TP_GRID_END_RAMP_PX` = 176 px (8 rows) of the scroll range the window is lifted continuously by up to the overshoot (`lift = overshoot × clamp(1 − distance-to-end / 176, 0, 1)`), so at the end of the range the final row ends **exactly** at the end of the extent. Elsewhere the first row stays aligned to the top edge as before. The lift never exceeds 21 px, so the row at the top of the map is always the row that contains the top edge.
3. **The extent is exact:** the window's offset is rounded to whole pixels first, the bottom spacer is `extent − offset − rows × 22`, and **no row that would end beyond the extent is drawn** (an overscan row below the last visible one has no room at the end). Rows and spacers sum to 8,000,000 px at every position.
4. **The inverse** (`wwTpGridScrollToRow`, scaled branch) is the exact inverse of the forward map: the smallest whole scroll position whose first row is the target, found by binary search over a monotonic function (or the end of the range when no position reaches it, because the last rows share the final window). Over the lift, a row at the top edge would be partly under the header, so **Go to Time** (which highlights its target) places the target as the **second** row, completely visible; a **restored anchor** (no highlight) keeps its row at the top, so restoring it again is a fixed point. The old 8-attempt ±1 px correction loop (which could not absorb a few rows of error) is gone from the scaled branch; the exact branch is unchanged.

### 18.3 Before and after (Chromium, a 400,001-row synthetic table; the same gesture series)

| Viewport (scroll box height) | Overshoot | Visible part of the final row, before → after | Scroll height after the first scroll to the end, before → after |
|---|---|---|---|
| 1280 × 900 (695 px) | 19 px | 3.0 px → **22.0 px (of 22)** | 8,000,073 → **8,000,054** |
| 1024 × 768 (533 px) | 5 px | 17.0 px → **22.0 px** | 8,000,059 → **8,000,054** |
| 1900 × 1000 (795 px) | 7 px | 15.0 px → **22.0 px** | 8,000,061 → **8,000,054** |

Further gestures at the end (assigning the end position, two more times; three wheel bursts of 3,000 px): before, 1280 × 900: 8,000,073 → 8,000,092 → 8,000,111 → 8,000,130 → 8,000,149 (+19 each); after, all three viewports: **8,000,054 on every gesture**, the final row 22.0 of 22 px visible, the final row's bottom edge 0.1 px **inside** the box, the hit test at both edges of the row lands on it.

### 18.4 What the acceptance specification verifies

`table-s5c6-scroll-geometry.spec.js` (new; 13 tests per engine; measures real row rectangles, the visible region being the box's client area below the sticky header, and a hit test at both row edges; the row's text is never taken as evidence). **Red before green:** on the unchanged `041aa83` the exact cases (60,001 and 363,636 rows) pass and **every scaled case fails** (12 failures of 17 tests together with the final-row spec); on the corrected tree all pass.

| Required outcome | Verified by |
|---|---|
| The complete final native row is visible; timestamp, values and column correspondence correct | 60,001, 363,636 (the largest exact table, 7,999,992 px), 363,637 (the smallest scaled one, 8,000,014 px) and 400,001 rows; three viewport heights chosen for an overshoot of about 0, 11 and 21 px; the final row's rectangle inside the visible region (1 px tolerance), the hit test, `(rows − 1)/rate` after the start, the generator's own values |
| Stable physical extent, correctly clamped, no cumulative growth or oscillation | assigning the end position ×3, wheel bursts ×3, the End key, Page Down ×2: the scroll height unchanged, the position within 1 px of `scrollHeight − clientHeight`, unchanged after 30 further animation frames; top → end → top → end |
| Monotonic forward map; no inaccessible row near the endpoint | 61 positions over the range and every 3 px over the last 700 px: the first visible row never decreases, no gap (every row from the first one seen to the final one is visible at some position), the largest change of the first row between neighbouring 3 px steps ≤ 3 rows, the last row at the end is the final native row |
| Forward / inverse consistency; Go to Time; timestamp-anchor restoration | 19 targets from row 0 to the final row (including rows − 30 … rows − 1): the target completely visible, at the top (away from the end) or second / among the last rows; a later target never has an earlier scroll position; the anchor is the first visible row; restoring the anchor lands on it (a fixed point) |
| Exact ↔ scaled transition | a range through `wwTpGridSetRange` across 100,000 / 363,636 / 363,637 / 400,001 rows and a range that starts at row 40,000; **and through the toolbar**: Apply / Reset to 100,001, 370,001 (a range that starts at row 30,000, scaled) and 270,001 rows — the end correct on both sides |
| Combined vertical and horizontal scrolling | a 14-channel table at 363,637 rows: the final row stays completely visible at 21 horizontal positions at the bottom, the final column reaches the box, the last cell is the generator's value; the S5c bench fixtures below |
| Leaving the page, resizing | Table → Waveform → Table at the end; viewport heights 760 / 905 / 1013 and 1024 × 700 and 1900 × 1000 while at the end |
| Larger admitted timelines, a synchronised table | bench fixture F2 (48 channels, a wide synchronised table of about 0.46 million union rows) and F3 (0.92 million union rows): the final union row completely visible after assignment, wheel, End and Page Down, the extent unchanged, 17 horizontal positions at the bottom, the final column, a 700 px tail sweep without a gap. The existing mocked 5,000,000-row scale test (`table-s3-lifecycle`) now requires the final row completely on screen (it used to allow one row of overhang). F4 and above are refused by the S5a-1 admission limits, so no synchronised table exists there |

### 18.5 Targeted three-browser verification (tested production trees: `backend/app` `56a2dda`, `frontend` `9ca2481`)

| Run | Chromium | Firefox | WebKit |
|---|---|---|---|
| F-1 matrix (13 tests) + final-row spec (5 tests) | **18 / 18** | **18 / 18** (after the engine tolerance below) | **18 / 18** (two upload stalls on the first run, passing on rerun, see below) |
| Related Table specifications (`table-s3-lifecycle`, `table-s3-data-viewer`, `table-s4-time-controls`, `table-s4-lifecycle`, OP-F1A `table-s5c6-column-window`, `table-s5b-closure-lineage`, `table-s5c-lifecycle`) | **111 passed**, 2 skipped (fixture-gated) | — | — |
| Seven-recording scenario (functional) | **passed** | **passed** (was failing) | **passed** (was failing) |
| Bench fixtures F2 / F3 (`table-s5c6-scroll-end-bench`) | **passed / passed** | — | — |

Observations from these runs, recorded without claiming a root cause:

* **Firefox lays out a table cell as tall as the 8,000,000 px spacer with a granularity of a few pixels**: the physical scroll height varies by up to 4 px with the position in the tail (8,000,051 to 8,000,058 against 8,000,054; measured with the spacer heights, the table height and the row sum), at the end-of-range positions it is exact. This is engine rounding, not growth; the end-of-range tests compare the extent exactly in every engine, and the tail sweep allows 4 px (and a one-row flip of which row counts as visible when only a sliver of it shows) **in Firefox only**. It is an engine property of very tall table cells, and was not introduced here.
* **WebKit upload stalls (O-4):** on the first run two tests (400,001 rows) timed out for 15 minutes with the upload dialog still open; both passed within 32 s and 43 s on an immediate rerun. Cause not established (a harness or WebKit-upload stall; no Table code is involved at that point). A successful rerun does not establish a root cause; registered as an unresolved observation.
* The Chromium run of the F-1 matrix was made before the Firefox-only tolerances and the toolbar Apply / Reset test were added to the specification; those edits cannot change Chromium behaviour (tolerance 0) and the toolbar test was run separately in all three engines (and fails on `041aa83`).

### 18.6 Seven-recording scenario: functional assertions and instrumentation separated

The failure in Firefox and WebKit was a **test-instrumentation incompatibility**: `browserContext.newCDPSession` exists only in Chromium and stopped the whole scenario at the heap measurement of the Synchronise / Unsynchronise cycles. The heap measurement and its 80 MiB bound are now gated explicitly on `browserName === "chromium"` (with the reason in a comment); the scenario itself — selection feedback, Synchronise to first usable table, request counts, the participant-change and Show-all transactions, six Synchronise / Unsynchronise cycles with their retained-store, controller and lineage assertions, scrolling, obsolete-work counts and cleanup — runs and is asserted in all three engines, and the heap figure is recorded as `null` where it was not measured. No new dependency or instrumentation.

### 18.7 Backend skip inventory: 507 → 578 reconciled

Detail in [evidence/table-s5c/s5c6g-backend-skip-reconciliation.md](evidence/table-s5c/s5c6g-backend-skip-reconciliation.md). **71 previously passing tests became skipped, all in `tests/test_frontend_entrypoint.py`, all for the same reason: "requires a POSIX sh".** The S5c run was started from a Git Bash session (`sh` on `PATH`); the S5c-6 regression driver started `pytest` from PowerShell (`sh` not on `PATH`, although Git for Windows provides it). Neither the test nor `frontend/docker-entrypoint.d/10-powerwave-config.sh` differs from `041aa83`. Run with Git's `sh` on `PATH`, the file gives **71 passed, 0 skipped**; the S5c-6 inventory is then the S5c one plus the four new `TestBuildDiagnosticTimer` tests (19,842 tests, 507 skipped). No test went from skipped to passed, none was removed, none failed. The full backend suite was not rerun for this.

### 18.8 Applicable regression and static guards

* **Backend:** unchanged `backend/app` tree (`56a2dda`); the comprehensive run of section 13.2 (19,842 tests, 0 failures) stands. The Table backend tests and the static guards (36 files: `test_frontend_table*`, `test_table_*`, `test_user_facing_copy`, `test_nf3b_frequency_call_path_guard`) were run on the corrected tree: **2,105 tests, 0 failures, 0 errors, 96 skipped** (identical counts to the run on the first closure tip; the guard that pins `WW_TP_GRID_MAX_SCROLL_PX` and the signature guard pass).
* **Browser:** the targeted runs of 18.5. The comprehensive Chromium run (2,310 tests) and the three-browser Table inventory of section 13.2 were made on the tree before this correction; they remain accepted baseline evidence (owner decision) and were not repeated.
* **Not repeated, by decision:** the full backend regression, the full browser regression, the complete Table inventory in three browsers, the complete S5c benchmark matrix, the 60-minute soak.

### 18.9 Exact production-code differences

Against the first closure tip `01a32b7` (and so against the comprehensive regression's tested tree for everything but F-1): **`frontend/table-grid.js` only** (+55 / −19 lines: `wwTpGridMappedRow`, `wwTpGridEndLift`, the end-ramp constant, the render's offset, rounding and clip, and the scaled inverse in `wwTpGridScrollToRow`). Against the accepted baseline `041aa83`: `backend/app/services/table_sync_cache.py` (OP-B2, 9 lines), `frontend/table-grid.js` (OP-F1A and F-1), `frontend/table-workspace.js` (17), `frontend/table-page.css` (3). Tree identities: `backend/app` `56a2dda6addf7089c3fb73415a17162577b5eafc` (unchanged since the comprehensive run), `frontend/` `9ca24813be48f029354f865ad70692ef3739af1c` (was `edad91b…` at the comprehensive run). Test-only changes since the first closure tip: the F-1 acceptance specification and its helper, the bench spec, the strict final-row and scale assertions, the seven-recording gating.

### 18.10 DEC-222

`scripts/publication_confidentiality_scan.py --range 4db7cd9..HEAD --baseline 4db7cd9` over the **entire unpublished candidate lineage** with the private deny-list (not reproduced here, kept outside the repository): **67 commits scanned, 922 private deny-list terms, 10 generic rules, binary files added or modified: 0, result: no findings (0)**, at the commit that carried this addendum (`3b3ba56`) and again at the final tip, whose only addition is this paragraph (0 findings). As in section 15, the scanner reports separately, as *not findings*, the count of deny-list terms that are already public in the DEV baseline `4db7cd9`. The data of every specification, probe and fixture added here is synthetic and generated by the specification itself; no private path, actual disturbance recording, raw trace, screenshot or binary evidence is committed (the browser runs that rewrite tracked evidence screenshots were restored before every commit). **A clean scan does not authorise publication.**

### 18.11 Remaining accepted UAT watch items and unresolved observations

* DEV UAT: horizontal stress scrolling of very wide tables (TD-5, accepted); headed frame pacing on the real display; a long session watching the data cache's cells and heap (O-2, bounded by the 3,000,000-cell budget in the cache-fill measurement); Firefox and WebKit by hand.
* Unresolved observations: O-1 (fifteen soak wheel-hover timeouts), O-3 (the WebKit inventory duration, not investigated further by decision), O-4 (two WebKit upload stalls, passing on rerun), the Firefox table-cell granularity (a few pixels, engine behaviour), the registered intermittents `recording_timestamp_badge_modal`, `waveform-legend-visibility`, `three-phase-power`, `waveform-pane-drawer-clearance` (successful reruns do not establish root cause).
* Evidence limitations: no backend memory time series for the final soak; no Firefox / WebKit heap or long-task data.

### 18.12 Classifications preserved

The seven-recording Firefox / WebKit failures were caused by test instrumentation incompatibility (not a product defect). F-1 was a **pre-existing product defect** (reproduced on `041aa83`), now corrected. The earlier fixture-addressing defect and the final-row test defects were test-harness issues. The 53 registered browser failures remain historical and no S5c / S5c-6 change is claimed to have fixed them. The registered badge and legend intermittents remain unresolved.

### 18.13 Recommended DEV candidate and verdict

**Recommended DEV candidate:** the tip of `feature/table-s5c-closure-20261210` at hand-over (production trees `backend/app` `56a2dda`, `frontend` `9ca2481`), published to DEV only after the owner's separate authorisation, from a sanitised branch if the owner requires one (the contaminated S5b lineage is not an ancestor). Rollback: dispatch the DEV deployment on `main` (DEV is on `4db7cd9`).

**Verdict: COMPLETE.** F-1 and the required targeted validation are closed: the final native row is completely visible and the scroll extent is exact and stable in the exact and the scaled geometry in Chromium, Firefox and WebKit; the forward map and its inverse are one consistent, monotonic geometry; the seven-recording scenario runs in all three engines; the skip inventory is reconciled; the static guards pass; the DEC-222 scan is clean. What stays open is only what the owner dispositioned (section 18.11). Nothing is pushed, merged or deployed; S6 is not started; no further optimisation is authorised. **Awaiting the owner's acceptance and a separate DEV publication authorisation.**

## 19. Final owner acceptance and DEV publication authorisation (2026-12-11)

**Accepted.** The owner accepted S5c as **COMPLETE at `a60a48b`** (DEC-221 Amendment 18): OP-F1A; the OP-B1 characterisation without production admission changes; the OP-B2 diagnostic timer correction; the WebKit test-assumption corrections; the existing comprehensive regression evidence; the F-1 scaled-scroll geometry correction; the forward and inverse mapping verification; the targeted three-browser verification; the seven-recording instrumentation separation; the backend skip-inventory reconciliation; the DEC-222 clearance. The reference `a60a48b` is preserved; this section is the only addition of the acceptance-documentation commit (together with the DEC-221 Amendment 18, CURRENT_STATE and HANDOFF entries).

**Accepted limitations and UAT watch items (not root-caused, not corrected):** horizontal stress-scrolling degradation; headed frame pacing; long-session heap monitoring; Firefox spacer geometry rounding; the fifteen wheel-hover timeouts (O-1); the two WebKit upload stalls (O-4); the WebKit inventory duration (O-3); the existing historical failures and registered intermittents; the missing backend memory series for the final soak. **Deferred:** OP-F1B and OP-B1 production optimisation. No further optimisation is initiated.

**Verified before publication (read-only).**

* Production trees of `a60a48b`: `backend/app` `56a2dda6addf7089c3fb73415a17162577b5eafc`, `frontend/` `9ca24813be48f029354f865ad70692ef3739af1c` (the acceptance-documentation commit changes neither tree).
* Lineage: `origin/main` is an ancestor; `4db7cd9` (the DEV baseline, `uat/dev-table-s4-20261206`) is an ancestor; **no commit of the original private S5b lineage is reachable** (every commit of `f0a7c99..feature/table-s5b-frontend-20261207` was tested); the push set (`a60a48b --not --remotes=origin`) equals the scan range `4db7cd9..HEAD` (68 commits before this commit).
* Deployment infrastructure over `4db7cd9..a60a48b`: no change under `.github/`, `scripts/deploy.sh`, `compose*.yaml` or `frontend/docker-entrypoint.d`; the only deployment-adjacent change is `frontend/Dockerfile` (+2 lines, a `COPY` of the S5b `table-sync.js`, already part of the accepted `frontend/` tree). `deploy-dev.yml` fires only for CI on `main`; `ci.yml` runs on every pushed branch; `deploy.yml` is manual (`target` dev | prod).
* DEV baseline: `GET /health` reported `git_sha` `4db7cd911ac757580328986a7340e6c520cc1835` before publication; PROD `/health` reported only `status` and `environment`.

**Rollback (corrected).** The closure record's section 18.13 said "dispatch the DEV deployment on `main`". `main` is `930c782` (before Table S3), so that would roll DEV back past S3 and S4. The correct rollback is **Deploy Powerwave dispatched on `uat/dev-table-s4-20261206` (`4db7cd9`) with `target=dev`**; that branch stays on the remote. Any merge to `main` auto-deploys DEV (`deploy-dev.yml`) and would overwrite a UAT build; none is authorised.

**DEC-222 and CI / deployment results** are recorded in the post-deployment record after the run (they are properties of the published SHA and cannot be written into the commit they describe). **Not started:** S6, S7, S8, S9, retirement of the legacy Table. **Owner UAT of the S5 DEV build is pending.**

## 20. DEV deployment record (2026-12-11)

The owner accepted the deployment report. This section records the results. It is a local documentation-only commit: it is **not pushed**, so the published UAT branch `uat/dev-table-s5-20261211` stays at `f91e898` and remains identical to the deployed candidate.

| Item | Result |
|---|---|
| Accepted source | `a60a48b` on `feature/table-s5c-closure-20261210` |
| Published branch / commit | `uat/dev-table-s5-20261211` @ `f91e898281047d1c7097f891ec3d67fd3f89a226` (= `a60a48b` + the acceptance-documentation commit) |
| Production trees | `backend/app` `56a2dda6addf7089c3fb73415a17162577b5eafc`; `frontend/` `9ca24813be48f029354f865ad70692ef3739af1c` (both as accepted) |
| DEC-222 scan | `4db7cd9..HEAD`, 69 commits, 922 private deny-list terms, 10 generic rules, 0 binary files, **0 findings**; no S5b-lineage commit reachable; push set equal to the scan range |
| CI | run `48682268774` on `f91e898`: Backend tests and Compose overlays **success** |
| DEV deployment | Deploy Powerwave, `workflow_dispatch`, `target=dev`, environment `dev`, run `48684665876` on `f91e898`: Backend tests and Deploy to dev **success** |
| DEV URLs | application `https://dev.powerwave.oruxa.uk` (Table page `?tablePage=1`); API `https://api.dev.powerwave.oruxa.uk` |
| CI / workflow / infrastructure | not modified; the only deployment-adjacent change in the lineage is the `COPY table-sync.js` line of `frontend/Dockerfile` (part of the accepted frontend tree) |
| `main` / PROD | `main` unchanged (`930c782`); PROD page, OpenAPI and `/health` identical to the pre-deployment snapshot |

### 20.1 Verified: API, asset and deployment checks (22 of 22 passed)

Synthetic, publication-safe recordings in a disposable workspace (deleted afterwards); `curl` against DEV.

* **Identity:** `/health` `git_sha` and the frontend `config.js` build version both equal `f91e898`; environment `development`.
* **Assets:** all 14 deployed frontend assets (including `table-sync.js`, `table-grid.js`, `table-workspace.js`, `table-page.css`) match the candidate's git blobs.
* **Routes:** OpenAPI exposes the independent (`table-window`, `table-range`, `table-nearest`) and the synchronised (`table-groups/.../eligibility`, `window`, `range`, `nearest`) Table routes.
* **Independent retrieval:** 200 rows, exact integer timestamps, values equal the generator; Apply (range) selects rows 20 to 40 inclusive; Go to Time (nearest) resolves 77.7 ms to row 78.
* **Synchronised retrieval:** one authoritative Time Group; eligibility `eligible` with a 400-row union; the window is 400 ordered unique rows, every cell equals the generator and the other recording's cell is blank; native indices are correct; Apply selects union rows 100 to 200 inclusive; Go to Time resolves the nearest row and reports `outside_range` outside the table's rows; a stale revision returns 409 `table_group_revision_changed`; a single participant is reported `single_participant`.
* **Unsynchronise at the API level:** independent retrieval after the synchronised calls is identical.
* **Scaled fixture:** a 400,001-row synthetic recording uploads and its final rows are retrievable (the rows x 22 px product exceeds the 8,000,000 px limit, so the scaled geometry applies in the browser).

The smoke script was first validated against a local backend of the same candidate.

### 20.2 Not verified: browser interaction checks (pending the owner's hands-on UAT)

Headless browser access to DEV from the verification machine is blocked: the request is redirected to a corporate sign-in page and the page crashes (an environment limitation, not a product result). It was not retried and no browser result is claimed. **Not browser-verified:** Apply, Reset and Go to Time in the UI; horizontal column virtualisation; final-row visibility on the scaled table; Synchronise and Unsynchronise in the UI; Table / Waveform navigation; workspace reset. **Hands-on UAT has not passed.**

### 20.3 Rollback reference (verified)

DEV was on `4db7cd9` before this deployment. **Rollback = Deploy Powerwave dispatched on `uat/dev-table-s4-20261206` (`4db7cd9`) with `target=dev`.** The same dispatch deployed that ref successfully before (run `47607170680`); the branch is present on the remote and must not be deleted. `main` is **not** a rollback target (`930c782` predates Table S3), and any merge to `main` auto-deploys DEV and would overwrite the UAT build.

### 20.4 Status

The project is at **S5 owner hands-on UAT**. Watch items are those of section 19 and the owner UAT checklist of the deployment report: final-row visibility on a table above about 363,000 rows; Apply, Reset and Go to Time (independent and synchronised); Synchronise / Unsynchronise; wide-table horizontal scrolling on a real display; Table / Waveform navigation and workspace reset; Firefox and WebKit by hand; a long-session heap watch. Not started and not authorised: S6 to S9, retirement of the legacy Table, further optimisation, merge to `main`, PROD, further pushes. Awaiting the owner's UAT findings.

## 21. Owner hands-on UAT acceptance (2026-12-11)

The owner completed hands-on UAT of the S5 build on DEV and **confirmed that UAT passes**; S5 is recorded as **COMPLETE and OWNER UAT ACCEPTED** (DEC-221 Amendment 19). Accepted deployed candidate: branch `uat/dev-table-s5-20261211` at `f91e898`; accepted S5c source `a60a48b`; `backend/app` `56a2dda6addf7089c3fb73415a17162577b5eafc`; `frontend/` `9ca24813be48f029354f865ad70692ef3739af1c`.

* **What is and is not recorded.** This section records the owner's overall confirmation. The owner supplied no individual UAT measurements or per-item results, so none is recorded or inferred. Section 20.2 stays as the history of the deployment-time verification: it lists the browser interaction checks that the verification machine could not perform; the owner's hands-on UAT is the verification of that kind. No item of the section 20.2 list is marked individually as passed here.
* **Preserved watch items and accepted technical debt** are those of sections 18.11 and 19, unchanged. No further S5 optimisation or regression is required.
* **Preserved references.** The published UAT branch stays at `f91e898`; the S4 rollback branch `uat/dev-table-s4-20261206` stays at `4db7cd9` (rollback is Deploy Powerwave on that ref, `target=dev`, not `main`); `main`, PROD, IC01, IC03 and Timestamp Display Standardisation are untouched.
* **Integration is a separate, gated step (`[OPEN]`, not performed).** `main` is `930c782` and contains none of S3 to S5. A merge to `main` auto-deploys DEV and would overwrite the accepted UAT build; PROD requires production sizing first; the IC01 reconciliation (DECISIONS O-12) is pending. Nothing has been merged, pushed or deployed by this acceptance.
* **Next.** S6 (per-table export) readiness and design assessment only: [TABLE_PAGE_REDESIGN_S6_0_2026-12-11.md](TABLE_PAGE_REDESIGN_S6_0_2026-12-11.md), on the separate S6 branch.

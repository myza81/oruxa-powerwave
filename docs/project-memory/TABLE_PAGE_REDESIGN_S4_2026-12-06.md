# Table Page Redesign — Slice S4: Independent Table Time Controls + S3 UAT Refinement

Date: 2026-12-06. Branch `feature/table-s4-time-controls-20261206` (an isolated local worktree beside the publication clone), based on the
sanitised publication lineage `uat/dev-table-s3-20261205` @ `80f0f282404ab22405be31e66299073a72271096` (main baseline `930c782`, Linux CI run
`47545540181`, DEV deployment run `47575011001`). Governing decisions: [DEC-221 Amendment 5](DECISIONS.md#amendment-5-2026-12-06-slice-s4--s3-owner-uat-passed-uat-001-approved-table-toolbar-architecture-revised-to-per-table-controls-s4-authorised),
[DEC-222](DECISIONS.md#dec-222--publication-confidentiality-owner-recordings-and-recording-derived-evidence-are-private-by-default).
Contract: [TABLE_PAGE_DESIGN_SPECIFICATION.md](TABLE_PAGE_DESIGN_SPECIFICATION.md) sections 15, 16 and 17.

**Status:** implemented locally and committed on the branch; nothing pushed, merged or deployed (DEV still runs the accepted S3 candidate). Verdict: section S. **Later the same day:** published as `4db7cd9` and deployed to DEV; the owner passed UAT and approved UAT-002 — see [TABLE_PAGE_REDESIGN_S4_UAT002_2026-12-06.md](TABLE_PAGE_REDESIGN_S4_UAT002_2026-12-06.md).

## A. Repository readiness

- Worktree created from `origin/uat/dev-table-s3-20261205` (`80f0f28`) in the isolated GitHub clone `oruxa-powerwave-publish`; `origin/main` is
  `930c782`; DEV still runs the accepted S3 UAT candidate and is not touched by this slice.
- The original private S0–S3 commits (`1498380`, `8e27c04`, `54a972a`, `e460ebe`, `3df68ba`, `ec89854`, `089d61f`) do **not exist** in this
  repository's object database, so the private stack is not an ancestor of the S4 branch (checked with `git cat-file -e`).
- Concurrent development (read-only inspection, nothing edited): the integration branch IC01 and every other worktree are untouched; the
  independent finding from the S3 readiness review stands — IC01 conflicts with the Table assets in `frontend/index.html` and its Dockerfile has no
  `COPY` lines for its own assets.

## B. S3 owner UAT acceptance record

The owner completed interactive UAT of the deployed S3 Table preview (2026-12-06).

| Item | Disposition |
|---|---|
| S3 owner UAT | **PASS** |
| Existing Table UI and UX | accepted |
| Hierarchical sidebar | accepted |
| Independent channel selection | accepted |
| Adaptive table arrangement | accepted |
| Numerical display policy | accepted |
| Timestamp presentation | accepted |
| Practical performance for the owner-tested workload | accepted (**not** universal certification) |
| UAT-001 — vertical borders on every data column, including the last | approved minor refinement (implemented in S4, separate commit) |
| O-4 numerical-display acceptance | **closed** |
| O-10 | practical acceptance recorded for the tested workload only |

Retained unchanged: shortest round-trip numerical representation; native sample resolution; the existing timestamp authority; the existing channel
selection behaviour; the feature-gated `?tablePage=1` preview; the provisional 240 px minimum table height.

Not claimed: individual manual tests that were not performed. Carried forward: Firefox, Safari and other final-release verification items; an
actual Docker image build with asset HTTP verification beyond the DEV deployment smoke test.

## C. UAT-001 — vertical column gridlines (commit `6cf2e65`, separate from the functional work)

CSS only: every data cell of the grid draws `border-right: 1px solid var(--panel-border)` (the header already did), so each column — the last included — is closed by a line in the same token and width; the Timestamp cell's own duplicate border declaration was folded into the shared rule. Only right and bottom edges are drawn, so a line is never doubled; spacer rows stay borderless. Nothing in the data layer, the colgroup, the padding or the row height changed.

Evidence: `browser-tests/table-s4-uat001-gridlines.spec.js` (9 tests: 1 px solid in the token on every header and body cell of every rendered row in the light and the dark theme; the two themes differ; header and body right edges equal within 0.5 px; channel columns 152 px, rows 22 px, Timestamp width equal to its header; the last cell's border is the table edge and nothing extends across the unused workspace; sticky header and frozen Timestamp column after a horizontal and a vertical scroll with the corner above both; scaled scrolling on a stubbed 5,000,000-row recording; no literal colour in the rule) and `backend/tests/test_frontend_table_uat001_gridlines.py` (5 static guards). A mutation check (the rule removed) fails the browser test. Synthetic screenshots: `evidence/table-s4/uat001-gridlines-light.png`, `-dark.png`, `uat001-sticky-frozen.png`.

## D. Revised toolbar architecture

- The workspace toolbar (`#wwTpToolbar`) now holds only **Synchronise** (disabled until S5). `wwTpFromInput`, `wwTpToInput`, `wwTpApplyRangeBtn`, `wwTpResetRangeBtn`, `wwTpGoToTimeBtn` and `wwTpExportBtn` no longer exist anywhere; no global filtering or Go to Time was implemented.
- Every table container carries a toolbar directly under its identification header and above its scrolling sample region (`header`, `toolbar`, `note`, `scroll` in that order): **From, To, Apply, Reset** on the left with the time-basis label, **Go to Time, Export** on the right, one row at wide widths (measured in one row at 1,600 px) and wrapping at narrow widths (1,100, 900, 700 and 520 px tested: no control clipped, no horizontal scroll of the workspace). Export is present and disabled until S6. The controls use ids nowhere (`data-role` / `data-action` only), so any number of tables coexist without a duplicate id; one delegated handler per table is created with the table.
- The toolbar is stationary while the table's grid scrolls (rectangle unchanged) and moves with its table when the outer workspace scrolls (measured with three tables); the workspace-level toolbar does not move.
- Superseded tests were changed in exactly three places and each says why: the S1 static test and the S1 browser test that fixed the seven-control global toolbar, and the S3 guard on the row-key expression (`String(m.base + index)`). The S2b structure guard (no height declarations in the table-structure rules) was kept unchanged: the new toolbar rules were placed after the grid rules instead. No assertion was weakened to conceal a regression.
- Layout: the toolbar adds one 35 px row; at three tables in a 640 px-high viewport the 240 px minimum is kept and a table retains at least 100 px of grid (4 data rows plus the header). **Measured evidence** says the minimum is still usable; no adjustment is recommended, and the minimum remains provisional for owner UAT. One line of feedback (the note) appears only when there is something to say and takes a further ~22 px of that table while it shows.

## E. Independent table state

One state object per table id (the recording's source id, never a displayed name), created and destroyed with the table container by `table-workspace.js` and held in `table-time.js`: draft From / To and a dirty flag; the applied range (the user's own From / To as exact specs, the resolved `[rowStart, rowEnd)`, the time reference revision and basis it was resolved under); the Go to Time popover state; the feedback message; the Apply and Go to Time request lifecycles (abort controller + token each). The grid owns the table's row restriction and scroll position. Shared immutable data (the signal catalogue, the S3 data stores and their `time` block) is only read. Nothing is persisted and nothing is shared with the Waveform. The state is deliberately keyed by table identity and not by "recording", so a future synchronised group table can carry the same controls (S5 decides how filters transfer; nothing is implemented for it here).

## F. O-7 (revised) — time bases and input representations

An independent table uses its own authoritative basis, which the backend states in the table's `time` block:

| Basis | Input | Notes |
|---|---|---|
| `absolute` (verified UTC / verified local / source-timezone / user-assigned interpretation) | `YYYY-MM-DD HH:mm:ss[.fraction]` in the shared display timezone, fraction up to 9 digits | cross-midnight exact; a wall clock that a clock change skips or repeats is reported; label = the timezone |
| `time_of_day` | `HH:mm:ss[.fraction]`, no date | the occurrence inside the recording (or the table's coverage) is used; a recording crossing midnight keeps chronology; a clock time that never occurs, or occurs more than once, is reported; a calendar date typed here is refused |
| `elapsed` (no clock, or an unverified clock) | seconds, e.g. `0.125`, up to 9 decimals | label "Elapsed (s)" / "Elapsed (s) · clock unverified"; an absolute date typed here is refused, never reinterpreted |

There is no time-reference selector and no Table timezone rule. A user-assigned interpretation or a time-reference change invalidates a range (never translated). The stricter cross-recording requirements for S5 are not relaxed.

## G. Time Range and Reset (as built)

See specification section 17.3. Apply validates both texts, sends one request, restricts only that table to `[rowStart, rowEnd)`, returns the view to the beginning of the range and rewrites the boxes to what is in force; a range with no native sample keeps the table, headers and toolbar and shows "No native samples in the selected time range." plus a note; an invalid entry (From later than To, wrong format, impossible date, hour 24, more than nine fractional digits, an empty box) is reported, never corrected or swapped, and keeps the previously applied range. Reset lifts the restriction of that table only (aborting an Apply in flight), restores the coverage in the boxes and returns to the top; channels and ordering are untouched. **Initial policy:** the boxes show the complete native coverage but nothing is applied (`data-time-filter="none"`).

## H. Go to Time (as built)

A popover under the button; Enter submits, Escape or an outside click closes (focus returns to the button). Nearest native sample, earlier of an equally near pair, confined to the table's current rows, never changes the filter or the boxes, never touches another table. The row is placed at the top (exact geometry) or as near the top as the corrected inverse of the scaled geometry allows (visible in every tested case, including rows 0, 1, 2,500,000, 3,333,333 and 4,999,999 of a 5,000,000-row stub), highlighted until the user scrolls. A time outside the displayed coverage leaves the position unchanged, keeps the popover open and names the coverage.

## I. Backend API and native timestamp lookup

Specification section 17.1–17.2: `POST .../table-range` and `POST .../table-nearest`, binary search on the profile-verified integer-nanosecond axis (the same `round(t × 1e9)` key every shown timestamp carries, so a displayed timestamp is exactly findable); no timestamp array leaves the server; non-monotonic axes are refused; six additive error codes (`invalid_table_time_range` 422, `table_time_basis_mismatch` 422, `table_time_reference_changed` 409, `table_time_axis_not_ordered` 422, `table_time_ambiguous` 422, `table_time_outside_coverage` 422). Authentication, workspace and source validation reuse the S3 conventions (404 / 400). The legacy `GET .../table`, Split View and `table-window` responses are byte-identical before and after the new calls (tested).

## J. Virtualisation, caching and request lifecycle

The grid addresses data by native row at all times; a time range only changes which native rows the logical positions map to, so a filter change refetches nothing already cached (tested: applying a range inside cached rows issues no repeat request for chunk 0 or its timestamps; no identical request is ever issued twice). Go to Time asks for the window around the target only (tested on a 1,000,000-row stub: at most six chunk requests, none below the target's neighbourhood). Obsolete work is dropped (a newer Apply or Go to Time aborts the older; Reset, table removal and workspace reset abort and invalidate), a late or out-of-order answer is ignored, an answer under another time reference revision clears the range with a message. Cache bounds are the S3 budgets (3,000,000 cells, 1,000,000 timestamps, 4 requests): after wandering across a 1,000,000-row recording the cache held at most the budget. One extra correction: the grid now brings the Timestamp header up to date **before** measuring the viewport; the old order made the first answer's render use the header height from before the date line existed (visible as one extra rendered row once the toolbar changed timing; the S3 "DOM stays bounded" test caught it).

## K. Adaptive layout and responsive behaviour

One table fills the workspace, two share it equally and three or more are about half the workspace each with the outer workspace scrolling — unchanged and re-measured with the toolbar inside each table's allocation (tests in `table-s4-toolbar.spec.js`). Responsive widths 1,100 / 900 / 700 / 520 px tested for clipping and sideways scroll.

## L. Engineering and timestamp integrity

No recorded value, timestamp, calculation, CT/VT or Per-Unit logic, time-group derivation, timestamp verification or interpretation was changed. The lookup reads the recording and never writes it (a test compares the frame before and after). Waveform manual offsets, event-relative `t0` and cursors have no input to the lookup (signature test) and the frontend script contains none (static guard). No interpolation, synthetic row, boundary substitution or resampling exists: a bound between two samples yields only actual samples, and nearest-sample resolution is used only to place the view. The exact-integer-nanosecond limit (~104 days) is unchanged.

## M. Performance (synthetic, loopback, one machine, headless Chromium; not a production guarantee)

Method as in the S3 record (in-page `performance.now()` from the click to two animation frames after the condition holds; typing excluded; 15 repetitions; median / p95 / max in ms). Recordings: synthetic ASCII COMTRADE of **1,000,001** and **200,001** native rows (neutral station names; no owner recording). Upload of the 1,000,001-row recording took ~9–11 s.

| Scenario | median | p95 | max |
|---|---|---|---|
| Backend `table-range` over HTTP, 1,000,001 rows, no rendering (n = 30) | 7.5 | 9.8 | 21.3 |
| Backend `table-nearest` over HTTP (n = 30) | 8.2 | 11.9 | 13.4 |
| Apply to a never-fetched 5,001-row region: first filtered rows with real values | 89.4 | 107.4 | 114.4 |
| Apply again to an already cached region | 20.3 | 22.0 | 72.2 |
| Reset to the complete 1,000,001-row table | 37.1 | 42.3 | 48.1 |
| Go to Time to a distant, never-fetched native row | 102.3 | 107.1 | 110.7 |
| Go to Time inside an applied 600,001-row range (scaled geometry) | 100.6 | 104.2 | 107.1 |
| Apply on two tables at the same moment (1,000,001 and 200,001 rows) (n = 10) | 96.0 | 118.2 | 118.2 |

Ten Applies fired back to back settled in 102 ms with a single data request (the superseded ones were aborted before they needed rows). After all scenarios: JS heap 7.2 MB, 3,790 DOM elements, 20 rendered rows per table, cache 91,000 value cells and 45,500 timestamps (budgets 3,000,000 and 1,000,000), no failed, aborted-late or stale request. All values are below the provisional S3 targets those scenarios correspond to (first visible rows ≤ 1 s; uncached ≤ 500 ms). Not measured: network latency, Firefox, WebKit, a multi-gigabyte recording, or the owner's real recordings (DEC-222: private).

## N. Automated tests and regression results

| Run | Command (from the stated directory) | Result |
|---|---|---|
| Full backend, final tree | `backend`: `pytest -o addopts="--strict-markers" -q -p no:cacheprovider` | **17,681 passed, 411 skipped, 0 failed** (S3 baseline 17,606 passed, 411 skipped; +75) |
| New S4 backend | `test_table_time_service.py` (44), `test_table_time_api.py` (17), `test_frontend_table_time_s4.py` (8), `test_frontend_table_uat001_gridlines.py` (5) | 74 passed |
| New S4 browser | `table-s4-toolbar.spec.js`, `table-s4-time-controls.spec.js`, `table-s4-lifecycle.spec.js` (+ `table-s4-uat001-gridlines.spec.js`, 9) | all passed (68 in the first pass; 70 with the dark / light toolbar tests, which passed in the full run) |
| Existing Table browser suites (shell, S2a, S2a Waveform golden, S2b, S3 viewer, S3 lifecycle, S0 baseline) with UAT-001 | `browser-tests`: `playwright test <specs>` | 129 passed, 2 skipped, 0 failed |
| Full browser suite | `browser-tests`: `playwright test` | **2,158 passed, 24 skipped, 8 failed** (1.4 h). Seven fail identically on the approved baseline `80f0f28` (re-run there: six CSV set-up tests in `data-issues-estimate-fill`, `data-issues-panel`, `data-preparation-sticky-header` and `sampling-rate-format`, plus `rms_waveform_toggle:98`); the eighth, `waveform-legend-visibility` (Custom), is the known intermittent: it passed when re-run, and 120-run repeats of that spec failed once on the baseline and once on S4 (different tests of the same spec). No Table test failed |

Independent oracles: the backend tests build axes from lists of exact integer nanoseconds and compare against brute force over those integers (300-case randomised comparisons on a multi-rate and a 123 ns axis), `datetime` / `calendar` for instants; the browser tests recompute sample times from the generator's own start and step and sample values from the generator's sine; the controlled-endpoint tests use a second implementation (a division on a uniform axis). Two mutation checks (an inclusive bound, the tie rule) fail the backend tests; removing the gridline rule fails the browser test. Skips: 411 backend (gated external data, as before); Table performance and evidence specs that need private data or `TABLE_S4_PERF`. Warnings: the pre-existing Starlette deprecation and regex `FutureWarning`s. Pre-existing failures: none observed in the Table suites.

## O. Screenshots

Synthetic application screenshots (generated by the specs; all data synthetic) in `evidence/table-s4/`: empty workspace with only Synchronise; one table with its toolbar; two independent tables; three tables scrolled; vertical gridlines, light and dark; the applied toolbar in both themes; different ranges in two tables; Reset affecting one; Go to Time landing in one table; the no-samples state; absolute, elapsed and Time-of-Day controls; the responsive arrangement at 1,100 and 520 px; sticky header and frozen Timestamp.

## P. Files and commits

`git log 80f0f28..HEAD` on the branch. Order: governance record, UAT-001 (separate commit), backend endpoints, frontend per-table controls with tests, the performance spec, the closing documentation and evidence. New files: `backend/app/services/table_time_service.py`, `backend/app/schemas/table_time.py`, `frontend/table-time.js`, `backend/tests/test_table_time_service.py`, `test_table_time_api.py`, `test_frontend_table_time_s4.py`, `test_frontend_table_uat001_gridlines.py`, `browser-tests/table-s4-*.spec.js` (five), `browser-tests/support/table_s4_helpers.js` and `table_s4_stub.js`, the evidence folder `evidence/table-s4/`. Modified: `sources.py` (two routes, six status codes), `errors.py`, `table-grid.js`, `table-format.js`, `table-workspace.js`, `table-page.js` (one call), `table-page.css`, `index.html` (the global toolbar reduced, one script tag), `frontend/Dockerfile` (one COPY), four superseded tests, the specification, DEC-221 Amendment 5, and this record.

## Q. DEC-222 compliance

All fixtures and screenshots are synthetic (neutral station names `STN_A`, `STN_B`, `STN_M`, `PERF_*`); no owner recording, recording-derived value, identifier or private path was read into or written to this branch. The owner-data specs are untouched. The unpublished range was scanned (every added line of every commit, every commit message, every path and the binary files) against a deny-list built at run time from the private reference configuration plus generic patterns (local and organisational paths, user names, e-mail and IP patterns, credentials); the only generic hits were the `Co-Authored-By` trailer address, loopback `127.0.0.1` in test helpers, and (fixed before this record was finalised) a local worktree path in an earlier draft of this document. The original private S0–S3 commits do not exist in this repository's object database and are not an ancestor of the branch.

## R. Remaining limitations and S5 prerequisites

- Firefox, Safari and a Docker image build with asset HTTP verification are still not performed; DEV was not changed (still the accepted S3 candidate).
- An axis beyond ~104 days remains refused (accepted limit); a non-monotonic axis disables the time controls (explicit safe state).
- A Time-of-Day bound must occur inside the recording's coverage (a clock time outside it is reported, because which day was meant cannot be known); a repeating clock time is reported as ambiguous.
- The Go to Time highlight and the note wording are proposals for owner UAT; the 240 px minimum remains provisional.
- Not done (not authorised): synchronised tables, how independent filters transfer to or from synchronised mode, export, column interaction, calculated channels, IC01 integration (IC01 is unchanged at its recorded head; it conflicts in `frontend/index.html` and its Dockerfile has no `COPY` lines for its assets, exactly as the S3 readiness review found — S4 adds one script tag and one `COPY` line and does not change that picture).
- S5 prerequisites: O-1 collision and unsupported-precision handling; the owner's decision on filter transfer between independent and synchronised tables; property tests against an exact rational oracle.

## S. Verdict

**COMPLETE WITH CONDITIONS.** Every authorised item is implemented and tested: the S3 acceptance record, UAT-001 (separate commit), the per-table toolbar architecture with the superseded global controls removed, independent per-table Time Range, Reset and Go to Time on the table's own time basis, the additive native-resolution backend, the lifecycle and cache behaviour, performance measurement and documentation. Conditions: (1) interactive owner UAT of the new controls, the wording and the 240 px minimum with the toolbar; (2) Firefox, Safari and a Docker image build remain unverified; (3) the full browser run shows the seven known baseline failures and one known intermittent test; (4) measurements are loopback, synthetic and single-machine; (5) the S5 decisions listed in section R. Nothing is pushed, merged or deployed.

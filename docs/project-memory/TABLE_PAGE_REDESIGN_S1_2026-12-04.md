# Table Page Redesign — Slice S1: Standalone Page Shell and Adaptive Layout

Date: 2026-12-04. Status: **implemented locally, awaiting owner UAT** (nothing pushed, merged or deployed). Authorised by the owner's S1
instruction of the same date, which accepts S0 as COMPLETE WITH CONDITIONS and approves O-1, O-2, O-6 and O-9
([DEC-221 Amendment 1](DECISIONS.md#amendment-1-2026-12-04-slice-s1--o-1d4-o-2d3-o-6-and-o-9-approved)). Governing documents:
[TABLE_PAGE_DESIGN_SPECIFICATION.md](TABLE_PAGE_DESIGN_SPECIFICATION.md), [TABLE_PAGE_REDESIGN_S0_2026-12-04.md](TABLE_PAGE_REDESIGN_S0_2026-12-04.md).

Labels follow [README.md](README.md): `[DECISION]` owner-approved, `[FACT]` verified, `[PROPOSAL]` not approved, `[OPEN]` unresolved.

## 1. Repository readiness and concurrent development

| Item | State (verified 2026-12-04) |
|---|---|
| Branch / worktree | `feature/table-s1-standalone-shell-20261204`, `.local-data/table-s1` (new, isolated) |
| Base | S0 commit `1498380` (branch `docs/table-s0-governance-baseline-20261204`) on `origin/main` `930c782`. S1 is stacked on the **unmerged, unpushed** S0 branch because the specification it implements lives there. |
| `origin/main` | `930c782` (PR #24), unchanged after a second `git fetch origin` at the end of S1 |
| S0 commit and evidence | present (`1498380`; the original evidence (retained privately; not published), S0 tests and harnesses intact) |
| Primary checkout | on `feature/vlt-ref-001-voltage-reference-safety`, 12 untracked items, **left untouched** (no reset, stash, clean or checkout) |
| Concurrent branch | `integration/calculated-channels-ic01` @ `7f66c74`: **local only** (not on `origin`, no PR), based on `f120f9b`, 105 files, 14.7 k added lines. It adds a Calculated Channels navigator and wires many `frontend/calculated-channels-*.js/css` files with the same separate-file pattern O-9 approves. A read-only trial (`git merge-tree --write-tree`) of that branch against S1 reports **no conflicts**. Its `index.html` hunks near S1's are one guard line in `shellSetCurrentPage()` and its own script/link tags; S1 does not touch the shared sidebar renderer. **O-12 (coordination before S2a) stays open.** |
| Blocker for S1 | none |

Initial working tree of the S1 worktree: clean (new branch at `1498380`). Final status: see section 8.

## 2. Governance closure

`[DECISION]` O-1/D4 (exact integer-nanosecond keys, no tolerance; collision/precision handling required before S5), O-2/D3 (consume authoritative
workspace-level time groups), O-6 (progressive replacement of the legacy Table UI) and O-9 (bounded asset organisation + Dockerfile) are recorded in
[DEC-221 Amendment 1](DECISIONS.md#amendment-1-2026-12-04-slice-s1--o-1d4-o-2d3-o-6-and-o-9-approved) and in specification sections 3.2, 6.1, 6.2, 12 and 13.
The S1 instruction asked that the production merge algorithm **not** be implemented before S5; it is not.

Remaining open items and their gates: **O-1 (collision / unsupported-precision handling)** before S5; **O-3** (non-finite tokens) before S3/S6;
**O-4** (digit noise, UAT) before S3; **O-5** (time-column text) before S3; **O-7** (Time-of-Day groups) before S4; **O-10** (performance targets) before S3;
**O-11** (meaning of "reference button") and **O-12** (IC01 coordination) before S2a; the 240 px minimum table height is provisional pending owner UAT of S1.
**O-8** is non-blocking. Not final owner decisions: every parameter marked `[PROPOSAL]` in the specification.

## 3. What S1 built

### 3.1 Architecture (`[FACT]`)

- **Independent application page** `table-page` (`<section id="pageTable">`), registered in the shared `shellSetCurrentPage()` exactly like the other pages
  (whitelist entry, `.hidden` toggle, `aria-current` for its nav entry, and a guarded `wwTpOnPageEntered()` call). It is hidden/shown, never destroyed: its DOM and
  scroll state survive navigation, and nothing is refetched on re-entry. It mirrors the Workspace Row / Event Reconstruction structure (sidebar | resize handle | main).
- **No Waveform coupling.** The page contains no Waveform toolbar, channel list, chart or cursor control, and `table-page.js` references no `ww` state, no
  `wwTable*`/`wwSplit*` function, no signal-catalogue or sidebar-renderer helper and performs no network call (guarded by static tests). The Waveform "Sources"
  drawer toggle is not offered on this page.
- **Files** (O-9, section 6): `frontend/table-page.js` (classic script, ~110 lines), `frontend/table-page.css`; `index.html` gained 57 lines (page markup, two asset tags and four
  lifecycle hooks); the nav entry is created by `table-page.js`, so the Main Sidebar Menu markup is untouched.

### 3.2 Toolbar

Compact `.ww-toolbar` (the existing toolbar surface) with the approved final control set, in this order: **From**, **To**, **Apply**, **Reset**, *(spacer)*, **Synchronise**,
**Go to Time**, **Export**. Every control is **disabled** and titled "Not available yet": Time range and Go to Time are S4, Synchronise S5, Export S6. None does anything
(a test clicks Export with `force` and asserts no state change). No excluded control exists (no zoom, measurement, cursor, annotation, reference, time-reference selector,
precision, import-from-Waveform, height or extra-calculation controls; guarded by a static test). No heading, panel or decoration.
`[OPEN]` The owner-approved **HTML mockup** the instruction refers to was not available to this session (not in the repository, the S0 record, Desktop or Downloads), so the visual
arrangement follows the instruction's control list and the existing toolbar/button/input conventions. The owner should compare the page against the mockup during UAT; any
difference is a styling change confined to `table-page.css`.

### 3.3 Sidebar integration boundary (prepared, **not** functional)

`<aside id="wwTpSidebar">` with an **empty** host `#wwTpSidebarHost[data-integration-boundary="table-channel-sidebar"]` containing one muted line, "Channel selection is not
connected in this preview.", and the shared split handle (width remembered under its own key `powerwave.shell.tableSidebarWidth`, same limits as the other sidebars).
No channel list, checkbox, registry, hierarchy or activation exists; the shared sidebar renderer, the Waveform sidebar DOM contracts and channel activation are untouched
(static test + the S0 baselines). Adaptation of the shared renderer is S2a, Table-specific activation S2b.
Below the shared 900 px breakpoint the region collapses (`display: none`) because the drawer behaviour is S2a work — a **known limitation**, harmless while the region is empty.

### 3.4 Empty state and page-state foundation

Empty state: "No channels selected." (shown while `data-table-count="0"`). No fabricated recordings or sample values exist in production code; layout fixtures live only in the
browser spec (section 5). Page-local state is the minimum the shell needs: `wwTp = { previewEnabled, entered, sidebarSplit, layoutObserver }` plus the persisted sidebar width. The later-slice state
(active channels, column order/widths, applied range, sync mode, scroll positions, caches) is **not** created. No database, API schema or workspace-persistence mechanism was added.

### 3.5 Transitional legacy-Table strategy — exact behaviour for owner review (O-6) — `[PROPOSAL]`

| Situation | Behaviour |
|---|---|
| Default, every environment (gate closed) | **Identical to before S1.** No new nav entry exists in the DOM (not merely hidden: the nav-order contracts of the Calculator, Compliance and Event Reconstruction specs see exactly the old list); **Table** opens the legacy Table sub-view of the Waveform page (`#viewTable`, `wwTable*`, `/sources/{id}/table`); Split View is unchanged. The new page cannot be reached. |
| Gate open | `table-page.js` creates an extra nav entry **"Table (preview)"** directly below **Table** and opens the new standalone page. **Table** still opens the legacy sub-view. Both coexist; the legacy page is the working Table. |
| How the gate opens | `featureFlags.tablePage === true` in `config.js`, **or** `?tablePage=1` on the page URL for that page load only (nothing persisted; a reload without it closes the gate). |
| Who sets it | Nothing: the container entrypoint, compose files and the checked-in `config.js` do **not** emit `tablePage` (static test). To show the preview on DEV for owner UAT, open `…/index.html?tablePage=1`; no deployment change is needed. |
| Retirement | When the replacement reaches parity and passes owner UAT (O-6): re-point **Table** to the new page, remove the preview entry and the gate, retire `#viewTable`/`wwTable*`. `/sources/{id}/table` and Split View stay. |

Why this shape: it exposes nothing to normal users, needs no deployment-configuration change, and leaves the working legacy Table fully reachable. Alternatives (replace Table now; hide
behind an environment variable) were rejected: the first removes working functionality, the second needs an entrypoint change the instruction does not authorise.

## 4. Governance-bounded boundaries respected

No sample-data API, virtualised grid, timestamp merge, time filtering, Go to Time, export, calculated-channel retrieval, calculation change, timestamp-authority/grouping change, Waveform change,
legacy retirement, dependency, infrastructure change, merge or deployment. S2a and later slices are not started.

## 5. Adaptive layout

### 5.1 Technique (`[FACT]`)

Plain CSS flexbox; no container queries, no `vh`, no JavaScript height arithmetic. `#wwTpWorkspace` is the single outer scroll container
(`flex: 1 1 0; min-height: 0; overflow-y: auto`), so its content-box height is definite and a percentage `flex-basis` on its children resolves against it:

- every table: `flex: 0 0 calc((100% - gap) / 2); min-height: 240px` (`--ww-tp-gap: 8px`, `--ww-tp-min-table-height: 240px`);
- exactly one table: `flex-basis: 100%`; none: the empty state;
- the table count is mirrored as `data-table-count` by a child-list `MutationObserver` (a later slice only appends/removes tables).

Two tables therefore fill the workspace exactly; three or more use the same half-height, so the stack is taller than the workspace and the **outer** container scrolls; a short window keeps 240 px
tables and scrolls instead of crushing them. Each table owns its own `overflow: auto` scroller. The toolbar and sidebar are siblings of the scroller, so they never move. Tables stack vertically only.
The S0 `cqh` proposal was not needed and was dropped (it would have depended on container-query *size* units, unverified outside Chromium).

### 5.2 Measured (Chromium 151, headless; `evidence/table-s1/layout-measurements.json`)

| Viewport | Workspace content height | 1 table | 2 tables (+gap) | 3 / 4 / 6 tables | Outer scroll |
|---|---|---|---|---|---|
| 1366 × 768 | 629 px | 628.9 | 310.5 + 8 + 310.5 = 629 | 310.5 each | none for 0–2; yes for ≥ 3 (scrollHeight 963 / 1282 / 1919 vs 645) |
| 1440 × 900 | 761 px | 760.9 | 376.5 + 8 + 376.5 = 761 | 376.5 each | none for 0–2; yes for ≥ 3 (1161 / 1546 / 2315 vs 777) |
| 1280 × 560 (constrained) | 421 px | 420.9 | **240 + 8 + 240** (minimum applies) | 240 each | yes already at 2 tables (504 vs 437) |

Asserted in the spec at every viewport: heights within 1 px of the rule, gap exactly 8 px, tables one column (identical left edge, increasing tops), no outer horizontal overflow, no document horizontal overflow.
Also tested: independent internal scrolling (scrolling table 1 does not move table 2 or the workspace), toolbar and sidebar rectangles identical while the workspace scrolls, a real wheel gesture over a table scrolls it,
window resize recalculates (1440×900 → 1366×768 → 1440×1000), changing the table count recalculates including back to the empty state, sidebar drag (+160 / −240 px) keeps the workspace on the whole remaining width with tables tracking it, and a 400-column table scrolls inside its box without widening the page.

### 5.3 Browser compatibility

Used features: flexbox, flex `gap` (Chrome 84, Firefox 63, Safari 14.1), percentage `flex-basis`/`min-height: 0` on flex items, `MutationObserver`, `:scope`. **Verified in Chromium 151 only.** Firefox and WebKit are **not
installed** in this environment and were not downloaded (a browser binary download was not authorised by the instruction), so cross-browser behaviour is **unverified**; percentage flex-basis resolution against a flexed, definite-height container is standard
behaviour but is the one thing to confirm in Firefox/Safari during UAT. No fallback was added: nothing newer than flex `gap` is used. Known limitations: below 900 px the sidebar region is hidden (S2a); the 240 px minimum is provisional.

## 6. Final file organisation and asset loading (O-9)

| File | Role |
|---|---|
| `frontend/table-page.js` | Classic script, loaded by `<script src="table-page.js">` **after** the large main inline script (it calls `shellSetCurrentPage`, `shellCreateHorizontalSplit` and `SHELL_WORKSPACE_SIDEBAR_*` declared there). Gate, creation of the gated nav entry (shared nav-item markup and icon registry), state boundary, layout-count observer, sidebar split. |
| `frontend/table-page.css` | `<link rel="stylesheet" href="table-page.css">` after the inline `<style>`. Every selector is scoped to `#pageTable` / `#wwTp*` / `.ww-tp-*`. |
| `frontend/index.html` | Page markup, the two tags, four hooks in `shellSetCurrentPage()` (one guarded for the absent nav entry). No nav markup. |
| `frontend/Dockerfile` | Two `COPY` lines (`table-page.js`, `table-page.css`) — the only deployment-adjacent change. No networking, entrypoint, compose or workflow change. |

Cache behaviour: no cache-busting token was added (there is no build step; `theme.css`/`theme.js`/`config.js` are served the same way). A stale cached `table-page.js` against a newer `index.html` degrades safely: every hook is
`typeof`-guarded and the init returns quietly if the markup is missing. `[OPEN]` if the owner wants versioned asset URLs, that needs a build/deploy step and is a separate decision.

## 7. Validation

All runs on the final tree of this slice (Windows, Chromium 151, Python from the main checkout's venv). Playwright starts its own backend on :8000 and the static frontend on :8101; runs were sequential.

| Check | Command (from the worktree) | Result |
|---|---|---|
| S1 static guards | `python -m pytest -p no:cacheprovider -q tests/test_frontend_table_page_shell.py` (in `backend/`) | **9 passed** (asset ↔ Dockerfile `COPY` set, script order, lifecycle registration, legacy Table untouched, closed gate not emitted by deployment config, no data retrieval / Waveform coupling, stylesheet scoping and CSS sizing rule, empty sidebar boundary, exact disabled toolbar) |
| S1 browser spec | `npx playwright test table-page-shell.spec.js` (in `browser-tests/`) | **20 passed** (transitional navigation 3, lifecycle 3, toolbar and sidebar 4, adaptive layout × 3 viewports, scrolling/resizing 5, asset loading 2) |
| **Full backend suite** | `python -m pytest -p no:cacheprovider --tb=short -rfE` (in `backend/`) | **17,504 passed, 411 skipped, 0 failed** (22 m 41 s). Includes the S0 characterisation tests and the shared-sidebar / Waveform contract tests. |
| **Full browser suite** | `PW_PYTHON=<main venv python> npx playwright test --reporter=list` (in `browser-tests/`) | **1,985 passed, 11 skipped, 9 failed** (1.1 h) — **0 attributable to S1**, classified below |

### 7.1 The nine browser failures — none is an S1 regression (`[FACT]`)

The same specs were run in the S0 worktree (`1498380`, which contains **no** S1 code) with the same command.

| Spec | Nature | Evidence |
|---|---|---|
| `data-issues-estimate-fill` ×2, `data-issues-panel` ×2, `data-preparation-sticky-header`, `sampling-rate-format` | Data Preparation set-up: the uploaded CSV never appears as `#wwRdRecordingList .ww-rd-recording-item[data-source-kind="csv"]` | Fail **identically on the S0 baseline** (6 of 6); the failing assertion is in each spec's own set-up, before any Table code is involved |
| `rms_waveform_toggle.spec.js:98` (pressed-state cue, expected `inset`, received `none`) | RMS toggle styling | Fails **identically on the S0 baseline** |
| `waveform-legend-visibility` ×2 (Grouped, Custom) | Intermittent | Passed in the first full run of this slice; in repeats it failed 2 of 3 runs on S1 **and** 2 of 3 runs on the S0 baseline |

Also intermittent (failed once in an earlier full run, passed in the final one): `recording_timestamp_badge_modal` hover-border check (reads a computed colour immediately after `hover()`): failed 2 of 3 on S1 and 1 of 5 on the S0 baseline — a timing race inside that spec.
These nine are the same families the S0 / earlier slices already recorded as shared, pre-existing browser failures; they are **not** fixed here (out of scope) and are reported, not hidden.

### 7.2 One legitimate regression was found and fixed during validation

The first full browser run had **11** failures: the 8 above (7 pre-existing + 1 intermittent) and **3 caused by S1**: `calculator.spec.js:31`, `compliance.spec.js:16`, `event-reconstruction.spec.js:113` assert the exact list of Main Sidebar Menu entries, and S1's first design put a *hidden* "Table (preview)" button in the static markup, which those contracts (and `test_full_main_nav_order`, adapted at the time) counted.
Rather than weaken four existing tests, the design was changed: `table-page.js` now **creates** the entry only while the gate is on, so with the gate closed the menu DOM is exactly what it was. The adaptation of `test_full_main_nav_order` was **reverted**; **no existing test is modified by this slice**. The three browser contracts and `test_full_main_nav_order` pass unchanged, and the new spec asserts the entry is absent (`toHaveCount(0)`), not merely hidden, with the gate closed.

### 7.3 Layout verification, assets and image inclusion

- **Bounding boxes** (not screenshots alone) at **1366 × 768, 1440 × 900 and 1280 × 560 (constrained)**: section 5.2 and `evidence/table-s1/layout-measurements.json`; assertions are within 1 px of the rule.
- **Asset loading:** a browser test records every request — `table-page.js` and `table-page.css` return 200, the script loads after the main inline script and no console error or failed request occurs.
- **Docker image inclusion:** `[OPEN, limitation]` **Docker is not available in this environment, so no image was built.** Two proxies were used instead: (a) a static test requires every local asset `index.html` references to be named by a `COPY` line of `frontend/Dockerfile`; (b) a browser test serves the page from **only** the set of files the Dockerfile copies (anything the image would not contain returns 404) and asserts no 404 and a working page. Mutation check: removing the two `COPY` lines makes (a) and (b) fail; the Dockerfile was restored. The real build happens at the DEV deployment; the owner should confirm `table-page.js` / `.css` return 200 there.
- **Firefox / WebKit:** not installed and not downloaded; layout there is **unverified**.
- **Evidence screenshots** (owner UAT): `evidence/table-s1/` — `empty-1440x900.png`; `one-`, `two-` and `three-or-more-` for 1366 × 768, 1440 × 900 and 1280 × 560-constrained; plus `three-or-more-…-scrolled.png` (outer workspace scrolled to its end, toolbar and sidebar unmoved). Tables in those images are **synthetic layout fixtures** labelled as such inside the image; no recording data exists on this page yet.
- **Side effect noted:** several existing HCG / Recording-Details specs rewrite their own evidence PNGs in place on every run; those regenerated files were reverted (`git checkout --` on those four evidence directories) and are not part of this slice's diff.

## 8. Files changed, integrity and scope

### 8.1 Files changed

New: `frontend/table-page.js`, `frontend/table-page.css`, `backend/tests/test_frontend_table_page_shell.py`, `browser-tests/table-page-shell.spec.js`, `docs/project-memory/TABLE_PAGE_REDESIGN_S1_2026-12-04.md`, `docs/project-memory/evidence/table-s1/` (13 PNG + `layout-measurements.json`).
Modified: `frontend/index.html` (+57 lines, no deletions: page markup, two asset tags, four lifecycle hooks), `frontend/Dockerfile` (+6 lines: comment + two `COPY`), and the living documents `DECISIONS.md` (DEC-221 Amendment 1), `TABLE_PAGE_DESIGN_SPECIFICATION.md`, `CURRENT_STATE.md`, `HANDOFF.md`, `MIGRATION_PLAN.md`.
**No existing test file is modified.**

### 8.2 Engineering integrity (`[FACT]`)

No change to any engineering calculation, per-unit logic, nominal-frequency logic, RMS display, timestamp authority, workspace-level time grouping, calculated-channel logic, source/channel identity, API schema or `/sources/{id}/table`. No backend file is touched. The backend suite (17,504 tests, including the S0 characterisation tests) passes unchanged. `table-page.js` performs no network call and reads no Waveform, catalogue or legacy-Table state (static test).

### 8.3 Scope compliance

Delivered: governance closure, page shell, minimal toolbar (all controls disabled), sidebar integration *boundary* only, adaptive layout, page-state foundation, tests, evidence, documentation. **Not done (and not started):** shared-sidebar refactor or any Table channel list (S2a/S2b), sample-data API, virtualised grid, timestamp merge/synchronisation (S5), time filtering and Go to Time (S4), export (S6), legacy Table retirement, Split View change. No dependency, infrastructure, networking, entrypoint, compose or workflow change. Nothing pushed, merged or deployed. The IC01 branch was only inspected read-only.

### 8.4 Final repository state

`git fetch origin`: `origin/main` = `930c782`, unchanged. The work is committed locally on `feature/table-s1-standalone-shell-20261204` (stacked on the unmerged S0 commit `1498380`); the primary checkout and every other worktree were left untouched.

---

## Correction (2026-12-05, appended; the text above is the historical S1 record and is **not** edited)

`[CORRECTION]` Source: the S1 review of 2026-12-05 and the owner's S2a direction (DEC-221 Amendment 2). Section 1 ("Concurrent branch" row) and section 8.3 reported a read-only trial of `integration/calculated-channels-ic01` ("IC01") that "reports **no conflicts**". A fresh trial found otherwise. Historical findings and corrected assessment are kept apart:

| Historical S1 finding (as written above) | Corrected assessment (2026-12-05, verified) |
|---|---|
| A read-only `git merge-tree --write-tree` of IC01 against S1 "reports **no conflicts**". | A fresh `git merge-tree --write-tree` of S1 `8e27c04` with IC01 `7f66c74` reports **two conflicts in `frontend/index.html`**: (1) the **stylesheet-tag block** before `</head>` and (2) the **script-tag block** after the main inline script. Both are two branches adding asset tags at the same insertion point. |
| (not stated) | The **reviewed resolution preserves both sets of asset references** (keep both). This was done in a scratch copy only; no merge, rebase or conflict resolution was performed on any branch, and no IC01 code was changed. |
| (not stated) | **IC01 introduces 16 frontend files** (11 scripts, 5 stylesheets) **without corresponding `frontend/Dockerfile` `COPY` entries.** |
| (not stated) | The scratch integration **failed S1's Docker asset guard** (`test_every_local_asset_index_html_loads_is_copied_into_the_image`), which listed all 16 files; the other eight S1 static tests passed. |
| (not stated) | IC01's Docker asset packaging issue **exists independently of the Table redesign**: IC01 would serve 404 for those files on DEV and PROD whichever branch lands first. Whichever branch lands second must add the 16 `COPY` lines; S1's guard is what makes this visible. |
| IC01 "adds a Calculated Channels navigator" and "overlaps" the sidebar (S0 O-12). | IC01 has **its own navigator DOM** and shares the signal catalogue and the page shell; the actual overlap is smaller than previously reported (see the S0 correction). |
| (not stated) | IC01's **compatibility with the latest HCG and timestamp-display (DEC-220 Amendment 1) requirements still requires verification**; it predates both. |

Also superseded by S2a (not an error, a closed limitation): section 3.3's "below 900 px the region collapses (known limitation)" — S2a gives the Table sidebar the application's responsive drawer ([TABLE_PAGE_REDESIGN_S2A_2026-12-05.md](TABLE_PAGE_REDESIGN_S2A_2026-12-05.md)).

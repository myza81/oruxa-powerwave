# Table Page Redesign — Slice S2a: Shared Sidebar Adaptation

Date: 2026-12-05. Status: **implemented locally, awaiting owner review** (nothing pushed, merged or deployed). Authorised by the owner's S2a instruction of
the same date ([DEC-221 Amendment 2](DECISIONS.md#amendment-2-2026-12-05-slice-s2a--o-11-and-o-12-closed-shared-sidebar-adaptation-authorised)), which
accepts S1 at the structural and architectural level, closes O-11 and O-12, and authorises shared sidebar adaptation and responsive sidebar accessibility
**only**. Governing documents: [TABLE_PAGE_DESIGN_SPECIFICATION.md](TABLE_PAGE_DESIGN_SPECIFICATION.md), [TABLE_PAGE_REDESIGN_S1_2026-12-04.md](TABLE_PAGE_REDESIGN_S1_2026-12-04.md),
[TABLE_PAGE_REDESIGN_S0_2026-12-04.md](TABLE_PAGE_REDESIGN_S0_2026-12-04.md).

Labels follow [README.md](README.md): `[DECISION]` owner-approved, `[FACT]` verified, `[PROPOSAL]` not approved, `[OPEN]` unresolved.

## 1. Repository readiness

| Item | State (verified 2026-12-05) |
|---|---|
| Branch / worktree | `feature/table-s2a-shared-sidebar-20261205`, `.local-data/table-s2a` (new, isolated) |
| Base | S1 `8e27c04` (which contains S0 `1498380`) on `origin/main` `930c782`; S0, S1 and S2a are **local only** (not on `origin`) |
| `origin/main` | `930c782`, unchanged after `git fetch origin` at the start and at the end of S2a; no open pull requests |
| S0 / S1 worktrees | untouched; `table-s1` clean at `8e27c04` |
| Primary checkout | on `feature/vlt-ref-001-voltage-reference-safety`, 12 untracked items, **left untouched** |
| IC01 (`integration/calculated-channels-ic01`) | tip `7f66c74`, unchanged, local only. Its worktree holds **uncommitted in-progress changes of another agent** (19 paths); they were not read into S2a, copied or modified |
| Other active branches affecting the sidebar | none (HCG / timestamp-display work is merged on `main`; remaining unmerged local branches are documentation-only or historical) |
| Blocker | none; S2a changes no other agent's work |

Initial working tree of the S2a worktree: clean. Final status: section 9.

## 2. Governance closure

`[DECISION]` O-11 and O-12 are recorded in [DEC-221 Amendment 2](DECISIONS.md#amendment-2-2026-12-05-slice-s2a--o-11-and-o-12-closed-shared-sidebar-adaptation-authorised)
and in the specification (sections 3.1, 13, 14). The S0 and S1 records carry **append-only corrections** (originals preserved) of what they said about IC01: two merge
conflicts in `frontend/index.html` (stylesheet-tag block and script-tag block; keep-both resolution), 16 IC01 frontend files without Dockerfile `COPY` lines
(an independent defect, which failed the Docker asset guard in a scratch integration), IC01's own navigator DOM (smaller overlap than reported), and IC01's HCG / timestamp-display
compatibility still to be verified. Nothing of IC01 was resolved or integrated.

Remaining open items: O-1's collision / unsupported-precision handling (before S5); O-3, O-4, O-5, O-10 (before S3); O-7 (before S4); O-8 (non-blocking).
Carried-forward acceptance items, **not performed and not recorded as done**: interactive owner UAT of the Table page, mockup comparison, the provisional 240 px minimum height,
Firefox and Safari compatibility, an actual Docker image build with asset HTTP verification, numerical-display UAT.

## 3. Shared sidebar architecture

Principle: **shared channel catalogue, shared hierarchy, shared visual conventions, independent page interaction state.**

### 3.1 What was found (symbols confirmed in the current `index.html`, not from historical line numbers)

`wwRenderWorkspaceRecordings` → `wwHcgRenderSidebarHtml(sources)` (built on `wwHcgBuildHierarchy`, `wwHcgGroupOpenHtml`) → `wwRenderSourceRecordingHtml` → `renderAnalogGroup` /
`renderDigitalGroup` → `renderChannelTable`, with `analogChannelNameCellHtml`, `analogChannelRowAttrs`, `digitalChannelRowAttrs` and `groupToggleButtonHtml`; interaction in
`setupChannelRowToggles`, `setupChannelSearch`, the Expand / Collapse handler, `wwSyncChannelBrowserDisplayState`. The tree was hard-wired to the Waveform page in **five presentation
points** (the recording badge, the Phase / Cur A / Cur B columns, PU reference status, digital cursor badges, and "active" meaning `ww.displayed` / `ww.digitalDisplayed`) and in **ids and
selectors** (`#channelsPanel`, `#channelGroups`, `#channelSearch*`, and every listener and CSS rule keyed on them).

### 3.2 Design

- **Rendering context** (`index.html`): `WW_SIDEBAR_CONTEXT_WAVEFORM` (frozen, the default) holds those five points as hooks (`recordingBadgeHtml`, `analogExtraColumns`, `puReference`,
  `cursorBadges`, `searchPhase`, plus `isActive` / `rowLabel`); `wwSidebarContext` is the current one; `wwSidebarRenderWithContext(context, render)` swaps it synchronously and restores it in
  `finally`, and refuses nesting. The existing renderer functions read their presentation points from `wwSidebarContext`; their signatures, calls, markup and ordering are otherwise unchanged. **Waveform and
  Event Reconstruction never opt in, so every existing caller renders exactly as before.** The context holds hooks only: no channel state, no second list.
- **Table sidebar** (`frontend/table-sidebar.js`, new classic script, loaded after `table-page.js`): the `WW_TSB_CONTEXT` rendering context (opt-in), a scoped renderer into `#wwTpSidebarHost`, and scoped
  interaction binding. It calls the **Waveform's own** `wwHcgRenderSidebarHtml(sources)` — there is no second hierarchy, naming rule, grouping rule, colour rule or timestamp interpretation.
- **Selection adapter** (the S2a/S2b seam): `isActive(kind, sourceId, channelName)`, `setActive(changes)` (one change per row click, a batch per group Show all / Hide all) and an optional `subscribe(listener)`.
  `wwTsbSetSelectionAdapter()` installs one (rejecting a malformed one, unsubscribing the previous one). The sidebar **stores no selection**: it draws what the adapter reports and always re-reads the adapter after a call (so an
  asynchronous or throwing adapter cannot leave a stale display). **In S2a the adapter is the null object** (nothing active, a click changes nothing); test adapters exist only in the browser specs.
- **Refresh path:** `wwRenderWorkspaceRecordings` calls a `typeof`-guarded `wwTsbOnRecordingsRendered(sources)` at its end and on its empty-workspace exit (three guarded calls including the reset path), so the Table sidebar renders from the same source list and the same already-fetched channel cache. It draws only while the Table page is showing (otherwise it
  remembers and draws on entry), and a failure there is caught and logged inside `wwTsbRenderSafely()` so it can never break the Waveform's refresh.
- **Event binding and ids:** the Table tree and its panel are re-created with each render and bound afresh (no accumulation); the one stable listener (Expand / Collapse all) is delegated on the host and bound once. Table ids are all `wwTp*`
  (`wwTpChannelsPanel`, `wwTpChannelSearch`, `wwTpChannelSearchCount`, `wwTpChannelGroups`, `wwTpChannelSearchEmpty`, `wwTpSidebarBackdrop`); the file never selects a Waveform id (static test). No duplicate document id is introduced (browser test).
- **Visual conventions:** the Waveform's hierarchy stylesheet rules were **extended, not copied**: each `#channelGroups …` / `#channelsPanel …` rule (22) gained the Table equivalent as an additional selector of the same rule (the original selector text and declarations are
  untouched), plus the few `#workspaceSidebar …` font rules. A static test requires every such rule to have its twin and forbids a Table-only rule.

### 3.3 Why a scoped context and not an explicit parameter

Existing static tests pin the exact signatures and bodies of the renderer functions (for example `function renderAnalogGroup(channels, source, timebase)`). An explicit extra parameter would have required editing those assertions
for a change that is avoidable; the scoped context changes only the presentation points and leaves **every existing test unmodified** (see section 7.2). The trade-off is a module-level variable read by the renderer; it is
swapped only synchronously, restored in `finally`, frozen, unreachable from Waveform code paths, and covered by tests (default, exception, nesting).

### 3.4 Known duplication (stated, not hidden)

The scoped search filter and expand-state capture / restore in `table-sidebar.js` mirror the Waveform's `setupChannelSearch` and `wwCaptureChannelTreeExpandState`, which are hard-wired to `#channelGroups` and pinned by existing tests. Migrating both pages to one root-scoped
implementation would edit those pinned functions and is deferred to a slice that may do so; it is recommended, not required.

## 4. Waveform preservation (D)

- **Golden comparison:** `browser-tests/golden/table-s2a-waveform-sidebar.s1.json` was captured **from the S1 commit `8e27c04`** (before any S2a code; verified twice for determinism) and the Waveform sidebar's `innerHTML` (source ids normalised) is compared byte for byte in three states — rendered, one row activated, searched.
  It covers the hierarchy, grouping, order, Phase / Cur A / Cur B columns, Reference and placement-offset badges, digital cursor badges, colour dots, labels, state classes and the search state. **Identical.**
- **Existing suites unchanged and passing:** the S0 baseline specs, the HCG specs, the signal-catalogue spec, the Event Reconstruction specs (including its drawer), and every backend static test that pins the renderer text — see section 7. **No existing test file was changed for the Waveform** (section 7.2 lists the two S1 assertions superseded by S2a's own scope).
- **Not touched:** `setupChannelRowToggles`, `setupChannelSearch`, `wwSyncChannelBrowserDisplayState`, the group toggle, the Expand / Collapse handler, `wwSourceSyncBadgeHtml`, `wwPuReferenceBadgeHtml`, the signal catalogue, the shared page switch (`hasSidebarDrawer` line), `shellSyncSidebarWidthForBreakpoint`.

## 5. Table-context rendering (E)

Evidence (fixture-based, two synthetic COMTRADE recordings; screenshots in `evidence/table-s2a/`): `table-context-sidebar.png` (Table) beside `waveform-sidebar-reference.png` (Waveform, same recordings).

| | Table context |
|---|---|
| Retained | hierarchy Event date > Substation > Recording > Voltage / Current / Digital; date and substation grouping; Trigger clock and full Trigger title; channel display names and units; colour dots (same colours as the Waveform); active / inactive styling; calibration-status badge; search; Expand all / Collapse all; Show all / Hide all; row click and Enter / Space activation conventions |
| Omitted (O-11) | Phase, Cur A, Cur B columns; Reference badge; placement-offset badge; PU reference status; digital cursor badges. Phase text no longer takes part in search (it is not shown) |
| Not introduced | checkboxes; a second list design; column headers of its own (the Channel label stays visually hidden, as in the Waveform) |

`[FACT]` The Waveform sidebar has **no timestamp-verification badge or control** on recording rows (it lives in Recording Details). "Retain the authoritative timestamp status" is satisfied by retaining what the sidebar shows: the Trigger clock, the Event-date grouping and the Trigger title from the shared `wwFormatSourceTimestamp`. No status element was added.
Tests assert the Table tree is **structurally equal** to the Waveform tree (dates, substations, recordings, trigger titles, groups, counts, channel names, text and colour) and that the omitted elements are absent.

## 6. Responsive sidebar (F)

- **Mechanism: the application's one (DEC-031), reused.** The shared CSS block gives `#workspaceRow` / `#wwErSidebar` an overlay drawer below 900 px; the Table page's equivalent rules are written for its own ids in `table-page.css` (selectors still all `#pageTable` / `#wwTp*`): `#pageTable { position: relative }`, `#wwTpSidebar` absolute, `translateX(-110%)`, `width: min(320px, 82vw)`, `z-index: 6`, the `.shell-sidebar-open` open state, the backdrop, the split handle hidden. S1's `display: none` below 900 px is removed.
- **Shared JS reused:** `shellSidebarDrawerRowEl()` now also resolves `pageTable` (one added line, in front of the unchanged Waveform / Event Reconstruction resolution), so the **Sources** button (`#shellSidebarToggleBtn`) and `shellSetSidebarDrawerOpen()` open the correct page's sidebar. The shared page-switch line `hasSidebarDrawer = page === "waveform" || page === "event-reconstruction"` is **unchanged**: `table-sidebar.js` observes `#pageTable`'s own `hidden` attribute (a microtask, after the switch has run) to show the button while the page is showing and to close the drawer when it is left.
- **Persisted desktop width:** cleared in drawer mode and restored on return to the wide layout (the same reasoning as the shared `shellSyncSidebarWidthForBreakpoint`); an open drawer is dropped when the viewport widens, so resizing cannot leave a stale overlay.
- **Tested both sides of the breakpoint** (real bounding boxes, transition-aware polling): 1280 and 901 px (column, no drawer, button hidden); 900, 899, 640 and 400 px (drawer closed → opens from Sources → backdrop closes it → selection unchanged); the button opens the shown page's sidebar across Table, Waveform and Event Reconstruction and a drawer never survives leaving its page; three resize cycles across the breakpoint with navigation in between; the S1 adaptive workspace (two tables) is unchanged with the drawer open or closed.
- **Known limitations:** the "Sources" button label and tooltip (`Toggle sources panel`) are shared and read "Sources" on the Table page, where it opens a channel list (left as is; a wording question for owner UAT, not a redesign). The drawer's off-screen sidebar remains in the tab order exactly as the Waveform's does. The 240 px minimum height and the layout in Firefox / Safari remain unverified.

## 7. Validation (G)

### 7.1 Commands and results

All commands were run in the S2a worktree (`.local-data/table-s2a`) with the main checkout's virtual environment (`PW_PYTHON` / `.venv\Scripts\python.exe`); the worktree has no environment of its own. A first static run with the system interpreter failed at collection (`No module named 'numpy'`): an environment slip, not a code result, and it was re-run correctly.

| # | Command (from `backend/` or `browser-tests/`) | Result |
|---|---|---|
| 1 | `pytest -p no:cacheprovider --tb=short -rfE` (**full backend suite**) | **17,515 passed, 411 skipped, 28 warnings, 0 failed** (52 min). Run before the last `table-sidebar.js` try/catch hardening, one extra static assertion and the documentation edits; row 2 re-covers every frontend-static test against the final tree |
| 2 | `pytest -p no:cacheprovider --tb=short -rfE tests/test_frontend_*.py tests/test_table_redesign_s0_baseline.py` (**final tree**) | **2,389 passed**, 7 warnings (pre-existing regex-escape warnings), 0 failed. Includes the S0 characterisation, the S1 shell tests, HCG, Waveform sidebar, signal catalogue, responsive drawer and the 10 new S2a static tests. **No existing backend test was edited** |
| 3 | `npx playwright test --reporter=list` (**full browser suite**, 1 worker) | **2,007 passed, 11 skipped, 10 failed** (2.5 h) — analysed in 7.3 |
| 4 | `npx playwright test table-s2a-shared-sidebar.spec.js table-s2a-waveform-golden.spec.js` (final spec) | **23 passed** (22 S2a + 1 golden) |
| 5 | `npx playwright test pu-voltage-base-side-retirement.spec.js ui_rec_001_recording_info.spec.js` | **18 passed** — the two non-S2a failures from row 3 did not reproduce in isolation |

### 7.2 Existing assertions superseded by S2a (the only edits to existing tests)

Two assertions in `browser-tests/table-page-shell.spec.js` (an S1 spec) described a state that S2a deliberately changes; both were adapted, and nothing else in an existing test was touched.

1. An unscoped `tr.channel-row--toggle[data-channel-name="V1"]` locator. The Table page now contains the same hierarchy rows, so the unscoped selector matches two elements (strict-mode violation). It is now scoped to `#channelGroups` (the Waveform tree), which is what the assertion always meant.
2. The "empty integration boundary" test asserted the S1 placeholder wording "not connected". The Table sidebar now renders the shared empty state ("No recordings loaded yet"); the test was renamed and asserts that text. The boundary it protects (no sample/table data is fetched) is unchanged and still asserted.

### 7.3 Baseline comparison of the full browser run

| Failure | Classification |
|---|---|
| `data-issues-estimate-fill` ×2, `data-issues-panel` ×2, `data-preparation-sticky-header`, `sampling-rate-format` (6) | **Known baseline**: each fails in its "Setup — upload a CSV" step (CSV upload path), documented in the S1 review; Table / sidebar code is not involved |
| `rms_waveform_toggle.spec.js:98` | **Known baseline** (documented in the S1 review) |
| `table-s2a-shared-sidebar.spec.js:412` (failure isolation) | **S2a test defect, fixed**: the Table render is intentionally deferred while its page is hidden, so the injected failure only fires when the page is opened; the test now opens it. Re-run: passes (row 4) |
| `pu-voltage-base-side-retirement.spec.js:92` and `ui_rec_001_recording_info.spec.js:142` | **Not on the documented baseline list. Did not reproduce** (row 5: 18/18 pass in isolation). Both exercise Recording Details / Per-Unit configuration (a stored-config readback and a "no extra request" counter), neither touches the sidebar. Classified as **intermittent, cause not proven**; they were **not** run against S1 `8e27c04`, so "pre-existing" is **not** claimed |

The browser result is therefore **not clean**: 10 failures in one full run, of which 7 are documented baseline, 1 was an S2a test defect now fixed, and 2 are unexplained intermittents that pass in isolation. Warnings: none from the browser run beyond the usual web-server request log. Skips: 11 (existing). The HCG / recording-details specs rewrite their evidence PNGs on every run; those regenerated files were restored with an explicit `git checkout -- <directory>` per evidence directory (no blanket restore).

### 7.4 Not performed (carried forward)

An actual Docker image build with HTTP asset verification (no Docker available in this environment; the static Dockerfile guard, which fails if `table-sidebar.js` lacked a `COPY`, passes); Firefox and WebKit/Safari (only Chromium is installed); interactive owner UAT; mockup comparison; the 240 px minimum-height acceptance; numerical-display UAT. No deployment was made for infrastructure verification.

## 8. Files changed (H)

| File | Change |
|---|---|
| `frontend/index.html` | Rendering-context block (`WW_SIDEBAR_CONTEXT_WAVEFORM`, `wwSidebarContext`, `wwSidebarRenderWithContext`); five presentation points in the shared renderer read from it; three `typeof`-guarded render hooks; `shellSidebarDrawerRowEl()` returns `#pageTable` on the Table page; backdrop element; `table-sidebar.js` script tag; 22 shared CSS rules gained `#wwTpChannelGroups` / `#wwTpChannelsPanel` twin selectors (original selector text preserved) and a few font / var rules gained `#wwTpSidebar`. (about 118 changed lines) |
| `frontend/table-sidebar.js` (new, 350 lines) | Table-context definition, selection-adapter seam with a null adapter, scoped render / search / expand-state / batch Show-Hide, Sources-button and drawer wiring |
| `frontend/table-page.css` | Table drawer rules at the 900 px breakpoint, backdrop; S1's "sidebar hidden below 900 px" rule removed |
| `frontend/Dockerfile` | One `COPY table-sidebar.js` line (and a comment) |
| `backend/tests/test_frontend_table_sidebar_s2a.py` (new) | 10 static contract tests |
| `browser-tests/table-s2a-shared-sidebar.spec.js` (new) | 22 browser tests |
| `browser-tests/table-s2a-waveform-golden.spec.js` (new), `browser-tests/golden/table-s2a-waveform-sidebar.s1.json` (new) | Byte-for-byte Waveform sidebar comparison; golden generated from S1 `8e27c04` (pre-S2a code) |
| `browser-tests/table-page-shell.spec.js` | Two superseded S1 assertions (7.2) |
| `docs/project-memory/` | This record; `DECISIONS.md` (DEC-221 Amendment 2); `TABLE_PAGE_DESIGN_SPECIFICATION.md`; `CURRENT_STATE.md`, `HANDOFF.md`, `MIGRATION_PLAN.md`; append-only corrections in the S0 and S1 records; `evidence/table-s2a/` (4 screenshots) |

`frontend/table-page.js` and every backend production file are **unchanged**.

## 9. Engineering integrity, scope compliance and final state

**Engineering integrity.** No engineering behaviour changed: no calculation, source data, timestamp authority or interpretation, time-group logic, CT/VT or Per-Unit logic, reference-selection logic, placement metadata, API contract or dependency was touched, and no backend production file is in the diff. The Waveform sidebar markup is byte-identical to S1's (golden). The Table sidebar's omissions are presentation only.

**Scope compliance.** Done: shared renderer context, selection-adapter interface (null in production), Table-context columns/controls, scoped container / event / DOM-lookup infrastructure, responsive Table sidebar, fixture-based verification. **Not done (S2b and later):** production Table channel-activation state, column activation, table creation, sample retrieval, data rendering, caches, synchronisation, calculated-channel retrieval. Fixture adapters exist only inside tests. No scope shift was needed. IC01 was only inspected; no merge, rebase, push or deployment.

**Known limitations (honest).** The Table search / expand-state logic mirrors the Waveform's pinned functions (existing static tests pin those bodies); folding both into one scoped implementation is deferred and listed for the owner. The two intermittents in 7.3 are unexplained. Docker, Firefox and Safari were not exercised.

**Final state.** `git fetch origin` repeated at the end: `origin/main` `930c782` (unchanged); IC01 tip `7f66c74` (unchanged); `table-s1` worktree clean at `8e27c04`; the primary checkout untouched. The work is committed locally on `feature/table-s2a-shared-sidebar-20261205` and **not pushed**. S2b is **not** started and awaits explicit owner approval.


## Follow-up (2026-12-05, written during Slice S2b) — the two unexplained full-run failures

Appended; nothing above is changed. The two failures section 7.3 left unexplained (`pu-voltage-base-side-retirement.spec.js:92`, `ui_rec_001_recording_info.spec.js:142`) were investigated against S1 and the final S2a commit: **10 isolated runs on each tree passed (90 / 90 tests each) and a
contiguous 57-file window on S2a (701 passed) and a 55-file window on S1 (679 passed) did not reproduce them.** They remain **unexplained and not classified as pre-existing**; no S2a mechanism was identified; residual risk is low. Exact commands and results: [TABLE_PAGE_REDESIGN_S2B_2026-12-05.md](TABLE_PAGE_REDESIGN_S2B_2026-12-05.md) section B.

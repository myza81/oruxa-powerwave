# Table Page Redesign — Slice S2b: Independent Channel Selection and Column Management

Date: 2026-12-05. Status: **implemented locally, awaiting owner review** (nothing pushed, merged or deployed). Authorised by the owner's S2b instruction of the same
date ([DEC-221 Amendment 3](DECISIONS.md#amendment-3-2026-12-05-slice-s2b--table-channel-selection-and-recording-tables)), which accepts the S2a completion report with conditions and authorises Table-specific channel selection, the recording-table
lifecycle and column management **only**. S3 and later slices are not authorised. Governing documents: [TABLE_PAGE_DESIGN_SPECIFICATION.md](TABLE_PAGE_DESIGN_SPECIFICATION.md),
[TABLE_PAGE_REDESIGN_S2A_2026-12-05.md](TABLE_PAGE_REDESIGN_S2A_2026-12-05.md), [TABLE_PAGE_REDESIGN_S1_2026-12-04.md](TABLE_PAGE_REDESIGN_S1_2026-12-04.md),
[TABLE_PAGE_REDESIGN_S0_2026-12-04.md](TABLE_PAGE_REDESIGN_S0_2026-12-04.md).

Labels follow [README.md](README.md): `[DECISION]` owner-approved, `[FACT]` verified, `[PROPOSAL]` not approved, `[OPEN]` unresolved.

## A. Repository readiness and baseline

| Item | State (verified 2026-12-05) |
|---|---|
| Stack | `main` `930c782` → S0 `1498380` → S1 `8e27c04` → S2a `54a972a` → **S2b** (this slice) |
| Branch / worktree | `feature/table-s2b-channel-selection-20261205`, `.local-data/table-s2b` (new, isolated), created from S2a `54a972a`; S2a worktree clean at `54a972a` |
| `origin/main` | `930c782`, unchanged after `git fetch origin` at the start and at the end; S0, S1, S2a and S2b are **local only** |
| IC01 (`integration/calculated-channels-ic01`) | tip `7f66c74`, unchanged, local only; its worktree and every other worktree were **not touched** |
| Concurrent development | no new branch or `origin/main` change touches the sidebar, the Table page or the signal catalogue |

## B. Preliminary S2a regression investigation

Question: the S2a full browser run (2,007 passed, 10 failed) had two failures not on the documented baseline, `pu-voltage-base-side-retirement.spec.js:92` and
`ui_rec_001_recording_info.spec.js:142`, which passed in isolation but had **not been compared against S1**.

| # | Command (from `browser-tests/`, `PW_PYTHON` = the main checkout's venv, one worker) | Tree | Result |
|---|---|---|---|
| 1 | `npx playwright test pu-voltage-base-side-retirement.spec.js ui_rec_001_recording_info.spec.js --repeat-each=5` | S1 `8e27c04` | **90 passed** (4.6 min) |
| 2 | the same | S2a `54a972a` | **90 passed** (4.2 min) |
| 3 | the **contiguous window** `pu-voltage-base-side-retirement` … `ui_rec_001_recording_info` (alphabetical run order; 57 files, including the two S2a specs that run between them), one backend for the whole window | S2a `54a972a` | **701 passed, 3 failed, 2 skipped** (28.2 min) |
| 4 | the same window (55 files; the S2a specs do not exist in S1) | S1 `8e27c04` | **679 passed, 2 failed, 2 skipped** (20.3 min) |

Failures in the windows: S2a — `recording_timestamp_badge_modal.spec.js:52` (the documented intermittent hover), `rms_waveform_toggle.spec.js:98` and the `sampling-rate-format` CSV set-up (both
documented baseline); S1 — `rms_waveform_toggle.spec.js:98` and the `sampling-rate-format` CSV set-up. **Neither unexplained test failed in either window or in any of the 20 isolated runs.**

`[FACT]` Static analysis: both specs exercise Recording Details only. The S2a code that could run on that page is (a) the three `typeof`-guarded `wwTsbOnRecordingsRendered(...)` hooks, which only
store the source list and draw the Table tree when `#pageTable` is visible; (b) the one extra `table-page` branch in `shellSidebarDrawerRowEl()`; (c) CSS twin selectors scoped to `#wwTp*`. None
of these changes a Recording Details request, render or state. Test-design observations (not changed here): `:92` reads the stored configuration right after observing the PUT **request**,
not its response, so it races by construction; `:142` asserts that no `measurement-side` request occurs during a fixed 1.2 s window after the first render, which a late response can break.

`[FACT]` Classification: **one unexplained occurrence in a 2.5-hour single-worker run; not reproduced in paired windows (S1 and S2a) nor in 20 isolated runs; no S2a mechanism identified; a timing race in
the tests is plausible but unproven.** It is **not** classified as pre-existing (it was not observed on S1 in a *full* run, which was not repeated), and it is not a demonstrated S2a regression.
Residual risk is low; no correction was made. The S2a failure-isolation test passes on the final S2a commit (the S2a spec, 22 tests plus the golden, passes in every run below).

**Shared renderer context (S2a `wwSidebarRenderWithContext`)** — verified again by `table-s2b-channel-selection.spec.js › shared renderer context` (browser) and the S2a static guards:
used synchronously (an `async` callback does not hold the context past the call); restored after an exception; nested use is refused with the outer context intact and then restored; during one
source refresh the Waveform tree is drawn in the Waveform context and the Table tree in the Table context, and the default is back afterwards. The Waveform golden comparison is unchanged and passes.

## C. Table selection-state architecture

Principle (unchanged): **shared channel catalogue, shared hierarchy, shared visual conventions, independent page interaction state.**

- `[FACT]` New **`frontend/table-selection.js`** — the page-local selection model, in memory only (no request, no storage, no persistence mechanism; a workspace reset clears it). State: `columns` (signal key → frozen
  descriptor, insertion order = activation order), `tables` (recording source id → ordered column keys), `listeners`, a sequence counter and a cache of the catalogue index.
- **Identity** is the shared signal catalogue's stable key (`raw:<analog|digital>:<sourceId>::<name>`, or `calculated:<id>`), never a displayed name, so two recordings with the same substation, trigger time and channel names stay
  distinct. A descriptor holds only identity (key, origin, signal type, source id, channel name, table id, sequence). **Name, unit and type are read from the catalogue and the shared naming authority every time they are drawn**
  (`wwTpSelColumnInfo`), so there is no second naming or unit authority and a rename or metadata update can never be stale.
- The Waveform selection is neither read nor written, and the Table never inherits it; a new Table page has no selected channels. Nothing is persisted.
- **Calculated channels** fit structurally: a catalogue entry with key `calculated:<id>` joins the table of its `referenceSourceId` (the recording it is grounded on) and is dropped by the catalogue's `removed` event. The Table sidebar offers no calculated-channel
  row (as in S2a) and **no calculated-channel data is retrieved** (S8).

## D. Sidebar selection-adapter implementation

`[FACT]` `WW_TPSEL_ADAPTER` implements the S2a contract (`isActive`, `setActive(changes)`, `subscribe`), and `table-workspace.js` installs it with `wwTsbSetSelectionAdapter()`; `table-sidebar.js` still starts from the null object, keeps no selection and its
state keys and ids are unchanged. A click is one batch; Show all / Hide all is one batch for the group. Active / inactive styling, labels ("Show/Hide <name> column"), no checkboxes and the Table-context omissions are unchanged.

`[FACT]` **Show all / Hide all convention, verified before implementing it** (not redefined for the Table): the group button acts on `wwChannelGroupRows(button)` — every row of that recording's quantity group, including rows currently hidden by a search filter — and is
"Hide all" only when every one of those rows is active. The Waveform behaves this way today and so does the Table (a browser test compares the two row sets through the Waveform's own helper).
`[OPEN]` (low priority, owner): whether Show all should respect an active search filter. It would change the Waveform too, so it was not changed.

`[FACT]` **Defect found and closed in the Table sidebar (a gap from S2a):** the shared rename / colour refresh `wwRefreshChannelSidebarRow` looks the row up in the whole document and so only ever reaches the Waveform's row; since S2a the same rows exist in the Table
tree. The Table now redraws its own row's name cell (in the Table context, from the catalogue's full channel definition) on the catalogue's `presentation` event, and the column header follows. The shared function is untouched.

## E. Recording table and column lifecycle

`[FACT]` One table per **recording** with at least one active channel, keyed by the recording's source id. The first activation creates the container; further activations append a column (activation order); a deactivation removes the column; the last removal removes the table; a
reactivation recreates it; duplicate activations change nothing; a channel the catalogue does not know cannot be selected. Catalogue events: `removed` drops the columns (and the table with its last column), `reset` clears everything, `updated` / `presentation` redraw headers, and any column whose channel the catalogue no longer holds is
dropped whatever the event said.

`[FACT]` Each table has a structural **Timestamp** column (never tied to a channel), a caption (substation · event date · trigger clock, plus the file name where the sidebar shows one), a channel count, and one header per column (display name and unit; type and source in the tooltip). Tables are listed in
**the sidebar's own recording order** (the shared `wwHcgBuildHierarchy`), whatever order they were activated in, so a table keeps its place when removed and recreated. `[PROPOSAL]` (implementation choice, owner may change) the owner specified column order but not table order.

`[FACT]` **Structure only.** The table body is empty by construction and an explicit note above the grid says that sample values are not shown in this preview yet; no request is made and nothing is fabricated (tested). No interaction is attached to a table (no handler, no id).

## F. Adaptive layout integration

`[FACT]` No layout code changed: the S1 layout counts `section.ww-tp-table` children of `#wwTpWorkspace`, and `table-workspace.js` creates and removes exactly one such container per displayed recording (only containers it created, marked `data-ww-tp-managed`, are touched). Measured in the browser through
0 → 1 → 2 → 3 → 2 → 1 → 0 recordings: empty state; one table = the workspace's content height; two = equal halves minus the gap with no outer scroll; three = half each (≥ 240 px) with the **outer** container scrolling while the toolbar and the sidebar do not move; a 560 px-high window keeps both tables at the
240 px minimum and scrolls the workspace; a wide table scrolls sideways **inside its own container** and not the workspace or another table. The count follows displayed tables, not uploaded recordings or selected channels.
`[FACT]` A defect found by this test and fixed during development: the explanatory note was first a table row and its unwrapped width stretched every table horizontally; it now sits above the grid.

## G. Responsive behaviour

`[FACT]` The S2a drawer is unchanged. Tested: desktop selection beside the workspace; selection through the Sources drawer at 899, 640 and 400 px; closing the drawer keeps the selection and the tables and the reopened drawer shows the same state; repeated resizing across the 900 px breakpoint (899/1280/640/901/400/1280) preserves the model, every
table and the sidebar; the Sources button belongs to the page shown (Waveform and Event Reconstruction drawers never open the Table's or change its selection); no duplicate id; one click is one change after repeated navigation (no stacked handler, no listener pile-up).

## H. Regression and acceptance tests

All commands were run in the S2b worktree (`.local-data/table-s2b`) with the main checkout's virtual environment (`PW_PYTHON` / `.venv\Scripts\python.exe`); `browser-tests/node_modules` is a junction to the S1 worktree's. Browser runs are one worker, sequential, on ports 8000 / 8101.

### H.1 Commands and results

| # | Command | Result |
|---|---|---|
| 1 | `pytest -p no:cacheprovider --tb=short -rfE` from `backend/` (**full backend suite**, final implementation tree) | **17,524 passed, 411 skipped, 28 warnings, 0 failed** (20.8 min). S2a's run was 17,515: +7 are the new S2b static tests; the other +2 are most likely S2a static tests added after S2a's full run (S2a's static subset grew from 2,379 to 2,389) — an inference, not separately verified |
| 2 | `npx playwright test table-s2b-channel-selection.spec.js` (new spec) | **31 passed, 1 skipped** (the evidence test runs only with `TABLE_S2B_EVIDENCE_DIR`); first run had 4 failures, all test or CSS defects fixed during development (H.3); `--repeat-each=3`: **93 passed, 3 skipped** |
| 3 | `npx playwright test table-s2a-shared-sidebar table-s2a-waveform-golden table-page-shell table-redesign-s0-baseline signal_catalogue source-removal-context-lifecycle event-reconstruction hierarchical-channel-grouping hierarchical-channel-grouping-uat01` | **97 passed** (S2a sidebar, **Waveform golden**, S1 shell, S0 characterisation, signal catalogue, HCG, responsive drawer, Event Reconstruction) |
| 4 | `npx playwright test` (**full browser suite**, final tree, one worker) | **2,038 passed, 12 skipped, 10 failed** (2.3 h) — analysed in H.2 |
| 5 | `npx playwright test calculated-current-manual-pu nf2_recording_details_nominal_frequency --repeat-each=3` on S2b / on S1 `8e27c04` | S2b: **156 passed, 3 failed** (`nf2:172` ×2, `nf2:196` ×1); S1: **158 passed, 1 failed** (`nf2:172` ×1). `calculated-current-manual-pu:205` passed 3 / 3 on both |

Static contract tests (`test_frontend_table_selection_s2b.py` 7, `test_frontend_table_sidebar_s2a.py` 10, `test_frontend_table_page_shell.py` 9) are inside row 1 and were also run alone (26 passed). The Docker asset guard (`test_frontend_table_page_shell.py`) passes with both new assets copied. Existing S0, S1 and S2a regression protections are intact; the **one** adapted existing test is described in J.

### H.2 The full browser run, classified

| Failure | Classification |
|---|---|
| `data-issues-estimate-fill` ×2, `data-issues-panel` ×2, `data-preparation-sticky-header`, `sampling-rate-format` (6) | **Confirmed baseline**: each fails in its CSV-upload set-up step; documented in the S1 review's baseline, and `sampling-rate-format` (the one inside them) also failed in both the S1 and S2a windows |
| `rms_waveform_toggle.spec.js:98` | **Confirmed baseline** (fails identically on S1 and S2a) |
| `nf2_recording_details_nominal_frequency.spec.js:172` | **Intermittent, supported by comparative evidence**: also fails on S1 `8e27c04` (1 of 3 isolated runs) which has no S2a / S2b code. Mechanism visible in the test: `seed()` reads the recording list immediately after navigation, before it has loaded, then expects `known + 1` after the upload (observed 3 where 1 was expected). S2b: 2 of 3 |
| `nf2_recording_details_nominal_frequency.spec.js:196` | **Same helper, same signature** (observed 2 where 1 was expected); failed 1 of 3 isolated runs on S2b and 0 of 3 on S1. Samples of 3 do not separate the trees; no S2b mechanism exists (Recording Details only; the S2b code that runs there is one synchronous, cheap list notification). **Not proven pre-existing for this test** |
| `calculated-current-manual-pu.spec.js:205` | **Unexplained**: one `-Infinity` where a maximum was expected in a Waveform calculated-current assertion; passed 3 / 3 in isolation on S2b and on S1; did not appear in the S2a full run; no Table code runs in it. Not classified as pre-existing |

The browser result is therefore **not clean**: 10 failures, of which 7 are confirmed baseline, 1 is intermittent with comparative evidence, 1 shares that helper without direct evidence, and 1 is unexplained and did not reproduce. **No failure involves a Table surface, the shared sidebar renderer or the Waveform golden**, and all 31 S2b tests passed in the full run. A repeat of the full S1 and S2b runs, which would settle `:196` and `calculated-current-manual-pu:205`, was not made (about 2.5 h each; the bounded investigation was preferred). Residual risk is low.

### H.3 Defects found by this slice's own tests (corrected during development, not regressions)

- **CSS**: the "not shown yet" note was first a table row; its unwrapped width stretched every table horizontally (found by the per-table scrolling test). It now sits above the grid, so the body is empty.
- **Test defects**: wrong expected column order in one test; a group button counted as a row (it carries `aria-pressed`); a click on Expand all in a closed drawer; an evidence step that needed the Waveform tree expanded.
- **S2a gap closed**: the Table sidebar did not follow a channel rename (D).

### H.4 Not performed (carried forward)

An actual Docker image build with HTTP asset verification (no Docker available; the static guard passes), Firefox and WebKit (Chromium only), interactive owner UAT, the mockup comparison, the 240 px minimum as an owner acceptance, numerical-display UAT. No deployment was made.

## I. Visual evidence

Real application, written by `TABLE_S2B_EVIDENCE_DIR=... npx playwright test table-s2b-channel-selection.spec.js` into [evidence/table-s2b/](evidence/table-s2b/) (no separately maintained mockup): `00-empty-selection.png` (empty), `01-one-recording.png`,
`02-two-recordings.png`, `03-three-recordings.png` (the third table is below the outer scroll), `04-activated-two-channels.png` and `05-one-channel-after-deactivation.png` (activation / deactivation), `06-drawer-open-640.png` (responsive drawer),
`07-waveform-own-selection.png` and `08-table-selection-unchanged-by-waveform.png` (Table / Waveform independence). The tables show structure only (timestamp column, channel headers, the "not shown yet" note); **sample rendering is S3**.

## J. Files changed

| File | Change |
|---|---|
| `frontend/table-selection.js` (new) | selection model, catalogue-event handling, `WW_TPSEL_ADAPTER` |
| `frontend/table-workspace.js` (new) | per-recording table containers, headers, adapter installation |
| `frontend/table-sidebar.js` | additive only: `wwTsbGetSources`, `wwTsbSubscribeSources`, `wwTsbRefreshChannelRow`, comments |
| `frontend/table-page.css` | table structure rules under `.ww-tp-*` names |
| `frontend/index.html` | two script tags after `table-sidebar.js` (nothing else) |
| `frontend/Dockerfile` | two `COPY` lines |
| `backend/tests/test_frontend_table_selection_s2b.py` (new) | 7 static contract tests |
| `browser-tests/table-s2b-channel-selection.spec.js` (new) | 32 browser tests (31 plus one evidence test that runs only with `TABLE_S2B_EVIDENCE_DIR`) |
| `browser-tests/table-s2a-shared-sidebar.spec.js` | **one** assertion adapted (below) |
| `docs/project-memory/` | this record, DEC-221 Amendment 3, the specification, `CURRENT_STATE`, `HANDOFF`, `MIGRATION_PLAN`, an append-only follow-up in the S2a record, `evidence/table-s2b/` |

`frontend/table-page.js` (S1), the shared renderer, the Waveform sidebar and every backend production file are **unchanged**.
**Existing test adapted (the only one):** the S2a test "a Table-side selection goes only to the adapter" asserted that the *production default* adapter is the null object (a click changes nothing). S2b deliberately replaces that default, so the test now installs the null object explicitly
(`wwTsbSetSelectionAdapter(null)`) and keeps asserting the same contract. S2a's static test that the sidebar *starts from* the null object is unchanged and passes.

## K. Engineering integrity and scope compliance

**Integrity.** No calculation, source data, timestamp authority or interpretation, time-group logic, CT/VT or Per-Unit logic, reference selection, placement metadata, API contract, backend production file or dependency changed. The Waveform sidebar markup is byte-identical to S1's (the S2a golden comparison passes). No sample is
retrieved, fabricated or cached; nothing is persisted.

**Scope.** Done: Table selection state, adapter, recording-table lifecycle, structural columns, layout integration, responsive verification, tests and evidence. **Not done (out of scope):** sample retrieval, data services, virtualised rows, timestamp-coincidence, synchronised tables, time filtering, Go to Time, export, numerical formatting, calculated-channel
retrieval, column resizing / reordering, copying, consolidation of search / expansion logic, broad refactoring. The toolbar controls stay disabled; the legacy Table sub-view is untouched; the feature gate is unchanged. IC01 was not touched.

**Bounded technical debt (owner decision, recorded).** The Table's search and expansion-state logic duplicates the Waveform's (the Waveform's functions are pinned by existing static tests). It is **not** consolidated in S2b. Page-specific state — search input, expansion, active selection, sidebar interaction — stays independent; any later
consolidation of genuinely common algorithms must not introduce shared mutable interaction state between pages.

**Limitations (honest).** Docker, Firefox and WebKit are not available here and were not exercised (the static Dockerfile guard passes for both new assets). Interactive owner UAT, the mockup comparison, the 240 px minimum, numerical-display UAT and cross-browser checks are carried forward and **not** performed.

## L. Remaining decisions and prerequisites for S3

Carried forward, unchanged and **not approved**: **O-3** (invalid / non-finite value representation), **O-4** (numerical display UAT), **O-5** (timestamp text representation), **O-10** (performance targets) — all before the applicable S3 work; **O-7** before S4; **O-1**'s collision and unsupported-precision handling before S5; the remaining specification items at their gates.
Also for the owner: the table-order choice (E), the Show all / search-filter question (D), and the two unexplained S2a-run failures (B, residual risk low). Prerequisites for S3: explicit owner authorisation and the O-3 / O-4 / O-5 / O-10 decisions.

## M. Verdict

**COMPLETE WITH CONDITIONS.**

Complete: Table-specific channel selection, the recording-table lifecycle, structural column management, the selection-driven adaptive layout, responsive and page-isolation behaviour, tests, evidence and governance, with every Table surface passing in the full run and all S0 / S1 / S2a protections (including the Waveform golden) intact.

Conditions: (1) the full browser result is not clean — seven confirmed-baseline failures, one comparatively-supported intermittent, one same-helper failure without direct evidence and one unexplained, non-reproducing failure (H.2), plus the two S2a-run failures still unexplained (B); (2) the carried-forward acceptance items (H.4) are not performed; (3) tables show structure only, by design — the data service, rows and virtualisation are S3; (4) the table-order choice and the Show all / search-filter question await the owner (E, D).

**Prerequisites for S3:** explicit owner authorisation; the O-3, O-4, O-5 and O-10 decisions; owner review of this slice.

# D3-UAT-001 — the way into Data Preparation (record, 2026-12-19)

Status: **Implemented locally on `fix/d3-uat-001-prep-entry-20261219`; verified locally; NOT pushed, NOT deployed.** DEV still runs `b978a93b` (Stage B) without this correction. Awaiting independent review and owner UAT. Decision: DEC-228.

Written for the project owner and the independent reviewer.

## 1. The finding

Owner UAT on DEV `b978a93b`: a CSV upload succeeds, but nothing lets the owner open the file for preparation. Recording Details says "No recordings yet" and Event Reconstruction shows Records (0).

## 2. Confirmed root cause (pre-existing, not a D3 regression)

* UX-3 (`95554b01`, 2026-11-20) retired the Recording Events table. Its row click was the only caller of `openDataPreparationWorkspace()`; nothing else rendered `preparation-sources` (and `preparationSourceAsRecordingRow()` had no caller). The server accepted the file (`201`, status `needs_preparation`); the page fetched it and showed it nowhere.
* Reproduced on live DEV with real clicks (fresh workspaces; CSV with an index, CSV with a time column, Excel) and identically on the pre-D3 baseline `a964f1fe` run in an isolated local copy. A COMTRADE control lists normally. D3's frontend diff does not touch the list or open path. Already recorded as `BACKLOG_CSV_EXCEL_PREPARATION_ROWS_IN_RECORDING_DETAILS_2026-11-25.md`.
* The Data Preparation page itself works: once opened, header → data region → roles → quantity and unit → Sample Number / Index → Save Time Axis → Go to Powerwave all succeeded on DEV (300 samples).
* **Why nothing caught it:** every existing test opened the page with `page.evaluate(openDataPreparationWorkspace)`, and the Stage B smoke did the same. Corrections are in `D3_STAGE_B_DEV_DEPLOYMENT_2026-12-19.md` and `D3_OWNER_UAT_GUIDE_2026-12-19.md`.

## 3. Owner-approved design (DEC-228)

1. Upload & Prepare (CSV and Excel) opens Data Preparation for the exact `source_id` the server returned. COMTRADE and BEN uploads are unchanged.
2. Recording Details: a collapsible **Needs preparation** section inside the existing Recordings panel, outside the event-date/substation hierarchy, present only when something is pending; part of search and Expand all / Collapse all; independent entries by `source_id`.
3. A pending file selected: Recording Info shows only real facts (file, format, size, upload time, status); **Prepare Data** replaces Analyze Waveform; **Remove** uses the existing preparation removal; the groups panel says "Complete data preparation to view groups."; no group discovery, no stale groups, no group tab.
4. Lifecycle: leave, navigate, return, reload and resume; remove; after Go to Powerwave the pending entry disappears and the recording joins the hierarchy without a reload; a failed open after a successful upload keeps the file reachable.

## 4. Implementation (commit list in section 9; `frontend/index.html` only for production)

| Area | Change |
|---|---|
| State | `wwRdState.pendingSources` and `selectedPendingId`. A pending file is never in `wwRdState.sources` and never in `selectedSourceId`, so nothing that expects a converted recording (PU banner, side/NF state, group fetch, Waveform, Analysis, Compliance, Table, Event Reconstruction) can see it. |
| Refresh | `refreshAllSourceViews()` fills the pending list from the preparation-source list it already fetched (no extra request), drops anything already a recording, clears a selection that is no longer pending, and re-renders Recording Details when either list changed. |
| List | `wwRdPendingSectionHtml()` renders a normal hierarchy `<details>` (same classes and `data-expand-key` as the date/substation groups), so search, Expand all / Collapse all and the engineer's open/closed choice need no new code. Rows reuse `.ww-rd-recording-item` (so the existing remove button, focus and selection styling apply) with `data-pending="true"`, `data-source-id` and `data-source-kind`. The delegated click/keydown handlers branch on `data-pending` first. |
| Panels | `wwRdRenderPendingDetails()`; `wwRdRenderGroups()` shows the one plain sentence; a hidden-rule (`:is(...)[hidden]`) is the only new CSS. Prepare Data is its own button (Analyze Waveform keeps its markup, label and icon). |
| Upload | CSV and Excel upload tails list the new file from the 201 answer (so it is reachable even if the refresh fails), refresh, close the dialog and call `wwRdOpenPreparation(body.source_id)`. The existing `uploadModalSubmitting` guard and disabled button prevent a duplicate; a repeated click was tested. |
| Failure to open | `openDataPreparationWorkspace()` now returns whether it opened; on failure `wwRdOpenPreparation()` returns to Recording Details with the file selected and one plain message; Prepare Data retries. |

**Two more UX-3 leftovers, fixed because the new workflow depends on them (stated explicitly for review):**

* The Data Preparation **Cancel** button called `shellSetCurrentPage("recordings")`. That page no longer exists, so Cancel did nothing. It now returns to Recording Details with the file selected (saved work stays with the file). The label is unchanged.
* The remove confirmation sent only `sourceKind === "csv"` to the preparation DELETE; an Excel file would have gone to the COMTRADE `DELETE /sources/{id}` (404, "Could not remove"). CSV and Excel both use the preparation path now, with a visible message when removal fails.

**Conversion creates a new `source_id`** and releases the prepared file (`preparation_conversion_service`), so the file leaves the pending list and the recording is a new identity (verified in the code and by the tests). `renderRecordingsTable()` (dead since UX-3) is deliberately **not** restored or deleted: static tests pin its source.

Not changed: backend, API, timing mathematics, native index ingestion, coordinate precision, Waveform rendering or index-gap drawing, capability rules, the feature gate, Event Reconstruction, D3-S4, the Measurement Group discovery defect.

## 5. Verification

Result categories are kept apart on purpose: **uninterrupted**, **interrupted but valid**, **interrupted and invalid (not counted)**, **focused re-runs**, and **historical baseline failures**. Raw logs are kept locally outside Git (they hold local paths).

### 5.1 Fail-before (production code of `0025ace2`, tests of `c5f200c6`)

| Run | Result |
|---|---|
| `prep-entry-ui.spec.js`, default configuration | 12 failed, 1 passed (the COMTRADE control). Every failure is at the first step a person takes after Upload & Prepare. |
| `d3-s3-prep-entry.spec.js`, native-index gate open | 7 failed (1 gate-closed case skipped) |
| `d3-s3-prep-entry.spec.js`, gate closed | 1 failed (7 gate-open cases skipped) |

### 5.2 New coverage on the final production code (`8134064c`; the last production change)

All by clicking only: no `page.evaluate` to open a page, no API-configured preparation, no injected state. The one network fault injection is the single preparation-source GET in the two failed-open cases.

| Step | Engine | Gate | Result |
|---|---|---|---|
| `prep-entry-ui` (13) + `d3-s3-prep-entry` gate-closed case (1) | Chromium | closed | 14 passed, 0 failed |
| the whole `d3-s3-*` family (includes `d3-s3-prep-entry`'s 7) | Chromium | open | 40 passed, 0 failed |
| `prep-entry-ui` + `d3-s3-prep-entry` gate-closed case | Firefox, WebKit | closed | 28 passed (14 each), 0 failed |
| `d3-s3-prep-entry` (7) | Firefox, WebKit | open | 14 passed (7 each), 0 failed |

Earlier, on `39644ce0`, before the last two test-only commits: `prep-entry-ui` 13/13 twice, `d3-s3-prep-entry` 7/7 (gate open) and 1/1 (gate closed). Playwright's WebKit is an engine build, not Safari.

The 16 requested areas are covered as follows: 1 native index CSV and Excel (d3_01, d3_03); 2 explicit Row order CSV and Excel (d3_02, d3_04); 3 known-interval CSV and Excel (generated fixtures); 4 single-sample and all-equal index (d3_05, d3_06); 5 backward-index refusal and Row order recovery (d3_07); 6 several pending files; 7 duplicate file names with distinct identities; 8 leave, return, resume; 9 page reload; 10 removal of a pending CSV and of an Excel file; 11 search and Expand all / Collapse all; 12 pending to converted without a duplicate; 13 switching between pending and converted without stale groups or actions; 14 failed opening after a successful upload (request fails; server refuses); 15 COMTRADE upload unchanged (BEN: see 5.6); 16 gate closed and gate open.

### 5.3 The existing browser suite, Chromium, default configuration (gate closed)

| Kind | Scope | Code tested | Result |
|---|---|---|---|
| **Uninterrupted** | tests 1 to about 1,540 (alphabetical, up to `reference_envelope_editor`) | `39644ce0` + `2369ebbb` | 1,473 passed, 5 failed (classified in 5.4) |
| **Interrupted, valid part** | the next specs up to `table-page-shell` (tests 1 to 358 of that run) | `3b6941f8`-equivalent | all passed except 2 failures (5.4) |
| **Interrupted, INVALID, not counted** | tests 359 onward of that run: the servers died when the session ended; every one fails in 0 ms | n/a | discarded; replaced by the next row |
| **Tail re-run, uninterrupted, complete** | every spec from `table-page-shell` onward, four chunks | final production code (`8134064c`) | 690 passed, 48 skipped, 3 failed (5.4). Per chunk: 226 passed/28 skipped/1 failed; 98/16/0; 177/0/1; 189/4/1 |
| Partial chunk handed over | one chunk stopped by me at 41 passed, 0 failed so the other session could use the ports | n/a | superseded by the complete tail re-run |

Not every pre-existing spec ran on the exact final tip: the first two rows ran on earlier tips. The commits after them change two test files and delete two lines in the pending-file selection (`8134064c`); the affected behaviour is covered by the 5.2 runs on the final tip and by the static frontend suite.

### 5.4 Failures, classified

| Test | Class | Evidence |
|---|---|---|
| `compliance.spec.js:16` | **historical baseline** | fails identically on the pre-correction frontend |
| `rms_waveform_toggle.spec.js:98` | **historical baseline** | fails identically on the pre-correction frontend (expects an `inset` box-shadow cue) |
| `data-issues-estimate-fill` (2), `data-preparation-sticky-header` (1), `data-issues-panel` (2) | fixed by the setup-only adaptation | failed before and after the correction because their setup looked for a list row that cannot exist; pass after |
| `sampling-rate-format` | fixed by migrating the assertion | passes twice; fails on the pre-correction code at the upload step |
| `nf2_recording_details_nominal_frequency.spec.js:196`, `rd1-ux3.spec.js:172` | flake | pass alone on both frontends (the run also shows a 9.8 h duration: the machine was suspended) |
| `table-s4-lifecycle.spec.js:331` | flake | passes alone on the corrected frontend; did not recur |
| `table-s7-selection.spec.js:142` | **intermittent on both frontends** | interleaved A/B, same ports, clean copies of each frontend, 5 rounds: corrected 1 of 5 failed, pre-correction 2 of 5 failed. A keyboard-selection test of the Table page, which this change does not touch. |
| `waveform-legend-visibility.spec.js:9` (Grouped and Custom variants) | **intermittent on both frontends** | interleaved A/B, 3 rounds of both variants: corrected 1 of 6 failed, pre-correction 2 of 6 failed |

**Evidence that was invalid and is NOT used** (logs kept, labelled): (1) three focused re-runs on the pre-correction frontend made after the screenshot session, because that frontend copy still pointed its API at the private screenshot port; (2) an A/B on private ports 8240/8241, where both frontends failed every run (5 of 5 and 6 of 6), because these older specs expect the API on port 8000. The valid A/B above was repeated on the canonical ports with freshly extracted copies of each frontend. The earlier pre-correction comparisons (the five-failure check, the backlog tests, `rms_waveform_toggle:98`, the `sampling-rate-format` sanity run) were made before that copy was altered and stand.

Only the two historical baseline failures are failures that persist unchanged; they are recorded separately and were not touched.

### 5.5 Backend

| Run | Result |
|---|---|
| Full backend suite, run 1, tip `32ba8b4c` (36 min) | 20,496 collected: **1 failed**, 19,987 passed, 508 skipped. The failure was a **genuine regression of this change**: `test_frontend_nf2_release_gate` pins exactly three `wwRdNfInvalidate` hooks outside the nominal-frequency block and the pending-file selection had added a fourth. Fixed in `8134064c` (the call is not needed). |
| After the fix: all `tests/test_frontend_*.py` plus `test_user_facing_copy.py` | 2,513 passed |
| Final full backend run on the final tip | **Final full backend run on the final production code (tip `8134064c`, with the docs commit): 20,496 collected, 19,988 passed, 508 skipped, 0 failed** (exit 0; 76 min, run while another session's tests loaded the machine). |

No backend file changed in this branch.

### 5.6 Other checks

* **BEN:** the owner's BEN recordings are private (DEC-222) and were not used; the BEN upload path is unchanged code, and the existing BEN specs ran in the full browser runs above.
* **Static pins:** the selector text rules, `renderRecordingsTable()`'s pinned source and the `openDataPreparationWorkspace()` body pins all hold.
* **Syntax:** every inline script of `frontend/index.html` passes `node --check`.
* **Confidentiality (DEC-222):** `scripts/publication_confidentiality_scan.py --range a964f1fe..HEAD --baseline a964f1fe` with the private 922-term deny-list (fingerprint verified, never printed) on the final docs tip: **0 findings**, 27 commits, one reviewed historical allowance applied (unchanged), 15 distinct private terms already public in the baseline (not findings), scanner and allowances unmodified, self-test passes. Binaries in the correction range, reviewed for provenance: one generated workbook (creator `openpyxl`, no personal metadata) and five screenshots of synthetic data (no embedded metadata chunks, no user or path strings).
* **Screenshots** (`docs/project-memory/evidence/d3-uat-001/`, synthetic data): before (no entry, light and dark), after (Data Preparation opens; Needs preparation with a file selected, light and dark).

## 6. Remaining limitations and observations

* **Two historical baseline failures, unrelated to this correction and unchanged by it** (each fails identically on the frontend before the correction, run alone on both): `compliance.spec.js:16` (the main-sidebar label list) and `rms_waveform_toggle.spec.js:98` (an expected `inset` box-shadow cue). Recorded separately here; neither was touched.
* **Existing tests changed (7), for the owner and the independent reviewer to accept or reject.** Six had the old "upload, find the file's row in Recording Details, open it with `page.evaluate`" setup, which cannot exist now that Upload & Prepare opens Data Preparation itself (`data-issues-estimate-fill` ×2, `data-preparation-sticky-header`, `data-issues-panel` ×2 and the first step of `sampling-rate-format`): only that setup block was replaced, no assertion touched. The seventh change migrates the retired-table-cell assertion of `sampling-rate-format` to the current Recording Details row with the same strictness (exact `0.01667 Hz`, no floating-point tail, at most five decimals), plus its `.last()` row selection that no longer meant "newest". Each is its own commit.
* **Unchanged Cancel label.** Cancel leaves Data Preparation with the saved work kept (header, region, roles, quantities, units are saved as each is set). A time format chosen but not yet saved with Save Time Axis is not saved; that is the existing preparation behaviour and no new prompt was added.
* **A pre-existing timing quirk was found, not fixed:** the preparation page re-reads the issues and time-axis state a moment after the network looks idle and a time format or field entered in that window is cleared. A person never hits it; the test helper waits it out (`support/prep_entry_ui.js`).
* **Measurement Groups after Go to Powerwave** can still be empty (backend post-conversion discovery uses the preparation id; the existing known defect, out of scope).
* `renderRecordingsTable()` and `preparationSourceAsRecordingRow()` remain in the source (dead since UX-3) because static tests pin the former's source; removal is a separate, unauthorised clean-up.
* **Not exercised:** the narrow-viewport (at most 692 px) panel flow was written but has no browser test; the live DEV deployment (it still runs `b978a93b`, without this correction).

## 7. Parallel work (IC03)

Read-only comparisons (trial merges with no worktree or ref change); the other worktrees, branches and the IC03 runtime were not touched.

* **IC03 branch `integration/calculated-channels-ic03` (`95a16589`)**: the same two conflict regions in `frontend/index.html` (the stylesheet and script include lists: Table-page assets against Calculated Channels assets) appear with and without this correction, so the correction adds none. The other changes merge automatically. IC03 adds a navigation guard inside `shellSetCurrentPage()` (it can refuse to leave a Calculated Channels page with an unresolved draft); this correction only calls that function (from Recording Details or Data Preparation), so the guard does not apply to it, and if it ever refused, the file would simply stay listed under Needs preparation.
* **Current Calculated Channels line `integration/calculated-channels-2g-on-d3-gate-20261219` (`50e60ef1`, contains `b978a93b`)**: `frontend/index.html` merges with **0 conflicts**; the only conflict is the end of `DECISIONS.md` (DEC-228 here against that branch's entry). Renumber or reorder at integration.
* None of IC03's `calculated-channels-*.js` files use `wwRdState`, `selectedSourceId`, the preparation-source list, `refreshAllSourceViews`, `openDataPreparationWorkspace` or `shellSetCurrentPage`. This correction does not change any sidebar, hierarchy or Calculated Channels code (0 touched lines).
* **Not done and recommended before any integration:** run `prep-entry-ui.spec.js` and `d3-s3-prep-entry.spec.js` on the merged tree. Standalone D3 acceptance does not depend on IC03 or 2G.

## 8. Authorisation boundaries kept

No push, no DEV or production deployment, no feature-gate change, no merge to `main`, no IC03 integration, no D3-S4 or Event Reconstruction work. DEV still runs `b978a93b`; the IC03 runtime (31700/31701), branch and worktree were not touched.

## 9. Commits and review range

Review range for the independent review: **`0025ace2..HEAD`** on branch `fix/d3-uat-001-prep-entry-20261219` (worktree `.local-data/d3-s1`). Production change: `frontend/index.html` only.

| Commit | What |
|---|---|
| `c5f200c6` | UI-only specs and fixtures: fail on the unfixed code (the failing-first evidence) |
| `39644ce0` | the correction (`frontend/index.html`) and the test-helper refinements |
| `2369ebbb` | setup-only adaptation of the four backlog tests |
| `3b6941f8` | the same setup-only adaptation for the two `data-issues-panel` tests |
| `0c7ad08c` | `sampling-rate-format`: assertion migrated to the current Recording Details row, intent and strictness unchanged |
| `8134064c` | removes the fourth nominal-frequency invalidation hook (genuine regression found by the full backend run) |
| tip | documentation: this record, DEC-228, the corrected owner UAT guide and Stage B record, the screenshots |

Points for the reviewer:

* **Local backup of the earlier ordering:** branch `backup/d3-uat-001-before-squash-20261226` (a local work-in-progress docs commit sat mid-history; the non-docs tree is byte-identical to it). Delete it after acceptance.
* **This branch does not contain `b978a93b`.** DEV runs `b978a93b`: Stage A plus one commit on `uat/dev-d3-gate-20261219` that sets `INDEX_RECORDING_INGESTION_ENABLED` in `compose.dev.yaml` (4 lines, and its guard test). A future DEV deploy of this correction must be built on that overlay (or carry it) so the gate stays open on DEV; otherwise the native-index UAT files would be refused again. This is a deployment-composition point only and blocks nothing now.
* **Existing tests changed (7)**, each in its own commit, for the reviewer and the owner to accept or reject (see section 6).
* `DECISIONS.md` ends with DEC-228; the 2G integration branch also appends at that place (trivial merge conflict, section 7).

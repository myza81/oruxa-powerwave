# Outstanding-enhancement inventory, integration plan and LTR-0 readiness assessment (2026-12-13)

Status: **ASSESSMENT ONLY — for owner review.** Nothing was merged, committed (other than this record), pushed, deployed or deleted; no branch or worktree was modified. Authority: the owner's consolidation and legacy-retirement directions of 2026-12-13 ([DEC-221 Amendment 39](DECISIONS.md) records the S0–S9 closure; the directions below are not yet an amendment). Method: Git ancestry, `git cherry`, read-only `git merge-tree` dry-runs against the S9 baseline, tree comparison, worktree status, project-memory records, and the corrected DEC-222 scanner on publication ranges. Private paths, terms and recording evidence are deliberately not reproduced.

## A. Verified accepted S9 baseline

| Item | Value |
|---|---|
| Accepted, deployed commit | `c8b5b7420e46f70fa726e5f96bc48bed2a87d155` on `uat/dev-table-s9-20261213` (remote tip verified; not modified) |
| Trees | `backend/app` `5a889e969e4a756bb77edf6e8f572e7eb63ddf3f`; `frontend` `190600250c67302ae7f890f25807795439b95dec` |
| Closure documentation (local, unpushed) | `8dda2e6` on `feature/table-s9-final-hardening` (deployment record `363c7fd`, Amendment 38, Amendment 39 closure) |
| `main` | `930c782` (unchanged); S9 = `main` + the Table redesign |
| Owner acceptance | Consolidated S8/S9 UAT passed, "Additional findings: None"; S0–S9 closed (Amendment 39) |
| Rollback references | `uat/dev-table-s8-20261212` (`13445c3`), `uat/dev-table-s7-20261212` (`09e1967`) |

The S9 checkout is a **separate clone**, not a worktree of the main repository: the closure commits are not yet visible to the repository that holds the other branches (a local fetch between the two would carry them; no network involved).

## B. Complete inventory (91 local branches, 41 remote, 60+ worktrees)

Counts after comparing every branch with S9: **69 local branches have no commit outside S9** (fully included). The other 22 were each dry-run merged into S9 (tree comparison). Of those: 1 is content-identical (no-op), 21 differ; the differences fall into **two genuinely outstanding product lines**, one set of superseded originals, and a few documentation or investigation branches. Two remote-only branches have commits outside S9 (an old calculator branch and the BEN investigation).

### B1. Genuinely outstanding product lines

| Line | Branch / worktree | Tip | Local / remote | Owner status | Complete? |
|---|---|---|---|---|---|
| **Recording Details + Waveform Analysis floating cards, adaptive single-pane height, annotation-connector fix** | `feature/rd-floating-cards-ui-20261207`, `.local-data/rd-floating-cards` (clean) | `1c6e1c13` (5 commits on `main` `930c782`) | local only, never pushed | **Owner UAT PASSED** (all 10 checklist items; implementation frozen); annotation fix UAT passed (6 items) | Yes |
| **Calculated Channels UI redesign** (Layer 1; all 14 operation input configurations; saved-waveform inspection; context-driven configuration) | `integration/calculated-channels-ic01` and `-ic03` (both at the same commit), `.local-data/calculated-channels-ic01`, `-ic03` | `1d57d634` (19 commits on `main` `f120f9b`) | local only | Layer 1 and the 14 operation configurations **locally accepted** by the owner through the C2-C closure (owner-run local runtime, not DEV); IC03-B reconciliation candidate **awaiting owner review** | Partly: Slices 2D/2E, C3, IC03-C verification, Slice 1F-B (independent, deferred) not done |

### B2. Already included in S9 — no integration needed (class D)

NF-1…NF-3I (nominal frequency), RMS display R0–R5 and the RMS UAT cosmetic branch, Hierarchical Channel Grouping S1 and its UAT refinement and the Recording Details label simplification (PR #23, `91122fa` is in S9), Recording Timestamp verification and refinements, **Timestamp Display Standardisation** (`feature/ts-display-std-20261204`; PR #24 is in `main` and S9), PU-MIG S1–S6 (+ DEC-219 and the retirement of the voltage-base side input), PU-CORE-001 and **VLT-REF-001 (voltage-reference safety)**, PU-SSOT-001, **D5A CT/VT authority** (D5A-1, overcurrent, impedance/distance unified side), the WUI-001…004 consolidation (`integration/wui-001-004-*`; the WUI markers and the ten WUI-002 icon assets are present in S9), BEN5K fixes P1–P3, and the Table S4–S9 slices. `local main` is an ancestor of S9. `feature/d5a-ui-003-restore-typography-spacing` is content-identical to S9.

### B3. Superseded originals — do not integrate (class D/E)

| Branch | Why |
|---|---|
| `feature/table-s1…s3` originals, `docs/table-s0-governance-baseline-20261204` | Unsanitised original history of the Table slices; the sanitised equivalents are in S9. **Publishing these would reintroduce unsanitised history (DEC-222): class F if ever proposed.** |
| `feature/wui-001/002/003/004`, `integration/wui-001-002-into-dev-20261122` | Pre-consolidation originals; the consolidation that was deployed to DEV is in S9 |
| `feature/calculated-channels-ui-redesign` | Slices 1A–1B only; an ancestor of the IC01 line (superseded by it) |
| `feature/hcg-s1-rd-label-simplify`, `integration/hcg-s1-rd-label-20261204`, `docs/hcg-s1-uat-refinement-01-acceptance-20261204` | Delivered through PR #23 / #22; remaining differences are documentation churn |
| `docs/dec-217-governance`, `audit/pu-mig-001-s0-decision-matrix` | Documentation lines whose content was renumbered/superseded (DEC-218, PU-MIG accepted) |

### B4. Experimental, historical or abandoned (class E)

`investigation/legacy-ben5k-slow` (8 commits, remote copy exists; BEN investigation, hypotheses/freeze notes), `feature/remaining-relay-imports` (one 2026-10-30 commit; its V-I phasor calculator content is already in S9 through later branches), remote `feat/calculator` (one 2026-09-30 commit), and the BEN investigation worktrees.

### B5. Uncommitted working-tree content (never committed by this assessment)

| Worktree | Uncommitted content | Reading |
|---|---|---|
| `.local-data/calculated-channels-ic03` | **226 staged changes: a merge of `main` `930c782` into the IC01 commit, conflicts resolved, merge not concluded** (MERGE_HEAD retained) — the IC03-B reconciliation candidate | **Valuable, owner-reviewed-pending.** Keep intact; do not conclude, reset or clean it. |
| `.local-data/pu-mig-s1` | modified `index.html` + one untracked spec | The first draft of PU-MIG S5; the delivered S5 is in `pu-mig-s5` and S9. Superseded; do not commit. |
| `.local-data/wui-001-004-consolidation` | 19 modified + 19 untracked (tests, helpers, `index.html`, the WUI-002 icon assets) | Local post-consolidation test/helper work on a branch whose tip is in S9; the icon assets are already in S9. Needs an owner/historical decision, not integration. |
| primary worktree (`feature/vlt-ref-001…`) | untracked BEN-scaling evidence, diagnostics scripts and test logs | Evidence/diagnostics; **confidentiality-sensitive**, never to be published as is |
| BEN investigation worktrees | untracked investigation documents | Historical |

## C. Recording Details Floating Cards — implementation and acceptance

* **Scope (more than the name suggests):** commit `236c70d8` Recording Details cards (also the Recording Info body surface `--bg`→`--panel`, Upload New contrast, a recording-name/format-badge wrapper); `62143094` three-card Waveform Analysis layout (sidebar / toolbar / plots, splitter restyle, flat inner panes, banners); `d4afa894` adaptive single-pane height (`wwAdaptiveSinglePaneHeight()`, the only behavioural change); `5510e234` the UAT record; `1c6e1c13` annotation-delete connector fix (a pre-existing defect reproduced on `main`; one-call correction; 21-test regression spec).
* **Acceptance:** owner UAT passed 2026-12-07 (10 items) and the annotation fix (6 items); the implementation is frozen; all owner-approved corrections (Dark Upload New, 4.5:1 label contrast, Recording Info surface, "Record Time" caption, compact dock, manual-resize ceiling, name ellipsis) are in the tip. The record lists nine documented limitations (e.g. cursor-overlay lag after sidebar resize, rotated tick-label clipping in a zoomed Split View, no "reset to automatic height", narrow header name at 973–1000 px). It was validated on `main`, not on S9.
* **Not included in S9:** `git cherry` shows all five patches absent; the only files shared with S9's changes are `frontend/index.html`, `CURRENT_STATE.md` and `HANDOFF.md`.
* **Textual conflict against S9:** one — `HANDOFF.md` (documentation). `index.html` and `CURRENT_STATE.md` auto-merge.
* **Compatibility with the S9 calibration relocation (static reconciliation; browser verification still required):** the branch touches **no** `ww-rd-calib-*` selector and none of `wwRdCalibrationRowHtml` / `wwRecordingCalibrationSummary`. The one shared surface is the Recording Info body (`--bg` → `--panel`). Computed contrast of the calibration state colours on that body: light unverified/mixed 4.07 → 4.44, invalid 4.98 → 5.44, dim 5.36 → 5.85 (all improve; the amber is below 4.5 both before and after — pre-existing); dark 8.1 → 7.4, 6.72 → 6.14, 6.19 → 5.65 (all ≥ 5.6). The seven calibration states (loading, unavailable, absent, unverified, mixed, invalid, normal) and the note line must still be eyeballed in both themes on the merged build. The Upload New change and the recording-context name wrapper are inside Recording Details markup that S9 did not alter. Engineering metadata and calibration restrictions are untouched (presentation only).
* **Shared-CSS ownership caveat:** the branch edits `.ww-rd-panel` (border, 12px radius, shadow). The Calculated Channels UI **reuses `.ww-rd-*` classes** (`.ww-rd-panel`, `.ww-rd-toolbar`, `.ww-rd-search`, `.ww-rd-info-card`, …) and already sets its own 12px/1px card look; the card shadow variable is defined only on `#pageRecordingDetails`, so on the Calculated Channels page it computes to no shadow. Benign, but it is the reason the two lines must be verified together (§G, §H).
* **Waveform effect:** the Waveform plots card, toolbar card and adaptive pane height change the Waveform page layout materially; the Table page is untouched (every rule is `#workspaceRow`- or `#pageRecordingDetails`-scoped).
* **Confidentiality:** the corrected scanner finds 5 generic findings, all in documentation (workstation worktree paths in the UAT and annotation records); production code and specs are clean. Not publishable as is.
* **Classification: A** (completed and accepted) — controlled integration after re-verification on the S9 baseline and sanitised documentation.

## D. Previously completed but unpublished

1. The floating-cards package (§C) — complete, accepted, unpublished.
2. The Calculated Channels UI Layer 1 and operation configurations — locally accepted, unpublished, **never exposed on DEV**; IC03-B reconciliation candidate uncommitted.
3. Nothing else was found: every other completed line is already in S9 (§B2).

## E. Partially implemented or experimental

* Calculated Channels UI: Slices 2D/2E (Input Waveforms / preview), C3, Slice 1F-B (deferred, non-blocking), IC03-C verification and merge-acceptance closure — all explicitly HOLD in the line's own records. The Layer 2 editor foundation is isolated behind the `?ccEditor=foundation` address parameter (no environment flag change in the IC03-B tree: its entrypoint/config delta against `main` is empty).
* `feature/remaining-relay-imports`, `investigation/*`, remote `feat/calculator`: experimental/historical (§B4).
* Items **inside S9 that still carry open owner-UAT scope** from earlier lines (as last recorded in project memory; not re-verified here): the consolidated Nominal Frequency follow-up UAT (conditional acceptance), RMS UAT rows and performance, HCG Recording Details label owner UAT, Timestamp Display Standardisation owner UAT and the paused timestamp workstream ("Git membership is not deployment or owner acceptance"). These are candidates for the consolidated UAT checklist, not integration work.

## F. Integration readiness classification

| Line | Class | Basis |
|---|---|---|
| Floating cards + adaptive height + annotation fix | **A** — accepted, ready for controlled integration | UAT passed and frozen; one docs conflict; needs re-verification on S9 and sanitised docs |
| Calculated Channels UI (Layer 1 + 14 operation configs) | **B** — completed to its accepted scope but awaiting owner review of the IC03-B reconciliation and consolidated UAT on DEV | Locally accepted, never on DEV; reconciliation candidate unreviewed |
| Calculated Channels UI later slices (2D/2E, C3, 1F-B) | **C** — partially implemented; needs a completion decision | Explicit HOLD |
| NF / RMS / HCG label / timestamp display / PU / D5A / VLT-REF / WUI / BEN fixes / Table slices | **D** — already included | Ancestry verified |
| WUI originals, Table S0–S3 originals, CC-UI 1A–1B, dec-217, pu-mig audit, HCG docs | **D** (superseded) | §B3 |
| Table S0–S3 originals, if ever published | **F** — blocked (unsanitised history; DEC-222) | §B3 |
| Investigation / relay-import / calculator branches | **E** — exclude | §B4 |
| The IC and floating-cards **history as committed** | **F** until sanitised | 5 and 32 workstation-path findings in documentation |

## G. Textual and semantic conflict matrix (dry-run merges into S9; nothing written)

| Pair | Textual | Semantic / shared surface | Verdict |
|---|---|---|---|
| Floating cards → S9 | 1 conflict, `HANDOFF.md` (docs) | `.ww-rd-panel` shared with Calculated Channels; Recording Info body surface shared with the S9 calibration row (no selector overlap; contrast improves); Waveform layout changes vs the S2a Waveform golden and Table sidebar specs; `#wwToolbar`, `.ww-time-group-canvas` margins changed on Waveform | Low risk; verify Recording Details + Waveform + shared-sidebar specs |
| IC01 line → S9 (raw) | 2: `index.html`, `DECISIONS.md` | The raw line is based on an older `main` (inflated diff) | Use the IC03-B reconciliation instead |
| **IC03-B tree vs S9 (same `main` base)** | overlap = `index.html` (+185/−4 in the IC tree), 2 browser specs, 3 documents | Backend delta against `main` is **additive**: an optional `channel_ref` field on a readiness DTO and a pairing-group filter; **no change** to calculated-channel services, registry, timing or the Table APIs; no entrypoint/flag change; 18 new frontend files (`calculated-channels-*`) | The S8/S9 calculated-column Table contract is untouched at API level; the calculated-channel **lifecycle** as driven by the new editor (input ordering → reference recording ownership, result revision) still needs a targeted check |
| Floating cards ↔ Calculated Channels UI | both edit `index.html` in different regions | `.ww-rd-*` reuse (above) | Integrate floating cards first, then verify the Calculated Channels page on top |
| Any line ↔ measurement-reference / CT-VT authority | none | Both lines are presentation/UI; they consume existing metadata and add none | No authority change |
| Feature flags | none | S9 `tablePageDefault` (DEV only) unchanged; neither line adds an environment flag | Compatible |

## H. Recommended integration sequence

1. **Pre-step (owner decisions §L):** carry the closure documentation into the repository that holds the other branches (local fetch from the S9 clone); create one **dedicated integration branch and worktree from `8dda2e6`**, e.g. `integration/dev-consolidation-20261214`.
2. **Sanitise before publication:** do **not** merge the original unpublished commits. For each line, bring over the production commits by cherry-pick (or a controlled merge on a local copy) and replace the documentation's workstation paths with neutral tokens in the same forward-only way as the S9 redaction; confirm with the corrected scanner (no generic finding in the push range).
3. **Step 1 — floating cards package** (4 production commits + sanitised UAT/annotation records). Targeted validation (§J). A single local checkpoint commit.
4. **Step 2 — Calculated Channels UI at its accepted scope** (Layer 1 + 14 operation configurations; Layer 2 editor stays behind its address parameter), based on the owner-reviewed IC03-B reconciliation, reconciled once more onto the Step-1 tree. The IC03-B uncommitted merge is **not** touched: the integration is rebuilt in the new worktree and the IC03-B worktree is kept as the reference.
5. **One** consolidated DEV publication after owner approval (single branch `uat/dev-consolidated-<date>`; mandatory CI; the same corrected-scanner gate; S9 smoke re-run plus new checks); rollback = `uat/dev-table-s9-20261213` (`c8b5b74`).
6. Consolidated owner UAT (adds the open earlier-line UAT scope of §E).
7. LTR (§N), then the final comprehensive release gate and separately authorised `main` integration.

## I. Proposed integrated DEV candidate structure

`integration/dev-consolidation-<date>` = `8dda2e6` (S9 + closure) → floating-cards checkpoint → Calculated-Channels-UI checkpoint → (this record and the integration record). The published S9 branch is never modified. No unrelated line (BEN investigations, relay imports, WUI originals, Table originals, IC later slices) is included.

## J. Required targeted validation (DEC-221 Amendment 16)

* **After step 1:** the three card specs and the annotation-delete spec; Recording Details specs (Recording Info incl. the S8 calibration row in all seven states, Upload New, recording list/badges, the nominal-frequency Recording Details spec); `table-s2a-waveform-golden`, `table-s2a-shared-sidebar`, `table-page-shell`, `table-page-default`; the static tests that pin `index.html` shell selectors; both themes; ≤900 px drawer and 973–1000 px header.
* **After step 2:** the Calculated Channels specs of the line (including its IC03 compatibility spec), the exact-inventory guards, the calculated-channel API tests; **lifecycle check through the new editor**: create single- and cross-recording channels, then confirm S8 behaviour in the Table (reference recording, `result_revision`, unavailable/exploratory, export) and the 38-check S9 smoke on DEV.
* **Not repeated per branch:** no comprehensive regression; the single comprehensive backend + three-engine browser gate stays on the final coherent candidate (D-8). The IC line's own "IC03-C full backend and four-worker browser verification" should be treated as **replaced** by this plan unless the owner wants it kept — an owner decision.

## K. Confidentiality and publication considerations (DEC-222, corrected scanner)

* Floating cards: 5 findings, all `drive-absolute-path` in two documents (workstation worktree paths). Calculated Channels line: 32 findings in 14 documents (29 drive-absolute, 2 user-profile, 1 home path). **No production code, spec, fixture or recording evidence is involved**; all remaining private terms are already public in the S9 branch (baseline).
* **Blocking for publication as committed**, resolvable by the sanitised construction of §H.2; not a blocker once sanitised.
* The IC03 worktree holds uncommitted content that must not be committed unreviewed; the primary worktree's untracked BEN-scaling evidence and logs must not be published.
* Table S0–S3 originals must never be published (unsanitised).
* The independent historical-redaction branch (`docs/historical-path-redaction-20261213`, `e5a8ddc`, `72998f0`) stays separate; two browser specs there remain open (an owner reference-data default path, a functional default). Historical clearance and the final `main` gate stay separately tracked.

## L. Owner decisions required before integration

1. Approve the dedicated integration branch/worktree and the sequence (floating cards, then Calculated Channels UI).
2. Confirm that the floating-cards UAT acceptance stands (validated on `main`, not S9) and that the adaptive pane height and annotation fix travel with it.
3. Decide the Calculated Channels UI scope for this DEV candidate: accepted scope only (recommended), or wait for the held slices; and who reviews the IC03-B reconciliation (uncommitted) — it is currently owner-pending.
4. Approve the sanitised-reconstruction approach for publication history (recommended) and forward-only redaction of the workstation-path lines in the 14 Calculated Channels documents and the 3 floating-cards documents.
5. Confirm that IC03-C's full verification is replaced by targeted validation plus the single release gate.
6. Confirm the open earlier-line UAT items (§E) to fold into the consolidated checklist.
7. Authorise (or not) a later, separate, non-destructive cleanup review of obsolete branches/worktrees — no deletion is proposed now.

## M. Suspended TUX exercise and the overlap with prior work

**Status:** TUX is suspended. Worktree `feature/table-ux-refinement` is preserved at `8dda2e6` — clean, no commits, no production change. TUX-0 had only mapped the code read-only; nothing was implemented (no CSS, no Storybook, no restructuring). Interim findings worth keeping:

* UX-001, UX-002, UX-003 select **Waveform-owned** rules in `frontend/index.html` (the Table page uses none of `.ww-tg-sticky-top`, `#wwToolbar`, `.ww-time-group-canvas`). UX-003 requests `margin-bottom: 14px`, which is **already the current value**. UX-002 requests `margin: 6px 8px 0 0` against a current `6px 8px` (WUI-002).
* **The floating-cards branch already redefines this territory:** it sets `#workspaceRow #wwToolbar { margin: 0 }` inside a 10px-gap card layout, sets the lone-pane canvas margin to 0, flattens the inner panes ("no card inside the card"), and gives the plots area a 12px/1px card. A bordered 12px sticky header (UX-001) would sit inside that card and contradict "no card inside card". These three requests should be **re-specified after the floating cards are integrated**, not implemented now.
* Table-specific observations (button heights/radii and the repeated focus/disabled rules, three shadow authorities, mixed font-size units, the `.ww-tp-grid` double definition, a Table z-index scale distinct from the page scale) are independent of the cards and wait for the reassessment.
* UX-004 (measurement-reference cue) is not addressed by any existing line: the CT/VT and per-unit work provide the metadata authority but not a Table presentation. UX-005 depends on LTR (§N).

## N. LTR-0 — Legacy Table Retirement readiness assessment (read-only)

### N1. Inventory of the legacy path

| Layer | Item | Size / count |
|---|---|---|
| Frontend view | `#viewTable`, `mainNavTableBtn` (relabelled "Table (legacy)" under the DEV default flag), 12 `wwTable*` functions, 61 `wwTable` references, 20 `.ww-table*`/`#wwTable*` CSS selectors, view routing in the shell switch (`shellSetActiveView`, activation hook, workspace reset/source-sync hooks) | all in `index.html` |
| Frontend flags | `featureFlags.tablePage`, `?tablePage=1`, `featureFlags.tablePageDefault` (entrypoint variable `TABLE_PAGE_DEFAULT_ENABLED`, DEV overlay), the nav creation/relabel logic in `table-page.js` | S1 preview gate and S9-2 default |
| Backend | `GET /sources/{id}/table` (`get_source_table`), `table_service.py` (316 lines: `fetch_table_rows`, `TableRowsResult`, limits), `schemas/table.py` (71 lines) | 1 route; the only importers of `table_service` are the route and the schema |
| Tests | 17 backend test files mention the legacy service or endpoint (by name `test_table_service.py` and `test_table_api.py` are legacy-specific; the others, including shell and inventory guards, were not individually classified); 8 browser specs reference the legacy view or navigation (the S0/S1/S9 Table specs assert the legacy entry; how `calculator`, `channel-presentation-propagation` and `event-reconstruction` use it was not individually classified) | |
| Documentation | 11 documents mention the legacy endpoint or "Canonical Table View" | |

### N2. Consumers of the legacy endpoint (the only two)

| Consumer | Uses | Notes |
|---|---|---|
| Legacy standalone Table (`wwTableFetchPage`) | offset/limit paging, all channels, header text, pre-formatted time cell | Retired with the view |
| **Split View** (`wwSplitFetchEvent`) | `start_time`/`end_time`/`center_time`, `limit`, **`row_native_times`**, and the two legacy helpers `wwTableColumnHeaderText` and `wwTableCellText` | The one real remaining dependency; 8 browser specs exercise Split View |

Neither the redesigned Table nor any other component calls the legacy endpoint; the redesigned data service takes no code from `table_service` (references are comments).

### N3. The three parity points, reassessed

| Point | Reassessment |
|---|---|
| Page navigation vs virtual scrolling | **Superseded** for the standalone Table (virtualised grid, exact windows, Go to Time). Split View consumes bounded pages, not paging controls, so it does not need it. |
| Legacy header engineering quantity ("label (unit, quantity)") | **Still needed by Split View** (the helper is shared). The redesigned header shows name / unit / recording / marks and no engineering quantity. Two sub-decisions for the owner: (a) keep the quantity in Split View (move the 25-line helpers into Split View code), (b) whether the redesigned header should ever show it (a product/UX decision tied to UX-004, not to retirement). |
| Split View `center_time` positioning | **Still necessary** for Split View, and **now achievable on the redesigned API without a new engine**: `table-nearest` resolves the row nearest a time (with an explicit row interval and a time basis) and `table-window` returns the page, including exact integer-nanosecond timestamps (`row_native_times` = ns / 1e9). Cost: two calls instead of one; selected-channel lists must be built from the source's channel metadata (all analog + digital). |

### N4. Dependency matrix

| Retire | Depends on / blocked by | Safe order |
|---|---|---|
| Standalone Table view, nav entry, `tablePage*` flags and the entrypoint variable | the browser specs that reference the legacy navigation; the S0/S1/S9 guards that assert the legacy entry; the DEV default flag's relabel logic | after Split View no longer shares its helpers; before the endpoint |
| `wwTableColumnHeaderText`/`wwTableCellText` | Split View | relocate into Split View first |
| `GET /sources/{id}/table`, `fetch_table_rows`, `TableRowsResult`, `SourceTableOut` | Split View (`center_time`, `row_native_times`) and the legacy-specific backend test files | last, only after Split View is migrated and verified |
| Documentation/inventory tests | 11 docs, the exact-inventory guards | with each step |

### N5. Smallest maintainable migration and proposed implementation sequence (needs implementation authorisation)

* **Recommended approach (no new retrieval engine, no backend change):** migrate Split View to the redesigned `table-nearest` + `table-window` endpoints behind a small adapter in the Split View code (all-channel column list from source metadata, time label from the same shared timestamp formatter, `row_native_times` from the nanosecond offsets), keeping Split View's own presentation and positioning behaviour. Fallback if the two-call latency or the all-channel window cost is unacceptable: one **additive** server-side "centred window" option on `table-window` (a backend change; still one engine).
* **LTR-1:** Split View migration with parity specs (exact rows at `center_time`, edges, large records, theme/layout) — legacy endpoint and view still present; DEV validation + owner UAT.
* **LTR-2:** remove the standalone legacy Table (view, nav, flags, relabel logic, entrypoint variable, CSS, the affected browser-spec updates, S0/S1/S9 guard updates).
* **LTR-3:** remove the legacy endpoint, `table_service.py`, `schemas/table.py`, their tests and the stale documentation, only after LTR-1/2 are verified on DEV; the retired code stays recoverable from the S9 rollback branch. Rollback unit per step = its own commit.
* **Risks:** Split View timing/cursor correctness (the `center_time` fix was owner-approved; keep its regression tests as the oracle), channel-metadata assembly for all channels, feature-flag retirement changes what a PROD Table would show (PROD currently serves only a health skeleton). **No code is deleted now** (owner direction).

Per the revised sequence LTR-0 runs in parallel with consolidation; LTR-1 onward follows the consolidated DEV UAT.

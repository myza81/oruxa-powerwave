# Recording Details and Waveform Analysis floating cards, and adaptive single-pane height — owner UAT pass

**Date:** 2026-12-07. **Status:** **IMPLEMENTATION COMPLETE — OWNER UAT PASS.** Committed locally in three logically independent commits; **not pushed, merged, rebased onto Codex's work or deployed. PROD and DEV untouched.**
**Branch / worktree:** `feature/rd-floating-cards-ui-20261207`, `.local-data/rd-floating-cards`.
**Base:** `origin/main` `930c782` (PR #24 merge, the DEC-220 Amendment 1 timestamp display).
**Governing decisions:** none new. No DEC number is assigned: this is a presentation change plus one bounded layout-sizing function, accepted on the owner's UAT, and the Codex Table line is concurrently consuming the DEC sequence (DEC-221, DEC-222 and further amendments). If the owner wants the floating-card look recorded as a standing frontend convention, it should be numbered at integration time, after the Table line is merged, to avoid a number collision. [PROPOSAL, not a decision.]

## Owner acceptance

[DECISION] (owner, 2026-12-07) Owner UAT passed. All 10 items on the final UAT checklist were verified and accepted. The Recording Details and Waveform Analysis enhancements, including adaptive single-pane sizing, are formally approved, and the implementation is frozen: the UAT-approved implementation is preserved exactly, with no further functional or cosmetic change.

## Commits

| # | Commit | Subject | Files |
|---|---|---|---|
| 1 | `236c70d8` | `style: introduce floating cards for Recording Details` | `frontend/index.html` (+34 / −6), `browser-tests/rd-floating-cards.spec.js` (new, 24 tests) |
| 2 | `62143094` | `style: introduce floating cards for Waveform Analysis` | `frontend/index.html` (+72 / −0), `browser-tests/waveform-floating-cards.spec.js` (new, 23 tests) |
| 3 | `d4afa894` | `feat: add adaptive single-waveform pane height` | `frontend/index.html` (+82 / −8), `browser-tests/waveform-adaptive-pane-height.spec.js` (new, 10 tests) |

The three production diffs together are exactly the UAT-approved `frontend/index.html` change (+188 / −14); the file at commit 3 is byte-for-byte the file that was under UAT. No backend, theme, script, evidence or documentation file is part of these three commits. (This report and the two living-document entries are a separate fourth, documentation-only commit.)

- **Commit 1** — Recording Details cards; Recording Info body background correction; Upload New contrast correction; recording-name wrapper and metadata badge correction (one `<span class="ww-rd-recording-context-title">` in the header template, the owner-approved exception to "CSS only").
- **Commit 2** — three-card Waveform layout; horizontal splitter styling; flattened inner waveform panes; annotation and per-unit warning banner styling; "Record Time" caption correction; compact ruler dock for a single pane. CSS only.
- **Commit 3** — `wwAdaptiveSinglePaneHeight()` / `wwSyncAdaptivePaneHeights()` and their three integration hooks; the optional manual-resize ceiling; annotation anchor repositioning; the adaptive dock-margin rule (the one CSS rule that belongs to this commit, inside the `WF-CARDS` block).

## Approved visual properties

Same values for both pages. `theme.css` defines no shadow token, so each page owns a scoped property (`--ww-rd-card-shadow` on `#pageRecordingDetails`; `--ww-wf-card-shadow` on `#workspaceRow`); a future app-wide token is a separate decision.

| Property | Value |
|---|---|
| Page padding / gap between cards | 10px / 10px |
| Card radius | 12px |
| Card border | 1px `--panel-border` |
| Card surface | `--panel` (the page background `--bg` shows only between cards) |
| Shadow, Light | `0 1px 2px rgba(27,35,51,0.06), 0 2px 8px rgba(27,35,51,0.04)` |
| Shadow, Dark | `0 1px 2px rgba(0,0,0,0.30), 0 2px 8px rgba(0,0,0,0.20)` |
| Recording Details cards | Recording browser, Channel groups, Details |
| Waveform cards | A: channel sidebar (`#workspaceSidebar`); B: toolbar (`#wwToolbar`, `overflow: visible` so the Annotate dropdown is not clipped); C: plots area (`#mainWorkspaceBody`, all plots, sticky header and ruler; in Split View the divider and table pane stay together in C) |
| Waveform splitter | `#workspaceSplitHandle` is the 10px gap; resting indicator 2px × 40px, centred; accent on hover and drag |
| Inner waveform panes | flat inside C (grouped panes, Separate container, Digital Channels region), hairline between panes; the outer card and the Split View divider stay |
| Upload New (Dark) | fill = accent mixed into the card surface (22% rest, 34% hover, 42% pressed); label ≥ 4.5:1 in every state; Light fill unchanged, Light hover label = accent mixed 85/15 toward `--text` (plain accent measured 4.496:1) |
| "Record Time" caption | 10px, `--text-dim`; tick labels moved up 4px by CSS `translate` |
| Single-pane compact dock | ruler padding 0, slider row 2px, 66px → 59px (state from `:has(> .ww-tg-panels > .ww-panel:only-child)`, no JS hook) |

## Resizing behaviour

**Horizontal.**
- *Recording Details:* column widths unchanged (browser 260px, groups 300px, details flexible with a 320px minimum). At ≤ 972px the existing grid layout applies and keeps the same 10px gaps. There is no user splitter on this page.
- *Waveform Analysis:* only at ≥ 901px. The splitter is the 10px gap itself, the whole 10px stays draggable, and `shellCreateHorizontalSplit()`, the shared splitter class, the minimum and maximum widths and the width persistence are unchanged. Below 901px the existing drawer layout is untouched (no padding, no card chrome, handle hidden). Plot and ruler alignment, cursor values, positions and zoom ranges survive a drag. Drag cost is identical to the baseline (p50 16.7 ms, 303 `Plotly.Plots.resize` calls per sweep, no `relayout`/`react`/`newPlot`).

**Vertical.**
- Card C is the scroll container (`#activeViewArea`); the Time Group header and the Time Range ruler dock stay sticky inside it. Card A scrolls its own channel list.
- Each pane keeps its own resize handle (manual range 100–600px, unchanged).

## Adaptive versus manual pane height

[DECISION] (owner, Option C, 2026-12-07)

- **Adaptive** applies only while the Waveform page shows exactly **one analog pane in exactly one Time Group canvas** and the user has not dragged that pane's handle. The pane then fills the room the scroll area leaves below it (everything else in the canvas, its margins and the ancestors' bottom padding and border are measured, not assumed), never below its stored or default height, with a sanity ceiling of 1600px (`WW_ADAPTIVE_MAX_PANEL_HEIGHT`). Blank area below the dock: 0.6px at 1366×768, 1920×1080, 1280×720 and 1440×900 (was 102, 415, 55 and 235px).
- **Manual** always wins. Dragging a handle writes `ww.panelHeights`, and from then on that pane is never adaptive. `wwSyncAdaptivePaneHeights()` never writes `ww.panelHeights`, so that map keeps meaning "the user chose this height".
- **Two or more panes, or two or more Time Groups:** every pane returns to its stored or default height (unchanged behaviour). Going back to one pane re-fits.
- **Manual ceiling correction:** an adaptive pane can be taller than the 600px manual maximum. The drag handle therefore passes `max(600, panel.height)` as the ceiling for that drag, so the first pointer move does not snap the pane down to 600. Every other caller of `wwClampPanelHeight()` keeps the original range.
- **Cost:** the function is idempotent (writes only when the height differs), so the three hooks (start of `wwInitPanelPlot`, start of `wwResizeAllVisiblePlots` with its own resize deferred to the existing loop, end of `wwSyncTimeGroupCanvases`) cannot loop; one extra Plotly resize per transition. Annotation boxes and callout anchors are re-placed once on `plotly_afterplot` after an adaptive resize.

## Scope boundaries and implementation decisions

- Presentation only, plus the one adaptive sizing function. No backend, `theme.css`, data, API, calculation, Per-Unit, Nominal Frequency, RMS or Table behaviour changed. No shared class or shared selector text was edited (the static tests pin the shared shell selectors); every new rule is ID-scoped (`#workspaceRow`, `#pageRecordingDetails`) and therefore cannot reach Event Reconstruction or the Table page (computed styles of both verified identical with and without the change).
- All Waveform card rules live in one contiguous block between `WF-CARDS-START` and `WF-CARDS-END`, so a later removal or tokenisation is a single-block edit.
- The splitter is restyled, not replaced.
- Owner-approved retentions: page-scoped shadow properties (no theme token), the 972px breakpoint, 10/10/12px values, the existing column widths, and the dark Upload New correction.

## Validation

Per-commit results, each run on its own commit in an isolated detached worktree, with its own copy of `frontend/` (checked to be the commit's exact `index.html`) on :8102 and a fresh backend on :8200; the owner's UAT servers on :8310/:8311 were not touched.

| Commit | Static frontend tests (82 files that reference `index.html`) | Browser specs run on that commit | Result |
|---|---|---|---|
| `236c70d8` | 3,393 passed, 21 skipped, 0 failed | `rd-floating-cards` | 24 passed, 0 failed |
| `62143094` | 3,393 passed, 21 skipped, 0 failed | `waveform-floating-cards` + `rd-floating-cards` | 47 passed (23 + 24), 0 failed |
| `d4afa894` | 3,393 passed, 21 skipped, 0 failed | `waveform-adaptive-pane-height` + both card specs | 57 passed (10 + 23 + 24), 0 failed |

So commit 2 does not depend on commit 3 (its single-pane dock and ruler tests pass without the adaptive code or the `margin-bottom: 0` rule), and commit 1 does not depend on either.

**Existing failures, distinguished.** On the final commit and on the unmodified baseline `index.html`, in the same harness, two specs fail identically: `nf2_recording_details_nominal_frequency.spec.js:172` (the upload modal does not close when that spec runs alone) and `sampling-rate-format.spec.js:24`. `recording_timestamp_badge_modal.spec.js` passed on this run (its hover race is intermittent; see below). None of the three is caused by this change.

**Merged with Codex's latest tip.** A temporary merge of `d4afa894` with `feature/table-s5b-frontend-20261207` (`aa052a7`) in a throwaway worktree, with no textual conflict, ran the Table specs most likely to be affected (`table-s2a-waveform-golden`, `table-s2a-shared-sidebar`, `table-page-shell`, `table-s5b-presentation`) together with the three specs of this change: 109 passed, 0 failed. The temporary merge commit is a local dangling object and is not for publication.

The earlier whole-suite validation of the same implementation (session record, before the split): shell-related browser specs and both card specs 454 passed / 0 failed; broad waveform browser run 353 passed / 0 failed / 4 BEN skips after the adaptive change; static frontend tests 3,393 passed / 0 failed.

## Technical debt and known limitations (documented, deliberately not fixed in this task)

1. **Cursor overlay lag after horizontal sidebar resizing.** After a sidebar resize the A/B cursor overlay lines keep their old on-screen offset until a refresh trigger (a scroll on `#activeViewArea` or a window resize). The cursor *values* are correct; during a drag the overlay does not follow. Identical on the baseline.
2. **Rotated tick-label clipping.** A zoomed Split View rotates the ruler tick labels and the 30px ruler strip clips them. Pre-existing (recorded on the baseline Split View).
3. **Fractional viewport breakpoint gap.** The existing drawer layout ends at `max-width: 900px` and the card layout starts at `min-width: 901px`; for a fractional viewport width between the two (browser zoom) neither media query matches. This is a property of the pair of breakpoints, not of either rule alone.
4. **Existing two-Time-Group horizontal overflow.** With two Time Groups the canvases overflow horizontally. Recorded as pre-existing; its cause was not investigated in this task.
5. **No way to restore automatic pane height after a manual resize.** Once a pane's handle is dragged, that pane stays at the chosen height for the session; there is no reset-to-automatic control. A future "reset height" affordance would need its own UAT.
6. **Recording Details tests that are not clean.**
   - `recording_timestamp_badge_modal.spec.js:52` reads the badge border colour immediately after `hover()` and races the 0.12s transition start. It reproduces on the baseline (probe 2/25); with the floating-card change 5/60 against 0/40 on the baseline in that test, so the change may raise the rate. A test-hardening item (wait for the transition, or assert on the settled value).
   - `sampling-rate-format.spec.js:24` fails on the baseline.
   - `nf2_recording_details_nominal_frequency.spec.js:172` fails on the baseline when that spec runs alone (list item count 3 versus 1) and passed inside two full-suite runs: order-dependent.
7. **Untested scenario: legend "more" popover.** The legend overflow ("more") popover was not exercised inside card C, nor with an adaptive-height pane. Tooltips, legend tips, the Annotate dropdown and the Annotations drawer were tested and paint above the cards unclipped.
8. **Narrow Recording Details header.** At 973 to about 1000px the recording name in the header shows only about five characters before the ellipsis (the full name is in Recording Info; no `title` tooltip was added).
9. **Adaptive height is recomputed from layout reads.** It reads the canvas geometry and the ancestors' computed padding, border and margin on each geometry change. Measured cost is one extra Plotly resize per transition; it is not a per-frame cost.

### Correction: dark-mode Plotly background

A finding recorded earlier in the session ("in Dark mode the Plotly paper stays white and the ruler labels are faint") is **withdrawn and is not an application defect**. It was a test-harness artefact: the harness flipped `data-theme` without `PowerwaveTheme.setTheme()`, which is what fires the `powerwave:theme-change` event that re-themes Plotly. Switching through `PowerwaveTheme.setTheme(theme)` renders correctly. The Waveform card spec switches themes that way; the Recording Details spec only asserts CSS-driven card styling, which follows `data-theme` directly. The earlier statement is preserved here only so the correction is visible.

## Integration

### Codex coordination (inspected 2026-12-07, read-only; nothing in Codex's worktrees was modified)

- **Codex's latest line:** `<local-drive-path>\oruxa-powerwave-table-s5b`, `feature/table-s5b-frontend-20261207` at `aa052a7`, six commits (S5b-0 readiness through the acceptance-gap fix) on top of `feature/table-s5a1-sync-engine-20261206` `f0a7c99`, which is on `origin/main` `930c782`. Its working tree has no uncommitted code; it has regenerated tracked evidence PNGs under `docs/project-memory/evidence` (22 files, spec-run artefacts) and an untracked `TABLE_PAGE_REDESIGN_S5B_ACCEPTANCE_2026-12-07.md`, so it appears to be at its acceptance-record stage.
- **Overlap:** the only shared file is `frontend/index.html`. Codex's S5b diff to it is about 30 hunks, none of which touch `#workspaceRow`, `#workspaceSidebar`, `#workspaceSplitHandle`, `#mainWorkspaceBody`, `.ww-rd-*`, `wwClampPanelHeight`, `wwResizeAllVisiblePlots`, `wwSyncTimeGroupCanvases`, `wwInitPanelPlot`, `wwSetPanelHeight*` or the ruler rules (the only match is a comment). No test file overlaps (my three specs are new and Codex touches none of them).
- **Textual merge:** `git merge-tree` of `d4afa894` with `aa052a7`, with `f0a7c99` and with `origin/main`: no conflict in each case.
- **Semantic check:** see "Merged with Codex's latest tip" above (109 passed, including the Table golden for the Waveform sidebar).
- **Living documents:** Codex inserts its sections at the top of `CURRENT_STATE.md` and `HANDOFF.md` and also edits `DECISIONS.md` and `MIGRATION_PLAN.md`. This change inserts its entries below the first (Timestamp) section of the two files and edits neither of the other two, so a merge should be clean; if a conflict appears, keep both sections.

### Recommended integration sequence [PROPOSAL, owner decides]

1. Let Codex finish and land its Table line first (S5a-1 / S5b acceptance and its PRs), since it is the larger, backend-bearing change and is the one still moving, and it owns the DEC sequence.
2. Then rebase or merge this branch's four commits onto the updated `main` (they are independent of Codex's work, so the order matters only for conflict handling in the two living documents), re-run the three card specs and the static frontend tests on the result, and open one PR: commits 1 and 2 are pure presentation and could ship alone; commit 3 is the only behavioural one and can be reverted on its own.
3. If the owner prefers to ship this change first, it can go to `main` now without waiting: it applies cleanly to Codex's tip, and Codex then picks it up through its normal base update. Do not rebase or alter Codex's branch to make room for it.
4. Deploy to DEV through the existing branch deployment path only after the owner's instruction; PROD is untouched.

## Evidence

Not committed, by design: UAT screenshots, metrics, patches and launcher scripts are under `.local-data/rd-floating-cards-uat-evidence/` (local). The regression contracts are the three browser specs listed above; they carry the numeric expectations.

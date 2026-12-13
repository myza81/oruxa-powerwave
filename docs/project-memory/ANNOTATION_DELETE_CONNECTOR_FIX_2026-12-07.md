# Annotation deletion left an orphaned connector — fix and owner UAT pass

**Date:** 2026-12-07. **Status:** **FIXED — OWNER UAT PASS (all six UAT checklist items).** Committed locally as its own commit; **not pushed, merged, rebased onto Codex's work or deployed. PROD and DEV untouched.**
**Branch / worktree:** `feature/rd-floating-cards-ui-20261207`, `.local-data/rd-floating-cards`.
**Governing decisions:** none new. A one-call correction of an existing function, approved by the owner after the defect report, evidence and proposed solution.

## Defect

Deleting a waveform-anchored annotation (Callout, +Peak or -Peak) from the Annotations drawer removed the annotation box but left its connector line, anchor marker and invisible hit circle in `#wwCalloutConnectorLayer` until some unrelated render happened (for example removing the channel). A Callout's leftover hit circle still took pointer events at the old anchor. A Text Note has no connector and was never affected.

## Pre-existing defect, reproduced on the baseline

[VERIFIED] The defect is **not** caused by the floating-card or adaptive-height work. `wwDeleteAnnotation()` dates from the free-text-note commit (`b9e6be5b`), before callouts existed, and the failure reproduces on unmodified `origin/main` `930c782` as well as on this branch at `d4afa894`.

## Confirmed root cause

`wwDeleteAnnotation()` removed the annotation from `ww.annotations`, cleared the selection, removed the `.ww-annotation` box with its own `querySelector(...).remove()` and re-rendered the drawer list. It never called `wwRenderAnnotations()`, which is the only code that reconciles `#wwCalloutConnectorLayer` (its trailing "seen" sweep). Every sibling mutation (create, update, select, per-source removal, workspace clear) does call it; the comment above `wwUpdateCalloutConnectorGeometry()` already says deletion removes the group "via the seen sweep", but the delete path never got that call.

## Fix

[DONE] `frontend/index.html`, **3 insertions / 2 deletions**: `wwDeleteAnnotation()` calls `wwRenderAnnotations()` in place of its hand-rolled box removal, then `wwRenderAnnotationList()`.

- It **reuses the existing annotation rendering and cleanup mechanism**; no new cleanup code and no Plotly call.
- `wwRenderAnnotations()` is declarative over `ww.annotations`, so it can only remove orphans, never recreate a deleted annotation. Every other creator of a connector group is guarded by `ww.annotations.get(id)` (live preview, box drag and its end, the anchor-move `isCurrent()` check, `wwUpdateAnnotation`, the late-blur end of an edit). The adaptive-height `once("plotly_afterplot", wwRenderAnnotations)` therefore only reconciles.
- Consequence: deleting now re-places every surviving annotation once (cheap DOM and attribute writes).

## Regression evidence

New spec `browser-tests/annotation-delete-cleanup.spec.js` (21 tests: Callout, +Peak, -Peak, Text Note; selected, unselected and stacked; anchor in and out of range; programmatic delete; per-source removal; `elementFromPoint` at the old Callout anchor).

| Build | Result |
|---|---|
| `origin/main` `930c782` (baseline) | 18 failed / 3 passed |
| This branch at `d4afa894`, no fix | 18 failed / 3 passed |
| This branch with the fix | **21 / 21 passed** |
| Fixed, `--repeat-each=3` | **63 / 63 passed** |

The 3 that pass on every build are the controls that have no connector (Text Note delete, selected and unselected, and the existing per-source removal sweep). The build under test was proven in-page on every run (`EXPECT_BUILD`: `wwAdaptiveSinglePaneHeight` absent on the baseline, present on this branch).

Other results with the fix: static frontend tests **3,464 passed, 21 skipped, 0 failed**; the 14 existing annotation-related browser specs (including the floating-card and adaptive-height specs) **169 passed, 4 skipped (BEN), 0 failed**. Full evidence and logs are outside the repository, in `.local-data\rd-floating-cards-uat-evidence\annotation-delete-fix\` (`REPORT.md`, `patches\`, run logs).

## Owner UAT

[DECISION] (owner, 2026-12-07) Owner UAT for the annotation deletion fix **passed**: all six UAT checklist items were verified and accepted. The fix is approved as its own commit, separate from the four earlier approved commits (`236c70d8`, `62143094`, `d4afa894`, `5510e234`), none of which is amended.

## Technical debt retained (separate, not fixed here)

[OPEN] Four further findings from the investigation, identical on the baseline and **deliberately not implemented** in this change. They are recorded as their own backlog item: [BACKLOG_ANNOTATION_INTERACTION_FINDINGS_2026-12-07.md](BACKLOG_ANNOTATION_INTERACTION_FINDINGS_2026-12-07.md).

1. Keyboard interaction with the drawer delete button (Enter / Space does not delete).
2. Two-click deletion of a Callout while its text is being edited.
3. A newly created Peak's connector starts about 7.5 px off until the next render.
4. Event Reconstruction annotation deletion needs its own independent assessment.

## Integration hold

The worktree is frozen for development. Nothing is to be pushed, merged, rebased or deployed until Codex's Table development is ready for coordinated integration; the owner decides the order. The fix touches only `wwDeleteAnnotation()` and a new spec; Codex's `feature/table-s5b-frontend-20261207` and `feature/table-s5a1-sync-engine-20261206` do not touch any annotation code.

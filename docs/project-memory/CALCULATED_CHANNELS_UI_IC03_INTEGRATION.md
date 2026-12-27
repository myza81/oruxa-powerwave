# Calculated Channels UI — IC-03 local integration and owner acceptance

Date: 17 December 2026. **OWNER IC-03 INTEGRATED UAT RESULT: PASSED. The IC-03 local integration is accepted as the continuing development baseline for the Calculated Channels redesign.**
The accepted source tree is `a92bd383305c332a0b6b146eee5450f15119468d`. It is carried by the local merge acceptance commit
`be131acf2eaeccd377ad553a72d775b7fc264e56`; this record is a separate, later documentation commit.

Nothing here is pushed, merged to `main`, deployed or integrated upstream.

## Authorization, parents and scope

[DECISION] (owner, 2026-12-17) After the corrected gated UAT, all six simplified groups were satisfactory (Available Channels; Basic Operations; RMS and ROCOF; Power and Line-to-Line Voltage; Navigation and layout; integration spot checks). IC-03 integrated owner UAT is formally accepted and the local history-preserving merge acceptance commit is authorized. No new production or tracked-test change was introduced by that commit.

| Checkpoint | SHA |
|---|---|
| First parent: accepted Calculated Channels C2-C closure (IC-01 lineage) | `1d57d634e3cdbb0f2a42befba98c55466b3703e6` |
| Second parent: exact pinned upstream (`origin/main`, PR #24) | `930c78243fbb34d6e2840ab2d77bbcc2304fd1ae` |
| Common ancestor | `f120f9bc40c7a2a84b4b21f30df27d97cf61f285` |
| Local merge acceptance commit (parents: the two rows above) | `be131acf2eaeccd377ad553a72d775b7fc264e56` |
| Accepted source tree (merge commit tree) | `a92bd383305c332a0b6b146eee5450f15119468d` |
| Backend application tree (`backend/app`) | `2fc419d8b7dcc5829300d8b8d7579da129df9d8d` |
| `frontend/index.html` blob | `631a24c5e4ba1ea0503e9b460c87c21373ca9d95` |

Branch `integration/calculated-channels-ic03`, worktree `.local-data/calculated-channels-ic03`. Both parents and the merge index were preserved until the acceptance commit; 233 paths were staged over 1,847 indexed files. The protected IC-01 owner checkout (`1d57d634`, app tree `56e624a9…`, 1,736 files) was not touched.

## What the integration contains

[DONE] Layer 1 and all 14 operation input configurations (accepted at `1d57d634`) merged with the timestamp display standardisation already on `main` (`279a803`, PR #24), reconciled under DEC-220 Amendment 2 (D-01: Calculated Channels reuse the shared displayed-Trigger authority `wwHcgTrigger` / `wwFormatSourceTimestamp`; no timing mathematics, canonical reference, assignment or draft-revision change). Also in the candidate: the IC03-B reconciliation and role-pointer correction, the R1A verification-recovery profile and the L-L readiness `channel_ref` adapter correction, the R2A H10 batch-ownership correction in `wwAddSelectedChannels`, the builder-invalidation corrections found by the final regression work, and four test-only corrections (H04/H05; the distance locus-adoption readiness; the toolbar cursor readiness). Detailed reports are kept as sealed local evidence (`.local-data/ic03-*`); they are not reproduced here.

## Verification basis (historical outcomes are preserved, not rewritten)

The two complete-suite executions ran on the previously frozen tree `3dbce2579db6e1274db41d4be39b0b60db7ba906`. The accepted tree differs from it by exactly two test files; production source is byte-identical (backend app tree and `frontend/index.html` unchanged).

| Evidence | Result |
|---|---|
| Complete backend (17,980 collected) | **17,569 passed, 411 skipped, 0 failed** |
| Complete browser (four workers, no retries, 2,225 collected, 56 min) | **2,207 passed, 9 failed, 9 skipped** — not described as entirely green |
| Six browser failures | Approved historical CSV/Excel baseline qualifications: `data-issues-estimate-fill` (2), `data-issues-panel` (2), `data-preparation-sticky-header` (1), `sampling-rate-format` (1) |
| Three remaining browser failures | Test-readiness defects (not production): the two distance locus-adoption tests (`distance_protection_analysis.spec.js`, now `:443` / `:456`) and the grouped-dark toolbar cursor click (`waveform-toolbar-icons.spec.js:51`). Corrected in test code only; assertions and timeouts unchanged |
| Final affected specifications after correction | **31/31 at one worker, 31/31 at two workers** |
| Deterministic readiness controls | **5/5 passed** (held-reply controls extracting the corrected helper text from the real specs) |
| Production source since the complete runs | Unchanged |
| Integrated owner UAT | **Passed** (six groups) on `http://127.0.0.1:31651/index.html?ccEditor=foundation` |
| Pre-commit protection snapshot | 0 problems (candidate fingerprints, owner IC-01 checkout, historical evidence seals) |

**Qualifications retained:** the six CSV/Excel failures remain a separate, unwaived backlog. The exact chronology of the original distance failures was reproduced, not witnessed. A 4-worker rerun after the final test-only correction was not made (free memory below its gate). The cursor-button silent no-op before a plot exists is pre-existing (the toggle/range/bounds functions are byte-identical in both parents). Evidence exception: the original `d01-metadata-matrix.json` was overwritten; the current copy is a newer file and is never described as the original.

## UAT URL correction

[FACT] The first handoff gave the bare URL `http://127.0.0.1:31651/index.html`. The Layer 2 editor is an explicit opt-in (`?ccEditor=foundation`, `calculated-channels-editor.js`); without it Configure Operation correctly fell back to the legacy bridge. This was a **handoff error, not a production regression** (editor, operations and shell scripts are byte-identical to the accepted IC-01 baseline; reproduced 14/14 legacy plain, 14/14 Layer 2 gated). The accepted UAT used the corrected gated URL.

## Deferred items and gates

- [DECISION] The `ccEditor=foundation` feature gate is **retained**. The unfinished Layer 2 editor does not become the default; revisit after Slice 2F functional acceptance (a production change that needs its own approval).
- [DECISION] The legacy Existing Channel Tools workflow is **retained** until authorized retirement in Slice 2G.
- [DECISION] The optional cursor-button readiness enhancement (disable until a range exists, or resynchronise when bounds are established) is deferred to the relevant waveform-interaction stage.
- The six CSV/Excel failures are a separate backlog. D3-S3, Table and Per-Unit workstreams are unrelated and untouched.

## Owner runtime

The task-owned UAT runtime (backend 31650, frontend 31651, PID 30116) was stopped through its own supported shutdown path and the teardown verified (process absent, no listeners on 31650/31651/31542/31543). Private storage and the exported frontends are preserved; nothing was deleted. No runtime was started afterwards.

## Ownership and remaining roadmap

[DECISION] Development ownership of Calculated Channels transferred from Codex to Claude (takeover 2026-12-16); the handover index is the local `calculated-channels-claude-handover` record.

Remaining functional roadmap, each separately gated: **C3 authoritative contextual validation** (next; proposal prepared, no implementation authorized) → 2C operation parameters and dynamic formulas → 2D Input Waveforms → 2E Calculated Waveform Preview → 2F creation and channel management/lifecycle → 2G legacy retirement. Timestamp display obligations carry into 2D/2E (calendar grouping is not sample-alignment proof).

## Governance compliance statement

Documents consulted: AGENTS.md; project-memory README, CURRENT_STATE, HANDOFF; DEC-218, DEC-220 and Amendments 1–2; the C2-C record (Section X); the timestamp display record; the IC-01 integration record (precedent). Established decisions preserved: yes. Policy amendments: none; no existing policy changed. Unresolved conflicts: none. Deviation from authorized scope: none (no push, merge to `main`, deployment, upstream integration, timestamp production change or C3 implementation).

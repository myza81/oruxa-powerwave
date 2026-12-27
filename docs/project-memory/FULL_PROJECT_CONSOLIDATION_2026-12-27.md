# Full project consolidation record (2026-12-27)

Status: **BUILT LOCALLY, verification in progress.** Not pushed, not deployed, no merge to `main`, no PROD. Supersedes nothing; applies the single consolidated DEV deployment the owner authorised in the 2026-12-27 "Full Codebase Consolidation and Unified DEV Deployment" directive.

## 1. Authoritative baseline

| Item | Value |
|---|---|
| Live DEV `/health` | `{"status":"ok","environment":"development","version":"3dccce2","git_sha":"3dccce219a9d45eaaf7cd4c665f2c10d4790ac8e"}` |
| Live DEV `/config.js` | `buildVersion: "3dccce219a9d45eaaf7cd4c665f2c10d4790ac8e"`; feature flags `nominalFrequencyOverride, rmsDisplay, tablePageDefault = true` |
| Remote branch | `origin/uat/dev-d3-uat-001-20261227` @ `3dccce219a9d45eaaf7cd4c665f2c10d4790ac8e` |
| Deployed via | run `52111204086` (Deploy Powerwave `target=dev`); CI `52109049531` green |
| Rollback target | `b978a93b` on `origin/uat/dev-d3-gate-20261219` (Deploy Powerwave run `50469222436`) |

## 2. Included workstreams (register)

The full repository-wide inventory is in `.local-data/consolidation-20261227/CONSOLIDATION_REGISTER.md`. Summary:

| # | Workstream | Source | Mode |
|---|---|---|---|
| Base | D3-UAT-001 live DEV | `3dccce21` | baseline |
| 1 | Calculated Channels (Slices 2A..2G, UI redesign, legacy builder retirement, Preview, Create, lifecycle hardening, H1 corrections) | `uat/dev-cc2g-20261227` @ `325e780a` (clean single-commit publication, parent `b978a93b`) | `git merge --no-ff` (merge tip `b8ba3719`) |
| 2 | Main navigation sidebar redesign (owner-accepted visual UAT) | `feature/sidebar-navigation-redesign-20261219` @ `0678e018` (single commit, parent `b978a93b`) | `git merge --no-ff` (merge tip `ebf1a7e1`) |
| 3 | D3-UAT-001 DEV-deployment docs + Chromium smoke spec + its playwright config | `docs/d3-uat-001-dev-deploy-20261227` @ `c96e4380` | `git cherry-pick -n` with one line sanitised (Windows-absolute fixture path → Git-tree relative path) |
| 4 | DEC-221 Amendment 47 (formal Table Page Redesign and Legacy Table Retirement closure), Table redesign consolidated closure record, LTR-2/LTR-3 DEV deployment record | `4db28a0c` and `84d722a3` on `feature/ltr23-legacy-table-retirement-20261213` | docs transplant: Amendment 47 inserted in `DECISIONS.md` between Amendment 46 and DEC-222; two new docs files added verbatim |

## 3. Already present in DEV (ancestors of `3dccce21`)

NF-1..NF-3I (PR #15), RMS Display R0..R5 (PR #17, #18), Recording Timestamp Verification (PR #19, #20), Hierarchical Channel Grouping S1 and its refinements (PR #21..#23), Timestamp Display Standardisation DEC-220 Amendment 1 (PR #24), Table Page Redesign S1..S9 and LTR-2/LTR-3 (via `a964f1fe`), D3 Stage A/B and S3 hardening (via `b978a93b`), D3-UAT-001 (frontend/index.html +426/−41; sole production diff vs `b978a93b`), PU-Core-001 and vlt-ref-001 integration (`77fc74a1` ancestor of `3dccce21`), WUI-001..004 (`ad1b6ede` via `3ed200c0`), product identity cleanup (`b6a29dc2`), floating cards UI (RD + Waveform) and adaptive pane height, annotation-delete connector fix (in DEV as `d439ecfa`; `wwDeleteAnnotation` calls `wwRenderAnnotations()`).

DECISIONS in DEV at `3dccce21`: DEC-220, 221, 222, 224, 225, 226, 228 — DEC-223 is deferred via the numbering note at `DECISIONS.md` line 30956. DEC-218 "approved decisions are binding" referenced from DEV's `AGENTS.md`. After this consolidation: DEC-227 (from CC publication) and DEC-221 Amendment 47 (from Am.47 transplant) are added; DEC-223 remains deferred.

## 4. Explicit exclusions (reasons)

- `fix/cc-h1-creation-attempt-identity-20261227` — superseded by the clean publication `325e780a`.
- `integration/calculated-channels-2g-on-d3-gate-20261219`, `integration/calculated-channels-ic01`, `integration/calculated-channels-ic03`, `feature/c3-2c-stage1-preflight-20261217` — superseded by `325e780a`.
- `import/historical-redaction-20261213` — confidentiality workstream; separate owner authorisation required.
- `feature/d5a-ui-003-restore-typography-spacing` — two cosmetic Recording Details tab-corner commits; no documented UAT acceptance; owner review required.
- `test/floating-cards-cross-browser-20261213` — Firefox/WebKit spec validity fix for Waveform floating cards; deferred unless the final consolidated verification run shows the same FF/WK failures.
- `assessment/rici-1-recording-interpretation-20261214`, `docs/er-enhancement-governance-20261214` — assessment-only; DEC-224..226 are already in DEV; DEC-223 stays deferred per existing numbering note.
- `audit/pu-mig-*`, `feature/pu-mig-*`, `fix/pu-ssot-001-*`, `verify/pu-mig-*` — superseded by PU-Core-001 which is already in DEV.
- `feature/d5a-1-*`, `feature/d5a-2b2c-*`, `feature/d5a-oc-001-*`, D5A baseline — pre-NF baseline; superseded.
- `backup/d3-uat-001-*` — owner-retained backups, not consolidation inputs.
- `investigation/*`, `investigate/*`, `fix/ben5k-*` — investigation branches.
- `docs/d3-governance-20261216`, `docs/table-s0-governance-baseline-20261204`, `docs/hcg-s1-uat-refinement-01-acceptance-20261204`, `feature/hcg-s1-rd-label-simplify`, `integration/hcg-s1-rd-label-20261204` — closed; closure amendments already in DEV.
- `docs/dec-217-governance` — DEC-217 renamed to DEC-218 and is in DEV.
- `feature/remaining-relay-imports` — old.

## 5. Protected — owner uncommitted work (not touched)

Main checkout `D:/Programming/oruxa-powerwave` on `feature/vlt-ref-001-voltage-reference-safety` @ `77fc74a1` with seven untracked diagnostic files and one stray CRLF-mangled filename from an earlier session's shell-quote accident. The consolidation worktree is isolated under `.local-data/consolidated-20261227/`; the main checkout is not touched.

## 6. Carry-forward CC §D corrections folded in

- Category-sum prose: fixed in `CURRENT_STATE.md` ("Full project consolidation" section and the earlier CC 2G section) and in `CALCULATED_CHANNELS_2G_HISTORICAL_SANITISATION_PROPOSAL_2026-12-27.md`. Correct totals are 39 drive paths / 2 user-profile / 1 unix-home / 11 term-A / 4 term-B = **57**; the earlier 40/2/1/11/3 + 1 commit-message prose double-counted one line and under-counted term-B.
- The headline 57-figure for historical findings in the CC publication range is unchanged.
- Retained verification qualifications (not resolved here): 8 unresolved intermittent browser cases; 16 unexercised performance cases; R10 TestClient-threadpool concurrency-test environment limitation; the 2,614-pass broad targeted selection on the H1 branch — Execution 2 reproduced the result but the full pytest tail was not persisted (see `.local-data/cc-int-evidence/H1-VERIFICATION-RECONCILIATION-20261227.md`).
- The six pre-existing DEV-line failures that D3-UAT-001 fixed are now green on this consolidation because D3-UAT-001 is in the base.

## 7. Governance compliance statement (per AGENTS.md)

- **Documents consulted:** `AGENTS.md` (at `3dccce21`), `docs/project-memory/README.md` and its mandatory references, `docs/project-memory/CURRENT_STATE.md`, `docs/project-memory/HANDOFF.md`, `docs/project-memory/DECISIONS.md` (DEC-220..228), the CC §D frozen-state carry-forwards from `.local-data/cc-int-evidence/`, the CC historical-sanitisation proposal.
- **Established decisions preserved:** DEC-036 (DEV auto-deploy from `main`, PROD manual), DEC-047/050/051/052 (PU model), DEC-117/118 (electrical notation and phase-display convention), DEC-202/208 (power), DEC-214 (engineer-task-first), DEC-215, DEC-218 (binding decisions, AGENTS.md pointer), DEC-220 (HCG), DEC-221 (Table Page Redesign) including Amendments 45/46/47, DEC-222 (publication confidentiality), DEC-224/225/226 (ER direction, D3 timing, UI/UX philosophy), DEC-227 (power waveform-form eligibility, from CC publication), DEC-228 (D3-UAT-001). DEC-223 remains deferred via the existing numbering note.
- **Approved decision amendments:** no existing policy is changed by this consolidation. DEC-221 Amendment 47 is transplanted from `4db28a0c`, where the owner-accepted it; no wording is paraphrased.
- **Unresolved conflicts:** none at this stage. The DECISIONS.md merge conflict between DEV's DEC-228 and CC publication's DEC-226 Amendment 2 + Closure + DEC-227 was resolved by keeping all four entries in numerical order with no text paraphrased.
- **Deviations from authorised scope:** none. Items flagged for separate owner authorisation (DEC-223 transplant into main DECISIONS.md, RICI-1/RICI-2A publication, d5a-ui-003, floating-cards cross-browser spec fix, `import/historical-redaction`) are not included.

## 8. Change governance statement (per CLAUDE.md §Change governance)

This consolidation applies the owner's 2026-12-27 "Full Codebase Consolidation and Unified DEV Deployment" directive. No existing function, workflow, architecture or behaviour is modified beyond what the directive scopes. One docs line in the cherry-picked D3-UAT-001 DEV-deployment record was sanitised (a Windows-absolute fixture-location sentence was rewritten to a Git-tree relative path) under DEC-222 principle 1 (no owner-recording path is published); this is a confidentiality sanitisation, not a scope change.

## 9. Not authorised by this consolidation

Push to `main`, PROD deploy, VPS changes, DEC-223 publication into main `DECISIONS.md`, publication of the RICI-1 / RICI-2A assessment records, the `d5a-ui-003` cosmetic tab-corner work, the floating-cards cross-browser spec fix, any history rewrite, branch deletion, installation of Docker on the local machine, any merge of other sessions' private worktrees.

## 10. Next

- Codebase completeness verification: Dockerfile `COPY` set vs every new frontend asset introduced by the two merges; compose, config-template and Deploy Powerwave workflow diffs vs DEV; static guards; `node --check` on changed frontend scripts; search for identifiers retired by one side and referenced by another.
- One final consolidated verification cycle: full backend + static test suites, full browser regression (Chromium primary; Firefox / WebKit subsets); reconcile all failures and skipped tests honestly against the register's "retained verification qualifications".
- Final DEC-222 scan across the full publication range `3dccce21..<tip>` with `--baseline 3dccce21` and the private deny-list; expected 0 findings.
- Push `uat/dev-consolidated-20261227` to `origin` (new branch), wait for CI, dispatch *Deploy Powerwave* `target=dev`, verify `/health` and `/config.js` identity on live DEV, run the smoke, confirm the DEV URL.
- Deliver the single consolidated owner UAT checklist covering every included workstream.

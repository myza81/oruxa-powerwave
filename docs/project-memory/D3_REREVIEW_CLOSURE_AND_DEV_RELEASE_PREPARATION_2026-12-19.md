# D3 — independent re-review closure and DEV release preparation (2026-12-19)

Status: **the independent review cycle is closed; the owner has given technical acceptance to proceed towards standalone DEV UAT. Nothing is pushed, deployed or activated: push, deployment and gate activation each still need the owner's separate authorisation.** Final acceptance of D3 has not been given; it follows owner UAT.

Read with: `D3_S3_HARDENING_2026-12-19.md` (the corrections), `D3_CODEX_REVIEW_PACKAGE_2026-12-16.md` (the review package), `D3_DEV_DEPLOYMENT_PROCEDURE_2026-12-16.md` (the procedure, refreshed on 2026-12-19) and DEC-224, DEC-225, DEC-226.

## 1. The owner's decision (2026-12-19)

[DECISION] The independent (Codex) re-review of the D3-S3 hardening is complete:

* all three original findings are accepted as resolved;
* no new blocking finding was identified;
* D3 is technically accepted to proceed towards standalone DEV UAT, **subject to** successful Linux CI and deployment safety checks;
* the accepted implementation target is `69ffb433db9c1942cecdfe715c3f5dccf886d180` (branch `feature/d3-s0-s1-timing-foundation-20261214`).

The conclusion is recorded as the owner relayed it. The re-review's own written text is not in the repository (see section 5).

## 2. Resolution of the three original findings

| Finding | Resolution | Commits |
|---|---|---|
| A. Silent rounding of large integer sample indices | An index is judged as recorded, before float64 rounding; an unsupported value blocks the column and Row order stays the explicit alternative | `e9186dba`, `9384532f` |
| B. Time-mode controls ignored digital channels | The idle test reads every displayed channel; the digital show/hide paths repaint the control | `dc3170ba` |
| C. Zero-width (single-coordinate) index extent not displayable | The native extent and the display window are separate; a lone sample is drawn as a marker (Waveform only) | `9ae7d1ef`, `9384532f` |
| Requirement-level pins and single-sample cursor coverage | Tests only | `b8b12495`, `99c2feb3` |

Accepted without change by the same decision: the test-only correction `fb54424f` (one assertion in one browser spec) and the scanner's reviewed historical allowance `7dfe89c8` (the scanner, its test file; matched on full SHA, path, line, exact text and rule; applied allowances are printed, never silent).

## 3. Governance confirmed

DEC-224, DEC-225 and DEC-226 are present in `DECISIONS.md` at the accepted target and are **byte-identical** to the reviewed documentation branch (`docs/d3-governance-20261216` at `33115af7`; checked 2026-12-19 by comparing each entry). DEC-223 and the RICI records stay on their own branch and are neither restated nor approved here. DEC-226 (plain, compact, no internal terminology) continues to govern the D3 wording, which is judged in owner UAT.

## 4. Preserved unchanged

The implementation `69ffb433` is preserved: this record adds documentation only. On the release candidate the `backend/app` tree is `ff54905b0ffb801f04a3c1ec917d1f7d996fc62d` and the `frontend` tree is `3b562d5baff0e371a1648d6f4348bc12a1639ba6`, the same as at `69ffb433`. History is linear and nothing was rewritten.

## 5. Verification limitations of the independent review

**Historical limitations of the independent re-review, as supplied by the owner (2026-12-19):** reported test totals were not independently reproduced; focused backend tests could not be collected because the available Python environments lacked numpy and openpyxl; scanner tests were blocked by denied access to pytest's temporary directory; browser tests were not executed because the backend test environment was incomplete; the origin fetch was blocked by a write-permission failure on the fetch-head file; the reviewed worktree stayed clean and the whitespace check reported no errors. These are limits of the reviewer's environment, not findings about D3. **Subsequently, Linux CI passed on the Stage A candidate** (CI run 50463531694: 19,990 passed, 506 skipped, 0 failed; Compose validation passed), which reproduces the test evidence independently of the author's machine; browser specs have still not run on Linux.

[FACT] The following limitations are the ones evidenced by this repository's own record.

* All execution evidence (full backend 20,496 tests, 0 failed, 508 skipped; D3 browser specs on three engines; the widened regression with only the six known pre-D3 failures) was produced on Windows. **No Linux run exists.** D3 has never run on the Linux CI.
* The index-ingestion gate has **never been opened on a deployed environment**; every gate-open check ran in an isolated local test process.
* A declared-RMS imported channel was not exercised in a browser (no importer declares one); the API-level test exists.
* The D3 and IC03 (Calculated Channels redesign) lines have not been verified together; a conflict-free dry-run merge does not prove compatibility.

## 6. Outstanding before DEV UAT

1. Linux CI green on the pushed candidate (the full backend suite, plus the Compose validation job, which is the real render check for the deployment files; no Docker is available on the preparation machine).
2. The deployment safety checks of the procedure document (live baseline re-read immediately before each deployment, rollback target re-confirmed).
3. Owner authorisation, separately, for each push, each deployment and the gate activation.

## 7. Live DEV baseline (read-only, 2026-12-19)

| Check | Result |
|---|---|
| `GET /health` of the DEV API | `status ok`, `environment development`, `git_sha a964f1fed819fc4d382bcff36feb05dbd11446ef` |
| `GET /config.js` of the DEV frontend | `buildVersion` the same SHA; feature flags `nominalFrequencyOverride`, `rmsDisplay`, `tablePageDefault` all true |
| Interpreter list (gate probe) | `manual, unsupported, absolute_datetime, split_date_time, time_of_day, elapsed_numeric, sample_index, repeated_timestamp_precision_loss`: **no `row_order`**, so the ingestion gate is closed |
| Deploy runs | the latest Deploy Powerwave run is the `a964f1fe` dispatch `49144734896` (success); nothing deployed since; none queued or in progress |
| Rollback branch | `origin/uat/dev-ltr23-20261214` = `a964f1fe`; CI run `49143390917` and the deploy run above both succeeded |
| `origin/main` | `930c78243fbb34d6e2840ab2d77bbcc2304fd1ae`, 177 commits behind DEV (the 183 recorded on 2026-12-16 counted the six D3 commits of that date): never a baseline, never a rollback target |
| D3 relative to DEV | `a964f1fe` is an ancestor of the target: **16 commits ahead, 0 behind: a fast-forward**, no merge commits |
| Trees | DEV `backend/app` `f2c136b9…`, `frontend` `5a8f458f…`; candidate `ff54905b…` and `3b562d5b…` |
| Remote branches | `origin` carries no D3, IC03 or Calculated-Channels branch |

The DEV baseline did **not** change since the procedure was written (`a964f1fe` is still live), so no integration implication arises.

## 8. Release candidate

| Item | Value |
|---|---|
| Stage A branch (gate closed) | `uat/dev-d3-20261219` = the accepted target `69ffb433` plus this documentation commit only (a fast-forward of the feature branch) |
| Stage B branch (gate open, DEV only) | `uat/dev-d3-gate-20261219` = the Stage A tip plus **one** commit: `INDEX_RECORDING_INGESTION_ENABLED: "1"` under the **backend** service of `compose.dev.yaml` and one guard test |
| Production configuration | untouched: `compose.yaml`, `compose.prod.yaml`, `.env.example`, Dockerfiles, workflows, `scripts/deploy.sh`, requirements and `frontend/config.js` have no difference from the DEV baseline `a964f1fe` |
| Docker | `backend/Dockerfile` copies `app/` as a whole, so the two new backend modules (`domain/timing_capability.py`, `services/timing_access.py`) are included; the frontend Dockerfile lists its files explicitly and **no new frontend file was added** (`index.html`, `table-data.js`, `table-grid.js` are existing, already copied files) |
| Gate default | closed in every environment; native index ingestion stays disabled unless the Stage B commit is deployed |

### The guard test and its limit

The Stage B commit adds a deployment-file guard in the style of `TestOnlyTheDevDeploymentSetsTheVariable` (NF-3I): exactly one file (`compose.dev.yaml`) may mention the variable and only under the backend service; the base file, PROD overlay, `.env.example`, Dockerfiles, workflows, scripts, the frontend entrypoint and `frontend/config.js` may not; `ENVIRONMENT` stays `development` in the DEV overlay. This is "half (a)" of the procedure document's gate-safety assessment and is the assessment's **recommendation**; the owner approves it together with Stage B. The refusal half ("half (b)": a production process that carries the variable refuses to start) is **not** added: it would contradict the owner-approved requirement that the gate carries no environment-specific behaviour (DEC-225, D3-OD1/D3-OD3) and the tested D3-S2 behaviour.

**Limit, stated plainly.** The base `compose.yaml` loads `.env` into the backend container (`env_file`, `required: false`). A hand-edited `.env` on a server could therefore carry the variable without any repository file doing so, and the repository guard cannot see that. The control for it is observational: after any deployment to any environment, the interpreter list must not include `row_order` unless D3 was released on purpose. The same probe tells Stage A and Stage B apart on DEV.

## 9. Deployment and rollback (procedure refreshed; every step awaits authorisation)

**Stage A (gate closed).** (1) Re-read the live DEV baseline and the rollback target. (2) Owner authorises pushing **one ref only**: `uat/dev-d3-20261219`. (3) Linux CI must be green (backend suite and Compose validation); a failure stops everything. (4) Owner authorises and dispatches Deploy Powerwave (target `dev`, branch `uat/dev-d3-20261219`; the workflow re-runs the backend suite as its own gate). (5) Smoke: `/health` `git_sha` equals the branch tip; `/config.js` `buildVersion` the same with the same three flags; the interpreter list has no `row_order`; an index-only CSV is still refused as before; a known-interval CSV and a COMTRADE recording behave as on `a964f1fe`; Table, RMS, Analysis, Compliance and Event Reconstruction load.

**Stage B (gate open).** (6) Separately authorised push of `uat/dev-d3-gate-20261219`; CI green. (7) Separately authorised dispatch from that branch. (8) Smoke: `/health` equals the gate tip; the interpreter list **includes** `row_order`; the same non-index smoke still passes; then the D3-specific checks and the owner UAT checklist in the procedure document. (9) Hand over to the owner.

**Rollback.** Level 1, close the gate: redeploy Stage A (dispatch from `uat/dev-d3-20261219`). Level 2, full code rollback: dispatch Deploy Powerwave (target `dev`) from `uat/dev-ltr23-20261214`, i.e. `a964f1fe`. Never roll back from `main`. Recordings, calibrations and workspace state live only in backend memory, so a redeploy loses owner UAT sessions in progress and leaves nothing to clean.

**Standing hazard during the D3 DEV window.** `deploy-dev.yml` deploys `main` to DEV automatically whenever CI succeeds on `main`. `main` is 177 commits behind DEV, so any push to `main` during the window would replace DEV with a much older build. **No push to `main` during the D3 DEV window.**

## 10. Confidentiality (DEC-222)

The full-range scan (private deny-list, baseline `a964f1fe`, the reviewed historical allowance applied once) is run over each candidate branch immediately before any push. The deny-list is kept outside the repository and is not named here. The result for each branch is recorded in the release preparation report and in the deployment record.

## 11. Parallel development (IC03)

IC03 stays an independent task: its branch, worktree and owner-UAT runtime were not touched, nothing from IC03 is in the candidate, and the standalone D3 deployment does not depend on IC03 acceptance. IC03 has no branch on `origin` and no deployment is queued, so there is no shared-DEV conflict today. The earlier integration verification requirements are retained unchanged (`D3_S3_HARDENING_2026-12-19.md`, "Verify at integration"). Heavy local runs were avoided on this machine while the IC03 runtime was up.

## 12. Deferred (unchanged; none reopened)

The preparation-ID versus source-ID discovery defect; the known-interval large-index precision assessment; index-gap drawing behaviour; D3 + IC03 combined integration; D3-S4; Event Reconstruction enhancement implementation.

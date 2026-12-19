# D3 — DEV candidate, deployment procedure and feature-gate safety assessment

> **Refreshed 2026-12-19** (see `D3_REREVIEW_CLOSURE_AND_DEV_RELEASE_PREPARATION_2026-12-19.md`). The independent review is complete and the accepted target is `69ffb433` (the original text below named `ac272216` and 2026-12-16 branch names). Live DEV was re-read and is still `a964f1fe`; the section 1 values that changed (16 commits ahead, `main` 177 behind, branch names `-20261219`, the Stage A tip) are updated in place. Added since: (i) the gate-guard test (section 6, half (a)) is part of the Stage B commit, pending the owner's approval of Stage B; (ii) the backend loads a server-side `.env` (`env_file`, optional), which the repository guard cannot see: after every deployment to any environment the interpreter list must not include `row_order` unless D3 was released on purpose; (iii) `deploy-dev.yml` deploys `main` to DEV automatically when CI succeeds on `main`: **no push to `main` during the D3 DEV window**; (iv) push exactly one ref per step (`uat/dev-d3-20261219` first).

Prepared 2026-12-16. Status: **preparation only. Nothing is pushed, merged, deployed or activated; every step below needs the owner's separate authorisation.** D3 is an independent track (owner, 2026-12-16): its DEV deployment does not depend on IC03 or any other development line.

## 1. Verified baseline (read-only checks, 2026-12-16)

| Check | Result |
|---|---|
| Live DEV `GET https://api.dev.powerwave.oruxa.uk/health` | `{"status":"ok","environment":"development","version":"a964f1f","git_sha":"a964f1fed819fc4d382bcff36feb05dbd11446ef"}` |
| Live DEV `/config.js` | `buildVersion` `a964f1fed819fc4d382bcff36feb05dbd11446ef`; `featureFlags`: `nominalFrequencyOverride`, `rmsDisplay`, `tablePageDefault` all true |
| Live DEV gate state | `GET /api/v1/workspaces/<any>/preparation-sources/<any>/time-axis/interpreters` lists `manual, unsupported, absolute_datetime, split_date_time, time_of_day, elapsed_numeric, sample_index, repeated_timestamp_precision_loss`; **no `row_order`** (the pre-D3 code does not know it) |
| Rollback target | `origin/uat/dev-ltr23-20261214` = `a964f1fe`: present on `origin`; CI run `49143390917` (push) and Deploy Powerwave run `49144734896` (workflow_dispatch, target dev) both **success** for that SHA |
| D3 relative to DEV | `a964f1fe` is an ancestor of the accepted target `69ffb433`; **16 commits ahead, 0 behind** (2026-12-19; it was 6 commits to `ac272216` on 2026-12-16): a fast-forward; no conflicts |
| Trees | DEV `backend/app` `f2c136b9f286965d37664e9f8f07a2afd7dae835`, `frontend` `5a8f458ffbd16202c1d6dfb87353b27f7105a91d` (the owner-accepted LTR-2/LTR-3 trees); D3 `backend/app` `44b55846e1cbb8b79f4046c6c716ce8267c1ceba`, `frontend` `de11f7c21d283540697287256684fbe4f1a9883d` |
| `origin/main` | `930c7824` is **177 commits behind DEV** (2026-12-19; 183 on 2026-12-16, which counted the six D3 commits of that date). It is never the baseline and never a rollback target for D3 |

The rollback target must be re-checked immediately before step 2 (the branch tip and its last deploy run), because DEV may have been redeployed by another line in the meantime.

## 2. Two separately identifiable deployment states

The gate and the code are never changed in the same deployment.

| | State A — code, **gate closed** | State B — code, **gate open** |
|---|---|---|
| Branch (proposed names) | `uat/dev-d3-20261219` | `uat/dev-d3-gate-20261219` |
| Commit | the accepted target `69ffb433` plus the documentation-only record commit (fast-forward of `a964f1fe`; no code, configuration or test difference from `69ffb433`) | State A **plus one commit** (see section 3) |
| `git_sha` on `/health` | the Stage A tip's SHA | the gate commit's SHA (different) |
| `INDEX_RECORDING_INGESTION_ENABLED` | not set (closed) | `"1"` on the backend service only |
| Interpreter list | **no** `row_order` | **includes** `row_order` |
| Purpose | Smoke: D3 code changes nothing for any existing behaviour | Owner UAT of index recordings |

Each state is identified by three independent facts: the branch/SHA on `/health`, the `buildVersion` in `/config.js`, and the interpreter list. A state is not accepted unless all three agree.

## 3. The gate-configuration commit (kept separate and auditable)

One commit on top of State A, changing **only**:

* `compose.dev.yaml`: `INDEX_RECORDING_INGESTION_ENABLED: "1"` under the **backend** service `environment` (with a comment naming D3, the owner authorisation and this record). Not under the frontend (the page keeps no gate: it reads the server's interpreter list).
* one test-only addition: a deployment-file guard in the style of `test_nf3b_server_side_release_gate.py` (exactly one file may mention the variable, `compose.dev.yaml`; `compose.yaml`, `compose.prod.yaml`, `.env.example`, Dockerfiles, workflows, scripts and the entrypoint may not; the DEV overlay sets it for the backend only; `ENVIRONMENT` stays `development` there).

No application code changes. Reverting this single commit (or redeploying State A) closes the gate.

## 4. Procedure (each step awaits authorisation)

0. Precondition (met 2026-12-19): the independent (Codex) re-review of the D3-S3 hardening is complete with the three findings resolved and no new blocking finding, and the owner has accepted `69ffb433` technically. A fix would be a new commit, which changes the State A SHA and re-opens this procedure.
1. Re-read live DEV `/health`, the rollback branch tip and its last successful deploy run (section 1). Run the DEC-222 scan with the private deny-list over `a964f1fe..<candidate>`; the one known false positive is covered by the reviewed historical allowance (`7dfe89c8`): the scan must show 0 findings and exactly one allowance applied.
2. Create `uat/dev-d3-20261219` at the Stage A tip (`69ffb433` plus the record commit; fast-forward; no merge commit, no other change) and push **only that branch**. CI runs on push (Linux; the full backend suite, ~12 min). D3 has only run on Windows, so this is its first Linux run: wait for green before anything else.
3. Owner dispatches **Deploy Powerwave** (`workflow_dispatch`, target `dev`, "Use workflow from" = `uat/dev-d3-20261219`). The workflow runs the backend suite again as its own gate, then deploys the branch SHA. (`gh` may not be logged in on this machine: then the owner clicks Run workflow.)
4. **State A smoke (gate closed).** Verify: `/health` `git_sha` = the Stage A tip; `/config.js` `buildVersion` the same and the same three feature flags; the interpreter list has **no** `row_order`; `app` and `frontend` trees match section 1 (identity check); an index-only CSV is still refused with the existing "needs an interval" limitation; a known-interval CSV and a COMTRADE recording upload, display, cursor and export exactly as on `a964f1fe`; Table, RMS, Analysis, Compliance and Event Reconstruction pages load. Record the result; stop if anything differs.
5. Create `uat/dev-d3-gate-20261219` = State A + the single gate commit (section 3); push that branch only; CI green.
6. Owner dispatches Deploy Powerwave from `uat/dev-d3-gate-20261219`.
7. **State B check (gate open).** `/health` `git_sha` = the gate commit; the interpreter list **includes** `row_order`; the same non-index smoke as step 4 still passes (the gate must not change any seconds recording); then the owner UAT checklist (section 7).
8. Record the deployment (run ids, SHAs, trees, smoke and identity results) in a local documentation commit; publish only on the owner's instruction.

## 5. Rollback

| Level | Action | Effect |
|---|---|---|
| 1 — close the gate | Redeploy State A (dispatch from `uat/dev-d3-20261219`), or revert the gate commit and redeploy | `row_order` disappears; new index conversions are refused as before; code stays D3 |
| 2 — full code rollback | Dispatch Deploy Powerwave (target dev) from `uat/dev-ltr23-20261214` (`a964f1fe`) | DEV returns to the owner-accepted LTR-2/LTR-3 build |

Never dispatch a rollback from `main` (177 commits behind DEV). Recordings live only in the backend process memory (`workspace_registry`: in-memory and ephemeral by design); a redeploy restarts the container, so no index recording, calibration or workspace state survives either rollback and nothing on disk needs cleaning. Owner UAT sessions in progress are lost on any redeploy.

## 6. Feature-gate safety assessment (recommendation; nothing implemented)

**Question.** Is the nominal-frequency protection pattern (`NOMINAL_FREQUENCY_MANUAL_OVERRIDE_ENABLED`: accepted only when `ENVIRONMENT=development`, otherwise `load_settings` raises `ConfigurationError` and the process does not start) suitable for `INDEX_RECORDING_INGESTION_ENABLED` during DEV UAT?

The pattern has two halves:

* **(a) a deployment-file guard**: tests pin which files may mention the variable (`compose.dev.yaml` only, plus the page entrypoint for NF) and that the base, PROD overlay and env example do not;
* **(b) a refusal in configuration**: a production process that carries the variable refuses to start.

| Criterion | (a) guard | (b) refusal at start |
|---|---|---|
| **Automated testing** | Pure file-content tests, no runtime coupling; fits CI as is | Works with the isolated test backend (its `ENVIRONMENT` defaults to `development`), but D3-S2 **already tests the opposite on purpose**: `test_d3_s2_index_ingestion.py` asserts the gate is accepted in every environment, and the owner-approved requirement (DEC-225 / D3-OD1, D3-OD3) is *no environment-specific behaviour*. (b) would change a reviewed, accepted test and the reviewed baseline |
| **Configuration portability** | Neutral: it constrains files, not behaviour | Ties the capability to an environment name. When D3 is accepted for release, opening it elsewhere would need a **code change** instead of a configuration change, against the approved requirement; any other environment (staging, a second DEV host, local Docker with `ENVIRONMENT=production`) is refused |
| **Accidental production activation** | Stops the variable entering any deployed file through the repository; does not stop a hand-edited server `.env` | Strongest: a production process cannot start with it. But it relies on `ENVIRONMENT`, which **defaults to `development` when unset** (`config.py`); only `compose.prod.yaml`'s explicit `ENVIRONMENT: production` makes (b) effective, and a misconfiguration becomes an outage rather than a closed feature |

**Recommendation (decision for the owner).**

1. **Adopt half (a) only**, as part of the separate gate commit (section 3). It protects against the realistic accident (the variable entering a base, PROD, example or workflow file) without altering the reviewed, tested gate semantics, and keeps release a configuration change.
2. **Do not copy half (b)** for D3 now. If the owner wants a hard stop for the UAT period, the alternative is a *temporary* (b) added at the gate commit and removed at release; it needs the owner's explicit approval because it changes a tested requirement, and it adds code to the reviewed baseline.
3. Add an observable production check to the release checklist: after any PROD deploy, `GET …/time-axis/interpreters` must not list `row_order` unless D3 has been released on purpose. The same probe is already how states A and B are told apart on DEV.
4. Consider (not decided) a non-fatal startup warning when the gate is open and `ENVIRONMENT` is not `development`.

Nothing in this section changes code, tests or configuration.

## 7. Owner UAT checklist (State B; practical on DEV; wording is judged against DEC-226)

1. **Import without a rate.** Upload a CSV and an Excel file with an ordered index and no sampling interval; **Row order** appears in *Time format*; Go to Powerwave loads the file with no interval error.
2. **Index column and Row order.** A file with its own index column and one without; Row order needs no column.
3. **Waveform.** The axis, ruler and slider read *Sample index*; the group header reads `Sample index · first–last · N source`; zoom, pan and autoscale work.
4. **Cursors and annotations.** A and B are index positions, the difference is **Δ**; add, edit and delete an annotation.
5. **Gaps and repeated indices.** *The index has gaps or repeated values.* appears on **Samples**; the line is drawn straight across a gap (owner decision: acceptable or not).
6. **Recording Details.** Start time, Duration and Sample rate read *Unknown*; **Samples** and **Index range** are shown.
7. **Calculated channels.** An index input for RMS or ROCOF says it needs a time scale and Create stays disabled; an operation that needs no time scale still works.
8. **Restrictions.** Analysis, Compliance, Table, t=0, Elapsed/Absolute and Detect Event each give a plain sentence with no internal term; Event Reconstruction keeps its *Not eligible* card.
9. **Mixed workspace.** A COMTRADE recording beside an index recording, in either order: the COMTRADE recording keeps its own axis, range and time modes.
10. **UI/UX.** Compact, familiar, plain wording; nothing internal reaches the screen.

Known and not part of this UAT: Measurement Groups are empty after a CSV conversion (the separate preparation-ID defect); Manual Phasor shows *Could not reach the backend.* in an empty workspace (pre-existing).

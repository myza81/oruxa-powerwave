# D3 Stage A — DEV deployment record (2026-12-19)

Status: **Stage A (code deployed, native index ingestion CLOSED) is live on DEV and verified. Stage B (gate open), PROD, `main` and IC03 are untouched; Stage B needs the owner's separate authorisation.**

Read with `D3_REREVIEW_CLOSURE_AND_DEV_RELEASE_PREPARATION_2026-12-19.md` (candidate, procedure, rollback) and `D3_DEV_DEPLOYMENT_PROCEDURE_2026-12-16.md`.

## 1. What was deployed

| Item | Value |
|---|---|
| Branch | `uat/dev-d3-20261219` (pushed alone; no other ref) |
| Commit | `a8afe320d58fa73d1e80dcc6714bbe4418364080` = accepted target `69ffb433` plus one documentation-only commit; `backend/app` tree `ff54905b…`, `frontend` tree `3b562d5b…`, identical to `69ffb433` |
| CI (push, Linux) | run `50463531694`, success: Backend tests 19,990 passed, 506 skipped, 0 failed (13m48s); Validate Compose overlays: DEV, PROD and isolation checks passed |
| Deploy Powerwave | run `50465101397` (workflow_dispatch, target `dev`, branch above), success: its own backend gate 19,990 passed, 506 skipped; "Powerwave backend is healthy. Deployment successful." |
| Rollback target | `origin/uat/dev-ltr23-20261214` = `a964f1fe` (CI `49143390917`, deploy `49144734896`), re-confirmed before the dispatch |

Pre-deployment checks (all passed): remote branch at the CI-verified commit; CI success; DEV still `a964f1fe`; no `row_order`; rollback branch at `a964f1fe`; nothing running or queued; target `dev`; IC03 runtime separate (local ports only).

## 2. Effective state after deployment

* `GET /health`: `status ok`, `environment development`, `git_sha a8afe320d58f…`.
* DEV `config.js`: `buildVersion` the same SHA; flags `nominalFrequencyOverride`, `rmsDisplay`, `tablePageDefault` all true, as before.
* **Gate closed:** the interpreter list is exactly the pre-D3 eight (`manual … repeated_timestamp_precision_loss`), **no `row_order`**; `row_order` is refused as an unknown interpreter. `INDEX_RECORDING_INGESTION_ENABLED` is set nowhere in the repository's deployment files; the host-side `.env` hazard is covered by this very probe.

## 3. Smoke test (API level, synthetic fixtures, throw-away workspace deleted afterwards)

The same script ran against DEV **before** (`a964f1fe`) and **after** (`a8afe320`) the deployment and the results were compared.

| Check | Before | After |
|---|---|---|
| Interpreter list | 8 ids, no `row_order` | identical |
| COMTRADE upload, channels (3 analog), waveform (2,000 points, 0–1.999 s), cursor values (sample times), table window | all 200 / 201 | identical, same response keys |
| Known-interval CSV (sample index + confirmed interval): convert, waveform (400 points, 0–0.399 s), cursor | 200 | identical |
| Known-interval Excel: convert, waveform, cursor | 200 | identical |
| Index-only CSV (no interval) | 409 `conversion_requires_interval` | identical |
| `row_order` request | 400 `invalid_time_axis_configuration` (pre-D3: empty column list) | 400 `unknown_time_axis_interpreter` (D3 closed gate: answers like an unregistered interpreter, by design; still refused) |
| Frontend static assets | — | `/`, `index.html` (4.28 MB, carries the D3 functions), `table-page.js`, `table-data.js`, `theme.css`, `config.js`: 200 |

The single difference is the intended D3 closed-gate wording. **Not exercised:** browser-level pages (Table, RMS, Analysis, Compliance, Event Reconstruction) and a Linux browser run: only static delivery was checked; backend container logs are not readable from this machine, so "no new startup errors" is evidenced by the successful health check and clean API behaviour, not by log inspection. TLS verification was disabled in the smoke script because the machine's Python trust store lacks the corporate inspection root; traffic was synthetic data to the project's own DEV.

## 4. Unaffected

PROD health (`environment production`) and its `config.js` are unchanged; `main` is still `930c7824` and was not pushed; no Stage B branch exists on `origin`; no DEV deployment ran other than this one; the IC03 owner-UAT runtime (local ports) was not touched.

## 5. Next and rollback

Stage B (separate push and dispatch of `uat/dev-d3-gate-20261219`, locally prepared at `b978a93b`) awaits the owner. Rollback: redeploy Stage A (already live) closes any gate; full rollback = dispatch Deploy Powerwave, target `dev`, from `uat/dev-ltr23-20261214`. Never from `main`.

## 6. Stage B publication and CI (owner-authorised 2026-12-19; Stage B is NOT deployed)

* The owner approved the DEV-only deployment-file guard and authorised pushing `uat/dev-d3-gate-20261219` only. Pushed at `b978a93b1078973d7bbb33d27bcf9a97baf8249e` = Stage A `a8afe320` plus two files (`compose.dev.yaml`, `backend/tests/test_d3_dev_index_gate_deployment_guard.py`); `backend/app` and `frontend` trees unchanged (`ff54905b…`, `3b562d5b…`); the gate variable is in no PROD, base, example, workflow or script file; scan `a964f1fe..b978a93b` 0 findings, 1 allowance. The push triggered only CI (the sole automatic DEV deployment is `main` via `deploy-dev.yml`).
* CI run `50467557442` (push), success: Backend tests **20,000 passed, 506 skipped, 0 failed** (the 10 extra tests are the new guard; includes the guard and the unchanged NF/Table-page guards); Validate Compose overlays: DEV overlay, PROD overlay and "DEV and PROD render as isolated projects" passed.

## 7. Stage A live browser smoke (gate closed, `a8afe320`; Chromium, normal TLS verification, synthetic COMTRADE)

All steps passed: the app loads over verified TLS with the Stage A build; upload lists the recording; waveform renders with channel selection (3 analog channels, 2 selected, 2 traces); the group header is a physical-time header (no "Sample index"); Absolute and Elapsed controls enabled and switch; cursor A/B shows a readout with a ΔT; the pane RMS control answered 200 and returned to the instantaneous waveform; the Table, Analysis, Compliance and Event Reconstruction pages open; the interpreter list has no `row_order`. 0 console errors, 0 page errors, 51 of 51 API responses below 400. Two requests ended `ERR_ABORTED` (a channel waveform fetch superseded by the RMS representation switch, and a phasor-diagram request cancelled by page navigation): client-side cancellations, not server failures; they were not compared against a pre-D3 baseline run. This is a proportionate smoke, not the browser regression suite; no Firefox/WebKit and no Linux browser run.

## 8. Readiness

Live DEV is still `a8afe320`; Stage B is not deployed; Stage A is the immediate gate-closed rollback target and `a964f1fe` (`uat/dev-ltr23-20261214`) the full rollback target; nothing running or queued; PROD `/health` unchanged; the IC03 runtime was not touched.

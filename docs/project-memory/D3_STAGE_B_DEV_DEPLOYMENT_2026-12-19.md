# D3 Stage B — DEV deployment record (2026-12-19)

Status: **Stage B (native index ingestion gate OPEN, DEV only) is live on DEV and smoke-tested. Nothing was rolled back. PROD, `main`, and the IC03 owner-UAT runtime are untouched. Awaiting owner UAT.**

Read with `D3_STAGE_A_DEV_DEPLOYMENT_2026-12-19.md` (code deployed, gate closed), `D3_REREVIEW_CLOSURE_AND_DEV_RELEASE_PREPARATION_2026-12-19.md` (candidate, procedure, rollback) and `D3_OWNER_UAT_GUIDE_2026-12-19.md` (what to try).

> **Correction, 2026-12-19 (owner finding D3-UAT-001) — the browser smoke in section 4 was described inaccurately.** It said the D3 browser smoke was "driven through the real Preparation page" and that the Excel/CSV files were "converted through the Preparation page". What was true: in `b978a93b` there is **no way into the Preparation page for a CSV or Excel file** (UX-3 removed the Recording Events table on 2026-11-20; pre-existing, not a D3 regression), so the smoke script **opened that page by calling an application function** (`openDataPreparationWorkspace`), set header, data region, column roles, quantities and units through the API, and only the time-format choice, **Save Time Axis** and **Go to Powerwave** were clicked. The smoke therefore proved the preparation page and conversion, **not** that a person can reach them, and the statement in the first version of this record and in the owner guide that Upload opens the page was wrong. The original wording below is kept unchanged for the audit trail. Root cause, the owner-approved correction and its UI-only tests: `D3_UAT_001_PREPARATION_ENTRY_2026-12-19.md` (local, not deployed; `b978a93b` is still what runs on DEV).

## 1. What was deployed

| Item | Value |
|---|---|
| Branch | `uat/dev-d3-gate-20261219` (already on `origin`, pushed alone earlier) |
| Commit | `b978a93b1078973d7bbb33d27bcf9a97baf8249e` = Stage A tip `a8afe320` plus one commit: `INDEX_RECORDING_INGESTION_ENABLED: "1"` under the **backend** service of `compose.dev.yaml`, and the deployment-file guard test. No application code differs from Stage A. |
| CI (push, Linux) | run `50467557442`, success |
| Deploy Powerwave | run `50469222436` (workflow_dispatch, target `dev`, that branch), success: Backend tests job and Deploy to dev job both green. https://github.com/myza81/oruxa-powerwave/actions/runs/50469222436 |
| Rollback targets (unused) | Level 1 (close the gate): `uat/dev-d3-20261219` @ `a8afe320`. Level 2 (full): `uat/dev-ltr23-20261214` @ `a964f1fe`. Never `main`. |

Pre-deployment checks, all passed before dispatch: remote branch at the exact CI-verified commit; CI success; live DEV `a8afe320` with the gate closed (no `row_order`); both rollback branches present on `origin` at their recorded SHAs; no workflow running or queued; target `dev`; IC03 runtime still listening on its own local ports (31700/31701).

The gate was activated only through the approved DEV Compose configuration carried by the deployed commit. No host-side environment change was made and no production code was modified.

## 2. Effective state after deployment

* DEV `GET /health`: `status ok`, `environment development`, `git_sha b978a93b1078…`.
* DEV `/config.js`: `buildVersion` the same SHA; feature flags unchanged (`nominalFrequencyOverride`, `rmsDisplay`, `tablePageDefault`).
* **Effective gate: OPEN.** The interpreter list is the pre-D3 eight plus `row_order` (nine). This is the observable probe, so a host-side `.env` cannot hide the state.
* PROD: `/health` is still the skeleton (`status ok`, `environment production`, no `git_sha`); the interpreter route answers 404, i.e. PROD carries no D3 code and no interpreter route. This is "PROD unchanged", not a claim about a PROD gate setting.
* IC03 owner-UAT runtime: still listening on 31700/31701 and serving, not touched.

## 3. Smoke test, existing functionality (repeat of the Stage A smoke)

The Stage A API script (flipped in exactly two places) and the Stage A browser script (build and gate assertions updated) were rerun against DEV and the API results diffed against the Stage A results.

| Check | Result |
|---|---|
| COMTRADE upload, channels, waveform (2,000 points, 0–1.999 s), cursor values, table window | identical to Stage A |
| Known-interval CSV and Excel (400 points, 0–0.399 s, cursor) | identical (statuses, counts and ranges) |
| Index-only CSV with no interval | **was** 409 `conversion_requires_interval`; **now** converts (the intended D3 change) |
| `row_order` request | **was** 400 unknown interpreter; **now** 200 (the intended D3 change) |
| Browser: COMTRADE upload, waveform, header in seconds (no "Sample index"), Absolute/Elapsed enabled and switching, cursor readout in seconds, RMS on the pane (backend 200), Table, Analysis, Compliance and Event Reconstruction pages open | all pass |

The only differences are the two intended flips plus the build and gate values. (One cosmetic difference in the script output: Stage A's script read `coordinate_basis` from the wrong response field and printed null; the corrected lookup prints `seconds` for these recordings. Every value, count and status is identical.)

## 4. D3-specific live smoke (synthetic fixtures only; throw-away workspaces deleted afterwards, all 204)

API script: 40/40 checks pass. Browser (Chromium, real DEV, normal TLS verification, driven through the real Preparation page): 52/56 on the first run; the four failures were defects in the smoke script itself (a hidden element clicked while on another page, a title read before the refusal response arrived, a wrong expected panel count after a reload, and a Calculated Channels drawer left open whose backdrop covered the navigation). Each was reproduced, corrected in the script and rerun green (11/11), with no product change. Final: **every check passes**.

| Owner item | Evidence |
|---|---|
| 1 CSV and Excel with valid indices and no sampling interval import | API and through the Preparation page: no limitation shown, Convert works, Waveform opens. CSV 300 samples; Excel 60 samples. |
| 2 Explicit Row order with no coordinate column | CSV (120 rows) and Excel (50 rows): numbered 1..N in file order; header `Sample index · 1–120 · 1 source`. |
| 3 Original indices, gaps, genuine repeats preserved | Waveform time array equals the file's exactly (start 5000, one gap of 40, one repeated index, end 5338); Excel 200..274 with its gap; cursor on the repeated index is deterministic and returns a real sample; outside coverage reads nothing. |
| 4 Waveform shows Sample index, not time | Axis title `Sample index`, ruler ticks plain numbers, header `Sample index · 5000–5338 · 1 source`, no seconds/ms/Hz wording on any timing surface. |
| 5 Absolute/Elapsed unavailable on index-only | Both buttons disabled and unpressed, tooltip `Needs a time scale`; in a mixed workspace they stay available for the seconds recording. |
| 6 Cursor readouts use index coordinates | A 5100.37, B 5250, Δ 149.63; channel reading at A is a real sample; no time units. Zoom narrows within the extent; autoscale returns to 5000–5338. |
| 7 Recording Details honest | Start time, Duration, Sample rate read `Unknown`; Samples `300` (tooltip: index has gaps or repeated values); Index range `5000 – 5338` (Difference: 338). |
| 8 Timing-dependent operations restricted | RMS, ROCOF, Detect Event, alignment and t=0 refused with the typed reason `no_physical_time_scale`; Table window refused as not yet supported; the pane's RMS control and the calculated-RMS editor say `RMS needs a time scale…` and Create is disabled; Analysis and Compliance each show one plain line; Detect Event shows one plain sentence with Accept disabled. |
| 9 Ordinary quantities and eligible calculated channels | Channel keeps its unit (A); an RMS request on the pane falls back to the recorded values; a `multiply_constant` calculated channel is created (201) and displays on the Sample index axis. |
| 10 Single-sample and all-equal index | Both display (single sample 5000 → 1 point; all-equal 7,7,7 → 3 points, none merged); headers `Sample index · 5000 · 1 source` and `Sample index · 7 · 1 source`; cursor reads the sample on the coordinate and nothing off it; Excel single row also displays. |
| 11 Physical-time recordings alongside | COMTRADE beside an index recording in both display orders: separate time groups, `Time (s)` vs `Sample index`, `["absolute","elapsed"]` modes kept, COMTRADE waveform unchanged (2,000 points, 0–1.999 s) and its RMS eligibility unaffected. |
| (extra) backward index | Refused as a coordinate with `conversion_not_ready`, never converted silently; Convert is not offered. |

Observed and not defects of this deployment: the refused requests above are the only 4xx responses and the only browser console errors (a 400 for the refused RMS/Detect Event); one `phasor-diagram` request aborted on page navigation (existing behaviour).

## 5. Not exercised, stated plainly

* Chromium only; no Firefox/WebKit run. No full regression suite was repeated (instructed).
* *(See the correction at the top: the Preparation page was opened by an application call, not by clicking, because no way in existed.)* Excel own-index and Excel Row order were converted through the Preparation page (own-index also displayed in the Waveform); the single-row Excel was converted through the API only. In all browser flows the column-role steps (header, data region, roles, quantity, unit) were set through the supported API; the time-format choice, Save Time Axis and Go to Powerwave were clicked in the real page.
* Annotations on an index recording, export, and the Table were not exercised beyond the refusals above (the Table is documented as not yet available for index recordings).
* Backend container logs are not readable from this machine; "no new startup errors" is evidenced by the successful health check, the gate probe and clean API behaviour.
* Linux CI ran the full backend suite for this commit (run `50467557442`); the deploy workflow ran it again as its own gate.
* TLS verification was disabled in the Python API script only (the machine's Python trust store lacks the corporate root); the browser script ran with normal verification.

## 6. Rollback status

None needed. The two rollback levels remain authorised and available (section 1). After any rollback the effective gate must be re-probed (the interpreter list) rather than assumed. Recordings and workspaces live only in backend memory, so a redeploy ends any owner UAT session in progress.

## 7. Boundaries respected

No production deployment or PROD gate activation; no push or merge to `main` (the standing hazard that `deploy-dev.yml` redeploys `main` to DEV on CI success still applies: **no push to `main` during the D3 DEV window**); IC03 branch, worktree and runtime untouched and not integrated; no D3-S4, no Event Reconstruction enhancement, no unrelated corrections. This record and the owner guide are local documentation on the feature branch only; nothing is pushed.

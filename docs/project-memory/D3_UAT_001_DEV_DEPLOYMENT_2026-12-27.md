# D3-UAT-001 - DEV publication and owner UAT handover (2026-12-27)

Status: Owner-authorised standalone DEV publication complete. Candidate `3dccce219a9d45eaaf7cd4c665f2c10d4790ac8e` is live on DEV at `https://dev.powerwave.oruxa.uk/`. Backup branches retained. No merge to main. No PROD deployment. No subsequent ER implementation.

## 1. Deployed build

- DEV URL: https://dev.powerwave.oruxa.uk/ (API: https://api.dev.powerwave.oruxa.uk/)
- Deployed commit: `3dccce219a9d45eaaf7cd4c665f2c10d4790ac8e`
- Verified by:
  - `/config.js` buildVersion = `3dccce219a9d45eaaf7cd4c665f2c10d4790ac8e`
  - `/health` git_sha = `3dccce219a9d45eaaf7cd4c665f2c10d4790ac8e`, version = `3dccce2`, environment = `development`
- Feature flags served to the frontend: `nominalFrequencyOverride: true`, `rmsDisplay: true`, `tablePageDefault: true` (unchanged from the previous DEV baseline).
- Native-index ingestion gate: open on DEV via `compose.dev.yaml: INDEX_RECORDING_INGESTION_ENABLED: "1"` (preserved from the pinned baseline). Effective on live DEV: the sample-index Time Axis interpreter accepted the D3-01 conversion through the UI in the post-deployment smoke.

## 2. Published branches

- Remote release branch: `origin/uat/dev-d3-uat-001-20261227` -> `3dccce21`
- Local candidate: `candidate/uat-dev-d3-uat-001-20261227` -> `3dccce21` (not pushed to that name; the remote name is `uat/dev-d3-uat-001-20261227`).
- Local fix branch: `fix/d3-uat-001-prep-entry-20261219` -> `81238e74`
- Backups retained until owner acceptance:
  - `backup/d3-uat-001-before-squash-20261226`
  - `backup/d3-uat-001-candidate-before-workspace-isolation-20261227`
  - `backup/d3-uat-001-candidate-before-lifecycle-20261227`
  - `backup/d3-uat-001-candidate-before-postrender-20261227`
  - `backup/d3-uat-001-fix-before-hardening-20261227`

## 3. Release gate results

- CI run `52109049531` on `uat/dev-d3-uat-001-20261227`: both jobs success.
  - Validate Compose overlays: success
  - Backend tests: success
- Deploy run `52111204086` (Deploy Powerwave, target `dev`, ref `uat/dev-d3-uat-001-20261227`): both jobs success.
  - Backend tests: success
  - Deploy to dev: success
- Confidentiality scan on the whole candidate range `a964f1fe..3dccce21` with the approved baseline `a964f1fe` and the 922-term private deny-list `sha256 f9705f57b112a8aea3d87b91cdc623e43950e1b59dbb687c32470ded0b33a532`: 0 findings. Scanner, deny-list and baseline allowances unchanged.

## 4. Pre-publication live-baseline check

Live DEV before the deployment:
- `/config.js` buildVersion = `b978a93b1078973d7bbb33d27bcf9a97baf8249e` (the pinned Stage B baseline, unchanged since 2026-12-19).
- No other authorised DEV deployment superseded that baseline between acceptance and publication.

## 5. Post-deployment smoke on live DEV

Playwright Chromium against `https://dev.powerwave.oruxa.uk/` (configured in `browser-tests/playwright.d3-uat-001-dev-smoke.config.js`, spec `browser-tests/d3-uat-001-dev-smoke.spec.js`). All interactions through visible UI controls: no `page.evaluate` navigation, no API shortcut.

3/3 pass:
- Scenario 1 - D3 UAT fixture `d3_01_index_gap_repeat.csv`: Upload New -> Upload & Prepare -> Data Preparation opens -> Cancel back -> pending row visible -> re-open via Prepare Data -> Data Preparation opens on the same file -> header 1 / data-start 2 / columns Time+Current+Voltage / Time Axis `sample_index` -> Convert -> lands on the waveform view -> Recording Details -> converted recording present once, pending entry gone.
- Scenario 2 - D3 UAT fixture `d3_03_index_gap.xlsx`: Upload -> Prep opens -> Cancel -> pending visible -> re-open via Prepare Data -> Prep opens on the same workbook.
- Scenario 3 - existing COMTRADE `compliance_smoke_three_phase.cfg/.dat`: Upload -> lands as a converted recording in the hierarchy, not pending.

The scenario 1 recording is the live sample-index conversion; it is the owner's to delete (or keep) during UAT.

## 6. Owner UAT checklist

All steps are through the actual UI. If anything cannot be done through visible controls, that is itself a finding.

1. Open https://dev.powerwave.oruxa.uk/. Confirm the version footer or `/health` returns `3dccce2`.
2. Go to Recording Details.
3. For each CSV fixture below: Upload New -> format CSV -> Upload & Prepare -> Data Preparation opens on the file -> Cancel -> the file appears as a pending row -> click the pending row -> Prepare Data -> Data Preparation re-opens -> configure (see per-fixture notes) -> Go to Powerwave.
4. For each Excel fixture: Upload New -> format Excel -> Upload & Prepare -> same flow, configure, convert.
5. For a COMTRADE pair: Upload New -> format COMTRADE -> Upload & Import -> the recording appears in the hierarchy directly, no pending entry.

### 6.1 D3 UAT fixtures and expected outcomes

Fixture location in the Git tree: `docs/project-memory/d3-uat-fixtures/`. Each fixture tests the original D3-UAT-001 failure: without the correction, the uploaded file had no row and no way back into Data Preparation; with the correction, all of these are completable through the UI alone.

| Fixture | Kind | Expected Time Axis | Expected after Convert |
|---|---|---|---|
| `d3_01_index_gap_repeat.csv` | sample-index with gaps and repeats | `Sample index` | one converted recording; pending row gone |
| `d3_02_row_order_only.csv` | no usable index column | `Row order` | one converted recording; pending row gone |
| `d3_03_index_gap.xlsx` | sample-index with gaps | `Sample index` | one converted recording; pending row gone |
| `d3_04_row_order_only.xlsx` | no usable index column | `Row order` | one converted recording; pending row gone |
| `d3_05_single_sample.csv` | single data row (edge) | `Sample index` or `Row order` | expected: Convert refused with a clear message (single-sample records cannot be converted). The UI stays usable; Cancel returns to Recording Details |
| `d3_06_all_equal_index.csv` | all index values identical | `Row order` | one converted recording; pending row gone |
| `d3_07_backward_index.csv` | index values decreasing | `Row order` | one converted recording; pending row gone |

For `d3_01` and `d3_03` the Time Axis has native sample-index support because the DEV gate is open.

### 6.2 COMTRADE regression

Use any recent COMTRADE pair in the owner's library (the BEN or relay samples, stored outside the repository per DEC-222). Expected: the recording lands directly in the hierarchy, no pending entry, waveforms open as before.

### 6.3 Interactions to exercise

- Pending-file visibility: after Cancel, the uploaded file must appear as a pending row under Needs Preparation.
- Cancel and resume: Cancel must leave the file pending and never strand the Data Preparation page. Clicking the pending row and then Prepare Data must re-open Data Preparation on the same file with saved field values restored.
- Conversion: Convert must land on the waveform view and remove the pending row.
- Re-upload of the same file: starts a new preparation session with its own `source_id`; the earlier pending row is independent.
- Switching workspaces during an upload or a refresh: the file must not leak into a different workspace (addressed by the async lifecycle contract; nothing new is exposed in the UI).

## 7. Known limitations

- Single-sample `d3_05` cannot be converted; see the expected outcome above.
- DEV storage is shared. The owner may remove the UI-smoke artefacts (one converted recording from `d3_01`) via the normal Remove controls if they would clutter UAT.
- No new feature-flag surface was added; the three DEV-only flags that were already on remain on.

## 8. Rollback

- Rollback target: the pinned Stage B baseline `b978a93b1078973d7bbb33d27bcf9a97baf8249e` on `origin/uat/dev-d3-gate-20261219` (last successful DEV deployment run `50469222436`).
- Mechanism: dispatch `Deploy Powerwave` with target `dev` and ref `uat/dev-d3-gate-20261219` (same procedure used for the previous rollback window; see `d3_dev_release_candidate_20261219` / `d3_stage_b_dev_deploy_20261219`).
- Also safe to roll back to: any prior `uat/dev-*` deployment that your rollback policy covers (the DEV deployment history is in the Actions tab).
- The DEV ingestion gate stays open under both the current build and the rollback target.

## 9. Scope boundaries honoured

- The sole production change against `b978a93b`: `frontend/index.html` (one file; 426 insertions, 41 deletions). Compose overlays, backend config, frontend config, feature-gate guard, and the backend code paths outside the preparation+refresh frontend lifecycle are unchanged.
- Calculated Channels IC03 / 2G integration work: not touched. No code from that workstream is included. Its own runtime on 31700/31701 is untouched.
- Sidebar-navigation redesign: not touched.
- Event Reconstruction: not touched.
- Deny-list, scanner, baseline allowances: unchanged.

## 10. Next

- Owner UAT, directly on the live DEV URL above.
- After UAT acceptance, delete backup branches and remove the `.local-data/d3-s1` worktree per the usual closeout. No merge to main is in this authorisation; a separate authorisation would open that.

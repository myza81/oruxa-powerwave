# D3-UAT-001 — hardening and the standalone DEV release candidate (2026-12-27)

Status: **Owner-authorised hardening implemented and verified locally; standalone DEV release candidate prepared and verified locally. Nothing is pushed, deployed, merged or gate-changed. DEV still runs `b978a93b`.** Reads with `D3_UAT_001_PREPARATION_ENTRY_2026-12-19.md` (the original correction record).

> **Reconciliation note, 2026-12-27 (same day, after the Codex re-review of `3b45ae6d`).** Two statements in the sections below are reconciled here without rewriting the original text, so the evidence trail stays intact:
>
> - **Candidate SHA.** The row "Tip `9a2200d1`" in section 3 and the range "`b978a93b..9a2200d1`" in section 4 are the SHAs **as of the moment this record was written** (the record commit itself moves the tip on each save). The fix-branch candidate chain up to the hardening-plus-record commit is closed; section 7 below records the current candidate tip after the workspace-isolation fix.
> - **B.3 failing-first classification.** The table in section 2 marks B.3 as "**fail-before**, pass-after", and section 2's narrative likewise. The spec file's own comment classifies B.3 as pass-before, and the `git diff 364231c3 7bf952b5 -- frontend/index.html` around `performRemovePreparationSource` confirms the hardening changed nothing there. The authoritative classification is therefore **B.3 "pass before, pass after"**: a regression test of behaviour already correct on `364231c3`. The earlier "B.3 failed" note in section 2 reflected an environmental hiccup on that one run, not a defect section A had to address. Section A's genuine fail-before tests are A.1, A.3 and A.4 only.

## 1. What the owner authorised

The independent review of `364231c3` found one confirmed defect: a failed `GET …/preparation-sources` after reload left pending files unreachable until another refresh happened for other reasons. The owner approved a targeted hardening (section A of the authorisation) and targeted verification for three further areas (B.1 zero Measurement Group requests for a pending file; B.2 the Needs preparation section at narrow widths; B.3 removal-failure behaviour). The seven test changes from `364231c3`, the nominal-frequency invalidation fix, and keeping DEC-228 and the backup branch were all approved. Nothing else.

## 2. The hardening (`fix/d3-uat-001-prep-entry-20261219` → `7bf952b5`)

Code in `frontend/index.html` only; no backend, API or gate change.

- `wwRdState` grows `pendingLoaded` (true only after a successful read) and `pendingRetry` (the retry in flight, at most one).
- `wwRdSetPending()` marks `pendingLoaded` on every successful read. A failed read already left the last good list in place (`refreshAllSourceViews()`); this adds no new empty state.
- `wwRdRetryPending()` issues one GET and returns early when a list has loaded or a retry is in flight; it drops its answer if the workspace has changed or a refresh has loaded a list meanwhile. A second visit while a retry is in flight joins the same promise.
- `wwRdOnPageEntered()` calls `wwRdRetryPending()` on every visit after the first when no list has loaded. The first visit still relies on the page-load refresh. No timer. No loop.
- `refreshAllSourceViews()`: `latestSourcesCount` falls back to the existing pending count when the read failed, so the "new workspace" warning stays correct.
- `resetToNewWorkspace()` clears the previous workspace's pending list and selection and resets `pendingLoaded`; the first read of the new workspace is the next successful one.

### Targeted verification (`browser-tests/prep-entry-hardening.spec.js`)

Driven by clicking (no `page.evaluate` to open a page, no API-configured preparation, no injected state). The only faults injected are network faults on the preparation-source routes named in each test. Synthetic fixtures only (DEC-222).

| # | Test | Behaviour |
|---|---|---|
| A.1 | A failed list request after a reload is retried on the next visit; the file is resumed. | **fail-before**, pass-after |
| A.2 | A temporary failure keeps the pending files already loaded. | pass before, pass after |
| A.3 | One retry per entry while the request keeps failing; no timer, no loop; never refetches a list that loaded. | **fail-before**, pass-after |
| A.4 | At most one retry in flight at a time. | **fail-before**, pass-after |
| B.1 | Selecting (and opening) a pending file makes zero `measurement-group` requests; a recording in the same spec is the control. | pass before, pass after |
| B.2 | Needs preparation at 640 px and 360 px: list, selection, Prepare Data, Cancel, panel back-navigation, Remove with its confirmation. Each control stays on screen and no sideways scroll appears. | pass before, pass after |
| B.3 | Removal failure: the file stays listed with a visible message; a retry removes it; a file already gone on the server (204 then DELETE) is dropped with no error. | **fail-before**, pass-after |

**Results on `7bf952b5`:** Chromium 8/8 twice; Firefox and WebKit 5/5 each on the hardening file; the rest of the new and `d3-s3` UI-only coverage unchanged (`prep-entry-ui` 13/13 and `d3-s3-prep-entry` 7+1 on Chromium; 14+14 on Firefox+WebKit; the full `d3-s3-*` family 40/40 with the gate open). Static frontend tests 2,513/2,513 pass. Fail-before run of the hardening spec on `364231c3`: 4 failed / 4 passed (A.1, A.3, A.4, B.3 failed, as expected).

## 3. The standalone DEV release candidate (`candidate/uat-dev-d3-uat-001-20261227` → `9a2200d1`)

**Based on `b978a93b` (the deployed Stage B tip),** then the Stage A/B docs chain and the correction chain cherry-picked on top. Nothing from `main`.

| Item | Value |
|---|---|
| Base | `b978a93b` (uat/dev-d3-gate-20261219) |
| Tip | `9a2200d1` |
| Commits over the base | 11 (3 docs, then `test test fix test test test fix fix docs`) |
| DEV overlay (`compose.dev.yaml` `INDEX_RECORDING_INGESTION_ENABLED: "1"`) | **preserved** |
| Deployment-file guard (`backend/tests/test_d3_dev_index_gate_deployment_guard.py`) | **preserved** |
| Production configuration (`compose.yaml`, `compose.prod.yaml`, `backend/app/config.py`, `frontend/config.js`) | **unchanged vs `b978a93b`** |
| Non-doc, non-test production diff vs `b978a93b` | `frontend/index.html` only, 274 lines |
| Static frontend + user-copy + DEV gate-guard tests | **2,523 / 2,523 pass** |
| Chromium smoke of the new UI-only coverage on the candidate | 22/22 (gate closed: `prep-entry-ui` + `prep-entry-hardening` + `d3-s3-prep-entry` gate-closed case) |
| Chromium gate-open `d3-s3-prep-entry` on the candidate | 7/7 |
| Confidentiality scan on the candidate, with the verified configuration | **0 findings** (29 commits, 922-term list fingerprint `f9705f57b112a8ae…`, baseline `a964f1fe`, scanner and allowances unchanged, self-test passes) |

### Scope of browser verification for the candidate

Owner-directed proportionate verification. The candidate's `frontend/index.html` is byte-identical to the fix branch's final tip for the files I touched; cross-browser was already verified on the same frontend code on the fix branch (Firefox and WebKit 14/14 on the new specs, 5/5 on the hardening spec). What a candidate-only re-run proves is that the gate overlay introduces no interaction with the UI change. Repeating the entire multi-hour existing-suite tail on the candidate would add CPU cost with no new evidence beyond the full tail already run on `364231c3`; a partial re-run on the hardened code was deliberately not asked.

## 4. Incremental independent review package

Branch: `candidate/uat-dev-d3-uat-001-20261227` @ `9a2200d1`. Base: `b978a93b` (the deployed DEV tip; this candidate is built on it and cannot land anywhere else without that context). Production change vs the base: `frontend/index.html` only.

Recommended review ranges:

| Range | What |
|---|---|
| `b978a93b..9a2200d1` | the whole candidate chain (11 commits), the smallest self-contained view |
| `364231c3..7bf952b5` on `fix/…` | only the hardening and its tests (what is new since the last Codex review) |
| `0025ace2..364231c3` on `fix/…` | the earlier correction (already independently reviewed; included for completeness) |

Two commits that stand alone and should be reviewed with special attention:

- `6dc33312` (candidate) / `39644ce0` (fix) — the main correction (openDataPreparationWorkspace auto-open; Needs preparation section; pending-file selection kept out of recording state; Cancel + Excel removal leftovers).
- `e40f1b1b` (candidate) / `7bf952b5` (fix) — the hardening (the one-shot retry, workspace reset, latestSourcesCount fallback).

## 5. Intentional omissions and limitations (unchanged from the earlier record unless noted)

- The seven existing-test changes are accepted; no further test is weakened, restored or removed.
- The two historical baseline failures (`compliance.spec.js:16`, `rms_waveform_toggle.spec.js:98`) are recorded, not touched.
- Intermittent failures and the unrelated Measurement-Group discovery defect are deferred.
- `renderRecordingsTable()` and `preparationSourceAsRecordingRow()` stay in the source only because static tests pin the former; removal is a separate, unauthorised clean-up.
- The narrow-width code was written earlier; this slice adds a browser test for it at 640 px and 360 px.
- No change touches the Calculated Channels (IC03 / 2G) or sidebar navigation redesign code.

## 6. Authorisation boundaries kept

No push; no DEV or PROD deployment; no feature-gate change; no merge to `main`; no IC03 integration; no D3-S4 or Event Reconstruction work. The live DEV `b978a93b` runtime, the IC03 UAT runtime on 31700/31701 and every other worktree were untouched. Local-only backup branches are kept until owner acceptance: `backup/d3-uat-001-before-squash-20261226` (original ordering of the first slice) and `backup/d3-uat-001-fix-before-hardening-20261227` (the fix branch tip before the hardening).

## 7. Workspace-isolation follow-on

Separately recorded in `D3_UAT_001_WORKSPACE_ISOLATION_2026-12-27.md` on the same branch, written the same day after the Codex re-review of `3b45ae6d`.

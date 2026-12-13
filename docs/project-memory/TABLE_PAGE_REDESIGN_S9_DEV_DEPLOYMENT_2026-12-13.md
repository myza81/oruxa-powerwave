# Table Page Redesign — S9 on DEV for consolidated S8 / S9 owner UAT (2026-12-13)

Status: **DEPLOYED TO DEV; consolidated owner UAT pending.** Authority: owner instruction of 2026-12-13 ([DEC-221 Amendment 38](DECISIONS.md)). This record is local (not pushed) so that the deployed commit stays the tip of the published UAT branch.

## 1. Identity

| Item | Value |
|---|---|
| Deployed commit | `c8b5b7420e46f70fa726e5f96bc48bed2a87d155` |
| Published branch | `uat/dev-table-s9-20261213` (created by this publication; branch tip = the deployed commit) |
| Local branch | `feature/table-s9-final-hardening` (tip = the same commit when this record was written; this record is added on top locally) |
| `backend/app` tree | `5a889e969e4a756bb77edf6e8f572e7eb63ddf3f` (unchanged since S9-2) |
| `frontend` tree | `190600250c67302ae7f890f25807795439b95dec` (unchanged since S9-2) |
| CI run (exact SHA) | 49080183897 — Backend tests: success; Validate Compose overlays: success |
| Deploy run | 49081406132 — Deploy Powerwave, `target=dev`, ref = the UAT branch: Backend tests (gate): success; Deploy to dev: success |
| `main` | unchanged (`930c78243fbb34d6e2840ab2d77bbcc2304fd1ae`) |
| PROD | unchanged (health skeleton only: no commit identity, no feature flags in its `config.js`) |

## 2. Publication scan (DEC-222, corrected scanner, private deny-list, fail-closed)

Range `origin/uat/dev-table-s8-20261212..c8b5b74` — 8 commits, 922 private terms, 10 generic rules:

* **0 generic-rule findings; 0 binary files; 0 unassessable content; 0 binary-classified text needing text-mode scanning.**
* Against `origin/main` as baseline: 29 findings, **all one deny-list term and no other**: one of the three project / governance labels the owner accepted as non-confidential on 2026-12-13 (Amendment 37), in documentation added by the S8 deployment record and the S9 slices.
* Against the **published S8 UAT branch** as baseline: **0 findings** — every private term in the new lines is already public there.
* Nothing new or unresolved; publication therefore proceeded. The scan output is kept privately (it prints no matched text).

## 3. Verification on DEV

| Check | Result |
|---|---|
| `/health` | `git_sha` = the deployed commit, `environment: development` |
| `config.js` | `buildVersion` = the deployed commit; `environment: "development"`; `featureFlags` carries `nominalFrequencyOverride`, `rmsDisplay` and **`tablePageDefault: true`** |
| Frontend assets | 73 of 75 tracked frontend files byte-identical to the committed blobs; the two exceptions are expected (`config.js` is generated at container start; `.dockerignore` is not served) |
| PROD | `/health` is the production skeleton; its `config.js` has no `tablePageDefault` and no `featureFlags` |
| API smoke (curl; synthetic data only) | **38 / 38**: the 28 S8 checks (identity, assets, OpenAPI, native / single-recording / cross-recording calculated windows, ownership refusal, stale revision, Time Group eligibility, synchronised window, CSV / XLSX / synchronised CSV with calculated columns, removal of an input recording → unavailable, whole-export refusal) plus 10 S9 checks (DEV-only flag present and PROD flag absent; the default-entry and legacy-relabel logic served; the legacy button and Split View entry points served; the retained legacy `GET /sources/{id}/table` page equal to the generator; Split View `center_time` positioning; the Waveform endpoint; **24 concurrent** calculated windows all equal to the generator; a repeated window identical after the burst) |
| Real-browser smoke (Chromium against the live DEV site; synthetic recording uploaded through the UI) | **8 / 8**: nav shows "Table" then "Table (legacy)" with nothing saying preview; upload; the main Table entry opens the redesigned page and marks itself current; full-resolution native values for the first rows equal the generator; "Table (legacy)" opens the legacy view; returning keeps the recording; Split View opens and fills from the legacy endpoint; no uncaught page errors |

Not claimed: Firefox / WebKit on DEV, Excel, mobile, screen reader, long-recording performance, owner recordings. The smoke scripts are scratch files, not committed. Two of my own smoke assertions were wrong on first run (a case-folding mistake in one marker test and a header-row selector in the browser run); both were script defects, corrected, and the **whole** smoke was rerun to a clean pass; no deployed behaviour changed.

## 4. Rollback

Dispatch *Deploy Powerwave* with `target=dev` and ref **`uat/dev-table-s8-20261212`** (commit `13445c37a42ac689a01ab545a5cb50c0a7203f7b`). Older reference: `uat/dev-table-s7-20261212` (`09e19671837ff0f0e4b2c4e7b681e2f9377bb7b6`). Never revert `main` for this (a merge to `main` auto-deploys DEV). DEV workspace state is ephemeral and is cleared by every deployment.

## 5. Consolidated owner UAT checklist (S8 + S9, on the one DEV candidate)

Use your own recordings if you wish (keep them out of any report or commit). The workspace is empty after the deployment: upload first. You do not need to repeat the automated tests; these are the judgement checks. Please report anything that looks wrong; **silence is not acceptance**, and S8 is **not** recorded as passed until you say so.

1. **Normal Table navigation, no preview URL.** Open the DEV root. The navigation shows **Table** and **Table (legacy)**; **Table** opens the redesigned page; the entry is marked current; nothing says "preview".
2. **Legacy fallback.** **Table (legacy)** opens the previous Table; switch back and forth several times; your recording and selections are still there.
3. **Split View.** Waveform → select a channel → cursor mode → Split View: the table pane fills, cursor and table agree, a row click behaves as before.
4. **Calculated-channel grouping and activation.** Create a single-recording and a two-recording calculated channel; in the Table sidebar they are grouped under their reference recording; activating one adds a column with the right unit.
5. **Independent and synchronised calculated values.** Spot-check values against the Waveform or a known generator, in the independent table and in a synchronised table (including a calculated-only participant).
6. **Exploratory and unavailable results.** An exploratory result is marked as such wherever it is shown; remove an input recording and confirm the dependent column shows **unavailable** with a reason and no values, while native columns stay intact.
7. **Copy and export correctness.** Copy a selection (the exploratory qualification travels with it); export CSV and XLSX, independent and synchronised; headers, units, recording labels and values.
8. **Real Excel and normal-browser clipboard.** Open the exported XLSX in Excel (Table sheet and information sheet, calculated-column details); paste a copied selection into Excel from a normal (non-automated) browser and accept any clipboard-permission prompt. *(Headed Safari, iOS and screen-reader checks remain **unverified** unless you actually run them.)*
9. **Calibration warning relocation.** The calibration warning appears in the Recording Details Calibration row (with its Checking state), and no longer where it was.
10. **Rectangular selection correction.** A single cell shows the single-cell outline; a drag selects a rectangle; copy matches what is outlined.
11. **Representative performance.** Scroll and jump through a long recording, add several columns, open a synchronised table: note anything that feels slow (what, how long).
12. **Existing Waveform and analogue behaviour.** Waveform load, zoom and cursors; and your usual analogue processing, conversion and calculation workflows (the S9-1 write-protection of the shared timestamp block touches these code paths, so please exercise them).

## 6. Owner decisions recorded (2026-12-13)

D-3 legacy retirement **deferred** (legacy Table, "Table (legacy)", Split View, `GET /sources/{id}/table` and flag compatibility retained; parity migration not undertaken). D-6 production-exposure gate **approved** (sizing, export budgets and admission, ticket configuration, reverse-proxy ticket logging, hosted temporary-file cleanup; does not block DEV or a dark `main` integration; no VPS or production setting changed). D-7: real Excel and normal-browser clipboard enter the UAT checklist above; headed Safari, iOS and screen reader stay **unverified** unless tested (not auto-accepted as risks); the browser / backend time-zone-database discrepancy is retained; the missing measurement-side cue moves to the dedicated Table UI/UX refinement; explicit owner risk acceptance or verification is still required before `main` integration and production exposure. D-8 release-validation strategy **approved**: targeted tests for intermediate corrections, then **one** comprehensive backend and three-engine browser gate on the final coherent integrated candidate after the Table redesign acceptance, the dedicated UI/UX refinement and independent-line reconciliation, including analogue processing, conversion and calculation workflows; CI and DEV smoke stay mandatory; **not started now**. D-10 retained as documented debt (reopen only on evidence of a material functional defect).

## 7. Historical confidentiality workstream (separate; did not gate this publication)

Scope of the owner's instruction: private classification of the 1,079 inherited generic matches in 45 tracked files, then forward-only, documentation-only redaction of the user-profile and home-path matches. Private classification (matched text is not reproduced anywhere in the repository):

| Group | Matches | Classification |
|---|---|---|
| Archived evidence logs (7 files) | 995 | Almost all are the project working-copy folder layout in test output (generic, non-identifying). 2 lines (one in each of two text logs) carried a local user-profile path prefix. About 118 matched lines across the documents and logs also contain a deny-list term **outside** the path (inherited, already public in `origin/main`; not a path exposure, and covered by the existing "already public in baseline" record). No identifier sits inside any evidence-log path. |
| Narrative documents (33 files) | 73 | Local user-profile / home paths containing the owner's local account name: the scanner counts **41 matches in 17 files (15 documents + the 2 logs above), which are 24 distinct paths** (the Windows and Unix rules both match the 17 forward-slash forms). Also here: 10 matches with an owner / organisation identifier **inside the path** (4 documents; the other 2 of the 6 files are the test specs below); 3 `git@` SSH-URL forms (public); 1 generic non-project drive path; 1 generic cloud-storage mention; the rest generic project paths |
| Test and browser fixtures (4 files) | 10 | Deliberate synthetic fixtures (placeholder account names) — except 2 browser specs that carry an owner / organisation identifier in a path (counted above) |
| Vendored library (1 file) | 1 | Public third-party author attribution inside a minified library — ordinary, not confidential |

**Done (local, unpublished, separate branch `docs/historical-path-redaction-20261213`, commit `e5a8ddc` on top of the deployed commit):** the 24 real user-profile / home path prefixes replaced by the neutral token used earlier, in 17 documentation files (15 documents, 2 backend text logs of one archived evidence set — one line each; those two logs are not hash-pinned by any manifest). No code, fixture, vendored file, XML / JSON / PNG evidence or published history was changed. The corrected scanner flags 2 lines in those two logs only because the lines contain an inherited generic project-folder path that was already there; classified as a documented inherited finding, not new exposure.

**Not done, awaiting owner decision:** 10 matches in 6 files where an owner / organisation identifier sits **inside** the path (4 documents, 2 browser test specs). They are outside the approved redaction scope (user-profile and home paths) and two of them are test code. `[PROPOSAL]` redact the 4 documents in a further documentation-only commit and handle the 2 specs separately. Everything unresolved remains subject to the main-integration confidentiality clearance gate.

## 8. Outstanding items

* **Owner:** consolidated S8 / S9 UAT; decision on the 10 identifier-in-path matches; publication of the redaction branch (not authorised).
* **Verification gaps:** real Excel, normal-browser clipboard prompts, headed Safari / iOS, screen reader, owner recordings and long-recording performance on DEV, Firefox / WebKit against DEV.
* **Risks retained:** shared-block write protection is not absolute immutability (analogue channels sharing the block are read-only; documented residuals); DEV workspace state is ephemeral; browser / backend time-zone-database skew; missing measurement-side cue (Table UI/UX refinement).
* **Not authorised / not done:** merge to `main`, PROD, VPS or production settings, IC01 / IC03 / Floating Cards, the dedicated Table UI/UX refinement, the comprehensive release-level regression.

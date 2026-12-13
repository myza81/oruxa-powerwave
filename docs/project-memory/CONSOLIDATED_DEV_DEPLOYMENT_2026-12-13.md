# Consolidated DEV candidate — deployment record (2026-12-13)

Status: **DEPLOYED TO DEV; floating-cards integrated owner UAT PASSED on `ed313b6` ("Additional findings: None", 2026-12-13; DEC-221 Amendment 42) — workstream CLOSED.** The RMS, Nominal Frequency, Timestamp Display and declared-offset items of the candidate record's section B remain outstanding; no cross-browser acceptance is claimed. Authority: [DEC-221 Amendment 41](DECISIONS.md). Candidate record, scope, validation and the UAT checklist: [CONSOLIDATED_DEV_CANDIDATE_FLOATING_CARDS_2026-12-13.md](CONSOLIDATED_DEV_CANDIDATE_FLOATING_CARDS_2026-12-13.md). This record is local (not pushed) so that the deployed commit stays the tip of the published branch.

| Item | Value |
|---|---|
| Deployed commit | `ed313b6420a5a276acd7b63a11af13470b272eb5` on `uat/dev-consolidated-20261213` |
| Production trees | `backend/app` `5a889e969e4a756bb77edf6e8f572e7eb63ddf3f` (unchanged from S9); `frontend` `17e0949160a002f330c9275f0ff42cf4ed2b2a04` (only `index.html` differs from S9) |
| Publication scan (corrected DEC-222 scanner, private deny-list) | range `origin/uat/dev-table-s9-20261213..ed313b6`, 13 commits: **0 findings, 0 binary files, 0 unassessable** (a first scan found two inherited working-copy-folder prefixes on the two redacted evidence-log lines; they were neutralised inside the unpublished redaction commit and the range rescanned clean) |
| Exclusions proven | none of the five original floating-cards commits, the 19 IC01/IC03 commits or the Table S0–S3 originals is reachable from the candidate; no `calculated-channels-*` asset, `ccEditor` or `wwCcFoundation` is in the candidate or served; the IC03 worktree (HEAD `1d57d634`, 226 staged entries, merge in progress) is unchanged |
| CI (exact SHA) | run 49097604395 — Backend tests: success; Validate Compose overlays: success |
| Deployment | *Deploy Powerwave* run 49098700780, `target=dev`: Backend tests (gate): success; Deploy to dev: success |
| DEV identity | `/health` `git_sha` = the candidate, `environment: development`; `config.js` `buildVersion` = the candidate with `tablePageDefault: true` |
| Assets | 73 of 75 tracked frontend files byte-identical to the committed blobs (the two exceptions: generated `config.js`, unserved `.dockerignore`) |
| API smoke (curl, synthetic data) | **41 / 41** (the 38 S8/S9 checks + 3 cards checks: cards/adaptive/annotation-fix code served; nothing of the Calculated Channels UI served; the S9 calibration row code still served) |
| Real-browser smoke (Chromium against live DEV, synthetic recording uploaded through the UI) | **11 / 11**: S9 navigation preserved; three Recording Details cards (10 px gap and padding, 12 px radius, 1 px border, shadow); the S9 calibration row in the card; Upload New resolved; three Waveform cards (toolbar margin 0); lone pane taller than the 260 px default; second pane returns both to 260 px; the redesigned Table's native values equal the generator; "Table (legacy)" opens; Split View fills from the legacy endpoint and sits inside the plots card; no page errors |
| PROD / main | unchanged (PROD `/health` skeleton, no feature flags in its `config.js`; `main` `930c782`) |
| Rollback | dispatch *Deploy Powerwave* `target=dev` with ref `uat/dev-table-s9-20261213` (`c8b5b7420e46f70fa726e5f96bc48bed2a87d155`); older `uat/dev-table-s8-20261212`, `uat/dev-table-s7-20261212`; never revert `main` |

One of my own smoke assertions was wrong on its first run (it read a non-window global); the script defect was corrected and the whole browser smoke rerun to a clean pass; no deployed behaviour was involved. Not claimed: Firefox/WebKit on DEV, Excel, owner recordings, long-recording performance, the annotation-delete behaviour on DEV (covered by its 21-test spec locally and listed in the UAT checklist).

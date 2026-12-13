# LTR-1 DEV deployment record and owner UAT handoff (2026-12-13)

Status: **DEPLOYED TO DEV; owner UAT ACCEPTED (2026-12-13, [DEC-221 Amendment 45](DECISIONS.md)): "LTR-1 owner UAT accepted on 8eb0d0a. Proceed with LTR-2 and LTR-3." All seven checklist areas passed; no additional findings.** Authority: [DEC-221 Amendment 44](DECISIONS.md); implementation record [LTR1_SPLIT_VIEW_RETRIEVAL_2026-12-13.md](LTR1_SPLIT_VIEW_RETRIEVAL_2026-12-13.md). This record is local (not pushed), so the deployed commit stays the tip of the published branch, which is the primary rollback reference for LTR-2/LTR-3.

## 1. Identity

| Item | Value |
|---|---|
| Deployed commit | `8eb0d0a8ec1f14c2ea595eeaffa1c3e891b9cae2` on `uat/dev-ltr1-20261213` |
| Production trees | `backend/app` `5a889e969e4a756bb77edf6e8f572e7eb63ddf3f` (unchanged since S9); `frontend` `668efea4e16469e16a29fd8ce0679ff2e9c98379` (only `index.html` differs from the accepted `ed313b6`) |
| Contents | LTR-1 Split View retrieval (`15fd8ef6`); behaviour, failure and duplicate specs; the refusal / failed-refresh presentation (`efc8cfee`); the Measurement Side refinement (`89d1ca22`); the Floating Cards cross-browser test corrections (`d315217a`); the S3 guard for the new contract; records |
| Publication scan | corrected DEC-222 scanner, private deny-list, range `origin/uat/dev-consolidated-20261213..8eb0d0a8` (10 commits): **0 findings, 0 binary files, 0 unassessable** |
| Exclusions proven | none of the original floating-cards commits, the IC01/IC03 line or the Table S0–S3 originals is reachable; no `calculated-channels-*` file or `ccEditor` in the candidate; IC03's worktree is Codex's live work (HEAD and merge head unchanged; its staged set changed without any action of mine) |
| CI (exact SHA) | run 49116591731: Backend tests and Compose overlays succeeded |
| Deployment | *Deploy Powerwave* run 49118165120, `target=dev`: backend gate and Deploy to dev succeeded |
| DEV identity | `/health` `git_sha` = the candidate; `config.js` `buildVersion` = the candidate, `environment: "development"`, `tablePageDefault: true` |
| Assets | 73 of 75 tracked frontend files byte-identical to the committed blobs (exceptions: generated `config.js`, unserved `.dockerignore`) |
| API smoke (curl, synthetic) | **46 / 46**: the 28 S8 checks, the S9 and cards checks, markers that the migrated retrieval and the refusal presentation are served and that Split View no longer builds a legacy request, and **an on-DEV parity check** (range → nearest → window equals the legacy page at window 0.2–1.8 s, cursor 1.0 s: offset, window rows, every V1 value, row times to 1 ns) |
| Live browser (Chromium, synthetic recording uploaded through the UI) | **14 / 14**: S9 navigation; three Recording Details cards with the calibration row inside; Upload New; three Waveform cards and adaptive height; the redesigned Table's native values; **"Table (legacy)" opens and loads its rows from `GET .../table`**; **Split View fills from `table-range`/`table-window` with no legacy call, inside the plots card, with the legacy header and the recorder-clock time text, and no message**; **Measurement Side after an engineer correction shows the override disclosure and no "Set by engineer" line**; no page errors |
| PROD / main | unchanged (PROD `/health` skeleton, no flags; `main` `930c782`) |
| Rollback | dispatch *Deploy Powerwave* `target=dev` with ref **`uat/dev-consolidated-20261213`** (`ed313b6420a5a276acd7b63a11af13470b272eb5`); older `uat/dev-table-s9-20261213` (`c8b5b74`), `uat/dev-table-s8-20261212` (`13445c3`), `uat/dev-table-s7-20261212` (`09e1967`); never revert `main` |

Not claimed: cross-browser owner UAT; Safari or iOS; Excel; your own recordings; the refusal presentation on DEV with a real unsupported recording (it is covered by injected-response tests; no real recording here is refused).

## 2. LTR-1 owner UAT checklist (DEV; upload your own recording first — the workspace is empty after the deployment)

1. **Split View content.** Waveform → show a few channels → cursor mode → Split View. *Expected:* a table per event with a "Time" column and one column per **displayed** channel only, headers "name (unit, quantity)"; the time text is the recording's own clock (or the UTC instant once you have assigned a time reference; seconds for a recording without a clock); when the visible range holds more than 500 samples the header note says "Showing 500 of N samples in range — zoom in for full detail".
2. **Cursor.** Place cursor A and drag it far along the record; click a table row. *Expected:* the highlighted row is the cursor's sample; when the cursor leaves the rendered page the table re-centres on it; clicking a row moves the cursor to that sample; no flash of an unrelated page.
3. **Zoom and pan.** Zoom to a short range and pan. *Expected:* the table follows the visible range; values match what you saw before this change for the same recording (the old behaviour is the reference).
4. **Time reference** (a BEN recording). Assign a time reference. *Expected:* the Split View time text changes from seconds to the UTC instant; Preserve Raw Time returns it.
5. **A failed refresh.** With values shown, switch the browser to offline (developer tools) and move the cursor or zoom. *Expected:* the previous values stay with the message "The table could not be refreshed. The values shown are from the previous request and may not match the current window or cursor."; back online, move the cursor: the message disappears and the table is current. Adding or removing a displayed channel while offline clears the table with "could not be loaded" (the values would no longer match the channels).
6. **Legacy Table and the rest.** "Table (legacy)" still opens and shows rows; "Table" (redesigned) shows the same native values; the Floating Cards layout, Recording Details calibration row, adaptive pane height and annotations behave as accepted.
7. **Measurement Side card.** Select the other side: the card shows the override disclosure but **no "Set by engineer"** line; unassigned recordings still prompt for a side; Group Details' "Set manually" is unchanged.

*Silence is not acceptance.* The earlier RMS, Nominal Frequency and timestamp items remain pending and are not a prerequisite for LTR-2/LTR-3.

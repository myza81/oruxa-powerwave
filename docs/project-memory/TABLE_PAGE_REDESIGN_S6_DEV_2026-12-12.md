# Table Page Redesign — S6 DEV publication and deployment record (2026-12-12)

**Status: deployed to DEV only; synthetic API/asset smoke 32/32; the owner's S6 UAT has NOT been performed and has not passed.** Authority: [DEC-221 Amendment 22](DECISIONS.md). Candidate: [TABLE_PAGE_REDESIGN_S6_2026-12-11.md](TABLE_PAGE_REDESIGN_S6_2026-12-11.md) §15 and §16. Confidentiality: [PUBLICATION_CONFIDENTIALITY.md](PUBLICATION_CONFIDENTIALITY.md) §7 (DEC-222).

## 1. What was published and deployed

| Item | Value |
|---|---|
| UAT branch | `uat/dev-table-s6-20261212` (published; the only ref pushed) |
| Deployed commit | `9b0c4d907bd78ec53164b48bdb4dabaa320635f7` |
| Accepted production trees (unchanged) | `backend/app` `862b0c010d63f185ba88b83acd4044db009972a0`; `frontend/` `7cd3532f05491e4f1089e806e66400680b2e1c48` |
| Accepted candidate | `6a43e214586deffe4bd252c0da7fa4fb2b627d32` (S6 COMPLETE); the commits after it change documents, the scan tool and tests only |
| Push set | 15 commits on no remote ref (`f91e898..9b0c4d9`); 0 findings against the published baselines `f91e898` and `4db7cd9` |
| DEV | frontend `https://dev.powerwave.oruxa.uk`, API `https://api.dev.powerwave.oruxa.uk`; `/health` reports `9b0c4d9` |
| PROD | unchanged: `/health` is the skeleton `{"status":"ok","environment":"production"}` |
| Not touched | `main` (`930c782`), local `main` (`53f0319c`), `uat/dev-table-s5-20261211` (`f91e898`), `uat/dev-table-s4-20261206` (`4db7cd9`), IC01, IC03, workflows, infrastructure, VPS |

## 2. CI and deployment

* **CI run 48893445837 on `01465c5`: failure** — 3 of 19,491 executed backend tests failed, all test-side inventories that S6 had not adapted (the NF-3B frequency-literal inventory and two relay assertions that the storage root is empty); see record §16. Fixed by tests only (accepted production trees unchanged), as `9b0c4d9`.
* **CI run 48895984248 on `9b0c4d9`: success** (Backend tests and Validate Compose overlays).
* **Deploy Powerwave run 48897719225**, branch `uat/dev-table-s6-20261212`, input `target=dev`: success (jobs *Backend tests* and *Deploy to dev*).
* **Rollback (verified before deploying):** dispatch *Deploy Powerwave* with `--ref uat/dev-table-s5-20261211 -f target=dev` (`f91e898`; that branch's workflow offers `dev` and `prod` as the `target` choice, the workflows of both branches are identical, and run 48684665876 deployed it successfully). **`main` is not the S5 rollback target.** The S5 and S4 UAT branches must stay.

## 3. Post-deployment verification (synthetic, manageable, no stress; API and assets only)

The smoke (`workspace smoke-s6-*`, fully synthetic recordings of 60,000 and 200 rows, deleted afterwards; `curl` because Python TLS to DEV is blocked on the verification machine) passed **32/32**:

* identity: backend `/health` git SHA and frontend `config.js` build version equal the deployed commit; the production trees of that commit as above; 15 deployed frontend assets equal the candidate's git blobs byte for byte, including `table-export.js` with the *Finalising* status and the workspace binding; OpenAPI exposes the export paths;
* independent CSV, entire table (60,000 rows × 3 channels): `validate` counts; generated and downloaded; BOM, header, 60,000 data rows, exact canonical timestamps (three fraction digits: the recording's own resolution), values equal the generator, digital pattern;
* applied range (rows 100 to 199 inclusive = 100 rows, first and last timestamps exact);
* synchronised CSV (60,200 union rows): exact union keys, blank where a recording has no native sample, values equal the generator;
* independent XLSX (240,000 cells): read back with `openpyxl` — sheets `Table` and `Export information`, 60,000 data rows × 4 columns, text timestamps, numeric values equal the generator;
* tickets and lifecycle: wrong workspace id → 404; unknown ticket → 404; status without the starter's page session → 404; redemptions 2 and 3 succeed, the 4th is refused (410), the status reports no downloads left; *Dismiss* removes the file (ticket 404/410); *Cancel*; a second export while one generates → 503 `table_export_busy`; deleting the workspace invalidates a ready export (ticket stops working);
* download response headers **as seen through the proxy**: `Content-Disposition: attachment`, `Content-Length` equal to the file, `Cache-Control: no-store`, `Referrer-Policy: no-referrer`, `X-Content-Type-Options: nosniff` (the response also shows `via: 1.1 Caddy`);
* hosted generation durations (the 2 vCPU VPS; one run; not a capacity statement): independent CSV 240,000 cells **0.9 s** (3.6 MB); synchronised CSV 60,200 rows **0.9 s**; independent XLSX 240,000 cells **5.2 s** (1.09 MB);
* ordinary Table retrieval during the XLSX generation: 13 to 15 `table-window` requests all answered 200; median round trip (curl, includes the corporate network) 234 ms before and 297 ms during, maximum 250 ms and 500 ms — a measurable slowdown (the GIL watch item), no refusal or timeout.

Tickets are never printed: the smoke masks download paths in its output (checked: none appears in the saved output).

## 4. What is NOT verified

* **Browser behaviour on DEV.** The corporate sign-in redirect that blocked headless browsers for S5 was not attempted again. The popover, status line, hidden-frame native download and the workspace-reset behaviour are verified only by the local Playwright suites (Chromium, Firefox, WebKit), not on DEV.
* **Reverse-proxy ticket logging: UNVERIFIED.** The repository holds no proxy configuration and this machine has no authorised access to the VPS (no SSH credentials), so Caddy's configuration and logs could not be inspected; nothing was modified. The responses show the API is served through Caddy. **Read-only check for the owner (on the VPS):** whether the Caddy configuration has a `log` directive for the API site, and whether its log contains `/table-exports/downloads/`; if it does, a log-filter that replaces that path segment needs a separate authorisation. The application's own access log redaction (record §15.3) is unit- and socket-tested locally; whether DEV's backend container log shows `downloads/<redacted>` after an export can be checked in the same way.
* **Temporary-file cleanup on DEV** is not observable through the API (only that tickets stop working); real Excel; hosted resource use beyond the figures above; headed Chrome, Edge, Firefox and Safari downloads; the unauthenticated capability-token limitations (record §15.3); the accepted limitations of Amendment 22.
* Owner recordings were not used on DEV; keep it so while DEV is publicly reachable.

## 5. Owner UAT checklist (S6) — none has been performed

1. Open the Table page on DEV with a synthetic or approved recording; the **Export** button, popover (Format, Time range, counts, precision note) and Escape/focus behave as expected.
2. Export an independent table to **CSV** and to **Excel**; the file downloads automatically; open both in the Excel you actually use (timestamps as text, numeric values, blank cells, `NaN`/`Inf` text, header apostrophe for a label that starts with `=`, `+`, `-` or `@`).
3. Export a **synchronised** table (blank cells where a recording has no native sample) and an **applied range** (inclusive bounds) and an **entire table**; compare counts and first/last timestamps with the Table.
4. Watch the status line during a large Excel export: *Generating file… N %*, then **Finalising Excel file…**, then *Export ready*; the **Download** button repeats the download; **Cancel export** and **Dismiss** behave.
5. Use the Table (scroll, apply a range) while an export is generating; note the responsiveness.
6. **Start new workspace** while an export is generating or ready: nothing from it appears in the new workspace.
7. Headed **Chrome, Edge, Firefox and Safari**: the automatic download after a long generation (and the Download button as the fallback).
8. Confirm or refuse the proxy-log verification of §4 and decide the open items of Amendment 22 (production hardening of the ticket and budget settings; the deployment sizing; the main-integration confidentiality gate).

## 6. Owner UAT corrections (accumulated locally; NOT deployed — DEV stays at `9b0c4d9` until the owner completes UAT and approves the set)

| ID | Correction | State |
|---|---|---|
| **S6 UAT-001** | Export popover text simplified. The duplicated row count is gone (with no applied range the line reads `Entire table`; the summary carries the count). Summary: `7,719 rows · 1 channel` (singular/plural correct). The Excel precision note is now the single line `Use CSV for full numerical precision.` (shown for Excel only); the timestamp-as-text sentence is removed from the popover. The workbook's `Export information` sheet keeps the detailed precision text (*Excel numeric precision*) and the timestamp precision row; it has no row saying that timestamps are text cells (not added: backend change, not requested). | implemented locally (`frontend/table-export.js`, spec updated); targeted browser check passed (Chromium) |
| **S6 UAT-002** | Export-ready status shortened to `Export ready: <filename> · <rows> rows · <n> channel(s). If the download didn’t start, click Download.` Singular/plural correct; automatic download, Download and Dismiss, the status transitions and the lifecycle are unchanged; the two other ready suffixes (link used as often as allowed; workspace-gone message) are unchanged. | implemented locally; targeted browser check passed (Chromium) |
| **S6 UAT-003** | Replace the permanent `⚠ Calibration unverified` label in the channel sidebar with an amber warning icon and a reason-specific tooltip. | **investigated; wording awaiting owner approval; not implemented** (findings in the S6 UAT-003 report) |

Validation of UAT-001/002 was targeted only (Amendment 16): the popover and CSV/applied-range/Excel scenarios of `table-s6-export.spec.js` on Chromium and `test_frontend_table_export_s6.py`; no backend change, no full regression.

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

## 6. Owner UAT corrections (UAT-001 to UAT-003 accepted by the owner; consolidated DEV publication in §7)

**Owner decisions (2026-12-12):** UAT-001 and UAT-002 are **accepted** as implemented at `7fae8a9`; the individual row counts of *Applied time range* and *Entire table* stay when both options exist; no timestamp-as-text row is added to the XLSX *Export information* sheet; no backend change. UAT-003 implementation was **authorised** with the tooltip wording below.

| ID | Correction | State |
|---|---|---|
| **S6 UAT-001** | Export popover text: no duplicated row count (`Entire table` when no range is applied; the summary carries the count); summary `7,719 rows · 1 channel`; Excel note `Use CSV for full numerical precision.` (Excel only); the timestamp-as-text sentence is removed from the popover (the workbook's *Export information* sheet keeps the detailed precision text). | **accepted** (`7fae8a9`) |
| **S6 UAT-002** | Export-ready status: `Export ready: <filename> · <rows> rows · <n> channel(s). If the download didn’t start, click Download.` Download behaviour and lifecycle unchanged. | **accepted** (`7fae8a9`) |
| **S6 UAT-003** | The permanent `⚠ Calibration unverified` text is replaced by a small icon (amber = unverified, red = invalid) straight after the channel name and unit, with the shared info-tip tooltip (hover and keyboard focus): `ben5k_absolute_calibration_unverified` → "Instrument calibration not verified. Absolute measurement accuracy is unconfirmed."; any other unverified reason → "Instrument calibration not verified."; invalid → "Instrument calibration marked invalid." No "exploratory" sentence (calculated-channel validation is separate). | **accepted** (`5191727`, owner 2026-12-12); targeted checks below |

**UAT-003 implementation** (`frontend/index.html`, `frontend/table-sidebar.js`; no backend change, no change to calibration metadata, gates, PU-reference or calculated-channel behaviour): one shared renderer (`wwSourceCalibrationBadgeHtml`) serves the Table sidebar, the Waveform sidebar, the legend strip and the legend popover. The marker is a focusable `<span>` (not a `<button>`: the legend rows are buttons), a reuse of the existing `.ww-info-tip-trigger` / `#wwInfoTipPortal`. A capture-phase guard stops its click, Enter/Space (keydown, keypress, keyup) and context-menu so it never toggles a channel; the portal's z-index is raised above the legend popover's. The marker does not shrink (the name's own ellipsis absorbs a narrow column). **Redraw defect confirmed and fixed narrowly:** the Waveform sidebar's targeted name-cell redraw (`wwRefreshChannelSidebarRow`) rebuilt the cell from a bare `{name, unit}` and dropped the calibration status after a rename or colour change; both it and the Table sidebar's redraw now take the calibration fields from the source inventory (`wwSourceCalibrationFields`). The legacy `ww-source-calib-badge*` class names are kept for existing tests; the PU-reference badge now follows the icon.

**Targeted validation (Amendment 16; Chromium unless stated; no full regression):** new `browser-tests/s6-calibration-icon.spec.js` — 6 scenarios on Chromium, Firefox and WebKit (icon position and colours, approved wording on hover and focus, click/Enter/Space inert in both sidebars and the legend popover, the row's own click still toggles, rename/redraw keeps the icon in both sidebars, tooltip above the legend popover, no sidebar overflow, wording of the three reason paths); mutation check — without the redraw fix the redraw scenario fails. Updated expectations of `stage3b3-source-badge.spec.js`, `waveform-pane-modern.spec.js` (old label text) and `table-s6-export.spec.js` (UAT-002 wording). Passing together: `table-s6-export`, `stage3b3-source-badge`, `waveform-pane-modern`, `table-s2a-shared-sidebar` and the new spec, 63/63. `waveform-legend-visibility.spec.js` shows an **intermittent failure that also occurs on the unmodified `HEAD` frontend** (the "legend and sidebar synchronize hidden members and overflow" test, a legend-width assertion after a viewport change; alternately Grouped or Custom) — pre-existing, not caused by this change.

**Not verified:** a real BEN5K recording (the fixtures are synthetic COMTRADE with the calibration fields supplied in the browser); screen-reader announcement; headed Safari/Chrome/Edge visual check of the icon colours in the dark theme (the amber/red values are the previous badge colours).

## 7. Consolidated DEV publication of UAT-001 to UAT-003 (2026-12-12)

| Item | Value |
|---|---|
| UAT branch | `uat/dev-table-s6-uat-20261212` @ `3bd5ab0eeb02694f8d92c4a6eb91be3551c87895` (the only ref pushed; 4 commits on `9b0c4d9`: the S6 DEV record, UAT-001/002, UAT-003, the acceptance docs) |
| Rollback reference (preserved) | `uat/dev-table-s6-20261212` @ `9b0c4d9` (S5 rollback `uat/dev-table-s5-20261211` @ `f91e898`): dispatch *Deploy Powerwave* on that ref with `target=dev` |
| Production trees | `backend/app` `862b0c010d63f185ba88b83acd4044db009972a0` — **identical** to the S6 candidate deployed at `9b0c4d9` (no backend diff); `frontend/` `39876e76b6fbf0741ce300e676cfd6250381814d` (was `7cd3532f…`; changes: `table-export.js`, `table-sidebar.js`, `index.html`) |
| DEC-222 scan (relocated deny-list) | `f91e898..HEAD` 19 commits, `4db7cd9..HEAD` 88 commits, `9b0c4d9..HEAD` 4 commits: **0 findings**, 0 binary files |
| CI | run 48918858754 on `3bd5ab0`: success (Backend tests, Validate Compose overlays) |
| Deploy Powerwave | run 48920311565, `target=dev`: success (Backend tests, Deploy to dev) |
| Post-deploy identity check | 7/7: `/health` git_sha `3bd5ab0` (development); `config.js` build version; 15 frontend assets byte-identical to git; the served `index.html` holds the UAT-003 renderer and approved wording and not the old label; `table-export.js` holds the UAT-001/002 wording; OpenAPI export endpoints present; no S7 asset served. PROD `/health` unchanged (`{"status":"ok","environment":"production"}`). No data was written to DEV by this check |

Owner UAT checks that remain (none performed): an actual BEN5K recording; the warning icon in light and dark themes; the tooltip in headed browsers; the simplified Export popover and export-ready status; screen-reader announcement (unverified). Retained technical debt (not investigated): the intermittent `waveform-legend-visibility` failure. Earlier S6 UAT items (§5) still apply.

## 8. S6 UAT-004 — overlapping tooltips over the calibration icon (2026-12-12; local, reviewed-pending, not published)

**Finding (owner, final S6 UAT):** hovering the calibration warning icon showed the browser's native tooltip of the enclosing row ("Show <channel> column") on top of the icon's own tooltip.

**Root cause [FACT]:** the sidebar row `<tr>` carries a native `title` (`table-sidebar.js` row label for the Table sidebar; `index.html` row title for the Waveform sidebar), and a native tooltip comes from the nearest ancestor with a `title`, so it also appeared over the icon, a descendant of the row. In the Waveform legend strip a second, custom mechanism (the legend identity tip, `ww-pane-legend-tip`, opened on `mouseenter`/`focusin` of the whole legend item) also opened while the pointer was over the icon, beside the icon's info-tip. The legend popover has no identity tip and no `title`. Positioning or z-index could not have fixed either.

**Correction (frontend only; no backend, calibration logic or engineering behaviour changed):**
1. The icon carries an explicit empty `title=""` (an empty title on the nearest element means "no tooltip" and overrides the ancestor's), so the row keeps its tooltip over the channel name and everywhere else. It is part of the single badge builder, so it applies to the Table sidebar, the Waveform sidebar, the legend strip and the legend popover, and survives the targeted redraws.
2. In the legend strip the identity tip yields to the icon: over or focused on the icon only the calibration tip (the existing shared info-tip) is shown, and the identity tip returns over the rest of the item.
The approved wording, the icon, its keyboard focus, and the click/Enter/Space guard are unchanged.

**Tests (targeted):** `s6-calibration-icon.spec.js` extended (UAT-004: nearest-title rule for the icon, its SVG and the name, redraw and refresh survival in both sidebars, legend hover and keyboard alternation, popover, activation unchanged). 10/10 on Chromium, Firefox and WebKit; the new tests fail (4 of them) on the unfixed file; related legend specs (`waveform-legend-visibility`, `waveform-pane-modern`, `waveform-pane-native-zoom`) 34/34 on Chromium; 310 backend/static tests selected by `calibration or legend` pass. **Unverified:** the browser's own native tooltip cannot be observed from a script (the rule it follows is asserted); a headed-browser check and a screen reader remain for the owner.

## 9. Calibration status lifecycle (investigation, 2026-12-12)

The completed investigation of where the calibration status comes from, whether it can change, what it gates and why other formats show no warning, with a proposed (not implemented) Recording Details presentation for a homogeneous, permanent recording limitation, is recorded in [CALIBRATION_STATUS_LIFECYCLE_2026-12-12.md](CALIBRATION_STATUS_LIFECYCLE_2026-12-12.md). It changes no status, gate or icon.

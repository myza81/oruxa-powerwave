# D3 — owner UAT guide (native index recordings), DEV

Written for the project owner. Build under test: **`b978a93b`** (Stage B, native index ingestion enabled on DEV only). Deployment record: `D3_STAGE_B_DEV_DEPLOYMENT_2026-12-19.md`.

> **Correction, 2026-12-19 (owner finding D3-UAT-001).** The first version of this guide said that after **Upload New** "the Data Preparation page opens". **That was wrong for build `b978a93b`:** the application had no way into Data Preparation for a CSV or Excel file (UX-3 removed the Recording Events table, 2026-11-20, which was the only entry point; the problem is older than D3). The corrected behaviour is **not in `b978a93b`**: it is implemented locally on `fix/d3-uat-001-prep-entry-20261219` (record `D3_UAT_001_PREPARATION_ENTRY_2026-12-19.md`), unpublished and not deployed. The steps below describe **the corrected behaviour**; on the live build use the stop-gap in step 1. The Stage B smoke test did not catch this because it opened the page by calling an application function (stated in the corrected Stage B record).

* **App:** https://dev.powerwave.oruxa.uk  (API: https://api.dev.powerwave.oruxa.uk). Confirm the build: the page's `config.js` `buildVersion` and `/health` `git_sha` both start `b978a93b`.
* **Workspaces and recordings live in backend memory only.** Any redeploy ends the session; keep a note of results as you go.
* **Fixtures:** `docs/project-memory/d3-uat-fixtures/` (synthetic data only; values below are by construction, not read back from the app). For the mixed-workspace test use any COMTRADE recording you are happy to load on DEV, or the synthetic pair `backend/tests/fixtures/comtrade/compliance_smoke_three_phase.cfg` and `.dat`.

## 1. How to import a native index recording

1. Recording Details → **Upload New** → choose **CSV** or **Excel** → choose the file → **Upload & Prepare**. With the correction, the Data Preparation page opens for that file straight away. If you leave it (**Cancel**), the file waits under **Needs preparation** in Recording Details; select it and choose **Prepare Data** to resume where you stopped. *Stop-gap on the live build `b978a93b` only (no list entry, no way in): in the browser console of the same tab run `fetchPreparationSourcesList().then(l => openDataPreparationWorkspace(l[0].source_id))` (use the right list position if several files were uploaded). It is a workaround, not a fix.*
2. Header and data rows: for the CSV fixtures the header is row 1 and data starts at row 2; the Excel fixtures have **no** header row.
3. Columns: mark the index column **Time Axis** (when the file has one); mark each value column **Waveform** and give it a quantity (Current / Voltage) and a unit (A / V).
4. **Time format** (Time Axis setup):
   * file with its own index column → **Sample Number / Index**, leave the sampling interval empty, **Save Time Axis**;
   * file with **no** index column → **Row order** (no column needed), **Save Time Axis**.
5. **Go to Powerwave** (no interval error is expected; before D3 this step refused index-only files).

## 2. Fixtures and what to expect

| File | Choose | Expect |
|---|---|---|
| `d3_01_index_gap_repeat.csv` (columns Index, IA, VA) | Time Axis = Index; Sample Number / Index | 300 samples; indices 5000…5338; one gap of 40 (the index jumps from 5199 to 5240); one repeated index (5149 appears twice) |
| `d3_02_row_order_only.csv` (IA, VA; no index) | Row order | 120 samples numbered 1…120 in file order |
| `d3_03_index_gap.xlsx` (no header; A = index, B = current) | Time Axis = column A, Waveform = column B (Current, A); Sample Number / Index | 60 samples; indices 200…274; one gap of 15 after the 40th sample |
| `d3_04_row_order_only.xlsx` (no header; one current column) | Waveform = column A (Current, A); Row order | 50 samples numbered 1…50 |
| `d3_05_single_sample.csv` | Time Axis = Index; Sample Number / Index | one sample at 5000, value 1.5; still displayed |
| `d3_06_all_equal_index.csv` | same | three samples all at index 7 (values 1, 2, 3); all three kept, none merged |
| `d3_07_backward_index.csv` (1, 2, **0**, 4) | Sample Number / Index, then Row order | Refused as a coordinate (the index goes backwards): **Go to Powerwave** is not offered. With Row order (give the Index column a Waveform role) it imports as 1…4 |

## 3. Expected Waveform and Recording Details behaviour (use fixture 01)

* The x-axis, ruler and slider read **Sample index**; the group header reads `Sample index · 5000–5338 · 1 source`. Nothing on a timing surface says seconds, ms or Hz.
* The line is drawn straight across the gap. *(Decision for you: is that acceptable? Deferred item "index-gap drawing".)*
* **Recording Details:** Start time, Duration and Sample rate read **Unknown**; **Samples** shows 300 (hover: "The index has gaps or repeated values."); **Index range** shows `5000 – 5338` (hover: "Difference: 338"). The recordings tree shows "Unknown event date" and "No trigger time" — honest, not fabricated.
* **Absolute / Elapsed** buttons are unavailable (tooltip "Needs a time scale") while only index recordings are shown.

## 4. Cursor, zoom, pan and autoscale checks

1. Cursor mode: place A and B. They are **index positions**; the difference is labelled **Δ** and is a plain number (e.g. A 5100.37, B 5250 → Δ 149.63). Channel readings at A/B are real samples; off the recording they read "—" (never extrapolated).
2. A cursor on the repeated index (5149) returns the same real sample every time.
3. Zoom in/out, pan, and autoscale: the visible range moves inside 5000–5338 and autoscale returns to the full range.
4. Annotations (add / edit / delete) on an index axis were **not** covered by my smoke; please try them.

## 5. Supported and restricted

| Works on an index recording | Needs a time scale, so it says so in plain words |
|---|---|
| Viewing every imported channel with its own unit | RMS (pane control and Calculated Channels: "RMS needs a time scale, which this recording doesn't have.", Create disabled) |
| Sample-wise calculated channels (e.g. multiply by a constant) — displayed on the Sample index axis | ROCOF, Detect Event, t=0, alignment offset |
| Cursors, zoom, pan, autoscale, annotations (try) | Analysis and Compliance: "Recordings without a time scale aren't included." |
| Recording Details (count, index range) | Table: "isn't available for this recording yet" (documented as not yet built) |
| | Event Reconstruction keeps its *Not eligible* treatment |

## 6. Mixed physical-time and index workspace

Load a COMTRADE recording and an index recording together; show a channel from each, in either order. Expect two separate time groups (`Time (s)` and `Sample index`), the COMTRADE keeps Absolute **and** Elapsed and its own range and zoom, and zooming one group never moves the other.

## 7. Known limitations and deferred items

* The Table does not yet support index recordings (D3 deferred); Event Reconstruction enhancement and D3-S4 are not started.
* Measurement Groups are empty after any CSV/Excel conversion (the separate preparation-ID discovery defect, pre-existing; affects seconds recordings too).
* Manual Phasor may show "Could not reach the backend." in an empty workspace (pre-existing).
* Large-index precision for known-interval recordings is an open assessment; index-gap drawing behaviour awaits your decision.
* A host-side `.env` could in principle open the gate without a repository change, which is why the interpreter list (is `row_order` present?) is the check after any deployment.
* My smoke was Chromium only and drove the column-role steps through the supported API rather than by clicking, **and opened the Data Preparation page by calling an application function** (there was no way in by clicking: D3-UAT-001); the time-format selection, save and **Go to Powerwave** were clicked in the real page. The corrected build is covered by UI-only tests that click every step (`browser-tests/prep-entry-ui.spec.js`, `d3-s3-prep-entry.spec.js`), but you are still the first person to walk it by hand on DEV.
* Unrelated and unchanged by the correction: after **Go to Powerwave** the Measurement Groups of the new recording can be empty (the preparation-ID discovery defect above).

## 8. Suggested acceptance scenarios (about 20 minutes)

1. Fixture 01 end to end (sections 1, 3 and 4): the central scenario.
2. Fixture 02 and 04: Row order for CSV and Excel.
3. Fixture 03: Excel with its own index.
4. Fixtures 05 and 06: single-sample and all-equal index display and cursor.
5. Fixture 07: backward index is refused, Row order is the explicit alternative.
6. Section 5 restrictions: try RMS on the pane, a new RMS channel, Detect Event, Analysis, Compliance, Table.
7. Section 6: mixed workspace in both display orders.
8. Wording: judge it against DEC-226 (plain, no internal terms on screen).

Rollback if you find a blocker: close the gate by redeploying `uat/dev-d3-20261219` (Stage A), or return DEV to the accepted baseline `uat/dev-ltr23-20261214` (`a964f1fe`). Never from `main`.

# Table Page Redesign — S6-0: per-table export, readiness and design assessment (2026-12-11)

**Status: readiness record (the proposals below were `[PROPOSAL]` / `[OPEN]` when written). SUPERSEDED where they differ from [DEC-221 Amendment 20](DECISIONS.md), which approved E-1 to E-5 on 2026-12-11 with these changes: XLSX is written with `openpyxl` (not an in-house writer); delivery is a completed file with a ticket (not a single streamed response); timestamps are lossless ISO-8601 text with the per-instant UTC offset and every canonical fractional digit (not the screen's truncated form); Time-of-Day carries an unwrapped day prefix when the rows leave the reference day (not a wrapping clock); CSV text labels are neutralised against formula injection; the cell caps are CSV 20,000,000 and XLSX 4,000,000 (below the 50,000,000 / 10,000,000 ceilings).** S6-0 is a readiness and design assessment only
([DEC-221 Amendment 19](DECISIONS.md)). No S6 production code, UI change, API, dependency or configuration exists or is authorised until the
decisions E-1 to E-5 (section 11) are approved. Facts below are `[FACT]` with their source; everything else is a recommendation.

Related: [TABLE_PAGE_DESIGN_SPECIFICATION.md](TABLE_PAGE_DESIGN_SPECIFICATION.md) sections 4 (integrity rules), 6.5 (O-3 value states), 6.6 (O-5 timestamp
text), 8.2 (performance targets); [S5c closure record](TABLE_PAGE_REDESIGN_S5C_CLOSURE_2026-12-10.md); DEC-221 Amendments 5, 12, 16, 19; DEC-222.

## 1. Baseline (report item B)

* Branch `feature/table-s6-export-20261211`, isolated worktree, created from the accepted S5 candidate plus its deployment and acceptance documentation:
  S5 candidate `uat/dev-table-s5-20261211` @ `f91e898` (deployed to DEV, owner UAT accepted), accepted S5c source `a60a48b`, then the documentation
  commits `856d19c` (deployment record) and `d34bf8f` (S5 acceptance, DEC-221 Amendment 19). This record is the next commit.
* Production trees, verified at the S6 base and equal to the accepted S5 trees: `backend/app` `56a2dda6addf7089c3fb73415a17162577b5eafc`,
  `frontend/` `9ca24813be48f029354f865ad70692ef3739af1c`.
* Preserved untouched: the published `uat/dev-table-s5-20261211` (local and remote `f91e898`); `uat/dev-table-s4-20261206` (`4db7cd9`, the rollback
  reference: Deploy Powerwave on that ref, `target=dev`, never `main`); `main` (`930c782`); PROD; IC01; IC03; Timestamp Display Standardisation.
* **Integration governance `[OPEN]`, not performed.** `main` is `930c782` and holds none of Table S3 to S5. Integrating S5 is a separate gated step:
  any merge to `main` auto-deploys DEV (`deploy-dev.yml`) and would overwrite the accepted UAT build; PROD needs production sizing first; the IC01
  reconciliation (O-12) is pending. Because the S6 branch descends from S5, S6 can only reach `main` after, or together with, that step. It needs its
  own owner-approved plan; this record only identifies it.

## 2. Existing export capability audit (report item C)

| Area | Actual current state `[FACT]` (source) |
|---|---|
| Per-table Export button | Present in every table toolbar, **permanently disabled** with the title "Export is not available yet" (`frontend/table-time.js`: markup line 160, `refs.export.disabled = true` in the refresh). Pinned by `backend/tests/test_frontend_table_time_s4.py` (asserts the `disabled` attribute), `browser-tests/table-s4-toolbar.spec.js` (six controls, Export disabled and visible) and a comment in `table-s5b-core.spec.js`. |
| Legacy Table export | **None.** The Canonical Table View (`GET .../sources/{id}/table`, `app/services/table_service.py`) has no export route or control; its time formatting is the DEC-074 cleaned-export formatting (`format_absolute_iso` / `format_relative_seconds`), a different text rule from the Table page (UTC ISO / relative seconds, not the display-timezone rule of O-5). Nothing legacy is reusable as an export. |
| CSV export | Only the **Data Preparation cleaned export** (`POST .../preparation-sources/{id}/export`, `app/services/preparation_export_service.py`, 825 lines): stdlib `csv.writer`, comma, UTF-8 **without BOM**, CRLF, header row; builds the whole file in memory and returns it as one `Response` (no streaming); explicit null written as the literal `null`, blank as an empty field; duplicate column names disambiguated with a `__C` letter suffix; **no spreadsheet-formula neutralisation**; no row limit. Not Table data. |
| Excel export | Same service: `openpyxl.Workbook(write_only=True)`, single sheet, rows appended, whole file saved to a `BytesIO` (in memory). openpyxl 3.1.5 is already a pinned runtime dependency (`backend/requirements.txt`; used for .xlsx ingestion). **No worksheet row-limit handling, no formula neutralisation.** |
| Other downloads | Frontend: `fetch` → `Blob` → `<a download>` for the Data Preparation export (`index.html` `wwDataPrepExport`; the whole file is buffered in the browser; the filename is read from `Content-Disposition`, which `CORSMiddleware` exposes), and a JSON `Blob` download for reference profiles. |
| File-generation libraries | Python: `csv`, `zipfile` (stdlib), `openpyxl==3.1.5`. No XlsxWriter, no Excel date helper. Frontend: none (no SheetJS, no CSV helper). |
| Backend streaming / download | **None.** No `StreamingResponse`, `FileResponse` or `BackgroundTask` anywhere in `backend/app`. Every download is an in-memory `Response`. |
| Independent Table APIs | `POST .../sources/{id}/table-window` (rows ≤ 2,000, channels ≤ 256, cells ≤ 250,000 per request), `table-range`, `table-nearest` (`app/api/v1/sources.py`, `table_data_service.py`, `table_time_service.py`). Window text is `values` + sparse `exceptions` (`nan`, `pos_inf`, `neg_inf`, `invalid`, `missing`), integer `elapsed_ns`, origin as `origin_epoch_s` + `origin_frac_ns`. |
| Synchronised Table APIs | `POST .../table-groups/{group_id}/{eligibility,window,range,nearest}` (`app/api/v1/table_groups.py`, `table_sync_service.py`): same shapes over the union; revision tokens (`membership`, `participants`, `timing`, `revision`); `expected_group_revision` refuses a changed group with 409. |
| O3 union index | `UnionIndex` in `table_sync_union.py`, cached by `TableSyncCache` (`table_sync_cache.py`) under key `(workspace, page_session, group, participants token)`; byte-capped LRU (64 MiB, 50 % workspace quota, 32 MiB largest entry, 128 MiB transient budget, one build at a time); `Lease` pins an entry while a request uses it; a workspace epoch makes a source removal, reset or time-reference change discard in-flight work. **The page session is part of the key** (`X-Powerwave-Session` header, set by a middleware in `main.py`; absent on a plain browser navigation). |
| Logical column model | Frontend, **not DOM**: `wwTpSelTables()` (per table, ordered keys) + `wwTpSelColumnInfo(key)` (source id, native `channelName`, `displayName`, `unit`, `signalType`, `origin`) in `table-selection.js`; for a synchronised table `wwTpSyncColumnsOf(participants)` in `table-sync.js` (global activation order). The grid only receives these (`wwTpGridSetColumns`); S5c OP-F1A windows the *rendered* columns but the logical list is complete. Calculated columns carry `origin !== "raw"` and show "not available" (S8). |
| Timestamp and number text | **Browser only.** `frontend/table-format.js` (`wwTpFmtTimeline`, `wwTpFmtValue`): shortest round-trip number text (JavaScript `String(number)`), `NaN` / `Inf` / `-Inf` / `N/A` / empty tokens, timestamps truncated (never rounded) in the shared display timezone (`POWERWAVE_CONFIG.displayTimezone`, default `Asia/Kuala_Lumpur`) via `Intl`. The formatter already accepts a `digits` override ("a future full-precision copy"). |
| Recording-label disambiguation | Frontend only: `wwTpWsRecordingLabels()` (`table-workspace.js`): station; then date/clock; then extra text; then a stable `#n` taken from sorted source ids. Display names (custom channel names) are frontend-only (`wwChannelDisplayName`). |
| Workspace / source lifecycle | Workspaces and sources are in-memory (DEC-015); `DELETE` of a source or workspace and the time-reference change bump the cache epoch (`evict_*`, `_bump`); an in-flight build for an old epoch is discarded. A recording's samples are immutable; only its time-reference interpretation (`time_reference_revision`) can change. |
| Resource limits | `TableSyncLimits` (above), `TABLE_WINDOW_*` request caps, `max_event_upload_size`. **No export-specific limit exists.** The public reverse proxy is Caddy, configured on the VPS and **not in this repository**: its streaming, buffering and timeout behaviour is unknown here `[OPEN]`. |
| Export / download tests | `backend/tests/test_preparation_export_service.py` (Data Preparation only). None for the Table page. |

## 3. Reusable components (report item D)

**Reusable as-is:** `fetch_table_window` and `fetch_window` (chunked value retrieval with the O-3 states), `resolve_table_range` / `resolve_range`
(applied-range semantics, inclusive exact integer comparison), `_resolve_signal` (kind and unit authority), `build_time_info` / the group time info
(origin, basis, `fraction_digits_exact`), `evaluate` + `check_revision` + `acquire_index` (consistent group snapshot and O3 reuse),
`TableSyncCache` leases and epochs, the request-session middleware, `CORSMiddleware` `Content-Disposition` exposure, the frontend selection model
and the synchronised participant list, the existing popover pattern (Go to Time) and status line (`.ww-tp-table-status`), the stdlib `csv` module,
`zipfile`, and `openpyxl` (already pinned).

**Reusable as a pattern only:** the Data Preparation export's response headers and `Content-Disposition` handling; its duplicate-name rule (`__C`
suffix) is *not* reused (S5b already has a different, approved recording-label rule).

**Not reusable:** the Data Preparation builders (whole file in memory, no neutralisation, different time rule); the legacy Table service.

**New (proposed):** an export service (chunk iterators over the existing retrieval functions, CSV writer, XLSX writer, text formatting), a Python port
of the browser's timestamp and number text rules guarded by golden vectors, an export endpoint, a small frontend popover and request builder.

## 4. Findings that shape the design (conflicts and limitations)

1. **Timestamp and number text exist only in the browser.** A backend-generated file needs a Python formatter. That is a second *formatter*, not a second
   timing authority (it formats the same integer `elapsed_ns` and origin), but it is a second implementation of a rule and must be proven equal.
   *Prototype evidence (scratchpad, synthetic, section 13):* an ECMAScript `Number::toString` port gives **0 mismatches in 60,006 doubles** against the
   JavaScript engine's `String()`, whereas plain Python `repr()` differs in 3.7 % of them (`1.0` vs `1`, `1e+16` vs `10000000000000000`, `1e-05` vs `0.00001`,
   `-0.0` vs `0`); Python `zoneinfo` (tzdata) gives **0 mismatches in 140,084 whole-second wall-clock conversions** against the browser's `Intl` across seven zones
   (including DST boundaries, a 30-minute and a 45-minute offset). The port is feasible and testable; the golden vectors must be produced by the JavaScript
   formatter itself so the frontend stays the reference.
2. **The screen's date-in-header timestamp rule is not self-contained in a file.** O-5 shows the date once in the header and `HH:mm:ss.fraction` in the rows.
   A file loses the header context when its rows are filtered, sorted or pasted. The file therefore needs the full date in every absolute row (`[PROPOSAL]`,
   section 8), which is a deliberate difference from the screen.
3. **openpyxl does not preserve doubles exactly.** `openpyxl.compat.safe_string` writes numbers with `"%.16g"`; a double that needs 17 significant digits is
   stored one unit in the last place off. Measured on the prototype: `-12.700000000000001` was stored and read back as `-12.7`. Engineering values scaled from
   raw integers frequently need 17 digits. This conflicts with "Copy and Export retain the full available precision" (specification section 4). Options in
   E-1.
4. **Excel behaviours that a file cannot control `[OPEN]`, not verified here:** a CSV text cell that looks like a date is auto-parsed by Excel on open, and
   Excel keeps about millisecond display precision for dates; `-Inf` (O-3 token) begins with `-`, which Excel may treat as a formula start; Excel displays about
   15 significant digits. The file content stays exact; the opening behaviour must be confirmed in owner UAT with real Excel.
5. **Native Excel date cells cannot carry the data:** an Excel serial is a double day-count with no timezone and no nanosecond resolution, and a Time-of-Day or
   elapsed-only recording has no calendar date to put in one. Text timestamps are recommended (E-2).
6. **Delivery.** `fetch` → `Blob` (the existing pattern) buffers the whole file in the browser, which contradicts specification section 8.2 ("export streams, no
   whole-table buffering"). A native browser download needs a plain request that cannot carry the page-session header; see the two-step design in section 9.
7. **Mid-stream failure.** After the first byte of a `200` response an error cannot become a status code; it must abort the connection so the browser shows a
   failed download, and must never write error text into the file.
8. **The existing Data Preparation export does not neutralise spreadsheet formulas (the legacy Table has no export);** untrusted recording and channel labels need it in S6 (a text label that
   begins with `=`, `+`, `-`, `@`, TAB or CR). Neutralisation applies to text labels only, never to numbers or the O-3 tokens.
9. **A Table can exceed what a worksheet holds:** 1,048,576 rows (header included) and 16,384 columns per worksheet. Tables of 400,001 rows exist in the S5c fixtures.

## 5. Recommended export architecture (report item E)

**Backend-generated, chunked, bounded.** One endpoint builds a file by iterating the *existing* retrieval functions chunk by chunk; the file is never
materialised. (Options compared in E-4.)

* **Independent table:** resolve the applied range once through `resolve_table_range` (or take the whole recording), fix the row interval `[row_start, row_end)`
  and the `time_reference_revision`, then loop `fetch_table_window(offset, limit)` for the selected columns in table order.
* **Synchronised table:** `evaluate` the group with the declared participants, `check_revision` against the caller's token, resolve the range once through
  `resolve_range`, then loop `fetch_window` for `[row_start, row_end)`. Each chunk re-evaluates and re-checks the revision and takes (and releases) its own
  lease, exactly as the browser's own windows do, so an export never pins the O3 entry for minutes and never blocks other builds.
* **Chunking:** rows per chunk = `min(2000, 250000 // columns)`; a table with more than 256 logical columns (the OP-F1A fixtures reach 288) is fetched in
  column blocks of at most 256 and merged per row chunk. The export calls the services directly; it does not widen the API's request caps.
* **Output:** each chunk is converted to text (CSV rows) or sheet XML (XLSX rows) and written to the response stream. Memory is O(one chunk).
* **Formatting:** a new Python module formats timestamps and numbers by the browser's rules (finding 1), gated by golden vectors.
* **Delivery:** `[PROPOSAL]` two steps, so that validation errors are ordinary JSON and the download is a native streaming browser download: (1) `POST` the
  export specification (with the page-session header) → the server validates, admits, resolves the range and revisions and returns a short-lived unguessable
  ticket; (2) a plain `GET` of that ticket streams the file with `Content-Disposition: attachment`. The ticket carries the validated snapshot and the page
  session the `POST` supplied, so the `GET` reuses the same O3 entry. Alternative with no new server state: a single `POST` read with `fetch` into a `Blob`
  (buffers the file in the browser; no streaming save; acceptable only for modest sizes). See E-4.

## 6. File structures with actual examples (report item F)

All examples below are **real output of a scratchpad prototype run on synthetic data** (not production code, nothing committed beyond this text).

**Common rules `[PROPOSAL]`:** one header row; first column `Timestamp`; one column per active logical column in table order; no interpolation, resampling,
downsampling, nearest-sample substitution, sample-and-hold or invented precision; missing sample = empty cell; valid zero = `0`; non-finite = `NaN`, `Inf`,
`-Inf`, `N/A` (O-3); numbers are the shortest round-trip text equal to the screen; digital values are integers; header = display name, then ` (unit)` (unit from
the backend's own channel authority), then for a synchronised table ` - ` and the recording label (the existing S5b rule, made unique by `#n`); a header that
still collides is made unique by `#2`, `#3` in column order.

**CSV `[PROPOSAL]`:** UTF-8 (BOM: E-1), comma, CRLF, RFC 4180 quoting through the stdlib `csv` writer; text labels neutralised; the zone or time basis is in the
`Timestamp` header, so the file is self-describing without a second file.

Synchronised table (two recordings, interleaved keys; every cell state present; one hostile label shown neutralised):

```text
Timestamp (Asia/Kuala_Lumpur),"'=HYPERLINK(""http://example.invalid"",""x"") (kV)",I1 (A) - STN_A,DIG00 - STN_A,V1 (kV) - STN_B
2026-03-06 10:05:00.123456,11.5,0,0,
2026-03-06 10:05:00.124456,,,,-3.25e-7
2026-03-06 10:05:00.125456,NaN,10000000000000000,1,
2026-03-06 10:05:00.126456,,,,Inf
2026-03-06 10:05:00.127456,-12.700000000000001,-Inf,0,7
```

Independent table, absolute, crossing midnight in the display zone (the date is in every row):

```text
Timestamp (Asia/Kuala_Lumpur),V1 (kV),I1 (A),DIG00
2026-03-06 23:59:59.998,0,50,0
2026-03-06 23:59:59.999,11.5,49.99,0
2026-03-07 00:00:00.000,-3.25e-7,0.00001,1
2026-03-07 00:00:00.001,12.700000000000001,1e+21,1
```

Time-of-Day and elapsed-only independent tables (no date, no zone is manufactured):

```text
Time of day (no calendar date),V1 (kV)                       Elapsed time (s) - recorder clock unverified,V1 (kV)
23:59:59.999,1                                               0.000,1
00:00:00.000,2                                               0.001,2
```

**XLSX `[PROPOSAL]`:** worksheet `Table` (same header and rows as the CSV; numbers are numeric cells; timestamps and O-3 tokens are **text** cells; a missing
sample is **no cell**; every label is written as a string cell, so no cell can become a formula), and worksheet `Export information` (table, time basis and
display timezone, row and column counts, range, token legend, export time). Cell grid of the same synchronised example, read back with openpyxl
(`n` numeric, `s` string, `-` no cell):

```text
Table        A (Timestamp, s)               B (hostile label, s)   C (I1, s)  D (DIG00, s)  E (V1 - STN_B, s)
row 2        2026-03-06 10:05:00.123456 s   11.5 n                 0 n        0 n           -
row 3        2026-03-06 10:05:00.124456 s   -                      -          -             -3.25e-07 n
row 4        2026-03-06 10:05:00.125456 s   NaN s                  1e+16 n    1 n           -
row 5        2026-03-06 10:05:00.126456 s   -                      -          -             Inf s
row 6        2026-03-06 10:05:00.127456 s   -12.7 n (!)            -Inf s     0 n           7 n
Export information: Table / Time basis / Rows exported / Range / Columns / Non-finite tokens / Exported at
```

`(!)`: the openpyxl round-trip lost `-12.700000000000001` to `-12.7` (finding 3). The hostile label was stored as the string `=HYPERLINK(...) (kV)`, not a formula.

## 7. Limits of the formats and what happens beyond them

* **CSV:** no format limit. **XLSX:** at most 1,048,576 rows including the header and 16,384 columns per worksheet. Beyond a limit the export is **refused
  before any byte is written**, with the row and column counts and the alternatives (CSV, or an applied time range); never truncated. Optional alternative
  (E-1): split into numbered worksheets `Table 1`, `Table 2`.
* A cell-count cap per export (E-4) bounds time and disk for either format.
* Excel displays about 15 significant digits; the file holds the stored double (with the writer of E-1). No claim of 17-digit display is made.

## 8. Recommended timestamp representation (report item G, decision E-2)

`[PROPOSAL]`, using the existing authority only (the S3 integer `elapsed_ns` + exact origin; the shared display timezone; no new timezone rule):

| Basis | Text in every row | Header |
|---|---|---|
| Verified absolute | `YYYY-MM-DD HH:mm:ss.fraction` in the display timezone — **the date is in every row**, also when the recording stays within one date (a deliberate difference from the screen, finding 2) | `Timestamp (<IANA zone>)` |
| Time of Day | `HH:mm:ss.fraction`, wrapping at midnight as on screen; no date | `Time of day (no calendar date)` |
| Elapsed-only / unverified clock | seconds from the recording's own start, as an exact decimal from the integer nanoseconds (never a float); no date, no zone | `Elapsed time (s) - recorder clock unverified` (or the existing reason text) |

* **Fraction digits:** the screen's rule (`wwTpFmtFractionDigits`): the fewest digits that write every native timestamp exactly, capped at microseconds unless the
  recording's own spacing is finer; one digit count per table; **truncated, never rounded**; for a synchronised group the maximum of its participants' digits, capped at
  microseconds (the group carries no minimum spacing). The file never shows more precision than the recording has. (`fraction_digits_exact` alone is not used: it can
  expose float-derived digits.)
* **Why text:** it is exact and unambiguous, carries the zone in the header, and needs no invented date or timezone. **Native Excel date-times are not recommended**
  (no nanoseconds, no zone, impossible for date-free bases).
* **Optional (decision):** a trailing exact `Elapsed (ns)` integer column as a machine key. Not recommended by default (it adds a column the Table does not show).
* **CSV opened in Excel** may auto-parse the text timestamp and display it to milliseconds; the file is unchanged. XLSX avoids this because the cell is a string.
* Time-of-Day timestamps wrap at midnight (as on screen); the row order stays chronological. Stated, not solved.

## 9. Recommended resource and lifecycle controls (report item H)

**Measured prototype throughput (this laptop, single thread, synthetic, scratchpad; the DEV VPS — 2 vCPU, about 3.8 GiB — is not measured):**

| Case | Result |
|---|---|
| Number text, ECMAScript port, 2 M cells | 1.5 µs/cell; 0.6 µs/cell with a `repr` fast path (identical output) |
| Timestamp text, 100,000 rows, wall clock cached per second | 0.05 s |
| CSV, 100,000 rows × 20 numeric columns (2 M cells, 40 MB) | about 2 s; peak working set at the process baseline |
| CSV, 400,000 × 20 (8 M cells, 161 MB) | about 16 s |
| XLSX with openpyxl `write_only`, 100,000 × 20 (28 MB file) | 23–39 s (11–19 µs/cell); peak working set 49 MB (+21 MB) and flat from 100k to 400k rows |
| XLSX with openpyxl, 400,000 × 20 (111 MB file) | 104–131 s; **temporary sheet XML 431 MB uncompressed** before zipping |

An openpyxl XLSX therefore needs a temporary file about 4× the final size and cannot stream; a minimal in-house streaming sheet writer (standard library
`zipfile` + XML, no dependency; E-1) would stream without temporary files and preserve exact doubles, but is new code and is **unmeasured** here.

**Controls `[PROPOSAL]`, initial DEV values labelled provisional like `TableSyncLimits`:**

* admission before any byte: cell cap per export (rows × columns) — suggested CSV 50 M, XLSX 10 M cells, environment-configurable (`TABLE_EXPORT_*`); XLSX
  row and column limits; unsupported or calculated columns refused; empty selection refused; errors as JSON with stable codes.
* concurrency: one export at a time per process and per workspace; further requests get `503 export_busy` with `Retry-After` (the pattern of `table_sync_busy`).
* chunk memory bound (section 5); per-chunk revision check; no lease held across chunks.
* **O3 reuse:** the export must carry the same page session as the table's own windows so it hits the cached union index; without it a second index build
  (64 B/row transient) would compete with the table's. Test: cache hit counters unchanged across an export.
* **Snapshot (E-5):** the request carries the table kind, workspace, recording (or group and ordered participants), the ordered columns, the *applied range as
  the user's From/To in the table's basis* (re-resolved by the backend through `resolve_*`, so the backend never trusts client row numbers) or "entire table",
  the expected `time_reference_revision` / group `tokens.revision`, the display timezone (validated by `zoneinfo`; recorded in the file), the format, and
  bounded header texts. Before the first byte a changed revision is `409 export_revision_changed`; **during** the stream a changed revision, a removed
  recording, a workspace reset or an epoch change **aborts the connection** (failed download) — data of two revisions are never mixed, and no error text is
  written into the file.
* **User actions during an export:** changing the selection, the range or the table afterwards does not affect it (snapshot); removing a source or resetting
  the workspace aborts it; navigating or reloading the page does not stop a native download; a disconnected client stops the generator and releases
  everything (generator `finally`).
* **Temporary storage:** none with the streaming design; with openpyxl-based XLSX a temporary file in the existing writable storage path, removed in `finally`
  and swept at start-up.
* **`[OPEN]`:** Caddy (VPS-level, not in this repository) streaming, buffering and timeout behaviour, and corporate proxies that intercept downloads (a DEV
  request from the verification machine was redirected to a corporate sign-in page): to be checked on DEV in S6-3, not assumed.

## 10. Proposed minimal Export UI/UX (report item I)

Entry point: the existing per-table Export button, no new toolbar, no export page.

* Click opens a small popover (the Go to Time popover pattern) with: **Format** (`CSV` | `Excel (.xlsx)`); **Range** (`Applied time range — N rows` | `Entire table — M rows`), shown
  only when a range is applied; one line `N rows × K columns`; the primary **Export** button.
* **Disabled with a reason** (title and the existing status line): no samples loaded; empty table or an applied range with no rows; no columns; a synchronised table
  that is preparing, refused or over a resource limit; calculated columns present (until S8); `Excel` when the row or column limit would be exceeded (the counts are
  shown) — never a silent truncation.
* **Progress / cancel / failure:** "Preparing export…" until the download starts; after that the browser's own download UI shows progress and cancel (the length is not
  known up front, so no percentage is invented). A refusal or failure appears in the existing status line with the stable code's message.
* **Filename `[PROPOSAL]`:** `<recording or Synchronised-Group-N>_<first timestamp as YYYYMMDD-HHMMSS>_table.<csv|xlsx>`, ASCII-sanitised and length-capped.
* Counts come from state the frontend already holds (the applied row interval and the table's rows); nothing expensive is prepared to show them.
* All text and symbols follow the existing notation rules (`wwElectricalSymbol*` / `wwRichLabelHtml`) and are verified visually in S6-2.

## 11. Decisions requiring owner approval (report item J)

All are `[OPEN]` until approved; the recommended option is first.

**E-1 Formats and file structure**
* E-1a CSV encoding: **UTF-8 with BOM** (Excel reads non-ASCII units such as °, Ω, µ correctly; a few strict parsers show the BOM) — alternative: without BOM (the Data Preparation precedent).
* E-1b XLSX writer: **a minimal in-house streaming writer** (exact doubles, no temporary file, stdlib only; new code, to be proved by read-back tests and Excel UAT) — alternative: `openpyxl` `write_only` (already pinned; stores 16 significant digits, so doubles can be off by one unit in the last place; needs temporary storage about 4× the file; disclose the limitation).
* E-1c Beyond the Excel row limit: **refuse with counts, offer CSV or an applied range** — alternative: split into numbered worksheets.
* E-1d Metadata: **XLSX `Export information` worksheet; CSV data-only with the zone / basis in the `Timestamp` header** — alternative: an optional secondary "with provenance" ZIP as the Data Preparation export has (deferred unless wanted).
* E-1e Value text: **identical to the screen** (shortest round-trip, the ECMAScript rules, golden-vector gated) — alternative: Python `repr` (round-trips to the same double but differs from the screen in notation, e.g. `1.0`).
* E-1f O-3 tokens in files: **`NaN`, `Inf`, `-Inf`, `N/A` as text, empty for missing** (as approved), with the Excel `-Inf` behaviour confirmed in UAT.

**E-2 Timestamp representation** — E-2a **full date in every absolute row** (vs the screen's header-date rule); E-2b **text timestamps** (vs native Excel date-time); E-2c screen fraction-digit rule, truncated; E-2d Time-of-Day wrap stated, not disambiguated; E-2e optional exact `Elapsed (ns)` column: **not by default**.

**E-3 Logical columns and headers** — export from the selection model, never the DOM; **backend-authoritative unit, frontend-supplied display name and recording label (bounded, sanitised)**; header uniqueness by `#n`; E-3d **refuse a table that contains calculated columns until S8** (alternative: export the raw columns with an explicit notice — not recommended, it is a silent subset).

**E-4 Generation, delivery and limits** — E-4a **backend chunked streaming generation** (vs browser generation: hundreds of requests for large tables, whole-file buffering, no streaming save in Firefox and Safari; vs a temporary-file export: only needed for an openpyxl XLSX); E-4b **two-step ticket delivery** (new small in-memory, expiring ticket registry; native streaming download) vs a single `fetch` → `Blob` (no new state; buffers in the browser; modest sizes only); E-4c **port the formatter to Python gated by golden vectors from the JavaScript formatter** (vs generating in the browser); E-4d provisional limits (section 9) and the 503 busy policy.

**E-5 Snapshot and lifecycle** — **abort the stream on any revision change, source removal or reset; never complete with mixed data; never put an error into the file**; pre-flight `409` for a stale request; per-chunk lease (no long pin).

## 12. Proposed S6 slices and targeted acceptance tests (report item K)

Kept to three, with the owner's approval needed once (this record) and at the S6-3 UAT.

* **S6-1 Export backend.** Formatter port + golden vectors; chunk iterators (independent and synchronised); CSV writer; XLSX writer; admission and limits; endpoints (and the
  ticket registry if E-4b); stable error codes; lifecycle aborts. Tests: cell-by-cell equivalence with the window API on the S5a-0 fixtures A to J (including coincident
  keys, missing, NaN, ±Inf, zero, digital); CSV parse-back and XLSX read-back (cell types, no formulas, tokens, no cell for missing); applied range equals
  `resolve_*`; timestamp golden vectors for absolute / Time-of-Day / elapsed / cross-midnight / DST zone / 9-digit; number golden vectors; formula-neutralisation of labels;
  header uniqueness; XLSX row and column limit refusal with counts; cell-cap refusal; revision-changed 409 and mid-stream abort; source removal and workspace reset during
  a stream; concurrency 503; no second O3 build (cache counters); chunk memory bounded; no temporary-file leak; a table of more than 256 columns.
* **S6-2 Export frontend.** Popover, request builder from the selection model / synchronised participants, download trigger, states and messages, the new asset in the
  Dockerfile (a guard test, the missing-COPY trap of S1), electrical-notation verification. Tests: export of a wide table whose columns are outside the rendered window; applied
  range vs entire table; synchronised export; Playwright `download` event content check; failure display; the disabled reasons. **Existing tests that pin Export disabled must be
  changed deliberately:** `backend/tests/test_frontend_table_time_s4.py:50`, `browser-tests/table-s4-toolbar.spec.js` (the `export` role assertions) and the comment in
  `table-s5b-core.spec.js`, plus the `refs.export.disabled = true` line and tooltip in `frontend/table-time.js`.
* **S6-3 Targeted validation and DEV UAT.** Affected Table integration only (DEC-221 Amendment 16: no full regression, no soak, no benchmark matrix); large-export resource check on
  a synthetic scaled fixture; DEV deployment by the established route; owner hands-on UAT in real Excel (open behaviour of `-Inf`, text timestamps, precision), Caddy streaming and a
  proxy check.

## 13. Risks, limitations and dependencies (report item L)

* **Dependencies:** none new. `openpyxl` and the stdlib only; an in-house XLSX writer adds code, not a dependency.
* **Precision:** openpyxl's 16-digit storage (finding 3); Excel's 15-digit display; text timestamps in CSV re-parsed by Excel.
* **A second formatter** must stay equal to the browser's; golden vectors and a test that fails when `table-format.js` changes without a vector update mitigate it. The browser engines
  differ only if they violate ECMAScript; `Intl` and `zoneinfo` can differ for historical offsets (none found in 140,084 checks, seven zones) and for a tz database version skew.
* **Proxy / network:** Caddy streaming and timeouts unknown; corporate proxies may intercept the download.
* **Server load:** a 2 vCPU shared VPS; the provisional caps are untested there. An export competes with the table's own requests; one at a time per process bounds it.
* **Ticket registry** (if E-4b): new in-memory state with a TTL; capability URL semantics until authentication exists (an unguessable token, bound to the workspace and session, single use).
* **Time-Of-Day wrap and unverified clocks** are stated limitations, not solved.
* **Calculated channels** are excluded until S8.
* **Tests that pin the disabled button** must change in S6-2.
* **Integration** of S3 to S5 into `main` is a prerequisite to shipping S6 (section 1).

## 14. Evidence and provenance (DEC-222)

The prototype scripts, their outputs, the generated example workbook and the throughput logs are kept **outside the repository** (session scratchpad). All data is synthetic
(generated sine and random doubles, fictitious station labels `STN_A` / `STN_B`, an `example.invalid` hostile label). No private recording, identifier, screenshot or binary is committed.
The numbers in this record are the prototype's own measurements on one laptop and are not production capabilities.

## 15. Local documentation commits (report item M)

* S5 acceptance (`feature/table-s5c-closure-20261210`, local): `d34bf8f` (on `856d19c`, `f91e898`).
* S6-0 branch `feature/table-s6-export-20261211`: base `d34bf8f`; this record is its first commit (the SHA is in the hand-over report; a document cannot name its own commit).
* Nothing is pushed, merged or deployed.

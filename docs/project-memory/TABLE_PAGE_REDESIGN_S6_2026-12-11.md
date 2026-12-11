# Table Page Redesign — S6: per-table export, implementation and targeted validation (2026-12-11)

**Status: implemented locally; targeted validation complete; awaiting owner acceptance and a separate DEV publication authorisation.** Decisions: [DEC-221 Amendment 20](DECISIONS.md) (E-1 to E-5 approved as amended). Readiness: [TABLE_PAGE_REDESIGN_S6_0_2026-12-11.md](TABLE_PAGE_REDESIGN_S6_0_2026-12-11.md) (superseded where it differs from the amendment). Regression policy: DEC-221 Amendment 16 (risk-based). Confidentiality: DEC-222. Nothing here is pushed, merged or deployed. All fixtures and evidence are synthetic; generated CSV/XLSX files, traces and measurement logs are kept outside the repository.

## 1. What S6 delivers

The per-table **Export** button (which was present and disabled since S4) now exports ONE table — independent or synchronised — to **CSV** or **Excel (.xlsx)**, for the **applied time range** or the **entire table**. The file is generated on the server from the same retrieval services the Table itself uses, as a completed file, and delivered by a short-lived ticket as a native browser download.

Export is a representation and delivery layer. It adds no timestamp authority, synchronisation engine, Time Group derivation, calculation, native-sample transformation or unit conversion; it reads no rendered HTML and no cached frontend window; it applies no Waveform offset and no per-unit conversion; it does not interpolate, resample, fill, substitute or truncate.

## 2. Architecture and the feasibility checkpoint (E-4, §7.2 of the brief)

| Question | Verified answer (`[FACT]`) |
|---|---|
| ASGI lifecycle and worker model | One `uvicorn` process (`backend/Dockerfile`: no `--workers`; `compose*.yaml` set no worker count). Route handlers are synchronous (`def`) and run in the thread pool, so CPU work never blocks the event loop. The generation therefore runs in **one background `threading.Thread` per export** with an **in-process** registry. The single process makes "one active generation per process" a real global limit; running several workers would multiply it (documented, §9). |
| Request timeout | None applies: the POST returns `202` immediately; the status is polled. The generation has its own configurable limit (3,600 s). The proxy's own timeouts do not see the generation, only short requests and the download. |
| Temporary storage | `STORAGE_PATH` is mandatory (a writable directory; the container mounts `/data`). The export directory is `<STORAGE_PATH>/temporary/table-exports/` (the existing, previously unused `temporary` category), owned by the export module alone, purged at start-up and shut-down. |
| `openpyxl` temporary XML | `openpyxl` 3.1.5 write-only streams each sheet into a file created by `create_temporary_file()` in the **system** temporary directory and removes it only on a successful save. The export routes that call (thread-locally, other callers untouched) into the job's own directory, closes the sheet streams on failure and removes the directory; a test asserts that no `openpyxl.*` file remains in the system temporary directory after success **and** after an injected failure. |
| Authentication and workspace access | The platform has **no user authentication** today; the workspace id in the path is the only credential, and the page-session nonce (`X-Powerwave-Session`) scopes the page's cache and interpretations. Status and cancel answer only for the workspace and page session that started the export. The native download cannot carry a header, so its credential is the **ticket** (256 random bits, workspace-scoped). No authentication was weakened and no redesign was needed. |
| Context propagation | The request's page session selects the O3 cache key and a per-session time-reference view. A plain thread does not inherit it, so the export thread starts in a **copy of the request context** (`contextvars.copy_context().run`) and sets the session again from the snapshot. Tests: the export of a prepared synchronised table causes **zero** cache misses or builds and at least one hit; a request under another session is a stale group (409). |
| Cleanup after failure or restart | Every failure path removes the job directory; expired, consumed, cancelled and invalidated files are removed; the directory is purged at start-up (a process that died cannot leave a file that the next process would serve, because tickets are in memory). |
| Decision boundary | None reached. No durable job infrastructure, Redis, Celery, new dependency, authentication redesign, proxy change or custom XLSX writer was needed. |

Delivery sequence implemented: **validate and admit → capture the immutable snapshot → generate in bounded chunks → verify counts → rename to the final name → issue the ticket → native download → cleanup.**

## 3. Backend

New modules (additive): `app/services/table_export_service.py` (admission, snapshot, chunk sources, CSV and XLSX writers, job registry, tickets, lifecycle), `app/services/table_export_format.py` (value, timestamp and header text), `app/schemas/table_export.py`, `app/api/v1/table_exports.py`; `TableExportLimits` in `app/config.py`; export error classes in `app/services/errors.py`. Existing files changed only by dependency wiring (`main.py`) and four one-line lifecycle hooks next to the existing `table_sync.evict_*` calls (`sources.py`, `workspaces.py`). **No retrieval, range, revision, O3 index or cache code was changed.**

Endpoints (`/api/v1/workspaces/{ws}/table-exports`): `POST /validate` (counts and limits, generates nothing), `POST` (admit; `202` or `503 table_export_busy` with `Retry-After`), `GET /{job}` (status), `DELETE /{job}` (cancel or abandon), `GET /downloads/{ticket}` (the native download).

Retrieval reuse: independent — `resolve_table_range` once at admission, then `fetch_table_window` per chunk; synchronised — `evaluate` + `check_revision` + `resolve_range` / `read_timeline` at admission, then `evaluate` + `check_revision` + `fetch_window` **per chunk** (so a group that changed since the snapshot is refused exactly as for the Table's own windows). Each window takes and releases its own lease: an export never pins the O3 entry. Chunks hold at most 250,000 cells and 2,000 rows; a table of more than 256 logical columns is read in blocks of at most 256 columns over the same rows, and the integer row keys of the blocks must be identical (otherwise the export aborts) — that is the proof that columns of different blocks correspond to the same rows.

## 4. File structure

CSV: UTF-8 with BOM, comma, CRLF, RFC 4180 quoting, one header row, Timestamp first. XLSX: `Table` and `Export information` worksheets. Examples (synthetic; STN_A / STN_B are fictitious):

```text
Timestamp (Asia/Kuala_Lumpur),VA (kV) — STN_A,VA (kV) — STN_B,D1 — STN_B
2026-03-06T10:05:00.123456+08:00,0,,
2026-03-06T10:05:00.124456+08:00,10,,
2026-03-06T10:05:00.126456+08:00,30,100,1
2026-03-06T10:05:00.128456+08:00,50,,
2026-03-06T10:05:00.129456+08:00,60,NaN,1
2026-03-06T10:05:00.130956+08:00,,400,1
2026-03-06T10:05:00.132456+08:00,90,Inf,1
2026-03-06T10:05:00.135456+08:00,,-Inf,1
```

(Real output of the synchronised-table test fixture, rows 1, 2, 4, 6, 7, 9, 11 and 12 of 12 shown. An empty field is a native sample that does not exist at that timestamp; `0` is a recorded zero; `.130956` is the 7.5 ms sample of the second recording, so the group carries six fraction digits.) **The same synchronised table as XLSX, read back with `openpyxl` (value and cell type: `s` text, `n` numeric, blank = no cell)** — real output of the same fixture:

```text
sheets: ['Table', 'Export information']   13 rows x 4 columns
row  1  ('Timestamp (Asia/Kuala_Lumpur)','s')  ('VA (kV) — STN_A','s')  ('VA (kV) — STN_B','s')  ('D1 — STN_B','s')
row  2  ('2026-03-06T10:05:00.123456+08:00','s')  (0,'n')   (blank)      (blank)
row  3  ('2026-03-06T10:05:00.124456+08:00','s')  (10,'n')  (blank)      (blank)
row  5  ('2026-03-06T10:05:00.126456+08:00','s')  (30,'n')  (100,'n')    (1,'n')
row  8  ('2026-03-06T10:05:00.129456+08:00','s')  (60,'n')  ('NaN','s')  (1,'n')
row  9  ('2026-03-06T10:05:00.130456+08:00','s')  (70,'n')  (blank)      (blank)
row 13  ('2026-03-06T10:05:00.135456+08:00','s')  (blank)   ('-Inf','s') (1,'n')
```

In XLSX the timestamp and the `NaN` / `Inf` / `-Inf` / `N/A` tokens are explicit text cells, finite values are numeric cells, a missing sample is a blank cell, every label is an explicit string cell (a label that begins with `=` is a string, verified by reading the workbook back), and the `Export information` sheet lists the application, build, format, **generation time (distinguished from recording time)**, table type, timing basis, recorder time basis, display timezone, scope, first and last exported timestamps, row and channel counts, timestamp precision, the recordings (label, station, file name, time basis), the column mapping and the semantics of blank cells, non-finite values and the Excel precision limitation. It contains no path, credential or infrastructure detail.

## 5. Timestamps (E-2)

| Basis | Text in every row | Evidence |
|---|---|---|
| Verified absolute | `YYYY-MM-DDTHH:MM:SS.fraction±HH:MM`, the display timezone's offset **of that very instant**, the date in every row, exactly as many digits as the recording needs to write every key | independent oracle in the tests: a regular-expression reader plus `calendar.timegm` reconstructs the canonical key of every row from the text and equals the key the test chose; offset changes (US spring and autumn, including the repeated hour) and half-hour / 45-minute zones; cross-midnight; keys differing only in the ninth digit; **230 wall-clock instants in 10 zones agree with the browser's `Intl`** (golden vectors generated by running `frontend/table-format.js` under Node) |
| Time of Day | `HH:MM:SS.fraction`; when the exported rows leave the recording's reference day every row carries `D<n> ` (`D0 23:59:59.999`, `D1 00:00:00.000`, `D-1 …`) | a recording and a synchronised group crossing midnight: strictly increasing, unambiguous, parsed back to the exact key; no date or zone invented; never starts with `=+-@` |
| Elapsed-only | exact decimal seconds from the integer nanoseconds | parsed back exactly |

A key that needs more fractional digits than the table's `fraction_digits_exact` is **refused**, never truncated (a hard invariant in the formatter). Excel cells are text, never serial dates. The digits describe the canonical key; they do not claim the recorder clock's physical accuracy.

## 6. Numbers, spreadsheet safety and Excel limits (E-1)

* Finite values are written as the Table's own text (the ECMAScript `String(number)` rules: the shortest text that parses back to the same binary64). **2,349 golden vectors from the real `table-format.js` match**; every vector and 605 random values parse back to the identical double; the 17th digit is kept (`12.700000000000001`); no fixed decimals, no 15-digit limit. A guard test fails when `table-format.js` changes without regenerating the vectors.
* XLSX numeric cells are IEEE doubles, but Excel keeps about 15 significant digits and `openpyxl` writes `%.16g`: **CSV is the preferred format when a lossless numerical round trip is required**, and this is stated in the popover and in the workbook. A finite value Excel cannot store (magnitude above `9.99999999999999E+307`, or a subnormal) is **refused** with `table_export_value_unrepresentable`, never replaced.
* CSV labels that begin with `=`, `+`, `-`, `@`, TAB, CR, line feed or a full-width form receive a visible leading `'`; numbers and the tokens (`-Inf`) are never touched; header uniqueness is decided after that step. **Trade-off:** a channel whose name genuinely begins with `-` appears with a leading `'` in CSV (not in XLSX). Real Excel behaviour on opening the CSV is a DEV UAT item.
* Worksheet limits: more than 1,048,575 data rows or 16,383 channel columns are refused with the actual counts and a suggestion (CSV or a shorter range); never split, never truncated.

## 7. Logical columns, headers and calculated channels (E-3)

The export is built from the table's logical column model (`wwTpGridLogicalColumns`, the complete ordered list including the columns outside the rendered window), never from the DOM. Header: `<display name> (<unit>) — <recording label>` (the unit is the backend's; names are bounded and sanitised; one convention for both table kinds); duplicates become ` #2`, ` #3` in column order. A table containing a calculated channel is refused in the popover ("cannot be exported yet") and by the backend (`table_export_unsupported_column`); nothing is silently omitted. No S8 functionality was implemented.

## 8. Snapshot, revision protection and lifecycle (E-5)

The request carries the logical table, the user's own applied From / To, the expected revision, the timezone and the format; the backend re-resolves the rows. Before every chunk the recordings (independent: present and unchanged `time_reference_revision` and row count) or the group (synchronised: `evaluate` + `check_revision` against the snapshot's token) are re-validated; a mismatch aborts the export, removes its directory and publishes **no** file. Hooks abort or remove an export when a participating source is removed, the workspace is reset, a source's time reference changes (that page's exports only) or the page's interpretations are cleared. Verified: scroll, selection, filter or page changes do not alter the file; **Unsynchronise after the snapshot does not cancel a valid export** (the participant set is the snapshot's own); a group change mid-generation aborts; a time reference change of another page does not.

## 9. Resource limits, concurrency and storage (E-4)

Provisional, configurable (`TABLE_EXPORT_*`), **below** the owner's ceilings, which a test enforces:

| Limit | Default | Ceiling / basis |
|---|---|---|
| CSV data cells (Timestamp counted) | 20,000,000 | ceiling 50,000,000 |
| XLSX data cells | 4,000,000 | ceiling 10,000,000 |
| Active generations | 1 per process | fixed |
| Completed files kept | 4 | |
| Export storage budget | 1 GiB (estimate: CSV 24 B/cell; XLSX 64 B/cell temporary + 16 B/cell final) | plus a 512 MiB free-disk reserve |
| Ticket lifetime / redemptions | 300 s / 3 | an interrupted transfer is retried; the file stays until expiry or Dismiss; a silent hold is dropped after 180 s |
| Generation time limit | 3,600 s | |

A second request while one is generating is `503 table_export_busy` (`Retry-After`; the value is also in the body because a cross-origin browser cannot read that header). **With several uvicorn workers each would have its own slot and budget; the deployment runs one process, which is a stated assumption, not a mechanism.** Production sizing is a separate mandatory activity; the measurements in §12 are from one laptop, not the 2 vCPU DEV VPS.

## 10. Tickets (E-4)

The ticket is 256 random bits (`secrets.token_urlsafe(32)`), valid only for the workspace in its URL path, expiring (300 s) and **redeemable at most three times** (the status reports `downloads_left`). **A transfer sent to its end does not consume it:** the server cannot tell a browser that saved the file from one that stopped reading just after the last byte was written, and an automatic download that has completed must not break the Download button of the status line. The file stays until the ticket expires, the user dismisses the export (`DELETE` frees it at once) or a participating recording changes; completed files waiting are bounded (four) and counted against the storage budget. A file is not removed while a transfer is active; **a hold that has sent nothing for 180 s is treated as a dead connection** and no longer protects the file (verified over a real socket: after a client closes an interrupted transfer, the framework may keep the response's generator suspended, so the release on disconnect is best effort and this rule is the guarantee). Redemption re-checks that the recordings still exist. The response carries `Content-Disposition: attachment` (ASCII-sanitised name), `Content-Length`, `Cache-Control: no-store, private`, `Referrer-Policy: no-referrer`, `X-Content-Type-Options: nosniff`; no filesystem path or internal identifier appears in any response (tested). The ticket appears in the URL path and may therefore appear in the server's access log and the browser history; it is useless after expiry or dismissal, and no long-lived credential is in a URL. The application knows only that the server **finished sending** the file; it never claims the browser completed or saved it.

## 11. Frontend (S6-2)

`frontend/table-export.js` (new classic script, copied by the frontend Dockerfile, guard-tested; loaded after `table-time.js`) and small hooks in `table-time.js` (markup, lifecycle, click) plus a read-only `wwTpGridLogicalColumns` in `table-grid.js`. The Export button keeps its toolbar position beside Go to Time and opens a small popover: **Format** (CSV / Excel), **Time range** (Applied — N rows / Entire table — M rows, shown only when a range is applied), `N rows × K channels plus the timestamp`, a one-line precision note, the refusal reason, **Export** and **Cancel**. Counts come from the table's own metadata and a bounded `validate` call (nothing is generated). The status line (inside the toolbar) shows *Starting export… → Generating file… N % → Export ready / failed / cancelled*, a **Download** button (a native download is also started automatically; the button is the user-gesture fallback when a browser blocks a late download), **Cancel export** (a genuine cancellation) and **Dismiss** (frees the server's copy). The download is a navigation of a **hidden frame**, never of the application's page, so an expired or invalid link cannot replace the application with an error document (a browser test that fails against the earlier plain navigation proves it). Duplicate submission is prevented; unrelated table controls stay usable while an export is pending (browser test); **leaving the Table page, Unsynchronise or removing the table's last channel do not cancel or discard a generating export: when its file is ready it is still downloaded** (the user asked for it) and a non-delivery is reported in a remaining table's status line. Disabled / refused states: samples not loaded, synchronised table updating, calculated channel present, empty applied range, format and resource limits, busy. An independent table of a refused group keeps its own export. The filename is `<station or Synchronised-Group-N>_<first timestamp as YYYYMMDD-HHMMSS>_table.<csv|xlsx>`, sanitised by the backend.

Existing tests that pinned the old disabled button were changed deliberately and narrowly (`test_frontend_table_time_s4.py`, `table-s4-toolbar.spec.js`, `table-s5b-core.spec.js`); the six-control, id-free, DOM-order and theme assertions are kept.

## 12. Targeted validation (Amendment 16)

All of it local, synthetic and risk-based (Amendment 16): no full backend or browser regression, no complete three-browser Table inventory, no soak, no S5 benchmark matrix. Tested identity: production trees `backend/app` `0b9b88263fc956429fb726681088990eb78b486b` and `frontend/` `e66d679e58149351607a9a938d2e4a73b98e1651` (commit `714a8fc`); the later commits of this slice change documents only.

**12.1 Engineering equivalence and file integrity (backend, 94 new tests: 31 formatter, 54 service and API, 9 static frontend guards).** Parsed files are compared with expectations written from the fixtures' own keys and values, never with the code under test:
* independent export equals the native data cell by cell (finite values, NaN, ±Inf, zero and negative zero, digital values, the 17th digit, 1e-7, 1e300); every timestamp parses back (independent reader: a regular expression and `calendar.timegm`) to the canonical key; 605 random values and 2,349 golden vectors round-trip to the same binary64;
* applied range = the rows `resolve_table_range` resolves, both bounds inclusive; an empty range and a missing bound are refused; entire table;
* synchronised export equals the authoritative union: the rows the group window returns, a blank field where a recording has no native sample, the states of the other recording kept, a digital missing cell never 0; the applied range of a group; a Time-of-Day group crossing midnight (strictly increasing unambiguous keys);
* time bases: absolute with non-zero, half-hour and 45-minute offsets, offset changes across US clock changes (including the repeated hour), crossing local midnight, keys differing in the ninth digit, finer than microsecond; Time of Day within one day and across midnight; elapsed-only; display timezone other than the default; an unknown timezone refused;
* more than 256 logical columns (300) in order with corresponding rows across the column blocks; chunk windows never exceed 256 columns, 2,000 rows or 250,000 cells;
* CSV: BOM, CRLF, delimiter, embedded commas, quotes and Unicode, formula neutralisation, header uniqueness before and after neutralisation; XLSX: sheet structure, text versus numeric cell types, explicit text for tokens and labels, no formula cell, blank missing cells, the information sheet content and absence of paths; the unrepresentable Excel value; worksheet row and column limits with actual counts; cell caps; calculated and duplicate columns; filename safety (path traversal, Unicode, reserved names); no private path or internal identifier in any response.

**12.2 Resource and lifecycle.** Format and cell-cap refusal before anything is generated (`422` with counts); storage-budget refusal; the completed-file bound; busy (`503` with `Retry-After`) while one is generating, and ordinary `table-window` requests stay answered during a generation; cancel; source removal and workspace reset abort or remove an export of that workspace only; a time-reference change of another page does not abort this page's export; a revision change between chunks aborts (independent and synchronised) and leaves nothing (no directory, no ticket); Unsynchronise after the snapshot does not cancel; ticket: invalid, wrong workspace, expiry (fake clock), bounded redemptions, dismissal, a file in use not removed at expiry, a silent hold dropped; stale files of a dead process removed at start-up; status and cancel answer only for the starting page session and workspace; **no `openpyxl.*` file left in the system temporary directory after success or an injected failure; the export root holds only completed files**; **a prepared synchronised table is exported with zero O3 builds, zero misses and 201 hits** (the page session reaches the worker thread; another session is a stale group).

**12.3 Frontend and cross-browser (15 browser specs, real backend, real native downloads).** The files are read from the downloaded bytes: BOM, header, every row, exact timestamps, the generator's values (independent and synchronised), the applied range inclusive, Excel read back with the backend's `openpyxl` (sheets, text timestamp, numeric cells), 60 logical columns of which fewer are rendered, popover counts and hints, Escape and focus, the refusal and the empty range explained, duplicate-submit prevention while unrelated controls work, a **real round trip to the Waveform and back** with the export still delivered, the Download button repeating the download (three redemptions then withdrawn) without leaving the page, an invalid link inside the hidden frame, a removed recording and a workspace **deleted through the API** while the export is pending reported with nothing downloaded (the application's own reset path, which aborts the page's polls, is not exercised in the browser by these specs), Unsynchronise during generation still delivering the union. **Chromium 15/15, Firefox 15/15, WebKit 15/15** (Playwright's engines; WebKit is not Safari). Affected existing specs (toolbar, time controls, S5b core, OP-F1A column window, lifecycle): **Chromium 85/85** on the final tree (the three that pinned the disabled button were changed deliberately). Backend regression of the directly affected area (all `test_table_*`, `test_frontend_table_*`, configuration, workspaces, storage, and delete-heavy calculated-channel, measurement-group, event-reconstruction and nominal-frequency tests): **2,436 passed, 96 skipped (private owner-data specs, unchanged), 0 failed.** Not run, by Amendment 16: the full backend and browser suites, three-browser inventories of unaffected specs, the soak.

**12.4 Performance characterisation (one developer laptop, 14 logical processors, real uvicorn and sockets, synthetic data; NOT the 2 vCPU DEV VPS and not a capacity statement).** Generation duration includes the polling; download is the transfer to the local client.

| Case | Cells | Result |
|---|---|---|
| CSV, 20,000 rows × 8 | 0.18 M | 0.64 s; 3.5 MiB |
| XLSX, 20,000 rows × 8 | 0.18 M | 2.3 s; 2.3 MiB file, 11 MiB export-directory peak |
| CSV, 400,000 rows × 20, with ordinary `table-window` traffic | 8.4 M | 13.7 s; 157 MiB; no temporary storage beyond the file |
| XLSX, 100,000 rows × 20 (admitted), with ordinary `table-window` traffic | 2.1 M | 26.2 s; 26.6 MiB file; **128 MiB peak** in the export directory while generating (the sheet XML is about 5× the workbook) |
| CSV, synchronised union 400,000 rows × 8 | 3.6 M | 3.6 s; 43 MiB; O3 builds 0, hits 201 |
| XLSX 1.1 M rows / CSV 31 M cells | — | refused in 0.05 s with the counts (`table_export_format_limit`, `table_export_resource_limit`) |

Process working set stayed flat to within the 50 ms sampling (+0 to +2 MiB per export; the chunk is bounded). Measured at commit `6bc3b23`: the generation code is unchanged in the final tree, only the download and ticket handling changed afterwards. **Responsiveness:** `table-window` latency rose while a large export ran — CSV: p50 9.3 → 29.4 ms, p95 11.3 → 61.6 ms, max 117 ms; XLSX: p50 6.6 → 33.6 ms, p95 10.4 → 61.3 ms, max 90 ms — because the generation thread competes for Python's global interpreter lock; no request was refused or timed out. **DEV VPS watch item:** with two vCPUs and other applications the same competition may be larger; the one-at-a-time limit bounds it. These results support the provisional defaults (CSV 20 M and XLSX 4 M cells, 1 GiB storage, 1 active generation) as conservative on this laptop, nothing more; the XLSX default of 4 M cells would take roughly 50 s here and needs about 250 MiB of temporary space.

**12.5 Defects found by this validation and corrected before acceptance (all in the tested tree):** the **Download button navigated the whole application to the API's error document** once a ticket was spent (fixed with a hidden frame; the new test fails against the old navigation); an **export whose table was removed (Unsynchronise, last channel deselected) was discarded** when ready (now delivered); a **hold on a file was never released when a client disconnected** (found over a real socket; shielded release plus a stall rule); the **`Retry-After` header is unreadable cross-origin** (the value is also in the body); **Escape did not close the popover in WebKit** (a clicked radio button takes no focus there; a document-level handler); **open file handles prevented removal of a failed export's directory on Windows** (CSV and openpyxl sheet streams are now closed first); the **page session was not inherited by the export thread** (now a copy of the request context, verified by the zero-rebuild test).

## 13. Remaining risks, limitations and DEV UAT requirements

* **Not established locally:** real Microsoft Excel behaviour (open behaviour of the CSV timestamps and of `-Inf`, text timestamps, numerical precision, an XLSX with the maximum admitted size); the DEV proxy (Caddy) streaming, buffering and timeouts and any corporate proxy that intercepts downloads; the DEV VPS capacity. These are DEV UAT or deployment verification items.
* **The hidden-frame download is not certified by headless engines.** The frame is cross-origin on DEV (frontend and API on different origins) and the automatic download that follows a long generation has no user gesture. Playwright's headless download events do not establish what headed Chrome, Edge, Firefox or Safari do: download policies, a "multiple downloads" prompt, or Safari with a cross-origin attachment in a frame. DEV UAT must confirm the automatic download and, if a browser holds it back, the Download button (a user gesture) in each of them.
* **Excel precision** is a stated limitation (15 digits), not a defect; CSV is the lossless format.
* **The status line reads 100 % while the workbook is being zipped.** The row count is real (rows written), but `openpyxl` writes the sheet XML first and compresses it on save; on a 2 vCPU VPS that final phase may last several seconds for a large workbook before "Export ready" appears.
* **One process.** The "one export at a time" and the storage budget are per process; the deployment assumption is a single uvicorn process.
* **Ticket in the URL** (§10) and **no user authentication** on the platform (stated, unchanged).
* **A time-of-day repetition** is disambiguated by the day prefix only when the exported rows leave the reference day; an unverified clock stays an unverified clock.
* **Calculated-channel export** waits for S8; the status line says so.
* **A Firefox / WebKit download started after a long generation** may be blocked by the browser; the Download button is the fallback (not observed in the targeted runs, which download within seconds).
* Integration of S3 to S6 into `main` remains a separate gated step (Amendment 19).

### Technical-debt register (S6)

* **TD-S6-1** The export generation thread competes for the interpreter lock with ordinary requests (§12.4). Watch on DEV; a lower-priority worker or a process would be a separate decision.
* **TD-S6-2** No Excel-specific numerical representation beyond `openpyxl`'s 16-significant-digit text; CSV is the lossless format. A custom writer was declined by the owner.
* **TD-S6-3** The status of an export is polled (about every 0.5 to 1.5 s); no server push exists on the platform.
* **TD-S6-4** The ticket is a URL path credential on a platform without user authentication; revisit with authentication.
* **TD-S6-5** Export state is process-local (no durable job store); a restart loses pending exports by design.
* **TD-S6-6** Calculated-channel export (S8) and column resizing, reordering and copying (S7) are not implemented.

## 14. DEC-222

Synthetic fixtures only; no recording, screenshot or measured owner value is committed; the golden vectors are seeded synthetic doubles; evidence outside the repository.

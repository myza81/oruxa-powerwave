# LTR-1 — Split View retrieval migrated to the authoritative Table services (2026-12-13)

Status: **OWNER UAT ACCEPTED on the DEV candidate `8eb0d0a` (2026-12-13; [DEC-221 Amendment 45](DECISIONS.md)); LTR-1 is CLOSED.** The legacy standalone Table and `GET /sources/{id}/table` are retired by LTR-2 and LTR-3 (sections 11 and 12).

## 1. Identity

| Item | Value |
|---|---|
| Branch / worktree | `feature/ltr1-split-view-retrieval-20261213`, `.local-data/ltr1` |
| Base | `0f765597` = the accepted integrated candidate `ed313b6` + its deployment and acceptance records (docs only) |
| Production trees | `backend/app` `5a889e969e4a756bb77edf6e8f572e7eb63ddf3f` (**unchanged**); `frontend` `8ec3664fb92d2e8b37eebde10be6b32e5bd72565` (only `frontend/index.html` differs from `ed313b6`, whose frontend tree is `17e0949…`) |
| Commits (production) | `89d1ca22` Measurement Side provenance line removed (owner presentation refinement); `15fd8ef6` the Split View adapter + parity spec; `ef637120` behaviour spec; `baf8b8c1` the S3 guard now pins the LTR-1 contract |
| Preserved | the accepted DEV `ed313b6`, the rollback `c8b5b74` (`uat/dev-table-s9-20261213`), the S8/S7 references; IC01, IC03, Codex's worktrees and TUX untouched |

## 2. What changed

`wwSplitFetchEvent()` no longer issues `GET .../table`. The new `wwSplitLoadPage()` builds the same page body the **unchanged** renderer (`wwSplitRenderEventTable`) already consumes, from three existing endpoints of the authoritative Table retrieval:

1. `table-range` — the inclusive window for the Time Group's visible range (a binary search on the shared integer-nanosecond axis);
2. `table-nearest` — only when a cursor is placed: the row nearest the cursor inside that window;
3. `table-window` — the page's native values and integer-nanosecond timestamps for the displayed channels only.

**`table-range` is used in addition to the two endpoints named in the instruction.** It is part of the same authoritative family and it is required for fidelity: the window must be the *inclusive* rows between two times, and "do not substitute nearest-sample data where the engineering semantics do not permit it" rules out approximating those bounds with `table-nearest`. No endpoint, schema, service or cache was added or changed; no backend file changed.

## 3. Legacy contract and how it is preserved

| Legacy rule (`fetch_table_rows` and the old Split View) | Preserved by | Evidence |
|---|---|---|
| Window = rows with `start <= t <= end` on the source's native elapsed axis; `total_row_count` = the window's rows (drives "Showing N of M samples") | `table-range`; `row_count` | parity spec, all windows incl. straddling, single-sample, between-samples, before/after the record |
| `start > end` is refused: nothing is rendered | `null` result; the last render stays | parity spec ("inverted range") |
| With a cursor: page offset = clamp(nearest − ⌊limit/2⌋, 0, max(0, total − limit)); nearest by distance; an equally near pair → the earlier sample | `table-nearest` inside the window + the same clamp | parity spec: cursor on edges, between samples (both sides), equidistant, before and after the window |
| A cursor outside the window selects the window's edge row | the cursor is clamped to the window's first/last timestamp before the lookup (so `outside_range` never has to be interpreted) | parity spec |
| Columns = displayed channels only, canonical channel order; header "label (unit, engineering quantity)"; digital columns | from the channel metadata the page already holds; header text through the unchanged `wwTableColumnHeaderText` | parity spec (header equality per column) and behaviour spec (whole rendered table equals the legacy result for the same request) |
| Native values; a non-finite cell is `null` and shows the existing placeholder | `table-window` values (`null` plus `exceptions`) through the unchanged `wwTableCellText` | parity spec (every value, strict equality) |
| Time-cell text: the recorder's own clock for an uninterpreted recording (naive digits or its declared offset), the UTC instant `…+00:00` once a time reference is assigned, `HH:MM:SS.mmm` for Time of Day (wraps at midnight), seconds with three decimals for elapsed | derived from the integer timestamp with the legacy rounding (microsecond half-even for ISO; Python-compatible three-decimal rounding including the exactly representable half-way case); the clock comes from the source summary the page already shows in Recording Details | parity spec over COMTRADE (recorder clock), Time-of-Day CSV crossing midnight, elapsed CSV at 2 kHz (every other sample a half-millisecond case), irregular elapsed CSV, and — with the private fixture — a BEN recording before and after a time reference is assigned |
| Stale-response protection, source replacement, workspace reset | sequence number per source + workspace id + section still present, checked after **every** await | behaviour spec (superseded request, rebuild, failure) |
| A failed request leaves the last render | same | behaviour spec |
| Floating Cards container, adaptive height, navigation and state restoration | untouched (renderer and layout unchanged) | behaviour spec, card specs, S0/S9 Split View specs |

Two refinements make the adapter safe rather than merely equal: a stale cached timestamp basis (the user assigned a time reference) is detected by the server (409) and by the answer's revision and recovered once; and the cursor-containment check allows **one nanosecond** of slack, because a row time is now an integer nanosecond / 1e9 and a cursor sitting on the page's first or last row would otherwise look "outside" and refetch indefinitely.

## 4. Differences and limitations (reported, not hidden)

1. **Nanosecond resolution.** Row times (and window bounds) are the Table authority's integer nanoseconds. A row time can differ from the stored double by less than one nanosecond (measured maximum ≤ 1e-9 s in every parity scenario); a sample within half a nanosecond of a window bound could in principle fall on the other side of it.
2. **"Equally near" cursors.** The legacy endpoint compared floating-point distances, so on an irregular axis its answer for a mathematically equidistant cursor was decided by rounding noise; the redesigned service applies the documented integer rule (the earlier sample). The migrated page is tested against the rule (the legacy page for the earlier sample).
3. **Recordings the shared service refuses.** `table-range`/`table-window` refuse an axis that is not non-decreasing, not finite, or beyond about 104 days (`unsupported_time_axis`, `table_time_axis_not_ordered`), and a Time-of-Day recording longer than 24 h is ambiguous, where the legacy endpoint returned a best-effort page. **Since the owner's direction (section 10) Split View clears the values and states the service's own reason** instead of keeping the last render; the shared eligibility rules are unchanged.
4. **Three requests instead of one** when a cursor is placed (two without). Measured below; not material.
5. **Timestamp source.** The absolute text depends on the source summary the page already holds (the one Recording Details shows). It was verified through a real assignment (BEN fixture) but is page state, not a fresh server read.
6. **Duplicate timestamps (measured, section 10).** The shared services accept a duplicated axis. Windows, row counts and values equal the legacy page; when the nearest stamp is the lower of a duplicated pair (or an exact tie) the page starts exactly **one row earlier** than the legacy page, because the shared rule is "the first row of the chosen timestamp" where the legacy rule landed on the last. The cursor's own sample is on the page in every case.
7. **One visible improvement.** A superseded first request is no longer rendered, so the first page a user sees is already centred on the cursor instead of flashing the no-cursor page first (observed by comparing the old and new code on the same interaction).

## 5. Validation (targeted; DEC-221 Amendment 16; no comprehensive regression)

| Layer | Scope | Result |
|---|---|---|
| Parity (legacy vs migrated, side by side) | 22 window/cursor scenarios × 4 synthetic recordings (absolute, Time-of-Day, elapsed 2 kHz, irregular elapsed) + the private BEN recording before and after a time reference is assigned (22 × 2) | all equal: offset, window rows, rows returned, column and header information, every time cell, every native value, row times ≤ 1 ns |
| Behaviour | 10 tests: whole rendered table equals the legacy result; displayed channels only; digital column; exactly the displayed channels requested; superseded request; rebuild in flight; failed retrieval; stale basis; cursor outside the page re-centres identically; Floating Cards containment and adaptive height afterwards; navigation restoration | 10 / 10 Chromium |
| Existing Split View and affected specs | S0 baseline, S0 performance, S9 default/shell (its "reads the legacy endpoint" assertion now asserts the opposite), toolbar-visual, Group Details and Recording Info (the Measurement Side change), the card specs, adaptive height, annotation delete, S8 calculated Table, Waveform golden, calibration Recording Details | **204 passed, 3 skipped, 0 failed** on Chromium (16 specs, run on the final code; the skips are the private-fixture test and two skips that already existed) |
| Firefox and WebKit | the two LTR-1 specs, S0 baseline, S9 default, Group Details, Recording Info | **64 passed, 1 skipped on each** (the skip is the private-fixture test) |
| Static guards | 91 backend test files that reference `index.html` | 3,505 passed + the one guard that pinned the old Split View request, now updated and passing; 21 skipped |
| Floating-cards cross-browser corrections (separate branch) | the Waveform card specs | 23 / 23 on Chromium, Firefox and WebKit; the two Waveform card specs 99 / 99 on WebKit over three repeats (branch `test/floating-cards-cross-browser-20261213`, `2c0beb85`) |

## 6. Performance against the existing implementation

Local stack (median of 15 warm calls; one page, 500 rows):

| Recording | Scenario | Legacy | Migrated | Requests | Payload (4 channels / 1 channel) |
|---|---|---|---|---|---|
| 10k rows | window, no cursor | 14–15 ms | 22–24 ms | 1 → 2 | 44 kB → 31 / 13 kB |
| 10k rows | window + cursor | 13 ms | 28–30 ms | 1 → 3 | 44 kB → 32 / 14 kB |
| 120k rows | zoomed, cursor | 14 ms | 29–31 ms | 1 → 3 | 44 kB → 33 / 15 kB |

Live DEV through the corporate path (browser, same request sequence, synthetic recording, 10 samples): legacy **41–43 ms**; migrated **68 ms** (window, 2 requests) and **94 ms** (window + cursor, 3 requests). The absolute cost is 25–50 ms per refresh, below anything perceptible during pan, zoom or cursor use, and the payload is smaller. **No material latency or functional limitation was found, so no centred-window API option is proposed.**

## 7. Updated dependency matrix (after LTR-1)

| Legacy item | Remaining consumers | Next |
|---|---|---|
| `GET /sources/{id}/table` (`get_source_table`) | **one**: the legacy Table's page fetch `wwTableFetchPage`; plus the legacy-oracle comparisons in the two LTR-1 specs (test-only) | LTR-3 |
| `fetch_table_rows`, `TableRowsResult`, `SourceTableOut`, `table_service.py`, `schemas/table.py` | the route above | LTR-3 |
| Legacy standalone Table (`#viewTable`, `mainNavTableBtn`, 12 `wwTable*` functions, `wwTable` state, 20 CSS selectors, view routing, source-sync/reset hooks) | the user (it is the "Table (legacy)" entry); 3 page-switching browser specs; the S0/S1/S9 guards | LTR-2 |
| `wwTableColumnHeaderText`, `wwTableCellText` | **Split View's renderer** (and the legacy view) | LTR-2: move them into Split View code |
| Flags `featureFlags.tablePage`, `?tablePage=1`, `featureFlags.tablePageDefault`, `TABLE_PAGE_DEFAULT_ENABLED`, the relabel logic | the DEV overlay, the entrypoint, the S1/S9 specs | LTR-2 (see the exposure question below) |
| Tests | 13 backend test files and 10 browser specs mention the legacy path (legacy-specific by name: `test_table_service.py`, `test_table_api.py`); the others are shell, inventory and baseline guards | updated or retired with LTR-2/LTR-3 |

## 8. Proposed LTR-2 and LTR-3 (need your approval; nothing is removed now)

**LTR-2 — the standalone legacy Table.** Remove `#viewTable`, the "Table (legacy)" navigation entry and its relabel logic, the `wwTable*` functions and state except the two helpers (moved into Split View code), the legacy CSS, the view-routing and source-sync/reset hooks, and the `tablePage*` flags with the entrypoint variable and compose entry; the redesigned Table becomes the single "Table" entry. Update the S0/S1/S9 guards and the three page-switching specs. **One decision for you:** the flags are also the environment gate that keeps the redesigned Table off PROD today (PROD serves only a health skeleton). Either keep a single release gate until the D-6 production gates are met, or remove it and let D-6 govern exposure.

**LTR-3 — the endpoint.** Remove `GET /sources/{id}/table`, `fetch_table_rows`, `TableRowsResult`, `SourceTableOut`, `table_service.py`, `schemas/table.py`, their tests and the stale documentation, after confirming by search and DEV evidence that no consumer remains. **Before that, replace the legacy-oracle comparisons in the two LTR-1 specs with frozen golden vectors** captured from the endpoint (for the same recordings and scenarios), so the equivalence stays guarded after the oracle is gone.

**Recommended sequence.** (1) Publish LTR-1 together with the Measurement Side refinement and the card-spec corrections as the next single DEV candidate; owner UAT. (2) After acceptance, implement LTR-2 and LTR-3 as two separately validated, separately revertable steps and publish them as one DEV candidate (the golden vectors first). (3) Then the TUX reassessment, the D-8 release gate and `main` integration. The rollback for each step is the previous accepted DEV branch, with `uat/dev-table-s9-20261213` (`c8b5b74`) the oldest.

## 9. Related items completed in this session

* **Measurement Side card** (`89d1ca22`, owner instruction): the "Set by engineer" line and the inferred-side sentence are no longer rendered; title, description and the Primary/Secondary control remain; the unresolved/differ prompts, the override notice and the error message remain; no provenance data, assignment logic or validation changed. The tests that pinned the old text now assert its absence; 104 static and 56 browser tests passed for that change. *Interpretation to confirm:* I treated "equivalent default-assignment text" as the inferred-side sentence of this card; the group-level "Set manually" in Group Details is a different card and was not changed.
* **Cross-browser assessment of the floating cards** (separate branch `test/floating-cards-cross-browser-20261213`, `2c0beb85`): no product defect; four test assumptions corrected; see that commit message and the owner report.
* **Consolidated earlier-UAT checklist:** [CONSOLIDATED_EARLIER_UAT_CHECKLIST_2026-12-13.md](CONSOLIDATED_EARLIER_UAT_CHECKLIST_2026-12-13.md).

## 10. Owner acceptance of LTR-1 and the refusal-handling correction (post-review)

**Accepted by the owner at `b52d393e`** (production trees `backend/app` `5a889e9…`, `frontend` `8ec3664…`), including the extra `table-range` request (needed for exact inclusive window boundaries), the parity, validation and latency evidence, and the documented limitations. No centred-window option and no further performance work. LTR-1 **owner UAT has not yet been performed.**

**Correction requested before DEV publication** (`efc8cfee`; presentation only, no shared engineering rule touched):

| Situation | What Split View does now |
|---|---|
| An engineering or time-axis **refusal** (HTTP 4xx from the shared service, other than timeout, busy or a time-reference conflict) | Clears the values (table, count note, cached page) and shows "The table cannot be shown for this recording: *the service's own message* The recording's data is unchanged." It does not call the data inaccurate (tested). |
| A **transient** failure (network, 5xx, busy, timeout, conflict) while the recording, displayed channels and timing authority (time-reference revision and basis kind) are unchanged | Keeps the previous values and says "The table could not be refreshed. The values shown are from the previous request and may not match the current window or cursor." |
| A transient failure after the channel selection or the timing authority changed (or nothing was ever shown) | Clears the values: "The table could not be loaded. Change the view or reopen Split View to try again." |
| A successful current retrieval | Clears any message. |
| A late failure of a superseded request | Never shown (the stale-response guard is unchanged). |

**Duplicate-timestamp fixture** (a synthetic recording in which every timestamp appears twice, through the supported `elapsed_numeric` import): the shared service accepts it (`has_duplicate_timestamps`, non-decreasing). Window, window row count, rows and values equal the legacy page; a cursor on a duplicated stamp or nearer the upper stamp gives the identical page; a cursor nearer the lower stamp, or exactly halfway, gives a page one row earlier (first versus last duplicate). Pinned by `ltr1-split-view-duplicates.spec.js`; the shared service's authority is unchanged.

**Reconciliation:** the accepted LTR-1 implementation (`15fd8ef6`, `ef637120`, `baf8b8c1`), the Measurement Side refinement (`89d1ca22`), the Floating Cards cross-browser test corrections (`d315217a`, the same change as `2c0beb85`) and the refusal correction (`efc8cfee`) are on this branch.

**Validation of the final code (targeted):** static guards 3,506 passed, 0 failed; Chromium 214 passed, 3 skipped, 0 failed (18 specs: the five LTR-1 specs, the S0/S9 Table and Split View specs, Group Details, Recording Info, the card, adaptive-height and annotation specs, the S8 calculated Table, the Waveform golden and the calibration specs); Firefox 107 passed and WebKit 107 passed, 1 skipped each (the private-fixture test), including the corrected card specs.

**Not accepted yet / unchanged:** the earlier RMS, Nominal Frequency and timestamp acceptance items stay pending and are **not** a prerequisite for LTR-2/LTR-3; IC01/IC03 and Codex's workstream, TUX, the BEN5K calibration reassessment (deferred until the whole Table redesign including legacy retirement is formally accepted) and every calibration warning, metadata item, conversion and eligibility gate are untouched.

## 11. Conditional LTR-2 / LTR-3 direction (owner, after LTR-1 UAT acceptance)

* One **combined** later DEV candidate, with two validation boundaries; implementation starts only after explicit LTR-1 owner UAT acceptance.
* **Before the endpoint is removed:** capture synthetic **frozen golden vectors from the actual legacy implementation** (generator inputs and expected outputs recorded; row, value, header, timestamp, count and positioning equivalence preserved; independent oracles, never generated from the migrated code; no private recording data in the repository), and replace the legacy-oracle comparisons with them.
* **LTR-2:** remove the standalone legacy Table, its navigation entry, unused UI code and the superseded selection flags; keep or relocate any helper still needed (`wwTableColumnHeaderText`, `wwTableCellText` for Split View); the redesigned Table becomes the single standalone Table.
* **LTR-3:** confirm no application or supported compatibility consumer of the endpoint remains; then remove the endpoint, `table_service.py`, the legacy schema, unused imports and the superseded tests and documents, keeping shared engineering authorities and meaningful coverage; verify nothing calls the retired endpoint.
* **Production exposure gate:** the legacy-versus-redesigned selection flags go in LTR-2, but **one effective production exposure gate stays until the D-6 requirements are met**; its disabled state must not depend on restoring the legacy Table; use the existing environment and configuration authority (no new feature-flag framework, no hard-coded hostnames); DEV availability stays enabled. If that cannot be done inside the existing configuration architecture, the decision is reported before any broader change.

## 12. Owner UAT acceptance (2026-12-13)

The owner: "LTR-1 owner UAT accepted on 8eb0d0a. Proceed with LTR-2 and LTR-3." The seven acceptance areas (Split View content, cursor interaction, zoom and pan, time reference, failed refresh, existing functionality, Measurement Side) all passed; additional findings: none. Accepted DEV baseline: branch `uat/dev-ltr1-20261213`, commit `8eb0d0a8ec1f14c2ea595eeaffa1c3e891b9cae2`, trees `backend/app` `5a889e969e4a756bb77edf6e8f572e7eb63ddf3f`, `frontend` `668efea4e16469e16a29fd8ce0679ff2e9c98379`. It is the primary rollback reference for LTR-2/LTR-3. Section 11 is now an authorisation, not a condition; scope boundaries are in [DEC-221 Amendment 45](DECISIONS.md).

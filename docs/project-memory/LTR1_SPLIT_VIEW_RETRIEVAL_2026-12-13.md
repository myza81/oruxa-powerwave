# LTR-1 — Split View retrieval migrated to the authoritative Table services (2026-12-13)

Status: **IMPLEMENTED AND VALIDATED LOCALLY; awaiting owner review.** Not pushed, not deployed, nothing removed ([DEC-221 Amendment 43](DECISIONS.md)). The legacy standalone Table and `GET /sources/{id}/table` are **retained**; LTR-2 and LTR-3 need separate owner approval.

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
3. **Recordings the shared service refuses.** `table-range`/`table-window` refuse an axis that is not non-decreasing, not finite, or beyond about 104 days (`unsupported_time_axis`, `table_time_axis_not_ordered`), and a Time-of-Day recording longer than 24 h is ambiguous. For such a recording Split View now keeps its last render (as it did on any failed request) where the legacy endpoint returned a best-effort page. No such recording exists among the fixtures; whether to add an explicit "table unavailable" message for this case is a design question for you.
4. **Three requests instead of one** when a cursor is placed (two without). Measured below; not material.
5. **Timestamp source.** The absolute text depends on the source summary the page already holds (the one Recording Details shows). It was verified through a real assignment (BEN fixture) but is page state, not a fresh server read.
6. **Duplicate timestamps.** `table-nearest` returns the first row of a shared timestamp; the legacy rule picked among the neighbours by distance. Not exercised by any fixture.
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

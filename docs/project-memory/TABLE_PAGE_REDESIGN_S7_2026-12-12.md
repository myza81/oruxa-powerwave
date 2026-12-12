# Table Page Redesign — S7 implementation and validation record (2026-12-12)

**Status: S7-1 to S7-5 IMPLEMENTED and VALIDATED LOCALLY (targeted tests, DEC-221 Amendment 16). Not pushed, merged or deployed. Owner UAT has NOT been performed.** Authority: [DEC-221 Amendment 24](DECISIONS.md) (O-1 to O-12 and the consolidated authorisation) and [Amendment 25](DECISIONS.md) (the S6 UAT hold lifted; the delegated choices accepted). Plan and reconciliation: [S7 plan](TABLE_PAGE_REDESIGN_S7_PLAN_2026-12-12.md); readiness assessment: [S7-0](TABLE_PAGE_REDESIGN_S7_0_2026-12-12.md).

Labels: **[FACT]** verified in code or a test run; **[DECISION]** owner-approved; **[DELEGATED]** an implementation choice the owner left to the agent (accepted in Amendment 25 where listed); **[RISK]**; **[OPEN]**.

## 1. Baseline and commits

| Slice | Commit | Content |
|---|---|---|
| Reconciliation | `33aafe8` | S6 line (`3bd5ab0`, `ee30a72`) merged into the S7 branch; documentation only |
| S7-1 | `9fb5348` | variable-width geometry; `table-columns.js` (widths, order, Timestamp width, lifecycle) |
| S7-2 + S7-3 | `461d808` | `table-column-interact.js`: resize, auto-fit, header menu and keyboard, header-drag reordering, export-order tests (one commit: both share that file and were validated together; each has its own specification) |
| S7-5a | `18d364f` | canonical timestamp text for a copy (`wwTpFmtCanonicalTimeline`) and the backend golden vectors |
| S7-4 + S7-5 | `e8d7213` | `table-cell-selection.js`, `table-clipboard.js`, the grid's selection hooks |

Production trees at `e8d7213`: `backend/app` `862b0c010d63f185ba88b83acd4044db009972a0` (**unchanged from the deployed S6 candidate: no backend production code changed**), `frontend` `5509e6f9b322d7f83bbdb146bf2c5026c7723527`. The S6 UAT-004 correction (`a098c12`, S6 worktree) is **not** incorporated: it awaits owner acceptance. A dry-run merge of it into this branch is automatic with no conflict (the only shared file, `frontend/index.html`, changes in different regions).

## 2. Architecture as built

* **Geometry (O-1/O-2) [FACT]** `table-grid.js` keeps `grid.columns[i].width` and `grid.offsets` (a `Float64Array` of prefix sums). The visible columns come from two binary searches over the offsets; the rendered run adds a **pixel overscan of 912 px (six default columns), at most 48 columns beyond the visible ones on each side**, and the visible columns are never cut; gap cells keep `colspan` (the fixed layout sums the real `<col>`s); the scroll extent is the Timestamp width plus the sum of the widths. Defaults unchanged (152 px; the Timestamp width computed from its timestamps). Bounds enforced by `table-columns.js`: **channel 60–600 px, Timestamp 120–600 px**.
* **Presentation state (O-5/O-10) [FACT]** `table-columns.js`, in memory, never written to browser storage: widths by catalogue key, the Timestamp width by table/group context (`rec:<id>` / `sync:<lineage>`), the order by scope (same keys). `wwTpColArrange` is applied once, in `wwTpWsReconcileTable`, so the grid, headers, data layer, selection, clipboard and S6 export all see one list. Cleared by a workspace reset; a removed recording's entries are dropped.
* **Interactions (O-3/O-4)** `table-column-interact.js`: a 6 px handle on each header's right edge (pointer capture, one `requestAnimationFrame` update per frame, Escape restores); double-click and the menu fit a column to its header (name, unit, secondary label) and **only the cached values** (at most 2,000 samples; `wwTpDataCachedSample` is read-only); the Timestamp fit is its computed width. Reordering is a pointer drag after 4 px (the handle excluded), the drop index computed from the offsets (a column outside the rendered run is a valid source and target), edge auto-scroll, a 2 px insertion line and a label that follows the pointer; the Timestamp column is never a source or a target before itself.
* **Keyboard alternatives [DELEGATED, accepted]** a header is focusable (the Timestamp header is the one tab stop; Left/Right move between headers and reveal a column outside the run); **Alt+Shift+= / Alt+Shift+-** widen/narrow by 16 px, **Alt+Shift+0** fits, **Alt+Shift+Left/Right** move the column; Enter / Space / the context-menu key / Shift+F10 / right-click open the column menu (Move left, Move right, Reset column order, Fit to loaded values, Reset width). The physical key code is used. No permanent toolbar control was added.
* **Selection (O-6) [FACT]** `table-cell-selection.js`: `{ tableId, dataId, anchor:{row,key}, active:{row,key} }`, rows native, columns stable keys, resolved against the current order; painted by the grid through the row signature (only the rendered rows of the old and new rectangle are rewritten), so it works in the exact and the scaled geometry; click, drag, Shift-click, edge auto-scroll (accelerating with the time held), keyboard entered explicitly (Enter / Space on the focused grid region; arrows, Shift+arrows, Home/End, Ctrl+Home/End, PageUp/PageDown, Escape; Ctrl+A is not bound); a `N rows × M columns` summary in the table's own header only while a selection exists; one selection at a time. **Lifecycle:** cleared on a column-set change, a reorder, Apply/Reset, another prepared revision, the data layer dropping the store, the table going, another table's selection, a workspace reset; **preserved** through scrolling, width changes, **Go to Time** (it only scrolls) and Table/Waveform navigation.
* **Clipboard (O-7/O-8/O-9) [FACT]** `table-clipboard.js`: tab-separated, `\r\n` rows, no trailing break; Ctrl/Cmd+C copies values only, the menu's *Copy with headers* adds the S6 labels (`name (unit) — recording`, neutralised and made unique exactly as the S6 CSV does) and the Timestamp header of its basis; round-trip numbers and the Table's tokens; the **canonical S6 timestamp text**; quoting of tab/line-break/quote; cached cells read synchronously (the copy event's text is written inside the event), the rest by a **dedicated read-only plan** (≤ 2 requests at a time, ≤ 2,000 rows and ≤ 64 columns each) over the existing two window endpoints, validated against the table, revision and total before use; nothing in the store's plan, visible set or cache is touched. **Limits [FACT]: 250,000 selected cells (Timestamp cells included), checked before any request, and 16 MiB of UTF-8 text, checked while building; each refuses with "Selection too large. Use Export instead.", never truncating.** All or nothing: a failed block, a changed selection, a moved revision or a workspace reset writes nothing; success is shown only after the write resolved; an asynchronous write is handed a promise inside the gesture (`ClipboardItem`), and where the browser refuses it a "Copy ready — Copy" completion action performs the write on a second gesture. Excel may reinterpret pasted numbers and timestamps (15 significant digits, its own date-time); the clipboard text is exact.

## 3. Compliance with O-1 to O-12

O-1/O-2 geometry and bounds — met (`table-s7-geometry`). O-3 resize and auto-fit — met; auto-fit never requests (`table-s7-resize`). O-4 reorder and S6 export order — met: CSV follows the logical order for an independent table (with a column moved from outside the viewport) and a synchronised table, and an export being generated keeps its request's order (`table-s7-reorder`). O-5/O-10 lifecycle — met for widths and order (removal, reactivation, navigation, Synchronise/Unsynchronise isolation, reset); **the merge/split lineage rules are met by construction (the order key is the S5 lineage, never reused) and verified by the pure-function tests, not by a live merge/split run [OPEN]**. O-6 selection — met. O-7/O-8/O-9 clipboard — met, with the timestamp parity of §5. O-11 deferred items — not implemented (no whole-row/column selection, no persistence). O-12 organisation — grid = geometry/rendering; four focused modules.

## 4. Validation (targeted, risk-based) [FACT]

| Evidence | Result |
|---|---|
| `table-s7-geometry` (independent oracle: prefix sums of the chosen widths) | 11/11 on Chromium, Firefox, WebKit |
| `table-s7-resize` | 13/13 on all three |
| `table-s7-reorder` (incl. S6 CSV order, in-flight export, sync) | 9/9 on all three |
| `table-s7-selection` (exact 60,001 rows, scaled 400,001 rows, 40 columns, keyboard, lifecycle) | 12/12 on all three (three consecutive Chromium runs) |
| `table-s7-copy` | 11/11 on all three |
| `table-s7-copy-timestamps` (6,052 backend-generated vectors) | 2/2 on all three, plus Node |
| Neighbouring specs (S5c-6 column-window and final-row, S2b, S3 data viewer, S5b presentation, S4 toolbar/gridlines, S6 export) | 140/140 on Chromium; the S5c-6 column-window, gridlines, S3, S2b and S6 export specs also on Firefox and WebKit (see the report) |
| Static guards (Dockerfile COPY, script order, no storage, CSS scope, data-layer guards, S6 value goldens) | pass; `table_export_golden_vectors.json` regenerated (source hash only; the 2,349 number and 230 wall-clock vectors are unchanged) |

## 5. Timestamp parity (the stop-condition risk) [FACT]

`backend/tests/data/gen_table_copy_timestamp_vectors.py` generates, from the backend's own `TimestampFormatter`, 6,052 comparisons over 11 zones (30- and 45-minute zones, daylight-saving transitions, midnight crossings, 1970–2100), digit counts 0/3/6/9 up to nanoseconds, refusals, time-of-day with `D<n>` day displacement and elapsed. The frontend formatter equals every one of them under Node and in Chromium, Firefox and WebKit. **No backend copy endpoint was needed.** **Finding [RISK, documented]:** one zone, `Africa/Casablanca`, differed (Python tzdata 2026d reports +00:00 after October 2026, ICU 78.2 / tzdata 2026a in the browsers +01:00): the backend and a browser read different time-zone database versions, so a zone whose rules changed between them can give a different offset in a copy than in an export. The Table's own display and the S6 export are subject to the same skew; the zone was excluded from the vectors (they would depend on the installed tzdata), and the test module documents it.

## 6. Performance observations (Chromium, 288 columns, mixed widths) [FACT; observations, not a benchmark]

Rendered cells at the worst scroll position 663 (the default-width S5c-6 table drew 624); a resize frame (update plus one animation frame) median 21 ms, p95 41 ms, no request; a reorder of a 288-column table ≈ 45–53 ms, no request; a copy of 10,000 cached cells (500 × 20) 84 ms, 145,617 bytes. The harness is `table-s7-performance.spec.js` (generous bounds; the values are printed).

## 7. Findings, known limitations and unverified behaviour

* **[FACT, pre-existing, not fixed]** The data layer sends no event when an *aborted* request settles. A table that renders while such a request is still in flight keeps `data-state="loading"` (and "Loading…") until the next event. Reproduced on the unmodified S6 baseline with a scroll far and back. It does not come from S7; the specifications wait for quiet instead of tripping it. It needs a separate owner decision.
* **[FACT]** Firefox reports `clientX = 0` for a captured pointer move that leaves the window; the drag specifications stay inside the window. No user gesture in the grid leaves it while the handle is under the pointer.
* **[FACT]** `table-format.js` is hashed by `table_export_golden_vectors.json`; any change to it needs that file regenerated (`node backend/tests/data/gen_table_export_golden.js`).
* **[RISK]** Alt+Shift can switch the keyboard layout on Windows (and be intercepted by a screen reader); the mouse and menu alternatives exist for every action. **Unverified:** Safari/iOS (Playwright WebKit is not Safari), a headed clipboard permission prompt, the real behaviour of `ClipboardItem` promises in a browser that refuses them (the refusal path is simulated), real Microsoft Excel paste, a screen reader, DEV.
* **Limits [FACT]:** timestamps are exact for keys below 2⁵³ ns (about 104 days from the table's origin), as the existing Table; a calculated-channel column copies as `Unavailable` (S8); a copy of a selection that includes a column the backend refuses fails whole.
* **Lineage [OPEN]:** a synchronised table's order survives Unsynchronise → Synchronise only if the S5 controller adopts the same lineage; otherwise the group starts in activation order (both are allowed by the lifecycle table).

## 8. Delegated decisions (accepted by the owner in Amendment 25 unless marked)

16 MiB payload limit; 250,000-cell limit enforced independently; separate modules; Alt+Shift chords; the 48-column overscan cap (visible columns never excluded); 4 px drag threshold; Go to Time keeps the selection. **Not named in the acceptance (offered for veto):** the 6 px handle, the 912 px overscan, the 16 px keyboard step, the 2,000-sample auto-fit cap, 28 px/frame edge scrolling with acceleration up to 40×, concurrency 2, the status wording, the `wwTpClip.maxBytes` diagnostics knob (a field the payload limit reads, changed only by tests).

## 9. Confidentiality (DEC-222) [FACT]

Synthetic fixtures only; no recording, private path or credential committed. The generic and private-deny-list scan (baseline `origin/uat/dev-table-s6-uat-20261212`) over the S7 range reports the one workstation-path finding in the owner-cited S7-0 commit `bf15096`: **a mandatory publication gate** — sanitise the unpublished history before any S7 publication, keep private traceability, rescan the whole intended publication history, never publish `bf15096` unsanitised.

## 10. Owner UAT checklist (none performed)

Resize by drag, double-click and keyboard on narrow and wide tables; the Timestamp column; reorder by drag (including across a long scroll) and keyboard; the reordered S6 export; selection by mouse and keyboard on a very long table; Copy and Copy with headers into Excel / Sheets (timestamps, negative numbers, `-Inf`, blanks of a synchronised table); the refusal message above 250,000 cells; light and dark themes; screen-reader announcements; Safari; the order, width and selection lifecycle with Synchronise/Unsynchronise and a recording removal.

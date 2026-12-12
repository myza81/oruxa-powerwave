# Table Page Redesign — S7 consolidated implementation plan and baseline reconciliation (2026-12-12)

**Superseded by the implementation record [TABLE_PAGE_REDESIGN_S7_2026-12-12.md](TABLE_PAGE_REDESIGN_S7_2026-12-12.md) (S7-1 to S7-5 implemented and validated locally; this plan is kept as the historical record).** Original status: **BASELINE RECONCILED; IMPLEMENTATION PLAN WRITTEN; PRODUCTION CODE NOT STARTED.** The owner approved O-1 to O-12 and authorised S7-1 to S7-5 as one consolidated phase ([DEC-221 Amendment 24](DECISIONS.md)). The same instruction forbids S7 production-code changes until the owner **confirms final S6 UAT acceptance**. That confirmation has not been given: the owner's UAT checks of S6 remain open ([Amendment 23](DECISIONS.md), [S6 DEV record](TABLE_PAGE_REDESIGN_S6_DEV_2026-12-12.md) §5/§7). Approval of the S7 design is **not** acceptance of S6 owner UAT.

Labels: **[FACT]** verified in this worktree; **[DECISION]** owner-approved (Amendment 24); **[DELEGATED]** an implementation choice the owner left to the agent; **[PROPOSAL]** not yet approved; **[RISK]**; **[OPEN]**.

## 1. Reconciled baseline

| Item | Value |
|---|---|
| Branch / worktree | `feature/table-s7-interactions-20261212` — the `oruxa-powerwave-table-s7` worktree (sibling of the main checkout) |
| Deployed S6 UAT correction candidate | `uat/dev-table-s6-uat-20261212` @ `3bd5ab0eeb02694f8d92c4a6eb91be3551c87895` (on `origin`) |
| Local S6 deployment record | `ee30a72` on `feature/table-s6-export-20261211` (documentation only; adds the DEV record §7 and one CURRENT_STATE line) |
| S7-0 readiness assessment | `bf15096` (preserved, unchanged) |
| Reconciliation merge | `33aafe8` — `git merge feature/table-s6-export-20261211` into the S7 branch: automatic, no conflict, 3 documentation files |
| `backend/app` tree | `862b0c010d63f185ba88b83acd4044db009972a0` (= deployed candidate) |
| `backend` tree | `a98b2d79847d2680dea7e79149b67f9a65877eb0` (= deployed candidate) |
| `frontend` tree | `39876e76b6fbf0741ce300e676cfd6250381814d` (= deployed candidate) |

**[FACT]** Before the merge the S7 branch was based on `5191727` (UAT-003) and lacked only `3bd5ab0` (Amendment 23 text, DEV-record corrections) and `ee30a72` (DEV deployment record). `git diff 3bd5ab0 33aafe8 -- backend frontend browser-tests scripts` is empty: the production, test and script trees are byte-identical to the deployed candidate. The owner's quoted identities (`backend/app` tree `862b0c01…`; frontend `39876e76…`) were checked and match; the "Backend tree" in the instruction is the `backend/app` subtree — the whole `backend/` tree hash is `a98b2d79…`.

**[FACT]** `git status` of the worktree is clean. No unrelated workstream was incorporated: the merge brought in exactly two documentation commits already ancestors of the accepted S6 line. `main`, PROD, `uat/dev-table-s6-20261212` (rollback reference `9b0c4d9`), IC01, IC03, Timestamp Display Standardisation and every other worktree are untouched. Nothing is pushed.

**Documentation conflicts:** none. The S7-0 record's opening note anticipated a DECISIONS/CURRENT_STATE conflict; the merge introduced those S6 files first, so the S7 decision records (Amendment 24, CURRENT_STATE, HANDOFF) were added *after* the merge, as that note required.

## 2. What the owner changed relative to the S7-0 proposals

The authorisation is the authority where it differs from [S7-0](TABLE_PAGE_REDESIGN_S7_0_2026-12-12.md). **[DECISION]**

| Topic | S7-0 proposal | Approved |
|---|---|---|
| Channel width bounds | 56–640 px | **60–600 px** (default unchanged, 152 px) |
| Timestamp width bounds | 96–480 px | **120–600 px**; stays frozen and logically first; resizable |
| Resize alternative | header menu + chords | "a practical keyboard-accessible alternative"; **no permanent toolbar control** |
| Order lifecycle | per table scope; merge/split starts default | per logical table or coherent synchronised group; follow S5 lineage; surviving relative order, new columns appended; **no transfer into a genuinely new, merged or split group; no resurrection through source-ID reuse** |
| Persistence | O-10 "not now" | **No browser-local persistence**, nothing across a workspace reset (permanent persistence deferred) |
| Whole row / column selection | S7-C3 later slice | **Deferred (S7-6)** |
| Selection UI | always-visible chip with Copy buttons | **Temporary summary only while a selection exists** (`25 rows × 4 columns`); actions in a **contextual menu** (Copy · Copy with headers · Clear selection); Ctrl+C default copies values only |
| Timestamp in a copy | options (a)/(b)/(c); (b) recommended | **Canonical S6 representation**, no backend copy endpoint; any frontend formatter is validated against backend golden vectors |
| Copy limit | 250,000 cells **and** 50,000 rows | **250,000 selected data cells (Timestamp cells included)** plus a **bounded payload size** chosen by the agent (§4); the 50,000-row limit is not carried over |
| Oversize message | long text naming the count | `Selection too large. Use Export instead.` |
| Files | extend `table-selection.js` for A/B | **Focused interaction modules** (resize/reorder; selection; clipboard); grid keeps geometry, virtualisation, rendering (O-12) |

## 3. Architecture

**Single authorities (no duplicate sources of truth):**

* **Column order** — one function applied in `wwTpWsReconcileTable` (the only place that builds the column list) before `wwTpGridSetColumns`. The grid, headers, data layer, selection, clipboard and S6 export all read the resulting `wwTpGridLogicalColumns()`; the DOM is never an authority. **[FACT]** `table-export.js` already posts `wwTpGridLogicalColumns()` in order, so export follows a reorder with no export change.
* **Column width** — `grid.widths[]` / `grid.offsets[]` (prefix sums, `Float64Array`, n+1) rebuilt only when a width, the column list or the Timestamp width changes. Every `i × 152` in `table-grid.js` (`wwTpGridSyncColgroup`, `wwTpGridApplyTimeWidth`, `wwTpGridUpdateWindow`) is replaced by the offsets; gap cells keep `colspan`, which a fixed-layout table resolves to the real `<col>` sum.
* **Presentation state** — an in-memory model, cleared by `wwSignalCatalogue` `reset` (the S2b rule, the same hook `wwTpSelClear` uses): `widthByKey[catalogueKey]`, `timeWidthByContext[tableOrGroupContext]`, `orderByScope[scope]`. Nothing is written to `localStorage`/`sessionStorage`/IndexedDB.
* **Selection** — `{ tableId, revisionId, anchor:{row,key}, active:{row,key} }`; rows are native store row indices inside the applied range, columns are catalogue keys (`"timestamp"` for the time column), resolved against the **current** logical order at use time. Painting is through the row signature (`ww-tp-cell--selected`), so it works in both vertical geometries; no pixel overlay.

**Modules [DELEGATED, O-12]** (each needs the Dockerfile `COPY` line, the `index.html` script tag and any static-guard / inventory test, which S6's CI showed must be found *first* — `rg "table-selection.js"` lists the places: the `test_frontend_table_*` guards, `table-s2b-channel-selection.spec.js`, `frontend/Dockerfile`, `index.html`):

| File | Responsibility | Slice |
|---|---|---|
| `table-grid.js` (edited) | geometry, offsets, run placement, rendering hooks (handle element, insertion marker, selected-cell class) | S7-1 |
| `table-columns.js` (new) | presentation state + lifecycle (widths, Timestamp width, order, lineage rules), auto-fit measurement | S7-1/2/3 |
| `table-column-interact.js` (new) | resize and reorder: pointer, keyboard, edge auto-scroll | S7-2/3 |
| `table-cell-selection.js` (new) | logical selection, pointer and keyboard model, summary, contextual menu | S7-4 |
| `table-clipboard.js` (new) | bounded read-only retrieval, TSV/timestamp formatting, delivery | S7-5 |
| `table-data.js` (edited, minimal) | one read-only `wwTpDataFetchRange`; `wwTpDataEnsure` and the grid plan untouched | S7-5 |
| `table-page.css` (edited) | handle, insertion line, selected cell, summary, menu — theme tokens only | all |

## 4. Slice plan

Each slice ends with targeted checks, a local commit and a one-line status; no full regression (DEC-221 Amendment 16). Gate: the owner's S6 confirmation, then a re-check that `HEAD` production trees still equal §1.

**S7-1 — variable-width geometry (no interaction).** Offsets model; two binary searches for the first/last visible column; **pixel overscan** (≈ 0.75 viewport each side) capped at **48 columns** so narrow columns cannot inflate the DOM, with the existing one-column hysteresis; table width = Timestamp width + Σ widths; widths default 152, Timestamp default = the computed width. *Tests:* an independent arithmetic oracle (the generator's own prefix sums, not the grid's) for visible-column boundaries, offsets and gap `colspan`/pixel widths at default, min, max and mixed widths, swept over `scrollLeft`; header/body pixel alignment; frozen Timestamp at x = 0; final column reachable; DOM bounded on the wide-table case comparable to S5c-6 (288 columns → 624 cells today); the existing `table-s5c6-column-window`, `-final-row` and `-scroll-geometry` specs pass unchanged; no data request caused by a width change.

**S7-2 — resize and auto-fit.** 6 px right-edge handle (`col-resize`, pointer capture, no header drag or cell selection started from it); one rAF-coalesced update touching only `<col>`, table width and offsets; scroll compensation when a column wholly left of the viewport changes; double-click auto-fit = `max(header text incl. secondary labels, widest **cached** formatted value, ≤ 2,000 samples)` + padding, clamped, measured with `canvas.measureText` in the existing fonts, **never** a fetch or a dataset scan; Timestamp auto-fit uses the existing metadata-derived width. Keyboard alternative: a focusable header row (one tab stop, ←/→ between headers) with chords **Alt+Shift+= / Alt+Shift+-** (widen/narrow) and Enter on a header's resize affordance for auto-fit; a header context menu (*Fit to loaded values*, *Reset width*). *Tests:* drag moves exactly one edge; bounds 60/600 and 120/600; Timestamp resize keeps the freeze; request counter shows zero data requests and zero O3 work during a resize; auto-fit equals measured text for a constructed cache and does not request; the lifecycle rows for widths.

**S7-3 — reorder and S6 export order.** Pointer-event drag (not HTML5 DnD: no drop targets exist for virtualised columns) after a 4 px threshold, drop index from the **offsets**, 2 px insertion line, ghost label, edge auto-scroll, Escape cancels; Timestamp is neither draggable nor a valid drop target before itself. Keyboard: header menu *Move left/right* and **Alt+Shift+←/→** (not Alt+←/→, which the browser binds to history). An order-only change must not flash `data-state="loading"` or rebuild the synchronised union index: `wwTpGridSetColumns` gets a *set-signature* separate from the order. *Tests:* value-under-header correspondence by generator arithmetic; no request and no O3 rebuild on reorder; off-screen drop with auto-scroll; Timestamp immovable; keyboard; **CSV and XLSX export in the reordered order for an independent and a synchronised table, including channels outside the rendered viewport**; an export already generating keeps the column list of its original request (the request body is immutable — assert it).

**S7-4 — selection and keyboard.** Click = cell; drag = rectangle (hit-test by `tr[data-row]` and cell position + `colFirst`); Shift-click extends across scrolling; edge auto-scroll that advances in the scaled geometry (one scroll pixel ≥ 1/22 row); `user-select: none` on the grid body. Cell keyboard mode is **entered explicitly** (click, or Enter/Space on the focused scroll region) so arrow keys keep scrolling when no selection exists; arrows move, Shift+arrows extend, Home/End, Ctrl+Home/End, PageUp/PageDown, Esc clears; Ctrl/Cmd+A is not bound to the whole table. Handlers ignore events whose target is an input, textarea, select, dialog, menu or contenteditable. Temporary `R rows × C columns` summary; a `role="status"` announcement of the active cell. Restrained highlight from `--accent` / `--hover-tint`, both themes. *Tests:* identity of the rectangle after scrolling away and back, in the exact **and** the scaled (> 363,000-row) geometry; the clear rules below; arrows scroll with no selection; no shortcut effect inside text inputs and dialogs.

**S7-5 — clipboard.** `copy` event → `text/plain` TSV (`\r\n` rows; a value containing a tab, line break or quote is quoted with quotes doubled); default values only, current logical order; menu *Copy*, *Copy with headers*, *Clear selection* (keyboard: the context-menu key / Shift+F10 on the selection, and the summary's actions are focusable). Cached cells are read synchronously; otherwise a **dedicated read-only retrieval plan** calls the existing window endpoints (≤ 2,000 rows and ≤ 250,000 cells per request, columns grouped, **concurrency 2**), with `expected_group_revision` for synchronised tables, abortable, never touching `store.plan` / `store.visible` / the cache budget, and every block validated against the selection's table, revision and range before use. Delivery by `navigator.clipboard.write([new ClipboardItem({'text/plain': promise})])` where the browser accepts a promise; otherwise a visible **"Copy ready — Copy"** completion action (a second user gesture). **Success is reported only after the write resolves**; a failed fetch, an invalidated selection or a workspace reset discards the partial text and writes nothing. *Tests:* the authorisation §14 list (values, zero, blank, NaN/Inf/-Inf/unavailable tokens, unrounded round-trip numbers, headers with units and recording identity, column order incl. off-screen, all-or-nothing, limits, permission and activation paths, no interference with the grid's pending plan, workspace reset mid-copy).

## 5. Lifecycle (the approved O-5/O-10 table, implemented as written, plus the delegated selection rules)

Widths and order follow the table in the authorisation §7 exactly. **Selection [DELEGATED]:** cleared on column-set change, column reorder, Apply/Reset, a new prepared revision or timing revision, table/group identity change (merge, split, unsynchronise, recording removed), workspace reset. **Preserved** on ordinary scrolling, column-width changes, **Go to Time** (it only scrolls, so the rectangle's meaning cannot change) and Table ⇄ Waveform navigation (the page's tables are not destroyed; the table is not left focused). If, during S7-4, a navigation path is found that rebuilds the table, that path clears the selection (the ambiguity rule).

State keys: widths by **catalogue key** (it embeds the recording id, so a width survives Synchronise/Unsynchronise without lineage bookkeeping); order by **scope** — `rec:<recordingId>` for an independent table, the S5 group **lineage** id for a synchronised one (S5 data ids `sync:<group>#<n>` are never reused). A recording's entries are dropped when the recording is removed, and the model refuses a remembered entry whose recording id is not the live one — the guard against source-ID reuse. The Timestamp width is **not** an ordinary channel entry: it is keyed by the table/group *context* (`rec:<id>` or lineage id).

**[FACT] verified after the plan was drafted:** (a) *Source-ID reuse* — `import_service.py` mints `source_id = str(uuid.uuid4())` on every import (two sites), so a removed and re-uploaded recording gets a new id and a remembered entry cannot silently attach to it; the live-id guard is kept as defence in depth, and S7-1 re-checks that no other path (a restored or reopened workspace) can reintroduce an old id — **[OPEN]** until that path check is made. (b) *Go to Time* — `wwTpTimeGoTo` (`table-time.js`) calls `wwTpGridScrollToRow` only ("a position only: the filter, the values and every other table stay as they are"); a time outside the applied range is an error message and never re-applies the range, so keeping the selection through Go to Time is sound. **[OPEN]** Table ⇄ Waveform navigation preserving the table's DOM is still to be verified in S7-4.

## 6. Delegated decisions to be reported (proposals; the owner may veto at UAT)

* **Clipboard payload limit — 16 MiB (16,777,216 bytes of UTF-8 text) [DELEGATED].** Basis: round-trip numbers are ≤ 24 characters (`-1.2345678901234567e-308`), typical ≈ 12–18; a full canonical timestamp is ≈ 35 characters; with a tab per cell the 250,000-cell ceiling is ≈ 4.5 MB typical and ≈ 9.5 MB for a column of nothing but canonical timestamps, so 16 MiB holds every legal selection with headroom while bounding the worst case; transient memory (per-block strings, one joined copy, the `Blob`/clipboard copy) stays ≈ 3 × 16 MiB ≈ 48 MiB, comfortable in every engine. Enforcement: the cell count is checked **before** any request; the byte count is checked as each block is formatted (and the header row is counted) and aborts the operation on the first excess; both produce `Selection too large. Use Export instead.`; nothing is truncated.
* **Resize/reorder keyboard chords** as above (`Alt+Shift` family; Ctrl+Shift+C and Alt+←/→ avoided).
* **Auto-fit sample cap** 2,000 cached strings; **overscan** ≈ 0.75 viewport, ≤ 48 columns; **drag threshold** 4 px; **resize handle** 6 px.
* **Scroll-region key handling:** the selection modules listen on the grid's scroll region only.

## 7. Risks and unverified items

1. **[RISK — decisive] Frontend canonical timestamp.** The S6 text comes from `backend/app/services/table_export_format.py` (`TimestampFormatter`, `ZoneInfo`, per-instant UTC offset, `D<n>` day prefix, exact fractional digits). The frontend has no equivalent today (`table-format.js` produces the abbreviated display text and has no `Intl`/zone logic). A browser formatter must reproduce the per-instant offset of an IANA zone (daylight-saving transitions, midnight crossings, nanosecond fractions with integer arithmetic, not `Date`). The plan is to implement it with `Intl.DateTimeFormat` (`longOffset`) and integer nanosecond arithmetic and to **prove it against golden vectors generated from the backend formatter**, exactly as the S6 value vectors were. If parity cannot be demonstrated in all three engines (an ICU/tzdata difference is the realistic failure), that is a stop condition: the only alternative, a backend copy endpoint, needs separate owner approval. **This is the first work item of S7-5 and will be proven before the rest of S7-5 is built.**
2. **Variable-width run placement** (off-by-one blank or misaligned columns) — mitigated by the independent oracle and the sweep.
3. **Promised `ClipboardItem`** differs across engines; the completion action is part of the design, and Firefox/WebKit are run for it.
4. **Excel reinterprets pasted text** (numbers to 15 significant digits; ISO timestamps to its own date/time). The clipboard text is exact; this is documented, not fixable by the Table.
5. **New files** need `COPY`, script tags and inventory tests; found first, not by CI.
6. **Browser-test environment:** the Playwright on Windows notes apply (stale servers on 8000/8101; the isolated ports 8102/8200 if busy); no parallel Playwright; the CRLF/`:is()` editing gotchas of `index.html`.
7. **[OPEN] Publication gate (DEC-222):** the S7-0 commit `bf15096` contains one workstation drive path in its text (the generic scan's only finding in the S7 range; preserved because the owner cites that commit). It is a `main`-integration/publication-gate item, to be resolved at publication, not by rewriting an owner-cited commit. The scan with the private deny-list and `--baseline origin/uat/dev-table-s6-uat-20261212` reports no other finding (9 private terms already public in the baseline).
8. **Not verifiable locally:** real Microsoft Excel paste, a headed-browser permission prompt, a screen reader, DEV behaviour.

## 8. Next step

Wait for the owner's confirmation of final S6 UAT acceptance (or an explicit instruction to start regardless). Then: re-verify the §1 identities, run the inventory search for new files, and start S7-1. Not authorised: S7-6, persistence, S8, S9, legacy Table retirement, a push, merge or deployment.

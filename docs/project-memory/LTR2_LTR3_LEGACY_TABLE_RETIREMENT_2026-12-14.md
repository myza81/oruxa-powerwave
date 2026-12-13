# LTR-2 / LTR-3 — the legacy standalone Table and `GET /sources/{id}/table` are retired (2026-12-14)

Status: **IMPLEMENTED AND VALIDATED LOCALLY; combined DEV publication candidate (section 11); final legacy-retirement owner UAT PENDING.** Authority: [DEC-221 Amendments 45 and 46](DECISIONS.md). The Table redesign is **not** claimed closed until the owner accepts this candidate.

## 1. Identity

| Item | Value |
|---|---|
| Branch / worktree | `feature/ltr23-legacy-table-retirement-20261213`, `.local-data/ltr23` (isolated; based on `b3ac0204` = the accepted LTR-1 DEV candidate `8eb0d0a` + its deployment records) |
| Accepted LTR-1 baseline (primary rollback reference) | `uat/dev-ltr1-20261213` @ `8eb0d0a8ec1f14c2ea595eeaffa1c3e891b9cae2`; trees `backend/app` `5a889e969e4a756bb77edf6e8f572e7eb63ddf3f`, `frontend` `668efea4e16469e16a29fd8ce0679ff2e9c98379` |
| Production trees of this candidate | `backend/app` `f2c136b9f286965d37664e9f8f07a2afd7dae835`, `frontend` `5a8f458ffbd16202c1d6dfb87353b27f7105a91d` (the commits after this identity are documentation and test-only; the published candidate's own commit identity and CI / deployment results are in the deployment record kept beside this one, which is local so the deployed SHA stays the tip of the published branch) |
| Commit boundaries (isolated branch, oldest first) | LTR-1 closure documentation; frozen golden vectors; golden extension (the committed COMTRADE fixture); **LTR-2** (frontend); golden-oracle correction; **LTR-3** (backend); repository-form hashing of the fixture and a stale comment; this record |
| Not touched | IC01, IC03, Codex's worktrees, TUX, Storybook, the BEN5K calibration reassessment, `main`, PROD, the VPS |

## 2. Frozen golden vectors (captured BEFORE any legacy retrieval code was removed)

* **What:** `backend/tests/data/ltr_legacy_table/` — `legacy_table_golden_vectors.json` (the answers of `GET .../sources/{id}/table`), `inputs/` (the synthetic recordings, byte-for-byte, SHA-256 recorded), `gen_inputs.js` (deterministic generator), `capture_legacy_table_vectors.py` (how the vectors were produced; it runs only against an application tree that still has the endpoint and asserts the accepted baseline's `backend/app` tree `5a889e9…`).
* **Provenance of the committed inputs (DEC-222: synthetic recordings only):** the seven generated files (one COMTRADE pair and five CSVs, about 195 kB, marked binary in `.gitattributes`) were regenerated from `gen_inputs.js` into an empty directory and compared with the committed blobs: **7 of 7 byte-identical**; the generator is deterministic arithmetic with no randomness, clock or private data. The repository's own synthetic fixtures (`synth_ascii`, `synthetic_fast.ben`, `synthetic_ben5k.ben`) are referenced by hash, not copied; the `.cfg` fixture is hashed in its repository (LF) form because git stores it with LF.
* **Recordings (11):** COMTRADE absolute (recorder clock, microsecond text); the committed `synth_ascii` COMTRADE fixture; a Time-of-Day CSV crossing midnight; an elapsed CSV at 2 kHz (every other stamp is a half-millisecond rounding case); an irregular elapsed CSV; a CSV in which every timestamp appears twice; a CSV with units, engineering quantities and a non-finite cell; synthetic BEN recordings (a verified UTC basis; an unverified basis before and after a time reference is assigned); and the 5 kHz recording of the Table browser specs (rebuilt, hash-checked, not committed).
* **What is preserved per recording:** the legacy endpoint's complete table (columns, formatted time cells, native values, `row_native_times`) and 21–22 Split View requests (7 for the duplicate-timestamp recording; windows, cursors on edges, between samples, an equally near pair, before / after the window, a window holding no sample, straddling the ends, an inverted range): offset, window row count, rows returned, status. A page is stored once as a slice of the complete table (`window_start_row`, computed by numpy from the legacy axis alone and **asserted at capture time to equal the legacy page cell by cell**), plus a hash of the legacy page. Header text is **frozen data** (`header_text`, restated independently from the documented rule), never taken from the helper it protects.
* **Documented differences are explicit expectations, not normalisation:** (1) an exactly equidistant cursor — the legacy endpoint compared floating-point distances, so the scenario gives it the *earlier* sample (`legacy_center`) and expects that page; (2) duplicate timestamps — the accepted deterministic integer rule lands on the *first* row of the chosen timestamp, the legacy rule on the last of a lower pair, so exactly two scenarios (`nearer the lower stamp`, `exactly halfway`) differ by one row, recorded as `difference` with the accepted-rule offset computed in integer nanoseconds; a test pins that these are the only two.
* **Consumers (both CI-visible where possible):** `backend/tests/test_ltr_legacy_table_golden.py` composes `table-range` / `table-nearest` / `table-window` as Split View does and requires the legacy answers (213 tests; CI-enforced); `browser-tests/ltr1-split-view-retrieval.spec.js` checks the Split View adapter against the vectors (offset clamp, header text, ISO / three-decimal / Time-of-Day text, UTC suffix, values, row times to 1 ns), `ltr1-split-view-behaviour.spec.js` the rendered pages of the 5 kHz recording, and the S3 data-viewer spec its former live "oracle 2". No expected value is computed by the migrated code.
* **Mutation checks** ([evidence](evidence/ltr-golden-vector-mutation-checks-2026-12-13.txt)): five deviations of the surviving services and nine of the Split View adapter were applied and each was **detected**. The first run exposed one weakness — "header text loses the engineering quantity" was *not* detected because the expected text came from the helper under test; the expectation was frozen as data, a recording with units and engineering quantities was added, and both header mutations (quantity, unit) are now detected.
* **Honest finding:** a search that excluded every `table-*.spec.js` by file name had missed one live call of the legacy endpoint (the S3 data-viewer spec's second oracle); it was found when its test failed after the endpoint was removed, and replaced by the frozen page. A corrected search over all browser specifications finds no other.

## 3. LTR-2 — what was removed from the frontend

All in `frontend/index.html` unless stated; **dependencies verified before each removal** (not by the `wwTable` name prefix).

| Removed | Notes |
|---|---|
| `#viewTable` markup (selector, table, pager, status) and the Table sub-view's activation | the Waveform page now has two views, `waveform` and `split`; `shellSetActiveView("table")` is refused |
| `mainNavTableBtn` ("Table" / "Table (legacy)"), its click handler, its current-state highlighting | |
| `wwTable` state and 12 `wwTable*` functions (source selector, paging, empty states, fetch with request-sequence protection, listeners) | the page fetch was the endpoint's last application consumer |
| CSS: `.ww-table-view` (+`[hidden]`), `.ww-table-toolbar`, `.ww-table-source-field`, `.ww-table-wrap`, `#wwTablePagination[hidden]` | the base `.ww-table` rules **stay** — Split View's per-event tables reuse them |
| Hooks: the workspace source-list sync, the new-workspace reset, **and two couplings the audit found** (the timing-invalidation flow bumped the legacy request sequence; the time-reference flow re-fetched the legacy Table) | |
| `featureFlags.tablePage`, `?tablePage=1`, the "Table (preview)" entry, the relabelling of the legacy entry, `wwTpPreviewEnabled` / `wwTpDefaultEnabled` | |
| Specifications and guards that pinned the legacy view: `test_frontend_table_view_empty_state.py`, the S0 owner-data Table measurements and independent-state test, the S1 / S9 navigation tests (rewritten for the single gate) | meaningful assertions were migrated, see section 8 |

**Relocated, behaviour unchanged:** `wwTableColumnHeaderText` → `wwSplitColumnHeaderText`, `wwTableCellText` → `wwSplitCellText`, now in Split View's section (the only consumer); `wwFormatEngineeringValue` (general-purpose) stays where it is. No other shared helper remained necessary.

**Finding recorded:** the redesigned Table shows the workspace-wide channel alias as a column header (the DEC-070 amendment: every consumer resolves presentation) while the column identity stays canonical; the legacy view showed canonical labels. The provenance test now asserts exactly that for the Table page.

## 4. Production exposure gate

* **One gate remains:** `featureFlags.tablePageDefault === true`, emitted by the container entrypoint from `TABLE_PAGE_DEFAULT_ENABLED` **only when `ENVIRONMENT=development`** (any other environment that carries the variable refuses to start), set only in `compose.dev.yaml`, read only by `table-page.js` (`wwTpPageExposed()`). The names are unchanged for configuration continuity; no new flag framework, no hostname, no new configuration reader.
* **Closed state (every environment but DEV):** there is **no Table entry at all** and no legacy page to fall back to; `shellSetCurrentPage("table-page")` returns without effect (fail closed — a missing `table-page.js` or config is closed); the address (`?tablePage=1`, `?tablePageDefault=1`), the retired flag, look-alike values (`false`, `"true"`, `1`) and other flags open nothing.
* **Paths audited:** navigation entry creation; the page-entry guard; every `shellSetCurrentPage` caller (only the entry's own handler); persisted state (none restores a page: `shell.currentPage` starts at Recording Details); the entrypoint, `compose*.yaml`, workflows, `scripts/deploy.sh` and the checked-in `config.js` (only the DEV overlay carries the variable; pinned by tests); Split View (a Waveform layout, **not** gated and not a Table page).
* **Scope statement:** this is a **frontend exposure control, not an API security boundary.** `table-window`, `table-range`, `table-nearest` and the other Table endpoints are not gated by it and keep the application's existing access policies.
* **Tests:** `table-page-default.spec.js`, `table-page-shell.spec.js` (gate closed / open, retired flag and address, malformed values, missing config, entry position, direct navigation), `test_frontend_table_page_default_s9.py`, `test_frontend_table_page_shell.py`, the entrypoint matrix (every environment, every value), and the other pages' navigation-order contracts (no Table entry unless open).

## 5. LTR-3 — what was removed from the backend

| Removed | |
|---|---|
| `GET /api/v1/workspaces/{workspace_id}/sources/{source_id}/table` (`get_source_table`) | now answers **404**; absent from OpenAPI |
| `backend/app/services/table_service.py` (`fetch_table_rows`, `TableRowsResult`, `TableColumn`, `build_table_columns`, `TABLE_DEFAULT_LIMIT` / `TABLE_MAX_LIMIT`) | no other importer existed |
| `backend/app/schemas/table.py` (`SourceTableOut`) | |
| `scripts/diagnostics/table_s0_performance_baseline.py` (legacy-only); the legacy comparison inside `table_s3_performance.py` | recorded figures stay in the S0 / S3 records |
| `test_table_service.py` (599 lines), `test_table_api.py` (380 lines), the legacy-contract class of `test_table_redesign_s0_baseline.py` | coverage mapped below |

Kept: every shared engineering utility (`time_axis_normalization.format_absolute_iso` / `format_time_of_day` / `format_relative_seconds` — DEC-074 export and the Time-axis display use them), the whole surviving Table family (`table_data_service`, `table_time_service`, `table_sync_*`, `table_export_*`, `table_calculated`), the authoritative timestamp, cache and proof safeguards. **No config setting was legacy-only** (`config.py` carries only the synchronised-table and export limits).

## 6. Where the retired endpoint's regression coverage went

| Retired coverage | Now held by |
|---|---|
| exact, unreduced values; native values verbatim (incl. angle channels) | golden test (strict equality over every value of 10 recordings; the 11th is checked in the browser); `test_table_data_service` fidelity; `test_table_redesign_s0_baseline` (bit-identical samples) |
| canonical channel order; unit never invented from the quantity; quantity preserved; "Undefined" valid | golden test (channel metadata) and the frozen header text; the units-and-quantities recording |
| digital values are ints; NaN → null, never zero | golden (digital column; the `nan` cell) |
| irregular / multi-rate / duplicate timestamps preserved; integer-microsecond COMTRADE axis | golden (irregular and duplicate recordings); `test_table_data_service` (native axis, duplicates); S0 baseline (integer-microsecond grid, now exact `elapsed_ns`) |
| time column label (Time / Time (s) / Time of Day); absolute ISO text; Time-of-Day text and midnight wrap | golden (browser adapter, all three bases, the midnight crossing); `test_table_data_service` (time basis) |
| window inclusivity, start > end refused, window with no rows, offsets, `center_time` positioning and clamping | golden (22 scenarios per recording, backend and browser); `test_table_time_*` |
| Split View nearest row agrees with `cursor-values` | `test_table_redesign_s0_baseline` (ported to `table-nearest`) |
| agreement with the DEC-074 cleaned export; per-unit configuration never alters the Table | `test_table_legacy_retirement_ltr3.py` (ported to `table-window`) |
| table requests are read-only; alignment state never reaches the Table | S0 baseline (ported); `test_table_data_service` |
| BEN5K relative-time consumer without UTC | `test_ben5k_api` (ported to `table-window`) |
| a source's time basis after a time-reference change | `test_time_reference_interpretation` (ported to the `table-window` basis) |
| endpoint-specific behaviour (HTTP paging bounds, default / maximum page size, `limit` / `offset` validation, the legacy wire shape) | **retired with the endpoint** — no surviving contract |

## 7. Final dependency audit

* **Executable code** (`backend/app`, `frontend`, `scripts`, `.github`, `compose*.yaml`): **no** reference to the retired route, `app.services.table_service`, `app.schemas.table`, `fetch_table_rows`, `SourceTableOut`, `wwTable*`, `#viewTable`, `mainNavTableBtn`, the preview flag, "Table (legacy)" or "Table (preview)". An AST test (`test_table_legacy_retirement_ltr3.py`) checks imports, names and route paths of every application module and the frontend's calls.
* **Comments that name the retired module as history** (3 in `backend/app`, 3 in `frontend/index.html`, one in `table-page.js`) say "retired" and point at the golden vectors; none is a dependency.
* **Historical documents** (DEC records, S0–S9 and LTR records, the design specification, evidence) are unchanged except for retirement notes in the design specification; they describe what was true when written.
* **No supported compatibility consumer** exists: PROD serves only a health skeleton; the only callers were the legacy Table page and the LTR-1 comparison specs, both removed.

## 8. Validation (targeted; DEC-221 Amendment 16 — no comprehensive release-level regression)

| Boundary | Scope | Result |
|---|---|---|
| Golden vectors | backend golden tests | **213 passed** |
| LTR-2 (frontend) | static / source-reading backend tests (`test_frontend_*`, golden, S3 / S4 services): | **2,748 passed** |
| LTR-2 | Chromium, 46 specifications (584 tests: gate and shell, LTR-1 specs, S0 baseline, presentation, calculator, Event Reconstruction, floating cards, adaptive height, Waveform toolbar / pane, hierarchical grouping, timestamp, time-reference and timing specs, Table S2a–S8) | **580 passed, 3 skipped, 1 failed** — the failure was a *migrated* assertion (alias shown, identity canonical), corrected and re-run: 4 / 4 |
| LTR-3 (backend) | `test_frontend_*`, `test_table_*`, golden, BEN5K, time-reference, timestamp-array, shared-cache and OpenAPI tests on the final tree | **4,767 passed, 97 skipped, 1 failed** — an assertion that matched a comment naming the retired module; it was changed to check syntax trees instead and re-run with its neighbour (15 / 15) |
| LTR-3 | the guard, inventory and call-path tests (`test_*guard*`, `test_nf3*`, `test_pu_*`, `test_rms_display_*` and the nominal-frequency / per-unit authority tests): the kind of test that broke the first CI run of an earlier slice | **3,358 passed, 5 skipped** |
| LTR-3 | Chromium (18 specs: gate, Split View, S0 baseline, presentation, S3 / S5b / S6 / S7 / S8 Table specs, floating cards, adaptive height, time reference) | 225 passed, 1 skipped, 2 failed — **both corrected and re-run green**: a wrong time-text *label* pattern for the fixture recording (spec only) and the S3 spec's hidden live oracle (replaced by the frozen page; 17 / 17) |
| LTR-3 | Firefox (11 specs) | **150 passed, 1 skipped** |
| LTR-3 | WebKit (11 specs) | **149 passed, 1 skipped, 1 failed** — `waveform-floating-cards.spec.js:742` ("Digital Channels region is flat inside card C"): fails **identically on the accepted LTR-1 baseline** (`b3ac0204`, application tree unchanged since `8eb0d0a`; 2 of 2 runs here; 4 of 4 on the candidate), so it is **not introduced by LTR-2 / LTR-3**. The LTR-1 record reports the Waveform card specifications passing on WebKit on that same tree, so the failure is environment- or version-dependent today (the browser build or the machine), not a product regression; its cause was not investigated (outside scope) |

Verified, as required: one standalone Table entry; the redesigned Table opens through normal navigation; obsolete preview URLs restore nothing; Split View (retrieval, positioning, refusal and transient-failure handling, Floating Cards containment, adaptive height) unchanged; engineering headers and cell formatting preserved; navigation and workspace-state restoration; production gate behaviour; no unrelated flag affected; the retired endpoint is absent from OpenAPI; nothing in application code calls it. **What CI enforces and what it does not:** mandatory CI is the backend `pytest` plus the Compose overlays; it runs the golden backend tests, the static guards and the retirement tests, but **not** the browser specifications, so the Split View adapter checks (offset clamp, header text, time text, UTC suffix, row times) are enforced locally and by the owner UAT, not by CI. Not run (Amendment 16, D-8): the comprehensive local regression, the full browser inventory, the full three-browser inventory, soaks and benchmarks.

## 9. Limitations and deviations (reported, not hidden)

* The WebKit failure above is **pre-existing**; it is not fixed here.
* The golden vectors are synthetic by design (DEC-222); the former private-recording parity test (a BEN recording before / after a time reference) is replaced by synthetic BEN recordings that exercise the same time-reference path — the owner's own recordings are not used by any retained test of this slice.
* The two documented differences (equidistant cursor, duplicate timestamps) are unchanged from LTR-1.
* The golden label of one recording was corrected by recapturing from a detached worktree at the commit where the endpoint still existed; the data did not change.
* The redesigned Table shows the workspace-wide alias as a header (identity canonical) where the legacy view showed canonical labels — a test-contract change, recorded in section 3.
* No change to the application's behaviour was made beyond the removals; no new retrieval engine; no unrelated refactoring.

## 10. Final legacy-retirement owner UAT checklist (DEV; upload your own recording first — the workspace is empty after the deployment)

1. **Navigation.** The Main Sidebar Menu lists Recording Details, Waveform, Event Reconstruction, **Table** (once), Calculated Channels, Analysis, Compliance, Calculator. There is no "Table (legacy)" and no "Table (preview)".
2. **Redesigned Table.** *Table* opens the standalone page; activate channels; native values, per-table time controls, export, copy and the synchronised mode behave as you accepted them. Leave for Waveform and return: the page keeps its state.
3. **Split View.** Waveform → show channels → cursor → Split View: the table, the cursor row, zoom / pan, refusal and failed-refresh messages are as you accepted in LTR-1. Header text is "name (unit, quantity)"; the time text is the recorder's clock (or the UTC instant after you assign a time reference).
4. **Retired pieces are gone.** The old Table view cannot be reached by any button or address; `…/sources/<id>/table` answers 404 (an engineer need not test this).
5. **Floating Cards and Waveform.** Recording Details and Waveform cards, adaptive pane height, annotations, themes and widths behave as accepted.
6. **Alias display (one deliberate difference).** After renaming a channel on the Waveform page, the Table page shows the alias as the column header (its identity stays the canonical channel), as every other consumer does.
7. **Not part of this UAT:** RMS, Nominal Frequency and Timestamp Display acceptance items, calibration reassessment, UI/UX refinement — still separately pending.

*Silence is not acceptance.* The Table redesign closes only when you accept this candidate.

## 11. Publication candidate

The candidate is published as a dedicated branch `uat/dev-ltr23-20261214` and deployed to DEV only; its commit identity, the DEC-222 scan, CI run, deployment run, deployed-identity and asset checks, the API and live-browser smoke, and the rollback instruction are in `LTR2_LTR3_DEV_DEPLOYMENT_2026-12-14.md`, written after the deployment and kept as a local commit beside this record so that the deployed SHA remains the tip of the published branch (the LTR-1 pattern).

## 12. Governance compliance statement

Consulted: README / CURRENT_STATE / DECISIONS (DEC-221 Amendments 15–45, DEC-079, DEC-070 amendment, DEC-218, DEC-222) / HANDOFF, `AGENTS.md`, the LTR-0 / LTR-1 records, `PUBLICATION_CONFIDENTIALITY.md`, the architecture reference (configuration and deployment sections). Established decisions preserved; the only policy item is the gate wording (Amendment 45 is implemented as written). Approved amendments: none beyond [Amendment 46](DECISIONS.md), which records this implementation. Unresolved conflicts: none. Deviations from the authorised scope: none (the two removed legacy-only diagnostics are within "obsolete … documentation / endpoint-specific" scope).

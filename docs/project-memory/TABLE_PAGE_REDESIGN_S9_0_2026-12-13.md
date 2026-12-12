# Table Page Redesign — S9-0 final hardening and release-readiness assessment (2026-12-13)

**Status: S9-0 ASSESSMENT COMPLETE — assessment only. No production code, workflow, infrastructure or published branch was changed; nothing was pushed, merged or deployed. S8 owner UAT is NOT accepted by this record, and the Table redesign is NOT declared complete. Awaiting owner review (section L).**

Authority: the owner's S9-0 instruction of 2026-12-13 (assessment-only; S9 is the closure and hardening phase of the core Table redesign; parallel with S8 owner UAT). Labels: **[FACT]** verified in code, git or by a probe run for this record; **[EXISTING]** stated by an accepted earlier record and not re-run; **[DECISION]** an owner decision already on record; **[PROPOSAL]** an agent recommendation, not a decision; **[OPEN]**; **[UNVERIFIED]**. No recording identifier, workstation path, private term or deny-list location appears in this record (DEC-222).

## Summary for the owner

* **No release blocker was found in the Table code on the evidence examined.** Release is gated by four owner-controlled gates (not defects): the exposure decision for the redesigned page, the historical confidentiality gate, the reconciliation of `frontend/index.html` against other lines, and one release-level validation run.
* **The largest release fact:** the redesigned Table page is behind a feature flag (`tablePage`) that **no deployment emits**; the Table users reach today is still the legacy Table sub-view, and the legacy `GET /sources/{id}/table` endpoint is an **active consumer of Split View**. Integrating to `main` therefore ships the redesign *dark* (reachable only by `?tablePage=1`). "Release" is an exposure decision, not a merge (sections E, L).
* **Timestamp-array immutability (section C): the S8 cache precondition is real but unenforced, and the blind spot is now demonstrated.** An in-place edit made through ordinary pandas calls leaves the proof cache's key unchanged, so a stale proof would be served. **No code path in the application performs such an edit** (static audit repeated, and 6,000+ backend tests pass with the arrays frozen), so this is a latent hazard, not an active defect. A second cache with the same reliance was found (the S3 axis-profile cache). The recommended fix is small: freeze the owning array at the two registration boundaries (**B**) and make both caches refuse to anchor on a writable owner (**E**) — no hashing, copies or revision architecture.
* **Main is unmoved:** `origin/main` is `930c782`; the S8 line contains all of it (138 ahead, 0 behind). Timestamp Display Standardisation is already in `origin/main`. Textual conflicts exist only in `frontend/index.html` and project-memory documents; no hard semantic dependency was found (section H).

## A. Verified baseline, branch and worktree identity [FACT]

| Item | Verified value |
|---|---|
| S9 branch | `feature/table-s9-final-hardening` (new, local only, no upstream) in its own worktree |
| S9 baseline commit | `23ef665` = the S8 deployment-record documentation commit (local, unpushed) |
| Deployed S8 candidate | `uat/dev-table-s8-20261212` = `13445c37a42ac689a01ab545a5cb50c0a7203f7b` (remote head verified with `ls-remote`) |
| Ancestry | `13445c3` is an ancestor of `23ef665`; the only difference is one documentation file (the S8 record, +27 lines); **production trees identical to the deployed candidate** |
| `backend/app` tree | `1899f49bbc476c0d13358899f96a7d576b0cac8e` (matches the instruction) |
| `frontend` tree | `497d8d1e5fbb6c2a7b6f2a8658943511a1f784a8` (matches the instruction) |
| S8 worktree | clean (`git status` empty) before the S9 branch was cut; not modified |
| Relationship to `main` | `origin/main` = `930c78243fbb34d6e2840ab2d77bbcc2304fd1ae` (fetched); merge-base with S9 = `930c782`; **138 commits ahead, 0 behind** |
| Local `main` branch | stale only: 403 commits *behind* `origin/main`, 0 ahead (fast-forwardable; no divergence; not touched) |
| UAT references (remote) | S3 `80f0f28`; S4 `4db7cd9`; S5 `f91e898`; S6 `9b0c4d9`; S6-UAT `3bd5ab0`; S7 `09e1967` (**current rollback reference**); S8 `13445c3` — all unchanged |

Preserving later S8 UAT corrections: S9 is cut from the S8 line with no S9-specific change, so accepted S8 UAT corrections can be merged (or the S9 branch rebased onto the corrected S8 tip) before any S9-1 implementation. The primary working clone of this machine is on an unrelated branch with untracked files; it was only read.

Temporary references `refs/s9-assess/*` were created in the table-lines clone to run read-only `merge-tree` dry runs and were deleted afterwards (section N).

## B. End-to-end engineering integrity assessment

### B.1 The traced path [FACT / EXISTING]

| Stage | Authority and behaviour | Consistency finding |
|---|---|---|
| Import | Providers build `waveform_data` (one shared `time` column plus channels) with dict constructors; recording registered once through `WorkspaceRegistry.add` (3 production call sites: COMTRADE import, BEN import, CSV/Excel conversion) | consistent; one registration boundary |
| Source/channel registry | `ActiveSource` = metadata + record, retained by reference; time-reference corrections are **metadata overlays** (`_session_view`), the arrays are never touched | consistent |
| Measurement reference, CT/VT, PU | Table shows **recorded engineering values only** — no PU, no CT/VT conversion (S3 specification, "Canonical engineering values only") | consistent by design; see G-2 below |
| Canonical timestamp | exact integer nanosecond offsets from the recording origin; refused beyond the ≈104-day exact range; no tolerance in the Table (S5 O-1) | consistent across S3 window, S5 union, S6 export, S7 copy (6,052 backend-generated golden comparisons) [EXISTING] |
| Independent retrieval | `table-window` / `table-range` / `table-nearest`; limits 2,000 rows × 256 columns × 250,000 cells | consistent |
| Synchronised retrieval | union index keyed by participant token (axis identity, origin, timing revision); bounded cache; revision-checked requests | consistent |
| Calculated results | one resolver (`table_calculated.py`) for S3, S5 and S6: grounding, timing gate (+ opt-in proof cache), same-axis identity, calibration provenance, NF-3E staleness, result revision; read, never recalculated | consistent; the cache precondition is section C |
| Revision / invalidation | revision `<id>@<created_at>@<timing fingerprint>`; `expected_result_revision`; staleness withheld per column | consistent |
| Frontend cache | generation-guarded stores; a column is purged on revision change, replacement, deletion or input timing change | consistent |
| Rendering / clipboard / export | virtualised grid; copy and export read the same backend windows and refuse an unusable calculated column whole | consistent |

Specific engineering semantics, all [EXISTING] and re-read for coherence rather than re-tested: native units are carried with the channel's own unit; missing and non-finite values are `null`/blank everywhere, and a policy-made zero is distinguished from a NaN (S8 tests); timestamps are exact keys, with the 300 ns calculation-engine compatibility tolerance (`3e-7 s`) used **only** to decide whether a multi-input calculation may exist, never for Table alignment; an exploratory result (unverified calibration leaf) is flagged in the header, qualified `[Exploratory]` in *Copy with headers* and in the export header, listed with its provenance in the XLSX information sheet, and a values-only copy says so once in the status line (no machine-readable marker in values-only text, as approved in S8-O6); an invalid calibration leaf makes the result unavailable.

### B.2 Integration gaps found (specific, not already validated)

* **G-1 — Timestamp-array immutability is an unenforced convention that **two** caches rely on** (section C). Verified, demonstrated, latent.
* **G-2 — [OPEN, owner awareness, not a defect] No measurement-side (primary / secondary) context in the Table.** The S2a decision (O-11) omits the Reference badge from the Table sidebar, and the Table contract is "recorded values, no CT/VT conversion". I found no place where the Table states a recording's measurement reference side. The channel's own unit string is the only cue. This is consistent with the accepted specification; it is listed so that the owner decides, at UAT, whether it is acceptable for release. `[DECISION MODE: UAT]`.
* **G-3 — [FACT] The mandatory CI does not run any browser test.** `ci.yml` runs the backend suite (`pytest`) and the Compose validation; none of the 50 Table browser specifications runs in CI. S5–S8 browser evidence is local (three engines, by hand). A main-integration candidate therefore needs one local browser release run (section K); whether CI should gain a browser job is an infrastructure decision and is **not** proposed here.
* **G-4 — [FACT] The three timing notions (calculation compatibility 300 ns / result reference axis / Table exact keys)** are correctly separated in S8 §4. No gap; recorded so the integration does not merge them.

No other inconsistency was found. In particular I found **no path** where the Table, the clipboard and the export disagree on units, missing-value representation or key precision.

## C. Timestamp-array immutability assessment and recommended solution

### C.1 What was inspected [FACT]

Creation (three providers build the frame with `pd.DataFrame(dict)`); ownership (`ActiveSource` → `DisturbanceRecord.waveform_data`); registration (`WorkspaceRegistry.add`, called at the three sites above, and `CalculatedChannelRegistry.add`); calculated-result axes (a result's `time` is the reference recording's own `time` array, handed out by `.to_numpy()`; for the same-recording and chained cases it is the *same memory*); time-reference corrections (metadata overlay only — arrays untouched); source replacement (`add` overwrites the key; the old arrays are released); registry and cache lifecycle (cache entries hold weak references; reset evicts); workspace reset (`remove_workspace` + `evict_workspace`).

### C.2 What the probes on the real stack (pandas 3.0.2, NumPy 2.4.6) established [FACT]

1. A DataFrame column handed out by `.to_numpy()` is a **read-only view**, but its **owner** (the consolidated block, one 2-D array holding every column of that dtype — so `time` and the analog channels share it) is **writable**.
2. `df.loc[...]`, `df.iloc[...]` and `df.at[...]` assignments **write into that owner in place**: the previously handed-out view sees the new value, the owner's identity, address, shape and strides are unchanged. The cache's key uses exactly those plus the first, middle and last instants: **an edit away from those three samples leaves the key identical — a stale proof would be served** (demonstrated with the real `_array_token`).
3. Freezing the owner (`flags.writeable = False`, a public NumPy operation, zero copy) makes all three assignments raise `ValueError: assignment destination is read-only`, for the `time` column and for the channels that share the block.
4. Column re-assignment (`df["time"] = ...`) creates a **new** owner (different identity → a different cache key; safe).
5. **A raw view created *before* the freeze stays writable** and writes through to the frozen owner (verified). A view created *after* the freeze is read-only and cannot be re-enabled. All three providers build frames with dict constructors, which **copy** their inputs in pandas 3 (`shares_memory` false); a 2-D ndarray constructor copies too unless `copy=False` is passed (which would share). No production call builds a registered frame with `copy=False`. So no writable pre-registration alias of a frame's memory survives import in the code as written.
6. pandas' private `_consolidate_inplace()` **replaces** the frozen owner with a new, writable block. No public operation tried (`values`, `to_numpy`, `copy`, `sort_values`, `iloc`, `head`, `sum`, …) triggered it, but a freeze at registration is therefore *not* a permanent invariant by itself. A replaced owner is a different object, so the cache would miss — safe — but only if the cache does not trust an unfrozen owner.
7. **Second identity cache found:** the S3 axis-profile cache (`table_data_service._PROFILE_CACHE`) is keyed by the frame's identity plus a weak reference and `(revision key, base, row count)` — **no content tripwire at all**. Its cached facts (monotonic, duplicate keys, minimum step, exact-digit count) feed the Table's time fidelity and the synchronised eligibility's "cached axis profiles". It relies on the same convention; the S8 audit examined only the timing-proof cache.
8. **No legitimate writer exists.** Static audit repeated (no assignment into `waveform_data`, no `inplace=True`, no `writeable = True`, no `setflags`; one precedent of the opposite — `rms_series_service` freezes its series). Runtime: with the owner of every registered recording's `time` (and every calculated result's `time`) frozen at `WorkspaceRegistry.add` / `CalculatedChannelRegistry.add` by a **test-only plugin outside the repository**, **6,084 tests passed, 249 skipped, 0 failed** over 124 backend test files (Table, calculated channels, synchronisation, workspaces, import, preparation conversion, waveform, COMTRADE, BEN, RMS, phasor, time) with 6,546 recording and 544 result registrations frozen. A second set (137 further backend test files: compliance, overcurrent, line-to-line, per-unit, event reconstruction, analysis-input resolution, distance/impedance, measurement, nominal-frequency, annotation, cursor/peak, relay, digital, channel) was run with the same plugin: **5,349 passed, 254 skipped, 0 failed** (1,929 recording and 874 result registrations frozen). Together 261 files, 11,433 passed, 503 skipped, 0 failed with the owning arrays frozen. Only these targeted subsets were run (Amendment 16); the complete backend suite is deliberately reserved for the release gate (section K).

### C.3 Comparison of the alternatives

| Option | Correctness | Compatibility | Memory | Complexity | Verdict |
|---|---|---|---|---|---|
| **A** Keep the convention | sound only while nobody writes; two caches depend on it; tripwire provably blind | none to change | 0 | 0 | acceptable only as an owner-accepted risk |
| **B** Freeze the owner at the registration boundary | makes the accidental in-place edit fail loudly; zero-copy; also protects the channels sharing the block | none observed (6,084 tests); the importer's frame is built before registration, so legitimate pre-registration writers are unaffected | 0 | ~10 lines, 2 call sites | **recommended** |
| **C** Broader ownership / alias control (wrapper over `waveform_data`, forbid raw frame access) | strongest | large: 35 application files read `record.waveform_data` directly | 0 | high | not justified |
| **D** Explicit timing-array revisions | exact | new architecture across registry, cache keys, API | small | high | **not necessary** once B+E hold |
| **E** Refuse proof reuse where safe identity cannot be established | turns every unsafe state into a miss (full validation, existing answer) | none | 0 | ~5 lines in the key builder / lookup | **recommended together with B** |

### C.4 Recommended implementation [PROPOSAL — needs owner approval]

**B + a narrow E; nothing else.** No full-array hashing, no duplicate array, no revision counter.

1. One small helper (domain layer, no framework dependency): `freeze_owner(array)` — walk `.base` to the owning ndarray (the walk `_owning_array` already does) and set `flags.writeable = False`; idempotent; returns whether the owner is now read-only.
2. Call it at the **two authoritative registration boundaries**: `WorkspaceRegistry.add` (for the recording's `time` owner) and `CalculatedChannelRegistry.add` (for the result's `time` owner; usually the same memory, otherwise its own). *Variant for the owner to choose:* freeze only the `time` column's owner (a block normally shared with the same-dtype channels), or freeze every column's owner explicitly so the guarantee does not depend on pandas' block layout. The first is the smaller change and is what the 6,084-test probe exercised; the second is consistent and costs one loop.
3. **E:** the timing-proof cache stores and serves a proof **only if every anchor's owner is read-only** (`not owner.flags.writeable`); a writable or replaced owner means "cannot anchor" — the existing full check runs and answers. Apply the same rule to the S3 axis-profile cache (use the cached profile only while the `time` owner is read-only). Correct but slower on any path that is ever unfrozen; never a stale answer.
4. Remove the stale statement that the convention is unenforced from `ActiveSource` / the cache docstrings and record the invariant (DEC-015 note), keeping the "first / middle / last is a tripwire, not a proof" sentence.
5. Residual (documented, accepted by construction): a view created *before* registration, or a deliberate `flags.writeable = True` on the owner, can still write. Neither exists in the code; a static guard (below) pins the second.

### C.5 Targeted acceptance tests (proposed)

1. After registration the recording's `time` owner (and a calculated result's) is not writeable, and **no copy** was made (`np.shares_memory` between the pre- and post-registration view holds).
2. `df.loc`, `df.iloc` and `df.at` writes to `time` (and to a channel sharing the block) raise `ValueError` after registration.
3. A writable anchor: no store and no hit (mutation-checked: removing the check makes the test fail); the existing mid-sample edit that the tripwire misses is refused/misses.
4. A consolidated / replaced owner: a miss, nothing stale served, existing answer returned.
5. A source replaced under the same id: new owner, miss (existing cache test) — kept.
6. Static guard: no `flags.writeable = True`, `setflags(write=True)` or `np.copyto` into a registered array anywhere in `app` (mutation-checked with a probe file), extending the S8 audit test.
7. The 16 existing cache tests and the S8 runtime audit (`test_timestamp_array_immutability_s8.py`) stay unchanged and green.
8. One API-level test: through the real endpoints, the S3 profile is recomputed after the (test-only) unfreezing of an owner.

Targeted run only (DEC-221 Amendment 16): the new tests, the two cache files, the S8 calculated suites and the Table API suites; the single comprehensive run happens at the release gate (section K).

## D. Cross-slice integration findings

Evidence is [EXISTING] unless marked; the probe and git facts are [FACT].

| Interaction | Assessment |
|---|---|
| Independent × synchronised | one resolver for calculated columns, same union index, tokens unchanged when a calculated column is added or removed (tested S8) |
| Applied range / Go to Time × tables | per-table time state; `table-range` / `table-nearest` revision-checked; S4 suite |
| Resize, auto-fit, reorder × selection × copy | the *logical* column model is independent of the DOM (S5c6 column window); S7 specs (copy, reorder, resize, selection, geometry, lifecycle, loading race) |
| Clipboard × calculated lifecycle | an unusable calculated column refuses the copy whole with the reason; exploratory qualification tested (S8) |
| CSV / XLSX × calculated | atomic refusal; per-chunk revision snapshots; provenance sheet (S8 export tests; DEV smoke 28/28) |
| Calibration relocation × sidebar / legend | the calculated group renders no calibration marker of its own; no disagreement (S8 §9.1) |
| Navigation and reset | a reset evicts workspace caches (sync cache, timing-proof cache) and aborts in-flight exports (three S6 specs for reset/delete/unsynchronise during generation) |

**Stale-response protection map [FACT from code, EXISTING for the tests]:** ordinary retrieval — per-store generation, in-flight marks cleared per generation, abortable jobs (`table-data.js`); synchronised — mode generation, group generation, operation guard and revision (`table-sync.js`); calculation revisions — `expected_result_revision` plus the column purge on a revision change; copy — a job identity that must still be current when the write resolves, with abort (`table-clipboard.js`); export — workspace binding, abort, revision snapshot per chunk, and a backend that fails a changed result whole; reset — generation increments and cache eviction. Resource limits and all-or-nothing semantics are unchanged by any S9-0 finding.

**Assessment:** the combinations the owner listed are each covered by a targeted specification or backend test, and the three-engine runs of S7/S8 passed except the two documented WebKit timing sensitivities. **I recommend no new cross-slice test.** The one thing missing is *evidence on the final integrated candidate*, which is the release gate (K), not new tests. One cheap addition for the owner's UAT: an explicit checklist line for "copy and export while the workspace is reset" on a synchronised table with a calculated column (the pieces are tested separately; the triple combination is not a named test).

## E. Legacy Table dependency and retirement matrix [FACT]

The redesigned Table is **gated**: `wwTpPreviewEnabled()` is true only for `featureFlags.tablePage === true` or `?tablePage=1`. `config.js` currently carries only `rmsDisplay`; no deployment emits the flag (the page's own header comment says so). The legacy Table sub-view (`#viewTable`, the `wwTable*` functions, Main Sidebar entry `#mainNavTableBtn`) is **the Table users have**, and the owner's O-6 decision describes the redesign as a transitional "Table (preview)" entry "retired together with the preview entry when the standalone page replaces the legacy Table sub-view".

| Component | Location | Consumer today | Superseded by | Classification |
|---|---|---|---|---|
| Legacy Table sub-view (`#viewTable`, `wwTable*`, pagination, source select) | `frontend/index.html` | users via `#mainNavTableBtn` | the redesigned page, **not yet exposed** | **Requires migration (exposure decision, O-6) before retirement** |
| Main Sidebar "Table" entry `#mainNavTableBtn` | `frontend/index.html` | users; static/browser tests | the preview entry (hidden by default) | Retain until the O-6 exposure decision |
| `GET /sources/{id}/table` (+ `TableRowsResult`, `SourceTableOut`, `table_service.py` 316 lines, `schemas/table.py`) | backend | legacy sub-view **and Split View** (`GET .../table` with `start_time` / `end_time` / `center_time`, `WW_SPLIT_ROW_CAP`) | the redesigned endpoints do not provide `center_time` positioning or the Split View's per-event row cap | **Retain — active consumer.** Retiring needs a Split View migration (a feature, outside S9) |
| Split View table pane (`#wwSplitTablePane`, `wwSplitRenderEventTable`) | `frontend/index.html` | Split View users | none | Retain |
| `table-window`, `table-range`, `table-nearest` (S3/S4) | backend | redesigned page only | — | Part of the redesign; keep |
| Static / browser tests of the legacy view | `test_table_api.py`, `test_table_service.py`, `test_ben5k_api.py`, split-view and data-prep layout guards, `calculator`, `event-reconstruction` specs | CI (backend) | — | Retain with the component; retire together |
| Documentation (DEC-079 Canonical Table View) | `DECISIONS.md` | — | — | Superseded only when retirement is decided |

**Feature parity (verified by reading the legacy code, not by a feature-by-feature UAT):** the legacy view shows native values with the channel unit and engineering quantity in the header, `—` for missing values, 200-row pages (limit 1,000), page input, one source at a time, no PU, no CT/VT, no sync offsets (`table_service` states it never reads workspace alignment). The redesign shows a superset of the *values* semantics (exact nanosecond timestamps, many channels, virtualised full-resolution rows, synchronised tables, export, copy, calculated channels). **I found no legacy capability that the redesign lacks as a Table**, with these owner parity decisions: (1) page-based navigation vs virtual scrolling; (2) the legacy header shows the channel's engineering quantity, the redesign's header carries name, unit, recording label and marks (confirm the quantity is not required); (3) Split View's `center_time` row positioning has no redesigned equivalent.

**Recommendation [PROPOSAL]:** retire **nothing** in S9. Keep the legacy sub-view, its entry and the endpoint. Settle the exposure path (section L, D-2) and, if the redesign becomes the default, retire only the *preview entry and the legacy navigation* in a later, separately approved slice, leaving the endpoint for Split View.

## F. Consolidated technical-debt register

Classes: **1** must resolve before release; **2** requires owner risk acceptance; **3** requires environment-specific verification; **4** may remain documented technical debt; **5** deferred enhancement. "Prod" = affects production behaviour; "Test" = test reliability only. None was auto-resolved.

| # | Item | Still applies? | Prod / Test | Impact and evidence | Recommended class and disposition |
|---|---|---|---|---|---|
| 1 | Waveform legend visibility intermittent (`waveform-legend-visibility.spec.js`, a legend-width assertion after a viewport change) | yes; also on an unmodified frontend (Amendment 23) | Test | Waveform spec only; not a Table defect | **4**; record as a documented intermittent; do not silently exclude it at the gate (K) |
| 2 | WebKit selection timing sensitivities (two S7 assertions read painted state before the next frame under load; pass alone 13/13) | yes | Test | existing assertions, not behaviour | **4** (optional test hardening); real Safari behaviour is item 6 |
| 3 | Nominal-frequency Recording Details fixture-upload (control-on tests cannot upload their fixture here; the same hang occurs on the S7 baseline; the adapted Calibration-label assertion is unexecuted) | yes; IC01 also edits this specification | Test (environment) | an adapted assertion on a release feature has never run | **3**: must execute once in a working environment at the release gate; reconcile with IC01's edit |
| 4 | Browser/backend time-zone database discrepancy (a pasted and an exported timestamp can differ in wall-clock digits and offset where the databases disagree — the instant is identical) | yes | Prod (narrow) | instant parity is unconditional (9,576 checks); wall-clock parity holds only where the two databases agree; no data corruption | **2**; keep the image's tz data current; Excel behaviour is item 5 |
| 5 | Real Microsoft Excel interpretation of exported XLSX/CSV and pasted timestamps | unverified | Prod | usability/accuracy of spreadsheets the engineers open | **3** (owner UAT with Excel) → **2** if not done by release |
| 6 | Headed Safari and iOS behaviour (downloads, selection, clipboard) | unverified | Prod | headless WebKit passes; real Safari does not run here | **3** |
| 7 | Clipboard permission handling across browsers | partly covered (asynchronous-write fallback implemented, refusal text tested) | Prod | prompts differ by browser | **3** (owner checklist) |
| 8 | Screen-reader behaviour (status messages, grid, selection, copy) | unverified | Prod (accessibility) | no screen-reader run exists | **2** unless verified; **3** if the owner wants it verified |
| 9 | Timestamp-array immutability | yes — newly demonstrated (section C) | Prod (latent) | a stale timing proof or axis profile if anyone edits in place; no writer exists | **1 (recommended in S9-1)**; the owner may instead accept **A** as class **2** |
| 10 | Reverse-proxy export-ticket logging | unverified (no proxy config in the repository) | Prod (security) | the ticket sits in the URL path; valid 300 s, ≤3 redemptions, workspace-bound; the application's own access log redacts it | **3**: owner read-only check on the VPS before PROD exposure; not a blocker for a dark main integration |
| 11 | Hosted temporary-file cleanup visibility | not observable through the API | Prod (operations) | cleanup is tested locally (every failure path, start-up purge, shut-down purge) | **3** (VPS read-only look) / **4** |
| 12 | Export authentication and ticket-scope limits (capability tokens without per-user isolation; ticket URLs in browser history; open transfers may finish after invalidation; ticket lifetime, redemptions and budget have **no upper ceilings**; the storage check is not a byte-level quota) | yes — accepted (Amendment 22) | Prod (security) | acceptable while the page is dark and the DEV environment holds synthetic data; **must be revisited for PROD** | **2** now; **1 for PROD**: set explicit production values for the ticket and budget settings, and revisit when authentication governance exists |
| 13 | Historical publication confidentiality review | open (DEC-222; `[OPEN]` 172 items, three terms absent from `main`) | Governance | previously published ≠ authorised | **1** — main-integration gate (section I) |
| 14 | Historical binary-evidence provenance (51 items in the published S3 and S4 stacks) | open | Governance | screenshots are only as safe as their provenance | **1** — main-integration gate (section I) |
| 15 | **New:** the S3 axis-profile cache shares item 9's reliance and has no content tripwire | yes | Prod (latent) | section C.2 point 7 | **1**, resolved by the same S9-1 change |
| 16 | **New:** mandatory CI runs no browser test (G-3) | yes | Process | S5–S8 browser regressions would not fail CI | **4** + the release gate (K); infrastructure change not proposed |
| 17 | **New:** `TableExportLimits` docstring is superseded (Amendment 22 "routine documentation maintenance") | yes | Docs | none | **4**; fold into S9-1 if the file is touched, otherwise leave |
| 18 | **New:** local `main` is 403 commits behind `origin/main` | yes | Housekeeping | confusing, not harmful | **4** (fast-forward when convenient; not done here) |
| 19 | Deferred cosmetic refinements (`.ww-tg-sticky-top`, `#wwToolbar`, `.ww-time-group-canvas`, S7 UAT-002), S7 whole-row/column selection, permanent layout persistence, unrelated calculated-channel UI redesign | yes | Prod (cosmetic) | none functional | **5**; not release-blocking (Amendment 33); **excluded from S9** |

**Genuine release blockers found: none in the code.** Class-1 items are the S9-1 hardening (9, 15) and the two confidentiality gate items (13, 14).

## G. Performance and resource-readiness findings

Source tiers: **L** local workstation measurement; **D** DEV observation (2 vCPU VPS, one run); **P** production-capacity evidence (**none exists**; PROD currently serves only a health skeleton). All are [EXISTING]; nothing was re-measured in S9-0.

| Area | Evidence | Tier | Residual risk |
|---|---|---|---|
| Row virtualisation | fixed 22 px rows, ~39 rows drawn, scroll height capped at 8,000,000 px | L, 3 engines | scaled scrolling is the accepted design (S5c) |
| Wide tables | cells drawn bounded by the viewport (624 whatever the width, versus 11,271 for 288 columns); vertical/diagonal work 2–6× better | L | **under 300–900 px/16 ms stress scrolling, ≥80 columns has a 33–50 ms p95 frame interval against the 16.7 ms provisional objective** (recorded miss) |
| First usable table, poor network | W3 (168 columns) 0.8 s unrestricted; **3.6 s at 150 ms / 5 Mbps** vs the provisional 3.0 s objective | L (emulated) | recorded miss; owner to accept or ask for viewport-aware retrieval (a feature, not S9) |
| Variable-width geometry | S7 geometry specifications on three engines | L | none open |
| Synchronised union-index admission | defaults: 128 MiB cache, 32 MiB entry, 256 MiB transient; a 2.5 M-row group is **refused** (35 MiB retained) by design with an explainable message; estimate exact for the worst case, 1.4–2.3× conservative otherwise | L | **production sizing is a decision gate** (below) |
| Clipboard | 250,000 cells and 16 MiB of text, all-or-nothing | L | none beyond browser permission (debt 7) |
| Export admission | CSV 20 M cells, XLSX 4 M cells (ceilings exist for these two), 1 GiB storage budget, 512 MiB free-disk reserve, 4 completed files, 3,600 s generation timeout; hosted: CSV 240,000 cells 0.9 s, synchronised CSV 60,200 rows 0.9 s, XLSX 240,000 cells 5.2 s | L and D | ticket, budget and reserve settings have no upper ceilings (debt 12); **cap-sized exports were not run on DEV** |
| Export storage accounting | dynamic reservation and mid-generation refusal; not a byte-level quota | L | documented limitation |
| Timing-proof cache | 128 entries, 32 per workspace, hundreds of bytes each, weak references only; cross-recording validation 24 ms → 0.2 ms at 10⁶ samples (≈100×); export-style read 14 s → 0.26 s | L | memory over a long session bounded by construction, **not measured**; correctness precondition = section C |
| Cross-recording calculated retrieval on DEV | 0.45–0.5 s per window request, dominated by the proxy path | D | cache effect not observable through the proxy |
| Representative hosted performance | DEV smoke 28/28 on synthetic recordings | D | **no hosted run on a production-size recording** |

**Material unresolved risk:** none that blocks a *dark* main integration. For PROD exposure: (1) production resource sizing (synchronised budgets, export storage, worker/CPU count) is an explicit **owner decision gate** where evidence is insufficient; (2) one representative large-recording check on the target hosting. **Proportionate final checks (no new campaign):** at the release gate, one DEV pass with a production-size synthetic recording of the largest accepted shape — a full-resolution scroll to the end, a synchronised table near the admission limit, a cap-sized CSV and an XLSX export — recording elapsed time and process memory; compare with section G, do not optimise.

## H. Main-integration dependency and conflict-risk assessment

Identities verified against the actual repositories on 2026-12-13 [FACT]; `merge-tree` is a read-only dry run that merges nothing.

| Line | Identity | Relation to `origin/main` | Textual conflicts against the S8 tip | Semantic overlap and risk |
|---|---|---|---|---|
| **S8 / Table redesign** | `23ef665` (deployed `13445c3`) | 138 ahead, 0 behind; contains all of `main` | none (it is the baseline) | the release candidate |
| **Timestamp Display Standardisation** | merged as PR #24 (`930c782`) | already in `origin/main` | none | already integrated; Table uses its own exact-key formatting (S4 UAT-003 timezone header specification) — no overlap |
| **IC01** | `1d57d634` | 19 ahead of an older base (merge-base 44 behind `main`); **IC03 is the same commit** (one SHA) | `frontend/index.html`, project-memory documents | changes `backend/app` in two small places (`domain/vi_pair_resolution.py`: automatic pair counting; `schemas/calculated_channel.py`: a `channel_ref` field), 68 browser-test files, 19 frontend files; also edits `nf2_recording_details_nominal_frequency.spec.js`, which S8 adapted and could not execute. **No hard dependency** (S8 §8 finding reconfirmed). Risk **medium**: the calculated-channel transport schema is shared; confirm the added `channel_ref` field does not disturb the S8 column request/response models |
| **Calculated Channels UI redesign** | `aabcf66c` | 2 ahead; 104 behind | `frontend/index.html` only | the branch deletes ~620 lines from `index.html` (moves the Calculated Channels page into `calculated-channels-*.js`) while S8 adds the shared sidebar renderer's calculated group and the catalogue subscriber → semantic risk **medium**: functions the Table sidebar calls must still exist after the move |
| **Floating cards + adaptive pane height + annotation-delete fix** | head `1c6e1c13` (5 commits, owner UAT passed, unpushed) | 5 ahead of `main` | project-memory `HANDOFF.md` only (code merges cleanly) | CSS/layout of Recording Details and the Waveform; overlaps `index.html` textually but cleanly; risk **low–medium** (visual regression in the calibration row / sidebar) |
| Calibration relocation, S7 UAT-001, timing-proof cache | inside S8 | — | — | integrated and validated together only through targeted sets (S8 §9.5) |
| Other lines (RMS, PU, NF, HCG) | merged into `main` per CURRENT_STATE | in `main` | — | in the baseline already |

**Textual vs semantic:** the only code files with textual conflicts are `frontend/index.html` (IC01, Calculated Channels UI) and docs. Semantic conflicts are of three kinds: (1) the calculated-channel schema (IC01), (2) the relocation of functions out of `index.html` (Calculated Channels UI), (3) visual layout of shared sidebar and Recording Details (floating cards, calibration relocation).

**Recommended integration sequence [PROPOSAL]:** (1) S8 + S9-1 (the candidate that already contains `main`); (2) floating cards and the annotation fix next (UAT-passed, small, textually clean in code; resolve the docs conflict by keeping both records); (3) IC01/IC03 and the Calculated Channels UI redesign as **separate, later** integrations, each with its own reconciliation of `index.html` and the nominal-frequency specification, because neither is required by the Table; (4) one release-level validation on the final coherent candidate (K). **A merge to `main` triggers an automatic DEV deployment after a green CI run** (section J) — no integration step should be taken before the owner's explicit approval; this assessment merged nothing.

## I. Historical confidentiality and publication-readiness assessment (DEC-222)

[EXISTING] unless marked; no term, identifier or path is reproduced here.

| Category | State |
|---|---|
| Previously published content | the S3–S8 UAT branches on the remote carry the sanitised lineage; the S7 history was sanitised (13 pre-sanitisation commits are not reachable); S8's publication scan was clean (33/34 commits, 922 private terms, 10 generic rules, no findings, no binary files) |
| Authorised public content | synthetic or anonymised evidence per DEC-222; 26 recording-derived files withheld in S0–S3 |
| False positives | 13 of 16 raw-scan terms are short common words already throughout `main` |
| Unresolved historical exposure | **`[OPEN]`**: three terms absent from `main` (two project/governance labels, one slice-range label in a commit message) in already-published UAT branches; **51 binary items** in the published S3 and S4 stacks (provenance reviewed earlier, not closed); the already-published occurrences of any real identifier. "Previously published does not mean authorised." |
| Newly introduced material | none found: S9-0 adds documentation only (scanned at publication, section N); S8's push set introduced none |

**Required before main integration (owner decisions, section L, D-5):** (a) the owner's review of the deny-list's generic-word terms (noise only); (b) the owner's review of the three non-`main` terms; (c) a **provenance table for the 51 binary items** (path, introducing commit, generator or data source, whether synthetic) so the owner can accept or order removal — a table is a proportionate artifact, a history rewrite is not proposed; (d) a fresh scan of the actual `origin/main..<candidate>` range with the private list, classified against the remote refs (the method of PUBLICATION_CONFIDENTIALITY §7). No published history is rewritten without the owner's explicit authorisation; no published branch is deleted.

## J. Deployment and rollback readiness

* **Workflows [FACT]:** `ci.yml` (every push and pull request; backend `pytest` plus Compose validation; **no browser tests**); `deploy.yml` (manual `workflow_dispatch`, `target` `dev` or `prod`, any ref); `deploy-dev.yml` (**automatic, DEV-only, after a successful CI run on `main`**, deploying the exact CI-validated SHA; it contains no path to PROD). PROD is reachable only through the manual workflow (DEC-036). DEV and PROD are separate GitHub environments with separate paths and target-qualified image tags.
* **State of PROD [EXISTING]:** PROD currently serves only the `/health` skeleton (last PROD deploy on `main` @ `947b72b`); any PROD release of the Table is the first production release of the application's analysis features. Not re-verified live in S9-0.
* **Current DEV:** the S8 candidate `13445c3` (smoke 28/28; owner UAT pending). The DEV deployment replaces the in-memory workspace state (ephemeral state is cleared on every deployment, so a rollback also clears it; users re-upload).
* **Rollback references [FACT]:** all UAT branches exist unchanged on the remote (S3 `80f0f28` … S7 `09e1967`, S8 `13445c3`). Current S8 rollback: dispatch *Deploy Powerwave* `target=dev` with ref `uat/dev-table-s7-20261212`. **Preserve every earlier UAT reference** (S3–S7); none is to be deleted.
* **Strategy for a future S9 candidate [PROPOSAL]:** publish it first on a dedicated `uat/dev-table-s9-*` branch (as S3–S8), with the deployed S8 branch as the rollback reference; a main-integration candidate then rolls back by manual dispatch of the last accepted UAT ref (not by reverting `main`, which would also trigger an automatic deployment). Because merging to `main` auto-deploys DEV, treat the merge itself as a deployment and get the owner's go beforehand. The release is *dark* (flag closed), so a rollback is not user-visible except for the unrelated lines in the integration set.
* **Application/configuration compatibility:** no new endpoint, service, dependency or setting is proposed by S9-0; S9-1 adds no configuration. Existing Table settings (`TABLE_SYNC_*`, `TABLE_EXPORT_*`) default safely; the `tablePage` flag is read from the build's `config.js`.
* **Outstanding verification the owner must run (I have no VPS access and modified nothing):** whether the reverse proxy logs the export-ticket URL path (read-only check of its configuration); whether temporary export files are cleaned on the host; production values for the ticket and budget settings; production sizing (section G). No VPS, proxy, workflow or deployment configuration was inspected or changed.

## K. Proposed final regression strategy (DEC-221 Amendment 16)

1. **Per approved S9 correction:** targeted tests only (section C.5 for the immutability change). No comprehensive run.
2. **After branch reconciliation (each integration step):** focused integration tests chosen by overlap — the specifications of every file the step touches (`index.html`: sidebar, calibration, Recording Details, calculated-channel and Table specs), the static frontend guards (81 files, ~2,400 tests, minutes), and the schema suites for IC01.
3. **One comprehensive release-level validation on the final coherent candidate, identified by its exact commit and production trees:** (a) the **full backend suite once** (S8's CI failure on exact-inventory guards outside its targeted subset is the evidence this run is required); (b) the full Table browser suite plus the calibration, Recording Info, Waveform calibration-icon and Split View specifications on **Chromium, Firefox and WebKit**, run one engine at a time (the three engines are not run in parallel in this environment); (c) the nominal-frequency Recording Details specification in an environment that can upload its fixture (debt 3). CI (mandatory) runs on the same commit.
4. **DEV smoke + owner UAT** on the candidate branch: the existing 28-check smoke extended with the section G final checks, and the S8 owner checklist.
5. **Attribution.** Every result is recorded against `HEAD` SHA, `backend/app` and `frontend` tree hashes, engine and Node/Python versions, and the command; a result is valid only for the tree it was produced on; any later production change invalidates it for the changed files' neighbours and the gate is re-run only for the affected set unless the change touches `index.html` shared renderers (then the focused set is re-run, not the comprehensive one).
6. **Failure classification (no silent exclusion):** *genuine regression* (reproduces on the candidate, not on the baseline, assertion matches a behaviour change) → fix, re-run the affected set; *test defect* (the assertion is wrong or timing-sensitive; reproduces alone on the baseline) → documented and fixed or retired with the owner informed; *environmental* (fixture upload hang, proxy/TLS, port in use) → re-run in a clean environment; *documented intermittent* (only the Waveform legend visibility and the two WebKit selection assertions) → passes on isolated re-run, the first failure is **still reported** with the re-run result.
7. **Acceptance criteria:** backend 0 failed (skips unchanged from the baseline count); browser 0 unexplained failures per engine; every documented intermittent re-run isolated and green; CI green on the exact commit; DEV smoke green; static guards green. **Escalation:** any genuine regression, any failure of a Table, calculated-channel, export or synchronisation specification that is not a documented intermittent, or any new unexplained intermittent stops the gate and returns to the owner with the evidence.

## L. Consolidated owner decisions required

| Id | Decision | Mode | Recommendation |
|---|---|---|---|
| D-1 | Timestamp immutability: **B + E** (freeze at the two registrations; both caches refuse a writable owner), the freeze variant (time owner only vs every column's owner), or accept **A** | ANALYSIS | approve B+E, time-owner variant, S3 profile cache included (section C.4) |
| D-2 | **Exposure of the redesigned Table:** (a) integrate dark (flag closed) and keep the legacy as is; (b) open the flag by default on DEV only through `config.js`; (c) make the redesign the Table, retire the preview entry and the legacy navigation (endpoint stays for Split View) | COMPARISON / UAT | (a) for the main integration, (c) only as a later, separately authorised slice after owner UAT; O-6 stands until then |
| D-3 | Legacy retirement policy: retire nothing in S9; decide whether Split View migrates off `GET /sources/{id}/table` (feature work) and the three parity points of section E | DEFER | defer past S9 |
| D-4 | Integration order and which lines join the release candidate (IC01/IC03, the Calculated Channels UI redesign, floating cards, annotation fix) | COMPARISON | sequence of section H; floating cards next, IC01 and the UI redesign separately |
| D-5 | Confidentiality gate: review of the three non-`main` terms and the deny-list's noise terms; the 51-item binary provenance table; confirm that previously published, scanned-clean material needs no rewrite | ANALYSIS | provenance table and a fresh `origin/main..candidate` scan; no history rewrite |
| D-6 | PROD readiness gates: production values for ticket and budget settings; production sizing; the VPS read-only checks (proxy ticket logging, temp-file cleanup) | ANALYSIS | gate PROD exposure on them; not the dark main integration |
| D-7 | Risk acceptance or verification for: real Excel, headed Safari/iOS, clipboard permission prompts, screen reader, the time-zone database skew, the measurement-side awareness (G-2) | UAT | owner checklist during S8/S9 UAT; unverified items recorded as accepted risks if not run |
| D-8 | The release-validation gate of section K, its acceptance criteria and escalation rules | ANALYSIS | approve as written |
| D-9 | Acknowledge that **a merge to `main` auto-deploys DEV** and approve rollback by manual dispatch of the last accepted UAT ref | ANALYSIS | approve |
| D-10 | Recorded intermittents (Waveform legend visibility, two WebKit selection assertions): schedule hardening or keep as documented debt | DEFER | keep as documented debt |

## M. Recommended S9 implementation sequence and acceptance criteria

The provisional S9-1 … S9-4 organisation is refined to fewer gates [PROPOSAL]:

| Slice | Content | Acceptance |
|---|---|---|
| **S9-1 Engineering integrity hardening** | the approved immutability change (C.4) with its targeted tests; nothing else (no CSS, no refactoring, no dependency) | section C.5 green; the two cache files and the S8 runtime audit unchanged; no behaviour change measured; production diff ≈ 20 lines + tests |
| **S9-2 Integration candidate** | merge the accepted S8 UAT corrections; reconcile, one line at a time and in the owner's chosen order, the lines of D-4; apply the D-2 outcome (for (a): no code change); produce the 51-item provenance table and the confidentiality scan record | per integration step: focused tests of section K.2; `index.html` reconciliation reviewed by reading, as S8 did; DEC-222 scan clean for the range |
| **S9-3 Release-level validation** | the single comprehensive gate of section K on the exact candidate, CI, DEV smoke and owner UAT on a `uat/dev-table-s9-*` branch | section K.7 |
| **S9-4 Main integration** | an owner-authorised action rather than development: the pull request, CI, the automatic DEV deployment, post-deployment smoke, record | owner approval of D-5 and D-9 first; smoke green; closure documentation |

Genuine release blockers at S9-0: **none in the code**; gates: D-2, D-5, the `index.html` reconciliation and the K gate.

## N. Exact local documentation commit identities

* S9 branch `feature/table-s9-final-hardening`, baseline `23ef665` (S8 deployment-record documentation commit), parent of the S8 production candidate `13445c3`.
* The commit that adds this record, `CURRENT_STATE`, `HANDOFF` and `DEC-221 Amendment 34` is the next commit on the S9 branch; its identifier is reported in the completion message (a commit cannot contain its own hash). Not pushed.
* Temporary references `refs/s9-assess/ic01`, `calcui` and `floating` (read-only dry runs) were deleted from the repository; the probes ran outside the repository from a scratch directory and left nothing in it.
* DEC-222 scan of `origin/uat/dev-table-s8-20261212..HEAD` (the unpushed S8 documentation commit plus the S9-0 commit; 922 private terms, 10 generic rules; no binary file): **no findings** against the published S8 baseline. Against `origin/main` the same range reports the one governance-label term that section I already lists as absent from `main` and present only in the published UAT branches (it also occurs in the unpushed S8 deployment record); no newly introduced term.
* Evidence produced for this record outside the repository (not committed): the pandas/NumPy ownership probes and the freeze-probe plugin; their results are stated in section C.2.

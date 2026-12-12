# Table Page Redesign — S8-0 readiness and engineering assessment: calculated channels in the Table (2026-12-12)

**Status: ASSESSMENT ONLY. No production code, test or configuration was changed. No S8 implementation is authorised until the owner approves the design decisions in §L.** Authority: the owner's S8-0 instruction of 2026-12-12 (assessment in parallel with the S7 final validation). Governing prior decisions, **not reopened here**: [DEC-221 D7](DECISIONS.md) (calculated channels are in scope: shared catalogue, full-resolution values, valid timestamps, association with the **reference recording**, channel-level provenance in a subtle header tooltip, no change to calculation engines or policies), D8 (naming), D9 (missing / zero / invalid), the S5 exact-key principle (Amendments 8–9) and DEC-221 Amendment 16 (risk-based validation).

Labels: **[FACT]** read in the code of the baseline below; **[PROPOSAL]** a design for owner decision; **[RISK]**; **[OPEN]** not established.

## A. Verified baseline and isolation

| Item | Value |
|---|---|
| Branch / worktree | `feature/table-s8-calculated-channels` — the `oruxa-powerwave-table-s8` worktree (a sibling of the main checkout) |
| Assessment baseline | the **sanitised** S7 tip `3ef2932d7b2214715089a811a37620355aeaa971` (S7-1 to S7-5, the accepted S6 UAT-004 correction, the Loading-race correction, the S7 closure records). The assessment itself was first made on the pre-sanitisation candidate `096cdef`; after the owner's closure instruction the S8 commit was **rebased onto the sanitised tip** (the only conflicts were the documentation anchors, both amendments kept), so the unsanitised ancestry is no longer in this branch |
| Ancestry | descends from the published S6 UAT candidate `3bd5ab0` through the sanitised S7 line; **it does not contain `bf15096`** (the S7-0 commit that carried a workstation path); the DEC-222 rescan of `origin/uat/dev-table-s6-uat-20261212..HEAD` for the S7 line is clean |
| Production trees (the baseline, unchanged by S8-0) | `backend/app` `862b0c010d63f185ba88b83acd4044db009972a0`, whole `backend` `2c36c8045bc800601b459991e29daabffe3e52ac`, `frontend` `cd5b8e7041aae009435f82957df0011e06f2876a` |
| Not included | any uncommitted S7 change; IC01 / IC03 / `feature/calculated-channels-ui-redesign` (separate, unmerged lines) |
| Isolation | the S7 worktree was not modified for S8; `main`, PROD, the UAT branches and every unrelated worktree untouched; nothing pushed |

Reconciliation with the final accepted S7 baseline is a merge of that baseline into this branch before any production work (S7 changes `table-grid.js`, `table-data.js`, `table-column*.js`, `table-clipboard.js`; S8 will touch the same files in other regions).

## B. The existing calculated-channel architecture [FACT]

**Ownership.** Backend: `app/domain/calculated_channel.py` (the pure model and evaluators), `app/services/calculated_channel_service.py` (creation, validation, eligibility, per-unit, extraction), `calculated_channel_registry.py` (in memory, per workspace), `calculated_timing_service.py` (the shared timing gate), `calculated_channel_staleness.py` (NF-3E), `api/v1/calculated_channels.py`. Frontend: the mirror `ww.calculatedChannels` fed by `GET /calculated-channels`, published through the shared signal catalogue as `calculated:<id>` (`wwSignalFromCalculatedChannel`), with the Calculated Channels page, the Waveform sidebar's collapsible "Calculated Channels" group (sub-grouped by engineering type) and the list / provenance badges.

**Lifecycle.** A calculated channel is **eagerly evaluated at creation and immutable** (no edit-in-place: a changed definition is a *new* channel); its full-resolution `time` and `values` arrays are kept in the registry; the id is stable; the name is unique per workspace (`DuplicateCalculatedChannelNameError`) but identity is the id (`ChannelRef`, never a name). Deleting is **refused** while another calculated channel depends on it. Removing a recording removes (by a flat filter on `reference_source_id`) every calculated channel grounded on it, transitively; removing a *non-reference* input recording leaves the channel defined but reported `timing_status = "incompatible"`.

**Supported operations (inventory) [FACT]:**

| Family | Operations | Inputs | Output unit |
|---|---|---|---|
| Pointwise | `reverse_polarity`, `absolute_value`, `multiply_constant` | 1 channel (+ scalar) | the input's |
| Pointwise multi-input | `addition`, `subtraction`; and **`line_to_line_voltage`** (DEC-115 / DEC-118: its own operation and service, `line_to_line_voltage_service`, an instantaneous difference of two phase voltages of one engineering context, created as a set of three with `voltage_representation` / `phase_member` metadata) | ≥ 2, unit-compatible; exactly 2 for L-L | the first input's |
| Windowed, trailing | `rms` (one cycle, true RMS; `nominal_frequency_hz` parameter, recording-following or explicit) | 1 | the input's |
| Windowed, trailing | `active_power`, `reactive_power`, `apparent_power` (DEC-202; sliding fundamental phasors) | 2: voltage, current | fixed `MW` / `Mvar` / `MVA` |
| Windowed, trailing | the three-phase power trio (DEC-208) | 6: V1, I1, V2, I2, V3, I3 | fixed `MW` / `Mvar` / `MVA` |
| Windowed, centred | `rocof` (DEC-190; rolling frequency difference or linear regression, windows 100–2000 ms) | 1 frequency channel | `Hz/s` |

**Per-channel metadata served** (`CalculatedChannelOut`): id, name, unit, operation, inputs, parameters, dependency ids, `reference_source_id`, `sample_count`, `created_at`, `engineering_type`, `waveform_form`, the null policy and estimation fields, the line-to-line fields, **`timing_status` / `timing_error` / `timing_source_ids` / `timing_fingerprint`** (live, from the timing gate), **`calibration_provenance_status` / `_reason`**, and the **NF-3E frequency staleness**. A channel carries **no per-sample validity or estimation mask**.

## C. Timestamp and sample-axis matrix [FACT]

**The decisive finding: every family keeps the input sample axis.** Every evaluator returns an array of the **same length** as `time`, and the stored `time` is the first input's `time` array itself (`time=first.time`, `reference_source_id=first.reference_source_id`). There is **no reduced, independently generated or resampled axis** in any family, and **no interpolation or alignment is done by any family to put inputs on a common axis** — a multi-input calculation is accepted only if the inputs' sample instants are *proved* identical (`timebases_aligned`: same `reference_source_id`, or different recordings with the same shape whose absolute instants agree within **300 ns**, never otherwise), and nothing is cropped, shifted or resampled to make a pair fit.

| Family | Time reference of the value at row *i* | Unavailable (NaN) samples | Engine-internal interpolation |
|---|---|---|---|
| Pointwise (reverse, abs, multiply, add, subtract, line-to-line voltage) | the sample's own instant | where an input is null (policy-dependent) | none |
| RMS | **window end**: `(tᵢ − 1/f, tᵢ]`; time-based, not a fixed count | the **first cycle** (warm-up) and any window containing a non-finite sample | none |
| Power (1-φ, 3-φ) | **window end**, trailing one-cycle phasors | the first cycle; wherever any phasor is unavailable (NaN propagates, no partial sum) | none |
| ROCOF | **window centre**: `[tᵢ − T/2, tᵢ + T/2]` | **both edges** (T/2 each) and across gaps (> 10 × median interval), duplicate or decreasing timestamps, non-finite samples | the *frequency-difference* method linearly interpolates the **two window-edge frequencies** inside one continuous run; the regression method does not |

Null handling is each channel's own declared policy (`propagate_null`, `treat_null_as_zero`, `estimate_missing_data` with `hold_last` / `linear` / `local_mean` / `nearest` and a maximum gap, `require_manual_value`). **Distinguish:** (1) the *calculation engine's* own opt-in estimation of **input** nulls and ROCOF's edge interpolation — existing, owner-approved, channel-level, recorded in the channel's parameters; and (2) any alignment the *Table* might add — **none is proposed**. No Table-level interpolation, resampling, nearest substitution, forward fill or zero fill is needed or proposed, because the axis already is the reference recording's own native axis.

**Canonical timing for the Table [FACT]:** the Table's keys are `round(elapsed_s × 1e9)` of the recording's `time` plus the recording's origin (`table_data_service`). Because the calculated channel's `time` *is* the reference recording's `time` array, **its row *i* is exactly row *i* of the reference recording's table** and its timestamp is exactly that row's canonical key — absolute, time-of-day and elapsed-only bases all follow the recording's own basis (S3 `_time_origin`). No new timing metadata is required. **Limitations [RISK]:** (a) the existing exactness ceiling (keys below 2⁵³ ns, about 104 days) applies unchanged; (b) for a calculation whose inputs come from two recordings aligned within 300 ns, the value is shown at the **reference** recording's key; the other recording's own native key for that sample can differ by up to 300 ns — an existing, documented tolerance (DEC-202 Amendment 1), not a new one, but it means such a column is exact against the reference recording only.

## D. Independent Table ownership [PROPOSAL]

[FACT] The page-local selection already assigns a calculated column to `signal.referenceSourceId` (`table-selection.js`: "a calculated channel's table is the recording it is grounded on"), so structurally a calculated column already belongs to the table of its reference recording; only retrieval is missing ("Unavailable"). D7 already decides this association.

| Case | Where it appears | Basis |
|---|---|---|
| One native channel (reverse, abs, multiply, RMS, ROCOF) | the reference recording's table | same `time` array |
| Several channels of one recording (add, subtract, power, L-L) | the same recording's table | same recording |
| Channels of **different recordings** | the table of the **first input's** recording (its `reference_source_id`) | the only recording whose axis is exactly the stored one; the others only prove alignment within 300 ns |
| Calculated from calculated | the table of the *root* reference recording (inherited transitively) | `reference_source_id` is inherited |
| A different output axis | **cannot occur**: no family produces one | §C |

**Alternatives** if the owner finds the reference rule insufficient (for the cross-recording case only): (1) **[recommended] keep the reference-recording rule**, and make the origin visible (a "from STN_B" note on the sidebar row and in the header tooltip); (2) a separate **logical "calculated" table per reference recording**, a second table beside the recording's own, with the same row axis (more structure, duplicated rows, no benefit: the axes are identical); (3) show the column in **every** participating recording's table (duplicates cells and identities, and contradicts "one column, one place"). No calculated channel is assigned to a recording arbitrarily under (1): the assignment is the existing, stored `reference_source_id`.

## E. Synchronised-table integration [FACT / PROPOSAL]

[FACT] The S5 union index (`UnionIndex`, the O3 index) is built **only from the participants' native time axes** (exact integer keys, no tolerance); a column is gathered by `_sync_column(…, samples, native)` where `samples = frame[column.name].to_numpy()` and `native` is the participant's row index per union row. A calculated channel's `values` has exactly the participant's frame length, so **the same gather works on `calc.values`** with no change to the index. A calculated channel therefore introduces **no additional logical time axis** and **no new union**; the existing authoritative Time Group, eligibility gates (timing and integrity), tokens (membership, participants, timing, revision) and the resource admission (rows, participants, estimates) apply unchanged, because they depend on participants and their axes, not on columns.

What would change [PROPOSAL; **material, needs approval**]: (1) `SyncColumnRequest` / the S3 `TableSignalRequest` gain an **additive** kind-`calculated` identity carrying the **calculated channel id** (names are not a safe key); (2) a column is admitted only if its `reference_source_id` is a **declared participant** (otherwise `table_group_participant_invalid`, existing error); (3) the S5 definition "a participant is a recording with at least one active **raw** channel" (`table-sync.js`) must become "at least one active retrievable channel" — otherwise a recording whose only active columns are calculated cannot take part in Synchronise; this is a change to an accepted S5 rule; (4) the group revision needs no new token for timing (inactive input recordings are already in the *timing* token) but each calculated column carries its own **result revision** (§G) so a changed result is never merged into a prepared revision; (5) every existing refusal (coverage, anchor provenance, time-of-day, resource limits) stays as is. The union index is **reused without extension**.

## F. Engineering values, measurement reference and validity [FACT]

* **Representation to consume:** the stored `values` in the channel's own `unit` — **native engineering values**. Per-unit exists only as a per-request transform (`unit_mode`, `apply_per_unit_to_array`) and is never applied unless asked; the Table consumes the default (engineering) path and never PU.
* **Conversion semantics:** the engine applies **no CT/VT or primary/secondary conversion** to a calculated value. Add/subtract/RMS carry the inputs' unit; power converts only the *unit prefix* to SI (kV→V, kA→A) and divides by 10⁶ to MW/Mvar/MVA. A calculated value therefore inherits the electrical side its inputs were recorded on; the channel stores no side of its own (side authority is consulted only for PU). **[OPEN]** whether the existing creation guards stop a power channel built from *secondary-side* inputs being labelled MW; not examined here (an existing-engine question, outside S8).
* **Validity and eligibility already enforced at read:** `get_calculated_result` re-validates the timebase of **every** transitive input on every access (an incompatible session timing makes the result unavailable, `timing_status = "incompatible"`); the calibration guard raises `InvalidCalibrationAuthorityError` for an **Invalid** leaf and allows **Unverified** (exploratory, `calibration_provenance_status = "exploratory_unverified"`); a **stale** (NF-3E) channel stays viewable ("historical inspection") but is refused as an input to new calculations. These are **result-level** states and must reach the Table as such.
* **Recording-level versus result-level:** an *inherent* recording limitation (for example the legacy BEN5K calibration status, under the separate investigation) stays on the recording; a *calculated-result* warning (window warm-up, null policy / estimation, frequency basis and staleness, exploratory calibration provenance, incompatible timing) belongs to the result. S8 must not move either into the other.
* **Missing / zero / non-finite:** calculated NaN is `nan` (D9 `invalid` state, exactly the S3 state names); `treat_null_as_zero` produces real zeros indistinguishable from measured ones (only the channel policy says so); there is **no** native "missing sample" inside a calculated channel on an independent table (the axis is the recording's own), and in a synchronised table a union row where the reference recording has no sample is the existing `missing`.

## G. Retrieval and caching [PROPOSAL; the simplest maintainable architecture]

**Reuse the S3 and S5 window endpoints additively; add nothing else.**

1. **Request:** a column entry `{ kind: "calculated", calculated_channel_id, name }` (the S3 body `channels[]` and the S5 body `columns[]`; the name is informational). No new endpoint, service, cache or dependency.
2. **Backend gather:** resolve through `get_calculated_result` (the timing gate; a per-request memo so a batch of columns validates each channel once), apply the existing calibration guard and `reference_source_id == this recording` (independent) or `∈ participants` (synchronised); slice `channel.values[offset : offset + limit]` (S3) or gather by `native` index (S5, `_sync_column` unchanged); states `nan` / `pos_inf` / `neg_inf` via the S3 `_column_data`. **Bounded by the existing limits** (≤ 2,000 rows, ≤ 256 columns, ≤ 250,000 cells per request) — these are slice reads of arrays already in memory, **no recalculation**, so scrolling, resizing, reordering or selecting never recomputes anything.
3. **Revision:** each calculated column in a response carries its **result revision** = `id` + `created_at` + the channel's `timing_fingerprint` (all transitive input recordings' timing). The frontend data layer already purges a store on a timing change; it additionally keeps `result revision` per calculated column and **purges that column's chunks** when the catalogue's `revision` (`id@created_at@time:…`, existing `wwSignalCatalogueIsCurrent`) differs from the revision the chunk was fetched under. A response whose revision differs from the request's is refused (the S5 `expected_group_revision` pattern, extended per column).
4. **Unavailable, pending, failed:** a calculated column that cannot be read (timing incompatible, invalid calibration, channel gone) is returned as a **per-column `unavailable` entry with a reason code** rather than failing the whole window (so native columns keep loading); the grid shows the existing "Unavailable" cell with the reason in the header tooltip; export and copy refuse a selection that includes one (all-or-nothing, §H).
5. **Cache authority:** the registry arrays *are* the cache (immutable, in memory); the frontend S3 cache budget (cells) applies unchanged. No second cache.
6. **Cost [RISK, to be measured in S8-1]:** the per-request timing gate is O(1) for same-recording chains but a different-recording calculation re-runs `allclose` over N samples per request (milliseconds for 10⁶ samples); mitigated by validating once per request per channel (memo) and, if measured necessary, by memoising on `timing_fingerprint`. No new infrastructure.

## H. S6 export and S7 interaction compatibility

**Export [PROPOSAL].** `table_export_service._sanitise_columns` raises `TableExportUnsupportedColumnError` for any calculated column; the export reads values through the **same** `fetch_table_window` / `fetch_window`, so once §G exists the restriction can be removed with no second reader. Required: (1) `ExportColumnSpec` carries the calculated channel id; (2) headers stay `name (unit) — recording label` (the label of the **reference** recording; **owner decision** whether a calculated column also carries a marker such as the operation); (3) the **snapshot** keeps the result arrays by reference (they are immutable) and records each calculated column's result revision, so a deletion or a timing change while generating cannot mix revisions — a revision change fails the export whole, as S6 already does for a time-reference or group revision; (4) the XLSX *Export information* sheet gains, **for calculated columns only**, the operation, inputs (by name and recording), parameters (window, frequency and its basis), the null policy and estimation settings, the calibration provenance and the NF-3E staleness — recommended, because the value alone cannot say what it is; the CSV stays headers-and-rows only; (5) lifecycle, limits, ticket security, storage budget and resource admission **unchanged**; the export snapshot's immutability is the S6 mechanism.

**S7 interactions [FACT/PROPOSAL].** Width, order, selection, auto-fit, reorder and copy are keyed by the catalogue key (`calculated:<id>` is a valid key) and read `wwTpGridLogicalColumns`; **no calculated-specific interaction is needed.** Changes: `wwTpClipBody` and `wwTpDataBody` send the calculated id for such a column; `wwTpGridSetColumns` `available` becomes true when the channel is retrievable; the clipboard's **all-or-nothing** rule extends: a selection containing an *unavailable* calculated column is refused (today the placeholder text `Unavailable` is copied for a not-yet-supported column; after S8 it must not be copied for an unavailable result); auto-fit uses cached values as for raw columns; the copy header uses the same label rule; canonical timestamps are the recording's. Existing clipboard limits unchanged.

## I. Sidebar and Table presentation [PROPOSAL; conceptual]

[FACT] The Table sidebar renders the **recordings hierarchy** with the shared renderer in a Table context (kinds `analog` / `digital`); calculated channels are not listed in it. The Waveform's own pattern is a collapsible "Calculated Channels" group, sub-grouped by engineering type, with a provenance badge and a stale-frequency badge in the Calculated Channels list.

**Option A — [recommended] calculated channels inside the reference recording's node** (matches D7 and the selection model; no second hierarchy):

```
▾ STN_A · 06 Mar 10:05
  ▾ Voltage
      V1  (kV)               ☐ Show / ☑ in table
      V2  (kV)
  ▾ Calculated                      ← a sub-group of THIS recording; hidden when empty
      RMS V1  (kV)   ƒ              ← ƒ marks a calculated channel (the existing mark)
      P 3-φ  (MW)    ƒ  from STN_B  ← a channel grounded here from inputs of another recording
```

**Option B — a separate top-level "Calculated Channels" section** (the Waveform's structure; rows carry the reference recording as a label). Less change to the shared renderer, but it separates a column from the table it lands in and repeats a recording label per row.

**Option C — A plus search and a "Show all / Hide all" per calculated sub-group** (the existing group-button convention). A and C are compatible; B conflicts with D7's association.

**Presentation of results.** Column header: the same name/unit/recording layout as a raw column, with a small `ƒ` mark after the name (same icon family as the sidebar) and a **subtle tooltip** (D7) carrying: the operation and inputs, the window semantics (e.g. "one-cycle trailing RMS; the first cycle is blank"), the null policy ("may contain estimated / zero-filled samples"), the frequency and its basis, "frequency changed since calculation" when stale, the calibration provenance ("exploratory: uses inputs with unverified calibration") — **no permanent badges**, no repeated per-column banners. A result that is unavailable shows `Unavailable` cells and the reason in the tooltip and the sidebar row. No second calculated-channel management interface: creating, deleting and defining stay on the Calculated Channels page; the Table only activates and shows.

## J. State lifecycle and invalidation [PROPOSAL; the existing authorities]

| Event | What exists today | Table behaviour |
|---|---|---|
| Created | catalogue `added` | appears in its recording's sidebar node; never auto-activated |
| Edited | **not possible** (immutable; a new channel is created) | n/a — the owner's "definition edited" case does not exist |
| Deleted | catalogue `removed` (refused while dependents exist) | its column leaves the table; selection, widths and order drop it (S7 rules); an export in flight keeps its snapshot |
| Input **channel** removed | channels are removed only with their recording | — |
| **Reference** recording removed | the channel is deleted by cascade | column and table go (existing `removed` path) |
| **Non-reference** input recording removed | the channel stays, `timing_status = "incompatible"` | the column becomes **Unavailable** with the reason; never stale values |
| CT/VT ratio, measurement reference, PU base changed | stored engineering values unchanged | **no invalidation** (engineering values only); PU is not shown |
| Timestamp / time-reference correction on an input recording | `timing_fingerprint` changes; alignment may break | the column's chunks are purged (result-revision mismatch) and refetched; if alignment is lost the column is Unavailable |
| Nominal frequency changed (NF-3E) | values not recomputed; channel marked **stale** | values stay (historical inspection); the header tooltip says so; **not** a data invalidation |
| Dependent calculated channel changes | immutable ⇒ a new channel | n/a |
| "Recalculated" | there is no recalculation | n/a |
| Synchronise on/off | S5 | a calculated column follows its reference recording into the group and back |
| Export / copy in progress | S6 snapshot / S7 all-or-nothing | a result-revision change or unavailability fails the operation whole; nothing partial |
| Workspace reset | catalogue `reset` | cleared with everything else |

The revision authority is the **catalogue `revision`** (`id@created_at@time:<fingerprint>`) on the frontend and the **result revision** on the wire (§G); no new authority.

## K. Material architectural and engineering risks

1. **R1 — API extension.** Additive `calculated` request kind with the channel id on two existing endpoints and the export request: needs approval (the instruction forbids a *new* API in S8-0, not an extension at design stage).
2. **R2 — S5 participant rule.** "At least one raw channel" → "at least one retrievable channel" changes accepted S5 behaviour (E-3).
3. **R3 — 300 ns tolerance.** A two-recording calculation is exact on the reference recording's keys only (C).
4. **R4 — Provenance is channel-level.** No per-sample estimated / zero-filled mask exists; the tooltip can only say "may contain" (D7, accepted).
5. **R5 — Timing-gate cost** for large different-recording chains (G.6); measure first.
6. **R6 — Existing engine questions outside S8:** side labelling of power from secondary inputs (F); the legacy BEN5K calibration lifecycle (separate investigation).
7. **R7 — IC01 / IC03 / `calculated-channels-ui-redesign`** are unmerged, separate lines that rebuild the Calculated Channels page (`calculated-channels-*.js`); S8 touches only the shared catalogue and the Table, but the catalogue lives in `index.html`, which IC01 also edits: reconcile before integration (O-12 of the Table specification already records this sequencing).
8. **R8 — Pre-existing S3 data-layer race** (a table can stay "Loading…" after an aborted request) will also apply to calculated columns; not fixed here.
9. **R9 — Exactness ceiling** (keys below 2⁵³ ns) unchanged.

## L. Owner decisions required before implementation

| # | Decision | Recommendation |
|---|---|---|
| S8-O1 | Confirm ownership: a calculated column lives in its **reference recording's** table (cross-recording: the first input's recording), with an origin note | confirm (D) |
| S8-O2 | Sidebar placement: Option A / B / C (I) | A + C |
| S8-O3 | Approve the **additive** `calculated` kind (with `calculated_channel_id`) on the S3 and S5 window requests and the S6 export request; per-column `unavailable` and result revision in the responses (G) | approve |
| S8-O4 | Synchronise: a participant = a recording with ≥ 1 active retrievable (raw **or calculated**) channel (E) | approve |
| S8-O5 | An *unavailable* or *incompatible* calculated column: displayed `Unavailable` with the reason; **export and copy refuse** the whole operation; a **stale** (NF) result stays shown and exportable with a note | approve |
| S8-O6 | Export: remove the calculated-column restriction; header = `name (unit) — reference recording`; the XLSX information sheet lists the calculated definitions and validity flags (H) | approve; decide whether the operation marks the header |
| S8-O7 | Provenance in the header **tooltip only** (D7), no badges | confirm |
| S8-O8 | Accept the 300 ns cross-recording tolerance as documented (C) | accept |
| S8-O9 | Accept the existing exactness ceiling and the per-column revision purge rule (G.3) | accept |
| S8-O10 | Sequencing against IC01 / IC03 (R7) | reconcile after S8-1, before UAT |

## M. Proposed slices and targeted acceptance (DEC-221 Amendment 16: no comprehensive regression)

* **S8-1 backend retrieval (independent table).** Additive calculated kind on `table-window`; gate, calibration guard, per-column unavailable and result revision. *Tests:* for each family (reverse, abs, multiply, add/subtract, line-to-line, RMS, 1-φ and 3-φ power, ROCOF, a chain) the returned slice equals the registry array slice and the engine's own result computed independently (synthetic sines, closed-form RMS / power); NaN warm-up rows are `nan`; timestamps equal the recording's keys; limits; an unavailable channel does not fail native columns; the gate is not bypassed; a timing change changes the revision; nothing is recalculated (a call counter on the evaluators).
* **S8-2 frontend independent table.** Sidebar activation (Option A), data layer body and revision purge, grid availability, header tooltip, unavailable cells, lifecycle. *Tests (three engines):* native and calculated columns together, values and units, the warm-up blanks, removal / delete / non-reference-recording removal, timing correction, workspace reset, no recalculation when scrolling, resizing, reordering or selecting (request counter), the Waveform's behaviour unchanged.
* **S8-3 synchronised tables.** The additive kind in the S5 request, the participant rule, tokens and refusals. *Tests:* a calculated column in a synchronised group equals the independent column gathered through the union (blank where the reference recording has no row); the group's existing refusals and limits unchanged; Unsynchronise / re-Synchronise; a calculation across two recordings.
* **S8-4 export and copy.** Restriction removed; headers; XLSX information sheet; snapshot revision; copy/export refusal of unavailable columns. *Tests:* CSV / XLSX values, units, canonical timestamps and order (S7 order), an in-flight export across a delete, an unavailable column refused, the S6 resource and security tests unchanged.
* **S8-5 closure.** Cross-slice lifecycle table of §J, representative size / cost observation (10⁶ samples), IC01 reconciliation note, records. No S9.

Evidence of the families' behaviour **is already in the existing engine tests**; S8 tests compare the Table's output to the engine's own arrays and to closed-form arithmetic, never to the Table's own output.

## N. Documentation commits

This record, with its DEC-221 amendment, CURRENT_STATE and HANDOFF lines, is committed on `feature/table-s8-calculated-channels` (identity in the report). No production code was touched.

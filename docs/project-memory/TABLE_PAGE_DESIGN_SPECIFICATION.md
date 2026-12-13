# Table Page — Design Specification

Authoritative reference for every Table-redesign implementation slice (S1 onward). Established by Slice S0
(2026-12-04, [TABLE_PAGE_REDESIGN_S0_2026-12-04.md](TABLE_PAGE_REDESIGN_S0_2026-12-04.md)); updated by Slice S1
(2026-12-04, [TABLE_PAGE_REDESIGN_S1_2026-12-04.md](TABLE_PAGE_REDESIGN_S1_2026-12-04.md)), which records the approval of O-1, O-2, O-6
and O-9 ([DEC-221 Amendment 1](DECISIONS.md#amendment-1-2026-12-04-slice-s1--o-1d4-o-2d3-o-6-and-o-9-approved)) and the implemented shell; updated by Slice S3 (2026-12-05, [TABLE_PAGE_REDESIGN_S3_2026-12-05.md](TABLE_PAGE_REDESIGN_S3_2026-12-05.md)), which records the owner's decisions on
table ordering, group selection, O-3, O-4, O-5 and O-10 ([DEC-221 Amendment 4](DECISIONS.md#amendment-4-2026-12-05-slice-s3--table-ordering-group-selection-o-3-o-4-o-5-and-o-10-decided-independent-data-viewer-authorised))
and the implemented data service and viewer (section 15). Governing decisions:
[DEC-221](DECISIONS.md#dec-221--table-page-redesign-governing-decisions-d1d10-standalone-table-page-numerical-display-grouping-timestamp-calculated-channel-missing-value-and-sidebar-reuse-rules)
and [DEC-079 Amendment 1](DECISIONS.md#amendment-1-2026-12-04--standalone-table-page-multiple-and-synchronised-tables-sidebar-driven-columns-table-page-redesign-d1).

> **[LTR-2 / LTR-3 retirement note, 2026-12-14, DEC-221 Amendments 45 and 46]** The legacy Canonical Table View (`wwTable`, the Waveform page's Table sub-view) and its endpoint `GET /sources/{id}/table`, which this specification says are preserved (O-6; sections 3, 15, 15.2), were **retired** after the redesigned Table and Split View (now on `table-range`, `table-nearest` and `table-window`) were accepted; the endpoint's answers are frozen in `backend/tests/data/ltr_legacy_table/`. Statements below that call the legacy view or endpoint present, preserved or protected describe the situation when they were written and are superseded by that retirement. See [LTR2_LTR3_LEGACY_TABLE_RETIREMENT_2026-12-14.md](LTR2_LTR3_LEGACY_TABLE_RETIREMENT_2026-12-14.md).

**Reading rule — every statement carries one of these labels** (README.md labels, plus one):

| Label | Meaning | May a slice rely on it? |
|---|---|---|
| **[DECISION]** | Owner-approved requirement. | Yes — binding (DEC-218). |
| **[FACT]** | Existing behaviour verified in code, tests or measurement; evidence named. | Yes, until the code changes. |
| **[PROPOSAL]** | Agent-proposed technical parameter or design. **Not approved.** | No — needs owner approval first. |
| **[OPEN]** | Unresolved; owner decision needed. | No. |

Nothing in this document authorises implementation. Each slice needs explicit owner approval (S0 §12).

---

## 1. Purpose and scope

**Engineering task.** [DECISION] Let an engineer inspect the *recorded samples* of one or more recordings as tables:
choose the channels to see, view the full available duration, jump to a time, copy values, export them, and — where the
recordings share a defensible time relationship — see their native samples aligned on one row per recorded instant.

**Table synchronisation aligns recorded samples; it must not reconstruct, interpolate or manufacture recorded data.**
[DECISION]

In scope [DECISION]: a standalone Table page; one independent table per recording (vertically stacked); synchronised
multi-recording tables; sidebar-driven column activation; independent Table-page interaction state; calculated channels.

## 2. Approved functional requirements [DECISION]

- Standalone Table page with a minimalist UI; independent channel-selection state; multiple recordings.
- Vertically stacked independent tables; native-timestamp synchronisation; automatic synchronisation grouping.
- Empty cells for unavailable native samples (never zero, never interpolated).
- Full available recording duration by default.
- Toolbar actions: Time Range, Reset, Synchronise, Go to Time, Export. **[DECISION, revised 2026-12-06 — [DEC-221 Amendment 5](DECISIONS.md#amendment-5-2026-12-06-slice-s4--s3-owner-uat-passed-uat-001-approved-table-toolbar-architecture-revised-to-per-table-controls-s4-authorised)]** Only Synchronise is a workspace-level control; Time Range (From, To, Apply), Reset, Go to Time and Export belong to each displayed table (section 16). The earlier global arrangement is superseded.
- Sticky column headers; frozen timestamp column; resizable and reorderable columns.
- Cell and range copy; read-only data.
- Full-resolution data access; virtualised rendering; efficient windowed data retrieval.
- Calculated channels are in scope (§6.4).

## 3. UI / UX requirements

### 3.1 Channel sidebar — preserved, not redesigned (D10) [DECISION]

The current Waveform channel sidebar is the approved visual and interaction reference. Reuse, unchanged: visual design,
typography, spacing, colours, channel colour indicators, active/inactive styling, hierarchy (Event date > Substation >
Recording > quantity group), date and substation grouping, recording trigger timestamp, channel-type grouping, channel
names with engineering units, search, Expand all / Collapse all, Show all / Hide all, click-to-activate.

Remove only the Waveform-specific elements, **in the Table context only**: the **Phase** column, **Cur A** and
**Cur B** columns, and the **reference** indicators (below). No checkboxes. Activating a channel controls **table
column visibility, not Waveform visibility**. Do not remove underlying reference metadata or change Waveform reference
behaviour. The sidebar architecture must support context-specific rendering and selection behaviour on the shared
hierarchy and signal catalogue. The existing Waveform sidebar appearance, DOM contracts and behaviour stay protected.

**[FACT] What "reference" is in today's sidebar** (there is no per-row Reference *button*): (a) the recording-header badge
`.source-recording-sync-badge--reference` reading "Reference" (the time group's origin; other recordings show their
placement offset, e.g. "+100.000 ms"), from `wwSourceSyncBadgeHtml`; (b) the per-channel PU reference status
`.ww-pu-reference-status`, from `wwPuReferenceBadgeHtml`. Both are Waveform-context elements. Pinned by
`browser-tests/table-redesign-s0-baseline.spec.js`. **[OPEN O-11]** confirm this is what the owner means by "reference
button or reference badge/control" — S2a will otherwise remove only (a) and (b) plus Phase / Cur A / Cur B.

**[DECISION, O-11 closed 2026-12-05 — [DEC-221 Amendment 2](DECISIONS.md#amendment-2-2026-12-05-slice-s2a--o-11-and-o-12-closed-shared-sidebar-adaptation-authorised)]** In the Table context only the sidebar omits the Phase, Cur A and Cur B columns, the recording Reference button / badge, the placement-offset badge (including "+100.000 ms"), the PU reference status and other exclusively Waveform-specific reference, cursor or alignment controls; it retains the hierarchy, date and substation grouping, trigger timestamps, the authoritative timestamp status, channel-type grouping, display names and units, colour indicators, active / inactive styling, search, Expand / Collapse all, Show / Hide all and click-to-activate. Presentation only; no underlying metadata or Waveform behaviour changes; no checkboxes. **[FACT, S2a]** the Waveform sidebar has no timestamp-verification badge of its own (it lives in Recording Details); the Table context keeps the Trigger clock, Event-date grouping and Trigger title that the sidebar already shows. Implementation: [TABLE_PAGE_REDESIGN_S2A_2026-12-05.md](TABLE_PAGE_REDESIGN_S2A_2026-12-05.md).

**[FACT]** Anatomy S2a must keep: each analog row is a `tr.channel-row--toggle` (`role=button`, `aria-pressed`,
`data-source-id`, `data-channel-name`, `data-channel-kind`) with cells Channel (`.channel-color-dot` + `.channel-name-text`
"V1 (kV)"), Phase, Cur A, Cur B; digital rows have the Channel cell only. The tree is built by
`wwRenderWorkspaceRecordings → wwHcgRenderSidebarHtml → wwRenderSourceRecordingHtml → renderAnalogGroup /
renderDigitalGroup → renderChannelTable`, and the Waveform instance is `#channelsPanel > #channelGroups`.

### 3.2 Adaptive table height [DECISION], parameters [PROPOSAL]

Use the number of **resulting displayed tables** (not uploaded recordings, not active channels):

| Displayed tables | Height of each |
|---|---|
| 0 | Empty state |
| 1 | 100 % of the available workspace height |
| 2 | Equal division of the available height, minus spacing |
| ≥ 3 | About half the workspace each; the **outer** workspace scrolls vertically |

Each table keeps its own internal scroll. Toolbar and sidebar stay outside the scrolling workspace. Recalculate on
workspace resize or table-count change. No user-facing height controls.

- **[FACT, S1 — supersedes the S0 `cqh` proposal]** Implemented as **plain CSS flexbox**, with no container query, no `vh` and no JavaScript
  height arithmetic: the workspace (`#wwTpWorkspace`) is the single outer scroll container (`flex: 1 1 0; min-height: 0`, so its content
  height is definite); each table has `flex: 0 0 calc((100% - gap) / 2)`; with exactly one table `flex-basis: 100%`; the number of
  tables is mirrored as `data-table-count` by a child-list observer. Two tables therefore exactly fill the workspace; three or more are
  the same half-height, so the *outer* container scrolls. A fallback is not needed: nothing newer than flexbox `gap` is used.
  Browser baseline and the measured heights: [TABLE_PAGE_REDESIGN_S1_2026-12-04.md](TABLE_PAGE_REDESIGN_S1_2026-12-04.md), section 5.
- **[PROPOSAL]** Minimum table height **240 px** — implemented as `--ww-tp-min-table-height`, still **provisional, subject to owner UAT**.
- **[FACT]** (S0, retained as a finding) `cqh` works in this repository's test browser (Chromium 151) but Firefox and WebKit are not
  installed here, so it was never locally verified there; that is why S1 does not depend on it.

### 3.3 Terminology and notation [DECISION — existing standing rules]

Electrical symbols use the shared formatter (`wwElectricalSymbol*`, `wwRichLabelHtml`); phase labels inherit the
Measurement Group's display convention (DEC-117/118, AGENTS.md); new UI is verified with `expectTrueSubscripts()`.
Channel names follow the sidebar's display naming (§6.4, D8).

## 4. Engineering integrity rules [DECISION]

1. Native sample preservation — each cell is a recorded sample at its recorded timestamp. No interpolation, resampling,
   forward-fill or nearest-neighbour fill.
2. Canonical engineering values only — no Per-Unit presentation, no CT/VT conversion applied by the page.
3. Original recording immutability — pinned by `TestSourceDataIntegrity`.
4. **Numerical display policy (D2):** the default display of a value is its **shortest round-trip** representation:
   preserve stored precision, no unnecessary trailing zeros, scientific notation where appropriate; **Copy and Export
   retain the full available precision**; **no user-configurable decimal-precision control**; the lossy waveform formatter
   must not be reused. Representation precision is not instrument measurement accuracy — the page must not imply that
   displayed digits are accurate to that many places.
   - **[FACT]** Both Python `repr(float)` (what the JSON already carries) and JavaScript `String(number)` are the
     shortest text that parses back to the same double, so display, copy and export can be the same text.
   - **[FACT]** The current Canonical Table View formats every analog cell with `wwFormatEngineeringValue`
     (1 decimal for |v| ≥ 1, 3 decimals for |v| ≥ 0.001, 2-digit exponent below). On the owner's real recordings that
     changes the value for **98–99 % of cells** (median relative error ≈ 6–9 × 10⁻⁴, worst ≈ 23 %). Evidence:
     `d2_numeric_display_evidence.txt` (retained privately; not published).
   - **[FACT]** Shortest round-trip text of those same values needs a median of 10–11 significant digits (95th percentile
     17); 15–23 % of cells need ≥ 15 digits, because the stored double is `raw × scale + offset` and carries
     representation noise (e.g. `12.700000000000001`). **[DECISION O-4, 2026-12-05, S3]** the shortest round-trip display is maintained
     (approved implementation direction); the noise may become visible; **visual acceptance remains subject to owner UAT** with actual owner
     recordings (evidence: S3 record, section L). No rounding is introduced to make values look cleaner, no precision control exists, and the
     displayed digits are not a claim about instrument accuracy.
5. **Three distinct cell states (D9)** — see §6.5.
6. Waveform manual offsets, event `t0`, viewport offsets and cursor state never reach the Table (D5, §6.3).

## 5. Single-source-of-truth boundaries

| Concern | Authority (reuse, never re-implement) | Table page may | Table page must not |
|---|---|---|---|
| Recording samples | `DisturbanceRecord.waveform_data`, via the table/window services | read slices | copy whole recordings, mutate |
| Absolute instant of a recording | `source_timestamp_utc()` / `effective_timing_reference()` (`app/domain/time_reference.py`) | consume | reinterpret a time basis, guess a timezone |
| Time-group membership | `derive_time_groups()` via `GET …/synchronization/time-groups` | consume; filter at presentation | run its own grouping, add an overlap threshold |
| Timestamp placement offsets | `timestamp_placement_offset_s` (derived) | read | add Waveform manual offsets or `t0` |
| Display timezone / formatting | DEC-122 + DEC-220 Amendment 1 (`wwFormatSourceTimestamp`, `wwDisplayTimezone`) | format canonical instants for display | create a Table-specific timezone rule |
| Channel naming | `wwChannelDisplayName*` (aliases, renames) | display | introduce Table-specific names |
| Channel catalogue | shared signal catalogue (`wwSignalCatalogue*`) | subscribe | keep a second channel list |
| Calculated values | calculated-channel registry (`channel.time/values`) + the shared timing-authority gate | read at full resolution | change a calculation, policy or engine |
| Existing endpoint | `GET /sources/{id}/table` | keep consuming (Split View) | change its contract |

## 6. Timestamp, grouping and value requirements

### 6.1 Synchronisation grouping (D3)

**[DECISION]** Maintain the Single Source of Truth: reuse the existing authoritative timestamp verification and
normalisation; reuse the existing time-group logic wherever appropriate; maintain **transitive chained-overlap grouping**
(A overlaps B, B overlaps C, A does not overlap C ⇒ one group); no independent or conflicting Table time-group algorithm;
**no minimum overlap threshold** without supporting evidence and owner approval; the Table keeps independent
synchronisation *presentation* state but never redefines authoritative timestamps.

**[FACT] Verified (S0, `TestTimeGroupMembershipScope`):**

- Membership is a **workspace-level** property of the *loaded recordings*. `list_time_groups(workspace_id,
  source_registry)` takes no channel or view input (signature pinned); it is recomputed on every call and never cached.
- The Waveform frontend caches the **whole** workspace set (`ww.timeGroups`); `wwActiveTimeGroupIds()` only decides which
  *canvases render*. Membership is never derived from displayed channels.
- Worked example — A∩B, B∩C, A∩C = ∅, B has no active channels: **A and C stay in one group.** A group splits only when B
  *leaves the workspace* (removal), not when its channels are inactive.
- Overlap is inclusive: intervals that merely touch share a group; a gap of 1 µs does not.
- `source_timezone` basis (naive stamp): interpreted as Asia/Kuala_Lumpur (DEC-121), so a naive 18:00 recorder and an
  aware 10:00 UTC recorder are the same instant and group; identical clock *digits* in different zones do not.
- Unknown / unverified basis (`TimeBasis.UNKNOWN`, no user interpretation): `source_timestamp_utc` is `None`; the recording
  is an elapsed-only singleton and is never grouped by its clock digits.
- A user-assigned interpretation (session-scoped, DEC-122 amendment) makes the recording eligible; clearing it removes it.
  Every change recomputes groups on the next call.
- Recordings spanning midnight: absolute intervals use real datetimes, so no rollover handling is needed; Time-of-Day
  sources have their own bucket with a date-neutral, unwrapped axis and never group with absolute sources.
- Time-of-Day-only recordings and elapsed-only recordings never form absolute groups.

**[DECISION, approved 2026-12-04 (O-2)]** *Table grouping policy* (DEC-221 Amendment 1; the text below is the S0 formulation, now approved
for the group-membership and filtering rules; Time-of-Day handling stays open as O-7). The Table's synchronisation groups **are** the
authoritative time groups (same endpoint, same data). Membership is never recomputed for the Table. Presentation and row
generation are separate: a member with **no active column** contributes **no rows and no data retrieval**; a group with
exactly one member that has active columns shows an ordinary single table. Consequently, in the worked example A and C
remain one synchronised group while B (no active channels) contributes nothing; their tables can only share rows where D4
finds coincident timestamps. The user-controlled **Synchronise** action decides whether the merge is shown.
Consistency with the Waveform model is the preferred direction and no genuine ambiguity remains except Time-of-Day
handling (O-7).

### 6.2 Timestamp coincidence criterion (D4) — **[DECISION, approved 2026-12-04 (O-1); algorithm is S5]**

**[DECISION]** (DEC-221 Amendment 1): exact integer-nanosecond timestamp keys, **no tolerance**; never float64 epoch equality, never the
300 ns calculated-channel tolerance, never microsecond rounding; no interpolation, resampling, averaging, snapping or substitution; native
sample identity preserved; duplicate keys within a recording are detected and **never** silently overwritten, discarded or collapsed.
**[OPEN, required before S5 implementation]** the explicit handling of unsupported timestamp precision and of timestamp collisions (the
`[PROPOSAL]` below — duplicates stay on their own rows in native order — is the starting point, not yet approved). **Nothing is
implemented before S5.** Integer-nanosecond keys do not imply nanosecond measurement accuracy.

*Basis of the decision (S0 analysis, retained):* **exact integer-nanosecond instant.** Key = `start_utc_µs × 1000 + round(elapsed_s × 1e9)`, computed in
the integer domain from `source_timestamp_utc()` (shared authority) and the native elapsed time. Two native samples share
a row if and only if their keys are equal. No tolerance. A row's timestamp is the native timestamp of every sample on it
(identical by construction); no sample moves. Samples with different keys never share a row — near-misses occupy adjacent
rows and the missing cells stay empty. Duplicate or non-monotonic native timestamps never merge and stay on their own
rows in native order.

*Evidence* (script `scripts/diagnostics/table_s0_timestamp_coincidence_policy.py`; full output
`d4_timestamp_policy_results.txt` (retained privately; not published)); summary:

| Question | Result |
|---|---|
| What is the 300 ns tolerance? | [FACT] DEC-202 Amendment 1 (2026-10-31): the minimum value above the float64 spacing at Unix-epoch magnitude (238.4 ns), raised from 1 ns because `start_epoch + elapsed` could not meet 1 ns. It is **both** compensation for float representation (1) **and** the acceptance bound of an all-or-nothing "provably aligned arrays" check that gates cross-source *calculated channels* (3). It is not a timestamp-coincidence policy (2), and it is not a documented engineering simulation of clock accuracy. |
| Real recorders, integer-µs timestamps (7 BEN recorders, one event, 21 pairs) | `us_key`, `ns_key`, 300 ns all give **identical** results: 2 pairs coincide (3,239 and 1,854 samples); all others 0. Absolute float64 equality loses 1,663 and 597 of them. |
| Real recorders' time axis | all on the integer-µs grid (max deviation 1.9 × 10⁻⁹ µs); all 5 kHz; start stamps arbitrary µs. |
| Sub-µs data (ns-resolution) | 300 ns tolerance falsely merges **5,000 / 5,000** samples shifted 100 ns and 250 ns; at 2 MHz half-sample shift it falsely merges 15,735 / 20,000 with 19,999 ambiguous many-to-one. µs key merges 5,000 / 5,000 at 100/250/350 ns and 25,428 ambiguous at 2 MHz. Exact-ns: 0 false merges in every scenario. |
| Non-integer-µs ideal grids (1200/2400/9600/4096 Hz) | exact-ns: 0 false separation; µs key: 34 false separations at 9600 Hz. |
| Long recordings | float64 elapsed spacing stays below 1 ns up to 2²³ s ≈ 2,330 h (≈ 97 days) and exceeds it beyond; no false separation was observed in the synthetic cases to 8,760 h (a sampled check, not a proof). No realistic recording approaches this. |

*Per-policy summary:* **Exact ns** — correct on all scenarios; engineering meaning "identical recorded instant"; false
coincidence none; false separation none observed (theoretical limit above); native identity preserved; sparsity equals the
true coincidence rate (2.2 % of native samples share a row on the 7-recorder event). **300 ns** — correct on integer-µs
data, falsely merges distinct instants < 300 ns, non-transitive, ambiguous many-to-one, forces a choice between two native
timestamps (identity loss); tuned for a different purpose. **µs** — merges distinct instants < 1 µs, ambiguous at high
rates, rounding-boundary false separation.

*Honest limits of any criterion:* every recording's absolute start is a Python `datetime` (1 µs resolution; the COMTRADE
importer **truncates** 7–9 fractional digits to µs — pinned), so sub-µs coincidence **across recordings** is not
physically supported by the stored data, and recorder clock accuracy (typically ≈ 1 µs under GPS) is unknown. The Table
aligns *recorded timestamps*; it does not claim physical simultaneity. The recommendation does not create precision; it
carries exactly what the stored values say.

**[DECISION, 2026-12-06 — DEC-221 Amendment 8]** The `[OPEN]` collision / precision item above is decided: Policy C (refuse the group that contains a duplicate or non-monotonic participating axis, preserve every native sample), the existing canonical timestamp model is kept (Option A), and eligibility follows timestamp-axis authority (provenance, fallback and invalid timestamps). The `[PROPOSAL]` "duplicates stay on their own rows" is superseded. Oracle and fixtures: S5a-0, [TABLE_PAGE_REDESIGN_S5A0_2026-12-06.md](TABLE_PAGE_REDESIGN_S5A0_2026-12-06.md).

**[DECISION, 2026-12-06 — DEC-221 Amendment 9]** The synchronised-table open items are decided: two-gate eligibility (authoritative group timing for every member including inactive ones; native sample integrity for participants only), the production union is the implicit O3 index (no dense value matrix), the S3 / S4 split-origin signed relative-nanosecond transport is kept and a group beyond the safe-integer range is refused, and the approved presentation wording is reserved for the S5b frontend. The backend contract delivered by S5a-1 is recorded in TABLE_PAGE_REDESIGN_S5A1_2026-12-06.md.

*Required before S5 is approved:* property tests against an exact rational oracle (generators in the S0 script), and the
real multi-recorder event as a pinned fixture.

### 6.3 Authoritative timestamps and Waveform state (D5) [DECISION]

The Table uses authoritative recording timestamps from the shared timestamp layer. It excludes Waveform manual alignment
offsets, event-relative `t0`, viewport offsets and cursor-dependent presentation state. Authoritative verification or
correction stays shared across pages. Table synchronisation never modifies Waveform alignment state. **[FACT]** pinned by
`test_workspace_alignment_state_never_reaches_the_table`; placement and manual offsets are separate additive quantities
(`TestPlacementOffsetsAreSeparateFromManualOffsets`).

### 6.4 Recordings without verified absolute time (D6), calculated channels (D7), naming (D8)

**D6 [DECISION].** Recordings without a reliable absolute basis (unknown/unverified timezone, elapsed-only, time-of-day
without a verified date) remain independently viewable. Do not manufacture an absolute timestamp or timezone. **Absolute
Time Range and Go to Time operate only on recordings with a compatible time basis**, and the frontend clearly says when an
absolute-time operation is not applicable to a table. Use existing timestamp status conventions; **no separate
time-reference selector**. Display follows the display-timezone authority.

**[FACT] Compliance check of the existing endpoint with DEC-122** (S0, probe in the record): the current Canonical Table
View formats `start_time + elapsed` from the *stored* value: a verified-UTC BEN recording shows
`2024-03-05T06:07:08.023456+00:00` (UTC with offset), a naive COMTRADE shows `2026-03-06T10:00:00.000` (bare local digits).
Neither carries the DEC-122 / DEC-220 Amendment 1 display convention (Kuala Lumpur wall clock for established bases;
original digits for unknown basis). The naive COMTRADE digits happen to equal the Kuala Lumpur time only because the
default source and display zones are the same; a verified-UTC source, and a source with a user-assigned interpretation,
are shown in UTC. So **the existing Table is not DEC-122-compliant for verified-UTC sources.** It is not changed in S0
(D1 protects the endpoint). **[PROPOSAL]** the new Table page formats the *canonical UTC instant* with the existing
display formatter (`wwFormatSourceTimestamp` family); the existing endpoint is left as is until the owner decides.

**D7 [DECISION].** Calculated channels are in scope. Reuse the shared signal catalogue; retrieve **full-resolution**
values (never downsampled plotting payloads); preserve values, units and valid timestamps; associate a calculated channel
with its **reference recording** where consistent with the existing hierarchy; follow existing calculated-channel naming
and metadata conventions; distinguish invalid calculated values from missing native samples and valid zeros; reuse
provenance metadata, preferring a subtle header tooltip over visible badges; do not modify calculation engines or
introduce policies; report provenance limitations.

**[FACT] Verified constraints on D7:**
- A calculated channel carries one time axis (its reference recording's `time`) and `values`; cross-source calculations are
  accepted only when the arrays are *proved* aligned (`timebases_aligned`), so the reference recording's native timestamps
  are exact for it.
- **No unreduced endpoint exists.** `GET …/calculated-channels/{id}/waveform` returns full resolution only for ≤ 10,000
  samples; otherwise a min/max envelope (default budget 4,000). S8 therefore needs an **additive** windowed full-resolution
  endpoint over the registry arrays through the existing shared timing-authority gate (DEC-122 amendment). No calculation
  change.
- **Provenance limitation:** only **channel-level** provenance exists — `null_policy` (`propagate_null` /
  `treat_null_as_zero` / `estimate_missing_data` / `require_manual_value`), `estimation_method`, `max_gap_value/unit`,
  `local_mean_radius`. There is **no per-sample mask** of which values were estimated or zero-filled. The header tooltip
  can say "may contain estimated / zero-filled samples (policy …)"; it cannot mark individual cells.
- Invalid calculated values are NaN under `propagate_null`; `treat_null_as_zero` produces real zeros indistinguishable from
  measured zeros (only the channel policy says so).

**D8 naming [DECISION].** Follow the existing sidebar display naming (aliases and renamed display names); preserve
canonical identifiers internally; no Table-specific naming; duplicate names from different recordings stay distinguishable
(by recording, as in the sidebar hierarchy and as the Calculated Channels pickers already do).

### 6.5 Missing, zero and invalid values (D9) [DECISION] / representation [DECISION O-3, 2026-12-05]

Three distinct states, never conflated: **missing sample** → empty cell (also a merged-table cell with no native sample);
**valid numerical zero** → `0`; **invalid / non-finite value** (NaN, ±Inf) → an explicit invalid-value representation.
Missing native samples are never replaced with zero. The export must preserve the absent / invalid distinction.

**[FACT] Existing conventions:** the table endpoint maps NaN **and** ±Inf to JSON `null` and the page renders `null` as
"—" — so today missing and invalid are **conflated** (the current table has no structural-missing case, only non-finite).
The Waveform endpoints also send `null`. COMTRADE ASCII missing markers become NaN at import. The cleaned-CSV export
(DEC-084) writes an explicit null as the literal `null` and a blank/cleared cell as an empty field, and re-imports both.

**[DECISION O-3, approved 2026-12-05]**

| Data condition | Display |
|---|---|
| No native sample exists | empty cell |
| Valid zero | `0` |
| Not a Number | `NaN` |
| Positive infinity | `Inf` |
| Negative infinity | `-Inf` |
| Invalid numerical value, classification unknown | `N/A` |

The representation reflects only what the underlying data actually preserves; no classification is invented (a stored null whose NaN /
infinity origin is unavailable stays "known invalid" and is never reconstructed). Missing, invalid and zero stay mutually distinguishable and
neither missing nor invalid is ever replaced by zero. Standards-compliant JSON only (no `NaN` / `Infinity` literal); enough value-state is
carried for later synchronisation and export, and a future CSV export preserves the same distinctions. No calculation engine or source value
changes. The earlier `[PROPOSAL]` (muted warning style, tooltip, CSV tokens) is superseded by this decision; the DEC-084 `null`-literal
alternative was not chosen.

**[FACT, S3] Transport and what an independent recording can produce.** The additive endpoint (section 15) sends a column as `values`
(a finite number, or `null`) plus a sparse `exceptions` list of `[row, state]` pairs, state in `nan`, `pos_inf`, `neg_inf`, `invalid`,
`missing`. For one independent raw recording every row has a native sample for every channel, and `waveform_data` preserves NaN and ±Inf
distinctly, so only `nan`, `pos_inf` and `neg_inf` occur in S3; `invalid` (a calculated value stored as null, S8) and `missing` (a cell with
no native sample in a synchronised table, S5) are part of the contract and rendered, but have no producer yet. The existing `GET .../table`
endpoint keeps mapping every non-finite value to `null`.

### 6.6 Timestamp text (O-5) [DECISION, approved 2026-12-05; implemented in S3]

Compact text that preserves the native sample timing, through the existing authority (DEC-122 and amendments, DEC-220 Amendment 1):

- a recording inside **one calendar date in the display timezone**: the date and timezone once, in the table header; rows show `HH:mm:ss.fraction`;
- a recording that spans **several calendar dates**: each cell shows `YYYY-MM-DD HH:mm:ss.fraction`, and the header shows the timezone;
- no separate Table timezone mechanism, no Waveform manual alignment offset or t0, no stored-clock digits presented as normalised display time, no
  `Date`-millisecond truncation, no collapsing of distinct native samples whose text coincides, consistent fractional precision within a table, no
  unnecessary fractional digits (representation precision is not physical timestamp accuracy);
- a recording without a verified absolute time keeps its existing applicable time basis, stays independently viewable, is clearly identified, and has
  no manufactured date or timezone; there is no time-reference selector;
- the exact integer-nanosecond coincidence policy (O-1) is S5; S3 only preserves the timestamp identity and precision it will need.

**[FACT, S3] Implementation.** A row's native timestamp is `origin + elapsed_ns[i]`, all integers: the backend sends `elapsed_ns` (the same
`round(elapsed_s × 1e9)` as the approved coincidence key) and the origin as `origin_epoch_s` + `origin_frac_ns`, so nothing passes through a
floating-point epoch. The browser formats the whole-second instant with the shared `wwDisplayWallClockFormatter()` (DEC-122) and the fraction from the
integer nanoseconds, **truncated, never rounded**. Fraction digits: the fewest that write every native timestamp exactly, but at most microseconds (the
resolution of a stored start time) unless the recording's own spacing is finer. Time of Day recordings show `HH:mm:ss.fraction` with no date; elapsed
recordings show seconds. **[PROPOSAL, implementation choice]** a recording whose time basis is unverified (and that has no user-assigned interpretation)
is shown in elapsed seconds, labelled "clock unverified", exactly as the existing Table shows it, rather than as the recorder's raw clock digits.

## 7. Page-state ownership [PROPOSAL, consistent with DEC-079 / DEC-085 precedent]

| State | Owner | Shared with Waveform? |
|---|---|---|
| Active Table columns (per recording) | Table page module | No — independent |
| Time range / Go-to-Time window per table | Table page module | No |
| Column order / widths / frozen timestamp | Table page module | No |
| Synchronise on/off per group | Table page module | No |
| Cell selection / copy range | Table page module | No |
| Recording list, channel catalogue, display names | Shared (signal catalogue, `ww.sourceChannelsData`) | Yes (read-only) |
| Time groups, placement offsets, effective timebase | Shared backend authority | Yes (read-only) |
| Display timezone | Shared (DEC-122) | Yes |
| Waveform displayed set, cursors, `t0`, manual offsets | Waveform | Never read by the Table |

**[FACT, S2b built 2026-12-05 — [DEC-221 Amendment 3](DECISIONS.md#amendment-3-2026-12-05-slice-s2b--table-channel-selection-and-recording-tables)]** The first row is implemented: active Table columns live in the page-local selection model `frontend/table-selection.js` (in memory, keyed by the signal catalogue's stable key, nothing persisted), drawn by `frontend/table-workspace.js`
as one container per recording that has an active channel. Record: [TABLE_PAGE_REDESIGN_S2B_2026-12-05.md](TABLE_PAGE_REDESIGN_S2B_2026-12-05.md). Search and expansion logic stays duplicated between the Waveform and the Table (bounded technical debt, [DECISION]); the interaction state itself is per page.

**[FACT, S3 built 2026-12-05]** The remaining Table-owned state is implemented: scroll position (the DOM's own, per table), the visible row window (`table-grid.js`),
and the bounded data caches and request lifecycle (`table-data.js`); none is shared with the Waveform and none is persisted. Recording tables are listed in the
sidebar's recording order and channel columns in activation order, the Timestamp column always first ([DECISION], 2026-12-05).

## 8. Performance

### 8.1 Measured baseline of the current implementation [FACT]

Owner data: 7 BEN recorders of one real multi-recorder event (all 5 kHz; 1,854 to 151,713 rows; 42–126 analog and
88–420 digital channels; `.dat` 1.2–97 MB). In-process API timings, Chromium (headless) UI timings, one machine.
Full output: `backend_performance_baseline.txt` (retained privately; not published),
`browser_performance_baseline.txt` (retained privately; not published).

| Measured | Result |
|---|---|
| Table API, default page (200 rows × **all** columns) | median 36–113 ms; 186–629 KB; 26,200–109,400 cells. Cost and payload scale with **cells**, not rows: 547-column recording is 3× the 131-column one |
| Table API, max page (1,000 rows) | 128–437 ms; 0.86–2.85 MB |
| Table API, last page / window / `center_time` | same as default page (≈ constant, independent of recording length: 1 M-row synthetic still 8–10 ms for 12 columns) |
| Browser first page render (fetch + `innerHTML`) | 0.73 s (131 cols) to 2.9 s (547 cols); 47 k–131 k live DOM elements; next page the same; **not virtualised** |
| Waveform sidebar, 6 recordings, 1,634 channel rows | opens in 116–198 ms; 17,282 sidebar elements |
| Split View, 5 channels, 32,693-row recording | 309 ms; 500 rows rendered ("Showing 500 of 32693 samples") |
| Upload (parse + register) | 1.2 MB 0.3 s; 16 MB 1.5 s; 57 MB 5.5 s (+142 MB RSS); 97 MB 9 s (+216 MB RSS) |
| 7 recordings loaded | 228,976 native rows, 56,221,440 native cells, process RSS 500 MB (+357 MB over empty app); time-groups endpoint 4 ms; 223,883 unique ns instants |
| Browser JS heap | 4–12 MB after GC (coarse single samples) |

**Limitations — stated, not hidden.** Browser *process* memory was not measured (only JS heap and DOM counts). Timings
are single-machine, headless, in-process for the API (no network). The browser run excluded the 97 MB recording (upload
limit). Synthetic 100 k / 1 M-row records are labelled synthetic and are **not** production-scale validation. The
estimated cost of a naive full merge is not measured. Owner recordings were available for S0; nothing here validates
multi-hour or multi-GB scale.

### 8.2 Acceptance targets [S3 targets: DECISION (provisional), 2026-12-05 — O-10; the rest PROPOSAL]

**[DECISION, O-10, provisional engineering targets for S3 — not universal guarantees]** sidebar activation visual feedback ≤ 100 ms; first visible sample rows
≤ 1 s on a defined representative local case; cached column activation ≤ 100 ms; uncached column activation ≤ 500 ms on a defined representative local case;
scrolling responsive without sustained UI blocking; rendered rows bounded by viewport and overscan; retrieval limited to selected columns and required row
windows; no full-dataset DOM rendering; no downsampling. The measured results, the methodology and the MET / NOT MET / NOT MEASURED verdicts are in the S3 record
(section J). The older list below was the S0 proposal; it is retained as history, and only the items above are adopted.

S0 proposal (retained; to be re-measured with the same harnesses on the same recordings in each slice):

- Windowed API for ≤ 20 active columns, 200-row window on the largest owner recording: P50 ≤ 50 ms, P95 ≤ 150 ms; payload
  proportional to rows × **active** columns (≤ 100 KB for 200 × 20).
- Virtualised rendering: body DOM cells bounded by the viewport (≤ 2,500) regardless of recording size or column count;
  first rows within 300 ms (P50) of activating a channel; no long task (> 50 ms) while scrolling.
- Synchronised view of the 7-recording event (223,883 rows): first window ≤ 500 ms; backend must not copy whole
  recordings per request; browser JS heap ≤ 150 MB.
- Copy of a 10,000-cell range ≤ 1 s; export streams (no whole-table buffering).

## 9. Regression protection (S0)

Backend: `backend/tests/test_table_redesign_s0_baseline.py` (27 tests: Table API contract, Split View nearest-row
invariant, Waveform-state isolation, time-group scope, verification/eligibility, placement vs manual offsets, timestamp
representation facts, data integrity, CT/VT and Per-Unit numerics golden). Browser: `table-redesign-s0-baseline.spec.js`
(7 tests: sidebar anatomy, activation, Cur A/B, Reference badge, Table/Waveform independence, Split View). Already
protecting: `test_table_service.py`, `test_table_api.py`, `test_time_grouping_domain.py`, `test_time_grouping_service.py`,
`test_time_reference_interpretation.py`, `hierarchical-channel-grouping*.spec.js`, `signal_catalogue.spec.js`,
`timestamp-display-standardisation.spec.js`. Measurement harnesses: `scripts/diagnostics/table_s0_*`,
`browser-tests/table-redesign-s0-performance.spec.js` (skipped without `TABLE_S0_REFERENCE_DIR`).

## 10. Acceptance criteria (page level) [PROPOSAL until each slice is approved]

Every slice: no change to any protected contract in §9; its own tests added; Waveform behaviour unchanged (existing
suites + S0 baselines pass); measurements against §8.2 recorded. Page-level: zero-table empty state; 1/2/≥3-table height
rule; channel activation drives columns only; empty / zero / invalid states distinct on screen, in copy and in export;
copy and export carry full precision; absolute-time operations disabled with a clear message where not applicable;
synchronisation changes no recording, no Waveform state, and produces no sample that was not recorded.

## 11. Explicit exclusions

Interpolation or resampling; a Table-specific time-reference selector; user-configurable decimal precision; Per-Unit or
CT/VT presentation; Waveform offsets or `t0`; editing of data; new calculation engines or policies; table-height controls;
a new frontend framework or broad refactor; changes to the `/sources/{id}/table` contract; database migrations, new
dependencies, deployment or infrastructure change.

## 12. Code organisation (D8) — recommendation [PROPOSAL]

**[FACT]** `frontend/index.html` is 4.29 MB / ~70,000 lines with one 53,000-line inline classic script; no build step, no
modules. 82 backend test files read it as text. The production image copies named files explicitly
(`frontend/Dockerfile`: `index.html`, `config.js`, `theme.*`, `waveform-prototype.html`, `vendor`, `assets`). A top-level
declaration in one classic script is visible by name to a classic script loaded after it (the existing browser specs
already read `wwTable`, `ww` this way).

**[DECISION, approved 2026-12-04 (O-9); [FACT] as implemented in S1]** the organisation below, with the Dockerfile `COPY` lines. Final
S1 organisation and asset-loading approach: [TABLE_PAGE_REDESIGN_S1_2026-12-04.md](TABLE_PAGE_REDESIGN_S1_2026-12-04.md), section 6.
Cache behaviour: no cache-busting token was added (no build step; `theme.css`/`theme.js` are served the same way) and the page degrades
safely if a stale `table-page.js` meets a newer `index.html`; see the record.

**Bounded extraction (approved):**
- New files **`frontend/table-page.js`** (classic script) and **`frontend/table-page.css`** — Table-page-specific logic and
  styles only. No framework, no module system, no build step.
- Loaded by one `<script src="table-page.js">` placed **immediately after** the main inline script, so shared helpers
  (`ww`, `apiBaseUrl`, `escapeHtml`, `wwRichLabelHtml`, `wwChannelDisplayName*`, `wwFormatSourceTimestamp`, the signal
  catalogue) are in scope. `index.html` keeps only: the page container markup, the script/link tags, and the small hooks
  into `shellSetActiveView` and the sidebar renderer.
- **Companion changes S1 must include:** `COPY table-page.js` / `COPY table-page.css` in `frontend/Dockerfile` (otherwise DEV
  and PROD would 404); new static tests that read the new files (existing tests are unaffected); cache behaviour decided
  (an `index.html` newer than a cached `table-page.js` is the failure to avoid).
- Playwright serves the whole `frontend/` directory, so no test-harness change is needed.
- Unchanged: the existing `wwTable` Canonical Table View module stays in `index.html`. **[DECISION, O-6 approved]** it is retired only
  after the standalone page reaches parity and receives owner UAT approval; `/sources/{id}/table` and Split View are preserved.

## 13. Outstanding decisions

| # | Decision | Mode | Needed before |
|---|---|---|---|
| O-1 | D4 coincidence criterion — **APPROVED 2026-12-04**: exact integer-ns key, no tolerance. Still open before S5: explicit handling of unsupported precision and timestamp collisions | closed (decision) / OPEN (collision handling) | collision handling before S5 |
| O-2 | D3 Table grouping policy — **APPROVED 2026-12-04**: consume authoritative workspace-level groups; inactive members contribute nothing | closed | — |
| O-3 | D9 non-finite display/export tokens — **APPROVED 2026-12-05**: empty / `0` / `NaN` / `Inf` / `-Inf` / `N/A` (§6.5); display done in S3, the same distinctions bind S6 export | closed (decision) | S6 (export) applies it |
| O-4 | D2 visible digit noise (e.g. `12.700000000000001`) acceptable on screen? — **direction approved 2026-12-05; ACCEPTED by the owner after S3 UAT, 2026-12-06 (DEC-221 Amendment 5)** | closed | — |
| O-5 | Time-column text — **APPROVED 2026-12-05** (§6.6): single date once in the header, `HH:mm:ss.fraction`; several dates in the cell; native precision, truncated | closed | — |
| O-6 | Fate of the existing Canonical Table View UI — **APPROVED 2026-12-04**: progressive replacement; retire only after parity + owner UAT; API/Split View preserved | closed | — (retirement gate: parity + UAT) |
| O-7 | Time-of-Day groups: may Table synchronise them (engine groups them; date-neutral Go-to-Time)? — **revised 2026-12-06 (DEC-221 Amendment 5): an independent table filters and navigates in its own authoritative time basis (absolute, Time-of-Day, elapsed); the question of synchronising Time-of-Day groups stays with S5** | closed for S4 / OPEN for S5 | S5 |
| O-8 | External-benchmark governance clarification (non-blocking; see S0 record §10) | — | — |
| O-9 | Frontend asset organisation and Dockerfile — **APPROVED 2026-12-04** (bounded; implemented in S1). Cache-busting: none added, see the S1 record | closed | — |
| O-10 | Performance acceptance targets — **provisional S3 targets adopted 2026-12-05** (§8.2); **practical acceptance recorded 2026-12-06 for the owner-tested workload only (not universal certification; DEC-221 Amendment 5)** | closed (practical) | — |
| O-11 | "Reference button/badge" in the Table sidebar — **CLOSED 2026-12-05** (DEC-221 Amendment 2): omit the Reference badge/button, the placement-offset badge, PU reference status, Phase / Cur A / Cur B and other Waveform-only controls in the Table context; retain everything else (§3.1) | closed | — |
| O-12 | Sequencing against the unmerged `integration/calculated-channels-ic01` — **CLOSED 2026-12-05** (DEC-221 Amendment 2): continue from `8e27c04` without waiting; IC01 stays isolated and unmodified; intended landing order S0, S1, S2a, then IC01 reconciliation, subject to a fresh assessment and explicit integration approval (nothing integrated) | closed | — |

## 14. Implementation roadmap (refined by S0)

Phase 0 roadmap retained; adjustments are driven only by verified dependencies — see the S0 record §9 for the reasoning.
S1 shell (+ Dockerfile, loader, O-6, O-9) **[BUILT locally; interactive owner UAT consolidated with S2b/S3]** → **S2a** shared sidebar adaptation, zero Waveform change **[BUILT locally 2026-12-05, awaiting owner review; O-11 and O-12 closed]** (gate: S0 sidebar
baseline + HCG specs) → S2b Table-specific selection **[BUILT locally 2026-12-05; accepted with conditions]** → **S3** independent virtualised tables **[BUILT locally 2026-12-05, awaiting owner review and the first interactive UAT]** and
additive windowed API (**gate O-3/O-4/O-5/O-10**; contract kind-agnostic `raw|calculated` from day one) → **S4 per-table Time Range / Reset / Go to Time and the per-table toolbar (D6; O-7 revised; §16)** → **S5** synchronised tables (**gate O-1, O-2, oracle tests**) → S6 export (gate O-3) → S7 standard
interactions → S8 calculated channels (additive full-resolution endpoint; channel-level provenance only) → S9 hardening and
final UAT.

**Status as of 2026-12-11 (added by the S5 acceptance, DEC-221 Amendment 19).** S1 to S5 are built and owner-accepted: S3 (owner UAT passed, DEC-221 Amendment 5), S4 (owner acceptance recorded), S5 synchronised tables (S5a-1, S5b, S5c: accepted COMPLETE at `a60a48b`; owner hands-on UAT of the DEV build confirmed as passed on 2026-12-11; deployed candidate `uat/dev-table-s5-20261211` @ `f91e898`). The "BUILT locally" wording of the slice labels above is the original record and is superseded by this note. **S6 export is implemented locally and awaiting owner acceptance (2026-12-11, DEC-221 Amendment 20; record [TABLE_PAGE_REDESIGN_S6_2026-12-11.md](TABLE_PAGE_REDESIGN_S6_2026-12-11.md)):** the per-table Export button exports one independent or synchronised table to CSV or Excel (applied range or entire table) from the logical column model, as a completed file generated by the backend from the accepted retrieval services and delivered by a short-lived ticket as a native download. Full-precision numbers, the O-3 tokens (`NaN`, `Inf`, `-Inf`, `N/A`, empty), exact canonical timestamps (ISO-8601 with the per-instant UTC offset; Time-of-Day with an unwrapped day prefix when the rows leave the reference day; exact elapsed seconds) and no whole-table buffering in the browser are the approved export requirements of sections 4, 6.5 and 8.2 as applied there. Calculated channels are refused until S8; S7 to S9 are not started.

## 15. S3 data service contract [FACT, as built 2026-12-05; the parameters marked PROPOSAL are implementation choices]

Additive; the existing `GET /api/v1/workspaces/{workspace_id}/sources/{source_id}/table` (Canonical Table View and Split View, including `center_time`) is not read, called or
changed by it, and its S0 characterisation tests pass unchanged. Code: `backend/app/services/table_data_service.py`, `backend/app/schemas/table_data.py`, the route in
`backend/app/api/v1/sources.py`.

### 15.1 Request — `POST /api/v1/workspaces/{workspace_id}/sources/{source_id}/table-window`

POST only because the selected-channel list is a body (the shape `cursor-values` and `peak-values` already use); the call reads and changes nothing.

```json
{ "channels": [ { "kind": "analog" | "digital" | "calculated", "name": "<the channel's own name inside this recording>" } ],
  "offset": 0, "limit": 500, "include_timestamps": true }
```

- `channels` — the columns to return, in this order (an empty list returns timestamps only). A channel is `(kind, name)` inside the recording named by the URL; a displayed or
  renamed label never resolves, and two recordings that share channel names never share data. The frontend's catalogue key `raw:<kind>:<sourceId>::<name>` maps onto exactly this.
- `offset` ≥ 0 and `limit` 1 … 2,000 (default 500) select native rows `[offset, offset + limit)`; an offset at or beyond the last row returns an empty window (the existing convention).
- Bounds: at most 256 channels, at most 250,000 cells (`limit × channels`), `name` 1 … 512 characters; a duplicate `(kind, name)` is refused.
- Validation and errors: unknown workspace or source → 404 `source_not_found` (the workspace registry is the only membership authority; a blank workspace id → 400); unknown channel →
  404 `channel_not_found`; a name of the other kind → 400 `channel_not_analog` / `channel_not_digital`; `calculated` → 422 `unsupported_table_signal` (S8); duplicate → 422
  `duplicate_table_channel`; row / size bounds → 422 `invalid_table_window` or the schema's own 422; a time axis that cannot be carried exactly (non-finite, or beyond ±2^53 ns ≈ 104 days
  from the origin) → 422 `unsupported_time_axis`. The existing authentication and error conventions are reused; there is no separate security model.

### 15.2 Response

```json
{ "source_id": "...", "offset": 0, "limit": 500, "returned_row_count": 500, "total_row_count": 32693,
  "time": { "kind": "absolute" | "time_of_day" | "elapsed", "time_basis": "verified_utc" | "verified_local" | "source_timezone" | "unknown" | null,
            "time_reference_revision": 0, "elapsed_reason": null | "clock_unverified" | "no_clock_reference",
            "origin_epoch_s": 1772791500, "origin_frac_ns": 123456000, "origin_time_of_day_ns": null,
            "total_row_count": 32693, "elapsed_ns_min": 0, "elapsed_ns_max": 6538400000, "monotonic": true,
            "has_duplicate_timestamps": false, "min_step_ns": 200000, "fraction_digits_exact": 6 },
  "elapsed_ns": [0, 200000, ...] | null,
  "columns": [ { "kind": "analog", "name": "...", "unit": "kV", "values": [12.5, null, 0.0, ...], "exceptions": [ [1, "nan"] ] } ] }
```

- Values are the recording's stored values exactly (no decimation, interpolation, averaging, forward fill, nearest-sample substitution, Per-Unit or CT/VT conversion, Waveform
  offset or t0); a digital value is an integer. JSON floats are the shortest round-trip text (Python `repr`), so a double survives the round trip bit for bit.
- Value state: `null` plus an `exceptions` entry `[row_in_window, state]`, state `nan` | `pos_inf` | `neg_inf` | `invalid` | `missing` (§6.5). No `NaN` / `Infinity` literal is ever sent.
- Time: a row's native timestamp is `origin + elapsed_ns[i]`, all integers a JavaScript number holds exactly. `absolute` — the canonical UTC start from the shared authority
  (`source_timestamp_utc` / `effective_timing_reference`) as whole epoch seconds plus a 0 … 999,999,999 ns remainder; `time_of_day` — `origin_time_of_day_ns`, no date; `elapsed` —
  seconds since the recording's own origin (a recorder clock with an unverified basis is not shown as an absolute time). `time_reference_revision` changes whenever the user assigns
  or clears a clock interpretation, so a cached copy can be recognised as out of date. `fraction_digits_exact` and `min_step_ns` let the page choose one consistent digit count.
  `elapsed_ns` is omitted when `include_timestamps` is false.
- The recording-wide `time` block is computed once per recording and revision (one pass over the time axis; cached on a weak reference to the frame) and reused by every request.

### 15.3 Responsibilities

Backend (authority): native values, units, identity, native row order and count, the timestamp origin and offsets, the time basis and revision, sample validity. Frontend: which columns
are shown and their order, the visible window, formatting, scroll position, the bounded caches, loading / empty / error states. The frontend never re-derives a value, a timestamp or a time basis.

### 15.4 Frontend behaviour built on it

- `table-data.js`: chunks of 500 rows `[PROPOSAL]`; one request per (chunk, missing columns), at most 64 columns per request `[PROPOSAL]`, at most 4 requests in flight `[PROPOSAL]`; pending
  work is replaced by every window change and obsolete requests are aborted; a response is applied only to the store generation that asked; caches are bounded (3,000,000 value cells and
  1,000,000 timestamps `[PROPOSAL]`), evict the oldest data not on screen, and are dropped on source removal, workspace reset, a catalogue `updated` event or a response whose revision / kind /
  total disagrees.
- `table-grid.js`: fixed 22 px rows `[PROPOSAL]`, two spacer rows and only the rows near the viewport (overscan 8); an exact scroll range up to 8,000,000 px `[PROPOSAL]` (below every browser's
  scroll-height limit, Firefox's being the lowest at about 17.9 million px), above which the scroll position maps linearly onto the row range so the first and the final native row are always
  reachable; no third-party grid, no column virtualisation (not needed in measurement).

## 16. Table toolbar architecture and S4 time controls [DECISION, 2026-12-06 — DEC-221 Amendment 5; the implementation details are recorded in the S4 record]

**Governing principle [DECISION].** Every displayed table owns its own controls, regardless of whether it represents an individual recording or a future synchronised recording group. This supersedes every earlier proposal for global Table time filtering and global Go to Time navigation; the superseded global controls are not implemented.

| Level | Controls | State |
|---|---|---|
| Workspace | Synchronise | present, disabled until S5 |
| Individual table | From, To, Apply, Reset, Go to Time, Export | From / To / Apply / Reset / Go to Time active in S4; Export active in S6 (popover: format, range; status line; native download) |

- **Placement [DECISION].** A compact toolbar row directly under the table's recording-identification header (recording or substation name, trigger timestamp, channel count), inside that table's top panel and outside the virtualised sample region. From, To, Apply and Reset towards the left; Go to Time and Export towards the right; a single row at sufficiently wide viewports; a responsive wrap without clipping and without workspace-level horizontal scrolling at narrower widths. Existing control styles, spacing, typography and theme tokens; no cards, decorative panels or settings screens. With no displayed table there is no table toolbar; the workspace-level Synchronise control keeps its existing region. No Waveform / Table workspace toggle.
- **Independence [DECISION].** Every operation affects only the table whose control was used: filtering, resetting, Go to Time and an invalid input never touch another table. Nothing propagates between independent recording tables automatically.
- **Time basis [DECISION, O-7 revised].** A table uses its own authoritative basis: verified absolute (display-timezone calendar date and time, fractional seconds, cross-midnight), authoritative Time-of-Day (no manufactured date; native chronology preserved; a repeated clock time is reported as ambiguous, never guessed), or elapsed seconds (also used where an absolute clock is unverified). No time-reference selector; the basis is identified once, under the table's Timestamp column header (UAT-002, DEC-221 Amendment 6: the toolbar carries no duplicate label beside Reset; the From / To / Go to Time inputs still name it in their accessible labels and placeholders).
- **Semantics [DECISION].** Inclusive native interval `From ≤ timestamp ≤ To`; no interpolation, synthetic rows, boundary substitution, downsampling or resampling; both bounds required; From > To rejected and never swapped; an invalid input never replaces a previously valid applied range; a range with no native sample keeps the table and its toolbar and shows a no-samples state; Reset restores the complete native duration of that table only; Go to Time navigates to the nearest native sample, the earlier of two equally near samples, within the table's current filter, never alters the filter, and leaves the position unchanged with a clear message when the time is outside the displayed range.
- **Future compatibility [DECISION].** The same control hierarchy serves an independent recording table and a future synchronised recording-group table. S4 implements no synchronised group, timestamp union, coincidence resolution, cross-recording merge, synchronisation-state conversion or synchronised export; how independent filters transfer to or from synchronised mode is an S5 decision.
- **Excluded from Table filtering and navigation [DECISION].** Waveform manual placement offsets, event-relative `t0` and Cursor A.

## 17. S4 time-resolution contract and per-table behaviour [FACT, as built 2026-12-06; parameters marked PROPOSAL are implementation choices]

Additive over section 15. `GET .../sources/{id}/table`, Split View and `POST .../table-window` are not changed (a byte-for-byte test guards the first two). Code:
`backend/app/services/table_time_service.py`, `backend/app/schemas/table_time.py`, the two routes in `backend/app/api/v1/sources.py`, six additive error codes in `errors.py`;
`frontend/table-time.js`, the range / scroll additions to `frontend/table-grid.js`, the input-text helpers in `frontend/table-format.js`.

### 17.1 Endpoints

`POST /api/v1/workspaces/{workspace_id}/sources/{source_id}/table-range` — the native rows with `start ≤ timestamp ≤ end` (inclusive).
`POST .../table-nearest` — the native row nearest a time among a table's current rows. Both are read-only; POST only because the times are a body.

A time is sent **in the table's own basis**, as exact integers (never a floating-point epoch):
`{"kind":"absolute","epoch_s":<whole UTC seconds>,"frac_ns":0..999999999}` | `{"kind":"time_of_day","time_of_day_ns":0..86399999999999}` | `{"kind":"elapsed","elapsed_ns":<int>}`.

```json
POST table-range    { "start": <time>, "end": <time>, "expected_time_reference_revision": 0 }
  -> { "source_id", "time_reference_revision", "kind", "total_row_count",
       "row_start", "row_end", "row_count", "from_elapsed_ns", "to_elapsed_ns", "first_elapsed_ns", "last_elapsed_ns" }
POST table-nearest  { "target": <time>, "row_start": 0, "row_end": null, "expected_time_reference_revision": 0 }
  -> { "source_id", "time_reference_revision", "kind", "total_row_count",
       "status": "found" | "outside_range" | "no_rows", "row", "elapsed_ns", "requested_elapsed_ns",
       "coverage_first_elapsed_ns", "coverage_last_elapsed_ns" }
```

- `[row_start, row_end)` is half-open; `row_end == row_start` is an interval holding no native sample (never an error). `first_elapsed_ns` / `last_elapsed_ns` are the native timestamps of the first and last row inside the interval.
- `from_elapsed_ns`, `to_elapsed_ns` and `requested_elapsed_ns` are `null` when beyond ±(2^53 − 1) ns (about 104 days): a bound typed in another year resolves exactly on the server (Python integers) but is not echoed as a number a browser would round.
- `table-nearest` searches rows `[row_start, row_end)` (default: the whole recording). A time before the first or after the last of those rows' timestamps returns `outside_range` and **no row**; an empty interval returns `no_rows`. Inside the coverage the nearest native timestamp wins, an equally near pair resolves to the **earlier** sample, and a timestamp shared by several rows resolves to the first of them.

### 17.2 Native interval resolution

`build_time_info()` (S3) decides the basis, origin, `time_reference_revision` and the recording-wide axis profile, once per recording and revision. If the profile says the integer-nanosecond axis (`round(t × 1e9)`, the same key every shown timestamp uses) is **non-decreasing**, lookups are **binary searches directly on the native time array** — O(log n) per request, no copy and no timestamp array sent to the browser. Safe handling: a non-monotonic axis → 422 `table_time_axis_not_ordered` (never answered from an unsorted array); an axis not representable exactly → the existing 422 `unsupported_time_axis`; duplicate timestamps are allowed (an inclusive range keeps every duplicate, a nearest lookup returns the first).

| Basis | How the time is resolved |
|---|---|
| `absolute` | `elapsed = (epoch_s − origin_epoch_s) × 10⁹ + frac_ns − origin_frac_ns`, in Python integers. The browser turns the typed display-timezone wall clock into the instant (shared DEC-122 formatter); no timezone is handled on the server. |
| `elapsed` | the integer nanoseconds given. |
| `time_of_day` | the clock repeats every 24 h; the occurrence inside the recording's elapsed extent (range) or inside the table's current coverage (Go to Time) is used. Exactly one → resolved (a recording that crosses midnight keeps its chronology); none → `table_time_outside_coverage` (range) or `outside_range` (Go to Time); several → `table_time_ambiguous`. No calendar date is ever manufactured. |

A time of another basis than the table's is refused (422 `table_time_basis_mismatch`): nothing is reinterpreted. A different `expected_time_reference_revision` is refused (409 `table_time_reference_changed`). Both bounds are required (`invalid_table_time_range`); From later than To is `invalid_table_time_range` and is never swapped; From equal to To selects the samples at exactly that instant.

### 17.3 Per-table state and behaviour (frontend)

- **State** (one object per table id = recording source id, in `table-time.js`; nothing persisted, nothing shared with the Waveform): the From / To drafts; a `dirty` flag; the applied range (the user's exact From / To, the resolved `[rowStart, rowEnd)`, the revision and basis it was resolved under); the Go to Time popover; a feedback message; two request lifecycles (Apply, Go to Time), each with an abort controller and a token. The rows are restricted in `table-grid.js` (`range`), which keeps addressing data by **native** row: logical positions start at 0, but a row's key, its `data-row` attribute, the cache lookup and every request are native.
- **Initialisation `[PROPOSAL]`**: when the first answer arrives, From and To show the recording's complete native coverage (first and last native timestamp, written with the recording's own fractional digits). Nothing is applied until Apply; the table says `data-time-filter="none"`, and an applied range is shown by an accent border on both boxes and the one-line note.
- **Apply `[PROPOSAL]`**: validates both texts (calendar date, clock value, at most 9 fractional digits, display-timezone clock changes, From ≤ To where the basis allows the check), sends one request (a newer Apply aborts the older), and on success restricts the grid and returns the view to the **beginning** of the range. The boxes are rewritten to exactly what is in force. An invalid entry or a failed request changes nothing that was applied.
- **Reset `[PROPOSAL]`**: lifts the restriction of this table only, aborts an Apply in flight, restores the coverage in the boxes and returns to the beginning of the complete recording; channels, column order and table order are untouched.
- **Go to Time `[PROPOSAL]`**: a small popover under the button (Enter submits, Escape or an outside click closes). On `found` the target row is placed at the top of the viewport (exact below the scroll-scaling threshold; in the scaled geometry the inverse map is corrected pixel by pixel so the row is visible) and highlighted until the user scrolls; the filter, the boxes and every other table are untouched. On `outside_range` the popover stays open with the coverage and the table does not move.
- **Lifecycle `[PROPOSAL]`**: a table's state lives and dies with its container: it survives channel changes (while a channel remains), sidebar search, expand / collapse and page navigation; the final channel's deactivation removes the table, its state and its in-flight requests, and a recreated table starts with its full range. A changed time reference (`updated`), revision or row count **clears** the range with a visible message (never reinterpreted); a display-timezone-only change redraws the same instants in the new zone and keeps the rows.
- **Unusable states**: no loaded sample data → controls disabled with a reason; a non-monotonic axis → controls disabled, the data still shown, the reason in the note; Export is available once the table's samples have loaded and is refused with a reason for a table that contains a calculated channel (until S8), an empty applied range, a synchronised table that is being updated, or a request beyond a format or resource limit.

**[DECISION, 2026-12-07 — DEC-221 Amendment 12]** The synchronised-table frontend design decisions D1–D8 (global Synchronise mode, layout and group identification, column headers and ordering, mixed composition, missing-sample and numerical states, interaction states, loading and failure presentation, request coordination) are approved; S5b implements them on the validated S5a-1 backend. The implementation map is in [TABLE_PAGE_REDESIGN_S5B_2026-12-07.md](TABLE_PAGE_REDESIGN_S5B_2026-12-07.md).

**[DECISION, 2026-12-07 — DEC-221 Amendment 13]** The S5b closure decisions B-C1 to B-C8 (authoritative-relationship continuity and lineage, timing-correction detection, previous-result retention, the workspace-local mode and the hidden-page rule, genuine end-to-end verification, actual visual evidence, a sanitised replay candidate) are approved and implemented; record: [S5b final closure](TABLE_PAGE_REDESIGN_S5B_CLOSURE_2026-12-07.md).

**[DECISION, 2026-12-09 — DEC-221 Amendment 14]** S5b accepted COMPLETE at `453d380`; the S5c methodology P1–P8 (measure first, then optimise; evidence-driven governance) is approved. **[FACT, 2026-12-10]** The S5c measurements found no defect in the synchronised-table semantics; wide tables (80 columns and above) cost about 10 µs of main-thread time per rendered cell per render, which is the single scalability limit proposed for a design decision (column windowing, OP-F1). See the [S5c record](TABLE_PAGE_REDESIGN_S5C_2026-12-09.md).

**[FACT, 2026-12-10 — S5c-6, DEC-221 [Amendment 15](DECISIONS.md#amendment-15-2026-12-10-s5c-6--s5c-report-reviewed-d-1-to-d-4-and-op-b2-decided-s5c-6a-to-s5c-6d-final-optimisation-and-closure-authorised)]** A table of many channels draws only the channel columns near the viewport (OP-F1A): the logical column model, the `<colgroup>`, the table width and the scroll extent are complete; one gap cell stands for the columns outside the rendered run; `aria-colcount` states the logical width and `aria-colindex` is set only on a partial run; horizontal scrolling makes no data request. **[DECISION, 2026-12-11 — DEC-221 [Amendment 17](DECISIONS.md#amendment-17-2026-12-11-s5c-6--s5c-6-report-accepted-subject-to-f-1-remaining-performance-observations-dispositioned-f-1-correction-authorised-as-a-consistent-scroll-geometry-seven-recording-instrumentation-separated)]** In the scaled vertical geometry (more than 363,636 rows at 22 px per row against the 8,000,000 px limit) the **complete final native row is visible at the end of the scroll range and the physical scroll height is exact and stable**; the scroll position maps monotonically onto the rows, the window is lifted over the last 176 px so that the final row ends at the end of the extent, and Go to Time, the timestamp anchor and the scroll map are one consistent geometry (a Go to Time target is completely visible — the second row over the lifted stretch; a restored anchor is a fixed point). See the [closure addendum](TABLE_PAGE_REDESIGN_S5C_CLOSURE_2026-12-10.md#18-final-targeted-closure-addendum-f-1-corrected-2026-12-11).


## 18. S7 column presentation, cell selection and copy [DECISION, 2026-12-12 — DEC-221 Amendments 24 and 25; FACT as built, see the S7 record]

* **Columns.** Each channel column has its own width (default 152 px, 60–600 px); the Timestamp column is frozen, logically first and resizable (120–600 px). Widths are workspace-local, keyed by the channel's stable identity and by the table / group context for the Timestamp; the order is per logical table or coherent synchronised group (S5 lineage), applied once in the workspace's column list, so the grid, the data layer, the selection, the clipboard and the S6 export read one order. Nothing is persisted; a workspace reset clears it. Interactions: header-boundary drag, double-click fit (header and cached values only), header drag to reorder (edge auto-scroll), and a keyboard / menu alternative for each. No permanent toolbar control.
* **Selection.** A logical rectangle (native rows, stable column keys), one table at a time, cleared whenever its meaning cannot be guaranteed and kept through scrolling, width changes, Go to Time and navigation; a temporary `N rows × M columns` summary.
* **Copy.** Tab-separated text of the selected cells: values only by default, headers on request, the canonical S6 timestamp text (proven equal to the backend's), round-trip numbers and the Table's tokens, at most 250,000 cells and 16 MiB, all or nothing, cached cells first and a bounded read-only retrieval of the rest.
* **Deferred:** whole-row and whole-column selection, persistence across reloads.

## 19. S8 calculated channels in the Table [DECISION, 2026-12-12 — DEC-221 Amendment 30; FACT as built, see the S8 record]

* **Ownership and placement.** A calculated channel is a column of its reference recording's table (the stored `reference_source_id`); the Table sidebar lists it in a Calculated channels group inside that recording's node; activation needs no native channel; a synchronised table gathers it through the same union index and a recording with only calculated columns is a participant.
* **Retrieval.** The additive `calculated` request kind (by the calculated channel's id) on the S3, S5 and S6 contracts: a retained result is read, never recalculated; its reference axis, timing, calibration provenance, staleness and result revision are validated per column; a result that may not be shown answers per column with a reason and no values.
* **Presentation.** Values in the channel's native engineering units; the existing sample states; header "f" mark and a concise informational tooltip; an amber flag for a current exploratory result; *Stale — recalculation required*, *Unavailable* and *Calculating…* are shown instead of numbers and are never zero.
* **Copy and export.** Eligible calculated columns are copied and exported like any column (`[Exploratory]` in a header for an exploratory result; XLSX provenance rows); a selection or table containing a stale, unavailable or pending result is refused whole with the reason.
* **Time.** Table alignment stays exact canonical keys; the 300 ns calculation-engine tolerance is neither used nor changed in the Table.

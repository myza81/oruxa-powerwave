# Table Page — Design Specification

Authoritative reference for every Table-redesign implementation slice (S1 onward). Established by Slice S0
(2026-12-04, [TABLE_PAGE_REDESIGN_S0_2026-12-04.md](TABLE_PAGE_REDESIGN_S0_2026-12-04.md)); updated by Slice S1
(2026-12-04, [TABLE_PAGE_REDESIGN_S1_2026-12-04.md](TABLE_PAGE_REDESIGN_S1_2026-12-04.md)), which records the approval of O-1, O-2, O-6
and O-9 ([DEC-221 Amendment 1](DECISIONS.md#amendment-1-2026-12-04-slice-s1--o-1d4-o-2d3-o-6-and-o-9-approved)) and the implemented shell. Governing decisions:
[DEC-221](DECISIONS.md#dec-221--table-page-redesign-governing-decisions-d1d10-standalone-table-page-numerical-display-grouping-timestamp-calculated-channel-missing-value-and-sidebar-reuse-rules)
and [DEC-079 Amendment 1](DECISIONS.md#amendment-1-2026-12-04--standalone-table-page-multiple-and-synchronised-tables-sidebar-driven-columns-table-page-redesign-d1).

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
- Toolbar actions: Time Range, Reset, Synchronise, Go to Time, Export.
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
     representation noise (e.g. `12.700000000000001`). **[OPEN O-4 — decision mode UAT]** whether that noise is acceptable
     on screen, or the on-screen text should be shortened while copy/export stay exact. D2 as written already chooses
     shortest round-trip; this records the visible consequence.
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

### 6.5 Missing, zero and invalid values (D9) [DECISION] / representation [OPEN O-3]

Three distinct states, never conflated: **missing sample** → empty cell (also a merged-table cell with no native sample);
**valid numerical zero** → `0`; **invalid / non-finite value** (NaN, ±Inf) → an explicit invalid-value representation.
Missing native samples are never replaced with zero. The export must preserve the absent / invalid distinction.

**[FACT] Existing conventions:** the table endpoint maps NaN **and** ±Inf to JSON `null` and the page renders `null` as
"—" — so today missing and invalid are **conflated** (the current table has no structural-missing case, only non-finite).
The Waveform endpoints also send `null`. COMTRADE ASCII missing markers become NaN at import. The cleaned-CSV export
(DEC-084) writes an explicit null as the literal `null` and a blank/cleared cell as an empty field, and re-imports both.

**[PROPOSAL O-3]** Display: missing → empty; zero → `0`; NaN → `NaN`; ±Inf → `Inf` / `-Inf`, in a muted warning style with
a tooltip ("native sample present; value is not a finite number"). CSV export: missing → empty field; `0` → `0`; NaN →
`NaN`; ±Inf → `Inf` / `-Inf`. *Alternative:* reuse DEC-084's `null` literal for non-finite values (round-trips with the
existing re-upload but cannot distinguish NaN from Inf and reads as "user-marked null"). **Transport:** JSON cannot carry
NaN/Inf, so the new windowed endpoint must carry non-finite values explicitly (typed marker); the existing endpoint keeps
`null`.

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

### 8.2 Acceptance targets for later slices [PROPOSAL, not approved — O-10]

To be re-measured with the same harnesses on the same recordings in each slice:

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
| O-3 | D9 non-finite display/export tokens (recommend `NaN`/`Inf`; alternative `null`) | COMPARISON | S3 (display), S6 (export) |
| O-4 | D2 visible digit noise (e.g. `12.700000000000001`) acceptable on screen? | UAT | S3 |
| O-5 | Time-column text: canonical UTC instant formatted with the display formatter; precision shown (µs; ns when present) | ANALYSIS | S3 |
| O-6 | Fate of the existing Canonical Table View UI — **APPROVED 2026-12-04**: progressive replacement; retire only after parity + owner UAT; API/Split View preserved | closed | — (retirement gate: parity + UAT) |
| O-7 | Time-of-Day groups: may Table synchronise them (engine groups them; date-neutral Go-to-Time)? | ANALYSIS | S4 |
| O-8 | External-benchmark governance clarification (non-blocking; see S0 record §10) | — | — |
| O-9 | Frontend asset organisation and Dockerfile — **APPROVED 2026-12-04** (bounded; implemented in S1). Cache-busting: none added, see the S1 record | closed | — |
| O-10 | Performance acceptance targets (§8.2) | ANALYSIS | S3 |
| O-11 | "Reference button/badge" in the Table sidebar — **CLOSED 2026-12-05** (DEC-221 Amendment 2): omit the Reference badge/button, the placement-offset badge, PU reference status, Phase / Cur A / Cur B and other Waveform-only controls in the Table context; retain everything else (§3.1) | closed | — |
| O-12 | Sequencing against the unmerged `integration/calculated-channels-ic01` — **CLOSED 2026-12-05** (DEC-221 Amendment 2): continue from `8e27c04` without waiting; IC01 stays isolated and unmodified; intended landing order S0, S1, S2a, then IC01 reconciliation, subject to a fresh assessment and explicit integration approval (nothing integrated) | closed | — |

## 14. Implementation roadmap (refined by S0)

Phase 0 roadmap retained; adjustments are driven only by verified dependencies — see the S0 record §9 for the reasoning.
S1 shell (+ Dockerfile, loader, O-6, O-9) **[BUILT locally; interactive owner UAT consolidated with S2b/S3]** → **S2a** shared sidebar adaptation, zero Waveform change **[BUILT locally 2026-12-05, awaiting owner review; O-11 and O-12 closed]** (gate: S0 sidebar
baseline + HCG specs) → S2b Table-specific selection **[BUILT locally 2026-12-05, awaiting owner review]** → **S3** independent virtualised tables and
additive windowed API (**gate O-3/O-4/O-5/O-10**; contract kind-agnostic `raw|calculated` from day one) → S4 Time Range /
Go to Time (D6; O-7) → **S5** synchronised tables (**gate O-1, O-2, oracle tests**) → S6 export (gate O-3) → S7 standard
interactions → S8 calculated channels (additive full-resolution endpoint; channel-level provenance only) → S9 hardening and
final UAT.

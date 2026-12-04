# Hierarchical Channel Grouping — Slice 1, UAT refinement 01 (Waveform Available Channels)

**Date:** 2026-12-04. **Status:** **IMPLEMENTATION COMPLETE — OWNER UAT PASS.** Merged (PR #22, `8efeec6`) and deployed to DEV; owner UAT on DEV `8efeec6`: 10 passed, 0 failed, 0 not tested (see [Integration, DEV deployment and owner acceptance](#integration-dev-deployment-and-owner-acceptance)). The sections after that one are the implementation record as written before review and are kept unchanged.
**Branch / worktree:** `feature/hcg-s1-uat-refinement-01`, `D:\Programming\oruxa-powerwave\.local-data\hcg-s1`.
**Base:** `f329ac5` = accepted main and DEV baseline `eef2df2` (PR #21) plus the pending deployment-record documentation commit. Governing decision: [DEC-220](DECISIONS.md#dec-220--hierarchical-channel-grouping-fixed-event-date--substation--recording-navigation-and-its-common-event-date-convention) (structure, sticky headers, expansion and the event-date convention are unchanged by this refinement); [DEC-218](DECISIONS.md#dec-218--approved-decisions-are-binding-agents-consult-them-before-acting-and-preserve-them-agent-governance) applied.

Owner instruction: after reviewing the Waveform Analysis sidebar on DEV, refine it into a cleaner, more compact and visually continuous tree, following the owner-approved mockup. Frontend presentation only.

## Integration, DEV deployment and owner acceptance

**Integration.** [DONE] PR #22 (`feature/hcg-s1-uat-refinement-01`: functional `d640e60`, refinement record `4064d12`, and the pending deployment-record documentation `f329ac5`; it excludes the separate `acc01a5`) merged into `main` as merge commit **`8efeec6`**. CI was green on the PR and on the push to `main`. The automatic DEV deployment (run `47245841359`) succeeded: `/health` reports `8efeec6`; `/config.js` carries `featureFlags: { nominalFrequencyOverride: true, rmsDisplay: true }`; the served `index.html` is byte-identical to `main` (SHA-256 `05a152de6f6fd21f...`). A throwaway API smoke (one synthetic upload, source summary, `DELETE` 204) passed. The implementer did not verify the rendered UI on DEV; the owner's UAT below is that verification. PROD was not touched or inspected.

**Owner UAT on DEV `8efeec6` (2026-12-04).** All ten items passed; additional observations: none.

| # | UAT item | Result |
|---|---|---|
| 1 | Redundant recording metadata removal | Pass |
| 2 | Analog Channels intermediate level removal | Pass |
| 3 | Direct Voltage, Current and Digital grouping beneath Recording | Pass |
| 4 | Nested panel border and rounded container removal | Pass |
| 5 | Quantity group alignment, indentation and spacing | Pass |
| 6 | Individual channel presentation | Pass |
| 7 | Show all / Hide all functionality | Pass |
| 8 | Digital channel subgroups and functionality | Pass |
| 9 | Three-level sticky headers | Pass |
| 10 | Scrolling and navigation responsiveness | Pass |

Overall: **10 passed, 0 failed, 0 not tested.**

**Acceptance decision.** [DECISION] (owner, 2026-12-04) HCG Slice 1 — UAT Refinement 01 is recorded as **IMPLEMENTATION COMPLETE — OWNER UAT PASS**. The delivered Waveform Available Channels visual design is accepted as the **reference for subsequent hierarchical channel-list enhancements**. No new DEC number was assigned for this acceptance; it is recorded here, in CURRENT_STATE and in HANDOFF.

**What the acceptance does and does not establish.**

- **Responsiveness (item 10):** practical owner acceptance of navigation and scrolling responsiveness on DEV. It is **not** a claim that formal performance measurements were verified: the sidebar-rebuild and scroll-frame figures in the Verification section below are local headless-browser observations by the implementer, not DEV measurements, and no owner-defined performance budget has been verified.
- **Digital level (item 8):** the open mockup question below (whether `Digital (N)` keeps its Triggered / Never Triggered / Spare level) is closed by the owner's pass of item 8: the delivered structure stays. The mockup-availability caveat in that section is historical.
- **Scope:** the ten items cover Waveform Available Channels. This acceptance records no separate result for the Recording Details list or the DEC-220 event-date behaviour, which stay as recorded in [the Slice 1 record](HIERARCHICAL_CHANNEL_GROUPING_S1_2026-12-03.md).
- **Verification results are unchanged and preserved:** the focused browser run (15 specs) was **112 passed / 1 failed**, the failure being the already-recorded baseline failure `sampling-rate-format.spec.js:24`; no full backend or full browser regression was run. See Verification below.
- **Separate, since owner-accepted:** `acc01a5` (`feat(recording-details): drop date/time from the recording list description line`, branch `feature/hcg-s1-rd-label-simplify`) is **owner-accepted (2026-12-04)** and integrated for DEV UAT by cherry-pick onto `integration/hcg-s1-rd-label-20261204` (from `8efeec6`, with this acceptance documentation); both original branches and commits are preserved. The Recording Details list keeps the Event date > Substation > Recording hierarchy, icons and styling, the Trigger clock, the original filename and a second line of file format, duration and sampling rate; the redundant start timestamp and time-basis qualifier are removed from the list (full precision stays in the tooltip and Recording Info, where the timestamp badge and modal are unchanged). The only integration conflict was test-only (`time-reference-interpretation.spec.js`): PR #22's Waveform-sidebar assertion (no time identity) and `acc01a5`'s list assertion are both kept, plus a positive Recording Info assertion of the user-assigned time identity. Frontend and tests only; no timestamp authority, interpretation eligibility, Waveform Available Channels, Calculated Channels, Upload New styling or DEC-220 Amendment 1 change. It was not covered by the ten-item UAT above; its Recording Details UAT is separate.
- **Decisions preserved:** [DEC-220](DECISIONS.md#dec-220--hierarchical-channel-grouping-fixed-event-date--substation--recording-navigation-and-its-common-event-date-convention) and its Amendment 1 are unchanged; Amendment 1 (the future timestamp-presentation convention) is still not implemented. [DEC-218](DECISIONS.md#dec-218--approved-decisions-are-binding-agents-consult-them-before-acting-and-preserve-them-agent-governance) applied; the earlier conditional UAT records (Recording Timestamp Verification, RMS, Nominal Frequency) are untouched.

## What changed (Waveform Available Channels only)

| Instruction | Implementation |
|---|---|
| Remove the metadata beneath each recording header (counts, rate, duration, start-time identity) | `wwRenderSourceRecordingHtml` no longer renders `.source-recording-info` (`.source-recording-meta` + `.source-recording-time-identity`). The header keeps the recording icon, the Trigger clock, the optional file name and the REFERENCE / offset badge. The data stays in Recording Details; `wwFormatSourceSummaryLine` / `wwFormatSourceTimeIdentity` are untouched (Event Reconstruction and the Recording Details list still use them). |
| Remove the "Analog Channels" level | `renderAnalogGroup` returns the quantity groups (Voltage, Current, Frequency, Power, …) as siblings; they are direct children of the recording. Grouping, order, `data-subgroup` and `data-expand-key` are exactly the previous sub-group ones (so the engineer's expansion state is preserved across the change within a session). The quantity classification (`engineering_type`, `ANALOG_GROUP_ORDER`) is not touched. |
| "Digital (N)" as a direct child of the recording | `renderDigitalGroup` renders one `Digital (N)` quantity group (still default-collapsed). Its backend Triggered / Never Triggered / Spare classification, each with its own Show all / Hide all, stays one level beneath it (see Deviations). The "Digital Channels" wrapper label is replaced by the quantity group. |
| No nested panel | Scoped to `#channelGroups`: no border, radius, margin, wrapper padding or tinted band on the quantity groups; flat full-width rows; the indentation is the row's own left padding (level 3 for a quantity group, 4 for a Digital classification — the same 8 px step as date / substation / recording); one chevron column; compact rows (`--hcg-row-h`, 1.7 rem); a subtle `--panel-border` separator between consecutive quantity groups and under each open recording; no per-channel-row separators; compact channel cells aligned under the group name. |
| Remove the "Channel" column heading | `renderChannelTable` gained `opts.hideLabel`: the label is kept for assistive technology (`.ww-visually-hidden-label`) but not painted. The analog tables keep their Phase / Cur A / Cur B heading cells (so those columns stay labelled); the digital tables, whose only column is Channel, have no header row at all and carry `aria-label="Channel"`. |
| Quantity group header | chevron, name, count (existing `.count-badge` secondary colour), and the existing `.group-toggle-btn` Show all / Hide all pushed to the right edge by `margin-left: auto`. Behaviour of the control is unchanged (`wwSyncChannelBrowserDisplayState`, `wwToggleChannelGroupDisplay`). Digital has no group-level button (as in the mockup text); its classes carry theirs. |
| Sticky headers | Unchanged: date, substation and recording stay native `position: sticky`; quantity groups and channels scroll beneath them; no extra sticky level, no scroll listener, one scroll container. |
| Search | The Digital quantity group is now hidden when it has no match (a header with no visible rows would otherwise stay on screen); clearing restores it. Everything else is the existing behaviour. |

Files: `frontend/index.html` only for product code. No backend, API, engine, timestamp-authority, Time Groups, Calculated Channels, Recording Details or Event Reconstruction change. Event Reconstruction keeps its own `details.channel-group` "Analog Channels" tree (a different surface, out of scope).

## Verification

**Results (2026-12-04).** Static frontend tests (`backend/tests/test_frontend_*.py`, 72 files): the complete run before the test adaptations found exactly the three tests the refinement legitimately changes (2,337 passed / 3 failed); after adapting them the four affected files pass (43 passed). Focused browser run (15 specs: the Slice 1 spec, the new UAT spec, the adapted specs, selection / Show all / context-menu / presentation / notation / Event Reconstruction / smoke / `playback_waveform_ownership`): **112 passed / 1 failed**; the failure is `sampling-rate-format.spec.js:24`, the already-recorded baseline failure (the CSV upload step fails before reaching the step adapted here, so that adapted step did not run; the formatter itself is covered by the static test). Slice 1 spec: 13 / 13 passed unchanged, including the sticky-owner test and the 60 x 48 performance observation (sidebar rebuild 725 / 949 / 735 ms against the earlier 540-800 ms; scroll-frame median 16.9 ms, p95 24.3 ms, max 35.2 ms over 182 steps; the earlier 183 ms outlier did not recur). Scrolling produced zero tree mutations. No full backend or full browser regression was run (not required by the instruction; no material functional change found). Not run on DEV.

Tests added or adapted:

- New `browser-tests/hierarchical-channel-grouping-uat01.spec.js` (7 tests): metadata removed and header contents kept; no Analog Channels level and quantity groups as direct children with counts equal to their rows and the existing default open state; flat styling (no border / radius / band / separators, Channel heading not painted, digital tables headerless); equal indent steps, one chevron column, right-aligned Show all, compact rows, channels aligned under the group name; Show all / Hide all, channel selection, expand / collapse, expansion state across a real tree rebuild, search and clearing; only three sticky levels, correct stacked owners deep inside long groups, no tree mutation while scrolling; narrow widths (320 / 280 / 240 px) with no overflow; light / dark evidence screenshots.
- `browser-tests/support/synthetic_comtrade.js`: optional `digital` channels (test data only; default unchanged).
- Adapted without weakening: `backend/tests/test_frontend_multi_source_sidebar.py` (wrapper removed, defaults kept, metadata absence, painted-heading and non-sticky guards), `test_frontend_recording_time_identity.py` (the sidebar no longer renders the identity; the shared formatter and CSS remain); `ben5k-timezone`, `time-reference-interpretation` and `sampling-rate-format` browser specs (their sidebar-metadata assertions now assert the absence there; the same values stay asserted in Recording Details, and the sampling-rate formatter is asserted directly), `event-reconstruction.spec.js` (the Waveform analog sub-group selector).

Evidence: `docs/project-memory/evidence/hierarchical-channel-grouping-s1-uat-refinement-01/` (collapsed, Voltage expanded, sticky within Current, sticky Voltage → Current, Digital, narrow 240 px; light and dark except the narrow one).

## Deviations from the mockup, interpretations and limitations

- **The mockup image itself was not available to the implementer** (the instruction's attachment did not arrive as a file); the layout follows the written instruction and its text mock-up. Any visual difference to the image is therefore possible and should be raised at review.
- **Digital keeps its classification level.** The instruction shows `Digital (228)` over "individual digital channels"; the existing Triggered / Never Triggered / Spare classification and its per-class Show all are existing, backend-classified behaviour that the instruction says not to change, so they stay one level under `Digital (N)`. If the mockup has the 228 channels directly under Digital, that is a further, separate change (it would drop the per-class controls).
- **Default expansion is unchanged:** analog quantity groups start open, Digital starts collapsed (the instruction preserves "Expansion state management"). The collapsed-groups screenshots set that state explicitly.
- A recording with no analog (or no digital) channels renders no group for it instead of an empty "Analog Channels (0)" wrapper; a recording with neither shows "No channels in this recording."
- At a 240 px sidebar the Cur B column of the analog tables is reached by the existing horizontal scroll of the group body (`overflow-x: auto`), as before; nothing overflows the sidebar itself.
- Timestamps: the Trigger shown in the recording header and the DEC-220 date convention (and its approved future Amendment 1) are untouched.

## Governance compliance statement (acceptance documentation, 2026-12-04)

Documents consulted: project-memory README, CURRENT_STATE, HANDOFF, DECISIONS (DEC-218, DEC-220 and Amendment 1), AGENTS.md and this record. Established decisions preserved: DEC-220 and Amendment 1 unchanged; DEC-218 applied. Approved decision amendments: none; no existing policy has changed. Unresolved conflicts: none; `acc01a5` remains a pending owner review item and DEC-220 Amendment 1 remains approved-but-unimplemented. Deviation from the authorised scope: none (documentation only; no production code, no tests).

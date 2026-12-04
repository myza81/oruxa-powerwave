# Hierarchical Channel Grouping, Slice 1 — closure

**Date:** 2026-12-04. **Status:** **IMPLEMENTATION COMPLETE — OWNER UAT PASS.**
**Accepted main and DEV baseline:** `91122fa` (PR #23). **Deployment-record documentation:** `149453b` (local, carried into this branch as `7baa3d9`).
**Governing decisions:** [DEC-218](DECISIONS.md#dec-218--approved-decisions-are-binding-agents-consult-them-before-acting-and-preserve-them-agent-governance), [DEC-220](DECISIONS.md#dec-220--hierarchical-channel-grouping-fixed-event-date--substation--recording-navigation-and-its-common-event-date-convention) and Amendment 1 (all preserved).

## What is closed

HCG Slice 1 comprises two owner-accepted parts:

| Part | Surface | Owner UAT | Record |
|---|---|---|---|
| Waveform Available Channels, UAT Refinement 01 | Waveform sidebar | DEV `8efeec6`: 10 passed, 0 failed, 0 not tested | [HIERARCHICAL_CHANNEL_GROUPING_S1_UAT_REFINEMENT_01_2026-12-04.md](HIERARCHICAL_CHANNEL_GROUPING_S1_UAT_REFINEMENT_01_2026-12-04.md) |
| Recording Details (hierarchy and simplified recording label, `acc01a5`) | Recording Details list | DEV `91122fa`: 11 passed, 0 failed, 0 not tested | this document |

Together: **IMPLEMENTATION COMPLETE — OWNER UAT PASS.**

## Recording Details owner UAT on DEV `91122fa` (2026-12-04)

| # | UAT item | Result |
|---|---|---|
| 1 | Event Date → Substation → Recording hierarchy | Pass |
| 2 | Calendar, building and recording icons | Pass |
| 3 | Date, substation and recording sorting | Pass |
| 4 | Simplified recording label with format, duration and sampling rate | Pass |
| 5 | Indentation, spacing and visual appearance | Pass |
| 6 | Recording selection and metadata display | Pass |
| 7 | Timestamp verification badge and modal | Pass |
| 8 | Expand All / Collapse All | Pass |
| 9 | Two-level sticky headers | Pass |
| 10 | Search and filtering | Pass |
| 11 | Navigation and scrolling responsiveness | Pass |

Overall: **11 passed, 0 failed, 0 not tested.** Additional observations: none.

## Acceptance decision

[DECISION] (owner, 2026-12-04) Recording Details and Waveform Available Channels are the **accepted reference implementations for subsequent hierarchical channel-list enhancements**.

## What the acceptance does and does not establish

- **Responsiveness (item 11, and item 10 of the Waveform UAT):** practical owner acceptance on DEV. It is **not** formal performance-budget verification. The rebuild and scroll-frame figures recorded earlier (Recording Details rebuild 540–800 ms with 60 recordings × 48 channels, one 183 ms scroll-frame outlier) are the implementer's local, headless, preliminary observations; no owner-defined performance budget has been verified.
- **Automated verification limitations are preserved as recorded:** the Slice 1 consolidated browser run was 889 passed / 5 skipped / 3 failed (two baseline failures and one load-dependent flake, `pulu-auto-reference.spec.js:605`), so it was not entirely green; the UAT Refinement 01 focused run was 112 passed / 1 failed (baseline `sampling-rate-format.spec.js:24`); the `acc01a5` integration was verified by 66 static and 24 browser tests. **No full backend or full browser regression was run** for any HCG slice part.
- **Timestamp presentation:** the Slice 1 grouping date followed the displayed Trigger, so a user-assigned interpretation grouped by the raw date. That behaviour was an owner-acknowledged interim state; DEC-220 Amendment 1 resolves it, and is implemented in [TIMESTAMP_DISPLAY_STANDARDISATION_2026-12-04.md](TIMESTAMP_DISPLAY_STANDARDISATION_2026-12-04.md) (not yet integrated or deployed).
- **Other channel selectors** (Event Reconstruction, Calculated Channels `integration/calculated-channels-ic01`, and others) are not converted. The unmerged `integration/calculated-channels-ic01` navigator derives its date differently and is aligned by its own workstream.

## Outstanding conditional records (unchanged)

Recording Timestamp Verification: PASS WITH CONDITIONS (unknown-basis editable dialog not owner-verified; no real declared-offset recording). RMS Waveform Toggle: conditional, DEV performance and remaining UAT rows open. Nominal Frequency: PASS WITH CONDITIONS pending the consolidated follow-up UAT. None of these is changed by this closure.

## Governance compliance statement

Documents consulted: project-memory README, CURRENT_STATE, HANDOFF, DECISIONS (DEC-218, DEC-220 and Amendment 1), AGENTS.md, the Slice 1 and UAT Refinement 01 records. Established decisions preserved: DEC-220 and Amendment 1 unchanged; DEC-218 applied. Approved decision amendments: none; no existing policy has changed. Unresolved conflicts: none. Deviation from the authorised scope: none (documentation only).

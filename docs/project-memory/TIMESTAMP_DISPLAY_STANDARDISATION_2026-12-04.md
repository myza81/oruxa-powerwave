# Timestamp Display Standardisation (DEC-220 Amendment 1)

**Date:** 2026-12-04. **Status:** implemented locally; **not pushed, merged or deployed; awaiting owner review.**
**Branch / worktree:** `feature/ts-display-std-20261204`, `D:\Programming\oruxa-powerwave\.local-data\ts-display-std`.
**Base:** accepted main and DEV baseline `91122fa` plus the pending deployment-record documentation (`149453b`, carried as `7baa3d9`).
**Implementation commit:** `279a803` (frontend, tests, evidence). Closure documentation of HCG Slice 1: [HIERARCHICAL_CHANNEL_GROUPING_S1_CLOSURE_2026-12-04.md](HIERARCHICAL_CHANNEL_GROUPING_S1_CLOSURE_2026-12-04.md).
**Governing decisions:** [DEC-220](DECISIONS.md#dec-220--hierarchical-channel-grouping-fixed-event-date--substation--recording-navigation-and-its-common-event-date-convention) Amendment 1 (the approved convention), [DEC-122](DECISIONS.md) (one display timezone, one shared helper), DEC-218.

This is a frontend timestamp **presentation** correction, not a timestamp-engine enhancement.

## Convention implemented

- Unknown time basis, no user interpretation: the original raw recording timestamps (with the existing "(timezone unverified)" qualifier).
- Established basis, **including a user-assigned interpretation**: the effective timestamps in the application's configured display timezone.
- The hierarchy date (Recording Details and Waveform Available Channels) is the displayed Trigger's calendar date; the recording time label is the displayed Trigger's clock.
- The original timestamps stay immutable and visible in the Recording Timestamp dialog. The badge still shows the recording's time reference, not the display timezone.

## Code-path confirmation (the reported inconsistency)

| Piece | Location (`frontend/index.html`) | Finding |
|---|---|---|
| Shared formatter | `wwFormatSourceTimestamp(source, field, opts)` | **The inconsistency.** For any unknown basis it returned the raw digits plus "(UTC±hh:mm; user assigned)", even when the backend had already produced the effective instant. |
| Effective UTC authority | backend `source_timestamp_utc()` (`backend/app/domain/time_reference.py`), exposed as `start_time_utc` / `trigger_time_utc` on the source summary and channels timebase | Already returns the interpreted instant for an assigned unknown basis (`interpret_clock`). **Unchanged.** |
| Display timezone authority | `wwDisplayTimezone()` (`POWERWAVE_CONFIG.displayTimezone`, default `Asia/Kuala_Lumpur`) and `wwDisplayWallClockIso()` / `wwFormatEngineeringTimestamp()` | One Intl-based conversion; fraction digits copied verbatim. **Reused, unchanged.** |
| Recording Details Start / Trigger | `wwRdBuildRecordingInfoHtml` → `formatRecordingStartTime(s)` and `wwFormatSourceTimestamp(s, "trigger_time")` | Both go through the formatter. Fixed by the formatter change. |
| Recording Details hierarchy | `wwHcgTrigger(source)` → `wwHcgBuildHierarchy` → `wwRdRenderBrowser` | Reads the formatter's text; fixed by the formatter change. |
| Waveform Available Channels hierarchy | `wwHcgRenderSidebarHtml` (same `wwHcgBuildHierarchy`) | Same model; fixed by the same change. |
| Apply / Reset refresh | `wwApplyTimeReference` (dialog Apply and Preserve Raw Time) | Existing flow refreshes the sources and re-renders both lists; **unchanged**, verified to regroup. |
| Waveform time-group ruler | `wwRecordingDisplayStartTime(timebase)` | Already used the effective instant for an assigned basis. Unchanged; now consistent with the details panel. |

No second conversion authority was created and no UTC is derived in the frontend: the formatter reads only `<field>_utc` from the backend.

## Change

- `wwFormatSourceTimestamp`: an unknown basis **without** an interpretation returns the raw digits with "(timezone unverified)" (first); with an interpretation it falls through to the same `_utc` → display-timezone path every established basis uses. If an interpretation exists but no effective instant was supplied (the backend never does this), it keeps the labelled raw digits rather than inventing a value.
- New `wwTimestampZoneHint(source)`: the tooltip on the Start time value (and the dormant Recordings table cell) says "Shown in Asia/Kuala_Lumpur" for an effective value, "Recorder clock time; timezone unverified" for a raw one. The badge, its `title` ("Configure recording timestamp") and `aria-label`, and the Recording Timestamp dialog markup and text are **unchanged**.
- Comments updated (formatter, HCG header).

## Before and after (real backend, BEN clock fixture; display timezone Asia/Kuala_Lumpur)

Original Trigger `2026-10-16 18:03:14.535400`; assigned reference `UTC+00:00`.

| | Before (`91122fa`) | After |
|---|---|---|
| Start time (Recording Details) | `2026-10-16 18:03:14.035400 (UTC; user assigned)` | `2026-10-17 02:03:14.035400` |
| Trigger time | `2026-10-16 18:03:14.535400 (UTC; user assigned)` | `2026-10-17 02:03:14.535400` |
| Event date group (both lists) | `2026-10-16` | `2026-10-17` |
| Recording label (both lists) | `18:03:14.535` | `02:03:14.535` |
| Badge | `UTC+00:00` | `UTC+00:00` (unchanged) |
| Modal originals | `2026-10-16 18:03:14.035400` / `…535400` | unchanged |
| Backend `trigger_time` / `trigger_time_utc` | `2026-10-16T18:03:14.535400` / `…18:03:14.535400Z` | unchanged |

Preserve Raw Time returns the raw digits with "(timezone unverified)", the `2026-10-16` group and `18:03:14.535`. Assigned `UTC+08:00` (equal to the display timezone) reads the same digits as the original, which is correct, not a defect.

Screenshots in [evidence/timestamp-display-standardisation/](evidence/timestamp-display-standardisation/): `01` raw before assignment; `02` Recording Details after; `03` the dialog after (originals unchanged, effective in UTC); `04` Waveform sidebar after; `05`/`06` the **baseline** (`91122fa`) behaviour for the same assignment. `05` and `06` were produced by restoring the baseline formatter body in the page at run time over the same app, not from a separate build; `06` forces a sidebar re-render after the override.

## Verification

Distinguishing real backend evidence from frontend state simulation:

**Real backend (BEN clock fixture, an unknown basis), through the UI** — `browser-tests/timestamp-display-standardisation.spec.js`:
- Midnight crossing (`UTC+00:00`), Apply and Preserve Raw Time, both lists regrouped, recording identity, selection, channel identities and sticky headers preserved, originals and modal unchanged, tooltip, badge, start-to-trigger interval 500 ms.
- Offsets `+08:00`, `+14:00`, non-hour `+05:45`, negative `−05:00` and `−12:00`, `0`: the displayed Start, Trigger and hierarchy date equal an **independent oracle** (plain `Date.UTC` arithmetic, no code under test) and the backend's own `start_time_utc` / `trigger_time_utc` equal the oracle.
- Month rollover (31 Oct → 1 Nov) and year rollover (31 Dec 2026 → 1 Jan 2027).

**Frontend state simulation** (hand-built source objects; `_utc` fed from the oracle):
- 11 assigned cases: positive/negative, non-hour (`+05:45`, `−05:30`), month, non-leap February → March, leap day, year, and backward crossings; precision (fraction carried verbatim, compact ≤ 4 digits), the 500 ms interval, hierarchy date and clock.
- Unknown basis without interpretation (raw), the no-instant fallback, invalid and missing Trigger ("Unknown event date").
- Verified UTC, source timezone and **declared local offset (`verified_local`)**. **There is no backend fixture for a declared-offset recording, so that basis is simulation only** and no real declared-offset verification was performed.

**Existing coverage updated** (expectations that encoded the raw-digits display): `hierarchical-channel-grouping.spec.js` (event-date convention; the interim "follows the raw date" pin), `time-reference-interpretation.spec.js`, `recording_timestamp_badge_modal.spec.js`; a static guard in `test_frontend_display_timezone.py`.

**Results** (Windows laptop, Playwright run one spec at a time):
- New spec: 6 passed.
- Affected existing specs run together (`hierarchical-channel-grouping`, `recording_timestamp_badge_modal`, `time-reference-interpretation` incl. its three browser-timezone variants, `ben5k-timezone`, `rd1-ux3`, `event-reconstruction`, `timing-authority-invalidation`): **80 passed, 0 failed**.
- Static frontend files (`test_frontend_display_timezone`, `_recording_time_identity`, `_recording_events_metadata`, `test_user_facing_copy`, `_electrical_notation`, `_rich_label_composition`): 107 passed; with the new guard, `display_timezone` + `multi_source_sidebar` + `time_groups`: 47 passed.
- **No full backend or full browser regression was run** (none was required: frontend presentation change, no backend file touched).

## Other consumers of the shared formatter (checked)

| Consumer | Effect |
|---|---|
| Recording Details Start / Trigger rows | Changed as intended. |
| Recording Details and Waveform hierarchies | Changed as intended (regrouped by the displayed Trigger date). |
| `wwFormatSourceTimeIdentity` (compact; used only for a **not-eligible** Event Reconstruction record; eligible rows use `start_time_utc` through `wwErFormatStart`) | Takes the new path only if such a record has an assigned interpretation; the `event-reconstruction` specs pass unchanged. Not examined beyond that. |
| Dormant `renderRecordingsTable` / `renderRecordingDetails` (the retired Recording Events page) | Same formatter; no live screen renders them. |
| Waveform ruler, Time Group headers, cursors | Do not use this formatter (`wwRecordingDisplayStartTime`, already effective). |
| Backend, Time Groups, alignment, samples, sampling interval, duration, cursor/analyser maths, RMS, Per-Unit, Nominal Frequency | Not touched. |

## Items for owner review

1. **Provenance text removed from the value.** The "(UTC±hh:mm; user assigned)" suffix is gone from the Start and Trigger values, as for any established basis. The assignment is visible in the badge (`UTC+00:00`), the dialog's provenance line and the Start value tooltip (display timezone). No new control or label was added.
2. **Dialog not redesigned.** Its "Effective timestamps" are shown in UTC and the originals as recorded; it already separates original / recording time reference / effective. It shows no display-timezone row. If you want the display-timezone value stated there, that is a small UI addition I have **not** made.
3. **Unchanged limitation.** Real declared-offset (`verified_local`) recordings remain unverified against a backend fixture (existing Recording Timestamp Verification condition).
4. **Cross-workstream.** `integration/calculated-channels-ic01` (unmerged) has its own date derivation and was not touched; its alignment is a coordinated task.

## Governance compliance statement

Documents consulted: project-memory README, CURRENT_STATE, HANDOFF, DECISIONS (DEC-218, DEC-220 and Amendment 1), AGENTS.md (decision preservation, electrical notation not applicable), and the code paths above. Established decisions preserved: DEC-220 and Amendment 1 implemented as approved, DEC-122 single display-timezone helper reused, DEC-218 applied. Approved decision amendments: none; no existing policy has changed. Unresolved conflicts: none. Deviation from the authorised scope: none; the tooltip helper (`wwTimestampZoneHint`) is the only addition beyond the formatter, in support of the requirement that the tooltip distinguish the recording time reference from the display timezone. Not pushed, merged or deployed; PROD not inspected.

## IC03-B cross-workstream coordination note (2026-12-06)

This supersedes only the historical Git-membership description above: full
implementation commit `279a803692f091cad1c27d5875108700d2d41b53` is already an
ancestor of pinned `930c78243fbb34d6e2840ab2d77bbcc2304fd1ae` (PR #24).
The original verification/limitations and owner-review items remain historical
evidence; inclusion is not new owner UAT, deployment verification or acceptance.

The owner explicitly confirms this separate workstream is **paused pending
Calculated Channels alignment**. IC03-B is an uncommitted isolated integration
candidate, authorized to apply D-01 Alternative A using the existing shared
`wwHcgTrigger` / `wwFormatSourceTimestamp` authority, not a duplicate implementation
or independent resumption/closure of this workstream. See DEC-220 Amendment 2.

Currently implemented Calc Available Channels and Operation Configuration
recording/provenance labels align with displayed Trigger dates and preserve
unverified-clock qualification. Layer 1 saved-result inspection keeps its existing
native/time-axis authority and no-recalculation contract. Future Input Waveforms
(Slice 2D) and Calculated Waveform Preview (Slice 2E) must reuse shared display-time
and native timing authorities, preserving explicit unknown/unverified states and
the distinction between calendar labels and sample alignment. Neither is implemented
by IC03-B. The dialog's optional display-timezone row remains an unimplemented
owner-review proposal, not a newly mandatory requirement. Real declared-offset
recording verification and outstanding owner review remain qualified. RMS
conditional UAT, resource/performance and consolidated NF follow-ups are unchanged.

## Formal closure (2026-12-17)

[DECISION] (owner, 2026-12-17) The Timestamp Display Standardisation workstream (DEC-220 Amendment 1, implemented by `279a803`, in `main` through PR #24 and carried by the accepted IC03 integration) is **formally closed**. The read-only closure assessment found every original requirement implemented and no code work necessary; the owner approved these dispositions:

| Item | Disposition |
|---|---|
| Q1 — owner UAT of the standalone workstream | Accept the integrated IC03 owner UAT together with the existing automated timestamp evidence (35 of 35 timestamp-related browser tests passed in the complete IC03 run: `timestamp-display-standardisation` 6, `recording_timestamp_badge_modal` 11, `time-reference-interpretation` 3, `display-timezone` 3, `timing-authority-invalidation` 12; the timestamp static tests are inside the 17,569-passed backend suite). **No additional standalone UAT is required.** |
| Q3 — provenance suffix | Accept removal of the "(UTC±hh:mm; user assigned)" suffix from the displayed Start/Trigger values, **provided the established timezone provenance remains accessible**. [VERIFIED] It does: the badge shows the recording's time reference, the Recording Timestamp dialog keeps the original timestamps, the provenance line and the effective values, and `wwTimestampZoneHint` states the display timezone (or "timezone unverified") on the Start value. |
| Q4 — dialog display-timezone row | **Deferred.** Optional, never a requirement; not built. |
| Q2 — real recorder-declared-offset (`verified_local`) recordings | **Retained qualification:** verified by simulation only; there is no backend fixture. Closes only if the owner supplies a real declared-offset recording; reopen only on that evidence or a defect. |
| Q5–Q7 | Not closure-blocking: `wwFormatSourceTimeIdentity` for not-eligible Event Reconstruction rows was not examined beyond passing specs; the Slice 2D/2E obligations (Input Waveforms and Preview reuse the shared display-time and native timing authorities; calendar grouping is not alignment proof) belong to those slices; Git inclusion is not deployment verification. |

No timestamp production change is authorized by this closure. The original verification, limitations and review items above remain historical evidence. Preserved approved decisions: DEC-220 and Amendments 1–2, DEC-122 (one display-timezone helper), DEC-218.

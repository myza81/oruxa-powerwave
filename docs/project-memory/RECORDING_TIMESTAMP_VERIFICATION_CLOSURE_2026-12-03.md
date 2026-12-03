# Recording Timestamp Verification — workstream closure

**Date:** 2026-12-03. **Accepted main and DEV baseline:** `c1ee20b` (DEV `/health` `c1ee20b`). **Status: IMPLEMENTATION COMPLETE — OWNER UAT PASS WITH CONDITIONS.**

## Delivered (merged to `main`, deployed to DEV)

| PR | Merge commit | Content |
|---|---|---|
| #19 | `dc70996` | Recording Details badge after the Start time value and the "Recording Timestamp" dialog over the existing time-reference flow; the buried "Time Reference" card removed; Recording Details button CSS; 8px ENG/PU and Instantaneous/RMS button radius |
| #20 | `c1ee20b` | UAT refinements: badge for every recording with a timestamp (the recording's own reference), read-only dialog with provenance for a known time basis, `.ww-ts-select` 0.7rem, Analyze Waveform text colour reverted to `var(--bg)` (`7abaa32`); accepted implementation `5e04aa3` |

Details, evidence and test inventory: [RECORDING_TIMESTAMP_VERIFICATION_UI_RESTORATION_2026-12-03.md](RECORDING_TIMESTAMP_VERIFICATION_UI_RESTORATION_2026-12-03.md).

## Owner visual UAT on DEV `c1ee20b`

**6 passed, 0 failed, 1 not tested.**

| Item | Result |
|---|---|
| COMTRADE timestamp badge visibility | PASS |
| Correct recording time reference | PASS |
| Known-basis read-only modal | PASS |
| Unknown-basis editable modal | **NOT TESTED** |
| Timestamp modal layout and font sizes | PASS |
| Analyze Waveform button colour | PASS |
| Upload button and ENG/PU and Instantaneous/RMS styling | PASS |

## Conditions (preserved, not marked passed)

1. **The unknown-basis editable modal is unverified through owner UAT**, despite successful automated verification (the badge and dialog spec, `time-reference-interpretation` in three time zones, `timing-authority-invalidation`, `rd1-ux3`; DEV API smoke 13/13 on a BEN unknown-basis recording).
2. **Real declared-offset (`verified_local`) recording verification remains outstanding.** No backend fixture exists for it; its read-only dialog was tested with page-patched state and the offset parsing directly.

## Unchanged (confirmed)

The existing timestamp authority (`backend/app/domain/time_reference.py`, session-scoped interpretation), the `PUT .../time-reference` API, the backend eligibility policy (a known time basis is refused with 409, even for `offset_minutes: null`; asserted by a test and re-confirmed on DEV after the deployment) and the session lifecycle (in-memory, per page, reset on reload) were not changed. The change is frontend and tests only; the preview in the dialog is display-only and never an authority.

## Other open records (unchanged by this closure)

- RMS Waveform Toggle: conditional owner UAT acceptance; remaining RMS UAT rows and the realistic DEV performance verification are open ([RMS_WORKSTREAM_CLOSURE_2026-12-03.md](RMS_WORKSTREAM_CLOSURE_2026-12-03.md)).
- Nominal Frequency: PASS WITH CONDITIONS until the consolidated follow-up UAT ([NF_CONSOLIDATED_FOLLOW_UP_UAT_2026-11-28.md](NF_CONSOLIDATED_FOLLOW_UP_UAT_2026-11-28.md)) is complete.

## Next

**Hierarchical Channel Grouping** is the next planned workstream. **No implementation begins until its design and requirements are approved by the owner.**

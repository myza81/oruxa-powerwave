# Recording Timestamp Verification — UI restoration

**Date:** 2026-12-03. **Baseline:** `main` `7a958dd` (PR #17 and PR #18 merged). **Branch:** `feature/recording-timestamp-verification-ui`, worktree `D:\Programming\oruxa-powerwave\.local-data\ts-verify-ui`. **Status (updated): merged (PR #19 `dc70996`, PR #20 `c1ee20b`) and deployed to DEV; owner visual UAT passed with conditions: see [RECORDING_TIMESTAMP_VERIFICATION_CLOSURE_2026-12-03.md](RECORDING_TIMESTAMP_VERIFICATION_CLOSURE_2026-12-03.md). PROD untouched.**

## Existing authority (confirmed intact, reused unchanged)

The timestamp interpretation was never removed. The owner-approved contract is [TIME_REFERENCE_INTERPRETATION.md](TIME_REFERENCE_INTERPRETATION.md) (2026-10-23).

- **Domain and state:** `backend/app/domain/time_reference.py` (`TimeReferenceInterpretation`, `interpret_clock`, `source_timestamp_utc`, `effective_timing_reference`); `SourceMetadata.time_reference_interpretation` / `time_reference_revision`. UTC is derived as clock digits minus the offset in Python microsecond arithmetic. Only a recording with `time_basis == unknown` (the BEN clock case) can be interpreted; known-basis COMTRADE/CSV sources are not overridden.
- **API:** `PUT /api/v1/workspaces/{id}/sources/{sid}/time-reference` with `{offset_minutes: int | null}` (`null` = Preserve Raw Time); `DELETE .../sources/time-reference/session` on page exit. Summaries and the timebase expose `start_time_utc`, `trigger_time_utc`, `effective_timing_reference`, `time_reference_interpretation`, `time_reference_revision`.
- **Session lifecycle:** per-page nonce header (`X-Powerwave-Session`), request-scoped projection, in-memory only; nothing is persisted; reload starts raw.
- **Downstream:** Time Groups regroup on the effective timestamps, t0 and cursors are rebased, shared timing revision invalidates caches and analysers, Event Reconstruction reads the same timebase. Original metadata, samples, intervals and the start-to-trigger interval never change.

**How the UI became hard to find.** The control survived as a `<select>` in a "Time Reference" card, but UI-REC-001 left it as the **last card** of Recording Info, below Measurement Side and Per-unit Configuration: at 1280 x 720 it starts at y = 779, below the fold, with no cue beside the Start time. The only test of that card (`rd1-ux3.spec.js` UX3-07) looked for the old `.ww-rd-section` class, so after the rename it matched nothing and passed vacuously. No backend or state defect was found.

## Change (frontend only; no backend, API, registry or conversion engine)

- **Badge** after the Start time value in Recording Info (`button.ww-rd-group-badge.ww-rd-time-badge`): the existing format-badge look (size, radius, tint, weight), text `Raw Time` or the offset (`UTC`, `UTC+08:00`), no icon or chevron, a subtle hover (accent border), keyboard focus ring, `title` "Configure recording timestamp", an `aria-label` that includes the current value. Shown only when the existing flow applies (`time_basis` unknown and a timestamp present).
- **Dialog "Recording Timestamp"** on the existing `.confirm-overlay` / `.group-editor-box` shell: original Start and Trigger (read-only, original precision), the time reference dropdown (Preserve Raw Time plus UTC-12:00 to UTC+14:00 in 15-minute steps, 106 options, the existing list), and live Effective Start / Trigger / Time reference. Cancel, the close button, the backdrop and Escape discard; Apply calls the existing flow; Preserve Raw Time calls the existing reset (`offset_minutes: null`). A refusal shows the backend message and keeps the dialog open.
- **One flow, no second path:** the body of the old `.recording-time-reference` change listener became `wwApplyTimeReference(sourceId, offsetMinutes)` (behaviour unchanged); the legacy inline select and the dialog both call it. The buried card and its CSS are removed.
- **Preview is not an authority.** It is display-only arithmetic on the original clock digits (UTC = digits minus the offset, the backend convention; integer minutes, seconds and fraction carried verbatim). It is never stored or used by any consumer; once applied, everything shown comes from the backend response. The tests compare the preview with the backend's effective values for UTC, +08:00, +14:00, +05:45, -05:00 and -12:00 and for month and day rollover.
- **Also in this branch (owner requests):** Recording Details cosmetic CSS (`.ww-rd-upload-btn` weight 650, `.ww-rd-analyze-btn` colour `#126bba`) and the 8px radius on the ENG/PU and Instantaneous/RMS pane buttons (RMS cosmetic refinement 03; assertions updated).

## Verification (focused only)

- New `browser-tests/recording_timestamp_badge_modal.spec.js` (8 tests): badge placement, styling parity with the format badge, accessibility and hover; no badge for a known-basis recording; dialog content and precision; Cancel / close / backdrop / Escape send nothing; preview equals backend for six offsets; month and day rollover; Apply, Preserve Raw Time and a refused change; samples and timing and metadata preserved; light and dark.
- Existing specs adapted to the dialog and passing: `time-reference-interpretation.spec.js` (3 time zones; downstream alignment, t0, Event Reconstruction, raw reset, reload), `timing-authority-invalidation.spec.js` (12), `rd1-ux3.spec.js` (the vacuous check now real), `rms_control_cosmetic_refinement.spec.js`. Backend: `test_time_reference_interpretation.py`, `test_time_grouping_domain.py`, `test_frontend_rms_waveform_toggle.py` (73 passed). No full backend or browser regression was run (UI-only restoration).
- Screenshots (light and dark; badge, badge hover, dialog with a live preview): `evidence/recording-timestamp-ui/`.

## Limitations

- The badge reuses the 0.5rem format-badge size, so it is small; an invisible padded hit area enlarges the click target.
- The preview exists only for the existing fixed offsets and the unknown-basis recordings the existing flow supports; a known-basis recording has no badge by design (no new semantics).
- `.ww-rd-analyze-btn` text `#126bba` on its `#1097ab` background has low contrast (about 1.7:1) in both themes; applied as specified.
- Interpretation remains session-only (a reload returns to Raw Time), per the approved contract.

## UAT refinements (owner-approved, on `dc70996`)

DEV UAT found no badge on the owner's recordings: the badge was gated on `time_basis == unknown` (the old card's rule), while the owner's recordings have a known basis. The backend refusal is unchanged and by design (`validate_interpretation` raises for any known basis, so `PUT .../time-reference` returns 409, even with `offset_minutes: null`; pinned by `test_time_reference_interpretation.py`). Frontend only:

- **Visibility vs eligibility:** `wwTimeReferenceVisible` (any recording with a start or trigger timestamp) shows the badge; `wwTimeReferenceEditable` (the existing unknown-basis rule) decides whether the dialog can change anything.
- **Badge = the recording's own reference, not the display timezone:** `Raw Time`; otherwise `UTC+HH:MM` (including `UTC+00:00`). Unknown basis: the offset you assigned. Declared (aware) timestamps: the offset in the stored timestamp. Naive digits read in the source time zone: the backend's own result (digits minus `start_time_utc`, display-only arithmetic), e.g. `UTC+08:00`.
- **Dialog, known basis:** the same dialog read-only (originals, a static reference, effective UTC instants from the backend, a Close button; no dropdown, Apply, Cancel or Preserve Raw Time; no request can be sent). **Provenance** is shown in the dialog, never on the badge: unverified (time zone unknown / assigned by you, session only), declared (UTC / UTC offset), or read in the source time zone (default policy).
- Cosmetic: `.ww-ts-select` font-size 0.7rem (and a matching size for the static reference). Consolidated with `7abaa32` (the Analyze Waveform text colour back to `var(--bg)`; Upload weight 650 and the 8px ENG/PU and Instantaneous/RMS radius retained).
- Tests: the "no badge" test is replaced by the known-basis read-only dialog test, a per-basis label and provenance test (verified UTC, declared offsets with and without a colon, source time zone, trigger-only), and read-only themed screenshots (`evidence/recording-timestamp-ui/*-4-*`, `*-5-*`). The preview offset label for 0 is now `UTC+00:00` on the badge.
- Limitation: a declared-offset (`verified_local`) recording has no backend fixture, so its read-only dialog is tested with page-patched state; the label parser is tested directly.

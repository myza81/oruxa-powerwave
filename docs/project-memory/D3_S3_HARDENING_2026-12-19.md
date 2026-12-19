# D3-S3 Hardening — independent review corrections (2026-12-19)

Status: **implemented and verified locally; unpublished; the ingestion gate is not activated anywhere.** Branch `feature/d3-s0-s1-timing-foundation-20261214`, started from `7dfe89c8`. `ac272216` remains the historical verified production baseline; nothing before this slice was rewritten. Scope was limited by the owner to the three Codex findings and the relevant governance documentation. The preparation-id discovery defect, D3-S4 and Event Reconstruction work were not touched. Independent (Codex) review of these corrections: **completed 2026-12-19 with all three findings accepted as resolved and no new blocking finding** (owner decision; see `D3_REREVIEW_CLOSURE_AND_DEV_RELEASE_PREPARATION_2026-12-19.md`). The statement originally written here, that the review was pending, is superseded.

The Codex findings were supplied in the owner's authorisation, not as a file in the repository; they are summarised here as they were stated.

## A. Large integer sample-index precision

* **Reproduction (before the change).** A file with sample indices `9007199254740992` and `9007199254740993` (CSV, and an Excel workbook whose sheet XML holds the literal integer) passed readiness, converted, and stored the coordinates `[9007199254740992, 9007199254740992]` with `repeated_coordinates = 1`: a repeat that was never in the file. 8 of the new tests failed on the unchanged code.
* **Root cause.** The earliest lossy step was `_to_float(cell)` (`time_axis_interpreters.py`), reached from `_index_coordinates` in `preparation_conversion_service.py` before the magnitude check, so `2**53 + 1` was already `2**53` when `abs(value) > 2**53` was tested. Readiness only asked "is it a number", so nothing refused the file earlier. (The cells themselves are exact when they arrive: CSV text, or the Python `int`/`float` openpyxl reads.)
* **Correction.** `classify_sample_index` judges the value **as recorded**, before any float64 rounding: finite; `|value| <= 2**53`; from `2**52` upward an integer that the float64 holds exactly (a float64 holds only integers there). One classifier serves detection (new blocking diagnostic `unsupported_sample_index`), the full-region readiness scan (`time_value_invalid`) and the conversion defence (specific "too large" / "too precise" message). An index that fails is a readiness blocker for the column; Row order stays the explicit alternative and is never applied silently. Ordinary indices, gaps, genuine repeats and known-interval recordings are unchanged.
* **Tests.** `backend/tests/test_d3_s3h_index_precision.py` (boundary values `2**53 - 2 … 2**53 + 2` and mirrors, every spelling of `2**53`, fractions at `2**52`, CSV and Excel integer and float cells, readiness, Row order alternative, defence with readiness bypassed, ordinary and known-rate recordings, three pinned limitations).
* **Limitations (recorded, pinned by tests, not changed).** (1) A known-interval recording uses the index only as an ordinal for `(index - first) * interval`; indices beyond `2**53` there still collapse as they did before. (2) Decimals below `2**52` keep ordinary float64 precision (`1` and `1.0000000000000001` are the same coordinate), the same precision as every other value. (3) An Excel float cell is taken as the double the workbook holds; a workbook cannot reveal digits typed beyond that (Excel itself keeps 15 significant digits), and openpyxl's own writer rounds integers above `2**53` before the file exists. (4) Incidental tightening: a native `nan` or infinite index is now blocked at readiness as well as at conversion.

## B. Digital-only time-mode controls

* **Reproduction.** In the browser (gate open): an index analog channel beside a physical-time digital channel left both controls disabled "Needs a time scale"; an index-based digital channel alone (analog channels hidden or never shown) left them enabled. Both specs failed on the unchanged code.
* **Root cause.** `wwTimeModeToggleIsIdle` read `ww.displayed` (analog) only, and the four digital show/hide paths never repainted the control.
* **Correction.** The idle test reads every displayed channel through the existing `wwDisplayedTimingSourceIds()` (analog and digital, calculated channels resolved to their reference) and classifies it with the existing `wwSourceIsSampleIndex`; no competing timing logic. `wwPaintTimeModeIdle` also settles `disabled` from `wwAvailableTimeModes()` and is called from the digital show/hide paths; it never switches the mode. Physical-time and mixed workspaces are unchanged.
* **Tests.** `browser-tests/d3-s3-hardening-time-mode.spec.js` (3 tests). No import path produces a digital index channel yet, so that case places one in the display state and then uses the application's own functions and sidebar.

## C. Degenerate index extents (`coordinate_start == coordinate_end`)

* **Reproduction.** A single-sample CSV and a file whose every index is equal converted, but the frontend had no source bounds, no workspace bounds and no viewport, so nothing was drawn (6 of 7 new browser tests failed). The backend already carried both correctly.
* **Root cause.** `wwNormalizeBounds` refused `start >= end`, and that one function served both the native extent and the drawable window.
* **Correction.** The two are separate. `ww.sourceBounds` keeps the native extent exactly (`wwNormalizeNativeBounds`, one coordinate is valid). The workspace and time-group bounds a viewport is built from carry a display-only window for an index group (`wwPadDegenerateExtent`: one index step, centred; widened only where float64 cannot hold half a step; never data, an interval or a rate). The header, the slider's "Full" and Recording Details report the native extent ("5000", not "4999.5–5000.5"; the real sample count). A lone index sample is drawn as a marker (in Waveform's `wwBuildTrace`, index recordings only; the shared `wwAnalogLineTrace` is unchanged). Cursor lookup and repeated-index behaviour are untouched: at the coordinate the first of the repeats is read, away from it the cursor is outside the recording and reads nothing (never extrapolated).
* **Tests.** `backend/tests/test_d3_s3h_degenerate_extent.py` (guard tests: extent, count, windows, cursor); `browser-tests/d3-s3-hardening-degenerate.spec.js` (7 tests: display, header, Recording Details, zoom/pan/reset, slider, cursor, Y fit, all-equal, Excel, unchanged ordinary extent).

## D. Governance documentation

DEC-226 (and DEC-224, DEC-225), which the D3 slice records cite, existed only on the documentation branch. They are integrated in the separate docs-only commit `4d87c8ed`: the files are identical to `docs/d3-governance-20261216` at `33115af7`; `DECISIONS.md` gains the three entries and the numbering note and has 0 deletions. DEC-223 and the RICI records stay on their own branch and are neither restated nor approved here. The earlier statement in `D3_S0_S1_TIMING_FOUNDATION_2026-12-14.md` that this branch carries no `DECISIONS.md` change is superseded by this integration.

## Parallel development compatibility (IC03)

* **Shared file.** `frontend/index.html`. IC03 edits three Recording Details CSS rules, the `WW_TOOL_ICONS` registry, the `#wwCcEditor` markup and the stylesheet/script include blocks; this slice edits function bodies (time-mode control, source/group bounds, header, slider label, Recording Details index rows, `wwBuildTrace`, the digital show/hide paths). No function overlap.
* **Dry-run merge** (`git merge-tree`, read-only) against IC03 (`cc4f8c6f`, then its final tip `c24831d8`): the conflict set is identical before (`7dfe89c8`) and after this slice: 7 files, two `index.html` hunks (the head `<link>` block and the tail `<script>` block), none in a region this slice changed. The remaining conflicts (`calculated_channel_service.py`, `errors.py`, `test_nf3b_frequency_call_path_guard.py`, three documents) pre-date this slice (D3-S1 against IC03).
* **Functions IC03 calls.** `wwAnalogLineTrace` (editor inputs and preview) is byte-identical to before; `wwBuildTrace` (Calculated Channels waveform) gains one index-only block.
* **Coordination.** IC03 was told the touch points, asked for a CPU/port window, and confirmed no overlap; all browser runs used the fallback ports 8102/8200.
* **Verify at integration (a clean merge does not prove compatibility).** (1) The editor's operand eligibility for index recordings follows the D3 accessor and the sample-wise versus time-based split. (2) Any new code reading `ww.sourceBounds` must accept `start === end` (native) and use the group/workspace bounds for drawing. (3) Calculated-channel display ids resolve to their reference recording in `wwDisplayedTimingSourceIds()` / `wwSourceIsSampleIndex`. (4) Re-run the D3 browser specs and the Calculated Channels family together on the merged tree.

## Verification (local, Windows, 2026-12-19; Linux CI has not run)

| Run | Result |
|---|---|
| Full backend, final code | **20,496 tests: 0 failed, 0 errors, 508 skipped** (19,988 passed; previous baseline 19,928 / 508 / 0) |
| Backend, new files | `test_d3_s3h_index_precision.py`, `test_d3_s3h_degenerate_extent.py` and the requirement-level pins in `test_d3_s3_index_presentation.py`, all passing |
| Browser, gate open, **Chromium + Firefox + WebKit**, all `d3-s3-*` specs (default ports 8000/8101) | **96 passed, 3 skipped** (the gate-closed test, by design, once per engine), 0 failed |
| Browser, widened regression, gate closed, Chromium: 67 spec files (Waveform and time-mode/toolbar, digital and hierarchical grouping, Event Reconstruction, missing-data, calculated-channel null handling, auto-fit, golden, Split View, floating cards, Data Issues, playback, lifecycle) | 687 passed, 6 skipped, **6 failed = exactly the six known pre-D3 failures** (5 CSV-upload set-ups in `data-issues-estimate-fill`, `data-issues-panel`, `data-preparation-sticky-header`; `rms_waveform_toggle` pressed-state cue). No new failure; `nf2_recording_details_nominal_frequency` passed |
| Cursor overlay, single-sample recording, three engines | passes (see below) |
| Reproduction before correction | A: 8 new tests failed and a file with indices 2**53 and 2**53 + 1 stored a repeat that was never in it; B: 2 of 3 browser tests failed; C: 6 of 7 browser tests failed (native extent `null`, no viewport) |
| DEC-222 confidentiality scan, full range, private deny-list, baseline `a964f1fe` | see the final report; the one reviewed historical allowance is the only item applied |

A first browser run on the fallback ports 8102/8200 failed in the older D3 specs only because those specs reach the page's own `config.js` (port 8000) and do not route it; the same specs pass on the default ports once IC03 released them. The cause is the port set-up, not the code.

**Cursor overlay (single sample).** A on the coordinate reads the sample; B off it reads nothing (the existing no-extrapolation rule, kept); the readout shows the index values and a plain Δ. The default A/B positions sit inside the display window but off the one coordinate, so both read "—" until the engineer places a cursor on it. Recorded as a limitation; no snapping was added (out of scope).

## Static pin tests: what changed and why they still protect the requirement

Three existing tests pinned source text that this slice legitimately restructured. None was loosened to accommodate the change without stating the requirement it keeps:

1. `test_frontend_time_range_slider.py`: the group-bounds test now finds `function wwDeriveTimeGroupBounds(groupId` (a second, optional `native` parameter follows). All four content assertions (the union loop over the contributing sources, the group filter, `Math.min`/`Math.max`) are unchanged.
2. `test_d3_s3_index_presentation.py`: the pinned line for an index timebase now names `wwNormalizeNativeBounds` (the native extent) instead of `wwNormalizeBounds`.
3. `test_frontend_shared_renderer_helpers.py` is **unchanged**: the shared `wwAnalogLineTrace` was restored byte-for-byte, so its signature pin still holds.

New requirement-level pins (`TestHardeningKeepsTheOriginalRequirements`) state what must stay true rather than how it is written: a drawable window is still strictly increasing (`s >= e` refused) while a native extent may be one coordinate but never backward; the display padding is index-only and leaves an extent with width alone; the header, slider and Recording Details report the native extent; the shared trace helper is untouched and the lone-sample marker is Waveform's own and index-only; the time-mode control considers every displayed channel and is repainted by the digital paths.

## Deferred engineering assessment (not resolved)

**Known-interval recordings and very large sample indices.** A recording whose Time Axis is a sample index WITH a known interval derives seconds as `(index - first) * interval` from float64 values. For indices beyond 2**53 (and for any index pair that a float64 cannot tell apart) that arithmetic can collapse neighbouring samples onto one derived time, or lose low-order index differences, before the interval is applied. Codex did not cite this and the owner directed that it is not fixed here (2026-12-19). It is **not classified as resolved**: a separate engineering assessment is deferred, in particular whether it can affect derived physical time coordinates (and so every consumer that reads those as seconds), what supported index range a known-interval recording should promise, and whether it should be refused or handled in integer arithmetic. The behaviour is pinned by `TestRecordedLimitations` so a later change is deliberate. The related sub-2**52 decimal precision is accepted as ordinary float64 precision within the supported contract; no arbitrary-precision architecture is required (owner, 2026-12-19).

## Review target

Codex reviews the corrective commits `e9186dba`, `dc3170ba`, `9ae7d1ef` and `9384532f` (code), `b8b12495` and `99c2feb3` (tests), the docs-only integration `4d87c8ed`, the documentation commit that adds this record (the branch tip), and, previously unreviewed, the test-only correction `fb54424f` and the scanner allowance `7dfe89c8` (listed in the review package). `ac272216` stays the verified production baseline. DEC-224, DEC-225 and DEC-226 are present in `DECISIONS.md` in the target.

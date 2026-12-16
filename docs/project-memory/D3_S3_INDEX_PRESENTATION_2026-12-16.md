# D3-S3 — presentation of native index recordings (ER-D3), local implementation record

Status: **implemented and verified locally; unpublished; the ingestion gate is not activated anywhere.** Branch `feature/d3-s0-s1-timing-foundation-20261214` (D3-S0 `8a5e977b`, D3-S1 `06939956`, D3-S2 `401b4e05`, then this slice). Independent (Codex) review of D3-S0/S1/S2/S3 is pending and is not waived. Wording and presentation are subject to owner UAT (DEC-226).

## 1. Scope (owner authorisation 2026-12-16)

The minimum presentation needed for a safe DEV UAT of an index recording, reusing the existing Preparation, Waveform and Recording Details interfaces (no separate viewer). Table index presentation, timing establishment and Event Reconstruction on an index axis stay out of scope. The preparation-ID versus source-ID discovery defect is **not** touched (see section 6).

## 2. What was built

| Surface | Behaviour |
|---|---|
| One classification | `wwTimingIsSampleIndex(timing_reference)` is the only place the page compares `"sample_index"`. `wwSourceIsSampleIndex()` (resolves a calculated channel to its recording) and `wwGroupIsSampleIndex()` build on it. It is used only for presentation; what an operation may do is still decided by the backend's verdicts. |
| Why `timing_reference` is reliable | The record validator and the workspace registry keep `timing_reference == "sample_index"` equivalent to `coordinate_basis == "sample_index"`; both fields are on the timebase and the summary. An index recording has no clock, so a time-reference interpretation cannot make its effective reference `absolute`. The page reads the raw field. |
| Native extent | `TimebaseOut.coordinate_start` / `coordinate_end` (additive, `None` for a seconds recording; the seconds fields stay `None` for an index one). Not on the frozen source summary. Waveform bounds for an index recording come from it. |
| Waveform | Axis, ruler and slider say **Sample index**; ticks and hover use a trimmed decimal (`.6~f`), so an integer index reads `5000` and a fractional one keeps its fraction; the group header reads `Sample index · first–last · N source`; A/B are index positions, the difference is a plain **Δ** (not **Δt**); zoom, pan, autoscale, cursors, annotations and the Y controls work unchanged. |
| Workspace bounds | Positions and seconds never share an extent: the primary-group bounds take only sources on the same kind of axis as the primary group. Found by the mixed-workspace test (see section 4); a seconds recording beside an index one keeps its own axis, range, Absolute/Elapsed modes and zoom, in either display order. |
| Time controls | An index channel neither takes part in nor narrows the Absolute/Elapsed choice of the seconds channels. The t=0 control is unavailable on an index group (an event origin is a time), tooltip *Needs a time scale*. |
| RMS | The control says *RMS needs a time scale* when every channel is left out for that one reason; the chip carries the plain backend sentence. A channel already declared RMS keeps its own reason (no blanket restriction). |
| Wording | Every capability refusal now reads *"<Operation> needs a time scale, which this recording doesn't have."* (Table: *"Table isn't available for this recording yet."*). No code, basis or internal term reaches a person. |
| Other pages | **Analysis** and **Compliance** leave out a context / measurement group made only of recordings with no time scale, with one line: *Recordings without a time scale aren't included.* **Calculated Channels**: choosing an index input for RMS or ROCOF says *RMS (ROCOF) needs a time scale, which this recording doesn't have.* at once; Create stays disabled and the override cannot lift it. **Table**: the grid shows *Table isn't available for this recording yet.* with no Retry (the server's own plain sentence, keyed by its code). Event Reconstruction keeps its existing *Not eligible* card. |
| Recording Details | Start time, Duration and Sample rate read **Unknown**; new rows **Samples** (observed count) and **Index range** (first – last; tooltip *Difference: n*); a whole-number index that does not run one step per sample gets *The index has gaps or repeated values.* on **Samples**. The list and sidebar summary lines show *N samples* instead of a rate and duration. |
| Preparation | **Row order** appears in the *Time format* list only when the server's interpreter list contains it (the server's closed-by-default gate is the only signal; the page keeps none). It needs no column, so the form stays reachable with no Time Axis column. An index-only file (own index column or Row order) reaches **Go to Powerwave** with no interval when the server offers Row order; with the gate closed the existing limitation is shown, exactly as before. The cleaned export of an index-only file stays refused. |

## 3. Limits and observations (not defects of this slice)

* **Gaps are drawn as a straight segment.** Plotly joins two neighbouring samples; across a gap in the index this is a drawing, not data. The Samples tooltip says the index has gaps. No interpolation exists in the data.
* **Repeated indices.** Two samples at one position: the A/B channel reading resolves deterministically to a real sample (an exact request to the first, a position inside the following gap to the last), unchanged from D3-S2.
* **Time-mode buttons** still show *Elapsed* for an index-only workspace; they have no effect on an index axis.
* **Existing readiness wording** for a file with no time scale (*"Time is tracked by sample index only — all samples are preserved, but real-time duration and synchronization are unavailable."*) is unchanged.
* **Analysis, Manual Phasor panel.** With no offered context the Manual Phasor panel shows *"Could not reach the backend."* This is an existing quirk (it shows identically in an empty workspace on the unmodified frontend); not changed.
* **Detect Event** is hidden in the test configuration, so its behaviour for an index recording was not exercised in the browser; the server refuses it with the same plain sentence.
* **Measurement Groups** are empty after converting a CSV/Excel file; this is the separate, already-recorded discovery defect, not this slice.

## 4. Verification

* Backend, full suite (the whole `backend/tests` tree, 32 min): **19,918 passed, 508 skipped, 5 failed**; the 5 were static tests that pin exact `index.html` lines (t0 button, Time-format manual fields, cursor readout, A/B readout); fixed by keeping each pinned line and layering the index behaviour beside it, then re-run: `tests/test_frontend_*.py`, `test_user_facing_copy.py`, `test_d3_*.py`, `test_table*.py`: **4,622 passed, 97 skipped, 0 failed**. The pinned reader inventory (`disturbance_record.py` 5 to 7) and the S1 wording assertion were updated deliberately.
* New backend tests: `test_d3_s3_index_presentation.py` (timebase range for CSV, Excel and Row order; seconds recording has none; frozen summary keys untouched; plain wording of every refusal; one frontend classification).
* Browser, Chromium, gate OPEN (`playwright.d3s3.config.js`): `d3-s3-preparation`, `d3-s3-waveform`, `d3-s3-restrictions`: **16 passed**. Gate CLOSED (default config): the same files run, **1 passed** (the gate-closed preparation test) and 16 self-skip.
* Browser, Firefox and WebKit smoke of the same specs, gate open: **32 passed**, 2 skipped (the gate-closed test).
* Browser regression, existing specs, gate closed, Chromium, risk-based (DEC-221 Amendments 16/17; 36 spec files touching the changed surfaces): **420 passed, 6 skipped, 7 failed**. Against an unmodified copy of HEAD's frontend, 6 of the 7 fail identically (**existing**: 5 CSV-upload set-up steps in `data-issues-estimate-fill`, `data-issues-panel`, `data-preparation-sticky-header`; and `rms_waveform_toggle` pressed-state cue). The seventh, `nf2_recording_details_nominal_frequency` (a recording-count leak in a long run), passed on the baseline and passes alone on this branch (41 passed): an intermittent that did not reproduce, not attributed to this slice.
* Found and fixed by the new tests: the mixed workspace (a seconds recording beside an index one) stretched the seconds group's range to the index values; the workspace bounds now take only sources on the same kind of axis as the primary group.

## 5. Gate

`INDEX_RECORDING_INGESTION_ENABLED` is opened only by `browser-tests/playwright.d3s3.config.js` (the isolated TEST backend, like the BEN5K and manual-nominal-frequency test gates). The default Playwright configuration keeps it closed, so the whole existing suite is also the gate-closed regression run. Nothing under compose, scripts, workflows or the container entrypoint sets it.

## 6. Preparation-ID versus source-ID defect

Recorded as a separate corrective task with its empirical findings in `FINDING_CSV_CONVERSION_DISCOVERY_USES_PREPARATION_ID_2026-12-16.md` (documentation branch). Not fixed here; the fix needs its own targeted correction and verification.

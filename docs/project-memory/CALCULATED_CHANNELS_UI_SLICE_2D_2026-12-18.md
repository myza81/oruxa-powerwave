# Calculated Channels — Slice 2D: Input Waveforms

Date: 2026-12-18. Branch `feature/c3-2c-stage1-preflight-20261217`, worktree `.local-data/c3-2c-stage1`, on the accepted Stage 2 baseline (`47c79be9`, closure docs over `de3c012e`).
**Status: Slice 2D COMPLETE locally and verified (see section 6); final owner UAT PASSED 2026-12-18 and the slice is ACCEPTED (closure recorded; accepted baseline `58855fcd` + `a218d227`).** Nothing is pushed, merged or deployed. Calculated Waveform Preview (2E), calculated-channel creation and persistence (2F) and default activation / legacy retirement (2G) are untouched. The `?ccEditor=foundation` gate is retained.

## 1. Authority and scope

[DECISION] Owner authorization (2026-12-18): final C3 + 2C Stage 2 UAT passed; local acceptance closure and Slice 2D authorized. Scope: the actual Input Waveforms panel of the redesigned editor for **all 14 operations through one common inspection mechanism**; no new algorithm, engineering policy, timestamp enhancement, Table/D3 work, push, deployment or integration.

**Documents consulted (opened this session):** AGENTS.md; the project-memory README; the Stage 2 record in full; CURRENT_STATE and HANDOFF (heads); DEC-127 (the shared-renderer pattern this card follows), DEC-212 (voltage-only PU workflow; raw Current stays engineering); the shared fetch/trace/layout/time-axis helpers in `frontend/index.html`; the accepted editor owner, operand/power/context presenters, layout owner and the saved-result inspector (`calculated-channels-waveform.js`) as the structural precedent. DEC-190/208/213/217/220/227 were preserved by construction (this slice reads and plots; it validates and decides nothing) and were **not** re-read in full this session; the Stage 2 record's correspondence table was relied on. Not read: the per-unit model (no per-unit behaviour is added; see §4).

## 2. What the panel does

The card heading is unchanged. Inside the accepted Input Waveforms card, one presenter (`wwCcCreateInputWaveforms`) projects the draft's assigned inputs into plot panes:

| Operation | What is plotted |
|---|---|
| Reverse Polarity, Absolute Value, Multiply by Constant | the one assigned input |
| Addition, Subtraction | every assigned operand, in configuration order; a repeated reference is **one trace** whose legend entry lists every operand number it occupies (`1, 3`) |
| RMS | the assigned input itself (not an RMS result and not the Waveform RMS display) |
| ROCOF | the assigned Frequency / Undefined input (the accepted quantity restriction still decides what can be assigned) |
| Single-phase P/Q/S | the Voltage and the Current in **separate panes**, each autoscaled to its own unit |
| Three-phase P/Q/S | the three voltages in one pane and the three currents in another, each legend entry carrying its `Pair n` role |
| Line-to-Line Voltage | the **applied** context inputs for the selected output (`Va/Vb` for AB, all three for All Three), tagged with the context's own phase display (V<sub>R</sub>, V<sub>Y</sub>, V<sub>B</sub> in an R/Y/B bay) through the shared formatter; never inferred from channel names |

Panes split first by **time group** (a source with no known group is its own group, so unrelated recordings are never drawn on one axis), then by **quantity and unit** (incompatible quantities never share a Y-axis; power roles decide Voltage/Current). When the inputs span more than one time group, one quiet line says they are on different time bases and not time-aligned. Colours come from the shared colour authority (the same colour as the main Waveform). The legend names are the assigned label (shared formatter), a quiet tag where it carries meaning (operand number, `Pair n`, phase symbol), and a short reason beside an input that cannot be drawn ("Channel unavailable", a backend refusal such as an incompatible time base). Interaction: drag-zoom on the time axis (the zoom is shared by panes of one time group and the arrays are re-requested for the visible range through the existing viewport retrieval); double-click returns to the full extent without a request. The Y axis follows the data.

States: empty ("Assign an input to inspect its waveform." / "Select an Engineering Context to inspect its inputs."), loading (per pane), unavailable (per input, with the reason), error (per input), data. A pane keeps showing the previous arrays while a zoom is re-requested.

## 3. Engineering and timing protection

- **No second waveform engine.** Retrieval: `wwFetchWaveformRange` (the shared fetch core, DEC-127) — the **only** fetch site; trace: `wwAnalogLineTrace`; layout: `wwAnalogPanelLayout`; time axis, ticks and t0: the time-group helpers; colour: `wwColorForChannel`; point budget: `wwPointBudgetForPlotWidth`; per-source alignment offset: `wwAlignmentOffsetForDisplaySourceId`. Reduction is the existing backend min/max envelope (peak-preserving); when it is active the legend entry's tooltip says so ("Display reduced to N of M samples (peak-preserving)").
- **Engineering units only, no display transform.** Requests carry `unit_mode=engineering` and no `value_representation`. The calculation reads engineering values, so neither the Waveform ENG/PU selector nor the Waveform RMS display transform applies — the same choice Event Reconstruction made under DEC-127 (§3 there: "engineering units only"). The main Waveform's `wwFetchChannelRange` is deliberately **not** used because it injects those two main-Waveform settings. A static test forbids any `wwRepr*`, `ww.unitMode`, `ww.panels`, `ww.displayed`, `ww.viewport` or `wwFetchChannelRange` reference in the module.
- **No substitution.** Nothing is resampled, interpolated, shifted, normalised or replaced by this card; the arrays are exactly what the shared endpoint returned for the range, shifted only by the one existing alignment offset the Waveform applies in the same place.
- **Visual inspection is not eligibility.** An input blocked by validation (a frequency-stale result, a wrong quantity awaiting the finding, a known-RMS power input) is still drawn; the status/findings (unchanged) decide whether the configuration is valid. The card never writes the draft, validates, acknowledges or classifies; the editor owner hands it a read-only session and only receives a schedule call back (a static test pins this).
- **Line-to-Line** plots the *applied* references (`inspectContextInputs`). When the context's evidence has changed and "Use updated inputs" has not been chosen, the historical inputs stay plotted (`data-historical="true"`); after adoption the card follows the updated inputs.

## 4. Decisions stated (not asked)

1. **Engineering units for Input Waveforms** (§3). Consistent with DEC-127 and DEC-212 and with what the calculation reads. If the owner wants the ENG/PU display selector to apply here too, that is a presentation change to request separately.
2. **One pane per (time group, quantity, unit)** rather than one pane per signal: compatible phases overlay (the engineer compares phases), incompatible quantities never do.
3. **Drag-zoom with viewport re-retrieval** is included because the point budget makes a full-extent-only view of a large recording uninformative; it is local to this card (no cursors, no annotations, no cross-card coupling).
4. **Bounded retention**: arrays already retrieved for a reference that left the configuration (or for the full extent before a zoom) are kept (at most 12 references) while the evidence is unchanged, so removing and re-adding an input, switching an L-L output, or returning from a zoom asks for nothing. Changed timing/calibration evidence refetches; a removed recording releases its arrays; closing the editor releases everything.

## 5. Files

**Production (frontend):** new `frontend/calculated-channels-editor-inputs.js` (the presenter and a pure pane model) and `frontend/calculated-channels-editor-inputs.css`; changed `frontend/calculated-channels-editor.js` (wiring: construct, schedule on commit and context commit, start, catalogue, dispose, a read-only projection for tests) and `frontend/index.html` (the card body markup, one stylesheet link, one script tag). **No shared helper in `index.html` was changed. No backend change.**
**Tests added:** `backend/tests/test_frontend_calculated_input_waveforms.py` (10 static guards); `browser-tests/calculated-channels-inputs.spec.js`, `-inputs-lifecycle.spec.js`, `-inputs-performance.spec.js`, `-inputs-visual.spec.js`, `browser-tests/support/calculated_channels_inputs.js`. **Registry:** `test_browser_evidence_output_authority.py` (the three new evidence writers).
**Documentation:** this record, CURRENT_STATE, HANDOFF, the consolidated development handover.
**Deployment prerequisite (recorded at Stage 2 closure, not fixed):** `frontend/Dockerfile` copies no `calculated-channels-*` asset; the two new files join the 23 that must be copied before any deployment.

## 6. Verification

Code commit `58855fcd` (tree `c8f2380f…`; `backend/app` tree `35aed826…` **identical to the accepted Stage 2 baseline: no backend change**; `frontend/index.html` blob `92fd204b…`), plus a later tests-and-docs commit (the operations spec and the lifecycle-spec revision, below).

| Run | Result |
|---|---|
| Frontend static suites: every `test_frontend_*`, `test_user_facing_copy`, the browser-evidence authority (includes the 10 new Slice 2D guards) | **2,482 passed, 0 failed, 0 skipped.** Not comparable to Stage 2's 5,443, which also ran the backend calculated-channel/preflight/power suites; the backend is untouched here, so those were not re-run |
| **Browser, whole `calculated-channel*` glob (the singular legacy-builder specs included), `ic01` excluded, one worker, `PW_BACKEND_PORT=8000 PW_FRONTEND_PORT=8101`, on the committed code** | **315 passed, 0 failed, 0 skipped** (26.5 min). Stage 2's figure for the same family was 288 passed / 14 failed; those 14 were port-bound or IC-01-runtime specs (the two IC-01 specs were run in their own runtimes at closure). The total is larger because it includes the Slice 2D browser tests. The operations spec and the revised lifecycle spec were added after this run and were run separately (12 passed) |
| New Slice 2D browser tests (29): `inputs` 9, `inputs-lifecycle` 6, `inputs-performance` 1, `inputs-visual` 7 (Light and Dark), `inputs-operations` 6 | all pass. All **14 operations** are covered: reverse polarity, addition, RMS, ROCOF, active power, three-phase active power (`inputs`); multiply by constant, Line-to-Line (`lifecycle`); absolute value, subtraction, reactive and apparent power, three-phase reactive and apparent power (`operations`) |
| Not run | Firefox/WebKit; real owner recordings; an application-wide backend or browser suite (see section 9) |

**Existing tests changed, deliberately, each for one reason (assertions were not weakened; the new behaviour is the card):**

- *Request collectors* in `assignment-control`, `operands`, `power-assignment`, `power-performance`, `power-selection`, `rocof-quantity`, `three-phase-assignment`, `three-phase-performance` and `three-phase-visual` now also exclude `/waveform` reads (the card reads the assigned signals' waveforms; they already excluded the Stage 2 preflight and recording-frequency reads). `context`, `context-performance`, `power-role-guards` and `ic03-compatibility` gained the same exclusion. Their intent is unchanged: no *other* discovery or write request. `editor.spec` keeps its own `/waveform` assertions (its sessions assign no input and it counts the accepted saved-result inspection).
- *Observers:* the presenter owns one document-lifetime `ResizeObserver` (the card and its panes), constructed once at load; the expectations of "one resize observer" (`editor`, `operands`, `editor_resource_probe`, `three-phase-performance`) now say two.
- *Resource probe:* listeners that Plotly itself registers while it draws a pane (released by `Plotly.purge`, verified by the unchanged "closed equals initial" assertions) are no longer attributed to the editor modules (`editor_resource_probe.js` and the inline probe in `context-performance`).
- *Evidence registry:* `test_browser_evidence_output_authority.py` lists the new evidence writers.

**A defect found by looking at the screenshots, and its evidence.** With two panes (single-phase power) the first plot, drawn alone at full height, kept that height after the second pane appeared, and its X axis was clipped behind the second pane. The first geometry tests only compared pane boxes, and my first regression test assigned both inputs before the first paint, so it passed without the fix. Fixed by observing each pane's plot area (the one observer above); the regression test draws the voltage alone, then adds the current at 1440 x 900, and asserts every Plotly size equals its box. **Fail-before / pass-after was run:** it failed with the fix disabled and passes with it.

**Other review findings.** The X-axis labels repeat seconds (`09:00:00, 09:00:01, 09:00:01, 09:00:02 …`) on short recordings. This is **pre-existing in the shared clock formatter**: the main Waveform draws exactly the same labels for the same recording (checked on the UAT runtime). Not changed (no shared helper was touched). Also recorded: the shared `wwTraceCustomData` (hover text in clock-time mode) reads the main Waveform's visible span, a read of main-workspace state inside a shared helper; it affects hover precision only and was left as is. Independent recordings were checked **without** any projection on the UAT runtime (`uat-1` and `uat-6`) and in a pinned browser test: two panes and the not-time-aligned note, consistent with the Stage 2 finding "These channels cannot be combined because their sample times are not aligned".

## 7. Performance (synthetic 5 kHz x 60 s = 300,001 samples per channel, this laptop, loopback; real owner recordings were not measured)

Evidence: `inputs-large-recording-measurements.json` (private run directory).

| What | Result |
|---|---|
| Requests | one per **distinct** signal: `VA + VB + VA` = 2; none while empty; none for removal, reordering, theme, resize, search, filter, settings or validation; none for an L-L output switch or re-adding an input (retained); a late reply for a replaced input is discarded |
| Full-extent retrieval | 4,002 points per signal for a 300,001-sample channel (budget 4,000 at this width): 53,680 and 65,710 bytes; the reduction is the existing min/max envelope, disclosed in the legend tooltip; peaks survive (110 kV source, plotted maximum above 105) |
| First paint after the inputs were assigned | 178 ms (includes the settle polling) |
| Per-stage marks (`ww-cc-inputs:*`) | retrieve 221 ms (the 300k-sample backend range read), prepare 6 ms, render 60 ms, resize 36 ms |
| Zoom to 0.2 s | 2 requests (one per operand), `start_time` 10 and `end_time` 10.2, 1,001 samples at **full resolution** each (about 24 KB); about 670 ms end to end including polling; double-click back to the full view: 0 requests (retained arrays) |
| Retention | at most 12 retrieved references; released on editor close, on recording removal and on changed evidence |

## 8. Screenshots and owner UAT

**Screenshots** (Light and Dark, 1440 x 900, captured through the real Configure Operation button on the UAT runtime, zero page errors): `<repo>\.local-data\c3-2d-uat\screens\` with `unary-`, `addition-`, `rms-`, `rocof-`, `single-phase-power-`, `three-phase-power-` and `line-to-line-` each as `light` and `dark` (14 files) and `capture-log.txt`; the real two-recording view: `<repo>\.local-data\c3-2d-uat\probe\two-recordings.png`. The visual specification's own evidence (stacked 640 px, 1100 px, empty states) is in its private run directory.

**Owner URL (verified through the real Configure Operation button, not a bare URL):** `http://127.0.0.1:31671/index.html?ccEditor=foundation` (backend `http://127.0.0.1:31670/health`). Private, loopback-only, ephemeral workspace state. Stop: `python browser-tests/support/ic01_runtime.py stop --backend-port 31670 --frontend-port 31671` from the worktree (use the main checkout's `backend/.venv` python; this worktree has none).

**Sample recordings** (synthetic; upload through Recording Details > Upload): `<repo>\.local-data\c3-2d-uat\samples\` with `uat-1-single-phase` (VA, VB, IA, FREQ, VA_RMS_SERIES), `uat-2-three-phase-named` (KPDN1 VR/VY/VB/IR/IY/IB), `uat-3-three-phase-generic` (CH1…CH6), `uat-4-line-to-line-multibay` (KPDN1/KPDN2/MCRS contexts), `uat-5-large-60s` (300,001 samples) and `uat-6-other-time-base` (another date and rate).

**Simplified checklist (Calculated Channels > choose an operation > Configure Operation):**
1. *Empty:* every operation starts with "Assign an input to inspect its waveform." (L-L: "Select an Engineering Context to inspect its inputs.").
2. *Unary* (Reverse Polarity, Absolute Value, Multiply by Constant): assign `VA`: one plot, `Voltage · kV`; remove it and the plot goes.
3. *Addition / Subtraction:* add `VA`, `VB`, `VA`: one pane, two traces, legend `1, 3 VA` and `2 VB`; reorder with the arrows: the tags follow and nothing reloads.
4. *RMS and ROCOF:* the input itself is drawn (VA, FREQ), not a result.
5. *Single-phase power:* Voltage and Current in two panes with their own units; assign the second input and check that the first plot's axis stays complete.
6. *Three-phase power:* with `uat-2`, three voltages in one pane, three currents in another, `Pair 1/2/3` tags.
7. *Line-to-Line:* select the `KPDN1` context: three plots tagged V<sub>R</sub>, V<sub>Y</sub>, V<sub>B</sub>; switch the output (AB shows two); the card follows the applied inputs.
8. *Independent recordings:* `uat-1` + `uat-6`, Addition, `VA` from each: two panes and the "not time-aligned" line.
9. *Large recording:* `uat-5`, any operation: drag-zoom on the time axis (the plot refines), double-click to return.
10. *Themes / sizes:* switch Light/Dark; narrow the window (stacked below about 640 px): the card keeps its size and scrolls.
11. *Report:* anything unclear in the legend wording; the repeated second labels on short recordings (pre-existing, shared with the Waveform).

## 9. Remaining qualifications and the regression-scope statement

- Synthetic recordings only; no real owner recordings; Chromium only (no Firefox/WebKit).
- No application-wide backend or browser suite was run. **Reason:** no shared helper in `index.html` was changed (markup, one stylesheet link and one script tag only) and no backend file changed; the risk is local to the Calculated Channels editor, whose whole browser family (315) and every frontend static suite (2,482) were run. A broader run before integration is a separate authorization.
- The repeated X-axis second labels on short recordings belong to the shared clock-time formatter (pre-existing); not changed.
- Retrieval uses the shared endpoint's reduction: when a recording is reduced the legend tooltip says so; a zoom within the point budget retrieves full resolution.
- Deployment prerequisite unchanged: `frontend/Dockerfile` copies no `calculated-channels-*` asset (now 25 files with `calculated-channels-editor-inputs.js` and `.css`); mandatory before any deployment.
- Not started: 2E (Calculated Waveform Preview), 2F (creation and persistence), 2G (default activation and legacy retirement).

## Governance compliance statement

Documents consulted: section 1. Established decisions preserved: DEC-127 (shared renderer helpers, engineering units, no second engine), DEC-212 (raw Current stays engineering; no PU added), DEC-190 follow-up and DEC-207/208/213/217/227 (nothing in this slice validates, acknowledges, classifies or calculates; the assigned inputs, parameters, acknowledgement evidence and the Stage 2 status and findings are unchanged), DEC-220 (the one time-axis authority), DEC-117/118 (the shared formatter; L-L tags follow the context's phase display, never channel names), DEC-226 (plain wording). Approved decision amendments: none; **no existing policy has changed**. Unresolved conflicts: none. Deviations from scope: none (no Preview, creation, persistence, legacy retirement, push, deployment or upstream integration; no concurrent worktree modified).

## 10. Acceptance (2026-12-18)

[DECISION] (owner, 2026-12-18) Slice 2D final owner UAT PASSED. Local acceptance closure recorded; the accepted baseline is code commit `58855fcd` plus the tests-and-docs tip `a218d227` (backend tree unchanged from Stage 2). Slice 2E (Calculated Waveform Preview) authorized as one bounded checkpoint; 2F (creation and persistence) and 2G (default activation and legacy retirement) remain not authorized. Retained for later hardening (not reopening 2D): the shared timestamp-label (repeated second labels on short recordings) and hover-precision observations (both in shared helpers). Retained as a mandatory deployment prerequisite: `frontend/Dockerfile` copies no `calculated-channels-*` asset.

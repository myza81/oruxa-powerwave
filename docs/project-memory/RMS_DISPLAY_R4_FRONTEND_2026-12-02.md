# RMS display mode — R4: frontend Waveform / RMS pane control

**Date:** 2026-12-02
**Branch / worktree:** `feature/rms-display-r4-frontend`, `D:\Programming\oruxa-powerwave\.local-data\rms-r4`, functional commit `fb8daf4`, stacked on the accepted R2 documentation HEAD `d84d231` (R2 functional `3fbf595`).
**Status:** implemented and verified locally. **Not pushed, merged or deployed.** Stopped for owner review; R5 has not been started.
**Authority:** the owner's "RMS R2 Acceptance and R4 Frontend Implementation" (2026-12-02).

Labels follow the project convention: **[FACT]** verified, **[PROPOSAL]** not yet decided, **[OPEN]** needs an owner decision.

---

## 1. Owner decisions recorded by this slice

- **R2 is accepted** (functional `3fbf595`, documentation `d84d231`; 17,397 passed / 411 skipped / 0 failed; 33 of 33 injected regressions caught). Approved with it: whole-request oversize is a 422 (`rms_too_large`); an unreleased request is a 403; the native response is unchanged and stays compatible.
- **OpenAPI limitation recorded for R5:** the RMS response fields (`display_representation` and its members) are not described in the generated OpenAPI document for the eight endpoints. R4 reads them from the live response; documenting them is an R5 task.
- **D1** — merging panes whose states match keeps that representation; merging panes with different representations defaults the merged pane to Waveform (recorded values).
- **D2** — on a temporary busy answer the page honours `Retry-After` with a bounded retry; on retry exhaustion or a complete computation failure the pane returns to Waveform with a concise notification. Recorded values are never presented as RMS. A single unsupported channel keeps an explicit "as recorded" identification.
- **D3** — a representation change resets the affected pane's Y axis to autorange; the X viewport, time alignment, zoom and cursors are preserved.
- **D7** — the Waveform/RMS control carries a non-colour pressed-state cue; the ENG/PU control is not redesigned.
- **Restrictions kept:** no change to the mathematical engines or detector thresholds, no F-1, no chunked RMS, no increase of any approved VPS limit, no unrelated WUI work, nothing pushed, merged or deployed, no PROD.

## 2. What was built (frontend only — `frontend/index.html`)

**[FACT]** One contiguous RMS block plus small hooks into the existing waveform code. No backend file changed in this slice.

- **Control.** Each pane header has a two-button group after ENG/PU: a recorded-waveform icon button (`data-pane-repr="native"`) and an `RMS` text button (`data-pane-repr="rms"`). It appears only on panes that hold a Voltage or Current analog channel (calculated channels by their engineering type; angles excluded), is `aria-pressed`, and the RMS button is `aria-disabled` once the server has said no channel of the pane is eligible. The pressed state adds an inset underline (D7) in addition to the existing tint. ENG/PU and Waveform/RMS are independent: each reads and writes only its own state, and raw Current keeps its existing PU restriction.
- **Representation state.** One value per channel (`wwRepr.requested`), equal across a pane. What the server actually applied is kept per channel (`wwRepr.info`: applied, reason, effective frequency/origin/revision, window length, first valid time); channels the server left as recorded are marked unsupported and shown "as recorded". The effective nominal frequency is read back from the response only to label the chip and tooltip — the page never sends, stores, defaults or computes a frequency, and there is no new frequency control.
- **Selecting RMS.** Eligibility for the pane's channels is checked first (one batched request), ineligible channels are marked, the eligible ones are fetched at full resolution, the pane's Y axis autoranges (D3), and cursor values, peaks and callout anchors are refreshed for the same representation. Selecting Waveform reloads recorded values the same way. A pane with no eligible channel stays on Waveform with the message from the server.
- **Consistency.** Waveform, cursor values, peak values and annotation anchors all send the same `value_representation` for a channel, and only when RMS is both requested and applied; the field is never present in a recorded request. A cursor answer that was requested before a new choice is discarded.
- **Regrouping (D1).** After any layout rebuild the pane state is reconciled: a pane whose channels all match keeps that representation; a mixed pane becomes Waveform with the notice "Panes with different representations were combined. Showing recorded values." A channel added to an RMS pane follows the pane.
- **Nominal Frequency.** The existing `nominal-frequency-changed` notification refreshes every RMS pane from the new effective frequency (the server answers with the new value; the chip and tooltip follow).
- **Labels.** A small chip in the legend (`RMS`, `As recorded`, `RMS…` while loading) and a hover suffix with the window and frequency. Notices use the existing pane error line.

## 3. Request coordination (inside the approved backend limits)

**[FACT]** Backend limits are unchanged (8 RMS in flight, 2 eligibility in flight, 1 compute slot, queue timeout 15 s). The page adds one small RMS-only scheduler:

- at most **2** RMS requests in flight, FIFO, abort-aware (the backend's eligibility limit is 2, and R2 showed that more simultaneous cold requests are mostly refused);
- a `503 rms_busy` is retried after its `Retry-After` (default 5 s, capped at 10 s), at most **3** retries per request; exhaustion reverts the pane (D2);
- one batched eligibility request per pane choice (64-channel cap respected); no duplicate request for the same channel and representation;
- each choice carries a flow token and an `AbortController`; a newer choice, a layout rebuild or a removal cancels the old flow, and a late answer from a cancelled flow is discarded. Recorded (Waveform) requests do not go through the scheduler.

## 4. Loading state (LS-01..LS-10)

**[FACT]** The existing pane loader is reused, centred in the affected pane with a spinner and real stage text — "Checking RMS eligibility…" then "Preparing RMS waveform…" — while the previous waveform stays visible, dimmed by opacity only (so the pane keeps its size). It clears on completion, failure and cancellation, never blocks another pane, and uses no timer-driven text and no percentage. UAT-LS-1..9 ([RMS_WAVEFORM_TOGGLE_FRONTEND_ACCEPTANCE_AND_UAT_2026-11-29.md](RMS_WAVEFORM_TOGGLE_FRONTEND_ACCEPTANCE_AND_UAT_2026-11-29.md)) **remain "not yet verified by owner"**: the browser tests below are engineering evidence, not owner UAT.

| LS | Evidence |
|---|---|
| LS-01/02 in-pane, spinner + concise stage text | `loading state: in-pane spinner…` (loader inside the pane's box, stage text matches) |
| LS-03/04 previous waveform kept, dimmed; no layout shift | same test (trace count unchanged, chart opacity < 1, pane width/height identical before, during and after) |
| LS-05 no duplicate requests | `six-channel cold toggle…` (6 waveform GETs, 1 eligibility) |
| LS-06 other panes not blocked | same loading test (the other pane's loader stays hidden, its zoom works and its control is enabled while this pane waits) |
| LS-07 clears on success, failure, cancellation | loading tests, 500 failure and cancel-by-Waveform |
| LS-08 outdated responses ignored | `rapid toggling…` and cancel test |
| LS-09 no artificial delay or percentage | text contains no `%`; static guard forbids timers in the block |
| LS-10 reuse of existing components | static guard: the stage uses `panel.loadingEl`; notices use the pane error line |

## 5. Verification

| Check | Result |
|---|---|
| New browser spec `browser-tests/rms_waveform_toggle.spec.js` (15 tests, real backend, synthetic COMTRADE) | **15 passed** (two consecutive full runs) |
| New static guards `backend/tests/test_frontend_rms_waveform_toggle.py` (9) with the related guard suites (user-facing copy, NF-3B call-path, RMS R1/R2/R3 guards) | **129 passed** |
| `pytest -k frontend` (all static frontend suites) | passed (exit 0) |
| Existing native waveform and PU browser specs (`per-unit-*`, `waveform-*`, `playback_waveform_ownership`: 240 tests) | 234 passed, 4 skipped, **2 failed → both investigated and resolved, see section 6**; both specs re-run in full afterwards: 35 passed |
| Specs sharing the fetch core and the NF listener (Event Reconstruction cursors/annotations/PU/time/combined/grouped, calculated-current PU, auto PU import, NF-2, NF-3E staleness) | **114 passed, 1 skipped, 0 failed** |
| Backend regression | not repeated: no backend behaviour changed in R4 (the only backend changes are test files: the three "frontend untouched" statements retired and one reviewed token count) |

Screenshots (normal, loading, completed RMS, and the zoomed pane after the Y refit) are in `evidence/rms-r4-2026-12-02/`.

What the 15 browser tests cover: control visibility and ARIA state, the non-colour cue, ENG/PU independence both ways, native requests free of any representation field, the loader lifecycle, 500, 403, 422 per channel, 503 with a successful retry and with exhaustion, rapid toggling both ways, six-channel cold and warm toggle, Y autorange with X and cursors preserved, cursor values as RMS, regrouping (match keeps RMS, mix goes to Waveform with the notice), and a real Nominal Frequency change (Manual 60 Hz through Recording Details: the RMS pane refetches, the response reports 60 Hz / `manual` / revision 1 and a 1/60 s window).

## 6. Findings

1. **Two existing tests were adapted (not silently):** both passed on the R2 baseline and failed with R4, for reasons that follow from the new control.
   - `waveform-pane-y-controls.spec.js` "native keyboard activation…" expected the very next Tab after the pane identity to land on Zoom Y Out. The Waveform/RMS buttons now sit between them, so the test tabs through them first (they are two real, keyboard-reachable buttons in visual order).
   - `per-unit-display-synchronization.spec.js` "callout and peak readouts…" opens the annotation drawer, which narrows the pane; the wider header then places the ENG button under a peak-annotation box (annotation overlays are drawn above the pane header — pre-existing). The test's `switchMode` helper now closes the drawer first. **[OPEN]** annotation boxes can cover pane-header controls at narrow widths; this predates R4 but R4's wider header makes it easier to hit. Not changed here (unrelated WUI work).
2. **Concurrency is measured in the page** (RMS fetches in flight from call to settle) because Playwright's request-finished events lag the page and once read 3 for a scheduler that never exceeds 2.
3. **Cold six-channel toggle:** every own request was accepted (no 503), maximum 2 in flight, one eligibility request plus six waveform GETs, about 0.7–1.0 s on this workstation for a 0.2 s, 1 kHz synthetic record; the warm toggle (backend cache) took about 0.8 s. These are workstation figures on tiny records, **not VPS performance**; larger-record and DEV timings belong to R5.
4. Retry exhaustion makes 12 waveform attempts for a three-channel pane (3 × (1 + 3)), at the 1 s test `Retry-After`; the default `Retry-After: 5` would take 15 s per round before reverting.

## 7. Known limitations

- Narrow panes: the legend chip is truncated to `RMS…` while loading.
- A pane that holds both RMS-eligible and ineligible channels shows the ineligible ones "as recorded" next to RMS traces on the same Y axis; the legend chip is the only differentiator.
- Event Reconstruction is untouched: it keeps recorded values (it shares the fetch core, which sends no representation field unless asked).
- No new nominal-frequency control; R4 shows the frequency the server used.
- The OpenAPI document does not describe the RMS response fields (recorded above for R5).
- UAT-LS-1..9 and the rest of the RMS owner UAT are not yet run by the owner.

## 8. R5 readiness

R5 (validation, documentation and owner UAT) can start on owner approval. Inputs: this report, the OpenAPI response documentation, the full browser/backend regression, DEV timing on the VPS at realistic record sizes, and the consolidated NF UAT that follows the RMS toggle.

## 9. Governance

No existing function or workflow was changed beyond the additive hooks listed above; native requests and rendering are byte-for-byte as before. The two test adaptations in section 6 are reported rather than hidden and may be reversed by the owner.

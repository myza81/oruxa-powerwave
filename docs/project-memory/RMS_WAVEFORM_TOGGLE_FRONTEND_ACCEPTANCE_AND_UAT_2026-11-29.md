# RMS Waveform Toggle — mandatory frontend acceptance requirements and owner UAT checklist

Date recorded: 2026-11-29. **Status: REQUIREMENTS RECORDED. Nothing in this document is implemented, and no UAT item has been verified by the owner.**

Labels follow the project convention: **[FACT]** verified, **[PROPOSAL]** not yet decided, **[OPEN]** needs an owner decision. Everything not labelled is the owner's requirement, recorded as given.

## 1. Where this applies

These requirements bind the **frontend integration slice (R4)** of the RMS Waveform Toggle ([stage-2 design](#7-sources), slice order R0 → R1 → R3 → R2 → R4 → R5). They are **not** part of the backend-only R1 slice and R1 contains no frontend change (a test guards this: `test_rms_display_call_path_guard.py`). Owner instruction (2026-11-29): *"Implement this requirement during the applicable frontend integration slice."*

## 2. Loading-state requirement (owner-approved, mandatory)

When RMS eligibility detection or RMS waveform preparation is in progress for a pane, the pane shows a loading state. Each line is an acceptance criterion:

| ID | Requirement |
|---|---|
| LS-01 | An animated loading indicator is **centred inside the affected preview waveform pane**. |
| LS-02 | It is a **lightweight animated spinner consistent with the existing application styling**; an existing loading component is **reused where one is available**. |
| LS-03 | **Concise contextual text** accompanies it, chosen by the **actual processing stage**: "Checking RMS eligibility…" while eligibility is being determined; "Preparing RMS waveform…" while the RMS waveform is being prepared. |
| LS-04 | The **existing waveform stays visible, at reduced opacity**, behind the indicator. |
| LS-05 | **Pane dimensions are preserved and no layout shift occurs** when the loader appears or disappears. |
| LS-06 | **Duplicate requests are prevented while processing** (the same request is not issued again for the same pane while one is pending). |
| LS-07 | **Other waveform panes and unrelated application controls are not blocked.** |
| LS-08 | The loader is **removed on successful completion, on failure, and on cancellation**. |
| LS-09 | **Outdated asynchronous responses cannot update the current pane** (a late or superseded response changes neither the displayed waveform nor the loader of the newer request). |
| LS-10 | **No artificial processing delay and no simulated percentage progress.** The indicator reflects only the real pending state. |

## 3. How it fits the approved design

[FACT] The stage-2 design already contains the machinery these criteria need; R4 reuses it rather than inventing a second one:

- **Reuse of the existing loader:** design §15.7 names the existing `.ww-chart-loading` spinner and `.ww-error` for loading and failure visuals.
- **Outdated responses (LS-09):** design §14.4 handles races with the request sequence number and `AbortController`, the display-context fingerprint (which includes a representation signature) and the workspace epoch; a late response of an obsolete representation fails the fingerprint check and is dropped.
- **Requested versus applied (design §14.3):** the pane draws from the *applied* state, never from the requested one, so a native trace can never be presented as RMS.
- **Backend cancellation (design §14.5):** aborting the HTTP request does not stop the backend computation. LS-08's "cancellation" therefore means *the client no longer waits for, and ignores, the response*; the server-side protection stays the admission control of slice R3.

[PROPOSAL, to be confirmed in the R4 brief] **One refinement of the design is required by LS-04.** Design §14.3 shows an uncached RMS request as "blank + pane spinner" (the pane's arrays are retired while pending). The owner requirement is that the existing waveform stays visible, dimmed. The two are compatible with the rule that matters: the dimmed trace is the **native** (recorded) trace, carries **no RMS chip** and is **never labelled RMS** until a response with `applied: "rms"` arrives, so an instantaneous trace still cannot be mistaken for RMS. R4 should show the dimmed native trace under the loader instead of retiring it.

[PROPOSAL] Cancellation and duplicates (LS-06, LS-08): reselecting the representation already requested or applied issues no second request (design §15.4); choosing the *other* representation while one is pending supersedes the pending request (its response is discarded by LS-09) and removes its loader.

[OPEN, for R4 review] None for the requirement itself. The two proposals above are the only interpretations made; they restate the design and do not widen the scope.

## 4. Mandatory frontend acceptance tests (R4)

The browser tests of slice R4 must include, at minimum (one worker at a time, repository practice):

1. The spinner and the stage text are present, centred in the pane's chart area (measured against the pane's bounding box), during a real pending eligibility request and during a real pending RMS waveform request, with the text of the stage that is actually pending.
2. The waveform trace is present with reduced opacity (computed opacity strictly between 0 and 1) and its data unchanged; it is restored to full opacity afterwards.
3. The pane's and its neighbours' bounding boxes are identical before, during and after loading (no layout shift).
4. A second activation while pending issues no second network request (request count asserted).
5. While one pane is loading, another pane's toggle, zoom, cursors and the global controls stay operable.
6. The loader is removed after success, after an HTTP failure (500, 503, 422), after the user returns to Instantaneous, after the pane or channel is removed, and after a workspace reset.
7. A deliberately delayed older response arriving after a newer request neither changes the pane nor removes the newer request's loader.
8. No timer-based minimum display time, no fake delay and no percentage text exist in the implementation (static guard plus a rendered-text assertion).
9. The loader text and spinner use the existing theme tokens and loading component (static guard), in the light and dark themes.

## 5. Owner UAT checklist — RMS Waveform Toggle (loading state)

Every row is **Not yet verified by the owner**. None may be recorded as done until the owner does so. Other RMS Waveform Toggle UAT items are added by the slices that introduce them.

| # | Owner checks | Criteria | Status |
|---|---|---|---|
| UAT-LS-1 | Switch a Voltage or Current pane to RMS on a real recording | LS-01, LS-02: a spinner appears centred in that pane, in the application's usual style | **Not yet verified** |
| UAT-LS-2 | Watch the text during the switch | LS-03: it says what is really happening ("Checking RMS eligibility…", then "Preparing RMS waveform…") | **Not yet verified** |
| UAT-LS-3 | Look at the pane while it loads | LS-04: the recorded waveform is still visible, dimmed | **Not yet verified** |
| UAT-LS-4 | Compare the pane and its neighbours before, during and after | LS-05: nothing moves or resizes | **Not yet verified** |
| UAT-LS-5 | Click the RMS control repeatedly while it loads | LS-06: only one request is made; nothing breaks | **Not yet verified** |
| UAT-LS-6 | Use another pane and the toolbar while one pane loads | LS-07: they keep working | **Not yet verified** |
| UAT-LS-7 | Let it finish; make it fail (for example a channel left as recorded); switch back to Instantaneous mid-load | LS-08: the loader always disappears | **Not yet verified** |
| UAT-LS-8 | Toggle quickly between RMS and Instantaneous, and zoom while loading | LS-09: the pane never shows a result for an earlier choice | **Not yet verified** |
| UAT-LS-9 | Use a large recording | LS-10: no fake delay, no percentage; the indicator ends when the work ends | **Not yet verified** |

This checklist belongs to the RMS owner UAT. The consolidated Nominal Frequency follow-up UAT ([NF_CONSOLIDATED_FOLLOW_UP_UAT_2026-11-28.md](NF_CONSOLIDATED_FOLLOW_UP_UAT_2026-11-28.md), row 1, RMS Waveform Toggle) is run in the same session after the toggle is complete.

## 6. Constraints

R4 starts only after the backend slices it depends on (R3, R2) and on the owner-designated frontend baseline; D1–D3 and D7 are confirmed at R4. Recording this requirement changes no backend contract, no engine and no approved requirement; it adds acceptance criteria to R4.

## 7. Sources

- Owner message "RMS Waveform Toggle — Additional Loading State Requirement" (2026-11-29).
- `WAVEFORM_RMS_DISPLAY_MODE_STAGE2_TECHNICAL_DESIGN.md` (kept outside the repository by the design stage): §14.3 requested versus applied, §14.4 races, §14.5 backend cancellation, §15.4 interaction, §15.7 loading and failure visuals.
- [RMS_DISPLAY_R1_ELIGIBILITY_2026-11-29.md](RMS_DISPLAY_R1_ELIGIBILITY_2026-11-29.md): the backend slice whose response (`reason_code`, `message`) the pane's "as recorded" states build on.

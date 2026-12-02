# RMS Waveform Toggle — owner UAT checklist

**Date prepared:** 2026-12-02 (R5). **Environment:** DEV, after the owner authorises the deployment. **Use:** one real recording with Voltage and Current channels, ideally a long one and one irregularly sampled one.
**Status of every row below: not yet verified by the owner.** An agent never marks a row passed; the owner records the result (Pass / Fail / Note) in the right-hand column.

The loading-state rows UAT-LS-1 to UAT-LS-9 are the rows already recorded in [RMS_WAVEFORM_TOGGLE_FRONTEND_ACCEPTANCE_AND_UAT_2026-11-29.md](RMS_WAVEFORM_TOGGLE_FRONTEND_ACCEPTANCE_AND_UAT_2026-11-29.md); they are repeated here unchanged so this is the only list to work through.

## A. Control and basic behaviour

| # | Do this | Expected | Result |
|---|---|---|---|
| A1 | Open a recording; look at the header of a Voltage pane and a Current pane | A Waveform / RMS control sits beside ENG/PU; the selected button has an underline as well as a tint. Panes with no Voltage or Current channel show no control | not yet verified |
| A2 | Select RMS on the Voltage pane | The pane shows the one-cycle RMS (a flat level for a steady sine, about 0.707 of the instantaneous peak); the Y axis refits; the legend chip says RMS | not yet verified |
| A3 | Hover a trace or the chip | The tooltip names the nominal frequency used, where it came from, and the one-cycle window | not yet verified |
| A4 | Look at the first cycle of the record | The RMS starts after one full cycle (no zero-filled lead-in) | not yet verified |
| A5 | Select Waveform again | The original recorded samples return exactly (same values as before the first toggle, at the same cursor positions) | not yet verified |
| A6 | Switch ENG/PU while RMS is selected, and RMS/Waveform while PU is selected | The two controls are independent; each keeps its own choice. Raw Current still has no PU | not yet verified |
| A7 | Select RMS on a pane that mixes eligible and ineligible channels (for example an already-RMS channel) | Eligible channels show RMS; the others stay as recorded and are marked "As recorded" | not yet verified |

## B. Measurements follow the display

| # | Do this | Expected | Result |
|---|---|---|---|
| B1 | With RMS selected, place cursors A and B and drag them | The cursor values are RMS values; dragging stays smooth; a cursor inside the first cycle shows no value rather than zero | not yet verified |
| B2 | Add a maximum and a minimum peak annotation, and a callout | The values and anchors are those of the RMS trace; toggling back to Waveform moves them back to the recorded peaks | not yet verified |
| B3 | Zoom in on X and pan with RMS selected | The RMS stays correct at every zoom level (it is computed on the full record, not on the zoomed points) | not yet verified |
| B4 | Change the recording's Nominal Frequency (Recording Details, Manual 60 Hz) and return | The RMS pane refreshes by itself; the chip shows 60 Hz; Auto restores the recorded frequency | not yet verified |
| B5 | Toggle RMS, then change the Y axis, then toggle back | Each representation change refits Y; the time range, cursors and alignment do not move | not yet verified |

## C. Regrouping, busy and failure

| # | Do this | Expected | Result |
|---|---|---|---|
| C1 | Put two separate panes on RMS, then group them | The merged pane stays RMS | not yet verified |
| C2 | Put only one of two separate panes on RMS, then group them | The merged pane shows recorded values and says so | not yet verified |
| C3 | Select RMS on a six-channel pane of a long recording; repeat once | It loads without an error message; the second time is quicker | not yet verified |
| C4 | While another user or tab is also loading RMS (if practical), select RMS | At worst a short wait; if the server is busy the pane returns to Waveform with a clear message, never showing recorded values as RMS | not yet verified |
| C5 | Use an irregularly sampled recording | RMS works or the pane says why it cannot; other panes stay responsive | not yet verified |

## D. Loading state (mandatory; rows carried over from the R4 acceptance)

| # | Do this | Expected | Result |
|---|---|---|---|
| UAT-LS-1 | Switch a Voltage or Current pane to RMS on a real recording | A spinner appears centred in that pane, in the application's usual style | not yet verified |
| UAT-LS-2 | Watch the text during the switch | It says what is really happening ("Checking RMS eligibility…", then "Preparing RMS waveform…") | not yet verified |
| UAT-LS-3 | Look at the pane while it loads | The recorded waveform is still visible, dimmed | not yet verified |
| UAT-LS-4 | Compare the pane and its neighbours before, during and after | Nothing moves or resizes | not yet verified |
| UAT-LS-5 | Click the RMS control repeatedly while it loads | Only one request is made; nothing breaks | not yet verified |
| UAT-LS-6 | Use another pane and the toolbar while one pane loads | They keep working | not yet verified |
| UAT-LS-7 | Let it finish; make it fail (for example a channel left as recorded); switch back to Waveform mid-load | The loader always disappears | not yet verified |
| UAT-LS-8 | Toggle quickly between RMS and Waveform, and zoom while loading | The pane never shows a result for an earlier choice | not yet verified |
| UAT-LS-9 | Use a large recording | No fake delay, no percentage; the indicator ends when the work ends | not yet verified |

## E. Annotation placement and release visibility (implemented in R5; owner to confirm)

| # | Do this | Expected | Result |
|---|---|---|---|
| E1 | Add a maximum peak and a callout near the top of a pane, with the Annotations drawer open and the window narrow | The new box sits just below the pane header, never over the pane name, ENG/PU, Waveform/RMS or the zoom buttons; its leader line still ends at the point you clicked and the value is unchanged. (At the narrowest widths the Annotations drawer itself can cover the right-hand zoom buttons, with or without annotations: close the drawer to use them.) | not yet verified |
| E2 | Add a callout in the middle of a pane | The box appears where it always did (up and to the right of the point) | not yet verified |
| E3 | Drag a box over the header yourself, then add another annotation or resize the window | Your box stays exactly where you put it | not yet verified |
| E4 | On DEV the control is shown; (owner-side, only if a non-released environment is available) the control is not shown there | Waveform/RMS appears only where RMS is released | not yet verified |

## F. After this list

The consolidated Nominal Frequency follow-up UAT ([NF_CONSOLIDATED_FOLLOW_UP_UAT_2026-11-28.md](NF_CONSOLIDATED_FOLLOW_UP_UAT_2026-11-28.md)) is run **after** this RMS UAT, as already decided. Nothing here replaces it.

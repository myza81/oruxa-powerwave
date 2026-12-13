# Consolidated owner UAT checklist for the earlier outstanding acceptance items (2026-12-13)

Status: **NOTHING IN THIS DOCUMENT HAS BEEN VERIFIED BY THE OWNER.** It regroups, without dropping a requirement, the open rows of: the RMS Waveform Toggle owner UAT ([RMS_WAVEFORM_TOGGLE_OWNER_UAT_CHECKLIST_2026-12-02.md](RMS_WAVEFORM_TOGGLE_OWNER_UAT_CHECKLIST_2026-12-02.md), 30 rows A1–E4), the Nominal Frequency consolidated follow-up ([NF_CONSOLIDATED_FOLLOW_UP_UAT_2026-11-28.md](NF_CONSOLIDATED_FOLLOW_UP_UAT_2026-11-28.md), 9 rows N1–N9), the Timestamp Display Standardisation owner review ([TIMESTAMP_DISPLAY_STANDARDISATION_2026-12-04.md](TIMESTAMP_DISPLAY_STANDARDISATION_2026-12-04.md)) and the Recording Timestamp declared-offset condition ([RECORDING_TIMESTAMP_VERIFICATION_CLOSURE_2026-12-03.md](RECORDING_TIMESTAMP_VERIFICATION_CLOSURE_2026-12-03.md)). The original rows stay authoritative; this is a plan for running them together. Hierarchical Channel Grouping and the Floating Cards integration have no outstanding item.

**You need:** one real recording with a Voltage and a Current channel (ideally long); a second copy of it (to give a different nominal frequency); an irregularly sampled recording and a large recording if you have them (rows that need them are marked and are recorded **not verified** if you do not); optionally a second browser tab. Record Pass / Fail / Note / Not verified per row — nothing is assumed.

## Workflow W1 — the RMS display on one recording

Open the recording in Waveform; display one Voltage channel and one Current channel in separate panes.

| Step | Do this | Expected | Covers |
|---|---|---|---|
| 1.1 | Look at the header of the Voltage pane, the Current pane and (if you have one) a pane with neither | A Waveform / RMS control sits beside ENG/PU on the Voltage and Current panes, the selected button has an underline as well as a tint; a pane with no Voltage or Current channel shows no control | A1 |
| 1.2 | On the Voltage pane select RMS, and **watch the pane while it loads** | A spinner appears centred in that pane in the usual style; the text says "Checking RMS eligibility…" and then "Preparing RMS waveform…"; the recorded waveform stays visible, dimmed; nothing moves or resizes in the pane or its neighbours. When done: the pane shows the one-cycle RMS (a flat level, about 0.707 of the instantaneous peak for a steady sine), the Y axis refits, the legend chip says RMS | A2, UAT-LS-1, UAT-LS-2, UAT-LS-3, UAT-LS-4 |
| 1.3 | Switch the Current pane to RMS and, **while it loads**, click the RMS control repeatedly, then use the Voltage pane and the toolbar | Only one request is made and nothing breaks (optional: the browser's Network panel); the other pane and the toolbar keep working | UAT-LS-5, UAT-LS-6 |
| 1.4 | Hover a trace and the legend chip; look at the first cycle of the record | The tooltip names the nominal frequency used, where it came from, and the one-cycle window; the RMS starts after one full cycle (no zero-filled lead-in) | A3, A4 |
| 1.5 | Before step 1.2 note a cursor reading at a chosen position (or do this on the other pane), then select Waveform again | The original recorded samples return exactly: the same values as before the first toggle at the same cursor positions | A5 |
| 1.6 | Switch ENG/PU while RMS is selected; then switch RMS/Waveform while PU is selected | The two controls are independent and each keeps its own choice; raw Current still has no PU | A6 |
| 1.7 | Select RMS on a pane that mixes an eligible channel and an ineligible one (for example an already-RMS channel) | Eligible channels show RMS; the others stay as recorded and are marked "As recorded" | A7 |
| 1.8 | Toggle quickly between RMS and Waveform, and zoom while a load is running | The pane never shows a result for an earlier choice | UAT-LS-8 |

## Workflow W2 — measurements, annotations and the axis follow the display

Same recording, Voltage pane on RMS.

| Step | Do this | Expected | Covers |
|---|---|---|---|
| 2.1 | Place cursors A and B and drag them (include a position inside the first cycle) | The cursor values are RMS values; dragging stays smooth; a cursor inside the first cycle shows no value rather than zero | B1 |
| 2.2 | Add a maximum and a minimum peak annotation and a callout; then toggle back to Waveform | The values and anchors are those of the RMS trace; toggling back moves them to the recorded peaks | B2 |
| 2.3 | Zoom in on X and pan with RMS selected | The RMS stays correct at every zoom level (it is computed on the full record, not on the zoomed points) | B3 |
| 2.4 | Toggle RMS, change the Y axis, toggle back | Each representation change refits Y; the time range, cursors and alignment do not move | B5 |
| 2.5 | Open the Annotations drawer, narrow the window, and add a maximum peak and a callout near the **top** of a pane | The new box sits just below the pane header and never over the pane name, ENG/PU, Waveform/RMS or the zoom buttons; its leader line still ends at the clicked point and the value is unchanged. (At the narrowest widths the drawer itself can cover the right-hand zoom buttons, with or without annotations: close the drawer to use them) | E1 |
| 2.6 | Add a callout in the middle of a pane | The box appears where it always did (up and to the right of the point) | E2 |
| 2.7 | Drag a box over the header yourself, then add another annotation or resize the window | Your box stays exactly where you put it | E3 |

## Workflow W3 — Nominal Frequency: one change, every consumer

Recording A (the real recording) and recording B (a second copy). Keep a note of the frequency each screen reports at each step.

| Step | Do this | Expected | Covers |
|---|---|---|---|
| 3.1 | In Recording Details set recording A's Nominal Frequency to **Manual 60 Hz**; return to the RMS Voltage pane | The RMS pane refreshes by itself; the chip shows 60 Hz (tooltip: frequency used and its origin); the RMS display uses the recording's effective frequency | B4 (first half), N1 |
| 3.2 | Create an RMS calculated channel from recording A in the builder, leaving frequency on its default; then create a second with an **explicit** frequency | The default follows the recording: the channel is created at, and stores, 60 Hz; the explicit one stays explicit at the value you chose | N2 |
| 3.3 | Create a single-phase and a three-phase Power channel on recording A | Each is calculated at, and stores, the effective frequency (60 Hz) | N3 (first half) |
| 3.4 | Set recording B to a **different** frequency (leave it Auto, or Manual 50 Hz), then create a Power channel using voltage from A and current from B | The creation is refused with `nominal_frequency_mixed` | N3 (second half) |
| 3.5 | Open the Phasor calculator on recording A; then on A and B together | A: its reference frequency is the recording's effective frequency (60 Hz). A and B disagreeing: refused unless you give an explicit override | N4 |
| 3.6 | Open Overcurrent analysis on recording A | The reference frequency follows the recording (60 Hz) | N5 |
| 3.7 | Open Compliance analysis on recording A; then change the frequency again (step 3.9) and return to it | Readiness and measurement use the effective frequency; a changed frequency proposes a new RMS step | N6 |
| 3.8 | Run Event detection on recording A; then RMS-based oscillation analysis (use A and B together for the disagreeing case) | Event detection reports and uses the effective frequency; the oscillation representation uses the effective frequency and labels its origin (recording, assumed, Manual); members that disagree report `nominal_frequency_mixed` | N7, N8 |
| 3.9 | Set recording A back to **Auto** (or another value); open Recording Details/Waveform and the calculated channels created in 3.2 and 3.3 | The RMS pane refreshes and shows the recorded frequency again (Auto restores it); the recording-following RMS and Power channels are marked **stale**; a stale one is refused as an input to a new calculation; its stored values do not change. Restore Manual 60 Hz: the stale marks clear | B4 (second half), N9 |

## Workflow W4 — regrouping, large and irregular recordings, busy and failure paths

| Step | Do this | Expected | Covers |
|---|---|---|---|
| 4.1 | Put two separate panes on RMS, then group them | The merged pane stays RMS | C1 |
| 4.2 | Put only one of two separate panes on RMS, then group them | The merged pane shows recorded values and says so | C2 |
| 4.3 | Select RMS on a six-channel pane of a long recording; repeat once | It loads without an error message; the second time is quicker | C3 |
| 4.4 | *(if practical)* While another tab or user is loading RMS, select RMS | At worst a short wait; if the server is busy the pane returns to Waveform with a clear message, never showing recorded values as RMS | C4 |
| 4.5 | Use an irregularly sampled recording | RMS works or the pane says why it cannot; other panes stay responsive | C5 |
| 4.6 | Let a load finish; make one fail (for example leave a channel as recorded); switch back to Waveform in the middle of a load | The loader always disappears | UAT-LS-7 |
| 4.7 | Use a large recording | No fake delay, no percentage; the indicator ends when the work ends | UAT-LS-9 |

## Workflow W5 — release visibility

| Step | Do this | Expected | Covers |
|---|---|---|---|
| 5.1 | On DEV note that the Waveform / RMS control is shown. **Only if a non-released environment is available**, open the same page there | DEV: the control is shown. A non-released environment: the control is not shown (Waveform / RMS appears only where RMS is released) | E4 |

*DEV is a released environment, so only the first half can be checked here; if no other environment exists, record the second half **not verified** (it is not converted into an accepted risk).*

## Workflow W6 — timestamps

| Step | Do this | Expected | Covers |
|---|---|---|---|
| 6.1 | Take a recording whose time reference is **unknown** (typically a BEN recording) and open Recording Details | Start and Trigger show the raw digits with "(timezone unverified)" | TS-1 |
| 6.2 | Assign a time reference (for example UTC+00:00) in the Recording Timestamp dialog. With display timezone Asia/Kuala_Lumpur, the record's example is raw `2026-10-16 18:03:14.5354` becoming `2026-10-17 02:03:14.5354` | Start and Trigger show the **effective** instant in the configured display timezone; the badge still reads `UTC+00:00`; the dialog still shows the original timestamps unchanged | TS-2, TS-3 |
| 6.3 | Look at the Event-date grouping and the recording label in Recording Details and in the Waveform Available Channels list | The group date is the **displayed** Trigger date (here `2026-10-17`) and the recording label is the displayed Trigger clock (here `02:03:14.535`) in both lists | TS-4 |
| 6.4 | Use "Preserve Raw Time" | The raw digits return with "(timezone unverified)", the original date group and clock label | TS-5 |
| 6.5 | Assign a reference equal to the display timezone (for example UTC+08:00) | The digits equal the original digits — correct, not a defect | TS-6 |
| 6.6 | *(owner review points, decide and record)* (i) the "(UTC±hh:mm; user assigned)" suffix is no longer on the value: the badge, the dialog and the Start tooltip carry it — acceptable? (ii) the dialog shows no display-timezone row — wanted? (iii) a real **declared-offset** recording is not verified on any backend fixture | A recorded decision for (i) and (ii); (iii) is the next row | TS-7 |
| 6.7 | *Only if you have a recording whose clock offset is declared in the file (`verified_local`):* open its Recording Timestamp dialog | A read-only dialog with the declared offset and the original and effective timestamps consistent with it; otherwise record **not verified** | RT-1 |

## Traceability — every original requirement and where it is verified

| Original | Source | Workflow step | Original | Source | Workflow step |
|---|---|---|---|---|---|
| A1 | RMS | 1.1 | UAT-LS-1 | RMS | 1.2 |
| A2 | RMS | 1.2 | UAT-LS-2 | RMS | 1.2 |
| A3 | RMS | 1.4 | UAT-LS-3 | RMS | 1.2 |
| A4 | RMS | 1.4 | UAT-LS-4 | RMS | 1.2 |
| A5 | RMS | 1.5 | UAT-LS-5 | RMS | 1.3 |
| A6 | RMS | 1.6 | UAT-LS-6 | RMS | 1.3 |
| A7 | RMS | 1.7 | UAT-LS-7 | RMS | 4.6 |
| B1 | RMS | 2.1 | UAT-LS-8 | RMS | 1.8 |
| B2 | RMS | 2.2 | UAT-LS-9 | RMS | 4.7 |
| B3 | RMS | 2.3 | E1 | RMS | 2.5 |
| B4 | RMS | 3.1 and 3.9 | E2 | RMS | 2.6 |
| B5 | RMS | 2.4 | E3 | RMS | 2.7 |
| C1 | RMS | 4.1 | E4 | RMS | 5.1 |
| C2 | RMS | 4.2 | N1 | NF | 3.1 |
| C3 | RMS | 4.3 | N2 | NF | 3.2 |
| C4 | RMS | 4.4 | N3 | NF | 3.3 and 3.4 |
| C5 | RMS | 4.5 | N4 | NF | 3.5 |
| N5 | NF | 3.6 | N8 | NF | 3.8 |
| N6 | NF | 3.7 | N9 | NF | 3.9 |
| N7 | NF | 3.8 | TS-1 … TS-7 | Timestamp display | 6.1 … 6.6 |
| RT-1 | Timestamp verification condition | 6.7 | | | |

All 30 RMS rows (A1–A7, B1–B5, C1–C5, UAT-LS-1–9, E1–E4) and all 9 Nominal Frequency rows (N1–N9) appear exactly once or more above. Also still open and **not** part of this checklist because they need other resources: the realistic DEV performance verification of RMS (your recordings, a quiet window, read-only VPS measurements) and the retained unverified environments (headed Safari, iOS, screen reader).

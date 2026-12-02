# Backlog item — the Annotations drawer covers the right-hand Y buttons at narrow widths

Recorded 2026-12-02 during RMS R5. Status: **deferred (WUI backlog), not resolved within R5** (owner decision, R5 interim and final reviews). No file was changed for it.

## Observation

At a window width of about 560 px with the Annotations drawer open, the drawer (a fixed overlay, `#wwAnnotationListBody` / `.ww-annotation-drawer-body`) is the topmost element at the centre of the pane's right-hand **Zoom Y Out, Zoom Y In and Autoscale Y** buttons, so they cannot be clicked until the drawer is closed. The pane-header content wraps to a second row at that width, and the drawer overlays the right-hand part of it.

## Evidence

- A probe at 560 x 900 with **no annotation created** and the drawer open: `document.elementFromPoint` at the centre of each of the three Y buttons returns the drawer body; with the drawer closed the buttons receive the point. Identity, ENG/PU and Waveform/RMS (to the left) are not covered. At 1500 px and 760 px nothing is covered.
- It is therefore the drawer's own overlay, not an annotation box, and it is independent of the R5 default-placement correction (which keeps new boxes clear of the header and is tested at 1500, 760 and 560 px).

## Scope for a later WUI slice

Decide whether the drawer should push or resize the work area, leave the pane header clear, or whether the header controls should reflow; verify with the existing pane-header specs at 560 px. No redesign is proposed here.

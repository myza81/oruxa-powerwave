# Backlog item — four annotation interaction findings (deferred technical debt)

Recorded 2026-12-07 while fixing the orphaned annotation connector ([ANNOTATION_DELETE_CONNECTOR_FIX_2026-12-07.md](ANNOTATION_DELETE_CONNECTOR_FIX_2026-12-07.md)). Status: **deferred; not fixed, and not part of that fix** (owner instruction). All four reproduce identically on the unmodified baseline `origin/main` `930c782`, so none is a regression from the floating-card or adaptive-height work. No code was changed for any of them.

## 1. Keyboard interaction with the drawer delete button

Enter or Space on a drawer row's delete button does not delete the annotation: the row's own keydown handler calls `preventDefault()` and only selects the row. Mouse deletion works. Needs a decision on keyboard semantics for the row and its inner button, and an accessibility check.

## 2. Two-click deletion while text is being edited

Deleting a Callout while its text is being edited needs two clicks: the first mousedown blurs the textarea, the drawer list re-renders under the pointer, and the click is lost. Needs a decision on whether blur-commit should defer the re-render, or the click be re-dispatched.

## 3. Newly created Peak connector offset

A freshly created Peak's connector start sits about 7.5 px off its box until the next render of any kind: it is laid out before the box's two label lines are filled in. Any later `wwRenderAnnotations()` (including a delete of another annotation) corrects it.

## 4. Event Reconstruction annotation deletion — independent assessment needed

Event Reconstruction has its own server-backed annotation system (`wwEr*`, `#wwErCalloutConnectorLayer`), whose delete refetches and re-renders with its own sweep. By code reading it is unaffected by the Waveform defect, but it was **not** exercised in a browser; it needs its own independent assessment before being declared clean.

## Not covered by this backlog

"Start New Workspace" (`wwClearWorkspace({resetSourceBounds:true})`) clears the map then calls `wwRenderAnnotations()`; verified by code reading only, with no browser test.

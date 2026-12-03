# RMS Waveform Toggle — UAT cosmetic refinements 01 and 02

**Date:** 2026-12-03. **Baseline:** `main` `93f8e62` (DEV build under owner UAT). **Branch:** `feature/rms-uat-cosmetic-01`, worktree `.local-data/rms-uat-cosmetic-01`. **Local only: not pushed, merged or deployed. PROD untouched.**

Scope: CSS only, in `frontend/index.html`. No change to RMS calculation or eligibility, ENG/PU behaviour, request scheduling or caching, Nominal Frequency, the loading animation, or any backend code.

## Change

- The ENG/PU (`.ww-pane-unit-mode`) and Instantaneous/RMS (`.ww-pane-repr`) pane controls now share **one** rule set instead of two copies.
- **Square corners.** The two `border-radius: 999px` declarations are gone. Because the global `button` rule (`border-radius: var(--radius)`, 8px) and the clipping `.theme-toggle` container (also `var(--radius)`, `overflow: hidden`) would otherwise round the buttons, both set `border-radius: 0` explicitly. The container is now `overflow: visible`, so the keyboard focus ring is no longer clipped at the group edge.
- **Common pattern:** height 24px, padding 0 6px, 1px transparent border, 10px / weight 600 text, `line-height: 1`; rest colour `--text-dim`; hover and selected use `--hover-tint` with `--panel-border`; focus ring 2px `--accent`, offset 1px.
- **Selected state (refinement 01, then 02):** refinement 01 gave both controls the same pressed style (the RMS control's inset underline bar was extended to ENG/PU). Refinement 02 (owner request) **removed the inset shadow / underline bar from both**: the selected segment is now flat, the `--hover-tint` background plus a visible 1px `--panel-border` border, identical in the two controls (`box-shadow` is `none` in every state). Selected therefore looks the same as hover; an unselected, unhovered button has no tint and a transparent border.
- Instantaneous icon, RMS text, `aria-pressed`, `aria-label`, `title`, `role="group"` and the markup are untouched. The two groups remain independent (one does not change the other's state).
- Not changed: the legend chip (`.ww-repr-chip`, still a rounded chip; not a button).

## Evidence

- Screenshots, light and dark, six states each, before (`93f8e62`) beside the final result (refinements 01 + 02): [before-after-light.png](evidence/rms-uat-cosmetic-01/before-after-light.png), [before-after-dark.png](evidence/rms-uat-cosmetic-01/before-after-dark.png). Computed-style measurements: `evidence/rms-uat-cosmetic-01/*-metrics.json`.
- New spec `browser-tests/rms_control_cosmetic_refinement.spec.js`: equal computed height, padding, border, typography, radius 0 (buttons and containers), matching rest/hover/selected/focus styles, a shared top edge, a flat selected state (no shadow, tint plus visible border), retained accessibility attributes, and functional independence (light and dark).
- `backend/tests/test_frontend_rms_waveform_toggle.py`: the test that pinned the old ENG/PU pressed rule is replaced by one that pins the shared pattern.

# Main navigation sidebar redesign — local owner UAT acceptance

Owner visual UAT: 2026-12-20. Final local verification: 2026-12-21. Status: accepted for a feature-branch commit. Branch: `feature/sidebar-navigation-redesign-20261219`, based on `b978a93b` (`uat/dev-d3-gate-20261219`). The branch is held for later integration with Claude's parallel WUI work. No push, merge or deployment is authorised.

## Approved presentation and behaviour

- Order: Recording Details, Table, Waveform, Event Reconstruction, Calculated Channels, Analysis, Compliance, Calculator; Settings stays at the bottom. Table still exists only when the existing `tablePageDefault` release gate is open. The gate itself is unchanged.
- Main sidebar: 60 px collapsed, 236 px expanded, 40 px items, 20 px navigation icons, 6 px item radius, compact spacing, subtle hover and active tint, and a thin blue active indicator.
- Expanded header: Powerwave wordmark and a directional collapse icon. Collapsed header: directional expand icon. The global header remains; its possible removal is a separate future task.
- Toggle: 32 × 32 px clickable area, 20 × 20 px rendered SVG, 1.8 px stroke. A fixed SVG flex basis is required: a width declaration alone rendered the visible SVG at 0 px in Chromium's flex layout.
- The existing independent sidebar state persistence, forced collapsed rail at 900 px and below, page IDs/routes, Work Area flex geometry and width-transition-triggered Plotly resize remain. The width transition is 180 ms.

## Implementation scope

`frontend/index.html` contains only sidebar CSS, markup, responsive and toggle-state edits. `frontend/table-page.js` inserts the gated Table item after Recording Details. The existing Table static contracts in `backend/tests/test_frontend_table_page_shell.py` and `backend/tests/test_frontend_table_page_default_s9.py` now assert that insertion point. `browser-tests/table-page-shell.spec.js` asserts order, navigation, geometry, active/hover styling, tooltips, persistence, responsive behaviour and rendered toggle size in both states. `browser-tests/compliance.spec.js` now opens the DEV Table gate explicitly when asserting the full menu order. No backend application code, feature gate configuration or global header markup changed.

## Verification

- **Backend/frontend static:** 630 passed across the selected Event Reconstruction, Compliance, Calculator, scrollbar, Playback, Phasor, Waveform pane, Analysis related-waveform and Table contract files. Python 3.12 used the existing repository virtual environment; Git for Windows `sh` was added to PATH for the container-entrypoint tests. No production backend code changed.
- **Chromium:** 50 passed across `calculator.spec.js`, `compliance.spec.js`, `event-reconstruction.spec.js` and `table-page-shell.spec.js`, one worker and zero retries. The local test API and frontend used dedicated loopback ports 8047/8147 and separate temporary storage; a test-only frontend config pointed to that API and kept the Table gate closed by default. Tests that assert the open-gate order enable it explicitly.
- **WebKit:** the expanded/collapsed sidebar geometry test passed, including rendered 20 × 20 px toggle SVGs, 32 × 32 px targets, 1.8 px strokes, active/hover states, persistence and responsive collapse. This is Playwright WebKit, not Safari or iOS certification.
- **Firefox limitation:** the same targeted test was attempted twice, but Playwright failed in `browserContext.newPage` before loading the application (`Cannot read properties of undefined (reading '_page')`). No Firefox product assertion ran; Firefox visual behaviour is unverified in this local environment.
- `git diff --check` is clean. The owner separately reported that visual UAT passed.

## Integration hold

Claude's WUI work and this branch both edit the monolithic `frontend/index.html`, in separate UI regions. The combined file needs a focused review when integration is authorised. The sidebar branch includes the existing DEV candidate's D3 gate commit in its ancestry; the sidebar diff does not change that gate. `origin/main` is an older integration line and must not be assumed to contain this DEV candidate. Preserve the isolated worktree and this local commit until the owner gives integration instructions.

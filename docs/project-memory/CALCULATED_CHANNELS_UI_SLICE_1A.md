# Calculated Channels UI redesign — Slice 1A implementation

Status: owner local UAT PASSED; all checklist items accepted on 28 November 2026. Slice 1A and the supplementary frontend consistency changes are accepted. A dedicated local closure commit is authorized; no push, merge, rebase or deployment.

## Baseline and authority

Owner Slice 1A authorization, 28 November 2026. Approved and fetched origin/main:
`885bf8df18578425de5bbb041c9b376bd4464b30` (PR #14 merge). The SHA had not been superseded at startup.
Branch: `feature/calculated-channels-ui-redesign`.
Worktree: `<repo>\.local-data\calculated-channels-ui`.
The worktree started clean. Original checkout and its 14 untracked entries were preserved; other worktrees were not edited.
Accepted pre-change focused baseline from Slice 0 at the identical SHA: 1,055 backend and 82 browser passes. These are not full release gates.

Consulted: AGENTS.md, project-memory README, current CURRENT_STATE/HANDOFF sections, applicable DEC records (047/070 including Amendment 1, 117/118, 214/218), PRODUCT_REFERENCES, architecture, and the owner design brief/mockup reviewed during Slice 0. The Slice 1A authorization controls this scope. No existing policy has changed.

## Implementation and affected files

- `frontend/index.html`: adds the three-panel structural markup and wraps the exact existing manager/preview markup in a transitional view; loads two scoped assets. All existing inline JavaScript remains byte-identical. No existing application function was edited.
- `frontend/calculated-channels-shell.css`: page-scoped layout; 260px/280px left and middle columns, flexible right column; fixed headers/footers, independent content scrolling, shared theme tokens, constrained-width fallback.
- `frontend/calculated-channels-shell.js`: three bridge event handlers, return focus, and resize existing Plotly instances when revealing their legacy container. No requests, engineering calculations or domain state added.
- `scripts/local/calculated_channels_uat.py`: independent loopback backend/static frontend launcher, runtime config response, unique per-start storage, task-specific control token and recorded PID, graceful stop. One server process owns both services; no broad process termination.
- `browser-tests/calculated-channels-shell.spec.js`: five foundation tests (two themes x two viewport sizes; one bridge/navigation test).
- `browser-tests/support/calculated_channels_shell.js`: transitional navigation helper.
- Ten existing browser specs: only helper import/navigation to the preserved legacy view; engineering assertions remain unchanged. Files cover power, preview, ROCOF, null handling, calculated presentation, Current manual PU, presentation propagation, catalogue, L-L and three-phase power.
- This feature-specific report. Shared DECISIONS/CURRENT_STATE/HANDOFF files remain unchanged.

## Layout and compatibility

Three permanent foundation panels: Calculated Channels; Operations; Channel Information + Original Waveforms. Right inspection has exactly two sections and no Edit/Delete controls or redundant selected-channel title bar.

The left/middle contents and right inspection are explicitly transitional placeholders. Final channel navigation, grouping, search/filter/sort, categorized operations, metadata and original waveform rendering are intentionally absent.

Existing channel tools opens the preserved manager and saved-calculated-waveform preview as a separate transitional view, never a fourth permanent panel. Open existing editor enters that view and invokes the unchanged New Channel button. The existing editor retains all 14 operation identities. The return button restores the foundation and keyboard focus.

Creation, deletion/dependency refusal, L-L batch actions, waveform visibility/colour/name handling, Current PU configuration and lifecycle remain in their existing handlers. Existing waveform preview remains available in the legacy view; it is not relabelled as Original Waveforms.

## Engineering and concurrent-development protection

No changes under backend/app or backend/tests; no API/schema, calculation, timing, calibration, CT/VT, PU, nominal-frequency, RMS, phasor or power implementation changes. No shared renderer extraction. Theme assets, dependency pins and deployment files unchanged.

NF and RMS branch integration was not performed. `frontend/index.html` remains a shared-file integration risk: resolve its added wrapper/asset includes alongside Claude's accepted frontend changes. Existing inline functions (including the builder, nominal-frequency authority, manager rendering and preview) were not modified. New CSS and bridge JS are separate assets to reduce conflicts. This record avoids editing shared memory documents.

## Executed verification

- Independent backend/.venv and browser-tests/node_modules copied into this worktree; runtime/development pinned versions checked: no mismatches; Playwright 1.62.1. No dependencies installed or modified in another worktree.
- Backend: six relevant files, **181 passed, 6 warnings, 0 failures**, 35.03s. Includes calculated API/domain and frontend electrical notation, rich labels, catalogue and workspace reset guards.
- Main browser run: original seven Slice 0 specs plus five new shell tests, **87 passed**, 4.6m, two workers.
- Management browser run: null handling, calculated presentation and Current manual PU, **26 passed**, 3.0m, one worker.
- Combined browser evidence: **113 passed**, zero failures. No engineering assertions weakened.
- Shell tests measure actual geometry/overflow at 1440x1000 and 1280x800 in Light and Dark. Overflow content is injected only within the test DOM to exercise independent scroll containers and fixed headings. Navigation to Waveform/Recording Details is checked. No calculated-channel POST occurs during passive foundation navigation.
- Existing inline application JavaScript compared with HEAD: identical. Backend/application and protected-file Git diffs empty. git diff --check clean (line-ending normalization warning only).
- Initial test attempts during dependency copying failed to import pytest; the next attempt used pytest's inaccessible shared Windows temp directory (135 passed / 46 setup errors). These are environment/setup attempts, not accepted regression results. Final backend run used a unique worktree-local --basetemp and passed.
- Existing Starlette deprecation/regex warnings and Node NO_COLOR/FORCE_COLOR warnings retained; no dependency changes made to silence them.
- Full backend/browser release suites not run. Owner UAT not performed.

Logs and screenshots: ignored `.local-data/slice1a-backend-final.log`, `slice1a-browser.log`, `slice1a-management.log`, `screenshots/`, and Playwright result directories. Screenshots were visually inspected in Light/laptop and Dark/wide; all four combinations were captured and tested.

## Local owner UAT

From PowerShell:

```powershell
Set-Location '<repo>\.local-data\calculated-channels-ui'
.\backend\.venv\Scripts\python.exe scripts/local/calculated_channels_uat.py start
# Open http://127.0.0.1:31541/index.html
# Backend health: http://127.0.0.1:31540/health
.\backend\.venv\Scripts\python.exe scripts/local/calculated_channels_uat.py stop
```

The launcher serves runtime config dynamically; no tracked config.js is rewritten. It refuses occupied ports. Alternative ports are configurable with --backend-port/--frontend-port. Services bind only 127.0.0.1. Workspace registries are process-local and ephemeral; stopping loses this local workspace. Unique storage/log/state paths are under this worktree's ignored .local-data directory. The launcher never connects to or controls DEV/PROD.

Initial runtime shutdown stalled on Uvicorn graceful shutdown; only the task-recorded Python PID was stopped. The launcher now bounds local graceful shutdown to five seconds. Final verification: updated launcher stopped successfully with exit 0; both services released their ports. It then restarted successfully with exit 0. Backend /health and frontend index.html both returned HTTP 200. The isolated runtime is left running for owner UAT.

Owner checklist:

- [ ] Open Calculated Channels and inspect three panels at both requested sizes/themes.
- [ ] Confirm heading/footer positions, readable widths and no horizontal page overflow.
- [ ] Confirm right panel has Channel Information and Original Waveforms placeholders only.
- [ ] Use Open existing editor; inspect all operations; cancel safely.
- [ ] Import a local recording through Recording Details, create a calculation through the bridge, inspect existing details/preview and visibility.
- [ ] Check Delete refusal with dependants, L-L batch actions and Current PU configuration where applicable.
- [ ] Return to foundation and navigate to Recording Details/Waveform without losing workspace state.
- [ ] Review transitional placeholder wording and panel dimensions.

No general Edit, final navigator, original waveform preview or Layer 2 capability is claimed. Screenshots show the foundation; numerical behaviour remains covered by the existing tests.

## Stop point

Owner local UAT and explicit acceptance are next. Do not start Slice 1B, commit, push, merge, rebase or deploy without further authorization. No policy amendments, engineering conflicts or changes outside Slice 1A are introduced.

Final file scope: 11 modified files and 6 added files (17 total); local dependencies, runtime state, logs and screenshots are ignored artifacts. Original checkout remained on 77fc74a with the same 14 untracked entries.


## Supplementary frontend consistency verification ? 28 November 2026

Owner's supplementary instruction stays within Slice 1A. Recording Details is the styling authority; the mockup only guides layout/placement. Git fetch succeeded, HEAD and origin/main remained 885bf8d. Existing work was preserved.

Inspected the Recording Details CSS and actual computed styles before changing the shell. Initial shell differences included 12.8px panel titles versus 13.6px, 14px 16px card padding versus the neutral card's 12px 14px, and 8px versus 12px card radius. These independent presentation values were removed in favour of existing classes.

The foundation now directly uses `ww-rd-panel`, `ww-rd-panel-header`, `ww-rd-panel-title`, `ww-rd-details-body`, `ww-rd-info-card`, `ww-rd-section-heading`, `ww-rd-apply-btn` and `ww-rd-cancel-btn`. No shared class definition was edited. One scoped reset removes the native h2 top margin because the reference section heading uses a div. Placeholder copy inherits the existing line-height. Footer padding follows Recording Details' toolbar; notes/card separation use its existing 10px rhythm.

Computed results, identical in Light/Dark at 1440x1000 and 1280x800, Chromium devicePixelRatio 1 and visualViewport.scale 1:

| Surface | Matched computed properties |
|---|---|
| Panel headings | Application font family; 13.6px, weight 600, line-height 19.72px, zero margin |
| Heading region | 12px 16px 10px padding, 8px gap, 1px bottom border |
| Inspection content | 12px 16px padding, existing background and scrollbar colours/width |
| Neutral cards | 12px 14px padding, 12px radius, 1px theme border, 10px bottom margin |
| Section heading | 12px, weight 600, line-height 17.4px, margin 0 0 10px |
| Primary bridge action | Existing compact Apply class; 12px font, 4px 12px padding, 3px radius, 22px height |
| Secondary bridge action | Existing compact Cancel class; 12px font, 4px 10px padding, 3px radius, 24px height |
| Action interaction states | Default, hover and focus properties match actual Recording Details editor buttons |
| Retained search | Both pages compute 11.2px font, 8px 10px padding, 30px height |

Intentional differences and scope limits:

- Structural middle-panel width remains 280px versus Recording Details' 300px, retaining the approved Slice 1A layout balance and additional waveform area; dimensions remain subject to local UAT. Left is 260px on both pages.
- Bridge actions fill the footer width for discoverability, using the same compact control heights and typography as Recording Details. Upload New has a task-specific pill style and is not the reference for these ordinary actions.
- Original Waveforms retains flexible plotting-space reservation as authorized. There is no decorative extra panel or title bar.
- Final search/list/filter and metadata integration are absent from the foundation. Existing tools are preserved: with the same fixture at 1280px, the recording row measures 52.75px and the legacy calculated row 68.92px (extra expression/actions); row padding is 8px 12px versus 8px 10px. Legacy metadata labels are 10.4px versus Recording Details' 12px, while values match at 12px. No new smaller typography was introduced. Converting these legacy surfaces would enter deferred 1B/1D; their original markup/styles remain intact.
- Accent-tinted Measurement Side cards are property-specific; the new inspection uses the existing neutral card style rather than claiming a measurement-side status.

New automated comparison coverage was added to the existing shell spec: live imported recording, populated Recording Details, actual group editor Apply/Cancel buttons (opened and cancelled without saving), shell property equality, hover/focus equality and paired screenshots. Legacy rows/labels/search/value properties are measured and recorded rather than asserted to be equivalent surfaces.

Final supplementary verification: **27 browser tests passed** (9 shell/layout/style tests, 5 existing preview tests and 13 Recording Info tests), zero failures; **21 static frontend tests passed** (typography protection, electrical notation, rich-label composition), zero failures. Initial comparison attempts needed page-scoped selectors and a wait for the asynchronously populated reference card; a native heading-margin mismatch was corrected. Final logs: `.local-data/style-verification-final2.log` and `.local-data/style-static-tests.log`. Previous 181/113 results above remain the initial Slice 1A record, not newly executed full suites.

All four screenshot pairs were visually inspected. Evidence gallery: `.local-data/style-comparison/index.html`; each pair links original PNG dimensions and full computed JSON. Existing tools screenshots are included separately. These supersede the earlier foundation screenshots for styling review.

Only the already-authorized HTML shell, its scoped CSS, shell browser tests and this feature-specific report changed in this supplement. Existing inline CSS and inline application JavaScript were compared against HEAD and remain byte-identical. Backend/app, backend/tests, shared theme assets and deployment files remain unchanged. No engineering behaviour, existing decision or scope has changed. Local UAT remains pending; no commit, push, integration or deployment. Slice 1B has not started.

## Owner acceptance and closure — 28 November 2026

[DECISION] The owner explicitly reports: "OWNER UAT RESULT: PASSED. All checklist items accepted." This supersedes the pending-UAT stop points above. The three-panel foundation, compatibility bridge and supplementary Recording Details consistency work are accepted. Every owner checklist item above is accepted.

Accepted layout baseline: left 260px, middle 280px at both requested desktop widths; independently scrolling panels; exactly two right sections; Recording Details classes/tokens govern headings, cards, controls and theme behaviour. Paired computed-style/screenshot evidence and the intentional deviations recorded above form the accepted styling baseline.

Closure review against 885bf8df18578425de5bbb041c9b376bd4464b30 confirmed only the 17 expected Slice 1A files. Existing inline application JavaScript/CSS and engineering/backend/shared-theme/deployment assets remain unchanged. git diff --check passed. Runtime, dependencies, screenshots, logs and temporary fixtures remain ignored and excluded. Other worktrees are preserved. The dedicated local commit containing this record is the accepted rollback checkpoint; its SHA is recorded in the subsequent Slice 1B report to avoid a self-referential commit hash.

The owner authorizes Slice 1B implementation after this commit, with no Slice 1B commit until owner acceptance. No push, merge, rebase, deploy, Slice 1C or later work is authorized.

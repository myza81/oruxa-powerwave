# Calculated Channels - Slice 2A Configuration Workspace Foundation

The initial completion record below is retained as history. **Correction Q supersedes the omitted resizing decision and its initial five-file inventory.**

**Final status: SLICE 2A OWNER UAT PASSED; accepted and closed. Section S records final acceptance and supersedes earlier pending-UAT statements and short-height policy proposals.**

Date: 2026-12-01. Owner authorization: final Layer 1 closure, read-only IC-02 and conditional frontend-only Slice 2A. **Foundation implemented; local owner UAT pending.** No Slice 2B or later functionality is included.

## A. Final Layer 1 closure

FINAL LAYER 1 OWNER UAT PASSED; mandatory scope COMPLETE. Accepted rollback checkpoint **`a1a3aa3960596620090615d6ef3b096440639473`**. Dedicated local acceptance commit contains exactly:

- `browser-tests/calculated-channels-integrated.spec.js`
- `browser-tests/calculated-channels-waveform.spec.js`
- `docs/project-memory/CALCULATED_CHANNELS_UI_SLICE_1F_C.md`

All three final candidate fingerprints matched before adding acceptance; production frontend/backend remained unchanged from accepted 1F-A. Whitespace/scope checks passed and working tree was clean. Historical failures/corrections/reruns, segmented 220 browser / 2,260 static passes, 38 POSIX platform skips, performance observations and limitations are preserved in 1F-C, including its new acceptance Q. Full release qualification remains separate. All earlier rollback checkpoints are preserved; no push.

## B. IC-02 repository and engineering assessment

Branch `integration/calculated-channels-ic01`, isolated worktree `<repo>\.local-data\calculated-channels-ic01`. Read-only fetch confirmed origin/main/pinned engineering baseline **`f120f9bc40c7a2a84b4b21f30df27d97cf61f285`**, unchanged since IC-01. Accepted Layer 1 was nine ahead/zero behind that target before IC-02 documentation. Full assessment: [CALCULATED_CHANNELS_UI_IC02_ASSESSMENT.md](CALCULATED_CHANNELS_UI_IC02_ASSESSMENT.md).

No remote-main engineering update requires integration for an empty editor. Read-only worktree/ref/source inspection distinguishes the locally recorded R1 acceptance from unpublished R3 review and dirty R2 integration work, and preserves canonical PU acceptance/frozen policies and NF PASS WITH CONDITIONS/deferred follow-up UAT. No concurrent worktree edited or unpublished changes copied.

## C. IC-02 dependency matrix and decision

**GO WITH CONDITIONS; no additional engineering integration required for 2A.** Registry, saved schemas/calculation/eligibility and shared catalogue authorities remain at the pinned target. Accepted Layer 1 launch/presentation adapters are compatible. Read-only `selectedOperationId`, cancelable identity-only configure event and legacy fallback are usable directly. Empty 2A requires no waveform/evaluation service.

Conditions affect later slices only: 2B timing/input eligibility and legacy cross-recording source-ID guard; 2B/2C/2D/2E reevaluation of the then-owner-accepted RMS/PU/NF/measurement/representation contracts; 2E separately governed uncommitted preview capability and freshness/resource rules. No preview endpoint exists merely because saved creation/retrieval exists. Full seven-part matrix and workstream commit identities are in IC-02. None of these conditions required speculative engineering decisions for the implemented empty foundation.

## D. IC-02 local documentation checkpoint

**`a3074f8274cedb638435644a1b999efa40bbf586`**, `docs(calculated-channels): establish IC-02 Layer 2 dependency readiness`, containing only `docs/project-memory/CALCULATED_CHANNELS_UI_IC02_ASSESSMENT.md`. Clean working tree confirmed before 2A. No production code, merge or rebase in IC-02. This is the 2A implementation baseline.

## E. Slice 2A status and boundary

Implemented dedicated internal configuration workspace and isolated empty draft lifecycle. Four actual card surfaces/three functional columns, fixed operation context, working Back/Cancel/legacy handoff, Layer 1 retention, reset/navigation/workspace invalidation and temporary URL opt-in are implemented.

**Not implemented:** candidate selector, operand assignment, parameters/forms/formula, input charts, output preview/Refresh, new Create, Edit/Delete, backend APIs or legacy retirement. No invented inputs/waveforms/engineering values and no apparently working placeholder controls. Existing legacy creation/management remains the functional route.

## F. Workspace architecture and launch

`#wwCcEditor` is a sibling of the existing foundation and legacy tools inside `#pageCalculatedChannels`, using the same shell/application-content area. No new tab, browser fullscreen, route/backend workspace or new operation registry. Cards are Available Channels, Operation Configuration, Input Waveforms and Calculated Waveform Preview. Compact text identifies their foundation status. Header shows `Configure ` plus the current authoritative registry label and a Foundation indicator; operation cannot be switched within the session.

The existing Configure button dispatches `ww-cc-configure-operation` with `{operationId}`. In explicitly enabled UAT mode, the new module validates own registry membership/label shape, honors an already-cancelled event, prevents default and opens exactly one empty session. Ordinary row selection does not launch. Unknown/prototype/removed identities do not open invalid sessions. An active session ignores further operation-launch attempts until it exits. No engine eligibility or feature-gate rule is duplicated.

## G. Transitional legacy access and default

**Default unchanged:** normal `http://127.0.0.1:31543/index.html` Configure Operation still uses the accepted legacy bridge. The new module installs no listeners/subscriptions/observers in this mode.

**Temporary local UAT opt-in:** `http://127.0.0.1:31543/index.html?ccEditor=foundation`. Select an operation in Layer 1 and explicitly click Configure Operation. The URL is read once per document; no localStorage/config/database preference or permanent production release-gate policy is added.

**Working fallback within UAT mode:** Use existing editor disposes the empty draft and directly invokes `wwCcBridge.configureOperation` with the same fixed operation. It does not redispatch the event, open two editors or copy the new draft into legacy state. Existing channel tools in Layer 1 still provides management. Legacy Cancel then Back returns to Layer 1; the next Configure opens a fresh foundation session while the URL opt-in is active. Revisit the ordinary URL for the default legacy destination. Retirement/default-destination policy remains separately governed, currently appropriate 2G acceptance.

## H. Draft isolation and lifecycle

One private frozen presentation record: document-lifetime monotonically fresh `sessionId`, owning `workspaceId`, owning `workspaceEpoch`, fixed `operationId` and `status: active`. Disposal clears the current record/view; reopen creates a different identity. No speculative operand/parameter schema is defined. Future slices can use existing ordered/repeated ChannelRef contracts, explicit roles and operation parameters after separate authorization; no parallel definition authority is established here.

The record is distinct from saved IDs, `ww.calculatedChannels`, catalogue entries, `wwCcBuilder`, Layer 1 selection and Waveform visibility/backend results. A read-only frozen `wwCcDraftWorkspace` interface exposes enabled/current session for lifecycle inspection; no public Create/evaluate function is introduced. Owner/epoch/registry validity is rechecked before use. Back/Cancel disposes without a misleading unsaved-change prompt because nothing is editable. Header receives focus on open; Configure receives focus on ordinary return.

Navigation away hides/don't-destroys the application page and disposes the empty draft, restoring Layer 1 for next entry. Genuine reset publishes the existing catalogue reset and disposes even before UUID rotation completes. Cross-tab workspace storage change also validates/disposes, and owner/epoch checks prevent reuse under a different workspace. Repeated script initialization is guarded. Future populated draft retention, unsaved confirmation and successful Create-return behavior remain later owner decisions, not settled by this foundation.

## I. Layer 1 retention

Focused populated tests retain selected calculated ID, navigator search/filter/sort/recording expansion, operation selection/search/category expansion, horizontal width, vertical allocation, native list scroll positions and Waveform visibility. The same foundation/list/metadata/chart DOM nodes remain; Layer 1 is hidden rather than rebuilt. The saved chart follows accepted behavior: purge/abort on departure, one saved-result revalidation on return, metadata lookups as already owned by Channel Information. No permanent retained chart is added to preserve appearance. Theme remains shared. Genuine workspace reset still clears normal Layer 1 presentation according to its accepted lifecycle.

## J. Styling and responsive layout

Recording Details remains typography/component authority; accepted Layer 1 card chrome and outer padding/gaps are reused. New CSS is confined to `.ww-cc-editor*`, with no shared/global rules modified. Cards reuse `.ww-rd-info-card`, headings `.ww-rd-section-heading`, notes `.ww-cc-foundation-note`, controls `.ww-rd-cancel-btn` and toolbar conventions. Section 12px/600 typography, 12px 14px card padding, 1px borders/12px radius and theme tokens are existing styles, not a new system. Toolbar row direction/6px gap follows `.ww-rd-toolbar-row`; 8px 10px toolbar padding is reused. Fixed headings and independently scrolling bodies are preserved.

Provisional UAT geometry: 260px Available Channels, 320px Configuration, remaining right column; 12px 16px outer padding and 10px gaps; right cards share height 50:50 after their gap. At <=1100px columns become 220/280px; <=900px stacks four cards using the existing 200px compact-surface basis with scrolling. No Layer 1 sizing preference is read or changed. Layer 2 resize handles are not prematurely introduced for empty placeholders; shared sizing architecture can be assessed when useful in later chart/selector slices. Exact new widths/equal allocation/header/footer arrangement remain owner-UAT presentation choices, not approved engineering numbers.

Measured supported geometry (both themes): 1440x1000 cards 260/320/756px wide, left/middle 816.92px high, right about 403.46px each; 1280x800 right width596px, left/middle616.92px high, right303.46px each. No overlap/document horizontal overflow, correct three columns/four surfaces and 100% zoom. Existing Layer 1 40:60 and constrained navigator are unchanged. Reference computed styles match accepted Layer 1/Recording Details; normal and hover button states are compared separately. Gallery: `.local-data/slice2a-evidence/index.html` contains 26 real browser captures: four identical-size/theme Recording Details / Layer 1-before / foundation / Layer 1-return / 640px fallback sets, four fixed-operation examples, and empty cancellation/reset. `computed-*.json` records supported geometry/styles; its final state field is after the 640px fallback, while desktop return retention is separately asserted and pictured. Representative Light/Dark desktop and fallback images were visually reviewed. No intentional typography/theme deviation was introduced.

## K. Performance and resources

Focused 20-cycle open/cancel probe passes: zero launch API requests, zero catalogue scans, no calculation requests or new-editor charts, fresh disposed session each cycle. Only accepted Layer 1 return metadata reads and exactly one selected saved-waveform GET occur per return. Enabled module owns five fixed listeners, one catalogue-reset subscription and one page-visibility MutationObserver; no ResizeObserver/renderer/loop/dependency is added. Subscriber count is nine versus existing eight when opt-in enabled, stable through cycles; ordinary mode adds zero. One latest initialization UserTiming measure is retained, not an unbounded performance entry stream.

Final 20-cycle measurements (local Chromium, default 1280x720 performance viewport, concurrent regression load):

| Duration | Minimum | Median | Maximum |
|---|---:|---:|---:|
| UI launch, including browser interaction/render visibility | 116.7ms | 140.0ms | 202.5ms |
| Return including accepted saved-result revalidation | 198.3ms | 255.4ms | 328.7ms |
| Draft record initialization only | 0.0ms | 0.05ms | 0.1ms |

Timer precision explains rounded zero; DOM/focus work is outside the record-only measure. Exactly 60 return GETs: 20 saved-waveform GETs and 40 existing metadata reads; zero launch requests/POSTs. No active draft remains after the final cancel. Strict final resource rerun also retains navigator and Operations native scroll positions at 100px through every cycle. `resources.json` preserves timings/requests/counters; `empty-lifecycle.json` records distinct sessions and genuine UUID reset/disposal. Source module owns one scalar generation and current record only; no retained draft list or display responses. UI launch/return durations include Playwright actions and accepted retrieval; initialization is separately measured. Finite local cycles demonstrate bounded observed state, not long-duration leak proof or universal latency. No arbitrary speed threshold or speculative performance optimization is used.

## L. Files modified

Exactly five uncommitted/unstaged 2A paths:

- `frontend/index.html`: additive hidden editor markup, scoped stylesheet and script includes only.
- `frontend/calculated-channels-editor.css`: scoped card/grid/toolbar/fallback geometry.
- `frontend/calculated-channels-editor.js`: opt-in event consumer, isolated empty session and disposal/legacy handoff.
- `browser-tests/calculated-channels-editor.spec.js`: eight focused contract/lifecycle/style/state/resource scenarios.
- `docs/project-memory/CALCULATED_CHANNELS_UI_SLICE_2A.md`: this A-P implementation report.

No dependency, existing engineering assertion, API, legacy builder/bridge implementation or unrelated page modified.

## M. Engineering protection

Final fingerprint/scope checks pass. Backend remains tree `5a1a23393b4fd1d760c99c3f6e408ec4811ad84a` (pinned engineering target). Existing inline JavaScript/CSS, Layer 1 assets, schemas/services/math, CT/VT/PU/NF/RMS/power/timing/eligibility, shared gate defaults/deployment and prior reports/checkpoints remain unchanged. Removing only the additive editor block and its two asset includes reproduces the IC-02 index.html exactly; every existing inline JS/CSS block is byte-identical after Git newline normalization. All existing Layer 1 assets, legacy bridge/builder and numerical assertions are unchanged. The ignored task protection script writes a five-file SHA-256 manifest (`slice2a-evidence/candidate.json`), verifies empty index/HEAD/protected payload, and checks the owned runtime and original clean feature worktree. Git diff and untracked-file whitespace checks and Node syntax pass. No candidate scans, engineering validation/conversion, calculation request, temporary saved result or new preview capability is implemented. All original/concurrent worktrees preserved. No newer-main/unpublished integration, push, rebase, merge or deployment.

## N. Automated verification

Implementation baseline: IC-02 `a3074f8274cedb638435644a1b999efa40bbf586`; final uncommitted source fingerprints are in the candidate manifest. Exact accepted 31-file/220-scenario and 71-file static inventories are copied into `slice2a-evidence/browser-inventory.json` / `static-files.json`; the new `calculated-channels-editor.spec.js` adds eight scenarios. No numerical assertion/tolerance or accepted test was edited for 2A.

| Run | Actual result | Evidence |
|---|---|---|
| Initial focused foundation | 4 passed / 4 visual failures, 1.4min | `slice2a-focused-r1.log` |
| Corrected visual state/row layout + explicit resource counters | 8 passed, 1.4min | `slice2a-focused-r2.log` |
| Final focused contract/style/resource suite, including earlier-cancelled event and operation screenshots | **8 passed**, 1.7min | `slice2a-focused-final.log`, XML |
| Strict populated native-scroll resource extension | **1 passed**, 24.6s | `slice2a-scroll-resource.log`, XML |
| Accepted Layer 1/legacy/engineering/IC-01/Waveform/Recording Details regression, 31 files | **220 passed**, 11.1min | `slice2a-regression.log`, XML |
| All 71 frontend static guard files | **2,260 passed / 38 skipped / 0 failures / 0 errors**, 336.840s | `slice2a-static.log`, XML |
| Empty cancellation/reset capture and own-workspace cleanup | Passed | `empty-lifecycle.json`, screenshot pair |
| Scope/production protection, Node syntax, Git/untracked whitespace and empty-index checks | Passed | `candidate.json` and final shell verification |

**Final distinct browser coverage: 228 passed, 0 failed, 0 skipped**, across the explicit accepted/focused segments; strict resource repeats are not added. `browser-aggregate.json` combines latest outcomes by classname/name. These are segmented passing runs, not one uninterrupted clean 228-case invocation. Full backend/release/cross-browser/OS qualification and owner-recording benchmarks were not performed. The 38 static skips are the existing POSIX shell cases unavailable on Windows. Existing FastAPI/Starlette/relay-regex, Node colour-environment and Git user-ignore/CRLF notices remain disclosed.

Initial four visual failures compared an idle reference button with a hovered new Cancel button; fixtures now normalize pointer position and separately compare hover states without dropping any property assertion. Initial toolbar inherited Recording Details' column direction; the new workspace's scoped toolbar now explicitly uses the existing row orientation/6px gap. No shared CSS changed. During later focused hardening, the new event consumer gained an early `defaultPrevented` check and the test verifies a capture-phase veto opens neither editor. All eight new cases were rerun against that final handler; the ordinary-URL branch used by accepted regressions remains the same no-hook legacy default. Static HTML/inline engineering payload did not change during the final runs. A final test-only extension strictly checked native scroll retention and reran the affected resource case. No failure was bypassed or silently recast as an engineering policy change.

Commands (PowerShell, from this worktree; ignored configs extend the existing Playwright config with `webServer=[]` and task-specific result directories):

```powershell
$env:PW_PYTHON=(Resolve-Path backend/.venv/Scripts/python.exe).Path.Replace('\','/')
$env:PW_BACKEND_PORT='31542'; $env:PW_FRONTEND_PORT='31543'
$env:PW_STORAGE_PATH=(Join-Path (Resolve-Path .local-data).Path 'playwright-storage')
node browser-tests/node_modules/playwright/cli.js test --config .local-data/playwright.slice2a.config.cjs calculated-channels-editor.spec.js --workers=2 --reporter=line,junit
$specs=(Get-Content .local-data/slice1fc-browser-files.txt -Raw).Split(' ')
node browser-tests/node_modules/playwright/cli.js test --config .local-data/playwright.slice2a-regression.config.cjs @specs --workers=2 --reporter=line,junit
node browser-tests/node_modules/playwright/cli.js test --config .local-data/playwright.slice2a.config.cjs calculated-channels-editor.spec.js --grep 'repeated foundation' --workers=1 --reporter=line,junit
$tests=@(Get-ChildItem backend/tests/test_frontend*.py | ForEach-Object { $_.FullName })
backend/.venv/Scripts/python.exe -m pytest @tests -q --basetemp=.local-data/slice2a-static-temp --junitxml=.local-data/slice2a-static.xml
```

JUnit output files are selected with `PLAYWRIGHT_JUNIT_OUTPUT_FILE` per run. The pytest path was checked new and inside this worktree before execution; use a new task-local path on rerun. The owned default-off 31544/31545 pair served IC-01 gate checks and is stopped after verification. All browser fixtures/captures delete only their own ephemeral workspace IDs. Primary 31542/31543 remains healthy for UAT with prior authorized NF/BEN test flags.

## O. Outstanding conditions and limitations

- 2B: operation-specific candidate and legacy cross-recording timing eligibility assessment; no guard relaxed here.
- 2B/2C/2D/2E: consume then-owner-accepted engineering contracts; unpublished RMS changes remain separate. No automatic integration.
- 2E: uncommitted preview capability/freshness/resource assessment and any separately authorized backend work; no Create/delete preview simulation.
- Later lifecycle: populated draft retention/confirmation/Create-return policy and eventual legacy retirement at appropriate 2G acceptance.
- Calculated-only Cursor A 404 stays open, unrelated to the empty shell; consolidated NF follow-up UAT stays deferred.
- **Slice 1F-B is an independent deferred non-blocking UI/UX enhancement. It is not incomplete Layer 1 functionality or a prerequisite for IC-02, 2A or any subsequent Layer 2 development/acceptance.** Accepted metadata remains untouched until separate authorization.
- Foundation placeholders have no functional selector, forms, waveform preview or Create; URL opt-in/default/header/geometry are provisional UAT choices, not a permanent gate or product-release policy.

## P. Local owner UAT and recommendation

**GO for local Slice 2A foundation owner UAT; acceptance is pending.** IC-02 permits this foundation with its specified later-slice conditions. New foundation URL: **http://127.0.0.1:31543/index.html?ccEditor=foundation**. Ordinary legacy default: **http://127.0.0.1:31543/index.html**. Existing local NF/BEN runtime remains authorized, deployment defaults unchanged.

Owner checklist:

1. Open the explicit foundation URL, navigate to Calculated Channels and select RMS, Subtraction, L-L voltage and three-phase power in turn. Row selection should only highlight; Configure opens the matching fixed operation session.
2. Review the four reserved card surfaces, fixed context and honest placeholders in both themes at 1440x1000 and 1280x800/100% zoom; check narrow fallback. No functional input/parameter/Refresh/Create controls are claimed.
3. Back/Cancel returns to Layer 1 without a misleading unsaved-change dialog. Reopen gets a fresh empty session; previously selected saved channel/search/filter/sort/expansion/operation and both Layer 1 size preferences remain.
4. Navigate to Recording Details/Waveform Analysis while the foundation is open, return and confirm the draft was disposed. Genuine workspace reset invalidates the old session. Its launch button was retired before this redesign; automation exercises the preserved command/confirmation path, and cancellation/reset captures are in the gallery. No reset control is added by 2A. Do not infer populated-draft retention rules.
5. Use existing editor opens the same operation in the working legacy drawer, with no simultaneous foundation. Cancel there, return, and verify Configure still opens the foundation in the opt-in URL. Use the ordinary URL to verify the unchanged default legacy destination and Existing channel tools management.
6. Select an existing saved channel before foundation entry; after return verify Information/Waveform identity, units/time/colours and exactly the ordinary one-result revalidation rather than recalculation or changed Waveform visibility.
7. Record owner Slice 2A PASS/HOLD for the foundation only. Slice 1F-B refinement is not a prerequisite.

Keep all 2A changes uncommitted/unstaged pending explicit acceptance. No 2B or later work, metadata refinement, Cursor A repair, eligibility relaxation, preview API, engineering change, bridge retirement, integration/push/rebase/merge/deployment. Complete local UAT preparation and STOP.

## Q. Correction - complete previously authorized resizing (2026-12-01)

The initial implementation omitted owner-authorized horizontal Available Channels resizing and vertical Input/Preview resizing. The requirement existed before the initial completion report; the earlier Section J deferral based on empty placeholders was incorrect. This is completion of Slice 2A, not a new later-slice enhancement. The earlier 228-browser result verifies the original foundation only and is not evidence of resizing that did not exist. The initial implementation history, failures/corrections, measurements and results above remain preserved.

### Q1. Implemented correction and constraints

The correction adds exactly one vertical separator between Available Channels and Operation Configuration, and one horizontal separator between Input Waveforms and Calculated Waveform Preview. Both work on the actual empty cards. The new `calculated-channels-editor-layout.js` follows accepted Layer 1 pointer/keyboard/controller conventions without modifying that controller. CSS remains scoped to `.ww-cc-editor*`; existing Recording Details card, heading, body, toolbar, button and theme styles remain authoritative. The separator uses the existing Layer 1 10px interaction gap, 2px accent line and inset focus convention. No new typography or global theme rule is introduced.

- Available Channels defaults to/minimum **260px**, nominal maximum **500px**. The effective maximum is `min(500, available inner grid width - Configuration width - two 10px gaps - 300)`, bounded below by 260 only while the three-column layout fits. Grid padding remains 12px vertically/16px horizontally.
- Configuration stays **320px at both supported desktop sizes**. Increasing Available Channels shifts Configuration horizontally without changing its width or height, consuming the right column. The existing responsive Configuration width is 280px at viewport widths up to 1100px. The right column retains a **300px** minimum before switching to stacked layout.
- Input and Preview initially divide the right-column height **50:50 after the 10px gap**. Both waveform cards have an actual **260px** minimum. The accepted Layer 1 waveform minimum is the appropriate basis for both future charts; Layer 1 Information's smaller minimum is not appropriate for a second chart. Current shared card chrome uses approximately 53.4px, leaving approximately 206.6px of body at the minimum. Actual chart labels/axes and plotting space must be reassessed in 2D/2E without silently weakening these constraints.
- When the right column cannot fit 260 + 10 + 260px, the vertical handle hides and its independently scrollable region retains two 260px rows. At 600px viewport height this avoids shrinking either card; scrolling exposes the lower card. When inner width cannot fit 260px + Configuration + two gaps + 300px, the workspace stacks and scrolls, both handles hide, Available/Configuration retain 200px minimum card heights, and the two waveform cards retain 260px each. No horizontal document overflow was observed. Temporary fallbacks do not overwrite preferred width or ratio.

Actual `getBoundingClientRect()` measurements, identical in Light and Dark at 100% zoom (CSS pixels; browser grid rounding accounts for the 0.016px equal-split difference):

| Viewport | Available default / widened | Configuration | Right default / widened | Input / Preview default | Input-focused | Preview-focused |
|---|---|---|---|---|---|---|
| 1440 x 1000 | 260 / 500 | 320 | 756 / 516 | 403.453 / 403.469 | 546.922 / 260 | 260 / 546.922 |
| 1280 x 800 | 260 / 500 | 320 | 596 / 356 | 303.453 / 303.469 | 346.922 / 260 | 260 / 346.922 |

At 1024px width, preferred 500px clamps to 340px, Configuration is 280px and right width is 300px; returning to the supported viewport restores 500px. Height reduction also clamps/restores the preferred ratio. At 640px width, stacked waveform rows remain 260px, with no document horizontal overflow. Geometry files record all four desktop states, stacked geometry and genuine reset. Accessible pixel values are rounded to whole pixels; actual fractional maxima are 546.922/346.922px, exposed as 547/347, and actual minimum heights are exactly 260px.

### Q2. Interaction, independent preference lifecycle and protection

Continuous pointer resizing commits through one requestAnimationFrame queue. The two axes share one active-drag slot, preventing simultaneous drags; matching pointer IDs, capture/release, pointer cancellation, lost capture, Escape and navigation cancellation are covered. Already applied sizing remains on cancellation; pending unapplied movement is discarded. Keyboard Left/Right or Up/Down changes by 10px; Home/End selects dynamic bounds. Separators expose orientation, controls, current/min/max values and readable pixel descriptions, col/row-resize cursors, and hover/active/focus feedback.

Private document-lifetime `preferredWidth` and `preferredRatio` belong to the layout controller, outside the frozen draft. Neither is read from or written to Layer 1 preferences, legacy builder state, engineering metadata or persistent storage. Cancel/reopen, another operation, ordinary page navigation, Use existing editor, theme switching and temporary viewport clamps retain them. A new draft does not reset sizing; the existing genuine workspace-reset event restores 260px and 50:50 and disposes the old session. Layer 1 and Layer 2 resizing were tested in both directions for independence.

The opt-in controller is created once per editor view via a private WeakMap. Editor lifecycle hooks only measure on entry, cancel on exit and reset on the existing catalogue-reset subscription. One ResizeObserver watches the editor grid and right region. No accepted Layer 1 asset, existing inline engineering JavaScript, global inline CSS, shared theme, backend, API, deployment setting or prior acceptance report is changed. Removing the additive editor markup and its three asset includes exactly reproduces the IC-02 HTML. The ordinary URL returns before layout construction and has zero active foundation listeners or observers.

### Q3. New tests, actual runs and evidence

Seven focused resize cases were added in `browser-tests/calculated-channels-editor-layout.spec.js`: four theme/desktop matrix cases, pointer/capture/cancellation/exclusive-drag coverage, combined dimension-only/resource coverage, and ordinary-URL zero-resource coverage. Existing eight foundation cases are retained; only their owned-resource instrumentation and counts changed to include the new controller. Existing Layer 1 regression files and numerical assertions remain unchanged.

Coverage includes expansion/contraction on both axes, keyboard bounds, continuous updates before pointer release, dynamic clamps/restoration, short/stacked fallbacks, no card overlap or horizontal overflow, separate preferences, cancel/reopen/other-operation/theme/navigation/legacy retention, genuine reset, exact unchanged draft object and values, selected operation/saved/displayed channels and builder state, and zero resize-related API requests/catalogue scans/metadata rerenders. Saved-channel and management behavior continues to be checked by the applicable unchanged regressions.

| Correction run | Actual result | Evidence under `.local-data/` |
|---|---|---|
| Focused resize + existing foundation, first run | 11 passed / 4 failed, 1.2min | `slice2a-resize-focused-r1.log` |
| Corrected new geometry fixture | 15 passed, 1.4min | `slice2a-resize-focused-r2.log`, `slice2a-resize-focused-final.xml` |
| Final focused rerun with exact fractional-height minima and continuous-drag assertions | **15 passed / 0 failed / 0 skipped**, 59.593s | `slice2a-resize-focused-r3.log`, XML |
| Relevant existing Layer 1/legacy/IC-01 regressions, 13 files | **63 passed / 0 failed / 0 skipped**, 224.095s | `slice2a-resize-regression.log`, XML, explicit file inventory |
| All 71 frontend static guard files | **2,260 passed / 38 skipped / 0 failures / 0 errors**, 277.263s | `slice2a-resize-static.log`, XML |
| Scope protection, syntax, whitespace, empty-index and local-runtime checks | Passed | `slice2a-resize-evidence/candidate.json` and final shell checks |

**Current correction verification is 78 distinct browser cases (15 focused + 63 regression), passing across segmented runs.** `slice2a-resize-evidence/browser-aggregate.json` records their identities. The earlier 228-case history in Section N is preserved as the initial foundation verification; it is not counted as resizing evidence or represented as a new 228-case resize run. Full release/backend numerical/cross-browser/other-OS qualification was not rerun. Static skips are the same 38 POSIX shell cases unavailable on Windows; existing dependency, Node colour, Git user-ignore and CRLF notices remain disclosed.

The first four failures were in the newly added geometry fixture: it incorrectly expected the entire Configuration rectangle to stay fixed when Available Channels widened, although Configuration must shift horizontally. The corrected fixture requires the exact 240px shift and unchanged width/height; no production behavior was changed to satisfy that assertion. After the second passing run, computed geometry exposed a fractional `clientHeight` rounding shortfall (259.922px Preview at the upper bound). The new layout controller now measures the actual fractional bounding height; stronger assertions require exactly 260px at both minima. All 15 focused cases were rerun successfully against that final controller. The 63 regressions use the unchanged ordinary-URL production path; the final rounding adjustment affects only the opt-in controller. No existing engineering assertion or guard was relaxed.

Commands from the isolated worktree, retaining the existing local runtime/environment setup from Section N:

```powershell
$env:PLAYWRIGHT_JUNIT_OUTPUT_FILE='.local-data/slice2a-resize-focused-r3.xml'
node browser-tests/node_modules/playwright/cli.js test --config .local-data/playwright.slice2a-resize.config.cjs calculated-channels-editor.spec.js calculated-channels-editor-layout.spec.js --workers=2 --reporter=line,junit
$specs=(Get-Content .local-data/slice2a-resize-regression-files.txt -Raw).Split(' ',[System.StringSplitOptions]::RemoveEmptyEntries)
$env:PLAYWRIGHT_JUNIT_OUTPUT_FILE='.local-data/slice2a-resize-regression.xml'
node browser-tests/node_modules/playwright/cli.js test --config .local-data/playwright.slice2a-resize-regression.config.cjs @specs --workers=2 --reporter=line,junit
$tests=@(Get-ChildItem backend/tests/test_frontend*.py | ForEach-Object { $_.FullName })
backend/.venv/Scripts/python.exe -m pytest @tests -q --basetemp=.local-data/slice2a-resize-static-temp --junitxml=.local-data/slice2a-resize-static.xml
```

Configs disable automatic webServer startup and use separate local outputs. The pytest temporary target was verified new and inside this worktree before execution; choose a new task-local target for a repeat. The exact 13-file regression inventory is also in `slice2a-resize-evidence/regression-files.json`. Only the task-owned default-off 31544/31545 pair used for IC-01 gate verification was stopped afterwards. Primary 31542/31543 stays healthy for owner UAT with the previously authorized local NF/BEN flags.

### Q4. Finite performance/resource observations

The combined probe performed eight alternating horizontal and eight vertical drags with 12 movements each: **96 measured horizontal commits and 96 vertical commits**. Horizontal median/p95/max were approximately **0.100 / 0.200 / 0.400ms**; vertical approximately **0.100 / 0.200 / 0.200ms**. These UserTiming samples cover the synchronous dimension-style/ARIA commit only, excluding subsequent browser layout/paint. There are no charts yet; these finite local measurements are not chart benchmarks or universal latency/leak guarantees. Only two latest measures (one per axis) remain retained.

Enabled-resource counts stayed **17 listeners, one MutationObserver, one ResizeObserver observing two targets**, with the existing nine catalogue subscribers, through combined resizing, 12 Cancel/reopen cycles alternating operations, and duplicate module injection. This is the original five editor listeners plus twelve separator listeners; the existing editor lifecycle observer/subscription is reused. Ordinary legacy-default URL counts were **0/0/0** with no resize targets. No resource growth was observed in these finite cycles.

During resizing: zero API requests, zero catalogue scans, zero Channel Information DOM mutations, exact unchanged draft identity/values, unchanged builder and unchanged saved/displayed/selection state. Across all 12 normal empty editor reopen cycles, requests and catalogue scans remain zero; the resource JSON also records 12 normal Layer 1 metadata mutations on return. Those return-time mutations are not resizing work and are not falsely reported as zero. No calculation, waveform request or saved-channel registration is introduced. Raw samples and counters are in `slice2a-resize-evidence/resources.json`.

### Q5. Final inventory, gallery and owner UAT

The final candidate is **seven paths**, all uncommitted and unstaged against IC-02 `a3074f8274cedb638435644a1b999efa40bbf586` on `integration/calculated-channels-ic01`:

| Path | Purpose |
|---|---|
| `frontend/index.html` | Additive foundation cards, two separators and scoped asset includes |
| `frontend/calculated-channels-editor.js` | Preserved empty draft/launch lifecycle plus layout measure/cancel/reset hooks |
| `frontend/calculated-channels-editor.css` | Scoped foundation geometry, separators and responsive fallbacks |
| `frontend/calculated-channels-editor-layout.js` | New independent presentation-only resize controller |
| `browser-tests/calculated-channels-editor.spec.js` | Preserved eight foundation cases; updated resource instrumentation/counts |
| `browser-tests/calculated-channels-editor-layout.spec.js` | Seven new resize cases |
| `docs/project-memory/CALCULATED_CHANNELS_UI_SLICE_2A.md` | Original history plus this explicit correction |

Final SHA-256 inventory and protection results are in `slice2a-resize-evidence/candidate.json`. HEAD remains the IC-02 checkpoint; the original accepted feature worktree remains clean at `aabcf66c3f165add50d0d50af8617b3a2cbf7a10`. No integration or Git history mutation was performed.

Updated local gallery: `.local-data/slice2a-resize-evidence/index.html`, linked prominently from the existing `.local-data/slice2a-evidence/index.html`. There are **24 current captures**: default, widened Available Channels, Input-focused, Preview-focused, short-height and stacked fallback for both desktop test contexts and both themes. The four main states are captured at the stated 1440x1000 / 1280x800 and 100% zoom. Fallback images follow the tested theme switch, so gallery captions explicitly identify their actual opposite theme; their filenames retain the starting test-context theme. Short captures are at desktop width x600; stacked captures are 640x800. Click through for original pixel dimensions. Representative screenshots were visually inspected alongside computed geometry. Initial gallery/history is archived in `.local-data/slice2a-pre-resize-evidence` rather than overwritten as resize evidence.

Updated owner UAT checklist (supplements preserved Section P):

1. Open **http://127.0.0.1:31543/index.html?ccEditor=foundation**, select an operation and Configure. Check all four empty cards and existing typography/themes at both supported desktop sizes and 100% zoom.
2. Drag the gap between Available Channels and Configuration in both directions. Confirm 260px minimum/500px desktop maximum, unchanged 320px Configuration width, and the shrinking right column. Tab to the separator and check Left/Right, Home/End, focus feedback and boundary behavior.
3. Drag the Input/Preview gap up/down, then use Up/Down, Home/End. Confirm opposite height changes, both 260px minima, and no change to the left/Configuration cards. Try pointer cancellation/Escape and confirm no stuck drag or unintended simultaneous drag.
4. Resize both axes; Cancel/reopen the same operation, open another operation, switch theme, navigate away/return and try Use existing editor. Confirm preferred sizing survives while the empty draft is disposed/replaced appropriately. Change Layer 1 sizes and confirm Layer 2 sizes remain independent, and vice versa.
5. Temporarily reduce viewport width/height and restore it. Check clamp/restore, independently scrollable short-height waveform area and stacked-width fallback; no card vanishes and no horizontal document overflow appears. Genuine workspace reset restores 260px/50:50 through the preserved application reset command; no new reset UI is introduced.
6. Check the ordinary **http://127.0.0.1:31543/index.html** still opens the existing legacy editor. Inspect selected saved channel on Layer 1 return and confirm normal saved-result revalidation without recalculation. Review gallery and record final Slice 2A PASS/HOLD.

**GO for final local Slice 2A owner UAT; acceptance remains pending. STOP here with all seven paths uncommitted/unstaged.** Empty selector/configuration/chart placeholders remain intentional Slice 2A limitations. No 2B implementation, backend API, chart rendering/alignment, metadata refinement, Cursor A repair, eligibility relaxation, engineering integration, push, rebase, merge or deployment was performed. Slice 1F-B remains an independent deferred non-blocking enhancement. Existing later-slice engineering conditions in Section O remain applicable.

Binding downstream 2D/2E requirement: common time reference, horizontal range, time-axis units and corresponding ticks; horizontally aligned plot-domain boundaries even with different Y-axis configurations; preserve that alignment through both horizontal and vertical resizing. This correction implements no charts, rendering or plot-domain alignment.

## R. Owner UAT vertical-resizing investigation (2026-12-01)

**Slice 2A remains pending owner acceptance.** The apparent lack of movement is reproducible when the browser viewport approaches the current minimum-height requirement. No content dependency, pointer/keyboard defect or failure to apply allocation to card geometry was found in the tested live runtime. No production code or sizing policy was changed during this investigation. The following evidence supplements Section Q rather than replacing its implementation/test history.

### R.A. Reproduction result

Direct investigation used **http://127.0.0.1:31543/index.html?ccEditor=foundation**, independently of the previous passing test fixtures: real Chromium pages, actual application navigation/Configure RMS, actual empty cards, native mouse dragging and keyboard input. The live served layout-controller SHA-256 matched the uncommitted worktree: `571f3bebbc1c8db284f417653ac2f0e922d2d684855fc80fff70f1c48212c3ac`. There was no page routing, mocked layout, fabricated chart/content or stylesheet override.

The 24 live cases cover widths 1440/1280, heights 1000/900/800/768/720/600, Light/Dark, device scale factor 1 and measured browser zoom 1. Both widths/themes produce identical vertical dimensions. Screenshots and JSON record actual card/handle rectangles, computed grid tracks, overflow/scroll metrics, hit testing, trusted events, capture, keyboard results and freshly resolved private controller allocations. Only the four browser-context-owned ephemeral workspaces were deleted after investigation; the owner browser profile/workspace was not touched. This controlled live investigation does not reveal the owner's original browser viewport or cached document; its exact original conditions were not recorded. It establishes a reproducible explanation for the observation, not an assertion that the owner's unspecified window had a particular height.

### R.B. Root cause and current height policy

The two 260px waveform-card minima plus the 10px gap require **530px**. In these supported-width pages, fixed application/editor chrome and grid padding consume **183.078125px** of viewport height, so available right-column height is `viewport height - 183.078125px`. The default allocation is `(right height - 10px) / 2`. The active Input interval is **[260px, right height - 270px]**, with total separator travel **max(0, right height - 530px)**. It is travel across the entire interval, not travel in each direction from the default midpoint.

At a 720px browser viewport, the default permits only about **3.46px each way**, or **6.92px total**. A large mouse movement therefore produces only a few pixels of visible card change. At 600px, no valid pair of in-viewport 260px cards exists: the handle intentionally hides and the existing scroll fallback uses 260px/260px rows. These are genuine constraints. The absence of waveform content does not participate in the bounds, drag state or grid sizing.

The integer-viewport transition lies between **713px (fallback)** and **714px (only 0.921875px total travel)**, also covered by the new automated geometry sweep. At 713px the fractional content deficit is 0.078125px; integer DOM scroll metrics round to 530/530 and expose no scrollable pixel. At 600px, scrollHeight/clientHeight are 530/417, and actual wheel scrolling exposes the full lower card. No handle receives pointer/keyboard resizing while hidden. Hidden ARIA values are inactive retained/initial markup values, not a valid resizing interval; report the computed infeasibility rather than treating an inactive value as available movement.

Browser **viewport height** is the relevant measure, not monitor resolution or outer window height. Browser toolbars, bookmarks, OS scaling or docked tools can leave a substantially smaller CSS viewport than a display specification suggests. This is a general explanation; their contribution in the owner's original window was not measured.

### R.C. Actual computed card dimensions

All values below are measured CSS pixels at initial allocation; the gap is 10px. Identical at 1440px and 1280px width in both themes. Card content remains the honest foundation text, with **zero Plotly/canvas/SVG chart elements**.

| Viewport height | Available right height | Input height | Preview height | Active Input minimum / maximum | Total separator travel | Fallback |
|---|---|---|---|---|---|---|
| 1000 | 816.921875 | 403.453125 | 403.468750 | 260 / 546.921875 | 286.921875 | No |
| 900 | 716.921875 | 353.453125 | 353.468750 | 260 / 446.921875 | 186.921875 | No |
| 800 | 616.921875 | 303.453125 | 303.468750 | 260 / 346.921875 | 86.921875 | No |
| 768 | 584.921875 | 287.453125 | 287.468750 | 260 / 314.921875 | 54.921875 | No |
| 720 | 536.921875 | 263.453125 | 263.468750 | 260 / 266.921875 | 6.921875 | No; nearly immobile |
| 600 | 416.921875 | 260 | 260 | No feasible in-viewport interval | 0 | Yes; 530px content scrolls |

Computed right grid tracks equal the measured card heights (CSS text rounds to three decimals). Each card has 12px top/bottom padding and existing heading/borders; the full current chrome is approximately 53.391px. At the 260px card minimum, the empty body has approximately **206.609px**, before future chart axes, legends and engineering labels. This is why arbitrarily lowering the minimum is not a demonstrated readability solution.

### R.D. Resize range, pointer application and keyboard evidence

Real mouse drags requested -120px upward and +240px downward from the resulting position, clamped by actual bounds. Geometry was sampled during movement before button release and after release. Combined card heights plus the gap stay equal to the original right-column height; the right, left and Configuration rectangles remain unchanged. No card overlap or document horizontal overflow was observed.

At **1280x800**, before: Input/Preview **303.453125 / 303.468750px**. Upward: **260 / 346.921875px**. Downward: **346.921875 / 260px**. Combined allocation remains **616.921875px**. Left and Configuration remain **616.921875px tall**, and their full rectangles are unchanged. The same values occur at 1440x800 and in Dark.

The separator is the topmost element under its center point; computed pointer-events is `auto`, cursor is `row-resize`, and it has the expected six production pointer/keyboard listeners. Real events have `isTrusted: true`; pointer capture is acquired, movement is received and capture is released on mouse-up. The controller is presentation-only and independent of card contents.

Fresh CDP closure inspection at 1280x800 reads preferredRatio **0.5** initially, **0.4283912159205005** after the upward drag, and **0.5716087840794996** after the downward drag. Corresponding effective Input values are **303.4609375 / 260 / 346.921875px**, and actual grid geometry follows them within browser subpixel track rounding. This confirms both preferred-allocation mutation and its application; it is not merely an ARIA/property assertion.

Keyboard Home gives Input/Preview **260 / 346.921875px**; Arrow Down visibly changes them to **270 / 336.921875px**; Arrow Up restores the minimum; End gives **346.921875 / 260px**. At 720px, Arrow Down from Home saturates at **266.921875 / 260px** because only 6.921875px remains. At 714px, its visible travel is less than one pixel. The same policy applies to both pointer and keyboard input.

### R.E. Screenshots and measured geometry

New local evidence: **`.local-data/slice2a-vertical-uat-evidence/index.html`**. It links all **88 current screenshots**, 24 per-context geometry/event JSON files, and `live-investigation.json`. Each non-fallback case includes before, after upward drag, after downward drag and keyboard Arrow Down captures; each 600px case includes before and wheel-scrolled fallback captures. Captions state actual viewport/theme, measured card heights and total range. Images retain original dimensions at 100% zoom. Representative Light before/up/down and Dark constrained-height images were visually inspected in addition to all measured rectangles. Both previous galleries link to this investigation; their earlier history remains preserved.

### R.F. Corrections and alternatives requiring owner decision

**No narrowly scoped production defect was confirmed, so no controller, markup, CSS, minimum-height policy or Layer 1 behavior was changed.** Five original candidate paths are byte-identical to the prior correction manifest: all four production files and the original foundation test file. Only the existing resize test file and this report were extended; the inventory remains seven uncommitted/unstaged paths.

The current policy offers little resizing at 720px and none below approximately 713px viewport height. If useful travel is required at ordinary short laptop viewports, that is a layout-policy decision. Options for owner comparison, **not implemented or approved**:

| Proposal | Benefit | Readability / workflow implications and risk | Expected scope |
|---|---|---|---|
| Retain 260px minima and permit a taller logical right-column area within a scrolling viewport at short heights | Preserves future waveform-card space and allows meaningful allocation changes without requiring a taller browser | Both complete charts may not be simultaneously visible; scrolling/focus/drag behavior needs deliberate UAT. For example, a 730px logical region would provide 200px total travel; this number is illustrative, not an accepted dimension. | Scoped Layer 2 layout-policy change and geometry/UAT updates; future time-axis/domain alignment must remain intact |
| Reclaim space from the existing Layer 2 header/footer arrangement using the same application typography and density | Increases real simultaneous chart space without smaller fonts or reduced chart minima | Consolidating an approximately 42px footer alone would add only approximately 42px of travel, not solve all short-height cases. Cancel/status placement and compact chrome need owner review; global styles remain untouched. | Scoped Layer 2 chrome/workflow proposal; no Recording Details or Layer 1 redesign |
| Reassess both chart minima with real 2D/2E axis/legend/multiple-Y content | Could provide more on-screen travel while preserving simultaneous panes if chart readability is demonstrated | Lowering both to an illustrative 240px adds 40px total travel but reduces each body to approximately 186.6px; 220px adds 80px but leaves approximately 166.6px before chart chrome. Neither has been validated with actual waveforms and neither is recommended as an arbitrary placeholder-only fix. | Separate approved sizing decision with actual future chart readability evidence, not a change in this investigation |

Recommendation: **preserve the current 260px policy pending owner layout review**. If resizing must remain useful below 768px browser viewport height, compare the taller scrollable logical region with scoped chrome consolidation; prefer preserving chart space over an unvalidated smaller plotting area. No policy amendment is needed to conclude this investigation, but changing the observed constrained behavior requires an explicit owner layout decision under the current instruction and DEC-218. The constraints should not be mistaken for proof that short-viewport UX is accepted.

### R.G. Regression verification

Four new durable cases were appended to `browser-tests/calculated-channels-editor-layout.spec.js`, one per width/theme, each sweeping **1000/900/800/768/720/714/713/600px**. They assert actual before/during/after bounding rectangles for pointer and keyboard changes, exact usable minima, dynamic bounds, conserved total height, unchanged left/middle/right rectangles, hit-testing, capture/release, empty-card independence, fallback scrolling, no overlap/horizontal overflow, exact draft identity and zero API requests. Existing cases and engineering/numerical assertions were preserved.

Final investigation verification:

| Scope | Result | Local evidence |
|---|---|---|
| Direct live-runtime height investigation | **24 cases**, 88 screenshots; actual geometry, trusted pointer/keyboard events and fresh private allocation inspection; zero resize-related requests | `slice2a-vertical-uat-evidence/live-investigation.json`, per-case JSON/images, `slice2a-vertical-live-r3.log` |
| Five-file browser regression: editor foundation, editor layout, Layer 1 layout, Layer 1 vertical resize, shell/Recording Details style parity | **38 passed / 0 failed / 0 skipped**, 149.432s | `slice2a-vertical-regression-final.log`, XML |
| Six relevant frontend static guard files: calculated timing/nulls/RMS, workspace reset, electrical notation, rich-label composition | **90 passed / 0 failed / 0 skipped** | `slice2a-vertical-static.log`, XML |
| Production-byte preservation, existing tracked-file scope, Node syntax, Git/untracked whitespace, unchanged HEAD and empty index | Passed | `slice2a-vertical-uat-evidence/candidate.json` and final shell checks |

The 38 browser cases include four new sweep tests, each with eight height contexts (**32 geometry contexts**), plus all 34 existing cases in the five named files. The six requested live heights were separately inspected in 24 controlled runtime cases; these are diagnostic observations, not additional Playwright test-case counts. Earlier Section Q's 78-browser/2,260-static results remain historical evidence for that candidate; they are not reported as rerun totals for this investigation. Full backend numerical/release/cross-browser/OS qualification was not rerun because no production file changed. Existing Node colour-environment and Git user-ignore notices remain disclosed.

Commands, from this worktree with the same local environment/configuration as Section Q:

```powershell
node .local-data/slice2a_vertical_live.cjs
$env:PLAYWRIGHT_JUNIT_OUTPUT_FILE='.local-data/slice2a-vertical-regression-final.xml'
node browser-tests/node_modules/playwright/cli.js test --config .local-data/playwright.slice2a-resize.config.cjs calculated-channels-editor-layout.spec.js calculated-channels-editor.spec.js calculated-channels-layout.spec.js calculated-channels-vertical-resize.spec.js calculated-channels-shell.spec.js --workers=2 --reporter=line,junit
backend/.venv/Scripts/python.exe -m pytest backend/tests/test_frontend_calculated_channel_time_mode.py backend/tests/test_frontend_calculated_channel_null_handling.py backend/tests/test_frontend_electrical_notation.py backend/tests/test_frontend_rms_calculated_channel.py backend/tests/test_frontend_rich_label_composition.py backend/tests/test_frontend_workspace_reset_calculated_channels.py -q --basetemp=.local-data/slice2a-vertical-static-temp --junitxml=.local-data/slice2a-vertical-static.xml
backend/.venv/Scripts/python.exe .local-data/slice2a_vertical_finalize.py
git diff --check
git diff --cached --check
```

The pytest temporary directory was verified new and inside this worktree before use. The ignored diagnostic/gallery scripts and all output remain task-local. Final verification identities and source SHA-256 manifest are in `slice2a-vertical-uat-evidence/verification.json` and `candidate.json`, superseding Section Q's historical candidate fingerprints for the two extended test/report paths. All four production fingerprints and the original foundation test fingerprint remain identical to the prior candidate. Primary runtime 31542/31543 remains available for owner UAT; no other runtime was started or stopped for this investigation.

The first investigation regression run had **34 passes / four failures**. All four were in the newly added 713px boundary assertion, which assumed that every fractional fallback deficit creates a scrollable pixel. At 713px, actual 529.921875px height rounds to integer clientHeight 530, equal to scrollHeight 530. The new test now requires wheel movement only when DOM scrollHeight exceeds clientHeight, and still checks full lower-card visibility within one CSS pixel and verifies actual scrolling at 600px. No production change or existing engineering assertion was used to bypass the failed fixture.

Investigation tooling history is also preserved: the first direct probe stopped before interactions because the CDP handler object was unavailable without an object group. A subsequent scope read reused V8's inspection-time scope snapshot; final evidence resolves scope anew for each sample, showing actual changing allocation. Logs `slice2a-vertical-live.log`, `slice2a-vertical-live-r2.log`, `slice2a-vertical-live-final.log` and final **`slice2a-vertical-live-r3.log`** distinguish these diagnostic iterations. They were diagnostic-tool limitations, not observed controller failures. No debug hook was added to production.

### R.H. Updated local owner UAT instructions

1. Open the foundation URL, set browser zoom to **100%**, select RMS and Configure. Empty cards are sufficient; uploading a recording or creating waveforms is unnecessary.
2. Measure the browser's **content viewport**, not monitor resolution. Optional read-only DevTools expression: `({width: innerWidth, height: innerHeight, zoom: visualViewport.scale})`. Docked DevTools changes this measurement; undock/close it for the desired viewport. In responsive mode explicitly use 1280x800 or 1440x1000.
3. At 800px or greater viewport height, hover over the 10px horizontal gap between Input and Preview; confirm the row-resize cursor, then drag upward and downward. At 1280x800 the reachable card pairs are 260/346.92px through 346.92/260px. At 1000px the travel is approximately 286.92px and is easier to see.
4. Tab to the waveform separator. Home, Arrow Down, Arrow Up and End should visibly change card dimensions within the same bounds. Left/middle heights must remain unchanged. No waveform content is needed.
5. Compare 768px (54.92px total travel), 720px (only 6.92px) and 600px (hidden separator; scroll the waveform region). At 600px, moving within that scroll region reveals the lower card; no resize movement is promised while its handle is hidden.
6. Check both themes and widths. Review before/after screenshots and report whether the current height policy is acceptable or which proposed short-height alternative merits separately authorized implementation. If a failure remains at a measured 800px or greater viewport, record width/height/zoom, theme and a fresh-page attempt so it can be distinguished from this reproduced constraint. Owner acceptance is still pending.

### R.I. Governance and stop condition

Consulted this worktree's AGENTS.md, project-memory README, relevant CURRENT_STATE/HANDOFF sections, DEC-214/DEC-218, architecture/product-direction references, current Slice 2A report, actual editor/controller/CSS and regression coverage. Read-only fetch confirms the branch remains ten ahead/zero behind `origin/main` at `f120f9bc40c7a2a84b4b21f30df27d97cf61f285`; HEAD remains IC-02 `a3074f8274cedb638435644a1b999efa40bbf586`. Concurrent RMS work remains separate and untouched; original accepted calculated-channel worktree remains clean. Established decisions and engineering contracts are preserved; **no existing policy has changed**. The only open issue here is owner acceptance of short-height layout constraints or a separately authorized policy alternative. No deviation from the authorized investigation scope.

Keep all seven Slice 2A paths **uncommitted and unstaged**, stop for owner UAT, and do not commence 2B. No fabricated waveform, functional chart, backend/engineering change, Layer 1 behavior change, concurrent integration, push or deployment was performed. All earlier protection conditions, including deferred non-blocking 1F-B and downstream aligned time axes, remain unchanged.

## S. Final owner acceptance and local closure (2026-12-01)

**SLICE 2A OWNER UAT RESULT: PASSED.** Owner authorization: "Slice 2A Closure and Slice 2B-A Assessment". The owner accepts the configuration workspace foundation, isolated empty draft lifecycle and both resize axes. Earlier pending-UAT/STOP statements in A-R remain historical records, superseded by this explicit closure and authorized local acceptance commit. Functional 2B implementation is not authorized; the next authorized work is read-only 2B-A assessment/documentation.

### Accepted layout policy and superseded 160px refinement

[DECISION] Retain **260px minimum Input Waveforms card**, **260px minimum Calculated Waveform Preview card**, **50:50 default allocation**, and **10px inter-card gap**. Reduced separator travel in short viewports is an understood and accepted layout limitation, **not a controller defect**. Chart readability and minima may be reassessed in separately authorized 2D/2E work; that possibility does not reopen this acceptance.

The owner's closure explicitly supersedes the previously proposed and authorized **160px** refinement. That alternative is recorded here as superseded, not silently omitted from history. All seven actual candidate SHA-256 fingerprints matched the final vertical-investigation manifest before this documentation-only closure update. Source inspection confirms `--ww-cc-editor-wave-min: 260px`, `preferredRatio = 0.5` and the existing 10px gap. **No 160px refinement was applied in this worktree; no production restoration was needed.** Section R's other unimplemented short-height alternatives are not authorization to change the accepted policy.

### Accepted implementation and verification

Accepted: four independent card surfaces; fixed authoritative operation identity; isolated empty draft; ordinary-URL legacy default and explicit existing-editor fallback; preserved Layer 1 state; Available Channels horizontal resizing with dynamic 260-500px constraints; waveform vertical resizing; independent layout preferences; pointer/keyboard accessibility; responsive fallbacks; and engineering protections. The accepted candidate contains honest empty placeholders, without functional channel selection, operands, parameters, charts, preview or Create.

The complete A-R history is preserved: initial foundation, omitted-resize correction, vertical-resize investigation, actual geometry, diagnostic/failing-fixture corrections, no identified controller defect and every segmented result/limitation. Results are **not added across overlapping candidates or described as one uninterrupted run**:

- Initial foundation: 228 distinct browser passes across documented segments; 2,260 static passes / 38 platform skips. This predates resizing and is not resize evidence.
- Missing-resize correction: 78 distinct browser passes (15 focused plus 63 existing regressions) across documented segments; 2,260 static passes / 38 platform skips.
- Final vertical investigation: 24 direct live-runtime contexts, 88 screenshots; 38 browser passes and 90 relevant static passes, with no final failures/skips in those two suites. Four new tests sweep 32 height contexts. Earlier failed fixtures and corrections remain disclosed in R.G.

The application and test candidate is byte-identical to that final verification; only this closure record changed. Appropriate final checks: exact seven-path inventory, all prior candidate fingerprints, unchanged backend/Layer 1 and inline engineering/global CSS, scoped additive HTML, Node syntax for both new modules and both tests, tracked/untracked whitespace and empty index before staging. No redundant numerical/release qualification is claimed or required by a documentation-only acceptance record.

### Dedicated acceptance commit scope

The local acceptance commit containing this section includes exactly:

1. `frontend/index.html`
2. `frontend/calculated-channels-editor.css`
3. `frontend/calculated-channels-editor.js`
4. `frontend/calculated-channels-editor-layout.js`
5. `browser-tests/calculated-channels-editor.spec.js`
6. `browser-tests/calculated-channels-editor-layout.spec.js`
7. `docs/project-memory/CALCULATED_CHANNELS_UI_SLICE_2A.md`

Commit message: `feat(calculated-channels): complete Layer 2 workspace foundation (Slice 2A)`. Its complete resolved SHA and post-commit clean-working-tree evidence are reported in the subsequent 2B-A assessment and owner handover; the commit's own SHA cannot be embedded in itself. Baseline remains IC-02 `a3074f8274cedb638435644a1b999efa40bbf586`, accepted Layer 1 `a1a3aa3960596620090615d6ef3b096440639473`, pinned engineering/origin main `f120f9bc40c7a2a84b4b21f30df27d97cf61f285`. Read-only fetch found no new main changes; no integration, push or deployment.

### Governance

Consulted repository instructions/project-memory startup, applicable DEC-214/DEC-218, architecture/product direction, actual accepted implementation/tests, A-R correction history and current owner's closure. Established engineering decisions and accepted Layer 1 remain preserved. The only approved supersession here is the owner retaining 260px instead of the abandoned 160px refinement; no engineering policy changed. Slice 1F-B stays independently deferred/non-blocking and calculated-only Cursor A remains separately governed. No deviation from the authorized closure scope. Continue only with 2B-A assessment, leaving its new report uncommitted/unstaged for owner review.

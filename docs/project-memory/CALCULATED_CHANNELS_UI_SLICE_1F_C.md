# Calculated Channels - Slice 1F-C Integrated Layer 1 Verification

Date: 2026-12-01. Owner authorization: close accepted Slice 1F-A, defer Slice 1F-B, verify/harden Layer 1 only, prepare final local owner UAT and stop. Final Layer 1 owner acceptance is PENDING.

## A. Slice 1F-A closure

**OWNER SLICE 1F-A UAT RESULT: PASSED.** Accepted local rollback checkpoint: `9972e8fda49c75ec137746b3c3b67ac4ebd20cdf`, commit `feat(calculated-channels): implement vertical card resizing (Slice 1F-A)`.

Committed exactly eight paths:

- `browser-tests/calculated-channels-operations.spec.js`
- `browser-tests/calculated-channels-shell.spec.js`
- `browser-tests/calculated-channels-vertical-performance.spec.js`
- `browser-tests/calculated-channels-vertical-resize.spec.js`
- `docs/project-memory/CALCULATED_CHANNELS_UI_SLICE_1F_A.md`
- `frontend/calculated-channels-layout.js`
- `frontend/calculated-channels-shell.css`
- `frontend/index.html`

The final UAT fingerprints matched before recording acceptance. Q of the 1F-A report records acceptance of 40:60, dynamic bounds/current approximately 157px Information minimum, 260px Waveform basis, fixed heading/metadata scroll, combined axes, retention/reset and saved-data integrity. Initial staged whitespace check caught one extra trailing blank line in a previously untracked test; only that line was removed. The accepted application payload is unchanged. Whitespace/scope checks then passed and the working tree was confirmed clean before 1F-C began. Historical performance evidence, failures and corrections are preserved. No evidence/runtime/dependencies were committed. Full committed inventory is above.

## B. Starting baseline and repository

Branch `integration/calculated-channels-ic01`, worktree `<repo>\.local-data\calculated-channels-ic01`. Startup HEAD was accepted Slice 1E `6170a9d6f7d8863a9af130e0ca1119a3ee0096cd`, seven ahead/zero behind fetched origin/main. Eight unstaged 1F-A paths and empty index were preserved, reviewed and closed as above. Origin/main remained the pinned engineering baseline `f120f9bc40c7a2a84b4b21f30df27d97cf61f285`; no newer main or unpublished work integrated. 1D `eeb765b3b9784b6229b484ef267441894b4526eb`, 1C `cde88a6646fe7a4e6508a23eb7e1dd664dbc2f92`, IC-01 `76d94d75093ed05393cacbffdbbab35d741c5451` and all earlier checkpoints preserved. Worktree listing inspected read-only; original feature and concurrent branches were not edited.

Applicable authority: DEC-117/118 electrical notation, DEC-214 engineering-task-first design, DEC-217/amendments frequency intent and deferred follow-up, DEC-218 binding owner decisions, current PU acceptance/DEC-219 and existing shared engineering authorities. Consulted project memory/current handoff, architecture, owner master plan, accepted implementation reports and actual source/tests. No mathematics or policy is being reassessed or changed.

## C. Scope and status

Integrated assessment/regression/documentation. Verification complete: no Layer 1 acceptance-blocking defect was identified and no production change was necessary. Final integrated owner UAT is ready; owner acceptance remains PENDING. Slice 1F-B is an **independent, deferred, non-blocking UI/UX enhancement**, not completed or cancelled. Explicit owner governance clarification: it is not a blocker or prerequisite for Slice 1F-C completion, final Layer 1 acceptance/closure, Slice 2A commencement, or subsequent Layer 2 development/acceptance. Existing metadata redundancy is not incomplete Layer 1 functionality or a mandatory acceptance criterion. The owner may revisit it at a later suitable checkpoint; preserve the accepted implementation until separately authorized. No metadata removal/consolidation/reorganization/progressive disclosure.

Binding architecture: calculated-only navigator with recursive original-recording provenance and Multiple/Unresolved Sources; independent 14-operation library/four categories, category 600/name 400; explicit Configure Operation through retained legacy bridge; read-only saved metadata and selected saved calculated waveform in two resizable right cards. Original channels remain operation inputs in the editor, not Layer 1 navigator entries or input traces. Superseded master plan right-panel Original Waveforms requirement and original-only 1E preview row remain superseded by owner amendments (1B report Q, accepted 1D/1E/1F-A); no reintroduction. Four cards/three columns, accepted horizontal and vertical sizing, fonts, tokens and read-only plotting preserved.

## D. Integrated engineering workflow

**Verified.** The new real-editor workflow starts from a genuine fresh workspace, uploads two synthetic recordings, confirms an empty calculated-only navigator and all 14 Operations, browses the library, explicitly configures/creates Reverse Polarity, chained recording-following RMS, and ordered Addition with a repeated operand. Every created channel is selected and inspected in both right cards. Saved creation identity and direct operand order are asserted; no auto-selection after Create is assumed.

It then searches/sorts/filters/collapses without clearing inspection, independently chooses an operation with zero passive API traffic, uses both resize axes, visits Waveform Analysis and Recording Details, applies shared rename/colour and engineering display mode, returns with layout/selection intact, and verifies saved arrays/units are unchanged. Existing Waveform visibility remains empty throughout inspection/presentation. Management blocks parent deletion with HTTP 400 `calculated_channel_has_dependents`, preserves the child's arrays, permits leaf deletion with 204, clears both inspection cards and resets the genuine workspace through confirmation/UUID rotation.

The existing legacy arithmetic picker refuses a second recording by source-reference identity. The test explicitly verifies that disabled option and continues with supported same-recording inputs; it does not bypass eligibility. Actual compatible multi-source saved results are created by the established real API fixture and selected/inspected in the lifecycle test and accepted authority/waveform suites. This distinction is recorded as a pre-existing legacy capability limitation in K, not concealed as successful UI multi-source creation.

Start New Workspace launch button was intentionally retired before this redesign (existing index.html shell comment). Tests invoke the unchanged `startNewWorkspace()` command and use its actual confirmation modal/DELETE-and-UUID-rotation path. No retired control is restored or claimed present. The UAT checklist uses a fresh workspace/browser for ordinary entry and identifies reset-command verification separately.

## E. All-14 operation coverage

**All 14 verified.** `calculated-channels-operations.spec.js` checks registry parity, exact identities/categories, independent selection and explicit identity-only Configure launch into the existing builder for every operation. `calculated-channels-information-authority.spec.js` and `calculated-channels-waveform.spec.js` use 16 actual API-created saved channels covering the 14 identities plus explicit/Current RMS variants, compare saved parameters/operand order and shared formulas, and compare displayed arrays/timestamps/units with existing saved-waveform APIs.

| Authoritative ID | Additional exercised evidence |
|---|---|
| `reverse_polarity` | Unary saved values; real UI Create and parent dependency guard |
| `absolute_value` | Chained saved input; null-policy UI cases |
| `multiply_constant` | Saved constant 2.5 and definition/sample agreement |
| `addition` | Ordered/repeated/multi-source saved inputs; real UI repeated operand creation |
| `subtraction` | Three ordered operands with repetition; saved definition/sample agreement |
| `rms` | Chained and explicit/recording-following variants; real editor creation and Current-PU cases |
| `rocof` | Frequency input, method/window and real editor regression |
| `line_to_line_voltage` | Dedicated readiness/context API, R/Y/B notation, all-three output/name/batch UI regression |
| `active_power` | V/I role assignments, pairing/manual UI and saved waveform |
| `reactive_power` | V/I roles, shared frequency and saved waveform |
| `apparent_power` | V/I roles, shared frequency and saved waveform |
| `three_phase_active_power` | Six assigned inputs, reference/pairing gates and saved waveform |
| `three_phase_reactive_power` | Six assigned inputs, reference/pairing gates and saved waveform |
| `three_phase_apparent_power` | Six assigned inputs, metadata scrolling and saved waveform |

Operation-specific browser suites exercise real editor creation/validation for representative supported flows. This is all-14 registry/launch/definition/metadata/saved-waveform coverage plus those UI workflows, not a claim that the new single end-to-end test creates all 14 through the UI. No category, identifier, operand order, repeated operand, role assignment, L-L batch contract or operation-specific parameter was changed.

## F. Cross-panel and lifecycle

**Verified.** Information and Waveform converge on the same stable selected calculated ID; the waveform is hidden during replacement/loading rather than shown under another definition. Existing delayed/out-of-order, removal/reset and error tests cover obsolete-response rejection. The race test now waits for released route handlers before asserting final reset state (test-only correction, K).

Operation selection/configuration contract is independent. Search/filter/sort/category collapse preserve hidden selected inspection; browsing does not calculate or fetch samples. Rename/colour use existing shared authorities; canonical creation identity is preserved. Metadata-only catalogue refresh produces **zero new trace preparations, zero waveform GETs and no chart-UID change** in the new lifecycle probe. Theme redraw is legitimate presentation work and does not re-fetch saved samples.

Horizontal and vertical preferences remain independent through metadata content changes, both themes, page/legacy editor return and viewport clamps/fallbacks. Genuine workspace reset restores default 260px navigator, 40:60 right allocation, empty selection/search/library state and clears/purges the chart. Existing foundation/card/plot elements are retained across ordinary layout changes. Hiding the page/legacy transition aborts and purges inspection; return deliberately revalidates once. This accepted recreation across navigation is distinguished from forbidden unnecessary recreation during resizing.

## G. Engineering integrity

**Verified within the relevant existing contracts, with production unchanged.**

| Contract | Evidence |
|---|---|
| Physical values and saved timestamps | All-14 real API-created arrays and shared time mapping; unchanged saved child arrays after aliases/settings/refused deletion; existing null/ROCOF/power browser assertions |
| CT/VT, measurement reference and units | Accepted metadata authority tests, configured Current PU tests, shared Waveform unit/geometry suite, frontend static authority guards |
| Applicable PU and verification | Calculated request adapter remains Calculated; backend responses supply PU values/status; Current manual/side refusal, unavailable/historical/Unverified and Primary-base coverage preserved |
| Frequency intent/staleness | Recording-following and explicit RMS, inherited staleness, IC-01/NF-3E actual saved-result/history/refusal/restoration; no sample recalculation |
| Historical saved inspection | Fresh actual saved-50/current-60 screenshots plus IC-01 saved-array assertions; current metadata and historical-result qualifier remain distinct |
| Timing restrictions | Actual incompatible-time-base API refusal, hidden chart and restoration; source-offset/event reference mapping tests retained |
| Dependencies/provenance/eligibility | Ordered/repeated/chained/multi-source fixtures, Multiple/Unresolved Sources, protected parent deletion, existing stale-input and legacy picker refusals |

Inspection/resizing issue no calculation requests or temporary saved creations and introduce no conversion/data reconstruction authority. Calculation POSTs in fixtures/editor creation are deliberate test setup/actions, not inspection. Cursor A context coverage establishes a valid origin from an original active Waveform channel; it does **not** claim the separately known calculated-only command works. No numerical expectation/tolerance is changed. These are regression/integration results, not a new independent numerical certification or full backend release qualification.

## H. Visual and responsive integration

**Passed at 1440x1000 and 1280x800, Light/Dark, 100% zoom.** Accepted default/max navigator, 40:60/min/max Information, long names, six-input power metadata, historical 50/60 warnings and synthetic loading/failure/empty states are exercised. Width/height clamps, short-height/stacked-width fallbacks, fixed headings, independent scrolling, chart geometry, no overlap and no document horizontal overflow are asserted.

Current computed-style tests compare Recording Details panel/section headings, search fields, navigator/operation rows, metadata labels/values, buttons and states, card chrome, padding/gaps and scrollbars. Category 600/name 400 remains intact. Existing 1E tests compare shared Waveform Analysis colours/labels/time/unit conventions and read-only interactions; true electrical subscripts are measured visually. No intentional styling deviation was introduced by 1F-C.

Gallery: `.local-data/slice1fc-evidence/index.html`, with 44 current matrix screenshots: empty workspace, default/metadata-focused/waveform-focused, Recording Details and Waveform Analysis references, historical result/start and scrolled warning, long name, loading and failure. Twelve current computed/geometry/comparison JSON files accompany them. The real-editor workflow screenshot and test output include genuine initial/reset empty states; shell suite also captures empty layouts. Representative default/extreme/historical pairs were visually reviewed in addition to computed assertions. Metadata redundancy is intentionally preserved as an independent non-blocking enhancement.

## I. Performance and resources

Existing 2,000-point and 120,001-sample fixtures retain full-resolution backend authority; the large display response is the existing 4,000-point min/max envelope (87,380 bytes) retaining the exact -999 spike. Eight 16-move vertical drags interleaved with eight horizontal changes per size produce 128 vertical commits and 136 dimension updates. Both small/large: **0 API/calculation requests, 0 trace preparation, 0 catalogue scans, 0 metadata DOM mutations, 0 Plotly.react and 0 purges** during resizing; same chart UID and exact X/Y array objects/values retained.

| Measurement | Accepted 1F-A | Integrated concurrent run | Isolated follow-up |
|---|---|---|---|
| Small vertical commit median / p95 / max | 0.1 / 0.2 / 0.4ms | 0.1 / 0.2 / 1.0ms | 0.0 / 0.1 / 0.2ms |
| Large vertical commit median / p95 / max | 0.1 / 0.2 / 0.4ms | 0.1 / 0.2 / 0.6ms | 0.0 / 0.1 / 0.2ms |
| Small chart dimensions median / p95 / max | 20.4 / 40.6 / 50.4ms | 20.5 / 39.3 / 44.8ms | 4.9 / 7.7 / 10.4ms |
| Large chart dimensions median / p95 / max | 24.3 / 41.5 / 53.4ms | 24.3 / 44.9 / 88.3ms | 6.45 / 8.5 / 14.9ms |

Same fixture/viewports and unchanged rendering code permit useful observation, but concurrent load differs. Zero-duration rounded samples reflect timer precision, not literally free work. The slower tail prompted a two-test isolated follow-up rather than a speculative optimization or arbitrary pass threshold.

Large initial selection-to-visible: accepted 1E 437.5ms; integrated concurrent 575.7ms; isolated 214.4ms. Twelve alternating selections min/median/max: accepted 1E 147.4/224.0/358.6ms; concurrent 226.8/350.9/2047.5ms; isolated 69.8/104.2/156.4ms. The 1E card allocation predates 1F-A, so render geometry and test load are not identical; these are observations, not a quantified regression guarantee. The real 123-definition catalogue probe (including 120 chained dependants) measured median catalogue round-trip/JSON 2005ms, synchronous filtered list rendering 21.25ms, saved-waveform round-trip 88.3ms under concurrent load. Backend catalogue/staleness evaluation is included, not isolated server CPU.

New six-cycle test explicitly launches/cancels the RMS editor and visits Recording Details each cycle, then returns, refreshes metadata, toggles theme and resizes. It confirms **exactly two saved-waveform GETs per cycle** (one per page/editor return), no POSTs during those interactions, no extra waveform request or trace preparation from metadata refresh, and one live inspection plot. Leaving either surface purges chart data/layout; reset purges again. Registered module counts remain **30 direct listeners, 2 ResizeObservers (layout three targets / waveform one), 5 visibility MutationObservers and 8 catalogue subscribers**. Live window/document listener counts remain **18/34** after driver warm-up and through reset. Counts are stable across the six cycles; Playwright's own lazy injected listeners are distinguished from application registrations. Inspection stores only one response in the existing `saved` variable and clears it on retire; no new cache introduced.

Concurrent raw heap observations in the old selection probe rose from 24,905,628 to 43,311,724 bytes without forced GC. This is allocation observation, not evidence proving a leak or proving leak freedom. Finite resource/response-fence tests do not replace a long-duration soak, cross-browser or release qualification. Current and isolated raw measurements, lifecycle snapshots and accepted report extracts are preserved under the 1F-C evidence folder; earlier logs and committed report measurements remain historical records. Existing tests refresh their conventional local screenshot/JSON folders; copied 1F-C evidence distinguishes the new runs.

## J. Regression inventory, commands and results

Production candidate throughout: `9972e8fda49c75ec137746b3c3b67ac4ebd20cdf`, with no intervening application changes. New test and this report are uncommitted; final fingerprint manifest will identify their exact versions. Browser inventory JSON lists every scenario/file; 220 distinct collected cases across 31 files. The consolidated accepted suite is 218 cases/30 files; two new integrated cases are run separately. This segmentation must not be represented as one uninterrupted 220-case run.

Existing isolated runtime 31542/31543, NF/BEN flags on. Owned 31544/31545 default-off pair is used only for IC-01 gate checks. All contexts own and clean up their own workspace IDs. Existing ignored task configs reuse browser-tests/playwright.config.js, set webServer=[] and task-local outputDir, without modifying tracked harness/config.

Commands (PowerShell from the worktree; exact file inventory is recorded below):

```powershell
$env:PW_PYTHON=(Resolve-Path backend/.venv/Scripts/python.exe).Path.Replace('\','/')
$env:PW_BACKEND_PORT='31542'; $env:PW_FRONTEND_PORT='31543'
$env:PW_STORAGE_PATH=(Join-Path (Resolve-Path .local-data).Path 'playwright-storage')
$env:PLAYWRIGHT_JUNIT_OUTPUT_FILE=(Join-Path (Resolve-Path .local-data).Path 'slice1fc-browser.xml')
$specs=@((Get-Content .local-data/slice1fc-browser-files.txt -Raw).Split(' ') | Where-Object { $_ -ne 'calculated-channels-integrated.spec.js' })
node browser-tests/node_modules/playwright/cli.js test --config .local-data/playwright.slice1fc.config.cjs @specs --workers=2 --reporter=line,junit
node browser-tests/node_modules/playwright/cli.js test --config .local-data/playwright.slice1fc-focused.config.cjs calculated-channels-integrated.spec.js --workers=1 --reporter=line
$tests=@(Get-ChildItem backend/tests/test_frontend*.py | ForEach-Object { $_.FullName })
backend/.venv/Scripts/python.exe -m pytest @tests -q --basetemp=.local-data/slice1fc-static-temp --junitxml=.local-data/slice1fc-static.xml
```

The static temporary path was checked new and inside this worktree before execution; choose another new task-local path for reruns. This avoids the previously diagnosed default Windows temp permissions issue. **Actual results:**

| Run | Result | Evidence |
|---|---|---|
| New integrated probes, r1 | 2 failed: expected input shape; overbroad cumulative listener attribution | `slice1fc-focused-r1.log` |
| New integrated probes, r2 | 2 failed: existing cross-recording disabled option; driver listeners initialized after baseline | `slice1fc-focused-r2.log` |
| New integrated probes, r3 | 1 passed / 1 failed: dependency deletion expected 409, actual contract 400 | `slice1fc-focused-r3.log` |
| Corrected complete integrated pair | 2 passed, 39.1s | `slice1fc-focused-r4.log` |
| Pair with explicit editor cancel and zero-preparation metadata-refresh probe | 2 passed, 46.5s | `slice1fc-focused-final.log`, XML |
| Consolidated accepted suite, 30 files / 218 scenarios | 217 passed / 1 route-teardown error, 14.5min | `slice1fc-browser.log`, XML |
| Final affected waveform + integrated suites | **9 passed**, 39.5s | `slice1fc-affected-final.log`, XML |
| Isolated existing small/large performance follow-up | **2 passed**, 21.2s | `slice1fc-performance-isolated.log` |
| All 71 frontend static files | **2,260 passed / 38 skipped / 0 failures / 0 errors**, 378.073s | `slice1fc-static.log`, XML |
| Current populated historical UAT captures and own-workspace cleanup | Passed twice, default/start and independently scrolled warnings | `slice1fc-historical-uat.log`, `slice1fc-historical-warning.log` |
| Node syntax, scope/fingerprints, untracked whitespace and Git diff checks | Passed | final candidate manifest |

**Distinct final browser coverage is 220 passed / 0 failed / 0 skipped.** Latest outcome per classname/name across consolidated and final affected XML reports is recorded in `browser-aggregate.json`; reruns/performance repeats are not added. This is segmented final passing coverage, not one uninterrupted clean 220-case invocation. No production changes intervened; the only change to an accepted test was awaiting delayed handlers without suppressing errors. Existing numerical assertions/tolerances remain intact. The 38 static skips are existing POSIX `sh` cases on Windows. Existing FastAPI/Starlette/relay-regex, Node colour-environment and Git user-ignore access warnings remain; no dependency/configuration changes made. Full backend/release qualification is not claimed.

Exact browser suite inventory (scenario counts, no duplicates):

| File | Cases |
|---|---:|
| `calculated-channel-null-handling.spec.js` | 8 |
| `calculated-channel-power.spec.js` | 20 |
| `calculated-channel-presentation.spec.js` | 6 |
| `calculated-channel-preview.spec.js` | 5 |
| `calculated-channel-rocof.spec.js` | 5 |
| `calculated-channels-ic01-enabled-visual.spec.js` | 4 |
| `calculated-channels-ic01.spec.js` | 6 |
| `calculated-channels-information-authority.spec.js` | 6 |
| `calculated-channels-information.spec.js` | 2 |
| `calculated-channels-integrated.spec.js` | 2 |
| `calculated-channels-layout.spec.js` | 5 |
| `calculated-channels-navigator-visual.spec.js` | 5 |
| `calculated-channels-navigator.spec.js` | 6 |
| `calculated-channels-operations-visual.spec.js` | 5 |
| `calculated-channels-operations.spec.js` | 8 |
| `calculated-channels-shell.spec.js` | 9 |
| `calculated-channels-vertical-performance.spec.js` | 1 |
| `calculated-channels-vertical-resize.spec.js` | 5 |
| `calculated-channels-waveform-context.spec.js` | 2 |
| `calculated-channels-waveform-performance.spec.js` | 1 |
| `calculated-channels-waveform-visual.spec.js` | 4 |
| `calculated-channels-waveform.spec.js` | 7 |
| `calculated-current-manual-pu.spec.js` | 12 |
| `channel-presentation-propagation.spec.js` | 4 |
| `line-to-line-voltage.spec.js` | 13 |
| `nf3e-calculated-channel-staleness.spec.js` | 7 |
| `signal_catalogue.spec.js` | 7 |
| `three-phase-power.spec.js` | 28 |
| `ui_rec_001_recording_info.spec.js` | 13 |
| `waveform-axis-units.spec.js` | 8 |
| `waveform-empty-state.spec.js` | 6 |

The complete 71-file static inventory is in `slice1fc-evidence/static-files.json`.

## K. Findings and corrections

| Classification | Finding / disposition |
|---|---|
| Layer 1 acceptance blocker | None identified by this verification. Final owner UAT remains pending. |
| Independent non-blocking UI/UX enhancement | Slice 1F-B metadata redundancy, explicitly deferred by owner. It is not missing Layer 1 functionality or a prerequisite for any Layer 2 stage. |
| Pre-existing defect | Calculated-only Cursor A 404: preserved in accepted 1E report N; not fixed or claimed passing. |
| Pre-existing legacy capability limitation | Arithmetic picker compares raw source IDs instead of a shared compatible group authority and disables another recording. Actual saved multi-source backend fixtures remain inspectable; no guard bypass. See details below. |
| External/concurrent dependency | Unpublished RMS/newer engineering work remains separate; readiness checkpoint recommendation in O. |
| Test infrastructure/environment | New fixture assumptions/counter attribution and existing delayed-route teardown corrected as described below. |

**Legacy picker issue/evidence:** `wwCcAvailableCandidates()` assigns raw `referenceSourceId = signal.sourceId`; `wwCcCandidateOptionsHtml()` disables any candidate whose reference differs from the first input. Both functions are byte-identical to pinned main (SHA-256 respectively `cd31e798427f00f49c957df03f2ded739f6e16ba160d43acc7c47a112c88bab0` and `92a89a52407dc46ca6cd100a55823054e390569cc8d5578cd082e01b2b184772`). The test encountered the explicit disabled "incompatible time base" option after its first input. Established real API fixtures create compatible multi-recording Addition and inspect it successfully. This is a UI/API capability mismatch predating Layer 1, not a new timing-policy decision or a Layer 1 regression.

Proposed separately authorized assessment: before future 2B eligibility integration, compare the legacy guard with current authoritative timing compatibility and decide how the selector consumes that authority. Benefits: consistent eligible input explanation/workflow. Risks: relaxing a reference guard incorrectly could admit unsafe timing combinations; backend acceptance alone is not permission to change a UI policy. Expected impact: input-selection gating, not stored values/mathematics. No solution implemented or engineering policy inferred here; it does not block the fixed-operation 2A shell assessment.

**Test corrections:** new saved-input assertions now include existing explicit null fields; source/input order and repeated operands are still exact. The UI workflow now verifies the existing cross-recording refusal and creates supported ordered same-recording inputs; multi-source API inspection remains separate. Dependency deletion asserts its existing HTTP 400 and exact error code, plus unchanged child arrays, instead of an invented 409. Listener instrumentation now attributes direct registrations and initializes Playwright's own main-world element/keyboard instrumentation before comparing live native listener sets. No application change was needed for these fixture corrections.

The consolidated run's sole error was `route.fetch: Request context disposed` from a deliberately delayed response callback after the race test had already asserted empty state and begun teardown. `calculated-channels-waveform.spec.js` now uses `page.unrouteAll({ behavior: 'wait' })` after releasing all gates and **before** final reset/identity assertions. This waits for late callbacks rather than ignoring errors, strengthening the final-state observation and preserving all prior engineering/race assertions. Root cause and correction are test lifecycle only; no production defect hardening was necessary.

## L. Files modified

Exactly three uncommitted/unstaged 1F-C paths:

- `browser-tests/calculated-channels-integrated.spec.js`: two real workflow/resource scenarios; test-only instrumentation and evidence.
- `browser-tests/calculated-channels-waveform.spec.js`: wait for deliberately delayed route handlers before final reset assertions/context teardown.
- `docs/project-memory/CALCULATED_CHANNELS_UI_SLICE_1F_C.md`: this A-P verification/decision report.

No production file, API, numerical expectation/tolerance, global style, feature gate, deployment configuration or shared project-memory record changed. Temporary configs, scripts, logs, screenshots, dependencies and evidence remain ignored/local.

## M. Protection evidence

Verified against accepted 1F-A `9972e8fda49c75ec137746b3c3b67ac4ebd20cdf`: **entire frontend is unchanged** (Git tree `7dbc7fa921b87cbc8ab84369a5f63dbb70262c35`), backend tree remains `5a1a23393b4fd1d760c99c3f6e408ec4811ad84a` (identical to pinned engineering main). Backend code/tests/golden data, APIs, calculation services, CT/VT/PU/NF/RMS/power/timing/eligibility, shared theme/config and deployment paths are untouched. Earlier accepted reports/checkpoints are unchanged after closure. Original feature worktree is clean at `aabcf66c3f165add50d0d50af8617b3a2cbf7a10`; concurrent worktrees were only listed/read, not modified.

The ignored task protection script checks branch/HEAD, empty index, exact three-path scope, no frontend/backend/protected diff, original worktree and SHA-256 fingerprints in `slice1fc-evidence/candidate.json`. Whitespace is checked for tracked and untracked files; syntax and `git diff --check` pass. No push, integration, rebase, merge or deployment. Governance: approved owner decisions preserved, no formula or competing engineering authority introduced, no metadata redesign, and no further slice commenced.

## N. Outstanding-item register

| Item | Status / boundary |
|---|---|
| Slice 1F-B metadata refinement | Independent, DEFERRED BY OWNER, NON-BLOCKING UI/UX enhancement. Not a prerequisite for 1F-C, final Layer 1 acceptance/closure, 2A or any subsequent Layer 2 development/acceptance. Not incomplete Layer 1 functionality or a mandatory criterion. Owner may revisit later; preserve the accepted implementation until separate refinement authorization. |
| Calculated-only Cursor A origin | OPEN, separately governed. Existing source-scoped t0 PUT can receive calc-* ID and return 404; see accepted 1E report N. Proposed boundary repair uses existing wwTimingSourceIdForDisplaySourceId; requires separate authorization and original/calculated/mixed/multi-group regression. No fix here. |
| Consolidated NF follow-up UAT | DEFERRED, separately governed. IC-01 PASS WITH CONDITIONS is preserved; automated migration tests do not complete owner consumer UAT. |
| Legacy bridge retirement | DEFERRED until appropriate Layer 2 replacement/acceptance, currently planned for Slice 2G under latest owner direction. |
| Unpublished RMS/concurrent work | Separate engineering workstream, not integrated or policy-altered. |
| Legacy cross-recording arithmetic picker | Pre-existing limitation, preserved. Separately assess timing-authority integration for future 2B; no current guard bypass. Not caused by Layer 1. |
| Final Layer 1 acceptance | PENDING final integrated owner UAT, not inferred from individual slice acceptance. Metadata refinement is not an acceptance requirement. |

## O. Layer 2 readiness assessment (no implementation)

**Confirmed source dependencies for 2A:**

| Dependency | Confirmed current boundary |
|---|---|
| Authoritative operations | Existing `WW_CC_OPERATIONS` registry remains sole identity/parameter authority; Layer 1's four categories are presentation only. |
| Selected operation / launch | Read-only `wwCcOperations.selectedOperationId`; bubbling cancelable `ww-cc-configure-operation` with only `{operationId}`. Existing tests verify every identity and `preventDefault` interception. |
| Transitional fallback | `wwCcBridge.configureOperation(id)` validates registry membership, shows existing tools, opens drawer and selects that exact operation. Bridge retained until appropriate replacement acceptance, currently 2G. |
| Layer 1 state/navigation | Existing hide/show page/foundation lifecycle retains selected calculated ID, search/filter/sort/expansion and private resize preferences. New shell must preserve this boundary rather than rebuilding the navigator. |
| Signal catalogue | Existing shared analog catalogue/raw and calculated identities, subscriptions/reset/provenance; no new independent channel list authority needed. |
| Definitions/validation | Existing versioned calculation/L-L readiness/create/deletion/eligibility APIs and services remain authoritative. Legacy `wwCcBuilder` is mutable editor state, not an already-isolated new draft. |
| Rendering/time | Existing shared trace/layout/units/electrical notation and synchronization helpers; accepted saved inspector's context notifications and race fences demonstrate reuse, not a new draft preview API. |

**Changes since Slice 0/IC-01:** IC-01 brought pinned-main NF intent/staleness/consumer behavior and existing PU/measurement policies into the branch. Later accepted slices add the explicit operation event/bridge, authoritative metadata inspection, actual saved-result retrieval with bounded context/cache/plot lifecycle, four waveform-context notifications, horizontal/vertical resize preferences and independent scrolling. Future editor integration must consume those current contracts, preserve historical-vs-current qualifications, and keep selection/configuration/draft identity distinct. The master plan's original-input-only Layer 1 waveform language is superseded; Layer 2 still has its own approved input/output-pane requirements.

**Assumptions/open later-slice work:** an isolated fixed-operation draft, unsaved-change/create-return behavior and new operand UX are not already implemented. Current `backend/app/api/v1/calculated_channels.py` exposes saved creation/list/delete/waveform, L-L readiness/create and existing engineering read/eligibility routes; no dedicated draft preview endpoint is established by this audit. The legacy Preview plots saved registered channels. Do not assume Create/delete is a safe non-persisting preview, nor infer that 2E is backend-free. Preview capability/engineering validation and stale/cancel/race semantics need their separately authorized later assessment. Existing legacy source-ID filtering needs separate timing-authority review for 2B, not a silent eligibility relaxation. These do not require implementing anything in 1F-C or 2A.

**Recommendation:** dependencies support a fixed-operation Slice 2A shell/draft assessment after final Layer 1 owner acceptance and separate 2A authorization. Propose an **IC-02 read-only dependency review before 2A**: fetch/status, pin accepted Layer 1 checkpoint and current owner-accepted engineering target, compare registry/launch/catalogue/PU/NF/timing/RMS contracts and concurrency. Current origin/main is unchanged; no newer engineering integration is presently required or authorized. If an owner wants newer/RMS work included, request a distinct concrete integration authorization/checkpoint. Do not automatically merge unpublished or newer work. Slice 1F-B is explicitly **not** a blocker or prerequisite for 2A or subsequent Layer 2 development/acceptance and is not part of IC-02 readiness gates.

## P. Final Layer 1 local UAT and recommendation

**GO for final Layer 1 local owner UAT. HOLD Layer 1 acceptance/closure and 1F-C commit until the owner completes that integrated UAT.** No Layer 1 acceptance blocker identified by verification. Independent deferred metadata refinement is not a prerequisite for this GO, final Layer 1 closure or any Layer 2 stage.

Runtime: **http://127.0.0.1:31543/index.html**; backend **http://127.0.0.1:31542/health**. Owned primary remains running, development/local with authorized local NF/BEN flags. Default-off 31544/31545 verification pair is stopped. Refresh assets. Gallery: `.local-data/slice1fc-evidence/index.html`.

Owner checklist:

1. Begin with a fresh workspace/browser; upload representative recordings. Calculated Channels should be empty until a calculation is created; original channels remain editor inputs.
2. Browse/search all four Operations categories, select/configure representative simple, RMS, ROCOF, L-L and power operations through the retained editor. Validate normal required inputs/roles/frequency/null policy; do not bypass refusals.
3. Return, locate/select saved results and compare Information identity/formula/parameters/ordered inputs/provenance with the read-only saved waveform. Exercise chained/multi-source results from appropriate existing workflows or the populated synthetic fixture; note the legacy arithmetic picker limitation.
4. Search/sort/filter/collapse and change operation selection independently. Inspection should persist when its row is hidden. Selecting an operation must not calculate or fetch samples.
5. Exercise horizontal 260-500px constraints and vertical 40:60/min/max layouts, six-input metadata scrolling, fixed headings and chart resizing; left/middle heights/column width preferences remain independent.
6. Visit Waveform Analysis and Recording Details, use existing rename/colour/applicable unit settings, return and confirm shared presentation, saved values/time/units and layout retention. Inspection must not add Waveform visibility or analysis tools.
7. Inspect actual saved-50/current-60 historical qualifications and timing-refusal/restoration evidence; review loading/empty/error and rapid selection. Historical availability must not imply current creation eligibility. Calculated-only Cursor A 404 remains separately open.
8. Use existing management access to test dependency-protected deletion and selected leaf removal. Verify stale metadata/chart disappear. Genuine workspace reset is verified through the preserved command/confirmation path; the retired launch button is not part of the UI being accepted.
9. Review both themes at 1440x1000 and 1280x800, 100% zoom; compare Recording Details/Waveform references and narrow/short fallback evidence.
10. Record final Layer 1 integrated owner PASS/HOLD. Do not require metadata refinement: 1F-B remains an independent deferred non-blocking enhancement, reviewable later.

Optional separate populated synthetic browser (16 real API-saved results, all 14 identities; closes/deletes only its own workspace):

```powershell
cd <repo>\.local-data\calculated-channels-ic01
node browser-tests/support/slice1e_demo.cjs
# Historical saved 50/current 60 variant:
node browser-tests/support/slice1e_demo.cjs --historical
```

The helper retains its earlier name but loads the current accepted frontend. Automated historical fixtures do not complete deferred consolidated NF owner UAT. Finite local synthetic measurements do not replace owner recordings or release qualification.

Leave all three 1F-C paths **uncommitted and unstaged**. Do not commence 1F-B or Layer 2, refine metadata, repair Cursor A, retire the bridge, integrate newer main/unpublished work, push, rebase, merge or deploy. Final local UAT preparation is complete; STOP.

## Q. Final Layer 1 owner acceptance and closure - 2026-12-01

**FINAL LAYER 1 OWNER UAT RESULT: PASSED. Mandatory Layer 1 acceptance scope COMPLETE.** This supersedes the historical pending-owner-UAT status above; the preceding assessment, failures/corrections/reruns, segmented 220-browser and 2,260-static passes, 38 platform skips, performance observations and limitations remain preserved. Full backend/release qualification remains separate.

Slice 1F-B remains an independent, deferred, non-blocking UI/UX enhancement, not incomplete Layer 1 functionality and not a prerequisite for final Layer 1 closure, IC-02, Slice 2A or any later Layer 2 stage. The accepted Channel Information implementation is unchanged. Cursor A 404, the legacy cross-recording picker limitation (future 2B assessment), consolidated NF follow-up UAT, unpublished/concurrent work and bridge retirement at the appropriate 2G acceptance remain independently governed as recorded in N. None is silently fixed or declared complete.

Closure verified all three final UAT SHA-256 fingerprints before adding this acceptance record, reviewed the exact three-path inventory, confirmed the production frontend/backend match accepted 1F-A and ran whitespace/scope checks. Temporary evidence, screenshots, runtime files, dependencies and logs are excluded. The dedicated local commit becomes the formally accepted Layer 1 rollback checkpoint; its full SHA and three-file inventory are recorded in IC-02 and the subsequent authorized handoff, avoiding self-reference. A clean working tree is required before the read-only IC-02 assessment. No push or integration authorized.

# Calculated Channels - Slice 1F-A Vertical Card Resizing

2026-12-01. Owner authorization: Slice 1E UAT PASSED; close locally, implement vertical allocation, verify, prepare local UAT and stop.

## A. Slice 1E closure

Accepted rollback checkpoint: `6170a9d6f7d8863a9af130e0ca1119a3ee0096cd`. Dedicated local commit, exactly these 15 paths (no runtime/evidence/dependencies):

- `browser-tests/calculated-channels-ic01.spec.js`
- `browser-tests/calculated-channels-information-authority.spec.js`
- `browser-tests/calculated-channels-information.spec.js`
- `browser-tests/calculated-channels-layout.spec.js`
- `browser-tests/calculated-channels-navigator.spec.js`
- `browser-tests/calculated-channels-operations.spec.js`
- `browser-tests/calculated-channels-waveform-context.spec.js`
- `browser-tests/calculated-channels-waveform-performance.spec.js`
- `browser-tests/calculated-channels-waveform-visual.spec.js`
- `browser-tests/calculated-channels-waveform.spec.js`
- `browser-tests/support/slice1e_demo.cjs`
- `docs/project-memory/CALCULATED_CHANNELS_UI_SLICE_1E.md`
- `frontend/calculated-channels-shell.css`
- `frontend/calculated-channels-waveform.js`
- `frontend/index.html`

The owner acceptance is recorded in Slice 1E report Q. Its original failures, corrections, metadata-height limitation and unresolved calculated-only Cursor A 404 remain preserved. Provisional presentation is accepted for that checkpoint.

## B. Branch and baseline

`integration/calculated-channels-ic01`, isolated worktree `<repo>\.local-data\calculated-channels-ic01`. Slice 1E above is the implementation baseline. Accepted 1D `eeb765b3b9784b6229b484ef267441894b4526eb`, 1C `cde88a6646fe7a4e6508a23eb7e1dd664dbc2f92`, IC-01 `76d94d75093ed05393cacbffdbbab35d741c5451` preserved. Read-only origin fetch confirmed main `f120f9bc40c7a2a84b4b21f30df27d97cf61f285`; no newer-main/unpublished work integrated.

## C. Status

Vertical allocation, independent metadata scrolling, pointer/keyboard interaction, lifecycle retention and focused verification are implemented. Focused and relevant accepted regressions are complete; local owner UAT is ready. All eight Slice 1F-A paths remain unstaged/uncommitted pending owner UAT. No subsequent slice commenced.

## D. Architecture

Extend the existing presentation-only layout IIFE, one layout ResizeObserver and existing reset/visibility subscriptions. No additional application authority. Horizontal and vertical pointer drags are mutually exclusive. The right column grid uses the existing 10px gap as an absolute separator hit area. Pointer moves coalesce through animation frames; pointer capture and cancellation match horizontal resizing. Up/Down changes Information by 10px; Home/End reaches its permitted bounds. The focusable horizontal separator controls both cards, exposes current/min/max pixel values and descriptive value text, uses row-resize/touch-action:none, and releases capture on pointer completion/cancel/loss, Escape or leaving the foundation. Cancellation retains the last applied allocation and drops pending work, matching horizontal behavior.

## E. Allocation and constraints

Provisional default: 40% Information / 60% Waveform after subtracting the 10px gap. Information minimum is computed from existing card padding/borders/heading/margin plus five metadata line heights and four existing table row gaps. Waveform minimum retains the accepted 260px card basis. Maximum Information = available height minus gap minus waveform minimum. Preferred ratio is retained while effective allocation clamps to available space, restoring it on enlargement. In insufficient height or stacked width, use existing 200px compact-card and 260px waveform heights with scrolling; hide separator. These are UAT presentation choices, not engineering rules.

Measured with current Recording Details styles (both themes, 100% zoom):

| Viewport | Available right column | Default Information / Waveform | Information min-max | Smallest waveform plot |
|---|---:|---:|---:|---:|
| 1440 x 1000 | 899.92px | 356 / 533.92px | 157-630px | 181.14px |
| 1280 x 800 | 699.92px | 276 / 413.92px | 157-430px | 181.14px |

The existing card chrome is approximately 53.4px (24px vertical padding, 2px borders, 17.4px heading, 10px heading margin). Five 17.4px lines and four 4px table gaps produce a rounded 157px Information minimum, leaving useful metadata rather than only its heading. The accepted 260px Waveform basis leaves approximately 181px of plot for a single-line caption; fractional browser geometry makes the measured card 259.92px. The maximum is dynamic, not a fixed 430/630 rule. A width below the existing three-column threshold or height below the combined minima plus gap hides the separator and enables scrolling. At the tested 450px viewport height, cards are 200/260px; at 640px width, the accepted stacked page scrolls. Neither fallback overwrites the preferred ratio.

40/60 keeps a substantial chart immediately visible while allowing approximately 223px/303px of metadata body at the supported sizes. Six-input metadata exceeds that body (639px/452px), so it scrolls without moving the chart outside the workspace. This supports using the owner-proposed starting ratio for UAT; no competing numerical default is proposed.

## F. Metadata scrolling

Heading is fixed within the card; only existing metadata body scrolls. All fields/formulas/provenance/warnings remain unchanged and accessible. Focusable labelled region uses existing scrollbar styling. Tests scroll to the end, verify the heading rectangle is unchanged and the entire metadata HTML remains identical, then switch simple/complex results without changing allocation. Information data authority and renderer are byte-identical to accepted Slice 1E; no field inventory, formula, input ordering, warning or qualification changes.

## G. Chart resources

Accepted waveform implementation unchanged. Its plot ResizeObserver performs dimension-only relayout. No fetch, preparation, conversion or chart recreation added by layout. The resource probe verifies retained chart DOM and Plotly layout UID, the exact same X/Y array objects and serialized timestamps/values after repeated resizing. Existing request races, unavailable PU, historical saved results and timing-refusal/restoration are covered by accepted regressions.

## H. Combined resizing

Horizontal and vertical interaction share controller/reset/visibility lifecycle; mutually exclusive pointer drags. Selection/search/sort/filter/operation/theme/page/legacy navigation retain preference. Start New Workspace resets 260px and 40%. No permanent persistence. Focused tests verify both axes independently and interleaved, unchanged left/middle heights and Operations width, no overlap/horizontal overflow, clamp/restore through viewport changes, legacy/page retention and genuine workspace reset. Preference is one document-lifetime ratio, not per-channel state; no localStorage/database/cross-session preference is introduced.

## I. Visual consistency

Use existing Recording Details card chrome/typography and horizontal separator treatment. No shared/global style changes. Current computed-style parity covers panel/section headings, searches, navigator/operation rows, metadata labels/values, card padding/borders/radii/colours, buttons and hover/focus states, outer padding/gaps and scrollbar tokens. Actual section heading is 12px/600/17.4px with 10px bottom margin; cards retain 12px 14px padding, 1px borders and 12px radii. Operations remains category 600 / name 400. The separator reuses the horizontal handle's 10px hit area, 2px accent stroke and inset 2px focus outline with axes exchanged. Its idle line stays discreet; hover/active/focus shows the existing accent. No new fonts, text sizes, theme tokens or shared classes are changed.

Gallery: `.local-data/slice1fa-evidence/index.html`. Twelve current allocation screenshots cover default/metadata-focused/waveform-focused states at both sizes/themes; four matching Recording Details references and computed CSS/geometry JSON are alongside them. All four default reference pairs were visually reviewed directly. Focused-state screenshots demonstrate fixed headings and chart visibility at the limits. Existing Waveform Analysis comparison screenshots are refreshed by accepted 1E visual tests.

Intentional layout differences: constrained right-card rows, metadata-body scrolling/focusable region and a vertical allocation separator. These directly implement the authorized enhancement. Card chrome, typography, field presentation, controls and plotting conventions retain existing authorities. Screenshots are ignored local evidence, excluded from both commits.

## J. Performance

Representative real API-created results: 2,000-point reverse-polarity result; 120,001-sample large result displayed as the existing 4,000-point reduced response, retaining its -999 engineering-unit spike. Eight 16-move vertical drags interleaved with eight horizontal changes for each result (128 vertical commits and 136 dimension updates per result):

| Result | Layout commit median / p95 / max | Chart dimensions median / p95 / max |
|---|---|---|
| Small | 0.1 / 0.2 / 0.4ms | 20.4 / 40.6 / 50.4ms |
| Large | 0.1 / 0.2 / 0.4ms | 24.3 / 41.5 / 53.4ms |

Both: **0 API requests, 0 calculation requests, 0 display preparation calls, 0 catalogue scans, 0 metadata DOM mutations, 0 Plotly.react/new-chart calls and 0 purges** during the measured interactions. Metadata activity is measured as child/subtree/character-data mutations, not private renderer function invocation counts; source review confirms the resizer has no metadata renderer calls. Chart instance, arrays and values retained. `ww.displayed` remains empty. Eight shared catalogue subscribers remain eight.

Layout listeners remain 12 total (six existing horizontal, six new vertical), installed once. Runtime instrumentation confirms one existing layout ResizeObserver now watches root/right/heading, and one unchanged waveform ResizeObserver watches the plot; target/instance counts do not grow. The existing layout visibility MutationObserver still watches page/root, and the existing catalogue reset subscription is reused (source review); no new MutationObserver/subscription is introduced by this slice.

The latest `ww-cc-layout:vertical` measure complements the accepted waveform measures; combined retained measure count stays at five, while the test-only PerformanceObserver collects individual timings. `performance.json` contains raw samples/resource snapshots. Measurements are local Windows Chromium under concurrent test load, not a universal latency guarantee or heap/leak proof. Dimension-update timing includes the existing Plotly promise and can exceed a 16ms frame; no speculative rendering optimization is introduced.

## K. Files

Exactly eight unstaged/uncommitted paths:

- `frontend/calculated-channels-layout.js`: extend existing controller, ratio/clamps, pointer/keyboard and lifecycle.
- `frontend/calculated-channels-shell.css`: scoped grid, scrolling, separator and fallback.
- `frontend/index.html`: right/card IDs, separator and labelled focusable metadata region only.
- `browser-tests/calculated-channels-vertical-resize.spec.js`: four theme/viewport cases plus capture lifecycle.
- `browser-tests/calculated-channels-vertical-performance.spec.js`: actual small/large results and resource probe.
- `browser-tests/calculated-channels-shell.spec.js`: move the accepted scroll assertion from the right column to its newly authorized metadata body; add fixed-heading assertion.
- `browser-tests/calculated-channels-operations.spec.js`: settle initial synchronization before the operation-only zero-request performance probe; all assertions retained.
- `docs/project-memory/CALCULATED_CHANNELS_UI_SLICE_1F_A.md`: this A-P report.

## L. Protection

Scope checks pass against `6170a9d6f7d8863a9af130e0ca1119a3ee0096cd`: backend tree remains `5a1a23393b4fd1d760c99c3f6e408ec4811ad84a`, byte-identical to pinned main. Saved-waveform, metadata, navigator, Operations, shared theme/config, deployment and prior acceptance reports are unchanged. Every inline JavaScript block and inline global CSS block in index.html is identical to Slice 1E; reconstructing only the four permitted right-column markup changes reproduces the accepted HTML exactly. Existing scoped CSS is preserved as a prefix; additions affect this workspace only. Original feature worktree remains clean at `aabcf66c3f165add50d0d50af8617b3a2cbf7a10`.

Ignored `.local-data/slice1fa_protection.py` verifies this inventory and writes `.local-data/slice1fa-evidence/candidate.json` with file SHA-256s, branch/HEAD/index and protection results. No shared project-memory, backend test or numerical expectation changes. No push, merge, rebase, newer-main/unpublished integration or deployment.

## M. Verification

Results are from separate runs, with no retries/skips introduced by the new browser cases and no numerical tolerance changes:

| Verification | Actual result | Local evidence |
|---|---|---|
| Initial four matrix cases and capture lifecycle | 5 passed, 59.3s | `slice1fa-focused-r1.log` |
| Added small/large resource probe, first complete six-case run | 5 passed / 1 failed, 2.0min | `slice1fa-focused-final.log` (historical filename; superseded by r3) |
| Final focused six cases after fixture correction and computed separator comparison | **6 passed**, 1.8min | `slice1fa-focused-r3.log` |
| Final allocation/lifecycle matrix with explicit filter-hide retention assertion | **5 passed**, 57.4s | `slice1fa-matrix-final.log` |
| Accepted 1A-1E functional/geometry/styles/waveform/context suite | 49 passed / 1 failed, 5.9min | `slice1fa-regression.log` |
| Final affected Operations suite after startup settlement | **8 passed**, 54.4s | `slice1fa-operations-final.log` |
| Existing engineering/presentation/NF/IC-01/Recording Info + accepted navigator/Operations/NF visual suites | **148 passed**, 9.0min | `slice1fa-compatibility.log` |
| All 71 frontend static guard files | 2,255 passed / 38 skipped / 5 fixture setup errors / **0 assertion failures**, 463.637s | `slice1fa-static.log`, XML |
| Affected protection-side file with writable worktree-local temporary storage | **61 passed**, 66.354s | `slice1fa-static-rerun.log`, XML |
| Node syntax of modified/new scripts; Git unstaged/staged whitespace; scope and empty-index checks | Passed | `slice1fa-evidence/candidate.json` and final shell checks |

**Distinct completed coverage: 204 browser scenarios (6 new + 50 accepted UI/waveform + 148 compatibility), and 2,260 static passes with 38 existing skips.** Reruns are not added to those totals. The initial broad commands were not uninterrupted all-pass runs; their affected suites were rerun to passing results as recorded above.

Failures and corrections:

- The first large-resource fixture expected the -999 engineering-unit spike while leaving the ordinary default PU display active, yielding -15.730170516011894. All resize resource assertions had passed before that final peak assertion. The test now explicitly selects engineering mode like the accepted 1E large-fixture test; the unchanged exact -999 peak assertion passes. No production unit semantics or response policy changed.
- The accepted Operations performance test began before its initial background synchronization chain completed. The recorded unexpected GET was `/synchronization/time-groups`, not a calculation/waveform/resize request. Setup now waits for ordinary initial network idle before installing its operation-only probe. Zero-request, zero-scan and zero-mutation assertions are retained; all eight Operations cases pass.
- Five static fixture setups could not create the default Windows pytest temp root (`PermissionError: [WinError 5] ... AppData/Local/Temp/pytest-of-<user>`). Rerunning the complete affected 61-case file with `--basetemp=.local-data/slice1fa-pytest-temp` resolves all five without code/test assertion changes. The aggregate is derived from the two XML reports.

The 38 existing static skips require POSIX `sh`, unavailable on this Windows runtime. Existing FastAPI/Starlette/relay-regex warnings and Node colour-environment warnings remain disclosed; dependencies/configuration are unchanged. Git emits existing user-ignore-file access warnings and occasional CRLF notices, without whitespace failures. The full backend/release suite, cross-browser/OS qualification and owner-recording benchmarks were not run; relevant existing browser numerical and static engineering contracts were exercised, and backend code is unchanged.

Reproduce the browser runs with the existing Playwright config plus ignored task configs that set `webServer=[]` and separate result directories, `PW_BACKEND_PORT=31542`, `PW_FRONTEND_PORT=31543`, the worktree venv as `PW_PYTHON`, and worktree-local storage. The 148-case run additionally used the owned default-off 31544/31545 pair for IC-01 gate checks; that pair is stopped after verification. The primary 31542/31543 runtime remains healthy with its previously authorized NF/BEN flags enabled. All test contexts delete only their own workspaces.

## N. Local UAT

http://127.0.0.1:31543/index.html (owned backend 31542). Existing authorized local NF/BEN test flags retained. Final health and frontend config checks return HTTP 200, development/local, API pointing to 31542. The default-off verification pair is stopped. Reload assets. Review the gallery above, then exercise the live page:

1. Reload; select a saved simple channel and a six-input power channel. Confirm both right cards fit and the default 40/60 allocation is useful.
2. Hover the gap, drag upward/downward and to both limits. Left/middle card heights, widths and selected channel stay fixed. Review both axes when the navigator is also widened.
3. Focus the separator with Tab; Up/Down adjusts by 10px, Home/End reaches bounds, Escape releases dragging. Review hover/active/focus feedback in both themes.
4. Scroll the metadata body to every field and input. Its heading stays visible; chart stays in its own card. Decide whether the 157px Information and 260px Waveform minima are appropriate.
5. Switch simple/complex channels, search/sort/filter, select operations, toggle theme, visit Recording Details and the legacy bridge, then return. Allocation should persist.
6. Shrink/enlarge the browser and test a genuinely small workspace; preference returns after clamping/fallback. Start New Workspace restores 40/60 and 260px navigator width.
7. Confirm saved trace values, time labels, colours, units and historical/timing warnings remain consistent. Resizing has no loader/retrieval/recalculation.
8. Review both 1440 x 1000 and 1280 x 800 at 100% zoom, Light and Dark. Record owner GO/HOLD for Slice 1F-A only.

Optional populated synthetic browser uses the accepted fixture helper unchanged:

```powershell
cd <repo>\.local-data\calculated-channels-ic01
node browser-tests/support/slice1e_demo.cjs
```

That separate browser creates 16 API-saved results covering all 14 operations, then deletes only its own workspace when closed. The helper retains its Slice 1E name; it loads the current 1F-A frontend. No owner workspace is reset by test setup.

## O. Limitations

Default 40/60 ratio, 157px computed Information minimum, retained 260px waveform minimum, 10px keyboard increments and 200/260px fallback remain provisional owner-UAT presentation choices. Very long captions may reduce plot height within the retained minimum; no caption/data policy changes are included. Layout preference is per document and resets on reload or genuine workspace reset, as with the horizontal controller. The accepted one-response/display-reduction overview limitations remain unchanged. Metadata redundancy remains visible and is not solved by scrolling; all fields are preserved. The accepted calculated-only Cursor A 404 remains unresolved and separately governed. Metadata redundancy/field inventory/progressive disclosure, Cursor A repair, final Layer 1 acceptance, Layer 2, bridge retirement, newer-main/unpublished work remain deferred.

## P. Recommendation

**GO for local Slice 1F-A owner UAT. HOLD commit/staging until explicit owner acceptance.** All eight 1F-A paths remain uncommitted and unstaged; HEAD remains the accepted Slice 1E checkpoint. No 1F-B/C, Layer 2, metadata redundancy/field changes, Cursor A repair, bridge retirement, newer-main/unpublished integration, push, rebase, merge or deployment. Local UAT preparation is complete; stop here.

## Q. Owner acceptance and local closure - 2026-12-01

**OWNER SLICE 1F-A UAT RESULT: PASSED.** The owner accepts vertical dragging and keyboard resizing, the current 40:60 default, dynamic bounds (approximately 157px Information minimum with current styling and retained 260px Waveform basis), fixed Information heading/independent metadata scrolling, combined axes, preference retention/reset lifecycle and saved-waveform integrity. The preceding provisional/pending-UAT wording remains the historical handoff record; this acceptance supersedes it for the current implementation. Performance evidence, failures, corrections and regression results above are retained.

**Slice 1F-B is DEFERRED BY OWNER, not completed or cancelled.** Metadata redundancy remains a valid observation and does not block Layer 1 acceptance; no fields may be removed, consolidated, reorganized or progressively disclosed in Slice 1F-C. Proceed directly to integrated verification. Cursor A repair, NF follow-up UAT, bridge retirement and concurrent engineering work remain separately governed.

Closure reviewed all eight reported paths and verified their SHA-256s against the final UAT candidate before adding this acceptance record. Index was empty; protected backend tree remains `5a1a23393b4fd1d760c99c3f6e408ec4811ad84a`; shared engineering/metadata/waveform implementations and prior checkpoints remain unchanged. A dedicated local commit includes only the eight source/test/report paths. Its full SHA and committed inventory are recorded in the Slice 1F-C report, avoiding self-reference. Temporary evidence, screenshots, runtime files, logs and dependencies are excluded. No push is authorized.

The staged whitespace check found one extra blank line at EOF in the new vertical-resize test (not examined by the earlier unstaged-only check while that file was untracked). Only that trailing blank line was removed before closure; no test logic or production payload changed. The staged check then passed.

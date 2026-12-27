# Calculated Channels UI redesign — Slice 1B

Local implementation report, completed 29 November 2026 (implementation and verification began 28 November). **OWNER UAT RESULT: PASSED — Cosmetic and Functional. Slice 1B is accepted; the owner authorizes its dedicated local closure commit.** Section R records closure and supersedes the earlier pending-UAT/commit stop points retained below as history. The owner's design clarification in Q governs all subsequent sub-slices. No push, merge, rebase, deployment, Slice 1C, final inspection functionality or Layer 2 work. This implementation remains on its approved starting baseline; IC-01 is a separately authorized read-only integration assessment after the closure commit.

## A. Accepted Slice 1A checkpoint

The owner explicitly accepted every Slice 1A local UAT checklist item, including the supplementary Recording Details consistency changes. Closure is recorded in [the Slice 1A report](CALCULATED_CHANNELS_UI_SLICE_1A.md).

Dedicated local commit: **`b6a716825cce98979ed0317a2c3c184539455a3c`**

`feat(calculated-channels): establish Layer 1 workspace foundation (Slice 1A)`

The commit contains only the 17 reviewed Slice 1A files. Diff/whitespace checks passed; ignored runtime/dependencies/evidence were excluded. This is the accepted rollback checkpoint for reviewing Slice 1B. No automatic rollback or discard has been performed.

## B. Implementation status and engineering task

The left navigator now supports finding and selecting existing calculated channels by recording, quantity, name and operation. The required inputs already exist in shared metadata; users need only search/filter/sort, expand groups and select a channel. No engineering property or value is requested or invented.

Normal workflow: open Calculated Channels, browse recording groups, optionally narrow the list, select one channel. Exceptions: empty catalogue, no matches, missing/malformed/cyclic provenance, selected item hidden or removed. Each has a defined presentation without changing channel validity. Existing tools remain the route to creation/management. Middle/right structure and the accepted shell remain intact; Q records the authorized right-placeholder wording update. The list intentionally contains calculated channels only; an empty list after uploading a recording is expected until a calculated channel is created.

## C. Branch, worktree and baseline

- Branch: `feature/calculated-channels-ui-redesign`.
- Worktree: `<repo>\.local-data\calculated-channels-ui`.
- Approved starting baseline: `885bf8df18578425de5bbb041c9b376bd4464b30`. HEAD remains the accepted Slice 1A checkpoint above. Earlier fetches during implementation still showed that baseline.
- **Final fetch on 29 November:** `origin/main` is now **`f120f9bc40c7a2a84b4b21f30df27d97cf61f285`**, with NF PR #15 and its UI refinement PR #16 merged separately. The worktree is **1 commit ahead / 60 behind** that remote main. Local changes are preserved; no reset, stash, checkout, rebase or integration was attempted. Test/style evidence below applies to the approved isolated baseline, not the newer main.
- The worktree was clean immediately after the authorized Slice 1A commit. Only Slice 1B files below are subsequently changed.
- Original checkout and other agents' branches/worktrees were preserved. No synchronization, copied changes, push or deployment.

Consulted the owner authorization, original approved plan/mockup, prior Slice 0 assessment, accepted Slice 1A report, project-memory README/current state/handoff and applicable DEC-047/070, 117/118, 214/218; architecture, product direction and existing PU authority remain binding. The mockup supplies interaction/layout guidance; Recording Details governs styling.

## D. Files and shared functions

| File | Change |
|---|---|
| `frontend/index.html` | Replace only the left placeholder body with navigation controls/list; load the new script. |
| `frontend/calculated-channels-shell.css` | Scoped navigator structural rules; preserve accepted shell proportions and existing global rules. |
| `frontend/calculated-channels-navigator.js` | Derived provenance projection, keyed navigation DOM, search/filter/sort, single selection, catalogue/visibility subscriptions. |
| `browser-tests/support/calculated_channels_navigator.js` | Synthetic recording imports and real API-created calculations; separately labelled malformed/performance projection fixtures. |
| `browser-tests/calculated-channels-navigator.spec.js` | Grouping, search/filter/sort, selection, rename, removal, lifecycle and performance checks. |
| `browser-tests/calculated-channels-navigator-visual.spec.js` | Four theme/viewport computed-style comparisons, screenshots, scrolling, long names and real L-L subscript rendering. |
| `browser-tests/calculated-channels-shell.spec.js` | Existing geometry cases now assert the two owner-approved right-section headings; no engineering assertion changed. |
| `scripts/local/calculated_channels_navigator_uat.cjs` | Optional isolated interactive demo; cleans only its own synthetic workspace when closed. |
| This report | Feature-specific implementation and UAT record. |

No existing shared application function was edited. Consumers: `wwSignalCatalogueList/Subscribe`, `wwChannelKey`, `recordingDisplayName`, `wwCalculatedChannelDisplayText/NameHtml` (which use the shared display-name/notation authority), `WW_CC_OPERATIONS` and shared source metadata. Existing catalogue publishers/writers and rename/management/calculation functions remain unchanged.

Public presentation contract: read `window.wwCcNavigator.selectedId`; listen for bubbling `ww-cc-selection-change` on `#wwCcNavigatorList` (detail `{ calculatedChannelId }`, nullable). It carries identity only, never copied engineering metadata. No right-panel consumer is implemented in this slice.

## E. Navigator styling and consistency

Left width remains **260px**, middle **280px**, at both required desktop sizes. The accepted lower-width fallbacks remain unchanged. Controls stay above the independently scrolling list; the legacy-tools footer stays fixed below it. No fourth panel or additional right section.

Reused Recording Details classes directly: panel/header/title, toolbar/rows, search, sort/label, filters, recording list/rows/header/name/meta, group row/name, and Cancel buttons. Shared theme tokens determine colours, borders, radius, hover, selected and focus states. No global CSS, Recording Details markup or styles were changed.

Measured in Chromium at 100% zoom, DPR 1, both themes, 1440×1000 and 1280×800:

| Surface | Computed convention |
|---|---|
| Panel title | 13.6px, weight 600, same application font and 19.72px line height |
| Search | 11.2px, padding 8px 10px, height 30px |
| Sort | 11.52px, padding 4px 6px, height 24px |
| Filters | 10.4px, padding 4px 8px, height 21px; same Recording Details pill radius |
| Channel name | 12px, weight 600, line height 17.39px |
| Quantity and unit | 10.4px, weight 400, line height 15.08px |
| Channel row | Padding 8px 12px, 2px gap; approximately 50–51px tall with the two real text lines |
| Recording header | Existing group-row padding 7px 12px and 6px gap; existing group-name typography |
| Selection/focus | Shared accent outline and surface tint; rendered keyboard focus is checked explicitly |

Computed equality checks cover font family/size/weight/line height, margins, padding, gaps, radius, borders, colours, scrollbar appearance and control/list states where the surfaces correspond. The existing shell comparison additionally covers right-card headings, metadata label/value reference, neutral cards and bridge action buttons. Actual rendered L-L symbols pass `expectTrueSubscripts()`; source/custom names remain untouched.

Intentional scoped differences:

1. Recording headers are sticky and opaque using `var(--panel)` so scrolling rows do not show through. Recording Details' non-sticky group rows have a transparent background over that panel. Hover colours match.
2. Header keyboard focus uses the recording-row inset outline (`-2px`) so it stays inside the scroll edge. Recording Details' padded group list uses `0px`; outline colour/width/style match.
3. Five filters wrap using their existing dimensions at 260px. No font/padding reduction or panel widening was introduced. Counts use compact `matched / total` text, with full wording in the accessible label/title, allowing count and Expand/Collapse controls to share a row.

## F. Recording groups and provenance

The only source of calculated definitions is the shared signal catalogue. The projection keeps references to its metadata rather than creating a registry or copying engineering fields. Group keys are `recording:<stable source ID>`, `multiple` and `unresolved`. Recording labels come from `recordingDisplayName(ww.sourceChannelsData.get(id).source)`.

Traversal follows structured `inputs` ChannelRefs: source identity plus canonical channel name, or calculated-channel ID. Those definitions are the existing dependency authority. `dependency_ids` is not treated as a competing graph; neither a display name, `reference_source_id` nor first input determines provenance. Original analogue leaves must exist in the shared inventory. Source IDs are deduplicated.

An iterative memoized postorder traversal resolves chains without recursive stack exhaustion. A complete leaf set of one recording uses that recording; more than one uses Multiple Sources. Missing calculated dependency, missing recording/raw channel, malformed reference, cycle or empty input list makes the view incomplete. **Unresolved Sources takes precedence over a partially known single/multiple source set.** The calculation remains discoverable, unmodified and subject to existing backend validity/validation. This is a browsing property, not an eligibility or engineering verdict.

Groups are single-level, independently expandable and sticky. Identically named recordings retain separate identities. Empty groups disappear. Counts show matching/total within each group where narrowed. Group headers never select channels or invoke calculations.

## G. Search, sorting and filtering

Case-insensitive partial matching, whitespace-separated AND terms, across current display name, canonical/stored name, recording labels for all known original leaves, backend physical quantity, stored unit and existing operation label. No expression, name parsing or unit-based engineering inference.

Searching auto-expands matching groups. Temporary search expansion is separate from pre-search expansion; group buttons/Expand All/Collapse All remain usable during search without changing that saved state. Clearing restores it. Empty groups hide, matching/total counts update, and no matches has a compact message.

Name A–Z is default; Z–A reverses name ordering inside each group. Stable ID breaks equal-name ties in both directions. Sorting never mutates catalogue order. All/Voltage/Current/Power/Other use backend broad `engineering_type` and supported power `display_axis_quantity` metadata. Rows show `display_axis_quantity` (or the available broad type), including Active/Reactive/Apparent Power, and exact `calc.unit`; no conversion or new engineering classification.

## H. Selection and rename

Selection starts empty and uses one stable calculated ID. Click, Enter or Space selects; arrow keys move row focus. Selection only changes row attributes and publishes the ID. It does not open tools, choose an operation, change visibility, fetch samples or send calculations. Collapsing/searching/filtering/sorting can hide the selection without replacing it. Actual removal clears it safely.

Existing Waveform Analysis rename remains the sole naming mechanism. Shared presentation events update labels, searching and ordering while retaining ID selection; canonical names remain searchable. Original-channel aliases never rewrite ChannelRefs. Raw metadata update events refresh recording labels while retaining their stable group keys/expansion. Legacy bridge navigation preserves search, filter, sort, expansion, scroll and selection.

## I. Catalogue lifecycle and performance

One catalogue subscription per document, no polling. Added/updated/removed/reset events invalidate the derived provenance projection. Multiple synchronous events coalesce in one microtask. Search/filter/sort and presentation changes reuse it: no catalogue scan or provenance traversal. Keyed row/group DOM is reused; selecting touches only old/new selection attributes. Removed nodes/caches are pruned.

Reset clears selection, search, filter, sort, expansion and cached nodes. Existing Start New Workspace emits that reset. Plain Clear Waveforms is display-only and keeps calculated definitions; a bounded observer of this page's own `hidden` attribute refreshes presentation on entry, matching the existing router's legacy re-render behaviour. This also reflects aliases cleared by Clear Waveforms without modifying shared lifecycle functions. No other page's DOM is read.

Performance fixture: two synthetic 401-sample recordings; 12 real API-created calculations. Large-list fixture adds 500 explicitly synthetic metadata-only projected definitions in a chain (512 rows total), never posted as valid engineering results. Timings are local browser measurements, not server calculation or large-waveform performance claims. Existing waveform calculations/renderers are unchanged.

Measurements and raw repetitions: `.local-data/slice1b-performance.json`. Final run on this Windows machine, Chromium, two browser workers:

| Measurement | Repetitions | Median | Maximum |
|---|---:|---:|---:|
| 12-channel synchronous input/render | 12 | 3.30ms | 5.30ms |
| 512-row synchronous input/render | 12 | 26.65ms | 74.80ms |
| Large-list search, Playwright action + assertion included | 7 | 48.20ms | 61.88ms |
| Large-list clear, Playwright action + assertion included | 7 | 92.67ms | 107.03ms |

The larger synchronous loop alternates the 114 matching rows and all 512 rows; the small loop alternates RMS matches and all 12. These are repeated local observations, not an improvement claim or invented acceptance threshold. No virtualization is introduced: the measured list remains practical. A test confirms one navigator catalogue scan for the coalesced large addition, and zero further scans for repeated searching, clearing and alias changes. Existing consumers' independent scans are excluded from that navigator-specific count. Listener count stays stable (four shared catalogue consumers in this application instance).

## J. Existing management functionality

The accepted shell bridge JS, legacy manager/builder/preview markup and all existing inline application JavaScript remain unchanged. Existing creation, 14 operation identities, dependency-protected Delete, L-L batch actions, Current PU configuration, waveform visibility and saved preview remain reachable. No general Edit, new rename control or replacement editor is introduced. The navigator has no visibility/edit/delete/formula/plot controls.

## K. Engineering protection

Against accepted Slice 1A: no changes under `backend/`, shared `frontend/theme.css`, `theme.js`, `config.js`, deployment workflows or Compose files. All existing inline CSS/JS blocks are identical after Git working-copy newline normalization. Middle/right foundation and legacy markup/bridge are preserved. No numerical expected values or existing engineering assertions were edited in Slice 1B.

Calculations, physical samples, APIs/schemas, CT/VT, measurement references, nominal values/frequency, measurement groups, PU, NF, RMS/phasors/power, dependency semantics, validation and time/t0 remain owned by existing code. The navigator never calls fetch or a calculation/waveform service. Passive browsing tests observed no API requests and unchanged waveform visibility/definitions/operation selection. No engineering-service or API change was necessary.

## L. Concurrent development

Read-only checks initially found NF integration at `c5ebe6d` and the NF-3F/G/H branch advancing from `113fd5e` through `550a808` and `cf21725`. That lineage includes central nominal-frequency power/cross-signal oscillation changes, `194d8ba` retiring silent power/sliding-phasor defaults, and `5a2d3e0` for DEV-only NF activation. At final recheck the branch is `27f8743` and **main has advanced to `f120f9b`**, merging NF in PR #15 (`e8000bc`) and a Recording Details NF explanatory-paragraph refinement in PR #16. RMS R0/R1A are included in the newer integration lineage; the separate R0 branch still points to `9f45913`.

Read the fetched main's current CURRENT_STATE/HANDOFF, DEC-217 amendments and deferred NF follow-up record. The current project record says NF owner UAT is **PASS WITH CONDITIONS**, with the consolidated consumer follow-up deferred until after RMS Waveform Toggle. This is an outstanding owner verification item, not a confirmed engineering defect. No NF engineering assessment, mathematical-engine or frequency-selection change is made here; no new acceptance claim replaces those conditions.

Observed contract change: calculated-channel output adds `frequency_staleness`; structured inputs, stable IDs and the existing axis quantity/unit fields remain present. New main also updates existing builder/manager presentation and nominal-frequency behaviour. These changes are deliberately **not integrated into this worktree or local runtime**. No deployment was performed or independently checked by this session; deployment statements above describe the fetched project record.

Potential integration overlap: the shared `frontend/index.html`, catalogue/definition events, calculated-channel API metadata, and related browser tests. The newer NF/RMS contracts, staleness presentation and Recording Details refinements must be preserved in any later authorized integration. No Claude worktree or branch was changed, copied, merged or rebased. No compatibility with the newer main, combined numerical acceptance or latest-main visual UAT is claimed from this isolated UI run. Integration and focused regression/style checks require separate owner authorization.

## M. Automated evidence

Newly executed, local only:

- **479 backend/static tests passed, 0 failed, 6 existing warnings**, 35.27s. Files: calculated channel domain/service/API/ROCOF/power/timing, frontend electrical notation/rich-label composition/catalogue/workspace reset/typography guards. Warnings: existing Starlette deprecations and relay regex future warnings.
- **121 existing browser regressions passed, 0 failed**, approximately 4 minutes: null handling, single/three-phase power, calculated presentation/preview/ROCOF/Current PU, workspace presentation propagation, L-L, signal catalogue, Recording Info. Existing engineering assertions unchanged.
- **20 final navigator/shell/visual tests passed, 0 failed, 0 skipped**, approximately 1.1 minutes, after the last code change. Six navigator tests, five new visual/notation tests and nine accepted shell tests. Includes both themes × both viewport sizes, actual keyboard focus, sticky scroll, long names, display-only Clear/page-entry refresh and real L-L subscript glyphs.
- Optional UAT launcher headless check with unresolved fixtures passed, including cleanup of its own demo workspace.

Commands (from worktree root; dependencies remain local/ignored):

```powershell
$env:PW_PYTHON=(Resolve-Path backend/.venv/Scripts/python.exe).Path.Replace('\','/')
$env:PW_BACKEND_PORT='31540'; $env:PW_FRONTEND_PORT='31541'
node browser-tests/node_modules/playwright/cli.js test --config .local-data/playwright.slice1a.config.cjs calculated-channels-navigator.spec.js calculated-channels-navigator-visual.spec.js calculated-channels-shell.spec.js --workers=2 --reporter=line
```

The local config reuses only this isolated running runtime. Backend command used `-m pytest -o addopts= -q -p no:cacheprovider --basetemp <unique worktree-local directory>` plus the eleven named files above. Full release regression/CI was not run; no release or deployment is being asserted. Historical Slice 0/1A counts are in their earlier record and are not added to these results.

Development iterations caught/corrected a native-button font/hover mismatch; test instrumentation initially counted other catalogue consumers, and a partial-search expectation overlooked matching substrings such as 0004. Sticky geometry accounts for inherited list padding and the actual large group's header. These were corrected; engineering assertions were not weakened. Final logs/evidence are separate from those intermediate attempts.

Final logs: `.local-data/slice1b-backend.log`, `slice1b-browser-regression.log`, `slice1b-final-verification.log`, `slice1b-demo-check.log`. Browser CLI also prints the existing NO_COLOR/FORCE_COLOR environment warning. The 121-test regression run preceded the final bounded page-entry presentation refresh; the final 20-test run verifies that addition, including legacy bridge and saved-preview style fixtures. No numerical or shared behaviour was subsequently changed. Syntax and `git diff --check` passed. All four final screenshot pairs and representative search/unresolved/long-name/notation states were inspected visually.

## N. Local owner UAT and screenshots

Application: **http://127.0.0.1:31541/index.html**; backend health: http://127.0.0.1:31540/health. At the 29 November resume the isolated services were no longer listening; the existing launcher restarted them successfully on the same approved code baseline. This is a fresh ephemeral runtime; synthetic examples can be recreated with the optional command below. Existing start/stop instructions are unchanged:

```powershell
cd <repo>\.local-data\calculated-channels-ui
.\backend\.venv\Scripts\python.exe scripts/local/calculated_channels_uat.py start
# After UAT, stop only this worktree's paired services:
.\backend\.venv\Scripts\python.exe scripts/local/calculated_channels_uat.py stop
```

Do not run start while it is already running; it deliberately refuses occupied ports. Backend data is ephemeral and stopping loses this local workspace.

Optional populated UAT browser, while the services above run:

```powershell
node scripts/local/calculated_channels_navigator_uat.cjs
# Separate presentation-only malformed/cyclic dependency demonstration:
node scripts/local/calculated_channels_navigator_uat.cjs --unresolved
```

This opens a separate Chromium context. Both recordings have the same authoritative station/display name, PULU TEST, with distinct IDs/files. Twelve real calculations include RMS chains, deduplicated and cross-recording provenance, Current/Frequency/Undefined and Active/Reactive/Apparent Power. They are synthetic test data, not owner recordings. Closing this optional browser deletes only its own demo workspace. The `--unresolved` additions are frontend-only corruption fixtures, not backend-valid definitions; reloading drops those additions. Ordinary browser profiles/workspaces are untouched. `--check --unresolved` exercises setup/cleanup headlessly.

Screenshots and computed JSON: `.local-data/slice1b-uat/`, with a local `index.html` gallery. Paired Recording Details/navigator images exist at both dimensions/themes. Additional images show search + descending sort + Voltage filter (including a chained Multiple Sources result), unresolved provenance, long-name ellipsis, a 512-row scroll, and true electrical subscripts. These are ignored local UAT evidence, excluded from commits. Use actual owner recordings in a normal browser for independent hands-on acceptance if desired.

Historical pre-closure checklist — cosmetic UAT was accepted and functional owner UAT was pending when this list was recorded. **The owner's subsequent Cosmetic and Functional PASS in R supersedes that pending status.** Individual historical checkboxes are retained rather than claiming a separately itemized owner test log:

- [x] Compare Recording Details and navigator at both sizes/themes, 100% zoom; confirm density, controls, focus and 260px width (owner cosmetic acceptance).
- [ ] Confirm same-named recordings stay separate; inspect single-recording chain, deduplication and Multiple Sources chain.
- [ ] Independently collapse groups; Expand/Collapse All; scroll while headers and controls stay usable.
- [ ] Search `PULU RMS Current`, canonical/display names and operation/unit terms; combine with each quantity filter and both sort directions.
- [ ] Clear search and confirm prior expansion returns; inspect matched/total counts and no-results state.
- [ ] Select with mouse/keyboard; hide via filter/collapse and restore; check legacy bridge return keeps state.
- [ ] Rename through Waveform Analysis and confirm navigator alias/order/search update while dependencies/selection stay stable.
- [ ] Inspect long-name tooltip and Unresolved Sources presentation (optional malformed-fixture demo).
- [ ] Verify existing creation, Delete safeguards, L-L actions, Current PU and saved preview still behave as expected.
- [ ] Start a genuinely new workspace and confirm navigator reset; confirm plain Clear Waveforms retains definitions and refreshes cleared aliases on return.

## O. Limitations and intentional boundaries

No known blocking functional issue on this accepted baseline. Cosmetic and functional owner UAT have passed (R). **Main advanced during the task; separate authorized integration and verification against `f120f9b` or its successor remain outstanding before this work can be treated as current-main/release-ready.** The owner authorizes IC-01 assessment only, not integration. Navigation state is in-memory for the current document; persistence across a browser reload is not added. Authoritative source metadata must be loaded for complete browsing provenance; otherwise the row stays Unresolved Sources rather than guessing. No new backend validity decision is made.

The dense layout deliberately retains existing control sizes, including wrapped filters. Sticky/background/focus differences are listed in E; cosmetic UAT is accepted. Channel Information and Calculated Waveform remain placeholders; Q supersedes the earlier Original Waveforms plan. Large-list synthetic projection measurements do not certify end-to-end waveform performance or future NF integration. No engineering policy change or additional engineering approval was needed to implement this slice.

## P. Next action and stop

Historical implementation stop point: functional UAT and a Slice 1B commit were previously pending. **The owner now accepts Cosmetic and Functional UAT and authorizes the local closure commit, followed by read-only IC-01 only (R).** No integration, push, merge, rebase, deployment, Slice 1C or later implementation is authorized. Shared CURRENT_STATE/HANDOFF/DECISIONS files have not been edited.

Final worktree scope including the design clarification: three modified files and six new files (nine total), all listed in D; nothing staged. Local dependencies, runtime state, test logs, sample storage, gallery/screenshots and performance JSON remain ignored. Original working copy and other worktrees remain untouched. Frontend/backend health checks succeed and the isolated runtime stays available for UAT.

## Q. Owner design clarification — 29 November 2026

[DECISION] Authority: the owner's "Calculated Channels — Owner Design Decision Clarification", following review of the complete Layer 1/Layer 2 workflow. This later instruction governs where the original supplied plan/mockup or earlier implementation reports differ. No new DEC number is invented and no shared master document or supplied Downloads file is rewritten.

### Retained navigator and acceptance

Retain the current Slice 1B calculated-channel-only navigator. Uploaded original channels are available for operation-specific input selection in Layer 2, not as rows in the Layer 1 list. Immediately after upload, a list with no calculated channels is expected when none have been created. Any earlier proposal/instruction for "Slice 1B Revision 1" or a unified original/calculated Layer 1 navigator is superseded. No such revision is implemented by this clarification; navigator data, filtering, grouping and selection code are unchanged.

At this clarification the owner confirmed **cosmetic UAT accepted** while functional owner UAT and the commit were pending. The subsequent full Cosmetic and Functional acceptance/closure authorization in R supersedes that status. Neither instruction authorizes integration or Slice 1C/1D/1E implementation.

### Amended Layer 1 right-panel contract — future implementation

Retain exactly two sections, **Channel Information** followed by **Calculated Waveform**:

- **Channel Information (Slice 1D):** authoritative metadata of the selected calculated channel, including applicable engineering properties, its saved calculation definition, parameters, formula and input provenance. Preserve the agreed compact responsive metadata layout and existing authorities; do not fabricate unavailable fields.
- **Calculated Waveform (Slice 1E):** inspect the actual existing saved waveform of that selected calculated channel. Do not show contributing original input waveforms here. Retrieve the saved result through authoritative existing APIs/rendering services; selection must never trigger recalculation. Preserve frequency, timing and engineering validity/staleness semantics: historical or stale results must not be silently shown as current valid results.
- Waveform Analysis remains the reference for colours, labels, time references, engineering units and visual conventions. This is read-only inspection, without zoom, pan, cursors, annotations or analysis toolbar. No new backend capability or engineering calculation change is authorized. Assessment of saved-waveform retrieval/rendering reuse belongs to Slice 1E, not this clarification.

Original-leaf traversal remains relevant to navigator recording grouping and input provenance; only the Layer 1 waveform-display requirement changes. This amendment does not remove provenance, deduplication, missing-source or dependency safeguards.

### Supersession map for the supplied master specification

Source: `<user-home>\Downloads\Calculated_Channels_Codex_Plan.md` (original file retained), plus the illustrative `Calculated_Channels_Mockup.html` and earlier Slice 1A/1B placeholder references.

| Existing location/requirement | Governing replacement |
|---|---|
| Layer 1 → Left: Calculated Channels navigator; any later proposed unified navigator / Slice 1B Revision 1 | Existing calculated channels only. Original and eligible calculated inputs belong in operation-specific Layer 2 selection. All other approved navigator requirements remain. |
| Layer 1 → Right: inspection only (original plan line 25), section pair "Channel Information and Original Waveforms" | Exactly Channel Information and Calculated Waveform. No extra section, tab or title bar is introduced. |
| Same paragraph: original recording signals only, never calculated results/intermediate signals; original-leaf waveform arrangement/renderer assessment | Selected calculated channel's actual saved result only, with existing validity/staleness semantics and shared Waveform Analysis conventions. Original-input waveform display in Layer 1 is superseded. |
| Slice 1 roadmap, 1D "Compact metadata" (original plan line 54) | Channel Information explicitly focused on the selected calculated channel; compact authoritative metadata, definition/formula/parameters and input provenance. |
| Slice 1 roadmap, 1E "Original waveform preview" and its "Original leaves only" acceptance gate (original plan line 55) | **Calculated Waveform Inspection**: assess existing saved-calculated-waveform retrieval/rendering reuse; no selection-triggered recalculation, no new backend capability, clear empty/error/validity/staleness states and read-only shared presentation. |
| Mockup and accepted Slice 1A report references to an Original Waveforms right section | Historical design/layout evidence, superseded by this owner amendment for future implementation and current placeholder wording. The accepted Slice 1A commit/report are retained as history. |

### Layer 2 unchanged

All previously approved Layer 2 requirements remain: operation-specific original/calculated input candidates, interactive calculation configuration, dynamically updated formula, one input-waveform pane with multiple Y-axes as needed, one calculated-preview pane, synchronized time axes, manual Refresh and pane-level calculation loader. Other previously agreed validation, stale/race handling and lifecycle requirements remain unchanged. Layer 1 saved-result inspection must not be confused with the Layer 2 draft calculation preview.

### Changes made now and stop boundary

Only the authorized current-placeholder wording changes: "Original Waveforms" → "Calculated Waveform", and the supporting note now says saved calculated waveform inspection will follow in a later slice. The existing internal heading ID is retained to avoid unrelated selector changes. Styling, structure, navigator behaviour, bridge, selection contract and existing APIs/engineering code are unchanged. The existing shell geometry assertions identify both right-section names. Documentation records the amendment and the distinction between accepted cosmetic UAT and pending functional UAT.

No metadata renderer, saved waveform fetch/render, recalculation, new backend capability, Slice 1C or Layer 2 functionality is added. Main remains unintegrated; no commit, push, merge, rebase or deployment is authorized or performed. Governance: DEC-214/218 and the later explicit owner decision are preserved; this is a presentation/documentation amendment, not an engineering-policy change.

Verification for this amendment: **14 browser tests passed, 0 failed, 39.4s** (nine existing shell/bridge/style cases and five navigator visual/notation cases). The four geometry cases assert exactly the two new section names; computed-style comparisons and screenshots cover both requested viewports and themes. Representative updated Light/Dark screenshots were visually inspected and the ignored local gallery images refreshed. Log: `.local-data/slice1b-owner-design-clarification.log`. `git diff --check` passed; protected backend/shared theme/deployment paths remain unchanged. The earlier numerical/functional regression counts in M are historical Slice 1B evidence, not rerun or claimed anew for this wording/documentation amendment.

## R. Owner acceptance and Slice 1B closure — 29 November 2026

[DECISION] Authority: "Oruxa-Powerwave — Slice 1B Closure and Integration Checkpoint IC-01". The owner reports **"OWNER UAT RESULT: PASSED — Cosmetic and Functional."** This is explicit acceptance of the calculated-channel-only navigator, recording grouping, Multiple Sources/Unresolved Sources, recursive deduplicated provenance, search/sort/quantity filters, expansion/selection, styling/panel proportions, temporary bridge and revised Calculated Waveform placeholder. An empty navigator after uploading recordings, until calculations are created, is accepted. The unified original/calculated navigator proposal remains superseded.

The finalized design in Q stands: Layer 1 manages/inspects existing calculated channels, Operations leads to an operation-specific Layer 2 session, and the right panel contains exactly Channel Information and Calculated Waveform. The future waveform surface inspects the saved calculated result, never original-input waveforms, without selection-triggered recalculation and with existing historical/staleness/validity semantics. Recording Details remains the styling authority; Waveform Analysis the waveform presentation authority; existing engineering models/services the calculation authority. Layer 2 requirements remain unchanged. None of that future functionality is implemented in this closure.

Closure review against accepted Slice 1A `b6a716825cce98979ed0317a2c3c184539455a3c` confirmed exactly the nine files in D. Backend engineering/tests, shared theme/config assets and deployment configurations are unchanged. Existing inline application JavaScript/CSS and legacy bridge are preserved; only approved navigator markup and right-placeholder text differ. `git diff --check` passed. Ignored dependencies, runtime, source/sample storage, screenshots, logs and temporary data are excluded. Other agents' branches/worktrees remain untouched. Automated counts in M/Q remain the previously executed evidence; this documentation-only closure does not claim newly executed numerical or browser suites.

The dedicated local commit containing this closure record is the accepted Slice 1B rollback checkpoint; its full SHA and exact committed inventory are reported in the IC-01 handoff rather than embedded self-referentially here. Suggested/authorized message: `feat(calculated-channels): implement Layer 1 calculated channel navigator (Slice 1B)`.

After that commit, **IC-01 is read-only**: inspect the latest fetched main, applicable approved PU/NF/RMS records and actual code/contracts; assess overlaps, future-slice implications, integration timing options and a proposed regression/UAT plan. No merge, rebase, cherry-pick, integration branch/worktree creation, reconciliation, push, deployment, Slice 1C or further implementation is authorized. Stop after the assessment for owner review. No existing engineering policy has changed; Q and this explicit owner acceptance are preserved.

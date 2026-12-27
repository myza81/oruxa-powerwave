# Calculated Channels UI — Slice 1C Operations Panel

30 November 2026. **OWNER SLICE 1C UAT RESULT: PASSED — Cosmetic and Functional**, including the Operations-only typography refinement. The owner authorizes the dedicated local closure commit and subsequent Slice 1D. The acceptance closure below supersedes historical pending-UAT/provisional-category/commit holds retained in this report. No Slice 1E or Layer 2 implementation.

## Accepted baseline and authorization

[DECISION] The owner's "IC-01 Closure and Slice 1C Implementation Authorization" reports **OWNER IC-01 UAT RESULT: PASSED** and accepts `76d94d75093ed05393cacbffdbbab35d741c5451` as the continuing development baseline. Acceptance is recorded separately in [the IC-01 report](CALCULATED_CHANNELS_UI_IC01_INTEGRATION.md#owner-acceptance-closure--30-november-2026).

Documentation-only closure commit: **`1372bfd6aef71f24e750343f1cb9e4c372464022`**, `docs(calculated-channels): record IC-01 owner acceptance and integrated baseline`. HEAD remains that commit; Slice 1C is not committed. Rollback checkpoints remain accepted 1A `b6a716825cce98979ed0317a2c3c184539455a3c`, 1B `aabcf66c3f165add50d0d50af8617b3a2cbf7a10`, and pinned engineering main `f120f9bc40c7a2a84b4b21f30df27d97cf61f285`.

Branch: `integration/calculated-channels-ic01`.
Worktree: `<repo>\.local-data\calculated-channels-ic01`.
The worktree was clean at the accepted integration checkpoint before closure. Fetch still observed `origin/main` at `f120f9b`: accepted integration 3 ahead / 0 behind, documentation closure 4 ahead / 0 behind. No newer main or unpublished RMS candidate is integrated. Original accepted feature branch/worktree remains unchanged.

Authorities consulted: AGENTS.md, project-memory README/CURRENT_STATE/HANDOFF, applicable DEC-214/217 (including amendments)/218 and the standing notation conventions, product direction and architecture, supplied master plan and browser-opened mockup, accepted 1A/1B reports (especially Section Q/R), IC-01 report, and actual registry/editor/lifecycle/styles/tests. Slice 0's accepted baseline/bridge findings are preserved in the 1A/1B records; no separate saved Slice 0 assessment file was found. The current operation/launch audit below is verified against accepted IC-01 rather than reconstructing undocumented conversation details. The mockup is a layout/interaction reference; Recording Details governs styling. No supplied Downloads file or shared memory file is rewritten.

## Engineering task and scope

Engineers can find an existing calculation operation, select it without side effects, and explicitly enter its configuration. Browsing requires no recording or calculated channel, and asks for no engineering inputs. Existing editor/backend authorities request the actual operands and parameters at configuration time. Search narrows 14 entries, independent categories organize them, selection identifies one operation, and Configure Operation explicitly launches it. No extra descriptive cards, icons or controls are introduced.

The calculated-only left navigator and Channel Information / Calculated Waveform right placeholders remain intact. The left empty-state wording is unchanged and still accurately points to the available existing-tools route. No metadata renderer, waveform inspection, new calculation operation, eligibility rule, mathematical change, draft preview or replacement editor is implemented.

## Complete authoritative operation inventory

`WW_CC_OPERATIONS` remains the only operation registry and label/arity authority. Its labels are read directly, never copied into another production registry. `WW_CC_OPERATION_ORDER` still governs the legacy editor, including its single-phase/three-phase headings. Existing registry metadata has no category field. The library's four-category map contains identity references only.

**Provisional presentation for owner UAT:** Basic Operations, Signal Processing, Voltage and Power follow the conceptual/mockup categories; the master specification does not pin every placement. These are presentation categories, not engineering families or eligibility rules. They introduce no nested power subgroups or new combined operation.

| Category | Exact identity | Authoritative display label | Existing configuration |
|---|---|---|---|
| Basic Operations | `reverse_polarity` | Reverse Polarity | Unary input |
| Basic Operations | `absolute_value` | Absolute Value | Unary input |
| Basic Operations | `multiply_constant` | Multiply by Constant | Unary input + scalar |
| Basic Operations | `addition` | Addition | Existing ordered multi-input builder |
| Basic Operations | `subtraction` | Subtraction | Existing ordered multi-input builder |
| Signal Processing | `rms` | RMS | Unary input, authoritative frequency intent, RMS prerequisites |
| Signal Processing | `rocof` | ROCOF | Existing frequency-input eligibility/override and method/window controls |
| Voltage | `line_to_line_voltage` | Line-to-Line Voltage (L-L) | Dedicated Engineering Context/readiness/output workflow; not a subtraction preset |
| Power | `active_power` | Active Power | Existing single-phase V-I pairing/manual selection; MW |
| Power | `reactive_power` | Reactive Power | Existing single-phase V-I pairing/manual selection; Mvar |
| Power | `apparent_power` | Apparent Power | Existing single-phase V-I pairing/manual selection; MVA |
| Power | `three_phase_active_power` | Active Power (3φ) | Existing six-input/context or confirmed-manual workflow; MW |
| Power | `three_phase_reactive_power` | Reactive Power (3φ) | Existing six-input/context or confirmed-manual workflow; Mvar |
| Power | `three_phase_apparent_power` | Apparent Power (3φ) | Existing six-input/context or confirmed-manual workflow; MVA |

All 14 existing editor cards are constructed unconditionally from the registry/order at this baseline; there is no operation-level release gate to reproduce. Their operation-specific input, timing, reference, calibration, PU, staleness and override prerequisites remain in the existing builder/services. Layer 1 adds no recording-count or calculated-count restriction. An identity absent from the authoritative registry is refused, with no substitute operation. Runtime disappearance is guarded at rendering/Configure; no polling or new availability detector is added.

## Selection, search and launch contracts

- One nullable selected identity, initially empty, exposed read-only as `window.wwCcOperations.selectedOperationId`. It is independent of `wwCcNavigator.selectedId` and legacy builder state. All categories start expanded so the small inventory is immediately browsable.
- Click, Enter or Space selects; arrow keys move visible row focus. No selection action launches an editor. Double-click has no special launch behavior.
- Search uses case-insensitive partial, whitespace-separated AND matching over authoritative operation names and category labels. Empty groups hide; matches expand. Temporary search expansion is separate from the saved ordinary expansion map, restored on clear. Matching never changes the selected identity, even when it becomes hidden.
- Configure is disabled without a valid identity. Only explicit Configure activation emits bubbling, cancelable **`ww-cc-configure-operation`**, detail **`{ operationId }`**. It contains no copied engineering/configuration data. A future Layer 2 consumer may prevent the default launch; that destination is not implemented here.
- The default adapter is `wwCcBridge.configureOperation(operationId)`. It validates registry membership, reveals the existing tools, calls unchanged `wwSetCcDrawerOpen(true)` and `wwCcSelectOperation(operationId)`, then focuses the existing drawer close control. All 14 identities are tested through this path.
- Cancel/close and the existing workspace-return button restore Layer 1. Return focus goes to Configure for this launch, or the existing-tools action for ordinary manager navigation. If reset invalidated the operation while tools were open, focus safely falls back to existing tools.

The legacy editor retains its existing operation cards/switching and configuration behavior. Slice 1C does not impose future fixed-operation Layer 2 semantics on that editor. It also does not bypass existing input checks, preview/create behavior or deletion safeguards. Explicit launch may invoke its existing metadata/readiness calls (notably L-L); this is distinct from passive library browsing.

## Presentation state and lifecycle

Presentation-only state: selected identity, query, ordinary/search expansion maps, keyed DOM nodes and the list's scroll position. It lives in this document, with no new storage/database/localStorage requirement. Ordinary navigation and both bridge paths preserve it. Search may clamp scrolling to the shorter results; it restores category expansion, not an independent historical search-scroll snapshot.

One catalogue subscription reacts only to the existing `reset` event. A real Start New Workspace clears selection/query/expansion/scroll; plain Clear Waveforms retains presentation state. A reset while the foundation is hidden defers its scroll-to-top until the list becomes visible, preventing browser scroll restoration from resurrecting obsolete position. A bounded observer watches only this Calculated Channels page and its foundation `hidden` attributes. It reads no other page's DOM or engineering metadata. Initialization is guarded and repeated navigation/script initialization adds no duplicate listeners.

Selection only updates selection attributes/action state. Search/expansion reuse the 14-row map, make no catalogue scan, and do not render the accepted navigator or inspection panels. No waveform visibility, calculated definitions or channel selection is changed by library browsing.

## Styling and layout

Before styling changes, actual Recording Details computed properties were captured with a real synthetic import (`.local-data/slice1c-evidence/recording-details-before.json`); the mockup was opened in Chromium and captured separately. Existing 1A/1B computed evidence and current CSS were also inspected.

The layout keeps 260px / 280px / flexible columns, fixed headings/search/footer, independent bodies, existing 900px two-220px-column fallback and 640px stacked fallback. Reused Recording Details classes cover heading, toolbar/search, list/recording row/name, group row/name and Apply button. The accepted sticky group-header CSS also serves Operations through an additional component selector; the navigator selector and computed behavior stay unchanged. No global CSS/theme file or shared inline style is changed.

Intentional presentation differences, derived from accepted conventions:

- Operation rows contain one label, so they naturally use less height than two-line recording rows; the same 8px 12px padding and 12px name size remain. The owner-approved refinement below sets operation names to weight 400 and category labels to 600.
- Full operation labels wrap using existing typography instead of recording-name ellipsis. No font/spacing reduction is used to fit them.
- Category headers share the accepted navigator's flat, sticky opaque theme surface and inset focus. This retains Recording Details group padding/name typography while avoiding its task-specific rounded Measurement Group card treatment.
- Configure fills the existing footer width using the ordinary compact Apply style, as the accepted bridge action did. Its disabled state is intentional until selection.

Live comparisons cover both 1440×1000 and 1280×800, Light/Dark, zoom 100%: heading, search, group text/padding, row typography/selection, action default/hover/focus, scrollbar properties, widths/overflow, independent scrolling, fixed controls and synthetic long labels. Equivalent non-last recording rows are used for divider comparisons. Right cards/metadata reference styles remain covered by accepted shell tests. No new system-owned electrical quantity symbol is displayed in this library; legacy/shared rich notation is untouched.

## Files and shared functions

| File | Change |
|---|---|
| `frontend/index.html` | Replace middle placeholder/search/body/footer only; load Operations asset. Retain bridge button ID for existing consumers. |
| `frontend/calculated-channels-operations.js` | Presentation map, keyed rows, search/selection/expansion, launch event and scoped lifecycle handling. |
| `frontend/calculated-channels-shell.js` | Narrow operation-specific bridge adapter and return-focus handling. |
| `frontend/calculated-channels-shell.css` | Reuse accepted header styling for Operations, scope label wrapping and horizontal containment. |
| `browser-tests/calculated-channels-operations.spec.js` | Inventory, search, passive interaction, all-identity launch, contract, reset/return, performance and RMS creation tests. |
| `browser-tests/calculated-channels-operations-visual.spec.js` | Computed comparisons, screenshots, scrolling, long labels and narrow fallbacks. |
| `browser-tests/calculated-channels-shell.spec.js` | Select RMS before the newly gated Configure action/style comparison; expect focus at its source action. No engineering assertion change. |
| This report | Implementation evidence, provisional grouping, UAT instructions and limitations. |

Shared functions consumed without modification: `WW_CC_OPERATIONS`, `wwSetCcDrawerOpen`, `wwCcSelectOperation`, `wwSignalCatalogueSubscribe` and the established router/reset lifecycle. No new dependency or API is introduced. Runtime/dependencies/storage/logs/screenshots/manifest are ignored local artifacts, not staged or committed.

## Engineering protection

The entire tracked backend tree and its tests/goldens match both accepted IC-01 and pinned main. Existing inline application JavaScript/CSS, operation registry/order, legacy editor markup and all index.html content outside the authorized middle-panel segment/new script include are unchanged. Shared themes/config/container entrypoint, Compose/workflows/deployment scripts, accepted navigator JS, historical reports and other workstreams are unchanged. No numerical expectation, input validator, gate default or engineering assertion is weakened.

CT/VT, measurement references, PU, NF authority/intent/staleness, RMS prerequisites/mathematics, timing, phasor/power and saved results remain authoritative. Existing RMS Recording-versus-explicit controls are reached through the new launch and retain their intent; the new test creates a real RMS channel with recording basis through that flow. IC-01 historical/stale/timing/new-input distinctions remain separate. This does not close DEC-217 Amendment 4's deferred consolidated owner NF follow-up or accept unpublished RMS work.

## Verification and performance

The exact verified candidate is closure HEAD plus the eight uncommitted paths listed above. `.local-data/slice1c-evidence/candidate.json` records their SHA-256 fingerprints, the protected backend tree and verified HTML scope. The same manifest is regenerated after this final report edit; no application code changes follow the successful runs below.

| Newly executed verification | Result | Local log |
|---|---|---|
| Final Operations + accepted shell/navigator/visual suites, including narrow fallback | **33 passed, 0 failed, 0 skipped**, 1.7 min | `slice1c-final-browser.log` |
| Existing calculation/management/preview/presentation/Current-PU/L-L/power/Recording Info + NF-3E + IC-01 | **134 passed, 0 failed, 0 skipped**, 6.6 min | `slice1c-compatibility-browser.log` |
| All 71 existing frontend static guard files | **2,260 passed / 38 skipped / 0 failed**, 6 existing warnings, 438.00 s | `slice1c-static.log` |
| Focused hidden-foundation reset after fix | **1 passed**, 12.7 s | `slice1c-lifecycle-fixed.log` |
| Syntax, unstaged/staged whitespace, exact eight-path scope and protected-payload checks | Passed | `slice1c-evidence/candidate.json` |

Browser total is **167 distinct passing cases** (33 + 134); focused/diagnostic reruns are not added. The 38 static skips are the existing POSIX frontend-entrypoint cases without `sh` on this Windows environment, unchanged from IC-01. Existing FastAPI/Starlette and relay-regex warnings and the CLI NO_COLOR/FORCE_COLOR warning are retained. No failure, skip, tolerance or expected engineering result was concealed or weakened.

Selected scope: accepted 1A/1B shell/navigator/visual suites; new Operations functional/visual/responsive cases; 121 existing calculation/preview/presentation/Current-PU/L-L/power/catalogue/Recording Info browser cases; seven NF-3E cases and six IC-01 compatibility cases; all 71 existing `test_frontend_*.py` static guard files. These exercise real local APIs and preserve existing assertions.

The full release suite, new numerical requalification and large owner-recording benchmarks are not rerun for a presentation-only slice. IC-01's accepted 3,828-pass backend/static result remains historical accepted evidence, not a newly executed result. Its entire backend/inline engineering payload is mechanically protected, and the current browser compatibility run exercises creation/deletion, saved preview, staleness, timing, NF gates and input refusal over real APIs.

Development attempts are preserved in `.local-data/slice1c-*.log`:

- Initial focused run: 15 passed / 1 failed. New reset test incorrectly treated the application confirmation overlay as `window.confirm`; the driver was corrected.
- Next core run: 27 passed / 5 failed. Four new comparisons used Recording Details' last-row divider exception as the reference for a non-last operation row; the fixture now imports two real records without changing styles/assertions. The new RMS test expected the Manual-origin hint on an automatic-origin recording; it now checks the existing `From recording metadata` hint. The focused comparison/RMS rerun passed 2/2.
- Subsequent core run: 31 passed / 1 failed. The expanded reset-while-tools-open test attempted to interact behind the legacy modal editor's backdrop; it now closes the editor before the ordinary workspace confirmation. The next focused test correctly exposed hidden-container scroll restoration (received 70 instead of zero); the presentation reset now remains pending until visible. This is a Slice 1C fix, not a shared engine/modal change.

Passive metrics distinguish synchronous search/render, selection and category expansion. They include no backend calculation timing. Request monitoring also checks no catalogue scan, no mutations to navigator/inspection, no API calls and unchanged waveform visibility. Explicit Configure metadata requests are documented separately; no launch itself creates a channel or requests samples. Full raw measurements and screenshots are under `.local-data/slice1c-evidence/`.

Final local observations, Chromium with concurrent browser workers (not universal thresholds):

| Synchronous library action | Samples | Median | Maximum |
|---|---:|---:|---:|
| Search/filter/render | 100 | 2.40 ms | 5.20 ms |
| Operation selection | 14 | 0.30 ms | 1.60 ms |
| Category expansion/collapse | 20 | 2.55 ms | 4.80 ms |

Passive API requests, channel-catalogue scans, and navigator/inspection mutations: **zero**. The all-14 explicit-launch test observed existing L-L readiness GET activity, zero calculation POSTs and zero waveform requests. A separate explicit Create test created the RMS channel with `{nominal_frequency_hz: 50, nominal_frequency_basis: "recording"}` through the new launch. Real backend catalogue/creation/waveform performance remains separately recorded by the IC-01 compatibility case; it is not equated with these frontend timings.

Computed results: 260px / 280px columns and 688px (1280 viewport) / 848px (1440 viewport) inspection width; zoom 1, no horizontal document overflow. Operation row height is 34.39px with the inherited one-line label/padding. All four Recording Details/Operations pairs, representative long-label cases and the narrow fallback were visually inspected, in addition to browser assertions. Intentional deviations are only those already listed under Styling.

## Local owner UAT

Frontend: **http://127.0.0.1:31543/index.html**. Backend: **http://127.0.0.1:31542/health**.
Use the existing isolated integration runtime, with explicit local NF enablement and synthetic BEN support for timing compatibility tests. Deployment defaults are untouched. Workspace state/storage/PID/token are owned by this worktree; no accepted feature/Claude/VPS runtime is controlled.

At handoff the primary 31542/31543 pair is healthy and running. The separate default-off 31544/31545 pair was stopped through its own authenticated control endpoint after the IC-01 gate scenario passed. A final fetch still reports `origin/main` at `f120f9b`; original feature worktree is clean at `aabcf66`, and the separate RMS R1/R2/R3 refs remain `b79762c` / `7e9bc19` / `7e9bc19`. None was modified or integrated. Additional initial/search/no-match/existing-RMS-editor review screenshots were captured with a separate synthetic workspace and successfully cleaned up.

```powershell
cd <repo>\.local-data\calculated-channels-ic01
# Start only if this owned pair is not already running:
.\backend\.venv\Scripts\python.exe browser-tests/support/ic01_runtime.py start --nf-enabled --ben5k-enabled
# Stop only this owned pair after UAT (ephemeral workspace state is lost):
.\backend\.venv\Scripts\python.exe browser-tests/support/ic01_runtime.py stop
# Optional separate synthetic populated workspace; close it to delete only its demo:
node browser-tests/support/ic01_demo.cjs
```

Open or refresh Calculated Channels. The complete library is available with no recordings or calculations; nothing is preselected. Choose an operation once, then use **Configure Operation**. The destination is the **existing editor**, with the exact operation selected. Cancel/close and use its Calculated Channels workspace return button. Future Layer 2 is not present; the legacy editor keeps its existing operation switching and creation/deletion workflows.

Owner functional/cosmetic checklist — all pending:

- [ ] Review all 14 entries/categories; confirm six distinct power operations and dedicated L-L behavior.
- [ ] With no recordings, confirm browsing works and Configure is initially disabled; selecting alone opens nothing.
- [ ] Independently collapse categories; keep several expanded. Search `signal rm`, `power react`, `3φ`, `voltage` and a no-match string. Clear search and check expansion/selection restoration.
- [ ] Select a calculated channel and a different operation; confirm independent selection and unchanged right placeholders/visibility.
- [ ] Use mouse, Tab, Enter/Space and arrow focus; verify selection never launches until Configure. Double-click must not configure.
- [ ] Configure representative basic, RMS, ROCOF, L-L and single/three-phase power operations; inspect the correct existing configuration, cancellation and return focus/state.
- [ ] Create an RMS result through Configure; inspect Recording versus explicit frequency controls. Check existing Delete/dependency guards through channel tools.
- [ ] Navigate away/back; check query/expansion/scroll. Start New Workspace using the normal confirmation and verify cleared Operations presentation, including when returning from existing tools.
- [ ] Compare both themes at 1440×1000 and 1280×800, 100% zoom; check row density, scrolling, fixed action and readable labels. Review the additional 900px/640px fallback screenshots.

Evidence gallery: `.local-data/slice1c-evidence/index.html` (local/ignored), with paired original-size Recording Details/Operations screenshots, computed CSS JSON, long-label probes, responsive cases and measurements. No screenshots are committed. An empty left list after upload alone remains expected under the accepted calculated-only design.

## Boundaries and recommendation

**GO for Slice 1C local owner UAT; automated verification passed and owner acceptance is not claimed. HOLD Slice 1D, Slice 1E and Layer 2.** Provisional category wording/placements await owner review. Configure currently reaches the old editor; future Layer 2 must consume the identity-only contract without duplicating engineering state, preserve Layer 1 state and retain the bridge until separately authorized retirement.

Only IC-01 acceptance documentation is committed. Leave all eight Slice 1C paths uncommitted and unstaged. No newer-main integration, unpublished Claude work, original-feature modification, push, rebase, remote merge or deployment. No engineering policy has changed; no unresolved engineering-policy conflict is introduced. Original accepted checkpoints remain rollback references.

## Owner UAT cosmetic refinement — 30 November 2026

[DECISION] During local Slice 1C UAT, the owner requested stronger parent/child typography hierarchy: category labels **600**, individual operation names **400**, including selected names. This explicit Operations-only distinction supersedes the earlier equality of these two font weights with Recording Details; every other styling convention remains binding. Final Slice 1C owner acceptance is still pending.

Applied only two font-weight declarations in `frontend/calculated-channels-shell.css`, scoped under `#wwCcOperationsList` to `.ww-cc-operations-group-header .ww-rd-group-name` and `.ww-cc-operation-row .ww-rd-recording-item-name`. Shared Recording Details definitions, navigator, JavaScript, identities, selection and launch contract are unchanged. No font family/size, line height, spacing, row height, border, indicator, selection/hover/focus treatment, width or layout rule is changed.

The existing visual comparison now overrides only the two owner-approved weight expectations, retaining all other Recording Details comparisons. It additionally checks four category labels and all 14 operation names before selection and after selecting each operation, in both themes at both required sizes. Before/after live computed snapshots independently confirm only the requested label weights changed; all captured non-weight properties and row/name dimensions are identical across the four theme/viewport combinations.

New verification: **5 visual browser cases passed, 0 failed, 0 skipped, 27.0 s**, covering Light/Dark at 1440×1000 and 1280×800 plus the existing 900px/640px fallbacks. Log: `.local-data/slice1c-typography-visual.log`. Raw comparisons: `.local-data/slice1c-evidence/typography-before.json` and `typography-after.json`; current computed-style JSON and paired screenshots/gallery were refreshed. `git diff --check` passed. Earlier 167 browser / 2,260 static results above remain the original Slice 1C verification, not newly rerun results for this two-declaration cosmetic change.

Only the scoped CSS, `browser-tests/calculated-channels-operations-visual.spec.js` and this report changed relative to the pre-refinement Slice 1C candidate. Existing uncommitted work is preserved; all Slice 1C changes remain uncommitted and unstaged at closure HEAD `1372bfd6aef71f24e750343f1cb9e4c372464022`. Fetch still reports pinned `origin/main` at `f120f9b`; no integration, later slice, push or deployment. No engineering policy changed.

## Owner acceptance and Slice 1C closure — 30 November 2026

[DECISION] Authority: the owner's latest "Slice 1C Closure and Slice 1D Implementation Authorization". The owner completed final local UAT and explicitly reports **PASSED — Cosmetic and Functional**, including categories at weight 600 and operation names at 400, selected and unselected. Basic Operations, Signal Processing, Voltage and Power, with the exact 14-identity mapping above, are now accepted rather than provisional. Search, independent expansion/selection, explicit operation-specific bridge launch, state/lifecycle and panel styling are accepted.

Closure review at `1372bfd6aef71f24e750343f1cb9e4c372464022` confirmed exactly the eight Slice 1C paths listed under Files and shared functions, including the refinement. The complete scoped diff and current source were reviewed; backend tree `5a1a23393b4fd1d760c99c3f6e408ec4811ad84a` still matches pinned main, existing inline engineering code and protected assets remain unchanged, and whitespace checks passed. Dependencies, local sample data, screenshots, logs, runtime state and verification manifests remain ignored and excluded. Earlier failures/corrections/final verification evidence are preserved above; this closure does not claim a new numerical test run.

The dedicated local commit containing this record is the accepted Slice 1C rollback checkpoint. Its full SHA and committed eight-file inventory are supplied in the subsequent Slice 1D report/handoff rather than self-embedded here. Commit message: `feat(calculated-channels): implement Layer 1 operations library (Slice 1C)`.

The owner authorizes Slice 1D Channel Information only, continuing on this branch/worktree; its implementation must remain uncommitted and unstaged pending owner UAT. Slice 1E/waveform retrieval, Layer 2, new engineering authorities, general Edit/Delete, bridge retirement, newer-main/unpublished RMS integration, push, rebase, remote merge and deployment remain unauthorized. Consolidated NF follow-up UAT remains separately deferred. No engineering policy changed; historical accepted 1A/1B and IC-01 records and the original feature branch are preserved.

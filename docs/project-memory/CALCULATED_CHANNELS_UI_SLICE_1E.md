# Calculated Channels UI — Slice 1E Calculated Waveform Inspection

Assessment/closure: 30 November 2026. Implementation verification and handoff: **1 December 2026 (Asia/Kuala_Lumpur)**. Owner Slice 1E UAT pending. No Slice 1F or Layer 2.

## A. Accepted Slice 1D closure

Owner Slice 1D UAT **PASSED WITH NON-BLOCKING OBSERVATION**. Accepted local rollback checkpoint: **`eeb765b3b9784b6229b484ef267441894b4526eb`**, `feat(calculated-channels): implement channel information and resizable card layout (Slice 1D)`. Exactly 18 committed paths: the inventory in Slice 1D report K (five production paths, five new browser/support paths, seven narrow regression adaptations and that report). Owner acceptance and deferred metadata redundancy are recorded there; authority matrix, all-14 inventory, initial failures and segmented verification remain preserved. Closure review corrected the Operations test's `Loading?` encoding typo to the actual `Loading\u2026`; its focused existing independence case passed **1/1, 7.7s** (`.local-data/slice1d-closure-check.log`). Protection/whitespace passed and the worktree was clean after commit. No push.

Committed inventory (18): `frontend/index.html`, `frontend/calculated-channels-shell.css`, `frontend/calculated-channels-navigator.js`, `frontend/calculated-channels-information.js`, `frontend/calculated-channels-layout.js`; `browser-tests/calculated-channels-ic01-enabled-visual.spec.js`, `browser-tests/calculated-channels-ic01.spec.js`, `browser-tests/calculated-channels-information-authority.spec.js`, `browser-tests/calculated-channels-information.spec.js`, `browser-tests/calculated-channels-layout.spec.js`, `browser-tests/calculated-channels-navigator-visual.spec.js`, `browser-tests/calculated-channels-navigator.spec.js`, `browser-tests/calculated-channels-operations-visual.spec.js`, `browser-tests/calculated-channels-operations.spec.js`, `browser-tests/calculated-channels-shell.spec.js`, `browser-tests/support/calculated_channels_information.js`, `browser-tests/support/slice1d_demo.cjs`; `docs/project-memory/CALCULATED_CHANNELS_UI_SLICE_1D.md`.

## B. Starting baseline and branch status

Branch/worktree: `integration/calculated-channels-ic01`, `<repo>\.local-data\calculated-channels-ic01`. Pinned engineering baseline/origin: `f120f9bc40c7a2a84b4b21f30df27d97cf61f285`; read-only fetch remains current. Accepted IC-01 `76d94d75093ed05393cacbffdbbab35d741c5451`, Slice 1C `cde88a6646fe7a4e6508a23eb7e1dd664dbc2f92`, 1B `aabcf66c3f165add50d0d50af8617b3a2cbf7a10`, 1A `b6a716825cce98979ed0317a2c3c184539455a3c` are preserved. HEAD remains the accepted Slice 1D closure, with 15 Slice 1E paths uncommitted/unstaged and an empty index. Backend tree remains `5a1a23393b4fd1d760c99c3f6e408ec4811ad84a`.

No unpublished Claude integration or changes to other worktrees. Observed RMS R1 `b79762ca26f983fa8fa0f827d79734868de20af7`, R2/R3 `7e9bc19e58d631f7ae3e9c310a0323b3e429de5b`, unchanged from the earlier checkpoint; these are separate, unintegrated developments. The owned runtime was unavailable at the 1 December resume and was restarted with its existing local launcher; ephemeral test workspaces are not a persistent library. The 31542/31543 pair is healthy, development-only, NF/BEN-test enabled. No other runtime or deployment default is modified.

## C. Implementation status and scope

Implemented: the lower Calculated Waveform card inspects the selected existing saved result. The two right cards, accepted metadata fields, navigator, Operations, resizer and legacy bridge are preserved. No calculation, original-input plotting, draft preview, Edit/Delete, analysis controls, backend/API changes, Slice 1F, Layer 2, push or deployment. Local owner UAT is prepared; acceptance is not claimed.

## D. Existing capability assessment — before production edits

| Responsibility | Existing authoritative contract / verified finding | Planned reuse |
|---|---|---|
| Selection | `wwCcNavigator.selectedId`, `ww-cc-selection-change`; shared definition Map `ww.calculatedChannels` | Same identity as Channel Information, never visibility or operation selection |
| Saved result | `GET /api/v1/workspaces/{workspace}/calculated-channels/{id}/waveform`; `get_channel_waveform` → `get_calculated_result` / `extract_calculated_waveform_range` | Retrieve retained result only, no POST/registration/recalculation |
| Range/reduction | Optional native `start_time/end_time`, `point_budget`, `unit_mode`; existing `_clip_and_reduce`, 10,000-original-sample full-resolution threshold and min/max display envelope | Open bounds for full available range; shared width-derived point budget at retrieval; no local reduction |
| Samples | `CalculatedWaveformRangeOut.time/values`, `start_time/end_time`, `original_sample_count/returned_point_count/representation` | Preserve actual arrays/null gaps; reduced data remains display-only |
| Fetch/race/error | `wwFetchChannelRange` → `wwFetchWaveformRange`: AbortController/sequence, workspace/epoch guard, `wwDisplayTimingFingerprint`, meaningful `detail` instead of null | Shared core plus view-level selected-ID/generation guards; `wwFriendlyError` for messages, retained error code |
| Timing | `wwAlignmentOffsetForDisplaySourceId`, shared source-to-workspace mapping; `wwTimeGroupIdForDisplaySourceId`; `wwElapsedToPlotlyX`, `wwTimeAxisTickFormat/Title` | Same source offset, owning-group t0 (including Cursor A origin), Absolute/Time-of-Day/Elapsed formatting; no new zero or synchronization |
| Units | `wwCalculatedChannelMeta` → shared `wwFetchChannelRange` policy and response `unit/per_unit_status/reference_compatibility/verification_state` | Existing Calculated adapter follows the global mode, including calculated Current; raw-Current exception does not apply; no frontend conversion or PU label without served PU data |
| Names/colour | `wwCalculatedChannelNameHtml/Plotly`, shared rich-label/electrical-symbol layer, `wwColorForChannel` | Stable ID in trace meta/uid, current alias and shared default/override colour |
| Renderer | `wwAnalogLineTrace` (linear scattergl, 1.5px), `wwAnalogPanelLayout`, `wwThemeColors`, `WW_PANEL_MARGIN`, Plotly | One isolated static chart, no registration in `ww.displayed/ww.panels`, no shared viewport mutation |
| Resize | Existing Plotly resize/relayout mechanisms | Scoped ResizeObserver and animation-frame coalescing; dimension-only relayout, no fetching or sample preparation |
| Stale/timing | Backend saved-result timing gate; current `frequency_staleness` and shared Channel Information advisory | Historical samples inspectable when API permits; retain existing metadata warning without a duplicate banner; no cache bypass of timing refusal |
| Lifecycle | Shared catalogue presentation/updated/removed/reset, page/foundation visibility, theme event | Consume existing events; small presentation-context notifications at existing time/basis/sync mutators where no complete subscription currently exists |

Verified IC-01 limitations: `wwCcRenderWaveformPreview` uses visible channels rather than navigator selection, groups multiple charts by type, enables native interactions, plots `body.time` without the Waveform offset/event-axis mapping, and `wwCcFetchPreviewWaveform` returns null for transport/HTTP/JSON failure. Do not reuse those behaviors. `wwBuildLayout` is also not called wholesale: it owns the Waveform viewport/interaction context. Reuse its pure trace/layout/time building blocks with the saved result's full available bounds and fixed axes.

The engineer's task is quick inspection of a saved calculated result. No new input is needed; identity, result, units, timing, colours and names already exist. Normal flow is selection → card-local loading → saved waveform. Empty, removed, unavailable, timing refusal and failed retrieval remain distinct, with no substituted data. No control is added. A passive identity label plus unit cap and disabled hover are provisional owner-UAT presentation choices.

## E. Sample, unit and time-reference authority

`wwFetchChannelRange` supplies the response's saved values and source-native timestamps mapped once into workspace coordinates by the existing shared fetch core. The response's native `start_time/end_time` are mapped through the same shared offset helper for axis bounds. `wwBuildTrace` then applies only the owning group's existing event reference through `wwElapsedToPlotlyX`. Tick labels/title come from `wwTimeAxisTickFormat/Title`; real clock time, elapsed time, event t0 and Cursor-A-derived t0 all use existing authorities. No time-zero, synchronization, resampling, conversion or reduction implementation is added.

Ordinary real-API tests cover all 14 operation identities plus explicit/Current RMS variants. Every displayed Y value and mapped timestamp is compared with its corresponding saved endpoint response. Leading RMS/ROCOF null gaps remain unchanged. Unit is always the served `unit`. `wwCalculatedChannelMeta` supplies the existing `engineeringType: "Calculated"` adapter to the shared fetch core; its raw-Current engineering-only exception is therefore not applied to calculated Current. Saved calculated results follow the global mode, including configured Current PU, exactly as Waveform Analysis does. PU values are requested from the existing backend; no frontend division occurs. A backend `base_required` response remains engineering data with an explicit PU unavailable qualification. Shared `wwPuReferenceStatus/BadgeHtml` preserves supplied Unverified/incompatible reference semantics. No name/unit-string inference is used.

## F. Selection, loading and request races

The existing navigator identity/event is the only selected-channel authority. Operation selection and temporary navigator hiding have no effect. Switching identity immediately hides/retires the previous chart and displays card-local Loading saved waveform; the workspace stays usable. Response acceptance checks selected ID, workspace, epoch, shared timing/context key and presentation generation in addition to the shared fetch's controller/sequence guards.

Plotly work is serialized and generation-checked before and after asynchronous rendering. Superseded requests are aborted; obsolete results are also rejected if cancellation cannot work. A test deliberately disables cancellation for one held response and releases it after another selection renders, proving the generation fence. Deletion/reset during retrieval, empty arrays, transport/server failure and navigation are covered. Missing/error states never leave another channel's trace visible. Error codes remain in `data-error-code`, with existing friendly/backend messages shown in the card. States distinguish initial empty, loading, available, removed, empty-data, unavailable, timing-incompatible and retrieval/render failure.

## G. Historical and timing-restricted results

Frequency-only metadata refresh does not assert that retained samples changed. Saved results remain historical when backend staleness says so; Channel Information retains saved frequency, intent, current frequency and the established historical advisory. The waveform adds no duplicate stale banner and claims no recalculation or input eligibility. Existing IC-01 tests compare saved arrays before/after frequency changes/restoration and keep new-input refusal assertions intact.

Timing changes invalidate the display context and force authoritative retrieval. Real BEN clock fixtures prove that a previously displayed result is cleared when the existing endpoint refuses it with HTTP 400 `incompatible_time_base`; restoring compatible interpretation makes it displayable again with unchanged saved arrays. Cached display data cannot bypass that gate. Evidence: `historical-saved-result.png`, `timing-incompatible.png`, and historical demo screenshots. No new combined Valid state exists.

## H. Shared presentation and responsive chart

The isolated chart reuses `wwBuildTrace` / `wwAnalogLineTrace`, `wwAnalogPanelLayout`, `wwThemeColors`, `wwColorForChannel`, shared name/electrical notation and time formatters. Trace identity is stable in uid/meta. Plotly scattergl uses the same linear 1.5px line, fonts, grid, surface and margins as Waveform Analysis; computed comparisons are exact for those properties at both approved sizes/themes. The passive rich channel caption inherits RD config-table typography; a final review corrected its initial plain-body font inheritance by reusing that class. The unit cap follows Waveform's existing 10px axis-cap convention, with value/description resolved by `wwWaveformAxisUnit`.

The chart has fixed X/Y ranges, `staticPlot: true`, no modebar, scroll zoom, double-click zoom, drag, hover, spikes, cursor, annotation or analysis toolbar. Passive caption and disabled hover are provisional owner-UAT choices. Time title uses Plotly's supported title object with the shared title text. There is no new viewport state or Waveform panel registration.

One scoped ResizeObserver coalesces dimension-only Plotly relayouts in animation frames; the accepted 260–500px first-column limits and 280px desktop Operations width are unchanged. Drag/keyboard resize causes zero waveform requests, zero data preparation and no chart replacement; shared trace arrays and chart uid remain the same. Theme/rename/colour changes reuse data. The chart fills its card after metadata height changes; no horizontal overflow appears.

Final measured geometry, identical in Light/Dark at 100% zoom (synthetic L-L selection):

| Viewport | Channel Information height | Default chart height | Chart height with 500px navigator |
|---|---:|---:|---:|
| 1440×1000 | 290.1px | 521px | 422px |
| 1280×800 | 380.2px | 231px | 181px |

For the six-input three-phase apparent-power selection, information height is **505.4px at 1440** and **691.9px at 1280**. The chart is 306px/181px tall, but at 1280 its top is approximately **827.7px**, below the visible workspace. The accepted right-column scroll exposes it. This materially limits immediate waveform visibility and is reported for the deferred Slice 1F review, not silently solved by changing metadata. `power-metadata-height-*` and `power-scrolled-*` show the limitation and the usable chart after scrolling; historical warnings can increase metadata height further.

## I. Cache, lifecycle and performance

One selected display response is retained, not a multi-channel or full-resolution engineering cache. Key: workspace/epoch, stable calculated ID, `wwDisplayTimingFingerprint`, alignment offset, effective existing unit mode, `wwDisplayBasisGenerations` and current timing/calibration status. Ownership remains backend engineering arrays → existing range/reduction response → this view's display response → shared renderer. Display transformations are not written back to engineering arrays.

Switching channel drops that one response; revisiting another channel fetches again. Re-selecting the same selected row, rename, colour, theme, search, filter, collapse and resizing do not fetch. Timing/context or applicable PU basis changes retire it. Removing sources/channels, workspace reset and leaving the page abort/retire/purge it; return always revalidates through the endpoint. External out-of-band backend mutation is not polled. Frequency-only metadata retains the response unless another applicable context changes. No stable-ID-only cache can bypass timing gates.

Four additive `ww-waveform-context-change` notifications expose completion/change of existing synchronization reads, display-basis updates, time-mode changes and t0 presentation changes. They contain only presentation reasons/source/group identities, not a new engineering state. Existing mutator logic is untouched. There is one catalogue subscription, one resize observer and bounded document listeners; initialization is guarded. Retired charts are purged in the serialized Plotly queue; no chart is added to `ww.displayed` or `ww.panels`. User Timing diagnostics keep only the latest prepare/retrieve/render/resize measurement, not an accumulating log.

Final local Chromium observation, with concurrent test workers (not universal guarantees):

| Metric | Actual observation |
|---|---|
| Large synthetic saved result | 120,001 samples; existing min/max envelope returns 4,000 display points, preserving the known −999 spike |
| Response JSON body | 87,380 bytes; body bytes, not TLS/wire overhead |
| Request start → response end | About 125.7ms in the browser request timing |
| Fetch/parse/alignment | 132.4ms |
| Display preparation | 9.3ms |
| Initial chart render | 142.8ms |
| Initial selection → visible chart | 437.5ms, including browser interaction/loading/render |
| Twelve alternating large/small selections | 147.4ms minimum / 224.0ms median / 358.6ms maximum end-to-visible; latest subsequent render 20.8ms |
| Dimension-only resize | Initial 48.2ms; later measured resize 23.7ms; zero waveform requests / data preparation |
| Browser live JS heap | 23,963,064 bytes before repeated switches; 36,950,192 after (no forced GC); observed allocation growth, not a leak-proof conclusion or a long-duration soak |
| Catalogue listeners | Eight before/after repeated interaction; displayed Waveform channels remain zero in the performance case |

Full raw measurements: `performance.json`, per-theme geometry/comparison JSON and test logs. Full-resolution arrays remain authoritative on the backend. No arbitrary speed threshold, new reducer or new dependency is introduced. JSON response/Plotly overhead is measurable, but no engineering/infrastructure change is justified by this bounded local inspection measurement.

## J. Files modified

Exactly **15 Slice 1E paths**, all uncommitted/unstaged:

- Production: `frontend/index.html` (lower card, new asset include and four additive context notifications), `frontend/calculated-channels-shell.css` (scoped new chart/caption/axis-cap layout), new `frontend/calculated-channels-waveform.js`.
- New verification/UAT: `browser-tests/calculated-channels-waveform.spec.js`, `browser-tests/calculated-channels-waveform-visual.spec.js`, `browser-tests/calculated-channels-waveform-performance.spec.js`, `browser-tests/calculated-channels-waveform-context.spec.js`, `browser-tests/support/slice1e_demo.cjs`.
- Narrow existing-test adaptations: `browser-tests/calculated-channels-ic01.spec.js`, `browser-tests/calculated-channels-information-authority.spec.js`, `browser-tests/calculated-channels-information.spec.js`, `browser-tests/calculated-channels-layout.spec.js`, `browser-tests/calculated-channels-navigator.spec.js`, `browser-tests/calculated-channels-operations.spec.js`.
- This report, `docs/project-memory/CALCULATED_CHANNELS_UI_SLICE_1E.md`.

Existing passive monitors now permit the authorized selected saved-result GET in addition to metadata GETs, while still forbidding POSTs and original waveform requests. The 1D metadata cache test counts its own metadata separately from 1E retrieval. Independence/resize probes wait for the new asynchronous chart to settle. IC-01 gains chart timing/error/refusal assertions and UAT captures. No engineering assertion, tolerance or numerical expectation is weakened. Runtime/dependencies/data/logs/screenshots/measurement manifests remain ignored.

## K. Engineering protection

`.local-data/slice1e-evidence/candidate.json` fingerprints all 15 paths and records protection checks. The entire backend, schemas/services/math/tests/goldens, theme/config/entrypoint, Compose/workflows/deployment scripts, accepted navigator/Operations/bridge, Channel Information JS and resizer JS are unchanged. Global inline CSS is identical. All inline application code is identical to accepted Slice 1D after removing exactly four presentation notification lines; the HTML is otherwise identical outside the lower waveform card and one script include. The original feature worktree remains clean at `aabcf66`.

No new calculation, sample mutation, timestamp reinterpretation, CT/VT/PU/NF/RMS/power/phasor/timing/eligibility authority or policy exists here. Accepted 1A–1D/IC-01 reports and shared CURRENT_STATE/HANDOFF/DECISIONS are preserved. Final syntax, whitespace and empty-index checks pass. No newer-main or unpublished Claude integration, push, rebase, remote merge or deployment occurs. Deferred consolidated NF follow-up owner UAT is not claimed complete. Governance: README/AGENTS, architecture, product direction, relevant shared waveform/time/notation/PU/NF decisions and owner amendments are preserved; no engineering policy conflict is introduced.

## L. Automated verification

| Executed verification | Result | Ignored local log |
|---|---|---|
| New waveform functional/visual/performance cases | 12 passed, 1.5min | `slice1e-new.log` |
| Final new cases after caption typography reuse | **12 passed**, 1.6min | `slice1e-new-final.log` |
| Final additional Cursor A / source-offset context cases | **2 passed**, 18.8s | `slice1e-context-r4.log` |
| Final affected waveform/context/metadata authority cases after reusing the Calculated request adapter, including configured Current PU | **20 passed**, 2.0min | `slice1e-adapter-final.log` |
| Accepted shell/navigator/Operations/Channel Information/resize/NF-enabled style regression | **50 passed**, 3.0min | `slice1e-regression.log` |
| Existing calculation/management/preview/presentation/Current-PU/L-L/power/catalogue/Recording Info, NF-3E and IC-01 | **134 passed**, 6.0min | `slice1e-compatibility.log` |
| Actual historical/timing scenarios after adding UAT screenshots | **2 passed**, 16.3s | `slice1e-historical-timing-evidence.log` |
| All 71 frontend static guard files | **2,260 passed / 38 skipped / 0 failed**, six existing warnings, 285.57s | `slice1e-static.log` and XML |
| Final notation/rich-label static guards after caption markup change | **18 passed**, 4.37s | `slice1e-notation-final.log` |
| Populated historical demo, screenshots and own-workspace cleanup | Passed | `slice1e-demo-check.log` |
| Scope/protected payload, Node syntax, staged/unstaged whitespace | Passed | `slice1e-evidence/candidate.json` |

Distinct browser coverage is **198 scenarios = 12 new + 2 context + 50 accepted UI + 134 compatibility**. Reruns/captures are not added. These are separate passing runs, not one uninterrupted 198-case command. The full static run preceded the final new-caption class reuse and request-adapter correction; the final 18 notation guards cover the caption markup, and the final 20 affected browser cases cover the adapter/PU behavior and refresh the waveform screenshots/measurements. Global inline code is unchanged after the full static run. The 38 existing static skips are POSIX entrypoint cases requiring unavailable `sh`; no new skip or tolerance is added. Existing FastAPI/Starlette/relay-regex and CLI colour-environment warnings remain disclosed.

Development failures/corrections are preserved: the first waveform run was **5 passed / 1 failed**, with a browser-evaluation promise reported garbage-collected during the long synchronization setup; two isolated diagnostics reproduced it, including an attempted rooted promise. The test now invokes the ordinary async refresh and observes committed shared state/chart axes; that focused case passed 1/1 in 16.6s, followed by the passing full new runs. No production timing behavior was changed for that driver issue.

Final code review corrected an initial assessment/adapter mistake: passing the physical `Current` classification to `wwFetchChannelRange` incorrectly activated its **raw** Current exception. Existing `wwCalculatedChannelMeta` actually supplies the `Calculated` kind to Waveform Analysis, permitting calculated Current PU. The new view now reuses that factory for both request and rendering metadata; the response remains the sole sample/unit authority. A configured, Primary-side manual Current base test was added to compare displayed PU arrays directly against the backend. Earlier tests covered unavailable Current PU but did not expose this case. This is a Slice 1E integration correction, not a change to any existing unit policy, factory or backend.

The first additional context run failed both cases: it mutated the read-only cursor getter's temporary default and assumed upload order chose the synchronization origin. A second attempt incorrectly tried to reinterpret already-authoritative COMTRADE time (correctly refused with 409 `invalid_time_reference`). Existing code inspection established the get-or-create cursor mutator and source-ID tie break; the final offset fixture queries the existing placement authority for a non-origin member. A subsequent run passed the offset case but exposed the real pre-existing calculated-only Cursor A 404 recorded in N. The final supported Cursor A fixture uses an original active Waveform channel and the shared mutator/command; both context cases pass. These test corrections do not bypass any gate or claim the unrelated defect fixed.

Scope is relevant accepted frontend/static plus engineering browser regression over real local APIs. Existing numerical assertions are unchanged. No new calculation mathematics is requalified; the full release/backend suite, cross-browser/OS release qualification, owner-recording benchmarks and unpublished RMS candidates are not executed or integrated. Synthetic malformed/empty/error/historical response fixtures are explicitly labelled; normal operation/sample/time tests use actual API-created saved results.

## M. Local owner UAT

Application: **http://127.0.0.1:31543/index.html**. Backend: **http://127.0.0.1:31542/health**. The isolated primary runtime remains running with the authorized local flags. The separate default-off 31544/31545 gate runtime is stopped after verification; no other runtime is controlled. Reload the page to load new assets.

Gallery: `.local-data/slice1e-evidence/index.html`. Comparable Waveform Analysis/inspection screenshots cover Light/Dark, 1440×1000 and 1280×800 at 100% zoom; default/widened cards, L-L true subscripts, RMS, ROCOF, power, long labels, loading/error, large data, real stale historical and timing-refused states are included. `comparison-*.json` contains exact properties/geometry. Both themes/default/wide states, representative reference pairs, historical/error states and the metadata-height/scroll limitation were visually reviewed as well as tested.

```powershell
cd <repo>\.local-data\calculated-channels-ic01
# Only if this owned pair is not running:
.\backend\.venv\Scripts\python.exe browser-tests/support/ic01_runtime.py start --nf-enabled --ben5k-enabled
# Optional separate populated browser; close it to delete only its demo workspace:
node browser-tests/support/slice1e_demo.cjs
# Saved 50Hz / current 60Hz historical inspection variant:
node browser-tests/support/slice1e_demo.cjs --historical
```

The demo creates 16 real saved results covering all 14 operations, explicit/Current RMS variants, chained and multiple-source inputs, from three repository synthetic recordings. No owner measurements are used. It can be checked headlessly with `--check --historical --screenshots`; only its own ephemeral workspace is deleted. The ordinary owner browser/profile is untouched.

Focused checklist — owner acceptance pending:

- [ ] Compare both sizes/themes with Waveform Analysis; verify compact caption, unit cap, line/grid colours, axis labels, two right cards and accepted navigator/Operations sizing.
- [ ] Inspect simple, RMS, ROCOF, R/Y/B L-L and all six power results. Confirm selected identity agrees with Channel Information, saved values and units; no original-input traces appear.
- [ ] Select an operation independently; filter/search/collapse the selected channel out of view. Its waveform remains selected. Re-selecting the same row makes no request.
- [ ] Change alias/colour in Waveform Analysis and return. Check shared presentation, applicable ENG/PU units and unavailable/Unverified qualifiers. No new unit policy or conversion is introduced.
- [ ] Review ordinary elapsed/absolute/event reference behavior and an event reference established from an original Waveform channel; note the separate calculated-only Cursor A issue below.
- [ ] Review stale 50Hz saved data alongside current 60Hz metadata; inspect timing refusal/restoration evidence. Historical availability must not imply new-input eligibility.
- [ ] Switch channels rapidly; review loading, failure, empty/removal/reset cases. No previous trace may remain under a new channel's metadata.
- [ ] Widen to 500px, restore 260px, resize the browser, switch themes and navigate through the legacy bridge. Chart fits its card, axes stay aligned and passive resize adds no fetch.
- [ ] Confirm no zoom/pan/cursors/annotations/hover toolbar or Refresh control. Review the provisional passive caption/disabled hover choice.
- [ ] At 1280×800, inspect six-input power metadata and scroll the right column to the chart. Decide later in Slice 1F how to reduce redundancy/improve immediate waveform visibility; this slice preserves fields.

## N. Limitations, provisional choices and out-of-scope finding

The view shows full available saved range with the existing width-derived display budget chosen on retrieval. Widening reflows that response without requesting a denser one; this is read-only overview inspection, not a resolution/viewport control. It retains one response only, so returning to another channel/page re-fetches. No out-of-band backend polling, permanent layout setting, new math library, preview endpoint or background calculation is added. Passive caption, no hover and the chart's minimum card geometry remain owner-UAT presentation choices. Existing shared fetch/formatter policies remain authoritative.

[OPEN — separate authorization required] **Existing Waveform Analysis calculated-only Cursor A command:** `wwAnySourceIdForTimeGroup` chooses a displayed ID through `wwDisplayedAnalogSourceIds`. With only a calculated channel displayed, `wwSetT0FromCursorAForGroup` submits that `calc-*` ID to source-scoped `PUT .../synchronization/t0`, producing HTTP 404. Evidence: `slice1e-context-r3.log` plus the owned backend's matching PUT 404; existing functions/logic are unchanged from accepted Slice 1D (only a downstream presentation notification is new). Slice 1E correctly consumes a valid t0 established from an original source; it does not invent a fallback origin.

Proposed separately scoped solution: resolve the displayed ID through the existing `wwTimingSourceIdForDisplaySourceId` at the t0 source-selection boundary, with original/calculated/mixed and multi-group regression. Benefit: the existing command works for calculated-only views. Risks: incorrect group grounding or changed source selection if broadened beyond that boundary. Expected impact: the existing Set/Clear t0 command, without altering timing mathematics or saved samples. This finding was reported during implementation; **no fix is made and no approval is inferred**. It is not a Slice 1E rendering or retrieval failure and is not represented as passing coverage of that defective command.

## O. Deferred Channel Information observation

[DEFERRED] Owner-observed metadata redundancy remains a non-blocking candidate **Slice 1F integrated refinement**. All accepted metadata fields and the renderer remain unchanged. Actual height/visibility evidence is in H/gallery. Later options for owner review include consolidating repeated information or progressive disclosure within the accepted card; no option is implemented or approved here. Consolidated NF follow-up owner UAT remains a separate deferred workstream.

## P. Recommendation and stop

**GO for local Slice 1E owner UAT**, with the documented metadata-height limitation and existing calculated-only Cursor A issue disclosed. Owner acceptance is pending. Leave all 15 Slice 1E paths **uncommitted and unstaged**. HOLD Slice 1F, metadata redundancy changes, Layer 2, bridge retirement, unrelated Cursor A repair, newer-main/unpublished Claude integration, push, rebase, remote merge and deployment. No engineering policy changed. Complete the local handoff and stop.

## Q. Owner acceptance and local closure ? 2026-12-01

**OWNER SLICE 1E UAT RESULT: PASSED.** The owner accepts saved calculated-waveform inspection and the provisional presentation choices for this implementation. The preceding pending-UAT checklist and recommendation are preserved as the original handoff record; this acceptance supersedes their pending status. All test evidence and implementation corrections above remain part of the accepted record.

The documented six-input metadata-height limitation remains part of the Slice 1E checkpoint. The separately authorized Slice 1F-A will address allocation and independent scrolling without changing the metadata inventory. Metadata redundancy refinement remains deferred. The calculated-only Cursor A 404 remains unresolved and requires separate authorization; acceptance does not authorize its repair.

Closure review confirmed exactly the 15 reported source/test/report paths, empty index before staging, unchanged backend tree `5a1a23393b4fd1d760c99c3f6e408ec4811ad84a`, unchanged protected engineering code/global CSS, and no runtime/evidence/dependency files included. A dedicated local commit follows this record; its full SHA and committed inventory are recorded in the Slice 1F-A report (a commit cannot contain its own SHA). No push or integration is authorized.

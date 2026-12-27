# Calculated Channels UI — Slice 1D Channel Information

30 November 2026. **Owner Slice 1D UAT: PASSED WITH NON-BLOCKING OBSERVATION. Accepted local closure; no Layer 2.** The original implementation and verification record below is preserved; the later closure at the end supersedes its pending-UAT/commit stop status.

## A. Accepted Slice 1C closure

The owner accepted Slice 1C Cosmetic and Functional UAT, including the four-category mapping and 600/400 Operations typography. Dedicated local closure: **`cde88a6646fe7a4e6508a23eb7e1dd664dbc2f92`**, `feat(calculated-channels): implement Layer 1 operations library (Slice 1C)`.

Committed inventory: `frontend/index.html`, `frontend/calculated-channels-shell.css`, `frontend/calculated-channels-shell.js`, `frontend/calculated-channels-operations.js`, `browser-tests/calculated-channels-shell.spec.js`, `browser-tests/calculated-channels-operations.spec.js`, `browser-tests/calculated-channels-operations-visual.spec.js`, `docs/project-memory/CALCULATED_CHANNELS_UI_SLICE_1C.md`. Closure includes the accepted typography, owner acceptance and historical failures/corrections/results. No temporary evidence/dependencies are included. Engineering protection and whitespace checks passed; worktree was clean after closure.

## B. Authorized baseline and repository status

Branch/worktree: `integration/calculated-channels-ic01`, `<repo>\.local-data\calculated-channels-ic01`. Previous rollback checkpoints: IC-01 `76d94d75093ed05393cacbffdbbab35d741c5451`, acceptance documentation `1372bfd6aef71f24e750343f1cb9e4c372464022`, Slice 1B `aabcf66c3f165add50d0d50af8617b3a2cbf7a10`, Slice 1A `b6a716825cce98979ed0317a2c3c184539455a3c`. Pinned engineering baseline remains `f120f9bc40c7a2a84b4b21f30df27d97cf61f285`; the final read-only fetch found no newer main. No unpublished RMS candidate or other worktree is integrated/modified. HEAD remains the Slice 1C closure; exactly 18 Slice 1D paths are uncommitted and unstaged.

Authority: latest owner Slice 1D authorization; accepted 1B Section Q design amendment; master plan/mockup; accepted 1A/1B/1C and IC-01 records; AGENTS/project-memory README/CURRENT_STATE/HANDOFF, architecture and product direction; DEC-117/118 notation, DEC-214/218 governance, DEC-217 and amendments, and the complete Per-Unit Measurement Model with later Current/Voltage reference safeguards. A separate saved Slice 0 assessment was not found; its baseline/bridge findings are retained in accepted reports and actual code is inspected directly.

## C. Slice 1D implementation status

The upper right card now provides read-only inspection of the selected **saved calculated channel**. The supplementary owner requirement adds four separate card surfaces and horizontal resizing of the first column. The accepted calculated-only navigator, Operations behavior and lower Calculated Waveform placeholder are retained. No waveform samples, recalculation, Edit/Delete, new eligibility/engineering authority or Layer 2 is implemented. Owner acceptance remains pending.

## D. Metadata authority assessment — established before production frontend changes

The canonical in-page definitions are `ww.calculatedChannels`, populated by existing `wwFetchCalculatedChannels` and referenced by the shared signal catalogue. `wwSignalCatalogueGet` scans the catalogue, so identity lookup uses the same canonical Map directly. The navigator's accepted cached provenance projection is reused through an identity-only read accessor; no second recursive graph is built.

| Displayed field / scope | Exact authority | Stored or current; operation applicability | Missing / unavailable behavior |
|---|---|---|---|
| Display name | `wwCalculatedChannelNameHtml` / shared presentation overrides | Current workspace name; all operations | Explicit unavailable if definition gone |
| Creation name, when different | `CalculatedChannelOut.name`; metadata-proven L-L parts through existing notation helpers | Stored creation name; all | Omit duplicate display/creation name; never rewrite stored name |
| Quantity / unit / waveform form | `display_axis_quantity`, `unit`, `waveform_form` | Saved result metadata; all | Unavailable/Unknown, no name/unit inference |
| Operation | `operation` → `WW_CC_OPERATIONS[operation].label` | Saved identity; all 14 kept distinct | Unknown operation description, no substitute |
| Definition | Shared `wwCcExpressionHtmlFor` for existing safe expressions; faithful power description and structured operands | Saved definition, with current display names | No independent evaluation; no invented textbook formula |
| Ordered direct inputs | `inputs[]` ChannelRefs; `wwCcInputDisplayNameHtml` | Stored order/repetition; current labels | Missing original/calculated input identified explicitly |
| Recording provenance | Accepted navigator projection `sources` / `complete`; `recordingDisplayName` | Current original-leaf presence, deduplicated by stable source ID | Incomplete provenance remains a browsing statement, not a new validity verdict |
| Sample count | `sample_count` | Stored result; all | Unavailable; do not borrow source count/rate/duration |
| Created timestamp | `created_at`, existing `wwFormatEngineeringTimestamp` | Stored instant rendered in application display timezone | Omit absent/invalid timestamp |
| Timing | `timing_status`, `timing_error` | Backend current/session-specific compatibility | Compatible/Incompatible/Unavailable, never universal Valid |
| Saved frequency / intent / origin | `parameters.nominal_frequency_hz`, `nominal_frequency_basis`, `nominal_frequency_origin` | Saved RMS and power parameters | Historical absent intent is Not recorded, never inferred from equality |
| Current recording frequency | Existing nominal-frequency endpoint or warmed `wwCcEffectiveFrequency` cache | Current authority; RMS reference recording; power's direct-input grounding recordings via existing `wwCcGroundingSourceId` | Unavailable/unusable honestly; no locally resolved common frequency |
| Frequency staleness | `frequency_staleness.state/assessment/causes`; `wwCcFrequencyAdvisoryText` | Backend current own/inherited assessment; all where exposed | No stale dependency reported is not a universal engineering-valid statement |
| Input calibration | `calibration_provenance_status/reason` | Current API-derived input provenance | Preserve exploratory/not-fully-verified/unavailable wording |
| Current PU configuration / base / references | `GET .../calculated-channels/{id}/per-unit-resolution`, `PerUnitResolutionOut`; existing `wwPuBaseText` for readable base formatting | Current workspace, Voltage/Current only | Loading/Unavailable/base_required; omit not_applicable |
| Measurement/base side and verification | Resolution `measurement_side`, `base_reference_side`, `reference_compatibility`, `verification_state`; `wwReferenceSideText`, `wwPuVerificationText` | Current result-specific backend resolution | Unknown/Unverified/Blocked retained, no side inference |
| CT/VT conversion evidence | Resolution `ratio_applied`/authority through `wwPuVerificationText` | Current denominator provenance only when supplied | No arbitrary operand ratio attributed to the result |
| Missing-data settings | `null_policy`, `estimation_method`, `max_gap_value/unit`, `local_mean_radius`; existing policy/method labels | Saved definition; applicable estimation fields only | No defaults invented for malformed historical metadata |

The list schema exposes **no result sampling rate, elapsed start/end or duration**. A reference source's current timing metadata is not proof of saved result timing, so those result properties are not fabricated. Top-level creation `override` acknowledgements are not retained by `CalculatedChannelOut`; historical RMS/ROCOF override provenance cannot be displayed without separately authorized backend persistence/schema work. No such change is made here.

## E. Operation-specific saved metadata mapping

| Identity | Definition / roles | Applicable saved parameters |
|---|---|---|
| `reverse_polarity` | Existing reverse-polarity expression; one direct input | Common missing-data policy |
| `absolute_value` | Existing absolute-value expression; one input | Common missing-data policy |
| `multiply_constant` | Existing factor × input expression | `constant` |
| `addition` | All inputs in stored order, including repeats | Common missing-data policy |
| `subtraction` | Ordered subtraction, preserving every operand | Common missing-data policy |
| `rms` | Existing one-cycle RMS expression; actual input | `nominal_frequency_hz/basis/origin`, `window_mode`, `rms_kind`; input form from direct metadata if available |
| `rocof` | Existing ROCOF description; direct frequency input | `method`, `window_ms`, `alignment`, `edge_policy` |
| `line_to_line_voltage` | Existing rich formula; two direct operands, never flattened | `pair`, `source_path`, `engineering_context_name`, `phase_display`; `voltage_representation`, `phase_member` |
| `active_power` | Real part of fundamental complex power; voltage/current roles | `nominal_frequency_hz/basis/origin`, `window_mode`, `sign_convention` |
| `reactive_power` | Imaginary part of fundamental complex power; voltage/current roles | Same applicable power parameters |
| `apparent_power` | Magnitude of fundamental complex power; voltage/current roles | Same applicable power parameters |
| `three_phase_active_power` | Real part of summed fundamental complex powers; six alternating voltage/current positions | Power parameters plus `voltage_reference`, `voltage_reference_confirmed`, `phase_pairing_confirmed` |
| `three_phase_reactive_power` | Imaginary part of summed fundamental complex powers; same ordered roles | Same applicable three-phase parameters |
| `three_phase_apparent_power` | Magnitude of the sum, not sum of magnitudes; same ordered roles | Same applicable three-phase parameters |

## F. Formula and input-provenance presentation

The existing power expression helper contains legacy Unicode harmonic/index glyphs rather than the shared rich electrical-symbol markup. For this surface, the explicitly permitted faithful-description fallback avoids inventing a new formula renderer or changing the legacy helper. Structured operands remain visible. Three-phase power does not retain a phase-display/context snapshot; positions are labelled generically as saved phase positions, without inventing A/B/C or R/Y/B assignments. L-L retains its actual `phase_display` snapshot and uses the shared true-subscript/rich-label helpers.

Subtraction retains its actual ordered operands, addition retains repetitions, and chained calculations retain their direct calculated input. The separate recording list deduplicates original leaves by stable source ID. Missing leaves and cycles remain Unresolved Sources, without a new engineering verdict. Display aliases update both the name and formula; a differing creation name is retained separately. System symbols use shared notation; source/custom names remain untouched. True subscript glyph geometry is asserted in both themes at both approved sizes.

## G. Frequency, timing, PU and measurement references

Saved frequency, declared intent and saved origin remain distinct from current recording frequency. Own and inherited backend staleness are displayed as historical saved results, while an explicit-frequency result can remain frequency-current after the recording changes. No stale dependency reported is deliberately narrower than a universal Valid label. Missing historical intent is Not recorded; equality of numerical frequencies never determines intent.

Current timing uses only the backend compatibility state; incompatible results remain inspectable without bypassing waveform/input gates. Current result-owned PU resolution supplies its own base, measurement side, reference side and verification. Manual, Automatic and Unassigned Current configurations revalidate on return. Shared verification explanations retain converted-base/ratio provenance when actually supplied by this result's resolution; no operand CT/VT setting is attributed to the result. Unknown, Unverified, blocked/unavailable and missing data remain explicit. The backend continues to refuse a newly configured Unknown-side manual base. A separately labelled historical response fixture verifies legacy Unknown/Unverified display without bypassing that writer. Input waveform form is current direct-input metadata; canonical `unknown` displays Unknown, while absent metadata displays Unavailable.

## H. Metadata lookups, selection and lifecycle

Definition, inputs, timing, calibration, aliases and provenance require **no new request**. PU resolution genuinely needs the existing result-specific metadata endpoint: the definition does not carry a live base/side/verification record and borrowing one operand's settings would be incorrect. Current nominal frequency uses the existing shared cache where present; otherwise the existing per-recording nominal-frequency GET supplies it. The builder's frequency loader can reapply form authority/eligibility, so inspection must not invoke it merely to select a channel.

Both resources are read-only metadata, never waveform/eligibility/calculation endpoints. A bounded view response cache contains raw server responses/pending requests only, not a second calculated definition or engineering resolver. Repeated rendering/selection reuses requests. Relevant catalogue metadata changes, NF notifications, workspace reset and page/bridge return invalidate the appropriate lookups; rename-only updates do not refetch. Request generations, workspace/selected identity and abort signals fence late results. Failures render Unavailable with no retry loop/polling; a later explicit selection/page entry or authoritative metadata refresh can revalidate.

Current values are visibly distinguished from saved parameters. The existing NF notification already reloads definitions and the shared frequency cache; inspection consumes those current authorities and never recalculates or changes saved parameters. PU data is current workspace presentation/configuration, not immutable creation-time evidence. Metadata mutations through existing UI are observed via catalogue notifications or revalidation on return; no out-of-band backend polling is added.

## I. Styling and responsive layout

One neutral Channel Information card uses Recording Details label/value classes and compact responsive logical columns. No extra title bar, subgroup cards, Edit/Delete or decorative badges. The lower waveform section remains its exact placeholder. Panel headings, search fields, rows, filters, buttons, card internals, metadata labels/values, focus/hover states and scrollbar styles continue to use existing application definitions. No global CSS or shared Recording Details class is changed.

The renderer reads `wwCcNavigator.selectedId` and existing `ww-cc-selection-change`, resolves the latest canonical definition, and retains no competing selected engineering model. Hidden selections stay inspected. Operation selection has no effect. Catalogue/presentation/reset changes update only this card; removed selection and initial empty state are distinct. Provenance is obtained from the navigator's single cached projection, preserving its incomplete/cycle handling. Late metadata responses cannot replace a newer selection. Reset clears selection/cache; navigation and legacy return retain selection and revalidate current metadata.

[DECISION — owner supplement] The previous fixed 260px first column is superseded by **260px default/minimum, nominal 500px maximum constrained by space**. Four independent neutral surfaces retain the three functional columns: Calculated Channels, Operations, and two stacked right cards. All four use the existing neutral card's 12px radius, 1px theme border and panel background. Workspace outer padding is the existing RD body 12px 16px; horizontal/vertical gaps are the existing 10px card gap. Right-column padding becomes zero and individual card bottom margins become zero because the parent gap supplies separation. These are intentional outer-layout deviations authorized by the supplement, not internal-control restyling.

Actual first-column maximum is `min(500, inner workspace width − Operations width − 2 × 10px gaps − 300px right minimum)`, bounded below by 260 when the three columns fit. At approved desktop sizes Operations remains 280px. Existing compact behavior below 1100px retains 220px Operations; first-column minimum is now 260px. When even 260 + Operations + gaps + 300 cannot fit, the existing stacked presentation is used with its 200–320px list panels and no resize handle. The 300px right minimum derives from the accepted shell's usable-right-width check and remains a provisional UAT choice. The resulting fallback threshold is space-driven rather than allowing overlap.

| Viewport | Default columns: navigator / Operations / right | At nominal widened width |
|---|---|---|
| 1440×1000 | 260 / 280 / 796px | 500 / 280 / 556px |
| 1280×800 | 260 / 280 / 636px | 500 / 280 / 396px |
| 900×800, collapsed navigation | 260 / 220 / 316px | 276 / 220 / 300px |
| 640×800 | Stacked | Handle hidden; no horizontal overflow |

The separator uses a 10px interaction area within the existing gap, col-resize cursor, theme-accent hover/active line and inset keyboard focus. Pointer capture is released on up/cancel/lost capture/Escape or leaving the workspace. Cancellation retains the last committed width. Movement coalesces CSS writes with requestAnimationFrame; it does not reconstruct metadata. Arrow keys move 10px, Home selects minimum and End selects current maximum. An in-memory requested width survives search/filter/sort, expansion, channel/operation selection, normal navigation and legacy return. A smaller viewport clamps the effective width; returning to a larger viewport restores the request. Genuine workspace reset restores 260px. No persistent storage is added. Spacing, minimum right width, keyboard step, cancellation and reset choices remain reviewable in owner UAT.

## J. Performance and network observations

Selection uses the canonical definition Map and the navigator's cached provenance, not a catalogue scan. Forty cached selection changes in the final affected-case rerun measured **1.46ms mean / 3.00ms maximum** in local Chromium with concurrent verification workers (earlier final-50 run: 1.90ms / 3.00ms). These are local frontend observations, not universal guarantees or backend calculation benchmarks. Operations mutations and catalogue scans during that probe were zero. Existing hundreds-of-chained-rows regression also passes.

The all-14 selection monitor permits only exact existing PU-resolution and nominal-frequency GET paths. It observed zero calculation POSTs, waveform requests or changes to displayed waveform identity. Browsing back to cached channels makes no duplicate lookup. Rename/search do not fetch. During each desktop drag probe, API requests, catalogue scans and Channel Information subtree mutations were all **zero**. No new engineering registry or waveform viewport exists. Raw response caching is bounded to 48 entries, fenced by workspace/generation/request identity; failed metadata has no retry loop and can recover on a later selection or page entry.

## K. Files modified

Exactly **18 paths**, all uncommitted and unstaged relative to Slice 1C closure:

- Production: `frontend/index.html`, `frontend/calculated-channels-shell.css`, `frontend/calculated-channels-navigator.js`, new `frontend/calculated-channels-information.js`, new `frontend/calculated-channels-layout.js`.
- New tests/support: `browser-tests/calculated-channels-information.spec.js`, `browser-tests/calculated-channels-information-authority.spec.js`, `browser-tests/calculated-channels-layout.spec.js`, `browser-tests/support/calculated_channels_information.js`, optional `browser-tests/support/slice1d_demo.cjs`.
- Narrow regression adaptations: `browser-tests/calculated-channels-shell.spec.js`, `browser-tests/calculated-channels-navigator.spec.js`, `browser-tests/calculated-channels-navigator-visual.spec.js`, `browser-tests/calculated-channels-operations.spec.js`, `browser-tests/calculated-channels-operations-visual.spec.js`, `browser-tests/calculated-channels-ic01.spec.js`, `browser-tests/calculated-channels-ic01-enabled-visual.spec.js`.
- This report: `docs/project-memory/CALCULATED_CHANNELS_UI_SLICE_1D.md`.

Existing layout probes exclude the new absolute separator when measuring three functional columns; the 900px first-column expectation becomes 260 rather than 220; outer spacing expectations reflect the explicitly approved supplement. Navigator passive browsing permits only the two justified metadata GETs. Operations independence waits for inspection's pending PU metadata before taking its baseline. IC-01 gains timing/inspection assertions. No unrelated functional, numerical or engineering expectation is relaxed. Runtime data, dependencies, screenshots, logs, gallery and protection manifests remain ignored.

## L. Engineering protection evidence

`.local-data/slice1d-evidence/candidate.json` fingerprints all 18 paths and records the checks. Backend tree **`5a1a23393b4fd1d760c99c3f6e408ec4811ad84a`** equals pinned main. The complete backend, tests/goldens, shared theme/config/entrypoint, Compose/workflows/deployment scripts, Operations and bridge JavaScript, global inline CSS and all inline engineering JavaScript are unchanged. HTML outside the foundation and two new asset includes is mechanically identical to Slice 1C closure. Historical accepted reports and shared CURRENT_STATE/HANDOFF/DECISIONS remain unchanged.

The original feature worktree is clean at `aabcf66c3f165add50d0d50af8617b3a2cbf7a10`. No unpublished RMS candidate is integrated. Scope, syntax, staged/unstaged whitespace and empty index checks pass. Final fetch remains pinned to `f120f9b`; no branch integration occurred. Existing independent numerical assertions, CT/VT, PU/reference checks, NF intent/staleness, timing gates, RMS prerequisites, phasor/power behavior and saved-result semantics are protected. No engineering policy changed.

## M. Regression verification and development attempts

| Newly executed verification | Actual result | Ignored local log |
|---|---|---|
| Final accepted 1A/1B/1C shell/navigator/Operations, NF-enabled style comparisons and new 1D authority/layout cases | **50 passed**, 0 failed/skipped, 3.0min | `slice1d-final-browser.log` |
| Final metadata/visual refresh after Unknown-form correction and reuse of the shared PU base formatter | **13 passed**, 0 failed/skipped, 55.8s | `slice1d-metadata-format-final.log` |
| Existing engineering/management/preview/presentation/Current-PU/L-L/power/catalogue/Recording Info, NF-3E and IC-01 | **133 passed / 1 failed**, 7.4min; failed unchanged case rerun below | `slice1d-compatibility.log` |
| Unchanged Recording Info first-load settling case, isolated recovery | **3/3 passed**, 24.8s | `slice1d-recording-info-recovery.log` |
| All 71 existing frontend static guard files | **2,255 passed / 38 skipped / 5 setup errors**; errors recovered below | `slice1d-static.log` |
| Entire affected static file with fresh worktree-local pytest temp directory | **61 passed**, including all five setup-error cases | `slice1d-static-recovery.log` |
| Optional populated demo, including stale-frequency mode and own-workspace cleanup | Passed | `slice1d-demo-check.log` |
| Protection, syntax, empty index and `git diff --check` | Passed; manifest refreshed after report | `slice1d-evidence/candidate.json` |

This establishes **184 distinct passing browser scenarios** (50 plus the 134 compatibility identities, with the single failure passing three isolated repetitions) and **2,260 distinct passing static cases / 38 existing skips** across the initial run and targeted setup recovery. Reruns are not added to distinct counts. The 38 unchanged POSIX entrypoint skips require `sh`, unavailable here. Existing six FastAPI/Starlette/relay-regex warnings and the CLI NO_COLOR/FORCE_COLOR warning remain disclosed. No assertion, tolerance, skip or expected numerical value is weakened.

The Recording Info failure observed draw count 4 after recording 2 during the existing 1200ms settle check under concurrent load. Its application code/test were not changed. Three isolated repetitions passed; this is a residual timing sensitivity, not proof of a fixed unrelated defect. Static setup errors were WinError 5 accessing the pre-existing Windows pytest temp root; rerunning the affected file with `--basetemp ../.local-data/slice1d-pytest-recovery` passed. Initial and recovery logs are preserved. The prior affected-case run (`slice1d-metadata-final.log`) also passed 13/13 in 56.3s; the final 55.8s run refreshed screenshots after reusing `wwPuBaseText`, avoiding an independent numeric-format convention and excessive float digits without changing the backend value.

Earlier development attempts are retained rather than counted as final successes: the first two-case inspection run had one wrong test-driver rename function (corrected to the existing shared rename API); an all-14 helper initially omitted `calculated-channels` from the readiness URL (four setup failures, corrected); layout comparisons initially selected an unsuitable frequency-only recording/card or read before its async render (corrected to the full fixture by stable source ID and an explicit visibility wait). Current-PU fixtures initially lacked confirmed groups, then attempted the now-forbidden Unknown-side manual base: both were genuine backend refusals, preserved as guarded behavior; the final real test uses confirmed groups and Primary-side bases, and tests the Unknown refusal separately. A historical response fixture is explicitly labelled as such. One glyph probe ran during metadata replacement and measured a detached glyph (NaN); it now waits for settled metadata before measuring unchanged true-subscript geometry. A resize test initially invented a default builder operation; it now captures and compares the actual initial state. Final review corrected canonical waveform-form `unknown` to Unknown, retaining Unavailable for missing metadata.

Scope is the relevant accepted frontend/static and engineering browser regression, not the entire release suite or a new numerical requalification. IC-01's accepted full backend result remains historical evidence; its protected payload has not changed. Owner recordings, cross-browser/OS release qualification, full release suite and large owner-data benchmarks were not run. The authority matrix was written before production edits; test fixtures never become engineering authority.

## N. Local owner UAT

Application: **http://127.0.0.1:31543/index.html**. Backend: **http://127.0.0.1:31542/health**. The primary owned loopback pair remains running with explicit local NF and BEN test flags. Deployment defaults are untouched. The separate default-off 31544/31545 pair passed the existing gate scenario and was stopped through its own control endpoint. Owner/browser recordings are not preloaded or modified.

Evidence gallery: `.local-data/slice1d-evidence/index.html`. It contains original-size paired Recording Details/default Calculated Channels screenshots for both themes and approved sizes, 500px long-name probes, L-L subscripts, 900px/640px fallbacks, computed-style JSON, inspection measurements and candidate fingerprints. Default views, wide/narrow states and their Recording Details counterparts were visually reviewed as well as measured. Accepted earlier slice galleries remain historical evidence.

```powershell
cd <repo>\.local-data\calculated-channels-ic01
# Only if the owned pair is not already running:
.\backend\.venv\Scripts\python.exe browser-tests/support/ic01_runtime.py start --nf-enabled --ben5k-enabled
# Optional separate synthetic populated browser; close it to delete only its demo:
node browser-tests/support/slice1d_demo.cjs
# Optional historical/stale saved-result variant (recording 60Hz, saved 50Hz):
node browser-tests/support/slice1d_demo.cjs --historical
```

The demo creates 16 actual saved results covering all 14 operations from three synthetic repository recordings: ordinary/chained/factor/ordered/repeated/multi-source results, RMS recording-following/explicit/Current variants, ROCOF, R/Y/B L-L, and all six power operations. Their engineering metadata is returned by the existing APIs; values are synthetic test data, not owner measurements. Legacy Unknown/Unverified/malformed/cycle response fixtures remain automated display-only tests rather than purported current engineering results.

Focused owner checklist — all pending:

- [ ] Compare default four-card layout with Recording Details in Light/Dark at 1440×1000 and 1280×800, 100% zoom. Confirm density, typography, gaps, card surfaces and lower waveform placeholder.
- [ ] Select simple, factor, subtraction/repeated operands, RMS, ROCOF, L-L and all six power results. Check saved method/parameters, units, direct-input order and generic power phase positions; inspect L-L true subscripts.
- [ ] Check chained and cross-recording provenance, duplicate recording labels, aliases/creation names and unresolved examples. Confirm direct operands are not flattened or deduplicated.
- [ ] In historical demo, compare stale recording-following RMS at saved 50Hz/current 60Hz with explicit-frequency RMS. Confirm no recalculation or universal Valid claim. Review timing/PU/reference states and limitations in the automated evidence.
- [ ] Filter/search/sort/collapse a selected result out of view; inspection retains it. Select an operation independently. Navigate away/back and through existing tools; selected channel and chosen width remain.
- [ ] Drag narrower/wider to 260/500 bounds; use arrows/Home/End, Escape and cancel/release. Confirm Operations remains 280px at desktop sizes, metadata wraps, long names benefit, and right column remains usable.
- [ ] Resize browser to 900 and 640, then restore; check dynamic clamp/stacking and remembered requested width. Review provisional right minimum, spacing, keyboard step, cancellation and reset behavior.
- [ ] Scroll lists and inspection independently; headers/actions stay fixed and the document does not acquire horizontal overflow. Start New Workspace with the existing confirmation; selection clears and width returns to 260px.

## O. Missing metadata, limitations and provisional decisions

No result sample rate, elapsed start/end or duration is exposed by the saved-definition contract. Historical creation override acknowledgement and power phase/context snapshots are not persisted. These omissions would need separate backend authorization if the owner requires them; this slice neither invents them nor changes APIs. A direct input's current form is not represented as immutable creation-time evidence. Current PU resolution may be unavailable when its existing timing/reference gate refuses it; inspection does not bypass the gate.

Power uses faithful descriptions plus structured inputs rather than a new formula renderer. Raw server-cache capacity 48, neutral card grouping, 220px minimum metadata grid track, 10px gaps, 12px 16px outer padding, 300px right minimum, 10px keyboard step and reset-to-default behavior are presentation choices derived from application conventions and explicitly provisional for UAT. Extremely long definitions can increase card height and require existing right-column scrolling; text is wrapped rather than shrunk below application typography. Width is document/session-only. External/out-of-band PU mutations are not polled; normal metadata events and page/bridge return revalidate.

## P. GO/HOLD recommendation and stop

**GO for local Slice 1D owner UAT.** The final affected-case rerun passed. Automated acceptance is not owner acceptance. **HOLD committing/staging Slice 1D, Slice 1E, Layer 2, newer-main/unpublished RMS integration, push, rebase, remote merge and deployment.** The legacy bridge and lower placeholder remain. Consolidated NF follow-up owner UAT stays separately deferred. No engineering policy changed. Complete local handoff and stop.

## Owner acceptance and Slice 1D closure — 30 November 2026

[DECISION] Authority: the owner's "Slice 1D Closure and Slice 1E Implementation Authorization". Owner UAT **PASSED WITH NON-BLOCKING OBSERVATION**. Channel Information, four independent card surfaces, three-column architecture, constrained 260–500px navigator resizing, Operations and the overall card design are accepted.

[DEFERRED — candidate Slice 1F] The owner observed redundant Channel Information metadata. This does not block closure. Review redundancy during Layer 1 integrated refinement, provisionally Slice 1F. Do not remove, consolidate or redesign these fields in Slice 1E. If metadata height limits waveform usability, report measured geometry and screenshots for later review. No Slice 1F work is authorized.

Closure review at `cde88a6646fe7a4e6508a23eb7e1dd664dbc2f92` checked the complete 18-path scope in K, its accepted card/resizer implementation and the authority matrix/all-14 inventory. Initial failures, corrections, segmented passing coverage and limitations remain above. Review caught a test-driver encoding typo: the Operations independence wait said `Loading?`, while production emits an ellipsis. It now uses the exact Unicode escape `Loading\u2026`; no application behavior or assertion is weakened. The focused unchanged independence scenario is rerun before commit and its result is recorded in the Slice 1E handoff.

Backend tree `5a1a23393b4fd1d760c99c3f6e408ec4811ad84a`, inline engineering/global CSS, shared theme/config/deployment assets, accepted bridge and Operations JavaScript remain protected. `git diff --check` passes. Runtime data, dependencies, screenshots and logs remain ignored and excluded. The primary owned 31542/31543 runtime is healthy, development-only, with local NF enabled; deployment defaults and other worktrees are untouched. Final read-only origin fetch remains at `f120f9b`; no integration occurs.

The dedicated local closure commit contains exactly the 18 paths in K and this acceptance record. Its full SHA and committed inventory are reported in the subsequent Slice 1E record, avoiding a self-referential SHA here. Message: `feat(calculated-channels): implement channel information and resizable card layout (Slice 1D)`. The commit is not pushed. The owner authorizes Slice 1E saved Calculated Waveform Inspection only; its changes must remain uncommitted/unstaged pending owner UAT. Slice 1F, Layer 2, redundancy refinement, backend engineering changes, newer-main/unpublished Claude integration, push, rebase, remote merge and deployment remain unauthorized. No engineering policy changed.

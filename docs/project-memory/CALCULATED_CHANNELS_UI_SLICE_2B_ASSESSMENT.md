# Calculated Channels - Slice 2B-A eligibility and selector assessment

Date: 2026-12-02 (Asia/Kuala_Lumpur). **Assessment only; owner review pending.** No functional 2B-B/2B-C implementation, engineering change or integration is authorized by this report.

**Final assessment status: OWNER ACCEPTED; Slice 2B-A closed. Section O records the bounded 2B-B authorization and supersedes the earlier pending-review wording and grouping recommendation. Other open engineering/operand decisions remain deferred.**

Labels: **[FACT]** source/runtime/Git evidence; **[DECISION]** existing owner direction; **[PROPOSAL]** recommendation requiring review; **[OPEN]** unresolved contract or UX choice. Source references S01-S18 below distinguish backend validation, existing frontend behavior and approved decisions. A backend acceptance capability is not by itself permission to change an approved UI restriction.

## A. Slice 2A acceptance and checkpoint

**[DECISION] SLICE 2A OWNER UAT PASSED; accepted and closed.** Dedicated local acceptance commit:

**`2ea8a027a737c01bb770acbd6363b2ca1640c5b0`**

`feat(calculated-channels): complete Layer 2 workspace foundation (Slice 2A)`

Exactly seven committed paths:

1. `frontend/index.html`
2. `frontend/calculated-channels-editor.css`
3. `frontend/calculated-channels-editor.js`
4. `frontend/calculated-channels-editor-layout.js`
5. `browser-tests/calculated-channels-editor.spec.js`
6. `browser-tests/calculated-channels-editor-layout.spec.js`
7. `docs/project-memory/CALCULATED_CHANNELS_UI_SLICE_2A.md`

**[FACT]** Before closure, all seven fingerprints matched the final vertical-investigation candidate manifest. Only the closure report changed; all application/test bytes remained as verified. Scope/Node syntax/whitespace checks passed. The commit is 977 additive lines across the seven paths; the working tree and index were confirmed clean immediately afterwards. No 160px implementation existed or needed reversal. No push occurred.

**[DECISION]** The final owner instruction retains both waveform-card minima at **260px**, default **50:50**, gap **10px**, and accepts reduced short-viewport travel as a layout limitation, not a controller defect. It supersedes the previously proposed/authorized 160px refinement. The complete historical initial foundation, missing-resize correction, vertical investigation, actual geometry and segmented tests are preserved in [Slice 2A, section S](CALCULATED_CHANNELS_UI_SLICE_2A.md#s-final-owner-acceptance-and-local-closure-2026-12-01). Chart readability can be reassessed in separately authorized 2D/2E work.

Historical verification is not summed: initial foundation 228 distinct browser passes (before resizing); correction 78 across its segments; final investigation 38 browser/90 relevant static passes plus 24 live contexts/88 captures. The different candidates were not one uninterrupted run. The earlier 2,260-static/38-platform-skip runs remain historical, not new execution claims. No application candidate changed after the final verification, so closure required final protection checks rather than another full release run.

## B. Repository, engineering target and IC-02 reassessment

**[FACT]** Worktree `<repo>\.local-data\calculated-channels-ic01`, branch `integration/calculated-channels-ic01`, remote `https://github.com/myza81/oruxa-powerwave.git`. Read-only `git fetch origin` confirms **origin/main/pinned engineering baseline `f120f9bc40c7a2a84b4b21f30df27d97cf61f285`**. HEAD is eleven ahead/zero behind it after 2A acceptance. Backend tree remains **`5a1a23393b4fd1d760c99c3f6e408ec4811ad84a`**. Accepted Layer 1 is **`a1a3aa3960596620090615d6ef3b096440639473`**; IC-02 is **`a3074f8274cedb638435644a1b999efa40bbf586`**. No newer main or concurrent work was integrated.

Read-only concurrency evidence, compared with [IC-02](CALCULATED_CHANNELS_UI_IC02_ASSESSMENT.md), is unchanged:

| Workstream | Actual HEAD / working state | Acceptance and applicability |
|---|---|---|
| RMS R0 | `9f45913c9ed1c3d8033ee2f7b2024a9605142fc7`, clean; ancestor of main | Shared RMS prerequisites/form classification already present in target. Reuse it; no new integration. |
| RMS R1 | `b79762ca26f983fa8fa0f827d79734868de20af7`, clean; two unpublished commits beyond main | R3's committed report explicitly records owner acceptance of R1 functional `dbf49d5`/documentation `b79762c`, with qualifications. Batch **display** eligibility is not integrated here and is not a general calculation selector validator. Its 1-64 unique-reference request bound is not an arithmetic operand-count limit or permission to deduplicate draft operands. |
| RMS R3 | `7e9bc19e58d631f7ae3e9c310a0323b3e429de5b`, clean; four unpublished commits beyond main | Report says locally verified/stopped for review. Its recorded design approvals do not prove final implementation acceptance or authorize integration. Adds cache/governor, not an all-operation eligibility API. |
| RMS R2 | Same `7e9bc19...` committed HEAD; **17 dirty paths** | Dirty waveform/cursor/peak/annotation representation and service changes are not accepted engineering target evidence. Inspected read-only; not copied or used. |
| NF UI refinement | `5f335291a8f324ad719e7d82f05d0a10b40d1fc3`, clean; ancestor of main | Already included. NF remains PASS WITH CONDITIONS with consolidated follow-up owner UAT deferred; no new NF assessment or kernel change. |
| PU migration | `848819a034738f77f8df0db6744486f3c422ec91`, clean; ancestor of main | Canonical records accept/freeze migration and DEC-219. No new PU integration required. |
| Original calculated-channel feature | `aabcf66c3f165add50d0d50af8617b3a2cbf7a10`, clean | Preserved independently; not edited. |

The R1/R3 reports were actually opened; the R3 document explicitly records R1 acceptance and separately says R3 awaits owner review. Successful tests and branch names are not acceptance evidence. Raw snapshot: ignored `.local-data/slice2b-assessment-evidence/workstreams.json`.

| IC-02 condition / area | Reassessment for 2B | Consequence |
|---|---|---|
| Registry, fixed operation launch, accepted draft/layout | Unchanged; 14 frontend operation identities; L-L has a separate backend request family | Consume accepted operation ID; never create another operation registry or make operation mutable inside the session. |
| Shared catalogue | Existing availability/identity/update/reset contract is usable (S11-S13) | 2B-B can derive a browsing projection; it must include original and calculated analogs. |
| Cross-recording timing | Backend supports proven sample-instant equivalence; legacy arithmetic UI is more restrictive (sections E/F) | Owner review required for the new selector's policy and when authoritative validation occurs. No legacy fix now. |
| RMS | Existing calculation eligibility permits acknowledged unsuitable/uncertain form; R1 display eligibility does not | Do not use display eligibility as a hard calculation-input filter. No R1/R2/R3 integration is required for catalogue-only 2B-B. |
| NF intent/staleness | Central accessor plus direct/transitive frequency staleness are in target (S06/S07) | Preserve recording-following vs explicit intent, usable/mixed refusals, historical inspection and no silent recalculation. |
| PU, groups, CT/VT, calibration | Accepted resolvers and physical-calibration authorities remain; operation purposes differ (section D) | Do not equate missing PU base/group membership with unusable ENG input, or transform measurements based on display configuration. |
| Generic read-only operand validation | No general endpoint found in current router inventory (section F) | Full up-front eligibility cannot honestly be manufactured by the browser. A new backend contract would need separate authorization. |
| Unregistered calculation preview | Still absent; persisted Create/list/result reads are not draft preview | Remains a separately governed 2E dependency, not a reason to implement Create/delete simulation in 2B. |

**[FACT] No new owner-accepted engineering change since IC-02 was found that requires integration for 2B-B presentation.** **[OPEN]** Authoritative contextual validation for arbitrary selected operands is a concrete capability gap, not a reason to merge unrelated RMS work. Any eventual engineering integration must be separately scoped, authorized and verified against then-current accepted contracts.

## C. Source-verified all-14 operation requirement matrix

The frontend registry contains 14 operations; the generic backend create schema/domain contains 13 because L-L uses its dedicated context endpoint (S01/S02/S04/S05/S11). The following tables are complementary; shared rules D1-D5 apply to every relevant row and are part of the matrix.

### C1. Quantity, cardinality, order, repeats, roles and input kind

`Source/Calc` means original analog ChannelRef or a saved calculated ChannelRef, subject to the gates below. It does not include digital channels or a plotted/reduced/RMS display representation. `No explicit maximum` reports actual list/schema/service behavior, not a proposed UI cap.

| Operation | Source-verified quantity / input form | Min / max operands | Ordering and repeated identities | Roles, original/calculated and primary authority |
|---|---|---|---|---|
| `reverse_polarity` | Any resolvable analog-like quantity; no operation-specific quantity whitelist | 1 / 1 | Single operand; replace rather than append | No V/I/phase role; Source/Calc; generic creation S01/S03 |
| `absolute_value` | Same generic analog-like scope | 1 / 1 | Single operand | No V/I/phase role; Source/Calc; S01/S03 |
| `multiply_constant` | Same generic analog-like scope; separate finite dimensionless `constant` | 1 / 1 | Single operand | No V/I/phase role; Source/Calc; parameter validation in S03, forms remain 2C |
| `addition` | Analog-like inputs satisfying exact-unit/fallback-type compatibility D2 | 2 / no explicit maximum | Ordered request retained; **repeats explicitly allowed**; do not deduplicate even though addition is commutative | No electrical role/phase constraint; Source/Calc; `MULTI_OPERATIONS`, `units_compatible`, generic creation |
| `subtraction` | Same compatibility as Addition | 2 / no explicit maximum | **Ordered left-associative** first minus every subsequent input; repeats allowed | No electrical role/phase constraint; Source/Calc; S01/S03 |
| `rms` | Any resolvable analog-like input; metadata-first form/detector assessment, not a V/I-only creation whitelist | 1 / 1 | Single operand | Source/Calc; unsuitable/already RMS/magnitude or uncertain input requires explicit existing `override`; hard prerequisites cannot be overridden; S03/S04 |
| `rocof` | Frequency identified by authoritative engineering type is suitable; Undefined is uncertain; other known types are not-frequency but override-only | 1 / 1 | Single operand | Source/Calc; backend has no additional unconditional Hz-unit parser in this eligibility branch; do not invent one or remove the explicit acknowledgement contract; S03 |
| `line_to_line_voltage` | **Instantaneous phase Voltage magnitudes**, excluding angle/already L-L/RMS-magnitude-only representation; context resolves phase roles | **One Engineering Context request**; 2 resolved roles for a pair, 3 for All Three | Fixed AB=A-B, BC=B-C, CA=C-A; no hand-picked operand array or repeat UI | Context-resolved Source/Calc refs; canonical `Va/Vb/Vc` roles; dedicated readiness/create; S02/S05/S06; DEC-115 rejects manual phase pickers |
| `active_power` | Voltage/Undefined in first slot, Current/Undefined in second; recognised voltage/current units; native instantaneous-sample engine, not an RMS-phasor-input path | 2 / 2 | Fixed `[voltage,current]`; no separate duplicate-ref predicate in this branch, but both role/unit requirements still apply | Source/Calc can resolve; no single-phase same-phase or context-equality creation predicate; S03, DEC-202 |
| `reactive_power` | Same single-phase input contract | 2 / 2 | Same ordered roles; no arithmetic-style reorder between roles | Source/Calc; S03; fixed Mvar output |
| `apparent_power` | Same single-phase input contract | 2 / 2 | Same ordered roles | Source/Calc; S03; fixed MVA output |
| `three_phase_active_power` | Three phase-to-neutral Voltage/Undefined and three Current/Undefined slots, recognised units, corresponding phase assignments | 6 / 6 | Fixed alternating `[V1,I1,V2,I2,V3,I3]` **slot order**; all refs distinct; duplicate known phase tokens within V or I sets reject | Source/Calc in manual request; authoritative convention/pair/context/reference checks; S03, DEC-208 |
| `three_phase_reactive_power` | Same six-slot contract | 6 / 6 | Same order/distinctness | Source/Calc; same phase/reference gates; fixed Mvar output |
| `three_phase_apparent_power` | Same six-slot contract | 6 / 6 | Same order/distinctness | Source/Calc; fundamental vector apparent power, same gates; fixed MVA output |

The numbered V1/I1 slots in the power request describe alternating phase positions; they are not permission to label them as sequence quantities. Future UI must use authoritative context/pairing display convention and shared electrical-label helpers, with generic phase-slot wording where authority is unresolved (DEC-117/118). No channel-name phase detector belongs in the selector.

### C2. Timing, frequency, references, history and feature gates for every operation

Key: **G** = generic creation physical-calibration/existence/dependency/staleness gates D1; **T** = shared `timebases_aligned` proof plus transitive retained-result validity; **F0** = no operation-specific release switch found in current create/readiness routes; existing NF Manual/BEN import gates remain independent and unchanged. All rows preserve workspace ownership and reject actual stale calculated inputs for new calculations; an old creation date alone is not a rejection rule.

| Operation | Timing compatibility | Frequency-related eligibility | Measurement/reference and historical-input rules | Existing authority / gates |
|---|---|---|---|---|
| `reverse_polarity` | One input; a Calc input still validates its whole ancestry | No own frequency parameter; inherits ancestor staleness | ENG calculation does not require PU base/group configuration; G | S03/S07/S08; F0 |
| `absolute_value` | Same unary rule | Same inherited-only frequency validity | Same G; no CT/VT or PU conversion added | S03/S07/S08; F0 |
| `multiply_constant` | Same unary rule | Same inherited-only validity | Same G; scalar does not become a measurement/reference transformation | S03/S07/S08; F0 |
| `addition` | T for first operand against every other; same source is a structural fast path | No common-NF gate for this arithmetic operation; stale ancestors still block | D2 exact units; lack of Voltage PU representation may make result PU unavailable without invalidating ENG arithmetic | S01/S03/S07/S08; G, F0 |
| `subtraction` | Same T; display alignment/time-group membership is insufficient | Same arithmetic frequency rule | Same D2; generic voltage subtraction is not automatically the dedicated L-L operation | S01/S03/S07/S08; G, F0 |
| `rms` | Unary/ancestry validity; duration/density on full-resolution input axis | Valid finite 1-1000Hz parameter; explicit vs recording-following intent; following frequency must agree with usable authority. Form verdict/override + hard window prerequisites | Existing `rms-eligibility` is a form precheck, not proof of all G/hard creation checks. Historical explicit results are not stale merely because recording NF changes | S03/S04/S07/S09; G, F0 |
| `rocof` | Unary/ancestry validity; usable contiguous intervals, supported centered window and sufficient data | Input is the measured frequency series; **no separate nominal-grid-frequency parameter**. Existing acknowledgement on uncertain/non-frequency types | At least three finite samples; supported window spans enough usable intervals and yields a finite result. Treat Null as Zero is rejected; other data policies remain backend-owned | S01/S03; G, F0 |
| `line_to_line_voltage` | Per-pair T plus shared role-resolution/readiness checks | Shared Phasor readiness resolves common usable reference frequency for selected Voltage roles/form checks; no new frequency choice in L-L request | Strict shared engineering-calibration preflight, magnitude/representation/role ambiguity checks; selected-output readiness, no override of rejected representation; D3 | S05/S06/S07; F0; **not** interchangeable with G's exploratory-calibration policy |
| `active_power` | T between V and I, including ancestry | One agreed usable effective recording frequency via central accessor; duration/density; following provenance/staleness | Recognised SI-scalable V/I units; no mandatory PU base, Measurement Group or CT/VT selection fields in request; G | S03/S07/S09; F0 |
| `reactive_power` | Same two-input T | Same common-NF policy | Same role/unit/reference contract | S03/S07/S09; G, F0 |
| `apparent_power` | Same two-input T | Same common-NF policy | Same role/unit/reference contract | S03/S07/S09; G, F0 |
| `three_phase_active_power` | T across all six, then electrical identity/phase confirmation | All grounding recordings must agree; no first-input NF shortcut; following staleness | Phase-to-neutral; L-L evidence hard-rejected; uncertain reference requires confirmation; multi-source/context or uncertain convention requires pairing confirmation; confirmed mismatch/duplicate never overridable | S03/S07/S09, DEC-208 D-J/M; G, F0 |
| `three_phase_reactive_power` | Same six-input proof | Same common-NF policy | Same strict phase/reference requirements | S03/S07/S09; G, F0 |
| `three_phase_apparent_power` | Same six-input proof | Same common-NF policy | Same strict phase/reference requirements; no one-phase balanced substitute or alternative apparent-power definition | S03/S07/S09; G, F0 |

## D. Shared engineering rules and frontend/backend distinctions

### D1. Calibration, dependencies, stale and retained inputs

**[FACT]** Generic creation runs `assert_inputs_not_stale`, `_check_creation_authority`, then `_resolve_input`, before numerical evaluation/storage (S03/S07). Explicit Invalid calibration is rejected for every generic engineering type, including transitive source leaves. Missing BEN5K authority and blocked dependency traversal are explicit refusals. Unverified/not-assessed exploratory compatibility is retained; it is not a Verified claim. L-L instead reuses Phasor's `PURPOSE_ENGINEERING_CALCULATION` calibration preflight, which blocks Unverified as well as Invalid while preserving non-BEN not-assessed compatibility (S06/S10). A single universal browser predicate would get these different purpose contracts wrong.

All Source/Calc references are workspace-owned and must resolve. Calculated inputs use their retained full-resolution values, never their plot traces or view-mode values. Their transitive original inputs must still have compatible timing; missing/cyclic/malformed ancestry is not ignored. Generic cycle protection remains server-side. Repeated draft operand instances do not imply repeated saved channels or new dependencies being registered.

`frequency_staleness` derives current/stale state and causes on requests. Recording-following RMS and new power channels compare stored frequency against the relevant live recording authorities; descendants inherit all stale causes. Explicit historical RMS/older power results retain explicit intent. Stale results remain available for historical inspection but cannot seed new calculations (409 `stale_calculated_input`). Timing-incompatible retained results are a different state: definition metadata remains, but authoritative array access is refused with `incompatible_time_base` until compatibility is restored. Do not label a frequency-stale but inspectable result as physically current, or assume all historical channels are invalid.

### D2. Units, PU, CT/VT and engineering validity are distinct

**[DECISION/FACT]** `units_compatible` requires identical nonblank unit strings for generic multi-input arithmetic: V and kV are not auto-converted; a mixture of blank/known units rejects. If all units are blank, every known engineering type must agree, including rejection of known/Undefined mixtures; all-Undefined retains the existing permissive policy. When units are known and identical, differing broad type metadata is not an additional fallback rejection (S01 tests explicitly pin this). No selector-only type rule may narrow those cases without approval.

Power intentionally combines unlike dimensions using existing `parse_engineering_unit`, rather than generic unit equality. Its supported input units are whatever that existing parser proves for the specified V/I roles; no page-specific scale table. Existing frequency/duration/sampling functions and kernel safeguards remain authoritative. Some service comments describe phasor density while actual creation calls RMS prerequisite helpers; do not derive a new UI threshold from comments or change accepted thresholds (DEC-217 Amendment 2 preserves them).

PU configuration, sample measurement side, CT/VT transformation authority and physical calibration are different layers. The full [Per-Unit measurement model](PER_UNIT_MEASUREMENT_MODEL.md), including amendments, DEC-052/115/116, DEC-209/210 and frozen PU migration/DEC-219 remain applicable. An absent group/base or a PU-unavailable state is **not** a blanket reason to forbid an otherwise valid ENG arithmetic input. No inference of primary/secondary, automatic CT-primary PU base, voltage representation or physical conversion from units/names/display mode is permitted. Generic Voltage multi-input arithmetic and unary descendants with undetermined representation retain PU restrictions; dedicated L-L has declared representation. Current common-base/result-specific configuration stays with the existing resolver, never an input-selector base choice. Existing accepted CT/VT/nominal-voltage authorities (DEC-215/216/219) are not reopened by this assessment.

### D3. Fixed roles, automatic discovery and output sets

**[DECISION/FACT]** L-L accepts one Engineering Context and selected AB/BC/CA/All Three output. The backend resolves canonical roles, forms, ambiguity and readiness, then checks per-pair units/sample instants. All Three requires every pair and validates/evaluates everything before registering any output; three normal saved channels share a presentation batch ID. Manual phase pickers were explicitly rejected in DEC-115. The Available Channels surface may present resolved source provenance/readiness for this operation, but it must not silently replace the context workflow with generic channel additions.

Single-phase automatic V-I discovery and three-phase complete/incomplete sets come from existing `GET .../vi-pairs` (S14), which reads **original source analog channels**, not saved calculated channels. Discovery is identity matching, not complete calculation validation: it does not prove timing, calibration, nominal-frequency agreement or all data prerequisites. Absence from automatic suggestions is not an unconditional rejection of a manual Source/Calc reference. Automatic three-phase sets remain same-source only (DEC-208-M); cross-source manual assignment requires the explicit confirmation and all other gates. Preserve accepted automatic picker/locked-summary/manual fallback semantics (DEC-207 and DEC-208-N) unless owner explicitly approves an alternative for the new workspace.

Do not conflate **L-L All Three (atomic three outputs)** with the three power operations. Three-phase active/reactive/apparent power each creates one result through separate operations; DEC-208-P explicitly retains one-at-a-time creation, with no power Create All Three shortcut.

### D4. Existing frontend restrictions and genuine capability gaps

1. **Arithmetic source-ID heuristic:** legacy options disable differing `referenceSourceId`, and `wwCcValidateBuilder` also rejects more than one reference ID (S11). The backend allows distinct IDs when T proves sample equivalence. This is an existing UI/API capability mismatch, not evidence that timing policy should be relaxed. DEC-047's 2026-08-21 clarification explicitly calls the source filter a UX shortcut, not the real compatibility authority (S15).
2. **RMS:** the legacy explicit-frequency menu offers 50/60 plus recording-following authority; backend accepts its validated frequency range. Those presentation choices are not a licence to add new parameter controls in 2B or silently reinterpret intent. Existing RMS override is part of calculation creation; R1 display eligibility has no override and is V/I-only. They cannot be interchanged.
3. **ROCOF:** current frontend mirrors metadata-based warnings locally, while the backend re-derives `check_rocof_eligibility`; there is no standalone ROCOF preflight endpoint. Reusing the mirror as a new hard browser authority would duplicate policy. Preserve explicit-acknowledgement semantics and identify the proposed validation contract instead.
4. **Power input representation:** DEC-202 excludes an RMS-phasor-input path; the evaluator consumes instantaneous samples. Current power creation has type/unit/time/frequency/data checks but no separate `waveform_form` preflight like RMS/L-L. **[OPEN]** Do not read successful resolution of a calculated RMS channel as authorization for an unsupported RMS-phasor path, and do not invent a selector-only waveform detector to fix that gap. Owner review should define the shared authoritative representation check/qualification needed for the new power selector, preserving mathematics. No defect repair is performed here.
5. **General eligibility:** current list/channel metadata plus RMS form readiness, L-L readiness and V-I identity suggestions do not cover every contextual check for an arbitrary proposed ordered operand list. No generic operation eligibility/validate endpoint was found. The frontend cannot prove arbitrary cross-recording sample equivalence from summary timing alone.

### D5. Feature gates and no hidden automatic work

All 14 operation identities are present; generic create and L-L readiness/create have no new operation-release gate in this baseline. NF Manual override remains gated by existing development/settings authority; effective frequency is still resolved by the backend even when Manual controls are hidden. BEN import eligibility/physical-calibration safeguards remain separate. Unpublished RMS display runtime flags/admission errors are not automatically part of this target.

No proposed selector action, hover, filter, list render, expand or resize should evaluate a calculation, fetch waveform arrays, change display visibility or register a saved channel. Lightweight metadata/readiness work must be scoped to actual configuration needs, with cancellation/generation fences; no detector per hover/row or full-catalogue samples in the browser.

## E. Cross-recording timing assessment

**[FACT]** Domain `timebases_aligned` (S01) first accepts equal authoritative reference source IDs as a structural guarantee: one source owns one sample-time column and calculations retain the inherited axis. For different IDs it requires both effective UTC start epochs and equal elapsed-array shapes, then compares **`elapsed_a - elapsed_b + start_epoch_a - start_epoch_b`** to zero with `rtol=0`, existing **`3e-7s`** tolerance. This is the approved precision correction in **DEC-202 Amendment 1**; DEC-047's original 1e-9 text is historical, not a competing new threshold. No tolerance change is proposed.

Time Groups are a different authority for display organization: recorded-absolute sources can share a group because their intervals overlap transitively; elapsed-only sources normally remain independent groups. Shared group membership does not prove equal sample count or sample instants. Waveform manual alignment offsets/event t0 alter display placement, not the original arrays/absolute-instant calculation proof. Explicit per-session recording clock interpretation can change the effective epoch through `source_start_epoch`; it is legitimate timing authority and is validated per requesting session (S08). The new selector must not resample, crop, interpolate, add display offsets to samples, change timezone interpretation or group sources as a side effect of selection.

Confirmed current test examples, not fabricated owner-recording claims:

| Evidence | Compatible example | Incompatible example / implication |
|---|---|---|
| `TestTimeBaseCompatibility`, S16 | Two distinct sources, same absolute start, elapsed `[0,0.1]`, same units; Addition produces `[11,22]` | Same arrays with source start shifted 5s reject; different sampling intervals reject |
| `TestTimebasesAligned`, S16 | Same reference ID; distinct IDs with identical absolute instants; compensating elapsed/start differences are supported by the shared proof | Missing epoch, changed array shape, shifted instants or different intervals reject; equal count/rate is insufficient |
| Unix-epoch precision tests, S16 | One representable epoch ULP falls within existing 300ns tolerance | 50us/200us/1ms mismatch and two ULPs beyond tolerance reject |
| `test_calculated_timing_authority`, S08/S16 | Two interpreted recording clocks create/read a retained sum; restoring compatible interpretation restores the same stored values | Another page session or removed interpretation rejects reads/new descendants; equal revision numbers do not prove equal clocks |
| Three-phase service tests, S16 | Aligned multi-source six-slot assignment with required pairing confirmation can pass | Matching time axes or phase tokens alone do not prove common circuit origin; without confirmation it rejects; wrong phases/duplicates remain hard failures |

**[PROPOSAL]** For the new selector, replace the *conceptual reliance* on source-ID inequality with an operation-context validation result backed by the same server authorities, after owner approval. Preserve the legacy picker unchanged. Treat unknown cross-recording compatibility as **Not yet validated**, not “incompatible” or “valid”; never certify it from a common time group, overlapping chart or header sample-rate/count. Display the real typed refusal and remedy where the server has one. There is no independently approved new same-source-only engineering rule being proposed.

## F. Existing eligibility/readiness APIs and safe integration options

| Existing read contract | What it can authorize / explain | What it cannot certify |
|---|---|---|
| Source `/channels`, calculated-channel list | Available identities, source quantity/unit/phase/calibration summaries, calculated definition/provenance, timing/frequency state | Pairwise/set sample equivalence or all operation-specific conditions |
| `POST calculated-channels/rms-eligibility` | One input's RMS form status/reason/override requirement at supplied frequency; existing backend classifier | All calibration/staleness/hard-window checks or generic operands; it is not a dry-run Create |
| `GET calculated-channels/line-to-line-voltage/readiness` | Context/role/output availability, form/reference-frequency/unit/time restrictions and actionable reasons | Generic manual selection, power or unrestricted arithmetic validation |
| `GET vi-pairs` | Automatic V-I identity suggestions, confirmation candidates, complete/incomplete same-source three-phase sets | Complete calculation eligibility or saved-calculated-input inventory |
| Engineering Context `input-resolution` / `input-readiness` | Existing context-owned analysis roles and their applicable shared timing/form preflight | An arbitrary proposed ordered ChannelRef list for a calculated operation; readiness requires a registered single-role analysis requirement and must not be repurposed by mutating a context |
| Synchronization alignment/Time Group reads | Established display grouping/placement and source timing metadata | Sample-by-sample equality for arbitrary operands; display alignment is not a calculation compatibility verdict |
| Saved result timing/frequency fields and array-access gate | Current definition/retained-result validity and reasons | Compatibility with a new proposed operand not already in that result |
| Unintegrated R1 `rms-display/eligibility` | Only its approved V/I **display** conversion decision if separately integrated | RMS creation override policy, ROCOF, power, L-L or all-operation selector validation |

**[PROPOSAL, preferred contract direction]** A separately authorized read-only backend validation/readiness contract could accept operation ID, existing ordered ChannelRefs and the applicable context/roles/current parameter subset, and compose the existing validators for timing, calibration, staleness, types/units/phase/reference/frequency. Return contextual blockers, required acknowledgements, non-blocking qualifiers and authority revisions, without arrays, registration, mutation or numerical evaluation. Keep one validation authority; do not build a second rule engine or run Create then delete. Exact API shape, validation order, batching/resource bounds, sample-access cost and coverage must be reviewed before backend work. L-L should keep its existing dedicated readiness contract rather than force it into an incompatible generic request.

Alternatives for owner decision:

- **Catalogue-first 2B-B, later validation:** render availability and authoritative known states now, explicitly mark undecided eligibility. Draft assignment may be provisional only under an approved 2B-C contract; all calculation-affecting validation remains mandatory before future Refresh/Create. This avoids blocking the read-only navigator on unrelated engineering work, but does not deliver fully certified disabled-candidate behavior yet.
- **Authorize common contextual validation before full 2B-C:** enables honest cross-recording/role feedback with one authority. Requires a separately approved backend/API slice; it is not covered by this assessment's read-only scope or by frontend 2B-B approval.
- **Retain a new-editor same-source-only restriction temporarily:** simplest transitional implementation but repeats the known capability limitation. It needs explicit owner approval, truthful “not supported by this selector yet” wording, and must not claim cross-recording inputs are engineering-invalid. **Not recommended as the default design.**

No option here changes the current legacy guard or settles the API design automatically.

## G. Shared catalogue and Available Channels presentation

**[FACT]** DEC-171 defines one live availability catalogue; the consumer applies its own operation context. `wwEnsureSourceChannelsFetched` obtains/caches each uploaded recording's channel DTO, independently of visibility. `wwSignalCatalogueList(signal => signal.signalType === 'analog')` derives raw and calculated entries over existing stores; it is not a third registry. Raw identity is source ID + canonical channel name, represented by the existing opaque catalogue key. Calculated identity is saved ID; its pseudo-source ID is a rendering convention, not original recording provenance (S11/S12).

**[PROPOSAL]** Use one local presentation projection with keyed rows, search/filter/sort/expansion/scroll state, derived from that catalogue. Read `definition` fields through existing DTOs; never replace originals with aliases. Use shared `recordingDisplayName`, channel/calculated display-name and electrical rich-label helpers. Aliases may be searchable along with canonical name; canonical ChannelRef values remain unchanged. Labels/units/quantities follow Recording Details/accepted Layer 1 density and theme, with honest unavailable labels rather than inferred units or phases.

Grouping recommendation for review:

1. Recording provenance groups contain original analog channels and calculations whose complete original-leaf provenance resolves to that recording; distinguish raw/calculated origin within compact rows rather than creating identical ambiguous labels.
2. Multi-recording calculations appear under **Multiple Sources**, listing contributing recording labels when requested; never misattribute the whole channel to `reference_source_id` merely because it owns timing.
3. Incomplete/missing/cyclic provenance appears under **Unresolved Sources**. This grouping is a completeness statement, not its own engineering rejection rule. Actual missing/invalid dependencies are validated independently.
4. Reuse the accepted read-only `wwCcNavigator.provenance(id)` when current (S13), or an explicitly scoped presentation helper/projection if needed for lifecycle independence. Do not refactor accepted Layer 1 merely to share private internals and do not invent another eligibility or signal catalogue. Grouping must not impose same-group/same-recording selection rules.

Preserve stable sorting (display name asc/desc using existing numeric collator and canonical-key tie break), quantity/origin facets from backend metadata, matching/total counts, keyboard navigation and independent selector selection vs assigned operands. Search temporarily expands matching groups and restores pre-search expansion; filtering/reordering never removes draft references. Selected/assigned marks can show usage count because one channel may occur repeatedly. No waveform-eye visibility control belongs here: this control assigns calculation inputs, not plot visibility.

Ineligible-candidate UX comparison, **not finalized**:

| Option | Benefit | Risk / necessary qualification |
|---|---|---|
| Hide everything deemed ineligible | Compact relevant list | Unexplained disappearing channels; dangerous if “ineligible” was only unknown/stale metadata or a grouping shortcut; requires a complete trusted verdict |
| Show all analog candidates, disable confirmed blockers with concise reason | Discoverability and actionable engineering explanation | Can be busy; reasons must be available to keyboard/assistive users, not hover-only; uncertain/overridable is not a hard blocker |
| Relevant/usable view plus explicit Show unavailable filter and counts/reasons | Compact normal workflow with recoverable discovery | Owner must approve default/filter semantics and distinction between unvalidated, acknowledgement-required and blocked |

**[PROPOSAL] Recommend the second option initially**, with compact optional facets and a later owner-approved relevant view: all original/calculated analogs stay discoverable; definitive server blockers are disabled with reasons, non-blocking limitations are marked, uncertain/overridable/unvalidated states stay distinct. Do not disable every Undefined channel, every ungrouped channel, every channel absent from VI suggestions, or every non-Frequency ROCOF candidate contrary to existing acknowledgement policy. Full role-specific eligibility can depend on the active target role and other selected inputs; the same channel may have different verdicts for different assignments.

### Catalogue/update lifecycle and performance

Subscribe once via `wwSignalCatalogueSubscribe`, re-project on added/updated/removed/reset and presentation changes using keyed rows/coalesced work; detach if the consumer is destroyed. Reopening must not multiply listeners. Existing source metadata load errors must be presented as unavailable/loading inventory, not silently “no eligible channels.” Reuse the producer's inventory loading/generation fences; do not add per-row waveform fetches or a parallel source loader.

Raw/calculated revision tokens include timing fingerprints; calculated metadata updates publish changes when returned DTOs change, including frequency staleness. `wwSignalCatalogueIsCurrent(key, revision)` proves the current catalogue identity/token, **not complete engineering validity**. An eligibility result must also match workspace/session/operation, ordered refs/roles, current relevant parameters and server authority revisions. Handle `nominal-frequency-changed` and the existing source/timing/context changes through their established producers; no new frequency or PU detector. Resize and theme changes remain presentation-only, with zero eligibility/network/draft work. Large-catalogue filtering must not scan the backend arrays or compute a Cartesian product of every possible operand pair.

## H. Operand-selection interaction alternatives

**[DECISION]** Existing ordered/repeatable arithmetic, context L-L, fixed power roles and independent manual V/I fallback are retained. No approved requirement establishes first-empty-slot assignment or a global sequential workflow.

| Interaction | Appropriate use | Assessment |
|---|---|---|
| Explicit Add on a channel row (or selected row + one Add control) | Variable-length Addition/Subtraction | Predictable instance insertion; repeated clicks intentionally create repeated operands. Unary Add must mean explicit Set/Replace rather than accumulating invalid operands. |
| Explicit target role then Assign; role-local Choose/Replace control | Two-input power and six phase roles | The engineer can populate any role in any order; show the active role and authoritative role verdict. Support existing automatic pair/set choices and locked summary with explicit Change/manual fallback. |
| Direct row double-click / drag-and-drop | Optional shortcut after a clear Add/Assign route | Requires an unambiguous active role and complete keyboard alternative. Drag must not conflict with the workspace separators; no implicit sequential assignment. Not necessary for the first implementation. |

**[PROPOSAL] Recommended hybrid for review:** browse/select in Available Channels; explicit Add for arithmetic; explicit Set/Replace for unary; direct assignment to a deliberately chosen power role, preserving automatic pair/set selection and manual fallback. No row click silently launches an operation or changes fixed operation identity. Every visible control answers the engineer's assignment task (DEC-214), not backend field enumeration.

- Arithmetic: show ordered operand instances with Remove and Move up/down; two-input Subtraction may also offer Swap, acting on actual request order. Addition order is retained even when the mathematical sum is commutative. Removing one repeated instance does not remove its siblings or saved signal.
- Unary: one selected operand; explicit Replace/Remove, with operation eligibility/acknowledgement refreshed after change. No silent second operand or identity-based deduplication.
- Power: fixed V/I and phase-role positions; choose/change/clear each role independently, without freely moving Voltage into Current. Reassignment to another meaningful role may be explicit and validated. Known duplicate phase assignment is rejected for three-phase; do not generalize this prohibition to arithmetic.
- L-L: choose one Engineering Context and applicable output with the existing backend readiness. Present resolved role/channel provenance read-only; correct missing/ambiguous role configuration through its existing owner-approved configuration workflow. No manual phase override in this new selector. All Three retains atomic completeness.
- Do not implement names, parameters, formula rendering or calculation now. 2C will use exactly the accepted input order/roles and all shared rich electrical-label helpers; original/custom names remain untouched. Draft Remove is never saved-channel Delete.

## I. Minimal isolated draft extension and lifecycle decisions

**[FACT]** Accepted 2A owns a frozen empty session (`sessionId`, `workspaceId`, `workspaceEpoch`, fixed `operationId`, `status`) and disposes it on empty cancel/back, navigation, reset or workspace invalidation. Layout width/ratio live independently in the presentation controller. It does not own operands, a backend workspace, saved IDs or parameter state (S17).

**[PROPOSAL]** Extend that owner rather than reusing `wwCcBuilder` or introducing a second saved-definition authority. For list-based operations, the minimal editing concept is:

```text
session envelope: existing session/workspace/epoch/fixed-operation fields
operand instances: ordered [{ instanceId, channelRef }]
role assignment: role/slot -> operand instance, only for fixed-role operations
context selection: engineering_context_id + output, only for L-L
validation presentation: pending / blocked / acknowledgement-required / qualified / validated
                        + reasons + the exact request/authority revision token
```

`channelRef` is the existing ChannelRefIn shape: source `{kind, source_id, channel_name}` or calculated `{kind, calculated_channel_id}`. An instance ID identifies a *draft occurrence* so repeated references can be removed/reordered independently; it is not another channel ID. Fixed roles map to the backend's existing ordered input positions at serialization. Avoid storing both an independently mutable roles array and a second authoritative input array; derive the request order from one operation-appropriate editing representation.

Retain only canonical references/instance identity/role in the draft; obtain current names, units, provenance and backend states through catalogue/authority lookups. Missing inputs become explicit unresolved assignments for review, not silently substituted/removed. Catalogue presentation-only updates change labels without marking calculation dirty. Validation state is a transient result tied to exact selected inputs/roles and authority revisions, not a client-authored engineering definition. New operations do not share stale acknowledgements; relevant input/context changes invalidate confirmations. Future 2C parameter fields should serialize the existing operation request parameters/null-policy/acknowledgement contracts, not create a second formula language. No unsupported parameter fields are added by 2B.

Existing `ChannelRefIn` does not carry a view representation. Source waveform unit mode, RMS display, visibility, zoom, current cursor or chart arrays must not become calculation inputs. Layout preferences remain outside draft, survive ordinary draft disposal/reopen, and reset only under the accepted genuine workspace-reset lifecycle.

**[OPEN, required before editable 2B-C acceptance]** The empty 2A no-prompt disposal policy cannot silently decide populated-draft behavior. Owner should choose:

- **Discard confirmation:** Back/Cancel or page navigation with meaningful edits offers Keep editing / Discard; empty draft still exits immediately. No cross-document persistence. Recommended simple default for review.
- **Document-lifetime retention:** ordinary navigation parks the dirty draft, with explicit return/discard and fixed-operation conflict handling. More lifecycle/state complexity; must specify whether another operation may open and what legacy handoff does.

The actual definition of “meaningful edit,” dirty state after removing the last operand, Use existing editor with populated inputs, and source-removal behavior need explicit agreement. Recommended reset policy: a confirmed genuine workspace reset discards owned draft without a second late editor prompt; unexpected workspace/epoch change immediately invalidates it, and late responses cannot revive it. Saved Create-success/return selection policy remains a later 2F owner decision, not settled by 2B-A.

## J. Owner decisions and proposed implementation boundaries

| Decision | Recommendation for review | Required before |
|---|---|---|
| Candidate visibility and state vocabulary | All analog originals/calculated, confirmed blockers disabled with reasons; acknowledgement/qualification/unvalidated distinct | 2B-B UI acceptance |
| Grouping and selector-local browsing state | Provenance groups + Multiple/Unresolved; aliases/shared labels; selection independent of assignment | 2B-B |
| Cross-recording contextual validation | Preserve backend T; no new source-ID heuristic as engineering authority; choose staged unvalidated assignment vs separately authorized common validation API | Full 2B-C cross-recording eligibility acceptance |
| Power input representation qualification | Preserve instantaneous-sample scope; decide shared authoritative check/qualification for saved RMS/magnitude inputs; no browser detector or invented phasor support | Full power operand eligibility acceptance |
| Add/Set/Replace and target-role workflow | Hybrid explicit controls; any role assignment order; arithmetic occurrence IDs/order/repeats | 2B-C |
| Existing automatic V-I/set and L-L workflows | Preserve approved automatic/locked/manual power semantics and context-only L-L; redesign needs explicit owner amendment | 2B-C operation-specific workflow |
| Populated cancel/navigation/legacy handoff and removed inputs | Explicit dirty-draft policy; unresolved missing refs; layout independent | Editable 2B-C |
| New validation API / engineering integration | Separately approve concrete backend work or reviewed integration; none implied by report | Before any such code/integration |

**[PROPOSAL] Subdivision is suitable with explicit boundaries:**

- **2B-A (this task):** close 2A, inspect contracts, document alternatives/conditions and stop. Completed without production implementation.
- **2B-B:** Available Channels projection, all analog identities/provenance, search/filter/sort/counts/expansion/keyboard, honest catalogue/loading/known-state presentation and operation-appropriate read-only context/pair suggestions. No operand mutation or claimed generic eligibility proof. Preserve editor/Layer 1 state and default legacy route. If definitive contextual disabled states are mandatory at this slice, the backend-validation decision must precede that part.
- **2B-C:** approved Add/Remove/Replace/order/repeat/role/context assignment and isolated draft lifecycle, request mapping and agreed validation feedback. No parameter forms/formula/chart/Refresh/Create. Keep existing operation-specific confirmation values absent until their approved UI/2C workflow can set and validate them; never send `true` implicitly.
- **Separately authorized prerequisite if selected:** small common read-only validation contract composing existing authorities; not a hidden addition to a frontend slice. Existing L-L/RMS-specific reads remain specialized.
- **2C/2D/2E/2F:** parameter/forms/formula, one multi-axis input chart, unregistered manual output preview, and Create/populated final lifecycle respectively. No stage begins through this proposal. Common time reference/range/units/ticks and aligned horizontal plot domains through both resizes remain binding for 2D/2E, even with different Y-axis layouts.

## K. Verification evidence and required future automated contracts

### Executed assessment checks

Read-only source/schema/router/decision/test and concurrent-worktree inspection; exact candidate and seven-file closure fingerprints; Node syntax; Git/untracked whitespace; staged inventory and local acceptance commit; clean post-commit tree; no engineering integration. The accepted application candidate did not change, so earlier segmented UI/numerical results are preserved rather than relabelled as fresh release qualification.

**Executed: 875 passed / 0 failed / 0 errors / 0 skipped in 162.547s**, across 16 existing contract-test files. Actual XML, log and inventory are in ignored `.local-data/slice2b-assessment-evidence/contracts.xml`, `contracts.log` and `test-files.json`. Coverage includes generic domain/service/API, shared RMS/prior service behavior, ROCOF, single-/three-phase power, L-L domain/API, retained/session timing, NF staleness/power and shared catalogue/time-mode static guards. These tests exercise isolated fixture registries; no owner production workspace/results are changed. No new backend test or changed expected numerical assertion is introduced. Existing FastAPI/Starlette deprecation and relay-regex warnings are disclosed; they are not test failures. The suite is a focused assessment contract run, not full backend/release/browser/OS qualification and not a substitute for deferred owner UAT.

Executed command from the worktree (the PowerShell array comes from the verified explicit inventory):

```powershell
$contractFiles=Get-Content .local-data/slice2b-assessment-evidence/test-files.json -Raw | ConvertFrom-Json
backend/.venv/Scripts/python.exe -m pytest @contractFiles -q --basetemp=.local-data/slice2b-assessment-contract-temp --junitxml=.local-data/slice2b-assessment-evidence/contracts.xml
```

The pytest temporary path was checked new and inside the worktree before execution; use a new task-local path on repeat. Final source-reference, Markdown whitespace, empty-index, accepted-tree/fingerprint and concurrent-worktree protection results are recorded in `.local-data/slice2b-assessment-evidence/candidate.json`. No existing tracked file differs from the 2A acceptance commit. Earlier 2A test counts are retained as separate historical results, never added to 875.

### Required 2B-B / 2B-C verification before acceptance

1. **Inventory and presentation:** all original analogs plus saved/chained calculations, including never-displayed channels; digital excluded; immutable duplicate names across recordings; aliases/system electrical labels; single/multiple/unresolved provenance, cycles/missing dependencies; compact 1440x1000/1280x800 Light/Dark; stable rows/scroll/search expansion/filter counts across selection and updates. Rendered electrical symbols/spacing use existing visual guards.
2. **Operation matrix:** every operation's actual counts/roles; arbitrary-length ordered arithmetic; A+A/A-A and removal of only one occurrence; subtraction reordering changes submitted order; unary replace; independent power role assignment; accepted automatic pair/set/manual fallback; duplicate/mismatched/uncertain phase rules and explicit confirmations; L-L partial-output readiness and atomic All Three; no power All Three invention.
3. **Engineering boundaries:** unit equality vs SI role normalization; blank-known/Undefined edge cases; calibration Invalid vs Unverified vs not-assessed and BEN missing authority; ENG vs PU availability/reference safety; no display-mode/alias/visibility engineering effect; unchanged backend mathematics/output arrays.
4. **Cross-recording authority:** same-source valid path; distinct sources proven compatible; shifted/missing/interpreted clocks, unequal lengths/rates/instants; same Time Group but incompatible samples; manual display offsets/event t0 cannot authorize calculation; requesting-session and transitive saved-result timing validity; no copied browser tolerance.
5. **NF/RMS/history:** explicit vs recording-following, assumed/unusable/mixed, direct/transitive staleness and restoration without recalculation; RMS form/override vs hard prerequisites; ROCOF acknowledgement vs hard data/window rules; no substitution of strict display-RMS eligibility for calculation creation eligibility. Owner NF consolidated follow-up UAT remains separate.
6. **Draft/lifecycle/races:** stable repeated-instance IDs; removed channels/context changes; dirty-draft owner policy, cancel/reopen/navigation/legacy/reset/epoch invalidation; exact response-token matching and discarded late responses; no saved registration/deletion or legacy builder mutation from draft editing; layout preferences remain independent.
7. **Resources/performance:** bounded subscriptions/observers, coalesced catalogue work, no full-data fetch/detector per row/hover/search, no resize-triggered scan/request/draft mutation, no Cartesian validation requests, measured large inventories; ordinary URL retains its accepted legacy/default behavior.

## L. GO/HOLD and protection

**[PROPOSAL] 2B-B: GO WITH CONDITIONS for a presentation-only implementation after owner review/explicit authorization.** The catalogue, immutable identity, grouping/display helpers and accepted shell support it without additional engineering integration. Owner must select the visibility/grouping/eligibility-state presentation; unknown eligibility cannot be shown as definitively valid or invalid. No 1F-B metadata dependency exists.

**[PROPOSAL] 2B-C: HOLD for implementation authorization pending owner decisions** on interaction/roles, populated draft lifecycle and authoritative contextual validation (including cross-recording and power-representation qualification). This is a bounded design/contract dependency, not a finding that accepted Layer 1/2A is incomplete, nor a request to relax engineering policies. Once reviewed, a constrained draft-assignment slice can proceed against existing contracts without pretending that unvalidated combinations are certified. Any common backend preflight requires its own approval.

**[DECISION]** Slice 1F-B remains an independent deferred non-blocking UI/UX enhancement for all Layer 1/Layer 2 acceptance. Calculated-only Cursor A repair is separately governed. NF follow-up owner UAT and eventual legacy retirement stay deferred. No source/calc deletion, backend engineering edit, functional selection/role/parameter/chart/preview/Create, concurrent integration, push, rebase, merge or deployment was performed by 2B-A.

After the dedicated 2A commit, **the only intended working-tree change is this assessment Markdown, uncommitted and unstaged**. Final protection checks compare the entire accepted frontend/backend/configuration/Layer 1/2A against commit `2ea8a027a737c01bb770acbd6363b2ca1640c5b0`; concurrent states remain as recorded. Stop for owner review. Recommendations above are not new approved decisions.

## M. Source and decision index

Repository-relative links identify actual functions/schemas/tests at the accepted baseline. Ranges stated in prose are reading locations, not newly created APIs. Unpublished RMS references are explicitly outside the applicable target.

| Ref | Actual authority and inspected location |
|---|---|
| S01 | [domain/calculated_channel.py](../../backend/app/domain/calculated_channel.py#L31): operation constants/arity sets 31-73, ChannelRef 245, ordered evaluators 357-390, prerequisites 709-745, `units_compatible` 748, `timebases_aligned` 854, cycle guard after it; actual 300ns constant 150 |
| S02 | [schemas/calculated_channel.py](../../backend/app/schemas/calculated_channel.py#L35): `ChannelRefIn` 35, generic create 99, RMS precheck request 163, retained-output timing/calibration/frequency fields 183-245; L-L request 488/output-readiness DTOs 513 onward |
| S03 | [calculated_channel_service.py](../../backend/app/services/calculated_channel_service.py#L982): `_collect_leaf_authorities` 344, `_check_creation_authority` 482, `_resolve_input` 608, ROCOF eligibility 711, RMS eligibility 752, null-policy validation 828, `_resolve_power_frequency` 939, `create_calculated_channel` 982; counts 1049 onward, timing 1097, power 1117, three-phase 1183-1380, units 1386, scalar/RMS 1455, ROCOF 1513, dependency/evaluation/retained definition through 1723 |
| S04 | [calculated_channels router](../../backend/app/api/v1/calculated_channels.py#L285): generic Create 285, L-L readiness 324/create 346, list 386, delete 399, RMS form precheck 537; typed error mapping 82-135. Current router inventory has no generic draft validation/evaluation endpoint |
| S05 | [line_to_line_voltage_service.py](../../backend/app/services/line_to_line_voltage_service.py#L236): `check_line_to_line_readiness` 236, all-context list 346, `create_line_to_line_voltage_channels` 365; [domain pair definitions](../../backend/app/domain/line_to_line_voltage.py) |
| S06 | [phasor_analysis_service.py](../../backend/app/services/phasor_analysis_service.py#L179): `_fetch_role_candidate` 179 calibration/stale/native input, `_waveform_form_eligible` 264, `check_phasor_diagram_readiness` 987; [analysis role resolver](../../backend/app/services/analysis_input_resolution_service.py) uses existing timing proof after semantic role resolution |
| S07 | [calculated_channel_staleness.py](../../backend/app/services/calculated_channel_staleness.py#L100): source grounding 100, own cause 117, `frequency_staleness` 136 and `assert_inputs_not_stale`; [nominal_frequency_access.py](../../backend/app/services/nominal_frequency_access.py#L175) `for_source`/`for_channel_ref`/`for_sources` 175/179/192; [rms_prerequisites.py](../../backend/app/domain/rms_prerequisites.py) shares form/prerequisites without sharing consumer policy |
| S08 | [calculated_timing_service.py](../../backend/app/services/calculated_timing_service.py#L15): recursive `_inspect`, retained `get_calculated_result`, live metadata/fingerprint; [time_reference.py](../../backend/app/domain/time_reference.py#L38) effective UTC interpretation/epoch; [time_grouping.py](../../backend/app/domain/time_grouping.py#L1) separate overlap/display grouping contract; [context resolution/readiness routes](../../backend/app/api/v1/engineering_contexts.py#L414), [synchronization router](../../backend/app/api/v1/synchronization.py) and [display synchronization service](../../backend/app/services/synchronization_service.py) are not arbitrary operation-input validation APIs |
| S09 | [nominal_frequency_access.py](../../backend/app/services/nominal_frequency_access.py#L163) shared gate-aware access and multi-source agreement; [DEC-217](DECISIONS.md#L29766) with Amendments 1-4, and current NF state/deferred follow-up in CURRENT_STATE/HANDOFF |
| S10 | [source DTO](../../backend/app/schemas/source.py#L28) `AnalogChannelOut`, quantity/measurement/calibration metadata; [physical_calibration.py](../../backend/app/domain/physical_calibration.py#L223) `evaluate_calibration_eligibility` and purpose-specific policy; [current authoritative PU model](PER_UNIT_MEASUREMENT_MODEL.md) read in full, including amendments and historical-status qualifiers |
| S11 | [frontend/index.html](../../frontend/index.html#L42199): `WW_CC_OPERATIONS` 42199, candidate projection 42636, `wwCcValidateBuilder` 43187 (source-ID rejection 43236), RMS/ROCOF prechecks 43295/43390, `wwCcCandidateOptionsHtml` 43673 (source-ID disable 43734), pair fetch/render 43780/43828/43971, generic field rendering 44166, Add/Remove/Move 44316/44345/44353 |
| S12 | [frontend catalogue/producers](../../frontend/index.html#L45284): subscribe/publish 45286/45291, raw/calculated entry projection 45300 onward, List/Get/IsCurrent 45338/45345/45350, metadata mirror mutations 45366 onward; inventory fetch 29165; NF change metadata re-fetch 45422 onward; existing shared display/electrical helpers remain authority |
| S13 | [accepted navigator](../../frontend/calculated-channels-navigator.js#L21): iterative leaf-source projection, public read-only `wwCcNavigator.provenance` near 82, grouping 96, keyed rows/search/expansion/reset/subscriptions; this presentation projection is not eligibility proof |
| S14 | [V-I router](../../backend/app/api/v1/vi_pairs.py#L134) source-only identity discovery, [response schemas](../../backend/app/schemas/vi_pairs.py), [domain resolver](../../backend/app/domain/vi_pair_resolution.py#L166) automatic pairs/three-phase same-source sets; DEC-203-208 including accepted locked-summary/manual semantics |
| S15 | [DEC-047](DECISIONS.md#L4852): ordered/repeated operands, full-resolution/sample-time policy; same-source UX-shortcut clarification at 5309; [DEC-202 Amendment 1](DECISIONS.md#L28369) approved 300ns precision fix; [DEC-115](DECISIONS.md#L19043) context-only L-L and atomic All Three; [DEC-208](DECISIONS.md#L28796) plus D-Q including phase/source/manual/one-at-a-time rules |
| S16 | [calculated-channel service tests](../../backend/tests/test_calculated_channel_service.py#L492) `TestTimeBaseCompatibility`, repeat/order/unit tests; [domain tests](../../backend/tests/test_calculated_channel_domain.py#L210) timing/Unix epoch/units/repeats; [retained timing tests](../../backend/tests/test_calculated_timing_authority.py#L1); [three-phase service tests](../../backend/tests/test_three_phase_power_service.py) duplicate/mismatch/confirmation/multi-source cases; [L-L API tests](../../backend/tests/test_line_to_line_voltage_api.py#L93) partial readiness/representation/atomic creation; [NF staleness](../../backend/tests/test_nf3e_staleness.py), [power NF](../../backend/tests/test_nf3f_power_channels.py) and [shared catalogue guard](../../backend/tests/test_frontend_signal_catalogue.py) |
| S17 | [accepted empty editor](../../frontend/calculated-channels-editor.js#L16) fixed session/lifecycle, [independent layout controller](../../frontend/calculated-channels-editor-layout.js#L13); [2A closure/history](CALCULATED_CHANNELS_UI_SLICE_2A.md#s-final-owner-acceptance-and-local-closure-2026-12-01); current owner 2B-A authorization supersedes any earlier generic sequencing suggestion |
| S18 | [DEC-171](DECISIONS.md#L25385) availability catalogue, [DEC-214](DECISIONS.md#L29509) task-first UI, [DEC-218](DECISIONS.md#L29817) preserve approved decisions, [architecture](../architecture/oruxa-architecture.md), [product direction](PRODUCT_REFERENCES.md), [IC-02](CALCULATED_CHANNELS_UI_IC02_ASSESSMENT.md). Concurrent R1/R3 reports: `../rms-r1/docs/project-memory/RMS_DISPLAY_R1_ELIGIBILITY_2026-11-29.md` and `../rms-r3/docs/project-memory/RMS_DISPLAY_R3_CACHE_GOVERNOR_2026-11-29.md` relative to this worktree root, read-only and not integration authority |

## N. Governance handover

Consulted repository AGENTS.md/startup, CURRENT_STATE/DECISIONS/HANDOFF, architecture/product direction, full PU measurement model and amendments, relevant master plan, accepted IC-02/2A/Layer 1 reports, actual source/DTOs/tests and read-only concurrent RMS/NF/PU status. Existing DEC-047/048/052/084/115/116/171/190/202/208/209/210/213/214/215/217/218/219 contracts and applicable amendments remain in force; no mathematics/reference/timing policy changed. The only new closure supersession is the owner's accepted 260px layout decision replacing the abandoned 160px refinement. Unresolved matters are explicitly proposals/open items above; none was silently promoted to a decision. No deviation from the authorized closure-plus-assessment scope. **STOP for owner review; leave this assessment uncommitted and unstaged.**

## O. Owner assessment acceptance and bounded 2B-B authorization (2026-12-02)

**[DECISION] The owner accepts Slice 2B-A's engineering/contract findings and staged development direction. Slice 2B-A is closed.** Owner instruction: "Slice 2B-A Closure and Slice 2B-B Implementation". This record is the dedicated documentation-only local acceptance checkpoint; its complete SHA is recorded by the subsequent 2B-B implementation report/handover rather than self-referenced in this commit.

**Approved navigator grouping:** **Event Date -> Substation -> Channels**, using the recording's authoritative event trigger timestamp and existing timestamp interpretation/display contracts. No upload/file/start/current/calculated-creation date fallback, browser-zone assumption, phase-name parsing for substation or new mandatory recording hierarchy. Retain original and calculated analog channels, including chains and never-displayed channels; exclude digital. Complete single-recording calculated provenance uses its original recording. Retain explicit Multiple Sources and Unresolved Sources categories; unavailable trigger dates remain Unknown Event Date and missing substation metadata remains honestly unknown.

The prior section G recording-first grouping is superseded for Layer 2 presentation only; accepted Layer 1 grouping does not change. Section G's broad disabled-candidate recommendation is **not** blanket authorization: 2B-B must keep all analog identities discoverable, apply only ordinary quantity/origin filters and established known-state presentation, and make no full-context eligibility verdict. No generic eligible/ineligible filter, unsupported hiding/disabling or extra operation suggestion requests are authorized.

**Authorized bounded 2B-B:** populate the existing Available Channels card as a read-only shared-catalogue projection; date/substation expand/collapse, Expand/Collapse All, multi-term AND search, origin/metadata-quantity filters, display-name sorting, counts, independent selection and keyboard/focus presentation; accepted shell/resizing, themes and existing producer lifecycle; timestamp-authority/manual-interpretation functionality assessment, with unknown/unverified fallback where approved authority is insufficient. Exact control placement, density, date ordering (latest first), alphabetical substation order, special-group placement, duplicate-name recording discriminator and document-lifetime browsing-state retention remain **provisional owner-UAT presentation defaults**, not engineering decisions.

**Deferred/HOLD:** 2B-C operands and populated-draft lifecycle; generic contextual validation API; power representation qualification; parameter/formula/chart/preview/Create/Delete; legacy picker repair; timestamp-verification UI restoration; unrelated channel-list redesign. Acceptance of this assessment does not approve every proposal or resolve these matters. Existing L-L context-only and V-I discovery/locked/manual contracts remain unchanged. The accepted 260px waveform minima, 50:50 default and 10px gap are not reopened.

Preserve the actual **875 passed / 0 failed / 0 errors / 0 skipped, 162.547s** focused 16-file assessment contract run and its limitations in K, separate from all historical 2A counts. The assessment fingerprint matched its final evidence manifest before this documentation-only acceptance update. Final whitespace/scope/index checks precede committing **only this assessment file**; a clean working tree is required before 2B-B implementation. No production code, engineering validation policy, concurrent worktree or deployment setting changes in this checkpoint; no push/integration. All new 2B-B changes must remain uncommitted/unstaged for owner UAT. DEC-171/214/218 and the current explicit scope govern implementation; no engineering policy changed.

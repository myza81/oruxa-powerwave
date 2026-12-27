# Calculated Channels UI — Slice 2B-C2-C

Implementation started 2026-12-04; verification/closure 2026-12-05
(Asia/Kuala_Lumpur). **Local candidate, pending owner review. Uncommitted and
unstaged.** C3 and upstream integration remain HOLD. Owner-runtime restoration
is a separately coordinated follow-up, not part of this implementation.

## A. Owner authorization and approved design

[DECISION] Owner attachment `69968605-ad20-4666-ac9d-07ff05771a7a`,
“Slice 2B-C2-C: Line-to-Line Voltage Context-Driven Input Configuration”,
authorizes the existing `line_to_line_voltage` context arity in the isolated
`?ccEditor=foundation` editor. The four approved DEC-115 follow-up decisions
and accepted canonical ChannelRef projection supersede the preparation's
transport alternatives. No new engineering/design approval is inferred.

Consulted repository memory/AGENTS governance, architecture, product direction,
DEC-115 and its follow-up, shared DEC-117/118 notation, DEC-214/218,
the accepted C1/C2-A/C2-B reports, DTO acceptance closure and completed
`.local-data/slice2bc2c-preparation/assessment.md`. Actual owner/presenters,
context/catalogue/timing publishers and their tests were inspected. No full
engineering audit, desktop repository comparison or independent phase/unit
detector is introduced. The task is explicit context/output inspection with
minimal controls; backend readiness supplies eligibility and resolved identities.

## B. Accepted starting repository/backend baseline

| Item | Verified value |
| --- | --- |
| Worktree | `D:/Programming/oruxa-powerwave/.local-data/calculated-channels-ic01` |
| Branch | `integration/calculated-channels-ic01` |
| HEAD | `7f66c74c8cd68b2fa2c925f6f1de17f9d0742718` |
| Accepted C2-B | `d541dbd07a055bf544e5cbc86e68ce74909f43b5` |
| Enhanced backend application tree | `56e624a9167be1b18a5091d8dda29e87637ec7e0` |
| Pinned engineering target | `f120f9bc40c7a2a84b4b21f30df27d97cf61f285` |
| Fetched origin/main | `930c78243fbb34d6e2840ab2d77bbcc2304fd1ae` |
| Divergence / tracking | 18 ahead / 44 behind origin/main; no tracking upstream |
| Initial worktree/index | Clean / empty |

The accepted DTO enhancement legitimately changed the previous backend tree;
this slice protects the **enhanced** tree above. Baseline evidence captures all
1,725 tracked raw working-copy SHA-256 values and seven relevant concurrent
worktrees before implementation. Read-only fetch was repeated after resuming;
no newer main or concurrent content was integrated and tracking was not changed.

## C. Authoritative enhanced readiness contract

Exactly one transport is used:
`GET /api/v1/workspaces/{workspace_id}/calculated-channels/line-to-line-voltage/readiness`.
It supplies the complete ordered context inventory, source path, role statuses,
messages, labels, units, nullable canonical refs, phase display and per-output
availability/reasons. No V-I discovery, context input-resolution GET,
context bootstrap/suggestion mutation or per-role request is made.

Actual `ChannelRefOut` source/calculated identities are normalized to the existing
canonical reference shape, omitting unused DTO null fields. Identity comparison
reuses `wwCcPowerRefKey`; local identity/provenance reads reuse the shared operand
resolver/catalogue producers. Null remains null. No name matching, membership
traversal to recover refs or role-status inference from ref presence occurs.

## D. Context-driven immutable draft architecture

`calculated-channels-editor.js` remains the only editable owner. Context intent is
a deeply frozen `session.context`, independent of the unchanged occurrences array:
nullable `engineeringContextId`, canonical `output`, frozen `applied` snapshot,
status, `requiresReview`, retirement/uncertainty flags and an inspection reason.
Session ID, operation, workspace, epoch and edit revision retain existing authority.

The new context presenter owns only its disposable frozen latest readiness
response, request ticket and presentation state. It cannot edit applied inputs.
Owner commands obtain the presenter's guarded current offer and commit atomically.
The helper model provides pure freezing/evidence/projection functions, not another
operation registry or editable draft. Generic operand/power commands reject this
operation. No separately mutable resolved-input array exists.

## E. Configuration presentation

The existing Configuration card contains a compact context selector, three flat
read-only voltage rows, compact Output selector and concise summary/review text.
The exceptional Use updated inputs button exists only while review is required
and a current authoritative snapshot is available. No nested cards, permanent
details pane, manual electrical target or engineering acknowledgement control.

Shared `.ww-rd-sort`, `.ww-rd-recording-item-name`, metadata/label/heading/button
classes remain the type/control authorities. Their accepted 0.7rem declarations
are unchanged. New CSS is scoped to the context presenter and derives its 4px
control gaps, 6px row gaps, 8px row padding and border/focus tokens from the accepted
power property editor. No global CSS, type scale, fixed control height, card
minimum or breakpoint changed.

Intentional focused-state distinction from the shared RD sort control: the
context selectors reuse the accepted C2-A/C2-B **1px keyboard-only accent outline**
and 1px offset, while retaining the compact shared border focus and native arrow.
This is the existing local property-editor accessibility convention, not a global
Recording Details change. Read-only focused rows wrap full identity in place.

## F. Independent Available Channels behavior

The navigator remains independently browsable with its existing hierarchy,
filters, search, sort, expand/collapse, selection, recording inspection and resize
preferences. Context/output changes never select, highlight, restrict or scroll
catalogue rows. Browsing does not mutate context intent or fetch readiness.

The operand presenter and assignment container are entirely hidden for L-L;
there is no residual + focus target, border or spacing. The generic placeholder
is also hidden. C1 and both power presenters retain their existing assignment
and role-targeting behavior.

## G. Canonical role identity and output selection

Role positions derive from existing `WW_CC_LL_PAIR_ORDER` / `WW_CC_LL_PAIR_ROLES`.
`wwRoleLabelHtml/Text` and `wwLineToLinePairText` receive actual supplied
`phase_display`; no names are parsed. Source/custom names remain untouched.
Real RYB and ABC inputs are covered. Actual L123 remains the backend's
**canonical fallback**, with its supplied reason; no new L123 notation policy
was invented. Native options/attributes use shared plain concatenated notation.

Rows resolve supplied refs through existing producers and show the shared full
display name, unit, source filename/effective UTC trigger and collision
discriminator. Calculated inputs use existing recursive provenance. Focus/title/
accessible description expose full identity and canonical name when different.
Multiple recording provenance is not reduced to one invented source filename.
Duplicate context names gain supplied-role provenance in native options, preserving
opaque identity and backend order. No new context registry is created.

The four output values and order come from `WW_CC_LL_OUTPUTS`: AB, BC, CA,
all_three. All Three starts as inspection only. Unavailable choices are disabled
for new selection; an already selected unavailable value stays visible with its
actual reason. Overall context status/ref count never determines pair readiness.
Actual KPDN2 retains All Three unavailable while AB is selectable. All-unready
contexts remain selected and inspectable. No fallback substitution occurs.

## H. Explicit selection and population lifecycle

Open/readiness arrival: no applied context, All Three default, editVersion zero,
unpopulated. First explicit ready **or unready** context selection applies its
exact evidence and populates once. Changing context preserves output intent.
Explicit available output selection edits only canonical output intent and never
silently replaces historical refs. Same context/output commands are no-ops.

Presentation actions do not populate or advance editVersion. Population includes
context intent even with zero occurrences, extending the existing unload,
navigation and workspace reset confirmation predicate. Keep/Discard, latest
pending destination, Back/Cancel, supported native unload warning, failed/canceled
reset preservation and successful reset/epoch/workspace disposal reuse the owner.
Legacy handoff transfers **operation identity only**; its existing automatic
defaults remain its own behavior. No draft is parked or persisted.

## I. Applied/latest evidence separation

Readiness arrival updates disposable inspection data. It cannot overwrite
`context.applied`. Refresh immediately removes the current-readiness claim before
the request starts. An unchanged relevant response can restore current status
without replacing refs or advancing editVersion. Changed evidence preserves the
historical applied snapshot and requires explicit review/adoption.

Comparison uses canonical context identity, source path, context status,
per-role canonical ref/status/unit/message, and each output's availability/reason.
Reasons are compared as supplied evidence, **never parsed into an eligibility
rule**. Display names, channel labels, provenance text and phase-display wording
are excluded from electrical evidence equality. Aliases use presentation repaint
only. Current live names remain accessible through the shared catalogue authority.

## J. Evidence limitations and exceptional adoption

The endpoint has no server/dependency revision. Equal visible DTO fields do not
prove full semantic equivalence or indefinite currency. A known relevant catalogue
metadata/timing update conservatively requires review even when returned visible
fields match; source dependencies use existing timing/provenance authority.
Unscoped updated events are conservative. Known unrelated source updates and
unchanged context membership can refresh without substituting inputs or editing.

Context publication fingerprints compare supplied member refs/phases/phase-source/
original phase labels and context/phase-display state. There is no independent
phase resolver. On the first publication without a prior publication fingerprint,
the editor can compare fresh readiness evidence but cannot claim a complete
historical membership/dependency revision comparison. This transport limitation is
reported, not compensated for by another endpoint or new backend authority.

Use updated inputs requires active editable session/workspace/epoch, a supplied
integer evidence generation and the presenter's current timing-guarded offer.
Stale/missing generation, pending discard, unavailable/superseded response and
obsolete session commands are rejected. Adoption atomically replaces the snapshot,
preserves context/output, clears the historical-review state and edits once.
Rows show changed current identities/statuses/reasons in place before adoption.
An adopted snapshot may remain unready; no blocker, acknowledgement or validation
state is overridden. No new snapshot auto-applies after the action.

## K. Context disappearance and unavailable handling

Loading or HTTP failure retains historical identity/refs and marks checking/error;
it is not deletion. A temporary empty metadata publication is an invalidation,
not proof of removal. The new editor fetches no Analysis bootstrap or suggestions.

A successful complete readiness inventory that omits the selected ID establishes
that it is currently absent from that authoritative inventory. The ID, label,
applied refs and canonical output stay inspectable and unavailable. Reappearance
remains review-required; only explicit adoption or a different explicit context
selection restores an applied association. No alternative context is chosen.

This distinguishes authoritative inventory absence from a failed request; it does
not claim a backend tombstone/deletion revision that the API does not expose.
Actual supported context DELETE and member-phase PATCH transitions are tested,
alongside explicitly labelled projected error/absence/reappearance cases.

## L. Request invalidation and race protection

AbortController plus request generation, session ID, workspace ID, epoch and
`wwTimingCatalogueGeneration` guard both response/JSON application and owner offers.
Late, out-of-order, closed-session, reset and timing-invalidated data is ignored.
Synchronous related invalidations coalesce through one microtask; no polling,
unbounded queue or per-role/per-render request exists.

One document-lifetime context consumer reuses `wwAnalysisRegisterContextConsumer`;
inactive sessions are ignored and reopening does not register again. Existing
owner catalogue subscription dispatches to the presenter; no new catalogue
subscription or MutationObserver is added. Relevant raw/calculated additions,
removals, engineering metadata, calibration/provenance, frequency/staleness and
native timing publications refetch. Catalogue presentation events only repaint.
Local context/output switches reuse current response data.

External API changes without an existing published event are not guaranteed
realtime notifications. Reopening reloads readiness; supported lifecycle events
invalidate/refetch. On request error the existing guidance is to reopen to retry,
with the normal unsaved-draft guard; no new permanent reload control was added.
Future dedicated creation must revalidate server-side; this is not C3 validation.

## M. Dedicated intent and derived input inspection

Readonly `serializeContextIntent(sessionId)` returns only
`engineering_context_id` / `output`, or null before selection/inactive session.
Generic `serializeInputs` returns null for context arity. No generic inputs request,
creation, calculation or parameter form is manufactured.

`inspectContextInputs` derives exact refs from applied evidence in existing cyclic
order: AB Va/Vb, BC Vb/Vc, CA Vc/Va, All Three Va/Vb/Vc. Its deeply frozen projection
marks historical status and separately exposes readiness availability from the
selected backend output; validation remains pending. Invalidated/review/error
refs are never qualified as currently ready preview inputs. No waveform is fetched.

## N. Responsive geometry and accessibility

Both themes measured at 100% zoom: 1440×1000, 1280×800, 1100×800, 944×800,
943×800, 800×800, 720×800 and 640×800. RD/control font computes **11.2px**,
Arial 400, normal line height, 4px 6px padding, 1px border, 8px radius, native arrow.
Normal control properties are directly compared against Recording Details.
True subscript assertions measure glyph geometry, not only DOM tags.

At 943 and narrower, Available Channels stays ≥400px and Configuration exactly
200px. The context scrollport measures **147px**, with **293px** content for a
complete fixture. Independent internal and workspace scrolling operate. Tab order
reaches context, all three identity rows, Output and exceptional adoption; actual
last-button rectangles fit inside the scrollport. Focused long labels wrap without
horizontal document overflow. At 944 and above, existing desktop geometry remains.

Both actual pointer drags and keyboard resizing change real card geometry; draft
state remains unchanged. Waveform minima remain 260px each, default 50:50, with
10px gaps. Existing layout controller/CSS, preferences and dynamic bounds are
unchanged. Density concern for owner review: the accepted 200px stacked card needs
scrolling; full identity/review can occupy several scroll lengths. The minimum
was deliberately not raised. An ignored screenshot gallery includes both themes,
all widths, initial/complete/partial/unready/unavailable, duplicate/long identity,
missing/ambiguous, checking/error, review and adoption states.

## O. Performance and resources

Twelve actual open/close sessions measured **38 empty / 39 populated listeners**,
**2 MutationObservers, 1 ResizeObserver, 10 catalogue subscriptions**. The necessary
delta from accepted 35/36 is three fixed native-control handlers. Context consumers
increase once from five to six. No per-session/per-row accumulation occurs.

Twelve opens issue twelve actual readiness GETs. Local context/output switching
does not fetch readiness/identity/waveforms, mutate the backend or rebuild the
full Available Channels hierarchy. Separately labelled projected evidence drives
twelve adoption timing samples. `performance.json` records all raw samples,
medians/p95 and actual HTTP durations separately. Click-to-two-frame samples include
automation/render overhead; no universal latency or metadata-only backend claim.
Readiness can read native arrays and run waveform-form detection.

## P. Actual backend fixtures versus frontend projections

Fresh isolated TestClient capture preserves actual responses for the eleven
accepted scenario families: multibay, ABC, duplicate recordings, unknown phase,
ambiguity, ready calculated input, RMS calculated refusal, stale calculated
withholding, multi-recording NF conflict, empty context and foreign workspace.
An additional real imported L123 fixture confirms canonical fallback. Per-GET
sample/definition/context fingerprints remain identical. This is focused reuse,
not a repeated full numerical audit or a new before/after backend comparison.

Fresh controlled Chromium runtime actually serves the enhanced DTO. Browser
fixtures exercise ABC/RYB/L123/fallback, partial AB availability, RMS all-unready,
unknown/ambiguous role, calculated ready/unsupported/stale, duplicate recordings,
multi-recording NF conflict and supported context deletion/phase correction APIs.
Canonical source/calculated refs are actual backend results.

Race/error/reappearance/changed-ref/long-message/visibility-only evidence edges
using fulfilled DTOs are explicitly labelled **projected frontend lifecycle cases**,
not fabricated backend engineering evidence. Actual captured JSON, scenario names,
HTTP inventories, logs and screenshots are in `.local-data/slice2bc2c-evidence/`.

## Q. Automated verification and limitations

Exact commands, environment/exit records and per-case JUnit inventories are saved
as `<stage>-command.json`, `<stage>-exit.json`, `<stage>.log` and `<stage>.xml`.
Final non-overlapping results and failure reconciliation are recorded in U below;
earlier overlapping passing runs are historical and not added to final totals.

Initial setup: five browser cases failed before input configuration because the
test backend's default CORS origins omitted isolated port 31623. Those results and
artifacts remain. Its Windows webServer teardown stalled; only verified task test
PIDs 12792/22752 were retired after identity checks (PowerShell Stop-Process failed;
explicit PID taskkill succeeded). The controlled helper then started a fresh
31622/31623 runtime with correct CORS and explicit NF/BEN5K flags. Owner ports were
never stopped. Native deprecation/regex warnings remain in the logs.

Initial static run: 127 passed, one outdated common-owner arity assertion failed;
it now allows authorized context support while retaining power-only boundaries.
Broad regression's obsolete C2-C-placeholder and 35/36 resource expectations were
updated to the authorized separate presenter and measured 38/39. Four legacy
phase-display tests attempted the hidden pre-redesign + New Channel button; tests
now enter the accepted legacy surface through the existing shared helper. Their
engineering/notation expectations and production legacy behavior are unchanged.
No unrelated numerical assertion is weakened. The original failures/errors and
successful reruns are retained separately.

The first actual-capture PowerShell redirection reported NativeCommandError for
stderr warnings despite completed capture output; the proper merged subprocess
rerun records exit zero. This harness diagnostic is not a production correction.
Verification is local Chromium/TestClient, not a full release or cross-browser
certification. Owner-runtime readiness is separately unverified/offline.

## R. Exact inventory and source protection

Final modified paths and raw SHA-256 are recorded in `candidate.json` and the
final validation inventory below. No file is staged or committed. Existing
accepted implementation reports retain their bytes; DECISIONS receives an
append-only follow-up. Backend application/API schemas/routes and legacy L-L
source remain protected against the accepted baseline. New frontend behavior is
limited to the context presenter, immutable owner integration and population guard.
Shared typography and layout authority declarations are unchanged.

Relevant concurrent worktrees are observed read-only before/after (HEAD, branch,
status, tracked-diff fingerprint). Independent changes, if present, are reported
without implying this task mutated them. No checkout, merge, rebase, tracking
configuration, remote write or deployment occurs. The proposed integration
checkpoint stays after C2-C acceptance and before C3 under separate authorization.

## S. Actual owner-runtime status

Read-only initial inspection at `2026-12-04T14:26:29.9001131Z`: PID 1648 absent,
no listeners on 31542/31543. Retained owner state is not a live process. Cause
remains unestablished; no previous ephemeral workspace recovery is claimed.
Final process/port evidence is included in validation. No owner restoration,
restart, workspace API inspection/import or data mutation was performed.

Verification uses task-owned controlled 31622/31623 only, fresh ephemeral storage,
`--nf-enabled --ben5k-enabled`, and disposable test workspaces. Served frontend
fingerprints and actual enhanced role refs are verified. Only the owned test
runtime is stopped at task completion. A separately coordinated restoration and
re-import/recovery plan is required before owner UAT on 31542/31543.

## T. Owner review/UAT recommendation and deferred scope

Review the candidate/report and ignored screenshot gallery first. After separate
coordinated owner-runtime restoration, use
`http://127.0.0.1:31543/index.html?ccEditor=foundation` (currently not claimed live).

Suggested UAT:

1. Open L-L: explicit Select Engineering Context, All Three default, no assigned
   draft or + action. Browse/filter/select catalogue rows independently.
2. Select complete ABC/RYB and inspect three readonly identities/recording details.
   Switch outputs; confirm canonical cyclic pairs and no extra discovery fetch.
3. Select a partial context: All Three stays selected/unavailable; explicitly choose
   available AB. Select all-unready context and inspect supplied reasons/refs.
4. Exercise supported metadata/context change: historical inputs stay until
   Use updated inputs. Inspect changed rows/reasons; adoption is not an override.
5. Try Keep/Discard, navigation, reset cancellation/failure, and legacy operation-only
   handoff. At 943/640px scroll the accepted 200px Configuration, tab to the final
   action, inspect long identities, then check both desktop resize mechanisms.

No dynamic formula/naming/parameters, C3 validation, engineering acknowledgement,
waveform rendering, preview evaluation or creation is implemented. Both waveform
cards remain placeholders. Existing All Three transactional creation is deferred
to its approved later slice. C3/subsequent slices and integration remain HOLD.
Slice 1F-B remains independently deferred/non-blocking; separately governed
engineering follow-ups remain protected. **STOP for owner review/UAT; no commit,
push, merge, rebase, deployment or owner-runtime restoration.**


## U. Final verification reconciliation (2026-12-05)

| Final distinct case group | Passed | Failures / errors / skips |
| --- | ---: | --- |
| Frontend static protections (including 5 new context guards) | 151 | 0 / 0 / 0 |
| Accepted readiness ChannelRef schema/API projection | 22 | 0 / 0 / 0 |
| Existing L-L API and creation contracts | 31 | 0 / 0 / 0 |
| Existing L-L numerical/domain contracts | 12 | 0 / 0 / 0 |
| New context editor Chromium contracts | 15 | 0 / 0 / 0 |
| Existing C1/C2-A/C2-B/catalogue/layout/legacy/notation Chromium contracts | 140 | 0 / 0 / 0 |

**216 backend/static + 155 browser = 371 distinct final cases**, with zero final
failures, errors or skips. No full release-suite claim. Numerical expectations
are unchanged. `verification.json` contains the exact final per-case inventory.

Reconciliation: `accepted-regressions.xml` initially had 133 passed, 3 failed
assertions and 4 timeout errors. Replace the entire three affected file inventories
(31 cases) with `regression-reconciliation.xml` (31 passed), leaving 109 passing
cases from the original broad run: **140**, not 171. The C2-C final inventory is
13 cases from `context-verified.xml` plus the 2 remeasured visual/font cases from
`typography-final.xml`: **15**, not 17. Earlier 9/3/14/15 passing developmental
runs overlap these inventories and are not additional final passes.

The reconciliation subprocess recorded test exit zero and complete passing XML;
its subsequent console-tail printer encountered Windows cp1252's inability to
print a minus glyph. The ignored collector now explicitly writes UTF-8. This
reporting failure did not fail/reexecute a test or require a production change.
The original log/exit/XML remain intact.

Exact command records:

- [Backend/static command](../../.local-data/slice2bc2c-evidence/backend-final-command.json).
- [Original broad browser command](../../.local-data/slice2bc2c-evidence/accepted-regressions-command.json).
- [Three-file browser reconciliation](../../.local-data/slice2bc2c-evidence/regression-reconciliation-command.json).
- [Final context browser command](../../.local-data/slice2bc2c-evidence/context-verified-command.json).
- [Final visual/font command](../../.local-data/slice2bc2c-evidence/typography-final-command.json).
- [Fresh actual API capture command](../../.local-data/slice2bc2c-evidence/actual-capture-command.json).

These specify interpreter, every case file, test-only ports, JUnit and ignored
output paths. Test runtime used the existing controlled helper with
`start --backend-port 31622 --frontend-port 31623 --nf-enabled --ben5k-enabled`;
it was verified and stopped only with the corresponding controlled `stop`.

Final measured local samples (milliseconds, not universal thresholds):

| Measurement | Median | p95 / range |
| --- | ---: | --- |
| Local explicit context selection | 73.07 | p95 85.57 |
| Local output selection | 48.98 | p95 50.18 |
| Projected evidence adoption | 81.87 | p95 90.37 |
| Actual readiness HTTP, 12 requests | 122.69 | 96.66–165.28 |

Actual HTTP durations and local UI/adoption samples are separate. The twelve
actual opens cause twelve real readiness requests; the additional fulfilled
adoption DTO requests are explicitly projected lifecycle samples.

The final computed font check covers both shared native selectors (11.2px/400)
and channel names (11.2px/600) in both themes at all eight viewports. Full normal/
focus styles, dimensions, internal scrolling and real resize rectangles remain
in `visual-light.json` / `visual-dark.json`.

### U1. Exact final modified inventory

Every path below is uncommitted and unstaged. `candidate.json` records exact raw
SHA-256 and clean-filtered candidate Git blob IDs for **all 19**, including this
report after this append. A report cannot embed its own final content hash; its
exact hash is recorded in that separate final manifest.

1. `backend/tests/test_frontend_calculated_context_editor.py`
2. `backend/tests/test_frontend_calculated_operand_editor.py`
3. `backend/tests/test_frontend_calculated_power_assignment.py`
4. `browser-tests/calculated-channels-context-lifecycle.spec.js`
5. `browser-tests/calculated-channels-context-performance.spec.js`
6. `browser-tests/calculated-channels-context-visual.spec.js`
7. `browser-tests/calculated-channels-context.spec.js`
8. `browser-tests/calculated-channels-editor.spec.js`
9. `browser-tests/calculated-channels-operands.spec.js`
10. `browser-tests/calculated-channels-three-phase-performance.spec.js`
11. `browser-tests/phase-display-convention.spec.js`
12. `browser-tests/support/calculated_channels_context.js`
13. `docs/project-memory/CALCULATED_CHANNELS_UI_SLICE_2B_C2_C.md`
14. `docs/project-memory/DECISIONS.md`
15. `frontend/calculated-channels-editor-context.css`
16. `frontend/calculated-channels-editor-context.js`
17. `frontend/calculated-channels-editor-operands.js`
18. `frontend/calculated-channels-editor.js`
19. `frontend/index.html`

All other baseline tracked hashes are protected. The complete legacy operation
registry/configuration/calculation source segment is identical; index.html has
only four authorized hunks (scoped asset links, context markup, population guard,
script dependency). Accepted shared sort/name/sort-label declarations are exact.
Historical DECISIONS raw bytes are an unchanged prefix followed only by the
approved follow-up. Backend application tree remains
`56e624a9167be1b18a5091d8dda29e87637ec7e0`; no backend application file changed.

Final source syntax and `git diff --check` pass. HEAD remains
`7f66c74c8cd68b2fa2c925f6f1de17f9d0742718`; origin/main observed
`930c78243fbb34d6e2840ab2d77bbcc2304fd1ae`; divergence
`18 ahead / 44 behind`, no tracking upstream. Index empty. No integration/commit/remote write.

Seven relevant concurrent worktrees were observed before/after with
0 independent observed changes. Full observations and any differences
are retained in `concurrent-before.json`, `concurrent-after.json` and
`concurrent-deltas.json`; no other worktree was edited by this task.

### U2. Runtime and review evidence

Controlled test PID 30012 was verified by executable, start/command line and both
owned listening ports, with explicit NF/BEN5K flags. Nine actually served frontend
files matched final source bytes; real imported readiness/calculated/NF cases
proved the enhanced DTO, beyond HTTP health. `served.json` and
`runtime-before-stop.json` preserve this evidence without shutdown credentials.
Final after-stop socket evidence is in `validation.json` / `runtime-after-stop.json`.
Owner PID 1648 and 31542/31543 were absent on the final read-only inspection;
no restoration/recovery was attempted and no recoverability claim is made.

Ignored [screenshot gallery](../../.local-data/slice2bc2c-evidence/gallery.html),
candidate/validation manifests, XML, actual responses and measured geometry are
ready for local owner review. C3 and integration remain HOLD. The intended owner
UAT URL still requires separately coordinated runtime restoration. STOP.


## V. Owner UAT correction — operation presenter visibility (2026-12-05)

[OWNER UAT / IMPLEMENTATION CORRECTION] The owner reported the Active Power heading,
Electrical roles label, assigned status and a large blank area above the correct
L-L configuration. The bounded correction is authorized; final C2-C acceptance
remains pending. Historical sections A-U and their evidence are preserved as an
exact byte prefix. C3 and upstream integration remain HOLD.

### V1. Actual reproduction and confirmed cause

Reproduced on actual owner runtime PID **27892**, in separate disposable browser
contexts, in both themes: open Active Power, apply an actual automatic pair, Cancel,
Keep, Cancel, Discard, then open L-L. The visible defect matches the owner report.
No owner browser/profile/workspace was automated or enumerated.

The operand container kept its `ww-cc-power-editor` class after disposal. Its
inactive render returned before clearing that class for unsupported context arity.
The later `.ww-cc-operand-editor.ww-cc-power-editor` rule set `display: block`,
overriding `.ww-cc-operand-editor[hidden]` at equal specificity by stylesheet order.
Consequently `hidden=true` did not enforce actual invisibility: the retired Power
presenter remained a flex item and painted cached heading/status text.

**Presentation-only defect, not an active stale draft.** Actual new session ID and
operation were L-L; occurrences were empty, context unset, editVersion zero, and
commands using the retired Power session ID were rejected. Source inspection
confirmed the owner retires its draft and closes Power/operand presentation. The
problem was retained presentation styling, not a second editable owner or retained
engineering assignment. Cached DOM text is now inactive/invisible, with zero
layout and keyboard footprint, until an active presenter repaints it.

### V2. Exact correction

- Compute/toggle the Power layout modifier before the operand presenter's
  unsupported-arity return, so context entry relinquishes the previous mode.
- Remove the Power modifier explicitly when retiring operand presentation.
- Apply the Power block/flex/overflow layout modifier only to `:not([hidden])`.
  It cannot override the inactive presenter's hidden contract. All CSS declaration
  values are unchanged; no absolute positioning, negative margins, height workaround,
  typography, control sizing or theme change was introduced.

No immutable owner, context evidence, assignment, readiness, engineering/backend,
legacy builder, layout controller or resize policy was changed.

### V3. Actual geometry and transition coverage

| Theme | Hidden Power height before → after | L-L top before → after (px) |
| --- | --- | --- |
| light | 381.77 → 0.00 | 523.16 → 141.39 |
| dark | 381.77 → 0.00 | 523.16 → 141.39 |

The focused regression covers **all 14 operation identities**, both themes, empty
and populated drafts, accepted Back/Cancel and Keep/Discard, and representative
transitions in both directions among C1, single-phase power, three-phase power
and L-L. It explicitly wraps L-L back to Active Power. Desktop and stacked samples
are measured. It checks new session ownership, empty initial model, retired-command
rejection, reset layout modifier and the active heading against the operation registry.

Across **176 active presentation measurements** and
**352 inactive presentation measurements**, every inactive presenter had
`display:none`, a **0 × 0px** rectangle, zero client rectangles, zero visible
tabbable descendants and rejected programmatic focus attempts. The active presenter
and its own heading begin directly after the Configuration heading's existing
margin, with **0.00px** maximum positioning error.
All configuration designs, card dimensions and responsive policy remain accepted.

Earlier tests opened L-L fresh or before Power in registry order; they did not
exercise this Power → L-L lifecycle. The new matrix closes that coverage gap using
real computed layout/focus checks, rather than hidden attributes alone.

### V4. New verification and preserved history

| This correction's final distinct case inventory | Passed | Failures / errors / skips |
| --- | ---: | --- |
| Focused presenter-transition matrix | 4 | 0 / 0 / 0 |
| Applicable C1/C2-A/C2-B/C2-C, lifecycle, dropdown, typography, layout and resize browser regressions | 107 | 0 / 0 / 0 |
| Frontend static protections | 151 | 0 / 0 / 0 |

**111 browser + 151 static**, zero final failures/errors/skips. Existing numerical
expectations were not changed. The earlier four-case developmental transition run
overlaps the final matrix and is not counted again; the historical 371-case result
in U remains historical, not a newly executed backend/numerical suite.

The broad run initially recorded 106 passed and one missing-explanation assertion
failure in the existing synthetic duplicate-set guard test. Its checks that refs
were retained and assignment was rejected passed; the expected explanation was
empty. An **unchanged full eight-case guard-file rerun passed all eight**. The
test and production guard were not modified or weakened. The initial failure's
exact cause is unestablished. Its immediate programmatic change dispatch after
opening the picker may race scheduled option rendering, but that is a source-based
hypothesis, not a confirmed cause or a new engineering-policy finding.

Final regression counting replaces the original eight guard-file cases with the
eight successful rerun cases: 99 unaffected original passes + 8 rerun passes = 107.
The initial failed run and artifacts remain preserved. No silent test retry or
overlapping-count inflation is used. This non-reproduced message assertion is a
verification qualification; no unrelated production correction was attempted.

Exact commands, JUnit case inventories, logs, before/after observed DOM/cascade,
screenshots, cleanup and per-transition geometry are under
`.local-data/slice2bc2c-presenter-evidence/`. Final stage names: `transitions-final`,
`regressions`, `guards-rerun`, `static`. `verification.json` enumerates non-overlapping final cases.
Syntax and `git diff --check` pass.

### V5. Candidate and owner-runtime protection

The delta from the prior 19-file candidate is exactly four paths:
`frontend/calculated-channels-editor-operands.js`,
`frontend/calculated-channels-editor-power.css`,
`browser-tests/calculated-channels-presenter-transitions.spec.js`, and this
append-only report. The remaining **17 original candidate files** are byte-identical;
all unrelated baseline tracked files remain protected. Two newly pending paths
(Power CSS and new test) make the updated pending inventory **21 files**.

Updated exact SHA-256 / candidate Git blob manifests are in
`.local-data/slice2bc2c-presenter-evidence/candidate.json` and `validation.json`,
also published as the current feature manifests in `.local-data/slice2bc2c-evidence/`.
The original 19-file manifests are preserved as `candidate-before-presenter.json`
and `validation-before-presenter.json` in this correction's evidence folder.

HEAD stays `7f66c74c8cd68b2fa2c925f6f1de17f9d0742718`; branch remains
`integration/calculated-channels-ic01`; backend application tree remains exactly
`56e624a9167be1b18a5091d8dda29e87637ec7e0`. Index empty; no stage/commit/integration.
Shared 0.7rem declarations, context lifecycle/owner and layout authority files are
unchanged. Concurrent worktrees were observed read-only, with 1 independent
observed deltas; no task write occurred in any other worktree.

PID **27892** and its original start time are unchanged, with both owner listeners
still owned by that process. **No owner-runtime restart** or owner workspace listing,
modification or deletion occurred. Only four explicitly owned reproduction
workspaces on owner ports were imported and deleted; supported post-cleanup checks
confirm zero sources, calculations and contexts for those IDs. Regression fixtures
used a separate controlled 31622/31623 runtime, stopped only after verification.
The owner runtime continues running; actual served JS/CSS bytes match this fix.

### V6. Continued owner UAT

[Before/after screenshot gallery](../../.local-data/slice2bc2c-presenter-evidence/gallery.html).
Resolve any unsaved draft with the accepted Keep/Discard workflow, then reload
`http://127.0.0.1:31543/index.html?ccEditor=foundation` to load the changed static
assets. No backend restart is needed. Repeat Active Power → L-L and reverse, then
three-phase/basic transitions; only the current configuration should appear.

Keep all **21** candidate files uncommitted/unstaged. Final owner acceptance is
pending. Slice 1F-B remains independently deferred/non-blocking. No C3, upstream
integration, push, merge, rebase or deployment. **STOP for continued owner UAT.**

## Appendix W — Owner UAT: ROCOF input quantity restriction

### W1. Explicit authorization and preserved contracts

[DECISION / UAT candidate — 2026-12-05] This is a bounded **cross-operation
owner-UAT refinement**, separate from the original context-driven C2-C
implementation and Appendix V's presenter correction. Only the redesigned
editor's ROCOF assignment policy changes. The earlier read-only assessment in
`.local-data/rocof-input-eligibility-assessment/` is preserved; no superseded
Frequency-only implementation was undertaken.

The owner-approved final policy permits exactly canonical `Frequency` and
`Undefined`; Undefined remains provisional. Current, Voltage, Power, ROCOF,
missing/null/empty and unrecognized classifications are unavailable for ROCOF
assignment/replacement. The additive DEC-190 follow-up records this narrower
redesigned-editor policy, the future physical-input acknowledgement direction and
the accepted limitation: genuinely frequency-valued samples misclassified as a
different known quantity remain blocked until an authoritative correction workflow
exists. No such management workflow is added.

Historical DEC-190 **backend and legacy override behavior remains unchanged**.
The engine differentiates supplied frequency samples; it does not estimate
frequency from Voltage/Current. Undefined will require explicit confirmation of
**frequency measurements expressed in Hz** through the existing acknowledgement
contract in the later validation/parameter/creation stage. That confirmation does
not reclassify, convert, change samples or waive prerequisites. Known incompatible
quantities do not get this escape hatch in the redesigned editor. No checkbox,
implicit override or C3 implementation is introduced now.

### W2. Exact production delta

- `frontend/calculated-channels-editor-operands.js`: one shared ROCOF quantity
  restriction decision reads the existing producer `signal.engineeringType`
  without normalization or inference. It is composed with existing power-role and
  stale/timing/calibration/provenance blockers. Existing navigator restriction
  presentation, selected-channel `+`, assigned-row state/reason and replacement
  all consume that decision. Candidate reads use bounded current producer metadata;
  operation identity participates in restriction repaint invalidation. The existing
  status shows the concise advisory **Undefined: confirm frequency in Hz during
  validation.** Frequency also retains **Engineering validation pending**.
- `frontend/calculated-channels-editor.js`: live ROCOF navigator interactions
  re-resolve producer metadata; the immutable assignment owner independently
  resolves the reference and checks the shared restriction immediately before any
  occurrence creation or mutation. Mouse/Enter/Space, stale enabled DOM, direct
  commands and replacement cannot authorize a forbidden input.

No CSS, HTML, shared typography, layout/minimum-height/resizing policy, backend
application, API/schema, mathematics or legacy source is changed by this refinement.
Other C1 operations and C2-A/C2-B power restrictions retain their accepted policies.
No name, alias, unit, waveform, filename or context-membership classifier is added.

An already assigned incompatible operand retains its exact canonical reference,
occurrence identity and draft revision; it shows blocked state and the restriction
reason, with explicit Remove/Replace available. An existing channel whose
classification field is missing is blocked. Temporary inventory absence remains
unavailable; an authoritative removal remains unresolved. Restoration resolves the
same identity without a draft edit. Same-reference assignment remains a no-op.

### W3. Focused fixtures, visual evidence and actual geometry

New `browser-tests/calculated-channels-rocof-quantity.spec.js` covers both themes,
desktop 1440×1000 and stacked 640×800. Synthetic COMTRADE data is imported through
the real backend, producing authoritative Frequency/Undefined/Current/Voltage/Power
originals; six saved calculated fixtures have backend-produced classifications,
including an actually evaluated ROCOF result. The existing COMTRADE unit classifier
does **not** classify `Hz/s` as ROCOF, so only the original-channel ROCOF matrix
case uses a clearly labelled producer-metadata projection. Missing/null/empty,
unrecognized/case/whitespace classifications, live incompatibility and temporary
inventory/removal cases are explicitly synthetic DTO projections, not new backend
classification evidence or owner-data edits.

Coverage includes visible disabled rows and accessible reasons; actual pointer
hit-testing; native Enter/Space; enabled/disabled `+`; Frequency and provisional
Undefined assignment; same-reference no-op; immutable refs; incompatible assignment
and replacement; stale rows/buttons and direct commands; live assigned metadata
changes; retained refs/revision; Remove/Replace access; inventory absence versus
removal/restoration; existing calibration/provenance/timing/staleness blockers.
There are zero calculation/creation or other API requests during the monitored
ROCOF interactions. Fixture import/creation happens beforehand in the isolated
test runtime. Builder state is unchanged, with no implicit override.

Actual measured geometry is identical in Light and Dark:

| Viewport | Available Channels | Configuration | Input Waveforms | Preview | Horizontal overflow |
|---|---|---|---|---|---|
| 1440×1000 | 260×816.922 | 320×816.922 | 756×403.453 | 756×403.469 | None |
| 640×800 | 556×400 | 556×200 | 556×260 | 556×260 | None |

Shared sort and navigator row-name computed font-size remains **11.2px** (0.7rem
at a 16px root). Selected-channel information retains the accepted small-icon
control font-size **10.4px**, matching its existing `+` control. Disabled rows
retain opacity **0.55** and `cursor: not-allowed`, using the accepted power-role
presentation. No intentional styling deviation is introduced.

[Actual screenshot gallery](../../.local-data/rocof-quantity-restriction-evidence/gallery.html)
contains both themes, Frequency/Undefined selections, restricted original/calculated
Current/Voltage and retained assigned inputs after an incompatible metadata
publication. Detailed geometry, classification provenance, interaction evidence
and request counts are in `real-{light,dark}.json` and
`projected-{light,dark}.json` under the evidence directory.

### W4. Newly executed verification and preserved failures

Final non-overlapping results: **120 browser cases passed** (116 existing
C1/C2-A/C2-B/C2-C/layout/presenter/legacy cases plus 4 new ROCOF cases), and
**151 static protection tests passed**. Zero final failures, errors or skips.
`refinement-rerun` supplies the final four new ROCOF cases and two corrected
assignment-control cases; `power-selection-final` supplies the two corrected power
selection/C1-restoration cases. The unchanged full three-phase guard/visual module
rerun supplies 12 passing cases, with its one remaining calibration case passing
on `calibration-unchanged`. `verification.json` records unique case identities
and ordered result selection, avoiding double-counting reruns.

| Newly executed evidence | Raw result | Final use |
|---|---|---|
| `regressions` (23 spec files) | 109 passed / 7 failed | Final results selected below; initial failures preserved |
| `refinement-rerun` (3 spec files) | 6 passed / 2 failed | 4 new ROCOF and 2 assignment-control cases pass; power fixture corrected below |
| `power-selection-final` | 2 passed | Both power-selection/C1-restoration cases pass |
| `three-phase-rerun` | 12 passed / 1 failed | Full unchanged modules; initial three failures pass, one calibration timing failure remains |
| `calibration-unchanged` | 1 passed | Remaining calibration case passes without source/assertion changes |
| `static-final` (15 modules) | 151 passed | Current production-source protection result |

Exact commands are in `regressions-command.json`, `refinement-rerun-command.json`,
`power-selection-final-command.json`, `three-phase-rerun-command.json`,
`calibration-unchanged-command.json` and `static-final-command.json`. For example:

```powershell
backend/.venv/Scripts/python.exe .local-data/rocof-quantity-restriction-evidence/run.py refinement-rerun browser calculated-channels-rocof-quantity.spec.js calculated-channels-assignment-control.spec.js calculated-channels-power-selection.spec.js
backend/.venv/Scripts/python.exe .local-data/rocof-quantity-restriction-evidence/run.py power-selection-final browser calculated-channels-power-selection.spec.js
```

All 14 operation identities pass representative empty/populated Keep/Discard
transitions in both directions, Light/Dark, with the existing presenter contract:
inactive presenters display `none`, have 0×0 geometry/no client rectangles/no
visible stale content/no keyboard focus, and the active presenter starts directly
below Configuration. C1 identities, power quantity/role and atomic guards, L-L
context evidence lifecycle, dropdowns, independent resizers and desktop/stacked
layouts pass. The five real legacy ROCOF cases retain their explicit override
workflow and numerical/preview expectations. Existing static guards protect
classification, no requests/implicit override, notation and shared typography.

Full exact command arrays, cwd and environment are recorded in the corresponding
`*-command.json`; raw output, exit results and JUnit XML are retained alongside
them. Tests use controlled **31622/31623**, never owner ports. This appendix reports
new runs; it does not relabel the earlier C2-C/assessment results as new tests.

Earlier evidence is preserved:

- `focused`: 4 setup failures because the new helper awaited navigator `aria-busy`
  before opening the editor. Corrected the test helper to wait only when visible.
- `focused-rerun`: 2 passed / 2 failed because a new test incorrectly assumed the
  selected-information text used the row-name 0.7rem scale. Corrected the test to
  compare its actual existing small-icon authority; separately assert shared
  row-name/sort 11.2px. No typography/CSS changed.
- `focused-final`: interrupted while inspecting stacked Undefined operand control
  access; no completed-run result is claimed. Shortened the new advisory to fit
  the accepted stacked card, then reran successfully (`focused-compact`).
- `regressions`: four failures were existing ROCOF cases still selecting
  Voltage in the assignment-control and power-selection/C1-restoration tests.
  The `refinement-rerun` corrected assignment-control cases passed; its two power
  cases then exposed a test-fixture assumption: that helper intentionally replaces
  FREQ with an additional Voltage bay, so no Frequency channel existed. Imported a
  real frequency-only recording and refreshed discovery before protection/request
  probes. Both `power-selection-final` cases passed. No production relaxation or
  unrelated assertion change was made. Three additional failures in unchanged
  three-phase tests were two missing automatic-set refusal messages (the draft
  remained unchanged) and one dark-theme keyboard resize measuring 260px after
  ArrowRight. On unchanged-source/assertion full-module rerun, those three cases
  passed, but the calibration refusal case showed the same empty-message symptom
  (`three-phase-rerun`: 12 passed / 1 failed). That unchanged calibration case then
  passed (`calibration-unchanged`: 1 passed).

  An ignored, isolated diagnostic (`picker-probe.js` / `picker-probe.json`)
  reproduces the existing test's setup race: immediate programmatic change after
  opening the picker can see **zero options**, leaving the select value and
  association message empty, without changing the draft. Waiting for the actual
  set option gives three options and the expected **Physical calibration is
  invalid** refusal, with the same draft retained. Both disposable diagnostic
  workspaces were deleted (204); no owner workspace was accessed. This confirms
  a test-precondition race can produce the empty-message symptom; original run
  events were not instrumented, so it does not prove every initial failure had
  that cause. The resize failure's cause remains unestablished and was not
  reproduced in the complete five-case visual rerun.

  **Verification qualification:** unchanged three-phase automation exhibited
  timing sensitivity. Its raw failures/error contexts, probe and successful
  reruns remain visible; final green case selection does not claim that this
  independent harness issue was repaired. No three-phase production or test-source
  fix, assertion weakening or out-of-scope behavior change was made.

The four existing fixture updates are narrowly scoped to the approved policy:
the C1 operand and assignment-control tests use actual imported FREQ instead of
VA for ROCOF; power-selection/C1-restoration and populated presenter-transition
tests import supplementary real frequency recordings. Other operation identities, interaction/geometry assertions
and engineering protections remain intact. No unrelated assertion is weakened.

### W5. Candidate, backend, runtime and concurrent-worktree protection

Starting branch `integration/calculated-channels-ic01`, HEAD
`7f66c74c8cd68b2fa2c925f6f1de17f9d0742718`. All 21 prior candidate SHA-256
fingerprints and exact inventory matched
`.local-data/slice2bc2c-presenter-evidence/candidate.json` before changes. The
original candidate manifest, report and decision bytes are archived in the new
evidence directory. Historical report content is preserved as an exact byte prefix;
the DEC-190 follow-up is additive, leaving the previous contract intact.

The final candidate has **24 pending files**, uncommitted and unstaged.
Relative to the verified 21-path starting candidate, this refinement changes two
production JS modules, four existing browser fixture/tests plus one new browser
test, and two documentation files (nine paths total). **15 of the original 21
candidate files remain byte-identical**. The accepted presenter CSS and all shared
CSS/HTML, legacy and backend application source are unchanged from that candidate.
The backend application tree remains
`56e624a9167be1b18a5091d8dda29e87637ec7e0`, with no backend application diff.

Complete candidate inventory (full SHA-256 values in
[candidate.json](../../.local-data/rocof-quantity-restriction-evidence/candidate.json)):

- `backend/tests/test_frontend_calculated_context_editor.py`
- `backend/tests/test_frontend_calculated_operand_editor.py`
- `backend/tests/test_frontend_calculated_power_assignment.py`
- `browser-tests/calculated-channels-assignment-control.spec.js`
- `browser-tests/calculated-channels-context-lifecycle.spec.js`
- `browser-tests/calculated-channels-context-performance.spec.js`
- `browser-tests/calculated-channels-context-visual.spec.js`
- `browser-tests/calculated-channels-context.spec.js`
- `browser-tests/calculated-channels-editor.spec.js`
- `browser-tests/calculated-channels-operands.spec.js`
- `browser-tests/calculated-channels-power-selection.spec.js`
- `browser-tests/calculated-channels-presenter-transitions.spec.js`
- `browser-tests/calculated-channels-rocof-quantity.spec.js`
- `browser-tests/calculated-channels-three-phase-performance.spec.js`
- `browser-tests/phase-display-convention.spec.js`
- `browser-tests/support/calculated_channels_context.js`
- `docs/project-memory/CALCULATED_CHANNELS_UI_SLICE_2B_C2_C.md`
- `docs/project-memory/DECISIONS.md`
- `frontend/calculated-channels-editor-context.css`
- `frontend/calculated-channels-editor-context.js`
- `frontend/calculated-channels-editor-operands.js`
- `frontend/calculated-channels-editor-power.css`
- `frontend/calculated-channels-editor.js`
- `frontend/index.html`

The new evidence manifest is the final candidate authority for this refinement;
the generic C2-C evidence candidate is updated to the same manifest, while the
earlier presenter-specific 21-file manifest and prior generic manifest are retained.
`final-protection.json` records protected/unrelated source fingerprints, historical
document preservation, empty index, served frontend, runtime and concurrent checks.
Seven changed JavaScript files pass `node --check`; `git diff --check` passes.
The isolated 31622/31623 helper runtime is stopped through its controlled procedure;
owner 31542/31543 remains healthy.

The read-only owner runtime inspection confirms **PID 27892**, original start
**2026-12-04T22:56:04.4855212Z** (2026-12-05 06:56:04 MYT), owning both
31542/31543 with `--nf-enabled --ben5k-enabled`. Backend health is 200 and actual
owner-served modified JS bytes match the candidate SHA-256 values. No owner-runtime
restart or owner-workspace listing/access/mutation occurred. Disposable fixtures
used only the isolated test runtime and its cleanup procedure. The owner runtime
remains running.

Required read-only fetch completed. `origin/main` remains
`930c78243fbb34d6e2840ab2d77bbcc2304fd1ae`; this branch is **18 ahead / 44 behind**,
without a configured tracking upstream. No upstream/concurrent content was
integrated. Read-only concurrent snapshots cover 62 other worktrees and their
relevant shared-source fingerprints; all measured relevant shared-source fingerprints remain unchanged. Independent concurrent HEAD advancement was observed: `table-s2b` from `54a972a4fd33c0e5ed1f882c1debf9f49b0f9b6f` to `e460ebeddaa30265d46ed4022fc077f7b729c4a2`. This task neither wrote to those worktrees nor integrated their content.

### W6. Continued owner UAT and governance

Resolve an unsaved draft through the accepted Keep/Discard workflow, then reload
<http://127.0.0.1:31543/index.html?ccEditor=foundation>. No backend restart is needed.
Open ROCOF: Frequency/Undefined can be selected and explicitly assigned with `+`;
other quantities remain visible with disabled reasons. Undefined shows the concise
confirmation/validation advisory; no acknowledgement checkbox or calculation is
offered. Verify Remove/Replace, basic/power/L-L navigation and the absence of stale
presenters. The synthetic lifecycle boundary cases are reproducible in the focused
isolated tests and screenshots; no owner classification-edit workflow was added.

Governance consulted: repository AGENTS/README, CURRENT_STATE/HANDOFF,
architecture reference, DEC-190 and its new owner-approved follow-up, applicable
C1/2B-A engineering contracts, accepted C2-A/C2-B restriction decisions and the
current C2-C/presenter report and actual code/tests. Existing backend/legacy and
other-operation engineering policies are preserved. Only the explicitly approved
new-editor ROCOF assignment policy is narrowed. No unresolved policy conflict or
scope deviation remains.

Keep the complete candidate **uncommitted and unstaged**. C2-C final owner
acceptance remains pending; Slice 1F-B stays independently deferred/non-blocking.
No C3, manual classification management, owner-runtime restart, upstream
integration, push, merge, rebase or deployment. **STOP for continued owner UAT.**

## X. Final owner acceptance and local closure

### X1. Formal acceptance and closure boundary

[DECISION — final owner acceptance, 2026-12-05, Asia/Kuala_Lumpur]

> Final C2-C owner UAT passed, including the presenter visibility correction and ROCOF quantity restriction. Proceed with local acceptance closure of the complete 24-file candidate.

The owner accepts the original context-driven C2-C implementation, Appendix V's
presenter visibility correction, Appendix W's redesigned-editor ROCOF quantity
restriction, and final hands-on UAT. **C2-C and the complete operation-specific
input configuration stage are accepted across all 14 operation identities.** This
section supersedes earlier pending-owner-acceptance status statements; Sections
A–U and Appendices V–W remain an exact historical byte prefix, without rewriting
their implementation, failures, results or previous candidate inventories.

This authorization is local acceptance closure only. No additional implementation,
cosmetic or engineering-policy correction, owner UAT, runtime refresh, integration
preparation or C3 work is required or authorized. The additive DEC-190 follow-up is
accepted as already implemented; DECISIONS.md remains byte-identical to the accepted
candidate. The historical backend/legacy override contract is unchanged.

### X2. Accepted candidate and fresh bounded closure checks

The authoritative accepted candidate is the latest **24-file** manifest in
`.local-data/rocof-quantity-restriction-evidence/candidate.json`, with associated
`final-protection.json`. It supersedes the earlier 19/21-file inventories for
acceptance purposes; all earlier evidence remains preserved. Before editing this
report, all 24 raw SHA-256 values, exact working-tree inventory, branch and HEAD
matched that manifest, and the index was empty. Expected Git clean-filtered blob
identities were derived from those exact bytes through Git's existing attributes.

| Fresh pre-closure observation | Actual value |
|---|---|
| Worktree | `D:/Programming/oruxa-powerwave/.local-data/calculated-channels-ic01` |
| Branch | `integration/calculated-channels-ic01` |
| Parent HEAD | `7f66c74c8cd68b2fa2c925f6f1de17f9d0742718` |
| Accepted backend application tree | `56e624a9167be1b18a5091d8dda29e87637ec7e0` |
| Fetched `origin/main` | `930c78243fbb34d6e2840ab2d77bbcc2304fd1ae` |
| Pre-commit divergence | 18 ahead / 44 behind |
| Tracking upstream | None; not configured by this closure |
| Candidate/index | Exactly 24 pending files; index empty before staging |
| Syntax | 3 Python AST checks, 16 external JavaScript checks, 1 inline HTML JavaScript check passed |
| Pre-closure whitespace | `git diff --check` passed |
| Protected unrelated tracked paths | 1,712 snapshotted; no authorized change to any |

Only this acceptance append changes the report's accepted raw fingerprint. The
other 23 candidate files remain byte-identical to the accepted raw fingerprints;
no new tracked file is authorized. Staging must contain exactly the owner's 24
paths, with expected clean-filtered blob identities and passing staged whitespace.
The dedicated local commit is:

`feat(ui): complete calculated-channel context configuration and UAT refinements`

Full commit identity, actual parent, exact committed inventory, accepted/raw/committed
canonical SHA-256 values, Git blob IDs, committed backend tree, committed whitespace
and final clean status are recorded after commit in ignored closure evidence at
`.local-data/slice2bc2c-closure/closure-report.md` and `closure-manifest.json`.
They are not embedded back into this committed file, avoiding a self-referential
commit identity or a second documentation commit. Windows raw/canonical line-ending
differences are accounted for through `* text=auto` and the existing
`core.autocrlf=true`; expected normalization is not an unauthorized source change.

### X3. Historical verification attribution — not newly executed closure tests

| Accepted stage | Previously executed evidence |
|---|---|
| Original C2-C | 216 backend/static and 155 browser cases; 371 distinct final cases; zero final failures/errors/skips |
| Presenter correction | 111 browser and 151 static checks; all 14 operation identities; 176 active and 352 inactive measurements; zero inactive layout footprint and zero active-presenter positioning error; recorded rerun qualification preserved |
| ROCOF refinement | 120 browser cases (116 existing + 4 new) and 151 static protection checks; final passing results through documented reconciliation/reruns; earlier failed executions and diagnostic evidence preserved |
| Separate ROCOF read-only assessment | 12 isolated service checks and 7 focused eligibility/API tests; existing DEC-190 backend behavior confirmed |

**These inventories overlap. Do not sum them into a cumulative unique-test count.**
No historical execution is presented as a new closure run. This acceptance closure
uses the fresh bounded syntax, fingerprint, staging, whitespace, historical-prefix,
backend-tree and unrelated-source checks; a complete release-suite rerun is not
required solely for this local commit.

### X4. Deferred test automation qualification and outstanding-item register

The owner accepts actual application behavior. Existing three-phase automated-test
timing sensitivity remains an independent verification qualification, preserved
from Appendix W. A programmatic picker change can occur before options render,
leaving an empty selection/refusal message while retaining the draft. The isolated
diagnostic confirms that this absent-option condition can produce the observed
symptom; it does not establish a common root cause for every earlier failure.
Unchanged-source passing reruns remain recorded. The separate keyboard-resize
failure's cause is unestablished. **The timing-sensitive tests are not claimed to
be repaired.**

| Item | Governance/status after C2-C closure |
|---|---|
| Three-phase test automation hardening | Deferred independent item for the proposed controlled upstream integration checkpoint. Prefer deterministic Playwright readiness conditions (actual option present; responsive state settled; actual geometry reached) over arbitrary sleeps or repeated reruns. No hardening implemented in this closure. |
| Controlled upstream integration | HOLD; separately authorized next milestone. No integration preparation begun here. |
| C3 authoritative contextual validation | HOLD |
| Undefined ROCOF acknowledgement | HOLD for later validation/parameter/creation integration; explicitly confirm frequency measurements expressed in Hz; do not reclassify, convert, modify samples or waive other prerequisites |
| Operation parameters and dynamic formulas | HOLD |
| Input Waveforms / Calculated Waveform Preview | HOLD |
| Creation and channel management / final legacy retirement | HOLD for the redesigned workspace; preserve existing legacy behavior |
| Slice 1F-B metadata refinement | Independently deferred, non-blocking; not incomplete accepted Layer 1 functionality |
| Separately governed engineering follow-ups | Preserve existing authorization boundaries; no new engineering work here |

### X5. Engineering, runtime and concurrent-worktree protection

The committed backend application tree must remain exactly
`56e624a9167be1b18a5091d8dda29e87637ec7e0`. No backend application file is
changed. Numerical authorities, L-L readiness/create semantics and canonical
ChannelRef projection, legacy DEC-190 override/evaluator behavior, calibration,
provenance, CT/VT, PU, NF and timing authority, Signal Catalogue, operation registry,
shared 0.7rem typography, layout/resizers, legacy workflow and accepted Layer 1,
C1/C2-A/C2-B behavior are preserved.

Read-only runtime observation before closure found **PID 27892**, original start
2026-12-05 06:56:04 MYT, owning listeners 31542/31543 with
`--nf-enabled --ben5k-enabled`. No process restart/stop/replacement or owner
workspace access, enumeration, modification or deletion is part of this closure.
Post-commit process/listener observation is recorded separately; an independently
absent runtime would be reported without recovery.

The read-only concurrent boundary snapshot contains **64 worktrees**, including
this one. Independent prior advancement of `table-s2b` remains recorded in earlier
evidence. Current before/after HEADs and relevant shared-source fingerprints, and
any independently observed advances/new worktrees, are recorded in closure evidence;
other agents are not assumed inactive. This task does not edit, stage, commit,
checkout or integrate another worktree. Read-only fetch is observational only.

### X6. Governance and stop

Consulted repository AGENTS/README, CURRENT_STATE/HANDOFF, architecture reference,
applicable DEC-115/117/118/190/214/218 and accepted C1/C2-A/C2-B/C2-C contracts,
the final accepted manifests/protection evidence, actual code and regression records,
and this explicit owner closure authorization. No existing engineering policy is
changed. No unresolved acceptance decision or scope expansion is introduced.

Create exactly one local acceptance commit of the 24 authorized files, then stop.
Actual post-commit verification and full identity are in the ignored closure report.
**No upstream integration preparation, C3, production correction, test-hardening
implementation, runtime restart, push, merge, rebase or deployment. STOP after
local acceptance closure.**

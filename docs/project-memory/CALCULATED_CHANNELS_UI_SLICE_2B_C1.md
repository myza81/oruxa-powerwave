# Calculated Channels — Slice 2B-C1 Basic Operand Assignment

2026-12-02 (Asia/Kuala_Lumpur). Implementation candidate, **uncommitted and
unstaged**, pending owner UAT. C2/C3, parameter forms, formulas, charts, preview,
Create and saved-channel management remain HOLD.

## A. Authorization and minimalist design

Owner authorization: “Slice 2B-C1 Basic Operand Assignment”, attachment
`a39c3386-03ab-4d67-94d1-522355103ce2`. It approves explicit provisional assignment
and the populated-draft policy, superseding the preparation report's corresponding
unapproved proposals. It does not authorize contextual validation or engineering
changes. The configuration is a flat property editor: operation name, minimal
input label, compact rows/dividers, inline arithmetic operators, small contextual
controls, one explicit selected-channel action and concise pending status.

No nested operand cards, Selected Channel card, validation dashboard, decorative
icons, disabled parameter forms or second operation registry were introduced.
Recording Details remains the visual authority. Existing shared type/control
classes are reused; new CSS is scoped to operand presentation only.

## B. Baseline and governance

Worktree: `<repo>\.local-data\calculated-channels-ic01`.
Branch: `integration/calculated-channels-ic01`. Clean starting HEAD / accepted 2B-B:
`1f127b786a0b54079a08c4a3cca172a02b77bc7a`.
Accepted 2B-A: `1285d366bf3fe8a59439d4a07433ac97c3257151`.
Accepted 2A: `2ea8a027a737c01bb770acbd6363b2ca1640c5b0`.
Read-only fetch confirmed `origin/main` still at pinned engineering baseline
`f120f9bc40c7a2a84b4b21f30df27d97cf61f285`; branch 13 ahead/0 behind.
No newer main or concurrent work was integrated.

Consulted README/CURRENT_STATE/HANDOFF/AGENTS, applicable DEC-171/214/218,
product/architecture guidance, accepted 2B-A findings, 2B-B acceptance and the
focused local preparation report. Actual owner/selection/navigation/reset code,
DTOs, operation registry, calibration preflight and regression contracts were read.
Concurrent calculated-channel/RMS worktree identities and relevant status were
inspected read-only. The accepted engineering assessment was reused, not repeated.

## C. Supported operations

The existing `WW_CC_OPERATIONS` arity metadata enables exactly its current seven
unary/multi operations: reverse_polarity, absolute_value, multiply_constant, rms,
rocof, addition and subtraction. Their operation identity remains fixed for the
session. The remaining seven power/context operations retain their foundation
placeholder and existing legacy access; no role or context assignment is implied.
There are no multiplier, frequency, ROCOF method, null-policy or acknowledgement
controls in this slice.

## D. Assignment interaction and selection presentation

Available Channels browsing remains independent. Its read-only selectedKey and
bubbling selection-change event update the contextual action. A row click, keyboard
selection, filter, collapse or alias change does not assign an input. The action
identifies the exact channel with shared rich labels and recording discriminator,
including when its row is hidden. It reads selection on open and re-resolves it
through `wwSignalCatalogueGet` at activation. No opaque-key/DOM-label parsing or
legacy builder mutation function is used.

Unary uses Set input to / Replace with and Remove. Same-reference replacement is
a no-op, retaining the exact snapshot/version; its button explains “already
assigned.” Replacement with a different reference creates a fresh occurrence ID,
retiring the old occurrence. Arithmetic Add intentionally appends repeats, with
individual Remove and Move Up/Down targeting stable occurrence IDs. Operators are
blank for the first operand, then + or − for the selected arithmetic operation;
unary does not show a misleading operator. There is no arbitrary operand maximum.

Rows show shared channel names and units, with compact recording filenames; trigger
clock/Recording N disambiguation is retained when filenames collide. The action and
tooltips retain the fuller recording/trigger discriminator. Numbers are presentation
only, not canonical identities. Controls have input-specific accessible names;
keyboard focus follows moved/removed occurrences. Actions are explicit buttons,
not per-row navigator Add, double-click, drag/drop or sequential assignment.

## E. Isolated model and canonical serialization

`calculated-channels-editor.js` remains the single draft owner. The session retains
sessionId/workspaceId/workspaceEpoch/fixed operationId/status and adds one ordered
`occurrences` array plus `editVersion`. Each occurrence is `{instanceId,channelRef}`.
Session, array, occurrences and nested refs are frozen. Public inspection is
read-only; bounded commands require the active session ID, supported operation,
visible/current workspace and no pending discard decision. Retired-session commands
cannot mutate a fresh session. Metadata-only label/state refreshes do not edit refs
or increment the draft edit version.

`serializeInputs(sessionId)` returns a frozen ordered reference projection:
source `{kind:'source',source_id,channel_name}` or calculated
`{kind:'calculated',calculated_channel_id}`. Repeats and exact order survive;
aliases, units, occurrence IDs and presentation/grouping data are excluded.
No submission occurs. There is no second mutable input array, saved registry,
parameter state or persisted draft. The operand presenter owns only keyed DOM and
small last-label/removal presentation caches, not a signal or engineering registry.

## F. Structural versus engineering status

Five unary operations allow zero/one occurrence; arithmetic requires at least two
for structural completeness. The UI distinguishes empty/incomplete/complete and
unresolved structural state while always saying **Engineering validation pending**.
Assigned refs, structural completeness and engineering eligibility are distinct.

Existing analog refs from different recordings are provisionally assignable. No
date/station/Time Group/sample-rate/count/display-offset inference, source-ID
inequality restriction, unit/quantity engine, waveform-form detector, browser timing
tolerance or implicit RMS/ROCOF override is introduced. Missing PU metadata does
not create an ENG input requirement. Backend sample-time proof and its approved
tolerance, calibration/reference/CT/VT/NF/PU/RMS/power authorities remain intact.
The legacy arithmetic picker remains unchanged. C1 tests do not establish full
engineering eligibility.

## G. Known blockers and unresolved inputs

Only existing applicable authoritative DTO enums block new assignment:

| DTO field / value | Established meaning and C1 behavior |
| --- | --- |
| Calculated `frequency_staleness.state === 'stale'` | Backend refusal of a stale input to a new calculation; refuse assignment with concise reason |
| Calculated `timing_status === 'incompatible'` | Retained array's input timing is incompatible; refuse new assignment |
| Original `calibration_status === 'invalid'` | Explicit Invalid physical calibration; refuse |
| Calculated `calibration_provenance_status === 'blocked_invalid'` | Invalid physical leaf calibration; refuse |
| Calculated `calibration_provenance_status === 'blocked_structural'` | Backend-established blocked dependency provenance; refuse |

Source DTO summary is populated from channel calibration authority by the existing
import service. Calculated provenance enums come from existing API
`_compute_provenance`; generic creation's `_check_creation_authority` rejects
Invalid across engineering types and blocked dependency traversal. Exploratory
unverified, not-assessed/qualification states and missing/unknown metadata are not
promoted to hard blockers. No universal Verified-only rule is introduced. Missing
BEN authority and other hard prerequisites not reliably established by the available
summary remain for authoritative later validation, rather than guessed locally.

Already assigned occurrences remain when metadata becomes blocked. Genuine
producer removal retains the occurrence/ref and last readable name as unresolved,
with explicit removal or unary replacement available. Arithmetic replacement uses
its approved Remove/Add workflow. Temporary inventory disappearance after an
update is shown as unavailable/reloading, not genuine removal; restoration resolves
the same occurrence without a draft edit. No result is recalculated.

Missing general contextual read-only validation, power representation qualification,
RMS/ROCOF acknowledgement integration and future parameter-dependent prerequisites
remain later-slice dependencies. A catalogue revision/timing token is not a complete
engineering qualification; C1 never caches a successful engineering verdict.

## H. Populated draft and navigation lifecycle

Population is exactly occurrence count > 0, including retained unresolved inputs.
Removing the last occurrence restores prompt-free empty behavior. Populated Back,
Cancel, Use existing editor and ordinary page navigation use the existing modal
conventions: Keep editing / Discard. Keep preserves the exact draft snapshot and
editor state; Discard retires it before continuing. Legacy handoff never transfers
unsaved operands. No multiple parked drafts or cross-document persistence exists.

The central `shellSetCurrentPage` now asks the editor before changing shell state or
visibility. The hook is inert for unrelated/inactive/empty/legacy-default sessions
and navigation that remains on Calculated Channels. One pending continuation is
owned by the session; latest explicit intent wins, Keep clears it, and retirement
clears it before any stale destination can execute. The shared dialog traps focus,
Escape/backdrop mean Keep, and commands cannot edit through a pending decision.

A native beforeunload handler is registered only while populated and removed when
empty/disposed. Browser support/sticky-activation restrictions still apply; custom
native warning text is not promised. Actual reload warning/dismissal is exercised.

The existing genuine workspace-reset dialog and delete-before-rotate semantics are
preserved: cancel/failure keeps the exact draft, successful reset discards without
a second late prompt. The existing confirmation also covers a populated unresolved
draft when the recording count is zero, so removing the final recording cannot
silently bypass draft protection. This is a narrow frontend confirmation condition,
not a backend/reset algorithm change. Unexpected workspace/epoch invalidation
retires immediately on the existing lifecycle events, current-state access or a
command. Late callbacks cannot revive it. Catalogue selection/search/scroll,
Layer 1 state, layout preferences, theme and waveform visibility remain independent.

## I. Visual consistency and responsive layout

Existing `ww-rd-*` config, heading, row-name/meta, edit-button and readonly-note
classes provide fonts, weights, line heights and controls. Only scoped flat-row,
divider, gap, overflow and containment rules are added. No shared typography/theme
rule changes. Computed name/unit typography matches actual Recording Details;
shared electrical helpers and measured true subscript glyphs are tested.

Desktop rows and their single contextual action stay together near the top rather
than separating them with decorative whitespace; larger lists scroll independently.
No nested card, parameter/select/form field, chart or validation section appears.
Both desktop dimensions/themes and 640/720/800/943/944px widths are exercised.
Both existing resize controllers and their 260/500px left bounds, Configuration
width, 50:50 waveform allocation, 260px waveform minima, 10px gap and 0.7rem shared
sort label remain. Stacked Available retains its accepted 400px minimum.

**Owner review condition:** Configuration retains the accepted stacked **200px**
basis. The populated three-row example leaves approximately **26px** of operand
scroll viewport, so a full row's name/unit may require scrolling. The status and
contextual action remain reachable and there is no horizontal overflow, but this
is a narrow-layout usability limitation. No new Configuration minimum was silently
applied. Proposed for owner review: 400px minimum for this card in stacked mode
would add about 200px of operand viewport; alternatively 320px adds about 120px.
These are layout proposals, not implemented or approved policy. Exact final measured
geometry and screenshot pointers appear in the verification appendix.

## J. Performance and resources

Operand DOM rows are keyed by occurrence ID; removal/reorder preserves other
occurrences and row identity. Input actions do not rebuild Available Channels.
Selection is resolved through the required existing catalogue getter; that getter
does an in-memory catalogue projection, so this is not a claim of zero catalogue
lookups. Assigned row metadata comes from the same producer authorities, bounded
to those refs. No backend inventory, detector, waveform/calculation or new contextual
validation requests occur during editing. Catalogue metadata updates coalesce a
presentation frame; no resize/theme draft mutation or engineering validation occurs.

Existing catalogue subscription count stays at 10; the owner reuses its existing
lifecycle subscription. Fixed active module listeners are 32 (previously 25), with
two MutationObservers and one ResizeObserver unchanged. The extra seven fixed
listeners are three delegated operand/selection listeners and four modal listeners.
One beforeunload listener adds/removes with population: 33 active populated, 32
empty. No per-row listeners or added observers. Label/removal caches are pruned and
cleared with session/reset lifecycle. Finite 12-cycle reopen and 170-occurrence
tests measure resources and interactions. Full actual samples are retained in
`.local-data/slice2bc1-evidence/performance.json`; see appendix for final numbers.
These are local measurements, not universal bounds or evidence that the accepted
approximately 0.6s/3,037-row catalogue limitation has been resolved.

## K. Modified-file inventory

All nine pending paths remain unstaged/uncommitted:

1. `frontend/index.html`: scoped stylesheet/script includes, Configuration contents,
   discard modal, central pre-navigation hook and populated-zero-recording reset
   confirmation condition.
2. `frontend/calculated-channels-editor.js`: existing owner's immutable occurrence
   commands, serialization and approved lifecycle.
3. `frontend/calculated-channels-editor-operands.js`: flat keyed presentation and
   source-backed known-state display, no request/engineering engine.
4. `frontend/calculated-channels-editor-operands.css`: scoped layout only.
5. `browser-tests/calculated-channels-operands.spec.js`: focused functional,
   lifecycle, visual and resource evidence.
6. `browser-tests/calculated-channels-editor.spec.js`: include new presenter in
   resource ownership and update 25 → 32 fixed listener expectation only.
7. `browser-tests/calculated-channels-editor-layout.spec.js`: same bounded resource
   expectation/ownership update; no geometry/engineering assertion weakened.
8. `backend/tests/test_frontend_calculated_operand_editor.py`: static frontend
   boundary guards, not backend production changes.
9. This report.

Ignored `.local-data` contains runtime/test configs, XML/logs, gallery, metrics and
protection manifest. Prior 2B-B general evidence was copied under
`slice2bc1-evidence/prior-2bb` before regression writers reused its output paths.
Accepted reports, navigator/shell/operations/information/waveform assets and
existing layout JS/CSS remain unchanged.

## L. Engineering protection

Backend application code/schemas/services/domain/configuration, numerical kernels,
API contracts and deployment files are unchanged. The backend tree identity at
HEAD remains `5a1a23393b4fd1d760c99c3f6e408ec4811ad84a`; the only pending backend
path is a frontend static test. No engineering tolerance, NF/calibration/PU/CT/VT
or L-L workflow changes occur. Catalogue keys/ChannelRefs and saved definitions
are preserved. No default feature gate, dependency or persistent preference changes.

The only changes to existing shared inline JS are the explicitly authorized
central navigation decision and the related reset-confirmation condition. The
protection manifest reconstructs the original index after removing these bounded
changes, new markup and includes, and verifies no other inline/global change.
Layer 1/2B-B assets, accepted 2A sizing assets, accepted reports, staged-index status
and pending-path fingerprints are checked. No concurrent worktree is modified.

## M. Automated verification and failure disclosure

Final run counts and raw evidence locations are appended below. Do not sum
overlapping focused/static/regression runs. The original 2B-A 875 contracts remain
historical, not new C1 engineering qualification.

First focused run: 12 tests, 11 passed, one native reload/dismiss fixture timeout;
the native warning itself was received, but the following state read timed out
after dismissal through Playwright's reload call. The fixture now initiates an actual
scheduled document reload, receives/dismisses the warning and verifies state.
No production warning suppression or test skip was introduced.

Second focused run adds resource coverage (13 tests): nine passed, four visual
cases failed. A catalogue row race required waiting for the actual navigator
render-complete state after clearing search. A desktop compact-flow refinement
let stacked Configuration grow intrinsically above its accepted basis; a scoped
stacked-list flex-basis rule preserves the existing card sizing instead. Keyboard
focus restoration after keyed row movement was also made explicit and verified.
Final reruns exercise the corrected candidate; failures remain in logs/XML.

Static checks cover request/registration/builder isolation, navigation hook order,
shared catalogue/electrical labels, precise known-state enums, absence of a new
Verified-only/unit/timing engine, scoped CSS and script dependencies, plus applicable
accepted frontend guards. Browser regressions retain ordinary legacy defaults,
Layer 1, shared catalogue, empty editor, real resize geometry and other central
navigation consumers. Exact inventories are in local JSON/XML. Passing C1 UI
checks is not a claim of fully validated engineering inputs.

## N. Outstanding conditions

Owner UAT remains required for compact density/truncation, contextual provenance
and the stacked Configuration limitation/proposed minimum change in I. Browser
native warnings depend on browser policy and user activation; no draft persistence
backs up reload/close. A missing/unknown DTO field cannot provide authoritative
engineering readiness; C3 must address full contextual validation separately.
Parameters, acknowledgements and power/context roles remain deferred.

Seven malformed/provenance examples and explicit invalid/timing/blocker screenshots
use documented presentation-only DTO boundary fixtures. Real saved calculations,
real recording-following stale RMS metadata, actual saved-input deletion, real
reset behavior and native browser warnings are exercised separately. No fabricated
waveform is introduced. Local latency/resource samples have finite-cycle limits.
Slice 1F-B is independently deferred and non-blocking; calculated-only Cursor A
repair and consolidated NF follow-up retain their separate governance.

## O. Owner UAT and recommendation

URL: <http://127.0.0.1:31543/index.html?ccEditor=foundation>.
Ordinary URL retains the existing legacy editor. Actual application gallery:
`.local-data/slice2bc1-evidence/index.html`.

1. Upload recordings; open Calculated Channels and Configure any C1 operation.
   Select a channel and confirm no automatic assignment. Activate its named
   Set/Replace/Add action; inspect canonical identity despite aliases/hidden rows.
2. Unary: Set, select another without replacing, explicitly Replace, try same-ref
   no-op and Remove. Arithmetic: A+A, A−B−A, individual repeated-input removal and
   keyboard Up/Down ordering. Confirm inline operators/units and concise provenance.
3. Review provisional cross-recording inputs, pending status and known blockers.
   Remove a genuinely assigned channel and inspect its retained unresolved occurrence;
   a temporary metadata reload must retain its identity without claiming removal.
4. Populated Back/Cancel/navigation/legacy: Keep editing preserves the exact draft;
   Discard completes the latest intended destination without operand transfer.
   Removing the last occurrence exits without a prompt. Test native reload warning
   after user interaction and canceled/failed/successful workspace reset behavior.
5. Compare themes and both desktop sizes, long operand lists and both resizes.
   At narrow widths inspect independent scrolling and the reported 200px Configuration
   limitation; review the proposed minimum separately. Other seven operations retain
   their foundation/legacy workflows, and waveform panes remain placeholders.

Recommendation: GO for bounded desktop/functional owner UAT; review the explicitly
reported narrow Configuration sizing proposal before treating that layout as fully
accepted. No minimum change is assumed. C1 stays unstaged/uncommitted; C2/C3 and
all later functionality remain HOLD. Established project/engineering decisions are
preserved; owner-approved C1 assignment/lifecycle amendments only, no policy conflict
or unauthorized scope deviation. **STOP for owner UAT.**

## Verification appendix — final candidate

All paths below are relative to this worktree's ignored `.local-data`. Results are
separate runs, not summed into one unique/uninterrupted suite:

| XML/log stem (`slice2bc1-*`) | Tests | Passed | Assertion failures | Errors/timeouts | Skipped | Elapsed |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| `focused-r1` | 12 | 11 | 0 | 1 | 0 | 319.524s |
| `focused-r2` | 13 | 9 | 3 | 1 | 0 | 211.685s |
| `focused-final` | 13 | 13 | 0 | 0 | 0 | 184.608s |
| `visual-final` | 4 | 4 | 0 | 0 | 0 | See XML; four visual cases only |
| `regression-r1` | 111 | 111 | 0 | 0 | 0 | 553.426s |
| `static` | 139 | 139 | 0 | 0 | 0 | 27.079s |
| `static-final` | 139 | 139 | 0 | 0 | 0 | 24.899s |

The final visual-only run follows a fixture correction that reselects the restored
channel after the unresolved-state capture, so every narrow screenshot measures
the realistic **named, two-line contextual action**. No production change occurred
after the final 13-test suite. The earlier post-removal no-selection action left
43px, while the actual selected action leaves 26px; the report uses the latter.
Both states retain the same 200px card basis. The 111-case regression ran alongside
the focused corrections; final focused/static and visual cases cover the affected
C1 code. There was no full repeated 111-case run or new backend numerical suite.

The 19-file browser inventory is `slice2bc1-regression-files.json`: accepted Layer 1
shell/navigator/operations/layout/vertical resize/performance/information/authority/
saved waveform/context/integrated/IC-01/default-off/enabled visual contracts; both
2A editor/layout files; shared Signal Catalogue; both 2B-B browsing/UAT files; and
Event Reconstruction navigation/isolation. Static inventory is
`slice2bc1-static-files.json` (13 files), including seven new boundary guards.
No engineering assertion or geometry bound was relaxed. Only fixed resource
ownership/count expectations in the two accepted editor tests changed.

Final local performance samples: 20 individual browser Add interactions have
**98.2ms median**, **107.3ms sampled p95** (includes Playwright click/render waiting).
An additional 150 bounded commands took **26.2ms** in-page, coalescing presentation
to a frame and producing 170 occurrences. This bulk command sample is not a
per-user-action latency promise. Large-list scrollHeight was 8,410px with 643px
clientHeight at 1440×1000. Keyed row identity survived movement. Active listeners
were 32 empty / 33 populated / 32 after final exit; the sole dynamic beforeunload
listener was removed on exit. Fixed observers stayed 2 Mutation / 1 Resize;
subscribers stayed 10. Twelve populated reopen/discard cycles ended with zero
operand DOM rows, zero navigator catalogue scans and zero interaction API requests.
Listener add totals rose as the warning was correctly re-registered; active count
remained bounded. Full samples are retained in `slice2bc1-evidence/performance.json`.

Final four theme/size geometry JSON files each include 640/720/800/943/944px:

| Width at 800px viewport height | Mode | Configuration height | Operand viewport (rect / client) | Three-row scrollHeight | Available height | Input / Preview heights | Document overflow |
| ---: | --- | ---: | --- | ---: | ---: | --- | ---: |
| 640 | Stacked | 200 | 26.46875 / 26 | 148 | 400 | 260 / 260 | 0 |
| 720 | Stacked | 200 | 26.46875 / 26 | 148 | 400 | 260 / 260 | 0 |
| 800 | Stacked | 200 | 26.46875 / 26 | 148 | 400 | 260 / 260 | 0 |
| 943 | Stacked | 200 | 26.46875 / 26 | 148 | 400 | 260 / 260 | 0 |
| 944 | Three-column boundary | 616.921875 | 148.40625 / 148 | 148 | 616.921875 | Existing bounded split | 0 |

Values are px. Both themes give identical geometry and 100% zoom. The operand
viewport is deliberately content-sized on desktop, so the action follows the rows;
long lists shrink/scroll to available height. Under the accepted stacked basis
the named action/status remain visible, but the 26px input viewport is an explicit
UAT limitation. Proposed 320/400px card minima would add approximately 120/200px;
neither is implemented. Existing accepted layout tests protect the normal desktop
rectangles and both resize mechanisms.

The gallery contains **62 actual application screenshots**: ten operation/state
examples plus five narrow/boundary states for each desktop capture series in both
themes, and two 170-occurrence captures. Known-blocker/unresolved illustrations
are labeled as presentation DTO fixtures; real stale-RMS and saved-deletion tests
are separate. Shared name typography is 12px/600/17.4px line height and metadata
10.4px/400/15.08px, equal to Recording Details. True electrical glyph assertions
pass on assigned saved L-L names. Direct inspection included dark ordered rows,
light blocker, dark unresolved, light discard, hidden-selection and stacked images.

Protection: `slice2bc1-evidence/candidate.json` records all nine pending-file
SHA-256 fingerprints, unchanged HEAD/empty index, protected Layer 1/2B-B/2A assets
and accepted reports, no backend application/config/deployment diff, and exact
reconstruction of original index.html outside authorized markup/includes and two
lifecycle hooks. Pending JavaScript `node --check`, Python syntax, untracked
whitespace and `git diff --check` pass. No staged/committed C1 paths.

Temporary default-off verification runtime 31544/31545 was stopped after the
accepted regressions; primary 31542/31543 remains for UAT. No owner runtime was
restarted. Node NO_COLOR, Git user-ignore access and Windows newline notices are
environment warnings, not hidden test skips. No push, integration or deployment.
**STOP for owner UAT; C2/C3 remain HOLD.**

## P. Owner UAT assignment-control refinement — 2026-12-03

### P1. Authorized presentation and preserved behavior

The owner requires the existing two-line selected-channel container to remain,
with a compact right-hand + button as its sole explicit assignment action.
Visible Add / Set input to / Replace with prefixes are removed from the channel
name. Their operation-specific meaning remains in accessible names and tooltips.
This amendment concerns presentation/control placement only; the original C1
implementation and verification history above is retained.

The container is now a read-only horizontal flex element: the first line is the
existing shared channel display label, and the second is recording filename and
trigger clock/discriminator. The + button retains `wwCcOperandAssign` and its
existing click listener, using the same `ww-rd-edit-btn` class as Move/Remove.
Information text is not a button and clicking it does not assign. The same visible
`+` is used for all seven operations, while its title/aria-label says Add, Set input
to or Replace with followed by the exact channel and recording discriminator.
Existing no-selection, unavailable, same-reference no-op and engineering blocker
conditions still disable assignment; their explanations remain. Read-only selected
information stays legible independently of the disabled icon action.

No draft-owner, command, canonical serialization, assignment, blocker, removal,
navigation/reset/unload, backend or engineering function was changed. Append versus
set/replace/no-op semantics remain those authorized for C1. C2/C3 remain HOLD.

### P2. Styling and actual geometry

The original container's shared edit-control typography/border/padding is reused,
with read-only cursor/hover behavior. A one-time computed font-family read from
the real shared icon button preserves the former native button's font family on
the semantic read-only container, without a hardcoded platform font or new type
scale. Name and recording text retain actual **Arial 10.4px / 500 / 16.64px line
height**, colors, padding and other compared type properties in both themes.
No shared CSS or theme token was modified.

The flexible information area uses `flex: 1 1 0` and `min-width: 0`; both lines
truncate with ellipsis. The + button uses `flex: none`, remains on the right and is
vertically centered. Long names and long recording filenames cannot overlap or
push the button out of the container. Full action/name/provenance remains in its
plain accessible name/title; rich electrical names still use shared formatters.

Actual before/after comparisons in both themes at 1440×1000, 1280×800,
640×800, 943×800 and 944×800 show:

- Selected container height unchanged: **37.28125px**.
- + button: **22.078125 × 20.640625px**, with the same computed font, weight,
  line-height, padding, radius, border and color as the actual operand Remove button.
- All four workspace-card bounding rectangles exactly equal the baseline.
- Name and recording computed-style records exactly equal the baseline.
- No horizontal document overflow; icon stays beyond the information area's right
  edge and within the container, with its vertical midpoint within 1px of center.

Long-field tests additionally exercise 1280/640/943px. The accepted stacked
Configuration minimum/basis remains 200px and Available Channels remains 400px;
the separately proposed Configuration minimum-height refinement is neither included
nor silently approved. The earlier named-action operand viewport limitation remains
documented independently.

### P3. Verification and actual screenshots

`browser-tests/calculated-channels-assignment-control.spec.js` checks all seven C1
operations in both themes: raw visible names without prefixes, read-only text click,
Enter/Space activation, action-specific accessible names/titles, unary set/replace
and same-reference no-op, arithmetic append, hidden selection and duplicate-source
recording discrimination, long name/filename containment, known blocker retention,
shared true-subscript glyphs, unchanged legacy/saved/visible state and zero
interaction API requests. Paired geometry/style JSON supplies actual baseline
comparison; the checked-in test does not require ignored historical capture files.

| Separate XML/log stem (`slice2bc1-control-*`) | Result | Elapsed |
| --- | --- | --- |
| `before` | 2 baseline capture tests passed | 27.072s |
| `after-r1` | 1 passed, 1 timeout/error | 227.152s |
| `after-final` | 2 tests passed, all seven operations/theme in each | 64.843s |
| `regression` | 33 passed, 1 timeout/error, 34 cases | 269.810s |
| `layout-rerun` | The one timed-out resize case passed unchanged | See XML |
| `static` | 139 passed, no failures/errors/skips | 20.112s |

The first new-test timeout was a fixture attempting to clear the retained navigator
search after the editor had closed. Search is now cleared after reopening; no
production fix or assertion relaxation was needed. The final new tests pass.
The existing resize case timed out in its pre-editor `networkidle` wait, before
the assignment surface opened. Its unchanged isolated rerun passes. Passing
evidence therefore covers all 34 unique regression cases; there was not a second
all-green 34-case run. These overlapping runs are not summed. Existing C1 lifecycle,
resource, draft/engineering protection and both 2A editor/layout suites are included,
plus accepted stacked Available Channels geometry. Only one static rich-label
expectation was adjusted: the shared core composer remains required, while the
new visible name directly uses shared name helpers because it has no composed verb.

Actual gallery: `.local-data/slice2bc1-control-evidence/index.html` — **58 images**:
10 before captures, paired desktop/stacked after captures, every operation's
empty/set-versus-selected context in both themes, long fields, blocked and shared
electrical-symbol cases. Per-theme JSON stores compared geometry/styles. Direct
inspection included the dark hidden-selection Subtraction view, light 1280px RMS
view and dark 640px long-name/filename view. The + remains inside the same container;
there is no standalone/central substitute control or separate Selected Channel card.

### P4. Inventory, protection and UAT stop

The entire pending C1 inventory is now **ten paths**: the nine in K plus
`browser-tests/calculated-channels-assignment-control.spec.js`. Compared with the
prior verified C1 candidate, this refinement changes only `frontend/index.html`,
the operand presenter JS/CSS, the one static frontend expectation, the appended
report and the new focused test. Existing draft owner and earlier functional/editor/
layout test files retain their prior bytes. Starting nine-file C1 fingerprints were
verified before changes; source/report snapshots are preserved locally.

Current protection evidence is
`.local-data/slice2bc1-control-evidence/candidate.json`. It verifies the prior report
as an unchanged prefix, exact draft-owner/other accepted pending-file fingerprints,
only assignment-container markup changed in index.html since the previous C1
candidate, and only selected-information rendering/style changed in the presenter.
Assignment commands, canonical references, metadata/blocker functions, event handlers,
backend production files, shared/global styles, accepted layout policy, deployment
configuration and HEAD remain unchanged. Index is empty. Syntax, whitespace and
`git diff --check` pass. Baseline stays `1f127b786a0b54079a08c4a3cca172a02b77bc7a`;
read-only fetch still found the pinned engineering baseline, with no integration.

Owner UAT: use the existing foundation URL, select a channel and inspect its two
read-only lines. Only + assigns; try each unary/arithmetic operation, hidden selection,
same-reference no-op, keyboard activation, long fields and blockers. Compare both
themes and stacked/desktop layouts. Review Configuration sizing separately.

Repository memory, applicable DEC-171/214/218, actual C1 report/source/shared styles
and regressions were consulted. Established assignment/engineering policy is
preserved; only this owner-approved presentation amendment applies. No conflict or
scope deviation. **All C1 changes remain uncommitted and unstaged. STOP for owner
UAT. C2/C3 remain HOLD; no push, integration or deployment.**

## Q. Final owner acceptance and local closure — 2026-12-03

**[OWNER ACCEPTED] SLICE 2B-C1 OWNER UAT RESULT: PASSED.** The owner accepts the
functional unary/arithmetic editor and final two-line, right-hand + assignment
control. This closes C1 locally and supersedes earlier pending-UAT/commit HOLD
statements for C1 only. The original implementation, all failure/rerun records,
measurements and assignment-control refinement in A–P remain preserved verbatim.

Accepted: minimalist flat layout; explicit assignment; read-only channel/recording
information at left and compact vertically centered + at right; no visible action
prefixes, with operation-specific accessible names/tooltips; ordered/repeated
arithmetic and unary set/replace/no-op semantics; immutable isolated draft;
populated-draft exit/reset/unload protection; applicable source-backed blocker
policies. No contextual engineering-validation claim is added by this acceptance.

**The stacked Operation Configuration minimum remains 200px for this checkpoint.**
Its documented approximately 26px operand viewport with a named two-line action
remains an outstanding future layout-review limitation. The proposed 320/400px
alternatives were not implemented or approved. Accepted Available Channels 400px
stacked minimum, desktop geometry, waveform minima of 260px, independent sizing,
theme and shared type conventions remain intact. The accepted large-catalogue
approximately 0.6s rendering observation remains documented, with no virtualization
or unrelated optimization introduced during closure.

### Q1. Exact acceptance inventory

The dedicated local commit contains exactly these ten paths:

1. `backend/tests/test_frontend_calculated_operand_editor.py`
2. `browser-tests/calculated-channels-assignment-control.spec.js`
3. `browser-tests/calculated-channels-editor-layout.spec.js`
4. `browser-tests/calculated-channels-editor.spec.js`
5. `browser-tests/calculated-channels-operands.spec.js`
6. `docs/project-memory/CALCULATED_CHANNELS_UI_SLICE_2B_C1.md`
7. `frontend/calculated-channels-editor-operands.css`
8. `frontend/calculated-channels-editor-operands.js`
9. `frontend/calculated-channels-editor.js`
10. `frontend/index.html`

Message: `feat(calculated-channels): complete basic operand assignment (Slice 2B-C1)`.
The full resulting SHA and clean tree/index are recorded in the closure handoff
and ignored local checkpoint evidence; this report does not self-reference its
not-yet-created commit identity.

### Q2. Integrity, verification and engineering protection

Before appending this acceptance, **all ten files exactly matched** the final
`.local-data/slice2bc1-control-evidence/candidate.json` SHA-256 fingerprints,
including the report. Only this appendix changed afterward; production/test
candidate bytes are unchanged. Their behavioral results remain applicable without
an acceptance-only rerun. Final syntax, whitespace, exact scope/index and staged
content checks precede the commit. Evidence and pre-append report are retained in
`.local-data/slice2bc1-closure/`; prior UAT manifests/history are not overwritten.

Historical test inventories remain separate, including the original focused
failures/reruns, final 13 focused passes, final four visual passes, 111 regression
passes and 139 static passes, and the assignment-control two-test captures/rerun,
34-case regression with its unchanged single-case rerun and 139 static passes.
No overlapping results are combined into a misleading unique/uninterrupted total.

Starting HEAD is the expected `1f127b786a0b54079a08c4a3cca172a02b77bc7a`; the index
was empty. Read-only fetch now finds **origin/main advanced** to
`93f8e6294cb83a74dc2b9518702003763255568f` (13 commits beyond the pinned engineering
baseline). The local integration branch was 13 ahead/13 behind that updated main.
The engineering baseline used for this accepted checkpoint remains
`f120f9bc40c7a2a84b4b21f30df27d97cf61f285`; **no newer main was integrated**.
Git history identifies the intervening RMS Display R1–R5 changes and PR #17;
upstream project-memory status text is a pre-merge snapshot, so actual Git ancestry
is used to distinguish publication from incorporation into this branch. Nothing
about deployment or owner acceptance of those separate changes is inferred.

Backend production application/schemas/services/numerical authorities, original
engineering protection, accepted Layer 1 and sizing/navigator assets, deployment
configuration and concurrent worktrees are unchanged. The only committed backend
path is a frontend static guard test. CT/VT/PU/NF/RMS/power/timing authority,
ChannelRefs and the legacy picker restrictions are preserved. No source refactor,
engineering correction or new policy is performed during closure.

### Q3. Later dependencies and authorized preparation

After the clean checkpoint, only focused **read-only C2 preparation** is authorized:
assess C2-A single-phase power, C2-B three-phase power and C2-C context-only L-L,
reusing accepted 2B-A/preparation findings and current accepted contracts. Preserve
the C1 minimalist presentation, independent selection and lifecycle; explicit role
selection followed by selected-channel + assignment remains a proposal subject to
owner approval. No first-empty-role or automatic channel-row assignment is approved.

General contextual validation/C3, power waveform representation qualification,
future parameter/confirmation integration, full calculation/preview/Create and
any integration of newer engineering work remain separately governed. Absence from
automatic suggestions is not manual-input ineligibility. The 200px Configuration
limitation, large-catalogue observation and browser native-warning limitations remain
documented outstanding conditions, not newly repaired features.

Slice 1F-B stays independently deferred and non-blocking. Calculated-only Cursor A
repair and other engineering follow-ups retain their separate governance.
README/CURRENT_STATE/HANDOFF, applicable DEC-171/214/218, product/architecture
guidance, actual source/accepted records and upstream Git evidence were consulted.
Existing engineering policy is preserved; no conflict or scope deviation. Create
only the authorized local C1 acceptance commit, prepare the read-only C2 report and
**STOP for owner review. No C2 implementation, push, merge, rebase, integration or
deployment is authorized.**

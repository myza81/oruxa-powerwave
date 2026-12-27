# Calculated Channels UI - Slice 2B-C2-B

2026-12-04 (Asia/Kuala_Lumpur). Implementation candidate; owner UAT pending.
Changes remain **uncommitted and unstaged**. C2-C and C3 remain **HOLD**.

## A. Owner authorization and approved design

Owner attachment `5d5d71ef-a495-4427-8338-aa113b3bee8e` authorizes only
three-phase power input assignment, following accepted C2-A and DEC-208-L local
closure. Three flat pair groups supersede the preparation's compact-table idea.
The existing property editor, one selected-channel container and small + action
are retained. Editable engineering acknowledgements are deferred; applicable
discovery-supplied requirements are read-only.

Project-memory startup, applicable DEC-207 amendments, DEC-208 D-Q and alignment,
DEC-214/218, architecture, product direction, accepted reports and the completed
C2-B preparation were consulted. No full engineering audit was repeated.
Historical accepted reports and engineering policies are preserved. The DEC-208
implementation follow-up records the newly authorized scope without rewriting
the earlier future-design-only checkpoint.

## B. Accepted repository and backend baseline

| Item | Actual baseline |
| --- | --- |
| Worktree | `D:/Programming/oruxa-powerwave/.local-data/calculated-channels-ic01` |
| Branch | `integration/calculated-channels-ic01` |
| HEAD, unchanged during implementation | `ffb1f2024d90a51d5483cba20fe7bf4e22cbea98` |
| Accepted C2-A checkpoint | `95bf99a192b91a819470205760998b7cc465fd4e` |
| Accepted C1 checkpoint | `1e33ff0d5b3cd72d01e4fc58e1b1d8e3c6cecbfe` |
| Backend application tree | `1c224fca8d41fc78eaa2d6d185d9bf64e33b3d5a` |
| Origin | `https://github.com/myza81/oruxa-powerwave.git` |
| Read-only fetch observation: origin/main | `eef2df273b4ce548fa4fae44ff6bb15aad422d5d` |
| Branch relative to origin/main | 16 ahead / 32 behind |
| Initial working tree and index | Clean |

No newer-main integration occurred. `.local-data/slice2bc2b-evidence/baseline.json`
contains the initial tracked-file SHA-256 inventory and Git observations.
The backend tree above supersedes the older pre-alignment fingerprint; it is not
incorrectly described as unchanged across DEC-208-L itself. It is preserved
through this C2-B candidate. Read-only concurrent snapshots and final comparison
are in the same evidence directory; independent activity is not integrated.

Final shared-ref observation differs from the initial fetch: `origin/main` is
`8efeec6f11c56d319d3f9519c6e39332f6d00acc`, with this branch **16 ahead / 36 behind**.
HEAD remains the accepted checkpoint. The read-only concurrent comparison observes
HCG changing independently from `f329ac521cc07b2f6d2e6dd6b99018d592f2f5a5` on
`feature/hcg-s1-uat-refinement-01` with pending changes to clean
`0338b267e205727bbf02fe53ea83e02bc1cdfc05` on
`docs/hcg-s1-uat-refinement-01-acceptance-20261204`. The other six observed checkout
HEAD/branch/status/diff snapshots are unchanged. No concurrent checkout is edited
or integrated by this task; this report does not claim that independent work stopped.

## C. Supported operations

Only existing registry arity `three_phase_power` is added to the accepted editor:

- `three_phase_active_power`.
- `three_phase_reactive_power`.
- `three_phase_apparent_power`.

The registry and operation identities are unchanged. Operation is fixed for the
session. The seven C1 and three C2-A operations retain their contracts. Line-to-Line
Voltage configuration remains foundation-only; the ordinary URL keeps the legacy
destination. The temporary exposure remains `?ccEditor=foundation`.

## D. Three flat pair groups

The existing role list contains three flat sections, each with its heading,
Voltage row and Current row. Existing C2-A buttons, labels, metadata, Clear action
and subtle border tokens are reused. There are no nested cards, table cells,
additional operation headings or permanent reference-detail panel.

New CSS is limited to flat group structure/dividers and in-place identity
inspection in three-phase rows. It introduces no font scale, global styling,
card-size policy or new theme definition. The selected-channel box is unchanged.

## E. Six-role immutable draft architecture

Fixed descriptors are `pair1_voltage`, `pair1_current`, `pair2_voltage`,
`pair2_current`, `pair3_voltage`, `pair3_current`. Their kinds reuse the existing
Voltage/Current compatibility predicate. They are request positions, not inferred
physical phases or sequence-component symbols.

`calculated-channels-editor.js` remains the sole editable owner. Its frozen
session, occurrences, ChannelRefs and pairing evidence retain session/workspace /
epoch identity and edit revision. No independently editable six-reference array,
summary model, legacy mirror or new operation registry is introduced. Unchanged
same-role references retain occurrence IDs; replacement/clear affects only that
role. Public inspection and derived serialization are deeply read-only.

## F. Manual targeting and assignment

Initially no target exists. Engineers can select a channel before or after an
explicit role target and activate + to assign/replace. Target and selection changes
alone do not edit the draft. There is no automatic target, advance, assignment,
phase classification or Move control. Clear and same-role same-reference no-op
preserve the other five positions.

Manual always shows the accepted two-line selected-channel box. Untargeted + is
disabled with "Select an electrical role." Picker and locked association hide
the entire box and its assignment note with zero geometry and no keyboard target.
The canonical catalogue selection survives hiding and resolves afresh on return.
Cancel preserves the prior target/presentation; Manual resets the target explicitly.

## G. Shared quantity and distinct-reference guards

The accepted `wwCcPowerRoleRestriction` consumes authoritative `engineeringType`.
Voltage/Current and canonical Undefined are provisional; missing or future values
remain unclassified, rather than being relabelled Undefined. Known incompatible
canonical quantities are blocked. Existing physical-calibration, dependency,
frequency-stale and incompatible-timing blockers remain intact.

One canonical identity projection uses source ID + channel name or calculated ID.
The same six-role duplicate guard is reused for navigator paint/interaction,
selected action, owner command and temporary proposed atomic set. It excludes the
same target and identifies another occupied role. Display aliases do not define
identity. C1 repeated operands and accepted C2-A duplicate semantics are unchanged.

Tests exercise every role in all three operations against Voltage, Current, Power,
Frequency, ROCOF, Undefined, missing and unrecognized metadata. Mouse, Enter/Space,
hidden selection, stale enabled DOM, invented target and direct command cases are
covered. Atomic duplicates, quantity mismatch, calibration refusal and stale
inventory reject before any occurrence creation or commit.

## H. Complete automatic discovery and application

The existing GET `/api/v1/workspaces/{workspace_id}/vi-pairs` supplies complete
sets from original analog metadata. No waveform arrays, detector, endpoint or
single-phase candidate combination is introduced. One applicable discovery runs
per power session, with relevant original-inventory refetch and existing race guards.

Choose V-I set opens the accepted compact native dropdown with a placeholder.
Explicit complete-set choice resolves exactly its six supplied refs in supplied
pair order. The presenter checks live blockers/distinctness/currency; the owner
independently checks current request, session, evidence, source/inventory signature,
ordered refs and live blockers before one atomic commit. A rejected set leaves
the previous draft intact. The same role groups form the locked summary.

Real imported ABC, RYB and L123 COMTRADE fixtures exercise discovery and actual
backend ordering; their responses are retained as `actual-*-discovery.json`.
These are owned test workspaces, separate from owner data.

## I. Corrected incomplete-set presentation

A native read-only disclosure presents actual incomplete groups: recording,
context, supplied convention, reason and missing-phase not-found versus
needs-confirmation distinctions. Incomplete groups are never picker options,
never partially applied and have no invented IDs. Manual remains available for
loading, failure or no complete suggestions. There is no browser pair-count gate.

The isolated actual backend's existing lone-pair/two-pair browser discovery tests
pass in the legacy suite, establishing DEC-208-L behavior at the tested runtime.
Projection fixtures separately exercise specific incomplete-message permutations;
their screenshots are explicitly labelled presentation-only. They are not claimed
as newly discovered engineering evidence.

## J. Phase display and acknowledgement deferral

Only a current automatic association displays supplied `pairs[].phase` and
`phase_convention`. Manual, changed-evidence and retired states use neutral pair
positions. No `phase_display` is synthesized, no channel-name phase parsing is
added and no electrical-symbol formatter is duplicated. Existing system-owned
channel labels use the shared rich notation layer; glyph-level subscript tests pass.

Supplied applicable voltage-reference requirement/reason/evidence is read-only.
Known supplied line-to-line reference is refused; acknowledgement flags are never
invented or automatically set true. There are no editable reference/pairing
acknowledgements. All assignments remain engineering-validation pending.

## K. Mode transitions and DEC-208-O

Change opens a transient picker without replacing the prior association; Cancel
restores it. Manual retains all six refs/IDs and removes automatic classification.
Changed evidence under the same set ID requires explicit review/reselection and
cannot silently substitute members.

A genuine raw source added/removed event with a changed source-ID set immediately
retires the automatic association. Its historical ID and exact occurrences are
retained; active ID is cleared. A same-ID rediscovery cannot restore it. Explicit
Manual or renewed set selection is required. Tests cover projected source addition
and real test-workspace source deletion. Temporary inventory unavailability is
distinguished from genuine deletion and does not erase the draft.

## L. Inventory and request races

The accepted abort/generation/session/workspace/epoch/inventory checks are reused.
Late or out-of-order responses cannot mutate newer/disposed sessions. Relevant raw
metadata changes refresh discovery; aliases, targets, selections, filters, themes,
resize and row inspection do not. Assigned calculated metadata continues to use
existing producers and blockers. Removed refs remain unresolved, while temporary
metadata loss remains unavailable; neither is silently removed or recalculated.

## M. Canonical serialization

The six fixed positions derive `[V1, I1, V2, I2, V3, I3]` as canonical ChannelRefs,
independent of assignment order. Any empty role yields `null`. Unresolved retained
occurrences are not filtered out. Role/occurrence/set IDs, aliases, evidence and
acknowledgements are excluded. Structural completeness is separate from eligibility;
there is no Create/calculation request from this editor.

## N. Populated-draft lifecycle

Back/Cancel, Keep/Discard, latest navigation intent, workspace reset and native
beforeunload warning reuse the accepted owner. Failed/canceled reset preserves the
draft; successful reset retires it. Legacy handoff protects the draft then transfers
only operation identity, without operands. Tests cover deeply frozen inspection,
late callbacks and session/epoch retirement. Native warning evidence applies to
Chromium's automated interaction conditions, not every browser's suppression policy.

## O. Responsive geometry, identity and accessibility

Both themes and all three operations were measured at 100% browser zoom. Actual
card geometry for the first operation follows; all per-operation/theme records are
in `visual-light.json` and `visual-dark.json`. Values are CSS pixels, rounded here.
The body scroll values include an intentionally extreme unbroken display alias.

| Viewport | Stacked | Available W x H | Configuration W x H | Each waveform H | Configuration visible / scroll H |
| --- | --- | --- | --- | --- | --- |
| 1440 x 1000 | No | 260 x 816.92 | 320 x 816.92 | 403.45 / 403.47 | 764 / 764 |
| 1280 x 800 | No | 260 x 616.92 | 320 x 616.92 | 303.45 / 303.47 | 564 / 618 |
| 1100 x 800 | No | 260 x 616.92 | 280 x 616.92 | 303.45 / 303.47 | 564 / 668 |
| 944 x 800 | No | 260 x 616.92 | 280 x 616.92 | 303.45 / 303.47 | 564 / 668 |
| 943 x 800 | Yes | 859 x 400 | 859 x 200 | 260 / 260 | 147 / 566 |
| 800 x 800 | Yes | 716 x 400 | 716 x 200 | 260 / 260 | 147 / 566 |
| 720 x 800 | Yes | 636 x 400 | 636 x 200 | 260 / 260 | 147 / 566 |
| 640 x 800 | Yes | 556 x 400 | 556 x 200 | 260 / 260 | 147 / 566 |

There is zero document/body horizontal overflow. Stacked workspace scroll height
is 1174px versus 641px visible (643px at 640 width). The accepted 400/200/260/260px
stacked minima and 10px gaps remain. The six rows require internal Configuration
scrolling at 200px; the final target and + were focused/scrolled and actually
hit-tested. This accepted policy is preserved for owner density/usability UAT.
No independent sizing preference or resize controller is replaced. Existing pointer
layout regression and C2-B keyboard tests verify actual card geometry changes.

Shared row names compute to the accepted 12px, weight 600, 17.4px line height and
system font family. Visible picker computes to 24px high, 11.52px Arial, 1px border,
8px radius and 1px keyboard focus outline, preserving accepted C2-A dropdown styling.
Hidden dropdown bounding height is zero; its dormant computed outline is not
misrepresented as visible focus evidence. No shared style authority is modified.

Identity refinement is intentionally scoped to C2-B: existing row labels wrap in
place when their role is targeted or focused. Locked read-only label content is
focusable/clickable for the same inspection; there is no extra panel. The full
name, unit, filename, trigger and collision Recording N remain available through
ordinary interaction and accessible descriptions, rather than hover alone.
Fixtures assign identical long aliases from same-filename/same-trigger recordings
to different roles and verify Recording 1/2 discrimination. Controls remain
contained. Actual screenshots were inspected for Light desktop, Dark stacked,
historical status and read-only reference presentation.

## P. Performance and resources

Twelve sessions across all three operations retain 35 empty / 36 populated
listeners, two MutationObservers, one ResizeObserver and ten catalogue
subscriptions. The one additional populated listener is the accepted native
beforeunload guard. No accumulating per-row/session listener or observer is added.
Assignment/replacement/clear/targeting does not rebuild catalogue hierarchy or
invoke a full navigator projection scan. The measured post-setup transport is
exactly twelve GET discovery requests, with no mutation or waveform request.

| Local action, 12 samples | Median ms | p95 ms |
| --- | --- | --- |
| Target | 83.91 | 115.53 |
| Assign | 91.65 | 118.07 |
| Replace | 82.95 | 100.39 |
| Clear | 83.74 | 100.40 |
| Automatic set | 52.43 | 66.76 |
| Manual transition | 106.40 | 122.96 |

Discovery fetch/JSON duration is measured separately: median 51.90ms, range and
individual samples in `performance.json` (maximum 79ms). Action timings include
automation and two animation frames; they are finite local observations, not
universal performance thresholds or numerical-performance claims. The accepted
large-catalogue limitation is not optimized or reclassified by this slice.

## Q. Modified inventory and protection evidence

The exact candidate is sixteen files:

| Path | Purpose |
| --- | --- |
| `frontend/calculated-channels-editor.js` | Six-role owner commands, atomic checks and serialization |
| `frontend/calculated-channels-editor-operands.js` | Shared quantity/distinct-ref projection and presentation |
| `frontend/calculated-channels-editor-power.js` | Existing presenter extended to flat groups and complete discovery sets |
| `frontend/calculated-channels-editor-power.css` | Scoped flat groups and in-place identity inspection |
| `backend/tests/test_frontend_calculated_power_assignment.py` | Static architecture/protection expectations for authorized arity |
| `browser-tests/calculated-channels-editor.spec.js` | All-operation discovery request expectation |
| `browser-tests/calculated-channels-operands.spec.js` | C2-B no longer held; test deletion uses actual isolated API base |
| `browser-tests/support/calculated_channels_three_phase_assignment.js` | Actual imported-recording fixtures and test helpers |
| `browser-tests/calculated-channels-three-phase-assignment.spec.js` | Manual/automatic contracts |
| `browser-tests/calculated-channels-three-phase-guards.spec.js` | Role/quantity/distinct-ref and atomic guards |
| `browser-tests/calculated-channels-three-phase-discovery.spec.js` | Actual conventions, discovery states and evidence changes |
| `browser-tests/calculated-channels-three-phase-lifecycle.spec.js` | Races, source removal, retained refs and exit/reset |
| `browser-tests/calculated-channels-three-phase-performance.spec.js` | Twelve-session resources/transport/timings |
| `browser-tests/calculated-channels-three-phase-visual.spec.js` | Geometry, identity, notation and screenshots |
| `docs/project-memory/DECISIONS.md` | Additive implementation follow-up |
| `docs/project-memory/CALCULATED_CHANNELS_UI_SLICE_2B_C2_B.md` | This report |

`candidate.json` records exact final SHA-256 hashes and status. `validation.json`
records syntax, whitespace, protected-file identity, index and backend checks.
`index.html`, shared theme/style authority, navigator and layout source are
byte-identical to baseline. Backend application files match the accepted tree.
There are no backend/API/schema/math/sample/timestamp/calibration/frequency/PU /
phase/grouping/representation changes. Saved definitions, waveform visibility,
Layer 1 selection/size state and legacy builder snapshots are unchanged by editor
actions. Test setup alone creates/removes fixture data in owned test workspaces.

## R. Automated verification and limitations

Exact commands, JUnit case inventories, logs, failure artifacts and subsequent
reruns live in `.local-data/slice2bc2b-evidence/`. The final result ledger is
`verification-results.json`; overlapping runs are not added together.

- New C2-B final suite: **29 passed**, zero failures/errors/skips.
- Existing legacy single/three-phase power: **49 passed**, zero failures/errors/skips.
- Applicable frontend static protection: **146 passed**, zero failures/errors/skips.
- Accepted C1/C2-A/layout/navigator regression: initial **73 passed / 2 failed**
  out of 75. The first failure used the obsolete expectation that C2-B was held
  (the worker had loaded it before that assertion was updated). The second used
  hardcoded owner port 31542 for deleting an isolated fixture; its 404 changed no
  owner data. It now derives the actual test API base. The complete operands file
  is rerun with Layer 1/catalogue/spacing/Recording Details checks; final results
  are appended below. Neither failure required a production behavior correction.

Earlier new-suite development runs (2, 18, 5 and 3 passing cases) and the 7-case
static run overlap the final inventories and remain historical evidence only.
The 29-case final run includes the bounded target guard, shared canonical no-op
checks, full recording discriminator and unit accessible-description refinements.
The only later production edit is its introductory comment. No numerical
expectations are weakened. Source syntax and `git diff --check` are verified
separately. Runtime process inspection initially required read-only escalation;
HTTP inspection succeeded without it. This is an assignment UI verification, not
full engineering or numerical acceptance. Browser coverage is local Chromium.

The evidence collector was corrected to preserve porcelain status's leading
spaces. Concurrent read-only Git inspection required command-scoped exact-path
`safe.directory` settings for the sandbox account; no global Git configuration
was changed. These collection diagnostics are separate from application test
failures and do not alter the final case inventories.

### Final regression reconciliation

The follow-up run passes **41/41**, including all 13 operands cases and 28
additional Layer 1, shared-catalogue, Recording Details and spacing checks. Its
13 operands cases replace the earlier file's results rather than being added to
them. The accepted-regression remainder is **62/62**. Final distinct browser
inventory is therefore **181 passed**: 62 + 41 + 29 + 49, with zero final failures,
errors or skips. Both initial failures and their original artifacts are retained.
`historical-test-port-refusal.txt` preserves the actual 404 response log; no owner
workspace matched that isolated fixture ID. The complete final 146-case static
suite is rerun as `static-closure.xml`, replacing the earlier overlapping result.

Existing Recording Details tests rewrite their tracked Light/Dark PNG outputs.
Those generated images were copied into this evidence folder and their original
baseline bytes restored, as recorded in `generated-output-restoration.json`.
They introduce no additional candidate file. The gallery includes 149 C2-B captures
plus those separate Recording Details reference captures. `verification-results.json`
contains every final case and its source run, avoiding overlapping-count inflation.

## S. Owner-runtime status and coordinated refresh

Actual read-only checks find owner backend/frontend **31542/31543** healthy,
controlled PID **23544**, `--nf-enabled --ben5k-enabled`. Process start is December 2,
before accepted DEC-208-L correction. Served frontend bytes match this candidate;
health reports `local` and does **not** prove the corrected backend resolver loaded.
No owner-runtime restart or workspace mutation is performed. Its corrected-resolver
readiness remains **unverified**.

Automated verification uses separately started controlled **31602/31603**, PID
**43940**, the same NF/BEN5K flags and fresh isolated workspace/storage. Actual
lone-pair suppression and two-pair incomplete discovery pass there, as do actual
ABC/RYB/L123 complete-set tests. `runtime.json` contains sanitized health/config /
served hashes; `runtime-processes.json` contains process start/commands. Shutdown
tokens are excluded. The test-only runtime is stopped after verification; it is
not the owner UAT runtime.

Before owner C2-B UAT, coordinate preservation/re-import of the owner's ephemeral
workspace, then use the existing helper in this worktree to stop only its runtime
and start 31542/31543 with `--nf-enabled --ben5k-enabled` and the same configuration:

```powershell
backend/.venv/Scripts/python.exe browser-tests/support/ic01_runtime.py stop --backend-port 31542 --frontend-port 31543
backend/.venv/Scripts/python.exe browser-tests/support/ic01_runtime.py start --backend-port 31542 --frontend-port 31543 --nf-enabled --ben5k-enabled
```

These are **coordinated follow-up instructions, not executed closure actions**.
After an authorized refresh, verify actual one-pair discovery still exposes the
single pair without an incomplete set, and a same-context two-pair fixture exposes
the expected incomplete set. Record the new PID/configuration and results before
claiming owner UAT runtime readiness. A browser reload alone is insufficient.

## T. Owner UAT and recommendation

**GO for candidate review; HOLD owner runtime readiness until coordinated refresh.**
Open `http://127.0.0.1:31543/index.html?ccEditor=foundation` after that procedure,
upload suitable original/calculated fixtures and configure each three-phase
operation. Use the actual screenshot gallery `gallery.html` in the evidence folder
for comparison; filenames/captions distinguish actual imports from DTO projections.

1. Inspect neutral Pair 1/2/3, all six rows and untargeted disabled +. Select a
   channel before targeting, target Voltage/Current, then explicitly assign.
2. Replace, clear and reassign in arbitrary order. Confirm other roles retain
   identity, same-ref same-role is a no-op, and another occupied role is blocked.
   Verify quantity blockers, retained incompatible/hidden selection and identical
   aliases from different recordings.
3. Inspect a long assigned identity by targeting/focusing the row, including unit,
   filename, trigger and collision discriminator. At 200px stacked Configuration,
   use internal scrolling to reach Pair 3 and +. Check owner density/usability.
4. Choose a complete set explicitly; inspect supplied phase labels and read-only
   requirements. Change/Cancel preserves it. Manual retains all six and returns
   neutral labels without automatically targeting another role.
5. Inspect incomplete notices and manual fallback. With a test recording source
   change, confirm historical association and exact retained refs; no silent
   resurrection. Re-select a set or explicitly choose Manual.
6. Check Back/Cancel Keep/Discard, reset and legacy handoff. Compare Light/Dark,
   desktop/280px and 944/943/800/720/640 conditions, both resizers and scrolling.

Layer 1, C1/C2-A, backend engineering and accepted layout policies remain protected.
Slice 1F-B is independent, deferred and non-blocking. Separately governed engineering
follow-ups remain deferred; no formulas, parameters, waveforms, Create/Edit/Delete,
acknowledgements, contextual-validation or representation qualification is added.
Keep this candidate **uncommitted and unstaged**. No C2-C/C3, concurrent integration,
newer-main integration, push, merge, rebase or deployment. **STOP for owner UAT.**


## U. Owner UAT shared typography refinement

2026-12-04 (Asia/Kuala_Lumpur). Owner-authorized cosmetic refinement only;
continued owner UAT pending. Prior sections A-T remain historical evidence.

### U1. Exact change and cascade

Only the font-size values inside the existing authoritative `frontend/index.html`
declarations changed:

```css
.ww-rd-sort { font-size: 0.7rem; }
.ww-rd-recording-item-name { font-size: 0.7rem; }
```

The dropdown value was 0.72rem; the name value was 0.75rem. Every other byte of
`index.html` is preserved. There is no duplicate declaration, page/operation
override, fixed-height compensation or change to another shared style. All
families, weights, line-height declarations, padding, margins, borders, radius,
theme definitions and focus rules are retained.

Actual matching CSS rules were inspected in the browser. The shared class rule
wins over the later, lower-specificity generic `select` rule; existing picker
rules affect focus presentation without overriding the shared font size. Name
size comes from the shared name class. Operations keep their accepted scoped
weight 400, while assigned/recording names keep weight 600. No cascade workaround
is required.

Shared consumers identified in source and actual DOM:

- `.ww-rd-sort`: Recording Details recording sort; Layer 1 calculated-channel
  sort; Available Channels origin/quantity/sort; the existing power pair/set and
  candidate Voltage/Current selects.
- `.ww-rd-recording-item-name`: Recording Details recording rows; Layer 1
  calculated-channel and operation rows; Available Channels rows; C1 operand and
  C2-A/C2-B assigned-role rows. These shared consumers intentionally inherit
  the new size; there is no unrelated page-specific change.

### U2. Actual before/after measurements and screenshots

The same populated imported-recording fixtures, viewport and 100% zoom were used
before and after, in both Light and Dark. Root size was 16px. Twelve matched
surface/theme measurements passed, including a 640 x 800 stacked configuration;
the five primary surfaces use 1280 x 800. Each was also measured/captured focused.

| Surface, both themes | Sort before / after | Name before / after |
| --- | --- | --- |
| Recording Details | 11.52px / 11.2px | 12px / 11.2px |
| Calculated Channels Layer 1 | 11.52px / 11.2px | 12px / 11.2px |
| Available Channels | 11.52px / 11.2px | 12px / 11.2px |
| Single-phase power configuration | 11.52px / 11.2px | 12px / 11.2px |
| Three-phase power configuration, desktop/stacked | 11.52px / 11.2px | 12px / 11.2px |

All other sampled computed style properties, including focus indicators, match
their before values. Names' computed line height naturally changes from 17.4px
to 16.24px under the unchanged unitless 1.45 declaration. Native dropdown heights
remain 24px in these Chromium samples; no production height property was added.
Measured card geometry is identical before/after, with zero document horizontal
overflow. Accepted responsive minima, scroll policies and both resizers remain.

Evidence is `.local-data/slice2bc2b-typography-evidence/`: `before.json`,
`after.json` and `comparison.json` retain actual computed values, matching rules,
focus states and card rectangles. `gallery.html` pairs **48 actual screenshots**
(before/after, Light/Dark, normal/focused, desktop/stacked). Representative desktop
and Dark Recording Details screenshots were visually inspected. No waveform
content was fabricated. Separate disposable browser workspaces were cleaned up;
the owner's intended UAT workspace was not used.

### U3. New focused verification

**37 browser cases passed; 38 static checks passed**, zero failures, errors or
skips. This is a new refinement run, kept separate from earlier overlapping
implementation totals in R. Exact commands and JUnit case inventories are
`focused-command.json`, `focused.xml`, `static-command.json` and `static.xml`;
`verification-results.json` records the final inventory.

Browser coverage includes both themes: C1 assignment controls, populated stacked
Available Channels, the full Slice 2A layout/resizer/height sweep, Layer 1 navigator
and Operations Recording Details parity, compact automatic/candidate dropdowns,
single-phase geometry, all three C2-B operation layouts/identity inspection,
electrical notation and Recording Details toolbar. Desktop checks include
1440 x 1000 and 1280 x 800; existing 280px/breakpoint and narrow conditions remain
covered. Static checks protect typography authority, operand/power architecture,
electrical notation and rich-label composition.

Only two existing C2-B font-size assertions were updated (12px and 11.52px to
11.2px). All height, weight, focus, geometry and functional assertions are retained.
No numerical expectation is changed. Syntax and `git diff --check` pass. Existing
tests' generated tracked Recording Details PNGs were copied into this evidence
folder then restored to their exact pre-run bytes. Earlier implementation
screenshots/geometry at reused test output paths were preserved/restored; this
run's replacements are retained separately as `current-regression-evidence`.

### U4. Updated candidate inventory and protections

The candidate now contains **17 uncommitted, unstaged files**: the previous
sixteen plus `frontend/index.html`. Relative to the reviewed sixteen-file
candidate, only this append and the two font-size test expectations change;
the other fourteen files remain byte-identical. The added production change is
exactly the two shared CSS values above.

- `backend/tests/test_frontend_calculated_power_assignment.py`.
- `browser-tests/calculated-channels-editor.spec.js`.
- `browser-tests/calculated-channels-operands.spec.js`.
- `browser-tests/calculated-channels-three-phase-assignment.spec.js`.
- `browser-tests/calculated-channels-three-phase-discovery.spec.js`.
- `browser-tests/calculated-channels-three-phase-guards.spec.js`.
- `browser-tests/calculated-channels-three-phase-lifecycle.spec.js`.
- `browser-tests/calculated-channels-three-phase-performance.spec.js`.
- `browser-tests/calculated-channels-three-phase-visual.spec.js`.
- `browser-tests/support/calculated_channels_three_phase_assignment.js`.
- `docs/project-memory/CALCULATED_CHANNELS_UI_SLICE_2B_C2_B.md`.
- `docs/project-memory/DECISIONS.md`.
- `frontend/calculated-channels-editor-operands.js`.
- `frontend/calculated-channels-editor-power.css`.
- `frontend/calculated-channels-editor-power.js`.
- `frontend/calculated-channels-editor.js`.
- `frontend/index.html`.

The original `.local-data/slice2bc2b-evidence/candidate.json` is preserved as the
pre-refinement fingerprint record. The updated full inventory and exact hashes
are in `.local-data/slice2bc2b-typography-evidence/candidate.json`; protection
checks are in its `validation.json`. Report history is verified as an exact
byte prefix before this append. No backend application, engineering logic,
assignment behavior, guardrail, shared family/weight, unrelated CSS or sizing
policy changes. HEAD remains `ffb1f2024d90a51d5483cba20fe7bf4e22cbea98`; accepted
backend tree remains `1c224fca8d41fc78eaa2d6d185d9bf64e33b3d5a`. The branch remains
`integration/calculated-channels-ic01`, 16 ahead / 36 behind observed origin/main
`8efeec6f11c56d319d3f9519c6e39332f6d00acc`; no integration occurred.

### U5. Continued owner UAT

The already coordinated owner runtime remains PID 1648 (start 12:36:27 MYT,
2026-12-04), with NF/BEN5K enabled. Runtime identity/configuration is unchanged;
no restart was performed. Its served `index.html` fingerprint matches this CSS
candidate. The prior ignored runtime-readiness report remains historical evidence
of corrected DEC-208-L behavior; health alone is not substituted for that evidence.

Reload `http://127.0.0.1:31543/index.html?ccEditor=foundation` for the new styles.
**GO for continued owner UAT only.** Keep all seventeen files uncommitted and
unstaged. C2-C/C3 remain HOLD. No push, merge, rebase, deployment or concurrent
worktree modification. **STOP for continued owner UAT.**


## V. Final owner acceptance and local closure

2026-12-04 (Asia/Kuala_Lumpur). [DECISION / UAT] Owner attachment
`9fb90b3f-32b3-4340-a0f6-7f65083ce780`, "C2-B Local Acceptance Closure and
C2-C Preparation": **SLICE 2B-C2-B FINAL OWNER UAT: PASSED**.

The owner accepts all three three-phase operations, the three flat pair groups,
six explicit roles, C2-A quantity guards, distinct canonical refs, atomic complete
set application, corrected DEC-208-L incomplete notices, DEC-208-O association
retirement, Manual/Change/Cancel, recording identity inspection, immutable draft /
lifecycle protections and read-only discovery-supplied engineering requirements.
Editable acknowledgements remain deferred to separately authorized validation /
parameters. Final shared `.ww-rd-sort` and `.ww-rd-recording-item-name` font sizes
are **0.7rem**, computed 11.2px at 16px root. Historical 0.72rem/0.75rem values
are superseded and must not be restored.

Sections A-U, including initial failures, reruns, limitations, runtime HOLD,
coordinated refresh and typography evidence, remain an exact byte prefix. The
following previously executed evidence is accepted; no tests are represented as
newly executed by this closure:

| Accepted evidence stage | Reported result, kept separate |
| --- | --- |
| Original final distinct implementation verification | 181 browser passes; 146 static passes |
| Actual coordinated owner-runtime readiness | Six checks: three real discovery cases and three editor launches |
| Final shared typography refinement | 37 browser passes; 38 static passes |
| Final owner functional/cosmetic UAT | PASSED |

These overlapping stages are not added into a misleading unique test total.
The historical S/T runtime HOLD was resolved by the owner-authorized controlled
refresh and actual resolver/editor checks in
`.local-data/slice2bc2b-runtime-readiness/RUNTIME_READINESS.md`; its report and
the earlier sixteen-file candidate evidence are preserved as historical records.
Closure read-only checks find the runtime still PID 1648, started
2026-12-04 12:36:27 MYT, with both ports 31542/31543 and NF/BEN5K enabled. It is
healthy and is not restarted; no workspace endpoint, owner recording or saved
calculated channel is changed by closure/preparation.

### V1. Exact accepted seventeen-file candidate

Before this append, all seventeen pending paths and every SHA-256 match
`.local-data/slice2bc2b-typography-evidence/candidate.json` and its associated
`validation.json`. HEAD is `ffb1f2024d90a51d5483cba20fe7bf4e22cbea98`, branch
`integration/calculated-channels-ic01`, index empty. Only this authorized report
append changes accepted candidate content; the other sixteen files retain their
exact working-copy fingerprints below. Repository text normalization may give
Git blobs different byte hashes from Windows CRLF working copies; clean-filtered
expected Git blob IDs and committed content hashes are recorded separately.

| Accepted pre-closure path | SHA-256 before closure |
| --- | --- |
| `backend/tests/test_frontend_calculated_power_assignment.py` | `1d8ae4160e5188eb8fa2c7205095d341f97916ee3d5016d4f2b4f991e62def98` |
| `browser-tests/calculated-channels-editor.spec.js` | `e10eb7ce1dc4619c8bdb23f65edf904fee4a00147487a1620b5cabb5c813d551` |
| `browser-tests/calculated-channels-operands.spec.js` | `86a649fccc491910ba1b6c2f0bb67f7834452e976a6befe37ea9bb084011d3c8` |
| `browser-tests/calculated-channels-three-phase-assignment.spec.js` | `099f7bfe3538022b8493c482c6771d08458f5996399799fea5bdba42962ea2d1` |
| `browser-tests/calculated-channels-three-phase-discovery.spec.js` | `6eed552c48b52cdac7644eff4bc4920028cd4ff7d15eacb529647dc7e182ed23` |
| `browser-tests/calculated-channels-three-phase-guards.spec.js` | `cf2b22ef4a2d0f1c20388853393b6e51a96dce44977256b9181a28c0d6744198` |
| `browser-tests/calculated-channels-three-phase-lifecycle.spec.js` | `32aa9d7f577d04f161d5bb58d2a038424a6d027ca4df69b260c7990b5d834772` |
| `browser-tests/calculated-channels-three-phase-performance.spec.js` | `c23c7a752fe60fcae572469a20ad531d5a06665ed26c85a0a7d39bec94a8cf98` |
| `browser-tests/calculated-channels-three-phase-visual.spec.js` | `f5341f2c51e5c00776b4f9381415e535df0754722b34aee873cceeae916bcb05` |
| `browser-tests/support/calculated_channels_three_phase_assignment.js` | `d4c93488088ec8307dcccfa75e1fd49bfb65ecb3038de9694614d07b9cec86f9` |
| `docs/project-memory/CALCULATED_CHANNELS_UI_SLICE_2B_C2_B.md` | `31fb9be7218279fc455dd1bfbbf73144644c102836c6c3d12958f6c75fb0a204` |
| `docs/project-memory/DECISIONS.md` | `941e244acc369e28a595a1562b259434c98f6c8b48ed7fc7a6a1dcedd0184e2a` |
| `frontend/calculated-channels-editor-operands.js` | `1340337420e0988d4e8877b3f8312376caac99f89c7da101b4c9c3d88cf11528` |
| `frontend/calculated-channels-editor-power.css` | `c8d855d1dd1699361136b702e46f1867c968c5d2a109ae2c8f1f05234dac52d9` |
| `frontend/calculated-channels-editor-power.js` | `aea899826f3a02468eaed7d7e51469b0b06c174adea09fd138695b23b2412b0b` |
| `frontend/calculated-channels-editor.js` | `2cfcbf4b1a8fbc864d12e05d0378a8ddb32f6f269940f8aef3832cd3044a49b5` |
| `frontend/index.html` | `c8d0b78d95a05b21c2cf05ea715e5e05a89a4af0f7e3168ad8c0fd60676e9c79` |

Create the dedicated owner-authorized local acceptance commit with exactly those
seventeen files:

`feat(calculated-channels): complete three-phase power assignment (Slice 2B-C2-B)`

Full resulting commit/parent SHA, committed seventeen-file inventory, raw accepted
hashes, canonical content SHA-256 and Git blob IDs, clean post-commit status/index,
backend protection and actual divergence are recorded after commit creation in
`.local-data/slice2bc2c-preparation/closure.json`. The report's accepted hash above
identifies its pre-append A-U content, avoiding a self-referential hash.

### V2. Preserved policies and preparation boundary

The accepted backend application tree remains
`1c224fca8d41fc78eaa2d6d185d9bf64e33b3d5a`, including the accepted DEC-208-L
resolver correction. No backend/API/schema/math/phase/reference/representation /
timing/calibration/frequency/grouping policy is changed. C1/C2-A/Layer 1 and
ordinary legacy-default behavior remain intact. Accepted layout remains: Available
260px desktop minimum/default and 400px stacked minimum; Configuration 320/280px
and 200px stacked minimum; waveforms 260px minima, 50:50 default allocation;
both resizers, independent preferences, breakpoints, scrolling and 0.7rem shared
typography preserved. Populated-draft Keep/Discard, native warning, navigation,
legacy handoff, reset and session/epoch safeguards remain accepted.

Required read-only fetch at closure observed origin/main
`91122faf210f73a64fad7c0e5b9cf5b18be20c2f`, 16 ahead / 40 behind before the local
acceptance commit. No newer-main or concurrent-worktree content is integrated.
Relevant concurrent snapshots are retained read-only in the preparation evidence.

After the clean checkpoint, only focused **read-only C2-C preparation** is
authorized. Its source-backed engineering/request/readiness assessment and design
proposals belong in `.local-data/slice2bc2c-preparation/assessment.md`. C2-C
implementation and C3 remain HOLD. Slice 1F-B remains independently deferred and
non-blocking; separately governed engineering follow-ups are preserved. No push,
merge, rebase, deployment or runtime restart. Stop after preparation for owner
design review.

Governance: applicable project memory, DEC-207/208 and later owner decisions,
DEC-214/218, architecture and product direction were consulted proportionately;
approved engineering policies are preserved and not reopened.

# Calculated Channels — Slice 2B-C2-A Single-Phase Input Assignment

2026-12-03 (Asia/Kuala_Lumpur). Local implementation candidate, **uncommitted and
unstaged, pending owner UAT**. No power calculation or authoritative contextual
validation is implemented. C2-B, C2-C and C3 remain HOLD.

## A. Owner authorization and approved decisions

Authority: owner attachment `4c81e42d-3f73-4963-9122-66655514ea08`, “Slice 2B-C2-A
Single-Phase Power Input Assignment”. All eight governing decisions are approved:

1. Single-phase Active/Reactive/Apparent Power **assignment only**.
2. Initially untargeted roles; explicit target before channel assignment.
3. Explicit automatic pair selection applies both refs atomically and locks its summary.
4. Ambiguous candidates require exact Voltage/Current choices and confirmation;
   never choose arbitrary first entries.
5. Singleton cross-recording `needs_confirmation` candidates still require confirmation.
6. Manual retains both refs; Change/Cancel preserve the applied configuration.
7. Inventory updates preserve refs; relevant changed evidence requires renewed review.
8. Assignment remains provisional, preserving known blockers and existing engineering
   authorities, without calculation or full contextual validation.

DEC-207 Amendment 1 records these owner decisions specifically for the isolated
editor. Historical DEC-207 wording and legacy behavior remain intact. The legacy
first-entry candidate handling has **not** been repaired by this slice.

## B. Repository baseline and concurrent work

Workspace: `<repo>\.local-data\calculated-channels-ic01`.
Branch: `integration/calculated-channels-ic01`.

- HEAD remains accepted C1 `1e33ff0d5b3cd72d01e4fc58e1b1d8e3c6cecbfe`.
- Accepted 2B-B: `1f127b786a0b54079a08c4a3cca172a02b77bc7a`.
- Pinned engineering baseline: `f120f9bc40c7a2a84b4b21f30df27d97cf61f285`.
- Required fetch verified `origin/main` at
  `93f8e6294cb83a74dc2b9518702003763255568f`; branch 14 ahead / 13 behind.
  No newer main/RMS work was integrated.
- Starting task worktree/index were clean. The main checkout's pre-existing
  unrelated untracked work was preserved; it is not this task's working copy.
- Read-only concurrent checks found `calculated-channels-ui` and `rms-r5` clean;
  `rms-uat-cosmetic-01` has independent changes in `frontend/index.html`,
  `backend/tests/test_frontend_rms_waveform_toggle.py` and its new cosmetic browser
  spec. None was edited, staged or integrated here.

Consulted mandatory README/CURRENT_STATE/DECISIONS/HANDOFF, applicable
DEC-117/118/171/207/208/214/218, architecture/product governance, accepted 2B-A,
2B-B/C1 records and both prior preparation reports. The focused preparation was
reused; no full engineering audit was repeated. No existing engineering policy
changed or unresolved policy conflict was silently resolved.

Baseline fingerprints: ignored `.local-data/slice2bc2a-evidence/baseline.json`.
Final candidate/protection evidence is retained in that directory separately.

## C. Supported operations and gate

Exactly the existing registry's `power` arity: `active_power`, `reactive_power`,
`apparent_power`. No operation registry was added. Session operation identity is
fixed. The existing local exposure remains `?ccEditor=foundation`; ordinary URL
Configure Operation still enters the accepted legacy builder.

All seven C1 operations retain their assignment/presentation behavior.
Three-phase power and L-L keep their foundation/legacy access; no corresponding
assignment, set picker or context workflow is enabled by the new presenter.

## D. Manual targeting and explicit assignment

Two fixed flat rows, Voltage and Current. Native small buttons with mutually
exclusive `aria-pressed` target state support Tab/Enter/Space. Neither is targeted
initially. Target selection and catalogue browsing do not change the draft or
editVersion. The target persists until explicitly changed or cleared by the
session/applied-mode lifecycle; no quantity inference or first-empty advancement.

The existing C1 read-only selection container is reused: shared rich channel name
above recording filename/trigger/discriminator, flexible left text and the same
compact right-hand `+`. Information text never assigns. The icon's native
accessible name/title identifies Set/Replace, destination and exact selected
channel/recording. No visible Add/Set/Replace prefix was restored. No target means
disabled assignment with “Select Voltage or Current.”

Assign/Replace affects only the explicit role. Same-ref/same-role is a no-op;
Clear removes just that role. No Move controls or new duplicate-reference rule
apply to fixed roles. Hidden selected identities and long labels remain usable
without displacing the icon. Selection is re-resolved through the existing
catalogue at action time, including applicable C1 blockers.

## E. Immutable model and canonical serialization

The existing owner `calculated-channels-editor.js` remains the sole applied draft
authority. Power occurrences add only `role: voltage|current` to existing frozen
instance ID + canonical ChannelRef records. Power sessions additionally hold a
frozen applied `pairing` association or null. No independently editable roles,
ordered inputs, legacy builder inputs or locked-summary arrays are maintained.

Unchanged refs retain occurrence IDs. Replacement retires only the affected
occurrence; clearing retires that role alone. Atomic pair application reuses
unchanged occurrences and replaces changed ones in a single owner commit.
Metadata/label rendering never recreates occurrences. Public session, occurrence
array, occurrences, refs, association and complete serialization are frozen.

`serializeInputs(sessionId)` returns exactly `[voltageRef, currentRef]` when both
roles exist, regardless of assignment order. **Explicit incomplete result: null**,
also used by the existing interface for an inactive/mismatched session. A Current-
only draft therefore cannot become a one-element positional Voltage request.
Complete refs remain provisional; unresolved assignments are not silently removed.
No submission occurs. Ref shapes stay:

```text
{kind: "source", source_id, channel_name}
{kind: "calculated", calculated_channel_id}
```

No role/occurrence/pair IDs, aliases, mode/evidence strings or plot representation
enter ChannelRefs. Existing session/workspace/epoch, visibility and pending-exit
guards apply to all commands; stale-session commands cannot change new sessions.

## F. Discovery integration

The new focused presenter calls only existing
`GET /api/v1/workspaces/{workspace_id}/vi-pairs`. Backend original-analog discovery
scope, shared resolver, schema, stable IDs, refs and evidence are unchanged. No
waveform arrays, alternate detector, name parser or signal registry is added.
Three-phase fields in the response are not enabled or presented.

One metadata request starts per active single-phase session. Relevant original
inventory changes refetch; role/catalogue selection, assignments, search/filter,
hover, resize and theme do not. Alias/presentation changes do not refetch.
The original metadata snapshot uses producer source IDs and analog
name/engineering_type/unit/phase fields consumed by discovery, without inferring
their engineering meaning. This is not a second V-I resolver.

Loading, empty and failed discovery have concise messages and usable Manual
assignment. Neither response arrival nor an error applies operands or selects a
first suggestion. Transport uses AbortController plus request generation and
session/workspace/epoch guards without sharing legacy mutable editing state.

## G. Automatic pair application

Choose V-I pair opens a compact transient native select. Explicitly selecting an
ordinary automatic entry resolves both supplied canonical refs and current C1
blockers, then applies both atomically. No partial application and no new ordinary
automatic-pair confirmation flag. Assigned rows themselves form the locked
summary, with exact names and recording discrimination, plus Change and Manual.
Mode/structural status never claims engineering validation.

## H. Candidate resolution and explicit confirmation

The exact backend reason is displayed as text. All supplied Voltage/Current
alternatives are exposed using shared native select styling and recording labels.
Multiple-choice sides begin blank. A singleton side can identify its sole ref;
**Confirm pair is still required**, including singleton cross-recording candidates.
Confirmation remains disabled until both exact refs are resolved/current/available
and free of applicable known blockers. It does not certify sample timing or power
representation. There is no universal same-recording restriction.

Choices remain transient while resolving. Cancel leaves the prior applied draft,
occurrences and provenance untouched. Confirmation atomically applies the chosen
refs to the same owner model and records `confirmed_candidate` choice provenance.
No selected first alternatives are silently committed. Superseded choices cannot
be applied after an inventory/request/session change.

Real backend discovery from imported synthetic recordings covers both ordinary
automatic pairs and a deliberately shared-bay ambiguous candidate. Additional
multiple-Voltage, multiple-Current, both-sided, conflict and singleton cross-source
DTO projections are explicitly presentation-only fixtures, not engineering results.

## I. Mode transitions and applied provenance

Change opens transient selection, preserving applied refs/provenance and revision.
Cancel closes it and restores applied presentation without recreating refs. Manual
retains both refs/IDs, clears association, increments revision for that actual mode
change and starts untargeted. Explicitly applying another pair replaces both roles
atomically. Same refs in an unchanged role are not edited merely by selection.

The applied association contains mode, backend pair ID, exact supplied DTO evidence
snapshot and currency/reason. It contains no separately editable input list.
Target, picker selection and candidate choices are private presentation state;
catalogue selection remains independent. Empty mode/picker interactions do not
create populated-draft warnings.

## J. Inventory, confirmation currency and races

Assigned refs/IDs survive all inventory updates. Alias-only changes update labels.
An unchanged exact supplied pair DTO can keep its association after inventory
refresh. Pending refresh exposes checking state without substituting refs. Changed
DTO evidence, unavailable discovery or known blockers retire currency and require
review; a missing pair is explicitly unavailable. Review/unavailable confirmations
are not silently revived when an older payload later returns.

Evidence comparison is **strict equality of the supplied DTO snapshot**, including
candidate alternatives/reason/matching evidence and ref metadata. It is not an
inferred electrical-equivalence algorithm; changed serialization/order can
conservatively require review. The snapshot does not certify authorities absent
from discovery. Explicit re-selection/required confirmation renews the association.

Relevant raw metadata changes clear transient pair/candidate choices immediately;
new suggestions cannot apply them. Every request has a new generation, aborts its
predecessor and checks session/workspace/epoch/inventory currency before accepting
a response. Responses only update suggestions/currency, never assigned refs.
Manual edits, mode changes, disposal, workspace invalidation and reset therefore
cannot be undone by late responses.

The reused metadata presenter distinguishes actual `removed` producer events from
temporary missing inventory: removed refs remain explicit unresolved occurrences;
temporary reload is shown as unavailable with assignment retained. Known stale,
timing-incompatible and calibration/provenance-blocked occurrences remain visible.

## K. Engineering boundaries

Assignment establishes only electrical-role structure and explicit choice.
Catalogue existence, discovery, candidate confirmation, structural completeness
and authoritative engineering eligibility remain distinct. Both roles assigned
still says **Engineering validation pending**.

Existing C1 Invalid/blocked physical-calibration/provenance, NF staleness and timing
incompatibility blockers are reused. Unknown/Unverified/Exploratory evidence is
not converted into Invalid. Backend Voltage-or-Undefined / Current-or-Undefined,
recognized units/SI scaling, effective common NF, sample-instant proof and reference
requirements remain authoritative. No browser type/unit/phase/form/timing validator,
hard-coded 50Hz, same-phase/context-equality gate, CT/VT/PU authority or new override
is introduced.

Saved RMS/magnitude inputs' instantaneous waveform qualification remains unresolved
engineering work, unchanged by UI completion. No display RMS mode check, invented
phasor support, name-based RMS ban or acknowledgement bypass is added. C2-A sends
no contextual-validation, calculation, waveform, preview or Create request.

## L. Populated lifecycle

Existing C1 policy is reused: any assigned role, including unresolved, is populated;
clearing the last role returns empty. Back/Cancel/navigation/legacy handoff offer
Keep editing / Discard; latest intended destination wins. Keep preserves exact
applied state and active picker choices. Empty target/picker choices alone exit
without a warning. Native beforeunload is attached only while populated.

Canceled or failed reset preserves the draft. Successful genuine reset retires it
through the existing authority without duplicate confirmation; unexpected epoch/
workspace invalidation retires it immediately. No parked/persisted draft or legacy
operand transfer is introduced. No broader navigation integration was necessary.

## M. Visual consistency and responsive geometry

Actual Recording Details controls were inspected before new CSS: section heading
600/12px/17.4px; small button 500/10.4px/16.64px Arial, padding 1px 7px, 3px radius.
The new controls reuse `.ww-rd-edit-btn`, `.ww-rd-edit-select`, config-label and
recording-name/meta classes. C1 selection typography is unchanged. No shared/global
styles or independent font-size/family scale were introduced.

New scoped styles use the existing 4/6/8px editor gaps/padding, panel-border and
accent-wash tokens, flat rows and restrained target highlighting. These intentional
layout additions distinguish fixed-role targeting and transient choices; they do
not redefine application typography. Shared rich names and true-subscript helpers
are reused; native options/ARIA/title use shared plain text because rich text is
not supported in those attributes/controls.

The initial new block presenter expanded stacked Configuration to about 299px in
the visual test (320.1875px with a longer standalone probe's content). Computed
root flex was `1 1 0%` in an indefinite-height parent, allowing intrinsic block
content to determine the card height. A **scoped zero-length `flex-basis: 0px`**
corrected that implementation defect. The accepted card policy was not changed.
The body now scrolls internally. Original before evidence is retained separately.

Both themes, 100% zoom, actual final geometry:

| Viewport | Configuration height | Property body client / scroll height | Workspace client / scroll height |
| --- | ---: | ---: | ---: |
| 1440×1000 | 816.922px | 764 / 764px | 841 / 841px |
| 1280×800 | 616.922px | 564 / 564px | 641 / 641px |
| 640×800 | 200px | 147 / 246px | 643 / 1174px |
| 720×800 | 200px | 147 / 246px | 641 / 1174px |
| 800×800 | 200px | 147 / 246px | 641 / 1174px |
| 943×800 | 200px | 147 / 246px | 641 / 1174px |
| 944×800 | 616.922px | 564 / 564px | 641 / 641px |

These are populated/long-label manual samples, not empty CSS declarations. Stacked
Available stays 400px and both waveform cards 260px; accepted gaps, width policy,
50:50 default, resize controllers/preferences, breakpoint and sort-label size are
unchanged. Actual card rectangles equal C1 under the same desktop preferences.
Controls pass hit-testing after internal scrolling, candidate choices/Confirm are
reachable, and document horizontal overflow is zero. Name/button computed styles
match shared classes; `+` remains compact, contained and vertically centered.
Both keyboard resize mechanisms change real geometry without draft/network work.
The 147px property viewport still requires scrolling: this accepted sizing
limitation is reported, not silently repaired through a larger minimum.

Actual application screenshots and computed/performance JSON are in ignored
`.local-data/slice2bc2a-evidence/`; [gallery.html](../../.local-data/slice2bc2a-evidence/gallery.html) indexes the images and separates
real imported/discovery evidence from presentation-only DTO states. No waveform
chart was fabricated or introduced in either foundation pane.

## N. Performance and resources

Finite measurements are retained in `performance.json`; they measure local
Playwright action through two animation frames and include automation/render
overhead. Actual metadata discovery latency is recorded separately in
`real-discovery.json`, not folded into local assignment timings.

Final focused-run samples (12 per action):

| Action | Median | Nearest-rank p95 |
| --- | ---: | ---: |
| Role target | 83.79ms | 110.27ms |
| Explicit assignment | 83.43ms | 85.63ms |
| Automatic pair application | 50.85ms | 53.66ms |
| Candidate confirmation | 82.24ms | 93.37ms |
| Manual transition | 83.21ms | 84.31ms |

The separate actual discovery example took 34.5ms. These finite local values are
not universal latency guarantees or numerical calculation benchmarks.

Twelve reopen/edit/automatic/candidate/manual/discard cycles prove fixed resources:
35 active delegated/editor listeners when empty/closed, 36 while populated (the
native warning), two MutationObservers, one ResizeObserver and ten shared catalogue
subscriptions. C2-A adds three fixed delegated listeners, no per-row/session
subscriptions or observers. Every close returns to the baseline.

One discovery GET per power session (12 total); no refetch for target, assignment,
candidate confirmation, mode change, filtering/theme/resize. Local role/pair editing
does not rebuild Available Channels or scan its catalogue projection. No waveform,
calculation, Create or contextual-validation requests occur. Existing large-
catalogue rendering limitations and separate optimization governance remain.

## O. Modified inventory and protection

Expected exact candidate paths (confirmed by final manifest):

1. `backend/tests/test_frontend_calculated_power_assignment.py` — static boundaries.
2. `browser-tests/calculated-channels-editor.spec.js` — authorized discovery/select/listener expectations.
3. `browser-tests/calculated-channels-operands.spec.js` — held-operation scope and fixed listener expectations.
4. `browser-tests/calculated-channels-power-assignment.spec.js`.
5. `browser-tests/calculated-channels-power-lifecycle.spec.js`.
6. `browser-tests/calculated-channels-power-performance.spec.js`.
7. `browser-tests/calculated-channels-power-visual.spec.js`.
8. `browser-tests/support/calculated_channels_power_assignment.js`.
9. `docs/project-memory/CALCULATED_CHANNELS_UI_SLICE_2B_C2_A.md`.
10. `docs/project-memory/DECISIONS.md` — scoped owner amendment, history preserved.
11. `frontend/calculated-channels-editor-operands.js` — reused metadata/control presentation.
12. `frontend/calculated-channels-editor-power.css` — scoped fixed-role/picker scrolling.
13. `frontend/calculated-channels-editor-power.js` — metadata discovery and transient presenter.
14. `frontend/calculated-channels-editor.js` — same immutable draft/lifecycle owner.
15. `frontend/index.html` — component placeholder and two dependency links only.
16. `browser-tests/text-spacing.spec.js` — accepted legacy entry bridge; glyph and spacing assertions unchanged.

Backend production application tree remains
`f5be4d91644c8a706ae43303fc1a76c9363ea5a7`; no app/schema/service/domain or dependency
files change. Accepted Layer 1, 2A layout/controller, navigator, shared/global CSS,
saved-result/timestamp/grouping authorities, deployment/gate defaults and legacy
builder implementation are preserved. The index stays empty and HEAD stays C1.

## P. Automated verification and run history

All logs/XML are retained separately under `.local-data/slice2bc2a-*`. Results are
not summed into a misleading unique/uninterrupted total. Final results and any
remaining regression qualifications are appended after completion below.

- Focused R1: 9 tests, 7 pass / 2 assertion failures. The shared bare-name fixture
  provided no automatic suggestions, invalidating the test's automatic-pair and
  late-response expectations. Added real distinct-bay pairs; no application
  detector/expectation was weakened. Focused R2: all 9 pass.
- Lifecycle R1: 5 tests, 4 pass / 1 timeout. The test tried to reopen foundation
  directly after legacy handoff, where the existing explicit Back action is
  required. Corrected the test return path, preserving legacy behavior.
- Visual/performance R1: 4 tests, 2 pass / 2 geometry assertions. The scoped
  intrinsic-height defect described in M was corrected, not hidden by weakening
  dimensions. A standalone evidence probe initially lacked its base URL; the
  corrected probe captured actual before geometry/screenshots.
- Targeted visual/lifecycle R2: 4 tests, 3 pass / 1 assertion. The additional
  ambiguous-discovery fixture had no shared explicit bay context. A real shared-bay
  fixture now exercises ambiguity through the existing backend, without changing
  its resolver. Both theme matrices and corrected lifecycle passed in that run.
- **First complete focused run: 19 pass, no failures/errors/skips (139.608s)**. Covers all three
  identities, real automatic/ambiguous discovery, every candidate shape, manual
  loading/empty/failure, fixed-role serialization/immutability/blockers, producer
  updates/races, native/reset/navigation/handoff lifecycle, both themes, complete
  width matrix, shared notation, actual resizing and twelve-session resources.
- Final accessibility refinement restored focus after Clear/Manual without changing
  the explicit target, and exposes known candidate blockers inline beside the
  reason and through `aria-describedby`. **Final candidate rerun: all 19 pass
  (101.770s)**, including new focus/blocker assertions. This overlaps the first
  complete run and is not additional unique coverage.
- Static first full run: 144 tests, 143 pass / 1 environment failure (system Python
  lacks NumPy for phase-display parity). No assertion was changed to bypass it.
  Re-run with the repository virtual environment: **144 pass**.
- Initial 7-test C1 static and 12-test combined boundary checks also passed; these
  overlap the final static inventory and are not additional unique coverage.
- Operator-only launch issues (PowerShell blocked `npx.ps1`, a relative test-edit
  path from `browser-tests`) were corrected using the installed Node CLI and
  explicit workspace paths. They did not change the application candidate.
  Some early PowerShell/Tee wrappers reported failure status alongside passing
  Playwright XML because of stderr handling. The broad runner also hit a Windows
  console Unicode encoding error while printing its already-completed log tail.
  Full UTF-8 logs/XML remain authoritative; the final focused/static and targeted
  rerun processes completed successfully. No test outcome was inferred from a
  wrapper status alone.

Final verification inventory (runs overlap; no combined pass total is claimed):

| Run / evidence prefix | Result | Elapsed |
| --- | --- | ---: |
| `focused-accessibility-final` | 19 pass; 0 failures/errors/skips | 101.770s |
| `static-post-accessibility` | 144 pass; 0 failures/errors/skips | 13.215s |
| `regression-r1` | 179 cases: 173 pass, 2 assertion failures, 4 errors; 0 skipped | 962.942s |
| `closed-gates-rerun` | 1 pass; unchanged dedicated closed-gate test | 8.746s |
| `targeted-regression` | 2 pass: corrected fixed-listener expectation and unchanged legacy launch test | 26.437s |
| `rich-label-rerun` | All 5 pass, including the 3 originally timed-out legacy cases | 37.622s |

The six broad-run failures and their handling were:

1. The dedicated closed-gate runtime on 31544/31545 was stopped, so its test could
   not connect. Started a temporary regression-only pair of servers with both NF
   gates closed; the unchanged test passed. Those temporary servers were stopped
   and port closure verified afterward. Owner UAT 31542/31543 was not stopped.
2. The C1 bulk-resource test retained one additional `active:33` expectation;
   actual populated count is 36 because of the three fixed C2-A listeners.
   Corrected that expectation consistently with empty count 35; the target passed.
3. The ordinary-URL legacy launch test counted an existing Calculator single-phase
   POST in its monitoring window. The isolated power editor is disabled on that
   URL; its only request is a metadata GET. The unchanged legacy test passed in a
   targeted rerun. No calculator/startup or engineering behavior was modified;
   this remains a timing qualification of that observation, not a claimed fix.
4. Three old rich-label tests tried to click hidden legacy New Channel directly
   from accepted Layer 1. Their shared helper now explicitly clicks **Existing
   channel tools**, matching the current legacy power test entry. No glyph,
   spacing, numerical or engineering expectations changed. All five tests pass.

The 179-case inventory covers accepted C1 assignment/control/lifecycle, 2A layout
and both resize mechanisms, 2B-B catalogue/responsive behavior, Layer 1 inspection
and isolation, ordinary legacy URL behavior, shared catalogue, rich labels,
single-phase legacy power, three-phase legacy power and applicable navigation.
This is frontend/contract regression evidence, not a new numerical power audit.
Logs/XML, individual failed-case contexts and reruns are retained. The temporary
cleanup's first CIM query was denied; a retry verified only the recorded Python
PIDs/creation times, stopped those test processes and verified the two ports
closed. It did not terminate owner services or change application files.

## Q. Outstanding conditions

Owner UAT remains required. No full power eligibility/correctness acceptance is
claimed by these UI tests. Instantaneous representation qualification and C3 are
still separately governed; C2-B/C2-C, parameters/formulas/charts/preview/Create,
legacy retirement and integration are HOLD.

Retained 200px Configuration requires internal scrolling; no 400px refinement
was applied. Large-catalogue rendering observations remain deferred. Browser
native warnings remain subject to browser policy. Strict snapshot comparison can
conservatively require review when supplied evidence/order changes.

Slice 1F-B remains independently deferred and **non-blocking** for Layer 1/Layer 2.
Calculated-only Cursor A repair and consolidated NF follow-up UAT retain their
separate governance. No unrelated repair or optimization was performed.

## R. Local owner UAT and GO/HOLD

Open `http://127.0.0.1:31543/index.html?ccEditor=foundation` with a hard refresh,
using the existing local backend at port 31542. Ordinary URL behavior remains the
legacy default. Use imported recordings with known raw Voltage/Current channels;
saved calculated channels remain available for provisional manual selection.

1. Choose each single-phase power operation. Check both roles start untargeted;
   select Current first, browse a channel, verify nothing assigns until `+`.
   Assign/replace/clear in either order and inspect exact recording labels.
2. Choose V-I pair. Explicitly choose an automatic suggestion and inspect both
   locked refs. Change/Cancel must preserve them; Manual must retain both and
   leave target unset. Choosing a different pair changes both atomically.
3. With genuine ambiguous or cross-recording suggestions, verify all alternatives
   and backend reason, exact recording discrimination and mandatory Confirm pair.
   Multiple alternatives must begin blank; singleton cross-recording still needs
   confirmation. Cancel must preserve the prior configuration.
4. Check hidden/long selection, known blockers and retained unresolved inputs.
   Both roles assigned must continue to say engineering validation is pending.
5. Try Back/Cancel/page navigation/legacy handoff and Keep/Discard. Try canceled
   and successful reset; no operands transfer to legacy. No calculation/result
   should be created. Browser native warning can be exercised by reload while
   populated, then canceling that warning.
6. Inspect both themes at 1440×1000, 1280×800 and narrow widths. At stacked sizes,
   scroll the 200px Configuration body to reach targets, alternatives and `+`;
   the overall workspace also scrolls. Exercise both existing separators on
   desktop. Compare with the screenshot gallery and computed geometry above.

**GO for local owner UAT only.** Keep all changes unstaged/uncommitted. No C2-B,
C2-C, C3, new backend/engineering policy, push, integration or deployment is
authorized. Complete verification, preserve evidence and STOP for owner review.

Final inventory/fingerprints, unchanged-source protection, syntax/whitespace,
served-candidate checks and separate run inventories are recorded in
`.local-data/slice2bc2a-evidence/candidate.json`. The candidate consists of the
sixteen paths above, with an empty index and the accepted C1 HEAD retained.

## S. Owner UAT dropdown cosmetic refinement (2026-12-03)

Owner authorization: “Minor Dropdown Cosmetic Refinement”. This appendix records
the refinement after the initial candidate in A–R; all prior implementation,
verification and failure/rerun history is preserved. C2-A remains **uncommitted,
unstaged and pending owner UAT**. C2-B/C2-C/C3 remain HOLD.

### S1. Actual cascade and visual authority

Inspected live native controls and the source cascade before editing. The three
C2-A selects used `.ww-rd-edit-select`, the larger Recording Details edit-field
variant. Its class rule wins over the later generic `select` rule for font size,
padding, radius and background. Its `:focus` class selector also overrides the
generic `select:focus` outline reset: actual focus was a 2px accent outline.
The generic label's 6px bottom margin combined with the existing 4px picker grid
gap to produce a measured **10px** label-to-control gap.

The compact Recording Details authority is the actual `#wwRdSort.ww-rd-sort`
dropdown. It was measured while Recording Details was visible at each matching
viewport/theme, in normal and focused states. It uses 0.72rem text rather than the
edit-field variant's 0.8rem. Native select sizing makes their actual heights 24px
and 27px respectively on this Windows Chromium setup; no fixed control height or
new font convention is needed.

### S2. Narrow correction and measured results

All three presentation classes now reuse `.ww-rd-sort`: V-I pair selection,
candidate Voltage and candidate Current. Scoped picker CSS removes the extra
label margin, retains the existing 4px grid gap and provides a lighter focus ring.
No shared/global Recording Details rule was edited.

| Computed property | Before C2-A | After C2-A / compact RD reference |
| --- | --- | --- |
| Font size | 12.8px | 11.52px, matching RD |
| Font family / weight | Arial / 400 | Arial / 400, matching RD |
| Line height | `normal` | `normal`, matching RD |
| Actual height | 27px | 24px, matching RD |
| Internal padding | 4px 6px | 4px 6px, matching RD |
| Border thickness | 1px | 1px, matching RD |
| Border radius | 3px | 8px from shared `--radius`, matching RD |
| Normal background | Shared edit-field `--surface` | Shared compact `--bg`, matching RD |
| Focus border | `--accent-dim` | `--accent-dim`, matching RD |
| Visible keyboard outline | 2px `--accent`, offset 1px | 1px `--accent`, offset 1px |
| Native arrow | `appearance: auto`, no background image | Same native appearance as RD |
| Vertical label/control gap | 10px | 4px using the existing picker gap |

Intentional focus distinction: Recording Details' compact sort uses a focus border
without an outline. The C2-A dropdown adds a **1px keyboard focus outline** to
satisfy the owner's explicit visible-focus requirement while reducing the old
2px treatment. The outline applies through `:focus-visible`; Chromium's native
select also matched that pseudo-class in the tested focus-after-pointer case.
Normal controls have no visible outline. Their computed default outline width
can still read 3px with `outline-style: none`; this is not a drawn 3px ring.

The RD reference has a horizontal toolbar label. C2-A retains its existing vertical
property layout and 4px grid gap; it does not copy that toolbar's orientation or
modify Recording Details label spacing. Padding, line height and native arrow were
already appropriate and remain consistent rather than being independently reset.

### S3. Before/after screenshots and actual geometry

[Before/after screenshot gallery](../../.local-data/slice2bc2a-dropdown-evidence/gallery.html)
contains 128 original screenshots: Recording Details and each of the three C2-A
controls, normal and keyboard-focused, in Light/Dark at 1440×1000, 1280×800,
640×800 and 943×800, at 100% zoom. Click an image for its full original size.

Computed JSON (`before-light/dark.json`, `after-light/dark.json` and
`comparison-summary.json`) is retained in the same ignored directory. Twenty-four
before/after control comparisons verify fonts, line height, height, padding,
borders/radius, focused border/outline, native arrow, full width and label gap.
The Recording Details normal/focused computed styles are exactly unchanged.
Screenshots were also inspected directly, including desktop Light focus and
stacked Dark candidate focus.

Long option labels remain contained within the full-width native control; document
horizontal overflow is zero. Actual card sizes remain unchanged while opening,
focusing and editing transient candidate choices. The 200px stacked Configuration
minimum, its internal scrolling, 400px Available card, 260px waveform minima,
desktop geometry, both resize mechanisms and independent preferences remain.
Synthetic recordings are imported through the existing backend; candidate and
long-label projections in this cosmetic matrix are explicitly presentation-only
fixtures. No waveform content was fabricated.

### S4. Verification, scope and owner UAT

Separate runs, without combining overlapping cases into a unique total:

- Initial before matrix: 2 assertion failures (44.733s). All control-style checks
  passed, but the final protection comparison used different viewport heights
  and therefore compared different existing Layer 1 resize clamps (356/276px).
  The test now restores its original viewport before that comparison. Application
  sizing policy and the per-viewport geometry checks were not changed.
- Corrected before matrix: **2 passed** (41.859s).
- After matrix: **2 passed** (43.119s), both themes, all three controls, all four
  viewports, normal/pointer-modality/keyboard focus and long labels. Native arrow
  keys alter transient candidate choices without changing the applied draft.
- Focused regression: **30 passed**, no failures/errors/skips (282.716s). All
  existing C2-A assignment, automatic/candidate confirmation, transitions,
  blockers/races, lifecycle, resource, visual and notation tests, plus all eleven
  2A layout/resize/default-URL contracts passed.
- Static protection: **144 passed**, no failures/errors/skips (24.465s).
- Final syntax, whitespace, source fingerprints, served-source and empty-index
  checks are recorded in the dropdown evidence directory's `candidate.json`.

Incremental refinement inventory:

1. `frontend/calculated-channels-editor-power.js` — only three dropdown class strings.
2. `frontend/calculated-channels-editor-power.css` — scoped label/focus rules appended.
3. `browser-tests/calculated-channels-power-dropdown.spec.js` — new computed-style/
   screenshot/accessibility/containment comparisons.
4. This report — appendix S only.

The entire pending C2-A candidate now has **17 paths**: the sixteen in O plus the
new dropdown test. All other prior candidate fingerprints are preserved. Applied
refs, role targeting, confirmation, Change/Cancel/Manual, draft/lifecycle code,
engineering authorities, backend app, global styles and card policies are
unchanged. No existing functional assertions were weakened for this refinement.

HEAD remains `1e33ff0d5b3cd72d01e4fc58e1b1d8e3c6cecbfe`. Startup read-only fetch
found `origin/main` at `dc70996ed1a9f66567fae62c932625866f3aa183` (14 ahead / 22
behind). By the final read-only check that shared reference had advanced to
`c1ee20b3adf6ec5c0c1d02dc3a29113774abee0a` (14 ahead / 25 behind). No newer main
or concurrent work was integrated. The previous sixteen candidate files all
matched their recorded fingerprints before this refinement.
Existing engineering policy is preserved; no scope deviation or policy conflict.

**GO for owner UAT only.** Hard-refresh
`http://127.0.0.1:31543/index.html?ccEditor=foundation`; open any single-phase power
operation and Choose V-I pair. Compare normal/focused pair and candidate dropdowns
with the gallery, including long labels and a narrow viewport. Use Tab/arrow keys
to check the lighter visible focus and unchanged native selection behavior.
Retest automatic application, candidate confirmation and Cancel/Manual as desired.
All changes remain unstaged/uncommitted. **STOP for owner UAT; C2-B/C2-C/C3 HOLD.**

## T. Context-sensitive selected-channel presentation (2026-12-03)

Owner authorization: “Context-Sensitive Selected-Channel Presentation”. This is a
presentation-only refinement of the three C2-A single-phase power operations.
Sections A–S and their verification history are preserved. C2-A remains pending
owner UAT; C2-B/C2-C/C3 remain HOLD.

### T1. Display rules

The approved two-line information container and its right-hand `+` are shown only
when Manual is active, the transient pair workflow is closed, and Voltage or
Current is explicitly targeted. The existing container is reused without changing
its typography, border, padding, button or engineering blocker behavior.

| Power configuration state | Selected-channel box | Selected-action note |
| --- | --- | --- |
| Manual, no electrical target | Hidden | Select Voltage or Current. |
| Manual, Voltage targeted, picker closed | Visible | Existing applicable assignment/blocker explanation |
| Manual, Current targeted, picker closed | Visible | Existing applicable assignment/blocker explanation |
| V-I picker / Change open | Hidden | Hidden |
| Candidate resolution active | Hidden | Hidden; candidate's own explanations remain |
| Automatic / confirmed-candidate locked pair | Hidden | Hidden; applied-pair summary remains |
| Switch from locked pair to Manual | Hidden until a target is chosen | Select Voltage or Current. |

The structural/pending-engineering status outside this selected-channel surface is
unchanged. Untargeted Manual replaces the selected-channel presentation with one
concise target instruction. The seven C1 unary/arithmetic controls retain their
existing always-present presentation, including after returning from a power
session that left its container hidden.

### T2. Implementation and state preservation

The existing power presenter exposes its already-owned transient `open` boolean
through a read-only `pickerOpen` getter. The existing operand renderer derives
visibility from that value, applied pairing presence and the explicit target.
Its hidden instruction/blocker note follows the same presentation condition.
No new mode, draft field, command, observer, listener or request is added.

The normal `hidden` attribute and the existing scoped `[hidden]` styling remove
the entire container from rendering, layout and keyboard navigation. Border,
text, button and its margin contribute no box or space while hidden. Actual
measurements in both themes for all three operations show `display: none`, zero
client rectangles and **0px height**. The next visible note has only its existing
6px margin above the role list, without the hidden box's spacing. When relevant,
the original two-line container measures **37.28125px** high at 1280×800, preserving
the accepted styling.

Hiding does not clear or replace the Available Channels selection. Every render
continues to resolve its actual selected key through the existing catalogue and
shared label/provenance helpers. Tests change the selected recording and update
its alias while hidden, then verify the correct current name and recording appear
when Cancel or explicit targeting reveals the box. Filter-hidden selection is
also retained. Role targets survive picker/candidate Cancel as before.

Presentation-only transitions preserve the entire frozen draft value and revision.
Applied automatic/candidate choice and explicit Manual transition keep their
existing legitimate edit semantics: Manual retains both refs/IDs, clears the
association and increments revision once; the visibility update adds no edit.
Assignments, replacement, same-reference no-op, blockers, request generations,
confirmation, lifecycle and backend engineering are unchanged.

### T3. Verification and screenshots

[State screenshot gallery](../../.local-data/slice2bc2a-selection-evidence/gallery.html)
contains 72 actual application captures across Active/Reactive/Apparent Power in
both themes. It includes untargeted Manual, both targets, picker, candidate,
Cancel restoration, locked pair, Change, Manual transition, filtered selection
and targeted/hidden stacked states. Desktop captures are 1280×800; stacked captures
are 640×800. Additional existing visual regressions cover the accepted desktop and
responsive matrix. Actual images were inspected directly in both themes.

The two focused state tests each exercise all three power identities and then all
seven C1 operations. They verify zero hidden geometry/spacing, correct current
selection on restoration, preserved target and refs, unchanged draft revisions,
native Tab/Enter access to the visible `+`, blockers and existing C1 behavior.
Each theme observes exactly **three initial discovery GETs**, one per power
session; targeting, hiding/revealing, browsing while hidden, Change/Cancel and
candidate choices cause no additional API request. Explicit pair application and
Manual retain their original state changes, rather than being mislabeled as
visibility-only actions.

Imported recordings use the existing backend. Candidate, alias and calibration
states used in these UI checks are explicitly presentation fixtures, not claims
of power engineering qualification. No waveform content is fabricated.

Separate verification runs, without combining overlapping cases:

| Run | Result | Elapsed |
| --- | --- | ---: |
| `slice2bc2a-selection-focused-r1` | 2 passed, 0 failures/errors/skips | 56.337s |
| `slice2bc2a-selection-regression` | 36 passed, 0 failures/errors/skips | 370.179s |
| `slice2bc2a-selection-static` | 144 passed, 0 failures/errors/skips | 25.715s |

The 36-case regression includes the existing C1 operand/control, C2-A manual and
automatic assignment, candidate resolution, producer/race/blocker, lifecycle,
resource, compact dropdown, responsive visual and electrical-notation suites.
No existing assertions or test expectations were changed for this refinement.
Card sizes and independent layout preferences, the 200px stacked Configuration,
compact dropdown styling and shared/global styles remain unchanged. No new test
failure or unresolved implementation defect was found.

Logs/XML are retained as separate `.local-data/slice2bc2a-selection-*` files;
per-theme state/geometry/request JSON and final fingerprints are in the gallery
directory. Final syntax, whitespace, served-source and empty-index checks are
recorded in its `candidate.json`.

### T4. Scope, inventory and owner UAT

Incremental files:

1. `frontend/calculated-channels-editor-power.js` — read-only transient-state getter.
2. `frontend/calculated-channels-editor-operands.js` — power-only visibility/note rules.
3. `browser-tests/calculated-channels-power-selection.spec.js` — new state/selection,
   geometry, request and C1-isolation tests.
4. This report — appendix T only.

The entire pending candidate now has **18 paths**: the seventeen through S plus
the new selection-presentation test. All seventeen previous candidate fingerprints
matched before work. The fourteen other prior candidate files are unchanged,
including dropdown CSS, draft owner, backend static guards and existing tests.
The draft/assignment/pairing command implementations and backend app are unchanged.

Startup checks confirmed HEAD `1e33ff0d5b3cd72d01e4fc58e1b1d8e3c6cecbfe` on
`integration/calculated-channels-ic01`, the expected remote, and the preserved
unstaged candidate. Required read-only fetch finds `origin/main` at
`c1ee20b3adf6ec5c0c1d02dc3a29113774abee0a` (14 ahead / 25 behind). No main,
concurrent work, push, merge, rebase or deployment was integrated/performed.
Relevant project memory, DEC-207/214/218 and the existing implementation were
consulted; no engineering policy or scope protection changed. Slice 1F-B and other
separately governed follow-ups retain their existing non-blocking/deferred status.

**GO for owner UAT only.** Hard-refresh the local foundation URL. For each power
operation, select channels before targeting and confirm the box stays hidden.
Target Voltage or Current to reveal the current selection; open the picker and
candidate workflow to hide it again. Change the Available selection while hidden,
then Cancel and confirm the retained target shows the latest selection. Apply a
pair, try Change/Cancel and Manual, and verify refs/target lifecycle are preserved.
Check both themes and a narrow viewport; C1 controls should remain unchanged.
All changes stay **uncommitted and unstaged**. **STOP for owner UAT.**


## U. Owner UAT Manual presentation and electrical-role guardrails

2026-12-03 (Asia/Kuala_Lumpur). Authority: owner attachment
`ee0511ac-153c-4f25-83e6-eaf651b5a5f3`, ?Owner UAT Context-Sensitive Presentation
and Electrical-Role Guardrails?. This appendix supersedes T's **Manual untargeted
hiding rule and its UAT instruction**, while preserving that historical record.
Manual now retains the selection box throughout. The owner explicitly authorizes
known quantity restrictions in the isolated editor; earlier descriptions of
unrestricted quantity selection do not govern this new behavior. DEC-207
Amendment 2 records this scope. Final owner UAT remains pending.

### U1. Authority and implementation

Verified the actual source authorities before implementation:

- Original DTO: `AnalogChannelOut.engineering_type` in `schemas/source.py`;
  calculated DTO: `CalculatedChannelOut.engineering_type`. The shared catalogue
  exposes these unchanged as `engineeringType`. The separate detailed
  `engineering_quantity` field is not this broad input-role contract.
- `domain/channel_classification.py` defines Voltage, Current, Power, Frequency,
  ROCOF and Undefined. Reused the existing `ANALOG_GROUP_ORDER` canonical-value
  mirror, rather than inventing another enum, classification detector or matrix.
- `services/calculated_channel_service.py` permits `(VOLTAGE, UNDEFINED)` and
  `(CURRENT, UNDEFINED)` for the respective single-phase roles. Unit parsing and
  the remaining engineering checks stay in their existing backend authorities.

One `wwCcPowerRoleRestriction` projects this rule. Navigator presentation and
selection, selected/assigned presentation, explicit assignment, pair refusal and
the immutable owner's atomic pair boundary all use it. Known other canonical
quantities are blocked; quantity matching never claims engineering qualification.
Canonical **Undefined** is an actual recognized quantity and remains provisional.
Missing/unrecognized metadata is a distinct **unclassified** frontend condition:
there is no authority proving incompatibility, so this guard does not reject it
or relabel it Undefined. Existing blockers and later backend validation still
apply; this is not a promise that such a reference can produce a valid result.
No unresolved distinction was hidden or resolved by inventing a default.

Manual shows the existing read-only two-line selection box even without a target;
`+` is disabled and the existing note says ?Select Voltage or Current.? Applied
pairs and transient pair/candidate workflows hide the entire box and note, with
zero box rectangles/height. Cancel restores the prior target and current catalogue
identity. No catalogue selection is cleared or role inferred.

The navigator reuses its existing projection and keyed row nodes. Target changes
update restriction attributes/title only; no hierarchy rebuild, filter/sort/search
change, replacement selection or catalogue scan per row. A known incompatible row
has `aria-disabled=true`, `aria-description` and a native tooltip. It remains
focusable by the existing tree keyboard navigation so its reason can be read;
Enter/Space and mouse cannot newly select it. The scoped rule uses opacity 0.55
and `cursor:not-allowed`, matching Recording Details' existing neutral disabled
controls (`.ww-rd-apply-btn` / `.ww-rd-side-btn`). No badge or eligibility panel.

Row interaction re-resolves the projected canonical ref through the existing
bounded producer reads. Assignment re-resolves the current selected catalogue
identity at command time, checks the actual targeted role and existing session,
workspace, epoch, mode and blockers. A stale enabled DOM node/button cannot bypass
these checks. An open picker also rejects the hidden manual assignment command.
The role restriction retires when Manual targeting is inactive or the session is
disposed/reset/invalidated. No listener, observer, registry or draft owner was added.

Assigned metadata mismatches retain exact refs and occurrence IDs with an explicit
role reason; existing Manual Clear/Replace remain available. Atomic automatic and
candidate application check both current refs before any occurrence creation or
commit, preserving the complete applied draft on refusal. Quantity refusal runs
before the existing inventory-signature refusal so stale incompatible metadata can
produce its specific reason; all existing generation/session/signature/evidence
checks still protect application. No alternative is substituted.

### U2. Verification and actual UI evidence

Evidence root: `.local-data/slice2bc2a-role-evidence/`. `before/` and
`prior-candidate.json` preserve the 18-path pre-refinement candidate; all eighteen
fingerprints matched the prior manifest. This appendix does not erase earlier
results, failures or limitations in A?T.

Focused tests exercise all three operations in both themes, desktop 1280?800 and
stacked 640?800, with real imported recording and API-created calculated fixtures.
Presentation-only metadata/candidate overrides are explicitly fixtures, not new
engineering detectors or claims of numerical validation. They verify:

- Untargeted Manual visible/disabled, both targeted roles, incompatible retained
  selection, hidden selection under search, picker/candidate hiding, locked pairs,
  Change/Cancel, Manual retaining refs and current identity restoration.
- Real pointer hit-testing/click and native Enter/Space cannot select a disabled
  row. Current/Voltage originals and calculateds use the same rule.
- A 32-case raw/calculated ? role ? quantity command matrix covers Voltage,
  Current, Power, Frequency, ROCOF, Undefined, missing and unrecognized metadata.
  Known mismatch rejects without any draft mutation; matching/Undefined/unclassified
  remain provisional. Stale enabled row and direct-command metadata changes read
  current producer authority, rather than DOM attributes or labels.
- Assigned calculated metadata changes preserve refs/IDs/revision and show the
  mismatch, then restore provisional presentation when metadata is corrected.
  Automatic/candidate stale incompatible applications reject atomically with the
  applicable reason. Existing blocker/race/lifecycle suites cover the remaining
  authority and genuine-removal/temporary-unavailability contracts.
- Targeting, selection and presentation changes produce no draft mutation or
  extra request; each power session makes only its existing single discovery GET.
  All seven C1 operations retain accepted controls and assignment behavior.

Actual screenshots cover untargeted Manual, both targeted navigator states,
incompatible retained selection, assigned mismatch, stacked layout, automatic
locked mode and candidate resolution. Per-theme JSON records exact state, measured
geometry and requests. The screenshot gallery is `index.html` in the evidence root.
Screenshots were inspected directly in Light/Dark and stacked views.

Measured 1280?800 geometry: Available and Configuration cards remain 260px and
320px wide; both are 616.921875px high. The manual selection box is 37.28125px high;
hidden box height is 0 with no rectangles, and only the existing 6px note margin
remains below assigned roles. Stacked Configuration remains 200px and Available
400px; waveform minima remain 260px. Existing normal 1440?1000/1280?800 visual,
responsive geometry, dropdown-computed-style and both resize tests are included
in the regression verification below. No size/type/global/shared style was changed.

Final runs (separate XML/log files in the evidence root; overlapping reruns are
not added together):

| Run | Result | Elapsed |
| --- | --- | ---: |
| Initial focused | 7 passed; 0 failures/errors/skips | 100.969s |
| Final focused + ordinary legacy-default URL | 8 passed; 0 failures/errors/skips | 117.165s |
| Existing C1/C2-A, navigator, responsive and both-resize regression | 59 passed; 0 failures/errors/skips | 611.568s |
| Raw hidden-selection mismatch, epoch retirement and subsequent C1 isolation | 1 passed; 0 failures/errors/skips | 11.763s |
| Static engineering/API/notation/typography protection | 145 passed; 0 failures/errors/skips | 22.966s |

The final non-overlapping browser runs total **68 passed**. The retirement case
also verifies an already assigned original becoming incompatible under search,
retaining exact refs/IDs/revision, blocking direct assignment, then removing all
restriction attributes on epoch disposal before a fresh C1 session. No remaining
regression failure was found. No numerical calculation/backend suite claim is made
for this presentation/assignment-only refinement.

The twelve-session resource check retains **35** empty / **36** populated editor
listeners (one native beforeunload handler), **2** MutationObservers, **1**
ResizeObserver and **10** catalogue subscriptions, returning to baseline on close.
Only one existing discovery GET per session; local role/visibility actions do not
add requests, projection scans or observers. Dropdown comparisons retain their
accepted 24px height, 11.52px type and lighter visible focus treatment in both themes.

Only required test expectations changed: T's superseded untargeted-hidden assertion
now expects visible/disabled Manual presentation, and its intentionally wrong-quantity
Current assignment now requires an actual Current selection. Existing regression
suites otherwise pass unchanged. One focused static contract check and a dedicated
role-guard browser suite were added. No shared/global CSS changed; the only new
visual rule is the owner-authorized scoped neutral incompatible-row treatment.

### U3. Final inventory and protection

The complete pending candidate contains **21 paths**, all unstaged/uncommitted.
This refinement changes ten paths relative to the eighteen-path T baseline;
eleven existing candidate files remain byte-identical, including dropdown CSS,
shared index styling and all existing functional regression suites.

Incremental paths:

- `backend/tests/test_frontend_calculated_power_assignment.py`
- `browser-tests/calculated-channels-power-role-guards.spec.js`
- `browser-tests/calculated-channels-power-selection.spec.js`
- `docs/project-memory/CALCULATED_CHANNELS_UI_SLICE_2B_C2_A.md`
- `docs/project-memory/DECISIONS.md`
- `frontend/calculated-channels-editor-navigator.css`
- `frontend/calculated-channels-editor-navigator.js`
- `frontend/calculated-channels-editor-operands.js`
- `frontend/calculated-channels-editor-power.js`
- `frontend/calculated-channels-editor.js`

Complete pending inventory:

- `backend/tests/test_frontend_calculated_power_assignment.py`
- `browser-tests/calculated-channels-editor.spec.js`
- `browser-tests/calculated-channels-operands.spec.js`
- `browser-tests/calculated-channels-power-assignment.spec.js`
- `browser-tests/calculated-channels-power-dropdown.spec.js`
- `browser-tests/calculated-channels-power-lifecycle.spec.js`
- `browser-tests/calculated-channels-power-performance.spec.js`
- `browser-tests/calculated-channels-power-role-guards.spec.js`
- `browser-tests/calculated-channels-power-selection.spec.js`
- `browser-tests/calculated-channels-power-visual.spec.js`
- `browser-tests/support/calculated_channels_power_assignment.js`
- `browser-tests/text-spacing.spec.js`
- `docs/project-memory/CALCULATED_CHANNELS_UI_SLICE_2B_C2_A.md`
- `docs/project-memory/DECISIONS.md`
- `frontend/calculated-channels-editor-navigator.css`
- `frontend/calculated-channels-editor-navigator.js`
- `frontend/calculated-channels-editor-operands.js`
- `frontend/calculated-channels-editor-power.css`
- `frontend/calculated-channels-editor-power.js`
- `frontend/calculated-channels-editor.js`
- `frontend/index.html`

`validation.json` records JavaScript syntax checks, exact served-source matches at
31543, passing `git diff --check`, empty Git index and no `backend/app` diff against
HEAD. Final hashes/inventory are in `candidate.json`. The engineering/backend,
API schemas/discovery/math, saved definitions, legacy builder, Layer 1 state and
waveform visibility remain protected. The UI boundary does not implement C3.

HEAD remains `1e33ff0d5b3cd72d01e4fc58e1b1d8e3c6cecbfe` on
`integration/calculated-channels-ic01`. Required read-only fetch observed
`origin/main=c1ee20b3adf6ec5c0c1d02dc3a29113774abee0a`, 14 ahead / 25 behind;
the pending candidate was preserved. No reset/stash/rebase/newer-main integration,
commit/staging, concurrent-worktree change, push, merge or deployment occurred.

### U4. Updated local owner UAT

1. Hard-refresh `http://127.0.0.1:31543/index.html?ccEditor=foundation`.
   Open each of Active, Reactive and Apparent Power. The selected-channel box must
   be visible in Manual without a target, with `+` disabled and the concise target
   instruction. Select a channel before or after targeting; neither assigns it.
2. Select a Current, then target Voltage. Keep that same selection and see its
   incompatibility reason. Other Current rows remain visible but cannot become
   newly selected by mouse or Enter/Space. Choose a Voltage and explicitly use `+`.
   Reverse the roles and repeat. Check both original and calculated references.
3. Open Choose V-I pair or candidate resolution: the manual box and assignment note
   disappear. Browse another channel while hidden; Cancel restores the retained
   target with the current catalogue selection. A retained incompatible selection
   stays selected, with assignment disabled. Search/collapse must retain identity.
4. Apply an automatic or confirmed candidate: only its assigned role summary is
   retained. Change/Cancel preserves refs; Manual retains both refs, clears the
   association and shows the selection box untargeted. Targeting/visibility alone
   must not edit the draft or issue requests. Quantity matching remains provisional.
5. Compare Light/Dark at 1280?800 and 1440?1000; check a 640px stacked viewport,
   both separators, independent scrolling and accepted card sizes. Inspect actual
   screenshots in `.local-data/slice2bc2a-role-evidence/index.html` (110 images).
   Undefined/missing/unknown and metadata race fixtures are reproducible through
   the focused browser tests; no frontend classification override UI was added.
6. Leave/discard and reopen any C1 operation; ordinary catalogue selection and the
   accepted C1 control remain unchanged. The ordinary URL still uses the legacy
   Configure destination.

**GO for owner UAT only.** All C2-A changes remain **uncommitted and unstaged**.
C2-B/C2-C/C3 remain **HOLD**. No backend work, charts, newer-main integration,
push or deployment. **STOP for owner UAT.**


## V. Final owner acceptance and local closure

2026-12-03 (Asia/Kuala_Lumpur). [DECISION] Owner attachment
`6eb9f857-e35f-4e1c-9214-1d320947eac5`, "Slice 2B-C2-A Closure and C2-B
Three-Phase Power Preparation": **FINAL OWNER UAT RESULT: PASSED**.

The owner accepts the complete isolated single-phase assignment implementation,
including explicit Voltage/Current targeting, Manual selected-channel + action,
automatic pairs, complete candidate disambiguation, singleton cross-recording
confirmation, atomic application, Change/Cancel/Manual transitions, exact assigned
refs, draft/request-race lifecycle, compact dropdowns, context-sensitive Manual
presentation and electrical-role navigator/command/pair guardrails. Section U's
Manual-visible policy supersedes T's untargeted hiding rule. DEC-207 Amendments
1 and 2 remain approved. Sections A-U are preserved verbatim as historical evidence,
including superseded rules, failures/reruns and limitations.

### V1. Accepted evidence and exact inventory

The owner accepts **68 browser tests** in the final non-overlapping runs (59 + 8
+ 1), **145 static checks**, passing syntax/served-source/whitespace checks and the
empty pre-closure index. Historical overlapping runs are not added to these totals.
Actual evidence is the unchanged `slice2bc2a-role-evidence/candidate.json` and
`validation.json`, with the individual XML/logs and 110 screenshots. All **21**
pending paths and every SHA-256 fingerprint matched that exact candidate before
closure. The following are the accepted **pre-closure** content fingerprints;
the report's hash identifies A-U before this append, avoiding a self-reference.

| Accepted path | SHA-256 before closure |
| --- | --- |
| `backend/tests/test_frontend_calculated_power_assignment.py` | `e6877834c33ef6a60f3589d551262ba207d8ed5cba6e0f1f2a37e6ced488e23b` |
| `browser-tests/calculated-channels-editor.spec.js` | `11a7f410d13b11a2ce9e93f09358f5041583506bb02a44f182ad2dabdd1b2eaf` |
| `browser-tests/calculated-channels-operands.spec.js` | `a0f5b6dd8aeeb548778d7f05ec85edd7dae2ef55fbc1df3778e76c00a69b0682` |
| `browser-tests/calculated-channels-power-assignment.spec.js` | `e7b9c4b743d5785c6390b4d6cf75d323ab7b92b0c0bd7e6f773c9535a309d492` |
| `browser-tests/calculated-channels-power-dropdown.spec.js` | `3c6e388e68dbe1a6930bb5b09a7f33abafecc2aac04a3f772dede1db86f1b0c0` |
| `browser-tests/calculated-channels-power-lifecycle.spec.js` | `d258d39b61a69a4940108af82fe8456f243dedd665c06b77cb10784df697e54d` |
| `browser-tests/calculated-channels-power-performance.spec.js` | `a9e888f1f2845b5cb03854bf571e4541e464cb09413adf59b05b360fab5de3c7` |
| `browser-tests/calculated-channels-power-role-guards.spec.js` | `53c5f304499f1e53882d42d486e95ed3e5f9b01f3cb6f83de080e1cde88ed1e6` |
| `browser-tests/calculated-channels-power-selection.spec.js` | `4d27b39bf0f704b3edf5194c445c899745d7e616d28b267696bb67a4e2ddc6b3` |
| `browser-tests/calculated-channels-power-visual.spec.js` | `e48bbed4ae942fe6d8e9536bbcb0b1a04855c4396a2084dd9be9e4acb0a2dc76` |
| `browser-tests/support/calculated_channels_power_assignment.js` | `3b885ec53326584834ff850a8141be20a1ca037a2104ba6d7b4a717cb57ad9ba` |
| `browser-tests/text-spacing.spec.js` | `e638dfc14c16f2bfe267e61e848e3c63025793c790e68e0f234e8f181e331fca` |
| `docs/project-memory/CALCULATED_CHANNELS_UI_SLICE_2B_C2_A.md` | `7226d82a4a00522fb9b4f7a109cf9e678b49b0a4d9188773cc61489564633b6d` |
| `docs/project-memory/DECISIONS.md` | `1ffeeeec11bd7769cf02ad43345ae30d3d63f336bd43d2ea74f00ddcdf0af846` |
| `frontend/calculated-channels-editor-navigator.css` | `92248b924a3845e6bf880622dee58de37c8b4ab39007ab23475074df4a295b9e` |
| `frontend/calculated-channels-editor-navigator.js` | `21695209828fef178fc6b5b70f18a529abdac76bf13c63f03a3e63fa8383b045` |
| `frontend/calculated-channels-editor-operands.js` | `dd5204b78419309d562b6922f3dfdca9924b669006d8159797d4b34cbd424a4c` |
| `frontend/calculated-channels-editor-power.css` | `5d48cf86c78133075fb750f3aa967c4c7199b8a3c7e380402300dcfbe9d59f5a` |
| `frontend/calculated-channels-editor-power.js` | `11bcdeb19bea636b8ddf65278cdb860fc2415f9ce2693da3f01a484b6e551166` |
| `frontend/calculated-channels-editor.js` | `f55d2e083211918af0957985b2d0b625ffee3f9a0bbb2bf9b66d1b6a6fa2faaf` |
| `frontend/index.html` | `e7d619bc047c97beb111a76fb9a2f0736c1eeee932ce84d19a3e3a53340181d9` |

Only this report receives a closure append after acceptance. The other twenty
accepted files remain byte-identical. Stage exactly these 21 paths for the single
owner-authorized local commit:

`feat(calculated-channels): complete single-phase power assignment (Slice 2B-C2-A)`

Full commit/parent, committed inventory, blob/content fingerprints and post-commit
clean status are recorded in `.local-data/slice2bc2b-preparation/closure.json` and
the focused read-only C2-B preparation report after the commit exists.

### V2. Protections and deferred limitations

The backend application tree remains
`f5be4d91644c8a706ae43303fc1a76c9363ea5a7`; no backend application/API/schema/math,
unit, phase, voltage-reference, timing, calibration, nominal-frequency, staleness,
representation or validation-policy changes. The sole backend path in the accepted
inventory is a frontend static-protection test. The Configuration stacked minimum
remains **200px**, Available remains 400px and both waveform minima remain 260px.
Both resize controllers/preferences, ordinary legacy URL, accepted C1/Layer 1 and
feature gating remain intact.

Known engineering blockers remain enforced; assignment, quantity matching,
Undefined and unclassified metadata remain provisional. Power waveform-input
representation qualification, contextual validation/C3, parameters/formulas,
waveforms/preview/Create/Edit/Delete and subsequent C2-B/C2-C functionality are
separately governed. The existing 200px Configuration limitation, large-catalogue
observation and native-warning testing limitations remain historical accepted
conditions, not newly repaired functionality. Slice 1F-B stays independently
deferred and non-blocking; other engineering follow-ups retain their governance.

Verified branch `integration/calculated-channels-ic01`, parent HEAD
`1e33ff0d5b3cd72d01e4fc58e1b1d8e3c6cecbfe`, expected GitHub origin and empty index.
Mandatory read-only fetch observed `origin/main` at
`eef2df273b4ce548fa4fae44ff6bb15aad422d5d` (14 ahead / 32 behind before closure).
The owner-authorized candidate is preserved without integrating newer main.
Relevant concurrent worktree HEAD/status/diff snapshots are retained read-only in
`slice2bc2b-preparation/concurrent-before.json`; no concurrent checkout is edited.

Governance: applicable project memory, DEC-207/208/214/218, engineering assessment,
architecture and product direction were consulted. Approved decisions and engineering
protections are preserved; no policy is reopened. Owner authorization permits this
one **local acceptance commit**, then focused **read-only C2-B preparation** only.
No push, merge, rebase, newer-main integration or deployment. C2-B implementation,
C2-C and C3 remain HOLD. Stop after preparation for owner design review.

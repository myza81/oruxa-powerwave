# Calculated Channels UI — Slice 2B-B Available Channels

Date: 2026-12-02 (Asia/Kuala_Lumpur). Status: implementation candidate;
uncommitted and unstaged, pending owner UAT. Slice 2B-C remains HOLD.

## A. Accepted 2B-A checkpoint

Owner acceptance is recorded in
`CALCULATED_CHANNELS_UI_SLICE_2B_ASSESSMENT.md`, including its section O.
Dedicated local documentation-only closure commit:
`1285d366bf3fe8a59439d4a07433ac97c3257151`
(`docs(calculated-channels): accept Slice 2B-A eligibility and selector assessment`).
The working tree was clean immediately after that commit, before 2B-B edits.
Its historical 875 passing contract tests remain historical evidence with their
original limitations, not new 2B-B test results. Acceptance distinguishes accepted
engineering findings, the approved hierarchy, provisional presentation defaults,
and deferred operand/validation decisions; it is not blanket proposal approval.

## B. Actual implementation baseline

Worktree: `<repo>\.local-data\calculated-channels-ic01`.
Branch: `integration/calculated-channels-ic01`. Implementation HEAD is the
documentation checkpoint in A. Accepted 2A:
`2ea8a027a737c01bb770acbd6363b2ca1640c5b0`; IC-02:
`a3074f8274cedb638435644a1b999efa40bbf586`; accepted Layer 1:
`a1a3aa3960596620090615d6ef3b096440639473`.
Fetch confirmed pinned `origin/main`:
`f120f9bc40c7a2a84b4b21f30df27d97cf61f285`.
Backend tree: `5a1a23393b4fd1d760c99c3f6e408ec4811ad84a`.
No integration, merge, rebase, push or deployment occurred. Other worktrees were
inspected read-only; concurrent engineering changes were not imported.

## C. Authorized scope and task-oriented controls

Engineer's task: locate an existing analog channel in a multi-recording workspace.
The accepted Available Channels card now contains a read-only catalogue tree.
Search locates names, provenance and metadata; origin and quantity filters narrow
the list; name order controls ordering within groups; group toggles and Expand/
Collapse All manage navigation; counts report matching/total analog identities.
Click/Enter selects an identity for browsing only. Nothing must be configured to
see the inventory. No operation-specific user inputs or engineering decisions are
requested. These are the only new controls.

Operation Configuration, Input Waveforms and Calculated Waveform Preview retain
their honest foundation placeholders. Fixed operation identity and isolated empty
draft lifecycle remain accepted 2A behavior. There are no operand assignments,
parameter forms, formulas, charts, previews, Create/Delete actions or populated
draft lifecycle changes.

## D. Shared catalogue integration

`calculated-channels-editor-navigator.js` projects
`wwSignalCatalogueList(signal => signal.signalType === 'analog')`.
Original analogs, saved calculated channels and chained calculated channels are
included independently of waveform visibility. Digital channels are excluded.
Existing opaque signal keys and canonical ChannelRefs are unchanged. The map of
keyed DOM rows is presentation state, not a second signal registry.

Existing raw/calculated producer events and reset lifecycle invalidate a cached
projection. Multiple synchronous producer changes coalesce into one animation
frame. Search/filter/sort/expansion use this projection without rescanning the
catalogue. Existing aliases and shared channel/electrical label helpers provide
names; native attributes use their plain shared fallbacks. No name parsing is
used to identify phases or quantities. Operation labels come from the existing
`WW_CC_OPERATIONS` registry, with no second operation registry.

The existing `ww.sourceChannelsData` source DTOs supply provenance metadata.
The existing `wwTable.availableSources` cache is read only to identify unavailable
channel inventory. No fetch, separate inventory, new loader, backend endpoint,
waveform-form detector or suggestion/eligibility request is introduced.

## E. Event trigger timestamp authority

Source DTO `trigger_time` retains original recorder timestamp information;
`trigger_time_utc` is the existing canonical/effective UTC companion. Original
unknown-clock recorder values preserve six fractional digits under the recorder
clock schema. `time_basis`, `time_reference_interpretation` and
`time_reference_revision` retain their existing authority and provenance.

The navigator calls existing `wwDisplayWallClockIso(trigger_time_utc)` and takes
its calendar-date portion. This formatter uses `wwDisplayTimezone()` (configured
display timezone, established default Asia/Kuala_Lumpur), requires an
offset-bearing instant and preserves fractional digits. No browser-local Date
conversion or new timezone policy is introduced. Full effective trigger clock
precision remains in each recording discriminator when available.

An unknown recorder clock without assigned interpretation is deliberately
**Unknown Event Date**, even if its raw digits resemble a date. Missing or
unusable canonical trigger likewise remains unknown. No recording-start,
upload/file/calc-created/current date, alignment offset or cursor fallback exists.
Unknown clock with existing session-assigned interpretation can use its effective
UTC trigger, with a tooltip explicitly retaining the recorder's unverified status.

Real BEN clock import and existing interpretation changes were exercised under
browser timezones UTC and America/New_York: raw unknown → Unknown Event Date;
assigned offset 0 → display date 2026-10-17; offset +480 → 2026-10-16; Preserve
raw → Unknown Event Date. The selected raw identity survived all regrouping and
the producer's temporary inventory reload. Separate COMTRADE fixtures cross
midnight between recording start and trigger, proving trigger-date authority.

## F. Existing manual timestamp functionality — read-only assessment

The Time Reference Interpretation control is **still available**, relocated to
Recording Details by the existing UX-3 implementation. Select a recording there;
the control is conditionally visible when `time_basis === 'unknown'` and a start
or trigger timestamp exists. Its existing `wwTimeReferenceControl` offers Preserve
raw recorder clock and session offsets from −720 to +840 minutes in 15-minute
steps. The existing handler PUTs `/sources/{id}/time-reference`, refreshes existing
source/canonical metadata and updates timing/source generations and catalogue
producers. Known-basis recordings appropriately do not show this control.

This is interpretation, not verification of the original recorder time. The
existing UI and DEC-122 amendments preserve that distinction. The new navigator
reuses its effective output; no control was restored, redesigned or duplicated.
The real browser test used the existing Recording Details dropdown directly.

## G. Date, substation and provenance grouping

Primary tree: Event Date → Substation → Channels. Known dates sort newest first.
Substations sort alphabetically using authoritative `station_name` (trimmed).
No separate station identity is supplied by this source DTO; identical station
labels share a presentation group while channel/source identities stay distinct.
Missing station metadata is **Unknown Substation**, never inferred from filenames
or channel names. Known-date groups are followed by Unknown Event Date, then
top-level Multiple Sources, then Unresolved Sources. Special groups have channel
children directly. This exact placement is a provisional UAT choice.

Calculated provenance reuses accepted read-only `wwCcNavigator.provenance(id)`:
complete original leaves in one recording inherit that recording's date/station;
multiple recordings remain Multiple Sources; incomplete/missing/malformed/cyclic
provenance remains Unresolved Sources. No contributing date/station is arbitrarily
assigned to the multi-source result. Contributing recording metadata remains
searchable and in tooltips. Layer 1 grouping is unchanged.

Rows use filename/recording label plus full effective trigger clock as a secondary
discriminator, preserving a compact three-level tree. Identical filename/clock
collisions additionally receive stable document-lifetime `Recording N` labels.
These numbers are presentation discriminators only, assigned monotonically and
cleared on genuine workspace reset. They are not channel or recording identities.

## H. Interaction and selection lifecycle

Case-insensitive partial multi-term AND search covers display/canonical names,
station, recording label/clock, event date, quantity, unit, origin and applicable
calculated operation identity/label. Origin options are All/Original/Calculated;
quantity options derive from actual catalogue metadata. Names sort A–Z/Z–A within
groups, with immutable key tie-breaking. Counts include filtered-out identities
in the denominator, not hidden digital channels. Group counts show matches.

Search temporarily expands matching groups using separate search expansion state;
clearing search restores prior ordinary expansion. Selection remains independent
of filters, grouping and draft state. Hidden selections are retained. Only actual
producer removal or genuine workspace invalidation/reset clears selection, not a
temporary source reload. Rows remain keyed through updates, including aliases.

The ARIA tree supports a roving tab stop, Up/Down, Home/End, Left/Right for parent/
child expansion and focus, and Enter/Space for group toggle or channel selection.
Focus and selected styling reuse existing application conventions. A selection
event carries only the canonical key and has no operand/draft consumer.

Provisional state lasts only within the document/workspace: search, filters, sort,
expansion and applicable selection survive cancel/reopen, changing operation,
theme changes and navigation away/back. Genuine reset clears all these. A fresh
draft remains empty regardless of retained selection. No localStorage/database
preferences are added. Layout preferences and Layer 1 state remain independent.

Empty, frame-scheduled loading, no-match and unavailable-inventory states are
explicit. Unavailable inventory points to the existing recording loading workflow;
there is no fake retry, invented data or new loading pipeline.

## I. Known states and deferred eligibility

Rows remain browsable/selectable regardless of quantity or inferred compatibility.
Neutral catalogue availability is not a full eligibility verdict; the tree
description, count tooltip and row tooltip make that boundary explicit. Existing
authoritative DTO values alone can add compact secondary text for frequency-stale
historical, timing-incompatible retained or explicitly invalid calibration states.
No generic eligible/ineligible filter, unvalidated blocker or per-row badge system
exists. Other backend qualification/acknowledgement states are not invented.

Full contextual disabled-candidate behavior, new validation APIs, operand role
assignment and power input representation qualification remain deferred. Unary,
ordered/repeatable arithmetic, fixed single-/three-phase and context-only L-L
contracts are untouched. No manual L-L assignment or legacy picker repair occurs.

## J. Visual consistency and accepted layout protection

Recording Details remains the authority. Existing `ww-rd-*` search, sort, filter
button, list row/name/meta, toolbar, group and section/card classes are reused.
No global typography/theme CSS is edited. New CSS is scoped to this navigator.
Actual computed search/sort and row/name/metadata styles are compared in both
themes at 1440×1000 and 1280×800, 100% zoom; screenshot pairs include Recording
Details at identical settings. Existing accepted editor tests additionally compare
card/heading/button/hover styling and geometry against Recording Details/Layer 1.

Examples of shared computed values: search Arial 11.2px/400, padding 8px 10px;
sort Arial 11.52px/400, padding 4px 6px; row padding 8px 12px; displayed name
12px/600 with 17.4px line height; metadata 10.4px/400 with 15.08px line height.
Theme colors are inherited, not copied as independent values.

Intentional scoped differences: date/special parent headings use 600 weight for
hierarchy; station headings retain the shared weight and use 16px left padding
(one existing 4px spacing increment beyond the shared 12px). Inner toolbar omits
duplicate horizontal padding because the accepted card already supplies 12px;
its 8px bottom gap follows existing spacing. Controls wrap to fit 260px; quantity
occupies one row, and the channel list scrolls independently under fixed headings.
Focus outlines target the group heading rather than its entire nested subtree.
No independent font-size system or oversized controls are introduced.

Accepted outer layout code/CSS is unchanged: Available Channels 260px minimum/
default, nominal 500px maximum with dynamic constraint, Configuration 320px,
both waveform minima 260px, default 50:50 allocation, 10px gap, independent
horizontal/vertical resize preferences and responsive fallbacks. Widening and
640px stacked fallback are exercised. No minimum-height policy was reopened.

## K. Performance and resource evidence

One new document-lifetime catalogue subscription, eight delegated/control listeners
and one hidden-attribute MutationObserver; zero new ResizeObservers. Combined
editor modules: 25 listeners, two MutationObservers and one ResizeObserver with
the existing two targets. Ordinary legacy-default URL activates none of the new
module's listeners/subscriptions/observers. Duplicate script inclusion is guarded.

Only visible dirty projection is scheduled. Hidden updates mark dirty; relevant
producer changes coalesce. Metadata labels/indexes are cached. Reopening refreshes
aliases from cached identities without rescanning the catalogue. Keyed rows are
reused and removed identities/stale groups are pruned. Only the latest project and
render UserTiming entries are retained (two entries). No per-row fetch, Cartesian
validation, resize scan or theme engineering work exists.

Measurements and complete finite-cycle resource evidence are in ignored local
`.local-data/slice2bb-evidence/performance.json`. Small inventory: 37 identities
(25 real original analog channels, five real backend saved calculations, seven
explicit malformed/missing/cyclic presentation DTOs). Large UI benchmark adds
2,500 original metadata DTOs and 500 calculated chain DTOs, giving 3,037 rows.
Those additional DTOs are **not backend arrays, saved engineering results or
calculation-performance evidence**. The backend math is not benchmarked here.

The benchmark records projection/render durations, six end-to-end Playwright
search interaction durations/counts, coalescing into one owned catalogue scan,
keyed row identity, unchanged draft/builder/saved/display state, zero interaction
API requests, zero browse/resize/theme rescans, stable resources/subscriber count
over 12 reopen cycles and script reinjection. Final measured values are recorded
in the verification appendix below. These are local samples under concurrent test
load, not invented acceptance thresholds or a universal latency/leak guarantee.
Full DOM rendering is retained for keyboard/tree accessibility. Thousands of
visible rows have measurable rendering cost; further virtualization is a possible
later measured enhancement, not silently introduced scope.

## L. Modified file inventory

All eight 2B-B paths remain unstaged/uncommitted:

1. `frontend/index.html`: only Available Channels body and scoped asset includes.
2. `frontend/calculated-channels-editor-navigator.css`: scoped containment/tree CSS.
3. `frontend/calculated-channels-editor-navigator.js`: read-only presentation module.
4. `browser-tests/calculated-channels-available.spec.js`: ten focused tests/evidence.
5. `browser-tests/support/calculated_channels_available.js`: real API small fixture
   plus explicitly identified presentation-only boundary fixtures.
6. `browser-tests/calculated-channels-editor.spec.js`: expected initial catalogue
   projection/resource counts, and four authorized navigator controls in place of
   the prior whole-editor zero-controls assertion; the three other cards still
   assert zero controls, and the entire editor still asserts zero charts.
7. `browser-tests/calculated-channels-editor-layout.spec.js`: new module resource
   counts and await initial projection before measuring resize-only work.
8. This feature report.

Ignored `.local-data` holds runtime/test configuration, logs, XML, screenshot gallery,
performance/style JSON and protection fingerprints. Earlier 2A evidence was copied
to `slice2a-before-2bb-evidence` before regression writers reused their usual paths.
The 2B-A report is already committed in A and is not part of the pending eight.

## M. Engineering protection

Backend tree, calculations, API/schema/domain/configuration/deployment files and
accepted Layer 1 assets are unchanged. Existing 2A editor and both resize
controllers/styles are unchanged. Inline scripts/styles in index.html are
unchanged. Only the authorized card body and two includes differ there.

Independent timing proof and approved sample-instant tolerance are preserved.
Event date, station and display Time Groups establish no calculation compatibility.
No source-ID, sample-rate/count, visual alignment, display-offset, PU, phase or
waveform-form heuristic was introduced. No operation-specific fetch is needed to
populate the navigator. Tests compare exact draft object identity and snapshots,
legacy builder, saved definitions, waveform visibility and Layer 1 selection/sizing.

Deferred 1F-B metadata remains independent and non-blocking. Cursor A, nominal
frequency engineering follow-up and legacy arithmetic picker issues remain outside
this slice. No concurrent engineering integration or unrelated cleanup occurred.
Git index remains empty; HEAD remains A. Protection manifest in the local gallery
records pending-file SHA-256 fingerprints and checks against that HEAD.

## N. Automated verification

Final counts, timings and log locations appear in the verification appendix below.
The new focused suite has ten tests. The regression inventory has 89 tests across
16 files: accepted Layer 1 shell/navigator/operations/layout/vertical resize and
performance/information/authority/waveform/context/integrated/IC-01 enabled/default
off visual contracts; both 2A editor files; and shared Signal Catalogue tests.
The inventory is saved as `.local-data/slice2bb-regression-files.json`.
Frontend static inventory: all 71 `backend/tests/test_frontend*.py` files.

Failure history is retained, not hidden: first focused run had seven passes, one
assertion failure and one timeout. The Multiple Sources row's accessible label
lacked its explicit special category; the new module now includes it. The reset
test attempted navigation through the existing New Workspace confirmation overlay;
the fixture now confirms using its real button. The second focused run passed
nine tests but used the pre-fix reset fixture loaded at process start, so repeated
that timeout. A focused final rerun includes collision-discriminator and actual
computed row/name/metadata checks plus comparable Recording Details screenshots.

The first regression run encountered the accepted 2A zero-inputs assertion for
the entire previously empty editor. It is updated narrowly for the four authorized
navigator controls, retaining zero controls in the other three cards and no
charts throughout. New resource and initial-projection expectations are recorded
in L. Failures and final reruns are listed separately rather than summed.

Final CSS review also removed a redundant scoped group background rule that
could suppress the inherited shared hover tint. The final focused rerun adds a
real hover-color assertion in both themes, explicit name-order checks, missing
station checks, never-displayed inventory and a real digital-inventory exclusion
check. No shared hover rule was changed.

Static runner deprecation/FutureWarnings and PowerShell/Node NO_COLOR warnings are
recorded in logs. Git reports inability to read the user-level ignore file; this
does not hide the explicit repository status/index/path checks. `git diff --check`
and additional untracked-file whitespace/syntax checks are required for this
candidate. This is relevant frontend qualification, not a new full release gate.

## O. Outstanding conditions and limitations

Owner UAT remains necessary for provisional density, date ordering, special group
placement, discriminator usefulness, search/filter placement and document-lifetime
state retention. Source DTO station_name is the available authority; it is not a
new global station identity. Unknown clocks remain honestly unknown until existing
interpretation supplies an effective instant. Timing eligibility remains separate.

Boundary/malformed and large-catalogue fixtures are explicitly presentation-only;
real saved calculations and real timestamp workflows are tested separately. Local
performance is machine/load dependent. Small stacked fallback has limited visible
list space under the accepted 2A card geometry; the list remains independently
scrollable. Neither minimum heights nor fallback policy was changed to hide this.

All earlier independent deferred items retain their status. Slice 2B-C, populated
draft policy and full contextual eligibility authority remain HOLD/deferred, not
implemented by inference from catalogue availability. No push/deployment occurred.

## P. Owner UAT and recommendation

Local URL: <http://127.0.0.1:31543/index.html?ccEditor=foundation>.
Ordinary URL retains the legacy Configure destination. Local backend 31542 retains
the same isolated NF/BEN test flags used in earlier authorized checks; no deployed
feature configuration changes. Screenshot gallery:
`.local-data/slice2bb-evidence/index.html` (40 comparable images, both themes/sizes,
plus widened and stacked states; click images for full resolution).

1. Upload recordings, open Calculated Channels, choose an operation and Configure.
   Confirm only Available Channels is functional; the other cards remain placeholders.
2. Compare Light/Dark at 1440×1000 and 1280×800, 100% zoom, with Recording Details.
   Widen the navigator and exercise both accepted separators and stacked fallback.
3. Check dates use event trigger date, stations sort alphabetically, and duplicate
   names remain distinguishable by recording/trigger. Unknown dates/stations and
   Multiple/Unresolved Sources should stay discoverable without fabricated identity.
4. Browse original/saved/chained channels, including never-displayed analogs;
   confirm digital exclusion. Use search terms across metadata, origin/quantity,
   both name orders, counts and individual/All expansion controls. Clear search
   and confirm prior collapse state returns.
5. Select with click/keyboard; filter it away, reopen with a different operation,
   switch themes and navigate away/back. Confirm identity is retained and no
   operands, calculations or waveform visibility changes occur. Reset a disposable
   workspace through the existing confirmation and confirm presentation resets.
6. For an unknown-clock recording, inspect the existing Time Reference Interpretation
   dropdown in Recording Details; change its session interpretation, return and
   check date regrouping/selection. Interpretation must not claim recorder verification.
7. Review known historical/stale state text and neutral eligibility wording. Catalogue
   presence must not imply engineering compatibility or disable unvalidated entries.

Recommendation: GO for bounded owner UAT; the final verification appendix passes.
HOLD implementation acceptance/commit pending owner review. **STOP: do not commence
2B-C, integrate, push, merge, rebase or deploy.**

## Verification appendix — final candidate

All paths below are relative to this worktree's ignored `.local-data` directory.
Counts are separate runs, not summed into a misleading unique-test total.

| Run / XML stem (`slice2bb-*.xml`) | Passed | Assertion failures | Errors/timeouts | Skipped | Elapsed |
| --- | ---: | ---: | ---: | ---: | ---: |
| `focused-r1` (9 tests) | 7 | 1 | 1 | 0 | 215.427s |
| `focused-r2` (10 tests) | 9 | 0 | 1 | 0 | 245.420s |
| `focused-final` (10 tests, before hover refinement) | 10 | 0 | 0 | 0 | 141.219s |
| `focused-final-r3` (10 tests, final candidate) | 10 | 0 | 0 | 0 | 140.150s |
| `regression` (89 tests) | 88 | 1 | 0 | 0 | 421.376s |
| `regression-correction` (the one corrected 2A assertion) | 1 | 0 | 0 | 0 | 14.729s |
| `static` (2,298 collected) | 2,260 | 0 | 0 | 38 | 275.105s |

The regression set therefore has passing evidence for all **89 unique cases**
after the targeted rerun; there was not a second all-green 89-case run. Corresponding
`.log` files preserve console output, warnings and failures. Static skips are
reported as skips, not passes. An earlier PowerShell wrapper returned status 1
while the `focused-final` XML reported a pass and native stderr warnings were present;
final-r3 and the corrected regression command explicitly return Node's exit code
and both exited 0. JUnit and console results agree for the final passing checks.

Final metadata benchmark (same browser/machine, alongside the regression run):

| Inventory | Projection | Render, including projection when dirty |
| --- | ---: | ---: |
| 37 channels | 3.1ms | 23.1ms |
| 3,037 channels | 45.0ms | 596.4ms |

Six measured search interactions (Playwright fill + wait for rendered completion):
149.1ms (13 matches), 68.5ms (15), 528.7ms (2,506), 135.1ms (1), 76.8ms (0),
626.0ms (clear to all 3,037). These are individual samples, not percentiles.
The broad-result/clear interactions and initial large DOM render can visibly pause
for roughly 0.6s under this load. That is an explicit owner-UAT performance
limitation, not a claimed instant interaction or a reason to invent an acceptance
threshold. A lower-load earlier run measured a 294.6ms large render; the final
candidate measurements above are the retained evidence, not replaced by that
more favorable sample. No virtualization/accessibility tradeoff is pre-approved.

Resource assertions passed: new module 8 listeners/1 MutationObserver/0
ResizeObservers; total catalogue subscribers stable at 10 (including this module's
one new subscriber); 12 reopen cycles plus script reinjection without resource
growth; one coalesced structural projection; zero subsequent browse/resize/theme/
reopen catalogue scans; two retained UserTiming measures; zero interaction API
requests. The accepted 20-cycle editor and combined real-pointer/keyboard resize
regressions also pass with the new bounded resource expectations.

Forty screenshots and four computed-style JSON files cover identical desktop
dimensions/themes plus widened/search/filter/special/unknown/collapsed/fallback
states. Direct visual inspection included paired dark 1280 hierarchy/Recording
Details, light electrical-search and widened states, and dark stacked fallback.
True electrical subscript glyph measurements pass on the new rich-label surface.

`slice2bb-evidence/candidate.json` records eight pending-file SHA-256 fingerprints,
empty index, unchanged HEAD/backend tree, unchanged protected Layer 1/2A assets,
unchanged inline scripts/styles and exact approved HTML body/includes reconstruction.
`git diff --check`, untracked-file trailing-whitespace checks and `node --check`
for pending JavaScript pass. Original feature worktree remains clean. Concurrent
RMS work advanced independently during verification; it was only inspected with
read-only commands and was not imported or altered. A read-only status command
initially hit Git ownership protection; per-command `safe.directory` resolved the
inspection without modifying global configuration.

The temporary default-off verification runtime on 31544/31545 was stopped after
IC-01 regression completion. Primary 31542/31543 remains available for owner UAT.
No 2B-B staging/commit, integration, push or deployment. **STOP for owner UAT.**

## Q. Owner UAT responsive layout and typography refinement — 2026-12-02

### Q1. Findings, authority and bounded amendment

The owner reported insufficient channel-list space in the stacked Available
Channels card and explicitly authorized (a) a provisional 400px minimum for that
card only when stacked, and (b) changing the authoritative shared
`.ww-rd-sort-label` font-size to `0.7rem`. Slice 2B-B remains pending acceptance;
2B-C remains HOLD. This section appends to and preserves the complete original
implementation/test history above. Earlier descriptions of unchanged inline
styles and the 200px stacked basis describe the original candidate; the two
explicitly approved refinements below are the only production changes since it.

Startup rechecked repository status/branch/remotes and fetched origin. HEAD is
still `1285d366bf3fe8a59439d4a07433ac97c3257151`, 12 ahead/0 behind
`origin/main`, still pinned at `f120f9bc40c7a2a84b4b21f30df27d97cf61f285`.
All existing pending work was retained. CURRENT_STATE, HANDOFF, README, applicable
DEC-171/214/218, repository governance, the relevant architecture principles,
this report and actual implementation/tests were consulted. Concurrent calculated
channel and RMS worktree identities/status were inspected read-only; nothing was
integrated. No existing engineering policy changed, no unresolved policy conflict,
and no deviation from the owner's bounded authorization.

### Q2. Actual production changes

1. Appended one scoped rule to `calculated-channels-editor-navigator.css`:
   `.ww-cc-editor-grid[data-stacked="true"] > #wwCcEditorChannelsCard { min-height: 400px; }`.
   It overrides only this card's inherited 200px stacked minimum. Existing parent
   flex layout (`flex: none` on stacked cards), flex-column catalogue and zero
   minimum/independent scrolling list permit the **actual** 400px geometry without
   introducing a fixed height or modifying the controller or breakpoint.
2. Changed the single authoritative `.ww-rd-sort-label` rule in `index.html`
   from `font-size: 0.72rem` to `font-size: 0.7rem`. There is no duplicate override.
   Its color, white-space and other style properties are untouched. At the current
   16px root this changes computed size from **11.52px to 11.2px**. Existing
   inherited line-height naturally follows that size; no line-height rule changed.

Operation Configuration remains 200px in the stacked layout. Both waveform cards
remain at least 260px, with the accepted 10px gap. Normal three-column dimensions,
both resize mechanisms and their independent preferences, responsive width logic,
theme tokens, navigator logic, identities, grouping, timestamps and engineering
boundaries remain unchanged. No virtualization or unrelated optimization occurred.

### Q3. All affected shared-class consumers

Repository-wide search found the following consumers, all in existing Recording
Details or Calculated Channels surfaces; no other application page uses this class:

| Surface | Consumers |
| --- | --- |
| Recording Details | Sort label (`label[for="wwRdSort"]`) |
| Calculated Channels Layer 1 | Sort label (`label[for="wwCcNavigatorSort"]`); matching/total count (`wwCcNavigatorCount`); generated recording/provenance group counts (`ww-cc-navigator-group-count`) |
| Calculated Channels Layer 2 | Available matching/total count (`wwCcAvailableCount`); empty/loading/no-match/unavailable status (`wwCcAvailableStatus`); generated date/station/special group counts |

All present class instances are measured in the populated fixture, including
generated groups and hidden surfaces. Status is additionally made visible through
a no-match search. Both themes compute **11.2px** for all instances. Actual visible
Recording Details/Layer 1 Sort/count surfaces have paired before/after screenshots
at both desktop dimensions. Search fields, selects, row names/metadata, card and
section headings and buttons retain their existing style comparisons. Shared
typography changes are limited to this one owner-authorized class.

### Q4. Measured stacked geometry — populated cards, 100% zoom

Fixture: the existing 37-identity catalogue (real imported recordings and five real
saved calculations, plus the previously documented seven presentation-only
provenance boundary DTOs). No waveform content or new fabricated chart was added.
Both Light and Dark give identical dimensions below, at viewport height 800px.

The controller measures a **944px** viewport stacking threshold with the current
application rail, grid padding and 280px responsive Configuration width. At 944px
the layout remains three-column; **943px** is the immediately-below stacked test.
This is distinct from the existing 900px toolbar media query. Before/after threshold
and stacking flags are identical; no breakpoint logic was changed.

| Viewport width | Card height before → after | Heading | Controls | Heading-to-list occupied height | Visible list before → after | List scroll range before → after | Workspace client / scroll height before → after |
| ---: | ---: | ---: | ---: | ---: | ---: | ---: | --- |
| 640 | 200 → 400 | 17.39 | 122 | 149.39 | 25 → 225 | 2,225 → 2,025 | 643 / 974 → 643 / 1,174 |
| 720 | 200 → 400 | 17.39 | 122 | 149.39 | 25 → 225 | 2,225 → 2,025 | 641 / 974 → 641 / 1,174 |
| 800 | 200 → 400 | 17.39 | 122 | 149.39 | 25 → 225 | 2,225 → 2,025 | 641 / 974 → 641 / 1,174 |
| 943 | 200 → 400 | 17.39 | 122 | 149.39 | 25 → 225 | 2,225 → 2,025 | 641 / 974 → 641 / 1,174 |

Values are px. Visible-list and scroll measures use integer `clientHeight` /
`scrollHeight`; actual list bounding rectangles are **24.609375 → 224.609375px**.
Heading-to-list includes the established heading margin; card padding/borders
account for the remaining space. The controls' occupied height is unchanged.

The list's `overflow-y` and workspace's `overflow-y` are both `auto`. Actual list
scrolling reaches 2,025px while the workspace remains at scrollTop 0, proving
independence. Actual workspace scrolling reaches 531px at 640px width and 533px
at the other widths; the final Preview card becomes fully reachable. Control
bounding rectangles remain inside the card and above the list. Cards are ordered
without overlap, with both waveform cards exactly 260px. Horizontal document
overflow is **0px** in all eight narrow theme/width cases. Screenshots include
initial, list-scrolled and workspace-scrolled states.

### Q5. Desktop geometry and visual evidence

All four desktop card bounding rectangles, including positions and sizes, match
the actual pre-refinement captures **exactly**, in both themes:

| Viewport | Available / Configuration width | Available / Configuration height | Input height | Preview height | Visible list client height |
| --- | --- | ---: | ---: | ---: | ---: |
| 1280×800 | 260 / 320 | 616.921875 | 303.453125 | 303.46875 | 442 |
| 1440×1000 | 260 / 320 | 816.921875 | 403.453125 | 403.46875 | 642 |

Both desktop cases remain three-column with zero horizontal overflow and 100%
zoom. Existing 2A tests also exercise pointer/keyboard resizing, preference
retention, clamping, fallback and reset. Direct visual inspection included the
640px Dark before/after pair and 943px Light after image; the improvement exposes
actual rows below date/station headings, with the existing compact typography.

Current refinement gallery: `.local-data/slice2bb-uat-evidence/index.html` —
**56 screenshots** (20 before, 36 after), plus per-theme before/after JSON and
`candidate.json`. It contains narrow before/after pairs, independently scrolled
list/workspace images, and paired Recording Details/Layer 1/Layer 2 desktop images.
The original candidate gallery, measurements, report text and fingerprints were
copied before regression writers reused their output paths, under
`.local-data/slice2bb-uat-before/initial-implementation-evidence/`.
The earlier 40-image and eight-path records remain historical, not overwritten
claims about this appended nine-path refinement candidate.

### Q6. Refinement verification and limitations

New `calculated-channels-available-uat.spec.js` exercises both themes with populated
cards, measures every requested width and the 944px boundary, actual scroll
movement, control/child rectangles, unchanged engineering/draft state and every
shared-label consumer. It defaults to testing the current implementation and
does not depend on ignored baseline files on a fresh checkout. The separate local
evidence builder compares the captured before/after geometry exactly.

| Run | Result | Elapsed / evidence |
| --- | --- | --- |
| Actual unchanged baseline capture | 2 passed, no failures/errors/skips | `slice2bb-uat-before.xml` |
| Initial refined geometry/style capture | 2 passed, no failures/errors/skips | `slice2bb-uat-after.xml` |
| Final self-contained geometry/style regression | 2 passed, no failures/errors/skips | `slice2bb-uat-after-final.xml` |
| Relevant browser regressions, seven files | 46 passed, no failures/errors/skips | `slice2bb-uat-regression.xml` |
| Applicable static protection/typography, eleven files | 126 passed, no failures/errors/skips | `slice2bb-uat-static.xml` (18.917s) |

Browser inventory: the ten-test 2B-B navigator suite; both 2A editor/layout files;
IC-01 actual NF-enabled style comparisons; Layer 1 layout and navigator; Recording
Details toolbar checks. These include actual pointer/keyboard resize geometry,
both desktop sizes/themes, catalogue/draft/resource protections, shared style and
electrical glyph checks. Static inventory is recorded in
`.local-data/slice2bb-uat-static-files.json`: Recording Details typography,
workspace/sidebar/reset, recording time/format/metadata, electrical/rich-label
protection and calculated-channel frontend contracts. No prior failing assertion
was relaxed and no existing style expectation required modification for this
refinement. Historical original-candidate failures/reruns above are preserved and
are not counted again. New UAT-stage runs had no test failures.

The final two-test rerun followed moving paired-history comparisons into the
ignored evidence builder so the checked-in test can run without local artifacts;
there was no further production change. `git diff --check`, pending JavaScript
syntax and untracked-file whitespace checks pass. Console NO_COLOR and Git
user-ignore permission warnings remain non-failing environment messages.

The first attempt to start the local helper found the requested port already in
use; existing 31542/31543 endpoints were verified healthy and reused. No owner
runtime was terminated or restarted. Recording Details toolbar tests write two
tracked evidence PNGs; their pre-test bytes were saved and restored after the
run, then verified, keeping unrelated historical evidence out of the change set.
No virtualization, functional charts, engineering or performance policy changes
were made; the earlier measured large-DOM limitations remain applicable.

### Q7. Final file inventory, protection and owner UAT

The complete pending Slice 2B-B inventory is **nine files**, all uncommitted and
unstaged. The original eight in L remain, plus
`browser-tests/calculated-channels-available-uat.spec.js`. Compared with the prior
UAT candidate, only four of these paths changed: `frontend/index.html`,
`frontend/calculated-channels-editor-navigator.css`, the appended report, and the
new UAT test. Other pending implementation/test files retain their earlier bytes.
No backend, shared script, accepted Layer 1 asset, 2A editor/layout code/CSS,
timestamp/provenance/grouping logic, deployment or unrelated page file changed.

The current `slice2bb-uat-evidence/candidate.json` records all nine SHA-256
fingerprints, empty index/unchanged HEAD/backend tree, exact comparison against the
pre-UAT source snapshots (one authoritative font-size replacement and one scoped
minimum-height rule only), unchanged navigator/resize logic, original report text
preserved as a prefix and paired actual geometry checks. No merge/rebase,
integration, commit, push or deployment occurred.

Owner UAT: open <http://127.0.0.1:31543/index.html?ccEditor=foundation>, upload
recordings, choose an operation and Configure. At 640/720/800/943px widths, check
the larger Available Channels card, all controls, independent list scrolling and
workspace scrolling down to Preview. Compare 944px boundary and both normal
desktop dimensions/themes. Compare shared Sort/count/status text against Recording
Details. Search/filter/selection behavior and all three other foundation cards
should retain their accepted behavior. Use the paired gallery for comparison.

Recommendation: **GO for final bounded owner UAT; acceptance remains pending.**
No existing engineering policy changed; only the two owner-approved presentation
amendments apply. No unresolved governance conflict or scope deviation.
**STOP. Do not commence 2B-C or stage/commit, integrate, push or deploy.**

## R. Final owner acceptance and local closure — 2026-12-02

**[OWNER ACCEPTED] SLICE 2B-B OWNER UAT RESULT: PASSED.** The owner accepts the
Available Channels navigator and final responsive/typography refinements described
above. This acceptance supersedes earlier pending-UAT/commit HOLD statements for
2B-B only; it does not approve operand assignment or implementation of 2B-C.
The complete implementation, failure/rerun, verification and refinement history
in A–Q is preserved without rewriting or combining overlapping test runs.

Accepted behavior includes Event Date → Substation → Channels using existing
authoritative trigger interpretation; all original/saved/chained analog identities;
Multiple/Unresolved Sources and Unknown Event Date/Substation; duplicate-recording
discriminators; search, ordinary origin/quantity filters, sorting/counts, group
expansion/collapse and independent catalogue selection; existing editor layout and
resize preferences. The owner accepts the **400px stacked Available Channels
minimum** and the **shared `.ww-rd-sort-label` size of `0.7rem`** (11.2px at the
current root). Desktop card geometry remains unchanged at both accepted dimensions;
the accepted **260px minima for both waveform cards** and 10px gap remain intact.
Operation Configuration retains its existing stacked 200px minimum.

### R1. Exact accepted commit inventory

The dedicated local acceptance commit contains exactly these nine paths:

1. `frontend/index.html`
2. `frontend/calculated-channels-editor-navigator.css`
3. `frontend/calculated-channels-editor-navigator.js`
4. `browser-tests/calculated-channels-available.spec.js`
5. `browser-tests/calculated-channels-available-uat.spec.js`
6. `browser-tests/support/calculated_channels_available.js`
7. `browser-tests/calculated-channels-editor.spec.js`
8. `browser-tests/calculated-channels-editor-layout.spec.js`
9. `docs/project-memory/CALCULATED_CHANNELS_UI_SLICE_2B_B.md`

Commit message:
`feat(calculated-channels): complete Available Channels navigator (Slice 2B-B)`.
The resulting full SHA, committed inventory and clean post-commit status are
reported in the closure handoff and ignored local closure evidence; this document
does not attempt to embed its own not-yet-created commit identity.

### R2. Candidate integrity and engineering protection

Before this acceptance appendix was written, **all nine files matched their
final UAT-refinement SHA-256 fingerprints exactly**, including this report.
Authority: `.local-data/slice2bb-uat-evidence/candidate.json`. The only subsequent
candidate change is this documentation appendix; production and test bytes are
unchanged since the passing refinement verification. No affected behavioral test
rerun is necessary for an acceptance-only documentation append. Final source/test
syntax, whitespace, scope, index and preservation checks are performed before
the dedicated commit; their output is retained under `.local-data/slice2bb-closure/`.

Starting HEAD was the expected `1285d366bf3fe8a59439d4a07433ac97c3257151`, index
empty; fetched `origin/main` remains the pinned engineering baseline
`f120f9bc40c7a2a84b4b21f30df27d97cf61f285`. The backend tree remains
`5a1a23393b4fd1d760c99c3f6e408ec4811ad84a`. Accepted 2A checkpoint
`2ea8a027a737c01bb770acbd6363b2ca1640c5b0`, Layer 1 assets, draft/resize
controllers, catalogue/timestamp/calibration/measurement authorities, backend
mathematics, configuration and deployment files remain unchanged. The explicit
shared typography amendment is the only shared-style change. No concurrent work
is integrated, no virtualization or unrelated optimization is introduced.

Separate historical evidence remains exactly as recorded: the 2B-A 875-test
assessment, original 2B-B focused runs/failures/reruns and 89-case regression with
its targeted assertion rerun, 2,260 static passes/38 skips, and the refinement's
separate 2-test captures/rerun, 46 browser passes and 126 static passes. These
are overlapping inventories, **not one uninterrupted or summed passing suite**.

### R3. Accepted limitations and later dependencies

The measured large-catalogue first-render/restore observation of approximately
**0.6 seconds for 3,037 metadata rows under concurrent test load** remains an
accepted documented performance limitation. Its fixture and measurement
limitations in K/O/verification appendix remain applicable. Closure authorizes
neither virtualization nor unrelated optimization.

Available catalogue identity/selection still establishes no full calculation
eligibility and assigns no operand. Outstanding later-slice work includes an
explicitly approved operand/draft interaction and populated-draft lifecycle;
authoritative cross-recording sample-time validation; absence of a general
read-only contextual validation endpoint; power waveform representation
qualification; RMS/ROCOF acknowledgements; nominal-frequency/dependency staleness;
calibration/measurement-reference authority; existing automatic/manual V-I/set
workflows; and context-only L-L assignment. Accepted 2B-A findings are reused,
not reopened or silently resolved by this acceptance.

Slice 1F-B metadata remains an independent deferred **non-blocking** enhancement.
Cursor A remains separately governed; the consolidated nominal-frequency follow-up
and legacy picker limitations keep their existing status. No engineering policy,
legacy restriction or deployment setting changes.

### R4. Authorization after the checkpoint

After verifying the clean local checkpoint, only focused **read-only 2B-C design
preparation** is authorized: inspect actual selection/draft contracts and assess
the proposed C1 unary/arithmetic, C2 electrical/context workflows and C3 contextual
validation/integrated acceptance boundaries. Interactions, populated-draft policy
and validation strategy remain proposals requiring owner confirmation.

Do not implement operands, populated-draft editing, parameter forms, formulas,
charts, preview or Create. No push, merge, rebase, integration or deployment.
Complete the local acceptance checkpoint and read-only preparation, then
**STOP for owner review**. README/CURRENT_STATE/HANDOFF, applicable DEC-171/214/218,
product/architecture guidance, approved slice records and actual code/tests were
consulted; established engineering policies are preserved with no conflict or
scope deviation.

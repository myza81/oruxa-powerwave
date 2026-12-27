# Line-to-Line Voltage readiness - canonical ChannelRef projection

2026-12-04 (Asia/Kuala_Lumpur). Bounded backend checkpoint; **owner review pending**.
Keep the complete candidate **uncommitted and unstaged**. No C2-C frontend or C3
implementation is included.

## A. Owner authorization

Owner attachment `76e3b72d-cd68-4821-b88e-b456cbc45e9a` authorizes an additive
nullable `channel_ref` in the existing L-L role readiness response, projected from
the existing evaluated domain result. It also approves future C2-C presentation,
selection and evidence-lifecycle decisions, recorded in O and the additive
DEC-115 follow-up. Those frontend decisions are **not implemented here**.

Mandatory repository memory, architecture, DEC-115 and phase-display authorities,
DEC-218, accepted C1/C2-A/C2-B records and the completed C2-C preparation were
consulted proportionately. No numerical/engineering audit is repeated and no
approved engineering policy is reopened.

## B. Accepted starting baseline

| Item | Verified observation |
| --- | --- |
| Worktree | `D:/Programming/oruxa-powerwave/.local-data/calculated-channels-ic01` |
| Branch | `integration/calculated-channels-ic01` |
| HEAD, preserved | `d541dbd07a055bf544e5cbc86e68ce74909f43b5` |
| Parent | `ffb1f2024d90a51d5483cba20fe7bf4e22cbea98` |
| Accepted backend application tree | `1c224fca8d41fc78eaa2d6d185d9bf64e33b3d5a` |
| Pinned engineering target / merge base | `f120f9bc40c7a2a84b4b21f30df27d97cf61f285` |
| Required read-only fetch: origin/main | `91122faf210f73a64fad7c0e5b9cf5b18be20c2f` |
| Branch divergence | 17 ahead / 40 behind |
| Initial working tree and index | Clean |

The exact initial tracked-file SHA-256 inventory and sanitized runtime state are
in `.local-data/ll-readiness-ref-projection-evidence/baseline.json`. No newer-main
or concurrent worktree content is integrated. The earlier C2-B candidate,
typography, acceptance and runtime evidence remain historical and unchanged.

At the final shared-reference check, origin/main had advanced independently to
`930c78243fbb34d6e2840ab2d77bbcc2304fd1ae`; actual divergence is **17 ahead /
44 behind**. The initial fetch observation above is preserved. HEAD and the
accepted engineering target are unchanged; none of that upstream work is integrated.

## C. Existing projection gap

The service's `PhaseRoleReadiness` already contains a canonical `channel_ref`.
`LineToLineRoleReadinessOut` previously exposed only role_key, status, message,
channel_label and unit. Its domain-to-response mapping omitted the ref. Duplicate
recording/channel display names therefore could not establish exact input identity
from this response alone.

A second input-resolution request could retrieve role identities, but would yield
an independent response without a shared revision. The owner instead approves
projecting the existing reference alongside its readiness result. This does not
make that result transactional or indefinitely current.

## D. Existing authoritative domain behavior

`backend/app/services/line_to_line_voltage_service.py` remains unchanged.
`check_line_to_line_readiness()` calls the existing Voltage-only Phasor preflight,
maps its role result and assigns `role.channel_ref = candidate.channel_ref` only
when the existing candidate is present. It can then reject representation without
erasing that identity. Serialization must not repeat this evaluation or infer an
identity from a label, phase position or context membership.

| Existing role status | Actual reference behavior preserved |
| --- | --- |
| ready | Existing candidate supplies its canonical source/calculated ref |
| missing | No candidate; null, including the existing unreadable-channel mapping |
| ambiguous | No arbitrary candidate is chosen; null |
| phase_identity_missing | No resolved phase candidate; null |
| unsupported_representation | An already fetched candidate can retain its ref despite RMS/magnitude, angle or declared L-L refusal |
| needs_configuration | Candidate-dependent: frequency conflict/sampling issues can retain a ref; pre-candidate calibration/provenance, stale-input or read failures can withhold it |

The new DTO does not force a reference onto every blocked role or make reference
availability conditional on `status == ready`. The stale calculated-input fixture
demonstrates an actually withheld identity; the frequency-conflict fixture
demonstrates three supplied identities with all outputs unavailable.

## E. Exact additive DTO and mapping change

Exactly **two lines** are added in the existing production file
`backend/app/schemas/calculated_channel.py`:

```python
# Existing LineToLineRoleReadinessOut
channel_ref: ChannelRefOut | None = None

# Existing LineToLineContextReadinessOut.from_domain role constructor
channel_ref=ChannelRefOut.from_domain(role.channel_ref) if role.channel_ref is not None else None,
```

`ChannelRefOut` already exists in this module; no import, new reference model,
lookup, resolver pass, membership traversal, endpoint or cache is added. The
nullable default preserves construction from the old required DTO fields.
All other schema AST content, including the dedicated creation request and shared
reference model, is identical after removing these two authorized additions.

## F. Canonical original and calculated serialization

The existing `ChannelRefOut.from_domain()` convention is reused exactly. It emits
all four existing reference keys, with inapplicable keys null:

```json
{"kind":"source","source_id":"actual source ID","channel_name":"KPDN1_VR","calculated_channel_id":null}
{"kind":"calculated","source_id":null,"channel_name":null,"calculated_channel_id":"actual calculated ID"}
```

Source/channel names are untouched, including their original underscores; these
are source identities, not newly formatted system electrical symbols. The
response examples are shapes, not fabricated identity evidence. Exact original
and calculated IDs come from the evaluated domain result in the retained JSON.

Actual supported generic reverse-polarity creation over an imported phase Voltage
produces a ready calculated-role reference in a context whose A member is replaced
through the existing context API. No metadata is forged to manufacture readiness.
Actual RMS creation produces an unsupported calculated-role reference; changing
its recording-following nominal-frequency authority through the existing API
makes that saved RMS input stale, where the domain intentionally withholds the ref.

## G. Missing, ambiguous and resolved-but-unready verification

New focused tests cover nullable/backward-compatible schema construction and six
explicitly labelled DTO-only projection fixtures. These isolate mapping behavior
from engineering resolution and do not claim new supported engineering cases.

Eleven separate actual TestClient API scenarios cover:

- Original R/Y/B complete KPDN1, partial KPDN2 and all-unready RMS MCRS contexts.
- Complete ABC from `phasor_smoke_three_phase`.
- Duplicate imported recordings with identical canonical channel/display names but
  distinct source identities, proving identity is not recovered from labels.
- Unknown phase and duplicate-phase ambiguity, with no fabricated candidate refs.
- Ready calculated reverse-polarity input, unsupported calculated RMS input and
  withheld stale calculated input.
- A cross-recording frequency-conflict context with retained role refs but no
  available output; an empty context; and an unrelated workspace returning no data.

Every role in every response is checked against the **same evaluated domain
object captured during that API call**, not a separately resolved substitute.
Exact canonical source/name or calculated ID, status and message are compared.
Partial KPDN2 retains AB availability while All Three is unavailable. Supported
context membership and nominal-frequency APIs create the exceptional fixtures.

## H. Actual before/after API comparisons

Evidence directory: `.local-data/ll-readiness-ref-projection-evidence/`.
`before.json` and `after.json` contain full actual FastAPI/TestClient responses,
OpenAPI, same-evaluation domain refs, counters and state fingerprints. They use
fresh isolated applications with deterministic test UUIDs, so workspace/source /
context/calculated IDs match across baseline and candidate runs. No response is
mocked. The source samples are the existing imported COMTRADE fixtures; only
supported test-workspace setup actions modify contexts or create results.

For **all eleven comparisons**, removing only each role's added `channel_ref`
reproduces the previous response structure and values exactly. Context list order,
role/output keys and values, summary/reasons, source_path and phase_display are
preserved. `api-comparison.json` retains the results. Sample-array byte hashes
also match across the two applications. Within **each** request, before/after
fingerprints prove unchanged source samples, saved definitions and context
membership. Fixture-created timestamps are freshly generated between applications;
saved definitions are not falsely claimed to be a shared persistent store.

Baseline capture initially rejected the test RMS setup because it omitted the
required nominal frequency. The test helper was corrected to supply existing
`nominal_frequency_hz: 50` and `nominal_frequency_basis: recording`; production
validation was not weakened. `before.log` preserves that failure; `before-r2.log`
records successful complete baseline capture. The enhanced capture is `after.log`.
Repeated progress lines in that capture log describe the single eleven-case
comparison, not separate reruns or additional test passes.

## I. Readiness and output protection

Context inventory/order/status, role keys/status/messages/labels/units, per-output
availability/reasons, source_path and phase-display convention/status/symbols/reason
are structurally/value equivalent after stripping only the new fields. The
endpoint still returns incomplete, ambiguous and unsupported contexts rather than
filtering/sorting or choosing a default. Canonical outputs remain AB, BC, CA,
all_three in their established order.

The L-L domain, readiness/creation service, context registry/resolver, Phasor,
phase/reference, unit/blank-unit fallback, timing, calibration/provenance, effective
NF/staleness, CT/VT, PU, native samples, null policy and subtraction authorities are
unchanged. A non-null ref does not affect availability or become a new creation
authority. The dedicated POST still takes context/output/names/null parameters,
re-derives readiness and preserves individual creation, batch semantics, All Three
atomicity and defensive rollback.

## J. API and schema compatibility

The actual OpenAPI documents compare exactly after removing only
`components.schemas.LineToLineRoleReadinessOut.properties.channel_ref` from the
candidate document. The field is nullable, defaults to null and is not required.
It references the existing `ChannelRefOut`; no other component, request schema,
path/method or error contract changes. `openapi-comparison.json` records the field
and successful whole-document comparison.

Existing source/tests were searched for strict role-response consumers. No
pre-existing numerical or exact-key expectation needed adjustment. The existing
legacy UI consumes its prior fields and ignores the new one; its thirteen existing
browser cases pass without frontend modification. The new browser case explicitly
checks the enhanced field on the actual isolated candidate backend and then uses
the existing context selector/partial-output controls. Workspace isolation remains
the existing route/registry boundary; no global or cross-workspace identity lookup
is introduced.

## K. Evaluation counts and response size

Each actual API comparison instruments existing readiness, Phasor preflight,
role resolution and candidate-fetch call paths. Counts match baseline exactly.
The multibay response evaluates three contexts: **3 L-L readiness evaluations,
3 Phasor preflights, 9 role resolutions, 8 candidate fetches**, before and after.
There is no additional analysis, waveform HTTP request, cache or endpoint for
serialization. The two-line source/AST diff independently confirms direct projection.

Actual compact UTF-8 response-content sizes:

| Scenario | Before bytes | After bytes | Increase |
| --- | --- | --- | --- |
| Multibay: complete/partial/unsupported | 4,123 | 5,243 | 1,120 |
| Complete ABC | 835 | 1,252 | 417 |
| Duplicate recordings | 8,245 | 10,485 | 2,240 |
| Ready calculated input | 853 | 1,268 | 415 |
| Unsupported calculated RMS | 1,855 | 2,270 | 415 |
| Withheld stale calculated input | 2,717 | 3,014 | 297 |
| No contexts in unrelated workspace | 2 | 2 | 0 |

All eleven sizes/counters are in `api-comparison.json`. No latency improvement is
claimed or inferred. The architectural benefit is that a future C2-C consumer can
read identity and readiness together without another selected-context identity
request. Current legacy requests/behavior are unchanged.

## L. Focused automated verification

Final non-overlapping runs for this checkpoint:

| Run | Result |
| --- | --- |
| New projection/schema/API tests | 22 passed |
| Existing engineering/API regression contracts | 278 passed |
| Existing frontend static protection | 38 passed |
| Existing legacy L-L browser cases + one actual-field browser test | 14 passed (13 + 1) |

Zero final failures, errors or skips. These runs are separate from earlier C2-B
evidence and are not added to its totals. Exact commands, JUnit inventories and
logs are `focused-command.json`/`focused.xml`, `regression-command.json`/
`regression.xml`, `static-command.json`/`static.xml`, `browser-command.json`/
`browser.xml`, plus their log files. `verification-results.json` records final
per-case inventories. Syntax/AST checks and `git diff --check` pass separately.

The existing backend set covers L-L domain and API readiness/creation/atomicity,
Engineering Context input-resolution domain/service/API, Phasor diagram/preflight
and calibration, phase display, calculated-channel API identity/lifecycle/null
handling, calculated timing and NF staleness/consumer guards. No numerical expected
value is changed. Static checks protect accepted operand/power contracts, shared
typography and notation. Browser coverage includes context selection, readonly
roles, partial/unavailable outputs, custom/default naming, creation/Plot All,
deletion/dependencies and electrical notation.

Two focused tests first failed against the unchanged production DTO as intended:
missing nullable-default field and missing actual API projection (`red.xml`,
`red.log`; 20 other cases deselected in that run). They pass after the two-line
change. The test-fixture RMS setup failure and correction precede that red run
and remain preserved in H. Existing FastAPI/Starlette deprecation, relay regex
FutureWarnings and local test signing-key notices appear in logs; none is a new
engineering failure. No full release suite or new numerical certification is claimed.

## M. Exact modified inventory and fingerprints

The candidate contains exactly six paths:

1. `backend/app/schemas/calculated_channel.py` - sole production file; two additive lines.
2. `backend/tests/ll_readiness_projection_support.py` - isolated imported API scenarios/counters/state hashes.
3. `backend/tests/test_ll_readiness_channel_ref_projection.py` - 22 focused projection/schema/API tests.
4. `browser-tests/ll-readiness-channel-ref.spec.js` - actual candidate field and existing legacy controls.
5. `docs/project-memory/DECISIONS.md` - additive DEC-115 checkpoint/future-design follow-up.
6. `docs/project-memory/LL_READINESS_CHANNEL_REF_PROJECTION.md` - this report.

`candidate.json` records exact final SHA-256 and Git observations; `validation.json`
records final protections. `source-protection.json` contains before/after production
hashes, the full protected-file inventory and AST proof. Removing only the new
field and mapping keyword yields the original schema AST exactly. No existing
test assertion or accepted C1/C2-A/C2-B report was changed.

The **backend application tree legitimately changes**:

- Previous accepted tree: `1c224fca8d41fc78eaa2d6d185d9bf64e33b3d5a`.
- Computed candidate tree: `56e624a9167be1b18a5091d8dda29e87637ec7e0`.

The latter is computed from Git-format recursive tree bytes, tracked modes and
clean-filtered blob IDs, without staging or writing objects. The same computation
first reproduces the accepted HEAD tree. HEAD itself still identifies the old tree
until a separately authorized acceptance commit. Both the tree evidence and
current file-content fingerprints are retained for that next checkpoint.

## N. Numerical, frontend, concurrent and runtime protection

Every other backend application file and every frontend application file matches
the initial inventory. Dedicated creation request/service and existing API router
bytes are unchanged. Shared fonts remain 0.7rem; no layout, assignment, role
highlighting, frontend cache/request handling or Use updated inputs implementation
is introduced. The historical DECISIONS content is preserved exactly around the
additive follow-up. Existing domain/fixture source samples are unchanged.

Relevant concurrent checkout before/after observations are stored in
`concurrent-before.json`, `concurrent-after.json` and `concurrent-comparison.json`.
No concurrent checkout is edited, staged or integrated. Final index remains empty;
HEAD remains the accepted C2-B commit. No push, merge, rebase or deployment.

Owner-runtime identity was checked read-only: PID **1648**, start
2026-12-04 12:36:27 MYT, both 31542/31543, NF/BEN5K enabled. It is not stopped,
restarted or replaced; its workspace endpoints/browser profile are not used.
Loaded owner recordings/calculated results/ephemeral state are not mutated.

TestClient environments execute freshly imported candidate classes. Browser
verification uses a separately started controlled candidate process, PID **9932**
on **31612/31613**, with NF/BEN5K enabled; the new browser test proves the enhanced
field is actually served there. Only that isolated process is stopped afterward;
owned browser test workspaces use the existing cleanup harness. Runtime evidence
is sanitized in `runtime-process.json`, `runtime-listeners.json`,
`runtime-verification.json` and final validation; shutdown tokens are excluded.

The owner process verified earlier predates this DTO edit and ran without
autoreload. The new field was not probed using owner workspace data and is not
claimed loaded there. A
**coordinated refresh will be required before later C2-C owner UAT** after this
enhancement is accepted, with explicit preservation/re-import planning for its
ephemeral data. HTTP health alone does not establish enhanced-DTO readiness.

At the final resumed check (2026-12-04, approximately 22:01 MYT), the health
request was refused. Read-only process/port inspection confirms PID 1648 is no
longer present and neither 31542 nor 31543 has a listener. The retained state file
still names PID 1648; it is not proof of a live process. Earlier successful health
and test-completion checks remain historical evidence. The task did not stop or
restart the owner runtime, and the cause of its later absence is not established.
No recovery/restart is attempted under this checkpoint. Latest observations are
`runtime-final-check.json` and `runtime-final-process-ports.json`; coordinated
runtime restoration is required before any later owner UAT.

## O. Approved future C2-C design - recorded, not implemented

The owner now approves the following future scope; it supersedes the preparation's
unresolved alternatives without changing DEC-115 engineering policy:

- Available Channels remains independent browsing; no manual-role box/+ action.
  Flat readonly phase-voltage rows and compact native context/output dropdowns
  reuse the accepted 0.7rem shared typography and layout policies.
- Initially no applied Engineering Context. All Three is an inspection default;
  the first explicit context selection populates the draft. Retain unavailable
  selected contexts/outputs and prohibit silent initial/fallback substitution.
- Readiness arrival alone does not populate the draft. Unchanged relevant evidence
  preserves intent/refs. Changed evidence retains historical applied refs and
  marks review required; exceptional Use updated inputs explicitly adopts the
  new authoritative evidence. Adoption is no engineering override/acknowledgement.
- The enhanced existing L-L response is the identity/readiness source. Do not add
  a selected-context input-resolution request to recover refs. Session/workspace /
  epoch/timing, freshness and response-race guards are still future work. The
  response is neither transactional nor indefinitely current.

The append-only DEC-115 follow-up records the same approval. None of the frontend
selector, draft, lifecycle, refetch/cache, row, formula, name/null-parameter,
waveform/preview, Create/Edit/Delete or C3 functionality is implemented here.

## P. Limitations and recommendation

**GO for owner review of this bounded additive DTO candidate.** Keep all six files
uncommitted and unstaged until separately authorized acceptance. The same-result
projection closes the identity information gap without changing readiness, but
does not provide a workspace revision or solve future frontend currency/races.
Backend-withheld references remain withheld by design. Verification is bounded
to the stated TestClient/local Chromium cases and existing regression contracts.

C2-C frontend and C3 remain HOLD. Slice 1F-B remains independent, deferred and
non-blocking. Separately governed engineering follow-ups remain preserved. No
upstream integration, owner-runtime refresh, push, merge, rebase or deployment.
**STOP for owner review.**


## Q. Final acceptance and dedicated local closure

2026-12-04 (Asia/Kuala_Lumpur). [DECISION] Owner attachment
`2518fc8b-7db3-49a4-afcd-3b07b0f9b539`, "L-L Readiness ChannelRef Projection
Acceptance Closure": **the bounded additive enhancement is accepted**. No further
implementation correction or visual owner UAT is required for this backend-only
checkpoint. Sections A-P remain an exact byte prefix, including earlier failures,
fixture correction, warnings, response-size and successful verification evidence.

The accepted production change is exactly the two additions in E: nullable
`channel_ref: ChannelRefOut | None = None` and direct mapping of the existing
domain ref with `ChannelRefOut.from_domain()`. Identity remains independent from
readiness, including existing withheld and resolved-but-unready refs. No new
engineering/eligibility/creation authority is introduced.

### Q1. Accepted verification, preserved as historical execution

| Verification stage | Accepted result |
| --- | --- |
| New projection/schema/API | 22 passed |
| Existing engineering/API regressions | 278 passed |
| Existing frontend static protections | 38 passed |
| Browser | 14 passed |

Zero final failures, errors or skips. Eleven actual before/after API comparisons
preserve the prior response exactly after removing only role `channel_ref`.
Whole-document OpenAPI comparison preserves everything after removing only the
intended property. Engineering evaluation counts and all other source/AST content
remain unchanged. Existing syntax/whitespace checks passed; closure rechecks
syntax and `git diff --check` without claiming another behavioral test run.
Expected initial red failures, the RMS fixture setup correction, warnings and
successful reruns remain in L/H and the original logs/XML. No overlapping runs
are combined or described as newly executed.

Actual response sizes in K remain accepted: representative multibay 4,123 to
5,243 bytes (+1,120). No measured latency improvement is claimed.

### Q2. Exact accepted candidate and closure inventory

Before this append, all six paths and SHA-256 values match
`.local-data/ll-readiness-ref-projection-evidence/candidate.json` and associated
`validation.json`. HEAD is `d541dbd07a055bf544e5cbc86e68ce74909f43b5`, branch
`integration/calculated-channels-ic01`, index empty. Only this authorized report
append changes accepted candidate content. The other five files remain
byte-identical to these accepted working-copy fingerprints:

| Accepted pre-closure path | Accepted SHA-256 |
| --- | --- |
| `backend/app/schemas/calculated_channel.py` | `53815ad0c2ab218c375b65f7a30752a78e3962e4b21bd96e5ebb46b7723ea057` |
| `backend/tests/ll_readiness_projection_support.py` | `fcf5d4da4ecfcdb5d0821d1b6e98a1f714cf93a671b2c5d93bb2933768bfcd71` |
| `backend/tests/test_ll_readiness_channel_ref_projection.py` | `723d70169ffb00b17b30b0d581eb8036aafad54f5c3649313ea5603cb029f46d` |
| `browser-tests/ll-readiness-channel-ref.spec.js` | `f64e096b2b877dbb5ded3e017fb23bcec42fb5d27394b067981aaaf21491b123` |
| `docs/project-memory/DECISIONS.md` | `c615438b0f4bef0de008fe48520f576361a921b145b25e848c81f4fbf8edeb22` |
| `docs/project-memory/LL_READINESS_CHANNEL_REF_PROJECTION.md` | `e533044371dc3a62334f74aa556b2c4e9fc451cd5ce80054d7ea5b604c3289ce` |

The report hash above identifies its accepted A-P prefix before this append.
Create exactly one dedicated local commit, with these six paths only:

`feat(api): expose canonical channel refs in line-to-line readiness`

Full resulting commit/parent, exact inventory, accepted hashes, committed content
SHA-256 and Git blob IDs, clean status/index and runtime/concurrent protections
are recorded after commit creation in
`.local-data/ll-readiness-ref-projection-closure/closure.json` and `closure-report.md`.
Git clean-filtered expected blob IDs are checked before commit. Raw Windows
working-copy fingerprints and canonical Git text fingerprints are reported
separately where normal line-ending normalization makes their bytes differ.

### Q3. New accepted backend baseline and engineering protection

Previous backend application tree:
`1c224fca8d41fc78eaa2d6d185d9bf64e33b3d5a`.
Expected enhanced tree, verified against the staged and committed Git tree:
**`56e624a9167be1b18a5091d8dda29e87637ec7e0`**.
This is the new accepted C2-C backend baseline, not a claim that the entire
backend tree stayed unchanged across this enhancement.

Every other backend application file and every frontend application file remains
protected against the initial inventory. Domain math, resolver/readiness policy,
routes and dedicated creation request/service, phases, representation, units,
timing, calibration/provenance, effective NF/staleness, null handling and atomic
All Three behavior are preserved. No production correction beyond the accepted
candidate, no owner data mutation and no concurrent checkout edit is performed.

### Q4. Approved future frontend design and runtime boundary

All four approved future C2-C design decisions remain binding and unimplemented:

1. Use the enhanced single readiness response for both readiness and canonical
   refs; no second selected-context identity-recovery request.
2. Explicit context selection; All Three inspection default only; retain
   unavailable context/output and prohibit silent substitution.
3. Preserve historical applied refs on changed relevant evidence; exceptional
   Use updated inputs explicitly adopts the updated snapshot without an override.
4. Independent Available Channels browsing, flat readonly voltage rows and compact
   native context/output dropdowns. Accepted 0.7rem typography and layout retained.

Closure read-only process/port inspection confirms PID 1648 absent and no listeners
on 31542/31543. The retained state file is historical, not proof of a process;
the cause of the earlier disappearance remains unestablished. No restart or
ephemeral-data recovery is attempted. Runtime restoration is unnecessary for
this local commit and must be coordinated later before C2-C owner UAT, including
appropriate re-import/recovery planning and verification of the accepted DTO.
Previously loaded workspace recoverability is not claimed without evidence.

Read-only fetch at closure observed origin/main
`930c78243fbb34d6e2840ab2d77bbcc2304fd1ae`, 17 ahead / 44 behind before commit.
Actual post-commit divergence is recorded in the closure evidence. No upstream
integration occurs; the proposed checkpoint remains after C2-C and before C3.
Relevant concurrent HEAD/branch/status/tracked-diff observations are retained
before/after; independent changes, if any, are distinguished from task mutations.

Only this local acceptance closure is authorized. **Do not commence C2-C frontend
or C3; both remain HOLD pending separate implementation authorization.** Slice
1F-B remains independent, deferred and non-blocking. All separately governed
engineering follow-ups remain preserved. No runtime restart, push, merge,
rebase, newer-main integration or deployment. **STOP after local closure.**

Governance: mandatory project memory, architecture, DEC-115 and its approved
follow-up, notation/phase-display authorities and DEC-218 were consulted
proportionately; approved engineering policy is preserved, not reopened.

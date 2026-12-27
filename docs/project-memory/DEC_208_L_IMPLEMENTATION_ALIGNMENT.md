# DEC-208-L implementation alignment checkpoint

2026-12-04 (Asia/Kuala_Lumpur). Local candidate, **uncommitted and unstaged,
pending owner review**. C2-B/C2-C/C3 implementation remains HOLD.

## A. Owner authorization

Owner attachment `4520dd93-c472-4cad-8a94-198fe9a6a755` authorizes only the
shared-resolver correction implementing the already-approved minimum of two
automatic V-I pairs before incomplete three-phase set reporting. This changes
incomplete-set discovery eligibility, not engineering policy or power mathematics.

The owner also approved future C2-B design: three flat pair groups, each containing
individual Voltage/Current role rows; no editable reference/pairing acknowledgements
during assignment; discovery-supplied reference requirements read-only, with later
acknowledgements separately governed. Those designs are **recorded, not implemented**.
The append-only follow-up under DEC-208 records both scope distinctions.

## B. Actual starting baseline

Worktree `<repo>/.local-data/calculated-channels-ic01`,
branch `integration/calculated-channels-ic01`, expected/actual HEAD
`95bf99a192b91a819470205760998b7cc465fd4e`; parent
`1e33ff0d5b3cd72d01e4fc58e1b1d8e3c6cecbfe`. Starting worktree and index clean.
Pinned engineering target remains `f120f9bc40c7a2a84b4b21f30df27d97cf61f285`.
Verified origin `https://github.com/myza81/oruxa-powerwave.git`; mandatory read-only
fetch observed `origin/main=eef2df273b4ce548fa4fae44ff6bb15aad422d5d`, 15 ahead /
32 behind. No newer-main integration, reset, stash or concurrent checkout edits.

Reused `.local-data/slice2bc2b-preparation/assessment.md` A/C/C1/L and accepted
C2-A report. Consulted README/CURRENT_STATE/DECISIONS/HANDOFF, proportionate
architecture/governance, DEC-208 and its applicable D-Q decisions, and actual
resolver/DTO/router/tests. No desktop migration comparison or numerical audit.
Initial hashes of 1,712 tracked files and read-only concurrent snapshots are in
`.local-data/dec208l-alignment-evidence/baseline.json` and `concurrent-before.json`.

## C. Existing approved requirement

DEC-208-L (2026-11-01) requires **at least two automatically resolved V-I pairs in
the existing context/source group** before an incomplete three-phase group is
reported. A lone qualifying pair stays in single-phase `automatic_pairs`.
Candidates, raw channels and unrelated groups do not contribute to this minimum.
Meeting the minimum does not bypass convention, identity, missing-phase or
complete-set rules. The decision text and approved threshold are unchanged.

## D. Source-backed discrepancy

At accepted HEAD, `backend/app/domain/vi_pair_resolution.py:446` called
`find_vi_pairs`, grouped automatic pairs by `(context_hint, source_id)`, attempted
complete extraction, then immediately extracted incomplete groups. No minimum-two
gate existed. One R/A pair generated a missing-phase incomplete entry; a lone B
pair generated an ambiguous-convention entry. Both also remained valid single-
phase pairs. This was an implementation/test-contract defect, not a policy conflict.

`backend/tests/test_three_phase_vi_sets.py` explicitly expected these outcomes in
T07/T09 and used single-pair groups in T17's ordering fixture. Actual before-fix
COMTRADE imports through TestClient reproduced the discrepancy. Two updated
lone-pair expectations were run before production modification: **2 expected
failures**, proving the missing gate (`red.log`, `red.xml`).

## E. Root cause

Incomplete extraction was unconditional for any non-complete group produced by
the automatic-pair grouping loop. The existing `len(group_pairs) >= 3` complete
attempt was not an incomplete eligibility threshold. Counting raw V/I metadata,
candidate alternatives or all automatic pairs across the workspace would apply
the wrong authority. No second grouping/detection algorithm is needed.

## F. Exact correction

After existing complete extraction and its early continuation, immediately before
incomplete convention/missing-phase extraction, add:

```python
if len(group_pairs) < 2:
    continue
```

The surrounding comment cites DEC-208-L and preservation of single-phase results.
This is **six added production lines**, including comment/spacing, in the one
shared resolver. It counts only the already-resolved automatic pairs in that
existing source/context group. The original `single_phase_pairs` result remains
untouched. Complete extraction, grouping, sorting, IDs and every other helper are
unchanged. AST comparison confirms the whole function is otherwise identical
after removing this single guard; all other functions in the module match.

No API route/schema, frontend filter, phase extraction, classification, numerical
function, service authority or data mutation was added or modified.

## G. Actual before/after metadata discovery

Evidence uses existing `_comtrade_bytes`/upload helpers, real in-process app,
source registry and `GET /vi-pairs`. Fourteen controlled cases share the **same
source IDs/registry** within each comparison. The accepted resolver is loaded
only inside the evidence process for the before request; the candidate handles
the after request. Neither owner services nor owner workspace data are used.

| Fixture/grouping | Auto / candidates after | Complete before -> after | Incomplete before -> after |
| --- | ---: | ---: | ---: |
| Empty | 0 / 0 | 0 -> 0 | 0 -> 0 |
| Candidates only | 0 / 1 | 0 -> 0 | 0 -> 0 |
| One R pair | 1 / 0 | 0 -> 0 | 1 -> 0 |
| One ambiguous B pair | 1 / 0 | 0 -> 0 | 1 -> 0 |
| Two R/Y pairs, same group | 2 / 0 | 0 -> 0 | 1 -> 1 |
| Complete RYB / ABC / L123 (three separate cases) | 3 / 0 each | 1 -> 1 each | 0 -> 0 |
| Two pairs, different sources | 2 / 0 | 0 -> 0 | 2 -> 0 |
| Two pairs, different contexts | 2 / 0 | 0 -> 0 | 2 -> 0 |
| One R pair plus unresolved Y alternatives | 1 / 1 | 0 -> 0 | 1 -> 0 |
| Two R/B pairs plus unresolved Y alternatives | 2 / 1 | 0 -> 0 | 1 -> 1 |
| Two mixed-convention R/A pairs | 2 / 0 | 0 -> 0 | 1 -> 1 ambiguous |
| Three mixed-convention R/Y/A pairs | 3 / 0 | 0 -> 0 | 1 -> 1 ambiguous |

Every unaffected JSON portion compares **exactly**: single-phase automatic pairs
and their IDs/refs/evidence, candidate alternatives/reasons, input count and all
complete-set objects/IDs/membership/reference evidence/confirmation requirements.
Every qualifying incomplete object also compares exactly, including actual missing
reasons/convention. The only removed objects have fewer than two present automatic
pairs. Schema key sets and saved-definition snapshots remain unchanged.

Full JSON, before source copies and executable probe are preserved in
`before-api.json`, `after-api.json`, `discovery-summary.json`, `before/` and
`discovery_evidence.py` under the evidence directory. No synthetic incomplete IDs,
partial assignment, candidate-first selection or slot-index mapping is introduced.

## H. Preserved contracts

Single-phase discovery is unchanged, including lone pairs and candidates. Missing
from incomplete reporting does not make a pair invalid or remove Manual access.
The browser regression imports a real lone A pair: it remains in automatic pairs,
there is no incomplete notice, and all six legacy Manual selectors remain usable.

Complete sets retain same-source/context boundaries, supported conventions and
canonical RYB/ABC/L123 order, phase pairing, stable ID generation, membership,
voltage-reference detection/evidence and confirmation-required flags. Two pairs
remain eligible for existing incomplete handling, not automatically complete;
three mixed pairs remain ambiguous under the original rules.

Schemas and endpoint contract, hard engineering requirements and acknowledgement
semantics are unchanged. Accepted C2-A frontend application files are byte-identical.
The isolated three-phase editor remains a foundation surface; no C2-B functionality.

## I. Changed test expectations and rationale

Only the existing threshold-conflicting expectations/fixtures were adjusted:

1. T07 lone ABC case now expects zero incomplete entries and exact preservation
   of the single-phase result. The old expectation contradicted DEC-208-L.
2. T07 missing-phase detail case now supplies two ABC pairs and expects the actual
   missing C/not_found, retaining reason coverage with an eligible group.
3. T09 lone B ambiguity no longer bypasses the count minimum; its B automatic pair
   is explicitly retained. Existing multi-pair mixed-convention tests remain intact.
4. T17 ordering adds Y automatic pairs to each of the two independent groups so
   both qualify; its sorted-group assertions stay unchanged.

Added eight domain cases for zero/candidates/raw-channel count, different source/
context groups, one plus candidates and qualifying mixed conventions; eleven
imported API cases checking unchanged response shape, stable repeated results,
missing reasons, ordering and reference evidence; one real legacy browser case
for lone-pair suppression plus preserved Manual access. No numerical expectations
or unrelated tests were weakened.

## J. Automated verification and earlier runs

Final results below are separate, non-overlapping runs:

| Run | Passed | Failures | Errors | Skips | XML elapsed |
| --- | ---: | ---: | ---: | ---: | ---: |
| `domain-api-r2` | 166 | 0 | 0 | 0 | 76.297s |
| `power-regression-r2` | 304 | 0 | 0 | 0 | 19.683s |
| `browser-r2` | 28 | 0 | 0 | 0 | 224.972626s runner; 119.406s cases |

Backend suite inventory: V-I resolution **34**, three-phase V-I sets **40**,
VI discovery API **43**, three-phase power API **49**; single-phase calculated
power **40**, power domain **94**, three-phase domain **40**, three-phase service
**43**, nominal-frequency power **62**, power calibration provenance **25**.
This is **470 backend passes**, plus **28 browser passes**; overlapping failed/
diagnostic runs are not added to successful totals.

Browser inventory: all **10** accepted C2-A assignment cases (three identities,
real automatic and ambiguous discovery, four candidate-resolution projections,
loading/empty/failure Manual fallback), plus **18** selected legacy cases. These
cover complete picker/locked summary/Change/Cancel, Manual controls/grouping/
confirmation behavior, input/set invalidation, lone-pair notice suppression,
retained two-pair incomplete notice/missing phase/Manual access, L123 reference
requirement and source-removal reset. Exact case names are in `results.json`/XML.

Earlier evidence is preserved, not overwritten:

- Expected before-fix red run: 0 passed, 2 assertion failures, no errors/skips.
- Initial domain/API run: 74 passed, 0 failures, **92 fixture setup errors**.
- One-case diagnostic: 0 passed, **1 setup error**; pytest could not enumerate
  `<user-home>/AppData/Local/Temp/pytest-of-<user>` (WinError 5).
- Initial power regression: 300 passed, 0 failures, **4 setup errors**, same cause.
  Correction was separate fresh workspace-local `--basetemp` paths, not app/test
  assertion changes. Both full reruns then passed as above.
- Initial browser harness: 28 selected, 0 pass markers, **15 failure markers**
  (including the final interrupted case), remainder uncompleted; aborted, no final
  JUnit. Its temporary backend lacked CORS permission for frontend port 31563.
  Actual OPTIONS returned 400 and upload snapshots show backend unreachable.
  Corrected only process environment to `CORS_ORIGINS=http://127.0.0.1:31565`
  with fresh backend/frontend ports 31564/31565; OPTIONS then returned 200 with
  the matching allow-origin, and all 28 cases passed. Assertions were unchanged.

Temporary servers used the candidate in a fresh process, so an old in-memory
owner backend could not mask the change. Windows teardown needed explicit cleanup
of only the identified test-server descendants after all assertions passed. The
failed run and its descendants were separately retired. Process snapshots/results
are preserved; passing runner exited **0** and wrote its XML. Owner services on
31542/31543 were not restarted or stopped. No harness configuration file changed.

Exact commands, argv/cwd/environment, syntax and final protection results follow
below; full raw logs/XML remain in `.local-data/dec208l-alignment-evidence/`.


### Exact verification commands

Executed in this worktree with the existing repository virtual environment.
The following PowerShell rendering preserves each final run's actual argv/cwd;
JSON beside the logs also records the full environment.

`domain-api`:

```powershell
Set-Location -LiteralPath '<repo>\.local-data\calculated-channels-ic01\backend'
& '<repo>\.local-data\calculated-channels-ic01\backend\.venv\Scripts\python.exe' '-m' 'pytest' 'tests/test_vi_pair_resolution.py' 'tests/test_three_phase_vi_sets.py' 'tests/test_vi_pairs_api.py' 'tests/test_three_phase_power_api.py' '-q' '--basetemp=<repo>\.local-data\calculated-channels-ic01\.local-data\dec208l-alignment-evidence\tmp-domain-r2' '--junitxml=<repo>\.local-data\calculated-channels-ic01\.local-data\dec208l-alignment-evidence\domain-api-r2.xml'
```

`power-regression`:

```powershell
Set-Location -LiteralPath '<repo>\.local-data\calculated-channels-ic01\backend'
& '<repo>\.local-data\calculated-channels-ic01\backend\.venv\Scripts\python.exe' '-m' 'pytest' 'tests/test_calculated_channel_power.py' 'tests/test_power_calculation_domain.py' 'tests/test_three_phase_power_domain.py' 'tests/test_three_phase_power_service.py' 'tests/test_nf3f_power_channels.py' 'tests/test_power_provenance.py' '-q' '--basetemp=<repo>\.local-data\calculated-channels-ic01\.local-data\dec208l-alignment-evidence\tmp-power-r2' '--junitxml=<repo>\.local-data\calculated-channels-ic01\.local-data\dec208l-alignment-evidence\power-regression-r2.xml'
```

`browser-r2`:

```powershell
Set-Location -LiteralPath '<repo>\.local-data\calculated-channels-ic01\browser-tests'
$env:PW_BACKEND_PORT = '31564'
$env:PW_FRONTEND_PORT = '31565'
$env:PW_PYTHON = '<repo>\.local-data\calculated-channels-ic01\backend\.venv\Scripts\python.exe'
$env:PW_STORAGE_PATH = '<repo>\.local-data\calculated-channels-ic01\.local-data\dec208l-alignment-evidence\browser-storage-r2'
$env:PLAYWRIGHT_JUNIT_OUTPUT_FILE = '<repo>\.local-data\calculated-channels-ic01\.local-data\dec208l-alignment-evidence\browser-r2.xml'
$env:CORS_ORIGINS = 'http://127.0.0.1:31565'
& 'node' 'node_modules/@playwright/test/cli.js' 'test' 'calculated-channels-power-assignment.spec.js' 'three-phase-power.spec.js' '--grep' 'calculated-channels-power-assignment|complete set is listed|locked summary with three|locked summary has a Change|set picker Cancel|selecting __manual__|manual voltage dropdowns|manual current dropdowns|both confirmation|changing a manual input|switching set selection|incomplete set notice|incomplete fixture|lone automatic pair|VL1/VL2/VL3 set: voltage-reference|removing recording source' '--reporter=list,junit' '--output=../.local-data/dec208l-alignment-evidence/browser-r2-results'
```

Metadata probes (cwd is the worktree root; isolated TestClient storage):

```powershell
backend\.venv\Scripts\python.exe .local-data/dec208l-alignment-evidence/discovery_evidence.py before-api.json
backend\.venv\Scripts\python.exe .local-data/dec208l-alignment-evidence/discovery_evidence.py after-api.json
```

The first probe was executed before the production guard was introduced. The
second retains the accepted resolver in an isolated evidence module for exact
before/after comparison within one imported-source registry. Planned red command:

```powershell
backend\.venv\Scripts\python.exe -m pytest backend/tests/test_three_phase_vi_sets.py -k "abc_one_of_three_stays_single_phase or b_only_pair_stays_single_phase" -q --junitxml=.local-data/dec208l-alignment-evidence/red.xml
```

Earlier backend commands used the same suites without `--basetemp` and their
original XML filenames. Initial browser argv matched the final selection but used
ports 31562/31563, no CORS_ORIGINS, and the original browser output/XML names.
Both original and corrected command records/logs remain available. Syntax checks:
AST parsing of all three changed Python files and
`node --check browser-tests/three-phase-power.spec.js`. `git diff --check` passes;
index empty. Existing warnings are deprecation/fixture warnings, not added failures.

## K. Exact modified-file inventory

1. `backend/app/domain/vi_pair_resolution.py` - the minimum-two guard only.
2. `backend/tests/test_three_phase_vi_sets.py` - threshold expectations/fixtures,
   preservation and group-boundary coverage.
3. `backend/tests/test_three_phase_power_api.py` - eleven real-import API cases.
4. `browser-tests/three-phase-power.spec.js` - one real-import lone-pair UI case.
5. `docs/project-memory/DECISIONS.md` - append-only alignment/future-design follow-up.
6. `docs/project-memory/DEC_208_L_IMPLEMENTATION_ALIGNMENT.md` - this report.

Ignored logs/scripts/fixtures/hashes are evidence only. No other tracked path,
frontend application asset, API schema, numerical module or concurrent checkout
is part of this candidate. Git index remains empty; no commit has been created.

## L. Engineering and concurrent-worktree protection

Initial/final content hashes cover all tracked files. Only the six paths in K
differ. In the resolver, `_sort_key`, `find_vi_pairs`, `_make_set_id`,
`_infer_convention`, `_build_missing_phases` and `_incomplete_reason_code` have
identical ASTs. Removing the single added guard from the candidate function gives
the original `find_three_phase_vi_sets` AST exactly.

No changes to single-/three-phase power mathematics, phasors, CT/VT/PU, effective
NF, time compatibility, phase identity/extraction, voltage-reference classification,
calibration, staleness, representation qualification or creation authority. API
schemas/router and service tree are unchanged. Accepted C2-A frontend source and
its guardrails are unchanged; tests use isolated fixtures/workspaces only.
Discovery evidence verifies saved definitions unchanged. No owner samples or saved
definitions were modified by this correction.

Read-only snapshots cover root VLT and relevant BEN5K/HCG/RMS/cosmetic/timestamp/
original calculated-channel worktrees. Final comparisons and exact candidate
fingerprints are in the evidence manifest. No newer main or concurrent engineering
work was integrated. This task did not switch branches, stage, commit, push,
merge, rebase or deploy.

Six concurrent snapshots stayed unchanged. During this task the HCG checkout
independently moved from `docs/hcg-s1-deployment-record-20261203` at `f329ac5...`
to `feature/hcg-s1-rd-label-simplify` at `eef2df2...`, with thirteen pending paths
in the captured final observation. This is active concurrent work, not accepted
or incorporated engineering evidence. All accesses here were read-only; nothing
was copied, checked out, staged or edited in that checkout. The calculated-channel
worktree's starting-file fingerprint audit still finds only the authorized five
tracked changes plus this new report. Raw before/after snapshots preserve the
actual delta rather than claiming every concurrent checkout stayed static.

## M. Limitations and acceptance recommendation

**GO for owner review of this bounded correction only.** The approved threshold is
implemented in its shared authority; single-phase and complete discovery contracts
are protected by focused evidence. This does not establish full power calculation
correctness or replace independent engineering verification. No new waveform-
representation qualification or general contextual validation was implemented.

The legacy UI naturally receives fewer lone-pair incomplete notices; this is the
explicitly authorized consequence. The existing owner backend was not reloaded;
verification used fresh isolated candidate servers and the reproducible TestClient
probe. Inspecting an already-running owner server requires its normal reload;
this report does not claim it has loaded the new resolver.

Future C2-B pair-group design and acknowledgement deferral are approved but remain
unimplemented. C2-B/C2-C/C3 remain HOLD. Existing 200px Configuration minimum and
other accepted sizing/layout policies remain. Slice 1F-B stays independently deferred
and non-blocking; all other engineering follow-ups retain separate governance.

Governance: mandatory/relevant authorities and latest owner authorization consulted;
approved DEC-208-L policy and numerical engineering decisions preserved; no policy
conflict, new authority or unapproved implementation. Changes remain **uncommitted
and unstaged** pending separate acceptance/commit authorization. **STOP for owner review.**


## N. Owner acceptance and local closure - 2026-12-04

[DECISION] Owner instruction "DEC-208-L Acceptance Closure" accepts this bounded
correction on the submitted implementation and automated evidence. No further
implementation correction is required. This section records local closure only;
A-M, initial red tests, environment failures/corrections/reruns and limitations
are preserved verbatim. The approved minimum-two threshold and engineering policy
are unchanged. Lone automatic pairs stay available for single-phase discovery.

### N1. Accepted evidence, not a new test execution

Final non-overlapping results: domain/API **166 passed**, power regressions
**304 passed**, total backend **470 passed**; browser **28 passed**. All final
runs have **zero failures, errors or skips**. Fourteen controlled before/after
imported API comparisons preserve unaffected discovery portions exactly, including
pair/set IDs, candidates, canonical membership and reference evidence. Syntax and
`git diff --check` pass. No saved-definition or owner-data mutation from the
correction. Original red tests, temp-directory permission errors, CORS harness
failure, scoped cleanup and successful reruns remain recorded in J and raw logs.

Closure rechecked accepted content fingerprints, prior XML/JSON evidence and Git
protection. It did **not** rerun those tests or present accepted results as newly
executed. Original evidence in `.local-data/dec208l-alignment-evidence/` is unchanged;
closure-specific copies/records are in `.local-data/dec208l-closure/`.

### N2. Exact accepted inventory and fingerprints

Verified worktree `<repo>/.local-data/calculated-channels-ic01`,
branch `integration/calculated-channels-ic01`, parent HEAD
`95bf99a192b91a819470205760998b7cc465fd4e`. Starting index empty; exactly six pending
paths matched the owner inventory and every final candidate SHA-256. The following
are accepted **pre-closure content** hashes, including this report before N:

| Accepted path | SHA-256 before closure |
| --- | --- |
| `backend/app/domain/vi_pair_resolution.py` | `963106a3d3ac898b12e83644d250434379f4ac09ad8599531207701f254a5617` |
| `backend/tests/test_three_phase_power_api.py` | `a63835ef2b775ae8ad583a3553c61a7557950d4071cdf14648781e6932cbac9e` |
| `backend/tests/test_three_phase_vi_sets.py` | `4c0f88676dd540873b054412617e22a41ac9b15c3f44346fa031bd1fec98a91f` |
| `browser-tests/three-phase-power.spec.js` | `d48594a937352a62d4ead903dd43c080cb4e3f3faeaa14e6553e83b057bb9c00` |
| `docs/project-memory/DECISIONS.md` | `cf590bd2e331ad9f86773eee7c5730bbff4dcdf02c7e8ebe0fd847b640513b71` |
| `docs/project-memory/DEC_208_L_IMPLEMENTATION_ALIGNMENT.md` | `4e028c4cf64ff5cf6c081706fdef9f8778c375f4e80997a81fd64c9e6b901935` |

Only this report receives the authorized closure append. The other **five** files
remain byte-identical to accepted fingerprints. Exactly these six paths are in
the dedicated local acceptance commit:

`fix(discovery): align incomplete three-phase sets with DEC-208-L`

Full resulting commit SHA/parent, post-commit working tree/index, committed blob
IDs and content fingerprints are recorded in `.local-data/dec208l-closure/closure.json`
and the closure handoff after the commit exists. No additional file is included.

### N3. New local C2-B engineering baseline

The backend application tree **legitimately changes**, because the accepted shared
resolver is in `backend/app`. Previous tree:
`f5be4d91644c8a706ae43303fc1a76c9363ea5a7`.
New accepted backend application tree:
**`1c224fca8d41fc78eaa2d6d185d9bf64e33b3d5a`**.
Accepted resolver Git blob: `2845f0518f8718abd9c50c4b360deab109920062`.
This new tree is the local baseline for later authorized C2-B. It is calculated
from the accepted Git objects and verified against the resulting commit.

Only incomplete-reporting eligibility changed. The original function is otherwise
AST-identical after removing the one guard; single-phase resolution, complete-set
rules/IDs, schema/router, all service authority and numerical files remain protected.
Frontend application source and accepted C2-A behavior are unchanged. No new
engineering policy, API or power calculation is introduced by this acceptance.

Mandatory read-only fetch observed `origin/main=eef2df273b4ce548fa4fae44ff6bb15aad422d5d`:
15 ahead / 32 behind before this local commit, 16 ahead / 32 behind afterward
(verified in the final closure record). No newer main or concurrent work is
integrated. Concurrent-worktree snapshots are read-only, with any independent
activity recorded rather than altered.

### N4. Actual owner runtime and later UAT requirement

Read-only runtime checks: backend `http://127.0.0.1:31542/health` returns **200**,
status ok, development, version/git_sha local. Frontend 31543 returns **200** and
its index content matches this worktree. Both listeners belong to **PID 23544**,
started **2026-12-02 09:41:54.688 +08:00**, under the existing controlled launcher:

`browser-tests/support/ic01_runtime.py serve --backend-port 31542 --frontend-port 31543 --nf-enabled --ben5k-enabled`

That process predates the resolver correction; its launcher does not enable
Uvicorn auto-reload. Health's local build label is not loaded-code provenance.
**The existing backend has not been verified to load the corrected resolver.**
Do not use frontend file freshness as backend verification. No runtime was stopped,
started or restarted during this closure. Sanitized HTTP/process/state observations
are in `runtime.json`, `runtime-http.json` and `runtime-processes.json`.

Before subsequent separately authorized C2-B owner UAT, coordinate the controlled
runtime refresh using the existing launcher's `stop` then `start` actions on
31542/31543, retaining the explicit `--nf-enabled --ben5k-enabled` local flags.
Its workspace registry is ephemeral, so coordinate the timing with the owner;
this is **not** authorization to restart it now. Verify the expected worktree and
new PID/start time/ports/config, then verify actual discovery behavior with a
controlled temporary fixture: one automatic pair remains with no incomplete set,
two same-group pairs retain the incomplete set. Only then claim the owner backend
serves this accepted resolver for C2-B UAT. No new runtime control/API is introduced.

### N5. Future design, governance and stop

Approved future C2-B remains **three flat pair groups**, with separate Voltage and
Current role rows. Editable voltage-reference/phase-pairing acknowledgements remain
deferred to separately authorized validation/parameters; applicable discovery-
supplied reference requirements are read-only. No C2-B implementation was begun.
C2-B/C2-C/C3 remain HOLD pending separate implementation authorization. Accepted
card sizing, C1/C2-A, all engineering protections, independently deferred/non-blocking
Slice 1F-B and other separately governed follow-ups remain intact.

Applicable mandatory memory, DEC-208/218 and the latest owner acceptance were
consulted; existing policy and mathematics are preserved. Exactly one local
acceptance commit; no push, merge, rebase, newer-main integration, concurrent-worktree
edit or deployment. **Checkpoint closed locally; STOP.**

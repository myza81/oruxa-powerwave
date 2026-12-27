# Calculated Channels - IC-02 Layer 2 dependency readiness

Date: 2026-12-01. Owner authorizes read-only dependency assessment, a documentation-only local checkpoint, and conditional Slice 2A foundation implementation. No engineering integration authorized.

## Decision

**GO WITH CONDITIONS for Slice 2A; no additional engineering integration required.** The accepted Layer 1/pinned engineering baseline supports an isolated empty fixed-operation frontend workspace. Conditions concern later 2B/2C eligibility/parameters and 2E preview/rendering; they do not compromise the 2A identity/launch/navigation/draft contracts. Proceed under the current conditional authorization. No branch is merged merely because it exists.

## Accepted closure and repository

Final Layer 1 owner UAT PASSED; mandatory scope COMPLETE. Formal rollback checkpoint: **`a1a3aa3960596620090615d6ef3b096440639473`** (`test(calculated-channels): complete Layer 1 integrated acceptance (Slice 1F-C)`). Committed exactly:

- `browser-tests/calculated-channels-integrated.spec.js`
- `browser-tests/calculated-channels-waveform.spec.js`
- `docs/project-memory/CALCULATED_CHANNELS_UI_SLICE_1F_C.md`

All three final UAT fingerprints matched before adding acceptance. Full frontend/backend stayed identical to accepted 1F-A; historical segmented 220 browser / 2,260 static passes / 38 platform skips, failures/corrections/reruns, resource observations and limitations are preserved. Whitespace/scope checks passed; working tree was clean after closure. Full release qualification remains separate.

Branch/worktree: `integration/calculated-channels-ic01`, `<repo>\.local-data\calculated-channels-ic01`. Read-only fetch confirms **origin/main = pinned engineering baseline `f120f9bc40c7a2a84b4b21f30df27d97cf61f285`**; no remote-main engineering commits since IC-01. Accepted Layer 1 is nine ahead/zero behind origin/main. Earlier accepted 1F-A `9972e8fda49c75ec137746b3c3b67ac4ebd20cdf`, 1E `6170a9d6f7d8863a9af130e0ca1119a3ee0096cd`, 1D `eeb765b3b9784b6229b484ef267441894b4526eb`, 1C `cde88a6646fe7a4e6508a23eb7e1dd664dbc2f92`, IC-01 `76d94d75093ed05393cacbffdbbab35d741c5451` preserved.

Source review: project-memory README/current state/handoff, DEC-214/217/218/219 and owner amendments, architecture/product direction already governing this line; accepted 1A-1F-C/IC-01 records; owner master plan/mockup (opened in browser); operation/bridge/catalogue/draft-related source, calculation schemas/API routes and regression contracts. Slice 0 had no separately committed assessment file in this line; its baseline and findings are recorded by accepted 1A and subsequent reports. No missing historical chat conclusion is invented. Master mockup Original Waveforms/earlier styling are superseded by later owner Layer 1 and Recording Details authority; mockup is placement/interaction reference only.

## Concurrency and acceptance evidence

Read-only worktree/ref inspection (raw path inventory in ignored `ic02-evidence/workstreams.json`):

| Workstream | Observed HEAD | Status / acceptance evidence |
|---|---|---|
| rms-r0 | `9f45913c9ed1c3d8033ee2f7b2024a9605142fc7` | Clean; already behind pinned main (113/0). No new dependency. |
| rms-r1 | `b79762ca26f983fa8fa0f827d79734868de20af7` | Clean; two local commits beyond pinned main. R3 committed report explicitly records owner acceptance of R1 functional dbf49d5/documentation b79762c with qualifications; unpublished, not integrated here. |
| rms-r2 | `7e9bc19e58d631f7ae3e9c310a0323b3e429de5b` | Four committed RMS R1/R3 commits beyond main plus 17 dirty paths. R2 working changes include source/calculated waveform, cursor/peak/annotation/display-representation contracts. Unpublished/uncommitted implementation and acceptance unverified; not used. |
| rms-r3 | `7e9bc19e58d631f7ae3e9c310a0323b3e429de5b` | Clean; four commits beyond main. R3 report says implemented/verified locally, stopped for owner review, not pushed/merged/deployed. Its own final owner acceptance is unverified. |
| nf-ui-refine | `5f335291a8f324ad719e7d82f05d0a10b40d1fc3` | Clean and already ancestor of pinned main (1/0). Current canonical records retain PASS WITH CONDITIONS and deferred consumer follow-up UAT. |
| pu-mig-s5 | `848819a034738f77f8df0db6744486f3c422ec91` | Clean, behind pinned main (61/0). Canonical current-state records accept/freeze PU migration and DEC-219; no new integration needed. |
| primary concurrent voltage-reference | `77fc74a1a06fec191015ab5a9ee290989c0990d3` | Separate voltage-reference branch, 14 untracked investigation/evidence paths. Not the canonical engineering target for this task; no copied edits or acceptance inferred. |

Relevant local commits not in origin/main: RMS R1 functional `dbf49d5`, documentation `b79762c`; R3 functional `20b6782`, documentation `7e9bc19`. R1 adds read-only batch RMS display eligibility (`POST .../rms-display/eligibility`, 1-64 references) without returning an RMS series. R3 adds process-local series/eligibility caches, admission/governor services and owner eviction on saved-channel deletion. Actual committed `calculated_channels.py` diff adds a runtime dependency/eviction after successful delete, not a new 2A operation/draft contract. R2 dirty paths indicate later waveform representation integration but are neither copied nor treated as accepted. Explicit local reports establish the recorded R1 owner decision; canonical main does not yet publish that extension. No remote RMS branches or newer main were found. Successful tests/branch names alone are not acceptance evidence.

## Dependency contract matrix

Classification is against the applicable current engineering target (origin/main/pinned f120f9b), with changes since accepted IC-01 distinguished from concurrent proposals.

| Contract | Classification | Source-verified evidence | Slice 2A impact / later requirement |
|---|---|---|---|
| A. Registry/identities/parameters | UNCHANGED | `WW_CC_OPERATIONS` in index.html remains the 14-identity authority, labels/arities unchanged; existing `wwCcSelectOperation`, registry-backed availability and legacy forms. | Read authoritative identity/label only; no duplicated registry/forms. Later 2C consumes actual operation contracts. |
| B. Layer 1 launch | CHANGED - COMPATIBLE | Accepted 1C adds `wwCcOperations.selectedOperationId`, bubbling cancelable `ww-cc-configure-operation`, exactly `{operationId}`; dispatch false bypasses fallback. `wwCcBridge.configureOperation(id)` validates membership and launches the selected legacy operation. Existing all-14/interception tests pass. | Safe interception for explicitly enabled local UAT foundation; preserve default legacy destination and one destination per event. |
| C. Signal catalogue/identity/provenance/presentation/reset | UNCHANGED | Shared `wwSignalCatalogueList/Subscribe/Publish`, stable raw/calculated IDs, rename/colour and original-leaf provenance authority unchanged. Accepted Layer 1 adapters subscribe without becoming an engineering catalogue. | Empty draft needs no list/scan. One reset lifecycle subscription is sufficient if needed; 2B must reuse shared identities and current eligibility. |
| D. Saved definitions/create/validation/L-L/power/Current PU | UNCHANGED | Backend tree `5a1a23393b4fd1d760c99c3f6e408ec4811ad84a` equals pinned main. `ChannelRef`, saved calculated schema, ordered/repeated inputs, existing create/delete, L-L readiness/multi-output and power roles/current-PU routes unchanged. | No request/schema dependency for empty 2A; preserve all later operation-specific authorities. |
| E. Engineering eligibility/CT-VT/PU/NF/RMS/timing | UNCHANGED at target; concurrent RMS extension UNVERIFIED for integration | Pinned validators and existing RMS calculation eligibility remain. Canonical PU acceptance frozen; NF PASS WITH CONDITIONS/follow-up deferred. Legacy picker reference-source restriction remains. Local R1/R3/R2 are separate scope. | No engineering input/validation in 2A. Before 2B/2C reassess actual owner-accepted eligibility target and source/group timing authority, without relaxing existing guards here. |
| F. Waveform/reduction/timestamps/time contexts | CHANGED - COMPATIBLE (presentation adapters); engineering unchanged | Accepted 1E reuses `wwFetchChannelRange`, `wwBuildTrace`, `wwAnalogPanelLayout` and shared unit/time/electrical helpers, adds four presentation context notifications; saved selection/cache/generation/epoch fences. Same backend saved arrays/reduction/time gates as IC-01. | 2A has no charts/fetches; hide/show existing inspector with accepted purge/one-return revalidation. Future 2D/2E reassess representation/offset/event/PU contexts and any accepted RMS changes. |
| G. Uncommitted draft evaluation/registration boundary | DEFERRED TO A LATER SLICE | Current calculation router exposes persisted create/list/delete/saved waveform, L-L readiness/create and engineering reads/eligibility. No general unregistered draft-preview endpoint is present. Legacy Preview plots saved channels. | Not needed by 2A. Before 2E separately authorize capability/validation assessment and any backend implementation; never simulate preview with Create/delete. |

No CHANGED - INTEGRATION REQUIRED contract was established for Slice 2A. Current accepted source/tests, not an unmerged branch or illustrative mock, define its foundation.

## Later-slice conditions and independent outstanding items

1. **2B:** assess the existing cross-recording arithmetic picker source-ID restriction against the authoritative timing/input eligibility target. Do not relax it in IC-02/2A. Retain ordered/repeated operands and phase/role/reference constraints.
2. **2B/2C/2D/2E as applicable:** recheck current owner-accepted RMS/PU/NF/measurement/timing contracts before implementing real operands/parameters/plots. Current R1 local acceptance record is distinguished from unaccepted/uncommitted R3/R2 integration. Additional integration needs separate authorization, not an automatic merge.
3. **2E:** establish an uncommitted evaluation capability and freshness/cancellation/resource contracts, or seek separate backend authorization. Saved GET and registered Create are not draft preview. No endpoint implemented here.
4. **Later lifecycle:** populated unsaved-change retention/confirmation and Create-return policy remain owner decisions for later slices. Empty 2A cancellation can dispose without a misleading unsaved-change prompt.
5. **Independent non-blockers:** Slice 1F-B is deferred, non-blocking for IC-02/2A/all subsequent Layer 2 development and acceptance; not incomplete Layer 1 functionality. Calculated-only Cursor A 404 remains open and has no empty-shell dependency. Consolidated NF follow-up UAT remains deferred; automated checks do not complete it. Legacy bridge retirement remains at appropriate replacement/2G acceptance. No repair/metadata refinement is performed.

## Proceeding scope and checkpoint

Proceed with frontend-only Slice 2A: dedicated internal four-card/three-column foundation, explicit fixed operation launch, isolated document-lifetime empty draft and safe cancel/back/reset/navigation disposal, Layer 1 state retention, temporary local UAT exposure and working legacy access. No inputs/forms/charts/preview/Create/management/backend changes. No condition above requires a speculative engineering decision for this empty foundation.

This assessment adds **only this Markdown file**. No production code was changed by IC-02; the working tree was clean before it. A separate documentation-only local commit is authorized; its full SHA is recorded in the Slice 2A report/handoff (not self-referenced here). No push, merge, rebase, newer-main/unpublished integration or deployment. Accepted checkpoints/original and concurrent worktrees remain preserved. Metadata refinement is not an IC-02 readiness gate.

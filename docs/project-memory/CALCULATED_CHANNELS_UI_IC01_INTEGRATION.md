# Calculated Channels UI — IC-01 local integration

Date: 30 November 2026 (work began 29 November). **OWNER IC-01 UAT RESULT: PASSED. Checkpoint `76d94d75093ed05393cacbffdbbab35d741c5451` is accepted as the continuing development baseline for the Calculated Channels UI redesign.** The acceptance closure below supersedes the historical pending-UAT and baseline-promotion holds retained in this execution record.

## Authorization, checkpoints and scope

[DECISION] The owner's "IC-01 Integration Execution Authorization" approves one isolated merge of the accepted Calculated Channels UI checkpoint with the pinned main target, compatibility adaptations, local verification and a local merge commit after successful checks. No push, remote integration, DEV/PROD deployment, unpublished RMS integration or Slice 1C/later implementation is authorized.

| Checkpoint | SHA |
|---|---|
| Accepted Slice 1A | `b6a716825cce98979ed0317a2c3c184539455a3c` |
| Accepted Slice 1B / integration first parent | `aabcf66c3f165add50d0d50af8617b3a2cbf7a10` |
| Pinned main / integration second parent | `f120f9bc40c7a2a84b4b21f30df27d97cf61f285` |
| Original merge base | `885bf8df18578425de5bbb041c9b376bd4464b30` |
| Initial automated regression index tree | `221ac57987f9cbe2114519ee4fe26691b3b3f2a4` |

Branch: `integration/calculated-channels-ic01`.
Worktree: `<repo>\.local-data\calculated-channels-ic01`.
The local merge commit containing this report is the IC-01 checkpoint; its full SHA is supplied in the completion handoff (and by `git rev-parse HEAD` in this worktree), avoiding a self-referential hash in its own content.

At startup the accepted feature worktree was clean at the approved SHA; the new branch/path were available. Both accepted UI commits and the pinned main history are preserved. Remote references were fetched; no newer target was substituted. The original feature worktree/branch was not edited or reset. Other agents' worktrees and uncommitted files were not copied or changed.

The final verification fetch on 30 November still observed `origin/main` at the approved `f120f9b`; no subsequent remote-main development was found. Before the merge, the accepted feature branch had 2 unique UI commits and was 60 commits behind that target. Its dirty state was empty, so no stash, reset or cleanup was needed. Read-only rechecks found the same separate workstream tips observed at startup: NF `27f8743`, NF refinement `5f33529`, RMS R1 `b79762c`, RMS R2/R3 `7e9bc19`. They were not edited or used as integration parents. Local `main` and unrelated worktrees were left in place.

## Merge and reconciliation

Executed in the dedicated worktree: `git merge --no-ff --no-commit f120f9bc40c7a2a84b4b21f30df27d97cf61f285`. Git auto-merged `frontend/index.html` without textual conflicts and left the merge pending for verification. No ours/theirs replacement, rebase or cherry-pick was used.

The accepted 260px/280px three-panel UI, calculated-only navigator, recursive/deduplicated groups, search/filter/sort, stable selection, shared rename authority, independent scrolling, legacy bridge and revised placeholders are retained. Section Q of the unchanged Slice 1B report governs the design: Channel Information and Calculated Waveform only; no original-input plotting, final metadata or saved-result inspection is implemented here.

Main's inline application logic is retained, including RMS Recording/explicit choice, frequency intent/provenance, legacy stale markers/advisories, NF change notification, metadata refresh, backend messages, Recording Details NF controls and lifecycle cleanup. The bridge reaches that updated builder rather than the older implementation.

### Compatibility adaptations beyond accepted Slices 1A/1B

| File | Purpose |
|---|---|
| `browser-tests/nf3e-calculated-channel-staleness.spec.js` | Add the existing bridge helper to manager navigation; retain every NF assertion. |
| `browser-tests/nf2_recording_details_nominal_frequency.spec.js` | Keep checked-in configuration/gate defaults while honoring the isolated `PW_BACKEND_PORT`; wait for the existing initial source catalogue before counting pre-upload rows after reload. No assertion is weakened or extra API call introduced. |
| `browser-tests/calculated-channels-ic01.spec.js` | Real NF catalogue refresh, stable selection/provenance, historical arrays, stale-input refusal/restoration, NF cleanup, default gate, timing gate, pinned-main request comparison and real-catalogue performance. |
| `browser-tests/calculated-channels-ic01-enabled-visual.spec.js` | Actual coordinated NF-enabled config; computed Recording Details parity and screenshots at both sizes/themes. |
| `browser-tests/support/ic01_runtime.py` | Worktree-local test/UAT runtime, explicit flag configuration, unique storage/process identity, loopback bindings and task-specific stop. NF and synthetic BEN5K support default OFF. |
| `browser-tests/support/ic01_demo.cjs` | Optional separate populated browser using synthetic recordings and real API-created definitions; cleans only its own workspace. |
| This report | Authorization, reconciliation, verification, limitations and UAT handoff. |

No production application adaptation beyond combining the accepted HTML shell with pinned main was necessary. No general Edit, new operation, unified navigator, metadata renderer, chart inspection or draft preview was added.

## Engineering protection and validity contracts

The candidate's entire `backend/` tree (including existing tests/golden data), shared themes/config, frontend container entrypoint, deployment workflows and Compose files match pinned main. Existing inline CSS and application JavaScript match pinned main after working-copy newline normalization. The external shell/navigator assets and historical Slice 1A/1B reports remain identical to accepted Slice 1B. No numerical expectation or existing engineering assertion was weakened.

Preserved authorities: DEC-217 and its amendments; DEC-214/218; existing measurement, CT/VT, PU, phase-display, timing and dependency services. Pinned main owns engineering behaviour. The new test harness is not an application settings reader; it supplies isolated environment configuration to the unchanged central `config.py`, just as the browser harness does.

The compatibility tests distinguish:

- **Historical saved values:** frequency-stale channels remain listed and their saved arrays remain unchanged and retrievable where existing rules permit.
- **Frequency staleness:** the backend derives own/inherited causes; an explicit frequency is not inferred to be recording-following merely because numbers match.
- **Timing compatibility:** an incompatible result remains discoverable but the existing saved-array gate refuses it (`incompatible_time_base`, HTTP 400 in the exercised case); restoration returns the same saved arrays.
- **New calculation input:** stale calculated input remains refused by the backend (`stale_calculated_input`, HTTP 409); the frontend invents no replacement validator.
- **Future draft freshness:** not implemented. A draft's request generation, input order/parameters, NF/timing context and workspace must be fenced separately from saved-channel state.

For 1D/1E: consume current authoritative metadata, preserve historical/stale wording and timing refusals, and never recalculate on selection. For 2B/2E: preserve operation-specific backend validation and the distinction above. Per-signal catalogue revisions do not include nominal frequency; future draft invalidation must observe relevant NF events as well as catalogue/timing changes. The general uncommitted waveform-preview capability remains a later assessment/authorization dependency. Nothing here implements those slices.

## Local runtime and gate configurations

Dedicated Python 3.12.10 virtual environment and Node dependencies were physically copied into this worktree from the accepted Codex environment; no shared/Claude dependency directory is used. Installed Python packages match both pinned requirements files. Playwright is 1.62.1. Dependencies, runtime state, sample storage, logs and screenshots are ignored.

| Configuration | Backend | Frontend | Backend/frontend NF flag |
|---|---|---|---|
| Explicit enabled local compatibility/UAT | `127.0.0.1:31542` | `127.0.0.1:31543` | ON / ON |
| Default local verification | `127.0.0.1:31544` | `127.0.0.1:31545` | OFF / OFF |

Ports were available before launch. Each pair owns a recorded PID/token, independently generated workspace/storage state and a separate state/log file under `.local-data/`. Stop authenticates to that runtime's loopback control endpoint; no process-wide/name-based kill is used. Accepted feature ports 31540/31541 and other applications are not controlled by this harness.

At handoff, the primary enabled pair is running for owner UAT. The separate default-off pair was stopped through its authenticated control endpoint after verification. Start/stop and port closure were exercised on owned IC-01 runtimes; no unrelated process was stopped.

The enabled compatibility runtime also explicitly sets `--ben5k-enabled` solely for the existing synthetic UNKNOWN-clock fixture used by the timing test. This matches the existing Playwright harness's BEN5K test setting. The default-off runtime leaves BEN5K disabled. Neither flag changes tracked application/deployment configuration. A normal source-timezone COMTRADE recording is not eligible for reassignment through the UNKNOWN-clock interpretation API.

The initial regression tree above includes the runtime, six IC-01 scenarios and two existing-test adapters. The timing fixture correction, explicit BEN test option, additional enabled-style tests, demo helper and report were added afterward. The final local merge commit identifies the complete verified state. The backend and production frontend payload under all runs are the same pinned/accepted combination. The runtime truthfully reports `APP_VERSION=local`; the reproducible Git/tree identities are recorded here rather than mislabelling the process as a deployed build.

## Automated verification

Final results are recorded in the completion subsection below. Selected scope: 29 focused backend files (calculation/API/validation, NF authority/gates/intent/staleness/restoration, RMS golden/shared authority, ROCOF, phasor/power, timing, Current PU/CT/VT/reference and source/workspace lifecycle), plus all `test_frontend_*.py` guards: **100 files**. This is a compatibility regression, not the full release suite.

Browser scope: accepted shell/navigator/visual tests, existing null/power/ROCOF/Current-PU/presentation/preview/L-L/catalogue/Recording Info regressions, main's NF-2/NF-3C/NF-3E suites, and six IC-01 scenarios. Four additional actual-NF-enabled visual cases and the populated-demo check are separate.

Commands use this worktree's own Python/Node, unique worktree-local pytest `--basetemp`, `-o addopts= -p no:cacheprovider`, and the ignored `.local-data/playwright.ic01.config.cjs` with `webServer=[]`. `PW_BACKEND_PORT=31542`, `PW_FRONTEND_PORT=31543`, `PW_PYTHON=<this venv>` and `PW_STORAGE_PATH=<this worktree .local-data>` explicitly target the isolated services. The exact backend file inventory is `.local-data/ic01-backend-test-inventory.txt`; logs are `.local-data/ic01-*.log`. No deployed service is tested.

### Development attempts and resolutions

- The initial local launcher used a non-`local` version label; pinned configuration correctly required a deployed signing key. The harness was corrected to the existing `local` identity; no signing-key or deployment safeguard was bypassed. Browser checks started before that failed runtime became healthy were stopped and superseded by healthy-runtime verification.
- Initial broad run: 3,827 passed / 1 failed / 38 skipped. The failure was the deployment-file inventory detecting the test-only NF launcher under `scripts/local`. The launcher was placed in `browser-tests/support`, alongside isolated test configuration. The inventory assertion and its allowlist remain unchanged; no deployment file was added. Post-correction focused gate/config/static checks passed **109/109**; a final broad rerun follows below.
- The pinned-main comparison initially used intercepted HTML; Chromium's local-network permission check blocked its loopback calls. It now serves the exact pinned Git blob through real loopback HTTP at `/__ic01_pinned_main.html`, a test-harness-only reference. No browser security flag or application CORS policy was weakened.
- A subsequent browser run had 218 passed / 2 failed / 1 optional screenshot case skipped. One new timing test used the wrong source authority: COMTRADE's source-timezone recording correctly refused UNKNOWN-clock reassignment. It now uses the existing synthetic BEN clock fixture, explicitly enabled in the local test runtime, and performs assignment, creation, reset and restoration in one page session. The required HTTP 400 timing refusal, retained definition/selection and unchanged restored arrays are preserved. The other failure was the existing default-off NF assertion run against an explicitly enabled config; it is run separately against the actual default-off pair. No existing engineering assertion was removed or changed. The final enabled run sets `NF2_SCREENSHOT_DIR` so the optional screenshot case executes too.
- The 220-case enabled rerun completed with **219 passed / 1 failed / 0 skipped** (6.1 min). The failure was the existing NF-2 multi-reload screenshot-spacing scenario: its upload helper captured zero rows before initial source loading completed, then found two rows when it expected one. IC-01 now waits for `wwRdState.sources !== null` before taking that snapshot. It retains the original exact row-count assertion, adds no API request and changes no application logic. The complete affected NF-2 file is rerun after this test-only synchronization correction; unaffected passing suites are retained rather than rerun unnecessarily.
- One automatic approval review could not complete a runtime restart due to a usage limit. That action did not execute. Work resumed on 30 November through the same approval mechanism; no unrelated process was stopped.

Warnings are the existing FastAPI/Starlette deprecations and relay regex future warnings. Browser CLI also prints the existing NO_COLOR/FORCE_COLOR environment warning. POSIX entrypoint tests are skipped when this Windows environment lacks `sh`; no skip was added by IC-01. No unrelated accepted CSV/Excel backlog, deployed release gate or pending RMS verification is claimed fixed.

## Performance and existing main behaviour

Measurements are kept separate; these are local observations, not universal thresholds or improvement claims:

| Measurement | Fixture / what it includes | Evidence |
|---|---|---|
| Navigator rendering | Accepted 12/512-row fixture; synchronous input/render, metadata-only extra rows | `.local-data/slice1b-performance.json` |
| Real catalogue refresh | 123 API-created definitions with a 120-deep chain; HTTP, JSON, timing/provenance and NF assessment | `.local-data/ic01-evidence/real-catalogue-performance.json` |
| Backend NF staleness | Direct assessment of all 121 real definitions, current and stale, 120-deep chain; excludes HTTP, timing/provenance and samples | `.local-data/ic01-evidence/backend-staleness-performance.json` |
| Saved waveform delivery | Separate existing saved-waveform GET; not a calculation | Real-catalogue evidence above |
| Creation | API request, authoritative validation, eager evaluation and response; not isolated kernel CPU | Real-catalogue evidence above |

Latest primary-run observations (milliseconds; concurrent local browser workers, synthetic data):

| Metric | Samples | Median | Maximum |
|---|---:|---:|---:|
| 12 real rows, synchronous list render | 12 | 1.80 | 3.80 |
| 512 rows, synchronous list render | 12 | 33.45 | 75.00 |
| 512-row search action, browser automation included | 7 | 51.11 | 63.40 |
| 512-row clear action, browser automation included | 7 | 97.05 | 113.20 |
| 123 real definitions, synchronous list render | 10 | 12.10 | 12.60 |
| Real catalogue endpoint round trip + JSON | 5 | 524.01 | 649.99 |
| Direct backend staleness, current | 12 | 31.24 | 39.56 |
| Direct backend staleness, stale | 12 | 34.81 | 74.47 |
| API creation, 120 chained dependants | 120 | 26.69 | 58.27 |

One saved-waveform GET measured **27.69 ms**. The direct backend fixture has 121 definitions / 2,000 samples; the real browser catalogue has 123 definitions / 401 samples. These intentionally measure different work, so their durations are not subtracted or treated as interchangeable. Earlier concurrent runs had higher endpoint latency (about 1.12 s median); this variability and the deep-chain cost remain limitations. No same-fixture numerical speedup claim is made. Summary: `.local-data/ic01-evidence/performance-summary.json`.

Controlled request comparison: with one calculated channel visible, the same metadata-refresh path recorded **two saved-waveform requests and zero calculation POSTs** in both pinned main HTML and the integrated UI with its legacy manager hidden. This is existing main behaviour, not an integration-induced extra request or recalculation. It is documented rather than optimized. Passive navigator-only browsing remains separately checked for no calculation requests/visibility changes; with no visible waveforms the NF refresh case produced no waveform requests.

A deep real catalogue can be slower than the locally filtered list: the measurements do not attribute all endpoint latency to NF or compare that latency with frontend rendering as if they were equivalent. No new cache, virtualization, engineering traversal optimization or hidden-manager behaviour change is introduced. Large owner-recording waveform performance and the full release suite were not rerun.

## Visual evidence and owner UAT

Actual computed-style comparisons cover 1440×1000 and 1280×800, Light/Dark, browser zoom 100%: headings, search/sort/filter controls, row typography, spacing, borders, colours and scrollbars; accepted tests additionally cover cards, buttons, selection/hover/keyboard focus, sticky scrolling, long names, notation and no overflow. NF-enabled comparisons use the actual coordinated runtime config, not a forced-off route. Existing accepted scoped styling deviations remain unchanged (sticky opaque header, inset focus, wrapped filters).

Evidence folders: `.local-data/ic01-enabled-visual/` (actual NF-enabled Recording Details/navigator pairs and computed JSON), `.local-data/slice1b-uat/` (accepted navigator visual matrix on the combined baseline), `.local-data/style-comparison/`, and `.local-data/ic01-evidence/` (populated/stale examples and performance/request measurements). A local gallery is `.local-data/ic01-evidence/index.html`. Artifacts are ignored, not committed.

Primary owner UAT: **http://127.0.0.1:31543/index.html**.
Backend: **http://127.0.0.1:31542/health**.
This is an explicitly NF-enabled **local test configuration**, not a changed default or DEV deployment.

From the integration worktree:

```powershell
cd <repo>\.local-data\calculated-channels-ic01
# Start only if not already running:
.\backend\.venv\Scripts\python.exe browser-tests/support/ic01_runtime.py start --nf-enabled --ben5k-enabled
# Stop only this IC-01 pair:
.\backend\.venv\Scripts\python.exe browser-tests/support/ic01_runtime.py stop
# Optional default-off pair (independent state):
.\backend\.venv\Scripts\python.exe browser-tests/support/ic01_runtime.py start --backend-port 31544 --frontend-port 31545
.\backend\.venv\Scripts\python.exe browser-tests/support/ic01_runtime.py stop --backend-port 31544 --frontend-port 31545
# Optional separate populated browser; close it to delete only its demo workspace:
node browser-tests/support/ic01_demo.cjs
```

The optional demo imports two synthetic PULU TEST recordings and creates five real calculations: following/explicit RMS, a dependent channel, Current RMS and Multiple Sources. No owner recordings are used. `--check --screenshots` performs setup/cleanup headlessly and captures normal/historical/legacy-advisory examples. The ordinary browser profile and accepted feature runtime remain independent. Stopping a runtime loses that runtime's ephemeral workspace state.

Focused IC-01 owner checklist — **all pending**:

- [ ] Confirm accepted layout, density, scrolling, groups, filters, sort, selection and placeholders at both sizes/themes.
- [ ] Confirm an upload alone leaves the calculated-only navigator empty; use the bridge to create calculations.
- [ ] Exercise all relevant legacy operations, guarded Delete, L-L actions, Current PU and saved preview.
- [ ] In Recording Details change a demo recording from 50 Hz to Manual 60 Hz; verify following/dependent channels remain discoverable and the legacy tools explain staleness, while explicit RMS remains explicit.
- [ ] Confirm selection survives NF metadata refresh and unchanged historical arrays remain inspectable through existing tools.
- [ ] Confirm a new calculation refuses a stale calculated input; returning to Auto restores the applicable state without recalculating saved values.
- [ ] Verify timing-incompatible results are not silently plotted as valid, and source removal/workspace reset clear the appropriate state.
- [ ] Check aliases/canonical identity, state on bridge return, and no waveform visibility changes caused solely by navigator selection.
- [ ] Review the documented existing hidden-manager request behaviour and performance limitations.

This UAT is compatibility acceptance for the accepted Calculated Channels UI plus pinned main. It does not accept unpublished RMS R1/R2/R3 work and does not close the deferred consolidated NF follow-up UAT (DEC-217 Amendment 4).

## Rollback, boundaries and stop

The accepted original feature branch/worktree remains at `aabcf66c3f165add50d0d50af8617b3a2cbf7a10`; Slice 1A remains `b6a716825cce98979ed0317a2c3c184539455a3c`. They are the rollback checkpoints. This candidate is a separate branch/worktree and must not replace the continuing development baseline before owner acceptance. No destructive cleanup of other worktrees/owner files is authorized or performed.

Unpublished RMS candidate refs are observations only; none is an integration parent and their new display/series/cache/governor modules are not included. Their review conditions and future Layer 2 capabilities remain separate dependencies. Historical Slice 1A/1B reports and shared CURRENT_STATE/HANDOFF/DECISIONS are preserved.

**HOLD Slice 1C and baseline promotion pending explicit owner IC-01 review/UAT acceptance.** No push, remote merge, rebase, cherry-pick, DEV/PROD deployment or subsequent feature work. Governance: the mandatory project-memory/architecture references, approved NF contracts and later owner design amendment are preserved; no engineering policy or mathematics is changed.

## Final verification record and precise file inventory

The complete selected scenario set has passing coverage through the broad run and the affected-suite rerun described below. No production payload changed during test-helper corrections. Owner compatibility UAT remains pending.

### Exact net differences from pinned main

The complete candidate differs on **30 paths**: the 23 accepted Slice 1A/1B paths below plus the seven IC-01 adaptation/report paths in the reconciliation table above. `M` means changed relative to pinned main; `A` means added. Main's integration payload relative to the old feature checkpoint is inherited unchanged, not an IC-01 engineering adaptation.

```text
M browser-tests/calculated-channel-null-handling.spec.js
M browser-tests/calculated-channel-power.spec.js
M browser-tests/calculated-channel-presentation.spec.js
M browser-tests/calculated-channel-preview.spec.js
M browser-tests/calculated-channel-rocof.spec.js
A browser-tests/calculated-channels-navigator-visual.spec.js
A browser-tests/calculated-channels-navigator.spec.js
A browser-tests/calculated-channels-shell.spec.js
M browser-tests/calculated-current-manual-pu.spec.js
M browser-tests/channel-presentation-propagation.spec.js
M browser-tests/line-to-line-voltage.spec.js
M browser-tests/signal_catalogue.spec.js
A browser-tests/support/calculated_channels_navigator.js
A browser-tests/support/calculated_channels_shell.js
M browser-tests/three-phase-power.spec.js
A docs/project-memory/CALCULATED_CHANNELS_UI_SLICE_1A.md
A docs/project-memory/CALCULATED_CHANNELS_UI_SLICE_1B.md
A frontend/calculated-channels-navigator.js
A frontend/calculated-channels-shell.css
A frontend/calculated-channels-shell.js
M frontend/index.html
A scripts/local/calculated_channels_navigator_uat.cjs
A scripts/local/calculated_channels_uat.py

M browser-tests/nf2_recording_details_nominal_frequency.spec.js
M browser-tests/nf3e-calculated-channel-staleness.spec.js
A browser-tests/calculated-channels-ic01.spec.js
A browser-tests/calculated-channels-ic01-enabled-visual.spec.js
A browser-tests/support/ic01_runtime.py
A browser-tests/support/ic01_demo.cjs
A docs/project-memory/CALCULATED_CHANNELS_UI_IC01_INTEGRATION.md
```

The existing ten browser adapters in the accepted UI checkpoint retain their assertions and route manager actions through the accepted bridge. IC-01 adds NF-3E navigation and NF-2's isolated API port/initial-catalogue wait beyond that accepted work. The HTML net change adds the shell stylesheet, accepted markup wrapping the untouched old manager, and two external script references. Its one inline style block and one inline application script block match pinned main exactly after CRLF normalization.

### Verification scope and evidence

| Check | Confirmed result | Local log / evidence |
|---|---|---|
| Selected backend plus all frontend static guards, 100 files | **3,828 passed / 38 skipped / 0 failed**, 527.13 s | `ic01-backend-final.log`, `ic01-backend-test-inventory.txt` |
| Post-harness relocation gate/static checks | **109 passed**, 43.75 s | `ic01-gates-final.log` |
| Gate / NF / RMS static recheck after timing fixture correction | **76 passed**, 19.13 s | `ic01-gates-after-fixture.log` |
| Default-off NF browser case after helper correction, actual OFF/OFF runtime | **1 passed**, 5.0 s | `ic01-browser-off-final.log` |
| Primary enabled matrix, unaffected suites | **179 passed**; the matrix also passed 40 NF-2 cases and exposed the one reload-helper race documented above | `ic01-browser-enabled-pass.log` |
| Entire affected NF-2 enabled file after readiness correction, including optional screenshots | **41 passed / 0 skipped / 0 failed**, 1.4 min | `ic01-nf2-readiness-final.log` |
| Previously intermittent multi-reload scenario, repeated after synchronization fix with two workers | **5 passed**, 20.2 s | `ic01-nf2-reload-repeat.log` |
| NF-2 static release guard after readiness correction | **10 passed**, 0.37 s | `ic01-nf2-static-final.log` |
| Corrected timing fixture focused check | **1 passed**, 6.7 s | `ic01-timing-corrected.log` |
| Actual coordinated NF-enabled computed-style matrix | **4 passed**, 26.1 s | `ic01-enabled-visual.log`, `ic01-enabled-visual/` |
| Synthetic populated demo setup/cleanup, then screenshot mode | Both completed successfully | `ic01-demo-check.log`, `ic01-demo-screenshots.log` |
| Read-only protection comparison | All checks passed | `ic01-evidence/protection.json` |

Backend skips are the existing POSIX frontend-entrypoint cases on Windows without `sh`; they are not new exceptions or modified assertions. The four style cases were checked directly against Recording Details at both sizes/themes, and all eight paired screenshots were visually inspected. No new styling deviation was introduced. Cards/buttons/metadata comparisons are also covered by the accepted Slice 1A style tests in the primary browser matrix. Python compilation, Node syntax checks and staged/unstaged whitespace checks passed.

Browser coverage totals **225 distinct selected scenarios**: 179 unaffected cases + 41 corrected enabled NF-2 cases + one actual default-off NF-2 case + four actual-enabled visual comparisons. These are segmented verification results, not a claim that one 225-case command passed. Repeat/diagnostic runs are not added to that distinct-scenario total. The accepted shell/navigator suites and all six focused IC-01 cases passed in the primary matrix. The post-correction scope covers every changed test; unchanged application/backend code retains the broad engineering/static result.

Reproduce the backend selection from this worktree with its own Python, using the first 29 files listed in `ic01-backend-test-inventory.txt` and every `backend/tests/test_frontend_*.py` file. No independent numerical oracle, frozen baseline or tolerance was edited. The full release suite, POSIX shell execution, large owner recordings, unpublished RMS work and deferred consolidated owner NF acceptance are outside this local compatibility verification.

## Owner acceptance closure — 30 November 2026

[DECISION] Authority: "IC-01 Closure and Slice 1C Implementation Authorization". The owner completed local compatibility UAT and explicitly reports **"OWNER IC-01 UAT RESULT: PASSED."** The owner accepts integration checkpoint `76d94d75093ed05393cacbffdbbab35d741c5451` as the continuing development baseline for this redesign. This supersedes only the pending IC-01 acceptance/promotion holds above; historical test results, limitations and workstream conditions remain unchanged.

Verified before closure: this worktree was clean at the accepted SHA on `integration/calculated-channels-ic01`; the accepted source and pinned engineering baseline remain its two parents. Remote fetch still reports `origin/main` at `f120f9bc40c7a2a84b4b21f30df27d97cf61f285` (the accepted integration is 3 commits ahead / 0 behind). No newer main or unpublished RMS content is integrated. The original Slice 1A/1B feature branch and its rollback checkpoints remain unchanged.

The owner authorizes **Slice 1C — Operations Panel only**, continuing in this branch/worktree. Its implementation must remain uncommitted pending owner UAT acceptance. Slice 1D, Slice 1E, Layer 2, engineering changes, bridge retirement, push, rebase, remote merge and deployment remain unauthorized. This documentation-only closure is committed separately; its SHA is recorded in the Slice 1C report and handoff rather than self-embedded here.

IC-01 compatibility acceptance **does not close the separately deferred consolidated NF follow-up UAT** (DEC-217 Amendment 4), accept unpublished RMS R1/R2/R3 work, or remove the documented numerical/performance/release qualifications. No engineering policy changes. Shared CURRENT_STATE/HANDOFF/DECISIONS and historical Slice 1A/1B records are preserved.

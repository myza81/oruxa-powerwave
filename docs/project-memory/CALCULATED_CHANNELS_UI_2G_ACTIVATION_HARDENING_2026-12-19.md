# Calculated Channels — Slice 2G final checkpoint: acceptance closure, legacy retirement, default activation and hardening

Date: 2026-12-19. Branch `feature/c3-2c-stage1-preflight-20261217`, worktree `.local-data/c3-2c-stage1`. **Nothing is pushed, merged, rebased, cherry-picked or deployed.**
**Status: ACCEPTED locally by the owner (final local owner UAT PASSED, 2026-12-19) with the qualifications in section 12. Integration into the pinned DEV line was then authorized as a controlled, isolated, local step (see CALCULATED_CHANNELS_2G_INTEGRATION_2026-12-19.md); nothing is pushed, merged to main or deployed.**

Commits (oldest first): `2dd0173c` accepted cosmetic candidate; `a2f9f506` legacy retirement + default activation + Saved Channels actions; `2daeeb7c` static-test migration + Dockerfile + packaging guard; `515ee144` creation hardening, provenance, browser-test migration; the closing docs/diagnostics commit (see the Git log; it is the branch tip).

## 1. Authority and scope

[DECISION] Owner (2026-12-19): Layer 1 and Layer 2 UI/UX owner UAT **PASSED**; the UI/UX is **frozen**. Proceed with final local closure and Slice 2G hardening, default activation and legacy retirement. **Amended order:** after closure, (1) legacy dependency assessment, (2) retirement of the legacy user-facing builder, (3) default activation, then the remaining hardening re-assessed against the surviving code paths. No separate UAT stop after retirement unless a material compatibility or engineering concern appeared. No push, merge, deployment or integration.

No calculation, eligibility policy, numerical result, nominal-frequency/calibration authority, ROCOF/Power restriction, Line-to-Line readiness, ENG/PU or measurement-group behaviour changed. Backend changes are additive and backward compatible (section 6).

## 2. Final UX acceptance closure

- **Accepted candidate:** `2dd0173c` (tree `49b7186a6591…`); 22 files, SHA-256 fingerprints in `.local-data/c3-2g-layer1-uat/final-cosmetic/accepted-fingerprints.json`. Owner UAT acceptance recorded above. The earlier cosmetic record: `CALCULATED_CHANNELS_UI_FINAL_COSMETIC_2026-12-19.md`.
- **Closure browser selection** (run on a pinned snapshot worktree of `2dd0173c`, so nothing could change under it; one worker, Chromium, evidence-run authority): the selection was 195 tests before the Create specs were added; the closure ran **235** (195 + the Create specs). **218 passed, 17 failed**. Triage of the 17 (none was an engineering failure):

| Failures | Cause | Class |
|---|---|---|
| 4 `editor-layout`, 4 `operands` (visual), 2 `power-visual` | expected the earlier stacked heights (260/200) | superseded by the owner's 400px rule; expectations updated |
| 6 `guided-configuration` "card stays contained" | asserted the workflow line visible; it is silent while the validation status box carries the sentence (owner-accepted design) | superseded; asserts the status box |
| 1 `three-phase-visual` role pointer | the recorded intermittent | diagnosed and resolved in section 5.1 |

Full output: `closure-run.txt`. The first attempt of the closure run was invalid (specs that write evidence need a prepared run root: "Missing private evidence run authority"); it was discarded and re-run with the authority.

## 3. Legacy dependency assessment and retirement

**Method.** A parse-based reference graph of `index.html`'s main script (2,350 top-level declarations, 442 root statements) plus name search across every other frontend file, with liveness traced from roots, then removal and verification (inline scripts parse; no dangling element ids; the activation static guard).

**Findings that changed the scope.**
1. **Delete, Plot All (Line-to-Line set) existed only on the legacy list.** The redesigned Saved view had neither. They were ported (below); nothing was silently lost.
2. **Per-Unit Details** for Current calculated channels stays reachable through the shared Waveform channel menu (the legacy list reached the same modal): no PU concern, `PER_UNIT_MEASUREMENT_MODEL.md` untouched.
3. **Visibility** stays with the Waveform sidebar section; **Rename / colour** with the shared channel menu.
4. The "legacy region" mixed retirable builder code with shared infrastructure; the couplings in `wwClearWorkspace`, `wwRenderWorkspaceRecordings`, page switching, timing invalidation, theme change, the sidebar group toggle, the catalogue fetch and the nominal-frequency loader were stripped, not deleted.

**Removed** (about 2,800 lines of `index.html`, one script file): the legacy tools panel (builder drawer, operation cards, builder fields, Line-to-Line builder, manager list, standalone preview and result sets), "Use existing editor", "Existing channel tools", the experimental "Foundation" label, `calculated-channels-shell.js` (legacy navigation + `wwCcBridge`), and **89 legacy-only declarations**.
**Kept (shared, verified live):** signal catalogue and its subscribers, the calculated-channel store (`wwFetchCalculatedChannels`, `wwCalculatedChannelsUpsert/Remove/ReplaceAll`), the Waveform sidebar section and group toggles, `wwCcPlotCalculatedChannels`, `wwCcDeleteChannel` (now returns the failure message), nominal-frequency loader/authority consumed by the editor, naming/expression helpers used by Channel Information, `WW_CC_*` registries, `wwInfoTip*` (also used by Data Preparation), the shared channel context menu and per-unit modal. **Backend: no route removed** (API compatibility; `POST /calculated-channels` and `POST …/line-to-line-voltage` remain and are covered by the race fix).
**Added:** `calculated-channels-saved-actions.js` and two footer buttons in the Saved Channels list card (Delete; Plot All, shown only for a Line-to-Line set) — **the one UI addition on a frozen design, required to preserve saved-channel management**; they reuse the accepted footer slot and button style, and the existing deletion/plot owners.

## 4. Default activation

The editor is unconditional on the ordinary URL; `?ccEditor=foundation` (and any value) is accepted and ignored — a documented compatibility no-op (`calculated-channels-editor.js`), so old bookmarks and ~60 specs keep working. The operation launch contract is a plain event the editor consumes. Verified through visible controls on the ordinary URL for all 14 operations (browser spec, a smoke script and the packaged emulation); the legacy markup and `wwCcBridge` are absent.

## 5. Hardening

### 5.1 Three-phase role-pointer hit-test failures
Previous evidence: 10/80 (earlier baseline), 9/60 (guided checkpoint), 1 in the closure run. **Bounded diagnostics** were added to the pre-press measurement (what is at the button's centre, two later samples of its box, scrollers' offsets). On the captured failures the centre point was **off-screen (`elementFromPoint` → null), not covered**, and the Configuration card's `scrollTop` changed between samples (380 → 309) with no overlay: the test measured while the scrolling card was still changing height after a validation reply. **Classification: test readiness**, not a production defect — the press-and-release guard, explicit role targeting, canonical identity, assignment guardrails and keyboard activation are untouched. Correction: wait for validation to settle and for the button box to be identical across two frames before scrolling and measuring (diagnostics kept). **Evidence:** before, 2 failures in 30 executions on the same tree; after, **42/42** (light, three operations × 14) and **132/132** across every role-pointer group (dark and light, touch, cancelled and lost gestures, guards) × 6 repeats. No timeout was raised and no retry added.

### 5.2 Creation lifecycle (the Slice 2F unknown-outcome issue)
- Every Create carries a **creation-attempt identity** (`creation_attempt_id`, 8–64 chars of `[A-Za-z0-9_-]`). The backend stores it on the channel(s), exposes it only when present, and **replays idempotently** (`replayed: true`, the same channel ids, no second evaluation); a different request under the same attempt is refused `409 creation_attempt_conflict`; concurrent same-attempt requests converge on one stored result.
- Reconciliation after a lost response **identifies the result by the attempt identity, never by name**: a name another request created is never claimed (the attempt's own request is refused as a duplicate and nothing in the list carries its id).
- While the outcome is unknown the **draft is locked** against material edits (the assignment/edit gate, names, display preference); **"Check again" only reads** the list and never re-sends the request; only a successful read that finds nothing re-enables Create; a retry of the same configuration and names reuses the identity so a late success is replayed, not duplicated.
- **Creation failure vs display failure** stay distinct (already reported separately by the editor).
- Leaving while unknown is allowed (the engineer is never trapped) and the uncertainty is stated in Saved Channels ("A request to create … was not confirmed. Check the saved list before creating it again.").
- Atomic Line-to-Line All Three is preserved and replayed as a whole (all or nothing, also under a taken name).

### 5.3 The legacy/any-route name race
`create_calculated_channel` checked the name during validation and added later; the reviewed gate's per-workspace lock did not cover `POST /calculated-channels` or `POST …/line-to-line-voltage`. `CalculatedChannelRegistry.add_unique` / `add_batch_unique` now check and write under **one lock acquisition** (batch all-or-nothing), used by Create and by the Line-to-Line commit, so **every reachable route** is atomic and the earlier "lock is what makes it one" test now proves the registry alone does (16 threads → one winner; legacy×6, reviewed×legacy and same-attempt×5 API races).

### 5.4 Engineering acknowledgement provenance
For the **redesigned (reviewed) path only**, an RMS input-form confirmation and a ROCOF input-quantity confirmation that were **required AND supplied** are recorded in `parameters.acknowledgements` (`id`, `kind`, `status`, `reason`, the applicable classification, `confirmed: true`), reusing the existing `parameters` provenance beside the three-phase confirmations (unchanged). Nothing is recorded when none was required; historical channels and the **legacy API path (a bare `override` flag, DEC-190) are byte-identical** (all frozen RMS and NF-3E baselines pass untouched). Channel Information shows an "Engineering confirmation" row only when one is recorded. No numeric or eligibility policy changed.

## 6. Dockerfile and deployment readiness
`frontend/Dockerfile` now copies `calculated-channels-*.js` and `calculated-channels-*.css` with a wildcard rule (no per-file inventory); the former gap (31 files) is closed. `test_frontend_packaging.py` emulates the COPY rules and `.dockerignore` and proves every local script, stylesheet and registry icon `index.html` references would be in the image (it reports **31 missing assets against the previous Dockerfile and none now**). **Packaged-runtime emulation:** only the 95 files the COPY rules produce were served over HTTP with a real backend: all 31 Calculated Channels scripts/styles 200, zero non-200 responses, no page errors, 14 operations open on the ordinary URL, Preview → Create → **Add to Waveform** succeeded and the saved channel carries its attempt identity. **A real image build was NOT run: this machine has no container runtime (no Docker, Podman or WSL distribution).** The command for CI or the owner machine: `docker build -t powerwave-frontend frontend/`. Not deployed.

## 7. Shared-component observations
| Observation | Disposition |
|---|---|
| Redundant saved-waveform retrieval after creation | measured (1,000,001 samples): without "Add to Waveform" exactly one waveform read (the Saved inspection); with it two identical `point_budget` reads plus one zoom-range read. Bounded (milliseconds); **deferred**, no redesign of the shared plot components |
| Repeated timestamp labels on short-duration recordings; hover precision referencing the main Waveform viewport | shared Waveform components, outside the redesigned workflow's code; **not changed** (the Timestamp Display Standardisation workstream is not reopened). Recorded as deferred follow-ups with no impact on creation or the saved result |
| Larger-recording performance | **1,000,001 samples/channel** (200 s at 5 kHz, beyond the earlier 300,001): Create click → editor closed 104–946 ms across five operations, main Waveform loaded 268 ms, response ≤ 1.8 KB, 1–4 follow-up requests, JS heap 26 MB, 3 Plotly charts, DOM +665 nodes; the saved arrays remain the native result (`calculated-channels-create-performance.spec.js`, `PW_PERF_DURATION_S=200`; `perf-1m-measurements.json`) |
| Browser compatibility | **Firefox and WebKit: 106 passed** (2G hardening, final cosmetic, create lifecycle, Layer 1 views × both engines); the earlier Firefox/WebKit caveats of the floating-card work were not re-opened |

## 8. Test migration (disposition)
**Retired because the surface they drive no longer exists** (the engineering behaviour is covered by the redesigned specs and the backend suites): 20 whole browser spec files and the two legacy support modules (`ben5k-calculated-channel-pu-gate`, `ben5k-invalid-calibration-gate` [legacy preview panel error states; the gate itself is backend-tested], `calculated-channel-{null-handling,power,power-label,presentation,preview,rocof}`, `calculated-channels-{assignment-control,integrated,layout,suggested-name}`, `channel-presentation-propagation`, `compact-label-screenshots`, `e3b-screenshots`, `line-to-line-voltage`, `ll-readiness-channel-ref`, `nf3e-calculated-channel-staleness`, `signal_catalogue`, `three-phase-power`), plus test blocks inside 12 more specs (about 200 test blocks in all), and **68 static tests** that pinned legacy builder source. **Adapted:** the frequency-token inventory (`-4/-1/-50`, all inside the retired builder), the registry-add guards, the rich-label composer list, the signal-catalogue helper check, packaging (replaces the recorded Dockerfile-gap test), stacked 200/260 → 400, the category-name size, the guided workflow-line assertions. **Added:** `test_calculated_creation_hardening.py` (21), `test_frontend_packaging.py` (4), `test_frontend_activation.py` (5), `calculated-channels-2g-hardening.spec.js` (8). The state helpers no longer read the removed `wwCcBuilder`.

## 9. Verification
Recorded in section 11 (final numbers) and the evidence directory `.local-data/c3-2g-layer1-uat/final-cosmetic/`.

## 10. Integration assessment (read-only; nothing merged, rebased or cherry-picked)
| Fact | Value |
|---|---|
| This branch tip | the closing commit after `515ee144`; **60+ commits ahead of `origin/main` `930c7824`, 0 behind**; merge-base with main is `930c7824` |
| IC03 integration branch `integration/calculated-channels-ic03` `95a16589` | an ancestor line: this branch is 38 commits ahead, 0 behind |
| DEV release line `origin/uat/dev-d3-gate-20261219` `b978a93b` (D3 gate; includes Table S1–S9, LTR, floating cards, D3 foundation, …) | **195 commits ahead of main**, also based on `930c7824`; merge-base with this branch `930c7824` |
| Changed files here vs main / on the DEV line | 232 / 432; **12 overlap** |
| Overlap (production) | `backend/app/api/v1/calculated_channels.py` (auto-merges), `backend/app/services/calculated_channel_service.py` (**2 conflict hunks**), `backend/app/services/errors.py` (**1**), `frontend/index.html` (**7**), `frontend/Dockerfile` (auto-merges) |
| Overlap (tests/docs) | `test_nf3b_frequency_call_path_guard.py` (**1** conflict: token counts), `channel-presentation-propagation`, `nf2_recording_details_nominal_frequency`, `stage3b3-source-badge` specs (auto), `CURRENT_STATE.md`, `DECISIONS.md`, `HANDOFF.md` (**3** doc conflicts) |
| Governing decisions | no conflicting decision found; DEC-190 distinctions preserved; the NF-3B frequency-token inventory must be re-based on the integrated counts |
| Dockerfile on the DEV line | adds per-file `COPY table-*.js/.css` rules; **the same class of gap may exist for the other Table scripts** and must be generalised with the same wildcard approach after integration (the new packaging test will report it) |

**Recommended pinned target and plan (owner decision required; not started):**
1. Pin the **DEV release line `origin/uat/dev-d3-gate-20261219 @ b978a93b`** (the deployed, smoke-verified combination) as the base; pin this branch tip as the source.
2. Create a new integration branch from `b978a93b` (for example `integration/calculated-channels-2g-on-d3-gate-20261219`) and merge the source in one step; the trial three-way merge (`git merge-tree`, no refs or worktree touched) shows exactly the 7 conflicted files above.
3. Resolutions: the two service hunks and the errors hunk are additive (keep both sides: D3's changes plus `add_unique`, the attempt identity, `CreationAttemptConflictError`, provenance); `index.html` hunks are disjoint regions (this branch deletes the legacy builder; the DEV line adds Table), resolved by keeping both; the nf3b inventory is recounted on the merged tree; the three docs are merged by section.
4. Generalise the Dockerfile COPY to wildcards for `table-*.js/css`, then run the full backend suite and the full browser suite **once** on the frozen integrated candidate (the reserved final runs), plus a real image build in CI.
5. Only then a DEV deployment under separate authorization. The alternative (merge to `main` first, which is 0 commits behind and conflict-free) would leave the DEV line to resolve the same 7 conflicts later against a moving base; it is the owner's call.

## 11. Verification results
**Owner acceptance (2026-12-19):** final local owner UAT of Slice 2G PASSED; the Calculated Channels redesign, guided configuration, default activation, legacy UI retirement and technical hardening are accepted. The accepted source is commit `16702961` (tree `20c3ec55dd16`; per-file SHA-256 in `accepted-source-manifest-16702961.json`); this section and the closure commit add documentation only.

**Combined backend and static verification (the previously outstanding result).** One run of the whole `backend/tests` directory (the backend, engineering, API, numerical-regression and every `test_frontend_*` static guard together) on a pinned detached snapshot of `16702961` (nothing could change under it), one process, `python -m pytest tests -p no:cacheprovider`, Python 3.12.10 from the repository venv:

| Measure | Result |
|---|---|
| Collected | 18,394 |
| Passed | **17,972** |
| Skipped | 411 (skipped by their own markers and conditions, for example the BEN reference tests that need the owner's BEN files; the same skip mechanism appeared in every earlier run) |
| Failed | 11, all `test_browser_evidence_output_authority.py::test_evidence_destination_runtime_authority[*]` |
| Duration | 52 min 30 s |

**Reconciliation of the 11 failures.** Cause: **the snapshot worktree lacked two git-ignored fixtures that every ordinary worktree has** (`browser-tests/node_modules` for `@playwright/test`, and the `.local-data` directory the test creates its guard folder in). First failure text: `Cannot find module '@playwright/test'`, then `ENOENT mkdir ...\.local-data\pw-guard-...`. No production code is involved. After linking the existing Playwright install and creating the empty ignored directory in the snapshot, **the whole file passes: 13 / 13** (`closure-rerun-evidence-authority.xml`). Net: **no failure remains**; the two intermediate-tree failures recorded in the earlier static run (an evidence-writer inventory and the unknown-outcome reconciliation test) do not recur on the accepted tree.

Evidence: `.local-data/cc-int-evidence/closure-backend-static.xml` / `.txt`, `closure-rerun-evidence-authority.xml`. Historical qualifications are unchanged (section 12). The browser suite is not re-run on this intermediate candidate; it is run once on the frozen integrated candidate, as authorised.

## 12. Qualifications and owner decisions
1. **A real Docker image build was not run** (no runtime here); the emulation and the static guard are the evidence. Needs CI or an owner-machine build.
2. **Saved Channels footer buttons (Delete, Plot All) are a UI addition** on a frozen design, required to avoid losing saved-channel management. Delete keeps the legacy behaviour (immediate, no confirmation); say if a confirmation is wanted.
3. **Test coverage shifted:** legacy-builder specs were retired rather than rewritten (section 8); the behaviours have redesigned or backend equivalents, but the BEN5K legacy-preview error-state specs have no redesigned UI counterpart (the gate itself is backend-tested).
4. **IC-01 specs** need the coordinated runtime: with it started (31542/31543) the waveform and information-authority specs pass (18/19); the one failure (`current frequency refresh …`) needs the NF-enabled flag and was not run with it. The role-pointer, closure and kept-spec families ran on the standard runtime.
5. **Provenance is recorded only on the redesigned path**; the legacy API's bare `override` flag keeps storing exactly what it always stored (an alternative that would change the frozen baselines was not taken).
6. **Deferred follow-ups** (section 7): the duplicate saved-waveform read with "Add to Waveform", repeated short-recording timestamp labels, hover precision against the main viewport.
7. The full application-wide **backend + static** run was completed at closure (section 11). The full **browser** run was deliberately not repeated on this intermediate candidate (owner instruction); it is reserved for the frozen integrated candidate.

# Calculated Channels — C3 + Slice 2C, Stage 2: D-3 enforcement, Layout B, Settings, formulas, preflight integration

Date: 2026-12-17. Branch `feature/c3-2c-stage1-preflight-20261217`, worktree `.local-data/c3-2c-stage1`, continuing from the Stage 1 docs tip `b6852020`.
**Status: Stage 2 COMPLETE locally with focused verification and OWNER-ACCEPTED (2026-12-18; see section 14).** Nothing is pushed, merged or deployed. Input Waveforms (2D), Preview (2E), the channel lifecycle (2F) and legacy retirement (2G) are untouched. The `ccEditor=foundation` gate is retained.

## 1. Authority

[DECISION] Owner authorization (2026-12-17): Stage 1 accepted; **Layout B** selected (one compact validation status, centralized findings on demand; not Layout A, not the hybrid); D-3 power waveform-form policy approved (recorded as [DEC-227](DECISIONS.md), with a pointer under DEC-202); D-5a automatic samples-depth validation approved with performance protection; D-4b (acknowledgement persistence in created-channel provenance) stays deferred to 2F.

**Documents read in this session:** the Stage 1 record in full; AGENTS.md; the project-memory README; DEC-202 and DEC-220 (the surrounding format), the DEC-190/207/208/213/217 correspondence already tabulated in Stage 1 §1 (not re-read in full this session; relied on as recorded there and verified against code); the actual validator, preflight, form classifier, detector, evaluators and the editor modules and their specs. **Not read:** PU model sections (no per-unit mathematics touched), DEC-224/226 bodies (they live on other branches; DEC-226's plain-language rule is applied as stated in the authorization).

## 2. Identities

| | |
|---|---|
| Starting source | `b6852020` (Stage 1 docs tip); app tree `225974964aac838a20349fb69a462d943735e2ca`; `frontend/index.html` blob as at Stage 1 |
| Final source | code commit `490349c9` (tree `5b278bb0`), then the docs commit that carries this record on `feature/c3-2c-stage1-preflight-20261217` (local, unpushed) |

## 3. Recorded engineering decision

DEC-227 (see [DECISIONS.md](DECISIONS.md)): known instantaneous inputs stay eligible; known RMS or magnitude inputs are a non-overridable blocker; unknown form keeps its eligibility and needs no acknowledgement; the detector is advisory only. Evidence retained: the engine returns a numerical zero (~1e-31 MW) for RMS-magnitude inputs against 0.0433 MW for the same quantity as instantaneous waveforms.

## 4. Shared backend eligibility correction

- Two new ordered checks in `VALIDATION_CHECKS`: `power_input_form` (single-phase) and `p3_input_form` (three-phase), stage B, metadata only, after every existing check that applies to the power operations (so every configuration Create already refused keeps its first error code; pinned by test). New error `InvalidPowerInputWaveformFormError` (`invalid_power_input_waveform_form`, HTTP 400, plain-language message naming the slot and the channel — a calculated channel by its saved name, not its identifier).
- The decision uses `classify_input_form` only when `form_requires_detector` is false: the detector never runs in the blocking path or in Create.
- Preflight, Create, the legacy builder (through its existing `detail.message` path) and the redesigned editor all get the same refusal from the same check; there is no frontend policy (a static test forbids form logic in the JS).
- **Detector advisory (D-3c):** preflight only, samples depth only, only for an undeclared-form power input, only when no blocker exists, never in Create; reported as the advisories `input_form_looks_rms` / `input_form_unconfirmed`; reads a bounded slice (`MAX_SLICE_SECONDS` = 1 s).
- **Stage 1 defect fixed (disclosed):** the preflight reported `input_index` against the compacted list of assigned inputs while `facts` used slot indexes; on a draft with a gap the finding named the wrong slot. Findings now use slot indexes (test: `test_findings_on_a_draft_with_a_gap_are_reported_against_the_slot_not_the_compacted_position`).
- **Record correction:** the Stage 1 record said all six power outputs are `rms`; only the three single-phase outputs are (`derive_waveform_form`). Three-phase outputs are `unknown`; no eligibility consequence (a power output is refused as a power input by the existing type check).
- Saved channels: no existing path re-validates one (Create is the only caller); a test registers a saved power channel built from now-blocked inputs and proves it still lists, serves its waveform and is unchanged while the same inputs are refused for a new attempt.
- RMS Waveform Display: a view (`value_representation` on read endpoints), absent from the preflight contract and never read by the editor (static test). A test displays both channels as RMS through the API and shows the preflight verdict, digests, declared forms and Create are unchanged.

## 5. Layout B implementation

The accepted Operation Configuration card keeps its geometry, typography, theme tokens and resizing (the visual specs assert the card and its neighbours keep their rectangles). Structure (as shipped): heading → the existing input presenters (unchanged) → **Settings** → **Result** (unit, formula) → **one compact validation status** (chip, plus "n items to review" / "Details" disclosure) with the **centralized findings** (no per-row boxes). These sections are the last children of the operand editor, so the card keeps its accepted size and the content scrolls inside it as before; the status is **not pinned** (a pinned/sticky status and a status row above the content were tried and removed because they overlaid the inputs and broke ~30 accepted geometry specs). A new blocker or required acknowledgement opens the findings and scrolls them into view; the engineer's collapse persists until another appears. Advisories are compact quiet lines. L-L keeps its dedicated presenter: none of the new sections, no preflight request; its layout is unchanged (the scroll wrapper is `display: contents` for it). The old "Engineering validation pending." wording was removed from the generic input presenters so there is exactly one status. The footer says Preview and Create are not available yet (no misleading Preview button).

Statuses: Incomplete, Validating…, Blocked, Confirmation required, Further checks required, Configuration valid, Validation unavailable. "Ready to preview" is deliberately not used while no Preview exists. ROCOF is never called valid: the backend's `calculation_required` condition keeps it at "Further checks required".

## 6. Settings inventory (all 13 generic operations)

| Operation | Editable | Read-only resolved | Notes |
|---|---|---|---|
| Reverse Polarity, Absolute Value, Addition, Subtraction | — | — | Settings shows only the missing-sample handling |
| Multiply by Constant | constant (no default) | — | |
| RMS | nominal frequency: Recording (X Hz) preselected when usable, explicit 50/60 Hz otherwise | window "1 cycle (X ms), true RMS" | NF-3E / O-8 behaviour as the legacy builder |
| ROCOF | method, window (100/200/500/1000/2000 ms) | — | Treat Null as Zero disabled (not 0 Hz) |
| Active/Reactive/Apparent Power (1φ and 3φ) | — | nominal frequency and its provenance (from the preflight's authority), window, passive sign convention | no invented parameters |
| Every operation | **Missing samples**: Propagate Null (default), Treat Null as Zero, Estimate Missing Data (method, maximum gap in samples, local-mean radius), Require Manual Value | — | in a collapsed disclosure; opens by itself when non-default |

**Decision (stated, not asked):** missing-sample handling is common to every operation in the legacy builder and the Stage 1 inventory and part of the Create contract, so it is shown under Settings in a collapsed disclosure; Settings therefore exists for every generic operation. An unfinished estimation setting cannot be expressed, so it keeps the status "Incomplete" and sends nothing. The backend's `pchip` estimation method is accepted by the API but is not offered by the legacy builder or the inventory, so it is not offered (static test).

## 7. Dynamic formulas

Built from the draft's ordered occurrences, roles and parameters through the shared rich-label unit: `−(x)`, `|x|`, `2.5 × x` (placeholder `k` until entered; negatives parenthesised), `x₁ + x₂ + …` / `x₁ − x₂ − …` with repeated occurrences preserved, `RMS (x), 1 cycle at 50 Hz (20 ms)`, `df/dt (x), rolling linear regression, 1000 ms window`, `P = Re{ V · I* }`, `Q = Im{ … }`, `|S| = | … |` (three-phase sums the three pair products, as the evaluator does). A wrapping display area, not an input. The unit comes only from the backend's `facts.output_unit`; nothing is shown for an invalid or incomplete configuration. A system-named line-to-line input renders through the shared formatter (`expectTrueSubscripts`).

## 8. Preflight and acknowledgement integration

New modules: `calculated-channels-editor-validation.js` (the client), `-settings.js`, `-result.js`, `-findings.js`, `-validation.css`. Parameters and acknowledgements are held in the immutable draft through the existing owner (`commitSettings` bumps `editVersion`); the presenters own nothing and the client makes no engineering decision. Each request carries `{session_id, workspace_epoch, edit_version, request_generation}`; a reply is shown only if all four still match; in-flight requests are cancelled; a transport or echo failure shows "Validation unavailable" (never valid) with no automatic retry. Acknowledgement wording is keyed by the backend's own acknowledgement ids (phase pairing, voltage reference, RMS override, ROCOF Undefined); the digest, not the checkbox, decides; a stale digest unticks the box with a note. A known incompatible ROCOF quantity (`detail.status = not_frequency`) has no acknowledgement. Nothing is pre-ticked. No reason code or API flag name is ever shown.

## 9. Validation execution policy and measured behaviour (D-5a)

Immediate structural checks (client) → metadata-depth preflight on each committed change → one samples-depth preflight when the configuration is complete, metadata showed nothing to fix and sample checks are still pending → Preview/Create (later slices). Typing is debounced (450 ms; Enter/blur commit immediately); selects commit at once; rapid edits collapse to the newest; identical requests are not repeated; presentation-only interactions (search, filter, sort, expand, resize, theme, focus, aliases) never ask. Evidence changes (a recording frequency, a calibration, a source) re-ask through a fingerprint of the assigned inputs.

**Measured** (synthetic recordings, this laptop only; real owner recordings and a large catalogue were not measured):

| What | Result |
|---|---|
| Backend, 500,000 samples at 5 kHz, metadata depth, power (declared forms) | 0.9 ms single-phase, 3.0 ms three-phase; the form checks read no sample and add nothing measurable (Stage 1: 1.2 / 2.0 ms) |
| Backend, samples depth, declared forms | 4.8 ms / 7.3 ms (unchanged from Stage 1) |
| Backend, samples depth, undeclared form (advisory detector runs) | 47.5 ms single-phase, 176.9 ms three-phase, measured under `tracemalloc` (which inflates numpy allocation); peak extra memory 8.6 MB. Create is unchanged at ~296 ms / 125 MB |
| The detector alone (bounded one-second slice) | 3.1 ms at 10,000 samples, 3.2 ms at 50,000, 5.8 ms at 500,000, 20.6 ms at 3,000,000: record length barely matters |
| Browser round trip on the 6,000-sample UAT recordings (loopback) | metadata 9–11 ms, samples 17–31 ms per request |
| Requests (real browser, real backend) | none for an empty draft; one metadata request per committed change (plus one samples request only when sample checks remain); "125" typed at 40 ms per key = one request; five rapid commits = one; replacing an input = one; search, filter, sort, expand/collapse, resize (pointer-free keyboard handle and viewport), theme, focus and aliases = zero; leaving before the debounce fires = zero; a late reply for an older edit is discarded and a held request is cancelled; a 500 shows "Validation unavailable" with no retry |

Evidence: `.local-data/c3-2c-stage1-evidence/stage2_power_form_cost_probe.*`, `stage2_detector_cost_vs_length.output.txt` (local, not in Git).

## 10. Exact changed files

**Production (backend):** `app/services/calculated_channel_service.py` (two checks, `_power_form_refusal`, table entries), `app/services/calculated_channel_preflight.py` (slot indexes, advisory detector), `app/services/errors.py` (`InvalidPowerInputWaveformFormError`), `app/api/v1/calculated_channels.py` (400 mapping).
**Production (frontend):** new `calculated-channels-editor-validation.js` (preflight client), `-settings.js`, `-result.js`, `-findings.js`, `-validation.css`; changed `calculated-channels-editor.js` (draft settings, commands, wiring), `-operands.js` and `-power.js` (the removed "Engineering validation pending." wording), `index.html` (markup inside the operand editor, stylesheet and script tags, footer note).
**Tests added:** `backend/tests/test_power_waveform_form_policy.py` (86), `backend/tests/test_frontend_calculated_validation_editor.py` (13), `browser-tests/calculated-channels-validation.spec.js`, `calculated-channels-validation-visual.spec.js`, `support/calculated_channels_validation.js`.
**Existing tests changed deliberately:** `test_calculated_channel_preflight.py` (the pinned "declared-RMS power input accepted" test inverted; one samples-scan assertion gained the advisory scan), `test_browser_evidence_output_authority.py` (registers the new evidence writers), and browser specs: `operands`, `assignment-control`, `power-assignment`, `power-performance`, `power-selection`, `three-phase-assignment`, `three-phase-performance`, `three-phase-visual`, `rocof-quantity`, `operations`, `editor` (request collectors now ignore the editor's own preflight/frequency reads; removed-wording assertions; the Settings selects and the Stage 2 listener are excluded or counted: `editor-layout` 32 to 33 listeners = the recording-frequency notification), `three-phase-discovery` (assignment still has no acknowledgement; the acknowledgement checkboxes live only in Findings).
**Documentation:** this record, DEC-227 and its DEC-202 pointer, the Stage 1 record's D-3 lines, CURRENT_STATE, HANDOFF.

## 11. Focused verification

| Run | Result |
|---|---|
| Backend: calculated-channel, preflight, power (1φ/3φ), RMS, NF, Line-to-Line and PU-guard suites plus **every** `test_frontend_*` static suite, `test_user_facing_copy`, the browser-evidence authority and the Stage 1 guard files (the two corrected NF/RMS inventories) | **5,443 passed, 0 failed, 0 skipped** (an earlier pre-frontend run of the backend subset: 3,102 / 0) |
| New backend tests | 86 policy tests (matrix over every slot, precedence, calculated and derived inputs, detector, numerical evidence against a closed-form oracle, saved channels, display mode, slot indexes) and 13 static guards; the 170 Stage 1 preflight tests retained |
| Browser, whole `calculated-channel*` family (final pass, local Playwright, one worker, default ports) | **288 passed, 14 failed.** Attribution by each failure's own error, not by a baseline comparison (see the disclosure): `ic01` ×6, `information-authority:108`, `waveform-context` ×2, `waveform` ×2 and `integrated:32` fail because those specs read `PW_BACKEND_PORT`/`PW_FRONTEND_PORT` (defaults 31542/31543/31545: connection refused, or `http://127.0.0.1:undefined`); `operations:68` hit the Calculator endpoint. **Re-run of those six files with `PW_BACKEND_PORT=8000 PW_FRONTEND_PORT=8101`: 29 passed, 2 failed** — the two that need the dedicated IC-01 runtime (`ic01:104` on 31545 and `ic01:168`, the pinned main HTML that only `ic01_runtime.py` serves). The 14th (`three-phase-discovery` L123) was the one assertion this stage legitimately changed (acknowledgement checkboxes now exist, in Findings) and passes after its update (9/9) |
| Real-browser behaviours added | all 13 operations (settings, formulas, statuses), single-phase power, request behaviour, stale replies, backend failure, L-L isolation, missing-sample handling, three-phase acknowledgement lifecycle, RMS-input blocker, legacy builder message, ROCOF presentation, Light/Dark at 1440 and 1100, long wrapping formula, formatter notation |
| Owner-URL smoke | through the real Configure Operation button on the private runtime, Light and Dark, with the UAT samples: single-phase valid, blocked RMS input (plain message naming the saved channel), three-phase confirmation then valid, ROCOF; zero page errors |
| Also run | `text-spacing.spec.js` (5/5, the rich-label spacing guard) |
| **Not run** | the application-wide backend and browser suites (not authorised in this checkpoint); the two IC-01-runtime specs (`ic01:104`, `ic01:168`); Firefox/WebKit; real owner recordings |
| **Disclosure** | two leftover servers from my first (stopped) browser run are still listening: uvicorn on `127.0.0.1:8000` (PID 34548, running the c3-2c-stage1 backend as it was at that moment, before two late backend edits) and `http.server` on `127.0.0.1:8101` (PID 16380, serving the c3-2c-stage1 frontend). Playwright's `reuseExistingServer` reused them in later runs, so: (a) the browser results that depend on backend behaviour ran against that earlier backend (the later edits — a calculated input named by its saved name, and a variable-shadowing slip that garbled the slot wording — are covered by the backend tests and were verified on the fresh UAT runtime); (b) **an attempted IC03 baseline comparison from the `calculated-channels-ic03` worktree was contaminated** (it ran the Stage 2 frontend and backend through those same servers), so it is **not** used as evidence anywhere in this record; (c) any Playwright run in any worktree will silently reuse them until they are stopped. I was denied stopping them; the owner is asked to stop them or approve it |

## 12. Owner UAT

**Owner URL (verified through the real Configure Operation button, not a bare URL):** `http://127.0.0.1:31661/index.html?ccEditor=foundation` (backend `http://127.0.0.1:31660/health`). Private, loopback-only, ephemeral workspace state; ports chosen to avoid 8000/8101, 8102/8200 and the earlier 31650/31651. Stop with `python browser-tests/support/ic01_runtime.py stop --backend-port 31660 --frontend-port 31661` from the worktree.

**Sample recordings** (synthetic, upload them with Recording Details > Upload): `.local-data/c3-2c-stage2-uat/samples/` — `uat-1-single-phase` (VA, VB, IA, FREQ and `VA_RMS_SERIES`, a steady magnitude series), `uat-2-three-phase-named` (`KPDN1 VR/VY/VB/IR/IY/IB`), `uat-3-three-phase-generic` (`CH1`…`CH6`, no phase or reference evidence).

**Checklist (Calculated Channels > choose an operation > Configure Operation):**
1. *Reverse Polarity, Absolute Value*: input VA; formula `−(VA)` / `|VA|`; status "Configuration valid"; only "Missing samples" under Settings.
2. *Multiply by Constant*: status "Incomplete" and formula `k × VA` until you type a constant; type 2.5 and watch the formula (`2.5 × VA`) and one request after you stop typing; try −3.
3. *Addition / Subtraction*: add VA, VB, VA; formula keeps order and repeats; reorder with the arrows.
4. *RMS*: nominal frequency defaults to "Recording (50 Hz)"; choose 60 Hz and watch the formula and window.
5. *ROCOF*: input FREQ; method/window; status stays "Further checks required" (decided when the preview is calculated); "Treat Null as Zero" is disabled.
6. *Active/Reactive/Apparent Power*: roles Voltage = VA, Current = IA; read-only frequency/window/sign convention; formula `P = Re{ VA · IA* }`; unit MW/Mvar/MVA. Then use `VA_RMS_SERIES` as the voltage: expect a quiet advisory that it looks like an RMS series (not a blocker).
7. *Blocked known-RMS input*: with the legacy builder ("Use existing editor") create an RMS channel from VA, then use it as the power voltage input in the new editor: status "Blocked", plain message naming that channel, no checkbox; replace it with VA and it clears.
8. *Three-phase power*: with `uat-2` the set is accepted without confirmation; with `uat-3` (assign roles manually) the status is "Confirmation required" and the Findings open by themselves with two checkboxes; tick both for "Configuration valid"; replace an input and watch both boxes clear with "Confirm again". Check the card scrolls inside itself and the formula wraps.
9. *Missing samples*: expand it, choose Estimate Missing Data: status "Incomplete" until a method and a maximum gap are given; Local Mean asks for a radius.
10. *Line-to-Line Voltage*: unchanged dedicated presenter; none of the new sections.
11. *Presentation only*: search, filter, resize, theme (Light/Dark) and aliases must not change the status or trigger a validation (the Network tab shows no new `/preflight` requests).
12. *Crowded card*: with the six-role three-phase configuration at about 1100 px wide, judge whether the status chip is visible enough where it sits (after Result, not pinned); say if you want it moved or pinned.
13. Report anything unclear about the wording; Preview and Create are intentionally absent.

**Verified before handoff on the UAT runtime (headless, Light and Dark):** ROCOF with `FREQ` settles at "Further checks required" (one finding: decided when the preview is calculated); the named `uat-2` three-phase set (assigned role by role) is "Configuration valid" with no findings and no confirmation; the generic `uat-3` set asks for both confirmations. **Screenshots:** `.local-data/c3-2c-stage2-uat/screens/` (single-phase, blocked RMS input, three-phase confirmation and valid, ROCOF; Light and Dark) and the validation-visual evidence run `.local-data/c3-2c-stage1/.local-data/pw-c3s2-1217224449/out/` (three-phase confirmation/valid, blocked and long formula at 1440 and 1100, Light and Dark).

## 13. Remaining limitations and readiness for Slice 2D

- Preview, Create, edit/clone, Input Waveforms and legacy retirement are not implemented; the status "Configuration valid" is a statement about completed preflight checks, not a promise that evaluation will succeed.
- A change to a recording's calibration or nominal frequency re-asks the preflight (fingerprint / event); other evidence changes (for example a re-timed recording) are re-validated at Preview/Create.
- The detector advisory is unverified against real owner recordings (synthetic probes only), which is why it is advisory.
- Frontend scripts and the stylesheet are not copied by `frontend/Dockerfile` (it copies only `index.html`, config, theme, vendor and assets). That gap pre-dates this stage (every `calculated-channels-*` file since IC01); it is not fixed here and no deployment is authorised.
- Ready for **Slice 2D (Input Waveforms)**: the findings/status area, settings and the preflight client are independent of the waveform cards.

## 14. Owner acceptance and closure (2026-12-18)

[ACCEPTED] The owner's final C3 + Slice 2C Stage 2 UAT **passed** (2026-12-18) and authorized local acceptance closure and Slice 2D. This section is the closure record; sections 1-13 above are unchanged history.

**Accepted baseline (verified 2026-12-18):** branch `feature/c3-2c-stage1-preflight-20261217`, worktree `.local-data/c3-2c-stage1`, worktree clean, HEAD (the Stage 2 docs tip) `de3c012ee80498522ebc4f0e8f402618fa1dff30` over the code commit `490349c9`.

| Fingerprint | Value |
|---|---|
| Source tree at the Stage 2 docs tip | `8527788d7c78c0071bfada7da35f33834cca4e4d` |
| Source tree at the Stage 2 code commit `490349c9` | `5b278bb01e2e2421d32eeea44f3ba83abbfe57f4` |
| `backend/app` tree | `35aed826cb40fde6c61e1644d06e5fa7935ad7d7` |
| `frontend` tree | `272ee6d466d40b0d906840d7576ecd6b1aaa2d15` |
| `frontend/index.html` blob | `bd9d399b0bae995584afc202140aba51958c09aa` |
| Upstream | `origin/main` = `930c7824` (PR #24); this branch is 29 commits ahead and 0 behind it after `git fetch origin`; nothing was integrated |

**The two IC-01-specific browser tests are resolved.** `calculated-channels-ic01.spec.js` `default isolated runtime keeps both NF gates closed` (L104) passes on the default-gates IC-01 runtime (backend 31544, frontend 31545); `hidden legacy manager request behaviour is compared with the pinned main HTML` (L168) passes on an IC-01 runtime on 8000/8101 started with `--nf-enabled --ben5k-enabled` (that spec's pinned-main fixture hard-codes the frontend port 8101). Both ran one at a time through `ic01_runtime.py` started from this worktree with `PW_BACKEND_PORT`/`PW_FRONTEND_PORT` set, a fresh private `PW_EVIDENCE_RUN_ROOT/ID` and `--output` inside that run; the three runtimes were then stopped through `ic01_runtime.py stop`. The prerequisites are: ports free first, a worktree-local runtime (its frontend directory is the worktree's), and the evidence output directory inside the run. Pinned Stage 2 totals are otherwise unchanged: 288 passed / 14 failed in the family run, of which 13 were environmental or port-bound and 1 was a legitimately updated assertion; with the two above resolved no Stage 2 failure remains unexplained.

**Previous qualifications are preserved, not rewritten.** The IC03 baseline comparison attempted during Stage 2 ran through the leftover servers and is withdrawn: it is **not** evidence anywhere. The browser family result was not an application-wide run; the application-wide backend and browser suites were not run; Firefox/WebKit and real owner recordings were not exercised; the detector advisory remains unverified against real owner recordings.

**Orphaned servers: identity verified, then terminated (authorized).** Not blindly by PID. Before stopping them, `Win32_Process` showed uvicorn PID 34548 (`--port 8000`, child of venv launcher 40264) and `http.server` PID 16380 (`--port 8101`, child of venv launcher 35748), both created 2026-12-17 21:16, together with the Playwright runner `node` PID 37240 (parent shell 40552) whose command line listed the `calculated-channel*` specs of my stopped run. Corroboration: port 8101 served `calculated-channels-editor-validation.js` (a file that exists only in this worktree) and port 8000's OpenAPI contained the Stage 2 `preflight` route; no connection was established to either port, and no other test process was running. Exactly those six PIDs were stopped; the Stage 2 UAT runtime (backend 31660, frontend 31661, PID 39312) was stopped through its documented `ic01_runtime.py stop`. Afterwards ports 8000, 8101, 31542-31545, 31660 and 31661 were free.

**Deployment-readiness prerequisite (record only; not fixed here; nothing deployed).** `frontend/Dockerfile` copies only `index.html`, `config.js`, theme files, `waveform-prototype.html`, `vendor/` and `assets/`. It copies **none** of the `calculated-channels-*` scripts or stylesheets that `index.html` references (23 `<script>`/`<link>` references; 23 files at this baseline: `calculated-channels-{editor,editor-context,editor-findings,editor-layout,editor-navigator,editor-operands,editor-power,editor-result,editor-settings,editor-validation,information,layout,navigator,operations,shell,waveform}.js` and the `-editor`, `-editor-context`, `-editor-navigator`, `-editor-operands`, `-editor-power`, `-editor-validation` and `-shell` stylesheets). Any built image would therefore 404 every one of them and the Calculated Channels page would not work. **Mandatory before any deployment of this line:** copy every `calculated-channels-*` asset (a glob copy such as `COPY calculated-channels-* /usr/share/nginx/html/`, or equivalent) and add a static test that every `<script src>`/`<link href>` in `index.html` that is a local file is copied by the Dockerfile. This pre-dates Stage 2 (every `calculated-channels-*` file since IC01) and includes every file later slices add. It is listed here, in CURRENT_STATE and in HANDOFF as a deployment-readiness blocker.

## Governance compliance statement

Documents consulted: section 1. Established decisions preserved: DEC-190 follow-up (no escape hatch for known incompatible quantities), DEC-207 (assignments never proof; nothing pre-ticked), DEC-208 acknowledgements, DEC-213 gate, DEC-217 frequency authority, DEC-226 plain language, the electrical-notation convention, DEC-118 (formula names come from the shared formatter). Approved decision amendments: DEC-227 (owner-approved D-3) and its DEC-202 pointer; no other policy changed. Existing tests changed deliberately: the Stage 1 test that pinned "declared-RMS power input is accepted" was inverted (not weakened); one Stage 1 sample-scan assertion gained the advisory detector scan; five browser assertions about the removed "Engineering validation pending." wording and the "no request at all" collectors were updated to the Stage 2 behaviour (C1 still makes no *other* request). Unresolved conflicts: none. Deviations from scope: none (no Input Waveforms, Preview, Create, lifecycle, legacy retirement, push or deployment).

# RMS display mode — R5: OpenAPI description, final verification, integration readiness

**Date:** 2026-12-02
**Branch / worktree:** `feature/rms-display-r5-final-verification`, `D:\Programming\oruxa-powerwave\.local-data\rms-r5`, stacked on R4 (`fb8daf4` / docs `9ab0f64`). Baseline `origin/main` is `f120f9b` (re-fetched; the lineage's merge base is exactly `f120f9b`).
**Status:** implemented and verified locally. **Not pushed, merged or deployed.** Stopped for the owner's final R5 acceptance review. PROD was not inspected or touched; RMS is not enabled there.
**Authority:** the owner's "RMS R4 Acceptance and R5 Final Verification" and "RMS R5 — Interim Review and Outstanding UI Decisions" (2026-12-02).

Labels follow the project convention: **[FACT]** verified, **[PROPOSAL]** not yet decided, **[OPEN]** needs an owner decision.

---

## 1. R4 acceptance, as recorded

R4 is **accepted with the owner's qualifications**: D1, D2, D3 and D7 as implemented; the request coordination (RMS-only scheduler, two in flight, bounded `Retry-After` retry); LS-01..LS-10 as implemented; the adapted keyboard (Tab order) test; the adapted Per-Unit synchronisation test **with the annotation-obstruction qualification** (resolved below: the test interaction is restored to its original form). The loading-state owner UAT rows (UAT-LS-1..9) stay **not yet verified by the owner**.

## 2. What R5 changed

| Area | Files | Nature |
|---|---|---|
| OpenAPI description of RMS responses | `backend/app/api/v1/rms_display_openapi.py` (new), `backend/app/main.py` (one call) | documentation only |
| Annotation default placement | `frontend/index.html` (`wwSettleNewAnnotationBox`, two call sites) | frontend, creation time only |
| RMS release visibility | `frontend/index.html`, `frontend/config.js`, `frontend/docker-entrypoint.d/10-powerwave-config.sh` | frontend + runtime config |
| Tests | `backend/tests/test_rms_display_openapi.py` (26), `test_rms_display_call_path_guard.py` (inventory), `test_frontend_entrypoint.py`, `test_frontend_nf2_release_gate.py`, `browser-tests/annotation_default_placement.spec.js` (8), `browser-tests/rms_waveform_toggle.spec.js` (+9), `browser-tests/per-unit-display-synchronization.spec.js` (restored) | see section 7 |

**No engine, kernel, detector, cache, governor, limit, endpoint behaviour, compose or PROD change.** The OpenAPI module adds no runtime behaviour to any response.

## 3. OpenAPI description (disposition: done)

**[FACT]** The eight display operations (source and calculated: waveform GET, cursor-values, peak-values, annotation-anchor) now describe `value_representation=rms`:

- each documented RMS response is a subclass of the **unchanged native response model** that adds only the optional `display_representation` member (its `unavailable_reason`, `a_unavailable_reason`, `b_unavailable_reason` members live inside it, as the real responses have them). The `200` response is `anyOf [native schema, RMS variant]`, so a native client sees exactly the schema it always had;
- the typed refusals are documented: `403 rms_display_not_released`, `422 rms_too_large` (beside the standard validation error), `503 rms_busy` **with its `Retry-After` header**, and `500 rms_computation_failed`, all with the same `{"detail": {"code", "message"}}` envelope the API already uses;
- operations are selected from the generated document, not from the route table, so the description cannot drift from what the document declares (FastAPI 0.139 nests included routers).

**Compatibility proof.** `tests/test_rms_display_openapi.py` (26 tests): the native response schemas, parameters and request bodies are identical to the document the application generated before the description existed; only the eight operations differ; the variants add only the optional member; real RMS, native, calculated and refusal responses validate against the documented schemas; a native response is byte for byte unchanged and carries none of the RMS members. The reviewed `value_representation` inventory guard lists the new module with its reason.

## 4. Annotation obstruction (finding and disposition)

**Finding [FACT].** A new Callout or Peak box is created at a stored offset of `{x: 80, y: -60}` from its anchor and lives in the annotation overlay (z-index 15), above the pane header (z-index 4). For an anchor near the top of a pane (a maximum peak, or a callout on a crest, is exactly that) the default box lands over the pane header and can cover the pane name, ENG/PU, Waveform/RMS and the Y buttons. R4 widened the header with the Waveform/RMS control, which made the existing behaviour show up in the Per-Unit synchronisation test (the drawer narrows the pane). The measured behaviour is reproduced by `annotation_default_placement.spec.js`: with the correction disabled, **all six header-obstruction cases fail** (wide window, narrow window with the Annotations drawer open, very narrow window with the drawer open; callout and peak).

**Correction [FACT] (owner-approved scope).** `wwSettleNewAnnotationBox()` runs once, when a Callout or Peak is created. If the default box would cover the pane identity or the header tools, the stored relative offset's `y` is changed so the box sits straight below the header (6 px clearance, clamped to the bottom of the plotting area); `x` stays 80. Everything else is untouched:

- a default that fits is left **exactly** at `{80, -60}` (tested);
- the anchor, the sample, the measured value and the leader line are unchanged: the leader still ends at the anchor (tested, within 1.5 px);
- an annotation the engineer has positioned is never visited, because the function runs at creation only (tested: a manually positioned box keeps its offset across a re-layout and a later creation);
- the existing placement architecture is reused (the relative `boxOffset` and `wwUpdateAnnotation`); there is no new placement model, no general annotation redesign and no change to dragging.

**Verification.** Eight new browser tests: both kinds × three widths (1500 px; 760 px with the drawer; 560 px with the drawer) assert no overlap with identity, ENG, PU, Waveform, RMS or Y buttons, that every header control still receives the click at its centre, `x` unchanged, anchor/leader meaning; plus the fits-so-unchanged test and the manual-position test. A **negative control** (correction disabled) fails the six obstruction cases and the correction restores them.

**Original Per-Unit synchronisation test restored [FACT].** `browser-tests/per-unit-display-synchronization.spec.js` is again identical to `f120f9b`: it no longer closes the Annotations drawer before switching ENG/PU.

**Separate observation [FACT, not changed].** At about 560 px with the Annotations drawer open, the **drawer itself** (a fixed overlay) covers the right-hand Y buttons of a pane, with or without any annotation (probe: no annotation created). That is existing drawer behaviour, not an annotation box and not the subject of this correction; it was not changed (no general WUI redesign). Recorded in the WUI backlog ([BACKLOG_ANNOTATIONS_DRAWER_NARROW_WIDTH_OBSTRUCTION_2026-12-02.md](BACKLOG_ANNOTATIONS_DRAWER_NARROW_WIDTH_OBSTRUCTION_2026-12-02.md)); **not resolved within R5** (owner decision).

## 5. RMS release visibility (disposition: done)

**Requirement (owner).** The Waveform/RMS control must not appear where the RMS display is unreleased; reuse the established frontend feature-flag mechanism; derive visibility from the existing backend release policy; no competing release authority; keep the HTTP 403.

**[FACT]**

- **Mechanism.** The page reads `window.POWERWAVE_CONFIG.featureFlags.rmsDisplay === true` (strict boolean; default closed). The container entrypoint emits it with the **same rule as the backend** — `Settings.rms_display_released`: any environment but `production`, or production with `RMS_DISPLAY_PRODUCTION_LIMITS_APPROVED` an explicit `1`/`true`/`yes` — normalising the environment name (trim, lower-case) and the approval value exactly as `load_settings` does. The Nominal Frequency flag and this one share one `featureFlags` object.
- **One authority.** `tests/test_frontend_entrypoint.py::TestRmsDisplayReleaseFlag` runs the real entrypoint over an environment × approval matrix (including `Production`, ` production `, `staging`, `test`, empty, and the approval spellings) and compares the emitted flag with `load_settings(...).rms_display_released` for the same inputs (33 cases). The two cannot drift apart unnoticed.
- **Enforcement unchanged.** The backend still answers an unreleased request with HTTP 403 `rms_display_not_released`. If the page receives that answer anyway (a stale or hand-edited configuration), it hides the control on every pane, returns the pane to recorded values and says "RMS is not available in this environment. Showing recorded values."
- **Environments.** The checked-in `frontend/config.js` (a local development session) carries `featureFlags: { rmsDisplay: true }`; DEV (`ENVIRONMENT=development`, `compose.dev.yaml`) emits it **with no environment change**; PROD (`ENVIRONMENT=production`, `compose.prod.yaml`, no approval variable) emits **no flag at all** and shows no control. No compose file, PROD configuration or secret was read or changed; PROD was not inspected.
- **Adapted pinned tests (reported, minimal).** `test_frontend_entrypoint.py` and `test_frontend_nf2_release_gate.py` asserted that the generated/checked-in configuration contained no `featureFlags` unless the NF variable was set. They now assert that `nominalFrequencyOverride` is absent (the NF behaviour they protect is unchanged) and that the only flag in the checked-in file is `rmsDisplay: true`. The NF emit-guard test now anchors on the NF flag itself.

**Browser tests (local).** Control shown with the checked-in (development) configuration on every eligible pane; **hidden** — no control, not keyboard-reachable, no RMS request, identity/ENG-PU/Y buttons untouched — with no flags, an empty flag object, `rmsDisplay: false`, the string `"true"`, and the NF-only flag; a 403 `rms_display_not_released` hides the control everywhere.

## 6. Waveform → RMS → Waveform preservation (disposition: done)

**[FACT]** `rms_waveform_toggle.spec.js`: on a zoomed Voltage pane, RMS is selected (the traces really change), then Waveform is selected again; the recorded sample values and times of every channel, the Plotly trace data, the channel names and units, and the X viewport are **bit-identical** to the values before the first toggle, and the per-channel representation is "as recorded" again.

## 7. Regression and verification

### 7.1 Final combined regressions (run before the two approved corrections, on the R4 code plus the OpenAPI module)

| Suite | Result |
|---|---|
| Combined backend (whole backend suite, `c77fe21` content) | **17,429 passed, 411 skipped, 0 unexplained failures.** The single failure of the first run was the new module missing from the reviewed `value_representation` inventory; fixed in `c77fe21` and re-run green. |
| Combined browser (the whole suite, 1,916 tests, 4.9 h, `c77fe21` content) | **1,899 passed, 9 skipped, 8 failed.** |

**Reconciliation of the 8 browser failures against `f120f9b`** (the same specs re-run on a clean checkout of `f120f9b`, own servers):

| Failure | `f120f9b` | Classification (owner-accepted) |
|---|---|---|
| `data-issues-estimate-fill.spec.js:32` and `:208`, `data-issues-panel.spec.js:27` and `:193`, `data-preparation-sticky-header.spec.js:50`, `sampling-rate-format.spec.js:24` | **fail identically** (reproduced) | **Six reproduced baseline failures** (the accepted CSV/Excel backlog), unrelated to RMS: accepted |
| `distance_protection_analysis.spec.js:574` (Mho circle geometry), `pulu-auto-reference.spec.js:605` (PULU-09) | pass on `f120f9b`; both **pass when run alone on the R5 tree** | **Unreproduced observations**, suspected timing or load-related causes (4.9 h run). **Not** confirmed pre-existing failures and not confirmed regressions; retained as observations |

**Genuine new regressions: none identified.**

### 7.2 Focused verification after the two approved corrections

Scope-based, as the owner asked (the full combined regression was **not** repeated): the corrections touch the annotation creation path, the pane-header control visibility, the runtime configuration and the entrypoint.

| Run | Result |
|---|---|
| Backend: every `tests/test_frontend_*.py` static guard (includes the entrypoint/NF-2 gate tests and the 33-case release matrix) + RMS call-path guard + OpenAPI tests | **2,379 passed, 0 failed** |
| Browser (170 tests): `annotation_default_placement` (8), `rms_waveform_toggle` (24), annotation-creating specs (`calculated-current-manual-pu`, `per-unit-display-synchronization` — **original interaction restored**, `per-unit-reference-safety`, `event-reconstruction-annotations`), every `waveform-*` spec, `auto-pu-import`, the config-flag specs (`nf2_*`, `nf3c_*`, `nf3e-*`), `smoke` | **168 passed, 1 skipped, 1 failed** |

**The one focused browser failure** is `nf2_recording_details_nominal_frequency.spec.js:170` ("declared, assumed, unusable, editing and Manual carry no paragraph…"): its upload helper reads the recording count right after a page reload and expects `known + 1`; it received 2 because the earlier recording of the same workspace had not been listed yet when `known` was read (an upload-helper race, not an NF or RMS behaviour). **It fails identically on a clean `f120f9b`** (run on its own servers: 1 failed / 40 passed; on the R5 tree 1 failed / 40 passed, then 2 failed / 39 passed — the second test is the same helper). It passed in the 4.9 h combined run, so it is timing-dependent. Classification: **reproduced on the baseline, not a regression of this work**; recorded as a further baseline observation for its own owner (the helper should wait for the list to settle before counting). No change was made to it.

**Qualifications.** The specs that replace `config.js` for unrelated reasons (calculator, distance, impedance, relay import, calculated-channel null handling) were not re-run: they set their own configuration and never use the RMS control, so the visibility flag cannot affect them; the full combined run above already covered them on the pre-correction code. The complete suite remains the pre-merge CI gate on Linux.

### 7.3 Verification matrix — full RMS path

| Path element | Evidence |
|---|---|
| Eligibility (R1) | backend eligibility suites in the combined run; browser: ineligible channels stay as recorded and are labelled |
| Caching and resource protection (R3) | backend cache/governor/limits suites; browser: six-channel cold/warm, busy retry/exhaustion, 422 per channel |
| Waveform / cursor / peak / annotation consistency | backend R2 endpoint suites; browser: cursor values RMS, peak/callout follow the representation |
| ENG / PU | independence test (control), PU synchronisation suites |
| Effective nominal frequency | browser: Manual 60 Hz refreshes an RMS pane; chip and tooltip report frequency and origin |
| Request coordination | in-page concurrency counter (never above 2), cancellation by Waveform, rapid toggling |
| Loading animation | LS-01..LS-10 browser tests; owner UAT rows still outstanding |
| Busy / failure recovery | 503 retry/exhaustion revert, 500 revert, 403 release hide |
| Original sample preservation | native-request guard (no representation field) and the new Waveform→RMS→Waveform exact test |
| OpenAPI | 26 tests |
| Release visibility | entrypoint matrix + browser enabled/disabled states |
| Annotation placement | 8 browser tests with a negative control |

## 8. Functional candidate and qualifications

**Functional candidate: `1727a23`** (branch `feature/rms-display-r5-final-verification`; OpenAPI `847a62a`, guard inventory `c77fe21`, R4 `fb8daf4`; baseline `origin/main` `f120f9b`). The documentation commit follows it. Qualifications to carry into the owner's review:

- the full combined regressions of 7.1 ran before the two approved UI corrections; the corrections were verified by the scoped runs of 7.2 (not repeated in full, by the owner's instruction);
- six baseline browser failures are pre-existing on `f120f9b` and unrelated; they remain open for their own owners;
- the R3 admission estimates (128/58/20 bytes per sample) were verified on Windows only — the Linux/VPS re-check is part of the DEV plan;
- realistic-length latency at DEV scale is not measured (workstation figures only) — the DEV performance plan covers it, after deployment, with the owner supplying read-only VPS resource measurements (no credentials requested or used here);
- the UAT rows (UAT-LS-1..9, A–E) are **not yet verified by the owner**; nothing is marked passed.

## 9. Pull Request and DEV readiness

See [RMS_DISPLAY_DEV_INTEGRATION_AND_PERFORMANCE_PLAN_2026-12-02.md](RMS_DISPLAY_DEV_INTEGRATION_AND_PERFORMANCE_PLAN_2026-12-02.md): one history-preserving Pull Request (merge commit, no squash) from `feature/rms-display-r5-final-verification` into `main` (`f120f9b`), the DEV route, rollback, the retained resource limits, and the controlled DEV performance plan. The owner UAT checklist is [RMS_WAVEFORM_TOGGLE_OWNER_UAT_CHECKLIST_2026-12-02.md](RMS_WAVEFORM_TOGGLE_OWNER_UAT_CHECKLIST_2026-12-02.md); the consolidated Nominal Frequency follow-up UAT runs after it. **Nothing is pushed, merged or deployed**; each of those waits for the owner.

## 10. Remaining limitations and open items

- The Annotations drawer's overlay of the right-hand Y buttons at narrow widths is in the WUI backlog (section 4); not resolved within R5.
- `nf2_recording_details_nominal_frequency.spec.js:170` / `:194` fail intermittently on `f120f9b` too (upload-helper race, section 7.2); the Mho (`distance_protection_analysis.spec.js:574`) and PULU-09 failures of the combined run remain unreproduced observations.
- Irregular-sampling RMS slows other requests while it runs (documented, cap 1,000,000 samples retained).
- Cold six-channel latency on realistic lengths is unmeasured on DEV; the scheduler already respects the eligibility limit.
- The correction places a **new** box only; an annotation that later moves under the header (a Peak follows its trace as the viewport changes) is not repositioned — by the owner's scope.
- F-1 is untouched; no chunked RMS; no limit changed.

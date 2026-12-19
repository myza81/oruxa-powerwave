# D3-S0 to D3-S3 — independent (Codex) review package

Prepared 2026-12-16; **updated 2026-12-19 (section 8)**. Status: **review cycle closed 2026-12-19: the independent re-review found the three original findings resolved and no new blocking finding; the owner accepted D3 technically at `69ffb433` to proceed towards standalone DEV UAT, subject to Linux CI and deployment safety checks (see `D3_REREVIEW_CLOSURE_AND_DEV_RELEASE_PREPARATION_2026-12-19.md`).** Documentation only; nothing is published, merged or deployed. The wording below is the review request as issued and is kept as written.

> **2026-12-19.** Codex reviewed D3-S0 to D3-S3 at `7dfe89c8` and reported three findings. They are corrected in the commits listed in section 8, and the review target is now the branch tip (range `7dfe89c8..tip`) together with the baseline in section 1. Read `D3_S3_HARDENING_2026-12-19.md` first.

## 1. Pinned baseline

| Item | Value |
|---|---|
| Review baseline (verified implementation) | `ac2722166674a50619fdf5063e35a7c1b5c30377` |
| Branch | `feature/d3-s0-s1-timing-foundation-20261214` (local; **not on `origin`**) |
| Worktree | `.local-data/d3-s1` |
| Diff base (the live DEV code) | `a964f1fed819fc4d382bcff36feb05dbd11446ef` (`uat/dev-ltr23-20261214`) |
| Range | `a964f1fe..ac272216`, 6 commits, linear, 54 files, +3,384 / −75 |
| Trees at the baseline | `backend/app` `44b55846e1cbb8b79f4046c6c716ce8267c1ceba`, `frontend` `de11f7c21d283540697287256684fbe4f1a9883d` (DEV today: `f2c136b9…` and `5a8f458f…`) |
| Offline copy | a verified `git bundle` of the range (prerequisite `a964f1fe`); location and checksum are in the preparation report, not committed |

The reviewer reviews **exactly `ac272216`** as the verified production-code baseline, plus two follow-up commits (section 2): the test-only correction `fb54424f` (one line of one browser spec) and the scanner allowance `7dfe89c8` (the publication scanner and its test file). Neither touches `backend/app` or `frontend`; `git diff ac272216 7dfe89c8 --stat` shows exactly three files: that spec, `scripts/publication_confidentiality_scan.py` and `backend/tests/test_publication_scanner_s9.py`. A later correction is a new commit with a new SHA and does not silently replace the baseline; the reviewer is asked not to commit to the branch.

## 2. Commits

| Slice | SHA | Scope | Production files |
|---|---|---|---|
| D3-S0 | `8a5e977b7b1b143232cba9f218723937c45af25b` | Golden baseline and reader inventory on unchanged production code | none (tests, `golden.json`) |
| D3-S1 | `069399569d819d06689f77a60ab7b7fc0470ea23` | `coordinate_basis` on the native coordinate array; one shared timing-capability resolver; fail-closed accessor; consumer safeguards (DEC-225) | new `domain/timing_capability.py` and `services/timing_access.py`; `domain/{disturbance_record,source,time_grouping,timing,event_reconstruction,rms_display_eligibility}.py`; `schemas/{source,event_reconstruction}.py`; consumer safeguards in the overcurrent, phasor, compliance (3), oscillation (2), RMS display/series, calculated-channel, synchronization, table (2) and Event Reconstruction services; `services/{errors,import_service,preparation_conversion_service,workspace_registry}.py` |
| D3-S2 | `401b4e05c3447893c34b249e68b3cd1669631192` | Native index-only ingestion (CSV/Excel with an ordered sample sequence and no interval) and the **Row order** Time Axis, behind the closed-by-default server-side gate `INDEX_RECORDING_INGESTION_ENABLED` | `config.py`, `domain/time_axis.py`, `services/{preparation_conversion_service,time_axis_service,workspace_registry,rms_display_service}.py`, `api/v1/preparation_sources.py`, `domain/rms_display_eligibility.py` |
| D3-S3 | `0e0ce328aff992df36369a8b48ffb743324cbeea` | Presentation: Sample index axis, cursors, Recording Details, restrictions, Row order UI | `frontend/{index.html,table-data.js,table-grid.js}`; `domain/{disturbance_record,source,timing_capability,rms_display_eligibility}.py`, `schemas/source.py`, `services/{import_service,preparation_conversion_service}.py` (the additive native extent) |
| D3-S3 fix | `17f6a9264bbc89f63731036df95a223c2c19d38a` | Re-filter Analysis and Compliance when an index recording's timing arrives late; fractional extents; values spec | `frontend/index.html`, tests |
| D3-S3 close | `ac2722166674a50619fdf5063e35a7c1b5c30377` | Closing verification; Elapsed/Absolute controls idle on an index-only workspace; declared-RMS, Excel and Detect Event coverage | `frontend/index.html`, tests |
| Test-only correction (added 2026-12-17; **in review scope, on top of the baseline**) | `fb54424f` | One assertion in `browser-tests/d3-s3-waveform.spec.js` (line 97): the negative hover-template regex made only of escaped literals became the identical substring check `expect(hover).not.toContain("%{x:.6f}s")`, because the regex was misread by the publication scanner as a drive path. Same assertion strength and coverage; no production code; scanner unchanged. | one line of one browser spec |
| Scanner allowance (added 2026-12-17; **in review scope**) | `7dfe89c8` | `HISTORICAL_ALLOWANCES` in `scripts/publication_confidentiality_scan.py`: one reviewed entry that suppresses exactly the one historical false positive in `0e0ce328` (`browser-tests/d3-s3-waveform.spec.js:97`, rule `drive-absolute-path`, count 1). A finding is suppressed only when the full commit SHA, path, line number, exact line text and rule all match and the hit count does not exceed the reviewed count; the same text elsewhere, another rule or an extra occurrence on the line, and every private deny-list match remain findings. Applied allowances are counted and printed, never silent. History is untouched. 12 new scanner tests (the file runs 40 passed). | scanner, its test file |

Production size: `backend/app` 32 files (+556 / −52), `frontend` 3 files (+297 / −21); tests and browser specs 16 files (+2,387 / −2).

Slice records (read first): `D3_S0_S1_TIMING_FOUNDATION_2026-12-14.md`, `D3_S2_INDEX_INGESTION_2026-12-16.md`, `D3_S3_INDEX_PRESENTATION_2026-12-16.md` (on the code branch). Governing decisions: DEC-224, DEC-225, DEC-226 (this documentation change); `ER_ENHANCEMENT_DECISION_CONSOLIDATION_2026-12-14.md`.

## 3. Review focus (the invariants D3 must keep)

1. **Fail closed.** No engineering consumer reads a coordinate array as seconds without the shared accessor. Verify the S0 reader inventory is *complete* by an independent search for direct reads of the time array and `timing_info`, not by trusting the pinned counts (`disturbance_record.py` 5 → 7 was updated deliberately).
2. **Seconds recordings are untouched.** The D3-S0 golden baseline (`tests/data/d3_timing_baseline/golden.json`) must pass unchanged in intent; confirm it was not regenerated to fit D3-S1/S2.
3. **Gate.** With the gate closed, conversion of an index-only file is refused exactly as before and `row_order` is neither listed nor accepted (it answers like an unregistered interpreter). The gate is accepted in **every** environment by design (no environment-specific behaviour, tested), read in one place and passed to the services as `index_recordings_enabled`.
4. **One meaning of `time`.** `coordinate_basis` on the source metadata and on the record must agree (`workspace_registry._require_consistent_coordinate_basis`); an index axis must never pass a seconds check; index values are never exposed through a field that contractually carries seconds (`TimebaseOut.coordinate_start/end` are additive; the seconds fields stay `None`).
5. **Only mathematically necessary restrictions.** Each restriction (RMS, ROCOF, Analysis, Compliance, t=0, Detect Event, Table) follows the operation's prerequisite for a physical time scale, not the label "index"; the backend remains the authority and the frontend pre-filters only mirror it.
6. **Frontend classification.** `wwTimingIsSampleIndex` is the single comparison of `"sample_index"`; the mixed-workspace bounds (a seconds recording beside an index one) never share an extent; the Elapsed/Absolute controls are idle only when every displayed channel, analog and digital, is an index channel (corrected 2026-12-19); a native index extent may be one coordinate and is kept apart from the display window.
7. **Index data semantics.** Gaps and repeated indices: deterministic A/B channel resolution, no interpolation in data; fractional indices kept exactly on every extent.
8. **Test integrity.** Tests that pin exact `index.html` lines were corrected by *keeping each pinned line* and layering index behaviour beside it, not by loosening the pin. The declared-RMS test sets one attribute outside the workflow (no importer declares RMS today) — confirm that is acceptable.
9. **Wording (DEC-226).** Plain, compact, no internal terms; final wording is decided in owner UAT, so wording is reported, not blocked.

## 4. Verification evidence (all local, Windows; CI on Linux has not run)

| Run | Result |
|---|---|
| Full backend, final code state | **19,928 passed, 508 skipped, 0 failed** (65 min) |
| Backend, files that read `index.html` / `table-*.js` (earlier state) | 5,897 passed, 118 skipped, 0 failed |
| Browser, gate open, Chromium, `playwright.d3s3.config.js`, all `d3-s3-*` specs | 22 passed, 1 skipped (the gate-closed test, by design) |
| Same specs, Chromium + Firefox + WebKit (earlier state) | 57 passed, 3 skipped |
| Browser, existing specs touching the time-mode control (gate closed, Chromium) | 103 passed, 4 skipped, 0 failed |
| Browser regression, 36 existing spec files, gate closed, Chromium (earlier state) | 420 passed, 6 skipped, 7 failed — 6 identical on the pre-D3 tree `8a5e977b` (5 CSV-upload set-ups in `data-issues-estimate-fill`, `data-issues-panel`, `data-preparation-sticky-header`; `rms_waveform_toggle` pressed-state cue); the 7th, `nf2_recording_details_nominal_frequency`, is an intermittent that passes alone |
| DEC-222 publication scan, full deny-list, baseline `a964f1fe` | 1 finding: a test-expression false positive (`browser-tests/d3-s3-waveform.spec.js:97`); no private-term or binary finding |

**Not exercised:** a declared-RMS imported channel in a browser (no importer can declare one; API-level test exists); Excel in the browser beyond the closing spec; any Linux/CI run; the gate open on a deployed environment.

**Known limits (recorded, not defects of D3):** Plotly joins neighbouring samples across an index gap (a drawing, not data); the preparation-ID discovery defect (`FINDING_CSV_CONVERSION_DISCOVERY_USES_PREPARATION_ID_2026-12-16.md`) leaves Measurement Groups empty after a CSV conversion and is the source of the `SourceNotFoundError` entries that the D3-S3 browser run logs once per CSV conversion (read-only investigation 2026-12-17: not a D3 regression, see the finding's addendum); Manual Phasor shows *Could not reach the backend.* in an empty workspace (pre-existing).

## 5. How to reproduce

```text
backend (from backend/, the project virtualenv):
  python -m pytest tests/test_d3_s0_timing_baseline.py tests/test_d3_s1_timing_capability.py tests/test_d3_s2_index_ingestion.py \
                   tests/test_d3_s3_index_presentation.py tests/test_d3_s3_declared_rms_and_detect.py     # D3 suites
  python -m pytest                                                                                         # full suite (~65 min)
browser (from browser-tests/, PW_PYTHON = the backend virtualenv python):
  npx playwright test -c playwright.d3s3.config.js          # gate OPEN (isolated test backend)
  npx playwright test <existing spec>                       # default config: gate CLOSED
```

Do not run the full backend suite and a browser run in parallel on the same machine (port and CPU contention).

## 6. Out of scope for this review

IC03 / Calculated Channels UI, the preparation-ID defect fix, D3-S4 (timing establishment) and any further Event Reconstruction work, DEV deployment, and the nominal-frequency or RICI work.

## 7. Requested output

A findings list ordered by severity with `file:line`, each marked **blocking** (must be fixed before DEV), **non-blocking** (recorded, may follow) or **question**; a statement of which invariants in section 3 were independently checked; and an explicit verdict (no blocking findings / blocking findings). The owner decides what is fixed; any fix is a new commit and re-opens the DEV candidate SHA (see `D3_DEV_DEPLOYMENT_PROCEDURE_2026-12-16.md`).

## 8. Corrections after the review (2026-12-19)

| Finding | Correction | Commit |
|---|---|---|
| A. Silent rounding of large sample indices (`preparation_conversion_service.py`, `time_axis_interpreters.py`) | An index is judged as recorded, before float64 rounding; unsupported values block the column, Row order stays the explicit alternative | `e9186dba`, wording and pins `9384532f` |
| B. Time-mode control ignored digital channels | Idle state reads every displayed channel; digital show/hide repaint it | `dc3170ba` |
| C. Zero-width index extent not displayable | Native extent and display window are separate; lone sample drawn as a marker (Waveform only) | `9ae7d1ef`, `9384532f` |
| Test integrity | Requirement-level pins; cursor overlay on a single sample (three engines) | `b8b12495`, `99c2feb3` |
| Governance | DEC-224, DEC-225, DEC-226 integrated verbatim from the reviewed documentation branch (docs only, `DECISIONS.md` has 0 deletions) | `4d87c8ed` |
| Record | `D3_S3_HARDENING_2026-12-19.md` and this section | the branch tip |

Verification, reproduction evidence, the three recorded limitations and the **deferred engineering assessment** (known-interval recordings with very large indices; not resolved, not in scope) are in `D3_S3_HARDENING_2026-12-19.md`. Backend 20,496 tests, 0 failed; D3 browser specs 96 passed on three engines; widened regression has no failure beyond the six known pre-D3 ones. Out of scope and untouched: the preparation-id discovery defect, D3-S4, further Event Reconstruction work, push, deployment, the feature gate.

Parallel work: the IC03 branch (final tip `c24831d8`) was compared read-only (git merge-tree); the hardening adds no new merge conflict and IC03 calls only `wwAnalogLineTrace` (unchanged) and `wwBuildTrace` (one index-only block added). The pre-existing IC03 conflict baseline is deliberately left as it is.

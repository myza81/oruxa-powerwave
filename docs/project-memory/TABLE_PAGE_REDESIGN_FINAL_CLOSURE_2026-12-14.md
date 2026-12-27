# Table Page Redesign and Legacy Table Retirement — formal workstream closure (2026-12-14)

Status: **CLOSED — completed and owner accepted.** Authority: [DEC-221 Amendment 47](DECISIONS.md). This is a documentation and governance record: no application code, configuration, deployment, branch or infrastructure was changed to produce it. It closes the **Table redesign workstream only**. It is **not** a `main`-integration, production-release or comprehensive-regression approval (sections 11 and 12).

**Publication status:** this record and the other closure edits are a **local commit** on `feature/ltr23-legacy-table-retirement-20261213`, not pushed. Until a documentation publication is separately authorised, GitHub does not carry them (see `README.md`: GitHub is the canonical record). Nothing here was pushed, merged or deployed.

## 1. Final owner acceptance

> "Final LTR-2/LTR-3 owner UAT accepted on a964f1f. Authorise formal closure of the entire Table redesign workstream."

Recorded as **passed**, mapped to the checklist in [LTR2_LTR3_LEGACY_TABLE_RETIREMENT_2026-12-14.md](LTR2_LTR3_LEGACY_TABLE_RETIREMENT_2026-12-14.md) section 10 (items 1–6; item 7 stated what was *not* part of this UAT):

| Owner result | Checklist item |
|---|---|
| Navigation — pass | 1 |
| Redesigned Table — pass | 2 |
| Split View — pass | 3 |
| Legacy retirement — pass | 4 |
| Floating Cards and Waveform — pass | 5 |
| Channel alias — pass | 6 (the alias header on the Table page is **owner-accepted**) |

Additional findings: **none**.

## 2. Accepted final baseline

| Item | Value |
|---|---|
| Branch | `uat/dev-ltr23-20261214` (published; not modified since deployment) |
| Commit | `a964f1fed819fc4d382bcff36feb05dbd11446ef` |
| `backend/app` tree | `f2c136b9f286965d37664e9f8f07a2afd7dae835` |
| `frontend` tree | `5a8f458ffbd16202c1d6dfb87353b27f7105a91d` |
| Environment | DEV only |
| CI run (exact SHA) | `49143390917` — *Backend tests* and *Validate Compose overlays* succeeded |
| Deployment run | `49144734896` — *Deploy Powerwave*, `target=dev`, succeeded |
| `main` / PROD | unchanged (`main` `930c78243fbb34d6e2840ab2d77bbcc2304fd1ae`; PROD serves only the health skeleton) |

This candidate is **preserved as the accepted final Table redesign baseline.** Identity details, the publication scan and the smoke results are in [LTR2_LTR3_DEV_DEPLOYMENT_2026-12-14.md](LTR2_LTR3_DEV_DEPLOYMENT_2026-12-14.md). Verification that it is unchanged is in section 14.

## 3. Original objectives

From [DEC-221](DECISIONS.md) (D1–D10 and the confirmed requirements) and [TABLE_PAGE_DESIGN_SPECIFICATION.md](TABLE_PAGE_DESIGN_SPECIFICATION.md):

* A standalone Table page with independent tables, synchronised tables and sidebar-driven channel activation, independent of the Waveform page's state (D1, D10).
* Native, full-resolution values with the shortest round-trip display; Copy and Export keep full available precision; no user-configurable precision (D2).
* Authoritative workspace-level time groups and one timestamp authority, with no Table-specific time-group algorithm and no manufactured data (D3, D5, D6; O-1/D4 exact integer-nanosecond matching and O-2/D3 in Amendment 1).
* Calculated channels in the Table with their provenance and with missing, zero and invalid values kept distinct (D7, D9).
* Existing naming and sidebar conventions preserved (D8, D10); virtualised rendering and windowed retrieval; per-table time controls, export and copy.
* Progressive replacement of the legacy Table, and its retirement only after parity and owner UAT (O-6), later rescheduled as LTR by Amendments 40–45.

## 4. Delivered functionality

| Slice | Delivered (record) |
|---|---|
| S0 | Governance, engineering verification and baseline ([S0](TABLE_PAGE_REDESIGN_S0_2026-12-04.md)) |
| S1 | Standalone page shell and adaptive layout ([S1](TABLE_PAGE_REDESIGN_S1_2026-12-04.md)) |
| S2a / S2b | Shared sidebar context and Table drawer; page-local channel selection and per-recording tables ([S2a](TABLE_PAGE_REDESIGN_S2A_2026-12-05.md), [S2b](TABLE_PAGE_REDESIGN_S2B_2026-12-05.md)) |
| S3 | Independent data viewer with windowed retrieval ([S3](TABLE_PAGE_REDESIGN_S3_2026-12-05.md)) |
| S4 | Per-table time controls: Time Range, Go to Time, Reset ([S4](TABLE_PAGE_REDESIGN_S4_2026-12-06.md)) |
| S5a / S5b / S5c | Backend synchronisation engine; synchronised-table frontend; performance, scalability and lifecycle hardening ([S5a-1](TABLE_PAGE_REDESIGN_S5A1_FINAL_CLOSURE_2026-12-07.md), [S5b](TABLE_PAGE_REDESIGN_S5B_CLOSURE_2026-12-07.md), [S5c](TABLE_PAGE_REDESIGN_S5C_CLOSURE_2026-12-10.md)) |
| S6 | Per-table CSV and XLSX export ([S6](TABLE_PAGE_REDESIGN_S6_2026-12-11.md)) |
| S7 | Column resize and reorder, cell and range selection, copy ([S7](TABLE_PAGE_REDESIGN_S7_2026-12-12.md)) |
| S8 | Calculated channels in the Table (independent and synchronised), calibration-warning relocation, revision-bound timing-proof cache ([S8](TABLE_PAGE_REDESIGN_S8_2026-12-12.md)) |
| S9 | Timestamp-array write protection, DEV default exposure, scanner hardening, evidence review ([S9 closure](TABLE_PAGE_REDESIGN_S9_CLOSURE_2026-12-13.md)) |
| Floating Cards | Recording Details and Waveform cards, adaptive single-pane height, annotation-connector fix, integrated onto S9 ([record](CONSOLIDATED_DEV_CANDIDATE_FLOATING_CARDS_2026-12-13.md)) |
| LTR-0 / LTR-1 | Dependency assessment; Split View moved onto the redesigned retrieval endpoints ([LTR-0](OUTSTANDING_ENHANCEMENT_INVENTORY_AND_LTR0_2026-12-13.md), [LTR-1](LTR1_SPLIT_VIEW_RETRIEVAL_2026-12-13.md)) |
| LTR-2 / LTR-3 | Legacy frontend and backend retired; frozen golden vectors; one release gate ([record](LTR2_LTR3_LEGACY_TABLE_RETIREMENT_2026-12-14.md)) |

## 5. Final architecture

[FACT] verified against the accepted tree.

* **Backend (`backend/app/services`):** `table_data_service`, `table_time_service` (per-source windowed retrieval, time-range and nearest-row resolution), `table_sync_service` with `table_sync_cache` / `_eligibility` / `_provenance` / `_union` (synchronised tables), `table_export_service` and `table_export_format`, `table_calculated`.
* **Routes:** per source `POST …/sources/{id}/table-window`, `table-range`, `table-nearest`; per time group `POST …/table-groups/{group_id}/eligibility`, `window`, `range`, `nearest`; exports `POST …/table-exports/validate`, `POST …/table-exports`, `GET` and `DELETE …/table-exports/{job_id}`. `GET …/sources/{id}/table` no longer exists (404).
* **Frontend (`frontend/`):** the Table page is a set of scripts (`table-page.js`, `table-data.js`, `table-sync.js`, `table-time.js`, `table-grid.js`, `table-columns.js`, `table-column-interact.js`, `table-selection.js`, `table-cell-selection.js`, `table-clipboard.js`, `table-export.js`, `table-format.js`, `table-sidebar.js`, `table-workspace.js`) with `table-page.css`. **Split View** is a Waveform layout that retrieves its rows through `table-range`, `table-nearest` and `table-window`.
* **Authorities (unchanged):** one shared timestamp authority; the backend alone decides time-group membership, synchronisation and eligibility; the frontend never matches, interpolates or resamples timestamps.
* **Exposure:** exactly one gate, `featureFlags.tablePageDefault` from `TABLE_PAGE_DEFAULT_ENABLED`, emitted only when `ENVIRONMENT=development`. Closed means no Table entry and a refused page entry. It is a frontend exposure control, **not** an API security boundary.

## 6. Engineering invariants

Owner-approved and preserved (sources: DEC-221 D2, D3, D5, D6, D7, D9 and Amendments 1, 35 and 39):

* Table values are native; the shortest round-trip text is a presentation only; Copy and Export keep full precision.
* Row matching is by **exact integer-nanosecond keys with no tolerance**; no interpolation, resampling, averaging, snapping or substitution; a native sample is never overwritten or collapsed because of a duplicate timestamp.
* Time-group membership is workspace-level and transitive; the Table never derives a competing membership. Waveform manual offsets, `t0`, viewport and cursor state never reach the Table, and the Table never modifies Waveform alignment.
* A missing sample is an empty cell, a valid zero is zero, an invalid value is explicit; a missing sample is never replaced with zero.
* Recordings without a verified absolute time stay independently viewable; no timestamp or time zone is manufactured.
* The protected functional baseline of Amendment 39 (calculation mathematics, timestamp authority and alignment, native values, measurement-reference authority, calibration restrictions, virtualisation, cache admission and invalidation, export and clipboard correctness, resource limits, the calculated-channel lifecycle) is unchanged by LTR.
* **LTR invariants:** the legacy answers are preserved as frozen golden vectors, never regenerated from the migrated code; the two documented differences (an exactly equidistant cursor; one row for duplicate timestamps) are explicit expectations; every shared engineering utility stays; one exposure gate.

## 7. Final implementation identities

| Milestone | Identity |
|---|---|
| S5a-1 backend accepted COMPLETE | `f0a7c99` |
| S5b accepted COMPLETE | `453d380` |
| S5c accepted COMPLETE; S5 DEV candidate | `a60a48b`; `f91e898` |
| S6 COMPLETE; UAT corrections | `6a43e214586deffe4bd252c0da7fa4fb2b627d32`; `3bd5ab0` |
| S7 owner-UAT accepted (DEV) | `09e19671837ff0f0e4b2c4e7b681e2f9377bb7b6` |
| S8 integrated candidate; DEV | `e39eba3ec5703f1e2c0923ee0cb8ff196b65df48`; `13445c37a42ac689a01ab545a5cb50c0a7203f7b` |
| S9 consolidated UAT accepted (DEV) | `c8b5b7420e46f70fa726e5f96bc48bed2a87d155` |
| Floating Cards integrated, owner-UAT accepted | `ed313b6420a5a276acd7b63a11af13470b272eb5` |
| LTR-1 owner-UAT accepted | `8eb0d0a8ec1f14c2ea595eeaffa1c3e891b9cae2` |
| **Final baseline (LTR-2/LTR-3)** | **`a964f1fed819fc4d382bcff36feb05dbd11446ef`** |
| Local documentation commits | deployment record `84d722a3`; this closure commit (reported at hand-over; it cannot name itself) |

## 8. Validation evidence

Targeted and risk-based, per [DEC-221 Amendment 16](DECISIONS.md); evidence of the earlier slices is in their own records. For the final slice (LTR-2/LTR-3; implementation record section 8, deployment record section 1):

* **Golden vectors:** 11 synthetic recordings, 213 backend tests; five backend and nine adapter mutations all detected.
* **Backend:** 4,767 passed, 97 skipped, 1 corrected and re-run (an assertion that matched a comment); guard and inventory tests 3,358 passed, 5 skipped. LTR-2 static / source-reading tests 2,748 passed.
* **Browser:** Chromium 580 passed, 3 skipped over the LTR-2 boundary (one migrated assertion corrected and re-run) and 225 passed over the LTR-3 boundary (two test corrections re-run green); Firefox 150 passed; WebKit 149 passed, 1 skipped, **1 failed** (section 12).
* **Publication:** corrected DEC-222 scan, 9 commits, 0 findings; CI and deployment green on the exact SHA.
* **On DEV:** deployed identity and 19 of 19 assets verified; API smoke 16 / 16 including an on-DEV golden check of 94 scenarios; live Chromium smoke 12 / 12; the legacy endpoint answers 404; PROD unchanged.
* **Owner:** the final legacy-retirement UAT passed (section 1).

Not run, by design (Amendment 16; D-8): the comprehensive local regression, the full browser inventory, the full three-browser inventory, soaks and benchmarks.

## 9. Owner acceptance history

| Date | Acceptance | Amendment |
|---|---|---|
| 2026-12-04 / 05 | S0, S1, S2a, S2b accepted with conditions (S1/S2 interactive UAT consolidated into S3) | 1–4 |
| 2026-12-06 | S3 UAT PASS; S4 UAT PASS | 5, 6 |
| 2026-12-07 | S5a-1 COMPLETE at `f0a7c99` | 12 |
| 2026-12-09 | S5b COMPLETE at `453d380` | 14 |
| 2026-12-11 | S5c COMPLETE at `a60a48b`; S5 owner UAT accepted on DEV (`f91e898`) | 18, 19 |
| 2026-12-12 | S6 COMPLETE at `6a43e21`; S6 UAT corrections accepted | 22, 23 |
| 2026-12-12 | S7 owner UAT accepted on `09e1967`; S8 integrated candidate accepted | 31, 33 |
| 2026-12-13 | S9-1 and S9-2 accepted; final S9 candidate accepted; consolidated S8 / S9 UAT **passed** on `c8b5b74` | 36–39 |
| 2026-12-13 | Floating Cards integrated UAT passed on `ed313b6` | 42 |
| 2026-12-13 | LTR-1 owner UAT accepted on `8eb0d0a` | 45 |
| 2026-12-14 | Final LTR-2/LTR-3 owner UAT accepted on `a964f1f`; workstream closed | 47 |

The historical amendments and records are preserved unchanged. Where a later owner direction superseded an earlier one — notably O-6 (Amendment 1), which kept `GET /sources/{id}/table` for Split View, superseded by the LTR direction of Amendments 40–45 — the earlier text stands as history.

## 10. Legacy components retired

* **Frontend (LTR-2):** the Waveform page's Table sub-view and its navigation entry ("Table (legacy)" / "Table (preview)"), the `wwTable*` state and functions, the legacy CSS, the legacy-versus-redesigned selection flags (`featureFlags.tablePage`, `?tablePage=1`), two hidden couplings found by the audit. The two helpers Split View shared were relocated (`wwSplitColumnHeaderText`, `wwSplitCellText`), behaviour unchanged.
* **Backend (LTR-3):** `GET /sources/{id}/table`, `table_service.py`, `schemas/table.py`, their only tests, the legacy-only S0 performance harness and the legacy comparison of the S3 harness. No configuration setting was legacy-only.
* **Kept:** every shared engineering utility, the whole surviving Table family, and the historical documents.

## 11. Preserved regression evidence

* Frozen golden vectors and their inputs, generator and capture script: `backend/tests/data/ltr_legacy_table/`. The capture script runs only on a tree that still has the endpoint (re-capture is possible only from a detached worktree at `7b12326e`, the last commit that holds both the endpoint and the capture script).
* Mutation evidence: `docs/project-memory/evidence/ltr-golden-vector-mutation-checks-2026-12-13.txt`.
* The retired endpoint's coverage map: implementation record section 6; the AST-based dependency test `test_table_legacy_retirement_ltr3.py`.
* Earlier slices' evidence stays in their records, including the S0 baseline and the S5c / S6 / S9 evidence.

## 12. Outstanding limitations (none is resolved or accepted by this closure)

* **WebKit Waveform Floating Cards test failure — unresolved:** `waveform-floating-cards.spec.js:742` ("Digital Channels region is flat inside card C") fails on the final candidate and, identically, on the accepted LTR-1 baseline (`8eb0d0a` application tree). Its cause was not investigated; it is treated as environment- or version-dependent, **not** as an accepted risk, and is not folded into D-10.
* **Not verified:** headed Safari, iOS, screen-reader behaviour; Firefox and WebKit against DEV; the owner's own recordings on the final candidate. **No Safari, iOS, production or comprehensive cross-browser acceptance is claimed.**
* **Not observable on DEV:** the closed state of the exposure gate (DEV is always open); it is covered by the entrypoint matrix, static guards and the gate specifications.
* **CI scope:** mandatory CI runs backend tests and Compose validation only; the Split View adapter checks are enforced locally and by owner UAT, not by CI.
* **Documented limitations carried forward:** shared-block timestamp write protection is not absolute immutability (Amendment 35); the browser / backend time-zone-database discrepancy; the S5c watch items (Amendments 17–19); the Waveform legend and WebKit selection intermittents (D-10); the export storage check is not a strict byte-level quota (Amendment 22); the floating-cards package's nine documented limitations.
* **Deliberate behaviour difference (owner-accepted):** the Table page shows the channel alias as the column header (identity canonical).
* **Confidentiality, open:** ten identifier-in-path matches in six files and the two browser specs carrying an owner reference-data default path (Amendment 38/39); the historical-redaction branch is local and unpublished; wider inherited findings are a separate governance item.

## 13. Release-readiness requirements (unchanged by this closure)

1. **D-6** production exposure: production resource sizing, export budgets and admission, download-ticket configuration, reverse-proxy ticket logging, hosted temporary-file cleanup. The single exposure gate stays until D-6 is met.
2. **D-8** one comprehensive backend and three-engine browser regression on the final coherent integrated candidate (including analogue processing, conversion and calculation workflows).
3. The final DEC-222 `main`-integration confidentiality gate and the owner clearance it requires.
4. **D-7** explicit owner risk acceptance or verification of the unverified items above before `main` and production.
5. **D-9**: a merge into `main` automatically deploys DEV; it needs separate authorisation naming the candidate, clearance evidence, rollback reference and the ephemeral-workspace consequence.
6. The outstanding historical owner acceptance items, still pending: the RMS Waveform Toggle UAT (30 rows), the Nominal Frequency follow-up (9 rows), Timestamp Display Standardisation, the Recording Timestamp declared-offset condition and the Recording Details label UAT (see [CONSOLIDATED_EARLIER_UAT_CHECKLIST_2026-12-13.md](CONSOLIDATED_EARLIER_UAT_CHECKLIST_2026-12-13.md)).
7. Reconciliation with the independent lines (IC01 / IC03 Calculated Channels UI) before a final integrated candidate.

## 14. Rollback references and unchanged-candidate verification

Rollback is a *Deploy Powerwave* dispatch with `target=dev` on a preserved branch; never revert `main`. Verified at closure to be at their recorded commits: `uat/dev-ltr1-20261213` (`8eb0d0a`) → `uat/dev-consolidated-20261213` (`ed313b6`) → `uat/dev-table-s9-20261213` (`c8b5b74`) → `uat/dev-table-s8-20261212` (`13445c37`) → `uat/dev-table-s7-20261212` (`09e19671`).

Candidate unchanged: `origin/uat/dev-ltr23-20261214` remains `a964f1fe`; the production trees of this documentation commit equal the accepted trees (section 2); the only paths changed since `a964f1fe` are under `docs/`. No deployment was dispatched at closure; the DEV `/health` endpoint was not queried (the claim rests on the unchanged published ref and the absence of any dispatch).

## 15. Deferred workstreams and boundaries

* **BEN5K calibration engineering reassessment:** the precondition set by Amendments 44–45 (formal acceptance of the whole Table redesign including legacy retirement) is now met, so it is **eligible for separate consideration**. It is **not commenced** and needs its own authorisation. No calibration warning, metadata, numerical conversion or engineering eligibility rule is changed.
* **TUX (UI/UX refinement)** stays **suspended** until the owner reassesses whether further enhancements are needed (this revises the Amendment 40 sequence only as to timing); no deferred CSS, no Storybook.
* **IC01 / IC03 and the independent Calculated Channels UI development** are untouched.
* **Obsolete branches and worktrees** are not deleted without separate approval.
* Not authorised and not done: push of these documents, merge to `main`, PROD, VPS changes, DEV redeployment, any application-code change, another development workstream.

# Current State — `oruxa_powerwave`

> This document is operational truth, not a history log. It describes where
> the project **is right now** — what is implemented, what is
> architecturally true, what is intentionally deferred, and what comes
> next. For how the project got here (phase-by-phase implementation
> records, UAT chronology, individual bug fixes), use
> [DECISIONS.md](DECISIONS.md), [HANDOFF.md](HANDOFF.md), and Git history.
> Do not let this file accumulate into a diary — when updating it, replace
> superseded claims, don't append to them.

## Full project consolidation — unified DEV release candidate (2026-12-27)

[BUILT — LOCAL, VERIFICATION IN PROGRESS] Branch `uat/dev-consolidated-20261227` (worktree `.local-data/consolidated-20261227`), based on the live DEV tip `origin/uat/dev-d3-uat-001-20261227` @ `3dccce21`. Every completed workstream recorded in the project is accounted for; the ones not already in DEV are integrated here in this sequence: (1) the clean Calculated Channels publication candidate `uat/dev-cc2g-20261227` @ `325e780a` (DEC-222 scan `b978a93b..325e780a` with `--baseline 3dccce21` = 0 findings; no confidential integration-branch ancestry is introduced); (2) the owner-accepted main navigation sidebar redesign `feature/sidebar-navigation-redesign-20261219` @ `0678e018` (DEC-222 scan `b978a93b..0678e018` = 0 findings); (3) the D3-UAT-001 DEV-deployment docs and smoke-spec files from the peer session's `docs/d3-uat-001-dev-deploy-20261227` @ `c96e4380` (one line sanitised to drop a Windows-absolute path; otherwise content-identical); (4) the formal Table Page Redesign and Legacy Table Retirement closure under DEC-221 Amendment 47, transplanted from `4db28a0c` and `84d722a3` along with `TABLE_PAGE_REDESIGN_FINAL_CLOSURE_2026-12-14.md` and `LTR2_LTR3_DEV_DEPLOYMENT_2026-12-14.md`.

Already present in DEV `3dccce21` (ancestors) — no action: NF-1..NF-3I (PR #15), RMS Display R0..R5 (PR #17 and #18), Recording Timestamp Verification (PR #19, PR #20), Hierarchical Channel Grouping S1 and its refinements (PR #21..#23), Timestamp Display Standardisation DEC-220 Amendment 1 (PR #24), the Table Page Redesign S1..S9 and LTR-2 / LTR-3 (via `a964f1fe`), D3 Stage A / B and S3 hardening (via `b978a93b`), D3-UAT-001 (frontend/index.html +426/−41; sole production diff vs `b978a93b`), PU-Core-001 and `vlt-ref-001` integration (`77fc74a1` ancestor of `3dccce21`), WUI-001..004 (`ad1b6ede` via `3ed200c0`), product identity cleanup (`b6a29dc2`), floating cards UI (RD + Waveform) and adaptive pane height (files and UAT record present at `3dccce21`; the annotation-delete connector fix is in DEV as `d439ecfa` — verified by inspecting `wwDeleteAnnotation`, which calls `wwRenderAnnotations()`).

Explicit exclusions: `fix/cc-h1-creation-attempt-identity-20261227` (superseded by the clean publication `325e780a`), `integration/calculated-channels-2g-on-d3-gate-20261219` and the IC01/IC03 branches (same; superseded), `feature/c3-2c-stage1-preflight-20261217` (same), `import/historical-redaction-20261213` (separate authorisation required), `feature/d5a-ui-003-restore-typography-spacing` (two cosmetic tab-corner commits, no documented UAT acceptance — owner review required), `test/floating-cards-cross-browser-20261213` (Firefox/WebKit spec validity fix; deferred unless final consolidated verification needs it), `assessment/rici-1-recording-interpretation-20261214`, `docs/er-enhancement-governance-20261214`, all `audit/pu-mig-*` and `feature/pu-mig-*` branches (superseded by PU-Core-001), the D5A pre-NF branches, the `investigation/*` and `investigate/*` branches, the `backup/d3-uat-001-*` branches (owner-retained backups, not consolidation inputs), stale local closure docs (`docs/d3-governance-20261216`, `docs/table-s0-governance-baseline-20261204`, `docs/hcg-s1-uat-refinement-01-acceptance-20261204`, `feature/hcg-s1-rd-label-simplify`, `integration/hcg-s1-rd-label-20261204`) — their closed-state net change against DEV is captured by the closure amendments already in DEV, and `docs/dec-217-governance` (two commits that added and then renumbered DEC-217→DEC-218; DEV already references DEC-218 from `AGENTS.md`).

DEC-223 handling: DEV already carries the numbering note at `DECISIONS.md` line 30956 explaining that DEC-223 (RICI principles P1–P6, owner-confirmed 2026-12-14) is recorded on the assessment branch together with its RICI-1 and RICI-2A records, and that DEC-224..DEC-226 cite it as a cross-reference. That numbering note is retained verbatim. The two assessment records themselves (`RICI_1_RECORDING_INTERPRETATION_AUDIT_2026-12-14.md`, `RICI_2A_BEN5K_CONVERSION_AUTHORITY_ASSESSMENT_2026-12-14.md`) are NOT transplanted here: they have not been publication-scrubbed and bringing them in would expand the publication's confidentiality surface without an owner review. Documented as a known open item; separate owner approval required to publish DEC-223 into the main `DECISIONS.md` with its linked records.

Protected — owner uncommitted work on the main checkout `D:/Programming/oruxa-powerwave` (branch `feature/vlt-ref-001-voltage-reference-safety` @ `77fc74a1` — `vlt-ref-001` is already an ancestor of DEV): seven untracked diagnostic files (`BEN_WIDE_SCALING_ROOT_CAUSE_2026-11-16.md`, `PU_SSOT_001_AUDIT_2026-11-21.md`, `evidence/ben-scaling-2026-11-16/`, three `scripts/diagnostics/ben_scaling_*.py`, `make_evidence.py`, seven `test-run-*.txt`) and one stray CRLF-mangled filename from an earlier session's shell-quote accident. None is touched by this consolidation.

Carry-forwards folded into this consolidation from the CC §D reconciliation (frozen CC publication state, 2026-12-27):
- **Category-sum prose correction (CURRENT_STATE line 18 and the historical-sanitisation proposal):** the earlier "40 drive + 2 user-profile + 1 unix-home + 11 term-A + 3 term-B + 1 commit message = 58" prose double-counted one line that is both a drive path and a term-A occurrence, and under-counted term-B. The correct category totals at 57 are **39 / 2 / 1 / 11 / 4 = 57**. Both documents are updated in this consolidation; the headline figure of 57 total historical findings is unchanged.
- **Retained verification qualifications (not resolved by this consolidation):** 8 unresolved intermittent browser cases; 6 pre-existing DEV-line failures that D3-UAT-001 corrected are now green on the consolidated tree because D3-UAT-001 is in the base; 16 unexercised performance cases; the R10 TestClient-threadpool concurrency-test environment limitation; the 2,614-pass broad targeted selection on the H1 branch was reproducible but its full `pytest` tail was never persisted to a file — Execution 2 is described verbatim in `.local-data/cc-int-evidence/H1-VERIFICATION-RECONCILIATION-20261227.md`.

Co-ordination: the peer session `oruxa-powerwave-74` (D3-UAT-001) has confirmed HOLD and will not push, deploy or touch shared files until this unified DEV deployment and the single consolidated owner UAT are done. Rollback target: `b978a93b` on `origin/uat/dev-d3-gate-20261219`. Previous DEV run `50469222436` (D3 Stage B) is also available.

[OPEN] The final consolidated verification cycle (backend + static, browser), the final DEC-222 scan across the full publication range `3dccce21..<tip>` = expected 0 findings, Dockerfile COPY review, push to GitHub, Linux CI, Deploy Powerwave `target=dev`, DEV smoke, and the single comprehensive owner UAT.

[NOT AUTHORISED] Merge to `main`, PROD, VPS changes, DEC-223 publication into main DECISIONS.md, publication of the RICI-1 and RICI-2A assessment records, the cosmetic d5a-ui-003 tab-corner work, the floating-cards cross-browser spec fix, any history rewrite, branch deletion.

## Calculated Channels Slice 2G integrated onto the DEV line (D3 gate) — verified locally and ACCEPTED INTEGRATED by the owner 2026-12-27

[BUILT - LOCAL, VERIFIED WITH QUALIFICATIONS] Branch `integration/calculated-channels-2g-on-d3-gate-20261219` (worktree `.local-data/cc-2g-integration`): the owner-accepted Slice 2G (`16702961`, closure `6aef3998`, local tag `calculated-channels-2g-accepted-local-20261219`) merged onto the pinned DEV line `b978a93b` (`2a25a6f9`), plus one production glue fix (the catalogue no longer reads the legacy Table View's source list that LTR-2 retired) and test-only migrations. Verified code candidate `eae7ebc5fd39ba6f747933972718d0b32171feff`; owner-accepted integrated tip `c1a7c0f7` (local annotated tag `calculated-channels-2g-owner-accepted-integrated-20261227`, IMMUTABLE, not moved by any subsequent work). H1 corrections from the independent review (bind `creation_attempt_id` to a canonical request identity; 12 focused regressions red-before/green-after) live on the additive branch `fix/cc-h1-creation-attempt-identity-20261227`; the accepted tag is not re-pointed. **Nothing is pushed, merged to `main` or deployed.** Record: [CALCULATED_CHANNELS_2G_INTEGRATION_2026-12-19.md](CALCULATED_CHANNELS_2G_INTEGRATION_2026-12-19.md); review package: [CALCULATED_CHANNELS_2G_INTEGRATION_REVIEW_PACKAGE_2026-12-26.md](CALCULATED_CHANNELS_2G_INTEGRATION_REVIEW_PACKAGE_2026-12-26.md); independent Codex review `.local-data/cc-int-evidence/CODEX-INDEPENDENT-REVIEW-2026-12-27.md`.

[FACT] The D3-S1 timing gate for RMS and ROCOF is the shared validation check `timing_capability`: preflight, Preview and Create refuse a recording with no physical time scale with the same code and wording and no override. Verification: backend + static 20,529 passed / 508 skipped / 0 failed; NF + IC01 28/28; D3-S3 gated 34 passed + 1 skipped by design (and 68 + 2 on Firefox and WebKit); focused Firefox/WebKit 182/182; ordinary browser chunks 2,683 passed / 88 skipped / 22 failed, every failure reproduced in isolation (2 integration effects on DEV-owned expectations fixed, 6 pre-existing on DEV b978a93b, 6 environment, 8 unresolved-intermittent).

[DONE 2026-12-27] (1) **Final-tree confidentiality clearance: CLEAN** on the H1-corrected tip (a single-commit squash of the H1 final tree onto `b978a93b` scanned with the private deny-list: 0 findings; the owner-authorised sanitisation in `b6106951` + the H1 corrections above add no sensitive text). **Additive confidentiality clearance: CLEAN** (the range `c1a7c0f7..HEAD` with baseline `c1a7c0f7` reports 0 findings; the H1 commits introduce no new deny-list exposure). **Publication-history clearance: NOT YET CLEAN:** intermediate commits still carry historical findings. The counts reconcile as follows: the earliest recorded scan (`SANITISE-after-history.txt`, 2026-12-27 07:24) ran at HEAD = `b6106951` (75 commits in `b978a93b..b6106951`) and reported **54** findings; the current scan at HEAD = `ca192c8c` (80 commits in `b978a93b..HEAD`) reports **57** findings; the scan at HEAD = `c1a7c0f7` (77 commits, the owner-accepted tip) also reports 57 findings. The 54→57 delta is three findings, ALL introduced by the pre-H1 docs commit `754e0236` (two lines re-edited in `CALCULATED_CHANNELS_2G_HISTORICAL_SANITISATION_PROPOSAL_2026-12-27.md:10` and `CURRENT_STATE.md:18`); the H1 branch (`c1a7c0f7..ca192c8c`) adds zero. The 54-figure in the ORIGINAL report is preserved verbatim as the historical snapshot at `b6106951`; the authoritative current historical figure is **57** (classified by category: 39 drive-absolute paths, 2 user-profile paths, 1 unix-home path, 11 occurrences of one deny-list term and 4 of another, totalling 57; the earlier "40 / 2 / 1 / 11 / 3 + 1 commit message" prose was a double-count of one line that is both a drive path and a term-A occurrence, and the correct count for term-B is 4, not 3; terms unnamed per DEC-222). A squash-at-publication-time remediation proposal is held for a SEPARATE owner approval: [CALCULATED_CHANNELS_2G_HISTORICAL_SANITISATION_PROPOSAL_2026-12-27.md](CALCULATED_CHANNELS_2G_HISTORICAL_SANITISATION_PROPOSAL_2026-12-27.md) (Option A, now referencing the H1-corrected candidate by branch rather than by a tree hash that goes stale once the proposal is edited). No `manifest.json` filename allowance or rename is authorised (the earlier draft's L1 finding was a misreading of the scanner's path-masking output). (2) Docker/Compose was not run (no container runtime on this machine): the Linux CI procedure is in the record. (3) Eight intermittent cases must not recur in later controlled cycles. (4) 16 performance cases need owner data or the S5c bench fixtures. (5) Independent Codex review COMPLETE (verdict HOLD for publication, see the review file above); H1 and L1 independently CLOSED under the owner's 2026-12-27 record-reconciliation acknowledgement; M1/L2 and the verification-evidence record reconciled by this update and by `.local-data/cc-int-evidence/H1-VERIFICATION-RECONCILIATION-20261227.md`. (6) D3-UAT-001 (Data Preparation entry point) is independent and not integrated; six DEV-line specs stay red until it is.

[FINGERPRINT] Production manifest SHA-256 at the verified code candidate `eae7ebc5` was `4fcc47ea7f38e6ca4dd94995dcc178f1649971b9ff36533aa94fa5ab23f01a0a`; at the owner-accepted integrated tip `c1a7c0f7` (after the final-tree sanitisation) it is `fbc1a5338e04b9f49b10d1c1207883bed570e94b0cd1e48a307e0bb748ebb717`. **The two are NOT raw-byte equivalent**; they are FUNCTIONALLY equivalent after excluding the two sanitised non-executable text fields (one HTML comment in `frontend/index.html`, one `note` string in `frontend/assets/icons/manifest.json`). An updated fingerprint manifest for the H1-corrected tip lives in `.local-data/cc-int-evidence/` and records its own SHA-256 separately.

## Calculated Channels — Slice 2G final checkpoint: UX accepted, legacy builder retired, redesigned editor active by default, hardening (2026-12-19)

[DECISION] (owner, 2026-12-19, later) Final local owner UAT of Slice 2G **PASSED**; the redesign, guided configuration, default activation, legacy retirement and hardening are accepted. Accepted source `16702961` (tree `20c3ec55dd16`); combined backend + static run 17,972 passed / 411 skipped / 0 unexplained failures (section 11 of the 2G record). Controlled local integration into `origin/uat/dev-d3-gate-20261219 @ b978a93b` authorized; no push, merge to main or deployment.

## Main navigation sidebar redesign — local owner UAT passed (2026-12-20)

[ACCEPTED] The owner passed visual UAT of the main navigation sidebar redesign and authorised a local commit on `feature/sidebar-navigation-redesign-20261219`, based on DEV candidate `b978a93b`. The isolated worktree holds the approved menu order, 60/236 px widths, expanded Powerwave wordmark and directional 20 px toggle icon. The Table entry remains conditional on its existing DEV release gate; the global header is unchanged. DEC-031 shell geometry, independent sidebar state, responsive collapse and Plotly resize remain intact. This branch is held for subsequent integration with Claude's parallel WUI work; no push, merge or deployment is authorised. Details and verification: [SIDEBAR_NAVIGATION_REDESIGN_2026-12-20.md](SIDEBAR_NAVIGATION_REDESIGN_2026-12-20.md).

## Event Reconstruction enhancement — direction consolidated; shared timing foundation proposed, not authorised (2026-12-14)

[DECISION] ([DEC-226](DECISIONS.md)) Standing UI/UX philosophy (compact, plain-language, no internal terminology, progressive disclosure, enhanced components preserved) applies to D3-S3 and every later enhancement; wording is confirmed in owner UAT.

[DECISION] ([DEC-224](DECISIONS.md)) Progressive development is a standing governance principle (the latest owner instruction takes precedence); conceptual agreement, implementation authorisation and final acceptance are distinct. The ER design specification, the ER technical gap assessment and the native index-based recording assessment were supplied; ER decisions use qualified identifiers (ER-D1 to ER-D9, D3-OD1 to D3-OD5). Record: [ER_ENHANCEMENT_DECISION_CONSOLIDATION_2026-12-14.md](ER_ENHANCEMENT_DECISION_CONSOLIDATION_2026-12-14.md).

[DECISION] ([DEC-225](DECISIONS.md)) The owner approved D3-OD2 (one shared, extensible timing-capability architecture) and authorised D3-S0 plus the complete D3-S1 as one slice (two commits, one verification checkpoint). RICI-2B-1 may proceed independently of the BEN32 evidence; RICI-2B-2 stays pending; ER-F1 stays held. [FACT] D3-S0 to D3-S3 and the Codex-review corrections (2026-12-19) are implemented locally on `feature/d3-s0-s1-timing-foundation-20261214` (from `a964f1fe`): D3-S0 `8a5e977b`, D3-S1 `06939956`, D3-S2 `401b4e05`, D3-S3 `0e0ce328` to `ac272216`, corrections `e9186dba` to `99c2feb3` ([D3_S3_HARDENING_2026-12-19.md](D3_S3_HARDENING_2026-12-19.md)); full backend 20,496 tests, 0 failed, 508 skipped. Unpublished; the ingestion gate is closed in every environment. [ACCEPTED] The owner's 2026-12-19 decision records the independent Codex re-review as complete: all three findings resolved, no new blocking finding, D3 technically accepted to proceed towards standalone DEV UAT at `69ffb433`, subject to Linux CI and deployment safety checks ([D3_REREVIEW_CLOSURE_AND_DEV_RELEASE_PREPARATION_2026-12-19.md](D3_REREVIEW_CLOSURE_AND_DEV_RELEASE_PREPARATION_2026-12-19.md)); final acceptance follows owner UAT. A DEV release candidate is prepared locally (Stage A gate closed, Stage B gate open); the live DEV baseline was verified unchanged at `a964f1fe`. D3-S4, push, DEV deployment and gate activation are not yet authorised. [OPEN] A deferred engineering assessment: known-interval recordings with very large sample indices (float64 collapse of derived seconds); not resolved.

## LTR-2 and LTR-3 implemented and validated locally: the legacy standalone Table and `GET /sources/{id}/table` are retired; combined DEV candidate for the final legacy-retirement owner UAT (2026-12-14)

[DECISION] ([DEC-221 Amendment 45](DECISIONS.md)) The owner accepted LTR-1 on `8eb0d0a` (the primary rollback reference, branch `uat/dev-ltr1-20261213`) and authorised LTR-2 and LTR-3 as one combined DEV candidate. [DONE] ([Amendment 46](DECISIONS.md), record [LTR2_LTR3_LEGACY_TABLE_RETIREMENT_2026-12-14.md](LTR2_LTR3_LEGACY_TABLE_RETIREMENT_2026-12-14.md)): frozen golden vectors of the real legacy endpoint (eleven synthetic recordings, mutation-checked) replaced the live legacy-oracle comparisons; the Waveform page's Table sub-view, its navigation entry, the preview flag and the address gate are removed (the two helpers Split View shares were relocated); `GET /sources/{id}/table`, `table_service.py` and `schemas/table.py` are removed (404, absent from OpenAPI). **One gate remains** for the redesigned Table (`featureFlags.tablePageDefault`, DEV only; closed means no Table entry and a refused page entry; a frontend exposure control, not an API boundary).

[FACT] Targeted validation only (Amendment 16): 4,767 backend tests (one assertion corrected and re-run) plus the guard tests; Chromium, Firefox and WebKit subsets; the one WebKit failure (`waveform-floating-cards.spec.js:742`) also fails on the LTR-1 baseline today (environment- or version-dependent, not caused by this slice). [OPEN] The final legacy-retirement owner UAT; the Table redesign is **not** closed until it is accepted. D-6, D-8, the `main` confidentiality gate and the earlier RMS / Nominal Frequency / Timestamp Display items are unchanged. Not authorised: `main`, PROD, VPS, IC01/IC03, TUX, the BEN5K calibration reassessment.

## Floating cards integrated: owner UAT PASSED on `ed313b6`; workstream CLOSED; LTR-1 in progress (2026-12-13)

[DECISION] ([DEC-221 Amendment 42](DECISIONS.md)) Owner: "Floating Cards integrated owner UAT passes on ed313b6. Additional findings: None." All eight areas accepted; the integration is closed at `ed313b6` and is the **protected baseline for Legacy Table Retirement**. Not accepted by this: any cross-browser claim. **Still outstanding until the owner verifies them:** RMS (30 rows), Nominal Frequency follow-up (9 rows), Timestamp Display Standardisation, the Recording Timestamp declared-offset condition (checklist in the candidate record).

[NEXT] LTR-1 (Split View retrieval migration) is being implemented locally on an isolated branch; LTR-2 and LTR-3 need separate approval. IC01/IC03 untouched; TUX suspended.

## Consolidated DEV candidate: floating cards integrated onto S9; Calculated Channels UI excluded (2026-12-13)

[DECISION] ([DEC-221 Amendment 41](DECISIONS.md)) The floating-cards package (Recording Details and Waveform cards, adaptive pane height, annotation fix) is integrated onto the accepted S9 closure by sanitised reconstruction on `integration/dev-consolidation-20261213`; the independent Calculated Channels UI line is excluded (Codex is working on it). Record: [CONSOLIDATED_DEV_CANDIDATE_FLOATING_CARDS_2026-12-13.md](CONSOLIDATED_DEV_CANDIDATE_FLOATING_CARDS_2026-12-13.md).

[FACT] `backend/app` tree unchanged (`5a889e9`); `frontend` tree `17e0949` (only `index.html` differs from S9). Targeted validation: static 3,506 passed; Chromium 297 passed; Firefox 149 / 7 failed and WebKit 152 / 4 failed (package-spec assertion artefacts and timing, classified in the record); BEN5K specs env-only (10 + 7 passed with fixtures). Rollback: `uat/dev-table-s9-20261213` (`c8b5b74`).

[NEXT] Owner consolidated DEV UAT (checklist in the record, including the genuinely outstanding earlier items); then the LTR implementation authorisation. TUX suspended.

## Outstanding-enhancement consolidation and LTR-0 assessment (2026-12-13); TUX suspended

[DECISION] ([DEC-221 Amendment 40](DECISIONS.md)) Revised sequence: consolidate the previously developed enhancements into one DEV candidate, consolidated UAT, then Legacy Table Retirement (LTR), then reassess UI/UX. D-3 is rescheduled (not a deletion authority); TUX is suspended (its worktree is preserved and clean).

[FACT] Assessment record: [OUTSTANDING_ENHANCEMENT_INVENTORY_AND_LTR0_2026-12-13.md](OUTSTANDING_ENHANCEMENT_INVENTORY_AND_LTR0_2026-12-13.md). Two outstanding lines: floating cards + adaptive pane height + annotation fix (owner UAT passed, local only) and the Calculated Channels UI (locally accepted, IC03-B reconciliation uncommitted and owner-pending); everything else is already in S9 or superseded. Nothing merged, pushed or deployed.

[NEXT] Owner decisions in the record's section L before any integration branch is created.

## Table Page Redesign (S0–S9) CLOSED — consolidated owner UAT PASSED; core redesign accepted (2026-12-13); TUX (UI/UX refinement) authorised, TUX-0 assessment only

[DECISION] ([DEC-221 Amendment 39](DECISIONS.md)) The owner: "Consolidated S8 and S9 owner UAT passes on candidate c8b5b74. I accept the core Table page redesign. Additional findings: None." S8 UAT passed (transferred scope); **S0–S9 closed**. Accepted baseline `c8b5b74` (trees `backend/app` `5a889e9`, `frontend` `1906002`), branch `uat/dev-table-s9-20261213` preserved. Record: [TABLE_PAGE_REDESIGN_CLOSURE_2026-12-13.md](TABLE_PAGE_REDESIGN_CLOSURE_2026-12-13.md).

[FACT] Not a main-integration or production approval. Still open: D-6 production gate, D-8 single release-level gate, the final DEC-222 main confidentiality gate (historical redaction is an independent local workstream), owner risk acceptance for the residuals. Unverified: headed Safari, iOS, screen reader, Firefox/WebKit on DEV (real Excel and clipboard now passed in UAT).

[NEXT] TUX-0 assessment on worktree `feature/table-ux-refinement` (owner design approval before any visual change). Not authorised: push, deploy, main, PROD, VPS, IC01 / IC03 / Floating Cards, Storybook installation, legacy retirement.

## Table Page Redesign — S9 PUBLISHED TO DEV for consolidated S8 / S9 owner UAT (2026-12-13); (earlier state: UAT since passed, see the section above)

[DECISION] ([DEC-221 Amendment 38](DECISIONS.md)) The owner accepted the final S9 candidate `c8b5b74` (trees `backend/app` `5a889e9`, `frontend` `1906002`), elected to publish S9 to DEV now and to conduct **consolidated S8 + S9 UAT** on it; standalone S8 UAT is **not** recorded as passed (its acceptance scope is transferred). D-3 (legacy retirement) deferred, D-6 production gate approved, D-7 Excel/clipboard in the UAT checklist (Safari/iOS/screen reader stay unverified), D-8 release gate approved (not started), D-10 retained as debt.

[DONE] Published as `uat/dev-table-s9-20261213` (the deployed commit is its tip); scan clean for the range; CI green; *Deploy Powerwave* `target=dev` succeeded; DEV verified (identity, `tablePageDefault: true`, assets, API smoke 38/38, Chromium browser smoke 8/8). PROD and `main` unchanged. Rollback: dispatch `uat/dev-table-s8-20261212` (`13445c3`); older `uat/dev-table-s7-20261212` (`09e1967`). Record: [TABLE_PAGE_REDESIGN_S9_DEV_DEPLOYMENT_2026-12-13.md](TABLE_PAGE_REDESIGN_S9_DEV_DEPLOYMENT_2026-12-13.md) (UAT checklist in section 5).

[DONE] Local, unpublished: historical path redaction of 24 user-profile paths in 17 documentation files (branch `docs/historical-path-redaction-20261213`, `e5a8ddc`). [OPEN] 10 matches in 6 files with an identifier inside the path (outside the approved scope) await an owner decision; the whole historical item stays a `main`-integration clearance gate.

[NEXT] Owner consolidated UAT; then the Table UI/UX refinement only after acceptance, the release-level gate (D-8) and `main` integration with explicit risk acceptance. Not authorised: merge to `main`, PROD, VPS changes, IC01 / IC03 / Floating Cards, the UI/UX refinement, comprehensive regression now.

## Table Page Redesign — S9 FINAL LOCAL CANDIDATE prepared (2026-12-13): S9-1 and S9-2 ACCEPTED; confidentiality dispositions approved; (earlier state, superseded by the section above)

[DECISION] ([DEC-221 Amendment 37](DECISIONS.md)) The owner accepted **S9-2** (`8176a4b`, documentation `4efed1e`; trees `backend/app` `5a889e9`, `frontend` `1906002`): the redesigned Table as the default main Table entry **on DEV only**, "Table (legacy)" as the fallback, the explicit preview, Split View, the development-only startup safeguards and the corrected DEC-222 scanner. Historical confidentiality dispositions approved: 26 PNG versions retained, 25 S4 versions authorised, three labels accepted, 27 inherited path lines redacted forward-only (done), exposure record kept, no history rewrite. **Not blanket authorisation; the final DEC-222 scan over the complete intended history remains mandatory.** D-3, D-6, D-7, D-8, D-10 unresolved (wording and gates in [the closure record](TABLE_PAGE_REDESIGN_S9_CLOSURE_2026-12-13.md)). **S8 owner UAT is still pending** (deployed DEV = `13445c3`; no correction exists; absence of corrections is not acceptance).
[DONE] Final local S9 candidate prepared and verified by tree identity (production trees unchanged since S9-2; closure commit is documentation plus the 19-line `HANDOFF.md` redaction). Nothing pushed, merged or deployed.
[OPEN] Owner decision on the wider inherited path exposure (45 further files, identical in `origin/main`, not redacted); owner choice between publishing S9 to DEV now or after S8 UAT (a DEV publication replaces the S8 candidate under UAT and clears ephemeral workspace state); recommended publication instruction in the closure record, section 6.
[NEXT] Owner review; publication only on separate authorisation; then DEV UAT of the default Table, the D-8 release gate, and only afterwards the dedicated UI/UX refinement (D-4).

(Earlier today: S9-1 accepted write protection, not absolute immutability, the float analogue channels sharing the pandas block are read-only; S9-2 DEV default exposure, scanner hardening and the 51-PNG review — see [S9-2](TABLE_PAGE_REDESIGN_S9_2_2026-12-13.md), [S9-1](TABLE_PAGE_REDESIGN_S9_1_2026-12-13.md).)

## Table Page Redesign — S6 per-table export COMPLETE, UAT corrections on DEV (`3bd5ab0`); S7 (resize, reorder, selection, copy) COMPLETE — OWNER UAT ACCEPTED on DEV (`09e1967`), UAT-001 cosmetic correction local; S8 integration candidate (calculated channels + calibration relocation + UAT-001 + timing-proof cache) complete locally, awaiting the owner's publication review (2026-12-12)

[DECISION] The owner accepted the S6 implementation in principle and confirmed its implementation choices ([DEC-221 Amendment 21](DECISIONS.md); E-1 to E-5 of Amendment 20 are preserved): CSV 20,000,000 and XLSX 4,000,000 data-cell DEV defaults, one generation per process, 1 GiB export storage, 256-bit tickets, 300 s expiry, three redemptions, 180 s silent-hold timeout, `D<n>` Time-of-Day prefix, ` #2` header suffix, hidden-frame native download, CSV header neutralisation. [DONE] Branch `feature/table-s6-export-20261211` (local, nothing pushed): backend (`table_export_service.py`, `table_export_format.py`, `table_exports.py`, `TableExportLimits`), frontend (`table-export.js`, the Export popover and status line), tested code `714a8fc`, closure code `6e1a203` (production trees `backend/app` `862b0c010d63f185ba88b83acd4044db009972a0`, `frontend` `7cd3532f05491e4f1089e806e66400680b2e1c48`), record [TABLE_PAGE_REDESIGN_S6_2026-12-11.md](TABLE_PAGE_REDESIGN_S6_2026-12-11.md) (§15 = the closure).
[DONE] Closure findings, corrected within the existing capability-based architecture (the corrections beyond the literal "confirm / verify" wording — the access-log redaction, the mid-generation storage abort and the workspace binding — are offered for owner acceptance): the download ticket was written to the application's (uvicorn) access log — now redacted; the storage reservation was an estimate that narrow tables exceed — accounting now follows the bytes on disk and the export stops at the budget; a delivered export's expiry timer spoke in a *new* workspace after Start new workspace — every export is now bound to its workspace; the status read 100 % while a workbook was zipped — now "Finalising Excel file…". Verified: backend closure suite (58 tests + static guards), the whole S6 browser specification (21 scenarios) on Chromium, Firefox and WebKit including the application's real reset dialog.
[OPEN] **DEV UAT / deployment verification (not established locally):** real Microsoft Excel behaviour; the actual proxy and native download behaviour, **including whether the proxy logs the ticket path** (the repository holds no proxy configuration); hosted resource consumption on the 2 vCPU VPS; ordinary Table responsiveness during generation; headed Chrome, Edge, Firefox and Safari download behaviour; the remaining unauthenticated capability-token limitations (a bearer URL; the workspace id is the only credential). Production sizing is a separate mandatory activity. Integration of S3 to S6 into `main` remains a separate gated step (the local `main` worktree is stale at `53f0319c`; `origin/main` is `930c782`).
[DECISION] ([DEC-221 Amendment 22](DECISIONS.md)) The four closure changes are accepted and S6 is COMPLETE at `6a43e214586deffe4bd252c0da7fa4fb2b627d32` (trees `backend/app` `862b0c01…`, `frontend` `7cd3532f…`). The storage check is a chunk-boundary guard, not a strict filesystem quota. The DEC-222 deny-list now lives in a durable private directory outside the repositories; the scan tool refuses a missing or empty list. The 172 items of the `origin/main` scan were classified against the remote refs: all already published, none new ([PUBLICATION_CONFIDENTIALITY.md](PUBLICATION_CONFIDENTIALITY.md) §7); the historical review remains a **main-integration gate**.
[DONE] Published as `uat/dev-table-s6-20261212` @ `9b0c4d9` (production trees unchanged) and deployed to DEV only (CI 48895984248 green after a test-only fix of three inventories found by the first CI run 48893445837; Deploy Powerwave 48897719225, `target=dev`); synthetic API/asset smoke 32/32 ([TABLE_PAGE_REDESIGN_S6_DEV_2026-12-12.md](TABLE_PAGE_REDESIGN_S6_DEV_2026-12-12.md)). PROD, `main`, IC01, IC03 and the S5/S4 UAT branches are untouched. Rollback: dispatch Deploy Powerwave on `uat/dev-table-s5-20261211` (`f91e898`), `target=dev` (not `main`).
[OPEN] Browser behaviour on DEV is not verified (corporate sign-in redirect); **reverse-proxy ticket logging is unverified** (no authorised VPS access; read-only check listed in the record); the owner's S6 UAT has not been performed; the main-integration confidentiality review stays a gate.
[DONE] Owner UAT corrections: S6 UAT-001 and UAT-002 accepted (`7fae8a9`); S6 UAT-003 (calibration icon + reason-specific tooltip, shared by the Table and Waveform sidebars and the legend) implemented locally with targeted checks only ([record §6](TABLE_PAGE_REDESIGN_S6_DEV_2026-12-12.md)). Nothing is pushed or deployed; DEV remains at `9b0c4d9` until the owner approves the accumulated set.
[DONE] UAT-001 to UAT-003 published as `uat/dev-table-s6-uat-20261212` @ `3bd5ab0` and deployed to DEV only (CI 48918858754, deploy 48920311565; identity check 7/7; backend tree unchanged; rollback `uat/dev-table-s6-20261212` @ `9b0c4d9`) — [record §7](TABLE_PAGE_REDESIGN_S6_DEV_2026-12-12.md).
[DECISION] ([DEC-221 Amendment 24](DECISIONS.md), [Amendment 25](DECISIONS.md)) The owner approved the S7 design decisions O-1 to O-12 and authorised S7-1 to S7-5 (variable-width geometry, resize and auto-fit, reorder with export-order integration, cell selection, clipboard copy) as one consolidated phase on `feature/table-s7-interactions-20261212`; the wait for final S6 UAT acceptance was lifted. S7-6, persistence, S8 and S9 are deferred.
[DONE] S7-1 to S7-5 are IMPLEMENTED and validated locally with targeted tests (`9fb5348`, `461d808`, `18d364f`, `e8d7213`; `backend/app` tree unchanged `862b0c01…`; frontend tree `5509e6f9…`): the specifications pass on Chromium, Firefox and WebKit; the frontend canonical timestamp text equals the backend's over 6,052 golden comparisons in all three engines (no backend copy endpoint). Record: [TABLE_PAGE_REDESIGN_S7_2026-12-12.md](TABLE_PAGE_REDESIGN_S7_2026-12-12.md). Nothing is pushed, merged or deployed.
[OPEN] Owner UAT of S7 (none performed); the S6 UAT-004 correction (`a098c12`, S6 worktree) is to be incorporated once accepted; the S7-0 commit `bf15096` carries a workstation path that must be sanitised before any publication (mandatory gate); a pre-existing data-layer race (a table can stay at "Loading…" after an aborted request) and a time-zone database version skew between the backend and a browser are recorded, not fixed.
[DECISION] ([DEC-221 Amendment 27](DECISIONS.md)) The S7 report was accepted in principle with its implementation choices; closure items done locally: S6 UAT-004 incorporated, the Loading race corrected (regression spec red before / green after), XLSX export-order specifications, a documented timestamp-parity policy (instant parity unconditional; wall-clock parity only where the time-zone databases agree), the S7 history sanitised (see the S7 record §11), the calibration lifecycle recorded on the S6 line with a Recording Details proposal awaiting approval.
[DECISION] ([DEC-221 Amendment 26](DECISIONS.md)) S8-0 (calculated channels in the Table) is authorised as an **assessment only** on `feature/table-s8-calculated-channels` from the committed S7 candidate `096cdef`; the readiness record [TABLE_PAGE_REDESIGN_S8_0_2026-12-12.md](TABLE_PAGE_REDESIGN_S8_0_2026-12-12.md) lists the owner decisions S8-O1 to S8-O10. No S8 production code exists.
[DECISION] ([DEC-221 Amendment 28](DECISIONS.md)) The sanitised S7 candidate `3ef2932` was accepted for DEV publication (not UAT acceptance); published through `uat/dev-table-s7-20261212`; rollback reference `uat/dev-table-s6-uat-20261212` at `3bd5ab0`; timestamp limitation accepted for now (no universal wall-clock parity, Excel interpretation unverified). See the S7 record §14.
[DECISION] ([DEC-221 Amendment 29](DECISIONS.md)) The calibration warning relocation is implemented locally on `feature/calibration-recording-details-20261212` (frontend only; the backend tree is byte-identical to the S7 candidate): a Calibration row in Recording Info, and the homogeneous unverified marker removed from the Table sidebar, the Waveform sidebar and the legend; mixed and invalid markers kept. Not published; awaiting local review; it is integrated into S8 after acceptance. See [CALIBRATION_RECORDING_DETAILS_2026-12-12.md](CALIBRATION_RECORDING_DETAILS_2026-12-12.md).
[DECISION] ([DEC-221 Amendment 30](DECISIONS.md)) S8-O1 to O10 are approved as amended (stale results are refused, not exportable) and S8-1 to S8-5 are implemented locally on `feature/table-s8-calculated-channels` (additive `calculated` request kind on the S3 / S5 / S6 contracts, a Calculated channels group in the reference recording's node, per-column availability and result revision, exploratory qualifier, export and copy refusal of unusable results); targeted validation green; not pushed or deployed. See [TABLE_PAGE_REDESIGN_S8_2026-12-12.md](TABLE_PAGE_REDESIGN_S8_2026-12-12.md).
[DECISION] ([DEC-221 Amendment 31](DECISIONS.md)) **S7 is COMPLETE - OWNER UAT ACCEPTED** on DEV `09e1967`; the DEV deployment and the rollback reference (`uat/dev-table-s6-uat-20261212` at `3bd5ab0`) are preserved. One cosmetic finding, **S7 UAT-001** (the active cell kept its own outline inside a multi-cell rectangle), is corrected locally (outline only for a one-cell selection; selection state untouched) and validated by targeted tests; it is accumulated with later S7 UAT findings and is not redeployed independently. The documented limitations stand (Excel timestamp interpretation, headed Safari, screen readers, clipboard permission prompts, no universal wall-clock parity). See the S7 record section 15.
[DECISION] ([DEC-221 Amendment 32](DECISIONS.md)) The S8 integration candidate is complete locally on `feature/table-s8-calculated-channels`: S8-1 to S8-5 (accepted in principle), the calibration relocation (Amendment 29, integrated, not published independently), S7 UAT-001 (Amendment 31) and the owner-approved bounded in-memory timing-proof cache (outcome of the cross-recording timing comparison only; 128 entries / 32 per workspace; precondition: sample-instant arrays are never mutated in place) are in. Targeted validation green on Chromium, Firefox and WebKit (two existing S7 selection assertions timing-sensitive on WebKit in one combined run; alone 13/13). Nothing is pushed or deployed; awaiting the owner's publication review. See the S8 record section 9.
[DECISION] ([DEC-221 Amendment 33](DECISIONS.md)) The integrated S8 candidate `e39eba3` is owner-accepted and **S8 local implementation is COMPLETE**; S7 UAT-002 and the cosmetic CSS refinements (`.ww-tg-sticky-top`, `#wwToolbar`, `.ww-time-group-canvas`) are **deferred** to a dedicated UI/UX refinement exercise after the whole Table redesign (not publication blockers); the DEC-015 timestamp-array immutability check is complete with no unresolved risk (convention, not enforced); publication through `uat/dev-table-s8-20261212` to DEV is authorised, rollback reference `09e1967`. Not authorised: `main`, PROD, S9.
[NEXT] The owner's review of the S7 implementation report and UAT; publication needs a separate authorisation and the sanitised history. Not authorised: push, merge to `main`, PROD, S7-6, S8, S9, legacy Table retirement.

## Table Page Redesign — S5 COMPLETE and OWNER UAT ACCEPTED (2026-12-11); S6-0 readiness (export) completed and accepted

[DECISION] The owner completed hands-on UAT of the S5 build on DEV and confirmed that UAT passes ([DEC-221 Amendment 19](DECISIONS.md#amendment-19-2026-12-11-s5-complete-and-owner-uat-accepted-s6-0-readiness-and-design-assessment-only-authorised)). Accepted deployed candidate: `uat/dev-table-s5-20261211` @ `f91e898`; accepted S5c source `a60a48b`; `backend/app` `56a2dda6addf7089c3fb73415a17162577b5eafc`, `frontend/` `9ca24813be48f029354f865ad70692ef3739af1c`. No individual UAT results were supplied and none are recorded. All accepted watch items and technical debt are preserved ([closure record, section 21](TABLE_PAGE_REDESIGN_S5C_CLOSURE_2026-12-10.md#21-owner-hands-on-uat-acceptance-2026-12-11)).
[DONE] Preserved: the published UAT branch at `f91e898`; the S4 rollback branch `uat/dev-table-s4-20261206` at `4db7cd9` (rollback = Deploy Powerwave on that ref, never `main`); `main` (`930c782`), PROD, IC01, IC03, Timestamp Display Standardisation.
[OPEN] **Integration of S3 to S5 into `main` is a separate gated step, not performed:** a merge auto-deploys DEV over the accepted UAT build; PROD needs production sizing; IC01 reconciliation (O-12) is pending.
[NEXT] S6 per-table export: **S6-0 readiness and design assessment only** on `feature/table-s6-export-20261211` ([S6-0 record](TABLE_PAGE_REDESIGN_S6_0_2026-12-11.md)); no S6 production code until the owner approves the design decisions E-1 to E-5. S7 to S9 and the legacy Table retirement are not authorised.

## Table Page Redesign — S5c-6 final optimisation and closure (2026-12-10 / 2026-12-11): ACCEPTED COMPLETE by the owner at `a60a48b`; DEPLOYED TO DEV @f91e898 (2026-12-11); owner hands-on UAT subsequently passed (2026-12-11, see the section above)

[DECISION] The owner decided D-1 (staged horizontal column virtualisation, OP-F1A first), D-2 (OP-B1 characterisation only), D-3 (WebKit investigation, narrow confirmed corrections), D-4 (60-minute soak) and OP-B2 ([DEC-221 Amendment 15](DECISIONS.md#amendment-15-2026-12-10-s5c-6--s5c-report-reviewed-d-1-to-d-4-and-op-b2-decided-s5c-6a-to-s5c-6d-final-optimisation-and-closure-authorised)), then adopted a risk-based, proportionate regression strategy ([Amendment 16](DECISIONS.md#amendment-16-2026-12-10-s5c-6--risk-based-proportionate-regression-strategy-adopted-for-the-s5c-closure-owner-approved-governance-decision)): the comprehensive regression is not repeated for test-only corrections or documentation.
[DONE] On `feature/table-s5c-closure-20261210` (from `041aa83`): **OP-F1A** horizontal DOM virtualisation (a wide table renders only the channel columns near the viewport plus a spacer; the logical table, requests, API, cache, timestamps and group state are unchanged; DOM cells bounded at 624; no request on horizontal scrolling; cell equivalence 0 mismatches in about 51,000 cells; wide-table vertical, navigation and Go to Time / Apply / Reset 2–6× faster; narrow tables unchanged; horizontal *stress* scrolling of very wide tables costs more, p95 33–50 ms); **OP-B2** (diagnostic `build_ms` timer, `perf_counter`; 4 tests); the WebKit failures root-caused (test assumptions, no production defect); the OP-B1 admission characterisation (no estimate or default changed; F4 is refused by the retained and the working-memory estimates independently); the registered `table-s3-data-viewer` intermittent root-caused (a test race); a 60-minute soak (6,110 operations, 0 page / console errors, 0 backend 5xx, final values exact; heap maxima rise with the data cache until its 3,000,000-cell budget, then plateau at about 52 MiB). Production difference to `041aa83`: four files (`table_sync_cache.py`, `table-grid.js`, `table-workspace.js`, `table-page.css`). Full backend 19,842 / 0 failed; full browser 2,310 tests: 2,246 passed, 12 failed (3 = a defect of the new final-row spec, corrected afterwards; 7 persisting registered failures; 2 registered intermittents), 52 skipped. Record: [S5c-6 closure](TABLE_PAGE_REDESIGN_S5C_CLOSURE_2026-12-10.md).
[DONE] **F-1 corrected (2026-12-11, [DEC-221 Amendment 17](DECISIONS.md#amendment-17-2026-12-11-s5c-6--s5c-6-report-accepted-subject-to-f-1-remaining-performance-observations-dispositioned-f-1-correction-authorised-as-a-consistent-scroll-geometry-seven-recording-instrumentation-separated)):** in the scaled geometry (more than 363,636 rows) the final native row was only 3–17 of 22 px visible and the scroll height grew at every gesture at the end (pre-existing at `041aa83`). Corrected as one consistent scroll geometry in `table-grid.js` (a pure forward map, a continuous end lift of up to 21 px over the last 176 px, an exact extent with no row beyond it, and the exact inverse for Go to Time and anchor restoration); verified in Chromium, Firefox and WebKit (final row 22 of 22 px visible, scroll height constant, monotonic map, Go to Time / anchor fixed point, toolbar Apply / Reset, wide and synchronised tables up to 0.92 million union rows). The seven-recording scenario runs in all three engines; the backend skip inventory (507 → 578) is reconciled (71 tests skipped because `sh` was not on `PATH`). Record: [section 18](TABLE_PAGE_REDESIGN_S5C_CLOSURE_2026-12-10.md#18-final-targeted-closure-addendum-f-1-corrected-2026-12-11).
[DECISION] **Owner acceptance (2026-12-11, [DEC-221 Amendment 18](DECISIONS.md#amendment-18-2026-12-11-s5-dev-publication--s5c-accepted-complete-at-a60a48b-remaining-observations-accepted-for-the-s5-dev-uat-dev-only-publication-of-the-accepted-candidate-authorised)):** S5c is accepted COMPLETE at `a60a48b` (production trees `backend/app` `56a2dda`, `frontend` `9ca2481`); the remaining observations are accepted as documented limitations and S5 DEV UAT watch items (none root-caused); OP-F1B and OP-B1 production optimisation stay deferred; publication of the accepted candidate to **DEV only** (branch `uat/dev-table-s5-20261211`, existing CI and Deploy Powerwave workflow, `target=dev`) is authorised. DEV is on `4db7cd9`, which is the rollback reference (dispatch Deploy Powerwave on `uat/dev-table-s4-20261206`, `target=dev`; not on `main`). No merge to `main`, no PROD, no S6 to S9, no legacy Table retirement. The deployment outcome and the owner UAT are recorded in the post-deployment record.

[DONE] **DEV deployment (2026-12-11):** branch `uat/dev-table-s5-20261211` @ `f91e898` (accepted `a60a48b` + the acceptance-documentation commit; production trees `backend/app` `56a2dda`, `frontend` `9ca2481`); DEC-222 scan 0 findings; CI run `48682268774` and Deploy Powerwave run `48684665876` (`target=dev`) succeeded. **Verified (API, assets, deployment): 22 of 22** - DEV `/health` and `config.js` show `f91e898`, 14 deployed assets match the git blobs, the independent and synchronised Table routes are exposed and return exact results (including a 400,001-row final row). **Not verified: the browser interaction checks** (Apply / Reset / Go to Time in the UI, horizontal column virtualisation, scaled final-row visibility, Synchronise / Unsynchronise, Table / Waveform navigation, workspace reset) because browser access to DEV is blocked on the verification machine; hands-on UAT has not passed. Record: [S5c closure record, section 20](TABLE_PAGE_REDESIGN_S5C_CLOSURE_2026-12-10.md#20-dev-deployment-record-2026-12-11). **Rollback = Deploy Powerwave on `uat/dev-table-s4-20261206` (`4db7cd9`), `target=dev`; not `main`.**

[DONE] The owner hands-on UAT of the DEV build was completed and accepted (2026-12-11, see the section above). The published UAT branch stays at `f91e898` (the deployed candidate). Not authorised: S6 to S9, legacy Table retirement, further optimisation, merge to `main`, PROD, further pushes; production sizing is mandatory before any PROD deployment.

## Table Page Redesign — S5c performance, scalability and lifecycle hardening (2026-12-10): COMPLETE WITH CONDITIONS; local; awaiting owner acceptance

[DECISION] The owner accepted S5b as COMPLETE at `453d380` and approved P1–P8 ([DEC-221 Amendment 14](DECISIONS.md#amendment-14-2026-12-09-s5c--s5b-accepted-complete-at-453d380-s5c-methodology-p1p8-approved-s5c-performance-scalability-and-lifecycle-hardening-authorised)). S5c is measurement-first and evidence-driven.
[DONE] On `feature/table-s5c-hardening-20261209` (from `453d380`): readiness, a backend characterisation (linear union-index build ~70 ns per row; admitted to about 1.7 M participating rows under the defaults; 300 lifecycle cycles flat; cache pressure and concurrency bounded), a frontend scalability study (first usable table within the objectives for every class when cold; wide tables of 80 columns and above miss the smoothness objectives, cause: main-thread render cost ~10 µs per rendered cell per render), lifecycle and 30-minute stress (bounded, 0 page errors), Chromium / Firefox / WebKit and network profiles N0–N4. **Production code unchanged** (`backend/app` and `frontend/` identical to `453d380`); only test support, specifications and documentation were added. Full backend 19,838 / 0 failed; full browser 2,294 tests: 2,235 passed, 12 failed (7 persisting registered failures, 2 observed intermittents, 3 S5c specifications whose fixture gate was corrected afterwards), 47 skipped. Record: [S5c](TABLE_PAGE_REDESIGN_S5C_2026-12-09.md).
[OPEN] Owner decisions D-1 (wide-table column windowing, OP-F1), D-2 (retained-size estimate that refuses a group that fits, OP-B1), D-3 (five WebKit specification failures), D-4 (60-minute soak, headed frame pacing); a third registered browser intermittent (`waveform-legend-visibility`); the registered browser baseline is partly environment-dependent (46 of 53 passed in a clean run). Nothing pushed, merged or deployed; DEV unchanged (`4db7cd9`).
[NEXT] Owner acceptance of the S5c report; publication / DEV deployment and S5 UAT need separate authorisation; production sizing is mandatory before PROD. S6–S9 and the legacy Table retirement are not authorised.

## Table Page Redesign — S5b final closure (2026-12-09): accepted COMPLETE by the owner at `453d380`

[DECISION] The owner approved B-C1 to B-C8 ([DEC-221 Amendment 13](DECISIONS.md#amendment-13-2026-12-07-s5b-final-closure--b-c1-through-b-c8-approved-s5b-remains-complete-with-conditions-until-they-are-closed)).

[DONE] Lineage continuity is now classified from observed authoritative group transitions, a timing correction is detected from the authoritative source summaries, and nothing is prepared while Table is hidden; genuine backend integration closes V1 (Time-of-Day), V2 (elapsed-only), V3 (NaN / Inf), V4 (inactive-bridge refusal) and V5 (resource limit); 19 actual screenshots were reviewed (3 findings corrected). Full backend 19,827 / 0 failed; full browser 2,279 tests with only the 53 registered baseline failures plus 2 stalls that pass in isolation (0 new regressions). A sanitised replay candidate exists for the confidentiality blocker. A narrowly scoped closure polish then implemented the approved previous-result emphasis (accent, medium weight, existing indicator), added deterministic visual assertions, corrected one test race and withdrew the unsupported "machine suspension" attribution of two intermittent browser failures (cause unconfirmed / unexplained) — see the closure record, section 12. Record: [S5b final closure](TABLE_PAGE_REDESIGN_S5B_CLOSURE_2026-12-07.md). Nothing pushed, merged or deployed; DEV unchanged (`4db7cd9`).

[NEXT] Owner acceptance of the closure report; S5c (hardening) and publication need separate authorisation. Mandatory before any PROD release: production sizing and release-readiness assessment.

## Table Page Redesign — S5a-1 final closure (2026-12-07): backend COMPLETE; awaiting owner acceptance; S5b not authorised

[DECISION] The owner approved C-1 to C-8 ([DEC-221 Amendment 11](DECISIONS.md#amendment-11-2026-12-07-s5a-1-final-closure--c-1-through-c-8-approved-c-1-correction-and-c-8-demand-driven-index-construction-authorised)).

[DONE] Local branch `feature/table-s5a1-sync-engine-20261206`: C-1 (an inactive member's unused sample axis is no longer a Gate 1 matter; Gate 2 applies to participants only, in full at activation) and C-8 (additive `build_index: false` assessment-only mode on the existing `eligibility` endpoint: builds, admits and evicts nothing; full preparation stays the default). Measured: sequential activation of 6 participants builds **1** index instead of 6 (evictions 0 instead of 5; ×10 whole sequence 770 ms instead of 1,946 ms; peak memory unchanged). Full backend 19,819 tests, 0 failures, no baseline test changed; focused browser 238 passed / 0 failed. Records: [final closure](TABLE_PAGE_REDESIGN_S5A1_FINAL_CLOSURE_2026-12-07.md) and the [S5b backend contract](TABLE_PAGE_REDESIGN_S5B_BACKEND_CONTRACT_2026-12-07.md). Nothing pushed, merged or deployed; DEV unchanged (`4db7cd9`).

[NEXT] Owner acceptance of the S5a-1 final report; S5b needs separate authorisation and design approval. Mandatory before any PROD release: production sizing and release-readiness assessment (limits are provisional DEV settings).

## Table Page Redesign — Slice S5a-1 closure (2026-12-07): shared-cache correction applied locally (superseded in part by the final closure above)

[DECISION] The owner accepted the S5a-1 engineering direction, **authorised the narrow correction of the shared S3 axis-profile cache race**, accepted C-2, C-3, C-4 and C-7, superseded C-6, kept C-1, C-5 and C-8 under review, kept the DEV limits provisional and made a production sizing and release-readiness assessment mandatory before any PROD release ([DEC-221 Amendment 10](DECISIONS.md#amendment-10-2026-12-07-s5a-1-closure--the-shared-axis-profile-cache-correction-authorised-c-2-c-3-c-4-c-6-c-7-dispositioned-c-1-c-5-c-8-under-review)).

[DONE] Branch `feature/table-s5a1-sync-engine-20261206`: one `threading.Lock` now guards every access to `table_data_service._PROFILE_CACHE` (a leaf lock, never held across a profile computation); the S5-only lock is removed; the defect was reproduced first (123 errors in 3,200 independent operations, 35 in the mixed case) and is 0 in every scenario after; read-only clarifications of C-1, C-5, C-8 and the BEN5K grouping-versus-eligibility distinction are recorded with characterisation tests and **no behaviour change**. Records: [closure](TABLE_PAGE_REDESIGN_S5A1_CLOSURE_2026-12-07.md) and [S5a-1](TABLE_PAGE_REDESIGN_S5A1_2026-12-06.md). Nothing pushed, merged or deployed; DEV unchanged (`4db7cd9`).

[OPEN] Owner review of C-1 (an inactive member's unsupported sample axis is currently refused at Gate 1), C-5 (the clarification shows the CSV / Excel guard refuses only spread axes) and C-8 (S5b should not call a building eligibility per channel toggle); the mandatory production sizing assessment. **S5b (the frontend) is not authorised.**

## Table Page Redesign — Slice S5a-0 complete locally: engineering readiness and validation foundation (2026-12-06)

[DECISION] The owner approved the S5 governing principles and policies and authorised S5a-0 only ([DEC-221 Amendment 8](DECISIONS.md#amendment-8-2026-12-06-slice-s5a-0--s5-governing-principles-and-policies-approved-s5a-0-engineering-readiness-and-independent-validation-foundation-authorised)).

[DONE] Branch `feature/table-s5a0-readiness-20261206` (from the corrected S4 lineage `84477d3`): independent Oracle A (source truth) and Oracle B (canonical synchronisation truth), deterministic fixtures A–J, seeded property tests with mutation checks, a pinned synthetic seven-recorder benchmark fixture, the importer provenance and fallback-timestamp assessment, a time-of-day key assessment, a proposed identity and lifecycle contract, a transport contract and a measured union-architecture comparison, and the reconstructed DEC-222 confidentiality scan. 588 new tests pass (23 skips by design); 693 existing timestamp, Time Group, Table and importer tests pass. **No production code changed.** Record: [TABLE_PAGE_REDESIGN_S5A0_2026-12-06.md](TABLE_PAGE_REDESIGN_S5A0_2026-12-06.md). Nothing pushed, merged or deployed.

[OPEN] Verdict READY WITH CONDITIONS for S5a-1, which is **not authorised**: owner decisions U-1 (inactive bridge with a non-authoritative anchor), U-2 (BEN5K interim eligibility), U-3 (Excel numeric-date resolution), U-4 (union architecture) and U-6 (group spanning more than 104 days), and approval of the identity / lifecycle and transport contracts.

## Table Page Redesign — Slice S4 closed with conditions; UAT-002 applied locally (2026-12-06)

[DECISION] The owner passed S4 UAT (including Time Range and Go to Time) and approved UAT-002: the redundant timezone label beside Reset in every table's Time Range toolbar is removed; the Timestamp column header keeps the zone ([DEC-221 Amendment 6](DECISIONS.md#amendment-6-2026-12-06-slice-s4-closure--s4-owner-uat-passed-uat-002-approved-redundant-timezone-label-removed-from-the-per-table-toolbar)). No further dedicated owner UAT is required for it.

[DONE] Implemented and verified locally on `feature/table-s4-uat-cosmetic-01-20261206` (from `4db7cd9`); focused S4 browser set 79 passed, S4 backend guards 75 passed. Record: [TABLE_PAGE_REDESIGN_S4_UAT002_2026-12-06.md](TABLE_PAGE_REDESIGN_S4_UAT002_2026-12-06.md). Nothing pushed, merged or deployed; DEV runs `4db7cd9` (without UAT-002).

[DONE] UAT-003 (owner-authorised 2026-12-06, [DEC-221 Amendment 7](DECISIONS.md#amendment-7-2026-12-06-slice-s4-uat-003--the-timestamp-header-and-rows-follow-the-display-timezone)): the Timestamp header and the rows already drawn follow the display timezone (three gaps in `table-grid.js` rendering invalidation, not one); record [TABLE_PAGE_REDESIGN_S4_UAT003_2026-12-06.md](TABLE_PAGE_REDESIGN_S4_UAT003_2026-12-06.md); local, unpushed; DEV still runs `4db7cd9`.

[OPEN] Next slice: S5 synchronised tables, planned but **not authorised**: [TABLE_PAGE_REDESIGN_S5_PLAN_2026-12-06.md](TABLE_PAGE_REDESIGN_S5_PLAN_2026-12-06.md); its gates (O-1 collision and precision handling, filter transfer, Time-of-Day synchronisation, oracle fixture) are open.

## Table Page Redesign — Slice S4 implemented locally: per-table time controls (2026-12-06)

[BUILT] Branch `feature/table-s4-time-controls-20261206` on the sanitised baseline `80f0f28` (`uat/dev-table-s3-20261205`). **Nothing pushed, merged or deployed**; DEV still runs the accepted S3 candidate. The owner passed S3 UAT (O-4 closed, practical O-10 acceptance for the tested workload) and approved UAT-001 (vertical gridlines on every data column, separate commit) and a revised toolbar architecture: the workspace keeps only Synchronise; every table has its own From / To / Apply / Reset, Go to Time and (disabled) Export. Per-table Time Range, Reset and Go to Time work in the table's own time basis (absolute in the display timezone, Time-of-Day, elapsed) on additive `table-range` / `table-nearest` endpoints (binary search on the native integer-nanosecond axis). Backend 17,681 passed / 411 skipped / 0 failed; full browser 2,158 passed / 24 skipped / 8 failed (7 known baseline + 1 known intermittent). Record: [TABLE_PAGE_REDESIGN_S4_2026-12-06.md](TABLE_PAGE_REDESIGN_S4_2026-12-06.md); contract: [specification](TABLE_PAGE_DESIGN_SPECIFICATION.md) sections 16–17.

[DECISION] [DEC-221 Amendment 5](DECISIONS.md#amendment-5-2026-12-06-slice-s4--s3-owner-uat-passed-uat-001-approved-table-toolbar-architecture-revised-to-per-table-controls-s4-authorised). S5 and later are **not** authorised; global time controls are superseded and not implemented.

[OPEN] Owner UAT of the new controls and wording; the provisional 240 px minimum with the toolbar; Firefox / Safari; a Docker image build; S5 prerequisites (O-1 collision handling, filter transfer between independent and synchronised tables).

## Publication-safe Table S0–S3 candidate prepared locally (2026-12-06)

[BUILT] A publication-safe replay of Table Page Redesign S0–S3 (`uat/dev-table-s3-20261205`, based on `origin/main` `930c782`) exists: owner-recording-derived evidence withheld and archived privately, introduced documentation redacted, owner-data specs configured privately. See [PUBLICATION_CONFIDENTIALITY.md](PUBLICATION_CONFIDENTIALITY.md). Not merged or deployed; publication approved by the owner ([DEC-222](DECISIONS.md#dec-222--publication-confidentiality-owner-recordings-and-recording-derived-evidence-are-private-by-default)).

[OPEN] Linux CI on the pushed branch; DEV deployment (separately authorised); confidentiality review of older evidence already on `main`.

## Table Page Redesign — Slice S3 implemented locally, awaiting owner review and the first interactive UAT (2026-12-05)

[BUILT] Branch `feature/table-s3-data-viewer-20261205` (worktree `.local-data/table-s3`) on S2b `e460ebe` (S2b accepted by the owner as COMPLETE WITH CONDITIONS); implementation commit `ec89854`. **Nothing pushed, merged or deployed.** The Table page is now a functional, full-resolution independent recording data viewer: an additive `POST .../sources/{id}/table-window` endpoint returns native samples for the SELECTED columns and a bounded row window (exact integer-nanosecond timestamps, explicit value states); `frontend/table-format.js`, `table-data.js` and `table-grid.js` format values (shortest round-trip) and timestamps (display-timezone authority, single date once in the header), cache them within a bound, and render only the rows near the viewport (scroll range scaled above the browser limit, so the final native row is always reachable). The existing `GET .../table` endpoint, Split View and the legacy Table are untouched; the feature gate is unchanged; toolbar controls stay disabled. Record: [TABLE_PAGE_REDESIGN_S3_2026-12-05.md](TABLE_PAGE_REDESIGN_S3_2026-12-05.md); decisions: [DEC-221 Amendment 4](DECISIONS.md#amendment-4-2026-12-05-slice-s3--table-ordering-group-selection-o-3-o-4-o-5-and-o-10-decided-independent-data-viewer-authorised); contract: [TABLE_PAGE_DESIGN_SPECIFICATION.md](TABLE_PAGE_DESIGN_SPECIFICATION.md) section 15.

[DECISION] Approved 2026-12-05: tables follow the sidebar's recording order and columns their activation order (Timestamp first); Show all / Hide all keep the Waveform convention under a search filter; O-3 (empty / `0` / `NaN` / `Inf` / `-Inf` / `N/A`), O-4 (shortest round-trip, visual acceptance subject to UAT), O-5 (compact timestamps) and the provisional O-10 targets. S4 and later slices are **not** authorised.

[OPEN] Owner review of S3 and the first interactive UAT (the evidence set in the record, section L); O-4 numerical-display acceptance; O-10 final performance acceptance from the measured results; the approved mockup comparison (the mockup is not available to the agent), the provisional 240 px minimum, Firefox / Safari, an actual Docker image build with asset HTTP verification (none performed); O-7 before S4; O-1 collision / unsupported-precision handling before S5. IC01 (`7f66c74`) overlaps only `frontend/index.html`, where both add script tags at the end of the document (a textual conflict to expect at reconciliation).

## Table Page Redesign — Slice S2b implemented locally (2026-12-05; accepted by the owner as COMPLETE WITH CONDITIONS)

[BUILT] Branch `feature/table-s2b-channel-selection-20261205` (worktree `.local-data/table-s2b`) on S2a `54a972a` (S2a accepted by the owner with conditions). **Nothing pushed, merged or deployed.** The Table sidebar now selects channels: a click activates / deactivates a column in a page-local, in-memory selection keyed by the signal catalogue's stable key (`frontend/table-selection.js`); `frontend/table-workspace.js` draws one table container per recording with an active channel (structural timestamp column, channel headers, **no sample values** and an explicit note), which drives the S1 adaptive layout (0 / 1 / 2 / 3+ tables). The Table never reads or changes the Waveform selection. Record: [TABLE_PAGE_REDESIGN_S2B_2026-12-05.md](TABLE_PAGE_REDESIGN_S2B_2026-12-05.md); decisions: [DEC-221 Amendment 3](DECISIONS.md#amendment-3-2026-12-05-slice-s2b--table-channel-selection-and-recording-tables).

[DECISION] Search / expansion logic is **not** consolidated between the pages (bounded technical debt); page interaction state stays independent. S3 and later slices are **not** authorised.

[OPEN] Owner review of S2b; interactive owner UAT, mockup comparison, the 240 px minimum, Firefox / Safari, a Docker image build with asset HTTP verification and numerical-display UAT are carried forward, **not performed**; O-3, O-4, O-5, O-10 before S3; O-7 before S4; O-1 collision handling before S5. Two S2a full-run failures remain unexplained (not reproduced; risk low).

## Table Page Redesign — Slice S2a implemented locally (2026-12-05; accepted by the owner with conditions)

[BUILT] Branch `feature/table-s2a-shared-sidebar-20261205` (worktree `.local-data/table-s2a`) on S1 `8e27c04` (which contains S0 `1498380`). **Nothing pushed, merged or deployed.** The Waveform's own hierarchy renderer now runs under an explicit **rendering context** (`wwSidebarRenderWithContext`; Waveform is the default and its markup is byte-identical to S1's, golden-checked); the Table sidebar (`frontend/table-sidebar.js`, one new Dockerfile `COPY`) renders that hierarchy in the Table context (no Phase / Cur A / Cur B, no Reference / placement badge, no PU status, no cursor badges) and draws "active" from a **selection adapter** that is the null object in S2a (nothing active, a click changes nothing; S2b implements it). The Table sidebar uses the application's responsive drawer below 900 px (S1's limitation closed). Record: [TABLE_PAGE_REDESIGN_S2A_2026-12-05.md](TABLE_PAGE_REDESIGN_S2A_2026-12-05.md); decisions: [DEC-221 Amendment 2](DECISIONS.md#amendment-2-2026-12-05-slice-s2a--o-11-and-o-12-closed-shared-sidebar-adaptation-authorised).

[DECISION] O-11 (Table sidebar omits the Waveform-only reference / cursor / alignment elements, retains everything else) and O-12 (continue from `8e27c04` without waiting for IC01; IC01 stays isolated and unmodified; intended landing order S0, S1, S2a, then IC01 reconciliation after a fresh assessment and explicit approval; **nothing integrated**) are closed. The S0 and S1 records carry append-only corrections about IC01 (two `index.html` conflicts, 16 assets without Dockerfile `COPY`, own navigator DOM, HCG / timestamp-display compatibility unverified).

[OPEN] Owner review of S2a; S2b is **not** authorised. Carried forward, not performed: interactive owner UAT of the Table page (consolidated with S2b/S3), mockup comparison, the provisional 240 px minimum height, Firefox / Safari, an actual Docker image build with asset HTTP verification, numerical-display UAT; O-1 (collision handling), O-3, O-4, O-5, O-7, O-10.

## Table Page Redesign — Slice S1 implemented locally (2026-12-04; interactive owner UAT consolidated with S2b/S3 by the 2026-12-05 direction)

[BUILT] Branch `feature/table-s1-standalone-shell-20261204` (worktree `.local-data/table-s1`) stacked on the unmerged S0 commit `1498380` (itself on `origin/main` `930c782`). **Nothing pushed, merged or deployed.** The standalone Table page shell: independent `table-page` page (`#pageTable`), compact disabled toolbar (From / To / Apply / Reset / Synchronise / Go to Time / Export), an empty sidebar integration boundary, an empty state and the CSS-flexbox adaptive layout (1 table = full height, 2 = equal halves, ≥ 3 = half-height with outer scroll, 240 px provisional minimum). New files `frontend/table-page.js` / `.css` plus two Dockerfile `COPY` lines. Record: [TABLE_PAGE_REDESIGN_S1_2026-12-04.md](TABLE_PAGE_REDESIGN_S1_2026-12-04.md) (S0 record: [TABLE_PAGE_REDESIGN_S0_2026-12-04.md](TABLE_PAGE_REDESIGN_S0_2026-12-04.md)); decisions: [DEC-221 Amendment 1](DECISIONS.md#amendment-1-2026-12-04-slice-s1--o-1d4-o-2d3-o-6-and-o-9-approved); design reference: [TABLE_PAGE_DESIGN_SPECIFICATION.md](TABLE_PAGE_DESIGN_SPECIFICATION.md).

[DECISION] O-1/D4 (exact integer-ns keys, no tolerance), O-2/D3 (consume authoritative workspace-level groups), O-6 (progressive replacement of the legacy Table UI) and O-9 (bounded asset organisation + Dockerfile) are approved. The merge algorithm is **not** implemented (S5); collision / unsupported-precision handling must be settled before S5.

[BUILT] Transitional exposure (`[PROPOSAL]`, for owner review): the new page is reachable only through a **"Table (preview)"** nav entry that `table-page.js` creates only while the release gate is on (`featureFlags.tablePage` or `?tablePage=1`; with the gate closed the entry does not exist in the DOM); with the gate closed — every environment today — behaviour is identical to before S1 and **Table** keeps opening the legacy sub-view. The Waveform page, its sidebar, `/sources/{id}/table` and Split View are unchanged.

[OPEN] Owner UAT of S1 (it does **not** authorise S2a); the owner-approved HTML mockup was unavailable to the session, so the toolbar follows the control list and existing conventions; Firefox/WebKit were not installed so cross-browser layout is unverified; O-3, O-4, O-5, O-7, O-10, O-11, O-12 (specification §13). S2a is not started.

## Timestamp Display Standardisation (DEC-220 Amendment 1) — implemented locally, awaiting owner review (2026-12-04)

[BUILT] Branch `feature/ts-display-std-20261204` (worktree `.local-data/ts-display-std`), implementation commit **`279a803`**, from accepted main and DEV baseline `91122fa` plus the pending deployment-record documentation. **Not pushed, merged or deployed.** Frontend presentation only: `wwFormatSourceTimestamp` now shows the backend's effective instant (`<field>_utc`) in the configured display timezone for a user-assigned time reference; an unknown basis without an interpretation still shows the raw digits. Recording Details Start/Trigger and both hierarchies (Recording Details, Waveform Available Channels) follow, so the grouping date is the displayed Trigger date (example: raw `2026-10-16 18:03:14.5354` assigned `UTC+00:00`, display timezone Asia/Kuala_Lumpur → `2026-10-17 02:03:14.5354`, Event date `2026-10-17`, recording `02:03:14.535`). The badge, the Recording Timestamp dialog, the backend timestamp engine, effective-UTC authority, eligibility, original metadata, Time Groups and alignment are unchanged. Record: [TIMESTAMP_DISPLAY_STANDARDISATION_2026-12-04.md](TIMESTAMP_DISPLAY_STANDARDISATION_2026-12-04.md).

[DECISION] (owner, 2026-12-19) Layer 1 and Layer 2 UI/UX owner UAT PASSED; the UI/UX is frozen (accepted candidate `2dd0173c`, tree `49b7186a`, fingerprints in `.local-data/c3-2g-layer1-uat/final-cosmetic/accepted-fingerprints.json`). Amended 2G order: legacy dependency assessment, retirement of the legacy user-facing builder, default activation, then hardening. Not authorized: push, merge, rebase, cherry-pick, deployment, integration.

[BUILT - LOCAL, VERIFIED WITH QUALIFICATIONS] `feature/c3-2c-stage1-preflight-20261217` (worktree `.local-data/c3-2c-stage1`): `a2f9f506` (retire the legacy builder, ~2,800 lines and 89 legacy-only declarations; the redesigned editor is unconditional on the ordinary URL, `?ccEditor=foundation` accepted and ignored; Delete and Plot All ported to Saved Channels because only the legacy list had them; Per-Unit Details stays in the shared Waveform channel menu), `2daeeb7c` (static-test migration, `frontend/Dockerfile` copies `calculated-channels-*.js/css` by wildcard, packaging guard), `515ee144` (creation-attempt identity with idempotent replay and a draft locked while an outcome is unknown, atomic name-unique registry add closing the legacy-route race, RMS/ROCOF confirmation provenance on the redesigned path only, browser-test migration), plus the closing docs/diagnostics commit. Record: `docs/project-memory/CALCULATED_CHANNELS_UI_2G_ACTIVATION_HARDENING_2026-12-19.md`.

[RESULTS] Closure selection (235 tests on the pinned `2dd0173c` snapshot) 218 passed / 17 failed (10 superseded stacked heights, 6 workflow-line assertions superseded by the status box, 1 role-pointer intermittent); role-pointer failure diagnosed as test readiness (off-screen button during an asynchronous card reflow, never covered) and corrected: 42/42 and 132/132 repeats; creation hardening backend 21 + browser 8; 1,000,001 samples/channel Create 104-946 ms; Firefox+WebKit 106 passed; packaged-runtime emulation (95 image files, all 31 Calculated Channels assets 200) passed. **A real Docker image build was not run (no container runtime on this machine).**

[OPEN - OWNER] (1) Final local acceptance of the 2G checkpoint. (2) Integration authorization: recommended pinned base `origin/uat/dev-d3-gate-20261219 @ b978a93b` (195 commits ahead of main, based on `930c7824`), source = this branch tip, a new integration branch, 12 overlapping files and 7 conflict hunks (service 2, errors 1, index.html 7 hunks, nf3b token guard 1, three docs) found by a read-only `git merge-tree`; generalise the Dockerfile wildcard to the Table scripts; full backend and browser runs once on the frozen integrated candidate; a real image build in CI. (3) Confirm the Saved Channels Delete/Plot All footer addition and whether Delete needs a confirmation. UAT runtime: `http://127.0.0.1:31701/index.html` (ordinary URL, backend 31700).

## Calculated Channels — Layer 1 cosmetic refinement and guided Operation Configuration, second Slice 2G checkpoint (2026-12-19)

[DECISION] (owner, 2026-12-19) The revised Layer 1 UX was found satisfactory; a bounded cosmetic refinement (category icons, three exact shared Recording Details CSS values, an improved editor header) and the "proposed guided Operation Configuration UI" were approved as ONE bounded checkpoint. The written proposal and mockup were **not located**; the owner's message was the specification (record section 9 lists every interpretation).

[BUILT - LOCAL, VERIFIED] `feature/c3-2c-stage1-preflight-20261217` (worktree `.local-data/c3-2c-stage1`): code `cc4f8c6f` (cosmetic) and `cc5b97a5` (guided configuration) over the Layer 1 record tip `c32cd4cc`; **frontend and tests only, no backend change**; not pushed, merged or deployed. Operation Configuration is numbered (1 Assign inputs, 2 Settings where applicable, 3 Preview & create; Line-to-Line: 1 Select context, 2 Preview & create) with ONE next-action instruction, an Automatic | Manual control for the six power operations, distinct role rows, a compact read-only Settings summary (editable parameters and Missing samples stay visible/reachable), and one workflow line that puts the accent on the real Preview and Create buttons. Nothing in the engineering behaviour, defaults, validation, canonical identity, requests or persistence changed; the editor's pinned resource counts are unchanged (no new observer). Verified: static 2,516 passed / 0 failed; browser family (calculated-channel*, text-spacing, nf3e, three Recording Details specs) 530 passed / 1 failed / 1 skipped, the failure being the known role-pointer hit-test intermittent (9 of 60 repeated executions on this tree; baseline not re-measured). Record: `CALCULATED_CHANNELS_UI_LAYER1_GUIDED_CONFIGURATION_2026-12-19.md`.

[OPEN - OWNER UAT] `http://127.0.0.1:31701/index.html?ccEditor=foundation` (backend 31700; samples `.local-data/c3-2f-uat/samples/`; evidence `.local-data/c3-2g-layer1-uat/cosmetic/`). Owner questions: the reading of the missing proposal; Reverse/Absolute/Addition/Subtraction keep the collapsed editable "Missing samples"; role rows are selected through the role button only; the text colour on accent fills; replacing the inline grid / bolt-shape / back-arrow placeholders; Cancel-style buttons are now 21 px high (below the 24 px WCAG target size; owner values kept). Not run: IC-01 specs, Firefox/WebKit, real owner recordings. Remaining 2G register unchanged; the frontend Dockerfile copies none of the now **31** `calculated-channels-*` files.

## Calculated Channels — Layer 1 UX refinement, first Slice 2G checkpoint (2026-12-19)

[DECISION] (owner, 2026-12-18) Slice 2F final functional UAT passed (acceptance recorded at `7f73411e`); a subsequent owner UX review approved a revised Layer 1 design as the first checkpoint of Slice 2G: two selectable views (**New Calculation** and **Saved Channels (n)**) drawn as the same two equal-height floating cards, direct operation launch (no Configure Operation step), Channel Information inside the Waveform Preview card, and, added during implementation, no top-level heading with the selector at the upper left aligned with the cards. Presentation and navigation only; the `?ccEditor=foundation` gate and the legacy entry are retained; no other 2G item is started.

[BUILT - LOCAL, VERIFIED] `feature/c3-2c-stage1-preflight-20261217` (worktree `.local-data/c3-2c-stage1`), code commit `083a4041` and tests `f434fae0`, `10b0b162` over `7f73411e`; **no backend production change**. One workspace grid draws both views (equal heights and exact top/bottom alignment by construction; shared 260-500 px width resizer; stacked below about 630 px); six categories (14/5/2/1/3/3) and a two-column operation grid with symbols from the existing `glyph` authority; search spans categories; the operation item raises the existing cancelable launch event, then the unchanged bridge (gated: Layer 2; ungated: the legacy builder); Channel Information is collapsed, reads only while open and shows an attention dot for stale, timing, or calibration conditions; the saved waveform is read and drawn only while Saved Channels is shown. Verification (record sections 6 and 8): static suites 2,515/0; whole `calculated-channel*` browser family 426 tests, 423 passed, 3 failed (the pre-existing three-phase role-pointer intermittent, 10/80 on the unchanged baseline versus 7/80 here, and one test that stalled for 3 h (most likely a machine sleep) and passes 16/16 on repetition); IC-01 specs 10/10 on their own runtimes; visible-workflow check of Create + Add to Waveform passed. The vertical Information/Waveform resizer is retired (two specs deleted).

[OPEN - OWNER UAT] `http://127.0.0.1:31701/index.html?ccEditor=foundation` (private runtime, backend 31700; samples in `.local-data/c3-2f-uat/samples/`; screenshots and measurements in `.local-data/c3-2g-layer1-uat/`; checklist and the owner questions in the record). Open questions: the redraw when returning to Saved Channels (one read, about 0.1-0.2 s), the one-pixel card shadow, Channel Information collapsed by default, the 600 px two-column rule, wording. **Remaining 2G register (unchanged, not expanded):** RMS/ROCOF acknowledgement provenance; unknown creation-outcome recovery; the legacy creation name race; the missing frontend Dockerfile assets (now **30** `calculated-channels-*` files); timestamp and hover-precision observations; intermittent historical browser failures; larger-recording performance and cross-browser; default activation and legacy retirement; upstream integration. Record: [CALCULATED_CHANNELS_UI_LAYER1_REFINEMENT_2026-12-19.md](CALCULATED_CHANNELS_UI_LAYER1_REFINEMENT_2026-12-19.md).

## Calculated Channels — Slice 2F: Create and Save Calculated Channels (2026-12-18)

[DECISION] (owner, 2026-12-18) Slice 2E final UAT passed (acceptance recorded at `88f09b4c`); Slice 2F authorized as one bounded checkpoint: permanent creation of validated, previewed calculated channels from the redesigned editor for all 14 operations (Line-to-Line All Three atomic), optional display in the main Waveform, a minimum visual Y span for flat results and linked time-axis navigation between the Input Waveforms and the Preview. 2G (default activation, legacy retirement) is not authorized; the `?ccEditor=foundation` gate and the legacy entry are retained.

[BUILT - LOCAL, VERIFIED] `feature/c3-2c-stage1-preflight-20261217` (worktree `.local-data/c3-2c-stage1`), over the accepted 2E baseline. **One creation authority:** the new `create-reviewed` routes are only a gate (re-validation at samples depth with evidence-bound acknowledgements, the reviewed digests still current, the same readiness gate as Preview, acknowledgement flags only from acknowledged findings, a per-workspace lock) in front of the UNMODIFIED `create_calculated_channel` / `create_line_to_line_voltage_channels`; the request accepts no client acknowledgement booleans; the legacy routes are untouched. The creation area (name field(s), Add to Waveform, Create, Cancel) lives in the editor footer; Create is offered only for the current preview; the name and the display preference never invalidate it; the unique name is the creation identity and an unobservable outcome is reconciled against the authoritative list (never a blind retry). After success the channel is selected in the Calculated Channels workspace and optionally added to the main Waveform through the existing path (a display failure is reported separately). Record: [CALCULATED_CHANNELS_UI_SLICE_2F_2026-12-18.md](CALCULATED_CHANNELS_UI_SLICE_2F_2026-12-18.md).

[PROPOSAL - needs owner approval] RMS/ROCOF "Calculate anyway" acknowledgements are not persisted by any Create path (three-phase confirmations are); a bounded additive `acknowledgements` record is proposed in the record, not implemented.

[DECISION] (owner, 2026-12-18) Slice 2F final functional owner UAT PASSED. Local acceptance closure recorded. **Accepted source baseline:** code commits `fb0fb7cd`, `97b3e6a2`, `96cee08c`, `5f246ba4`, guard registration `737f6663`, tests-and-docs commits `b9824f79`, `f078dfb1` and the record-inventory tip `f8ca20e8` on `feature/c3-2c-stage1-preflight-20261217` (final `backend/app` tree unchanged since `5f246ba4`; not pushed). The verification evidence of the Slice 2F record (section 8) is retained **as recorded, not relabelled**: the first whole `calculated-channel*` browser run was 391 passed / 7 failed (before the footer-height and listener corrections), the second whole run on the final code 398 passed / 0 failed; the 2F-specific qualifications (section 11) stand. The former owner UAT runtime (backend 31690, frontend 31691) was shut down after a process-identity check (its command line was this worktree's `ic01_runtime serve`). A subsequent owner UX review approved a Layer 1 refinement (two selectable views, New Calculation and Saved Channels, in two equal-height floating cards; direct operation launch; Channel Information inside the Waveform Preview card; no top-level heading) as the first checkpoint of Slice 2G: see the Layer 1 record. The remaining 2G items (override-acknowledgement provenance, unknown creation-outcome recovery, the legacy name race, the Dockerfile asset gap, timestamp and hover-precision observations, intermittent historical browser failures, larger-recording performance, default activation and legacy retirement, upstream integration) stay open; the `?ccEditor=foundation` gate is retained.

[NEXT] The approved Layer 1 refinement is the first checkpoint of 2G (see the Layer 1 section). Further 2G work only on owner authorization.

## Calculated Channels — Slice 2E: Calculated Waveform Preview (2026-12-18)

[DECISION] (owner, 2026-12-18) Slice 2D final UAT passed (acceptance recorded at `3cd9595f`); Slice 2E authorized as one bounded checkpoint: a functional, non-persistent Calculated Waveform Preview for all 14 operations in the redesigned editor, reusing the existing calculation authority. 2F (permanent creation, persistence, preview promotion) and 2G (default activation, legacy retirement) are not authorized. The `ccEditor=foundation` gate is retained.

[BUILT - LOCAL, VERIFIED] `feature/c3-2c-stage1-preflight-20261217` (worktree `.local-data/c3-2c-stage1`), code commits `0f81b01c` and `0d0caf20` over `3cd9595f`. **One calculation authority:** `create_calculated_channel` (and the Line-to-Line Create) was split into validation + `build_calculated_channel` (evaluation) + registration; Preview calls the same builder without registering, naming, seeding or storing anything (`POST .../calculated-channels/preview` and `.../line-to-line-voltage/preview`; the evaluation covers the full native extent and the range is clipped afterwards; acknowledgements are taken only from the preflight's evidence-bound `acknowledged` findings). The editor adds an explicit Preview button in the existing card: eligibility is the Layout B status, a binding key (inputs, parameters, acknowledgement digests, backend evidence digests, timing; no presentation state) invalidates the result at once on any material change, stale and late replies are discarded, and Light/Dark, resize, search and scroll neither invalidate nor recalculate. Record: [CALCULATED_CHANNELS_UI_SLICE_2E_2026-12-18.md](CALCULATED_CHANNELS_UI_SLICE_2E_2026-12-18.md). Verification: relevant backend suites 3,040 passed / 0 failed; frontend static suites 2,496 / 0; whole `calculated-channel*` browser family 358 passed / 1 failed (one Power-Calculator request seen by the legacy launch spec, not reproduced in 4 reruns; see the record); 85 backend differential tests (13 generic operations, the 40-scenario preflight corpus, Line-to-Line All Three) and 38 browser tests (all 14 operations); performance on 300,001 samples/channel: evaluation 28-257 ms, response 46-110 KB, zoom 70 ms, no cache needed. Qualifications: synthetic recordings and Chromium only; no application-wide run (no shared helper changed); one pre-existing intermittent in `three-phase-visual` (A/B on the 2D baseline); the Input Waveforms and Preview cards navigate independently (a shared zoom is a recorded finding for the owner); a server evaluation cannot be interrupted once started. **Not pushed, merged or deployed.** Deployment-readiness blocker unchanged: `frontend/Dockerfile` copies no `calculated-channels-*` asset (27 files with this slice).

[DECISION] (owner, 2026-12-18) Slice 2E final owner UAT PASSED. Local acceptance closure recorded. **Accepted source baseline:** code commits `0f81b01c` and `0d0caf20`, the NF-3B guard registration `e4a48468`, documentation tip `adef426c` on `feature/c3-2c-stage1-preflight-20261217` (final `backend/app` tree `68e9f0e3...`; not pushed). The verification evidence of section 7 is retained **as recorded, not relabelled**: the whole `calculated-channel*` browser family was **358 passed / 1 failed** (`calculated-channels-operations.spec.js:68`, a legacy launch loop that observed one POST to the Power Calculator page's own `/api/v1/calculator/power/single-phase` call), with 4 of 4 immediate focused reruns passing and the earlier whole-family run passing; the pre-existing `three-phase-visual` "role pointer" hit-test intermittent remains qualified (6 of 30 executions failed on the 2D baseline). The former UAT runtime (backend 31680, frontend 31681) is shut down after a process-identity check. Slice 2F (Create and Save Calculated Channels) is authorized as one bounded checkpoint, including two approved waveform refinements (flat-result minimum visual span; synchronized time-axis navigation between the Input Waveforms and Preview cards where timing compatibility is established; no server-side preview cache unless a measured problem appears). 2G (default activation, legacy retirement) is not authorized; the `?ccEditor=foundation` gate and the legacy entry are retained. Retained for final hardening: the shared timestamp second-label and hover-precision observations. Retained as a mandatory 2G deployment-readiness prerequisite: `frontend/Dockerfile` copies no `calculated-channels-*` asset.

[NEXT] Slice 2F (Create and Save Calculated Channels) was built afterwards: see the Slice 2F section above and its record.

## Calculated Channels — Slice 2D: Input Waveforms (2026-12-18)

[DECISION] (owner, 2026-12-18) C3 + 2C Stage 2 accepted (local closure recorded at `47c79be9`); Slice 2D authorized: the actual Input Waveforms panel of the redesigned editor for all 14 operations through one common mechanism. 2E, 2F (creation and persistence) and 2G (default activation and legacy retirement) were not authorized at that time (2E was authorized after 2D acceptance and is recorded in the section above; 2F and 2G still are not). The `ccEditor=foundation` gate is retained.

[BUILT - LOCAL, VERIFIED] `feature/c3-2c-stage1-preflight-20261217` (worktree `.local-data/c3-2c-stage1`), code commit `58855fcd` over the accepted baseline `47c79be9`; backend untouched (`backend/app` tree unchanged), no shared `index.html` helper changed. One presenter (`calculated-channels-editor-inputs.js` + `.css`) plots the assigned inputs (L-L: the applied context inputs) in engineering units through the shared fetch core, trace, layout and time-axis helpers: panes by time group, then quantity and unit; repeated operands are one trace with every operand number; drag-zoom re-requests the visible range; stale replies, removed recordings, workspace changes and editor closure are handled; no request on theme, resize, reorder, settings or validation changes. Record: [CALCULATED_CHANNELS_UI_SLICE_2D_2026-12-18.md](CALCULATED_CHANNELS_UI_SLICE_2D_2026-12-18.md). Verification: whole `calculated-channel*` browser family 315 passed / 0 failed; frontend static suites 2,482 / 0; 29 new browser tests and 10 static guards. Qualifications: synthetic recordings and Chromium only; no application-wide run (no shared helper changed); repeated X-axis second labels on short recordings are the shared formatter's (pre-existing). **Not pushed, merged or deployed.** Deployment-readiness blocker unchanged: `frontend/Dockerfile` copies no `calculated-channels-*` asset (25 files with this slice).

[DECISION] (owner, 2026-12-18) Slice 2D final owner UAT PASSED. Local acceptance closure recorded; the accepted baseline is code commit `58855fcd` plus the tests-and-docs tip `a218d227` (backend tree unchanged from Stage 2). Slice 2E (Calculated Waveform Preview) authorized as one bounded checkpoint; 2F (creation and persistence) and 2G (default activation and legacy retirement) remain not authorized. Retained for later hardening (not reopening 2D): the shared timestamp-label (repeated second labels on short recordings) and hover-precision observations (both in shared helpers). Retained as a mandatory deployment prerequisite: `frontend/Dockerfile` copies no `calculated-channels-*` asset.

[NEXT] Slice 2E (Calculated Waveform Preview) was built afterwards and awaits owner UAT: see the Slice 2E section above and its record.

## Calculated Channels — C3 + Slice 2C, Stage 2: D-3 enforced, Layout B, Settings, formulas, preflight integration (2026-12-17; OWNER-ACCEPTED 2026-12-18)

[DECISION] (owner, 2026-12-17) Stage 1 accepted; **Layout B** selected (one compact validation status, centralized findings); **D-3 power waveform-form policy approved and recorded as [DEC-227](DECISIONS.md)**; D-5a automatic samples-depth validation approved with performance protection. The `ccEditor=foundation` gate is retained; Input Waveforms (2D), Preview (2E), the channel lifecycle (2F) and legacy retirement (2G) are not started.

[BUILT - LOCAL, VERIFIED FOCUSED] `feature/c3-2c-stage1-preflight-20261217` (worktree `.local-data/c3-2c-stage1`), code commit `490349c9` over Stage 1 `b6852020`. Backend: known RMS/magnitude inputs to the single-phase and three-phase P/Q/S operations are refused by the shared validator (preflight, Create, legacy builder, redesigned editor); unknown form unchanged; the detector is advisory only; preflight findings use slot indexes. Frontend (gated): Settings for all 13 generic operations, resolved formulas, one validation status with centralized findings and evidence-bound acknowledgements, a staged debounced cancellable preflight client. Record: [CALCULATED_CHANNELS_C3_2C_STAGE2_2026-12-17.md](CALCULATED_CHANNELS_C3_2C_STAGE2_2026-12-17.md). Verification: backend focused plus all frontend static suites 5,443 passed / 0 failed; browser calculated-channel family 288 passed, 14 failed: 13 needed the `PW_BACKEND_PORT`/`PW_FRONTEND_PORT` variables or the IC-01 runtime (re-run with the variables: 11 of them pass; `ic01:104` and `ic01:168` still need the IC-01 runtime) and 1 assertion was legitimately updated and passes. Leftover servers on 8000/8101 (PIDs 34548, 16380) from a stopped run are still listening and are reused by any Playwright run; the owner is asked to stop them. **Not pushed, merged or deployed.** Pre-existing gap: `frontend/Dockerfile` does not copy any `calculated-channels-*` script or stylesheet.

[ACCEPTED] (owner, 2026-12-18) Final Stage 2 UAT passed; local acceptance closure recorded in section 14 of the Stage 2 record. Accepted baseline: Stage 2 docs tip `de3c012e` (source tree `8527788d`, `backend/app` tree `35aed826`, `frontend/index.html` blob `bd9d399b`), plus the closure docs commit that follows it. The two IC-01-specific browser tests (`ic01:104`, `ic01:168`) pass in their own IC-01 runtimes. The orphaned servers (PIDs 34548/16380, with their Playwright runner) were identity-verified and stopped, and the Stage 2 UAT runtime was stopped; the earlier "owner is asked to stop them" request is closed. The withdrawn IC03 baseline comparison remains withdrawn. **Deployment-readiness blocker (pre-existing, not fixed):** `frontend/Dockerfile` copies none of the `calculated-channels-*` scripts or stylesheets; every one must be copied (and a static test added) before any deployment of this line. [NEXT] Slice 2D (Input Waveforms) was built on this baseline (section above); 2E, 2F and 2G are not authorized.

## Calculated Channels — C3 + Slice 2C, Stage 1: backend validation foundation (2026-12-17; accepted, superseded in part by Stage 2 above)

[DECISION] (owner, 2026-12-17) C3 Authoritative Contextual Validation and Slice 2C Parameters and
Dynamic Formulas proceed as one coordinated milestone; D-1 (read-only preflight endpoint), D-2 (one
shared validator extracted from Create), D-4 (typed findings and evidence-bound acknowledgements),
D-5 (staged validation) and D-6 approved. D-3 was open at Stage 1 and is now approved and enforced (DEC-227, Stage 2). The `ccEditor=foundation` gate is retained.

[BUILT - LOCAL, VERIFIED FOCUSED] Branch `feature/c3-2c-stage1-preflight-20261217` (worktree
`.local-data/c3-2c-stage1`, from IC03 tip `95a16589`): `POST .../calculated-channels/preflight`
(read-only; verdict blocked / acknowledgement_required / additional_validation_required / valid;
depth metadata or samples) driving the same ordered checks as Create, extracted verbatim into
`CalculationValidation`. Create behaviour unchanged. Backend only; no UI. Record:
[CALCULATED_CHANNELS_C3_2C_STAGE1_2026-12-17.md](CALCULATED_CHANNELS_C3_2C_STAGE1_2026-12-17.md)
(API contract, validator architecture, files, results, performance, the D-3 engineering comparison,
the 14-operation inventory and the proposed UI/UX direction). **Not pushed, merged or deployed.**

## Calculated Channels - IC03 integrated candidate: OWNER-ACCEPTED, LOCAL (2026-12-17)

[ACCEPTED] Layer 1 and all 14 operation input configurations were accepted through
C2-C closure `1d57d634e3cdbb0f2a42befba98c55466b3703e6`. **IC03 integrated owner UAT
is formally accepted (2026-12-17):** all six simplified groups (Available Channels,
Basic Operations, RMS and ROCOF, Power and Line-to-Line Voltage, Navigation and layout,
integration spot checks) were satisfactory on the corrected gated URL
`http://127.0.0.1:31651/index.html?ccEditor=foundation`. The first handoff URL omitted the
documented opt-in; that was a handoff error, not a production regression.
Record: [CALCULATED_CHANNELS_UI_IC03_INTEGRATION.md](CALCULATED_CHANNELS_UI_IC03_INTEGRATION.md).

[LOCAL] `integration/calculated-channels-ic03` carries a local history-preserving merge
acceptance commit `be131acf2eaeccd377ad553a72d775b7fc264e56` with parents `1d57d634e3cdbb0f2a42befba98c55466b3703e6` and exact upstream
`930c78243fbb34d6e2840ab2d77bbcc2304fd1ae` (PR #24). Accepted source tree
`a92bd383305c332a0b6b146eee5450f15119468d`; backend app tree `2fc419d8…`; `frontend/index.html`
blob `631a24c5…`. D-01 / DEC-220 Amendment 2 (displayed-Trigger alignment) is part of it.
**Not pushed, merged to `main`, deployed or integrated upstream.** The protected IC-01 owner
checkout is unchanged.

[VERIFIED] Complete backend 17,569 passed / 411 skipped / 0 failed. Complete browser
2,207 passed / 9 failed / 9 skipped (not entirely green): six approved historical
CSV/Excel baseline failures plus three test-readiness failures that then received
test-only corrections (final affected specifications 31/31 at one and two workers; five
deterministic controls passed; production source unchanged since the complete runs).
The six CSV/Excel failures remain a separate backlog.

[DECISION] (owner, 2026-12-17) Retain the `ccEditor=foundation` gate; the unfinished Layer 2
editor does not become the default until after Slice 2F functional acceptance. Retain the
legacy Existing Channel Tools workflow until authorized retirement in Slice 2G. The optional
cursor-button readiness enhancement is deferred to the waveform-interaction stage. Development
ownership transferred from Codex to Claude.

[NEXT - SEPARATE AUTHORIZATION] Functional roadmap: **C3 authoritative contextual validation**
(proposal prepared for owner review; no implementation authorized) -> 2C parameters and
dynamic formulas -> 2D Input Waveforms -> 2E Calculated Waveform Preview -> 2F creation and
lifecycle -> 2G legacy retirement. No push, merge to `main`, deployment or upstream
integration is authorized. The UAT runtime (31650/31651) is stopped; private storage preserved.

## Timestamp Display Standardisation - CLOSED (2026-12-17)

[SUPERSEDING GIT FACT] Full implementation `279a803692f091cad1c27d5875108700d2d41b53`
is already in pinned `930c782` through PR #24. Its shared formatter uses backend
effective instants in the configured timezone for established/interpreted bases,
and qualified raw digits for unknown uninterpreted clocks. RD/Waveform hierarchies
reuse it. Earlier nested not-implemented/not-merged statements below describe their
historical checkpoints. Git membership is not deployment or owner acceptance.

[DECISION] (owner, 2026-12-17) **Formally closed.** IC03 integrated acceptance satisfied the
prerequisite that paused the workstream. Accepted: integrated IC03 owner UAT plus the existing
automated timestamp evidence (no standalone UAT); removal of the UTC-offset/user-assigned suffix
from displayed values, with timezone provenance still accessible in the badge, dialog and tooltip.
Deferred: the optional dialog display-timezone row. Retained qualification: real recorder-declared-offset
cases are verified by simulation only. No timestamp production implementation is authorized. Future
Input Waveforms/Preview (Slices 2D/2E) must reuse the shared display-time and native timing authorities.
See [the closure record](TIMESTAMP_DISPLAY_STANDARDISATION_2026-12-04.md#formal-closure-2026-12-17).
RMS conditional owner UAT, realistic DEV performance/production sizing and consolidated NF follow-up
UAT remain separately governed; none is newly certified here.

## Recording Details and Waveform Analysis floating cards, adaptive single-pane height — OWNER UAT PASS (2026-12-07); integrated into the consolidated DEV candidate 2026-12-13 (DEC-221 Amendment 41)

[DONE] Owner UAT passed (all 10 final checklist items) and the implementation is frozen. Branch `feature/rd-floating-cards-ui-20261207` (worktree `.local-data/rd-floating-cards`, base `origin/main` `930c782`), three local commits: **`236c70d8`** Recording Details floating cards, **`62143094`** Waveform Analysis floating cards, **`d4afa894`** adaptive single-waveform pane height (a lone analog pane in one Time Group fills the card unless the user dragged its handle; a manual height always wins). Frontend presentation plus one bounded sizing function; no backend, theme or calculation change. **Not pushed, merged or deployed.** Record: [FLOATING_CARDS_AND_ADAPTIVE_PANE_UAT_2026-12-07.md](FLOATING_CARDS_AND_ADAPTIVE_PANE_UAT_2026-12-07.md).

[VERIFIED] Each commit tested on its own: static frontend tests 3,393 passed at all three; browser 24 / 47 / 57 passed at commits 1 / 2 / 3 (their own specs plus the earlier ones), 0 failed. A clean `git merge-tree` against Codex's `feature/table-s5b-frontend-20261207` (`aa052a7`), `feature/table-s5a1-sync-engine-20261206` (`f0a7c99`) and `origin/main`.

[OPEN] Documented, not fixed: cursor-overlay lag after a horizontal sidebar resize; rotated tick-label clipping in a zoomed Split View; the fractional-viewport gap between `max-width: 900px` and `min-width: 901px`; the existing two-Time-Group horizontal overflow; no control to restore automatic pane height after a manual resize; Recording Details test items (badge-modal hover timing race, two baseline failures); the legend "more" popover is untested. The earlier "dark-mode Plotly background is white" finding was a harness artefact, not a defect. [NEXT] Integration order and the push/merge/deploy decision are the owner's; see the record.

## Annotation deletion left an orphaned connector — FIXED, OWNER UAT PASS (2026-12-07); integrated into the consolidated DEV candidate 2026-12-13 (DEC-221 Amendment 41)

[DONE] Deleting a Callout, +Peak or -Peak from the Annotations drawer left its connector line, anchor marker and hit circle behind. Pre-existing (reproduced on `origin/main` `930c782`); root cause: `wwDeleteAnnotation()` never called `wwRenderAnnotations()`, the only reconcile of `#wwCalloutConnectorLayer`. Fix: 3 insertions / 2 deletions in `frontend/index.html` reusing that existing pass. [VERIFIED] New spec 21 / 21 passed (baseline 18 failed / 3 passed), 63 / 63 over three repeated runs; static frontend 3,464 passed, 0 failed; 14 related browser specs 169 passed, 0 failed. Owner UAT passed (six items). Own commit on `feature/rd-floating-cards-ui-20261207`, after the four earlier ones, none amended. **Not pushed, merged or deployed; the worktree is frozen until Codex's Table work is ready for coordinated integration.** Record: [ANNOTATION_DELETE_CONNECTOR_FIX_2026-12-07.md](ANNOTATION_DELETE_CONNECTOR_FIX_2026-12-07.md).

[OPEN] Four related findings kept as separate technical debt, deliberately not fixed: drawer delete button keyboard interaction, two-click deletion during text editing, newly created Peak connector offset, and an independent assessment of Event Reconstruction annotation deletion. See [BACKLOG_ANNOTATION_INTERACTION_FINDINGS_2026-12-07.md](BACKLOG_ANNOTATION_INTERACTION_FINDINGS_2026-12-07.md).

## Hierarchical Channel Grouping, Slice 1 — CLOSED: IMPLEMENTATION COMPLETE — OWNER UAT PASS (2026-12-04)

[DONE] Recording Details owner UAT on DEV `91122fa`: **11 passed, 0 failed, 0 not tested**, no additional observations (hierarchy, icons, sorting, simplified recording label, spacing, selection and metadata, timestamp badge and modal, Expand/Collapse All, two-level sticky headers, search, responsiveness). With the 10/10 Waveform Available Channels UAT Refinement 01, HCG Slice 1 is **IMPLEMENTATION COMPLETE — OWNER UAT PASS**. [DECISION] (owner) Recording Details and Waveform Available Channels are the accepted reference implementations for subsequent hierarchical channel-list enhancements. Responsiveness is practical owner acceptance, not formal performance-budget verification; the earlier automated-verification limitations and preliminary performance measurements stand. Record: [HIERARCHICAL_CHANNEL_GROUPING_S1_CLOSURE_2026-12-04.md](HIERARCHICAL_CHANNEL_GROUPING_S1_CLOSURE_2026-12-04.md). Other channel selectors are not converted; the outstanding conditional UAT records (Recording Timestamp Verification, RMS, Nominal Frequency) are unchanged.

## Hierarchical Channel Grouping, Slice 1 — UAT Refinement 01: IMPLEMENTATION COMPLETE — OWNER UAT PASS (2026-12-04)

[DONE] PR #22 (`feature/hcg-s1-uat-refinement-01`, functional `d640e60`; excludes `acc01a5`) merged into `main` as **`8efeec6`**; CI green on the PR and on `main`; automatic DEV deployment run `47245841359` succeeded; `/health` reports `8efeec6`; the served `index.html` is byte-identical to `main` (SHA-256 `05a152de6f6fd21f...`); throwaway API smoke passed. PROD untouched and not inspected. Waveform Available Channels only, frontend only: no per-recording metadata block; no "Analog Channels" level (Voltage / Current / Frequency / Power / Digital are direct children of the recording); no nested card or painted "Channel" heading; flat quantity headers (chevron, name, count, Show all / Hide all at the right); Digital keeps its Triggered / Never Triggered / Spare level. Sticky date / substation / recording, classification, selection, search, expansion state, Time Groups and timestamps unchanged. Record: [HIERARCHICAL_CHANNEL_GROUPING_S1_UAT_REFINEMENT_01_2026-12-04.md](HIERARCHICAL_CHANNEL_GROUPING_S1_UAT_REFINEMENT_01_2026-12-04.md).

[UAT] Owner UAT on DEV `8efeec6`: **10 passed, 0 failed, 0 not tested**, no additional observations (metadata removal, Analog Channels level removal, direct Voltage / Current / Digital grouping, nested border removal, quantity-group alignment and spacing, channel presentation, Show all / Hide all, Digital subgroups, three-level sticky headers, scrolling and navigation responsiveness).

[DECISION] (owner, 2026-12-04) The delivered Waveform Available Channels visual design is accepted as the **reference for subsequent hierarchical channel-list enhancements**. [DEC-220](DECISIONS.md#dec-220--hierarchical-channel-grouping-fixed-event-date--substation--recording-navigation-and-its-common-event-date-convention) and Amendment 1 are preserved; Amendment 1 (future timestamp-presentation convention) remains approved but not implemented.

[VERIFIED] Automated results as reported: focused browser run (15 specs) 112 passed / 1 failed; the failure is the known baseline `sampling-rate-format.spec.js:24`. Static frontend tests: the three legitimately affected tests were adapted and the four affected files pass (43 passed). No full backend or full browser regression was run. [VERIFIED] Navigation and scrolling responsiveness is accepted **practically by the owner on DEV**; formal performance measurements were **not** verified (the implementer's rebuild and scroll-frame figures are local headless observations, and no owner-defined budget has been checked).

[DECISION] (owner, 2026-12-04) `acc01a5` (`feat(recording-details): drop date/time from the recording list description line`, branch `feature/hcg-s1-rd-label-simplify`) is **owner-accepted (2026-12-04)** and integrated for DEV UAT by cherry-pick onto `integration/hcg-s1-rd-label-20261204` (from `8efeec6`, with this acceptance documentation); both original branches and commits are preserved. The Recording Details list keeps the Event date > Substation > Recording hierarchy, icons and styling, the Trigger clock, the original filename and a second line of file format, duration and sampling rate; the redundant start timestamp and time-basis qualifier are removed from the list (full precision stays in the tooltip and Recording Info, where the timestamp badge and modal are unchanged). The only integration conflict was test-only (`time-reference-interpretation.spec.js`): PR #22's Waveform-sidebar assertion (no time identity) and `acc01a5`'s list assertion are both kept, plus a positive Recording Info assertion of the user-assigned time identity. Frontend and tests only; no timestamp authority, interpretation eligibility, Waveform Available Channels, Calculated Channels, Upload New styling or DEC-220 Amendment 1 change. [OPEN] Owner UAT of the Recording Details list on DEV is the next step; DEC-220 Amendment 1 remains approved but not implemented. [DONE] (2026-12-04) PR #23 (`integration/hcg-s1-rd-label-20261204`: `acc01a5` and `0338b26` cherry-picked onto `8efeec6`, plus the acceptance record) merged into `main` as merge commit **`91122fa`**; PR CI green (Backend tests twice, Compose overlays). The first CI run on `main` failed only because the hosted runner lost communication after 53 minutes (no test log; the identical tree had passed both PR runs in 10-13 minutes); the failed job was re-run (attempt 2) and passed, and the automatic DEV deployment (run `47297892552`; the first deploy run was skipped because CI had failed) succeeded. DEV: `/health` reports `91122fa` (`git_sha` `91122faf210f73a64fad7c0e5b9cf5b18be20c2f`, environment `development`); `/config.js` carries `featureFlags: { nominalFrequencyOverride: true, rmsDisplay: true }`; the served `index.html` is byte-identical to `main` (SHA-256 `a0dfd8478f9bb84e...`) and no longer contains the removed list-line timestamp code; a throwaway API smoke (one synthetic COMTRADE upload 201, source summary 200 with station, Trigger, `time_basis` and filenames, DELETE 204, empty list) passed. The rendered UI was not verified on DEV by the implementer (the owner's Recording Details UAT is that verification). PROD untouched and not inspected. Verification on the integration branch was focused only: 66 static tests, 24 browser tests, no full regression.

## Hierarchical Channel Grouping, Slice 1 — merged (PR #21, `eef2df2`) and deployed to DEV; awaiting owner visual and performance UAT (2026-12-03)

[NOTE 2026-12-04] The Waveform Available Channels visual UAT referred to below was completed on the UAT Refinement 01 build (DEV `8efeec6`, 10/10 passed; see the section above). The record below is preserved as written.

[DONE] PR #21 merged into `main` as merge commit **`eef2df2`** (branch HEAD `87c65ed` = `c97c31e` + the DEC-220 Amendment 1 docs; CI green on the PR, 17,464 backend tests passed / 410 skipped, and on `main` run `47125707720`). Automatic DEV deployment run `47128422519` succeeded: `/health` reports `eef2df2` (`git_sha` `eef2df273b4ce548fa4fae44ff6bb15aad422d5d`, environment `development`); `/config.js` carries `featureFlags: { nominalFrequencyOverride: true, rmsDisplay: true }`; the served `index.html` is byte-identical to `main` (SHA-256 `a34f1839...`) and contains the hierarchy code; the icon manifest lists the three HCG icons. DEV API smoke over `curl` (headless browsers cannot reach DEV from this machine): four synthetic COMTRADE recordings (two stations, two dates, two identical Trigger times) uploaded 4/4 (HTTP 201) and the source summaries carry `station_name`, `trigger_time`, `trigger_time_utc`, `time_basis` and `original_filenames` as the grouping reads them; the smoke workspace was deleted. **Not verified on DEV:** the rendered hierarchy, sticky headers and performance (owner visual and performance UAT). The redeploy cleared DEV's ephemeral workspace state. Verification caveats unchanged: browser run 889 passed / 5 skipped / 3 failed (two baseline failures, one load-dependent flake), not entirely green; full browser and backend suites not run. PROD untouched and not inspected.

[BUILT] Branch `feature/hierarchical-channel-grouping-s1` (worktree `.local-data/hcg-s1`, functional commit `21e5a67`, from `f0cb92d` = accepted baseline `c1ee20b` + the pending Recording Timestamp closure docs, so the closure is carried into the eventual integration without its own DEV deploy). Recording Details list: Event date > Substation > Recording; Waveform Available Channels: Event date > Substation > Recording > Channel, with native multi-level sticky headers, Expand all / Collapse all, search that keeps parent headers, and engineer-owned expansion state. Event date and recording time come only from the Trigger Recording Details already shows (`wwFormatSourceTimestamp`). Frontend only; no engine, API, timestamp authority, Time Groups, RMS, PU, NF or CT/VT change. Record: [HIERARCHICAL_CHANNEL_GROUPING_S1_2026-12-03.md](HIERARCHICAL_CHANNEL_GROUPING_S1_2026-12-03.md). **Not pushed, merged or deployed.**

[DECISION] Owner accepted Slice 1 for DEV UAT (structure, sticky headers, single scroll container, Sort removal, default expansion, inline icons, fallback labels, ordering) and set the common event-date convention: [DEC-220](DECISIONS.md#dec-220--hierarchical-channel-grouping-fixed-event-date--substation--recording-navigation-and-its-common-event-date-convention). [VERIFIED] Consolidated run 889 passed / 5 skipped / 3 failed (two baseline failures and one load-dependent PULU-09 flake, see the report); ordinary scrolling triggers no tree rebuild. [DECISION] (1) A user-interpreted unknown basis whose offset crosses midnight in the display timezone is grouped by the displayed raw Trigger date in Slice 1; the owner approved a FUTURE application-wide timestamp presentation convention (unknown basis: raw timestamps; established basis incl. user-assigned: effective timestamps in the display timezone; grouping uses the displayed Trigger date; badge = time reference), recorded as DEC-220 Amendment 1, NOT implemented in this slice and not to touch the timestamp engine, eligibility, original metadata, Time Groups or alignment. (2) Cross-workstream: the unmerged `integration/calculated-channels-ic01` navigator derives its date differently and must be aligned by its own workstream; not modified here. Performance acceptance deferred to owner UAT (rebuild 540-800 ms, one 183 ms scroll-frame outlier). Not pushed, merged or deployed.

## Recording Timestamp Verification — IMPLEMENTATION COMPLETE, OWNER UAT PASS WITH CONDITIONS (2026-12-03)

[CLOSED] PR #19 (`dc70996`) and PR #20 (`c1ee20b`) are merged and deployed to DEV (DEV `/health` `c1ee20b`; accepted main and DEV baseline `c1ee20b`). Recording Details shows a time-reference badge after the Start time value for every recording with a timestamp (the recording's own reference: `Raw Time` or `UTC+HH:MM`) and a "Recording Timestamp" dialog: editable for an unknown time basis, read-only with provenance for a known basis. The existing timestamp authority, `PUT .../time-reference` API, backend eligibility policy (a known basis is refused with 409) and session lifecycle are **unchanged**; the dialog's preview is display-only. Owner visual UAT on DEV `c1ee20b`: **6 passed, 0 failed, 1 not tested**. Records: [RECORDING_TIMESTAMP_VERIFICATION_CLOSURE_2026-12-03.md](RECORDING_TIMESTAMP_VERIFICATION_CLOSURE_2026-12-03.md), [RECORDING_TIMESTAMP_VERIFICATION_UI_RESTORATION_2026-12-03.md](RECORDING_TIMESTAMP_VERIFICATION_UI_RESTORATION_2026-12-03.md).

[OPEN] (conditions, not marked passed) the unknown-basis editable modal is unverified through owner UAT (automated verification passed); real declared-offset recording verification is outstanding. The RMS and Nominal Frequency follow-up UAT records below are unchanged. **Next workstream: Hierarchical Channel Grouping, Slice 1 (see the section above; implemented locally after owner approval of its design).**

## RMS Waveform Toggle — implementation CLOSED with conditional owner UAT acceptance (2026-12-03)

[CLOSED] The owner concluded the RMS implementation slice (R0–R5; PR #17, `93f8e62`, on DEV) and UAT cosmetic refinements 01 and 02 are consolidated (flat, square-cornered, one shared pattern for the ENG/PU and Instantaneous/RMS pane controls; CSS only): [RMS_WORKSTREAM_CLOSURE_2026-12-03.md](RMS_WORKSTREAM_CLOSURE_2026-12-03.md), [RMS_UAT_COSMETIC_REFINEMENT_01_2026-12-03.md](RMS_UAT_COSMETIC_REFINEMENT_01_2026-12-03.md). Owner UAT is **conditionally accepted, not passed row by row**. **Still open, not marked passed:** realistic DEV performance verification; any remaining RMS owner UAT rows; the consolidated Nominal Frequency follow-up UAT (Nominal Frequency stays PASS WITH CONDITIONS). Next slice: owner review first.

## RMS Waveform Toggle — merged (PR #17, `93f8e62`) and deployed to DEV (2026-12-03; the open items below are carried forward, see the closure section above)

[DONE] R5 accepted by the owner. PR #17 merged with a merge commit **`93f8e62`** (lineage R1/R3/R2/R4/R5 on `f120f9b`; Linux CI 17,464 passed / 410 skipped / 0 failed; post-merge CI green). The automatic DEV deployment failed once on an SSH timeout (VPS unreachable, connectivity), was re-run after the owner confirmed connectivity and **succeeded**: DEV `/health` reports `93f8e62`; `/config.js` carries `featureFlags: { nominalFrequencyOverride: true, rmsDisplay: true }`; the served `index.html` is byte-identical to `main`; `/openapi.json` documents the RMS variants and refusals. Live DEV API smoke: **16/16 passed** (eligibility, RMS waveform at 50 Hz, cursor, peak, annotation anchor, original-sample preservation, ENG/PU and Nominal Frequency APIs, typed refusals). Record: [RMS_DISPLAY_DEV_DEPLOYMENT_2026-12-03.md](RMS_DISPLAY_DEV_DEPLOYMENT_2026-12-03.md).

[OPEN] (1) Owner hands-on UAT on DEV: [RMS_WAVEFORM_TOGGLE_OWNER_UAT_CHECKLIST_2026-12-02.md](RMS_WAVEFORM_TOGGLE_OWNER_UAT_CHECKLIST_2026-12-02.md) (A–E, UAT-LS-1..9; **all not yet verified by the owner**). (2) Then the consolidated Nominal Frequency follow-up UAT (Nominal Frequency stays PASS WITH CONDITIONS until it is done). (3) Controlled DEV performance verification per [RMS_DISPLAY_DEV_INTEGRATION_AND_PERFORMANCE_PLAN_2026-12-02.md](RMS_DISPLAY_DEV_INTEGRATION_AND_PERFORMANCE_PLAN_2026-12-02.md): not started; needs the owner's recordings, a quiet window and read-only VPS measurements; limits unchanged; DEV measurements kept apart from workstation figures. (4) Deferred: the narrow-width Annotations drawer obstruction ([BACKLOG_ANNOTATIONS_DRAWER_NARROW_WIDTH_OBSTRUCTION_2026-12-02.md](BACKLOG_ANNOTATIONS_DRAWER_NARROW_WIDTH_OBSTRUCTION_2026-12-02.md)); Mho circle and PULU-09 remain unreproduced observations.

[CAUTION] A redeploy (also the automatic one after any merge to `main`) clears DEV's ephemeral workspace state; land no further merge until UAT and the performance run are done. RMS is not released in PROD; PROD untouched and not inspected.

## RMS Waveform Toggle — R5 final verification complete (accepted 2026-12-02)

[ACCEPTED] R4 accepted with qualifications (D1, D2, D3, D7, request coordination, LS-01..LS-10); the six reproduced baseline browser failures accepted; the Mho circle (`distance_protection_analysis.spec.js:574`) and PULU-09 failures of the combined run are **unreproduced observations** (suspected timing/load), not confirmed baseline failures; the annotation placement and RMS release-visibility corrections accepted subject to the focused results (now green except one baseline-reproduced failure).

[BUILT] Branch `feature/rms-display-r5-final-verification`, worktree `.local-data/rms-r5`. Functional candidate **`1727a23`** on `c77fe21`/`847a62a` (OpenAPI description of the RMS responses and refusals, documentation only, native schemas proven unchanged). Corrections: a new Callout/Peak box keeps its default offset unless it would cover the pane header, then moves just below it (creation time only; anchor, value, leader and manual positions untouched); the Waveform/RMS control is shown only when `featureFlags.rmsDisplay === true`, emitted by the container entrypoint from the backend's own `rms_display_released` rule (pinned by a 33-case test; backend 403 kept). Report: [RMS_DISPLAY_R5_FINAL_VERIFICATION_2026-12-02.md](RMS_DISPLAY_R5_FINAL_VERIFICATION_2026-12-02.md).

[VERIFIED] Combined backend 17,429 passed / 411 skipped / 0 unexplained; combined browser 1,899 passed / 9 skipped / 8 failed (six reproduced baseline, two unreproduced observations; no new regression identified); focused after the corrections: backend 2,379 passed, browser 168 passed / 1 skipped / 1 failed (`nf2_recording_details_nominal_frequency.spec.js:170`, an upload-helper race that **fails identically on `f120f9b`**). The full combined regression was not repeated (owner instruction).

[BACKLOG] The Annotations drawer covers the right-hand Y buttons at about 560 px (with or without annotations): [BACKLOG_ANNOTATIONS_DRAWER_NARROW_WIDTH_OBSTRUCTION_2026-12-02.md](BACKLOG_ANNOTATIONS_DRAWER_NARROW_WIDTH_OBSTRUCTION_2026-12-02.md); not resolved in R5.

[READY] One history-preserving Pull Request and the DEV deployment / DEV performance plan: [RMS_DISPLAY_DEV_INTEGRATION_AND_PERFORMANCE_PLAN_2026-12-02.md](RMS_DISPLAY_DEV_INTEGRATION_AND_PERFORMANCE_PLAN_2026-12-02.md). Owner UAT checklist (UAT-LS-1..9 and A–E, all **not yet verified by the owner**): [RMS_WAVEFORM_TOGGLE_OWNER_UAT_CHECKLIST_2026-12-02.md](RMS_WAVEFORM_TOGGLE_OWNER_UAT_CHECKLIST_2026-12-02.md); the consolidated Nominal Frequency UAT runs after it.

[OPEN] Owner's final R5 acceptance; authorisation to push, open the PR, merge and deploy DEV (none done); DEV resource measurements are supplied by the owner read-only after deployment. PROD untouched and not inspected; RMS not released there. Superseded by the section above: merged and deployed to DEV.

## RMS Waveform Toggle — R4 frontend Waveform / RMS pane control implemented; accepted with qualifications (2026-12-02)

[ACCEPTED] R2 (`3fbf595`, docs `d84d231`) is accepted by the owner (17,397 passed / 411 skipped / 0 failed; 33/33 injected regressions caught), with whole-request oversize 422, unreleased 403 and native response compatibility. Decisions **D1** (matching panes keep their representation on a merge; different ones merge to Waveform), **D2** (honour `Retry-After` with a bounded retry; on exhaustion or complete failure revert the pane to Waveform with a notice; never present recorded values as RMS; individual unsupported channels stay "as recorded"), **D3** (reset the affected Y axis to autorange, preserve X viewport, alignment, zoom and cursors) and **D7** (non-colour pressed cue; ENG/PU not redesigned) are approved. The OpenAPI RMS-response documentation gap is recorded for R5.

[BUILT] Slice R4 (branch `feature/rms-display-r4-frontend`, functional commit `fb8daf4`, stacked on `d84d231`): a pane-level Waveform / RMS control, independent of ENG/PU, on panes with Voltage or Current channels; full-resolution RMS served by the R2 endpoints; one effective nominal frequency (read back, never sent); waveform, cursor values, peaks and annotation anchors share the representation; a small RMS-only scheduler (2 in flight, `Retry-After` retry limit 3) inside the unchanged backend limits; the existing pane loader with real stage text (LS-01..LS-10). Frontend only; native requests carry no representation field. 15 new browser tests and 9 static guards pass. Record: [RMS_DISPLAY_R4_FRONTEND_2026-12-02.md](RMS_DISPLAY_R4_FRONTEND_2026-12-02.md).

[FINDINGS] Two existing browser tests were adapted because the new control legitimately changes the header (keyboard order; a peak box over the ENG button with the annotation drawer open — annotation overlays covering pane-header controls at narrow widths is a pre-existing **[OPEN]** item). Cold six-channel toggle: no own request refused, at most 2 in flight, about 0.7–1.0 s on tiny synthetic records on a workstation (not VPS performance).

[OPEN] R4 accepted with qualifications (see the R5 section above); the loading-state UAT rows (UAT-LS-1..9) remain **not yet verified by owner**; consolidated NF UAT follows the toggle. **Not pushed, merged or deployed.**

## RMS Waveform Toggle — R2 backend display integration (accepted 2026-12-02)

[ACCEPTED] R3 (`20b6782`, docs `7e9bc19`) is accepted by the owner: full backend regression 17,336 passed / 411 skipped / 0 failed, and the cache, governor and benchmark evidence. Approved: admission estimates **128 / 58 / 20** bytes per sample (uniform / irregular / eligibility; configurable initial DEV estimates, not validated production sizing); the earlier cache and concurrency settings unchanged; the 1,000,000-sample irregular limit **retained for now** (to be revisited during DEV performance verification); `rms_too_large` as an eligibility reason; the production release protection; **D5: `value_representation=native|rms`, default `native`**.

[BUILT] Slice R2 (branch `feature/rms-display-r2-backend-integration`, functional commit `3fbf595`, stacked on `7e9bc19`): the eight display endpoints (source and calculated: waveform `GET`, cursor-values, peak-values, annotation-anchor) accept `value_representation`. Native is unchanged byte for byte. In `rms` mode a request scope checks release, asks the eligibility service, takes a lease on the R3 series and passes it to the unchanged service functions, so the RMS is computed on the full-resolution record before downsampling and before PU, and waveform, cursor, peak and anchor read one array. Channels the display may not convert are returned as recorded and labelled `applied: native` with the reason; oversize 422 `rms_too_large`, busy 503 `rms_busy` (`Retry-After`), failure 500, unreleased 403. 61 new tests; 33 of 33 injected regressions caught; one full backend run 17,397 passed, 411 skipped, 0 failed. Record: [RMS_DISPLAY_R2_BACKEND_INTEGRATION_2026-12-02.md](RMS_DISPLAY_R2_BACKEND_INTEGRATION_2026-12-02.md).

[LIMITS] An irregular computation slows other requests while it runs (documented, limit retained). The approved eligibility in-flight limit of 2 refuses most of six simultaneous **cold** RMS requests (4 of 6), while warm bursts are almost never refused: R4 must issue a pane's first RMS requests sequentially or honour `Retry-After`. **Not pushed, merged or deployed.**

[OPEN] Decisions **D1–D3 and D7** gate R4 (regroup conflict, failure/busy revert, Y-axis on a representation change, non-colour cue); the loading-state acceptance and its UAT rows remain mandatory for R4 ([RMS_WAVEFORM_TOGGLE_FRONTEND_ACCEPTANCE_AND_UAT_2026-11-29.md](RMS_WAVEFORM_TOGGLE_FRONTEND_ACCEPTANCE_AND_UAT_2026-11-29.md)). Confirm: whole-request 422 for an oversize channel in a batch; 403 for "not released".

## RMS Waveform Toggle — R3 cache and resource governor implemented; local, awaiting owner review (2026-11-29)

[ACCEPTED] R1 (`dbf49d5`, docs `b79762c`) is accepted by the owner with the documented regression qualifications; its interpretations are approved (Power is `quantity_not_supported`; staleness before any sample read; `channel_unavailable`; one unavailable channel never fails a batch). D4 is approved: oversized RMS computations are refused with HTTP 422 `rms_too_large`; no chunking.

[BUILT] Slice R3 (accepted by the owner; branch `feature/rms-display-r3-cache-governor`, functional commit `20b6782`, stacked on `b79762c`): a process-local RMS display runtime, backend only. A read-only, full-length RMS series that is bit-for-bit the unchanged kernel's (`RmsSeriesService.lease_series`, for R2), a byte-capped LRU series cache with a per-workspace quota, single-flight computation, leases with active-array accounting and eviction on source, calculated-channel and workspace deletion (a computation that finishes after its owner was deleted is never kept); a small cache of only the pure part of the eligibility decision; and a resource governor (in-flight limits RMS 8 / eligibility 2, one compute slot, one 256 MiB transient budget, 15 s queue, HTTP 503 `rms_busy`, refusal before expensive work). Initial DEV limits are configurable (`RMS_DISPLAY_*`) and are not production sizing: production computes nothing until `RMS_DISPLAY_PRODUCTION_LIMITS_APPROVED=1`. 166 new tests; 50 injected regressions (49 caught, 1 equivalent removed); one full backend run 17,336 passed, 411 skipped, 0 failed. Record: [RMS_DISPLAY_R3_CACHE_GOVERNOR_2026-11-29.md](RMS_DISPLAY_R3_CACHE_GOVERNOR_2026-11-29.md).

[FINDINGS] The approved admission estimates were verified and **two did not cover the real path** (irregular measured up to 52 B/sample against 45; uniform 117 against 120), so the defaults are 128 / 58 / 20 B/sample (configurable); uniform capacity is 2,097,152 samples. The irregular path slows other requests while it runs (about 145–590 ms against 22 ms for 0.2–1.1 s on a workstation); the uniform path does not. Not yet verified on Linux or on the VPS.

[OPEN] Confirm the new eligibility reason `rms_too_large` and the 128/58/20 estimates; decide D5 (`value_representation=native|rms`), which gates R2; consider a lower irregular cap. **Not pushed, merged or deployed.** R2 starts only on owner approval; R4 still carries the mandatory loading-state acceptance ([RMS_WAVEFORM_TOGGLE_FRONTEND_ACCEPTANCE_AND_UAT_2026-11-29.md](RMS_WAVEFORM_TOGGLE_FRONTEND_ACCEPTANCE_AND_UAT_2026-11-29.md)).

## RMS Waveform Toggle — R1 backend display eligibility implemented; local, awaiting owner review (2026-11-29)

[BUILT] Slice R1 (branch `feature/rms-display-r1-eligibility`, functional commit `dbf49d5`, from `main` `f120f9b`): one read-only endpoint, `POST /api/v1/workspaces/{ws}/rms-display/eligibility`, says per Voltage or Current channel whether the Waveform page may show a one-cycle RMS (limit **64 channels per request**; oversized and duplicate batches fail validation before any detector runs). It computes and returns no RMS value, writes and caches nothing, has no override, and touches neither the frontend nor the waveform path. First failing step decides: quantity (Power, Frequency and every other quantity are `quantity_not_supported`) → angle → calibration → the effective nominal frequency (`NominalFrequencyAccess`; declared, assumed, Manual or a typed `nominal_frequency_unusable`; stale calculated channels) → window prerequisites → input form (a declared RMS or magnitude channel is never converted again). Reuses R0, the unchanged detector, the Calculated Channels calibration gate and the NF-3E staleness authority. 173 new tests; 24 of 24 injected regressions caught; one full backend run 17,168 passed, 411 skipped, 2 reviewed inventory tripwires updated. Record: [RMS_DISPLAY_R1_ELIGIBILITY_2026-11-29.md](RMS_DISPLAY_R1_ELIGIBILITY_2026-11-29.md).

[LIMITS] The four documented detector false rejections remain as existing limitations, not desired behaviour; no cache or governor yet (a 64-channel batch of the largest checked-in records costs about 3 s on a workstation); the DEV VPS limits are still unmeasured. **Not pushed, merged or deployed.** R3 (cache and resource protection) is next and starts only on owner approval.

[ACCEPTANCE] The owner's loading-state requirement (a centred spinner with stage text, dimmed waveform, no layout shift, no duplicate requests, outdated responses ignored, no artificial delay) is a **mandatory frontend acceptance requirement for R4** with its owner-UAT rows, all not yet verified: [RMS_WAVEFORM_TOGGLE_FRONTEND_ACCEPTANCE_AND_UAT_2026-11-29.md](RMS_WAVEFORM_TOGGLE_FRONTEND_ACCEPTANCE_AND_UAT_2026-11-29.md). The consolidated Nominal Frequency follow-up UAT stays mandatory after the toggle is complete.

## Per-Unit workstream — owner UAT passed; accepted and frozen (2026-11-27)

[UAT] The owner accepted the Per-Unit migration (PU-MIG S1–S6), DEC-219, the W-1 auto-base alignment and the final Voltage-configuration UI simplification
after DEV UAT. Accepted functional baseline: **`4885ca2`** on `feature/pu-mig-s5-verification-presentation`, deployed to DEV from
`uat/dev-pu-mig-dec219-20261127` (CI `45986951629`, Deploy Powerwave `45988779482`). No outstanding owner-reported PU defects. No further PU feature work is authorised.

[FACT] Current behaviour: one shared side-denominator resolver; verification states `verified_direct` / `verified_converted` / `unverified_historical` / `blocked`
(additive API field `per_unit_verification_state`); the nominal system voltage is always the Primary Voltage PU base and the Voltage Base Reference Side input is
retired ([DEC-219](DECISIONS.md#dec-219--the-nominal-system-voltage-is-always-the-primary-voltage-pu-base-the-separate-voltage-base-reference-side-input-is-retired));
the auto-base service never creates a legacy Secondary base; the DEC-215 VT policy is unchanged. Accepted limitations: a legacy Secondary base is kept as stored and its
nominal is not editable in Recording Details; a new Secondary recording stays `needs_review` until a nominal is entered.

[DEFERRED] Raw Current ENG/PU display toggle; additional Current PU reference types; creation-time Current PU configuration; Stage 6D proposals; legacy Secondary base
management UI (W-2); legacy `*_base_reference_side` API field deprecation; a new CFG transformer-ratio authority. These are enhancements, not incomplete release requirements.

[UAT] Final release gates (2026-11-28): G1 only `docs/` differ from `4885ca2`; G2 CI green (backend 15,244 passed / 410 skipped / 0 failed); G3 clean merge against `b743a67`; G4 browser 1,812 passed / 7 failed / 8 skipped, accepted **with qualifications**: six failures are the accepted CSV/Excel backlog and one (`waveform-legend-visibility.spec.js:87`) is a suspected, non-reproduced timing flake (14/14 three times), not a proven defect. Evidence preserved in `evidence/pu-release-g4-2026-11-28/`. Merge into `main` authorised; DEV acceptance and the PROD decision follow separately.

[FACT] Integration: `origin/main` = `b743a67` is a direct ancestor of the candidate (198 ahead, 0 behind); no merge conflict; no NF or RMS content at that time (the NF lineage is now integrated separately, see the NF section below); the WUI-001–004
and D5A base are included because they were merged into the DEV base, not into `main`. PROD currently runs only a `/health` skeleton (last PROD deploy `31597729649`,
`main` @ `947b72b`), so a PROD release of this line is the first production release of the application. Nothing is merged or deployed to PROD; the integration needs
owner approval. See [PU_WORKSTREAM_FINAL_ACCEPTANCE_AND_RELEASE_READINESS_2026-11-27.md](PU_WORKSTREAM_FINAL_ACCEPTANCE_AND_RELEASE_READINESS_2026-11-27.md).

## Nominal Frequency — owner UAT: PASS WITH CONDITIONS; consolidated follow-up UAT deferred (2026-11-28)

[UAT] The owner accepted the Nominal Frequency enhancement deployed on DEV at `e8000bc` **with conditions** ([DEC-217 Amendment 4](DECISIONS.md#dec-217--a-recording-has-one-nominal-frequency-decided-by-one-shared-authority-nf-001--nf-1)): the Manual nominal-frequency configuration was exercised successfully; frequency propagation through all calculated-channel and analysis interfaces has **not** been independently verified by the owner, because the RMS channel's frequency dropdown does not give enough visibility to confirm recording-following behaviour. This is an outstanding owner verification item, **not a confirmed engineering defect**.

[DEFERRED] **Milestone: one consolidated Nominal Frequency follow-up UAT after the RMS Waveform Toggle enhancement is complete.** Scope: RMS Waveform Toggle; RMS calculated channels; single- and three-phase Power channels; Phasor calculator; Overcurrent; Compliance; Event detection; RMS-based oscillation; calculated-channel staleness. Every item is **not yet verified by the owner**. Plan and per-item status: [NF_CONSOLIDATED_FOLLOW_UP_UAT_2026-11-28.md](NF_CONSOLIDATED_FOLLOW_UP_UAT_2026-11-28.md). Preserved: the recording-following vs explicit distinction, O-3, the native-oscillation limitation. Until then: no further NF engineering assessment, no change to any engine or to the frequency-selection behaviour.

## Nominal frequency UAT refinement — scope paragraph removed from the page; local, awaiting owner review (2026-11-28)

[UAT-PENDING] During DEV UAT of `e8000bc` the owner asked for the explanatory paragraph under the Nominal frequency row to be removed in both modes ([DEC-217 Amendment 3](DECISIONS.md#dec-217--a-recording-has-one-nominal-frequency-decided-by-one-shared-authority-nf-001--nf-1)). Implemented locally on `feature/nf-ui-remove-scope-note` (worktree `.local-data/nf-ui-refine`, from `e8000bc`); not pushed, merged or deployed. `frontend/index.html` and its tests only; no logic, API, gate or staleness change. Record: section 9 of [NF_3I_DEV_ACTIVATION_2026-11-28.md](NF_3I_DEV_ACTIVATION_2026-11-28.md).

[FACT] The page no longer says what the setting does or does not apply to. That scope is documented in the project records: the setting applies to RMS, power, phasor, overcurrent, compliance, event detection and RMS-based oscillation; it does **not** apply to automatic per-unit base evidence (O-3) or to the nominal comparison for natively analysed oscillation signals. Contextual messages (Auto detail, validation errors, Assumed default, the unusable-frequency notice) are retained and the row takes no extra space.

## NF-3I — Nominal Frequency feature activated for DEV only; merged and deployed to DEV (2026-11-28)

[UAT] The owner accepted NF-3F/G/H (functional `194d8ba`) with the documented browser qualifications, retained the NF-3C native-oscillation behaviour, and approved O-12 ([DEC-217 Amendment 2](DECISIONS.md#dec-217--a-recording-has-one-nominal-frequency-decided-by-one-shared-authority-nf-001--nf-1)): interactive owner UAT is mandatory, activation is restricted to DEV, PROD is out of scope. **NF-3I `5a2d3e0`** on `feature/nf-3fgh-consolidated` (worktree `.local-data/nf-3fgh`) opens the gates for DEV. **Merged into `main` as `e8000bc` (PR #15, merge commit) and deployed to DEV** (CI run 46159363192, automatic deploy run 46160127024, live API smoke 24 of 24); two test-only Linux-portability commits (`15f1d6f`, `27f8743`) were added on the PR branch and change no application, deployment or fixture file. PROD untouched. Record: [NF_3I_DEV_ACTIVATION_2026-11-28.md](NF_3I_DEV_ACTIVATION_2026-11-28.md).

[FACT] Current configuration: `NOMINAL_FREQUENCY_MANUAL_OVERRIDE_ENABLED` is accepted by the backend (`config.py`) and by the frontend container entrypoint **only when `ENVIRONMENT=development`** and refused at start for any other environment, PROD included; only `compose.dev.yaml` sets it (backend = enforcement, frontend = shows the control); the default is closed everywhere else. The frontend constant `WW_NF_CONSUMERS_MIGRATED` is `true`; the preview line is replaced by a statement of what the setting applies to, including the Auto Base evidence exclusion (O-3) and the native-oscillation limitation. The 50 Hz fallback, immutable recording metadata, provenance and staleness are unchanged.

[FACT] Verification of `5a2d3e0`: full backend **16,948 passed, 410 skipped, 0 failed**; the owner's UAT scenarios pass over HTTP on an app built from the DEV environment (20 tests); gate, entrypoint, compose and config tests 190 passed; 11 of 11 mutations killed; focused browser set 597 passed with the UI flag off and 596 passed with it on (the one failure there is the NF-2 "off by default" test, which fails by construction when the flag is on and passes with it off). The NF-3F/G/H full browser (1,883 / 8 / 9) and BEN (1,015) results are reused, because `index.html` differs only inside the gated Nominal Frequency block.

[OPEN] The owner's UAT is recorded as PASS WITH CONDITIONS (section above): one consolidated follow-up UAT of every recording-following consumer is deferred until after the RMS Waveform Toggle. Not started and not authorised: PROD release of the feature.

## NF-3F / NF-3G / NF-3H — consolidated consumer migration implemented; verified locally, accepted by the owner (2026-11-28)

[UAT-PENDING] The owner accepted the NF-1..NF-3E integration (functional `ae5dfd9`) and approved O-2, O-9 and one consolidated NF-3F/G/H cycle ([DEC-217 Amendment 1](DECISIONS.md#dec-217--a-recording-has-one-nominal-frequency-decided-by-one-shared-authority-nf-001--nf-1)). Implemented on `feature/nf-3fgh-consolidated` (worktree `.local-data/nf-3fgh`, from `c5ebe6d`) as three separate commits: **NF-3F `113fd5e`**, **NF-3G `550a808`**, **NF-3H `194d8ba`** (functional candidate `194d8ba`). Merged into `main` with PR #15 (`e8000bc`); NF-3I (below) then opened the DEV gates. Record: [NF_3FGH_CONSOLIDATED_MIGRATION_2026-11-28.md](NF_3FGH_CONSOLIDATED_MIGRATION_2026-11-28.md).

[FACT] Current behaviour: power channels (single- and three-phase) use the effective nominal frequency of the recording(s) supplying their inputs for the phasor window, the gates and the stored `nominal_frequency_hz`; voltage and current must agree, otherwise creation is refused with HTTP 400 `nominal_frequency_mixed` (an unusable frequency keeps `invalid_nominal_frequency`); a new power channel is recording-following and is assessed by the NF-3E staleness authority against each input's recording; older power channels are unchanged and explicit. Oscillation cross-signal components use the agreed frequency of their members, or report `nominal_frequency_mixed` limiting evidence and compare with no nominal value; order does not matter. `compute_sliding_phasor`, `evaluate_power_channel` and `evaluate_three_phase_power_channel` require the frequency (no silent 50 Hz); the resolver's 50 Hz assumed-frequency fallback is retained. Auto Base evidence (C-17) is excluded (O-3). The power and oscillation mathematics are unchanged.

[FACT] Verification of `194d8ba`: full backend **16,894 passed, 410 skipped, 0 failed** (the 3 strict xfails flipped); BEN reference files 1,015 passed; full browser **1,883 passed, 8 failed, 9 skipped** (the same documented set as `ae5dfd9`: six CSV/Excel specs and the two legend-visibility timing tests; no new failure; the browser result is not an unconditional pass); 23 / 23 mutations killed.

[OPEN] One owner decision: native-representation oscillation members carry no recording frequency into the classifier, so they take no part in the agreement (unchanged NF-3C design; feeding them would change Auto output). NF-3I (gate activation, the Manual server-gate deployment path, `WW_NF_CONSUMERS_MIGRATED`) remains separately authorised and not started; readiness list in the record.

## NF-1 through NF-3E — integrated against accepted main; accepted by the owner (2026-11-28)

[UAT] The owner accepted this integration (functional `ae5dfd9`, acceptance documentation `c5ebe6d`, 2026-11-28). The accepted NF-1 through NF-3E implementation (NF-3E **frozen at `00387aa`**) is integrated onto the accepted Per-Unit main `885bf8d` by a history-preserving merge on `feature/nf-integration` (worktree `.local-data/nf-integration`): merge `e7f39ce` plus one test-overlay fix `ae5dfd9` (**functional candidate `ae5dfd9`**). Merged into `main` with PR #15 (`e8000bc`). Six textual conflicts were reconciled by keeping both workstreams; no decision or engineering policy changed. Record: [NF_INTEGRATION_NF1_TO_NF3E_2026-11-28.md](NF_INTEGRATION_NF1_TO_NF3E_2026-11-28.md).

[FACT] A calculated channel's frequency staleness is derived on every request from the central nominal-frequency authority (recording-following RMS channels only; explicit frequencies and power channels are not assessed directly; every dependant inherits). Stored values are never recomputed. A stale channel remains available for historical inspection but is refused as input to a new calculation or assessment: creation and line-to-line (409), compliance execution (409) and readiness (blocked member), oscillation (409), phasor family and overcurrent (`reason_code: stale_calculated_input`). One authority: `services/calculated_channel_staleness.py`. Record: [NF_3E_FINAL_ENGINEERING_POLICY_2026-11-27.md](NF_3E_FINAL_ENGINEERING_POLICY_2026-11-27.md).

[FACT] Verification of the integrated candidate `ae5dfd9`: full backend **16,760 passed, 410 skipped, 3 strict xfailed (NF-3F/G oracles), 0 failed**; BEN owner-reference files 1,015 passed with the reference directory; full browser **1,882 passed, 9 failed, 9 skipped**, no flakes or retries (the NF branch alone had 167 failures). The browser result is *not* an unconditional pass: 6 failures are the documented CSV/Excel set, 2 are the legend-visibility timing flake that reproduces equally on a pristine `885bf8d`, and 1 (`waveform-pane-drawer-clearance`, Separate) failed once and did not reproduce in 20 further runs. Full reconciliation in the integration record. (The NF-3E branch's own pre-integration figures were backend 15,217 / browser 167 failed.)

[DECISION] Integration order: PU PR #14 (done, `885bf8d`) -> NF integration candidate (accepted by the owner, 2026-11-28) -> the consolidated NF-3F/G/H cycle (implemented, section above). NF-3I (gate activation) remains separately authorised. The DEV gates were opened by NF-3I (above); every other environment keeps them closed, and PROD refuses the variable.

## WUI-001–004 controlled DEV consolidation (2026-11-23)

[UAT] The owner accepted WUI-001 through WUI-004, final UI commit `d513fba`.
The isolated integration branch `integration/wui-001-004-dev-f24f1d7` starts at
current remote/deployed DEV **`f24f1d7`**, preserving the released Overcurrent
authority and Recording Details work. Earlier engineering paragraphs below are
historical implementation snapshots; current runtime evidence is in
[the consolidation report](WUI_001_004_DEV_CONSOLIDATION_REPORT.md).
Claude's newer unpublished work and active files remain untouched and excluded.
Candidate local frontend/API: **30441/30440**, independent baseline **30431/30430**.
The owner subsequently authorized publishing the verified dedicated branch and
deploying its exact SHA to DEV independently; Claude has no scheduled deployment.
Require passing local verification/CI and runtime validation, then give Claude the
deployed integration checkpoint. No shared-branch merge, production, `main` or WUI-005 work.

## D5A-2B2B — Recording Details measurement-side UI (2026-11-22)

[FACT] Implemented locally on `feature/d5a-2b2b-recording-details-side-ui`; NOT pushed, merged or deployed. Recording Info shows one Primary/Secondary selector for the recording (Level 1);
Group Details shows one for the selected group's bay within the selected recording (Level 2; no Reset, no per-phase or per-group-kind control), rendered from the D5A-2B2A API, with discreet provenance and
clear disclosure of mixed, undeclared, inferred and overridden evidence. A bay setting is scoped to the bay within one recording (a multi-recording Engineering Context never shares a value), a suggested bay
is confirmed through an explicit reviewed status-only action, and a CT/VT group spanning bays on different/unresolved sides is flagged as ambiguous conversion authority.
The analyzers still use their own recorded-mode side selectors until D5A-2B2C. See [D5A_2B2B_RECORDING_DETAILS_MEASUREMENT_SIDE_UI_2026-11-22.md](D5A_2B2B_RECORDING_DETAILS_MEASUREMENT_SIDE_UI_2026-11-22.md).

## D5A-2B2A — unified measurement-side configuration (2026-11-22)

[FACT] Implemented locally on `feature/d5a-2b2a-measurement-side-config` (from `a2b55eb`); NOT pushed, merged or deployed; backend only.

- [FACT] The backend has one shared resolver for a recorded channel's Primary/Secondary side (precedence: bay override > recording correction >
  channel declaration > recording default > unresolved), Level 1 per recording and Level 2 per bay (Engineering Context), with engineer decisions held in an
  in-memory registry separate from the recording's original P/S evidence, and additive API endpoints for the future Recording Details UI.
- [FACT] No PU, Overcurrent, Impedance or Distance consumer reads it yet; their results are unchanged (snapshot-tested). The existing recorded-mode side
  selectors still exist until D5A-2B2C.
- [DECISION] DEC-216: Recording Details is the single authority for recorded measurement side; the old D5A-2B2 group-level proposal is superseded.

Details and open owner questions: [D5A_2B2A_MEASUREMENT_SIDE_CONFIGURATION_2026-11-22.md](D5A_2B2A_MEASUREMENT_SIDE_CONFIGURATION_2026-11-22.md).

## D5A-OC-001 — recorded Overcurrent reads its CT from Recording Details (2026-11-22)

[FACT] Implemented locally on `feature/d5a-oc-001-overcurrent-ct-authority` (from the accepted D5A UAT commit `082b2a6`).
NOT pushed, merged or deployed; awaiting owner DEV UAT.

- Recording input source: the CT of the Measurement Group owning the phase's own current channel is read through
  `protection-instrument-context?analysis=overcurrent` and shown read-only with **Configure in Recording Details**. The recorded
  CT inputs are gone; Manual mode keeps its own inputs. The relay-secondary mathematics is unchanged.
- A Recording basis that contradicts the channel's declared side is rejected (Impedance/Distance still only warn); an undeclared
  side stays an explicit, "unverified" engineer choice. D5A-2B2 was redesigned as DEC-216; its backend authority is delivered in D5A-2B2A (above).
- A blocked recorded result keeps its channel identity, so Related Waveforms stay available.

Details, mathematics, owner decisions OC-1..OC-4 and the DEV UAT checklist:
[D5A_OC_001_OVERCURRENT_CT_AUTHORITY_2026-11-22.md](D5A_OC_001_OVERCURRENT_CT_AUTHORITY_2026-11-22.md).

## RD-0B — Voltage-reference safety (2026-11-18)

[FACT] RD-0B committed locally as `5e9113f` on `feature/vlt-ref-001-voltage-reference-safety`.
NOT pushed, deployed, or merged.

**What is implemented (backend only):**
- `reconfigure_auto_base_after_membership_change()` — revalidates voltage bases whenever a Voltage
  Measurement Group's membership or voltage config changes. Triggered by `update_group()` and
  `put_voltage_config()`.
- `manual_conflict_detected` / `manual_conflict_detail` fields on `VoltageBaseConfiguration` and
  `VoltageGroupConfigOut` — surfaces manual vs detected voltage incompatibility without changing
  the authority enum. Three-case branch: conflict flagged (PU blocked) / compatible / insufficient evidence.
- PU gate in `resolve_voltage_base_for_group()` — returns `STATUS_BASE_REQUIRED` with
  `reason="manual_conflict_detected"` when conflict is active.
- 35 new regression tests (20 membership-change + 15 manual-conflict scenarios).

**Frontend gap remaining (RD-1 scope):**
- `manual_conflict_detected` / `manual_conflict_detail` are NOT yet consumed by the frontend.
- PU resolution cache (`wwErState.perUnit.generation`) is not invalidated on voltage-config save.
Both are documented as RD-1 acceptance criteria in `measurement_groups.py`.

## RD-1 Slice B — Recording Details skeleton (2026-11-18)

[FACT] Slice B committed locally on `feature/vlt-ref-001-voltage-reference-safety`.
NOT pushed, deployed, or merged.

**What Slice B delivers (frontend only — `frontend/index.html`):**
- New ninth nav button "Recording Details" (`mainNavRecordingDetailsBtn`) between Recordings and Waveform.
- `<section id="pageRecordingDetails">` — three-panel flex layout (Recording Browser 260px fixed,
  Measurement Groups 300px fixed, Group Details flex-fill).
- `wwRdState` — scoped state object; never shares `wwMgSelectedSourceId` or `wwMgEditState`.
- `wwRdOnPageEntered()` / `wwRdRefreshSources()` / `wwRdRenderBrowser()` — recording browser with
  client-side search and sort, powered by `fetchSourcesList()`.
- `wwRdSelectSource()` / `wwRdRenderGroups()` / `wwRdRenderDetails()` — groups + placeholder details.
- "Upload New" button wired to `openUploadModal()` (same as Recordings page).
- `refreshAllSourceViews()` now invalidates `wwRdState.sources` on every source set change.
- `PAGE_RECORDING_DETAILS` inline SVG in `WW_TOOL_ICONS`.

**Remaining (Slice C/D):**
- Slice C: full read-only Group Details panel — `manual_conflict_detected` warning, voltage config,
  provenance, PU state.
- Slice D: editing integration (Edit/Apply/Cancel) + PU cache invalidation.
- Slice E: Playwright regression tests.
- D3 (waveform navigation): approved for RD-1 scope; integrate in Slice D or its own sub-slice.

Audit: [RD1_SLICE_A_AUDIT_2026-11-18.md](RD1_SLICE_A_AUDIT_2026-11-18.md)
Plan: [RD1_SLICE_B_PLAN_2026-11-18.md](RD1_SLICE_B_PLAN_2026-11-18.md)

## Independent product direction (owner decision, 2026-11-17)

Oruxa-Powerwave is an independent engineering waveform analysis platform. Product development is guided by owner-defined engineering requirements, numerical correctness, usability, performance, maintainability and professional software architecture.

The external benchmarking direction is retired. Active guidance and historical
design descriptions express Oruxa's own engineering and UI/UX requirements;
original wording remains in Git history. See
[PRODUCT_REFERENCES.md](PRODUCT_REFERENCES.md) and the amended DEC-020.

Cleanup commit `6bd2c6c0f8b091c7b88871020f4d416192f54827` was created locally
from approved main `856c74b2`. The owner then confirmed P3 DEV UAT acceptance
and requested this local update against merged main
`fb0e0c507841efda2a41dc03bafc95c990eabdf7`. Both histories and P3's engineering
code, regression tests and evidence are preserved; cleanup changes only
documentation and frontend comments relative to that main. The separate P3
worktree remains untouched. No cleanup push, merge into main or deployment is
authorized; this task adds no product direction or application behaviour.

## BEN5K P2/P3 — owner DEV UAT accepted; P3 merged (2026-11-17)

[FACT] P2 PR #10 is merged at fetched main
`856c74b23b56b60a20fabae712687273293780c5`; owner BPHE DEV UAT is accepted.
Post-merge [CI #424](https://github.com/myza81/oruxa-powerwave/actions/runs/44010122459)
and [automatic DEV deployment](https://github.com/myza81/oruxa-powerwave/actions/runs/44011270803)
both passed. The deployment job/log confirms that exact merge SHA, successful
backend health and "Deployment successful." P2 operational closure is verified,
not inferred from the merge or pre-merge UAT.

[FACT] Native BPHE import exposes all 14 analog channels. Variable
feeder/sensor tables derive its descriptor region; an explicit independently
matched descriptor/physical-word table is bounded to the reviewed BPHE embedded
configuration fingerprint. Both same-name VR occurrences remain distinct.
All 16,072 engineering samples match the original CFG/DAT within printed gain
precision. This is numerical/export parity, not physical instrument verification.

P1 conversion/applicability, all 62 October mapping goldens and complete raw/
engineering array hashes, BEN32 Fast/Slow independent parity, BEN6K controls,
DEC-213 Unverified gates and PU math are preserved. P2 itself changed no frontend
runtime code; the focused P3 presentation correction is described below.
Accepted P2 validation: **1,135 backend / 32 browser passes**, zero skips/failures.
See the [P2 engineering report](BEN5K_BPHE_P2_CHANGE_REPORT_2026-11-17.md).

[FACT] GPTH Slow decoder commit `ff1209d98a3d9e8b43eab0bf068176cb69a4cba2`
and UAT presentation correction `81bfeb5fa7b39890dc7b5f332ccab420ce90d054`
are in main through [PR #11](https://github.com/myza81/oruxa-powerwave/pull/11),
merged at `fb0e0c507841efda2a41dc03bafc95c990eabdf7`. Decoder CI #426 passed
12,800 backend tests with 404 skips. Correction
[CI #428](https://github.com/myza81/oruxa-powerwave/actions/runs/44050004884)
passed 12,800 backend tests with 405 skips; DEV/PROD Compose and isolation checks
passed. These pre-merge checks do not establish a post-merge deployment result.

[DECISION] The owner explicitly confirmed corrected GPTH Slow DEV UAT is
**accepted**, superseding the earlier pending/failed-UAT status, and requested
the local post-P3 cleanup update. This confirmation comes from owner direction,
not an inference from the merge. No further BEN stage or cleanup release action
is authorized. Earlier dirty work and frozen GRNE studies remain untouched.

[FACT] The P3 decoder routes class flag 1 at `0x3C` separately from Fast.
GPTH's `0x1300` acquisition frames recover 20 calculated Hz/MW channels and
20 binary indications. All **28,040 engineering samples** and **28,040 binary
states** match the original pinned export within its printed coefficient precision.
Its configuration-specific formula is full signed int16 times catalog gain / 16
plus catalog offset; it never uses Fast's sample shift or sqrt(2).
All channels remain Unverified, with UNKNOWN recorder clock basis. General Slow
mapping, GRNE `29 ff`, and the availability meaning of constant `0x0800` channels
are not established by this export. See the
[P3 engineering report](BEN5K_GPTH_SLOW_P3_CHANGE_REPORT_2026-11-17.md).

P3 decoder validation before UAT: **1,172 focused backend / 33 browser passes**, zero failures,
errors or skips. Real provider/import/stored arrays/API/waveform/cursors/peaks
and all 20 actual plotted Slow arrays are checked against the pinned export.
BPHE's full 14/16,072 comparison and all 62 October raw/engineering array hashes
remain identical to P2/P1; BEN32 independent Fast/Slow parity, BEN6K's 103-column
control and DEC-213 safeguards pass. The unrelated full backend suite was not rerun.
At the decoder commit, local-commit confirmation reran the 37 P3 checks
successfully, with no skips or implementation changes.

[FACT] The UAT peak number is correct: full-record maximum sample 382 is
`-220.05862319469452 MW` at `19.100 s`; all samples are negative. The merged fix
uses Maximum/Minimum wording, keeps long lower-axis labels in seconds and supplies
Plotly's required title object. The old `0, 0.333, 0.667, 1` labels represented
minutes with a missing unit title, not normalized samples. No decoder, measurement
service, time alignment or calibration implementation changed. See the
[focused UAT change report](BEN5K_GPTH_SLOW_P3_UAT_VALUES_FIX_2026-11-17.md).
Follow-up validation: **642 focused backend passes** and **83 distinct browser
scenarios with passing final results**, including both corrected legacy wording
assertions rerun in their affected suites. All numerical controls and authority
gates remain intact; the report preserves the exact run breakdown.

General P2 sparse mapping remains unproven and unreviewed BPHE-style profiles
are refused. Accepted October inventories remain frozen.

[OPEN] [DECISION MODE: DEFER] **BEN-wide inventory — additional Permas configured
entries.** The count-derived start `0x6A0` exposes `PGPS2 VR`, `PGPS2 VY`,
`PGPS2 VB` and `PGPS2 IR` before the accepted `0xBBA` window. Promoting these
entries would change duplicate logical-slot selection and the frozen Permas
inventory. Its accepted 27 channels remain unchanged; configured-inventory
completeness is unresolved. This is recorded for later owner direction, not a
correction authorized in P2.

The cleanup remains local for owner review after reconciliation and lightweight
validation against the merged P3 baseline. Push, merge into main, deployment and
further BEN correction work require separate authorization.

## Post-DEC-213 Browser Regression Maintenance (2026-11-15)

[FACT] Three pre-existing browser test failures corrected and committed as `0429c27` + `0af9b41`
on `feature/vlt-ref-001-voltage-reference-safety`. Working tree clean. NOT pushed or merged.

- **F-1:** `compliance_measurement.spec.js:208` — `"275 kV L-G"` → `"275.00 kV L-G"` (Slice 6C
  `.toFixed(2)` formatting from `d9b3caf`).
- **F-2:** `compliance_workspace.spec.js:273` — class assertion → `data-state="ready"`; Configure Base
  flow reworked for KPDN1 auto-configured 132 kV base (`7d4c263`).
- **F-3:** `per-unit-display-synchronization.spec.js` — 4 assertions corrected: raw Current channel
  cursor values stay in engineering kA (DEC-212 §2 confirmed applies to cursor readouts).
  `frontend/index.html` unchanged — DEC-212 §2 two-batch enforcement was always correct.
  F-3 regression test added (Voltage cursor follows mode; Current stays kA; generation guard).

Targeted tests: 80/0/0. Full suite: 1351 passed, 36 pre-existing failures (22 BEN5K env-var,
14 resource-exhaustion), 10 skipped.

---

## DEC-213 Consolidated Integration Audit — PASS (2026-11-14)

[FACT] DEC-213 audit formally closed on 2026-11-14. All Physical Calibration Authority safeguards
across Stages 3A through 3B-2C-3 passed. Three findings resolved:

- **M-1 (RESOLVED):** Vacuous-truth warning docstring added to `evaluate_calibration_eligibility()`
  in `physical_calibration.py`. 11 call sites audited — no bypass confirmed.
- **M-2 (RESOLVED):** All 11 `test.skip()` soft-skip guards removed from `power-provenance.spec.js`
  and replaced with hard `expect()` assertions. Browser suite: POWER 8/0/0, Compliance+Phasor 10/0/0.
- **L-1 (RESOLVED):** Single-run backend baseline established: **12,640 collected / 12,249 passed /
  391 skipped / 0 failed / exit 0** (dot-counted from complete run; two independent runs confirmed exit 0).

Audit closure committed as `32c9f29`.

Audit document: [DEC_213_CONSOLIDATED_INTEGRATION_AUDIT.md](DEC_213_CONSOLIDATED_INTEGRATION_AUDIT.md)

---

## Stage 3B-3 — Calibration UI/UX presentation (2026-11-14)

[FACT] Stage 3B-3 committed locally on `feature/vlt-ref-001-voltage-reference-safety` as `81e7fb0`.
NOT pushed, deployed, or merged. No backend code modified. No PU mathematics modified.

**What Stage 3B-3 introduced (all in `frontend/index.html`):**

- **Slice 3B-3-A** — Phasor label and reason text: `wwPhasorRoleStatusLabel` gains
  `calibration_unavailable → "Calibration unavailable"`. `WW_PHASOR_REASON_TEXT` gains
  four DEC-213 reason codes (`physical_calibration_unverified`, `physical_calibration_invalid`,
  `ben5k_authority_absent`, `channel_not_found_ben5k`).

- **Slice 3B-3-B** — Source-channel calibration badge: CSS `.ww-source-calib-badge`
  (amber for unverified, red for invalid). `wwSourceCalibrationBadgeHtml(channel)` reads
  `channel.calibration_status`; inserted in `analogChannelNameCellHtml()`. Verified badge
  suppressed (OD-S3B3-2). No COMTRADE not-assessed badge (OD-S3B3-5).

- **Slice 3B-3-C** — Cursor value exploratory qualifier: `wwCurValueText()` appends
  `" ⚠"` (U+26A0) for `exploratory_unverified` calculated channels. O(1) lookup from
  existing `ww.calculatedChannels` Map.

**Browser test additions:**
- `stage3b3-source-badge.spec.js` (NEW — 6 scenarios): badge helper API, BEN5K real fixture,
  COMTRADE no-badge, invalid/null/verified/absent values, phasor role-status label,
  cursor qualifier structural check + exploratory badge proof.
- `ben5k-phasor-calibration-gate.spec.js` extended: Stage 3B-3 phasor label functions
  (`wwPhasorRoleStatusLabel` + `wwPhasorReasonText` for all 4 DEC-213 reason codes).

**Key owner decisions honored (OD-S3B3-1 through OD-S3B3-5):**
- OD-S3B3-1: Unverified → `⚠ Calibration unverified` (amber). Invalid → `✕ Calibration invalid` (red).
- OD-S3B3-2: Verified badge suppressed. Do not infer Verified from badge absence.
- OD-S3B3-3: `calibration_unavailable` phasor role status → "Calibration unavailable".
- OD-S3B3-4: Cursor exploratory qualifier appended for `exploratory_unverified` channels.
- OD-S3B3-5: No not-assessed badge for COMTRADE/null-authority channels.

**Test results (2026-11-14):**
- Stage 3B-3 browser tests: 25/25 pass (6 stage3b3-source-badge + 7 ben5k-phasor + 4 compliance + 8 power-provenance).
- Full browser suite (BEN5K_EXPERIMENTAL_ENABLED=1): 1391 passed / 2 skipped / 3 failed (pre-existing, unrelated to Stage 3B-3) / exit 0.
- Backend: unchanged from Stage 3B-2C-3 baseline (12,640 collected, 12,249 passed, 391 skipped, exit 0).

---

## Stage 3B-2C-3 — Calculated POWER calibration provenance (2026-11-13)

[FACT] Stage 3B-2C-3 committed locally on `feature/vlt-ref-001-voltage-reference-safety` as `d30a4be`.
NOT pushed, deployed, or merged. No BEN5K numerical correction applied.
No PU mathematics or ENG-mode display paths modified.

**What Stage 3B-2C-3 introduced:**

- `calculated_channels.py` — `_collect_leaf_authorities()` DFS traversal returning
  `_LeafAuthorityResult(authorities, blocked_reason)`; `_compute_provenance()` router returning
  `(status, reason)` for all 6 status values. Fail-closed for BEN5K and structural errors.
  POST and GET-list responses include `calibration_provenance_status` and
  `calibration_provenance_reason` fields.

- `schemas/calculated_channel.py` — `calibration_provenance_status: str | None = None` and
  `calibration_provenance_reason: str | None = None` on `CalculatedChannelOut`.

- `frontend/index.html` — Badge CSS (`.ww-calc-provenance-badge--exploratory`); 
  `wwCalcChannelProvenanceBadgeHtml()` inserted in channel manager and waveform sidebar rows;
  `wwPeakValueLineText()` appends ` ⚠` (U+26A0) for `exploratory_unverified` channels.

- `test_power_provenance.py` (NEW — 25 tests): TestA–TestN covering leaf-authority DFS,
  provenance routing, all 6 status values, mixed BEN5K+COMTRADE, API serialization round-trip.

- `power-provenance.spec.js` (NEW — 8 browser tests): Scenarios A-H covering API provenance
  status, two-hop DFS, channel manager badge, waveform sidebar badge, peak annotation ⚠,
  ENG→PU→ENG transition (no stale labels), source-removal cascade, no JS errors throughout.

**Six provenance status values:**
- `all_verified` — all leaf sources have verified calibration authority.
- `not_fully_verified` — mixed: at least one verified, at least one not fully verified.
- `exploratory_unverified` — all leaves are BEN5K / unverified (no verified leaf at all).
- `not_assessed` — all leaves are COMTRADE / None-authority (not assessed, backward compat).
- `blocked_invalid` — at least one leaf has invalid calibration authority.
- `blocked_structural` — structural error (cycle, missing source, empty leaf set).

**Key owner decisions honored (OD-12):**
- OD-12: Calculated POWER channels from BEN5K sources must carry `exploratory_unverified` label.
- `blocked_structural` and `blocked_invalid` gate waveform/cursor/peak paths via
  `InvalidCalibrationAuthorityError` (same path as Stage 3B-2B-2).
- Manual Calculator uses `SinglePhasePowerOut` — no provenance field; correct by design.
- No active export pathway for calc channels; deferred (no active export pathway).

**What remains inactive:**
- Stage 3B-3: committed as `81e7fb0` — see section above.
- BEN5K numerical correction (requires calibration evidence + approval).
- Calc channel export provenance labeling (deferred; no active export pathway).

**Test results (2026-11-13):**
- 25/25 power provenance tests pass.
- 8/8 browser tests pass (Scenarios A-H), exit code 0.
- Full backend suite (12,640 collected, 12,249 passed, 391 skipped, exit 0, 0 failures).
  (12,271 figure in earlier notes was a multi-run assembly artifact; 12,249 is the confirmed single-run count.)

---

## Stage 3B-2C-2 — Compliance calibration gate (2026-11-13)

[FACT] Stage 3B-2C-2 committed locally on `feature/vlt-ref-001-voltage-reference-safety` as `c7b8388`.
NOT pushed, deployed, or merged. No BEN5K numerical correction applied.
No PU mathematics or ENG-mode display paths modified.

**What Stage 3B-2C-2 introduced:**

- `compliance_series.py` — C-1 bypass closed: `_raw()` now gates both source-kind and calc-kind refs
  via `_check_compliance_calibration()` before the existing path. BEN5K channels: not-found →
  `channel_not_found_ben5k`; absent authority → `ben5k_authority_absent`; Unverified → `physical_
  calibration_unverified`; Invalid → `physical_calibration_invalid`. All raise `InvalidCalibrationAuthorityError`.

- `compliance_readiness_service.py` — C-2 bypass closed: `_plan_direct_channel()` calls
  `_check_compliance_calibration()` before structural planning; blocked refs return
  `MemberReadiness(state="calibration_unavailable", reason_code=...)`. Precedence corrected:
  `calibration_unavailable` beats `incompatible` in `_evaluate_reference()` and `evaluate_readiness()`.
  `MemberReadiness.reason_code: str | None` added.

- `compliance.py` — `_STATUS_BY_ERROR_CODE["invalid_calibration_authority"] = HTTP_422` added;
  `reason_code` passed to `ComplianceMemberReadinessOut`.

- `schemas/compliance.py` — `reason_code: str | None = None` on `ComplianceMemberReadinessOut`.

- `frontend/index.html` — CSS token `--compliance-calibration-unavailable`; label map entries for
  `calibration_unavailable` state; `wwComplianceRepresentationRow()` guard prevents "✓ Fundamental
  RMS available" when any member is `calibration_unavailable`.

- `test_compliance_calibration_gate.py` (NEW — 39 tests): C-1/C-2 bypass closures, precedence,
  distinct reason codes, serialization round-trip, HTTP 422, OD-10 no-false-verdict.

- `synthetic_ben5k_compliance.ben` (NEW — 3776 bytes): 3-phase BEN5K fixture (VR/VY/VB,
  all CALIBRATION_UNVERIFIED). Always produces a voltage Measurement Group on upload.

- `compliance-calibration-gate.spec.js` (NEW — 4 browser tests): Scenario A (COMTRADE backward
  compat), B (BEN5K 3-phase → `calibration_unavailable`, 0 skips), C×2 (UI smoke).

**Key owner decisions honored (OD-10a/OD-11):**
- OD-10a: Compliance + Unverified inputs → `calibration_unavailable` (not `incompatible`).
- OD-11: Invalid inputs block compliance assessment; `InvalidCalibrationAuthorityError` raised.

**Distinctions from previous stage:**
- `calibration_unavailable` ≠ `incompatible`: different engineer actions; never conflated.
- COMTRADE (not-assessed, None authority) passes gate unchanged — backward compat preserved.
- Reason code is always a machine-readable string on `ComplianceMemberReadinessOut.reason_code`.

**What remains inactive:**
- Stage 3B-2C-3: committed as `d30a4be` — see section above.
- Stage 3B-3: committed as `81e7fb0` — see section above.
- BEN5K numerical correction (requires calibration evidence + approval).

**Test results (2026-11-13):**
- 39/39 compliance calibration gate tests pass.
- 46/46 compliance readiness + measurement API tests pass.
- 120/120 phasor + PU + calculated channel + invalid calibration gate tests pass.
- Full backend suite (12,615 collected, exit 0, 0 failures — see HANDOFF.md).
- Browser (BEN5K_EXPERIMENTAL_ENABLED=1): 4/4 compliance-calibration-gate + 6/6 ben5k-phasor-calibration-gate pass, 0 skipped.

---

## Stage 3B-2C-1 — Phasor/impedance/sequence/distance calibration gate (2026-11-13)

[FACT] Stage 3B-2C-1 committed locally on `feature/vlt-ref-001-voltage-reference-safety` as `d744b97`
(implementation) + `e417945` (docs) + `35af9e1` (browser hardening — see below).
NOT pushed, deployed, or merged. No BEN5K numerical correction applied.
No PU mathematics or ENG-mode display paths modified.

**What Stage 3B-2C-1 introduced:**

- `phasor_analysis_service.py` — `_CalibrationBlockedResult(reason: str)` frozen dataclass sentinel.
  `_fetch_role_candidate()` return type changed to `_RoleCandidate | _CalibrationBlockedResult | None`.
  Five calibration-block sites now return `_CalibrationBlockedResult(reason=...)` instead of `None`.
  Callers set `ROLE_STATUS_CALIBRATION_UNAVAILABLE` (not `ROLE_STATUS_NEEDS_CONFIGURATION`) with
  machine-readable `reason_code`. Covers Phasor Diagram, Impedance Analysis, Sequence Components
  and Distance Protection — all share `_fetch_role_candidate()` as the single gate point.

- `phasor.py` — `ROLE_STATUS_CALIBRATION_UNAVAILABLE = "calibration_unavailable"` constant added.
  `KNOWN_ROLE_STATUSES` updated.

- `test_phasor_calibration_gate.py` — 19 new tests covering scenarios A–Q (Unverified/Invalid/
  fail-closed/COMTRADE/calc-kind/per-role/unconfigured distinction).

- `test_time_reference_interpretation.py` — epoch regression hardened: BEN5K assertion now asserts
  `isinstance(_phasor_cand, _CalibrationBlockedResult)`. New `test_phasor_epoch_consumer_not_assessed_source`
  uses COMTRADE `synth_ascii` fixture to execute epoch consistency assertion unconditionally.

**Key owner decisions honored (OD-8/OD-9/OD-13/OD-14):**
- OD-8: Unverified blocks phasor/impedance/sequence analysis (`PURPOSE_ENGINEERING_CALCULATION`).
- OD-9: Invalid blocks all derived analysis.
- OD-13: Per-role blocking — eligible roles computed independently; combined results requiring
  a blocked role remain unavailable.
- OD-14: Distance Protection zone verdicts require engineering-calculation eligibility.

**What remains inactive:**
- Stage 3B-2C-2: committed as `c7b8388` — see section above.
- Stage 3B-2C-3: committed as `d30a4be` — see section above.
- Stage 3B-3: committed as `81e7fb0` — see section above.
- BEN5K numerical correction (requires calibration evidence + approval).

**Browser hardening additions (commit `35af9e1`):**
- `synthetic_ben5k_phasor.ben` fixture (3518 bytes) with Va+Ia channels, both CALIBRATION_UNVERIFIED.
  Verified against real `parse_ben5k()` → `to_disturbance_record()` pipeline.
- `schemas/phasor_analysis.py` — `PhasorDiagramRoleStatus` Literal extended to include
  `"calibration_unavailable"` (gap from original `d744b97`; domain/service emitted the status but
  the Pydantic output schema rejected it, causing HTTP 500 on BEN5K phasor-diagram requests).
- `ben5k-phasor-calibration-gate.spec.js` — env-var gate removed from scenarios A/B/C/D/E; all
  now mandatory using the synthetic fixture. Two pre-existing bugs fixed (wrong API endpoint for
  channel discovery; wrong null_policy value for calc-channel creation).

**Test results:** 47/47 calibration+epoch tests pass. 99/99 Stage 3B-2A/3B-2B regressions pass.
Full backend suite: exit 0 (confirmed before browser hardening; schema-only change since, 171 phasor
regressions re-run: all pass). 6/6 browser scenarios pass, 0 skipped — all mandatory.

[FACT] Owner has authorized Stage 3B-2C-1. Stage 3B-2C-2, 3B-2C-3, 3B-3, BEN numerical corrections,
Slice 6D and all push/merge/deploy actions require separate owner authorization.

---

## Stage 3B-2B-2 — Invalid calibration authority gate for calculated channels (2026-11-12)

[FACT] Stage 3B-2B-2 committed locally on `feature/vlt-ref-001-voltage-reference-safety`.
NOT pushed, deployed, or merged. No BEN5K numerical correction applied.
No existing PU mathematics or ENG-mode display paths modified.

**What Stage 3B-2B-2 introduced:**

- `errors.py` — `InvalidCalibrationAuthorityError(ImportServiceError)`:
  `code = "invalid_calibration_authority"`. Carries `reason` (machine-readable string)
  and optional `input_ref`. HTTP 422 Unprocessable Entity for both creation and evaluation.

- `calculated_channel_service.py` — `_check_creation_authority()` function:
  creation-time gate fires for ALL engineering types (OD-5 — VOLTAGE, CURRENT, POWER,
  FREQUENCY, ROCOF, UNDEFINED). Source-kind refs: reads `calibration_authority` directly;
  raises for `CALIBRATION_INVALID`. Calc-kind refs: delegates to `_collect_leaf_authorities()`
  then `evaluate_calibration_eligibility(leaves, PURPOSE_EXPLORATORY_ANALYSIS)`. Passes for
  Unverified (exploratory allowed) and Not Assessed (backward compat).

- `calculated_channel_service.py` — evaluation-time guard on all 4 entry-points
  (`extract_calculated_waveform_range`, `extract_calculated_cursor_values`,
  `resolve_calculated_peak_value`, `resolve_calculated_annotation_anchor`). Guard fires
  when `source_registry is not None and workspace_id is not None and calc_registry is not None`
  — None-guard preserves backward compat for existing service-layer tests that call these
  functions without registries. Production router callers always supply all three.

- `calculated_channels.py` router — `"invalid_calibration_authority": HTTP_422` added to
  `_STATUS_BY_ERROR_CODE`; all 4 evaluation routes wrapped in `try/except ImportServiceError`.
  `InvalidCalibrationAuthorityError` imported.

**Key owner decisions (OD-5 to OD-7, binding):**
- OD-5 (Strict): creation gate fires for ALL engineering types including POWER, FREQUENCY,
  ROCOF, UNDEFINED — not only VOLTAGE/CURRENT.
- OD-6 (Block): evaluation-time gate raises `InvalidCalibrationAuthorityError`; no null
  values or partial results returned.
- OD-7: `code = "invalid_calibration_authority"`, HTTP 422 for creation AND evaluation.

**What remains inactive:**
- `phasor_analysis_service` gate (Stage 3B-2C — requires separate owner authorization).
- Stage 3B-3 (frontend calibration limitation display): committed as `81e7fb0`.
- BEN5K voltage correction (√2/16 or other factor — requires calibration evidence + approval).
- BEN5K current calibration (H1/H2 unresolved pending oracle evidence).

**Test results:** 23/23 new backend unit/scenario tests pass. 216/216 targeted tests pass.
Full backend suite: exit 0 (confirmed 3× in prior session; targeted regression confirms now).
7 existing + 2 new browser tests pass (BEN5K_EXPERIMENTAL_ENABLED=1 required for new tests).

[FACT] Owner has authorized Stage 3B-2B-2. Stage 3B-2C, 3B-3, BEN numerical corrections,
Slice 6D and all push/merge/deploy actions require separate owner authorization.

## Stage 3B-2B-1 — Calculated-channel PU calibration authority gate (2026-11-12)

[FACT] Stage 3B-2B-1 committed locally as `9dbc4d4` on `feature/vlt-ref-001-voltage-reference-safety`.
NOT pushed, deployed, or merged. No BEN5K numerical correction applied.
No existing PU mathematics or ENG-mode display paths modified.

**What Stage 3B-2B-1 introduced:**

- `calculated_channel_service.py` — `_LeafAuthorityResult` dataclass (result carrier) and
  `_collect_leaf_authorities()` function: DFS traversal of the full calculated-channel
  dependency tree, cycle detection via `_path_visited` frozenset, deduplication via
  `_seen_leaves` set, 6 OD-1/OD-3 fail-closed `blocked_reason` strings.

- Gate injected at the top of `_resolve_effective_per_unit_for_calculated_channel()`.
  Fires ONLY for `engineering_type in (VOLTAGE, CURRENT)` (OD-4). POWER/ROCOF/FREQUENCY/
  UNDEFINED reach `STATUS_NOT_APPLICABLE` unchanged.

- OD-1: `source_registry=None` for VOLTAGE/CURRENT → `STATUS_CALIBRATION_UNAVAILABLE,
  reason="source_registry_unavailable"` (fail-closed, not silent skip).

- OD-3: blocked_reason is a machine-readable non-empty string; no fabricated
  `PhysicalCalibrationAuthority` objects created for missing provenance.

**Regression fix:**

- `test_per_unit_eligibility_integration.py` line 167: added `source_registry=r.source`
  to a direct call that omitted it. OD-1 now blocks VOLTAGE/CURRENT when absent.

**What remains inactive:**

- `phasor_analysis_service` gate (Stage 3B-2C — requires separate owner authorization).
- `compliance_readiness_service` gate (Stage 3B-2C/later — requires authorization).
- Stage 3B-3 (frontend calibration limitation display): committed as `81e7fb0`.
- BEN5K voltage correction (√2/16 or other factor — requires calibration evidence + approval).
- BEN5K current calibration (H1/H2 unresolved pending oracle evidence).
- Invalid-authority creation gate at `_resolve_input()` (Stage 3B-2B-2 exploratory gap —
  requires separate owner decision on whether Invalid should block creation entirely).

**Test results:** 30/30 new backend unit/scenario tests pass. Full backend suite: exit 0.
4/4 browser tests pass (BEN5K_EXPERIMENTAL_ENABLED=1 required). PULU-07/08/09: 3/3 pass.

[FACT] Owner has authorized Stage 3B-2B-1. Stage 3B-2B-2/3B-2C/3B-3 and all
push/merge/deploy actions require separate owner authorization before proceeding.

## Stage 3B-2A — BEN5K PU calibration safety gate (2026-11-12)

[FACT] Stage 3B-2A committed locally as `06f6d3e` on `feature/vlt-ref-001-voltage-reference-safety`.
NOT pushed, deployed, or merged. No BEN5K numerical correction applied.
No existing PU mathematics or calculation paths modified.

**What Stage 3B-2A introduced:**

- `metadata.py` — `FORMAT_VARIANT_BEN5K_LEGACY = "BEN5K_LEGACY"` constant (DEC-213).
  `format_variant: str | None = None` trailing field on `RecordingMetadata`. Explicitly
  set by BEN provider; `None` for all other providers. **Orthogonal to `time_basis`
  (timestamp authority is an independent concept).**

- `per_unit.py` — `STATUS_CALIBRATION_UNAVAILABLE = "calibration_unavailable"` constant.
  Distinct from `STATUS_BASE_REQUIRED`: signals a calibration limitation the user cannot
  resolve by configuring a base value. Frontend routes it to the "unavailable" branch;
  channel never appears on a `:pu`-suffixed panel.

- `ben/normalize.py` — sets `format_variant=FORMAT_VARIANT_BEN5K_LEGACY` on BEN5K records.

- `waveform_service.py` — `_calibration_blocked_reason()` helper: sources authority from
  the full `DisturbanceRecord.analog_channels` (not summary strings); uses `format_variant`
  for the BEN5K identity check (not `time_basis`); defensive fallback blocks even when
  `calibration_authority` is absent. Gate injected into `_resolve_effective_per_unit()`
  (after angle guard, before base resolution) covering all 4 entry-points: waveform,
  cursor, peak, annotation.

**What remains inactive:**

- `calculated_channel_service` gate (Stage 3B-2B — requires separate owner authorization).
- `phasor_analysis_service` gate (Stage 3B-2C — requires separate owner authorization).
- `compliance_readiness_service` gate (Stage 3B-2C/later — requires authorization).
- Stage 3B-3 (frontend calibration limitation display): committed as `81e7fb0`.
- BEN5K voltage correction (√2/16 or other factor — requires calibration evidence + approval).
- BEN5K current calibration (H1/H2 unresolved pending oracle evidence).

**Test results:** 46/46 calibration-gate backend tests pass. Full backend suite: exit code 0
(12 501 tests). PULU-07/08/09: 3/3 pass. BEN5K gate browser spec: 3/3 pass, 0 skips
(BEN5K_EXPERIMENTAL_ENABLED=1 required for the BEN5K upload). No existing tests modified.

[FACT] Owner has authorized Stage 3B-2A. Stage 3B-2B/3B-2C/3B-3 and all push/merge/deploy
actions require separate owner authorization before proceeding.

## Stage 3B-1 — BEN5K calibration authority propagation (2026-11-11)

[FACT] Stage 3B-1 committed locally as `4718f0d` on `feature/vlt-ref-001-voltage-reference-safety`.
Metadata propagation only — no calculation gate, no numerical correction.

## Stage 3A — Physical Calibration Authority foundation (2026-11-11)

[FACT] Stage 3A implemented locally on `feature/vlt-ref-001-voltage-reference-safety`.
No production calibration enforcement activated. No BEN5K numerical correction applied.
No existing calculation paths modified.

**What Stage 3A introduced:**

- `backend/app/domain/physical_calibration.py` — new pure domain module:
  - `PhysicalCalibrationAuthority` (frozen dataclass) — immutable per-channel
    calibration authority with `status`, `reason`, `transform_id`, `evidence_refs`.
  - `EvidenceRef` (frozen dataclass) — immutable evidence pointer.
  - `CalibrationEligibility` (frozen dataclass) — structured evaluator result.
  - `evaluate_calibration_eligibility()` — pure domain evaluator taking a list of
    leaf channel authorities and an operation purpose; returns eligibility with
    dependency-propagation rules (invalid dominates unverified dominates not-assessed).
  - Operation purposes: `raw_inspection`, `exploratory_analysis`,
    `engineering_calculation`, `compliance_assessment`.
  - Availability reasons: `available`, `physical_calibration_unverified`,
    `physical_calibration_invalid`, `not_assessed`, `not_fully_verified`.
  - Convenience predicates: `is_eligible`, `is_fully_verified`,
    `is_blocked_by_calibration`, `is_compatibility_mode`.

- `backend/app/domain/channels.py` — `AnalogChannel` gains an optional
  `calibration_authority: PhysicalCalibrationAuthority | None = None` field
  (additive, default `None` = not assessed; backward compatible).

- `backend/tests/test_physical_calibration.py` — 73 tests covering: authority
  contract (construction, validation, immutability), eligibility evaluator (all
  status/purpose combinations), dependency propagation (invalid/unverified dominance,
  mixed leaves, nested chains), convenience predicates, provenance integrity.

**What Stage 3B activated (see Stage 3B-1 and 3B-2A sections above):**

- Stage 3B-1 (`4718f0d`): BEN5K normalize.py publishes `PhysicalCalibrationAuthority` on channels.
- Stage 3B-2A (`06f6d3e`): `waveform_service._resolve_effective_per_unit()` gate active.

**What remains inactive:**

- `calculated_channel_service._resolve_input()` gate (Stage 3B-2B — not yet authorized).
- `phasor_analysis_service._fetch_role_candidate()` gate (Stage 3B-2C — not yet authorized).
- `compliance_readiness_service` gate.
- Stage 3B-3 (frontend calibration limitation display): committed as `81e7fb0`.
- BEN5K voltage correction (√2/16 or other factor — requires calibration evidence + approval).
- BEN5K current correction (H1/H2 unresolved pending oracle evidence).

**Test results:** 73/73 `test_physical_calibration.py` pass. Full backend suite: exit code 0.
No existing tests modified.

## BEN5K physical-channel mapping correction — local verification (2026-11-10)

[FACT] Owner authorized the bounded mapping correction after accepting the
calibration investigation. The legacy BEN5K normalizer now uses the existing
classifier's `physical_word_index` in `BenSampleSlot`, rather than its logical
descriptor index. No shared scaling/model, units, nominal detection,
Primary/Secondary authority or PU rules change; **√2/16 calibration remains
unapproved and unimplemented**. This does not certify BEN5K absolute values.

[FACT] New tests first reproduced 41 failures/28 passes, then passed 69/69
after correction. Independent binary-column goldens cover all 62 active
channels and 497,583 samples, including the 14 Permas and 21 GPTH shifted
channels, through normalized records, provider/import/API, cursors, peaks and
calculated consumers. Two new real-browser plotted-value tests also pass.
Expanded browser and full backend verification are in progress; final counts
will be recorded in [the correction report](BEN5K_PHYSICAL_MAPPING_CORRECTION.md).

[FACT] The owner event folder's `SOE PMJY.pdf` independently identifies the
recorded PLTG1/PLTG2/PGPS1/KTBR2 bay names as 275 kV, alongside separate 132 kV
bays. This supports the 275 kV network context without waveform fitting;
recorder wiring, calibration and sample-side authority remain separate and
unverified. No automatic nominal or side is assigned from this assessment.

[READY FOR REVIEW] [Exact-event COMTRADE parity specification](BEN5K_EXACT_EVENT_COMTRADE_PARITY_SPEC.md)
prepared; exact October exports remain required. Original audit/calibration
evidence and pre-existing PULU edits are preserved. No commit/push/merge/deploy
or Slice 6D work; await owner review.

## PU-001B + PU-002A — PULU Auto-Reference Root-Cause Correction complete; pushed to origin (2026-11-10)

[FACT] PULU "Unverified reference" root-cause correction applied and pushed. Branch `feature/vlt-ref-001-voltage-reference-safety` pushed to origin. HEAD: `24633ba`. NOT merged to main, NOT deployed. No Slice 6D work undertaken.

Five bugs identified and corrected:

**Bug 1 — WRP dimension false "support" (`voltage_hypothesis.py` line 503)**
Root cause: `_evaluate_lg_hypothesis()` granted `wrp_result="support", wrp_weight=1.0` whenever a hypothesis's implied VT ratio fell in 100–5000 range AND secondary_ratio matched a typical protection VT secondary (63.5/110/115/120 V). With PULU's `secondary_ratio=0.110 kV = 110 V`, BOTH Convention A (ratio ≈1443:1) and Convention B (ratio ≈2500:1) satisfied this check → both `is_supported=True` → `selected="ambiguous"` → `needs_review` for ALL PULU voltage groups, despite SNM unambiguously selecting A (275 kV matched; 476.3 kV not). Fix: change `wrp_result="support"` to `wrp_result="neutral"` (weight=0). WRP now only opposes implausible ratios (sec_v>500), never positively supports.

**Bug 2 — Geometry parser fails for `_HV`/`_LV` qualifier names (`voltage_reference.py`)**
Root cause: `_ends_with_v_token` only checked FINAL suffix. `"SGT1 VR_HV"` ends in `_HV`, not `VR` → returned None → `channel_reference=None` → `sufficient_for_auto_nominal=False`. Fix: added `_WINDING_QUALIFIER_RE` to strip recognised winding-side qualifiers (`_HV`, `_LV`, etc.) before phase-token checks. Word-boundary safeguard preserved: `"FAVR_HV"` and `"AVR_HV"` still return None.

**Bug 3 — Channel identity grouping fails for `_HV`/`_LV` qualifier names (`channel_engineering_identity.py`)**
Root cause: `_match_name_role("SGT1 VR_HV")` only tried `"HV"` as the final role → not recognised → `has_role=False` → SGT1 HV/LV channels never auto-grouped → no Measurement Group → no auto-base. Fix: added `_WINDING_QUALIFIER_RE` fallback that strips qualifier, retries with SEPARATED-MATCH–only paths (not fused-suffix), and appends qualifier back to context_hint (e.g. `"SGT1_HV"`) so HV and LV form SEPARATE groups.

**Bug 4 — Provenance reads `base_reference_side` from wrong config (`per_unit_provenance_service.py` line 253)**
Root cause: `_provenance_from_group()` unconditionally read `base_reference_side` from `view.current_config`. For Voltage groups, `view.current_config` is None → `base_reference_side="unknown"` → `reference_compatibility="unverified"` → "Unverified reference" warning even when auto_base correctly resolved primary/secondary. Fix: read from `view.voltage_config.base_reference_side` for Voltage channels; `view.current_config.base_reference_side` for Current channels.

**Bug 5 — Structural gap: `needs_review` path never writes `base_reference_side` (`auto_base_service.py`)**
Root cause: The `needs_review` fallback only wrote `base_authority=BASE_AUTHORITY_NEEDS_REVIEW`, never `base_reference_side`. For PS=P groups that reach `needs_review` (e.g. genuinely ambiguous 132 kV SGT1 LV), `base_reference_side` stayed `"unknown"` → after Bug 4 fix, still "unverified". Fix: when `evidence.measurement_side=="primary"` and `evidence.sufficient_for_auto_side`, additionally write `base_reference_side="primary"` in the needs_review path.

Validated resolution outcomes (Step 1 — reproduce):
- KPDN1 VR/VY/VB (275 kV, PS=P): `selected="A"`, `nominal=275.0`, `sufficient_for_auto_nominal=True` → `configured_primary`; reference_compatibility="compatible"
- SGT1 VR_HV/VY_HV/VB_HV (275 kV, PS=P): same → `configured_primary`; reference_compatibility="compatible"
- SGT1 VR_LV/VY_LV/VB_LV (132 kV, PS=P): `selected="ambiguous"`, `needs_review` (genuinely undetermined); `base_reference_side="primary"` written; reference_compatibility="compatible"
- Safety checks: `FAVR_HV`, `AVR_HV` → geometry=None, identity=NO ROLE TOKEN (safeguards preserved)

New regression tests added (Step 5):
- `test_voltage_reference.py`: class `TestWindingQualifierDetection` (8 tests: SGT1 HV/LV L-G, fused-word safeguards, L-L pair with qualifier, independent group detection)
- `test_voltage_hypothesis.py`: class `TestDM11b_PULUWithRealSecondaryRatio` (4 tests: 275 kV with secondary_ratio=0.110 selects A, SGT1 HV qualifier resolves, WRP dimension verified neutral, 132 kV still ambiguous)
- `test_auto_base_evidence.py`: class `TestPULURealFileAutoBaseEvidence` (4 tests: KPDN1 sufficient_for_auto_nominal, SGT1 HV sufficient, SGT1 LV needs_review with primary side known, needs_review never claims nominal configured)

Backend test results: **full suite exit 0** (both runs confirmed). PU-related subset: **220/220 passed** (test_voltage_reference + test_voltage_hypothesis + test_auto_base_evidence + test_slice5d2_auto_base_service + test_auto_base_6b_integration + test_per_unit_voltage_reference_safety). Provenance: **34/34 passed** (test_per_unit_provenance_service + test_per_unit_provenance_api).

Browser test results (final verification pass, 2026-11-10):
- **PULU spec: 6/6 passed** (`pulu-auto-reference.spec.js`): PULU-01 (275 kV auto-resolve end-to-end), PULU-02 (SGT1 HV/LV separate MGs), PULU-03 (minimum-voltage gate needs_review — synthetic primary=1.0 kV, no false badge), PULU-04 (manual 132 kV confirmation from min-voltage state), PULU-05 (real SGT1 LV primary=132.0/secondary=0.110/PS=P — genuine hypothesis ambiguity needs_review, no false badge), PULU-06 (manual 132 kV confirmation from genuine-ambiguity state → effective_base ≈ 76.21 kV).
- **Regression suite: 63/63 passed** (compliance_readiness × 11, event-reconstruction-per-unit × 7, per-unit-reference-safety × 13, per-unit-voltage-reference-safety × 7, voltage-only-pu-display × 25). EXIT=0.

Commits on branch (not yet merged):
- `1c97f7e` — fix(pu): PULU auto-reference root-cause correction — Fixes 1-5 + browser regression tests
- `24633ba` — test(pu): extend PULU browser tests — real SGT1 LV genuine-ambiguity cases (PULU-05/PULU-06)

[PENDING] Owner review and merge to main. GitHub CI status to be confirmed by owner (gh CLI not authenticated in current session). Do NOT merge to main, deploy DEV/PROD, or begin Slice 6D.

---

## PU-001B + PU-002A — Slice 6C + 6C.1 complete; awaiting owner review (2026-11-09)

[FACT] Owner has approved DEC-212 (Voltage-only automatic PU; Current stays in A/kA; Current
normalization via Calculated Channels). Recorded in DECISIONS.md and
[PU_001B_PU_002A_DESIGN.md](PU_001B_PU_002A_DESIGN.md).

[FACT] PU-001 numerical fix applied locally (not yet pushed/deployed): Convention A/B
disambiguation added to `auto_base_evidence.py` Step 3b and Step 4. PULU case: 275.00 kV
correctly identified (was 476.31 kV). Frontend: "Nominal Voltage:" label + `.toFixed(2)`.
68/68 `test_auto_base_evidence.py` + full backend suite (exit 0) pass.

[FACT] PU-001B multi-hypothesis resolver prototype: `backend/app/domain/voltage_hypothesis.py` +
49 decision-matrix tests (`test_voltage_hypothesis.py`). NOT yet wired into live import lifecycle.
Key finding: 132.0 kV on L-G channels is genuinely ambiguous (matches both IEC 132 kV and
ANSI 230 kV via ×√3). The resolver returns `ambiguous` without a name token; `suitable_for_auto`
requires `group_name` corroboration for 132 kV systems.

[FACT] Slice 6A complete: `backend/app/domain/waveform_evidence.py` + 69-test suite
(`test_waveform_evidence.py`). Pure-domain waveform evidence extractor using sliding one-cycle RMS
(cumsum, vectorised). NOT connected to live import lifecycle.

[FACT] Slice 6B complete (2026-11-09): Multi-hypothesis resolver wired into live automatic PU
configuration. All work remains local — NOT committed, pushed, deployed, or merged.
Key changes:
- `waveform_evidence.py`: renamed verdict "inconsistent" → "magnitude_disagreement"; added
  `notable_magnitude_gap` bool field (factual observation, NOT authority verdict). A stable
  0.577 pu waveform is electrically possible — it must not reject a hypothesis.
- `voltage_hypothesis.py`: removed waveform tie-breaking block entirely. Waveform corroboration
  is annotation only — it does NOT change `selected` from "ambiguous" to "A"/"B".
- `auto_base_evidence.py` Step 3b: replaced per-channel Convention A/B heuristic with call to
  `evaluate_voltage_hypotheses()` via local import (avoids circular dep). Added `group_name` and
  `waveform_evidence` parameters. Added `hypothesis_resolution` field to `VoltageGroupEvidence`.
  Added `REASON_HYPOTHESIS_AMBIGUOUS` constant. 132.0 kV on L-G without group name → ambiguous,
  `needs_review`. With `group_name="132KV"` → resolves to Hypothesis A.
- `auto_base_service.py`: passes `group_name=group.display_name` to `resolve_voltage_group_evidence()`
  (bug fix: domain model uses `display_name`, not `name` — `getattr(group, "name", None)` always
  returned `None`); added optional `waveform_provider` parameter (annotation only — waveform
  magnitude_disagreement does NOT downgrade authority; a voltage sag/fault in a valid recording
  must not block auto config).
- Tests: 186 baseline tests updated (2 existing tests updated for new 132 kV ambiguous behavior);
  20 new acceptance tests in `test_auto_base_6b_integration.py`.
  Total: 217/217 core + service tests pass.

Authority policy (Slice 6B, immutable until further authorization):
- Only independent metadata contradictions block automatic authority.
- Waveform magnitude_disagreement is diagnostic provenance only.
- A waveform magnitude_disagreement does NOT downgrade BASE_AUTHORITY_AUTO to NEEDS_REVIEW.

[FACT] Slice 6C complete (2026-11-09): Voltage-only ENG/PU display (DEC-212) implemented in
frontend. All work remains local — NOT committed, pushed, deployed, or merged.
Key changes:
- `frontend/index.html`: 6 changes applied
  1. Waveform toolbar: `aria-label="Unit Mode"` → `aria-label="Voltage Display"`
  2. ER toolbar: same `aria-label` change
  3. `wwErChannelUnitDisplay()`: DEC-212 guard — `kind==="analog"` Current channels always
     return `state:"engineering"` regardless of toggle position (uses `wwErState.channelsBySource`
     lookup; guard does NOT apply to `kind==="calculated"` for Slice 6D)
  4. `wwFetchChannelRange()`: `unitMode: channelEntry.engineeringType === "Current" ? "engineering" : ww.unitMode`
  5. MG modal Current Groups section: added DEC-212 note ("Current channels always display in
     A/kA. Per-unit normalisation for current is configured through Calculated Channels.")
  6. Voltage drawer field: "Nominal voltage (line-to-line)" → "Nominal Voltage (kV, Line-to-Line)"
- `backend/tests/test_frontend_event_reconstruction.py`: aria-label assertion updated (`"Unit Mode"` → `"Voltage Display"`)
- `backend/tests/test_frontend_per_unit_mode.py`: unitMode assertion updated for DEC-212 conditional
- `backend/tests/test_frontend_shared_renderer_helpers.py`: unitMode assertion updated for DEC-212 conditional
- `browser-tests/event-reconstruction-per-unit.spec.js`: 5 existing test assertions updated to
  reflect DEC-212 behavior (toggle aria-label, panel titles, IA values, combined axes, "no PU basis" test)
- `browser-tests/voltage-only-pu-display.spec.js`: 15 new Slice 6C regression tests (VD-01 … VD-15)
  VD-09 navigates Per-Unit Settings → "Manage Measurement Groups" sub-dialog
  (`#wwOpenMeasurementGroupsFromSettingsBtn` → `#measurementGroupsOverlay`) before asserting
  the DEC-212 note in `#measurementGroupsBody`.

[FACT] Slice 6C.1 complete (2026-11-09): DEC-212 corrective pass on top of Slice 6C. All work
remains local — NOT committed, pushed, deployed, or merged. Key changes to `frontend/index.html`:
  7. `wwMgGroupToEditState`: added `hasLegacyConfig` bool (`true` when `cfg.method === "equipment_rating" ||
     cfg.method === "manual"`). Standard Current groups no longer offer PU controls.
  8. `wwRenderMgCurrentDrawerHtml` rewrite: standard path renders DEC-212 informational note (no
     base/method controls); legacy path renders `#wwMgLegacyCurrentSection` with `#wwMgLegacyBadge`
     ("Historical") and existing controls.
  9. `wwSaveMgDrawer`: early return for standard (non-legacy) Current groups — no backend call.
  10. `wwCreateCalloutFromClick`: stores `engineeringType: channel.engineeringType` in annotation data
      for reliable unit detection even when channel is later hidden.
  11. `wwCreatePeakFromClick`: `unit_mode: (!isCalculated && channel.engineeringType === "Current") ?
      "engineering" : ww.unitMode` + stores `engineeringType`. Guard excludes calculated channels (Slice 6D).
  12. `wwResolveCalloutAnchorMove`: uses `annotation.data?.engineeringType` as primary lookup (falls
      back to `ww.displayed` for pre-6C.1 annotations without stored `engineeringType`).
  13. `wwRecalculatePeakAnnotationsForSource`: partitions annotations into `dec212CurrentItems` and
      `dec212OtherItems` and routes each to separate `processPeakBatch` calls.
  - Smart quote fix: 98 U+2018/U+2019 characters introduced by Edit tool replaced with ASCII `'`;
    one `group\'s` apostrophe fixed (pre-existing line broken by global replacement).
Test changes in Slice 6C.1:
  - `per-unit-reference-safety.spec.js`: migrated `editGroup()` calls to direct `/current-config` API
    (Slice 6C.1 removed the Current config from standard MG UI). Added 5 tests: standard Current
    drawer shows no PU controls; legacy Current drawer shows "Historical" badge; hidden-channel
    callout/peak use engineering; legacy annotation fallback via `ww.displayed`; calculated Current
    peak follows `ww.unitMode` (not engineering guard) pending Slice 6D.
    Tests 42+43: `expect.poll()` for async annotation unit refresh (`wwRefreshWaveformDisplayBasis`
    clears `unit=""` synchronously before async backend request; poll waits for completion).
  - `voltage-only-pu-display.spec.js`: added VD-16 (Current group edit drawer has no Nominal Voltage
    PU config field) and VD-17 (mixed Voltage PU + Current ENG cursors from same source batch correctly).

Integration audit complete (2026-11-09/10):
- 5-spec 61-test browser suite: **61/61 pass, EXIT=0**
  (calculated-channel-preview, compliance_readiness, event-reconstruction-per-unit,
   per-unit-reference-safety, voltage-only-pu-display)
- Backend `test_frontend_per_unit_mode.py`: 1 additional test updated (`test_cursor_peak_and_annotation_anchor_requests_all_carry_unit_mode`) — Slice 6C DEC-212 cursor partitioning uses `batchUnitMode` (not `ww.unitMode` directly) for non-calculated path; `>= 2` → `>= 1` + `batchUnitMode in body`; full-source `>= 6` → `>= 3` + DEC-212 conditional `>= 3`
- Backend full suite: **exit 0 confirmed**
- No recordings, no temp artifacts staged

[PENDING] Local commit creation; then owner review of Slices 6A–6C + 6C.1. Do not proceed to Slice 6D without authorization.

## Automatic PU release — deployed to DEV (2026-11-09)

[FACT] Commit `7d4c26371d96661f51b250dabce44501f8cbe5ed` on `feature/vlt-ref-001-voltage-reference-safety`
deployed to `https://dev.powerwave.oruxa.uk` / `https://api.dev.powerwave.oruxa.uk` via GitHub Actions
run #42539322148. SHA confirmed by `/health` endpoint. Browser tests (auto-pu-import 7/7,
per-unit-voltage-reference-safety 7/7) pass against same codebase. DEV API smoke: Primary COMTRADE
auto-resolves 2 voltage groups to `pu_status=configured`; No-PS COMTRADE correctly returns
`base_required`. Awaiting owner UAT — see SLICE_5D3_FINAL_REPORT.md §9. `main` and PROD unchanged.
Rollback: `e6d77345cb5f244d2205741dcbe4de1aaf297576`.

## Automatic PU Slices 5A + 5B + 5C-1 + 5C-2 + 5D-1 + 5D-2 — Evidence resolver, authority, gate integration, Primary/Secondary reference model, PS resolver, Auto-base service (2026-11-08, deployed 2026-11-09)

[FACT] Slice 5A: new pure-domain engineering evidence resolver (`backend/app/domain/auto_base_evidence.py`).
Accepts `ChannelAutoMetadata` per channel; returns `VoltageGroupEvidence` / `CurrentGroupEvidence` with
primary nominal candidates (name token, VT winding L-L/L-G), secondary measured voltage (kept separate
per C1), CT winding ratings (retained but excluded from Ibase per C5 / DEC-050 §11), and `sufficient_for_auto_*`
flags. No I/O, no registry, no configuration mutations.

[FACT] Slice 5B: new pure-domain `BaseAuthorityState` vocabulary (`backend/app/domain/base_authority.py`).
Five states: `legacy_manual` (backward-compatible default), `manual`, `auto_resolved`, `needs_review`,
`unavailable`. Predicates: `is_base_eligible_for_pu`, `is_engineer_approved`, `is_auto_resolved`,
`is_base_invalidated`, `should_invalidate_on_contradiction`. New `base_authority` field added to
`VoltageBaseConfiguration` and `CurrentBaseConfiguration` both defaulting to `"legacy_manual"` —
existing configurations are unaffected. 59 Slice 5A tests + 92 Slice 5B tests (87 original + 5 updated
for Slice 5C-1 behavioral corrections).

[FACT] Slice 5C-1: authority gate wired into live PU resolvers. Key behaviors:
- `needs_review` / `unavailable` authority → `base_required("base_invalidated")` regardless of group
  lifecycle status. A confirmed/manual group whose base is invalidated must not bypass the gate.
- `legacy_manual` / `manual` / `auto_resolved` authority → eligible for PU, unchanged from prior behavior.
- `auto_resolved` authority BYPASSES the group-status gate (a suggested group with valid auto_resolved
  evidence resolves to CONFIGURED without needing confirmed/manual lifecycle status).
- `legacy_manual` / `manual` authority still requires the group-status gate (confirmed/manual lifecycle).
- Service layer: `update_voltage_configuration()` derives `base_authority` internally — an accepted
  `nominal_voltage_ll_kv` atomically sets `base_authority="manual"` regardless of prior state; a
  reference-only call (nominal=None) leaves authority unchanged. `base_authority` is NOT a parameter
  of this function — injection of `auto_resolved` by callers is structurally impossible.
  `set_current_base_*()` explicitly set `base_authority="manual"` at every path.
  Reference-only operations (set_manual_voltage_reference, return_voltage_reference_to_auto) do NOT
  touch `base_authority`.
- `VoltageGroupConfigRegistry.update_fields()` now accepts `base_authority` parameter.
- `calculated_current_per_unit.py:108` inline tuple `("confirmed", "manual")` replaced with
  `AUTHORITATIVE_GROUP_STATUSES` from domain module.
- `compliance_series.py` and `per_unit_provenance_service.py` both have `"base_invalidated"` reason
  handling.

[FACT] Hardening (2026-11-08, same session): `update_voltage_configuration()` parameter `base_authority`
removed; authority derived internally. Test file `test_slice5c1_authority_gate.py` expanded from 39 to 54
tests (+15 hardening scenarios: auto_resolved→manual, unavailable→manual, needs_review→manual, unchanged
nominal as confirmation, reference-only preserves authority for both auto_resolved and unavailable,
rejected update atomicity, injection via kwargs raises TypeError, legacy→manual, concurrent registry edits).

[FACT] Numerical correction: 76.2 × √3 = 131.9822715..., not 131.952 (prose approximation error in
earlier session summary). All test assertions use `76.2 * SQRT_3` dynamically and are correct.

[FACT] Slice 5C-1 closure correction (2026-11-08, Slice 5C-2 session): the `auto_resolved` bypass
of the group-status gate was incorrectly applied to ALL group statuses including `needs_review`.
Fixed: bypass only applies when `group.status == STATUS_SUGGESTED`. `needs_review` groups have
conflicting identity evidence and must not become PU-authoritative even with `auto_resolved` base.
Both `voltage_group_config.py` and `current_group_config.py` updated identically. 2 new tests added
to `test_base_authority_domain.py` (now 94 tests). Complete authority gate matrix verified:
  suggested + auto_resolved → CONFIGURED (bypass) ✓
  needs_review + auto_resolved → BLOCKED (identity conflict) ✓
  confirmed + auto_resolved → CONFIGURED ✓
  confirmed + unavailable → BLOCKED (base_invalidated) ✓
  manual + manual → CONFIGURED (existing behavior) ✓
  confirmed + legacy_manual → CONFIGURED (existing behavior) ✓

[FACT] Slice 5C-2: Primary/Secondary voltage reference model (2026-11-08, local only).
New pure-domain module `backend/app/domain/voltage_primary_secondary.py`. Key additions:
- `VtRatio` dataclass: (primary_winding_v, secondary_winding_v, winding_ref: "phase"|"ll").
- `vt_primary_ll_v()` / `vt_secondary_ll_v()`: derive L-L equivalents from VT ratio (phase × √3).
- `VoltageReferenceSideResolution`: (status, denominator_v, denominator_kv, measurement_side,
  representation, nominal_primary_ll_kv, secondary_equivalent_ll_v, derivation, reason).
- `resolve_ps_voltage_denominator()`: pure function computing denominator for Primary/Secondary/Unknown side.
- `resolve_ps_voltage_denominator_from_vt_ratio()`: same, taking a VtRatio instead of secondary V.
- `VoltageBaseConfiguration` gains `secondary_voltage_ll_v: float | None = None` field (additive,
  backward-compatible). The live resolver (`resolve_voltage_base_for_group`) continues to use
  `nominal_voltage_ll_kv` (primary path) — connecting secondary support is Slice 5D.
Numerical cases verified (spec §4):
  A: 132 kV L-L primary → 132 kV denominator
  B: 132 kV L-G primary → 132/√3 = 76.210... kV denominator
  C: 132 kV primary, 110 V secondary, L-L → 110 V denominator
  D: 132 kV primary, 110 V secondary, L-G → 110/√3 = 63.508... V denominator
  E: 76,200/63.5 V phase-winding VT → primary 76200×√3 = 131,982.277... V (≠ 132,000);
     secondary 63.5×√3 = 109.985... V (≠ 110 V) — explicit non-rounding preservation
  F: unknown side → PS_STATUS_UNVERIFIED, never silently promoted
Current compatibility: 100 MVA / 132 kV → Ibase_primary = 0.4373865676 kA;
  secondary (CT 1200/1) → 437.3865676/1200 = 0.36448... A — verified.
59 new Slice 5C-2 tests.

[FACT] Slice 5D-1: Primary/Secondary PU resolver integration (2026-11-08, local only).
`resolve_voltage_base_for_group()` now selects the correct denominator based on `base_reference_side`:
- Strict secondary gate: `base_reference_side == "secondary"` requires a valid
  `secondary_voltage_ll_v`. Without it, returns `base_required("secondary_equivalent_not_configured")`.
  This is the SAFE rule — the alternative (fallback to primary nominal) was confirmed to produce
  incorrect PU for actual secondary-scale recordings: `apply_voltage_reference()` classifies
  secondary/secondary as "compatible" and passes PU with the wrong denominator (e.g. 63.5 V /
  132 kV = 0.00048 pu). The strict gate is the invariant from spec §2: "a missing valid secondary
  denominator must not silently fall back to the primary nominal-system denominator."
- When secondary path activates (both conditions met): uses `secondary_voltage_ll_v` as denominator
  base; divided by √3 for LG representation; direct for LL. Primary nominal not required.
- `base_reference_side == "primary"` or `"unknown"` (default) → unchanged primary path using
  `nominal_voltage_ll_kv`. All existing configurations are unaffected — backward compat.
- Authority gates (Slice 5C-1) remain active before the secondary path check.
- Group-status gate remains active; `suggested+auto_resolved` bypass applies to secondary path too.
Stale secondary clearing: `update_voltage_configuration()` and `set_voltage_base()` clear
`secondary_voltage_ll_v` when `nominal_voltage_ll_kv` changes without an explicit secondary value.
Reference-only changes do not touch `secondary_voltage_ll_v`.
COMTRADE PS semantics (authoritative, IEEE C37.111 / IEC 60255-24):
`PS` is the engineering-value scale identifier for `a × raw + b`:
  PS=P → scaled values are Primary-referred quantities.
  PS=S → scaled values are Secondary-referred quantities.
PS has no relation to physical VT/CT wiring. A relay connecting to VT secondary terminals
may export Primary-referred values (PS=P) after applying the VT ratio internally. `measurement_side`
is determined by the scaled value representation, not by physical acquisition side.

VLT-REF-001 `recording()` fix (PS Semantics Correction, 2026-11-08):
The helper previously changed only the pors (PS) field, leaving `a` unchanged — producing a
malformed COMTRADE (kV-scale values labeled as Secondary). Now when `marker="S"`, `a` is also
rescaled by `secondary/primary` for a genuinely Secondary-referred file:
  N275_VR: a_secondary = 158.77 × (1.0/275.0) = 0.577345 kV (Secondary L-G at nominal)
  E275_VRY: a_secondary = 275.0 × (1.0/275.0) = 1.0 kV (Secondary LL at nominal)
  VT secondary circuit L-L = secondary=1.0 kV = 1000 V → `secondary_voltage_ll_v=1000.0 V`.
`setup_voltage_base(base_side="secondary")` provides `secondary_voltage_ll_v=1000.0`.
Parametrize case `("S","secondary","compatible",True)` is now valid: consistent secondary fixture
with matching secondary base → compatible, configured. PU = secondary_value / secondary_denom.
`test_voltage_reference_side_change_takes_effect_immediately` and
`test_voltage_group_path_takes_precedence_over_source_default` both restored to `"secondary"` base
with `secondary_voltage_ll_v=1000.0` and `reference_compatibility="compatible"`.
One test corrected in `test_slice5d1_ps_integration.py`:
  `test_vlt_ref_001_compat_secondary_with_equivalent_configured` → replaced with
  `test_vlt_ref_001_compat_secondary_realistic_vt_equivalent` (132 kV/110 V LL-referred VT;
  denominator = 110 V; not 132,000 V).
API layer: `secondary_voltage_ll_v` added to `VoltageGroupConfigUpdateRequest` and
`VoltageGroupConfigOut` schemas; view builder and PUT endpoint updated to pass it through.
Files changed: `voltage_group_config.py` (strict gate), `voltage_group_config_registry.py`
(update_fields: update_secondary flag + secondary_voltage_ll_v param),
`voltage_group_config_service.py` (sentinel + stale-clear + validation),
`schemas/measurement_group.py` (Out + Request schemas), `api/v1/measurement_groups.py`
(view builder + endpoint), `services/measurement_group_view_service.py` (view dataclass + builder).
57 Slice 5D-1 tests (49 original + 8 Final Safety Verification scenarios).

[VALIDATION] Slice 5A: 59/59. Slice 5B+5C-1: 94/94. Slice 5C-1 gate: 53/53 (was 54; 1 scope-guard
test removed — module now exists). Slice 5C-2: 59/59. Slice 5C-1 service: 19/19. Slice 5D-1+Safety: 57/57.
Slice 5D-2: 10/10. VLT-REF-001: 33/33. Combined targeted (Slice 5D-2 session): 219/219.
Regression fix (auto-base wiring): 8 tests fixed across test_base_authority_domain.py /
test_compliance_readiness_api.py / test_compliance_trace_api.py / test_measurement_group_lifecycle_api.py —
all 8 caused by auto_base_service now running during COMTRADE upload; fixed by updating test expectations
to reflect new auto-resolved state. Combined targeted post-fix: 227/227.
Full backend suite (post-PS-correction pre-5D-2): exit 0 (bh3yfqgw3). Full suite post-5D-2 + regression fixes: exit 0 (b96i4qidf). No push, no merge.

[FACT] Slice 5D-2: Automatic Per-Unit base configuration after COMTRADE/BEN import (2026-11-08, local only).
New service: `backend/app/services/auto_base_service.py` — `configure_auto_bases_for_source()`.
Called from `prepare_workspace_source()` (new optional parameter `voltage_config_registry`).
Wired into both upload paths: `upload_comtrade_source()` and `post_convert_preparation_source()`.

Key behaviors:
- For each voltage group created by `generate_suggested_groups_for_source()`, runs
  `resolve_voltage_group_evidence()` on the group's channel descriptors.
- Primary path (PS=P declared + sufficient_for_auto_nominal): sets `nominal_voltage_ll_kv`,
  `base_reference_side="primary"`, `base_authority="auto_resolved"` directly via registry
  (bypassing `update_voltage_configuration()`'s manual-only gate, as anticipated by its docstring).
- Secondary path (PS=S declared + `sufficient_for_auto_side` + `secondary_measured` available):
  sets `secondary_voltage_ll_v = secondary_measured.value_kv × 1000` (V), `base_reference_side="secondary"`,
  `base_authority="auto_resolved"`. C1: secondary value → `secondary_voltage_ll_v`, not `nominal_voltage_ll_kv`.
  REASON_SECONDARY_REQUIRES_REDESIGN in `auto_base_evidence.py` is now obsolete for this service (Slice 5D-1
  resolved the redesign). Service handles secondary without modifying `auto_base_evidence.py`.
- Insufficient evidence: sets `base_authority="needs_review"`.
- Current groups: skipped entirely (DEC-050 §11 / C5 — no Ibase from COMTRADE descriptors).
- Never overwrites manual/legacy_manual authority (C4).
- Never raises; idempotent.
VLT-REF-001 `recording()` fix (Slice 5D-2 §1): `b` field also rescaled by `secondary/primary`
when `marker="S"`. All fixture channels have `b=0.0` making this a no-op for the fixture, but
required for general COMTRADE correctness.
Scope guard in `test_slice5c1_authority_gate.py` updated: `test_no_auto_base_service_exists`
removed (now Slice 5D-2 delivers the module).
WorkspaceSourcePreparationResult gains `auto_bases_configured` and `auto_bases_error` fields.
10 new Slice 5D-2 tests in `test_slice5d2_auto_base_service.py`.

[BOUNDARY] Automatic PU import activation: `auto_base_service.py` now EXISTS and is wired into
the upload lifecycle. The service configures `base_authority="auto_resolved"` for voltage groups
with sufficient COMTRADE PS evidence, bypassing the group-status gate for STATUS_SUGGESTED groups
(as designed in Slice 5C-1). Automatic deployment is still NOT authorized. No push, no merge.
The service is local only. Owner review required before PR creation.

[FACT] Slice 5D-3: Automatic Per-Unit Display and User Workflow — full delivery (2026-11-08, local only).
§1 Acceptance checks: reviewed all 3 regression test files from Slice 5D-2; changes confirmed valid.
Two additional focused tests added:
- `test_deleting_workspace_removes_all_voltage_configs_including_auto_resolved` (lifecycle file):
  verifies `list_for_workspace("ws-1") == []` after DELETE /workspaces/ws-1 — guards against
  count→existence gap left by previous test refactor.
- `test_no_phantom_configs_after_upload` (5D-2 integration file): verifies every config in the
  voltage_config_registry after upload corresponds to a known voltage group (no phantom entries,
  no configs for current groups).

§2 Frontend auto-switch to PU mode: implemented in `frontend/index.html`.
- `submitSourceUpload()` captures `isFirstRecording = (latestSourcesCount === 0)` before upload.
- After modal close, fires `void wwCheckAndApplyAutoImportPuMode(sourceId, isFirstRecording)`.
- `wwCheckAndApplyAutoImportPuMode()` fetches measurement groups, counts configured voltage
  groups (`pu_status == "configured"`), shows banner, and auto-switches:
  `if (isFirstRecording && ww.unitMode === "engineering" && configuredVoltageGroups > 0)`
  → calls `wwApplyUnitMode("per_unit")`.
- BEN upload: PS unknown → needs_review → pu_status="base_required" → no trigger (AT-5).

§5 Compact non-blocking status banner: `<div id="wwImportPuStatusBanner" ...>` added between
search row and table wrap. CSS classes `pu-ready` / `pu-partial`. Functions:
`wwShowImportPuStatus(summary)`, `wwClearImportPuStatus()`.
Banner clears on workspace reset (`resetToNewWorkspace`) and source deletion.

§10 Backend acceptance tests AT-1 through AT-10: 18 new tests in
`backend/tests/test_slice5d3_auto_pu_display.py`, all 18 passing.
AT-1: Primary COMTRADE → pu_status="configured", nominal>0, base_reference_side="primary".
AT-2: Secondary COMTRADE (PS=S, secondary_ratio=0.0635 kV) → base_reference_side="secondary",
  secondary_voltage_ll_v set and <1000 V, pu_status="configured".
AT-3: Current groups never auto-configured; voltage+current coexist correctly.
AT-4: No PS markers → no auto_resolved configs, pu_status!="configured" for all voltage groups.
AT-5: BEN upload → pu_status!="configured" for voltage groups, no auto_resolved in registry.
AT-6: Manual base survives second upload of same content (C4).
AT-7: Second identical upload → config count non-decreasing, source A configs intact.
AT-8: Upload source B doesn't change source A's configs.
AT-9: Mixed P/S groups in one upload → both "primary" and "secondary" appear in base_reference_side.
AT-10: Inject BASE_AUTHORITY_UNAVAILABLE → pu_status="base_required", doesn't propagate to other groups.
AT-11 through AT-15 (backend): 5 additional tests in `test_slice5d3_auto_pu_display.py` —
AT-12 (calculated channel in auto-resolved group serves PU; Abs values match Abs of source PU) and
AT-15 (numerical PU equivalence: primary L-G = eng/LL×√3, primary L-L = eng/LL, secondary L-G uses secondary_ll_v).
AT-11/AT-13/AT-14 (Playwright browser):
- `browser-tests/auto-pu-import.spec.js` — 7 tests, all pass:
  - AT-11: cursor positions preserved and values update correctly on ENG↔PU switch after auto-switch.
    Uses 275 kV fixture (PEAK_KV ≈ 224.7 kV, PU ≈ √2). `expect.poll` on cursor cell; time invariant verified.
  - AT-13 ×2: channels with no resolved base (PS="") stay in ENG unit even when global mode is PU;
    banner reflects configured count correctly after first import.
  - AT-14 ×4: second import preserves ENG mode; source deletion clears banner; workspace reset clears
    banner and latestSourcesCount; first import into new workspace triggers auto-switch again;
    third import also preserves ENG when user chose ENG on second.
§6–§9: verified as covered by existing infrastructure (banner links to PU Settings modal; existing
  per-unit browser specs cover numerical correctness; fire-and-forget design means no repeated requests).

[BOUNDARY] Slice 5D-3 fully implemented and verified locally (2026-11-08).
AT-1 through AT-15 (23 backend + 7 browser = 30 total). No push, no merge, no deployment.

## VLT-REF-001 — Voltage PU reference-side safety (2026-11-07, local only)

[DECISION] Owner authorized DEC-211: extend LIM-001/DEC-210 reference-side safety
architecture to Voltage PU channels. Branch: `feature/vlt-ref-001-voltage-reference-safety`
at `054575f`. Not pushed to origin; awaiting owner review.

[FACT] Defect confirmed before implementation: Secondary-referred Voltage channels
normalized against a Primary voltage base produced 0.000833 pu (×1200 error = VT ratio)
with `reference_compatibility: null`. Root cause: `apply_source_reference()` returned
unchanged for `engineering_type != "Current"`. No Voltage analogue of `apply_current_reference()`
existed.

[FACT] New `apply_voltage_reference()` classifier and extended `apply_source_reference()`
gate. New `base_reference_side` field on `VoltageBaseConfiguration` (Voltage Measurement Group
path) and `voltage_base_reference_side` on `PerUnitBaseProfile` (Source Default path), both
defaulting to `"unknown"` for backward compatibility. Full wire path through waveform service,
provenance service, view service, API schemas and endpoints.

[FACT] Policy (DEC-211): Primary/Secondary mismatch → `incompatible`, `base_required`, raw ENG.
Unknown measurement or base → `unverified`, PU allowed. Matching known sides → `compatible`.
Defaults to `"unknown"` → all existing configs become `unverified`, never `incompatible`.

[VALIDATION] Full backend: **11,424 passed / 303 skipped / 0 failed / exit 0** (11,727 collected:
11,694 baseline + 33 new VLT-REF-001 tests). All 33 VLT-REF-001 tests pass explicitly (10.18s).
Browser: new 7-test VLT-REF-001 Voltage safety spec 7/7; LIM-001 Current regression 7/7; PU +
waveform regression batch 45/45 (after 3 test maintenance fixes; see below). Full 92-spec browser
suite: **1,298 passed / 22 pre-existing BEN5K failures / 0 flaky / exit 1 (BEN5K) / VLT-REF-001
net zero regressions**. Run completed 2026-11-08. HEAD `57ec3d1` → amended with final fix commit.

[FINDING — RESOLVED] VLT-REF-001 annotation suffix pattern: any test creating a Voltage Measurement
Group without `base_reference_side` and asserting PU annotation text with a strict end-anchor regex
(`/... pu$/`) fails because VLT-REF-001 appends `· Unverified reference`. Three specs required
1-line test maintenance fix each — add `base_reference_side: "primary"` to voltage-config PUT:
1. `per-unit-display-synchronization.spec.js` (2 tests at lines 478, 519) — fixed in `57ec3d1`.
2. `event-reconstruction-per-unit.spec.js` (1 test at line 473) — fixed in this commit.
All 22 remaining failures are pre-existing BEN5K/timing infrastructure gaps (no owner .ben files
on this machine); none are VLT-REF-001 regressions.

[DEFERRED] Frontend UI selectors for `base_reference_side` (Voltage group) and
`voltage_base_reference_side` (Source Default) — Phase 2. Existing configs default to `"unknown"`
(unverified, not blocked) until the owner sets an explicit side. No push, merge or deployment.
Await owner review.

## PU audit merged - post-merge DEV verified (2026-11-07)

[FACT] The owner merged [PR #7](https://github.com/myza81/oruxa-powerwave/pull/7)
into main at `e6d77345cb5f244d2205741dcbe4de1aaf297576`. Fetched origin/main contains
that exact merge; its tree is identical to reviewed feature HEAD 8f30dc7.
FA-001 384a55f, LIM-001 b6202fc and the reviewed release records remain intact.
Earlier feature-only/main-merge pause notes describe historical task boundaries.

[VALIDATION] [Main CI](https://github.com/myza81/oruxa-powerwave/actions/runs/42355588058) passed both required
jobs: full backend **11,391 passed / 303 skipped / 21 warnings / zero failures**,
400.96 seconds, plus Compose validation. The existing
[automatic DEV workflow](https://github.com/myza81/oruxa-powerwave/actions/runs/42356103360) then succeeded
via workflow_run, using APP_VERSION=e6d77345cb5f244d2205741dcbe4de1aaf297576.
Its literal target/environment is dev. No manual deploy, retry or workflow bypass.

[FACT] Secure post-smoke observation at 2026-11-07T08:50:11.659Z: frontend buildVersion
and backend git_sha both equal the full merge SHA; backend status ok and both
environments development. Authorized TLS chain/hostname validation, including
wrong-hostname rejection, passed with Node system CA trust and no TLS bypass.

[VALIDATION] Fresh focused deployed browser smoke: **35/35 passed in eight files**,
zero failures/skips/flaky cases/global errors/automatic retries. Covers Voltage
Group and Source Default, linked Current, unchanged physical samples, strict
LIM-001 matrix/disclosure, result Manual/rejection/modes/nesting, shared consumers
and Power Calculator/single-/three-phase Power. All 35 synthetic test-owned
workspaces were cleaned after context close; every DELETE returned 204.

[FACT] All 871 application/test hashes match prior complete local acceptance;
no new full local run is claimed. All 2250 protected files are unchanged and
remain untracked. Only CURRENT_STATE and HANDOFF are updated on documentation
branch docs/pu-post-merge-dev-verification, based on this merge. No runtime/test
change, main push/merge or deployment is performed by that result record.
New post-merge evidence: `<local-user-profile-path>\AppData\Local\Temp\oruxa-pu-postmerge-20261107-233ce5c17c8a48c6b3ce4980ecbbff6d`.

[BOUNDARY] Post-merge DEV verification is complete; stop for owner direction.
PROD and CT/VT enhancement work were not started. Existing accepted ephemeral
workspace life, historical Unknown as Unverified, strict cross-authority/Manual
Unknown rejection, shared Secondary identity, CSV/BEN side declaration, separate
CSV discovery-ID and broader load/heap limits remain unchanged. Prior feature
verification/evidence is historical in the
[release record](PU_FINAL_RELEASE_DEV_VERIFICATION_2026-11-07.md); its former
82c8ebb running SHA is superseded by the verified main merge above.

## Per-Unit audit Stage 5B - result-specific manual Current PU (2026-11-04)

[DECISION] The owner separately authorized Stage 5B storage/API/editor work
after Stage 5A. Automatic, Manual and Unassigned are explicit result-owned modes;
Return to Automatic is separate. No CT/VT scaling, input-base mutation, Voltage
override or secondary-reference identity framework is authorized.

[FACT] Immutable SI-ampere configuration uses the existing calculated assignment
lifetime. Complete candidate validation precedes one locked replacement. Rejected
saves preserve the assignment; later inapplicability retains Manual and reports
unavailable without automatic fallback. Known matching sides, measured units,
review state, dependencies and numerical range remain mandatory. Automatic
descendants resolve source leaves rather than inheriting a parent's override.

[FACT] The existing PU modal and Calculated Channels manager expose the editor.
Backend provenance distinguishes manual/automatic/explicit unassignment. Shared
refresh fences update Waveform arrays, row units, legends, cursors and annotations
without moving anchors or refetching unrelated results. Event Reconstruction
uses its own live resolution and unit mode. Physical definition lists/preview
remain in ENG. Tiny usable manual bases reload/display in A when kA loses
subnormal precision. No engineering calculation or physical array is changed.

[VALIDATION] Final full backend: **11,315 passed / 320 skipped / zero failures
or errors**, 21 existing warnings, exit 0, including all 62 new cases. Dedicated
Stage 5B browser: ten passes with zero retries. Final broad browser: **431/431
passed**, zero failures/skips/flaky cases/global errors, exit 0, in 37 explicit
files, retries=0. The owner-approved two-file compact-summary test maintenance
is applied without further production changes. Both complete files also pass
9/9 independently; the affected backend notation guard passes 11/11. See
[PER_UNIT_AUDIT_STAGE_5B.md](PER_UNIT_AUDIT_STAGE_5B.md) for evidence and limits.
Stage 5B acceptance is met locally. The focused local revision includes only its
19 code/test/documentation files; the two maintenance files are distinguished
in the report. All 2,250 protected evidence files remain unchanged.

[DEFERRED] CSV/BEN sample-side UI, shared secondary references, CT/VT scaling and
the separate CSV discovery-id correction remain outside this stage. Modes survive
page reload in the live in-memory workspace, not a server restart. No push,
merge, deployment or final audit; stop for owner review after local verification.

## Per-Unit audit Stage 5A - verified locally (2026-11-03)

[DECISION] Owner approved separate reference-side metadata and automatic
cross-authority Current eligibility (DEC-209). Only proven Primary/Primary
cross-authority cases may qualify; Secondary/Secondary and unknown sides remain
unavailable in 5A. Historical single-group/shared-Source-Default normalization
remains supported. No CT/VT scaling or Voltage-policy change is authorized.

[FACT] Live source-leaf resolution establishes authoritative effective bases,
refuses ambient defaults for unresolved grouped inputs, compares global extrema
with rtol=1e-12/atol=0, and normalizes ENG results once. Metadata/API fields,
existing manual Group/direct Source Default selectors and read-only Current
calculation provenance are implemented locally. Omission preserves a declaration
only within the same manual/direct method; transitions reset it. Equipment-derived
bases remain Primary. Production Power math and physical arrays are unchanged.

[VALIDATION] Baseline: 108 failures / 24 passes in 132 cases, zero errors/skips.
Initial correction: 173 passed. Broader focused selection: 494 passed, zero
failures/errors/skips, three existing warnings. Full backend: **11,253 passed,
320 skipped, zero failures/errors**, 21 existing warnings, exit 0, including all
185 new Stage 5A cases. Relevant browser selection: **392/392 passed** across
32 explicitly selected files, zero failures/errors/skips/flaky cases, exit 0.
Independent Decimal checks: 1,800 comparisons, zero mismatches. All 2,250
protected evidence files retain their file list, hashes, sizes and timestamps.
Stage 5A acceptance is met locally; no push, merge or deployment. See
[PER_UNIT_AUDIT_STAGE_5A.md](PER_UNIT_AUDIT_STAGE_5A.md).

[FACT] Result-specific manual PU storage/API/editor and explicit calculated
unassignment are now implemented by the separately approved Stage 5B above. The two earlier
[reference-side](PER_UNIT_AUDIT_SLICE_5_DESIGN.md) and
[manual-override](PER_UNIT_AUDIT_SLICE_5_MANUAL_OVERRIDE_ASSESSMENT.md)
assessments remain historical context; Stage 5A approval supersedes their initial
metadata pause. CSV/BEN sample side stays Unknown; sample-side declaration
UI, shared secondary references and the separate CSV discovery-id issue remain
deferred.

## Per-Unit audit remediation — Slice 4 (2026-11-03, local)

[FACT] PU-006 and PU-007 are corrected. Shared numerical helpers validate SI
denominators and complete derived Current candidates before publication, avoid
avoidable intermediate overflow, and preserve representable subnormal results.
Booleans are rejected before request-schema numeric coercion on all seven base
fields; integer, float, numeric-string and omission/null semantics remain intact.
Valid bases whose finite measurements cannot normalize report `base_required`,
with engineering fallback and an explanation, rather than false zeros or newly
created configured gaps. Coverage, provenance, raw/calculated conversion and
Compliance use consistent channel bounds. No new API fields/status vocabulary.

[FACT] Slice 1 atomicity, Slice 2 synchronization and Slice 3 measured-unit/
reference eligibility remain intact. Voltage/Current mathematics, group/base
precedence, calculated-channel restrictions, physical samples and Power are
unchanged. Linked Current dependencies remain live and fail closed if their
effective denominator becomes unrepresentable; no cross-registry transaction.

[VALIDATION] Full backend: **11,068 passed, 320 conditional/platform skips, zero
failures/errors**, 21 warnings, exit 0. All 164 new cases, 69 Slice 3 cases and
45 Slice 1 atomicity cases pass. Relevant browser selection: **389/389**, zero
failures/errors/skips/retries, exit 0, including all 26 Slice 2 cases and four
new numerical/editor/ER cases. All 2,250 protected evidence files are unchanged.
No push, merge or deployment. Stop for owner review before Slice 5.

[OPEN] A separate, unchanged CSV post-conversion discovery bug uses the old
preparation id rather than the new canonical source id. Evidence, proposed
bounded correction and impact are recorded for owner review; it is not fixed
in this slice. See [PER_UNIT_AUDIT_SLICE_4.md](PER_UNIT_AUDIT_SLICE_4.md) for the
numerical contract, file list, proof, regression evidence, performance and limits.
[Slice 3](PER_UNIT_AUDIT_SLICE_3.md) retains the separate CSV issue evidence and
its historical implementation record.

## Phase E — Three-Phase Power Calculated Channels — DEPLOYED & UAT PASSED (2026-11-02)

[FACT] Owner UAT PASSED on the earlier DEV `3c5df3a`, 2026-11-02. PR #6
subsequently merged this Power work into main; DEV now runs its merge commit
`d8ade8f` (API/frontend verified 2026-11-04). The six newer local commits are
the separate PU release candidate reviewed above.

[FACT] Three-phase power calculated channels are fully implemented (Phase E-1 through E-3B):
- **Backend** — domain function `evaluate_three_phase_power_channel()`, service validation
  (voltage-reference gate, phase-identity guards DEC-208-D/F–J, source-identity guard
  DEC-208-H), backward-compatible API schema extension (`three_phase_complete_sets` /
  `three_phase_incomplete_sets` on `GET /vi-pairs`).
- **Frontend** — three-phase set picker + locked summary UI (DEC-208-N), voltage-reference
  confirmation block, phase-pairing confirmation checkbox, source-removal invalidation
  (DEC-208-O), incomplete-set notice. One-at-a-time creation model (DEC-208-P).
- **Notation** — P₃ₚₕ / Q₃ₚₕ / |S₃ₚₕ| display labels (DEC-208-Q); canonical stored
  channel names (`P₃ (…)` etc.) are unchanged.

[VALIDATION] 38 browser tests pass; 29 Python static tests pass. CI passed on commit `3c5df3a`.

[DEFERRED] DEC-208-A (IEEE 1459/S_e apparent power), DEC-208-B/P ("Create All Three"
shortcut), DEC-208-E (L1/L2/L3 grammar expansion), L-L voltage support.

[FACT] Power PR #6 is merged. The subsequent PU candidate awaits owner release
approval; its PR/DEV steps have not been performed.

---

## DEV UAT: Time Group UTC header (2026-10-26)

[FACT] Superseded — DEV now runs `d8ade8f` (verified 2026-11-04; see above).
The historical UTC-header UAT DEV SHA was `ba8ff4829a575be048d3870720d49117af7c5df3`.
GPTH UAT exposed a display-only mismatch: the source/sidebar showed raw clock
digits with the user-assigned offset, while the Time Group header silently
converted the effective UTC origin to the configured Asia/Kuala_Lumpur display
zone. A focused local correction makes the compact header explicitly UTC from
the cached canonical source timebase. Grouping, waveform placement, t0, samples
and the rest of the display-zone UI remain unchanged.

[VALIDATION] New header assertions failed **3/3** on the deployed baseline,
each receiving `17 Oct 2026 02:03:14` after UTC selection. After correction,
the relevant four-worker browser selection passed **21/21**, and the final
sidebar/header selection passed **5/5** after one local test-server startup
timeout before test collection. Targeted backend/frontend-contract tests passed
**117**, with three warnings. The correction is local only; it has not been
pushed or deployed.

## Release hardening Slice D (2026-10-25)

[FACT] Compliance now orders rapid alignment writes and rejects stale trace or
old-group responses. Event Reconstruction clears cursor values when coordinates
change and rejects delayed or pre-reset responses. Playback's production clock
is unchanged; controlled frame delivery verifies its rate. Five lifecycle cases
failed on exact `9137afa` and passed after correction. Approved adjacent browser
test readiness/fixture corrections cover Waveform render, Event Reconstruction
reset, Overcurrent gridlines and Related Waveforms empty-state setup; no product
calculation changed.

[FACT] Approved adjacent corrections make test setup wait for authoritative
Distance, Event Reconstruction, Overcurrent, Waveform, relay and Related
Waveforms state. A late Sequence Recording response cannot replace Manual
results. Source removal invalidates staged synchronization reads before they
can request a deleted group's t0. Playback and relay-review calculations are
unchanged; their tests now use deterministic clock input and correct mock order.

[VALIDATION] The held t0 test failed on the baseline and passed **5/5** after
correction. All five affected browser cases passed **25/25** together at four
workers, zero retries. The complete backend suite passed **10,406**, with
**167 skips** and 20 warnings using the owner-PDF setting. The complete browser
suite passed **1,162/1,162**, four workers, zero retries (28.6 min); path-only
diagnostics recorded no HTTP 404 or connection reset.

[HISTORY] Three timeout symptoms from an earlier interrupted browser run remain
unexplained. The owner treated them as known observations and authorized the
successful DEV deployment of `ba8ff48` after the green complete run and VPS
configuration verification. Evidence: [SLICE_D_FINAL_BROWSER_REGRESSIONS.md](SLICE_D_FINAL_BROWSER_REGRESSIONS.md).
The unrelated BEN documentation stash remains.

## Release hardening Slice C (2026-10-24)

This section supersedes the release disposition in the retained Slice B record below.

[FACT] `bf67e3c` rejects obsolete shared context-list, readiness and source-discovery
continuations after source deletion using the existing timing catalogue generation.
Three deterministic baseline failures demonstrate stale publication and subsequent
404 requests; corrected cases pass. The historical Slice B console URL is unavailable.

[FACT] `0b9f295` corrects the local Playwright shared-agent idle pool/server expiry
race. Default five-second paired GET/DELETE probes: 7/40 reset without the policy,
0/40 with it. Only free registered-loopback sockets retire before server expiry;
warm pooling and active request budgets remain. No retries or server timeout change.
This transport mechanism is separate from the application 404 lifecycle defect.

[VALIDATION] Combined targets: **42 passed**, three repeats, four workers, zero
retries. Diagnostics-off timing/lifecycle targets: **25 passed**. Full backend with
owner PDFs: **10,406 passed, 167 skipped, 20 warnings**. Full browser candidate
`0b9f295`: **1,151 passed, 3 failed, 0 skipped**, four workers, zero retries,
38.7 minutes. All original four failure scenarios and all eight new cases passed;
no Node HTTP errors or API resets were captured.

[OPEN / NO-GO] Additional full-run failures: Compliance rapid fine-shift loses one
step during overlapping successful updates; grouped Event Reconstruction cursor A
shows `0.0` instead of `No sample`; playback mid-play speed-switch ratio fails.
The latter two causes remain unconfirmed. Evidence and the unimplemented Compliance
proposal are recorded in the Slice C report. No unrelated corrections were made.

No push, deployment or VPS change. BEN documentation stash is preserved. Approved
session-scoped interpretation, shared timebase, authorization and relay safeguards
are unchanged. Evidence: [SLICE_C_TRANSPORT_LIFECYCLE.md](SLICE_C_TRANSPORT_LIFECYCLE.md).

## Release hardening Slice B (2026-10-24)

[FACT] Focused source/metadata deletion lifecycle, workspace GET cancellation,
failed-delete recovery, browser workspace cleanup and deterministic readiness fixes
are committed locally. GRZ100's stale real-sheet expectation is corrected against
approved catalog/OEM equations; production protection behaviour is unchanged.

[VALIDATION] Backend with owner PDFs: **10,406 passed, 167 conditional/platform
skips, zero failures**. Final complete browser candidate `5915223`: **1,142 passed,
4 failed, zero skips**, four workers, zero retries, 33.5 minutes. Final readiness
targets: **15/15** across three repeats/four workers. Removal diagnostic: **5/5**
across five repeats/four workers; this does not clear the full-run 404.

[OPEN / NO-GO] Full-run upload/navigation/removal still emitted a 404 whose path
was not captured; the test now reports failed method/path/status. Intermittent API
resets affect two cleanup DELETEs and an ordinary engineering-contexts GET in the
final run. Transport cause remains unconfirmed. Slice B closure is incomplete;
another release check requires reproduced causes to be fixed and a clean full
parallel run. No push, deployment, VPS change, retry or timeout increase.

Evidence, skip breakdown, exact failures and next steps:
[SLICE_B_RELEASE_HARDENING.md](SLICE_B_RELEASE_HARDENING.md).

## Release hardening Slice A (2026-10-23)

[FACT] Calculated results now validate all original/transitive inputs against the
requesting page session on every array access. Unknown/incompatible source timing
returns `incompatible_time_base`; another session cannot inherit timing authority.
Definitions remain available, single-source elapsed calculations remain valid,
and compatible restoration re-enables unchanged eager arrays after revalidation.
Live catalogue validity/fingerprints are additive metadata, not authorization.

[FACT] Interpretation changes invalidate dependent Impedance/Sequence results,
Impedance/Distance locus signatures, shared calculated catalogue revisions,
Waveform/preview/related-waveform, Compliance and Event Reconstruction caches. Existing
request generations plus source fingerprints reject obsolete responses before
result/playback-cache writes. Unaffected contexts and reconstruction resolutions
retain caches. Raw bytes, sample arrays, microseconds, manual offsets, global t0,
cursors and approved session-only interpretation semantics are unchanged.

[STATUS] Slice A was committed with the owner's approval despite documented
baseline failures. Slice B subsequently corrected the stale GRZ100 expectation;
current release evidence and remaining browser blockers are in the Slice B section
above. Push, deployment and VPS changes remain excluded.
The owner explicitly approved a focused local commit with known baseline failures
documented, provided Slice A regressions pass. The unrelated BEN documentation stash
is preserved. See
[TIME_REFERENCE_INTERPRETATION.md](TIME_REFERENCE_INTERPRETATION.md) for the corrected
contract and shared dependency model.

[VALIDATION] Final backend timing/alignment plus ALL frontend static guards:
**2,080 passed, 17 POSIX-platform skips**. New backend timing-authority cases:
**16 passed**. Final focused browser run: **15 passed, 0 skipped** (12 Slice A
cases plus GPTH/KTBR in three browser timezones).

[HISTORICAL SLICE A VALIDATION] Backend with owner PDFs: **10,399 passed, 167 skipped,
3 failed**; two structural assertions were corrected and pass in the final
all-static run above. The remaining failure is the unchanged GRZ100 real-PDF
snapshot mismatch, reproduced in the prior audit on untouched `3d16604`.
The full run collected 11 new Slice A cases; the final checks include all 16.
No PDF-availability skips; exact skip reasons are in the design document.

[HISTORICAL SLICE A VALIDATION] Browser run: **691 passed, 11 assertion failures,
11 timeouts, 0 skipped (713 total, four workers, no retries)**. All 12 Slice A
cases and all three GPTH/KTBR cases passed. Each unsuccessful case subsequently
passed serially: **11/11 assertion cases and 11/11 timeout cases**. The parallel
run remains unclean; serial success does not prove every failure pre-existed.
No reproducible Slice A regression remained in that validation. Slice B work and
current results are documented above.

[STATUS] Focused local commit approved by the owner with these limitations
explicitly documented. No push, deployment or VPS change. BEN stash hash remains
`2f39bdfbd7d2f3242825c42a9f9a20c5cb077c5a`.

## Time Reference Interpretation (2026-10-23)

[DECISION] Final owner rules: recording-specific and session-scoped; interpret once,
use the shared effective timebase automatically everywhere. Raw timestamps, precision,
source authority, original record and waveform samples stay immutable. Preserve Raw
Time restores original authority (unknown BEN5K: no canonical UTC, elapsed-only).
No browser/server/database/file persistence and no separate synchronization action.
A reload/new page requires a new selection, even when workspace sources survive.

[FACT] Implemented with page-local metadata projections in WorkspaceRegistry and the
existing UTC resolver / overlap-based Time Groups. UTC-12:00 to UTC+14:00 offsets in
15-minute increments. Shared epoch consumers, table timing, Waveform and Event
Reconstruction consume effective timestamps. Timing revisions invalidate dependent
results/caches. Manual offsets remain independent/applied once; t0 and Cursor A/B
rebase through native source coordinates when groups merge/split. Conflicting t0
origins reject the change atomically rather than silently dropping an origin.

[FACT] Automatic GPTH/KTBR placement and reset passed local API tests using the actual
files: +0.002067 s KTBR relative to GPTH; raw file hashes unchanged. Browser tests
passed in UTC, New York and Kuala Lumpur, including plotted placement, Cursor A/t0,
reset to raw and reload requiring a new selection.

[VALIDATION] Full backend: 10,236 passed, 321 skipped; final affected backend/static
checks: 87 passed. Full parallel browser run: 1,115 passed, 10 assertion failures
and 2 timeouts (1,127 total). All 12 unsuccessful cases subsequently passed serially.
An overlapping trace-add race exposed by request timing was corrected using existing
stable trace identity; the unchanged six-test presentation suite passed afterward.
Final browser run: both timeout cases plus the three timezone-specific GPTH/KTBR
alignment/reset/reload cases passed (5/5). The original parallel run was not clean.
No push or DEV deployment in this implementation task. BEN documentation stash intact.

Design/API/lifecycle/UAT: [TIME_REFERENCE_INTERPRETATION.md](TIME_REFERENCE_INTERPRETATION.md).

**BEN5K unknown-timezone handling (2026-10-22):** implemented locally on main
from baseline `3d16604`; pending push/deployment. BEN5K preserves recorder
clock digits with explicit `time_basis="unknown"`, null canonical UTC fields,
and a visible "timezone unverified" label. Elapsed-only grouping and relative
waveform timing are unchanged. See HANDOFF's correction section for evidence,
validation and remaining recorder-configuration uncertainty. The earlier
integration branch is already included in baseline `3d16604`. Validation:
10,209 backend passes / 321 skips; 115 final focused passes; 33 browser passes.
The original BEN documentation stash is preserved.


Last meaningful update: **2026-10-22** — **Relay Scalability Phase 3A -- TripCapability relay-neutral zone classification (DEC-199 Amendment 9)**: a relay-neutral `TripCapability` (`StrEnum`: `timed_trip`, `pickup_only`, `scheme_dependent`, `signalling_only`, `unverified`, `unknown`) is now stored on every `DistanceZone.trip_capability` (`Sourced`, `iter_sourced_skip`), excluded from all counts, confirmation lists, Apply eligibility and engine blocker logic (unchanged). A new `capability_rules` catalog section (per-zone OEM-documented assertions, with optional `timer_condition` "finite"/"infinite") is evaluated after main mapping; first match wins. 7SA613 1.4.0 → **1.5.0**: Z1B with infinite timer → PICKUP_ONLY; zones with finite timer → TIMED_TRIP. GRZ100 1.3.0 → **1.4.0**: Z4 → SIGNALLING_ONLY; forward/reverse tripping zones → SCHEME_DEPENDENT. GRZ100 stays PARTIALLY SUPPORTED / NOT_READY; 7SA613 unchanged. `canonical_codec._ENUMS` gains `TripCapability` (decode fix). `semantics_digest()` treats `capability_rules` as a conditional key (existing locked digests unchanged). 36 new tests in `test_relay_trip_capability.py`; `test_relay_conformance.py` citation check extended to `capability_rules` references. STOP after Phase 3A; pickup-only plotting and Apply-eligibility changes not started. Earlier **2026-10-21** — **Relay Scalability Phase 2I -- GRZ100 left blinder, forward zones assemble (DEC-199 Amendment 8)**: GRZ100's five forward zones (Z1, Z1X, Z2, ZF, Z3) now assemble a complete open-bottomed region when the sheet is quadrilateral and BFLS-angle is readable: right edge BFR (fixed 75 deg, `documented`) plus new left edge BFL (BFLSθ configured 90-135 deg, `static_equivalent` -- BFL uses cross-polarisation with voltage memory, so its DC steady-state geometry is the static equivalent; a new fidelity level for resistive boundaries); `shadow_geometry = "exact"`, `relay_behaviour_fidelity = "static_equivalent"`, `represented = [top, right, left]`, `not_represented = [lower]`. A resistive boundary's `r_at_axis` can now be a fixed OEM constant (BFLS = 0 Ω; extends the Phase 2G `ConstantValue` mechanism). `zone_golden()` extended for asymmetric right/left angles (BFR 75 deg ≠ BFL 120 deg default): symmetric zones keep `"cot"` unchanged; asymmetric zones output `"cot_right"` / `"cot_left"`. 28 synthetic expectations regenerated; GRZ100 forward-zone expectations now carry `shadow_golden` (assembled) instead of `shadow_edge_golden`. REL511 / 7SA613 / 7SL87 regression-verified (unaffected). GRZ100 stays PARTIALLY SUPPORTED / NOT_READY; ZBS directional, reverse-zone offsets, ZND circle and Zone 4 untouched. Production unchanged. Earlier, on **2026-10-17** — **Relay Scalability Phase 2G -- generic constant-value boundaries, GRZ100 right blinder (DEC-199 Amendment 7)**: a boundary field can now be a fixed OEM constant (`{"constant": number, "unit": ..., "name": ...}`), distinct from both a configured value and a default -- a missing configured value is never satisfied by a constant, and a constant never substitutes for one. GRZ100's right blinder (BFR, fixed 75 deg to the R-axis; Toshiba 6F2S0834-0, 2.6.1, Fig. 2.6.1.9) is now derived with full provenance for its forward zones (Z1, Z1X, Z2, ZF, Z3 -- never the reverse zones, ZND or Z4), reusing the existing `ResistiveBoundary` primitive; no GRZ100 zone assembles a complete region yet (no verified left/directional boundary), and `shadow_geometry` makes no claim that it does. A new `shadow_edge_golden` covers a boundary recorded on its own, independent of full assembly. REL511 / 7SA613 / 7SL87 are unaffected (regression-tested). GRZ100 stays PARTIALLY SUPPORTED / NOT_READY; production unchanged. Earlier, on 2026-10-17: **Relay Scalability Phase 2F -- 7SA613 lower reactance boundary, catalog-only reuse (DEC-199 Amendment 6)**: 7SA613's Z1, Z2, Z3 and Z1B now assemble a fully closed shadow phase-phase region (`not_represented: []`) by reusing the Phase 2C `reactance_lower` primitive through one catalog addition (`7sa613.boundary.lower`, citing the same two Siemens references already used by the right/left edges: "the parallelogram is symmetrical with respect to the origin") -- **zero new production Python or JavaScript was written**; the kernel, catalog model/validator/interpreter, conformance harness and independent-golden computation were already generic from Phase 2C/2D and required no edit. Z5 is excluded (its forward/reverse reach is independently set, not symmetric about one setting). A new sample (`7sa613--lower-reverse`) proves the boundary reflects correctly for a reverse zone. 7SA613 stays PARTIALLY SUPPORTED / NOT_READY; production unchanged. Earlier, on 2026-10-17: **Relay Scalability Phase 2D -- shadow inclined reactance boundaries, 7SA613 and 7SL87 (DEC-199 Amendment 5)**: inclined upper-reactance boundaries are now a first-class canonical V2 primitive (`reactance_upper(x_at_reference, tilt_deg, frame)`, added alongside the plain horizontal top, never in its place; `tilt_deg = 0` is bit-exact the existing primitive). Both OEM tilt conventions were independently verified: 7SA613's Zone 1 Zone Reduction (C53000-G1176-C156-7, 2.2.2.2: "inclination of the upper limit of zone Z1 in the 1st quadrant") and 7SL87's per-zone Zone-inclination angle (C53000-G5040-C011-9, 6.6.15.6: "the limit of the X setting for Zone 1 is inclined downwards by the zone inclination"); neither was inferred from the other. The existing `7sa613--zone-reduction-10` scenario now assembles in shadow mode; 7SL87 has no verified left resistive boundary, so its tilt boundary is derived and verified on its own, never as a full zone. Both relays stay PARTIALLY SUPPORTED / NOT_READY; production unchanged (a non-zero tilt stays TILT_UNSUPPORTED). Earlier, on 2026-10-17: **Relay Scalability Phase 2C -- shadow lower reactance boundary, REL511 first (DEC-199 Amendment 4)**: lower reactance boundaries are now a first-class canonical V2 primitive (`reactance_lower(x_minus, frame)`, X >= -x_minus, one half-plane, reflected once for a reverse zone) and REL511's documented phase-phase lower limit X >= -X1Zn (App. Eq. 33) is represented exactly in shadow geometry; with the resistive and directional lines the static phase-phase region is closed where every source exists (the owner sheet, without ArgDir / ArgNegRes, stays unassembled). Each assembled zone states its relay-behaviour fidelity (the weakest boundary's) separately from its exact geometry. General union support remains intentionally deferred until a real documented relay configuration requires it. REL511 stays PARTIALLY SUPPORTED / NOT_READY; production unchanged. Earlier, on 2026-10-16: **Relay Scalability Phase 2B -- shadow directional half-planes, REL511 first (DEC-199 Amendment 3)**: a relay-neutral `directional(angle_deg, retained_side, frame)` half-plane through the origin (retained side stated mathematically, mandatory frame, provenance with the source convention, fidelity exact / documented / static_equivalent) compiles into the V2 kernel in shadow mode only. The REL511 catalog (1.3.0) maps its verified directional lines -- ArgDir -> canonical -ArgDir, ArgNegRes -> +ArgNegRes, the forward sector between them, reverse = rotated 180 deg, `static_equivalent` (positive-sequence voltage polarisation with memory) -- with the inclined resistive lines R1Zn * X / X1Zn +/- RFZn / 2, proven against independent goldens on a synthetic sheet; ArgDir / ArgNegRes are not on the owner sheet, so nothing is substituted there. REL511 stays PARTIALLY SUPPORTED / NOT_READY; production unchanged. **Relion 670 ZDRDIR mapping deferred pending verified v1.2 technical-manual evidence**; similar parameter names or behaviour across OEM / product generations are not sufficient evidence for canonical geometry mapping. Earlier the same day: **Relay Scalability Phase 2A -- shadow inclined resistive boundaries (DEC-199 Amendment 2)**: Phase 2A proves an OEM-derived geometry that V1 cannot represent against independent engineering equations, while production remains on V1. A relay-neutral canonical `resistive(r_at_axis, angle_deg, side)` boundary (explicit frame, provenance, fidelity) compiles into the V2 kernel; the 7SA613 catalog (1.2.0) derives its 82 deg parallelogram edges `+/-R + X * cot(phi)` as shadow boundaries, proven against independent engineering goldens. 7SA613 stays PARTIALLY SUPPORTED / NOT_READY with unchanged blockers. Earlier the same day: **Relay Scalability Phase 1 -- shadow geometry kernel (DEC-199 Amendment 1)**: a relay-neutral V2 geometry kernel (half-plane, disk, intersection, point reflection; explicit absolute / zone-local frames; one 1e-6 ohm tolerance) and a V1 -> V2 compatibility compiler reproduce every zone V1 draws today -- V1 goldens (outline, 17 x 17 membership grid, boundary and reflection probes) recorded in the conformance expectations, 6,610 points compared with 0 mismatches. **V1 remains production-authoritative; V2 is shadow-only** (no readiness, Apply, catalog or plot change). Earlier the same day: **Relay Scalability Phase 0 -- generic conformance harness (DEC-199)**: a relay whose concepts are already generic should need only catalog + references + fixture / expectation data. Phase 0 (tests only, no behaviour change) adds single-source synthetic relay sheets shared by the backend and browser tests, 46 data expectations frozen from HEAD `a09c107` and one generic conformance suite (backend + browser) that replaces the per-relay test files; three current-behaviour findings are reported, not fixed. Phases 1-6 (geometry kernel, boundary vocabulary, operational layer, disks / exclusion, catalog operators, extension retirement) are recorded, not started. Earlier the same day: **GRZ100 documented relay behaviour (DEC-198 Amendment 7, catalog `toshiba-grz100-catalog` 1.1.0)**: **GRZ100 has no genuine source-data gaps.** The Secondary basis (owner-approved), the fixed zone directions, the inherent phase / earth elements, ZnS as the quadrilateral X reach and Zone 1X's instantaneous trip are documented relay behaviour (Toshiba 6F2S0834-0 / 6641-1, version-dependent, not the exact 201A manual); ZS-C / ZG-C stay exact selectors. Static geometry is separated from trip logic: the site-specific PLC program can override the default scheme logic, so each tripping zone's operational status is Unverified (never Enabled / Disabled, never entered) while its geometry is still reviewed; Zone 4 (command protection only) is preserved, not drawn. **GRZ100 remains partial because of custom PLC status uncertainty and engine geometry limitations**: the 75° BFRS blinder, the BFLS / directional left boundary (no 0.00 Ω offer), the ZR1 / ZR2 forward offset and the non-directional ZND. Real sheet 17 -> 26 blocking settings (17 artificial removed, the hidden genuine layer now visible); no approximation (AGRZ-A / AGRZ-B documented only). Generic: an Unverified zone status keeps its geometry under review (`ZONE_STATUS_UNVERIFIED`), a documented non-tripping zone function (`ZONE_STATUS_UNSUPPORTED`), preserved-setting option `always_material`. Earlier the same day: **7SA613 documented relay behaviour (DEC-198 Amendment 6, catalog `siemens-7sa613-catalog` 1.1.0)**: **7SA613 artificial semantic blockers resolved** -- polygon characteristic, PP / PE loops and the Secondary basis are documented relay behaviour (Siemens 7SA6 manuals C53000-G1176-C156-2 / -7, version-dependent); explicit Infinity delays are configured values ("∞ (no timed trip)", engine-unsupported on a zone in service), never Unreadable. **7SA613 remains partial due to genuine source gaps and engine limitations**: blank Z1-Z3 delays and a blank R load (ph-ph) (source), the 82° inclined polygon edges (+R and -R, no 0.00 Ω offer), pickup-only (∞) zones and the non-directional Zone 5 (engine). Real sheet 21 -> 18 blocking settings; no approximation (A613 / B613 documented only). Generic: catalog selector option `infinity`, preserved-setting option `material_unless`. Earlier the same day: **Signed relay review validation token (DEC-198 Amendment 5)**: the relay review stays stateless, but its authority no longer round-trips as editable JSON -- the upload returns an opaque HMAC-SHA256-signed `validation_token` bound to a backend `import_id`, an expiry (default 24 h) and the relay knowledge (profile / catalog version and digest) it was interpreted with; validate and Apply each verify it before any engineering validation and refuse a raw `validation_context`. Signed validation tokens provide integrity, expiry and import binding while preserving stateless backend operation; they do not provide immediate revocation of an already issued token after browser-side Remove or supersession (that would require server-side state). Deployed builds (PROD and VPS DEV) must set `RELAY_REVIEW_SIGNING_KEY` or the backend refuses to start. Earlier the same day: **Relay manual resolution authority (DEC-198 Amendment 4)**: manual resolution authority is generated by the backend review -- validation and Apply accept a manual value only for an item the server-generated review offers an entry for (a missing or unreadable value, an assumed zone status, or a session resolution); Unsupported or Unverified engineering semantics (e.g. the 7SL87 inclined +R, the REL511 RFZn +R), settings the relay does not have and canonical paths the review does not show are refused (400, "This setting cannot be resolved manually in the current review."). Suggestions stay server-derived; legitimate workflows and every relay's readiness are unchanged. The unauthenticated validation context found then is closed by Amendment 5. Earlier, **2026-10-15** — **7SL87 documented relay behaviour (DEC-198 Amendment 3, catalog `siemens-siprotec5-7sl87-catalog` 1.1.0)**: **7SL87 characteristic blocker resolved as documented relay behaviour** (quadrilateral, for every enabled zone stated with the quadrilateral parameter set X reach / R (ph-g) / R (ph-ph) / Zone-inclination angle; SIPROTEC 5 has no characteristic selector -> `not_exposed`), cited to Siemens C53000-G5040-C011-9 (V07.50, ch. 6.6; version-dependent for the owner's `7SL87_8.81` sheet, no firmware match claimed). PP / PE stay Mapped from `Function mode` (all Siemens option texts now recognised). R (ph-ph) is a per-phase value used directly (never halved). The operate-delay loop assignment (multi-ph. -> phase, 1-phase -> earth) is documented, but the blank Z1-Z3 cells stay **Source value missing**. The 82.7° distance characteristic angle is no longer silently preserved: the +R is **Unsupported** (`Rright(X) = R + X·cot φ` in provenance; R (ph-ph) is a vertical +R only at φ = 90°); the left / directional boundary is **Unsupported** with **no 0.00 Ω offer** (was Missing + offer); the phase-phase load cutout in use is preserved and blocks (shape not verified). Candidate A7 (+R = R (ph-ph), conservative, envelope X·cot φ: Z1 0.60 / Z2 1.09 / Z3 3.91 Ω) is documented only; `APPROVED_RULES` empty. **7SL87 remains partial because the source omits Z1-Z3 timers and the current engine cannot yet reproduce all quadrilateral geometry**: real sheet 9 -> 12 blocking settings, all genuine (characteristic 3 -> 0); PARTIALLY SUPPORTED / NOT_READY. Earlier the same day: **REL511 semantic integration (DEC-198 Amendment 2, catalog `hitachi-rel511-catalog` 1.2.0)**: the REL511 impedance basis (**Secondary**) and the RFZn / RFNZn meanings are now **documented relay behaviour**, cited to the ABB REL 511 2.3 / 2.5 manuals (1MRK 506 101-UEN, 109-UEN, 167-UEN; verified for the REL 511 family, likely but version-dependent for the TNB 1.x-style sheet, no firmware match claimed; never derived from the CT / VT ratios). RFZn is the phase-phase fault-resistance reach in ohm/loop whose per-phase boundary is inclined (`R1Zn·X/X1Zn ± RFZn/2` below `X ≤ X1Zn`): its +R is now **Unsupported** (an engine geometry limitation), raw value and exact relation preserved, no vertical +R mapped. RFNZn is the phase-earth reach in ohm/loop (loop domain), shown as printed, not plotted, non-blocking. **The only semantic unknown left is ZnBlock** (= On on an enabled zone: Unverified · Blocking, unchanged); the inclined resistive lines and the left / directional boundary are known engine limitations. Two conservative approximation candidates (A: +R = RFZn/2; B: −R = 0) are documented but **not approved** (`APPROVED_RULES` empty). Real sheet: 13 -> 12 blocking settings (semantic unknowns 9 -> 4, engine geometry 4 -> 8); PARTIALLY SUPPORTED / NOT_READY; no approximation. Generic: an Unsupported +R whose gap cites a verified reference is worded as a documented boundary the engine cannot draw. Earlier the same day: **REL511 knowledge integration (DEC-198 Amendment 1, catalog `hitachi-rel511-catalog` 1.1.0)**: REL511 artificial characteristic/loop blockers resolved through documented relay behaviour (quadrilateral characteristic and full-scheme PP / PE loops of every enabled zone, cited to ABB *Line distance protection terminal REL 511*, 1MDB06309-YN, April 1999, verified; applicability by function / parameter structure, not firmware); REL511 still blocked by genuine unresolved engineering semantics -- basis and RFZn conversion Unverified, ZnBlock = On on an enabled zone Unverified · Blocking (owner decision), left / directional boundary Unsupported with no 0.00 Ω offer. Real sheet: 9 -> 13 blocking settings, all genuine; PARTIALLY SUPPORTED / NOT_READY; no approximation. Generic: gated constants, material preserved settings (`unverified_when`), an engine adapter that reports every blocker at once, honest +R / basis wording. Earlier the same day: **Relay Import Assistance for Non-Expert Users -- foundation (DEC-198, owner-approved; branch `feature/remaining-relay-imports`, not merged)**: relay-family interpretation belongs in the catalog knowledge layer with cited, verified provenance, and the user is not asked to decide OEM semantics. Generic model only -- no shipped catalog, relay mapping, geometry, readiness rule or confirmation gate changed: catalog `references` + verified documented derivations (refused without a verified reference); documented derivations shown as **Documented relay behaviour** (no longer counted as Mapped); `UNVERIFIED` (meaning not established) split from `UNSUPPORTED` (engine limit), both chip "Not yet supported"; `not_exposed` (the relay has no such setting -- never Missing, never a value); a relay-neutral approximation data model (conservative / bounded / unbounded; **no rule approved**); readiness `ready_approximate` (no relay reaches it); Apply `approximations[]` (always empty today; R-X legend "Approximate plot" when present; released with the configuration). Chips: "Missing" -> "Source value missing", "Unsupported" -> "Not yet supported". REL511 verification evidence recorded (characteristic and loops: accepted family evidence; basis, RFZn, directional boundary: still unresolved) but not encoded; REL511 stays Partial. See the last section of [RELAY_IMPORT_ARCHITECTURE.md](RELAY_IMPORT_ARCHITECTURE.md). Earlier: **2026-10-14** — **Remaining relay families (branch `feature/remaining-relay-imports`, DEC-197, not merged)**: every remaining owner sample relay is interpreted by an active, locked JSON parameter catalog with no hand-written profile -- Hitachi Energy **REL670** (catalog-only proof; READY FOR OWNER UAT: review -> readiness -> Apply -> Distance Protection), and REL511, Siemens 7SL87 / 7SA613, Toshiba GRZ100 / GRL200, NR RCS-941, RELZ100 (PARTIALLY SUPPORTED -- review only, unknown semantics stay Missing / Unsupported) and LFZP111 (DEFERRED -- limited review); 7SA511 stays paused. Small generic catalog capabilities were added (zone document notes, zone-preserved raw settings, listed-zone keys, blank setting cell = Missing, CT / VT ratio fields, `distance_scope.name_patterns`, an unasserted manufacturer); canonical registry 1.1.0. Explicit tilt = 0° is a valid configured value and does not block readiness by itself (DEC-197 Amendment 1; explicit R/X zones; any other tilt stays Unsupported). P441 / RED670 behaviour is unchanged. An applied relay import owns the Distance Protection state it populated: removing that import, or successfully accepting a new relay import, clears its applied analysis state (zone cards, extra zones, R-X traces) unless the user has edited it since Apply; a failed upload changes nothing (DISTANCE_PROTECTION_ANALYSIS.md, "Ownership of applied state"). Awaiting consolidated owner UAT (matrix in [RELAY_IMPORT_ARCHITECTURE.md](RELAY_IMPORT_ARCHITECTURE.md), section "Remaining relay families"). Earlier: **2026-10-13** — **Workspace-wide channel presentation (2026-10-13, `feature/workspace-channel-presentation`, DEC-070 Amendment 1)**: rename / colour are workspace-level presentation metadata keyed by stable channel identity and now apply to raw AND calculated channels (Waveform right-click; Per-Unit Details stays raw-only). A change repaints the Waveform page and is published as a `presentation` event on the shared signal catalogue; the Calculated Channels page (manager list, open builder, Preview), Event Reconstruction and Oscillation (selector, facts, Compare list) repaint from the resolvers, other pages on next render. A calculated channel's persisted default `name` is built from the inputs' CANONICAL names, never aliases. Overrides are dropped on an explicit delete / source-removal cascade, never by the wholesale list refresh. Canonical names are kept for provenance, backend payloads, backend-computed Oscillation output and Table View (DEC-079 canonical view). Still in-memory only (lost on reload). Awaiting owner UAT. Earlier the same day: **Catalog-first relay mapping (DEC-195)**: the P441 and RED670 parameter catalogs are `active` and are the primary mapping path (the hand-written profiles are extensions for what the catalog does not map; the catalog value wins per target, no fallback), `RFPP / 2` approved, `catalog_cli validate-catalog | dry-run`, catalog coverage reporting, a start-up validation gate, the JSON-only synthetic relay proof; awaiting owner UAT. Earlier the same day: **RED670 semantic correction (DEC-193) and Parameter Catalog Foundation (DEC-194)**: `RFPP` is a phase-phase loop value (canonical +R = `RFPP / 2`, raw value and transformation kept in provenance; `RFPE` as printed), `ZMQPDIS` (quadrilateral) and the primary basis are Mapped from documented family semantics, the ZDRDIR left boundary is an **Unsupported** capability gap with `ArgDir`/`ArgNegRes` preserved (0.00 Ω is only an explicitly worded visualization approximation); and relay meaning can now live in validated, versioned JSON catalogs (`backend/app/data/parameter_catalog/`, canonical registry + OEM catalogs, generic matcher, lifecycle draft -> validated -> tested -> active, locked versions) -- P441 and RED670 subsets are proven equivalent to their hand-written profiles, which remain the production path; a catalog-only relay needs no Python (tested end to end). 7SA511 not migrated. Awaiting owner UAT; see the last section of [RELAY_IMPORT_ARCHITECTURE.md](RELAY_IMPORT_ARCHITECTURE.md). Earlier the same day: **Hitachi Energy RED670 relay profile (Slice 12, DEC-192)**: the third OEM (`hitachi-red670-v1`) runs through the unchanged generic review / readiness / Apply / plotting pipeline (no generic code changed); zone activation, direction, timers and explicit R/X reaches come from the sheet's own parameters, the Left Resistive Reach (-R) is Missing (the relay uses a directional element) and is the only blocker; awaiting owner UAT. **The 7SA511 profile is PAUSED / incomplete pending verified source data** (code untouched). See "Slice 12" in [RELAY_IMPORT_ARCHITECTURE.md](RELAY_IMPORT_ARCHITECTURE.md). Earlier: **2026-10-12** — **Slice 11 correction (DEC-191)**: the 7SA511 profile (`siemens-7sa511-v2`) now follows the real sheet - blank timer cells are Missing (the `Infinity` is in the range column), `DIST.PROT. = ON` is the function not a zone state, the page-5 requirements are document notes, and the canonical model / engine / Apply / review / Distance Protection UI gained a generic **explicit R/X quadrilateral geometry** (X, +R, -R limits, no angle) beside the polar form; P441 unchanged (see "Slice 11" in [RELAY_IMPORT_ARCHITECTURE.md](RELAY_IMPORT_ARCHITECTURE.md)). Earlier the same day: **Siemens 7SA511 relay profile (Slice 11, DEC-190)**: the second OEM runs through the unchanged generic review / readiness / Apply / plotting pipeline (no generic code changed; see "Slice 11" in [RELAY_IMPORT_ARCHITECTURE.md](RELAY_IMPORT_ARCHITECTURE.md)), awaiting owner UAT; stacked on the unmerged Slice 10 branch. Earlier the same day: **Dynamic Distance Protection zones (Slice 10, DEC-189)**: zone count is no longer a limitation anywhere in the Distance Protection analysis (see "Slice 10" in [RELAY_IMPORT_ARCHITECTURE.md](RELAY_IMPORT_ARCHITECTURE.md)). Earlier: **2026-10-11** — **Relay settings import (Slices 1-8A) integrated with the completed Oscillation Analysis Phase 1 baseline in `main`** (DEC-184 relay architecture, DEC-183 Oscillation Phase 1); the Compliance and Oscillation work formerly on `feat/event-reconstruction` is in `main` as well. Earlier: **2026-10-05** — **Reference-driven Compliance Measurement (DEC-167)** and the **Voltage Reference Profile Operating Envelope editor (DEC-166)**; earlier the same day, the **engineering tools and workflow batch** (DEC-155 to DEC-165: Waveform/Event Reconstruction toolbar alignment, Analyser recording-state fix, playback speeds, Power & Current calculator, branding/icon migrations), (on `feat/event-reconstruction`, since merged into `main`). Before that, on 2026-10-02: **Event Reconstruction Combined
Multi-Axis View** (DEC-132), on top of the Grouped Measurement View
(DEC-131), A/B cursors (Slice 3E, DEC-130),
navigation (Slice 3D, DEC-129), the first plotted reconstruction (Slice
3C), the record model (DEC-128) and Slices 0–3B (DEC-123 to DEC-127), on
branch `feat/event-reconstruction`, since merged into `main`. The feature is **not**
complete. Earlier, on 2026-10-01:
**Native BEN import: owner UAT passed; merged to `main`** (DEC-119
parser, DEC-120 import, DEC-121 timestamp/channel-identity hardening,
DEC-122 display timezone).


**ROCOF calculated channel: CLOSED -- implemented, integrated into `main`, deployed to DEV, owner UAT PASSED** (DEC-190; owner-confirmed pass recorded 2026-10-13). No known blocking ROCOF issue remains for this slice; ROCOF is not pending work and is reopened only if a future enhancement or defect is raised. Behaviour as delivered: A calculated operation `rocof` turns a frequency channel (Hz) into a `Hz/s` waveform measured over a configurable **centered** window (100 / 200 / **500** / 1000 / 2000 ms): Rolling Frequency Difference `[f(t+T/2) - f(t-T/2)]/T` (default; edges linearly interpolated) or Rolling Linear Regression (least-squares slope on the actual timestamps). The window is the measurement, not smoothing; there is no separate smoothing stage. Output exists only where the complete window lies inside one continuous valid segment (never shortened, never across gaps / duplicate / non-monotonic timestamps / invalid samples). Metadata-first eligibility with an explicit "Calculate anyway" fallback; Treat Null as Zero rejected; no per-unit base. Future enhancements (not current work, listed in DEC-190 *Limitations*): trailing/real-time alignment, other regression window shapes, a separate smoothing stage. **Next development direction:** return to the relay-import roadmap; the remaining relay families are for a later slice (7SA511 stays paused pending verified source data).

**Oscillation Analysis Phase 1 is complete.** The Summary / Report UX (DEC-183 `[APPROVED]`, 2026-10-11; owner UAT passed on the real ~0.4 Hz two-MW event) is committed as `feat: complete oscillation analysis phase 1` (in `main`). Phase 1 includes: signal setup / preprocessing; Welch PSD; candidate detection; STFT / spectrogram; damping / ringdown; cross-signal grouping; deterministic interpretation; Mode Shape / Relative Phase; Coherence; integrated evidence interpretation; and the engineer-facing Summary / Report UX. The summary is arranged by the backend from the structured evidence of the single interpretation response (`components[].summary`): one card per component, a six-item evidence-status strip (Available / Unavailable for this event / Not applicable / Caution), a deterministic conclusion; no new analysis, no extra request, no AI, no severity. Coherence is compared with a *95% null threshold* in the UI. Advanced techniques (Prony, Matrix Pencil, wavelet coherence, source localisation, area clustering, causality, severity scoring, AI narrative, continuous monitoring) are Phase 2 / future. PDF / Word export is a follow-up.

**Integrated Oscillation Interpretation: implemented and committed (`feat: integrate oscillation modal evidence into interpretation`, in `main`) -- DEC-182 `[APPROVED]` (2026-10-10; real-event UAT passed: the ~0.4 Hz component across two distinct MW measurements, cross-signal evidence preserved, Mode Shape / Coherence refusal reasons propagated, unavailable advanced evidence not invalidating valid evidence, subtype unresolved without spatial evidence, no false inter-area promotion).** The deterministic interpretation now consumes the Mode Shape (DEC-180) and Coherence (DEC-181) evidence: a qualitative `interpretation_strength` (detected / possible / consistent with / supported (provisional) / unresolved), contradictory and unavailable evidence lists, and an inter-area subtype only from positive spatial evidence (stable same-variable phase separation across distinct measurements, with same-variable coherence clearly above its chance level for the strongest wording). Shared provenance cannot create spatial evidence; cross-variable coherence never upgrades a subtype; refused advanced methods (a short event) are reported as unavailable and never lower the interpretation. One interpretation request now returns the interpretation, mode shape and coherence from a single analysis pass; the page no longer calls the two dedicated endpoints (they remain). No score, probability, source localisation, Prony / Matrix Pencil or AI.

**Oscillation Coherence Evidence: implemented and committed (`feat: add oscillation coherence analysis`, in `main`) -- DEC-181 `[APPROVED]` (2026-10-10; real-event UAT: wiring, reference, longest-episode interval and separated bursts verified; a too-short interval correctly refused with no misleading number; a successful real estimate still wanted).** Welch magnitude-squared coherence (NumPy only; bin-for-bin parity with `scipy.signal.coherence` in dev tests, DEC-174 conventions reused) between a reference member (the Mode Shape reference, else the most prominent) and each other member of a cross-signal component, on the Time Group's aligned time basis, resampled once onto a common grid (never up-sampled), over the pair's longest common active episode. Reported at the bin nearest the component frequency plus a local band, with a separate chance level; refused (no number) with fewer than 7 averaged segments or 1.5 cycles per segment. Same-variable vs cross-variable pairs are distinguished. `POST .../oscillation-analysis/coherence`; page section *Coherence Evidence*. DEC-179 classification and DEC-180 mode shape are unchanged. No causality, source localisation, Prony / Matrix Pencil or AI.

**Oscillation Mode Shape / Relative Phase: implemented and committed (`feat: add oscillation mode-shape analysis`, in `main`) -- DEC-180 `[APPROVED]` (2026-10-10; real data refused a phase at 2.8 cycles < the 3-cycle minimum, wiring verified).** For the components seen in two or more compared signals the backend projects each comparable quantity group (same engineering type and unit; MW and frequency are never merged) onto one common frequency over one common interval by sinusoidal least squares with an exponential envelope, and returns the reference (0 degrees), participation, relative phase (positive = leads), sub-window phase stability, a descriptive pattern, Why and limitations. Alignment comes from the synchronization model (Time Groups), never the browser; members on another time basis get no number. `POST .../oscillation-analysis/mode-shape`; page section *Mode Shape / Relative Phase*. DEC-179 classification is unchanged and still lists the phase / mode-shape evidence as unavailable. No coherence, source localisation, Prony / Matrix Pencil or AI.

**Oscillation Analysis Interpretation (type classification): implemented and committed (`feat: add oscillation interpretation`, in `main`) -- DEC-179 `[APPROVED]` (2026-10-10, owner UAT accepted).** A deterministic, evidence-based interpretation of every component: a *behaviour* (disturbance-excited ringdown / decaying / sustained / growing / intermittent / inconsistent / insufficient evidence) kept separate from a *probable type* (electromechanical with a provisional inter-area subtype, forced / sustained, control / converter interaction, sub-synchronous, or **unresolved**), with structured supporting (`Why`) and limiting evidence, alternatives and levels `probable` / `possible` / `unresolved` / `insufficient_evidence` (no numeric confidence). Frequency is supporting evidence only. Inter-area / local / control / SSO are never definitive: no phase / mode-shape / location evidence exists yet. `POST .../oscillation-analysis/interpretation` (1-8 signals) returns the DEC-178 grouping plus the interpretation; the page requests it for the analysed signal alone after `Analyze` and again on `Compare`. No AI. Frequency alone never yields sub-synchronous wording (neutral `Higher-frequency oscillatory component detected at <f> Hz`), and local vs inter-area is reported as `subtype unresolved` rather than a positive local reading. Details, UAT record and open questions: DECISIONS.md DEC-179.

**Oscillation Analysis Cross-Signal Evidence: implemented, owner UAT accepted -- DEC-178 `[APPROVED]` (2026-10-09), committed `feat: add cross-signal oscillation evidence` (in `main`).** After `Analyze`, a
`Compare signals` picker (live catalogue, calculated channels included, max 7 others) + `Compare` button sends the analysed signal and the ticked ones to
`POST /api/v1/workspaces/{ws}/oscillation-analysis/cross-signal`; the backend re-validates each signal, runs the accepted spectrum / candidate / STFT /
damping chain and groups candidates whose frequencies agree within 1x the coarser Welch bin spacing (representative = prominence-weighted mean, originals
kept). Evidence: frequency agreement, signal types, recordings, workspace-time overlap of STFT activity, damping consistency, and provenance (a raw channel
plus its calculated copy is ONE measurement; wording is "Observed in N signals across M recordings", never "independently confirmed"). Single-signal
components are reported as such. **No oscillation-type classification, no AI.** Details and open questions: DECISIONS.md DEC-178.

**Oscillation Analysis Damping / Ringdown: implemented, owner UAT accepted -- DEC-177 `[APPROVED]` (2026-10-09), committed `feat: add oscillation damping analysis` (in `main`).** For each
accepted DEC-175 candidate (<= 5) a `Damping behaviour` section answers "when excited, is it decaying, approximately sustained or growing,
how fast and how well does an exponential fit?" (`POST /api/v1/workspaces/{ws}/oscillation-analysis/damping`, same request identity as the
spectrum; the backend re-derives the candidates, the browser only selects). NumPy only: zero-phase Gaussian band-pass (FFT) -> analytic envelope
-> least-squares fit of `ln` envelope over a deterministic interval (envelope peak + filter guard to the noise floor). Convention:
`alpha = -sigma` in s^-1 (`exp(-alpha t)`, `alpha > 0` decays); `zeta = alpha / sqrt(alpha^2 + omega^2)` for a decaying component only.
Evidence rules (>= 4 cycles, >= 3x background, log-residual / R2 / monotonic gates, intermittent and neighbour-leakage refusals) are named
Phase-1 heuristics; weak evidence is `insufficient_evidence` / `not_applicable` with reasons, never a manufactured ratio. Time Group `t = 0` is
display context only. Evidence plot (envelope + fitted exponential + fit interval). **No oscillation-type classification, adequacy labels,
Prony / Matrix Pencil or AI.** Details and open questions: DECISIONS.md DEC-177.

**Oscillation Analysis Spectrogram / STFT: implemented, owner UAT accepted, DEC-176 `[APPROVED]` (2026-10-09).** Welch answers "what
frequencies are present"; the `Time-Frequency Spectrogram (STFT)` card answers "when does that frequency content occur"
(`POST /api/v1/workspaces/{ws}/oscillation-analysis/spectrogram`, same request identity as the spectrum; NumPy only, SciPy is a dev/test
reference; shared `prepare_analysis_window`). Linear PSD from the backend, dB only in the browser (one global colour range, default
60 dB, 40/60/80/100 dB display control); candidate guides reuse the DEC-175 result; a Time Group t0 adds a `t = 0` guide; > 120 000
cells are reduced by disclosed peak-hold; short windows return an explained `unavailable` result and the Welch spectrum stays. **Phase 1 is
visual evidence only -- no automatic ringdown / ambient / persistent classification.** Accepted trade-off: a low `f_min` forces a long
window, so a ~70-80 s record at `f_min = 0.1 Hz` has only ~8 time slices (coarse event timing); raise `f_min` for better timing. Future work
may add expert / custom STFT resolution controls if real use cases justify them. **Next (not started, roadmap unchanged):** damping /
modal analysis (Prony / Matrix Pencil), multi-channel and cross-location evidence (coherence, mode shape), oscillation-type
classification with a deterministic "Why" (AI only explains structured evidence). Details: DECISIONS.md DEC-176.

**Oscillation Analysis spectrum + candidate detection: implemented, owner UAT accepted, DEC-174 and DEC-175 `[APPROVED]` (2026-10-08).**
`Analyze` runs a backend Welch PSD (`POST /api/v1/workspaces/{ws}/oscillation-analysis/spectrum`; NumPy `rfft` only, SciPy is
dev/test reference; periodic Hann, constant detrend, 50 % overlap, mean, one-sided density, `nfft = nperseg`, segment about
`2 / f_min`, or `window / 4.5` for `f_min = 0`) on the signal as recorded or its DEC-173 RMS magnitude. The `Frequency Spectrum
(Welch PSD)` card offers Line (default) / Histogram and Linear / Logarithmic display, dynamic PSD units and visible 11 px axis
titles. The same response carries a deterministic `detection` block (`app/domain/oscillation_peaks.py`, no second Welch run):
local spectral peaks with topographic prominence (dB), `cycles_observed = f x T` (minimum 2), band-edge maxima rejected-and-
reported, near-DC / below-2-cycle content explained rather than promoted, ranking by prominence, structured `reasons[]` /
`warnings[]` behind a deterministic "Why" list. Thresholds (6 dB, 8-sigma, 2 cycles) are Phase-1 heuristics, not standards.
**The capability stops at spectral evidence + candidate interpretation.** No AI, no Strong/Weak labels, no oscillation-type
classification. Real-event UAT: near-DC disturbance energy not promoted; 4.95 Hz in frequency and independently in MW; a separate
1.15 Hz MW candidate. **Spectrogram / STFT: see the next paragraph.** Later: damping / modal analysis (Prony / Matrix
Pencil), multi-channel and cross-location evidence (coherence, mode shape), and oscillation-type classification (inter-area /
local / SSO / forced / control interaction) with its own deterministic "Why"; AI, if ever added, only explains structured
evidence. Details: DECISIONS.md DEC-174 / DEC-175. **Deferred `[OPEN]`:** other Plotly charts pass string axis titles
(`xaxis: { title: "Time (s)" }`) which Plotly 3.7 does not render -- only the Oscillation chart uses `{ text }`; a separate,
unscheduled compatibility fix.

**Oscillation Analysis setup/input workflow implemented (2026-10-07), owner UAT accepted 2026-10-08.** `Analysis -> Oscillation
Analysis` is now a setup page: an eligible-signal selector fed by the shared live signal catalogue (compatible calculated
channels appear/disappear without reload), Start/End time (in the signal's Time Group display basis, validated against its
available range), Minimum/Maximum Frequency (Hz, validated against Nyquist), an Analysis Information block
(fs, T, ~N, fs/2, 1/T) and a Data Adequacy status (Suitable / Warning / Invalid). The Analyze button only validates the
setup (the Welch spectrum and candidate detection were added afterwards -- see the first Oscillation paragraph). Eligibility and adequacy rules are DEC-172 `[APPROVED]` (DECISIONS.md).

**Raw V/I preprocessing for Oscillation Analysis (DEC-173 `[APPROVED]`, 2026-10-08), owner UAT accepted.** Raw (and
instantaneous calculated) Voltage/Current signals are now selectable; the analysis uses an **analysis-internal RMS
magnitude representation** derived on demand by the backend from the existing RMS engine (`evaluate_rms`, trailing
one-cycle window, one value per source sample, nominal frequency from the recording). Nothing is persisted or added to
the signal catalogue. Setup information separates source rate/duration/samples from the representation's usable
range and shows its bandwidth (-3 dB at 0.443 x nominal frequency, null at nominal frequency -- not Nyquist). Endpoint:
`POST /api/v1/workspaces/{ws}/oscillation-analysis/representation` (metadata only). (Spectrum and candidate detection were added afterwards.)

**Shared live signal catalogue established (DEC-171, approved 2026-10-07).** Raw and calculated channels are read
through `wwSignalCatalogueList(predicate)` (a derived view, not a new store) and observed through
`wwSignalCatalogueSubscribe()`; producers publish added/updated/removed/reset events. The catalogue determines
availability; each consumer determines eligibility. Two consumers are migrated: the Calculated Channels builder
(`wwCcAvailableCandidates()`) and Event Reconstruction (no private calculated-channel copy). Waveform, Table/Split
View, Compliance Prepare and the Engineering-Context Analysis tools were intentionally left on their own paths.
Calculated channels stay immutable (recreate = new id), so `key` + `revision` is how a future result detects staleness.
The Oscillation Analysis signal selector is the third consumer (see above).

**Compliance is a resizable two-column workspace with measured traces (DEC-169), 2026-10-06.**
Configuration (Reference Layers, Measurement incl. Event Alignment) on the left, the
Comparison Chart on the right, Results below; a drag handle (and arrow keys) resizes it
(min 340 / 380 px, Plotly reflows, ratio kept for the page's lifetime), and narrow
widths stack. A Reference is `ready` only when its measured trace(s) can actually be
produced; those traces (Each Phase / Single / Minimum / Maximum, in the Reference's unit,
on the measurement's own recording time axis) are drawn on the SAME Plotly chart over the
Reference envelope. **Compliance UI cleanup (DEC-170 Amendment 2)**: `Available References` (was Saved), Results section removed pending PASS/FAIL semantics, Functions card aligned to the workspace bottom, chart fills the right panel (no note strip). **Compliance Event Alignment (DEC-170 + Amendment 1, awaiting UAT)** is Compliance-local, a guided `Select Event Point` mode with a visible in-plot `Reference t=0`, inside a fixed-height desktop workspace whose left column scrolls independently: the
engineer selects the disturbance on a measured trace and sets it as Reference t=0; only the measured
trace(s) shift, the Reference stays fixed, and Waveform t0 / Cursor A are not involved (supersedes
DEC-169's t0-based axis). Awaiting owner UAT; details in
[COMPLIANCE_CAPABILITY.md](COMPLIANCE_CAPABILITY.md).

**Reference Layers has one top-level action (2026-10-05).** The `Reference Library`
button is gone; `+ Add Reference` lists saved references (search, Add / Already added,
per-row View/Edit/Duplicate/Export/Remove, Import, `+ Create Custom Reference`). A newly
created profile becomes an active layer at once. UX refinement only -- see
[COMPLIANCE_CAPABILITY.md](COMPLIANCE_CAPABILITY.md).

**Compliance Measurement is Reference-driven (DEC-167), 2026-10-05.** The cards
read Reference Layers -> Measurement -> Comparison Chart -> Results; Event
Alignment is a subsection of Measurement (still the Slice 1 placeholder). The
active Reference fixes unit, representation and phase evaluation; Measurement
shows them read-only and reports Ready / Action required / Cannot satisfy for the
selected Measurement Group. RMS is needed only for an RMS representation and a
per-unit base only for `pu`; "Prepare Measurement" creates missing RMS /
line-to-line calculated channels through the shared Calculated Channel services
(reuse by calculation identity, never by name), and "Configure Base" opens the
existing Measurement Group editor -- Compliance owns no private RMS channel or
per-unit configuration. The independent Assessment Quantity selector is retired.
**Awaiting owner UAT.** Details: [COMPLIANCE_CAPABILITY.md](COMPLIANCE_CAPABILITY.md).

**Voltage Reference Profile editor is an Operating Envelope workflow (DEC-166), 2026-10-05.**
A boundary is entered as a connected, ordered point list (vertical edges via a
duplicate timestamp); Compliance Region is derived from which boundaries exist;
Phase Evaluation is Each Phase / Minimum / Maximum / Single (Voltage selector only
for Single); new profiles default to `pu`, Line-Line RMS, Each Phase, evaluation
from t = 0 to the automatic display end, tolerance 0. `Line-Line RMS + Each Phase`
is now valid in the domain (supersedes the DEC-110 rejection), and an inverted
envelope (`Lower > Upper`) is rejected. The segment model, API and JSON schema are
unchanged; legacy profiles that cannot round-trip to points (gaps etc.) stay
read-only on their boundaries and are saved back verbatim. **Awaiting owner UAT**;
no further Compliance slice has been started. Details:
[COMPLIANCE_CAPABILITY.md](COMPLIANCE_CAPABILITY.md).

**Relay settings import -- Slices 1-8A (2026-10-10 to 2026-10-11, integrated into `main` with the
Oscillation Phase 1 baseline; temporary decision id `DEC-RELAY-IMPORT-1` is now DEC-184).** Slice 1 foundation: Domain contracts only:
`app/domain/relay_import/` (raw document, provenance, canonical Distance
Protection model, relay-profile protocol with a generic fail-safe fallback)
plus modelling tests. **Slice 2:** manual Distance Protection input is mapped
into the canonical model and reaches the unchanged engine through a
canonical-to-engine adapter that refuses unsupported data. No extraction,
parsing, persistence or change to existing Distance Protection behaviour.
**Slice 3:** a visible **Import Relay Settings** control on the Distance
Protection panel uploads one PDF to an ephemeral endpoint that validates it
(type, empty, 20 MB configurable limit, PDF header/trailer) and returns
filename/format/size only; the raw file is discarded immediately, nothing is
persisted (no DB, storage or browser storage) and the UI state clears on
refresh. **Reverse Zone:** Distance Protection now has four zone slots - Zones 1-3
(forward) and a fourth Reverse Zone (direction reverse = the characteristic
rotated 180° about the origin; not the quadrilateral's reverse resistive reach).
The canonical model allows arbitrary zone counts (and, since Slice 10, so does the analysis).
**Slice 4:** the upload now runs generic, relay-neutral PDF text extraction
(pypdf) into a request-scoped `RawRelayDocument` and returns only counts
(pages, raw entries) and an extraction status (text / no extractable text /
encrypted); extracted is not interpreted -- no mapping or auto-population,
manual entry unchanged. **Slice 5:** a deterministic, evidence-scored relay
identifier (RawRelayDocument -> identified / ambiguous / unknown) with an
identification-only catalogue of the 12 sample relay lines; the upload card
names the relay (e.g. "Siemens · 7SA613") but no setting is interpreted and
nothing is "Validated". **Slice 6:** the first interpretation profile, MiCOM
P441 (`micom-p441-v1`, *Implemented / Awaiting Validation*), maps the sheet into
the canonical model with per-value provenance and shows a summary on the upload
card ("5 zones found - 33 settings mapped - 36 to confirm - 6 unresolved");
interpreted is **not applied** (no form population, no Apply),
Zone 4 is reported defeated with its numbers kept (every other family was then
identification-only; since DEC-197 every catalogued family has its own catalog). **Slice 7:** a read-only **Extraction Review** ("Review
Extracted Settings" on the card, interpreted relays only) shows the interpreted
canonical values grouped by CT/VT, line, one section per zone and compensation,
each with a Mapped / To confirm / Unresolved status and an in-place provenance
disclosure (source code, page/line, raw value, profile version, assumption),
plus the unmapped settings in a collapsed, paginated section; engine
compatibility ("Not ready to apply" for the P441 sample) is shown separately
from interpretation quality. Ephemeral: the payload rides in the upload response
and lives in tab memory only. **Left Resistive Reach (−R) suggestion (DEC-185, 2026-10-12):** the quadrilateral resistive boundaries are labelled Right (+R) / Left (−R); a *Missing* Left reach may take an explicit, never-automatic "0.00 Ω" visualization suggestion, recorded as a user-accepted suggestion (chip "Resolved · Suggested", category stays Missing). **Disabled-zone readiness (DEC-186, 2026-10-12):** unresolved settings of an authoritatively disabled zone are kept visible but are "Not required while zone is disabled" and never block; an optional Zone P absent from a cleanly read P441 sheet defaults to Disabled as a non-blocking, no-confirmation Assumption, while a zone whose state is undecoded stays Missing and blocking **unless its operating delay is exactly 10.0 s, which (DEC-187, vendor-neutral, distance zones only) reads as Disabled · Assumption -- so the current P441 sample's Zone P (`tZp` = 10 s) is Disabled and non-blocking, and the user can override it to Enabled.** **Slice 8:** the user can confirm inferred values and resolve (or leave) unresolved ones for the current session; the interpretation stays immutable, a session overlay is re-validated statelessly (`POST /api/v1/relay-import/review/validate`), readiness is `Not ready` / `Ready after confirmation` / `Ready to apply`. **Slice 8A:** the review uncertainty taxonomy is Mapped / Assumption / Missing / Conflict / Unsupported / Unreadable (only an Assumption is confirmable). Distance Protection also carries the R-X viewport controls and the Reverse Zone (fourth zone slot) in the integrated baseline. **Interpreted relays: P441 and RED670 (catalog-first, DEC-195), the Siemens 7SA511 (hand-written, paused pending verified source data, DEC-192), and -- catalog-only since DEC-197 (branch `feature/remaining-relay-imports`, awaiting consolidated owner UAT) -- REL670 (READY FOR OWNER UAT), REL511, 7SL87, 7SA613, GRZ100, GRL200, RCS-941, RELZ100 (PARTIALLY SUPPORTED, review only) and LFZP111 (DEFERRED, limited review); a zone is either a polar reach at an angle or explicit R/X limits with no angle (`geometry_mode`, DEC-191); review state is ephemeral (tab memory). Slice 9 (DEC-188, 2026-10-12, awaiting owner UAT): a ready review can be applied -- backend-authoritative `POST /api/v1/relay-import/review/apply` returns the reviewed zones, which populate the Distance Protection analysis; it redraws through its normal path, re-Apply overwrites, nothing persists. Slice 10 (DEC-189, 2026-10-12, awaiting owner UAT) removed the four-slot ceiling: the payload is the complete zone list under stable canonical ids, an enabled fifth/sixth zone is validated like any zone and gets its own card (source label), is plotted by the same generic loop, is evaluated by the backend through a generic `zones` request parameter and is included in Fit Zones; disabled zones are preserved but have no card or boundary; re-Apply replaces the collection (no stale extra zones). The manual form still starts with Zone 1-3 and the Reverse Zone.** Slices 6-8A await owner UAT. `pypdf` is a pinned runtime dependency. See
[RELAY_IMPORT_ARCHITECTURE.md](RELAY_IMPORT_ARCHITECTURE.md).

**Engineering tools and workflow batch (DEC-155 to DEC-165), 2026-10-05.**

- **Waveform/Event Reconstruction toolbars** (DEC-155 to DEC-161): page-level
  Zoom X/Y, Autoscale X/Y, A/B Cursors and t0; Synchronize Sources removed;
  Waveform empty state; ER drag-resizable panels.
- **Analyser (DEC-162).** The "No recording loaded" hint reflects whether a
  recording actually exists; a confirmed-empty workspace publishes an empty
  Engineering Context list. Recording mode availability is still
  `contexts.length > 0`.
- **Playback (DEC-163).** Speeds 0.005x to 4x (nine values); Restart uses the
  registry icon, hydrated by `wwWirePlaybackControls()`.
- **Calculator (DEC-164, DEC-200).** Line / Phase Voltage plus **Power & Current**
  (Current, P-Q-S, Power Factor, **V-I Phasors** — four tabs). Current/P-Q-S/Power Factor
  are frontend-local. V-I Phasors calls `POST /api/v1/calculator/power/single-phase`
  (DEC-200, Slice 1); backed by `app.domain.power_calculation` (DEC-200, Slice 0).
  Generic V<sub>LL</sub> subscript in the shared formatter from DEC-164.
- **Branding (DEC-165).** Favicon, Compliance Voltage and Calculator icons
  come from owner SVG assets through the registry.
- **Test conventions worth knowing.** Static tests locate shared CSS rules
  by selector text (wrap new selectors in `:is()`); never run two
  Playwright invocations at once (shared ports 8000/8101).

**Event Reconstruction (DEC-123 to DEC-132) — Slices 0–3E + Grouped and Combined Views.**

- **Rule (DEC-128).** Waveform continues to use its existing Time Group
  model. Event Reconstruction uses independent imported event/record
  identities as its atomic members. Timestamp overlap alone never merges
  Event Reconstruction members. One record = one imported source (a
  COMTRADE CFG+DAT pair, a BEN file, a converted CSV/Excel file);
  `record_id` is its `source_id`.
- **Frontend (Slices 0, 2, 2A).** A main-menu entry immediately after
  Waveform opens `#pageEventReconstruction`.
  - Its left panel is the reconstruction-member workflow, driven only
    by the Event Reconstruction API:
    - **Records** listed chronologically, one row per imported record
      (overlapping recordings are separate rows); ineligible ones show
      the backend reason and have no Add;
    - add/remove members, "Make reference", ms corrections (Set/Reset),
      all per record;
    - a member whose recording was removed is stale: its correction is
      shown "kept, not applied" and it is resolved with "Remove stale
      members" (no re-confirmation, nothing is transferred);
    - large-gap warning notices between records, and Clear with a
      confirmation.
  - Each current member expands into the Waveform channel hierarchy
    (DEC-126), **analog-only** (DEC-127): Recording → Analog Channels
    (engineering type) / Calculated Channels (under their timing-parent
    recording), using the same grouping helper and name/colour cells. No
    digital channels.
    Names and colours are inherited read-only from Waveform; there is no
    rename/colour editing. Row/"Include all" selection is Event
    Reconstruction's own local visibility (`wwErState.selectedChannels`,
    keyed by record), never `ww.displayed`. Stale members show no tree.
  - **Plotting (Slice 3C).** The "Reconstruction Timeline" canvas plots
    every selected analog channel of the current records:
    - **Grouped Measurement View (DEC-131)**: one panel per display axis
      (engineering quantity + normalized unit, resolved by the backend's
      `resolve_display_axis()` and exposed as `display_axis_*` on the
      channel APIs). For example Voltage (kV), Active Power (MW),
      Frequency (Hz).
      - Compatible channels share a panel across records, native and
        calculated alike; each trace keeps its own timing, fetch and
        envelope.
      - V vs kV and Active vs Reactive Power never share.
      - Panels follow Waveform's engineering-type order; traces follow
        the browser order.
      - The one-panel-per-channel scaffold is retired;
    - **Combined Multi-Axis View (DEC-132)**: the Grouped/Combined
      toggle switches to one 420 px panel holding every selected
      channel, with one Y axis per display axis.
      - Axes and their traces are exactly the Grouped panels, in the
        same order. Placement is left, right, then alternately
        left/right, pushed outward by Plotly with automatic margins; no
        maximum.
      - Above 4 axes an advisory notice suggests the Grouped view.
      - Autoscale Y and Reset scale each axis on its own. An axis with
        no visible samples keeps its title and shows no tick values.
      - The legend is per trace, grouped by axis. One A/B cursor overlay;
        values stay in the tree.
      - Switching modes keeps records, channels, definition, cursors,
        the X viewport, Fit All and drag mode; Y is autoscaled on entry,
        and valid fetched data is reused;
    - engineering units only;
    - one shared relative reconstruction-time X axis;
    - Fit All as the initial view.

    Data comes through the shared visible-range fetch, with the same
    point budget and min/max envelope as Waveform, mapped by the
    backend's `total_reconstruction_offset_s`. One local plotting origin
    per canvas keeps Plotly's numbers small, so precision does not
    depend on Plotly internals. Names and colours are re-resolved from
    Waveform on every render.

  - **Navigation (Slice 3D, DEC-129).**
    - Box Zoom and Pan are X-only (no Y change on any panel), in Event
      Reconstruction's own drag mode.
    - **Individual Y-axis drag zoom (DEC-134).** Dragging one Y axis's
      own scale changes that axis only: one Grouped panel, or one
      Combined display axis. Plotly-native: the middle pans, an end
      zooms, a double-click autoranges that axis.
      - The dragged range is manual. It survives X navigation, Fit Record
        and a channel joining its axis.
      - Autoscale Y clears the current mode's manual ranges; Reset (Fit
        All plus Y) clears both modes'.
      - Y state is per view mode and keyed by display axis.
    - Zoom In and Zoom Out use Waveform's shared step with the centre
      kept. Zoom Out and Pan never leave Fit All, and Zoom Out is
      disabled at Fit All.
    - Reset Time View = Fit All, then Y autoscaled on every panel; a
      double-click does the same.
    - Autoscale Y works on every panel independently. Otherwise Y keeps
      its range through X navigation, and an empty panel's stale range
      clears.
    - A reference or correction change rebases a zoomed window, so the
      same physical segment stays in view (clamped to the new Fit All).
    - A Fit All span notice names the record or group when one gap is
      ≥ 3600 s and ≥ 90 % of Fit All. It is advisory only.

  - **A/B cursors (Slice 3E, DEC-130).**
    - Global cursors in reconstruction time, one each, drawn on every
      panel; dragged on any panel; kept inside Fit All.
    - The readout shows A, B and Δt with µs digits (relative time only).
    - Each plotted channel's nearest real sample at A and B (no
      interpolation) and Δ appear in the left channel tree's Cur A /
      Cur B / Δ columns (Waveform's sidebar pattern). The panels show
      only the lines. Outside a record's data it says "No sample"; a
      recorded gap says "Unavailable".
    - Calculated channels use their timing parent.
    - Cursors rebase with the reconstruction zero (reference change,
      reference correction), keeping the physical instant. A correction
      on any other record leaves them in place.
    - Zoom, pan, Reset, selection changes and record removal never move
      them.

  - **Fit Record (mixed-duration navigation, DEC-133).**
    - Clicking a member's header makes it the **active navigation
      record**. It is shown by a tinted header with an accent edge and
      ring, and is distinct from the reference: e.g. reference BTGH,
      active BAHS.
    - Initially it is the reference record. Removing that record clears
      it, and no other record is chosen automatically.
    - "Fit Record" sets the common X viewport to the record's backend
      extent (member `start_s`/`end_s`) in Grouped and Combined.
    - It changes X only: Y and cursors stay, and time is never
      compressed. Fit All and Reset are unchanged.
    - It is disabled, with the reason in its tooltip, when there is no
      usable target, including when none of the record's channels is
      plotted.

  - **Relative / Absolute time display (DEC-135).** A toolbar control,
    "Time [Relative | Absolute]", labels only.
    - Reconstruction seconds stay internal.
    - Absolute = reference recorded start + reference correction + r
      (backend `reconstruction_zero_time_utc`), shown in the display
      timezone (DEC-122).
    - Reference switches never change a sample's absolute time; a
      correction shifts its record.
    - Adaptive calendar ticks, with the date at the first tick and where
      it changes; µs hover and cursor readouts. Nothing is refetched on a
      switch.

  - **Annotations (DEC-136, DEC-137).** Waveform's four tools — Text
    Note, Callout, Maximum Peak, Minimum Peak — and its Annotations
    manager, over Event Reconstruction's own backend-stored state (never
    Waveform's, never Time Groups).
    - Text Notes are reconstruction-level: rebased with a reference
      switch or reference correction, fixed under a non-reference
      correction.
    - Callouts and Peaks are attached to one channel and follow their
      record's corrections (the same physical sample); Peaks measure the
      targeted channel over the visible range, live.
    - Grouped and Combined draw them on the right trace and Y axis;
      Relative/Absolute changes only their time text.
    - The toolbar uses Waveform's Annotate split-menu and Annotations
      button (identical icons and tooltips); Fit Record is an icon tool.
      Standing principle (DEC-139, app-wide, not Event-Reconstruction-only):
      common tools across Powerwave pages share iconography, tooltip
      wording and compact button styling; page state and workflow stay
      page-owned. Event Reconstruction's toolbar is now one single global
      header (`#wwErToolbar`, DEC-141) — its Reconstruction Timeline
      canvas has no toolbar of its own any more; see the global icon
      system entry below.

  - **Per-Unit Display (DEC-138).** "Units [ENG | PU]", Engineering by
    default; display only. Waveform owns per-unit configuration; Event
    Reconstruction consumes the backend's resolved basis (GET
    …/per-unit-resolution) and the existing endpoints' pu values — never
    a base, √3 or conversion of its own, never a settings write.
    - Configured channels plot in pu on quantity-aware axes (Voltage (pu),
      Current (pu), … in Grouped and Combined); Power / Frequency stay in
      engineering units, as in Waveform.
    - A channel without a basis stays selected and reads "PU unavailable"
      (tree badge, notice, cursor cells "PU n/a"); it is not plotted.
    - Y state is per unit mode; cursors, Callouts and Peaks keep their
      samples and show the current unit's value.
    - Settings changed in Waveform are read again on the next visit.

  - **Global icon system (DEC-140, app-wide), toolbar composition
    (DEC-141, app-wide), owner-approved SVG assets (DEC-143, app-wide),
    Box Zoom retirement (DEC-144/145, app-wide) and dedicated zoom-axis
    icons + fit/scale-view grouping (DEC-146/147, app-wide).** One
    shared icon registry (`WW_TOOL_ICONS`); every common tool lives in
    one global header (`#wwErToolbar`), ordered families — the
    Reconstruction Timeline canvas has no toolbar of its own. Icons are
    owner-supplied physical SVG files under `frontend/assets/icons/**`,
    rendered via a CSS `mask-image` (themes correctly regardless of a
    file's own internal colour). Every tool group (Pan, Time Display,
    View Mode, Unit Mode, the fit/scale-view group) is a row of
    individual compact buttons with a strict 2px gap within one family
    — never a joined/segmented pill. Unit Mode (ENG/PU) is an icon pair
    (`engineering_unit.svg`/`per_unit.svg`), the former "Units" text
    label removed. **Box Zoom is retired** — Pan is the only plot-area
    interaction mode (no toggle button; `grab`/`grabbing` cursor
    feedback over the plot area instead). "Reset Time View" is renamed
    "Autoscale X" and (DEC-149) is now strictly X only — the "also
    autoscales every panel's Y" side effect it inherited from Reset
    Time View is removed; Autoscale X and Autoscale Y are each
    single-axis, matching their own names. **Zoom X/Y In/Out** (`ZOOM_X_IN`/`_OUT`,
    `ZOOM_Y_IN`/`_OUT`) each now has its own dedicated owner icon
    (DEC-146) instead of sharing a plain zoom-in/zoom-out pair — the
    former plain `ZOOM_IN`/`ZOOM_OUT` and the unwired scope-only
    `ZOOM_HORIZONTAL`/`ZOOM_VERTICAL` keys/files were removed as dead.
    **Autoscale X, Autoscale Y and Fit Selected Record** sit together
    in one "fit/scale view" toolbar group (DEC-147, amending DEC-145's
    narrower Autoscale X/Y-only pairing) — `[Autoscale X][Autoscale Y]
    [Fit Selected Record]`, each its own individual button.
    **`engineering_unit.svg`/`per_unit.svg` artwork was refreshed**
    (DEC-148) — same filenames, same registry mapping, asset-only.
    **Waveform now shares this same tool language too** (DEC-150) —
    its own Unit Mode is the identical icon-pair pattern (no more text
    dropdown), its per-Time-Group canvas toolbar has the same 2px/
    hairline-separator geometry Event Reconstruction's header already
    had. **The Analysis page's own 5 analyzer-type icons** (Overcurrent/
    Impedance Locus/Distance Protection/Phasor/Sequence Components,
    DEC-152) are owner assets through this same registry now too.
    **Panel-header tools that a page can never support are hidden, not
    disabled** (DEC-154, reversing DEC-141's own opposite instruction
    for the same controls — flagged in DEC-154's own "Open" item): a
    tool the page genuinely supports but is temporarily unavailable at
    runtime is unaffected, still rendered and disabled as before.
    **Waveform's own top toolbar no longer hides when the workspace is
    empty** (DEC-155, implemented and tested, owner-reviewed 2026-10-05 and committed) — matching Event Reconstruction's own `#wwErToolbar`,
    which was never hidden either; a persistent panel-header shell
    (`#wwEmptyWorkspaceHeader`, reusing Event Reconstruction's own
    canvas-header classes verbatim) plus a state-aware empty-state
    message ("No recordings loaded..." vs "Select channels...") take
    over showing "nothing to look at yet". **Waveform gains its own
    page-level Y Zoom In/Out pair** (DEC-156, implemented and tested,
    owner-reviewed 2026-10-05 and committed) — `#wwZoomYInBtn`/
    `#wwZoomYOutBtn`, targeting the pre-existing `wwActivePanel()`
    resolver (Waveform has exactly one Y axis per panel, so "active
    axis" and "active panel" are the same thing), reusing Event
    Reconstruction's own step-zoom factors/semantics via a newly
    extracted shared `wwStepZoomYPanel()` core. **Event Reconstruction's
    top toolbar is now reorganized to match Waveform's own left/right
    structure** (DEC-157, implemented, live-verified in the browser,
    and tested; owner-reviewed 2026-10-05 and committed) — the SAME
    `.toolbar-spacer{flex:1}` mechanism Waveform's own toolbar already
    used pushes Event Reconstruction's View Mode group (Grouped/
    Combined) flush to the right edge, mirroring Waveform's own
    Grouped/Separate/Custom + Split View placement; every other
    control keeps its left-aligned relative order. **Waveform's own
    per-Time-Group local toolbar model is retired for Zoom X, Autoscale
    X/Y and A/B Cursors** (DEC-158, implemented and tested, owner-reviewed 2026-10-05 and committed) — all four moved to the page-level
    `#wwToolbar`, joining Zoom Y (DEC-156). Zoom X, Autoscale X and A/B
    Cursors share ONE "active Time Group" concept
    (`wwActiveTimeGroupId()`, derived from `wwActivePanel()`) so none
    can silently disagree about which Time Group is targeted.
    **Autoscale Y shares Zoom Y's own exact single-axis target instead**
    (owner correction, same day) — `wwActivePanel()` directly, via the
    new `wwAutoscaleYPanel(panel)`, restoring autorange for only the
    selected axis, never every panel in the Time Group (the deleted
    `wwAutoscaleYForGroup(groupId)`'s own former behaviour). Only t0 and
    Synchronize Sources remain genuinely local. **A "Y: &lt;axis&gt;"
    target readout** (`#wwYAxisReadout`, reusing Event Reconstruction's
    own `.ww-er-active-axis-readout` class/wording verbatim) sits
    beside Zoom Y, reading the SAME `yZoomPanel` variable Zoom Y and
    Autoscale Y already resolve — one shared source of truth, no second
    resolver. **Toolbar follow-up (DEC-159, implemented and tested, owner-reviewed 2026-10-05 and committed)**: a double-wide gap between
    Time Display and Unit Mode (caused by two `.ww-toolbar-sep`
    hairlines left adjacent around the hidden, feature-flagged
    `#wwDetectEventBtn`) is fixed by toggling the trailing separator
    together with the button; Per-Unit Settings now uses the
    owner-supplied `pu_settings.svg`; "Clear Waveforms"
    (`#clearWorkspaceBtn`, the feature the owner calls "Delete
    Waveform" — confirmed never removed, just not repositioned during
    the migration) moves from the right side to the left operational
    group, now disabling instead of hiding when there is nothing to
    clear, using the owner-supplied `clear_waveforms.svg`. See
    [POWERWAVE_ICON_SYSTEM.md](POWERWAVE_ICON_SYSTEM.md). **Waveform
    toolbar refinement (DEC-161, implemented and tested, owner-reviewed 2026-10-05 and committed): t0 is no longer among the
    genuinely-local controls** — "Set Cursor A as t=0"/"Clear t=0"
    moved to the page-level `#wwT0Btn`, beside `#wwCursorModeBtn`, using
    the SAME `wwActiveTimeGroupId()` targeting model; its own existing
    semantics (Cursor A of the resolved Time Group only) are unchanged.
    **"Synchronize Sources" is removed from the Waveform UI outright**
    (not merely hidden) — its modal had exactly one caller (the
    per-Time-Group `.ww-tg-sync-btn`, itself removed in the same
    change) and no other workflow reached it; the underlying automatic
    synchronization-state fetch/apply/sidebar-badge mechanism this
    modal only ever let an engineer EDIT is untouched. Nothing
    genuinely local remains in `.ww-tg-toolbar` now except its
    pre-existing hidden "Fit Selected Record" stub.
  - **Active Y-axis target (DEC-142).** The explicit target
    (`wwErState.plot.activeAxisKey`, a stable display-axis key, never a
    Plotly axis number) the global Zoom Y In/Out buttons act on. Set by
    clicking a Grouped panel's header or a Combined axis's legend
    heading, or any direct interaction with a Y axis's own scale
    (DEC-134's existing pan/end-zoom/double-click-autoscale drag,
    unchanged). Exactly one axis auto-targets; several stay untargeted
    until chosen. Carries over Grouped <-> Combined unchanged; re-maps
    by physical quantity (or clears) across Engineering <-> Per Unit.
    Toolbar Y Zoom In/Out step only the active axis, by Waveform's own
    ±20%/25% factors. Autoscale Y, Reset, Fit Record, X navigation,
    cursors and annotations are all unaffected.

    **Panel height is now drag-resizable (DEC-160, implemented and
    tested, owner-reviewed 2026-10-05 and committed)** — both Grouped and
    Combined panels gained a resize handle, reusing Waveform's own
    `.ww-resize-handle`/drag mechanics as a pattern (parallel
    `wwEr*`-prefixed functions, not called by reference). 180 px/420 px
    remain each mode's own DEFAULT height only, used for a genuinely
    new panel key; a user-resized height is session-local
    (`wwErState.plot.panelHeights`) and survives axis interaction, zoom,
    cursor change, unit-mode switch and theme change — the unit-mode
    case required deriving a separate, mode-invariant persistence key
    (`wwErPanelHeightKey()`, off the backend's own mode-invariant
    `*_display_axis_quantity`) rather than reusing `spec.key`, whose own
    backend-provided `*_display_axis_key` genuinely differs between
    Engineering and Per Unit for the same logical axis. Resize never
    touches X/Y range, cursor, channel membership or annotation state.

    Not yet built: an overview navigator (deferred until Fit Record
    UAT); a dedicated end-zoom hit-region ergonomics enhancement (only
    if UAT still finds direct drag insufficient after DEC-142).
  - It never reads or writes the Waveform `ww` state, panels or
    viewports.
- **Backend.**
  - Eligibility per record: `recorded_absolute` only in V1
    (`time_of_day_not_supported`, `no_absolute_time_reference`).
  - Placement from recorded start timestamps plus a per-record manual
    correction stored independently of the reference, so a reference
    switch never changes alignment or stored data.
  - Waveform Synchronise Sources corrections are neither read nor
    applied.
  - Members are identified by `record_id`. A removed record reads as
    stale and its correction is frozen. A removed reference withholds
    every placement and is never re-picked automatically.
  - Pairwise overlap/gap relationships between records, and an advisory
    large-gap warning at `>=` 3600 s (central configuration; never a
    rejection).
  - API under `/api/v1/workspaces/{id}/event-reconstruction`: `records`,
    `definition`, `definition/reference`,
    `definition/records/{record_id}/correction`.
  - State is in-memory and cleared with the workspace. A definition made
    under the superseded Time Group model must be recreated; there is no
    migration.
- **Waveform Time Group, Synchronise Sources and placement behaviour is
  unchanged.** Event Reconstruction does not use Time Groups or
  Synchronise Sources at all; it shares only the pure timestamp helpers.
- **Renderer: Option B approved (DEC-127).**
  [EVENT_RECONSTRUCTION_RENDERER_DESIGN.md](EVENT_RECONSTRUCTION_RENDERER_DESIGN.md)
  has the design.
  - Slice 3A extracted the shared Waveform renderer helpers (fetch core,
    offset arithmetic, trace/layout/panel markup, step-zoom/clamp/cursor
    arithmetic); Waveform behaviour is identical.
  - Slice 3B added per-source timing to the definition response
    (`source_timings`: `within_record_offset_s`, which is 0 for every
    current record; `reconstruction_record_offset_s`; the total; mapped
    start/end; null for stale state). It also added the one frontend
    mapping pair (`reconstruction_x = source_elapsed +
    total_reconstruction_offset_s`).
  - Slice 3C is the first plotted reconstruction. The WebGL float32
    risk was checked: Plotly 3.7's scattergl keeps 0.2 ms spacing even
    at +30 days (hi/lo position split), but its own auto tick labels
    degrade at large offsets. Event Reconstruction plots against a local
    origin with its own reconstruction-time ticks, so neither matters.
- Still open:
  - `[OPEN / UAT]` mixed-duration / mixed-sampling-rate navigation and
    the initial viewport. Fit All keeps time physical, so a short fast
    record can be a sliver, and one wrong-event record can make every
    trace sub-pixel (named by the Fit All span notice).
    - Fit Record (DEC-133) is the first remedy, still to be UAT'd in
      real workflows.
    - Whether an overview navigator is still needed is decided after
      that UAT;
  - colour collisions inside a grouped panel or on the combined panel,
    including across its axes (Waveform's 6-colour palette; owner
    decision needed for any disambiguation);
  - legend crowding with very many traces (101 YGPN channels fill most
    of the combined canvas);
  - Plotly 3.7 renders only `{ text }` axis titles, so the shared panel
    layout's X title and the Grouped panels' unit Y title are not shown
    (pre-existing, Waveform included; reported in DEC-132, not changed);
  - BEN unit code 63 is now validated as VAr (BEN32 `.prn` evidence).
    `R.POWER` channels import as `Mvar` reactive power and share one
    "Reactive Power (Mvar)" panel/axis. A still-unknown quantity's axis is
    titled after its channel ("Unknown quantity — CHANNEL X");
  - the final manual left/right synchronization UX (Slice 4);
  - the final grouped and multi-axis visualization (Slices 6A/6B).

```text
Upload Recording -> format "BEN" -> native BenProvider -> Fast or Slow SubBen
  -> DisturbanceRecord -> normal Powerwave workflow
```

- **Owner UAT passed (2026-10-01): "BEN integration is working as
  expected and the feature is accepted for merge."** It covered:
  - `.ben` upload through the normal Upload Recording flow;
  - Fast SubBen and Slow SubBen loading;
  - BEN and matching BEN32 COMTRADE timestamp alignment (one Time
    Group, 0.0 s placement);
  - consistent Malaysia-local display time;
  - waveform plotting and the normal recording workflow;
  - rejection of unsupported older BEN layouts.
- **Scope of the UAT.** It applies to the validated BEN32 SubBen layout
  family only (header `2a ff … / 06 ff`), not to every historical BEN
  variant. Older layouts (BPHE/GPTH, header byte `28`) and any
  unvalidated variant are rejected with `unsupported_ben_variant`.
- **Behaviour.** Parsing is native: no BEN32 runtime and no temporary
  COMTRADE. Sampling rate, channel counts and stride come from each
  file. Analog, calculated (Hz/MW) and digital channels are scaled to
  engineering units. Slow unavailable samples are `NaN`. Duplicate
  analog/digital names keep their own identity.

| Concern | Rule |
|---|---|
| Source timezone | Naive engineering timestamps are read as Asia/Kuala_Lumpur; a declared offset wins (DEC-121). |
| Canonical | UTC. The API adds `start_time_utc`/`trigger_time_utc`; the stored `start_time` is unchanged. |
| Display timezone | Asia/Kuala_Lumpur, applied in the frontend via `wwFormatEngineeringTimestamp()` and the Absolute anchor `wwRecordingDisplayStartTime()` (DEC-122). |

Deferred follow-ups (`[OPEN]`, not blockers):
- older BEN layouts (BPHE/GPTH);
- a user- or project-selectable display timezone;
- deployment wiring for `displayTimezone` (the container entrypoint does
  not emit it; the default applies), and `DEFAULT_SOURCE_TIMEZONE` is a
  constant, not a setting;
- BEN bay/feeder and channel ids in the UI (kept in provenance only);
- nominal frequency in the UI or configuration (BEN upload uses the
  shared 50 Hz default; the API accepts `nominal_frequency_hz`);
- FLOAT32/BINARY32 COMTRADE DAT;
- any broader channel-metadata redesign;
- the COMTRADE path still scales BEN32's legacy 99999 "unavailable"
  value to 99.9995 Hz; the BEN path gives `NaN`.

See [BEN_FORMAT.md](BEN_FORMAT.md).

Earlier, on **2026-09-30** — **Calculator phase-to-neutral
notation (DEC-117 Amendment 3).** Line / Phase Voltage shows
V<sub>RN</sub> (plain `VRN`), never V<sub>R</sub>-N. That covers the
inputs, formula, diagram and Balanced L-N label; angles stay
V<sub>R</sub>. The shared formatter gained voltage-only
`AN|BN|CN|RN|YN`, derived from the phase display map. Display only;
awaiting owner UAT.

Earlier the same day, two completed work streams were
integrated into `main` together (both awaiting owner UAT):

**Phase currents follow the context phase display convention (DEC-118
amendment, 2026-09-30).** An R/Y/B bay's currents show
I<sub>R</sub>/I<sub>Y</sub>/I<sub>B</sub> (plain `IR`) in Phasor and in
every Related Waveforms current trace; an A/B/C bay or a fallback context
shows I<sub>A</sub>. It uses the same map, with no second detector.
Canonical `Ia/Ib/Ic`, sequence I<sub>1</sub>/I<sub>2</sub>/I<sub>0</sub>,
source names and generic selectors are unchanged. Frontend-only.

**Channel engineering identity resolver for deterministic bay/group
detection (2026-09-28).** Engineering Context
detection and Measurement Group detection now share
`app.domain.channel_engineering_identity` for deterministic role-token
interpretation while retaining separate grouping semantics. The resolver
separates engineering type, phase, representation, context/bay hint,
evidence and conflict flags; uses structured metadata/unit semantics
before name grammar; supports prefix-role channels such as `UR JMHE NO1
(kV)` and `IR JMHE NO1 (kA)`; and marks conflicts such as Voltage-like
`UR` on a Current/kA channel `needs_review`, never silently choosing one.
It keeps the 2026-09-27 KPDN2 rule below (name labels are the display
labels when they agree with structured `ph` phases). Backend/tests/docs
only.

Earlier, on **2026-09-27**, the **DEC-118 regression fix
(owner UAT, KPDN2).** R/Y/B-named channels whose COMTRADE `ph` field
says A/B/C now display R/Y/B (V<sub>RY</sub>, `KPDN2 VRY`). Before, detection
stored `ph` as the engineer-facing `original_phase_label`. Phases stay
canonical from `ph`. The name labels are used only when they agree for
the whole bay, and a lone "B" is still never evidence. Backend detection,
tests and docs; awaiting owner UAT.
Earlier the same day, **Composed-label word spacing
(owner UAT, DEC-117 update).** Names and sentences that mix words with
rich symbols are one inline unit, `wwRichLabelHtml()`, so spacing
survives flex/grid layouts. This fixes "Default ContextV<sub>AB</sub>"
in the Calculated Channels success banner. Readable operation text uses
`RMS (…)`/`Abs (…)`, including new default names; stored names are
unchanged. Frontend/tests/docs only; awaiting owner UAT.
Earlier, on **2026-09-26**, **DEC-118: context-specific
phase display convention.** Context-specific engineering notation
follows the phase convention of its own Measurement Group / Engineering
Context. An R/Y/B bay shows V<sub>R</sub>, V<sub>RY</sub> =
V<sub>R</sub> − V<sub>Y</sub> and new default names `KPDN1 VRY`. An
A/B/C bay in the same workspace keeps V<sub>A</sub>/`MCRS VAB`.

- **One authority.** `phase_identity.resolve_phase_display_convention()`
  derives the convention on read from resolved phases plus source labels.
  It is exposed as `phase_display` on Engineering Contexts, L-L readiness
  and Compliance measurement.
- **No guessing.** A lone `VB`, mixed/unlabelled phases, and L1/L2/L3
  (display `[OPEN]`) use the canonical A/B/C fallback.
- **Unchanged:** canonical values (`Va`, `phase_member`, `member`), the
  arithmetic, generic wording, sequence symbols, source/custom names and
  existing channels.
- **Applied to:** Calculated Channels L-L, Phasor, Related Waveforms and
  the Compliance resolved measurement.

Standing rule: AGENTS.md rule 9. Awaiting owner UAT.
Earlier the same day, **Playback Cursor visual
ownership (DEC-085 update)**: Waveform no longer renders the green
Playback Cursor. It had appeared after visiting an Analysis page first,
because an analyzer's claim of the shared clock re-armed the Waveform
overlay. The shared `wwPlayback` time/state is unchanged; the
visualization is Analysis-owned. Awaiting owner UAT.
Earlier the same day, **DEC-117 (Amendment 2)**: all
system-owned electrical symbols share one formatter,
`wwElectricalSymbol*()`, and two CSS rules (`.ww-electrical-symbol`,
`.ww-electrical-sub`). Covered: phase, line-to-line and sequence voltage
(V<sub>A</sub>, V<sub>AB</sub>, V<sub>1</sub>) and sequence current
(I<sub>2</sub>). Rich surfaces use true subscripts, verified by glyph
measurement; the plain fallback is `VA/VAB/V1/I2`; underscore forms are
banned by a structural guard. Source, editable, custom, phase-metadata
and internal values stay plain. Phase currents `Ia/Ib/Ic` are
unformatted by owner decision. It is a mandatory convention (AGENTS.md);
awaiting owner UAT.
Previously,
on **2026-09-25**: **DEC-116**: per-unit base
selection now follows one representation rule on both the Measurement
Group and Source Default paths. Generic multi-input Voltage arithmetic,
and its unary descendants, are always `base_required`. Semantic L-L
outputs keep the L-L base (awaiting UAT). Earlier the same day, the
Calculated Channels
**Preview** now plots every *visible* calculated channel, with selection
driving only details (owner UAT correction, DEC-047 update; awaiting
UAT). Earlier the same day, the **Line-to-Line Voltage**
Calculated Channel operation (DEC-115) was implemented and is **awaiting
owner UAT**. See its entry under
[Implemented capabilities](#implemented-capabilities) and
[LINE_TO_LINE_VOLTAGE.md](LINE_TO_LINE_VOLTAGE.md). The previous update
(2026-09-20) fixed a production race: toggling a channel display
immediately after opening a just-uploaded recording could wipe the whole
channel sidebar and show a misleading "Could not reach the backend"
message.
**Event Playback
([DECISIONS.md — DEC-085](DECISIONS.md#dec-085--event-playback-is-a-top-level-capability-with-one-authoritative-frontend-only-playback-controller-owning-workspace-time-for-at-most-one-active-time-group-at-a-time-future-analysis-overlays-must-consume-it-never-build-an-independent-playback-clock),
its own 2026-09-11 revision) is implemented as a shared, reusable
WORKSPACE CAPABILITY — never a standalone top-level page.** Following
owner UAT of the original Slice 1/2 controls (Play/Pause/Resume/
Restart/speed/seek all signed off) and subsequent workflow discussion,
the owner reversed Playback's original top-level-menu placement: **no
`Playback` main-menu item or page exists** (removed outright — no
`Analysis` menu was created in its place either). ONE authoritative,
frontend-only Playback Controller (`wwPlayback`, `frontend/index.html`)
owns the current playback time for at most ONE active Time Group at a
time — pressing Play on a different Time Group's own toolbar cleanly
stops the previous one, never two simultaneous `requestAnimationFrame`
loops; every source/channel in that group shares the same playback
time, channels are never independently played. Canonical coordinate is
**workspace time** (the same coordinate `ww.viewport`/Cursor A-B
already use); `t=0`/Time Mode affect display only (reuses
`wwFormatCursorPointTime()` verbatim, no new clock). Playback range is
the active Time Group's own full union extent
(`wwDeriveTimeGroupBounds(groupId)`, the existing DEC-037 function).
Timing is `requestAnimationFrame` + a `performance.now()` wall-clock
anchor, recomputed fresh every frame. The **Playback Cursor is
architecturally separate from Cursor A/B** — its own dedicated DOM
overlay (`.ww-tg-playback-cursor-overlay`), reusing Cursor A/B's
pixel-conversion primitives but never touching
`ww.timeGroupCursorState`. Digital-channel state at the current
playback time resolves entirely from already-loaded local transition
data (zero backend requests per frame). A fixed seven-value speed
selector (0.05×/0.10×/0.25×/0.5×/1×/2×/4×, default 1×, never free-entry
— extended below 0.25× on 2026-09-12 for slow engineering-event/fault
inspection — ONE controller-wide `wwPlayback.speed`, persists across Play/Pause/
Restart/seek) and a seek scrubber (a native `<input type="range">`,
the dedicated seek mechanism — never a drag on the Playback Cursor
itself, never Cursor A/B; suspends the clock during a drag/keyboard
gesture, re-anchors and resumes automatically on release only if it
was playing before, otherwise lands "paused"; selects a TIME only,
never fabricates/interpolates engineering data) round out the everyday
transport. **Playback CONTROLS are Analysis-only (owner product
decision, 2026-09-12) — the raw Waveform Time Group toolbar no longer
mounts them at all**, reversing the earlier "waveform toolbar is
Playback's built-in consumer" shape (see [DECISIONS.md — DEC-085's own
"Update (2026-09-12)"](DECISIONS.md#dec-085--event-playback-is-a-top-level-capability-with-one-authoritative-frontend-only-playback-controller-owning-workspace-time-for-at-most-one-active-time-group-at-a-time-future-analysis-overlays-must-consume-it-never-build-an-independent-playback-clock)
for the full record). The everyday transport is a shared, reusable
control-surface API — `wwCreatePlaybackControlsHtml()` (markup factory),
`wwWirePlaybackControls(containerEl, groupId)` (wiring),
`wwSyncPlaybackControls(containerEl, groupId)` (state-transition sync),
`wwUpdatePlaybackControlsTick(containerEl, groupId)` (per-tick
refresh) — all four container-parameterized (never an internal "the
Time Group canvas" lookup), mounted today ONLY by Phasor
(`wwPhasorMountPlaybackControls()`); a future engineering-analysis page
(Distance Protection/Overcurrent/Differential, none implemented yet)
mounts the exact same markup/wiring/sync into its own container and
subscribes via the existing `wwPlaybackOnTick()` seam for its own moving
operating point, without needing to know
`requestAnimationFrame`/`performance.now()`/how the shared cursor works.
**The Playback Cursor visualization is Analysis-owned (owner UAT,
2026-09-26):** Waveform renders **no** Playback Cursor, only Cursor
A/B and the Suggested Event marker. The Time Group canvas keeps a
dormant, always-hidden `.ww-tg-playback-cursor-overlay`, and
`shellSetCurrentPage()` hides every such overlay on each page change.
Shared playback time/state still carries across pages unchanged.
**Frontend/session state only — no backend Playback
endpoint exists or was added**; state resets on `wwClearWorkspace()`
(both "Clear workspace" and "Start New Workspace", including speed
back to 1×) and whenever the active Time Group's own topology
disappears. Deferred to a later slice (not implemented, not decided
against): Follow Playback, Split View `center_time` integration,
throttled current-value polling, keyboard shortcuts, event sub-range
selection, looping, reverse playback, frame-by-frame stepping, and
every future analysis overlay (impedance/overcurrent/differential/
etc.), which must consume this controller rather than build an
independent clock and which Playback itself must stay ignorant of
(no Va/Vb/Vc, impedance, phasor, or differential knowledge anywhere in
the controller). The full existing Playwright suite
(`browser-tests/playback.spec.js`, 12 tests) passes UNMODIFIED after
the navigation-removal/reusability refactor — the strongest evidence
this was a pure internal reorganization with zero externally-visible
behavior change; `backend/tests/test_frontend_playback.py` (51 static
structural tests) was revised to assert the new reality (no dedicated
menu/page, genuinely container-parameterized reusable functions,
zero duplicated timing/seek logic); full backend regression passes
unchanged. See [Implemented capabilities](#implemented-capabilities)
for the full per-decision rationale (mirrors DEC-085, not duplicated
twice).

**Analysis Guardrail Slice 1 — Engineering Context + durable phase
identity ([DECISIONS.md — DEC-086](DECISIONS.md#dec-086--analysis-guardrail-slice-1-engineering-context-physicallogical-bay-identity-and-durable-canonical-phase-are-established-as-a-new-additive-metadata-layer-kept-fully-independent-of-measurement-groupsper-unit-and-of-no-fixed-value-until-a-later-slices-automatic-analysis-input-resolver-reads-it),
2026-09-11) is implemented as a new, purely additive backend metadata
layer.** `EngineeringContext` (`app.domain.engineering_context`)
identifies a physical/logical bay/equipment — deliberately a SEPARATE
concept from `MeasurementGroup`, which stays a kind-specific
Per-Unit-base-configuration concern; the two coexist independently and
a channel may belong to both. A context is **workspace-scoped, not
source-scoped** — it may span more than one uploaded source/file, since
a physical bay's Voltage and Current channels may legitimately arrive
in separate files for the same event. Membership uses `ChannelRef`
(unchanged shape) plus a separate `EngineeringContextMember` wrapper
carrying durable, canonical phase identity
(`app.domain.phase_identity`: `A`/`B`/`C`/`N`/`AB`/`BC`/`CA`/`unknown`/
`not_applicable`) and provenance
(`engineer_confirmed`/`manual`/`structured_metadata`/
`detected_from_name`/`unknown`, an ordering — never a numerical
confidence score — that guarantees a confirmed/manual assignment is
never silently overwritten). Convention-aware normalization resolves
the genuinely ambiguous raw token `"B"` (canonical B under A/B/C,
canonical C under R/Y/B) from the OTHER phase evidence present in the
same context, never guessing when evidence is absent/conflicting.
Automatic single-source-only detection
(`app.domain.engineering_context_detection`) clusters Voltage AND
Current channels sharing one name-derived root into ONE candidate
context (cross-kind, unlike Measurement Group detection's own
kind-scoped clustering), reuses the exact same
`suggested`/`confirmed`/`needs_review`/`manual` status vocabulary
Measurement Groups already established, and is additive-only/idempotent
— and has a narrow source-local fallback for bare role-only channel
names (`VA`/`VB`/`VC`/`IA`/`IB`/`IC`, plus R/Y/B equivalents) that
creates one neutral "Default Context" when unambiguous; duplicate or
conflicting bare roles still produce `needs_review`, never a silent
choice. A channel already claimed by any existing context is never
reconsidered on a re-run. No completeness requirement and no
engineering-type restriction on membership (a single "Va" is a valid
context; a calculated channel may be a member). New workspace-scoped
REST surface: `GET/POST .../engineering-contexts`, `GET/PATCH/DELETE
.../engineering-contexts/{id}`, `PATCH .../engineering-contexts/{id}/
member-phase`, and the source-scoped, explicit-trigger-only `POST
.../sources/{source_id}/engineering-contexts/suggest` — **no
`/analysis/...` resolver endpoint exists yet**, out of scope for this
slice. In-memory `EngineeringContextRegistry` mirrors
`MeasurementGroupRegistry`'s own lifecycle discipline; removing one
source prunes only the affected members (a context may still have
valid members from other sources) rather than deleting the whole
context. **No frontend changes in this slice** (deliberately deferred —
backend/API capability was the explicit requirement; a minimal UI is
future-slice scope). No `MeasurementGroup`/`ChannelRef`/Per-Unit/
calculated-channel/Playback/Time-Group behavior changed — 111 new
focused tests (`test_phase_identity.py`,
`test_engineering_context_domain.py`,
`test_engineering_context_detection.py`,
`test_engineering_context_registry.py`,
`test_engineering_context_service.py`,
`test_engineering_context_api.py`) plus the full existing regression
suite all pass unmodified. See
[ANALYSIS_INPUT_GUARDRAILS.md](ANALYSIS_INPUT_GUARDRAILS.md) for the
full architecture — the automatic resolver/requirement-definition layer
this foundation was built for is now implemented too, see immediately
below.

**Analysis Guardrail Slice 2 — Analysis Requirements + Automatic Input
Resolver ([DECISIONS.md — DEC-087](DECISIONS.md#dec-087--analysis-guardrail-slice-2-a-small-typed-analysisrequirementrolespec-domain-plus-a-pure-backend-authoritative-resolver-automatically-match-an-analysis-modes-required-engineering-roles-against-one-engineering-contexts-own-membership-role-identity-and-numerical-readiness-are-kept-strictly-separate),
2026-09-11) is implemented on top of Slice 1's foundation.** A small,
typed `AnalysisRequirement`/`RoleSpec` domain
(`app.domain.analysis_requirements`) declares eight representative
Phasor input-role requirements (single-phase A/B/C + three-phase, for
both Voltage and Current) — never a general-purpose rules engine; these
identify which waveform samples a future phasor engine needs, they do
NOT calculate a phasor. A pure resolver
(`app.domain.analysis_input_resolution.resolve_requirement()`) matches
each required role against one Engineering Context's own membership by
`engineering_type` + canonical `phase` **only — never by channel name**;
an unresolved (`unknown`) phase structurally never matches any
concrete-phase role, so "never guess an unconfirmed phase" falls out of
exact-value matching rather than needing a special case. Status
vocabulary: `resolved` (every role maps to exactly one candidate and,
for cross-source roles, a proven-compatible timebase); `needs_configuration`
(role-level diagnostics distinguish `role_missing` from
`phase_identity_missing` from `timebase_incompatible`);
`ambiguous` (more than one candidate matches one role — **never
resolved by preference**, not by raw-vs-calculated origin, name, or
detection confidence; every candidate is returned for the engineer to
disambiguate via Slice 1's own phase/membership-correction endpoints,
which are sufficient — no new override subsystem was introduced);
`not_applicable` (reserved, not reachable by any current requirement).
**Role identity and numerical calculation readiness are kept strictly
separate**: a blank-unit channel still resolves as its role (Powerwave
knows what signal it is) but a whole-resolution `numerically_ready: bool`
flag separately reports readiness; Per-Unit display mode has zero
effect on resolution (the resolver never reads `ww.unitMode` or any
presentation state). Timebase compatibility reuses
`app.domain.calculated_channel.timebases_aligned()` completely
unchanged, applied by the SERVICE layer
(`app.services.analysis_input_resolution_service`) only AFTER role
matching has already narrowed things to one candidate per role — same-
source roles short-circuit instantly, never resamples/interpolates. One
new read-only endpoint: `GET .../engineering-contexts/{id}/
input-resolution?analysis_kind=...&mode=...`, nested under the
Engineering Context it resolves against (mirrors Measurement Groups'
own nested-derived-view precedent) rather than a new top-level
`/analysis/...` router. **No generic frontend UI was built** — the
owner decided the first resolver-driven UI will be Phasor Analysis
itself, to avoid a placeholder that would be immediately replaced; this
slice is backend/domain/API only. Automatic cross-source context
detection remains deferred (Slice 1 stays single-source-only; a
manually-confirmed multi-source context is sufficient to exercise every
multi-source resolver scenario). 40 new focused tests
(`test_analysis_requirements.py`, `test_analysis_input_resolution_domain.py`,
`test_analysis_input_resolution_service.py`,
`test_analysis_input_resolution_api.py`) plus the full existing
regression suite pass unmodified. See
[ANALYSIS_INPUT_GUARDRAILS.md](ANALYSIS_INPUT_GUARDRAILS.md) for the
full architecture, including what's still deferred (frontend UX,
Playback integration, digital-channel roles, Voltage↔Current
association).

**Phasor Analysis Slice 1 — Core Estimator + Selected-Time API
([DECISIONS.md — DEC-088](DECISIONS.md#dec-088--phasor-analysis-slice-1-a-fixed-frequency-one-cycle-trailing-window-rms-fundamental-phasor-estimator-with-an-explicit-guardrail-boundary-and-a-selected-time-only-read-only-api-built-directly-on-the-existing-engineering-context-resolver-foundation),
2026-09-11) is implemented — the first real analysis engine built on
the Slice 1/2 guardrail foundation.** Product definition: an RMS
fundamental-frequency phasor estimated from a sampled Voltage/Current
waveform over one trailing cycle at a FIXED reference frequency —
explicitly not an instantaneous sample, not PMU/synchrophasor-class,
not frequency-tracked. Estimator (`app.domain.phasor.estimate_phasor()`):
`X = (sqrt(2)/N) * sum(x_n * exp(-j*2*pi*f0*t_n))`, `magnitude_rms =
abs(X)`, `angle = arg(X)` — the RMS normalization proven algebraically
and confirmed against independently hand-derived golden values, never
self-referential ones. Window: exactly one trailing cycle, half-open
`(analysis_time - 1/f0, analysis_time]`, reusing `evaluate_rms()`'s own
boundary convention exactly; an incomplete window is explicitly
`unavailable`, never shortened/shifted. **Angle is referenced to one
shared, source-independent absolute-time coordinate computed once per
request — never reset per sliding window** (proven numerically stable
as `analysis_time` advances); a three-phase result additionally derives
a Phase-A-referenced `angle_deg_relative` as a pure display transform
over the authoritative absolute value. Reference frequency: an explicit
override, else every resolved role's own source must agree on
`nominal_frequency` or the result is `needs_configuration`/
`reference_frequency_conflict` — never hard-coded to 50 Hz, both 50 Hz
and 60 Hz validated explicitly; off-nominal behavior (magnitude error,
progressive angle drift) is measured and documented via a closed-form
golden test, never hidden. `PHASOR_MIN_SAMPLES_PER_CYCLE = 8` is a
Phasor-SPECIFIC threshold empirically derived from a 4/8/16/32-
samples/cycle sweep (never blindly copied from RMS's own `=4`) — an
application guardrail based on measured behavior, not a claimed
industry standard. Waveform-form eligibility mirrors `check_rms_
eligibility()`'s own metadata-first/detector-fallback structure, but
STRICTER: both `likely_magnitude_or_rms` and `uncertain` detector
outcomes are rejected outright (no override exists in this slice) — a
deliberate revision of the original audit's own earlier "allow
uncertain with a warning" suggestion, corrected after re-examining what
the real RMS precedent actually does. Integrates the unchanged Slice 2
resolver as the sole authority: any non-`resolved` status is returned
verbatim, with zero name-based channel search/phase remapping/cross-
context borrowing. Engineering units only (no Per-Unit `unit_mode` in
this slice); selected-time-only (one phasor per request, never a
time series, never persisted). One new read-only endpoint: `GET
.../engineering-contexts/{id}/phasor?analysis_kind=...&mode=...&
analysis_time=...&reference_frequency_hz=...(optional)`. Measured
performance on a representative 20 kHz/10 s (200,000-sample) source:
~0.8 ms/call for the pure estimator, ~19 ms/call for the full service
(resolver + waveform-form detector fallback), ~33 ms/call full HTTP
round trip — all comfortably fast for an on-demand request; no
caching/precomputation introduced. **No Playback integration, no real
protection analysis (Distance/Overcurrent/Differential/Sequence
Components)** — explicitly out of scope for this slice (frontend/the
Analysis menu were out of scope for Slice 1 specifically and are now
implemented by Slice 2, immediately below). 55 new focused tests (`test_phasor_
domain.py` 30 — golden RMS/angle/three-phase/50-60Hz/moving-analysis-
time-stability/off-nominal-frequency/edge-of-recording/invalid-samples/
irregular-sampling/sampling-density-study vectors, `test_phasor_
analysis_service.py` 18, `test_phasor_analysis_api.py` 7 — including a
real hand-written ASCII-COMTRADE upload carrying a known three-phase
sinusoid through the full HTTP stack) plus the full existing regression
suite pass unmodified. See [PHASOR_ANALYSIS.md](PHASOR_ANALYSIS.md) for
the full architecture.

**Phasor Analysis page (`Analysis > Phasor Diagram`) is implemented and
is BAY-CENTRIC, not Quantity/Mode-centric** — see
[PHASOR_ANALYSIS.md](PHASOR_ANALYSIS.md) for the full architecture and
[DECISIONS.md — DEC-089](DECISIONS.md#dec-089--phasor-analysis-slice-2-analysis-is-a-new-permanent-top-level-menu-hosting-a-growing-family-of-engineering-analyzers-phasor-is-the-first-rendering-the-existing-slice-1-backend-as-a-static-selected-time-page-with-a-lightweight-svg-diagram-never-reimplementing-backend-engineering-rules)
(base entry, 2026-09-11) and its own "Update (2026-09-12)" section (the
bay-centric redesign) for the approval history. `Analysis` is a
PERMANENT top-level main-menu destination (`#mainNavAnalysisBtn`, after
Calculated Channels; sidebar tooltip/label read "Phasor Diagram", the
page's own `<h2>` heading stays "Analysis"), hosting a left-hand
analysis-type list that will grow to Distance Protection/Overcurrent/
Differential/Sequence Components later — only `Phasor` exists today.

**Selecting an Engineering Context (Bay) is the ONLY primary control** —
there is no Quantity/Mode selector. Selecting a context requests all six
supported single-phase roles (`Va`/`Vb`/`Vc`/`Ia`/`Ib`/`Ic`) together via
ONE aggregated backend call (`GET .../phasor-diagram`, backed by the new
`compute_phasor_diagram()` service function, alongside the original,
still-unchanged `compute_phasor_analysis()`/`GET .../phasor`). A partial
bay (e.g. only `Va`+`Ia`) is a normal, useful result — one role being
`missing`/`ambiguous`/`needs_configuration`/`not_eligible` never blocks
any other role's own row; a combined-diagram-blocking condition
(reference-frequency conflict, timebase incompatibility) is the ONLY
thing that produces a whole-result `needs_configuration` banner. There
is **no manual raw-channel picker** anywhere in this workflow.

**Individual vector visibility is a pure frontend display preference**
(`wwPhasorState.visibleRoles`) — clicking a role's own row (reusing the
exact `#channelGroups` row-as-toggle-button convention Waveform channel
visibility already established) hides/shows it with a cheap local
re-render only, never a new backend request. Default: every role that
computes `available` starts visible; visibility persists throughout
Playback (Play/Pause/Seek/Speed/Restart/an analysis-time change) and
resets to "all available roles visible" only when the selected
Engineering Context genuinely changes (tracked via
`wwPhasorState.lastLoadedContextId`, since the context-load function
itself also re-runs on every mere page revisit). This state never
touches Engineering Context membership, phase identity, resolver rules,
or Measurement Groups.

**The combined diagram's vector geometry uses `angle_deg_absolute`
only** — Voltage and Current are never independently zero-referenced
against their own family, preserving the true V-I angular relationship;
the redesigned Values list shows only that same absolute angle (never
`angle_deg_relative`), guaranteeing the table can never disagree with
what the diagram draws. **Voltage and Current use SEPARATE graphical
magnitude scales** (`Va`/`Vb`/`Vc` share one, `Ia`/`Ib`/`Ic` share
another, both normalized to the same outer plot radius) — GRAPHICAL
ONLY, `magnitude_rms` itself is never altered, and the scale ratio
between the two families is always shown transparently alongside the
diagram (e.g. "Current vectors scaled ×15.27 for display"). Current
vectors are drawn dashed, Voltage solid, both still colored by the
existing `--ww-phase-a/b/c` tokens (reusing the app's own accent/warn/ok
trio, deliberately not Cursor A/B's tokens) — phase identity and
quantity type are both visible without inventing unrelated colors.

**Phasor's analysis time is now driven by the ONE shared, pre-existing
`wwPlayback` controller (DEC-085) — no separate "Analysis Time" input
exists any more.** Phasor mounts the SAME reusable Playback control
surface (`wwCreatePlaybackControlsHtml()`/`wwWirePlaybackControls()`/
`wwSyncPlaybackControls()`) the Waveform Time Group toolbar already
mounts; the seek scrubber IS Phasor's own time control. Selecting a
context whose own resolved Time Group is already `wwPlayback`'s active
group reads its current time verbatim (Waveform and Phasor share one
clock across page navigation); selecting a not-yet-active group claims
it via the existing, unchanged `wwPlaybackRestart()` (landing at
`bounds.start`, honestly reporting insufficient history there if
applicable), then refines the landing position to a more useful starting
time as a one-time convenience — never applied to the mounted Restart
BUTTON itself, which always uses the bare function and lands at
`bounds.start`. A Playback tick drives a throttled (~10 Hz,
measured endpoint latency ~28–44 ms), concurrency-safe fetch
(`wwPhasorRequestDiagram()`, "one request in flight + latest desired
time, never a growing queue"); Pause/Restart/a seek release/Playback
reaching its own end all converge to an EXACT (non-throttled) fetch at
the settled time. Each family's own diagram scale is established from
its first valid result and held fixed for the "playback run" (never
silently shrunk, to keep real magnitude movement visible), released only
on Restart or a genuine context switch. Analysis time is still workspace
time under the hood (the same coordinate Cursor A/B already use),
converted to source-relative elapsed time only at the API call boundary
— the conversion anchor is the selected context's own first member (a
coordinate-conversion convenience, never a role-matching decision). A
single shared `requestGeneration` counter plus the existing `ww.epoch`
guard protect every fetch against a stale response overwriting a newer
selection; a pure visibility toggle never touches this counter, since it
never issues a request. See [PHASOR_ANALYSIS.md](PHASOR_ANALYSIS.md)'s
own "Phasor Playback integration" section for the full architecture.

**Phasor auto-bootstraps Engineering Context suggestions, SOURCE-
COVERAGE driven, not workspace-empty-driven.** `wwPhasorLoadContexts()`
fetches the context list; whenever at least one context already exists,
the selector/body render from it IMMEDIATELY (never blanked), while any
OTHER loaded source not yet covered by any context's own membership
(`channel_ref.source_id`, determined via `wwPhasorCoveredSourceIds()` —
never display name/status/count/order) is discovered quietly in the
background (a subtle `#wwPhasorDiscoveringIndicator` text, never the
full-page empty state). If NO context exists yet, discovery runs
blocking, exactly like the original "Identifying engineering contexts…"
experience. Either way: the existing, unchanged Guardrail Slice 1
suggestion endpoint is called once per UNCOVERED source (never
assuming one source is "the" bay); a fresh, nothing-existed-before
bootstrap auto-selects the first newly-created context, but discovering
an ADDITIONAL uncovered source while a bay was already open never
auto-selects the new one and never resets the existing selection. A
PER-SOURCE `Set` (`wwPhasorState.attemptedSourceIds`, reset only on
"Start New Workspace"/"Clear workspace") replaces the original single
workspace-wide `bootstrapAttempted` boolean — a source uploaded AFTER
the workspace's first context already existed is no longer silently
skipped forever; only a source that was individually already attempted
is not immediately re-suggested on every mere page revisit. Suggested/
needs_review contexts are never hidden or auto-upgraded — detection
still only suggests, engineer confirmation remains authoritative. The
backend detector also handles the real-UAT bare role-only source shape
(`VA`/`VB`/`VC`/`IA`/`IB`/`IC`) by creating one suggested "Default
Context" per source when the roles are unambiguous — two different
bare-role sources correctly produce two independently-tracked contexts
even though both share that same display name (coverage is keyed by
source id, never by name). See [PHASOR_ANALYSIS.md](PHASOR_ANALYSIS.md)'s
own "Automatic Engineering Context bootstrap" section for the full
architecture.

**The Analysis page shell received a visual polish pass (2026-09-12) —
layout/typography/spacing only, no workflow/behavior change.** The
outer shell (`.ww-analysis-shell`/`.ww-analysis-type-nav`/
`.ww-analysis-content`) was already analyzer-agnostic; this pass made it
visibly so, establishing the reusable pattern a future analyzer
(Impedance Locus/Overcurrent/Differential/Sequence Components) follows:
its own panel (today `#wwPhasorPanel`) stacks context bar → Playback
ribbon → two-column body with one consistent vertical rhythm
(`.ww-phasor-panel { display:flex; flex-direction:column; gap:12px }`,
replacing several ad-hoc `margin-top` rules). Normal Analysis-workspace
UI text (nav items, field labels, selectors, Playback controls, table
values, badges, annotations) is capped at **0.75rem** — only the shared
page title/description keep the app's larger heading scale. The context
bar restructures the Bay selector and its status badge onto one aligned
row below the "Bay / Engineering Context" label (previously the badge
sat next to the label text, reading detached from the control it
describes). The Playback ribbon is now one compact row — Restart/Play/
Speed/seek slider/time-readout — via `display: contents` on the mounted
transport wrapper plus a scoped `order` on the (still byte-for-byte
unchanged) shared `.ww-tg-playback-seek-row`/`.ww-tg-playback-time-
readout` classes, never altering the shared markup/behavior those
classes also serve for the Waveform Time Group toolbar. The Inputs/
Values rows got a small, additive markup change (the magnitude text is
now its own `<span class="ww-phasor-value-magnitude">`, alongside the
pre-existing `.ww-phasor-value-angle`) purely so both align to
consistent column stops — the computed values themselves are untouched.
The Phasor Diagram panel gained more breathing room (max width 460px →
500px). No `Polar View`/visualization-mode selector was added — deferred
until a genuine second view exists. See this task's own final report and
`backend/tests/test_frontend_phasor_analysis.py::TestAnalysisShellVisualPolish`
for the full before/after and verification detail.

**No Per-Unit display, no neutral-phasor roles (`Vn`/`In`), no sequence
components/impedance/distance, no automatic cross-source context
merging, no MANUAL Engineering Context creation/editing UI** —
explicitly out of scope. The dedicated ASCII-COMTRADE test fixture
(`phasor_smoke_three_phase.cfg/.dat`, a known three-phase sinusoid) backs
both the static structural suite (test_frontend_phasor_analysis.py) and
the real-browser Playwright suite (`phasor_analysis.spec.js` — the
bay-centric scenario plus a dedicated Playback-integration describe
block: Play/repeated-aggregated-results/no-context-mutation, Pause exact
convergence, seek-while-paused exact convergence, 4× speed throttling,
Restart honesty, context-switch-while-playing, and Waveform↔Phasor
shared-clock interoperability). No backend files were touched for the
Playback integration itself (frontend-only, consuming the existing
`/phasor-diagram` endpoint and the existing, unchanged `wwPlayback`
controller) — full backend regression, full frontend static suite, and
full Playwright suite all pass. A real `[hidden]`-vs-`display:grid/flex`
CSS bug was found and fixed during Slice 2's own Playwright testing
(unrelated to the redesign, still in effect).

**Engineering Context discovery/bootstrap is owned by the shared
Analysis WORKSPACE, not by any individual analyzer (2026-09-12 owner
UAT fix, [DECISIONS.md — DEC-089's own "Update (2026-09-12)"](DECISIONS.md#dec-089--phasor-analysis-slice-2-analysis-is-a-new-permanent-top-level-menu-hosting-a-growing-family-of-engineering-analyzers-phasor-is-the-first-rendering-the-existing-slice-1-backend-as-a-static-selected-time-page-with-a-lightweight-svg-diagram-never-reimplementing-backend-engineering-rules)).**
Fixes a UAT-reported bug: opening `Overcurrent` directly after an
upload (never visiting Phasor first) could leave the Bay/Engineering
Context selector empty, since discovery/bootstrap used to live entirely
inside Phasor's own code path. `wwRenderAnalysisPage()` now calls one
shared `wwAnalysisLoadContexts()` regardless of which analyzer tab is
active; Phasor/Overcurrent (and every future analyzer) register as
CONSUMERS via `wwAnalysisRegisterContextConsumer()` rather than
independently fetching/discovering contexts — **this is the pattern any
future analyzer (Impedance Locus/Differential/Sequence Components) must
follow; a `wwXxxLoadContexts()` of its own would reintroduce this same
bug.** Selection/empty-state-message/discovering-indicator stayed
analyzer-specific by design. No backend files touched. See
[OVERCURRENT_ANALYSIS.md](OVERCURRENT_ANALYSIS.md)'s own "Shared
Analysis Engineering Context lifecycle" section for the full
architecture.

**Shared Analysis "Related Waveforms" panel is implemented — a third
shared Analysis workspace primitive (2026-09-12,
[DECISIONS.md — DEC-089's own "Update (2026-09-12)"](DECISIONS.md#dec-089--phasor-analysis-slice-2-analysis-is-a-new-permanent-top-level-menu-hosting-a-growing-family-of-engineering-analyzers-phasor-is-the-first-rendering-the-existing-slice-1-backend-as-a-static-selected-time-page-with-a-lightweight-svg-diagram-never-reimplementing-backend-engineering-rules)).**
A compact, context-aware, analyzer-aware waveform preview directly
below Playback in each analyzer's own panel — one shared DOM instance
reparented (never cloned) between analyzers, grouped by engineering
family (Voltage/Current, each its own y-axis/unit), driven by a shared
vertical Playback-time cursor (`Plotly.relayout()` only, never a
re-fetch on tick). Core invariant: **the analyzer decides WHAT signals
are relevant (`wwAnalysisSetRelatedWaveformRoles(roles, contextId,
groupId)`); the shared Analysis workspace decides HOW those are
fetched, grouped, rendered, and synchronized.** Phasor's own existing
vector-visibility toggle now also controls its waveform trace (no
second visibility control); Overcurrent's own existing Phase selector
drives its one Current role (no second channel selector, never a
Voltage role). Reuses the EXISTING `/waveform` endpoint verbatim (no
new backend endpoint), per-channel cached, never refetched per Playback
tick. User-resizable height (a vertical drag handle reusing the
EXISTING `.ww-resize-handle` class the Waveform page's own per-channel-
panel resize already established) is session-local frontend state
only. A real regression was caught and fixed during implementation:
both analyzers' own tick handlers kept computing while hidden, causing
the two to fight over the shared state and thrash waveform re-fetches
every tick — fixed via an explicit `wwAnalysisActiveType` visibility
gate. See [ANALYSIS_WORKSPACE.md](ANALYSIS_WORKSPACE.md) (new document,
consolidating all three shared Analysis primitives) for the full
architecture.

**Overcurrent Analysis v1 (2026-09-12,
[DECISIONS.md — DEC-090](DECISIONS.md#dec-090--overcurrent-analysis-v1-the-second-analysis-menu-analyzer-iec-idmt-characteristic-evaluation-against-a-one-cycle-trailing-rms-current-at-the-shared-playback-driven-analysis-time))
is implemented as the SECOND Analysis-menu analyzer** — Phasor remains
the first. Evaluates a recorded event's own one-cycle trailing RMS
current, at the shared Playback-driven `analysis_time`, against a
configured IEC IDMT characteristic (Standard/Very/Extremely Inverse;
`t = TMS * k / ((I/Is)^alpha - 1)`, IEC 60255-151, constants cross-
verified against multiple independent sources and a worked-example
numerical check — see
[OVERCURRENT_ANALYSIS.md](OVERCURRENT_ANALYSIS.md)). Current-role
resolution reuses the unchanged Analysis Input Resolver via three new
`OVERCURRENT_CURRENT_PHASE_A/B/C` requirement constants (the identical
single-phase-current role shape Phasor's own `PHASOR_CURRENT_PHASE_A/B/C`
already use, under a distinct `analysis_kind`). A NEW selected-time
trailing-RMS estimator (`estimate_trailing_rms_at_time()`) mirrors
`estimate_phasor()`'s own window/guardrail shape (inspected `evaluate_
rms()` first, per explicit task instruction, and confirmed its own
array-sliding-window interface does not fit an arbitrary continuous
Playback-driven instant); a separate `continuous_duration_above_pickup()`
DOES reuse `evaluate_rms()`'s own array form directly, and is a
deterministic, Playback-speed-independent pure function of `analysis_time`
and the full recorded array (verified by seeking directly to a point
with no prior call). Pickup is always relay-secondary amperes;
`recording_basis="primary"` requires validated CT primary/secondary
values, `"secondary"` performs no conversion. `expected_operating_time_
seconds` is `None` whenever at or below pickup — never a fabricated
Infinity/NaN/0. **Powerwave never claims a relay operated, should have
operated, or failed to operate** — "expected operating time"
(characteristic-derived) and "above-pickup duration" (event-recording-
derived) are kept strictly separate; a qualified `threshold_exceeded`
comparison of the two is the only "alert," always worded as an
observation, never a relay-operation claim. Mounts the SAME shared
Playback control surface Phasor already uses (the THIRD consumer of the
ONE `wwPlayback` controller, DEC-085) — switching Phasor <-> Overcurrent
never creates an unrelated time position. Curve geometry (characteristic
+ TMS only) is cached and refetched only on a settings change, never per
Playback tick. A second `[hidden]`-vs-`display:flex` CSS bug (this time
on `.ww-phasor-panel`/`.ww-phasor-field`, both now shared by Overcurrent
too) was found and fixed the same way Slice 2's own equivalent bug was.
API: `GET .../overcurrent-characteristics`, `GET .../overcurrent-curve`,
`GET .../engineering-contexts/{id}/overcurrent` — same router file/
nesting convention as Phasor's own endpoints. No backend files outside
the new `app/domain/overcurrent.py`/`app/services/
overcurrent_analysis_service.py`/`app/schemas/overcurrent_analysis.py`
modules were touched; full backend regression, full frontend static
suite, and full Playwright suite all pass.

**Shared engineering-unit normalization is implemented (2026-09-13,
[DECISIONS.md — DEC-091](DECISIONS.md#dec-091--shared-engineering-unit-normalization-appengineeringunits-becomes-the-one-authoritative-parsingnormalizationcanonical-conversion-layer-for-every-analyzer-fixing-a-real-overcurrent-uat-defect)),
fixing a real Overcurrent UAT defect** — a `2.4 kA` primary current
through a `1200:1` CT produced `0.002 A` instead of the correct `2.0 A`,
because `convert_to_relay_secondary()` applied the CT ratio to the raw
`2.4` without ever normalizing it to amperes first. Per explicit owner
instruction, this was fixed as a shared architecture gap (`backend/app/
domain/engineering_units.py`, new), not a private `kA * 1000` special
case: one authoritative module now owns parsing/alias-normalization/
canonical-unit lookup/scalar-array conversion for Voltage (V/kV/MV),
Current (A/kA), Active Power (W/kW/MW/GW), Reactive Power (var/kvar/
Mvar/Gvar), Apparent Power (VA/kVA/MVA/GVA — newly first-class, was only
reachable via the generic broad `POWER` category before), Frequency
(Hz), and ROCOF (Hz/s). A deliberate closed, quantity-aware alias
table — never generic `.lower()` SI-prefix parsing — since real files
carry inconsistent casing (`KA`/`ka`, `mw` meaning megawatt not
milliwatt); lowercase `m`/`M`/`g`/`G` always means mega/giga in this
domain, never milli, and anything not explicitly listed is `unsupported`,
never guessed. Overcurrent's `convert_to_relay_secondary()`/new
`convert_array_to_relay_secondary()` now normalize the measured current
to amperes via this module BEFORE applying the CT ratio, for both the
selected-time RMS and the full array driving `continuous_duration_
above_pickup()` (golden scenario verified end-to-end: 2.4 kA primary, CT
1200:1, pickup 0.8 A secondary -> relay current 2.0 A, multiple 2.5x); an
unresolvable unit is a new `needs_configuration`/`unsupported_current_unit`
guardrail, never a silently-wrong number. Per Unit's own multiplier
VALUES are now sourced from this module (its own more-permissive
case-folded lookup breadth is deliberately unchanged, preserving all
existing PU tests byte-for-byte). Phasor (never does cross-unit
arithmetic) and Calculated Channels (`units_compatible()` requires exact
unit-string equality — safe but restrictive) were audited and left
unchanged by design. See [ENGINEERING_UNITS.md](ENGINEERING_UNITS.md)
for the full architecture, per-consumer audit table, and the
future-analyzer invariant a later analyzer (Distance/Differential/
further Power calculations) must follow.

**Overcurrent chart UX enhancement is implemented (2026-09-13,
[DECISIONS.md — DEC-092](DECISIONS.md#dec-092--overcurrent-chart-ux-enhancement-a-pickup-multiplerelay-current-x-axis-representation-toggle-and-independently-toggleable-majorminor-logarithmic-grid-controls)),
frontend-only, no IDMT/pickup/TMS/CT/RMS/Playback/engineering-unit
behavior changed.** A compact toggle switches the chart's X axis
between the existing normalized Pickup Multiple representation
(`M = Irelay / Ipickup`, default, unchanged) and a new Relay Current
representation (amperes), via the exact `Irelay = M * Ipickup`
relationship — switching is a pure re-render (reuses the already-
fetched curve geometry and already-computed result, zero backend
requests); the exact analytic curve-boundary solve established by the
prior "Curve/viewport boundary alignment" work stays authoritative in
the M domain and is transformed to amperes for display, never
re-solved numerically. Each representation remembers its own X range
independently (Y stays shared, since operating time means the same
thing in both) so switching never lands on an unusable range. A new
pickup-boundary reference line makes the M=1/pickup-amps threshold
visible on the chart for the first time. Major gridlines remain always
visible; two new independently-toggleable minor-gridline checkboxes
(both default OFF) add the classic log-log graph-paper 1-2-5 (X) /
`2..9 x 10^decade` (Y) subdivision convention, unlabeled to avoid
clutter. All new state is session-local, following the exact precedent
`viewport`/`settings` already established. See
[OVERCURRENT_ANALYSIS.md](OVERCURRENT_ANALYSIS.md)'s own "Chart X-axis
representation toggle and minor grid controls" section for the full
architecture.

**Overcurrent chart-axis simplification (2026-09-17, frontend-only).** The cosmetic zero-origin/origin-gap convention and the DEC-093 compressed/broken sub-pickup X-axis treatment are retired. Overcurrent charts now use true logarithmic axes that start at positive values only: Pickup Multiple X defaults to `0.1 -> 100`, Relay Current X defaults to `0.1 * pickup -> 100 * pickup`, and Y defaults to `0.1 -> 100 s`. Reset restores those deterministic defaults and no longer depends on `expected_operating_time_seconds`, a stable reference operating time, `0.9 x reference`, or a YMax/10 cap. Relay Current ticks derive from the same M-domain positions scaled by pickup, so M=1 aligns pixel-for-pixel with I=pickup and M=10 aligns with I=10*pickup. Viewport, axis-mode, zoom, and grid changes remain frontend-only and cause zero backend requests; manual custom X/Y ranges still survive playback and settings changes until Reset. IDMT equations, characteristic generation, pickup semantics, operating-point calculation, Manual Input, and Recording Input are unchanged. See [OVERCURRENT_ANALYSIS.md](OVERCURRENT_ANALYSIS.md) and [DECISIONS.md — DEC-094](DECISIONS.md#dec-094--overcurrent-uat-correction-the-x-axis-representation-toggles-real-root-cause-was-css-visibility-not-event-wiring-and-the-pickup-multiple-default-viewport-moves-to-09x-100x) for the current axis policy and retired-history note.

**A shared Analysis Input Source concept (Recording/Manual) is
introduced, with Manual Input / Calculator mode implemented for
Overcurrent only (2026-09-16, [DECISIONS.md — DEC-095](DECISIONS.md#dec-095--a-shared-analysis-input-source-concept-recordingmanual-is-introduced-overcurrent-gets-the-first-manual-input--calculator-mode-implementation)).**
An engineer can type a hypothetical/test current value directly (e.g.
"30000 A Primary") and see it evaluated against the SAME relay settings
via the SAME calculation engine and the SAME chart Recording mode
already uses — no waveform/channel/Engineering-Context/Playback
dependency. A new workspace-scoped `GET .../overcurrent-manual`
endpoint reuses the existing `convert_to_relay_secondary()` and a
newly-extracted `evaluate_multiple_and_operating_time()` (factored out
of the recording path's own previously-inline calculation so both paths
call the identical function) — never a second, manual-only calculation
engine. The new `ManualOvercurrentAnalysisResult` omits recording-only
concepts (`engineering_context_id`/`phase`/`analysis_time`/
`channel_ref`/`above_pickup_duration_seconds`/`threshold_exceeded`) but
shares the recording result's own `multiple_of_pickup`/
`relay_secondary_current`/`expected_operating_time_seconds` field names,
so the existing chart-rendering code needed zero changes beyond a
cosmetic `isManual` flag for a distinct dashed marker. Playback's own
fetch-triggering half is gated off entirely while Manual is active
(never drives the manual result); shared Related Waveforms declares
zero active roles in Manual mode, reusing its own existing generic
empty state. Manual values are session/UI state only. The shared
concept itself (`WW_ANALYSIS_INPUT_SOURCE_RECORDING`/
`WW_ANALYSIS_INPUT_SOURCE_MANUAL`) is deliberately named `WW_ANALYSIS_*`,
not `WW_OC_*`, for future analyzer reuse — Phasor/other analyzers' own
manual mode is explicitly NOT implemented this slice. See
[ANALYSIS_INPUT_SOURCE.md](ANALYSIS_INPUT_SOURCE.md) (new document) and
[OVERCURRENT_ANALYSIS.md](OVERCURRENT_ANALYSIS.md)'s own "Manual Input /
Calculator mode" section for the full architecture.

**Architectural correction, same day (2026-09-16) — Manual Input
decoupled from recordings entirely; DEC-095 amended.** The initial
implementation above shipped with an unintended coupling:
`wwOvercurrentShowEmptyState()` hid the WHOLE analyzer body (Manual
Input's own controls included) whenever no Engineering Context existed
yet, so a genuinely empty workspace (no upload, no source, no context)
could not actually reach Manual mode — contradicting the "standalone
engineering calculator" premise. **Manual Input is a standalone
engineering-calculator path and MUST NOT depend on recordings,
Engineering Context, Time Groups, Playback, or waveform availability;
recording prerequisites are mode-specific and must never globally
disable Manual-capable analyzers.** Fixed by splitting
`#wwOvercurrentPanel` into three independent regions: the Input Source
toggle (always visible, a permanent sibling), a new
`#wwOvercurrentRecordingSection` wrapper holding everything that
genuinely needs a recording (Bay/Context selector, Playback, Related
Waveforms anchor, the recording-only empty state) behind ONE `hidden`
toggle, and `#wwOvercurrentBody` (Settings/Manual Input/Results/Chart)
outside it, never hidden by any recording-lifecycle callback. New
`recordingAvailable`/`inputSourceAutoSelected` state drives the
Recording segment's disabled state (shown, never hidden, with hint text)
and a one-time auto-selection a deliberate user click always overrides.
Related Waveforms is now hidden/collapsed entirely in Manual mode
(superseding the original "generic empty state" choice) since a manual
value structurally never has a waveform. A new empty-workspace golden
Playwright suite (95 OC scenarios total now) exercises this without any
upload at all. See
[ANALYSIS_INPUT_SOURCE.md](ANALYSIS_INPUT_SOURCE.md#governing-invariant-owner-requirement-2026-09-16-architectural-correction)
and DEC-095's own amendment note for the full record.

**Phasor becomes the second Analysis Input Source implementation, same
day (2026-09-16) — DEC-095 amended a second time.** Manual Input /
Calculator mode implemented for Phasor, reusing the shared shell the
architectural correction above established from day one (never the
flawed intermediate design). Phasor's own manual value spans six
independent roles (Va/Vb/Vc/Ia/Ib/Ic) across TWO genuinely independent
bases — `voltageBasis` (its own VT/PT ratio) and `currentBasis` (its
own CT ratio), a hard requirement since Voltage and Current are
measured through physically independent instrument transformers (an
engineer can mix Primary-basis voltages with Secondary-basis currents
in the same diagram — proven by a dedicated mixed-basis golden test).
This extends DEC-095 with a new general principle: **a future analyzer
with N independent physical quantities should expect N independent
bases in its own manual state, not one shared switch.** A new
workspace-scoped `GET .../phasor-manual` endpoint reuses the shared
engineering-unit layer via a new, generalized
`convert_manual_magnitude_to_secondary()` (`app/domain/phasor.py`,
parameterized on Voltage/Current so ONE function serves both) and
evaluates each role fully independently
(`evaluate_manual_phasor_role()`) — a role not entered reports the
EXISTING `missing` status, an invalid basis/ratio blocks only its OWN
family (`needs_configuration`), never cross-contaminating Voltage and
Current. The result reuses `PhasorDiagramRoleResult` VERBATIM, so the
SAME frontend renderer draws either Recording's or Manual's own result
with zero new rendering code. Canonical internal basis is Secondary,
matching Overcurrent's own precedent. See
[PHASOR_ANALYSIS.md](PHASOR_ANALYSIS.md)'s own "Manual Input /
Calculator mode" section and
[ANALYSIS_INPUT_SOURCE.md](ANALYSIS_INPUT_SOURCE.md)'s own "What
Phasor's own implementation looks like end to end" for the full record.

**Bug fix (2026-09-17) — Phasor's Voltage/Current graphical diagram
scales are now fully isolated per Input Source; a Scale-legend
enhancement adds a per-ring breakdown.** Owner-reported defect: Manual
`Va=110V∠45°`/`Ia=10A∠90°` rendered correctly in the Values panel but
under a stale diagram scale (e.g. `I: ... 11500.0 A`) inherited from
elsewhere, collapsing the Current vector to a near-invisible sliver.
Root cause: `wwPhasorState.frozenVoltageScale`/`frozenCurrentScale` —
DEC-089's own Recording-Playback-stability freeze (established from the
first valid result, held fixed for the "playback run") — were shared,
unconditional fields `wwPhasorRenderDiagramSvg()` read/wrote regardless
of `inputSource`, so a scale established under one Input Source (a large
Recording current, or an earlier, larger Manual test value) silently
carried into the other; Voltage had the identical vulnerability. Fixed
by gating the freeze on `inputSource`: Manual now always derives its own
scale fresh from its own currently-enabled values every render (never
reads/writes the Recording-owned frozen fields); Recording's own freeze
policy is completely unchanged. **Invariant going forward: Voltage and
Current graphical scales are independent and derive only from the valid
active phasors of their own family and active Input Source — never from
stale/default/other-mode/other-basis data.** Disabled/missing/
`needs_configuration` roles were already excluded from scale derivation
(`wwPhasorFamilyMaxMagnitude()` only considers `available` roles) and
remain so; an all-zero-magnitude family already safely produces no
Scale-legend line for itself (no divide-by-zero) without affecting the
other family, and was unaffected by this bug. Separately, the corner
Scale legend (owner UAT clarification, 2026-09-16 — replaced a bare
numeric ring label that sat next to the Imaginary axis and read like an
axis tick) now shows each present family's inner/middle/outer ring value
(e.g. `V: 36.7 / 73.3 / 110.0 V`) instead of only the outermost one, via
one shared `wwPhasorRingFracs` fraction set also used by the grid lines/
rings themselves — deliberately NOT reintroducing on-ring numeric labels
(that removed design stays removed) and never implying one shared unit
between the Real/Imaginary axes, which still carry two independent
physical quantities at two independent scales. Frontend-only
(`frontend/index.html`); no backend files touched. New static coverage:
`backend/tests/test_frontend_phasor_analysis.py::TestManualScaleNeverSharesRecordingFrozenState`
plus a revised `TestScaleLegendReplacesImaginaryAxisNumbers`. New/revised
`browser-tests/phasor_analysis.spec.js` scenarios: the owner's exact
repro (Recording's known 100V/40A fixture scale must not survive into
Manual's 110V/10A, and switching back to Recording restores its own
scale exactly), a disabled-large-vector isolation case, an all-zero-
Voltage-family safety case, and a Primary-basis scale-uses-canonical-
secondary assertion added to the existing golden worked-example test.
The full existing backend regression suite and the full Playwright suite
(159 scenarios across all specs, phasor_analysis.spec.js's own 37) pass.
See
[PHASOR_ANALYSIS.md](PHASOR_ANALYSIS.md)'s own "Diagram scaling stability
during Playback" section for the full technical record.

**Impedance Locus v1 is implemented (2026-09-17,
[DECISIONS.md — DEC-096](DECISIONS.md#dec-096--impedance-locus-v1-the-third-analysis-menu-analyzer-apparent-phase-impedance-measurementvisualization-explicitly-not-distance-protection)),
the THIRD Analysis-menu analyzer** — activates the pre-existing
`Impedance Locus` navigation placeholder (preserving analyzer order:
Phasor, Overcurrent, Impedance Locus, Sequence Components). Calculates
apparent phase impedance `Za=Va/Ia`/`Zb=Vb/Ib`/`Zc=Vc/Ic` via direct
phasor division (`R=|Z|cos(theta)`, `X=|Z|sin(theta)`, using each
phasor's own absolute angle — never an RMS-scalar approximation), and
visualizes it on an equal-scale R-X Cartesian plane, all four quadrants
valid, never clamped. **Explicitly measurement/visualization only — NOT
Distance Protection**: no protection zones, mho/quadrilateral
characteristics, fault loops, residual-current (k0) compensation,
phase-to-phase loops, directional logic, or trip evaluation exist
anywhere in this slice. Recording mode reuses the existing, unchanged
`phasor_analysis_service.compute_phasor_diagram()` verbatim (zero
duplicated FFT/DFT/RMS estimation code) — extracting whichever Voltage/
Current role pair the selected phase (`A`/`B`/`C`, default `A`,
Engineering-Context-resolved, never inferred from a channel name) needs.
A numerical-validity low-current guardrail
(`app.domain.impedance.MIN_CURRENT_A = 1e-3`, 1 mA — explicitly not a
relay pickup threshold) reports `needs_configuration`/
`current_too_small` rather than an unbounded `|Z|`. `recording_basis`
(what the resolved channels already represent) and `impedance_basis`
(the independent desired output basis) require VT/CT ratios only when
they genuinely differ — matching the trivial same-basis case the task's
own golden example uses; Manual mode mirrors Manual Phasor's own two-
independent-basis architecture (Voltage/VT, Current/CT), always
normalized to Secondary-canonical first via the SAME, verbatim-reused
`convert_manual_magnitude_to_secondary()`, with `impedance_basis` acting
as a THIRD, independent output basis on top. The R-X plot uses one
shared px-per-ohm factor for both axes (structurally impossible to
scale R and X independently) and an automatic nice-tick viewport with
headroom. Recording mode adds a genuine locus/trajectory — a new
`GET .../impedance-locus` endpoint samples up to 300 evenly-spaced,
independent, deterministic Impedance calculations across the active
Time Group's own extent, fetched by the frontend only on a context/
phase/settings/time-range change (never per Playback tick, verified by
a static test) — while the live current point remains a separate,
~10 Hz-throttled, Playback-synchronized fetch identical in shape to
Phasor's/Overcurrent's own. Analysis Input Source (Recording/Manual) is
the THIRD real implementation of the DEC-095 shared shell, reusing
`WW_ANALYSIS_INPUT_SOURCE_RECORDING`/`WW_ANALYSIS_INPUT_SOURCE_MANUAL`
and the three-region markup separation verbatim, implemented correctly
from day one. New backend modules only
(`app/domain/impedance.py`/`app/services/impedance_analysis_service.py`/
`app/schemas/impedance_analysis.py`); `app/domain/analysis_requirements.py`
and `app/api/v1/engineering_contexts.py` gained additive-only entries —
zero existing Phasor/Overcurrent/Playback/Engineering-Context production
behavior changed. 33 new domain tests, 16 new API tests (via a real
three-phase ASCII-COMTRADE upload), and 23 new frontend structural tests
pass; two pre-existing structural tests (shared-consumer-count,
mounted-transport-count) were updated for the third registered
analyzer, mirroring the identical precedent Overcurrent's own addition
already set. Full backend regression suite (5247 tests) passes. **No
real-browser Playwright coverage was added this slice** — flagged
honestly for owner UAT, not claimed as verified; see
[IMPEDANCE_LOCUS_ANALYSIS.md](IMPEDANCE_LOCUS_ANALYSIS.md)'s own "Known
limitations" section. `Zab`/`Zbc`/`Zca`, Distance Protection (zones/
mho/quadrilateral/ground compensation/directional logic/trip
interpretation), and automatic Recording-basis detection from recording
metadata all remain unimplemented, reserved for future, separate slices
that this feature's own `ImpedancePoint`/R-X-plane foundation is
deliberately structured to support without requiring this module itself
to change. (Sequence Components, listed here as unimplemented in the
prior revision of this document, is now implemented — see below.)

**Impedance Locus UAT correction, same day (2026-09-17) — Related
Waveforms blank-trace bug and premature full-locus display both
fixed.** The first real-browser (Playwright) verification this feature
ever received (`browser-tests/impedance_analysis.spec.js`, new, 10
scenarios) surfaced two owner-reported bugs the original v1 slice's own
static-tests-only coverage had missed. **(1)** Related Waveforms
rendered empty axes with no Va/Ia trace in Recording mode — root cause:
the pushed role objects never carried `channelRef`, so the shared
panel's own cache key collapsed every role onto the same synthetic
`"none"` key, one (failing) fetch was attempted, and both traces stayed
uncached. Fixed by adding `voltage_channel_ref`/`current_channel_ref` to
`ImpedanceAnalysisResult` (sourced from `compute_phasor_diagram()`'s
own already-resolved channel identity — never re-derived from a channel
name) and threading them through to the frontend role push, which now
also gates on channel-identity-known rather than the whole impedance
`status`, so the Voltage/Current traces stay visible even when the
low-current guardrail blocks the Ω result. **(2)** The full impedance
locus was visible immediately instead of only up to the current
Playback time — fixed with a new `wwImpedanceVisibleLocusCutoffTime()`
that chronologically clips the DRAWN locus path to the already-fetched
exact current point's own `analysis_time` (the same instant that draws
the marker, so trail and marker can never disagree) — the full locus is
still computed/cached upfront exactly as before (zero change to the
fetch/cache/no-per-tick-refetch performance model), and the R-X
viewport intentionally stays sized from the FULL cached locus (a
stable, non-jumping scale from the first render) while only the drawn
path itself grows chronologically. Restart/Seek/Play/Pause/end-of-event
all fall out of this one mechanism with zero special-casing. Two
pre-existing Playwright tests needed scoping fixes as a direct
consequence (an unscoped `.ww-oc-settings-grid` locator in
`overcurrent_analysis.spec.js` now also matches Impedance's own reuse of
that class; `phasor_analysis.spec.js`'s own analyzer-menu test still
asserted the Impedance panel said "not implemented yet"), mirroring
precedents already established elsewhere in this project. Full backend
suite (5254 tests) and full Playwright suite (169 scenarios across every
spec) pass. No IEC/RMS/CT/VT/impedance math, basis conversion,
low-current guardrail, or R/X equal-scale geometry was touched. See
[IMPEDANCE_LOCUS_ANALYSIS.md](IMPEDANCE_LOCUS_ANALYSIS.md)'s own
"Related Waveforms and chronological locus reveal — UAT correction"
section for the full record.

**Sequence Components v1 is implemented (2026-09-18,
[DECISIONS.md — DEC-097](DECISIONS.md#dec-097--sequence-components-v1-the-fourth-analysis-menu-analyzer-positivenegativezero-sequence-voltage-and-current-calculationvisualization)),
the FOURTH Analysis-menu analyzer** — activates the pre-existing
`Sequence Components` navigation placeholder (order preserved: Phasor,
Overcurrent, Impedance Locus, Sequence Components). Calculates the
classical Fortescue symmetrical-component transform
(`a = exp(j*120deg)`, `X0=(Xa+Xb+Xc)/3`, `X1=(Xa+a*Xb+a^2*Xc)/3`,
`X2=(Xa+a^2*Xb+a*Xc)/3`) independently for Voltage (Va/Vb/Vc → V0/V1/V2)
and Current (Ia/Ib/Ic → I0/I1/I2), visualized on one combined polar
phasor diagram with two independent per-family graphical scales.
**Explicitly measurement/calculation/visualization only — NOT protection
interpretation**: no unbalance limits, negative-sequence relay operation
claims, ground-fault analysis, fault classification, sequence-network
diagrams, or sequence impedance exist anywhere in this slice. Recording
mode reuses the existing, unchanged `phasor_analysis_service.
compute_phasor_diagram()` verbatim (zero duplicated FFT/DFT/RMS
estimation code) — the SAME bay-centric aggregator Phasor's own page and
Impedance Locus's own Recording mode already use. Unlike Phasor's own
per-role-independent diagram, Sequence Components mathematically
requires a COMPLETE three-phase set per family before computing anything
(`app.services.sequence_components_analysis_service._evaluate_family()`)
— Voltage and Current families are evaluated fully independently, one
family's own incompleteness (missing/needs_configuration/ambiguous/
not_eligible) never blocking the other. Introduces this codebase's first
genuine complex-number arithmetic (`app.domain.sequence_components`,
stdlib `complex`/`cmath`) — every prior module hand-rolled real/
imaginary bookkeeping for a hot per-sample loop this feature does not
have. Manual mode reuses the Manual Phasor architecture verbatim
(identical six-role, two-independent-basis phase-domain entry form —
never a direct V0/V1/V2 field, since a sequence value is only ever
meaningful when derived from a genuine phase-domain set) via
`evaluate_manual_phasor_role()`/`convert_manual_magnitude_to_secondary()`
(both `app.domain.phasor`, reused verbatim); both Recording and Manual
funnel through the identical `_evaluate_family()` helper, so there is
exactly ONE authoritative symmetrical-component implementation for both
input sources. Sequence ratios (`|V2|/|V1|`, `|V0|/|V1|`, `|I2|/|I1|`,
`|I0|/|I1|`, all percentages) are purely descriptive, guarded against a
near-zero positive-sequence denominator
(`MIN_POSITIVE_SEQUENCE_MAGNITUDE = 1e-9`, numerical validity only,
never a protection threshold) — reports an explicit "Unavailable"
rather than `Infinity`/`NaN`. Color identity is sequence-based
(`--ww-seq-positive`/`--ww-seq-negative`/`--ww-seq-zero`, new dedicated
`frontend/theme.css` tokens), deliberately never reusing the
`--ww-phase-a/b/c` phase-identity tokens. The Recording-Playback-
stability diagram-scale freeze is gated on `inputSource` from day one —
this analyzer never had the Manual/Recording scale-leak bug Phasor's own
diagram once had and later fixed; there was nothing to fix here, only a
precedent to follow. API: `GET .../engineering-contexts/{id}/
sequence-components`, `GET .../sequence-components-manual` — same
router file/nesting convention as every prior analyzer's own endpoints.
No backend files outside the new `app/domain/sequence_components.py`/
`app/services/sequence_components_analysis_service.py`/`app/schemas/
sequence_components_analysis.py` modules were touched (plus additive-
only entries in `app/domain/analysis_requirements.py` and `app/api/v1/
engineering_contexts.py`); full backend regression, full frontend
structural suite, and full Playwright suite all pass. **Real-browser
Playwright coverage was added from day one**
(`browser-tests/sequence_components_analysis.spec.js`, 14 scenarios) —
deliberately closing the exact "no Playwright coverage" gap Impedance
Locus v1's own first slice left open. Two pre-existing, unrelated flaky
Playwright tests (one in `phasor_analysis.spec.js`, one in
`impedance_analysis.spec.js`) were found, diagnosed, and reported
(not silently fixed) during this session's own regression verification
— see [DECISIONS.md — DEC-097](DECISIONS.md#dec-097--sequence-components-v1-the-fourth-analysis-menu-analyzer-positivenegativezero-sequence-voltage-and-current-calculationvisualization)'s
own closing section for the original diagnosis. **Both items are now
closed** (2026-09-19,
[DECISIONS.md — DEC-098](DECISIONS.md#dec-098--analysis-browser-testruntime-hardening-shared-playback-follows-a-time-group-relabel-transparently-the-impedance-locus-cache-race-was-test-only)):
the Phasor Time-Group-ID reassignment was a genuine production race (a
Time Group relabel — DEC-057's own already-approved, unchanged
"`group_id` recomputed fresh, never cached" design — left the shared
`wwPlayback` controller's own cached `activeTimeGroupId` stale, forcing
an unwanted Restart-to-`bounds.start`); fixed with one new reconciliation
function, `wwPlaybackReconcileActiveGroupIdAfterSync()`, called from the
existing `wwFetchSynchronizationStateForWorkspace()` choke point,
re-following a relabel without ever resetting `currentTime`/`state`. The
Impedance locus-cache item was confirmed TEST-ONLY after a full code
audit found the existing `requestGeneration`/`ww.epoch`/workspace
stale-response guard already correct; the test itself now waits on the
real `/impedance-locus` HTTP response deterministically rather than
polling state against an independently-tightened timeout. Both fixes
validated with 10 consecutive isolated runs of their own regression
tests (20/20 passed) plus 3 complete runs of the full Analysis
Playwright suite (168/168 passed every run, 504/504 total, zero flaky
failures); no backend Python files touched; no calculation logic
(Phasor/Impedance/Sequence Components math) touched. See
[SEQUENCE_COMPONENTS_ANALYSIS.md](SEQUENCE_COMPONENTS_ANALYSIS.md) for
the Sequence Components v1 architecture this hardening pass built no
new features on top of.

**Distance Protection v1 is implemented (2026-09-18,
[DECISIONS.md — DEC-099](DECISIONS.md#dec-099--distance-protection-v1-the-fifth-analysis-menu-analyzer-mho-and-quadrilateral-zone-characteristic-evaluation-on-phase-phase-fault-loop-impedance)),
the FIFTH Analysis-menu analyzer** — new nav entry (order preserved:
Phasor, Overcurrent, Impedance Locus, Sequence Components, Distance
Protection). **A separate analyzer from Impedance Locus** (own panel/
state/R-X plot instance) — "Impedance Locus = what impedance did the
system present?" vs "Distance Protection = how does a configured
distance characteristic interpret it?". Calculates phase-phase
fault-loop impedance via full complex phasor subtraction
(`Zab=(Va-Vb)/(Ia-Ib)`, `Zbc=(Vb-Vc)/(Ib-Ic)`, `Zca=(Vc-Va)/(Ic-Ia)`,
`app.domain.distance_protection.compute_loop_impedance()`, reusing
`app.domain.impedance.compute_impedance_point()` unchanged for the
division/low-current-guardrail/basis-conversion step — its only new
math is the phasor subtraction), then evaluates Mho (standard forward
circle, diameter from origin to `reach_ohm ∠ characteristic_angle_deg`)
and Quadrilateral (a self-derived, non-vendor-specific rotated-rectangle
geometry, documented exactly how it is constructed) zone characteristics
for Zones 1-3, evaluated fully independently (more than one may
legitimately report Operated at once). **`Operated`/`Not Operated`**
(explicitly never `Inside`/`Outside`) is PURE geometric element state —
never a relay trip claim; `Configured delay` is informational only, v1
accumulates no timer. Recording mode reuses the existing, unchanged
`phasor_analysis_service.compute_phasor_diagram()` verbatim (zero
duplicated estimation code) and resolves only the selected loop's own
four roles (`LOOP_ROLE_KEYS[loop]` — AB never needs phase C, etc.).
Manual mode is fully standalone, asking only for the selected loop's own
relevant phase pair (never the full six-role Manual Phasor shape Phasor/
Sequence Components use), with two independent bases (Voltage, Current)
each shared by its own loop's two legs. R-X plot reuses Impedance
Locus's own equal-scale coordinate transform (`WW_IMPEDANCE_PLOT_
RADIUS`/`wwImpedanceNiceLimit()`) verbatim — Mho zones draw as a true
SVG `<circle>`, Quadrilateral zones as a 4-point `<polygon>`; new
restrained slate-family `--ww-dist-zone1/2/3` color tokens (strongest→
lightest). Recording trajectory reuses the Impedance Locus locus concept
exactly (locus points carry no zone state — only the current point
drives Operated/Not-Operated). Two genuine implementation bugs were
caught and fixed during this slice's own Playwright hardening (both
scoped entirely to new Distance Protection code, zero pre-existing
selectors/functions touched): a zone-setting change was wastefully
invalidating/re-fetching the full 120-point locus (fixed to only
re-request the current point); a `.ww-dist-zone-field[hidden]` CSS
override bug (the same `[hidden]`-beaten-by-author-`display`-origin
class already documented/fixed elsewhere in this codebase). API: `GET
.../engineering-contexts/{id}/distance-protection`, `GET .../
distance-protection-locus`, `GET .../distance-protection-manual` — same
router file/nesting convention as every prior analyzer's own endpoints.
No backend files outside the new `app/domain/distance_protection.py`/
`app/services/distance_protection_analysis_service.py`/`app/schemas/
distance_protection_analysis.py` modules were touched (plus additive-
only entries in `app/domain/analysis_requirements.py` and `app/api/v1/
engineering_contexts.py`); full backend regression (all tests),
full frontend structural suite, and a combined multi-spec Playwright
regression (Phasor/Overcurrent/Impedance/Sequence/Distance/Playback/
Related-Waveforms/bare-context) all pass. **Real-browser Playwright
coverage was added from day one**
(`browser-tests/distance_protection_analysis.spec.js`, 19 scenarios,
run 2x clean in isolation plus as part of the combined regression) —
continuing the "no Playwright coverage gap" discipline Sequence
Components' own slice established. Three pre-existing, unrelated flaky
Playwright tests (two in `phasor_analysis.spec.js`, one in
`playback.spec.js` — none touching any Distance Protection code path,
all confirmed passing in isolation) were found and reported (not
silently fixed) during this session's own regression verification — see
[DECISIONS.md — DEC-099](DECISIONS.md#dec-099--distance-protection-v1-the-fifth-analysis-menu-analyzer-mho-and-quadrilateral-zone-characteristic-evaluation-on-phase-phase-fault-loop-impedance)'s
own closing section for the full diagnosis; `[OPEN]` for a future,
separate task, per the exact precedent DEC-097/DEC-098 already
established.

**Flake cleanup (2026-09-19) — two of the three DEC-099 items above are
now `[CLOSED]`.** The Phasor Manual Input timing flake was a test-
synchronization bug (a too-weak readiness wait in
`phasor_analysis.spec.js`, fixed there — no production code changed).
The Playback stray-404 flake was a genuine production race (an
in-flight `/phasor-diagram` request could still complete, and log to
the browser console, after `resetToNewWorkspace()`'s workspace DELETE)
— fixed with one shared, reused `AbortController` wired into the
existing `wwPhasorFetchJson()`/`wwClearWorkspace()` choke points in
`frontend/index.html`. Both verified with 20/20 consecutive targeted
passes and a 5x full-Analysis-suite regression. The third item ("Speed
selection 4x") remained outside this task's named scope and was still
`[OPEN]` at that point.

**Bug fix (2026-09-20) — toggling a channel display immediately after
opening a just-uploaded recording could wipe the entire channel
sidebar.** Discovered as an intermittent (~40-50% under natural timing)
failure while validating Compliance Slice 1; confirmed pre-existing and
unrelated to Compliance (reproduced identically on a clean pre-
Compliance baseline). Root cause, confirmed by direct reproduction (a
console-error listener caught the actual uncaught exception, not
assumed): opening a recording (`selectSource()`) refreshes the
workspace viewport (`wwRefreshWorkspaceBounds()` →
`wwApplyAndFetchGroupViewport()`), which calls `Plotly.relayout()` on
every current panel's chart element. A channel toggled ON at almost the
same moment (`wwAddSelectedChannels()`) already has a panel in
`ww.panels` (so the relayout loop sees it) but its own
`Plotly.newPlot()` hasn't run yet (only after that channel's own
waveform fetch resolves) — `Plotly.relayout()` on an uninitialized
chart throws (`Cannot read properties of undefined (reading
'_guiEditing')`), and that uncaught exception propagated into
`selectSource()`'s own catch block, which misidentified it as "could
not reach the backend" and wiped the entire sidebar, discarding the
engineer's own just-completed toggle along with every other channel's
row. **Real production bug** (a real user could hit this), not test-
only. Every OTHER Plotly-touching loop over `ww.panels` in this file
already guards on `panel.plotlyReady` first (15+ call sites) — this was
the one missed site. **Fix**: one guard line
(`if (!panel.plotlyReady || !panel.chartEl) continue;`) in
`wwApplyAndFetchGroupViewport()`'s own relayout loop, matching the
established convention exactly. Verified via disable-fix-then-verify:
6/12 failures with the guard removed, 0/55 with it restored. New
regression added to `browser-tests/smoke.spec.js` (the same natural-
timing reproduction — a genuine same-tick synchronous-ordering race
that an injected network delay could not reliably force wider, tried
directly — with stronger assertions than a bare aria-pressed check):
20/20 consecutive passes. Full backend suite, relevant frontend
structural tests, and a 74-test Analysis/Compliance/Playback/smoke
regression all pass. No DECISIONS.md entry — a scoped bug fix, not an
architectural change.

**Compliance & Capability Slice 1 (2026-09-19) — a new, SIXTH top-level
page, deliberately independent of Analysis (workspace shell only, see
[DEC-100](DECISIONS.md#dec-100--compliance--capability-is-a-top-level-application-function-independent-of-analysis-slice-1-is-a-workspace-shell-only)
and [COMPLIANCE_CAPABILITY.md](COMPLIANCE_CAPABILITY.md)).** Main-menu
order: Recordings, Waveform, Table, Calculated Channels, Analysis,
**Compliance**. `#pageCompliance` has no Engineering Context lifecycle,
no shared Playback mount, no Analysis Input Source, and no
Phasor/Overcurrent/Impedance/Sequence/Distance coupling — opening it
never initializes or alters any of that state (verified directly).
Reuses Analysis's own `.ww-analysis-type-nav` sub-nav component for its
own function list (currently one entry, "Voltage" — conceptually
`Compliance └── Voltage`), same visual language, no second design
system. Slice 1 renders a static five-section workflow shell
(Measurement → Reference Layers → Event Alignment → Comparison Chart →
Results, in that visual top-to-bottom order — Measurement/Reference
Layers/Event Alignment sit compactly side by side, Comparison Chart is
deliberately the single largest section, `aspect-ratio: 16/7` with
`min-height: 320px`, never a tiny fixed height), every section showing
a neutral empty state only — no fabricated values, no fake LVRT/HVRT
curves, no fabricated compliance verdict. A few controls exist as
visibly disabled layout-UAT placeholders only (quantity select, "+ Add
Reference," Shift/t0 alignment buttons) — none wired to real behavior.
No profile JSON, no backend evaluation, no normalization, no alignment
logic, no persistence, no new backend endpoint anywhere in this slice.
UI/UX (workflow order, section placement, chart prominence,
terminology, density, spacing, responsive behavior) is explicitly
subject to owner UAT and expected to change. New structural coverage
(`backend/tests/test_frontend_compliance.py`) and real-browser coverage
(`browser-tests/compliance.spec.js`, 10 scenarios: menu order, page
open/close, Voltage sub-nav, all five sections in order, chart
dominance, navigation lifecycle/isolation from Analysis and every other
top-level page, 1366px/1024px responsive/no-overflow checks) — all
passing, run repeatedly clean. One PRE-EXISTING, unrelated flake
(`smoke.spec.js`'s own recording-row-click assertion) was investigated
and confirmed NOT caused by this slice — reproduced identically (5/5
failures) on a clean pre-Compliance baseline checkout, reported per
Change Governance, not silently patched, left for a future separate
task.

**Owner UAT CSS refinement (2026-09-20, frontend-only, no logic
change).** `#pageCompliance` gained the same page-level `display: flex;
flex-direction: column; gap: 16px; padding: 20px 24px; overflow-y:
auto; height: 100%;` block (plus the required paired `[hidden] {
display: none; }` override — this codebase's own recurring `[hidden]`-
vs-author-`display`-property gotcha, already hit twice before for
`#pageAnalysis`/`#pageCalculatedChannels`) every other flex-column
top-level page already had; it had none before. `#wwComplianceMeasurementSelect`
used to overflow the Measurement card and encroach into Reference
Layers at narrower widths — real root cause: `.ww-compliance-measurement-field`'s
own `min-width: 0` override never actually took effect, since `.ww-
phasor-field`'s own conflicting `min-width: 220px` rule is declared
LATER in the file and wins an equal-specificity tie by source order;
fixed by re-targeting the override at the element's own ID
(`#wwComplianceMeasurementField`, which wins unconditionally regardless
of source order) and adding an explicit `width`/`min-width`/`box-sizing`
rule on the select itself. `.ww-compliance-config-row` also gained a
missing `min-width: 0` (a flex item of `.ww-compliance-panel` with no
override otherwise refuses to shrink below its own content's intrinsic
width). New Playwright regression (`browser-tests/compliance.spec.js`):
the select's own bounding box stays contained within the Measurement
card (and never overlaps Reference Layers) at 1024px/800px. Commit
`3447f24`.

**Compliance & Capability Slice 2 — Measurement Selection + Normalization
Foundation (2026-09-20).** Implements ONLY the Measurement section +
underlying normalization; Reference Layers/Event Alignment/Comparison
Chart/Results remain exactly Slice 1's own static placeholders. The
engineer chooses the assessment quantity FIRST from a fixed nine-entry
Voltage catalogue (Phase A/B/C, Line-Line AB/BC/CA, Min/Max Three-Phase,
Positive Sequence — `app.domain.compliance_measurement.VOLTAGE_
QUANTITIES`, the one source of truth, never duplicated as static
frontend HTML). **Channel/phase resolution reuses the Engineering
Context Detection ALGORITHM directly
(`app.domain.engineering_context_detection.detect_engineering_contexts()`),
never the Engineering Context FEATURE** — Compliance still does not
register as an Engineering Context consumer (DEC-100, unchanged); no
Bay selector, no `wwAnalysisRegisterContextConsumer()`, no Playback, no
Analysis Input Source, no `EngineeringContext` object ever created/
read/persisted by Compliance. See
[DECISIONS.md — DEC-101](DECISIONS.md#dec-101--compliance-slice-2-resolves-voltage-phase-roles-by-independently-re-running-the-engineering-context-detection-algorithm-never-by-becoming-an-engineering-context-consumer)
for the full architectural record of this distinction.

**Instantaneous vs RMS input representation is read from authoritative
metadata, never guessed from a channel name** — reuses the EXACT
metadata-first/detector-fallback hierarchy `check_rms_eligibility()`/
Phasor's own `_waveform_form_eligible()` already established
(`AnalogChannelSummary.waveform_form` wins when trusted; otherwise
`app.domain.rms_detector.classify_waveform_form()` on the channel's own
full sample array); an `UNCERTAIN` verdict or disagreeing resolved
roles is `STATUS_AMBIGUOUS_METADATA`, never a guess. **Normalization
order** (raw recording → engineering units → RMS/fundamental
representation → phase/line-line/sequence quantity → per-unit
conversion) reuses, unchanged: `app.domain.phasor.estimate_phasor()`
for an instantaneous input's own fundamental RMS (never a second DFT/
RMS engine); `app.domain.sequence_components.compute_symmetrical_
components()` for Positive Sequence (never a second Fortescue
transform); and — the task's own explicit disturbance-time
prohibition — a derived line-line quantity (no direct Vab/Vbc/Vca
channel) is computed ONLY from two genuine complex phase phasors
(`Vab = Va - Vb`), **never the `VLL = sqrt(3) * VLN` shortcut**, which
requires both phases to carry angle information (i.e. both
instantaneous) — an already-RMS, angle-less pair is `STATUS_
UNSUPPORTED_REPRESENTATION`. A direct Vab/Vbc/Vca channel, when
present, is used verbatim, never re-derived even when the individual
phases also resolve. Base/Assessment Unit reuse the existing
group-aware Per-Unit model verbatim via `measurement_group_view_
service.build_group_view()` (task section 7 — no second Compliance-
specific base model): a shared, configured Voltage Measurement Group
across every resolved role yields `pu` + nominal LL kV + L-G/L-L;
no group is a normal Engineering-Units state, never an error; roles
spanning two DIFFERENT groups is `STATUS_INVALID_BASE`.

**The live "switch assessment quantity" endpoint never actually computes
a numeric value** — `evaluate_voltage_measurement()` (backing
`GET .../compliance/voltage/measurement`) determines status/resolved-
input-channels/Instantaneous-vs-RMS/"Derived As"/Base entirely from
channel-level metadata; it never calls `estimate_phasor()` or the new
`compute_voltage_quantity_value()`, since Compliance has no selected-
time/Playback concept yet (Event Alignment/t0 is still out of scope)
and the Measurement UI itself shows no numeric reading this slice
either. `compute_voltage_quantity_value()`/`estimate_phasor()`/
`compute_symmetrical_components()` are fully implemented and golden-
tested directly against synthetic waveforms
(`backend/tests/test_compliance_measurement_domain.py`), proving the
computation path correct and ready for a later slice's actual
selected-time wiring without prematurely exposing it.

Two new workspace-scoped, read-only endpoints in a dedicated router
(`app/api/v1/compliance.py`, never Engineering-Context-scoped):
`GET .../compliance/voltage/quantities` and `GET .../compliance/
voltage/measurement?quantity_id=...`. New `app/domain/compliance_
measurement.py`, `app/services/compliance_measurement_service.py`,
`app/schemas/compliance.py` — zero changes to any existing domain/
service/endpoint. Frontend: the Measurement select is now real and
backend-populated (`wwComplianceLoadQuantities()`); selecting a
quantity renders a compact Status/Input/Input Type/Derived As/Base/
Assessment Unit summary (`.ww-compliance-measurement-summary`, reusing
`.ww-phasor-status-row` verbatim — no new status-color system),
re-evaluated on every Compliance page visit so a source uploaded/
removed elsewhere never leaves a stale result. New tests: `test_
compliance_measurement_domain.py` (13 golden vectors), `test_compliance_
measurement_service.py` (13 eligibility/guardrail scenarios), `test_
compliance_measurement_api.py` (4 HTTP wiring), `test_frontend_
compliance.py`'s new Slice 2 structural classes (9 tests), and
`browser-tests/compliance_measurement.spec.js` (14 real-browser
scenarios: dropdown catalogue, quantity switching, single-phase/
three-phase cases, Instantaneous/RMS summaries, Base metadata display,
1366/1024/800px responsive, Analysis/Playback isolation) — two new
committed ASCII COMTRADE fixtures (`compliance_smoke_three_phase`,
`compliance_smoke_rms_phase_a`, the latter hand-verified against the
real `classify_waveform_form()` detector before being committed, since
COMTRADE never sets `waveform_form` metadata). Full backend regression,
full frontend structural suite, and the full Playwright suite (149
scenarios) all pass.

**Compliance & Capability Slice 2 UAT correction — role resolution is
now scoped to an explicitly SELECTED Bay/Measurement Group, same day
(2026-09-20).** Owner UAT identified that the Slice 2 flow above was
ambiguous the moment a workspace contains more than one Voltage
Measurement Group (bay): a `Va` in Bay A and an independently-owned
`Va` in Bay B are both real, valid channels — reporting this as
`ambiguous_measurement_metadata` ("Multiple channels match Va across
the loaded recordings...") was the wrong diagnosis, since there was no
naming conflict, only a missing selection step. **Corrected workflow:
select a Bay/Measurement Group FIRST (a new "Bay / Measurement Group"
select sits above Assessment Quantity in the same Measurement card),
then role resolution/normalization runs only against that group's own
`channel_refs`.** Reuses the EXISTING `app.domain.measurement_group`
model verbatim (`MeasurementGroup.channel_refs`, the same model the
group-aware Per-Unit feature already uses) — no second, Compliance-
specific bay concept was introduced. See
[DECISIONS.md — DEC-102](DECISIONS.md#dec-102--compliance-measurement-scopes-role-resolution-to-an-explicitly-selected-measurement-group-bay-reusing-the-existing-measurement-group-model-verbatim--never-a-second-bay-concept-never-engineering-context)
for the full record; DEC-100/DEC-101 are both unaffected (Compliance
still does not open/depend on Advanced Analysis, Playback, or
Engineering Context — the new Bay picker is a completely different,
pre-existing model).

A new, lean, read-only, Compliance-only endpoint, `GET .../compliance/
voltage/measurement-groups`, lists every Voltage-kind group in the
workspace whose own grouping is not itself contested (`status !=
needs_review`), built by reusing the already-existing `MeasurementGroupRegistry.
list_for_workspace()` (previously present at the service layer, not
previously exposed workspace-wide over REST — the existing `app.api.v1.
measurement_groups` router stays source-scoped and unchanged for its
own CRUD/configuration purpose). `GET .../compliance/voltage/measurement`
now REQUIRES an explicit `measurement_group_id` query parameter.
Auto-selects when exactly one valid group exists; requires an explicit
choice for two or more; never guesses. A duplicate `Va` genuinely
WITHIN one selected group's own membership (two differently-named
member channels that both parse to phase A) remains `ambiguous_
measurement_metadata`, reworded "...within the selected Measurement
Group." Because every resolved role is now, by construction, a member
of the ONE selected group, the former cross-group `STATUS_INVALID_BASE`
trigger is structurally unreachable through this path and was removed
from `_base_for_group()` (a single `build_group_view()` lookup on the
selected group). Switching a quantity that becomes invalid in the newly
selected group never silently substitutes another quantity — the
select's own value is preserved and the summary reports whatever status
genuinely applies (e.g. `missing_inputs`).

**Files**: `app/services/compliance_measurement_service.py`
(`resolve_voltage_role_catalogue_for_group()` replaces the former
workspace-wide function; `list_compliance_voltage_groups()` new),
`app/api/v1/compliance.py` (new group-list endpoint;
`measurement_group_id` now required), `app/schemas/compliance.py` (new
`ComplianceMeasurementGroupOut`), `app/services/errors.py` (new
`ComplianceMeasurementGroupNotVoltageKindError`). `frontend/index.html`
(new `#wwComplianceGroupField`/`#wwComplianceGroupSelect` above
Assessment Quantity, sharing the same ID-scoped containment fix
pattern the owner's own earlier CSS refinement, commit `3447f24`,
established; `wwComplianceLoadGroups()`/`wwComplianceRenderGroupOptions()`/
`wwComplianceOnGroupChange()`/`wwComplianceRenderMeasurementCardState()`).
`app.domain.compliance_measurement` (normalization math) is completely
unchanged — this was explicitly a selection-scope correction, not a
math correction. Tests substantially reworked: `test_compliance_
measurement_service.py` (17 tests, including "cross-bay duplication is
not ambiguous"/"same-group duplication is still ambiguous"/"group
controls base"), `test_compliance_measurement_api.py` (11 tests),
`test_frontend_compliance.py`'s new `TestComplianceMeasurementGroupSelectorStructure`
(6 tests), and a reworked `browser-tests/compliance_measurement.spec.js`
(18 real-browser scenarios: one-group auto-select, two-groups-
duplicate-Va, group-specific missing phase with kept quantity
selection, full group-switch summary update, both selects' responsive
containment). `test_compliance_measurement_domain.py`'s 13 golden tests
are completely unchanged. Full backend suite (5480 tests) and full
Playwright suite (151 scenarios) pass.

**Compliance & Capability Slice 2 UAT correction #2 — Bay/Measurement
Group discovery/bootstrap (2026-09-23).** Owner UAT found a further
real workflow gap: a workspace containing obvious multi-bay Voltage
channel sets (e.g. `KPDN1`/`KPDN2`/`SLKS`/`MCRS`/`SGT1`, each a full
phase triplet) still showed "No Measurement Group is available for
this workspace." on Compliance. **Exact root cause, confirmed by direct
reproduction: `app.services.measurement_group_service.generate_
suggested_groups_for_source()` — the ONE function that ever creates a
`MeasurementGroup` from automatic detection — has never had ANY
automatic trigger anywhere in this codebase** (its own docstring
already said so: "deferred to whichever later slice first needs the
result to be observable"). Before this correction, a group was only
ever created manually or by explicitly opening "Manage Measurement
Groups" and clicking "Suggest" per source. Compliance's own group-list
endpoint/filtering were already correct — the registry was simply
empty. Classified as root cause A (groups never materialized) + E
(Compliance had no bootstrap of its own).

**Fix: Compliance is the "later slice" the existing function's own
docstring anticipated.** `wwComplianceLoadGroups()` now calls the
EXISTING, unchanged `POST .../measurement-groups/suggest` endpoint for
every loaded source not yet attempted this session, BEFORE listing
groups — mirroring the Analysis workspace's own proven
`wwAnalysisDiscoverUncoveredSources()` bootstrap for Engineering
Context. Safe because that endpoint is already idempotent/additive-
only. No new detection algorithm was written — `detect_measurement_
groups()` is unchanged; this was a missing CALLER, not a missing
engine. See
[DECISIONS.md — DEC-103](DECISIONS.md#dec-103--compliances-baymeasurement-group-picker-automatically-bootstraps-the-existing-measurement-group-detection-for-every-loaded-source-mirroring-the-analysis-workspaces-own-proven-engineering-context-bootstrap)
for the full record.

**A second, related gap fixed the same day**: `GET .../compliance/
voltage/measurement-groups` used to exclude `needs_review` groups
entirely, making a "discovered but uncertain" workspace look identical
to a genuinely empty one. The endpoint now returns every Voltage-kind
group of any status; the frontend buckets into `wwComplianceUsableGroups()`/
`wwComplianceReviewRequiredGroups()`. The Measurement card now shows
three distinct states: no groups discovered ("No Voltage Measurement
Group is available for this workspace." + "Manage Measurement Groups"),
groups discovered but all need review ("Voltage Measurement Groups were
found, but they require review before use." + "Review Measurement
Groups"), or usable groups available (normal Bay selector flow). A
`needs_review` group is still never selectable in the dropdown and
never silently trusted for role resolution — DEC-102's own guardrail is
unchanged. The "Manage/Review Measurement Groups" button reuses the
EXISTING Measurement Groups management modal verbatim (an overlay, not
a navigation, so Compliance's own state is never disturbed); closing
that modal now refreshes Compliance's own group list when Compliance is
the active page.

**Files**: `app/services/compliance_measurement_service.py`
(`list_compliance_voltage_groups()` no longer filters by status),
`app/api/v1/compliance.py` (docstrings only, response shape unchanged).
`frontend/index.html` (new `wwComplianceBootstrapGroupsIfNeeded()`/
`wwComplianceSuggestGroupsForSource()`/`wwComplianceUsableGroups()`/
`wwComplianceReviewRequiredGroups()`/`wwComplianceOpenManageGroups()`,
new `#wwComplianceManageGroupsBtn`, `wwComplianceRenderMeasurementCardState()`
extended for the three-way state, one added line in
`wwCloseMeasurementGroupsModal()`). Two new committed ASCII COMTRADE
fixtures (`compliance_smoke_multibay`: four clean bays verified
directly against `detect_measurement_groups()` to produce four
independent `suggested` groups; `compliance_smoke_review_required`: one
bay with deliberately mixed representation, verified directly to
produce `needs_review`). New tests: `test_compliance_measurement_api.py`'s
new `TestMeasurementGroupBootstrapDiscovery` class (4 tests) plus one
needs_review-inclusion test, `test_frontend_compliance.py`'s new
`TestComplianceMeasurementGroupBootstrapAndReviewState` class (6 tests),
and 6 new `browser-tests/compliance_measurement.spec.js` scenarios
(direct-to-Compliance multi-bay discovery with no prior page visit,
re-visiting never duplicates groups, review-required empty state +
action, Manage action open/return-intact, review-then-confirm moves a
group from review-required to usable). Zero changes to `app.domain.
measurement_group_detection`, `app.services.measurement_group_service`,
`app.services.measurement_group_registry`, or any existing Measurement
Groups endpoint/UI. Full backend suite (5491 tests) and full Playwright
suite (156 scenarios) pass.

**Shared post-upload workspace preparation (2026-09-23).** Owner UAT
generalized the previous two fixes into an application-wide invariant:
*"Once an event file is uploaded successfully, every function that can
operate on that file should be ready to use independently. No function
should require the user to first open Waveform, Analysis, Manage
Measurement Groups, or any other page merely to trigger hidden
preparation/bootstrap work."* DEC-103's own Compliance-specific frontend
bootstrap, and Analysis's pre-existing `wwAnalysisDiscoverUncoveredSources()`,
both fixed their OWN page's independence but were still page-owned, not
workspace/source-lifecycle-owned — a third or fourth page (Table,
Calculated Channels) needing the same independence would have meant a
third or fourth duplicated bootstrap.

**Fix: one authoritative backend choke point**, `app.services.workspace_
preparation_service.prepare_workspace_source()`, called from BOTH — and
the only two — source-registration call sites in the backend
(`app.api.v1.sources.upload_comtrade_source()` for COMTRADE, `app.api.v1.
preparation_sources.post_convert_preparation_source()` for CSV/Excel),
immediately after each one's own `WorkspaceRegistry.add()` succeeds. It
runs the EXACT SAME two existing functions the two page-owned bootstraps
already called (`generate_suggested_groups_for_source()`, `generate_
suggested_contexts_for_source()`) — no new detection algorithm, only the
WHEN moved from "whenever a page happens to open" to "the moment the
source exists." Never turns a discovery failure/uncertainty into an
upload failure (both calls wrapped independently, upload already
succeeded and is never rolled back); idempotent by construction (both
underlying functions already skip a cluster entirely if any one of its
channels is already claimed, by any status); synchronous (pure
sub-millisecond channel-name pattern matching, no I/O). See
[DECISIONS.md — DEC-104](DECISIONS.md#dec-104--successful-source-upload-triggers-shared-workspacesource-preparation-measurement-group--engineering-context-discovery-no-top-level-function-may-depend-on-another-page-having-been-opened-first)
for the full record, including the audit that confirmed Measurement
Group and Engineering Context discovery are the ONLY two genuine shared-
metadata lifecycle gaps in the codebase (Time Groups are pure/stateless
and need no preparation step at all).

**DEC-103's and Analysis's own frontend bootstraps are KEPT, reclassified
as fallback-only** (doc comments only, no behavior change) — by the time
either page opens, the backend has normally already done the work, so
both are now pure no-ops on the common path; they remain as defense-in-
depth for a group/context deleted after upload, or a pre-DEC-104
workspace. Neither Compliance's nor Analysis's own readiness depends on
these functions running any more.

**Files**: new `app/services/workspace_preparation_service.py`
(`prepare_workspace_source()`, `WorkspaceSourcePreparationResult`).
`app/api/v1/sources.py` and `app/api/v1/preparation_sources.py` (three
new `Depends()` params each, one call each). `frontend/index.html`
(doc-comment reclassification only). New `browser-tests/post_upload_
readiness.spec.js` (4 scenarios: direct upload-to-Compliance, direct
upload-to-Analysis, both in one session, multi-source idempotency) — none
seed any Measurement Group/Engineering Context via a direct API call,
unlike every other Playwright suite in this repo, since the point is that
upload alone is sufficient. A significant, EXPECTED ripple across ~15
existing backend test files (and `browser-tests/compliance_measurement.spec.js`)
that manually construct Measurement Groups/Engineering Contexts on
realistic, phase-detectable channel names — each updated to clear
whatever the now-automatic discovery created immediately after upload.
Zero changes to `app.domain.measurement_group_detection`, `app.domain.
engineering_context_detection`, or `app.domain.time_grouping`. Full
backend suite and full Playwright suite pass.

**Production regression fix (2026-09-23, same day) — Analysis stopped
auto-selecting a bay after DEC-104.** Owner UAT: *"Analysis/Analyzer
worked before DEC-104, but does not work after DEC-104."* **Root cause,
confirmed by direct reproduction (real browser, real backend, zero test
workarounds), NOT a data/API defect**: every analyzer's own "auto-select
the first usable bay" behavior was wired to `wwAnalysisPublishFreshContextsDiscovered()`,
which fired ONLY from inside `wwAnalysisDiscoverUncoveredSources()`'s own
BLOCKING branch — the branch that only runs when Analysis's very first
fetch for a workspace returns an EMPTY context list. Before DEC-104 that
was always true on a fresh upload (nothing could exist yet); after
DEC-104 a freshly-uploaded source's context is normally already fully
formed by the time Analysis opens, so that first fetch returns a
non-empty list immediately, the blocking branch never runs, and the
"fresh" signal never fires for any of the five analyzers — each one fell
through to its own "Select an Engineering Context to begin." empty
state, requiring a manual click before ANY analyzer would resolve or
compute anything, even though the bay was already fully listed in the
selector. The Engineering Context itself (id/status/members/phase) is
byte-for-byte identical either way — confirmed by diffing the two
creation paths directly.

**Fix**: `wwAnalysisPublishContexts()` is now the ONE place deciding
whether a published list is "fresh" — the first time THIS workspace
session ever has a usable list, tracked via a new
`wwAnalysisContextState.everPublishedUsableContexts` flag — firing the
same `wwAnalysisPublishFreshContextsDiscovered()` regardless of whether
the list came from the immediate fetch (DEC-104's upload-time
preparation), the blocking bootstrap (pre-DEC-104/fallback path), or the
background pass adding a later source. The now-redundant explicit
fresh-fire call inside `wwAnalysisDiscoverUncoveredSources()`'s own
blocking branch was removed. See
[DECISIONS.md — DEC-105](DECISIONS.md#dec-105--dec-104-follow-up-analysiss-own-auto-select-the-first-bay-signal-is-decoupled-from-whenhow-an-engineering-context-was-created)
for the full record, including why `needs_review`/"covered source"
semantics and early-discovery/calculated-channel timing were both
investigated and confirmed NOT contributory (both pre-existing,
unchanged by DEC-104).

**Why DEC-104's own acceptance test missed this**: its "upload -> directly
to Analysis" scenario manually called `selectOption()` before checking
values rendered — the SAME "clear/replace before testing" blind spot
this fix's own task specification warned about, just with a manual
SELECT instead of a manual CLEAR. `browser-tests/post_upload_readiness.spec.js`
now asserts auto-selection directly (no manual `selectOption()`) and
gained a dedicated `phasor_smoke_three_phase`-based suite (6 new tests)
proving all five analyzers (Phasor/Overcurrent/Impedance Locus/Sequence
Components/Distance Protection) independently auto-resolve, auto-compute,
and auto-render immediately after upload with zero manual context
selection — all seven new/changed assertions verified to FAIL against
the pre-fix code and PASS against the fix. `test_frontend_phasor_analysis.py`'s
two structural tests asserting the OLD fresh-fire location were updated
to assert the new one. Full backend suite and full Playwright suite pass.

**Production regression fix, part 2 (2026-09-23, same day) — DEC-105
only partially restored Analysis.** Owner UAT: *"some analyzers now
work, Overcurrent still has an issue, Impedance Locus still has an
issue."* **Root cause, confirmed by direct reproduction with a new
mixed-capability fixture — NOT a data/API defect**: DEC-105 restored the
"fresh context available" SIGNAL but every analyzer still blindly picked
`contexts[0]`, the first context in list order, regardless of whether it
actually satisfied that analyzer's own required roles. Invisible for
Phasor/Sequence Components (both degrade gracefully to a partial result
-- resolved roles render, unresolved ones show "Missing", never a hard
failure), but silently broken for Overcurrent (needs one Current role
for its own selected phase), Impedance Locus (needs a matching Voltage+
Current pair), and Distance Protection (needs the full four-role
Voltage+Current set its own selected fault loop requires) whenever
`contexts[0]` happened to lack what they needed. Reproduced directly:
new fixture `mixed_capability_multibay.cfg/.dat` (KPDN1 Voltage-only
listed first, KPDN2 full Voltage+Current, SLKS Current-only) uploaded
with zero manual seeding -- Overcurrent/Impedance/Distance all
auto-selected KPDN1 and rendered nothing, while Phasor/Sequence
Components auto-selected the SAME KPDN1 and rendered correctly-partial
results.

**Fix**: new shared frontend helpers `wwAnalysisFetchInputResolution()`/
`wwAnalysisFindFirstCompatibleContext()` reuse the EXISTING `GET
.../engineering-contexts/{id}/input-resolution` endpoint (`app.services.
analysis_input_resolution_service`, completely unchanged) to ask, for
each candidate context in order, whether it resolves every role the
analyzer's own currently-selected phase/loop needs -- the frontend never
re-implements Voltage/Current/phase matching itself, only decides WHICH
`(analysis_kind, mode)` pairs to ask about. Overcurrent's/Impedance's/
Distance's own `onFreshContextsDiscovered()` handlers are now `async`,
using this to skip incompatible contexts and select the first genuinely
usable one; if none qualify, a new analyzer-specific message is shown
("No Engineering Context contains the required Current input for
Overcurrent." / "...required Voltage and Current inputs for Impedance
Locus." / "...for Distance Protection.") instead of silently rendering
nothing. Phasor and Sequence Components are unchanged -- confirmed
already correct by direct reproduction. The existing "never steal a
manual selection" guardrail is preserved, checked both before and after
the now-async compatibility search. See
[DECISIONS.md — DEC-106](DECISIONS.md#dec-106--dec-105-follow-up-initial-engineering-context-auto-selection-is-analyzer-compatibility-aware-reusing-the-existing-input-resolution-endpoint--never-merely-the-first-context)
for the full record.

**Files**: `frontend/index.html` only (new shared helpers; three
analyzers' fresh-context handlers made async; three new
`WW_XXX_MSG_NO_COMPATIBLE_CONTEXT` messages; one new
`wwDistanceRoleKeyToInputResolutionMode()` helper). Zero backend
changes. New fixture `backend/tests/fixtures/comtrade/mixed_capability_multibay.cfg/.dat`.
`browser-tests/post_upload_readiness.spec.js` gained 7 new scenarios (5
verified to FAIL against the pre-fix code and PASS against the fix).
`backend/tests/test_frontend_phasor_analysis.py` (one structural
assertion updated for the now-async Overcurrent handler). Full backend
suite and full Playwright suite pass.

**Production regression fix, part 3 (2026-09-23, same day) — DEC-106
fixed role compatibility but not analyzer input eligibility.** Owner
UAT, against a context DEC-106 had already auto-selected as "role-
compatible": Overcurrent — *"The resolved current channel is not an
eligible instantaneous waveform input for RMS evaluation."* Impedance
Locus — *"One or both required phasors are not available for this
phase."* **Root cause, confirmed by direct reproduction with a new
fixture — NOT a data/API defect**: DEC-106's own compatibility check
(`GET .../input-resolution`) only proves a role EXISTS (Level 1 — role
identity); it never checked whether the resolved channel's own waveform
REPRESENTATION (instantaneous vs. RMS/magnitude) is eligible for the
requesting analyzer's actual computation (Level 2) — a separate check
`compute_overcurrent_analysis()`/`compute_phasor_diagram()` themselves
already perform, just AFTER role resolution. A context whose Current
channel is RMS-shaped passes DEC-106's role check every time yet still
fails real computation every time. Reproduced directly: new fixture
`representation_eligibility_multibay.cfg/.dat` (RMSBAY — proper Voltage,
RMS-shaped Current, listed first; INSTBAY — both proper) uploaded with
zero manual seeding — Overcurrent/Impedance/Distance all auto-selected
RMSBAY and rendered nothing (or, computed directly, the exact owner-
reported messages verbatim); Phasor/Sequence Components auto-selected
the SAME RMSBAY and rendered correctly-partial results.

**Compatibility levels established** (now the standing vocabulary for
this feature area): Level 1 — role compatibility (DEC-106). Level 2 —
analyzer input eligibility / waveform representation (this fix). Level
3 — runtime computation availability at a PARTICULAR playback instant
(deliberately never checked by auto-selection, at any level — a
momentarily-quiet window must never permanently disqualify an otherwise-
good context).

**Fix**: new backend-authoritative preflight `GET .../engineering-contexts/{id}/input-readiness`
(mirrors `/input-resolution`'s own `analysis_kind`+`mode` shape),
backed by two new functions each mirroring their own existing
computation function's FIRST phase precisely (role resolution ->
candidate fetch -> reference frequency -> waveform-form eligibility)
while never performing the time-windowed estimate itself (no
`analysis_time` parameter at all): `app.services.overcurrent_analysis_service.check_overcurrent_readiness()`
and `app.services.phasor_analysis_service.check_phasor_diagram_readiness()`
(the SAME function Impedance/Distance/Sequence Components all reuse
under their own `analysis_kind` — one shared phasor-eligibility rule,
never a per-analyzer copy). The frontend's own `wwAnalysisFindFirstCompatibleContext()`
needed no logic change at all -- only its own fetch helper repointed
from `/input-resolution` to `/input-readiness`, a strict superset check.
See
[DECISIONS.md — DEC-107](DECISIONS.md#dec-107--dec-106-follow-up-initial-context-auto-selection-must-also-check-analyzer-input-eligibility-waveform-representation-not-merely-role-identity--a-new-backend-authoritative-input-readiness-preflight-distinct-from-role-compatibility-and-from-runtime-computation-availability)
for the full record, including why calling the full analyzer
computation as the selector test was explicitly rejected (a transient
Level 3 failure must never disqualify a genuinely good context).

**Files**: `backend/app/services/overcurrent_analysis_service.py`/
`phasor_analysis_service.py` (new readiness functions), `backend/app/schemas/analysis_input_resolution.py`
(`AnalysisInputReadinessOut`), `backend/app/api/v1/engineering_contexts.py`
(new endpoint). Zero changes to any existing computation/detection
function -- confirmed by the full existing backend suite passing
unmodified. `frontend/index.html` (one fetch helper repointed). New
fixtures `representation_eligibility_multibay.cfg/.dat` and
`representation_eligibility_none.cfg/.dat`. New backend test file
`test_analysis_input_readiness_api.py` plus new test classes in
`test_overcurrent_analysis_service.py`/`test_phasor_diagram_service.py`.
`browser-tests/post_upload_readiness.spec.js` gained 6 new scenarios (5
verified to FAIL against the pre-fix frontend and PASS against the
fix). Full backend suite and full Playwright suite pass.

**Production regression fix, part 4 (2026-09-23, same day) — the shared
waveform-form fallback detector itself was corrected to multi-window
classification.** Owner UAT: *"KPDN1 Overcurrent is rejected as non-
instantaneous, even though the waveform display clearly shows a genuine
instantaneous AC current waveform... becomes heavily disturbed around
the fault/event, then collapses close to zero."* Preceded by a
dedicated investigation-only session (no production change) that
confirmed the root cause with hard evidence: `app.domain.rms_detector.classify_waveform_form()`
evaluated its five indicators ONCE over ONE long aggregate slice (the
first up to 1 second of the record); a genuine disturbance record
legitimately mixes multiple physical states within that same slice
(clean pre-fault, fault, near-zero post-clearance collapse), and the
collapse tail diluted the slice-wide zero-crossing-ratio and targeted-
frequency-correlation indicators enough to drop a genuinely
instantaneous current below confidence (2 instantaneous votes / 0
magnitude votes, short of the 4-vote floor) — even though a clean
pre-fault 5-cycle window and a disturbance-centered 5-cycle window each
independently scored 5/5 confident votes.

**Fix**: cycle-based multi-window classification, reusing the EXISTING
five indicators/thresholds verbatim (the confirmed problem was window
AGGREGATION, never threshold tuning). The representative region (still
capped at 1 second, unchanged) is tiled with deterministic, non-
overlapping, `nominal_frequency_hz`-derived 5-cycle windows; each is
classified independently via the SAME original per-window vote logic
(extracted, unchanged, into `_classify_slice()`); the channel-level
result requires at least 2 informative windows agreeing with zero
opposing votes (the same "more evidence, no contradicting evidence"
shape one level up). A window whose own RMS is below 10% of the whole
region's RMS (scale-relative, never an absolute unit threshold) is
skipped as uninformative -- proven necessary directly, since a real
collapse tail's own measurement noise could otherwise accumulate
spurious votes. When fewer than two windows fit, this falls back to the
original single-slice classification unchanged, so short-record
behavior is completely unaffected -- all 10 pre-existing detector tests
pass unmodified. Four adversarial genuine-RMS/magnitude shapes (a slow
positive envelope, a stepped RMS-output shape, a full-wave-rectified
signal, a mostly-flat noisy signal) were proven to never become falsely
instantaneous under the new design. See
[DECISIONS.md — DEC-108](DECISIONS.md#dec-108--dec-107-follow-up-the-shared-waveform-form-fallback-detector-is-corrected-to-cycle-based-multi-window-classification-so-a-genuine-disturbance-record-pre-fault--fault--post-clearance-collapse-is-no-longer-misclassified-uncertain-merely-because-one-long-aggregate-slice-mixes-its-own-multiple-physical-states)
for the full record, including the sensitivity-sweep evidence, the
rejected "any instantaneous window" rule, and the conservative single-
window boundary this design deliberately does NOT relax.

**Propagates through the ONE shared detector to every consumer, no
analyzer-specific bypass**: Overcurrent's real one-cycle RMS
calculation, Impedance's real phasor+impedance-point calculation,
Distance Protection's real loop calculation, and calculated-channel RMS
creation all now succeed end to end for a genuine disturbance record,
proven directly through the real API with a new committed fixture
(`disturbance_record_multibay.cfg/.dat`).

**Files**: `backend/app/domain/rms_detector.py` only for production
logic. Zero changes to `evaluate_rms()`, `estimate_trailing_rms_at_time()`,
`estimate_phasor()`, `compute_impedance_point()`, or Distance Protection
math. New test coverage: `test_rms_detector.py` (`TestMultiWindowDetection`,
`TestMultiWindowDoesNotWeakenGenuineRmsSafety`), `test_calculated_channel_service.py`
(`TestRmsEligibilityDisturbanceRecord`), new
`test_dec108_disturbance_record_integration.py` (13 scenarios), new
fixture `disturbance_record_multibay.cfg/.dat`, and 4 new
`browser-tests/post_upload_readiness.spec.js` scenarios -- all 17
behavior-changing assertions verified to FAIL against the pre-fix
detector (via a temporary `git stash` of `rms_detector.py` alone) and
PASS against the fix. DEC-107's own RMSBAY/INSTBAY fixture regression
preserved exactly. Full backend suite and full Playwright suite pass.

**Compliance & Capability Slice 3 — Reference Profiles, Reference
Layers, and static Comparison Chart rendering (2026-09-23).** Owner UAT
for the DEC-104 through DEC-108 Analysis regression chain passed
(closed); work resumed on Compliance. A generic `ReferenceProfile`
domain model (`app/domain/reference_profile.py` — never Grid-Code-
specific; category/quantity/unit/display-window/evaluation-window/
tolerance/lower-and-upper-boundary fields, `constant`/`linear` segments,
frozen right-continuity discontinuity semantics, "never silently repair
bad data" validation), a built-in catalogue loader that ships with ZERO
production profiles (task's own explicit "do not fabricate Malaysia
Grid Code values" constraint — no authoritative verified source exists
in this repo), two new in-memory workspace-scoped registries (custom
profiles, active layers — mirroring `MeasurementGroupRegistry`'s exact
shape), a new dedicated router (`/reference-profiles`, `/reference-
layers`, `/reference-layers/chart-data`), an active Reference Layers
card, three new modals (Add Reference / Manage Profiles / a table-first
numeric profile editor — no freehand curve dragging anywhere), and a
real Plotly-rendered Comparison Chart (reference curves only, no
measured waveform, no evaluation).

**Mid-implementation product-requirement amendment — Reference Layers
must work without an uploaded recording.** The owner sent this as a
genuine correction while the slice was already in progress: Reference
Profiles/Layers/the Comparison Chart's static rendering must never be
gated behind a source/Bay/Measurement Group/quantity existing.
Compliance is now architecturally two independent inputs (Measurement,
Reference Layers) joined only at the Comparison Chart. Compatibility is
three-way (`compatible` / `incompatible` / `not_yet_applicable`) — "no
Measurement selected" is its OWN state, never collapsed into
"incompatible". Uploading a source into a workspace with already-
configured Reference Layers never resets them (the two new registries
are wired into the "Start New Workspace" DELETE lifecycle hook only,
never into any upload endpoint — persistence-across-upload is the
DEFAULT behavior of the existing in-memory-registry-keyed-by-workspace-id
pattern, DEC-015/DEC-019, not a special case). The Comparison Chart's
own axes derive entirely from the active, visible layers' own profiles
(x-axis: union of display windows; y-axis: the first visible layer's own
unit, with a genuine unit mismatch handled explicitly — excluded from
plotting but never hidden from the layer list).

See [DECISIONS.md — DEC-109](DECISIONS.md#dec-109--compliance-slice-3-a-generic-reference-profilereference-layer-domain-model-static-comparison-chart-rendering-and-a-reference-subsystem-lifecycle-fully-independent-of-any-uploaded-recording)
and [COMPLIANCE_CAPABILITY.md](COMPLIANCE_CAPABILITY.md) for the full
architectural record. New tests: `test_reference_profile_domain.py`
(31), `test_reference_profile_builtins.py` (8), `test_reference_profile_service.py`
(35), `test_reference_profile_api.py` (22), `test_frontend_compliance.py`
updates (`TestComplianceOutOfScopeSlice3`, `TestComplianceReferenceLayersStructure`),
and `browser-tests/reference_profiles.spec.js` (9 real-browser
scenarios, inspecting actual Plotly trace data). Full backend suite and
full Playwright suite pass. Event Alignment, Results, and every
evaluation/breach/tolerance/verdict concept remain out of scope, exactly
as before.

**Compliance & Capability architecture refinement — Assessment
Definition separates ReferenceProfile from HOW a measured quantity is
derived (DEC-110, 2026-09-24).** Owner product review, after Slice 3
UAT passed conceptually: `ReferenceProfile.evaluation_quantity` (one of
Slice 2's own nine canonical quantity ids) was too tightly coupled to
one measured convention — a real grid-code/utility/OEM requirement
often specifies only the boundary curve, leaving HOW to reduce a
three-phase recording to one comparable value (minimum of VAB/VBC/VCA,
minimum of VA/VB/VC, positive-sequence voltage, each phase
independently, or genuinely unstated) to a separate, sometimes entirely
unstated, convention.

**New, standalone `AssessmentDefinition` domain model**
(`app/domain/assessment_definition.py`, zero dependency on `app.domain.
reference_profile` to avoid a circular import): `quantity_family`
(`voltage`), `representation` (`line_line_rms`/`phase_ground_rms`/
`positive_sequence_rms`/`unspecified`), `phase_treatment`
(`minimum`/`maximum`/`each_phase`/`single`/`unspecified`), an optional
`member` (`A`/`B`/`C`/`AB`/`BC`/`CA`, only meaningful for a `single`
line-line/phase-ground pick), `measurement_location`, and `provenance` —
every field defaults to `unspecified`, a fully valid "not yet confirmed"
state, never an error, never silently guessed. `ReferenceProfile.
evaluation_quantity` is retired, replaced by `assessment_definition:
AssessmentDefinition`. Validated combinations carry real engineering
meaning (an aggregate treatment never takes a member; positive-sequence
has no member concept; `single` with line-line/phase-ground REQUIRES a
member; `each_phase` is not yet supported for `line_line_rms`).

**Canonical Slice 2 measurement quantities are completely unchanged**
(`app.domain.compliance_measurement.VOLTAGE_QUANTITIES`, zero lines
touched) — the frozen distinction, in the owner's own words: "canonical
measurement quantities = what Powerwave CAN CALCULATE; assessment
definition = what a REQUIREMENT tells Powerwave to use." All nine
legacy `evaluation_quantity` ids migrate unambiguously to an
`AssessmentDefinition`; an unrecognized one becomes fully `unspecified`
with the original string preserved as `legacy_quantity_hint`. JSON
schema bumped to v2 (`assessment_definition` object) — v1
(`evaluation_quantity` string) remains a read-only, import-only
migration path; every new export always writes v2.

**Compatibility is now ALWAYS `not_yet_applicable`** — there is no
measurement resolver yet to determine whether a profile's own required
assessment trace can actually be derived from a selected Measurement, so
`compute_layer_compatibility()` never returns `compatible`/`incompatible`
in this codebase today; this is the direct, necessary consequence of the
model split, not a regression. The profile editor's old "Evaluation
quantity" select is retired, replaced by a compact "Assessment
Definition" section (Voltage representation / Phase treatment / Specific
member (shown only when applicable) / Measurement location /
Interpretation source, human labels only, never raw enum names); the
Reference Layers card and Add Reference picker both gained a one-line
assessment summary (e.g. "Assessment: Minimum Line-Line RMS at
Connection Point" / "Assessment convention not specified").

**A genuine, pre-existing regression was discovered (not caused) during
full-Playwright validation for this refinement**:
`analysis_related_waveforms.spec.js` and every Analysis analyzer's own
Playwright suite (Phasor/Overcurrent/Impedance/Distance/Sequence
Components) upload a fixture then manually `POST .../engineering-
contexts` to seed a bay — this now 409s (`channel_already_in_context`)
because DEC-104's own shared post-upload preparation already
auto-creates an Engineering Context for the same channels before the
test's own manual POST runs. Confirmed reproducible on a byte-identical,
disposable `git worktree` checkout of the prior commit (`667159d`, zero
DEC-110 changes present) via a raw HTTP request, no browser involved —
this is an Analysis-area regression, unrelated to Compliance, and
explicitly out of this refinement's own task scope ("implement a
targeted architecture refinement only"); reported to the owner rather
than fixed here. See [COMPLIANCE_CAPABILITY.md](COMPLIANCE_CAPABILITY.md)'s
own "Assessment Definition (DEC-110)" section for the full account,
including the one directly-Compliance-related casualty of the same
investigation that WAS fixed (`browser-tests/compliance.spec.js` still
asserted Slice 1's own retired disabled "+ Add Reference" state, missed
when DEC-109 activated it).

See [DECISIONS.md — DEC-110](DECISIONS.md#dec-110--compliance-slice-3-refinement-referenceprofile-is-separated-from-how-a-measured-quantity-is-derived--a-new-assessmentdefinition-model-bridges-the-reference-boundarycurve-to-compliance-slice-2s-canonical-measurement-quantities-with-unspecified-as-a-first-class-state-and-no-measurement-resolver-implemented-yet)
for the full architectural record. New tests: `test_assessment_
definition.py` (32), plus updates across `test_reference_profile_
domain.py`, `test_reference_profile_service.py`, `test_reference_
profile_api.py`, `test_frontend_compliance.py`
(`TestAssessmentDefinitionEditorStructure`), and `browser-tests/
reference_profiles.spec.js` (new `test.describe("Compliance Slice 4
(DEC-110)")`, 5 scenarios). Full backend suite passes; full Playwright
suite passes with the one pre-existing, unrelated Analysis-area
exception noted above.

**Update (2026-09-24) — the pre-existing Analysis-area regression above is
now CLOSED, in a dedicated session (DEC-112).** Root cause confirmed
exactly as suspected here: a stale test-harness assumption in six
Analysis Playwright spec files, predating DEC-104, never a production
defect. Fixed test-only via a new shared helper
(`browser-tests/support/engineering_context_helpers.js`) that discovers
and reuses the context DEC-104's own upload-time preparation already
created, rather than duplicating it. Two separate, genuine, pre-existing
issues were found and reported (not fixed, out of scope) during the same
investigation: a narrow Phasor Playback claim/refine timing race, and an
O(point_count) performance characteristic in the Impedance Locus/Distance
Protection locus endpoints (~13s per 120-point request, measured directly
against a freshly-started backend). Full Playwright: ~125 pre-existing
failures reduced to 7, all traced to those two separate findings, zero
remaining DEC-104 conflicts. See
[DECISIONS.md — DEC-112](DECISIONS.md#dec-112--pre-existing-analysis-playwright-regression-dec-104-onward-browser-suites-that-manually-post-an-engineering-context-now-discoverreuse-the-one-upload-time-preparation-already-created-instead-of-duplicating-it)
for the full record.

**Update (2026-09-24, same day) — the first of DEC-112's own two
reported-but-unfixed findings, Phasor's initial claim/refine timing race,
is now CLOSED (DEC-113).** A dedicated fetch-cancellation controller lets
Phasor's own "this exact instant matters now" requests (Pause/Restart/
seek-commit/initial claim/a Time Group relabel) cancel a still-in-flight,
now-superseded fetch instead of queuing behind its own real network
latency — mirrors an already-established per-fetch abort/replace pattern
elsewhere in this codebase, confirmed Phasor-only (Overcurrent/Impedance/
Distance/Sequence each carry their own independent, unfixed copy of the
same latent gap, deliberately out of this session's own scope). DEC-112's
OTHER finding (Impedance/Distance locus-computation performance) remains
open and untouched. `phasor_analysis.spec.js`: 40/40 passing across two
consecutive full runs. See
[DECISIONS.md — DEC-113](DECISIONS.md#dec-113--dec-112-follow-up-phasors-initial-claimrefine-timing-race-is-closed--a-superseding-this-exact-instant-matters-now-request-now-cancels-a-still-in-flight-now-stale-one-instead-of-merely-queuing-behind-however-long-its-own-real-network-round-trip-takes)
for the full record.

**Update (2026-09-24, same day) — the second and last of DEC-112's own
two reported-but-unfixed findings, Impedance Locus/Distance Protection
locus-computation performance, is now CLOSED (DEC-114).**
`compute_impedance_locus()`/`compute_distance_locus()` no longer repeat
`compute_phasor_diagram()`'s entire `analysis_time`-independent static
preparation (role resolution, candidate fetch, reference-frequency
agreement, waveform-form eligibility) once per one of up to 120 locus
sample points — a new shared `prepare_phasor_diagram()`/
`evaluate_prepared_phasor_diagram()` primitive in
`phasor_analysis_service.py` runs that preparation ONCE per locus
request and evaluates each sample time cheaply against it.
`compute_phasor_diagram()` itself is now built from these same two
primitives, so its own external behavior (and every existing Phasor/
Impedance/Distance test) is unchanged. Measured: the realistic
worst-case 120-point Impedance Locus (unknown-metadata roles, triggering
the algorithmic waveform-form classifier) dropped from 10.647s to
0.350s (~30.4x) in-process; a real end-to-end HTTP request against a
freshly-started backend completed in ~80-114ms, vs. DEC-112's own
directly-measured ~13s. Per-point failure semantics (early-window,
current-too-small) and static whole-request failure semantics
(reference-frequency conflict applying identically to every point) are
both fully preserved, proven by a new 10-test backend suite. Full
Playwright (clean environment, freshly-started backend): 309 passed, 0
failed, 8.2 minutes — vs. DEC-113's own 283 passed/26 failed in ~32
minutes; zero `ECONNRESET`/resource-exhaustion artifacts. Investigation
also surfaced and ruled out an unrelated stale-dev-server artifact (a
multi-hour-old backend process left bound to port 8000 across many
prior `npx playwright test` invocations in the same session) that had
nothing to do with the fix itself — see DEC-114's own record for the
full account. **DEC-112 is now fully closed: both of its own reported
findings (DEC-113, DEC-114) are resolved.** See
[DECISIONS.md — DEC-114](DECISIONS.md#dec-114--dec-112s-second-follow-up-impedance-locusdistance-protection-locus-performance-is-closed--a-shared-prepare_phasor_diagramevaluate_prepared_phasor_diagram-primitive-replaces-n-repeated-full-diagram-computations-with-one-preparation-and-n-cheap-evaluations)
for the full record.

**Compliance & Capability jurisdiction-neutrality architecture invariant
+ portable-persistence lifecycle + provenance metadata expansion
(DEC-111, same day, 2026-09-24).** Owner UAT and follow-up product/
engineering review, continuing directly from DEC-110: *"Powerwave must
remain country-neutral, utility-neutral, OEM-neutral. Do not hardcode
Malaysian Grid Code, GB Grid Code, ENTSO-E, AEMO, Huawei, etc. into
production calculation code... For this application there is currently
no user account, no per-user profile storage. Therefore do NOT introduce
a 'User Library' database or localStorage."*

**Jurisdiction-neutrality was already true in substance (the built-in
catalogue has always shipped empty, DEC-109; nothing in production code
has ever branched on a jurisdiction name) — DEC-111 makes it an
explicit, enforced, regression-proof invariant.** New `backend/tests/
test_reference_profile_jurisdiction_neutrality.py` tokenizes every
production Reference Profile source file (`app.domain.reference_profile`/
`reference_profile_builtins`/`assessment_definition`/`reference_layer`,
`app.services.reference_profile_registry`/`reference_layer_registry`/
`reference_profile_service`, `app.schemas.reference_profile`, `app.api.
v1.reference_profiles`) and strips every COMMENT and STRING token
(docstrings included) before checking the remainder for named
jurisdictions/OEMs (Malaysia, GB Grid Code, ENTSO-E, AEMO, Huawei) --
deliberately NOT a brittle whole-repo string ban (which would
immediately false-positive on this project's own extensive DEC-109/110/
111 documentation that names these same terms as examples of what must
never be hardcoded). A profile's own DATA may legitimately say "Malaysia
Grid Code 2025" (task's own "bundled profile != hardcoded requirement"
distinction); a CODE BRANCH keyed on that name may not, ever.

**Bundled profiles remain architecturally possible and are explicitly
distinct from a hardcoded requirement**: a future deployment could ship
`reference_profiles/malaysia_grid_code_2025.json` while another ships
`gb_grid_code_xxx.json`, both validated through the identical, unchanged
parser — production ships zero by default today, both because no
authoritative verified source exists in this repo (DEC-109, unchanged)
and because defaulting to any ONE jurisdiction would itself violate
neutrality.

**Provenance/version metadata expanded** (`ReferenceProfileMetadata`):
`jurisdiction`, `authority`, `document_title`, `document_revision`,
`effective_date`, `source_section`, `source_page`, `manufacturer`
(renamed from Slice 3's `brand`/`source_document`/`source_revision` --
a safe rename, custom profiles are session-scoped only). Every field
stays optional. **Never assume a newer revision replaces an older one**
-- two profiles representing different revisions of the same
jurisdiction/document (e.g. "2025" and "2027") coexist as entirely
independent `ReferenceProfile` objects, each addable as its own
Reference Layer simultaneously; no "latest version" concept exists
anywhere in this codebase, proven by dedicated coexistence tests at the
domain/service/API/browser layers. Schema stays at `schema_version = 2`
(DEC-110's own bump) -- the metadata expansion is purely additive.

**Portable JSON is the persistence mechanism, named as an explicit
product lifecycle** (the mechanics were already exactly DEC-109's own
architecture): Portable Reference Profile JSON -> user keeps it locally
-> Import into Powerwave -> validate -> temporary session/workspace
profile -> add as Reference Layer. An imported/custom profile exists
only for the current app/workspace lifecycle; Export is the durable save
mechanism the engineer actually controls -- no server-side persistence
was added, none should be until a genuine account/database requirement
exists.

**UI terminology aligned to generic, jurisdiction-neutral wording**:
"Manage Profiles" -> "Reference Library", "+ New Custom Profile" -> "+
Create Custom Reference", "Import JSON…" -> "Import Reference…" --
never "My Profiles"/"User Library"/a jurisdiction-specific label, since
there are no user identities in this application. Empty-state wording
revised to read as an intentional product state ("No reference profiles
loaded. Create a custom reference or import one below.") rather than a
loading failure.

**Real local-file download/upload flow directly browser-tested**:
`reference_profiles.spec.js` gained scenarios using `download.saveAs()`
+ `setInputFiles()` against the real `<input type="file">` element
(never bypassing the UI via a direct API call) -- a full local round
trip, a malformed local file rejected inline, and a v1-schema local file
still migrating correctly.

See [DECISIONS.md — DEC-111](DECISIONS.md#dec-111--compliance-is-architecturally-jurisdiction-neutral-reference-requirements-are-portable-json-data-never-engine-code-provenanceversion-metadata-lets-independent-revisions-coexist-importedcustom-profiles-are-session-scoped-only-json-is-the-durable-persistence-mechanism)
and [COMPLIANCE_CAPABILITY.md](COMPLIANCE_CAPABILITY.md) for the full
architectural record. New tests: `test_reference_profile_jurisdiction_
neutrality.py` (9), plus `TestProvenanceMetadataDEC111`/
`TestRevisionCoexistenceDEC111` in the domain/service test files,
`TestProvenanceMetadataAndRevisionCoexistenceHttp` in the API tests,
`TestReferenceLibraryTerminologyDEC111`/`TestJurisdictionNeutralUiDEC111`
in the frontend structural tests, and a new
`test.describe("Compliance Slice 4/5 (DEC-111)")` block in
`reference_profiles.spec.js` (5 real-browser scenarios). Full backend
suite passes; every Compliance-specific Playwright suite passes; the
pre-existing, unrelated Analysis engineering-context regression DEC-110
already reported remains unaddressed here too (still out of scope,
still awaiting a dedicated session).

**Flake cleanup (2026-09-19, continued) — the third and final DEC-099
item ("Speed selection 4x") is now `[CLOSED]`; DEC-099 has zero
remaining `[OPEN]` items.** Test-synchronization bug, no production
defect: the authoritative Playback engine (`wwPlaybackTick`/
`wwPlaybackSetSpeed`/Play/Pause/Restart/Seek) was audited end to end
and found already correct — `speed` is one controller-wide field,
untouched by Play/Pause/Restart/Seek, end-of-range clamps exactly with
a clean stop. The actual failure was reproduced directly: the original
test's own FIXED 600ms request-counting window occasionally lets the
first throttled `/phasor-diagram` fetch (throttle ~100ms, wall-clock-
paced, independent of `speed`) land just outside that window by
scheduling jitter (`diagramFetchCount === 0`, 1/30 isolated runs) — not
a production race. Fixed by waiting authoritatively for the first fetch
before measuring the rate over a further bounded window
(`browser-tests/phasor_analysis.spec.js`, test-only). Five new
deterministic 4x tests added to `browser-tests/playback.spec.js`
(state+UI+actual engine rate, mid-play switch, Pause/Resume, Seek,
end-of-range clamp) — all 30/30 consecutive passes. Full diagnosis and
fix details:
[DECISIONS.md — DEC-099](DECISIONS.md#dec-099--distance-protection-v1-the-fifth-analysis-menu-analyzer-mho-and-quadrilateral-zone-characteristic-evaluation-on-phase-phase-fault-loop-impedance)'s
own final `[CLOSED]` closure note.

**Bug fix (2026-09-18) — Sequence Components vector shaft/color
rendering (owner UAT, renderer/style only, no math changed).** Owner
report: sequence values appeared to calculate correctly, but the
diagram showed a dominant component (e.g. V1, far from the origin) as
an isolated arrowhead with no visible connecting shaft, and the
intended Positive/Negative/Zero sequence-identity colors did not appear
applied. Root cause, confirmed by direct reproduction (not assumed):
`wwSequenceRoleColor()` returned a bare `var(--ww-seq-positive)` with
no fallback — unlike this codebase's own established `var(x, fallback)`
defensive-CSS convention (see `.ww-annotation`'s own comment on exactly
this risk: a stale/version-mismatched cached `theme.css` predating a
recently-added token). With `--ww-seq-positive/-negative/-zero`
unresolved, the shaft `<line>`'s own `stroke="var(...)"` (its ONLY
color source) degrades to SVG's own initial value `none` — an
invisible shaft, even though its own geometry is completely correct —
while the arrowhead `<polygon>`'s `fill="var(...)"` degrades to
`black` (stays visible, wrong color); the `<text>` label survives only
because a separate stylesheet rule (`fill: var(--text)`) always
outranks the inline attribute. Reproduced exactly (screenshot
pixel-for-pixel matches the owner's description) by directly unsetting
the three tokens in a real browser. **Fix**: each of the three lookups
in `wwSequenceRoleColor()` now carries `var(--ww-seq-x, var(--text-dim))`
— the same defensive pattern this codebase already uses elsewhere,
falling back to the SAME `--text-dim` token this function already used
for an unrecognized role. The healthy/normal rendering path (a
present, up-to-date `theme.css`) is unchanged — same colors as before.
`wwPhasorRoleColor()` (Phasor's own function) was deliberately left
untouched, out of this fix's explicit narrow scope. No domain math,
Recording calculation, Manual calculation, ratio, basis-conversion, or
Playback behavior touched — exactly one function (a pure color-string
builder) changed. New Playwright coverage
(`browser-tests/sequence_components_analysis.spec.js`, +9 scenarios:
dominant V1/pure V2/pure V0/dominant I1/all-six-roles shaft-and-color
geometry assertions in Manual, an equivalent Recording-mode check, a
responsive check at 1366px/1024px, and one dedicated test that directly
reproduces the degraded-token scenario) — the dedicated regression test
was verified to genuinely fail before the fix
(`lineStroke === "none"`) and pass after it. Full backend regression,
full frontend structural suite, and Phasor/Analysis-shared Playwright
regression all pass. See
[SEQUENCE_COMPONENTS_ANALYSIS.md](SEQUENCE_COMPONENTS_ANALYSIS.md)'s
own "Vector rendering invariant and the shaft/color rendering bug fix"
section for the full record. No DECISIONS.md entry — a bug fix, not an
architecture change.

**Sequence Components closure/hardening pass (2026-09-18) — CLOSED as a
stable feature, zero remaining Sequence-specific open bugs/debt.** A
complete audit of every Sequence-specific implementation path (domain
math, service layer, API/schema, frontend state machine, Recording/
Manual input, Playback, Related Waveforms, vector renderer, scale
logic, visibility, ratios, angle convention, responsive layout, theme
tokens, tests, docs) — not assumed complete merely because existing
tests passed. **Result: no production defects found** beyond the
vector-shaft/color bug already fixed the same day (see above); every
other path was verified correct by direct code reading AND real-browser
testing. Two behaviors were **confirmed-and-documented, not changed**
(per the task's own "if changed, explain; if not, confirm and document"
framing): (1) hiding a role via the eye toggle never rescales the
remaining visible vectors — `wwSequenceFamilyMaxMagnitude()` includes
every `available` role regardless of its own visibility, identical to
`wwPhasorFamilyMaxMagnitude()`'s own precedent; (2) a sequence ratio's
own magnitude is never capped, only guarded against `Infinity`/`NaN` —
capping an extreme-but-real ratio would itself be an implicit
threshold/compliance judgment, which this feature explicitly excludes.
Naming/ordering (`V1`/`V2`/`V0`, positive→negative→zero) was found
already consistent everywhere — no `0,1,2` vs `1,2,0` mismatch existed.
No Sequence-specific `[OPEN]`/pending/TODO/FIXME items existed in the
codebase or `docs/project-memory/` before this pass (confirmed by
direct search) — there was nothing pending to close going in.
**Backend golden tests strengthened**: the unbalanced-input golden test
now asserts real/imaginary/magnitude/angle (was magnitude-only), plus a
new equivalent Current-domain unbalanced golden case. **Real-browser
coverage extended from 20 to 33 scenarios**
(`browser-tests/sequence_components_analysis.spec.js`): individual
dominant-color golden cases for all six roles (closing the I2/I0 gap),
a mixed-all-six-visible simultaneous-color case, dark-theme color
resolution, the visibility/scale-isolation rule, angle-wrap-around
display, the ratio-unavailable guardrail at the UI layer, context-
switch staleness (a genuinely different source/context, not a channel-
ref collision), and scale-legend/vector non-overlap at 1366px/1024px.
**Validation**: full Sequence Playwright suite run 10 consecutive times
(330/330, zero flaky failures); full backend regression; full frontend
structural suite; Phasor/Playback/Related-Waveforms/Analysis-context
regression; `git diff --check` clean. See
[SEQUENCE_COMPONENTS_ANALYSIS.md](SEQUENCE_COMPONENTS_ANALYSIS.md)'s
own "Closure-pass audit summary" section for the full record. No
DECISIONS.md entry — no architecture changed, confirmation/hardening
only.

**Pre-advanced-features Slice
F2 (realistic performance baseline, no DEC — measurement/test
infrastructure only, zero production code changed) establishes the
reproducible import/parse/waveform performance baseline the project
previously lacked.** The pre-existing `test_dec050_slice8_performance.py`
only ever measured the Per-Unit conversion overhead RATIO at the
`extract_waveform_range()` service layer against an in-memory
`ActiveSource` — never real upload/parse/HTTP. Slice F2 adds a
separate, standalone (never pytest-collected) benchmark,
`backend/tests/perf/baseline_runner.py`, plus deterministic synthetic
COMTRADE (BINARY, real row layout) and CSV fixture generators
(`backend/tests/perf/synthetic_comtrade.py`/`synthetic_csv.py`, no
committed large binaries), measuring three representative scenarios —
15 MB/40+16-channel and 75 MB/64+32-channel COMTRADE, 12 MB/20-channel
CSV — through the REAL upload → parse → in-memory registry → waveform
endpoint path, each phase isolated in its own fresh subprocess so peak
memory (`backend/tests/perf/mem_probe.py`: stdlib-only
`resource.getrusage()`/`ctypes` `GetProcessMemoryInfo`, cross-platform,
no new dependency) is never contaminated by fixture generation or a
prior scenario. Findings (full baseline, methodology, and caveats in
[docs/development/PERFORMANCE_BASELINE.md](../development/PERFORMANCE_BASELINE.md)):
import completes in under 1.7 s even for the 75 MB/562K-sample
scenario at ≈1.2 GB peak memory (well under the task's own "100 MB
→ >2 GB" concern bar); every waveform request (full-range AND a
reduced 2 s window, all three scenarios) completes under 50 ms with a
55-80 KB payload, bounded by the existing min/max-envelope reduction
regardless of recording size — read as no immediate architectural
concern for a future Event Playback consumer, though a genuine
playback loop was deliberately not simulated this slice. No
production code changed; small, fast correctness tests
(`backend/tests/test_performance_baseline.py`) run in normal
regression, the 10-100 MB benchmark itself does not (explicit command
only). Pre-advanced performance-readiness blocker closed.

**Pre-advanced-features Slice
F1 (calculated-channel dimensional-safety guardrail, no DEC — a
narrow bug fix closing an audit-identified gap, not a new product
decision) closes a real reachable fail-open case**:
`app.domain.calculated_channel.units_compatible()` used to allow any
multi-input operation (Addition/Subtraction) whenever EVERY input's
unit string was blank/missing, regardless of engineering type -- e.g.
a blank-unit Voltage channel plus a blank-unit Current channel was
previously accepted, which is numerically possible but dimensionally
meaningless. `units_compatible()` gained an optional
`engineering_types` argument (default `None`, fully backward-
compatible -- every pre-existing 1-arg call/test is unchanged) that is
consulted ONLY in the all-units-blank case, applying the exact same
"known value(s) present -> every input must share it" shape the unit
check itself already uses: a genuine mismatch among KNOWN
(non-`Undefined`) engineering types, including a known type mixed with
an unclassified one, is rejected; all-`Undefined` preserves the
original permissive behavior. The one call site,
`app.services.calculated_channel_service.create_calculated_channel()`,
now raises `IncompatibleUnitError` with an engineering-facing message
naming the actual conflicting channels/types for this new blank-unit
rejection path (e.g. "Cannot combine BRDC_VA and BRDC_IA: their units
are unspecified and their engineering types differ (Voltage vs
Current)."); the pre-existing known-unit-mismatch message is
unchanged. No unit system was introduced; per-unit measurement
grouping (DEC-050/DEC-051/DEC-052), time alignment, dependency
handling, unit prefix conversion, the operation set, and persistence
are all untouched. 4158 backend tests pass (up from 4144). See
[Implemented capabilities](#implemented-capabilities) (Calculated
channels entry).

**DEC-084 (Explicit Null
Resolution and Calculated-Channel Missing-Data Policy) is now an
IMPLEMENTED BASELINE end to end, including Data Preparation's own
algorithmic estimation and bulk constant fill** — Data Preparation
Slices 1-5 (explicit null as a distinct, resolved `WorkingOverlay`
state; single-cell and backend-scope-authoritative bulk Mark as Null; a
Data Issues panel + Data Quality summary; explicit-null preservation
through cleaned export, canonical conversion, and every downstream
display/cursor/annotation path), the Data Preparation missing-value
Fill/Estimate slice (single-cell **Estimate Missing Value** and
group-level **Fill / Estimate Missing Values** — the four algorithmic
methods plus issue-scoped **Constant Value** — reusing the SAME shared
`app.domain.missing_data_estimation` engine Calculated Channels
already used, gap-based scope transparency for mixed missing/invalid
gaps, and estimated/constant-fill visual states in the Raw Data
Preview), and Calculated Channel Slices 1-4 (per-channel `null_policy`
— Propagate Null/Treat Null as Zero/Require Manual Value/Estimate
Missing Data with a Hold Last/Nearest/Linear/Local Mean estimation
engine, always calculation-local and never mutating source or parent
arrays; Signal Builder UI; channel-level traceability). PCHIP
interpolation and a handful of other extensions remain intentionally
deferred — see the Calculated Channels and Data Preparation entries
under
[Implemented capabilities](#implemented-capabilities) for the full
record, the DEC-084 entry under
[Known intentional constraints](#known-intentional-constraints--deferred-items)
for exactly what remains deferred, and [HANDOFF.md](HANDOFF.md) for the
full implementation commit chain. A prior (2026-09-05) Preparation
Status integrity fix
([DECISIONS.md — DEC-083](DECISIONS.md#dec-083--preparation-status-must-reflect-the-effective-current-configuration-visible-to-the-user-a-manual-time-axis-is-unconditionally-blocking-never-ready-confirmed-or-not-and-a-time-axis-draft-that-differs-from-the-last-savedapplied-configuration-produces-its-own-blocking-unsaved-changes-issue-computed-live-client-side-with-zero-network-round-trip))
closes a real gap: the `manual` Time Axis interpreter (an engineer
assertion, never a real per-row reading) could previously reach
`is_ready=True`/"Ready for Powerwave" -- `readiness_service` never
encoded the SAME unconditional exclusion `is_time_axis_resolved()`/
`convert_preparation_source()` already both enforce, regardless of
`confirmed`. `readiness_service._time_axis_readiness_issues()` now
blocks any `manual` configuration outright (`ISSUE_TIME_AXIS_MANUAL_
UNRESOLVED`). Separately, the Data Preparation Time Axis form had no
"unsaved draft" concept at all -- a user could change the interpreter/
family/provenance/confirmed/columns without clicking Save while
Preparation Status kept describing the OLD, still-applied
configuration. `frontend/index.html` now compares the form's live
fields against the last-saved configuration client-side
(`wwDataPrepTimeAxisDraftIsDirty()`, zero network round trip) and
layers a synthetic blocking "Unsaved Time Axis changes" issue
(`wwDataPrepEffectiveIssueSummary()`) that the Preparation Status
headline/counts, View Issues, Continue-to-Powerwave, and Export Cleaned
Data ALL now read through, so they can never disagree. See
[Implemented capabilities](#implemented-capabilities). A prior same-day
hardening/transparency enhancement ([DECISIONS.md — DEC-082](DECISIONS.md#dec-082--explicit-time-axis-interpreter-selection-is-authoritative-auto-detection-may-recommend-but-a-central-allowed_families-compatibility-guard-blocks-confirmationmaterialization-whenever-an-explicitly-selected-or-restored-sample-interpreters-own-family-contract-does-not-match-what-was-actually-detected))
closes a real gap: an explicitly-selected sample interpreter (e.g.
`absolute_datetime`) whose own detected family did not actually match
its declared contract (e.g. genuinely bare time-of-day data) previously
reached `is_ready=True` and converted successfully as if nothing were
wrong -- the mismatch was never centrally guaranteed to block. Every
sample interpreter now declares its own `allowed_families` (`app/
services/time_axis_service.py`, right next to `interpreter_id`); a new
`DIAGNOSTIC_INTERPRETER_FAMILY_MISMATCH` (routing to the existing
`STATUS_NEEDS_ATTENTION`, added to `readiness_service`'s existing
blocking-code set) is applied centrally at all three `detect()` call
sites (save, live GET, dry-run preview) -- so `is_ready`/conversion/
export are all protected for free via the SAME pre-existing mechanism
`unparseable_datetime` already uses, never a new gate. The selected
interpreter is never silently changed: the Data Preparation Time Axis
panel now shows an inline "Use `<suggested interpreter>`" action on a
mismatch (existing progressive-disclosure diagnostics list, no new
modal) that only switches the dropdown when explicitly clicked.
`repeated_timestamp_precision_loss` is the one interpreter whose own
`allowed_families` genuinely lists two families
(`FAMILY_ABSOLUTE`/`FAMILY_PARTIAL`), matching what `_analyze_buckets()`
already intentionally supports. See
[Implemented capabilities](#implemented-capabilities). A prior same-day
enhancement
([DECISIONS.md — DEC-081](DECISIONS.md#dec-081--csvexcel-absolute-time-support-extended-to-minute-resolution-24-hour-time-of-day-and-explicit-ampm-hour-only-time-plus-fixed-duration-elapsed-units-minuteshoursdaysweeks-bare-hour-only-date-onlyweek-onlymonth-onlyyear-only-absolute-time-elapsed-monthsyears-and-the-existing-iso-reduced-precision-fast-path-gap-all-remain-explicitly-out-of-scope))
closes a real reported gap: `_TIME_PATTERNS` (the shared pattern table
`absolute_datetime`/`split_date_time` both use) had no 24-hour
minute-resolution pattern at all (`"3/6/2026 17:25"` was unparseable,
even though the 12-hour minute-only form already worked), and
`KNOWN_ELAPSED_UNITS` had no fixed-duration minutes/hours/days/weeks
despite the conversion mechanism trivially supporting them. Added:
`%H:%M` (24-hour minute resolution), explicit AM/PM hour-only
(`1pm`/`2am`, case-insensitive, with or without a space), and elapsed
`minutes`(60s)/`hours`(3600s)/`days`(86400s)/`weeks`(604800s) with
fixed, deterministic multipliers. Deliberately NOT added (see DEC-081
for the full boundary): bare 24-hour hour-only, absolute date-only/
week-only/month-only/year-only, and elapsed months/years (no fixed-
seconds factor exists for a calendar-variable unit, and this
interpreter never has an anchor date such a unit could be resolved
against). The pre-existing ISO-8601 reduced-precision fast-path gap
(`datetime.fromisoformat()` silently accepting date-only/week-only ISO
strings) remains unchanged and separately tracked. 55 new tests
(3039 -> 3094 passed). See [Implemented capabilities](#implemented-capabilities).

A prior-day (2026-09-04) correctness fix
(no DEC — a bug fix implementing already-expected behavior, not a new
owner-level product decision) closes a confirmed Data Preparation
Workspace concurrency race: rapid metadata edits (column role/
Engineering Quantity/Measured Unit, header row, data region, cell
edits, row exclusions, undo/redo/reset, worksheet switching) could
previously have their frontend state silently regressed or corrupted
because `wwDataPrepFetchPreview()` (the ONE function ~30 call sites
funnel through) applied whichever `/rows` response arrived last over
the network, not whichever request was fired last. Fixed entirely in
`frontend/index.html`, with **zero backend changes** — the backend's
own `WorkingOverlay` was already correct; every accepted edit was
already durable, just sometimes displayed out of order. Four layered
guards now protect every path through that one function: a monotonic
`previewRequestSeq` counter (only the latest request's response may
ever apply, the same pattern `wwTable.requestSeq`/
`channelEntry.requestSeq` already use elsewhere), explicit source/
worksheet-identity checks captured at request time, and a
`working_revision` monotonicity check (an older revision never
overwrites a newer one, even across the mutation-response path via
`wwDataPrepApplyOverlaySummary()`). A separate, per-column write-
serialization mechanism (`wwDataPrepEnqueueColumnWrite()`) closes the
confirmed Engineering-Quantity/Measured-Unit dependency race (a rapid
Quantity→Unit edit could previously reach the backend out of order and
be rejected with `400 invalid_measured_unit` since Measured Unit
validation depends on the column's current Quantity) — writes for the
SAME column (role/quantity/unit) are now strictly ordered, while
different columns continue to progress fully independently. A tenth
same-day enhancement
([DECISIONS.md — DEC-080](DECISIONS.md#dec-080--csvexcel-waveform-columns-may-carry-an-explicit-measured-unit-quantity-dependent-and-never-guessed-from-engineering-quantity-cleaned-exports-encode-it-as-an-additional-strict-suffix-a-re-upload-restores-analogchannelunit-now-reaches-per-unit-conversion-for-csvexcel-closing-the-dec-077-conversion-gap))
adds an explicit, user-selected **Measured Unit** for CSV/Excel
Waveform columns — a closed, quantity-dependent list (e.g. Voltage:
`V`/`kV`; Active Power: `W`/`kW`/`MW`/`GW`), separate from and never
guessed from Engineering Quantity (DEC-077). This closes a real
conversion gap DEC-077's own investigation had already surfaced:
`AnalogChannel.unit` was hardcoded to `""` for every CSV/Excel channel,
so Per-Unit conversion silently stayed `base_required` even with a base
correctly configured. `preparation_conversion_service.py` now writes
the selected Measured Unit into `AnalogChannel.unit` directly — the
entire fix, since `app.domain.per_unit`'s own conversion functions
already accepted and normalized a measured-unit string; zero changes
were needed to `per_unit.py`, `group_aware_per_unit.py`, or DEC-078's
Angle per-unit guardrail. Cleaned exports encode the unit as an
additional strict suffix (`"<label> (<Quantity>) [<Unit>]"`), restored
on re-upload without requiring the manifest; a blank unit remains valid
and is never a readiness blocker. See
[Implemented capabilities](#implemented-capabilities). A ninth
same-day enhancement
([DECISIONS.md — DEC-079](DECISIONS.md#dec-079--canonical-table-view-v1-a-read-only-one-recording-at-a-time-table-over-the-exact-canonical-disturbancerecord-with-a-new-boundedpaginated-get-sourcesidtable-endpoint-no-cross-source-merging-no-source-format-branching-no-workspace-synchronization-time-offsets))
implements **Canonical Table View v1**, replacing the previously-
disabled sidebar "Table" button and the Waveform|Table|Split
placeholder with a real, read-only table over one recording's exact
canonical `DisturbanceRecord` at a time — never a merge of multiple
recordings, never a reconstruction of the raw source file, never a
second copy of Waveform View's own plotting data. A new
`GET .../sources/{id}/table?offset=&limit=` endpoint returns exact,
unreduced canonical rows (deliberately NOT reusing the waveform
endpoint's point-budget/envelope reduction); a "row" is simply a slice
of the same shared `DisturbanceRecord.waveform_data` DataFrame every
analog and digital channel already lives in, so multi-rate COMTRADE and
irregular CSV/Excel timing both work with zero source-format branching
anywhere in the new code. Table time is always the recording's own
canonical source time — workspace synchronization offsets (manual
alignment, common t0, event sync) are a Waveform-View-only concept and
are never applied here. Pagination reuses the existing Data Preview
pagination UX verbatim; Per-Unit display mode is verified (via a
dedicated regression) to never affect table values. See
[Implemented capabilities](#implemented-capabilities). An eighth
same-day enhancement
([DECISIONS.md — DEC-078](DECISIONS.md#dec-078--voltage-anglecurrent-angle-channels-plot-on-a-secondary-right-y-axis-sharing-their-magnitude-siblings-panel-the-same-two-quantities-are-never-eligible-for-voltagecurrent-per-unit-conversion))
plots Voltage Angle/Current Angle channels on a genuine secondary
(right) Plotly Y-axis while keeping them in the SAME panel as their
magnitude sibling — panel grouping itself (by broad `engineering_type`)
is unchanged; only axis selection within a panel is new, keyed purely
on the canonical `engineering_quantity` (DEC-077), never source format.
A secondary axis appears only when a panel genuinely mixes an angle
channel with a non-angle one; an angle-only panel keeps its one axis,
retitled "Angle." The SAME enhancement closes a real risk the
investigation found: `engineering_quantity` never reached the plotting
layer before this (dropped one hop after the channel list fetch), and
the backend's own per-unit eligibility check keyed on broad
`engineering_type` alone — meaning a Voltage-Angle channel was
previously eligible for kV-scale/Voltage-Base per-unit conversion, a
physically meaningless operation. Voltage Angle/Current Angle are now
always `not_applicable` for per-unit conversion, regardless of
configuration; COMTRADE and calculated channels (whose
`engineering_quantity` stays "Undefined") are completely unaffected.
See [Implemented capabilities](#implemented-capabilities). A seventh
same-day enhancement
([DECISIONS.md — DEC-077](DECISIONS.md#dec-077--csvexcel-waveform-columns-may-carry-an-explicit-engineering-quantity-cleaned-exports-encode-it-as-a-strict-deterministic-label-suffix-that-a-re-upload-restores-without-depending-on-the-manifest))
adds an explicit, user-SELECTED "Engineering Quantity" for CSV/Excel
Waveform columns (Voltage/Voltage Angle/Current/Current Angle/Active
Power/Reactive Power/Frequency/ROCOF/Undefined), fixing the root cause
a prior-session investigation found: the existing channel classifier
(`classify_analog_channel()`) was never broken, CSV/Excel simply never
fed it a signal. Selecting a quantity flows straight into canonical
channel metadata (`AnalogChannel.parameter_type`) at conversion time,
reusing that SAME classifier unchanged — COMTRADE and calculated
channels are completely unaffected. Cleaned exports encode a known
quantity as a strict `<label> (<Engineering Quantity>)` header suffix
(e.g. `CBDK_V1 Magnitude (Voltage)`), which a re-upload restores
deterministically once the column is assigned the Waveform role — the
manifest is never required for restoration. See
[Implemented capabilities](#implemented-capabilities). A same-day UX
refinement (no DECISIONS entry — a straightforward navigation
improvement, not an architectural decision) gives the Data Preparation
Workspace's raw
preview pager First/Last buttons and direct page-number entry
alongside the existing Previous/Next: `[First] [Previous]  Page
[__] of N  [Next] [Last]`. First/Last jump straight to the target page
in one bounded request (reusing the exact same final-offset formula
"Go to Last Rows" already used, which remains a separate, Data-Region-
scoped control), never stepping through intermediate pages; the page
input validates `1 <= page <= total_pages` client-side and rejects
invalid values without a backend request. Purely frontend/render-
derived from the existing `offset`/`limit`/`total_row_count` preview
state — no backend/API change. DEC-075's Configured Time column
remains correctly anchored to the dataset's true first active row
across every navigation path (First/Previous/Next/Last/direct jump),
verified directly (see [Implemented capabilities](#implemented-capabilities)).
A sixth same-day enhancement
([DECISIONS.md — DEC-076](DECISIONS.md#dec-076--cleaned-exports-manifestprovenance-bundle-is-now-optional-the-default-export-cleaned-data-action-returns-the-cleaned-csvxlsx-directly-never-a-zip))
makes cleaned export's manifest/provenance bundle OPTIONAL: the default
"Export Cleaned Data" click now downloads the cleaned CSV/XLSX directly
(no ZIP, no forced `manifest.json`); a new, visually secondary
"Download with manifest" action performs the original DEC-074
ZIP+manifest export unchanged. Provenance capability itself is not
removed, only demoted from the default to an explicit opt-in — see
[Implemented capabilities](#implemented-capabilities). A fifth
same-day enhancement
([DECISIONS.md — DEC-075](DECISIONS.md#dec-075--data-preview-shows-a-read-only-derived-configured-time-column-once-the-time-axis-is-resolved-using-the-same-standardized-representation-and-normalization-semantics-as-cleaned-export-dec-074-and-canonical-conversion))
adds a read-only, virtual "Configured Time" column to the Data
Preparation Workspace's own raw/working preview TABLE (`GET .../rows`
gains an additive `configured_time` field) — once the Time Axis is
resolved, the engineer can directly SEE the exact standardized values
(ISO-8601 for absolute, relative seconds for every other family)
Powerwave will actually use, alongside the still-fully-editable
original source Date/Time columns, on every preview page (always
correctly anchored to the dataset's true first active row, never reset
by pagination). Reuses DEC-074's own representation/normalization
exactly — the two can never disagree. See
[Implemented capabilities](#implemented-capabilities). A fourth
same-day enhancement
([DECISIONS.md — DEC-074](DECISIONS.md#dec-074--cleaned-export-serializes-the-resolvedconfigured-time-axis-a-standardized-timetime-s-column-not-the-original-source-time-axis-columns-a-usable-time-axis-plus-at-least-one-waveform-column-is-now-required-before-a-reusable-cleaned-export-can-be-produced))
supersedes Slice 12's own original export-time policy: cleaned export
now serializes the RESOLVED/CONFIGURED Time Axis (one standardized
`Time`/`Time (s)` column, re-calling the already-confirmed interpreter
exactly like Slice 10's own canonical conversion does) instead of the
original source Time Axis columns verbatim — a reusable cleaned export
now REQUIRES a usable Time Axis plus at least one Waveform column (a
real behavior change from "export available regardless of readiness").
A third same-day UAT fix
([DECISIONS.md — DEC-073](DECISIONS.md#dec-073--csvexcel-preparation-uses-only-three-column-roles-time-axis-waveform-and-not-assigned-not-assigned-is-the-default-and-is-omitted-from-cleaned-export))
simplifies the CSV/Excel column-role model to exactly three roles —
`Not Assigned` (the default), `Time Axis`, `Waveform` — retiring
`Unknown`/`Metadata`/`Quality-Status`/`Ignore` and Slice 4's own
separate boolean ignore/unignore toggle. A second same-day UAT fix
simplifies the Time Axis confirmation UX: the generic "☐ Confirmed"
checkbox now appears ONLY when Powerwave is asking the engineer to
accept a derived/reconstructed timing suggestion — never for a plain
native reading, an ambiguity already resolved by an explicit date-
order/unit choice, or directly user-entered timing, all of which Save
alone already persists as usable. An earlier same-day fix recognized
2-digit years (`3/6/26`, `03-06-26`, etc.) for `dmy`/`mdy` date orders.
CSV/Excel ingestion Slices 1-12 (raw preparation through cleaned data
export) remain the current end of the implemented slice sequence.

## Current status

`oruxa_powerwave` is a working COMTRADE waveform-analysis web app: FastAPI
backend (`backend/app/`) + a single-page vanilla-JS frontend
(`frontend/index.html`, no framework/build step), deployed to DEV
(auto-deploy on `main`) with PROD available but held back manually. Beyond
COMTRADE upload/parse/browse, the app now has a full multi-source,
multi-panel waveform workspace with Time-Group-aware synchronization,
cursors, t0, annotations, a group-aware Per-Unit measurement model,
calculated channels, and digital-channel display, an `Analysis` page
hosting five engineering analyzers (Phasor/Overcurrent/Impedance Locus/
Sequence Components/Distance Protection), and — as of 2026-09-19 — a
SEPARATE, independent `Compliance` top-level page (see
[DEC-100](DECISIONS.md#dec-100--compliance--capability-is-a-top-level-application-function-independent-of-analysis-slice-1-is-a-workspace-shell-only)),
now with a real Voltage Measurement Selection + Normalization
Foundation as of 2026-09-20 (Slice 2, corrected the same day to scope
role resolution to an explicitly selected Bay/Measurement Group, and
corrected again 2026-09-23 so opening Compliance directly on a
multi-bay workspace auto-bootstraps Measurement Group discovery rather
than dead-ending, and — also 2026-09-23 — a real Reference Profile/
Reference Layer engine with static Comparison Chart rendering (Slice 3;
generic reference-profile domain model, built-in/custom profile
lifecycle, table-first profile editor, the Comparison Chart rendering
active reference boundaries via Plotly). **Reference Layers/Reference
Profiles work in a workspace that has never had a source uploaded at
all** — a deliberate, explicit product requirement, not an oversight;
Measurement stays a separate, optional input that becomes available
once a source/Bay/quantity exist, and uploading a source never resets
already-configured Reference Layers. Event Alignment/Results remain
Slice 1's own placeholders. As of 2026-09-24, a `ReferenceProfile` no
longer bakes in WHICH canonical measurement quantity it evaluates —
that is now a separate `AssessmentDefinition` (representation/phase
treatment/member/measurement location/provenance, DEC-110), so a
profile can express conventions like "minimum of the three line-line
RMS values" that Slice 2's own nine canonical quantities alone could
never represent, and can legitimately stay fully `unspecified` when a
requirement genuinely does not state one. No measurement resolver
exists yet to actually derive/compare a trace — compatibility is
therefore always `not_yet_applicable` today. As of 2026-09-24 (same
day), Compliance's own jurisdiction-neutrality became an explicit,
tested architectural invariant rather than an incidental fact (DEC-111):
production Reference Profile domain/service code is proven, by a
tokenizer-based structural test, to contain no named grid code/utility/
OEM as part of actual code (as opposed to documentation/comments
explaining the constraint itself); bundled profiles remain
architecturally possible but production still ships zero by default;
provenance/version metadata (`jurisdiction`, `authority`,
`document_title`, `document_revision`, `effective_date`,
`source_section`, `source_page`, `manufacturer`) lets independent
revisions of the same requirement coexist without Powerwave ever
assuming a newer one replaces an older one; and the portable-JSON-
import/export lifecycle (session-scoped only, no database, no
localStorage, no account system) was named as an explicit product model
with a real local-file download/upload flow browser-tested end-to-end.
UI terminology was aligned to generic wording ("Reference Library",
"Create Custom Reference", "Import Reference…") — never "My Profiles"/
"User Library"/a jurisdiction-specific label, since there are no user
identities in this application. See
[COMPLIANCE_CAPABILITY.md](COMPLIANCE_CAPABILITY.md),
[DEC-109](DECISIONS.md#dec-109--compliance-slice-3-a-generic-reference-profilereference-layer-domain-model-static-comparison-chart-rendering-and-a-reference-subsystem-lifecycle-fully-independent-of-any-uploaded-recording),
[DEC-110](DECISIONS.md#dec-110--compliance-slice-3-refinement-referenceprofile-is-separated-from-how-a-measured-quantity-is-derived--a-new-assessmentdefinition-model-bridges-the-reference-boundarycurve-to-compliance-slice-2s-canonical-measurement-quantities-with-unspecified-as-a-first-class-state-and-no-measurement-resolver-implemented-yet),
and
[DEC-111](DECISIONS.md#dec-111--compliance-is-architecturally-jurisdiction-neutral-reference-requirements-are-portable-json-data-never-engine-code-provenanceversion-metadata-lets-independent-revisions-coexist-importedcustom-profiles-are-session-scoped-only-json-is-the-durable-persistence-mechanism).
CSV/Excel ingestion is the current workstream — Slices 1-12 (raw preparation-source upload
through canonical `DisturbanceRecord` conversion, existing-waveform-
integration verification, and cleaned data export) are implemented;
progressive automation (Slice 13) is not (see
[Current next workstream](#current-next-workstream)).

## Architecture

**Backend** (`backend/app/`): FastAPI app via `create_app()`. Key domain
modules beyond the original COMTRADE port (`domain/source.py`,
`domain/timing.py`, `channel_classification.py`,
`digital_classification.py`): `time_grouping.py` (Time Group derivation),
`synchronization.py` (manual alignment offsets + t0), `calculated_channel.py`,
`measurement_group.py` / `measurement_group_detection.py` /
`voltage_group_config.py` / `current_group_config.py` / `voltage_reference.py`
/ `per_unit.py` (the Per-Unit measurement model), `event_detection.py` /
`rms_detector.py`, `event_reconstruction.py` (DEC-124; read-only
consumer of Time Groups and source placement). `providers/` holds `base.py`, `comtrade.py` and (since
2026-10-01, DEC-119) the native `ben/` package — no CSV/Excel provider
exists (CSV/Excel converts through the Preparation services).
`import_service.build_provider_manager()` registers `ComtradeProvider`
and `BenProvider` for source upload (DEC-120). No persistent storage of
uploaded event files (DEC-015, unchanged); the active workspace retains
each source's full-resolution parsed record in memory only (DEC-019).

**Time Groups** (DEC-057 and its follow-on TG-A…TG-H/TG-FINAL slices,
DEC-058 through DEC-069) are the current backbone of the multi-source
waveform workspace:

- Groups are derived by **overlap of sources' own raw recorded absolute
  intervals** (connected components over an overlap graph on
  `start_time`/duration), never mere start-time proximity. An elapsed-only
  source (no trustworthy `start_time`) always becomes its own solo,
  unaligned group — never auto-merged with another elapsed-only source.
- Placement is layered and composed only at read time, never stored
  combined: `effective_alignment_offset_s = timestamp_placement_offset_s`
  (automatic, derived from each source's own recorded start time)
  `+ manual_alignment_offset_s` (the engineer's own Synchronise Sources
  correction, DEC-053's original mechanism, unchanged semantics).
- A **Time Group Canvas** exists only for a group with at least one
  currently displayed channel (created lazily, removed when its last
  channel is removed) — never one for every possible group up front.
- Each Time Group Canvas owns its **own**: waveform panels, navigation
  toolbar (Zoom/Pan/Reset Time View/Autoscale Y), Cursor A/B (and the A-B/Δt
  readout), t0, Synchronise Sources context (its own local sync button and
  group-filtered source list), Time Range slider, ruler (including its own
  Absolute-mode wall-clock origin), and annotation placement/anchoring/
  reprojection context (every annotation resolves its own owning group
  dynamically from `data.sourceId`, never a cached group id and never a
  "primary group" fallback).
- **DEC-078 (2026-09-04) gives a waveform panel a genuine secondary
  (right) Plotly `yaxis2`** — used ONLY by a Voltage Angle/Current Angle
  trace (`channel.engineeringQuantity`, DEC-077, now threaded all the
  way to the plotting layer), and ONLY when that panel also contains a
  non-angle channel (an angle-only panel keeps its one axis, retitled
  "Angle"). Panel GROUPING is unchanged — a Voltage magnitude and a
  Voltage Angle channel already shared one panel via the broad
  `engineering_type` grouping key; this only decides which of that
  panel's axes each trace uses. COMTRADE and calculated channels
  (`engineering_quantity` always `"Undefined"`) are structurally
  unaffected — no `yaxis2` is ever created for them.
- **Detect Event** remains fully implemented and is internally Time-Group-
  aware (group-filtered source list, group's own visible range, writes only
  its own group's t0), but its normal UI entry point is deliberately hidden
  behind `WW_DETECT_EVENT_UI_ENABLED = false` — a one-line flip re-enables
  it; this is a product decision, not a missing feature.
- Sticky UI (current, DEC-068/069): the numerical A/B/Δt cursor readout
  lives in each canvas's own top sticky toolbar row; the small A/B position
  badges are nested inside that canvas's own ruler, inheriting the ruler's
  sticky behavior; a separate bottom-sticky wrapper holds only the Time
  Range slider. All of this is per-Time-Group, not shared.
- The **TG-FINAL closure audit** (DEC-069) re-verified every
  `wwPrimaryTimeGroupId()`/`ww.viewport`/`ww.workspaceBounds` use, every
  legacy singleton DOM id, and every per-group state Map's lifecycle. It
  found and fixed exactly one remaining active correctness defect (an
  Absolute-mode hover tooltip that read the wrong group's wall-clock
  origin) and confirmed every other surface was already either correctly
  per-group or intentionally workspace-global. **No known active Time
  Group correctness defect remains.**

**Intentionally workspace-global** (not migration gaps — by design, and
re-confirmed by the TG-FINAL audit):

- Layout Mode (Grouped/Separate/Custom) — a workspace-wide display
  preference; Time Group stays a hard panel boundary inside every mode,
  including Custom.
- Time Mode (Absolute/Elapsed) — a workspace-wide display preference; only
  the wall-clock *origin* each ruler computes labels from is per-group.
- Unit Mode (Per-Unit toggle).
- Upload / workspace lifecycle actions (`Start new workspace`, source
  removal) — these clear every per-group Map at once, by design.
- The annotation review drawer — reads each annotation's own (now
  correctly per-group) computed position; a per-group drawer was
  considered and explicitly rejected.
- Global navigation/shell (Global Header, Main Sidebar Menu, Bottom Status
  Bar).

## Implemented capabilities

- **COMTRADE ingestion**: two-slot `.cfg`/`.dat` upload, parse, engineering-
  type channel classification (backend-computed), ephemeral per-request
  parsing (no event files ever persisted to disk/storage).
  - DEC-121: a 2013 CFG's declared `time_code` gives timezone-aware
    times; otherwise times stay naive and are interpreted as
    Asia/Kuala_Lumpur when compared.
  - Duplicate channel names bind each descriptor to its own `_1` column.
  - FLOAT32/BINARY32 DAT remain unsupported.
- **BEN import (DEC-120, 2026-10-01; owner UAT passed, merged to
  `main`).**
  - Upload Recording offers format "BEN" (`.ben`), posting `ben_file` to
    the same `/sources` endpoint as COMTRADE.
  - The provider registry routes the file to `BenProvider`; nothing is
    converted to COMTRADE.
  - Fast and Slow records land as ordinary sources: Recordings row,
    Waveform, digital channels, post-upload preparation.
  - Times are aware UTC and display in Asia/Kuala_Lumpur (DEC-122).
  - `nominal_frequency_hz` is optional; otherwise the shared 50 Hz
    default applies, recorded as assumed.
  - Unavailable Slow samples are `NaN`.
  - `[OPEN]` Bay/id not shown in the UI.
- **Native BEN parsing (DEC-119, 2026-10-01).** `app.providers.ben` decodes BEN32 3.8.9.6 "Fast SubBen"
  and "Slow SubBen" records natively into a lossless `BenRecord`.
  - Everything is derived from the file itself: sample rate, counts,
    stride, data offset and every channel's word/bit.
  - `to_disturbance_record()` normalizes it into the unchanged
    `DisturbanceRecord`:
    - Hz/MW calculated channels map to `parameter_type`;
    - an unavailable sample is `NaN`;
    - binaries are active-high;
    - times are UTC.
  - An older BEN layout and any unvalidated variant are rejected
    explicitly.
  - Validated sample-for-sample against BEN32 COMTRADE exports (2 Fast +
    2 Slow pairs).
  - The format, evidence and remaining `[OPEN]` items are in
    [BEN_FORMAT.md](BEN_FORMAT.md).
- **Application shell**: full-viewport Global Header, collapsible Main
  Sidebar Menu, drag-resizable Workspace Sidebar (source-first hierarchy:
  Recording → Analog/Digital → Category → Channel), a dominant Main
  Workspace, and a Bottom Status Bar. **Recordings** and **Waveform** are
  separate top-level pages; Recordings has its own upload modal
  (`RECORDING_FORMATS`-driven) and per-recording detail/Open-Analyse flow.
  Current main-menu order: Recordings, Waveform, **Event Reconstruction**
  (DEC-123, Slice 0 shell), Table, Calculated Channels, Analysis,
  Compliance, Calculator.
  Light/Dark theme is a single, app-wide, `localStorage`-persisted,
  cross-tab-synced preference.
- **RECORDINGS sidebar recording-start timestamp**: each source card's
  metadata line now reads `N analog · N digital · rate · duration ·
  recording-start-timestamp`, e.g. `139 analog · 538 digital · 5 kHz ·
  0.825 s · 2026-07-25 13:09:44.2106`. The timestamp is the source's raw,
  immutable `start_time` (`SourceSummaryOut.start_time` /
  `TimingInformation.start_time`) — never `trigger_time`, never a manual
  synchronization offset, never a Time-Group-derived placement or t0. An
  elapsed-only source (no absolute `start_time`) simply omits the segment.
  Truncated (never rounded/padded) to 4 fractional digits; no timezone
  conversion is applied.
- **Multi-source waveform display**: one independent Plotly instance per
  panel (never one figure with fixed subplots); Grouped (by
  `engineering_type`)/Separate (one panel per channel)/Custom (user-defined
  via an Edit Channel Groups dialog) layout modes, all Time-Group-bounded;
  every panel independently resizable (100–600px, presentation-only).
- **Canonical Table View v1 (DEC-079, 2026-09-04)**: a read-only table
  showing one recording's exact canonical `DisturbanceRecord` data at a
  time — canonical Time first, then every analog channel (canonical
  order, with unit/Engineering Quantity), then digital channels; a
  source selector switches which recording is shown, always fully
  replacing the table, never merging. Backed by a new
  `GET .../sources/{id}/table?offset=&limit=` endpoint returning exact
  unreduced rows (no plot-style downsampling); paginated with the same
  First/Previous/direct-page-entry/Next/Last UX as Data Preview. Table
  time is the recording's own canonical source time, never a
  workspace-synchronization-adjusted one. Split View is not
  implemented; the sidebar Table button and the local Waveform|Table|
  Split selector share the same `shell.activeView` state.
- **Adaptive resolution**: ≤10,000 original samples per channel per
  requested range returns full resolution; above that, a peak-preserving
  min/max envelope reduction with a pixel-aware point budget
  (`clamp(plot_width_px*4, 4000, 20000)`). Backend full-resolution
  authority and COMTRADE parsing are unaffected.
- **Synchronization & timing**: automatic timestamp-based initial
  placement composed with an engineer's own manual alignment offset (see
  [Architecture](#architecture)); Absolute (real recording wall-clock) and
  Elapsed time-axis modes, both group-correct; per-Time-Group t0 with
  internally-supported, UI-hidden Detect Event.
- **Default/auto-fit waveform time extent (DEC-037, hardened
  2026-09-10)**: the workspace/per-Time-Group default extent Reset Time
  View restores is the union min/max of every currently CONTRIBUTING
  source's own effective (offset-applied) bounds — never "longest
  duration wins," and a non-contained pair of source ranges unions
  correctly. A source contributes if it is currently displayed, or has
  never yet had a channel displayed at all (DEC-037's own original
  zero-channel-source-open case, preserved); a source that WAS displayed
  and is now fully hidden stops contributing until re-shown, and a fully
  removed source never contributes. This is narrower than, and separate
  from, "which sources participate in the workspace" generally (still
  every opened source, unchanged, e.g. for the Synchronise Sources
  source list) — see
  [DECISIONS.md — DEC-037's own 2026-09-10 update](DECISIONS.md#dec-037--waveform-time-domain-state-is-source-aware-source-bounds-workspace-bounds-and-viewport-are-distinct-phase-4a-uat10)
  for the full rule. Synchronization/reference-source ownership (the
  first-uploaded-source rule) is unaffected. The viewport itself only
  auto-resets the engineer's current zoom when the contributing set's own
  bounds actually change value.
- **Per-Unit measurement model**: the group-aware model (DEC-050's target)
  has its core implemented — automatic measurement-group detection,
  group-aware Voltage and Current PU conversion, a frontend Measurement
  Groups configuration UI, and calculated-channel same-group inheritance.
  The older source-wide conversion (DEC-049) remains as the fallback for
  channels outside any detected group — a deliberate coexistence, not a
  bug. See [PER_UNIT_MEASUREMENT_MODEL.md](PER_UNIT_MEASUREMENT_MODEL.md)
  (authoritative) and [DECISIONS.md — DEC-050](DECISIONS.md#dec-050--per-unit-measurement-model-is-clarified-to-be-measurement-group-aware-the-currently-deployed-source-bound-model-dec-049-is-not-the-final-target).
  **Audit remediation Slice 1 (2026-10-31, local):** PU-001 Voltage
  configuration saves validate nominal voltage and reference before one
  replacement. PU-002 group PATCH validates metadata and membership before
  publishing the group and reverse index together. Rejected edits preserve
  bases, review status and live Voltage/linked-Current PU results; overlapping
  partial edits preserve omitted fields. Mathematics, inheritance and fallback
  policy are unchanged. All 45 new backend regressions pass within a **1,014
  passed / zero skipped** compatibility run. The real editor rejection/save
  browser regression passes within a final **28/28** selected run (zero retries);
  full backend: **10,576 passed / 320 skipped / zero failures or errors** (20
  warnings, exit 0). Owner-approved adjacent test maintenance
  updates only the operation-picker title/list from eight to the eleven approved
  DEC-202 cards; every other assertion remains. No push or deployment.
  Details and limits: [PER_UNIT_AUDIT_SLICE_1.md](PER_UNIT_AUDIT_SLICE_1.md).
  **DEC-078 (2026-09-04) adds one additive guardrail on top of both
  paths**: `app.services.waveform_service._resolve_effective_per_unit()`
  (the one dispatch point both the group-aware and legacy paths already
  funneled through) now short-circuits to `not_applicable` whenever a
  channel's own `engineering_quantity` (DEC-077) is `"Voltage Angle"` or
  `"Current Angle"`, regardless of its broad `engineering_type` or
  whether a base is configured — an Angle-quantity channel is never
  eligible for Voltage/Current per-unit conversion. `resolve_per_unit()`/
  `resolve_group_aware_per_unit()` themselves are unchanged; every
  channel with `engineering_quantity = "Undefined"` (every COMTRADE
  channel today, and any CSV/Excel channel the engineer never
  classified) keeps today's exact broad-type-only behavior.
  **DEC-080 (2026-09-04) closes a real conversion gap**: CSV/Excel
  Waveform columns may now carry an explicit, quantity-dependent
  Measured Unit (e.g. Voltage: `V`/`kV`), threaded directly into
  `AnalogChannel.unit` at conversion time — previously always `""`,
  which meant `_measured_unit_scale()` could never recognize a CSV/
  Excel Voltage/Current channel's own unit, leaving Per-Unit `base_
  required` even with a base configured. A CSV/Excel Voltage or
  Current channel with a valid Measured Unit and a configured base now
  resolves `configured` and scales into `pu`, identically to COMTRADE
  — zero changes to `per_unit.py`/`group_aware_per_unit.py` themselves
  were needed. A blank unit still leaves the channel `base_required`
  (fail-closed, unchanged); the DEC-078 Angle guardrail is unaffected
  (a valid `deg`/`rad` unit never makes an Angle channel PU-eligible).
  **Per-Unit Settings hierarchy, Slice 1 (2026-09-10, UI-only formalization
  of [DECISIONS.md — DEC-051](DECISIONS.md#dec-051--dec-049dec-050-live-endpoint-coexistence-precedence-group-membership-not-configuration-completeness-decides-which-resolver-applies-to-a-channel)'s
  existing precedence, no engine/API change)**: the Unit Mode toolbar menu
  no longer exposes Measurement Groups and the source-wide modal as two
  directly-competing items. Both are now reached through one new parent
  surface, `#perUnitSettingsOverlay` (`wwOpenPerUnitSettingsBtn`), which
  explains the relationship before routing into whichever the engineer
  picks: **Measurement Groups** (`Recommended` badge — DEC-050, the
  specific path for a channel a group actually covers) and **Source
  Default** (`Fallback` badge — DEC-049's existing source-wide modal,
  user-facing title changed from "Manage Per-Unit Bases" to "Source
  Default — Per-Unit"; internal id `#perUnitProfilesOverlay` and every
  function/endpoint unchanged). The word "Legacy" no longer appears
  anywhere user-facing. The Source Default modal's own hint text — which
  had claimed "every eligible Voltage/Current channel of that recording
  uses its own configuration automatically" — was stale since DEC-051
  (a grouped channel does not use it) and is corrected to state its
  actual current scope. Each child modal gets a small "← Per-Unit
  Settings" link back to the parent (close-then-reopen, no nested modal
  stacking). Backend precedence itself (DEC-051) is completely
  unchanged — this is presentation only. Coverage counts and per-channel
  active-configuration traceability remain deferred to a future UAT
  slice (not implemented). See `test_frontend_per_unit_settings.py` plus
  updated assertions in `test_frontend_measurement_groups.py`/
  `test_frontend_per_unit_mode.py`.
  **Same-day UAT fix**: selecting **Per Unit** from the dropdown had
  been auto-opening the Source Default modal whenever no source yet had
  a configured DEC-049 profile (a pre-existing "Section 68" convenience
  that predates this hierarchy) — this undermined the new
  Recommended/Fallback framing by making Source Default look like the
  automatic path. Removed outright: selecting Per Unit now only changes
  display mode; opening any configuration surface is always the
  separate, explicit "Per-Unit Settings…" action. Zero backend/API
  change.
  **Slice 2 (Per-Unit Settings hierarchy, coverage) adds a read-only
  "Per-unit coverage" section to the parent surface** — for the
  selected recording, how many applicable Voltage/Current channels are
  covered by a Measurement Group, how many fall to Source Default, and
  how many currently need configuration. New
  `app/services/per_unit_coverage_service.py` (`build_per_unit_coverage_summary()`)
  classifies each of a source's own `AnalogChannelSummary` entries by
  calling the SAME public building blocks
  `waveform_service._resolve_effective_per_unit()` already dispatches
  through (`resolve_group_aware_per_unit()` first, falling through to
  the DEC-049 `resolve_per_unit()` only when the channel is not grouped)
  — DEC-051's own precedence is never re-implemented, only mirrored in
  orchestration order; a grouped-but-incomplete channel is
  `needs_configuration`, never silently counted as Source Default, even
  when a fully usable Source Default exists on the same source. Voltage/
  Current Angle channels (DEC-078) and digital channels are excluded
  from every count; `applicable_channel_count` always equals the sum of
  the three category counts. Pure metadata/registry read — no waveform
  sample data touched, nothing persisted, no existing registry mutated.
  New additive endpoint `GET .../per-unit/sources/{source_id}/coverage`
  (`app/api/v1/per_unit.py`, `PerUnitCoverageOut` in
  `app/schemas/per_unit.py`) — no existing endpoint/schema changed.
  Frontend: the Per-Unit Settings parent surface (`#perUnitSettingsOverlay`,
  previously pure static routing copy) gained its own "Recording"
  selector (mirroring the two child modals' own selector) and a compact
  three-row coverage stat list, refetched on source-select change.
  Empty/edge states are explicit: "Upload a recording to see Per-Unit
  coverage" (no sources), "No applicable Voltage/Current channels for
  per-unit conversion" (zero applicable, neutral wording, never a
  zero-count warning), and a distinct fetch-failure message. Only the
  "Needs configuration" row's own count gets a proportional `--warn`
  treatment when it is `> 0` — Measurement Groups and Source Default
  rows are always neutral, and Source Default usage is never shown as
  an error, matching the existing badge palette's own established
  never-`--error` convention.
  **Slice 3 (Per-Unit Settings hierarchy, channel-level traceability)
  adds per-channel "why does this show this pu value" provenance.**
  New `app/services/per_unit_provenance_service.py`
  (`build_source_channel_provenance()`/`build_calculated_channel_provenance()`)
  — its own "one source of truth" guarantee: every field is read
  directly off the exact `PerUnitResolution` that would convert the
  channel's own displayed value (`resolve_group_aware_per_unit()`/
  `resolve_calculated_group_aware_per_unit()` first, DEC-049
  `resolve_per_unit()` fallback otherwise — the identical dispatch order
  `waveform_service._resolve_effective_per_unit()`/
  `calculated_channel_service._resolve_effective_per_unit_for_calculated_channel()`
  already use), so the shown explanation can never disagree with the
  actual conversion. The richer Measurement Group display fields
  (nominal LL kV, effective L-G/L-L reference, equipment rating,
  applicable voltage) are obtained by calling the SAME
  `measurement_group_view_service.build_group_view()` Slice 6's own
  modal already renders from — no new resolution math anywhere.
  DEC-052's Voltage multi-input restriction is fully respected for
  calculated channels (verified directly: unary inherits, multi-input
  Voltage Add/Subtract never does, multi-input Current does, a
  cross-group case falls back to legacy exactly like DEC-051 already
  specifies). **Source Default is displayed truthfully, never
  "corrected"**: its own resolved base is one plain amount with no
  fabricated L-L/L-G annotation and no separate nominal-vs-effective
  split, matching DEC-049's own actual (unadjusted) arithmetic exactly
  — the known, separately-governed LL/LG gap is neither fixed nor
  hidden by this slice. New additive endpoints,
  `GET .../sources/{source_id}/per-unit-resolution?channel_name=...`
  (`app/api/v1/sources.py`) and
  `GET .../calculated-channels/{id}/per-unit-resolution`
  (`app/api/v1/calculated_channels.py`), both returning
  `PerUnitResolutionOut` (`app/schemas/per_unit.py`) — read-only channel
  METADATA, fetched lazily on explicit engineer request only, never
  attached to any waveform/cursor/peak response; no existing
  endpoint/schema/resolver changed. **Frontend (source channels only
  this slice — see below for the calculated-channel UI boundary)**: a
  third RECORDINGS-sidebar channel-context-menu item, "Per-Unit
  Details…" (alongside DEC-070's existing Rename/Change colour),
  opens a small popover reusing the Calculated Channels page's own
  established label/value info-strip pattern
  (`.ww-cc-preview-info-strip`) — no new visual system. Not-applicable
  channels show a single fixed neutral line, never fabricated base
  info; a monotonic request-sequence guard (mirroring this file's own
  established `requestSeq` convention) discards a stale response if the
  popover is closed/retargeted before its fetch resolves. **Deliberate
  boundary**: the backend fully supports calculated-channel provenance
  (tested end-to-end, including DEC-052), but no frontend affordance was
  added for it this slice — the Calculated Channels/Signal Builder page
  is a structurally separate surface whose existing preview info strip
  is rendered synchronously from already-known static fields, so adding
  an async per-unit fetch there safely needs its own stale-response
  guarding (the same class of race this slice's own source-channel
  popover already handles) — reported as a small, separately-schedulable
  follow-up rather than rushed in.
  **Slice 4 (2026-09-11) corrects Source Default Voltage-base
  interpretation**, closing the exact gap
  [PER_UNIT_MEASUREMENT_MODEL.md](PER_UNIT_MEASUREMENT_MODEL.md) §8 had
  documented as a confirmed `[FACT]` since 2026-08-22: `voltage_base_value`
  is now uniformly the nominal SYSTEM LINE-TO-LINE voltage (identical
  semantics to `VoltageBaseConfiguration.nominal_voltage_ll_kv`) —
  a line-to-ground channel's own effective base is now correctly
  `Vbase_LL / √3`, a line-to-line channel's is `Vbase_LL` unchanged. A
  resolved reference is now required for VOLTAGE to resolve `configured`
  at all (mirrors the Measurement Group resolver's own long-standing
  gate). **The derived current-base formula
  (`Ibase = Sbase / (√3 × Vbase_LL)`) is unchanged in its own governing
  principle** — always the raw nominal `Vbase_LL`, regardless of
  reference; the old helper that multiplied by `√3` for a line-to-ground
  reference is removed outright (it would now silently double-convert).
  This intentionally changes numeric pu results for any existing
  line-to-ground Source Default configuration (e.g. `≈0.577 pu` → the
  correct `≈1.0 pu` for a 275 kV/≈158.8 kV worked example) — deliberate,
  not preserved for backward compatibility, per explicit owner
  instruction. DEC-051 precedence, DEC-052 inheritance, Measurement
  Group arithmetic, and direct/manual current-base mode are all
  byte-for-byte unchanged (calculated channels that fall back to Source
  Default inherit the fix automatically via the same, now-corrected
  `resolve_per_unit()` — no separate correction needed). Slice 2
  coverage and Slice 3 provenance reflect the corrected arithmetic with
  zero code changes of their own. Frontend: the Source Default modal's
  own cosmetic Ibase preview had the identical bug and is now corrected
  to match; its Voltage Reference tooltip (which previously, and now
  incorrectly, claimed the reference is never applied to a displayed
  channel's own value) is corrected; a new secondary "Nominal system
  voltage / Effective L-G base" preview line was added. See
  [DECISIONS.md — DEC-049's own 2026-09-11 update](DECISIONS.md#dec-049--global-per-unit-measurement-mode-workspace-scoped-base-profiles-backend-only-conversion-explicit-reassignment-and-two-axis-modeprofile-calculated-channel-inheritance-provenance)
  for the full record, including the complete test-file update list.
  **Same-day follow-up: Source Default Voltage provenance now shows the
  same three concepts a Measurement Group already shows** — Nominal
  voltage / Channel interpretation / Effective base — reusing the
  identical `nominal_base_kv`/`nominal_reference` `PerUnitResolutionOut`
  fields (never a second Source-Default-specific structure), since
  Slice 4 gave the entered Source Default Voltage Base the same fixed
  nominal-LL meaning a Measurement Group's own configuration already
  has. Source Default Current is unaffected (no equivalent "nominal LL"
  concept, so those two fields stay `null` for it). The Per-Unit Details
  popover's three-row presentation is no longer gated to Measurement
  Groups — it renders generically off `nominal_base_kv`'s presence; the
  Source Default editor's own preview (from the same-day Slice 4 UI fix
  above) is refined from one combined sentence into the same three
  separate lines. Presentation/provenance only — no arithmetic,
  resolver, precedence, or persistence change. See
  [DECISIONS.md — DEC-049's own 2026-09-11 same-day update](DECISIONS.md#dec-049--global-per-unit-measurement-mode-workspace-scoped-base-profiles-backend-only-conversion-explicit-reassignment-and-two-axis-modeprofile-calculated-channel-inheritance-provenance).
- **Calculated channels**: workspace-scoped derived analog channels —
  Reverse Polarity, Absolute Value, Multiply-by-Constant, N-input Addition,
  ordered N-input Subtraction, and trailing one-cycle RMS. Multi-input
  operations require proven synchronized sample-time alignment (no
  interpolation/resampling), and a unit-compatibility check
  (`app.domain.calculated_channel.units_compatible()`) that (Slice F1,
  2026-09-11) no longer fails open when every input's unit string is
  blank — it falls back to engineering_type compatibility in that case
  only, rejecting e.g. a blank-unit Voltage input combined with a
  blank-unit Current input, while all-`Undefined`/known-matching-unit
  behavior is unchanged (no new unit system, no dimensional-conversion
  layer). Immutable after creation, with dependency-
  aware delete/cascade. **Missing-data (null) input policy (DEC-084,
  Calc Slices 1-4, 2026-09-09) is implemented**: each calculated channel
  explicitly declares its own `null_policy` at creation time —
  `propagate_null` (backward-compatible default), `treat_null_as_zero`,
  `require_manual_value` (rejects creation outright if any required
  RESOLVED input contains a non-finite value — never creates an
  unresolved/half-created channel), or `estimate_missing_data`. Zero-
  substitution and estimation are always CALCULATION-LOCAL — the source
  array and any parent calculated channel's own retained array are
  never mutated; a channel may consume another calculated channel's own
  already-resolved output, but tracks no per-sample record of which of
  that parent's samples were themselves estimated (channel-level
  traceability only, not a provenance graph). `estimate_missing_data`
  requires an explicit `estimation_method` — Hold Last Value, Nearest
  Value, Linear Interpolation (using the aligned channel's own actual
  time coordinates, never assumed-uniform sample spacing), or Local
  Mean (additionally requires a positive-integer `local_mean_radius`,
  samples on each side of the gap) — plus a positive-integer
  `max_gap_value` (`max_gap_unit` supports `samples` only; a gap longer
  than the maximum is left entirely unfilled, never partially
  estimated). PCHIP is a recognized `estimation_method` value for
  forward compatibility only — rejected outright at creation, no SciPy
  dependency exists, never offered in the frontend. Frontend: the
  Signal Builder's Null Handling control (defaulting to Propagate Null)
  with conditional Estimation Method/Maximum Gap/Local Mean Radius
  fields; the manager's existing compact one-line summary; and full
  channel-level detail (Missing Data Handling/Method/Maximum
  Gap/Local Mean Radius) on the existing selected-channel preview info
  strip — always sourced from the API-returned channel object, never
  from in-progress builder state. Backend error responses (e.g.
  `require_manual_value_null`, `invalid_estimation_method`,
  `estimation_method_not_implemented`) are shown verbatim through the
  existing structured error area. See
  [DECISIONS.md — DEC-084](DECISIONS.md#dec-084--explicit-null-resolution-and-calculated-channel-missing-data-policy-unresolved-emptyinvalid-cells-remain-blocking-an-explicit-user-marked-null-becomes-a-distinct-resolved-state-for-waveformdata-columns-time-axis-stays-blocking-each-calculated-channel-independently-declares-its-own-null-handling-policy-never-inheriting-automatic-propagation-from-its-source)
  for the full approved policy and
  [Known intentional constraints](#known-intentional-constraints--deferred-items)
  for what remains deferred (PCHIP/SciPy, non-`samples` max-gap units,
  per-sample provenance, export, edit/update). This is layered on top
  of, and never relaxes, the existing DEC-047 time-alignment guardrail
  above (which governs whether operand SAMPLE TIMES may be combined at
  all, not how a null VALUE within an already-aligned series is
  filled).
- **Line-to-Line Voltage calculated channels (DEC-115, 2026-09-25,
  awaiting owner UAT)**: a dedicated operation, "Line-to-Line Voltage
  (L-L)". Its input is one **Bay / Engineering Context**, never
  hand-picked phases. Va/Vb/Vc are resolved by the existing Engineering
  Context resolver and the Phasor waveform-eligibility preflight. It
  creates `VAB = VA − VB`, `VBC = VB − VC`, `VCA = VC − VA` (an exact
  instantaneous difference, never √3 scaling) as a single pair or as an
  **atomic** All Three set: three ordinary channels, or none if any pair
  is unavailable. Every bay is listed with per-output readiness
  (`ready` / `incomplete` / `unsupported_representation` / `ambiguous`).
  RMS-magnitude-only phase voltages are rejected with an actionable
  reason. Outputs carry additive metadata:
  `voltage_representation = line_to_line`, `phase_member = AB/BC/CA`,
  `waveform_form = instantaneous`, and an optional UI-only
  `creation_batch_id`. Per-Unit divides these outputs by the **L-L** base
  on both the Measurement Group and Source Default paths (275 kV →
  VAB base 275 kV while Va stays 275/√3). Unary descendants such as
  RMS(VAB) keep the declaration. Generic Subtraction is unchanged
  (DEC-052). The UI shows the created set with **Plot All**, and
  VAB/VBC/VCA use fixed, distinct slots 0/1/2 of the central trace
  palette that stay the same across redraw, zoom, hide/show, revisit and
  reload. The complex-phasor source path is **deferred** (no reachable
  phasor source without instantaneous samples, and no magnitude/angle
  role pairing). A pre-existing Source Default PU gap for *generic*
  Voltage Subtraction was found and reported, then **closed by
  DEC-116** (generic multi-input Voltage arithmetic and its unary
  descendants are `base_required` on both paths). See
  [LINE_TO_LINE_VOLTAGE.md](LINE_TO_LINE_VOLTAGE.md) §8/§10.
- **Calculated Channels Preview: Visible drives traces, Selected drives
  details (owner UAT correction, 2026-09-25, awaiting owner UAT)**. The
  Preview plots every calculated channel whose eye state is ON. Panels
  are grouped per engineering type and served unit. Traces are keyed by
  channel id, and zoom is kept across visibility changes. Row selection
  only drives the highlight, the "Selected: <name> · N visible" status
  and the info strip. An explicit empty state is shown when nothing is
  visible. RMS(VAB) uses the pair's companion color. See
  [DECISIONS.md — DEC-047](DECISIONS.md#dec-047--calculated-channels-are-workspace-scoped-derived-analog-channels-from-authoritative-full-resolution-inputs-requiring-proven-synchronized-sample-time-alignment-for-multi-input-operations)'s
  2026-09-25 update.
- **Annotations**: `text_note` (floating, content-anchored), `callout`
  (waveform-anchored with a movable label box), and `peak_max`/`peak_min`
  (dynamically viewport-recalculated) — all resolve their own owning Time
  Group dynamically; a workspace-global review drawer lists every
  annotation from its own (correct) rendered position.
- **Digital channels**: shared batched full-record transition rendering
  (one multi-trace figure, not one instance per channel), Triggered/Never
  Triggered/Spare classification, and compact inline A/B cursor-value
  badges reusing the analog cursor pipeline.
- **CI/CD**: DEV auto-deploys after CI succeeds on `main`; PROD deployment
  remains a manual `workflow_dispatch`, deliberately not automatic.
- **Channel presentation customization**: right-click an analog RECORDINGS-
  sidebar channel row for `Rename…`/`Change colour…`. Both are pure
  presentation overrides keyed by the same stable `sourceId::channelName`
  identity every engineering lookup already uses (cursor values,
  calculated-channel inputs, Per-Unit membership, annotations, waveform
  trace identity) — canonical parsed names are never mutated, never sent
  to the backend, and never used as a lookup key. Reset restores the
  original name / the exact original auto-assigned color. Workspace-local
  (survives rerenders/layout/Time-Group changes, not a page refresh);
  resets on Start New Workspace/Clear workspace. Calculated channels and
  digital channels are explicitly excluded this slice — see
  [DECISIONS.md — DEC-070](DECISIONS.md#dec-070--channel-presentation-customization-recordings-sidebar-rename--color-override-is-implemented-as-a-pure-presentation-layer-above-canonical-channel-identity-analog-source-channels-only-this-slice).
- A minimal committed real-browser smoke-test foundation now protects
  critical upload/render/interaction paths — see
  [docs/development/BROWSER_SMOKE_TEST.md](../development/BROWSER_SMOKE_TEST.md).
- **A reproducible real import/parse/waveform performance baseline
  (Slice F2, 2026-09-11)** — `backend/tests/perf/baseline_runner.py`
  (explicit `python tests/perf/baseline_runner.py run --scenario ...`
  command, never pytest-collected) measures 15 MB/75 MB synthetic
  COMTRADE and 12 MB synthetic CSV scenarios through the real upload →
  parse → waveform-endpoint path — see
  [docs/development/PERFORMANCE_BASELINE.md](../development/PERFORMANCE_BASELINE.md)
  for the full methodology, results, and interpretation. No production
  code changed.
- **Event Playback — a shared, reusable workspace capability (2026-09-11,
  [DECISIONS.md — DEC-085](DECISIONS.md#dec-085--event-playback-is-a-top-level-capability-with-one-authoritative-frontend-only-playback-controller-owning-workspace-time-for-at-most-one-active-time-group-at-a-time-future-analysis-overlays-must-consume-it-never-build-an-independent-playback-clock)
  and its own 2026-09-11/2026-09-12 revisions).** No dedicated
  `Playback` main-menu item or page exists (removed after owner UAT —
  see the revision note in DEC-085) — the everyday Restart/Play↔Pause/
  speed/seek transport + current-time readout is a shared control
  surface, mounted on Analysis pages only (Phasor today, via
  `wwPhasorMountPlaybackControls()`) since the 2026-09-12 owner product
  decision that reversed the original "waveform toolbar is Playback's
  built-in mount point" shape — the Waveform Time Group toolbar shows
  no controls and (since 2026-09-26) no Playback Cursor either; the
  cursor visualization is Analysis-owned. ONE authoritative,
  frontend-only `wwPlayback` Playback Controller drives at most one
  active Time Group at a time (switching groups cleanly stops the
  previous one — never two simultaneous `requestAnimationFrame` loops);
  every source/channel in that group shares the same playback time,
  channels are never independently played; canonical time is
  **workspace time** (t=0/Time Mode affect display only, via the
  existing `wwFormatCursorPointTime()`); range is the active Time
  Group's own full union extent (`wwDeriveTimeGroupBounds()`, the
  existing DEC-037 function); timing is `requestAnimationFrame` + a
  `performance.now()` wall-clock anchor, recomputed fresh every frame.
  A **dedicated Playback Cursor overlay is architecturally separate
  from Cursor A/B** — reuses Cursor A/B's own pixel-conversion
  primitives but never reads/writes `ww.timeGroupCursorState`.
  Digital-channel state at the current playback time resolves entirely
  from already-loaded local transition data (zero backend requests per
  animation frame). A fixed seven-value speed selector (0.05×/0.10×/
  0.25×/0.5×/1×/2×/4×, default 1×, never free-entry — extended below
  0.25× on 2026-09-12 for slow engineering-event/fault inspection —
  ONE controller-wide value,
  never per-group, persists across Play/Pause/Restart/seek; a
  playing-state change re-anchors from the already-correct
  `currentTime` under the new speed with the SAME rAF chain left
  running — no jump, no restart, no second loop) and a seek scrubber
  (a native `<input type="range">`, the dedicated seek mechanism —
  never a drag on the Playback Cursor itself, never Cursor A/B; the
  first `input` event of a drag/keyboard gesture suspends the clock,
  `change` re-anchors and resumes automatically on release only if it
  was playing before, otherwise lands "paused"; selects a TIME only,
  never fabricates/interpolates engineering data — Playback itself
  knows nothing of Va/Vb/Vc, impedance, phasors, or differential
  logic). **Reusable control-surface API**
  (`wwCreatePlaybackControlsHtml()`/`wwWirePlaybackControls()`/
  `wwSyncPlaybackControls()`/`wwUpdatePlaybackControlsTick()`, all
  container-parameterized, near `wwClearWorkspace()`) — the waveform
  toolbar's own wiring/sync functions are thin wrappers delegating to
  these, never a duplicated implementation; a future engineering-
  analysis page (Distance Protection/Overcurrent/Phasors/Differential,
  none implemented yet) mounts the same markup/wiring/sync into its own
  container and subscribes via `wwPlaybackOnTick()`. Frontend/session
  state only — no backend Playback endpoint exists; resets on
  workspace clear (including speed back to 1×) and whenever the active
  Time Group's own topology disappears. Deferred to a later slice (not
  implemented, not decided against): Follow Playback, Split View
  integration, current-value polling, keyboard shortcuts, event
  sub-range selection, looping, reverse playback, frame-by-frame
  stepping, and every future analysis overlay (impedance/overcurrent/
  differential/etc. — none exist yet; they will consume this
  controller, never build their own clock). Committed test fixtures
  (`backend/tests/fixtures/comtrade/synth_playback*.{cfg,dat}`, a
  deterministic 4-second-duration COMTRADE pair — long enough for a
  real-browser test to reliably observe motion); `browser-tests/
  playback.spec.js` (12 Playwright tests, unmodified by the navigation-
  removal/reusability refactor — the strongest evidence it changed no
  externally-visible behavior); `backend/tests/test_frontend_playback.py`
  (51 static structural tests, revised to assert no dedicated menu/page
  exists and that the reusable functions are genuinely container-
  parameterized). See
  [DECISIONS.md — DEC-085](DECISIONS.md#dec-085--event-playback-is-a-top-level-capability-with-one-authoritative-frontend-only-playback-controller-owning-workspace-time-for-at-most-one-active-time-group-at-a-time-future-analysis-overlays-must-consume-it-never-build-an-independent-playback-clock)
  for the full per-decision rationale, including the revision note.
- **CSV/Excel preparation-source upload through canonical
  `DisturbanceRecord` conversion (verified to behave like any other
  Powerwave source across Time Groups/synchronization/calculated
  channels) and cleaned-data export (CSV/Excel ingestion Slices 1-12,
  DEC-072)**:
  the Upload Recording modal's CSV and
  Excel options are both enabled (`RECORDING_FORMATS`,
  `frontend/index.html`), each with its own "Upload & Prepare" action,
  posting to `POST .../preparation-sources` (`app/api/v1/preparation_sources.py`
  — one endpoint, `csv_file` xor `excel_file`, exactly one per request)
  that validates and accepts a raw `.csv` or `.xlsx` file into a new,
  purely in-memory `PreparationSession` (`app/domain/preparation_session.py`
  + `app/services/preparation_session_registry.py`, an eighth sibling
  registry alongside `WorkspaceRegistry` and friends) — never a
  `DisturbanceRecord`, never anything a waveform request can reach.
  Excel workbooks additionally get their worksheet structure discovered
  at upload time (`openpyxl`, `read_only=True` streaming — no temp
  files, no full-sheet materialization): name/order/visible-hidden state
  and best-effort row/column counts, stored as `WorksheetInfo` on the
  same `PreparationSessionSummary`; a one-worksheet workbook is
  auto-selected, a multi-worksheet workbook requires an explicit
  `PATCH .../preparation-sources/{id}` selection. Legacy `.xls` is
  deliberately not supported (would need a separate, unmaintained
  `xlrd` dependency). Both formats appear in Recording Events (File
  Format/File Size/Status columns, populated for COMTRADE too via an
  additive `SourceMetadata.file_size_bytes` field) with status `Needs
  Preparation`; Start Time/Duration/Sampling Rate(s) show `—` rather
  than fabricated values. A `Needs Preparation` row is structurally
  excluded from `GET .../sources` (so the Workspace Sidebar's
  channel-selection list never sees it at all).

  Clicking a `Needs Preparation` row now opens a new, fourth top-level
  page — the **Data Preparation Workspace** (`#pageDataPreparation`,
  `shell.currentPage = "data-preparation"`, its own `wwDataPrep` state
  object completely separate from the waveform workspace's `ww`) —
  instead of opening a waveform (that row-click gate is still
  `status === "ready"`, unchanged). It shows the source's filename/
  format/size/status, a worksheet `<select>` for Excel (superseding
  Slice 2's own standalone Worksheet Selection modal, now removed —
  switching sheets resets the preview and re-fetches), and a paged raw
  table (spreadsheet-style column letters, 1-based row numbers, no
  header-row assumption) backed by a new
  `GET .../preparation-sources/{id}/rows?offset=&limit=` endpoint
  (default 200/max 1000 rows per page, server-enforced). CSV rows are
  streamed via `csv.reader` (never a full `pandas.read_csv`); Excel rows
  reuse `openpyxl`'s `read_only=True` `iter_rows(min_row=, max_row=)`,
  reopened fresh per request. Released on its own
  `DELETE .../preparation-sources/{id}` or on whole-workspace
  `DELETE /api/v1/workspaces/{id}` (cascades into this registry too).

  **Slice 4** adds a non-destructive Working Dataset overlay
  (`app/domain/working_overlay.py` + `app/services/working_overlay_service.py`)
  layered on top of each `PreparationSession`: cell edit/clear/reset, row
  exclude/include, and a Reset All action, each a sparse dict/set entry
  proportional to edit COUNT — never a second full copy of the dataset.
  Undo/redo is supported via a bounded (200-entry) operation history; a
  `revision` counter increments on every mutation. New endpoints under
  `.../preparation-sources/{id}/working/...`; each and the existing
  `GET .../preparation-sources` (list/detail) responses now carry a
  `working_overlay` summary (`working_revision`, `edited_cell_count`,
  `excluded_row_count`, `can_undo`, `can_redo`). The existing
  `GET .../rows` preview now returns the WORKING view by default (raw
  merged with the overlay at read time only, never persisted) — each row
  gains `excluded`/`modified_cells` (sparse, provenance-preserving), and
  the page-level response gains `working_revision`. Raw bytes are never
  mutated. The Data Preparation Workspace's table gained click-to-edit
  cells (a plain `<input>`, no spreadsheet-grid library), a per-cell
  reset action, a row toggle button, Undo/Redo, and a "Reset All
  Changes" confirm dialog; the heading switches from "Raw Data Preview"
  to "Data Preview (Edited)" once any change exists. (Slice 4 originally
  also shipped a separate per-column boolean ignore/unignore toggle,
  `ignored_column_count`/`ignored_columns` fields, and its own quick-
  toggle button in the raw preview table — all retired by the
  2026-09-04 UAT fix described under Slice 5 below, once the
  three-role column model made a separate "ignored" axis redundant.)

  **Slice 5** extends the SAME `WorkingOverlay` (not a second model)
  with header-row selection, data-region narrowing, and column
  semantic-role assignment. **A 2026-09-04 UAT fix
  ([DECISIONS.md — DEC-073](DECISIONS.md#dec-073--csvexcel-preparation-uses-only-three-column-roles-time-axis-waveform-and-not-assigned-not-assigned-is-the-default-and-is-omitted-from-cleaned-export))
  simplified the ORIGINAL six-role model
  (`unknown`/`waveform`/`time_axis`/`metadata`/`quality_status`/`ignore`)
  to exactly THREE roles: `not_assigned` (the sparse, implicit default —
  never written explicitly, exactly like the retired `unknown` did),
  `time_axis`, and `waveform`.** Multiple `time_axis` columns are still
  allowed; a role remains a stated intent only, never validated/
  interpreted. All three (header/region/role) participate in the same
  bounded undo/redo history and revision counter Slice 4 already built.
  New endpoints (`PUT`/`DELETE .../working/header`,
  `.../working/data-region`,
  `.../working/columns/{column_index}/role`); the `working_overlay`
  summary gains `header_row_number`/`data_start_row`/`data_end_row`;
  the `GET .../rows` preview gains the same three plus
  `column_labels`/`column_roles`, and each row gains `is_header`/
  `in_active_region` flags (independent of, never conflated with,
  `excluded`). Column labels come from the header row's own WORKING
  values (Slice 4 edits included); a blank header cell falls back to
  `"Column {letter}"`, no header at all falls back to the plain letter,
  and duplicate header text is allowed verbatim (never disambiguated).
  Reset All now also clears header/region/role state. Frontend: a
  "Structure" panel (header-row input, data-region start/end inputs, a
  compact Column/Label/Role mapping table listing exactly Not Assigned/
  Time Axis/Waveform) plus a per-row "Header" quick-select button and
  new row styling for the header row and rows outside the active
  region. The Structure panel's own compact summary line reads e.g.
  "3 Not Assigned · 1 Time Axis · 2 Waveform."

  **DEC-075 (2026-09-04) adds a read-only, VIRTUAL "Configured Time"
  column to this same preview table** — once the current Time Axis is
  resolved (`app/domain/time_axis.py`'s new `is_time_axis_resolved()`,
  the SAME shared eligibility check DEC-074's own export gate reuses),
  `GET .../rows` gains an additive `configured_time: {column_name,
  family, values}` field, computed by a NEW `app/services/time_axis_
  service.build_configured_time_values()` (full-active-region, single
  streaming pass, matching `readiness_service`'s own full-region-scan
  shape) narrowed to the requested page by `configured_time_for_
  preview_page()`. Values use the EXACT SAME standardized
  representation DEC-074's cleaned export already established (ISO-8601
  for absolute, fixed 3-decimal relative seconds otherwise) via the
  SAME shared `time_axis_normalization` module (which gained
  `relative_seconds_with_anchor()` for this — a later preview PAGE's
  own relative values stay anchored to the dataset's TRUE first active
  row, never that page's own first row, so row 201 of a paginated
  dataset still reads e.g. `4.000`, never resets to `0.000`). Never
  counted in `column_count`/`column_labels`/`column_roles` and never
  editable/clearable/excludable/role-assignable — a wrong derived value
  is corrected by changing the Time Axis configuration, never by
  editing the derived cell. Frontend: rendered as the FIRST column in
  the preview table (a distinct dimmed/italic style plus a small
  "Derived" badge and tooltip), refreshed immediately after every Time
  Axis Save/Clear (alongside the existing refresh-on-cell-edit
  behavior) so it never shows a stale value.

  **DEC-077 (2026-09-04) adds an explicit, user-selected "Engineering
  Quantity" to a Waveform-role column's own configuration**, shown as a
  fourth column-mapping-table selector (`Voltage`/`Voltage Angle`/
  `Current`/`Current Angle`/`Active Power`/`Reactive Power`/
  `Frequency`/`ROCOF`/`Undefined`), stored sparsely on the working
  overlay's new `column_engineering_quantities` (mirrors `column_roles`
  exactly — absence means `Undefined`, meaningful only for a Waveform
  column, participates in the same undo/redo/revision history). The
  selection flows into `AnalogChannel.parameter_type` at conversion
  time and is classified by the EXISTING, unmodified-in-behavior
  `app.domain.channel_classification.classify_analog_channel()` — the
  same function COMTRADE already used — never a second, CSV-specific
  classifier; a new additive `engineering_quantity` field (default
  `"Undefined"`) rides alongside the existing broad `engineering_type`
  on every channel summary, with a deterministic mapping between the
  two (`broad_engineering_type()`) so every existing downstream
  consumer (channel-browsing groups, calculated-channel type
  inheritance, per-unit measurement-group eligibility) is completely
  unaffected. Cleaned exports encode a known quantity as a strict
  `<label> (<Engineering Quantity>)` header suffix (never `"
  (Undefined)"`); re-uploading that file restores the quantity
  deterministically once the column is (re-)assigned the Waveform role
  — via the SAME suffix grammar the exporter writes, exact-match only,
  never confused with the Configured Time column's own `"(s)"` suffix.
  Role=Waveform itself is never auto-assigned by a self-describing
  label — investigated per the task's own instruction; no existing
  precedent for automatic role assignment was found, so only the
  quantity restores, never the role.

  **A same-day UX refinement (2026-09-04, no DECISIONS entry) adds
  First/Last and direct page-number entry to this same preview's
  pager**, alongside the existing Previous/Next: `[First] [Previous]
  Page [__] of N [Next] [Last]`. Entirely frontend/render-derived from
  the existing `wwDataPrep.offset`/`limit`/`totalRowCount` state (no
  backend/API change) — `currentPage`/`totalPages` are computed fresh
  on every `wwDataPrepRenderPagination()` call, never a second,
  independently-tracked paging source of truth. `First` sets `offset =
  0`; `Last` reuses the EXACT SAME final-offset formula
  (`floor((total-1)/limit)*limit`) `wwDataPrepGoToLastRowsBtn` (Data
  Region's own "Go to Last Rows," a distinct, still-separate control)
  already established, rather than a second "last page" calculation —
  both jump directly in one bounded request, never stepping through
  intermediate pages. `Last`/the page input stay disabled whenever
  `total_row_count` itself is unknown (some Excel worksheets), matching
  "Go to Last Rows"'s own existing guard. The page-number input
  validates `1 <= page <= total_pages` client-side on Enter or blur and
  restores the current page on any invalid value (`0`, negative,
  non-integer, out of range, blank) without ever issuing a backend
  request. DEC-075's Configured Time column stays correctly anchored to
  the dataset's TRUE first active row across every navigation path
  (First/Previous/Next/Last/direct jump) — confirmed directly (e.g. row
  201 of a 0.02s-interval dataset reads `4.000` whether reached via
  repeated `Next` or a direct jump to page 2).

  **Slice 6** adds the preparation-specific Readiness Issue LANGUAGE AND
  TRANSPORT model — explicitly NOT the full Readiness Validator (still
  Slice 9's own scope). New `app/domain/preparation_issue.py`:
  `PreparationIssue{severity, code, message, location, suggested_action,
  details}` (severity one of `blocking`/`warning`/`info`;
  `location`'s four fields — `worksheet_index`/`row_number`/
  `column_index`/`field` — are each independently optional, so a
  dataset-level issue is valid) and `PreparationIssueSummary{
  evaluated_revision, current_revision, is_stale, blocking_count,
  warning_count, info_count, issues}`. `ImportServiceError` itself is
  untouched — a `PreparationIssue` is a structured finding, never an
  exception, and a real runtime failure never becomes one. Only two
  issue codes exist today (`header_not_selected`,
  `data_region_unconfigured`), produced by a short, linear
  `collect_preparation_issues()` that checks already-known CONFIGURATION
  facts only — no data interpretation — and every one of them is `info`
  severity, never implying invalidity. (A third code,
  `column_roles_unassigned`, existed originally but was retired by the
  2026-09-04 UAT fix — DEC-073 — once the three-role column model made
  a column left `not_assigned` a normal, intentional final state rather
  than incomplete configuration; readiness now blocks on the MEANINGFUL
  `time_axis_unconfigured`/`waveform_channel_missing` issues instead if
  every column is left unassigned.) Issues are derived
  LIVE on every request (no cache, no database); `evaluated_revision`
  always equals `current_revision` and `is_stale` is always `false`
  today. New `GET .../preparation-sources/{id}/issues` endpoint, scoped
  to the selected worksheet the same way `GET .../rows` already is.
  Frontend: a "Preparation Status" panel showing severity counts and a
  grouped Blocking/Warning/Info list (see the UX-refinement paragraph
  below for its own current, collapsed-by-default presentation),
  refetched alongside every preview load (which already covers "refetch
  after every mutation" for free). Recording Events status stays `Needs
  Preparation` throughout — no `Ready`/`Preparation Error` status, no
  "Open in Powerwave" action, and no readiness gate exist anywhere in
  this slice.

  **Post-Slice-6 UX refinement** (owner UAT, 2026-08-31, presentation
  only — no preparation architecture/API/issue-semantics change):
  both the Preparation Status and Structure panels now default to a
  **compact summary**, expanded only on request (progressive
  disclosure), per owner feedback that the fully-expanded default
  layout felt overwhelming. Preparation Status shows its counts line
  plus a "View Issues"/"Hide Issues" toggle — the detailed
  Blocking/Warning/Info list is collapsed until requested (a
  `blocking_count > 0` lead-in text, "Needs Attention — ...", is
  wired into the same counts line as a presentation-only shell for a
  future readiness state; Slice 6 itself never produces a `blocking`
  issue, so this branch is currently unreachable in practice). Structure
  shows a compact `Header: … / Data range: … / Columns: …` summary line
  with a single "Configure"/"Hide" toggle; the header/data-region inputs
  and the full column-role mapping table only render inside that
  toggled section. Both expand/collapse flags are frontend-only,
  session-scoped state (`wwDataPrep.issuesExpanded`/
  `structureExpanded`), reset to collapsed every time the Data
  Preparation Workspace is (re)opened — never persisted, never sent to
  the backend. Every existing interaction (row-level "Set as Header,"
  the column-role `<select>`s, Set/Reset Region, Undo/Redo, Reset All,
  issue-driven worksheet navigation) is unchanged; only its default
  visibility changed.

  **Data-region end-selection UX refinement** (owner UAT, 2026-09-01):
  `DataRegion` gains `end_mode` (`source_end`/`specific`, defaulting to
  `specific` so every pre-refinement call/request shape keeps working
  unchanged) — `end_mode="source_end"` lets the region's own upper
  bound float with the source/worksheet's own end instead of requiring
  a manually-found numeric row; `end_row` stays `None` for that mode
  (never a resolved/guessed value). Still ONE dataset-wide boundary per
  worksheet/source — no per-column end, verified directly against a
  source whose columns end on different rows. A new "Go to Last Rows"
  frontend action is pure navigation (reuses the existing paged-preview
  fetch and the existing `total_row_count`) — it never touches the
  region, the working overlay, or the revision counter. The Structure
  summary's "Data range" line now reads "Rows N–end" for a floating
  boundary, "Rows N–M" for a specific one. An optional per-column
  "last populated row" diagnostic from this same refinement's own scope
  was evaluated and deferred (would need a new, more expensive scan
  than anything already cached/established for either format — see
  [CSV_EXCEL_INGESTION_ARCHITECTURE.md §18](CSV_EXCEL_INGESTION_ARCHITECTURE.md),
  open item 10). Note: commit `db72885` ("fix: resize the font-size")
  unintentionally contains both the owner's own CSS change and the
  completed `app/domain/working_overlay.py` portion of this refinement
  — a commit-history attribution/message mismatch only, not a code
  defect; left as-is per explicit owner direction.

  **Slice 7** (2026-09-01) implements the extensible time-axis
  interpretation FRAMEWORK from
  [CSV_EXCEL_TIME_INTERPRETATION.md](CSV_EXCEL_TIME_INTERPRETATION.md) —
  deliberately zero real datetime/elapsed/sample-index parsing, zero
  reconstruction/confidence-calculation logic, zero readiness gating
  (all Slice 8+). New `app/domain/time_axis.py`: five open-ended
  semantic families (`absolute`/`elapsed`/`sample_index`/`partial`/
  `unknown`), a four-state (not five — "inferred" was deliberately
  excluded) provenance model, a seven-state status model, and a
  `TimeAxisDiagnostic` model kept SEPARATE from `PreparationIssue`
  (never counted into `PreparationIssueSummary`). `TimeAxisConfiguration`
  is stored per-worksheet/source in a new `WorkingOverlay.time_axis`
  dict — the same sparse/frozen-replace pattern as `header_row`/
  `data_region`/`column_roles`, sharing the same bounded undo/redo
  history and revision counter. A configuration may only reference
  columns currently carrying the `time_axis` column role; if that role
  changes later, the stored configuration is left untouched but reported
  as `unsupported` on every live read (no auto-clearing). A small,
  explicit interpreter registry (`app/services/time_axis_service.py`)
  holds exactly two non-parsing interpreters — `manual` (stores whatever
  the user states) and `unsupported` (the universal fallback) — with
  Slice 8 adding real interpreters to the same registry later. New
  endpoints: `GET .../time-axis`, `PUT`/`DELETE .../working/time-axis`,
  `GET .../time-axis/interpreters`. Frontend: a compact,
  progressive-disclosure "Time Axis" panel consuming (never duplicating)
  the Structure panel's own column-role state, supporting multiple Time
  Axis columns. `time_grouping.py` and `DisturbanceRecord` were not
  touched. See
  [CSV_EXCEL_INGESTION_ARCHITECTURE.md item 7](CSV_EXCEL_INGESTION_ARCHITECTURE.md#14-recommended-implementation-slices--owner-revised-sequence-dec-072-not-yet-authorized-to-begin)
  for the full implementation summary.

  **Slice 8A** (2026-09-01) implements the first two of Slice 8's five
  proposed initial interpreters — single-column absolute datetime and
  Date + Time — as REAL, deterministic (non-fuzzy) interpreters
  registered as `absolute_datetime`/`split_date_time` in
  `app/services/time_axis_interpreters.py`, on top of the Slice 7
  framework with zero framework-shape changes beyond what it already
  anticipated. A small, explicit `datetime.strptime` pattern table per
  date order (`dmy`/`mdy`/`ymd`) plus `datetime.fromisoformat`'s own
  ISO-8601 fast path — no fuzzy/`dateutil` parsing. Date-order ambiguity
  is resolved BY ELIMINATION first (`strptime` already rejects an
  invalid calendar date, so a day value over 12 alone makes
  `31/08/2026` unambiguous) and only genuinely 2-or-more-order-valid
  input produces an `ambiguous_date_order` diagnostic and the new
  `review_required` status (Slice 7's own reserved-but-unreachable
  status is now real) — `confirmed=true` is rejected server-side while
  that diagnostic remains. A bare time-of-day column is reported
  `family=partial`, never silently promoted to `absolute`. A new,
  bounded (50-row) sample-fetch reuses the existing paged-preview
  mechanism verbatim; a new `POST .../working/time-axis/interpret`
  dry-run action returns a bounded (20-row) {original, interpreted}
  preview without storing anything. Frontend: the Time Axis panel
  gained an "Interpreter" selector switching between Manual's plain
  fields and a Detect → review ambiguity → preview → Confirm flow. See
  [CSV_EXCEL_INGESTION_ARCHITECTURE.md item 8](CSV_EXCEL_INGESTION_ARCHITECTURE.md#14-recommended-implementation-slices--owner-revised-sequence-dec-072-not-yet-authorized-to-begin)
  for the full implementation summary.

  **`[UAT FIX, 2026-09-04]`** a real owner-reported source
  (`3/6/26`+`18:04:00.000`, Date + Time) previously fell all the way to
  a generic "could not be parsed" failure — root cause: the date-order
  pattern table had NO 2-digit-year (`%y`) candidate at all, only
  4-digit-year, so `strptime` genuinely rejected every candidate before
  ever reaching the ambiguity-by-elimination logic above. Fixed:
  `dmy`/`mdy` (not `ymd` — no reported example uses a year-first
  2-digit shape) gained `%y` candidates, with an explicit century rule
  (`00-69 -> 2000-2069`, `70-99 -> 1970-1999`) applied as one documented
  post-hoc correction to Python's own native `%y` inference (which
  differs by exactly one value, `69`). `3/6/26` now correctly reaches
  the EXISTING `ambiguous_date_order`/`review_required` mechanism above
  — zero new ambiguity system. Diagnostic wording was also sharpened:
  a viable-but-undecided reading now says "Date format needs
  confirmation... Choose the intended date order below" (never the
  generic failure wording), and a genuinely unsupported reading now
  names up to 5 concrete failing `(row_number, value)` examples in its
  own `details`, rendered by the existing Time Axis diagnostics list.
  See `docs/project-memory/CSV_EXCEL_TIME_INTERPRETATION.md`'s own
  Slice 8A section for the full account.

  **`[UAT FIX, 2026-09-04]`** a second same-day fix: the generic "☐
  Confirmed" checkbox previously appeared under EVERY sample-
  interpreter result, including a plain native reading with nothing
  actually uncertain about it. Investigation (before any code change)
  found `app.domain.time_axis.resolve_status()` already implements the
  desired policy end to end: `provenance == "reconstructed"` (Slice
  8C's own repeated-timestamp suggestion) is the ONLY route to
  `review_required` that function gates on `confirmed` — native
  readings, ambiguities resolved by an explicit date-order/unit choice,
  and direct user-entered interval/rate all ALREADY reach
  `is_ready=True` with `confirmed=False`, verified directly against
  live `set_time_axis_configuration()`/`build_issue_summary()` calls,
  not assumed. Zero backend code changed. Frontend gained one
  centralized rule, `wwDataPrepTimeAxisRequiresExplicitConfirmation()`,
  mirroring that same single condition — the confirmation control now
  appears ONLY for a reconstructed suggestion, labelled "I confirm this
  reconstructed timing" (never the generic word "Confirmed"); every
  other case shows `[Save]` alone. The Manual interpreter (a separate,
  lower-level path, out of this fix's scope) keeps its own original
  always-shown generic checkbox unchanged. See
  `docs/project-memory/CSV_EXCEL_TIME_INTERPRETATION.md`'s own Slice 8A
  section for the full investigation/fix account and
  `backend/tests/test_time_axis_service.py::TestConfirmationPolicy` for
  the regression coverage locking in the (unchanged) backend policy.

  **Slice 8B** (2026-09-02) implements the next two of Slice 8's five
  proposed initial interpreters — elapsed numeric time and sample
  index — as `elapsed_numeric`/`sample_index` in the SAME
  `app/services/time_axis_interpreters.py`, reusing Slice 8A's own
  interpreter contract unchanged (two new optional `detect()`
  parameters, `requested_unit`/`requested_interval_seconds`, ignored by
  the two Slice 8A interpreters). Neither needed a new stored field:
  `TimeAxisConfiguration.unit`/`.interval_seconds` already existed
  since Slice 7 anticipating exactly this. `elapsed_numeric` requires
  an explicit unit (`seconds`/`milliseconds`/`microseconds`/
  `nanoseconds`, plus `minutes`/`hours`/`days`/`weeks` since DEC-081 —
  fixed, deterministic multipliers only; calendar-variable `months`/
  `years` remain unsupported, deliberately) — an absent unit produces a `missing_elapsed_unit`
  diagnostic reusing Slice 8A's own ambiguity→`review_required`
  mechanism verbatim; `confirmed=true` is rejected while it remains.
  `sample_index` treats an absent `interval_seconds` as
  `provenance=index_only`, a COMPLETE non-error state reusing Slice 7's
  own pre-existing `STATUS_INDEX_FALLBACK` precedent (already forced by
  that exact family/provenance combination before any real interpreter
  existed to produce it) — a present, positive `interval_seconds`
  (user-supplied rate or interval, converted to seconds-per-sample
  CLIENT-SIDE — never a second stored representation) is
  `provenance=user_specified` instead. Both interpreters detect
  backward/repeated/gap/non-numeric/missing findings by comparing each
  sampled value only to the previous one, in original row order —
  never sorting, dropping, or synthesizing a row. Frontend: the
  Interpreter selector gained "Elapsed Time"/"Sample Index" entries;
  Elapsed Time shows a required Unit select, Sample Index shows a
  progressive-disclosure Timing radio group (Unknown / Sampling rate Hz
  / Sample interval ms). See
  [CSV_EXCEL_INGESTION_ARCHITECTURE.md item 8](CSV_EXCEL_INGESTION_ARCHITECTURE.md#14-recommended-implementation-slices--owner-revised-sequence-dec-072-not-yet-authorized-to-begin)
  for the full implementation summary.

  **Slice 8C** (2026-09-02) implements the fifth and final Slice 8
  proposed initial interpreter — repeated-timestamp/precision-loss
  detection and user-approved reconstruction — as
  `repeated_timestamp_precision_loss` in the SAME
  `app/services/time_axis_interpreters.py`, reusing Slice 8A/8B's own
  interpreter contract unchanged. Powerwave may detect, analyse,
  suggest, and preview a reconstructed timing — it never silently
  applies one. Consecutive rows sharing an identical native timestamp
  (in original row order, over the same bounded sample) form a bucket;
  first/last buckets never penalize confidence since they may be
  sample-window-truncated. Confidence is qualitative only (High/Medium/
  Low): High requires ≥2 equal-sized interior buckets, Medium covers too
  few interior buckets to compare (but consistent) or a spread of ≤1,
  Low covers everything else. An accepted suggestion is
  `provenance=reconstructed` and always discloses its anchor assumption
  (first sample aligned to the displayed timestamp, by default) via a
  new `anchor_offset_seconds` option — no new stored field was needed
  otherwise (`unit`/`interval_seconds`/`options` already existed since
  Slice 7). A NEW `resolve_status()` rule routes an unconfirmed
  reconstruction to `review_required` WITHOUT blocking confirmation
  (deliberately separate from the ambiguity mechanism Slice 8A built,
  which WOULD have blocked it forever); a genuinely unreliable cadence
  still uses that existing ambiguity mechanism and correctly blocks
  `confirmed=true`, deferring segmented/variable-cadence reconstruction
  rather than guessing. A manual interval/rate override is
  `provenance=user_specified`, never `reconstructed`; missing/extra-
  sample bucket-count anomalies are diagnostics only, never inserted/
  deleted rows; Sample Index remains the always-available, honest
  fallback. Frontend: the Interpreter selector gained "Repeated
  Timestamp (Precision Loss)"; the compact summary shows the suggested
  interval and anchor assumption in plain language, with a collapsed-
  by-default "Adjust" panel (Timing source radio + First sample offset
  ms) for a manual override. See
  [CSV_EXCEL_INGESTION_ARCHITECTURE.md item 8](CSV_EXCEL_INGESTION_ARCHITECTURE.md#14-recommended-implementation-slices--owner-revised-sequence-dec-072-not-yet-authorized-to-begin)
  for the full implementation summary.

  Slice 8's five proposed initial interpreters are now all implemented
  (8A/8B/8C).

  **Slice 8D** (2026-09-02) implements Time Irregularity Diagnostics — a
  DIAGNOSTIC-ONLY normalization layer over the irregular-timing
  conditions CSV_EXCEL_TIME_INTERPRETATION.md §11's own table already
  named, never a new interpreter and never readiness policy. The one
  real gap it fills: `absolute_datetime`/`split_date_time` (Slice 8A)
  never checked row-to-row timing quality at all — only
  `elapsed_numeric`/`sample_index` (8B) and `repeated_timestamp_
  precision_loss`'s own bucket cadence (8C) ever did. A new shared
  `_analyze_time_sequence()` fills that gap, called only once a resolved
  (non-ambiguous) reading already exists; for `split_date_time`
  specifically it walks the COMBINED per-row date+time value, never the
  date-only column's own sequence. Five genuinely new diagnostic codes
  (`time_goes_backward`, `large_time_gap`, `timestamp_reset_suspected`,
  `partial_midnight_rollover_suspected`, `non_uniform_interval`) — every
  other condition already had an established code from an earlier
  slice, reused verbatim. The reference "expected local interval" is the
  MINIMUM positive consecutive delta in the bounded sample (robust to a
  large outlier inflating its own comparison point); a transition at
  least 5x that reference is "large" in either direction; a `partial`-
  family transition from near the end of the day to near the start is
  checked FIRST and reported as a midnight rollover instead — never a
  fabricated date, never generic backward-time corruption. Exact repeats
  are deliberately never flagged here (Slice 8C's own interpreter owns
  that). All five new codes are `SEVERITY_WARNING`/`AMBIGUITY_UNAMBIGUOUS`
  (the same combination `elapsed_time_goes_backward` already uses) — no
  new `resolve_status()` rule was needed. A new `category` axis
  (`format`/`ordering`/`gap`/`repeat`/`sampling`/`ambiguity`) is a
  COMPUTED property on every `TimeAxisDiagnostic`, never a stored field,
  so zero existing diagnostic construction anywhere needed to change.
  No new API, no new endpoint. Frontend: the compact Time Axis summary
  gained one "Diagnostics" row ("2 findings," hidden when none) — the
  findings themselves stay inside the existing expanded-review list,
  never a new top-level panel. See
  [CSV_EXCEL_INGESTION_ARCHITECTURE.md item 8](CSV_EXCEL_INGESTION_ARCHITECTURE.md#14-recommended-implementation-slices--owner-revised-sequence-dec-072-not-yet-authorized-to-begin)
  for the full implementation summary.

  **Slice 9** (2026-09-02) implements the Full Powerwave Readiness
  Validator — answers exactly one question, is the current prepared
  dataset ready to convert into Powerwave, using the SAME `blocking`/
  `warning`/`info` model Slice 6 already established (never a second,
  parallel readiness model). `app.services.readiness_service` extends
  `preparation_issue_service.build_issue_summary()` (the SAME `GET
  .../issues` endpoint, no new route) with real policy: no Time Axis
  configured/unsupported/unresolved, or zero Waveform Channel columns,
  is BLOCKING; a resolved time-axis reading's own diagnostics are
  promoted into `PreparationIssue`s through one explicit policy table
  (`_BLOCKING_TIME_DIAGNOSTIC_CODES`/`_WARNING_TIME_DIAGNOSTIC_CODES`) —
  interpreters themselves still encode no severity opinion at all.
  Sample Index fallback, an accepted reconstruction, manual/user-
  specified timing, and bare time-of-day (partial) readings are all
  WARNING, never blocking — each can reach `is_ready=True`. Two
  DELIBERATELY different validation scopes: time-axis diagnostics stay
  SAMPLE-based (whatever the interpreter's own bounded ≤50-row window
  already saw), but missing/invalid TIME-AXIS and WAVEFORM CHANNEL cell
  values are checked across the ENTIRE active data region via a new
  single-pass streaming generator,
  `preparation_preview_service.iterate_active_region_rows()` — never a
  second materialized copy of the dataset, never a bounded-sample
  guarantee mistaken for a full one. `ERR`/`N/A`/`#VALUE!`/malformed
  numeric text in a Waveform Channel cell is preserved and reported,
  never coerced to zero. Digital-channel validation is explicitly
  deferred (no dedicated column role exists yet). Nothing here ever
  deletes, sorts, or reorders a row, or synthesizes/interpolates a
  value — readiness only ever reports; the engineer resolves. New
  `PreparationIssueSummary.is_ready` field (`blocking_count == 0`).
  Frontend: the EXISTING Preparation Status panel (which already had a
  Slice-6-era "shell for a future Needs Attention state" comment) now
  shows a real "Needs Attention"/"Ready for Powerwave" headline, with
  deliberately NO "Continue to Powerwave" button (canonical conversion
  is Slice 10, not this one) — detailed issues stay collapsed by
  default, unchanged. See
  [CSV_EXCEL_INGESTION_ARCHITECTURE.md item 9](CSV_EXCEL_INGESTION_ARCHITECTURE.md#14-recommended-implementation-slices--owner-revised-sequence-dec-072-not-yet-authorized-to-begin)
  for the full implementation summary.

  **Slice 10** (2026-09-03) implements canonical `DisturbanceRecord`
  conversion — the third and final stage of "Slice 8 → interpret; Slice
  9 → validate; Slice 10 → convert." New
  `app/services/preparation_conversion_service.py`
  (`convert_preparation_source()`) re-runs readiness against the
  CURRENT working revision at conversion time (never trusts stale
  frontend state — the three owner-approved rules this slice opened
  with), builds the canonical time axis by reusing the SAME
  `TimeAxisInterpreter.build_preview_rows()` the Time Axis review UI
  already calls (over the full active region, never the bounded ≤50-row
  sample) — so conversion never re-implements or re-decides any
  per-family parsing/reconstruction logic Slice 8 already settled — then
  constructs a `DisturbanceRecord` and registers it into the SAME
  `WorkspaceRegistry`/`GET .../sources` a COMTRADE upload uses, with
  zero CSV/Excel-specific plotting page. Canonical time is always
  `raw[i] - raw[0]` (relative to the first active sample) for every
  convertible family; `sample_index` additionally requires a known
  `interval_seconds` — an index-only source with `interval_seconds is
  None` is REFUSED at conversion (`ConversionRequiresIntervalError`),
  not because Slice 9 marks it not-ready (it is still `is_ready=True`,
  Sample Index fallback is only a WARNING) but because converting an
  unscaled index into seconds would fabricate a sample-rate that was
  never confirmed. Canonical-model hardening (deliberately minimal, see
  [CSV_EXCEL_INGESTION_ARCHITECTURE.md](CSV_EXCEL_INGESTION_ARCHITECTURE.md)
  for the full rationale): `TimingInformation.start_time`/`.trigger_time`
  widened from required `datetime` to `datetime | None` (an unknown
  absolute start or trigger is `None`, never a fabricated
  `2000-01-01`/`1970-01-01`/`trigger_time = start_time` sentinel) —
  discovered to be the ONLY required change, since `SourceMetadata`'s
  own `start_time`/`trigger_time` fields were already `Optional`
  (Phase 5B/DEC-048) and every downstream consumer
  (`time_grouping.derive_time_groups()`, `synchronization_service.py`,
  `calculated_channel_service.py`) already branches on `is None` —
  "existing waveform integration" needed zero changes. New
  `SamplingInformation.is_uniform` (defaults `True`, matching COMTRADE's
  existing behavior unchanged) flags genuinely irregular canonical
  timing honestly rather than claiming one fabricated average rate;
  ±1% relative tolerance (matching Slice 8B's own
  `non_uniform_elapsed_interval` precedent) decides uniform vs.
  irregular. `nominal_frequency` was deliberately NOT widened to
  Optional (unlike `start_time`/`trigger_time`) because
  `synchronization_service.py` consumes it as a required float for
  event-detection sensitivity — a converted source instead gets a
  documented conventional default (50 Hz) plus an explicit
  `nominal_frequency_assumed: true` provenance flag. Duplicate channel
  labels never lose a channel: first occurrence keeps its label
  verbatim, every later occurrence gets a `__<spreadsheet-column-letter>`
  suffix (e.g. `Voltage`, `Voltage__C`, `Voltage__D`), with the original
  label preserved as each channel's own `description`. Provenance
  (source format, filename, worksheet, preparation revision, time
  family/provenance, interpreter id, header row, data region, excluded
  row count, etc.) is retained in a new, purely additive
  `SourceMetadata.preparation_provenance` dict — no CSV/Excel-specific
  field added to any core waveform schema. Idempotency needed zero new
  code: a successful conversion removes the `PreparationSession` from
  its registry (mirroring COMTRADE's own upload flow, which never
  leaves a stale row behind either), so a repeated `POST .../convert`
  against the same source naturally 404s via the existing
  `SourceNotFoundError` path. New API: `POST
  .../preparation-sources/{source_id}/convert`, returning the SAME
  `SourceSummaryOut` shape a COMTRADE upload returns — never a bespoke
  response. Frontend: the Preparation Status panel now shows the actual
  "Continue to Powerwave" action when `is_ready` AND conversion-capable,
  or a "Ready with limitations" notice with a "Configure Time Axis"
  shortcut for the index-only-without-interval case (never a misleadingly
  enabled Continue button); on success the user is navigated into the
  EXISTING waveform workflow via `openRecordingForAnalysis()` — the same
  entry point a COMTRADE "Open / Analyse" row uses — never a
  CSV/Excel-specific plotting page; on failure the user stays in Data
  Preparation with every preparation control intact. See
  [CSV_EXCEL_INGESTION_ARCHITECTURE.md item 10](CSV_EXCEL_INGESTION_ARCHITECTURE.md#14-recommended-implementation-slices--owner-revised-sequence-dec-072-not-yet-authorized-to-begin)
  for the full implementation summary.

  **Slice 11** (2026-09-03) implements existing-waveform-integration
  VERIFICATION — zero-new-feature bias: proves a Slice-10-converted
  CSV/Excel source behaves like any other Powerwave source across Time
  Groups, synchronization, and calculated channels, fixing production
  code ONLY where an integration defect was actually demonstrated (per
  this slice's own "observed failure → is conversion wrong? → is
  downstream code unnecessarily COMTRADE-specific? → minimally
  generalize" decision sequence). Verified via a new
  `tests/test_slice11_waveform_integration.py` (24 tests): converted-
  source waveform open/range-fetch/cursor-values; multiple converted
  sources (CSV+CSV, CSV+Excel) coexisting independently; COMTRADE +
  converted-CSV coexistence with COMTRADE completely unaffected;
  absolute+absolute Time Group overlap, absolute+elapsed staying
  separate, two elapsed sources each singleton, `partial`-family
  correctly `elapsed_only`; synchronization alignment views (including
  `trigger_time=None`) raising no exceptions; same-source and aligned
  cross-source calculated-channel Addition; cross-source rejection with
  zero resampling for both an elapsed-vs-absolute mismatch and a
  genuinely-different absolute-start mismatch; irregular-timing
  range-fetch preserving the true time array with no fabricated uniform
  rate; `preparation_provenance` surviving a `WorkspaceRegistry`
  round-trip; convert→open→remove→reopen lifecycle coherence with
  calculated-channel removal cascade; repeated-conversion idempotency
  re-confirmed at this layer; a 50,000-row source converting in well
  under a second with its display range-fetch still using the existing
  min/max-envelope reduction.

  **Two real production defects were found and fixed** (both in
  PRE-EXISTING code, not in Slice 10's own conversion logic, and both
  reproduced by a minimal script BEFORE any fix was written): `app.
  domain.time_grouping` and `app.services.calculated_channel_service`
  implicitly assumed every absolute source's `start_time` shared the
  same naive/timezone-aware status — true by construction while COMTRADE
  was the only absolute-time producer (`app.providers.comtrade` never
  attaches a timezone), false the moment a Slice-10-converted CSV/Excel
  source can honestly preserve a real declared timezone offset. (1) A
  genuine crash — `TypeError: can't compare offset-naive and
  offset-aware datetimes` — from `time_grouping.py`'s own interval-
  overlap comparison and placement-offset subtraction, reachable by any
  workspace mixing one naive absolute source (COMTRADE, or a
  timezone-unspecified CSV/Excel one) with one genuinely timezone-aware
  CSV/Excel absolute source; this would 500 `GET .../synchronization/
  time-groups` and every other Time-Group-aware endpoint. (2) A silent,
  SERVER-TIMEZONE-DEPENDENT correctness defect in `calculated_channel_
  service._source_start_epoch()`, which called the naive
  `datetime.timestamp()` directly (interpreting a naive value as the
  server's own local system timezone) — harmless while both compared
  sources were always naive COMTRADE (the arbitrary offset cancels out
  in the difference), but silently wrong and non-deterministic across
  deployment environments once one side is a genuinely timezone-aware
  converted source; this could have silently accepted a misaligned
  cross-source calculated channel or rejected an aligned one, depending
  purely on the backend server's own local timezone. Fix for both: one
  new pure function, `app.domain.time_grouping.normalize_absolute_
  datetime()` — an aware value's real declared offset is honored
  untouched; a naive value is labelled UTC without converting its
  wall-clock numbers, purely so it becomes comparable — applied at
  every point an absolute `start_time` enters comparison/arithmetic in
  both modules. For the previously-only-reachable all-naive (pure
  COMTRADE) case this is a verified no-op: every value gets the
  identical label, so every comparison/subtraction result is
  numerically unchanged. Regression coverage: `TestMixedTimezone
  AwarenessIntegration` in `tests/test_time_grouping_domain.py` and
  `TestMixedTimezoneAwarenessCrossSourceAlignment` in
  `tests/test_calculated_channel_service.py`.

  Zero new `if source_format == "CSV"/"Excel"` branches exist anywhere
  in `waveform_service.py`, `synchronization_service.py`,
  `time_grouping.py`, or `calculated_channel_service.py` (grepped
  directly). No resampling, interpolation, new synchronization
  algorithm, new calculated-channel operation, new Time Group policy,
  or new readiness policy was added. `preparation_provenance` remains a
  domain-layer-only (`SourceMetadata`) field, deliberately NOT exposed
  via `SourceSummaryOut` or any other waveform-facing schema this slice
  — a legitimate deferred item, not a defect (this slice's own task
  explicitly says downstream waveform services need not understand
  preparation internals). See
  [CSV_EXCEL_INGESTION_ARCHITECTURE.md item 11](CSV_EXCEL_INGESTION_ARCHITECTURE.md#14-recommended-implementation-slices--owner-revised-sequence-dec-072-not-yet-authorized-to-begin)
  for the full implementation summary.

  **Slice 12** (2026-09-03) implements Cleaned Data Export; a
  2026-09-04 enhancement (DEC-074) then supersedes its own original
  export-time policy (below). Governing principle, unchanged: **"Cleaned
  export = the current Working Dataset as prepared by the engineer"** —
  not the raw source, not a silently repaired dataset. New
  `app/services/preparation_export_service.py`
  (`export_preparation_source()`) exports `active data region - excluded
  rows + working cell overrides`, restricted to Waveform columns plus
  ONE standardized configured Time column (see below) — Not Assigned
  columns are omitted (DEC-073; the manifest's own `omitted_columns`
  entries record each excluded column's `role`), preserving remaining
  Waveform source column order, into a cleaned CSV or single-worksheet
  XLSX bundled with a sidecar `<base>_cleaned.manifest.json` inside one
  `<base>_cleaned.zip`.

  **DEC-074 (2026-09-04): the exported Time column is now the
  RESOLVED/CONFIGURED Time Axis, not the original source Time Axis
  column(s) verbatim.** Originally (Slice 12) a Time Axis column
  exported its own current WORKING value byte-for-byte unchanged; this
  was superseded so a cleaned export becomes genuinely re-upload-
  friendly — an engineer who already resolved date-order ambiguity,
  supplied a sampling interval/rate, or accepted a reconstructed timing
  suggestion should not have to repeat that work on re-upload. The
  exported table is now exactly ONE standardized Time column, ALWAYS
  FIRST (a deliberate exception to "preserve source column order," which
  still governs the Waveform columns among themselves), built by
  re-calling the ALREADY-CONFIRMED interpreter's own `build_preview_
  rows()` — the exact same call Slice 10's own canonical conversion
  makes — over the full active region, through a NEW shared module,
  `app/services/time_axis_normalization.py` (`parse_native_time_value()`/
  `relative_seconds()`/`format_absolute_iso()`/`format_relative_
  seconds()`, extracted out of `preparation_conversion_service.py` as a
  pure refactor so the two features can never disagree about what a
  configured Time Axis means). A resolved `FAMILY_ABSOLUTE` reading
  exports one ISO-8601 timestamp per row (header `Time`; millisecond
  precision by default, widened only when genuine sub-millisecond
  precision exists; a real timezone offset preserved exactly, never
  invented). Every other resolved family (elapsed, sample-index-with-a-
  real-interval, partial, or an ACCEPTED reconstruction) exports fixed
  3-decimal seconds relative to the first active row (header
  `Time (s)`) — the same "relative to first" convention Slice 10's own
  `waveform_data["time"]` already uses. The original source Time Axis
  column(s) never appear in the cleaned table; their raw values remain
  fully intact in the immutable source and in `WorkingOverlay` itself,
  and the manifest's own new `exported_time` section (`column_name`,
  `source_columns` by index+label, `family`, `provenance`,
  `interpreter_id`, `date_order`, `interval_seconds`,
  `export_representation`, `timezone_present`, `source_offset_seconds`,
  `reconstructed`) records exactly which raw column(s) it was consumed
  from, for full traceability.

  **A usable, resolved Time Axis plus at least one Waveform column is
  now REQUIRED for a reusable cleaned export** (DEC-074) — a real
  behavior change from Slice 12's own original "available regardless of
  readiness" policy, since there is no honest standardized Time column
  to build from an unconfigured/unresolved/`manual`-interpreter Time
  Axis. `export_preparation_source()` now reuses `PreparationIssueSummary.
  is_ready` directly as its primary gate (every current `blocking`
  readiness issue is already exactly a Time-Axis or Waveform-Channel
  finding, so this is not a second, narrower readiness policy of its
  own), plus the SAME two additional capability constraints Slice 10's
  own canonical conversion already enforces: `manual`/`unsupported`
  interpreter (`ExportUnsupportedInterpreterError`) and `sample_index`
  with no real interval (`ExportRequiresIntervalError`) — both new
  `app/services/errors.py` classes, alongside `ExportNotReadyError` and
  the defensive `ExportTimeAxisValueError`, all mapped to `409`/`500`
  in `app/api/v1/preparation_sources.py` exactly like the existing
  `conversion_*` codes.

  Row/column selection and column-label fallback logic remain pure REUSE
  of Slice 9's `iterate_active_region_rows()` and `preview_preparation_
  source()`'s own already-computed labels; deduplicating Waveform column
  labels still uses the same `__{SpreadsheetLetter}` suffix strategy
  Slice 10 established. Manifest fields otherwise unchanged from Slice
  12: `manifest_version`, `exported_at`, `exported_file`,
  `source_format`, `original_filename`, `worksheet_name`/`worksheet_
  index`, `preparation_revision`, `header_row`, `data_region`,
  `exported_row_count`, `excluded_row_count`/`excluded_rows` (bounded to
  200 listed rows + a truncation flag)/`omitted_columns`/`column_roles`,
  `edited_cell_count`/`cleared_cell_count`, `time_family`/`time_
  provenance`/`interpreter_id`/`time_unit`/`time_interval_seconds`/
  `reconstructed_timing`, `exported_time` (new), and a live `readiness`
  snapshot (built ONLY when a manifest is actually requested — see
  DEC-076 immediately below). Excel export still writes one clean
  tabular worksheet via `openpyxl.Workbook(write_only=True)` (streaming,
  no original styling/formulas/charts/macros preserved) into a NEW
  workbook; CSV export still uses a normalized comma/UTF-8 dialect.
  Still read-only by construction — no `working_overlay` mutation
  function is ever called; `WorkingOverlay.revision` is still captured
  and re-verified around the export (`ExportRevisionChangedError`).
  API: `POST .../preparation-sources/{source_id}/export` — see DEC-076
  immediately below for its current `include_manifest` query parameter
  and default response shape (superseding this paragraph's original
  "always returns the ZIP bytes" description). Frontend: the "Export
  Cleaned Data" secondary action (same Preparation Status panel
  "Continue to Powerwave" lives in) is disabled-by-default with a short,
  single-line guidance message (`wwDataPrepRenderExportAction()`) until
  a resolved, usable Time Axis plus at least one Waveform column exists
  — mirroring "Continue to Powerwave"'s own limitation-notice pattern,
  never a large new warning panel; still triggers a real browser
  download via a throwaway `<a download>` element and never navigates
  away or mutates preparation state.

  **DEC-076 (2026-09-04): the manifest/provenance bundle is now
  OPTIONAL — the default "Export Cleaned Data" click downloads the
  cleaned CSV/XLSX directly, never a ZIP, never a forced sidecar
  `manifest.json`.** Owner-approved UX problem: an ordinary engineer
  only wants the reusable cleaned file and should never be handed a
  ZIP — let alone be expected to understand `manifest.json` — merely to
  get it. `app/services/preparation_export_service.export_preparation_
  source()` gains an explicit `mode` (`EXPORT_MODE_DATA_ONLY`, the new
  default, vs. `EXPORT_MODE_WITH_PROVENANCE`, the original Slice
  12/DEC-074 ZIP+manifest bundle, byte-for-byte unchanged); the API
  exposes the same choice as `POST .../export?include_manifest=true`
  (default `false`). Both modes share identical gating
  (`_ensure_exportable()`, unchanged from DEC-074) and identical
  cleaned-data construction, so they always produce byte-identical
  cleaned data for the same working-overlay revision — `mode` only
  changes the RETURN SHAPE. `EXPORT_MODE_DATA_ONLY` never builds or
  serializes the manifest at all (an efficiency requirement, not merely
  discarding a built manifest). Data-only responses carry the real
  `Content-Type` (`text/csv` or the XLSX spreadsheet MIME type) and a
  `<name>_cleaned.csv`/`.xlsx` filename; the existing
  `expose_headers=["Content-Disposition"]` CORS fix (below) already
  covers every response shape, no CORS change was needed. Frontend: the
  export action is now a split action — the primary "Export Cleaned
  Data" button (`wwDataPrepExport(false)`) is the data-only default; a
  new, visually secondary, underlined-text "Download with manifest
  (cleaned file + provenance)" button (`wwDataPrepExport(true)`,
  `#wwDataPrepExportWithProvenanceBtn`) performs the with-provenance
  export — both share the exact same gated enabled/disabled state
  (`wwDataPrepRenderExportAction()`), since provenance was never a
  separately-gated capability. The download-handling code no longer
  assumes every export is a ZIP (task's own "old frontend expected
  every export to be ZIP" regression note) — the real filename/
  extension always comes from the server's own `Content-Disposition`
  header regardless of mode. Manifest schema/contents are unchanged;
  provenance capability itself is not removed, only demoted from the
  default to an explicit opt-in. Verified: full backend suite 2731
  passed, 0 failed (the same baseline DEC-075 already established,
  confirming no regression from either same-day enhancement); the
  committed browser smoke test (COMTRADE) still passes unchanged; a
  throwaway (not committed) live-browser Playwright UAT confirmed both
  a CSV and an Excel source's default export downloads the cleaned file
  directly (not a ZIP, correct `Content-Type`, correct source-derived
  filename), "Download with manifest" downloads a real ZIP containing
  both the cleaned file and `manifest.json`, and the two exports'
  cleaned data is byte-identical — all with zero console/page errors.

  **One real defect found and fixed by the browser UAT, invisible to
  every backend-only test**: `Content-Disposition` is not a CORS-
  safelisted response header a browser exposes to JavaScript by
  default. Without an explicit `expose_headers=["Content-Disposition"]`
  on the existing `CORSMiddleware` config (`app/main.py`), the
  frontend's cross-origin download `fetch()` could read the ZIP body
  but not the real filename, silently falling back to a generic
  `recording_cleaned.zip` name — invisible to a same-process
  `TestClient` call (which enforces no CORS at all), caught only by the
  live-browser UAT's genuinely cross-origin request. Fixed with one
  line; regression test added:
  `test_content_disposition_is_exposed_for_cross_origin_downloads` in
  `backend/tests/test_main.py`.

  Verified: full backend suite 2665 passed (52 new on top of Slice 11's
  own 2613: 43 export-service + 8 API + 1 CORS regression), zero
  regressions; the committed browser
  smoke test (COMTRADE) still passes unchanged; a throwaway (not
  committed) live-browser Playwright UAT confirmed export from both a
  not-ready and a Ready source with the correct filename, correct ZIP
  contents (cleaned CSV/XLSX + manifest with an accurate readiness
  snapshot), unchanged preparation state afterward, and "Continue to
  Powerwave" still working normally afterward — all with zero console/
  page errors. See
  [CSV_EXCEL_INGESTION_ARCHITECTURE.md item 12](CSV_EXCEL_INGESTION_ARCHITECTURE.md#14-recommended-implementation-slices--owner-revised-sequence-dec-072-not-yet-authorized-to-begin)
  for the full implementation summary.

  Progressive automation (Slice 13) is still explicitly NOT part of any
  slice implemented so far — see
  [CSV_EXCEL_INGESTION_ARCHITECTURE.md §14](CSV_EXCEL_INGESTION_ARCHITECTURE.md).

  **DEC-084 Data Preparation Slices 1-5 (2026-09-09) implement Explicit
  Null Resolution** on top of this same `WorkingOverlay` — a THIRD,
  distinct per-cell state (`OVERRIDE_KIND_NULL`) alongside a value
  override and a clear: an unresolved empty/invalid cell still stays
  `blocking` (Slice 9's own guardrail, unchanged), but an explicit
  user-marked null is a resolved, non-blocking state for an active
  Waveform/data cell — **Time Axis explicit null still blocks** (no
  valid x-coordinate for that row, DEC-084's own permanent asymmetry).
  Single-cell Mark as Null (`set_cell_null()`) and bulk Mark as Null
  (`bulk_set_cells_null()`, one grouped undo/redo entry covering every
  marked cell) both ride the SAME bounded Undo/Redo/Reset All history
  every other `WorkingOverlay` mutation already used — no second
  history. A new Data Issues persistent review panel plus a compact
  Data Quality summary (frontend) surface unresolved/explicit-null
  cells for browsing; `MAX_CELL_ISSUES = 2000` bounds only that BROWSE
  list's own response payload — bulk resolution always re-derives its
  eligible scope from a separate, uncapped, authoritative backend scan
  (`eligible_bulk_null_rows()`), never limited to whatever the browse
  list happened to have loaded. An explicit null survives cleaned
  CSV/Excel export as the target format's own literal `null`
  representation (never a blank/empty cell indistinguishable from
  "never looked at") and survives canonical conversion into a real
  waveform gap; the downstream min/max envelope display reduction,
  cursor-value, and annotation-anchor paths were all hardened to
  recover the true finite extrema around a gap (never silently
  resolving to the first NaN) and to report the gap itself as
  `null`/`None` rather than a raw NaN — the Time Axis itself stays
  strictly finite throughout every one of these paths (never
  null-eligible). See
  [DECISIONS.md — DEC-084](DECISIONS.md#dec-084--explicit-null-resolution-and-calculated-channel-missing-data-policy-unresolved-emptyinvalid-cells-remain-blocking-an-explicit-user-marked-null-becomes-a-distinct-resolved-state-for-waveformdata-columns-time-axis-stays-blocking-each-calculated-channel-independently-declares-its-own-null-handling-policy-never-inheriting-automatic-propagation-from-its-source)
  for the full approved policy and [HANDOFF.md](HANDOFF.md) for the
  five-commit chain. The Calculated Channels entry above covers the
  separate (later) calculated-channel side of the same decision.

  **DEC-084 Data Preparation missing-value Fill/Estimate slice
  (2026-09-10, `e60e830` backend + `4882ed9` frontend) extends the
  above from three single-cell resolution paths to four, plus a bulk
  algorithmic/constant-fill action.** Single-cell actions are now Mark
  as Null / Fill Manually / **Estimate Missing Value** / Set Column to
  Not Assigned (renamed from "Change Column Role"; column-level even
  when launched from one cell's issue, with an explicit whole-column
  confirmation naming the column). Group actions are Mark matching
  issues as Null / **Fill / Estimate Missing Values** / Set Column to
  Not Assigned — there is no separate "Bulk Fill Manually" action;
  same-value bulk filling is **Constant Value**, one method inside Fill
  / Estimate Missing Values, not a fifth top-level action. Two new
  `WorkingOverlay` override kinds (`OVERRIDE_KIND_ESTIMATED`,
  `OVERRIDE_KIND_CONSTANT_FILL`) extend the same tri-state model above
  to five states, riding the identical bounded Undo/Redo/Reset All
  history (one grouped entry per action, no second history). Algorithmic
  estimation reuses the SAME shared engine Calculated Channels already
  used (`app.domain.missing_data_estimation` — Hold Last Value / Nearest
  Value / Linear Interpolation / Local Mean, samples-only max gap;
  PCHIP recognized but rejected, no SciPy) and is gap-based: a
  contiguous non-finite run (e.g. `blank / invalid / blank`) is one
  mathematical unit regardless of whether members are individually
  classified `waveform_value_missing` or `waveform_value_invalid` —
  selecting or scoping from one member/issue-type resolves the whole
  eligible gap, and the UI shows both the originally-requested
  `matching_count` and the true gap-expanded `affected_count`
  transparently whenever they differ (never silent scope expansion).
  **Constant Value is not interpolation** and stays strictly scoped to
  the requested issue type — it never expands across the rest of a
  mixed gap the way algorithmic estimation does. Every preview/apply
  count is backend-authoritative (`preview_estimate`/`apply_estimate`/
  `preview_bulk_constant_fill`/`apply_bulk_constant_fill` in
  `working_overlay_service.py`, six new
  `.../working/cells/...` API routes), never derived from the capped
  Data Issues browse list; apply re-evaluates eligibility fresh and
  reports any preview-vs-apply drift transparently. Time Axis issues
  (`time_value_missing`/`time_value_invalid`) are structurally
  ineligible for both new actions — the frontend reuses the same
  waveform-only eligibility gate the existing Mark-as-Null guardrail
  already relied on. Estimated and constant-filled cells are resolved/
  non-blocking, export as their concrete numeric value, and convert
  downstream as ordinary finite samples; the Raw Data Preview marks
  them with distinct "Estimated"/"Filled" badges (never color alone,
  Constant Value never labelled "Estimated"). See
  [DECISIONS.md — DEC-084](DECISIONS.md#dec-084--explicit-null-resolution-and-calculated-channel-missing-data-policy-unresolved-emptyinvalid-cells-remain-blocking-an-explicit-user-marked-null-becomes-a-distinct-resolved-state-for-waveformdata-columns-time-axis-stays-blocking-each-calculated-channel-independently-declares-its-own-null-handling-policy-never-inheriting-automatic-propagation-from-its-source)
  for the full policy-level update and [HANDOFF.md](HANDOFF.md) for the
  commit chain.

## Known intentional constraints / deferred items

These are product decisions or explicitly out-of-scope items, **not**
correctness defects:

- Cross-Time-Group synchronization, cross-Time-Group cursor comparison,
  and a shared cross-Time-Group t0 — deliberately not built; each Time
  Group is an intentional isolation boundary, not merely an unfinished one.
  Waveform keeps this boundary. Event Reconstruction (DEC-124) is the
  one, separate place where Time Groups are deliberately combined, with
  its own group-level correction layer that never touches Synchronise
  Sources or Time Group membership.
- Detect Event's UI entry point stays hidden (`WW_DETECT_EVENT_UI_ENABLED
  = false`) even though the underlying feature is fully implemented and
  group-aware.
- Time Group collapse (a UI affordance to collapse/hide a group's canvas)
  has never been built — every active canvas stays expanded.
- Direct vertical drag/reorder of panels and drag-to-overlay/group by
  direct lane dragging — still fully unimplemented and undecided
  (`[PROPOSAL]`/`[NEEDS UAT]`, not `[DECISION]`).
- Real Table/Split view and CSV/Excel parsing/normalization — not yet
  implemented (see [Current next workstream](#current-next-workstream)).
- Advanced Per-Unit group move/split/merge UI, CT/VT scaling as a PU base,
  and DEC-049's eventual retirement — each needs its own separate,
  explicit owner-approved implementation prompt; none is authorized yet.
- CSV/Excel absolute time-of-day parsing (DEC-081): bare 24-hour
  hour-only (e.g. `"2026-06-03 17"`), and absolute date-only/day-only/
  week-only/month-only/year-only readings — each remains explicitly
  unsupported, needing its own future design/policy decision, not a
  correctness gap in the minute-resolution/AM-PM-hour support DEC-081
  added. Elapsed `months`/`years` are structurally excluded (no
  fixed-seconds factor exists for a calendar-variable unit without an
  anchor date), not merely deferred. The pre-existing ISO-8601
  reduced-precision fast-path gap (`datetime.fromisoformat()` silently
  accepting date-only/week-only ISO strings with no diagnostic) also
  remains open, unaffected by DEC-081.
- **DEC-084 (Explicit Null Resolution and Calculated-Channel
  Missing-Data Policy) — IMPLEMENTED BASELINE (2026-09-10)**, across
  Data Preparation Slices 1-5, the Data Preparation missing-value
  Fill/Estimate slice, and Calculated Channel Slices 1-4; see
  [Implemented capabilities](#implemented-capabilities) for the full
  behavioral record and [HANDOFF.md](HANDOFF.md) for the commit chain.
  The following EXTENSIONS remain intentionally deferred, not yet
  approved to begin:
  - PCHIP interpolation — recognized as a valid `estimation_method`
    wire value for forward compatibility in both Calculated Channels
    and Data Preparation, but creation/estimation with it is rejected
    outright (`estimation_method_not_implemented`); no SciPy dependency
    exists in this codebase, and it is never offered in either frontend.
  - `max_gap_unit` values other than `samples` (milliseconds/seconds),
    for both Calculated Channels and Data Preparation.
  - Time Axis interpolation — algorithmic estimation only ever fills a
    Waveform/data cell using the Time Axis's own already-resolved
    values; there is no mechanism to estimate a missing/invalid Time
    Axis value itself (DEC-084 point 4's original "no Time-Axis-null
    workaround is defined by this decision," unchanged).
  - A per-sample provenance EXPORT format — Data Preparation's own
    `WorkingOverlay` DOES track which method estimated a given cell
    (`CellOverride.estimation_method`, surfaced through the preview
    API's `is_estimated`/`estimation_method` fields and the Raw Data
    Preview's own badge), but cleaned export/conversion still carries
    only the resolved numeric value, never an annotation of which cells
    were estimated or by which method. Calculated channels track only
    channel-level policy/method/max-gap/radius metadata, no per-sample
    record at all.
  - A cross-channel provenance graph (e.g. "did Calc B's result depend
    on an estimated sample in upstream Calc A").
  - Calculated-channel export.
  - Edit/update of an existing calculated channel — still immutable
    after creation (DEC-047); changing policy means creating a new
    channel.
  See [DECISIONS.md — DEC-084](DECISIONS.md#dec-084--explicit-null-resolution-and-calculated-channel-missing-data-policy-unresolved-emptyinvalid-cells-remain-blocking-an-explicit-user-marked-null-becomes-a-distinct-resolved-state-for-waveformdata-columns-time-axis-stays-blocking-each-calculated-channel-independently-declares-its-own-null-handling-policy-never-inheriting-automatic-propagation-from-its-source)
  for the full approved policy (unchanged by this implementation —
  implementation completing does not itself alter what was decided).

Genuinely open engineering/operational items (not yet resolved either
way):

- No automatic TTL/expiry for an abandoned workspace — `WorkspaceRegistry`
  entries (now including full-resolution waveform data, DEC-019) live in
  memory until the backend process restarts. `[DECISION MODE: COMPARISON]`.
- The ~100 MB real-COMTRADE-file memory ceiling has not been directly
  measured (only extrapolated from smaller synthetic benchmarks).
- A genuinely disk-free (zero temp-file-touch) upload/parse path remains
  unimplemented — judged disproportionate so far against "don't rewrite
  proven engineering logic."
- The long-term persistence architecture (for whatever eventually needs to
  survive a session — not event files, which stay permanently ephemeral
  per DEC-015) remains undecided, deferred to a later phase.

## Current next workstream

**CSV/Excel ingestion and normalization** is the current area of work,
per owner direction, now in progress following the owner-revised 13-slice
sequence recorded in
[CSV_EXCEL_INGESTION_ARCHITECTURE.md §14](CSV_EXCEL_INGESTION_ARCHITECTURE.md)
(itself grounded in [DECISIONS.md — DEC-072](DECISIONS.md#dec-072--csv-excel-ingestion-six-architectural-clarifications-approved--temporary-preparation-state-retention-preparation-scoped-severity-model-hybrid-rawworking-overlay-architecture-deferred-disturbancerecord-hardening-honest-non-absolute-time-preservation-and-an-open-ended-time-axis-format-list)).
**Slices 1-6 (Preparation-session foundation + raw CSV ingestion; Excel
ingestion + worksheet discovery; paged raw-data preview + Data
Preparation Workspace shell; Working Dataset / non-destructive overlay;
Header/Data Region + Column Role Mapping; Preparation Readiness Issue
model) are implemented (2026-08-31)**
— see [Implemented capabilities](#implemented-capabilities) below for
exactly what that covers. All six deliberately produce **no
`DisturbanceRecord` and no waveform**: a CSV or Excel file is accepted
as raw, immutable input into a new `PreparationSession` (in-memory,
`app.services.preparation_session_registry`) and surfaced in Recording
Events with status `Needs Preparation` — structurally excluded from
`GET .../sources` so it can never reach the Workspace Sidebar's
channel-selection list or normal waveform loading. Excel additionally
gets worksheet structure discovered (name/order/visible/best-effort
row-column counts) and a selectable current worksheet. Slice 3 adds a
dedicated Data Preparation Workspace page where the user can page
through the rows of a CSV or the currently selected Excel worksheet —
server-paginated (≤1000 rows/request), no header-row assumption, no
column-role/time-axis interpretation. Slice 4 layers a sparse,
non-destructive Working Dataset overlay on top (cell edit/clear/reset,
row exclude/include, Reset All, undo/redo; originally also a separate
column ignore/unignore toggle, retired by the 2026-09-04 UAT fix
below), merged into that same preview at read time only — raw bytes are
never mutated, and the overlay never duplicates the dataset. Slice 5
extends that same overlay with manual header-row selection, data-region
narrowing, and column semantic-role assignment — originally six roles
(`unknown`/`waveform`/`time_axis`/`metadata`/`quality_status`/`ignore`),
simplified by a 2026-09-04 UAT fix
([DECISIONS.md — DEC-073](DECISIONS.md#dec-073--csvexcel-preparation-uses-only-three-column-roles-time-axis-waveform-and-not-assigned-not-assigned-is-the-default-and-is-omitted-from-cleaned-export))
to exactly three: `not_assigned` (the sparse default), `time_axis`,
`waveform` — still no time-axis FORMAT interpretation, still no
automatic classification of anything. Slice 6 adds the Readiness Issue
LANGUAGE AND TRANSPORT model (`blocking`/`warning`/`info` severities,
two conservative `info`-only issue codes derived live from configuration
state — originally three, until the same 2026-09-04 fix retired the
third, `column_roles_unassigned`, once `not_assigned` became a normal,
intentional final state) — explicitly NOT the full Readiness Validator,
no readiness gate, no status transition.
Slice 7 (the extensible time-axis interpretation FRAMEWORK), Slice 8A
(the first two deterministic time-axis interpreters), Slice 8B (the
next two -- elapsed numeric time, sample index), Slice 8C (the fifth
and final one -- repeated-timestamp/precision-loss detection and
reconstruction), Slice 8D (Time Irregularity Diagnostics -- a
diagnostic-only normalization layer over Slices 8A-8C's own irregular-
timing conditions, never a new interpreter, never readiness policy),
Slice 9 (the Full Powerwave Readiness Validator -- the REAL
`blocking`/`warning`/`info` policy Slice 6 always deferred, see above),
Slice 10 (canonical `DisturbanceRecord` conversion), Slice 11
(existing-waveform-integration verification, including two real
timezone-awareness defects found and fixed), and Slice 12 (Cleaned Data
Export, including one real CORS defect found and fixed -- see above for
the full summaries) are now implemented. Slice 13 (progressive
automation) remains unimplemented and requires its own explicit owner
go-ahead before starting, per
[Change governance](../../CLAUDE.md#change-governance) — being recorded
in the architecture document's own slice sequence does not itself
authorize starting any of them.

**`[DESIGN COMPLETE, 2026-09-01]`**: the Slice 7/8
design specification —
[CSV_EXCEL_TIME_INTERPRETATION.md](CSV_EXCEL_TIME_INTERPRETATION.md) —
settles semantic time families (absolute/elapsed/
sample_index/partial/unknown), a four-state provenance model (native/
reconstructed/user_specified/index_only), the owner-approved
detect→suggest→confirm fallback hierarchy (never discarding samples for
repeated timestamps, never fabricating an absolute anchor per DEC-072
point 5), a qualitative confidence model, the interpreter-registry
extensibility concept, and a progressive-disclosure Time Axis UI shell
matching the existing Preparation Status/Structure pattern. Slice 7 (the
framework portion) is now implemented, per above; Slice 8A (§19 items
1-2, the two deterministic absolute-time interpreters), Slice 8B (§19
items 3-4, elapsed numeric time + sample index), and Slice 8C (§19
item 5, repeated-timestamp/precision-loss detection and reconstruction)
are also now implemented -- §19's full five-interpreter set is
complete; segmented/variable-cadence reconstruction remains explicitly
deferred, per Slice 8C's own scope note above.
`SourceMetadata.timing_reference` reserving a value other than
`"absolute"` for an importer with no trustworthy absolute recording
timestamp is no longer merely reserved — Slice 10's conversion service
is the first real producer of `"relative_elapsed"` (or `None`
`start_time`), for every non-absolute-family CSV/Excel source (see the
Slice 10 summary above).

## Repository identity

`[FACT]`, verified 2026-08-14 via `git remote -v` in each local clone:

- `oruxa_powerwave` (this repo): `git@github.com:myza81/oruxa-powerwave.git`
  (SSH), branch `main`.
- `powerwave` (reference desktop app, macOS clone at
  `/Volumes/externalDrive/code-gym/powerwave/`): `https://github.com/myza81/powerwave.git`
  (HTTPS), branch `main`, at commit `3156392`.

These are two distinct GitHub repositories. See
[README.md — Repository identity](README.md#repository-identity--do-not-confuse-the-two-projects)
for the full rule against confusing them.

## Known infrastructure

`[FACT]`:

- DEV: `https://dev.powerwave.oruxa.uk` (frontend), `https://api.dev.powerwave.oruxa.uk`
  (API), VPS checkout `/srv/oruxa/apps/powerwave-dev`, ports 8200/8201.
  Auto-deploys after CI succeeds on `main` (DEC-036) — this is where the
  live application, including all work described above, actually runs.
- PROD: `https://powerwave.oruxa.uk` (frontend), `https://api.powerwave.oruxa.uk`
  (API), VPS checkout `/srv/oruxa/apps/powerwave`, ports 8100/8101. Deployed
  only via manual `workflow_dispatch`, deliberately kept behind DEV.
- See [docs/development/development-workflow.md](../development/development-workflow.md)
  for the full deployment workflow.

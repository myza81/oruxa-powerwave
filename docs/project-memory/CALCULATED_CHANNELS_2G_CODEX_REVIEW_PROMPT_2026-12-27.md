# Codex review prompt — Calculated Channels Slice 2G integrated onto the DEV line (D3 gate)

Paste the section marked PROMPT below into a new Codex session. The repository is open at the integration worktree, branch `integration/calculated-channels-2g-on-d3-gate-20261219`.

Companion documents (read-only, in the repository):
- `docs/project-memory/CALCULATED_CHANNELS_2G_INTEGRATION_2026-12-19.md` (identities, conflict inventory, compatibility assessment, verification results, Linux CI / Docker procedure).
- `docs/project-memory/CALCULATED_CHANNELS_2G_INTEGRATION_REVIEW_PACKAGE_2026-12-26.md` (reviewer's companion with commands).
- `docs/project-memory/CURRENT_STATE.md` and `HANDOFF.md`.

Local evidence (outside Git) in `.local-data/cc-int-evidence/`:
- `OWNER-ACCEPTED-manifest-b6106951.json` (fingerprint manifest of the owner-accepted tip, 239 files = 49 production + 153 test + 35 docs + 2 other; production manifest SHA-256 `fbc1a5338e04b9f49b10d1c1207883bed570e94b0cd1e48a307e0bb748ebb717`).
- `ACCEPTED-candidate-manifest-eae7ebc5.json` (fingerprint manifest of the verified code candidate, production manifest SHA-256 `4fcc47ea7f38e6ca4dd94995dcc178f1649971b9ff36533aa94fa5ab23f01a0a`).
- Every verification stage's status file (SHA, ports, workers, command, exit code, reporter summary): `FINAL-backend-static.*`, `V-NF.*`, `V-ORD-{1..6}.*`, `V-PERF.*`, `V-D3S3.*`, `V-XB.*`, `V-D3S3-XB.*`, `FINAL-backend-browsertree-readers.*`, `FINAL-backend-docreaders.*`.
- `SANITISE-after-final-tree.txt` (confidentiality scan result = 0 findings on the final tree).
- `SANITISE-after-history.txt` (same scan on `b978a93b..HEAD` = 54 historical findings, addressed by the separate publication-sanitisation proposal `CALCULATED_CHANNELS_2G_HISTORICAL_SANITISATION_PROPOSAL_2026-12-27.md`).
- `FINAL-failure-log.md`, `TRIAGE-RECONCILIATION-26-failures.md` (the 22-failure classification).

Protection evidence: `protection-before.txt`, `protection-after.txt`. Origin is unchanged at `b978a93b`.

---

## PROMPT

You are the independent reviewer. This is the FOCUSED re-review authorised by the owner on 2026-12-27 following your first review's HOLD verdict. Target the H1 corrections branch `fix/cc-h1-creation-attempt-identity-20261227` at its tip; base `c1a7c0f7a425cfac08e0052b9a4839b8e08bf9ee` (the owner-accepted integrated tip; its local annotated tag `calculated-channels-2g-owner-accepted-integrated-20261227` is IMMUTABLE). Pinned DEV base `b978a93b1078973d7bbb33d27bcf9a97baf8249e`.

Read, before doing anything else, the three companion documents in the repository at this tip: `docs/project-memory/CALCULATED_CHANNELS_2G_INTEGRATION_2026-12-19.md` (integration record, now with the 2026-12-27 update note in §9 item 1), `docs/project-memory/CALCULATED_CHANNELS_2G_INTEGRATION_REVIEW_PACKAGE_2026-12-26.md` (reviewer's companion, with the H1 re-review range), and `.local-data/cc-int-evidence/CODEX-INDEPENDENT-REVIEW-2026-12-27.md` (your own earlier review). Also read the updated `docs/project-memory/CALCULATED_CHANNELS_2G_HISTORICAL_SANITISATION_PROPOSAL_2026-12-27.md` (Option D withdrawn; publication tree referenced by branch, not by a tree hash that goes stale).

The 2G engineering source (`16702961` and its history) and the original integration (`b978a93b..c1a7c0f7`) were already reviewed; your prior HOLD verdict stands and is not re-litigated here. The RE-REVIEW TARGET is the H1 CORRECTION and the M1/L1/L2 DOCUMENTATION CORRECTIONS on the additive fix branch (`c1a7c0f7..fix/cc-h1-creation-attempt-identity-20261227`).

### H1 correction — priority 1 (production defect)

Verify the following production and test corrections against your H1 finding (the reviewed-create replay comparing only operation + name/count on `c1a7c0f7`):

- `backend/app/api/v1/calculated_channels.py`: the API computes a server-canonical request identity (`_generic_request_identity`, `_line_to_line_request_identity`) and passes it to the new helpers `replay_or_create_reviewed` / `replay_or_create_reviewed_line_to_line` in the service module.
- `backend/app/services/calculated_creation_service.py`: the per-workspace lock is a reentrant `RLock`; the replay helpers acquire it BEFORE the identity check so a stored attempt is seen by every subsequent request before it decides to create; a stored identity mismatch raises `CreationAttemptConflictError` (409) with the existing contract; the replay path never calls `run_preflight` or `check_line_to_line_readiness`; a historical pre-H1 channel (no stored identity) falls back to the previous operation+name/count behaviour (for in-memory mixed state).
- `backend/app/domain/calculated_channel.py`: the new optional field `creation_request_identity: str | None = None` is placed last on `CalculatedChannel`, NOT exposed in `CalculatedChannelOut` (the public OpenAPI shape is unchanged).
- `backend/app/services/calculated_channel_service.py` and `backend/app/services/line_to_line_voltage_service.py`: the identity is stamped at `add_unique`/`add_batch_unique` time alongside the attempt id.
- `backend/tests/test_calculated_creation_attempt_identity.py`: R1 identical replay (and its idempotency), R2-R5 same-attempt different inputs/parameter/ordering/review-evidence, R6-R8 Line-to-Line different pair/context/names, R9 concurrent identical, R10 concurrent different-name, R11 identical retry replays WITHOUT re-running preflight (so a later evidence change does not make a legitimate retry fail with `creation_configuration_changed`), R12 per-unit registry unmutated on 409.
- `backend/tests/test_frontend_calculated_create.py`: two static guards updated for H1 (the `_workspace_lock` count is 4; `creation_request_identity` is the single authorised `creation_request_*` field on the domain).
- No frontend change: `frontend/calculated-channels-editor-create.js`'s unknown-outcome reconciliation uses the channels list filtered by attempt id (never re-POSTs), and its retry only reuses the same attempt id when the entire spec key and names are unchanged, so a legitimate retry's identity matches the stored one and replays.

Confirm red-before/green-after evidence: `.local-data/cc-int-evidence/H1-red-on-c1a7c0f7.txt` (R2-R8 + R12 failing; R1, R9, R10, R11 passing as guards on the accepted tip) and `.local-data/cc-int-evidence/H1-green.txt` (all 12 cases pass on the H1 tip). The 326-case regression on the five pre-existing calculated-channel suites remains green (`H1-green-cc-suites.txt`). The broader targeted calculated-channel/preview/creation/line-to-line/per-unit/rms-eligibility selection runs 2,614 passed / 1 skipped / 0 failed (`H1-green-broad.txt`).

### M1/L1/L2 documentation corrections — priority 2

- M1: `docs/project-memory/CURRENT_STATE.md` 2G section updated: the stale `[OPEN]` clause claiming the 54 findings exist in the final tree is retracted; final-tree clearance and historical clearance are distinct; the H1 corrections branch, the accepted tip and the immutable tag are named; the fingerprint equivalence is stated functionally after excluding the two sanitised non-executable text fields, not as raw-byte identity.
- L1: `docs/project-memory/CALCULATED_CHANNELS_2G_HISTORICAL_SANITISATION_PROPOSAL_2026-12-27.md` Option D is WITHDRAWN. The proposal references the publication candidate by branch, not by a tree hash.
- L2: `docs/project-memory/HANDOFF.md` 2G handoff and the "next, in order" sequence updated; the "STOP for final integrated owner acceptance" statement is replaced by "STOP for owner review of the H1 corrections and for the independent Codex re-review".
- Additive update note in the integration record §9 item 1 that distinguishes the pre-sanitisation historical state from the post-sanitisation final-tree clearance. The original paragraph is preserved as historical context.

Review scope and priorities for the H1 corrections, highest risk first:

A. **H1 identity binding:** examine `_generic_request_identity` and `_line_to_line_request_identity` for canonicalisation correctness (ordered inputs matter; `parameters` None vs `{}`; `2` vs `2.0`; sorted de-duplicated acknowledgements; Line-to-Line names as supplied, defaults never resolved per DEC-118; `draft`/`depth` excluded so a later `request_generation` does not become a 409). Confirm the fallback branch for historical pre-H1 channels (no stored identity) applies only to channels not created by this version. Confirm nothing weakens the duplicate-name 400 path.

B. **Concurrency:** confirm the `_workspace_lock` is `RLock` and the replay helpers acquire it before the identity check; a stored attempt is seen by every subsequent request before create; a lost-response retry never re-runs preflight.

C. **Documentation corrections** (M1/L1/L2): verify the specific edits above, their exact locations and that they preserve prior qualifications. The historical 54-finding paragraph remains as historical context; only a dated update note follows.

For reference, the ORIGINAL integration-review scope follows (documented for completeness; your prior findings apply if re-checked, but the authorisation is strictly for the H1 and documentation corrections above):

1. **D3-S1 timing-capability integration.** The DEV-line gate for RMS and ROCOF (refuse a recording with no physical time scale) was moved from inline code in `create_calculated_channel` to the shared ordered `VALIDATION_CHECKS` as the new check `timing_capability`. Verify (a) it sits at the exact original position (after `resolve_inputs`, before `alignment_screen`); (b) it uses the same resolver and operations (`require_operation`, `tcap.OP_RMS`, `tcap.OP_FREQUENCY_ROCOF`); (c) sample-wise operations and seconds recordings remain un-gated; (d) the preflight turns its `TimingCapabilityRefusedError` into a blocker with no acknowledgement; (e) the new backend test `backend/tests/test_calculated_timing_capability_validation_authority.py` pins (a)-(d) across preflight, Preview and Create.

2. **Production glue fix `f29cbd89`.** 2G's `calculated-channels-editor-navigator.js` originally read `wwTable.availableSources`, the legacy Table View source list that the DEV line's LTR-2 deleted. Replaced by `ww.workspaceRecordings`, set at the one choke point every upload, removal and workspace reset passes through (`wwRenderWorkspaceRecordings`, exactly where the retired `wwTableSyncSourceOptions(sources)` received the list). Verify (a) every path that changes the workspace's recordings passes through that function; (b) the field is never read before it is populated; (c) the navigator's behaviour is unchanged when the function has yet to run on page load.

3. **Merge of `frontend/index.html`** (seven hunks, inventory in the integration record section 4). Confirm the resolution for each hunk, in particular the dropped page-entry re-render of the retired calculated-channels page and the script-tag order.

4. **Shared validation, Preview and Create contracts.** Verify that `preview_calculated_channel` and `create_reviewed_calculated_channel` run the same `VALIDATION_CHECKS` (same instance of `CalculationValidation`) as `create_calculated_channel`'s loop, and that the preflight finding stream agrees with Create's refusal path at every check.

5. **Creation lifecycle and idempotency protections.** `creation_attempt_id` normalisation and replay; `409 creation_attempt_conflict`; concurrent same-attempt requests converge; atomic Line-to-Line All Three replayed as a whole; `CalculatedChannelRegistry.add_unique` / `add_batch_unique` cover every reachable creation route.

6. **Legacy builder retirement and compatibility boundaries.** 2G deleted `calculated-channels-shell.js` and about 2,800 lines of `index.html`. Verify that `?ccEditor=foundation` is accepted and ignored; that no page path on the DEV line calls a removed function; that the IC03 "before" replay shim (test only, commit `c5adadf3`) supplies ONLY the one read the historical modules make (`wwTable.availableSources`) and nothing else.

7. **Test-only integration corrections.** `1773149d`, `50e60ef1`, `c5adadf3`, `b796a714`, `d1dcf9ea`, `90aa3f36`, `eae7ebc5`: each commit message justifies the change. Confirm no change goes beyond the stated scope and that no production assertion was weakened. In particular, the ownership-based catalogue-subscription assertion in `support/editor_resource_probe.js` (replacing a page-wide absolute pin of 11 with per-module ownership and lifecycle guarantees) should be reviewed for strictness equivalence.

8. **Confidentiality sanitisation `b6106951`.** Review the 25 modified files (23 docs, `frontend/index.html`, `frontend/assets/icons/manifest.json`). Confirm each edit removes a scanner finding without changing engineering meaning, test validity or public technical terminology. The production edits are a comment in `index.html` (describing an inline SVG placeholder) and a `note` field in `manifest.json` (icon source metadata). No class, id, API key, SVG shape or consumer path changed. Confirm the historical findings (54 in the range `b978a93b..b6106951`) are correctly deferred to the `CALCULATED_CHANNELS_2G_HISTORICAL_SANITISATION_PROPOSAL_2026-12-27.md` for owner approval, and that the remaining `manifest.json` filename finding (`.json` is a public tool extension matched as a short deny-list substring) is correctly flagged for owner review.

9. **UI/UX acceptance history.** Review `docs/project-memory/CALCULATED_CHANNELS_UI_LAYER1_REFINEMENT_2026-12-19.md`, `..._LAYER1_GUIDED_CONFIGURATION_2026-12-19.md`, `..._FINAL_COSMETIC_2026-12-19.md`, `..._2G_ACTIVATION_HARDENING_2026-12-19.md`: confirm the owner's 2026-12-19 UAT ("Layer 1 and Layer 2 UI/UX owner UAT PASSED; the UI/UX is frozen") and the owner's 2026-12-27 integrated UAT acceptance are both reflected in the record and the tag annotation of `calculated-channels-2g-owner-accepted-integrated-20261227`.

10. **Verification results and outstanding qualifications.** From `.local-data/cc-int-evidence/` (not in Git), reconcile the status files against the integration record's section 7:
    - Backend + static: 21,037 collected = 20,529 passed + 508 skipped + 0 failed.
    - NF + IC01 (28 tests): 28/28.
    - Ordinary browser (2,793): 2,683 passed + 88 skipped + 22 failed; the 22 are classified in `FINAL-failure-log.md` (2 fixed integration effects on DEV-owned expectations, 6 pre-existing on DEV b978a93b [D3-UAT-001], 6 environment [older specs that require the canonical origins 8000/8101], 8 unresolved-intermittent).
    - D3-S3 gated (35): 34 passed + 1 skipped by design; cross-browser 68 passed + 2 skipped.
    - Focused Firefox/WebKit (7 spec families, 2 engines): 182/182.
    - Performance: 10 passed + 16 skipped by their own conditions (owner data, `TABLE_S4_PERF`, S5c bench fixtures).
    - Re-runs on the final SHA for the 33 browser-tree readers (979 passed) and 34 doc readers (1,737 passed).
    Confirm each stage's SHA matches the committed artefact and the exit code is 0 (the two chunks whose exit=1 are explained by the 22 failures above).

11. **Docker packaging and pending Linux CI verification.** Confirm the Linux CI / Docker/Compose procedure in the integration record (section 10) and in `.github/workflows/ci.yml` is a correct recipe to run on a Linux host at push time, and that no claim of local Docker verification has been made (there is no container runtime on the owner's machine).

12. **Known integration considerations involving D3-UAT-001 and the sidebar redesign.** The D3-UAT-001 branch (`fix/d3-uat-001-prep-entry-20261219`) and the sidebar redesign are independent and not integrated here. The D3 agent reported a trial-merge result (one conflict at the end of `DECISIONS.md`); not independently verified. Confirm the integration record flags future-overlap paths (`openDataPreparationWorkspace`, Recording Details rendering, `refreshAllSourceViews`) accurately.

Recommended independent review scope: everything above as a single reviewer pass. On any finding, do NOT edit the code. Report with file:line references, the applicable decision, and a classification of severity. The owner will decide; nothing here is authorised to push or merge.

Output: a reviewer's note at `docs/project-memory/CALCULATED_CHANNELS_2G_INTEGRATION_CODEX_REVIEW_2026-12-XX.md` with one section per numbered item and a final "ready for publication / corrections required / further owner decision" verdict.

# Independent review package — Calculated Channels Slice 2G integrated onto the DEV line (D3 gate)

For the independent (Codex) reviewer. Companion to [CALCULATED_CHANNELS_2G_INTEGRATION_2026-12-19.md](CALCULATED_CHANNELS_2G_INTEGRATION_2026-12-19.md), which holds the evidence.

## 1. What to review

| Item | Value |
|---|---|
| Branch / worktree | Reviewed integration branch `integration/calculated-channels-2g-on-d3-gate-20261219`, `.local-data/cc-2g-integration`. The H1 corrections (independent review 2026-12-27) live on the additive branch `fix/cc-h1-creation-attempt-identity-20261227`, which starts from the owner-accepted tip `c1a7c0f7` and is the target of the FOCUSED independent re-review of H1 + the documentation corrections |
| Review range (original integration review) | `b978a93b..eae7ebc5` (code and tests); the earlier independent review ran against the owner-accepted tip `c1a7c0f7` which is `eae7ebc5` + documentation-only commits |
| Re-review range (H1 corrections) | `c1a7c0f7..fix/cc-h1-creation-attempt-identity-20261227` — one `fix(…)` commit (H1 production + regression suite) and one `test(…)` commit (two static-source guards updated for H1) |
| Pinned base (never changed) | `b978a93b1078973d7bbb33d27bcf9a97baf8249e` = `origin/uat/dev-d3-gate-20261219` |
| Accepted 2G source inside the range | `16702961` (closure `6aef3998`, tag `calculated-channels-2g-accepted-local-20261219`); its own history was reviewed and owner-accepted before the merge, so the review target is the **integration**: the merge resolution and the seven commits after it |
| Owner-accepted integrated tip | `c1a7c0f7a425cfac08e0052b9a4839b8e08bf9ee` (local annotated tag `calculated-channels-2g-owner-accepted-integrated-20261227`, IMMUTABLE; the H1 corrections do NOT move it) |
| Verified code candidate (pre-sanitisation) | `eae7ebc5fd39ba6f747933972718d0b32171feff`, tree `57ae37f023b476d64cfb940041c06c4b6bf4cebe` |

The integration-authored changes are small; the whole 2G side of the merge was already reviewed. View only the integration's own work with:
- the merge's resolved hunks: `git show --cc 2a25a6f9 -- backend/app/services/calculated_channel_service.py backend/app/services/errors.py frontend/index.html`
- the commits after the merge: `git log --oneline 2a25a6f9..eae7ebc5` and `git diff 2a25a6f9 eae7ebc5`.

## 2. Review focus, highest risk first

1. **`timing_capability` in `calculated_channel_service.py`.** The DEV line's D3-S1 gate (RMS and ROCOF refuse a recording whose coordinates have no physical time scale) sat inline in the old `create_calculated_channel`; 2G moved Create into ordered `VALIDATION_CHECKS` shared by preflight, Preview and Create. Question: is the new check at exactly the original position (after `resolve_inputs`, before `alignment_screen`), does it use the same resolver (`require_operation`, `tcap.OP_RMS` / `tcap.OP_FREQUENCY_ROCOF`), does it leave sample-wise operations and seconds recordings alone, and does the preflight turn its `TimingCapabilityRefusedError` into a blocker with no acknowledgement? Pinned by `backend/tests/test_calculated_timing_capability_validation_authority.py` and `test_d3_s1_timing_capability.py`.
2. **`ww.workspaceRecordings` (commit `f29cbd89`).** `calculated-channels-editor-navigator.js` used the legacy Table View's `wwTable.availableSources`, deleted by LTR-2. Replaced by one field set in `wwRenderWorkspaceRecordings` (where the retired sync call received the list). Question: is there any path that changes the workspace's recordings without passing that function (it was the only feeder of the old list)?
3. **`frontend/index.html` merge hunks** (7): in particular the dropped page-entry re-render of the retired calculated-channels page, and the script order (Calculated Channels scripts, then Table scripts; `table-workspace.js` last).
4. **`errors.py`**: both blocks kept; a duplicate Table S4 error block already on the DEV line was left untouched.
5. **Test changes** (all test-only, each justified in its commit message): the shared-authority backend test; the D3-S3 restriction spec migrated to the redesigned editor (reads the findings list; ROCOF uses a Frequency channel); `channel-presentation-propagation.spec.js` (two tests kept, creating channels through the API); the IC03 "before" replay shim (`wwTable` read only); the three 400 px stacked-card expectations (owner rule, final-cosmetic record item 2); the subscriber-ownership assertion in `support/editor_resource_probe.js` (test support only, no production instrumentation); the release-gate-aware sidebar assertion in `compliance.spec.js`; the Table page asset-loading spec and two static guards that now read the wildcard `COPY` rule.
6. **Documents**: DEC-221..226 then DEC-227; `HANDOFF.md` keeps the DEV line's stored CRLF form.

## 3. Reproducing the evidence

Backend and static: `cd backend && python -m pytest tests -p no:cacheprovider` (21,037 collected; expect 20,529 passed, 508 skipped). Browser: Playwright from `browser-tests/` with a fresh private evidence run (`support/evidence_paths.js`); the NF/IC01 group and six older specs need the canonical origins 127.0.0.1:8000/8101 and a default-OFF IC-01 runtime (`support/ic01_runtime.py start --backend-port 31544 --frontend-port 31545`); the D3-S3 specs run with `--config playwright.d3s3.config.js`; cross-browser with `playwright.s5c-browsers.config.js --project=firefox --project=webkit`. Per-stage status files with the exact commands, SHA, ports and exit codes: `.local-data/cc-int-evidence/` (not part of Git).

## 4. Known limitations the review should not re-discover

Eight unresolved-intermittent browser cases (each passes in isolation); six pre-existing DEV failures (Data Preparation entry point, D3-UAT-001, not integrated); 16 performance cases not exercised; Docker not run on this machine (procedure in the record, section 10); the confidentiality scan reports 54 findings that block publication until sanitised.

## 5. Out of scope

D3-UAT-001, D3-S4, Event Reconstruction enhancements, the sidebar redesign, any new engineering policy, algorithm or default.

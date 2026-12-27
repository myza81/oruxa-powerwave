# Calculated Channels Slice 2G — controlled local integration onto the DEV line (D3 gate)

Dates: integration 2026-12-19 to 2026-12-26. Branch `integration/calculated-channels-2g-on-d3-gate-20261219`, worktree `.local-data/cc-2g-integration`.
**Status: integrated and verified LOCALLY; STOP for final integrated owner acceptance. Nothing is pushed, merged to `main` or deployed.**

## 1. Authority, scope and boundaries

[DECISION] Owner (2026-12-19): final local owner UAT of Slice 2G passed; controlled, isolated, local integration onto the pinned DEV line authorised, with no new UI, engineering policy, algorithm or default.
[DECISION] Owner (2026-12-26): focused failure triage accepted; the subscriber-ownership assertion and the release-gate-aware Table sidebar assertion approved; full verification cycle authorised on a frozen candidate.
Not authorised and not done: push, merge to `main`, DEV/PROD deployment, D3-UAT-001 integration, D3-S4, Event Reconstruction enhancement, any unrelated change. The pinned DEV target `b978a93b` was never changed.

## 2. Identities

| Item | Value |
|---|---|
| Accepted 2G source | `16702961` (tree `20c3ec55dd16`) |
| 2G closure commit (docs only), local annotated tag `calculated-channels-2g-accepted-local-20261219` | `6aef3998` |
| Pinned integration target | `origin/uat/dev-d3-gate-20261219` = `b978a93b1078973d7bbb33d27bcf9a97baf8249e` (verified unchanged at the start and throughout) |
| Merge commit | `2a25a6f9` |
| Candidate under comprehensive verification | `90aa3f362b2a523bb4331601786073d90bf255ed` (tree `aa8199e3da0da2a791d8949b3abc0d7c188e4fb1`) |
| Final candidate (one further test-only commit) | `eae7ebc5fd39ba6f747933972718d0b32171feff` (tree `57ae37f023b476d64cfb940041c06c4b6bf4cebe`); documentation-only commits follow it |
| Independent review range | `b978a93b..eae7ebc5` for code and tests (the documentation-only commits after it add only files under `docs/project-memory/`); the 2G-side history inside it was reviewed and accepted before the merge |

## 3. Integration commits after the accepted source

| Commit | Purpose |
|---|---|
| `2a25a6f9` | Merge of the closure tag into the pinned target: 8 conflicted entries resolved hunk by hunk (section 4) |
| `f29cbd89` | **Production glue fix**: `calculated-channels-editor-navigator.js` read `wwTable.availableSources`, the legacy Table View's source list that the DEV line's LTR-2 deleted (textually clean, functionally broken: "wwTable is not defined", the catalogue never finished loading). The recordings the workspace lists are now `ww.workspaceRecordings`, set at the one choke point every upload, removal and reset passes through (`wwRenderWorkspaceRecordings`, exactly where the retired `wwTableSyncSourceOptions(sources)` used to receive the list) |
| `1773149d` | Two DEV-line static guards agree with the integrated tree (a comment reworded so it does not contain the retired Table View identifier the LTR-2 guards forbid; the guard's COPY parser understands the wildcard rule) |
| `d1dcf9ea`, `50e60ef1`, `c5adadf3`, `b796a714`, `90aa3f36`, ``eae7ebc5`` | Test-only migrations and corrections (section 8) |

## 4. Merge conflict-resolution inventory (13 overlapping files, 8 conflicted entries)

| File | Resolution | Reasoning |
|---|---|---|
| `backend/app/services/calculated_channel_service.py` (2 hunks) | Hunk 1: DEV's `calibration_provenance` (shared with Table S8) kept beside 2G's `_lineage_source_ids`; DEV's stale copy of the old `create_calculated_channel` signature dropped. Hunk 2: 2G's `c_alignment_screen` kept; **DEV's inline D3-S1 gate re-expressed as the validation check `timing_capability`** | 2G moved Create into the shared ordered `VALIDATION_CHECKS`; the D3-S1 refusal of RMS and ROCOF on a recording with no physical time scale now runs in preflight, Preview and Create alike, at its original position (right after the inputs resolve, before the timebase checks), with the same code, wording and no override |
| `backend/app/services/errors.py` | both sides kept (DEV's Table/D3 error classes, then 2G's creation errors) | additive. A pre-existing duplicate block of the Table S4 error classes on the DEV line was left untouched (outside scope) |
| `backend/tests/test_nf3b_frequency_call_path_guard.py` | both allow-list entries kept | the guard passed without recounting; every delta traced to one side |
| `frontend/index.html` (7 hunks) | stylesheet links: both (DEV `table-page.css` + 2G editor sheets). Page-entry hook: DEV's Table call kept, the retired legacy calculated-channels re-render dropped. Source-list change: neither side's removed neighbour kept. RMS/ROCOF legacy-builder hunks: 2G's deletion (DEV's D3-S3 "no time scale" wording lived inside the retired builder and is carried by the shared check). Script tags: Calculated Channels scripts then DEV's Table scripts (`table-workspace.js` stays last) | disjoint regions; every function the DEV side edited inside a deleted region was checked against the redesigned path |
| `browser-tests/channel-presentation-propagation.spec.js` (modify/delete) | the two still-relevant tests kept (Oscillation selector aliases; canonical-name provenance including DEV's Table-page assertion) with channel creation through the API; the two legacy-builder picker tests retired | their behaviour is covered by the redesigned editor's own specs |
| `docs/project-memory/DECISIONS.md` | both blocks (DEC-221..226 then DEC-227) | no number collision |
| `docs/project-memory/CURRENT_STATE.md` | both sections, 2G first | |
| `docs/project-memory/HANDOFF.md` | the DEV line's file (its stored CRLF form kept: an anomaly of the DEV line, left as is) with the 2G block inserted ahead of its first section | whole-file conflict caused only by the line-ending form |
| `frontend/Dockerfile`, `calculated_channels.py`, `calculated_channel_registry.py`, 3 specs | merged automatically | the DEV Dockerfile already enumerates every `table-*` asset; the 2G wildcard rule for `calculated-channels-*` merges beside it |

## 5. Changed-file inventory against the pinned target (234 files at the first candidate)

Production 49 (37 added, 12 modified): the Calculated Channels editor scripts and stylesheets, `calculated-channels-saved-actions.js`, the preflight / preview / creation schemas and services, the registry, `errors.py`, `calculated_channels.py`, `line_to_line_voltage_service.py`, `frontend/index.html`, `frontend/Dockerfile`. Tests: 101 added, 37 modified, 14 deleted (the legacy-builder specs). Docs: 33. Full list: `.local-data/cc-int-evidence/changed-vs-dev-target.txt`; per-file hashes of the candidate against `main`: `integrated-candidate-manifest-f29cbd89.json`.

## 6. Engineering compatibility assessment

- **D3 timing.** The shared check `timing_capability` is exercised by `test_calculated_timing_capability_validation_authority.py` (preflight, Preview, Create-reviewed, direct Create, lineage through a calculated channel, seconds recordings unchanged, sample-wise arithmetic not gated, check precedence). The D3-S3 gated browser regression (34 of 35 passed, 1 skipped by design) covers native index ingestion, Row order, degenerate extents, mixed recordings and the editor refusing RMS and ROCOF in plain words. ROCOF wording is now the resolver's ("Rate of change of frequency needs a time scale, which this recording doesn't have."); the legacy builder said "ROCOF needs...".
- **Calculated Channels (all 14 operations, guided configuration, normal-URL activation, legacy retirement, canonical input assignment, acknowledgement authority and provenance, preview/create equivalence, idempotent and atomic creation, unknown-outcome recovery, saved-channel management, role-pointer interactions, ENG/PU, nominal-frequency and calibration authorities):** unchanged by the integration and covered by the unmodified 2G specs, which pass on the integrated tree (sections 7 and 8).
- **Table / DEV line.** Table page, release gate, S1-S9, LTR, floating cards: DEV specs pass on the integrated tree except the cases classified in section 8. The catalogue subscribers are 17 = 9 editor modules + 5 Table modules + 3 page-level (measured: DEV 9, accepted 2G 11, integrated 17; no duplicates, constant over repeated navigation, 1.6 ms for all 17 per event).
- **No new engineering policy, algorithm or default.** One user-visible wording difference: the ROCOF no-time-scale sentence above.

## 7. Verification results (candidate `90aa3f36`; exact commands and statuses in `.local-data/cc-int-evidence/V-*.status`, `FINAL-*.status`)

Candidate `90aa3f36` for the backend run and the browser stages up to the ordinary chunks; the one later commit `eae7ebc5` changed a single browser spec (`table-page-shell.spec.js`), so the earlier evidence stays applicable; the stages that ran after it (Firefox/WebKit, D3-S3 on both engines) and the re-run of the 33 backend files that read the browser-test tree ran on `eae7ebc5` itself. Every stage has a status file (SHA, dirty flag, ports, workers, command, exit code, reporter summary) in `.local-data/cc-int-evidence/`.

| Stage | Command / runtime | Result | Duration |
|---|---|---|---|
| Full backend + static (`backend/tests`) | `python -m pytest tests`, Python 3.12.10 | **21,037 collected: 20,529 passed, 508 skipped, 0 failed**, exit 0 | 34 min 13 s |
| 33 backend files that read the browser-test tree, re-run on `eae7ebc5` | `pytest <those files>` | **979 tests, 0 failed, 0 skipped**, exit 0 (9 min 22 s) | |
| 34 backend files that read the project-memory documents, re-run on the documentation head `b8770fdc` | `pytest <those files>` | **1,737 tests, 0 failed, 0 skipped**, exit 0 (about 3.6 min); a first attempt with mistaken paths ran no test and is not counted | |
| NF + IC01 (28 tests, 5 files) | canonical origins 8000/8101, default-OFF IC-01 runtime 31544/31545, 1 worker | **28 passed, 0 failed** | 1.8 min |
| Ordinary browser chunks (2,793 tests, 252 files, 6 parts) | private ports 8230/8132, 2 workers, evidence authority | **2,683 passed, 88 skipped, 22 failed** (accounted for below) | 97 min in total (9.2, 10.3, 18.7, 13.6, 18.1, 27.1) |
| Performance (26 tests, 16 files) | private ports, 1 worker | **10 passed, 16 skipped by their own conditions, 0 failed** (all seven Calculated Channels performance families and Table S5b/S7 ran; 9 owner-data tests skip because the private reference recordings are absent, 1 needs `TABLE_S4_PERF=1`, 6 need the S5c bench server and fixtures: **not exercised**) | 3.9 min |
| D3-S3 gated regression (35 tests, chromium) | `playwright.d3s3.config.js`, 1 worker | **34 passed, 1 skipped by design (gate-closed case), 0 failed** | 2.5 min |
| Focused Firefox + WebKit (7 spec families: 2G hardening, final cosmetic, create lifecycle, Layer 1 views, Table S5b core, Table page shell, compliance) | `playwright.s5c-browsers.config.js --project=firefox --project=webkit`, 1 worker | **182 passed, 0 failed** | 21.7 min |
| D3-S3 gated on Firefox + WebKit | `PW_BROWSERS=firefox,webkit` | **68 passed, 2 skipped by design, 0 failed** | 8.9 min |

Accounting: the browser inventory is 2,847 tests in 273 files = ordinary 2,793 + NF/IC01 28 + performance 26, asserted to partition exactly (`CHUNKS.json`); the D3-S3 config adds its own 35 (chromium) and 70 (two engines); the cross-browser family subset is 7 files x 2 engines. No chunk was restarted or double-counted; failures were reproduced in isolation (one worker) before any classification.

## 8. Failure reconciliation

The 22 failures of the ordinary chunks, plus the earlier triage of the original 26 failures of the interrupted run (`TRIAGE-RECONCILIATION-26-failures.md`, corrected: 11 environment, 2 harness, 6 stale-expectation, 1 subscriber expectation, 1 DEV-stale, 2 not reproduced, 3 suspended-machine artefacts):

| Class | Cases | Evidence |
|---|---|---|
| Integration effect on DEV-owned expectations, fixed (test-only, `eae7ebc5`) | 2: `table-page-shell` 576, 607 | the page also loads the Calculated Channels editor assets; the spec's COPY emulation did not read the wildcard rule; both pass |
| Pre-existing on DEV `b978a93b`, confirmed | 6: `data-issues-estimate-fill` x2, `data-issues-panel` x2, `data-preparation-sticky-header`, `sampling-rate-format` | identical locator signature on the integrated tree and on `b978a93b` (the CSV preparation row is never listed in Recording Details): consistent with the documented D3-UAT-001 entry-point defect, whose correction is another agent's scope (not integrated) |
| Environment, confirmed | 6: `rms_waveform_toggle` (429, 477 x5) | these older specs need the canonical origins; on 8000/8101 the integrated tree passes 23/23 (the baseline 22/23) |
| Unresolved-intermittent | 8: `annotation-delete-cleanup:213` (setup race), `calculated-channels-waveform-visual:14`, `d5a_ui_002_group_details:350`, `pu-voltage-base-side-retirement:92`, `recording_timestamp_badge_modal:52`, `sequence_components_analysis:1018`, `table-s4-lifecycle:331`, `waveform-legend-visibility:87` | each passes in isolation (and, where it exists there, on `b978a93b`); all failed under 2-worker load, several inside a load window reported by the other session. The two cases of the interrupted run that were not reproduced (`compliance_workspace:376`, `current-common-base:107`) did not recur in the final cycle |
| Total | 22 | |

Durable log with times, load context and every isolated reproduction: `FINAL-failure-log.md`, `FINAL-load-windows.txt`.

## 9. Qualifications and open items

1. **Publication blocker (not a verification failure): the confidentiality scan reports 54 findings** (verified deny-list, `--baseline b978a93b`, range `b978a93b..HEAD`, 71 commits): 40 drive-absolute paths, 2 Windows user-profile paths, 1 unix-home path, 8 hits of one deny-list term and 3 of another, in the 2G-era project-memory documents, one line of `frontend/index.html`, one line of the icon manifest and one commit message. The same 54 exist in the final tree (a scan of an unreferenced squash gives the identical result), so they are not history-only. Nothing was printed or changed. **No push is possible until the owner authorises a sanitisation step and the scan returns clean.** The scan counts only; it never prints a term.

   *Update (2026-12-27):* the owner-authorised final-tree sanitisation commit `b6106951` cleared the final-tree exposures (the paragraph above describes the pre-sanitisation state). A fresh `--baseline b978a93b` scan on the owner-accepted tip `c1a7c0f7`, and on the H1-corrected tip of `fix/cc-h1-creation-attempt-identity-20261227`, both return 0 findings. The 54 findings remain only in the intermediate commits of the range; a squash-at-publication-time remediation is proposed separately in `CALCULATED_CHANNELS_2G_HISTORICAL_SANITISATION_PROPOSAL_2026-12-27.md` and awaits owner approval before execution. The accepted branch and its tag are never rewritten. No push authorisation is granted by this update.
2. **Docker/Compose was not run** (no container runtime). Section 10 is the procedure; the packaged-runtime emulation is not equivalent to a build.
3. **8 unresolved-intermittent cases** (section 8). They must not recur in any later controlled cycle; if one does, preserve the evidence and investigate before release acceptance. The 2-worker setting on this loaded development machine is the common factor.
4. **6 pre-existing DEV failures** (Data Preparation entry point) remain until the D3-UAT-001 correction is integrated.
5. **16 performance cases not exercised** (owner data, an opt-in variable, the S5c bench server).
6. The browser regression ran against private-port copies of the frontend (config rewritten to the private backend), except the groups that require the canonical origins, which ran there. Six older specs fail on private ports and pass on the canonical ones.
7. The other session's report that a trial merge of D3-UAT-001 has one conflict (`DECISIONS.md`) is informational only and was not verified here. Likely future overlap for integration planning: `openDataPreparationWorkspace`, the Recording Details list rendering of preparation sources and `refreshAllSourceViews` in `frontend/index.html`; no conflict is claimed.
8. `HANDOFF.md` is stored with CRLF on the DEV line (all other documents are LF); kept as found.
9. One user-visible wording difference: the ROCOF no-time-scale sentence (section 6).

## 10. Linux CI and Docker/Compose verification procedure (not run: no container runtime on this machine)

**Environment limitation, stated plainly:** this Windows machine has no Docker, Podman or nerdctl and no WSL distribution. No image was built here, and the packaged-runtime emulation and the static packaging guard (`test_frontend_packaging.py`, plus the corrected `test_frontend_table_page_shell.py`) are **not** equivalent to a real build. Release readiness therefore carries this qualification until the procedure below passes.

Run on a Linux host or CI runner with Docker Compose v2, from a checkout of the final candidate, with **separate authorisation** to push or to use a runner:
1. Static: `cd backend && pip install -r requirements-dev.txt && pytest -q` (Python 3.12, as `backend/Dockerfile`).
2. Compose shape (as `.github/workflows/ci.yml`): `TARGET=dev docker compose -p powerwave-dev -f compose.yaml -f compose.dev.yaml config --quiet`, and the PROD overlay with the placeholder variables the workflow supplies.
3. **Images** (CI does not build them; the deploy workflows do): `TARGET=dev docker compose -p powerwave-dev -f compose.yaml -f compose.dev.yaml build`, then check the frontend image contents: every file `index.html` references must be present, for example `docker run --rm --entrypoint sh powerwave-frontend:dev-<tag> -c 'ls /usr/share/nginx/html | grep -c "^calculated-channels-"'` (expect the 31 Calculated Channels scripts and stylesheets) and every `table-*` file.
4. Start the DEV project (`docker compose ... up -d`), then verify with HTTP: `/health` of the backend, `config.js`, `index.html`, every script and stylesheet `index.html` loads returns 200 (no 404), and the ordinary URL opens the redesigned editor with no `?ccEditor` parameter.
5. Functional smoke through the running containers: upload a synthetic recording, run Preview, Create and Add to Waveform for one operation, confirm the saved channel and its creation-attempt identity; confirm RMS on a recording with no time scale is refused in the editor.
6. Tear down (`docker compose ... down -v`) and record image digests, the commit SHA and the outputs.
7. Do not deploy to DEV or PROD from this procedure; deployment needs its own authorisation (DEC-036: DEV deploys automatically only from `main`; PROD is always manual).

## 11. Recommended DEV integration and deployment procedure (not authorised; for owner decision)

1. Resolve the publication blocker first (section 9, confidentiality): sanitise the findings (local drive and user paths in the 2G-era documents, the deny-list hits in two production files), rescan with `--baseline b978a93b` until clean.
2. Obtain independent (Codex) review of `b978a93b..eae7ebc5`.
3. On owner authorisation: push the integration branch as a UAT branch (for example `uat/dev-cc2g-<date>`), run the Linux CI procedure above, deploy to DEV through the manual `workflow_dispatch` (target=dev) using the pinned image, run the DEV smoke and the owner UAT. Rollback is a dispatch of the previous DEV line (`b978a93b`).
4. Only after DEV UAT passes: merge to `main` under separate authorisation. D3-UAT-001 is an independent branch and is integrated afterwards (its trial merge against this branch was reported by its owner as one conflict at the end of `DECISIONS.md`; **not independently verified here**); its Data Preparation entry-point correction will also turn the five Data Preparation specs and `sampling-rate-format` green.

## 12. Concurrent-work protection

Only this worktree, `cc-2g-verify-16702961`, `cc-dev-baseline` (pinned `b978a93b`, read-only comparison) and `cc-merge-rehearsal` (throwaway) were mine. The D3-UAT-001 worktree, the sidebar worktree and every other session's processes were never modified or stopped; canonical ports 8000/8101 were used only inside windows agreed with the other session and released and announced each time. Before/after snapshot: `protection-before.txt`.

## 13. Deferred observations (unchanged, not in scope)

Duplicate saved-waveform read with "Add to Waveform"; repeated timestamp labels on short-duration recordings; hover precision against the main viewport.

## 14. Governance compliance statement

Documents consulted: the 2G activation/hardening record, final-cosmetic record, DEC-218 governance, DEC-221 Amendment 45 (Table release gate), DEC-222 (publication confidentiality), DEC-225/226 (D3 timing, UI philosophy), DEC-227 (power-form eligibility), `PUBLICATION_CONFIDENTIALITY.md`. Established decisions preserved; no policy changed; no decision amended. Unresolved: the publication blocker, the unresolved-intermittent cases, the DEV-line pre-existing failures, the Docker qualification. Deviations from the authorised scope: none.

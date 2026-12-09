# Table Page Redesign — S5b final closure (2026-12-07 / 2026-12-08)

Status: **implemented and validated; awaiting owner acceptance.** Local only: nothing pushed, merged or deployed; DEV stays on `4db7cd911ac757580328986a7340e6c520cc1835`. S5c, publication and PROD are not authorised. Authority: [DEC-221 Amendment 13](DECISIONS.md#amendment-13-2026-12-07-s5b-final-closure--b-c1-through-b-c8-approved-s5b-remains-complete-with-conditions-until-they-are-closed). Parent records: [S5b acceptance](TABLE_PAGE_REDESIGN_S5B_ACCEPTANCE_2026-12-07.md), [S5b readiness and map](TABLE_PAGE_REDESIGN_S5B_2026-12-07.md), [S5b backend contract](TABLE_PAGE_REDESIGN_S5B_BACKEND_CONTRACT_2026-12-07.md). The accepted S5a-1 backend is not changed: `backend/app` is identical to `f0a7c99`.

Tags: `[CONFORMANT]` existing behaviour already followed the approved policy (production code preserved) · `[CORRECTED]` a confirmed deviation, corrected and verified · `[BLOCKED]` · `[UNVERIFIED]` · `[FACT]`.

## 1. Decision register `[DECISION]`

| # | Approved decision | Result |
|---|---|---|
| B-C1 | state continuity from authoritative group relationships before / after, never from upload history | `[CONFORMANT]` for scenarios 1–4, 8, 10; `[CORRECTED]` for 5–7, 9 (section 3) |
| B-C2 | backend group id, `sync:<groupId>` and workspace-local lineage separate; one-to-one continues, merge / split / redistribution / none retire; every observed transition judged | `[CORRECTED]`: classification from observed transitions (section 4) |
| B-C3 | timezone reformats only; compatible origin change keeps canonical state; a material timing correction resets the affected group; a token alone is not one | `[CONFORMANT]` for timezone / origin / canonical state / participants; `[CORRECTED]` for the detection of a correction (section 5) |
| B-C4 | previous result kept only while every validity condition holds | `[CONFORMANT]` (section 6) |
| B-C5 | Table-owned, workspace-local mode; nothing prepared while Table is hidden | mode lifecycle `[CONFORMANT]`; hidden-page behaviour `[CORRECTED]` (section 7) |
| B-C6 | genuine end-to-end V1–V5 | all closed; limits documented (section 8) |
| B-C7 | actual visual evidence VE-01 … VE-15 | captured and reviewed; 3 findings corrected (section 9) |
| B-C8 | sanitised replay candidate | delivered and verified (section 11) |

## 2. Existing implementation characterisation `[FACT]`

Inspected before any production change: `frontend/table-sync.js` (controllers, mode, generations, retained state), the workspace / selection / data / grid / time modules, the S5b specs and records. The characterisation specs (`table-s5b-closure-lineage`, `table-s5b-closure-timing`) state the approved policy against the real backend and were committed **before** the corrections (`8efc80f`); against the S5b code of `37c1392` exactly three behaviours deviated: origin removal changed the lineage (and, found while diagnosing it, a plain source removal reset every state), a merge followed by a split that restored the original shape resurrected state, and preparation ran while Table was hidden.

**"Page-local" clarified.** The earlier report's "page-local" meant *page-specific ownership* (the mode and its state belong to the Table module), not destruction when the page is left: the module-level state survives navigation to Waveform, Analysis and the others for the lifetime of the browser page (= the workspace session). A browser reload starts a new session with the mode OFF (no cross-session persistence was introduced; the Table selection is not persisted either).

## 3. B-C1 — merge versus coherent evolution

Authoritative group metadata only (`/synchronization/time-groups` and the per-recording group map); nothing is derived from timestamp overlap or the sidebar. Classification is from the snapshots **before and after** each observed change.

| # | Scenario | Result | Evidence |
|---|---|---|---|
| 1 | an existing inactive member becomes a participant | `[CONFORMANT]` lineage and filter kept | closure-lineage "scenarios 1 and 2" |
| 2 | a participant becomes inactive | `[CONFORMANT]` | same |
| 3 | a newly uploaded recording extends one group (the origin moves) | `[CONFORMANT]` | evolution "a new earlier recording joins…" |
| 4 | a newly uploaded recording bridges two groups | `[CONFORMANT]` merge: complete union | evolution "a merge…" |
| 5 | an existing recording moves between groups after a timing change | `[CORRECTED]` / verified | closure-timing "a genuine material timing correction…" (real time-reference assignment) |
| 6 | an existing singleton joins another group | `[CORRECTED]` / verified (many-to-one) | same |
| 7 | removing a recording contracts a group without splitting it | `[CORRECTED]` | closure-lineage "scenarios 7 and 9" |
| 8 | removing an inactive bridge splits a group | `[CONFORMANT]` split | evolution "…removing the bridge is a split" |
| 9 | the group id changes with no merge or split (the origin recording is removed) | `[CORRECTED]` lineage continues | closure-lineage "scenarios 7 and 9" |
| 10 | an unrelated group | `[CONFORMANT]` untouched | closure-lineage "scenario 10" |

## 4. B-C2 — lineage identity and lifecycle

Implemented as `wwTpSyncObserveGroups()` (`table-sync.js`): a lineage follows an authoritative group; on every observed change of the per-recording group map it is classified over **all** recordings (active and inactive members, singletons, groups with no table): the surviving members must go to **one** successor group (else a split) and that successor must contain no recording that came from another predecessor group (else a merge); a recording unknown to the previous observation is a new recording and is ignored. One-to-one continues (and follows the successor's id); merge, split, redistribution and "no surviving member" retire it; a new group starts a new lineage. A retired lineage is never resurrected by an identical later shape or id. The hook runs on every group-list refresh whatever the mode and page; if the first observation has not happened, retained state is dropped (conservative). Only lightweight lineage records (members, canonical filter, anchor) are kept — never grid stores or cached windows; a record is removed when its recordings are gone. Verified: closure-lineage "a merge followed by a split that restores the original shape is NOT a continuation" (both transitions happen while Synchronise is OFF and Table is hidden).

## 5. B-C3 — timing change

* `[CONFORMANT]` display-timezone change reformats headers, rows and the origin, with no new eligibility or range request and the same canonical interval (presentation "a display-timezone change…"); a compatible group-origin change keeps canonical interval and anchor and migrates the relative coordinates (evolution 1; the anchor moves from 1,200 ms to 2,200 ms after the new origin); participant and channel changes keep state (state spec).
* `[CORRECTED]` the **detection** of a material correction. S5b treated every `updated` catalogue event as one — but the application publishes it for every remaining recording after a *removal*. Now `wwTpSyncObserveTiming()` compares each recording's authoritative timing identity (`time_reference_revision`, effective start instant, time basis, timing reference, time-of-day reference) between observations; only a real change breaks the lineages of the groups it belongs to (their obsolete prepared data is dropped at once and, after preparation, they start from complete native coverage). An `updated` event with no change resets nothing (closure-timing).
* `[CONFORMANT]` an authoritative time-basis change resets incompatible state (kind mismatch at restoration, with a message) — verified with a **simulated** answer; a revision conflict (HTTP 409) recovers without resetting state; unaffected groups keep state and lineage; the mode is unchanged.

## 6. B-C4 — previous-result retention `[CONFORMANT]`

Existing `wwTpSyncCanKeepPrevious` (strict superset, no member lost) plus the invalidation paths already satisfied the policy; the characterisation added the rapid scenarios: A+B displayed, C added (previous kept, labelled), B removed before A+B+C completes → the previous result goes at once, the late answer is discarded and only A+C is committed; the same for a relevant source deletion, a workspace reset and a timing correction of another group (closure-timing "B-C4").

## 7. B-C5 — mode lifecycle

* `[CONFORMANT]` Table-owned, workspace-local; survives Waveform and Analysis, selection changes, an empty selection, uploads, removals, a refusal, a timezone change and a timing correction; OFF in a new session, after a reset and after Unsynchronise.
* `[CORRECTED]` while Table is hidden nothing is prepared: `wwTpSyncPump` does not start a preparation unless the page is visible, `wwTpOnPageEntered` → `wwTpSyncOnPageEntered()` reconciles and prepares what became pending; every authoritative change is still observed meanwhile. Verified: upload of an evolving recording while hidden → 0 requests; one preparation on return with the retained filter.

## 8. B-C6 — genuine end-to-end verification (V1–V5)

All through supported paths (no importer or backend change): the CSV preparation flow (upload, column roles, Time-Axis interpreter, convert) and the BEN importer, driven through their HTTP API.

| # | Verification | Result |
|---|---|---|
| V1 | actual Time-of-Day group | `[FACT]` CSV `time_of_day` interpreter: genuine `time_of_day` group; exact union (A at every ms, B at even ms: 250 rows); date-free origin and rows; approved note; Apply / Reset / Go to Time; anchor kept when a third recording joins; kept apart from an absolute group. Midnight: two recordings that cross it form one group with a chronological union (24 rows, the clock wraps); **a recording wholly after midnight is a separate group** (no cross-source day shifting — a property of the authoritative grouping, documented, not changed) |
| V2 | actual elapsed-only recording | `[FACT]` a BEN recording with an unverified clock: `elapsed` table, independent, never combined, no warning, no preparation, its own time controls work, the mode stays ON |
| V3 | actual non-finite values | `[FACT]` the CSV importer **accepts** `NaN`, `inf`, `-inf` and `0` and the Table renders `NaN`, `Inf`, `-Inf`, `0` from the backend's own states; it **refuses** empty, `N/A` and non-numeric cells at conversion (`conversion_not_ready`), so the wire state `invalid` ("N/A") cannot come from a native import — that state stays covered by the altered-response test and is **not** claimed as importer-to-browser coverage. A missing sample is a sample absent from the union (genuine). No owner disposition needed |
| V4 | actual inactive-bridge refusal | `[FACT]` a CSV bridge whose repeated stamps were spread by an interval gives a **genuine** Gate 1 refusal `timestamp_anchor_not_authoritative` / `reconstructed_timestamp_axis` naming the bridge; A and C stay independent, the authoritative membership is unchanged, another group still synchronises; a valid bridge yields exactly A ∪ C (4,002 rows, no row or column of the bridge) |
| V5 | actual resource-limit response | `[FACT]` an isolated test backend started with `TABLE_SYNC_MAX_ENTRY_MB=1` (a temporary, process-local setting; defaults and shared configuration untouched): assessment says `eligible` / `not_prepared` / `within_configured_limits: false`; full preparation is `422 table_sync_resource_limit`; the frontend classifies it as a resource limit, falls back, keeps the mode ON, and another group synchronises |

## 9. B-C7 — visual evidence and review

19 screenshots (VE-01 … VE-15, some in two or more views) captured by `table-s5b-closure-evidence.spec.js` (capture-only; skipped unless an evidence directory outside the repository is named) against the real local backend on commit `5151a2b`, Chromium, 1280×900 (VE-04: 1280×640; VE-15: 800×900). Binary screenshots and contact sheets are **not committed**; the manifest (id, scenario, tested commit, viewport, browser, fixture, genuine / simulated, associated spec, review result, discrepancy) is held with them and summarised here. Simulated: VE-11, VE-12 (a held preparation answer), VE-14a / b (a 422 / 503 answer; the real 422 is V5). Genuine: all others.

| ID | Scenario | Review |
|---|---|---|
| VE-01 | independent Table, OFF | PASS |
| VE-02 / 03 | one synchronised table; mixed with an independent one | PASS |
| VE-04a / b | three tables, outer scroll | PASS |
| VE-05 | wide table, horizontal scroll (frozen Timestamp) | PASS |
| VE-06 | duplicate channel names, recording disambiguation | PASS after correction F1 |
| VE-07 | missing samples, 0, NaN, Inf, -Inf (CSV importer) | PASS |
| VE-08a / b | applied filter; valid empty result | PASS |
| VE-09 | actual Time-of-Day group | PASS |
| VE-10 | actual elapsed-only recording | PASS |
| VE-11 | initial preparation | PASS (simulated hold) |
| VE-12 | previous result during a participant addition | PASS (simulated hold) |
| VE-13 | genuine refusal naming the recording | PASS after correction F2 |
| VE-14a / b | resource limit; temporary failure | PASS (F3 corrected) (simulated) |
| VE-15a / b | 800 px layout with the Sources drawer | PASS |

**Findings.** F1 `[category 1/3]` the disambiguating part of a column's recording label was truncated, so three columns of one substation looked identical — corrected (the clock when the recordings share a date, then the file name, wrapped to two lines). F2 `[category 3]` a refusal named the recording as "bridge.csv · No trigger time · bridge.csv" — corrected (the short disambiguated label). F3 `[category 3]` a disabled Retry gave no visible reason — corrected (the note says it becomes available when the server's wait is over). Not product defects: blue-tinted text in the lower table of a tall element screenshot is subpixel colour fringing from stitching. `[category 4, owner]` the "Previous result, updating…" label carried the same weight as other header metadata; the owner approved a stronger emphasis, implemented in the closure polish (section 12). No performance observation (category 5) affected function. The images were inspected for confidentiality: synthetic stations (STN_*, KTBR, CLOCK TEST), file names and workspace ids only.

## 10. Regression validation

**Tested identities.** Production code = commit `5151a2b` (frontend tree `2ddcc099de72`, `backend/app` tree `93758cbfc428`, which is identical to the accepted S5a-1 `f0a7c99`; backend tests tree `958351623402`; browser tests tree `8cd76cbbc895`). Documentation-only commits follow it and change none of these trees.

| Run | Result |
|---|---|
| **Full backend** (`5151a2b`) | **19,827 collected — 19,320 passed, 507 skipped, 0 failed, 0 errors, 28 warnings** (63 min). Compared by test id with the S5b completion run: **0 missing, 0 added, 0 changed**. Includes the S5a engineering and oracle suites, the O3 cache lifecycle, the shared profile-cache concurrency tests, the timestamp-authority and group tests, the importer provenance tests and every static inventory guard (the NF-3B guard, `test_user_facing_copy`, the Table static guards). Closure changed no backend test |
| **Full browser** (frozen frontend snapshot of `5151a2b`, specs and backend from the working tree) | **2,279 tests — 2,187 passed, 55 failed, 37 skipped** (wall-clock 9.9 h; several tests report multi-minute durations, consistent with host interruptions that were not confirmed). The 37 skips are the 24 baseline skips and the 13 capture-only visual-evidence tests |

**Per-test comparison with the registered baseline.** The 55 failures are the **53 registered baseline failures by identity** (NF recording-details 40, RMS Waveform toggle 7, data-issues 4, data-preparation sticky header 1, sampling-rate format 1) plus **two intermittents that are not in the baseline**: `three-phase-power` "manual voltage dropdowns group Voltage channels first" (reported duration 10.4 min) and `waveform-pane-drawer-clearance` "…beside Annotations in Custom". Neither involves the Table; both specs were re-run in isolation on the same snapshot and **passed in full (31 of 31)**, so they are recorded as intermittent failures whose causes are not established (section 12), not as regressions. **0 new regressions.** The full browser suite is **not** claimed green: the 53 registered failures remain.

All 21 new closure specs (lineage 6, timing 8, genuine backend 7), the 48 earlier S5b specs and all 206 existing Table specs (shell, S0 baseline, S2a / S2b, S3, S4 including UAT-001 / 002 / 003) passed in that run, as did the Waveform, time-reference and legacy Table specs outside the registered failures. Unverified / environment: none other. Specs that write evidence screenshots into the repository modified 22 tracked PNGs, restored with `git checkout`; the working tree is clean.

**Compatibility.** `backend/app` is byte-identical to the accepted S5a-1 backend (empty diff). The independent S3 / S4 transport is pinned by a static guard and unchanged; legacy Table and Waveform code paths are untouched (the Table page's `table-*.js`, `index.html`'s one guarded hook and the Dockerfile are the only changed frontend files since S5a-1). No performance experiment assigned to S5c was repeated.

## 11. B-C8 — sanitised replay candidate

**Method.** A separate candidate branch is created from the accepted S5a-1 commit `f0a7c99` (verified clean: it carries none of the flagged material; its documents already passed DEC-222). Every validated S5b commit is replayed oldest-first by applying it to the index **without committing**, redacting the flagged local-path material from the staged files, and only then committing with the original message and author — so no unsanitised content is ever committed to the candidate, no original S5b commit is an ancestor, and there are no merge commits. A commit that becomes empty after redaction (the original path-scrub commit) is dropped. The flagged material was a developer-local drive path in documentation (original commits `1b619fc` and `aec8af8`); it is not reproduced here. The original private development lineage is preserved untouched and must never be published or merged. The original-to-sanitised commit mapping is kept outside the repository (it cannot live inside the commits it maps) and is given in the completion report.

**Equivalence.** The candidate's final tree is compared with the final validated original tree: identical production, frontend, backend-application, build / Docker, dependency-manifest and test-source hashes, with documentation differing only by the approved redaction and traceability notes (expected: none). The candidate is then checked with its own static guards and a browser smoke run, and DEC-222 is run over the whole unpublished range.

**Results.** The measured results (commit mapping, per-tree hash comparison, candidate guard and smoke runs, the DEC-222 scan over the whole unpublished range and the ancestry checks) cannot be stored inside the commits they describe; they are given in the S5b final completion report and its out-of-repository mapping. Both branches stay local; nothing is published until the owner separately authorises it.

## 12. Verdict, limitations and handoff

**Implementation: COMPLETE. Automated validation: COMPLETE. Visual review: COMPLETE (3 findings corrected; finding 4 implemented in the closure polish, section 12). Owner acceptance: pending. Publication clearance: see section 11 — eligibility for publication *consideration* only; nothing is authorised.**

B-C1 to B-C5 are each either already conformant or corrected and verified (none blocked, none unverified — see sections 3 to 7); B-C6 V1 to V5 are closed with genuine backend integration, with the supported-input limits documented; B-C7 is delivered as actual evidence; B-C8 is delivered (section 11).

**Limitations and unverified claims (none blocks the closure).**
* `[LIMIT]` The wire state `invalid` ("N/A") cannot be produced by a native import: the CSV importer refuses empty, `N/A` and non-numeric cells at conversion by design. It stays covered by the altered-response test and is not claimed as importer-to-browser coverage. No owner disposition is needed.
* `[LIMIT]` Time-of-Day has no calendar date, so a Time-of-Day recording lying wholly after midnight is not grouped with one that crosses it (the authoritative grouping, unchanged). Informational; owner disposition only if cross-midnight grouping is ever wanted.
* `[SIMULATED]` An authoritative time-basis change inside a group (the group answers with another kind on re-preparation) is verified with an altered answer; no genuine fixture changes a prepared group's basis. VE-11, VE-12 and VE-14 use held / failed answers to capture transient states (the real 422 resource limit is V5).
* `[UNVERIFIED]` Chromium only (Firefox / WebKit are S5c); local backend and browser only — real network and DEV performance are S5 UAT; larger union workloads, cold-start performance, repeated measurements and long-duration lifecycle stress are S5c; calculated-channel retrieval is S8; production sizing and release-readiness assessment remain mandatory before PROD.
* Registered technical debt unchanged: shared Time Group non-finite coverage endpoint defect, importer provenance limits, private-helper coupling, the 53 baseline browser failures, and two intermittent browser failures of unconfirmed or unexplained cause (section 12), both passing in isolation.
* The 120 ms coalescing interval stays provisional; no resource default was changed.

**Commit structure** (original private development lineage, never to be published): `98cd4b6` decisions, `8efc80f` characterisation tests, `678b3da` corrections, `3f6dc73` genuine backend integration, `5151a2b` visual corrections, then this record (the sanitised candidate replays the same sequence; the closure polish follows it, section 12). The lineage correction and the timing / hidden-page corrections share files (`table-sync.js`), so they are one commit (B-C1 / B-C2 / B-C3 / B-C5).

**S5c handoff.** Hardening requirements are unchanged from the acceptance record (section 11 there) plus: Firefox and WebKit; a real fixture for a prepared group's time-basis change; investigation of the two intermittent browser failures (section 12); browser suite wall-clock stability. **Readiness: S5c may be authorised on the owner's acceptance of this closure.**

## 12. Closure polish (2026-12-09)

Owner instruction after the closure report: accepted VE-06 / VE-13 / VE-14b corrections, the browser test and skip count explanation, the replacement of the superseded timing test, the native-import limitations, the conservative Time-of-Day midnight grouping and the sanitised candidate architecture; finding 4 approved as a visual enhancement; two attribution corrections. This step is presentation, tests and documentation only. Engineering behaviour (request coordination, timing authority, participant-set handling, retention and invalidation) and `backend/app` are unchanged.

**Finding 4 `[CORRECTED]`.** In the group header, the retained previous result is shown in the existing status position as "Previous result · Updating to N recordings": the application accent token, medium weight (500), the header's own text size and the same indeterminate indicator as a preparing group; no background, banner or pill. N is derived from the current desired participant set. The element exists only while a valid previous result is retained (it keeps `role="status"`, so the accessible announcement is unchanged) and goes when the preparation settles or the result is invalidated. It adds no row to the header (verified at 1280 px and 800 px) and the indicator follows `prefers-reduced-motion`.

**Targeted regression assertions (deterministic, no pixel values).** VE-06: no recording line in a synchronised column header is clipped (width or height), so the disambiguating part is visible. VE-13: the recording is named once in a refusal note. VE-14b: while Retry is disabled by the server's wait, the visible note text explains it, and the explanation goes when the wait is over. VE-12: the marker's colour equals the accent token, weight is at least 500, no background, the indicator animates, one line, no clipping, the header does not grow, and the marker is absent after settling and after an invalidating removal. Each new assertion was also run against the pre-correction frontend and failed there, so none is vacuous.

**One test race corrected.** `table-s5b-closure-timing` "A+B shown, C added … B removed before A+B+C is ready" assumed the A+B+E request had been sent before B was removed. On a fast machine B was removed inside the 120 ms coalescing window, so that request was never sent and the "late answer discarded" count stayed 0; it failed identically on the unmodified candidate and on the original tip. The test now waits until the second eligibility request has actually been sent. This is a test-only change; no production behaviour changed.

**Intermittent browser failures: corrected classification.** The earlier wording attributed both to machine suspension. That is not supported by the evidence and is withdrawn:

| Test | Observation | Classification |
|---|---|---|
| `three-phase-power` "manual voltage dropdowns group Voltage channels first" | failed in the full run with a 10.4 min duration, "browser has been closed" and a connection-abort trace | intermittent failure consistent with a possible host or browser interruption; the actual cause is unconfirmed |
| `waveform-pane-drawer-clearance` "pane controls remain reachable beside Annotations in Custom" | failed in 4.6 s on a layout assertion (widths 616 / 616 expected 0 / 0); no stall signature | unexplained intermittent layout assertion failure |

Successful reruns: both spec files passed in full once in isolation (31 of 31); then each test was repeated 10 times in isolation against the sanitised candidate frontend and all 40 repetitions passed. Neither root cause is resolved, and neither involves the Table. Both stay in the technical-debt register below.

**Technical-debt register (S5b).** (1) the shared Time Group non-finite coverage endpoint defect; (2) importer provenance limits; (3) private-helper coupling; (4) the 53 registered baseline browser failures; (5) intermittent `three-phase-power` failure, cause unconfirmed; (6) intermittent `waveform-pane-drawer-clearance` layout failure, cause unexplained; (7) the 120 ms coalescing interval remains provisional.

**Scope.** Changed files: `frontend/table-workspace.js` (label and plural, one line), `frontend/table-page.css` (the marker style and the indicator, shared keyframes), the lifecycle, presentation, closure-backend and closure-timing specs, and this record with `CURRENT_STATE.md`. No other source file changed.

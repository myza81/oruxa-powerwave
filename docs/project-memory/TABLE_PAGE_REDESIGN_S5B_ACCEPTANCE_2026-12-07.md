# Table Page Redesign — S5b acceptance record (2026-12-07)

Status: **COMPLETE WITH CONDITIONS at `37c1392`; the conditions were then closed by the [S5b final closure](TABLE_PAGE_REDESIGN_S5B_CLOSURE_2026-12-07.md) ([DEC-221 Amendment 13](DECISIONS.md#amendment-13-2026-12-07-s5b-final-closure--b-c1-through-b-c8-approved-s5b-remains-complete-with-conditions-until-they-are-closed)) — read that record for the current state.** Local only: branch `feature/table-s5b-frontend-20261207` (the sibling worktree `oruxa-powerwave-table-s5b`), created from the accepted S5a-1 commit `f0a7c99`. Nothing pushed, merged or deployed; DEV stays on `4db7cd911ac757580328986a7340e6c520cc1835`. S5c, publication and PROD are not authorised. Governing records: [DEC-221 Amendment 12](DECISIONS.md#amendment-12-2026-12-07-s5b--s5a-1-accepted-complete-design-decisions-d1d8-approved-s5b-frontend-implementation-authorised), [S5b readiness and implementation map](TABLE_PAGE_REDESIGN_S5B_2026-12-07.md), [S5b backend contract](TABLE_PAGE_REDESIGN_S5B_BACKEND_CONTRACT_2026-12-07.md).

Tags: `[FACT]` implemented and verified · `[INTERPRETATION]` a reading of an approved decision made during implementation (not an owner decision — **awaiting owner confirmation**) · `[CLARIFICATION]` a backend-contract fact the frontend had to map · `[UNVERIFIED]` not exercised · `[LIMITATION]`.

## 1. What was built `[FACT]`

| Layer | File | Role |
|---|---|---|
| Synchronisation controller (new) | `frontend/table-sync.js` | global mode and its generation; candidate groups from the authoritative list; one controller per group (desired participants, status, prepared revision, operation generation); 120 ms coalescing; one preparation at a time; manual Retry; one bounded 409 recovery; retained canonical interaction state by lineage |
| Data layer (additive) | `frontend/table-data.js` | a store may carry a synchronised transport (`sync`): group window URL and body (`participant_ids`, typed columns, `expected_group_revision`), source-qualified column ids, a freeze flag, per-revision data ids; failures of a synchronised store go to the group controller, never to a chunk. **The independent S3 transport is byte-for-byte unchanged** (a static guard pins it) |
| Grid (additive) | `frontend/table-grid.js` | a data id separate from the table id; source-qualified columns; rebinding to a new prepared revision; a deferred scroll to a requested row; the last visible anchor; a restored pixel position |
| Time controls (additive) | `frontend/table-time.js` | group `range` / `nearest` with the group revision; answers validated by tokens; adoption of a restored interval and anchor; controls disabled while a previous result is being updated |
| Formatter (additive, pure) | `frontend/table-format.js` | `wwTpFmtSpecOfElapsed`: the canonical time of a row in the wire shape |
| Workspace | `frontend/table-workspace.js` | mixed composition; hidden-not-destroyed independent tables; group header, two-line column headers, recording labels, group notes |
| Page / CSS / shell | `table-page.js`, `table-page.css`, `index.html`, `Dockerfile` | hidden tables excluded from the layout count; styles; the script tag, one guarded hook after the group list refresh, the Synchronise control's initial title; the image ships the script |

The backend is **not** touched. Reused unchanged: `table-selection.js` (the single selection and activation-sequence authority; Show all / Hide all is already one event), `table-sidebar.js`, the S3 value and timestamp formatter, the shared catalogue and display-timezone authority, the loading / retry / note elements.

## 2. D1–D8 conformance matrix

Specs: `core` = `table-s5b-core`, `state` = `…-state`, `evo` = `…-evolution`, `life` = `…-lifecycle`, `pres` = `…-presentation`, `gaps` = `…-gaps`, `perf` = `…-performance` (all in `browser-tests/`); `static` = `backend/tests/test_frontend_table_sync_s5b.py`.

| Req | Requirement | Implementation | Evidence |
|---|---|---|---|
| **D1** | initial OFF; no speculative index; enablement = candidate group (≥ 2 active participants); no index built to decide | `wwTpSyncCandidates`, `wwTpSyncUpdateButton` | core "starts OFF…" (zero synchronised requests while OFF, button states); core "another group"; perf (OFF: 0 requests for 7 selections) |
| | explicit Synchronise / Unsynchronise; ON starts at once | `wwTpSyncSetMode` | core "Synchronise replaces…"; life "does not block the workspace" |
| | ON persists across navigation, empty selection, removal; reset → OFF; automatic preparation when suitable channels return | catalogue hooks | pres "the global mode persists" (navigation, all channels removed and re-activated, source removed, reset) |
| | timezone change reformats only | `wwTpTimeRefreshAll` → render | pres "a display-timezone change…" (no new eligibility / range request, same interval) |
| | no per-table Synchronise control | — | static (one button on the page), core |
| **D2** | S3/S4 container and layout reused | `wwTpWsCreateTable` / `wwTpWsCreateSyncTable` | pres "one, two and many tables"; gaps UAT-001; gaps responsive drawer |
| | header: icon, "Synchronised Group N", one info icon (approved wording), Group origin, participant count | `wwTpWsUpdateSyncHead` | core "the group header" |
| | Time-of-Day: date-neutral origin, extra note | same | pres "a Time-of-Day group" — `[UNVERIFIED]` with a real ToD group (the backend answer is altered; section 6) |
| | S4 toolbar, UAT-001/002/003 | reused | core (toolbar, Export disabled); gaps UAT-001; the existing S4 specs in the regression run |
| **D3** | Timestamp first; two-line header; global activation order | `wwTpWsReconcileTable`, `wwTpSelColumnInfo.sequence` | core "columns follow the global activation order…" |
| | disambiguation, stable, authoritative ids internal | `wwTpWsRecordingLabels` | pres "recordings that share a substation label…" (identical substation AND trigger) |
| | existing colour / unit; electrical notation | same markup function | gaps "electrical notation…" (name markup identical to the independent header; the Table renders these names as plain text in both, so no new symbol exists) |
| **D4** | mixed composition, sidebar order, first constituent's place | `wwTpWsRender` | core "replaces… keeps the unrelated one"; pres "several groups…" (search and collapse change nothing) |
| | independent fallback: singleton, `not_applicable`, refused, resource, failure | statuses | gaps `not_applicable` / `single_participant`; life refusal / resource / busy / network; pres "a group that is refused leaves the other group synchronised" |
| | elapsed-only recording | never a candidate (its own group) | `[UNVERIFIED]` in the browser (no elapsed fixture); the quiet-fallback path is the `not_applicable` test |
| **D5** | blank = missing native sample only; zero visible | `wwTpGridCellHtml` (unchanged) | core "D5: the rows are the exact union" (2,251 rows vs plain arithmetic) |
| | NaN, Inf, -Inf, N/A; analog and digital; no hold | same | pres "NaN, Inf, -Inf, N/A…" (altered backend answer); pres "a digital channel…" (real backend, no hold) |
| **D6** | first synchronisation = complete union; independent states retained | `wwTpSyncSetMode`, hidden-not-destroyed | state "the first synchronisation starts with the complete union…"; gaps scroll restoration |
| | filter kept as canonical interval; restored after mode toggle | `wwTpSyncCaptureState`, `wwTpSyncResolveRestore`, `wwTpTimeAdopt` | state "an applied filter… survives"; gaps "a valid empty filtered result…" |
| | full-coverage vs explicit; Reset | `state.applied === null` | state "full-coverage mode follows…" |
| | Apply (inclusive, invalid not swapped, empty not widened); Go to Time (earlier tie, inside the interval) | S4 contract on the group endpoints | state "bounds are inclusive…", "Go to Time resolves inside…" |
| | topmost-timestamp anchor; participant change keeps filter and anchor; channel-only keeps scroll | `wwTpGridAnchor`, `restore.anchorRow` | state "the scroll anchor…", "a canonical interval is kept…", "a channel-only change…"; gaps horizontal scroll |
| | coherent evolution, origin migration, merge, split, timing change | lineage rules | evo (4 tests) |
| **D7** | non-blocking per-group preparation, progressive replacement, indeterminate indicator | `wwTpWsNoteContent` | life "does not block…"; gaps bounded concurrency; perf |
| | previous result labelled, controls disabled; removal invalidates at once | `ctl.updating`, `data-sync-updating` | life "a participant is added…" |
| | refusal (recording and inactive bridge named), resource limit, busy (Retry-After), network, server error; manual Retry; no automatic retry; no private detail | `wwTpSyncFail` | life (5 tests); gaps "an initial-window failure…" |
| | a group failure never turns the mode OFF; Unsynchronise stays available | — | life (busy test: mode stays ON), life "does not block…" |
| **D8** | immediate sidebar feedback | selection model | perf (median 4.1 ms) |
| | 120 ms coalescing; Show all / Hide all one transaction | `WW_TP_SYNC_COALESCE_MS` | life "rapid selection changes…"; perf (10 events → 1 preparation; bulk → ≤ 1) |
| | channel-only reuse | tokens do not depend on channels | state "a channel-only change…" (no new eligibility) |
| | latest wins; obsolete success and failure discarded | `wwTpSyncCurrent` | life "an older preparation…", "an obsolete failure…"; gaps stale Apply / Go to Time; static (generation guard) |
| | bounded concurrency | `WW_TP_SYNC_MAX_PREPARATIONS` = 1 | gaps "bounded concurrency…" |
| | one bounded 409 recovery | `wwTpSyncRecover` | life "a revision conflict is recovered once…" |
| | Unsynchronise / source deletion / reset / navigation while pending | teardown, epoch | life (Unsynchronise, source removal); gaps (reset, navigation) |

## 3. Interpretations made during implementation `[INTERPRETATION]` — awaiting owner confirmation

None of these changes an approved behaviour; each is a reading the owner has not decided.

1. **A recording already in the workspace that joins a group is a MERGE; a recording new to the workspace is a coherent evolution.** D6 says a coherent group keeps its state and a "genuinely merged, split or new" group starts with the complete union. A pre-existing singleton recording (its own authoritative group) that becomes part of a synchronised group — through a bridging recording or a timing change — is read as two groups becoming one (full coverage); a recording uploaded *after* the table was prepared is not in any earlier group and is read as a join (state kept, origin migrated). Tested both ways (evo).
2. **Lineage rule.** A new group continues a retained state only when exactly one retained lineage shares members with it, no other current group shares members with that lineage (no split) and the group-at-ready-time map shows no merge. The authoritative group of every recording is kept when a revision becomes ready, so a merge or split that happens while nothing is synchronised is still recognised.
3. **A removal of a participant invalidates the previous result at once; only a pure participant addition keeps it (labelled).** D7 lists removal, deletion, timing change, merge/split and reset as immediate invalidations; "a previous result may remain" is applied only to a strict superset with no member lost.
4. **The retained state of a group is reset by a timing change of any of its recordings** (and of a merge or split), not "revalidated": a canonical time written in an interpretation that changed is never carried over.
5. **The group's notes sit inside the first displayed independent table of the group**, so no layout element is added to the workspace and a group is not warned about on every constituent.
6. **One preparation at a time** (the backend has one build slot by default); windows keep the existing four-request pool. Internal constants, not settings.
7. **A request for a row before the table is laid out is made by the render that lays it out; the anchor of a table that is not laid out is the last one seen** (the Table page hidden while a recording is uploaded loses scroll positions).

## 4. Backend-contract clarifications `[CLARIFICATION]`

1. The synchronised `time` block is the union's (row count, first and last key, largest participant resolution) but carries `min_step_ns = null`; with more than six exact digits the S3 formatter would cap the fraction at six and two union keys closer than a microsecond could look the same. The frontend maps such a group to `min_step_ns = 1` so every exact digit is kept (a presentation mapping of a backend fact, not an engineering rule). Visible effect, tested: a group whose finest participant resolution is a half-millisecond shows four digits (`.6000`) where it showed three (`.600`).
2. `SyncRangeOut` / `SyncNearestOut` carry no `kind` and no `time_reference_revision`; their answers are validated by `tokens.revision`.
3. `tokens` do not depend on the declared channels: a channel-only change needs no preparation.
4. The group id is the origin recording's id and moves when an earlier recording joins; retained state therefore keys on lineage, not on the id.
5. Refusals are available only from `eligibility` (200) or the `409 table_group_not_synchronisable` body; preparation therefore always starts with a full-preparation `eligibility`. Assessment-only (`build_index: false`) is **not used**: Synchronise OFF sends nothing, and a recovery re-prepares. (D1/D8 allow it "where genuinely necessary"; nothing was.)

No change to the backend was needed or made.

## 5. Performance and resources — local measurements

Source: `browser-tests/table-s5b-performance.spec.js`; evidence [evidence/table-s5b-performance.txt](evidence/table-s5b-performance.txt). Seven overlapping synthetic recordings of one group (190,007 native rows; union 101,801 rows, independently recomputed in plain arithmetic), local S5a-1 backend with the **default provisional limits**, local Chromium, Windows 11, 14 logical CPUs. **Local backend and local browser only; no network, no production host.**

| Measure | Result |
|---|---|
| selection → sidebar feedback | median 4.1 ms, max 9.3 ms |
| Synchronise click → first usable synchronised table | 236 ms (one eligibility; index built in 31 ms; one window) |
| requests while OFF for seven selections | 0 |
| rapid participant changes (10 selection events) | 1 preparation |
| Show all / Hide all of one recording | ≤ 1 preparation |
| scrolling to seven positions (rows drawn) | median 129 ms, max 169 ms |
| six Synchronise / Unsynchronise cycles | stores constant (8), controllers 1, retained 0, JS heap +0 (−0.5 MB against the baseline) |
| obsolete work in that run | 26 data requests, 0 aborted, 0 stale, 0 failed, 0 discarded |
| after a workspace reset | 0 stores, 0 cached cells, mode OFF |

`[LIMITATION]` One run; the 120 ms coalescing interval was not tuned — its observed trade-off is that ten selection events produced one preparation and the single explicit Synchronise adds no delay. Larger (×10) workloads and cold-start profile costs were not run in the browser (the backend's own comparison is in the S5a-1 records). S5c owns deeper performance and lifecycle hardening.

## 6. Limitations and unverified claims

* `[UNVERIFIED]` a **real** Time-of-Day group in the browser (the real eligibility / window answers are altered to say `time_of_day`; the backend's Time-of-Day behaviour is covered by its own tests); an **elapsed-only** recording in the browser; a **real** engineering refusal, resource limit and NaN / ±Inf value (stub or altered answers exercise what the frontend does with each; the backend produces them under its own tests).
* `[UNVERIFIED]` cross-browser behaviour (Chromium only); scrolling at the scaled-geometry extreme on a synchronised table (the scaled geometry is the S3 code, unchanged and covered for independent tables).
* `[LIMITATION]` calculated channels are not retrievable before S8: a calculated column in a synchronised table is the existing "Unavailable" column and is never requested; no S5b spec exercises it.
* `[LIMITATION]` the Dockerfile `COPY` for `table-sync.js` was added (the image would otherwise 404 on DEV / PROD); an image build was not run (no infrastructure action).
* The shared Time Group `ValueError` on a non-finite coverage endpoint, the importer provenance limits, the private-helper coupling, the existing baseline browser failures and the production sizing assessment are unchanged registered items.

## 7. Commit structure

The frontend was validated incrementally — the core spec after the first integration, the state spec after the interaction-state work, the lifecycle and presentation specs after the request lifecycle, the evolution and gap specs last — but slices S5b-1 to S5b-3 touch the same files (`table-sync.js`, `table-workspace.js`, `table-time.js`, `table-grid.js`) and were **committed together**, not one commit per slice. Splitting them afterwards would have produced intermediate commits that were never run. No history was rewritten. Commits after `f0a7c99`: see section 8.

## 8. Commits

| Commit | Content |
|---|---|
| `1b619fc` | S5b-0 readiness, implementation map, D1–D8 governance (DEC-221 Amendment 12) |
| `ebe3f58` | the frontend (S5b-1 to S5b-3): `table-sync.js` and the additive extensions, static guards |
| `a2d9c0c` | the browser specs for D1–D8 and the local performance evidence |
| `57a06cf` | group evolution: merge / split, deferred anchor scroll, last visible anchor, the evolution spec |
| `80f8305` | the acceptance gap-closure spec |
| `aa052a7` | final defensive fixes in `table-sync.js` (the code the full browser suite ran on) |
| (final) | this record, the D1–D8 matrix, CURRENT_STATE, HANDOFF, the regression and DEC-222 results |

## 9. Regression, confidentiality and verdict

### 9.1 Exact tested identities

| Run | Tree | Result |
|---|---|---|
| full backend suite | `80f8305` (backend and frontend as committed then) | **19,827 collected — 19,320 passed, 507 skipped, 0 failed, 0 errors, 28 warnings** (62 min 28 s) |
| static frontend guards after the last change | `aa052a7` | 120 passed (`test_frontend_table_*`, `test_user_facing_copy`) |
| full browser suite | `aa052a7` (frontend snapshot with `config.js` pointing at the isolated backend, specs and backend from the worktree) | **2,246 tests — 2,169 passed, 53 failed, 24 skipped** (2.6 h) |

The only change between `80f8305` and `aa052a7` is in `frontend/table-sync.js` (a preparation that ends with no outcome becomes a retryable failure; a stale `retryAt` is cleared; a raw control character became an escape sequence). No backend file changed in S5b, so the backend run is unaffected; the frontend guards were re-run after the change and the whole browser suite ran on the final code.

### 9.2 Backend

Compared by test id with the accepted S5a-1 final run (19,819 collected, 0 failed): **no test missing, no test changed outcome, 8 added, all passed** (7 in `test_frontend_table_sync_s5b.py`, 1 `test_user_facing_copy` case for `table-sync.js`). The 28 warnings are the same pre-existing sources. NF-3B and the other `index.html` / frontend static guards are part of this run and pass; the static guards that asserted the superseded structure (the data id, the one delegated Retry listener, the keyframes animation, one attach per container kind) were updated deliberately and are listed in the S5b commit.

### 9.3 Browser

* **The 53 failures are exactly the registered baseline**, by spec and by test name: NF recording-details 40, RMS Waveform toggle 7, data-issues 4, data-preparation sticky header 1, sampling-rate format 1. **0 new failures.** No failure in any Table, Waveform or time-reference spec; no intermittent in this run.
* **All 49 S5b specs passed** (core 6, state 8, evolution 3, lifecycle 12, presentation 9, gaps 10, performance 1) and all **206 existing Table specs** (shell, S0 baseline, S2a / S2b, S3, S4 including UAT-001 / 002 / 003 and the timestamp-header specs) passed.
* An earlier partial focused run, on a snapshot that predated the final fixes, had one failure (`table-s4-time-controls` "a table without loaded samples…", an 8-minute stall at its first click, no synchronisation involved); it passed in 4 s in isolation and did not recur in the final run. Recorded as an environment stall, not a regression.
* The runs use a frontend copy whose `config.js` points at an isolated backend port (the checked-in default, `:8000`, can be held by an unrelated server); the checked-in `config.js` is unchanged.
* Specs that write evidence screenshots into the repository changed 22 tracked PNGs as a side effect; they were restored with `git checkout`. No screenshot is committed.

### 9.4 Existing behaviour

S3 / S4 independent tables, the legacy Table and Waveform: unchanged code paths, covered by the 206 Table specs and the Waveform / time-reference specs of the full run (the 7 RMS-toggle failures are the registered baseline). The independent transport is pinned by a static guard.

### 9.5 DEC-222

`scripts/publication_confidentiality_scan.py --range 4db7cd9..HEAD --baseline 4db7cd9` (the published S4 candidate as baseline; the private deny-list kept in a scratch directory outside the repository, matched text never printed): 37 commits scanned (messages, every added line of every file version, file names), 922 deny-list terms, 10 generic rules; 15 deny-list terms occur in the published baseline tree itself (generic words) and are reported as already public; 0 binary files added or modified; **no private identifier, event data or recording-derived value** — every fixture and benchmark is synthetic and the evidence is derived figures printed to stdout.

**Result: 5 findings of ONE kind — a local drive path (the sibling worktree's) — in the file versions of two documentation commits, `1b619fc` (S5b-0) and `aec8af8` (the acceptance record).** The path was removed from the tip in the following commit (the tip tree has no finding); the two earlier commits keep it because history was not rewritten. It names a developer's local directory, not owner data, but the scan rule treats it as a finding. **Before any publication the owner must approve redaction of those two commits** (for example, rewriting the two documentation commits, or publishing a squashed documentation commit); nothing was published and this does not block local work. This paragraph is the only text added after the scan.

## 10. Verdict

**COMPLETE WITH CONDITIONS.** Every approved requirement D1–D8 is implemented and exercised against the real backend, the full regression shows no new failure, and the backend is untouched. The conditions — none is a defect found, each is a claim not fully verified or a decision not yet made:

1. **Owner confirmation of the interpretations** in section 3 (merge versus join of a pre-existing recording; the lineage rule; reset on a timing change; previous result only for a pure addition).
2. **Verified by altered backend answers, not by a real instance:** a Time-of-Day group, a NaN / ±Inf / N/A value, an engineering refusal naming an inactive bridge, a resource limit. The frontend's handling of each is tested; the backend's production of each is covered by its own tests.
3. **Not exercised in a browser:** an elapsed-only recording; a calculated column in a synchronised table (S8); a browser other than Chromium; workloads beyond the seven-recording / 190,007-row group.
4. **Commit structure:** S5b-1 to S5b-3 were validated incrementally but committed together (section 7).
5. **Local measurements only** (section 5); production sizing and release-readiness assessment remains mandatory before PROD.
6. **DEC-222 publication blocker:** two earlier documentation commits contain a local drive path (section 9.5); redaction needs the owner's approval before publication.

## 11. S5c handoff — hardening requirements and open items

* **Performance:** larger synthetic workloads (×10 rows, many groups) in the browser against non-default backend limits with the settings recorded; cold-profile first synchronisation; tuning evidence for the 120 ms coalescing interval and the one-preparation-at-a-time bound; window-request counts under sustained scrolling; JS-heap and DOM growth over long sessions.
* **Lifecycle:** a real Time-of-Day and an elapsed-only fixture in the browser; browser back/forward and page reload with the mode ON (the mode is page-local and not persisted by design — confirm that is the intended behaviour); multi-tab behaviour (page-session tokens).
* **Assessment-only (`build_index: false`) is unused by the frontend.** If S5c wants a cheap "would this group synchronise?" indicator before Synchronise is pressed, it is available without a backend change; S5b did not need it.
* **Backend observations for S5c / a later backend slice (not changed):** the synchronised `time` block carries `min_step_ns = null` (the frontend maps it); `range` / `nearest` answers carry no `kind` or `time_reference_revision`.
* **Registered debts unchanged:** shared Time Group non-finite endpoint `ValueError`; importer provenance limits; private-helper coupling; the 53 baseline browser failures; production sizing.
* **Not started (not authorised):** S6 export, S7 column resizing / reordering / copy, S8 calculated-channel retrieval, legacy Table retirement.


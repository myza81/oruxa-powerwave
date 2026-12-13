# Table Page Redesign — S9 final local candidate: closure preparation (2026-12-13)

**Status: FINAL LOCAL S9 CANDIDATE PREPARED — awaiting owner review. Nothing was pushed, merged or deployed; the live DEV environment (S8 `13445c3`), PROD and the VPS are untouched. S8 owner UAT is still pending, and no S8 UAT correction exists to reconcile.**

Authority: the owner's instruction of 2026-12-13 ([DEC-221 Amendment 37](DECISIONS.md)). Labels: **[FACT]** verified here; **[DECISION]** owner-approved; **[PROPOSAL]**; **[OPEN]**. No recording identifier, workstation path, private term or deny-list location appears in this record (DEC-222).

## 1. Candidate identity [FACT]

| Item | Value |
|---|---|
| Branch / worktree | `feature/table-s9-final-hardening` (own worktree), local, unpushed |
| Candidate | the branch tip after the closure-documentation commit that adds this record (its identifier is stated in the completion report; a commit cannot contain its own hash) |
| Production trees (unchanged since S9-2, verified at the tip) | `backend/app` **`5a889e969e4a756bb77edf6e8f572e7eb63ddf3f`**; `frontend` **`190600250c67302ae7f890f25807795439b95dec`** |
| Accepted commits | S9-1 code `e3cc354`, documentation `0528e4e`; S9-2 code `8176a4b`, documentation `4efed1e`; S9-0 `b7ec883` |
| Closure commit content | documentation only, plus the forward-only redaction of 19 lines (27 matches) in `docs/project-memory/HANDOFF.md`; **no production file changed** |
| Baseline | S8 documentation tip `23ef665` (production trees equal the deployed S8 candidate `13445c3`); 6 commits ahead up to `4efed1e` |
| Deployed DEV candidate (preserved) | `uat/dev-table-s8-20261212` = `13445c37a42ac689a01ab545a5cb50c0a7203f7b` (remote head re-verified) |
| `origin/main` | `930c782` (fetched; unmoved) |
| Rollback references | every UAT branch S3 to S8 untouched; the S8 branch is the rollback for a DEV publication of S9; `uat/dev-table-s7-20261212` (`09e1967`) is the older reference |

**S8 UAT reconciliation [FACT]:** the remote S8 branch is unchanged, the local S8 worktree holds only the unpublished deployment-record commit already in this branch's ancestry, and no accepted correction exists. Nothing was reconciled; acceptance is **not** assumed from the absence of corrections. When S8 UAT concludes, any accepted correction is merged into this branch before publication.

## 2. Verification of the candidate [FACT]

Targeted only (Amendment 16); the production trees are byte-identical to the ones validated in S9-1 and S9-2 (the only change since is documentation), so those results apply to this candidate by tree identity; the consolidated run below was repeated on the final worktree.

| Required item | Evidence |
|---|---|
| S9-1 timestamp-array protection | `test_timestamp_array_ownership_s9.py` — 42 tests (registration freeze without copy; `loc` / `iloc` / `at` / `iat` raise; shared float block read-only, integer block not; views after the freeze read-only; replacement, calculated-result ownership, reference-axis sharing; time-reference correction leaves arrays unchanged; static guards) |
| S3 and S8 cache safeguards | the same file (writable / replaced / consolidated owners, ownerless arrays, mid-computation movement, reuse, capacity) plus the S8 proof-cache, immutability-audit and profile-concurrency files |
| Corrected timing-proof concurrency | the A-B-A (flip-and-back) test, the concurrent readers-and-mutator test (6/6 after the correction versus 5/6 failing before it) |
| S9-2 DEV-only default Table exposure | `test_frontend_table_page_default_s9.py` (entrypoint flag matrix, six refusal environments, compose isolation, static wiring); `table-page-default.spec.js` — 11 tests on Chromium, Firefox and WebKit |
| Legacy Table and Split View | the same browser spec (legacy fallback both ways; Split View with a request to `GET /sources/{id}/table`); 74 existing navigation-related specifications on Chromium; the legacy endpoint and its tests untouched |
| Corrected publication scanner | `test_publication_scanner_s9.py` — 28 tests, mutation-checked |
| Documentation and confidentiality records | this record, [S9-2](TABLE_PAGE_REDESIGN_S9_2_2026-12-13.md), [S9-1](TABLE_PAGE_REDESIGN_S9_1_2026-12-13.md), [S9-0](TABLE_PAGE_REDESIGN_S9_0_2026-12-13.md), Amendments 34 to 37, [PUBLICATION_CONFIDENTIALITY.md](PUBLICATION_CONFIDENTIALITY.md), `CURRENT_STATE`, `HANDOFF` |

**Consolidated targeted run on the final worktree (S9-1 ownership and cache files, S8 proof-cache and immutability audits, profile concurrency, the Table-sync characterisation, the entrypoint / shell / default-flag static tests, the scanner tests, the NF-3B and NF-3E exact-inventory guards): 288 passed, 0 failed (6 min 8 s). `table-page-default.spec.js` on the final worktree: 11 passed (Chromium; Firefox and WebKit 11 / 11 each at S9-2).**

Not run, by instruction: another comprehensive regression, the three-engine comprehensive browser suite, anything against a deployed environment. **The final release-level regression must include the existing analogue processing, conversion and calculation workflows** (the float analogue channels that share the owning pandas block are read-only since S9-1; Amendment 36).

## 3. Historical confidentiality — dispositions recorded [DECISION: owner, Amendment 37]

| Disposition | Items | Basis |
|---|---|---|
| Retain | 26 PNG versions (S1 13, S2a 4, S2b 9) | the owner's decision of 2026-12-05/06 and the S9 individual review |
| Authorise retention | 25 PNG versions (S4: 22 paths, three in two versions) | the completed synthetic provenance (generating specifications declare synthetic fixtures) and the individual visual review of all 51 versions |
| Accept as non-confidential | 3 project / governance labels (a slice-file prefix, a slice-range label, a decision identifier) | reviewed: not identifiers of any recording, site, recorder or person |
| Forward-only redaction | 27 inherited local-path lines (13 drive, 8 Windows-user-profile, 6 Unix-home) in `HANDOFF.md` | **done** in this candidate (19 lines; no generic match remains in that file) |
| Retain the exposure record | the matches stay in the published history and in the private assessment | no history rewrite, no evidence removed |

* The supporting private assessment (the 51-item register, the standard and supplementary scan outputs, the corrected-scanner output, the owner dispositions) is in the private evidence directory.
* **Not a blanket authorisation:** it covers exactly the items above. Future recordings or evidence need their own authorisation; the **final DEC-222 scan over the complete intended publication history remains mandatory** with the corrected scanner; new, unresolved or unassessable content stays fail-closed.

### 3.1 Scanner acceptance [DECISION]

Accepted: assessment of git-binary-classified files, stray-NUL text, UTF-16 text, added content beginning with plus characters, renamed files, masking of private terms in reported paths, and refusal for unassessable binary content. The existing rules and deny-list refusals are preserved. No further scanner refactoring is authorised. The corrected scanner is used for every later publication gate.

## 4. Finding for owner decision — wider inherited path exposure [FACT / PROPOSAL]

While verifying the redaction I scanned the **current tree** (all tracked text files) with the generic rules. Result: **46 files, 1,106 matches**, **identical in `origin/main`** — all inherited, none introduced by this branch. 27 are the `HANDOFF.md` lines now redacted. The other **45 files / 1,079 matches** are outside the owner's authorisation and were **not changed**:

| Group | Files | Matches | Nature |
|---|---|---|---|
| Archived evidence logs (`docs/project-memory/evidence/…`: test reports and logs, one HTML page) | 7 | 995 | workstation drive paths in pytest / Playwright output (one Windows-user-profile path each in two of them) |
| Other project-memory documents (audit, slice and verification records) | 33 | 73 | local-user, home and drive paths in narrative text; a few cloud-storage and e-mail mentions |
| Tests (path-normalisation fixtures, relay upload) and two browser specifications | 4 | 10 | deliberate synthetic path fixtures (not real paths) and cloud-storage fixture names |
| Vendor script | 1 | 1 | an e-mail address inside a minified third-party library (not project data) |

`[PROPOSAL]` (not decided): (a) accept the evidence logs and the deliberate test fixtures as inherited and harmless, since drive letters and generic folder names identify no recording; (b) forward-only redact the Windows-user-profile and Unix-home matches — about 39 in 15 of the other documents, 2 in two evidence logs — in one documentation-only commit, with a before / after scan; (c) leave `origin/main` and the published UAT history unchanged either way. The corrected scanner will report any *new* such line in a future range; matches already in `origin/main` are outside every range and stay invisible to it, so a periodic tree scan like this one is the way to see them.

## 5. Remaining owner decisions — exact wording and recommendation

Approved so far: D-1, D-2, D-4, D-5, D-9 (Amendment 35); S9-1 and S9-2 accepted and the confidentiality dispositions of section 3 (Amendments 36 and 37). **Unresolved — not inferred:**

| Id | Original wording (S9-0 section L) | Mode | Recommended disposition | Applicable gate |
|---|---|---|---|---|
| **D-3** | "Legacy retirement policy: retire nothing in S9; decide whether Split View migrates off `GET /sources/{id}/table` (feature work) and the three parity points of section E" — the three points: (1) page-based navigation versus virtual scrolling; (2) the legacy header shows the channel's engineering quantity whereas the redesign's header shows name, unit, recording label and marks; (3) Split View's `center_time` row positioning has no redesigned equivalent | DEFER | Defer past S9. Retire nothing: the legacy Table, its entry ("Table (legacy)"), `GET /sources/{id}/table` and Split View stay. Decide the Split View migration and the parity points only if and when retirement is proposed | **Deferrable** — needed only before a legacy-retirement slice (not before DEV publication, main integration or production) |
| **D-6** | "PROD readiness gates: production values for ticket and budget settings; production sizing; the VPS read-only checks (proxy ticket logging, temp-file cleanup)" | ANALYSIS | Gate production exposure on them. Set explicit production values for the export ticket lifetime and redemptions and the storage budget and reserve (no upper ceilings exist today); decide production sizing (synchronised-table cache and transient budgets, export storage, worker and CPU count) with one representative large-recording check on the target hosting; the owner performs the two read-only VPS checks (does the reverse proxy log the export-ticket URL path; are temporary export files cleaned on the host). The dark main integration is not blocked by it | **Production exposure only** |
| **D-7** | "Risk acceptance or verification for: real Excel, headed Safari/iOS, clipboard permission prompts, screen reader, the time-zone database skew, the measurement-side awareness (G-2)" — G-2: the Table shows recorded values with the channel's own unit and states no primary / secondary measurement-reference side | UAT | Owner checklist during the S8 / S9 UAT on DEV: open exported CSV / XLSX and pasted timestamps in real Excel; try the Table in headed Safari and on iOS; observe the clipboard permission prompt in each browser; a screen-reader pass over status messages, grid, selection and copy; note that a pasted and an exported timestamp may differ in wall-clock digits where the browser's and the backend's time-zone databases disagree (the instant is identical); decide whether the missing measurement-side cue is acceptable. Any item not run is recorded as an accepted risk | **Before main integration** (the UAT checklist), re-confirmed **before production** |
| **D-8** | "The release-validation gate of section K, its acceptance criteria and escalation rules" — section K: per approved correction targeted tests only; after each integration step focused tests; **one** comprehensive release-level validation on the final coherent candidate (full backend suite once; the full Table browser suite plus the calibration, Recording Info, Waveform calibration-icon and Split View specifications on Chromium, Firefox and WebKit, one engine at a time; the nominal-frequency Recording Details specification in an environment that can upload its fixture), with CI on the same commit; results attributed to commit and production-tree hashes; failures classified (genuine regression, test defect, environmental, documented intermittent) with none silently excluded. Acceptance: backend 0 failed with skips unchanged; browser 0 unexplained failures per engine; documented intermittents re-run in isolation and green; CI green on the exact commit; DEV smoke green. Escalation: any genuine regression, any Table / calculated-channel / export / synchronisation failure that is not a documented intermittent, or any new unexplained intermittent stops the gate and returns to the owner | ANALYSIS | Approve as written, with one addition already instructed: the gate includes the existing analogue processing, conversion and calculation workflows (Amendment 36) | **Before S9-3 — the single release-level validation** (so before main integration; not needed for a DEV UAT publication) |
| **D-10** | "Recorded intermittents (Waveform legend visibility, two WebKit selection assertions): schedule hardening or keep as documented debt" | DEFER | Keep as documented debt. They are test-timing sensitivities of existing assertions, reproduce on an unmodified baseline, and are not Table defects; at the release gate each first failure is still reported with its isolated re-run | **Deferrable** |

Needed for the **next S9 implementation stage**: none. Needed **before main integration**: D-7's checklist and D-8. Needed **before production exposure**: D-6 (and D-7 re-confirmed). **Deferrable**: D-3, D-10.

## 6. Recommended DEV publication instruction [PROPOSAL — not authorised, nothing done]

**Decision for the owner first.** Publishing S9 to DEV replaces the S8 candidate that is under owner UAT and clears the ephemeral DEV workspace state (uploads must be repeated). Choose: (A) **wait** until S8 UAT concludes, reconcile any accepted corrections, then publish S9 once (recommended: one deployment, no interrupted UAT); or (B) publish S9 now, accepting that S8 UAT continues on S9 (S9 contains S8 unchanged plus S9-1 and S9-2).

If authorised, the instruction would be:
1. **Freeze the candidate**: the branch tip after any S8 UAT reconciliation; record its SHA and the two production-tree hashes above (they change only if a reconciled correction touches production files).
2. **Final publication scan** with the corrected scanner over the exact push set: `origin/uat/dev-table-s8-20261212..<candidate>` (and `origin/main..<candidate>` for the integration view), deny-list from the private directory, `--baseline origin/main`; classify each result against the remote refs (`git rev-list --remotes`) as inherited or newly introduced; expect only the three accepted labels; any new, unresolved or `unassessable-binary-content` finding stops the publication.
3. **Dry-run push** of one reference only, then push the candidate to a **new** branch `uat/dev-table-s9-<date>` (never to `main`, never to an existing UAT branch).
4. **CI** (mandatory) must be green on that exact SHA.
5. **Deploy**: dispatch *Deploy Powerwave* with `target=dev` and `ref=uat/dev-table-s9-<date>` (no PROD target, no workflow change, no VPS edit). `compose.dev.yaml` from that ref carries `TABLE_PAGE_DEFAULT_ENABLED: "1"`; `compose.prod.yaml` and `compose.yaml` do not.
6. **Verify** on DEV: `/health` version equals the SHA; `config.js` carries `environment: "development"` and `tablePageDefault: true`; the frontend assets and OpenAPI are served; the existing 28-check smoke script plus: the main **Table** entry opens the redesigned page, **Table (legacy)** opens the legacy view, Split View shows its table, an export and a calculated-channel window work.
7. **Rollback**: dispatch the same workflow with `ref=uat/dev-table-s8-20261212` (`13445c3`); older reference `uat/dev-table-s7-20261212` (`09e1967`). Do not revert `main` (a push to `main` auto-deploys DEV, D-9).
8. **Owner UAT** on DEV (including D-7's checklist items that can be run there); closure documentation after the owner's result.

## 7. Not done (by instruction)

No push, deployment, main merge, PROD or VPS change; no integration of IC01, IC03, Floating Cards or other lines; no UI/UX refinement; no cosmetic or navigation change; no further scanner or ownership refactoring; no comprehensive regression; no history rewrite or evidence removal.

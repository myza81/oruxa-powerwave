# Table Page Redesign — S9-2: DEV default Table exposure, DEC-222 scanner hardening, historical evidence review (2026-12-13)

**Status: S9-2 COMPLETE LOCALLY — awaiting owner review. Nothing was pushed, merged or deployed; the live DEV environment, PROD, workflows and VPS infrastructure are unchanged; the DEV configuration is prepared in the branch and is applied only when the owner authorises a DEV deployment of it. S8 owner UAT is still pending, and S9-1 acceptance is not S8 acceptance.**

Authority: the owner's instruction of 2026-12-13 ([DEC-221 Amendment 36](DECISIONS.md)). Labels: **[FACT]** verified here; **[DECISION]** owner-approved; **[DELEGATED]** an implementation choice under that approval, open to review; **[PROPOSAL]**; **[OPEN]**. No recording identifier, workstation path, private term or deny-list location appears in this record (DEC-222).

## 1. Identities [FACT]

| Item | Value |
|---|---|
| Branch / worktree | `feature/table-s9-final-hardening` (own worktree) |
| Accepted S9-1 | code `e3cc354`, documentation `0528e4e`; trees `backend/app` `5a889e969e4a756bb77edf6e8f572e7eb63ddf3f`, `frontend` `497d8d1e5fbb6c2a7b6f2a8658943511a1f784a8` (verified at the start of S9-2) |
| S9-2 candidate | see section 9 (the commit identifiers and production-tree hashes are stated there because a commit cannot contain its own hash) |
| Deployed S8 candidate | `uat/dev-table-s8-20261212` = `13445c37a42ac689a01ab545a5cb50c0a7203f7b` (remote head re-verified; **no S8 UAT correction exists yet to reconcile**) |
| `origin/main` | `930c782` (fetched; unmoved) |
| Rollback references | all UAT branches S3 to S8 untouched; current rollback = `uat/dev-table-s7-20261212` (`09e1967`) |

## 2. DEV default Table exposure [DELEGATED implementation of the owner's D-2]

**Behaviour.** On DEV the main sidebar entry **Table** opens the redesigned standalone Table; the legacy Table is the entry **Table (legacy)** directly beneath it. Everywhere else the application is exactly what it was.

| Configuration | Sidebar entries | Table opens |
|---|---|---|
| default closed (PROD, CI, local file serve, any environment without the variable) | `Table` (legacy; id `mainNavTableBtn`) | the legacy Table view of the Waveform page |
| `featureFlags.tablePageDefault` (DEV) | `Table` (redesigned; id `mainNavTablePageBtn`), then `Table (legacy)` (id `mainNavTableBtn`) | the standalone Table page / the legacy view |
| explicit `featureFlags.tablePage` or `?tablePage=1` only (S1, unchanged) | `Table` (legacy), then `Table (preview)` | legacy / the standalone page |
| both | the default arrangement (no duplicate entry) | as the default |

**Mechanism (the smallest that fits the existing authorities).**
* `frontend/docker-entrypoint.d/10-powerwave-config.sh` — the existing runtime-configuration authority — reads `TABLE_PAGE_DEFAULT_ENABLED` (explicit 1 / true / yes, trimmed, case-insensitive) and emits `tablePageDefault: true`, appended after the other flags so the existing output is byte-identical when it is unset. **It is accepted only for `ENVIRONMENT=development`; any other environment that carries it (production, staging, test, a mis-spelt value) makes the container refuse to start and write nothing** — the same rule and message shape as the nominal-frequency control (NF-3I), so a copied environment file can never change another environment's navigation.
* `compose.dev.yaml` — the existing DEV overlay, the file `scripts/deploy.sh` selects as `compose.${TARGET}.yaml` — sets `TABLE_PAGE_DEFAULT_ENABLED: "1"` on the **frontend** service only. `compose.yaml` and `compose.prod.yaml` do not mention it.
* `frontend/table-page.js` reads the flag from `window.POWERWAVE_CONFIG.featureFlags` only — **never from the page URL** — through one new function `wwTpDefaultEnabled()`; the existing release gate treats it as "the page is available"; `wwTpCreateNavEntry(asDefault)` inserts the redesigned entry before the legacy one, labels it "Table", and relabels the legacy entry "Table (legacy)". The legacy entry keeps its id, its click handler (`shellSetCurrentPage("waveform")` then `shellSetActiveView("table")`) and its highlight logic. `index.html` is **not changed**: its static markup, and so every other environment's DOM, is untouched. No CSS, no hostname, no new configuration architecture.

**Legacy fallback.** A visible, labelled navigation entry — keyboard-focusable like every other entry, with its text as the accessible name and as the tooltip — rather than a hidden URL: it is discoverable for comparison, needs no knowledge of a parameter, and is plainly different from "Table". Rollback without a redeploy is not offered (clearing the variable and restarting the frontend container restores the previous navigation).

**Preserved [FACT, tested].** PROD default behaviour (no flag, no entry); Split View and its read of `GET /sources/{id}/table`; the legacy Table implementation and API; the explicit `tablePage` / `?tablePage=1` behaviour; the page's "hide, don't destroy" navigation and state restoration; environment isolation.

**Other routes to the legacy Table [FACT, not changed].** The only route into the legacy view is the legacy entry; Split View is a different view of the Waveform page and keeps its own table pane.

**Required DEV deployment configuration [PREPARED, NOT APPLIED].** None beyond deploying a ref that contains `compose.dev.yaml` with the added line — the deployment workflow already selects that overlay. Nothing is to be edited on the VPS. To restore the previous DEV navigation: remove the line (or deploy the S8 ref). The variable must not be added to any production or shared environment file; if it is, the frontend container will refuse to start, which is the intended failure.

### 2.1 Validation (targeted) [FACT]

| Set | Result |
|---|---|
| `test_frontend_table_page_default_s9.py` (entrypoint flag matrix: unset, every non-affirmative value, the affirmative variants, default environment, six refusal environments, production unchanged, flag order, strict boolean; compose isolation; static wiring: URL-independence, the explicit gate kept, order and legacy id / behaviour, a single reader) with `test_frontend_entrypoint.py` and `test_frontend_table_page_shell.py` | 113 passed (the shell test's two guards were adapted: "tablePage" may now appear in the entrypoint and compose files only as part of `tablePageDefault` / `TABLE_PAGE_DEFAULT_ENABLED`; the explicit preview flag is still emitted by no deployment) |
| `browser-tests/table-page-default.spec.js` (11 tests: entries and order; the main entry opens the page and is marked current; the legacy fallback both ways, repeated; navigation and state restoration; Split View with a request to the legacy endpoint; `?tablePage=1` adds no duplicate; the default is not switchable from the address; no flags / production; the S1 preview unchanged both by flag and by address) | **11 passed on Chromium, Firefox and WebKit** |
| Existing specs that touch the Table entry (`table-page-shell`, `event-reconstruction`, `calculator`, `channel-presentation-propagation`, `waveform-top-toolbar-migration`) | 74 passed (Chromium) |

Not run (Amendment 16): the comprehensive browser suite; the DEV-only path in a container (no Docker here) — the entrypoint was exercised with a real `sh`, which is what the container runs.

## 3. DEC-222 scanner hardening [DECISION: legitimate safeguard defect; DELEGATED implementation]

**Defect (recap).** The scanner read added lines through `git show`, which prints none for a file git classifies as binary, including a text document with one stray NUL byte (eleven historical versions of `HANDOFF.md`).

**Correction (`scripts/publication_confidentiality_scan.py`).** Everything git presents as text is scanned exactly as before. Added: for every file version a commit adds or modifies that git classifies as binary, the blob is read and assessed:
* *text with stray NUL bytes* (strict UTF-8 after removing the NULs; at most 16 NULs or 1 % of the bytes) or *UTF-16 text* → scanned in text mode (added lines for the former, the whole version for the latter) and listed as `TEXT-IN-BINARY` so the event is visible;
* *genuine binary data with a declared evidence suffix* → listed as `BINARY` for the provenance review, as before (and a declared suffix whose content is really text is scanned, not trusted);
* *genuine binary data with any other suffix* → a finding `unassessable-binary-content`, exit status 1 and the line `PUBLICATION CLEARANCE REFUSED`: such content cannot be assessed, so it is never silently skipped.

Also hardened, found while testing: (a) a content line that begins like a diff header (for example one starting with `++`) was skipped — the added-line parser is now hunk-aware; (b) renames are shown as delete plus add so a renamed file's name and content are scanned; (c) **a path that contains a private term or a local user name was printed verbatim** in the output and in every finding of that file's lines, contradicting the scanner's own promise never to print matched text — every printed path now has deny-list and generic matches replaced by their rule label.

Unchanged and tested: the ten generic rules, the self-test, deny-list matching, commit-message and file-name scanning, the baseline separation of inherited and new terms, and the fail-closed refusals (missing, unreadable, empty deny-list → exit 2; no list at all → exit 2 unless `--no-private`, which says it is not a full check).

**Regression evidence** — `backend/tests/test_publication_scanner_s9.py`, 28 tests on throw-away repositories with a made-up term (no real deny-list is read, and each test asserts the term is never printed): ordinary text; text with a stray NUL (git's own output shown to contain no lines — the weakness); a term split by a NUL; a historical add-then-remove commit; only-added-lines (no inherited repeat); UTF-16; baseline separation; genuine PNG-like evidence listed and not misreported; unknown-suffix binary refused; a declared suffix hiding text; empty file; the three refusals and the `--no-private` path; the built-in self-test, the rule set and `assess_blob`; path masking. Mutation check: skipping the new binary pass fails 10 of them.

### 3.1 The corrected scanner against the local history [FACT]

Run against `origin/main..HEAD` (`930c782`..`0528e4e`, **142 commits**), private deny-list (922 terms), baseline `origin/main`; the output is kept in the private evidence directory.

* **251 findings in 83 commits.** By kind: 224 are the **three project / governance labels** (line, commit-message and file-name hits), and **27 are generic local-path matches** (13 drive-absolute, 8 Windows-user-profile, 6 Unix-home) — **all 27 in one already-published commit** (the S5a-0 record, on five remote branches), in `HANDOFF.md`, whose lines are present verbatim in `origin/main`. No other generic rule matched; **no `unassessable-binary-content` finding**.
* **11 binary-classified text versions** (all `HANDOFF.md`) are now scanned in text mode and reported (`TEXT-IN-BINARY`), where the earlier run could not read them. 51 declared-evidence PNG versions are listed for the provenance review as before.
* **Inherited versus newly introduced.** 78 of the 83 commits with findings are already reachable from remote branches (inherited). The 5 local-only commits (the S8 deployment record, the two S9-0 commits and the two S9-1 commits) carry **only the decision-identifier label** that every published slice already carries: **no new term, no generic-rule match, no unassessable content is newly introduced**. The 27 path lines are inherited from `main`.
* The scan's exit status is 1 (findings) by design; clearance remains with the owner.

## 4. Historical evidence review (private; sanitised summary) [FACT]

The detailed register is in the private evidence directory. **All 51 PNG versions** (48 distinct paths; three paths exist in two versions) have now been **viewed individually**, in addition to the generator evidence (each is produced by a specification that declares synthetic fixtures — a generated COMTRADE or a deterministic endpoint stub — and none of the specifications that read the private reference directory writes into these folders).

* **Confirmed synthetic / non-confidential: 51 of 51.** Neutral labels only (`STN_A`, `STN_B`, `STN_M`, `V1` / `V2` / `I1`), synthetic sine and ramp values, fixture dates, layout filler marked "not recording data"; the S1 images carry a random per-session workspace UUID of the test application. No recording identifier, real waveform, local path or sensitive metadata was observed; no PNG carries metadata chunks.
* **Unresolved or sensitive: 0.** Remaining uncertainty is only that no generation manifest was captured at the time (documentary, not content).
* **The 26 previously authorised items** (S1 13, S2a 4, S2b 9): covered by the owner's decision of 2026-12-05/06 keeping the synthetic evidence. Recommendation: retain unchanged; the owner confirms at the gate.
* **The 25 items requiring explicit owner authorisation** (S4: 22 paths, three of them in two versions): the slice's records state that all are synthetic and the review now confirms it from the content, but **no explicit owner authorisation is on record** (and none is inferred from publication or from the generator evidence). Recommendation `[PROPOSAL]`: the owner authorises their retention on the strength of this review, or orders their withdrawal from future branches (not from published history).
* **The three historical terms** — project / governance labels (a slice-file prefix, a slice-range label and a decision identifier), not identifiers of any recording, site, recorder or person. Recommendation `[PROPOSAL]`: accept as harmless labels, **category 1 (already published)**, and remove them from the deny-list's blocking set (or baseline them) so they stop generating noise; no history change.
* **The 27 historical local-path lines** — generic local-path matches (13 drive-absolute, 6 Unix-home, 8 Windows-user-profile) in `HANDOFF.md`, present verbatim in `origin/main` and at the tip, never visible to the earlier scans. They are **inherited** (already public in `main`), **not newly introduced**. Recommendation `[PROPOSAL]`: redact them in a future documentation commit (forward-only; the published history keeps them) if the owner considers the user and drive names sensitive; otherwise accept. The scanner now sees such files, so any future introduction would be caught.
* **The gate is NOT cleared.** The scanner's completion, this review and the recommendations above are separate from the owner's clearance.

## 5. Remaining owner decisions — exact S9-0 wording

Approved so far: D-1, D-2, D-4, D-5, D-9 (Amendment 35). **Still unresolved — not inferred:**

| Id | Original S9-0 wording | Mode | Recommended disposition | Needed before |
|---|---|---|---|---|
| D-3 | "Legacy retirement policy: retire nothing in S9; decide whether Split View migrates off `GET /sources/{id}/table` (feature work) and the three parity points of section E" | DEFER | defer past S9; nothing is retired | can be deferred |
| D-6 | "PROD readiness gates: production values for ticket and budget settings; production sizing; the VPS read-only checks (proxy ticket logging, temp-file cleanup)" | ANALYSIS | gate PROD exposure on them | production exposure only |
| D-7 | "Risk acceptance or verification for: real Excel, headed Safari/iOS, clipboard permission prompts, screen reader, the time-zone database skew, the measurement-side awareness (G-2)" | UAT | owner checklist during S8 / S9 UAT; unverified items recorded as accepted risks | before main integration (UAT checklist); re-confirmed before production |
| D-8 | "The release-validation gate of section K, its acceptance criteria and escalation rules" | ANALYSIS | approve as written (now also covering the analogue processing, conversion and calculation workflows, Amendment 36) | before S9-3, the single release-level gate |
| D-10 | "Recorded intermittents (Waveform legend visibility, two WebKit selection assertions): schedule hardening or keep as documented debt" | DEFER | keep as documented debt | can be deferred |

## 6. Remaining blockers and recommended next action

* **Blockers to main integration (unchanged in kind):** the confidentiality gate (owner clearance of section 4); the `frontend/index.html` reconciliation of the independent lines (after the UI/UX refinement, per D-4); the single release-level validation (after D-8); D-7's checklist. **None blocks the next S9 step.**
* **Recommended next action `[PROPOSAL]`:** (1) owner review of S9-2; (2) when S8 owner UAT concludes, reconcile any accepted corrections into this branch; (3) on the owner's authorisation, publish the S9 candidate through a dedicated `uat/dev-table-s9-*` branch (rollback reference: the S8 UAT branch) so that the DEV configuration of section 2 takes effect with that deployment; (4) owner UAT of the DEV default; (5) then the dedicated Table UI/UX refinement per D-4.

## 7. Notes

* The browser-test `node_modules` junction used to run the specifications in this worktree is untracked and ignored.
* The visible text of the redesigned page still contains preview-stage wording in places (for example in empty states); no cosmetic or wording change was made (not authorised); listed for the UI/UX refinement.

## 8. Not done (by instruction)

No push, deployment, main merge, PROD or VPS change; the DEV configuration was not applied; no unrelated line integrated; no comprehensive regression; no UI/UX refinement; no history rewrite or evidence removal.

## 9. Exact candidate identities

* **S9-2 implementation commit `8176a4b`; production trees:** `backend/app` `5a889e969e4a756bb77edf6e8f572e7eb63ddf3f` (**unchanged from S9-1**) and `frontend` **`190600250c67302ae7f890f25807795439b95dec`** (was `497d8d1e5fbb6c2a7b6f2a8658943511a1f784a8`; S9-2 changes `frontend/table-page.js` and `frontend/docker-entrypoint.d/10-powerwave-config.sh` only; `index.html`, CSS and every other file are untouched). `compose.dev.yaml` and the scanner script are outside both trees. The documentation commit follows `8176a4b` on the branch.
* **Files changed by S9-2:** `frontend/table-page.js`, `frontend/docker-entrypoint.d/10-powerwave-config.sh`, `compose.dev.yaml`, `scripts/publication_confidentiality_scan.py`, `backend/tests/test_frontend_table_page_default_s9.py`, `backend/tests/test_frontend_table_page_shell.py` (two guards adapted), `backend/tests/test_publication_scanner_s9.py`, `browser-tests/table-page-default.spec.js`, and the project-memory records.

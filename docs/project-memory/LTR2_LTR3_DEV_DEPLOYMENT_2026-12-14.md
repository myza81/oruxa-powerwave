# LTR-2 / LTR-3 DEV deployment record and final legacy-retirement owner UAT handoff (2026-12-14)

Status: **DEPLOYED TO DEV; final legacy-retirement owner UAT ACCEPTED on `a964f1f` (2026-12-14, [DEC-221 Amendment 47](DECISIONS.md)); the Table redesign workstream is CLOSED** (see [TABLE_PAGE_REDESIGN_FINAL_CLOSURE_2026-12-14.md](TABLE_PAGE_REDESIGN_FINAL_CLOSURE_2026-12-14.md)). Authority: [DEC-221 Amendments 45 and 46](DECISIONS.md); implementation record [LTR2_LTR3_LEGACY_TABLE_RETIREMENT_2026-12-14.md](LTR2_LTR3_LEGACY_TABLE_RETIREMENT_2026-12-14.md). This record is local (not pushed), so the deployed commit stays the tip of the published branch. *(Reconciled 2026-12-14: accepted; closed.)*

## 1. Identity

| Item | Value |
|---|---|
| Deployed commit | `a964f1fed819fc4d382bcff36feb05dbd11446ef` on **`uat/dev-ltr23-20261214`** (the dedicated final legacy-retirement UAT branch) |
| Production trees | `backend/app` `f2c136b9f286965d37664e9f8f07a2afd7dae835`; `frontend` `5a8f458ffbd16202c1d6dfb87353b27f7105a91d` (accepted LTR-1 baseline: `5a889e969e4a756bb77edf6e8f572e7eb63ddf3f` / `668efea4e16469e16a29fd8ce0679ff2e9c98379`) |
| Commits since the accepted LTR-1 candidate (9; oldest first) | `b3ac0204` LTR-1 deployment record (local until now) · `8db83a5e` LTR-1 closure / Amendment 45 · `e64e2c88` frozen golden vectors · `7b12326e` committed COMTRADE fixture added · `2f447289` **LTR-2** · `0df4dd64` golden-oracle correction · `f3c9d52e` **LTR-3** · `856c3329` repository-form hashing and a stale comment · `a964f1fe` implementation record and Amendment 46 |
| Publication scan (corrected DEC-222 scanner, private deny-list, fail closed; range `origin/uat/dev-ltr1-20261213..a964f1fe`, baseline the same ref) | **9 commits, 0 findings**; 12 distinct deny-list terms are already public in the baseline tree (generic words; not findings); 2 binary items listed (the generated `comtrade_absolute.cfg` / `.dat`) and 7 binary-classified text files scanned in text mode (nothing unassessable). **Provenance:** all seven generated inputs were regenerated from `gen_inputs.js` and are byte-identical to the committed blobs (7 / 7); no actual recording or confidential evidence is in the range |
| Exclusions proven | none of IC01, IC03, the Calculated Channels UI branch, the original floating-cards commits or the Table S0–S3 originals is an ancestor of the candidate; no `calculated-channels-*` file or `ccEditor` appears in the range; Codex's worktrees untouched |
| CI (exact SHA) | run `49143390917`: *Backend tests* and *Validate Compose overlays* **succeeded** |
| Deployment | *Deploy Powerwave* run `49144734896`, `target=dev`: *Backend tests* gate and *Deploy to dev* **succeeded** |
| DEV identity | `/health` `git_sha` = the candidate, environment `development`; `config.js` `buildVersion` = the candidate, `tablePageDefault: true`, no retired flag; 19 of 19 deployed frontend assets byte-identical to the committed blobs |
| API smoke (curl, synthetic; `smoke_ltr23.py`) | **16 / 16**: identity and configuration; assets; the served frontend has no legacy Table, one gate, the page-entry guard, Split View's relocated helpers; OpenAPI has no `GET …/table` and no `SourceTableOut`, the three retrieval endpoints remain; PROD config and health unchanged; and an **on-DEV golden check** — five recordings (COMTRADE absolute, Time-of-Day crossing midnight, irregular elapsed, duplicated timestamps, units / quantities / a non-finite cell) imported through the supported paths, 94 scenarios of `table-range → table-nearest → table-window` equal to the frozen legacy answers (offset, window rows, every value, row times to 1 ns), and `GET …/table` answers 404 for each |
| Live browser (Chromium, synthetic recording uploaded through the UI; `dev_browser_ltr23.js`) | **12 / 12**: exactly one "Table" entry after Event Reconstruction (no legacy / preview); no `#viewTable`, `#mainNavTableBtn` or `wwTable` on the live page; Recording Details and Waveform cards (12 px radius, adaptive pane height); the redesigned Table opens through normal navigation with native values equal to the generator and keeps its state across Waveform; Split View fills from `table-range` / `table-window` inside the plots card with the frozen header text and the recorder-clock time, no legacy request, no message; the live endpoint answers 404; no page errors |
| PROD / main | unchanged (PROD `/health` skeleton, no flags; `main` `930c78243fbb34d6e2840ab2d77bbcc2304fd1ae`) |
| UAT URL | https://dev.powerwave.oruxa.uk (API https://api.dev.powerwave.oruxa.uk) |
| **Rollback** | dispatch *Deploy Powerwave* `target=dev` with ref **`uat/dev-ltr1-20261213`** (`8eb0d0a8ec1f14c2ea595eeaffa1c3e891b9cae2`, the accepted LTR-1 candidate); older accepted references: `uat/dev-consolidated-20261213` (`ed313b6`), `uat/dev-table-s9-20261213` (`c8b5b74`), `uat/dev-table-s8-20261212` (`13445c3`), `uat/dev-table-s7-20261212` (`09e1967`); never revert `main` |

The deployment is DEV-only and follows the existing ephemeral workspace lifecycle: **the workspace is empty after deployment — upload your own recording first.**

## 2. Not claimed

* **Closed-gate behaviour on DEV:** DEV always has the gate open, so the closed state cannot be observed there. It is covered by the entrypoint matrix, the static guards and the browser specifications of the gate (record section 4) and by the PROD configuration check above (no flag).
* **Browser specifications in CI:** mandatory CI is the backend tests and Compose validation; the Split View adapter checks run locally (Chromium, Firefox, WebKit subsets) and in this UAT.
* Cross-browser owner UAT, Safari, iOS, Excel; one WebKit specification (`waveform-floating-cards.spec.js:742`) fails on the LTR-1 baseline too and was not investigated; your own recordings; the unrelated RMS, Nominal Frequency and Timestamp Display acceptance items; calibration reassessment; UI/UX refinement.

## 3. Final legacy-retirement owner UAT checklist

(Also in the implementation record, section 10.)

1. **Navigation.** Recording Details, Waveform, Event Reconstruction, **Table** (once), Calculated Channels, Analysis, Compliance, Calculator. No "Table (legacy)", no "Table (preview)".
2. **Redesigned Table.** *Table* opens the standalone page; activate channels; native values, per-table time controls, export, copy and the synchronised mode behave as you accepted them; leaving for Waveform and returning keeps the page's state.
3. **Split View.** Waveform → show channels → cursor mode → Split View: the table, the cursor row, zoom / pan, a time reference (BEN: seconds ↔ UTC), the failed-refresh message (go offline) and the refusal message are as you accepted in LTR-1; headers read "name (unit, quantity)".
4. **Retired pieces.** The old Table view cannot be reached by any button; nothing in the application asks for it.
5. **Floating Cards and Waveform.** Recording Details and Waveform cards, adaptive pane height, annotations, themes and widths as accepted.
6. **Alias display (one deliberate difference).** After renaming a channel on the Waveform page, the Table page shows the alias as the column header (identity stays canonical), as every other consumer does; the retired legacy view showed canonical labels.

*Silence is not acceptance.*

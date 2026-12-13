# Table Page Redesign (S0–S9) — core redesign closure (2026-12-13)

Status: **CLOSED — accepted by the owner.** Authority: [DEC-221 Amendment 39](DECISIONS.md). This record closes the S0–S9 engineering slices. It is **not** a main-integration or production-release approval.

## 1. Owner acceptance (verbatim)

> "Consolidated S8 and S9 owner UAT passes on candidate c8b5b74. I accept the core Table page redesign. Additional findings: None."

Recorded as **passed**: the consolidated S8 + S9 owner UAT, and every area of the consolidated checklist in [TABLE_PAGE_REDESIGN_S9_DEV_DEPLOYMENT_2026-12-13.md](TABLE_PAGE_REDESIGN_S9_DEV_DEPLOYMENT_2026-12-13.md) section 5 — normal Table navigation without a preview URL; the legacy fallback; Split View; calculated-channel grouping and activation; independent and synchronised calculated values; exploratory and unavailable results; copy and export; real Excel and normal-browser clipboard; the calibration-warning relocation; the rectangular-selection correction; representative performance; and existing Waveform and analogue behaviour. (The owner's message refers to "11 acceptance areas"; the checklist as issued had 12 numbered items. All items are recorded as passed under the owner's statement; if the owner counts the areas differently this is the place to correct it.) Standalone S8 UAT, which was transferred into this UAT, is therefore **passed**.

## 2. Accepted baseline

| Item | Value |
|---|---|
| Deployed and accepted commit | `c8b5b7420e46f70fa726e5f96bc48bed2a87d155` |
| Published, preserved branch | `uat/dev-table-s9-20261213` (not modified, not redeployed) |
| `backend/app` tree | `5a889e969e4a756bb77edf6e8f572e7eb63ddf3f` |
| `frontend` tree | `190600250c67302ae7f890f25807795439b95dec` |
| Rollback references | `uat/dev-table-s8-20261212` (`13445c37a42ac689a01ab545a5cb50c0a7203f7b`); `uat/dev-table-s7-20261212` (`09e19671837ff0f0e4b2c4e7b681e2f9377bb7b6`) |

## 3. What the acceptance does and does not cover

* **Covers:** the redesigned Table's functionality as built and verified through S0–S9 (independent and synchronised tables, calculated columns, exports, clipboard, calibration display, S9-1 timestamp write protection, S9-2 DEV default exposure with the legacy Table and Split View preserved).
* **Does not cover (unchanged, still open):** merge to `main`; PROD exposure; the D-6 production-exposure gate (sizing, export budgets and admission, ticket configuration, reverse-proxy ticket logging, hosted temporary-file cleanup); the D-8 single comprehensive backend + three-engine browser gate on the final integrated candidate; the final DEC-222 main-integration confidentiality gate and the independent historical-confidentiality workstream; explicit owner risk acceptance or verification for the items below before `main` integration and production exposure.
* **Verification status after UAT:** real Excel and normal-browser clipboard are now owner-verified (UAT passed). **Still unverified:** headed Safari, iOS, screen-reader behaviour (not converted into accepted risks); Firefox / WebKit against DEV.
* **Retained limitations:** shared-block timestamp write protection is not absolute immutability (analogue channels sharing the pandas block are read-only; documented residuals); the browser / backend time-zone-database discrepancy; the recorded intermittents (Waveform legend visibility, two WebKit selection assertions) as documented debt (D-10); legacy retirement deferred (D-3).
* **Moved to the TUX exercise:** the missing measurement-side cue in the Table (UX-004).

## 4. Next

The dedicated Table UI/UX refinement (designation **TUX**) is authorised as a separate exercise on an isolated worktree; TUX-0 is an assessment only. See [TABLE_UX_REFINEMENT_TUX0_2026-12-13.md](TABLE_UX_REFINEMENT_TUX0_2026-12-13.md) once produced, and Amendment 39.

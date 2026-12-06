# Table Page Redesign — S4 Closure: Owner Acceptance and UAT-002 (redundant timezone label removed)

Date: 2026-12-06. Branch `feature/table-s4-uat-cosmetic-01-20261206`, cut from the published S4 candidate `uat/dev-table-s4-20261206` @ `4db7cd9`
(local commit; nothing pushed, merged or deployed). Governing decisions: [DEC-221 Amendment 6](DECISIONS.md#amendment-6-2026-12-06-slice-s4-closure--s4-owner-uat-passed-uat-002-approved-redundant-timezone-label-removed-from-the-per-table-toolbar),
[DEC-221 Amendment 5](DECISIONS.md#amendment-5-2026-12-06-slice-s4--s3-owner-uat-passed-uat-001-approved-table-toolbar-architecture-revised-to-per-table-controls-s4-authorised),
[DEC-222](DECISIONS.md#dec-222--publication-confidentiality-owner-recordings-and-recording-derived-evidence-are-private-by-default).
Parent record: [TABLE_PAGE_REDESIGN_S4_2026-12-06.md](TABLE_PAGE_REDESIGN_S4_2026-12-06.md).

## A. Owner acceptance

The owner confirmed (2026-12-06) that the S4 UAT **passed**, including Time Range and Go to Time, and approved one minor cosmetic refinement
(**UAT-002**) before closure. No further dedicated owner UAT is required for UAT-002 provided the focused verification below passes. Verdict on the
S4 UAT: **PASS** (owner). Verdict on UAT-002 verification: see section D.

## B. UAT-002 — what changed

Principle (owner): no redundant metadata within one card. Each recording table's Time Range toolbar showed the time-basis label (the display timezone,
e.g. `Asia/Kuala_Lumpur`; `Time of day` or `Elapsed (s)` for the other bases) beside Reset. The same information is stated under the Timestamp column
header (`2026-03-06 · Asia/Kuala_Lumpur`, `Time of day · no date`, `Elapsed (s) · clock unverified`), which stays.

| File | Change |
|---|---|
| `frontend/table-time.js` | removed the `<span class="ww-tp-time-basis" data-role="basis">` from the toolbar markup, its entry in the per-table `refs`, and its two writes (`textContent`, `title`) in `wwTpTimeSync` |
| `frontend/table-page.css` | removed the `.ww-tp-time-basis` rule. No spacing remains: the range group is a flex row with `gap`, so the removed element leaves no margin or padding behind |
| `browser-tests/table-s4-time-controls.spec.js`, `table-s4-lifecycle.spec.js` | the four assertions that read the toolbar label now assert it is absent (`toHaveCount(0)`) and, where the header is correct, that the Timestamp header names the zone / `Time of day` / `Elapsed (s) · clock unverified` |
| `backend/tests/test_frontend_table_time_s4.py` | one static guard: neither `table-time.js` nor `table-page.css` contains `ww-tp-time-basis` or `data-role="basis"` |

Applies to every table regardless of the number of selected channels or recordings (the markup is per table; there is no conditional).

**Deliberately not changed (owner's list):** timestamp interpretation and conversion, the shared timestamp authority (`wwDisplayTimezone`, DEC-122 /
DEC-220), the Timestamp header (code and content), Time Range, Apply, Reset, Go to Time, sample selection and navigation, layout and scrolling, any
engineering value. The From / To / Go to Time inputs keep naming the basis in their placeholders and accessible labels (`From (Asia/Kuala_Lumpur)`), and the
Go to Time popover keeps its `Time (…)` label: those are different surfaces and were not part of the instruction.

## C. Finding reported, not changed (change governance)

> **Resolved 2026-12-06 by UAT-003** ([TABLE_PAGE_REDESIGN_S4_UAT003_2026-12-06.md](TABLE_PAGE_REDESIGN_S4_UAT003_2026-12-06.md)). Verification found the stale header was one of
> three gaps (the rows and the missing render trigger too); the text below is the original report and is kept unchanged.

**Issue.** After the display timezone changes while a Table page exists, the Timestamp header keeps the zone it was first drawn in.
**Evidence.** `wwTpGridUpdateTimeHeader` returns early when the metadata object is unchanged (`table-grid.js:376`, `if (meta === grid.metaSeen) return;`); the
header text comes from `wwTpFmtTimeline(meta).headerSub`, which is zone-dependent. A browser test that set `POWERWAVE_CONFIG.displayTimezone = "UTC"` and
called `wwTpTimeRefreshAll()` found the From / To boxes rewritten in UTC while the header still read `2026-03-06 · Asia/Kuala_Lumpur`. This is S3 / S4
behaviour that existed before UAT-002; the toolbar label used to mask it by updating correctly.
**Impact.** Narrow (a display-timezone change without a reload, with a Table page already built), but the header is now the only zone indicator in the
card, so a stale header would be the only — wrong — indicator.
**Proposed solution (not implemented; needs approval, because the owner excluded the header and the shared timestamp presentation):** key the early return on
`meta` **and** `wwDisplayTimezone()` (one comparison), so the header is redrawn when either changes; add one browser assertion.
**Benefits / risks / expected impact.** Header always matches the cell text; risk is limited to one function; no data, interpretation or API change.
The one test assertion that exposed it was removed from this change (not weakened elsewhere) and is recorded here instead.

## D. Verification

Environment: loopback, synthetic data only, Chromium, isolated ports (frontend 8102, backend 8200, `CORS_ORIGINS` set; the default ports were held by other
sessions' servers and were not touched). Two earlier focused attempts were discarded: the first was cut off by a command timeout; the second failed every test
(30 s timeouts) because the alternate frontend port was not in the backend's CORS list — an environment fault, not a code result.

| Check | Command (from the directory) | Result |
|---|---|---|
| Redundant toolbar label removed (absolute, elapsed, Time-of-Day; initial state, timezone change, lifecycle) | `browser-tests`: `playwright test table-s4-time-controls table-s4-lifecycle` | passed |
| Header keeps the correct zone / basis | same specs (header assertions) | passed |
| Light and dark themes (toolbar tokens, no hard-coded colour), responsive wrap at 1,100 and 520 px, no horizontal overflow, no layout change | `table-s4-toolbar`, `table-s4-uat001-gridlines` | passed |
| Focused S4 set, final tree | `playwright test table-s4-time-controls table-s4-lifecycle table-s4-toolbar table-s4-uat001` | **79 passed, 0 failed** (78 in the full pass plus the corrected timezone test re-run alone) |
| Static / backend S4 guards | `backend`: `pytest tests/test_frontend_table_time_s4.py test_frontend_table_uat001_gridlines.py test_table_time_service.py test_table_time_api.py` | **75 passed** (74 + the new guard) |
| Earlier Table suites (shell, S0 baseline, S2a, S2a Waveform golden, S2b, S3 viewer, S3 lifecycle) | `playwright test <those specs>` | **120 passed, 2 skipped, 0 failed** (the S4 UAT-001 gridline spec, 9 tests, is in the focused set above) |
| Full backend / full browser suites | not re-run: the change is two frontend lines and one CSS rule; the parent S4 results stand (17,681 / 411 / 0 and 2,158 / 24 / 8, the 8 being 7 known baseline + 1 known intermittent) | not re-run |

## E. DEC-222 and isolation

All fixtures synthetic. The change set touches `frontend/table-time.js`, `frontend/table-page.css`, three test files and documentation only; no shared
timestamp authority, importer, backend source, Waveform, `index.html`, the IC03 Calculated Channels integration worktrees or the paused Timestamp Display
Standardisation work. The untracked S5 plan and the P-1 assessment are separate artifacts.

## F. Verdict

**S4 CLOSED WITH CONDITIONS.** Owner UAT passed; UAT-002 implemented and verified. Conditions carried: (1) the Timestamp-header refresh on a display-timezone change
(section C) awaits approval; (2) Firefox / Safari, a Docker image build with asset HTTP verification, and the provisional 240 px minimum remain unverified or
provisional; (3) DEV still runs the pre-UAT-002 S4 candidate `4db7cd9` — publishing this change needs separate owner approval; (4) the S5 gates are open
([TABLE_PAGE_REDESIGN_S5_PLAN_2026-12-06.md](TABLE_PAGE_REDESIGN_S5_PLAN_2026-12-06.md)).

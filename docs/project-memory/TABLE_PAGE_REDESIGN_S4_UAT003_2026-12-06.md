# Table Page Redesign — S4 UAT-003: the Timestamp header and rows follow the display timezone

Date: 2026-12-06. Branch `feature/table-s4-uat-cosmetic-01-20261206` (local; nothing pushed, merged or deployed). Authorisation: owner instruction "Table Page — S4 Final
Correction and S5 Design Review" (2026-12-06), which accepts the S4 closure and UAT-002 and authorises a narrowly scoped correction of the stale Timestamp header
(reported in [TABLE_PAGE_REDESIGN_S4_UAT002_2026-12-06.md](TABLE_PAGE_REDESIGN_S4_UAT002_2026-12-06.md), section C). Governing decisions:
[DEC-221 Amendment 7](DECISIONS.md#amendment-7-2026-12-06-slice-s4-uat-003--the-timestamp-header-and-rows-follow-the-display-timezone), DEC-122, DEC-220 Amendment 1, DEC-222.

## A. Root cause (verified before the change — the reported cause was one of three)

The reported cause was the early return in `wwTpGridUpdateTimeHeader` (`if (meta === grid.metaSeen) return;`). Verifying it showed three independent gaps, all in the
Table grid's rendering invalidation:

| # | Gap | Evidence |
|---|---|---|
| 1 | **Header guard** keyed on the metadata object only. The header text (`wwTpFmtTimeline(meta).headerSub`) depends on the display timezone as well. | the new spec failed on the unmodified code: header stayed `2026-03-06 · Asia/Kuala_Lumpur` after the zone became UTC |
| 2 | **Row signature** (`columnsSig + "|" + wwTpDataVersion`) carried no timezone, so rows already drawn were skipped (`tr.__sig === signature`) and kept the old zone's text. A header-only fix would have made header and rows **disagree** (worse than the accidental consistency before). | with only gap 1 fixed, the already-drawn row 0 still read `10:05:00.123456` under a `UTC` header (observed, then fixed) |
| 3 | **No render trigger.** `wwTpTimeRefreshAll()` (the existing refresh hook, also called when the page is entered) re-synchronised only the toolbar controls and never queued a grid render, so with the page visible nothing redrew the grid. | code reading; the in-place-change tests need it |

The hidden-page case is covered by gaps 1 and 2: re-entering the page already re-ran the hook and the ResizeObserver, but both reached a header that returned early.

## B. The correction (frontend rendering invalidation only)

| File | Change |
|---|---|
| `frontend/table-grid.js` | the header guard is `meta === grid.metaSeen && timeline === grid.timelineSeen`, where `timeline = wwTpFmtTimeline(meta)` — the existing per-(metadata, timezone) cached object, which is rebuilt whenever the zone changes, so the grid never calls the zone authority itself; a per-grid `timeGen` counter increments when the timeline changes and is part of the row signature; new `wwTpGridRefreshAll()` queues a render of every grid |
| `frontend/table-time.js` | `wwTpTimeRefreshAll()` also calls `wwTpGridRefreshAll()` (one line) |
| `browser-tests/table-s4-uat003-timezone-header.spec.js` (new) | 7 tests, see section C |
| `browser-tests/table-s4-time-controls.spec.js` | the assertion omitted in UAT-002 is restored: after a zone change the header reads `2026-03-06 · UTC` and an already-drawn row is in UTC |
| `backend/tests/test_frontend_table_time_s4.py` | one static guard: keyed guard, signature generation, refresh hook; the grid contains no `wwDisplayTimezone`, `Intl.DateTimeFormat` or `timeZone` |

No new timezone authority, listener or event; no formatter, importer, backend, `index.html` or Waveform change. A Time-of-Day or elapsed table is also redrawn (the
timeline object is rebuilt on a zone change for every kind) but produces identical text.

## C. Verification

Environment as in UAT-002 (isolated ports 8200 / 8102 with `CORS_ORIGINS`, synthetic data only). The new spec was written first and **failed on the unmodified code
(5 of 7)**; the two Time-of-Day / elapsed controls passed before and after.

| Requirement | Test |
|---|---|
| initial header zone; header refreshes on change; header and **already-rendered** sample text agree | `a zone change redraws the header AND the rows already on screen` |
| multiple displayed tables; a recording that crosses midnight in Kuala Lumpur but not in UTC (date prefix and header flip) | same test (SHORT + MIDNIGHT) |
| repeated changes, back to the first zone | `repeated changes keep the header and the rows in step` (UTC, New York — previous evening, Kuala Lumpur) |
| rows reached after the change | `rows reached after the change are in the new zone` (row ~5000, never drawn before) |
| change while another page is shown, then navigate back | `a change made while another page is shown ...` |
| absolute time filters still interpreted in the display zone | `an absolute time range is still read in the display timezone` (rows 3..7 in UTC) and the existing applied-range test |
| Time-of-Day and elapsed unaffected | two tests with the controlled stub |
| UAT-002 removal intact | existing assertions in `table-s4-time-controls` / `table-s4-lifecycle` |

Focused browser set (new spec, S4 time-controls / lifecycle / toolbar / UAT-001, S3 viewer / lifecycle, page shell, S2a, S2a golden, S2b, S0 baseline): **203 passed,
2 skipped, 3 failed** on the first run. The three: one wrong expectation in the new spec (02:05 UTC is 21:05 on 5 March in New York; corrected), and two unrelated timing
intermittents — `table-s3-data-viewer` "scrolling reaches the final native sample" and `table-s4-lifecycle` "applying a range inside rows already cached" — which
**passed on immediate re-run** (the new spec, 7 of 7, and both of those, 9 passed in the re-run). Static guards (S2a / S2b / S3 / S4 / gridlines / shell): all pass. Full backend and full browser
suites were not repeated (owner instruction). Waveform specs were not run: `index.html` and the Waveform are untouched.

## D. Shared timestamp authority

Unchanged: `wwDisplayTimezone()`, `wwDisplayWallClockFormatter()`, the DEC-122 / DEC-220 formatters, `table-format.js`, the backend time authority and every importer
have no diff. The Timestamp Display Standardisation work and the IC01 / IC03 worktrees were not touched.

## E. Verdict

UAT-003 **implemented and verified** locally. The S4 condition "stale Timestamp header" is closed. Remaining conditions: Firefox / Safari and a Docker image build with
asset HTTP verification unverified; DEV runs `4db7cd9` (without UAT-002 or UAT-003); publishing needs explicit owner approval.

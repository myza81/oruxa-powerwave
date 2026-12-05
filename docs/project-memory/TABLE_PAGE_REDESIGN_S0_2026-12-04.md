# Table Page Redesign — Slice S0: Governance, Engineering Verification and Baseline Testing (2026-12-04)

Status: **S0 complete with conditions — awaiting owner review.** S1 has **not** been started and will not start without
explicit owner approval. Governing decisions: [DEC-221](DECISIONS.md#dec-221--table-page-redesign-governing-decisions-d1d10-standalone-table-page-numerical-display-grouping-timestamp-calculated-channel-missing-value-and-sidebar-reuse-rules)
and [DEC-079 Amendment 1](DECISIONS.md#amendment-1-2026-12-04--standalone-table-page-multiple-and-synchronised-tables-sidebar-driven-columns-table-page-redesign-d1).
Authoritative design reference for later slices: [TABLE_PAGE_DESIGN_SPECIFICATION.md](TABLE_PAGE_DESIGN_SPECIFICATION.md).

Labels follow [README.md](README.md#how-facts-decisions-and-proposals-are-distinguished): `[FACT]`, `[DECISION]`,
`[PROPOSAL]`, `[OPEN]`.

**Scope note.** The Phase 0 assessment document itself was **not available** in this session (it is not in the repository
and was not supplied in the conversation). S0 was executed from the S0 instruction's own summary of it. Where S0 verifies a
Phase 0 claim, the verification is independent and cited here; Phase 0 statements that S0 could not re-check are not
asserted.

---

## A. Repository readiness

| Item | Finding |
|---|---|
| Primary checkout | `<primary checkout>`, branch `feature/vlt-ref-001-voltage-reference-safety`, HEAD `77fc74a`. **0 commits ahead, 238 behind** `origin/main` (`git rev-list --left-right --count`). **Untouched by S0.** |
| Remote | `origin` = `https://github.com/myza81/oruxa-powerwave.git`; `git fetch origin` run (read-only). `origin/main` = **`930c782`** (2026-12-04, PR #24, timestamp-display standardisation) — unchanged from the Phase 0 baseline. |
| Primary working tree | 12 untracked items (BEN scaling investigation docs and evidence folder, three diagnostics scripts, seven `test-run-*.txt`) and two stashes. **Preserved; nothing reset, stashed, cleaned or rebased.** |
| S0 baseline | New worktree **`.local-data/table-s0`**, branch **`docs/table-s0-governance-baseline-20261204`**, created from `origin/main` `930c782`; clean at creation. All S0 work is isolated there. |
| Concurrent development | About 55 worktrees under `.local-data`. The four most recent (`ts-display-std`, `hcg-s1`, `hcg-rd-int`, `rms-uat-cosmetic-01`) were clean. Unmerged/unpublished work found: `integration/calculated-channels-ic01` — five feature commits ahead of `main` (Available Channels navigator and operand-assignment slices; **overlaps the sidebar render path and calculated channels — see O-12**); `integration/hcg-s1-rd-label-20261204` — one local documentation commit (`149453b`). Pending owner UAT on DEV: timestamp display (DEC-220 Amendment 1) and the HCG Recording Details label. |
| Overlap risk | S0 changes no production file. The only shared files are the four project-memory documents (`DECISIONS.md`, `CURRENT_STATE.md`, `HANDOFF.md`, `MIGRATION_PLAN.md`), which other documentation branches also edit — expect a trivial merge conflict at the top of `CURRENT_STATE.md` / `HANDOFF.md`. |
| Boundaries kept | No push, merge, deploy, DEV/PROD or VPS change; no dependency or migration added. |

A clean baseline **was** established; no blocker to report.

## B. Governance updates

| Document | Change |
|---|---|
| [DECISIONS.md](DECISIONS.md) | **DEC-079 Amendment 1** (D1) added after DEC-079 — original text unchanged. **DEC-221** added (D2, D3 principles, D5–D10, confirmed requirements, adaptive height; D4 and the D3 scope policy as `[OPEN]`). Diff is insertions only (53 lines, 0 deleted). Number 221 was unused on every local and remote ref. |
| [TABLE_PAGE_DESIGN_SPECIFICATION.md](TABLE_PAGE_DESIGN_SPECIFICATION.md) | **New.** Functional/UI requirements, integrity rules, SSOT boundaries, timestamp and grouping requirements, page-state ownership, performance baseline and proposed targets, regression protection, acceptance criteria, exclusions, code organisation, outstanding decisions, roadmap. Every statement labelled. |
| This record | **New.** |
| [CURRENT_STATE.md](CURRENT_STATE.md), [HANDOFF.md](HANDOFF.md), [MIGRATION_PLAN.md](MIGRATION_PLAN.md) | Short S0 entries (top section / status row). |

**Decisions recorded as approved:** D1, D2, D3 principles, D5, D6, D7, D8, D9, D10, the confirmed requirements and the
adaptive-height rule (240 px recorded as a provisional parameter). **Not recorded as final (`[OPEN]`):** D4; the D3 scope
policy; Time-of-Day handling. **Amended, not overwritten:** DEC-079. No other historical decision was edited.

## C. D3 engineering findings (grouping scope)

Question: are Waveform time groups derived from all loaded recordings or only recordings with displayed channels; is
membership authoritative workspace state or a view-specific result?

**Answer `[FACT]`:** membership is a **workspace-level, derived** property of the *loaded recordings*; it is **not**
view-specific.

- `list_time_groups(workspace_id, source_registry)` builds `[(source_id, effective_timing_reference,
  source_timestamp_utc(start), elapsed_start, elapsed_end)]` for **every** source in the workspace and calls
  `derive_time_groups`. Neither function accepts a channel or view argument (signatures pinned by test). Result is
  recomputed on every call, never cached or persisted.
- The Waveform frontend stores the whole set in `ww.timeGroups`; `wwActiveTimeGroupIds()` /
  `wwTimeGroupHasDisplayedChannels()` only select **which canvases render** ("never render a canvas for a group nothing is
  currently showing") — a presentation filter, not membership.
- **Worked example** (A∩B, B∩C, A∩C = ∅; B has no channels): A, B, C form **one** group, origin A. Pinned by
  `test_inactive_bridging_recording_keeps_its_neighbours_in_one_group`. Group membership changes only when B **leaves the
  workspace** (`test_group_membership_is_recomputed_when_the_bridge_leaves_the_workspace`), not when its channels are
  inactive.

**Confirmed existing handling:**

| Topic | Verified behaviour | Evidence |
|---|---|---|
| `source_timezone` eligibility | A naive stamp is read as Asia/Kuala_Lumpur (DEC-121): naive 18:00 ≡ aware 10:00 UTC (same instant, one group); identical digits in different zones do not group | `test_naive_source_timezone_and_aware_utc_are_compared_as_instants` |
| Unknown / unverified time basis | `source_timestamp_utc` is `None` ⇒ elapsed-only singleton, never grouped by clock digits | `test_unknown_time_basis_is_never_grouped_by_its_clock_digits` |
| User-assigned interpretation | Session-scoped (DEC-122 amendment); makes the recording eligible; clearing removes it; groups recompute on the next call | `test_user_assigned_interpretation_makes…`; `test_time_reference_interpretation.py` |
| Touching intervals | Inclusive: touching ⇒ same group; a 1 µs gap ⇒ separate | `test_touching_intervals_share_a_group_and_a_one_microsecond_gap_does_not` |
| Recordings spanning midnight | Absolute intervals are real datetimes (no rollover issue). Time-of-Day sources use an unwrapped date-neutral axis and never group with absolute sources | `test_time_grouping_domain.py` (`TestDateRollover`, `TestTimeOfDayMidnightRolloverOverlap`, `TestAbsoluteNeverAutoSynchronizesWithTimeOfDay`) |
| Time-of-Day only | Own bucket; cannot join an absolute group; no date is invented | same |
| Timestamp verification changes | Groups are recomputed per call; the frontend refreshes via `wwFetchSynchronizationStateForWorkspace`. A Table must use the same refresh path | `test_time_reference_interpretation.py` |
| Negative elapsed start | Interval extends before `start_time` | `test_source_with_a_negative_elapsed_start_extends_its_interval` |

**Recommended policy `[PROPOSAL]`, owner approval requested (O-2):** the Table's synchronisation groups **are** the
authoritative time groups; membership is never recomputed for the Table; presentation and row generation are filtered by
active columns. A member with no active column contributes no rows and no data retrieval. Consistency with the Waveform
model is preferred and **no genuine ambiguity remains** apart from Time-of-Day handling (O-7).

## D. D4 engineering findings (timestamp coincidence criterion)

Full output: `d4_timestamp_policy_results.txt` (retained privately; not published);
script `scripts/diagnostics/table_s0_timestamp_coincidence_policy.py` (read-only, reproducible).

**Origin of the 300 ns tolerance `[FACT]`.** `TIME_ALIGNMENT_TOLERANCE_SECONDS = 3e-7` is from DEC-202 Amendment 1
(2026-10-31, Item 1). It was 1 ns and was "unachievable": at Unix-epoch magnitude float64 spacing is 238.4 ns, so
`start_epoch + elapsed` quantises to 238 ns steps. The fix changed the formula to `elapsed_diff + epoch_diff` and set the
tolerance to "the minimum honest value: just above the float64 ULP bound". It is used by `timebases_aligned()`, an
all-or-nothing array comparison (`np.allclose` over equal-length arrays) that decides whether a **cross-source calculated
channel** may be created. Answer to the four options: **(1) float-representation compensation — yes; (3) calculated-channel
compatibility tolerance — yes; so (4) a combination of (1) and (3). (2) an intentional engineering coincidence policy — no**;
the code states the opposite ("no loose tolerance that papers over genuine misalignment").

**Timestamp representations `[FACT]`:** every recording's absolute start is a Python `datetime` (1 µs resolution). COMTRADE
elapsed time is `raw_ts × timemult / 1e6` in float64, and the importer **truncates** 7–9 fractional start digits to µs
(`test_comtrade_start_stamp_resolution_is_one_microsecond`). On the owner's seven real BEN/COMTRADE recorders, every elapsed
axis lies on the integer-µs grid (max deviation 1.9 × 10⁻⁹ µs), all at 5 kHz, with arbitrary µs start stamps. One
recorder (Recording D) carries clock digits 8 h earlier than the others. Verified with the application's own
`derive_time_groups` on the seven real recordings: **Recording D is alone in its group (with the "no temporal overlap" note) and the
other six form one group** — a real transitive chain (Recording G's 30 s interval bridges the rest). Why Recording D's digits differ (for
example UTC digits in a naive stamp) is an inference and was **not** verified; the experiment's pairwise table compares raw
digits uniformly, which does not affect the two coincident pairs (both inside the six-recorder group).

**Experiments** (exact picosecond truth; 5 policies; 8 scenario families + the real event): see the specification §6.2 and
the evidence file. Key results:

- **Real data:** `µs`, `ns` and 300 ns tolerance give identical matches on all 21 recorder pairs; 2 pairs have coincident
  sample grids (3,239 and 1,854 samples); naive absolute float64 equality loses 1,663 and 597 of those.
- **Where they differ** (sub-µs data): 300 ns falsely merges distinct instants (5,000/5,000 at 100 and 250 ns shifts;
  15,735/20,000 at a 2 MHz half-sample shift, with 19,999 ambiguous many-to-one); µs does so up to 1 µs with 25,428
  ambiguous at 2 MHz and 34 false separations at 9,600 Hz; **exact ns: zero false merges and zero false separations in
  every scenario.** A ±1 ns guard never changed a result.
- **Frequencies requested:** 1,000, 2,000, 4,096, 5,000, 10,000 Hz (plus 1,200, 2,400, 9,600 Hz — 24/48/192 samples per
  50 Hz cycle, non-terminating periods); multi-rate pairs (1k/5k, 2k/10k, 4096/5k, 5k/10k); arbitrary and grid-aligned
  start offsets; fractional (sub-µs) offsets; durations to 8,760 h; duplicate and non-monotonic timestamps.

**Policy comparison:**

| | Exact integer-ns | 300 ns tolerance | µs-level |
|---|---|---|---|
| Numerical correctness | exact on all | correct only while distinct instants are > 300 ns apart | correct only while > 1 µs apart |
| Engineering interpretation | "identical recorded instant" | "within a float-noise band sized for calculated-channel proofs" | "same microsecond" |
| False coincidence | none | yes (sub-300 ns) | yes (sub-µs) |
| False separation | none observed (limit ≈ 97 days of elapsed) | none | yes (rounding boundaries) |
| Native timestamp identity | fully preserved | lost unless one of two timestamps is chosen for the row | lost likewise |
| Many-to-one ambiguity | impossible (key equality) | present at high rates; non-transitive | present at high rates |
| Effect on sparsity | equals the true coincidence rate (2.2 % on the real event) | understates sparsity by merging near-misses | same |
| Compatibility with existing decisions | consistent with "align, never manufacture" and DEC-084/079 | reuses a constant built for a different guarantee (DEC-202) | none |

**Recommendation `[PROPOSAL]`, not decided (O-1):** exact integer-nanosecond key from the shared start and native elapsed
time; no tolerance; native timestamp preserved on every row; near-misses on adjacent rows with empty cells; duplicates stay
on their own rows. **Caveats stated, not hidden:** the system's absolute-time resolution is 1 µs and recorder clock accuracy
is unknown, so the Table aligns *recorded timestamps* and does not claim physical simultaneity; the recommendation adds no
precision. **No production merge algorithm is implemented or authorised.**

## E. Remaining technical decisions (need the owner)

| # | Decision | Mode | Needed before |
|---|---|---|---|
| O-1 | D4 criterion (recommend exact integer-ns key) | ANALYSIS | S5 |
| O-2 | D3 Table grouping policy (recommend authoritative groups, presentation-only filtering) | ANALYSIS | S5 |
| O-3 | D9 non-finite tokens (`NaN`/`Inf` recommended; alternative DEC-084 `null`) | COMPARISON | S3 / S6 |
| O-4 | D2 on-screen digit noise of shortest round-trip text (15–23 % of real cells need ≥ 15 digits) | **UAT** | S3 |
| O-5 | Time-column text (canonical UTC instant through the DEC-122 display formatter; precision) | ANALYSIS | S3 |
| O-6 | Fate of the existing Canonical Table View UI (`#viewTable`, `wwTable`) | ANALYSIS | S1 |
| O-7 | Time-of-Day groups in the Table | ANALYSIS | S4 |
| O-8 | External-benchmark governance clarification (§10) | — | not a blocker |
| O-9 | Frontend asset loading / cache strategy (Dockerfile COPY) | ANALYSIS | S1 |
| O-10 | Performance acceptance targets | ANALYSIS | S3 |
| O-11 | Confirm "reference button/badge" = recording "Reference" badge + PU reference status | ANALYSIS | S2a |
| O-12 | Coordination with unmerged `integration/calculated-channels-ic01` navigator | — | S2a |

Additional `[FACT]` findings the owner should know (all recorded in the specification):

1. The existing Table is **not DEC-122-compliant for verified-UTC sources** (BEN shows `…+00:00`); it formats stored digits.
2. The existing Table formats cells with the lossy waveform formatter (98–99 % of real cells altered).
3. The existing endpoint cannot tell missing from invalid (`null` for both).
4. Calculated channels have channel-level provenance only, and **no unreduced retrieval endpoint** (S8 needs an additive one).
5. The current Table returns **every** column on every request, so cost scales with cells (547-column recording ≈ 3× a 131-column one) and rendering is not virtualised (up to 131 k DOM elements, 2.9 s).

## F. Characterisation tests

Production code was **not** changed to make any pass. Each test was written against current behaviour and, where useful,
mutation-checked (production file temporarily broken, test confirmed to fail, file restored — verified by `git status`).

**Backend — `backend/tests/test_table_redesign_s0_baseline.py` (27 tests):**

| Class | Protects |
|---|---|
| `TestTableEndpointContractBaseline` (8) | exact response / column key sets; default shape (200 limit, 1000 max, column order and kinds, label); absolute time-cell format; `row_native_times` bit-identical to the record time axis; values and units equal the canonical samples; **Split View nearest-row invariant** (`center_time` page contains the row `cursor-values` resolves, nearest-by-value); manual offset and `t0` never reach the table; request is read-only |
| `TestTimeGroupMembershipScope` (5) | no channel/view input; inactive bridging recording; membership recomputed on removal; touching vs 1 µs gap; negative elapsed start |
| `TestTimestampVerificationAndGrouping` (5) | unknown basis; user interpretation assign/clear; naive source-timezone vs aware UTC (and identical digits); elapsed-only |
| `TestPlacementOffsetsAreSeparateFromManualOffsets` (1) | placement derived from start difference; manual additive and separate |
| `TestExistingTimestampRepresentationFacts` (5) | float64 spacing 238 ns vs tolerance; COMTRADE start truncation to µs; integer-µs elapsed grid; formatter precision rule; float64 time dtype |
| `TestSourceDataIntegrity` (4) | recordings, metadata, calculated channels unchanged by table / waveform / cursor / sync / t0 / per-unit / calculated-channel operations; physical samples independent of per-unit; CT/VT side-conversion golden values; per-unit numerics golden values |

**Browser — `browser-tests/table-redesign-s0-baseline.spec.js` (7 tests):** analog/digital row anatomy and the Phase /
Cur A / Cur B columns; row click activates the channel in `ww.displayed` and the dot is the trace colour; Cur A/B follow the
Time Group cursor state; the recording "Reference" badge and offset badge; PU reference badge absent by default; Canonical
Table View selection independent of Waveform; Split View columns, nearest-row highlight and click-to-move cursor.
**Flakiness disclosure:** one intermittent failure of the Cur A/B test was seen once (the test toggled cursors before the
channel's first fetch rendered); a readiness wait was added and the whole file then passed 3/3 consecutive runs. Three runs
do not prove it flake-free.

Already protecting (not duplicated): `test_table_service.py` (paging, filters, `center_time`, multi-rate, missing →
`null`), `test_table_api.py`, `test_time_grouping_domain.py`, `test_time_grouping_service.py`,
`test_time_reference_interpretation.py`, `test_calculated_channel_domain.py` (alignment tolerance, 1-ULP accept / 2-ULP
reject), `hierarchical-channel-grouping*.spec.js` (hierarchy, search, expand/collapse, Show all / Hide all),
`signal_catalogue.spec.js`.

## G. Performance baseline

Full output and method in the specification §8 and `{backend,browser}_performance_baseline.txt` (retained privately; not published).
Harnesses: `scripts/diagnostics/table_s0_performance_baseline.py`, `browser-tests/table-redesign-s0-performance.spec.js`
(skipped unless `TABLE_S0_REFERENCE_DIR` is set). **Measured** on the owner's seven real recordings (1,854–151,713 rows;
131–547 columns; 1.2–97 MB). **Synthetic** 100 k / 1 M-row records are labelled as such.

Headline measured findings: API cost and payload scale with cells (36–113 ms and 186–629 KB for a default 200-row page);
rendering is fetch + one `innerHTML` string, **not virtualised** — 0.73–2.9 s and up to 131 k DOM elements; sidebar for 6
recordings (1,634 rows) opens in ≈ 0.1–0.2 s; 7 recordings loaded = 228,976 native rows / 56.2 M cells / +357 MB RSS.

**Limitations:** browser *process* memory not measured (JS heap and DOM counts only); single machine, headless Chromium,
in-process API (no network); the 97 MB recording was excluded from the browser run; no multi-hour or multi-GB recording was
available, so **no production-scale validation is claimed**. Proposed acceptance targets are in the specification §8.2
(`[PROPOSAL]`, O-10).

## H. Implementation readiness — refined roadmap

The Phase 0 order is kept. Changes are driven only by verified dependencies:

| Slice | Adjustment (reason) |
|---|---|
| S1 shell | Must also ship the asset loader (`table-page.js` / `.css`), the `frontend/Dockerfile` COPY lines (the image copies named files — **otherwise DEV/PROD 404**) and settle O-6 / O-9. |
| S2a sidebar adaptation | **New gate:** O-12 (the unmerged `calculated-channels-ic01` navigator changes the same render path) and O-11. Regression gate = S0 sidebar baseline + HCG specs. |
| S2b selection | unchanged |
| S3 windowed API + virtual tables | API contract **kind-agnostic (`raw` \| `calculated`) from day one** so S8 adds no rework; column-subset requests (the measured cost driver); typed non-finite marker (O-3); gate O-3/O-4/O-5/O-10. |
| S4 Time Range / Go to Time | Absolute→elapsed conversion through the shared start; D6 "not applicable" states; O-7. |
| S5 synchronised tables | **Gated on O-1 and O-2** and on oracle/property tests; merge is server-side, by sorted integer keys, windowed — never a materialised dense matrix. |
| S6 export | Gated on O-3; streaming (no whole-table buffering). |
| S7 interactions | unchanged |
| S8 calculated channels | Additive full-resolution endpoint over the registry arrays through the shared timing gate; channel-level provenance only. |
| S9 hardening | unchanged; re-run all S0 harnesses against §8.2. |

**Risks:** (1) sidebar divergence with `calculated-channels-ic01` — high impact, mitigated by O-12; (2) 4.29 MB `index.html`
— mitigated by the bounded extraction; (3) coincidence-criterion misuse — mitigated by gating S5; (4) DOM size of the
existing page — removed by S3 virtualisation; (5) cross-browser `cqh` — verified in Chromium only; (6) DEC-122 inconsistency
of the existing Table — avoided in the new page, existing endpoint untouched; (7) merge conflicts in the shared governance
documents — trivial.

## I. Files changed

All new unless marked. **No production source file is touched.**

| File | Purpose |
|---|---|
| `docs/project-memory/DECISIONS.md` (modified, +53) | DEC-079 Amendment 1; DEC-221 |
| `docs/project-memory/TABLE_PAGE_DESIGN_SPECIFICATION.md` | authoritative design specification |
| `docs/project-memory/TABLE_PAGE_REDESIGN_S0_2026-12-04.md` | this record |
| `docs/project-memory/CURRENT_STATE.md`, `HANDOFF.md`, `MIGRATION_PLAN.md` (modified) | S0 entries |
| `d4_timestamp_policy_results.txt` (retained privately; not published) | D4 experiment output (synthetic + real) |
| `d2_numeric_display_evidence.txt` (retained privately; not published) | D2 shortest-round-trip vs current formatter on real data |
| `backend_performance_baseline.txt` (retained privately; not published) | API baseline output |
| `browser_performance_baseline.txt` (retained privately; not published) | browser baseline output |
| `scripts/diagnostics/table_s0_timestamp_coincidence_policy.py` | D4 experiments (read-only) |
| `scripts/diagnostics/table_s0_numeric_display_evidence.py` | D2 evidence (read-only) |
| `scripts/diagnostics/table_s0_performance_baseline.py` | backend performance harness |
| `backend/tests/test_table_redesign_s0_baseline.py` | 27 backend characterisation tests |
| `browser-tests/table-redesign-s0-baseline.spec.js` | 7 browser characterisation tests |
| `browser-tests/table-redesign-s0-performance.spec.js` | browser performance harness (skipped without owner data) |

## J. Regression and integrity confirmation

**Environment:** Windows 11, Python 3.12.10, pandas 3.0.2, numpy 2.4.6, Node 24.15.0, Playwright 1.62.1, Chromium 151. Branch
`docs/table-s0-governance-baseline-20261204`, based on `origin/main` `930c782`; the S0 files were uncommitted when the suites
ran and are committed afterwards (the commit adds only the files in section I).

| Suite | Exact command (run from the worktree) | Result |
|---|---|---|
| Full backend | `cd backend; <main-checkout venv>/python -m pytest -o addopts="--strict-markers" -q -p no:cacheprovider --durations=10 -rs` | **17,493 passed, 411 skipped, 0 failed**, 28 warnings, 49 min 02 s |
| Backend, doc-reading tests re-run on the final docs | `pytest <33 files that mention DECISIONS / CURRENT_STATE / HANDOFF / MIGRATION_PLAN / project-memory> tests/test_table_redesign_s0_baseline.py` | 1,681 passed |
| Relevant browser set (14 specs: the two S0 specs, `hierarchical-channel-grouping`, `-uat01`, `signal_catalogue`, `channel-presentation-propagation`, `recording_timestamp_badge_modal`, `time-reference-interpretation`, `timestamp-display-standardisation`, `display-timezone`, `smoke`, `waveform-top-toolbar-migration`, `timing-authority-invalidation`, `waveform-empty-state`) | `cd browser-tests; PW_PYTHON=<venv python> node_modules/.bin/playwright test <specs>` | **112 passed, 2 skipped, 0 failed**, 10.3 min |

**Skipped:** the backend skips are the existing environment-gated tests (owner BEN reference files and owner relay PDFs not
supplied to that run, plus per-sheet conditions); the 2 browser skips are the S0 performance harness, which needs
`TABLE_S0_REFERENCE_DIR`. **Warnings:** 28 pre-existing (duplicate-channel-name renames, relay token key not set for local
development). **Pre-existing failures:** none observed; **failures caused by S0:** none. **Not run:** the full browser suite
(about 1,000 specs, over an hour) — only the relevant set above; and the owner-data-gated backend tests.
**Side effect handled:** the HCG specs regenerate accepted evidence PNGs; they were reverted with `git checkout --` and the
working tree contained only S0 files afterwards. The browser and backend runs overlapped in time, which can add timing
flakiness; none appeared.

**Production code, calculations and source data.** `git diff origin/main --stat -- backend/app frontend` is empty: **no
production application code, engineering calculation, API contract, CT/VT or per-unit logic changed.** Two temporary
mutation checks touched `time_grouping.py`, `table_service.py` and `index.html` and were restored byte-for-byte
(`git status` showed no tracked production change). No original recording was modified: S0 only reads recordings, and the
integrity tests confirm the in-memory records, timing metadata, calculated channels and per-unit/CT-VT numerics are
unchanged by table, waveform, cursor, synchronisation, `t0`, per-unit and calculated-channel operations.

## K. Readiness verdict

**COMPLETE WITH CONDITIONS.**

Every S0 deliverable was produced: governance (DEC-079 Amendment 1, DEC-221, specification), D3 and D4 verified with
reproducible evidence on the owner's real recordings, characterisation tests (34 new, all green; full backend and relevant
browser regression green), a measured performance baseline, a refined roadmap, and no production change.

Conditions:
1. **D4 and the D3 scope policy need owner approval** (O-1, O-2). They are recorded as `[OPEN]`, so S5 stays blocked; S1–S4
   are not.
2. The **Phase 0 assessment text was not available**; S0 relied on the instruction's summary.
3. Performance is **single-machine, headless, partly in-process and partly synthetic**; browser process memory was not
   measured; no production-scale validation is claimed.
4. `cqh` is verified in **Chromium only**; Firefox and WebKit are not installed here.
5. **Not run:** the full browser suite and the owner-data-gated backend tests.
6. One browser characterisation test (Cur A/B cursor values) failed intermittently once, was fixed with a readiness wait and
   then passed 3/3 whole-file runs; flakiness is not excluded.
7. The existing Table's DEC-122 non-compliance and lossy formatting are reported, not fixed (D1 protects the endpoint).

**Recommended next authorised slice: S1 (standalone Table page shell)**, after the owner decides O-6 (fate of the existing
Table UI) and O-9 (asset loading), and with O-11 / O-12 resolved before S2a. **S1 has not been started and will not be
started without explicit owner approval.**

## 10. External-benchmark governance clarification (non-blocking)

`[OPEN]` The Phase 0 assessment reported an inconsistency between the repository's external-benchmarking decisions and a
benchmark principle supplied with the Table redesign brief. Repository position: [DEC-020](DECISIONS.md#dec-020--product-design-guidance-external-benchmarking-retired-by-owner)
retired external benchmarking on 2026-11-17 and [PRODUCT_REFERENCES.md](PRODUCT_REFERENCES.md) forbids external product
comparisons or imitate/surpass goals in development guidance. The supplied principle is not in the repository and S0 did not
reproduce or act on it. S0 did **not** override repository governance and did no external benchmarking or product research;
every S0 requirement is traced to owner decisions D1–D10, engineering evidence or measurement. **Owner clarification
requested** whether the supplied principle is to be recorded as an explicit exception or dropped; it blocks nothing.

---

## Correction (2026-12-05, appended; the text above is the historical S0 record and is **not** edited)

`[CORRECTION]` Source: the S1 review of 2026-12-05 and the owner's S2a direction (DEC-221 Amendment 2). A fresh assessment of `integration/calculated-channels-ic01` ("IC01") found that two S0 statements about it were incorrect or incomplete. This section keeps the historical finding and the corrected assessment side by side; the corrected assessment supersedes the historical one for planning purposes.

| Historical S0 finding (as written above) | Corrected assessment (2026-12-05, verified) |
|---|---|
| IC01 is "five feature commits ahead of `main`" and "**overlaps the sidebar render path** and calculated channels — see O-12"; risk (1) "sidebar divergence with `calculated-channels-ic01` — high impact". | IC01's Available Channels navigator is **its own DOM and scripts** (`#wwCcAvailableList`, `frontend/calculated-channels-*.js`). It does **not** call or modify `wwRenderWorkspaceRecordings`, `wwHcgRenderSidebarHtml`, `renderChannelTable` or the Waveform `#channelGroups`. It shares only the signal-catalogue API (`wwSignalCatalogueList / Get / Subscribe`), the page shell (a navigation guard inside `shellSetCurrentPage`, four `ww-waveform-context-change` events) and the shared stylesheet classes. **The actual overlap with the Table sidebar adaptation is smaller than S0 reported.** |
| Five commits ahead of `main`. | On 2026-12-05 the branch tip is `7f66c74`: 18 commits ahead and 44 behind `origin/main` (`930c782`), merge base `f120f9b`, 105 files, still **local only** (not on `origin`, no pull request). Its worktree also held uncommitted in-progress changes of another agent, which were not touched. |
| (not reported) | IC01 predates Hierarchical Channel Grouping Slice 1 and DEC-220 Amendment 1, so its date and hierarchy derivation differ from the current sidebar's. **Its compatibility with the latest HCG hierarchy and timestamp-display requirements still requires verification**, by IC01's own workstream. |
| (not reported) | **Docker packaging:** IC01 adds 16 frontend files (11 scripts, 5 stylesheets) but `frontend/Dockerfile` has no `COPY` lines for them. |

O-11 and O-12 are closed by [DEC-221 Amendment 2](DECISIONS.md#amendment-2-2026-12-05-slice-s2a--o-11-and-o-12-closed-shared-sidebar-adaptation-authorised); no IC01 production code or merge conflict is resolved by the Table redesign.

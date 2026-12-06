# Table Page Redesign — S5a-0: Engineering Readiness, Approved Decisions and Independent Validation Foundation

Date: 2026-12-06. Branch `feature/table-s5a0-readiness-20261206`, cut from the corrected S4 lineage (`84477d3`, UAT-003). **Local only: nothing pushed, merged or deployed; DEV unchanged.**
Authorisation and decisions: [DEC-221 Amendment 8](DECISIONS.md#amendment-8-2026-12-06-slice-s5a-0--s5-governing-principles-and-policies-approved-s5a-0-engineering-readiness-and-independent-validation-foundation-authorised).
Plan: [TABLE_PAGE_REDESIGN_S5_PLAN_2026-12-06.md](TABLE_PAGE_REDESIGN_S5_PLAN_2026-12-06.md) (section 9 holds the current state of every prerequisite).
Earlier evidence kept as written: the P-1 source assessment (held outside the repository). Labels follow [README.md](README.md): `[FACT]` verified in code, tests or measurement; `[DECISION]` owner-approved; `[PROPOSAL]` mine, not approved; `[OPEN]` needs the owner.

**No production code was changed.** `git diff 84477d3 -- backend/app frontend` is empty; the slice adds test support, tests, one diagnostic script, the confidentiality-scan script, evidence text and documentation.

## 1. Repository baseline and isolation

- `[FACT]` Corrected S4 branch `feature/table-s4-uat-cosmetic-01-20261206` at `84477d3` (clean worktree, unchanged by S5a-0): `035c7ba` UAT-002, `0c28472` S5 plan, `84477d3` UAT-003. `git fetch origin` shows the published S4 candidate `uat/dev-table-s4-20261206` at `4db7cd9` (what DEV runs) and `origin/main` at `930c782`; the S4 branch is a descendant of the former and is not pushed.
- `[FACT]` S5a-0 lives on its own branch and worktree (`feature/table-s5a0-readiness-20261206`, a sibling directory of the S4 worktree). The S4 branch remains an independently publishable candidate.
- `[FACT]` The original private S0–S3 history is not reachable: five private commit identifiers were looked up in the object database and none exists; the lineage descends from the published `4db7cd9`.
- `[FACT]` Concurrent work reviewed, not touched: `integration/calculated-channels-ic01` / `-ic03` and `feature/ts-display-std-20261204` each differ from `main` in `synchronization_service.py` only by the NF-3C nominal-frequency change in `detect_event_candidate`; `list_time_groups`, `time_grouping.py`, `time_reference.py`, `source_timezone.py` and the Table files are identical to `main` on all three. No unrelated branch or worktree was modified.

## 2. Owner-approved decisions recorded

Recorded in DEC-221 Amendment 8, the S5 plan (section 9) and the design specification (section 6.2): the shared Waveform / Table timestamp authority and Time Group derivation; P-1A Policy C; P-1B Option A; P-1C and P-1D; P-2 independent per-mode state; P-3 Time-of-Day groups eligible; P-5 elapsed-only independent; Waveform presentation independence; P-4 validation first. Historical proposal text is preserved and marked superseded.

`[DECISION]` consequence worth restating: **authoritative group membership and active sample participation are different things.** The oracle encodes it: an inactive member stays in the group (it may be the bridge) and contributes no row and no value.

## 3. Timestamp provenance assessment by importer (P-1C)

For every construction path: where the anchor comes from, where sample timing comes from, whether a sampling frequency is declared / inferred / assumed, whether the original timestamps survive, whether anything is reconstructed, whether sample order is preserved, what provenance survives, and whether an S5 service can decide eligibility from it. All entries are `[FACT]` from code reading, confirmed by a test where one is named.

| Path | Anchor (absolute or clock) | Sample timing | Sampling frequency | Original timestamps retained | Missing / repeated stamps reconstructed | Order | Provenance retained | Can S5 decide eligibility? |
|---|---|---|---|---|---|---|---|---|
| **COMTRADE** (ASCII / binary) | CFG start digits. Naive → read in the source zone (DEC-121); 2013 `time_code` → aware. **Importer conventions applied silently:** DD/MM versus MM/DD auto-detected from a component > 12; 2-digit year pivot 70. Fraction: **digits 7–9 truncated**, originals not kept | the DAT `ts` field × `timemult`, in float64 — **recorded** timestamps | declared in the CFG, **not used for the axis** (`ts` is authoritative) | the `ts` values yes (as float64); CFG digits beyond a microsecond no | none | file order, **never sorted** (a non-monotonic file stays non-monotonic) | **none**: `preparation_provenance` is `None` (only renames / assumed nominal frequency would appear) | yes by default: eligible; the absence of provenance is a named gap, nothing contradicts eligibility. An invalid CFG date is **rejected at import** (no fallback exists) |
| **BEN32 SubBen** | header trigger (YY MM DD hh mm ss + 3 base-100 digits = µs), verified UTC; **start derived** = trigger − `round(pre_trigger × 1e6 / rate)` µs, rounded | **derived, not recorded**: `arange(n) / rate_hz` | **declared** (u32 field / 1000 Hz) and the pre-trigger count is declared | no per-sample timestamps exist in the format | none | monotonic by construction | `source_format`, `layout_family`, `record_class`, `time_basis "UTC"`, `pre_trigger_samples`, **diagnostics** (including `trigger_fraction_undecodable`), channel identities | yes. Derived from authoritative header metadata → eligible by the owner's principle. An undecodable sub-second field is recorded as a diagnostic (and the whole second is used) → the indicator exists. An invalid date is rejected at import |
| **BEN5K legacy** | same header decode; basis explicitly **UNKNOWN**, naive digits; `timing_reference = relative_elapsed` (elapsed-only until a user interpretation) | derived, as SubBen | declared | n/a | none | monotonic | `trigger_timestamp_raw` — **the nine original trigger bytes are retained**; no diagnostic for the date fallback or for undecodable fraction digits | **only from the raw bytes** (section 4) |
| **CSV** | absolute: first active row; Time of Day: first clock (a float seconds-from-midnight); other families: none | native cells **or** reconstructed: repeated stamps spread by a median interval estimate (or a user interval); `sample_index` × an interval; elapsed numeric | **not declared**: inferred (median of bucket spans) or user-supplied; `nominal_frequency_assumed: true` concerns the power frequency, not sampling | the source cells live in the preparation session until conversion; the converted record keeps only the canonical axis | **yes**, by the repeated-timestamp interpreter | row order kept; a backward step is a blocking readiness issue (P-1 assessment, `readiness_service.py`) | `time_family`, `time_provenance` (`native` / `reconstructed` / `user_specified` / `index_only`), `interpreter_id`, `time_unit`, `time_interval_seconds`, `reconstructed` | yes, **with one gap**: `reconstructed` is `False` when the user supplied the interval (the spreading is still applied). `time_interval_seconds` closes it |
| **Excel** | as CSV | as CSV, but a **numeric date cell** is converted to a datetime by `openpyxl` | as CSV | **a numeric date serial is read at millisecond resolution** (measured, `openpyxl` 3.1.5: 123,456 µs → 123,000; 123,457 → 123,000; 123,999 → 124,000); a text cell keeps full precision | as CSV | as CSV | as CSV; **numeric-versus-text and the resulting resolution are not recorded** | eligible by format-neutrality, with the resolution gap named (U-3) |
| **Shared normalisation** | absolute: `(n − anchor).total_seconds()` (one correctly rounded division); Time of Day: float anchor, +86,400 s **only** for a backward step within 2 s of midnight on both sides; elapsed: anchored at 0.0 so a genuine negative origin is preserved | | | | | | | |

Confirmed by `backend/tests/test_table_s5a0_oracle_a.py` (the real COMTRADE provider, BEN header and record, the shared normalisation functions and the `openpyxl` read path reproduce the oracle's model bit for bit) and `test_table_s5a0_provenance.py`.

`[FACT]` Two more assumptions that are policy, not evidence: a **naive** timestamp (COMTRADE without `time_code`, an offset-less CSV or Excel cell) is read as Asia/Kuala_Lumpur (DEC-121, `DEFAULT_SOURCE_TIMEZONE`); nothing records that it was assumed. This is the existing shared authority and S5 inherits it unchanged.

## 4. Invalid and fallback timestamp assessment (P-1D)

- `[FACT]` **Where the fallback is generated.** Only in the BEN5K legacy decoder (`providers/ben/legacy_ben5k/normalize.py`, `_decode_trigger_time`): a trigger date that is not a calendar date (for example month 13 or 30 February) is replaced by `1970-01-01T00:00:00Z` with `microsecond = None`. SubBen and COMTRADE reject an invalid date at import; neither has a fallback.
- `[FACT]` **What survives.** The start becomes `1970-01-01` minus the pre-trigger interval (for example `1969-12-31T23:59:59.998`), i.e. it is *not even exactly* 1970-01-01. The original nine trigger bytes survive in `preparation_provenance["trigger_timestamp_raw"]` (BEN5K only). **No fallback indicator or diagnostic exists** (the BEN5K path does not add the `trigger_fraction_undecodable` diagnostic that SubBen adds).
- `[FACT]` **User interpretation cannot correct a date.** `TimeReferenceInterpretation` carries `offset_minutes`, `assigned_at`, `provenance` — an offset only. `validate_interpretation` requires an UNKNOWN basis, a 15-minute offset in range, naive digits and a representable rollover; it never inspects whether the date is real. The overlay is page-session scoped (`PUT .../time-reference`), with a per-(workspace, source, page session) revision counter. There is therefore **no existing mechanism that retains evidence of a corrected date**; P-1D's "explicitly corrected and verified timestamp" has nothing to attach to today.
- `[FACT]` **The hazard, end to end** (`TestBen5kFallbackTimestamp`, real provider and shared authority): after a user assigns UTC+8, `effective_timing_reference` becomes `absolute`; `source_timestamp_utc` yields `1969-12-31T15:59:59.998Z`; `build_time_info` reports an absolute basis with `origin_epoch_s = −28,801`; and `derive_time_groups` places **two unrelated corrupt-date recordings in one group** because their fabricated intervals overlap. The Table, the Waveform grouping and the synchronisation would all treat the fabricated date as authoritative.
- `[FACT]` A **genuine** `1970-01-01` trigger is valid and must not be blacklisted: the test decodes it as valid and accepts it.
- `[PROPOSAL]` **Conservative strategy for S5a-1** (no importer change): for BEN5K, eligibility is decided from the retained raw bytes with a restatement of the validity rule (valid month, day-in-month, hour, minute, second, base-100 digits < 100); bytes missing → **fail closed**. Reference implementation and tests: `table_s5_oracle/eligibility.py`. `[OPEN U-2]` this duplicates a parser rule inside the future S5 service; the clean fix is a separate, owner-authorised importer enhancement that records an explicit `timestamp_integrity` indicator (see section 5). Until then the duplicated rule is the only safe route.

## 5. Remaining metadata limitations and recommended safe handling

| # | Limitation `[FACT]` | Safe handling `[PROPOSAL]` | Separate enhancement (not S5) |
|---|---|---|---|
| G1 | BEN5K date fallback has no indicator; evidence is the raw bytes | decide from raw bytes; fail closed without them | explicit `timestamp_integrity` provenance field |
| G2 | COMTRADE retains no timestamp provenance; digits 7–9 are gone; DD/MM and 2-digit-year conventions are silent | eligible; the precision tooltip (approved) states the limitation | keep original CFG digits and the conventions applied |
| G3 | CSV/Excel `reconstructed` is `False` when the interval was user-supplied | refuse when `time_family` is absolute / partial and `time_interval_seconds` is set, or `reconstructed`, or `time_provenance` is `reconstructed` / `index_only` | set `reconstructed` for every spread axis |
| G4 | Excel numeric date cells are ms-resolution and nothing records it | **`[OPEN U-3]`** eligible with the precision tooltip, or refused until the resolution is recorded | record cell type / resolution |
| G5 | BEN SubBen undecodable fraction digits → whole second (diagnostic recorded) | refuse (`anchor_sub_second_dropped`): the anchor can be wrong by up to 1 s | — |
| G6 | Time-group intervals are `start + timedelta(seconds=float)`, i.e. microsecond resolution; keys are nanosecond | none needed: membership is authoritative and unchanged; a coincidence is decided by keys only | — |
| G7 | The revision counter of a user interpretation is per page session; equal numbers in two sessions do not mean equal timing | **the union cache key must include the page-session identity** as well as the revisions | — |
| G8 | Naive stamps are read in the DEC-121 source zone without a record that this was assumed | inherit the shared authority; do not add a second rule | record the assumption |

## 6. Time-of-Day canonical key assessment (P-3)

- `[FACT]` **Construction.** Anchor: `time_of_day_reference_seconds = seconds_from_midnight(first clock)` (a float sum). Table origin: `int(round(anchor × 1e9))` (`table_data_service._time_origin`). Elapsed: `relative_seconds` — the raw clock + 86,400 s per rollover − the anchor. Key: origin ns + `rint(elapsed × 1e9)`; **not reduced modulo a day**, so the group frame is unwrapped.
- `[FACT]` **Exactness** (`test_the_time_of_day_key_recovers_every_sampled_microsecond_exactly`, 40,000 anchors and 20,000 later readings up to 5,000 s apart): every microsecond-resolution clock reading is recovered exactly; float64 error at 8.6 × 10⁴ s is 0.015 ns, far below the half-nanosecond rounding threshold.
- `[FACT]` **Midnight crossing.** Only a backward step that lands within 2 s of the day boundary on **both** sides is unwrapped (+86,400 s). Any other backward step stays a negative step and the axis is non-monotonic → refused.
- `[FACT]` **Negative elapsed.** The first row is the anchor (elapsed 0), so negative elapsed arises only from a non-monotonic axis.
- `[FACT]` **Repeated clock readings.** A multi-day clock-only axis (for example hourly samples over 30 hours) repeats readings; the oracle reports **both** a backward step and a duplicate key and refuses it. Multi-day native chronology is therefore **unsupported** except across a ±2 s midnight window; it is never resolved by guessing a day.
- `[FACT]` **Grouping.** Time-of-Day members form their own bucket, same inclusive overlap rule, in their own unwrapped coordinates. A recording that crosses midnight (anchor 86,398 s, end 86,404 s) and one that starts at 00:00:01 (anchor 1 s) are **different groups** — correct under "no invented cross-source midnight shift". A Time-of-Day and an absolute recording with the same clock never group.
- `[FACT]` **Transport.** The unwrapped key is below 8.64 × 10¹³ + the elapsed span, so it is a safe JavaScript integer for any elapsed span under about 103 days; the recommended group-origin-relative form is used for both bases anyway.
- `[FACT]` **Display.** The frontend formatter already renders a Time-of-Day instant as `(origin_time_of_day_ns + elapsed) mod 24 h`; a group table reuses it with the group origin's anchor.
- `[OPEN]` **Unsupported / ambiguous, reported:** multi-day clock-only axes; clock readings that cannot prove the same day (cross-member equality means "same clock reading", **dates unverified** — the interface must say so); a post-midnight recording that physically overlaps a pre-midnight one but is not grouped (existing authoritative behaviour, not changed).

## 7. Proposed group identity and lifecycle contract `[PROPOSAL]` (for owner review; nothing implemented)

### 7.1 Identities

| Identity | Definition | Owner of the definition |
|---|---|---|
| `recordingId` | `source_id` — also the independent table's identity (unchanged) | shared |
| `groupId` | the authoritative `TimeGroup.group_id`, **which equals the origin member's `source_id`** and changes whenever the earliest member changes (unchanged, never reused as a table identity) | shared Time Group derivation |
| `syncTableId` | `"sync:" + groupId` — a separate namespace (a source id is a UUID and never starts with `sync:`) | Table page, presentation only |
| `membershipToken` | hash of the sorted authoritative member ids of the group | derived |
| `participantToken` | hash of the sorted ids of members with an active column, in the table's column order | derived |
| `timingToken` | the ordered `(source_id, time_reference_revision)` of **every authoritative member** plus the **page-session identity** (G7) and the basis kind | derived |
| `unionRevision` | hash(`participantToken`, the participants' `timingToken` part, basis kind, schema version) — the identity of the union index | server |
| state validity | a stored synchronised-table state is valid only while its recorded `(membershipToken, participantToken, timingToken)` equals the current one | Table page |

The hazard found in S5a-0 — the independent table and the group share an identifier today (`group_id == origin source_id`) — is removed by the `sync:` namespace; the engineering identifier is never altered.

### 7.2 What each change requires

| Change | Union rebuild | Columns only | Presentation only | Interaction-state invalidation |
|---|---|---|---|---|
| Add a channel of an already participating recording | **no** | yes | | **no** (rows unchanged) |
| Remove a non-last channel of a participant | no | yes | | no |
| First channel of a non-participating member (it becomes a participant) | **yes** (incremental where the index allows) | yes | | **yes** — a different row set; the table starts with its complete range |
| Last channel of a participant deactivated | yes (participant leaves) | yes | | yes; with fewer than two participants the group table disappears and the independent tables are restored |
| Source added to the workspace | only if it becomes a participant | | | yes if it joins the group (membership token changes) |
| Source removed | only if it was a participant | | | yes for its group; surviving recordings' independent states are untouched |
| Group origin changes (earliest member changes) | no, unless membership / timing changed | | label (`groupId`) | via the tokens above |
| Time-reference interpretation set / cleared on any authoritative member | **yes** if a participant's keys change; membership is re-derived either way | | | **yes** — cleared with a visible message, never reinterpreted (S4 rule) |
| Display timezone change | **no** (keys are canonical) | | **yes** (UAT-003 path) | no |
| Independent ⇄ synchronised toggle | no (cached union reused while valid) | | | no — each mode restores **its own** saved state |
| Workspace reset | drop | | | drop everything |
| Navigation away and back | no | | no | no |

`[PROPOSAL]` The conservative rule "invalidate on any change of the authoritative membership" is simple and safe; the alternative (keep state when only a non-participant joins and the union is provably unchanged) is a refinement for the owner to approve (U-5).

### 7.3 State model (P-2)

Per recording: the S4 state object (drafts, applied range, popover, scroll) — **unchanged and kept while synchronised mode is displayed**. Per synchronised group: a separate object under `syncTableId` with its own drafts, applied range, navigation and scroll, stamped with the validity tokens. Entering synchronised mode starts it with the complete union (individual ranges never restrict it); leaving it restores the independent states if their recording identities and revisions are still valid; re-entering with identical tokens restores the synchronised state; any token difference starts with the complete range. Nothing inherits logical row indices: the union uses its own row positions, never a member's native row numbers. The applied range stores the exact From / To integers (as S4 does), so it can be re-resolved when the same group is shown again.

### 7.4 Requests `[PROPOSAL]`

Every union request carries the group identity, the participants in column order, the page-session-scoped timing revisions and `expected_union_revision`; a mismatch is a 409, the same pattern as S4's `expected_time_reference_revision`. A refused group returns the refusal codes and the member that caused each, never a partial union.

## 8. Oracle A — source-level mathematical truth (design and results)

`backend/tests/table_s5_oracle/oracle_a.py`; **no `app` import**. Source specifications for COMTRADE (all CFG fractional digits, integer `ts`, decimal `timemult`, zone offset), BEN32 (trigger, base-100 digits, `rate_field`, pre-trigger count), CSV absolute text stamps, Excel numeric serials and Time-of-Day clocks. For each: the **truth** (exact `Fraction` seconds), the **importer model** (every rule cites the production line it models) and the **canonical key**, with an exact decomposition

`key − truth = start_loss + float_elapsed_error + key_rounding`

(all `Fraction`s; the identity is asserted exactly, `|key_rounding| ≤ ½ ns`, `|float_elapsed_error| < 1 ns`).

`[FACT]` Results (50 tests):
- The independent calendar agrees with the standard library on eight boundary dates from year 1 to year 9999 (leap day, the epoch, year 2262 and year 9999 included).
- **Model fidelity:** the real COMTRADE provider (seven synthetic files, 9 / 6 / 1 / 0 fractional digits, ns-resolution `ts`, a repeated `ts`, midnight, year 2099), the real `BenHeader.start_time_utc` and `BenRecord.time_axis`, the shared normalisation functions and the real `openpyxl` read produce the oracle's start, float64 axis and canonical keys exactly; the production composition (`build_time_info` + `_elapsed_ns_array`) gives the same keys.
- **Source → canonical differences (importer limitations, never merge defects):** a start offset carried in CFG digits 7–9 (1, 100, 900, 999 ns) is **truncated away**: the sources differ, the canonical keys are equal, every sample falsely coincides. 1,000 / 1,500 / 2,000 ns survive to the microsecond. The same offsets carried as nanosecond `ts` values are **preserved exactly**. BEN's derived start is off by an exact ±1000/3 ns (10 and 11 pre-trigger samples at 1,200 Hz); at 4,800 Hz, two physically coincident grids (trigger 625 µs apart) are **separated** by about 667 ns because each start is rounded separately — all 28 true pairs are missed. Excel numeric-date cells collapse sub-millisecond neighbours (7 values → fewer distinct stamps). Equivalent instants written in different zones share keys.

## 9. Oracle B — canonical synchronisation truth (design and results)

`oracle_b.py`; **no `app` import**; written for clarity, not speed (dictionaries and sorting). Input: each authoritative member's canonical keys, `active`, columns, basis kind, anchor authority and axis support. Output: the union, or refusals.

Encodes the approved policies: exact key equality; Policy C refusals (`duplicate_timestamp_keys`, `non_monotonic_timestamp_axis`, `unsupported_time_axis`, `mixed_time_bases`, `timestamp_anchor_not_authoritative`), each naming its member; inactive members contribute nothing; fewer than two participants is an ordinary table; windows; the inclusive range and nearest-row rules of S4 on the union axis (equally near → the earlier; outside the coverage → no row); a window-independent row identity (`a:<epoch_s>:<ns>` / `t:<ns>`).

`verify.py` holds an **independent brute-force union** (insertion into a list, linear scans) and the checkers for the ten approved properties. `[FACT]` Results (65 deterministic tests + the property suite): the oracle and the brute-force union agree on every scenario; the canonical → synchronisation difference is **zero** wherever the canonical keys are given. Source → canonical and canonical → synchronisation differences are reported separately in the tests' names and comments, as the brief requires.

`[OPEN U-1]` **How an inactive member with invalid timing affects a group it bridges.** Row-level integrity (duplicates, order, unsupported span) only matters for a member that contributes rows. An **anchor** that is not authoritative is different: it establishes the group relationship itself, so refusing it would only be *removed* by silently dropping the bridge and deriving a Table-specific group — which the owner forbade. `[PROPOSAL]` (`all_members`, the default in the oracle): the group is refused with a reason that names the inactive bridge; nothing is removed and no replacement group is derived. The alternative (`participants_only`) would synchronise two recordings on a relationship that only the invalid bridge establishes. Both are implemented and tested; the owner chooses.

## 10. Deterministic fixture coverage (brief section 14)

All in `test_table_s5a0_oracle_b.py` unless noted; expectations are hand-derived from the construction.

| Brief | Covered by |
|---|---|
| A exact coincidence | identical axes, different values, multiple columns, columns never change rows |
| B different rates | 5 kHz × 1 kHz partial coincidence (10 of 12), different durations, non-coincident interleave |
| C small offsets | 1 / 100 / 900 ns / 1 µs, both mechanisms; preserved versus lost (Oracle A, section 8) |
| D non-integer intervals | 1,200 / 4,096 / 4,800 / 9,600 Hz (strictly increasing, ≤ 1 ns from truth); a 1,200 → 9,600 Hz multi-rate recording |
| E rounding | exact halves (4,096 Hz: 976,562.5 → 976,562; 2,929,687.5 → 2,929,688), float neighbours via `nextafter`, large elapsed, the 2⁵³ ns guard (a float spacing of 1.86 ns at 104 days shows the guard is **not** a proof of 1 ns resolution) |
| F duplicates | repeated `ts`; ms stamps at 5 kHz (800 duplicates in 1,000 rows); 2 MHz in whole µs (1,000); multiple repeats; duplicates shared with another recording; an inactive recording's duplicates ignored; another group unaffected |
| G invalid axes | out of order; unsupported span; non-finite; both codes together; missing timing / provenance / fallback (provenance tests) |
| H absolute | equivalent instants in two zones; midnight in one zone but not another; negative native elapsed; future, pre-1970 and year-9999 instants; the int64 limit (year 2262) |
| I Time of Day | overlapping / non-overlapping; midnight crossing and the no-cross-source-shift rule; absolute separation; repeated clock readings; multi-day refusal |
| J membership | two overlapping (inclusive touch; a 1 µs gap separates), transitive three, multiple groups, elapsed-only singletons, an inactive bridge, no coincident samples, different coverage, single participant, group-id change when an earlier source joins |

## 11. Randomised property tests

`test_table_s5a0_properties.py`: 300 seeded random groups (plus 150 clean-group seeds), each checked against the ten properties and the brute-force union; the seed is in the test id; `TABLE_S5_PROPERTY_SEEDS` / `_SEED_START` widen the range. **Run: 6,300 seeds in the stress pass, none failing.** Seven mutation tests feed deliberately broken unions (a dropped row, a duplicated row, rows out of order, a wrong native index, a present sample shown as missing, a tolerance merge, a wrong column set) and all are detected. A non-vacuity test requires every outcome and every refusal code to occur, coincidences to occur, and inactive members to be present. No new dependency.

## 12. Synthetic multi-recorder benchmark fixture

`table_s5_oracle/benchmark.py` — pure arithmetic, no stored file, identical on every machine; pinned by SHA-256 of the key arrays. Seed `20261206` (only the value generator uses it).

| Recording | Rate | Rows | Role |
|---|---|---|---|
| R1 | 5 kHz | 151,713 | long reference grid |
| R2 | 4.8 kHz | 30,000 | interleaved (37 µs phase) |
| R3 | 5 kHz | 22,000 | continues R1's grid: **3,239** keys shared with R1 |
| R4 | 5 kHz | 12,000 | own grid (61 µs phase) |
| R5 | 9.6 kHz | 6,409 | interleaved (91 µs phase) |
| R6 | 1.2 kHz | 5,000 | interleaved (153 µs phase) |
| R7 | 5 kHz | 1,854 | wholly inside R4's grid: **1,854** keys shared with R4 |

`[FACT]` 228,976 native rows; **223,883** distinct canonical keys (numpy `np.unique`, an independent method); exactly two of the 21 pairs coincide and no key is shared by three recordings; 413 analog and 1,166 digital channels in the published ranges; one authoritative group of seven (R1 is the bridge — without it R3 splits off exactly where the timeline does). Expected missing cells for one column per recording: 223,883 × 7 − 228,976 = **1,338,205**; 5,093 rows carry two samples. With R2, R5 and R6 inactive the union is 182,474 rows. A scalable variant (`build(scale)`) keeps the coincidence ratio; the values come from a pure function so no value matrix is stored. Oracle B's result on the full fixture matches all of the above. The construction reproduces **no** private value, name or timestamp; its aggregates are the anonymised figures already published in the design specification (section 8.1).

## 13. Recommended timestamp transport contract `[PROPOSAL]`

`table_s5_oracle/transport.py` is the executable reference; `[FACT]` the arithmetic below is tested.

- **Never one JavaScript Number for an absolute key**: about 1.77 × 10¹⁸ > 2⁵³ − 1, and beyond the year 2262 it exceeds int64 as well (a numpy int64 absolute union axis is not universally safe; `datetime` allows year 9999).
- **Primary (recommended):** group-origin-relative integer nanoseconds (signed), with the group origin sent once in the existing split form (`origin_epoch_s`, `origin_frac_ns`, or `origin_time_of_day_ns`). It is exactly the S3 / S4 `elapsed_ns` shape, so **the existing frontend formatter (`wwTpFmtTimeline(meta)`) can format the group axis unchanged**, absolute and Time-of-Day alike, negative offsets included.
- **Safety condition:** exact while |offset| ≤ 2⁵³ − 1 ns (about 104.25 days). Each member is already inside that guard from its own origin, but a **group** can span more: S5a-1 must check `max_key − origin ≤ 2⁵³ − 1` and either refuse the group with a stated reason or switch to the split pair per row (always exact, larger). `to_relative` refuses rather than rounds.
- **Three things kept apart:** *integer transport safety* (the guard above); *floating-point timestamp resolution* (float64 elapsed spacing exceeds 1 ns beyond about 97 days, so the guard is not proof of 1 ns resolution); *source-supported precision* (importer-dependent, section 3). S5a-0 expands none of the limits.

## 14. Backend union architecture comparison `[PROPOSAL]`

Measured prototypes (`scripts/diagnostics/table_s5a0_union_architecture.py`; evidence `docs/project-memory/evidence/table-s5a0-union-architecture.txt`; synthetic fixture; one machine class — Windows 11, 14 logical CPUs, Python 3.12, numpy 2.4; medians of five runs; **prototype figures, not production results**). All three agree with each other row for row on 27 windows per scale.

| | O1 dense: union key array + one int32 map per member | O2 sparse: int32 union position per native row | O3 implicit: only the shared keys + rank selection |
|---|---|---|---|
| Resident, fixture (229 k rows) | 8.1 MB | 0.9 MB | **0.09 MB** |
| Resident, 10× (2.3 M rows) | 80.6 MB | 9.2 MB | **0.87 MB** |
| Resident, 30× (6.9 M rows) | 241.8 MB | 27.5 MB | **2.6 MB** |
| Projected 100× (22.9 M rows) | 806 MB | 92 MB | 8.7 MB |
| Four cached groups, 100× | 3.2 GB | 366 MB | 35 MB |
| Build, fixture / 10× / 30× | 183 ms / 2.8 s / 8.9 s | 16 ms / 139 ms / 443 ms | 32 ms / 281 ms / 824 ms |
| 200-row window (first / middle / last), fixture / 10× / 30× | 0.001–0.002 ms | 0.4–0.8 / 4.3–5.9 / 13–15 ms | **0.7–1.5 / 0.7–1.0 / 0.8–1.0 ms** |
| A seventh recording joins | full rebuild 148 ms | full rebuild 10 ms | **3.6 ms** (pairwise shared keys only) |
| Complexity | lowest | low | highest (rank selection, k-way window) |
| Range / nearest | binary search on the union array | positional search | rank of a key in O(M log N) |

`[FACT]` The union **key index** is small next to the sample values: even O1 is 8 MB for the benchmark against 56 million native cells; the dense **value** matrix (never built) is the only structure that would be large. Adding a channel of an already participating recording changes no option.

`[PROPOSAL]` **Recommendation for S5a-1: O3 (implicit union with a coincidence index), with O1 kept as an in-test reference.** Reasons: size-independent window latency and near-zero resident memory (bounded growth with many cached groups); the only index that updates incrementally on a membership change; and the shared-key index is exactly the quantity P-1's policy cares about. Its extra complexity is contained by two independent references (Oracle B and the O1 prototype) and the property suite. O1 is the right fallback if the owner prefers the simplest design: at the benchmark scale it costs 8 MB and answers a window in microseconds, and a bounded least-recently-used cache of group revisions would cap it. **Decision `[OPEN U-4]`** (also: whether a bound on cached group revisions is required, and its size).

## 15. Performance measurement plan (S5a-1 / S5c)

The previously proposed targets stay **provisional** `[PROPOSAL]`: first synchronised window of the benchmark fixture ≤ 500 ms; browser JS heap ≤ 150 MB; no whole-recording value copy per request. No S5 performance has been measured — only the prototypes in section 14.

- **Environment:** record OS, CPU, memory, Python and numpy versions, storage, loopback transport and whether other sessions are running; one process; the fixture generated in-process (no disk); Chromium for the browser figures; at least five runs per scenario, report median, p95 and maximum.
- **Scenarios:** cold (first request after upload; process cold) versus warm (index built, value chunks cached); first window; subsequent windows (sequential scroll); distant-row navigation (random and end-of-axis); filter application (inclusive range) and Go to Time (nearest); union construction cost; cache memory (server RSS delta and tracemalloc peak; browser heap); group-revision rebuild cost for each trigger of section 7.2; the independent → synchronised → independent round trip.
- **Workloads:** the fixture; 10× and 30× (and the formula for 100×); four groups held at once; 20 repeated membership changes (memory must not grow beyond the configured bound).
- **Instrumentation:** a counter of bytes copied from native arrays per request (the "no whole-recording copy" target is evidence, not an assertion); request count per window; the S4 perf spec's harness conventions.
- **Reporting:** MET / NOT MET / NOT MEASURED against each target, as S3 did; synthetic data only.

## 16. DEC-222 confidentiality verification

- `[FACT]` Every fixture is generated from numbers chosen in this slice; recordings are named `R1`–`R7`, `STN`, `SYNTH …`; no owner recording, recorder identifier, event timestamp, recording-derived value, organisational path or private reference configuration is read by the tests or committed. The benchmark's aggregates are the anonymised ones already in the design specification.
- `[FACT]` The previously lost scan mechanism is **reconstructed**: `scripts/publication_confidentiality_scan.py` scans every commit message and every line each commit adds (all file versions, not only the final tree), flags added binary files for the provenance review, applies generic rules (user and drive paths, cloud-storage paths, e-mail addresses, private network addresses, credential shapes) plus a **private deny-list supplied at run time** (`--denylist`, `--reference-config`, or `PUBLICATION_SCAN_DENYLIST`), never prints a matched value (only the rule, the position and a count), and distinguishes newly introduced exposure from information already public in a baseline (`--baseline`, checklist item 6). `--self-test` proves detection without any private input. No deny-list content is committed.
- `[FACT]` Local review of the first three S5a-0 commits (`84477d3..fc3fc25`): **no findings** — 922 private deny-list terms (built at run time from local private sources, never printed or committed) and 10 generic rules; 9 deny-list terms were reported as already public in the published baseline (ordinary words, not newly introduced exposure); no binary file was added. The final commit is scanned after it is made; the result is in the completion report. Private evidence archives were read only to build the deny-list and are untouched.

## 17. Unresolved owner decisions and implementation blockers

| # | Decision | My recommendation | Blocks S5a-1? |
|---|---|---|---|
| U-1 | An inactive member with a non-authoritative **anchor** that bridges a group | `all_members`: refuse the group, name the bridge, remove nothing | needs an answer before the eligibility rules are final |
| U-2 | BEN5K interim eligibility without an importer indicator | decide from the retained raw trigger bytes; fail closed without them; request the indicator as a separate enhancement | needs an answer |
| U-3 | Excel numeric-date cells (millisecond resolution, unrecorded) | eligible, with the precision tooltip; or refuse until the resolution is recorded | needs an answer |
| U-4 | Union architecture (O1 / O2 / O3) and any bound on cached group revisions | O3, with O1 as the test reference; a bounded LRU | approval of the design |
| U-5 | Invalidate synchronised state on any authoritative membership change, or only when participants / timing change | invalidate on any change (simple, safe) | refinement only |
| U-6 | A group spanning more than 104 days | refuse with a stated reason (or send split pairs) | needs an answer |
| U-7 | Authorise the separate metadata enhancements (BEN5K integrity flag, `reconstructed` for every spread axis, Excel resolution, COMTRADE original digits) | authorise as a separate slice; not required for S5a-1 | no |
| U-8 | Wording of the Time-of-Day "dates unverified" note and the precision tooltip | to be agreed in S5b | no (frontend) |

No technical blocker exists: the key, the oracle, the fixtures, the transport and an architecture are in place.

## 18. S5a-1 entry criteria

1. Explicit owner authorisation of S5a-1.
2. Decisions U-1, U-2, U-3, U-4 and U-6 recorded.
3. The identity and lifecycle contract (section 7) approved or amended.
4. The transport contract (section 13) approved.
5. The S5a-1 test plan fixed: the engine is compared with Oracle B on fixtures A–J, the ten properties on seeded scenarios, and the benchmark fixture (union size 223,883, 1,338,205 missing cells, 5,093 shared rows, pinned checksum).
6. No change to importers, the shared timestamp authority, Time Group derivation or the Waveform (unchanged constraint).
7. DEC-222: synthetic fixtures only; the confidentiality scan run over the new commits.

## 19. Validation performed

Run: `backend/tests/test_table_s5a0_*.py` — **588 passed, 23 skipped** (the skips are clean random scenarios with fewer than two participants), plus the 6,300-seed stress pass. Existing regression tests run: **693 passed, 0 failed** — the S0 baseline, Table service / data / time services and APIs, display-timezone and S4 static guards, source timezone, synchronisation domain and service, BEN parser / import / BEN5K API, COMTRADE provider, Time Group domain / service / API, time-axis normalisation and service, CSV / Excel conversion, disturbance-record domain. Not re-run: the full backend and browser suites (documentation, test-support and diagnostic changes only; `git diff 84477d3 -- backend/app frontend` is empty).

## 20. Verdict

**READY WITH CONDITIONS** for S5a-1. The key is verified identical to the existing canonical representation; the oracle, fixtures and benchmark exist and are exercised; the architecture and transport are recommended with measurements. The conditions are the owner decisions U-1, U-2, U-3, U-4 and U-6 and the approval of the identity and lifecycle contract. Nothing blocks on engineering.

## 21. Files and commits

| Commit | Content |
|---|---|
| `01f3064` | owner decisions: DEC-221 Amendment 8, S5 plan update, specification note, state / handoff |
| `fed464f` | Oracle A and B, eligibility reference, transport reference, production bridge, deterministic fixtures A–J, provenance characterisation |
| `fc3fc25` | seeded property tests, mutation checks, the pinned benchmark fixture |
| the commit adding this record | this record; `scripts/diagnostics/table_s5a0_union_architecture.py` and its evidence; `scripts/publication_confidentiality_scan.py`; the Time-of-Day exactness test; DEC-221 / state / handoff entries |

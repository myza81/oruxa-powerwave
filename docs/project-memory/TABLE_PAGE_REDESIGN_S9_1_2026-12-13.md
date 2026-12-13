# Table Page Redesign — S9-1 engineering hardening: timestamp-array write protection (2026-12-13)

> **Accepted by the owner on 2026-12-13 ([DEC-221 Amendment 36](DECISIONS.md)) at `e3cc354` / `0528e4e`** (production trees `backend/app` `5a889e9…`, `frontend` `497d8d1…`). The accepted wording is *write protection of the owning timestamp array with cache-admission safeguards*, **not absolute immutability**; the residual limitations of section 9 are retained. The float analogue channels that share the owning pandas block **become read-only** (finding F-2); the final release-level regression must therefore include the existing analogue processing, conversion and calculation workflows. No further ownership refactoring, array duplication or cache optimisation is authorised.

**Status: S9-1 COMPLETE LOCALLY — awaiting owner review. Nothing was pushed, merged or deployed; the deployed S8 configuration, PROD exposure, workflows and VPS infrastructure are unchanged. S8 owner UAT is NOT accepted by this record, and the Table redesign is NOT declared complete.**

Authority: the owner's S9 decisions of 2026-12-13 ([DEC-221 Amendment 35](DECISIONS.md); D-1, D-2, D-4, D-5 and D-9 approved; the S9-0 record at `b7ec883` accepted). Labels follow [README.md](README.md): **[FACT]** verified here by code, git or a probe; **[DECISION]** owner-approved; **[DELEGATED]** an implementation choice made under that approval, open to owner review; **[PROPOSAL]**; **[OPEN]**. No recording identifier, workstation path, private term or deny-list location appears in this record (DEC-222).

## 1. Identities [FACT]

| Item | Value |
|---|---|
| Branch / worktree | `feature/table-s9-final-hardening` (own worktree), from the S9-0 tip `b7ec883` |
| Implementation commit | `e3cc354` (code and tests; the documentation commit follows it on the branch) |
| `backend/app` tree | `1899f49…` at the S8 candidate and at `b7ec883` → **`5a889e969e4a756bb77edf6e8f572e7eb63ddf3f`** at `e3cc354` |
| `frontend` tree | `497d8d1e5fbb6c2a7b6f2a8658943511a1f784a8` — **unchanged** (verified equal at `b7ec883`, `13445c3` and `e3cc354`) |
| Deployed S8 candidate | `uat/dev-table-s8-20261212` = `13445c37a42ac689a01ab545a5cb50c0a7203f7b` (remote head re-verified; untouched) |
| `origin/main` | `930c782` (fetched; unmoved); the branch is 140 commits ahead, 0 behind at the S9-0 tip |

## 2. The weakness, stated precisely [FACT]

Two caches decide from the *identity* of the array that owns a recording's sample instants, not from its content: the S3 axis-profile cache (`table_data_service`) and the S8 timing-proof cache (`calculated_timing_service`). That is sound only if the array cannot change in place. DEC-015's "never mutated in place" was a convention. S9-0 demonstrated that an ordinary pandas assignment (`loc`, `iloc`, `at`) writes into the owning array in place while every fact the S8 key records (owner identity, address, shape, strides, first / middle / last instant) stays identical, and that the S3 cache had no content check at all. **No application code performs such a write** (static audit; the runtime audit of S8; 6,000+ backend tests with the arrays frozen). This is a latent hazard, **not** an observed production numerical error, and this record does not describe it as one.

## 3. Ownership findings (verified on pandas 3.0.2 / NumPy 2.4.6) [FACT]

1. A frame column handed out by `to_numpy()` is a fresh **read-only view**; the stable object is the **owning ndarray** at the end of the `.base` chain: a 2-D block `(columns, rows)` holding every same-dtype column, so `time` and the float analog channels share one owner and an integer digital block is a different one. Freezing a *view* does not freeze the owner.
2. Freezing the **owner** (`flags.writeable = False`, zero copy) makes `loc`, `iloc`, `at`, `iat` raise `ValueError` for `time` and for the channels sharing the block, and makes **every view created afterwards read-only**, including the public `Series.array`, `Series._values` and the private block accessors (all re-checked after the freeze).
3. A view created **before** the freeze keeps its own writable flag and writes through to the frozen owner (verified; tested as a documented residual). It cannot be detected from the owner.
4. Several operations do not write into the frozen owner but **install a new, writable owner under the same frame object**: `df["time"] = …`, `sort_values(inplace=True)`, `replace(inplace=True)`, `update`, and the private `_consolidate_inplace()`. The old owner is untouched; the frame now reads from an owner nobody froze. *Correction of the S9-0 record (section C.2, point 6):* `_consolidate_inplace()` replaces the owner **only on an unconsolidated frame** (for example one to which a second float column was added after construction); on a dict-built frame it does nothing. The more important finding is the public in-place operations above.
5. Dict constructors **copy** their inputs (including a column slice of a 2-D array, which the COMTRADE provider passes); an ndarray constructor shares only with `copy=False`, which no production code uses. The three providers build the frame before registration; no writable alias of a registered frame's memory is created by the application (static guard, section 7).

## 4. Implementation [FACT]

* **`app/domain/timestamp_ownership.py`** (new, domain layer, no framework): `owning_array`, `freeze_owner` (idempotent, zero copy, never touches another array), `freeze_frame_time` (a frame's `time` owner; fails safe on a missing column or a non-frame), and `anchor` (owner and token, or **None** for a writable owner, a non-1-D array or a chain without an ndarray owner).
* **Registration boundaries (the actual ownership boundary):** `WorkspaceRegistry.add` freezes the owner of the recording's `time` column; `CalculatedChannelRegistry.add` freezes the owner of the result's `time` (normally the *same memory* as the reference recording's axis, already frozen; otherwise the result's own array). Only `time` is addressed; `values` of a result is never frozen. Done before the object becomes visible and outside the registry lock.
* **S3 axis-profile cache:** an entry now also records the owner's token and a weak reference to the owner. A hit needs the same frame, the same owner, the same view, an equal key and a still read-only owner. A profile is admitted only if the owner is read-only before and after its computation and unchanged; otherwise it is computed from the live array and returned, never stored.
* **S8 timing-proof cache:** `_array_token` returns None for a writable or ownerless array, so `timing_proof_key` returns None and the existing full check answers (nothing stored, nothing served). The first / middle / last instants stay in the key as a diagnostic tripwire (not a proof). **A pre-existing gap was closed here (section 6, finding F-1):** the proof is computed on the exact state its key captured.
* Docstrings that described the contract as unenforced (`ActiveSource`, the proof-cache module) were updated; no behaviour in them changed.
* **Not changed:** calculation mathematics, the 300 ns calculation tolerance, canonical timestamp keys and precision, reference axes, calibration and measurement-reference restrictions, result revision and staleness, retrieval, copy and export semantics, cache capacities, per-workspace limits, eviction and reset behaviour, the frontend, any API, dependency, setting or infrastructure.

## 5. How writable owners, aliases and replacements are handled

| Situation | Handling |
|---|---|
| Owner writable (never registered, or re-enabled) | Not anchorable: S8 → full check, nothing stored; S3 → fresh profile, nothing stored. The answer is the authoritative one in both cases |
| Owner replaced by a new writable array (`df["time"] = …`, in-place sort / replace / update, block consolidation) | New owner is writable → not anchorable; and a different identity, so an old entry cannot match |
| Replacement owner that is itself read-only | A different array → different token and weak reference → a miss; the new array is cached from then on |
| No ndarray owner (the chain ends in bytes or another buffer) | Not anchorable; nothing frozen; full check |
| Source replaced under the same id, source removed, workspace reset | Unchanged existing behaviour (new arrays, new keys; removal and reset evict); re-verified |
| State changes while a proof is computed | S8: computed on the captured state; stored only if the key is unchanged afterwards. S3: stored only if the owner is the same, read-only and unchanged afterwards |
| Writable view created **before** registration; deliberate `flags.writeable = True` | **Not detectable** — residual limitation (section 9) |

## 6. Findings and deviations

* **F-1 (new, in scope of A3/A4) — an A-B-A mixed-state proof gap in the S8 cache that predates S9-1.** The S8 code built the key, ran the comparison against the *live* registries, then re-read the key and stored the proof if the two keys were equal. A state that flipped to another and back between the two reads therefore stored the outcome of the *other* state under the original key. Demonstrated on the unmodified S8 baseline (a recording flipped and flipped back during the check; the next request in the original state was served the other state's "incompatible"). It became visible during S9-1 because the existing concurrency test (`test_concurrent_readers_and_a_mutator_never_error_and_the_settled_state_is_exact`) went from passing 6/6 on the baseline to failing 5/6 once the registration freeze lengthened the mutator's step, and was traced to this cause. **Fix:** the key walk captures the recordings, parents and sample-instant arrays; the comparison runs on that capture. The re-read rule is kept. After the fix the same test passes 6/6, and a deterministic flip-and-back test fails if the capture is removed (mutation-checked). This is a deviation from "narrow": the production diff is larger than S9-0's estimate (≈20 lines) — about 140 changed production lines — because of this correctness fix.
* **F-2 [DELEGATED] — protecting only the `time` owner also makes the float analog channels beside it read-only** (they share the block; avoiding it would require a copy, which the owner excluded). An integer digital block is untouched. No test or production path writes a registered channel.
* **F-3 [FACT] — the publication scanner has a blind spot** (section 10).
* **F-4 [FACT] — `HANDOFF.md` carries a stray NUL byte** that makes git treat some historical versions as binary. Not modified here.

## 7. Targeted validation (DEC-221 Amendment 16) [FACT]

All results are for `e3cc354` (production tree above), Python 3.12.10, pandas 3.0.2, NumPy 2.4.6.

| Set | Result |
|---|---|
| New `test_timestamp_array_ownership_s9.py` | **42 passed.** Mutation-checked: removing the writability refusal fails the writable / replaced / consolidated-owner tests of both caches; removing the registry freeze fails the freeze tests and the S3 reuse tests; removing the captured-state computation fails the flip-and-back test; removing the owner-identity check in the S3 lookup is covered by the token (a redundant guard against identifier reuse) |
| Cache, S8 audit, exact-inventory guards (`test_shared_profile_cache_concurrency`, `test_table_sync_c1_characterisation`, `test_table_sync_lifecycle`, the S8 proof-cache and immutability files, NF-3B / NF-3E guards) | 227 passed before the final docstring edits; 128 passed on the committed tree (the new file plus the proof-cache, immutability, profile-concurrency, NF-3B baseline and NF-3E guard files) |
| Wider affected set: all `test_table_*`, `test_calculated_*`, `test_workspace*`, `test_timestamp*`, `test_shared_profile*`, `test_nf3*`, `test_time_reference*`, `test_synchron*`, sources API, BEN-5000 API, source timezone | **3,830 passed, 97 skipped, 0 failed** (6 min 11 s) |
| The S9-0 compatibility probe | 11,433 passed with the owners frozen by a test-only plugin — **supporting evidence only**, not final implementation validation; not re-run |

What the new tests demonstrate: registration protection without a copy; the loc / iloc / at / iat paths (and a channel in the shared block) raise; an integer block is not frozen; post-freeze views are read-only including public pandas accessors; replacement, calculated-result ownership and shared reference axis; idempotence and fail-safe behaviour; time-reference correction leaves arrays frozen and unchanged; S3 reuse, refusal, the **original weakness** (an interior edit outside the tripwire positions leaves the S8-style token unchanged — shown — and is nevertheless recomputed), replaced and private-block-replaced owners, mid-computation movement, capacity; S8 initial computation, reuse (the element comparison is skipped), writable / replaced / consolidated owners, ownerless arrays, flip-and-back, removal / replacement / reset, bounds; through the real endpoints: independent and cross-recording calculated windows, an untrusted array refusing reuse but not data, an incompatible result still refused, CSV and XLSX export (independent and synchronised) leaving every axis byte unchanged, a workspace reset; the static guards (`_mgr`, `_values`, `_consolidate`, `copy=False` frame constructors, public `.array` on a waveform column, re-enabling writes) with a self-test of each pattern, and an assertion that exactly the two registries freeze. Clipboard retrieval uses the same backend windows as the independent and synchronised endpoints exercised above. Not run: browser specifications (no frontend change; Amendment 16).

## 8. Representative performance (before / after; no campaign) [FACT]

One recording pair of 10⁶ samples, local workstation, medians. Before = the deployed S8 production tree; after = `e3cc354`.

| Measure | Before | After |
|---|---|---|
| Timing check, no cache | 18.1 ms | 16.1 ms |
| Timing check, cache cold | 19.7 ms | 16.8 ms |
| Timing check, cache warm | 0.155 ms | 0.093 ms |
| Axis profile, cold | 35.3 ms | 34.5 ms |
| Axis profile, warm | 0.008 ms | 0.034 ms |

The S8 benefit is retained (≈180× warm versus cold). The S3 warm hit is now a few tens of microseconds because the live owner is checked on each hit; it is still ≈1,000× cheaper than computing. Differences of this size are within run-to-run noise except the S3 warm figure, which is a real, small, deliberate cost of the ownership check.

## 9. Residual assumptions and limitations

1. **A writable view created before registration** still writes through to the frozen owner and cannot be detected. No production path creates one (section 3.5, static guard). If one were ever introduced, both caches would trust a changed array.
2. **A deliberate `flags.writeable = True`** followed by an edit and a re-freeze is undetectable (the first / middle / last tripwire is not a proof). The static guard forbids the construct in application code.
3. The guarantee covers the `time` owner only; no claim is made about content of other columns beyond the shared float block.
4. Sample instants are protected; the *content* of other registries and dataclasses is not.
5. **New release blockers: none.** The items below are unchanged from the S9-0 gates.

## 10. Exposure of the redesigned Table on DEV — assessment only (D-2) [FACT / PROPOSAL]

* **Current mechanism [FACT]:** `wwTpPreviewEnabled()` (`table-page.js`) is true when `POWERWAVE_CONFIG.featureFlags.tablePage === true` or the address carries `?tablePage=1`. When true, a "Table (preview)" entry is added to the Main Sidebar **next to** the legacy Table entry; nothing is replaced. `config.js` is generated at container start by `frontend/docker-entrypoint.d/10-powerwave-config.sh` from environment variables; the entry point already has the precedent of environment-restricted flags (the nominal-frequency Manual control is accepted only for `ENVIRONMENT=development`, and the container refuses to start otherwise; the RMS display follows the backend's own release rule). The checked-in `config.js` carries only `rmsDisplay`.
* **Smallest maintainable DEV exposure [PROPOSAL, not implemented]:** add one explicit, default-closed environment variable to the same entry point (for example a `TABLE_PAGE_ENABLED` accepted as 1 / true / yes and only for a non-production `ENVIRONMENT`, with the same fail-at-start rule for production) that emits `tablePage: true`; set it in DEV's environment file only. No hostname appears in the application. Effect: the redesigned page is reachable from a visible entry alongside the legacy Table, with `?tablePage=1` unchanged; the legacy Table, Split View and `GET /sources/{id}/table` are untouched; rollback is clearing the variable.
* **What the owner's wording may additionally require [OPEN, needs approval]:** "the redesigned Table the *default*" could mean (a) the preview entry visible on DEV (the above), or (b) the main **Table** entry opening the redesigned page, with the legacy Table kept reachable (a second flag or `?legacyTable=1`) — which needs a small frontend change and its own tests. Recommendation: do (a) first as the "DEV exposure" step, and treat (b) as a separate approved slice after owner UAT. Either needs a DEV environment-file change, which is deployment configuration and is **not** done or authorised here.

## 11. Publication scanner blind spot [FACT / PROPOSAL]

The scanner reads each commit's added lines through `git show`; for a file git classifies as binary (a text file with a NUL byte in its first 8 KiB) it prints no lines, so those versions are not text-scanned. Eleven historical versions of `HANDOFF.md` were affected. A supplementary run with text mode forced (a copy of the script outside the repository; the repository script is unmodified) reported 33 further findings, all in one published commit: 6 are the same project / governance labels as the standard run, 27 are generic local-path matches whose lines are **already present verbatim in `origin/main`'s `HANDOFF.md`** and at the tip (pre-existing public text, not introduced by this range). `[PROPOSAL]` correct the scanner (force text mode) and decide, as part of the confidentiality gate, whether those path lines in `HANDOFF.md` should be redacted going forward; no history rewrite is proposed.

## 12. Remaining owner decisions — exact S9-0 wording and recommendation

Approved by the owner on 2026-12-13: **D-1, D-2 (direction), D-4, D-5, D-9** ([Amendment 35](DECISIONS.md)). Still unresolved — **not inferred**:

| Id | Original S9-0 wording | Mode | Recommended disposition | Needed before |
|---|---|---|---|---|
| D-3 | "Legacy retirement policy: retire nothing in S9; decide whether Split View migrates off `GET /sources/{id}/table` (feature work) and the three parity points of section E" | DEFER | defer past S9; no legacy retirement is authorised | can be deferred (decide before any retirement slice) |
| D-6 | "PROD readiness gates: production values for ticket and budget settings; production sizing; the VPS read-only checks (proxy ticket logging, temp-file cleanup)" | ANALYSIS | gate PROD exposure on them; not the dark main integration | **production exposure only** |
| D-7 | "Risk acceptance or verification for: real Excel, headed Safari/iOS, clipboard permission prompts, screen reader, the time-zone database skew, the measurement-side awareness (G-2)" | UAT | owner checklist during S8/S9 UAT; unverified items recorded as accepted risks if not run | before main integration (UAT checklist) and re-confirmed before production |
| D-8 | "The release-validation gate of section K, its acceptance criteria and escalation rules" | ANALYSIS | approve as written | **before S9-3** (the single comprehensive release-level validation) |
| D-10 | "Recorded intermittents (Waveform legend visibility, two WebKit selection assertions): schedule hardening or keep as documented debt" | DEFER | keep as documented debt | can be deferred |

Nothing in the next S9 implementation stage is blocked by an unresolved D-decision. D-8 is needed before the release-level gate; D-7 feeds the S8/S9 UAT checklist.

## 13. Recommended next S9 scope [PROPOSAL]

1. Owner review of this record; acceptance (or comments) on S9-1.
2. **S9-2 (integration candidate), narrowed by the owner's D-4 order:** reconcile accepted S8 UAT corrections (when S8 UAT concludes) into this branch; **no unrelated line is merged**. Optionally, in the same slice and only with approval, the DEV exposure step of section 10(a) as environment configuration, and the scanner correction of section 11.
3. S9-3: the single release-level validation on the exact candidate, after D-8.
4. Confidentiality gate: owner decisions listed in the private summary (see section 14).

## 14. Historical confidentiality assessment — sanitised status [FACT]

The detailed assessment and the private register are kept in the private evidence directory outside every repository and are **not** reproduced here.

* **Scope assessed:** the 51 binary evidence items (PNG versions; 48 distinct paths), three previously unresolved historical terms, the publication ancestry of the intended main-integration history (`origin/main..HEAD`, 140 commits), and a fresh DEC-222 scan against `origin/main` (`930c782`) with the private deny-list under the existing fail-closed policy (922 private terms, 10 generic rules; unmodified scanner).
* **Fresh scan outcome:** standard run — 213 findings of **3 distinct terms**, in 81 commits (78 already on remote branches; 3 unpublished, which are this branch's own documentation commits carrying the same labels), **no generic-rule finding**, 51 binary items; the three terms are project / governance labels, not identifiers of any recording, site, recorder or person. Supplementary text-mode run — section 11.
* **Binary items (51):** actual recording identified 0; unknown 0; synthetic — supported by generator evidence **and** visual review 17; synthetic — supported by generator evidence only (image not individually viewed) 34. No PNG carries metadata chunks. Explicit owner authorisation on record: 26 (S1, S2a, S2b: the 2026-12-05/06 decision keeping the synthetic evidence); **25 (S4) have no explicit owner authorisation, only the slice's own statement that they are synthetic.** Recommended disposition: retain unchanged; no removal, rewrite or deletion.
* **Requiring further evidence:** 34 (individual viewing would close them). **Requiring explicit owner authorisation:** the 25 S4 items; the 27 pre-existing path lines of section 11; and, as a gate, all 51.
* **Remaining main-integration blockers:** the confidentiality gate itself (owner acceptance of the disposition above, including section 11), the `frontend/index.html` reconciliation, the release-level validation, and the D-series decisions of section 12. **The gate is NOT cleared by this assessment.**
* A one-line local-session note is recorded privately about an indexing mistake while resolving scanner term numbers; nothing was written to any repository or document.

# RMS display mode — R3: cache and resource governor

**Date:** 2026-11-29
**Branch / worktree:** `feature/rms-display-r3-cache-governor`, `D:\Programming\oruxa-powerwave\.local-data\rms-r3`, stacked on the accepted R1 documentation HEAD `b79762c` (R1 functional `dbf49d5`; accepted `main` baseline `f120f9b`). The `.local-data/rms-r0` and `.local-data/rms-r1` worktrees are untouched.
**Status:** implemented and verified locally; **accepted by the owner on 2026-12-02** (full regression, cache, governor and benchmark evidence; admission estimates 128/58/20 approved as configurable initial DEV values; `rms_too_large` eligibility reason approved; production release protection accepted; D5 approved; irregular limit retained; see [RMS_DISPLAY_R2_BACKEND_INTEGRATION_2026-12-02.md](RMS_DISPLAY_R2_BACKEND_INTEGRATION_2026-12-02.md), section 1). **Not pushed, merged or deployed.**
**Authority:** the owner's "RMS R3 Cache and Resource Governor Authorisation" (2026-11-29).

Labels follow the project convention: **[FACT]** verified, **[PROPOSAL]** not yet decided, **[OPEN]** needs an owner decision.

---

## 1. Owner decisions recorded by this slice

- **R1 is accepted** (functional `dbf49d5`, documentation `b79762c`) with the documented regression qualifications. The targeted verification after the correction of the two inventory guards is accepted; **no additional full backend regression was required for R1.** The reported interpretations are approved: a Power channel returns `quantity_not_supported`; staleness is checked before any sample is read; an unreadable calculated channel returns `channel_unavailable`; an individual unavailable channel never fails the batch; the existing detector limitations (the four false rejections) remain documented as limitations, not desired behaviour. The R4 pane-level loading animation remains a **mandatory frontend acceptance requirement** ([RMS_WAVEFORM_TOGGLE_FRONTEND_ACCEPTANCE_AND_UAT_2026-11-29.md](RMS_WAVEFORM_TOGGLE_FRONTEND_ACCEPTANCE_AND_UAT_2026-11-29.md)).
- **D4 is approved: oversized RMS computations are refused with HTTP 422 `rms_too_large`.** No chunked or overlapping RMS computation is implemented; the mathematical engine is preserved; a refusal never affects waveform upload, display or any other analysis.
- **The cache design is approved:** process-local RMS series cache, bounded eligibility-step cache, byte-capped LRU, per-workspace quota, single-flight computation, active-array lease accounting, lifecycle invalidation and protection against a late computation after deletion. No Redis, disk cache or other infrastructure.
- **Initial DEV limits** (configurable, **not permanent engineering limits and not approved production sizing**) and **HTTP 503 `rms_busy`**, including eligibility requests, are approved (section 2).
- **DEV VPS (owner's read-only measurement, a point-in-time observation, not guaranteed capacity under load):** 2 vCPU (Intel Haswell); 3,819 MiB total, 1,251 MiB used, 2,568 MiB available; no swap; DEV backend 182.8 MiB and 0.27% CPU; no container memory or CPU limit; the VPS hosts other applications.

## 2. Final settings (`app.config.RmsDisplayLimits`, `Settings.rms_display`)

| Setting | Environment variable | Value |
|---|---|---|
| RMS series cache | `RMS_DISPLAY_CACHE_MB` | **128 MiB** |
| Eligibility-step cache | `RMS_DISPLAY_ELIGIBILITY_CACHE_ENTRIES` | **4,096 entries** |
| Per-workspace quota | `RMS_DISPLAY_WORKSPACE_QUOTA_PERCENT` | **50%** (64 MiB) |
| Largest cacheable entry | `RMS_DISPLAY_MAX_ENTRY_MB` | **32 MiB** (4,194,304 samples) |
| Aggregate transient budget | `RMS_DISPLAY_TRANSIENT_BUDGET_MB` | **256 MiB** |
| Concurrent compute slots | `RMS_DISPLAY_MAX_CONCURRENCY` | **1** |
| In-flight RMS requests, waiters included | `RMS_DISPLAY_MAX_INFLIGHT` | **8** |
| In-flight eligibility requests | `RMS_DISPLAY_ELIGIBILITY_MAX_INFLIGHT` | **2** |
| Irregular record cap | `RMS_DISPLAY_MAX_IRREGULAR_SAMPLES` | **1,000,000 samples** |
| Queue timeout | `RMS_DISPLAY_QUEUE_TIMEOUT_S` | **15 s** |
| Uniform admission estimate | `RMS_DISPLAY_UNIFORM_BYTES_PER_SAMPLE` | **128** (approved 120; see 3) |
| Irregular admission estimate | `RMS_DISPLAY_IRREGULAR_BYTES_PER_SAMPLE` | **58** (approved 45; see 3) |
| Eligibility-step estimate | `RMS_DISPLAY_ELIGIBILITY_BYTES_PER_SAMPLE` | **20** |
| Eligibility batch cap | (request validation, R1) | **64 channels per request**, a code constant, unchanged from R1 |

An invalid value (non-numeric, not positive, quota above 100%, a largest entry that does not fit one workspace's quota, fewer in-flight slots than compute slots) is a start-up configuration error. **Production:** the limits are DEV sizing, so a production environment starts normally but the RMS display **computes nothing** (`RmsNotReleasedError`, `rms_display_not_released`) until `RMS_DISPLAY_PRODUCTION_LIMITS_APPROVED=1` states that the owner approved production sizing. This is deliberately not a start-up refusal: a refusal would have made every unrelated future production deployment depend on thirteen variables.

## 3. Verification of the admission estimates (a condition of the approval)

[FACT] The owner approved 120 / 45 bytes per sample "subject to verification that they cover the actual allocation path". Verified in isolated processes (peak working set, DataFrame-backed inputs, the real code paths):

| Path | Measured worst case | Approved | Result | Used |
|---|---|---|---|---|
| Uniform (cumulative-sum) RMS | 107–117.4 B/sample | 120 | covers by 2%: too thin to rely on | **128** (+9%) |
| Irregular (two-pointer loop) RMS | 41–52.4 B/sample | 45 | **does not cover** | **58** (+11%) |
| Eligibility steps (window prerequisites + detector) | 17.1–17.4 B/sample | none given | n/a | **20** (+15%) |

The measured peaks differ between runs and with how the arrays were built (the uniform path measured 115–117 on one construction and 107–111 on the service path); the largest figure was used. All three are configurable. Consequence the owner asked about: **uniform capacity is exactly 2,097,152 samples** (256 MiB ÷ 128), not 2,236,962. The service-path benchmark shows the estimate covering the measured peak for every case (reserved 22–268 MB against measured 19–225 MB). The measurements are from Windows (peak working set); the VPS is Linux (`ru_maxrss`). The margin is about 10% and the estimate is configurable, but **the verification has not been repeated on Linux** [OPEN, section 8].

**Admission never underestimates.** The engine picks its path with `np.allclose(diffs, median, rtol=1e-6, atol=1e-12)`. `classify_spacing` decides without a median and in blocks of 65,536 samples (so it allocates almost nothing): it says UNIFORM only when the whole spacing spread is within 2e-7 of the smallest (which implies the engine's test passes), IRREGULAR only when the spread is beyond twice the engine's tolerance (which implies it fails), AMBIGUOUS otherwise, and an ambiguous record is charged the dearer estimate **and** held to the irregular cap. A property test over jitter from 1e-12 to 1e-2 checks both implications against the engine's own expression.

## 4. Contracts

### 4.1 Series service (for R2)

`RmsSeriesService.lease_series(workspace_id, ref, frequency_hz, source_registry=…, calc_registry=…) -> RmsSeriesLease` (a context manager; `series` is read-only and aligned with `time`, the owner's own array).

- The series is **bit-for-bit the unchanged `evaluate_rms`** of the channel's own samples at `frequency_hz` (verified against a direct kernel call and against a Calculated Channel RMS with the propagate null policy). The kernel is called from exactly one place (`_compute`), once per distinct (channel, frequency).
- `frequency_hz` is the recording's **effective** frequency from the central accessor, supplied by the caller; the service has no frequency of its own and refuses an unusable one (`InvalidNominalFrequencyError`).
- Order: in-flight limit → resolve (the existing resolver, including calculated-channel time-base validity) → cache lookup → admission (size first, no sample read; then spacing, irregular cap, transient estimate) → single flight → compute slot → reservation → compute → insert → release, every step in `finally`.
- Errors (all `ImportServiceError`s with a `code`; the HTTP mapping belongs to R2): `rms_too_large` (422), `rms_busy` (503, `retry_after_s`), `rms_computation_failed` (500), `rms_display_not_released`, plus the existing `invalid_nominal_frequency` and not-found errors. A failure is never cached and reaches the leader and every waiter once.
- **Single flight and the in-flight limit (reconciliation of the 16-caller test):** sixteen callers for one key with eight in-flight slots give exactly **eight served (one computation, seven shared) and eight refused `rms_busy`**, with no duplicate computation and every count and reservation back to zero.

### 4.2 Series cache

Key `(workspace, owner kind, owner id, channel, frequency, algorithm version)`; the algorithm version is a hash of the RMS kernel's source and is pinned by a test, so editing the kernel changes every key and cannot go unnoticed. PU base, unit mode, alignment, t0 and viewport are not in the key. An entry is bound to a weak reference to the object holding the owner's samples (the DataFrame, or a calculated channel's stored array) and to the length and first/last sample time: a replaced owner or a changed time axis is a miss. Byte-capped LRU with the per-workspace quota; an entry is never larger than 32 MiB.

**Lifecycle:** the source delete (and each calculated channel it removes), the calculated-channel delete and the workspace delete evict, and each bumps the workspace's **epoch** (a process-unique number). A computation captures the epoch first; its result is kept only if the epoch is unchanged, so **a computation that finishes after its owner was deleted is served to its own caller but never cached** (and its reservation is returned when that caller releases it). A time-reference reinterpretation reuses the same record and arrays (verified in `workspace_registry`), so it changes no cached series.

**Active arrays:** a request serving a series holds a lease. Evicting a leased entry removes it from the cache but its bytes stay counted as orphan bytes against the transient budget until the last lease goes; an uncached result keeps its reservation likewise.

### 4.3 Eligibility-step cache and the R1 endpoint

Cached: only `StepOutcome` (capacity, window prerequisites, form classification) — a pure function of the samples, the declared form and the frequency — keyed by the series key's owner fields plus the frequency and declared form, and bound to the same owner identity and time axis. **Never cached:** calibration, the frequency's origin and revision, staleness, the calculated channel's time-base validity, the quantity and angle steps, qualifiers. A change of calibration, a Manual frequency, staleness or time-base validity therefore changes the decision at once, with the cache warm (tests for each).

R1's endpoint now runs under the governor: at most two eligibility requests in flight (one more is **HTTP 503 `rms_busy` with `Retry-After`** at once), every cache-miss step run reserves `eligibility_bytes_per_sample × samples` from the **same** transient budget the RMS computation uses (waits at most the queue timeout, then 503), and a cache hit needs nothing. A batch of 64 therefore cannot exceed or bypass the budget.

## 5. Interpretations and changes needing owner confirmation

1. **Admission estimates 128 / 58 / 20** instead of 120 / 45 (section 3): the owner's condition was verification; two of the three figures failed it. Configurable.
2. **New eligibility reason `rms_too_large`** (`RmsDisplayReason.RMS_TOO_LARGE`), placed after the frequency step and before the window prerequisites, so eligibility refuses **exactly** what the series service refuses (tested at the boundary) instead of offering an RMS that would then be refused with a 422; it also keeps the sample-dependent eligibility work within the budget for any channel. It is a new reason code in R1's response, which the owner approved as a closed set: please confirm. It does not reorder the approved precedence.
3. **Production gate** is "computes nothing until approved", not a start-up refusal (section 2).
4. **The batch cap stays a code constant (64)** in the request validation, as accepted in R1, rather than an environment setting.
5. **The in-flight limit bounds the time to obtain a series** (waiting included), not the time a request spends serving it afterwards; serving is cheap slicing, and R2 may revisit this if it measures otherwise.
6. **Any deletion in a workspace invalidates that workspace's running computations** (they are served but not cached): conservative and simple, at the price of an occasional uncached result.
7. Three **existing tests** were touched, none changing an assertion about existing behaviour: the NF-3B numeric-literal inventory gained a reviewed row (`config.py`, the 50% quota, unrelated to a frequency); the R1 guard `test_no_cache_or_concurrency_machinery_was_introduced` was rewritten to say that the R1 modules hold no lock, thread or cache themselves (the R3 modules do, and have their own guards); and a brittle guard that shelled out to `git diff` against a fixed SHA was dropped (the kernel is protected by the pinned algorithm version, the R0 golden vectors and the R1 detector corpus).

## 6. Verification

| Check | Result |
|---|---|
| New tests | **166**: limits 23, governor 37, series cache 32, series service 35, integration 25, structural guards 14 |
| Cache hits and misses | hit takes a lease; miss; per workspace, owner kind, channel, frequency and algorithm version |
| Frequency-dependent key | a different frequency is a different entry and a computation; returning to an earlier frequency hits its own entry; the eligibility step is keyed by frequency too (a Manual change recomputes, returning to Auto hits) |
| Waveform identity and time base | replaced samples, a collected owner and a changed time axis are misses at both caches; calculated-channel time-base validity is never cached |
| Byte caps and quotas | cap never exceeded across 30 inserts; a workspace cannot exceed its quota nor evict another; LRU order; entry larger than the cap not kept; eligibility cache bounded by entries |
| Single flight | one computation for 16 callers (8 served, 8 refused); waiter timeout leaves the computation undisturbed; leader failure and an interrupt reach every waiter once and are never cached |
| Oversize refused before expensive work | the size gate reads no sample and the spacing is not examined; the uniform boundary (2,097,152 / 2,097,153) and the irregular cap (1,000,000 / 1,000,002) refuse without computing; the recorded waveform and other channels are unaffected (waveform endpoint identical before and after) |
| Bounded in-flight | request 9 refused at once; separate limits for RMS and eligibility; 4 concurrent eligibility requests with 2 slots: 2 served, 2 refused |
| Release on failure | reservation, compute slot and in-flight count are returned on a failing kernel, a `KeyboardInterrupt`, an exception in the caller's `with` block, a refused request and every refusal (asserted after each path); a stress test of 12 threads × 40 requests over 12 keys never exceeded the budget or the cap and ended clean |
| Lifecycle invalidation | through the real delete endpoints: source (with its cascaded calculated channels), calculated channel (a refused delete forgets nothing), workspace (another workspace untouched) |
| Late computation | blocked kernel + deletion (owner and workspace variants): result served, not cached, reservation returned on release; a computation started after the deletion is cached |
| Active-array accounting | an evicted leased series stays counted and blocks reservations until released; every waiter's reference is counted |
| Eligibility cannot bypass the budget | with the whole budget reserved elsewhere a miss is 503 and a hit is 200; the reservation is taken for the work and returned |
| Admission estimate vs measurement | section 3; defaults pinned above the recorded worst case by a test |
| Existing RMS numerics | the series equals the kernel and a propagate Calculated Channel RMS bit for bit; R0 golden vectors (38), the R0 behavioural baseline and the R1 corpus are in the full run unchanged |
| Sensitivity | **50 injected regressions** across the governor, caches, series service, eligibility integration, lifecycle hooks, router and settings: 49 caught; the one that survived (the series service's early size check) was an equivalent mutant (`assess_admission` makes the same check first), so the redundant call was removed and the docstring corrected |
| **Full backend regression (one run)** | 17,747 collected (R1 17,581 + 166): **17,336 passed, 411 skipped, 0 failed** (skips identical to the R1 run) |
| Doc-scanning suites | the 32 test modules that read `docs/project-memory`, run with these records present, with the R3 tests and the NF and R1 inventory guards: **2,044 passed, 0 failed** |

## 7. Benchmark under the approved settings

**Workstation figures, not the DEV VPS.** `backend/tests/perf/rms_display_benchmark.py run --cpus 2`: the approved limits, the process pinned to two logical CPUs. Pinning reproduces the VPS's core **count** only: the clock, caches and memory subsystem are this workstation's, no memory limit is imposed, and Linux versus Windows allocation behaviour is not reproduced. Absolute times varied by up to about 3× between runs on the same machine (the same irregular computation took 0.6–1.8 s per 561,737 samples), so read ranges, not points.

| Case (isolated process unless noted) | Result |
|---|---|
| Uniform, first activation / cached | 174,762 samples: 27 ms / 0.3 ms · 561,737: 43 ms / 0.2 ms · 1,048,576: 93 ms / 0.4 ms · **2,097,152: 226 ms / 0.4 ms** |
| Irregular, first activation / cached | 174,762: 179 ms · 561,737: 604 ms · **1,000,000: 1.14 s** (up to about 3.8 s in a slower run) · cached 0.2–0.4 ms |
| Peak transient vs reserved | uniform 19–225 MB measured vs 22–268 MB reserved; irregular 7–41 MB vs 10–58 MB; every case covered |
| A pane of 6 channels × 561,737 samples | first 327 ms (43–67 ms each), cached 1.1 ms, retained 27 MB |
| 16 callers, one key | 8 served, 8 refused, **1 computation**, wall 58 ms, reservations 0 afterwards |
| 8 different keys, one compute slot | all served, 387 ms concurrent vs 386 ms sequential: serialised as intended |
| Cache fill, 40 series of 561,737 samples | **one workspace: 14 kept (62.9 MB, the 50% quota), 26 evicted**; **one workspace each: 29 kept (130.3 MB of the 134.2 MB cap)**; process memory grew 64.7 / 133.6 MB and returned to within 1.8 / 3.1 MB after eviction |
| Eligibility, 64 channels × 561,737 samples | cold 752 ms, warm 3.6 ms (64 step-cache hits), all eligible, identical when warm; 4 concurrent requests on 2 slots: 2 served, 2 refused |
| **Responsiveness**: an ordinary waveform request while an RMS computation runs (idle p50 22 ms) | **uniform 2,097,152: p50 27 ms, p95 30 ms (negligible)**; **irregular: 100,000 → 145 ms; 250,000 → 172–288 ms; 500,000 → 304–325 ms; 1,000,000 → p50 283 ms, p95 591 ms**, for the duration of that computation |

## 8. Known limitations

- **[FACT] The irregular path slows other requests while it runs.** It is a Python loop that holds the interpreter lock, so an ordinary waveform request takes about 7–25× longer (145–590 ms against 22 ms) for the 0.2–1.1 s (up to about 3.8 s on a slower run) that a 100,000- to 1,000,000-sample irregular computation lasts. The uniform path does not (27 vs 22 ms). Bounded by the single compute slot, the 1,000,000 cap and the 15 s queue, but it is not "preserved responsiveness" for those seconds. Remedies are outside this slice's authority (a different kernel path, or a lower cap). [OPEN] The owner may wish to lower `RMS_DISPLAY_MAX_IRREGULAR_SAMPLES` (it is configurable; a record that is genuinely multi-rate is rare).
- **[OPEN] The admission estimates were verified on Windows.** The VPS is Linux. The margin is about 10% and each figure is configurable, but the check should be repeated on Linux before the limits are trusted for any release (the benchmark script runs unchanged there; it is CPU- and memory-heavy and is not a read-only probe, so it was not run on the shared VPS).
- The caches and counters are **per process and in memory**: a restart, the DEV `--reload`, or a second worker empties them (the application already requires one process: its registries are process-local). Counters are readable in-process only; no metrics endpoint was added.
- The oversize policy is refusal only (D4): a record above 4,194,304 samples, above 2,097,152 uniform samples (the budget), or above 1,000,000 irregular samples is shown as recorded.
- The four detector false rejections remain (R1), unchanged.
- The step cache holds at most 4,096 small records; a hot owner is not pinned.
- **[OPEN]** No decision number is reserved for the feature (the highest on any branch is DEC-219); the decisions of R1 and R3 are recorded here and in the R1 report.
- The limits are initial DEV values, **not approved production sizing**; the shared VPS has no container memory or CPU limits, so these budgets are the only protection the RMS display provides (no infrastructure was changed).

## 9. Memory and concurrency envelope on the DEV VPS (estimate, from the settings and the measurements)

Ceiling of the RMS display in its own right: **cache 128 MiB + transient budget 256 MiB = 384 MiB** (evicted-but-held arrays and uncached held results are inside the 256 MiB), that is about 15% of the 2,568 MiB observed as available and 10% of the 3,819 MiB total, on top of the loaded recordings (a recording of the largest checked-in size peaks near 1.2 GiB while importing) and the 182.8 MiB the DEV backend used when observed. Threads: at most 8 + 2 = 10 of the process's 40 request threads are inside RMS or eligibility work (waiters included); one RMS computation runs at a time. CPU: one compute slot of the two vCPU. These are bounds derived from the configured limits and the benchmark, **not measurements on the VPS**.

## 10. Readiness for R2

R2 (backend display integration) can start from this slice:

- It calls `lease_series` once per display request (waveform range, cursor, peak, annotation anchor, for source and calculated channels), takes the frequency from the accessor, applies the existing clip/reduce and PU unchanged, and maps the errors: `rms_too_large` → 422, `rms_busy` → 503 with `Retry-After`, `rms_computation_failed` → 500, `rms_display_not_released` → its own status (to be chosen in R2), always leaving the caller on the recorded values.
- R2's remaining gates from the R0 review: omit the new response field where the native response must stay byte-identical; display RMS equals a propagate-policy calculated RMS; the eight display functions only.
- **[OPEN] The one genuine outstanding decision: D5 — approve the request parameter `value_representation=native|rms`** instead of `representation=instantaneous|rms` (the existing response already has a field `representation` meaning `full_resolution`/`min_max_envelope`). Recommended: approve. It gates R2 only.
- D1–D3 and D7 still gate R4, which also carries the mandatory loading-state acceptance and its UAT rows (and must handle `rms_too_large` and `rms_busy` as "shown as recorded").
- The consolidated Nominal Frequency follow-up UAT remains mandatory after the toggle.

## 11. Governance compliance statement

- **Documents actually opened in this session:** AGENTS.md (governance section); the stage-2 technical design (full, including §12–§14, §18, §22 D4); the R0 and R1A slice reports; the R1 report and the frontend acceptance record; the DEV deployment workflow and the architecture document's deployment sections; the NF accessor, resolver and staleness modules and their guard tests; `workspace_registry` (time-reference path); `DECISIONS.md` and the status documents by heading search only.
- **Established decisions preserved:** DEC-217 (the accessor is the only frequency source; no local default; an unusable frequency is a typed refusal); DEC-213 (calibration gates, unchanged); owner decision Q1 and R1 (detector hierarchy, no override, no write-back); D4 (refuse, never chunk); DEC-212 and the PU stack untouched; the R0 and R1A requirements (shared prerequisites, bounded batch, no RMS-of-RMS, conservative eligibility); the R3 gates recorded in the R0 review (bounded in-flight and waiters, bounded transient and retained memory, no late repopulation, active-reference accounting, admission estimates that do not underestimate, no unreviewed placeholder limits reaching production).
- **Approved decision amendments:** none. **No existing policy has changed.**
- **Unresolved conflicts:** none. Items for confirmation are listed in section 5; D5 is the one outstanding decision.
- **Deviations from the authorised scope:** the admission estimates differ from the approved 120/45 as the approval's own verification condition required (section 3); the `rms_too_large` eligibility reason is an addition awaiting confirmation (section 5). The frontend, the waveform path, the RMS kernel, the detector and its thresholds, F-1, R2, R4, container limits and PROD were not touched; nothing was pushed, merged or deployed.

## 12. Next step

Owner review of this slice and decision D5. R2 starts only on explicit approval.

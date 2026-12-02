# RMS display mode — R2: backend display integration (`value_representation=native|rms`)

**Date:** 2026-12-02
**Branch / worktree:** `feature/rms-display-r2-backend-integration`, `D:\Programming\oruxa-powerwave\.local-data\rms-r2`, stacked on the accepted R3 documentation HEAD `7e9bc19` (R3 functional `20b6782`, R1 functional `dbf49d5`; accepted `main` baseline `f120f9b`). The `rms-r0`, `rms-r1` and `rms-r3` worktrees are untouched.
**Status:** accepted by the owner (2026-12-02; D1–D3 and D7 decided). Not pushed, merged or deployed. R4 followed: [RMS_DISPLAY_R4_FRONTEND_2026-12-02.md](RMS_DISPLAY_R4_FRONTEND_2026-12-02.md).
**Authority:** the owner's "RMS R3 Acceptance and R2 Implementation" (2026-12-02).

Labels follow the project convention: **[FACT]** verified, **[PROPOSAL]** not yet decided, **[OPEN]** needs an owner decision.

---

## 1. Owner decisions recorded by this slice

- **R3 is accepted** (functional `20b6782`, documentation `7e9bc19`): the full backend regression (17,336 passed, 411 skipped, 0 failed) and the cache, resource-governor and benchmark evidence are accepted.
- **Admission estimates approved:** uniform RMS **128**, irregular RMS **58**, eligibility processing **20** bytes per sample. They are **configurable initial DEV estimates, not validated production sizing.** The previously approved cache and concurrency settings are preserved unchanged.
- **The one-million-sample irregular limit is retained for now.** The irregular computation's effect on other requests is documented (section 7); the irregular RMS engine is not redesigned and no computation infrastructure is added. The limit is to be revisited during actual DEV performance verification if necessary.
- **`rms_too_large` is approved as an eligibility reason**, consistent with the series-service refusal. D4 stands: oversize is refused, never chunked.
- **The production release protection is accepted** (the RMS display computes nothing in a production environment until `RMS_DISPLAY_PRODUCTION_LIMITS_APPROVED=1`); production RMS display is not enabled and no PROD configuration was modified.
- **D5 is approved:** the request parameter is **`value_representation=native|rms`**, default `native`; existing request and response compatibility is preserved; the existing response field `representation` (`full_resolution` / `min_max_envelope`) is not repurposed.
- **R2 scope:** the approved stage-2 design's R2, on `RmsSeriesService.lease_series` and the existing shared authorities.

## 2. Endpoint scope and contract

`value_representation` is a query parameter on the two waveform `GET`s and an additive optional field (default `"native"`) of the body of the six `POST`s. An unknown value is the standard 422 validation error.

| # | Endpoint | Where `value_representation` goes |
|---|---|---|
| 1 | `GET /workspaces/{ws}/sources/{id}/waveform` | query |
| 2 | `POST /workspaces/{ws}/sources/{id}/cursor-values` | body, applies to every analog channel named |
| 3 | `POST /workspaces/{ws}/sources/{id}/peak-values` | body |
| 4 | `POST /workspaces/{ws}/sources/{id}/annotation-anchor` | body |
| 5 | `GET /workspaces/{ws}/calculated-channels/{id}/waveform` | query |
| 6 | `POST /workspaces/{ws}/calculated-channels/cursor-values` | body |
| 7 | `POST /workspaces/{ws}/calculated-channels/peak-values` | body |
| 8 | `POST /workspaces/{ws}/calculated-channels/{id}/annotation-anchor` | body |

**Native mode (the default) is unchanged, byte for byte.** It runs through an inert scope; no existing response model gained a field; the response is identical with the parameter omitted and with `native`. (A static guard asserts that no existing schema mentions `display_representation`.)

**RMS mode.** Before the endpoint's own, unchanged service call, a request scope (`api/v1/rms_display_scope.py`):

1. refuses at once if the RMS display is not released in this environment (production until its sizing is approved): **403 `rms_display_not_released`**, whatever the channel;
2. asks the R1 eligibility service about every channel the request names (governed; cached pure steps); the frequency is the recording's **effective** nominal frequency from the central accessor, as the eligibility result reports it;
3. for each eligible channel takes a **lease** on the R3 series (bit-for-bit the unchanged kernel on the channel's own samples, cached, single flight, governed) and hands the service function that array **instead of the recorded samples**; the lease is held in an `ExitStack` for the whole call and released on every path;
4. returns a channel that is not eligible **as recorded** and says so (`display_representation.applied = "native"` plus the eligibility reason): nothing is substituted silently, and a native trace is never labelled RMS;
5. answers the typed refusals below.

Each of the eight existing service functions gained **one optional keyword argument** (`rms_series`, or a mapping for the two cursor functions) read at the single place the samples were read; the clip, the min/max reduction, the nearest-sample lookup, the peak search and the per-unit conversion are the existing code, untouched. Therefore, **by construction**: the RMS is computed on the whole record before display downsampling; the engineering-domain RMS is computed before PU normalisation; and waveform, cursor, peak and anchor all read the same authoritative array. There is no second RMS implementation in the display path (a guard asserts that, inside the display path, `evaluate_rms` is called only by the R3 series service).

**Typed responses (RMS mode)**

| Situation | Response |
|---|---|
| channel not eligible (any eligibility reason except `rms_too_large`) | **200**, recorded values, `display_representation.applied = "native"`, `reason_code` and `message` |
| a channel's RMS is too large for the resource limits (`rms_too_large`) | **422 `rms_too_large`**, no values, nothing computed (a batch containing such a channel is refused as a whole; see section 7) |
| in-flight limits exhausted (RMS or eligibility) | **503 `rms_busy`** with `Retry-After` |
| the computation failed | **500 `rms_computation_failed`**, never cached |
| production, sizing not approved | **403 `rms_display_not_released`** |
| a bad request (bad time range, unknown channel, digital channel) | its existing error, unchanged, with every lease released |

**`display_representation`** is added to the body of an RMS response only (per channel for a batch, per item for peaks): `requested`, `applied`, `reason_code`, `message`, `native_form`, `native_form_basis`, `detector_result`, `qualifiers`, `nominal_frequency_hz` / `_origin` / `_revision` (declared, assumed or Manual, as the accessor reports them), `window` (`trailing_one_cycle_true_rms`, one cycle in seconds), `first_valid_time`, and `unavailable_reason` / `a_unavailable_reason` / `b_unavailable_reason` = `rms_window_incomplete` where a value is null because the one-cycle window is not complete (never zero, never a substitute).

## 3. Verification

| Check | Result |
|---|---|
| New tests | **61**: endpoints 48, structural guards 13 |
| Default native backward compatibility | omitted vs `native` byte-identical on all eight endpoints; no new field; nothing computed; the existing suites for waveform, cursor, peak, anchor, calculated-channel and PU endpoints pass unchanged (they are in the full run) |
| Numerical equivalence to the existing engine | the served values equal `evaluate_rms` of the channel's own samples bit for bit, and equal a Calculated Channel RMS created with the default policy bit for bit (source and calculated channels, uniform and irregular) |
| Consistent waveform and measurement values | cursor values, peaks (earliest tie) and anchors equal the waveform series at the nearest recorded sample; null in the leading window with the reason; outside the recording not a window problem; calculated channels likewise |
| Full-resolution calculation before downsampling | on a 60,000-sample record the displayed envelope equals the min/max reduction of the **full-length** RMS and differs from the RMS of a reduced record; a visible range uses the history before it (no leading gap); an amplitude step is shown at full resolution |
| Effective nominal frequency | Manual 60 Hz changes the window (1/60 s), the series and the origin (`manual`, revision 1); Auto restores it; a declared 60 Hz and an assumed frequency report their provenance and qualifier; an unusable declaration is returned as recorded with `nominal_frequency_unusable` and is repaired by a Manual value; a stale calculated channel is returned as recorded until the frequency returns |
| Existing PU behaviour | a configured per-unit group: PU(RMS) equals the engineering RMS times the group's base at every sample, `per_unit_status` configured, unit `pu`; a native per-unit request is unchanged; a Current channel keeps its DEC-212 policy (same status and unit as native) in RMS mode |
| Typed refusals | oversize 422 (waveform and batch; native unaffected; the recorded waveform served before and after); busy 503 with `Retry-After` for both the RMS and the eligibility limits (native never queues behind RMS); a failing kernel 500 and not cached; an unreleased environment 403 for every channel with nothing run |
| Resource release and lease lifetime | after every path nothing is in flight, no slot, no reservation, no orphan and no reference is left; the lease is held (`refs == 1`) while the service runs and released after; deleting the owner **during** the call leaves the series valid for that call (orphan accounting) and frees it afterwards; a batch holds every channel's lease and releases them all |
| No mutation | the DataFrame hash, the source metadata, the record's channels and the native response are identical before and after repeated RMS requests; the served arrays are read-only and share no memory with the samples |
| Not eligible, never silent | calculated RMS (`already_rms`), invalid calibration, unusable frequency, stale, unknown channel in a peak batch (`channel_not_found`): recorded values, `applied: native`, the reason, no window and no first-valid time |
| Sensitivity | **33 injected regressions** across the scope, the eight endpoint wirings and the eight service seams (eligibility ignored, lease released early, fixed frequency, label dropped, inverted default, status mappings, `Retry-After`, release gate, first-valid time, window reasons, peak alignment, oversize treated as native, ungoverned eligibility, bounds swapped, leases never closed, every seam ignored): **33 of 33 caught** (one gap found on the way, the release gate masked by the series service, fixed by a test) |
| **Full backend regression (one run)** | 17,808 collected (R3 17,747 + 61): **17,397 passed, 411 skipped, 0 failed** (skips identical to the R3 and R1 runs) |
| Frontend | not touched; no full browser regression was run or needed (a guard asserts the frontend mentions neither `value_representation` nor `display_representation`) |
| Doc-scanning suites | the 32 test modules that read `docs/project-memory`, run with these records present, with the R2 tests and the NF, R1 and R3 inventory guards, configuration and application tests: **1,953 passed, 0 failed** |

**Existing tests touched (none changed an assertion about existing behaviour):** the NF-3B accessor-importer inventory gained the scope and the source router; the R1 isolation guard and the R3 runtime-importer guard now include the scope; two statements that "no endpoint accepts a representation parameter yet" were replaced by R2's boundary (the parameter is confined to the eight endpoints' modules, the scope and the schemas, plus the four pre-existing Compliance modules where `value_representation` is an unrelated field of the compliance measurement contract).

## 4. Measured cost (workstation, in process; not the DEV VPS)

A 561,737-sample, six-channel record, `point_budget` 4,000:

| Operation | Time |
|---|---|
| native waveform | 44 ms |
| RMS waveform, first (eligibility + one computation) | 162 ms |
| **RMS waveform, cached** | **44 ms** (same as native) |
| native cursor values, 6 channels | 11 ms |
| RMS cursor values, 6 channels, first (5 cold computations) | 529 ms |
| **RMS cursor values, 6 channels, cached (one drag step)** | **9.9 ms** |

## 5. Not done, by instruction

No change to the RMS kernel or the detector or its thresholds; no chunked RMS; no F-1; no frontend control, no loading animation (R4); no new infrastructure; no PROD inspection or configuration; nothing pushed, merged or deployed.

## 6. Interpretations and choices needing confirmation

1. **An oversize channel refuses the whole request (422).** Design 8.4 says "series larger than the admission limit: 422, no values". For a batch (cursor, peak) this means one oversize channel blanks the batch. The client knows which channels are oversize (the waveform request or the eligibility endpoint tells it) and is expected not to put them in an RMS batch; the alternative (per-channel degradation to recorded values) would contradict the 422 rule you approved.
2. **403 for "not released".** The status code was left to R2; 403 was chosen. Any non-200 means "not applied" to the client.
3. **RMS responses are built as JSON by the scope and are not validated by the declared response model**, which is what keeps native responses byte-identical. The OpenAPI document therefore describes the native shape; the added object is defined in `app/schemas/display_representation.py` and in this report.
4. **The eligibility decision is made per request** (cached pure steps, never cached metadata steps), so a calibration, frequency or staleness change takes effect on the next request; the cost is small (section 4).
5. **A request that later fails validation** (for example an inverted time range) may already have taken its leases and computed; the lease is released and the series stays cached.

## 7. Known limitations

- **[FACT, retained for DEV verification] An irregular-spacing computation slows other requests while it runs.** Measured in R3 (workstation, 2 cores pinned): an ordinary waveform request takes 145–590 ms against 22 ms idle during an irregular computation of 100,000 to 1,000,000 samples (0.2–1.1 s here; up to about 3.8 s on a slower run). The uniform path does not (27 vs 22 ms). Retained limit: 1,000,000 irregular samples, one compute slot; to be revisited if actual DEV verification shows a problem. The irregular engine is not redesigned.
- **[FACT, for R4] The approved in-flight limits make the first RMS toggle of a pane a burst-sensitive operation.** Every RMS request holds one of the two eligibility slots while it checks eligibility. Six simultaneous **cold** RMS waveform requests (one per channel of a pane): **4 of 6 refused 503** (`Retry-After: 5`, within 72 ms). **Warm** bursts are almost never refused (2, 3, 6 and 12 simultaneous requests ×20: 0, 0, 3 of 120, 0 refused). So R4 must request a pane's channels for the first time sequentially (or retry once after `Retry-After`) rather than all at once; or the owner may raise `RMS_DISPLAY_ELIGIBILITY_MAX_INFLIGHT` (configurable; not changed here).
- The estimates are verified on Windows only (R3 section 8); the DEV figures are a point-in-time observation of a shared host.
- A channel that is not eligible is shown as recorded; the four documented detector false rejections therefore appear as "as recorded" with `detector_uncertain` (unchanged R1 limitation).
- The caches are per process and in memory (a restart or the DEV `--reload` empties them).
- No decision number is reserved for the feature (the highest on any branch is DEC-219).

## 8. Inputs for R4 (frontend) and the outstanding decisions

**Outstanding decisions, exactly as the approved stage-2 design records them** (none blocks R2; all gate R4):

| ID | Question | Recommendation |
|---|---|---|
| **D1** | When regrouping merges panes with different representation states, what wins? | `native` (safe, visible) |
| **D2** | On complete failure or busy, revert the pane to Instantaneous with an alert? | Yes |
| **D3** | On a representation change, reset the pane's Y axis to autorange (as a PU switch does) or keep the manual limits? | Reset (affected panels only) |
| **D7** | Is the non-colour pressed cue added to the new Instantaneous/RMS control only, or should the ENG/PU control be revisited too? | New control only |

D5 (this slice) is decided; D4 and D6 are decided. R4 also carries the **mandatory loading-state acceptance** (LS-01 to LS-10, owner UAT UAT-LS-1 to 9) in [RMS_WAVEFORM_TOGGLE_FRONTEND_ACCEPTANCE_AND_UAT_2026-11-29.md](RMS_WAVEFORM_TOGGLE_FRONTEND_ACCEPTANCE_AND_UAT_2026-11-29.md), and the R0-review gates (separate hiding from removal, return a pane to native when its last eligible channel is removed, no reconcile on temporary recreation, no extension beyond Voltage/Current).

**What R4 consumes:** the contract in section 2; on any non-200 the pane keeps (or re-requests) the recorded values and clears its loader; `applied: native` plus `reason_code` is the "as recorded" chip; `first_valid_time` and the `*_unavailable_reason` fields explain nulls; a first-time pane toggle should be issued sequentially or with `Retry-After` handling (section 7).

## 9. Governance compliance statement

- **Documents actually opened in this session:** AGENTS.md (governance section); the stage-2 technical design (full, including §8, §9, §14–§16, §18, §22); the R0, R1A, R1 and R3 slice reports; the frontend acceptance record; the eight endpoints, their request and response schemas and the eight service functions; the R1 and R3 modules; and `DECISIONS.md` and the status documents by heading search only.
- **Established decisions preserved:** D4 (refuse, never chunk), D5 (this slice), DEC-217 (the accessor is the only frequency source; no local default), DEC-213 (calibration safeguards unchanged and reused), DEC-212 (raw Current policy untouched), the PU stack (not edited; RMS first, PU after), owner decision Q1 (no override, no write-back of a detector verdict), DEC-084 (null, never zero), the R0, R1A, R1 and R3 requirements.
- **Approved decision amendments:** none. **No existing policy has changed.**
- **Unresolved conflicts:** none. Items for confirmation are in section 6; D1–D3 and D7 are the outstanding R4 decisions.
- **Deviations from the authorised scope:** none. Nothing outside the eight endpoints, their schemas, the scope and the test inventories was changed; the frontend, the kernel, the detector, F-1, chunking, infrastructure and PROD were not touched.

## 10. Next step

Owner review of this slice and decisions D1–D3 and D7. R4 starts only on explicit approval.

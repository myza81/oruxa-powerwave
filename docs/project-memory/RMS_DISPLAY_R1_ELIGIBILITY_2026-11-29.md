# RMS display mode — R1: backend display eligibility

**Date:** 2026-11-29
**Branch / worktree:** `feature/rms-display-r1-eligibility`, `D:\Programming\oruxa-powerwave\.local-data\rms-r1` (from accepted `main` `f120f9b`)
**Status:** implemented and verified locally; **accepted by the owner on 2026-11-29** with the documented regression qualifications (interpretations approved; see [RMS_DISPLAY_R3_CACHE_GOVERNOR_2026-11-29.md](RMS_DISPLAY_R3_CACHE_GOVERNOR_2026-11-29.md), section 1). **Not pushed, merged or deployed.**
**Authority:** the owner's "RMS Waveform Toggle R1 Implementation Authorisation" (2026-11-29): the R1 brief approved with clarifications (64 channels per request; Voltage and Current scope; reuse of the shared authorities; no frontend, caching or concurrency work).

Labels follow the project convention: **[FACT]** verified, **[PROPOSAL]** not yet decided, **[OPEN]** needs an owner decision.

---

## 1. What R1 does

[FACT] One read-only endpoint answers, per Voltage or Current channel, **may the Waveform page show it as a one-cycle RMS?** It computes and returns no RMS value, writes nothing (no sample, metadata, registry entry or detector verdict), creates no channel, caches nothing, and has no override. The frontend, the waveform path and every existing endpoint are unchanged.

`POST /api/v1/workspaces/{workspace_id}/rms-display/eligibility`

```json
{ "channels": [ {"kind": "source", "source_id": "…", "channel_name": "…"},
                {"kind": "calculated", "calculated_channel_id": "…"} ] }
```

The request has **no frequency field**; a supplied extra field is ignored. 1 to 64 channels per request; an empty, oversized (> 64) or duplicate batch fails request validation (HTTP 422, the standard response) **before the service, and therefore any detector, runs**. The 64 limit bounds one request only; it is not a workspace, recording or channel-count limit.

The response holds one result per requested channel, **in request order**; a channel that cannot be resolved is a result (`channel_not_found`), never a failed batch:

| Field | Meaning |
|---|---|
| `channel` | the reference as requested |
| `eligible` / `reason_code` / `message` | the decision; `reason_code` and `message` are `null` exactly when eligible, otherwise the channel is left as recorded |
| `native_form`, `native_form_basis`, `detector_result` | the classification outcome (`instantaneous`, `rms_or_magnitude`, `uncertain`), what decided it (`declared_waveform_form` or `detector`) and the raw detector vote; `null` when the decision stopped before the form step. A detector verdict is **never written back** |
| `qualifiers` | non-blocking caveats: `calibration_unverified`, `nominal_frequency_assumed`, `form_inferred` |
| `nominal_frequency_hz`, `_origin`, `_revision` | the effective frequency of the channel's recording as the central accessor reports it (`recording_metadata`, `import_supplied`, `assumed_default`, `manual`, `unusable`); `null` only when the channel could not be resolved |

## 2. The decision (first failing step decides)

| # | Step | Not eligible when | `reason_code` |
|---|---|---|---|
| 0 | channel resolves | unknown recording, channel or workspace, or a non-analog channel | `channel_not_found` |
| 0 | its samples are readable (calculated channels) | the calculated channel's time bases are no longer compatible | `channel_unavailable` |
| 1 | quantity | not Voltage or Current — **Power, Frequency, ROCOF, Undefined and every other quantity**, including a calculated Power channel | `quantity_not_supported` |
| 2 | angle | a source channel whose Engineering Quantity is Voltage Angle or Current Angle | `angle_quantity` |
| 3 | calibration | Invalid | `calibration_invalid` |
| 3 | | a BEN5K channel whose authority cannot be determined (missing record or authority; a calculated channel whose leaf authorities cannot be traced) | `calibration_authority_missing` |
| 4 | effective nominal frequency | no usable frequency (declared 0, negative, NaN, infinite, outside 1–1000 Hz) | `nominal_frequency_unusable` |
| 4 | | a recording-following calculated channel (or a dependant) calculated at a frequency its recording no longer has | `calculated_channel_stale` |
| 5 | window prerequisites at the effective frequency | shorter than one cycle; then sampling too sparse | `recording_too_short`, `sampling_too_sparse` |
| 6 | input form | declared RMS or magnitude — **never converted again** | `already_rms`, `already_magnitude` |
| 6 | | detector says RMS or magnitude | `detector_magnitude_or_rms` |
| 6 | | detector inconclusive | `detector_uncertain` |

Eligible: declared instantaneous (the detector is not run), or the detector votes instantaneous. Unverified calibration is eligible with `calibration_unverified`. An assumed frequency is eligible with `nominal_frequency_assumed`. A Manual frequency is used and reported as `manual` (never flagged assumed).

Steps 1–4 are metadata checks. **The samples are read only when step 5 is reached, and the detector runs only at step 6 and only when no form is declared** (tests spy on both).

## 3. Existing authorities reused (nothing re-implemented)

| Need | Authority reused |
|---|---|
| frequency | `NominalFrequencyAccess.for_source` (DEC-217 / NF-001): declared, assumed (central 50 Hz fallback, flagged), Manual (gate-aware), unusable (typed refusal), revision. No RMS-specific frequency setting, no local 50 Hz (static guard: no 50/60 literal, no read of the imported value or the import provenance) |
| window prerequisites, form classification | `app.domain.rms_prerequisites` (R0) over the unchanged `rms_detector` |
| calibration | the Calculated Channels gate: the record channel's calibration authority for a source, `_collect_leaf_authorities` for a calculated channel, `evaluate_calibration_eligibility` with the exploratory-analysis purpose RMS creation uses |
| staleness | `calculated_channel_staleness.first_stale_input` (NF-3E) |
| sample access | the authoritative full-resolution arrays, as `_resolve_input` reads them |
| reference shape, error style | `ChannelRefIn`; FastAPI's standard 422 (as the oscillation schemas' `max_length`) |

New code: `domain/rms_display_eligibility.py` (the pure decision), `services/rms_display_service.py` (gathers the facts), `schemas/rms_display.py`, `api/v1/rms_display.py`, and two lines in `main.py`. Existing services are not edited.

## 4. Interpretations made (each restates an approved rule; none widens scope)

1. **Power channels.** The brief's test wording ("calculated RMS and power channels are always already_rms") is reconciled with the approved precedence: a calculated Power channel is a Power quantity, so it stops at step 1 as `quantity_not_supported`; only a calculated **Voltage or Current** RMS channel reaches step 6 as `already_rms`. The eligible quantity scope is not expanded.
2. **Staleness position.** The documented order has no staleness step. It is applied inside step 4 (it concerns the frequency authority), after an unusable frequency and before the window and form steps, so a stale channel costs no sample read. Consequence: a stale calculated RMS channel is reported `calculated_channel_stale` rather than `already_rms`; either way it is not converted.
3. **`channel_unavailable`** is a reason added for a calculated channel whose samples cannot be read at all (incompatible time bases), so one such channel cannot fail a batch.
4. **Provenance values.** Two form bases (`declared_waveform_form`, `detector`), as R0 exposes them. The design's `trusted_metadata` / `operation_derived` split is not invented (R1A section 7).
5. **Calibration purpose.** Exploratory analysis for sources and calculated channels alike, matching what RMS channel creation accepts (Unverified passes with a qualifier).
6. **Reason texts** are one concise sentence each (`REASON_MESSAGES`); none claims "DC detected" or offers an override. Their wording is for owner review.

## 5. Verification

| Check | Result |
|---|---|
| New tests | **173**: pure decision 40, service 89, API 30, structural guards 14. No existing assertion changed |
| Eligibility precedence | a waterfall test repairs one failing step at a time from a channel that fails every step; the reason is always the first remaining failure |
| Supported and unsupported quantities | Voltage, Current eligible; Power, Frequency, ROCOF, Undefined, other and calculated Power → `quantity_not_supported`, with no sample read and no detector run |
| No RMS-of-RMS | declared RMS or magnitude (source or calculated, Voltage or Current, also through unary operations) never eligible; the detector is not run |
| Effective frequency | declared 60 Hz judged at 60 Hz; assumed preserved and flagged; Manual used, reported `manual` and shifts the window prerequisites; closed Manual gate ignores a stored value; every unusable declaration (0, −50, NaN, ∞, 0.5, 1001) is a typed result, never a default; Manual repairs it |
| Calibration | source matrix (not assessed, Verified, Unverified, Invalid; BEN5K with and without an authority, with the channel missing) and calculated channels through their leaves (Unverified, Invalid, untraceable) |
| Staleness | stale after a Manual change, current after return to Auto; explicit-frequency channel never stale for differing; dependants inherit; precedes the form and the samples |
| Batch validation | 64 accepted; 65, empty, malformed and duplicates rejected with 422 and **the detector not run**; same channel of two recordings is not a duplicate |
| Read-only | samples, metadata, record channels, calculated channels, the frequency registry and its revision are identical before and after repeated calls (service and API); no detector verdict is written back; static guard finds no mutating call or assignment in the new modules |
| Detector corpus (design section 7.5, 27 signals) | pinned as **current** behaviour: 15 genuine instantaneous waveforms eligible; DC, DC-biased, rectified, RMS-step and magnitude signals never eligible (no false eligibility); the four false rejections plus the short fault stay as recorded |
| Sensitivity | **24 of 24** deliberately injected regressions (order, Power admitted, RMS-of-RMS, staleness ignored, local 50 Hz fallback, unverified blocking, uncertain eligible, eager sample read, fixed-frequency window, qualifier dropped, angle ignored, write-back, imported value read, calibration gates, batch limit, duplicates, ordering, provenance dropped) were caught |
| Full backend regression (one run) | 17,581 collected (baseline 17,408 + 173): **17,168 passed, 411 skipped, 2 failed**, 2,545 s. The two failures were reviewed **inventory tripwires** that list every module naming `nominal_frequency_assumed` or using the staleness authority; the new modules were added to them with reasons (a third, the NF-3B accessor-importer inventory, was updated earlier). The three guard suites were re-run and pass. A second full run was not made |
| Doc-scanning suites | the 32 test modules that read `docs/project-memory`, run with these records present, together with the new tests and the three inventory guards: **2,018 passed, 0 failed** |

## 6. Measured eligibility processing performance

[FACT] Workstation measurements (in-process, 5 kHz, minimum / median of 5–7 runs after a warm-up), **not DEV figures** (the DEV VPS RAM and CPU are still not documented, design 13.6). The largest checked-in performance record has 561,750 samples per channel.

| Case | n = 15,000 | n = 561,750 | n = 1,000,000 |
|---|---|---|---|
| metadata refusal (no sample read) | 0.05 ms | 0.04 ms | 0.04 ms |
| declared form (window prerequisites only) | 0.5 ms | 10–11 ms | 33 ms |
| unknown form (window prerequisites + detector) | 10–18 ms | 33–37 ms | 60–67 ms |
| **batch of 64 detector-path channels, service** | **1.04–1.08 s** | **2.9–3.0 s** | not measured |
| **batch of 64 over HTTP** (TestClient) | **0.95–1.0 s** | **2.6–2.7 s** | not measured |
| batch of 64 unknown channels | 0.7 ms | 0.7–1.0 ms | |
| 65 channels rejected (validation only) | 12–14 ms | 12–13 ms | |

The detector inspects at most the first second, so its cost grows slowly with length; the window prerequisites scan the whole time array and dominate for long records. A full 64-channel batch of the largest checked-in records therefore costs about 3 s of one request thread. **R1 introduces no cache and no concurrency, as authorised;** repeated requests recompute. The endpoint is a synchronous handler in the shared 40-thread pool (design 4.1), which is why R3 must bound in-flight eligibility requests too (section 8).

## 7. Known limitations

- [FACT] **The four documented false rejections remain, as existing detector limitations and not as desired engineering behaviour.** The detector reads at most the first second (`MAX_SLICE_SECONDS`); thresholds are untouched. The channel is left as recorded with `detector_uncertain`:
  1. idle noise for the first second or more, then a fault (a later fault is plainly AC);
  2. an inrush-like, mostly unipolar, decaying current;
  3. a 60 Hz signal judged at an assumed 50 Hz (the frequency authority, not the detector, is the remedy: set the recording's frequency);
  4. a record shorter than the detector's minimum cycles (the 50 ms probe passes the window prerequisites and is then unclassifiable).
  The corpus also shows a 0.1 s fault inside a 3 s record as `detector_uncertain` (the same first-second limitation). No false eligibility was found for DC, RMS, magnitude or frequency signals.
- [FACT] **Known DC cannot be recognised as such** (no DC metadata exists). DC channels are left unchanged only because the detector does not vote them instantaneous; the reasons say "could not be confirmed as an instantaneous waveform", never "DC detected".
- [FACT] `form_inferred` accompanies every detector-decided result, eligible or not.
- [FACT] A stale RMS channel is reported stale, not `already_rms` (interpretation 2).
- [FACT] Native-oscillation members carrying no frequency (NF-3C) and Auto Base evidence (O-3) are unrelated to this slice and unchanged.
- [FACT] The existing `POST .../calculated-channels/rms-eligibility` is untouched (its behaviour is frozen by the R0 baseline).
- [OPEN] **The reason texts** and the qualifier names are a proposal for owner review; the frontend will display them in R4.
- [OPEN] **No decision number is reserved** for the feature (the highest on any branch is DEC-219, the Per-Unit decision). The owner decisions of this slice (64 channels per request; the Voltage and Current scope and first-failure precedence; the loading-state requirement) are recorded here and in [the frontend acceptance record](RMS_WAVEFORM_TOGGLE_FRONTEND_ACCEPTANCE_AND_UAT_2026-11-29.md); the feature's DEC is to be numbered at owner approval after re-checking parallel branches (as R0 and R1A recorded).

## 8. Readiness for R3

R3 (cache and resource protection, before any endpoint accepts `rms`) can start from this slice:

- **Stable contract for the cache key and the governor:** the eligibility result already carries the effective frequency and its revision (the design's cache key includes `f_hz` and array identity), and the reason set is closed.
- **Cost figures for admission control** (section 6), and the fact that R1 added **no** cache, governor or single-flight: R3 must also bound the in-flight eligibility requests, not only RMS computations, because both share the 40-thread pool.
- **Still open for R3** (design section 22): D4 (chunked evaluation is not allowed without separate approval; oversize is rejected), the **DEV VPS resource figures** (owner to supply, none are documented), and "no unreviewed placeholder VPS limits reach production".
- **Later gates unchanged:** D5 (`value_representation=native|rms`) before R2; D1–D3 and D7 before R4; R4 carries the mandatory loading-state acceptance criteria (LS-01 to LS-10) and their UAT rows.

## 9. Governance compliance statement

- **Documents actually opened in this session:** AGENTS.md (governance section); the stage-2 technical design (full); the R0 and R1A slice reports; the Nominal Frequency consolidated follow-up UAT record; the NF accessor, resolver, staleness, calibration, classification and R0 prerequisite modules and their existing guard tests; `DECISIONS.md` and the current-state documents by heading search only.
- **Established decisions preserved:** DEC-217 (one recording-level frequency, accessor only, no local default, typed refusal of an unusable value, Option B for stale inputs) and DEC-217's preserved limits (O-3, native oscillation); DEC-218 (this report); DEC-213 (calibration gates, Invalid blocks, Unverified qualified); DEC-048 / owner decision Q1 (detector hierarchy, no override, no write-back); DEC-212 untouched (no Current PU change; no PU code touched); the R0 and R1A requirements (validate frequency before classification, distinguish missing / assumed / invalid, use the shared prerequisites and classifier, no invented provenance, conservative eligibility, calibration safeguards, no RMS-of-RMS, bounded batch, detector mathematics preserved); the approved Voltage and Current scope with first-failure precedence.
- **Approved decision amendments:** none. **No existing policy has changed.**
- **Unresolved conflicts:** none. One brief wording (Power channels as `already_rms`) was reconciled with the approved precedence (interpretation 1).
- **Deviations from the authorised scope:** none. Three existing inventory tripwires gained reviewed entries for the new modules (additive; no assertion changed). F-1 was not addressed (no credible material engineering risk was found). The frontend, the waveform path, caching and concurrency were not touched. PROD was not inspected or touched.

## 10. Next step

Owner review of this slice. R3 starts only on explicit approval.

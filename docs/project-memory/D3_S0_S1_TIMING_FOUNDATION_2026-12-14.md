# D3-S0 and D3-S1 — shared timing-capability foundation (ER-D3 / D3-OD2), local implementation record

Status: **implemented and verified locally; unpublished.** Branch `feature/d3-s0-s1-timing-foundation-20261214`, based on the accepted DEV baseline `a964f1fe`. Nothing is merged, pushed or deployed. Commits: D3-S0 `8a5e977b`; D3-S1 is the commit that adds this file.

## 1. Owner decisions this slice rests on (2026-12-14)

* **D3-OD2 approved** (Option D): an explicit coordinate basis on the existing native coordinate array and one shared, extensible timing-capability resolver. No ER-specific and no index-specific eligibility engine.
* One slice, two commits (D3-S0 baseline on unchanged production code, then the complete D3-S1), one verification checkpoint.
* RICI-2B-1 may proceed independently of the outstanding BEN32 evidence; RICI-2B-2 stays pending; ER-F1 stays held.
* Not in this slice: index-only ingestion (D3-S2), any frontend change, any ER functional or UI change, timing establishment, timestamp-interpretation changes, D3-OD1, D3-OD3, D3-OD4, ER-D1 to ER-D9.

The governance entry for these decisions is DEC-225 on the documentation branch (it sits beside DEC-223 and DEC-224, which are local and unreviewed on that branch). This branch deliberately carries no DECISIONS.md change and does not promote any RICI decision.

## 2. What was built

| Piece | Where | Behaviour |
|---|---|---|
| Resolver | `app/domain/timing_capability.py` | `evaluate_operation(TimingFacts, operation) -> CapabilityVerdict` (DEC-223 disposition vocabulary). Seconds basis: every operation normal. Sample-index basis: refuses only what is mathematically undefined without a physical time scale (rates, windows in seconds, durations, offsets in seconds), reason `no_physical_time_scale`; basis-free primitives stay normal. Unknown basis fails closed. No qualified disposition is decided. |
| Basis | `TimingInformation.coordinate_basis`, `SourceMetadata.coordinate_basis`, `TimebaseOut.coordinate_basis` | Default `seconds`; additive. |
| Honest unknown rate | `SamplingInformation.rate_known` | `False` only for a sample-index record, whose `sampling_rates` and `samples_per_rate` are then empty. No 1 Hz, no `0.0` sentinel. |
| No index under a seconds name | `DisturbanceRecord.duration_seconds()` / `elapsed_*_seconds()`, `SourceMetadata` and the API fields | `None` for a sample-index record. `DisturbanceRecord.validate()` enforces the consistent representation (no rate, no anchor, `timing_reference='sample_index'`). |
| Accessor | `app/services/timing_access.py` | `seconds_axis(active, operation)` returns the native array unchanged (no copy) for seconds, raises `TimingCapabilityRefusedError` (reason code carried as `code`) otherwise. |
| Bucket | `time_grouping.TIME_REFERENCE_INDEX_ONLY` | `timing_reference='sample_index'` maps to its own independent singleton bucket; all legacy mappings (including unknown strings to elapsed-only) are unchanged. |
| Registry guard | `WorkspaceRegistry.add` | Refuses a record whose basis differs from its metadata's. |

Consumers gated (every reader of the native time column is classified, section 4): RMS (create, eligibility, display, series), ROCOF, oscillation spectrum and RMS representation, phasor (and through it impedance and distance), overcurrent, event detection, compliance (series, measurement, alignment), manual offset and t0, the Table time axis. Unit-agnostic primitives (range retrieval, cursor lookup, annotation anchors, peaks, digital transitions, downsampling) read the array directly and carry no capability cost; `waveform_service.py` is unchanged.

## 3. Deliberate limits and decisions to review

* **API surface.** `coordinate_basis` is on the channels `timebase` only. The source summary's key set is frozen by the COMTRADE baseline (`test_comtrade_frequency_baseline.py` asserts the exact upload response keys), and adding a key there needs an approved-changes manifest layer; that belongs with the presentation slice (D3-S3). The summary's three seconds-named fields are now nullable (null only for a sample-index record, which cannot be created yet).
* **Table.** A sample-index recording's Table time axis is refused with `index_axis_not_supported_yet` (an interim limitation of the presentation, not of the mathematics) until D3-S3.
* **ER.** Behaviour is unchanged. A sample-index record is listed as ineligible with the same verdict and text as elapsed-only, and reports `duration_s: null` instead of an index extent (the field is nullable only for that case).
* **Legacy fallback kept.** An unknown `timing_reference` string still maps to elapsed-only (existing COMTRADE values such as `gps_synchronized` depend on it). The index bucket is selected by the explicit `sample_index` reference, kept consistent with the basis by `validate()`.
* **Frozen fingerprint.** The COMTRADE frequency baseline hashes `repr` of the sampling and timing dataclasses; the two new default-valued fields are removed from that text by a test helper so the historical hash still applies. The baseline file is not regenerated; a non-default value would change the hash.
* **Sample-wise arithmetic** on one sample-index recording stays normal (values only, one shared axis); across recordings, equal index values are never treated as the same instant.

## 4. Verification

Results are recorded in the completion report; the tests are `test_d3_s0_timing_baseline.py` (golden vectors and independent closed-form checks, passing on the unchanged code and after D3-S1) and `test_d3_s1_timing_capability.py` (resolver matrix, model, accessor, per-consumer gates, an API-wide sweep with an injected sample-index recording, and the reader inventory). Every gate was mutation-checked: removing it makes a test fail.

> **Update 2026-12-19.** The governance entries (DEC-224, DEC-225, DEC-226) are now integrated on this branch (docs-only commit `4d87c8ed`), superseding the statement above that this branch carries no `DECISIONS.md` change. DEC-223 is still recorded on its own branch.

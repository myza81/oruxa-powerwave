# D3-S2 — native index-only recording ingestion (ER-D3 / D3-OD1, D3-OD3), local implementation record

Status: **implemented and verified locally behind a closed-by-default server-side gate; unpublished; gate not activated anywhere.** Branch `feature/d3-s0-s1-timing-foundation-20261214` (D3-S0 `8a5e977b`, D3-S1 `06939956`, then this slice). Backend only. Independent (Codex) review is not yet done and is not waived.

## 1. Owner decisions this slice rests on (2026-12-16)

* **D3-OD1 approved.** Preserve valid original sample indices, including their starting value and gaps; generated row-order indices use base 1; original values and row sequence are preserved (no sorting, interpolation or filling); where no coordinate column exists an explicit Row order configuration is allowed; an invalid or backward index blocks that column as the coordinate but never blocks the import; Row order is offered explicitly and never silently replaces an existing coordinate; the original coordinate column stays available as ordinary data; repeated indices are preserved with qualification, and native sample identity and lookup behaviour are verified.
* **D3-OD3 approved for this slice.** Native index-only conversion needs no sampling interval or frequency; existing readiness validation, the cleaned-export restriction and valid physical-time conversion are preserved; no fabricated timing.
* **Safeguards.** Displaying imported quantities is distinct from calculating new ones; existing imported RMS, frequency and other channels stay viewable; new calculations are restricted only where their own prerequisites are missing; no blanket restriction because a recording is index based. Table index presentation and ER index reconstruction stay deferred.
* **Gate approved.** Closed by default, server side, externally configurable, no environment-specific behaviour, closed in every deployed environment until D3-S3 is implemented, verified and separately authorised for DEV UAT.

## 2. What was built

| Piece | Where | Behaviour |
|---|---|---|
| Gate | `Settings.index_recording_ingestion_enabled`, env `INDEX_RECORDING_INGESTION_ENABLED` (`1`, `true` or `yes`) | Closed by default. Passed from the API to the services as `index_recordings_enabled`, like the BEN5K gate. |
| Row order | `row_order` interpreter (`app/services/time_axis_service.py`, `INTERPRETER_ID_ROW_ORDER`) | No column. Family `sample_index`, provenance `index_only`, always confirmed. Settable and listed only while the gate is open; with the gate closed it answers exactly like an unregistered interpreter id. |
| Coordinates | `_index_coordinates` in `app/services/preparation_conversion_service.py` | A file's own index column is kept exactly as recorded (start value, gaps, repeats, negative or zero values). A missing, non-numeric, non-finite, beyond-2^53 or backward value refuses that column (readiness normally catches it first) and never replaces it silently. Row order numbers the active rows 1..N. |
| Record | conversion branch | `coordinate_basis = sample_index`, `rate_known = False`, empty rates, `timing_reference = sample_index`, no start, trigger or time-of-day reference, seconds fields `None`. Provenance records `coordinate_source` (`file_index_column` or `row_order`), the first value or base, `repeated_coordinates` and `uniform_steps`. |
| Closed gate | conversion | `ConversionRequiresIntervalError`, exactly as before. |
| RMS display | `RmsDisplayFacts.physical_time_scale` | The missing time scale is a fact applied after the metadata checks: a channel declared RMS or magnitude keeps `already_rms` / `already_magnitude`; otherwise `no_physical_time_scale`. Replaces the earlier early return of D3-S1. |
| Hardening | `WorkspaceRegistry.add` | Also refuses a `timing_reference` that disagrees with the coordinate basis. |

## 3. Limits and observations

* **Repeated coordinates.** Two samples may share a coordinate. The existing nearest-sample lookup (unchanged) is deterministic and always returns a real sample: an exact request resolves to the FIRST of the repeats, a request inside the following gap to the LAST of them. Table already refuses duplicate keys. Recorded, not altered.
* **Preexisting, unrelated observation (not changed).** `POST .../preparation-sources/{id}/convert` runs the shared post-upload discovery with the PREPARATION source id, not the new source id, so Measurement Group and Engineering Context discovery log an error for every CSV/Excel conversion. This is true of `a964f1fe` and affects seconds recordings equally.
* **No presentation.** The frontend is unchanged, so an index recording must not be shown to a user: the gate stays closed until D3-S3 (Waveform axis and cursor units, duration displays, the preparation page, Table message, time-group label, `coordinate_basis` on the source summary).
* Cleaned export of an index-only file stays refused (unchanged). Table index display, ER index reconstruction and timing establishment are not part of this slice.

## 4. Verification

See the completion report. Tests: `test_d3_s2_index_ingestion.py` (gate, own index column, Row order, preserved behaviour, and an imported recording through the whole application), plus the D3-S0 and D3-S1 suites unchanged in intent.

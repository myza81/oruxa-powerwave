# Event Reconstruction (ER) Enhancement — decision consolidation, readiness and slice record (2026-12-14 to 2026-12-16, revision 3)

Status: **documentation only; committed locally on `docs/er-enhancement-governance-20261214` (from `fadb4a61`), unpublished.** No code was touched by this record. Governing decisions: [DEC-224](DECISIONS.md) (progressive development), [DEC-225](DECISIONS.md) (D3-OD2 approved; D3-S0 plus D3-S1 authorised). Principles: [DEC-223](DECISIONS.md), which sits on the same unreviewed RICI base and is neither endorsed nor altered here. Baseline ER design: [EVENT_RECONSTRUCTION_RENDERER_DESIGN.md](EVENT_RECONSTRUCTION_RENDERER_DESIGN.md), DEC-123 to DEC-160.

Revision history: revision 1 proposed ER-F1 (withdrawn at owner direction); revision 2 consolidated the owner-supplied specification and assessments and proposed D3-S0 plus D3-S1; revision 3 (this) records D3-OD2 approval, the completed D3-S0/D3-S1 implementation with its commit hashes and actual results, the status of every item as conceptual agreement / implementation authorisation / final acceptance, and the D3-S2 preparation. Earlier text is kept where still true and marked where superseded.

## 1. Source documents (supplied by the owner, 2026-12-14; held outside Git)

| Short name | Document | Nature |
|---|---|---|
| **ER-Spec** | ER Enhancement Functional and UX Design Specification v1.0 | Conceptual design **agreed**; states itself "not implementation authorisation" |
| **ER-Gap** | ER Enhancement Technical Gap Assessment (14 Dec 2026), baseline `a964f1fe` | Read-only assessment; proposals and recommended defaults, no owner responses |
| **D3-Assess** | D-3 Native Index-Based Recording Support, Technical Impact Assessment (14 Dec 2026), baseline `a964f1fe` | Read-only assessment; proposals and recommended defaults, no owner responses |
| (prototype) | `er_mock.html` | Functional UX reference only (ER-Spec section 2) |

Their contents are paraphrased below, never extended. If this record and a source differ, the source governs and this record is corrected.

**Qualified identifiers (owner direction).** To avoid ambiguity with unrelated repository decisions (the repository already has Table D-3, S5c D-3 and PU-MIG D-3), this project uses: **ER-D1 to ER-D9** for the nine owner decisions of ER-Gap section 6; **D3-OD1 to D3-OD5** for the owner decisions of D3-Assess section 8; **ER-0 to ER-10** for the ER-Gap slices; **D3-S0 to D3-S5** for the D3-Assess slices; **U01 to U20** for ER-Spec acceptance scenarios. Bare "D-3" is not used. **The "D-3" of the owner's instruction is ER-D3** (unknown-rate index-only recordings), and its assessment is D3-Assess.

**ER Owner Decision Handover: NOT AVAILABLE.** The owner's instruction of 2026-12-16 asks that this document be included as a source. It was searched for (Downloads, Desktop, Documents, `D:\Programming`, every worktree's `docs/project-memory`, the artifact gallery) and not found; the newest owner-supplied files are the three above and the prototype. Nothing is reconstructed from it. When it is supplied, its content is recorded under DEC-224 as provisional unless it states an authorisation.

**No owner responses were found in the supplied documents.** ER-D1 to ER-D9 and D3-OD1 to D3-OD5 carry recommended defaults only. They are open unless a statement below says otherwise.

## 2. Consolidation by tier

| Tier | Content | Source |
|---|---|---|
| **Firm engineering principles** | DEC-223 P1 to P6 (owner-confirmed). Native samples and coordinates are never mutated; no fabricated time; restrict unsupported measurements, not reconstruction; ER consumes the Per-Unit result and writes no configuration (DEC-138, DEC-212); engineer-task-first and the UX review gate (DEC-214); DEC-222 confidentiality; DEC-218 approved decisions are binding. | DEC-223, DEC-224 |
| **Agreed high-level functional requirements** (ER-Spec, conceptual agreement) | ER is a multi-recording investigation workspace over existing workspace recordings (no upload or import in ER). Three logical areas: Reconstruction Management, Channel Management, Analysis Workspace. Manage Records dialog with explicit, apply/cancel membership. Contextual Alignment Mode inside the analysis workspace. Time-scale calibration is a separate, secondary, controlled operation. Inherits enhanced Waveform and Channel Recordings behaviour and styling; no separate ER design system. Absolute timestamp is no longer mandatory eligibility: reliable or uncertain absolute, time-of-day, elapsed, known-rate index, unknown-rate index and mixed recordings are supported; the minimum is a meaningful ordered sample sequence. Index-only axes show index differences, never ms or Hz. Grouped and Combined Multi-Axis layouts only. Digital channels join ER. | ER-Spec sections 1 to 5 |
| **Architectural baseline** (implemented and accepted, not reopened) | DEC-123 to DEC-160: top-level ER page; record = one imported recording and overlap never merges (DEC-128); own state over shared rendering primitives (DEC-127 Option B); one reference record, per-record correction, physical-instant rebasing (DEC-124, 129, 130, 133); Grouped / Combined views; cursors on the nearest native sample with no extrapolation; independent annotations; in-memory definition lost on restart (DEC-018). Hidden controls are not retired; the verified ER wording defects are not corrected yet. | DEC-123 to DEC-160; owner direction after the ER UI assessment `[FACT: session note, owner to confirm]` |
| **Recommended technical architecture** (proposal, not decided) | ER-local affine placement `X_ER = a * X_native + b`, `a = 1` by default, own provenance, shared Waveform offset helpers untouched (ER-Gap section 1). Native coordinate array kept as the single source of truth with an additive `coordinate_basis`, one pure capability resolver, a fail-closed seconds-axis accessor and an `index_only` time-reference bucket (D3-Assess section 4.3, "Option D"). Recording-level timing establishment as an overlay, kept distinct from ER-local calibration (D3-Assess section 4.5). | ER-Gap, D3-Assess |
| **Provisional detailed behaviour** | Everything in ER-Spec marked "proposed", "proposed for UAT" or "requires assessment": default focus behaviour, the add-without-plot state rule, initial reference priority, direct dragging, slider range, calibration evidence model, performance targets (zero backend requests per drag update, 60 FPS) and thresholds. All stay provisional until implemented and evaluated (DEC-224). | ER-Spec sections 2 to 6, 9 |
| **Review at the relevant slice** | ER-D1 to ER-D9 and D3-OD1 to D3-OD5, each at the slice that needs it (sections 4 and 5). The earlier UI-assessment items: persistence scope (ER-D4), single-record wording, hidden controls, annotation-deletion browser assessment. | ER-Gap section 6, D3-Assess section 8 |
| **Deferred or excluded** | Export changes (assess only); unknown-rate import beyond the agreed direction until D3-S2 is authorised; recording-level timing establishment (D3-S4); retirement of hidden controls; RICI-2B operation matrix content for BEN5K evidence tiers (section 3); RICI-2C terminology and UX; BEN5K calibration reassessment; TUX; IC01/IC03. | ER-Spec section 9, DEC-223 |

## 3. RICI-2B and the outstanding BEN32 exports

**The exports do not block RICI-2B as a whole.** They bear on one part of it.

* What the exports decide: whether the descriptor classes of the unreviewed legacy Fast files qualify as T1/T2 conversion evidence (K2, K12a), the U5 type/unit label conflict (K11), and the fixtures (K10). That populates the **BEN5K conversion-evidence rows** of the operation matrix and nothing else (K6, "do not decide before K2").
* What they do not touch: the DEC-223 disposition vocabulary (normal, qualified, refused, already fixed); the mechanism that computes and carries a verdict; the **timing-basis dimension** (D3-Assess section 5, columns A to G); format-independent rows; any non-BEN5K format. K12(a) already has an evidence-honest default (strict) until the exports exist.
* Therefore RICI-2B splits naturally: **2B-1** framework plus timing-basis dimension (independent of the exports) and **2B-2** BEN5K evidence-tier dispositions (after K2 and the exports).

**Can the 2B-1 foundation proceed without unsupported engineering assumptions? Yes, with three conditions.**
1. Encode only refusals that are mathematically forced (no physical time scale means no Hz, no ms, no rate-derived measurement), not policy. Every "qualified" disposition (D3-Assess section 5, symbol ◐) stays out until its owner review.
2. The BEN5K conversion-evidence input is carried through unchanged: the existing DEC-213 status and safeguards remain the only inputs; nothing is re-classified.
3. The mechanism is the single shared one (D3-OD2). A resolver built only for ER, or for D-3 alone, would create the "three availability models" that D3-Assess section 4.3 warns against, which is the concern behind holding ER-F1.

## 4. D3-S0 and D3-S1: approved, implemented, verified (local, unpublished)

* **Authorisation:** D3-OD2 approved (Option D); D3-S0 plus the complete D3-S1 authorised as one slice (two commits, one verification checkpoint); RICI-2B-1 may proceed independently of the BEN32 evidence; RICI-2B-2 pending; ER-F1 held (DEC-225).
* **Where:** branch `feature/d3-s0-s1-timing-foundation-20261214` from the accepted DEV baseline `a964f1fe`. D3-S0 `8a5e977b7b1b143232cba9f218723937c45af25b` (tests only, on unchanged production code); D3-S1 `069399569d819d06689f77a60ab7b7fc0470ea23` (33 files, +995 / -95). Nothing pushed, merged or deployed. Slice record on that branch: `D3_S0_S1_TIMING_FOUNDATION_2026-12-14.md`.
* **Built:** one shared timing-capability resolver (DEC-223 vocabulary; refuses only what is mathematically undefined without a physical time scale; no qualified policy); `coordinate_basis` (default `seconds`) and an honest `rate_known`; a fail-closed `seconds_axis()` accessor; an explicit `index_only` independent-singleton bucket; typed refusals in every consumer that reads a coordinate as seconds (RMS, ROCOF, oscillation, phasor with impedance and distance, overcurrent, event detection, compliance, manual offset and t0, the Table time axis). Unit-agnostic primitives are unchanged.
* **Actual verification:** full backend, baseline on D3-S0: **19,823 passed, 508 skipped, 0 failed**; after D3-S1: **19,888 passed, 508 skipped, 0 failed** (difference 65 = 67 new tests minus 2 superseded). Golden parity of every existing seconds-basis result; independent closed-form checks; every consumer refuses an injected sample-index recording with the typed code; an API-wide sweep found no 5xx; eight of the gates were mutation-checked (each removal fails a test). Browser tests were not run (no frontend change). Independent review is assigned to Codex.
* **Deliberate limits:** `coordinate_basis` is on the channels `timebase` only (the source summary's key set is frozen by the COMTRADE frequency baseline); the Table time axis is refused for an index recording (`index_axis_not_supported_yet`, interim); ER behaviour is unchanged (an index record is ineligible with the elapsed-only verdict, `duration_s` null); an unknown `timing_reference` string still maps to elapsed-only because real COMTRADE values depend on it.

## 5. Status of each item (conceptual agreement, implementation authorisation, final acceptance)

| Item | Conceptual agreement | Implementation authorisation | Final acceptance |
|---|---|---|---|
| ER direction (ER-Spec sections 1 to 5) | Yes (owner, 2026-12-14); provisional until implemented and evaluated | None for ER itself | No |
| Shared timing-capability architecture, Option D (D3-OD2) | Yes, approved | D3-S0 + D3-S1 only | No: awaiting independent (Codex) review and owner acceptance |
| D3-S0 + D3-S1 | n/a | Granted and completed locally | No |
| D3-S2 (index-only ingestion) | Direction agreed (native index-based recording support) | **Not authorised** (proposal in section 7) | No |
| D3-S3 (index presentation), D3-S4 (timing establishment) | Direction only | Not authorised | No |
| RICI-2B-1 (framework and timing-basis dimension) | May proceed independently of the BEN32 evidence | Not started; needs its own authorisation | No |
| RICI-2B-2 (BEN5K evidence tiers), RICI-2C | Pending | No | No |
| ER-F1 | Withdrawn / held | No | n/a |
| ER-0 to ER-10, ER-D1 to ER-D9, D3-OD1, D3-OD3, D3-OD4 | Recommended defaults only | No | No |

## 6. Branch and integration

* Code: `feature/d3-s0-s1-timing-foundation-20261214` (local) for Codex review; a `uat/dev-*` branch only on authorisation, after a DEC-222 scan, rollback to `uat/dev-ltr23-20261214`. `main` untouched while the DEC-222 `main` gate and D-6, D-7, D-8 are open.
* Documentation: this branch stays local and sits on the unreviewed RICI-1/2A documents; publishing it publishes those, so it waits for their review.
* Codex's Calculated Channels UI changes `frontend/index.html`, browser tests and, in the backend, only `domain/vi_pair_resolution.py` and `schemas/calculated_channel.py`; no overlap with D3-S1. Re-check before any publication.

## 7. D3-S2 preparation (proposal; nothing authorised)

**Today (a964f1fe + D3-S1).** A CSV/Excel file whose only time information is a sample-index column with no interval reaches Preparation as ready-with-warning (`sample_index_fallback`) but conversion refuses it (`conversion_requires_interval`), and the preparation page hides Convert. A file with no time column at all cannot be configured (a Time Axis needs at least one column). Known-interval index files convert to seconds exactly as before and must not change.

**Expected workflow (UAT).** Upload and prepare as today. Time Axis: pick the index column (no interval) or choose Row order. Readiness says plainly that there is no physical time scale. Convert creates a recording positioned by sample index. It opens in Waveform with a "Sample index" axis and index-unit cursors, annotations and arithmetic channels work, RMS / frequency / spectrum / phasor / event detection / alignment show the typed "no physical time scale" message, Table says it is not available yet, ER lists it as ineligible, Recording Details shows sample count and "Not known" for rate and duration. Supplying a rate later is D3-S4, not this slice.

**D3-S2 scope (backend, behind a closed-by-default server gate such as `INDEX_RECORDING_INGESTION_ENABLED`).**
* Conversion branch for an index axis with no interval: keep the file's own index values exactly when they are finite and non-decreasing (no renumbering, a file starting at 5000 stays 5000); otherwise, and for a file with no index column, the row ordinal (D3-OD1), with the original column retained as ordinary non-axis data and a qualified-operation note.
* A row-order Time Axis mode (a configuration with no column) in the Time Axis service and readiness, so a file with no time column can be prepared.
* Build the record on the D3-S1 representation: `coordinate_basis = sample_index`, `rate_known = False`, empty rates, `timing_reference = sample_index`, no start or trigger, seconds fields `None`; `validate()` and the registry guard already enforce it. Never `interval = 1`, never a derived rate.
* The refusal (`ConversionRequiresIntervalError`) stays whenever the gate is closed, so default behaviour is byte-identical. Cleaned export of an index file stays refused (unchanged; export is not authorised).
* Existing known-interval, absolute, elapsed, time-of-day, COMTRADE and BEN paths are not touched.

**Acceptance criteria.** Gate closed: the D3-S0 golden vectors, the existing preparation and conversion suites and the full backend are unchanged. Gate open: original indices preserved bit-for-bit; the ordinal fallback is exactly 1..N (or 0..N-1 per D3-OD1) and flagged; the record validates and registers; the D3-S1 consumer sweep passes with a really imported recording instead of an injected one; the rate, duration and start fields are absent or `None` everywhere; the known-interval conversion of the same data still equals `(index - first) x interval`; cleaned export still refused; independent review by Codex.

**Minimum D3-S3 presentation dependencies before owner UAT** (frontend, `index.html`; the gate stays closed on every environment until they exist, so no index recording can be shown with a seconds label). The sites that read the seconds-named fields or hard-code "Time (s)": preparation page (show Convert for an index file, honest wording, Row order choice: `wwDataPrepIsIndexOnlyWithoutInterval` area); Waveform time bounds and axis (`timebase.elapsed_*_seconds` and `duration_seconds` fallback around lines 31851-31858, axis title and tick formatting, cursor difference unit); Recording Details and sidebar duration displays (`formatRecordingDuration`, compact duration, null handling); a time-group label for `index_only`; a message for the Table refusal; an ordinary display of the typed refusal where analyses are requested. The channels `timebase.coordinate_basis` is the signal; adding it to the source summary also needs the approved-changes manifest layer for the frozen COMTRADE baseline. Not required for UAT: the Table index display, timing establishment (D3-S4), ER placement of index records.

**Essential owner decisions before D3-S2:** D3-OD1 (a) use the file's own non-decreasing index values, (b) otherwise row ordinal, base 1 or 0, with the original column kept as data, (c) whether a backward index stays blocking; D3-OD3 (extend the index-only conversion refusal to allow conversion behind the gate; readiness wording stays neutral until RICI-2C). Recommended defaults are in D3-Assess section 8. Also confirm the closed-by-default gate approach. Everything else is routine.

## 8. Open items

* ER Owner Decision Handover (unavailable); D3-OD1 and D3-OD3 (needed before D3-S2); D3-OD4; ER-D1 to ER-D9.
* The ER suites were not run at `a964f1fe` by the ER assessments; the full backend suite is now green on the D3-S1 branch. WebKit `waveform-floating-cards.spec.js:742`, D-6, D-7, D-8 and the DEC-222 `main` gate remain open.

## 9. D3-S2 result and D3-S3 preparation (2026-12-16; nothing authorised)

* **D3-S2** is committed locally as `401b4e05` (backend only; gate `INDEX_RECORDING_INGESTION_ENABLED` closed everywhere; full backend 19,913 passed / 508 skipped / 0 failed). Record on the code branch: `D3_S2_INDEX_INGESTION_2026-12-16.md`.
* **Separate finding** (not fixed): [FINDING_CSV_CONVERSION_DISCOVERY_USES_PREPARATION_ID_2026-12-16.md](FINDING_CSV_CONVERSION_DISCOVERY_USES_PREPARATION_ID_2026-12-16.md).
* **Standing requirement:** [DEC-226](DECISIONS.md) (UI/UX philosophy) governs D3-S3 and everything after.
* **IC03 coordination** (read-only analysis at 2026-12-16; IC03 is uncommitted and under verification by another session): its work is `main` plus the Calculated Channels UI and shares **no file** with D3-S0/S1/S2. Against the DEV line it shares frontend/index.html (2 coincident single-line hunks in 20 / 133), three browser specs without hunk overlap, and the three living documents. Recommended order: IC03 is accepted and committed on its own track; D3-S3 is built on the D3-S2 tip without waiting; one authorised integration (IC03 into the DEV line carrying D3) follows, with the conflict list pre-computed by a dry run.
* **D3-S3 scope** is the owner report of 2026-12-16 (preparation page, Waveform axis and cursor units, Recording Details, contextual restrictions); the signal is `timing_reference == sample_index` (already in the source summary and the timebase), so no API key is added to the frozen summary.

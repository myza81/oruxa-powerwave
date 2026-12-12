# Calibration status lifecycle — investigation record and a proposed Recording Details presentation (2026-12-12)

**Status: INVESTIGATION COMPLETE (read-only). The relocation in §5 is a PROPOSAL awaiting owner approval; nothing in this record changes a calibration status, a gate, a warning icon or any engineering safeguard.** Origin: the owner's questions after S6 UAT-003/UAT-004 on the calibration warning icon, and the owner's preference (2026-12-12) that a permanent, non-actionable recording limitation be shown in Recording Details rather than repeated per channel. Governing decisions: [DEC-213](DECISIONS.md) (Physical Calibration Authority, Stage 3A; the Stage 3B activations are recorded in the `STAGE_3B_*` assessment documents, the owner decisions `OD-*` they cite and the consolidated audit closed 2026-11-14 in CURRENT_STATE), [PHYSICAL_CALIBRATION_AUTHORITY_PROPOSAL_2026-11-11](PHYSICAL_CALIBRATION_AUTHORITY_PROPOSAL_2026-11-11.md), [STAGE_3B_3_CALIBRATION_UI_UX_ASSESSMENT](STAGE_3B_3_CALIBRATION_UI_UX_ASSESSMENT.md).

Labels: **[FACT]** read in the code at `a098c12` (backend `app/domain/physical_calibration.py`, `providers/ben/normalize.py`, `services/*`; frontend `index.html`); **[PROPOSAL]**; **[OPEN]**.

## 1. Numerical conversion versus physical instrument calibration

DEC-213 keeps them independent. **Numerical conversion** is how a stored raw word becomes an engineering number (the BEN5K `(word >> 4) × gain × √2` Fast-AC transform, P1, 2026-11-16, evidenced against an independent export); it is described by the authority's `transform_id` and **a `transform_id` never triggers scaling**. **Physical calibration** is whether that number has adequate *independent* evidence of being the instrument's true quantity (gain, offset, bit packing validated against an external reference). A correct decode, a correct channel mapping, a CT/VT ratio, a measurement side or a PU base cannot establish it. The P1 correction was accepted *without* changing the status: "even corrected P1 channels remain Unverified".

## 2. The status-transition diagram supported by the code [FACT]

```
  import of a BEN5K legacy recording ──► every analog channel: UNVERIFIED
                                          reason  ben5k_absolute_calibration_unverified
                                          transform_id  ben5k_v1_raw_s16_linear_scale_offset  (or the Fast-AC id)
                                          │
                                          └── no transition exists ─────────►  (nothing)

  import of any other format (COMTRADE, CSV, SubBen / BEN32 / BEN6K)
                                      ──► authority = None  =  NOT ASSESSED   (never "verified")

  VERIFIED and INVALID are valid values of the contract (`CalibrationStatus`) that no code path ever produces.
```

## 3. The nine questions

1. **Where assigned.** Only `providers/ben/normalize.py`: two module-level frozen `PhysicalCalibrationAuthority` constants (generic and Fast-AC transform), attached to **every** analog channel when the record class is BEN5K legacy; copied once into the channel summary (`import_service`: "never re-derived"). Introduced 2026-11-11 (`34c396f` contract, `4718f0d` BEN5K publication).
2. **Any change to Verified or Invalid?** None. `PhysicalCalibrationAuthority(` is constructed in exactly one place; `CALIBRATION_INVALID` is only *read* (calculated-channel creation, RMS display). The authority is frozen; `EvidenceRef` is defined and referenced nowhere.
3. **UI or API to verify?** None. No route writes the status; the frontend only reads it.
4. **Do CT/VT, side, primary/secondary, scale or coefficients change it?** No (DEC-213 item 9; no CT/VT, PU, group or side service references the authority).
5. **Evidence required for Verified.** **Undefined.** DEC-213 open decision **J-2** ("minimum evidence requirement for publishing Verified", and whether any engineer attestation is allowed) is still open; J-3 (CT rated current oracle) and J-4 (current H1/H2) are unresolved. The proposal's principle: Verified only from owner-approved, independently justified evidence, never a guessed √2/16, a CT/VT factor or a forced 1 pu.
6. **Permanent for all legacy BEN5K analogue channels?** Yes, with the current code: the status is a constant. Only a new owner decision and a code change can alter it.
7. **Why other formats show no warning.** They carry `None` = *not assessed*: no calibration information exists. The evaluator never counts `None` as Verified (`not_assessed`, or `not_fully_verified` in a mix). **The absence of an icon is not confirmation of calibration**, and neither is the absence of one for a channel that is `verified` (which no code produces). A BEN5K channel whose authority is missing is **blocked** (fail closed, identified by `format_variant`).
8. **Effect on other features [FACT].**

| Feature | Unverified (BEN5K) | Invalid | Not assessed |
|---|---|---|---|
| Waveform values, inspection | shown | shown (limitation) | shown |
| Per-unit (PU) | **blocked** (`calibration_unavailable`) | blocked | unaffected |
| Calculated channels | allowed as **exploratory** (provenance `exploratory_unverified`; PU blocked) | **creation and evaluation refused** | allowed |
| Phasor analysis (engineering calculation) | blocked | blocked | allowed |
| Compliance readiness / series | blocked | blocked | allowed |
| RMS display | eligible with the qualifier `calibration_unverified` | refused | eligible |
| Table data, copy and S6 export | **do not read calibration at all** | — | — |
| Power (calculated) | exploratory only | refused | allowed |

9. **Original governing decisions and rationale.** DEC-213 (2026-11-11): structural decoding, channel mapping and missing-data corrections do not establish physical calibration, so a per-channel authority is introduced so that consumers gate engineering use consistently; Stage 3B activated it (BEN5K publication, PU gate 3B-2A, calculated-channel propagation 3B-2B/2C, phasor and compliance gates, UI 3B-3) under owner decisions recorded in the `STAGE_3B_*` documents, closed by the consolidated integration audit (PASS, 2026-11-14).

## 4. What the user sees today (the four places) [FACT]

An amber (unverified) or red (invalid) icon after the channel name and unit, with a reason-specific tooltip (S6 UAT-003, accepted), in the **Table sidebar, the Waveform sidebar, the legend strip and the legend popover** — on every analog channel of a BEN5K legacy recording. Separately, **operation-level** messages that must not move: the PU status ("calibration unavailable"), the phasor and compliance labels ("⚠ Calibration required for compliance assessment"), the exploratory badge and the "⚠" on exploratory power cursor values. Recording Details shows recording-level limitations already: the time-reference badge on the *Start time* row, and the Per-unit Configuration card only when it needs attention.

## 5. Proposal — present a homogeneous, permanent recording limitation in Recording Details (NOT implemented; change-governance format)

**Issue.** One recording-wide, non-actionable fact is repeated as an icon on every channel in four places. **Evidence.** §4; every analog channel of a BEN5K legacy recording carries the identical status, reason and transform family (two transform ids: generic and Fast-AC). **Proposed solution.** Derive a *recording calibration summary* in the **frontend** from the `/channels` summaries the sidebar already holds (`calibration_status`, `calibration_reason` per analog channel) — **no API or backend change** (adding a field to `SourceSummaryOut` would be an API change needing separate approval, and is not needed). Render it in Recording Details › Recording Info, as a row in the metadata card beside *Start time* and *Nominal frequency* (the time-reference badge is the precedent), and decide the channel-level icons by the case:

| Case (derived summary) | Recording Details | Channel icons in the sidebars and legend |
|---|---|---|
| **Homogeneous Unverified** (every analog channel unverified, one reason) | row "Calibration: not verified" with the tooltip text of the reason (e.g. "Instrument calibration is not verified. Absolute measurement accuracy is unconfirmed.") | **none** |
| **Mixed** (some channels unverified or invalid, others verified or not assessed) | row "Calibration: mixed — *n* of *m* analog channels not verified" (and "*k* invalid" in red if any) | **kept on the channels that differ** (the exceptions), because the limitation is then channel-specific |
| **Invalid** (any channel invalid) | row in red, "*k* channels invalid" | **kept** on the invalid channels (red): it is actionable and affects result validity |
| **Absent / not assessed** (no channel carries an authority) | **no row** — nothing is claimed either way (an optional muted "Calibration: not assessed" is an alternative the owner may prefer) | none, as today |
| A BEN5K channel with a missing authority (fail-closed case) | row in red "calibration status missing" | channel icon kept |

**What does not move (preserved unchanged):** every channel-level calibration field (the engineering authority), the evaluator and all gates, PU "calibration unavailable", phasor and compliance blockers and their messages, the calculated-channel provenance badge ("exploratory") and its cursor mark, calculated-channel validation and eligibility, the guard that refuses an Invalid input. **The relocation changes presentation only.** **Benefits.** One place for a permanent fact; no repetition; a limitation that is *actionable* or *channel-specific* still appears where it matters. **Risks.** (a) It reverses part of the sidebar/legend placement the owner accepted in UAT-003 and corrected in UAT-004; (b) a user must not read an absent sidebar icon as verification — mitigated by the Recording Details row, the unchanged operation-level blockers and the wording; (c) the summary must be *derived*, never stored (so a future per-channel Verified or Invalid is never hidden); (d) the legend and the Waveform keep any warning relevant to a *direct* engineering operation (PU, phasor, compliance) exactly as today. **Expected impact.** Frontend only: Recording Details (one row and its tooltip), the shared badge builder (suppress the icon when the recording is homogeneous-unverified), tests for the five cases. **Owner decisions:** approve the table above; the wording; whether *Absent* shows a muted row; whether the Table sidebar and the Waveform legend should keep a single, quiet recording-level indicator.

## 6. Open questions that this record does not close

DEC-213 J-2 to J-6 (evidence for Verified, engineer attestation, the CT oracle, H1/H2 for current, the Permas re-classification, a separate UI state for exploratory analysis); whether any future format or channel will carry `verified` or `invalid`.

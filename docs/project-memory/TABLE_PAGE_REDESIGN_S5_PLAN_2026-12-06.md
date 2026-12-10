# Table Page Redesign — Slice S5 Implementation Plan (synchronised tables)

Date: 2026-12-06. Status: **`[PROPOSAL]` — a plan only; no S5 code exists and S5 is not authorised.** **S5a-0 update (section 9): the owner has approved the governing principles and policies below; the historical proposal text is kept, and superseded parts are marked.** Prepared after the S4 closure
([TABLE_PAGE_REDESIGN_S4_UAT002_2026-12-06.md](TABLE_PAGE_REDESIGN_S4_UAT002_2026-12-06.md)). Governing decisions:
[DEC-221](DECISIONS.md#dec-221--table-page-redesign-governing-decisions-d1d10-standalone-table-page-numerical-display-grouping-timestamp-calculated-channel-missing-value-and-sidebar-reuse-rules)
and its Amendments 1 and 5, [DEC-222](DECISIONS.md#dec-222--publication-confidentiality-owner-recordings-and-recording-derived-evidence-are-private-by-default).
Contract: [TABLE_PAGE_DESIGN_SPECIFICATION.md](TABLE_PAGE_DESIGN_SPECIFICATION.md) sections 6.1, 6.2, 14, 16.

## 1. Why S5 is the next slice

The roadmap (specification section 14) is S0 → S1 → S2a → S2b → S3 → S4 → **S5 synchronised tables** → S6 export → S7 standard interactions → S8
calculated channels → S9 hardening and final UAT. S0–S4 are built; S4 is accepted by the owner (UAT-002 closure). S5 is the first slice whose
prerequisites are not all met, so this plan is the preparation step, not an authorisation.

## 2. Scope (what S5 would deliver)

Per DEC-221 Amendment 1 (D3, D4) and Amendment 5 (section 16):

- the workspace-level **Synchronise** control (present and disabled since S4) becomes active for a recording group that has two or more members
  with at least one active column;
- one **synchronised group table** replaces that group's independent tables while Synchronise is on: rows are the union of the members' native
  timestamps, keyed by the exact integer-nanosecond instant (no tolerance); a member with no sample at a row shows `missing` (the O-3 `missing`
  state, already part of the contract and rendered); a sample is never moved, interpolated, resampled, averaged, snapped or substituted;
- the group table owns the same per-table controls as an independent table (From, To, Apply, Reset, Go to Time, Export placeholder), in the group's
  own authoritative time basis;
- switching Synchronise off restores the independent tables; Waveform state, alignment offsets and every recording are unchanged.

Out of scope: export (S6), standard interactions (S7), calculated channels (S8), any change to the shared timestamp authority, any change to the
Waveform, the IC01 integration.

## 3. Prerequisites — owner decisions and evidence required before implementation

| # | Prerequisite | Mode | State |
|---|---|---|---|
| P-1 | **[SUPERSEDED by P-1A–P-1D, section 9]** **O-1 collision handling.** Duplicate keys inside one recording: the starting `[PROPOSAL]` is that duplicates keep their own rows in native order, never merged, never discarded. Unsupported precision: the importer truncates 7–9 fractional digits of the absolute start to µs, so sub-µs coincidence *across recordings* is not physically supported; the plan proposes a visible note, not a different key. | ANALYSIS | open |
| P-2 | **Filter transfer.** How a per-table Time Range applied to independent tables behaves when Synchronise is turned on and off (carry the union interval? clear? keep per recording and restore on off?). Not decided in S4 (section 16). | COMPARISON | open |
| P-3 | **O-7 for synchronisation.** May Time-of-Day groups be synchronised (the engine groups them in their own date-neutral bucket; a midnight crossing needs a native-chronology key)? S4 settled only the independent case. | ANALYSIS | open |
| P-4 | **Property tests against an exact rational oracle** (section 6.2: generators exist in the S0 diagnostics script) and a pinned multi-recorder fixture. The owner event is private (DEC-222), so the fixture must be synthetic with the same coincidence structure. | evidence | not built |
| P-5 | **Elapsed-only members.** An elapsed-only recording never joins an absolute group (authoritative grouping), so it stays an independent table; confirm no S5 behaviour is wanted for it. | ANALYSIS | proposed: none |

S5 must not start before P-1 to P-4 are decided or built; P-5 is a confirmation.

**Correction from the P-1 source assessment (2026-12-06, read-only, held outside the repository for owner review).** The importer claim in P-1 is true for
COMTRADE only (digits 7–9 of the start are truncated, `comtrade.py:349`). BEN's trigger is natively µs and its start is a derived, rounded value; CSV/Excel
are µs. The proposed key is the existing S3/S4 composition, not a new representation, and cannot be carried as one JavaScript number. Duplicate keys arise
from source timestamp resolution coarser than the sample interval (e.g. CSV millisecond stamps), not from integer rounding. Section 3 is otherwise
unchanged until the owner has reviewed that assessment.

> **Section 3 is historical.** P-1 (collisions, precision, provenance, fallback timestamps), P-2, P-3 and P-5 were decided on 2026-12-06 ([DEC-221 Amendment 8](DECISIONS.md#amendment-8-2026-12-06-slice-s5a-0--s5-governing-principles-and-policies-approved-s5a-0-engineering-readiness-and-independent-validation-foundation-authorised)); the current state of every prerequisite is the table in section 9. P-4 (validation foundation) is built by S5a-0.

## 4. Design outline

**Backend (additive, new endpoints; the existing `GET .../table`, `table-window`, `table-range`, `table-nearest` are not changed).**

- Group membership comes from `list_time_groups` unchanged (O-2): membership is never recomputed for the Table.
- Key per sample: `start_utc_µs × 1000 + round(elapsed_s × 1e9)` in the integer domain (S3 / S4 already expose a native integer-nanosecond
  axis; S5a must confirm it is the same key before reusing it), so the union is a merge of already-sorted integer arrays. No dense matrix is materialised; a request resolves a
  window of union rows by position, then looks up each member's native index for the keys in that window.
- Window response: row keys, per-member native sample index or `missing`, and the values of the active columns only, reusing the S3 transport
  (values plus sparse `exceptions`, `missing` already defined).
- Time Range and Go to Time on a group: the same inclusive interval and the same earlier-of-two-equals tie rule as S4, on the union axis.
- A non-monotonic member axis (already detected in S4) cannot be merged by sorted-merge; the group table refuses it with the S4 safe-state wording,
  and the member remains available as an independent table.

**Frontend.**

- `table-time.js` is already keyed by table identity and basis, so a group table reuses the same controls; the grid addresses union rows the way it
  addresses native rows now.
- Synchronise toggles per group in the Table page module (no persistence, nothing sent to the Waveform).
- `missing` cells render with the existing O-3 vocabulary (empty cell, distinct from `0`, `NaN`, `Inf`, `N/A`).
- UI follows the existing theme tokens and the DEC-117/118 electrical-notation formatter for any symbols; no new visual language.

**Performance targets** (section 8.2): first window of the synchronised 7-recording event (223,883 rows) ≤ 500 ms; no whole-recording copy per
request; JS heap ≤ 150 MB. Measured with a synthetic multi-recording set of the same shape.

## 5. Proposed sub-slices

| Sub-slice | Content | Gate |
|---|---|---|
| S5a | Decision record (P-1, P-2, P-3, P-5), oracle and synthetic multi-recorder fixture, backend union-key merge and window endpoint with property tests; no UI | P-1..P-4 |
| S5b | Group table in the grid, Synchronise control, `missing` rendering, group-level Time Range / Go to Time, filter-transfer behaviour from P-2 | S5a accepted |
| S5c | Performance measurement, lifecycle tests (membership change, recording removed, timezone change), documentation, evidence | S5b accepted |

Each sub-slice ends with the same governance closure as S4: focused and full backend / browser suites with baseline reconciliation, a record, DEC
amendment, CURRENT_STATE / HANDOFF update, and an explicit stop for owner review.

## 6. Risks

| Risk | Mitigation |
|---|---|
| Union axis size (hundreds of thousands of rows) turns a window request into a full merge | merge is by position over sorted integer arrays with cached prefix structure per group revision; measure before S5b |
| Collision or truncation semantics misread as "simultaneous" | wording states recorded timestamps are aligned, not physical simultaneity (section 6.2 honest limits) |
| Filter-transfer confusion between independent and group tables | decided in P-2 before S5b; the active table's note states what is in force |
| Concurrent IC01 / Timestamp Display work touching shared files (`index.html`, Dockerfile) | S5 adds files in `frontend/` and `backend/app/services/` only; shared timestamp authorities are not modified |
| Private owner data needed for realistic evidence | synthetic fixtures only (DEC-222); owner-data specs stay gated by the private reference configuration |

## 7. Isolation

The Table workstream stays on its sanitised lineage. S5 would branch from the accepted S4 closure commit; it does not touch
`integration/calculated-channels-ic01` / `-ic03` or the paused Timestamp Display Standardisation work, and it modifies no shared timestamp authority
(`wwDisplayTimezone`, the DEC-122 / DEC-220 formatters).

## 8. Readiness verdict

**Not ready to implement; ready for owner decisions.** What the owner needs to decide to unblock S5a: P-1 (collision handling and the precision
note), P-2 (filter transfer; a side-by-side comparison of the options is the next deliverable if wanted), P-3 (Time-of-Day synchronisation), and
authorise S5a.

## 9. S5a-0 update (2026-12-06) — owner-approved decisions and current state of the prerequisites

Governing record: [DEC-221 Amendment 8](DECISIONS.md#amendment-8-2026-12-06-slice-s5a-0--s5-governing-principles-and-policies-approved-s5a-0-engineering-readiness-and-independent-validation-foundation-authorised). Evidence and design proposals: [TABLE_PAGE_REDESIGN_S5A0_2026-12-06.md](TABLE_PAGE_REDESIGN_S5A0_2026-12-06.md). Sections 1–8 above are the original proposal and are kept for traceability; where they disagree with this section, this section governs.

| # | Prerequisite | Original state | Current state |
|---|---|---|---|
| P-1A | Duplicate keys | open (proposal: separate rows) | **`[DECISION]` Policy C** — refuse the affected group, preserve every native sample, other groups unaffected |
| P-1B | Canonical precision | open | **`[DECISION]` Option A** — keep the existing S3 / S4 canonical model; no precision enhancement; tooltip approved for a later frontend slice |
| P-1C | Provenance and reconstruction | not in the plan | **`[DECISION]`** eligibility follows timestamp-axis authority, not format; the read-only assessment is delivered (S5a-0 record) |
| P-1D | Invalid / fallback timestamps | not in the plan | **`[DECISION]`** never authoritative; assessment delivered; a metadata enhancement is **`[OPEN]`** |
| P-2 | Filter transfer | open (comparison) | **`[DECISION]`** independent per-mode interaction state; transition contract documented, not implemented |
| P-3 | Time-of-Day synchronisation | open | **`[DECISION]`** eligible under the existing grouping; dates unverified; key assessment delivered |
| P-4 | Oracle and fixture | not built | **built by S5a-0** (Oracle A, Oracle B, fixtures A–J, seeded properties, synthetic multi-recorder fixture) |
| P-5 | Elapsed-only members | proposed: none | **`[DECISION]`** independent |

Sub-slice gates (section 5) are unchanged in structure: S5a-1 (production union engine and window endpoint, compared against the S5a-0 oracle) needs **separate owner authorisation**; its entry criteria are listed in the S5a-0 record. Section 4's backend outline stands as a proposal subject to the S5a-0 architecture comparison (union index, transport, identity and lifecycle contract), which the owner has not yet approved.

## 10. S5a-1 update (2026-12-06) — U-1 to U-8 approved; S5a-1 authorised

Governing record: [DEC-221 Amendment 9](DECISIONS.md#amendment-9-2026-12-06-slice-s5a-1--u-1-to-u-8-approved-the-identity--lifecycle-and-transport-contracts-approved-s5a-1-production-backend-synchronisation-engine-authorised). Every `[OPEN]` item of section 9 and of the S5a-0 record is now decided:

| # | Item | State |
|---|---|---|
| U-1 | Inactive bridge with a non-authoritative anchor | **`[DECISION]`** two-gate eligibility; refuse the whole group; no member removed, no replacement group |
| U-2 | BEN5K interim rule | **`[DECISION]`** validate the retained raw trigger bytes with the existing BEN decoding; refuse invalid / missing; no 1970 blacklist |
| U-3 | Excel numeric dates | **`[DECISION]`** eligible; millisecond resolution never presented as finer |
| U-4 | Union architecture | **`[DECISION]`** O3 in production, O1 as a test reference, bounded cache, no dense value matrix |
| U-5 | Interaction state | **`[DECISION]`** contract fixed; implemented in S5b |
| U-6 | Transport | **`[DECISION]`** unchanged S3 / S4 transport; refuse groups beyond the safe integer range |
| U-7 | Importer metadata enhancements | **`[DECISION]`** separate future workstream; interim guards replaceable |
| U-8 | Presentation wording | **`[DECISION]`** approved; implemented in S5b |

Sub-slice status: **S5a-0 done; S5a-1 (backend engine) implemented and validated locally (record: [TABLE_PAGE_REDESIGN_S5A1_2026-12-06.md](TABLE_PAGE_REDESIGN_S5A1_2026-12-06.md)); S5b (frontend) not authorised.** S5a-1 delivers the backend only: eligibility, the O3 union index, the bounded cache, window / range / nearest services and additive endpoints; no frontend change. The sub-slice entry for S5b is the owner's acceptance of the S5a-1 report.

**Final closure update (2026-12-07):** the owner approved C-1 through C-8 ([DEC-221 Amendment 11](DECISIONS.md#amendment-11-2026-12-07-s5a-1-final-closure--c-1-through-c-8-approved-c-1-correction-and-c-8-demand-driven-index-construction-authorised)): the inactive-member correction and an assessment-only eligibility mode are implemented in S5a-1; S5b (frontend) stays unauthorised and follows the approved request-coordination principles recorded there.

## 11. S5b update (2026-12-07) — S5a-1 accepted COMPLETE; D1–D8 approved; S5b authorised

Governing record: [DEC-221 Amendment 12](DECISIONS.md#amendment-12-2026-12-07-s5b--s5a-1-accepted-complete-design-decisions-d1d8-approved-s5b-frontend-implementation-authorised). Readiness, the actual frontend architecture, the D1–D8 implementation map and the test plan: [TABLE_PAGE_REDESIGN_S5B_2026-12-07.md](TABLE_PAGE_REDESIGN_S5B_2026-12-07.md). S5b is delivered in four locally committed slices — S5b-0 readiness and governance (this entry), S5b-1 core integration and presentation (D1–D5), S5b-2 interaction-state integration (D6), S5b-3 responsiveness and request lifecycle (D7, D8), S5b-4 integrated acceptance — on branch `feature/table-s5b-frontend-20261207` from `f0a7c99`. S5c (hardening), publication and PROD are not authorised.

**S5b delivered (2026-12-07):** S5b-0 to S5b-4 are implemented locally on `feature/table-s5b-frontend-20261207` — COMPLETE WITH CONDITIONS; evidence, the D1–D8 conformance matrix and the S5c hardening requirements are in the [S5b acceptance record](TABLE_PAGE_REDESIGN_S5B_ACCEPTANCE_2026-12-07.md). S5c, publication and PROD are not authorised.

**S5b final closure (2026-12-09):** B-C1 to B-C8 are closed locally — see the [S5b final closure](TABLE_PAGE_REDESIGN_S5B_CLOSURE_2026-12-07.md). S5c, publication and PROD are not authorised.

**S5c delivered (2026-12-10):** performance, scalability and lifecycle hardening executed on `feature/table-s5c-hardening-20261209`, COMPLETE WITH CONDITIONS, no production change — see the [S5c record](TABLE_PAGE_REDESIGN_S5C_2026-12-09.md). The S5 UAT, publication and any optimisation that touches production code (OP-F1, OP-B1, OP-B2) need separate owner decisions.

**S5c-6 delivered (2026-12-10):** OP-F1A (horizontal column virtualisation), OP-B2, the WebKit root causes, the OP-B1 characterisation, a 60-minute soak and a risk-based closure regression on `feature/table-s5c-closure-20261210`, COMPLETE WITH CONDITIONS — see the [S5c-6 closure record](TABLE_PAGE_REDESIGN_S5C_CLOSURE_2026-12-10.md). Finding F-1 (scaled-geometry final row) was corrected on 2026-12-11 and the slice closed COMPLETE ([addendum](TABLE_PAGE_REDESIGN_S5C_CLOSURE_2026-12-10.md#18-final-targeted-closure-addendum-f-1-corrected-2026-12-11)). The S5 UAT, publication, OP-F1B and any OP-B1 estimate change need separate owner decisions.

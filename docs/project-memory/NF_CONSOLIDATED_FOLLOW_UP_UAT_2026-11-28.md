# Nominal Frequency — consolidated follow-up UAT (deferred milestone)

Date recorded: 2026-11-28. **Status: DEFERRED. Nothing in this document has been verified by the owner yet.** Every row below is "Not yet verified by the owner"; none may be recorded as completed until the owner does so.

## 1. Why this exists

The owner's UAT of the Nominal Frequency enhancement deployed on DEV at `e8000bc` was recorded as **PASS WITH CONDITIONS** ([DEC-217 Amendment 4](DECISIONS.md#dec-217--a-recording-has-one-nominal-frequency-decided-by-one-shared-authority-nf-001--nf-1)):

- Verified by the owner: the Manual nominal-frequency configuration (Recording Details).
- **Not independently verified by the owner:** that the effective frequency set in Recording Details reaches every calculated-channel and analysis interface.
- **The condition:** the calculated RMS channel's frequency dropdown does not give the owner enough visibility to confirm whether a recording-following calculation actually uses the effective nominal-frequency authority.

This is an **outstanding owner verification item, not a confirmed engineering defect.** The automated evidence below says the consumers do follow the authority; it does not replace the owner's own verification.

## 2. When

**After the RMS Waveform Toggle enhancement is complete**, as ONE consolidated Nominal Frequency follow-up UAT, so the new RMS display can be checked against the same authority in the same session. This milestone is tracked in [CURRENT_STATE.md](CURRENT_STATE.md), [HANDOFF.md](HANDOFF.md) and the [MIGRATION_PLAN.md](MIGRATION_PLAN.md) status overview so that it is not forgotten.

## 3. Objective

Verify that **every applicable recording-following consumer takes the effective nominal frequency from Recording Details as its single source of truth**, while the approved distinction between a *recording-following* frequency and an *explicitly configured calculation frequency* is preserved (an explicit frequency is the engineer's choice and is never overridden or flagged as stale on that account; DEC-217, NF-3E).

## 4. Scope and status

| # | Consumer | What the owner verifies | Existing automated evidence (not owner verification) | Owner status |
|---|---|---|---|---|
| 1 | **RMS Waveform Toggle** (R1 onward) | the RMS display of a Voltage/Current pane uses the recording's effective frequency (it must consume the same accessor, RMS_DISPLAY_R1A section 7) | none yet (enhancement not built) | **Not yet verified** |
| 2 | **RMS calculated channels** | a recording-following channel is created at, and stores, the effective frequency; the builder default follows the recording; an explicit frequency stays explicit | NF-3E staleness and provenance tests; `test_nf3i_activation.py`; DEV smoke (RMS at 50 Hz, stale after a change) | **Not yet verified** |
| 3 | **Power, single-phase and three-phase** | the channel is calculated at, and stores, the effective frequency; voltage and current from recordings with different frequencies are refused (`nominal_frequency_mixed`) | `test_nf3f_power_channels.py` (bit-identical to the kernel, golden vectors); DEV smoke | **Not yet verified** |
| 4 | **Phasor calculator** | the reference frequency is the recording's effective one; recordings that disagree are refused unless an explicit override is given | NF-3D behaviour and oracle tests | **Not yet verified** |
| 5 | **Overcurrent analysis** | the reference frequency follows the recording | NF-3D tests | **Not yet verified** |
| 6 | **Compliance analysis** | readiness and measurement use the effective frequency; a changed frequency proposes a new RMS step | NF-3C validating-consumer tests | **Not yet verified** |
| 7 | **Event detection** | the reported and used nominal frequency is the effective one | NF-3C tests; DEV smoke (Manual value read) | **Not yet verified** |
| 8 | **RMS-based oscillation analysis** | the representation uses the effective frequency and labels its origin (recording, assumed, Manual); members that disagree report `nominal_frequency_mixed` | NF-3C/NF-3G tests | **Not yet verified** |
| 9 | **Calculated-channel staleness** | a recording-following channel (RMS or power) is marked stale when the frequency changes, is refused as an input to a new calculation, and clears when the frequency is restored; its stored values never change | NF-3E tests; DEV smoke | **Not yet verified** |

## 5. Constraints preserved (not re-opened)

- **O-3:** automatic per-unit base evidence (Auto Base, C-17) is **not** a nominal-frequency consumer.
- **Native oscillation limitation (NF-3C, retained by Amendment 2):** a signal analysed in its native representation does not carry the recording's frequency into the cross-signal classifier, so it takes no part in the agreement rule; only RMS-magnitude members do.
- Power channels have no explicit-frequency option; a power channel stored before NF-3F is treated as explicit and keeps its values.
- The 50 Hz fallback, immutable recording metadata, provenance and staleness are unchanged.

## 6. How the owner can observe the frequency used (facts available today)

The channel API already returns, for a calculated channel, the frequency it was calculated at and its intent (`parameters.nominal_frequency_hz` and `parameters.nominal_frequency_basis`: `recording` or `explicit`), with the recording's origin and revision at creation. The follow-up UAT plan should say which of these observation routes the owner will use for each consumer. (This is a record of what exists, not a proposal to change anything.)

## 7. Restrictions in force until this UAT

No new Nominal Frequency engineering assessment; no change to any mathematical engine or to the calculated-channel frequency-selection behaviour; no full regression solely because this verification is deferred; F-1 stays deferred; PROD untouched.

## 8. Exit

The owner records PASS or FAIL per row in this document. A failure becomes its own approved fix; it is not a reason to reopen the approved NF decisions. When every row is PASS, the Nominal Frequency enhancement's owner acceptance becomes unconditional.

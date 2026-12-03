# RMS Waveform Toggle — integration and DEV deployment record

**Date:** 2026-12-03 (integration 2026-12-02). **Scope:** Pull Request #17, DEV deployment of `main` `93f8e62`, live DEV API smoke, readiness for owner UAT and controlled DEV performance verification. PROD was not inspected or touched; RMS is not enabled there.

Labels: **[FACT]** verified, **[OPEN]** needs the owner.

## 1. Integration

- **[FACT]** Pull Request **#17** (`feature/rms-display-r5-final-verification` into `main`), https://github.com/myza81/oruxa-powerwave/pull/17. Lineage R1 (`dbf49d5`, `b79762c`), R3 (`20b6782`, `7e9bc19`), R2 (`3fbf595`, `d84d231`), R4 (`fb8daf4`, `9ab0f64`), R5 (`847a62a`, `c77fe21`, `1727a23`, `b769c33`) on the exact merge base `f120f9b`. Every documentation commit touches `docs/` only; every code file in the diff is RMS-related. Pushed normally; **merged with a merge commit** (no squash, no rebase, no force-push): **`93f8e62`**.
- **[FACT] Linux CI** on the PR head: Backend tests **17,464 passed, 410 skipped, 0 failed** (10 min 10 s); Validate Compose overlays passed; the post-merge CI run on `93f8e62` passed.
- All earlier branches and worktrees are preserved.

## 2. DEV deployment

- **[FACT]** The automatic "Deploy Powerwave (DEV, automatic)" run `46910143631` failed on its first attempt at "Deploy to VPS" with `ssh: connect to host *** port 22: Connection timed out` (VPS unreachable from the runner and from the workstation at that time: connectivity, not code). After the owner confirmed connectivity was restored (ping 0 % loss, SSH authenticated, load 0.5, memory 21 %, disk 45.2 %), the failed job was re-run (attempt 2) and **succeeded**. No code, deployment configuration, credential or firewall change was made.
- **[FACT]** `GET /health`: `{"status":"ok","environment":"development","version":"93f8e62","git_sha":"93f8e6294cb83a74dc2b9518702003763255568f"}`. DEV was on `f120f9b` (the rollback reference) before.
- **[FACT]** `GET /config.js`: `buildVersion` is the full `93f8e62…` SHA and `featureFlags: { nominalFrequencyOverride: true, rmsDisplay: true }`: **both the Nominal Frequency control and the RMS control are enabled in DEV**; the entrypoint emitted the RMS flag with no environment change.
- **[FACT] Served frontend integrity:** `https://dev.powerwave.oruxa.uk/index.html` is **byte-identical** (line endings normalised) to `frontend/index.html` at `93f8e62` (4,169,261 bytes) and contains the R4/R5 markers; static assets answer 200.
- **[FACT] OpenAPI:** `/openapi.json` contains the 12 documented RMS variant schemas (`WaveformRangeRmsOut`, `CursorValuesRmsOut`, `PeakValueBatchRmsOut`, `AnnotationAnchorRmsOut` and the calculated counterparts), `RmsDisplayErrorOut` and `/rms-display/eligibility`; the waveform operation documents `200` as `anyOf [WaveformRangeOut, WaveformRangeRmsOut]` plus `403`, `422`, `500` and `503` (with its `Retry-After` header).

## 3. Live DEV API smoke (synthetic recording, one throwaway workspace, deleted afterwards)

**[FACT]** 16 of 16 checks passed (curl; the workstation's Zscaler/ADFS path prevents headless browsers and Python TLS to DEV, so **no live browser verification was run by the agent**: the browser behaviour is verified by the 168-test focused and 1,899-test combined local browser runs, and the live UI is the owner's UAT).

| Check | Result |
|---|---|
| Upload a 6-channel synthetic COMTRADE (3 V, 3 I, 50 Hz, 1 kHz, 0.4 s) | 201 |
| Native waveform: 200 and **no** RMS member; explicit `value_representation=native` identical to the default | pass |
| Eligibility endpoint: the 6 Voltage/Current channels eligible | pass |
| RMS waveform: `applied=rms`, effective nominal frequency 50 Hz, origin `recording_metadata`, window metadata; level 7,778.3 = 11,000 / √2 for a steady sine; series differs from the recorded samples | pass |
| **Original sample preservation:** native after an RMS request returns exactly the same values and times | pass |
| Cursor values: RMS differs from native and reports `display_representation=rms` | pass |
| Peak values: RMS peak 7,778.29 = native 11,000.0 / √2 | pass |
| Annotation anchor: native carries no RMS member; RMS reports `rms` (value 7,778.29) | pass |
| Existing ENG/PU waveform request (`unit_mode=per_unit`) still answers | pass |
| Nominal Frequency API (`GET .../nominal-frequency`) available | pass |
| Typed refusal: an invalid representation is 422; an unknown channel with RMS is 404 | pass |
| Throwaway workspace deleted | 204 |

One first run failed one check because the smoke script used the wrong cursor request field names; the script, not the application, was corrected and the **whole** smoke re-run (16 of 16).

**Release protection.** The 403 `rms_display_not_released` refusal is not reachable on DEV (DEV is a released environment by design) and PROD was not touched, so it is verified by the unit tests (the Linux CI backend suite and the 33-case entrypoint matrix that pins the frontend flag to `Settings.rms_display_released`), not live.

## 4. Readiness

- **[FACT] Ready for owner UAT on DEV:** the control is shown; the checklist is [RMS_WAVEFORM_TOGGLE_OWNER_UAT_CHECKLIST_2026-12-02.md](RMS_WAVEFORM_TOGGLE_OWNER_UAT_CHECKLIST_2026-12-02.md) (A–E and UAT-LS-1..9; every row **not yet verified by the owner**). The consolidated Nominal Frequency follow-up UAT ([NF_CONSOLIDATED_FOLLOW_UP_UAT_2026-11-28.md](NF_CONSOLIDATED_FOLLOW_UP_UAT_2026-11-28.md)) runs **after** the RMS UAT; Nominal Frequency stays **PASS WITH CONDITIONS** until then.
- **DEV state caution.** A redeploy (including the automatic one after any merge to `main`) clears ephemeral workspace state (uploads, groups). The owner's UAT recordings should be uploaded after the last deployment, and any further merge to `main` should wait until UAT and the performance run have finished.
- **[FACT] DEV performance verification (not started): requirements.** Follow [RMS_DISPLAY_DEV_INTEGRATION_AND_PERFORMANCE_PLAN_2026-12-02.md](RMS_DISPLAY_DEV_INTEGRATION_AND_PERFORMANCE_PLAN_2026-12-02.md): gentle, one operator, quiet window, the guard rails (stop on three consecutive 503, a `/health` round trip above 2 s, or any report of impact on other applications); all approved resource limits retained; DEV measurements kept distinct from the workstation benchmarks. Needed from the owner: the realistic recordings uploaded to DEV (the longest real record, an irregularly sampled one) or approval for the synthetic lengths; the confirmation of a quiet window; and the **read-only VPS measurements** (backend process RSS and CPU, `free -m`, load average, sampled during the scenarios), which the agent cannot take (no VPS access is requested or used). UI timings are taken in the owner's own browser (devtools Performance/Network) or from an environment that can reach DEV.
- No resource setting was changed.

## 5. Known limitations

- Linux re-check of the R3 admission estimates (128/58/20 bytes per sample) is part of the performance run.
- Cold six-channel latency on realistic lengths is unmeasured on DEV.
- Irregular-sampling RMS slows other requests while it runs (documented; cap 1,000,000 samples retained).
- The narrow-width Annotations drawer obstruction of the right-hand Y buttons is in the WUI backlog.
- Mho circle and PULU-09 browser failures remain unreproduced observations; six baseline browser failures and the NF-2 upload-helper timing failure are accepted.
- The 403 not-released refusal and the live browser UI have not been exercised on DEV by the agent (see section 3).

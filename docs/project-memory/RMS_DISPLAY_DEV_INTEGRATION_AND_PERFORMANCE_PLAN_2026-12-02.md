# RMS Waveform Toggle — Pull Request, DEV deployment and DEV performance verification plan

**Date:** 2026-12-02 (R5). **Status:** **plan only — nothing has been pushed, merged, deployed or measured on DEV.** Every step that pushes, merges, deploys or touches the VPS waits for the owner's authorisation. PROD is not inspected or touched, and RMS is not enabled there.

Labels: **[FACT]** verified, **[PROPOSAL]** for the owner to approve or change, **[OPEN]** needs an owner decision.

---

## 1. The Pull Request (one, history-preserving)

**[FACT] Baseline.** `origin/main` is `f120f9b` (re-fetched 2026-12-02); the R4 lineage's merge base is exactly `f120f9b`, so the lineage sits directly on the latest main. R0 and R1A are already on main; the PR carries R1, R3, R2, R4 and R5.

**[PROPOSAL]**
- Source branch: `feature/rms-display-r5-final-verification` (it contains the whole lineage in order; no rebase, no squash). Target: `main`.
- Merge method: **merge commit** (not squash, not rebase) so each slice's commit and its accepted functional/documentation split stays visible, as for PR #15.
- Title: "RMS Waveform Toggle: R1 eligibility, R3 cache and governor, R2 backend integration, R4 pane control, R5 verification (DEV-only; PROD unreleased)".
- Body: scope per slice with commit SHAs; the owner decisions D1–D3, D5, D7 and the approved resource settings; verification (final regression results from the R5 report); the known qualifications; the statement that the RMS display is **not released in production** (`rms_display_released` is false when the environment is `production` unless `RMS_DISPLAY_PRODUCTION_LIMITS_APPROVED=1`); the owner UAT still outstanding; no infrastructure change.
- Pre-merge checks: CI green on Linux (the R3 admission estimates were verified on Windows only — see section 5); the Pull Request touches no PROD configuration.

**[FACT] Frontend visibility in an unreleased environment (implemented in R5, owner-approved).** The Waveform / RMS control is shown only when `window.POWERWAVE_CONFIG.featureFlags.rmsDisplay === true`. The container entrypoint (`frontend/docker-entrypoint.d/10-powerwave-config.sh`) emits that flag from the **backend's own release rule** (`Settings.rms_display_released`: any environment but `production`, or production with `RMS_DISPLAY_PRODUCTION_LIMITS_APPROVED` an explicit 1/true/yes; the environment name is trimmed and lower-cased exactly as the backend does), and a test pins the two rules to each other over the environment x approval matrix, so there is no second release authority. The default is closed (no flag, no control); the backend still answers an unreleased request with HTTP 403, and a 403 `rms_display_not_released` also hides the control. DEV (`ENVIRONMENT=development`) therefore shows the control with **no environment change**; PROD (unreleased) emits no flag and shows no control. This plan does not inspect, configure or deploy to PROD.

## 2. DEV deployment

**[FACT]** DEV currently runs `main` as of the last merge (`f120f9b`). A merge to main deploys DEV automatically after CI ("Deploy Powerwave (DEV, automatic)"); a branch is deployed manually with "Deploy Powerwave" (`workflow_dispatch`, `target=dev`). The RMS limits are read from the `RMS_DISPLAY_*` environment variables and default to the owner-approved values (section 3); **no environment change is needed**.

**[PROPOSAL] Route.** Either (a) merge the PR and let main deploy DEV (as for PR #15), or (b) first push a UAT branch (`uat/dev-rms-20261202`) and dispatch it to DEV, then merge after UAT (as for PU-MIG). Recommendation: **(a)**, because RMS is gated off in production and DEV is the integration environment; (b) if the owner wants UAT before the merge.

**Pre-deployment** (read-only): confirm CI green; confirm DEV `/health` reports an environment that is not `production` (otherwise RMS is refused with 403 by design and the control is not shown); record DEV `/health` `git_sha` and the last successful DEV deploy run id as the rollback reference.

**Verification after deployment** (read-only, on DEV only): `/health` `git_sha` equals the merged SHA; `/config.js` `buildVersion`; `/openapi.json` contains `WaveformRangeRmsOut`, `RmsDisplayErrorOut` and `/rms-display/eligibility`; `/config.js` contains `featureFlags: { ... rmsDisplay: true ... }` (DEV); a recording opens; Waveform / RMS control appears; one RMS toggle succeeds.

**Rollback.** Re-dispatch the deploy workflow for the previous DEV build. Because `f120f9b` is main's tip before the merge, **[PROPOSAL]** create a branch at `f120f9b` (for example `rollback/dev-pre-rms-f120f9b`) when the owner authorises the push, so the rollback is a plain dispatch of that branch with `target=dev`; the alternative is reverting the merge commit. A redeploy clears ephemeral workspace state (groups, CT/VT, uploads); the owner re-creates the UAT recording.

## 3. Resource settings (unchanged)

**[FACT]** Approved and retained: RMS cache 128 MiB; eligibility cache 4,096 entries; workspace quota 50%; largest cacheable entry 32 MiB; transient budget 256 MiB; 1 compute slot; 8 RMS requests in flight; 2 eligibility in flight; 64-channel batch; irregular cap 1,000,000 samples; queue timeout 15 s; admission estimates 128 / 58 / 20 bytes per sample (configurable initial DEV estimates). RMS ceiling about 384 MiB on a shared 2-vCPU, about 4 GB VPS (R3 report). **No limit is raised by this plan; any change needs measured DEV evidence and the owner's approval.**

## 4. DEV performance verification plan

### 4.1 Rules

- **Controlled and gentle.** One operator, one browser or one script at a time, requests issued as the UI issues them (at most 2 RMS requests in flight). No flooding, no loops that hold the compute slot, no concurrency test above two simultaneous users. The VPS is shared with other applications.
- **Quiet window.** Run when the owner confirms the other applications are idle; pause 60 s between heavy scenarios.
- **Guard rails.** Before each scenario, a `/health` round trip under 500 ms; stop the whole plan on three consecutive 503 responses, a `/health` round trip above 2 s, or any report of impact on another application; the owner can stop at any time.
- **Measured vs benchmark.** Every figure is labelled **DEV measured** or **workstation** (the R2/R3/R4 figures were measured on the development workstation, 2 cores pinned: they are not DEV evidence and are only the comparison column). Network time is reported separately from server time where the harness can separate them (browser `PerformanceResourceTiming`: request start to response start).
- **Data.** Real recordings are the owner's, uploaded by the owner to a DEV workspace (nothing is copied elsewhere). Controlled synthetic recordings (the repository's synthetic COMTRADE builder) supply lengths the real ones do not cover.
- **No infrastructure change, no limit change, no PROD.**

### 4.2 Recordings

| Set | Length at the owner's real sample rate(s) | Samples per channel (target) | Purpose |
|---|---|---|---|
| R-short | a typical fault record (about 1 s) | tens of thousands | everyday case |
| R-medium | about 10 s | 10⁵–5×10⁵ | longer disturbance record |
| R-long | the longest real recording available | up to about 2×10⁶ | near the 32 MiB entry limit (4,194,304 samples) |
| R-over | synthetic, above the entry limit | > 4.2×10⁶ | confirms `rms_too_large` is returned promptly and nothing is cached |
| R-irregular | an irregularly sampled recording (BEN or synthetic) | 10⁵, 5×10⁵, up to 10⁶ | the irregular path (documented to slow other requests while it runs) |

Each with a Voltage pane of 3 and of 6 channels, and a Current pane.

### 4.3 Measurements

| # | Measure | How | Reported |
|---|---|---|---|
| 1 | **Initial RMS toggle** | per recording and pane size: click to loader hidden (UI), and eligibility + waveform request durations; 5 runs, fresh workspace each | p50 / p95, split eligibility / waveform / render |
| 2 | **Repeated toggle** | Waveform → RMS → Waveform → RMS, 5 times | p50 / p95 of the warm toggle; ratio to cold |
| 3 | **Six-channel panes** | R-medium and R-long, 6 channels | cold and warm time; requests issued; maximum in flight; 503 count |
| 4 | **Cursor dragging** | drag A or B across the pane with RMS and with Waveform; cursor-values request duration per step | p50 / p95 per step; dropped/obsolete responses; RMS vs Waveform |
| 5 | **Zooming and panning** | five zoom levels and pans on R-medium/R-long | waveform request duration and time to repaint, RMS vs Waveform |
| 6 | **Cache behaviour** | repeat a toggle on the same record (hit), then load enough distinct records to exceed the 64 MiB workspace quota and toggle the first again (evicted) | latency hit vs miss; hit/miss is **inferred from latency** — the application exposes no cache statistics endpoint (none is added) |
| 7 | **Irregular recording responsiveness** | while an R-irregular RMS computation runs, a second client polls an ordinary native waveform request once per second | native p50 / p95 during vs idle; irregular compute time; compare with the documented 7–25× slowdown |
| 8 | **Backend memory and CPU** | read-only observation on the VPS during measurements 1, 3, 6 and 7, every 5 s: process RSS and CPU of the backend (`ps`/`docker stats --no-stream`), `free -m`, load average; no other application is sampled | peak and settled RSS, CPU %, return to baseline after eviction; also repeats the Linux check of the admission estimates (R3 **[OPEN]**) |
| 9 | **Busy-response frequency** | count of 503 `rms_busy` (and 422/500) over total RMS requests per scenario; plus one two-user case (two tabs toggling six-channel panes together) | rate per scenario; retries needed; panes reverted |

Measurement 8 needs read access to the VPS, which this laptop does not have (it sits behind Zscaler/ADFS, so headless browsers and Python TLS to DEV do not work; `curl` does). **[OPEN]** The owner chooses: they run the read-only commands and send the output, or they authorise a read-only session. UI timings (1–5, 7) are likewise taken in the owner's own browser (devtools Performance and Network) or from an environment that can reach DEV; I do not weaken TLS verification.

### 4.4 Output and decisions

A single table per measurement in the DEV performance report, each cell labelled DEV measured, next to the workstation figure. **[PROPOSAL]** Decision rules, to be confirmed by the owner before the run: a single-user toggle on R-medium completing within a few seconds cold and well under a second warm; zero 503 for a single user; native requests unaffected except on the irregular path; backend RSS returning to baseline after eviction; RMS ceiling staying inside the 384 MiB accounting. **Any limit change (cache size, compute slots, in-flight counts, irregular cap) is proposed only with these measurements and applied only after the owner approves it.**

## 5. Open items carried into the DEV run

- Admission estimates were verified on Windows; repeat on Linux/VPS (measurement 8).
- Irregular computations slow other requests while they run; the 1,000,000-sample cap is retained until measurement 7.
- Cold six-channel latency on realistic lengths is unmeasured on DEV; the scheduler already keeps within the eligibility limit.
- Annotation default placement and release visibility are implemented (R5 report); they are not yet exercised on DEV.

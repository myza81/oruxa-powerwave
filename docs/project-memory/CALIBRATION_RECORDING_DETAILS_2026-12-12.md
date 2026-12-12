# Calibration warning relocation — implementation record (2026-12-12)

**Status: ACCEPTED by the owner (DEC-221 Amendment 32) and INTEGRATED into `feature/table-s8-calculated-channels` (merge `4dafc1f`); NOT published independently, NOT deployed.** The implementation is `4d14d84` on `feature/calibration-recording-details-20261212`; the integrated tree passes the calibration specification (23) on Chromium, Firefox and WebKit (see the S8 record section 9). Authority: [DEC-221 Amendment 29](DECISIONS.md) (owner instruction "Workstream B", 2026-12-12). Investigation record: [CALIBRATION_STATUS_LIFECYCLE_2026-12-12.md](CALIBRATION_STATUS_LIFECYCLE_2026-12-12.md) (preserved unchanged). Labels: **[FACT]** verified in code or by a test; **[DECISION]** owner-approved; **[DELEGATED]** decided under the delegated authority; **[RISK]**; **[UNVERIFIED]**.

## 1. Baseline and isolation [FACT]

Branch `feature/calibration-recording-details-20261212`, worktree `oruxa-powerwave-calibration-ui` (a sibling of the main checkout), based on the published S7 UAT tip `09e19671837ff0f0e4b2c4e7b681e2f9377bb7b6` (the accepted sanitised candidate `3ef2932` plus the tests-and-documentation commit). `backend/app` tree **`862b0c010d63f185ba88b83acd4044db009972a0` — byte-identical to the S7 candidate**: the backend was not touched. The S7 publication worktree and the S8 implementation worktree were not modified for this workstream.

## 2. The standing principle [DECISION]

*Permanent recording limitations belong in Recording Details. Actionable warnings belong where the user can resolve them. Engineering validity warnings belong alongside the affected analysis results. Warnings must have a clear engineering purpose, lifecycle and presentation scope. Acknowledgement must never be treated as engineering verification.* (Also recorded in DEC-221 Amendment 29.)

## 3. What was implemented (frontend only) [FACT]

**The classification** (`wwRecordingCalibrationSummary(sourceId)` in `frontend/index.html`) is *derived, never stored*, from `calibration_status` of **every analogue channel of the recording** in the `/channels` answer the sidebars already hold (`ww.sourceChannelsData`) — never from the displayed or active subset. Kinds: `none` (no analogue channel: **no row**, so no physical-calibration assessment is implied), `loading`, `unavailable`, `absent` (no channel carries a status), `verified` (every analogue channel explicitly `verified`), `unverified` (every channel), `invalid` (any channel; takes precedence), `mixed` (anything else, **including a status value this code does not know — never promoted to Verified**).

**The Recording Info row** ("Calibration", after "Channels" in the metadata card) uses the approved wording exactly:

| Condition | Status | Tooltip | Colour |
|---|---|---|---|
| all analogue unverified | Unverified | Instrument calibration not verified. Absolute measurement accuracy is unconfirmed. | amber |
| no calibration metadata | Not assessed | Calibration information is not available. | muted |
| all analogue verified | Verified | Instrument calibration has been verified. | neutral text |
| mixed | Mixed status | Calibration status varies between analogue channels. | amber |
| any invalid | Invalid | One or more channels have invalid instrument calibration. | red |
| inventory not cached yet **[DELEGATED]** | Checking… | Calibration information is being loaded. | muted |
| inventory fetch failed **[DELEGATED]** | Unavailable | Calibration information could not be loaded. | muted |

The status is the shared info-tip trigger (`ww-info-tip-trigger`: hover and keyboard focus, the one body-level portal, empty `title` so no native tooltip is added: UAT-004 behaviour). Dark-theme tones are lighter (`#e0a030`, `#ef7a6c`) so the small text stays readable; the channel icons keep their existing palette.

**The limitation line** (homogeneous *unverified* only): "Applies to all analogue channels. Calculated results are exploratory. PU, phasor and compliance assessments are restricted." **Checked against the gates [FACT]:** the backend evaluator (`evaluate_calibration_eligibility`) keys PU, phasor, compliance and the exploratory calculated-channel provenance on the channel status `unverified`, not on the BEN5K reason code, so the sentence states exactly what those gates already do for a recording whose analogue channels are all `unverified`. It is **not** shown for mixed, invalid, absent or verified recordings (no BEN5K-specific restriction is applied to another condition). RMS display stays eligible with its own qualifier and is not mentioned.

**Loading is never "Not assessed".** The row is drawn from the recording summary the page already holds; the channel inventory arrives separately. Until it is cached the row says "Checking…" and is swapped in place (`wwRdCalibrationRefresh`, no request, no other redraw) when the inventory arrives or fails (`wwSourceChannelsFailed`, only for the current workspace and epoch). **No new request, field or endpoint** is made to render the row (tested: zero `/channels` requests).

**The channel marker** (`wwSourceCalibrationBadgeHtml(channel, sourceId)`) is suppressed **only when the recording classification is `unverified`**: Table sidebar, Waveform sidebar, Waveform legend strip and legend popover (all four go through this one function). It is kept on every channel of a **mixed** recording that is unverified, on **every invalid channel** (red), and wherever the classification is not established (unknown source, inventory not cached). A callers' redraw (rename, colour) keeps the suppression because the decision is made in the one badge builder from the recording inventory, not from what is visible.

## 4. What was not changed [FACT]

`backend/` is untouched. No calibration metadata, status assignment, numerical conversion, CT/VT scaling, measurement-reference validation, PU / phasor / compliance eligibility, RMS qualification, calculated-channel provenance or result-specific exploratory / invalid warning was modified; operation-level messages ("calibration unavailable", the phasor and compliance labels, the exploratory badge and the cursor mark) stay exactly where they were. No manual verification and no dismiss-warning function exists or was added.

## 5. Evidence [FACT; targeted validation only, DEC-221 Amendment 16]

* `calibration-recording-details.spec.js` (23 tests; **red against the S7 baseline, green now**): the five approved cases (text, tooltip, colour, limitation line, hover and keyboard focus, no overflow, row position), homogeneous unverified removing the marker from the Table sidebar, the Waveform sidebar, the legend strip and the legend popover (and surviving a rename and colour redraw), mixed keeping the unverified marker (and the active subset never hiding it), invalid keeping a red marker on every invalid channel, absent and verified showing none, the classification of every case at function level (unknown statuses, empty inventory, unknown recording), loading → final state, a failed fetch → Unavailable, no request to render the row, no row for a recording without analogue channels, removal of the recording, light and dark themes.
* Existing specifications that guard the same surfaces, unchanged and green: `s6-calibration-icon` (icon, tooltips, inertness, UAT-004 single tooltip, legend), `waveform-pane-modern`, `stage3b3-source-badge` (real BEN5K upload: the backend still reports `unverified` and the badge function is unchanged for a bare channel), `ui_rec_001_recording_info` (its label list gains "Calibration"), the Calibration-row label list of `nf2_recording_details_nominal_frequency` (see §7).
* Results: Chromium, Firefox and WebKit on the focused set; see the completion report for the exact counts.
* Synthetic screenshots of the five approved cases and the dark theme were captured by the specification (`CALIB_SHOTS_DIR`); they are evidence kept locally and are **not** committed (binary files; DEC-222).

## 6. Synthetic fixtures [FACT]

The backend produces only two states (BEN5K legacy: every analogue channel `unverified`; every other format: no status). **Verified, mixed and invalid are synthetic**: the `/channels` response of a synthetic COMTRADE recording is rewritten in the browser. They do **not** represent any calibration-verification transition: no such transition exists (see the investigation record) and none is implemented.

## 7. Residual limitations and risks [RISK / UNVERIFIED]

* **[UNVERIFIED]** `nf2_recording_details_nominal_frequency.spec.js` (the control-on suite) cannot upload its fixture in this environment even on the S7 baseline (the upload dialog never closes; reproduced without this change), so the adapted label assertion in its regression test is **not exercised**; the same row is exercised by `ui_rec_001_recording_info` on three engines. The first test of that file (control off) passes.
* **[RISK]** A user who relied on the per-channel icon of a homogeneous BEN5K recording now finds the limitation in Recording Details only. Mitigations kept: operation-level blockers and exploratory labels are unchanged; the row is in the metadata card every recording shows.
* **[RISK]** The loading state depends on the Waveform workspace's channel cache. A recording the Recordings page shows before its inventory is cached shows "Checking…" briefly.
* Real headed browsers, a screen reader and the corporate-network DEV environment were not used.

## 8. Integration

Frontend only, one file (`frontend/index.html`) plus tests. It will overlap with the S8 work in the same file (the shared sidebar renderer, the signal catalogue subscriber) and must be reconciled by merge after the owner's review; nothing here is published.

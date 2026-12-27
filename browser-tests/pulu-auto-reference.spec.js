// PULU Auto-Reference Browser Regression Tests
//
// Covers the PULU Auto-Reference Root-Cause Correction (Fixes 1–5) and the
// DEC-050 post-fetch regrouping fix for the auto-import PU-at-add-time defect:
//
//   PULU-01  275 kV PULU-style channel names (KPDN1 VR/VY/VB) auto-resolve
//            with primary=275.0 kV, secondary=0.110 kV, PS=P. Verifies that
//            after Fix 1 (WRP→neutral) Convention A is selected unambiguously
//            and the per-unit-resolution endpoint reports base_authority=
//            auto_resolved, measurement_side=primary, base_reference_side=
//            primary, reference_compatibility=compatible, status=configured,
//            and effective_base_amount ≈ 275/√3 kV.
//
//   PULU-02  SGT1 HV/LV channel names form SEPARATE Measurement Groups after
//            Fix 2 (geometry) and Fix 3 (identity). Verifies that
//            SGT1 VR_HV/VY_HV/VB_HV and SGT1 VR_LV/VY_LV/VB_LV land in
//            distinct groups so each side can be configured independently.
//
//   PULU-03  MINIMUM-VOLTAGE GATE: A needs_review Voltage group whose
//            primary_ratio is below the 2 kV floor (synthetic primary=1.0 kV)
//            shows NO false "Unverified reference" badge (Fix 5 writes
//            base_reference_side=primary; authority gate blocks PU giving
//            status=base_required; frontend never fires the warning for
//            base_required channels).
//
//   PULU-04  Manual 132 kV configuration of the minimum-gate needs_review
//            group (synthetic primary=1.0 kV) sets base_authority=manual and
//            resolves the channel to configured/compatible.
//
//   PULU-05  GENUINE HYPOTHESIS AMBIGUITY: Real SGT1 LV metadata
//            (primary=132.0 kV, secondary=0.110 kV, PS=P) hits needs_review
//            because both Convention A (IEC 132 kV) and Convention B
//            (132×√3=228.6 kV ≈ 230 kV ANSI, within 2% tolerance) pass the
//            standard-nominal test. Distinct from PULU-03 (minimum-voltage
//            gate): here the primary exceeds the 2 kV floor but the hypothesis
//            remains ambiguous. Verifies pu_status=base_required,
//            nominal_voltage_ll_kv=null, base_reference_side=primary (Fix 5),
//            and no false "Unverified reference" badge.
//
//   PULU-06  Manual 132 kV confirmation of the genuine-ambiguity LV group
//            (real primary=132.0 kV) sets base_authority=manual and resolves
//            to configured/compatible with effective_base_amount ≈ 132/√3
//            (≈ 76.21 kV).
//
//   PULU-07  Panel regrouping after UI-based MG save (Section C UAT regression).
//            Clean ENG→PU flow; LV joins :pu panel without requiring a manual
//            ENG/PU toggle after save.
//
//   PULU-08  Post-fetch regrouping when PU mode is already active at add time
//            (DEC-050 regression: original auto-import failure scenario).
//            Navigates to Waveform without switching away from PU first; adds
//            HV+LV; verifies the DEC-050 fix creates separate :pu and
//            :base_required panels without an ENG/PU toggle workaround.
//
//   PULU-09  Deterministic concurrency test (DEC-050 fix robustness).
//            Uses page.route to hold LV's waveform response so HV's
//            wwAddSelectedChannels always finishes first. Verifies that
//            concurrent add batches converge to correct panels, retain trace
//            data, produce no duplicates, and cause no Plotly lifecycle
//            exceptions. Also covers mode-switch compatibility: ENG switch
//            after Phase 1 must leave no stale :pu/:base_required panels.
//
// At least one test here (PULU-01) is a real end-to-end browser test: an
// actual COMTRADE CFG/DAT is uploaded through the Recordings UI with the
// precise primary (275.0 kV) and secondary (0.110 kV) metadata fields that
// caused the original PULU "Unverified reference" false alarm, and the full
// per-unit resolution pipeline is exercised from ingest through the API to
// the waveform display layer.

const { test, expect } = require("./support/test");
const { syntheticComtrade } = require("./support/synthetic_comtrade");
const { BACKEND, workspaceId, sourceIdFor } = require("./support/event_reconstruction_helpers");
const { openRdVoltageEditor } = require("./support/recording_details_pu_helpers");

// ---------------------------------------------------------------------------
// Constants
// ---------------------------------------------------------------------------

const NOMINAL_KV  = 275;
const LG_BASE_KV  = NOMINAL_KV / Math.sqrt(3);    // ≈ 158.77 kV (the PU denominator)

// IEC/EN PULU-style: primary_ratio = L-L nominal stated directly (Convention A)
const PRIMARY_KV  = "275.0000";                    // used in CFG text
const SECONDARY_KV = "0.1100";                     // 110 V secondary → 0.110 kV in CFG

// Real SGT1 LV metadata (PULU-05/PULU-06): primary=132 kV, secondary=0.110 kV
// 132 kV is genuinely ambiguous: Convention A=132 kV (IEC) passes SNM; Convention B=
// 132×√3=228.6 kV (within 2% of ANSI 230 kV) also passes SNM → hypothesis ambiguous
// → needs_review (NOT the minimum-voltage gate which only fires for primary < 2 kV).
const LV_PRIMARY_KV  = "132.0000";
const LV_NOMINAL_KV  = 132;
const LV_LG_BASE_KV  = LV_NOMINAL_KV / Math.sqrt(3); // ≈ 76.21 kV (the L-G PU denominator)

// Tolerance for effective_base_amount ≈ 275/√3 kV (floating-point round-trip)
const LG_TOLERANCE = 0.01;                         // kV

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

async function json(response, status = 200) {
  expect(response.status(), await response.text()).toBe(status);
  return response.json();
}

function row(page, id, name) {
  return page.locator(
    `tr.channel-row--toggle[data-source-id="${id}"][data-channel-name="${name}"]`
  );
}

// Build a PULU-like COMTRADE fixture:
//
//   KPDN1 VR/VY/VB   : primary=275 kV, secondary=0.110 kV, PS=P  (auto-resolves)
//   SGT1 VR_HV/...   : primary=275 kV, secondary=0.110 kV, PS=P  (auto-resolves)
//   SGT1 VR_LV/...   : primary=1.0 kV (default — below 2 kV gate), PS=P (needs_review)
//
// The cfgPostProcess callback injects the real primary/secondary metadata for
// KPDN1 and SGT1 HV channels; LV channels keep the synthetic default of 1.0,1.0
// which causes the auto-base service to return needs_review.
function makePuluChannels() {
  const LG_AMP = LG_BASE_KV;  // amplitude ~ L-G nominal so PU ≈ 1.0 pu
  return [
    { name: "KPDN1 VR", phase: "A", unit: "kV", amplitude: LG_AMP, frequencyHz: 50 },
    { name: "KPDN1 VY", phase: "B", unit: "kV", amplitude: LG_AMP, frequencyHz: 50 },
    { name: "KPDN1 VB", phase: "C", unit: "kV", amplitude: LG_AMP, frequencyHz: 50 },
    { name: "SGT1 VR_HV", phase: "A", unit: "kV", amplitude: LG_AMP, frequencyHz: 50 },
    { name: "SGT1 VY_HV", phase: "B", unit: "kV", amplitude: LG_AMP, frequencyHz: 50 },
    { name: "SGT1 VB_HV", phase: "C", unit: "kV", amplitude: LG_AMP, frequencyHz: 50 },
    { name: "SGT1 VR_LV", phase: "A", unit: "kV", amplitude: LG_AMP, frequencyHz: 50 },
    { name: "SGT1 VY_LV", phase: "B", unit: "kV", amplitude: LG_AMP, frequencyHz: 50 },
    { name: "SGT1 VB_LV", phase: "C", unit: "kV", amplitude: LG_AMP, frequencyHz: 50 },
  ];
}

// Apply primary/secondary metadata to the CFG text.
// KPDN1 and SGT1 HV channels: primary=275.0 kV, secondary=0.110 kV.
// SGT1 LV channels: keep synthetic default (1.0,1.0) → needs_review (minimum-voltage gate).
// Used by PULU-01 through PULU-04.
function puluCfgPostProcess(cfgText) {
  return cfgText
    .split(/\r\n|\n/)
    .map((line) => {
      // LV channels: keep default (needs_review — primary below 2 kV gate)
      if (/,SGT1 V[RYB]_LV,/.test(line)) return line;
      // KPDN1 and SGT1 HV channels: inject real IEC/EN primary/secondary
      if (/,KPDN1 V[RYB],/.test(line) || /,SGT1 V[RYB]_HV,/.test(line)) {
        return line.replace(",1.0,1.0,P", `,${PRIMARY_KV},${SECONDARY_KV},P`);
      }
      return line;
    })
    .join("\r\n");
}

// Real SGT1 LV metadata variant (PULU-05/PULU-06).
// SGT1 LV channels: primary=132.0 kV, secondary=0.110 kV, PS=P — real PULU LV metadata.
// This triggers genuine hypothesis ambiguity (not the minimum-voltage gate):
// Convention A=132 kV (IEC) and Convention B=228.6 kV (≈ANSI 230 kV) both match SNM.
function puluRealLvCfgPostProcess(cfgText) {
  return cfgText
    .split(/\r\n|\n/)
    .map((line) => {
      if (/,SGT1 V[RYB]_LV,/.test(line)) {
        return line.replace(",1.0,1.0,P", `,${LV_PRIMARY_KV},${SECONDARY_KV},P`);
      }
      if (/,KPDN1 V[RYB],/.test(line) || /,SGT1 V[RYB]_HV,/.test(line)) {
        return line.replace(",1.0,1.0,P", `,${PRIMARY_KV},${SECONDARY_KV},P`);
      }
      return line;
    })
    .join("\r\n");
}

// Upload the PULU-like COMTRADE through the Recordings UI and return
// {ws, sid, base, groupsUrl} for further API calls.
// Uses puluCfgPostProcess: LV channels get synthetic primary=1.0 kV (minimum-voltage gate).
async function uploadPulu(page, station = "PULU_SGT1") {
  await page.goto("/index.html");
  const data = syntheticComtrade({
    station,
    startClock: "10:00:00.000000",
    rateHz: 1000,
    durationS: 0.1,
    channels: makePuluChannels(),
  });
  const cfg = Buffer.from(
    puluCfgPostProcess(data.cfg.toString("latin1")),
    "latin1",
  );
  await page.locator("#wwRdUploadBtn").first().click();
  await expect(page.locator("#uploadModalOverlay")).toBeVisible();
  await page.locator("#uploadModalFile_0").setInputFiles({
    name: `${station}.cfg`,
    mimeType: "application/octet-stream",
    buffer: cfg,
  });
  await page.locator("#uploadModalFile_1").setInputFiles({
    name: `${station}.dat`,
    mimeType: "application/octet-stream",
    buffer: data.dat,
  });
  await page.locator("#uploadModalSubmitBtn").click();
  await expect(page.locator("#uploadModalOverlay")).toBeHidden();

  const ws = await workspaceId(page);
  const sid = await sourceIdFor(page, station);
  const base = `${BACKEND}/api/v1/workspaces/${ws}`;
  const groupsUrl = `${base}/sources/${sid}/measurement-groups`;
  return { ws, sid, base, groupsUrl };
}

// Upload the PULU-like COMTRADE using real LV metadata (primary=132.0 kV).
// Uses puluRealLvCfgPostProcess: LV channels get primary=132 kV, secondary=0.110 kV, PS=P.
async function uploadPuluRealLv(page, station = "PULU_RLV") {
  await page.goto("/index.html");
  const data = syntheticComtrade({
    station,
    startClock: "10:00:00.000000",
    rateHz: 1000,
    durationS: 0.1,
    channels: makePuluChannels(),
  });
  const cfg = Buffer.from(
    puluRealLvCfgPostProcess(data.cfg.toString("latin1")),
    "latin1",
  );
  await page.locator("#wwRdUploadBtn").first().click();
  await expect(page.locator("#uploadModalOverlay")).toBeVisible();
  await page.locator("#uploadModalFile_0").setInputFiles({
    name: `${station}.cfg`,
    mimeType: "application/octet-stream",
    buffer: cfg,
  });
  await page.locator("#uploadModalFile_1").setInputFiles({
    name: `${station}.dat`,
    mimeType: "application/octet-stream",
    buffer: data.dat,
  });
  await page.locator("#uploadModalSubmitBtn").click();
  await expect(page.locator("#uploadModalOverlay")).toBeHidden();

  const ws = await workspaceId(page);
  const sid = await sourceIdFor(page, station);
  const base = `${BACKEND}/api/v1/workspaces/${ws}`;
  const groupsUrl = `${base}/sources/${sid}/measurement-groups`;
  return { ws, sid, base, groupsUrl };
}

// Find a measurement group whose channel_refs contain the given channel_name.
function findGroupForChannel(groups, channelName) {
  return groups.find((g) =>
    g.channel_refs.some((r) => r.channel_name === channelName)
  );
}

// Get waveform display state for one channel from the in-page ww map.
function displayedChannel(page, id, name) {
  return page.evaluate(({ id, name }) => {
    const entry = ww.displayed.get(wwChannelKey(id, name));
    if (!entry) return null;
    const { channel } = entry;
    return {
      status: channel.perUnitStatus,
      compatibility: channel.perUnitReferenceCompatibility,
      unit: channel.unit,
    };
  }, { id, name });
}

// ---------------------------------------------------------------------------
// PULU-01: 275 kV PULU-style channels auto-resolve end-to-end
// ---------------------------------------------------------------------------

test("PULU-01: 275 kV channels (primary=275.0, secondary=0.110, PS=P) auto-resolve with correct PU metadata", async ({ page }, info) => {
  const { sid, base, groupsUrl } = await uploadPulu(page, "PULU_01");

  const groups = await json(await page.request.get(groupsUrl));

  // Locate the KPDN1 group (must exist — channels form their own context)
  const kpdnGroup = findGroupForChannel(groups, "KPDN1 VR");
  expect(kpdnGroup, "KPDN1 group missing").not.toBeNull();
  expect(kpdnGroup.kind).toBe("voltage");
  // base_authority is internal and not in VoltageGroupConfigOut; verify via pu_status and
  // nominal_voltage_ll_kv — if the auto-base ran and selected Convention A, nominal=275 and
  // pu_status="configured" (auto_resolved → STATUS_CONFIGURED via voltage_group_config).
  expect(kpdnGroup.pu_status).toBe("configured");
  expect(kpdnGroup.voltage_config.nominal_voltage_ll_kv).toBeCloseTo(NOMINAL_KV, 3);
  expect(kpdnGroup.voltage_config.base_reference_side).toBe("primary");

  // Per-unit resolution API: KPDN1 VR channel
  const resolution = await json(
    await page.request.get(`${base}/sources/${sid}/per-unit-resolution?channel_name=KPDN1 VR`)
  );
  expect(resolution.status).toBe("configured");
  expect(resolution.reference_compatibility).toBe("compatible");
  expect(resolution.measurement_side).toBe("primary");
  expect(resolution.base_reference_side).toBe("primary");
  expect(resolution.effective_base_amount).toBeCloseTo(LG_BASE_KV, 1);

  // Waveform display: open KPDN1 VR in PU mode — no badge
  await page.locator("#mainNavWaveformBtn").click();
  const details = page.locator(`#channelGroups details.source-recording[data-source-id="${sid}"]`);
  if (!(await details.evaluate((el) => el.open))) {
    await details.locator(":scope > summary").click();
  }
  await row(page, sid, "KPDN1 VR").click();
  await page.locator("#wwUnitPerUnitBtn").click();

  // Channel must be configured (pu), compatible (no badge)
  await expect.poll(() => displayedChannel(page, sid, "KPDN1 VR"), { timeout: 10000 })
    .toMatchObject({ status: "configured", unit: "pu", compatibility: "compatible" });
  await expect(row(page, sid, "KPDN1 VR").locator(".ww-pu-reference-status")).toHaveCount(0);

  await page.screenshot({ path: info.outputPath("pulu-01-kpdn1-pu.png") });
});

// ---------------------------------------------------------------------------
// PULU-02: SGT1 HV and LV channels form separate Measurement Groups
// ---------------------------------------------------------------------------

test("PULU-02: SGT1 _HV and _LV channels form separate Measurement Groups after identity fix", async ({ page }) => {
  const { groupsUrl } = await uploadPulu(page, "PULU_02");

  const groups = await json(await page.request.get(groupsUrl));

  const hvGroup = findGroupForChannel(groups, "SGT1 VR_HV");
  const lvGroup = findGroupForChannel(groups, "SGT1 VR_LV");

  // Both groups must exist and be distinct
  expect(hvGroup, "SGT1 HV group missing").not.toBeNull();
  expect(lvGroup, "SGT1 LV group missing").not.toBeNull();
  expect(hvGroup.id, "HV and LV must be separate groups").not.toBe(lvGroup.id);

  // HV group: auto-resolved at 275 kV (same as KPDN1)
  expect(hvGroup.kind).toBe("voltage");
  expect(hvGroup.pu_status).toBe("configured");
  expect(hvGroup.voltage_config.nominal_voltage_ll_kv).toBeCloseTo(NOMINAL_KV, 3);
  expect(hvGroup.voltage_config.base_reference_side).toBe("primary");

  // HV channels must all be in the HV group, none in the LV group
  const hvNames = hvGroup.channel_refs.map((r) => r.channel_name);
  const lvNames = lvGroup.channel_refs.map((r) => r.channel_name);
  for (const ch of ["SGT1 VR_HV", "SGT1 VY_HV", "SGT1 VB_HV"]) {
    expect(hvNames, `${ch} must be in HV group`).toContain(ch);
    expect(lvNames, `${ch} must NOT be in LV group`).not.toContain(ch);
  }
  for (const ch of ["SGT1 VR_LV", "SGT1 VY_LV", "SGT1 VB_LV"]) {
    expect(lvNames, `${ch} must be in LV group`).toContain(ch);
    expect(hvNames, `${ch} must NOT be in HV group`).not.toContain(ch);
  }
});

// ---------------------------------------------------------------------------
// PULU-03: needs_review group shows no false "Unverified reference" badge
// ---------------------------------------------------------------------------

test("PULU-03: needs_review LV group (below 2 kV gate) shows no Unverified reference badge", async ({ page }, info) => {
  const { sid, base, groupsUrl } = await uploadPulu(page, "PULU_03");

  const groups = await json(await page.request.get(groupsUrl));
  const lvGroup = findGroupForChannel(groups, "SGT1 VR_LV");
  expect(lvGroup, "SGT1 LV group missing").not.toBeNull();

  // LV group must be in needs_review state (primary_ratio=1.0 kV < 2 kV gate):
  // base_authority is internal; verify via pu_status="base_required" (authority gate fires)
  // and nominal_voltage_ll_kv=null (insufficient evidence → not set).
  expect(lvGroup.pu_status).toBe("base_required");
  expect(lvGroup.voltage_config.nominal_voltage_ll_kv).toBeNull();
  // Fix 5: base_reference_side must still be written as "primary" (PS=P declared → side unambiguous)
  expect(lvGroup.voltage_config.base_reference_side).toBe("primary");

  // Per-unit-resolution for a needs_review channel: status=base_required (authority gate blocks)
  const resolution = await json(
    await page.request.get(`${base}/sources/${sid}/per-unit-resolution?channel_name=SGT1 VR_LV`)
  );
  expect(resolution.status).toBe("base_required");

  // Waveform display: open SGT1 VR_LV in PU mode — stays ENG, NO badge
  await page.locator("#mainNavWaveformBtn").click();
  const details = page.locator(`#channelGroups details.source-recording[data-source-id="${sid}"]`);
  if (!(await details.evaluate((el) => el.open))) {
    await details.locator(":scope > summary").click();
  }
  await row(page, sid, "SGT1 VR_LV").click();
  await page.locator("#wwUnitPerUnitBtn").click();

  // status=base_required: channel stays in kV (ENG), NOT "pu"
  await expect.poll(() => displayedChannel(page, sid, "SGT1 VR_LV"), { timeout: 10000 })
    .toMatchObject({ status: "base_required", unit: "kV" });

  // No badge of any kind — especially not "Unverified reference"
  await expect(row(page, sid, "SGT1 VR_LV").locator(".ww-pu-reference-status")).toHaveCount(0);

  await page.screenshot({ path: info.outputPath("pulu-03-no-badge.png") });
});

// ---------------------------------------------------------------------------
// PULU-04: Manual 132 kV confirmation of a needs_review LV group
// ---------------------------------------------------------------------------

test("PULU-04: manual 132 kV confirmation of needs_review LV group sets base_authority=manual and resolves to configured", async ({ page }) => {
  const { sid, base, groupsUrl } = await uploadPulu(page, "PULU_04");

  const groups = await json(await page.request.get(groupsUrl));
  const lvGroup = findGroupForChannel(groups, "SGT1 VR_LV");
  expect(lvGroup, "SGT1 LV group missing").not.toBeNull();
  // LV group must be base_required (primary=1.0 kV < 2 kV gate → needs_review → authority gate → base_required)
  expect(lvGroup.pu_status).toBe("base_required");

  // Manual confirmation workflow (canonical: engineer reviews and saves):
  //   Step 1 — promote group status to "confirmed" (required by the status gate in
  //             resolve_voltage_base_for_group: status must be in AUTHORITATIVE_GROUP_STATUSES).
  //             Auto-imported groups start as "suggested"; the PATCH here represents the
  //             engineer clicking "Confirm" in the UI.
  await json(await page.request.patch(`${groupsUrl}/${lvGroup.id}`, {
    data: { status: "confirmed" },
  }));
  //   Step 2 — set nominal_voltage_ll_kv=132 kV (the LV system nominal).
  //             base_authority is NOT a request parameter — it is derived internally
  //             (accepted nominal_voltage_ll_kv → base_authority="manual").
  await json(await page.request.put(`${groupsUrl}/${lvGroup.id}/voltage-config`, {
    data: {
      nominal_voltage_ll_kv: 132,
      reference_mode: "auto",
      base_reference_side: "primary",
    },
  }));

  // After manual confirmation: pu_status should be "configured" and nominal=132
  // (base_authority="manual" is internal; it lifts the authority gate which yields configured)
  const updated = await json(await page.request.get(groupsUrl));
  const updatedLv = findGroupForChannel(updated, "SGT1 VR_LV");
  expect(updatedLv.pu_status).toBe("configured");
  expect(updatedLv.voltage_config.nominal_voltage_ll_kv).toBeCloseTo(132, 3);
  expect(updatedLv.voltage_config.base_reference_side).toBe("primary");

  // Per-unit-resolution must now return configured/compatible
  const resolution = await json(
    await page.request.get(`${base}/sources/${sid}/per-unit-resolution?channel_name=SGT1 VR_LV`)
  );
  expect(resolution.status).toBe("configured");
  expect(resolution.reference_compatibility).toBe("compatible");

  // Waveform display: open SGT1 VR_LV in PU mode — now configured, no badge
  await page.locator("#mainNavWaveformBtn").click();
  const details = page.locator(`#channelGroups details.source-recording[data-source-id="${sid}"]`);
  if (!(await details.evaluate((el) => el.open))) {
    await details.locator(":scope > summary").click();
  }
  await row(page, sid, "SGT1 VR_LV").click();
  await page.locator("#wwUnitPerUnitBtn").click();
  await page.evaluate(() => wwRefreshWaveformDisplayBasis());

  await expect.poll(() => displayedChannel(page, sid, "SGT1 VR_LV"), { timeout: 10000 })
    .toMatchObject({ status: "configured", unit: "pu", compatibility: "compatible" });
  await expect(row(page, sid, "SGT1 VR_LV").locator(".ww-pu-reference-status")).toHaveCount(0);
});

// ---------------------------------------------------------------------------
// PULU-05: Real SGT1 LV metadata — genuine hypothesis ambiguity → needs_review
// ---------------------------------------------------------------------------
//
// Distinct from PULU-03 (which uses synthetic primary=1.0 kV to trigger the
// minimum-voltage gate). Here the SGT1 LV channels carry the REAL PULU file
// metadata: primary=132.0 kV, secondary=0.110 kV, PS=P. The primary (132 kV)
// exceeds the 2 kV floor, so the auto-base service runs the full hypothesis
// evaluation. It finds genuine ambiguity:
//   Convention A: 132 kV (IEC standard) → SNM: support
//   Convention B: 132×√3 ≈ 228.6 kV (within 2% of ANSI 230 kV) → SNM: support
// Both conventions pass the standard-nominal test → selected=ambiguous →
// base_authority=needs_review → authority gate → pu_status=base_required.
// Fix 5: base_reference_side="primary" is still written (PS=P declared; side unambiguous).
// No false "Unverified reference" badge (frontend only warns for status=configured).

test("PULU-05: real SGT1 LV (primary=132.0, secondary=0.110, PS=P) — genuinely ambiguous hypothesis → needs_review, no false badge", async ({ page }, info) => {
  const { sid, base, groupsUrl } = await uploadPuluRealLv(page, "PULU_05");

  const groups = await json(await page.request.get(groupsUrl));
  const lvGroup = findGroupForChannel(groups, "SGT1 VR_LV");
  expect(lvGroup, "SGT1 LV group missing").not.toBeNull();

  // Genuine hypothesis ambiguity (NOT minimum-voltage gate):
  // pu_status=base_required (authority gate fires because base_authority=needs_review)
  expect(lvGroup.pu_status).toBe("base_required");
  // nominal_voltage_ll_kv=null — ambiguous hypothesis → no nominal written
  expect(lvGroup.voltage_config.nominal_voltage_ll_kv).toBeNull();
  // Fix 5: side is unambiguous (PS=P) → base_reference_side must still be "primary"
  expect(lvGroup.voltage_config.base_reference_side).toBe("primary");

  // Per-unit-resolution: authority gate blocks → status=base_required
  const resolution = await json(
    await page.request.get(`${base}/sources/${sid}/per-unit-resolution?channel_name=SGT1 VR_LV`)
  );
  expect(resolution.status).toBe("base_required");

  // Waveform display: SGT1 VR_LV stays in kV (ENG) — no PU denominator, NO badge
  await page.locator("#mainNavWaveformBtn").click();
  const details = page.locator(`#channelGroups details.source-recording[data-source-id="${sid}"]`);
  if (!(await details.evaluate((el) => el.open))) {
    await details.locator(":scope > summary").click();
  }
  await row(page, sid, "SGT1 VR_LV").click();
  await page.locator("#wwUnitPerUnitBtn").click();

  await expect.poll(() => displayedChannel(page, sid, "SGT1 VR_LV"), { timeout: 10000 })
    .toMatchObject({ status: "base_required", unit: "kV" });
  await expect(row(page, sid, "SGT1 VR_LV").locator(".ww-pu-reference-status")).toHaveCount(0);

  await page.screenshot({ path: info.outputPath("pulu-05-real-lv-no-badge.png") });
});

// ---------------------------------------------------------------------------
// PULU-06: Manual 132 kV confirmation of real SGT1 LV (genuine ambiguity path)
// ---------------------------------------------------------------------------
//
// Starts from the genuine-ambiguity needs_review state (PULU-05 scenario).
// The engineer manually confirms 132 kV as the LV system nominal:
//   Step 1 — PATCH group status to "confirmed" (required by status gate)
//   Step 2 — PUT voltage-config with nominal_voltage_ll_kv=132 kV
// After confirmation the group must resolve to configured/compatible with
// effective_base_amount ≈ 132/√3 ≈ 76.21 kV (the L-G denominator).

test("PULU-06: manual 132 kV confirmation of real SGT1 LV (genuine ambiguity) resolves to configured (L-G denominator ≈ 76.21 kV)", async ({ page }) => {
  const { sid, base, groupsUrl } = await uploadPuluRealLv(page, "PULU_06");

  const groups = await json(await page.request.get(groupsUrl));
  const lvGroup = findGroupForChannel(groups, "SGT1 VR_LV");
  expect(lvGroup, "SGT1 LV group missing").not.toBeNull();
  // Confirm we start from the genuine-ambiguity needs_review state
  expect(lvGroup.pu_status).toBe("base_required");
  expect(lvGroup.voltage_config.nominal_voltage_ll_kv).toBeNull();
  expect(lvGroup.voltage_config.base_reference_side).toBe("primary");

  // Manual confirmation workflow (same canonical steps as PULU-04):
  //   Step 1 — promote group status to "confirmed" (status gate requirement)
  await json(await page.request.patch(`${groupsUrl}/${lvGroup.id}`, {
    data: { status: "confirmed" },
  }));
  //   Step 2 — set nominal_voltage_ll_kv=132 kV
  await json(await page.request.put(`${groupsUrl}/${lvGroup.id}/voltage-config`, {
    data: {
      nominal_voltage_ll_kv: 132,
      reference_mode: "auto",
      base_reference_side: "primary",
    },
  }));

  // After manual confirmation: pu_status=configured, nominal=132 kV
  const updated = await json(await page.request.get(groupsUrl));
  const updatedLv = findGroupForChannel(updated, "SGT1 VR_LV");
  expect(updatedLv.pu_status).toBe("configured");
  expect(updatedLv.voltage_config.nominal_voltage_ll_kv).toBeCloseTo(LV_NOMINAL_KV, 3);
  expect(updatedLv.voltage_config.base_reference_side).toBe("primary");

  // Per-unit-resolution: status=configured, compatible, L-G denominator ≈ 132/√3 ≈ 76.21 kV
  const resolution = await json(
    await page.request.get(`${base}/sources/${sid}/per-unit-resolution?channel_name=SGT1 VR_LV`)
  );
  expect(resolution.status).toBe("configured");
  expect(resolution.reference_compatibility).toBe("compatible");
  expect(resolution.measurement_side).toBe("primary");
  expect(resolution.base_reference_side).toBe("primary");
  expect(resolution.effective_base_amount).toBeCloseTo(LV_LG_BASE_KV, 1);

  // Waveform display: configured, PU mode, no badge
  await page.locator("#mainNavWaveformBtn").click();
  const details = page.locator(`#channelGroups details.source-recording[data-source-id="${sid}"]`);
  if (!(await details.evaluate((el) => el.open))) {
    await details.locator(":scope > summary").click();
  }
  await row(page, sid, "SGT1 VR_LV").click();
  await page.locator("#wwUnitPerUnitBtn").click();
  await page.evaluate(() => wwRefreshWaveformDisplayBasis());

  await expect.poll(() => displayedChannel(page, sid, "SGT1 VR_LV"), { timeout: 10000 })
    .toMatchObject({ status: "configured", unit: "pu", compatibility: "compatible" });
  await expect(row(page, sid, "SGT1 VR_LV").locator(".ww-pu-reference-status")).toHaveCount(0);
});

// ---------------------------------------------------------------------------
// PULU-09: Deterministic concurrency — overlapping channel-add fetches in PU
// ---------------------------------------------------------------------------
//
// Two sequential row clicks each start their own wwAddSelectedChannels() call.
// Because click() returns before the async fetch completes, the two calls can
// run concurrently while their waveform responses are still in-flight.
//
// This test uses page.route to hold LV's waveform response at the HTTP layer
// (the backend has already responded; the page's fetch() is still awaiting)
// so that HV's wwAddSelectedChannels always finishes first. This establishes
// the scenario deterministically and verifies:
//
//   Scenario 1 — Overlapping add calls: HV completes first; LV is in-flight.
//   Scenario 2 — Correct final panels: HV in :pu, LV in :base_required;
//                each channel appears exactly once; trace samples retained.
//   Scenario 3 — Mode transition: an ENG switch after Phase 1 settles leaves
//                no stale :pu/:base_required panels (normal mode cycle, exercising
//                the same requestSeq stale guard already covered by the held
//                per_unit fetch tests in per-unit-display-synchronization.spec.js).
//                The DEC-050 fix's own guard (ww.unitMode === "per_unit") is
//                structurally verified: after ENG is active, the guard is false
//                so no spurious wwRebuildLayout() can fire from a stale add batch.
//   Scenario 4 — No Plotly lifecycle exceptions (pageerror listener).

test("PULU-09: overlapping channel-add fetches in PU mode converge to correct panels without duplicates or Plotly errors", async ({ page }, info) => {
  const { sid } = await uploadPuluRealLv(page, "PULU_09");

  // Collect page errors throughout both phases (scenario 4)
  const pageErrors = [];
  page.on("pageerror", (err) => { pageErrors.push(err.message); });

  // Navigate; auto-import already switched to PU
  await page.locator("#mainNavWaveformBtn").click();
  // No pane is displayed yet, so there is no pane-level mode control to read: assert the mode itself.
  await expect.poll(() => page.evaluate(() => ww.unitMode), { timeout: 5000 }).toBe("per_unit");

  const details = page.locator(`#channelGroups details.source-recording[data-source-id="${sid}"]`);
  if (!(await details.evaluate((el) => el.open)))
    await details.locator(":scope > summary").click();

  // -------------------------------------------------------------------------
  // Phase 1: Deterministic overlapping adds
  // -------------------------------------------------------------------------
  // Gate both real initial replies, then explicitly use the existing range
  // loader to guarantee a replacement owner while LV metadata is unresolved.
  // This exercises the production supersession path without substituting data.
  await installH10Evidence(page);
  const deferred = h10Deferred;
  const initial = new Map(["SGT1 VR_HV", "SGT1 VR_LV"].map(name => [name, { reached: deferred(), release: deferred() }]));
  const replacement = { reached: deferred(), release: deferred() };
  const held = [], counts = new Map();
  await page.route(`**/sources/${sid}/waveform?**`, async route => {
    const url = new URL(route.request().url()), name = url.searchParams.get("channel_name");
    const number = (counts.get(name) || 0) + 1; counts.set(name, number);
    const gate = initial.has(name) && number === 1 ? initial.get(name) : name === "SGT1 VR_LV" ? replacement : null;
    if (!gate) return route.continue();
    const response = await route.fetch();
    held.push({ name, number, url: url.toString(), status: response.status(), body: await response.json() });
    gate.reached.resolve(); await gate.release.promise; await route.fulfill({ response });
  });
  try {
    await row(page, sid, "SGT1 VR_HV").click(); await row(page, sid, "SGT1 VR_LV").click();
    await Promise.all([...initial.values()].map(gate => gate.reached.promise));
    expect(await page.evaluate(() => ww.displayed.size)).toBe(2);
    initial.get("SGT1 VR_HV").release.resolve();
    await expect.poll(() => page.evaluate(() => ww.panels.some(p => p.groupKey.endsWith(":pu")))).toBe(true);
    await page.evaluate(sid => {
      const { panel, channel } = ww.displayed.get(wwChannelKey(sid, "SGT1 VR_LV"));
      window.h10Replacement = wwLoadChannelRange(panel, channel, 0, 0.1);
    }, sid);
    await replacement.reached.promise;
    initial.get("SGT1 VR_LV").release.resolve();
    const pending = await page.evaluate(sid => {
      const entry = ww.displayed.get(wwChannelKey(sid, "SGT1 VR_LV"));
      return { seq: entry.channel.requestSeq, status: entry.channel.perUnitStatus, panel: entry.panel.groupKey };
    }, sid);
    expect(pending.seq).toBeGreaterThan(1); expect(pending.status).toBeUndefined();
    await info.attach("H10-held-real-responses", { body: JSON.stringify({ held, pending }, null, 2), contentType: "application/json" });
  } finally {
    for (const gate of initial.values()) gate.release.resolve();
    replacement.release.resolve();
  }
  await page.evaluate(() => h10Replacement);

  // Both channels must converge to separate correct panels (scenarios 1 & 2)
  await expect.poll(async () => {
    const keys = await page.evaluate(() => ww.panels.map((p) => p.groupKey));
    return keys.some((k) => k.endsWith(":pu")) && keys.some((k) => k.endsWith(":base_required"));
  }, { timeout: 10000, intervals: [100, 200, 500, 1000] }).toBe(true);

  const phase1 = await page.evaluate(({ sid }) => {
    const panels = ww.panels.map((p) => ({
      key: p.groupKey,
      channels: p.channels.map((c) => c.channelName),
    }));
    const hvEntry = ww.displayed.get(wwChannelKey(sid, "SGT1 VR_HV"));
    const lvEntry = ww.displayed.get(wwChannelKey(sid, "SGT1 VR_LV"));
    const all = panels.flatMap((p) => p.channels);
    return {
      panels,
      hvUnit: hvEntry && hvEntry.channel.unit,
      lvUnit: lvEntry && lvEntry.channel.unit,
      hvLen: (hvEntry && hvEntry.channel.values || []).length,
      lvLen: (lvEntry && lvEntry.channel.values || []).length,
      hvPeak: hvEntry ? Math.max(...hvEntry.channel.values) : null,
      lvPeak: lvEntry ? Math.max(...lvEntry.channel.values) : null,
      hvStatus: hvEntry?.channel.perUnitStatus, lvStatus: lvEntry?.channel.perUnitStatus,
      hvTime: hvEntry?.channel.time, lvTime: lvEntry?.channel.time,
      attached: [hvEntry, lvEntry].every(e => e && e.panel.channels.includes(e.channel) && wwPanelGroupKeyFor(e.channel) === e.panel.groupKey),
      traceCounts: ww.panels.map(p => p.chartEl?.data?.length || 0),
      hvCount: all.filter((n) => n === "SGT1 VR_HV").length,
      lvCount: all.filter((n) => n === "SGT1 VR_LV").length,
    };
  }, { sid });

  // Scenario 2: correct panel assignments
  const puPanel = phase1.panels.find((p) => p.key.endsWith(":pu"));
  const brPanel = phase1.panels.find((p) => p.key.endsWith(":base_required"));
  expect(puPanel, ":pu panel exists after overlapping adds").toBeTruthy();
  expect(brPanel, ":base_required panel exists after overlapping adds").toBeTruthy();
  expect(puPanel.channels, "HV in :pu panel").toContain("SGT1 VR_HV");
  expect(brPanel.channels, "LV in :base_required panel").toContain("SGT1 VR_LV");
  expect(phase1.hvUnit, "HV unit is pu").toBe("pu");
  expect(phase1.lvUnit, "LV unit is kV (base not set)").toBe("kV");
  expect(phase1.hvLen, "HV samples retained through concurrent wwRebuildLayout calls").toBeGreaterThan(0);
  expect(phase1.lvLen, "LV samples retained through concurrent wwRebuildLayout calls").toBeGreaterThan(0);
  expect(phase1.hvPeak, "HV peak ≈ 1.0 pu").toBeCloseTo(1.0, 1);
  expect(phase1.hvLen).toBe(101); expect(phase1.lvLen).toBe(101);
  expect(phase1.lvPeak).toBeCloseTo(158.7713240271471, 6);
  expect(phase1.hvStatus).toBe("configured"); expect(phase1.lvStatus).toBe("base_required");
  const nativeTimes = Array.from({ length: 101 }, (_, i) => i / 1000);
  expect(phase1.hvTime).toEqual(nativeTimes); expect(phase1.lvTime).toEqual(nativeTimes);
  expect(phase1.attached).toBe(true); expect(phase1.traceCounts).toEqual([1, 1]);
  await info.attach("H10-request-ownership", { body: JSON.stringify(await page.evaluate(() => h10Evidence), null, 2), contentType: "application/json" });
  // Scenario 4: no channel duplicated by wwRebuildLayout firing twice
  expect(phase1.hvCount, "HV appears exactly once across all panels").toBe(1);
  expect(phase1.lvCount, "LV appears exactly once across all panels").toBe(1);

  // -------------------------------------------------------------------------
  // Phase 2: ENG mode switch after PU-active concurrent adds (scenario 3)
  // -------------------------------------------------------------------------
  // Switch to ENG: wwRefreshWaveformDisplayBasis re-fetches all displayed channels
  // in engineering mode and rebuilds to plain panels. After settling, there must be
  // no stale :pu or :base_required panels — confirming the DEC-050 add-time rebuilds
  // are compatible with subsequent normal mode cycling.

  await page.locator("#wwUnitEngineeringBtn").click();
  await expect(page.locator("#wwUnitEngineeringBtn")).toHaveAttribute("aria-pressed", "true", { timeout: 5000 });

  await expect.poll(async () => {
    const keys = await page.evaluate(() => ww.panels.map((p) => p.groupKey));
    return !keys.some((k) => k.endsWith(":pu")) && !keys.some((k) => k.endsWith(":base_required"));
  }, { timeout: 10000, intervals: [200, 500, 1000] }).toBe(true);

  expect(await page.evaluate(() => ww.unitMode), "mode is engineering after ENG switch").toBe("engineering");

  // Scenario 4: no Plotly lifecycle exceptions throughout both phases
  const plotlyErrors = pageErrors.filter((e) => /plotly|_redrawFromAutoMarginCount|purge/i.test(e));
  expect(plotlyErrors, `no Plotly lifecycle exceptions (got: ${JSON.stringify(plotlyErrors)})`).toHaveLength(0);

  // eslint-disable-next-line no-console
  console.log("PULU-09 phase1 panels:", JSON.stringify(phase1.panels));
  await info.attach("H10-final-request-rebuild-evidence", { body: JSON.stringify(await page.evaluate(() => h10Evidence), null, 2), contentType: "application/json" });

  await page.screenshot({ path: info.outputPath("pulu-09-final.png") });
});

// ---------------------------------------------------------------------------
// PULU-08: Post-fetch regrouping when PU mode is already active at add time
// ---------------------------------------------------------------------------
//
// Reproduces the ORIGINAL failure scenario from the UAT defect:
//   PU mode is already active (auto-import fired during upload) when the
//   engineer adds channels for the first time. This is distinct from PULU-07
//   which starts from ENG mode and exercises the ENG→PU refresh workflow.
//
// PRE-FIX FAILURE (what this test catches against the pre-fix baseline):
//   wwAddSelectedChannels creates panel keys BEFORE the first fetch, using
//   meta.perUnitStatus = undefined → plain key for every channel. After the
//   fetches resolve, perUnitStatus is set ("configured" for HV, "base_required"
//   for LV) but NO wwRebuildLayout is triggered → both channels remain in the
//   same plain :Voltage panel regardless of their PU state. Steps 5 & 6 (panel
//   key assertions) would FAIL on pre-fix code.
//
// POST-FIX BEHAVIOR (DEC-050 fix):
//   After all initial fetches complete, the fix detects that the actual
//   wwPanelGroupKeyFor() result differs from the pre-fetch placeholder key
//   and calls wwRebuildLayout(). Channels land in correct :pu/:base_required
//   panels immediately — no ENG→PU toggle required.
//
// Also exercises the concurrent-add scenario: HV and LV row-clicks fire two
// overlapping async wwAddSelectedChannels calls. Each call may independently
// trigger wwRebuildLayout. The final state must converge correctly and all
// trace data must be intact (not discarded by an intermediate rebuild).

test("PULU-08: post-fetch regrouping fires when PU mode is already active at channel-add time", async ({ page }, info) => {
  const { sid, groupsUrl } = await uploadPuluRealLv(page, "PULU_08");

  // Confirm LV group is base_required (genuine ambiguity, primary=132 kV)
  const groups = await json(await page.request.get(groupsUrl));
  const lvGroup = findGroupForChannel(groups, "SGT1 VR_LV");
  expect(lvGroup, "SGT1 LV group missing").not.toBeNull();
  expect(lvGroup.pu_status).toBe("base_required");
  expect(["suggested", "needs_review"]).toContain(lvGroup.status);

  // Navigate to Waveform. Auto-import fires during upload (HV group
  // auto-configured), so PU mode is already active — deliberately do NOT
  // click #wwUnitEngineeringBtn. This is the original failure scenario.
  await page.locator("#mainNavWaveformBtn").click();
  // No pane is displayed yet, so there is no pane-level mode control to read: assert the mode itself.
  await expect.poll(() => page.evaluate(() => ww.unitMode), { timeout: 5000 }).toBe("per_unit");

  // Add HV (configured) and LV (base_required) while PU mode is already active.
  // Both row-clicks start independent async wwAddSelectedChannels calls that
  // run concurrently in the browser — exercises the concurrent-add scenario.
  const details08 = page.locator(`#channelGroups details.source-recording[data-source-id="${sid}"]`);
  if (!(await details08.evaluate((el) => el.open))) {
    await details08.locator(":scope > summary").click();
  }
  await row(page, sid, "SGT1 VR_HV").click();
  await row(page, sid, "SGT1 VR_LV").click();

  // === Step 5: Separate-panel assertion — the pre-fix regression catch ===
  //
  // PRE-FIX: both channels end up in one plain :Voltage panel (this poll times out).
  // POST-FIX: wwRebuildLayout fires after fetches → HV in :pu, LV in :base_required.
  await expect
    .poll(
      async () => {
        const keys = await page.evaluate(() => ww.panels.map((p) => p.groupKey));
        return keys.some((k) => k.endsWith(":pu")) && keys.some((k) => k.endsWith(":base_required"));
      },
      { timeout: 15000, intervals: [100, 200, 500, 1000] }
    )
    .toBe(true);

  // === Step 6: Display-unit assertions ===
  // HV must display in pu; LV must still display in kV (base not yet authoritative).
  await expect.poll(() => displayedChannel(page, sid, "SGT1 VR_HV"), { timeout: 5000 })
    .toMatchObject({ status: "configured", unit: "pu" });
  await expect.poll(() => displayedChannel(page, sid, "SGT1 VR_LV"), { timeout: 5000 })
    .toMatchObject({ status: "base_required", unit: "kV" });

  // --- Waveform trace data must not be discarded by the post-fetch rebuild ---
  // wwRebuildLayout() uses channel.time/channel.values (already loaded from the
  // initial fetch) to call wwBuildTrace(). Verify data survived the rebuild so
  // waveform analysis is usable immediately after auto-regrouping.
  const initTraceData = await page.evaluate(({ sid }) => {
    const hvEntry = ww.displayed.get(wwChannelKey(sid, "SGT1 VR_HV"));
    const lvEntry = ww.displayed.get(wwChannelKey(sid, "SGT1 VR_LV"));
    return {
      hvLen: (hvEntry && hvEntry.channel.values || []).length,
      lvLen: (lvEntry && lvEntry.channel.values || []).length,
      hvUnit: hvEntry && hvEntry.channel.unit,
      lvUnit: lvEntry && lvEntry.channel.unit,
      hvPeak: hvEntry ? Math.max(...hvEntry.channel.values) : null,
      lvPeak: lvEntry ? Math.max(...lvEntry.channel.values) : null,
    };
  }, { sid });
  expect(initTraceData.hvLen, "HV trace data must survive rebuild").toBeGreaterThan(0);
  expect(initTraceData.lvLen, "LV trace data must survive rebuild").toBeGreaterThan(0);
  expect(initTraceData.hvUnit, "HV display unit must be pu").toBe("pu");
  expect(initTraceData.lvUnit, "LV display unit must be kV").toBe("kV");
  // HV amplitude = 275/√3 kV = Vbase → peak ≈ 1.0 pu
  expect(initTraceData.hvPeak).toBeCloseTo(1.0, 1);

  // --- Panel label / axis title verification (via wwPanelLabelFor) ---
  const initPanelState = await page.evaluate(() =>
    ww.panels.map((p) => ({ key: p.groupKey, label: p.label, channels: p.channels.map((c) => c.channelName) }))
  );
  // eslint-disable-next-line no-console
  console.log("PULU-08 initial panel state:", JSON.stringify(initPanelState));

  const initPuPanel = initPanelState.find((p) => p.key.endsWith(":pu"));
  const initBrPanel = initPanelState.find((p) => p.key.endsWith(":base_required"));
  expect(initPuPanel, ":pu panel must exist").toBeTruthy();
  expect(initBrPanel, ":base_required panel must exist").toBeTruthy();
  // wwPanelLabelFor: perUnitStatus=configured → "Voltage (pu)"
  expect(initPuPanel.label, ":pu panel label must contain 'pu'").toContain("pu");
  // wwPanelLabelFor: perUnitStatus=base_required → "Voltage (Base required)"
  expect(initBrPanel.label, ":base_required panel label must contain 'Base required'").toContain("Base required");
  expect(initPuPanel.channels, "HV channel identity in :pu panel").toContain("SGT1 VR_HV");
  expect(initBrPanel.channels, "LV channel identity in :base_required panel").toContain("SGT1 VR_LV");

  await page.screenshot({ path: info.outputPath("pulu-08-before-save.png") });

  // === Steps 7–8: Configure LV while remaining in PU mode (no ENG→PU toggle) ===

  // The Per-Unit Settings Hub / MG drawer was replaced by the Recording Details voltage
  // editor (PU-UI-001); the save is the same PUT /voltage-config followed by
  // wwRefreshDisplayedChannelsForPerUnitChange while PU mode stays active.
  await openRdVoltageEditor(page, sid, lvGroup.id);
  await page.locator("#wwRdDetailsBody #wwRdVltKv").fill("132");
  await page.locator("#wwRdDetailsBody #wwRdVoltageApplyBtn").click();
  await expect(page.locator("#wwRdDetailsBody #wwRdVoltageApplyBtn")).toHaveCount(0);   // saved: form closed
  await page.locator("#mainNavWaveformBtn").click();

  // LV must become configured/compatible WITHOUT any ENG→PU toggle
  await expect
    .poll(() => displayedChannel(page, sid, "SGT1 VR_LV"), { timeout: 15000 })
    .toMatchObject({ status: "configured", unit: "pu", compatibility: "compatible" });

  // :base_required panel gone; both channels merged into :pu panel
  const finalPanelState = await page.evaluate(() =>
    ww.panels.map((p) => ({ key: p.groupKey, label: p.label, channels: p.channels.map((c) => c.channelName) }))
  );
  // eslint-disable-next-line no-console
  console.log("PULU-08 final panel state:", JSON.stringify(finalPanelState));

  expect(
    finalPanelState.some((p) => p.key.endsWith(":base_required")),
    ":base_required panel must be gone after save"
  ).toBe(false);

  const finalPuPanel = finalPanelState.find((p) => p.key.endsWith(":pu"));
  expect(finalPuPanel, ":pu panel must exist after save").toBeTruthy();
  expect(finalPuPanel.label, "merged :pu panel label").toContain("pu");
  expect(finalPuPanel.channels, "HV channel identity after save").toContain("SGT1 VR_HV");
  expect(finalPuPanel.channels, "LV must join :pu panel after save").toContain("SGT1 VR_LV");

  // --- Final numerical check: both channels in pu with correct values ---
  const finalTraceData = await page.evaluate(({ sid }) => {
    const hvEntry = ww.displayed.get(wwChannelKey(sid, "SGT1 VR_HV"));
    const lvEntry = ww.displayed.get(wwChannelKey(sid, "SGT1 VR_LV"));
    return {
      hvLen: (hvEntry && hvEntry.channel.values || []).length,
      lvLen: (lvEntry && lvEntry.channel.values || []).length,
      hvUnit: hvEntry && hvEntry.channel.unit,
      lvUnit: lvEntry && lvEntry.channel.unit,
      hvPeak: hvEntry ? Math.max(...hvEntry.channel.values) : null,
      lvPeak: lvEntry ? Math.max(...lvEntry.channel.values) : null,
    };
  }, { sid });
  expect(finalTraceData.hvLen, "HV trace data intact after save rebuild").toBeGreaterThan(0);
  expect(finalTraceData.lvLen, "LV trace data intact after save rebuild").toBeGreaterThan(0);
  expect(finalTraceData.hvUnit, "HV display unit after save").toBe("pu");
  expect(finalTraceData.lvUnit, "LV display unit after save").toBe("pu");
  // HV peak stays ≈ 1.0 pu (Vbase unchanged)
  expect(finalTraceData.hvPeak).toBeCloseTo(1.0, 1);
  // LV: amplitude = 275/√3 kV, now Vbase = 132/√3 kV → peak ≈ 275/132 ≈ 2.08 pu
  expect(finalTraceData.lvPeak).toBeCloseTo(LG_BASE_KV / (LV_NOMINAL_KV / Math.sqrt(3)), 1);

  await page.screenshot({ path: info.outputPath("pulu-08-after-save.png") });
});

// ---------------------------------------------------------------------------
// PULU-07: Panel regrouping after UI-based MG save (Section C UAT regression)
// ---------------------------------------------------------------------------
//
// Reproduces: "SGT1 LV waveform remains in separate panel after MG save;
// ENG→PU toggle fixes it" (UAT defect, branch feature/vlt-ref-001-voltage-reference-safety)
//
// Key distinction from PULU-04/PULU-06: exercises the FULL UI save flow:
//   Per-Unit Settings → Manage MGs modal → Edit drawer → Save button
// This triggers wwSaveMgDrawer → wwRefreshDisplayedChannelsForPerUnitChange(sourceId)
// rather than the direct API + explicit wwRefreshWaveformDisplayBasis() used in
// PULU-04/06. The panel regrouping (base_required → pu) must happen automatically
// without requiring the ENG→PU toggle workaround.
//
// Pre-condition: SGT1 LV is needs_review/base_required (genuine ambiguity, primary=132 kV).
// Action: Save 132 kV nominal via UI drawer (not direct API calls).
// Expected: LV channels join the existing :pu panel immediately — NO ENG→PU toggle.

test("PULU-07: LV channels join :pu panel after UI-based MG save (no ENG/PU toggle)", async ({ page }, info) => {
  const { sid, groupsUrl } = await uploadPuluRealLv(page, "PULU_07");

  // Confirm initial: LV group is non-authoritative (suggested/needs_review) → pu_status=base_required
  const groups = await json(await page.request.get(groupsUrl));
  const lvGroup = findGroupForChannel(groups, "SGT1 VR_LV");
  expect(lvGroup, "SGT1 LV group missing").not.toBeNull();
  expect(lvGroup.pu_status).toBe("base_required");
  // Both "suggested" and "needs_review" are non-authoritative → either triggers
  // the PATCH status promotion in wwSaveMgDrawer.
  expect(["suggested", "needs_review"]).toContain(lvGroup.status);

  // Navigate to Waveform
  await page.locator("#mainNavWaveformBtn").click();

  // Ensure ENG mode before adding channels. The auto-import may have already
  // switched to PU (HV group is auto-configured). Clicking ENG guarantees
  // ww.unitMode === "engineering" so the subsequent explicit PU click properly
  // triggers wwRefreshWaveformDisplayBasis and assigns correct :pu/:base_required panels.
  // No pane is displayed yet, so there is no pane-level mode control: select the mode itself
  // (the call the ENG button makes) and assert it.
  await page.evaluate(() => wwApplyUnitMode("engineering"));
  await expect.poll(() => page.evaluate(() => ww.unitMode), { timeout: 5000 }).toBe("engineering");

  // Add HV (configured) and LV (base_required) channels
  const details07 = page.locator(`#channelGroups details.source-recording[data-source-id="${sid}"]`);
  if (!(await details07.evaluate((el) => el.open))) {
    await details07.locator(":scope > summary").click();
  }
  await row(page, sid, "SGT1 VR_HV").click();
  await row(page, sid, "SGT1 VR_LV").click();

  // Switch to PU mode — from ENG mode so wwApplyUnitMode("per_unit") runs the full
  // wwRefreshWaveformDisplayBasis path, re-fetching channels and calling wwRebuildLayout.
  await page.locator("#wwUnitPerUnitBtn").click();

  // Wait for PU layout: HV → :pu panel, LV → :base_required panel
  await expect
    .poll(
      async () => {
        const keys = await page.evaluate(() => ww.panels.map((p) => p.groupKey));
        return keys.some((k) => k.endsWith(":pu")) && keys.some((k) => k.endsWith(":base_required"));
      },
      { timeout: 15000, intervals: [100, 200, 500, 1000] }
    )
    .toBe(true);

  await expect.poll(() => displayedChannel(page, sid, "SGT1 VR_HV"), { timeout: 5000 })
    .toMatchObject({ status: "configured", unit: "pu" });
  await expect.poll(() => displayedChannel(page, sid, "SGT1 VR_LV"), { timeout: 5000 })
    .toMatchObject({ status: "base_required", unit: "kV" });

  const panelsBefore = await page.evaluate(() =>
    ww.panels.map((p) => ({ key: p.groupKey, names: p.channels.map((c) => c.channelName) }))
  );
  // eslint-disable-next-line no-console
  console.log("PULU-07 panels before save:", JSON.stringify(panelsBefore));
  expect(panelsBefore.some((p) => p.key.endsWith(":pu"))).toBe(true);
  expect(panelsBefore.some((p) => p.key.endsWith(":base_required"))).toBe(true);

  await page.screenshot({ path: info.outputPath("pulu-07-before-save.png") });

  // === UAT sequence: Per-Unit Settings → Manage MGs → Edit LV group → Save 132 kV ===

  // The Per-Unit Settings Hub / MG drawer was replaced by the Recording Details voltage
  // editor (PU-UI-001): PUT /voltage-config, then wwRefreshDisplayedChannelsForPerUnitChange
  // -> wwRebuildLayout while PU mode stays active.
  await openRdVoltageEditor(page, sid, lvGroup.id);
  await page.locator("#wwRdDetailsBody #wwRdVltKv").fill("132");
  await page.locator("#wwRdDetailsBody #wwRdVoltageApplyBtn").click();
  await expect(page.locator("#wwRdDetailsBody #wwRdVoltageApplyBtn")).toHaveCount(0);   // saved: form closed
  await page.locator("#mainNavWaveformBtn").click();

  // --- Primary assertion: LV must resolve to configured WITHOUT ENG→PU toggle ---
  // If this poll times out (15 s), the UAT defect is reproduced.
  await expect
    .poll(() => displayedChannel(page, sid, "SGT1 VR_LV"), { timeout: 15000 })
    .toMatchObject({ status: "configured", unit: "pu", compatibility: "compatible" });

  // --- Panel structure: LV must join the :pu panel (merge, not remain separate) ---
  const panelsAfter = await page.evaluate(() =>
    ww.panels.map((p) => ({ key: p.groupKey, names: p.channels.map((c) => c.channelName) }))
  );
  // eslint-disable-next-line no-console
  console.log("PULU-07 panels after save:", JSON.stringify(panelsAfter));

  expect(
    panelsAfter.some((p) => p.key.endsWith(":base_required")),
    ":base_required panel must be gone after save"
  ).toBe(false);

  const puPanel = panelsAfter.find((p) => p.key.endsWith(":pu"));
  expect(puPanel, ":pu panel must exist after save").toBeTruthy();
  expect(puPanel.names, "HV must be in :pu panel").toContain("SGT1 VR_HV");
  expect(puPanel.names, "LV must join :pu panel after save").toContain("SGT1 VR_LV");

  await page.screenshot({ path: info.outputPath("pulu-07-after-save.png") });
});

function h10Deferred() {
  let resolve; const promise = new Promise(r => { resolve = r; }); return { promise, resolve };
}

async function installH10Evidence(page) {
  await page.evaluate(() => {
    window.h10Evidence = { loads: [], rebuilds: [], additions: [] };
    const state = () => ({ epoch: ww.epoch, workspace: currentWorkspaceId(), mode: ww.unitMode,
      panels: ww.panels.map(p => ({ key: p.groupKey, names: p.channels.map(c => c.channelName) })),
      channels: [...ww.displayed.values()].map(({ panel, channel: c }) => ({ name: c.channelName, seq: c.requestSeq, status: c.perUnitStatus, unit: c.unit, count: c.time.length, panel: panel.groupKey, canonical: wwPanelGroupKeyFor(c) })) });
    const load = wwLoadChannelRange;
    wwLoadChannelRange = function(panel, channel, ...args) {
      const result = load.call(this, panel, channel, ...args);
      h10Evidence.loads.push({ event: "start", name: channel.channelName, seq: channel.requestSeq, state: state() });
      result.then(() => h10Evidence.loads.push({ event: "settled", name: channel.channelName, seq: channel.requestSeq, state: state() }));
      return result;
    };
    const rebuild = wwRebuildLayout;
    wwRebuildLayout = function(...args) { h10Evidence.rebuilds.push(state()); return rebuild.apply(this, args); };
    const add = wwAddSelectedChannels;
    wwAddSelectedChannels = function(...args) {
      const result = add.apply(this, args); h10Evidence.additions.push({ event: "start", state: state() });
      result.then(() => h10Evidence.additions.push({ event: "settled", state: state() }));
      return result;
    };
  });
}

for (const action of ["remove and re-add", "reset", "new workspace", "rapid ENG-PU-ENG", "cancel"]) {
  test(`H10 lifecycle: ${action} during pending actual channel additions`, async ({ page }, info) => {
    const { sid } = await uploadPuluRealLv(page, "PULU_LIFECYCLE");
    await page.locator("#mainNavWaveformBtn").click();
    await expect.poll(() => page.evaluate(() => ww.unitMode)).toBe("per_unit");
    const details = page.locator(`#channelGroups details.source-recording[data-source-id="${sid}"]`);
    if (!await details.evaluate(e => e.open)) await details.locator(":scope > summary").click();
    await installH10Evidence(page);
    const reached = h10Deferred(), release = h10Deferred(); let held = false;
    const errors = []; page.on("pageerror", e => errors.push(e.message));
    await page.route(`**/sources/${sid}/waveform?**`, async route => {
      const url = new URL(route.request().url());
      if ((held && action !== "cancel") || url.searchParams.get("unit_mode") !== "per_unit") return route.continue();
      held = true; const response = await route.fetch(); reached.resolve(); await release.promise;
      if (action === "cancel") await route.abort("failed"); else await route.fulfill({ response });
    });
    try {
      await row(page, sid, "SGT1 VR_HV").click(); await reached.promise;
      await page.evaluate(sid => { window.h10Old = ww.displayed.get(wwChannelKey(sid, "SGT1 VR_HV")).channel; }, sid);
      if (action === "remove and re-add") {
        await page.evaluate(sid => wwRemoveChannelByKey(wwChannelKey(sid, "SGT1 VR_HV")), sid);
        await row(page, sid, "SGT1 VR_HV").click();
      } else if (action === "reset") await page.evaluate(() => wwClearWorkspace());
      else if (action === "new workspace") await page.evaluate(() => resetToNewWorkspace());
      else if (action === "rapid ENG-PU-ENG") {
        for (const mode of ["engineering", "per_unit", "engineering"]) await page.evaluate(mode => { void wwApplyUnitMode(mode); }, mode);
      }
    } finally { release.resolve(); }
    await expect.poll(() => page.evaluate(() => h10Evidence.additions.filter(e => e.event === "settled").length)).toBe(action === "remove and re-add" ? 2 : 1);
    const final = await page.evaluate(() => ({ mode: ww.unitMode, displayed: ww.displayed.size,
      oldStillPresent: [...ww.displayed.values()].some(e => e.channel === h10Old),
      channels: [...ww.displayed.values()].map(({ panel, channel }) => ({ key: panel.groupKey, canonical: wwPanelGroupKeyFor(channel), count: channel.time.length, unit: channel.unit })), evidence: h10Evidence }));
    if (action === "reset" || action === "new workspace") expect(final.displayed).toBe(0);
    if (action === "cancel") { expect(final.channels[0].count).toBe(0); expect(final.evidence.rebuilds).toHaveLength(0); }
    if (action === "remove and re-add") { expect(final.oldStillPresent).toBe(false); expect(final.channels[0].key).toBe(final.channels[0].canonical); expect(final.channels[0].count).toBe(101); }
    if (action === "rapid ENG-PU-ENG") { expect(final.mode).toBe("engineering"); await expect.poll(() => page.evaluate(() => [...ww.displayed.values()].every(e => e.channel.unit === "kV"))).toBe(true); expect(final.channels.every(c => !c.key.endsWith(":pu"))).toBe(true); }
    expect(errors.filter(e => /plotly|purge|_redrawFromAutoMarginCount/i.test(e))).toEqual([]);
    await info.attach("H10-lifecycle-ownership", { body: JSON.stringify({ action, final, errors }, null, 2), contentType: "application/json" });
  });
}

// Calibration warning relocation (owner-approved 2026-12-12) -- presentation only.
//
// A permanent, recording-wide calibration limitation is shown ONCE in Recording Details > Recording Info (a "Calibration" row); the per-channel markers of the Table
// sidebar, Waveform sidebar and Waveform legend (strip and popover) stay only where the channels differ (mixed), on every invalid channel, and wherever the
// recording-level classification is not established. Nothing about calibration metadata, status assignment, conversion or an engineering gate changes.
//
// The backend produces only two states (BEN5K legacy: every analogue channel "unverified"; every other format: no status = not assessed). Verified, mixed and
// invalid are valid values of the contract that no code path produces, so those fixtures are SYNTHETIC: the /channels response of a synthetic COMTRADE recording is
// rewritten in the browser. They do not represent any calibration-verification transition and no calibration is certified here.
const { test, expect } = require("./support/test");
const T = require("./support/table_s4_helpers");
const { setupPaneScenario } = require("./support/waveform_pane_helpers");
const fs = require("fs");
const path = require("path");

const BEN5K = { calibration_status: "unverified", calibration_reason: "ben5k_absolute_calibration_unverified" };
const VERIFIED = { calibration_status: "verified", calibration_reason: "synthetic_fixture" };
const INVALID = { calibration_status: "invalid", calibration_reason: "physical_calibration_invalid" };
const NONE = { calibration_status: null, calibration_reason: null };

const TIPS = {
  unverified: "Instrument calibration not verified. Absolute measurement accuracy is unconfirmed.",
  absent: "Calibration information is not available.",
  verified: "Instrument calibration has been verified.",
  mixed: "Calibration status varies between analogue channels.",
  invalid: "One or more channels have invalid instrument calibration.",
};
const LIMITS = "Applies to all analogue channels. Calculated results are exploratory. PU, phasor and compliance assessments are restricted.";
const AMBER = "rgb(168, 106, 0)";
const RED = "rgb(192, 57, 43)";
const portal = (page) => page.locator("#wwInfoTipPortal");
const SHOTS = process.env.CALIB_SHOTS_DIR;

// byName: { V1: {...}, I1: {...} } or a function (channel) => fields. Unlisted channels are left as the backend sent them (not assessed for COMTRADE).
async function routeCalibration(page, byName) {
  await page.route(/\/sources\/[^/]+\/channels(\?.*)?$/, async (route) => {
    const response = await route.fetch();
    const body = await response.json();
    for (const channel of body.analog_channels || []) {
      const fields = typeof byName === "function" ? byName(channel) : byName[channel.name];
      if (fields) Object.assign(channel, fields);
    }
    await route.fulfill({ response, json: body });
  });
}

async function openRecordingInfo(page) {
  await page.locator("#mainNavRecordingDetailsBtn").click();
  await page.locator("#wwRdRecordingList .ww-rd-recording-item").first().click();
  await expect(page.locator('#wwRdDetailsBody [data-ww-info="metadata"]')).toBeVisible();
}

const row = (page) => page.locator("#wwRdDetailsBody [data-ww-calibration-value]");
const chip = (page) => row(page).locator(".ww-rd-calib-chip");
const tpIcons = (page) => page.locator("#wwTpChannelGroups .ww-source-calib-icon");
const wfIcons = (page) => page.locator("#channelGroups .ww-source-calib-icon");

async function shot(page, name) {
  if (!SHOTS) return;
  fs.mkdirSync(SHOTS, { recursive: true });
  await page.locator("#wwRdDetailsBody").screenshot({ path: path.join(SHOTS, name + ".png") });
}

// Opens the Table page for one synthetic recording whose /channels answer is rewritten, then returns to Recording Details.
async function openWith(page, byName) {
  await routeCalibration(page, byName);
  await T.openTable(page, [T.SHORT]);
}

const CASES = [
  { id: "unverified", label: "Unverified", byName: () => BEN5K, color: AMBER, note: true },
  { id: "absent", label: "Not assessed", byName: () => NONE, color: null, note: false },
  { id: "verified", label: "Verified", byName: () => VERIFIED, color: null, note: false },
  { id: "mixed", label: "Mixed status", byName: (c) => (c.name === "V1" ? BEN5K : c.name === "I1" ? VERIFIED : NONE), color: AMBER, note: false },
  { id: "invalid", label: "Invalid", byName: (c) => (c.name === "I1" ? INVALID : BEN5K), color: RED, note: false },
];

for (const c of CASES) {
  test(`Recording Info: the "${c.label}" row (${c.id}) -- text, tooltip, colour, limitation line, keyboard`, async ({ page }) => {
    await openWith(page, c.byName);
    await openRecordingInfo(page);
    await expect(row(page)).toHaveCount(1);
    await expect(row(page)).toHaveAttribute("data-ww-calibration-value", c.id);
    await expect(page.locator("#wwRdDetailsBody [data-ww-calibration-label]")).toHaveText("Calibration");
    await expect(chip(page)).toHaveText(c.label);
    await expect(chip(page)).toHaveAttribute("data-tooltip-text", TIPS[c.id]);
    await expect(chip(page)).toHaveAttribute("tabindex", "0");
    await expect(chip(page)).toHaveAttribute("title", "");                                  // one tooltip only: no native one beside the shared portal
    // the limitation line is only for the homogeneous unverified recording
    if (c.note) await expect(row(page).locator(".ww-rd-calib-note")).toHaveText(LIMITS);
    else await expect(row(page).locator(".ww-rd-calib-note")).toHaveCount(0);
    const color = await chip(page).evaluate((node) => getComputedStyle(node).color);
    if (c.color) expect(color).toBe(c.color);
    else expect(color).not.toBe(AMBER), expect(color).not.toBe(RED);                       // muted (not assessed) / neutral (verified): never a warning colour
    // hover and keyboard focus show the same single tooltip
    await chip(page).hover();
    await expect(portal(page)).toBeVisible();
    await expect(portal(page)).toHaveText(TIPS[c.id]);
    await page.mouse.move(2, 2);
    await expect(portal(page)).toBeHidden();
    await chip(page).focus();
    await expect(portal(page)).toHaveText(TIPS[c.id]);
    await chip(page).evaluate((node) => node.blur());
    await expect(portal(page)).toBeHidden();
    // the row sits in the metadata card, after Channels, and the card does not overflow
    const labels = page.locator('#wwRdDetailsBody [data-ww-info="metadata"] .ww-rd-config-label');
    await expect(labels.last()).toHaveText("Calibration");
    expect(await page.locator('#wwRdDetailsBody [data-ww-info="metadata"]').evaluate((node) => node.scrollWidth <= node.clientWidth + 1)).toBe(true);
    await shot(page, `recording-info-${c.id}`);
  });
}

test.describe("analysis-page markers follow the recording-level classification", () => {
  test("homogeneous unverified: no marker in the Table sidebar, the Waveform sidebar, the legend strip or the legend popover; the data still says unverified", async ({ page }) => {
    await openWith(page, () => BEN5K);
    await expect(tpIcons(page)).toHaveCount(0);
    await page.locator("#mainNavWaveformBtn").click();
    await page.evaluate(() => document.querySelectorAll("#channelGroups details").forEach((node) => { node.open = true; }));
    await expect(wfIcons(page)).toHaveCount(0);
    // the engineering authority is untouched: every channel still carries its status and reason
    const statuses = await page.evaluate(() => [...ww.sourceChannelsData.values()].flatMap((d) => d.analog_channels.map((ch) => [ch.calibration_status, ch.calibration_reason])));
    expect(statuses.length).toBeGreaterThan(0);
    for (const [status, reason] of statuses) { expect(status).toBe("unverified"); expect(reason).toBe("ben5k_absolute_calibration_unverified"); }
    const summary = await page.evaluate(() => wwRecordingCalibrationSummary([...ww.sourceChannelsData.keys()][0]).kind);
    expect(summary).toBe("unverified");
  });

  test("homogeneous unverified: a rename or colour redraw does not bring the marker back", async ({ page }) => {
    await openWith(page, () => BEN5K);
    const sourceId = await page.evaluate(() => [...ww.sourceChannelsData.keys()][0]);
    await page.evaluate((id) => {
      wwSetChannelDisplayName(id, "V1", "Renamed V1");
      wwRefreshChannelSidebarRow(id, "V1");
      wwTsbRefreshChannelRow(id, "V1", undefined);
    }, sourceId);
    await expect(page.locator('#wwTpChannelGroups tr.channel-row--toggle[data-channel-name="V1"] .channel-name-text')).toContainText("Renamed V1");
    await expect(tpIcons(page)).toHaveCount(0);
    await expect(wfIcons(page)).toHaveCount(0);
  });

  test("homogeneous unverified: legend strip and popover carry no marker", async ({ page }) => {
    await routeCalibration(page, () => BEN5K);
    await setupPaneScenario(page, { sources: 1, voltages: 3 });
    await expect(page.locator("#viewWaveform .ww-legend-item").first()).toBeVisible();
    await expect(page.locator("#viewWaveform .ww-legend-item .ww-source-calib-icon")).toHaveCount(0);
    await page.evaluate(() => wwOpenPaneLegendPopover(ww.panels.find((panel) => panel.channels.length)));
    const popup = page.locator(".ww-pane-legend-popover");
    await expect(popup).toBeVisible();
    await expect(popup.locator(".ww-pane-legend-name")).not.toHaveCount(0);
    await expect(popup.locator(".ww-source-calib-icon")).toHaveCount(0);
  });

  test("mixed: only the unverified channels keep their marker, in every place, with the single-tooltip behaviour", async ({ page }) => {
    await openWith(page, (c) => (c.name === "V1" ? BEN5K : c.name === "I1" ? VERIFIED : NONE));
    await expect(tpIcons(page)).toHaveCount(1);
    const icon = page.locator('#wwTpChannelGroups tr.channel-row--toggle[data-channel-name="V1"] .ww-source-calib-icon');
    await expect(icon).toHaveClass(/ww-source-calib-icon--unverified/);
    expect(await icon.evaluate((node) => node.getAttribute("title"))).toBe("");
    await icon.hover();
    await expect(portal(page)).toHaveText(TIPS.unverified);
    await page.mouse.move(2, 2);
    await page.locator("#mainNavWaveformBtn").click();
    await page.evaluate(() => document.querySelectorAll("#channelGroups details").forEach((node) => { node.open = true; }));
    await expect(wfIcons(page)).toHaveCount(1);
  });

  test("mixed Table sidebar: activating only the channels that share a status does not hide their markers", async ({ page }) => {
    // V1 and V2 are unverified, I1 is not assessed: the recording is mixed although the ACTIVE subset {V1, V2} shares one status
    await openWith(page, (c) => (c.name === "I1" ? NONE : BEN5K));
    await T.activate(page, ["V1", "V2"]);
    await expect(tpIcons(page)).toHaveCount(2);
    await T.waitLoaded(page);
    await expect(tpIcons(page)).toHaveCount(2);
  });

  test("mixed legend: the marker stays on the unverified channel; the active subset sharing a status never hides it", async ({ page }) => {
    // VA and VB are unverified, VC is not assessed: the RECORDING is mixed, although a legend showing only VA and VB would look homogeneous
    await routeCalibration(page, (c) => (c.name === "VA" || c.name === "VB" ? BEN5K : NONE));
    await setupPaneScenario(page, { sources: 1, voltages: 3 });
    await expect(page.locator("#viewWaveform .ww-legend-item .ww-source-calib-icon")).toHaveCount(2);
    const kind = await page.evaluate(() => wwRecordingCalibrationSummary([...ww.sourceChannelsData.keys()][0]).kind);
    expect(kind).toBe("mixed");
  });

  test("invalid: a red marker on every invalid channel (and the unverified ones stay), the recording summary is Invalid", async ({ page }) => {
    await openWith(page, (c) => (c.name === "I1" ? INVALID : BEN5K));
    const invalid = page.locator('#wwTpChannelGroups tr.channel-row--toggle[data-channel-name="I1"] .ww-source-calib-icon');
    await expect(invalid).toHaveClass(/ww-source-calib-icon--invalid/);
    expect(await invalid.evaluate((node) => getComputedStyle(node).color)).toBe(RED);
    await expect(tpIcons(page)).toHaveCount(3);                                             // V1, V2 unverified (the recording is not homogeneous) + I1 invalid
    await openRecordingInfo(page);
    await expect(chip(page)).toHaveText("Invalid");
  });

  test("all channels invalid: every channel keeps the red marker", async ({ page }) => {
    await openWith(page, () => INVALID);
    await expect(tpIcons(page)).toHaveCount(3);
    await openRecordingInfo(page);
    await expect(chip(page)).toHaveText("Invalid");
  });

  test("absent or verified metadata: no channel marker at all", async ({ page }) => {
    await openWith(page, () => VERIFIED);
    await expect(tpIcons(page)).toHaveCount(0);
    await openRecordingInfo(page);
    await expect(chip(page)).toHaveText("Verified");
  });
});

test.describe("classification rules (function level, synthetic inventories)", () => {
  test("every case, including unknown statuses and recordings without analogue channels", async ({ page }) => {
    await page.goto("/index.html");
    const kinds = await page.evaluate(() => {
      const set = (id, analog) => ww.sourceChannelsData.set(id, { analog_channels: analog, digital_channels: [] });
      const ch = (status) => ({ name: "x", calibration_status: status });
      set("a", [ch("unverified"), ch("unverified")]);
      set("b", [ch(null), ch(undefined)]);
      set("c", [ch("verified"), ch("verified")]);
      set("d", [ch("verified"), ch(null)]);
      set("e", [ch("unverified"), ch("verified")]);
      set("f", [ch("invalid"), ch("unverified"), ch("verified")]);
      set("g", [ch("surprise"), ch("surprise")]);
      set("h", []);
      const out = {};
      for (const id of ["a", "b", "c", "d", "e", "f", "g", "h", "nope"]) out[id] = wwRecordingCalibrationSummary(id).kind;
      return out;
    });
    expect(kinds).toEqual({ a: "unverified", b: "absent", c: "verified", d: "mixed", e: "mixed", f: "invalid", g: "mixed", h: "none", nope: "loading" });
  });

  test("a status this code does not know is never promoted to Verified and never hides a marker", async ({ page }) => {
    await page.goto("/index.html");
    const html = await page.evaluate(() => {
      ww.sourceChannelsData.set("s", { analog_channels: [{ name: "x", calibration_status: "unverified" }, { name: "y", calibration_status: "surprise" }], digital_channels: [] });
      return wwSourceCalibrationBadgeHtml({ name: "x", calibration_status: "unverified" }, "s");
    });
    expect(html).toContain("ww-source-calib-icon--unverified");
  });

  test("a channel whose recording classification is not established keeps its marker (unknown source, inventory not loaded)", async ({ page }) => {
    await page.goto("/index.html");
    const html = await page.evaluate(() => wwSourceCalibrationBadgeHtml({ name: "x", calibration_status: "unverified" }, "not-loaded"));
    expect(html).toContain("ww-source-calib-icon--unverified");
  });
});

test.describe("Recording Info states", () => {
  test("loading is never shown as Not assessed; the row updates when the inventory arrives; a failed fetch says Unavailable", async ({ page }) => {
    await openWith(page, () => BEN5K);
    await openRecordingInfo(page);
    await expect(chip(page)).toHaveText("Unverified");
    const sourceId = await page.evaluate(() => wwRdState.selectedSourceId);
    // the inventory is gone (as before it was fetched): the row says "Checking...", never "Not assessed" or "Verified"
    await page.evaluate((id) => { ww.sourceChannelsData.delete(id); wwRdRenderDetails(); }, sourceId);
    await expect(chip(page)).toHaveText("Checking…");
    await expect(chip(page)).toHaveAttribute("data-tooltip-text", "Calibration information is being loaded.");
    await expect(page.locator("#wwRdDetailsBody")).not.toContainText("Not assessed");
    // the existing fetch brings it back: the row is swapped in place
    await page.evaluate((id) => wwEnsureSourceChannelsFetched(id), sourceId);
    await expect(chip(page)).toHaveText("Unverified");
    await expect(row(page).locator(".ww-rd-calib-note")).toHaveText(LIMITS);
    // a failed fetch: Unavailable (never Verified, never Not assessed)
    await page.unroute(/\/sources\/[^/]+\/channels(\?.*)?$/);
    await page.route(/\/sources\/[^/]+\/channels(\?.*)?$/, (route) => route.fulfill({ status: 500, body: "{}" }));
    await page.evaluate((id) => { ww.sourceChannelsData.delete(id); wwRdRenderDetails(); }, sourceId);
    await expect(chip(page)).toHaveText("Checking…");
    await page.evaluate((id) => wwEnsureSourceChannelsFetched(id), sourceId);
    await expect(chip(page)).toHaveText("Unavailable");
    await expect(chip(page)).toHaveAttribute("data-tooltip-text", "Calibration information could not be loaded.");
    await expect(page.locator("#wwRdDetailsBody")).not.toContainText("Not assessed");
  });

  test("no request is made to render the row", async ({ page }) => {
    await openWith(page, () => BEN5K);
    const requests = [];
    page.on("request", (request) => { if (/\/channels/.test(request.url())) requests.push(request.url()); });
    await openRecordingInfo(page);
    await expect(chip(page)).toHaveText("Unverified");
    await page.locator("#wwRdTabGroupDetails").click();
    await page.locator("#wwRdTabRecordingInfo").click();
    await expect(chip(page)).toHaveText("Unverified");
    expect(requests).toEqual([]);
  });

  test("a recording without analogue channels shows no calibration row", async ({ page }) => {
    await routeCalibration(page, () => BEN5K);
    await page.setViewportSize(T.WIDE);
    await T.routeConfigWithTablePage(page);
    await page.goto("/index.html");
    await T.upload(page, T.SHORT, [], [{ name: "DIG00", toggleAtS: 0.05 }]);
    await openRecordingInfo(page);
    await expect(page.locator("#wwRdDetailsBody [data-ww-calibration-label]")).toHaveCount(0);
    await expect(page.locator("#wwRdDetailsBody")).not.toContainText("Calibration");
  });

  test("removing the recording removes the row; a new workspace starts clean", async ({ page }) => {
    await openWith(page, () => BEN5K);
    await openRecordingInfo(page);
    await expect(chip(page)).toHaveText("Unverified");
    await page.locator("#wwRdRecordingList .ww-rd-recording-item-remove").first().click();
    await page.locator("#confirmRemoveBtn").click();
    await expect(page.locator("#wwRdRecordingList .ww-rd-recording-item")).toHaveCount(0);
    await expect(page.locator("#wwRdDetailsBody [data-ww-calibration-value]")).toHaveCount(0);
  });
});

test.describe("themes", () => {
  for (const theme of ["light", "dark"]) {
    test(`${theme}: the status colours and the muted state stay readable`, async ({ page }) => {
      await openWith(page, (c) => (c.name === "I1" ? INVALID : BEN5K));
      await page.evaluate((value) => { document.documentElement.setAttribute("data-theme", value); }, theme);
      await openRecordingInfo(page);
      const colors = await page.evaluate(() => {
        const chipNode = document.querySelector("#wwRdDetailsBody .ww-rd-calib-chip");
        const card = document.querySelector('#wwRdDetailsBody [data-ww-info="metadata"]');
        return { chip: getComputedStyle(chipNode).color, card: getComputedStyle(card).backgroundColor };
      });
      expect(colors.chip).toBe(theme === "dark" ? "rgb(239, 122, 108)" : RED);
      expect(colors.chip).not.toBe(colors.card);
      await shot(page, `recording-info-invalid-${theme}`);
      // the muted state follows the theme's own dim text colour
      await page.unroute(/\/sources\/[^/]+\/channels(\?.*)?$/);
      const muted = await page.evaluate(() => {
        const sid = wwRdState.selectedSourceId;
        for (const channel of ww.sourceChannelsData.get(sid).analog_channels) channel.calibration_status = null;
        wwRdRenderDetails();
        const node = document.querySelector("#wwRdDetailsBody .ww-rd-calib-chip");
        return { text: node.textContent, color: getComputedStyle(node).color, dim: getComputedStyle(document.querySelector("#wwRdDetailsBody .ww-rd-config-label")).color };
      });
      expect(muted.text).toBe("Not assessed");
      expect(muted.color).toBe(muted.dim);
    });
  }
});

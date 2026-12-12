// S6 UAT-003 -- the calibration warning is a small icon with a reason-specific tooltip instead of a permanent text label.
//
// What is under test (owner decisions of S6 UAT-003):
//   * unverified -> amber icon, invalid -> red icon, straight after the channel name and unit, no label text, no extra row width;
//   * the approved tooltip wording per reason (the BEN5K reason, any other unverified reason, invalid), on mouse hover AND keyboard focus, through the
//     existing shared info-tip portal;
//   * clicking the icon, or pressing Enter/Space on it, never toggles the channel (Table sidebar, Waveform sidebar, Waveform legend popover);
//   * the icon survives a rename / colour redraw of the row's name cell (Waveform and Table sidebars);
//   * the legend popover's tooltip opens above the popover.
// Backend metadata is NOT changed: the fixtures are synthetic COMTRADE recordings whose /channels response is rewritten in the browser to carry the
// calibration fields a BEN5K recording carries (status "unverified" with its reason code); no calibration is certified here.
const { test, expect } = require("./support/test");
const T = require("./support/table_s4_helpers");
const { setupPaneScenario, readyPanes, voltagePane } = require("./support/waveform_pane_helpers");

const BEN5K = { calibration_status: "unverified", calibration_reason: "ben5k_absolute_calibration_unverified" };
const INVALID = { calibration_status: "invalid", calibration_reason: "physical_calibration_invalid" };
const TIP_BEN5K = "Instrument calibration not verified. Absolute measurement accuracy is unconfirmed.";
const TIP_INVALID = "Instrument calibration marked invalid.";
const portal = (page) => page.locator("#wwInfoTipPortal");

async function routeCalibration(page, byName) {
  await page.route(/\/sources\/[^/]+\/channels(\?.*)?$/, async (route) => {
    const response = await route.fetch();
    const body = await response.json();
    for (const channel of body.analog_channels || []) if (byName[channel.name]) Object.assign(channel, byName[channel.name]);
    await route.fulfill({ response, json: body });
  });
}

async function expectIcon(row, kind, tip) {
  const icon = row.locator(".ww-source-calib-icon");
  await expect(icon).toHaveCount(1);
  await expect(icon).toHaveClass(new RegExp("ww-source-calib-icon--" + kind));
  await expect(icon).toHaveAttribute("aria-label", tip);
  await expect(icon).toHaveAttribute("data-tooltip-text", tip);
  await expect(row).not.toContainText(/Calibration (unverified|invalid)/);                  // the permanent text label is gone
  return icon;
}

async function expectTooltip(page, icon, tip) {
  await icon.hover();
  await expect(portal(page)).toBeVisible();
  await expect(portal(page)).toHaveText(tip);
  await page.mouse.move(2, 2);
  await expect(portal(page)).toBeHidden();
  await icon.focus();                                                                          // keyboard focus shows the same tooltip
  await expect(portal(page)).toBeVisible();
  await expect(portal(page)).toHaveText(tip);
  await icon.evaluate((node) => node.blur());
  await expect(portal(page)).toBeHidden();
}

async function expectInert(page, row, icon) {
  const pressed = await row.getAttribute("aria-pressed");
  await icon.click();
  expect(await row.getAttribute("aria-pressed")).toBe(pressed);
  await icon.focus();
  await page.keyboard.press("Enter");
  await page.keyboard.press("Space");
  expect(await row.getAttribute("aria-pressed")).toBe(pressed);
}

test.describe("S6 UAT-003 calibration icon in the sidebars", () => {
  test.beforeEach(async ({ page }) => {
    await routeCalibration(page, { V1: BEN5K, I1: INVALID });
    await T.openTable(page, [T.SHORT]);
  });

  test("Table sidebar: icon after the name, approved tooltips on hover and focus, inert to click and keys, no overflow", async ({ page }) => {
    const v1 = page.locator('#wwTpChannelGroups tr.channel-row--toggle[data-channel-name="V1"]');
    const i1 = page.locator('#wwTpChannelGroups tr.channel-row--toggle[data-channel-name="I1"]');
    const icon = await expectIcon(v1, "unverified", TIP_BEN5K);
    await expectIcon(i1, "invalid", TIP_INVALID);
    await expect(v1.locator(".channel-name-text + .ww-source-calib-icon")).toHaveCount(1);       // immediately after the name and unit
    expect(await icon.evaluate((node) => getComputedStyle(node).color)).toBe("rgb(168, 106, 0)");   // amber
    expect(await i1.locator(".ww-source-calib-icon").evaluate((node) => getComputedStyle(node).color)).toBe("rgb(192, 57, 43)");   // red
    await expectTooltip(page, icon, TIP_BEN5K);
    await expectTooltip(page, i1.locator(".ww-source-calib-icon"), TIP_INVALID);
    await expectInert(page, v1, icon);
    const sidebar = page.locator("#wwTpSidebar");
    expect(await sidebar.evaluate((node) => node.scrollWidth <= node.clientWidth + 1)).toBe(true);
    // a channel without an authority carries no icon
    await expect(page.locator('#wwTpChannelGroups tr.channel-row--toggle[data-channel-kind="analog"] .ww-source-calib-icon')).toHaveCount(2);
  });

  test("the row's own click still toggles the channel (the icon guard is not a blanket stop)", async ({ page }) => {
    const v1 = page.locator('#wwTpChannelGroups tr.channel-row--toggle[data-channel-name="V1"]');
    const before = await v1.getAttribute("aria-pressed");
    await v1.locator(".channel-name-text").click();
    await expect.poll(() => v1.getAttribute("aria-pressed")).not.toBe(before);
  });

  test("a rename or colour redraw keeps the icon in both sidebars", async ({ page }) => {
    const sourceId = await page.evaluate(() => [...ww.sourceChannelsData.keys()][0]);
    await page.evaluate((id) => {
      wwSetChannelDisplayName(id, "V1", "Renamed V1");
      wwRefreshChannelSidebarRow(id, "V1");                           // the Waveform sidebar's targeted redraw
      wwTsbRefreshChannelRow(id, "V1", undefined);                    // the Table sidebar's, with only the row's own unit to go on
    }, sourceId);
    const table = page.locator('#wwTpChannelGroups tr.channel-row--toggle[data-channel-name="V1"]');
    await expect(table.locator(".channel-name-text")).toContainText("Renamed V1");
    await expectIcon(table, "unverified", TIP_BEN5K);
    const waveform = page.locator('#channelGroups tr.channel-row--toggle[data-channel-name="V1"]');
    await expect(waveform.locator(".channel-name-text")).toContainText("Renamed V1");
    await expectIcon(waveform, "unverified", TIP_BEN5K);
  });

  test("Waveform sidebar: same icon, tooltip and inert behaviour", async ({ page }) => {
    await page.locator("#mainNavWaveformBtn").click();
    const row = page.locator('#channelGroups tr.channel-row--toggle[data-channel-name="V1"]');
    await page.evaluate(() => document.querySelectorAll("#channelGroups details").forEach((node) => { node.open = true; }));
    const icon = await expectIcon(row, "unverified", TIP_BEN5K);
    await expect(row.locator(".channel-name-text + .ww-source-calib-icon")).toHaveCount(1);
    await expectTooltip(page, icon, TIP_BEN5K);
    await expectInert(page, row, icon);
  });
});

test("tooltip wording of the three reason paths", async ({ page }) => {
  await page.goto("/index.html");
  const texts = await page.evaluate(() => ({
    ben5k: wwSourceCalibrationTipText("unverified", "ben5k_absolute_calibration_unverified"),
    other: wwSourceCalibrationTipText("unverified", "some_other_reason"),
    none: wwSourceCalibrationTipText("unverified", null),
    invalid: wwSourceCalibrationTipText("invalid", "physical_calibration_invalid"),
    verified: wwSourceCalibrationBadgeHtml({ calibration_status: "verified" }),
    notAssessed: wwSourceCalibrationBadgeHtml({ calibration_status: null }),
  }));
  expect(texts.ben5k).toBe(TIP_BEN5K);
  expect(texts.other).toBe("Instrument calibration not verified.");
  expect(texts.none).toBe("Instrument calibration not verified.");
  expect(texts.invalid).toBe(TIP_INVALID);
  expect(texts.verified).toBe("");
  expect(texts.notAssessed).toBe("");
});

test("Waveform legend popover: icon after the name, tooltip above the popover, inert to click and keys", async ({ page }) => {
  await routeCalibration(page, { VA: BEN5K, VB: INVALID });
  await setupPaneScenario(page, { sources: 1, voltages: 3 });
  await expect(page.locator("#viewWaveform .ww-legend-item .ww-source-calib-icon")).toHaveCount(2);      // the compact legend strip
  await page.evaluate(() => wwOpenPaneLegendPopover(ww.panels.find((panel) => panel.channels.length)));
  const popup = page.locator(".ww-pane-legend-popover");
  await expect(popup).toBeVisible();
  const icons = popup.locator(".ww-pane-legend-name .ww-source-calib-icon");
  await expect(icons).toHaveCount(2);
  await expect(popup).not.toContainText(/Calibration (unverified|invalid)/);
  const first = icons.first();
  await expect(first).toHaveAttribute("aria-label", TIP_BEN5K);
  await expect(icons.nth(1)).toHaveAttribute("aria-label", TIP_INVALID);
  await expectTooltip(page, first, TIP_BEN5K);
  const layers = await page.evaluate(() => ({
    portal: Number(getComputedStyle(document.getElementById("wwInfoTipPortal")).zIndex),
    popover: Number(getComputedStyle(document.querySelector(".ww-pane-legend-popover")).zIndex),
  }));
  expect(layers.portal).toBeGreaterThan(layers.popover);
  const before = await page.evaluate(() => [...ww.displayed.keys()]);
  const keys = () => page.evaluate(() => [...ww.displayed.keys()]);
  await first.click();
  expect(await keys(), "click").toEqual(before);
  await first.focus();

  await page.keyboard.press("Enter");
  expect(await keys(), "enter").toEqual(before);
  await page.keyboard.press("Space");
  expect(await keys(), "space").toEqual(before);
  await expect(popup).toBeVisible();
  await readyPanes(page);
  await voltagePane(page);
});

// S6 UAT-004 -- only ONE tooltip at a time over the calibration icon. The owner saw the browser's native tooltip of the enclosing row ("Show <channel>
// column") on top of the icon's own tooltip. A native tooltip cannot be observed from a script, so the browser's own rule is asserted instead: a
// tooltip comes from the nearest element carrying a `title` attribute, and an EMPTY one means "no tooltip". The channel name keeps the row's tooltip.
const nativeTitleAt = (locator) => locator.evaluate((node) => {
  for (let el = node; el; el = el.parentElement) if (el.hasAttribute("title")) return el.getAttribute("title");
  return null;
});

test.describe("S6 UAT-004 one tooltip at a time", () => {
  test.beforeEach(async ({ page }) => {
    await routeCalibration(page, { V1: BEN5K, I1: INVALID });
    await T.openTable(page, [T.SHORT]);
  });

  test("Table sidebar: no native row tooltip over the icon; the channel name keeps it; the row's own title is untouched", async ({ page }) => {
    const row = page.locator('#wwTpChannelGroups tr.channel-row--toggle[data-channel-name="V1"]');
    const icon = row.locator(".ww-source-calib-icon");
    expect(await nativeTitleAt(icon)).toBe("");
    expect(await nativeTitleAt(icon.locator("svg"))).toBe("");
    const rowTitle = await row.getAttribute("title");
    expect(rowTitle).toMatch(/^(Show|Hide) .*V1 column$/);
    expect(await nativeTitleAt(row.locator(".channel-name-text"))).toBe(rowTitle);
    await icon.hover();
    await expect(portal(page)).toHaveText(TIP_BEN5K);
    await expect(icon).toHaveAttribute("aria-label", TIP_BEN5K);
    expect(await icon.getAttribute("tabindex")).toBe("0");
  });

  test("the empty title survives a rename / colour redraw and a row-label refresh, in both sidebars", async ({ page }) => {
    const sourceId = await page.evaluate(() => [...ww.sourceChannelsData.keys()][0]);
    await page.evaluate((id) => {
      wwSetChannelDisplayName(id, "V1", "Renamed V1");
      wwRefreshChannelSidebarRow(id, "V1");
      wwTsbRefreshChannelRow(id, "V1", undefined);
      wwSyncChannelBrowserDisplayState();
    }, sourceId);
    for (const group of ["#wwTpChannelGroups", "#channelGroups"]) {
      const row = page.locator(group + ' tr.channel-row--toggle[data-channel-name="V1"]');
      const icon = row.locator(".ww-source-calib-icon");
      await expect(icon).toHaveCount(1);
      expect(await nativeTitleAt(icon), group).toBe("");
      expect(await nativeTitleAt(row.locator(".channel-name-text")), group).toBe(await row.getAttribute("title"));
    }
  });

  test("Waveform sidebar: no native row tooltip over the icon; the channel name keeps it", async ({ page }) => {
    await page.locator("#mainNavWaveformBtn").click();
    await page.evaluate(() => document.querySelectorAll("#channelGroups details").forEach((node) => { node.open = true; }));
    const row = page.locator('#channelGroups tr.channel-row--toggle[data-channel-name="V1"]');
    const icon = row.locator(".ww-source-calib-icon");
    expect(await nativeTitleAt(icon)).toBe("");
    expect(await nativeTitleAt(row.locator(".channel-name-text"))).toBe(await row.getAttribute("title"));
    expect(await row.getAttribute("title")).toBeTruthy();
    await icon.hover();
    await expect(portal(page)).toHaveText(TIP_BEN5K);
  });
});

test("S6 UAT-004 legend strip and popover: the identity tip yields to the calibration tip, and returns over the rest of the item", async ({ page }) => {
  await routeCalibration(page, { VA: BEN5K, VB: INVALID });
  await setupPaneScenario(page, { sources: 1, voltages: 3 });
  const legendTip = page.locator(".ww-pane-legend-tip");
  const item = page.locator("#viewWaveform .ww-legend-item", { has: page.locator(".ww-source-calib-icon") }).first();
  const icon = item.locator(".ww-source-calib-icon");
  expect(await nativeTitleAt(icon)).toBe("");
  // mouse: over the label the identity tip; over the icon only the calibration tip; back over the label the identity tip again
  await item.locator(".ww-legend-label").hover({ position: { x: 3, y: 3 } });
  await expect(legendTip).toBeVisible();
  await expect(portal(page)).toBeHidden();
  await icon.hover();
  await expect(portal(page)).toBeVisible();
  await expect(portal(page)).toHaveText(TIP_BEN5K);
  await expect(legendTip).toHaveCount(0);
  await item.locator(".ww-legend-label").hover({ position: { x: 3, y: 3 } });
  await expect(legendTip).toBeVisible();
  await expect(portal(page)).toBeHidden();
  // keyboard: the toggle shows the identity tip; the icon replaces it with the calibration tip; leaving the icon restores the identity tip
  await item.locator("[data-legend-toggle]").focus();
  await expect(legendTip).toBeVisible();
  await icon.focus();
  await expect(portal(page)).toBeVisible();
  await expect(legendTip).toHaveCount(0);
  await item.locator("[data-legend-toggle]").focus();
  await expect(legendTip).toBeVisible();
  await expect(portal(page)).toBeHidden();
  // channel activation is unchanged: the row's toggle still works, the icon still does not toggle
  const before = await page.evaluate(() => [...ww.displayed.keys()]);
  await icon.click();
  expect(await page.evaluate(() => [...ww.displayed.keys()])).toEqual(before);
  await page.mouse.move(2, 2);
  // popover: no identity tip, no native title over the icon, one tooltip
  await page.evaluate(() => wwOpenPaneLegendPopover(ww.panels.find((panel) => panel.channels.length)));
  const popup = page.locator(".ww-pane-legend-popover");
  await expect(popup).toBeVisible();
  const popIcon = popup.locator(".ww-pane-legend-name .ww-source-calib-icon").first();
  expect(await nativeTitleAt(popIcon)).toBe("");
  await popIcon.hover();
  await expect(portal(page)).toHaveText(TIP_BEN5K);
  await expect(legendTip).toHaveCount(0);
});

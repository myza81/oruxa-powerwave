// Adaptive height of a lone waveform pane (owner decision, Waveform floating cards refinement). Separate from the floating-card spec
// so the two patches stay independent: a lone analog pane fills the room left in the scroll area, a manual height always wins, and two or
// more panes / Time Groups keep the existing sizing.
const { test, expect } = require("./support/test");
const path = require("path");

test.setTimeout(180000);
const FIXTURES = path.join(__dirname, "..", "backend", "tests", "fixtures", "comtrade");

async function uploadRecording(page, stem) {
  await page.locator("#wwRdUploadBtn").click();
  await expect(page.locator("#uploadModalOverlay")).toBeVisible();
  await page.locator("#uploadModalFile_0").setInputFiles(path.join(FIXTURES, stem + ".cfg"));
  await page.locator("#uploadModalFile_1").setInputFiles(path.join(FIXTURES, stem + ".dat"));
  await page.locator("#uploadModalSubmitBtn").click();
  await page.locator("#uploadModalOverlay").waitFor({ state: "hidden" });
}

// Opens the Waveform page with the first recording's channels displayed. `copies` extra recordings make the sidebar long.
async function openWaveform(page, { copies = 1 } = {}) {
  await page.goto("/index.html");
  await page.locator("#mainNavRecordingDetailsBtn").click();
  for (let i = 0; i < copies; i++) await uploadRecording(page, "disturbance_record_multibay");
  await page.locator("#wwRdExpandAll").click();
  await page.locator("#wwRdRecordingList .ww-rd-recording-item").first().click();
  await page.locator("#wwRdViewWaveformBtn").click();
  await expect(page.locator("#workspaceRow")).toBeVisible();
  if (copies > 1) await page.locator("#channelsPanel button:has-text('Expand all')").click();
  // Re-query after every click: the first click re-renders the sidebar and detaches handles taken from .all().
  for (let i = 0; i < 8; i++) {
    const buttons = page.locator("#channelsPanel button:has-text('Show all')");
    const before = await buttons.count();
    if (before === 0) break;
    await buttons.first().click();
    // synchronise on the effect (one group fewer offers "Show all"), not on a fixed sleep: a click that lands during the sidebar re-render is detected and repeated
    await expect(buttons, "the click took effect").toHaveCount(before - 1).catch(() => {});
    if (copies > 1) break;   // the extra recordings only need to exist in the sidebar
  }
  await page.locator(".ww-tg-panels .js-plotly-plot").first().waitFor({ state: "attached", timeout: 30000 });
  // every plot and the ruler have their Plotly layout before anything is measured
  await page.waitForFunction(() => {
    const plots = document.querySelectorAll(".ww-tg-panels .js-plotly-plot"), ruler = document.querySelector(".ww-tg-ruler-chart");
    return plots.length > 0 && Array.from(plots).every((g) => g._fullLayout) && !!(ruler && ruler._fullLayout);
  }, null, { timeout: 30000 });
  await page.waitForTimeout(1500);   // the accepted settle for the layout transitions that follow is unchanged
}

// Drag the splitter by dx pixels from wherever it currently is; returns once the mouse is released.
async function dragHandle(page, dx, { handle = "#workspaceSplitHandle", hold = false } = {}) {
  const hb = await page.locator(handle).boundingBox();
  const x = hb.x + hb.width / 2, y = hb.y + hb.height * 0.3;
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(x + dx / 2, y, { steps: 4 });
  await page.mouse.move(x + dx, y, { steps: 4 });
  if (!hold) { await page.mouse.up(); await page.waitForTimeout(700); }
}
const groupBtn = (page, verb, group) => page.locator(`#channelsPanel button[aria-label="${verb} all ${group} channels"]`);
const paneLayout = page => page.evaluate(() => {
  const area = document.getElementById("activeViewArea");
  const body = document.getElementById("mainWorkspaceBody").getBoundingClientRect();
  const ruler = document.querySelector("#viewWaveform .ww-tg-ruler").getBoundingClientRect();
  return {
    chartH: ww.panels.map(p => Math.round(p.chartEl.getBoundingClientRect().height)),
    manual: ww.panels.map(p => ww.panelHeights.has(p.groupKey)),
    stored: ww.panelHeights.size,
    overflow: area.scrollHeight - area.clientHeight,
    blank: body.bottom - 1 - ruler.bottom,
    svgDelta: ww.panels.map(p => Math.round(+p.chartEl.querySelector("svg.main-svg").getAttribute("height") - p.chartEl.getBoundingClientRect().height)),
  };
});
const countPlotlyResizes = async page => {
  await page.evaluate(() => { window.__resizes = 0; const f = Plotly.Plots.resize; Plotly.Plots.resize = function () { window.__resizes++; return f.apply(this, arguments); }; });
};
const resizes = page => page.evaluate(() => window.__resizes);

for (const [width, height] of [[1366, 768], [1920, 1080], [1280, 720]]) {
  test(`WF adaptive ${width}x${height}: a lone pane fills the card to the dock; two panes keep the default; one resize per transition`, async ({ page }) => {
    await page.setViewportSize({ width, height });
    await openWaveform(page);
    let l = await paneLayout(page);
    expect(l.chartH, "two panes: default heights").toEqual([260, 260]);
    await countPlotlyResizes(page);
    await groupBtn(page, "Hide", "Current").click();
    await page.waitForTimeout(1500);
    l = await paneLayout(page);
    expect(l.chartH[0], "lone pane is taller than the default").toBeGreaterThan(260);
    expect(l.overflow, "no scrolling introduced").toBeLessThanOrEqual(0);
    expect(l.blank, "no blank card area below the dock").toBeLessThanOrEqual(2.5);
    expect(l.blank).toBeGreaterThanOrEqual(0);
    expect(l.manual, "the fitted height is not a manual height").toEqual([false]);
    expect(l.stored).toBe(0);
    expect(l.svgDelta, "Plotly drew at the container height").toEqual([0]);
    expect(await resizes(page), "exactly one Plotly resize for the transition").toBe(1);
    await groupBtn(page, "Show", "Current").click();
    await page.waitForTimeout(1500);
    l = await paneLayout(page);
    expect(l.chartH, "back to two panes: both default").toEqual([260, 260]);
    expect(l.stored).toBe(0);
  });
}

test("WF adaptive: a manual pane height always wins, through window resize, a second pane and back", async ({ page }) => {
  await page.setViewportSize({ width: 1366, height: 768 });
  await openWaveform(page);
  await groupBtn(page, "Hide", "Current").click();
  await page.waitForTimeout(1500);
  const fitted = (await paneLayout(page)).chartH[0];
  const hb = await page.locator(".ww-panel .ww-resize-handle").first().boundingBox();
  const x = hb.x + hb.width / 2, y = hb.y + hb.height / 2;
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(x, y - 30, { steps: 4 });
  await page.mouse.move(x, y - 60, { steps: 4 });
  await page.mouse.up();
  await page.waitForTimeout(800);
  let l = await paneLayout(page);
  expect(l.manual).toEqual([true]);
  expect(Math.abs(fitted - l.chartH[0] - 60)).toBeLessThanOrEqual(3);
  const manual = l.chartH[0];
  await page.setViewportSize({ width: 1366, height: 900 });
  await page.waitForTimeout(900);
  expect((await paneLayout(page)).chartH, "window resize does not override it").toEqual([manual]);
  await groupBtn(page, "Show", "Current").click();
  await page.waitForTimeout(1500);
  l = await paneLayout(page);
  expect(l.chartH.slice().sort()).toEqual([260, manual].sort());
  await groupBtn(page, "Hide", "Current").click();
  await page.waitForTimeout(1500);
  expect((await paneLayout(page)).chartH, "alone again: still the manual height").toEqual([manual]);
});

test("WF adaptive: the lone pane follows the window height, ignores horizontal sidebar drags, and never loops", async ({ page }) => {
  await page.setViewportSize({ width: 1366, height: 768 });
  await openWaveform(page);
  await groupBtn(page, "Hide", "Current").click();
  await page.waitForTimeout(1500);
  const at768 = (await paneLayout(page)).chartH[0];
  const heights = [];
  for (const h of [900, 700, 800, 768]) {
    await page.setViewportSize({ width: 1366, height: h });
    await page.waitForTimeout(800);
    const l = await paneLayout(page);
    expect(l.overflow, `overflow at ${h}`).toBeLessThanOrEqual(0);
    expect(l.blank, `blank at ${h}`).toBeLessThanOrEqual(2.5);
    heights.push(l.chartH[0]);
  }
  expect(heights[0]).toBeGreaterThan(heights[1]);
  expect(heights[3], "back at 768: the same fitted height as before").toBe(at768);
  // horizontal sidebar drag: width only, so heights are untouched, and every plot is resized once per frame as before
  const before = (await paneLayout(page)).chartH[0];
  await dragHandle(page, 120);
  const after = await paneLayout(page);
  expect(after.chartH[0]).toBe(before);
  expect(after.overflow).toBeLessThanOrEqual(0);
  // idempotent: asking again changes nothing and redraws nothing
  await countPlotlyResizes(page);
  const changed = await page.evaluate(() => wwSyncAdaptivePaneHeights());
  expect(changed).toBe(false);
  expect(await resizes(page)).toBe(0);
});

test("WF adaptive: Split View, Separate mode, A/B cursors and zoom keep their values and the fit", async ({ page }) => {
  await page.setViewportSize({ width: 1366, height: 768 });
  await openWaveform(page);
  await page.locator("#wwZoomXInBtn").click();
  await page.waitForTimeout(600);
  await page.locator("#wwCursorModeBtn").click();
  const plot = page.locator(".ww-tg-panels .js-plotly-plot").first();
  const bb = await plot.boundingBox();
  const area = await plot.evaluate(gd => { const s = gd._fullLayout._size; return { l: s.l, w: s.w, t: s.t, h: s.h }; });
  const y = bb.y + area.t + area.h / 2;
  await page.mouse.click(bb.x + area.l + area.w * 0.3, y);
  await page.waitForTimeout(400);
  await page.mouse.click(bb.x + area.l + area.w * 0.6, y);
  await page.waitForTimeout(700);
  const snap = () => page.evaluate(() => ({
    a: document.querySelector(".ww-tg-cursor-readout-value--a")?.textContent.trim(), b: document.querySelector(".ww-tg-cursor-readout-value--b")?.textContent.trim(),
    range: document.querySelector(".ww-tg-panels .js-plotly-plot")._fullLayout.xaxis.range.slice(), viewport: { start: ww.viewport.start, end: ww.viewport.end },
  }));
  const before = await snap();
  await groupBtn(page, "Hide", "Current").click();
  await page.waitForTimeout(1500);
  let l = await paneLayout(page);
  expect(l.overflow).toBeLessThanOrEqual(0);
  expect(l.blank).toBeLessThanOrEqual(2.5);
  expect(await snap(), "cursor values, zoom range and viewport unchanged by the height change").toEqual(before);
  await page.locator("#wwSplitViewBtn").click();
  await page.waitForTimeout(1800);
  l = await paneLayout(page);
  expect(l.overflow, "Split View").toBeLessThanOrEqual(0);
  expect(l.blank, "Split View").toBeLessThanOrEqual(2.5);
  expect(await page.evaluate(() => document.getElementById("mainWorkspaceBody").contains(document.querySelector(".ww-split-table-pane")))).toBe(true);
  await page.locator("#wwSplitViewBtn").click();
  await page.waitForTimeout(1000);
  // Separate mode: one lane fills, many lanes keep the 140px default
  await page.locator("#layoutModeSeparateBtn").click();
  await page.waitForTimeout(1500);
  l = await paneLayout(page);
  expect(l.chartH.length).toBe(3);
  expect(l.chartH.every(h => h === 140)).toBe(true);
});

test("WF adaptive: the sizing is one idempotent function on the existing height path and never writes the stored manual heights", async ({ page }) => {
  await page.goto("/index.html");
  const html = (await (await page.request.get("/index.html")).text()).split(String.fromCharCode(13, 10)).join(String.fromCharCode(10));
  const start = html.indexOf("function wwAdaptiveSinglePaneHeight()");
  const end = html.indexOf("function wwChannelKey(sourceId, channelName)");
  expect(start).toBeGreaterThan(0);
  expect(end).toBeGreaterThan(start);
  const body = html.slice(start, end);
  expect(body).not.toMatch(/panelHeights\.(set|delete|clear)/);   // adaptive heights are never recorded as manual
  expect(body).toContain("ww.panelHeights.has(");              // a manual height always wins
  expect(body).toContain("wwResizePanelPlot(panel)");           // the existing per-panel resize, no new Plotly call
  expect(body).not.toMatch(/Plotly\.(newPlot|react|relayout)/);
  expect(body).not.toMatch(/ResizeObserver|addEventListener|setInterval|setTimeout|requestAnimationFrame/);
  // the three existing hook points
  expect(html).toContain("wwSyncAdaptivePaneHeights({ resize: false });");
  expect(html).toContain("wwSyncAdaptivePaneHeights();\n            const colors = wwThemeColors();");
  // the manual-drag path and the stored-height helpers keep their original text
  expect(html).toContain("ww.panelHeights.set(panel.groupKey, clamped);");
  expect(html).toContain("const WW_DEFAULT_PANEL_HEIGHT = { grouped: 260, separate: 140, custom: 260 };");
});

test("WF adaptive: dragging the handle of an adaptive pane taller than the 600px manual ceiling does not snap it", async ({ page }) => {
  await page.setViewportSize({ width: 1920, height: 1080 });
  await openWaveform(page);
  await groupBtn(page, "Hide", "Current").click();
  await page.waitForTimeout(1500);
  const height = () => page.evaluate(() => Math.round(ww.panels[0].chartEl.getBoundingClientRect().height));
  const start = await height();
  expect(start, "the adaptive height exceeds the manual ceiling at 1080p").toBeGreaterThan(600);
  const hb = await page.locator(".ww-panel .ww-resize-handle").first().boundingBox();
  const x = hb.x + hb.width / 2, y = hb.y + hb.height / 2;
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(x, y + 1, { steps: 1 });
  await page.waitForTimeout(80);
  expect(await height(), "first pointer move does not snap down to 600").toBeGreaterThanOrEqual(start - 1);
  await page.mouse.move(x, y - 20, { steps: 6 });
  await page.mouse.up();
  await page.waitForTimeout(700);
  expect(Math.abs(start - (await height()) - 20)).toBeLessThanOrEqual(2);
  expect((await paneLayout(page)).manual).toEqual([true]);
  // a normal (<= 600px) pane keeps the original range: it cannot be dragged beyond 600
  await page.setViewportSize({ width: 1366, height: 768 });
  await page.waitForTimeout(900);
  await groupBtn(page, "Show", "Current").click();
  await page.waitForTimeout(1500);
});

test("WF adaptive: Callout anchors are re-placed on the new plot geometry when the pane height changes", async ({ page }) => {
  await page.setViewportSize({ width: 1366, height: 768 });
  await openWaveform(page);
  await groupBtn(page, "Hide", "Current").click();
  await page.waitForTimeout(1500);
  const id = await page.evaluate(async () => {
    const panel = ww.panels[0], channel = panel.channels[0], before = new Set(ww.annotations.keys());
    await wwCreateCalloutFromClick(panel, channel, 0.005);
    const created = [...ww.annotations.keys()].find(key => !before.has(key));
    wwEndAnnotationEdit(created, true);
    return created;
  });
  await page.waitForTimeout(600);
  const offset = () => page.evaluate(annotationId => {
    const gd = ww.panels[0].chartEl, fl = gd._fullLayout, a = ww.annotations.get(annotationId).data;
    const marker = document.querySelector(`#wwCalloutConnectorLayer [data-annotation-id="${CSS.escape(annotationId)}"] .ww-callout-anchor-marker`).getBoundingClientRect();
    const expected = gd.getBoundingClientRect().y + fl.yaxis._offset + fl.yaxis.d2p(a.anchorValue);
    return Math.abs(marker.y + marker.height / 2 - expected);
  }, id);
  expect(await offset()).toBeLessThan(1.5);
  await groupBtn(page, "Show", "Current").click();           // lone pane -> two panes: the pane shrinks to 260
  await page.waitForTimeout(1500);
  expect(await offset(), "after the pane shrinks").toBeLessThan(1.5);
  await groupBtn(page, "Hide", "Current").click();           // and back: the pane expands again
  await page.waitForTimeout(1500);
  expect(await offset(), "after the pane expands").toBeLessThan(1.5);
});

test("WF adaptive: the first display of a lone pane ends fitted without ever scrolling", async ({ page }) => {
  await page.setViewportSize({ width: 1366, height: 768 });
  await page.goto("/index.html");
  await page.locator("#mainNavRecordingDetailsBtn").click();
  await page.locator("#wwRdUploadBtn").click();
  await page.locator("#uploadModalFile_0").setInputFiles(path.join(FIXTURES, "synth_playback.cfg"));
  await page.locator("#uploadModalFile_1").setInputFiles(path.join(FIXTURES, "synth_playback.dat"));
  await page.locator("#uploadModalSubmitBtn").click();
  await page.locator("#uploadModalOverlay").waitFor({ state: "hidden" });
  await page.locator("#wwRdExpandAll").click();
  await page.locator("#wwRdRecordingList .ww-rd-recording-item").first().click();
  await page.locator("#wwRdViewWaveformBtn").click();
  await expect(page.locator("#workspaceRow")).toBeVisible();
  await page.evaluate(() => { window.__maxOverflow = 0; window.__poll = setInterval(() => { const a = document.getElementById("activeViewArea"); window.__maxOverflow = Math.max(window.__maxOverflow, a.scrollHeight - a.clientHeight); }, 30); });
  await groupBtn(page, "Show", "Voltage").click();
  await page.locator(".ww-tg-panels .js-plotly-plot").first().waitFor({ state: "attached", timeout: 30000 });
  await page.waitForTimeout(2500);
  const maxOverflow = await page.evaluate(() => { clearInterval(window.__poll); return window.__maxOverflow; });
  const l = await paneLayout(page);
  expect(l.chartH[0]).toBeGreaterThan(260);
  expect(l.overflow).toBeLessThanOrEqual(0);
  expect(l.blank).toBeLessThanOrEqual(2.5);
  expect(maxOverflow, "no transient scrollbar while the pane was first drawn and fitted").toBeLessThanOrEqual(0);
});

// D3-S3 Hardening, finding C (independent review): a native index extent of zero width (coordinate_start === coordinate_end) -- a single-sample recording, or
// every index equal -- must be displayable. Real backend, ingestion gate OPEN (playwright.d3s3.config.js). FIXTURES are synthetic (DEC-222).
//   * the NATIVE extent stays exactly what the file holds (one coordinate) in the header, Recording Details and ww.sourceBounds, and the sample count is the real one;
//   * the VIEWPORT is a separate, display-only window around it, so the axis can be drawn, zoomed and panned; nothing in it is data, an interval or a rate;
//   * every sample is drawn (a single sample as a marker), the cursor reads it back deterministically, and the Y axis fits it.
const { test, expect } = require("./support/test");
const { BACKEND_PORT } = require("./support/relay_import_helpers");
const { createIndexRecording, createIndexExcelRecording } = require("./support/d3s3_index_csv");

test.skip(process.env.D3S3_GATE_OPEN !== "1", "needs the ingestion gate open (playwright.d3s3.config.js)");

test.beforeEach(async ({ page }) => {
  await page.route("**/config.js", (route) => route.fulfill({
    contentType: "application/javascript",
    body: `window.POWERWAVE_CONFIG = { apiBaseUrl: "http://127.0.0.1:${BACKEND_PORT}", environment: "development", buildVersion: "local", featureFlags: { rmsDisplay: true } };`,
  }));
});

const waitPanels = (page, count) => expect.poll(() => page.evaluate(() => ww.panels.filter((p) => p.plotlyReady).length)).toBe(count);

async function show(page, sourceId, channel) {
  await page.locator("#mainNavWaveformBtn").click();
  const details = page.locator(`#channelGroups details.source-recording[data-source-id="${sourceId}"]`);
  if (!(await details.evaluate((el) => el.open))) await details.locator(":scope > summary").click();
  await page.locator(`tr.channel-row--toggle[data-source-id="${sourceId}"][data-channel-name="${channel}"]`).click();
}

async function openRecording(page, csv) {
  await page.setViewportSize({ width: 1500, height: 900 });
  await page.goto("/index.html");
  const { sourceId, summary } = await createIndexRecording(page, { csv });
  await page.reload();
  await expect(page.locator("#wwRdRecordingList .ww-rd-recording-item").first()).toBeVisible({ timeout: 8000 });
  const channel = await page.evaluate((sid) => fetch(apiBaseUrl() + `/api/v1/workspaces/${currentWorkspaceId()}/sources/${sid}/channels`).then((r) => r.json()).then((p) => p.analog_channels[0].name), sourceId);
  return { sourceId, summary, channel };
}

const state = (page, sourceId) => page.evaluate((sid) => {
  const group = wwTimeGroupIdForDisplaySourceId(sid);
  const panel = ww.panels[0];
  const trace = panel && panel.chartEl && panel.chartEl.data && panel.chartEl.data[0];
  const layout = panel && panel.chartEl && panel.chartEl.layout;
  return {
    native: ww.sourceBounds.get(sid) || null,
    workspace: ww.workspaceBounds, viewport: ww.viewport, group: wwDeriveTimeGroupBounds(group),
    header: wwTimeGroupHeaderText(group, [group]).meta,
    mode: trace ? trace.mode : null, count: trace ? trace.x.length : 0,
    xRange: layout && layout.xaxis ? layout.xaxis.range : null, yRange: layout && layout.yaxis ? layout.yaxis.range : null,
    // scattergl draws on a canvas, so what is drawn is read from the trace Plotly resolved, and where it lands from the axis
    marker: panel && panel.chartEl && panel.chartEl._fullData ? panel.chartEl._fullData[0].mode.includes("markers") && panel.chartEl._fullData[0].marker.size > 0 : false,
    pixelX: panel && panel.chartEl && panel.chartEl._fullLayout && trace ? panel.chartEl._fullLayout.xaxis.l2p(trace.x[0]) : null,
    plotWidth: panel && panel.chartEl && panel.chartEl._fullLayout ? panel.chartEl._fullLayout.xaxis._length : null,
  };
}, sourceId);

const SINGLE = "Index,IA,VA\n5000,1.5,2.0\n";
const EQUAL = "Index,IA,VA\n7,1.0,2.0\n7,2.0,3.0\n7,3.0,4.0\n";

test("a single-sample recording is displayed: its native extent is one coordinate, its viewport a separate display window, and its sample is drawn", async ({ page }) => {
  const { sourceId, summary, channel } = await openRecording(page, SINGLE);
  expect(summary.sample_count).toBe(1);
  await show(page, sourceId, channel);
  await waitPanels(page, 1);
  const s = await state(page, sourceId);
  expect(s.native).toEqual({ start: 5000, end: 5000 });                     // native: exactly what the file holds
  expect(s.header).toBe("Sample index · 5000 · 1 source");
  expect(s.viewport.start).toBeLessThan(5000);                              // viewport: display only
  expect(s.viewport.end).toBeGreaterThan(5000);
  expect(s.workspace).toEqual(s.viewport);
  expect(s.group).toEqual(s.viewport);
  expect(s.count).toBe(1);
  expect(s.mode).toContain("markers");                                      // a line through one point draws nothing
  expect(s.marker).toBe(true);
  expect(s.pixelX).toBeGreaterThan(0);                                      // and the sample lands inside the plot area
  expect(s.pixelX).toBeLessThan(s.plotWidth);
  expect(s.xRange[0]).toBeLessThan(5000);
  expect(s.xRange[1]).toBeGreaterThan(5000);
  expect(s.yRange[0]).toBeLessThan(1.5);                                    // the Y axis fits the lone value
  expect(s.yRange[1]).toBeGreaterThan(1.5);
});

test("Recording Details states the single coordinate and the real sample count", async ({ page }) => {
  const { sourceId, channel } = await openRecording(page, SINGLE);
  await show(page, sourceId, channel);
  await waitPanels(page, 1);
  const rows = await page.evaluate((sid) => {
    const s = wwRdState.sources.find((x) => x.source_id === sid);
    const probe = document.createElement("div");
    probe.innerHTML = wwRdIndexRows(s, (label, value, _x, title) => `<div data-label="${label}" data-title="${title || ""}">${value}</div>`);
    return Array.from(probe.children, (el) => [el.dataset.label, el.textContent]);
  }, sourceId);
  expect(rows).toEqual([["Samples", "1"], ["Index range", "5000"]]);
});

test("zoom and pan on a single-sample recording keep a valid window around the sample and never alter its native extent", async ({ page }) => {
  const { sourceId, channel } = await openRecording(page, SINGLE);
  await show(page, sourceId, channel);
  await waitPanels(page, 1);
  const group = await page.evaluate((sid) => wwTimeGroupIdForDisplaySourceId(sid), sourceId);
  const before = await state(page, sourceId);
  for (const direction of ["in", "in", "out", "out", "out"]) {
    await page.evaluate(([g, d]) => wwStepZoomX(g, d), [group, direction]);
    const now = await state(page, sourceId);
    expect(now.viewport.start).toBeLessThan(now.viewport.end);
    expect(now.viewport.start).toBeLessThanOrEqual(5000);
    expect(now.viewport.end).toBeGreaterThanOrEqual(5000);
    expect(now.native).toEqual({ start: 5000, end: 5000 });
    expect(now.count).toBe(1);
  }
  const after = await state(page, sourceId);
  expect(after.viewport).toEqual(before.viewport);                          // zoom out stops at the display window, as at any full extent
  // a pan stays inside the display window with its width, and the slider reads the NATIVE extent as "Full"
  const panned = await page.evaluate((g) => wwClampPanWindowToTimeGroup(g, 5000.2, 5000.7), group);
  expect(panned.start).toBeLessThan(panned.end);
  expect(panned.start).toBeGreaterThanOrEqual(before.viewport.start);
  expect(panned.end).toBeLessThanOrEqual(before.viewport.end);
  expect(panned.end - panned.start).toBeCloseTo(0.5, 9);
  await expect(page.locator(".ww-tg-slider-label-range").first()).toContainText(/^Full: 5000 · Visible: /);
  await page.evaluate(() => wwResetTimeView());
  expect((await state(page, sourceId)).viewport).toEqual(before.viewport);
});

test("a cursor on a single-sample recording reads the sample back", async ({ page }) => {
  const { sourceId, channel } = await openRecording(page, SINGLE);
  await show(page, sourceId, channel);
  await waitPanels(page, 1);
  const read = await page.evaluate(async ([sid, name]) => {
    const response = await fetch(apiBaseUrl() + `/api/v1/workspaces/${currentWorkspaceId()}/sources/${sid}/cursor-values`, {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ cursor_a_time: 5000, cursor_b_time: 5000.3, analog_channel_names: [name], digital_channel_names: [] }),
    });
    const body = await response.json();
    return [body.cursor_a.sample_time, body.channels[0].a_value, body.cursor_b.sample_time, body.channels[0].b_value];
  }, [sourceId, channel]);
  // at the coordinate the sample reads back; away from it the cursor is outside the recording and reads nothing (the existing rule: never extrapolated)
  expect(read).toEqual([5000, 1.5, null, null]);
});

test("the cursor overlay on a single-sample recording: A at the coordinate reads the sample, off it reads nothing, and the default positions never read a wrong value", async ({ page }) => {
  const { sourceId, channel } = await openRecording(page, SINGLE);
  await show(page, sourceId, channel);
  await waitPanels(page, 1);
  const cell = (which) => page.locator(`tr.channel-row--toggle[data-source-id="${sourceId}"][data-channel-name="${channel}"] .cur-value--${which}`);
  await page.locator("#wwCursorModeBtn").click();
  // the default A/B positions are inside the display window, generally off the one coordinate: a value is either the sample or nothing, never invented
  await expect.poll(async () => (await cell("a").textContent()).trim()).toMatch(/^(—|1\.5)$/);
  const defaults = [(await cell("a").textContent()).trim(), (await cell("b").textContent()).trim()];
  for (const reading of defaults) expect(["—", "1.5"]).toContain(reading);
  await page.evaluate(async ([sid]) => {
    const group = wwTimeGroupIdForDisplaySourceId(sid);
    const state = wwTimeGroupCursorState(group);
    state.a.visible = true; state.a.time = 5000;
    state.b.visible = true; state.b.time = 5000.3;
    wwUpdateAllCursorOverlays();
    await Promise.all(Array.from(wwSourceIdsForTimeGroup(group), (id) => wwFetchCursorValuesForSource(id)));
  }, [sourceId]);
  await expect.poll(async () => (await cell("a").textContent()).trim()).toBe("1.5");        // on the coordinate: the sample
  await expect.poll(async () => (await cell("b").textContent()).trim()).toBe("—");          // off it: outside the recording, never extrapolated
  await expect(page.locator(".ww-tg-cursor-readout-value--a").first()).toHaveText("5000");
  await expect(page.locator(".ww-tg-cursor-readout-value--delta").first()).toHaveText("0.3");
  test.info().annotations.push({ type: "default-cursor-readings", description: JSON.stringify(defaults) });
});

test("every sample sharing one index is displayed: one native coordinate, the real count, repeats resolved deterministically", async ({ page }) => {
  const { sourceId, summary, channel } = await openRecording(page, EQUAL);
  expect(summary.sample_count).toBe(3);
  await show(page, sourceId, channel);
  await waitPanels(page, 1);
  const s = await state(page, sourceId);
  expect(s.native).toEqual({ start: 7, end: 7 });
  expect(s.header).toBe("Sample index · 7 · 1 source");
  expect(s.count).toBe(3);                                                  // every sample is kept, none merged
  expect(s.viewport.start).toBeLessThan(7);
  expect(s.viewport.end).toBeGreaterThan(7);
  expect(s.marker).toBe(false);                                             // three different values at one index: a vertical line, no markers needed
  expect(s.pixelX).toBeGreaterThan(0);
  expect(s.pixelX).toBeLessThan(s.plotWidth);
  const looked = await page.evaluate(async ([sid, name]) => {
    const at = async (t) => {
      const body = await (await fetch(apiBaseUrl() + `/api/v1/workspaces/${currentWorkspaceId()}/sources/${sid}/cursor-values`, {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ cursor_a_time: t, analog_channel_names: [name], digital_channel_names: [] }),
      })).json();
      return [body.cursor_a.sample_time, body.channels[0].a_value];
    };
    return [await at(7), await at(7), await at(7.2)];
  }, [sourceId, channel]);
  expect(looked[0]).toEqual(looked[1]);                                     // deterministic
  expect(looked[0][0]).toBe(7);
  expect(looked[2]).toEqual([null, null]);                                  // off the coordinate: outside the recording, never extrapolated
});

test("an Excel workbook with one row is displayed the same way", async ({ page }) => {
  await page.setViewportSize({ width: 1500, height: 900 });
  await page.goto("/index.html");
  const { sourceId } = await createIndexExcelRecording(page, { rows: [[42, 3.25]] });
  await page.reload();
  await expect(page.locator("#wwRdRecordingList .ww-rd-recording-item").first()).toBeVisible({ timeout: 8000 });
  const channel = await page.evaluate((sid) => fetch(apiBaseUrl() + `/api/v1/workspaces/${currentWorkspaceId()}/sources/${sid}/channels`).then((r) => r.json()).then((p) => p.analog_channels[0].name), sourceId);
  await show(page, sourceId, channel);
  await waitPanels(page, 1);
  const s = await state(page, sourceId);
  expect(s.native).toEqual({ start: 42, end: 42 });
  expect(s.header).toBe("Sample index · 42 · 1 source");
  expect(s.marker).toBe(true);
});

test("a recording with a real extent is displayed exactly as before (no padding, a line)", async ({ page }) => {
  const { sourceId, channel } = await openRecording(page, "Index,IA,VA\n10,1.0,2.0\n11,2.0,3.0\n13,1.5,1.0\n");
  await show(page, sourceId, channel);
  await waitPanels(page, 1);
  const s = await state(page, sourceId);
  expect(s.native).toEqual({ start: 10, end: 13 });
  expect(s.viewport).toEqual({ start: 10, end: 13 });
  expect(s.header).toBe("Sample index · 10–13 · 1 source");
  expect(s.mode).toBe("lines");
});

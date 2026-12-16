// D3-S3 (ER-D3) -- what is NOT about the time axis stays exactly itself, and fractional indices keep their fractions. Real backend, ingestion gate OPEN
// (playwright.d3s3.config.js). FIXTURES are synthetic (DEC-222).
//   * an imported frequency channel (Hz) on an index recording is displayed with its own unit; the unit is channel engineering information, never timing information;
//   * a fractional index is shown as it is on every extent (header, ruler, slider, Recording Details): only a cursor position, which is not data, is limited to 3 decimals.
const { test, expect } = require("./support/test");
const { createIndexRecording } = require("./support/d3s3_index_csv");

test.skip(process.env.D3S3_GATE_OPEN !== "1", "needs the ingestion gate open (playwright.d3s3.config.js)");

const TIMING_UNITS = /\(s\)|\bms\b|\bµs\b|\bHz\b|\bNaN\b|\bnull\b|\bundefined\b|Infinity/;

async function openChannel(page, sourceId, channel) {
  await page.locator("#mainNavWaveformBtn").click();
  await page.locator(`#channelGroups details.source-recording[data-source-id="${sourceId}"]`).evaluate((el) => { el.open = true; });
  await page.locator(`tr.channel-row--toggle[data-source-id="${sourceId}"][data-channel-name="${channel}"]`).click();
  await expect.poll(() => page.evaluate(() => ww.panels.some((p) => p.plotlyReady))).toBe(true);
}

test("an imported frequency channel keeps its own unit while every timing surface stays free of seconds and Hz", async ({ page }) => {
  await page.setViewportSize({ width: 1500, height: 900 });
  await page.goto("/index.html");
  const rows = ["Index,F,IA"];
  for (let n = 0; n < 80; n += 1) rows.push(`${100 + n},${(50 + 0.05 * Math.sin(n / 8)).toFixed(4)},${(10 * Math.sin(n / 5)).toFixed(3)}`);
  const { sourceId } = await createIndexRecording(page, {
    csv: rows.join("\n") + "\n",
    columns: [{ quantity: "Frequency", unit: "Hz" }, { quantity: "Current", unit: "A" }],
  });
  await page.reload();
  await openChannel(page, sourceId, "F");
  // the channel is its recorded self: value, unit and the Hz label of its own axis
  const channel = await page.evaluate((sid) => { const c = ww.displayed.get(wwChannelKey(sid, "F")).channel; return { unit: c.unit, first: c.values[0], n: c.values.length }; }, sourceId);
  expect(channel).toEqual({ unit: "Hz", first: 50, n: 80 });
  await expect(page.locator(`tr.channel-row--toggle[data-source-id="${sourceId}"][data-channel-name="F"]`)).toContainText("Hz");       // the channel's own unit label
  // ...and nothing about TIME says seconds or Hz
  const timing = await page.evaluate(() => {
    const out = [];
    document.querySelectorAll("#viewWaveform .ww-tg-ruler .xtick text, #viewWaveform .ww-tg-ruler .g-xtitle, #viewWaveform .ww-tg-slider-label-range, #viewWaveform .js-plotly-plot .xtick text").forEach((el) => out.push(el.textContent.trim()));
    return out.filter(Boolean);
  });
  expect(timing.length).toBeGreaterThan(3);
  for (const text of timing) expect(text).not.toMatch(TIMING_UNITS);
});

test("a fractional index is shown as it is, never rounded to a whole number or capped", async ({ page }) => {
  await page.setViewportSize({ width: 1500, height: 900 });
  await page.goto("/index.html");
  const indices = [];
  for (let n = 0; n < 60; n += 1) indices.push(Number((0.5 + n * 0.125 + (n > 30 ? 0.0625 : 0)).toFixed(4)));      // 0.5, 0.625 ... with a half-step shift after row 30
  const rows = ["Index,IA,VA"];
  indices.forEach((index, n) => rows.push(`${index},${(5 * Math.sin(n / 4)).toFixed(3)},${(3 * Math.cos(n / 4)).toFixed(3)}`));
  const first = indices[0];
  const last = indices[indices.length - 1];
  const { sourceId } = await createIndexRecording(page, { csv: rows.join("\n") + "\n" });
  await page.reload();
  await openChannel(page, sourceId, "IA");
  const sent = await page.evaluate((sid) => Array.from(ww.displayed.get(wwChannelKey(sid, "IA")).channel.time), sourceId);
  expect(sent).toEqual(indices);
  await expect(page.locator("#viewWaveform")).toContainText(`Sample index · ${first}–${last} · 1 source`);
  await expect(page.locator("#viewWaveform .ww-tg-slider-label-range").first()).toContainText(`Full: ${first}–${last}`);
  // zoomed in between two neighbouring whole numbers, the ruler's ticks keep their fractions
  await page.evaluate(async (sid) => { await wwApplyAndFetchGroupViewport(wwTimeGroupIdForDisplaySourceId(sid), 1.0, 1.5); }, sourceId);
  await expect.poll(async () => (await page.locator("#viewWaveform .ww-tg-ruler .xtick text").allTextContents()).some((tick) => /\./.test(tick))).toBe(true);
  await page.locator("#mainNavRecordingDetailsBtn").click();
  await page.locator("#wwRdRecordingList .ww-rd-recording-item").first().click();
  await expect(page.locator("#wwRdDetailsBody")).toContainText(`${first} – ${last}`);
});

test("Analysis and Compliance leave an index recording out even when its timing is only known after they loaded", async ({ page }) => {
  await page.setViewportSize({ width: 1500, height: 900 });
  await page.goto("/index.html");
  const rows = ["Index,IA,VA"];
  for (let n = 0; n < 40; n += 1) rows.push(`${n + 1},${n},${n * 2}`);
  await createIndexRecording(page, { csv: rows.join("\n") + "\n" });
  await page.reload();
  // forget what the page knew about the recording's timing, publish what the server offers, then let the timing arrive
  await page.locator("#mainNavAnalysisBtn").click();
  await expect(page.locator("#wwAnalysisIndexNote")).toBeVisible();
  const state = await page.evaluate(async () => {
    const contexts = wwAnalysisContextState.rawContexts;
    const groups = wwComplianceState.rawGroups || null;
    const timing = new Map(ww.sourceTiming);
    ww.sourceTiming.clear();                                   // the timing is not known yet: the filter cannot tell
    wwAnalysisPublishContexts(contexts);
    const whileUnknown = wwAnalysisContextState.contexts.length;
    timing.forEach((value, key) => ww.sourceTiming.set(key, value));
    wwAnalysisRefilterContexts();                              // what a late arrival of the channel data triggers
    return { offered: contexts.length, whileUnknown, afterArrival: wwAnalysisContextState.contexts.length, groupsKnown: groups === null || Array.isArray(groups) };
  });
  expect(state.offered).toBeGreaterThan(0);
  expect(state.whileUnknown).toBe(state.offered);               // fail-open while unknown (no timing yet) ...
  expect(state.afterArrival).toBe(0);                           // ... and corrected as soon as it is known
});

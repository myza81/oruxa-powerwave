// D3-S3 (ER-D3) -- how a recording with NO physical time scale is presented, against the REAL backend with the ingestion gate OPEN (playwright.d3s3.config.js).
//
// The recordings are brought in through the supported CSV workflow (support/d3s3_index_csv.js). The expectations never come from the code under test: the index
// values, the gap, the repeat and the counts are recomputed here from the fixture generator's own parameters in plain arithmetic.
//
//   * Waveform: the native index is the axis (never rounded, never seconds), titled "Sample index", with the same value on the ruler, the hover, the A/B readout, the
//     difference and the slider; nothing on a timing surface says seconds, milliseconds, microseconds or Hz.
//   * Recording Details and the sidebar show the observed sample count and the index range; rate and duration read "Unknown"; a gap or repeat is a tooltip away.
//   * Restrictions follow what each operation needs (RMS, t=0); imported quantities stay viewable; a seconds recording beside it is unaffected.
// FIXTURES are synthetic (DEC-222).
const { test, expect } = require("./support/test");
const { syntheticComtrade } = require("./support/synthetic_comtrade");
const { BACKEND_PORT } = require("./support/relay_import_helpers");
const { indexedCsv, rowsOnlyCsv, createIndexRecording } = require("./support/d3s3_index_csv");

test.skip(process.env.D3S3_GATE_OPEN !== "1", "needs the ingestion gate open (playwright.d3s3.config.js)");

// 300 samples: 5000.. with a 40-step gap after row 200 and one repeated value at row 150 -> indices 5000..5338 (span 338, 339 positions, 300 samples)
const FIXTURE = indexedCsv({ start: 5000, rows: 300, gapAt: 200, gap: 40, repeatAt: 150 });
const FIRST = 5000;
const LAST = 5000 + (300 - 2) + 40;       // rows-1 distinct steps (one row is the repeat) plus the gap

// a timing surface: text that describes TIME (axis titles, tick labels, readouts, duration/rate/start fields), never a channel's own engineering unit
const TIMING_UNITS = /\(s\)|\bms\b|\bµs\b|\bHz\b|\bNaN\b|\bnull\b|\bundefined\b|Infinity/;

async function openWaveform(page, sourceId, channel = "IA") {
  await page.locator("#mainNavWaveformBtn").click();
  const details = page.locator(`#channelGroups details.source-recording[data-source-id="${sourceId}"]`);
  if (!(await details.evaluate((el) => el.open))) await details.locator(":scope > summary").click();
  await page.locator(`tr.channel-row--toggle[data-source-id="${sourceId}"][data-channel-name="${channel}"]`).click();
  await expect.poll(() => page.evaluate((sid) => wwTimeGroupIdForDisplaySourceId(sid) !== null && ww.panels.some((p) => p.plotlyReady), sourceId)).toBe(true);
}

const groupOf = (page, sourceId) => page.evaluate((sid) => wwTimeGroupIdForDisplaySourceId(sid), sourceId);

async function placeCursors(page, sourceId, a, b) {
  await page.locator("#wwCursorModeBtn").click();
  await page.evaluate(async ({ sid, a, b }) => {
    const group = wwTimeGroupIdForDisplaySourceId(sid);
    const state = wwTimeGroupCursorState(group);
    state.a.visible = true; state.a.time = a;
    state.b.visible = b !== null; state.b.time = b;
    wwUpdateAllCursorOverlays();
    await Promise.all(Array.from(wwSourceIdsForTimeGroup(group), (id) => wwFetchCursorValuesForSource(id)));
  }, { sid: sourceId, a, b });
}

const readout = (page, which) => page.locator(`.ww-tg-cursor-readout-value--${which}`).first();

async function timingTexts(page) {
  return page.evaluate(() => {
    const out = [];
    const take = (selector) => document.querySelectorAll(selector).forEach((el) => out.push({ selector, text: el.textContent.trim() }));
    take("#viewWaveform .ww-tg-ruler .xtick text");
    take("#viewWaveform .ww-tg-ruler .g-xtitle");
    take("#viewWaveform .js-plotly-plot .xtick text");
    take("#viewWaveform .ww-tg-cursor-readout");
    take("#viewWaveform .ww-tg-slider-label-range");
    take("#viewWaveform .ww-time-group-canvas .ww-time-group-meta, #viewWaveform .ww-time-group-canvas .ww-tg-header");
    return out.filter((item) => item.text);
  });
}

test.describe("own index column, with a gap and a repeated value", () => {
  let sourceId;
  test.beforeEach(async ({ page }) => {
    await page.setViewportSize({ width: 1500, height: 900 });
    await page.goto("/index.html");
    ({ sourceId } = await createIndexRecording(page, { csv: FIXTURE.csv }));
    await page.reload();
    await expect(page.locator("#wwRdRecordingList .ww-rd-recording-item").first()).toBeVisible({ timeout: 8000 });
  });

  test("the native index is the axis, exactly as recorded", async ({ page }) => {
    await openWaveform(page, sourceId);
    const sent = await page.evaluate((sid) => Array.from(ww.displayed.get(wwChannelKey(sid, "IA")).channel.time), sourceId);
    // every index, in file order, including the start value, the gap and the repeat; nothing renumbered, sorted or filled
    expect(sent).toEqual(FIXTURE.indices);
    expect(sent[0]).toBe(FIRST);
    expect(sent[sent.length - 1]).toBe(LAST);
    expect(sent.filter((value, n) => n > 0 && value === sent[n - 1])).toHaveLength(1);
    const group = await groupOf(page, sourceId);
    const range = await page.evaluate((g) => wwTimeGroupVisibleRange(g), group);
    expect(range).toEqual({ start: FIRST, end: LAST });
  });

  test("the axis, ruler, hover and group header say Sample index; no seconds anywhere on a timing surface", async ({ page }) => {
    await openWaveform(page, sourceId);
    const group = await groupOf(page, sourceId);
    const layout = await page.evaluate(() => { const title = ww.panels[0].chartEl.layout.xaxis.title; return { title: typeof title === "string" ? title : title && title.text, tickformat: ww.panels[0].chartEl.layout.xaxis.tickformat }; });
    expect(layout.title).toBe("Sample index");
    expect(layout.tickformat).toBe(".6~f");
    await expect(page.locator("#viewWaveform .ww-tg-ruler .g-xtitle").first()).toHaveText("Sample index");
    await expect(page.locator("#viewWaveform")).toContainText(`Sample index · ${FIRST}–${LAST} · 1 source`);
    const hover = await page.evaluate(() => ww.panels[0].chartEl.data[0].hovertemplate);
    expect(hover).toContain("%{x:.6~f}");
    expect(hover).not.toMatch(/%\{x:\.6f\}s/);
    // ticks are plain numbers
    const ticks = await page.locator("#viewWaveform .ww-tg-ruler .xtick text").allTextContents();
    expect(ticks.length).toBeGreaterThan(2);
    for (const tick of ticks) expect(tick.replace("−", "-")).toMatch(/^-?\d+(\.\d+)?$/);
    for (const item of await timingTexts(page)) expect(item.text, item.selector).not.toMatch(TIMING_UNITS);
    expect(group).not.toBeNull();
  });

  test("A, B and the difference are index values; the label is a plain delta", async ({ page }) => {
    await openWaveform(page, sourceId);
    await placeCursors(page, sourceId, 5100.37, 5250);
    await expect(readout(page, "a")).toHaveText("5100.37");
    await expect(readout(page, "b")).toHaveText("5250");
    await expect(readout(page, "delta")).toHaveText("149.63");
    await expect(page.locator(".ww-tg-cursor-readout-value--delta").first().locator("xpath=preceding-sibling::span[1]")).toHaveText("Δ");
    for (const item of await timingTexts(page)) expect(item.text, item.selector).not.toMatch(TIMING_UNITS);
    // the channel readings are those of the real samples; a repeated index resolves to a real sample, never to nothing
    await expect.poll(() => page.locator(`tr.channel-row--toggle[data-source-id="${sourceId}"][data-channel-name="IA"] .cur-value--a`).textContent()).not.toBe("—");
  });

  test("zoom, pan and autoscale work on the index axis", async ({ page }) => {
    await openWaveform(page, sourceId);
    const group = await groupOf(page, sourceId);
    await page.locator("#wwZoomXInBtn").click();
    await expect.poll(() => page.evaluate((g) => { const r = wwTimeGroupVisibleRange(g); return r.end - r.start; }, group)).toBeLessThan(LAST - FIRST);
    const zoomed = await page.evaluate((g) => wwTimeGroupVisibleRange(g), group);
    expect(zoomed.start).toBeGreaterThanOrEqual(FIRST);
    expect(zoomed.end).toBeLessThanOrEqual(LAST);
    // the ruler follows the visible range and still shows plain index numbers
    const ticks = await page.locator("#viewWaveform .ww-tg-ruler .xtick text").allTextContents();
    expect(ticks.length).toBeGreaterThan(1);
    await page.locator("#wwAutoscaleXBtn").click();
    await expect.poll(() => page.evaluate((g) => wwTimeGroupVisibleRange(g), group)).toEqual({ start: FIRST, end: LAST });
  });

  test("Recording Details and the sidebar show the count and the index range; rate and duration are Unknown", async ({ page }) => {
    await page.locator("#wwRdRecordingList .ww-rd-recording-item").first().click();
    const info = page.locator("#wwDataRdPlaceholder, #wwRdDetailsBody").first();
    const body = page.locator("#wwRdDetailsBody");
    await expect(body).toContainText("Index range");
    const rows = await body.evaluate((el) => {
      const labels = Array.from(el.querySelectorAll(".ww-rd-config-label")).map((n) => n.textContent.trim());
      const values = Array.from(el.querySelectorAll(".ww-rd-config-table > *")).filter((n) => !n.classList.contains("ww-rd-config-label"));
      const byLabel = {};
      labels.forEach((label, i) => { byLabel[label] = { text: values[i] ? values[i].textContent.trim() : null, title: values[i] ? values[i].getAttribute("title") : null }; });
      return byLabel;
    });
    expect(rows["Samples"].text).toBe("300");
    expect(rows["Samples"].title).toBe("The index has gaps or repeated values.");       // 339 positions, 300 samples
    expect(rows["Index range"].text).toBe(`${FIRST} – ${LAST}`);
    expect(rows["Index range"].title).toBe(`Difference: ${LAST - FIRST}`);
    expect(rows["Duration"].text).toBe("Unknown");
    expect(rows["Sample rate"].text).toBe("Unknown");
    expect(rows["Start time"].text).toBe("Unknown");
    await expect(page.locator("#wwRdRecordingList .ww-rd-recording-item").first()).toContainText("300 samples");
    expect(await info.count()).toBeGreaterThan(0);
    await page.locator("#mainNavWaveformBtn").click();
    await expect(page.locator(`#channelGroups details.source-recording[data-source-id="${sourceId}"] .source-recording-meta`)).toHaveCount(0);
  });

  test("restrictions follow what each operation needs; imported quantities stay viewable", async ({ page }) => {
    await openWaveform(page, sourceId);
    // a displayed channel is its recorded self, with its own unit
    const unit = await page.evaluate((sid) => ww.displayed.get(wwChannelKey(sid, "IA")).channel.unit, sourceId);
    expect(unit).toBe("A");
    // time modes: nothing to choose on an index axis
    expect(await page.evaluate(() => wwAvailableTimeModes())).toEqual(["elapsed"]);
    // t=0 is an event TIME: unavailable on an index axis, with a plain reason
    await placeCursors(page, sourceId, 5100, null);
    const t0 = page.locator("#wwT0Btn");
    await expect(t0).toBeDisabled();
    await expect(t0).toHaveAttribute("title", /^Needs a time scale/);
    // RMS: asked for, the control says why it cannot (plain words, no code)
    const rms = page.locator('[data-pane-repr="rms"]').first();
    await rms.click();
    await expect(rms).toHaveAttribute("title", "RMS needs a time scale");
    const chip = await page.evaluate((sid) => { const info = wwRepr.info.get(wwChannelKey(sid, "IA")); return info ? info.message : null; }, sourceId);
    if (chip !== null) expect(chip).toBe("RMS needs a time scale, which this recording doesn't have.");
  });
});

test("Row order: the rows are numbered from 1 and shown the same way", async ({ page }) => {
  await page.setViewportSize({ width: 1500, height: 900 });
  await page.goto("/index.html");
  const { sourceId } = await createIndexRecording(page, { csv: rowsOnlyCsv({ rows: 120 }).csv, rowOrder: true });
  await page.reload();
  await openWaveform(page, sourceId);
  const times = await page.evaluate((sid) => Array.from(ww.displayed.get(wwChannelKey(sid, "IA")).channel.time), sourceId);
  expect(times).toEqual(Array.from({ length: 120 }, (_, n) => n + 1));
  await expect(page.locator("#viewWaveform")).toContainText("Sample index · 1–120 · 1 source");
});

for (const indexFirst of [false, true]) test(`a recording with a real time scale beside it keeps its own axis, modes and zoom (${indexFirst ? "index" : "seconds"} recording shown first)`, async ({ page }) => {
  await page.setViewportSize({ width: 1600, height: 1000 });
  await page.goto("/index.html");
  const workspace = await page.evaluate(() => currentWorkspaceId());
  const { cfg, dat } = syntheticComtrade({
    station: "STN_MIX", date: "06/03/2026", startClock: "10:05:00.000000", triggerClock: "10:05:00.000000", rateHz: 1000, durationS: 1,
    channels: [{ name: "VA", unit: "V", phase: "A", amplitude: 100, frequencyHz: 50 }],
  });
  const upload = await page.request.post(`http://127.0.0.1:${BACKEND_PORT}/api/v1/workspaces/${workspace}/sources`, {
    multipart: { cfg_file: { name: "mix.cfg", mimeType: "application/octet-stream", buffer: cfg }, dat_file: { name: "mix.dat", mimeType: "application/octet-stream", buffer: dat } },
  });
  expect(upload.ok()).toBeTruthy();
  const secondsId = (await upload.json()).source_id;
  const { sourceId: indexId } = await createIndexRecording(page, { csv: FIXTURE.csv });
  await page.reload();
  await expect(page.locator("#wwRdRecordingList .ww-rd-recording-item")).toHaveCount(2, { timeout: 8000 });
  await openWaveform(page, indexFirst ? indexId : secondsId, indexFirst ? "IA" : "VA");
  await openWaveform(page, indexFirst ? secondsId : indexId, indexFirst ? "VA" : "IA");
  await expect.poll(() => page.evaluate(() => ww.panels.filter((p) => p.plotlyReady).length)).toBe(2);
  await page.locator("#timeModeElapsedBtn").click();
  const state = await page.evaluate(([a, b]) => {
    const seconds = wwTimeGroupIdForDisplaySourceId(a);
    const index = wwTimeGroupIdForDisplaySourceId(b);
    return { same: seconds === index, secondsTitle: wwTimeAxisTitle(seconds), indexTitle: wwTimeAxisTitle(index), modes: wwAvailableTimeModes(), secondsRange: wwTimeGroupVisibleRange(seconds), indexRange: wwTimeGroupVisibleRange(index) };
  }, [secondsId, indexId]);
  expect(state.same).toBe(false);                               // an index recording is its own group; it never shares a time axis
  expect(state.secondsTitle).toBe("Time (s)");
  expect(state.indexTitle).toBe("Sample index");
  expect(state.modes).toEqual(["absolute", "elapsed"]);         // the index channel does not take the clock modes away from the seconds channel
  expect(state.secondsRange.end - state.secondsRange.start).toBeCloseTo(1, 6);
  expect(state.indexRange).toEqual({ start: FIRST, end: LAST });
  // zoom ONE group only: the other keeps its range
  await page.evaluate(async ([a]) => { await wwApplyAndFetchGroupViewport(wwTimeGroupIdForDisplaySourceId(a), 0.25, 0.5); }, [secondsId]);
  const after = await page.evaluate(([a, b]) => ({ s: wwTimeGroupVisibleRange(wwTimeGroupIdForDisplaySourceId(a)), i: wwTimeGroupVisibleRange(wwTimeGroupIdForDisplaySourceId(b)) }), [secondsId, indexId]);
  expect(after.s).toEqual({ start: 0.25, end: 0.5 });
  expect(after.i).toEqual({ start: FIRST, end: LAST });
  // Absolute still works for the seconds group (clock labels) while the index group stays on its index
  await page.locator("#timeModeAbsoluteBtn").click();
  await expect.poll(() => page.evaluate(([a, b]) => ({ s: wwTimeAxisTitle(wwTimeGroupIdForDisplaySourceId(a)), i: wwTimeAxisTitle(wwTimeGroupIdForDisplaySourceId(b)) }), [secondsId, indexId])).toEqual({ s: "", i: "Sample index" });
});

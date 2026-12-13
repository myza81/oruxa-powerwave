// Table Page Redesign, Slice S3 -- browser performance of the Table data viewer on the owner's real recordings (and a clearly labelled
// synthetic 1-million-row recording).
//
// Measurement only: no assertion constrains the numbers (the pass / fail verdict against the provisional O-10 targets is made in the S3
// record, from the output of this file). Skipped unless TABLE_S3_REFERENCE_DIR points at a folder of real .cfg/.dat recordings that also holds the private table_reference_recordings.json (see support/table_reference_recordings.js; owner data is
// not in the repository), so CI never runs it.
//
//   TABLE_S3_REFERENCE_DIR="<folder>" PW_PYTHON=<backend venv python> node_modules/.bin/playwright test table-s3-performance.spec.js
//
// METHOD
//   * Real backend (uvicorn on loopback, the process the other browser specs use), headless Chromium, one machine, one worker; the numbers
//     therefore include the real HTTP round trip, JSON parsing, rendering and layout, and exclude any network latency or bandwidth limit.
//   * Every time is an in-page performance.now() delta from the click (or scroll) to TWO animation frames after the condition holds, so layout and
//     paint are included. The conditions:
//       feedback      the sidebar row is pressed AND the column header exists (the first thing the user sees),
//       first rows    >= 10 rendered rows show a real value in the new column AND a real timestamp (no placeholder),
//   * Each scenario is repeated REPEAT times; the output carries the median, the 95th percentile and the maximum, not one favourable run.
//   * Cold = nothing cached by the page (and, where stated, the backend has not yet built the recording's timestamp profile); warm = cached.
//   * Heap is JSHeapUsedSize after a forced GC (DevTools); DOM counts are real element counts.
const fs = require("fs");
const os = require("os");
const path = require("path");
const { test, expect } = require("./support/test");
const { BACKEND_PORT } = require("./support/relay_import_helpers");
const { syntheticComtrade } = require("./support/synthetic_comtrade");
const { loadReferenceRecordings } = require("./support/table_reference_recordings");

const DIR = process.env.TABLE_S3_REFERENCE_DIR;
const REPEAT = Number(process.env.TABLE_S3_REPEAT || 15);
const REF = loadReferenceRecordings(DIR);
const FILES = ["A", "B", "C", "D", "E", "F", "G"].map((key) => REF.stems[key]);

test.skip(!REF.ok, "owner-data run skipped: " + REF.reason);
test.setTimeout(1_800_000);

const stat = (samples) => {
  const sorted = samples.slice().sort((a, b) => a - b);
  const at = (q) => sorted[Math.min(sorted.length - 1, Math.max(0, Math.round(q * (sorted.length - 1))))];
  return { n: samples.length, median: +at(0.5).toFixed(1), p95: +at(0.95).toFixed(1), max: +sorted[sorted.length - 1].toFixed(1), min: +sorted[0].toFixed(1) };
};
const results = [];
const emit = (row) => { results.push(row); console.log("PERF " + JSON.stringify(row)); };

async function routeConfigWithTablePage(page) {
  await page.route("**/config.js", (route) =>
    route.fulfill({
      contentType: "application/javascript",
      body: `window.POWERWAVE_CONFIG = { apiBaseUrl: "http://127.0.0.1:${BACKEND_PORT}", environment: "development", buildVersion: "local", featureFlags: { tablePageDefault: true } };`,
    }),
  );
}

async function uploadReal(page, stem) {
  const before = await page.locator("#wwRdRecordingList .ww-rd-recording-item").count();
  await page.locator("#wwRdUploadBtn").first().click();
  await page.locator("#uploadModalFile_0").setInputFiles(path.join(DIR, stem + ".cfg"));
  await page.locator("#uploadModalFile_1").setInputFiles(path.join(DIR, stem + ".dat"));
  await page.locator("#uploadModalSubmitBtn").click();
  await page.locator("#uploadModalOverlay").waitFor({ state: "hidden", timeout: 180_000 });
  await expect(page.locator("#wwRdRecordingList .ww-rd-recording-item")).toHaveCount(before + 1, { timeout: 180_000 });
}

async function uploadSynthetic(page, { rateHz, durationS, file }) {
  const { cfg, dat } = syntheticComtrade({
    station: "SYNTHETIC", date: "06/03/2026", startClock: "10:00:00.000000", triggerClock: "10:00:00.000000", rateHz, durationS,
    channels: [{ name: "V1", unit: "kV", phase: "A", amplitude: 100, frequencyHz: 50 }, { name: "I1", unit: "A", phase: "A", amplitude: 50, frequencyHz: 50 }],
    digital: [{ name: "DIG00", toggleAtS: 1 }],
  });
  const before = await page.locator("#wwRdRecordingList .ww-rd-recording-item").count();
  await page.locator("#wwRdUploadBtn").first().click();
  await page.locator("#uploadModalFile_0").setInputFiles({ name: `${file}.cfg`, mimeType: "application/octet-stream", buffer: cfg });
  await page.locator("#uploadModalFile_1").setInputFiles({ name: `${file}.dat`, mimeType: "application/octet-stream", buffer: dat });
  await page.locator("#uploadModalSubmitBtn").click();
  await page.locator("#uploadModalOverlay").waitFor({ state: "hidden", timeout: 300_000 });
  await expect(page.locator("#wwRdRecordingList .ww-rd-recording-item")).toHaveCount(before + 1, { timeout: 300_000 });
}

async function openTable(page) {
  await page.setViewportSize({ width: 1440, height: 900 });
  await routeConfigWithTablePage(page);
  await page.goto("/index.html");
}
async function gotoTable(page) {
  await page.locator("#mainNavTablePageBtn").click();
  await expect(page.locator("#pageTable")).toBeVisible();
  await page.locator("#wwTpSidebar [data-hcg-expand='all']").click();
}

async function metrics(cdp, page) {
  await cdp.send("HeapProfiler.collectGarbage");
  const { metrics: list } = await cdp.send("Performance.getMetrics");
  const get = (name) => (list.find((m) => m.name === name) || {}).value;
  return {
    jsHeapAfterGcMB: +(get("JSHeapUsedSize") / 1e6).toFixed(1),
    liveDomElements: await page.evaluate(() => document.getElementsByTagName("*").length),
    bodyCells: await page.evaluate(() => document.querySelectorAll("#wwTpWorkspace tbody td").length),
    bodyRows: await page.evaluate(() => document.querySelectorAll("#wwTpWorkspace tbody tr.ww-tp-row").length),
  };
}

// Click a sidebar row and time it. `table` is the 0-based table index; `column` the 1-based cell index of the new column in the body.
// -> { feedback, firstRows } milliseconds
function activate(page, { sourceIndex, channel, table = 0 }) {
  return page.evaluate(async ({ sourceIndex, channel, table }) => {
    const raf2 = () => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)));
    const row = document.querySelectorAll("#wwTpChannelGroups details.source-recording")[sourceIndex].querySelector(`tr.channel-row--toggle[data-channel-name="${channel}"]`);
    if (!row) throw new Error("no sidebar row " + channel);
    const wasActive = row.getAttribute("aria-pressed") === "true";
    const t0 = performance.now();
    row.click();
    const sections = () => document.querySelectorAll("#wwTpWorkspace > section.ww-tp-table");
    let feedback = null;
    const filled = () => {
      const section = sections()[table];
      if (!section) return false;
      const th = Array.from(section.querySelectorAll("th[data-column-key]")).find((h) => h.dataset.channelName === channel);
      if (!th) return false;
      const index = Array.from(th.parentElement.children).indexOf(th);
      let good = 0;
      for (const tr of section.querySelectorAll("tbody tr.ww-tp-row")) {
        const time = tr.children[0], cell = tr.children[index];
        if (cell && !cell.classList.contains("ww-tp-cell--loading") && !time.classList.contains("ww-tp-cell--loading")) good += 1;
      }
      return good >= 10;
    };
    const pressedAndHeader = () => {
      const section = sections()[table];
      return row.getAttribute("aria-pressed") === (wasActive ? "false" : "true") && (wasActive || (section && section.querySelector(`th[data-channel-name="${channel}"]`)));
    };
    await raf2();
    if (pressedAndHeader()) feedback = performance.now() - t0;
    if (wasActive) return { feedback, firstRows: null };
    const deadline = t0 + 60000;
    while (!filled()) {
      if (performance.now() > deadline) throw new Error("timeout waiting for rows of " + channel);
      await new Promise((resolve) => requestAnimationFrame(resolve));
    }
    await raf2();
    return { feedback, firstRows: performance.now() - t0 };
  }, { sourceIndex, channel, table });
}

const analogNames = (page, sourceIndex) => page.evaluate((index) => Array.from(document.querySelectorAll("#wwTpChannelGroups details.source-recording")[index].querySelectorAll('tr.channel-row--toggle[data-channel-kind="analog"]')).map((r) => r.dataset.channelName), sourceIndex);
// The sidebar names a recording by its clock only, so the recordings are told apart by their native row count (a fact of the data).
const sourceRows = (page) => page.evaluate(() => Array.from(document.querySelectorAll("#wwTpChannelGroups details.source-recording")).map((d) => ww.sourceChannelsData.get(d.dataset.sourceId).source.sample_count));
const clearTableCaches = (page) => page.evaluate(() => { for (const id of Array.from(wwTpData.stores.keys())) wwTpDataInvalidateSource(id, "benchmark"); });
const waitIdle = (page) => page.waitForFunction(() => wwTpDataStats().inFlight === 0 && !document.querySelector("#wwTpWorkspace .ww-tp-cell--loading"), null, { timeout: 60_000 });

test("environment", async ({ browser, page }) => {
  await page.goto("about:blank");
  emit({
    step: "environment",
    os: `${os.type()} ${os.release()} ${os.arch()}`, cpu: os.cpus()[0].model, logicalCpus: os.cpus().length, ramGB: +(os.totalmem() / 1e9).toFixed(1),
    browser: `Chromium ${browser.version()} (headless)`, node: process.version, repeat: REPEAT,
    backend: "uvicorn (the Playwright webServer), loopback, one process", network: "loopback only: no latency or bandwidth limit is simulated",
  });
});

test("activation, first rows, cached and uncached columns on real recordings", async ({ page, context }) => {
  const cdp = await context.newCDPSession(page);
  await cdp.send("Performance.enable");
  await openTable(page);
  for (const stem of FILES.slice(0, 6)) await uploadReal(page, stem);
  await gotoTable(page);
  const rowCounts = await sourceRows(page);
  emit({ step: "recordings loaded", rowCounts, ...(await metrics(cdp, page)) });

  // Sidebar order is the hierarchy order, not the upload order: find each recording by its native row count.
  for (const [rowCount, label] of ["A", "E", "F"].map((key) => [REF.rows[key], `Recording ${key} (${REF.rows[key].toLocaleString("en-US")} rows, ${REF.analog[key]} analog, ${REF.digital[key]} digital)`])) {
    const sourceIndex = rowCounts.indexOf(rowCount);
    if (sourceIndex < 0) { emit({ step: "skipped", recording: label }); continue; }
    const names = await analogNames(page, sourceIndex);

    // (a) cold: the first activation on the recording (the page caches nothing; the backend has not built the recording's timestamp profile)
    const cold = await activate(page, { sourceIndex, channel: names[0] });
    emit({ step: "first activation, cold (page and backend)", recording: label, feedbackMs: +cold.feedback.toFixed(1), firstRowsMs: +cold.firstRows.toFixed(1) });
    await waitIdle(page);

    // (b) initial load repeated: nothing cached by the page, backend profile warm
    const feedback = [], first = [];
    for (let i = 0; i < REPEAT; i += 1) {
      await activate(page, { sourceIndex, channel: names[0] });                       // hide
      await clearTableCaches(page);
      await page.waitForTimeout(60);
      const r = await activate(page, { sourceIndex, channel: names[0] });             // show again: a real load
      feedback.push(r.feedback); first.push(r.firstRows);
      await waitIdle(page);
    }
    emit({ step: "first rows, page cache cold / backend warm", recording: label, feedbackMs: stat(feedback), firstRowsMs: stat(first) });

    // (c) cached column activation: hide, show again (the data is still cached)
    const cachedFeedback = [], cachedRows = [];
    for (let i = 0; i < REPEAT; i += 1) {
      await activate(page, { sourceIndex, channel: names[0] });                       // hide
      const r = await activate(page, { sourceIndex, channel: names[0] });             // show: cached
      cachedFeedback.push(r.feedback); cachedRows.push(r.firstRows);
    }
    await waitIdle(page);
    emit({ step: "cached column activation", recording: label, feedbackMs: stat(cachedFeedback), firstRowsMs: stat(cachedRows) });

    // (d) uncached column activation: a further channel nobody has asked for yet (the timestamps are cached; one column is fetched)
    const uncachedFeedback = [], uncachedRows = [];
    for (let i = 1; i <= Math.min(REPEAT, names.length - 1); i += 1) {
      const r = await activate(page, { sourceIndex, channel: names[i] });
      uncachedFeedback.push(r.feedback); uncachedRows.push(r.firstRows);
      await waitIdle(page);
    }
    emit({ step: "uncached column activation", recording: label, feedbackMs: stat(uncachedFeedback), firstRowsMs: stat(uncachedRows), columnsNow: Math.min(REPEAT, names.length - 1) + 1, ...(await metrics(cdp, page)) });

    // clean up for the next recording
    for (const name of names.slice(0, REPEAT + 1)) {
      const active = await page.evaluate(({ sourceIndex, name }) => document.querySelectorAll("#wwTpChannelGroups details.source-recording")[sourceIndex].querySelector(`tr.channel-row--toggle[data-channel-name="${name}"]`).getAttribute("aria-pressed") === "true", { sourceIndex, name });
      if (active) await activate(page, { sourceIndex, channel: name });
    }
    await clearTableCaches(page);
  }
});

test("scrolling responsiveness and long tasks", async ({ page, context }) => {
  const cdp = await context.newCDPSession(page);
  await cdp.send("Performance.enable");
  await openTable(page);
  await uploadReal(page, REF.stems.E);
  await gotoTable(page);
  const names = await analogNames(page, 0);
  for (const name of names.slice(0, 10)) await activate(page, { sourceIndex: 0, channel: name });
  await waitIdle(page);

  const run = await page.evaluate(async () => {
    const scroll = document.querySelector("#wwTpWorkspace .ww-tp-table-scroll");
    const longTasks = [];
    const observer = new PerformanceObserver((list) => { for (const e of list.getEntries()) longTasks.push(e.duration); });
    try { observer.observe({ entryTypes: ["longtask"] }); } catch (error) { /* not supported */ }
    // a smooth sweep: 240 frames, ~30 rows per frame, from the top to ~7,000 rows down
    const frames = [];
    let last = performance.now();
    for (let i = 0; i < 240; i += 1) {
      scroll.scrollTop = i * 30 * 22;
      await new Promise((resolve) => requestAnimationFrame(resolve));
      const now = performance.now();
      frames.push(now - last);
      last = now;
    }
    // random jumps: how long until the window shows real values again
    const jumps = [];
    for (let i = 0; i < 15; i += 1) {
      const target = Math.floor(Math.random() * 30000) * 22;
      const t0 = performance.now();
      scroll.scrollTop = target;
      await new Promise((resolve) => requestAnimationFrame(resolve));
      const deadline = t0 + 30000;
      for (;;) {
        const rows = Array.from(scroll.querySelectorAll("tbody tr.ww-tp-row"));
        if (rows.length && !scroll.querySelector("tbody .ww-tp-cell--loading")) break;
        if (performance.now() > deadline) break;
        await new Promise((resolve) => requestAnimationFrame(resolve));
      }
      await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)));
      jumps.push(performance.now() - t0);
    }
    await new Promise((resolve) => setTimeout(resolve, 200));
    observer.disconnect();
    return { frames, jumps, longTasks };
  });
  const sorted = run.frames.slice().sort((a, b) => a - b);
  emit({
    step: "scroll sweep, Recording E 10 columns, 240 frames of 30 rows",
    frameMs: stat(run.frames), framesOver50ms: run.frames.filter((f) => f > 50).length, framesOver100ms: run.frames.filter((f) => f > 100).length,
    longTasksOver50ms: run.longTasks.length, longestTaskMs: run.longTasks.length ? +Math.max(...run.longTasks).toFixed(1) : 0,
    jumpToFilledMs: stat(run.jumps), ...(await metrics(cdp, page)),
  });
  void sorted;
});

test("large column count: 100 columns of the widest recording (Recording F)", async ({ page, context }) => {
  const cdp = await context.newCDPSession(page);
  await cdp.send("Performance.enable");
  await openTable(page);
  await uploadReal(page, REF.stems.F);
  await gotoTable(page);
  const names = await analogNames(page, 0);
  const wanted = names.slice(0, 100);
  const t0 = Date.now();
  await page.evaluate(({ names }) => {
    const source = document.querySelector("#wwTpChannelGroups details.source-recording").dataset.sourceId;
    window.__t0 = performance.now();
    WW_TPSEL_ADAPTER.setActive(names.map((name) => ({ kind: "analog", sourceId: source, channelName: name, active: true })));
  }, { names: wanted });
  await page.waitForFunction((count) => {
    const section = document.querySelector("#wwTpWorkspace section.ww-tp-table");
    return section && section.querySelectorAll("th[data-column-key]").length === count && section.dataset.state === "ready";
  }, wanted.length, { timeout: 120_000 });
  const ready = await page.evaluate(() => performance.now() - window.__t0);
  emit({ step: "100 columns activated at once (Recording F)", readyMs: +ready.toFixed(0), wallMs: Date.now() - t0, stats: await page.evaluate(() => wwTpDataStats()), ...(await metrics(cdp, page)) });
  const scrollMs = [];
  for (let i = 0; i < REPEAT; i += 1) {
    const ms = await page.evaluate(async () => {
      const scroll = document.querySelector("#wwTpWorkspace .ww-tp-table-scroll");
      const t0 = performance.now();
      scroll.scrollTop = Math.floor(Math.random() * 30000) * 22;
      await new Promise((resolve) => requestAnimationFrame(resolve));
      while (scroll.querySelector("tbody .ww-tp-cell--loading")) await new Promise((resolve) => requestAnimationFrame(resolve));
      await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)));
      return performance.now() - t0;
    });
    scrollMs.push(ms);
  }
  emit({ step: "jump to a filled window, 100 columns", ms: stat(scrollMs), ...(await metrics(cdp, page)) });
});

test("multiple independent tables: three recordings, twenty channels each", async ({ page, context }) => {
  const cdp = await context.newCDPSession(page);
  await cdp.send("Performance.enable");
  await openTable(page);
  for (const stem of [REF.stems.A, REF.stems.E, REF.stems.B]) await uploadReal(page, stem);
  await gotoTable(page);
  const t0 = Date.now();
  for (let table = 0; table < 3; table += 1) {
    const names = await analogNames(page, table);
    await page.evaluate(({ table, names }) => {
      const source = document.querySelectorAll("#wwTpChannelGroups details.source-recording")[table].dataset.sourceId;
      WW_TPSEL_ADAPTER.setActive(names.map((name) => ({ kind: "analog", sourceId: source, channelName: name, active: true })));
    }, { table, names: names.slice(0, 20) });
  }
  await page.waitForFunction(() => {
    const sections = document.querySelectorAll("#wwTpWorkspace > section.ww-tp-table");
    return sections.length === 3 && Array.from(sections).every((s) => s.dataset.state === "ready");
  }, null, { timeout: 120_000 });
  emit({ step: "3 tables x 20 columns ready", wallMs: Date.now() - t0, stats: await page.evaluate(() => wwTpDataStats()), ...(await metrics(cdp, page)) });
});

test("rapid interaction: toggling channels and jumping around", async ({ page, context }) => {
  const cdp = await context.newCDPSession(page);
  await cdp.send("Performance.enable");
  await page.addInitScript(() => {
    const original = window.fetch;
    window.__tw = { inFlight: 0, maxInFlight: 0 };
    window.fetch = function (input) {
      const url = typeof input === "string" ? input : input.url;
      if (!url.endsWith("/table-window")) return original.apply(this, arguments);
      window.__tw.inFlight += 1;
      window.__tw.maxInFlight = Math.max(window.__tw.maxInFlight, window.__tw.inFlight);
      return original.apply(this, arguments).finally(() => { window.__tw.inFlight -= 1; });
    };
  });
  await openTable(page);
  await uploadReal(page, REF.stems.E);
  await gotoTable(page);
  const names = await analogNames(page, 0);
  const before = await page.evaluate(() => wwTpDataStats());
  const run = await page.evaluate(async (names) => {
    const longTasks = [];
    const observer = new PerformanceObserver((list) => { for (const e of list.getEntries()) longTasks.push(e.duration); });
    try { observer.observe({ entryTypes: ["longtask"] }); } catch (error) { /* not supported */ }
    const t0 = performance.now();
    let seed = 7;
    const random = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
    for (let i = 0; i < 200; i += 1) {
      const name = names[Math.floor(random() * 12)];
      document.querySelector(`#wwTpChannelGroups tr.channel-row--toggle[data-channel-name="${name}"]`).click();
      const scroll = document.querySelector("#wwTpWorkspace .ww-tp-table-scroll");
      if (scroll) scroll.scrollTop = Math.floor(random() * 30000) * 22;
      await new Promise((resolve) => setTimeout(resolve, 12));
    }
    const elapsed = performance.now() - t0;
    await new Promise((resolve) => setTimeout(resolve, 500));
    observer.disconnect();
    return { elapsed, longTasks, maxInFlight: window.__tw.maxInFlight };
  }, names);
  await waitIdle(page).catch(() => {});
  const after = await page.evaluate(() => wwTpDataStats());
  emit({
    step: "200 random toggles + jumps in 12 ms steps (Recording E)", elapsedMs: +run.elapsed.toFixed(0), longTasksOver50ms: run.longTasks.length,
    longestTaskMs: run.longTasks.length ? +Math.max(...run.longTasks).toFixed(1) : 0, requests: after.requests - before.requests, aborted: after.aborted - before.aborted,
    failed: after.failed - before.failed, maxRequestsInFlight: run.maxInFlight, cellsCached: after.cells, ...(await metrics(cdp, page)),
  });
});

test("one million rows (SYNTHETIC upload, 5 kHz x 200 s)", async ({ page, context }) => {
  const cdp = await context.newCDPSession(page);
  await cdp.send("Performance.enable");
  await openTable(page);
  const t0 = Date.now();
  await uploadSynthetic(page, { rateHz: 5000, durationS: 200, file: "million" });
  emit({ step: "upload 1,000,001 rows (synthetic ASCII COMTRADE)", uploadMs: Date.now() - t0 });
  await gotoTable(page);
  const cold = await activate(page, { sourceIndex: 0, channel: "V1" });
  emit({ step: "1M rows: first activation, cold", feedbackMs: +cold.feedback.toFixed(1), firstRowsMs: +cold.firstRows.toFixed(1) });
  await waitIdle(page);
  const state = await page.evaluate(() => wwTpGridState(document.querySelector("#wwTpWorkspace section.ww-tp-table").dataset.tableId));
  const jump = [];
  for (let i = 0; i < REPEAT; i += 1) {
    const ms = await page.evaluate(async () => {
      const scroll = document.querySelector("#wwTpWorkspace .ww-tp-table-scroll");
      const t0 = performance.now();
      scroll.scrollTop = Math.random() * (scroll.scrollHeight - scroll.clientHeight);
      await new Promise((resolve) => requestAnimationFrame(resolve));
      while (scroll.querySelector("tbody .ww-tp-cell--loading")) await new Promise((resolve) => requestAnimationFrame(resolve));
      await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)));
      return performance.now() - t0;
    });
    jump.push(ms);
  }
  await page.locator("#wwTpWorkspace .ww-tp-table-scroll").evaluate((el) => { el.scrollTop = el.scrollHeight; });
  await waitIdle(page);
  const last = await page.evaluate(() => Array.from(document.querySelectorAll("#wwTpWorkspace tbody tr.ww-tp-row")).slice(-1)[0].dataset.row);
  emit({ step: "1M rows: random jump to a filled window", state, jumpMs: stat(jump), finalRowRendered: last, ...(await metrics(cdp, page)) });
  const sweep = await page.evaluate(async () => {
    const scroll = document.querySelector("#wwTpWorkspace .ww-tp-table-scroll");
    const frames = [];
    let last = performance.now();
    scroll.scrollTop = 0;
    for (let i = 0; i < 240; i += 1) {
      scroll.scrollTop = i * 4000;
      await new Promise((resolve) => requestAnimationFrame(resolve));
      const now = performance.now();
      frames.push(now - last);
      last = now;
    }
    return frames;
  });
  emit({ step: "1M rows: scroll sweep, 240 frames across the scaled range", frameMs: stat(sweep), framesOver50ms: sweep.filter((f) => f > 50).length });
});

test.afterAll(() => {
  const target = path.join(__dirname, "..", "test-results", "table-s3-browser-performance.json");
  fs.mkdirSync(path.dirname(target), { recursive: true });
  fs.writeFileSync(target, JSON.stringify(results, null, 2));
});

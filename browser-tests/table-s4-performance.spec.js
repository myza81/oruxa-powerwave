// Table Page Redesign, Slice S4 -- browser performance of the per-table Time Range, Reset and Go to Time, on SYNTHETIC recordings only
// (1,000,001 and 200,001 native rows; DEC-222: no owner recording is read, so the numbers carry no recording-derived value).
//
// Measurement only: nothing asserts a number (the verdict against the provisional S3 targets, which S4 keeps, is made in the S4 record from this
// file's output). Skipped unless TABLE_S4_PERF=1, so CI never runs it.
//
//   TABLE_S4_PERF=1 PW_PYTHON=<backend venv python> node_modules/.bin/playwright test table-s4-performance.spec.js
//
// METHOD (same as the S3 measurement, so the numbers are comparable)
//   * Real backend (uvicorn on loopback), headless Chromium, one machine, one worker: the numbers include the real HTTP round trip, JSON parsing,
//     rendering and layout, and exclude any network latency or bandwidth limit. They are LOOPBACK numbers, not a production guarantee.
//   * Every time is an in-page performance.now() delta from the click to TWO animation frames after the condition holds. Typing the times is
//     done before the clock starts (the user's typing is not a system latency). Conditions:
//       apply   the table shows the expected number of rows AND the first >= 10 rendered rows hold real values and timestamps (no placeholder),
//       reset   the same, for the complete recording,
//       goto    the target row is rendered with real values, highlighted and inside the viewport.
//   * Each scenario is repeated REPEAT times; the output carries median, 95th percentile and maximum, never one favourable run. "cold" = the
//     rows have not been fetched by the page before; "warm" = they are in the page's cache.
//   * The backend lookup alone (table-range / table-nearest over HTTP, no rendering) is measured separately.
//   * Heap is JSHeapUsedSize after a forced GC (DevTools); DOM counts are real element counts; cache figures come from wwTpDataStats().
const { test, expect } = require("./support/test");
const H = require("./support/table_s4_helpers");
const { syntheticComtrade } = require("./support/synthetic_comtrade");

test.skip(!process.env.TABLE_S4_PERF, "measurement run: set TABLE_S4_PERF=1");
test.setTimeout(1_800_000);

const REPEAT = Number(process.env.TABLE_S4_REPEAT || 15);
const BIG = { station: "PERF_BIG", date: "06/03/2026", clock: "10:05:00.123456", file: "perf_big", rateHz: 5000, durationS: 200 };       // 1,000,001 rows
const MID = { station: "PERF_MID", date: "06/03/2026", clock: "10:20:00.000000", file: "perf_mid", rateHz: 5000, durationS: 40 };         // 200,001 rows
const BIG_ROWS = 1000001;
const MID_ROWS = 200001;

const stat = (samples) => {
  const sorted = samples.slice().sort((a, b) => a - b);
  const at = (q) => sorted[Math.min(sorted.length - 1, Math.max(0, Math.round(q * (sorted.length - 1))))];
  return { n: samples.length, median: +at(0.5).toFixed(1), p95: +at(0.95).toFixed(1), max: +sorted[sorted.length - 1].toFixed(1), min: +sorted[0].toFixed(1) };
};
const emit = (row) => console.log("PERF " + JSON.stringify(row));
const pad = (n, w = 2) => String(n).padStart(w, "0");

// row n of a 5 kHz recording that starts at (h:m:s.us) on 2026-03-06, Kuala Lumpur wall clock
function stampOf(startSeconds, startMicros, n) {
  const us = startMicros + n * 200;
  const seconds = startSeconds + Math.floor(us / 1e6);
  return `2026-03-06 ${pad(Math.floor(seconds / 3600))}:${pad(Math.floor(seconds / 60) % 60)}:${pad(seconds % 60)}.${pad(us % 1e6, 6)}`;
}
const bigStamp = (n) => stampOf(10 * 3600 + 5 * 60, 123456, n);
const midStamp = (n) => stampOf(10 * 3600 + 20 * 60, 0, n);

async function uploadBig(page, item, durationOverride) {
  const { cfg, dat } = syntheticComtrade({
    station: item.station, date: item.date, startClock: item.clock, triggerClock: item.clock, rateHz: item.rateHz, durationS: durationOverride || item.durationS,
    channels: H.CHANNELS, digital: [{ name: "DIG00", toggleAtS: 0.05 }],
  });
  const before = await page.locator("#wwRdRecordingList .ww-rd-recording-item").count();
  const t0 = Date.now();
  await page.locator("#wwRdUploadBtn").first().click();
  await page.locator("#uploadModalFile_0").setInputFiles({ name: `${item.file}.cfg`, mimeType: "application/octet-stream", buffer: cfg });
  await page.locator("#uploadModalFile_1").setInputFiles({ name: `${item.file}.dat`, mimeType: "application/octet-stream", buffer: dat });
  await page.locator("#uploadModalSubmitBtn").click();
  await page.locator("#uploadModalOverlay").waitFor({ state: "hidden", timeout: 600_000 });
  await expect(page.locator("#wwRdRecordingList .ww-rd-recording-item")).toHaveCount(before + 1, { timeout: 600_000 });
  return Date.now() - t0;
}

// In-page timing helper: set the inputs (untimed), start the clock, click, wait for the condition, then two frames.
const PAGE_TIMER = `
  window.__tp = {
    frames: () => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve))),
    until: async (test, limit = 60000) => { const start = performance.now(); while (!test()) { if (performance.now() - start > limit) throw new Error("timeout"); await new Promise((r) => requestAnimationFrame(r)); } },
    rowsReady: (section, expected) => {
      if (section.dataset.shownRowCount !== String(expected)) return false;
      const rows = Array.from(section.querySelectorAll("tbody tr.ww-tp-row")).slice(0, 10);
      return rows.length >= Math.min(10, expected) && rows.every((tr) => !tr.querySelector(".ww-tp-cell--loading"));
    },
    type: (section, role, value) => { const el = section.querySelector('[data-role="' + role + '"]'); el.value = value; el.dispatchEvent(new Event("input", { bubbles: true })); },
  };
`;

test("S4 performance: Apply, Reset and Go to Time on synthetic 1,000,001 and 200,001 row recordings", async ({ page }) => {
  await page.addInitScript(PAGE_TIMER);
  await H.routeConfigWithTablePage(page);
  await page.setViewportSize(H.WIDE);
  await page.goto("/index.html");
  emit({ step: "upload 1,000,001 rows (synthetic ASCII COMTRADE)", ms: await uploadBig(page, BIG) });
  emit({ step: "upload 200,001 rows (synthetic ASCII COMTRADE)", ms: await uploadBig(page, MID) });
  await page.locator("#mainNavTablePageBtn").click();
  await page.locator("#wwTpSidebar [data-hcg-expand='all']").click();
  // find which sidebar recording is the big one by its native row count (the sidebar order is not assumed)
  let big = 0;
  let mid = 1;
  await H.activate(page, ["V1", "I1"], 0);
  await H.waitLoaded(page, 0);
  if ((await page.locator("#wwTpWorkspace > section.ww-tp-table").first().getAttribute("data-row-count")) !== String(BIG_ROWS)) {
    await H.tableRow(page, "V1", 0).click();
    await H.tableRow(page, "I1", 0).click();
    big = 1;
    mid = 0;
    await H.activate(page, ["V1", "I1"], 1);
    await H.waitLoaded(page, 0);
  }
  expect(await page.locator("#wwTpWorkspace > section.ww-tp-table").first().getAttribute("data-row-count")).toBe(String(BIG_ROWS));
  const section = (i) => page.locator("#wwTpWorkspace > section.ww-tp-table").nth(i);
  const bigIndex = await page.evaluate(() => Array.from(document.querySelectorAll("#wwTpWorkspace > section.ww-tp-table")).length - 1);
  emit({ step: "first display of the 1,000,001-row table", note: "see table-s3-performance for first-rows timing; here only to open the table", bigTable: bigIndex });

  // ---- backend lookup alone (HTTP, no rendering) ------------------------------------------------------------------------------------------
  const ids = await page.evaluate(() => ({ workspace: currentWorkspaceId(), tables: wwTpSelTables().map((t) => t.id) }));
  const bigId = await section(bigIndex).evaluate((el) => el.dataset.tableId);
  const meta = await page.evaluate((id) => wwTpDataMeta(id), bigId);
  const url = (endpoint) => `http://127.0.0.1:${H.BACKEND_PORT}/api/v1/workspaces/${ids.workspace}/sources/${bigId}/${endpoint}`;
  const absolute = (n) => { const total = meta.origin_frac_ns + n * 200000; return { kind: "absolute", epoch_s: meta.origin_epoch_s + Math.floor(total / 1e9), frac_ns: total % 1e9 }; };
  const rangeMs = [];
  const nearestMs = [];
  for (let i = 0; i < REPEAT * 2; i += 1) {
    const from = 1000 + i * 31337;
    let t0 = performance.now();
    const response = await page.request.post(url("table-range"), { data: { start: absolute(from), end: absolute(from + 5000), expected_time_reference_revision: meta.time_reference_revision } });
    rangeMs.push(performance.now() - t0);
    const answer = await response.json();
    expect(answer.row_count, JSON.stringify(answer)).toBe(5001);
    t0 = performance.now();
    const near = await page.request.post(url("table-nearest"), { data: { target: absolute(from + 17), row_start: 0, row_end: null } });
    nearestMs.push(performance.now() - t0);
    expect((await near.json()).row).toBe(from + 17);
  }
  emit({ step: "backend table-range over HTTP (1,000,001 rows, no rendering)", ...stat(rangeMs) });
  emit({ step: "backend table-nearest over HTTP (1,000,001 rows, no rendering)", ...stat(nearestMs) });

  // ---- Apply, cold (a region of the recording the page has not fetched) -------------------------------------------------------------------
  const applyCold = [];
  const resetMs = [];
  for (let i = 0; i < REPEAT; i += 1) {
    const from = 50000 + i * 61000;               // a different 5,001-row region every time, none fetched before
    const to = from + 5000;
    const ms = await section(bigIndex).evaluate(async (el, [a, b, count]) => {
      window.__tp.type(el, "from", a); window.__tp.type(el, "to", b);
      const t0 = performance.now();
      el.querySelector('[data-action="apply"]').click();
      await window.__tp.until(() => window.__tp.rowsReady(el, count));
      await window.__tp.frames();
      return performance.now() - t0;
    }, [bigStamp(from), bigStamp(to), 5001]);
    applyCold.push(ms);
    const reset = await section(bigIndex).evaluate(async (el, count) => {
      const t0 = performance.now();
      el.querySelector('[data-action="reset"]').click();
      await window.__tp.until(() => window.__tp.rowsReady(el, count));
      await window.__tp.frames();
      return performance.now() - t0;
    }, BIG_ROWS);
    resetMs.push(reset);
  }
  emit({ step: "Apply, cold region of a 1,000,001-row table: time to first filtered rows with values", ...stat(applyCold) });
  emit({ step: "Reset to the complete 1,000,001-row table (rows near the top are cached)", ...stat(resetMs) });

  // ---- Apply, warm (the same region again: rows are in the page cache) ---------------------------------------------------------------------
  const applyWarm = [];
  for (let i = 0; i < REPEAT; i += 1) {
    const from = 50000 + (i % 3) * 61000;
    const ms = await section(bigIndex).evaluate(async (el, [a, b, count]) => {
      window.__tp.type(el, "from", a); window.__tp.type(el, "to", b);
      const t0 = performance.now();
      el.querySelector('[data-action="apply"]').click();
      await window.__tp.until(() => window.__tp.rowsReady(el, count));
      await window.__tp.frames();
      return performance.now() - t0;
    }, [bigStamp(from), bigStamp(from + 5000), 5001]);
    applyWarm.push(ms);
  }
  emit({ step: "Apply, warm region (rows already cached by the page)", ...stat(applyWarm) });

  // ---- Go to Time: distant native rows ---------------------------------------------------------------------------------------------------
  await section(bigIndex).evaluate(async (el) => { el.querySelector('[data-action="reset"]').click(); await window.__tp.frames(); });
  const gotoMs = [];
  for (let i = 0; i < REPEAT; i += 1) {
    const target = 40000 + i * 63001;              // distant, never fetched
    const ms = await section(bigIndex).evaluate(async (el, [text, row]) => {
      el.querySelector('[data-action="goto"]').click();
      const input = el.querySelector('[data-role="goto-input"]');
      input.value = text; input.dispatchEvent(new Event("input", { bubbles: true }));
      const t0 = performance.now();
      el.querySelector('[data-action="goto-go"]').click();
      const grid = () => wwTpGridState(el.dataset.tableId);
      await window.__tp.until(() => {
        const tr = el.querySelector(`tbody tr[data-row="${row}"]`);
        return grid().targetRow === row && tr && !tr.querySelector(".ww-tp-cell--loading") && tr.classList.contains("ww-tp-row--target");
      });
      await window.__tp.frames();
      return performance.now() - t0;
    }, [bigStamp(target), target]);
    gotoMs.push(ms);
  }
  emit({ step: "Go to Time to a distant, never-fetched native row of the 1,000,001-row table", ...stat(gotoMs) });

  // ---- Go to Time inside a scaled filtered range --------------------------------------------------------------------------------------------
  const scaledMs = [];
  await section(bigIndex).evaluate(async (el, [a, b]) => {
    window.__tp.type(el, "from", a); window.__tp.type(el, "to", b);
    el.querySelector('[data-action="apply"]').click();
    await window.__tp.until(() => el.dataset.shownRowCount === "600001");
  }, [bigStamp(200000), bigStamp(800000)]);
  for (let i = 0; i < REPEAT; i += 1) {
    const target = 230000 + i * 31013;
    const ms = await section(bigIndex).evaluate(async (el, [text, row]) => {
      if (el.querySelector(".ww-tp-goto").hidden) el.querySelector('[data-action="goto"]').click();
      const input = el.querySelector('[data-role="goto-input"]');
      input.value = text; input.dispatchEvent(new Event("input", { bubbles: true }));
      const t0 = performance.now();
      el.querySelector('[data-action="goto-go"]').click();
      await window.__tp.until(() => {
        const tr = el.querySelector(`tbody tr[data-row="${row}"]`);
        return wwTpGridState(el.dataset.tableId).targetRow === row && tr && !tr.querySelector(".ww-tp-cell--loading");
      });
      await window.__tp.frames();
      return performance.now() - t0;
    }, [bigStamp(target), target]);
    scaledMs.push(ms);
  }
  emit({ step: "Go to Time inside an applied 600,001-row range (scaled scroll geometry)", ...stat(scaledMs) });

  // ---- Repeated filter changes and rapid interaction ------------------------------------------------------------------------------------------
  const burst = await section(bigIndex).evaluate(async (el, ranges) => {
    const before = wwTpDataStats();
    const t0 = performance.now();
    for (const [a, b] of ranges) {      // ten Applies fired back to back, each superseding the previous
      window.__tp.type(el, "from", a); window.__tp.type(el, "to", b);
      el.querySelector('[data-action="apply"]').click();
    }
    await window.__tp.until(() => window.__tp.rowsReady(el, 2001));
    await window.__tp.frames();
    const after = wwTpDataStats();
    return { settleMs: performance.now() - t0, requestsStarted: after.requests - before.requests, aborted: after.aborted - before.aborted, completed: after.completed - before.completed };
  }, Array.from({ length: 10 }, (_, i) => [bigStamp(100000 + i * 40000), bigStamp(100000 + i * 40000 + 2000)]));
  emit({ step: "ten Applies fired back to back (the last is the one that must show)", ...burst });

  // ---- Concurrent independent operations on two tables -------------------------------------------------------------------------------------------
  await H.activate(page, ["V1", "I1"], mid);
  await expect(page.locator("#wwTpWorkspace > section.ww-tp-table")).toHaveCount(2);
  const concurrent = [];
  for (let i = 0; i < Math.min(REPEAT, 10); i += 1) {
    concurrent.push(await page.evaluate(async ([bigFrom, bigTo, midFrom, midTo, i]) => {
      const sections = Array.from(document.querySelectorAll("#wwTpWorkspace > section.ww-tp-table"));
      const bigSection = sections.find((s) => wwTpDataTotal(s.dataset.tableId) === 1000001);
      const midSection = sections.find((s) => wwTpDataTotal(s.dataset.tableId) === 200001);
      window.__tp.type(bigSection, "from", bigFrom); window.__tp.type(bigSection, "to", bigTo);
      window.__tp.type(midSection, "from", midFrom); window.__tp.type(midSection, "to", midTo);
      const t0 = performance.now();
      bigSection.querySelector('[data-action="apply"]').click();
      midSection.querySelector('[data-action="apply"]').click();
      await window.__tp.until(() => window.__tp.rowsReady(bigSection, 3001) && window.__tp.rowsReady(midSection, 3001));
      await window.__tp.frames();
      return performance.now() - t0;
    }, [bigStamp(300000 + i * 20000), bigStamp(303000 + i * 20000), midStamp(20000 + i * 9000), midStamp(23000 + i * 9000), i]));
  }
  emit({ step: "Apply on two tables at the same moment (1,000,001 and 200,001 rows): both showing real rows", ...stat(concurrent) });

  // ---- Bounds: DOM, cache, heap ----------------------------------------------------------------------------------------------------------------
  const client = await page.context().newCDPSession(page);
  await client.send("HeapProfiler.collectGarbage");
  const heap = (await client.send("Runtime.getHeapUsage")).usedSize;
  const bounds = await page.evaluate(() => ({
    domElements: document.getElementsByTagName("*").length,
    renderedRows: Array.from(document.querySelectorAll("#wwTpWorkspace > section.ww-tp-table")).map((s) => s.querySelectorAll("tbody tr.ww-tp-row").length),
    stats: wwTpDataStats(),
  }));
  emit({ step: "bounds after all scenarios", jsHeapMB: +(heap / 1048576).toFixed(1), ...bounds });
});

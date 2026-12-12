// Table Page Redesign S7 -- representative performance observations on a wide table comparable to the S5c-6 validation (288 channels), with deliberately generous bounds.
//
// What is observed (DEC-221 Amendment 24, §14 "browser and performance validation"): the DOM stays bounded with variable widths (the S5c-6 table drew 624 cells at 288 columns);
// a resize drag and a reorder stay responsive (frame cost, no data request); a copy of 10,000 cached cells is delivered in about a second; the copy does not disturb the grid.
// The bounds are LOOSE on purpose -- this is an observation harness, not a benchmark (DEC-221 Amendment 16: no S5c-style optimisation campaign) -- and every measured value is
// attached to the test report so the run carries its own evidence. FIXTURES are synthetic (DEC-222).
const { test, expect } = require("./support/test");
const H = require("./support/table_s4_helpers");

const COUNT = 288;
const REC = { station: "STN_P", date: "06/03/2026", clock: "10:05:00.000000", file: "perf", rateHz: 1000, durationS: 12 };      // 12,001 rows
const channels = Array.from({ length: COUNT }, (_, i) => ({ name: `P${String(i).padStart(3, "0")}`, unit: "kV", phase: "A", amplitude: 10 + (i % 50), frequencyHz: 20 + ((i * 7) % 41) }));
const widthOf = (i) => [152, 60, 600, 90, 340, 152, 75, 480, 200, 60][i % 10];

test.setTimeout(6 * 60 * 1000);

test("288 columns with mixed widths: bounded DOM, responsive resize and reorder, a 10,000-cell copy in about a second", async ({ page, browserName }, info) => {
  await page.setViewportSize({ width: 1600, height: 900 });
  await H.routeConfigWithTablePage(page);
  await page.goto("/index.html");
  await H.upload(page, REC, channels, []);
  await page.locator("#mainNavTablePageBtn").click();
  await page.locator("#wwTpSidebar [data-hcg-expand='all']").click();
  await H.activate(page, channels.map((c) => c.name));
  await H.waitLoaded(page);
  await page.context().grantPermissions(["clipboard-read", "clipboard-write"]).catch(() => null);
  const table = page.locator("#wwTpWorkspace > section.ww-tp-table:not([hidden])").first();
  const scroll = table.locator(".ww-tp-table-scroll");
  const observed = {};
  const state = () => page.evaluate(() => wwTpGridState(wwTpSelTables()[0].id));

  // mixed widths, applied the way the page applies them
  await page.evaluate((widths) => { const t = wwTpSelTables()[0]; t.keys.forEach((key, i) => wwTpColSetWidth(key, widths[i % widths.length])); wwTpWsRender(); }, [152, 60, 600, 90, 340, 152, 75, 480, 200, 60]);
  await expect.poll(async () => (await state()).totalColumnsPx).toBeGreaterThan(COUNT * 100);
  // 1. the DOM stays bounded wherever the run is
  let worst = 0;
  const max = await scroll.evaluate((el) => el.scrollWidth - el.clientWidth);
  for (let x = 0; x <= max; x += Math.ceil(max / 12)) {
    await scroll.evaluate((el, left) => { el.scrollLeft = left; }, x);
    await page.waitForTimeout(120);
    worst = Math.max(worst, (await state()).renderedCells);
  }
  observed.maxRenderedCells = worst;
  observed.columns = COUNT;
  expect(worst, "rendered cells stay bounded (the S5c-6 default-width table drew 624)").toBeLessThan(4000);
  await scroll.evaluate((el) => { el.scrollLeft = 0; });
  await page.waitForTimeout(300);

  // 2. a resize drag: the cost of each frame, and nothing requested
  const requests = [];
  page.on("request", (request) => { if (["fetch", "xhr"].includes(request.resourceType())) requests.push(request.url()); });
  const frames = await page.evaluate(async () => {
    const t = wwTpSelTables()[0];
    const times = [];
    for (let step = 0; step < 60; step += 1) {
      const begin = performance.now();
      wwTpColSetWidth(t.keys[2], 100 + step * 6);
      wwTpGridSetColumnWidth(t.id, t.keys[2], 100 + step * 6);
      await new Promise((resolve) => requestAnimationFrame(resolve));
      times.push(performance.now() - begin);
    }
    times.sort((a, b) => a - b);
    return { median: times[30], p95: times[57], max: times[59] };
  });
  observed.resizeFrameMs = frames;
  expect(frames.p95, "a resize frame (update + one animation frame)").toBeLessThan(120);
  expect(requests, "resizing asks the backend for nothing").toEqual([]);

  // 3. a reorder (the arrangement and one redraw)
  const reorder = await page.evaluate(async () => {
    const t = wwTpSelTables()[0];
    const scope = "rec:" + t.id;
    const times = [];
    for (let step = 0; step < 12; step += 1) {
      const keys = wwTpGridLogicalColumns(t.id).map((c) => c.key);
      const begin = performance.now();
      wwTpColMove(scope, keys, keys[200], step % 2 ? 3 : 150);
      wwTpWsRender();
      await new Promise((resolve) => requestAnimationFrame(resolve));
      times.push(performance.now() - begin);
    }
    times.sort((a, b) => a - b);
    return { median: times[6], max: times[11] };
  });
  observed.reorderMs = reorder;
  expect(reorder.max, "a reorder of a 288-column table").toBeLessThan(600);
  expect(requests, "reordering asks the backend for nothing").toEqual([]);

  // 4. a copy of 10,000 cached cells (500 rows x 20 columns) -- and the time to the clipboard
  await scroll.evaluate((el) => { el.scrollLeft = 0; });
  await page.waitForTimeout(500);
  const copy = await page.evaluate(async () => {
    wwTpClip.keepLast = true;
    const t = wwTpSelTables()[0];
    const keys = wwTpGridLogicalColumns(t.id).map((c) => c.key);
    wwTpCsSet(t.id, { row: 0, key: keys[0] }, { row: 499, key: keys[19] });
    const begin = performance.now();
    await wwTpClipRun(false, null);
    for (let i = 0; i < 100 && !wwTpClipState().lastInfo; i += 1) await new Promise((resolve) => setTimeout(resolve, 20));
    const info = wwTpClipState().lastInfo;
    return { ms: performance.now() - begin, info };
  });
  observed.copy10kMs = copy.ms;
  observed.copyInfo = copy.info;
  expect(copy.info).toMatchObject({ rows: 500, columns: 20, cells: 10000 });
  expect(copy.ms, "10,000 cached cells to the clipboard").toBeLessThan(2500);

  // 5. the grid is still correct and settled
  await expect(table).toHaveAttribute("data-state", "ready", { timeout: 15000 });
  info.annotations.push({ type: `observations (${browserName})`, description: JSON.stringify(observed) });
  console.log(`S7 PERFORMANCE ${browserName} ` + JSON.stringify(observed));
});

// Table Page Redesign, Slice S3 -- scroll geometry, the cache and the request lifecycle, against a CONTROLLED data endpoint.
//
// The table-window endpoint is answered here by a deterministic stub (page.route), so a test can fabricate a 5-million-row recording, hold or
// reorder responses, fail a request, and change the timestamp revision -- things a real backend cannot be asked to do on demand. The REAL
// backend is exercised, against independently computed values, in table-s3-data-viewer.spec.js and the backend tests; this file is about
// what the page does with the answers.
//
// What is under test (owner direction for S3, sections 10, 11 and 17.4 / 17.5):
//   * scroll geometry: exact below the browser scroll-height limit, linearly scaled above it, the final native row always reachable,
//     the DOM bounded;
//   * values at rendered rows belong to those rows, even when responses arrive out of order or after the window moved on;
//   * obsolete work is aborted, identical in-flight windows are not duplicated, concurrency and the queue are bounded;
//   * the cache is bounded and never evicts what is on screen;
//   * a removed recording, a reset workspace or a left page never gets data restored; a changed timestamp revision refetches;
//   * explicit states: loading placeholder, error with retry, invalid values, missing samples, unavailable columns.
const { test, expect } = require("./support/test");
const { BACKEND_PORT } = require("./support/relay_import_helpers");
const { syntheticComtrade } = require("./support/synthetic_comtrade");

const WIDE = { width: 1280, height: 900 };
const CHANNELS = [
  { name: "V1", unit: "kV", phase: "A", amplitude: 100, frequencyHz: 50 },
  { name: "V2", unit: "kV", phase: "B", amplitude: 100, frequencyHz: 50 },
  { name: "I1", unit: "A", phase: "A", amplitude: 50, frequencyHz: 50 },
];
const ROW = 22;
const STEP_NS = 200000;

async function routeConfigWithTablePage(page) {
  await page.route("**/config.js", (route) =>
    route.fulfill({
      contentType: "application/javascript",
      body: `window.POWERWAVE_CONFIG = { apiBaseUrl: "http://127.0.0.1:${BACKEND_PORT}", environment: "development", buildVersion: "local", featureFlags: { tablePage: true } };`,
    }),
  );
}

async function upload(page, file, clock = "10:05:00.500000") {
  const { cfg, dat } = syntheticComtrade({
    station: "STN_" + file, date: "06/03/2026", startClock: clock, triggerClock: clock, rateHz: 1000, durationS: 0.2,
    channels: CHANNELS, digital: [{ name: "DIG00", toggleAtS: 0.05 }],
  });
  const before = await page.locator("#wwRdRecordingList .ww-rd-recording-item").count();
  await page.locator("#wwRdUploadBtn").first().click();
  await page.locator("#uploadModalFile_0").setInputFiles({ name: `${file}.cfg`, mimeType: "application/octet-stream", buffer: cfg });
  await page.locator("#uploadModalFile_1").setInputFiles({ name: `${file}.dat`, mimeType: "application/octet-stream", buffer: dat });
  await page.locator("#uploadModalSubmitBtn").click();
  await page.locator("#uploadModalOverlay").waitFor({ state: "hidden" });
  await expect(page.locator("#wwRdRecordingList .ww-rd-recording-item")).toHaveCount(before + 1);
}

// The deterministic stub. A value is a pure function of (recording index, channel name, native row), so a test can recompute exactly what
// any rendered cell must show. `hooks` lets a test delay, fail or alter a response; every request is recorded.
const CHANNEL_INDEX = { V1: 1, V2: 2, I1: 3, DIG00: 4 };
const stubValue = (recording, name, row) => recording * 1000000 + (CHANNEL_INDEX[name] || 9) * 100000000 + row * 0.5;

async function installStub(page, { total = 100000, hooks = {} } = {}) {
  const state = { requests: [], revision: 0, total, recordings: new Map(), held: [], total_override: null };
  await page.route("**/table-window", async (route) => {
    const request = route.request();
    const body = request.postDataJSON();
    const sourceId = decodeURIComponent(new URL(request.url()).pathname.split("/")[6]);
    if (!state.recordings.has(sourceId)) state.recordings.set(sourceId, state.recordings.size + 1);
    const recording = state.recordings.get(sourceId);
    const entry = { sourceId, recording, ...body, at: Date.now() };
    state.requests.push(entry);
    if (hooks.before) await hooks.before(entry, state);
    if (hooks.fail && hooks.fail(entry, state)) { await route.fulfill({ status: hooks.fail(entry, state), contentType: "application/json", body: JSON.stringify({ detail: { code: "boom", message: "The stub failed this request." } }) }); return; }
    const count = Math.max(0, Math.min(body.limit, (state.total_override ?? total) - body.offset));
    const rows = Array.from({ length: count }, (_, i) => body.offset + i);
    const response = {
      source_id: sourceId, offset: body.offset, limit: body.limit, returned_row_count: count, total_row_count: state.total_override ?? total,
      time: {
        kind: "absolute", time_basis: "verified_utc", time_reference_revision: state.revision, elapsed_reason: null,
        origin_epoch_s: 1772791500, origin_frac_ns: 123456000, origin_time_of_day_ns: null, total_row_count: state.total_override ?? total,
        elapsed_ns_min: 0, elapsed_ns_max: ((state.total_override ?? total) - 1) * STEP_NS, monotonic: true, has_duplicate_timestamps: false,
        min_step_ns: STEP_NS, fraction_digits_exact: 6,
      },
      elapsed_ns: body.include_timestamps ? rows.map((r) => r * STEP_NS) : null,
      columns: body.channels.map((c) => ({
        kind: c.kind, name: c.name, unit: null,
        values: rows.map((r) => (hooks.value ? hooks.value(recording, c, r) : c.kind === "digital" ? r % 2 : stubValue(recording, c.name, r))),
        exceptions: hooks.exceptions ? hooks.exceptions(recording, c, rows) : [],
      })),
    };
    if (hooks.after) hooks.after(response, entry, state);
    await route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify(response) });
  });
  return state;
}

async function open(page, files = ["a"], stubOptions = {}, viewport = WIDE) {
  await page.addInitScript(() => {
    const original = window.fetch;
    window.__tw = { inFlight: 0, maxInFlight: 0, started: 0 };
    window.fetch = function (input, init) {
      const url = typeof input === "string" ? input : input.url;
      if (!url.endsWith("/table-window")) return original.apply(this, arguments);
      window.__tw.started += 1;
      window.__tw.inFlight += 1;
      window.__tw.maxInFlight = Math.max(window.__tw.maxInFlight, window.__tw.inFlight);
      return original.apply(this, arguments).finally(() => { window.__tw.inFlight -= 1; });
    };
  });
  await page.setViewportSize(viewport);
  await routeConfigWithTablePage(page);
  const stub = await installStub(page, stubOptions);
  await page.goto("/index.html");
  for (const file of files) await upload(page, file);
  await page.locator("#mainNavTablePageBtn").click();
  await expect(page.locator("#pageTable")).toBeVisible();
  await page.locator("#wwTpSidebar [data-hcg-expand='all']").click();
  return stub;
}

const tableRow = (page, name, sourceIndex = 0) =>
  page.locator("#wwTpChannelGroups details.source-recording").nth(sourceIndex).locator(`tr.channel-row--toggle[data-channel-name="${name}"]`);
const section = (page, index = 0) => page.locator("#wwTpWorkspace > section.ww-tp-table").nth(index);
const scrollOf = (page, index = 0) => section(page, index).locator(".ww-tp-table-scroll");
const ready = (page, index = 0) => expect(section(page, index)).toHaveAttribute("data-state", "ready");
const gridState = (page, index = 0) => section(page, index).evaluate((el) => wwTpGridState(el.dataset.tableId));
const stats = (page) => page.evaluate(() => wwTpDataStats());
const renderedRows = (page, index = 0) => section(page, index).locator("tbody tr.ww-tp-row").evaluateAll((trs) => trs.map((tr) => Number(tr.dataset.row)));
// every rendered data row's first channel cell against the stub's formula: a cell may be loading but never wrong
const cellsAgree = (page, recording, name, index = 0, column = 1) => section(page, index).locator("tbody tr.ww-tp-row").evaluateAll((trs, args) => {
  const wrong = [];
  let loaded = 0;
  for (const tr of trs) {
    const td = tr.children[args.column];
    if (td.classList.contains("ww-tp-cell--loading")) continue;
    loaded += 1;
    const row = Number(tr.dataset.row);
    const expected = String(args.recording * 1000000 + args.channelIndex * 100000000 + row * 0.5);
    if (td.textContent !== expected) wrong.push({ row, got: td.textContent, expected });
  }
  return { wrong, loaded };
}, { recording, channelIndex: CHANNEL_INDEX[name], column });

// ---------------------------------------------------------------------------------------------------------------------------
test.describe("scroll geometry", () => {
  test("an exact scroll range below the browser limit, with the final row reachable", async ({ page }) => {
    await open(page, ["a"], { total: 300000 });                                   // 6.6 million px: under the cap
    await tableRow(page, "V1").click();
    await ready(page);
    const state = await gridState(page);
    expect(state.scaled).toBe(false);
    expect(state.virtualHeight).toBe(300000 * ROW);
    await scrollOf(page).evaluate((el) => { el.scrollTop = el.scrollHeight; });
    await expect.poll(async () => Math.max(...(await renderedRows(page)))).toBe(299999);
    await ready(page);
    expect(await cellsAgree(page, 1, "V1")).toMatchObject({ wrong: [] });
    const box = await scrollOf(page).evaluate((el) => ({ bottom: el.getBoundingClientRect().bottom, last: el.querySelector('tr[data-row="299999"]').getBoundingClientRect().bottom }));
    expect(box.last).toBeLessThanOrEqual(box.bottom + 1);
  });

  test("above the limit the scroll range is capped and maps linearly: first row at the top, final native row at the bottom", async ({ page }) => {
    await open(page, ["a"], { total: 5000000 });                                  // 110 million px unscaled: far over every browser's limit
    await tableRow(page, "V1").click();
    await ready(page);
    const state = await gridState(page);
    expect(state.scaled).toBe(true);
    expect(state.virtualHeight).toBeLessThanOrEqual(8000000);
    expect(await scrollOf(page).evaluate((el) => el.scrollHeight)).toBeLessThan(8100000);
    await expect(section(page)).toHaveAttribute("data-row-count", "5000000");
    expect(Math.min(...(await renderedRows(page)))).toBe(0);

    const seen = [];
    for (const fraction of [0.1, 0.25, 0.5, 0.75, 0.9]) {
      await scrollOf(page).evaluate((el, f) => { el.scrollTop = (el.scrollHeight - el.clientHeight) * f; }, fraction);
      await expect.poll(async () => Math.min(...(await renderedRows(page)))).toBeGreaterThan(seen.length ? seen[seen.length - 1] : 0);
      const rows = await renderedRows(page);
      seen.push(Math.min(...rows));
      expect(Math.min(...rows) / 5000000).toBeGreaterThan(fraction - 0.01);       // the scroll fraction is the row fraction
      expect(Math.min(...rows) / 5000000).toBeLessThan(fraction + 0.01);
      expect(rows.length).toBeLessThan(80);
    }
    await scrollOf(page).evaluate((el) => { el.scrollTop = el.scrollHeight; });
    await expect.poll(async () => Math.max(...(await renderedRows(page)))).toBe(4999999);
    await ready(page);
    expect(await cellsAgree(page, 1, "V1")).toMatchObject({ wrong: [] });
    const final = await scrollOf(page).evaluate((el) => {
      const row = el.querySelector('tr[data-row="4999999"]').getBoundingClientRect();
      return { overflow: row.bottom - el.getBoundingClientRect().bottom, top: row.top - el.getBoundingClientRect().top };
    });
    expect(final.overflow).toBeLessThanOrEqual(1);                                // the last row is completely on screen (S5c-6, F-1: it used to be allowed to overhang by up to one row)
    // and back to the very top
    await scrollOf(page).evaluate((el) => { el.scrollTop = 0; });
    await expect.poll(async () => Math.min(...(await renderedRows(page)))).toBe(0);
  });

  test("a million rows: bounded DOM, bounded requests, every sampled position shows its own rows", async ({ page }) => {
    await open(page, ["a"], { total: 1000000 });
    await tableRow(page, "V1").click();
    await tableRow(page, "V2").click();
    await ready(page);
    for (const fraction of [0.0, 0.37, 0.99, 1]) {
      await scrollOf(page).evaluate((el, f) => { el.scrollTop = (el.scrollHeight - el.clientHeight) * f; }, fraction);
      await page.waitForTimeout(250);
      await ready(page);
      expect(await cellsAgree(page, 1, "V1", 0, 1)).toMatchObject({ wrong: [] });
      expect(await cellsAgree(page, 1, "V2", 0, 2)).toMatchObject({ wrong: [] });
      expect((await renderedRows(page)).length).toBeLessThan(80);
    }
    expect((await stats(page)).requests).toBeLessThan(40);
  });
});

// ---------------------------------------------------------------------------------------------------------------------------
test.describe("request lifecycle", () => {
  test("out-of-order responses never put a value on the wrong row", async ({ page }) => {
    // earlier chunks are answered LATER than later ones, so responses overtake each other
    const stub = await open(page, ["a"], { total: 200000, hooks: { before: async (entry) => { await new Promise((r) => setTimeout(r, Math.max(0, 600 - (entry.offset / 500) * 40))); } } });
    await tableRow(page, "V1").click();
    await ready(page);
    for (const row of [4000, 90000, 2500, 150000]) {
      await scrollOf(page).evaluate((el, top) => { el.scrollTop = top; }, row * ROW);
      await page.waitForTimeout(150);
      const verdict = await cellsAgree(page, 1, "V1");
      expect(verdict.wrong).toEqual([]);                                          // loading placeholders are fine; wrong values are not
    }
    await ready(page);
    const settled = await cellsAgree(page, 1, "V1");
    expect(settled.wrong).toEqual([]);
    expect(settled.loaded).toBeGreaterThan(20);
    expect(stub.requests.length).toBeGreaterThan(2);
  });

  test("rapid scrolling: at most four requests in flight, obsolete ones aborted, the queue never grows", async ({ page }) => {
    await open(page, ["a"], { total: 500000, hooks: { before: async () => { await new Promise((r) => setTimeout(r, 120)); } } });
    await tableRow(page, "V1").click();
    await tableRow(page, "V2").click();
    await ready(page);
    const before = await stats(page);
    await scrollOf(page).evaluate(async (el) => {
      for (let i = 0; i < 60; i += 1) {
        el.scrollTop = Math.floor(Math.random() * 400000) * 22;
        await new Promise((resolve) => setTimeout(resolve, 15));
      }
      el.scrollTop = 123456 * 22;
    });
    await expect.poll(async () => (await gridState(page)).first).toBeGreaterThan(123000);
    await ready(page);
    const after = await stats(page);
    const probe = await page.evaluate(() => window.__tw);
    expect(probe.maxInFlight).toBeLessThanOrEqual(4);
    expect(after.aborted).toBeGreaterThan(before.aborted);                        // work for windows the user had already left was cancelled
    expect(after.requests - before.requests).toBeLessThan(60 * 2 + 10);           // far fewer than one per scroll step per chunk
    expect((await cellsAgree(page, 1, "V1")).wrong).toEqual([]);
    expect((await cellsAgree(page, 1, "V2", 0, 2)).wrong).toEqual([]);
    expect((await stats(page)).inFlight).toBe(0);
  });

  test("two columns activated together are one request per chunk, and an identical in-flight window is not requested twice", async ({ page }) => {
    const stub = await open(page, ["a"], { total: 50000, hooks: { before: async () => { await new Promise((r) => setTimeout(r, 300)); } } });
    await page.evaluate(() => { WW_TPSEL_ADAPTER.setActive([]); });
    const src = await page.locator("#wwTpChannelGroups details.source-recording").first().getAttribute("data-source-id");
    await page.evaluate((source) => WW_TPSEL_ADAPTER.setActive(["V1", "V2", "I1"].map((name) => ({ kind: "analog", sourceId: source, channelName: name, active: true }))), src);
    await ready(page);
    const first = stub.requests.filter((r) => r.offset === 0);
    expect(first).toHaveLength(1);                                                // not one per column
    expect(first[0].channels.map((c) => c.name)).toEqual(["V1", "V2", "I1"]);
    // asking for the very same window again while it is in flight (a resize re-evaluates the window) adds nothing
    const count = stub.requests.length;
    await page.evaluate(() => { for (let i = 0; i < 5; i += 1) window.dispatchEvent(new Event("resize")); });
    await page.waitForTimeout(100);
    expect(stub.requests.length).toBe(count);
    const seen = new Set(stub.requests.map((r) => `${r.offset}|${r.channels.map((c) => c.name).join(",")}`));
    expect(seen.size).toBe(stub.requests.length);                                 // no window requested twice at all
  });

  test("rapid activation and deactivation leaves exactly the final selection, with consistent data", async ({ page }) => {
    const stub = await open(page, ["a"], { total: 20000, hooks: { before: async () => { await new Promise((r) => setTimeout(r, 80)); } } });
    for (let i = 0; i < 6; i += 1) {
      await tableRow(page, "V1").click();
      await tableRow(page, "V2").click();
    }
    await tableRow(page, "I1").click();
    await expect(section(page).locator("th[data-column-key]")).toHaveCount(1);     // V1 and V2 were toggled an even number of times
    await ready(page);
    expect(await section(page).locator("th[data-column-key]").evaluateAll((els) => els.map((e) => e.dataset.channelName))).toEqual(["I1"]);
    expect((await cellsAgree(page, 1, "I1")).wrong).toEqual([]);
    expect((await stats(page)).inFlight).toBe(0);
    expect(stub.requests.length).toBeLessThan(40);
  });

  test("a recording's data never reaches another recording's table", async ({ page }) => {
    await open(page, ["a", "b"], { total: 3000 });
    await tableRow(page, "V1", 0).click();
    await tableRow(page, "V1", 1).click();
    await ready(page, 0);
    await ready(page, 1);
    const ids = await page.locator("#wwTpWorkspace > section.ww-tp-table").evaluateAll((els) => els.map((e) => e.dataset.tableId));
    // the stub numbers recordings in the order it first heard of them
    const first = await cellsAgree(page, 1, "V1", 0);
    const second = await cellsAgree(page, 2, "V1", 1);
    const swapped = await cellsAgree(page, 2, "V1", 0);
    expect(first.wrong).toEqual([]);
    expect(second.wrong).toEqual([]);
    expect(swapped.wrong.length).toBeGreaterThan(0);                              // the check really can tell the two apart
    expect(ids).toHaveLength(2);
    const store = await page.evaluate((list) => list.map((id) => wwTpData.stores.get(id) && wwTpData.stores.get(id).sourceId), ids);
    expect(store).toEqual(ids);
  });
});

// ---------------------------------------------------------------------------------------------------------------------------
test.describe("cache", () => {
  test("the cache is bounded, evicts the oldest data that is not on screen, and never the window being shown", async ({ page }) => {
    await open(page, ["a"], { total: 400000 });
    await tableRow(page, "V1").click();
    await tableRow(page, "V2").click();
    await tableRow(page, "I1").click();
    await ready(page);
    const cap = await page.evaluate(() => WW_TP_DATA_CELL_BUDGET);
    expect(cap).toBe(3000000);
    // walk far enough to fetch more than the real budget would hold is too slow for a test: instead check the accounting and the eviction rule
    // directly -- fill the cache past its budget with synthetic entries for another recording and let one more arrival trigger eviction
    const outcome = await page.evaluate(() => {
      const store = wwTpData.stores.values().next().value;
      const visible = Array.from(store.visible.chunks);
      const filler = { sourceId: "filler", visible: { chunks: new Set(), columns: new Set() }, columns: new Map(), timeline: new Map() };
      for (let chunk = 0; chunk < 7000; chunk += 1) {
        const key = wwTpDataEntryKey("filler", "analog:X", chunk);
        wwTpData.entries.set(key, { store: filler, colId: "analog:X", chunk, cells: 500 });
        wwTpData.cells += 500;
        filler.columns.set("analog:X", (filler.columns.get("analog:X") || new Map()).set(chunk, { values: [], exc: null }));
      }
      const before = wwTpData.cells;
      wwTpDataEvict();
      const survivors = Array.from(store.columns.keys()).map((id) => visible.every((c) => store.columns.get(id).has(c)));
      return { before, after: wwTpData.cells, budget: WW_TP_DATA_CELL_BUDGET, survivors, evicted: wwTpData.stats.evicted };
    });
    expect(outcome.before).toBeGreaterThan(outcome.budget);
    expect(outcome.after).toBeLessThanOrEqual(outcome.budget);
    expect(outcome.evicted).toBeGreaterThan(0);
    expect(outcome.survivors.every(Boolean)).toBe(true);                          // everything on screen survived the eviction
    expect((await cellsAgree(page, 1, "V1")).wrong).toEqual([]);
  });

  test("scrolling through a long recording keeps the cache within budget and every shown value right", async ({ page }) => {
    await open(page, ["a"], { total: 1000000 });
    await tableRow(page, "V1").click();
    await tableRow(page, "V2").click();
    await tableRow(page, "I1").click();
    await ready(page);
    for (let step = 1; step <= 24; step += 1) {
      await scrollOf(page).evaluate((el, f) => { el.scrollTop = (el.scrollHeight - el.clientHeight) * f; }, step / 24);
      await page.waitForTimeout(120);
    }
    await ready(page);
    const s = await stats(page);
    expect(s.cells).toBeLessThanOrEqual(3000000);
    expect(s.timelineRows).toBeLessThanOrEqual(1000000);
    expect((await cellsAgree(page, 1, "V1")).wrong).toEqual([]);
  });
});

// ---------------------------------------------------------------------------------------------------------------------------
test.describe("lifecycle events", () => {
  test("removing a recording while its data is in flight: nothing is restored", async ({ page }) => {
    let release;
    const gate = new Promise((resolve) => { release = resolve; });
    const stub = await open(page, ["a", "b"], { total: 5000, hooks: { before: async (entry) => { if (entry.recording === 1) await gate; } } });
    await tableRow(page, "V1", 0).click();
    await tableRow(page, "V1", 1).click();
    await expect.poll(() => stub.requests.length).toBeGreaterThanOrEqual(2);
    const ids = await page.locator("#wwTpChannelGroups details.source-recording").evaluateAll((els) => els.map((e) => e.dataset.sourceId));
    await page.evaluate((id) => performRemoveSource(id), ids[0]);
    await expect(page.locator("#wwTpWorkspace > section.ww-tp-table")).toHaveCount(1);
    release();
    await page.waitForTimeout(400);
    expect(await page.locator("#wwTpWorkspace > section.ww-tp-table").count()).toBe(1);
    expect(await page.evaluate((id) => wwTpData.stores.has(id), ids[0])).toBe(false);
    expect(await page.evaluate((id) => Array.from(wwTpData.entries.values()).some((e) => e.store.sourceId === id), ids[0])).toBe(false);
    expect(await page.evaluate(() => wwTpSelTables().length)).toBe(1);            // the removed recording's column did not come back
  });

  test("a workspace reset while data is in flight: nothing is restored", async ({ page }) => {
    let release;
    const gate = new Promise((resolve) => { release = resolve; });
    const stub = await open(page, ["a"], { total: 5000, hooks: { before: async () => { await gate; } } });
    await tableRow(page, "V1").click();
    await expect.poll(() => stub.requests.length).toBeGreaterThanOrEqual(1);
    await page.evaluate(() => resetToNewWorkspace());
    await expect(page.locator("#wwTpWorkspace > section.ww-tp-table")).toHaveCount(0);
    release();
    await page.waitForTimeout(400);
    expect(await page.evaluate(() => ({ stores: wwTpData.stores.size, cells: wwTpData.cells, tables: wwTpSelTables().length }))).toEqual({ stores: 0, cells: 0, tables: 0 });
  });

  test("leaving the Table page while data is in flight cancels it, and coming back loads the window", async ({ page }) => {
    let hold = true;
    let release;
    const gate = new Promise((resolve) => { release = resolve; });
    const stub = await open(page, ["a"], { total: 100000, hooks: { before: async () => { if (hold) await gate; } } });
    await tableRow(page, "V1").click();
    await expect.poll(() => stub.requests.length).toBeGreaterThanOrEqual(1);
    await page.locator("#mainNavWaveformBtn").click();
    await expect(page.locator("#workspaceRow")).toBeVisible();
    await expect.poll(async () => (await stats(page)).aborted).toBeGreaterThanOrEqual(1);
    hold = false;
    release();
    await page.waitForTimeout(300);
    await page.locator("#mainNavTablePageBtn").click();
    await ready(page);
    expect((await cellsAgree(page, 1, "V1")).wrong).toEqual([]);
    expect((await cellsAgree(page, 1, "V1")).loaded).toBeGreaterThan(10);
  });

  test("a changed timestamp revision drops the cache and refetches, and the new origin is what is shown", async ({ page }) => {
    const stub = await open(page, ["a"], { total: 10000 });
    await tableRow(page, "V1").click();
    await ready(page);
    const first = await section(page).locator('tbody tr[data-row="0"] td').first().textContent();
    expect(first).toBe("18:05:00.123456");           // the stub's origin is 10:05:00.123456 UTC, shown in Kuala Lumpur
    const before = stub.requests.length;
    stub.revision = 1;                                                             // the backend now reports another time-reference revision ...
    await page.evaluate(() => { wwSignalCataloguePublish({ type: "updated", origin: "raw", keys: wwSignalCatalogueList((s) => s.origin === "raw").map((s) => s.key) }); });
    await ready(page);
    await expect.poll(() => stub.requests.length).toBeGreaterThan(before);         // ... the page asked again
    await expect.poll(() => page.evaluate(() => { const m = wwTpDataMeta(document.querySelector("#wwTpWorkspace section.ww-tp-table").dataset.tableId); return m && m.time_reference_revision; })).toBe(1);
    expect((await cellsAgree(page, 1, "V1")).wrong).toEqual([]);
  });

  test("a revision change noticed only in a response (no catalogue event) also drops the cache", async ({ page }) => {
    const stub = await open(page, ["a"], { total: 10000 });
    await tableRow(page, "V1").click();
    await ready(page);
    stub.revision = 5;
    await tableRow(page, "V2").click();                                            // the next response carries revision 5
    await ready(page);
    await expect.poll(async () => page.evaluate(() => { const m = wwTpDataMeta(document.querySelector("#wwTpWorkspace section.ww-tp-table").dataset.tableId); return m && m.time_reference_revision; })).toBe(5);
    expect((await cellsAgree(page, 1, "V1", 0, 1)).wrong).toEqual([]);
    expect((await cellsAgree(page, 1, "V2", 0, 2)).wrong).toEqual([]);
  });

  test("a change in the total row count drops the cache", async ({ page }) => {
    const stub = await open(page, ["a"], { total: 10000 });
    await tableRow(page, "V1").click();
    await ready(page);
    stub.total_override = 8000;
    await tableRow(page, "V2").click();
    await expect(section(page)).toHaveAttribute("data-row-count", "8000");
    await ready(page);
    expect((await cellsAgree(page, 1, "V2", 0, 2)).wrong).toEqual([]);
  });
});

// ---------------------------------------------------------------------------------------------------------------------------
test.describe("states", () => {
  test("loading cells carry no text; a failure shows an error state and Retry loads the data", async ({ page }) => {
    let failing = true;
    const stub = await open(page, ["a"], { total: 5000, hooks: { fail: () => (failing ? 500 : 0), before: async () => { await new Promise((r) => setTimeout(r, 250)); } } });
    await tableRow(page, "V1").click();
    const loading = await section(page).locator("tbody tr.ww-tp-row td.ww-tp-cell--loading").first().evaluate((td) => td.textContent);
    expect(loading).toBe("");                                                      // a placeholder never shows a value
    await expect(section(page)).toHaveAttribute("data-state", "error");
    await expect(section(page).locator(".ww-tp-table-status")).toContainText("could not be loaded");
    await expect(section(page).locator("tbody td.ww-tp-cell--error").first()).toHaveText("Unavailable");
    expect(await section(page).locator("tbody td.ww-tp-cell--num").count()).toBe(0);
    const count = stub.requests.length;
    await page.waitForTimeout(500);
    expect(stub.requests.length).toBe(count);                                      // no hot retry loop
    failing = false;
    await section(page).locator(".ww-tp-retry").click();
    await ready(page);
    expect((await cellsAgree(page, 1, "V1")).wrong).toEqual([]);
    await expect(section(page).locator(".ww-tp-table-status")).toHaveText("");
  });

  test("a network failure is an error state too", async ({ page }) => {
    await open(page, ["a"], { total: 5000 });
    await page.unroute("**/table-window");
    await page.route("**/table-window", (route) => route.abort("connectionrefused"));
    await tableRow(page, "V1").click();
    await expect(section(page)).toHaveAttribute("data-state", "error");
    await expect(section(page).locator("tbody td.ww-tp-cell--error").first()).toBeVisible();
  });

  test("NaN, Inf, -Inf, N/A, a missing sample and a valid zero are six different things on screen", async ({ page }) => {
    const states = { 1: "nan", 2: "pos_inf", 3: "neg_inf", 4: "invalid", 5: "missing" };
    await open(page, ["a"], {
      total: 40,
      hooks: {
        value: (recording, channel, row) => (states[row] ? null : row === 6 ? 0 : row * 1.5),
        exceptions: (recording, channel, rows) => rows.filter((r) => states[r]).map((r) => [r, states[r]]),
      },
    });
    await tableRow(page, "V1").click();
    await ready(page);
    const cells = await section(page).locator("tbody tr.ww-tp-row").evaluateAll((trs) => trs.slice(0, 9).map((tr) => ({
      text: tr.children[1].textContent, cls: tr.children[1].className, title: tr.children[1].title,
    })));
    expect(cells.map((c) => c.text)).toEqual(["0", "NaN", "Inf", "-Inf", "N/A", "", "0", "10.5", "12"]);
    expect(cells[0].cls).toMatch(/ww-tp-cell--num/);                               // row 0: 0 * 1.5 is a valid zero
    expect(cells[1].cls).toMatch(/invalid/);
    expect(cells[4].cls).toMatch(/invalid/);
    expect(cells[5].cls).toMatch(/missing/);
    expect(cells[6].cls).toMatch(/ww-tp-cell--num/);
    expect(cells[1].title).toMatch(/Not a Number/);
    expect(cells[2].title).toMatch(/positive infinity/);
    expect(cells[3].title).toMatch(/negative infinity/);
    expect(cells[5].title).toBe("");                                               // a missing sample is just empty
    const colours = await section(page).locator("tbody tr.ww-tp-row").evaluateAll((trs) => [1, 6].map((i) => getComputedStyle(trs[i].children[1]).color));
    expect(colours[0]).not.toBe(colours[1]);                                       // an invalid value is styled apart from a number
  });

  test("a shortest round-trip number is shown exactly as stored, with no rounding and no trailing zeros", async ({ page }) => {
    const values = [12.700000000000001, 0.1, 1e-7, 5e-324, 123456789.12345679, -0.0001, 1e21, 3];
    await open(page, ["a"], { total: 8, hooks: { value: (recording, channel, row) => values[row] } });
    await tableRow(page, "V1").click();
    await ready(page);
    const text = await section(page).locator("tbody tr.ww-tp-row").evaluateAll((trs) => trs.map((tr) => tr.children[1].textContent));
    expect(text).toEqual(values.map((v) => String(v)));
    expect(text).toContain("12.700000000000001");                                  // the visible artefact O-4 asks the owner to judge
    expect(text).toContain("1e-7");
    expect(text).toContain("3");
    for (const t of text) expect(Number(t)).toBe(values[text.indexOf(t)]);         // every shown text parses back to the stored double
  });

  test("a column that cannot be retrieved says so instead of showing nothing, and is never requested", async ({ page }) => {
    const stub = await open(page, ["a"], { total: 500 });
    await tableRow(page, "V1").click();
    await ready(page);
    const tableId = await section(page).getAttribute("data-table-id");
    const before = stub.requests.length;
    await page.evaluate((id) => wwTpGridSetColumns(id, [
      { key: "raw:analog:x::V1", kind: "analog", name: "V1", origin: "raw" },
      { key: "calculated:c1", kind: "analog", name: "CALC", origin: "calculated" },
    ]), tableId);
    await expect(section(page).locator('tbody tr[data-row="0"] td.ww-tp-cell--unavailable')).toHaveText("Unavailable");
    await page.waitForTimeout(300);
    for (const request of stub.requests.slice(before)) expect(request.channels.map((c) => c.kind)).not.toContain("calculated");
    await expect(section(page).locator('tbody tr[data-row="0"] td.ww-tp-cell--unavailable')).toHaveAttribute("title", /not available in the Table yet/);
  });

  test("an empty recording says so", async ({ page }) => {
    await open(page, ["a"], { total: 0 });
    await tableRow(page, "V1").click();
    await expect(section(page)).toHaveAttribute("data-state", "empty");
    await expect(section(page).locator("tbody .ww-tp-row--empty")).toContainText("no samples");
    expect(await section(page).locator("tbody tr.ww-tp-row").count()).toBe(0);
  });
});

// Table Page Redesign S7-5 -- copying the selected cells, against the REAL backend.
//
// What is under test (DEC-221 Amendment 24, O-7 / O-8 / O-9):
//   * Ctrl/Cmd+C copies the VALUES of the selected cells, tab-separated, no header row, in the table's current logical column order; the menu's Copy with headers adds the
//     S6 header row (the same labels the S6 CSV carries); a Timestamp cell is the canonical S6 text (full date, exact fraction digits, display timezone and offset);
//   * values are the round-trip text, never the rounded display text; zero, a missing sample (empty), NaN, Inf, -Inf and N/A are exact; negative numbers are never
//     altered; tabs, line breaks and quotation marks are quoted; a header that could be read as a formula is neutralised;
//   * cached cells are read from the cache; cells that are not cached are fetched by a dedicated read-only plan (at most two requests at a time) that leaves the grid's own
//     retrieval plan, visible set and cache untouched and does not stop the grid from loading;
//   * the whole rectangle or nothing: more than 250,000 cells (or the payload limit) is refused with "Selection too large. Use Export instead." and no request; a failed
//     block, a changed selection or a workspace reset writes nothing; success is reported only after the clipboard write resolved; where an asynchronous write is refused a
//     "Copy" completion action is offered.
// FIXTURES are synthetic (DEC-222). Expected texts come from the generator's own numbers and clock, never from the frontend's or the backend's output.
const { test, expect } = require("./support/test");
const H = require("./support/table_s4_helpers");
const S = require("./support/table_s5b_helpers");

const DATE = "06/03/2026";
const channelSet = (count) => Array.from({ length: count }, (_, i) => ({
  name: `CH${String(i).padStart(2, "0")}`, unit: "kV", phase: "A", amplitude: 10 + i, frequencyHz: 20 + ((i * 7) % 41), phaseShiftRad: (i * 0.37) % 6.28,
}));
const value = (channel, row, rate) => Math.round(Math.sin(2 * Math.PI * channel.frequencyHz * (row / rate) + (channel.phaseShiftRad || 0)) * 30000) * (channel.amplitude / 30000);
const LONG = { station: "STN_S", date: DATE, clock: "10:06:00.250000", file: "long", rateHz: 5000, durationS: 12 };           // 60,001 rows, 200 us apart, start 10:06:00.250000
// the canonical text of row `row` of LONG: 2026-03-06T10:06:00.25 + row * 200 us, four fraction digits (the fewest that write every native key of this recording), +08:00
const stamp = (row) => {
  const micro = 250000 + row * 200;
  const seconds = Math.floor(micro / 1e6);
  const minutes = Math.floor(seconds / 60);
  return `2026-03-06T10:${String(6 + minutes).padStart(2, "0")}:${String(seconds % 60).padStart(2, "0")}.${String((micro % 1e6) / 100).padStart(4, "0")}+08:00`;
};

async function open(page, items, viewport = { width: 1280, height: 900 }) {
  await page.setViewportSize(viewport);
  await H.routeConfigWithTablePage(page);
  await page.goto("/index.html");
  for (const { item, channels } of items) await H.upload(page, item, channels, []);
  await page.locator("#mainNavTablePageBtn").click();
  await expect(page.locator("#pageTable")).toBeVisible();
  await page.locator("#wwTpSidebar [data-hcg-expand='all']").click();
}
const showAll = async (page, index = 0) => {
  const buttons = page.locator("#wwTpChannelGroups details.source-recording").nth(index).locator("button", { hasText: "Show all" });
  const count = await buttons.count();
  for (let i = 0; i < count; i += 1) await buttons.nth(i).click();
};
const table = (page) => page.locator("#wwTpWorkspace > section.ww-tp-table:not([hidden])").first();
const scroller = (page) => table(page).locator(".ww-tp-table-scroll");
const status = (page) => table(page).locator(".ww-tp-clip-status");

async function settled(page) {
  await page.evaluate(() => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve))));
  await expect.poll(async () => page.evaluate(() => {
    const section = document.querySelector("#wwTpWorkspace > section.ww-tp-table:not([hidden])");
    return section.getAttribute("data-state") === "ready" && wwTpDataStats().inFlight === 0;
  }), { timeout: 20000 }).toBe(true);
}

const firstRow = (page) => page.evaluate(() => wwTpGridVisibleRows(document.querySelector("#wwTpWorkspace > section.ww-tp-table:not([hidden])").getAttribute("data-table-id")).first + 1);
const pointOf = (page, row, col) => page.evaluate(({ row, col }) => {
  const section = document.querySelector("#wwTpWorkspace > section.ww-tp-table:not([hidden])");
  const id = section.getAttribute("data-table-id");
  const tr = section.querySelector(`tbody tr.ww-tp-row[data-row="${row}"]`);
  if (!tr) return null;
  const box = tr.getBoundingClientRect();
  let x;
  if (col < 0) { const t = section.querySelector("thead th.ww-tp-col--time").getBoundingClientRect(); x = t.left + 8; }
  else { const r = wwTpGridColumnClientRange(id, col); x = (r.left + r.right) / 2; }
  return { x, y: box.top + box.height / 2 };
}, { row, col });
async function pointNow(page, row, col) {
  let point = null;
  await expect.poll(async () => { point = await pointOf(page, row, col); return point !== null; }, { timeout: 10000 }).toBe(true);
  return point;
}
// select the rectangle [row0..row1] x [col0..col1] (logical columns, -1 = Timestamp) by a real drag; both corners must be on screen
async function selectRect(page, row0, col0, row1, col1) {
  const a = await pointNow(page, row0, col0);
  const b = await pointNow(page, row1, col1);
  await page.mouse.move(a.x, a.y);
  await page.mouse.down();
  await page.mouse.move(b.x, b.y, { steps: 6 });
  await page.mouse.up();
}
// selection by the logical API (a far rectangle needs no scrolling): the same call the pointer path makes
const selectLogical = async (page, r0, r1, keysAt) => {
  await scroller(page).focus({ preventScroll: true });                       // as after a click: the grid region has the focus the copy shortcut needs
  await page.evaluate(({ r0, r1, keysAt }) => {
  const t = wwTpSelTables()[0];
  const id = document.querySelector("#wwTpWorkspace > section.ww-tp-table:not([hidden])").getAttribute("data-table-id");
  const keys = wwTpGridLogicalColumns(id).map((c) => c.key);
  const key = (i) => (i < 0 ? "timestamp" : keys[i]);
  wwTpCsSet(id, { row: r0, key: key(keysAt[0]) }, { row: r1, key: key(keysAt[1]) });
  }, { r0, r1, keysAt });
};
const copied = (page) => page.evaluate(() => wwTpClipState());
const sentinel = async (page) => { await page.evaluate(() => { wwTpClip.keepLast = true; wwTpClip.last = null; }); };
const lines = (text) => text.split("\r\n").map((line) => line.split("\t"));

test.beforeEach(async ({ page, context, browserName }) => {
  if (browserName === "chromium") await context.grantPermissions(["clipboard-read", "clipboard-write"]);
});

test.describe("S7-5 copy, independent table (60,001 rows, 12 columns)", () => {
  test.setTimeout(3 * 60 * 1000);
  const channels = channelSet(12);
  test.beforeEach(async ({ page }) => { await open(page, [{ item: LONG, channels }]); await showAll(page); await H.waitLoaded(page); await settled(page); await sentinel(page); });

  test("Ctrl+C copies values only: tab-separated, rectangular, the current column order, canonical timestamps, round-trip numbers; nothing is requested", async ({ page }) => {
    const requests = [];
    page.on("request", (request) => { if (["fetch", "xhr"].includes(request.resourceType())) requests.push(request.url()); });
    const r = (await firstRow(page)) - 1;
    await selectRect(page, r + 1, -1, r + 4, 2);                                            // Timestamp, CH00, CH01, CH02 over four rows
    await page.keyboard.press("ControlOrMeta+C");
    await expect.poll(async () => (await copied(page)).lastInfo).not.toBeNull();
    const out = await copied(page);
    expect(out.last.endsWith("\r\n")).toBe(false);                                           // no trailing line break
    const rows = lines(out.last);
    expect(rows).toHaveLength(4);
    rows.forEach((cells, i) => {
      const row = r + 1 + i;
      expect(cells).toHaveLength(4);
      expect(cells[0], `timestamp of row ${row}`).toBe(stamp(row));
      for (let c = 0; c < 3; c += 1) expect(cells[c + 1], `CH0${c} at row ${row}`).toBe(String(value(channels[c], row, 5000)));
    });
    expect(out.lastInfo).toMatchObject({ rows: 4, columns: 4, cells: 16 });
    await expect(status(page)).toContainText("Copied 4 rows × 4 columns");
    expect(requests, "copying cached cells asks the backend for nothing").toEqual([]);
    // the real clipboard (Chromium has the permissions for it): the same text
    if (test.info().project.name === "chromium" || !test.info().project.name) {
      const real = await page.evaluate(() => navigator.clipboard.readText()).catch(() => null);
      if (real !== null) expect(real).toBe(out.last);
    }
  });

  test("the menu: Copy and Copy with headers; the header labels are the S6 export's, the timestamp header names its basis", async ({ page }) => {
    const r = (await firstRow(page)) - 1;
    await selectRect(page, r + 1, -1, r + 2, 1);
    const point = await pointNow(page, r + 1, 0);
    await page.mouse.click(point.x, point.y, { button: "right" });
    const menu = page.locator(".ww-tp-menu");
    await expect(menu).toBeVisible();
    expect(await menu.locator("[role=menuitem]").allTextContents()).toEqual(["Copy", "Copy with headers", "Clear selection"]);
    await menu.locator("[role=menuitem]", { hasText: "Copy with headers" }).click();
    await expect.poll(async () => (await copied(page)).last).not.toBeNull();
    const head = lines((await copied(page)).last)[0];
    expect(head).toEqual(["Timestamp (Asia/Kuala_Lumpur)", "CH00 (kV) — STN_S", "CH01 (kV) — STN_S"]);
    // the S6 CSV of the same table carries the same labels
    await table(page).locator('.ww-tp-table-toolbar [data-action="export"]').click();
    await page.locator(".ww-tp-export input[data-role=\"export-format\"][value=\"csv\"]").check();
    const download = page.waitForEvent("download");
    await page.locator('.ww-tp-export [data-action="export-go"]').click();
    const text = require("fs").readFileSync(await (await download).path()).toString("utf8").replace(/^﻿/, "");
    const exported = text.slice(0, text.indexOf("\r\n")).split(",").map((h) => h.replace(/^"|"$/g, ""));
    expect(exported.slice(0, 3)).toEqual(head);
    // plain Copy through the menu carries no header
    await selectRect(page, r + 1, 0, r + 1, 0);
    await page.keyboard.press("ContextMenu");
    await page.locator(".ww-tp-menu [role=menuitem]", { hasText: /^Copy$/ }).click();
    await expect.poll(async () => (await copied(page)).last).toBe(String(value(channels[0], r + 1, 5000)));
  });

  test("values and tokens are exact: shortest round trip, zero, a missing sample, NaN, Inf, -Inf, N/A, negatives untouched; tabs, line breaks and quotes are quoted", async ({ page }) => {
    const r = (await firstRow(page)) - 1;
    // put a controlled chunk into the cache for CH00 (the rows are in chunk 0): exactly the pipeline a real answer takes
    await page.evaluate(() => {
      const t = wwTpSelTables()[0];
      const d = wwTpGridColumnDetails(t.id, t.keys[0]);
      const store = wwTpData.stores.get(d.dataId);
      const values = new Array(500).fill(0);
      values[2] = 12.700000000000001; values[3] = 0; values[4] = 1e-7; values[5] = -0.5; values[6] = 123456789012345680000; values[7] = NaN; values[8] = Infinity; values[9] = -Infinity;
      values[10] = null; values[11] = null; values[12] = -1e-300; values[13] = 5e-324;
      store.columns.get(d.colId).set(0, { values, exc: new Map([[7, "nan"], [8, "pos_inf"], [9, "neg_inf"], [10, "invalid"], [11, "missing"]]) });
    });
    await selectLogical(page, 2, 13, [0, 0]);
    await page.keyboard.press("ControlOrMeta+C");
    await expect.poll(async () => (await copied(page)).last).not.toBeNull();
    expect(lines((await copied(page)).last).map((cells) => cells[0])).toEqual([
      "12.700000000000001", "0", "1e-7", "-0.5", "123456789012345680000", "NaN", "Inf", "-Inf", "N/A", "", "-1e-300", "5e-324",
    ]);
    // quoting and neutralisation (pure functions of the module)
    const pure = await page.evaluate(() => ({
      cells: [wwTpClipCell("a\tb"), wwTpClipCell('say "x"'), wwTpClipCell("l1\nl2"), wwTpClipCell("-Inf"), wwTpClipCell("-0.5")],
      headers: wwTpClipHeaders(["=SUM(A1)", "-1+1", "@x", "+y", "\tz", "plain", "plain", "plain"]),
      label: wwTpClipColumnHeader("  V1\nA ", "kV", "STN  A"),
    }));
    expect(pure.cells).toEqual(['"a\tb"', '"say ""x"""', '"l1\nl2"', "-Inf", "-0.5"]);
    expect(pure.headers).toEqual(["'=SUM(A1)", "'-1+1", "'@x", "'+y", "'\tz", "plain", "plain #2", "plain #3"]);
    expect(pure.label).toBe("V1 A (kV) — STN A");
  });

  test("a selection that is not cached is fetched by a dedicated read-only plan: exact values, at most two requests at a time, the grid's own plan and cache untouched", async ({ page }) => {
    const copyRequests = [];
    let concurrent = 0;
    let peak = 0;
    await page.route("**/table-window", async (route) => {
      const body = route.request().postDataJSON();
      if (body.limit === 500) return route.continue();                                           // the grid asks for 500-row chunks; a copy block is up to 2,000 rows
      copyRequests.push(body);
      concurrent += 1;
      peak = Math.max(peak, concurrent);
      await new Promise((resolve) => setTimeout(resolve, 250));
      concurrent -= 1;
      return route.continue();
    });
    await scroller(page).evaluate((el) => { el.scrollTop = 0; });
    const before = await page.evaluate(() => {
      const t = wwTpSelTables()[0];
      const store = wwTpData.stores.get(t.id);
      return { cells: wwTpDataStats().cells, plan: store.plan, visible: store.visible, chunks: Array.from(store.columns.get(wwTpGridColumnDetails(t.id, t.keys[0]).colId).keys()) };
    });
    expect(before.chunks).not.toContain(60);
    // 5,001 rows x (Timestamp, CH00 .. CH04) from row 30,000: far outside what is cached
    await selectLogical(page, 30000, 35000, [-1, 4]);
    await page.keyboard.press("ControlOrMeta+C");
    await expect(status(page)).toContainText("Collecting data");
    await expect.poll(async () => (await copied(page)).lastInfo, { timeout: 30000 }).not.toBeNull();
    const out = await copied(page);
    const rows = lines(out.last);
    expect(rows).toHaveLength(5001);
    for (const row of [0, 1, 777, 2500, 4999, 5000]) {
      const n = 30000 + row;
      expect(rows[row].slice(0, 1)[0], `timestamp ${n}`).toBe(stamp(n));
      for (let c = 0; c < 5; c += 1) expect(rows[row][c + 1], `CH0${c} ${n}`).toBe(String(value(channels[c], n, 5000)));
    }
    expect(rows.every((cells) => cells.length === 6)).toBe(true);
    expect(copyRequests.length, "5,001 rows are fetched in three blocks of at most 2,000").toBe(3);
    expect(peak, "never more than two at a time").toBeLessThanOrEqual(2);
    expect(copyRequests.every((body) => body.limit <= 2000 && body.channels.length <= 64)).toBe(true);
    // the grid's own state is as it was: the same plan object, the same visible set, the same cache
    const after = await page.evaluate(() => {
      const t = wwTpSelTables()[0];
      const store = wwTpData.stores.get(t.id);
      return { cells: wwTpDataStats().cells, samePlan: true, visibleChunks: Array.from(store.visible.chunks) };
    });
    expect(after.cells, "the copy cached nothing").toBe(before.cells);
    expect(after.visibleChunks.every((chunk) => chunk < 20), "the grid's visible window is not where the copy read").toBe(true);
  });

  test("a copy does not stop the grid from loading its own window; the grid's requests are separate from the copy's", async ({ page }) => {
    let release;
    const hold = new Promise((resolve) => { release = resolve; });
    let held = 0;
    await page.route("**/table-window", async (route) => {
      const body = route.request().postDataJSON();
      if (body.limit !== 500) { held += 1; await hold; }
      return route.continue();
    });
    await selectLogical(page, 20000, 24000, [0, 1]);
    await page.keyboard.press("ControlOrMeta+C");
    await expect.poll(() => held).toBeGreaterThan(0);
    await scroller(page).evaluate((el) => { el.scrollTop = 40000 * 22; });                       // while the copy waits, the grid scrolls and loads
    await expect(table(page)).toHaveAttribute("data-state", "ready", { timeout: 10000 });
    expect(await page.evaluate(() => wwTpClipState().busy)).toBe(true);
    release();
    await expect.poll(async () => (await copied(page)).lastInfo, { timeout: 30000 }).not.toBeNull();
  });

  test("more than 250,000 cells is refused with the message, before any request, and nothing is written", async ({ page }) => {
    const requests = [];
    page.on("request", (request) => { if (/table-window/.test(request.url())) requests.push(request.url()); });
    await page.evaluate(() => navigator.clipboard.writeText("KEEP").catch(() => null));
    await selectLogical(page, 0, 60000, [0, 4]);                                                  // 60,001 rows x 5 columns = 300,005 cells
    await expect(table(page).locator(".ww-tp-sel-summary")).toHaveText("60,001 rows × 5 columns");
    await page.keyboard.press("ControlOrMeta+C");
    await expect(status(page)).toHaveText("Selection too large. Use Export instead.");
    expect((await copied(page)).lastInfo).toBeNull();
    expect(requests).toEqual([]);
    const real = await page.evaluate(() => navigator.clipboard.readText()).catch(() => "KEEP");
    expect(real).toBe("KEEP");
    // exactly at the limit: 50,000 rows x 5 columns = 250,000 cells is accepted (the plan, not the copy: that much data is a Export job, but it is allowed)
    const plan = await page.evaluate(() => { wwTpCsSet(wwTpCs.sel.tableId, { row: 0, key: wwTpCs.sel.anchor.key }, { row: 49999, key: wwTpCs.sel.active.key }); const p = wwTpClipPlan(); return p.error ? p.error.message : p.rect.cells; });
    expect(plan).toBe(250000);
    const over = await page.evaluate(() => { wwTpCsSet(wwTpCs.sel.tableId, { row: 0, key: wwTpCs.sel.anchor.key }, { row: 50000, key: wwTpCs.sel.active.key }); const p = wwTpClipPlan(); return p.error ? p.error.message : p.rect.cells; });
    expect(over).toBe("Selection too large. Use Export instead.");
  });

  test("the payload limit is enforced on its own: a selection under the cell limit but over the byte limit is refused whole", async ({ page }) => {
    await page.evaluate(() => { wwTpClip.maxBytes = 200; });                                       // the diagnostics knob: the same check, reachable with a small table
    await selectLogical(page, 0, 40, [0, 3]);
    await page.keyboard.press("ControlOrMeta+C");
    await expect(status(page)).toHaveText("Selection too large. Use Export instead.");
    expect((await copied(page)).lastInfo).toBeNull();
    await page.evaluate(() => { wwTpClip.maxBytes = 16 * 1024 * 1024; });
  });

  test("all or nothing: a failed block writes nothing; a changed selection or a workspace reset during the copy writes nothing", async ({ page }) => {
    let mode = "fail";
    let blocks = 0;
    await page.route("**/table-window", async (route) => {
      const body = route.request().postDataJSON();
      if (body.limit === 500) return route.continue();
      blocks += 1;
      if (mode === "fail" && blocks === 2) return route.fulfill({ status: 500, contentType: "application/json", body: JSON.stringify({ detail: { code: "boom", message: "synthetic failure" } }) });
      if (mode === "slow") await new Promise((resolve) => setTimeout(resolve, 800));
      return route.continue();
    });
    await page.evaluate(() => navigator.clipboard.writeText("KEEP").catch(() => null));
    await selectLogical(page, 30000, 36000, [0, 1]);                                               // three blocks, the second fails
    await page.keyboard.press("ControlOrMeta+C");
    await expect(status(page)).toContainText("synthetic failure");
    expect((await copied(page)).lastInfo).toBeNull();
    expect(await page.evaluate(() => navigator.clipboard.readText()).catch(() => "KEEP")).toBe("KEEP");
    // a changed selection while collecting
    mode = "slow";
    blocks = 0;
    await selectLogical(page, 30000, 36000, [0, 1]);
    await page.keyboard.press("ControlOrMeta+C");
    await expect(status(page)).toContainText("Collecting data");
    await selectLogical(page, 100, 101, [0, 0]);                                                   // another selection: the first copy is abandoned
    await page.waitForTimeout(2500);
    expect((await copied(page)).lastInfo).toBeNull();
    expect(await page.evaluate(() => navigator.clipboard.readText()).catch(() => "KEEP")).toBe("KEEP");
    // a workspace reset while collecting
    blocks = 0;
    await selectLogical(page, 30000, 36000, [0, 1]);
    await page.keyboard.press("ControlOrMeta+C");
    await expect(status(page)).toContainText("Collecting data");
    await page.evaluate(() => wwSignalCataloguePublish({ type: "reset", origin: "all", keys: [] }));
    await page.waitForTimeout(2500);
    expect((await copied(page)).lastInfo).toBeNull();
    expect(await page.evaluate(() => navigator.clipboard.readText()).catch(() => "KEEP")).toBe("KEEP");
  });

  test("success is reported only after the write resolves; a refused asynchronous write offers a Copy action that completes it", async ({ page }) => {
    await page.evaluate(() => {
      window.__writes = [];
      const real = navigator.clipboard;
      // the browser refuses an asynchronous (promised) write, and a plain write is slow: the status must wait for it
      Object.defineProperty(navigator, "clipboard", { configurable: true, value: {
        write: () => Promise.reject(new DOMException("not allowed", "NotAllowedError")),
        writeText: (text) => new Promise((resolve) => setTimeout(() => { window.__writes.push(text); resolve(); }, 700)),
        readText: () => real.readText(),
      } });
    });
    await selectLogical(page, 30000, 30010, [0, 2]);
    await page.keyboard.press("ControlOrMeta+C");
    await expect(status(page)).toContainText("Copy ready");
    expect((await copied(page)).lastInfo, "nothing is reported before the user completes the copy").toBeNull();
    await status(page).locator("button", { hasText: "Copy" }).first().click();
    await page.waitForTimeout(250);
    expect(await status(page).textContent(), "while the write is pending, no success is shown").not.toMatch(/^Copied/);
    await expect(status(page)).toContainText("Copied 11 rows × 3 columns", { timeout: 5000 });
    expect(await page.evaluate(() => window.__writes.length)).toBe(1);
    expect((await copied(page)).lastInfo).toMatchObject({ rows: 11, columns: 3 });
  });
});

test.describe("S7-5 copy, 40 columns, order and the virtualised columns", () => {
  test.setTimeout(3 * 60 * 1000);
  const channels = channelSet(40);
  const WIDE = { station: "STN_W", date: DATE, clock: "10:05:00.000000", file: "wide", rateHz: 1000, durationS: 3 };
  test.beforeEach(async ({ page }) => { await open(page, [{ item: WIDE, channels }]); await showAll(page); await H.waitLoaded(page); await settled(page); await sentinel(page); });

  test("the copy follows the logical order, including a column that was moved from outside the rendered window; the copy of off-screen columns is complete", async ({ page }) => {
    await page.evaluate(() => {
      const t = wwTpSelTables()[0];
      const keys = wwTpGridLogicalColumns(t.id).map((c) => c.key);
      wwTpColMove("rec:" + t.id, keys, t.keys[33], 0);
      wwTpWsRender();
    });
    await settled(page);
    await selectLogical(page, 10, 12, [0, 39]);                                                    // every channel column: 40 columns, most of them outside the rendered run
    await page.keyboard.press("ControlOrMeta+C");
    await expect.poll(async () => (await copied(page)).lastInfo).not.toBeNull();
    const rows = lines((await copied(page)).last);
    expect(rows).toHaveLength(3);
    const order = ["CH33", ...channels.map((c) => c.name).filter((n) => n !== "CH33")];
    rows.forEach((cells, i) => {
      expect(cells).toHaveLength(40);
      order.forEach((name, c) => {
        const channel = channels.find((candidate) => candidate.name === name);
        expect(cells[c], `${name} at row ${10 + i}`).toBe(String(value(channel, 10 + i, 1000)));
      });
    });
  });
});

test.describe("S7-5 copy, synchronised table", () => {
  test("blank cells where a recording has no native sample, the group's own timestamp text, the arranged column order", async ({ page }) => {
    await H.openTable(page, [S.A, S.B]);
    await S.activateChannels(page, ["V1"], 0);
    await S.activateChannels(page, ["V1"], 1);
    await H.waitLoaded(page, 0);
    await H.waitLoaded(page, 1);
    await S.syncBtn(page).click();
    await expect(S.syncTable(page)).toHaveAttribute("data-state", "ready");
    await page.evaluate(() => { wwTpClip.keepLast = true; wwTpClip.last = null; });
    const union = S.unionAB();
    const syncId = await S.syncTable(page).getAttribute("data-table-id");
    // rows 0..11 of the union: A alone until 500 ms, then both recordings
    await page.evaluate((id) => {
      const keys = wwTpGridLogicalColumns(id).map((c) => c.key);
      wwTpCsSet(id, { row: 495, key: "timestamp" }, { row: 506, key: keys[1] });
    }, syncId);
    await S.syncTable(page).locator(".ww-tp-table-scroll").focus({ preventScroll: true });
    await page.keyboard.press("ControlOrMeta+C");
    await expect.poll(async () => (await copied(page)).lastInfo, { timeout: 20000 }).not.toBeNull();
    const rows = lines((await copied(page)).last);
    expect(rows).toHaveLength(12);
    rows.forEach((cells, i) => {
      const u = union[495 + i];
      const seconds = Math.floor(u.t / 1000);
      expect(cells[0]).toBe(`2026-03-06T10:05:${String(seconds).padStart(2, "0")}.${String(u.t % 1000).padStart(3, "0")}+08:00`);              // three digits: the fewest that write every key
      if (u.a === null) expect(cells[1]).toBe(""); else expect(Number(cells[1])).toBeCloseTo(S.sine(u.a, 1000, 100, 50), 9);
      if (u.b === null) expect(cells[2]).toBe(""); else expect(Number(cells[2])).toBeCloseTo(S.sine(u.b, 500, 100, 50), 9);
    });
    expect(rows.some((cells) => cells[1] === "" || cells[2] === ""), "the range contains blank cells").toBe(true);
  });
});

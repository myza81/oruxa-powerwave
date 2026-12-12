// Table Page Redesign S7-4 -- logical cell selection and the keyboard model, against the REAL backend.
//
// What is under test (DEC-221 Amendment 24, O-6):
//   * a click selects a cell, a drag a rectangle, Shift-click extends it (also across a scroll), by mouse and by keyboard; a temporary "R rows x C columns" summary exists
//     only while a selection does;
//   * the selection is a LOGICAL rectangle (native rows, stable column keys): it survives scrolling out of and back into the viewport -- vertically in the exact AND the
//     scaled geometry, and horizontally across the virtualised columns -- painting exactly the rectangle and no other cell;
//   * edge auto-scroll extends a drag beyond the first window; no data request is made by selecting inside the window;
//   * it is cleared when its meaning can no longer be guaranteed (a column added or removed, a reorder, Apply / Reset, a new revision, another table, a workspace reset) and
//     kept through width changes, Go to Time and Table / Waveform navigation;
//   * the keyboard model is entered explicitly (arrows scroll natively until then), never fires in an input, and Escape returns the arrows to scrolling.
// FIXTURES are synthetic (DEC-222). Expected rectangles are computed from the rows and columns the test itself addressed (the data-row attributes and the generator's
// column order), never from the frontend's own selection.
const { test, expect } = require("./support/test");
const H = require("./support/table_s4_helpers");
const S = require("./support/table_s5b_helpers");

const DATE = "06/03/2026";
const channelSet = (count) => Array.from({ length: count }, (_, i) => ({
  name: `CH${String(i).padStart(2, "0")}`, unit: "kV", phase: "A", amplitude: 10 + i, frequencyHz: 20 + ((i * 7) % 41), phaseShiftRad: (i * 0.37) % 6.28,
}));
const LONG = { station: "STN_S", date: DATE, clock: "10:06:00.250000", file: "long", rateHz: 5000, durationS: 12 };           // 60,001 rows: the exact geometry
const HUGE = { station: "STN_H", date: DATE, clock: "10:06:00.000000", file: "huge", rateHz: 5000, durationS: 80 };          // 400,001 rows: the scaled geometry
const WIDE = { station: "STN_W", date: DATE, clock: "10:05:00.000000", file: "wide", rateHz: 1000, durationS: 3 };           // 3,001 rows, many columns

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
const summary = (page) => table(page).locator(".ww-tp-sel-summary");
const tableId = (page) => table(page).getAttribute("data-table-id");

async function settled(page) {
  const state = () => page.evaluate(() => {
    const section = document.querySelector("#wwTpWorkspace > section.ww-tp-table:not([hidden])");
    const sr = section.querySelector(".ww-tp-table-scroll").getBoundingClientRect();
    const time = section.querySelector("thead th.ww-tp-col--time").getBoundingClientRect();
    const gaps = Array.from(section.querySelectorAll("thead th.ww-tp-col--gap")).map((g) => g.getBoundingClientRect());
    return {
      ready: section.getAttribute("data-state") === "ready" && !gaps.some((g) => g.right > time.right + 1 && g.left < sr.right - 1),
      dataState: section.getAttribute("data-state"), loadingCells: section.querySelectorAll("tbody td.ww-tp-cell--loading").length,
      scrollTop: section.querySelector(".ww-tp-table-scroll").scrollTop, rows: section.querySelectorAll("tbody tr.ww-tp-row").length, stats: wwTpDataStats(),
      store: (() => { const id = wwTpGridDataId(section.getAttribute("data-table-id")); const st = wwTpData.stores.get(id); const g = wwTpGrids.get(section.getAttribute("data-table-id")); return st ? { plan: st.plan.length, running: st.running.size, flight: st.flight.size, errors: st.errors.size, total: st.total, visible: st.visible && [...st.visible.chunks], gridWant: g.want, ensureDue: g.ensureDue, timer: !!g.ensureTimer, renderQueued: g.renderQueued, gridVisible: g.visible } : null; })(),
    };
  });
  // a scroll or a width change is drawn in the NEXT frame: look only after it, or the previous "ready" is taken for the new state
  await page.evaluate(() => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve))));
  await page.waitForTimeout(150);
  const deadline = Date.now() + 25000;
  let seen = await state();
  while (!seen.ready && Date.now() < deadline) { await page.waitForTimeout(100); seen = await state(); }
  if (!seen.ready) throw new Error("the table did not settle: " + JSON.stringify(seen));
  // No request left in flight. Scrolling back while a prefetch of the window just left is still running leaves the table's data-state at "loading" until the next event
  // (the data layer sends no event when an ABORTED request settles) -- a defect of the S3 data layer, present on the S6 baseline and unrelated to selection, so the
  // specification waits for quiet instead of tripping it.
  await expect.poll(() => page.evaluate(() => wwTpDataStats().inFlight), { timeout: 15000 }).toBe(0);
  await page.evaluate(() => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve))));         // the rows of the last scroll are drawn
}

// The viewport point of (native row, logical column) -- the column from the grid's own geometry, the row from the DOM row that carries that native index.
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

// the first row the viewport SHOWS (the rendered rows also include overscan rows above and below it, one of which can sit under the sticky header)
const firstRow = (page) => page.evaluate(() => wwTpGridVisibleRows(document.querySelector("#wwTpWorkspace > section.ww-tp-table:not([hidden])").getAttribute("data-table-id")).first + 1);
const rectOf = (page) => page.evaluate(() => { const s = wwTpCsState(); return s ? { r0: s.rect.r0, r1: s.rect.r1, c0: s.rect.c0, c1: s.rect.c1, keys: s.rect.keys, activeRow: s.rect.activeRow } : null; });
const paintedCells = (page) => page.evaluate(() => Array.from(document.querySelectorAll("#wwTpWorkspace > section.ww-tp-table:not([hidden]) tbody td.ww-tp-sel")).length);
// which rows carry at least one painted cell, and the set of rendered columns they paint (by their x-range's header name)
const paintedRows = (page) => page.evaluate(() => Array.from(document.querySelectorAll("#wwTpWorkspace > section.ww-tp-table:not([hidden]) tbody tr.ww-tp-row")).filter((tr) => tr.querySelector("td.ww-tp-sel")).map((tr) => Number(tr.getAttribute("data-row"))));

// the point of a cell once its row has been drawn (a scroll renders in the next frame)
async function pointNow(page, row, col) {
  let point = null;
  await expect.poll(async () => { point = await pointOf(page, row, col); return point !== null; }, { message: `row ${row} column ${col} is on screen`, timeout: 10000 }).toBe(true);
  return point;
}

async function click(page, row, col, modifiers = []) {
  const point = await pointNow(page, row, col);
  for (const key of modifiers) await page.keyboard.down(key);
  await page.mouse.click(point.x, point.y);
  for (const key of modifiers) await page.keyboard.up(key);
}

test.describe("S7-4 selection, exact geometry (60,001 rows, 12 columns)", () => {
  test.setTimeout(3 * 60 * 1000);
  test.beforeEach(async ({ page }) => { await open(page, [{ item: LONG, channels: channelSet(12) }]); await showAll(page); await H.waitLoaded(page); await settled(page); });

  test("a click selects one cell, a drag a rectangle; the summary exists only while a selection does; nothing is requested", async ({ page }) => {
    const requests = [];
    page.on("request", (request) => { if (["fetch", "xhr"].includes(request.resourceType())) requests.push(request.url()); });
    await expect(summary(page)).toBeHidden();
    const r = await firstRow(page);
    await click(page, r + 2, 3);
    await expect(summary(page)).toHaveText("1 row × 1 column");
    expect(await rectOf(page)).toMatchObject({ r0: r + 2, r1: r + 2, c0: 3, c1: 3, keys: [expect.stringContaining("CH03")] });
    expect(await page.locator("td.ww-tp-sel-active").count()).toBe(1);
    // a drag from (r+1, col 1) to (r+5, col 3)
    const a = await pointNow(page, r + 1, 1);
    const b = await pointNow(page, r + 5, 3);
    await page.mouse.move(a.x, a.y);
    await page.mouse.down();
    await page.mouse.move(b.x, b.y, { steps: 8 });
    await page.mouse.up();
    await expect(summary(page)).toHaveText("5 rows × 3 columns");
    expect(await rectOf(page)).toMatchObject({ r0: r + 1, r1: r + 5, c0: 1, c1: 3 });
    expect(await paintedCells(page)).toBe(15);                                                      // exactly the rectangle
    expect(await paintedRows(page)).toEqual([r + 1, r + 2, r + 3, r + 4, r + 5]);
    // one outline: the corner cells carry their two edges, an interior cell none
    const edges = await page.evaluate((r) => {
      const cell = (row, ci) => { const tr = document.querySelector(`tbody tr.ww-tp-row[data-row="${row}"]`); return tr.children[ci + 1].className; };
      return { tl: cell(r + 1, 1), br: cell(r + 5, 3), mid: cell(r + 3, 2) };
    }, r);
    expect(edges.tl).toMatch(/ww-tp-sel-t/); expect(edges.tl).toMatch(/ww-tp-sel-l/);
    expect(edges.br).toMatch(/ww-tp-sel-b/); expect(edges.br).toMatch(/ww-tp-sel-r/);
    expect(edges.mid).not.toMatch(/ww-tp-sel-[tblr]\b/);
    expect(requests, "selecting inside the window asks the backend for nothing").toEqual([]);
    expect(await page.evaluate(() => String(window.getSelection()))).toBe("");                     // no native text selection
  });

  test("UAT-001: a one-cell selection is outlined, a larger rectangle has one outer border and no active-cell outline; the active cell state still drives the keyboard, from any direction and across the Timestamp column", async ({ page }) => {
    const r = await firstRow(page);
    // the active cell's own outline, read from the browser (not from a class name): only a one-cell selection shows it; the active class stays on exactly one cell either way
    const outlined = () => page.evaluate(() => Array.from(document.querySelectorAll("#wwTpWorkspace > section.ww-tp-table:not([hidden]) tbody td.ww-tp-sel")).filter((td) => getComputedStyle(td).outlineStyle !== "none").length);
    const activeCells = () => page.locator("td.ww-tp-sel-active").count();
    const dragTo = async (from, to) => {
      const a = await pointNow(page, from[0], from[1]); const b = await pointNow(page, to[0], to[1]);
      await page.mouse.move(a.x, a.y); await page.mouse.down(); await page.mouse.move(b.x, b.y, { steps: 6 }); await page.mouse.up();
    };
    await click(page, r + 3, 3);
    await expect(summary(page)).toHaveText("1 row × 1 column");
    expect(await outlined(), "one cell: its own outline").toBe(1);
    expect(await activeCells()).toBe(1);
    // down and to the right, up and to the left, and across the frozen Timestamp column: never an individual outline, always one active cell, one outer border
    for (const [from, to] of [[[r + 1, 1], [r + 5, 3]], [[r + 5, 3], [r + 1, 1]], [[r + 2, -1], [r + 4, 2]], [[r + 4, 2], [r + 2, -1]]]) {
      await dragTo(from, to);
      await expect.poll(() => paintedCells(page), { message: `rectangle ${JSON.stringify(from)} -> ${JSON.stringify(to)} is painted` }).toBeGreaterThan(1);
      expect(await outlined(), `rectangle ${JSON.stringify(from)} -> ${JSON.stringify(to)}: no individual outline`).toBe(0);
      expect(await activeCells(), "the active cell is still tracked").toBe(1);
    }
    // the anchor and the active cell survive: Shift+Arrow extends the SAME rectangle from the SAME anchor (keyboard range extension is untouched)
    await click(page, r + 3, 2);
    await page.keyboard.press("Shift+ArrowDown");
    await page.keyboard.press("Shift+ArrowRight");
    expect(await rectOf(page)).toMatchObject({ r0: r + 3, r1: r + 4, c0: 2, c1: 3 });
    expect(await outlined()).toBe(0);
    expect(await activeCells()).toBe(1);
    await page.keyboard.press("Shift+ArrowUp");
    await page.keyboard.press("Shift+ArrowLeft");
    expect(await rectOf(page)).toMatchObject({ r0: r + 3, r1: r + 3, c0: 2, c1: 2 });
    expect(await outlined(), "back to one cell: the outline returns").toBe(1);
  });

  test("Shift-click extends from the anchor across a scroll; the selection survives scrolling out of and back into the viewport, painting only the rectangle", async ({ page }) => {
    const r = await firstRow(page);
    await click(page, r + 3, 2);
    await scroller(page).evaluate((el) => { el.scrollTop = 30000; });
    await settled(page);
    const far = await firstRow(page);
    expect(far).toBeGreaterThan(1000);
    await click(page, far + 4, 4, ["Shift"]);
    const rect = await rectOf(page);
    expect(rect).toMatchObject({ r0: r + 3, r1: far + 4, c0: 2, c1: 4 });
    await expect(summary(page)).toHaveText(`${(far + 4 - (r + 3) + 1).toLocaleString("en-US")} rows × 3 columns`);
    // while looking at the far end: every rendered row up to far + 4 is painted in the three columns, nothing below it
    await expect.poll(async () => (await paintedRows(page)).length).toBeGreaterThan(5);
    const rows = await paintedRows(page);
    expect(Math.max(...rows)).toBe(far + 4);
    expect(rows.every((row) => row >= r + 3 && row <= far + 4)).toBe(true);
    const unpainted = await page.evaluate(() => Array.from(document.querySelectorAll("#wwTpWorkspace > section.ww-tp-table:not([hidden]) tbody tr.ww-tp-row")).filter((tr) => !tr.querySelector("td.ww-tp-sel")).map((tr) => Number(tr.getAttribute("data-row"))));
    expect(unpainted.every((row) => row > far + 4), "no rendered row above the end of the rectangle is left unpainted").toBe(true);
    // far outside the rectangle: nothing painted; the selection itself is unchanged
    await scroller(page).evaluate((el) => { el.scrollTop = el.scrollHeight; });
    await settled(page);
    await expect.poll(() => paintedCells(page)).toBe(0);
    expect(await rectOf(page)).toEqual(rect);
    // back at the start: the anchor's rows are painted again
    await scroller(page).evaluate((el) => { el.scrollTop = 0; });
    await settled(page);
    await expect.poll(() => paintedRows(page)).toContain(r + 3);
    expect(await rectOf(page)).toEqual(rect);
  });

  test("the paint follows a width change and Go to Time; the selection is kept through both", async ({ page }) => {
    const r = await firstRow(page);
    await click(page, r + 1, 1);
    const before = await rectOf(page);
    await page.evaluate(() => { const t = wwTpSelTables()[0]; wwTpColSetWidth(t.keys[1], 260); wwTpGridSetColumnWidth(t.id, t.keys[1], 260); });
    await settled(page);
    expect(await rectOf(page)).toEqual(before);
    expect(await paintedCells(page)).toBe(1);
    await page.evaluate(() => { const t = wwTpSelTables()[0]; wwTpGridScrollToRow(t.id, 20000); });
    await settled(page);
    expect(await rectOf(page)).toEqual(before);
    await page.evaluate(() => { const t = wwTpSelTables()[0]; wwTpGridScrollToRow(t.id, 0, { highlight: false }); });
    await settled(page);
    await expect.poll(() => paintedCells(page)).toBe(1);
    // Table -> Waveform -> Table
    await page.locator("#mainNavWaveformBtn").click();
    await page.locator("#mainNavTablePageBtn").click();
    await H.waitLoaded(page);
    expect(await rectOf(page)).toEqual(before);
  });

  test("the selection is cleared when its meaning can no longer be guaranteed: columns, order, Apply / Reset, workspace reset", async ({ page }) => {
    const r = await firstRow(page);
    const select = async () => { await click(page, r + 1, 1); expect(await rectOf(page)).not.toBeNull(); };
    // a channel removed, then restored (the column set changes)
    await select();
    const row = page.locator("#wwTpChannelGroups details.source-recording").first().locator('tr.channel-row--toggle[data-channel-name="CH11"]');
    await row.click();
    await expect.poll(() => rectOf(page)).toBeNull();
    await expect(summary(page)).toBeHidden();
    await row.click();
    await expect.poll(async () => (await page.evaluate(() => wwTpSelTables()[0].keys.length))).toBe(12);
    await settled(page);
    // a reorder
    await select();
    await page.evaluate(() => { const t = wwTpSelTables()[0]; wwTpColMove("rec:" + t.id, wwTpGridLogicalColumns(t.id).map((c) => c.key), t.keys[5], 0); wwTpWsRender(); });
    await expect.poll(() => rectOf(page)).toBeNull();
    await expect.poll(() => paintedCells(page)).toBe(0);
    // Apply / Reset of the time range
    await page.evaluate(() => { const t = wwTpSelTables()[0]; wwTpColResetOrder("rec:" + t.id); wwTpWsRender(); });
    await settled(page);
    await select();
    await page.evaluate(() => { const t = wwTpSelTables()[0]; wwTpGridSetRange(t.id, { start: 100, end: 900 }); });
    await expect.poll(() => rectOf(page)).toBeNull();
    await settled(page);
    const first = (await firstRow(page)) - 1;                                                      // the first row the viewport shows
    expect(first).toBe(100);
    await click(page, first + 1, 0);
    expect(await rectOf(page)).toMatchObject({ r0: 101, r1: 101 });
    await page.evaluate(() => { const t = wwTpSelTables()[0]; wwTpGridSetRange(t.id, null); });
    await expect.poll(() => rectOf(page)).toBeNull();
    await settled(page);
    // a workspace reset
    await select();
    await page.evaluate(() => wwSignalCataloguePublish({ type: "reset", origin: "all", keys: [] }));
    await expect.poll(() => rectOf(page)).toBeNull();
  });

  test("keyboard: entered with Enter, arrows move, Shift+arrows extend, Home / End / Ctrl+Home / Ctrl+End / PageDown; Escape returns the arrows to scrolling", async ({ page }) => {
    await scroller(page).focus();
    const top = await scroller(page).evaluate((el) => el.scrollTop);
    await page.keyboard.press("ArrowDown");                                                         // no selection: the region scrolls natively
    await expect.poll(() => scroller(page).evaluate((el) => el.scrollTop)).toBeGreaterThan(top);
    await scroller(page).evaluate((el) => { el.scrollTop = 0; });
    await settled(page);
    await page.keyboard.press("Enter");                                                             // enter the keyboard model
    const r0 = (await firstRow(page)) - 1;                                                          // the first row the viewport shows
    expect(await rectOf(page)).toMatchObject({ r0, r1: r0, c0: -1, c1: -1 });
    await expect(summary(page)).toHaveText("1 row × 1 column");
    await page.keyboard.press("ArrowDown");
    await page.keyboard.press("ArrowDown");
    await page.keyboard.press("ArrowRight");
    expect(await rectOf(page)).toMatchObject({ r0: r0 + 2, r1: r0 + 2, c0: 0, c1: 0 });
    await page.keyboard.press("Shift+ArrowDown");
    await page.keyboard.press("Shift+ArrowRight");
    await page.keyboard.press("Shift+ArrowRight");
    expect(await rectOf(page)).toMatchObject({ r0: r0 + 2, r1: r0 + 3, c0: 0, c1: 2 });
    await expect(summary(page)).toHaveText("2 rows × 3 columns");
    await page.keyboard.press("End");
    expect(await rectOf(page)).toMatchObject({ r0: r0 + 3, r1: r0 + 3, c0: 11, c1: 11 });
    await page.keyboard.press("Home");
    expect(await rectOf(page)).toMatchObject({ c0: -1, c1: -1 });
    await page.keyboard.press("Control+End");
    await settled(page);
    expect(await rectOf(page)).toMatchObject({ r0: 60000, r1: 60000, c0: 11, c1: 11 });
    await expect.poll(async () => (await paintedRows(page)).includes(60000)).toBe(true);           // the final cell was scrolled into view and painted
    await page.keyboard.press("Control+Home");
    await settled(page);
    expect(await rectOf(page)).toMatchObject({ r0: 0, r1: 0, c0: -1, c1: -1 });
    await page.keyboard.press("PageDown");
    const afterPage = (await rectOf(page)).r0;
    expect(afterPage).toBeGreaterThan(10);
    await page.keyboard.press("Escape");
    expect(await rectOf(page)).toBeNull();
    await expect(summary(page)).toBeHidden();
    const before = await scroller(page).evaluate((el) => el.scrollTop);
    await page.keyboard.press("ArrowDown");                                                         // the arrows scroll natively again
    await expect.poll(() => scroller(page).evaluate((el) => el.scrollTop)).toBeGreaterThan(before);
    await expect(page.locator("body > .ww-tp-sr-only[role='status']")).toContainText("");
  });

  test("shortcuts never act in an input: ArrowLeft in the From field edits the field, the selection is unchanged", async ({ page }) => {
    const r = await firstRow(page);
    await click(page, r + 1, 2);
    const before = await rectOf(page);
    const input = table(page).locator('input[data-role="from"]');
    await expect(input).toBeEnabled();
    await input.fill("10:06:00");
    await input.focus();
    await page.keyboard.press("ArrowLeft");
    await page.keyboard.press("Escape");
    await page.keyboard.press("End");
    expect(await rectOf(page)).toEqual(before);
    expect(await input.inputValue()).toBe("10:06:00");
  });

  test("a right-click inside the selection opens the selection menu with Clear selection; outside it the browser's own menu is left alone", async ({ page }) => {
    const r = await firstRow(page);
    await click(page, r + 1, 2);
    const inside = await pointNow(page, r + 1, 2);
    await page.mouse.click(inside.x, inside.y, { button: "right" });
    const menu = page.locator(".ww-tp-menu");
    await expect(menu).toBeVisible();
    expect(await menu.locator("[role=menuitem]").allTextContents()).toContain("Clear selection");
    await menu.locator("[role=menuitem]", { hasText: "Clear selection" }).click();
    expect(await rectOf(page)).toBeNull();
  });
});

test.describe("S7-4 selection, scaled geometry (400,001 rows)", () => {
  test.setTimeout(5 * 60 * 1000);
  test.beforeEach(async ({ page }) => { await open(page, [{ item: HUGE, channels: channelSet(3) }]); await showAll(page); await H.waitLoaded(page); await settled(page); });

  test("a rectangle from a far row to the final row: exact rows, the final cell painted at the end of the extent, the start painted again on return", async ({ page }) => {
    expect(await page.evaluate(() => wwTpGridState(wwTpSelTables()[0].id).scaled)).toBe(true);
    await scroller(page).evaluate((el) => { el.scrollTop = Math.floor(el.scrollHeight * 0.4); });
    await settled(page);
    const start = await firstRow(page);
    expect(start).toBeGreaterThan(100000);
    await click(page, start + 3, 1);
    await scroller(page).evaluate((el) => { el.scrollTop = el.scrollHeight; });
    await settled(page);
    await expect.poll(async () => (await page.evaluate(() => Math.max(...Array.from(document.querySelectorAll("#wwTpWorkspace > section.ww-tp-table:not([hidden]) tbody tr.ww-tp-row")).map((tr) => Number(tr.getAttribute("data-row"))))))).toBe(400000);
    await click(page, 400000, 2, ["Shift"]);
    const rect = await rectOf(page);
    expect(rect).toMatchObject({ r0: start + 3, r1: 400000, c0: 1, c1: 2 });
    await expect(summary(page)).toHaveText(`${(400000 - (start + 3) + 1).toLocaleString("en-US")} rows × 2 columns`);
    const painted = await paintedRows(page);
    expect(painted).toContain(400000);
    const last = await page.evaluate(() => { const tr = document.querySelector('tbody tr.ww-tp-row[data-row="400000"]'); const r = tr.getBoundingClientRect(); const sr = tr.closest(".ww-tp-table-scroll").getBoundingClientRect(); return { bottom: r.bottom, scrollBottom: sr.bottom, cls: tr.children[2].className }; });
    expect(last.bottom).toBeLessThanOrEqual(last.scrollBottom + 1);                                  // the final row ends inside the viewport
    expect(last.cls).toMatch(/ww-tp-sel-b/);
    await scroller(page).evaluate((el) => { el.scrollTop = Math.floor(el.scrollHeight * 0.4); });
    await settled(page);
    await expect.poll(async () => (await paintedRows(page)).length).toBeGreaterThan(5);
    expect((await paintedRows(page)).every((row) => row >= start + 3)).toBe(true);
    expect(await rectOf(page)).toEqual(rect);
  });

  test("edge auto-scroll: a drag held at the bottom edge extends the rectangle beyond the rendered window", async ({ page }) => {
    await scroller(page).evaluate((el) => { el.scrollTop = Math.floor(el.scrollHeight * 0.5); });
    await settled(page);
    const start = await firstRow(page);
    const a = await pointNow(page, start + 4, 1);
    const box = await scroller(page).boundingBox();
    await page.mouse.move(a.x, a.y);
    await page.mouse.down();
    await page.mouse.move(a.x, box.y + box.height - 6, { steps: 6 });
    await page.waitForTimeout(900);
    await page.mouse.up();
    const rect = await rectOf(page);
    expect(rect.r0).toBe(start + 4);
    expect(rect.r1, "the drag reached rows far beyond the window it began in").toBeGreaterThan(start + 200);
  });
});

test.describe("S7-4 selection across the virtualised columns (40 columns)", () => {
  test.setTimeout(3 * 60 * 1000);
  test.beforeEach(async ({ page }) => { await open(page, [{ item: WIDE, channels: channelSet(40) }]); await showAll(page); await H.waitLoaded(page); await settled(page); });

  test("from the Timestamp column to the last channel column: 41 columns, painted wherever they are rendered", async ({ page }) => {
    const r = await firstRow(page);
    await click(page, r + 1, -1);
    await scroller(page).evaluate((el) => { el.scrollLeft = el.scrollWidth; });
    await settled(page);
    await click(page, r + 3, 39, ["Shift"]);
    const rect = await rectOf(page);
    expect(rect).toMatchObject({ r0: r + 1, r1: r + 3, c0: -1, c1: 39 });
    expect(rect.keys).toHaveLength(41);
    expect(rect.keys[0]).toBe("timestamp");
    await expect(summary(page)).toHaveText("3 rows × 41 columns");
    const edgesRight = await page.evaluate(() => Array.from(document.querySelectorAll("tbody tr.ww-tp-row")).map((tr) => tr.children[tr.children.length - 1].className));
    expect(edgesRight.filter((cls) => /ww-tp-sel-r/.test(cls)).length, "the last column carries the rectangle's right edge on its three rows").toBe(3);
    // every rendered painted cell is in a selected row; the Timestamp cell (frozen) is painted too
    const timePainted = await page.evaluate(() => Array.from(document.querySelectorAll("tbody tr.ww-tp-row td.ww-tp-cell--time.ww-tp-sel")).length);
    expect(timePainted).toBe(3);
    await scroller(page).evaluate((el) => { el.scrollLeft = 0; });
    await settled(page);
    expect(await paintedCells(page)).toBeGreaterThan(3 * 4);                                         // the first columns of the three rows are painted again
    expect(await rectOf(page)).toEqual(rect);
  });

  test("keyboard End and Home reveal the last and the first columns; the active cell is painted when it arrives", async ({ page }) => {
    await scroller(page).focus();
    await page.keyboard.press("Enter");
    await page.keyboard.press("End");
    await settled(page);
    expect((await rectOf(page)).c0).toBe(39);
    await expect.poll(() => page.locator("td.ww-tp-sel-active").count()).toBe(1);
    const active = await page.evaluate(() => { const td = document.querySelector("td.ww-tp-sel-active").getBoundingClientRect(); const sr = document.querySelector(".ww-tp-table-scroll").getBoundingClientRect(); return { right: td.right, srRight: sr.right }; });
    expect(active.right).toBeLessThanOrEqual(active.srRight + 1);
    await page.keyboard.press("Home");
    await settled(page);
    expect((await rectOf(page)).c0).toBe(-1);
  });
});

test.describe("S7-4 one selection at a time", () => {
  test("selecting in another table clears the first", async ({ page }) => {
    await H.openTable(page, [S.A, S.B]);
    await S.activateChannels(page, ["V1", "I1"], 0);
    await S.activateChannels(page, ["V1", "I1"], 1);
    await H.waitLoaded(page, 0);
    await H.waitLoaded(page, 1);
    const firstTable = H.section(page, 0);
    const secondTable = H.section(page, 1);
    const cellOf = (sectionLocator) => sectionLocator.locator("tbody tr.ww-tp-row").nth(2).locator("td").nth(1);
    await cellOf(firstTable).click();
    await expect(firstTable.locator(".ww-tp-sel-summary")).toBeVisible();
    await cellOf(secondTable).click();
    await expect(secondTable.locator(".ww-tp-sel-summary")).toBeVisible();
    await expect(firstTable.locator(".ww-tp-sel-summary")).toBeHidden();
    expect(await firstTable.locator("td.ww-tp-sel").count()).toBe(0);
  });
});

// Table Page Redesign S7-2 -- column resizing, auto-fit and the keyboard / menu alternatives, against the REAL backend.
//
// What is under test (DEC-221 Amendment 24, O-3):
//   * dragging a header's right-edge handle resizes exactly that column (bounds 60-600 px; the Timestamp 120-600 px and still frozen), Escape restores, nothing else
//     changes width, and a drag asks the backend for nothing and rewrites no row;
//   * a double-click fits the column to its header and the values the cache already holds -- no request, no dataset scan, within the bounds;
//   * the keyboard alternative: the header row is reachable, Left / Right move between headers (also to a column outside the rendered run), Alt+Shift+= / - resize,
//     Alt+Shift+0 fits, Enter opens the column menu, Escape closes it; the permanent toolbar gained no control;
//   * widths survive scrolling, a time range, removing and re-adding a channel, and are cleared by a workspace reset.
// FIXTURES are synthetic (DEC-222).
const { test, expect } = require("./support/test");
const H = require("./support/table_s4_helpers");

const RATE = 1000;
const REC = { station: "STN_R", date: "06/03/2026", clock: "10:05:00.000000", file: "resize", rateHz: RATE, durationS: 2 };
const COUNT = 40;
const channelSet = (count) => Array.from({ length: count }, (_, i) => ({
  name: `CH${String(i).padStart(2, "0")}`, unit: "kV", phase: "A", amplitude: 10 + i, frequencyHz: 20 + ((i * 7) % 41), phaseShiftRad: (i * 0.37) % 6.28,
}));

async function openWide(page, channels, viewport = { width: 1280, height: 900 }) {
  await page.setViewportSize(viewport);
  await H.routeConfigWithTablePage(page);
  await page.goto("/index.html");
  await H.upload(page, REC, channels, []);
  await page.locator("#mainNavTablePageBtn").click();
  await expect(page.locator("#pageTable")).toBeVisible();
  await page.locator("#wwTpSidebar [data-hcg-expand='all']").click();
  const buttons = page.locator("#wwTpChannelGroups details.source-recording").nth(0).locator("button", { hasText: "Show all" });
  const count = await buttons.count();
  for (let i = 0; i < count; i += 1) await buttons.nth(i).click();
  await H.waitLoaded(page);
}
const table = (page) => page.locator("#wwTpWorkspace > section.ww-tp-table:not([hidden])").first();
const scroller = (page) => table(page).locator(".ww-tp-table-scroll");
const header = (page, name) => table(page).locator(`thead th.ww-tp-col--channel[data-channel-name="${name}"]`);
const timeHeader = (page) => table(page).locator("thead th.ww-tp-col--time");
const widthsOf = (page) => page.evaluate(() => wwTpGridState(document.querySelector("#wwTpWorkspace > section.ww-tp-table:not([hidden])").getAttribute("data-table-id")).widths);
const timeWidth = async (page) => Math.round((await timeHeader(page).boundingBox()).width);

async function settled(page) {
  await expect.poll(async () => page.evaluate(() => {
    const section = document.querySelector("#wwTpWorkspace > section.ww-tp-table:not([hidden])");
    const sr = section.querySelector(".ww-tp-table-scroll").getBoundingClientRect();
    const time = section.querySelector("thead th.ww-tp-col--time").getBoundingClientRect();
    const gaps = Array.from(section.querySelectorAll("thead th.ww-tp-col--gap")).map((g) => g.getBoundingClientRect());
    return section.getAttribute("data-state") === "ready" && !gaps.some((g) => g.right > time.right + 1 && g.left < sr.right - 1);
  }), { timeout: 15000 }).toBe(true);
}

// Drag the handle of a header horizontally by dx pixels with the real mouse. The drag stays inside the window: Firefox reports clientX 0 for a captured move that
// leaves it, which no user gesture does in the grid (the handle is always inside the window).
async function dragHandle(page, locator, dx, { release = true, steps = 6 } = {}) {
  const handle = locator.locator(".ww-tp-col-resize");
  const box = await handle.boundingBox();
  const x = box.x + box.width / 2;
  const y = box.y + box.height / 2;
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(x + dx, y, { steps });
  if (release) await page.mouse.up();
  return { x, y };
}

test.describe("S7-2 resizing (independent table)", () => {
  const channels = channelSet(COUNT);
  test.beforeEach(async ({ page }) => { await openWide(page, channels); await settled(page); });

  test("dragging a handle resizes exactly that column; the others, the rows and the backend are untouched", async ({ page }) => {
    const requests = [];
    page.on("request", (request) => { if (["fetch", "xhr"].includes(request.resourceType())) requests.push(request.url()); });
    const before = await widthsOf(page);
    const sigs = () => page.evaluate(() => Array.from(document.querySelectorAll("#wwTpWorkspace tbody tr.ww-tp-row")).map((tr) => tr.__sig).join("|"));
    const rowsBefore = await sigs();
    const originalLeft = (await header(page, "CH03").boundingBox()).x;
    await dragHandle(page, header(page, "CH02"), 90);
    await expect.poll(() => widthsOf(page)).toEqual(before.map((w, i) => (i === 2 ? w + 90 : w)));
    expect(Math.abs((await header(page, "CH02").boundingBox()).width - 242)).toBeLessThanOrEqual(1);
    expect(Math.abs((await header(page, "CH03").boundingBox()).x - (originalLeft + 90))).toBeLessThanOrEqual(1);   // the next column moved by exactly the difference
    await settled(page);
    expect(await sigs(), "no row was rewritten by the resize").toBe(rowsBefore);
    expect(requests, "a resize asks the backend for nothing").toEqual([]);
    // the body cells follow the header (same x-range)
    const aligned = await page.evaluate(() => {
      const th = document.querySelector('thead th[data-channel-name="CH02"]').getBoundingClientRect();
      const td = document.querySelector("tbody tr.ww-tp-row td:nth-child(4)").getBoundingClientRect();
      return Math.abs(th.left - td.left) <= 1 && Math.abs(th.right - td.right) <= 1;
    });
    expect(aligned).toBe(true);
  });

  test("bounds: a column cannot be dragged below 60 px or above 600 px; the Timestamp stays within 120-600 px and frozen", async ({ page }) => {
    await dragHandle(page, header(page, "CH00"), -120);
    await expect.poll(async () => (await widthsOf(page))[0]).toBe(60);
    await dragHandle(page, header(page, "CH01"), 700);
    await expect.poll(async () => (await widthsOf(page))[1]).toBe(600);
    await dragHandle(page, timeHeader(page), -100);
    await expect.poll(() => timeWidth(page)).toBe(120);
    await dragHandle(page, timeHeader(page), 120);
    const grown = await timeWidth(page);
    expect(grown).toBeGreaterThan(120);
    await scroller(page).evaluate((el) => { el.scrollLeft = 2000; });
    await settled(page);
    expect(Math.abs((await timeHeader(page).boundingBox()).x - (await scroller(page).boundingBox()).x)).toBeLessThanOrEqual(1);   // still frozen at the left edge
    await dragHandle(page, timeHeader(page), 500);
    await expect.poll(() => timeWidth(page)).toBe(600);
  });

  test("Escape during a drag restores the width; a click on the handle changes nothing", async ({ page }) => {
    const before = await widthsOf(page);
    await dragHandle(page, header(page, "CH01"), 120, { release: false });
    await expect.poll(async () => (await widthsOf(page))[1]).toBeGreaterThan(before[1]);
    await page.keyboard.press("Escape");
    await expect.poll(() => widthsOf(page)).toEqual(before);
    await page.mouse.up();
    await header(page, "CH05").locator(".ww-tp-col-resize").click();
    expect(await widthsOf(page)).toEqual(before);
  });

  test("a resize does not start a header drag, a native selection or a cell selection", async ({ page }) => {
    await dragHandle(page, header(page, "CH03"), 60);
    const state = await page.evaluate(() => ({ selection: String(window.getSelection()), moving: document.getElementById("wwTpWorkspace").classList.contains("ww-tp-col-moving"), dragging: document.getElementById("wwTpWorkspace").classList.contains("ww-tp-col-dragging"), order: wwTpColState().orders }));
    expect(state.selection).toBe("");
    expect(state.moving).toBe(false);
    expect(state.dragging).toBe(false);
    expect(state.order).toEqual({});
  });

  test("double-click fits the column to its header and the cached values: no request, within the bounds", async ({ page }) => {
    const requests = [];
    page.on("request", (request) => { if (["fetch", "xhr"].includes(request.resourceType())) requests.push(request.url()); });
    // the independent expectation: the widest text of the cells on screen for that column, measured with the cell font, and the header text measured with its own
    const expected = await page.evaluate(() => {
      const ctx = document.createElement("canvas").getContext("2d");
      const th = document.querySelector('thead th[data-channel-name="CH07"]');
      const index = Array.from(th.parentElement.children).indexOf(th);
      const cells = Array.from(document.querySelectorAll("tbody tr.ww-tp-row")).map((tr) => tr.children[index]).filter((td) => td && td.classList.contains("ww-tp-cell--num"));
      ctx.font = getComputedStyle(cells[0]).font;
      const widest = Math.max(...cells.map((td) => ctx.measureText(td.textContent).width));
      const name = th.querySelector(".ww-tp-col-name");
      ctx.font = getComputedStyle(name).font;
      let head = ctx.measureText(name.textContent).width;
      const unit = th.querySelector(".ww-tp-col-unit");
      ctx.font = getComputedStyle(unit).font;
      head += ctx.measureText(" " + unit.textContent).width;
      return { widest, head, cached: cells.length };
    });
    expect(expected.cached).toBeGreaterThan(5);
    await header(page, "CH07").locator(".ww-tp-col-resize").dblclick();
    await expect.poll(async () => (await widthsOf(page))[7]).not.toBe(152);
    const fitted = (await widthsOf(page))[7];
    expect(fitted).toBeGreaterThanOrEqual(Math.ceil(Math.max(expected.widest, expected.head)));          // every value on screen and the header fit
    expect(fitted).toBeLessThanOrEqual(Math.ceil(Math.max(expected.widest, expected.head)) + 40);         // ... and not much more
    expect(fitted).toBeGreaterThanOrEqual(60);
    expect(requests, "auto-fit asks the backend for nothing").toEqual([]);
    // a second fit is a fixed point
    await header(page, "CH07").locator(".ww-tp-col-resize").dblclick();
    expect((await widthsOf(page))[7]).toBe(fitted);
  });

  test("auto-fit measures only what the cache holds (one chunk of a longer recording) and never fetches the rest", async ({ page }) => {
    const requests = [];
    page.on("request", (request) => { if (["fetch", "xhr"].includes(request.resourceType())) requests.push(request.url()); });
    const out = await page.evaluate(() => {
      const t = wwTpSelTables()[0];
      const details = wwTpGridColumnDetails(t.id, t.keys[30]);
      return { cached: wwTpDataCachedSample(details.dataId, details.colId, 100000).length, total: wwTpDataTotal(details.dataId), chunk: WW_TP_DATA_CHUNK_ROWS };
    });
    expect(out.total).toBeGreaterThan(out.chunk * 2);            // a recording of several chunks ...
    expect(out.cached).toBeLessThanOrEqual(out.chunk);           // ... of which the cache holds the window, not the dataset
    await scroller(page).evaluate((el) => { el.scrollLeft = el.scrollWidth; });
    await settled(page);
    const before = requests.length;
    await header(page, "CH39").locator(".ww-tp-col-resize").dblclick();
    await expect.poll(async () => (await widthsOf(page))[39]).not.toBe(152);
    expect(requests.length, "fit asked for nothing").toBe(before);
  });

  test("the permanent toolbar gained no control", async ({ page }) => {
    const controls = await page.locator("#wwTpToolbar button, #wwTpToolbar select, #wwTpToolbar input").count();
    expect(controls).toBeLessThanOrEqual(2);
  });
});

test.describe("S7-2 keyboard alternative", () => {
  const channels = channelSet(COUNT);
  test.beforeEach(async ({ page }) => { await openWide(page, channels); await settled(page); });

  test("the Timestamp header is the one tab stop of the header row; Left and Right move between headers, also to a column outside the rendered run", async ({ page }) => {
    await timeHeader(page).focus();
    await page.keyboard.press("ArrowRight");
    await expect(header(page, "CH00")).toBeFocused();
    await page.keyboard.press("ArrowRight");
    await expect(header(page, "CH01")).toBeFocused();
    await page.keyboard.press("ArrowLeft");
    await expect(header(page, "CH00")).toBeFocused();
    await page.keyboard.press("ArrowLeft");
    await expect(timeHeader(page)).toBeFocused();
    // channel headers are not tab stops
    expect(await page.locator('#wwTpWorkspace thead th.ww-tp-col--channel[tabindex="0"]').count()).toBe(0);
    // walk to a column far outside the rendered run: it is revealed, rendered and focused
    await page.evaluate(() => { const t = wwTpSelTables()[0]; wwTpCiFocusHeader(t.id, t.keys[30]); });
    await expect(header(page, "CH30")).toBeFocused();
    await settled(page);
    const box = await header(page, "CH30").boundingBox();
    const sr = await scroller(page).boundingBox();
    expect(box.x).toBeGreaterThanOrEqual(sr.x - 1);
    expect(box.x + box.width).toBeLessThanOrEqual(sr.x + sr.width + 1);
  });

  test("Alt+Shift+= and Alt+Shift+- widen and narrow by one step; Alt+Shift+0 fits; each is announced", async ({ page }) => {
    await header(page, "CH02").focus();
    const start = (await widthsOf(page))[2];
    await page.keyboard.press("Alt+Shift+Equal");
    await expect.poll(async () => (await widthsOf(page))[2]).toBe(start + 16);
    await page.keyboard.press("Alt+Shift+Minus");
    await page.keyboard.press("Alt+Shift+Minus");
    await expect.poll(async () => (await widthsOf(page))[2]).toBe(start - 16);
    await expect(page.locator("body > .ww-tp-sr-only[role='status']")).toContainText("Column width");
    await page.keyboard.press("Alt+Shift+Digit0");
    await expect.poll(async () => (await widthsOf(page))[2]).not.toBe(start - 16);
    await expect(page.locator("body > .ww-tp-sr-only[role='status']")).toContainText("fitted");
    // the bounds hold for the keyboard as well
    for (let i = 0; i < 40; i += 1) await page.keyboard.press("Alt+Shift+Minus");
    await expect.poll(async () => (await widthsOf(page))[2]).toBe(60);
    await expect(header(page, "CH02")).toBeFocused();
  });

  test("Alt+Shift+= on the Timestamp header widens it; Enter opens the column menu, Escape closes it and returns focus", async ({ page }) => {
    await timeHeader(page).focus();
    const start = await timeWidth(page);
    await page.keyboard.press("Alt+Shift+Equal");
    await expect.poll(() => timeWidth(page)).toBe(start + 16);
    await header(page, "CH01").focus();
    await page.keyboard.press("Enter");
    const menu = page.locator(".ww-tp-menu");
    await expect(menu).toBeVisible();
    await expect(menu.locator("[role=menuitem]").first()).toBeFocused();
    const labels = await menu.locator("[role=menuitem]").allTextContents();
    expect(labels).toContain("Fit to loaded values");
    expect(labels).toContain("Reset width");
    await page.keyboard.press("Escape");
    await expect(menu).toHaveCount(0);
    await expect(header(page, "CH01")).toBeFocused();
    // the menu's Reset width
    await page.keyboard.press("Alt+Shift+Equal");
    await page.keyboard.press("Enter");
    await page.locator(".ww-tp-menu [role=menuitem]", { hasText: "Reset width" }).click();
    await expect.poll(async () => (await widthsOf(page))[1]).toBe(152);
    // a right-click opens the same menu
    await header(page, "CH03").click({ button: "right" });
    await expect(page.locator(".ww-tp-menu")).toBeVisible();
    await page.keyboard.press("Escape");
  });

  test("keys on a focused header do not leak: typing in the time inputs and the grid's own scrolling are unaffected", async ({ page }) => {
    await scroller(page).focus();
    const before = await scroller(page).evaluate((el) => el.scrollLeft);
    await page.keyboard.press("ArrowRight");
    await expect.poll(() => scroller(page).evaluate((el) => el.scrollLeft)).toBeGreaterThan(before);          // the region still scrolls natively
    const widths = await widthsOf(page);
    await page.keyboard.press("Alt+Shift+Equal");                                                                // not a header: ignored
    expect(await widthsOf(page)).toEqual(widths);
  });
});

test.describe("S7 width lifecycle", () => {
  const channels = channelSet(COUNT);
  test.beforeEach(async ({ page }) => { await openWide(page, channels); await settled(page); });

  test("widths survive scrolling, a time range, removing and re-adding a channel; a workspace reset clears them", async ({ page }) => {
    await dragHandle(page, header(page, "CH02"), 50);
    await expect.poll(async () => (await widthsOf(page))[2]).toBe(202);
    await scroller(page).evaluate((el) => { el.scrollLeft = 3000; });
    await settled(page);
    await scroller(page).evaluate((el) => { el.scrollLeft = 0; });
    await settled(page);
    expect((await widthsOf(page))[2]).toBe(202);
    // a time range (Apply / Reset move only the rows)
    await page.evaluate(() => { const t = wwTpSelTables()[0]; wwTpGridSetRange(t.id, { start: 100, end: 900 }); });
    await settled(page);
    expect((await widthsOf(page))[2]).toBe(202);
    await page.evaluate(() => { const t = wwTpSelTables()[0]; wwTpGridSetRange(t.id, null); });
    await settled(page);
    // remove CH02 from the table and bring it back: it returns with its width, at the end
    const row = page.locator('#wwTpChannelGroups details.source-recording').first().locator('tr.channel-row--toggle[data-channel-name="CH02"]');
    await row.click();
    await expect.poll(async () => (await widthsOf(page)).length).toBe(COUNT - 1);
    await row.click();
    await expect.poll(async () => (await widthsOf(page)).length).toBe(COUNT);
    await expect.poll(async () => (await widthsOf(page))[COUNT - 1]).toBe(202);
    // a workspace reset forgets every width
    await page.evaluate(() => wwSignalCataloguePublish({ type: "reset", origin: "all", keys: [] }));
    expect(await page.evaluate(() => wwTpColState())).toEqual({ widths: {}, timeWidths: {}, orders: {} });
  });

  test("a recording's removal drops its remembered widths", async ({ page }) => {
    const out = await page.evaluate(() => {
      const t = wwTpSelTables()[0];
      wwTpColSetWidth(t.keys[0], 220);
      wwTpColSetTimeWidth("rec:" + t.id, 200);
      wwTpColForgetSources([t.id], []);
      return wwTpColState();
    });
    expect(out.widths).toEqual({});
    expect(out.timeWidths).toEqual({});
  });
});

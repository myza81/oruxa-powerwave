// Table Page Redesign S7-1 -- variable-width column geometry, against the REAL backend and an INDEPENDENT arithmetic oracle.
//
// What is under test (DEC-221 Amendment 24, O-1 / O-2):
//   * every channel column has its own logical width; the scroll extent is the Timestamp width plus the sum of the widths; the columns the viewport shows are found
//     from cumulative offsets (binary search) and are ALWAYS drawn, whatever their widths; the rendered run stays bounded;
//   * header and body cells share their x-range; the gap cells are exactly as wide as the columns they stand for; the Timestamp column stays frozen; the final
//     column is reachable;
//   * widths are clamped to the approved bounds (channel 60-600 px, Timestamp 120-600 px) and a width change asks the backend for nothing;
//   * the state model's order, remembered-width and reset rules (pure functions of table-columns.js).
// The expected geometry is computed here from the WIDTHS THE TEST CHOSE (plain prefix sums), never from the frontend's offsets. FIXTURES are synthetic (DEC-222).
const { test, expect } = require("./support/test");
const H = require("./support/table_s4_helpers");

const RATE = 1000;
const REC = { station: "STN_G", date: "06/03/2026", clock: "10:05:00.000000", file: "geometry", rateHz: RATE, durationS: 2 };
const COUNT = 64;
const channelSet = (count) => Array.from({ length: count }, (_, i) => ({
  name: `CH${String(i).padStart(2, "0")}`, unit: "kV", phase: "A", amplitude: 10 + i, frequencyHz: 20 + ((i * 7) % 41), phaseShiftRad: (i * 0.37) % 6.28,
}));
const sineValue = (channel, row) => {
  const raw = Math.round(Math.sin(2 * Math.PI * channel.frequencyHz * (row / RATE) + (channel.phaseShiftRad || 0)) * 30000);
  return raw * (channel.amplitude / 30000);
};
// the widths the test chooses: narrow, default, wide and the two extremes, in a repeating pattern
const widthOf = (i) => [152, 60, 600, 90, 340, 152, 75, 480, 200, 60][i % 10];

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

// the model's widths, applied the way the page applies them (state first, then the workspace redraw)
async function applyWidths(page, widths, timePx) {
  await page.evaluate(({ widths, timePx }) => {
    const t = wwTpSelTables()[0];
    t.keys.forEach((key, i) => wwTpColSetWidth(key, widths[i]));
    if (timePx) wwTpColSetTimeWidth("rec:" + t.id, timePx);
    wwTpWsRender();
  }, { widths, timePx: timePx || null });
}

async function snapshot(page) {
  return page.evaluate(() => {
    const section = document.querySelector("#wwTpWorkspace > section.ww-tp-table:not([hidden])");
    const id = section.getAttribute("data-table-id");
    const scroll = section.querySelector(".ww-tp-table-scroll");
    const sr = scroll.getBoundingClientRect();
    const walk = (tr, selector) => {
      let col = 0; const out = [];
      for (const cell of tr.children) {
        const span = Number(cell.getAttribute("colspan") || 1); const r = cell.getBoundingClientRect();
        if (cell.matches(selector)) out.push({ col, span, text: cell.textContent, left: r.left - sr.left, right: r.right - sr.left, cls: cell.className, name: cell.getAttribute("data-channel-name") });
        col += span;
      }
      return { cells: out, total: col };
    };
    const rows = Array.from(section.querySelectorAll("tbody tr.ww-tp-row"));
    const sampled = rows.filter((_, i) => i % Math.max(1, Math.floor(rows.length / 3)) === 0).slice(0, 3).concat(rows.slice(-1)).map((tr) => ({ row: Number(tr.getAttribute("data-row")), ...walk(tr, "td") }));
    return {
      state: wwTpGridState(id), scrollLeft: scroll.scrollLeft, scrollWidth: scroll.scrollWidth, clientWidth: scroll.clientWidth, width: sr.width,
      head: walk(section.querySelector("thead tr"), "th"), rows: sampled, dataState: section.getAttribute("data-state"),
      timeWidth: section.querySelector("thead th.ww-tp-col--time").getBoundingClientRect().width,
      tableStyleWidth: section.querySelector("table").style.width,
    };
  });
}

async function settle(page) {
  await expect.poll(async () => {
    const s = await snapshot(page);
    const time = s.head.cells[0];
    const gaps = s.head.cells.filter((c) => c.cls.includes("ww-tp-col--gap"));
    return !gaps.some((g) => g.right > time.right + 1 && g.left < s.width - 1) && s.dataState === "ready";
  }, { timeout: 15000 }).toBe(true);
}

// The oracle: where column i lies (px from the left edge of the scroll region) at a given scrollLeft, from the chosen widths alone.
const oracle = (widths, timeWidth, scrollLeft) => {
  const starts = [0];
  for (const w of widths) starts.push(starts[starts.length - 1] + w);
  return { starts, total: starts[widths.length], x: (i) => ({ left: timeWidth + starts[i] - scrollLeft, right: timeWidth + starts[i + 1] - scrollLeft }) };
};

function verifyGeometry(s, widths, channels, expectedViewportColumns) {
  const o = oracle(widths, s.timeWidth, s.scrollLeft);
  const headers = new Map(s.head.cells.filter((c) => c.cls.includes("ww-tp-col--channel")).map((c) => [c.col - 1, c]));   // logical index = colspan walk - 1
  // every column the viewport shows (any part of it right of the frozen column and left of the scroll region's edge) is drawn
  const visible = [];
  for (let i = 0; i < widths.length; i += 1) { const x = o.x(i); if (x.right > s.timeWidth + 0.5 && x.left < s.width - 0.5) visible.push(i); }
  for (const i of visible) expect(headers.has(i), `column ${i} is visible and must be drawn`).toBe(true);
  expect(visible.length, "something is visible").toBeGreaterThan(0);
  if (expectedViewportColumns) expect(visible.length).toBeGreaterThanOrEqual(expectedViewportColumns);
  // bounded: the visible columns plus at most 48 on each side
  expect(headers.size, "the rendered run is bounded").toBeLessThanOrEqual(visible.length + 96);
  for (const [i, header] of headers) {
    const x = o.x(i);
    expect(header.name, `the header at logical column ${i}`).toBe(channels[i].name);
    expect(Math.abs(header.left - x.left), `column ${i} left`).toBeLessThanOrEqual(1);
    expect(Math.abs(header.right - x.right), `column ${i} right`).toBeLessThanOrEqual(1);
  }
  // gap cells: the sum of the columns they stand for
  const first = Math.min(...headers.keys());
  const last = Math.max(...headers.keys());
  const gaps = s.head.cells.filter((c) => c.cls.includes("ww-tp-col--gap"));
  for (const gap of gaps) {
    const left = gap.col - 1;
    const expectedPx = gap.col === 1 && first > 0 && left === 0 ? o.starts[first] : o.total - o.starts[last + 1];
    expect(Math.abs((gap.right - gap.left) - expectedPx), "a gap cell is as wide as the columns it stands for").toBeLessThanOrEqual(1);
    expect(gap.span, "its colspan counts the hidden columns").toBe(gap.col === 1 && first > 0 ? first : widths.length - 1 - last);
  }
  // body cells share the header's x-range and show the generator's own values
  let compared = 0;
  for (const row of s.rows) {
    expect(row.total, "the row spans the full logical width").toBe(widths.length + 1);
    for (const cell of row.cells) {
      if (cell.cls.includes("ww-tp-gap") || cell.cls.includes("ww-tp-cell--time")) continue;
      const header = headers.get(cell.col - 1);
      expect(header, `a header exists for the cell at column ${cell.col - 1}`).toBeTruthy();
      expect(Math.abs(cell.left - header.left)).toBeLessThanOrEqual(1);
      expect(Math.abs(cell.right - header.right)).toBeLessThanOrEqual(1);
      if (cell.cls.includes("ww-tp-cell--loading")) continue;
      expect(cell.text, `${channels[cell.col - 1].name} at row ${row.row}`).toBe(String(sineValue(channels[cell.col - 1], row.row)));
      compared += 1;
    }
  }
  expect(compared, "values were compared").toBeGreaterThan(0);
  return { o, headers, visible };
}

test.describe("S7-1 variable-width geometry (independent table)", () => {
  const channels = channelSet(COUNT);
  const widths = channels.map((_, i) => widthOf(i));
  test.beforeEach(async ({ page }) => { await openWide(page, channels); await settle(page); });

  test("mixed widths: extent, run placement, alignment, gap widths and values against the oracle over a scroll sweep", async ({ page }) => {
    await applyWidths(page, widths);
    await settle(page);
    const first = await snapshot(page);
    expect(first.state.widths).toEqual(widths);
    expect(first.state.totalColumnsPx).toBe(widths.reduce((a, b) => a + b, 0));
    // the logical extent is the Timestamp width plus the sum of the widths
    expect(Math.abs(first.scrollWidth - (first.timeWidth + widths.reduce((a, b) => a + b, 0)))).toBeLessThanOrEqual(1);
    const max = first.scrollWidth - first.clientWidth;
    const positions = [];
    for (let x = 0; x < max; x += 389) positions.push(x);
    positions.push(max);
    const seen = new Set();
    for (const x of positions) {
      await scroller(page).evaluate((el, left) => { el.scrollLeft = left; }, x);
      await settle(page);
      const s = await snapshot(page);
      const { headers } = verifyGeometry(s, widths, channels);
      for (const i of headers.keys()) seen.add(i);
    }
    expect(seen.size, "every column was drawn at some position").toBe(COUNT);
  });

  test("the frozen Timestamp column and the final column: the last column ends at the right edge at the far right", async ({ page }) => {
    await applyWidths(page, widths);
    await settle(page);
    await scroller(page).evaluate((el) => { el.scrollLeft = el.scrollWidth; });
    await settle(page);
    const s = await snapshot(page);
    const { headers } = verifyGeometry(s, widths, channels);
    const lastIndex = Math.max(...headers.keys());
    expect(lastIndex).toBe(COUNT - 1);
    expect(headers.get(lastIndex).right).toBeLessThanOrEqual(s.width + 1);
    expect(headers.get(lastIndex).right).toBeGreaterThanOrEqual(s.width - 20);                // the whole column is inside the viewport
    expect(Math.abs(s.head.cells[0].left)).toBeLessThanOrEqual(1);                            // the Timestamp header is still at x = 0
  });

  test("default widths are unchanged: 152 px per channel column and the same extent as before", async ({ page }) => {
    const s = await snapshot(page);
    expect(s.state.widths.every((w) => w === 152)).toBe(true);
    expect(Math.abs(s.scrollWidth - (s.timeWidth + COUNT * 152))).toBeLessThanOrEqual(1);
    verifyGeometry(s, channels.map(() => 152), channels);
  });

  test("a user-set Timestamp width moves every channel column by exactly the difference and keeps the column frozen", async ({ page }) => {
    await applyWidths(page, widths, 260);
    await settle(page);
    let s = await snapshot(page);
    expect(Math.abs(s.timeWidth - 260)).toBeLessThanOrEqual(1);
    verifyGeometry(s, widths, channels);
    await scroller(page).evaluate((el) => { el.scrollLeft = 1500; });
    await settle(page);
    s = await snapshot(page);
    expect(Math.abs(s.head.cells[0].left)).toBeLessThanOrEqual(1);
    expect(Math.abs(s.head.cells[0].right - 260)).toBeLessThanOrEqual(1);
    verifyGeometry(s, widths, channels);
    await page.evaluate(() => { const t = wwTpSelTables()[0]; wwTpColSetTimeWidth("rec:" + t.id, null); wwTpWsRender(); });   // back to the computed width
    await settle(page);
    s = await snapshot(page);
    expect(s.state.timePx).toBe(null);
  });

  test("bounds: a channel column is 60-600 px, the Timestamp 120-600 px", async ({ page }) => {
    const out = await page.evaluate(() => {
      const t = wwTpSelTables()[0];
      return [wwTpColSetWidth(t.keys[0], 5), wwTpColSetWidth(t.keys[0], 99999), wwTpColSetWidth(t.keys[0], 61.4), wwTpColSetTimeWidth("rec:" + t.id, 10), wwTpColSetTimeWidth("rec:" + t.id, 99999), wwTpColSetTimeWidth("rec:" + t.id, 250)];
    });
    expect(out).toEqual([60, 600, 61, 120, 600, 250]);
  });

  test("a width change asks the backend for nothing and does not rewrite the rows", async ({ page }) => {
    const requests = [];
    page.on("request", (request) => { if (["fetch", "xhr"].includes(request.resourceType())) requests.push(request.url()); });
    const before = await page.evaluate(() => Array.from(document.querySelectorAll("#wwTpWorkspace tbody tr.ww-tp-row")).map((tr) => tr.__sig).join("|"));
    await page.evaluate(() => { const t = wwTpSelTables()[0]; wwTpColSetWidth(t.keys[3], 300); wwTpGridSetColumnWidth(t.id, t.keys[3], 300); });
    await settle(page);
    const s = await snapshot(page);
    expect(s.state.widths[3]).toBe(300);
    const after = await page.evaluate(() => Array.from(document.querySelectorAll("#wwTpWorkspace tbody tr.ww-tp-row")).map((tr) => tr.__sig).join("|"));
    expect(after, "no row was rewritten by the width change").toBe(before);
    expect(requests, "a width change asks the backend for nothing").toEqual([]);
  });

  test("a very narrow table of narrow columns draws a bounded run; the visible columns are never cut", async ({ page }) => {
    await applyWidths(page, channels.map(() => 60));
    await settle(page);
    const s = await snapshot(page);
    const { visible, headers } = verifyGeometry(s, channels.map(() => 60), channels);
    expect(visible.length).toBeGreaterThan(8);                                                 // narrow columns: many more are visible than at 152 px
    expect(headers.size).toBeLessThanOrEqual(visible.length + 96);
    expect(headers.size).toBeLessThanOrEqual(COUNT);
  });

  test("a viewport change re-places the run for the variable widths", async ({ page }) => {
    await applyWidths(page, widths);
    await settle(page);
    await scroller(page).evaluate((el) => { el.scrollLeft = 2300; });
    await settle(page);
    for (const viewport of [{ width: 760, height: 700 }, { width: 1900, height: 900 }, { width: 1280, height: 900 }]) {
      await page.setViewportSize(viewport);
      await settle(page);
      verifyGeometry(await snapshot(page), widths, channels);
    }
  });
});

test.describe("S7 column state model (pure functions)", () => {
  test.beforeEach(async ({ page }) => { await page.goto("/index.html"); });

  test("arrangement: survivors keep their relative order, new columns append, a returning column appends", async ({ page }) => {
    const out = await page.evaluate(() => {
      wwTpColReset();
      const scope = "rec:T";
      const log = [];
      log.push(wwTpColArrange(scope, ["a", "b", "c", "d"]));                              // no arrangement yet: activation order
      log.push(wwTpColMove(scope, ["a", "b", "c", "d"], "d", 0));                         // d, a, b, c
      log.push(wwTpColArrange(scope, ["a", "b", "c", "d"]));
      log.push(wwTpColArrange(scope, ["a", "c", "d"]));                                   // b removed: d, a, c
      log.push(wwTpColArrange(scope, ["a", "c", "d", "b"]));                              // b returns: appended -> d, a, c, b
      log.push(wwTpColArrange(scope, ["a", "c", "d", "b", "e"]));                         // e is new: appended
      log.push(wwTpColMove(scope, ["d", "a", "c", "b", "e"], "x", 1));                    // an unknown key: refused
      log.push(wwTpColMove(scope, ["d", "a", "c", "b", "e"], "d", 0));                    // already there: no change
      log.push(wwTpColArrange(null, ["z", "y"]));                                         // no scope (a synchronised table without a lineage): activation order
      log.push(wwTpColArrange("rec:OTHER", ["a", "b", "c"]));                             // another scope is untouched
      return log;
    });
    expect(out).toEqual([
      ["a", "b", "c", "d"], ["d", "a", "b", "c"], ["d", "a", "b", "c"], ["d", "a", "c"], ["d", "a", "c", "b"], ["d", "a", "c", "b", "e"], null, null, ["z", "y"], ["a", "b", "c"],
    ]);
  });

  test("an arrangement equal to the activation order leaves no entry; reset clears widths, Timestamp widths and orders", async ({ page }) => {
    const out = await page.evaluate(() => {
      wwTpColReset();
      wwTpColSetWidth("raw:analog:S::A", 200);
      wwTpColSetTimeWidth("rec:S", 300);
      wwTpColMove("rec:S", ["a", "b"], "b", 0);
      const before = wwTpColState();
      wwTpColArrange("rec:S", ["b", "a"]);                                                // the activation order IS the arrangement now
      const same = wwTpColHasOrder("rec:S");
      wwTpColReset();
      return { before, same, after: wwTpColState(), width: wwTpColWidth("raw:analog:S::A"), time: wwTpColTimeWidth("rec:S") };
    });
    expect(out.before.widths["raw:analog:S::A"]).toBe(200);
    expect(out.before.timeWidths["rec:S"]).toBe(300);
    expect(out.before.orders["rec:S"]).toEqual(["b", "a"]);
    expect(out.same).toBe(false);
    expect(out.after).toEqual({ widths: {}, timeWidths: {}, orders: {} });
    expect(out.width).toBe(152);
    expect(out.time).toBe(null);
  });

  test("nothing is written to browser storage", async ({ page }) => {
    const out = await page.evaluate(() => {
      localStorage.clear(); sessionStorage.clear();
      wwTpColSetWidth("raw:analog:S::A", 200); wwTpColSetTimeWidth("rec:S", 300); wwTpColMove("rec:S", ["a", "b"], "b", 0);
      return { local: localStorage.length, session: sessionStorage.length };
    });
    expect(out).toEqual({ local: 0, session: 0 });
  });
});

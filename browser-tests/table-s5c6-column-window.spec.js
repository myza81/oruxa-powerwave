// Table Page Redesign S5c-6A (OP-F1A) -- horizontal DOM virtualisation of wide tables, against the REAL backend and independently computed expectations.
//
// What is under test (owner decision D-1, DEC-221 Amendment 15):
//   * a wide table draws only the channel columns near the viewport (bounded DOM) while the LOGICAL table is complete: its column count, order, scroll
//     extent, first and last column and every value are exactly those of the full table;
//   * every rendered cell sits under its own header (same x-range) and shows the generator's own value for that channel and row (never another column's);
//   * a horizontal scroll asks the backend for nothing; a column scrolled out of view stays active, keeps its place and shows its data again on return;
//   * the frozen Timestamp column, the sticky header, the final row and the final column survive; gap cells are not columns for assistive technology;
//   * channel addition / removal, viewport changes and a narrow table behave as before (a narrow table draws exactly the cells it always did).
// The expected values come from the GENERATOR'S numbers (rate, amplitude, frequency, phase) in plain arithmetic, never from the frontend or the backend.
// FIXTURES are synthetic (DEC-222): neutral station names, generated sines.
const { test, expect } = require("./support/test");
const H = require("./support/table_s4_helpers");
const S = require("./support/table_s5b_helpers");

const RATE = 1000;
const REC = { station: "STN_W", date: "06/03/2026", clock: "10:05:00.000000", file: "wide", rateHz: RATE, durationS: 3 };   // 3,001 rows
const COUNT = 64;
// each channel has its own frequency, amplitude and phase, so a value can never be mistaken for another column's; one unit keeps them in one sidebar group, so the
// activation order is the channel order
const channelSet = (count, prefix = "CH") => Array.from({ length: count }, (_, i) => ({
  name: `${prefix}${String(i).padStart(2, "0")}`, unit: "kV", phase: "A", amplitude: 10 + i, frequencyHz: 20 + ((i * 7) % 41), phaseShiftRad: (i * 0.37) % 6.28,
}));
const sineValue = (channel, row, rateHz) => {
  const raw = Math.round(Math.sin(2 * Math.PI * channel.frequencyHz * (row / rateHz) + (channel.phaseShiftRad || 0)) * 30000);
  return raw * (channel.amplitude / 30000);
};

async function openWide(page, items, viewport = { width: 1280, height: 900 }) {
  await page.setViewportSize(viewport);
  await H.routeConfigWithTablePage(page);
  await page.goto("/index.html");
  for (const { item, channels } of items) await H.upload(page, item, channels, []);
  await page.locator("#mainNavTablePageBtn").click();
  await expect(page.locator("#pageTable")).toBeVisible();
  await page.locator("#wwTpSidebar [data-hcg-expand='all']").click();
}
// the sidebar groups a recording's channels (Voltage, Current, ...): every group has its own "Show all"
const showAll = async (page, sourceIndex) => {
  const buttons = page.locator("#wwTpChannelGroups details.source-recording").nth(sourceIndex).locator("button", { hasText: "Show all" });
  const count = await buttons.count();
  for (let i = 0; i < count; i += 1) await buttons.nth(i).click();
};
const table = (page) => page.locator("#wwTpWorkspace > section.ww-tp-table:not([hidden])").first();
const scroller = (page) => table(page).locator(".ww-tp-table-scroll");

// A snapshot of what is drawn: the logical size, the rendered run and, per sampled row, every cell's column (from its colspan walk), text and x-range.
async function snapshot(page, rowSample = 4) {
  return page.evaluate((rowSample) => {
    const section = document.querySelector("#wwTpWorkspace > section.ww-tp-table:not([hidden])");
    const id = section.getAttribute("data-table-id");
    const scroll = section.querySelector(".ww-tp-table-scroll");
    const sr = scroll.getBoundingClientRect();
    const walk = (tr, selector) => {
      let col = 0;
      const out = [];
      for (const cell of tr.children) {
        const span = Number(cell.getAttribute("colspan") || 1);
        const r = cell.getBoundingClientRect();
        if (cell.matches(selector)) out.push({ col, text: cell.textContent, left: r.left, right: r.right, cls: cell.className, key: cell.getAttribute("data-column-key"), name: cell.getAttribute("data-channel-name"), source: cell.getAttribute("data-source-id"), colindex: cell.getAttribute("aria-colindex"), hidden: cell.getAttribute("aria-hidden") });
        col += span;
      }
      return { cells: out, total: col };
    };
    const head = walk(section.querySelector("thead tr"), "th");
    const rows = Array.from(section.querySelectorAll("tbody tr.ww-tp-row"));
    const step = Math.max(1, Math.floor(rows.length / rowSample));
    const sampled = rows.filter((_, i) => i % step === 0).slice(0, rowSample).concat(rows.slice(-1)).map((tr) => ({ row: Number(tr.getAttribute("data-row")), ...walk(tr, "td") }));
    return {
      state: wwTpGridState(id), logical: Number(section.getAttribute("data-column-count")), scrollLeft: scroll.scrollLeft, scrollWidth: scroll.scrollWidth, clientWidth: scroll.clientWidth,
      scrollRect: { left: sr.left, right: sr.right, top: sr.top, bottom: sr.bottom }, head, rows: sampled, renderedRows: rows.length,
      gapHeaders: section.querySelectorAll("thead th.ww-tp-col--gap").length, gapCells: section.querySelectorAll("tbody td.ww-tp-gap").length,
      ariaColcount: section.querySelector("table").getAttribute("aria-colcount"), dataState: section.getAttribute("data-state"),
      loadingVisible: Array.from(section.querySelectorAll("tbody td.ww-tp-cell--loading")).filter((td) => { const r = td.getBoundingClientRect(); return r.right > sr.left && r.left < sr.right && r.bottom > sr.top && r.top < sr.bottom; }).length,
    };
  }, rowSample);
}

// Every channel column the viewport shows must be drawn (no gap cell inside the viewport), and the table must have settled.
async function settle(page) {
  await expect.poll(async () => {
    const s = await snapshot(page, 1);
    const time = s.head.cells[0];
    const gaps = s.head.cells.filter((c) => c.cls.includes("ww-tp-col--gap"));
    const uncovered = gaps.some((g) => g.right > time.right + 1 && g.left < s.scrollRect.right - 1);
    return !uncovered && s.dataState === "ready" && s.loadingVisible === 0;
  }, { timeout: 15000 }).toBe(true);
}

// Checks the invariants of a snapshot: alignment of every cell under its header, header-to-channel identity, values from the generator.
function verify(s, channels, rateHz, expectedText) {
  const headers = new Map(s.head.cells.filter((c) => c.cls.includes("ww-tp-col--channel")).map((c) => [c.col, c]));
  expect(headers.size, "rendered headers = rendered columns").toBe(s.state.renderedColumns);
  for (const [col, header] of headers) expect(header.name, `the header at logical column ${col} is channel ${col}`).toBe(channels[col - 1].name);   // colspan walk: col 0 is the timestamp
  let compared = 0;
  for (const row of s.rows) {
    expect(row.total, "the row spans the full logical width").toBe(s.logical + 1);
    for (const cell of row.cells) {
      if (cell.cls.includes("ww-tp-gap") || cell.cls.includes("ww-tp-cell--time")) continue;
      const header = headers.get(cell.col);
      expect(header, `a header exists for the cell at column ${cell.col}`).toBeTruthy();
      expect(Math.abs(cell.left - header.left), `cell and header share their left edge (column ${cell.col})`).toBeLessThanOrEqual(1);
      expect(Math.abs(cell.right - header.right)).toBeLessThanOrEqual(1);
      const channel = channels[cell.col - 1];
      if (cell.cls.includes("ww-tp-cell--loading")) continue;                          // not yet arrived: never a wrong value
      expect(cell.text, `${channel.name} at row ${row.row}`).toBe(expectedText(channel, row.row, cell.col));
      compared += 1;
    }
  }
  expect(compared, "values were actually compared").toBeGreaterThan(s.state.renderedColumns);
}

test.describe("OP-F1A: an independent wide table", () => {
  const channels = channelSet(COUNT);
  test.beforeEach(async ({ page }) => { await openWide(page, [{ item: REC, channels }]); await showAll(page, 0); await H.waitLoaded(page); });

  test("draws only the columns near the viewport; the logical table is complete (count, order, extent, aria)", async ({ page }) => {
    await settle(page);
    const s = await snapshot(page);
    expect(s.logical).toBe(COUNT);
    expect(s.state.columns).toBe(COUNT);
    expect(s.state.renderedColumns).toBeGreaterThan(0);
    expect(s.state.renderedColumns).toBeLessThan(COUNT / 2);                              // bounded by the viewport, not by the number of channels
    expect(s.state.renderedHeaders).toBe(s.state.renderedColumns);
    expect(s.state.renderedCells).toBe(s.renderedRows * (s.state.renderedColumns + 1));   // + the Timestamp cell of each row
    expect(s.gapHeaders).toBe(1);                                                         // columns only on the right at the left edge
    expect(s.gapCells).toBe(s.renderedRows);
    expect(s.ariaColcount).toBe(String(COUNT + 1));
    expect(s.scrollWidth).toBeGreaterThan(COUNT * 150);                                   // the full logical extent (152 px per column)
    for (const cell of s.head.cells.filter((c) => c.cls.includes("ww-tp-col--gap"))) expect(cell.hidden).toBe("true");   // not a column for assistive technology
    for (const header of s.head.cells.filter((c) => c.cls.includes("ww-tp-col--channel"))) expect(Number(header.colindex)).toBeGreaterThanOrEqual(2);
    verify(s, channels, RATE, (channel, row) => String(sineValue(channel, row, RATE)));
  });

  test("a horizontal sweep from the first to the last column: headers aligned, values exact, nothing requested, the last column reachable", async ({ page }) => {
    await settle(page);
    const requests = [];
    page.on("request", (request) => { if (["fetch", "xhr"].includes(request.resourceType())) requests.push(request.url()); });
    const seen = new Set();
    const scroll = scroller(page);
    const max = await scroll.evaluate((el) => el.scrollWidth - el.clientWidth);
    const positions = [];
    for (let x = 0; x < max; x += 523) positions.push(x);
    positions.push(max);
    for (const x of positions) {
      await scroll.evaluate((el, left) => { el.scrollLeft = left; }, x);
      await settle(page);
      const s = await snapshot(page);
      expect(s.state.renderedColumns).toBeLessThan(COUNT / 2);
      verify(s, channels, RATE, (channel, row) => String(sineValue(channel, row, RATE)));
      for (const h of s.head.cells.filter((c) => c.cls.includes("ww-tp-col--channel"))) seen.add(h.name);
    }
    expect(seen.size, "every logical column was shown at some position").toBe(COUNT);
    expect(requests, "horizontal scrolling asks the backend for nothing").toEqual([]);
    const last = await snapshot(page);
    const lastHeader = last.head.cells.filter((c) => c.cls.includes("ww-tp-col--channel")).pop();
    expect(lastHeader.name).toBe(channels[COUNT - 1].name);
    expect(lastHeader.right).toBeLessThanOrEqual(last.scrollRect.right + 1);
    expect(last.gapHeaders).toBe(1);                                                      // only the left gap remains at the right edge
    expect(last.head.cells[last.head.cells.length - 1].cls).toContain("ww-tp-col--channel");
    await scroll.evaluate((el) => { el.scrollLeft = 0; });
    await settle(page);
    const first = await snapshot(page);
    expect(first.head.cells.filter((c) => c.cls.includes("ww-tp-col--channel"))[0].name).toBe(channels[0].name);
  });

  test("the frozen Timestamp column and the sticky header stay in place at the far right; the final row and final column are reachable together", async ({ page }) => {
    await settle(page);
    const scroll = scroller(page);
    await scroll.evaluate((el) => { el.scrollLeft = el.scrollWidth; el.scrollTop = el.scrollHeight; });
    await settle(page);
    await expect.poll(async () => (await snapshot(page, 1)).rows.some((r) => r.row === 3000)).toBe(true);
    const s = await snapshot(page);
    const timeHeader = s.head.cells[0];
    expect(Math.abs(timeHeader.left - s.scrollRect.left)).toBeLessThanOrEqual(1);
    const finalRow = s.rows.find((r) => r.row === 3000);
    expect(finalRow, "the final native row is rendered").toBeTruthy();
    expect(Math.abs(finalRow.cells[0].left - s.scrollRect.left)).toBeLessThanOrEqual(1);   // its Timestamp cell is frozen at the left edge
    const lastCell = finalRow.cells.filter((c) => !c.cls.includes("ww-tp-gap") && !c.cls.includes("ww-tp-cell--time")).pop();
    expect(lastCell.col).toBe(COUNT);
    expect(lastCell.text).toBe(String(sineValue(channels[COUNT - 1], 3000, RATE)));
    expect(timeHeader.cls).toContain("ww-tp-col--time");
  });

  test("a column scrolled out of view stays active and shows its data again on return", async ({ page }) => {
    await settle(page);
    const scroll = scroller(page);
    const firstName = channels[0].name;
    await scroll.evaluate((el) => { el.scrollLeft = el.scrollWidth; });
    await settle(page);
    const away = await snapshot(page);
    expect(away.head.cells.some((c) => c.name === firstName), "CH00 is not drawn at the far right").toBe(false);
    expect(away.logical).toBe(COUNT);                                                      // ... but it is still a column of the table
    await expect(page.locator(`#wwTpChannelGroups details.source-recording`).first().locator(`tr.channel-row--toggle[data-channel-name="${firstName}"]`)).toHaveAttribute("aria-pressed", "true");
    await scroll.evaluate((el) => { el.scrollLeft = 0; });
    await settle(page);
    const back = await snapshot(page);
    verify(back, channels, RATE, (channel, row) => String(sineValue(channel, row, RATE)));
    expect(back.head.cells.some((c) => c.name === firstName)).toBe(true);
  });

  test("deactivating and reactivating a channel while scrolled keeps the position, the order and the alignment", async ({ page }) => {
    await settle(page);
    const scroll = scroller(page);
    await scroll.evaluate((el) => { el.scrollLeft = 3000; });
    await settle(page);
    const rowEl = page.locator("#wwTpChannelGroups details.source-recording").first().locator('tr.channel-row--toggle[data-channel-name="CH05"]');
    await rowEl.click();                                                                   // CH05 leaves the table
    await expect.poll(async () => (await snapshot(page, 1)).logical).toBe(COUNT - 1);
    await settle(page);
    const without = await snapshot(page);
    expect(Math.abs(without.scrollLeft - 3000)).toBeLessThanOrEqual(1);                    // the horizontal position is kept
    const remaining = channels.filter((c) => c.name !== "CH05");
    verify(without, remaining, RATE, (channel, row) => String(sineValue(channel, row, RATE)));
    await rowEl.click();                                                                   // ... and returns, at the end (activation order)
    await expect.poll(async () => (await snapshot(page, 1)).logical).toBe(COUNT);
    await settle(page);
    const order = [...remaining, channels[5]];
    await scroll.evaluate((el) => { el.scrollLeft = el.scrollWidth; });
    await settle(page);
    const end = await snapshot(page);
    verify(end, order, RATE, (channel, row) => String(sineValue(channel, row, RATE)));
    expect(end.head.cells.filter((c) => c.cls.includes("ww-tp-col--channel")).pop().name).toBe("CH05");
  });

  test("a viewport change re-places the rendered run: narrower and wider, the shown columns stay covered and exact", async ({ page }) => {
    await settle(page);
    await scroller(page).evaluate((el) => { el.scrollLeft = 2500; });
    await settle(page);
    for (const viewport of [{ width: 760, height: 700 }, { width: 1900, height: 900 }, { width: 1280, height: 900 }]) {
      await page.setViewportSize(viewport);
      await settle(page);
      const s = await snapshot(page);
      expect(s.state.renderedColumns).toBeLessThan(COUNT);
      verify(s, channels, RATE, (channel, row) => String(sineValue(channel, row, RATE)));
    }
  });

  test("Table to Waveform to Table keeps the logical table and redraws the run", async ({ page }) => {
    await settle(page);
    await scroller(page).evaluate((el) => { el.scrollLeft = 4000; });
    await settle(page);
    await page.locator("#mainNavWaveformBtn").click();
    await expect(page.locator("#pageTable")).toBeHidden();
    await page.locator("#mainNavTablePageBtn").click();
    await expect(page.locator("#pageTable")).toBeVisible();
    await H.waitLoaded(page);
    await settle(page);
    const s = await snapshot(page);
    expect(s.logical).toBe(COUNT);
    verify(s, channels, RATE, (channel, row) => String(sineValue(channel, row, RATE)));
  });
});

test.describe("OP-F1A: a narrow table is unchanged", () => {
  test("a table whose columns all fit draws exactly the cells it always did: no gap cell, no aria-colindex", async ({ page }) => {
    const channels = channelSet(6);
    await openWide(page, [{ item: REC, channels }]);
    await showAll(page, 0);
    await H.waitLoaded(page);
    await settle(page);
    const s = await snapshot(page);
    expect(s.logical).toBe(6);
    expect(s.state.renderedColumns).toBe(6);
    expect(s.gapHeaders + s.gapCells).toBe(0);
    expect(s.head.cells.every((c) => c.colindex === null)).toBe(true);
    expect(s.state.renderedCells).toBe(s.renderedRows * 7);
    verify(s, channels, RATE, (channel, row) => String(sineValue(channel, row, RATE)));
  });
});

test.describe("OP-F1A: a wide synchronised table", () => {
  const PER = 32;
  const chA = channelSet(PER, "A");
  const chB = channelSet(PER, "B");
  test("two recordings of 32 channels: 64 logical columns, values exact against the generators' own union, nothing requested by a horizontal scroll", async ({ page }) => {
    await openWide(page, [{ item: S.A, channels: chA }, { item: S.B, channels: chB }]);
    await showAll(page, 0);
    await showAll(page, 1);
    await expect(S.syncBtn(page)).toBeEnabled();
    await S.syncBtn(page).click();
    await expect(S.syncTable(page)).toHaveAttribute("data-state", "ready", { timeout: 30000 });
    const union = S.unionAB();
    const columns = [...chA.map((c) => ({ ...c, member: "a" })), ...chB.map((c) => ({ ...c, member: "b" }))];   // global activation order
    const expected = (channel, row) => {
      const u = union[row];
      const idx = channel.member === "a" ? u.a : u.b;
      return idx === null ? "" : String(sineValue(channel, idx, channel.member === "a" ? 1000 : 500));
    };
    const syncSection = S.syncTable(page);
    const scroll = syncSection.locator(".ww-tp-table-scroll");
    const snap = () => page.evaluate(() => {
      const section = document.querySelector("#wwTpWorkspace > section.ww-tp-table[data-sync-group]");
      const id = section.getAttribute("data-table-id");
      const sr = section.querySelector(".ww-tp-table-scroll").getBoundingClientRect();
      const walk = (tr, selector) => {
        let col = 0; const out = [];
        for (const cell of tr.children) {
          const span = Number(cell.getAttribute("colspan") || 1); const r = cell.getBoundingClientRect();
          if (cell.matches(selector)) out.push({ col, text: cell.textContent, left: r.left, right: r.right, cls: cell.className, name: cell.getAttribute("data-channel-name"), source: cell.getAttribute("data-source-id") });
          col += span;
        }
        return { cells: out, total: col };
      };
      const rows = Array.from(section.querySelectorAll("tbody tr.ww-tp-row")).filter((_, i) => i % 9 === 0).slice(0, 6).map((tr) => ({ row: Number(tr.getAttribute("data-row")), ...walk(tr, "td") }));
      return { state: wwTpGridState(id), logical: Number(section.getAttribute("data-column-count")), head: walk(section.querySelector("thead tr"), "th"), rows, sr: { right: sr.right }, dataState: section.getAttribute("data-state") };
    });
    const requests = [];
    const check = async () => {
      await expect.poll(async () => {
        const s = await snap(); const time = s.head.cells[0];
        return s.dataState === "ready" && !s.head.cells.filter((c) => c.cls.includes("ww-tp-col--gap")).some((g) => g.right > time.right + 1 && g.left < s.sr.right - 1);
      }, { timeout: 15000 }).toBe(true);
      const s = await snap();
      expect(s.logical).toBe(2 * PER);
      expect(s.state.renderedColumns).toBeLessThan(2 * PER);
      const headers = new Map(s.head.cells.filter((c) => c.cls.includes("ww-tp-col--channel")).map((c) => [c.col, c]));
      for (const [col, header] of headers) expect(header.name).toBe(columns[col - 1].name);
      for (const row of s.rows) {
        expect(row.total).toBe(2 * PER + 1);
        for (const cell of row.cells.filter((c) => !c.cls.includes("ww-tp-gap") && !c.cls.includes("ww-tp-cell--time"))) {
          const header = headers.get(cell.col);
          expect(Math.abs(cell.left - header.left)).toBeLessThanOrEqual(1);
          if (cell.cls.includes("ww-tp-cell--loading")) continue;
          expect(cell.text, `${columns[cell.col - 1].name} at union row ${row.row}`).toBe(expected(columns[cell.col - 1], row.row));
        }
      }
      return s;
    };
    await check();
    page.on("request", (request) => { if (["fetch", "xhr"].includes(request.resourceType())) requests.push(request.url()); });
    const max = await scroll.evaluate((el) => el.scrollWidth - el.clientWidth);
    const seen = new Set();
    for (let x = 0; x <= max; x += 611) { await scroll.evaluate((el, left) => { el.scrollLeft = left; }, x); (await check()).head.cells.forEach((c) => c.name && seen.add(c.name + "|" + c.col)); }
    await scroll.evaluate((el) => { el.scrollLeft = el.scrollWidth; });
    (await check()).head.cells.forEach((c) => c.name && seen.add(c.name + "|" + c.col));
    expect(seen.size).toBe(2 * PER);
    expect(requests, "horizontal scrolling asks the backend for nothing").toEqual([]);
  });
});

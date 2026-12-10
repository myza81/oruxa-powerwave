// Table Page Redesign S5c-6 closure -- finding F-1: the vertical scroll geometry at, around and above the scaling threshold.
//
// Acceptance for the correction of the scaled scroll geometry (DEC-221 Amendment 16: targeted verification). Everything is measured from the DOM and the box model: the final
// native row must lie COMPLETELY inside the visible region (the scroll box's client area below the sticky header), a hit test at both of its edges must land on the row, the
// physical scroll height must not move under repeated end gestures, no logical row near the end may be inaccessible, the forward map (scroll position -> first visible row)
// must be monotonic with no gap, and the inverse (wwTpGridScrollToRow, the timestamp anchor) must agree with it. Expectations are the generator's arithmetic and the
// documented row-height / scroll-cap constants (22 px, 8,000,000 px), never the grid's own bookkeeping. SYNTHETIC data only (DEC-222).
//
// Row counts: rows * 22 px <= 8,000,000 px is the exact geometry (363,636 rows = 7,999,992 px, the largest), above it the scaled one (363,637 rows = 8,000,014 px, the smallest).
const { test, expect } = require("./support/test");
const H = require("./support/table_s4_helpers");
const G = require("./support/table_scroll_geometry");

const DATE = "06/03/2026";
const RATE = 5000;
const CH = [
  { name: "V1", unit: "kV", phase: "A", amplitude: 100, frequencyHz: 50 },
  { name: "V2", unit: "kV", phase: "B", amplitude: 100, frequencyHz: 50, phaseShiftRad: 2.0943951023931953 },
];
const wide = (count) => Array.from({ length: count }, (_, i) => ({ name: `W${String(i).padStart(2, "0")}`, unit: "kV", phase: "A", amplitude: 10 + i, frequencyHz: 20 + ((i * 7) % 41), phaseShiftRad: (i * 0.37) % 6.28 }));
const value = (c, row) => Math.round(Math.sin(2 * Math.PI * c.frequencyHz * (row / RATE) + (c.phaseShiftRad || 0)) * 30000) * (c.amplitude / 30000);
const secondsOf = (text) => { const m = /(\d{2}):(\d{2}):(\d{2}(?:\.\d+)?)\s*$/.exec(text); return m ? Number(m[1]) * 3600 + Number(m[2]) * 60 + Number(m[3]) : NaN; };
const recording = (rows) => ({ station: "STN_G", date: DATE, clock: "10:06:00.000000", file: `geo${rows}`, rateHz: RATE, durationS: (rows - 1) / RATE });
const START_S = 10 * 3600 + 6 * 60;

const EXACT_MAX = Math.floor(8000000 / 22);      // 363,636: the largest exact table
const SIZES = [60001, EXACT_MAX, EXACT_MAX + 1, 400001];
const isScaled = (rows) => rows * 22 > 8000000;

async function open(page, rows, channels = CH, viewport = { width: 1280, height: 900 }) {
  await page.setViewportSize(viewport);
  await H.routeConfigWithTablePage(page);
  await page.goto("/index.html");
  await H.upload(page, recording(rows), channels, []);
  await page.locator("#mainNavTablePageBtn").click();
  await expect(page.locator("#pageTable")).toBeVisible();
  await page.locator("#wwTpSidebar [data-hcg-expand='all']").click();
  const b = page.locator("#wwTpChannelGroups details.source-recording button", { hasText: "Show all" });
  for (let k = await b.count(); k > 0; k -= 1) await b.first().click();
  const table = page.locator(G.SECTION).first();
  await expect(table).toHaveAttribute("data-state", "ready", { timeout: 60000 });
  await expect(table).toHaveAttribute("data-row-count", String(rows), { timeout: 60000 });
  const first = await G.settle(page);
  expect(first.view.scaled, `the table is in the ${isScaled(rows) ? "scaled" : "exact"} geometry (${rows} rows)`).toBe(isScaled(rows));
  return first.view.tableId;
}

const failure = (what, view, extra = {}) => `${what} ${JSON.stringify({ scrollTop: view.scrollTop, scrollHeight: view.scrollHeight, clientHeight: view.clientHeight, headerHeight: view.headerHeight, visTop: view.visTop, visBottom: view.visBottom, ...extra })}`;

// The final native row is completely visible and correct. Returns the settled reading.
async function expectFinalRow(page, rows, channels, label) {
  const s = await G.settle(page);
  expect(s.settled, failure(`${label}: the table settled at the end`, s.view, { state: s.view.state, covered: s.covered, contiguous: s.contiguous, anyLoading: s.anyLoading, first: s.first, last: s.last, firstTop: s.rows[0] && s.rows[0].top, lastBottom: s.rows.length && s.rows[s.rows.length - 1].bottom })).toBe(true);
  const f = await G.finalRowReport(page);
  expect(f.drawn, `${label}: the final native row (${rows - 1}) is drawn`).toBe(true);
  expect(f.top, failure(`${label}: the final row starts inside the visible region`, s.view, f)).toBeGreaterThanOrEqual(f.visTop - G.TOL);
  expect(f.bottom, failure(`${label}: the final row ends inside the visible region (overhang ${f.overhangBottom})`, s.view, f)).toBeLessThanOrEqual(f.visBottom + G.TOL);
  expect(f.height, `${label}: row height`).toBeCloseTo(22, 0);
  expect(f.hitTop && f.hitBottom, failure(`${label}: a hit test at both edges of the final row lands on it`, s.view, f)).toBe(true);
  expect(secondsOf(f.time) - START_S, `${label}: the final timestamp is (rows - 1) / rate after the start`).toBeCloseTo((rows - 1) / RATE, 3);
  expect(f.cells.slice(1, 1 + channels.length), `${label}: the final row's values belong to its own row and columns`).toEqual(channels.map((c) => String(value(c, rows - 1))));
  return s;
}

// A gesture battery at the end of the range: nothing may change the physical scroll extent or move the position off the end.
async function expectStableEnd(page, rows, channels, label) {
  await G.toEnd(page);
  const base = await expectFinalRow(page, rows, channels, `${label} (first arrival)`);
  const extent = base.view.scrollHeight;
  const max = extent - base.view.clientHeight;
  const check = async (what) => {
    const s = await G.settle(page);
    const later = await G.afterFrames(page, 30);
    for (const v of [s.view, later]) {
      expect(v.scrollHeight, failure(`${label}: the scroll height is unchanged after ${what}`, v)).toBe(extent);
      expect(Math.abs(v.scrollTop - max), failure(`${label}: the scroll position is clamped at the end after ${what}`, v, { max })).toBeLessThanOrEqual(1);
    }
    return s;
  };
  for (let k = 0; k < 3; k += 1) { await G.toEnd(page); await check(`assigning the end position (${k + 1})`); }
  const scroll = page.locator(G.SECTION + " .ww-tp-table-scroll").first();
  await scroll.hover();
  for (let k = 0; k < 3; k += 1) { await page.mouse.wheel(0, 3000); await check(`a wheel burst (${k + 1})`); }
  await scroll.focus();
  await page.keyboard.press("End");
  await check("the End key");
  await page.keyboard.press("PageDown");
  await page.keyboard.press("PageDown");
  await check("Page Down");
  return expectFinalRow(page, rows, channels, `${label} (after the gestures)`);
}

// Viewport heights whose overshoot (the last window's overhang over a 22 px lattice ending at the extent) is about 0, about 11 and about 21 px: the defect's size depends on it.
async function viewportsByOvershoot(page, base) {
  const wanted = [[0, 2], [9, 13], [19, 21]];
  const picked = [];
  for (const [lo, hi] of wanted) {
    for (let h = base.height; h < base.height + 44; h += 1) {
      await page.setViewportSize({ width: base.width, height: h });
      const view = await G.read(page);
      const o = G.overshoot(view);
      if (o >= lo && o <= hi) { picked.push({ viewport: { width: base.width, height: h }, overshoot: o }); break; }
    }
  }
  return picked;
}

test.describe("S5c-6 F-1: scroll geometry at, around and above the scaling threshold", () => {
  test.setTimeout(15 * 60 * 1000);

  for (const rows of SIZES) {
    test(`${rows} rows (${isScaled(rows) ? "scaled" : "exact"}): the final row is completely visible and the end is stable, at several viewport overshoots`, async ({ page }) => {
      await open(page, rows);
      const picked = await viewportsByOvershoot(page, { width: 1280, height: 900 });
      expect(picked.length, `viewports with a small, medium and large overshoot were found: ${JSON.stringify(picked)}`).toBe(3);
      for (const { viewport, overshoot } of picked) {
        await page.setViewportSize(viewport);
        await G.settle(page);
        await expectStableEnd(page, rows, CH, `${rows} rows, viewport ${viewport.width}x${viewport.height}, overshoot ${overshoot}`);
        // and back to the very top, and to the end again: the extent is the same extent
        const end = await G.read(page);
        await G.scrollTo(page, 0, null);
        const top = await G.settle(page);
        expect(top.first, "the first row is at the top").toBe(0);
        expect(top.view.scrollHeight, "the scroll height at the top equals the one at the end").toBe(end.scrollHeight);
        await G.toEnd(page);
        await expectFinalRow(page, rows, CH, `${rows} rows, viewport ${viewport.height}, again after the top`);
      }
    });
  }

  for (const rows of [EXACT_MAX, EXACT_MAX + 1, 400001]) {
    test(`${rows} rows: the map from scroll position to first visible row is monotonic and leaves no row inaccessible near the end`, async ({ page, browserName }) => {
      // Firefox lays out a table cell as tall as the top spacer (about 8,000,000 px) with a granularity of a few pixels: the physical scroll height there varies by up to 4 px with the
      // position (measured: 8,000,051 to 8,000,058 against 8,000,054), in every geometry above a few million pixels and at `041aa83` alike. That is engine rounding, not growth; the
      // end-of-range tests above compare the extent exactly in every engine. Chromium and WebKit are compared exactly here too.
      const extentTolerance = browserName === "firefox" ? 4 : 0;
      // The same granularity moves the rows by a few pixels against the model, and at the very end the first row of the window is deliberately cut by up to a row (the window is
      // lifted), so which row counts as the first VISIBLE one (more than a 1 px sliver) can flip by one row between neighbouring pixels in Firefox. The map itself (a pure
      // function of the scroll position) is monotonic; a one-row flip of the sliver criterion is tolerated in Firefox only, a larger regression never.
      const rowTolerance = browserName === "firefox" ? 1 : 0;
      await open(page, rows);
      await G.toEnd(page);
      const end = await G.settle(page);
      const extent = end.view.scrollHeight;
      const max = extent - end.view.clientHeight;
      let previous = -1;
      const seen = new Set();
      let biggestJump = 0;
      let fine = false;                                                         // the jump between neighbouring positions is judged on the fine sweep only
      const step = async (s, what) => {
        await G.scrollTo(page, s, null);
        const r = await G.settle(page);
        expect(r.settled, failure(`${what}: settled`, r.view)).toBe(true);
        expect(Math.abs(r.view.scrollHeight - extent), failure(`${what}: the extent is unchanged (within the engine's ${extentTolerance} px)`, r.view, { extent })).toBeLessThanOrEqual(extentTolerance);
        expect(r.first, failure(`${what}: the first visible row never moves backwards (${previous} -> ${r.first})`, r.view)).toBeGreaterThanOrEqual(previous - rowTolerance);
        if (fine && previous >= 0) biggestJump = Math.max(biggestJump, r.first - previous);
        previous = r.first;
        return r;
      };
      // the whole range, coarse: 0 .. max in 60 steps
      for (let k = 0; k <= 60; k += 1) await step(Math.round((max * k) / 60), `position ${k}/60`);
      // the last 700 px, fine: every 3 px; every row from the first one seen to the final one must be visible somewhere
      const tailStart = max - 700;
      previous = -1;
      fine = true;
      for (let s = tailStart; s <= max; s += 3) {
        const r = await step(s, `tail ${s - max}`);
        r.rows.forEach((row) => seen.add(row.i));
      }
      const r = await step(max, "the end");
      r.rows.forEach((row) => seen.add(row.i));
      const lowest = Math.min(...seen);
      const missing = [];
      for (let i = lowest; i <= rows - 1; i += 1) if (!seen.has(i)) missing.push(i);
      expect(missing.slice(0, 10), `every row from ${lowest} to the final row was visible at some scroll position (${missing.length} missing)`).toEqual([]);
      expect(r.last, "the last visible row at the end is the final native row").toBe(rows - 1);
      // a 3 px step may move the first visible row by at most a couple of rows (the exact geometry: 1 row per 22 px; the scaled one: a fraction of a row per pixel)
      expect(biggestJump, "the largest change of the first visible row between neighbouring positions").toBeLessThanOrEqual(3);
      test.info().annotations.push({ type: "largest first-row jump per step", description: String(biggestJump) });
    });
  }

  for (const rows of [EXACT_MAX + 1, 400001]) {
    test(`${rows} rows: Go to Time and the timestamp anchor agree with the scroll map (forward / inverse), also in the last rows`, async ({ page }) => {
      await open(page, rows);
      const tableId = (await G.read(page)).tableId;
      const visible = Math.ceil((((await G.read(page)).clientHeight - (await G.read(page)).headerHeight)) / 22);
      const targets = [0, 1, 7, 1000, Math.floor(rows / 2), rows - 300, rows - 60, rows - 45, rows - 40, rows - 35, rows - 31, rows - 30, rows - 29, rows - 20, rows - 12, rows - 10, rows - 5, rows - 2, rows - 1];
      let previousTop = -1;
      for (const row of targets) {
        const ok = await page.evaluate(({ tableId, row }) => wwTpGridScrollToRow(tableId, row), { tableId, row });                  // Go to Time: the target is highlighted, so it must be completely visible
        const s = await G.settle(page);
        expect(s.settled, `row ${row}: settled`).toBe(true);
        const target = s.view.rows.find((r) => r.i === row);
        expect(target, `row ${row} is drawn`).toBeTruthy();
        expect(G.fully(target, s.view), failure(`row ${row} (rows - ${rows - row}) is completely visible after Go to Time`, s.view, { target })).toBe(true);
        expect(ok, `row ${row}: the function reports the row as visible`).toBe(true);
        // away from the end the target is the first row; over the last stretch of the range (the window is lifted there) it is the second row, completely visible
        if (row < rows - visible - 12) expect(s.first, failure(`row ${row} is at the top of the viewport`, s.view)).toBe(row);
        else if (row <= rows - visible) expect([row, row - 1], failure(`row ${row} is the first or the second visible row`, s.view, { first: s.first })).toContain(s.first);
        else expect(s.first, failure(`row ${row} is among the last rows: the view is at the end of the range`, s.view, { first: s.first })).toBe(rows - visible);
        // the anchor (what a restored scroll position uses) is the row at the top, and returning to it is a fixed point
        const anchor = await page.evaluate((id) => wwTpGridAnchor(id), tableId);
        expect(anchor && anchor.row, failure(`row ${row}: the timestamp anchor is the first visible row`, s.view)).toBe(s.first);
        const top = s.view.scrollTop;
        expect(top, failure(`row ${row}: a later target never has an earlier scroll position`, s.view)).toBeGreaterThanOrEqual(previousTop);
        previousTop = top;
        await G.scrollTo(page, 0, null);
        await G.settle(page);
        await page.evaluate(({ tableId, row }) => wwTpGridScrollToRow(tableId, row, { highlight: false }), { tableId, row: anchor.row });   // a restored anchor: no highlight, the row stays where it was
        const back = await G.settle(page);
        expect(back.first, failure(`row ${row}: restoring the anchor ${anchor.row} lands on it`, back.view)).toBe(anchor.row);
        previousTop = back.view.scrollTop;
      }
    });
  }

  test("the transitions between the exact and the scaled geometry (a time range narrows and widens the table): the end is correct on both sides", async ({ page }) => {
    const rows = 400001;
    const tableId = await open(page, rows);
    for (const end of [100000, EXACT_MAX, EXACT_MAX + 1, rows, EXACT_MAX, rows]) {
      await page.evaluate(({ tableId, end, rows }) => wwTpGridSetRange(tableId, end === rows ? null : { start: 0, end }), { tableId, end, rows });
      await expect(page.locator(G.SECTION).first()).toHaveAttribute("data-shown-row-count", String(end));
      await G.toEnd(page);
      const s = await G.settle(page);
      expect(s.view.scaled, `${end} rows shown: ${isScaled(end) ? "scaled" : "exact"}`).toBe(isScaled(end));
      const f = await G.finalRowReport(page);
      expect(f.drawn && f.top >= f.visTop - G.TOL && f.bottom <= f.visBottom + G.TOL && f.hitTop && f.hitBottom, failure(`${end} rows shown: the final row is completely visible`, s.view, f)).toBe(true);
      const extent = s.view.scrollHeight;
      await G.toEnd(page);
      await G.toEnd(page);
      const again = await G.afterFrames(page, 20);
      expect(again.scrollHeight, `${end} rows shown: the extent is stable`).toBe(extent);
    }
    // a range that starts later: the final row of the range is still the final row shown
    await page.evaluate(({ tableId, span }) => wwTpGridSetRange(tableId, { start: 40000, end: 40000 + span }), { tableId, span: EXACT_MAX + 7 });
    await G.toEnd(page);
    const s = await G.settle(page);
    const f = await G.finalRowReport(page, G.SECTION, 40000);
    expect(f.drawn && f.top >= f.visTop - G.TOL && f.bottom <= f.visBottom + G.TOL, failure("a scaled range that does not start at the first row: the final row is completely visible", s.view, f)).toBe(true);
  });

  test("Apply and Reset of a time range through the toolbar change the scroll geometry; the end is correct before, inside and after", async ({ page }) => {
    // The recording starts at 10:06:00.000000 and has 5,000 samples per second: row n is n * 200 us later. A range holds the native samples From <= timestamp <= To.
    const rows = 400001;
    await open(page, rows);
    const bar = (what) => page.locator(`${G.SECTION} .ww-tp-table-toolbar ${what}`).first();
    const apply = async (from, to) => { await bar('[data-role="from"]').fill(from); await bar('[data-role="to"]').fill(to); await bar('[data-action="apply"]').click(); };
    const shownRows = (n) => expect(page.locator(G.SECTION).first()).toHaveAttribute("data-shown-row-count", String(n), { timeout: 30000 });
    const expectEnd = async (shown, base, label) => {
      await G.toEnd(page);
      const s = await G.settle(page);
      expect(s.settled, `${label}: settled`).toBe(true);
      expect(s.view.scaled, `${label}: ${shown} rows are ${isScaled(shown) ? "scaled" : "exact"}`).toBe(isScaled(shown));
      const f = await G.finalRowReport(page, G.SECTION, base);
      expect(f.drawn && f.top >= f.visTop - G.TOL && f.bottom <= f.visBottom + G.TOL && f.hitTop && f.hitBottom, failure(`${label}: the final row is completely visible`, s.view, f)).toBe(true);
      const extent = s.view.scrollHeight;
      await G.toEnd(page);
      await G.toEnd(page);
      expect((await G.afterFrames(page, 20)).scrollHeight, `${label}: the extent is stable`).toBe(extent);
    };
    await expectEnd(rows, 0, "the complete recording");
    await apply("2026-03-06 10:06:00.000000", "2026-03-06 10:06:20.000000");              // rows 0 .. 100,000: exact
    await shownRows(100001);
    await expectEnd(100001, 0, "a range from the start, 100,001 rows");
    await bar('[data-action="reset"]').click();                                              // back to 400,001: scaled
    await shownRows(rows);
    await expectEnd(rows, 0, "after Reset");
    await apply("2026-03-06 10:06:06.000000", "2026-03-06 10:08:00.000000");              // rows 30,000 .. the end (the To is after the recording): 370,001 rows, scaled
    await shownRows(370001);
    await expectEnd(370001, 30000, "a scaled range that starts at row 30,000");
    await apply("2026-03-06 10:06:06.000000", "2026-03-06 10:07:00.000000");              // rows 30,000 .. 300,000: 270,001 rows, exact
    await shownRows(270001);
    await expectEnd(270001, 30000, "a range inside the recording, 270,001 rows");
    await bar('[data-action="reset"]').click();
    await shownRows(rows);
    await expectEnd(rows, 0, "after the second Reset");
  });

  test("a wide table: the final row and the final column together, and horizontal scrolling while at the final row", async ({ page }) => {
    const rows = EXACT_MAX + 1;
    const channels = wide(14);
    await open(page, rows, channels);
    await G.toEnd(page);
    await G.scrollTo(page, null, 1e9);
    const first = await expectFinalRow(page, rows, channels.slice(0, 0), "wide table, final column");
    const extent = first.view.scrollHeight;
    expect(first.view.scrollLeft, "scrolled to the right end").toBeGreaterThan(0);
    for (let k = 0; k <= 20; k += 1) {
      await G.scrollTo(page, null, Math.round(((first.view.scrollWidth - first.view.clientWidth) * (k % 2 ? 20 - k : k)) / 20));
      const s = await G.settle(page);
      expect(s.settled, `horizontal position ${k}: settled`).toBe(true);
      expect(s.view.scrollHeight, failure(`horizontal position ${k}: the extent is unchanged`, s.view)).toBe(extent);
      const f = await G.finalRowReport(page);
      expect(f.drawn && f.top >= f.visTop - G.TOL && f.bottom <= f.visBottom + G.TOL, failure(`horizontal position ${k}: the final row stays completely visible`, s.view, f)).toBe(true);
    }
    // at the right end: the last header is inside the box and the last cell is the generator's value for the last channel of the final row
    await G.scrollTo(page, null, 1e9);
    await G.settle(page);
    const last = await page.evaluate((selector) => {
      const s = document.querySelector(selector);
      const heads = Array.from(s.querySelectorAll("thead th.ww-tp-col--channel"));
      const head = heads[heads.length - 1];
      const total = Number(s.getAttribute("data-shown-row-count"));
      const tr = s.querySelector(`tbody tr.ww-tp-row[data-row="${total - 1}"]`);
      const box = s.querySelector(".ww-tp-table-scroll").getBoundingClientRect();
      const cells = Array.from(tr.children);
      return { name: head.getAttribute("data-channel-name"), right: head.getBoundingClientRect().right, boxRight: box.right, lastCell: cells[cells.length - 1].textContent };
    }, G.SECTION);
    expect(last.name).toBe(channels[channels.length - 1].name);
    expect(last.right, "the final column is inside the box").toBeLessThanOrEqual(last.boxRight + 1);
    expect(last.lastCell, "the final cell is the generator's value for the final row and column").toBe(String(value(channels[channels.length - 1], rows - 1)));
  });

  test("leaving the Table page at the end and coming back, and a viewport that changes while at the end", async ({ page }) => {
    const rows = 400001;
    await open(page, rows);
    await G.toEnd(page);
    const before = await expectFinalRow(page, rows, CH, "before leaving");
    await page.locator("#mainNavWaveformBtn").click();
    await page.waitForTimeout(300);
    await page.locator("#mainNavTablePageBtn").click();
    await expect(page.locator("#pageTable")).toBeVisible();
    await G.settle(page);
    await G.toEnd(page);
    const after = await expectFinalRow(page, rows, CH, "after returning");
    expect(after.view.scrollHeight, "the extent is the same after returning").toBe(before.view.scrollHeight);
    for (const height of [760, 905, 1013]) {
      await page.setViewportSize({ width: 1280, height });
      await G.settle(page);
      await G.toEnd(page);
      await expectFinalRow(page, rows, CH, `viewport height ${height}`);
    }
    // the same on a small and a large display
    for (const viewport of [{ width: 1024, height: 700 }, { width: 1900, height: 1000 }]) {
      await page.setViewportSize(viewport);
      await G.settle(page);
      await expectStableEnd(page, rows, CH, `viewport ${viewport.width}x${viewport.height}`);
    }
  });
});

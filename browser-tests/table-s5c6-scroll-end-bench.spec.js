// Table Page Redesign S5c-6 closure -- finding F-1 on the LARGER synthetic timelines of the S5c bench server (a synchronised table, wide, above the scaling threshold).
//
// Needs the S5c bench server (playwright.s5c.config.js, TABLE_S5C_FIXTURE=F2 with TABLE_S5C_CHANNELS=48 for a wide scaled synchronised table of about 0.46 million union rows,
// or F3 for 0.92 million rows; F4 and above are refused by the S5a-1 admission limits, so no synchronised table exists there) -- skipped in the ordinary run. The assertions are the geometry invariants of table-s5c6-scroll-geometry.spec.js, measured from the DOM:
// the final union row completely inside the visible region, a stable physical scroll height under repeated end gestures, the final column together with the final row,
// horizontal scrolling at the bottom, and the tail of the range without a gap. SYNTHETIC data only (DEC-222).
const { test, expect } = require("./support/test");
const X = require("./support/table_s5c_helpers");
const G = require("./support/table_scroll_geometry");
const { S } = X;

const SYNC = G.SYNC_SECTION;

test.describe(`S5c-6 F-1 on the bench fixture (${X.FIXTURE})`, () => {
  test.skip(!process.env.TABLE_S5C_FIXTURE || X.FIXTURE === "F0", "needs a larger bench fixture (playwright.s5c.config.js with TABLE_S5C_FIXTURE=F2 or F4)");
  test.setTimeout(20 * 60 * 1000);

  test("a synchronised table above the scaling threshold: the final union row, the final column and the end of the range", async ({ page }) => {
    const n = await X.openSeeded(page);
    await X.installRecorder(page);
    await X.showAll(page, n);
    await S.syncBtn(page).click();
    expect(await X.observeUntil(page, "usable", X.READY)).not.toBeNull();
    const start = await G.settle(page, { selector: SYNC });
    expect(start.settled, "the synchronised table settled").toBe(true);
    const rows = start.view.total;
    expect(rows * 22, `the union is above the scaling threshold (${rows} rows)`).toBeGreaterThan(8000000);
    expect(start.view.scaled).toBe(true);
    const shows = (f, view) => f.drawn && f.top >= f.visTop - G.TOL && f.bottom <= f.visBottom + G.TOL && f.hitTop && f.hitBottom;

    // the end of the range, reached and re-reached by every gesture: the extent never changes, the final row is completely visible
    await G.toEnd(page, SYNC);
    const first = await G.settle(page, { selector: SYNC });
    const extent = first.view.scrollHeight;
    const max = extent - first.view.clientHeight;
    const scroll = page.locator(SYNC + " .ww-tp-table-scroll").first();
    for (const gesture of ["assign", "assign", "wheel", "wheel", "end-key", "page-down"]) {
      if (gesture === "assign") await G.toEnd(page, SYNC);
      else if (gesture === "wheel") { await scroll.hover(); await page.mouse.wheel(0, 4000); }
      else { await scroll.focus(); await page.keyboard.press(gesture === "end-key" ? "End" : "PageDown"); }
      const s = await G.settle(page, { selector: SYNC });
      const later = await G.afterFrames(page, 30, SYNC);
      for (const v of [s.view, later]) {
        expect(v.scrollHeight, `the scroll height is unchanged after ${gesture}`).toBe(extent);
        expect(Math.abs(v.scrollTop - max), `the position is clamped at the end after ${gesture}`).toBeLessThanOrEqual(1);
      }
      const f = await G.finalRowReport(page, SYNC);
      expect(shows(f), `the final union row is completely visible after ${gesture}: ${JSON.stringify(f)}`).toBe(true);
      expect(f.total, "the final row is the last union row").toBe(rows);
    }

    // horizontal scrolling at the final row: the row stays completely visible, the final column reaches the box
    const width = first.view.scrollWidth - first.view.clientWidth;
    expect(width, "the table is wider than its box").toBeGreaterThan(0);
    for (let k = 0; k <= 16; k += 1) {
      await G.scrollTo(page, null, Math.round((width * (k % 2 ? 16 - k : k)) / 16), SYNC);
      const s = await G.settle(page, { selector: SYNC });
      expect(s.view.scrollHeight, `horizontal position ${k}: the extent is unchanged`).toBe(extent);
      const f = await G.finalRowReport(page, SYNC);
      expect(shows(f), `horizontal position ${k}: the final union row stays completely visible: ${JSON.stringify(f)}`).toBe(true);
    }
    await G.scrollTo(page, null, 1e9, SYNC);
    await G.settle(page, { selector: SYNC });
    const edge = await page.evaluate((selector) => {
      const s = document.querySelector(selector);
      const heads = Array.from(s.querySelectorAll("thead th.ww-tp-col--channel"));
      const box = s.querySelector(".ww-tp-table-scroll").getBoundingClientRect();
      const last = heads[heads.length - 1];
      return { right: last.getBoundingClientRect().right, boxRight: box.right, columns: Number(s.getAttribute("data-column-count")) };
    }, SYNC);
    expect(edge.right, "the final column is inside the box").toBeLessThanOrEqual(edge.boxRight + 1);

    // the tail of the range, every 3 px: nothing moves backwards, nothing is skipped, the extent is the extent
    await G.scrollTo(page, max - 700, 0, SYNC);
    let previous = -1;
    const seen = new Set();
    for (let s = max - 700; s <= max; s += 3) {
      await G.scrollTo(page, s, null, SYNC);
      const r = await G.settle(page, { selector: SYNC });
      expect(r.settled, `tail ${s - max}: settled`).toBe(true);
      expect(r.view.scrollHeight, `tail ${s - max}: the extent is unchanged`).toBe(extent);
      expect(r.first, `tail ${s - max}: the first visible row never moves backwards`).toBeGreaterThanOrEqual(previous);
      previous = r.first;
      r.rows.forEach((row) => seen.add(row.i));
    }
    const lowest = Math.min(...seen);
    const missing = [];
    for (let i = lowest; i <= rows - 1; i += 1) if (!seen.has(i)) missing.push(i);
    expect(missing.slice(0, 10), `every union row from ${lowest} to the last one was visible at some position (${missing.length} missing)`).toEqual([]);
  });
});

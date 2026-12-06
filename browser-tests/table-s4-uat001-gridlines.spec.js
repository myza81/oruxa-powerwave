// Table Page Redesign, S3 UAT refinement UAT-001 -- vertical gridlines on every data column of the Table grid, the last column included.
//
// Owner requirement: vertical borders between all data columns and on the right of the last data column; the Timestamp column boundary kept;
// header and body borders aligned; horizontal row borders kept; the same subtle token and ~1 px width; light and dark themes; no doubled
// line; column widths, row heights and padding unchanged; sticky header, frozen Timestamp column, horizontal / vertical / scaled scrolling and
// virtualised rendering preserved; no gridline across unused workspace beyond the final column. CSS only: no data or engineering change.
//
// FIXTURES are synthetic (DEC-222). The scaled-scroll case answers the table-window endpoint with a deterministic stub (the same technique as
// table-s3-lifecycle.spec.js) because a real 5-million-row recording is not needed to test geometry.
// Evidence screenshots (synthetic only) are written when TABLE_S4_EVIDENCE_DIR is set.
const fs = require("fs");
const path = require("path");
const { test, expect } = require("./support/test");
const H = require("./support/table_s4_helpers");

const EVIDENCE_DIR = process.env.TABLE_S4_EVIDENCE_DIR || "";
const STEP_NS = 200000;

async function shot(locator, name) {
  if (!EVIDENCE_DIR) return;
  fs.mkdirSync(EVIDENCE_DIR, { recursive: true });
  await locator.screenshot({ path: path.join(EVIDENCE_DIR, name) });
}

const setTheme = (page, theme) => page.evaluate((t) => document.documentElement.setAttribute("data-theme", t), theme);

// Everything the requirement is about, measured on the rendered grid of the first table.
const measure = (page) => H.section(page).evaluate((el) => {
  const probe = document.createElement("div");
  probe.style.borderRight = "1px solid var(--panel-border)";
  el.appendChild(probe);
  const token = getComputedStyle(probe).borderRightColor;
  probe.remove();
  const head = Array.from(el.querySelectorAll("thead th"));
  const rows = Array.from(el.querySelectorAll("tbody tr.ww-tp-row")).filter((tr) => !tr.querySelector(".ww-tp-cell--loading"));
  const side = (cell) => {
    const css = getComputedStyle(cell);
    return { right: css.borderRightWidth + " " + css.borderRightStyle, rightColor: css.borderRightColor, left: css.borderLeftWidth, bottom: css.borderBottomWidth, top: css.borderTopWidth };
  };
  const table = el.querySelector("table");
  return {
    token,
    head: head.map((th) => ({ width: th.offsetWidth })),
    headBorders: head.map(side),
    rows: rows.slice(0, 12).map((tr) => ({
      cells: Array.from(tr.children).map((td) => ({ ...side(td), width: td.offsetWidth, height: td.offsetHeight, rightEdge: td.getBoundingClientRect().right })),
    })),
    headEdges: head.map((th) => th.getBoundingClientRect().right),
    tableRight: table.getBoundingClientRect().right,
    scrollRight: el.querySelector(".ww-tp-table-scroll").getBoundingClientRect().right,
    rowCount: rows.length,
  };
});

test.describe("UAT-001 vertical gridlines", () => {
  for (const theme of ["light", "dark"]) {
    test(`every data column, the last included, has a 1 px right border in the shared token (${theme})`, async ({ page }) => {
      await H.openTable(page);
      await H.activate(page, ["V1", "V2", "I1"]);
      await H.waitLoaded(page);
      await setTheme(page, theme);
      const m = await measure(page);
      expect(m.rowCount).toBeGreaterThan(5);
      // header: Timestamp + 3 channels, each 1 px solid in the token colour
      expect(m.headBorders).toHaveLength(4);
      for (const border of m.headBorders) { expect(border.right).toBe("1px solid"); expect(border.rightColor).toBe(m.token); expect(border.left).toBe("0px"); }
      // body: the same on EVERY cell of every rendered row, including the final column
      for (const row of m.rows) {
        expect(row.cells).toHaveLength(4);
        for (const cell of row.cells) {
          expect(cell.right).toBe("1px solid");
          expect(cell.rightColor).toBe(m.token);
          expect(cell.left).toBe("0px");        // never a second, doubled line
          expect(cell.top).toBe("0px");
          expect(cell.bottom).toBe("1px");      // the existing horizontal row border is kept
        }
      }
      await shot(H.section(page), `uat001-gridlines-${theme}.png`);
    });
  }

  test("the two themes use different token values, so the line follows the theme", async ({ page }) => {
    await H.openTable(page);
    await H.activate(page, ["V1"]);
    await H.waitLoaded(page);
    await setTheme(page, "light");
    const light = (await measure(page)).rows[0].cells[1].rightColor;
    await setTheme(page, "dark");
    const dark = (await measure(page)).rows[0].cells[1].rightColor;
    expect(light).not.toBe(dark);
  });

  test("header and body borders sit on the same x position, column by column", async ({ page }) => {
    await H.openTable(page);
    await H.activate(page, ["V1", "V2", "I1", "DIG00"]);
    await H.waitLoaded(page);
    const m = await measure(page);
    for (const row of m.rows) row.cells.forEach((cell, i) => expect(Math.abs(cell.rightEdge - m.headEdges[i])).toBeLessThanOrEqual(0.5));
  });

  test("column widths, row heights and the Timestamp boundary are unchanged", async ({ page }) => {
    await H.openTable(page);
    await H.activate(page, ["V1", "V2"]);
    await H.waitLoaded(page);
    const m = await measure(page);
    for (const row of m.rows) {
      expect(row.cells[1].width).toBe(152);         // WW_TP_GRID_CHANNEL_COLUMN_PX, set by the colgroup
      expect(row.cells[2].width).toBe(152);
      for (const cell of row.cells) expect(cell.height).toBe(22);   // WW_TP_GRID_ROW_HEIGHT
      expect(row.cells[0].width).toBe(m.head[0].width);              // the frozen column is as wide as its header
    }
    // the Timestamp column keeps its own boundary line (now drawn by the shared td rule): 1 px, same token
    expect(m.rows[0].cells[0].right).toBe("1px solid");
  });

  test("no line extends across the unused workspace beyond the final column", async ({ page }) => {
    await H.openTable(page);
    await H.activate(page, ["V1"]);
    await H.waitLoaded(page);
    const m = await measure(page);
    expect(m.tableRight).toBeLessThan(m.scrollRight - 40);            // the table ends well inside its container
    for (const row of m.rows) expect(Math.abs(row.cells[1].rightEdge - m.tableRight)).toBeLessThanOrEqual(0.5);   // the last cell's right border IS the table edge
  });

  test("sticky header, frozen Timestamp column and both scrolls keep the lines", async ({ page }) => {
    await H.openTable(page, [H.SHORT], { width: 1000, height: 700 });
    await H.activate(page, ["V1", "V2", "I1", "DIG00"]);
    await H.waitLoaded(page);
    const scroll = H.scrollOf(page);
    await scroll.evaluate((el) => { el.scrollLeft = 140; el.scrollTop = 22 * 300; });
    await expect.poll(() => scroll.evaluate((el) => el.scrollLeft)).toBeGreaterThan(100);
    await H.waitLoaded(page);
    const geometry = await H.section(page).evaluate((el) => {
      const box = el.querySelector(".ww-tp-table-scroll").getBoundingClientRect();
      const th = el.querySelector("thead th.ww-tp-col--time");
      const tdTime = el.querySelector("tbody tr.ww-tp-row td.ww-tp-cell--time");
      const lastTh = el.querySelector("thead th:last-child");
      const cs = (n) => getComputedStyle(n);
      return {
        thLeft: th.getBoundingClientRect().left - box.left, thTop: th.getBoundingClientRect().top - box.top,
        tdLeft: tdTime.getBoundingClientRect().left - box.left,
        thZ: Number(cs(th).zIndex), tdZ: Number(cs(tdTime).zIndex),
        tdRight: cs(tdTime).borderRightWidth, lastRight: cs(lastTh).borderRightWidth,
        lastCell: cs(el.querySelector("tbody tr.ww-tp-row td:last-child")).borderRightWidth,
      };
    });
    expect(Math.abs(geometry.thLeft - 1)).toBeLessThanOrEqual(1.5);      // frozen at the left edge (inside the 1 px table border)
    expect(Math.abs(geometry.tdLeft - 1)).toBeLessThanOrEqual(1.5);
    expect(Math.abs(geometry.thTop)).toBeLessThanOrEqual(1.5);           // sticky at the top
    expect(geometry.thZ).toBeGreaterThan(geometry.tdZ);                  // the corner stays above both
    expect(geometry.tdRight).toBe("1px");
    expect(geometry.lastRight).toBe("1px");
    expect(geometry.lastCell).toBe("1px");
    // the DOM stays virtualised: a bounded number of rendered rows for a 10,001-row recording
    expect(await H.section(page).locator("tbody tr.ww-tp-row").count()).toBeLessThan(80);
    await shot(H.section(page), "uat001-sticky-frozen.png");
  });

  test("scaled scrolling (a recording past the scroll-height cap) keeps the lines on rows far from the top", async ({ page }) => {
    await page.route("**/table-window", async (route) => {
      const body = route.request().postDataJSON();
      const total = 5000000;
      const count = Math.max(0, Math.min(body.limit, total - body.offset));
      const rows = Array.from({ length: count }, (_, i) => body.offset + i);
      await route.fulfill({
        status: 200, contentType: "application/json",
        body: JSON.stringify({
          source_id: "stub", offset: body.offset, limit: body.limit, returned_row_count: count, total_row_count: total,
          time: { kind: "absolute", time_basis: "verified_utc", time_reference_revision: 0, elapsed_reason: null, origin_epoch_s: 1772791500, origin_frac_ns: 123456000,
            origin_time_of_day_ns: null, total_row_count: total, elapsed_ns_min: 0, elapsed_ns_max: (total - 1) * STEP_NS, monotonic: true, has_duplicate_timestamps: false,
            min_step_ns: STEP_NS, fraction_digits_exact: 6 },
          elapsed_ns: body.include_timestamps ? rows.map((r) => r * STEP_NS) : null,
          columns: body.channels.map((c) => ({ kind: c.kind, name: c.name, unit: null, values: rows.map((r) => r * 0.5), exceptions: [] })),
        }),
      });
    });
    await H.openTable(page);
    await H.activate(page, ["V1", "V2"]);
    await H.waitLoaded(page);
    await H.scrollOf(page).evaluate((el) => { el.scrollTop = Math.floor((el.scrollHeight - el.clientHeight) / 2); });
    await expect.poll(async () => (await measure(page)).rowCount).toBeGreaterThan(5);   // rows far from the top have arrived
    const state = await H.section(page).evaluate((el) => wwTpGridState(el.dataset.tableId));
    expect(state.scaled).toBe(true);
    const m = await measure(page);
    for (const row of m.rows) for (const cell of row.cells) { expect(cell.right).toBe("1px solid"); expect(cell.height).toBe(22); }
  });

  test("the rule is the shared token only: no hard-coded colour", async ({ page }) => {
    await H.openTable(page);
    const rule = await page.evaluate(async () => {
      const text = await (await fetch("table-page.css")).text();
      const start = text.indexOf(".ww-tp-grid td {");
      return text.slice(start, text.indexOf("}", start));
    });
    expect(rule).toMatch(/border-right:\s*1px solid var\(--panel-border\)/);
    expect(rule).not.toMatch(/#[0-9a-fA-F]{3,8}|rgb\(/);
  });
});

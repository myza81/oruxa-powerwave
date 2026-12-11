// Table Page Redesign, Slice S4 -- the revised toolbar architecture (DEC-221 Amendment 5): every displayed table owns its own controls; the
// workspace keeps only Synchronise.
//
// What is under test (owner direction, sections 4, 5, 20, 22 and 24A):
//   * only Synchronise at workspace level (disabled until S5); none of the superseded global controls (From / To / Apply / Reset / Go to Time /
//     Export) remains, and an empty workspace shows no table toolbar at all;
//   * every displayed table has its own toolbar -- From, To, Apply, Reset, Go to Time and Export -- directly under its identification header,
//     outside the virtualised sample region; Export (S6, table-export.js) is enabled once the table's samples have loaded;
//   * the toolbar is stationary while the table's own sample grid scrolls, and moves together with its table when the outer workspace scrolls;
//   * a single row of controls at a wide desktop width with From / To / Apply / Reset on the left and Go to Time / Export on the right; a
//     responsive arrangement at narrow widths with nothing clipped and no workspace-level horizontal scroll;
//   * no duplicate DOM id and no duplicate handler however many tables there are; controls are scoped to their own table;
//   * the adaptive layout (one / two / three tables, the 240 px minimum) still holds with the toolbar inside each table's allocation.
// FIXTURES are synthetic (DEC-222). Evidence screenshots (synthetic only) are written when TABLE_S4_EVIDENCE_DIR is set.
const fs = require("fs");
const path = require("path");
const { test, expect } = require("./support/test");
const H = require("./support/table_s4_helpers");

const EVIDENCE_DIR = process.env.TABLE_S4_EVIDENCE_DIR || "";
async function shot(target, name) {
  if (!EVIDENCE_DIR) return;
  fs.mkdirSync(EVIDENCE_DIR, { recursive: true });
  await target.screenshot({ path: path.join(EVIDENCE_DIR, name) });
}

const ROLES = ["from", "to", "apply", "reset", "goto", "export"];
const control = (page, index, role) => {
  const selector = { from: '[data-role="from"]', to: '[data-role="to"]', apply: '[data-action="apply"]', reset: '[data-action="reset"]', goto: '[data-action="goto"]', export: '[data-action="export"]' }[role];
  return H.section(page, index).locator(".ww-tp-table-toolbar " + selector);
};
const box = async (locator) => locator.boundingBox();

test.describe("workspace level", () => {
  test("an empty workspace shows only Synchronise, disabled, and no table toolbar", async ({ page }) => {
    await H.openTable(page);
    const toolbar = page.locator("#wwTpToolbar");
    await expect(toolbar.locator("button, input")).toHaveCount(1);
    await expect(toolbar.locator("#wwTpSynchroniseBtn")).toBeDisabled();
    await expect(page.locator(".ww-tp-table-toolbar")).toHaveCount(0);
    for (const id of ["wwTpFromInput", "wwTpToInput", "wwTpApplyRangeBtn", "wwTpResetRangeBtn", "wwTpGoToTimeBtn", "wwTpExportBtn"]) {
      await expect(page.locator("#" + id)).toHaveCount(0);   // none of the superseded global controls
    }
    await shot(page.locator("#wwTpMain"), "toolbar-empty-workspace.png");
  });

  test("Synchronise stays where it was and stays disabled with tables present; no Waveform / Table toggle exists", async ({ page }) => {
    await H.openTable(page);
    await H.activate(page, ["V1"]);
    await H.waitLoaded(page);
    await expect(page.locator("#wwTpToolbar #wwTpSynchroniseBtn")).toBeDisabled();
    const synchronise = await box(page.locator("#wwTpSynchroniseBtn"));
    const workspace = await box(page.locator("#wwTpWorkspace"));
    expect(synchronise.y + synchronise.height).toBeLessThanOrEqual(workspace.y + 1);   // in the workspace-level region, above the scrolling tables
    await expect(page.locator("#pageTable [id*='Toggle'], #pageTable [data-role='view-toggle']")).toHaveCount(0);
  });
});

test.describe("per-table toolbar", () => {
  test("every table has the six controls, Export is enabled once the samples have loaded, and the toolbar sits under the identification header", async ({ page }) => {
    await H.openTable(page, [H.SHORT, H.OTHER]);
    await H.activate(page, ["V1"], 0);
    await H.activate(page, ["V1"], 1);
    await H.waitLoaded(page, 0);
    await H.waitLoaded(page, 1);
    await expect(page.locator(".ww-tp-table-toolbar")).toHaveCount(2);
    for (const index of [0, 1]) {
      for (const role of ROLES) await expect(control(page, index, role)).toHaveCount(1);
      await expect(control(page, index, "export")).toBeEnabled();                 // S6: the per-table export is available (it was disabled until S6)
      await expect(control(page, index, "export")).toBeVisible();
      await expect(control(page, index, "from")).toBeEnabled();
      await expect(control(page, index, "goto")).toBeEnabled();
      // DOM order: identification header, then the toolbar, outside the scrolling sample region
      const order = await H.section(page, index).evaluate((el) => Array.from(el.children).map((child) => child.className.split(" ")[0]));
      expect(order).toEqual(["ww-tp-table-head", "ww-tp-table-toolbar", "ww-tp-table-note", "ww-tp-table-scroll"]);
      expect(await H.section(page, index).locator(".ww-tp-table-scroll .ww-tp-table-toolbar").count()).toBe(0);
      expect(await H.section(page, index).locator("tbody .ww-tp-table-toolbar, tbody button, tbody input").count()).toBe(0);
    }
    await shot(page.locator("#wwTpWorkspace"), "toolbar-two-tables.png");
  });

  test("controls are scoped to their own table: no shared or duplicate ids, one handler per table", async ({ page }) => {
    await H.openTable(page, [H.SHORT, H.OTHER]);
    await H.activate(page, ["V1"], 0);
    await H.activate(page, ["V1"], 1);
    await H.waitLoaded(page, 0);
    const duplicates = await page.evaluate(() => {
      const seen = new Map();
      for (const el of document.querySelectorAll("#pageTable [id]")) seen.set(el.id, (seen.get(el.id) || 0) + 1);   // (other pages carry their own pre-existing repeated svg ids)
      return Array.from(seen).filter(([, n]) => n > 1).map(([id]) => id);
    });
    expect(duplicates).toEqual([]);
    expect(await page.locator(".ww-tp-table-toolbar [id]").count()).toBe(0);
    // each table's From is that table's own element, and each table has exactly one of every control
    for (const index of [0, 1]) for (const role of ROLES) expect(await control(page, index, role).count()).toBe(1);
    // handlers are created once with the table: adding and removing channels of the other table must not stack a handler (one Apply = one request)
    await H.activate(page, ["V2", "I1"], 1);
    await H.waitLoaded(page, 1);
    await page.evaluate(() => { window.__applyRequests = 0; const original = window.fetch; window.fetch = function (input) { const url = typeof input === "string" ? input : input.url; if (url.endsWith("/table-range")) window.__applyRequests += 1; return original.apply(this, arguments); }; });
    await control(page, 0, "apply").click();
    await expect.poll(() => page.evaluate(() => window.__applyRequests)).toBe(1);
  });

  test("the toolbar stays put while the table's own grid scrolls, and the outer workspace moves it with its table", async ({ page }) => {
    await H.openTable(page, [H.SHORT, H.OTHER, H.MIDNIGHT], { width: 1280, height: 720 });
    for (const index of [0, 1, 2]) await H.activate(page, ["V1"], index);
    await H.waitLoaded(page, 0);
    // internal scroll of table 0: its header and toolbar do not move
    const before = { head: await box(H.section(page, 0).locator(".ww-tp-table-head")), toolbar: await box(control(page, 0, "apply").locator("..")) };
    await H.scrollOf(page, 0).evaluate((el) => { el.scrollTop = 22 * 500; });
    await expect.poll(() => H.scrollOf(page, 0).evaluate((el) => el.scrollTop)).toBeGreaterThan(5000);
    const after = { head: await box(H.section(page, 0).locator(".ww-tp-table-head")), toolbar: await box(control(page, 0, "apply").locator("..")) };
    expect(after).toEqual(before);
    // outer scroll: table 2's toolbar moves up with its own table, the workspace-level toolbar does not
    const globalBefore = await box(page.locator("#wwTpToolbar"));
    const t2Before = await box(H.section(page, 2).locator(".ww-tp-table-toolbar"));
    await page.locator("#wwTpWorkspace").evaluate((el) => { el.scrollTop = el.scrollHeight; });
    const t2After = await box(H.section(page, 2).locator(".ww-tp-table-toolbar"));
    expect(t2After.y).toBeLessThan(t2Before.y - 50);
    expect(await box(page.locator("#wwTpToolbar"))).toEqual(globalBefore);
    await shot(page.locator("#wwTpWorkspace"), "toolbar-three-tables-scrolled.png");
  });

  test("at a wide desktop width the controls sit on one row: From / To / Apply / Reset left, Go to Time / Export right", async ({ page }) => {
    await H.openTable(page, [H.SHORT], { width: 1600, height: 900 });
    await H.activate(page, ["V1", "V2"]);
    await H.waitLoaded(page);
    const boxes = {};
    for (const role of ROLES) boxes[role] = await box(control(page, 0, role));
    const tops = ROLES.map((role) => boxes[role].y);
    expect(Math.max(...tops) - Math.min(...tops)).toBeLessThanOrEqual(6);                       // one row
    expect(boxes.from.x).toBeLessThan(boxes.to.x);
    expect(boxes.to.x).toBeLessThan(boxes.apply.x);
    expect(boxes.apply.x).toBeLessThan(boxes.reset.x);
    expect(boxes.reset.x + boxes.reset.width).toBeLessThan(boxes.goto.x);                         // left group, then the right group
    expect(boxes.goto.x).toBeLessThan(boxes.export.x);
    const tableBox = await box(H.section(page, 0));
    expect(boxes.export.x + boxes.export.width).toBeLessThanOrEqual(tableBox.x + tableBox.width);
    expect(boxes.from.x - tableBox.x).toBeLessThan(120);                                           // left-aligned
    expect(tableBox.x + tableBox.width - (boxes.export.x + boxes.export.width)).toBeLessThan(40);  // right-aligned
    await shot(H.section(page, 0), "toolbar-wide-single-row.png");
  });

  test("compact: the toolbar adds one slim row, and a table keeps a usable sample grid at the 240 px minimum", async ({ page }) => {
    await H.openTable(page, [H.SHORT, H.OTHER, H.MIDNIGHT], { width: 1280, height: 640 });
    for (const index of [0, 1, 2]) await H.activate(page, ["V1"], index);
    await H.waitLoaded(page, 0);
    const toolbar = await box(H.section(page, 0).locator(".ww-tp-table-toolbar"));
    expect(toolbar.height).toBeLessThanOrEqual(40);
    const tableBox = await box(H.section(page, 0));
    expect(tableBox.height).toBeGreaterThanOrEqual(240);                                          // the provisional minimum is kept, not silently replaced
    const grid = await box(H.scrollOf(page, 0));
    expect(grid.height).toBeGreaterThanOrEqual(100);                                              // at least ~4 data rows plus the header remain
    const rows = await H.section(page, 0).locator("tbody tr.ww-tp-row").count();
    expect(rows).toBeGreaterThan(0);
  });

  for (const width of [1100, 900, 700, 520]) {
    test(`responsive at ${width}px: nothing is clipped and the workspace does not scroll sideways`, async ({ page }) => {
      await H.openTable(page, [H.SHORT], { width, height: 800 });
      // below 900px an overlay drawer holds the channels (openTable opened it): activate, then close it
      await H.activate(page, ["V1", "V2", "I1"]);
      if (width <= 900) await page.evaluate(() => document.getElementById("pageTable").classList.remove("shell-sidebar-open"));
      await H.waitLoaded(page);
      const tableBox = await box(H.section(page, 0));
      for (const role of ROLES) {
        const b = await box(control(page, 0, role));
        expect(b.x).toBeGreaterThanOrEqual(tableBox.x - 0.5);
        expect(b.x + b.width).toBeLessThanOrEqual(tableBox.x + tableBox.width + 0.5);
        expect(b.width).toBeGreaterThan(20);
      }
      const overflow = await page.locator("#wwTpWorkspace").evaluate((el) => ({ scrollWidth: el.scrollWidth, clientWidth: el.clientWidth }));
      expect(overflow.scrollWidth).toBeLessThanOrEqual(overflow.clientWidth);
      if (width === 520 || width === 1100) await shot(H.section(page, 0), `toolbar-responsive-${width}.png`);
    });
  }

  for (const theme of ["light", "dark"]) {
    test(`the toolbar follows the ${theme} theme tokens, including an applied range and an available Export`, async ({ page }) => {
      await H.openTable(page, [H.SHORT], { width: 1280, height: 700 });
      await H.activate(page, ["V1", "I1"]);
      await H.waitLoaded(page);
      await page.evaluate((t) => document.documentElement.setAttribute("data-theme", t), theme);
      await control(page, 0, "from").fill("2026-03-06 10:05:00.124456");
      await control(page, 0, "to").fill("2026-03-06 10:05:00.130456");
      await control(page, 0, "apply").click();
      await expect(H.section(page, 0)).toHaveAttribute("data-time-filter", "applied");
      const colours = await H.section(page, 0).evaluate((el) => {
        const css = (node, prop) => getComputedStyle(node)[prop];
        const input = el.querySelector('[data-role="from"]');
        const exportButton = el.querySelector('[data-action="export"]');
        return { inputBorder: css(input, "borderTopColor"), inputText: css(input, "color"), inputBackground: css(input, "backgroundColor"), exportOpacity: css(exportButton, "opacity"), page: css(document.body, "backgroundColor") };
      });
      expect(Number(colours.exportOpacity)).toBeGreaterThan(0.9);              // an available Export reads as active in both themes
      expect(colours.inputText).not.toBe(colours.inputBackground);             // legible
      await shot(H.section(page, 0), `toolbar-applied-${theme}.png`);
    });
  }

  test("deactivating the final channel removes the table and its toolbar; reactivating gives a fresh one", async ({ page }) => {
    await H.openTable(page);
    await H.activate(page, ["V1"]);
    await H.waitLoaded(page);
    await expect(page.locator(".ww-tp-table-toolbar")).toHaveCount(1);
    await H.tableRow(page, "V1").click();
    await expect(page.locator(".ww-tp-table-toolbar")).toHaveCount(0);
    await expect(page.locator("#wwTpToolbar button")).toHaveCount(1);
    await H.activate(page, ["V1"]);
    await expect(page.locator(".ww-tp-table-toolbar")).toHaveCount(1);
  });
});

test.describe("adaptive layout with the toolbar", () => {
  test("one table fills the workspace, two share it equally, three scroll the outer workspace", async ({ page }) => {
    await H.openTable(page, [H.SHORT, H.OTHER, H.MIDNIGHT], { width: 1280, height: 900 });
    await H.activate(page, ["V1"], 0);
    await H.waitLoaded(page, 0);
    const workspace = await box(page.locator("#wwTpWorkspace"));
    const one = await box(H.section(page, 0));
    expect(Math.abs(one.height - (workspace.height - 16))).toBeLessThanOrEqual(2);              // 100 % of the available height (8 px padding each side)
    await H.activate(page, ["V1"], 1);
    await expect(page.locator("#wwTpWorkspace > section.ww-tp-table")).toHaveCount(2);
    const [a, b] = [await box(H.section(page, 0)), await box(H.section(page, 1))];
    expect(Math.abs(a.height - b.height)).toBeLessThanOrEqual(1);
    expect(Math.abs(a.height + b.height + 8 - (workspace.height - 16))).toBeLessThanOrEqual(2);
    await H.activate(page, ["V1"], 2);
    await expect(page.locator("#wwTpWorkspace > section.ww-tp-table")).toHaveCount(3);
    const scroll = await page.locator("#wwTpWorkspace").evaluate((el) => ({ scrollHeight: el.scrollHeight, clientHeight: el.clientHeight }));
    expect(scroll.scrollHeight).toBeGreaterThan(scroll.clientHeight);                             // the OUTER workspace scrolls
    const third = await box(H.section(page, 2));
    expect(Math.abs(third.height - a.height)).toBeLessThanOrEqual(1);                              // about half the workspace each, unchanged by the toolbar
  });
});

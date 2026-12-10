// S5c-2 diagnosis (capture only): where does the render time go while a wide synchronised table is scrolled? Wraps the grid's row synchroniser in the page and counts, per
// scroll burst, the renders, the rows rebuilt (innerHTML writes), the cells they contain and the milliseconds spent in the row synchroniser, next to the long tasks the
// browser reported. No behaviour is changed: the wrappers call the original functions. Raw output goes to JSONL outside the repository.
const { test, expect } = require("./support/test");
const X = require("./support/table_s5c_helpers");
const { S } = X;

test.describe(`S5c-2 render profile (${X.FIXTURE})`, () => {
  test.skip(!process.env.TABLE_S5C_FIXTURE, "needs the S5c bench server (playwright.s5c.config.js)");

  test("scroll render cost of the synchronised table", async ({ page }) => {
    const n = await X.openSeeded(page);
    await X.installRecorder(page);
    await X.showAll(page, n);
    await S.syncBtn(page).click();
    await X.observeUntil(page, "usable", X.READY);
    await page.evaluate(() => {
      const prof = window.__prof = { renders: 0, syncMs: 0, syncMax: 0, rowsRebuilt: 0, cellsBuilt: 0, versions: 0, requests: 0 };
      const original = wwTpGridSyncRows;
      wwTpGridSyncRows = function (...args) { const t = performance.now(); const r = original.apply(this, args); const d = performance.now() - t; prof.renders += 1; prof.syncMs += d; prof.syncMax = Math.max(prof.syncMax, d); return r; };
      const descriptor = Object.getOwnPropertyDescriptor(Element.prototype, "innerHTML");
      Object.defineProperty(HTMLTableRowElement.prototype, "innerHTML", {
        configurable: true, get() { return descriptor.get.call(this); },
        set(value) { prof.rowsRebuilt += 1; prof.cellsBuilt += (String(value).match(/<td/g) || []).length; descriptor.set.call(this, value); },
      });
    });
    const section = S.syncTable(page);
    const client = await page.context().newCDPSession(page);                       // Chromium: where the main-thread time goes (script / style / layout / paint)
    await client.send("Performance.enable");
    const metrics = async () => Object.fromEntries((await client.send("Performance.getMetrics")).metrics.map((m) => [m.name, m.value]));
    await section.locator(".ww-tp-table-scroll").hover();
    const m0 = await metrics();
    await page.evaluate(() => { const t = window.__s5c; t.frames.length = 0; t.long.length = 0; t.recording = true; });
    const rows0 = await page.evaluate(() => ({ ...window.__prof }));
    const step = Number(process.env.TABLE_S5C_WHEEL || 0);                            // 0: the stress pattern (alternating 900 / 300 px); otherwise a constant ordinary notch
    for (let i = 0; i < 120; i += 1) { await page.mouse.wheel(0, step || (i % 2 === 0 ? 900 : 300)); await page.waitForTimeout(16); }
    await page.waitForTimeout(500);
    const m1 = await metrics();
    const result = await page.evaluate(() => { const t = window.__s5c; t.recording = false; return { prof: { ...window.__prof }, frames: t.frames.slice(), long: t.long.slice(), ack: 0 }; });
    X.emit("profile.jsonl", { benchmark: "scroll_render_profile", wheel_px: process.env.TABLE_S5C_WHEEL || "900/300", cdp_seconds: { script: m1.ScriptDuration - m0.ScriptDuration, layout: m1.LayoutDuration - m0.LayoutDuration, style: m1.RecalcStyleDuration - m0.RecalcStyleDuration, task: m1.TaskDuration - m0.TaskDuration, layouts: m1.LayoutCount - m0.LayoutCount, style_recalcs: m1.RecalcStyleCount - m0.RecalcStyleCount }, wheel_events: 120, renders: result.prof.renders - rows0.renders, sync_rows_ms_total: result.prof.syncMs - rows0.syncMs, sync_rows_ms_max: result.prof.syncMax,
      rows_rebuilt: result.prof.rowsRebuilt - rows0.rowsRebuilt, cells_built: result.prof.cellsBuilt - rows0.cellsBuilt, long_tasks: result.long.length, long_task_total_ms: result.long.reduce((a, b) => a + b, 0),
      frame_interval_ms: X.summarise(result.frames), columns: Number(await section.getAttribute("data-column-count")), rendered_header_cells: await section.locator("thead th[data-column-key]").count(), rows_in_dom: await page.evaluate(() => document.querySelectorAll("#wwTpWorkspace tbody tr.ww-tp-row").length) });
    expect(result.prof.renders).toBeGreaterThan(0);
  });
});

// S5c-3 (continued) -- session-level lifecycle of the synchronised Table on the bench server's seeded workspace (F0): a page reload with the mode ON, two tabs of one
// workspace (separate page sessions, one backend), and the coalescing-interval behaviour of selection bursts. Capture-oriented (JSONL outside the repository); the
// interval comparison is run by loading frontend copies that differ only in WW_TP_SYNC_COALESCE_MS (the production value is not changed).
const { test, expect } = require("./support/test");
const X = require("./support/table_s5c_helpers");
const { S } = X;

test.describe(`S5c-3 session lifecycle (${X.FIXTURE})`, () => {
  test.skip(!process.env.TABLE_S5C_FIXTURE || X.FIXTURE !== "F0", "needs the F0 bench fixture (playwright.s5c.config.js)");
  test.setTimeout(20 * 60 * 1000);

  test("reload with the mode ON: the mode and the presentation are page-local (not persisted); two tabs are independent page sessions", async ({ page, context }) => {
    const n = await X.openSeeded(page);
    await X.installRecorder(page);
    await X.showAll(page, n);
    await S.syncBtn(page).click();
    await X.observeUntil(page, "usable", X.READY, 60000);
    expect(await page.evaluate(() => wwTpSyncSnapshot().mode)).toBe(true);
    // second tab, same workspace: its own page session
    const tab2 = await context.newPage();
    const traffic2 = X.trackTraffic(tab2);
    const n2 = await X.openSeeded(tab2);
    await X.installRecorder(tab2);
    await X.showAll(tab2, n2);
    await tab2.locator("#wwTpSynchroniseBtn").click();
    await X.observeUntil(tab2, "usable", X.READY, 60000);
    const builtInSecondTab = traffic2.eligibility.map((e) => e.cache);
    // the first tab is unaffected by the second, and vice versa
    const rows1 = await S.syncTable(page).getAttribute("data-row-count");
    await tab2.locator("#wwTpSynchroniseBtn").click();                                   // Unsynchronise in tab 2
    await expect(tab2.locator("#wwTpWorkspace > section.ww-tp-table[data-sync-group]")).toHaveCount(0);
    expect(await page.evaluate(() => wwTpSyncSnapshot().mode), "tab 1 keeps its mode").toBe(true);
    expect(await S.syncTable(page).getAttribute("data-state")).toBe("ready");
    await tab2.close();
    // reload tab 1: the mode is page-local by design
    await page.reload();
    await page.locator("#mainNavTablePageBtn").click();
    const after = await page.evaluate(() => ({ mode: wwTpSyncSnapshot().mode, controllers: wwTpSyncSnapshot().controllers.length, sections: document.querySelectorAll("#wwTpWorkspace > section.ww-tp-table").length }));
    X.emit("lifecycle.jsonl", { benchmark: "session_reload_two_tabs", second_tab_index_states: builtInSecondTab, tab1_rows: rows1, tab1_mode_after_second_tab_unsync: true, after_reload: after,
      note: "the mode and the Table selection are page-local and not persisted by design (S5b closure B-C5); a reload starts OFF with no selection" });
    expect(after.mode).toBe(false);
    expect(after.controllers).toBe(0);
  });

  test("selection bursts at several spacings: requests dispatched and time to the final table (the interval is whatever the loaded frontend carries)", async ({ page }) => {
    const interval = Number(process.env.TABLE_S5C_COALESCE_MS || 120);
    const rows = [];
    const n = await X.openSeeded(page);
    await X.installRecorder(page);
    await X.showAll(page, n);
    await S.syncBtn(page).click();
    await X.observeUntil(page, "usable", X.READY, 60000);
    const recs = page.locator("#wwTpChannelGroups details.source-recording");
    for (const spacing of [0, 60, 120, 240]) {
      const dispatched = [], settle = [];
      for (let burst = 0; burst < 10; burst += 1) {
        const traffic = X.trackTraffic(page);
        const t0 = await page.evaluate(() => performance.now());
        for (let k = 0; k < 4; k += 1) {                                                       // 4 toggles of one recording's only channel: off, on, off, on (net: unchanged)
          await recs.nth(5).locator("tr.channel-row--toggle").first().click();
          if (spacing) await page.waitForTimeout(spacing);
        }
        const done = await X.observeUntil(page, "settled", X.READY, 60000);
        await page.waitForTimeout(400);
        dispatched.push(traffic.eligibility.length);
        settle.push(done - t0);
      }
      rows.push({ spacing_ms: spacing, dispatched: X.summarise(dispatched), settle_ms: X.summarise(settle) });
    }
    X.emit("lifecycle.jsonl", { benchmark: "coalescing_bursts", coalesce_ms: interval, bursts_per_spacing: 10, results: rows, note: "alternative intervals are benchmarked on frontend copies; the production 120 ms is unchanged" });
  });
});

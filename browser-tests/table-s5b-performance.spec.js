// Table Page Redesign, Slice S5b -- local performance and resource measurements of the synchronised Table (owner brief section 17).
//
// SYNTHETIC workload (DEC-222): seven overlapping recordings of ONE Time Group at seven sampling rates (5 kHz .. 1 kHz, 10 s each: 190,007 native rows),
// uploaded through the real upload path, synchronised against the REAL local S5a-1 backend. The figures are LOCAL measurements -- local backend, local
// Chromium, no network, no production host -- printed as `S5B-PERF {...}` lines and recorded in docs/project-memory/evidence/. The assertions are only
// generous sanity bounds (the numbers are the evidence; S5c owns deeper hardening); what is asserted exactly is COUNTS: requests, constructions' effects,
// retained stores, obsolete work.
const { test, expect } = require("./support/test");
const S = require("./support/table_s5b_helpers");
const { H } = S;

const RATES = [5000, 4000, 3000, 2500, 2000, 1500, 1000];
const RECORDINGS = RATES.map((rateHz, i) => ({
  station: `STN_P${i}`, date: S.DATE, clock: `10:05:00.${String(i * 100).padStart(3, "0")}000`, file: `perf_${i}`, rateHz, durationS: 10,
}));
const report = (name, value) => console.log("S5B-PERF " + JSON.stringify({ name, ...value }));
const median = (xs) => xs.slice().sort((a, b) => a - b)[Math.floor(xs.length / 2)];

test.describe("S5b local performance and resource behaviour", () => {
  test.setTimeout(420000);

  test("seven-recording group: selection feedback, Synchronise to first usable table, request counts, cycles, scrolling and cleanup", async ({ page, browserName }) => {
    const seen = { eligibility: [], window: [], range: [], nearest: [] };
    const builds = [];
    page.on("request", (request) => {
      const m = /\/table-groups\/[^/]+\/(eligibility|window|range|nearest)$/.exec(new URL(request.url()).pathname);
      if (m && request.method() === "POST") seen[m[1]].push(Date.now());
    });
    page.on("response", async (response) => {
      if (/\/table-groups\/[^/]+\/eligibility$/.test(new URL(response.url()).pathname) && response.request().method() === "POST") {
        try { const body = await response.json(); if (body.diagnostics) builds.push({ cache: body.diagnostics.index_cache, buildMs: body.diagnostics.build_ms, rows: body.timeline && body.timeline.row_count }); } catch (error) { /* not json */ }
      }
    });

    await H.openTable(page, RECORDINGS);
    // ---- M1: selection feedback is immediate (the click handler updates the sidebar synchronously, before any request)
    const feedback = [];
    for (let i = 0; i < 7; i += 1) {
      const row = H.tableRow(page, "V1", i);
      await row.scrollIntoViewIfNeeded();
      feedback.push(await row.evaluate((el) => { const t0 = performance.now(); el.click(); return { pressed: el.getAttribute("aria-pressed"), ms: performance.now() - t0 }; }));
    }
    for (const f of feedback) expect(f.pressed).toBe("true");
    report("selection_feedback_ms", { median: median(feedback.map((f) => f.ms)), max: Math.max(...feedback.map((f) => f.ms)) });
    await expect(S.visible(page)).toHaveCount(7);
    expect(seen.eligibility.length + seen.window.length).toBe(0);                          // OFF: not one synchronised request for seven selections

    // ---- M2: explicit Synchronise -> first usable synchronised table
    const t0 = Date.now();
    await S.syncBtn(page).click();
    await S.waitSynchronised(page, 1);
    await expect(S.syncTable(page)).toHaveAttribute("data-state", "ready", { timeout: 60000 });
    const firstUsable = Date.now() - t0;
    const unionRows = Number(await S.syncTable(page).getAttribute("data-row-count"));
    report("synchronise_to_first_usable_table_ms", { ms: firstUsable, unionRows, nativeRows: RATES.reduce((s, r) => s + r * 10 + 1, 0), builds: builds.slice(), eligibility: seen.eligibility.length, windowRequests: seen.window.length });
    expect(unionRows).toBeGreaterThan(0);
    expect(seen.eligibility.length).toBe(1);

    // ---- M3: rapid participant changes while ON: toggle every recording off and on within the coalescing interval -> one preparation
    const eligibilityBefore = seen.eligibility.length;
    await page.evaluate(() => {
      const ids = Array.from(document.querySelectorAll("#wwTpChannelGroups details.source-recording"), (d) => d.querySelector("tr.channel-row--toggle").dataset.sourceId);
      for (const id of ids.slice(2)) WW_TPSEL_ADAPTER.setActive([{ kind: "analog", sourceId: id, channelName: "V1", active: false }]);
      for (const id of ids.slice(2)) WW_TPSEL_ADAPTER.setActive([{ kind: "analog", sourceId: id, channelName: "V1", active: true }]);
    });
    await page.waitForTimeout(600);
    await expect(S.syncTable(page)).toHaveAttribute("data-state", "ready", { timeout: 60000 });
    report("rapid_participant_changes", { selectionEvents: 10, preparations: seen.eligibility.length - eligibilityBefore });
    expect(seen.eligibility.length - eligibilityBefore).toBeLessThanOrEqual(1);

    // ---- M4: Show all / Hide all of one recording's channel group is ONE logical transaction
    const before4 = seen.eligibility.length;
    await page.evaluate(() => {
      const id = document.querySelector("#wwTpChannelGroups details.source-recording tr.channel-row--toggle").dataset.sourceId;
      WW_TPSEL_ADAPTER.setActive(["V1", "I1"].map((name) => ({ kind: "analog", sourceId: id, channelName: name, active: true })));
      WW_TPSEL_ADAPTER.setActive(["V1", "I1"].map((name) => ({ kind: "analog", sourceId: id, channelName: name, active: false })));
    });
    await page.waitForTimeout(500);
    report("show_all_hide_all", { eligibilityRequests: seen.eligibility.length - before4 });
    expect(seen.eligibility.length - before4).toBeLessThanOrEqual(1);

    // ---- M5: scrolling the synchronised table (a handful of random positions): time until the rows are drawn
    await expect(S.syncTable(page)).toHaveAttribute("data-state", "ready", { timeout: 60000 });
    const scrollTimes = [];
    for (const fraction of [0.9, 0.5, 0.1, 0.7, 0.3, 0.99, 0.0]) {
      const t = await S.syncTable(page).evaluate(async (el, f) => {
        const scroll = el.querySelector(".ww-tp-table-scroll");
        const started = performance.now();
        scroll.scrollTop = f * (scroll.scrollHeight - scroll.clientHeight);
        await new Promise((resolve) => {
          const check = () => { if (el.getAttribute("data-state") === "ready" && !el.querySelector(".ww-tp-cell--loading")) resolve(); else requestAnimationFrame(check); };
          setTimeout(check, 30);
        });
        return performance.now() - started;
      }, fraction);
      scrollTimes.push(t);
    }
    report("scroll_to_rows_drawn_ms", { median: median(scrollTimes), max: Math.max(...scrollTimes), positions: scrollTimes.length });

    // ---- M6: repeated Synchronise / Unsynchronise cycles: retained stores and JS heap stay bounded
    // The JS heap is measured through the Chrome DevTools Protocol, which only Chromium offers (`newCDPSession` throws "CDP session is only available in Chromium" in
    // Firefox and WebKit, and before S5c-6 that stopped the whole scenario in them). The functional scenario -- the cycles, the retained stores, the controllers -- runs in
    // every engine; only the heap figure and its bound are Chromium-specific, so the capability is gated explicitly on the engine, not on a try / catch.
    const cdp = browserName === "chromium" ? await page.context().newCDPSession(page) : null;
    const heap = async () => { if (!cdp) return null; await cdp.send("HeapProfiler.collectGarbage"); return (await cdp.send("Runtime.getHeapUsage")).usedSize; };
    const baseline = await heap();
    const cycles = [];
    for (let i = 0; i < 6; i += 1) {
      await S.syncBtn(page).click();                                                       // Unsynchronise
      await expect(S.syncTable(page)).toHaveCount(0);
      await S.syncBtn(page).click();                                                       // Synchronise
      await S.waitSynchronised(page, 1);
      await expect(S.syncTable(page)).toHaveAttribute("data-state", "ready", { timeout: 60000 });
      const stats = await page.evaluate(() => ({ stores: wwTpDataStats().stores, cells: wwTpDataStats().cells, controllers: wwTpSyncSnapshot().controllers.length, retained: wwTpSyncSnapshot().retained.length }));
      cycles.push({ ...stats, heap: await heap() });
    }
    report("synchronise_unsynchronise_cycles", { cycles, baselineHeap: baseline, growthBytes: cdp ? cycles[cycles.length - 1].heap - baseline : null, heapMeasured: !!cdp, engine: browserName });
    for (const c of cycles) { expect(c.controllers).toBe(1); expect(c.retained).toBe(0); }
    expect(Math.max(...cycles.map((c) => c.stores))).toBeLessThanOrEqual(cycles[0].stores + 1);   // no accumulation of prepared revisions
    if (cdp) expect(cycles[cycles.length - 1].heap - baseline).toBeLessThan(80 * 1024 * 1024);   // Chromium only (see above)

    // ---- M7: obsolete work and cleanup
    const stats = await page.evaluate(() => ({ data: wwTpDataStats(), sync: wwTpSyncSnapshot().stats }));
    report("obsolete_work", { dataRequests: stats.data.requests, aborted: stats.data.aborted, stale: stats.data.stale, failed: stats.data.failed, syncDiscarded: stats.sync.discarded, recoveries: stats.sync.recoveries });
    expect(stats.data.failed).toBe(0);
    await page.evaluate(() => resetToNewWorkspace());
    await expect.poll(() => page.evaluate(() => wwTpDataStats().stores)).toBe(0);
    const after = await page.evaluate(() => ({ stores: wwTpDataStats().stores, cells: wwTpDataStats().cells, sync: wwTpSyncSnapshot() }));
    report("cleanup_after_reset", { stores: after.stores, cells: after.cells, mode: after.sync.mode, controllers: after.sync.controllers.length });
    expect(after.cells).toBe(0);
    expect(after.sync.mode).toBe(false);
  });
});

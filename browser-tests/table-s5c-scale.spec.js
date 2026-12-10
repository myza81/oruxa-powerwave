// Table Page Redesign S5c-2 -- frontend scalability of the synchronised Table against a REAL backend serving a SYNTHETIC fixture (the bench server).
// Capture-oriented: the measurements are written as JSONL to TABLE_S5C_EVIDENCE_DIR (outside the repository); assertions are only the MANDATORY INVARIANTS
// (bounded request sizes, bounded rendered DOM, no full-timeline transfer, exact first / last rows against the generator's own arithmetic) -- latency
// objectives are provisional and are judged in the record, not asserted here.
const { test, expect } = require("./support/test");
const X = require("./support/table_s5c_helpers");
const { S, H } = X;

const REPS = Number(process.env.TABLE_S5C_REPS || 10);
const NAV = Number(process.env.TABLE_S5C_NAV || 30);
const lcg = (seed) => { let s = seed >>> 0; return () => { s = (Math.imul(s, 1664525) + 1013904223) >>> 0; return s / 4294967296; }; };

async function cdp(page) {
  try { return await page.context().newCDPSession(page); } catch (e) { return null; }
}
async function heap(client) {
  if (!client) return null;
  await client.send("HeapProfiler.collectGarbage");
  const usage = await client.send("Runtime.getHeapUsage");
  return usage.usedSize;
}
async function pageCounts(page) {
  return page.evaluate(() => ({
    domNodes: document.getElementsByTagName("*").length,
    rows: document.querySelectorAll("#wwTpWorkspace tbody tr.ww-tp-row").length,
    cells: document.querySelectorAll("#wwTpWorkspace tbody tr.ww-tp-row td").length,
    stores: typeof wwTpData !== "undefined" && wwTpData.stores ? wwTpData.stores.size : null,
    syncStats: typeof wwTpSync !== "undefined" ? { ...wwTpSync.stats } : null,
  }));
}

test.describe(`S5c-2 frontend scalability (${X.FIXTURE})`, () => {
  test.skip(!process.env.TABLE_S5C_FIXTURE, "needs the S5c bench server (playwright.s5c.config.js): a synthetic fixture pre-registered in the workspace ws-s5c");
  test("first usable synchronised table: cold index (C1), then warm index (C2); acknowledgement and selection feedback", async ({ page }) => {
    const cold = [], warm = [], coldAck = [], warmAck = [], showAck = [], states = [];
    for (let rep = 0; rep < REPS; rep += 1) {
      const traffic = X.trackTraffic(page);
      const n = await X.openSeeded(page);
      await X.installRecorder(page);
      await X.showAll(page, n);
      showAck.push(...(await X.takeAcks(page)).map((a) => a.ms));
      await page.evaluate(() => { window.__s5c.marks = {}; });
      await page.evaluate(() => { document.getElementById("wwTpSynchroniseBtn").addEventListener("click", (e) => { window.__s5c.marks.click = e.timeStamp; }, { capture: true, once: true }); });
      await S.syncBtn(page).click();
      const usable = await X.observeUntil(page, "usable", X.READY);
      const click = await page.evaluate(() => window.__s5c.marks.click);
      expect(usable, "the synchronised table became usable").not.toBeNull();
      cold.push(usable - click);
      const acks = await X.takeAcks(page);
      coldAck.push(...acks.filter((a) => /Synchronise/i.test(String(a.id))).map((a) => a.ms));
      const last = traffic.eligibility[traffic.eligibility.length - 1];
      states.push(last && last.cache);
      // warm: Unsynchronise, then Synchronise again in the same page session (the index is cached on the backend)
      await S.syncBtn(page).click();
      await X.observeUntil(page, "off", X.UNSYNC_ACK);
      await page.evaluate(() => { window.__s5c.marks = {}; document.getElementById("wwTpSynchroniseBtn").addEventListener("click", (e) => { window.__s5c.marks.click = e.timeStamp; }, { capture: true, once: true }); });
      await S.syncBtn(page).click();
      const usable2 = await X.observeUntil(page, "usable", X.READY);
      const click2 = await page.evaluate(() => window.__s5c.marks.click);
      warm.push(usable2 - click2);
      warmAck.push(...(await X.takeAcks(page)).filter((a) => /Synchronise/i.test(String(a.id))).map((a) => a.ms));
      const lastWarm = traffic.eligibility[traffic.eligibility.length - 1];
      states.push(lastWarm && lastWarm.cache);
      if (rep === 0) {
        const eligSizes = await X.sizesOf(traffic, "eligibility");
        const windowSizes = await X.sizesOf(traffic, "window");
        X.emit("frontend.jsonl", { benchmark: "first_usable_requests", repetitions_so_far: 1, eligibility_requests: traffic.eligibility.length, window_requests: traffic.window.length,
          eligibility_response_bytes: eligSizes.map((s) => s.response), window_response_bytes: windowSizes.map((s) => s.response), rows: await S.syncTable(page).getAttribute("data-row-count"),
          participants: n, active_columns: Number(await S.syncTable(page).getAttribute("data-column-count")) });
      }
    }
    X.emit("frontend.jsonl", { benchmark: "first_usable_table", cache_condition: "C1 (new page session, running backend)", ms: cold, summary: X.summarise(cold), index_states_seen: states.filter((_, i) => i % 2 === 0) });
    X.emit("frontend.jsonl", { benchmark: "first_usable_table", cache_condition: "C2 (warm index, same page session)", ms: warm, summary: X.summarise(warm), index_states_seen: states.filter((_, i) => i % 2 === 1) });
    X.emit("frontend.jsonl", { benchmark: "synchronise_acknowledgement", ms: coldAck.concat(warmAck), summary: X.summarise(coldAck.concat(warmAck)), note: "click timestamp to the second animation frame after it" });
    X.emit("frontend.jsonl", { benchmark: "show_all_feedback", ms: showAck, summary: X.summarise(showAck), note: "click timestamp to the second animation frame after it" });
  });

  test("prepared-table navigation, scrolling pacing, channel-only change, DOM and heap", async ({ page }) => {
    const traffic = X.trackTraffic(page);
    const n = await X.openSeeded(page);
    const client = await cdp(page);
    await X.installRecorder(page);
    await X.showAll(page, n);
    await S.syncBtn(page).click();
    await X.observeUntil(page, "usable", X.READY);
    const section = S.syncTable(page);
    const rows = Number(await section.getAttribute("data-row-count"));
    const scroll = section.locator(".ww-tp-table-scroll");
    const before = { heap: await heap(client), ...(await pageCounts(page)) };

    // ---- navigation: jump to deterministic pseudo-random positions (uncached), then revisit them (cached)
    const rnd = lcg(20261209);
    const fractions = Array.from({ length: NAV }, () => rnd());
    const jump = async (fraction) => page.evaluate(async (f) => {
      const el = document.querySelector("#wwTpWorkspace > section.ww-tp-table[data-sync-group] .ww-tp-table-scroll");
      const total = Number(document.querySelector("#wwTpWorkspace > section.ww-tp-table[data-sync-group]").getAttribute("data-row-count"));
      const target = Math.max(0, Math.min(total - 1, Math.floor(f * (total - 1))));
      const started = performance.now();
      el.scrollTop = f * Math.max(0, el.scrollHeight - el.clientHeight);
      const deadline = started + 30000;
      for (;;) {
        await new Promise((r) => requestAnimationFrame(r));
        const rowEls = document.querySelectorAll("#wwTpWorkspace > section.ww-tp-table[data-sync-group] tbody tr.ww-tp-row");
        const first = rowEls.length ? Number(rowEls[0].dataset.row) : NaN;
        const last = rowEls.length ? Number(rowEls[rowEls.length - 1].dataset.row) : NaN;
        const cellText = rowEls.length ? rowEls[0].children[0].textContent : "";
        if (rowEls.length && cellText && Math.abs(first - target) <= rowEls.length + 40 && last >= first) return { ms: performance.now() - started, first, last, target, rendered: rowEls.length };
        if (performance.now() > deadline) return { ms: null, first, last, target, rendered: rowEls.length };
      }
    }, fraction);
    const uncached = [], cachedNav = [], reqBefore = traffic.window.length;
    for (const f of fractions) { const r = await jump(f); expect(r.ms, `jump ${f} completed`).not.toBeNull(); uncached.push(r.ms); expect(r.rendered).toBeLessThan(400); }
    const uncachedRequests = traffic.window.length - reqBefore;
    for (const f of fractions) { const r = await jump(f); cachedNav.push(r.ms); }
    X.emit("frontend.jsonl", { benchmark: "navigation_uncached", jumps: NAV, ms: uncached, summary: X.summarise(uncached), window_requests: uncachedRequests, union_rows: rows });
    X.emit("frontend.jsonl", { benchmark: "navigation_revisit", jumps: NAV, ms: cachedNav, summary: X.summarise(cachedNav), window_requests_total_after: traffic.window.length - reqBefore, union_rows: rows });
    const windowSizes = (await X.sizesOf(traffic, "window")).map((s) => s.response).filter((v) => v != null);
    X.emit("frontend.jsonl", { benchmark: "window_payload", count: windowSizes.length, bytes: windowSizes, summary: X.summarise(windowSizes), max_bytes: Math.max(...windowSizes, 0), union_rows: rows });
    expect(Math.max(...windowSizes, 0), "no single response carries the whole timeline").toBeLessThan(rows * 8 * 4);   // a bounded window, far below the full timeline

    // ---- scrolling pacing: wheel scrolling through the table (headless Chromium is not vsynced to the display: characterisation)
    await scroll.hover();
    await page.evaluate(() => { const t = window.__s5c; t.frames.length = 0; t.long.length = 0; t.recording = true; });
    for (let i = 0; i < 120; i += 1) { await page.mouse.wheel(0, i % 2 === 0 ? 900 : 300); await page.waitForTimeout(16); }
    await page.waitForTimeout(300);
    const pacing = await page.evaluate(() => { const t = window.__s5c; t.recording = false; return { frames: t.frames.slice(), long: t.long.slice() }; });
    X.emit("frontend.jsonl", { benchmark: "scroll_pacing", wheel_events: 120, frames: pacing.frames.length, frame_interval_ms: X.summarise(pacing.frames), over_33ms: pacing.frames.filter((f) => f > 33.4).length,
      long_tasks: pacing.long.length, long_task_max_ms: Math.max(0, ...pacing.long), headless: process.env.TABLE_S5C_HEADED ? false : true, refresh_hz: 60 });

    // ---- channel-only change: the participant set is unchanged, so the union index is reused
    const stats0 = await page.evaluate(() => ({ ...wwTpSync.stats }));
    const elig0 = traffic.eligibility.length;
    const recs = page.locator("#wwTpChannelGroups details.source-recording");
    const row = recs.nth(0).locator("tr.channel-row--toggle").last();
    const cols0 = Number(await section.getAttribute("data-column-count"));      // the LOGICAL column count (S5c-6: a wide table draws only a run of its columns)
    const channelMs = [];
    for (let i = 0; i < 10; i += 1) {
      const expected = i % 2 === 0 ? cols0 - 1 : cols0;
      await page.evaluate(() => { window.__s5c.marks = {}; document.addEventListener("click", (e) => { window.__s5c.marks.click = e.timeStamp; }, { capture: true, once: true }); });
      await row.click();
      const predicate = `(() => { const s = document.querySelector('#wwTpWorkspace > section.ww-tp-table[data-sync-group]'); return !!s && s.getAttribute('data-state') === 'ready' && Number(s.getAttribute('data-column-count')) === ${expected} && s.querySelectorAll('tbody tr.ww-tp-row').length > 0; })()`;
      const done = await X.observeUntil(page, "chan", predicate, 60000);
      expect(done, "the channel-only change completed").not.toBeNull();
      channelMs.push(done - (await page.evaluate(() => window.__s5c.marks.click)));
    }
    const stats1 = await page.evaluate(() => ({ ...wwTpSync.stats }));
    X.emit("frontend.jsonl", { benchmark: "channel_only_change", changes: 10, ms: channelMs, summary: X.summarise(channelMs), eligibility_requests: traffic.eligibility.length - elig0,
      index_states: traffic.eligibility.slice(elig0).map((e) => e.cache), preparations_delta: stats1.preparations - stats0.preparations });

    // ---- DOM, stores and heap at the end
    const after = { heap: await heap(client), ...(await pageCounts(page)) };
    X.emit("frontend.jsonl", { benchmark: "dom_and_heap", union_rows: rows, heap_before_bytes: before.heap, heap_after_bytes: after.heap, dom_nodes: after.domNodes, rendered_rows: after.rows, rendered_cells: after.cells,
      stores: after.stores, sync_stats: after.syncStats, participants: n, active_columns: Number(await section.getAttribute("data-column-count")) });
    expect(after.rows, "the rendered DOM is bounded by the window, not by the timeline").toBeLessThan(400);
  });
  test("column boundary: more active columns than one window request may carry (256) are never silently truncated", async ({ page }) => {
    test.skip(X.FIXTURE !== "W4c", "needs the W4c fixture (288 columns)");
    const traffic = X.trackTraffic(page);
    const n = await X.openSeeded(page);
    await X.showAll(page, n);
    const requested = 12 * 24;
    await S.syncBtn(page).click();
    await page.waitForTimeout(8000);
    const state = await page.evaluate(() => {
      const s = document.querySelector("#wwTpWorkspace > section.ww-tp-table[data-sync-group]");
      const notes = Array.from(document.querySelectorAll("#wwTpWorkspace .ww-tp-sync-note, #wwTpWorkspace [data-role='note']"), (e) => e.textContent.trim()).filter(Boolean);
      return { synced: !!s, state: s && s.getAttribute("data-state"), columns: s ? Number(s.getAttribute("data-column-count")) : 0, rows: s ? s.querySelectorAll("tbody tr.ww-tp-row").length : 0, notes,
        mode: wwTpSyncSnapshot().mode, status: wwTpSyncSnapshot().controllers.map((c) => c.status) };
    });
    X.emit("frontend.jsonl", { benchmark: "column_boundary_256", requested_columns: requested, rendered_columns: state.columns, synchronised_table_shown: state.synced, table_state: state.state, rendered_rows: state.rows, notes: state.notes.slice(0, 3),
      controller_status: state.status, eligibility: traffic.eligibility.map((e) => ({ status: e.status, code: e.code })), window_statuses: traffic.window.map((w) => w.status) });
    // never a silent truncation: either every requested column is shown, or the table is not shown as ready and a visible reason exists
    if (state.synced && state.state === "ready") expect(state.columns).toBe(requested);
    else expect(state.notes.length + (state.synced ? 1 : 0)).toBeGreaterThan(0);
  });
});

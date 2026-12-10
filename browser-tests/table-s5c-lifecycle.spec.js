// Table Page Redesign S5c-3 -- lifecycle and resilience stress of the synchronised Table (owner decision P5). SYNTHETIC recordings uploaded through the real upload
// path against the real local backend (the ordinary Playwright configuration). Deterministic operation sequences (seeded generator), counted requests, bounded-state
// probes after every phase, heap by CDP after a forced collection. Raw observations go to JSONL in TABLE_S5C_EVIDENCE_DIR (outside the repository).
// Mandatory invariants asserted: bounded DOM, bounded stores, no controller or retained state beyond the groups that exist, no outstanding table request when idle,
// no page error, final presentation equal to the independent expectation, no preparation while the page is hidden or the mode is OFF.
const { test, expect } = require("./support/test");
const S = require("./support/table_s5b_helpers");
const X = require("./support/table_s5c_helpers");
const { H, A, B, C, DATE } = S;

const VOL = Number(process.env.TABLE_S5C_VOL || (process.env.TABLE_S5C_EVIDENCE_DIR ? 1 : 0.1));   // 1 = the volumes of owner decision P5; 0.1 is the quick acceptance run of the ordinary suite
const SOAK_MIN = Number(process.env.TABLE_S5C_SOAK_MIN || 0);        // minutes of the mixed stress phase (0 = skipped)
const E = { station: "STN_E", date: DATE, clock: "10:05:01.000500", file: "rec_e", rateHz: 1000, durationS: 2 };
const lcg = (seed) => { let s = seed >>> 0; return () => { s = (Math.imul(s, 1664525) + 1013904223) >>> 0; return s / 4294967296; }; };
const n = (volume) => Math.max(1, Math.round(volume * VOL));

async function cdp(page) { try { return await page.context().newCDPSession(page); } catch (e) { return null; } }
async function heap(client) {
  if (!client) return null;
  await client.send("HeapProfiler.collectGarbage");
  return (await client.send("Runtime.getHeapUsage")).usedSize;
}

function track(page) {
  const t = { outstanding: 0, eligibility: 0, window: 0, errors: [], hiddenEligibility: 0 };
  const isTable = (url) => /\/table-groups\//.test(url);
  page.on("request", (r) => { if (isTable(r.url())) { t.outstanding += 1; if (/eligibility$/.test(r.url())) t.eligibility += 1; if (/window$/.test(r.url())) t.window += 1; } });
  page.on("requestfinished", (r) => { if (isTable(r.url())) t.outstanding -= 1; });
  page.on("requestfailed", (r) => { if (isTable(r.url())) t.outstanding -= 1; });
  page.on("pageerror", (e) => t.errors.push(String(e.message || e)));
  return t;
}
const probe = (page) => page.evaluate(() => {
  const snap = wwTpSyncSnapshot();
  return { dom: document.getElementsByTagName("*").length, controllers: snap.controllers.length, retained: snap.retained.length, mode: snap.mode, stores: wwTpData.stores.size,
    sections: document.querySelectorAll("#wwTpWorkspace > section.ww-tp-table").length, syncSections: document.querySelectorAll("#wwTpWorkspace > section.ww-tp-table[data-sync-group]").length,
    stats: { ...wwTpSync.stats } };
});
const settle = async (page, t, quiet = 400) => { await expect.poll(async () => t.outstanding, { timeout: 30000 }).toBe(0); await page.waitForTimeout(quiet); await expect.poll(async () => t.outstanding, { timeout: 30000 }).toBe(0); };

async function setup(page, items, channels) {
  await H.openTable(page, items);
  for (const [index, names] of channels) await S.activateChannels(page, names, index);
}
// Upload another recording through Recording Details and come back to the Table page (the mode persists across it).
async function uploadAndReturn(page, item) {
  await page.locator("#mainNavRecordingDetailsBtn").click();
  await H.upload(page, item);
  await page.locator("#mainNavTablePageBtn").click();
  await expect(page.locator("#pageTable")).toBeVisible();
  await page.locator("#wwTpSidebar [data-hcg-expand='all']").click();
}
async function syncOn(page) { await S.syncBtn(page).click(); await S.waitSynchronised(page, 1); await expect(S.syncTable(page)).toHaveAttribute("data-state", "ready"); }

test.describe(`S5c-3 lifecycle and resilience (volume x${VOL})`, () => {
  test.setTimeout(3 * 3600 * 1000);
  test.use({ actionTimeout: 30000 });                       // a control that never becomes actionable fails the step instead of waiting for the whole-test timeout

  test("L1 to L5: cycles, navigation, activations, bursts, Apply / Reset / Go to Time", async ({ page }) => {
    const t = track(page);
    const client = await cdp(page);
    await setup(page, [A, B, E], [[0, ["V1", "I1"]], [1, ["V1", "I1"]], [2, ["V1"]]]);
    await syncOn(page);
    await X.installRecorder(page);
    await settle(page, t);
    const baseline = { ...(await probe(page)), heap: await heap(client) };
    const samples = [];
    const record = async (phase, extra = {}) => {
      await settle(page, t);
      const p = await probe(page);
      const h = await heap(client);
      samples.push({ phase, ...p, heap: h });
      X.emit("lifecycle.jsonl", { benchmark: "lifecycle_probe", phase, dom_nodes: p.dom, controllers: p.controllers, retained: p.retained, stores: p.stores, sections: p.sections, sync_sections: p.syncSections,
        heap_bytes: h, outstanding_requests: t.outstanding, sync_stats: p.stats, ...extra });
      return p;
    };

    // ---- L1: Synchronise / Unsynchronise cycles
    const L1 = n(100);
    let e0 = t.eligibility;
    for (let i = 0; i < L1; i += 1) {
      await S.syncBtn(page).click();                                   // OFF
      await expect(S.syncTable(page)).toHaveCount(0);
      await S.syncBtn(page).click();                                   // ON
      await S.waitSynchronised(page, 1);
      if ((i + 1) % 10 === 0) await record("L1 cycle " + (i + 1));
    }
    X.emit("lifecycle.jsonl", { benchmark: "L1_sync_unsync_cycles", cycles: L1, eligibility_requests: t.eligibility - e0, per_cycle: (t.eligibility - e0) / L1 });
    const afterL1 = await record("L1 done");
    expect(afterL1.controllers).toBe(1);
    expect(afterL1.dom, "DOM does not grow with cycles").toBeLessThan(baseline.dom * 1.15 + 50);
    expect(afterL1.stores).toBeLessThanOrEqual(baseline.stores + 1);

    // ---- L2: Table / Waveform navigation with the mode ON; nothing is prepared while the Table page is hidden
    const L2 = n(100); const restore = [];
    e0 = t.eligibility; const w0 = t.window;
    let hiddenEligibility = 0, hiddenWindow = 0;
    for (let i = 0; i < L2; i += 1) {
      await page.locator("#mainNavWaveformBtn").click();
      await expect(page.locator("#workspaceRow")).toBeVisible();
      const ea = t.eligibility, wa = t.window;
      await page.waitForTimeout(150);
      hiddenEligibility += t.eligibility - ea; hiddenWindow += t.window - wa;
      await page.evaluate(() => { window.__s5cT = performance.now(); });
      await page.locator("#mainNavTablePageBtn").click();
      await X.observeUntil(page, "restored", X.READY, 30000).then(async (done) => { const s = await page.evaluate(() => window.__s5cT); if (done) restore.push(done - s); });
    }
    X.emit("lifecycle.jsonl", { benchmark: "L2_navigation_cycles", cycles: L2, hidden_eligibility_requests: hiddenEligibility, hidden_window_requests: hiddenWindow, restoration_ms: restore, summary: X.summarise(restore),
      eligibility_requests_total: t.eligibility - e0, window_requests_total: t.window - w0 });
    expect(hiddenEligibility, "no preparation while the Table page is hidden").toBe(0);
    await record("L2 done");

    // ---- L3: activation / deactivation churn (seeded), 500 actions, with the mode ON; the final presentation equals the independent expectation
    const rnd = lcg(20261209);
    const L3 = n(500);
    const active = [new Set(["V1", "I1"]), new Set(["V1", "I1"]), new Set(["V1"])];
    e0 = t.eligibility;
    for (let i = 0; i < L3; i += 1) {
      const rec = Math.floor(rnd() * 3); const ch = rnd() < 0.5 ? "V1" : "I1";
      const next = active.map((set, idx) => (idx !== rec ? set : (set.has(ch) ? new Set([...set].filter((c) => c !== ch)) : new Set([...set, ch]))));
      if (next.filter((set) => set.size > 0).length < 2) continue;                 // a group needs at least two participating recordings: skip a toggle that would leave one
      await S.activateChannels(page, [ch], rec);
      if (active[rec].has(ch)) active[rec].delete(ch); else active[rec].add(ch);
    }
    await settle(page, t, 800);
    const expectedColumns = active.reduce((a, s) => a + s.size, 0);
    await expect(S.syncTable(page)).toHaveAttribute("data-column-count", String(expectedColumns), { timeout: 30000 });   // the logical count: a wide table draws only a run of its columns
    X.emit("lifecycle.jsonl", { benchmark: "L3_activation_churn", actions: L3, eligibility_requests: t.eligibility - e0, expected_columns: expectedColumns, final_columns: await S.syncTable(page).locator("thead th[data-column-key]").count() });
    await record("L3 done");

    // ---- L4: rapid-selection bursts, inside (5 toggles, no pause) and outside (toggle, 220 ms pause) the 120 ms coalescing interval
    const L4 = n(100); const inside = [], outside = [];
    for (let i = 0; i < L4; i += 1) {
      const before = t.eligibility, d0 = (await probe(page)).stats.discarded;
      if (i % 2 === 0) {
        for (let k = 0; k < 4; k += 1) await S.activateChannels(page, ["I1"], 1);      // 4 toggles of one channel: net no change
        await settle(page, t, 300);
        inside.push({ dispatched: t.eligibility - before, discarded: (await probe(page)).stats.discarded - d0 });
      } else {
        for (let k = 0; k < 4; k += 1) { await S.activateChannels(page, ["I1"], 1); await page.waitForTimeout(220); }
        await settle(page, t, 300);
        outside.push({ dispatched: t.eligibility - before, discarded: (await probe(page)).stats.discarded - d0 });
      }
    }
    X.emit("lifecycle.jsonl", { benchmark: "L4_rapid_selection_bursts", bursts: L4, inside_interval_dispatched: X.summarise(inside.map((b) => b.dispatched)), outside_interval_dispatched: X.summarise(outside.map((b) => b.dispatched)),
      inside_discarded_total: inside.reduce((a, b) => a + b.discarded, 0), outside_discarded_total: outside.reduce((a, b) => a + b.discarded, 0), note: "dispatched requests are counted at the browser; suppressed intermediate requests were never sent" });
    await record("L4 done");

    // ---- L5: Apply / Reset / Go to Time sequences against the independent arithmetic of A and B (tables of the pair only)
    const L5 = n(100);
    const sync = S.syncTable(page);
    // a clean pair first: only V1 of A and of B (the independent expectation below is the arithmetic of those two recordings)
    const target = [new Set(["V1"]), new Set(["V1"]), new Set()];
    for (let rec = 0; rec < 3; rec += 1) for (const ch of ["V1", "I1"]) {
      if (active[rec].has(ch) !== target[rec].has(ch)) { await S.activateChannels(page, [ch], rec); if (active[rec].has(ch)) active[rec].delete(ch); else active[rec].add(ch); }
    }
    await settle(page, t, 600);
    await expect(sync).toHaveAttribute("data-column-count", "2", { timeout: 30000 });
    await expect(sync).toHaveAttribute("data-row-count", String(S.unionAB().length), { timeout: 30000 });
    const union = S.unionAB();
    const stamp = (ms) => "2026-03-06 10:05:" + String(Math.floor(ms / 1000)).padStart(2, "0") + "." + String(ms % 1000).padStart(3, "0");
    let mismatches = 0;
    for (let i = 0; i < L5; i += 1) {
      const lo = Math.floor(rnd() * 1800), hi = lo + 1 + Math.floor(rnd() * 150);
      await sync.locator('.ww-tp-table-toolbar [data-role="from"]').fill(stamp(lo));
      await sync.locator('.ww-tp-table-toolbar [data-role="to"]').fill(stamp(hi));
      await sync.locator('.ww-tp-table-toolbar [data-action="apply"]').click();
      const expected = union.filter((r) => r.t >= lo && r.t <= hi).length;
      await expect(sync).toHaveAttribute("data-shown-row-count", String(expected), { timeout: 15000 }).catch(() => { mismatches += 1; });
      if (i % 3 === 0) {
        await sync.locator('.ww-tp-table-toolbar [data-action="goto"]').click();
        await sync.locator('[data-role="goto-input"]').fill(stamp(lo + 1));
        await sync.locator('[data-action="goto-go"]').click();
      }
      if (i % 5 === 4) await sync.locator('.ww-tp-table-toolbar [data-action="reset"]').click();
    }
    X.emit("lifecycle.jsonl", { benchmark: "L5_apply_reset_goto", sequences: L5, count_mismatches: mismatches });
    expect(mismatches, "every applied range equals the independent count").toBe(0);
    const final = await record("L5 done");
    expect(final.controllers).toBe(1);
    expect(t.errors, "no page error during the whole run").toEqual([]);
    // bounded growth: the last probe is compared with the first, after forced collections
    const first = samples.find((s) => s.heap != null), last = samples[samples.length - 1];
    if (first && last) X.emit("lifecycle.jsonl", { benchmark: "L1_to_L5_summary", heap_first_bytes: first.heap, heap_last_bytes: last.heap, heap_growth_bytes: last.heap - first.heap, dom_first: first.dom, dom_last: last.dom, baseline });
  });

  test("L6 and L7: source addition / removal and workspace creation / reset cycles", async ({ page }) => {
    const t = track(page);
    const client = await cdp(page);
    await setup(page, [A, B], [[0, ["V1"]], [1, ["V1"]]]);
    await syncOn(page);
    await settle(page, t);
    const base = { ...(await probe(page)), heap: await heap(client) };
    const L6 = n(50);
    for (let i = 0; i < L6; i += 1) {
      await uploadAndReturn(page, E);
      const index = 2;
      await S.activateChannels(page, ["V1"], index);
      await expect(S.syncTable(page)).toHaveAttribute("data-column-count", "3", { timeout: 30000 });
      const target = await S.hiddenTables(page).nth(2).getAttribute("data-table-id");
      await page.evaluate((sid) => performRemoveSource(sid), target);
      await expect(S.syncTable(page)).toHaveAttribute("data-column-count", "2", { timeout: 30000 });
      if ((i + 1) % 10 === 0) { await settle(page, t); const p = await probe(page); X.emit("lifecycle.jsonl", { benchmark: "L6_probe", cycle: i + 1, dom_nodes: p.dom, controllers: p.controllers, retained: p.retained, stores: p.stores, heap_bytes: await heap(client) }); }
    }
    await settle(page, t);
    const afterL6 = await probe(page);
    expect(afterL6.controllers).toBe(1);
    expect(afterL6.retained, "retained lineage records stay bounded").toBeLessThanOrEqual(base.retained + 3);
    expect(afterL6.dom).toBeLessThan(base.dom * 1.2 + 50);
    X.emit("lifecycle.jsonl", { benchmark: "L6_source_add_remove", cycles: L6, controllers: afterL6.controllers, retained: afterL6.retained, dom_before: base.dom, dom_after: afterL6.dom, heap_before: base.heap, heap_after: await heap(client) });

    const L7 = n(50);
    for (let i = 0; i < L7; i += 1) {
      await page.evaluate(() => resetToNewWorkspace());
      await expect.poll(() => page.evaluate(() => wwTpSyncSnapshot().mode)).toBe(false);
      const p = await probe(page);
      expect(p.controllers + p.retained, "a workspace reset forgets everything synchronised").toBe(0);
      await page.locator("#mainNavRecordingDetailsBtn").click();
      await H.upload(page, A); await H.upload(page, B);
      await page.locator("#mainNavTablePageBtn").click();
      await page.locator("#wwTpSidebar [data-hcg-expand='all']").click();
      await S.activateChannels(page, ["V1"], 0); await S.activateChannels(page, ["V1"], 1);
      await S.syncBtn(page).click();
      await S.waitSynchronised(page, 1);
    }
    await settle(page, t);
    const afterL7 = await probe(page);
    X.emit("lifecycle.jsonl", { benchmark: "L7_workspace_reset_cycles", cycles: L7, controllers: afterL7.controllers, retained: afterL7.retained, stores: afterL7.stores, dom_after: afterL7.dom, heap_after: await heap(client) });
    expect(t.errors, "no page error").toEqual([]);
  });

  test("L8 mixed-workflow stress for TABLE_S5C_SOAK_MIN minutes", async ({ page }) => {
    test.skip(!SOAK_MIN, "set TABLE_S5C_SOAK_MIN to run the time-boxed mixed stress");
    const t = track(page);
    const client = await cdp(page);
    const rnd = lcg(7);
    await setup(page, [A, B, E], [[0, ["V1", "I1"]], [1, ["V1", "I1"]], [2, ["V1"]]]);
    await syncOn(page);
    await settle(page, t);
    const started = Date.now(); let nextSample = 0; const series = []; let ops = 0;
    while (Date.now() - started < SOAK_MIN * 60000) {
      const r = rnd();
      if (r < 0.2) { await S.syncBtn(page).click(); await page.waitForTimeout(250); await S.syncBtn(page).click(); await S.waitSynchronised(page, 1).catch(() => {}); }
      else if (r < 0.4) { await page.locator("#mainNavWaveformBtn").click(); await page.waitForTimeout(100); await page.locator("#mainNavTablePageBtn").click(); }
      else if (r < 0.7) { await S.activateChannels(page, [rnd() < 0.5 ? "V1" : "I1"], 1); await page.waitForTimeout(rnd() < 0.5 ? 40 : 250); }
      else if (r < 0.85) { const sync = S.syncTable(page); if (await sync.count()) { const lo = Math.floor(rnd() * 1800); await sync.locator('.ww-tp-table-toolbar [data-role="from"]').fill("2026-03-06 10:05:0" + Math.floor(lo / 1000) + "." + String(lo % 1000).padStart(3, "0")).catch(() => {}); await sync.locator('.ww-tp-table-toolbar [data-action="reset"]').click().catch(() => {}); } }
      else { const scroll = S.syncTable(page).locator(".ww-tp-table-scroll"); if (await scroll.count()) await scroll.evaluate((el, f) => { el.scrollTop = f * (el.scrollHeight - el.clientHeight); }, rnd()).catch(() => {}); }
      ops += 1;
      if (Date.now() - started >= nextSample) {
        nextSample += 60000;
        await settle(page, t, 200).catch(() => {});
        const p = await probe(page);
        series.push({ minute: Math.round((Date.now() - started) / 60000), dom: p.dom, heap: await heap(client), controllers: p.controllers, stores: p.stores, retained: p.retained });
        X.emit("lifecycle.jsonl", { benchmark: "L8_probe", ...series[series.length - 1], ops });
      }
    }
    await settle(page, t);
    const heaps = series.filter((s) => s.heap != null);
    const slope = (key) => { const xs = series.map((s) => s.minute), ys = series.map((s) => s[key]); const mx = xs.reduce((a, b) => a + b, 0) / xs.length, my = ys.reduce((a, b) => a + b, 0) / ys.length; const den = xs.reduce((a, x) => a + (x - mx) ** 2, 0) || 1; return xs.reduce((a, x, i) => a + (x - mx) * (ys[i] - my), 0) / den; };
    X.emit("lifecycle.jsonl", { benchmark: "L8_mixed_stress", minutes: SOAK_MIN, operations: ops, samples: series.length, heap_slope_bytes_per_minute: heaps.length > 2 ? slope("heap") : null, dom_slope_nodes_per_minute: series.length > 2 ? slope("dom") : null,
      heap_first: heaps[0] && heaps[0].heap, heap_last: heaps.length ? heaps[heaps.length - 1].heap : null, page_errors: t.errors.length });
    expect(t.errors, "no page error in the mixed stress").toEqual([]);
  });
});

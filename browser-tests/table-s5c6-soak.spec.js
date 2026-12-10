// Table Page Redesign S5c-6D -- the 60-minute mixed-workflow soak of the final candidate (owner decision D-4). SYNTHETIC recordings (DEC-222) uploaded through the
// real path against the real local backend (the ordinary Playwright configuration). A seeded, reproducible mixture of narrow and wide synchronised tables with vertical,
// horizontal and combined scrolling, cached and uncached window access, channel activation and deactivation, participant changes, Apply / Reset / Go to Time,
// Synchronise / Unsynchronise, Table / Waveform navigation, source addition and removal, workspace resets and interrupted preparations. Probes every minute
// (DOM, rendered rows / columns / cells, stores, controllers, retained lineage, cached cells, pending requests, heap after a forced collection, backend private memory,
// the last index diagnostics). Raw observations go to JSONL in TABLE_S5C_EVIDENCE_DIR (outside the repository). Skipped unless TABLE_S5C_SOAK_MIN is set.
const { execFileSync } = require("child_process");
const { test, expect } = require("./support/test");
const H = require("./support/table_s4_helpers");
const S = require("./support/table_s5b_helpers");
const X = require("./support/table_s5c_helpers");
const { BACKEND_PORT } = require("./support/relay_import_helpers");

const SOAK_MIN = Number(process.env.TABLE_S5C_SOAK_MIN || 0);
const FILE = process.env.TABLE_S5C_SOAK_FILE || "soak.jsonl";
const DATE = "06/03/2026";
const channelSet = (count, prefix) => Array.from({ length: count }, (_, i) => ({ name: `${prefix}${String(i).padStart(2, "0")}`, unit: "kV", phase: "A", amplitude: 10 + i, frequencyHz: 20 + ((i * 7) % 41), phaseShiftRad: (i * 0.37) % 6.28 }));
// three wide recordings (48 channels each) and one narrow one, overlapping in time so they are one Time Group; plus a small recording added and removed during the run
const REC = [
  { item: { station: "STN_W1", date: DATE, clock: "10:05:00.000000", file: "soak_w1", rateHz: 2000, durationS: 40 }, channels: channelSet(48, "A") },
  { item: { station: "STN_W2", date: DATE, clock: "10:05:10.000000", file: "soak_w2", rateHz: 1000, durationS: 40 }, channels: channelSet(48, "B") },
  { item: { station: "STN_W3", date: DATE, clock: "10:05:20.000000", file: "soak_w3", rateHz: 500, durationS: 40 }, channels: channelSet(48, "C") },
  { item: { station: "STN_N1", date: DATE, clock: "10:05:05.000000", file: "soak_n1", rateHz: 1000, durationS: 30 }, channels: channelSet(4, "D") },
];
const STATIONS = REC.map((r) => r.item.station);                  // the sidebar orders recordings by station, so a recording is addressed by its station, never by position
const EXTRA = { item: { station: "STN_X1", date: DATE, clock: "10:05:12.000000", file: "soak_x1", rateHz: 1000, durationS: 10 }, channels: channelSet(2, "E") };
const lcg = (seed) => { let s = seed >>> 0; return () => { s = (Math.imul(s, 1664525) + 1013904223) >>> 0; return s / 4294967296; }; };

function backendMemory() {
  try {
    const out = execFileSync("powershell", ["-NoProfile", "-Command",
      `$p=(Get-NetTCPConnection -LocalPort ${BACKEND_PORT} -State Listen | Select-Object -First 1).OwningProcess; $q=Get-Process -Id $p; "$($q.PrivateMemorySize64),$($q.WorkingSet64)"`], { encoding: "utf8", timeout: 30000 }).trim().split(",");
    return { private_bytes: Number(out[0]), working_set_bytes: Number(out[1]) };
  } catch (e) { return { private_bytes: null, working_set_bytes: null, note: String(e.message).slice(0, 80) }; }
}
async function cdp(page) { try { return await page.context().newCDPSession(page); } catch (e) { return null; } }
async function heap(client) {
  if (!client) return null;
  await client.send("HeapProfiler.collectGarbage");
  return (await client.send("Runtime.getHeapUsage")).usedSize;
}

test.describe("S5c-6D 60-minute mixed-workflow soak", () => {
  test.skip(!SOAK_MIN, "set TABLE_S5C_SOAK_MIN to run the soak");
  test.setTimeout((SOAK_MIN + 45) * 60000);
  test.use({ actionTimeout: 15000 });

  test("mixed engineering workflow, bounded state, no error", async ({ page }) => {
    const t = { outstanding: 0, tableRequests: 0, errors: [], consoleErrors: [], appErrors: 0, backendErrors: 0, eligibility: 0, window: 0, index: { built: 0, hit: 0, last_bytes: null, max_bytes: 0 } };
    const isTable = (url) => /\/table-groups\//.test(url);
    page.on("request", (r) => { if (isTable(r.url())) { t.outstanding += 1; t.tableRequests += 1; if (/eligibility$/.test(r.url())) t.eligibility += 1; if (/window$/.test(r.url())) t.window += 1; } });
    page.on("requestfinished", (r) => { if (isTable(r.url())) t.outstanding -= 1; });
    page.on("requestfailed", (r) => { if (isTable(r.url())) t.outstanding -= 1; });
    page.on("pageerror", (e) => t.errors.push(String(e.message || e).slice(0, 200)));
    page.on("console", (m) => { if (m.type() === "error") t.consoleErrors.push(m.text().slice(0, 200)); });
    page.on("response", async (response) => {
      const url = response.url();
      if (response.status() >= 500) t.backendErrors += 1;
      if (/\/table-groups\/[^/]+\/eligibility$/.test(url) && response.request().method() === "POST") {
        try { const body = await response.json(); const d = body.diagnostics; if (d) { if (d.index_cache === "built") t.index.built += 1; else if (d.index_cache === "hit") t.index.hit += 1; t.index.last_bytes = d.index_bytes; t.index.max_bytes = Math.max(t.index.max_bytes, d.index_bytes || 0); } } catch (e) { /* not JSON */ }
      }
    });
    const client = await cdp(page);
    const rnd = lcg(20261210);
    await page.setViewportSize({ width: 1600, height: 900 });
    await H.routeConfigWithTablePage(page);
    await page.goto("/index.html");
    for (const { item, channels } of REC) await H.upload(page, item, channels, []);
    await page.locator("#mainNavTablePageBtn").click();
    await expect(page.locator("#pageTable")).toBeVisible();
    await page.locator("#wwTpSidebar [data-hcg-expand='all']").click();

    const failures = new Map();
    const ops = new Map();
    const fail = (name, e) => { failures.set(name, (failures.get(name) || 0) + 1); if (failures.get(name) <= 3) console.log("SOAK-FAIL " + name + ": " + String(e && e.message || e).split("\n").map((s) => s.trim()).filter(Boolean).slice(0, 6).join(" | ").slice(0, 700)); };
    const sidebar = (station) => page.locator("#wwTpChannelGroups details.source-recording").filter({ has: page.locator(`tr.channel-row--toggle[data-source-name="${station}"]`) });
    const groupButtons = (station, label) => sidebar(station).locator("button", { hasText: label });
    const clickAll = async (station, label) => { const b = groupButtons(station, label); const n = await b.count(); for (let k = 0; k < n; k += 1) await b.nth(k).click(); };
    // "Hide all" is offered only when EVERY channel of a group is active, so a partly active recording is first made fully active and then hidden
    const clear = async (station) => { await clickAll(station, "Show all"); await clickAll(station, "Hide all"); };
    const toggle = async (station, name) => {
      const row = sidebar(station).locator(`tr.channel-row--toggle[data-channel-name="${name}"]`);
      if (await row.evaluate((el) => { const g = el.closest("details.channel-group"); return !!g && !g.open; })) await sidebar(station).locator("details.channel-group:not([open]) > summary").first().click();
      await row.click();
    };
    const tableCount = () => page.locator("#wwTpWorkspace > section.ww-tp-table:not([hidden])").count();
    const syncTable = () => S.syncTable(page);
    const scrollTarget = () => page.locator("#wwTpWorkspace > section.ww-tp-table:not([hidden]) .ww-tp-table-scroll").first();
    const settle = async (quiet = 300) => { await expect.poll(() => t.outstanding, { timeout: 45000 }).toBe(0); await page.waitForTimeout(quiet); };
    const syncOn = async () => { const b = S.syncBtn(page); if ((await b.getAttribute("aria-pressed")) !== "true" && await b.isEnabled()) await b.click(); };
    const syncOff = async () => { const b = S.syncBtn(page); if ((await b.getAttribute("aria-pressed")) === "true") await b.click(); };

    // phases: "wide" (every channel of the three wide recordings and the narrow one) and "narrow" (two channels of two recordings)
    let phase = "none";
    const toWide = async () => { await syncOff(); for (const st of STATIONS) { await clickAll(st, "Hide all"); await clickAll(st, "Show all"); } await syncOn(); phase = "wide"; };
    const toNarrow = async () => {
      await syncOff();
      for (const st of STATIONS) await clear(st);
      await toggle("STN_W1", "A00"); await toggle("STN_W1", "A01"); await toggle("STN_W2", "B00"); await toggle("STN_W2", "B01");
      await syncOn(); phase = "narrow";
    };
    const reload = async () => {                                                        // after a workspace reset the recordings are uploaded again
      await page.locator("#mainNavRecordingDetailsBtn").click();
      for (const { item, channels } of REC) await H.upload(page, item, channels, []);
      await page.locator("#mainNavTablePageBtn").click();
      await expect(page.locator("#pageTable")).toBeVisible();
      await page.locator("#wwTpSidebar [data-hcg-expand='all']").click();
    };
    await toWide();
    await settle();

    // a timestamp the Apply / Go to Time inputs accept: the table's own date (the header says it) and the time of a row
    const rowTime = async () => page.evaluate(() => {
      const section = document.querySelector("#wwTpWorkspace > section.ww-tp-table[data-sync-group]");
      if (!section) return null;
      const rows = Array.from(section.querySelectorAll("tbody tr.ww-tp-row"));
      const tr = rows[Math.floor(rows.length / 2)];
      const sub = section.querySelector('thead th[data-column="timestamp"] .ww-tp-col-sub');
      const date = sub && /\d{4}-\d{2}-\d{2}/.exec(sub.textContent);
      return tr && tr.firstElementChild.textContent ? { row: Number(tr.getAttribute("data-row")), time: (date ? date[0] + " " : "") + tr.firstElementChild.textContent } : null;
    });
    const operations = {
      vertical: async () => { await scrollTarget().evaluate((el, f) => { el.scrollTop = f * (el.scrollHeight - el.clientHeight); }, rnd()); },
      horizontal: async () => { await scrollTarget().evaluate((el, f) => { el.scrollLeft = f * (el.scrollWidth - el.clientWidth); }, rnd()); },
      combined: async () => { const f = [rnd(), rnd()]; await scrollTarget().evaluate((el, g) => { el.scrollTop = g[0] * (el.scrollHeight - el.clientHeight); el.scrollLeft = g[1] * (el.scrollWidth - el.clientWidth); }, f); },
      wheel: async () => { await scrollTarget().hover(); for (let k = 0; k < 12; k += 1) { await page.mouse.wheel((rnd() - 0.5) * 900, (rnd() - 0.3) * 900); await page.waitForTimeout(16); } },
      channel: async () => { const i = Math.floor(rnd() * 3); const name = ["A", "B", "C"][i] + String(Math.floor(rnd() * 48)).padStart(2, "0"); await toggle(STATIONS[i], name); await page.waitForTimeout(rnd() < 0.5 ? 40 : 250); },
      participant: async () => { const st = "STN_N1"; await clickAll(st, (await groupButtons(st, "Hide all").count()) ? "Hide all" : "Show all"); await page.waitForTimeout(200); },
      sync: async () => { await S.syncBtn(page).click(); await page.waitForTimeout(250); await S.syncBtn(page).click(); await page.waitForTimeout(100); },
      navigate: async () => { await page.locator("#mainNavWaveformBtn").click(); await page.waitForTimeout(rnd() < 0.5 ? 60 : 400); await page.locator("#mainNavTablePageBtn").click(); await expect(page.locator("#pageTable")).toBeVisible(); },
      range: async () => {
        const sync = syncTable();
        if (!(await sync.count())) return;
        const first = await rowTime(); await operations.vertical(); await page.waitForTimeout(150); const second = await rowTime();
        const [a, b] = first && second && first.row > second.row ? [second, first] : [first, second];          // From must not be after To, or Apply stays disabled (as it should)
        if (a && b && a.row !== b.row) { await sync.locator('.ww-tp-table-toolbar [data-role="from"]').fill(a.time); await sync.locator('.ww-tp-table-toolbar [data-role="to"]').fill(b.time); await sync.locator('.ww-tp-table-toolbar [data-action="apply"]').click(); await page.waitForTimeout(300); }
        if (a && rnd() < 0.5) { await sync.locator('.ww-tp-table-toolbar [data-action="goto"]').click(); await sync.locator('[data-role="goto-input"]').fill(a.time); await sync.locator('[data-action="goto-go"]').click(); await page.waitForTimeout(200); }
        const reset = sync.locator('.ww-tp-table-toolbar [data-action="reset"]');
        if (await reset.isEnabled()) await reset.click();                                  // Reset is disabled while no range is applied, which is correct
      },
      interrupt: async () => { await syncOff(); await S.syncBtn(page).click(); await page.waitForTimeout(rnd() * 60); if (rnd() < 0.5) await S.syncBtn(page).click(); else await toggle("STN_W1", "A07"); },
      source: async () => {
        await page.locator("#mainNavRecordingDetailsBtn").click();
        await H.upload(page, EXTRA.item, EXTRA.channels, []);
        await page.locator("#mainNavTablePageBtn").click(); await expect(page.locator("#pageTable")).toBeVisible();
        await page.locator("#wwTpSidebar [data-hcg-expand='all']").click();
        await toggle("STN_X1", "E00"); await page.waitForTimeout(400);
        const id = await sidebar("STN_X1").getAttribute("data-source-id");
        await page.evaluate((sid) => performRemoveSource(sid), id);
        await page.waitForTimeout(300);
      },
    };
    const weights = [["vertical", 0.22], ["horizontal", 0.12], ["combined", 0.12], ["wheel", 0.06], ["channel", 0.08], ["participant", 0.05], ["sync", 0.06], ["navigate", 0.06], ["range", 0.07], ["interrupt", 0.03], ["source", 0.02]];
    const only = process.env.TABLE_S5C_SOAK_ONLY;
    const pick = () => { if (only) return only; let r = rnd(); for (const [name, w] of weights) { if (r < w) return name; r -= w; } return "vertical"; };

    const probe = (minute) => page.evaluate(() => {
      const snap = wwTpSyncSnapshot();
      const sync = document.querySelector("#wwTpWorkspace > section.ww-tp-table[data-sync-group]");
      const any = sync || document.querySelector("#wwTpWorkspace > section.ww-tp-table:not([hidden])");
      const grid = any ? wwTpGridState(any.getAttribute("data-table-id")) : null;
      return {
        dom: document.getElementsByTagName("*").length, controllers: snap.controllers.length, retained: snap.retained.length, mode: snap.mode, stores: wwTpData.stores.size, data: wwTpDataStats(),
        sections: document.querySelectorAll("#wwTpWorkspace > section.ww-tp-table").length, sync_sections: document.querySelectorAll("#wwTpWorkspace > section.ww-tp-table[data-sync-group]").length,
        logical_columns: any ? Number(any.getAttribute("data-column-count")) : 0, rendered_rows: any ? any.querySelectorAll("tbody tr.ww-tp-row").length : 0,
        rendered_columns: any ? any.querySelectorAll("thead th.ww-tp-col--channel").length : 0, rendered_cells: any ? any.querySelectorAll("tbody tr.ww-tp-row td").length : 0, grid_run: grid && grid.columnRun || null,
      };
    });

    const started = Date.now();
    const series = [];
    let nextProbe = 0, nextPhase = 6 * 60000, nextReset = 15 * 60000, count = 0;
    while (Date.now() - started < SOAK_MIN * 60000) {
      const elapsed = Date.now() - started;
      if (elapsed >= nextPhase) { nextPhase += 6 * 60000; try { if (phase === "wide") await toNarrow(); else await toWide(); ops.set("phase", (ops.get("phase") || 0) + 1); } catch (e) { fail("phase", e); } }
      if (elapsed >= nextReset) {
        nextReset += 15 * 60000;
        try { await page.evaluate(() => resetToNewWorkspace()); await reload(); await toWide(); ops.set("reset", (ops.get("reset") || 0) + 1); } catch (e) { fail("reset", e); }
      }
      const name = pick();
      try { await operations[name](); ops.set(name, (ops.get(name) || 0) + 1); } catch (e) { fail(name, e); }
      count += 1;
      if (elapsed >= nextProbe) {
        nextProbe += 60000;
        try { await settle(200); } catch (e) { fail("settle", e); }
        try {
          const p = await probe();
          const b = backendMemory();
          const sample = { minute: Math.round((Date.now() - started) / 60000), phase, ops: count, heap: await heap(client), ...p, outstanding: t.outstanding, table_requests: t.tableRequests, eligibility_requests: t.eligibility, window_requests: t.window,
            page_errors: t.errors.length, console_errors: t.consoleErrors.length, backend_5xx: t.backendErrors, failed_interactions: Array.from(failures.values()).reduce((a, v) => a + v, 0), index: { ...t.index }, backend: b };
          series.push(sample);
          X.emit(FILE, { benchmark: "soak_probe", ...sample });
        } catch (e) { fail("probe", e); }
      }
    }
    await settle(500).catch(() => {});

    // ---- the final state is still exact: an independent table of one wide recording against the generator's own values
    await page.locator("#mainNavTablePageBtn").click();
    await syncOff();
    for (const st of STATIONS) await clear(st);
    await toggle("STN_W1", "A03");
    const finalTable = page.locator("#wwTpWorkspace > section.ww-tp-table:not([hidden])").first();
    await expect(finalTable).toHaveAttribute("data-state", "ready", { timeout: 30000 });
    await finalTable.locator(".ww-tp-table-scroll").evaluate((el) => { el.scrollTop = 0; el.scrollLeft = 0; });
    await expect(finalTable.locator('tbody tr[data-row="0"]')).toHaveCount(1, { timeout: 30000 });
    await expect(finalTable.locator("tbody td.ww-tp-cell--loading")).toHaveCount(0, { timeout: 30000 });
    const sine = (c, row, rate) => Math.round(Math.sin(2 * Math.PI * c.frequencyHz * (row / rate) + (c.phaseShiftRad || 0)) * 30000) * (c.amplitude / 30000);
    const finalRows = await page.evaluate(() => Array.from(document.querySelectorAll("#wwTpWorkspace > section.ww-tp-table:not([hidden]) tbody tr.ww-tp-row")).slice(0, 5).map((tr) => ({ row: Number(tr.getAttribute("data-row")), text: tr.children[1].textContent })));
    const finalExact = finalRows.length > 0 && finalRows.every((r) => r.text === String(sine(REC[0].channels[3], r.row, 2000)));

    const tail = series.filter((s) => s.minute >= 6);
    const slope = (key, pick2 = (s) => s[key]) => {
      const rows = tail.filter((s) => pick2(s) != null);
      if (rows.length < 3) return null;
      const xs = rows.map((s) => s.minute), ys = rows.map((s) => pick2(s));
      const mx = xs.reduce((a, b) => a + b, 0) / xs.length, my = ys.reduce((a, b) => a + b, 0) / ys.length;
      const den = xs.reduce((a, x) => a + (x - mx) ** 2, 0) || 1;
      return xs.reduce((a, x, i) => a + (x - mx) * (ys[i] - my), 0) / den;
    };
    X.emit(FILE, { benchmark: "soak_summary", minutes: SOAK_MIN, operations: count, by_operation: Object.fromEntries(ops), failed_interactions: Object.fromEntries(failures), samples: series.length,
      page_errors: t.errors, console_errors: t.consoleErrors.slice(0, 10), backend_5xx: t.backendErrors, table_requests: t.tableRequests, index: t.index,
      slope_per_minute_after_warmup: { heap_bytes: slope("heap"), dom_nodes: slope("dom"), cached_cells: slope("data", (s) => s.data.cells), backend_private_bytes: slope("backend", (s) => s.backend.private_bytes) },
      final_values_exact: finalExact, final_rows: finalRows });
    expect(t.errors, "no page error during the soak").toEqual([]);
    expect(t.backendErrors, "no backend 5xx during the soak").toBe(0);
    expect(finalExact, "the final state still shows the generator's values").toBe(true);
  });
});

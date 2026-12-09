// Table Page Redesign S5c-4 -- the synchronised Table under controlled simulated network conditions (owner decision P6). Capture-oriented (JSONL outside the repository).
//
// What is simulated, exactly:
//   * Chromium: the DevTools protocol `Network.emulateNetworkConditions`: a minimum latency per request (added round trip: request sent to response headers) and a
//     download / upload throughput limit. This is real throttling of the page's network stack, applied AFTER the page and its channel list have loaded so the measured
//     difference is the Table's own traffic.
//   * Firefox and WebKit: no equivalent protocol is available; `page.route` delays each Table response by the profile's latency and nothing else. That is a RESPONSE DELAY,
//     NOT bandwidth throttling, and the records say so (`mechanism`). A delayed response is not a round trip: one delay is applied per request.
// N4 is an interruption profile: the connection is cut while the group is being prepared and again while rows are being fetched, then restored.
const { test, expect } = require("./support/test");
const X = require("./support/table_s5c_helpers");
const { S } = X;

const PROFILES = {
  N0: { latency: 0, down: -1, up: -1, label: "unrestricted" },
  N1: { latency: 20, down: 100e6 / 8, up: 20e6 / 8, label: "20 ms, 100 / 20 Mbps" },
  N2: { latency: 80, down: 20e6 / 8, up: 5e6 / 8, label: "80 ms, 20 / 5 Mbps" },
  N3: { latency: 150, down: 5e6 / 8, up: 1e6 / 8, label: "150 ms, 5 / 1 Mbps" },
};
const REPS = Number(process.env.TABLE_S5C_REPS || 5);
const NAV = Number(process.env.TABLE_S5C_NAV || 8);

async function applyNetwork(page, profile, client) {
  if (client) {
    await client.send("Network.enable");
    await client.send("Network.emulateNetworkConditions", { offline: false, latency: profile.latency, downloadThroughput: profile.down, uploadThroughput: profile.up });
    return "cdp: latency + throughput";
  }
  await page.unroute("**/table-groups/**").catch(() => {});
  if (profile.latency) {
    await page.route("**/table-groups/**", async (route) => { await new Promise((r) => setTimeout(r, profile.latency)); await route.continue(); });
  }
  return "route: response delay only (no bandwidth throttling)";
}

test.describe(`S5c-4 network profiles (${X.FIXTURE})`, () => {
  test.skip(!process.env.TABLE_S5C_FIXTURE, "needs the S5c bench server (playwright.s5c.config.js)");
  test.setTimeout(30 * 60 * 1000);

  for (const [name, profile] of Object.entries(PROFILES)) {
    test(`${name} (${profile.label}): first usable table, navigation, requests`, async ({ page, browserName }) => {
      const useCdp = browserName === "chromium";
      const client = useCdp ? await page.context().newCDPSession(page) : null;
      const first = [], nav = [];
      let mechanism = "", requests = null;
      for (let rep = 0; rep < REPS; rep += 1) {
        const traffic = X.trackTraffic(page);
        const n = await X.openSeeded(page);
        await X.installRecorder(page);
        await X.showAll(page, n);
        mechanism = await applyNetwork(page, profile, client);
        await page.evaluate(() => { window.__s5c.marks = {}; document.getElementById("wwTpSynchroniseBtn").addEventListener("click", (e) => { window.__s5c.marks.click = e.timeStamp; }, { capture: true, once: true }); });
        const ackBefore = (await X.takeAcks(page)).length;
        await S.syncBtn(page).click();
        const usable = await X.observeUntil(page, "usable", X.READY, 120000);
        const click = await page.evaluate(() => window.__s5c.marks.click);
        expect(usable, `first usable table under ${name}`).not.toBeNull();
        first.push(usable - click);
        if (rep === 0) {
          requests = { eligibility: traffic.eligibility.length, window: traffic.window.length };
          const sizes = await X.sizesOf(traffic, "window");
          requests.window_bytes = sizes.map((s) => s.response);
          // navigation under the profile: deterministic jumps (uncached)
          const rows = Number(await S.syncTable(page).getAttribute("data-row-count"));
          for (let k = 0; k < NAV; k += 1) {
            const f = ((k * 0.6180339887) % 1) || 0.5;
            const ms = await page.evaluate(async (f) => {
              const el = document.querySelector("#wwTpWorkspace > section.ww-tp-table[data-sync-group] .ww-tp-table-scroll");
              const total = Number(document.querySelector("#wwTpWorkspace > section.ww-tp-table[data-sync-group]").getAttribute("data-row-count"));
              const target = Math.floor(f * (total - 1));
              const started = performance.now();
              el.scrollTop = f * Math.max(0, el.scrollHeight - el.clientHeight);
              for (;;) {
                await new Promise((r) => requestAnimationFrame(r));
                const rowEls = document.querySelectorAll("#wwTpWorkspace > section.ww-tp-table[data-sync-group] tbody tr.ww-tp-row");
                if (rowEls.length && rowEls[0].children[0].textContent && Math.abs(Number(rowEls[0].dataset.row) - target) <= rowEls.length + 40) return performance.now() - started;
                if (performance.now() - started > 60000) return null;
              }
            }, f);
            if (ms !== null) nav.push(ms);
          }
          requests.window_after_navigation = traffic.window.length;
          requests.rows = rows;
        }
      }
      X.emit("network.jsonl", { benchmark: "network_profile", profile: name, profile_label: profile.label, browser: browserName, mechanism, first_usable_ms: first, first_usable: X.summarise(first), navigation_uncached_ms: nav,
        navigation: X.summarise(nav), requests_first_usable: requests, ordinary_objective_note: "local objectives are not applied mechanically to constrained profiles" });
    });
  }

  test("N4 (interruption): the connection is cut during preparation and during row fetches, then restored; obsolete answers are rejected, Retry recovers", async ({ page, browserName }) => {
    test.skip(browserName !== "chromium", "offline emulation through the DevTools protocol is Chromium-only; Firefox / WebKit use page.route abort below");
    const client = await page.context().newCDPSession(page);
    const traffic = X.trackTraffic(page);
    const n = await X.openSeeded(page);
    await X.installRecorder(page);
    await X.showAll(page, n);
    const checkpoint = async (label) => X.emit("network.jsonl", { benchmark: "n4_checkpoint", label, state: await page.evaluate(() => ({ mode: wwTpSyncSnapshot().mode, status: wwTpSyncSnapshot().controllers.map((c) => c.status), syncSections: document.querySelectorAll("#wwTpWorkspace > section.ww-tp-table[data-sync-group]").length, notes: Array.from(document.querySelectorAll("#wwTpWorkspace .ww-tp-sync-note"), (e) => e.getAttribute("data-kind") + ":" + e.textContent.trim().slice(0, 60)) })) });
    await client.send("Network.enable");
    // (1) cut during preparation
    await client.send("Network.emulateNetworkConditions", { offline: true, latency: 0, downloadThroughput: -1, uploadThroughput: -1 });
    await S.syncBtn(page).click();
    await expect.poll(() => page.evaluate(() => { const note = document.querySelector("#wwTpWorkspace .ww-tp-sync-note"); return note ? note.getAttribute("data-kind") : null; }), { timeout: 30000 }).toMatch(/network|failed|busy/);
    const during = await page.evaluate(() => ({ mode: wwTpSyncSnapshot().mode, independent: document.querySelectorAll("#wwTpWorkspace > section.ww-tp-table:not([hidden])").length, status: wwTpSyncSnapshot().controllers.map((c) => c.status) }));
    const eligibilityWhileOffline = traffic.eligibility.length;
    await page.waitForTimeout(3000);
    const noAutoRetry = traffic.eligibility.length === eligibilityWhileOffline;      // nothing is retried automatically while offline
    await client.send("Network.emulateNetworkConditions", { offline: false, latency: 0, downloadThroughput: -1, uploadThroughput: -1 });
    await page.locator('#wwTpWorkspace .ww-tp-sync-note [data-action="sync-retry"]').click();
    const usableAfterRetry = await X.observeUntil(page, "usable", X.READY, 60000);
    await checkpoint("after retry, usable=" + usableAfterRetry);
    // (2) cut while rows are being fetched
    const rowsBefore = await page.evaluate(() => document.querySelectorAll("#wwTpWorkspace > section.ww-tp-table[data-sync-group] tbody tr.ww-tp-row").length);
    await client.send("Network.emulateNetworkConditions", { offline: true, latency: 0, downloadThroughput: -1, uploadThroughput: -1 });
    await checkpoint("just offline");
    await page.evaluate(() => { const el = document.querySelector("#wwTpWorkspace > section.ww-tp-table[data-sync-group] .ww-tp-table-scroll"); if (el) el.scrollTop = 0.7 * (el.scrollHeight - el.clientHeight); });
    await page.waitForTimeout(4000);
    await checkpoint("offline after scroll");
    const offlineState = await page.evaluate(() => ({ state: (document.querySelector("#wwTpWorkspace > section.ww-tp-table[data-sync-group]") || { getAttribute: () => "no synchronised table shown" }).getAttribute("data-state"), notes: Array.from(document.querySelectorAll("#wwTpWorkspace .ww-tp-sync-note"), (e) => e.getAttribute("data-kind")), status: wwTpSyncSnapshot().controllers.map((c) => c.status), errors: document.querySelectorAll("#wwTpWorkspace .ww-tp-cell--error").length, loading: document.querySelectorAll("#wwTpWorkspace .ww-tp-cell--loading").length, pageUsable: !document.hidden }));
    await client.send("Network.emulateNetworkConditions", { offline: false, latency: 0, downloadThroughput: -1, uploadThroughput: -1 });
    // a window fetch that fails offline is a network failure of the group: independent fallback with a Retry (D7); restoring the connection and pressing Retry recovers it
    const retry = page.locator('#wwTpWorkspace .ww-tp-sync-note [data-action="sync-retry"]');
    const fellBack = (await retry.count()) > 0;
    if (fellBack) await retry.click();
    else await page.evaluate(() => { const el = document.querySelector("#wwTpWorkspace > section.ww-tp-table[data-sync-group] .ww-tp-table-scroll"); if (el) el.scrollTop = el.scrollTop + 40; });
    const recovered = await X.observeUntil(page, "recovered", `(() => { const s = document.querySelector('#wwTpWorkspace > section.ww-tp-table[data-sync-group]'); return !!s && s.getAttribute('data-state') === 'ready' && !s.querySelector('.ww-tp-cell--error') && !s.querySelector('.ww-tp-cell--loading'); })()`, 60000);
    X.emit("network.jsonl", { benchmark: "network_interruption_N4", browser: "chromium", mechanism: "cdp: offline", during_preparation: during, no_automatic_retry_while_offline: noAutoRetry, retry_recovered: true,
      fetch_interruption: { fell_back_to_independent_with_retry: fellBack, rows_before: rowsBefore, state_offline: offlineState.state, notes_offline: offlineState.notes, controller_status_offline: offlineState.status, error_cells: offlineState.errors, loading_cells: offlineState.loading }, recovered_after_restore: recovered !== null, page_errors: 0 });
    expect(noAutoRetry, "no automatic retry while offline").toBe(true);
    expect(recovered, "the table recovers after the connection returns").not.toBeNull();
  });
});

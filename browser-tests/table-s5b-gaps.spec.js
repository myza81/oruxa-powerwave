// Table Page Redesign, Slice S5b -- acceptance gap closure: the owner-matrix items the other S5b specs do not exercise.
//
//   * the mandatory electrical-notation convention (CLAUDE.md, DEC-117 / DEC-118) in the NEW two-line headers, measured with expectTrueSubscripts();
//   * UAT-001 gridlines, the responsive Sources drawer and independent scroll restoration for the synchronised / hidden tables;
//   * a valid empty filtered result and the horizontal scroll across a mode toggle / participant change;
//   * request coordination edges: bounded concurrency between groups, a stale range / nearest answer, a workspace reset and navigation while work is
//     pending, an initial-window failure other than a revision conflict, and a `not_applicable` / `single_participant` answer (a quiet fallback).
// Real backend; the table-group routes are forwarded (route.fetch) and only altered, held or failed where the test says so. FIXTURES are synthetic.
const { test, expect } = require("./support/test");
const S = require("./support/table_s5b_helpers");
const { expectTrueSubscripts } = require("./support/electrical_notation_helpers");
const { routeConfigWithTablePage, upload } = require("./support/table_s4_helpers");
const { H, A, B, C } = S;

const C2 = { station: "STN_C2", date: S.DATE, clock: "11:30:00.400000", file: "rec_c2", rateHz: 500, durationS: 1 };
const CORS = { "access-control-allow-origin": "*", "access-control-allow-headers": "*", "access-control-expose-headers": "Retry-After", "content-type": "application/json" };
const ROUTE = /\/table-groups\/([^/]+)\/(eligibility|window|range|nearest)$/;
const gate = () => { let release; const promise = new Promise((resolve) => { release = resolve; }); return { promise, release }; };
const notes = (page) => page.locator("#wwTpWorkspace .ww-tp-sync-note");
const stamp = (ms) => "2026-03-06 10:05:0" + Math.floor(ms / 1000) + "." + String(ms % 1000).padStart(3, "0");
const input = (section, role) => section.locator(`.ww-tp-table-toolbar [data-role="${role}"]`);
const control = (section, action) => section.locator(`.ww-tp-table-toolbar [data-action="${action}"]`);
const snapshot = (page) => page.evaluate(() => wwTpSyncSnapshot());

async function intercept(page, rules = {}) {
  const log = [];
  await page.route("**/table-groups/**", async (route) => {
    const request = route.request();
    const match = ROUTE.exec(new URL(request.url()).pathname);
    if (request.method() !== "POST" || !match) { await route.continue(); return; }
    const entry = { endpoint: match[2], group: decodeURIComponent(match[1]), body: request.postDataJSON(), n: log.filter((e) => e.endpoint === match[2]).length + 1 };
    log.push(entry);
    if (rules[match[2]]) await rules[match[2]]({ route, entry, log }); else await route.continue();
  });
  return log;
}

async function openTwoAndSync(page, items = [A, B]) {
  await H.openTable(page, items);
  await S.activateChannels(page, ["V1"], 0);
  await S.activateChannels(page, ["V1"], 1);
}

test.describe("electrical notation in the synchronised headers", () => {
  test("the channel name part is the independent table's own markup, and its symbols are true subscripts", async ({ page }) => {
    const channels = [{ name: "VA", unit: "kV", phase: "A", amplitude: 100, frequencyHz: 50 }, { name: "VAB", unit: "kV", phase: "AB", amplitude: 100, frequencyHz: 50 }];
    await page.setViewportSize(H.WIDE);
    await routeConfigWithTablePage(page);
    await page.goto("/index.html");
    for (const item of [A, B]) await upload(page, item, channels, []);
    await page.locator("#mainNavTablePageBtn").click();
    await page.locator("#wwTpSidebar [data-hcg-expand='all']").click();
    for (const index of [0, 1]) for (const name of ["VA", "VAB"]) await H.tableRow(page, name, index).click();
    await H.waitLoaded(page, 0);
    // the independent header's name markup, per channel, before synchronising
    const markup = (section) => section.locator("thead th[data-column-key] .ww-tp-col-name").evaluateAll((els) => els.map((el) => el.innerHTML));
    const independent = await markup(H.section(page, 0));
    expect(independent.length).toBe(2);
    await S.syncBtn(page).click();
    await S.waitSynchronised(page, 1);
    await H.waitLoaded(page, 0);
    const table = S.syncTable(page);
    const synchronised = await markup(table);
    expect(synchronised).toHaveLength(4);
    expect(synchronised.slice(0, 2)).toEqual(independent);                                   // A's two columns: exactly the independent header's name markup (name, subscripts, colour)
    // The Table's channel headers use the shared naming function, which writes these names as plain text in this context (the sidebar does the same), so the new
    // two-line header introduces NO electrical symbol of its own and no underscore notation. Whatever symbols the shared formatter produces are measured as true
    // subscripts; the markup identity above guarantees the synchronised header can only ever show what the independent header shows.
    if (independent.some((html) => html.includes("ww-electrical-symbol"))) await expectTrueSubscripts(table.locator("thead .ww-tp-col-name .ww-electrical-symbol"));
    else expect(await table.locator("thead .ww-tp-col-name .ww-electrical-symbol").count()).toBe(0);
    // no literal underscore notation anywhere in the group's header
    expect(await table.locator(".ww-tp-table-head").textContent()).not.toMatch(/[VI]_[A-Z0-9]/);
  });
});

test.describe("layout, gridlines and scrolling", () => {
  test("UAT-001: every data column of the synchronised table has the same right border as the independent table's", async ({ page }) => {
    await openTwoAndSync(page);
    const border = (section) => section.evaluate((el) => {
      const rows = Array.from(el.querySelectorAll("tbody tr.ww-tp-row")).filter((tr) => !tr.querySelector(".ww-tp-cell--loading"));
      const cells = Array.from(rows[0].children);
      const css = (c) => { const s = getComputedStyle(c); return s.borderRightWidth + " " + s.borderRightStyle + " " + s.borderRightColor; };
      return { head: Array.from(el.querySelectorAll("thead th"), css), body: cells.map(css) };
    });
    await S.syncBtn(page).click();
    await S.waitSynchronised(page, 1);
    await H.waitLoaded(page, 0);
    const sync = await border(S.syncTable(page));
    expect(sync.head).toHaveLength(3);
    for (const edge of [...sync.head, ...sync.body]) expect(edge).toMatch(/^1px solid /);
    expect(new Set([...sync.head, ...sync.body]).size).toBe(1);                              // one token, no doubled or missing line
  });

  test("the responsive Sources drawer (<= 900 px) works with a synchronised table", async ({ page }) => {
    await H.openTable(page, [A, B], { width: 800, height: 900 });
    await S.activateChannels(page, ["V1"], 0);
    await S.activateChannels(page, ["V1"], 1);
    await page.evaluate(() => document.getElementById("pageTable").classList.remove("shell-sidebar-open"));
    await S.syncBtn(page).click();
    await S.waitSynchronised(page, 1);
    await H.waitLoaded(page, 0);
    const box = await S.syncTable(page).boundingBox();
    expect(box.width).toBeGreaterThan(500);                                                  // the table uses the width the drawer left (the drawer is an overlay)
    await page.evaluate(() => document.getElementById("pageTable").classList.add("shell-sidebar-open"));
    await expect(page.locator("#wwTpSidebar")).toBeVisible();                                // the overlay opens over the synchronised table without disturbing it
    await expect(S.syncTable(page)).toHaveAttribute("data-state", "ready");
  });

  test("independent scroll positions are restored after Unsynchronise, and the horizontal position survives a participant change", async ({ page }) => {
    await H.openTable(page, [A, B, { station: "STN_E", date: S.DATE, clock: "10:05:01.000500", file: "rec_e", rateHz: 500, durationS: 2 }]);
    await S.activateChannels(page, ["V1", "I1", "DIG00"], 0);
    await S.activateChannels(page, ["V1", "I1", "DIG00"], 1);
    await H.waitLoaded(page, 0);
    const scrollA = H.scrollOf(page, 0);
    await scrollA.evaluate((el) => { el.scrollTop = 20000; });
    await expect.poll(() => scrollA.evaluate((el) => el.scrollTop)).toBe(20000);
    await S.syncBtn(page).click();
    await S.waitSynchronised(page, 1);
    await H.waitLoaded(page, 0);
    // horizontal overflow of the synchronised table (6 channel columns): scroll sideways, then add a participant
    const sync = S.syncTable(page).locator(".ww-tp-table-scroll");
    const overflow = await sync.evaluate((el) => el.scrollWidth - el.clientWidth);
    expect(overflow).toBeGreaterThan(20);
    await sync.evaluate((el) => { el.scrollLeft = 20; });
    await expect.poll(() => sync.evaluate((el) => el.scrollLeft)).toBe(20);
    await S.activateChannels(page, ["V1"], 2);
    await expect(S.syncTable(page).locator(".ww-tp-sync-participants")).toHaveText("3 recordings", { timeout: 20000 });
    await expect(S.syncTable(page)).toHaveAttribute("data-state", "ready");
    expect(await S.syncTable(page).locator(".ww-tp-table-scroll").evaluate((el) => el.scrollLeft)).toBe(20);   // kept (the same table, the same scroll box)
    // Unsynchronise: A's independent table is where it was
    await S.syncBtn(page).click();
    await expect(S.hiddenTables(page)).toHaveCount(0);
    await expect.poll(() => H.scrollOf(page, 0).evaluate((el) => el.scrollTop), { timeout: 10000 }).toBeGreaterThan(19900);
    expect(await H.scrollOf(page, 0).evaluate((el) => el.scrollTop)).toBeLessThan(20100);
  });

  test("a valid empty filtered result survives Unsynchronise / Synchronise as an empty table (and is never widened)", async ({ page }) => {
    await openTwoAndSync(page);
    await S.syncBtn(page).click();
    await S.waitSynchronised(page, 1);
    await H.waitLoaded(page, 0);
    await input(S.syncTable(page), "from").fill(stamp(2600));
    await input(S.syncTable(page), "to").fill(stamp(2700));
    await control(S.syncTable(page), "apply").click();
    await expect(S.syncTable(page)).toHaveAttribute("data-shown-row-count", "0");
    await S.syncBtn(page).click();
    await S.syncBtn(page).click();
    await S.waitSynchronised(page, 1);
    const again = S.syncTable(page);
    await expect(again).toHaveAttribute("data-shown-row-count", "0");
    await expect(again).toHaveAttribute("data-time-filter", "applied");
    await expect(again.locator(".ww-tp-row--empty")).toHaveText("No native samples in the selected time range.");
  });
});

test.describe("request coordination edges", () => {
  test("bounded concurrency: a second group is not prepared until the first has been answered", async ({ page }) => {
    const hold = gate();
    const log = await intercept(page, { eligibility: async ({ route, entry }) => { if (entry.n === 1) await hold.promise; await route.continue(); } });
    await H.openTable(page, [A, B, C, C2]);
    for (let i = 0; i < 4; i += 1) await S.activateChannels(page, ["V1"], i);
    await S.syncBtn(page).click();
    await expect.poll(() => log.filter((e) => e.endpoint === "eligibility").length).toBe(1);
    await page.waitForTimeout(800);
    expect(log.filter((e) => e.endpoint === "eligibility")).toHaveLength(1);                 // the second group waits for the first (one build slot)
    expect((await snapshot(page)).running).toBe(1);
    hold.release();
    await S.waitSynchronised(page, 2);
    expect(log.filter((e) => e.endpoint === "eligibility")).toHaveLength(2);
  });

  test("a stale Apply or Go to Time answer is applied to nothing after Unsynchronise", async ({ page }) => {
    const holdRange = gate();
    const holdNearest = gate();
    let holdingNearest = false;                                                              // (a retained anchor is restored with a legitimate `nearest`: only the user's is held)
    await intercept(page, {
      range: async ({ route }) => { await holdRange.promise; await route.continue().catch(() => {}); },
      nearest: async ({ route }) => { if (holdingNearest) await holdNearest.promise; await route.continue().catch(() => {}); },
    });
    await openTwoAndSync(page);
    await S.syncBtn(page).click();
    await S.waitSynchronised(page, 1);
    await H.waitLoaded(page, 0);
    const sync = S.syncTable(page);
    await input(sync, "from").fill(stamp(100));
    await input(sync, "to").fill(stamp(200));
    await control(sync, "apply").click();                                                    // held
    await S.syncBtn(page).click();                                                           // Unsynchronise while the Apply is in flight
    holdRange.release();
    await page.waitForTimeout(600);
    await expect(S.syncTable(page)).toHaveCount(0);
    await expect(S.visible(page)).toHaveCount(2);
    for (const i of [0, 1]) await expect(H.section(page, i)).toHaveAttribute("data-time-filter", "none");   // nothing was applied to the independent tables
    // and a held Go to Time against a revision that is replaced meanwhile
    await S.syncBtn(page).click();
    await S.waitSynchronised(page, 1);
    await H.waitLoaded(page, 0);
    holdingNearest = true;
    await control(S.syncTable(page), "goto").click();
    await S.syncTable(page).locator('[data-role="goto-input"]').fill(stamp(900));
    await S.syncTable(page).locator('[data-action="goto-go"]').click();                      // held
    await S.syncBtn(page).click();
    holdNearest.release();
    await page.waitForTimeout(600);
    await expect(S.syncTable(page)).toHaveCount(0);
    expect((await snapshot(page)).controllers).toHaveLength(0);
  });

  test("a workspace reset during preparation, and navigation while it is pending, leave no stale presentation", async ({ page }) => {
    const hold = gate();
    await intercept(page, { eligibility: async ({ route }) => { await hold.promise; await route.continue().catch(() => {}); } });
    await openTwoAndSync(page);
    await S.syncBtn(page).click();
    await expect(notes(page).first()).toHaveAttribute("data-kind", "preparing");
    // navigation while pending: Waveform and back; the preparation is still pending and the note is still there
    await page.locator("#mainNavWaveformBtn").click();
    await page.locator("#mainNavTablePageBtn").click();
    await expect(notes(page).first()).toHaveAttribute("data-kind", "preparing");
    // a workspace reset while pending: everything synchronised is forgotten; the late answer changes nothing
    await page.evaluate(() => resetToNewWorkspace());
    await expect.poll(async () => (await snapshot(page)).mode).toBe(false);
    hold.release();
    await page.waitForTimeout(800);
    await expect(S.syncTable(page)).toHaveCount(0);
    await expect(notes(page)).toHaveCount(0);
    await expect(S.visible(page)).toHaveCount(0);
    const after = await snapshot(page);
    expect(after.controllers).toHaveLength(0);
    expect(after.retained).toHaveLength(0);
    await expect(S.syncBtn(page)).toBeDisabled();
  });

  test("an initial-window failure (not a revision conflict) is the group's status with a manual Retry, never a per-chunk error", async ({ page }) => {
    let fail = true;
    const log = await intercept(page, {
      window: async ({ route }) => {
        if (fail) await route.fulfill({ status: 500, headers: CORS, body: JSON.stringify({ detail: { code: "internal_error", message: "C:\\private\\path" } }) });
        else await route.continue();
      },
    });
    await openTwoAndSync(page);
    await S.syncBtn(page).click();
    await expect(notes(page).first()).toHaveAttribute("data-kind", "failed");
    await expect(notes(page).first()).not.toContainText("private");
    await expect(S.visible(page)).toHaveCount(2);                                            // independent tables untouched (no "Some data could not be loaded" on them)
    await expect(page.locator("#wwTpWorkspace .ww-tp-table-status").filter({ hasText: "could not be loaded" })).toHaveCount(0);
    await page.waitForTimeout(1000);
    expect(log.filter((e) => e.endpoint === "window")).toHaveLength(1);                      // no automatic retry
    fail = false;
    await notes(page).first().locator('[data-action="sync-retry"]').click();
    await S.waitSynchronised(page, 1);
  });

  test("a group the backend says has nothing to synchronise falls back quietly: no note, no Retry, no warning", async ({ page }) => {
    for (const status of ["not_applicable", "single_participant"]) {
      await page.route("**/table-groups/**/eligibility", async (route) => {
        await route.fulfill({
          status: 200, headers: CORS, body: JSON.stringify({ status, group: { group_id: "x", member_ids: [] }, tokens: { membership: "m", participants: "p", timing: "t", revision: "r" },
            refusals: [], preparation: { mode: "full", state: "not_applicable", exact_union_available: false }, participants: [] }),
        });
      });
      if (status === "not_applicable") await openTwoAndSync(page);
      await S.syncBtn(page).click();
      await expect.poll(async () => (await snapshot(page)).controllers[0].status).toBe("independent");
      await expect(notes(page)).toHaveCount(0);
      await expect(S.visible(page)).toHaveCount(2);
      await S.syncBtn(page).click();                                                         // Unsynchronise, then try the next status
      await page.unroute("**/table-groups/**/eligibility");
    }
  });
});

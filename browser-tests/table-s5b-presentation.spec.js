// Table Page Redesign, Slice S5b -- presentation of synchronised tables: persistence of the global mode (D1), layout (D2), column identity (D3), mixed
// composition of several groups (D4) and numerical states (D5).
//
// Real backend wherever the engineering result matters. Where a state cannot be produced on demand by a synthetic COMTRADE file (a Time-of-Day group, a NaN or
// an infinity in a column) the answer of the real backend is altered in ONE well-defined place -- the `window` / `eligibility` JSON -- so the test exercises
// exactly what the frontend does with a backend that says so (the backend's own value-state contract is pinned by the backend tests). FIXTURES are synthetic.
const { test, expect } = require("./support/test");
const S = require("./support/table_s5b_helpers");
const { H, A, B, C } = S;

const C2 = { station: "STN_C2", date: S.DATE, clock: "11:30:00.400000", file: "rec_c2", rateHz: 500, durationS: 1 };    // shares C's group (overlaps it)
const F = { station: "STN_F", date: S.DATE, clock: "14:00:00.000000", file: "rec_f", rateHz: 1000, durationS: 1 };      // its own group
const D = { station: "STN_A", date: S.DATE, clock: "10:05:01.000000", file: "rec_d", rateHz: 250, durationS: 2 };       // same substation label as A, same group
const A2 = { station: "STN_A", date: S.DATE, clock: "10:05:00.000000", file: "rec_a2", rateHz: 500, durationS: 2 };     // same label AND trigger as A: only the file differs

const synchronise = async (page) => { await S.syncBtn(page).click(); await S.waitSynchronised(page, 1); };
const sections = (page) => S.visible(page).evaluateAll((els) => els.map((el) => ({ id: el.dataset.tableId, sync: el.dataset.syncGroup || null, number: el.dataset.syncNumber || null })));
const setZone = (page, zone) => page.evaluate((z) => { window.POWERWAVE_CONFIG.displayTimezone = z; wwTpTimeRefreshAll(); }, zone);

test.describe("D1 the global mode persists", () => {
  test("it survives Table / Waveform navigation, an empty selection and a source removal; a workspace reset turns it OFF", async ({ page }) => {
    await H.openTable(page, [A, B, C]);
    await S.activateChannels(page, ["V1"], 0);
    await S.activateChannels(page, ["V1"], 1);
    await synchronise(page);
    // navigation: Table -> Waveform -> Table
    await page.locator("#mainNavWaveformBtn").click();
    await expect(page.locator("#workspaceRow")).toBeVisible();
    await page.locator("#mainNavTablePageBtn").click();
    await expect(S.syncBtn(page)).toHaveText("Unsynchronise");
    await expect(S.syncTable(page)).toHaveCount(1);
    // removing every active channel keeps the mode ON; the empty state returns
    await S.activateChannels(page, ["V1"], 0);
    await S.activateChannels(page, ["V1"], 1);
    await expect(S.visible(page)).toHaveCount(0);
    await expect(page.locator("#wwTpWorkspace .ww-tp-empty")).toBeVisible();
    await expect(S.syncBtn(page)).toHaveText("Unsynchronise");
    expect(await page.evaluate(() => wwTpSyncSnapshot().mode)).toBe(true);
    // activating suitable channels again prepares the group on its own
    await S.activateChannels(page, ["V1"], 0);
    await S.activateChannels(page, ["V1"], 1);
    await S.waitSynchronised(page, 1);
    // a source removal: the pair is a single recording again (independent), the mode stays ON
    const target = await S.hiddenTables(page).nth(1).getAttribute("data-table-id");
    await page.evaluate((sid) => performRemoveSource(sid), target);
    await expect(S.syncTable(page)).toHaveCount(0);
    await expect(S.visible(page)).toHaveCount(1);
    await expect(S.syncBtn(page)).toHaveText("Unsynchronise");
    // a workspace reset starts OFF and forgets everything synchronised
    await page.evaluate(() => resetToNewWorkspace());
    await expect.poll(() => page.evaluate(() => wwTpSyncSnapshot().mode)).toBe(false);
    await expect(S.syncBtn(page)).toHaveText("Synchronise");
    expect(await page.evaluate(() => wwTpSyncSnapshot().controllers.length + wwTpSyncSnapshot().retained.length)).toBe(0);
  });

  test("a display-timezone change reformats the group's origin and rows without a new preparation and without changing the applied interval", async ({ page }) => {
    const requests = S.trackGroupRequests(page);
    await H.openTable(page, [A, B]);
    await S.activateChannels(page, ["V1"], 0);
    await S.activateChannels(page, ["V1"], 1);
    await synchronise(page);
    const table = S.syncTable(page);
    await H.waitLoaded(page, 0);
    await table.locator('.ww-tp-table-toolbar [data-role="from"]').fill("2026-03-06 10:05:00.100");
    await table.locator('.ww-tp-table-toolbar [data-role="to"]').fill("2026-03-06 10:05:00.110");
    await table.locator('.ww-tp-table-toolbar [data-action="apply"]').click();
    await expect(table).toHaveAttribute("data-shown-row-count", "11");
    const before = { eligibility: requests.eligibility.length, range: requests.range.length };
    const rowsBefore = await table.evaluate((el) => wwTpTimeSnapshot(el.dataset.tableId).applied.rowStart + ":" + wwTpTimeSnapshot(el.dataset.tableId).applied.rowEnd);
    await setZone(page, "UTC");                                                              // Kuala Lumpur is UTC+8: 10:05 there is 02:05 UTC
    await expect(table.locator(".ww-tp-sync-origin-value")).toHaveText("2026-03-06 02:05:00.000");
    await expect.poll(async () => (await S.renderedRows(table))[0].cells[0]).toBe("02:05:00.100");
    expect(await table.evaluate((el) => wwTpTimeSnapshot(el.dataset.tableId).applied.rowStart + ":" + wwTpTimeSnapshot(el.dataset.tableId).applied.rowEnd)).toBe(rowsBefore);
    expect(requests.eligibility.length).toBe(before.eligibility);                           // no new preparation: the same canonical interval, the same index
    expect(requests.range.length).toBe(before.range);
  });
});

test.describe("D2 layout reuses the S3 / S4 container", () => {
  test("one, two and many tables share the workspace exactly as independent tables do", async ({ page }) => {
    await H.openTable(page, [A, B, C, F]);
    for (let i = 0; i < 4; i += 1) await S.activateChannels(page, ["V1"], i);
    await synchronise(page);                                                                 // sync(A,B) + C + F
    await expect(S.workspace(page)).toHaveAttribute("data-table-count", "3");
    const box = (locator) => locator.boundingBox();
    const ws = await box(S.workspace(page));
    const first = await box(S.visible(page).nth(0));
    expect(first.height).toBeGreaterThan(ws.height / 2 - 20);                               // the half-height policy; three or more scroll in the workspace
    expect(first.width).toBeGreaterThan(ws.width - 40);
    for (const scroll of [S.syncTable(page).locator(".ww-tp-table-scroll")]) await expect(scroll).toBeVisible();   // independent scrolling inside the table
    // a single displayed table fills the workspace
    for (const i of [2, 3]) await S.activateChannels(page, ["V1"], i);
    await expect(S.workspace(page)).toHaveAttribute("data-table-count", "1");
    const one = await box(S.visible(page).nth(0));
    // the workspace's content box (its own padding excluded) is what a single table fills
    const inner = await S.workspace(page).evaluate((el) => { const cs = getComputedStyle(el); return el.clientHeight - parseFloat(cs.paddingTop) - parseFloat(cs.paddingBottom); });
    expect(Math.abs(one.height - inner)).toBeLessThan(3);
  });
});

test.describe("D3 column identity", () => {
  test("recordings that share a substation label are told apart, stably, and the header never relies on position", async ({ page }) => {
    await H.openTable(page, [A, D, A2, B]);
    const ids = await page.evaluate(() => Array.from(document.querySelectorAll("#wwTpChannelGroups details.source-recording"), (d) => d.querySelector("tr.channel-row--toggle").dataset.sourceId));
    expect(ids).toHaveLength(4);
    for (let i = 0; i < 4; i += 1) await S.activateChannels(page, ["V1"], i);
    await synchronise(page);
    const heads = async () => S.syncTable(page).locator("thead th[data-column-key]").evaluateAll((ths) => ths.map((th) => ({
      source: th.dataset.sourceId, label: th.querySelector(".ww-tp-col-recording").textContent, title: th.title,
    })));
    const first = await heads();
    expect(first).toHaveLength(4);
    const labels = first.map((h) => h.label);
    expect(new Set(labels).size).toBe(4);                                                    // visible labels never collide, even for an identical substation AND trigger
    expect(first.find((h) => h.source === ids[0]) && labels.filter((l) => l.startsWith("STN_A")).length).toBe(3);
    expect(labels.filter((l) => l === "STN_B")).toHaveLength(1);                             // an unambiguous substation keeps its plain label
    for (const h of first) expect(h.title).toContain(h.label.split(" ")[0]);                 // the tooltip carries the full identification
    // the disambiguating part is visible on screen, not cut off by the cell (the text content alone cannot show that)
    const clipped = await S.syncTable(page).locator("thead th[data-column-key] .ww-tp-col-recording").evaluateAll((els) => els.map((el) => el.scrollWidth > el.clientWidth + 1 || el.scrollHeight > el.clientHeight + 1));
    expect(clipped).toEqual([false, false, false, false]);
    // authoritative ids internally: every header names its own source
    expect(new Set(first.map((h) => h.source)).size).toBe(4);
    // stable: the same labels after the selection order changes and after another recording is not involved
    await S.activateChannels(page, ["V1"], 3);
    await S.activateChannels(page, ["V1"], 3);
    await S.waitSynchronised(page, 1);
    await expect(S.syncTable(page).locator("thead th[data-column-key]")).toHaveCount(4);
    const second = await heads();
    const labelOf = (list, id) => list.find((h) => h.source === id).label;
    for (const id of ids) expect(labelOf(second, id)).toBe(labelOf(first, id));
  });
});

test.describe("D4 mixed composition", () => {
  test("several groups synchronise independently, each at its first constituent's place; a singleton stays independent; search and collapse change nothing", async ({ page }) => {
    await H.openTable(page, [A, B, C, C2, F]);
    for (let i = 0; i < 5; i += 1) await S.activateChannels(page, ["V1"], i);
    await S.syncBtn(page).click();
    await S.waitSynchronised(page, 2);
    const order = await sections(page);
    expect(order.map((s) => (s.sync ? "sync" : "ind"))).toEqual(["sync", "sync", "ind"]);   // G1 (A,B), G2 (C,C2), then F: the sidebar order of their first constituents
    expect(order.filter((s) => s.sync).map((s) => s.number)).toEqual(["1", "2"]);
    await expect(S.hiddenTables(page)).toHaveCount(4);
    // the sidebar's own search and collapse are presentation of the sidebar: membership and table order do not move
    await page.locator("#wwTpChannelSearch").fill("STN_B");
    await page.locator("#wwTpSidebar [data-hcg-expand='none']").click();
    expect(await sections(page)).toEqual(order);
    await page.locator("#wwTpChannelSearch").fill("");
    expect(await sections(page)).toEqual(order);
  });

  test("a group that is refused leaves the other group synchronised", async ({ page }) => {
    await H.openTable(page, [A, B, C, C2]);
    for (let i = 0; i < 4; i += 1) await S.activateChannels(page, ["V1"], i);
    const firstGroup = await H.section(page, 0).getAttribute("data-table-id");
    await page.route("**/table-groups/**", async (route) => {
      const request = route.request();
      if (request.method() === "POST" && request.url().includes("/eligibility") && request.url().includes(encodeURIComponent(firstGroup))) {
        await route.fulfill({
          status: 200, headers: { "access-control-allow-origin": "*", "content-type": "application/json" },
          body: JSON.stringify({ status: "refused", group: { group_id: firstGroup, member_ids: [] }, tokens: { membership: "m", participants: "p", timing: "t", revision: "r" },
            refusals: [{ code: "duplicate_timestamp_keys", gate: 2, source_id: firstGroup, message: "Repeated canonical timestamps.", reason: null }],
            preparation: { mode: "full", state: "not_applicable", exact_union_available: false }, participants: [] }),
        });
      } else await route.continue();
    });
    await S.syncBtn(page).click();
    await S.waitSynchronised(page, 1);                                                       // the other group
    await expect(page.locator("#wwTpWorkspace .ww-tp-sync-note[data-kind='refused']")).toHaveCount(1);
    await expect(S.visible(page)).toHaveCount(3);                                            // A and B independent (refused) + the synchronised C / C2
  });
});

test.describe("D5 values and numerical states", () => {
  test("a digital channel: a missing native sample is blank and the previous state is never held", async ({ page }) => {
    await H.openTable(page, [A, B]);
    await S.activateChannels(page, ["DIG00"], 0);
    await S.activateChannels(page, ["DIG00"], 1);
    await synchronise(page);
    await H.waitLoaded(page, 0);
    const rows = await S.renderedRows(S.syncTable(page));
    const union = S.unionAB();
    for (const r of rows) {
      const expected = union[r.row];
      // A and B toggle at 0.05 s: A's DIG00 is 0 before row 50 and 1 from it; B's samples only exist from 500 ms, where it is already 1
      if (expected.a === null) expect(r.cells[1]).toBe(""); else expect(r.cells[1]).toBe(expected.t >= 50 ? "1" : "0");
      if (expected.b === null) expect(r.cells[2]).toBe(""); else expect(r.cells[2]).toBe("1");
    }
    expect(rows[0].cells[2]).toBe("");                                                       // B has no sample at t = 0 and no earlier state to hold
  });

  test("NaN, Inf, -Inf, N/A and a valid zero are shown as such; blank stays exclusively a missing native sample", async ({ page }) => {
    await page.route("**/table-groups/**/window", async (route) => {
      const response = await route.fetch();
      const json = await response.json();
      if (json.columns.length && json.offset === 0) {
        const values = json.columns[0].values;
        values[2] = null; values[3] = null; values[4] = null; values[5] = null; values[6] = 0;
        json.columns[0].exceptions = [[2, "nan"], [3, "pos_inf"], [4, "neg_inf"], [5, "invalid"]];
      }
      await route.fulfill({ response, json });
    });
    await H.openTable(page, [A, B]);
    await S.activateChannels(page, ["V1"], 0);
    await S.activateChannels(page, ["V1"], 1);
    await synchronise(page);
    await H.waitLoaded(page, 0);
    const rows = await S.renderedRows(S.syncTable(page));
    expect(rows.slice(2, 7).map((r) => r.cells[1])).toEqual(["NaN", "Inf", "-Inf", "N/A", "0"]);
    expect(rows[2].titles[1]).toContain("Not a Number");                                     // lightweight contextual information (the native title), no per-cell widget
    expect(rows[6].classes[1]).not.toContain("invalid");                                      // a valid zero is a number
    expect(rows[2].cells[2]).toBe("");                                                       // the other recording has no sample at 2 ms: blank, and only that is blank
    await expect(S.syncTable(page).locator("tbody td.ww-tp-cell--invalid")).toHaveCount(4);
  });

  test("a Time-of-Day group: date-neutral header, the clock-time note, no invented date", async ({ page }) => {
    await page.route("**/table-groups/**/eligibility", async (route) => {
      const response = await route.fetch();
      const json = await response.json();
      if (json.time) { json.time.kind = "time_of_day"; json.time.time_basis = null; json.time.origin_time_of_day_ns = 36300 * 1e9; json.time.origin_epoch_s = null; json.time.origin_frac_ns = null; }
      json.group.kind = "time_of_day"; json.group.calendar_dates_verified = false;
      await route.fulfill({ response, json });
    });
    await page.route("**/table-groups/**/window", async (route) => {
      const response = await route.fetch();
      const json = await response.json();
      json.time.kind = "time_of_day"; json.time.time_basis = null; json.time.origin_time_of_day_ns = 36300 * 1e9; json.time.origin_epoch_s = null; json.time.origin_frac_ns = null;
      json.group.kind = "time_of_day"; json.group.calendar_dates_verified = false;
      await route.fulfill({ response, json });
    });
    await H.openTable(page, [A, B]);
    await S.activateChannels(page, ["V1"], 0);
    await S.activateChannels(page, ["V1"], 1);
    await synchronise(page);
    const table = S.syncTable(page);
    await expect(table.locator(".ww-tp-sync-origin-value")).toHaveText("10:05:00.000");      // a clock time only
    expect(await table.locator(".ww-tp-sync-info").getAttribute("aria-label")).toContain("Clock-time alignment only. Calendar dates are unverified.");
    await expect(table.locator('thead th[data-column="timestamp"] .ww-tp-col-sub')).toHaveText("Time of day · no date");
    const header = await table.locator(".ww-tp-table-head").textContent();
    expect(header).not.toMatch(/\d{4}-\d{2}-\d{2}/);                                         // no calendar date anywhere in the header
  });
});

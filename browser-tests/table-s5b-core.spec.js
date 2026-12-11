// Table Page Redesign, Slice S5b-1 -- the synchronised Table against the REAL S5a-1 backend and independently computed expectations.
//
// What is under test (owner decisions D1-D5):
//   D1  Synchronise starts OFF, is enabled only when an authoritative group has two or more participating recordings, builds nothing while OFF,
//       replaces the constituents when ON and returns them (unchanged) when switched OFF;
//   D2  the group header: icon, "Synchronised Group N", one information icon with the approved wording, Group origin and the participant count;
//   D3  Timestamp first, the channel columns in global activation order with a two-line header (channel + unit / recording identification);
//   D4  a synchronised table and an unrelated independent table coexist in the sidebar's order;
//   D5  the rows are the exact union: a missing native sample is a blank cell, a valid zero is visible, every present value is the generator's own.
// The expected timestamps and values come from the GENERATOR'S numbers (start, rate, sine) in plain arithmetic, never from the frontend or the backend.
// FIXTURES are synthetic (DEC-222).
const { test, expect } = require("./support/test");
const S = require("./support/table_s5b_helpers");
const { H, A, B, C } = S;

async function openAB(page, items = [A, B]) {
  await H.openTable(page, items);
}

test.describe("D1 global mode", () => {
  test("starts OFF; Synchronise is enabled only with two participating recordings of one group; nothing synchronised is requested while OFF", async ({ page }) => {
    const requests = S.trackGroupRequests(page);
    await openAB(page);
    await expect(S.syncBtn(page)).toBeDisabled();
    await expect(S.syncBtn(page)).toHaveText("Synchronise");
    await S.activateChannels(page, ["V1"], 0);
    await H.waitLoaded(page, 0);
    await expect(S.syncBtn(page)).toBeDisabled();                       // one participating recording: no candidate
    await S.activateChannels(page, ["V1"], 1);
    await H.waitLoaded(page, 1);
    await expect(S.syncBtn(page)).toBeEnabled();                        // two recordings of one Time Group
    await expect(S.syncBtn(page)).toHaveAttribute("aria-pressed", "false");
    expect(await page.evaluate(() => wwTpSyncSnapshot().mode)).toBe(false);
    expect(requests.all).toHaveLength(0);                               // no assessment, no preparation, no window: OFF costs nothing
    await expect(S.visible(page)).toHaveCount(2);
  });

  test("a recording of another group does not make Synchronise available", async ({ page }) => {
    await openAB(page, [A, C]);
    await S.activateChannels(page, ["V1"], 0);
    await S.activateChannels(page, ["V1"], 1);
    await expect(S.visible(page)).toHaveCount(2);
    await expect(S.syncBtn(page)).toBeDisabled();
  });
});

test.describe("synchronised table: composition, header, columns and values", () => {
  test.beforeEach(async ({ page }) => {
    await openAB(page, [A, B, C]);
  });

  test("Synchronise replaces the group's tables, keeps the unrelated one, and Unsynchronise returns them unchanged", async ({ page }) => {
    const requests = S.trackGroupRequests(page);
    await S.activateChannels(page, ["V1"], 0);
    await S.activateChannels(page, ["V1"], 1);
    await S.activateChannels(page, ["V1"], 2);
    await expect(S.visible(page)).toHaveCount(3);
    const before = await S.visible(page).evaluateAll((els) => els.map((el) => el.dataset.tableId));

    await S.syncBtn(page).click();
    await expect(S.syncBtn(page)).toHaveText("Unsynchronise");
    await S.waitSynchronised(page, 1);
    await expect(S.visible(page)).toHaveCount(2);                       // the synchronised table + C's independent table
    await expect(S.hiddenTables(page)).toHaveCount(2);                  // A and B: hidden, not destroyed
    await expect(S.workspace(page)).toHaveAttribute("data-table-count", "2");
    const order = await S.visible(page).evaluateAll((els) => els.map((el) => el.dataset.tableId));
    expect(order[0].startsWith("sync:")).toBe(true);                    // the group takes the position of its first constituent
    expect(order[1]).toBe(before[2]);                                    // the unrelated table keeps its place after it
    // preparation: one eligibility for the one candidate group, then windows of that prepared revision; no assessment, nothing for C
    expect(requests.eligibility).toHaveLength(1);
    expect(requests.eligibility[0].body.build_index).toBeUndefined();   // full preparation
    expect(requests.window.length).toBeGreaterThan(0);
    for (const request of requests.window) expect(request.body.expected_group_revision).toBeTruthy();

    await S.syncBtn(page).click();                                       // Unsynchronise
    await expect(S.syncBtn(page)).toHaveText("Synchronise");
    await expect(S.visible(page)).toHaveCount(3);
    await expect(S.hiddenTables(page)).toHaveCount(0);
    expect(await S.visible(page).evaluateAll((els) => els.map((el) => el.dataset.tableId))).toEqual(before);
    expect(await page.evaluate(() => wwTpSyncSnapshot().controllers.length)).toBe(0);
  });

  test("the group header: label, one information icon with the approved wording, Group origin and the participant count", async ({ page }) => {
    await S.activateChannels(page, ["V1"], 0);
    await S.activateChannels(page, ["V1"], 1);
    await S.syncBtn(page).click();
    await S.waitSynchronised(page);
    const table = S.syncTable(page);
    await H.waitLoaded(page, 0);
    const head = table.locator(".ww-tp-table-head");
    await expect(head.locator(".ww-tp-sync-title")).toHaveText("Synchronised Group 1");
    await expect(head.locator(".ww-tp-sync-info")).toHaveCount(1);
    const info = await head.locator(".ww-tp-sync-info").getAttribute("aria-label");
    expect(info).toContain("Samples are aligned using exact stored timestamp keys, without interpolation or resampling.");
    expect(info).toContain("Timestamp precision depends on the source recording and importer.");
    expect(info).toContain("Matching timestamps do not guarantee physical simultaneity.");
    expect(info).toContain("Blank cells indicate that no native sample exists at that timestamp.");
    expect(info).not.toContain("Clock-time alignment only");            // an absolute group
    await expect(head.locator(".ww-tp-sync-origin-label")).toHaveText("Group origin");
    // the origin is the group's own start: A's 10:05:00.000 on 2026-03-06 in the display timezone
    await expect(head.locator(".ww-tp-sync-origin-value")).toHaveText("2026-03-06 10:05:00.000");
    await expect(head.locator(".ww-tp-sync-participants")).toHaveText("2 recordings");
    await expect(table.locator(".ww-tp-table-toolbar")).toHaveCount(1);  // the S4 controls are reused
    await expect(table.locator('.ww-tp-table-toolbar [data-action="export"]')).toBeEnabled();      // S6: a ready synchronised table can be exported
  });

  test("columns follow the global activation order, Timestamp is first, and the header has two lines", async ({ page }) => {
    // activation order across recordings: A.V1, B.V1, A.I1
    await S.activateChannels(page, ["V1"], 0);
    await S.activateChannels(page, ["V1"], 1);
    await S.activateChannels(page, ["I1"], 0);
    await S.syncBtn(page).click();
    await S.waitSynchronised(page);
    await H.waitLoaded(page, 0);
    const heads = await S.syncTable(page).locator("thead th").evaluateAll((ths) => ths.map((th) => ({
      column: th.dataset.column || th.dataset.columnKey, name: th.querySelector(".ww-tp-col-name").textContent,
      unit: (th.querySelector(".ww-tp-col-unit") || {}).textContent || "", recording: (th.querySelector(".ww-tp-col-recording") || {}).textContent || "", title: th.title,
    })));
    expect(heads[0].column).toBe("timestamp");
    expect(heads.slice(1).map((h) => [h.name, h.unit, h.recording])).toEqual([["V1", "(kV)", "STN_A"], ["V1", "(kV)", "STN_B"], ["I1", "(A)", "STN_A"]]);
    for (const h of heads.slice(1)) expect(h.title).toContain(h.name);   // the full identification is the header's tooltip
    expect(heads[1].title).toContain("STN_A");
    expect(heads[2].title).toContain("STN_B");
  });

  test("D5: the rows are the exact union -- blank = no native sample, zero is visible, every value is the generator's own", async ({ page }) => {
    await S.activateChannels(page, ["V1"], 0);
    await S.activateChannels(page, ["V1"], 1);
    await S.syncBtn(page).click();
    await S.waitSynchronised(page);
    await H.waitLoaded(page, 0);
    const table = S.syncTable(page);
    const union = S.unionAB();
    expect(await table.getAttribute("data-row-count")).toBe(String(union.length));                  // 2,251 union rows
    const rows = await S.renderedRows(table);
    expect(rows.length).toBeGreaterThan(10);
    for (const r of rows) {
      const expected = union[r.row];
      expect(r.cells[0]).toBe(S.clockOf(expected.t));                                               // the union key, exactly
      const a = r.cells[1], b = r.cells[2];
      if (expected.a === null) { expect(a).toBe(""); expect(r.classes[1]).toContain("ww-tp-cell--missing"); }
      else expect(Number(a)).toBeCloseTo(S.sine(expected.a, 1000), 9);
      if (expected.b === null) { expect(b).toBe(""); expect(r.classes[2]).toContain("ww-tp-cell--missing"); }
      else expect(Number(b)).toBeCloseTo(S.sine(expected.b, 500), 9);
    }
    // the first row is A's t = 0: a valid zero is visible (not blank), and B has no sample there (blank)
    expect(rows[0].cells.slice(1)).toEqual(["0", ""]);
    // B's first sample is at 500 ms: that row has both values (A's own sample at the same instant), and B has samples at every even ms after it
    const at500 = rows.find((r) => r.row === 500);
    if (at500) expect(at500.cells[2]).not.toBe("");
    // no sample is invented: rows with only one recording's sample have the other cell blank, never filled with a neighbour
    const onlyA = rows.filter((r) => union[r.row].b === null && union[r.row].a !== null);
    for (const r of onlyA) expect(r.cells[2]).toBe("");
  });
});

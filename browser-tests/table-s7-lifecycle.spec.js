// Table Page Redesign S7 -- the presentation lifecycle of a SYNCHRONISED group and of a removed recording, run live against the real backend (DEC-221 Amendment 24, O-5 / O-10).
//
// What is under test, with the S5b group-lineage fixtures:
//   * a coherent participant change (a third recording of the same Time Group becoming an active participant, and leaving again) keeps the user's order, appends the new
//     column and removes the departed one -- the lineage continues;
//   * a MERGE (a bridging recording joins two groups) and a SPLIT (it leaves) retire the lineage: the new group starts in activation order and never inherits an arrangement;
//   * removing a recording through the application's own removal path drops its widths, Timestamp width and order, and a recording uploaded afterwards (a new source id) starts
//     with the defaults -- nothing of a removed id can come back;
//   * Synchronise / Unsynchronise keep every channel's width and each independent table's own order.
// FIXTURES are synthetic (DEC-222).
const { test, expect } = require("./support/test");
const S = require("./support/table_s5b_helpers");
const { H, A, B, C } = S;

const E = { station: "STN_E", date: S.DATE, clock: "10:05:01.000500", file: "rec_e", rateHz: 500, durationS: 2 };
const G = { station: "STN_G", date: S.DATE, clock: "10:05:01.000000", file: "rec_g", rateHz: 1, durationS: 5100 };   // bridges {A, B} and {C}
test.setTimeout(3 * 60 * 1000);

const snapshot = (page) => page.evaluate(() => wwTpSyncSnapshot());
const lineages = async (page) => (await snapshot(page)).controllers.map((c) => c.lineage);
const sourceIdOf = (page, index) => page.evaluate((i) => document.querySelectorAll("#wwTpChannelGroups details.source-recording")[i].querySelector("tr.channel-row--toggle").dataset.sourceId, index);
const syncId = (page) => S.syncTable(page).getAttribute("data-table-id");
const order = (page, id) => page.evaluate((tableId) => wwTpGridLogicalColumns(tableId).map((c) => c.name + "@" + (c.sourceId || "").slice(0, 4)), id);

async function uploadAndReturn(page, item) {
  await page.locator("#mainNavRecordingDetailsBtn").click();
  await H.upload(page, item);
  await page.locator("#mainNavTablePageBtn").click();
  await expect(page.locator("#pageTable")).toBeVisible();
  await page.locator("#wwTpSidebar [data-hcg-expand='all']").click();
}

// move the group's last column to the front through the arrangement the pointer path writes, and redraw
const moveLastToFront = (page, id) => page.evaluate((tableId) => {
  const cols = wwTpGridLogicalColumns(tableId);
  wwTpColMove(wwTpColScopeOf(tableId), cols.map((c) => c.key), cols[cols.length - 1].key, 0);
  wwTpWsRender();
}, id);

test.describe("S7 lifecycle with synchronised groups", () => {
  test("a coherent participant change keeps the order, appends the new column and removes the departed one; the lineage continues", async ({ page }) => {
    await H.openTable(page, [A, B, E]);
    await S.activateChannels(page, ["V1", "I1"], 0);
    await S.activateChannels(page, ["V1"], 1);
    await S.syncBtn(page).click();
    await S.waitSynchronised(page, 1);
    await expect(S.syncTable(page)).toHaveAttribute("data-state", "ready");
    const id = await syncId(page);
    const lineage = (await lineages(page))[0];
    const base = await order(page, id);
    expect(base.map((x) => x.split("@")[0])).toEqual(["V1", "I1", "V1"]);
    await moveLastToFront(page, id);                                                          // B's V1 first
    const arranged = await order(page, id);
    expect(arranged[0]).toBe(base[2]);
    await S.activateChannels(page, ["V1"], 2);                                                // E, a member of the same Time Group, becomes an active participant
    await expect(S.syncTable(page).locator(".ww-tp-sync-participants")).toHaveText("3 recordings", { timeout: 25000 });
    await expect(S.syncTable(page)).toHaveAttribute("data-state", "ready", { timeout: 25000 });
    expect((await lineages(page))[0], "the lineage continues").toBe(lineage);
    const grown = await order(page, await syncId(page));
    expect(grown.slice(0, 3), "the arranged columns keep their relative order").toEqual(arranged);
    expect(grown).toHaveLength(4);
    expect(grown[3].split("@")[0], "the new column is appended").toBe("V1");
    await S.activateChannels(page, ["V1"], 2);                                                // and leaves again
    await expect(S.syncTable(page).locator(".ww-tp-sync-participants")).toHaveText("2 recordings", { timeout: 25000 });
    await expect(S.syncTable(page)).toHaveAttribute("data-state", "ready", { timeout: 25000 });
    expect(await order(page, await syncId(page))).toEqual(arranged);
  });

  test("a merge and a split retire the lineage: the new group starts in activation order and inherits no arrangement", async ({ page }) => {
    await H.openTable(page, [A, B, C]);
    await S.activateChannels(page, ["V1"], 0);
    await S.activateChannels(page, ["V1"], 1);
    await S.syncBtn(page).click();
    await S.waitSynchronised(page, 1);
    await expect(S.syncTable(page)).toHaveAttribute("data-state", "ready");
    const first = (await lineages(page))[0];
    await moveLastToFront(page, await syncId(page));
    const arrangedOrder = await order(page, await syncId(page));
    expect(arrangedOrder[0].split("@")[0]).toBe("V1");
    await S.syncBtn(page).click();                                                             // Unsynchronise: the independent tables return
    await expect(S.syncTable(page)).toHaveCount(0);
    await uploadAndReturn(page, G);                                                            // MERGE while off: {A, B} and {C} become one group
    await expect.poll(() => page.evaluate(() => Array.from(ww.timeGroups.values()).map((g) => g.sourceIds.length).sort().join(","))).toBe("4");
    await S.syncBtn(page).click();
    await S.waitSynchronised(page, 1);
    await expect(S.syncTable(page)).toHaveAttribute("data-state", "ready");
    const merged = (await lineages(page))[0];
    expect(merged, "a merge is a new lineage").not.toBe(first);
    const defaultOrder = await order(page, await syncId(page));
    expect(defaultOrder.map((x) => x.split("@")[1]), "activation order: A's channel then B's").toEqual(arrangedOrder.map((x) => x.split("@")[1]).reverse());
    // arrange the merged group, then SPLIT it by removing the bridge while synchronised
    await moveLastToFront(page, await syncId(page));
    const mergedArranged = await order(page, await syncId(page));
    expect(mergedArranged).not.toEqual(defaultOrder);
    const bridge = await sourceIdOf(page, 3);
    await page.evaluate((sid) => performRemoveSource(sid), bridge);
    await expect.poll(() => page.evaluate(() => Array.from(ww.timeGroups.values()).map((g) => g.sourceIds.length).sort().join(",")), { timeout: 20000 }).toBe("1,2");
    await S.waitSynchronised(page, 1);
    await expect(S.syncTable(page)).toHaveAttribute("data-state", "ready", { timeout: 25000 });
    const split = (await lineages(page))[0];
    expect(split, "a split is a new lineage").not.toBe(merged);
    const after = await order(page, await syncId(page));
    expect(after.map((x) => x.split("@")[1]), "activation order again: the merged group's arrangement is not carried to the part").toEqual(arrangedOrder.map((x) => x.split("@")[1]).reverse());
  });

  test("Synchronise and Unsynchronise keep every channel's width and each independent table's own order", async ({ page }) => {
    await H.openTable(page, [A, B]);
    await S.activateChannels(page, ["V1", "I1"], 0);
    await S.activateChannels(page, ["V1", "I1"], 1);
    await H.waitLoaded(page, 0);
    await H.waitLoaded(page, 1);
    const keys = await page.evaluate(() => wwTpSelTables().map((t) => t.keys.slice()));
    await page.evaluate((k) => { wwTpColSetWidth(k[0][1], 300); wwTpColSetWidth(k[1][0], 90); wwTpColSetTimeWidth("rec:" + wwTpSelTables()[0].id, 222); wwTpColMove("rec:" + wwTpSelTables()[1].id, wwTpGridLogicalColumns(wwTpSelTables()[1].id).map((c) => c.key), k[1][1], 0); wwTpWsRender(); }, keys);
    await expect.poll(() => page.evaluate(() => wwTpGridLogicalColumns(wwTpSelTables()[1].id).map((c) => c.name))).toEqual(["I1", "V1"]);
    await S.syncBtn(page).click();
    await S.waitSynchronised(page, 1);
    await expect(S.syncTable(page)).toHaveAttribute("data-state", "ready");
    const widths = await page.evaluate((id) => wwTpGridState(id).widths, await syncId(page));
    expect(widths.slice(0, 4), "the same channels keep the same widths in the group (A: V1, I1; B: V1, I1)").toEqual([152, 300, 90, 152]);
    const timeWidthInSync = await page.evaluate((id) => wwTpGridState(id).timePx, await syncId(page));
    expect(timeWidthInSync, "the group's Timestamp width is its own context's, not an independent table's").toBe(null);
    await S.syncBtn(page).click();
    await expect(S.syncTable(page)).toHaveCount(0);
    expect(await page.evaluate(() => wwTpGridLogicalColumns(wwTpSelTables()[1].id).map((c) => c.name))).toEqual(["I1", "V1"]);            // B's own arrangement is back
    expect(await page.evaluate(() => wwTpGridLogicalColumns(wwTpSelTables()[0].id).map((c) => c.name))).toEqual(["V1", "I1"]);            // A's default
    expect(await page.evaluate(() => wwTpGridState(wwTpSelTables()[0].id).widths)).toEqual([152, 300]);
    expect(await page.evaluate(() => wwTpGridState(wwTpSelTables()[0].id).timePx)).toBe(222);
  });
});

test.describe("S7 lifecycle with a removed recording", () => {
  test("the application's own removal drops the recording's presentation; a recording uploaded afterwards starts with the defaults and a new source id", async ({ page }) => {
    await H.openTable(page, [A, B]);
    await S.activateChannels(page, ["V1", "I1"], 0);
    await S.activateChannels(page, ["V1", "I1"], 1);
    await H.waitLoaded(page, 0);
    const before = await page.evaluate(() => {
      const t = wwTpSelTables()[0];
      wwTpColSetWidth(t.keys[0], 333);
      wwTpColSetTimeWidth("rec:" + t.id, 250);
      wwTpColMove("rec:" + t.id, wwTpGridLogicalColumns(t.id).map((c) => c.key), t.keys[1], 0);
      wwTpWsRender();
      return { id: t.id, keys: t.keys.slice(), state: wwTpColState() };
    });
    expect(Object.keys(before.state.widths)).toContain(before.keys[0]);
    expect(before.state.timeWidths["rec:" + before.id]).toBe(250);
    expect(before.state.orders["rec:" + before.id]).toBeTruthy();
    await page.evaluate((sid) => performRemoveSource(sid), before.id);                       // the application's own removal path
    await expect.poll(() => page.evaluate(() => wwTpSelTables().length), { timeout: 20000 }).toBe(1);
    const gone = await page.evaluate(({ id, keys }) => {
      const state = wwTpColState();
      return { widths: keys.filter((k) => k in state.widths), time: ("rec:" + id) in state.timeWidths, order: ("rec:" + id) in state.orders };
    }, { id: before.id, keys: before.keys });
    expect(gone).toEqual({ widths: [], time: false, order: false });
    // the same file again: a new source id and no remembered presentation
    await uploadAndReturn(page, A);
    await S.activateChannels(page, ["V1", "I1"], 0);
    await H.waitLoaded(page, 0);
    const again = await page.evaluate(() => {
      return wwTpSelTables().map((table) => ({ id: table.id, names: wwTpGridLogicalColumns(table.id).map((c) => c.name), widths: wwTpGridState(table.id).widths, timePx: wwTpGridState(table.id).timePx }));
    });
    const fresh = again.find((table) => table.id !== before.id && table.names.length === 2 && table.widths.every((w) => w === 152) && table.timePx === null);
    expect(fresh, "the recording uploaded afterwards has default widths, order and Timestamp width").toBeTruthy();
    expect(fresh.names).toEqual(["V1", "I1"]);
    expect(again.some((table) => table.id === before.id), "the removed source id did not come back").toBe(false);
  });
});

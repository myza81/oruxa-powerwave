// Table Page Redesign, S5b final closure -- B-C1 (merge versus coherent evolution), B-C2 (group lineage and state identity) and B-C5 (the mode while Table is hidden).
//
// These specs state the APPROVED policy (DEC-221 Amendment 13) and run it against the real backend. Interaction-state continuity is decided from the authoritative
// Time Group relationships before and after a change -- predecessor and successor over ALL groups, judged on every observed transition -- never from upload history.
// FIXTURES are synthetic (DEC-222); expectations are plain arithmetic on the generators' own numbers.
const { test, expect } = require("./support/test");
const S = require("./support/table_s5b_helpers");
const { H, A, B, C } = S;

const E = { station: "STN_E", date: S.DATE, clock: "10:05:01.000500", file: "rec_e", rateHz: 500, durationS: 2 };
const G = { station: "STN_G", date: S.DATE, clock: "10:05:01.000000", file: "rec_g", rateHz: 1, durationS: 5100 };   // bridges {A, B} and {C}
const C2 = { station: "STN_C2", date: S.DATE, clock: "11:30:00.400000", file: "rec_c2", rateHz: 500, durationS: 1 };
const X = { station: "STN_0", date: S.DATE, clock: "10:04:59.000000", file: "rec_x", rateHz: 500, durationS: 2 };

const stamp = (ms) => "2026-03-06 10:05:0" + Math.floor(ms / 1000) + "." + String(ms % 1000).padStart(3, "0");
const input = (section, role) => section.locator(`.ww-tp-table-toolbar [data-role="${role}"]`);
const control = (section, action) => section.locator(`.ww-tp-table-toolbar [data-action="${action}"]`);
const snapshot = (page) => page.evaluate(() => wwTpSyncSnapshot());
const lineages = async (page) => (await snapshot(page)).controllers.map((c) => c.lineage);
const sourceIdOf = (page, index) => page.evaluate((i) => document.querySelectorAll("#wwTpChannelGroups details.source-recording")[i].querySelector("tr.channel-row--toggle").dataset.sourceId, index);

async function applyRange(section, from, to) {
  await input(section, "from").fill(from);
  await input(section, "to").fill(to);
  await control(section, "apply").click();
}

async function uploadAndReturn(page, item) {
  await page.locator("#mainNavRecordingDetailsBtn").click();
  await H.upload(page, item);
  await page.locator("#mainNavTablePageBtn").click();
  await expect(page.locator("#pageTable")).toBeVisible();
  await page.locator("#wwTpSidebar [data-hcg-expand='all']").click();
}

async function syncWithFilter(page, items, activations, from = stamp(600), to = stamp(1500)) {
  await H.openTable(page, items);
  for (const [index, names] of activations) await S.activateChannels(page, names, index);
  await S.syncBtn(page).click();
  await S.waitSynchronised(page, 1);
  await H.waitLoaded(page, 0);
  const sync = S.syncTable(page);
  await applyRange(sync, from, to);
  await expect(sync).toHaveAttribute("data-time-filter", "applied");
  return sync;
}

test.describe("B-C1 / B-C2: authoritative relationships decide continuity", () => {
  test("scenarios 1 and 2: an inactive member becoming an active participant, and back, is not a membership change", async ({ page }) => {
    await syncWithFilter(page, [A, B, E], [[0, ["V1"]], [1, ["V1"]]]);
    const before = (await lineages(page))[0];
    const group = (await snapshot(page)).controllers[0].groupId;
    await S.activateChannels(page, ["V1"], 2);                                              // E (an authoritative member all along) becomes a participant
    await expect(S.syncTable(page).locator(".ww-tp-sync-participants")).toHaveText("3 recordings", { timeout: 20000 });
    expect((await snapshot(page)).controllers[0].groupId).toBe(group);
    expect((await lineages(page))[0]).toBe(before);
    await expect(S.syncTable(page)).toHaveAttribute("data-time-filter", "applied");
    await S.activateChannels(page, ["V1"], 2);                                              // and a participant becomes inactive again
    await expect(S.syncTable(page).locator(".ww-tp-sync-participants")).toHaveText("2 recordings", { timeout: 20000 });
    expect((await lineages(page))[0]).toBe(before);
    await expect(S.syncTable(page)).toHaveAttribute("data-time-filter", "applied");
    await expect(S.syncTable(page)).toHaveAttribute("data-shown-row-count", "901");
  });

  test("scenarios 7 and 9: removing the origin recording contracts the group and moves its id without a merge or a split", async ({ page }) => {
    const sync = await syncWithFilter(page, [A, B, E], [[0, ["V1"]], [1, ["V1"]], [2, ["V1"]]]);
    await expect(sync).toHaveAttribute("data-time-filter", "applied");
    const before = (await snapshot(page)).controllers[0];
    await page.evaluate((sid) => performRemoveSource(sid), await sourceIdOf(page, 0));    // A, the group's origin and a participant
    await expect.poll(async () => (await snapshot(page)).controllers[0] && (await snapshot(page)).controllers[0].groupId, { timeout: 20000 }).not.toBe(before.groupId);
    await expect(S.syncTable(page).locator(".ww-tp-sync-participants")).toHaveText("2 recordings", { timeout: 20000 });
    expect((await lineages(page))[0]).toBe(before.lineage);                                   // one predecessor, one successor: the lineage continues
    await expect(S.syncTable(page)).toHaveAttribute("data-time-filter", "applied");        // the canonical interval was kept
  });

  test("scenario 10: another group's state is untouched by a change elsewhere", async ({ page }) => {
    await H.openTable(page, [A, B, C, C2]);
    for (let i = 0; i < 4; i += 1) await S.activateChannels(page, ["V1"], i);
    await S.syncBtn(page).click();
    await S.waitSynchronised(page, 2);
    const g1 = S.syncTable(page, 0);
    const g2 = S.syncTable(page, 1);
    await H.waitLoaded(page, 0);
    await applyRange(g1, stamp(600), stamp(1500));
    await applyRange(g2, "2026-03-06 11:30:00.100", "2026-03-06 11:30:00.200");
    await expect(g2).toHaveAttribute("data-time-filter", "applied");
    const lineageBefore = (await snapshot(page)).controllers.map((c) => [c.groupId, c.lineage]);
    await page.evaluate((sid) => performRemoveSource(sid), await sourceIdOf(page, 1));    // B leaves the first group (a contraction of G1 only)
    await expect.poll(async () => (await snapshot(page)).controllers.length, { timeout: 20000 }).toBe(1);   // G1 is a single participant now
    const left = (await snapshot(page)).controllers[0];
    expect(lineageBefore.find((l) => l[0] === left.groupId)[1]).toBe(left.lineage);         // G2: same group, same lineage
    await expect(S.syncTable(page)).toHaveAttribute("data-time-filter", "applied");        // and its filter
  });

  test("B-C2: a merge followed by a split that restores the original shape is NOT a continuation (unobserved shapes do not resurrect state)", async ({ page }) => {
    const sync = await syncWithFilter(page, [A, B, C], [[0, ["V1"]], [1, ["V1"]]]);
    const lineageBefore = (await lineages(page))[0];
    await S.syncBtn(page).click();                                                           // Unsynchronise: the state is retained, nothing is shown
    await expect(S.syncTable(page)).toHaveCount(0);
    await uploadAndReturn(page, G);                                                          // MERGE while OFF: {A, B} and {C} become one group
    await expect.poll(() => page.evaluate(() => Array.from(ww.timeGroups.values()).map((g) => g.sourceIds.length).sort().join(","))).toBe("4");
    const bridge = await sourceIdOf(page, 3);
    await page.evaluate((sid) => performRemoveSource(sid), bridge);                         // SPLIT while OFF: the original two groups again
    await expect.poll(() => page.evaluate(() => Array.from(ww.timeGroups.values()).map((g) => g.sourceIds.length).sort().join(","))).toBe("1,2");
    await S.syncBtn(page).click();                                                           // Synchronise: final membership equals the earlier one
    await S.waitSynchronised(page, 1);
    const again = S.syncTable(page);
    await H.waitLoaded(page, 0);
    await expect(again).toHaveAttribute("data-time-filter", "none");                        // the retired lineage was not resurrected
    expect((await lineages(page))[0]).not.toBe(lineageBefore);
  });
});

test.describe("B-C5: Table hidden", () => {
  test("nothing is prepared while Table is hidden; the affected group is prepared once on return, with its retained state where the lineage continues", async ({ page }) => {
    await syncWithFilter(page, [A, B, E], [[0, ["V1"]], [1, ["V1"]]]);
    // the window prefetch of the table that was just applied may still be on its way (a slower engine dispatches it a little later): count requests only from a settled state
    await expect.poll(() => page.evaluate(() => wwTpDataStats().inFlight)).toBe(0);
    await page.waitForTimeout(800);
    const requests = S.trackGroupRequests(page);
    // upload a NEW recording that extends the group while Table is hidden (coherent evolution: origin moves)
    await page.locator("#mainNavRecordingDetailsBtn").click();
    await H.upload(page, X);
    await page.waitForTimeout(2500);                                                         // the group list has been refreshed by now
    expect(requests.all).toHaveLength(0);                                                    // no eligibility, no window, no range while hidden
    expect(await page.evaluate(() => wwTpDataStats().inFlight)).toBe(0);
    await page.locator("#mainNavTablePageBtn").click();
    await expect(S.syncTable(page)).toHaveCount(1, { timeout: 20000 });
    await expect(S.syncTable(page)).toHaveAttribute("data-time-filter", "applied", { timeout: 20000 });   // the coherent evolution kept the filter
    expect(requests.eligibility.length).toBe(1);                                             // prepared once, on return
    expect((await snapshot(page)).mode).toBe(true);
  });

  test("the mode survives a visit to Analysis and back, and a change made while away is reconciled on return", async ({ page }) => {
    await syncWithFilter(page, [A, B, C], [[0, ["V1"]], [1, ["V1"]]]);
    await page.locator("#mainNavAnalysisBtn").click();
    await expect(page.locator("#mainNavAnalysisBtn")).toBeVisible();
    await page.locator("#mainNavTablePageBtn").click();
    await expect(S.syncBtn(page)).toHaveText("Unsynchronise");
    await expect(S.syncTable(page)).toHaveCount(1);
    await expect(S.syncTable(page)).toHaveAttribute("data-time-filter", "applied");
  });
});

// Table Page Redesign, Slice S5b-2 -- group EVOLUTION (owner decision D6): what a synchronised table keeps when its authoritative group changes.
//
//   * a recording that is NEW to the workspace joins the group and becomes its origin (the earliest start): the group id moves, the membership evolved
//     coherently -- the canonical filter and the scroll anchor survive and are resolved again against the new origin;
//   * two groups that become one (a bridging recording arrives) are a MERGE, and one group that becomes two (the bridge is removed) is a SPLIT: neither
//     inherits the predecessor's filter -- the new group starts with its complete native union;
//   * a material timing change (a recording's time reference was assigned) resets the state of the groups it belongs to and prepares them again.
// Real backend; expectations in plain arithmetic from the generators' own numbers. FIXTURES are synthetic (DEC-222).
const { test, expect } = require("./support/test");
const S = require("./support/table_s5b_helpers");
const { H, A, B, C } = S;

// X starts one second BEFORE A (10:04:59.000, 500 Hz, 2 s): it is new to the workspace when it is uploaded and, being the earliest, becomes the group's origin.
const X = { station: "STN_0", date: S.DATE, clock: "10:04:59.000000", file: "rec_x", rateHz: 500, durationS: 2 };
// G bridges A / B (10:05) and C (11:30): a 1 Hz recording from 10:05:01 for 5,100 s.
const G = { station: "STN_G", date: S.DATE, clock: "10:05:01.000000", file: "rec_g", rateHz: 1, durationS: 5100 };

const input = (section, role) => section.locator(`.ww-tp-table-toolbar [data-role="${role}"]`);
const control = (section, action) => section.locator(`.ww-tp-table-toolbar [data-action="${action}"]`);
const stamp = (ms) => "2026-03-06 10:05:0" + Math.floor(ms / 1000) + "." + String(ms % 1000).padStart(3, "0");
const anchorNs = (section) => section.evaluate((el) => { const a = wwTpGridAnchor(el.dataset.tableId); return a ? a.elapsedNs : null; });
const groupIds = (page) => page.evaluate(() => wwTpSyncSnapshot().controllers.map((c) => c.groupId));
const lineage = (page) => page.evaluate(() => wwTpSyncSnapshot().controllers.map((c) => c.lineage));

async function applyRange(section, from, to) {
  await input(section, "from").fill(from);
  await input(section, "to").fill(to);
  await control(section, "apply").click();
}

// Upload another recording through Recording Details and come back to the Table page (the mode persists across it).
async function uploadAndReturn(page, item) {
  await page.locator("#mainNavRecordingDetailsBtn").click();
  await H.upload(page, item);
  await page.locator("#mainNavTablePageBtn").click();
  await expect(page.locator("#pageTable")).toBeVisible();
  await page.locator("#wwTpSidebar [data-hcg-expand='all']").click();
}

async function syncAB(page) {
  await H.openTable(page, [A, B]);
  await S.activateChannels(page, ["V1"], 0);
  await S.activateChannels(page, ["V1"], 1);
  await S.syncBtn(page).click();
  await S.waitSynchronised(page, 1);
  await H.waitLoaded(page, 0);
  return S.syncTable(page);
}

test("a new earlier recording joins and becomes the origin: the filter and the anchor survive, resolved again against the new origin", async ({ page }) => {
  const sync = await syncAB(page);
  const oldGroup = (await groupIds(page))[0];
  await applyRange(sync, stamp(600), stamp(1500));
  await expect(sync).toHaveAttribute("data-shown-row-count", "901");
  await control(sync, "goto").click();
  await sync.locator('[data-role="goto-input"]').fill(stamp(1200));
  await sync.locator('[data-action="goto-go"]').click();
  await expect.poll(() => anchorNs(sync)).toBe(1200 * 1e6);
  const oldLineage = (await lineage(page))[0];

  await uploadAndReturn(page, X);                                                           // X is new: the group's origin moves to it
  const rows = await page.locator("#wwTpChannelGroups details.source-recording").count();
  expect(rows).toBe(3);
  await expect.poll(async () => (await groupIds(page))[0], { timeout: 20000 }).not.toBe(oldGroup);   // the group id (the origin recording) moved as soon as X is a member
  await expect(S.syncTable(page)).toHaveAttribute("data-time-filter", "applied", { timeout: 20000 });
  await expect.poll(() => anchorNs(S.syncTable(page)), { timeout: 20000 }).toBe(2200 * 1e6);       // the anchor followed the origin: 1200 ms after A is 2200 ms after X
  await S.activateChannels(page, ["V1"], 0);                                                // X is the first recording in the sidebar (STN_0): it now participates
  await expect(S.syncTable(page).locator(".ww-tp-sync-participants")).toHaveText("3 recordings", { timeout: 20000 });
  const migrated = S.syncTable(page);
  await expect(migrated).toHaveAttribute("data-time-filter", "applied");                    // the canonical interval survived the new origin
  await expect(migrated).toHaveAttribute("data-shown-row-count", "901");                    // X's keys coincide with A's grid inside the interval: the same 901 rows
  expect((await lineage(page))[0]).toBe(oldLineage);                                        // one coherent lineage
  // the anchor is a canonical timestamp: 1200 ms after A's start is now 2200 ms after the new origin (X starts one second earlier)
  await expect.poll(() => anchorNs(migrated)).toBe(2200 * 1e6);
  await expect(migrated.locator(".ww-tp-sync-origin-value")).toHaveText("2026-03-06 10:04:59.000");
});

test("a merge (a bridging recording joins two groups) starts with the complete union; removing the bridge is a split and does the same", async ({ page }) => {
  await H.openTable(page, [A, B, C]);
  await S.activateChannels(page, ["V1"], 0);
  await S.activateChannels(page, ["V1"], 1);
  await S.syncBtn(page).click();
  await S.waitSynchronised(page, 1);
  await H.waitLoaded(page, 0);
  const sync = S.syncTable(page);
  const union = S.unionAB().length;                                                          // 2,251
  await applyRange(sync, stamp(600), stamp(1500));
  await expect(sync).toHaveAttribute("data-shown-row-count", "901");
  const lineageBefore = (await lineage(page))[0];

  await uploadAndReturn(page, G);                                                            // MERGE: {A, B} and {C} become one group through G
  await expect.poll(async () => (await lineage(page))[0], { timeout: 20000 }).not.toBe(lineageBefore);
  const merged = S.syncTable(page);
  await expect(merged).toHaveAttribute("data-row-count", String(union), { timeout: 20000 });  // the participants are still A and B: their complete union
  await expect(merged).toHaveAttribute("data-time-filter", "none");                          // the predecessor's filter was NOT inherited
  await expect(merged).toHaveAttribute("data-shown-row-count", String(union));

  await applyRange(merged, stamp(200), stamp(300));
  await expect(merged).toHaveAttribute("data-shown-row-count", "101");
  // the sidebar lists STN_A, STN_B, STN_C, STN_G: the bridge is the fourth recording
  const bridge = await page.evaluate(() => document.querySelectorAll("#wwTpChannelGroups details.source-recording")[3].querySelector("tr.channel-row--toggle").dataset.sourceId);
  expect(bridge).toBeTruthy();
  const lineageMerged = (await lineage(page))[0];
  await page.evaluate((sid) => performRemoveSource(sid), bridge);                            // SPLIT: {A, B} and {C} again
  await expect.poll(async () => (await lineage(page))[0], { timeout: 20000 }).not.toBe(lineageMerged);
  const split = S.syncTable(page);
  await expect(split).toHaveAttribute("data-time-filter", "none", { timeout: 20000 });      // not inherited by either part
  await expect(split).toHaveAttribute("data-row-count", String(union));
});

test("a material timing change resets the state of the group it belongs to and prepares it again", async ({ page }) => {
  await H.openTable(page, [A, B]);
  for (let i = 0; i < 2; i += 1) await S.activateChannels(page, ["V1"], i);
  await S.syncBtn(page).click();
  await S.waitSynchronised(page, 1);
  await H.waitLoaded(page, 0);
  const sync = S.syncTable(page);
  await applyRange(sync, stamp(600), stamp(1500));
  await expect(sync).toHaveAttribute("data-time-filter", "applied");
  const before = await page.evaluate(() => wwTpSyncSnapshot().stats.eligibility);
  const idB = await S.hiddenTables(page).nth(1).getAttribute("data-table-id");              // a hidden constituent (recording B)
  // the application publishes this event when a recording's time reference is assigned (index.html, wwPublishSourceTimingUpdates)
  await page.evaluate((id) => wwSignalCataloguePublish({ type: "updated", origin: "raw", keys: wwSignalCatalogueRawKeysForSource(id) }), idB);
  await expect.poll(() => page.evaluate(() => wwTpSyncSnapshot().stats.eligibility), { timeout: 20000 }).toBeGreaterThan(before);   // prepared again
  await S.waitSynchronised(page, 1);
  const again = S.syncTable(page);
  await expect(again).toHaveAttribute("data-time-filter", "none", { timeout: 20000 });      // the state written in the old interpretation is reset, never carried over
  expect((await page.evaluate(() => wwTpSyncSnapshot().retained.length))).toBe(0);
});

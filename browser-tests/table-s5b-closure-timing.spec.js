// Table Page Redesign, S5b final closure -- B-C3 (timing change and interaction-state preservation) and B-C4 (previous-result retention), against the real backend.
//
// A GENUINE material timing correction is produced through the supported flow (Recording Details > Recording Timestamp > Apply, PUT .../time-reference) on a
// synthetic BEN recording whose clock is unverified: raw time makes it an ELAPSED-ONLY recording, assigning a UTC offset gives it an absolute start and moves it
// between authoritative Time Groups. An `updated` catalogue event on its own (the application publishes one after a removal for every remaining recording) is NOT
// a timing correction and must reset nothing. FIXTURES are synthetic (DEC-222): the BEN file is the repository's generated clock fixture.
const { test, expect } = require("./support/test");
const S = require("./support/table_s5b_helpers");
const { clockFixture } = require("./support/ben5k_clock");
const { badge, openTimestampModal } = require("./support/timestamp_modal");
const { H, A, B } = S;

const E = { station: "STN_E", date: S.DATE, clock: "10:05:01.000500", file: "rec_e", rateHz: 500, durationS: 2 };
// K overlaps the BEN recording once that has an absolute start of 2026-10-16 18:03:14.035 (UTC+08:00): a 5 kHz, 0.6 s COMTRADE starting 18:03:14.037467.
const K = { station: "KTBR", date: "16/10/2026", clock: "18:03:14.037467", file: "rec_k", rateHz: 5000, durationS: 0.6 };
const ROUTE = /\/table-groups\/([^/]+)\/(eligibility|window|range|nearest)$/;
const gate = () => { let release; const promise = new Promise((resolve) => { release = resolve; }); return { promise, release }; };
const stamp = (ms) => "2026-03-06 10:05:0" + Math.floor(ms / 1000) + "." + String(ms % 1000).padStart(3, "0");
const input = (section, role) => section.locator(`.ww-tp-table-toolbar [data-role="${role}"]`);
const control = (section, action) => section.locator(`.ww-tp-table-toolbar [data-action="${action}"]`);
const snapshot = (page) => page.evaluate(() => wwTpSyncSnapshot());
const lineages = async (page) => (await snapshot(page)).controllers.map((c) => c.lineage);

async function applyRange(section, from, to) {
  await input(section, "from").fill(from);
  await input(section, "to").fill(to);
  await control(section, "apply").click();
}

async function intercept(page, rules = {}) {
  const log = [];
  await page.route("**/table-groups/**", async (route) => {
    const request = route.request();
    const match = ROUTE.exec(new URL(request.url()).pathname);
    if (request.method() !== "POST" || !match) { await route.continue(); return; }
    const entry = { endpoint: match[2], body: request.postDataJSON(), n: log.filter((e) => e.endpoint === match[2]).length + 1 };
    log.push(entry);
    if (rules[match[2]]) await rules[match[2]]({ route, entry, log }); else await route.continue();
  });
  return log;
}

// Source ids by station, and activation BY RECORDING (the sidebar groups by event date first, so a position is not a stable handle across dates).
async function idsByStation(page) {
  const sources = await page.evaluate(async () => (await (await fetch(apiBaseUrl() + "/api/v1/workspaces/" + currentWorkspaceId() + "/sources")).json()).map((s) => [s.source_id, s.station_name]));
  return Object.fromEntries(sources.map(([id, station]) => [station, id]));
}

async function activateById(page, id, names) {
  const source = page.locator(`#wwTpChannelGroups details.source-recording[data-source-id="${id}"]`);
  if (!(await source.evaluate((el) => el.open))) await source.locator(":scope > summary").click();
  for (const name of names) {
    const row = source.locator(`tr.channel-row--toggle[data-channel-name="${name}"]`);
    if (await row.evaluate((el) => { const group = el.closest("details.channel-group"); return !!group && !group.open; })) await source.locator("details.channel-group:not([open]) > summary").first().click();   // the group's state, not isVisible() (WebKit keeps a layout box in a closed <details>)
    await row.click();
  }
}

async function uploadBen(page) {
  await page.locator("#mainNavRecordingDetailsBtn").click();
  await page.locator("#wwRdUploadBtn").first().click();
  await page.locator("#uploadModalFormatSelect").selectOption("ben");
  await page.locator("#uploadModalFile_0").setInputFiles({ name: "CLOCK.ben", mimeType: "application/octet-stream", buffer: clockFixture() });
  await page.locator("#uploadModalSubmitBtn").click();
  await expect(page.locator("#uploadModalOverlay")).toBeHidden();
}

async function benId(page) {
  const sources = await page.evaluate(async () => (await (await fetch(apiBaseUrl() + "/api/v1/workspaces/" + currentWorkspaceId() + "/sources")).json()).map((s) => [s.source_id, s.station_name]));
  return sources.find((s) => s[1] === "CLOCK TEST")[0];
}

// Assign (or clear: "raw") the BEN recording's time reference through the supported dialog, and come back to the Table page.
async function assignReference(page, id, value) {
  await page.locator("#mainNavRecordingDetailsBtn").click();
  await page.locator(`#wwRdRecordingList .ww-rd-recording-item[data-source-id="${id}"]`).click();
  await openTimestampModal(page, id);
  await page.locator("#wwTsSelect").selectOption(value);
  await page.locator("#wwTsApplyBtn").click();
  await expect(page.locator("#wwTsOverlay")).toBeHidden();
  await page.locator("#mainNavTablePageBtn").click();
  await expect(page.locator("#pageTable")).toBeVisible();
}

// Two COMTRADE groups plus the BEN recording: {A, B} (10:05 on 2026-03-06) and {K, BEN} once BEN has an absolute start.
async function openWithBen(page) {
  await H.openTable(page, [A, B, K]);
  await uploadBen(page);
  const id = await benId(page);
  await assignReference(page, id, "480");                                                  // UTC+08:00 = the display timezone: BEN starts 2026-10-16 18:03:14.035
  await page.locator("#wwTpSidebar [data-hcg-expand='all']").click();
  return id;
}

test.describe("V2: an actual elapsed-only recording (BEN with an unverified clock) through the real importer", () => {
  test("it is an independent table, is never combined with an absolute group, and Synchronise stays available for the others", async ({ page }) => {
    await H.openTable(page, [A, B, K]);
    await uploadBen(page);
    await page.locator("#mainNavTablePageBtn").click();
    await page.locator("#wwTpSidebar [data-hcg-expand='all']").click();
    const ids = await idsByStation(page);
    await activateById(page, ids["CLOCK TEST"], ["CLOCK VR"]);
    await activateById(page, ids.STN_A, ["V1"]);
    await activateById(page, ids.STN_B, ["V1"]);
    const ben = page.locator(`#wwTpWorkspace > section.ww-tp-table[data-table-id="${ids["CLOCK TEST"]}"]`);
    await expect(ben).toBeVisible();
    await expect(ben).toHaveAttribute("data-state", "ready");
    expect(await ben.getAttribute("data-time-kind")).toBe("elapsed");                       // seconds since the recording's own start; no invented clock
    expect(await ben.locator('thead th[data-column="timestamp"] .ww-tp-col-sub').textContent()).toContain("Elapsed");
    await expect(S.syncBtn(page)).toBeEnabled();                                            // A and B are a candidate group; the elapsed-only recording is not
    await S.syncBtn(page).click();
    await S.waitSynchronised(page, 1);
    await expect(S.visible(page)).toHaveCount(2);                                            // the synchronised {A, B} and the elapsed-only BEN, independent
    await expect(page.locator("#wwTpWorkspace .ww-tp-sync-note")).toHaveCount(0);           // no refusal, no warning for the normal elapsed-only condition
    expect((await snapshot(page)).controllers).toHaveLength(1);                             // nothing is prepared for it
    await control(ben, "goto").click();                                                      // its own independent time controls still work
    await ben.locator('[data-role="goto-input"]').fill("0.1");
    await ben.locator('[data-action="goto-go"]').click();
    await expect(ben.locator('[data-role="note"]')).toContainText("Went to the sample at");
    expect((await snapshot(page)).mode).toBe(true);
  });
});

test.describe("B-C3: a genuine material timing correction", () => {
  test("it resets only the affected groups, drops their obsolete data at once, keeps the mode, and a later group is a new lineage; the unaffected group keeps its state", async ({ page }) => {
    const id = await openWithBen(page);
    const ids = await idsByStation(page);
    await activateById(page, ids.KTBR, ["V1"]);
    await activateById(page, ids.STN_A, ["V1"]);
    await activateById(page, ids.STN_B, ["V1"]);
    await activateById(page, id, ["CLOCK VR"]);
    await S.syncBtn(page).click();
    await S.waitSynchronised(page, 2);
    await H.waitLoaded(page, 0);
    const tableOf = async (recordingIds) => {                                                // the synchronised table whose columns belong to these recordings
      for (let i = 0; i < 2; i += 1) {
        const table = S.syncTable(page, i);
        const sources = await table.locator("thead th[data-column-key]").evaluateAll((ths) => ths.map((th) => th.dataset.sourceId));
        if (recordingIds.every((sid) => sources.includes(sid))) return table;
      }
      return null;
    };
    const kb = await tableOf([ids.KTBR, id]);                                                // {KTBR, CLOCK TEST}
    const ab = await tableOf([ids.STN_A, ids.STN_B]);                                        // {STN_A, STN_B}
    expect(kb && ab).toBeTruthy();
    await applyRange(ab, stamp(600), stamp(1500));
    await expect(ab).toHaveAttribute("data-time-filter", "applied");
    await applyRange(kb, "2026-10-16 18:03:14.100", "2026-10-16 18:03:14.200");
    await expect(kb).toHaveAttribute("data-time-filter", "applied");
    const before = await snapshot(page);
    const kbGroup = await kb.getAttribute("data-sync-group");
    const abLineage = before.controllers.find((c) => c.groupId !== kbGroup).lineage;
    const kbLineage = before.controllers.find((c) => c.groupId === kbGroup).lineage;

    await assignReference(page, id, "0");                                                    // GENUINE correction: BEN moves to 2026-10-17 02:03:14 (UTC+00:00 read as UTC)
    await expect.poll(async () => (await snapshot(page)).controllers.length, { timeout: 20000 }).toBe(1);   // {KTBR, BEN} is no longer a group; {A, B} remains
    await expect(S.syncTable(page)).toHaveCount(1);
    const stillAb = S.syncTable(page);
    await expect(stillAb).toHaveAttribute("data-time-filter", "applied");                  // the unaffected group kept its state ...
    expect((await lineages(page))[0]).toBe(abLineage);                                       // ... and its lineage
    expect((await snapshot(page)).mode).toBe(true);                                          // the mode is unchanged by a group's timing correction

    await assignReference(page, id, "480");                                                  // the correction is undone: {KTBR, BEN} forms again
    await S.waitSynchronised(page, 2);
    const reformed = await snapshot(page);
    const kbAgain = await tableOf([ids.KTBR, id]);
    await expect(kbAgain).toHaveAttribute("data-time-filter", "none", { timeout: 20000 });  // a NEW lineage: the retired one was not resurrected by the same recordings
    expect(reformed.controllers.map((c) => c.lineage)).not.toContain(kbLineage);
  });

  test("an `updated` event with no change of the authoritative timing resets nothing (B-C3: unknown effect, revalidated)", async ({ page }) => {
    await H.openTable(page, [A, B]);
    await S.activateChannels(page, ["V1"], 0);
    await S.activateChannels(page, ["V1"], 1);
    await S.syncBtn(page).click();
    await S.waitSynchronised(page, 1);
    await H.waitLoaded(page, 0);
    const sync = S.syncTable(page);
    await applyRange(sync, stamp(600), stamp(1500));
    await expect(sync).toHaveAttribute("data-time-filter", "applied");
    const before = (await snapshot(page)).controllers[0];
    await page.evaluate(() => wwSignalCataloguePublish({ type: "updated", origin: "raw", keys: Array.from(wwTsbGetSources(), (s) => wwSignalCatalogueRawKeysForSource(s.source_id)).flat() }));
    await page.waitForTimeout(1500);
    const after = (await snapshot(page)).controllers[0];
    expect(after.lineage).toBe(before.lineage);
    await expect(S.syncTable(page)).toHaveAttribute("data-time-filter", "applied");
    await expect(S.syncTable(page)).toHaveAttribute("data-shown-row-count", "901");
  });

  test("an authoritative time-basis change resets incompatible state: a retained clock-time filter is not applied to an absolute group", async ({ page }) => {
    // SIMULATED: the group answers as a Time-of-Day group on re-preparation although the retained state was written in an absolute basis.
    let alter = false;
    await page.route("**/table-groups/**/eligibility", async (route) => {
      const response = await route.fetch();
      const json = await response.json();
      if (alter && json.time) json.time.kind = "time_of_day";
      await route.fulfill({ response, json });
    });
    await H.openTable(page, [A, B]);
    await S.activateChannels(page, ["V1"], 0);
    await S.activateChannels(page, ["V1"], 1);
    await S.syncBtn(page).click();
    await S.waitSynchronised(page, 1);
    await H.waitLoaded(page, 0);
    await applyRange(S.syncTable(page), stamp(600), stamp(1500));
    await S.syncBtn(page).click();
    alter = true;
    await S.syncBtn(page).click();
    await S.waitSynchronised(page, 1);
    await expect(S.syncTable(page)).toHaveAttribute("data-time-filter", "none");           // reset, never converted
    await expect(S.syncTable(page).locator('[data-role="note"]')).toContainText("time basis changed");
  });

  test("a changed revision token alone (a window answered 409) recovers WITHOUT resetting the state", async ({ page }) => {
    let conflicts = 0;
    await H.openTable(page, [A, B, E]);
    await S.activateChannels(page, ["V1"], 0);
    await S.activateChannels(page, ["V1"], 1);
    await S.syncBtn(page).click();
    await S.waitSynchronised(page, 1);
    await H.waitLoaded(page, 0);
    const sync = S.syncTable(page);
    await applyRange(sync, stamp(600), stamp(1500));
    await expect(sync).toHaveAttribute("data-time-filter", "applied");
    await control(sync, "goto").click();
    await sync.locator('[data-role="goto-input"]').fill(stamp(1200));
    await sync.locator('[data-action="goto-go"]').click();
    await page.route("**/table-groups/**/window", async (route) => {
      if (conflicts < 1) { conflicts += 1; await route.fulfill({ status: 409, headers: { "access-control-allow-origin": "*", "content-type": "application/json" }, body: JSON.stringify({ detail: { code: "table_group_revision_changed", message: "changed", tokens: {} } }) }); } else await route.continue();
    });
    const lineage = (await lineages(page))[0];
    await sync.locator(".ww-tp-table-scroll").evaluate((el) => { el.scrollTop = el.scrollTop + 4000; });   // new rows are needed: the window is asked and conflicts once
    await expect.poll(async () => (await snapshot(page)).stats.recoveries, { timeout: 20000 }).toBe(1);
    await S.waitSynchronised(page, 1);
    await expect(S.syncTable(page)).toHaveAttribute("data-time-filter", "applied", { timeout: 20000 });   // the revision conflict is not a timing correction
    expect((await lineages(page))[0]).toBe(lineage);
  });
});

test.describe("B-C4: previous-result retention is re-evaluated whenever the desired state changes", () => {
  async function ready(page, items = [A, B, E]) {
    await H.openTable(page, items);
    await S.activateChannels(page, ["V1"], 0);
    await S.activateChannels(page, ["V1"], 1);
    await S.syncBtn(page).click();
    await S.waitSynchronised(page, 1);
    await H.waitLoaded(page, 0);
  }

  test("A+B shown, C added (previous kept), B removed before A+B+C is ready: the previous result goes at once, the late answer is discarded, only A+C is committed", async ({ page }) => {
    const hold = gate();
    const log = await intercept(page, { eligibility: async ({ route, entry }) => { if (entry.n === 2) await hold.promise; await route.continue().catch(() => {}); } });
    await ready(page);
    await S.activateChannels(page, ["V1"], 2);                                              // C (E) added: A+B+E is prepared (held)
    await expect(S.syncTable(page)).toHaveAttribute("data-sync-updating", "");
    await expect.poll(() => log.filter((e) => e.endpoint === "eligibility").length).toBe(2);   // the A+B+E request has really been sent (the 120 ms coalescing window is over), so its answer is the late one
    await S.activateChannels(page, ["V1"], 1);                                              // B removed before it completes
    await expect(S.syncTable(page)).toHaveCount(0);                                         // the previous A+B is gone at once
    hold.release();
    await expect(S.syncTable(page).locator(".ww-tp-sync-participants")).toHaveText("2 recordings", { timeout: 20000 });
    const participants = (await snapshot(page)).controllers[0].participants;
    expect(participants).toHaveLength(2);
    const committed = await S.syncTable(page).locator("thead th[data-column-key]").evaluateAll((ths) => ths.map((th) => th.dataset.sourceId));
    expect(new Set(committed).size).toBe(2);                                                 // A and E: never the late A+B+E answer
    expect((await snapshot(page)).stats.discarded).toBeGreaterThanOrEqual(1);
    expect(log.filter((e) => e.endpoint === "eligibility")).toHaveLength(3);
  });

  test("the previous result also goes at once on a relevant source deletion and on a workspace reset while the new one is being prepared", async ({ page }) => {
    const hold = gate();
    await intercept(page, { eligibility: async ({ route, entry }) => { if (entry.n === 2) await hold.promise; await route.continue().catch(() => {}); } });
    await ready(page);
    await S.activateChannels(page, ["V1"], 2);
    await expect(S.syncTable(page)).toHaveAttribute("data-sync-updating", "");
    const bId = await H.section(page, 1).getAttribute("data-table-id");
    await page.evaluate((sid) => performRemoveSource(sid), bId);                            // a displayed participant is deleted
    await expect(S.syncTable(page)).toHaveCount(0);
    await page.evaluate(() => resetToNewWorkspace());                                       // and the workspace is reset
    await expect.poll(async () => (await snapshot(page)).mode).toBe(false);
    hold.release();
    await page.waitForTimeout(800);
    await expect(S.syncTable(page)).toHaveCount(0);
    expect((await snapshot(page)).controllers).toHaveLength(0);
  });

  test("a genuine timing correction of another recording does not disturb the previous result of an unaffected group", async ({ page }) => {
    const hold = gate();
    await intercept(page, { eligibility: async ({ route, entry }) => { if (entry.n === 2) await hold.promise; await route.continue().catch(() => {}); } });
    await H.openTable(page, [A, B, E, K]);
    await uploadBen(page);
    const id = await benId(page);
    await page.locator("#mainNavTablePageBtn").click();
    await page.locator("#wwTpSidebar [data-hcg-expand='all']").click();
    const ids = await idsByStation(page);
    await activateById(page, ids.STN_A, ["V1"]);
    await activateById(page, ids.STN_B, ["V1"]);
    await S.syncBtn(page).click();
    await S.waitSynchronised(page, 1);
    await H.waitLoaded(page, 0);
    await activateById(page, ids.STN_E, ["V1"]);                                            // STN_E joins: previous A+B kept, labelled
    await expect(S.syncTable(page)).toHaveAttribute("data-sync-updating", "");
    await assignReference(page, id, "480");                                                  // a real timing correction of ANOTHER recording of the workspace
    // the correction does not touch {A, B}: its previous result stays until the held preparation completes
    await expect(S.syncTable(page)).toHaveAttribute("data-sync-updating", "");
    hold.release();
    await expect(S.syncTable(page).locator(".ww-tp-sync-participants")).toHaveText("3 recordings", { timeout: 20000 });
  });
});

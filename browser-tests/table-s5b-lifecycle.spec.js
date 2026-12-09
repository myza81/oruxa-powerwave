// Table Page Redesign, Slice S5b-3 -- loading, failure presentation and request coordination of synchronised tables (owner decisions D7 and D8).
//
// The REAL backend answers; the table-group routes are intercepted and forwarded (route.fetch), so a test can HOLD a response, answer out of order, fail
// it (a 503 with Retry-After, a 422 resource limit, a refusal, a network error) or answer with a stale revision, WITHOUT a second union engine: whatever is
// not deliberately altered is the real backend's answer. What is under test is what the frontend does with each case:
//   D7  preparation never blocks the workspace; independent tables stay interactive; a refusal / resource limit / busy / network failure is shown near the
//       group with an honest message and a MANUAL Retry (Retry-After honoured); nothing retries on its own; a previous result is labelled and its time
//       controls are disabled while the next one is prepared; a failure never turns the mode OFF;
//   D8  rapid selection changes are coalesced into one preparation of the latest configuration; an obsolete answer -- success or failure -- never changes
//       the presentation; a revision conflict is recovered once and never in a loop; Unsynchronise, a source removal and a workspace change leave nothing
//       pending that can change the screen later.
// FIXTURES are synthetic (DEC-222).
const { test, expect } = require("./support/test");
const S = require("./support/table_s5b_helpers");
const { H, A, B } = S;
const E = { station: "STN_E", date: S.DATE, clock: "10:05:01.000500", file: "rec_e", rateHz: 500, durationS: 2 };

const ROUTE = /\/table-groups\/([^/]+)\/(eligibility|window|range|nearest)$/;
const CORS = { "access-control-allow-origin": "*", "access-control-allow-headers": "*", "access-control-expose-headers": "Retry-After", "content-type": "application/json" };

// Intercept the table-group routes. `rules`: an object of async functions keyed by endpoint, called with ({ route, entry, count }) and expected to settle
// the route themselves (route.continue / fulfill / abort); an endpoint without a rule is forwarded untouched. Returns the log of every request seen.
async function intercept(page, rules = {}) {
  const log = [];
  const counts = {};
  await page.route("**/table-groups/**", async (route) => {
    const request = route.request();
    const match = ROUTE.exec(new URL(request.url()).pathname);
    if (request.method() !== "POST" || !match) { await route.continue(); return; }
    counts[match[2]] = (counts[match[2]] || 0) + 1;
    const entry = { endpoint: match[2], group: decodeURIComponent(match[1]), body: request.postDataJSON(), n: counts[match[2]], at: Date.now() };
    log.push(entry);
    const rule = rules[match[2]];
    if (rule) await rule({ route, entry, count: counts[match[2]], log });
    else await route.continue();
  });
  return log;
}

const gate = () => { let release; const promise = new Promise((resolve) => { release = resolve; }); return { promise, release }; };
const fail = (route, status, code, extra = {}, headers = {}) => route.fulfill({ status, headers: { ...CORS, ...headers }, body: JSON.stringify({ detail: { code, message: extra.message || code, ...extra } }) });
const notes = (page) => page.locator("#wwTpWorkspace .ww-tp-sync-note");
const snapshot = (page) => page.evaluate(() => wwTpSyncSnapshot());
const group = async (page) => (await snapshot(page)).controllers[0];

async function openTwo(page, items = [A, B]) {
  await H.openTable(page, items);
  await S.activateChannels(page, ["V1"], 0);
  await S.activateChannels(page, ["V1"], 1);
}

test.describe("D7 preparation and failure presentation", () => {
  test("preparation does not block the workspace: independent tables stay interactive, the note is indeterminate, nothing is replaced until ready", async ({ page }) => {
    const hold = gate();
    await intercept(page, { eligibility: async ({ route }) => { await hold.promise; await route.continue(); } });
    await openTwo(page);
    await H.waitLoaded(page, 0);
    await S.syncBtn(page).click();
    await expect(notes(page)).toHaveCount(1);
    await expect(notes(page).first()).toHaveAttribute("data-kind", "preparing");
    await expect(notes(page).first()).toHaveText("Preparing the synchronised table…");       // no percentage, no invented progress
    await expect(S.visible(page)).toHaveCount(2);                                           // both independent tables are still shown
    await expect(S.syncTable(page)).toHaveCount(0);
    // the independent tables are fully usable meanwhile (their own controls, their own rows)
    await expect(H.section(page, 0).locator('.ww-tp-table-toolbar [data-action="apply"]')).toBeEnabled();
    await expect(S.syncBtn(page)).toBeEnabled();                                            // Unsynchronise stays available during preparation
    await expect(S.syncBtn(page)).toHaveText("Unsynchronise");
    hold.release();
    await S.waitSynchronised(page);
    await expect(notes(page)).toHaveCount(0);
    await expect(S.hiddenTables(page)).toHaveCount(2);
  });

  test("a busy backend: honest message, Retry-After honoured, no automatic retry, manual Retry succeeds; the mode stays ON", async ({ page }) => {
    let busy = true;
    const log = await intercept(page, {
      eligibility: async ({ route }) => {
        if (busy) await fail(route, 503, "table_sync_busy", { message: "busy" }, { "Retry-After": "2" });
        else await route.continue();
      },
    });
    await openTwo(page);
    await S.syncBtn(page).click();
    await expect(notes(page).first()).toHaveAttribute("data-kind", "busy");
    await expect(notes(page).first()).toContainText("The server is busy");
    await expect(S.visible(page)).toHaveCount(2);                                           // independent fallback
    expect(await S.syncBtn(page).textContent()).toBe("Unsynchronise");                      // a group failure does not switch the mode OFF
    const retry = notes(page).first().locator('[data-action="sync-retry"]');
    await expect(retry).toBeDisabled();                                                     // the server asked to wait
    await expect(notes(page).first().locator(".ww-tp-sync-note-text")).toContainText(/retry.*(available|wait)/i);   // and the reason is visible, not only in a tooltip
    await page.waitForTimeout(1500);
    expect(log.filter((e) => e.endpoint === "eligibility")).toHaveLength(1);                // nothing retried on its own
    await expect(retry).toBeEnabled({ timeout: 5000 });                                     // enabled once the wait is over
    await expect(notes(page).first().locator(".ww-tp-sync-note-text")).not.toContainText(/becomes available/i);   // the explanation goes with the wait
    busy = false;
    await retry.click();
    await S.waitSynchronised(page);
    expect(log.filter((e) => e.endpoint === "eligibility")).toHaveLength(2);
  });

  test("a resource limit is shown as such, the recordings stay independent, and the frontend promises nothing about fewer participants", async ({ page }) => {
    await intercept(page, { eligibility: async ({ route }) => fail(route, 422, "table_sync_resource_limit", { message: "limit" }) });
    await openTwo(page);
    await S.syncBtn(page).click();
    const note = notes(page).first();
    await expect(note).toHaveAttribute("data-kind", "resource");
    await expect(note).toContainText("exceeds the configured synchronisation resources");
    await expect(note).toContainText("may help");                                            // "may", never "will"
    await expect(note).not.toContainText("will");
    await expect(S.visible(page)).toHaveCount(2);
    await expect(S.hiddenTables(page)).toHaveCount(0);
  });

  test("a network failure and an unexpected server error are distinct, concise, retryable and do not loop", async ({ page }) => {
    let mode = "network";
    const log = await intercept(page, {
      eligibility: async ({ route }) => {
        if (mode === "network") await route.abort("failed");
        else if (mode === "error") await fail(route, 500, "internal_error", { message: "private detail that must not be shown: C:\\secret\\path" });
        else await route.continue();
      },
    });
    await openTwo(page);
    await S.syncBtn(page).click();
    await expect(notes(page).first()).toHaveAttribute("data-kind", "network");
    await expect(notes(page).first()).toContainText("could not be reached");
    mode = "error";
    await notes(page).first().locator('[data-action="sync-retry"]').click();
    await expect(notes(page).first()).toHaveAttribute("data-kind", "failed");
    await expect(notes(page).first()).not.toContainText("secret");                          // the server's text is never echoed: no private path or detail
    await page.waitForTimeout(1200);
    expect(log.filter((e) => e.endpoint === "eligibility")).toHaveLength(2);                // one per manual action, nothing else
    mode = "ok";
    await notes(page).first().locator('[data-action="sync-retry"]').click();
    await S.waitSynchronised(page);
  });

  test("an engineering refusal names the recording and an inactive bridge, keeps the membership, and is not retried", async ({ page }) => {
    const log = await intercept(page, {
      eligibility: async ({ route }) => route.fulfill({
        status: 200, headers: CORS, body: JSON.stringify({
          status: "refused", group: { group_id: "x", member_ids: [] }, tokens: { membership: "m", participants: "p", timing: "t", revision: "r" },
          refusals: [
            { code: "duplicate_timestamp_keys", gate: 2, source_id: null, message: "Recording A has repeated canonical timestamps.", reason: null },
            { code: "timestamp_anchor_not_authoritative", gate: 1, source_id: "not-displayed-bridge", message: "Its start time is not authoritative.", reason: "importer_fallback_timestamp" },
          ], preparation: { mode: "full", state: "not_applicable", exact_union_available: false }, participants: [],
        }),
      }),
    });
    await openTwo(page);
    await S.syncBtn(page).click();
    const note = notes(page).first();
    await expect(note).toHaveAttribute("data-kind", "refused");
    await expect(note).toContainText("cannot be synchronised");
    await expect(note).toContainText("Recording A has repeated canonical timestamps.");
    await expect(note).toContainText("not displayed, but links its timing");                // the inactive bridge is identified as such
    await expect(note.locator('[data-action="sync-retry"]')).toHaveCount(0);                // a deterministic refusal has no Retry
    await expect(S.visible(page)).toHaveCount(2);
    await page.waitForTimeout(1200);
    expect(log.filter((e) => e.endpoint === "eligibility")).toHaveLength(1);                // never retried automatically
    expect((await snapshot(page)).mode).toBe(true);
    expect((await group(page)).status).toBe("refused");
  });

  test("a participant is added: the previous result stays, labelled, with its time controls disabled; a removal invalidates it at once", async ({ page }) => {
    const hold = gate();
    const log = await intercept(page, {
      eligibility: async ({ route, count }) => { if (count === 2) await hold.promise; await route.continue(); },
    });
    await H.openTable(page, [A, B, E]);
    await S.activateChannels(page, ["V1"], 0);
    await S.activateChannels(page, ["V1"], 1);
    await S.syncBtn(page).click();
    await S.waitSynchronised(page);
    await H.waitLoaded(page, 0);
    await S.activateChannels(page, ["V1"], 2);                                              // E is added; the second preparation is held
    const sync = S.syncTable(page);
    await expect(sync).toHaveAttribute("data-sync-updating", "");
    const marker = sync.locator(".ww-tp-sync-updating");
    await expect(marker).toContainText("Previous result");
    await expect(marker).toContainText("3 recordings");                                     // the count of the desired participant set
    await expect(marker).toHaveAttribute("role", "status");                                 // announced politely, as before
    await expect(sync.locator(".ww-tp-sync-participants")).toHaveText("2 recordings");     // what is displayed is what it says
    // VE-12: the marker is visible without becoming a banner -- accent colour, at least medium weight, no background, the existing indicator, one line, no header growth
    const look = await sync.evaluate((section) => {
        const el = section.querySelector(".ww-tp-sync-updating");
        const cs = getComputedStyle(el);
        const peer = section.querySelector(".ww-tp-sync-participants").getBoundingClientRect();
        return {
            color: cs.color, accent: getComputedStyle(section.querySelector(".ww-tp-sync-icon")).color, weight: Number(cs.fontWeight),
            background: cs.backgroundColor, backgroundImage: cs.backgroundImage, animation: getComputedStyle(el, "::before").animationName,
            clipped: el.scrollWidth > el.clientWidth + 1, oneLine: el.getBoundingClientRect().height <= peer.height + 6,
            headHeight: section.querySelector(".ww-tp-sync-head").getBoundingClientRect().height,
        };
    });
    expect(look.color).toBe(look.accent);
    expect(look.weight).toBeGreaterThanOrEqual(500);
    expect(look.background).toBe("rgba(0, 0, 0, 0)");
    expect(look.backgroundImage).toBe("none");
    expect(look.animation).not.toBe("none");
    expect(look.clipped).toBe(false);
    expect(look.oneLine).toBe(true);
    for (const action of ["apply", "reset", "goto"]) await expect(sync.locator(`.ww-tp-table-toolbar [data-action="${action}"]`)).toBeDisabled();
    await expect(sync.locator('[data-role="note"]')).toContainText("unavailable while the synchronised table is being updated");
    expect(log.filter((e) => e.endpoint === "window").every((e) => e.body.participant_ids.length === 2)).toBe(true);   // no request for obsolete metadata after the change
    hold.release();
    await expect(S.syncTable(page)).not.toHaveAttribute("data-sync-updating", "");
    await expect(S.syncTable(page).locator(".ww-tp-sync-updating")).toHaveCount(0);        // gone when the preparation settles
    expect(await S.syncTable(page).locator(".ww-tp-sync-head").evaluate((el) => el.getBoundingClientRect().height)).toBeLessThanOrEqual(look.headHeight + 1);   // the marker did not grow the header
    await expect(S.syncTable(page).locator(".ww-tp-sync-participants")).toHaveText("3 recordings");
    await expect(S.syncTable(page).locator('.ww-tp-table-toolbar [data-action="apply"]')).toBeEnabled();
    // removing a participant: the union no longer represents the selection -- gone at once, independent tables again
    await S.activateChannels(page, ["V1"], 2);                                              // deactivate E's channel (the same row toggles it off)
    await expect(S.syncTable(page)).toHaveCount(1);                                         // A and B are still a pair: re-prepared
    await expect(S.syncTable(page).locator(".ww-tp-sync-updating")).toHaveCount(0);        // never shown as a "previous result"
  });
});

test.describe("D8 request coordination", () => {
  test("rapid selection changes are coalesced: one preparation, of the final configuration", async ({ page }) => {
    await H.openTable(page, [A, B, E]);
    const log = await intercept(page);
    await S.activateChannels(page, ["V1"], 0);
    await S.activateChannels(page, ["V1"], 1);
    await page.evaluate(() => wwTpSyncSetMode(true));
    await S.waitSynchronised(page);
    log.length = 0;
    // three selection events within the coalescing interval: E joins, A gains a channel, B loses its channel and gets it back
    await page.evaluate(() => {
      // the recordings' source ids in the sidebar's own order (the same order the specs use for "recording 0, 1, 2")
      const ids = Array.from(document.querySelectorAll("#wwTpChannelGroups details.source-recording"), (d) => d.querySelector("tr.channel-row--toggle").dataset.sourceId);
      WW_TPSEL_ADAPTER.setActive([{ kind: "analog", sourceId: ids[2], channelName: "V1", active: true }]);
      WW_TPSEL_ADAPTER.setActive([{ kind: "analog", sourceId: ids[0], channelName: "I1", active: true }]);
      WW_TPSEL_ADAPTER.setActive([{ kind: "analog", sourceId: ids[1], channelName: "V1", active: false }]);
      WW_TPSEL_ADAPTER.setActive([{ kind: "analog", sourceId: ids[1], channelName: "V1", active: true }]);
    });
    await expect(S.syncTable(page).locator(".ww-tp-sync-participants")).toHaveText("3 recordings");
    await expect.poll(async () => (await group(page)).status).toBe("ready");
    expect(log.filter((e) => e.endpoint === "eligibility")).toHaveLength(1);                // one preparation for four selection events
    expect(log.filter((e) => e.endpoint === "eligibility")[0].body.participants).toHaveLength(3);
  });

  test("an older preparation that answers late is discarded; the newer one stands", async ({ page }) => {
    const first = gate();
    const log = await intercept(page, { eligibility: async ({ route, count }) => { if (count === 1) await first.promise; await route.continue(); } });
    await H.openTable(page, [A, B, E]);
    await S.activateChannels(page, ["V1"], 0);
    await S.activateChannels(page, ["V1"], 1);
    await S.syncBtn(page).click();                                                          // preparation 1 (A, B) is held
    await expect.poll(() => log.filter((e) => e.endpoint === "eligibility").length).toBe(1);
    await S.activateChannels(page, ["V1"], 2);                                              // desired configuration changes: preparation 2 (A, B, E)
    await expect.poll(() => log.filter((e) => e.endpoint === "eligibility").length).toBe(2);
    await expect(S.syncTable(page).locator(".ww-tp-sync-participants")).toHaveText("3 recordings", { timeout: 15000 });
    first.release();                                                                        // the obsolete answer arrives now
    await page.waitForTimeout(800);
    await expect(S.syncTable(page).locator(".ww-tp-sync-participants")).toHaveText("3 recordings");
    const windows = log.filter((e) => e.endpoint === "window");
    expect(windows.every((e) => e.body.participant_ids.length === 3 || e.body.participant_ids.length === 2)).toBe(true);
    expect((await snapshot(page)).controllers).toHaveLength(1);
    expect((await snapshot(page)).stats.discarded).toBeGreaterThanOrEqual(1);
  });

  test("an obsolete failure never overwrites a newer success", async ({ page }) => {
    const first = gate();
    await intercept(page, { eligibility: async ({ route, count }) => { if (count === 1) { await first.promise; await fail(route, 503, "table_sync_busy", {}, { "Retry-After": "30" }); } else await route.continue(); } });
    await H.openTable(page, [A, B, E]);
    await S.activateChannels(page, ["V1"], 0);
    await S.activateChannels(page, ["V1"], 1);
    await S.syncBtn(page).click();
    await expect.poll(async () => (await group(page)).status).toBe("preparing");
    await S.activateChannels(page, ["V1"], 2);
    await expect(S.syncTable(page).locator(".ww-tp-sync-participants")).toHaveText("3 recordings", { timeout: 15000 });
    first.release();
    await page.waitForTimeout(800);
    await expect(notes(page)).toHaveCount(0);                                               // the stale 503 did not become a note
    expect((await group(page)).status).toBe("ready");
  });

  test("a revision conflict is recovered once; a second conflict is shown and never loops", async ({ page }) => {
    let conflicts = 0;
    const log = await intercept(page, {
      window: async ({ route, entry }) => {
        if (conflicts < 1) { conflicts += 1; await fail(route, 409, "table_group_revision_changed", { message: "changed", tokens: {} }); } else await route.continue();
      },
    });
    await openTwo(page);
    await S.syncBtn(page).click();
    await S.waitSynchronised(page);                                                         // recovered: prepared again and retried once
    expect(log.filter((e) => e.endpoint === "eligibility")).toHaveLength(2);
    expect((await snapshot(page)).stats.recoveries).toBe(1);

    // a second page: the window conflicts every time -> exactly one recovery, then the group failure is shown
    const page2log = [];
    await page.unroute("**/table-groups/**");
    await intercept(page, { window: async ({ route, entry }) => { page2log.push(entry); await fail(route, 409, "table_group_revision_changed", { message: "changed", tokens: {} }); } });
    await S.syncBtn(page).click();                                                          // Unsynchronise
    await S.syncBtn(page).click();                                                          // Synchronise again
    await expect(notes(page).first()).toHaveAttribute("data-kind", "failed", { timeout: 15000 });
    await expect(notes(page).first()).toContainText("changed again");
    const before = (await snapshot(page)).stats.preparations;
    await page.waitForTimeout(1200);
    expect((await snapshot(page)).stats.preparations).toBe(before);                         // no loop
  });

  test("Unsynchronise during preparation leaves nothing that can change the screen later", async ({ page }) => {
    const hold = gate();
    const log = await intercept(page, { eligibility: async ({ route }) => { await hold.promise; await route.continue().catch(() => {}); } });
    await openTwo(page);
    await S.syncBtn(page).click();
    await expect(notes(page).first()).toHaveAttribute("data-kind", "preparing");
    await S.syncBtn(page).click();                                                          // Unsynchronise
    await expect(S.syncBtn(page)).toHaveText("Synchronise");
    await expect(notes(page)).toHaveCount(0);
    hold.release();
    await page.waitForTimeout(1000);
    await expect(S.syncTable(page)).toHaveCount(0);                                         // the late answer did not resurrect a synchronised table
    await expect(S.visible(page)).toHaveCount(2);
    expect((await snapshot(page)).controllers).toHaveLength(0);
    expect(log.filter((e) => e.endpoint === "window")).toHaveLength(0);                     // and no window was requested for a dead preparation
  });

  test("a source removed during preparation: no synchronised table, no stale presentation", async ({ page }) => {
    const hold = gate();
    await intercept(page, { eligibility: async ({ route }) => { await hold.promise; await route.continue().catch(() => {}); } });
    await openTwo(page);
    await S.syncBtn(page).click();
    await expect(notes(page).first()).toHaveAttribute("data-kind", "preparing");
    const target = await H.section(page, 1).getAttribute("data-table-id");
    await page.evaluate((sid) => performRemoveSource(sid), target);
    await expect(S.visible(page)).toHaveCount(1);
    hold.release();
    await page.waitForTimeout(1000);
    await expect(S.syncTable(page)).toHaveCount(0);
    await expect(S.visible(page)).toHaveCount(1);
    await expect(S.syncBtn(page)).toBeEnabled();                                            // the mode is ON and stays so: Unsynchronise is available
    expect((await snapshot(page)).mode).toBe(true);
  });
});

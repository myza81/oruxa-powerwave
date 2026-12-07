// Table Page Redesign, Slice S5b-2 -- interaction state of synchronised tables (owner decision D6), against the REAL S5a-1 backend and independently computed
// expectations.
//
// What is under test:
//   * the first synchronisation starts with the COMPLETE union -- no filter of an independent table is inherited -- and Unsynchronise returns the independent
//     tables with their own filters, drafts and rows;
//   * the synchronised table's filter is kept as its CANONICAL interval (the two times the user applied): it survives Unsynchronise / Synchronise and a change
//     of the participants, where it is resolved again against the new union (never a row number), and it is never silently widened;
//   * full-coverage mode follows the current union when participants change; Reset returns to it;
//   * the vertical anchor is the topmost visible sample's own timestamp: it is restored after the union changes;
//   * Apply keeps the S4 contract (inclusive bounds, invalid bounds are neither swapped nor applied, a valid empty interval is an empty table), and Go to Time
//     uses the backend's nearest-row contract inside the applied interval (the earlier timestamp on a tie);
//   * a channel-only change keeps the prepared revision (no new eligibility) and the scroll position.
// Expectations are recomputed from the generators' own start and step in plain arithmetic -- never from the frontend or the backend. FIXTURES are synthetic.
const { test, expect } = require("./support/test");
const S = require("./support/table_s5b_helpers");
const { H, A, B } = S;

// E starts half a millisecond off A's grid, so its keys never coincide with A's: a 2 s recording at 500 Hz, t = 1000.5, 1002.5, ... 3000.5 ms.
const E = { station: "STN_E", date: S.DATE, clock: "10:05:01.000500", file: "rec_e", rateHz: 500, durationS: 2 };
const REC = { A: { startUs: 0, stepUs: 1000, n: 2001 }, B: { startUs: 500000, stepUs: 2000, n: 1001 }, E: { startUs: 1000500, stepUs: 2000, n: 1001 } };

// The union (in microseconds after A's start) of the named recordings, sorted.
function unionUs(...names) {
  const set = new Set();
  for (const name of names) for (let i = 0; i < REC[name].n; i += 1) set.add(REC[name].startUs + i * REC[name].stepUs);
  return Array.from(set).sort((x, y) => x - y);
}
const countIn = (union, loUs, hiUs) => union.filter((t) => t >= loUs && t <= hiUs).length;
const stamp = (ms) => "2026-03-06 10:05:" + String(Math.floor(ms / 1000)).padStart(2, "0") + "." + String(Math.round(ms * 1000) % 1000000).padStart(6, "0").replace(/0+$/, "").padEnd(3, "0");

const input = (section, role) => section.locator(`.ww-tp-table-toolbar [data-role="${role}"]`);
const control = (section, action) => section.locator(`.ww-tp-table-toolbar [data-action="${action}"]`);
const total = (section) => section.getAttribute("data-row-count");
const shown = (section) => section.getAttribute("data-shown-row-count");
const anchorNs = (section) => section.evaluate((el) => { const a = wwTpGridAnchor(el.dataset.tableId); return a ? a.elapsedNs : null; });
const timeState = (section) => section.evaluate((el) => wwTpTimeSnapshot(el.dataset.tableId));

async function applyRange(section, from, to) {
  await input(section, "from").fill(from);
  await input(section, "to").fill(to);
  await control(section, "apply").click();
}

async function openGroup(page, items, activations) {
  await H.openTable(page, items);
  for (const [index, names] of activations) await S.activateChannels(page, names, index);
}

async function synchronise(page) {
  await S.syncBtn(page).click();
  await S.waitSynchronised(page);
  await H.waitLoaded(page, await visibleIndexOfSync(page));
}

async function visibleIndexOfSync(page) {
  const ids = await S.visible(page).evaluateAll((els) => els.map((el) => el.dataset.tableId));
  return ids.findIndex((id) => id.startsWith("sync:"));
}

// Wait until a synchronised table shows exactly `rows` union rows and is no longer the "previous result".
async function waitUnion(page, rows) {
  const table = S.syncTable(page);
  await expect(table).toHaveAttribute("data-row-count", String(rows));
  await expect(table).not.toHaveAttribute("data-sync-updating", "");
  await expect(table).toHaveAttribute("data-state", "ready");
}

test.describe("D6 first synchronisation and mode switching", () => {
  test("the first synchronisation starts with the complete union; Unsynchronise returns the independent tables with their own filters and drafts", async ({ page }) => {
    await openGroup(page, [A, B], [[0, ["V1"]], [1, ["V1"]]]);
    await H.waitLoaded(page, 0);
    await H.waitLoaded(page, 1);
    // an independent filter on each table (A: 100..200 ms, B: 600..800 ms)
    await applyRange(H.section(page, 0), stamp(100), stamp(200));
    await expect(H.section(page, 0)).toHaveAttribute("data-shown-row-count", "101");
    await applyRange(H.section(page, 1), stamp(600), stamp(800));
    await expect(H.section(page, 1)).toHaveAttribute("data-shown-row-count", "101");      // B: 600, 602, ... 800
    const draftA = await input(H.section(page, 0), "from").inputValue();
    await input(H.section(page, 1), "to").fill("2026-03-06 10:05:01.5");                   // an unsent draft on B
    await synchronise(page);
    const sync = S.syncTable(page);
    const union = unionUs("A", "B");
    expect(await total(sync)).toBe(String(union.length));
    expect(await shown(sync)).toBe(String(union.length));                                  // the complete union: neither filter was inherited
    expect((await timeState(sync)).applied).toBeNull();
    // Unsynchronise: the independent tables are as they were
    await S.syncBtn(page).click();
    await expect(S.visible(page)).toHaveCount(2);
    await expect(H.section(page, 0)).toHaveAttribute("data-shown-row-count", "101");
    await expect(H.section(page, 1)).toHaveAttribute("data-shown-row-count", "101");
    expect(await input(H.section(page, 0), "from").inputValue()).toBe(draftA);
    expect(await input(H.section(page, 1), "to").inputValue()).toBe("2026-03-06 10:05:01.5");
    expect((await timeState(H.section(page, 1))).dirty).toBe(true);                          // the draft is still a draft
  });

  test("an applied filter of the synchronised table survives Unsynchronise / Synchronise as its canonical interval", async ({ page }) => {
    await openGroup(page, [A, B], [[0, ["V1"]], [1, ["V1"]]]);
    await synchronise(page);
    const sync = S.syncTable(page);
    await applyRange(sync, stamp(600), stamp(1500));
    await expect(sync).toHaveAttribute("data-shown-row-count", "901");
    await S.syncBtn(page).click();
    await expect(S.syncBtn(page)).toHaveText("Synchronise");
    await expect(S.syncTable(page)).toHaveCount(0);
    await S.syncBtn(page).click();
    await S.waitSynchronised(page);
    const again = S.syncTable(page);
    await expect(again).toHaveAttribute("data-shown-row-count", "901");                     // resolved again against the new revision
    await expect(again).toHaveAttribute("data-time-filter", "applied");
    expect(await input(again, "from").inputValue()).toBe(stamp(600));
    expect(await input(again, "to").inputValue()).toBe(stamp(1500));
  });
});

test.describe("D6 participant changes and group evolution", () => {
  test.beforeEach(async ({ page }) => {
    await openGroup(page, [A, B, E], [[0, ["V1"]], [1, ["V1"]]]);
  });

  test("an applied canonical interval is kept and resolved again when a participant is added; it is never widened", async ({ page }) => {
    const requests = S.trackGroupRequests(page);
    await synchronise(page);
    const sync = S.syncTable(page);
    await applyRange(sync, stamp(600), stamp(1500));
    const before = unionUs("A", "B");
    await expect(sync).toHaveAttribute("data-shown-row-count", String(countIn(before, 600000, 1500000)));   // 901
    await S.activateChannels(page, ["V1"], 2);                                                              // E joins the group's participants
    const after = unionUs("A", "B", "E");
    await waitUnion(page, after.length);
    const again = S.syncTable(page);
    await expect(again).toHaveAttribute("data-shown-row-count", String(countIn(after, 600000, 1500000)));  // 1151: the same interval over the larger union
    await expect(again).toHaveAttribute("data-time-filter", "applied");
    // the same canonical instants, written at the larger union's resolution (E's half-millisecond keys need four digits: .6000, not .600)
    expect(await input(again, "from").inputValue()).toBe("2026-03-06 10:05:00.6000");
    expect(await input(again, "to").inputValue()).toBe("2026-03-06 10:05:01.5000");
    const ranges = requests.range.map((r) => r.body);
    expect(ranges.length).toBeGreaterThanOrEqual(2);                                                       // Apply, then the restoration against the new revision
    for (const body of ranges) expect(body.participant_ids).toBeTruthy();
    expect(ranges[ranges.length - 1].participant_ids.length).toBe(3);
  });

  test("full-coverage mode follows the current union when a participant is added; Reset returns to it", async ({ page }) => {
    await synchronise(page);
    await expect(S.syncTable(page)).toHaveAttribute("data-row-count", String(unionUs("A", "B").length));
    await S.activateChannels(page, ["V1"], 2);
    await waitUnion(page, unionUs("A", "B", "E").length);
    const sync = S.syncTable(page);
    expect(await shown(sync)).toBe(String(unionUs("A", "B", "E").length));
    expect((await timeState(sync)).applied).toBeNull();
    // Apply, then Reset: complete current coverage, not a restrictive filter derived from the old one
    await applyRange(sync, stamp(100), stamp(110));
    await expect(sync).toHaveAttribute("data-shown-row-count", String(countIn(unionUs("A", "B", "E"), 100000, 110000)));
    await control(sync, "reset").click();
    await expect(sync).toHaveAttribute("data-shown-row-count", String(unionUs("A", "B", "E").length));
    await expect(sync).toHaveAttribute("data-time-filter", "none");
  });

  test("the scroll anchor is the topmost visible sample's timestamp and is restored after the union changes", async ({ page }) => {
    await synchronise(page);
    const sync = S.syncTable(page);
    await input(sync, "goto-input").waitFor({ state: "attached" });
    await control(sync, "goto").click();
    await sync.locator('[data-role="goto-input"]').fill(stamp(1200));
    await sync.locator('[data-action="goto-go"]').click();
    await expect(sync.locator(".ww-tp-row--target")).toHaveCount(1);
    const anchor = () => sync.evaluate((el) => { const a = wwTpGridAnchor(el.dataset.tableId); return a ? a.elapsedNs : null; });
    await expect.poll(anchor).toBe(1200 * 1e6);                                                    // the sample at 1200 ms is at the top
    await S.activateChannels(page, ["V1"], 2);
    await waitUnion(page, unionUs("A", "B", "E").length);
    // the exact timestamp still exists in the larger union, so it is exactly where it was (not the same row NUMBER: E's samples were inserted before it)
    await expect.poll(() => S.syncTable(page).evaluate((el) => { const a = wwTpGridAnchor(el.dataset.tableId); return a ? a.elapsedNs : null; })).toBe(1200 * 1e6);
    const row = await S.syncTable(page).evaluate((el) => wwTpGridAnchor(el.dataset.tableId).row);
    expect(row).toBe(unionUs("A", "B", "E").indexOf(1200000));
  });

  test("a channel-only change keeps the prepared revision (no new eligibility) and the scroll position", async ({ page }) => {
    const requests = S.trackGroupRequests(page);
    await synchronise(page);
    const sync = S.syncTable(page);
    await control(sync, "goto").click();
    await sync.locator('[data-role="goto-input"]').fill(stamp(1500));
    await sync.locator('[data-action="goto-go"]').click();
    await expect.poll(() => anchorNs(sync)).toBe(1500 * 1e6);
    const eligibilityBefore = requests.eligibility.length;
    await S.activateChannels(page, ["I1"], 0);                                                     // A gains a channel: same participants, same union
    await expect(sync.locator("thead th[data-column-key]")).toHaveCount(3);
    await expect(sync).toHaveAttribute("data-state", "ready");
    expect(requests.eligibility.length).toBe(eligibilityBefore);                                   // the tokens do not depend on channels: no new preparation
    await expect.poll(() => anchorNs(sync)).toBe(1500 * 1e6);
  });
});

test.describe("D6 Apply, Reset and Go to Time on a synchronised table", () => {
  test.beforeEach(async ({ page }) => {
    await openGroup(page, [A, B], [[0, ["V1"]], [1, ["V1"]]]);
    await synchronise(page);
  });

  test("bounds are inclusive; invalid bounds are neither swapped nor applied; a valid empty interval is an empty table that is not widened", async ({ page }) => {
    const sync = S.syncTable(page);
    // inclusive: exactly the samples at the bounds are in
    await applyRange(sync, stamp(100), stamp(104));
    await expect(sync).toHaveAttribute("data-shown-row-count", "5");
    const rows = await S.renderedRows(sync);
    expect(rows.map((r) => r.cells[0])).toEqual(["10:05:00.100", "10:05:00.101", "10:05:00.102", "10:05:00.103", "10:05:00.104"]);
    // From later than To: reported, nothing swapped, the previous interval stays
    await applyRange(sync, stamp(900), stamp(800));
    await expect(sync.locator('[data-role="note"]')).toContainText("From is later than To");
    await expect(sync).toHaveAttribute("data-shown-row-count", "5");
    // a valid interval with no sample (no recording has a sample after 2.5 s): an empty table, the headers stay, nothing is widened
    await applyRange(sync, stamp(2600), stamp(2700));
    await expect(sync).toHaveAttribute("data-shown-row-count", "0");
    await expect(sync.locator(".ww-tp-row--empty")).toHaveText("No native samples in the selected time range.");
    await expect(sync.locator("thead th")).toHaveCount(3);
    expect((await timeState(sync)).applied.rowEnd - (await timeState(sync)).applied.rowStart).toBe(0);
  });

  test("Go to Time resolves inside the applied interval; an equally near pair resolves to the earlier timestamp; outside the interval nothing moves", async ({ page }) => {
    const sync = S.syncTable(page);
    // 1000.5 ms lies exactly between the samples at 1000 and 1001 ms (A's grid): the earlier one
    await control(sync, "goto").click();
    await sync.locator('[data-role="goto-input"]').fill("2026-03-06 10:05:01.0005");
    await sync.locator('[data-action="goto-go"]').click();
    await expect.poll(() => sync.evaluate((el) => { const a = wwTpGridAnchor(el.dataset.tableId); return a ? a.elapsedNs : null; })).toBe(1000 * 1e6);
    // inside an applied interval; a target outside it is reported and the table is not moved
    await applyRange(sync, stamp(200), stamp(300));
    await expect(sync).toHaveAttribute("data-shown-row-count", "101");
    await control(sync, "goto").click();
    await sync.locator('[data-role="goto-input"]').fill(stamp(1500));
    await sync.locator('[data-action="goto-go"]').click();
    await expect(sync.locator('[data-role="goto-error"]')).toContainText("outside this table's displayed range");
    expect((await timeState(sync)).applied.rowEnd - (await timeState(sync)).applied.rowStart).toBe(101);   // the filter is unchanged
  });
});

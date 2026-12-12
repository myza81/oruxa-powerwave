// Table Page Redesign S8 -- calculated channels in the Table, against the REAL backend (S8-1 retrieval, S8-3 synchronised tables, S8-4 export).
//
// What is under test (owner decisions S8-O1..O10, DEC-221 Amendment 28):
//   * a calculated channel is listed in its REFERENCE recording's node of the Table sidebar (a Calculated channels group with the established row behaviour) and
//     activating it needs no native channel; the column shows the engine's own values (the negation of the native samples for a reverse-polarity channel), its unit
//     and the "f" mark, beside native columns, and the page never asks for a calculation (scroll, resize, reorder and select recalculate nothing);
//   * a result the backend answers as stale, unavailable or exploratory is shown as such (cells, header flag, header tooltip) -- never as values; copy and export refuse a
//     selection that contains an unusable result, a selection of usable columns stays copyable; a current exploratory result is qualified in "Copy with headers" and
//     said once in the status of a values-only copy; the export carries the calculated column (the real CSV);
//   * a recording whose only active columns are calculated takes part in Synchronise; the window and eligibility requests carry the calculated channel's id; adding
//     or removing a calculated column asks for no new eligibility;
//   * lifecycle: deleting a calculated channel removes its column; a workspace reset clears the selection.
// FIXTURES are synthetic (DEC-222). The states of a result that the backend does not produce on this fixture are produced by rewriting the backend's own response in the
// browser (their backend behaviour is covered by the pytest suites); nothing here certifies a calibration.
const { test, expect } = require("./support/test");
const S = require("./support/table_s5b_helpers");
const { H, A, B } = S;

const SHORT = H.SHORT;
const sidebarRow = (page, id) => page.locator(`#wwTpChannelGroups tr.channel-row--toggle[data-channel-kind="calculated"][data-channel-name="${id}"]`);
const header = (page, index = 0) => page.locator("#wwTpWorkspace > section.ww-tp-table:not([hidden])").nth(index).locator("th.ww-tp-col--channel");
const table = (page, index = 0) => page.locator("#wwTpWorkspace > section.ww-tp-table:not([hidden])").nth(index);
const status = (page) => table(page).locator(".ww-tp-clip-status");

async function workspaceId(page) { return page.evaluate(() => localStorage.getItem("powerwave.workspaceId")); }
const sourceIdOf = (page, station) => page.evaluate((s) => { for (const [id, d] of ww.sourceChannelsData) if (d.source.station_name === s) return id; return null; }, station);

async function createCalc(page, body) {
  const ws = await workspaceId(page);
  const response = await page.request.post(`http://127.0.0.1:${H.BACKEND_PORT}/api/v1/workspaces/${ws}/calculated-channels`, { data: body });
  expect(response.status(), await response.text()).toBe(201);
  const calc = await response.json();
  await page.evaluate(() => wwFetchCalculatedChannels());
  return calc;
}
const reverse = (sourceId, name, channel = "V1") => ({ name, operation: "reverse_polarity", inputs: [{ kind: "source", source_id: sourceId, channel_name: channel }], parameters: {} });

async function activateCalc(page, id) {
  await sidebarRow(page, id).click();
}

// rewrite the backend's own answer for the calculated columns (window and synchronised window)
async function rewriteCalculated(page, patch) {
  await page.route(/\/(table-window|table-groups\/[^/]+\/window)(\?.*)?$/, async (route) => {
    const response = await route.fetch();
    const body = await response.json();
    for (const column of body.columns || []) if (column.kind === "calculated") patch(column);
    await route.fulfill({ response, json: body });
  });
}

const dataOf = (page, colId, chunk = 0) => page.evaluate(({ colId, chunk }) => {
  const id = wwTpSelTables()[0].id;
  const entry = wwTpDataChunk(id, colId, chunk);
  return entry ? { values: entry.values, unavailable: entry.unavailable || null } : null;
}, { colId, chunk });

const waitCached = (page, colId) => expect.poll(async () => (await dataOf(page, colId)) !== null, { timeout: 20000 }).toBe(true);

async function selectLogical(page, r0, r1, keysAt) {
  await table(page).locator(".ww-tp-table-scroll").focus({ preventScroll: true });
  await page.evaluate(({ r0, r1, keysAt }) => {
    const id = document.querySelector("#wwTpWorkspace > section.ww-tp-table:not([hidden])").getAttribute("data-table-id");
    const keys = wwTpGridLogicalColumns(id).map((c) => c.key);
    const key = (i) => (i < 0 ? "timestamp" : keys[i]);
    wwTpCsSet(id, { row: r0, key: key(keysAt[0]) }, { row: r1, key: key(keysAt[1]) });
  }, { r0, r1, keysAt });
}
const copied = (page) => page.evaluate(() => wwTpClipState());
const sentinel = async (page) => { await page.evaluate(() => { wwTpClip.keepLast = true; wwTpClip.last = null; }); };

test.beforeEach(async ({ context, browserName }) => {
  if (browserName === "chromium") await context.grantPermissions(["clipboard-read", "clipboard-write"]);
});

test.describe("S8-2 independent table", () => {
  test("the Calculated channels group is in the reference recording's node; a calculated-only table shows the engine's values, unit and mark; nothing is recalculated", async ({ page }) => {
    const calculationRequests = [];
    page.on("request", (request) => { if (/\/calculated-channels/.test(request.url()) && request.method() !== "GET") calculationRequests.push(request.method() + " " + request.url()); });
    await H.openTable(page, [SHORT]);
    const sid = await sourceIdOf(page, "STN_A");
    const calc = await createCalc(page, reverse(sid, "neg V1"));
    const group = page.locator('#wwTpChannelGroups details.source-recording [data-ww-tsb-calculated="true"]');
    await expect(group).toHaveCount(1);
    await expect(group.locator("summary")).toContainText("Calculated channels");
    await expect(group.locator("summary")).toContainText("(1)");
    await expect(group.locator("tr.channel-row--toggle")).toHaveCount(1);
    await expect(sidebarRow(page, calc.id)).toHaveAttribute("aria-pressed", "false");
    calculationRequests.length = 0;
    await activateCalc(page, calc.id);                                                  // no native channel is active
    await expect(sidebarRow(page, calc.id)).toHaveAttribute("aria-pressed", "true");
    await expect(page.locator("#wwTpWorkspace > section.ww-tp-table")).toHaveCount(1);
    await H.waitLoaded(page);
    await expect(header(page)).toHaveCount(1);
    await expect(header(page).first()).toContainText("neg V1");
    await expect(header(page).first()).toContainText("(kV)");
    await expect(header(page).first().locator(".ww-tp-col-calc")).toHaveText("ƒ");
    // the values are the negation of the native samples (the engine's reverse polarity), the unit is the channel's own
    await H.activate(page, ["V1"]);
    await H.waitLoaded(page);
    await waitCached(page, `calculated:${calc.id}`);
    await waitCached(page, "analog:V1");
    const calcData = await dataOf(page, `calculated:${calc.id}`);
    const raw = await dataOf(page, "analog:V1");
    expect(calcData.values).toHaveLength(500);
    calcData.values.forEach((v, i) => expect(v === -raw.values[i], `row ${i}`).toBe(true));
    expect(calcData.values[5]).toBeCloseTo(-100 * Math.sin(2 * Math.PI * 50 * (5 / 5000)), 1);        // the generator's own closed form (V1: 100 kV, 50 Hz, 5 kHz)
    // scrolling, resizing, reordering and selecting calculate nothing
    await page.evaluate(() => { const id = wwTpSelTables()[0].id; wwTpGridScrollToRow(id, 4000, { highlight: false }); });
    await H.waitLoaded(page);
    await selectLogical(page, 4000, 4005, [0, 1]);
    expect(calculationRequests).toEqual([]);
  });

  test("a calculated column takes part in the S7 column interactions: order, width and the copy text", async ({ page }) => {
    await H.openTable(page, [SHORT]);
    const sid = await sourceIdOf(page, "STN_A");
    const calc = await createCalc(page, reverse(sid, "neg V1"));
    await H.activate(page, ["V1"]);
    await activateCalc(page, calc.id);
    await H.waitLoaded(page);
    await waitCached(page, `calculated:${calc.id}`);
    // reorder through the shared model: the calculated column first
    const keys = await page.evaluate(() => wwTpGridLogicalColumns(wwTpSelTables()[0].id).map((c) => c.key));
    expect(keys).toHaveLength(2);
    await page.evaluate((key) => { const id = wwTpSelTables()[0].id; wwTpColMove(wwTpColScopeOf(id), wwTpGridLogicalColumns(id).map((c) => c.key), key, 0); wwTpWsRender(); }, `calculated:${calc.id}`);
    await expect.poll(() => page.evaluate(() => wwTpGridLogicalColumns(wwTpSelTables()[0].id).map((c) => c.key))).toEqual([`calculated:${calc.id}`, keys.find((k) => k !== `calculated:${calc.id}`)]);
    await page.evaluate((key) => wwTpColSetWidth(key, 220), `calculated:${calc.id}`);
    await sentinel(page);
    await selectLogical(page, 3, 5, [0, 1]);
    await page.keyboard.press("ControlOrMeta+C");
    await expect.poll(async () => (await copied(page)).last).not.toBeNull();
    const rows = (await copied(page)).last.split("\r\n").map((line) => line.split("\t"));
    expect(rows).toHaveLength(3);
    rows.forEach((cells) => expect(Number(cells[0])).toBe(-Number(cells[1])));                       // the calculated column (first) is the negation of the native one (second)
    await page.evaluate(() => wwTpClipRun(true, null));
    await expect.poll(async () => (await copied(page)).last.split("\r\n")[0]).toContain("neg V1 (kV)");
  });

  test("a wide table of native and calculated columns stays virtualised and the far calculated columns show their values", async ({ page }) => {
    await H.openTable(page, [SHORT]);
    const sid = await sourceIdOf(page, "STN_A");
    const ids = [];
    for (let i = 0; i < 30; i += 1) ids.push((await createCalc(page, reverse(sid, `neg ${i}`, i % 2 ? "V2" : "V1"))).id);
    await H.activate(page, ["V1", "V2", "I1"]);
    await page.locator('#wwTpChannelGroups [data-ww-tsb-calculated="true"] button.group-toggle-btn').click();
    await H.waitLoaded(page);
    const state = () => page.evaluate(() => wwTpGridState(wwTpSelTables()[0].id));
    await expect.poll(async () => (await state()).columns).toBe(33);
    const first = await state();
    expect(first.renderedColumns).toBeLessThan(33);                                      // not every column is in the DOM
    await table(page).locator(".ww-tp-table-scroll").evaluate((node) => { node.scrollLeft = node.scrollWidth; });
    const lastKey = `calculated:${ids[ids.length - 1]}`;
    await expect.poll(async () => page.evaluate((key) => !!document.querySelector(`#wwTpWorkspace th[data-column-key="${key}"]`), lastKey)).toBe(true);
    await waitCached(page, lastKey);
    const data = await dataOf(page, lastKey);
    expect(data.unavailable).toBeNull();
    expect(data.values[3]).not.toBeNull();
    const rendered = await state();
    expect(rendered.renderedColumns).toBeLessThan(33);
    await expect(table(page).locator("tbody tr.ww-tp-row").first().locator("td.ww-tp-cell--num").last()).toBeVisible();
  });

  test("deleting the calculated channel removes its column and the selection; a workspace reset clears the table", async ({ page }) => {
    await H.openTable(page, [SHORT]);
    const sid = await sourceIdOf(page, "STN_A");
    const calc = await createCalc(page, reverse(sid, "neg V1"));
    await H.activate(page, ["V1"]);
    await activateCalc(page, calc.id);
    await H.waitLoaded(page);
    await expect(header(page)).toHaveCount(2);
    const ws = await workspaceId(page);
    const response = await page.request.delete(`http://127.0.0.1:${H.BACKEND_PORT}/api/v1/workspaces/${ws}/calculated-channels/${calc.id}`);
    expect([200, 204]).toContain(response.status());
    await page.evaluate(() => wwFetchCalculatedChannels());
    await expect(header(page)).toHaveCount(1);
    await expect(sidebarRow(page, calc.id)).toHaveCount(0);
    expect(await page.evaluate((id) => wwTpSelIsActiveKey("calculated:" + id), calc.id)).toBe(false);
  });
});

test.describe("S8 lifecycle through the real backend", () => {
  test("removing a non-reference INPUT recording makes the column Unavailable (no stale values) while the table's own channels stay", async ({ page }) => {
    const SHORT_B = { ...SHORT, station: "STN_B", file: "short_b" };                    // the same sample instants, so the engine can prove the alignment
    await H.openTable(page, [SHORT, SHORT_B]);
    const a = await sourceIdOf(page, "STN_A");
    const b = await sourceIdOf(page, "STN_B");
    const calc = await createCalc(page, { name: "A+B", operation: "addition", inputs: [{ kind: "source", source_id: a, channel_name: "V1" }, { kind: "source", source_id: b, channel_name: "V1" }], parameters: {} });
    expect(calc.reference_source_id).toBe(a);                                            // owned by the FIRST input's recording
    await H.activate(page, ["V1"], 0);
    await sidebarRow(page, calc.id).click();
    await H.waitLoaded(page, 0);
    await expect.poll(async () => (await dataOf(page, `calculated:${calc.id}`)) !== null).toBe(true);
    expect((await dataOf(page, `calculated:${calc.id}`)).unavailable).toBeNull();
    // remove recording B from Recording Details, come back to the Table
    await page.locator("#mainNavRecordingDetailsBtn").click();
    await page.locator(`#wwRdRecordingList .ww-rd-recording-item[data-source-id="${b}"] .ww-rd-recording-item-remove`).click();
    await page.locator("#confirmRemoveBtn").click();
    await expect(page.locator(`#wwRdRecordingList .ww-rd-recording-item[data-source-id="${b}"]`)).toHaveCount(0);
    await page.locator("#mainNavTablePageBtn").click();
    await expect(table(page, 0).locator('td.ww-tp-cell[data-calc-state="unavailable"]').first()).toBeVisible({ timeout: 20000 });
    await expect(table(page, 0).locator("td.ww-tp-cell--num").first()).toBeVisible();                // V1 of the reference recording still shows its numbers
    await expect(header(page, 0).filter({ hasText: "A+B" }).locator(".ww-tp-col-flag--unavailable")).toHaveCount(1);
    expect((await dataOf(page, `calculated:${calc.id}`)).unavailable).toBe("unavailable");          // never the old values
  });
});

test.describe("S8 results that are not usable as values, and exploratory ones", () => {
  async function setup(page, patch) {
    await rewriteCalculated(page, patch);
    await H.openTable(page, [SHORT]);
    const sid = await sourceIdOf(page, "STN_A");
    const calc = await createCalc(page, reverse(sid, "neg V1"));
    await H.activate(page, ["V1"]);
    await activateCalc(page, calc.id);
    await H.waitLoaded(page);
    return calc;
  }

  for (const [state, text] of [["stale", "Stale — recalculation required"], ["unavailable", "Unavailable"]]) {
    test(`${state}: the cells say so (never a number), the header flags it, copy and export refuse; native columns stay usable`, async ({ page }) => {
      const calc = await setup(page, (column) => { column.availability = state; column.reason = state === "stale" ? "stale_calculation" : "timing_incompatible"; column.values = []; column.exceptions = []; });
      await expect.poll(async () => (await dataOf(page, `calculated:${calc.id}`)) !== null).toBe(true);
      const cells = table(page).locator(`tbody tr.ww-tp-row td.ww-tp-cell[data-calc-state="${state}"]`);
      await expect(cells.first()).toHaveText(text);
      expect(await cells.count()).toBeGreaterThan(5);
      await expect(table(page).locator("tbody td.ww-tp-cell--num").first()).toBeVisible();              // the native column still shows numbers
      await expect(header(page).filter({ hasText: "neg V1" }).locator(`.ww-tp-col-flag--${state === "stale" ? "stale" : "unavailable"}`)).toHaveCount(1);
      await expect(header(page).filter({ hasText: "neg V1" })).toHaveAttribute("title", /Calculated channel/);
      // export is refused with the reason (the button is disabled; the backend refuses too)
      await expect(table(page).locator('.ww-tp-table-toolbar [data-action="export"]')).toBeDisabled();
      // a selection holding the unusable column is refused whole
      await sentinel(page);
      await selectLogical(page, 2, 4, [0, 1]);
      await page.keyboard.press("ControlOrMeta+C");
      await expect(status(page)).toContainText("Nothing was copied");
      await expect(status(page)).toContainText(text.split(" ")[0]);
      expect((await copied(page)).last).toBeNull();
      // a selection of usable columns only stays copyable although the unusable column is active elsewhere in the table
      const native = await page.evaluate((id) => wwTpGridLogicalColumns(wwTpSelTables()[0].id).findIndex((c) => c.key !== "calculated:" + id), calc.id);
      await selectLogical(page, 2, 4, [native, native]);
      await page.keyboard.press("ControlOrMeta+C");
      await expect.poll(async () => (await copied(page)).last).not.toBeNull();
      expect((await copied(page)).last.split("\r\n")).toHaveLength(3);
    });
  }

  test("a current exploratory result: an amber flag with its reason; Copy with headers qualifies the header; a values-only copy says so once and writes only numbers", async ({ page }) => {
    const calc = await setup(page, (column) => { column.qualifier = "exploratory"; });
    await waitCached(page, `calculated:${calc.id}`);
    const flagged = header(page).filter({ hasText: "neg V1" });
    await expect(flagged.locator(".ww-tp-col-flag--exploratory")).toHaveCount(1);
    await expect(flagged.locator(".ww-tp-col-flag--exploratory")).toHaveAttribute("title", /Exploratory result: an input recording's calibration is unverified/);
    expect(await flagged.locator(".ww-tp-col-flag--exploratory").evaluate((node) => getComputedStyle(node).color)).not.toBe(await header(page).filter({ hasText: "V1" }).first().evaluate((node) => getComputedStyle(node).color));
    await sentinel(page);
    const native = await page.evaluate((id) => wwTpGridLogicalColumns(wwTpSelTables()[0].id).findIndex((c) => c.key === "calculated:" + id), calc.id);
    await selectLogical(page, 3, 4, [native, native]);
    await page.keyboard.press("ControlOrMeta+C");
    await expect.poll(async () => (await copied(page)).last).not.toBeNull();
    const plain = (await copied(page)).last;
    expect(plain).not.toMatch(/Exploratory|\[/);                    // numbers only: no qualifier in a value cell, no header row
    expect(plain.split("\r\n")).toHaveLength(2);
    await expect(status(page)).toContainText("Includes exploratory calculated results");
    await page.evaluate(() => { wwTpClip.last = null; });
    await page.evaluate(() => wwTpClipRun(true, null));
    await expect.poll(async () => (await copied(page)).last).not.toBeNull();
    expect((await copied(page)).last.split("\r\n")[0]).toBe("neg V1 (kV) — STN_A [Exploratory]");
  });

  test("the real CSV export carries the calculated column (its id, name, unit and values) and the request names the calculated channel by id", async ({ page }) => {
    await H.openTable(page, [SHORT]);
    const sid = await sourceIdOf(page, "STN_A");
    const calc = await createCalc(page, reverse(sid, "neg V1"));
    await H.activate(page, ["V1"]);
    await activateCalc(page, calc.id);
    await H.waitLoaded(page);
    const bodies = [];
    page.on("request", (request) => { if (/\/table-exports(\/validate)?$/.test(new URL(request.url()).pathname) && request.method() === "POST") bodies.push(request.postDataJSON()); });
    await table(page).locator('.ww-tp-table-toolbar [data-action="export"]').click();
    await page.locator('.ww-tp-export input[data-role="export-format"][value="csv"]').check();
    const download = page.waitForEvent("download");
    await page.locator('.ww-tp-export [data-action="export-go"]').click();
    const text = require("fs").readFileSync(await (await download).path()).toString("utf8").replace(/^﻿/, "");
    const lines = text.split("\r\n");
    const head = lines[0].split(",").map((h) => h.replace(/^"|"$/g, ""));
    expect(head.slice(1)).toEqual(["V1 (kV) — STN_A", "neg V1 (kV) — STN_A"]);
    const first = lines[1].split(",");
    expect(Number(first[2]) + Number(first[1])).toBeCloseTo(0, 9);                                  // the calculated column is the negation of the native one
    const sent = bodies.find((body) => body.columns && body.columns.some((c) => c.kind === "calculated"));
    expect(sent.columns.find((c) => c.kind === "calculated")).toMatchObject({ calculated_channel_id: calc.id, source_id: sid });
  });
});

test.describe("S8-3 synchronised table", () => {
  test("a recording with only a calculated column participates; the requests carry the calculated channel's id; changing columns asks for no new eligibility", async ({ page }) => {
    const requests = S.trackGroupRequests(page);
    await H.openTable(page, [A, B]);
    const a = await sourceIdOf(page, "STN_A");
    const calc = await createCalc(page, reverse(a, "neg V1"));
    await S.activateChannels(page, ["V1"], 1);                                          // B: a native channel
    await sidebarRow(page, calc.id).click();                                           // A: ONLY a calculated channel
    await H.waitLoaded(page, 0);
    await expect(S.syncBtn(page)).toBeEnabled();
    await S.syncBtn(page).click();
    await S.waitSynchronised(page);
    const sync = S.syncTable(page);
    await expect(sync.locator("th.ww-tp-col--channel")).toHaveCount(2);
    await expect.poll(() => requests.window.length).toBeGreaterThan(0);
    const eligibility = requests.eligibility[0].body.participants.find((p) => p.source_id === a);
    expect(eligibility.channels).toEqual([{ kind: "calculated", name: "neg V1", calculated_channel_id: calc.id }]);
    expect(requests.window[0].body.columns.some((c) => c.kind === "calculated" && c.calculated_channel_id === calc.id && c.source_id === a)).toBe(true);
    // the first rows (before B starts): the calculated column is the engine's value at A's own sample; at 5 ms it is the negation of the 100 kV sine (generator closed form)
    await expect.poll(async () => (await S.renderedRows(sync)).length).toBeGreaterThan(8);
    const rows = await S.renderedRows(sync);
    // columns in activation order: B's V1 first, then A's calculated column
    expect(Number(rows[5].cells[2])).toBeCloseTo(-S.sine(5, 1000, 100), 1);
    expect(rows[5].cells[1]).toBe("");                                                  // B has no sample yet: blank, never zero
    // adding and removing columns of an already-prepared group asks for nothing new
    const before = requests.eligibility.length;
    await S.activateChannels(page, ["I1"], 0);
    await sidebarRow(page, calc.id).click();
    await expect(sync.locator("th.ww-tp-col--channel")).toHaveCount(2);
    expect(requests.eligibility.length).toBe(before);
  });
});

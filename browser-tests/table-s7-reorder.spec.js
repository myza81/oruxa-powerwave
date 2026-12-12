// Table Page Redesign S7-3 -- column reordering and its integration with the S6 export, against the REAL backend.
//
// What is under test (DEC-221 Amendment 24, O-4 / O-5):
//   * a header drag (after 4 px, never from the resize handle) moves a column; the Timestamp column is frozen, first and cannot be moved; Escape cancels; a click is a click;
//   * the drop position is computed from the logical geometry, so it works across the virtualised columns and with horizontal edge auto-scroll;
//   * every value stays under its own channel's header (checked against the generator's own numbers), and a reorder asks the backend for nothing and does not rebuild a
//     synchronised table's prepared union;
//   * the keyboard alternative (Alt+Shift+Left / Right, the header menu) and the lifecycle (remove / reactivate, navigation, Synchronise / Unsynchronise isolation, reset);
//   * the S6 CSV follows the CURRENT logical order for an independent and a synchronised table, including channels outside the rendered window; an export already
//     being generated keeps the column order of its own request.
// FIXTURES are synthetic (DEC-222).
const fs = require("fs");
const { test, expect } = require("./support/test");
const S = require("./support/table_s5b_helpers");
const { H, A, B } = S;
const { syntheticComtrade } = require("./support/synthetic_comtrade");

const RATE = 1000;
const NAMES = Array.from({ length: 40 }, (_, i) => `CH${String(i).padStart(2, "0")}`);
const channelSet = () => NAMES.map((name, i) => ({ name, unit: "kV", phase: "A", amplitude: 10 + i, frequencyHz: 20 + ((i * 7) % 41), phaseShiftRad: (i * 0.37) % 6.28 }));
const sineValue = (channel, row) => {
  const raw = Math.round(Math.sin(2 * Math.PI * channel.frequencyHz * (row / RATE) + (channel.phaseShiftRad || 0)) * 30000);
  return raw * (channel.amplitude / 30000);
};
const REC = { station: "STN_O", date: "06/03/2026", clock: "10:05:00.000000", file: "reorder", rateHz: RATE, durationS: 2 };

async function openWide(page, viewport = { width: 1280, height: 900 }) {
  await page.setViewportSize(viewport);
  await H.routeConfigWithTablePage(page);
  await page.goto("/index.html");
  const channels = channelSet();
  const { cfg, dat } = syntheticComtrade({ station: REC.station, date: REC.date, startClock: REC.clock, triggerClock: REC.clock, rateHz: RATE, durationS: REC.durationS, channels, digital: [] });
  await page.locator("#wwRdUploadBtn").first().click();
  await page.locator("#uploadModalFile_0").setInputFiles({ name: "o.cfg", mimeType: "application/octet-stream", buffer: cfg });
  await page.locator("#uploadModalFile_1").setInputFiles({ name: "o.dat", mimeType: "application/octet-stream", buffer: dat });
  await page.locator("#uploadModalSubmitBtn").click();
  await page.locator("#uploadModalOverlay").waitFor({ state: "hidden" });
  await page.locator("#mainNavTablePageBtn").click();
  await expect(page.locator("#pageTable")).toBeVisible();
  await page.locator("#wwTpSidebar [data-hcg-expand='all']").click();
  await H.activate(page, NAMES);
  await H.waitLoaded(page);
  return channels;
}
const table = (page) => page.locator("#wwTpWorkspace > section.ww-tp-table:not([hidden])").first();
const scroller = (page) => table(page).locator(".ww-tp-table-scroll");
const header = (page, name) => table(page).locator(`thead th.ww-tp-col--channel[data-channel-name="${name}"]`);
const timeHeader = (page) => table(page).locator("thead th.ww-tp-col--time");
const orderOf = (page, index = 0) => page.evaluate((i) => {
  const sections = Array.from(document.querySelectorAll("#wwTpWorkspace > section.ww-tp-table:not([hidden])"));
  return wwTpGridLogicalColumns(sections[i].getAttribute("data-table-id")).map((c) => c.name);
}, index);

async function settled(page) {
  await expect.poll(async () => page.evaluate(() => {
    const section = document.querySelector("#wwTpWorkspace > section.ww-tp-table:not([hidden])");
    const sr = section.querySelector(".ww-tp-table-scroll").getBoundingClientRect();
    const time = section.querySelector("thead th.ww-tp-col--time").getBoundingClientRect();
    const gaps = Array.from(section.querySelectorAll("thead th.ww-tp-col--gap")).map((g) => g.getBoundingClientRect());
    return section.getAttribute("data-state") === "ready" && !gaps.some((g) => g.right > time.right + 1 && g.left < sr.right - 1);
  }), { timeout: 15000 }).toBe(true);
}

// Every rendered cell shows the generator's own value for the channel whose HEADER is above it.
async function expectValuesUnderOwnHeaders(page, channels) {
  await page.evaluate(() => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve))));   // the rows are redrawn in the frame after the headers
  const grid = await page.evaluate(() => {
    const section = document.querySelector("#wwTpWorkspace > section.ww-tp-table:not([hidden])");
    const walk = (tr, selector) => { let col = 0; const out = []; for (const cell of tr.children) { if (cell.matches(selector)) out.push({ col, text: cell.textContent, cls: cell.className, name: cell.getAttribute("data-channel-name") }); col += Number(cell.getAttribute("colspan") || 1); } return out; };
    return { head: walk(section.querySelector("thead tr"), "th.ww-tp-col--channel"), rows: Array.from(section.querySelectorAll("tbody tr.ww-tp-row")).slice(0, 12).map((tr) => ({ row: Number(tr.getAttribute("data-row")), cells: walk(tr, "td.ww-tp-cell--num, td.ww-tp-cell--loading") })) };
  });
  const byName = new Map(channels.map((c) => [c.name, c]));
  let compared = 0;
  for (const row of grid.rows) for (const cell of row.cells) {
    const head = grid.head.find((h) => h.col === cell.col);
    expect(head, `a header sits above column ${cell.col}`).toBeTruthy();
    if (cell.cls.includes("loading")) continue;
    expect(cell.text, `${head.name} at row ${row.row}`).toBe(String(sineValue(byName.get(head.name), row.row)));
    compared += 1;
  }
  expect(compared).toBeGreaterThan(10);
}

// Drag a header by its name (never its resize handle) to a pointer position, with the real mouse.
async function dragHeader(page, name, toX, { release = true, toY = null, hold = 0 } = {}) {
  const box = await header(page, name).boundingBox();
  const x = box.x + 12;
  const y = box.y + box.height / 2;
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(x + 8, y, { steps: 2 });
  await page.mouse.move(toX, toY === null ? y : toY, { steps: 8 });
  if (hold) await page.waitForTimeout(hold);
  if (release) await page.mouse.up();
}

test.describe("S7-3 reordering (independent table)", () => {
  let channels;
  test.beforeEach(async ({ page }) => { channels = await openWide(page); await settled(page); });

  test("a header drag moves the column to the indicated place; every value stays under its own header; nothing is requested", async ({ page }) => {
    const requests = [];
    page.on("request", (request) => { if (["fetch", "xhr"].includes(request.resourceType())) requests.push(request.url()); });
    const stats = await page.evaluate(() => wwTpDataStats().requests);
    const target = await header(page, "CH01").boundingBox();
    await dragHeader(page, "CH04", target.x + 8);                                                  // the left half of CH01: insert before it
    await expect.poll(() => orderOf(page)).toEqual(["CH00", "CH04", "CH01", "CH02", "CH03", ...NAMES.slice(5)]);
    await settled(page);
    await expectValuesUnderOwnHeaders(page, channels);
    // the DOM order of the headers is the logical order
    const domOrder = await page.evaluate(() => Array.from(document.querySelectorAll("thead th.ww-tp-col--channel")).map((th) => th.getAttribute("data-channel-name")));
    expect(domOrder.slice(0, 6)).toEqual(["CH00", "CH04", "CH01", "CH02", "CH03", "CH05"]);
    expect(requests, "a reorder asks the backend for nothing").toEqual([]);
    expect(await page.evaluate(() => wwTpDataStats().requests)).toBe(stats);
    // the sidebar's activation state is untouched
    expect(await page.evaluate(() => wwTpSelTables()[0].keys.length)).toBe(40);
    expect(await page.evaluate(() => document.getElementById("wwTpWorkspace").classList.contains("ww-tp-col-moving"))).toBe(false);
    expect(await page.locator(".ww-tp-col-insert, .ww-tp-col-ghost").count()).toBe(0);
  });

  test("dropping to the right half of a column inserts after it, dropping past the last column appends, dropping at the Timestamp inserts first", async ({ page }) => {
    const c3 = await header(page, "CH03").boundingBox();
    await dragHeader(page, "CH00", c3.x + c3.width - 8);
    await expect.poll(() => orderOf(page)).toEqual(["CH01", "CH02", "CH03", "CH00", ...NAMES.slice(4)]);
    const ts = await timeHeader(page).boundingBox();
    await dragHeader(page, "CH03", ts.x + 10);
    await expect.poll(async () => (await orderOf(page))[0]).toBe("CH03");
    expect((await timeHeader(page).evaluate((th) => Array.from(th.parentElement.children).indexOf(th)))).toBe(0);   // the Timestamp header is still the first
    const sr = await scroller(page).boundingBox();
    await dragHeader(page, "CH01", sr.x + sr.width - 3, { hold: 50 });                                              // the far right edge: scrolls, then the drop is computed after the scroll
    await expect.poll(async () => (await orderOf(page)).indexOf("CH01")).toBeGreaterThan(4);
    await expectValuesUnderOwnHeaders(page, channels);
  });

  test("the Timestamp column cannot be moved; a click or a 2 px wobble is not a drag; Escape cancels", async ({ page }) => {
    const before = await orderOf(page);
    const ts = await timeHeader(page).boundingBox();
    await page.mouse.move(ts.x + 12, ts.y + 10);
    await page.mouse.down();
    await page.mouse.move(ts.x + 300, ts.y + 10, { steps: 6 });
    await page.mouse.up();
    expect(await orderOf(page)).toEqual(before);
    expect(await page.locator(".ww-tp-col-ghost").count()).toBe(0);
    const c1 = await header(page, "CH01").boundingBox();
    await page.mouse.move(c1.x + 12, c1.y + 10);
    await page.mouse.down();
    await page.mouse.move(c1.x + 14, c1.y + 11);
    await page.mouse.up();
    expect(await orderOf(page)).toEqual(before);
    // Escape during a drag
    const c6 = await header(page, "CH06").boundingBox();
    await dragHeader(page, "CH01", c6.x + 8, { release: false });
    await expect(page.locator(".ww-tp-col-ghost")).toBeVisible();
    await expect(page.locator(".ww-tp-col-insert")).toBeVisible();
    await page.keyboard.press("Escape");
    await page.mouse.up();
    expect(await orderOf(page)).toEqual(before);
    await expect(page.locator(".ww-tp-col-ghost")).toHaveCount(0);
  });

  test("a drag across virtualised columns: edge auto-scroll brings far columns into reach, and the dropped column lands beyond the rendered run", async ({ page }) => {
    const sr = await scroller(page).boundingBox();
    // the furthest column a drop could reach WITHOUT scrolling: the one under the right edge of the grid region at the start
    const reachable = await page.evaluate(() => { const id = wwTpSelTables()[0].id; const r = document.querySelector("#wwTpWorkspace .ww-tp-table-scroll").getBoundingClientRect(); return wwTpGridColumnAtClientX(id, r.right - 2).index; });
    await dragHeader(page, "CH00", sr.x + sr.width - 6, { release: false, hold: 2000 });
    const scrolled = await scroller(page).evaluate((el) => el.scrollLeft);
    expect(scrolled, "the grid scrolled while the pointer waited at the edge").toBeGreaterThan(600);
    // now over some column: release there
    const hit = await page.evaluate(() => { const t = wwTpSelTables()[0]; const r = wwTpGridColumnClientRange(t.id, wwTpGridColumnAtClientX(t.id, window.innerWidth - 400).index); return { left: r.left, right: r.right }; });
    await page.mouse.move(hit.left + 6, sr.y + 20, { steps: 4 });
    await page.mouse.up();
    const order = await orderOf(page);
    expect(order.indexOf("CH00"), "the column landed beyond anything a drop could reach without the auto-scroll").toBeGreaterThan(reachable);
    await settled(page);
    await expectValuesUnderOwnHeaders(page, channels);
    expect(await page.locator(".ww-tp-col-ghost, .ww-tp-col-insert").count()).toBe(0);
  });

  test("keyboard: Alt+Shift+Right / Left move the focused header and keep it focused; the menu moves and resets; Timestamp has no move items", async ({ page }) => {
    await header(page, "CH02").focus();
    await page.keyboard.press("Alt+Shift+ArrowRight");
    await page.keyboard.press("Alt+Shift+ArrowRight");
    await expect.poll(() => orderOf(page)).toEqual(["CH00", "CH01", "CH03", "CH04", "CH02", ...NAMES.slice(5)]);
    await expect(header(page, "CH02")).toBeFocused();
    await expect(page.locator("body > .ww-tp-sr-only[role='status']")).toContainText("CH02 moved to position 5 of 40");
    await page.keyboard.press("Alt+Shift+ArrowLeft");
    await expect.poll(async () => (await orderOf(page)).indexOf("CH02")).toBe(3);
    await page.keyboard.press("Enter");
    await page.locator(".ww-tp-menu [role=menuitem]", { hasText: "Move left" }).click();
    await expect.poll(async () => (await orderOf(page)).indexOf("CH02")).toBe(2);
    await expectValuesUnderOwnHeaders(page, channels);
    await header(page, "CH02").press("Alt+Shift+ArrowRight");                       // back to a non-default order, so there is something to reset
    await expect.poll(async () => (await orderOf(page)).indexOf("CH02")).toBe(3);
    await header(page, "CH02").press("Enter");
    await page.locator(".ww-tp-menu [role=menuitem]", { hasText: "Reset column order" }).click();
    await expect.poll(() => orderOf(page)).toEqual(NAMES);
    await timeHeader(page).focus();
    await page.keyboard.press("Enter");
    const labels = await page.locator(".ww-tp-menu [role=menuitem]").allTextContents();
    expect(labels.filter((l) => /Move/.test(l))).toEqual([]);
    await page.keyboard.press("Escape");
    // a column outside the rendered run moves by keyboard too (the keyboard reveals it first)
    await page.evaluate(() => { const t = wwTpSelTables()[0]; wwTpCiFocusHeader(t.id, t.keys[33]); });
    await expect(header(page, "CH33")).toBeFocused();
    await page.keyboard.press("Alt+Shift+ArrowLeft");
    await expect.poll(async () => (await orderOf(page)).indexOf("CH33")).toBe(32);
    await expect(header(page, "CH33")).toBeFocused();
  });

  test("lifecycle: the order survives scrolling and Table / Waveform navigation; a removed channel leaves it and returns at the end; a workspace reset clears it", async ({ page }) => {
    const c2 = await header(page, "CH02").boundingBox();
    await dragHeader(page, "CH04", c2.x + 8);
    await expect.poll(async () => (await orderOf(page)).indexOf("CH04")).toBe(2);
    await scroller(page).evaluate((el) => { el.scrollLeft = 2500; });
    await settled(page);
    await page.locator("#mainNavWaveformBtn").click();
    await page.locator("#mainNavTablePageBtn").click();
    await H.waitLoaded(page);
    expect((await orderOf(page)).indexOf("CH04")).toBe(2);
    const row = page.locator("#wwTpChannelGroups details.source-recording").first().locator('tr.channel-row--toggle[data-channel-name="CH04"]');
    await row.click();
    await expect.poll(async () => (await orderOf(page)).length).toBe(39);
    await row.click();
    await expect.poll(async () => (await orderOf(page)).length).toBe(40);
    expect((await orderOf(page))[39], "a returning channel is appended").toBe("CH04");
    await page.evaluate(() => wwSignalCataloguePublish({ type: "reset", origin: "all", keys: [] }));
    expect(await page.evaluate(() => wwTpColState().orders)).toEqual({});
  });
});

// ---- the S6 export follows the logical order -------------------------------------------------------------------------------------------------
const fsRead = async (download) => fs.readFileSync(await download.path());
async function csvHeader(download) {
  const text = (await fsRead(download)).toString("utf8").replace(/^﻿/, "");
  const first = text.slice(0, text.indexOf("\r\n"));
  return { header: first.split(","), text };
}
const popover = (page, index = 0) => H.section(page, index).locator(".ww-tp-export");
async function openExport(page, index = 0) {
  await H.section(page, index).locator('.ww-tp-table-toolbar [data-action="export"]').click();
  await expect(popover(page, index)).toBeVisible();
  await expect(popover(page, index).locator('[data-role="export-summary"]')).toContainText("rows");
}
async function exportCsv(page, index = 0) {
  await openExport(page, index);
  await popover(page, index).locator('input[data-role="export-format"][value="csv"]').check();
  const downloading = page.waitForEvent("download");
  await popover(page, index).locator('[data-action="export-go"]').click();
  return downloading;
}

test.describe("S7-3 export order", () => {
  test("an independent wide table exports in the user's order, including channels outside the rendered window", async ({ page }) => {
    const channels = await openWide(page);
    await settled(page);
    // CH33 (outside the rendered run) to the front, CH00 to the end: through the same arrangement the pointer path writes
    await page.evaluate(() => {
      const t = wwTpSelTables()[0];
      const scope = "rec:" + t.id;
      let keys = wwTpGridLogicalColumns(t.id).map((c) => c.key);
      keys = wwTpColMove(scope, keys, t.keys[33], 0);
      keys = wwTpColMove(scope, keys, t.keys[0], 39);
      wwTpWsRender();
    });
    const expected = ["CH33", ...NAMES.filter((n) => n !== "CH33" && n !== "CH00"), "CH00"];
    await expect.poll(() => orderOf(page)).toEqual(expected);
    const { header: head, text } = await csvHeader(await exportCsv(page));
    expect(head[0]).toMatch(/^Timestamp/);                                                           // Timestamp stays first
    expect(head.slice(1).map((h) => h.split(" (")[0].replace(/^"/, ""))).toEqual(expected);
    // the values of the first data row, per column, are the generator's for THAT column's channel
    const first = text.split("\r\n")[2].split(",");
    const byName = new Map(channels.map((c) => [c.name, c]));
    expected.forEach((name, i) => expect(Number(first[i + 1]), name).toBeCloseTo(sineValue(byName.get(name), 1), 6));
  });

  test("a synchronised table exports in the user's order for the group; Unsynchronise returns each independent table to its own order", async ({ page }) => {
    await H.openTable(page, [A, B]);
    await S.activateChannels(page, ["V1", "I1"], 0);
    await S.activateChannels(page, ["V1", "I1"], 1);
    await H.waitLoaded(page, 0);
    await H.waitLoaded(page, 1);
    // the independent table of A: I1 first
    await page.evaluate(() => {
      const t = wwTpSelTables()[0];
      wwTpColMove("rec:" + t.id, wwTpGridLogicalColumns(t.id).map((c) => c.key), t.keys[1], 0);
      wwTpWsRender();
    });
    await expect.poll(() => page.evaluate(() => wwTpGridLogicalColumns(wwTpSelTables()[0].id).map((c) => c.name))).toEqual(["I1", "V1"]);
    const groupRequests = S.trackGroupRequests(page);
    await S.syncBtn(page).click();
    await expect(S.syncTable(page)).toHaveAttribute("data-state", "ready");
    const syncId = await S.syncTable(page).getAttribute("data-table-id");
    const syncOrder = () => page.evaluate((id) => wwTpGridLogicalColumns(id).map((c) => c.name + "|" + c.sourceId.slice(0, 4)), syncId);
    const initial = await syncOrder();
    expect(initial.map((x) => x.split("|")[0]), "the group starts in activation order, not in an independent table's arrangement").toEqual(["V1", "I1", "V1", "I1"]);
    // reorder inside the synchronised table: the second recording's I1 first
    const preparations = await page.evaluate(() => wwTpSync.stats.preparations);
    const dataRequests = await page.evaluate(() => wwTpDataStats().requests);
    await page.evaluate((id) => {
      const scope = wwTpColScopeOf(id);
      const cols = wwTpGridLogicalColumns(id);
      wwTpColMove(scope, cols.map((c) => c.key), cols[3].key, 0);
      wwTpWsRender();
    }, syncId);
    await expect.poll(async () => (await syncOrder())[0].split("|")[1]).not.toBe(initial[0].split("|")[1]);
    expect(await page.evaluate(() => wwTpSync.stats.preparations), "a reorder does not prepare the group again").toBe(preparations);
    expect(groupRequests.eligibility.length, "no new eligibility check").toBeLessThanOrEqual(1);
    await expect.poll(async () => page.evaluate(() => wwTpDataStats().requests)).toBe(dataRequests);
    const moved = await syncOrder();
    expect(moved.map((x) => x.split("|")[0])).toEqual(["I1", "V1", "I1", "V1"]);
    const { header: head } = await csvHeader(await exportCsv(page, 0));
    expect(head.slice(1).map((h) => h.split(" (")[0].replace(/^"/, ""))).toEqual(["I1", "V1", "I1", "V1"]);
    expect(head.slice(1).map((h) => h.split("— ")[1].replace(/"$/, ""))).toEqual(["STN_B", "STN_A", "STN_A", "STN_B"]);   // the recording identity travels with each column
    // Unsynchronise: the independent tables return, A with ITS own arrangement (I1, V1), B in activation order
    await S.syncBtn(page).click();
    await expect(S.syncTable(page)).toHaveCount(0);
    await expect.poll(() => page.evaluate(() => wwTpSelTables().map((t) => wwTpGridLogicalColumns(t.id).map((c) => c.name).join(",")))).toEqual(["I1,V1", "V1,I1"]);
  });

  test("an export that is already being generated keeps the column order of its own request, whatever is rearranged afterwards", async ({ page }) => {
    await openWide(page);
    await settled(page);
    let release;
    const hold = new Promise((resolve) => { release = resolve; });
    let holding = true;
    await page.route("**/table-exports/*", async (route) => {
      if (route.request().method() === "GET" && holding) await hold;
      return route.continue();
    });
    const posts = [];
    page.on("request", (request) => { if (/\/table-exports$/.test(new URL(request.url()).pathname) && request.method() === "POST") posts.push(request.postDataJSON()); });
    await openExport(page);
    await popover(page).locator('input[data-role="export-format"][value="csv"]').check();
    const downloading = page.waitForEvent("download");
    await popover(page).locator('[data-action="export-go"]').click();
    await expect.poll(() => posts.length).toBe(1);
    // now rearrange: CH10 to the front
    await page.evaluate(() => {
      const t = wwTpSelTables()[0];
      wwTpColMove("rec:" + t.id, wwTpGridLogicalColumns(t.id).map((c) => c.key), t.keys[10], 0);
      wwTpWsRender();
    });
    await expect.poll(async () => (await orderOf(page))[0]).toBe("CH10");
    holding = false;
    release();
    const { header: head } = await csvHeader(await downloading);
    expect(head.slice(1).map((h) => h.split(" (")[0].replace(/^"/, ""))).toEqual(NAMES);              // the order of the request, not the current one
    expect(posts[0].columns.map((c) => c.name)).toEqual(NAMES);
  });
});

// ---- the S6 XLSX follows the logical order too (closure of the S7 review) --------------------------------------------------------------------
const { spawnSync } = require("child_process");
const PYTHON = process.env.PW_PYTHON || "python3";
async function xlsxOf(download) {
  const path = require("os").tmpdir() + "/s7-" + Date.now() + "-" + Math.random().toString(16).slice(2) + ".xlsx";
  await download.saveAs(path);                                                              // openpyxl reads by extension
  const script = "import sys,json,openpyxl\nwb=openpyxl.load_workbook(sys.argv[1])\nt=wb['Table']\nprint(json.dumps({'sheets':wb.sheetnames,'rows':t.max_row,'cols':t.max_column,'head':[c.value for c in t[1]],'first':[c.value for c in t[2]]}))";
  const done = spawnSync(PYTHON, ["-c", script, path], { encoding: "utf8" });
  expect(done.status, done.stderr).toBe(0);
  fs.unlinkSync(path);
  return JSON.parse(done.stdout);
}
async function exportXlsx(page, index = 0) {
  await openExport(page, index);
  await popover(page, index).locator('input[data-role="export-format"][value="xlsx"]').check();
  const downloading = page.waitForEvent("download");
  await popover(page, index).locator('[data-action="export-go"]').click();
  return downloading;
}
const labelOf = (header) => String(header).split(" (")[0];

test.describe("S7-3 export order (XLSX)", () => {
  test("an independent wide table exports an XLSX in the user's order, including channels outside the rendered window; the cell values belong to their own headers", async ({ page }) => {
    const channels = await openWide(page);
    await settled(page);
    await page.evaluate(() => {
      const t = wwTpSelTables()[0];
      const scope = "rec:" + t.id;
      let keys = wwTpGridLogicalColumns(t.id).map((c) => c.key);
      keys = wwTpColMove(scope, keys, t.keys[33], 0);
      keys = wwTpColMove(scope, keys, t.keys[0], 39);
      wwTpWsRender();
    });
    const expected = ["CH33", ...NAMES.filter((n) => n !== "CH33" && n !== "CH00"), "CH00"];
    await expect.poll(() => orderOf(page)).toEqual(expected);
    const sheet = await xlsxOf(await exportXlsx(page));
    expect(sheet.sheets).toContain("Table");
    expect(String(sheet.head[0])).toMatch(/^Timestamp/);                                       // the Timestamp column stays first
    expect(sheet.head.slice(1).map(labelOf)).toEqual(expected);
    const byName = new Map(channels.map((c) => [c.name, c]));
    expected.forEach((name, i) => expect(Number(sheet.first[i + 1]), name).toBeCloseTo(sineValue(byName.get(name), 0), 6));   // the first data row is row 0
  });

  test("a synchronised table exports an XLSX in the group's arranged order, each header keeping its recording, blank cells where a recording has no sample", async ({ page }) => {
    await H.openTable(page, [A, B]);
    await S.activateChannels(page, ["V1", "I1"], 0);
    await S.activateChannels(page, ["V1", "I1"], 1);
    await H.waitLoaded(page, 0);
    await H.waitLoaded(page, 1);
    await S.syncBtn(page).click();
    await expect(S.syncTable(page)).toHaveAttribute("data-state", "ready");
    const syncId = await S.syncTable(page).getAttribute("data-table-id");
    await page.evaluate((id) => {
      const scope = wwTpColScopeOf(id);
      const cols = wwTpGridLogicalColumns(id);
      wwTpColMove(scope, cols.map((c) => c.key), cols[3].key, 0);                              // the second recording's I1 first
      wwTpWsRender();
    }, syncId);
    await expect.poll(() => page.evaluate((id) => wwTpGridLogicalColumns(id).map((c) => c.name), syncId)).toEqual(["I1", "V1", "I1", "V1"]);
    const sheet = await xlsxOf(await exportXlsx(page, 0));
    expect(sheet.head.slice(1).map(labelOf)).toEqual(["I1", "V1", "I1", "V1"]);
    expect(sheet.head.slice(1).map((h) => String(h).split("\u2014 ")[1])).toEqual(["STN_B", "STN_A", "STN_A", "STN_B"]);   // the recording identity travels with each column
    const union = S.unionAB();
    expect(sheet.first[1], "recording B has no native sample at the first union row").toBe(null);
    expect(Number(sheet.first[3]), "recording A's I1").toBeCloseTo(S.sine(union[0].a, 1000, 50, 50), 9);
  });

  test("an XLSX being generated keeps the column order of its own request, whatever is rearranged afterwards", async ({ page }) => {
    await openWide(page);
    await settled(page);
    let release;
    const hold = new Promise((resolve) => { release = resolve; });
    let holding = true;
    await page.route("**/table-exports/*", async (route) => {
      if (route.request().method() === "GET" && holding) await hold;
      return route.continue();
    });
    const posts = [];
    page.on("request", (request) => { if (/\/table-exports$/.test(new URL(request.url()).pathname) && request.method() === "POST") posts.push(request.postDataJSON()); });
    await openExport(page);
    await popover(page).locator('input[data-role="export-format"][value="xlsx"]').check();
    const downloading = page.waitForEvent("download");
    await popover(page).locator('[data-action="export-go"]').click();
    await expect.poll(() => posts.length).toBe(1);
    await page.evaluate(() => { const t = wwTpSelTables()[0]; wwTpColMove("rec:" + t.id, wwTpGridLogicalColumns(t.id).map((c) => c.key), t.keys[10], 0); wwTpWsRender(); });
    await expect.poll(async () => (await orderOf(page))[0]).toBe("CH10");
    holding = false;
    release();
    const sheet = await xlsxOf(await downloading);
    expect(sheet.head.slice(1).map(labelOf)).toEqual(NAMES);                                  // the order of the request, not the current one
    expect(posts[0].columns.map((c) => c.name)).toEqual(NAMES);
  });
});

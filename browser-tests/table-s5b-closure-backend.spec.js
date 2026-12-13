// Table Page Redesign, S5b final closure -- B-C6: genuine end-to-end verification against the REAL backend, through SUPPORTED import paths only.
//
//   V1  an actual Time-of-Day group (CSV with the `time_of_day` Time-Axis interpreter), including recordings that cross midnight;
//   V3  actual non-finite values (the CSV importer accepts NaN, +Inf and -Inf and refuses empty / N/A / non-numeric cells at conversion -- that boundary is asserted);
//   V4  an actual Gate 1 refusal caused by an INACTIVE bridge whose timestamps were reconstructed (CSV, interval-spread repeated stamps), and a VALID inactive
//       bridge that contributes no row and no value;
//   V5  an actual resource-limit response of an ISOLATED test backend started with a deliberately reduced entry limit (the defaults and every shared
//       configuration are untouched).
// V2 (an actual elapsed-only recording) is in table-s5b-closure-timing.spec.js. No importer, backend rule or fixture-making shortcut is used: the files are uploaded,
// interpreted and converted exactly as a user's would be. FIXTURES are synthetic (DEC-222).
const { spawn } = require("child_process");
const path = require("path");
const os = require("os");
const fs = require("fs");
const { test, expect } = require("./support/test");
const S = require("./support/table_s5b_helpers");
const { createCsvSource, get, post } = require("./support/table_s5b_csv");
const { routeConfigWithTablePage, upload } = require("./support/table_s4_helpers");
const { H, A, B, C } = S;

const DAY = 86400000;
const pad = (n, w = 2) => String(n).padStart(w, "0");
function clockText(totalMs) {
  const ms = ((totalMs % DAY) + DAY) % DAY;
  return `${pad(Math.floor(ms / 3600000))}:${pad(Math.floor(ms / 60000) % 60)}:${pad(Math.floor(ms / 1000) % 60)}.${pad(ms % 1000, 3)}`;
}
// A Time-of-Day CSV (no header): rows of "<clock>,<value>" starting at `startMs` after midnight.
const todCsv = (startMs, stepMs, rows, value) => Array.from({ length: rows }, (_, i) => `${clockText(startMs + i * stepMs)},${value(i)}`).join("\n") + "\n";
const base13 = (13 * 3600 + 14 * 60) * 1000;                                              // 13:14:00.000

const control = (section, action) => section.locator(`.ww-tp-table-toolbar [data-action="${action}"]`);
const input = (section, role) => section.locator(`.ww-tp-table-toolbar [data-role="${role}"]`);
const snapshot = (page) => page.evaluate(() => wwTpSyncSnapshot());
const notes = (page) => page.locator("#wwTpWorkspace .ww-tp-sync-note");

// Open the Table page on a workspace whose recordings were created through the supported flows.
async function open(page, { comtrade = [], csv = [] } = {}) {
  await page.setViewportSize(H.WIDE);
  await routeConfigWithTablePage(page);
  await page.goto("/index.html");
  for (const item of comtrade) await upload(page, item);
  const created = [];
  for (const spec of csv) created.push(await createCsvSource(page, spec));
  await page.reload();
  await page.locator("#mainNavTablePageBtn").click();
  await expect(page.locator("#pageTable")).toBeVisible();
  await page.locator("#wwTpSidebar [data-hcg-expand='all']").click();
  return created;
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

const idOfStation = async (page, station) => (await get(page, "/sources")).body.find((s) => s.station_name === station).source_id;

test.describe("V1: an actual Time-of-Day group", () => {
  test("the union, the date-free presentation, Apply / Reset / Go to Time and the anchor, beside an absolute group", async ({ page }) => {
    const [a, b, c] = await open(page, {
      comtrade: [S.A, S.B],
      csv: [
        { filename: "tod_a.csv", csv: todCsv(base13, 1, 200, (i) => (i * 0.5).toFixed(3)), interpreter: "time_of_day" },
        { filename: "tod_b.csv", csv: todCsv(base13 + 100, 2, 100, (i) => (i * 2).toFixed(1)), interpreter: "time_of_day" },
        { filename: "tod_c.csv", csv: todCsv(base13 + 150, 3, 60, (i) => (i * 3).toFixed(1)), interpreter: "time_of_day" },
      ],
    });
    const groups = (await get(page, "/synchronization/time-groups")).body;
    const todGroup = groups.find((g) => g.source_ids.includes(a.sourceId));
    expect(todGroup.time_reference_type).toBe("time_of_day");
    expect(todGroup.source_ids.sort()).toEqual([a.sourceId, b.sourceId, c.sourceId].sort());   // genuine authoritative Time-of-Day membership
    const absolute = groups.find((g) => !g.source_ids.includes(a.sourceId));
    expect(absolute.time_reference_type).not.toBe("time_of_day");                              // never combined with the absolute group

    const aId = await idOfStation(page, "STN_A"), bId = await idOfStation(page, "STN_B");
    for (const id of [a.sourceId, b.sourceId]) await activateById(page, id, ["B"]);
    for (const id of [aId, bId]) await activateById(page, id, ["V1"]);
    await S.syncBtn(page).click();
    await S.waitSynchronised(page, 2);                                                         // the Time-of-Day group and the absolute group, each its own table
    const tod = page.locator('#wwTpWorkspace > section.ww-tp-table[data-sync-kind="time_of_day"]');
    await expect(tod).toHaveCount(1);
    await expect(tod).toHaveAttribute("data-state", "ready");

    // the approved presentation: a clock-time origin, no calendar date anywhere, the approved note
    await expect(tod.locator(".ww-tp-sync-origin-value")).toHaveText("13:14:00.000");
    expect(await tod.locator(".ww-tp-table-head").textContent()).not.toMatch(/\d{4}-\d{2}-\d{2}/);
    expect(await tod.locator(".ww-tp-sync-info").getAttribute("aria-label")).toContain("Clock-time alignment only. Calendar dates are unverified.");
    await expect(tod.locator('thead th[data-column="timestamp"] .ww-tp-col-sub')).toHaveText("Time of day · no date");

    // the exact native clock-time union: A at every ms 0..199, B at even ms 100..298 -> 250 rows, 3 digits, nothing invented
    expect(await tod.getAttribute("data-row-count")).toBe("250");
    const rows = await S.renderedRows(tod);
    for (const r of rows) {
      expect(r.cells[0]).toBe(clockText(base13 + r.row));                                      // row r is exactly r ms after the origin (the union is every ms 0..199, then even ms)
      const t = r.row;
      expect(r.cells[1]).toBe(t < 200 ? String(t * 0.5) : "");                                 // A's own value, blank beyond its last sample
      const bIndex = t >= 100 && t % 2 === 0 ? (t - 100) / 2 : null;
      expect(r.cells[2] === "" ? null : Number(r.cells[2])).toBe(bIndex === null ? null : bIndex * 2);
    }

    // Apply / Reset / Go to Time in the clock-time basis (no date entered)
    await input(tod, "from").fill("13:14:00.050");
    await input(tod, "to").fill("13:14:00.060");
    await control(tod, "apply").click();
    await expect(tod).toHaveAttribute("data-shown-row-count", "11");
    await control(tod, "reset").click();
    await expect(tod).toHaveAttribute("data-shown-row-count", "250");
    await control(tod, "goto").click();
    await tod.locator('[data-role="goto-input"]').fill("13:14:00.150");
    await tod.locator('[data-action="goto-go"]').click();
    await expect.poll(() => tod.evaluate((el) => { const x = wwTpGridAnchor(el.dataset.tableId); return x ? x.elapsedNs : null; })).toBe(150 * 1e6);

    // the anchor survives the third recording becoming a participant (a coherent evolution of the same Time-of-Day group)
    await activateById(page, c.sourceId, ["B"]);
    await expect(S.syncTable(page, 0).locator(".ww-tp-sync-participants").or(S.syncTable(page, 1).locator(".ww-tp-sync-participants")).filter({ hasText: "3 recordings" })).toHaveCount(1, { timeout: 20000 });
    await expect.poll(() => page.locator('#wwTpWorkspace > section[data-sync-kind="time_of_day"]').evaluate((el) => { const x = wwTpGridAnchor(el.dataset.tableId); return x ? x.elapsedNs : null; }), { timeout: 20000 }).toBe(150 * 1e6);
  });

  test("midnight: two recordings that cross it form one group with a chronological union; a recording wholly after midnight is NOT shifted into it", async ({ page }) => {
    const [x, y, z] = await open(page, {
      csv: [
        { filename: "x.csv", csv: todCsv(DAY - 100, 10, 21, (i) => i), interpreter: "time_of_day" },        // 23:59:59.900 .. 00:00:00.100
        { filename: "y.csv", csv: todCsv(DAY - 50, 20, 11, (i) => i * 100), interpreter: "time_of_day" },   // 23:59:59.950 .. 00:00:00.150
        { filename: "z.csv", csv: todCsv(DAY + 20, 20, 6, (i) => i), interpreter: "time_of_day" },          // 00:00:00.020 .. 00:00:00.120 (after midnight only)
      ],
    });
    const groups = (await get(page, "/synchronization/time-groups")).body;
    const gxy = groups.find((g) => g.source_ids.includes(x.sourceId));
    expect(gxy.source_ids.sort()).toEqual([x.sourceId, y.sourceId].sort());
    // LIMITATION (the authoritative grouping, not changed here): Time-of-Day has no calendar date, so a recording lying wholly after midnight is not related to one
    // that crosses it -- no cross-source day shifting is invented, and z is its own group although its clock times fall inside x's.
    expect(groups.find((g) => g.source_ids.includes(z.sourceId)).source_ids).toEqual([z.sourceId]);
    for (const s of [x, y]) await activateById(page, s.sourceId, ["B"]);
    await S.syncBtn(page).click();
    await S.waitSynchronised(page, 1);
    const table = S.syncTable(page);
    await expect(table).toHaveAttribute("data-state", "ready");
    expect(await table.getAttribute("data-row-count")).toBe("24");                              // x's 21 + y's 11 less the 8 coincident: the exact union
    const rows = await S.renderedRows(table);
    // two fraction digits: the fewest that write every native timestamp of both recordings exactly (they are multiples of 10 ms)
    expect(rows[0].cells[0]).toBe("23:59:59.90");
    expect(rows.map((r) => r.cells[0]).slice(9, 13)).toEqual(["23:59:59.99", "00:00:00.00", "00:00:00.01", "00:00:00.02"]);   // chronology across midnight, the clock wraps
    // Go to Time across midnight
    await control(table, "goto").click();
    await table.locator('[data-role="goto-input"]').fill("00:00:00.05");
    await table.locator('[data-action="goto-go"]').click();
    // 24 rows fit in the viewport (nothing scrolls); the nearest row, 50 ms after midnight, is the 16th (index 15: -100, -90, ... +50) and is highlighted
    const target = table.locator(".ww-tp-row--target");
    await expect(target).toHaveCount(1);
    await expect(target).toHaveAttribute("data-row", "15");
    expect(await target.locator("td").first().textContent()).toBe("00:00:00.05");
  });
});

test.describe("V3: actual non-finite values through the CSV importer", () => {
  test("NaN, +Inf, -Inf and zero are rendered from the backend's own value states; a missing sample is a sample absent from the union", async ({ page }) => {
    const odd = { 2: "NaN", 3: "inf", 4: "-inf", 5: "0" };
    const [a, b] = await open(page, {
      csv: [
        { filename: "nf_a.csv", csv: todCsv(base13, 1, 40, (i) => (odd[i] !== undefined ? odd[i] : (i * 0.5).toFixed(3))), interpreter: "time_of_day" },
        { filename: "nf_b.csv", csv: todCsv(base13 + 20, 2, 20, (i) => (i * 2).toFixed(1)), interpreter: "time_of_day" },
      ],
    });
    // the backend's own states (the independent window)
    const window = (await post(page, `/sources/${a.sourceId}/table-window`, { channels: [{ kind: "analog", name: "B" }], offset: 0, limit: 8, include_timestamps: true })).body;
    expect(window.columns[0].exceptions).toEqual([[2, "nan"], [3, "pos_inf"], [4, "neg_inf"]]);
    expect(window.columns[0].values[5]).toBe(0);
    for (const s of [a, b]) await activateById(page, s.sourceId, ["B"]);
    await S.syncBtn(page).click();
    await S.waitSynchronised(page, 1);
    const table = S.syncTable(page);
    await expect(table).toHaveAttribute("data-state", "ready");
    const rows = await S.renderedRows(table);
    expect(rows.slice(2, 6).map((r) => r.cells[1])).toEqual(["NaN", "Inf", "-Inf", "0"]);      // end to end: importer -> backend states -> union window -> frontend
    expect(rows[0].cells[2]).toBe("");                                                           // b has no sample at 0 ms: blank, and only that is blank
    expect(rows[20].cells[2]).toBe("0");                                                         // b's first sample (a valid zero) is visible, not blank
    await expect(table.locator("tbody td.ww-tp-cell--invalid")).toHaveCount(3);
  });

  test("supported-input boundary: the importer refuses empty, N/A and non-numeric cells at conversion, so those states never reach the Table", async ({ page }) => {
    await page.setViewportSize(H.WIDE);
    await routeConfigWithTablePage(page);
    await page.goto("/index.html");
    for (const token of ["", "N/A", "abc"]) {
      let refused = null;
      try {
        await createCsvSource(page, { filename: "x.csv", csv: todCsv(base13, 1, 30, (i) => (i === 5 ? token : i)), interpreter: "time_of_day" });
      } catch (error) { refused = String(error.message); }
      expect(refused, `token ${JSON.stringify(token)}`).toContain("conversion_not_ready");
    }
    // The wire state `invalid` (N/A) therefore cannot be produced by a native import: it stays covered by the altered-response test in
    // table-s5b-presentation.spec.js (the backend's `invalid` classification is pinned by its own tests); this is not importer-to-browser coverage.
  });
});

test.describe("V4: an actual Gate 1 refusal caused by an inactive bridge", () => {
  const C3 = { station: "STN_C3", date: S.DATE, clock: "10:05:03.000000", file: "rec_c3", rateHz: 1000, durationS: 2 };   // 10:05:03 .. 10:05:05; does not touch A (10:05:00 .. 10:05:02)
  const spread = Array.from({ length: 20 }, (_, i) => `2026-03-06 10:05:0${1 + Math.floor(i / 5)},${i}`).join("\n") + "\n";     // each second repeated five times
  const unique = Array.from({ length: 40 }, (_, i) => `2026-03-06 10:05:0${1 + Math.floor(i / 10)}.${(i % 10) * 100},${i}`).join("\n") + "\n";

  test("a bridge whose timestamps were reconstructed refuses the group at Gate 1; A and C stay available, the membership is unchanged, another group still synchronises", async ({ page }) => {
    const [bridge] = await open(page, {
      comtrade: [A, C3, C, { station: "STN_C2", date: S.DATE, clock: "11:30:00.400000", file: "rec_c2", rateHz: 500, durationS: 1 }],     // C and C2 (11:30) are a group of their own
      csv: [{ filename: "bridge.csv", csv: spread, interpreter: "repeated_timestamp_precision_loss", intervalSeconds: 0.2 }],
    });
    const ids = { a: await idOfStation(page, "STN_A"), c: await idOfStation(page, "STN_C3") };
    const before = (await get(page, "/synchronization/time-groups")).body;
    const group = before.find((g) => g.source_ids.includes(bridge.sourceId));
    expect(group.source_ids).toContain(ids.a);
    expect(group.source_ids).toContain(ids.c);                                                 // B bridges two recordings that do not overlap each other
    await activateById(page, ids.a, ["V1"]);
    await activateById(page, ids.c, ["V1"]);
    await S.syncBtn(page).click();
    const note = notes(page).first();
    await expect(note).toHaveAttribute("data-kind", "refused", { timeout: 20000 });
    await expect(note).toContainText("cannot be synchronised");
    await expect(note).toContainText("the timestamp anchor is not authoritative", { ignoreCase: true });   // the BACKEND's message, not a frontend string
    await expect(note).toContainText("still establishes this group's timing relationships");
    await expect(note).toContainText("not displayed, but links its timing");                   // the inactive bridge is identified as such
    expect(((await note.innerText()).match(/bridge\.csv/g) || []).length).toBe(1);             // named once, by its short label (not its file name repeated inside a long title)
    await expect(note.locator('[data-action="sync-retry"]')).toHaveCount(0);
    await expect(S.visible(page)).toHaveCount(2);                                               // A and C remain available independently
    await expect(S.syncTable(page)).toHaveCount(0);
    expect((await snapshot(page)).controllers[0].status).toBe("refused");
    const after = (await get(page, "/synchronization/time-groups")).body;
    expect(after.find((g) => g.source_ids.includes(bridge.sourceId)).source_ids.sort()).toEqual(group.source_ids.slice().sort());   // the authoritative membership is unchanged
    // a different, unaffected group still synchronises on the same mode
    await activateById(page, await idOfStation(page, "STN_C"), ["V1"]);
    await activateById(page, await idOfStation(page, "STN_C2"), ["V1"]);
    await expect(S.syncTable(page)).toHaveCount(1, { timeout: 20000 });
    expect((await snapshot(page)).mode).toBe(true);
  });

  test("a VALID inactive bridge establishes the relationship but contributes no row and no value", async ({ page }) => {
    const [bridge] = await open(page, { comtrade: [A, C3], csv: [{ filename: "bridge_ok.csv", csv: unique, interpreter: "absolute_datetime" }] });
    const ids = { a: await idOfStation(page, "STN_A"), c: await idOfStation(page, "STN_C3") };
    expect((await get(page, "/synchronization/time-groups")).body.find((g) => g.source_ids.includes(bridge.sourceId)).source_ids).toHaveLength(3);
    await activateById(page, ids.a, ["V1"]);
    await activateById(page, ids.c, ["V1"]);
    await S.syncBtn(page).click();
    await S.waitSynchronised(page, 1);
    const table = S.syncTable(page);
    await expect(table).toHaveAttribute("data-state", "ready");
    expect(await table.getAttribute("data-row-count")).toBe("4002");                             // A's 2,001 + C3's 2,001: not one row of the bridge's 40
    const sources = await table.locator("thead th[data-column-key]").evaluateAll((ths) => ths.map((th) => th.dataset.sourceId));
    expect(sources).toEqual([ids.a, ids.c]);
    const rows = await S.renderedRows(table);
    for (const r of rows) expect(r.cells.length).toBe(3);                                         // Timestamp, A, C3: no column or value of the bridge
  });
});

test.describe("V5: an actual resource-limit response from an isolated backend with a reduced limit", () => {
  const PORT = 8260;
  let server = null;
  let storage = null;
  test.beforeAll(async () => {
    storage = fs.mkdtempSync(path.join(os.tmpdir(), "powerwave-s5b-limit-"));
    const python = process.env.PW_PYTHON || "python3";
    // TEST-ONLY configuration of THIS process: a 1 MiB largest union index (the provisional default is 32 MiB). Shared / DEV / PROD settings are never touched.
    server = spawn(python, ["-m", "uvicorn", "app.main:create_app", "--factory", "--host", "127.0.0.1", "--port", String(PORT)], {
      cwd: path.resolve(__dirname, "..", "backend"),
      env: { ...process.env, STORAGE_PATH: storage, TABLE_SYNC_MAX_ENTRY_MB: "1", CORS_ORIGINS: `http://127.0.0.1:${process.env.PW_FRONTEND_PORT || "8101"},http://localhost:${process.env.PW_FRONTEND_PORT || "8101"}` },
      stdio: "ignore",
    });
    const deadline = Date.now() + 40000;
    for (;;) {
      try { const response = await fetch(`http://127.0.0.1:${PORT}/health`); if (response.ok) break; } catch (error) { /* not up yet */ }
      if (Date.now() > deadline) throw new Error("the isolated test backend did not start");
      await new Promise((resolve) => setTimeout(resolve, 300));
    }
  });
  test.afterAll(async () => { if (server) server.kill(); if (storage) fs.rmSync(storage, { recursive: true, force: true }); });

  test("engineering eligibility is distinct from preparation availability; the group falls back, the mode stays ON, another group still synchronises", async ({ page }) => {
    test.setTimeout(240000);
    const big = [5000, 4000, 3000].map((rateHz, i) => ({ station: `STN_L${i}`, date: S.DATE, clock: `10:05:00.${pad(i * 100, 3)}000`, file: `big_${i}`, rateHz, durationS: 10 }));
    const small = [C, { station: "STN_C2", date: S.DATE, clock: "11:30:00.400000", file: "rec_c2", rateHz: 500, durationS: 1 }];
    await page.setViewportSize(H.WIDE);
    await page.route("**/config.js", (route) => route.fulfill({ contentType: "application/javascript",
      body: `window.POWERWAVE_CONFIG = { apiBaseUrl: "http://127.0.0.1:${PORT}", environment: "development", buildVersion: "local", featureFlags: { tablePageDefault: true } };` }));
    await page.goto("/index.html");
    for (const item of [...big, ...small]) await upload(page, item);
    await page.locator("#mainNavTablePageBtn").click();
    await page.locator("#wwTpSidebar [data-hcg-expand='all']").click();
    const ids = {};
    for (const item of [...big, ...small]) ids[item.station] = await page.evaluate(async (station) => (await (await fetch(apiBaseUrl() + "/api/v1/workspaces/" + currentWorkspaceId() + "/sources")).json()).find((s) => s.station_name === station).source_id, item.station);
    for (const item of [...big, ...small]) await activateById(page, ids[item.station], ["V1"]);

    // the engineering answer (assessment only) says "eligible" and what the limits would say; the full preparation is the one that is refused
    const groupId = (await page.evaluate(async () => (await (await fetch(apiBaseUrl() + "/api/v1/workspaces/" + currentWorkspaceId() + "/synchronization/time-groups")).json())))
      .find((g) => g.source_ids.includes(ids.STN_L0)).group_id;
    const request = (extra) => page.evaluate(async ({ groupId, bigIds, extra }) => {
      const response = await fetch(apiBaseUrl() + "/api/v1/workspaces/" + currentWorkspaceId() + "/table-groups/" + groupId + "/eligibility", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ participants: bigIds.map((id) => ({ source_id: id, channels: [{ kind: "analog", name: "V1" }] })), ...extra }) });
      return { status: response.status, body: await response.json() };
    }, { groupId, bigIds: big.map((b) => ids[b.station]), extra });
    const assessment = await request({ build_index: false });
    expect(assessment.status).toBe(200);
    expect(assessment.body.status).toBe("eligible");
    expect(assessment.body.preparation.state).toBe("not_prepared");
    expect(assessment.body.preparation.estimate.within_configured_limits).toBe(false);
    const full = await request({});
    expect(full.status).toBe(422);
    expect(full.body.detail.code).toBe("table_sync_resource_limit");                              // the ACTUAL resource-limit response of the preparation API

    // the frontend: classified as a resource limit, independent fallback, mode ON, the unaffected group synchronises
    await S.syncBtn(page).click();
    const note = notes(page).filter({ hasText: "exceeds the configured synchronisation resources" });
    await expect(note).toHaveCount(1, { timeout: 30000 });
    await expect(note).toHaveAttribute("data-kind", "resource");
    await expect(note).toContainText("may help");
    await S.waitSynchronised(page, 1);                                                             // {C, C2}
    expect(await S.syncTable(page).locator(".ww-tp-sync-participants").textContent()).toBe("2 recordings");
    await expect(S.visible(page)).toHaveCount(4);                                                  // the three big recordings stay independent beside the synchronised pair... (3 + 1)
    expect((await snapshot(page)).mode).toBe(true);
  });
});

// Table Page Redesign, S5b final closure -- B-C7: ACTUAL visual evidence of the synchronised Table (VE-01 .. VE-15).
//
// A capture spec: it runs only when TABLE_S5B_EVIDENCE_DIR names a directory (outside the repository -- binary screenshots are not committed) and writes the screenshots
// and an evidence manifest there. Every scenario uses SYNTHETIC fixtures (DEC-222) and the real local backend; the few operational conditions that cannot be produced on
// demand (a held preparation, a busy / resource-limited answer) are SIMULATED by intercepting the table-group routes and are labelled `simulated` in the manifest.
// The assertions are deliberately light (a scenario really shows what it claims); the visual REVIEW is made by looking at the images.
const fs = require("fs");
const path = require("path");
const { test, expect } = require("./support/test");
const S = require("./support/table_s5b_helpers");
const { clockFixture } = require("./support/ben5k_clock");
const { createCsvSource, get } = require("./support/table_s5b_csv");
const { routeConfigWithTablePage, upload } = require("./support/table_s4_helpers");
const { H, A, B, C, D } = S;

const DIR = process.env.TABLE_S5B_EVIDENCE_DIR || "";
const COMMIT = process.env.TABLE_S5B_COMMIT || "unrecorded";
const C2 = { station: "STN_C2", date: S.DATE, clock: "11:30:00.400000", file: "rec_c2", rateHz: 500, durationS: 1 };
const F = { station: "STN_F", date: S.DATE, clock: "14:00:00.000000", file: "rec_f", rateHz: 1000, durationS: 1 };
const A2 = { station: "STN_A", date: S.DATE, clock: "10:05:00.000000", file: "rec_a2", rateHz: 500, durationS: 2 };
const E = { station: "STN_E", date: S.DATE, clock: "10:05:01.000500", file: "rec_e", rateHz: 500, durationS: 2 };
const FOUR = [{ name: "V1", unit: "kV", phase: "A", amplitude: 100, frequencyHz: 50 }, { name: "V2", unit: "kV", phase: "B", amplitude: 100, frequencyHz: 50 }, { name: "I1", unit: "A", phase: "A", amplitude: 50, frequencyHz: 50 }];
const NARROW = { width: 800, height: 900 };

const manifest = [];
test.skip(!DIR, "capture-only: set TABLE_S5B_EVIDENCE_DIR to write the S5b visual evidence outside the repository");

async function shot(page, target, id, scenario, details) {
  fs.mkdirSync(DIR, { recursive: true });
  const file = `${id}.png`;
  await target.screenshot({ path: path.join(DIR, file) });
  const viewport = page.viewportSize();
  manifest.push({
    id, file, scenario, commit: COMMIT, viewport: `${viewport.width}x${viewport.height}`, browser: "chromium", fixture: details.fixture,
    responses: details.simulated ? "SIMULATED: " + details.simulated : "genuine (real local backend)", spec: details.spec, review: "pending", discrepancy: "none recorded",
  });
  fs.writeFileSync(path.join(DIR, "manifest.json"), JSON.stringify(manifest, null, 2));
}

const ROUTE = /\/table-groups\/([^/]+)\/(eligibility|window|range|nearest)$/;
const gate = () => { let release; const promise = new Promise((resolve) => { release = resolve; }); return { promise, release }; };
async function intercept(page, rules) {
  const log = [];
  await page.route("**/table-groups/**", async (route) => {
    const request = route.request();
    const match = ROUTE.exec(new URL(request.url()).pathname);
    if (request.method() !== "POST" || !match) { await route.continue(); return; }
    const entry = { endpoint: match[2], n: log.filter((e) => e.endpoint === match[2]).length + 1 };
    log.push(entry);
    if (rules && rules[match[2]]) await rules[match[2]]({ route, entry }); else await route.continue();
  });
}
const fail = (route, status, code, headers = {}) => route.fulfill({ status, headers: { "access-control-allow-origin": "*", "access-control-expose-headers": "Retry-After", "content-type": "application/json", ...headers }, body: JSON.stringify({ detail: { code, message: code } }) });

async function activateById(page, id, names) {
  const source = page.locator(`#wwTpChannelGroups details.source-recording[data-source-id="${id}"]`);
  if (!(await source.evaluate((el) => el.open))) await source.locator(":scope > summary").click();
  for (const name of names) {
    const row = source.locator(`tr.channel-row--toggle[data-channel-name="${name}"]`);
    if (await row.evaluate((el) => { const group = el.closest("details.channel-group"); return !!group && !group.open; })) await source.locator("details.channel-group:not([open]) > summary").first().click();   // the group's state, not isVisible() (WebKit keeps a layout box in a closed <details>)
    await row.click();
  }
}
const idOf = async (page, station) => (await get(page, "/sources")).body.find((s) => s.station_name === station).source_id;
const page_ = (page) => page.locator("#pageTable");
const pad = (n, w = 2) => String(n).padStart(w, "0");
const todCsv = (startMs, stepMs, rows, value) => Array.from({ length: rows }, (_, i) => { const ms = startMs + i * stepMs; return `13:14:${pad(Math.floor(ms / 1000) % 60)}.${pad(ms % 1000, 3)},${value(i)}`; }).join("\n") + "\n";

async function twoSynced(page, items = [A, B], channels = ["V1"]) {
  await H.openTable(page, items);
  for (let i = 0; i < items.length; i += 1) await S.activateChannels(page, channels, i);
  await S.syncBtn(page).click();
  await S.waitSynchronised(page, 1);
  await H.waitLoaded(page, 0);
}

test.describe("VE: actual visual evidence", () => {
  test("VE-01 independent Table, Synchronise OFF", async ({ page }) => {
    await H.openTable(page, [A, B]);
    await S.activateChannels(page, ["V1", "I1"], 0);
    await S.activateChannels(page, ["V1", "I1"], 1);
    await H.waitLoaded(page, 1);
    await shot(page, page_(page), "VE-01-independent-off", "Existing independent Table with Synchronise OFF (two recordings)", { fixture: "synthetic A (1 kHz), B (500 Hz)", spec: "table-s5b-core" });
  });

  test("VE-02 one synchronised table filling the workspace; VE-03 mixed synchronised and independent tables", async ({ page }) => {
    await twoSynced(page, [A, B, C], ["V1", "I1"]);
    await shot(page, page_(page), "VE-03-mixed", "Mixed: a synchronised table (A, B) and an independent table (C)", { fixture: "synthetic A, B (one group), C (another)", spec: "table-s5b-core" });
    await S.activateChannels(page, ["V1", "I1"], 2);
    await expect(S.visible(page)).toHaveCount(1);
    await shot(page, page_(page), "VE-02-one-table", "One synchronised table filling the workspace", { fixture: "synthetic A, B", spec: "table-s5b-core" });
  });

  test("VE-04 three or more tables with outer scrolling", async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 640 });
    await H.openTable(page, [A, B, C, C2, F], { width: 1280, height: 640 });
    for (let i = 0; i < 5; i += 1) await S.activateChannels(page, ["V1"], i);
    await S.syncBtn(page).click();
    await S.waitSynchronised(page, 2);
    await H.waitLoaded(page, 0);
    await expect(S.workspace(page)).toHaveAttribute("data-table-count", "3");
    await shot(page, page_(page), "VE-04a-three-tables-top", "Two synchronised tables and one independent table (outer scroll at the top)", { fixture: "synthetic A, B | C, C2 | F", spec: "table-s5b-presentation" });
    await S.workspace(page).evaluate((el) => { el.scrollTop = el.scrollHeight; });
    await shot(page, page_(page), "VE-04b-three-tables-bottom", "The same workspace scrolled to the end (outer scroll)", { fixture: "synthetic A, B | C, C2 | F", spec: "table-s5b-presentation" });
  });

  test("VE-05 wide table with horizontal scrolling", async ({ page }) => {
    await page.setViewportSize(H.WIDE);
    await routeConfigWithTablePage(page);
    await page.goto("/index.html");
    for (const item of [A, B]) await upload(page, item, FOUR, [{ name: "DIG00", toggleAtS: 0.05 }]);
    await page.locator("#mainNavTablePageBtn").click();
    await page.locator("#wwTpSidebar [data-hcg-expand='all']").click();
    for (const index of [0, 1]) await S.activateChannels(page, ["V1", "V2", "I1", "DIG00"], index);
    await S.syncBtn(page).click();
    await S.waitSynchronised(page, 1);
    await H.waitLoaded(page, 0);
    await S.syncTable(page).locator(".ww-tp-table-scroll").evaluate((el) => { el.scrollLeft = 260; });
    await expect.poll(() => S.syncTable(page).locator(".ww-tp-table-scroll").evaluate((el) => el.scrollLeft)).toBeGreaterThan(100);
    await shot(page, page_(page), "VE-05-wide-horizontal", "Eight channel columns of two recordings, scrolled horizontally (the Timestamp column stays)", { fixture: "synthetic A, B with V1 V2 I1 DIG00 each", spec: "table-s5b-gaps" });
  });

  test("VE-06 duplicate channel names and recording disambiguation", async ({ page }) => {
    await twoSynced(page, [A, D, A2, B], ["V1"]);
    await expect(S.syncTable(page).locator("thead th[data-column-key]")).toHaveCount(4);
    await shot(page, page_(page), "VE-06-disambiguation", "Four recordings with the same channel name; two share substation AND trigger time", { fixture: "synthetic A, D, A2 (all STN_A) and B", spec: "table-s5b-presentation" });
  });

  test("VE-07 missing samples, zero and non-finite values", async ({ page }) => {
    await page.setViewportSize(H.WIDE);
    await routeConfigWithTablePage(page);
    await page.goto("/index.html");
    const odd = { 2: "NaN", 3: "inf", 4: "-inf", 5: "0" };
    const a = await createCsvSource(page, { filename: "nf_a.csv", csv: todCsv(0, 1, 60, (i) => (odd[i] !== undefined ? odd[i] : (i * 0.5).toFixed(3))), interpreter: "time_of_day" });
    const b = await createCsvSource(page, { filename: "nf_b.csv", csv: todCsv(20, 2, 30, (i) => (i * 2).toFixed(1)), interpreter: "time_of_day" });
    await page.reload();
    await page.locator("#mainNavTablePageBtn").click();
    await page.locator("#wwTpSidebar [data-hcg-expand='all']").click();
    for (const s of [a, b]) await activateById(page, s.sourceId, ["B"]);
    await S.syncBtn(page).click();
    await S.waitSynchronised(page, 1);
    await H.waitLoaded(page, 0);
    await shot(page, S.syncTable(page), "VE-07-values-and-states", "Blank = no native sample; 0 visible; NaN, Inf, -Inf from the CSV importer (a Time-of-Day pair)", { fixture: "synthetic CSV pair (time_of_day interpreter)", spec: "table-s5b-closure-backend (V3)" });
  });

  test("VE-08 applied filter and a valid empty filtered result", async ({ page }) => {
    await twoSynced(page);
    const sync = S.syncTable(page);
    await sync.locator('.ww-tp-table-toolbar [data-role="from"]').fill("2026-03-06 10:05:00.600");
    await sync.locator('.ww-tp-table-toolbar [data-role="to"]').fill("2026-03-06 10:05:00.640");
    await sync.locator('.ww-tp-table-toolbar [data-action="apply"]').click();
    await expect(sync).toHaveAttribute("data-shown-row-count", "41");
    await shot(page, page_(page), "VE-08a-filter-applied", "An applied time range (41 of 2,251 union rows)", { fixture: "synthetic A, B", spec: "table-s5b-state" });
    await sync.locator('.ww-tp-table-toolbar [data-role="from"]').fill("2026-03-06 10:05:02.600");
    await sync.locator('.ww-tp-table-toolbar [data-role="to"]').fill("2026-03-06 10:05:02.700");
    await sync.locator('.ww-tp-table-toolbar [data-action="apply"]').click();
    await expect(sync).toHaveAttribute("data-shown-row-count", "0");
    await shot(page, page_(page), "VE-08b-filter-empty", "A valid time range that contains no native sample: the empty state, headers kept, nothing widened", { fixture: "synthetic A, B", spec: "table-s5b-state" });
  });

  test("VE-09 an actual Time-of-Day group", async ({ page }) => {
    await page.setViewportSize(H.WIDE);
    await routeConfigWithTablePage(page);
    await page.goto("/index.html");
    const a = await createCsvSource(page, { filename: "tod_a.csv", csv: todCsv(0, 1, 200, (i) => (i * 0.5).toFixed(3)), interpreter: "time_of_day" });
    const b = await createCsvSource(page, { filename: "tod_b.csv", csv: todCsv(100, 2, 100, (i) => (i * 2).toFixed(1)), interpreter: "time_of_day" });
    await page.reload();
    await page.locator("#mainNavTablePageBtn").click();
    await page.locator("#wwTpSidebar [data-hcg-expand='all']").click();
    for (const s of [a, b]) await activateById(page, s.sourceId, ["B"]);
    await S.syncBtn(page).click();
    await S.waitSynchronised(page, 1);
    await H.waitLoaded(page, 0);
    await shot(page, page_(page), "VE-09-time-of-day", "A Time-of-Day group: date-free origin and timestamps", { fixture: "synthetic CSV pair (time_of_day interpreter)", spec: "table-s5b-closure-backend (V1)" });
  });

  test("VE-10 an actual elapsed-only recording", async ({ page }) => {
    const K = { station: "KTBR", date: "16/10/2026", clock: "18:03:14.037467", file: "rec_k", rateHz: 5000, durationS: 0.6 };
    await H.openTable(page, [A, B, K]);
    await page.locator("#mainNavRecordingDetailsBtn").click();
    await page.locator("#wwRdUploadBtn").first().click();
    await page.locator("#uploadModalFormatSelect").selectOption("ben");
    await page.locator("#uploadModalFile_0").setInputFiles({ name: "CLOCK.ben", mimeType: "application/octet-stream", buffer: clockFixture() });
    await page.locator("#uploadModalSubmitBtn").click();
    await expect(page.locator("#uploadModalOverlay")).toBeHidden();
    await page.locator("#mainNavTablePageBtn").click();
    await page.locator("#wwTpSidebar [data-hcg-expand='all']").click();
    await activateById(page, await idOf(page, "CLOCK TEST"), ["CLOCK VR"]);
    await activateById(page, await idOf(page, "STN_A"), ["V1"]);
    await activateById(page, await idOf(page, "STN_B"), ["V1"]);
    await S.syncBtn(page).click();
    await S.waitSynchronised(page, 1);
    await H.waitLoaded(page, 0);
    await shot(page, page_(page), "VE-10-elapsed-only", "An elapsed-only recording (BEN, unverified clock) as an independent table beside a synchronised group", { fixture: "synthetic BEN clock fixture + A, B", spec: "table-s5b-closure-timing (V2)" });
  });

  test("VE-11 initial preparation; VE-12 previous result during a participant addition", async ({ page }) => {
    const first = gate();
    const second = gate();
    await intercept(page, { eligibility: async ({ route, entry }) => { if (entry.n === 1) await first.promise; if (entry.n === 2) await second.promise; await route.continue().catch(() => {}); } });
    await H.openTable(page, [A, B, E]);
    await S.activateChannels(page, ["V1"], 0);
    await S.activateChannels(page, ["V1"], 1);
    await H.waitLoaded(page, 1);
    await S.syncBtn(page).click();
    await expect(page.locator("#wwTpWorkspace .ww-tp-sync-note[data-kind='preparing']")).toHaveCount(1);
    await shot(page, page_(page), "VE-11-preparing", "Initial synchronisation: the independent tables stay, a compact indeterminate indicator marks the group", { fixture: "synthetic A, B", simulated: "the first eligibility answer is held to capture the transient state", spec: "table-s5b-lifecycle" });
    first.release();
    await S.waitSynchronised(page, 1);
    await H.waitLoaded(page, 0);
    await S.activateChannels(page, ["V1"], 2);
    await expect(S.syncTable(page)).toHaveAttribute("data-sync-updating", "");
    await shot(page, page_(page), "VE-12-previous-result", "A participant is being added: the previous valid result stays, labelled, with its time controls disabled", { fixture: "synthetic A, B, E", simulated: "the second eligibility answer is held to capture the transient state", spec: "table-s5b-lifecycle" });
    second.release();
  });

  test("VE-13 an engineering refusal that names the recording", async ({ page }) => {
    await page.setViewportSize(H.WIDE);
    await routeConfigWithTablePage(page);
    await page.goto("/index.html");
    const C3 = { station: "STN_C3", date: S.DATE, clock: "10:05:03.000000", file: "rec_c3", rateHz: 1000, durationS: 2 };
    await upload(page, A); await upload(page, C3);
    const spread = Array.from({ length: 20 }, (_, i) => `2026-03-06 10:05:0${1 + Math.floor(i / 5)},${i}`).join("\n") + "\n";
    await createCsvSource(page, { filename: "bridge.csv", csv: spread, interpreter: "repeated_timestamp_precision_loss", intervalSeconds: 0.2 });
    await page.reload();
    await page.locator("#mainNavTablePageBtn").click();
    await page.locator("#wwTpSidebar [data-hcg-expand='all']").click();
    await activateById(page, await idOf(page, "STN_A"), ["V1"]);
    await activateById(page, await idOf(page, "STN_C3"), ["V1"]);
    await S.syncBtn(page).click();
    await expect(page.locator("#wwTpWorkspace .ww-tp-sync-note[data-kind='refused']")).toHaveCount(1, { timeout: 20000 });
    await shot(page, page_(page), "VE-13-refusal", "A genuine Gate 1 refusal caused by an inactive bridge with reconstructed timestamps; A and C remain independent", { fixture: "synthetic A, C3 and a CSV bridge (interval-spread repeated stamps)", spec: "table-s5b-closure-backend (V4)" });
  });

  test("VE-14 resource limitation and a temporary operational failure", async ({ page }) => {
    let mode = "resource";
    await intercept(page, { eligibility: async ({ route }) => { if (mode === "resource") await fail(route, 422, "table_sync_resource_limit"); else await fail(route, 503, "table_sync_busy", { "Retry-After": "30" }); } });
    await H.openTable(page, [A, B]);
    await S.activateChannels(page, ["V1"], 0);
    await S.activateChannels(page, ["V1"], 1);
    await H.waitLoaded(page, 1);
    await S.syncBtn(page).click();
    await expect(page.locator("#wwTpWorkspace .ww-tp-sync-note[data-kind='resource']")).toHaveCount(1);
    await shot(page, page_(page), "VE-14a-resource-limit", "Resource limitation: a distinct message, the recordings stay independent", { fixture: "synthetic A, B", simulated: "the preparation answer is a 422 table_sync_resource_limit (the real response is exercised in V5)", spec: "table-s5b-closure-backend (V5)" });
    mode = "busy";
    await page.locator("#wwTpWorkspace .ww-tp-sync-retry").click();
    await expect(page.locator("#wwTpWorkspace .ww-tp-sync-note[data-kind='busy']")).toHaveCount(1);
    await shot(page, page_(page), "VE-14b-temporary-failure", "A temporary failure (server busy, Retry-After 30 s): a concise message and a manual Retry that waits for the server", { fixture: "synthetic A, B", simulated: "the preparation answer is a 503 table_sync_busy with Retry-After", spec: "table-s5b-lifecycle" });
  });

  test("VE-15 responsive narrow layout with the Sources drawer", async ({ page }) => {
    await H.openTable(page, [A, B], NARROW);
    await S.activateChannels(page, ["V1"], 0);
    await S.activateChannels(page, ["V1"], 1);
    await shot(page, page, "VE-15a-narrow-drawer-open", "Narrow viewport (800 px): the Sources drawer open over the Table", { fixture: "synthetic A, B", spec: "table-s5b-gaps" });
    await page.evaluate(() => document.getElementById("pageTable").classList.remove("shell-sidebar-open"));
    await S.syncBtn(page).click();
    await S.waitSynchronised(page, 1);
    await H.waitLoaded(page, 0);
    await shot(page, page, "VE-15b-narrow-synchronised", "Narrow viewport: the synchronised table with the drawer closed", { fixture: "synthetic A, B", spec: "table-s5b-gaps" });
  });
});

// Table Page Redesign, Slice S2b -- independent Table channel selection, the recording-table lifecycle and column structure.
//
// What is under test (owner direction for S2b):
//   * channel selection: the Table sidebar's click-to-activate drives a page-local selection keyed by the shared signal catalogue's
//     stable keys (never by displayed names); no duplicates; deterministic column order; Show all / Hide all per the existing group
//     convention; search, collapse and re-rendering never lose a selection;
//   * recording tables: the first active channel of a recording creates its table, further channels add columns, the last removal
//     removes the table; two recordings of one substation (even with identical trigger time and channel names) stay distinct; source
//     removal, workspace reset and catalogue updates keep the model consistent;
//   * page independence: nothing the Table selects touches the Waveform, and nothing the Waveform shows touches the Table;
//   * the S1 adaptive layout, driven by the real number of displayed tables (0 -> 1 -> 2 -> 3 -> 2 -> 1 -> 0), measured;
//   * the responsive drawer: selecting through it, preserving the selection across the 900 px breakpoint, cross-page isolation.
//
// What it does NOT test: sample values (S3, table-s3-data-viewer.spec.js). S3 adapted three places here, and only these: the `tables()` helper no
// longer reads the S2b "not shown yet" note (the note is gone because samples are shown), the "structure only" test now asserts the header
// structure and that selecting a column asks only the new table-window endpoint, and the Timestamp header is read through its name element.
//
// FIXTURES: synthetic COMTRADE recordings (not CSV) uploaded through Recording Details, as the other sidebar specs do. Evidence
// screenshots are written only when TABLE_S2B_EVIDENCE_DIR is set (so a normal run leaves the tree clean).
const fs = require("fs");
const path = require("path");
const { test, expect } = require("./support/test");
const { BACKEND_PORT } = require("./support/relay_import_helpers");
const { syntheticComtrade } = require("./support/synthetic_comtrade");

const EVIDENCE_DIR = process.env.TABLE_S2B_EVIDENCE_DIR || "";

const CHANNELS = [
  { name: "V1", unit: "kV", phase: "A", amplitude: 100, frequencyHz: 50 },
  { name: "V2", unit: "kV", phase: "B", amplitude: 100, frequencyHz: 50 },
  { name: "I1", unit: "A", phase: "A", amplitude: 50, frequencyHz: 50 },
];
const A = { station: "STN_A", trigger: "10:05:00.500000", file: "first" };
const B = { station: "STN_B", trigger: "10:05:00.600000", file: "second" };
const C = { station: "STN_A", trigger: "10:07:00.100000", file: "third" };
// two recordings of ONE substation with the SAME trigger time and the SAME channel names: only the source id tells them apart
const DUP = [
  { station: "STN_D", trigger: "10:05:00.500000", file: "dup_one" },
  { station: "STN_D", trigger: "10:05:00.500000", file: "dup_two" },
];
const WIDE = { width: 1280, height: 900 };

async function routeConfigWithTablePage(page) {
  await page.route("**/config.js", (route) =>
    route.fulfill({
      contentType: "application/javascript",
      body: `window.POWERWAVE_CONFIG = { apiBaseUrl: "http://127.0.0.1:${BACKEND_PORT}", environment: "development", buildVersion: "local", featureFlags: { tablePageDefault: true } };`,
    }),
  );
}

async function upload(page, { station, trigger, file }, channels = CHANNELS) {
  const { cfg, dat } = syntheticComtrade({
    station, date: "06/03/2026", startClock: trigger, triggerClock: trigger, rateHz: 1000, durationS: 0.2,
    channels, digital: [{ name: "DIG00", toggleAtS: 0.05 }],
  });
  const before = await page.locator("#wwRdRecordingList .ww-rd-recording-item").count();
  await page.locator("#wwRdUploadBtn").first().click();
  await page.locator("#uploadModalFile_0").setInputFiles({ name: `${file}.cfg`, mimeType: "application/octet-stream", buffer: cfg });
  await page.locator("#uploadModalFile_1").setInputFiles({ name: `${file}.dat`, mimeType: "application/octet-stream", buffer: dat });
  await page.locator("#uploadModalSubmitBtn").click();
  await page.locator("#uploadModalOverlay").waitFor({ state: "hidden" });
  await expect(page.locator("#wwRdRecordingList .ww-rd-recording-item")).toHaveCount(before + 1);
}

async function open(page, items = [A, B], viewport = WIDE, channels = CHANNELS) {
  await page.setViewportSize(viewport);
  await routeConfigWithTablePage(page);
  await page.goto("/index.html");
  for (const item of items) await upload(page, item, channels);
}

const gotoTable = async (page) => {
  await page.locator("#mainNavTablePageBtn").click();
  await expect(page.locator("#pageTable")).toBeVisible();
};
const gotoWaveform = async (page) => {
  await page.locator("#mainNavWaveformBtn").click();
  await expect(page.locator("#workspaceRow")).toBeVisible();
};
// the Table page with every date / substation / recording level open (the quantity groups open by default; Digital does not)
async function openTable(page, items, viewport, channels) {
  await open(page, items, viewport, channels);
  await gotoTable(page);
  await page.locator("#wwTpSidebar [data-hcg-expand='all']").click();
}

const tableRow = (page, name, sourceIndex = 0) =>
  page.locator("#wwTpChannelGroups details.source-recording").nth(sourceIndex).locator(`tr.channel-row--toggle[data-channel-name="${name}"]`);
const waveformRow = (page, name, sourceIndex = 0) =>
  page.locator("#channelGroups details.source-recording").nth(sourceIndex).locator(`tr.channel-row--toggle[data-channel-name="${name}"]`);
// the Show all / Hide all button of one quantity group of one recording
const groupButton = (page, label, sourceIndex = 0) =>
  page.locator("#wwTpChannelGroups details.source-recording").nth(sourceIndex).locator(`details.channel-subgroup:has(> summary:has-text("${label}")) .group-toggle-btn`).first();

// ---- what the page holds, read back --------------------------------------------------------------------------------------------------
const sidebarSourceIds = (page) => page.locator("#wwTpChannelGroups details.source-recording").evaluateAll((els) => els.map((el) => el.dataset.sourceId));
const model = (page) => page.evaluate(() => wwTpSelTables());
const tables = (page) => page.evaluate(() =>
  Array.from(document.querySelectorAll("#wwTpWorkspace > section.ww-tp-table[data-ww-tp-managed]")).map((section) => ({
    id: section.dataset.tableId,
    title: section.querySelector(".ww-tp-table-title").textContent,
    count: section.querySelector(".ww-tp-table-count").textContent,
    columns: Array.from(section.querySelectorAll("th[data-column-key]")).map((th) => th.dataset.columnKey),
    names: Array.from(section.querySelectorAll("th[data-column-key] .ww-tp-col-name")).map((el) => el.textContent),
    units: Array.from(section.querySelectorAll("th[data-column-key]")).map((th) => (th.querySelector(".ww-tp-col-unit") || { textContent: "" }).textContent),
    timestampFirst: section.querySelector("thead tr").firstElementChild.dataset.column === "timestamp",
  })));
const keyOf = (kind, sourceId, name) => `raw:${kind}:${sourceId}::${name}`;

async function snapshotWaveform(page) {
  return page.evaluate(() => ({
    html: document.getElementById("channelsPanel").innerHTML,
    displayed: Array.from(ww.displayed.keys()),
    digital: Array.from(ww.digitalDisplayed.keys()),
    pressed: document.querySelectorAll("#channelGroups [aria-pressed='true']").length,
    referenceIds: Array.from(ww.referenceSourceIds),
  }));
}

async function shot(page, locator, name) {
  if (!EVIDENCE_DIR) return;
  fs.mkdirSync(EVIDENCE_DIR, { recursive: true });
  await locator.screenshot({ path: path.join(EVIDENCE_DIR, name) });
}

// ---------------------------------------------------------------------------------------------------------------------------
test.describe("channel selection", () => {
  test("a new Table page has no selection: no active row, no table, the empty state", async ({ page }) => {
    await openTable(page);
    expect(await model(page)).toEqual([]);
    expect(await tables(page)).toEqual([]);
    await expect(page.locator("#wwTpWorkspace")).toHaveAttribute("data-table-count", "0");
    await expect(page.locator("#wwTpWorkspace .ww-tp-empty")).toBeVisible();
    await expect(page.locator("#wwTpChannelGroups tr.channel-row--toggle[aria-pressed='true']")).toHaveCount(0);
    await expect(page.locator("#wwTpChannelGroups tr.channel-row--toggle.channel-row--hidden").first()).toBeVisible();
    // the Waveform's active channels are not inherited as a default
    await gotoWaveform(page);
    await waveformRow(page, "V1").click();
    await expect(waveformRow(page, "V1")).toHaveAttribute("aria-pressed", "true");
    await gotoTable(page);
    await expect(tableRow(page, "V1")).toHaveAttribute("aria-pressed", "false");
    expect(await model(page)).toEqual([]);
  });

  test("clicking an inactive channel activates its column and clicking an active one deactivates it, by mouse and by keyboard", async ({ page }) => {
    await openTable(page);
    const [src] = await sidebarSourceIds(page);
    const v1 = tableRow(page, "V1");
    await expect(v1).toHaveAttribute("aria-label", "Show V1 column");
    await v1.click();
    await expect(v1).toHaveAttribute("aria-pressed", "true");
    await expect(v1).not.toHaveClass(/channel-row--hidden/);
    await expect(v1).toHaveAttribute("aria-label", "Hide V1 column");
    expect(await model(page)).toEqual([{ id: src, keys: [keyOf("analog", src, "V1")] }]);
    expect((await tables(page)).map((t) => t.columns)).toEqual([[keyOf("analog", src, "V1")]]);

    await v1.click();
    await expect(v1).toHaveAttribute("aria-pressed", "false");
    await expect(v1).toHaveClass(/channel-row--hidden/);
    expect(await model(page)).toEqual([]);

    await v1.focus();
    await page.keyboard.press("Enter");
    await expect(v1).toHaveAttribute("aria-pressed", "true");
    await page.keyboard.press(" ");
    await expect(v1).toHaveAttribute("aria-pressed", "false");

    // a digital channel is a column too (its group starts collapsed)
    await page.locator("#wwTpChannelGroups details.source-recording").first().locator("details.channel-group > summary").click();
    await tableRow(page, "DIG00").click();
    expect((await model(page))[0].keys).toEqual([keyOf("digital", src, "DIG00")]);
    expect((await tables(page))[0].names).toEqual(["DIG00"]);
  });

  test("a channel cannot be selected twice, and one the catalogue does not know cannot be selected at all", async ({ page }) => {
    await openTable(page);
    const [src] = await sidebarSourceIds(page);
    const outcome = await page.evaluate((source) => {
      const change = { kind: "analog", sourceId: source, channelName: "V1", active: true };
      WW_TPSEL_ADAPTER.setActive([change, change, { ...change }]);                   // one batch, three times
      WW_TPSEL_ADAPTER.setActive([change]);                                          // and again
      const duplicated = wwTpSelTables().map((t) => t.keys.length);
      WW_TPSEL_ADAPTER.setActive([{ kind: "analog", sourceId: source, channelName: "NOPE", active: true }, { kind: "analog", sourceId: "ghost", channelName: "V1", active: true }]);
      return { duplicated, afterUnknown: wwTpSelTables().map((t) => t.keys.length), active: wwTpSelTables().flatMap((t) => t.keys) };
    }, src);
    expect(outcome.duplicated).toEqual([1]);
    expect(outcome.afterUnknown).toEqual([1]);
    expect(outcome.active).toEqual([keyOf("analog", src, "V1")]);
    expect((await tables(page))[0].columns).toHaveLength(1);
    // deactivating something that is not selected changes nothing and raises nothing
    const errors = [];
    page.on("console", (message) => { if (message.type() === "error") errors.push(message.text()); });
    await page.evaluate((source) => WW_TPSEL_ADAPTER.setActive([{ kind: "analog", sourceId: source, channelName: "V2", active: false }]), src);
    expect(errors).toEqual([]);
    expect(await model(page)).toEqual([{ id: src, keys: [keyOf("analog", src, "V1")] }]);
  });

  test("identity is the catalogue key, not the name: two recordings with the same substation, trigger and channel names stay apart", async ({ page }) => {
    await openTable(page, DUP);
    const ids = await sidebarSourceIds(page);
    expect(new Set(ids).size).toBe(2);
    await tableRow(page, "V1", 0).click();
    await expect(tableRow(page, "V1", 0)).toHaveAttribute("aria-pressed", "true");
    await expect(tableRow(page, "V1", 1)).toHaveAttribute("aria-pressed", "false");       // the other recording's V1 is not touched
    await tableRow(page, "V1", 1).click();
    await tableRow(page, "I1", 1).click();
    const shown = await tables(page);
    expect(shown).toHaveLength(2);
    expect(shown.map((t) => t.id)).toEqual(ids);                                          // two tables, listed in the sidebar's order
    expect(shown[0].columns).toEqual([keyOf("analog", ids[0], "V1")]);
    expect(shown[1].columns).toEqual([keyOf("analog", ids[1], "V1"), keyOf("analog", ids[1], "I1")]);
    expect(shown[0].title).not.toBe(shown[1].title);                                      // told apart by file name, like the sidebar
    await tableRow(page, "V1", 0).click();
    expect((await model(page)).map((t) => t.id)).toEqual([ids[1]]);
    await expect(tableRow(page, "V1", 1)).toHaveAttribute("aria-pressed", "true");
  });

  test("Show all / Hide all act on the quantity group exactly as the Waveform's do, in one batch", async ({ page }) => {
    await openTable(page);
    const [src] = await sidebarSourceIds(page);
    const calls = await page.evaluate(() => {
      window.__batches = 0;
      const original = window.wwTpSelSetKeys;
      window.wwTpSelSetKeys = function (changes, reason) { window.__batches += 1; return original.call(this, changes, reason); };
      return null;
    });
    expect(calls).toBeNull();
    const button = groupButton(page, "Voltage");
    await expect(button).toHaveText("Show all");
    await button.click();
    expect((await model(page))[0].keys).toEqual([keyOf("analog", src, "V1"), keyOf("analog", src, "V2")]);
    expect(await page.evaluate(() => window.__batches)).toBe(1);
    await expect(button).toHaveText("Hide all");
    await expect(button).toHaveAttribute("aria-label", "Hide all Voltage channels");
    await expect(tableRow(page, "I1")).toHaveAttribute("aria-pressed", "false");          // other groups untouched

    // the same scope as the Waveform: the group button's rows are the shared wwChannelGroupRows() result
    const parity = await page.evaluate(() => {
      const tableBtn = document.querySelector("#wwTpChannelGroups .group-toggle-btn");
      const waveBtn = document.querySelector("#channelGroups .group-toggle-btn");
      const names = (rows) => rows.map((row) => row.dataset.channelName);
      return { table: names(Array.from(tableBtn.closest("details.channel-subgroup").querySelectorAll("tr.channel-row--toggle"))), waveform: names(wwChannelGroupRows(waveBtn)) };
    });
    expect(parity.table).toEqual(parity.waveform);

    // partly active: Show all adds only what is missing; with everything active the button hides the group
    await tableRow(page, "V2").click();
    await expect(button).toHaveText("Show all");
    await button.click();
    expect((await model(page))[0].keys.sort()).toEqual([keyOf("analog", src, "V1"), keyOf("analog", src, "V2")].sort());
    await button.click();
    expect(await model(page)).toEqual([]);
    await expect(page.locator("#wwTpWorkspace")).toHaveAttribute("data-table-count", "0");
  });

  test("Show all follows the established convention under a search filter: the whole quantity group, as in the Waveform", async ({ page }) => {
    await openTable(page);
    const [src] = await sidebarSourceIds(page);
    await page.locator("#wwTpChannelSearch").fill("V1");
    await expect(tableRow(page, "V2")).toBeHidden();                                      // filtered out of view ...
    await groupButton(page, "Voltage").click();
    // ... yet part of the group, which is what wwChannelGroupRows() (the Waveform's own scope) returns
    expect((await model(page))[0].keys).toEqual([keyOf("analog", src, "V1"), keyOf("analog", src, "V2")]);
  });

  test("searching, collapsing and expanding never lose a selection", async ({ page }) => {
    await openTable(page);
    const [src] = await sidebarSourceIds(page);
    await tableRow(page, "V1").click();
    const keep = [{ id: src, keys: [keyOf("analog", src, "V1")] }];
    await page.locator("#wwTpChannelSearch").fill("I1");
    await expect(tableRow(page, "V1")).toBeHidden();
    expect(await model(page)).toEqual(keep);
    expect((await tables(page))[0].columns).toEqual(keep[0].keys);                          // the table is not a search result
    await page.locator("#wwTpChannelSearch").fill("");
    await expect(tableRow(page, "V1")).toBeVisible();
    await expect(tableRow(page, "V1")).toHaveAttribute("aria-pressed", "true");
    await page.locator("#wwTpSidebar [data-hcg-expand='none']").click();
    expect(await model(page)).toEqual(keep);
    await page.locator("#wwTpSidebar [data-hcg-expand='all']").click();
    await expect(tableRow(page, "V1")).toHaveAttribute("aria-pressed", "true");
    expect(await model(page)).toEqual(keep);
  });

  test("columns are appended in activation order, and a reactivated channel goes to the end", async ({ page }) => {
    await openTable(page);
    const [src] = await sidebarSourceIds(page);
    for (const name of ["I1", "V1", "V2"]) await tableRow(page, name).click();
    expect((await tables(page))[0].names).toEqual(["I1", "V1", "V2"]);
    await tableRow(page, "V1").click();
    expect((await tables(page))[0].names).toEqual(["I1", "V2"]);
    await tableRow(page, "V1").click();
    const [only] = await tables(page);
    expect(only.names).toEqual(["I1", "V2", "V1"]);
    expect(only.columns).toEqual([keyOf("analog", src, "I1"), keyOf("analog", src, "V2"), keyOf("analog", src, "V1")]);
    expect(only.units).toEqual(["(A)", "(kV)", "(kV)"]);
    // a Show all adds its channels in the sidebar's own row order, after what is already there
    await tableRow(page, "V1").click();
    await tableRow(page, "V2").click();
    await groupButton(page, "Voltage").click();
    expect((await tables(page))[0].names).toEqual(["I1", "V1", "V2"]);
  });
});

// ---------------------------------------------------------------------------------------------------------------------------
test.describe("recording table lifecycle", () => {
  test("the first channel creates the recording's table, more channels add columns, the last removal removes the table, and it can come back", async ({ page }) => {
    await openTable(page);
    const [src] = await sidebarSourceIds(page);
    await expect(page.locator("#wwTpWorkspace")).toHaveAttribute("data-table-count", "0");
    await tableRow(page, "V1").click();
    await expect(page.locator("#wwTpWorkspace")).toHaveAttribute("data-table-count", "1");
    await expect(page.locator("#wwTpWorkspace .ww-tp-empty")).toBeHidden();
    const section = page.locator("#wwTpWorkspace > section.ww-tp-table");
    const handle = await section.elementHandle();
    await tableRow(page, "V2").click();
    await tableRow(page, "I1").click();
    await expect(section).toHaveCount(1);
    expect(await handle.evaluate((el) => el.isConnected)).toBe(true);                       // the same container, not a new one
    const [t] = await tables(page);
    expect(t.id).toBe(src);
    expect(t.names).toEqual(["V1", "V2", "I1"]);
    expect(t.count).toBe("3 channels");
    await tableRow(page, "V2").click();
    await tableRow(page, "I1").click();
    await expect(section).toHaveCount(1);
    expect((await tables(page))[0].count).toBe("1 channel");
    await tableRow(page, "V1").click();
    await expect(section).toHaveCount(0);
    await expect(page.locator("#wwTpWorkspace")).toHaveAttribute("data-table-count", "0");
    await expect(page.locator("#wwTpWorkspace .ww-tp-empty")).toBeVisible();
    expect(await model(page)).toEqual([]);
    await tableRow(page, "I1").click();
    await expect(section).toHaveCount(1);
    expect((await tables(page))[0].names).toEqual(["I1"]);
  });

  test("a table's structure: a timestamp column first, channel headers with name and unit, and only the table-window endpoint is asked for samples", async ({ page }) => {
    await openTable(page);
    await page.evaluate(() => { window.__requests = []; });
    page.on("request", (request) => { if (request.url().includes("/api/v1/")) page.evaluate((u) => window.__requests.push(u), request.url()).catch(() => {}); });
    await tableRow(page, "V1").click();
    await tableRow(page, "I1").click();
    await groupButton(page, "Voltage").click();
    await tableRow(page, "V2").click();
    const [t] = await tables(page);
    expect(t.timestampFirst).toBe(true);
    expect(t.names).toEqual(["V1", "I1"]);
    expect(t.units).toEqual(["(kV)", "(A)"]);
    await expect(page.locator("#wwTpWorkspace section.ww-tp-table th").first().locator(".ww-tp-col-name")).toHaveText("Timestamp");
    // the timestamp column belongs to the table, not to a channel: it is there for the first column and still there for the last
    await expect(page.locator("#wwTpWorkspace section.ww-tp-table th[data-column='timestamp']")).toHaveCount(1);
    await tableRow(page, "V1").click();
    await expect(page.locator("#wwTpWorkspace section.ww-tp-table th[data-column='timestamp']")).toHaveCount(1);
    // selecting a column asks the new table-window endpoint and nothing else: never the legacy Canonical Table endpoint (S3 adaptation of
    // the S2b assertion "selecting a column requests nothing")
    const requested = await page.evaluate(() => window.__requests);
    expect(requested.length).toBeGreaterThan(0);
    for (const url of requested) expect(url).toMatch(/\/sources\/[^/]+\/table-window$/);
    // the toolbar stays inert: every control is still disabled
    expect(await page.locator("#wwTpToolbar button:not([disabled]), #wwTpToolbar input:not([disabled])").count()).toBe(0);
  });

  test("tables are listed in the sidebar's recording order whatever order they were activated in, and keep their place", async ({ page }) => {
    await openTable(page, [A, B, C]);
    const ids = await sidebarSourceIds(page);
    await tableRow(page, "V1", 2).click();
    await tableRow(page, "V1", 0).click();
    await tableRow(page, "V1", 1).click();
    expect((await tables(page)).map((t) => t.id)).toEqual(ids);
    await tableRow(page, "V1", 1).click();
    await tableRow(page, "V1", 1).click();                                                   // removed and recreated
    expect((await tables(page)).map((t) => t.id)).toEqual(ids);
  });

  test("removing a recording removes its columns and its table, and only its own", async ({ page }) => {
    await openTable(page);
    const [first, second] = await sidebarSourceIds(page);
    await tableRow(page, "V1", 0).click();
    await tableRow(page, "I1", 0).click();
    await tableRow(page, "V1", 1).click();
    expect((await tables(page)).map((t) => t.id)).toEqual([first, second]);
    await page.evaluate((sid) => performRemoveSource(sid), first);
    await expect.poll(async () => (await tables(page)).map((t) => t.id)).toEqual([second]);
    expect(await model(page)).toEqual([{ id: second, keys: [keyOf("analog", second, "V1")] }]);
    await expect(page.locator("#wwTpWorkspace")).toHaveAttribute("data-table-count", "1");
    await expect(page.locator("#wwTpChannelGroups details.source-recording")).toHaveCount(1);
    await expect(tableRow(page, "V1")).toHaveAttribute("aria-pressed", "true");
    await page.evaluate((sid) => performRemoveSource(sid), second);
    await expect.poll(() => page.evaluate(() => wwTpSelTables().length)).toBe(0);
    await expect(page.locator("#wwTpWorkspace")).toHaveAttribute("data-table-count", "0");
  });

  test("a workspace reset clears the selection and every table", async ({ page }) => {
    await openTable(page);
    await groupButton(page, "Voltage", 0).click();
    await tableRow(page, "V1", 1).click();
    expect(await page.evaluate(() => wwTpSelTables().length)).toBe(2);
    await page.evaluate(() => wwClearWorkspace({ resetSourceBounds: true }));
    await expect.poll(() => page.evaluate(() => wwTpSelTables().length)).toBe(0);
    expect(await tables(page)).toEqual([]);
    await expect(page.locator("#wwTpWorkspace")).toHaveAttribute("data-table-count", "0");
    expect(await page.evaluate(() => wwTpSel.columns.size)).toBe(0);
  });

  test("a source update keeps the selection, creates no duplicate and does not touch other tables", async ({ page }) => {
    await openTable(page, [A]);
    const [src] = await sidebarSourceIds(page);
    await tableRow(page, "V1").click();
    await page.evaluate(() => shellSetCurrentPage("recording-details"));
    await upload(page, B);
    await gotoTable(page);
    await expect(page.locator("#wwTpChannelGroups details.source-recording")).toHaveCount(2);
    await expect(tableRow(page, "V1", 0).or(tableRow(page, "V1", 1)).first()).toBeAttached();
    expect(await model(page)).toEqual([{ id: src, keys: [keyOf("analog", src, "V1")] }]);
    const shown = await tables(page);
    expect(shown).toHaveLength(1);
    expect(shown[0].names).toEqual(["V1"]);
    await expect(page.locator(`#wwTpChannelGroups tr.channel-row--toggle[aria-pressed='true']`)).toHaveCount(1);
    // the new recording starts with nothing selected
    const ids = await sidebarSourceIds(page);
    const other = ids.indexOf(src) === 0 ? 1 : 0;
    await expect(page.locator("#wwTpChannelGroups details.source-recording").nth(other).locator("tr[aria-pressed='true']")).toHaveCount(0);
  });

  test("a rename is reflected in the column header and the Table sidebar row, and a reset restores both", async ({ page }) => {
    await openTable(page);
    const [src] = await sidebarSourceIds(page);
    await tableRow(page, "V1").click();
    await page.evaluate((sid) => wwSetChannelDisplayName(sid, "V1", "Bus Voltage"), src);
    await expect.poll(async () => (await tables(page))[0].names).toEqual(["Bus Voltage"]);
    await expect(tableRow(page, "V1").locator(".channel-name-text")).toContainText("Bus Voltage");
    await expect(tableRow(page, "V1")).toHaveAttribute("aria-label", "Hide Bus Voltage column");
    await expect(waveformRow(page, "V1").locator(".channel-name-text")).toContainText("Bus Voltage");
    expect((await tables(page))[0].columns).toEqual([keyOf("analog", src, "V1")]);           // identity unchanged by the alias
    await page.evaluate((sid) => wwResetChannelDisplayName(sid, "V1"), src);
    await expect.poll(async () => (await tables(page))[0].names).toEqual(["V1"]);
    await expect(tableRow(page, "V1")).toHaveAttribute("aria-label", "Hide V1 column");
  });

  test("a calculated channel fits the model structurally: it joins its reference recording's table, and its removal drops the column", async ({ page }) => {
    await openTable(page);
    const [src] = await sidebarSourceIds(page);
    await tableRow(page, "V1").click();
    const result = await page.evaluate((sid) => {
      wwCalculatedChannelsUpsert([{
        id: "calc-s2b-1", name: "CALC_S2B", unit: "kV", engineering_type: "Voltage", reference_source_id: sid,
        created_at: "2026-12-05T00:00:00Z", operation: "scale", inputs: [],
      }]);
      const changed = wwTpSelSetKeys([{ key: "calculated:calc-s2b-1", active: true }], "test");
      const tableIds = wwTpSelTables().map((t) => t.id);
      return { changed, tableIds, keys: wwTpSelTables()[0].keys };
    }, src);
    expect(result.changed).toEqual(["calculated:calc-s2b-1"]);
    expect(result.tableIds).toEqual([src]);                                                  // the same recording's table, not a new one
    expect(result.keys).toEqual([keyOf("analog", src, "V1"), "calculated:calc-s2b-1"]);
    expect((await tables(page))[0].columns).toEqual(result.keys);
    await page.evaluate(() => wwCalculatedChannelsRemove("calc-s2b-1"));
    expect(await model(page)).toEqual([{ id: src, keys: [keyOf("analog", src, "V1")] }]);
    expect((await tables(page))[0].columns).toEqual([keyOf("analog", src, "V1")]);
  });
});

// ---------------------------------------------------------------------------------------------------------------------------
test.describe("page independence", () => {
  test("a Table selection changes nothing in the Waveform, and a Waveform selection changes nothing in the Table", async ({ page }) => {
    await open(page);
    await gotoWaveform(page);
    const before = await snapshotWaveform(page);
    await gotoTable(page);
    await page.locator("#wwTpSidebar [data-hcg-expand='all']").click();
    await tableRow(page, "V1").click();
    await tableRow(page, "I1", 1).click();
    await groupButton(page, "Voltage", 1).click();
    expect((await model(page)).length).toBe(2);
    await gotoWaveform(page);
    expect(await snapshotWaveform(page)).toEqual(before);
    await expect(page.locator("#channelGroups tr[aria-pressed='true']")).toHaveCount(0);

    const tableBefore = JSON.stringify(await model(page));
    await waveformRow(page, "V2", 0).click();
    await expect(waveformRow(page, "V2", 0)).toHaveAttribute("aria-pressed", "true");
    await expect.poll(() => page.evaluate(() => ww.displayed.size)).toBe(1);
    await waveformRow(page, "V2", 0).click();
    await expect.poll(() => page.evaluate(() => ww.displayed.size)).toBe(0);
    await gotoTable(page);
    expect(JSON.stringify(await model(page))).toBe(tableBefore);
    await expect(tableRow(page, "V2", 0)).toHaveAttribute("aria-pressed", "false");
    expect(await page.evaluate(() => wwTpSelTables().length)).toBe(2);
  });

  test("navigation keeps the selection and its tables, and repeated navigation never stacks a handler", async ({ page }) => {
    await openTable(page);
    const listenersAtStart = await page.evaluate(() => wwTpSel.listeners.size);
    await page.evaluate(() => {
      window.__batches = 0;
      const original = window.wwTpSelSetKeys;
      window.wwTpSelSetKeys = function (changes, reason) { window.__batches += 1; return original.call(this, changes, reason); };
    });
    await tableRow(page, "V1").click();
    await tableRow(page, "I1", 1).click();
    const kept = JSON.stringify(await model(page));
    const shape = JSON.stringify((await tables(page)).map((t) => [t.id, t.columns]));
    for (let i = 0; i < 4; i++) {
      await gotoWaveform(page);
      await page.evaluate(() => shellSetCurrentPage("event-reconstruction"));
      await page.evaluate(() => shellSetCurrentPage("recording-details"));
      await gotoTable(page);
    }
    expect(JSON.stringify(await model(page))).toBe(kept);
    expect(JSON.stringify((await tables(page)).map((t) => [t.id, t.columns]))).toBe(shape);
    await expect(page.locator("#wwTpWorkspace > section.ww-tp-table")).toHaveCount(2);
    await expect(tableRow(page, "V1")).toHaveAttribute("aria-pressed", "true");
    const batches = await page.evaluate(() => window.__batches);
    await tableRow(page, "V2").click();
    expect(await page.evaluate(() => window.__batches)).toBe(batches + 1);                   // one click, one change
    await expect(tableRow(page, "V2")).toHaveAttribute("aria-pressed", "true");
    await page.locator("#wwTpChannelGroups .group-toggle-btn").first().click();
    expect(await page.evaluate(() => window.__batches)).toBe(batches + 2);
    expect(await page.evaluate(() => wwTpSel.listeners.size)).toBe(listenersAtStart);        // no listener piles up (the workspace's and the sidebar's)
  });

  test("the two sidebars, the two rendering contexts and the two sets of ids stay separate", async ({ page }) => {
    await openTable(page);
    await tableRow(page, "V1").click();
    await groupButton(page, "Voltage", 1).click();
    const state = await page.evaluate(() => {
      const ids = Array.from(document.querySelectorAll("[id]")).map((el) => el.id);
      const dup = ids.filter((id, i) => ids.indexOf(id) !== i).filter((id) => !/^wwCalc(Line)?Arrow$/.test(id));
      return {
        dup,
        context: wwSidebarContext === WW_SIDEBAR_CONTEXT_WAVEFORM,
        tableIdsInWorkspace: document.querySelectorAll("#wwTpWorkspace [id]").length,
        wavePressed: document.querySelectorAll("#channelGroups tr.channel-row--toggle[aria-pressed='true']").length,
        tablePressed: document.querySelectorAll("#wwTpChannelGroups tr.channel-row--toggle[aria-pressed='true']").length,
        waveLabel: document.querySelector("#channelGroups tr.channel-row--toggle").getAttribute("aria-label"),
      };
    });
    expect(state.dup).toEqual([]);
    expect(state.context).toBe(true);                                                         // Waveform is still the default context
    expect(state.tableIdsInWorkspace).toBe(0);                                                // tables and columns are created without any id
    expect(state.wavePressed).toBe(0);
    expect(state.tablePressed).toBe(3);
    expect(state.waveLabel).toMatch(/^Show /);
    expect(state.waveLabel).not.toMatch(/column$/);
  });

  test("a failing table render is reported and never breaks the selection, the sidebar or the Waveform", async ({ page }) => {
    await openTable(page);
    const errors = [];
    page.on("console", (message) => { if (message.type() === "error") errors.push(message.text()); });
    await page.evaluate(() => { window.wwTpWsRender = function () { throw new Error("injected workspace failure"); }; });
    await tableRow(page, "V1").click();
    await expect(tableRow(page, "V1")).toHaveAttribute("aria-pressed", "true");
    expect(await page.evaluate(() => wwTpSelTables().length)).toBe(1);
    expect(errors.some((text) => /Table workspace render failed/.test(text))).toBe(true);
    await gotoWaveform(page);
    await waveformRow(page, "V1").click();
    await expect(waveformRow(page, "V1")).toHaveAttribute("aria-pressed", "true");
  });
});

// ---------------------------------------------------------------------------------------------------------------------------
// The shared renderer's scoped context (S2a) is what lets two pages draw one hierarchy; S2b leans on it harder (a selection change
// redraws the Table tree's state while the Waveform's refresh also feeds the Table), so its guarantees are checked again here.
test.describe("shared renderer context", () => {
  test("it is used synchronously, restored after an exception, never nested, and never leaks between the Waveform's and the Table's render", async ({ page }) => {
    await openTable(page);
    await tableRow(page, "V1").click();
    const result = await page.evaluate(async () => {
      const out = {};
      // 1. synchronous only: an asynchronous callback does not keep the context past the call
      let seenAfterAwait = null;
      const pending = wwSidebarRenderWithContext(WW_TSB_CONTEXT, async () => { await Promise.resolve(); seenAfterAwait = wwSidebarContext.id; return 1; });
      out.restoredBeforeResolution = wwSidebarContext === WW_SIDEBAR_CONTEXT_WAVEFORM;
      await pending;
      out.seenAfterAwait = seenAfterAwait;
      // 2. restored after an exception
      try { wwSidebarRenderWithContext(WW_TSB_CONTEXT, () => { throw new Error("boom"); }); } catch (error) { out.thrown = error.message; }
      out.restoredAfterThrow = wwSidebarContext === WW_SIDEBAR_CONTEXT_WAVEFORM;
      // 3. never nested: the inner call is refused, and the outer context survives it and is restored
      let inner = null;
      wwSidebarRenderWithContext(WW_TSB_CONTEXT, () => {
        try { wwSidebarRenderWithContext(WW_TSB_CONTEXT, () => 0); } catch (error) { inner = error.message; }
        out.outerSurvivedInner = wwSidebarContext === WW_TSB_CONTEXT;
      });
      out.inner = inner;
      out.restoredAfterNesting = wwSidebarContext === WW_SIDEBAR_CONTEXT_WAVEFORM;
      // 4. no leak: during one source refresh the Waveform tree is drawn in the Waveform context and the Table tree in the Table's
      const seen = [];
      const original = window.wwHcgRenderSidebarHtml;
      window.wwHcgRenderSidebarHtml = function (sources) { seen.push(wwSidebarContext.id); return original(sources); };
      await wwRenderWorkspaceRecordings(wwTsbGetSources());
      window.wwHcgRenderSidebarHtml = original;
      out.seen = seen;
      out.finalIsWaveform = wwSidebarContext === WW_SIDEBAR_CONTEXT_WAVEFORM;
      return out;
    });
    expect(result.restoredBeforeResolution).toBe(true);
    expect(result.seenAfterAwait).toBe("waveform");
    expect(result.thrown).toBe("boom");
    expect(result.restoredAfterThrow).toBe(true);
    expect(result.inner).toMatch(/already active/);
    expect(result.outerSurvivedInner).toBe(true);
    expect(result.restoredAfterNesting).toBe(true);
    expect(result.seen).toEqual(["waveform", "table"]);
    expect(result.finalIsWaveform).toBe(true);
    // and the redraw changed neither sidebar's state: the Table selection is intact, the Waveform's has none
    await expect(tableRow(page, "V1")).toHaveAttribute("aria-pressed", "true");
    await expect(page.locator("#channelGroups tr[aria-pressed='true']")).toHaveCount(0);
    expect((await model(page)).length).toBe(1);
  });
});

// ---------------------------------------------------------------------------------------------------------------------------
test.describe("adaptive layout driven by the real table count", () => {
  // The workspace's own content box, the tables' heights and the outer scroll, as the browser lays them out.
  const geometry = (page) => page.evaluate(() => {
    const ws = document.getElementById("wwTpWorkspace");
    const style = getComputedStyle(ws);
    const inner = ws.clientHeight - parseFloat(style.paddingTop) - parseFloat(style.paddingBottom);
    return {
      count: Number(ws.dataset.tableCount), inner, gap: parseFloat(style.rowGap) || 8, client: ws.clientHeight, scrollHeight: ws.scrollHeight,
      heights: Array.from(ws.querySelectorAll(":scope > section.ww-tp-table")).map((el) => el.getBoundingClientRect().height),
    };
  });
  const close = (a, b, tolerance = 1.5) => expect(Math.abs(a - b)).toBeLessThanOrEqual(tolerance);

  test("0 -> 1 -> 2 -> 3 -> 2 -> 1 -> 0 recordings: the layout follows the displayed tables, not the uploaded recordings or the channel count", async ({ page }) => {
    await openTable(page, [A, B, C]);
    const chrome = async () => ({ toolbar: await page.locator("#wwTpToolbar").boundingBox(), sidebar: await page.locator("#wwTpSidebar").boundingBox() });
    const fixed = await chrome();
    let g = await geometry(page);
    expect(g.count).toBe(0);                                                                  // three recordings uploaded, nothing displayed
    await expect(page.locator("#wwTpWorkspace .ww-tp-empty")).toBeVisible();

    await tableRow(page, "V1", 0).click();                                                    // 0 -> 1
    g = await geometry(page);
    expect(g.count).toBe(1);
    close(g.heights[0], g.inner);
    expect(g.scrollHeight).toBeLessThanOrEqual(g.client + 1);
    await shot(page, page.locator("#pageTable"), "01-one-recording.png");

    await tableRow(page, "I1", 0).click();                                                    // more channels of the same recording: still one table
    await tableRow(page, "V2", 0).click();
    g = await geometry(page);
    expect(g.count).toBe(1);
    close(g.heights[0], g.inner);

    await tableRow(page, "V1", 1).click();                                                    // 1 -> 2
    g = await geometry(page);
    expect(g.count).toBe(2);
    close(g.heights[0], (g.inner - g.gap) / 2);
    close(g.heights[0], g.heights[1]);
    expect(g.scrollHeight).toBeLessThanOrEqual(g.client + 1);
    await shot(page, page.locator("#pageTable"), "02-two-recordings.png");

    await tableRow(page, "V1", 2).click();                                                    // 2 -> 3
    g = await geometry(page);
    expect(g.count).toBe(3);
    for (const h of g.heights) { close(h, (g.inner - g.gap) / 2); expect(h).toBeGreaterThanOrEqual(240); }
    expect(g.scrollHeight).toBeGreaterThan(g.client);                                         // the OUTER container scrolls
    await shot(page, page.locator("#pageTable"), "03-three-recordings.png");
    expect(await chrome()).toEqual(fixed);

    // outer scrolling moves the tables and nothing else
    const scrolled = await page.evaluate(() => {
      const ws = document.getElementById("wwTpWorkspace");
      const first = ws.querySelector(":scope > section.ww-tp-table").getBoundingClientRect().top;
      ws.scrollTop = ws.scrollHeight;
      return { top: ws.scrollTop, moved: first - ws.querySelector(":scope > section.ww-tp-table").getBoundingClientRect().top, scrollX: ws.scrollLeft };
    });
    expect(scrolled.top).toBeGreaterThan(0);
    expect(scrolled.moved).toBeGreaterThan(0);
    expect(scrolled.scrollX).toBe(0);
    expect(await chrome()).toEqual(fixed);                                                    // toolbar and sidebar stayed where they were
    await expect(page.locator("#wwTpToolbar")).toBeInViewport();

    await tableRow(page, "V1", 2).click();                                                    // 3 -> 2
    g = await geometry(page);
    expect(g.count).toBe(2);
    close(g.heights[0], (g.inner - g.gap) / 2);
    close(g.heights[0], g.heights[1]);
    expect(g.scrollHeight).toBeLessThanOrEqual(g.client + 1);

    await tableRow(page, "V1", 1).click();                                                    // 2 -> 1
    g = await geometry(page);
    expect(g.count).toBe(1);
    close(g.heights[0], g.inner);

    await groupButton(page, "Voltage", 0).click();                                            // removing channels one by one: still a table
    await tableRow(page, "I1", 0).click();                                                    // 1 -> 0 with the last one
    g = await geometry(page);
    expect(g.count).toBe(0);
    expect(g.heights).toEqual([]);
    await expect(page.locator("#wwTpWorkspace .ww-tp-empty")).toBeVisible();
  });

  test("a short window keeps every table at the 240 px minimum and scrolls the workspace instead", async ({ page }) => {
    await openTable(page, [A, B], { width: 1280, height: 560 });
    await tableRow(page, "V1", 0).click();
    await tableRow(page, "V1", 1).click();
    const g = await geometry(page);
    expect(g.count).toBe(2);
    for (const h of g.heights) expect(h).toBeGreaterThanOrEqual(239.5);
    expect(g.scrollHeight).toBeGreaterThan(g.client);
  });

  test("each table scrolls on its own: wide tables scroll sideways inside their container, never the workspace", async ({ page }) => {
    const wide = Array.from({ length: 16 }, (_, i) => ({ name: `CH${String(i).padStart(2, "0")}`, unit: "kV", phase: "A", amplitude: 10 + i, frequencyHz: 50 }));
    await openTable(page, [A, B], { width: 1000, height: 900 }, wide);
    await groupButton(page, "Voltage", 0).click();
    await tableRow(page, "CH00", 1).click();
    const g = await page.evaluate(() => {
      const ws = document.getElementById("wwTpWorkspace");
      const scrollers = Array.from(ws.querySelectorAll(".ww-tp-table-scroll"));
      scrollers[0].scrollLeft = 300;
      return {
        first: { wide: scrollers[0].scrollWidth > scrollers[0].clientWidth, left: scrollers[0].scrollLeft },
        second: { wide: scrollers[1].scrollWidth > scrollers[1].clientWidth, left: scrollers[1].scrollLeft },
        workspaceX: ws.scrollWidth <= ws.clientWidth + 1,
      };
    });
    expect(g.first).toEqual({ wide: true, left: 300 });
    expect(g.second.wide).toBe(false);
    expect(g.second.left).toBe(0);                                                            // one table's scroll does not move another's
    expect(g.workspaceX).toBe(true);
  });
});

// ---------------------------------------------------------------------------------------------------------------------------
test.describe("responsive drawer and selection", () => {
  const sidebarBox = (page) => page.locator("#wwTpSidebar").boundingBox();
  const pageBox = (page) => page.locator("#pageTable").boundingBox();
  async function expectDrawerOpen(page) {
    await expect.poll(async () => { const [s, h] = [await sidebarBox(page), await pageBox(page)]; return s.x >= h.x - 1 && s.x + s.width <= h.x + h.width + 1; }).toBe(true);
    await expect(page.locator("#pageTable")).toHaveClass(/shell-sidebar-open/);
  }
  async function expectDrawerClosed(page) {
    await expect.poll(async () => { const [s, h] = [await sidebarBox(page), await pageBox(page)]; return s.x + s.width <= h.x + 1; }).toBe(true);
    await expect(page.locator("#pageTable")).not.toHaveClass(/shell-sidebar-open/);
  }

  test("desktop: a click in the column sidebar creates a table in the workspace beside it", async ({ page }) => {
    await openTable(page, [A, B], WIDE);
    await expect(page.locator("#shellSidebarToggleBtn")).toBeHidden();
    await tableRow(page, "V1").click();
    await expect(page.locator("#wwTpWorkspace > section.ww-tp-table")).toHaveCount(1);
    const sidebar = await sidebarBox(page);
    const table = await page.locator("#wwTpWorkspace > section.ww-tp-table").boundingBox();
    expect(table.x).toBeGreaterThanOrEqual(sidebar.x + sidebar.width - 1);
  });

  for (const width of [899, 640, 400]) {
    test(`at ${width} px: selecting through the Sources drawer works, and closing the drawer keeps the selection and the tables`, async ({ page }) => {
      await open(page, [A, B], { width, height: 800 });
      await gotoTable(page);
      await expectDrawerClosed(page);
      await page.locator("#shellSidebarToggleBtn").click();
      await expectDrawerOpen(page);
      await page.locator("#wwTpSidebar [data-hcg-expand='all']").click();
      await tableRow(page, "V1", 0).click();
      await tableRow(page, "I1", 1).click();
      await expect(tableRow(page, "V1", 0)).toHaveAttribute("aria-pressed", "true");
      expect((await model(page)).length).toBe(2);
      if (width === 640) await shot(page, page.locator("#pageTable"), "06-drawer-open-640.png");
      await page.locator("#wwTpSidebarBackdrop").click({ position: { x: Math.min(width - 60, 380), y: 300 } });
      await expectDrawerClosed(page);
      expect((await model(page)).length).toBe(2);
      await expect(page.locator("#wwTpWorkspace > section.ww-tp-table")).toHaveCount(2);
      await page.locator("#shellSidebarToggleBtn").click();
      await expectDrawerOpen(page);
      await expect(tableRow(page, "V1", 0)).toHaveAttribute("aria-pressed", "true");          // the drawer shows the same selection
      await expect(tableRow(page, "I1", 1)).toHaveAttribute("aria-pressed", "true");
      await page.locator("#shellSidebarToggleBtn").click();
      await expectDrawerClosed(page);
    });
  }

  test("resizing across the 900 px breakpoint, repeatedly, preserves the selection, the sidebar's state and every table", async ({ page }) => {
    await openTable(page, [A, B], WIDE);
    await tableRow(page, "V1", 0).click();
    await tableRow(page, "V2", 1).click();
    const kept = JSON.stringify(await model(page));
    const shape = JSON.stringify((await tables(page)).map((t) => [t.id, t.columns]));
    for (const width of [899, 1280, 640, 901, 400, 1280]) {
      await page.setViewportSize({ width, height: 900 });
      expect(JSON.stringify(await model(page))).toBe(kept);
      expect(JSON.stringify((await tables(page)).map((t) => [t.id, t.columns]))).toBe(shape);
      await expect(page.locator("#wwTpWorkspace > section.ww-tp-table")).toHaveCount(2);
    }
    await expect(tableRow(page, "V1", 0)).toHaveAttribute("aria-pressed", "true");
    await expect(tableRow(page, "V2", 1)).toHaveAttribute("aria-pressed", "true");
    await expect(page.locator("#pageTable")).not.toHaveClass(/shell-sidebar-open/);
    await page.setViewportSize({ width: 800, height: 900 });                                  // in the drawer layout a selection still works
    await page.locator("#shellSidebarToggleBtn").click();
    await expectDrawerOpen(page);
    await tableRow(page, "V1", 0).click();
    expect((await tables(page)).map((t) => t.names)).toEqual([["V2"]]);                       // the first recording's only channel is off: its table is gone
  });

  test("the Sources button belongs to the page being shown: drawers on Waveform and Event Reconstruction never touch the Table selection", async ({ page }) => {
    await open(page, [A, B], { width: 800, height: 800 });
    await gotoTable(page);
    await page.locator("#shellSidebarToggleBtn").click();
    await expectDrawerOpen(page);
    await page.locator("#wwTpSidebar [data-hcg-expand='all']").click();
    await tableRow(page, "V1", 0).click();
    await page.locator("#wwTpSidebarBackdrop").click({ position: { x: 600, y: 300 } });
    await expectDrawerClosed(page);
    const kept = JSON.stringify(await model(page));

    await gotoWaveform(page);
    await page.locator("#shellSidebarToggleBtn").click();
    await expect(page.locator("#workspaceRow")).toHaveClass(/shell-sidebar-open/);
    await expect(page.locator("#pageTable")).not.toHaveClass(/shell-sidebar-open/);
    await waveformRow(page, "I1", 0).click();                                                  // a Waveform selection, made through its own drawer
    await expect(waveformRow(page, "I1", 0)).toHaveAttribute("aria-pressed", "true");
    await page.locator("#shellSidebarToggleBtn").click();

    await page.evaluate(() => shellSetCurrentPage("event-reconstruction"));
    await page.locator("#shellSidebarToggleBtn").click();
    await expect(page.locator("#pageEventReconstruction")).toHaveClass(/shell-sidebar-open/);
    await expect(page.locator("#pageTable")).not.toHaveClass(/shell-sidebar-open/);
    expect(JSON.stringify(await model(page))).toBe(kept);

    await gotoTable(page);
    await expectDrawerClosed(page);
    expect(JSON.stringify(await model(page))).toBe(kept);
    await expect(page.locator("#wwTpWorkspace > section.ww-tp-table")).toHaveCount(1);
    await expect(page.locator("#wwTpChannelGroups tr[aria-pressed='true']")).toHaveCount(1);
  });
});

// ---------------------------------------------------------------------------------------------------------------------------
test.describe("assets", () => {
  test("table-selection.js and table-workspace.js load with 200 after table-sidebar.js, with no console error", async ({ page }) => {
    const errors = [];
    const responses = {};
    page.on("console", (message) => { if (message.type() === "error") errors.push(message.text()); });
    page.on("response", (response) => { const url = response.url(); if (/table-(page|sidebar|selection|workspace)\.js$/.test(url)) responses[path.basename(url)] = response.status(); });
    await page.setViewportSize(WIDE);
    await routeConfigWithTablePage(page);
    await page.goto("/index.html");
    expect(responses).toEqual({ "table-page.js": 200, "table-sidebar.js": 200, "table-selection.js": 200, "table-workspace.js": 200 });
    const order = await page.evaluate(() => Array.from(document.scripts).map((s) => s.src).filter((s) => /table-(page|sidebar|selection|workspace)\.js$/.test(s)).map((s) => s.split("/").pop()));
    expect(order).toEqual(["table-page.js", "table-sidebar.js", "table-selection.js", "table-workspace.js"]);
    expect(await page.evaluate(() => [typeof wwTpSel, typeof wwTpWsRender, wwTsb.adapter === WW_TPSEL_ADAPTER])).toEqual(["object", "function", true]);
    expect(errors).toEqual([]);
  });
});

// ---------------------------------------------------------------------------------------------------------------------------
// Owner-UAT evidence of the real application. Written only when TABLE_S2B_EVIDENCE_DIR is set.
test.describe("evidence", () => {
  test.skip(!EVIDENCE_DIR, "set TABLE_S2B_EVIDENCE_DIR to write the S2b evidence screenshots");

  test("empty selection, activation and deactivation, Table / Waveform independence", async ({ page }) => {
    await openTable(page, [A, B, C]);
    await shot(page, page.locator("#pageTable"), "00-empty-selection.png");
    await tableRow(page, "V1", 0).click();
    await tableRow(page, "I1", 0).click();
    await shot(page, page.locator("#pageTable"), "04-activated-two-channels.png");
    await tableRow(page, "I1", 0).click();
    await shot(page, page.locator("#pageTable"), "05-one-channel-after-deactivation.png");
    await tableRow(page, "V2", 1).click();
    await gotoWaveform(page);
    await page.locator("#channelsPanel [data-hcg-expand='all']").click();
    await waveformRow(page, "V2", 0).click();
    await expect.poll(() => page.evaluate(() => ww.displayed.size)).toBe(1);
    await page.waitForTimeout(600);
    await shot(page, page.locator("#workspaceRow"), "07-waveform-own-selection.png");
    await gotoTable(page);
    await shot(page, page.locator("#pageTable"), "08-table-selection-unchanged-by-waveform.png");
  });
});

// The Table page release gate in DEV and in every other configuration (Table Page Redesign S9-2, DEC-221 Amendment 36; the legacy Table was retired by LTR-2, Amendment 45).
//
// The one gate `featureFlags.tablePageDefault` is emitted by the container entrypoint for ENVIRONMENT=development only (pinned by
// backend/tests/test_frontend_table_page_default_s9.py); here the page is driven with config.js routed to each configuration. A closed gate has NO Table entry and
// never restores a legacy page. It is a frontend exposure control, not an API boundary. FIXTURES are synthetic (DEC-222).
const { test, expect } = require("./support/test");
const { BACKEND_PORT } = require("./support/relay_import_helpers");
const { syntheticComtrade } = require("./support/synthetic_comtrade");

const CHANNELS = [
  { name: "V1", unit: "kV", phase: "A", amplitude: 100, frequencyHz: 50 },
  { name: "I1", unit: "A", phase: "A", amplitude: 50, frequencyHz: 50 },
];

async function routeConfigWith(page, featureFlags, environment = "development") {
  const flags = featureFlags ? `featureFlags: ${JSON.stringify(featureFlags)},` : "";
  await page.route("**/config.js", (route) =>
    route.fulfill({
      contentType: "application/javascript",
      body: `window.POWERWAVE_CONFIG = { apiBaseUrl: "http://127.0.0.1:${BACKEND_PORT}", environment: "${environment}", buildVersion: "local", ${flags} };`,
    }),
  );
}

async function upload(page, file = "only") {
  const { cfg, dat } = syntheticComtrade({
    station: "STN_A", date: "06/03/2026", startClock: "10:05:00.500000", triggerClock: "10:05:00.500000", rateHz: 1000, durationS: 0.2,
    channels: CHANNELS, digital: [{ name: "DIG00", toggleAtS: 0.05 }],
  });
  const before = await page.locator("#wwRdRecordingList .ww-rd-recording-item").count();
  await page.locator("#wwRdUploadBtn").first().click();
  await page.locator("#uploadModalFile_0").setInputFiles({ name: `${file}.cfg`, mimeType: "application/octet-stream", buffer: cfg });
  await page.locator("#uploadModalFile_1").setInputFiles({ name: `${file}.dat`, mimeType: "application/octet-stream", buffer: dat });
  await page.locator("#uploadModalSubmitBtn").click();
  await page.locator("#uploadModalOverlay").waitFor({ state: "hidden" });
  await expect(page.locator("#wwRdRecordingList .ww-rd-recording-item")).toHaveCount(before + 1);
}

async function open(page, featureFlags, query = "", environment = "development") {
  await routeConfigWith(page, featureFlags, environment);
  await page.goto(`/index.html${query}`);
  await page.waitForFunction(() => typeof wwTpPageExposed === "function");
}

const navLabels = (page) => page.locator(".shell-nav-item .shell-nav-label").allTextContents();
const tableEntries = async (page) =>
  page.evaluate(() => [...document.querySelectorAll(".shell-nav-item")].filter((b) => /^Table/.test(b.textContent.trim()))
    .map((b) => ({ id: b.id, label: b.textContent.trim(), title: b.title })));
const current = (page, id) => page.locator(`#${id}`).getAttribute("aria-current");

test.describe("DEV: the gate is open", () => {
  test("the one entry is 'Table' (the redesigned page); nothing says preview or legacy", async ({ page }) => {
    await open(page, { tablePageDefault: true });
    expect(await tableEntries(page)).toEqual([{ id: "mainNavTablePageBtn", label: "Table", title: "Table" }]);
    expect((await navLabels(page)).join("|")).not.toMatch(/preview|legacy/i);
  });

  test("the Table entry opens the standalone page; the Waveform page is not shown; the entry is marked current", async ({ page }) => {
    await open(page, { tablePageDefault: true });
    await page.getByRole("button", { name: "Table", exact: true }).click();
    await expect(page.locator("#pageTable")).toBeVisible();
    await expect(page.locator("#workspaceRow")).toBeHidden();
    expect(await current(page, "mainNavTablePageBtn")).toBe("page");
  });

  test("navigation and state restoration: the page keeps its recording across other pages (hide, don't destroy)", async ({ page }) => {
    await open(page, { tablePageDefault: true });
    await upload(page);
    await page.getByRole("button", { name: "Table", exact: true }).click();
    await page.locator("#wwTpSidebar [data-hcg-expand='all']").click();
    const rows = page.locator("#wwTpChannelGroups details.source-recording");
    await expect(rows).toHaveCount(1);
    await page.locator("#mainNavWaveformBtn").click();
    await expect(page.locator("#pageTable")).toBeHidden();
    await page.locator("#mainNavTablePageBtn").click();
    await expect(page.locator("#pageTable")).toBeVisible();
    await expect(rows).toHaveCount(1);
  });

  test("Split View is unaffected: it reads the authoritative Table retrieval (range, nearest, window); the legacy endpoint is not called", async ({ page }) => {
    await open(page, { tablePageDefault: true });
    await upload(page);
    await page.locator("#mainNavWaveformBtn").click();
    const rec = page.locator("#channelGroups details.source-recording").first();
    await rec.locator('tr.channel-row--toggle[data-channel-kind="analog"][data-channel-name="V1"]').click();
    const legacyCalls = [], retrieval = [];
    page.on("request", (request) => {
      if (/\/sources\/[^/]+\/table\?/.test(request.url())) legacyCalls.push(request.url());
      if (/\/sources\/[^/]+\/table-(range|nearest|window)$/.test(request.url())) retrieval.push(request.url().split("/").pop());
    });
    await page.locator("#wwCursorModeBtn").click();
    await page.locator("#wwSplitViewBtn").click();
    const section = page.locator("#wwSplitTablePane .ww-split-event-section").first();
    await expect(section.locator("tbody tr.ww-split-row-clickable").first()).toBeVisible();
    expect(legacyCalls).toEqual([]);
    expect(retrieval).toContain("table-range");
    expect(retrieval).toContain("table-window");
    await page.locator("#wwSplitViewBtn").click();                                   // back to Waveform; the entry is intact
    expect((await tableEntries(page)).map((e) => e.label)).toEqual(["Table"]);
  });

  test("the retired preview parameter changes nothing when the gate is open (one entry, no duplicate)", async ({ page }) => {
    await open(page, { tablePageDefault: true }, "?tablePage=1");
    expect((await tableEntries(page)).map((e) => e.label)).toEqual(["Table"]);
    await expect(page.locator("#mainNavTablePageBtn")).toHaveCount(1);
  });
});

test.describe("every other configuration: the gate is closed and there is no Table entry", () => {
  test("no flags (PROD and any environment that does not carry the variable): no Table entry; the page cannot be entered", async ({ page }) => {
    await open(page, null, "", "production");
    expect(await tableEntries(page)).toEqual([]);
    await expect(page.locator("#mainNavTablePageBtn")).toHaveCount(0);
    await page.evaluate(() => shellSetCurrentPage("table-page"));
    await expect(page.locator("#pageTable")).toBeHidden();
    expect(await page.evaluate(() => shell.currentPage)).not.toBe("table-page");
  });

  test("the gate cannot be opened from the address, in any environment", async ({ page }) => {
    await open(page, null, "?tablePageDefault=1&tablePageDefault=true&tablePage=1");
    expect(await tableEntries(page)).toEqual([]);
    await open(page, { rmsDisplay: true }, "?tablePageDefault=1", "production");
    expect(await tableEntries(page)).toEqual([]);
  });

  test("the retired flag `tablePage` alone opens nothing", async ({ page }) => {
    await open(page, { tablePage: true });
    expect(await tableEntries(page)).toEqual([]);
  });
});

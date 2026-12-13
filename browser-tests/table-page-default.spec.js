// Table Page Redesign S9-2 (DEC-221 Amendment 36): the redesigned Table as the main "Table" navigation entry on DEV, with the legacy Table as a visible
// fallback, and no change anywhere the flag is closed.
//
// The flag `featureFlags.tablePageDefault` is emitted by the container entrypoint for ENVIRONMENT=development only (pinned by
// backend/tests/test_frontend_table_page_default_s9.py); here the page is driven with config.js routed to each configuration. FIXTURES are synthetic (DEC-222).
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
  await expect(page.locator("#mainNavTableBtn")).toBeAttached();
}

const navLabels = (page) => page.locator(".shell-nav-item .shell-nav-label").allTextContents();
const tableEntries = async (page) =>
  page.evaluate(() => [...document.querySelectorAll(".shell-nav-item")].filter((b) => /^Table/.test(b.textContent.trim()))
    .map((b) => ({ id: b.id, label: b.textContent.trim(), title: b.title })));
const current = (page, id) => page.locator(`#${id}`).getAttribute("aria-current");

test.describe("DEV default: the main Table entry opens the redesigned Table", () => {
  test("the entries are 'Table' (redesigned) then 'Table (legacy)'; nothing says preview", async ({ page }) => {
    await open(page, { tablePageDefault: true });
    expect(await tableEntries(page)).toEqual([
      { id: "mainNavTablePageBtn", label: "Table", title: "Table" },
      { id: "mainNavTableBtn", label: "Table (legacy)", title: "Table (legacy)" },
    ]);
    expect((await navLabels(page)).join("|")).not.toMatch(/preview/i);
  });

  test("the main Table entry opens the standalone page; the Waveform page and legacy view are not shown; the entry is marked current", async ({ page }) => {
    await open(page, { tablePageDefault: true });
    await page.getByRole("button", { name: "Table", exact: true }).click();
    await expect(page.locator("#pageTable")).toBeVisible();
    await expect(page.locator("#workspaceRow")).toBeHidden();
    expect(await current(page, "mainNavTablePageBtn")).toBe("page");
    expect(await current(page, "mainNavTableBtn")).toBeNull();
  });

  test("the legacy fallback opens the legacy Table view and moves the current marker; both directions work repeatedly", async ({ page }) => {
    await open(page, { tablePageDefault: true });
    for (let i = 0; i < 2; i += 1) {
      await page.getByRole("button", { name: "Table (legacy)", exact: true }).click();
      await expect(page.locator("#pageTable")).toBeHidden();
      await expect(page.locator("#viewTable")).toBeVisible();
      expect(await current(page, "mainNavTableBtn")).toBe("page");
      expect(await current(page, "mainNavTablePageBtn")).toBeNull();
      await page.getByRole("button", { name: "Table", exact: true }).click();
      await expect(page.locator("#pageTable")).toBeVisible();
      await expect(page.locator("#viewTable")).toBeHidden();
    }
  });

  test("navigation and state restoration: the redesigned page keeps its recording across other pages, and the legacy view still lists it", async ({ page }) => {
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
    await expect(rows).toHaveCount(1);                                               // hide, don't destroy
    await page.locator("#mainNavTableBtn").click();
    await expect(page.locator("#viewTable")).toBeVisible();
    await expect(page.locator("#wwTableSourceSelect, #viewTable select").first()).toBeAttached();
  });

  test("Split View is unaffected; since LTR-1 it reads the authoritative Table retrieval (range, nearest, window), not the legacy endpoint", async ({ page }) => {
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
    expect(legacyCalls, "LTR-1: Split View no longer calls GET .../table").toEqual([]);
    expect(retrieval).toContain("table-range");
    expect(retrieval).toContain("table-window");
    await page.locator("#wwSplitViewBtn").click();                                   // back to Waveform; the entries are intact
    expect((await tableEntries(page)).map((e) => e.label)).toEqual(["Table", "Table (legacy)"]);
  });

  test("the explicit preview gate keeps working next to it: ?tablePage=1 changes nothing when the default is on (one entry, no duplicate)", async ({ page }) => {
    await open(page, { tablePageDefault: true }, "?tablePage=1");
    expect((await tableEntries(page)).map((e) => e.label)).toEqual(["Table", "Table (legacy)"]);
    await expect(page.locator("#mainNavTablePageBtn")).toHaveCount(1);
  });

  test("the default flag cannot be turned on from the address", async ({ page }) => {
    await open(page, null, "?tablePageDefault=1&tablePageDefault=true");
    expect(await tableEntries(page)).toEqual([{ id: "mainNavTableBtn", label: "Table", title: "Table" }]);
  });
});

test.describe("every other configuration is exactly what it was", () => {
  test("no flags (PROD and any environment that does not carry the variable): the single legacy 'Table' entry, no redesigned entry", async ({ page }) => {
    await open(page, null, "", "production");
    expect(await tableEntries(page)).toEqual([{ id: "mainNavTableBtn", label: "Table", title: "Table" }]);
    await expect(page.locator("#mainNavTablePageBtn")).toHaveCount(0);
    await page.locator("#mainNavTableBtn").click();
    await expect(page.locator("#viewTable")).toBeVisible();
    await expect(page.locator("#pageTable")).toBeHidden();
  });

  test("a production-looking configuration that lacks the flag is unaffected by any address parameter", async ({ page }) => {
    await open(page, { rmsDisplay: true }, "?tablePageDefault=1", "production");
    expect(await tableEntries(page)).toEqual([{ id: "mainNavTableBtn", label: "Table", title: "Table" }]);
  });

  test("the explicit preview flag alone keeps its S1 behaviour: 'Table' (legacy, unrenamed) then 'Table (preview)'", async ({ page }) => {
    await open(page, { tablePage: true });
    expect(await tableEntries(page)).toEqual([
      { id: "mainNavTableBtn", label: "Table", title: "Table" },
      { id: "mainNavTablePageBtn", label: "Table (preview)", title: "Table (preview)" },
    ]);
    await page.locator("#mainNavTablePageBtn").click();
    await expect(page.locator("#pageTable")).toBeVisible();
  });

  test("the address-only preview gate (?tablePage=1) keeps its S1 behaviour", async ({ page }) => {
    await open(page, null, "?tablePage=1");
    expect((await tableEntries(page)).map((e) => e.label)).toEqual(["Table", "Table (preview)"]);
  });
});

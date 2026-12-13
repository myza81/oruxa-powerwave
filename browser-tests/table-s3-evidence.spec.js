// Table Page Redesign, Slice S3 -- screenshots and readability measurements of the REAL application on the OWNER'S recordings, for the owner's
// first interactive UAT. Skipped unless both TABLE_S3_REFERENCE_DIR (a folder of real .cfg/.dat that also holds table_reference_recordings.json, see support/table_reference_recordings.js) and TABLE_S3_EVIDENCE_DIR are set, so CI and a normal run
// never write anything.
//
//   TABLE_S3_REFERENCE_DIR="<folder>" TABLE_S3_EVIDENCE_DIR="<out>" PW_PYTHON=<backend venv python> node_modules/.bin/playwright test table-s3-evidence.spec.js
//
// Each image is named for the UAT item it shows (S3 instruction, section 20). Items that need a case the owner's folder does not contain
// (different sampling rates, a recording that crosses midnight) use clearly labelled SYNTHETIC recordings and say so in their file name.
const fs = require("fs");
const path = require("path");
const { test, expect } = require("./support/test");
const { BACKEND_PORT } = require("./support/relay_import_helpers");
const { syntheticComtrade } = require("./support/synthetic_comtrade");
const { loadReferenceRecordings } = require("./support/table_reference_recordings");

const DIR = process.env.TABLE_S3_REFERENCE_DIR;
const OUT = process.env.TABLE_S3_EVIDENCE_DIR;
const REF = loadReferenceRecordings(DIR);
test.skip(!DIR || !OUT || !REF.ok, "TABLE_S3_REFERENCE_DIR and TABLE_S3_EVIDENCE_DIR are not both set, or the private recording configuration is unusable (" + REF.reason + ")");
test.setTimeout(600_000);

const STEMS = REF.stems;   // recordings A-G; the private configuration maps each letter to a file (support/table_reference_recordings.js)
const ROWS = REF.rows;

async function routeConfigWithTablePage(page) {
  await page.route("**/config.js", (route) =>
    route.fulfill({
      contentType: "application/javascript",
      body: `window.POWERWAVE_CONFIG = { apiBaseUrl: "http://127.0.0.1:${BACKEND_PORT}", environment: "development", buildVersion: "local", featureFlags: { tablePageDefault: true } };`,
    }),
  );
}
async function uploadReal(page, stem) {
  const before = await page.locator("#wwRdRecordingList .ww-rd-recording-item").count();
  await page.locator("#wwRdUploadBtn").first().click();
  await page.locator("#uploadModalFile_0").setInputFiles(path.join(DIR, stem + ".cfg"));
  await page.locator("#uploadModalFile_1").setInputFiles(path.join(DIR, stem + ".dat"));
  await page.locator("#uploadModalSubmitBtn").click();
  await page.locator("#uploadModalOverlay").waitFor({ state: "hidden", timeout: 180_000 });
  await expect(page.locator("#wwRdRecordingList .ww-rd-recording-item")).toHaveCount(before + 1, { timeout: 180_000 });
}
async function uploadSynthetic(page, { station, clock, rateHz, durationS, file }) {
  const { cfg, dat } = syntheticComtrade({
    station, date: "06/03/2026", startClock: clock, triggerClock: clock, rateHz, durationS,
    channels: [{ name: "V1", unit: "kV", phase: "A", amplitude: 100, frequencyHz: 50 }, { name: "I1", unit: "A", phase: "A", amplitude: 50, frequencyHz: 50 }],
    digital: [{ name: "DIG00", toggleAtS: 0.05 }],
  });
  const before = await page.locator("#wwRdRecordingList .ww-rd-recording-item").count();
  await page.locator("#wwRdUploadBtn").first().click();
  await page.locator("#uploadModalFile_0").setInputFiles({ name: `${file}.cfg`, mimeType: "application/octet-stream", buffer: cfg });
  await page.locator("#uploadModalFile_1").setInputFiles({ name: `${file}.dat`, mimeType: "application/octet-stream", buffer: dat });
  await page.locator("#uploadModalSubmitBtn").click();
  await page.locator("#uploadModalOverlay").waitFor({ state: "hidden" });
  await expect(page.locator("#wwRdRecordingList .ww-rd-recording-item")).toHaveCount(before + 1);
}
async function openApp(page, viewport = { width: 1440, height: 900 }) {
  await page.setViewportSize(viewport);
  await routeConfigWithTablePage(page);
  await page.goto("/index.html");
}
async function gotoTable(page) {
  await page.locator("#mainNavTablePageBtn").click();
  await expect(page.locator("#pageTable")).toBeVisible();
  await page.locator("#wwTpSidebar [data-hcg-expand='all']").click();
}
const rowCounts = (page) => page.evaluate(() => Array.from(document.querySelectorAll("#wwTpChannelGroups details.source-recording")).map((d) => ww.sourceChannelsData.get(d.dataset.sourceId).source.sample_count));
const sidebarIndex = async (page, key) => (await rowCounts(page)).indexOf(ROWS[key]);
const analogNames = (page, index) => page.evaluate((i) => Array.from(document.querySelectorAll("#wwTpChannelGroups details.source-recording")[i].querySelectorAll('tr.channel-row--toggle[data-channel-kind="analog"]')).map((r) => r.dataset.channelName), index);
async function activate(page, index, names, kind = "analog") {
  await page.evaluate(({ index, names, kind }) => {
    const source = document.querySelectorAll("#wwTpChannelGroups details.source-recording")[index].dataset.sourceId;
    WW_TPSEL_ADAPTER.setActive(names.map((name) => ({ kind, sourceId: source, channelName: name, active: true })));
  }, { index, names, kind });
}
const settled = (page) => page.waitForFunction(() => {
  const sections = document.querySelectorAll("#wwTpWorkspace > section.ww-tp-table");
  return sections.length > 0 && Array.from(sections).every((s) => s.dataset.state === "ready") && wwTpDataStats().inFlight === 0;
}, null, { timeout: 120_000 });
async function shot(locator, name) {
  fs.mkdirSync(OUT, { recursive: true });
  await locator.screenshot({ path: path.join(OUT, name) });
}
const page_ = (page) => page.locator("#pageTable");

test("UAT items 1-9 and 12-13 on the owner's recordings", async ({ page }) => {
  await openApp(page);
  for (const key of ["A", "B", "C", "E", "F", "G"]) await uploadReal(page, STEMS[key]);
  await gotoTable(page);
  await shot(page_(page), "01-empty-table-workspace.png");

  // 2. one recording, active analog channels (Recording E, 32,693 rows)
  const recE = await sidebarIndex(page, "E");
  const recENames = await analogNames(page, recE);
  await activate(page, recE, recENames.slice(0, 6));
  await settled(page);
  await shot(page_(page), "02-single-recording-analog-E.png");

  // 3. analog and digital together
  const digital = await page.evaluate((i) => Array.from(document.querySelectorAll("#wwTpChannelGroups details.source-recording")[i].querySelectorAll('tr.channel-row--toggle[data-channel-kind="digital"]')).map((r) => r.dataset.channelName), recE);
  await activate(page, recE, digital.slice(0, 3), "digital");
  await settled(page);
  await shot(page_(page), "03-analog-and-digital-E.png");

  // 8. activation and deactivation: hide two channels, then show one again
  const before = await page.locator("#wwTpWorkspace section.ww-tp-table th[data-column-key]").count();
  await page.evaluate((i) => { document.querySelectorAll("#wwTpChannelGroups details.source-recording")[i].querySelector('tr.channel-row--toggle[data-channel-kind="analog"]').click(); }, recE);
  await settled(page);
  expect(await page.locator("#wwTpWorkspace section.ww-tp-table th[data-column-key]").count()).toBe(before - 1);
  await shot(page_(page), "08-after-deactivating-one-channel-E.png");

  // 9. long recording navigation (Recording G, 151,713 rows): top, middle, final rows
  const recG = await sidebarIndex(page, "G");
  const recGNames = await analogNames(page, recG);
  await activate(page, recG, recGNames.slice(0, 5));
  await settled(page);
  const recGSection = page.locator("#wwTpWorkspace > section.ww-tp-table").filter({ has: page.locator(`[data-source-id="${await page.evaluate((i) => document.querySelectorAll("#wwTpChannelGroups details.source-recording")[i].dataset.sourceId, recG)}"]`) });
  await recGSection.locator(".ww-tp-table-scroll").evaluate((el) => { el.scrollTop = (el.scrollHeight - el.clientHeight) * 0.5; });
  await settled(page);
  await shot(page_(page), "09a-long-recording-middle-G.png");
  await recGSection.locator(".ww-tp-table-scroll").evaluate((el) => { el.scrollTop = el.scrollHeight; });
  await settled(page);
  await shot(page_(page), "09b-long-recording-final-row-G.png");
  const lastRow = await recGSection.locator("tbody tr.ww-tp-row").last().getAttribute("data-row");
  expect(lastRow).toBe(String(ROWS.G - 1));

  // 4-6. two stacked tables, and three or more with outer scrolling, with real internal scrolling
  for (const key of ["A", "B"]) {
    const index = await sidebarIndex(page, key);
    await activate(page, index, (await analogNames(page, index)).slice(0, 4));
  }
  await settled(page);
  await shot(page_(page), "04-four-tables-outer-scroll.png");
  await page.locator("#wwTpWorkspace").evaluate((el) => { el.scrollTop = el.scrollHeight; });
  await shot(page_(page), "05-outer-scroll-to-last-table.png");
  await page.locator("#wwTpWorkspace > section.ww-tp-table").first().locator(".ww-tp-table-scroll").evaluate((el) => { el.scrollTop = 5000; });
  await page.locator("#wwTpWorkspace").evaluate((el) => { el.scrollTop = 0; });
  await settled(page);
  await shot(page_(page), "06-independent-internal-scrolling.png");

  // 14 (7 in the instruction): frozen Timestamp column and sticky header on a wide table (Recording F, many channels), scrolled both ways
  await page.evaluate(() => { for (const row of Array.from(document.querySelectorAll("#wwTpChannelGroups tr.channel-row--toggle[aria-pressed='true']"))) row.click(); });
  const recF = await sidebarIndex(page, "F");
  await activate(page, recF, (await analogNames(page, recF)).slice(0, 30));
  await settled(page);
  await page.locator("#wwTpWorkspace .ww-tp-table-scroll").evaluate((el) => { el.scrollTop = 40000; el.scrollLeft = 900; });
  await settled(page);
  await shot(page_(page), "07-frozen-timestamp-and-sticky-header-F.png");

  // 12. responsive drawer
  await page.setViewportSize({ width: 640, height: 900 });
  await shot(page_(page), "12a-responsive-640px-drawer-closed.png");
  await page.locator("#shellSidebarToggleBtn").click();
  await expect(page.locator("#pageTable")).toHaveClass(/shell-sidebar-open/);
  await page.waitForTimeout(300);
  await shot(page_(page), "12b-responsive-640px-sources-drawer-open.png");
  await page.locator("#wwTpSidebarBackdrop").click({ position: { x: 400, y: 300 } });
  await page.setViewportSize({ width: 1440, height: 900 });

  // 13. Waveform / Table selection independence
  await page.locator("#mainNavWaveformBtn").click();
  await expect(page.locator("#workspaceRow")).toBeVisible();
  await shot(page.locator("#workspaceRow"), "13a-waveform-page-has-its-own-empty-selection.png");
  await page.locator("#mainNavTablePageBtn").click();
  await settled(page);
  await shot(page_(page), "13b-table-selection-unchanged.png");
});

test("UAT item 13 (numerical readability) -- what the owner's stored values look like under the shortest round-trip policy", async ({ page }) => {
  await openApp(page);
  for (const key of ["A", "E", "F", "G"]) await uploadReal(page, STEMS[key]);
  await gotoTable(page);
  const lines = [];
  const summary = [];
  for (const key of ["A", "E", "F", "G"]) {
    const index = await sidebarIndex(page, key);
    const names = await analogNames(page, index);
    const report = await page.evaluate(async ({ index, names }) => {
      const source = document.querySelectorAll("#wwTpChannelGroups details.source-recording")[index].dataset.sourceId;
      const ws = currentWorkspaceId();
      const url = apiBaseUrl() + "/api/v1/workspaces/" + encodeURIComponent(ws) + "/sources/" + encodeURIComponent(source) + "/table-window";
      const digits = [];
      const examples = [];
      let cells = 0, artefacts = 0, exact = 0;
      for (let i = 0; i < names.length; i += 64) {
        const batch = names.slice(i, i + 64);
        const body = { channels: batch.map((name) => ({ kind: "analog", name })), offset: 0, limit: 500, include_timestamps: false };
        const data = await (await fetch(url, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) })).json();
        for (const column of data.columns) {
          for (const value of column.values) {
            if (value === null) continue;
            const text = wwTpFmtValue(value, null).text;
            const significant = text.replace(/^-/, "").replace(/e[+-]?\d+$/i, "").replace(".", "").replace(/^0+/, "").length || 1;
            digits.push(significant);
            cells += 1;
            if (significant >= 15) artefacts += 1;
            if (Number(text) === value) exact += 1;
            if (examples.length < 24 && /\d{12,}/.test(text)) examples.push(column.name + ": " + text);
          }
        }
      }
      digits.sort((a, b) => a - b);
      const at = (q) => digits[Math.min(digits.length - 1, Math.round(q * (digits.length - 1)))];
      return { cells, median: at(0.5), p95: at(0.95), max: digits[digits.length - 1], share15: +(100 * artefacts / cells).toFixed(1), roundTripExact: exact === cells, examples };
    }, { index, names });
    summary.push({ recording: key, rows: ROWS[key], analogChannels: names.length, ...report });
    lines.push(`${key} (first 500 rows of every analog channel): ${report.cells.toLocaleString()} cells; significant digits shown: median ${report.median}, 95th percentile ${report.p95}, maximum ${report.max}; ` +
      `${report.share15} % of cells need 15 or more; every shown text parses back to its stored double: ${report.roundTripExact}`);
    for (const example of report.examples.slice(0, 8)) lines.push("    " + example);
  }
  fs.mkdirSync(OUT, { recursive: true });
  fs.writeFileSync(path.join(OUT, "numerical_readability_owner_recordings.txt"),
    "Numerical readability of the Table's shortest round-trip display (O-4), measured with the page's own formatter on the owner's recordings.\n" +
    "Display precision is not instrument accuracy. The owner judges acceptability in UAT; nothing was rounded to make the figures look cleaner.\n\n" + lines.join("\n") + "\n\n" + JSON.stringify(summary, null, 2) + "\n");

  // and the same values on screen, in a table the owner can look at
  const recE = await sidebarIndex(page, "E");
  await activate(page, recE, (await analogNames(page, recE)).slice(0, 8));
  await settled(page);
  await shot(page.locator("#wwTpWorkspace"), "10-numerical-display-owner-recording-E.png");
  const recF = await sidebarIndex(page, "F");
  await activate(page, recF, (await analogNames(page, recF)).slice(0, 8));
  await settled(page);
  await shot(page.locator("#wwTpWorkspace"), "10b-numerical-display-owner-recordings-E-and-F.png");
});

test("UAT items 11-12 -- timestamp presentation: owner recording at 5 kHz, plus SYNTHETIC recordings at other rates and across midnight", async ({ page }) => {
  await openApp(page);
  await uploadReal(page, STEMS.A);
  await uploadSynthetic(page, { station: "SYNTH_50HZ", clock: "01:00:00.000000", rateHz: 50, durationS: 4, file: "synthetic_50hz" });
  await uploadSynthetic(page, { station: "SYNTH_1KHZ", clock: "23:59:59.500000", rateHz: 1000, durationS: 2, file: "synthetic_1khz_across_midnight" });
  await uploadSynthetic(page, { station: "SYNTH_9600HZ", clock: "10:05:00.123456", rateHz: 9600, durationS: 1, file: "synthetic_9600hz" });
  await gotoTable(page);
  const counts = await rowCounts(page);
  for (let index = 0; index < counts.length; index += 1) {
    const names = await analogNames(page, index);
    await activate(page, index, names.slice(0, 2));
  }
  await settled(page);
  await shot(page_(page), "11-timestamps-owner-5khz-and-synthetic-50hz-1khz-midnight-9600hz.png");
  const text = await page.evaluate(() => Array.from(document.querySelectorAll("#wwTpWorkspace > section.ww-tp-table")).map((s) => ({
    title: s.querySelector(".ww-tp-table-title").textContent,
    header: s.querySelector('th[data-column="timestamp"]').innerText.replace(/\n/g, " | "),
    rows: Array.from(s.querySelectorAll("tbody tr.ww-tp-row")).slice(0, 4).map((tr) => tr.children[0].textContent),
  })));
  fs.writeFileSync(path.join(OUT, "timestamp_presentation_samples.txt"), JSON.stringify(text, null, 2) + "\n");
});

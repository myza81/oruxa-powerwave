// D3-S3 Hardening, finding B (independent review): the Absolute/Elapsed control must consider every DISPLAYED channel, analog AND digital. Real backend,
// ingestion gate OPEN (playwright.d3s3.config.js). FIXTURES are synthetic (DEC-222).
//   * a seconds digital channel keeps the choice for an index analog channel that is shown beside it, and the control follows it being shown and hidden;
//   * an index-based digital channel alone leaves no choice, whether or not analog channels were ever shown or were hidden again;
//   * physical-time and mixed workspaces behave exactly as before.
// No import path produces a digital index channel yet (a CSV or Excel workbook has analog columns only), so the index-digital case places one in the display
// state directly, then uses the application's own show/hide functions and sidebar for everything that follows.
const { test, expect } = require("./support/test");
const { syntheticComtrade } = require("./support/synthetic_comtrade");
const { BACKEND_PORT } = require("./support/relay_import_helpers");
const { indexedCsv, createIndexRecording } = require("./support/d3s3_index_csv");

test.skip(process.env.D3S3_GATE_OPEN !== "1", "needs the ingestion gate open (playwright.d3s3.config.js)");

test.beforeEach(async ({ page }) => {
  await page.route("**/config.js", (route) => route.fulfill({
    contentType: "application/javascript",
    body: `window.POWERWAVE_CONFIG = { apiBaseUrl: "http://127.0.0.1:${BACKEND_PORT}", environment: "development", buildVersion: "local", featureFlags: { rmsDisplay: true } };`,
  }));
});

const waitPanels = (page, count) => expect.poll(() => page.evaluate(() => ww.panels.filter((p) => p.plotlyReady).length)).toBe(count);

async function openSource(page, sourceId) {
  await page.locator("#mainNavWaveformBtn").click();
  const details = page.locator(`#channelGroups details.source-recording[data-source-id="${sourceId}"]`);
  if (!(await details.evaluate((el) => el.open))) await details.locator(":scope > summary").click();
  return details;
}

async function toggleAnalog(page, sourceId, channel) {
  await openSource(page, sourceId);
  await page.locator(`tr.channel-row--toggle[data-source-id="${sourceId}"][data-channel-name="${channel}"]`).click();
}

async function toggleDigital(page, sourceId, channel) {
  const details = await openSource(page, sourceId);
  const group = details.locator('details[data-group="digital"]').first();
  if (!(await group.evaluate((el) => el.open))) await group.locator(":scope > summary").click();
  await page.locator(`tr.channel-row--toggle[data-source-id="${sourceId}"][data-channel-kind="digital"][data-channel-name="${channel}"]`).click();
}

async function uploadSeconds(page) {
  const workspace = await page.evaluate(() => currentWorkspaceId());
  const { cfg, dat } = syntheticComtrade({
    station: "STN_TMH", date: "06/03/2026", startClock: "10:05:00.000000", triggerClock: "10:05:00.000000", rateHz: 1000, durationS: 1,
    channels: [{ name: "VA", unit: "V", phase: "A", amplitude: 100, frequencyHz: 50 }], digital: [{ name: "D1", toggleAtS: 0.5 }],
  });
  const upload = await page.request.post(`http://127.0.0.1:${BACKEND_PORT}/api/v1/workspaces/${workspace}/sources`, {
    multipart: { cfg_file: { name: "tmh.cfg", mimeType: "application/octet-stream", buffer: cfg }, dat_file: { name: "tmh.dat", mimeType: "application/octet-stream", buffer: dat } },
  });
  expect(upload.ok()).toBeTruthy();
  return (await upload.json()).source_id;
}

const buttons = (page) => page.evaluate(() => ["timeModeElapsedBtn", "timeModeAbsoluteBtn"].map((id) => {
  const el = document.getElementById(id);
  return { id, disabled: el.disabled, pressed: el.getAttribute("aria-pressed"), title: el.title };
}));

// An emptied workspace is not idle: no index channel is displayed, so the control keeps what it always did (no "Needs a time scale"; Elapsed available).
async function expectNothingDisplayedIsNotIdle(page) {
  expect(await page.evaluate(() => wwTimeModeToggleIsIdle())).toBe(false);
  const state = await buttons(page);
  expect(state.map((b) => b.title)).toEqual(["Elapsed Time", "Absolute Time"]);
  expect(state[0].disabled).toBe(false);
}

const IDLE = [
  { id: "timeModeElapsedBtn", disabled: true, pressed: "false", title: "Needs a time scale" },
  { id: "timeModeAbsoluteBtn", disabled: true, pressed: "false", title: "Needs a time scale" },
];

async function setUp(page) {
  await page.setViewportSize({ width: 1600, height: 1000 });
  await page.goto("/index.html");
  const secondsId = await uploadSeconds(page);
  const { sourceId: indexId } = await createIndexRecording(page, { csv: indexedCsv().csv });
  await page.reload();
  await expect(page.locator("#wwRdRecordingList .ww-rd-recording-item")).toHaveCount(2, { timeout: 8000 });
  return { secondsId, indexId };
}

test("a seconds digital channel beside an index analog channel keeps the choice, and the control follows it being shown and hidden", async ({ page }) => {
  const { secondsId, indexId } = await setUp(page);

  await toggleAnalog(page, indexId, "IA");
  await waitPanels(page, 1);
  expect(await buttons(page)).toEqual(IDLE);                                              // an index analog channel alone: no choice

  await toggleDigital(page, secondsId, "D1");                                             // a physical-time channel joins: the choice is back
  await expect.poll(() => page.evaluate(() => ww.digitalDisplayed.size)).toBe(1);
  const mixed = await buttons(page);
  expect(mixed.map((b) => [b.id, b.disabled, b.title])).toEqual([
    ["timeModeElapsedBtn", false, "Elapsed Time"],
    ["timeModeAbsoluteBtn", true, "Absolute Time"],        // the digital channel does not widen the modes (unchanged: wwAvailableTimeModes reads the analog channels)
  ]);
  expect(mixed.filter((b) => b.pressed === "true").map((b) => b.id)).toEqual(["timeModeElapsedBtn"]);

  await toggleAnalog(page, indexId, "IA");                                                // hide the analog channel, keep the seconds digital one
  await expect.poll(() => page.evaluate(() => ww.displayed.size)).toBe(0);
  expect((await buttons(page)).map((b) => [b.id, b.disabled, b.title])).toEqual([
    ["timeModeElapsedBtn", false, "Elapsed Time"], ["timeModeAbsoluteBtn", true, "Absolute Time"],
  ]);

  await toggleAnalog(page, indexId, "IA");                                                // back, then hide the digital one: idle again
  await waitPanels(page, 1);
  await toggleDigital(page, secondsId, "D1");
  await expect.poll(() => page.evaluate(() => ww.digitalDisplayed.size)).toBe(0);
  expect(await buttons(page)).toEqual(IDLE);

  await toggleAnalog(page, indexId, "IA");                                                // nothing displayed: the empty state again
  await expect.poll(() => page.evaluate(() => ww.displayed.size)).toBe(0);
  await expectNothingDisplayedIsNotIdle(page);
});

test("an index-based digital channel leaves no choice, with or without analog channels, and physical-time workspaces are unchanged", async ({ page }) => {
  const { secondsId, indexId } = await setUp(page);

  await toggleAnalog(page, indexId, "IA");
  await waitPanels(page, 1);
  // an index digital channel joins the display state (see the header: no import path yet produces one)
  const key = await page.evaluate((sid) => {
    const key = wwChannelKey(sid, "DX");
    ww.digitalDisplayed.set(key, {
      sourceId: sid, sourceName: "index", channelName: "DX", channelIndex: 0, classification: "other", normalState: 0, initialState: 0, transitions: [],
      startTime: 5000, endTime: 5300, recordingStartMs: null, timingReference: "sample_index",
    });
    wwPaintTimeModeIdle();
    return key;
  }, indexId);
  expect(await buttons(page)).toEqual(IDLE);

  await toggleAnalog(page, indexId, "IA");                                                // hide every analog channel; the index digital channel remains
  await expect.poll(() => page.evaluate(() => ww.displayed.size)).toBe(0);
  expect(await page.evaluate(() => ww.digitalDisplayed.size)).toBe(1);
  expect(await buttons(page)).toEqual(IDLE);                                              // the defect: only the analog channels were consulted, so this read "not idle"

  await toggleAnalog(page, secondsId, "VA");                                              // a physical-time analog channel joins: the choice returns
  await waitPanels(page, 1);
  const physical = await buttons(page);
  expect(physical.map((b) => [b.disabled, b.title])).toEqual([[false, "Elapsed Time"], [false, "Absolute Time"]]);
  expect(physical.filter((b) => b.pressed === "true")).toHaveLength(1);

  await toggleAnalog(page, secondsId, "VA");                                              // and leaves: idle again
  await expect.poll(() => page.evaluate(() => ww.displayed.size)).toBe(0);
  expect(await buttons(page)).toEqual(IDLE);

  await page.evaluate((k) => wwRemoveDigitalChannelByKey(k), key);                        // the application's own hide path: nothing displayed, the empty state
  await expect.poll(() => page.evaluate(() => ww.digitalDisplayed.size)).toBe(0);
  await expectNothingDisplayedIsNotIdle(page);
});

test("a physical-time workspace with digital channels is not idle, with or without its analog channels", async ({ page }) => {
  const { secondsId } = await setUp(page);
  await toggleAnalog(page, secondsId, "VA");
  await waitPanels(page, 1);
  const withAnalog = await buttons(page);
  expect(withAnalog.map((b) => [b.disabled, b.title])).toEqual([[false, "Elapsed Time"], [false, "Absolute Time"]]);
  await toggleDigital(page, secondsId, "D1");
  await expect.poll(() => page.evaluate(() => ww.digitalDisplayed.size)).toBe(1);
  expect(await buttons(page)).toEqual(withAnalog);                                        // a seconds digital channel changes nothing here
  await toggleAnalog(page, secondsId, "VA");                                              // analog hidden, digital kept
  await expect.poll(() => page.evaluate(() => ww.displayed.size)).toBe(0);
  expect((await buttons(page)).map((b) => b.title)).not.toContain("Needs a time scale");
  expect(await page.evaluate(() => wwTimeModeToggleIsIdle())).toBe(false);
});

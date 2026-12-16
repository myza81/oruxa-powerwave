// D3-S3 (ER-D3) closing verification -- real backend, ingestion gate OPEN (playwright.d3s3.config.js). FIXTURES are synthetic (DEC-222).
//   * the Absolute/Elapsed control: an index-only workspace has no choice, so both buttons are unavailable and neither looks pressed; a physical-time recording and a
//     mixed workspace keep the existing behaviour exactly;
//   * an Excel workbook with an index column reaches the Waveform through the supported preparation workflow, viewable, with only the time-dependent operations restricted;
//   * Detect Event (reached directly: its button is hidden by WW_DETECT_EVENT_UI_ENABLED) refuses an index recording in plain words and leaves the recording viewable.
const { test, expect } = require("./support/test");
const { syntheticComtrade } = require("./support/synthetic_comtrade");
const { BACKEND_PORT } = require("./support/relay_import_helpers");
const { indexedCsv, createIndexRecording, createIndexExcelRecording } = require("./support/d3s3_index_csv");

test.skip(process.env.D3S3_GATE_OPEN !== "1", "needs the ingestion gate open (playwright.d3s3.config.js)");

test.beforeEach(async ({ page }) => {
  await page.route("**/config.js", (route) => route.fulfill({
    contentType: "application/javascript",
    body: `window.POWERWAVE_CONFIG = { apiBaseUrl: "http://127.0.0.1:${BACKEND_PORT}", environment: "development", buildVersion: "local", featureFlags: { rmsDisplay: true } };`,
  }));
});

async function toggleChannel(page, sourceId, channel) {
  await page.locator("#mainNavWaveformBtn").click();
  const details = page.locator(`#channelGroups details.source-recording[data-source-id="${sourceId}"]`);
  if (!(await details.evaluate((el) => el.open))) await details.locator(":scope > summary").click();
  await page.locator(`tr.channel-row--toggle[data-source-id="${sourceId}"][data-channel-name="${channel}"]`).click();
}

const waitPanels = (page, count) => expect.poll(() => page.evaluate(() => ww.panels.filter((p) => p.plotlyReady).length)).toBe(count);

async function uploadSeconds(page) {
  const workspace = await page.evaluate(() => currentWorkspaceId());
  const { cfg, dat } = syntheticComtrade({
    station: "STN_TM", date: "06/03/2026", startClock: "10:05:00.000000", triggerClock: "10:05:00.000000", rateHz: 1000, durationS: 1,
    channels: [{ name: "VA", unit: "V", phase: "A", amplitude: 100, frequencyHz: 50 }],
  });
  const upload = await page.request.post(`http://127.0.0.1:${BACKEND_PORT}/api/v1/workspaces/${workspace}/sources`, {
    multipart: { cfg_file: { name: "tm.cfg", mimeType: "application/octet-stream", buffer: cfg }, dat_file: { name: "tm.dat", mimeType: "application/octet-stream", buffer: dat } },
  });
  expect(upload.ok()).toBeTruthy();
  return (await upload.json()).source_id;
}

const buttons = (page) => page.evaluate(() => ["timeModeElapsedBtn", "timeModeAbsoluteBtn"].map((id) => {
  const el = document.getElementById(id);
  return { id, disabled: el.disabled, pressed: el.getAttribute("aria-pressed"), title: el.title, label: el.getAttribute("aria-label"), hidden: el.hidden };
}));

test("the time-mode control is unavailable and unpressed on an index-only workspace, and unchanged on a physical-time or mixed one", async ({ page }) => {
  await page.setViewportSize({ width: 1600, height: 1000 });
  await page.goto("/index.html");
  const secondsId = await uploadSeconds(page);
  const { sourceId: indexId } = await createIndexRecording(page, { csv: indexedCsv().csv });
  await page.reload();
  await expect(page.locator("#wwRdRecordingList .ww-rd-recording-item")).toHaveCount(2, { timeout: 8000 });

  // physical-time recording alone: both modes offered, the existing titles, Absolute pressed by default
  await toggleChannel(page, secondsId, "VA");
  await waitPanels(page, 1);
  expect(await buttons(page)).toEqual([
    { id: "timeModeElapsedBtn", disabled: false, pressed: "false", title: "Elapsed Time", label: "Elapsed Time", hidden: false },
    { id: "timeModeAbsoluteBtn", disabled: false, pressed: "true", title: "Absolute Time", label: "Absolute Time", hidden: false },
  ]);

  // mixed workspace: the seconds channel keeps the whole choice
  await toggleChannel(page, indexId, "IA");
  await waitPanels(page, 2);
  expect(await buttons(page)).toEqual([
    { id: "timeModeElapsedBtn", disabled: false, pressed: "false", title: "Elapsed Time", label: "Elapsed Time", hidden: false },
    { id: "timeModeAbsoluteBtn", disabled: false, pressed: "true", title: "Absolute Time", label: "Absolute Time", hidden: false },
  ]);
  await page.locator("#timeModeElapsedBtn").click();
  expect((await buttons(page))[0].pressed).toBe("true");

  // index-only: take the seconds channel off the workspace
  await toggleChannel(page, secondsId, "VA");
  await waitPanels(page, 1);
  expect(await buttons(page)).toEqual([
    { id: "timeModeElapsedBtn", disabled: true, pressed: "false", title: "Needs a time scale", label: "Needs a time scale", hidden: false },
    { id: "timeModeAbsoluteBtn", disabled: true, pressed: "false", title: "Needs a time scale", label: "Needs a time scale", hidden: false },
  ]);
  await expect(page.locator("#timeModeElapsedBtn")).toBeDisabled();
  expect(await page.evaluate(() => wwAvailableTimeModes())).toEqual(["elapsed"]);       // unchanged: nothing for an index axis to choose

  // back to a physical-time recording: the choice (and the user's last mode) returns
  await toggleChannel(page, secondsId, "VA");
  await waitPanels(page, 2);
  await toggleChannel(page, indexId, "IA");
  await waitPanels(page, 1);
  const restored = await buttons(page);
  expect(restored.map((b) => [b.disabled, b.title])).toEqual([[false, "Elapsed Time"], [false, "Absolute Time"]]);
  expect(restored.filter((b) => b.pressed === "true")).toHaveLength(1);
});

test.describe("an Excel workbook with an index column", () => {
  let sourceId;
  test.beforeEach(async ({ page }) => {
    await page.setViewportSize({ width: 1500, height: 900 });
    await page.goto("/index.html");
    const rows = [];
    for (let n = 0; n < 60; n += 1) rows.push([200 + n + (n >= 40 ? 15 : 0), Math.round(1000 * 10 * Math.sin(n / 6)) / 1000]);       // 200..274, one gap of 15
    ({ sourceId } = await createIndexExcelRecording(page, { rows }));
    await page.reload();
    await expect(page.locator("#wwRdRecordingList .ww-rd-recording-item").first()).toBeVisible({ timeout: 8000 });
  });

  test("it is viewable on the index axis with its own unit; only RMS and t=0 are unavailable, each in plain words", async ({ page }) => {
    const channel = await page.evaluate((sid) => fetch(apiBaseUrl() + `/api/v1/workspaces/${currentWorkspaceId()}/sources/${sid}/channels`).then((r) => r.json()).then((p) => p.analog_channels[0].name), sourceId);
    await toggleChannel(page, sourceId, channel);
    await waitPanels(page, 1);
    const shown = await page.evaluate(([sid, name]) => {
      const entry = ww.displayed.get(wwChannelKey(sid, name)).channel;
      return { unit: entry.unit, first: entry.time[0], last: entry.time[entry.time.length - 1], count: entry.time.length, title: wwTimeAxisTitle(wwTimeGroupIdForDisplaySourceId(sid)) };
    }, [sourceId, channel]);
    expect(shown).toEqual({ unit: "A", first: 200, last: 274, count: 60, title: "Sample index" });
    await expect(page.locator("#viewWaveform")).toContainText("Sample index · 200–274 · 1 source");
    await expect(page.locator("#wwT0Btn")).toBeDisabled();
    await expect(page.locator("#wwT0Btn")).toHaveAttribute("title", /^Needs a time scale/);
    const rms = page.locator('[data-pane-repr="rms"]').first();
    await rms.click();
    await expect(rms).toHaveAttribute("title", "RMS needs a time scale");
    // the recording itself is untouched by the refused operation
    expect(await page.evaluate(([sid, name]) => ww.displayed.get(wwChannelKey(sid, name)).channel.time.length, [sourceId, channel])).toBe(60);
  });

  test("Detect Event refuses it in plain words and the recording stays viewable", async ({ page }) => {
    const channel = await page.evaluate((sid) => fetch(apiBaseUrl() + `/api/v1/workspaces/${currentWorkspaceId()}/sources/${sid}/channels`).then((r) => r.json()).then((p) => p.analog_channels[0].name), sourceId);
    await toggleChannel(page, sourceId, channel);
    await waitPanels(page, 1);
    await page.evaluate((sid) => wwOpenDetectEventModal(wwTimeGroupIdForDisplaySourceId(sid)), sourceId);
    await expect(page.locator("#wwDetectEventOverlay")).toBeVisible();
    await page.locator("#wwDetectEventAnalyseBtn").click();
    const error = page.locator("#wwDetectEventError");
    await expect(error).toBeVisible();
    await expect(error).toHaveText("Event detection needs a time scale, which this recording doesn't have.");
    await expect(page.locator("#wwDetectEventAcceptBtn")).toBeDisabled();
    await page.evaluate(() => wwCloseDetectEventModal());
    await waitPanels(page, 1);
  });
});

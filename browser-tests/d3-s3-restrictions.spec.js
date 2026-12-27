// D3-S3 (ER-D3) -- the other pages for a recording with no physical time scale, against the REAL backend with the ingestion gate OPEN (playwright.d3s3.config.js).
// Each page says in one plain line what it cannot do and why, never a technical code and never a misleading "could not reach the backend". Nothing is switched
// off merely because the recording is index based: what an operation needs decides (an analysis, compliance, RMS and ROCOF need a time scale; the Table is not
// available yet); the recording's own quantities stay viewable (see d3-s3-waveform.spec.js). FIXTURES are synthetic (DEC-222).
const { test, expect } = require("./support/test");
const { BACKEND_PORT } = require("./support/relay_import_helpers");
const { indexedCsv, createIndexRecording } = require("./support/d3s3_index_csv");
const { openOperation } = require("./support/calculated_channels_layer1");
const { choose, raw } = require("./support/calculated_channels_power_assignment");

test.skip(process.env.D3S3_GATE_OPEN !== "1", "needs the ingestion gate open (playwright.d3s3.config.js)");

async function openWithIndexRecording(page, { csv = indexedCsv().csv, columns } = {}) {
  await page.route("**/config.js", (route) => route.fulfill({
    contentType: "application/javascript",
    body: `window.POWERWAVE_CONFIG = { apiBaseUrl: "http://127.0.0.1:${BACKEND_PORT}", environment: "development", buildVersion: "local", featureFlags: { tablePageDefault: true, rmsDisplay: true } };`,
  }));
  await page.setViewportSize({ width: 1500, height: 900 });
  await page.goto("/index.html");
  const { sourceId } = await createIndexRecording(page, { csv, ...(columns ? { columns } : {}) });
  await page.reload();
  await expect(page.locator("#wwRdRecordingList .ww-rd-recording-item").first()).toBeVisible({ timeout: 8000 });
  return sourceId;
}

test("Analysis leaves the recording out and says so in one line", async ({ page }) => {
  await openWithIndexRecording(page);
  await page.locator("#mainNavAnalysisBtn").click();
  await expect(page.locator("#wwAnalysisIndexNote")).toBeVisible();
  await expect(page.locator("#wwAnalysisIndexNote")).toHaveText("Recordings without a time scale aren't included.");
  // no context is offered to any analyzer (a context made of recordings with no time scale is left out)
  expect(await page.evaluate(() => wwAnalysisContextState.contexts.length)).toBe(0);
  // (the Manual Phasor panel's "Could not reach the backend." with nothing selected is an existing quirk that also shows in an empty workspace)
});

test("Compliance leaves the recording's measurement groups out and says so in one line", async ({ page }) => {
  await openWithIndexRecording(page);
  await page.locator("#mainNavComplianceBtn").click();
  await expect(page.locator("#wwComplianceIndexNote")).toBeVisible();
  await expect(page.locator("#wwComplianceIndexNote")).toHaveText("Recordings without a time scale aren't included.");
  expect(await page.evaluate(() => wwComplianceState.groups.length)).toBe(0);
});

test("the Table says it is not available for this recording yet, with no retry", async ({ page }) => {
  await openWithIndexRecording(page);
  await page.locator("#mainNavTablePageBtn").click();
  await page.locator("#wwTpSidebar [data-hcg-expand='all']").click();
  await page.locator('#wwTpChannelGroups tr.channel-row--toggle[data-channel-name="IA"]').first().click();
  const status = page.locator(".ww-tp-table .ww-tp-status, #wwTpWorkspace [data-text]").first();
  await expect.poll(() => page.evaluate(() => Array.from(document.querySelectorAll("#wwTpWorkspace [data-text]")).map((el) => el.getAttribute("data-text")).join("|"))).toContain("Table isn't available for this recording yet.");
  await expect(page.locator("#wwTpWorkspace .ww-tp-retry")).toHaveCount(0);
  expect(await status.count()).toBeGreaterThan(0);
});

// Migrated from the retired legacy builder (2G integration): the same accepted behaviour -- RMS and ROCOF on a recording with no time scale say what is
// missing in the resolver's plain words and cannot be overridden -- now through the redesigned editor, whose blocker comes from the shared validation
// authority (check `timing_capability`), the same one Preview and Create run. The recording carries a Current channel (RMS) and a Frequency channel (the
// redesigned editor only offers ROCOF a channel it can assign).
for (const [operation, channel, message] of [
  ["rms", "IA", "RMS needs a time scale, which this recording doesn't have."],
  ["rocof", "F", "Rate of change of frequency needs a time scale, which this recording doesn't have."],
]) {
  test(`${operation.toUpperCase()} on a recording with no time scale says what is missing in plain words and cannot be overridden`, async ({ page }) => {
    const sourceId = await openWithIndexRecording(page, {
      csv: indexedCsv({ header: "Index,IA,F" }).csv,
      columns: [{ quantity: "Current", unit: "A" }, { quantity: "Frequency", unit: "Hz" }],
    });
    await page.locator("#mainNavCalculatedChannelsBtn").click();
    await openOperation(page, operation);
    await expect(page.locator("#wwCcOperandEditor")).toBeVisible();
    await choose(page, raw(sourceId, channel));
    await page.locator("#wwCcOperandAssign").click();
    await expect(page.locator("#wwCcValidationChip")).toHaveText("Blocked");
    await expect(page.locator("#wwCcFindingsList")).toContainText(message);        // blockers open the details by themselves
    await expect(page.locator("#wwCcEditorPreviewRun")).toBeDisabled();
    await expect(page.locator("#wwCcEditorCreateRun")).toBeDisabled();
  });
}

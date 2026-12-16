// D3-S3 (ER-D3) -- the Preparation page for a recording with no physical time scale, against the REAL backend.
//
// With the closed-by-default ingestion gate OPEN (playwright.d3s3.config.js): "Row order" appears among the time formats because the SERVER lists it, a file's
// own index column and Row order both reach Convert without any interval, and Convert makes a recording. With the gate CLOSED (the default configuration, i.e.
// every deployed environment): the page behaves exactly as before -- no Row order, and an index-only file still shows the existing limitation instead of Convert.
// FIXTURES are synthetic (DEC-222).
const { test, expect } = require("./support/test");
const { indexedCsv, rowsOnlyCsv, prepareIndexCsv } = require("./support/d3s3_index_csv");

const GATE_OPEN = process.env.D3S3_GATE_OPEN === "1";

// Upload through the supported API, configure the columns through the supported API and open the page on it.
async function uploadAndOpen(page, { csv, rowOrder }) {
  await page.goto("/index.html");
  const workspace = await page.evaluate(() => currentWorkspaceId());
  const prepared = await prepareIndexCsv(page, { csv, rowOrder });
  expect(prepared.workspace).toBe(workspace);
  await page.evaluate(async (id) => { await openDataPreparationWorkspace(id); }, prepared.preparationId);
  await expect(page.locator("#pageDataPreparation")).toBeVisible();
  await expect(page.locator("#wwDataPrepTable tbody tr").first()).toBeVisible();
  return prepared;
}

const select = (page) => page.locator("#wwDataPrepTimeAxisInterpreterSelect");

test.describe("gate open", () => {
  test.skip(!GATE_OPEN, "needs the ingestion gate open (playwright.d3s3.config.js)");

  test("a file's own index column converts with no interval", async ({ page }) => {
    await uploadAndOpen(page, { csv: indexedCsv().csv });
    await expect(select(page).locator('option[value="row_order"]')).toHaveText("Row order");
    await select(page).selectOption("sample_index");
    await page.locator("#wwDataPrepTimeAxisSaveBtn").click();
    await expect(page.locator("#wwDataPrepConversionAction")).toBeVisible();
    await expect(page.locator("#wwDataPrepConversionLimitation")).toBeHidden();
    await expect(page.locator("#wwDataPrepConvertBtn")).toBeEnabled();
    await page.locator("#wwDataPrepConvertBtn").click();
    await expect(page.locator("#viewWaveform")).toBeVisible({ timeout: 15000 });
    const summary = await page.evaluate(() => Array.from(ww.sourceChannelsData.values()).map((d) => ({ basis: d.timebase.coordinate_basis, ref: d.source.timing_reference, count: d.source.sample_count })));
    expect(summary).toEqual([{ basis: "sample_index", ref: "sample_index", count: 300 }]);
  });

  test("Row order needs no column and converts a file that has no index", async ({ page }) => {
    await uploadAndOpen(page, { csv: rowsOnlyCsv().csv, rowOrder: true });
    // no Time Axis column exists, yet the format list stays reachable because the server offers Row order
    await expect(select(page)).toBeVisible();
    await expect(page.locator("#wwDataPrepTimeAxisColumnField")).toBeHidden();
    await select(page).selectOption("row_order");
    await expect(page.locator("#wwDataPrepTimeAxisManualFields")).toBeHidden();
    await expect(page.locator("#wwDataPrepTimeAxisColumnField")).toBeHidden();
    await page.locator("#wwDataPrepTimeAxisSaveBtn").click();
    await expect(page.locator("#wwDataPrepTimeAxisSummaryInterpretation")).toHaveText("Row order");
    await expect(page.locator("#wwDataPrepTimeAxisSummaryColumns")).toHaveText("Not needed");
    await expect(page.locator("#wwDataPrepConversionAction")).toBeVisible();
    await page.locator("#wwDataPrepConvertBtn").click();
    await expect(page.locator("#viewWaveform")).toBeVisible({ timeout: 15000 });
    const first = await page.evaluate(async () => {
      const data = Array.from(ww.sourceChannelsData.values())[0];
      const response = await fetch(apiBaseUrl() + "/api/v1/workspaces/" + currentWorkspaceId() + "/sources/" + data.source.source_id + "/waveform?channel_name=IA");
      const body = await response.json();
      return { start: body.time[0], end: body.time[body.time.length - 1], count: body.time.length };
    });
    expect(first).toEqual({ start: 1, end: 120, count: 120 });       // numbered from 1, one per row
  });

  test("an unsaved Row order choice is not offered as a pending change once saved", async ({ page }) => {
    const prepared = await uploadAndOpen(page, { csv: rowsOnlyCsv().csv, rowOrder: true });
    await select(page).selectOption("row_order");
    await page.locator("#wwDataPrepTimeAxisSaveBtn").click();
    await expect(page.locator("#wwDataPrepConversionAction")).toBeVisible();
    // reopening restores the applied choice and shows no "unsaved changes" blocker
    await page.evaluate(async (id) => { await openDataPreparationWorkspace(id); }, prepared.preparationId);
    await expect(select(page)).toHaveValue("row_order");
    await expect(page.locator("#wwDataPrepConversionAction")).toBeVisible();
  });
});

test.describe("gate closed", () => {
  test.skip(GATE_OPEN, "the gate-closed behaviour is what the default configuration runs");

  test("no Row order, and an index-only file still shows the existing limitation instead of Convert", async ({ page }) => {
    await uploadAndOpen(page, { csv: indexedCsv().csv });
    await expect(select(page).locator('option[value="row_order"]')).toHaveCount(0);
    await select(page).selectOption("sample_index");
    await page.locator("#wwDataPrepTimeAxisSaveBtn").click();
    await expect(page.locator("#wwDataPrepConversionLimitation")).toBeVisible();
    await expect(page.locator("#wwDataPrepConversionAction")).toBeHidden();
  });
});

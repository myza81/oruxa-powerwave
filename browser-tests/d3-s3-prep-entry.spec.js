// D3-UAT-001 -- recordings WITHOUT a physical time scale, taken through the manual preparation workflow exactly as a person does it (Upload New -> Upload & Prepare
// -> Data Preparation -> header and data region -> column roles -> quantities and units -> time format -> Save Time Axis -> Go to Powerwave), by clicking only
// (support/prep_entry_ui.js). The files are the owner's synthetic UAT fixtures (docs/project-memory/d3-uat-fixtures, DEC-222).
//
// With the closed-by-default ingestion gate OPEN (playwright.d3s3.config.js) a file's own index and Row order convert; with the gate CLOSED (the default
// configuration, i.e. every deployed environment but the DEV UAT one) the existing limitation shows instead and Row order is not offered.
const path = require("path");
const { test, expect } = require("./support/test");
const ui = require("./support/prep_entry_ui");

test.describe.configure({ timeout: 90000 });        // each step waits for the page to settle (support/prep_entry_ui.js), so the long workflows take a while
const GATE_OPEN = process.env.D3S3_GATE_OPEN === "1";
const fixture = (name) => path.join(ui.D3_FIXTURES, name);
const CSV_HEADER = { header: 1, dataStart: 2 };
const INDEX = { format: "sample_index" };
const ROW_ORDER = { format: "row_order" };

// Walk one file through the whole workflow and check what Recording Details then says about it.
async function convertAndCheck(page, format, file, setup, samples) {
  await ui.openRecordingDetails(page);
  const id = await ui.uploadViaDialog(page, format, [fixture(file)]);
  await ui.expectDataPreparationOpen(page, file);
  await ui.configureThroughUi(page, setup);
  const recording = await ui.goToPowerwave(page);       // conversion creates the recording under a new identity and releases the prepared file
  await page.locator("#mainNavRecordingDetailsBtn").click();
  await expect(page.locator(ui.PENDING_SECTION)).toHaveCount(0);
  await page.locator("#wwRdExpandAll").click();
  await expect(page.locator(`${ui.RD_LIST} .ww-rd-recording-item[data-source-id="${id}"]`)).toHaveCount(0);
  const row = page.locator(`${ui.RD_LIST} .ww-rd-recording-item[data-source-id="${recording}"]`);
  await expect(row).toHaveCount(1);
  await expect(row).toContainText(samples);
  return recording;
}

test.describe("gate open", () => {
  test.skip(!GATE_OPEN, "needs the ingestion gate open (playwright.d3s3.config.js)");

  test("a CSV with its own index column (gap and repeated value)", async ({ page }) => {
    await convertAndCheck(page, "csv", "d3_01_index_gap_repeat.csv", { ...CSV_HEADER, columns: [ui.TIME, ui.CURRENT, ui.VOLTAGE], timeAxis: INDEX }, "300 samples");
  });

  test("a CSV with Row order (no index column)", async ({ page }) => {
    await convertAndCheck(page, "csv", "d3_02_row_order_only.csv", { ...CSV_HEADER, columns: [ui.CURRENT, ui.VOLTAGE], timeAxis: ROW_ORDER }, "120 samples");
  });

  test("an Excel workbook with its own index column", async ({ page }) => {
    await convertAndCheck(page, "excel", "d3_03_index_gap.xlsx", { dataStart: 1, columns: [ui.TIME, ui.CURRENT], timeAxis: INDEX }, "60 samples");
  });

  test("an Excel workbook with Row order", async ({ page }) => {
    await convertAndCheck(page, "excel", "d3_04_row_order_only.xlsx", { dataStart: 1, columns: [ui.CURRENT], timeAxis: ROW_ORDER }, "50 samples");
  });

  test("a single sample", async ({ page }) => {
    await convertAndCheck(page, "csv", "d3_05_single_sample.csv", { ...CSV_HEADER, columns: [ui.TIME, ui.CURRENT, ui.VOLTAGE], timeAxis: INDEX }, "1 sample");
  });

  test("an index that is the same for every sample keeps every sample", async ({ page }) => {
    await convertAndCheck(page, "csv", "d3_06_all_equal_index.csv", { ...CSV_HEADER, columns: [ui.TIME, ui.CURRENT, ui.VOLTAGE], timeAxis: INDEX }, "3 samples");
  });

  test("an index that goes backwards is refused, and Row order is the explicit way forward", async ({ page }) => {
    await ui.openRecordingDetails(page);
    const id = await ui.uploadViaDialog(page, "csv", [fixture("d3_07_backward_index.csv")]);
    await ui.expectDataPreparationOpen(page, "d3_07_backward_index.csv");
    await ui.configureThroughUi(page, { ...CSV_HEADER, columns: [ui.TIME, ui.CURRENT], timeAxis: INDEX });
    await expect(page.locator("#wwDataPrepConvertBtn")).toBeHidden();               // Go to Powerwave is not offered for a coordinate that goes backwards
    // the person's own correction: the Index column becomes a value column, and the rows are taken in file order
    await ui.setColumn(page, 1, ui.CURRENT);
    await ui.saveTimeAxis(page, ROW_ORDER);
    const recording = await ui.goToPowerwave(page);
    expect(recording).not.toBe(id);
    await page.locator("#mainNavRecordingDetailsBtn").click();
    await page.locator("#wwRdExpandAll").click();
    await expect(page.locator(`${ui.RD_LIST} .ww-rd-recording-item[data-source-id="${recording}"]`)).toContainText("4 samples");
  });
});

test.describe("gate closed", () => {
  test.skip(GATE_OPEN, "the gate-closed behaviour is what the default configuration runs");

  test("no Row order, and a file with only an index shows the existing limitation instead of Go to Powerwave", async ({ page }) => {
    await ui.openRecordingDetails(page);
    await ui.uploadViaDialog(page, "csv", [fixture("d3_01_index_gap_repeat.csv")]);
    await ui.expectDataPreparationOpen(page, "d3_01_index_gap_repeat.csv");           // opening is the same; only the conversion differs
    await ui.configureThroughUi(page, { ...CSV_HEADER, columns: [ui.TIME, ui.CURRENT, ui.VOLTAGE], timeAxis: INDEX });
    await expect(page.locator('#wwDataPrepTimeAxisInterpreterSelect option[value="row_order"]')).toHaveCount(0);
    await expect(page.locator("#wwDataPrepConversionLimitation")).toBeVisible();
    await expect(page.locator("#wwDataPrepConversionAction")).toBeHidden();
  });
});

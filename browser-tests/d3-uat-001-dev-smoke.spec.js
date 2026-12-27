// D3-UAT-001 post-deployment live-DEV smoke. Runs ONLY against the live DEV URL (see playwright.d3-uat-001-dev-smoke.config.js). Not wired into any automated run.
const path = require("path");
const { test, expect } = require("./support/test");
const ui = require("./support/prep_entry_ui");
const { expandAllRecordings } = require("./support/rd_list");

const CSV = path.join(ui.D3_FIXTURES, "d3_01_index_gap_repeat.csv");
const XLSX = path.join(ui.D3_FIXTURES, "d3_03_index_gap.xlsx");
const COMTRADE_CFG = path.join(ui.COMTRADE_FIXTURES, "compliance_smoke_three_phase.cfg");
const COMTRADE_DAT = path.join(ui.COMTRADE_FIXTURES, "compliance_smoke_three_phase.dat");

const INDEX = { role: "time_axis" };
const WAVEFORM_CURRENT = { role: "waveform", quantity: "Current", unit: "A" };
const WAVEFORM_VOLTAGE = { role: "waveform", quantity: "Voltage", unit: "V" };

const rowOf = (page, id) => page.locator(`${ui.RD_LIST} .ww-rd-recording-item[data-source-id="${id}"]`);

test("Scenario 1 - CSV Upload & Prepare, pending visible, Cancel, resume, conversion (D3 UAT fixture d3_01)", async ({ page }) => {
  test.setTimeout(180_000);
  await ui.openRecordingDetails(page);
  const id = await ui.uploadViaDialog(page, "csv", [CSV]);
  await ui.expectDataPreparationOpen(page, "d3_01_index_gap_repeat.csv");
  await page.locator("#wwDataPrepBackBtn").click();
  await expect(page.locator("#pageRecordingDetails")).toBeVisible();
  const row = page.locator(`${ui.PENDING_ROW}[data-source-id="${id}"]`);
  await expect(row).toBeVisible();
  await row.click();
  await expect(page.locator("#wwRdPrepareDataBtn")).toBeVisible();
  await page.locator("#wwRdPrepareDataBtn").click();
  await ui.expectDataPreparationOpen(page, "d3_01_index_gap_repeat.csv");
  await ui.configureThroughUi(page, {
    header: 1,
    dataStart: 2,
    columns: [INDEX, WAVEFORM_CURRENT, WAVEFORM_VOLTAGE],
    timeAxis: { format: "sample_index" },
  });
  const recordingId = await ui.goToPowerwave(page);
  await page.locator("#mainNavRecordingDetailsBtn").click();
  await expandAllRecordings(page);
  await expect(rowOf(page, id)).toHaveCount(0);
  await expect(rowOf(page, recordingId)).toHaveCount(1);
  await expect(rowOf(page, recordingId)).not.toHaveAttribute("data-pending", "true");
});

test("Scenario 2 - Excel Upload & Prepare, pending visible, Cancel, resume (D3 UAT fixture d3_03)", async ({ page }) => {
  test.setTimeout(120_000);
  await ui.openRecordingDetails(page);
  const id = await ui.uploadViaDialog(page, "excel", [XLSX]);
  await ui.expectDataPreparationOpen(page, "d3_03_index_gap.xlsx");
  await page.locator("#wwDataPrepBackBtn").click();
  await expect(page.locator("#pageRecordingDetails")).toBeVisible();
  const row = page.locator(`${ui.PENDING_ROW}[data-source-id="${id}"]`);
  await expect(row).toBeVisible();
  await row.click();
  await expect(page.locator("#wwRdPrepareDataBtn")).toBeVisible();
  await page.locator("#wwRdPrepareDataBtn").click();
  await ui.expectDataPreparationOpen(page, "d3_03_index_gap.xlsx");
});

test("Scenario 3 - existing COMTRADE functionality unaffected (compliance_smoke_three_phase .cfg/.dat)", async ({ page }) => {
  test.setTimeout(90_000);
  await ui.openRecordingDetails(page);
  const id = await ui.uploadViaDialog(page, "comtrade", [COMTRADE_CFG, COMTRADE_DAT]);
  await page.locator("#mainNavRecordingDetailsBtn").click();
  await expandAllRecordings(page);
  const row = rowOf(page, id);
  await expect(row).toHaveCount(1);
  await expect(row).not.toHaveAttribute("data-pending", "true");
});

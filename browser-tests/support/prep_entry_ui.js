// D3-UAT-001 test support: the CSV / Excel preparation workflow driven ONLY through what a person can click.
//
// Every helper here uses user-facing controls (Upload New, the upload dialog, Recording Details rows, Prepare Data, the Data Preparation page's own fields
// and buttons). Nothing calls an application function through page.evaluate, injects state, navigates programmatically or configures the preparation over
// the HTTP API. The only thing read from the network is the upload response's `source_id`, to tell which file a later step is about. FIXTURES are synthetic
// (DEC-222): the owner UAT files under docs/project-memory/d3-uat-fixtures and the generated known-interval pair under browser-tests/fixtures/prep-entry.
const path = require("path");
const { expect } = require("./test");

const REPO = path.join(__dirname, "..", "..");
const D3_FIXTURES = path.join(REPO, "docs", "project-memory", "d3-uat-fixtures");
const PREP_FIXTURES = path.join(__dirname, "..", "fixtures", "prep-entry");
const COMTRADE_FIXTURES = path.join(REPO, "backend", "tests", "fixtures", "comtrade");

const RD_LIST = "#wwRdRecordingList";
const PENDING_SECTION = `${RD_LIST} details[data-pending-section]`;
const PENDING_ROW = `${RD_LIST} .ww-rd-recording-item[data-pending="true"]`;
const CONVERTED_ROW = `${RD_LIST} .ww-rd-recording-item:not([data-pending="true"])`;

// The page reads and re-draws itself after every change -- the issues and the time-axis state are re-read a moment AFTER the network first looks idle -- and
// an entry made in the middle of that re-draw is cleared (a field, or the chosen time format). A person is slower than that; a script has to wait it out, so
// every step starts from a page that has been quiet for a while.
async function settle(page) {
  await page.waitForLoadState("networkidle");
  await page.waitForTimeout(1200);
  await page.waitForLoadState("networkidle");
}

const isPut = (suffix) => (response) => response.request().method() === "PUT" && new URL(response.url()).pathname.endsWith(suffix) && response.ok();

async function openRecordingDetails(page) {
  await page.goto("/index.html");
  await expect(page.locator("#pageRecordingDetails")).toBeVisible();
}

// Upload New -> format -> file(s) -> Upload & Prepare (or Upload & Import). Returns the source_id the server answered with.
async function uploadViaDialog(page, format, files) {
  await page.locator("#wwRdUploadBtn").click();
  await expect(page.locator("#uploadModalOverlay")).toBeVisible();
  await page.locator("#uploadModalFormatSelect").selectOption(format);
  for (const [index, file] of files.entries()) await page.locator(`#uploadModalFile_${index}`).setInputFiles(file);
  const answered = page.waitForResponse((response) => response.request().method() === "POST" && /\/(preparation-sources|sources)$/.test(new URL(response.url()).pathname));
  await page.locator("#uploadModalSubmitBtn").click();
  const response = await answered;
  expect(response.status(), "upload accepted").toBe(201);
  const body = await response.json();
  await expect(page.locator("#uploadModalOverlay")).toBeHidden();
  return body.source_id;
}

// The preparation page for a file that was just uploaded: open, and showing that file's rows.
async function expectDataPreparationOpen(page, filename) {
  await expect(page.locator("#pageDataPreparation")).toBeVisible();
  await expect(page.locator("#wwDataPrepFilename")).toHaveText(filename);
  await expect(page.locator("#wwDataPrepTable tbody tr").first()).toBeVisible();
}

async function setHeaderRow(page, row) {
  await settle(page);
  await Promise.all([page.waitForResponse(isPut("/working/header")), (async () => {
    await page.locator("#wwDataPrepHeaderInput").fill(String(row));
    await page.keyboard.press("Tab");
  })()]);
}

async function setDataStart(page, row) {
  await settle(page);
  await page.locator("#wwDataPrepRegionStartInput").fill(String(row));
  await Promise.all([page.waitForResponse(isPut("/working/data-region")), page.locator("#wwDataPrepSetRegionBtn").click()]);
}

// `position` is the 1-based row of the Column Roles table (page 1 holds ten columns).
async function setColumn(page, position, { role, quantity, unit }) {
  await settle(page);
  const row = page.locator(`#wwDataPrepColumnsTable tbody tr:nth-child(${position})`);
  await Promise.all([page.waitForResponse(isPut(`/columns/${position - 1}/role`)), row.locator("select.ww-data-prep-role-select").selectOption(role)]);
  if (role !== "waveform") return;
  await Promise.all([page.waitForResponse(isPut(`/columns/${position - 1}/engineering-quantity`)), row.locator("select.ww-data-prep-engineering-quantity-select").selectOption(quantity)]);
  await Promise.all([page.waitForResponse(isPut(`/columns/${position - 1}/measured-unit`)), row.locator("select.ww-data-prep-measured-unit-select").selectOption(unit)]);
}

// format: elapsed_numeric | sample_index | row_order | ... ; elapsedUnit for elapsed_numeric; interval for a sample index with a known step.
async function saveTimeAxis(page, { format, elapsedUnit, interval }) {
  const select = page.locator("#wwDataPrepTimeAxisInterpreterSelect");
  // A late re-draw of the form can still drop the choice; make it, let the page settle, and make it again if it was lost.
  await expect(async () => {
    await settle(page);
    await select.selectOption(format);
    if (elapsedUnit) await page.locator("#wwDataPrepTimeAxisElapsedUnitSelect").selectOption(elapsedUnit);
    if (interval != null) await page.locator("#wwDataPrepTimeAxisIntervalInput").fill(String(interval));
    await settle(page);
    await expect(select).toHaveValue(format, { timeout: 1000 });
  }).toPass({ timeout: 15000 });
  const saved = page.waitForResponse(isPut("/working/time-axis"), { timeout: 8000 });
  await page.locator("#wwDataPrepTimeAxisSaveBtn").click();
  try {
    await saved;
  } catch (error) {
    // say what the page itself said instead of a bare timeout
    const said = await page.locator("#wwDataPrepTimeAxisStatus").innerText().catch(() => "");
    throw new Error(`Save Time Axis sent nothing; the page says: "${said}"`);
  }
}

async function goToPowerwave(page) {
  await expect(page.locator("#wwDataPrepConvertBtn")).toBeVisible();
  await expect(page.locator("#wwDataPrepConvertBtn")).toBeEnabled();
  const converted = page.waitForResponse((response) => response.request().method() === "POST" && new URL(response.url()).pathname.endsWith("/convert"));
  await page.locator("#wwDataPrepConvertBtn").click();
  const response = await converted;
  expect(response.status(), "conversion accepted").toBe(200);
  await expect(page.locator("#viewWaveform")).toBeVisible({ timeout: 15000 });
  return (await response.json()).source_id;
}

// header / dataStart / columns / timeAxis are all optional so each fixture states only what a person would do for it.
async function configureThroughUi(page, { header, dataStart, columns = [], timeAxis }) {
  if (header != null) await setHeaderRow(page, header);
  if (dataStart != null) await setDataStart(page, dataStart);
  for (const [index, column] of columns.entries()) await setColumn(page, index + 1, column);
  if (timeAxis) await saveTimeAxis(page, timeAxis);
}

const TIME = { role: "time_axis" };
const CURRENT = { role: "waveform", quantity: "Current", unit: "A" };
const VOLTAGE = { role: "waveform", quantity: "Voltage", unit: "V" };

// Back to Recording Details the way a person does it: the navigation button, then the file's own row.
async function selectPendingRow(page, sourceId) {
  await page.locator("#mainNavRecordingDetailsBtn").click();
  await expect(page.locator("#pageRecordingDetails")).toBeVisible();
  const row = page.locator(`${PENDING_ROW}[data-source-id="${sourceId}"]`);
  await expect(row).toBeVisible();
  await row.click();
  return row;
}

module.exports = {
  D3_FIXTURES, PREP_FIXTURES, COMTRADE_FIXTURES, RD_LIST, PENDING_SECTION, PENDING_ROW, CONVERTED_ROW,
  settle, openRecordingDetails, uploadViaDialog, expectDataPreparationOpen, setHeaderRow, setDataStart, setColumn, saveTimeAxis, goToPowerwave,
  configureThroughUi, selectPendingRow, TIME, CURRENT, VOLTAGE,
};

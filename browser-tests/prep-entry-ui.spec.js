// D3-UAT-001 -- the entry point to Data Preparation, tested ONLY the way a person uses it (no page.evaluate to open a page, no API-configured preparation,
// no injected state; see support/prep_entry_ui.js). Before the correction a CSV or Excel upload produced no list entry and no way into Data Preparation
// (UX-3 removed the Recording Events table that was the only entry point), so these specs fail on that code and pass on the corrected code.
//
// Gate-agnostic: only files with a physical time scale are converted here, so the results are the same with the native-index gate open or closed.
// Native-index and Row-order files (gate dependent) are in d3-s3-prep-entry.spec.js. FIXTURES are synthetic (DEC-222).
const path = require("path");
const { test, expect } = require("./support/test");
const ui = require("./support/prep_entry_ui");
const { expandAllRecordings } = require("./support/rd_list");

test.describe.configure({ timeout: 90000 });        // each step waits for the page to settle (support/prep_entry_ui.js), so the long workflows take a while
const CSV = path.join(ui.PREP_FIXTURES, "known_interval.csv");
const XLSX = path.join(ui.PREP_FIXTURES, "known_interval.xlsx");
const KNOWN_INTERVAL = { header: 1, dataStart: 2, columns: [ui.TIME, ui.CURRENT, ui.VOLTAGE], timeAxis: { format: "elapsed_numeric", elapsedUnit: "seconds" } };

const cancel = (page) => page.locator("#wwDataPrepBackBtn").click();
const pendingRows = (page) => page.locator(ui.PENDING_ROW);
const rowOf = (page, id) => page.locator(`${ui.RD_LIST} .ww-rd-recording-item[data-source-id="${id}"]`);

// Upload a file, let it open in Data Preparation, then leave the way a person does (Cancel). Returns its source id.
async function uploadAndLeave(page, format, file, filename) {
  const id = await ui.uploadViaDialog(page, format, [file]);
  await ui.expectDataPreparationOpen(page, filename);
  await cancel(page);
  await expect(page.locator("#pageRecordingDetails")).toBeVisible();
  return id;
}

test.describe("Upload & Prepare opens Data Preparation, and the whole manual workflow works by hand", () => {
  test("a CSV with a time column, from Upload New to Go to Powerwave", async ({ page }) => {
    await ui.openRecordingDetails(page);
    const id = await ui.uploadViaDialog(page, "csv", [CSV]);
    await ui.expectDataPreparationOpen(page, "known_interval.csv");
    await ui.configureThroughUi(page, KNOWN_INTERVAL);
    const recording = await ui.goToPowerwave(page);
    await page.locator("#mainNavRecordingDetailsBtn").click();
    await expect(page.locator(ui.PENDING_SECTION)).toHaveCount(0);  // no pending entry is left behind
    await expandAllRecordings(page);
    await expect(rowOf(page, id)).toHaveCount(0);                   // the file that was prepared is gone from the list ...
    await expect(rowOf(page, recording)).toHaveCount(1);            // ... and the recording is there exactly once, in the recording hierarchy
    await expect(rowOf(page, recording)).not.toHaveAttribute("data-pending", "true");
  });

  test("an Excel workbook with a time column, from Upload New to Go to Powerwave", async ({ page }) => {
    await ui.openRecordingDetails(page);
    const id = await ui.uploadViaDialog(page, "excel", [XLSX]);
    await ui.expectDataPreparationOpen(page, "known_interval.xlsx");
    await ui.configureThroughUi(page, KNOWN_INTERVAL);
    const recording = await ui.goToPowerwave(page);
    await page.locator("#mainNavRecordingDetailsBtn").click();
    await expect(page.locator(ui.PENDING_SECTION)).toHaveCount(0);
    await expandAllRecordings(page);
    await expect(rowOf(page, id)).toHaveCount(0);
    await expect(rowOf(page, recording)).toHaveCount(1);
  });

  test("a repeated click on Upload & Prepare creates one source", async ({ page }) => {
    await ui.openRecordingDetails(page);
    await page.locator("#wwRdUploadBtn").click();
    await page.locator("#uploadModalFormatSelect").selectOption("csv");
    await page.locator("#uploadModalFile_0").setInputFiles(CSV);
    const posts = [];
    page.on("request", (request) => { if (request.method() === "POST" && request.url().endsWith("/preparation-sources")) posts.push(request.url()); });
    await page.locator("#uploadModalSubmitBtn").dblclick();
    await ui.expectDataPreparationOpen(page, "known_interval.csv");
    await cancel(page);
    await expect(pendingRows(page)).toHaveCount(1);
    expect(posts).toHaveLength(1);
  });
});

test.describe("Needs preparation in Recording Details", () => {
  test("an unfinished file is listed, selectable and resumable after leaving the page", async ({ page }) => {
    await ui.openRecordingDetails(page);
    await expect(page.locator(ui.PENDING_SECTION)).toHaveCount(0);                // nothing pending: no empty section
    const id = await ui.uploadViaDialog(page, "csv", [CSV]);
    await ui.expectDataPreparationOpen(page, "known_interval.csv");
    await ui.setHeaderRow(page, 1);
    await ui.setDataStart(page, 2);
    await cancel(page);                                                           // Cancel leaves; saved work stays

    await expect(page.locator("#pageRecordingDetails")).toBeVisible();
    await expect(page.locator(ui.PENDING_SECTION)).toBeVisible();
    await expect(page.locator(ui.PENDING_SECTION)).toContainText("Needs preparation");
    await expect(page.locator(`${ui.RD_LIST} .ww-rd-placeholder`)).toHaveCount(0);  // never "No recordings yet" as the only content
    const row = rowOf(page, id);
    await expect(row).toContainText("known_interval.csv");
    await expect(row).toHaveAttribute("aria-selected", "true");                   // Cancel returns to the file that was being prepared

    for (const nav of ["#mainNavWaveformBtn", "#mainNavCalculatorBtn", "#mainNavRecordingDetailsBtn"]) await page.locator(nav).click();
    await expect(page.locator("#pageRecordingDetails")).toBeVisible();
    await row.click();
    await expect(page.locator("#wwRdPrepareDataBtn")).toBeVisible();
    await page.locator("#wwRdPrepareDataBtn").click();
    await ui.expectDataPreparationOpen(page, "known_interval.csv");
    await expect(page.locator("#wwDataPrepHeaderInput")).toHaveValue("1");        // the saved work is still there
    await expect(page.locator("#wwDataPrepRegionStartInput")).toHaveValue("2");
  });

  test("the saved preparation survives a page reload", async ({ page }) => {
    await ui.openRecordingDetails(page);
    const id = await uploadAndLeave(page, "csv", CSV, "known_interval.csv");
    await ui.selectPendingRow(page, id);
    await page.locator("#wwRdPrepareDataBtn").click();
    await ui.expectDataPreparationOpen(page, "known_interval.csv");
    await ui.setHeaderRow(page, 1);
    await cancel(page);

    await page.reload();
    await expect(page.locator("#pageRecordingDetails")).toBeVisible();
    await expect(pendingRows(page)).toHaveCount(1);
    await expect(rowOf(page, id)).toBeVisible();
    await rowOf(page, id).click();
    await page.locator("#wwRdPrepareDataBtn").click();
    await ui.expectDataPreparationOpen(page, "known_interval.csv");
    await expect(page.locator("#wwDataPrepHeaderInput")).toHaveValue("1");
  });

  test("two files with the same name keep separate identities", async ({ page }) => {
    await ui.openRecordingDetails(page);
    const first = await uploadAndLeave(page, "csv", CSV, "known_interval.csv");
    await ui.selectPendingRow(page, first);
    await page.locator("#wwRdPrepareDataBtn").click();
    await ui.setHeaderRow(page, 1);                                               // only the FIRST file gets a header row
    await cancel(page);
    const second = await uploadAndLeave(page, "csv", CSV, "known_interval.csv");
    expect(second).not.toBe(first);

    await expect(pendingRows(page)).toHaveCount(2);
    await expect(rowOf(page, first)).toBeVisible();
    await expect(rowOf(page, second)).toBeVisible();
    await rowOf(page, second).click();
    await page.locator("#wwRdPrepareDataBtn").click();
    await ui.expectDataPreparationOpen(page, "known_interval.csv");
    await expect(page.locator("#wwDataPrepHeaderInput")).toHaveValue("");         // the second file is untouched
    await cancel(page);
    await rowOf(page, first).click();
    await page.locator("#wwRdPrepareDataBtn").click();
    await ui.expectDataPreparationOpen(page, "known_interval.csv");
    await expect(page.locator("#wwDataPrepHeaderInput")).toHaveValue("1");         // the first keeps its own work
  });

  test("search finds pending files, and Expand all / Collapse all act on the section", async ({ page }) => {
    await ui.openRecordingDetails(page);
    await uploadAndLeave(page, "csv", CSV, "known_interval.csv");
    await uploadAndLeave(page, "excel", XLSX, "known_interval.xlsx");
    await expect(pendingRows(page)).toHaveCount(2);

    await page.locator("#wwRdSearch").fill("xlsx");
    await expect(pendingRows(page)).toHaveCount(1);
    await expect(pendingRows(page).first()).toContainText("known_interval.xlsx");
    await page.locator("#wwRdSearch").fill("no-such-file");
    await expect(pendingRows(page)).toHaveCount(0);
    await expect(page.locator(ui.RD_LIST)).toContainText("No recordings match your search.");
    await page.locator("#wwRdSearch").fill("");
    await expect(pendingRows(page)).toHaveCount(2);

    await page.locator("#wwRdCollapseAll").click();
    await expect(page.locator(ui.PENDING_SECTION)).not.toHaveAttribute("open", /.*/);
    await expect(pendingRows(page).first()).toBeHidden();
    await page.locator("#wwRdExpandAll").click();
    await expect(page.locator(ui.PENDING_SECTION)).toHaveAttribute("open", /.*/);
    await expect(pendingRows(page)).toHaveCount(2);
    await expect(pendingRows(page).first()).toBeVisible();
  });

  test("a pending CSV and a pending Excel file can each be removed", async ({ page }) => {
    await ui.openRecordingDetails(page);
    const csv = await uploadAndLeave(page, "csv", CSV, "known_interval.csv");
    const xlsx = await uploadAndLeave(page, "excel", XLSX, "known_interval.xlsx");
    for (const [id, kind] of [[xlsx, "excel"], [csv, "csv"]]) {
      await expect(rowOf(page, id)).toHaveAttribute("data-source-kind", kind);
      const deleted = page.waitForResponse((response) => response.request().method() === "DELETE" && response.url().endsWith(`/preparation-sources/${id}`));
      await rowOf(page, id).locator(".ww-rd-recording-item-remove").click();
      await expect(page.locator("#confirmOverlay")).toBeVisible();
      await page.locator("#confirmRemoveBtn").click();
      expect((await deleted).status()).toBe(204);
      await expect(rowOf(page, id)).toHaveCount(0);
    }
    await expect(page.locator(ui.PENDING_SECTION)).toHaveCount(0);
    await expect(page.locator(ui.RD_LIST)).toContainText("No recordings yet.");
    await expect(page.locator("#wwRdRemoveError")).toBeHidden();
  });

  test("a pending file shows only what is known, offers Prepare Data, and leaves no stale groups or actions behind a converted recording", async ({ page }) => {
    await ui.openRecordingDetails(page);
    const converted = await ui.uploadViaDialog(page, "comtrade", [path.join(ui.COMTRADE_FIXTURES, "compliance_smoke_three_phase.cfg"), path.join(ui.COMTRADE_FIXTURES, "compliance_smoke_three_phase.dat")]);
    await expect(page.locator("#pageRecordingDetails")).toBeVisible();            // a COMTRADE upload never auto-opens anything
    await expect(page.locator("#pageDataPreparation")).toBeHidden();
    const pending = await uploadAndLeave(page, "csv", CSV, "known_interval.csv");
    await expandAllRecordings(page);

    await rowOf(page, converted).click();
    await expect(page.locator("#wwRdGroupsBody .ww-rd-group-item").first()).toBeVisible();
    await page.locator("#wwRdGroupsBody .ww-rd-group-item").first().click();
    await expect(page.locator("#wwRdViewWaveformBtn")).toBeEnabled();
    await expect(page.locator("#wwRdPrepareDataBtn")).toBeHidden();

    await rowOf(page, pending).click();
    await expect(page.locator("#wwRdGroupsBody")).toContainText("Complete data preparation to view groups.");
    await expect(page.locator("#wwRdGroupsBody .ww-rd-group-item")).toHaveCount(0);   // no group of the previous recording
    await expect(page.locator("#wwRdViewWaveformBtn")).toBeHidden();
    await expect(page.locator("#wwRdPrepareDataBtn")).toBeVisible();
    await expect(page.locator("#wwRdPrepareDataBtn")).toHaveText(/Prepare Data/);
    await expect(page.locator("#wwRdTabGroupDetails")).toBeHidden();                  // no group actions for a file that has no groups
    await expect(page.locator("#wwRdRecordingContextInfo")).toContainText("known_interval.csv");
    const info = page.locator("#wwRdDetailsBody");
    await expect(info).toContainText("known_interval.csv");
    await expect(info).toContainText("Needs preparation");
    await expect(info).not.toContainText("Sampling");                                 // nothing is made up: no sampling rate, no event time, no substation
    await expect(info).not.toContainText("Trigger");

    await rowOf(page, converted).click();
    await expect(page.locator("#wwRdGroupsBody .ww-rd-group-item").first()).toBeVisible();
    await expect(page.locator("#wwRdViewWaveformBtn")).toBeVisible();
    await expect(page.locator("#wwRdPrepareDataBtn")).toBeHidden();
    await expect(page.locator("#wwRdTabGroupDetails")).toBeVisible();
  });

  test("a pending file is not a channel or a record anywhere else", async ({ page }) => {
    await ui.openRecordingDetails(page);
    await uploadAndLeave(page, "csv", CSV, "known_interval.csv");
    await page.locator("#mainNavWaveformBtn").click();
    await expect(page.locator("#wwRecordingsCountBadge")).toHaveText("(0)");
    const visibleFile = page.getByText("known_interval").locator("visible=true");        // what is on screen, not the hidden pages' markup
    await expect(visibleFile).toHaveCount(0);
    await page.locator("#mainNavEventReconstructionBtn").click();
    await expect(page.locator("#pageEventReconstruction")).toContainText(/Records\s*\(0\)/);
    await expect(visibleFile).toHaveCount(0);
    for (const nav of ["#mainNavAnalysisBtn", "#mainNavComplianceBtn", "#mainNavCalculatedChannelsBtn", "#mainNavTablePageBtn"]) {
      if (!(await page.locator(nav).count())) continue;                                // the Table entry exists only while its release gate is open
      await page.locator(nav).click();
      await expect(visibleFile).toHaveCount(0);
    }
  });

  test("a COMTRADE upload is unchanged: it stays on Recording Details and joins the recording hierarchy", async ({ page }) => {
    await ui.openRecordingDetails(page);
    const id = await ui.uploadViaDialog(page, "comtrade", [path.join(ui.COMTRADE_FIXTURES, "compliance_smoke_three_phase.cfg"), path.join(ui.COMTRADE_FIXTURES, "compliance_smoke_three_phase.dat")]);
    await expect(page.locator("#pageRecordingDetails")).toBeVisible();
    await expect(page.locator("#pageDataPreparation")).toBeHidden();
    await expect(page.locator(ui.PENDING_SECTION)).toHaveCount(0);
    await expandAllRecordings(page);
    await expect(rowOf(page, id)).toBeVisible();
  });
});

test.describe("when Data Preparation cannot be opened right after a successful upload", () => {
  const PREPARATION_SOURCE = /\/api\/v1\/workspaces\/[^/]+\/preparation-sources\/[^/]+$/;

  // This is NETWORK fault injection on the one request that opens the page (the single preparation-source GET); it is the only fault injected in this suite.
  for (const [name, fault] of [
    ["the request fails", (route) => route.abort()],
    ["the server refuses it", (route) => route.fulfill({ status: 500, contentType: "application/json", body: JSON.stringify({ detail: { code: "internal_error", message: "x" } }) })],
  ]) {
    test(`the file stays in Needs preparation and can be opened afterwards (${name})`, async ({ page }) => {
      await ui.openRecordingDetails(page);
      await page.route(PREPARATION_SOURCE, (route) => (route.request().method() === "GET" ? fault(route) : route.continue()));
      const id = await ui.uploadViaDialog(page, "csv", [CSV]);
      await expect(page.locator("#pageRecordingDetails")).toBeVisible();          // not stranded on a half-open page
      await expect(page.locator(ui.PENDING_SECTION)).toBeVisible();
      await expect(rowOf(page, id)).toHaveAttribute("aria-selected", "true");
      await page.unroute(PREPARATION_SOURCE);
      await page.locator("#wwRdPrepareDataBtn").click();
      await ui.expectDataPreparationOpen(page, "known_interval.csv");
    });
  }
});

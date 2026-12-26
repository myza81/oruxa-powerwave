// D3-UAT-001 hardening (owner authorisation after the independent review): the pending-file list must survive a failed
// `GET .../preparation-sources`, selecting a pending file must never ask for Measurement Groups, the Needs preparation section must work at narrow widths,
// and a failed removal must leave the file on screen. Everything is driven by clicking (support/prep_entry_ui.js). The ONLY injected faults are NETWORK
// faults on the preparation-source requests named in each test (page.route); no application state is injected. Gate-agnostic; FIXTURES are synthetic (DEC-222).
//
// Which tests can fail before the hardening (they are the failing-first evidence) and which are regression coverage of behaviour that already held:
//   fail before:  "a failed list request after a reload is retried ...", "retries once per entry ...", "at most one retry ...";
//   pass before:  "a temporary failure keeps the pending files already loaded", the Measurement Group count, the narrow-width and the removal-failure tests.
const path = require("path");
const { test, expect } = require("./support/test");
const ui = require("./support/prep_entry_ui");
const { BACKEND_PORT } = require("./support/relay_import_helpers");

test.describe.configure({ timeout: 90000 });

const CSV = path.join(ui.PREP_FIXTURES, "known_interval.csv");
const XLSX = path.join(ui.PREP_FIXTURES, "known_interval.xlsx");
const COMTRADE = [path.join(ui.COMTRADE_FIXTURES, "compliance_smoke_three_phase.cfg"), path.join(ui.COMTRADE_FIXTURES, "compliance_smoke_three_phase.dat")];

const LIST_URL = /\/api\/v1\/workspaces\/[^/]+\/preparation-sources$/;                 // the list, not one source
const SOURCE_URL = /\/api\/v1\/workspaces\/[^/]+\/preparation-sources\/[^/]+$/;          // one source (GET opens it, DELETE removes it)
const cancel = (page) => page.locator("#wwDataPrepBackBtn").click();
const pendingRows = (page) => page.locator(ui.PENDING_ROW);
const rowOf = (page, id) => page.locator(`${ui.RD_LIST} .ww-rd-recording-item[data-source-id="${id}"]`);

const failListGet = (route) => (route.request().method() === "GET" ? route.abort() : route.continue());

async function uploadAndLeave(page, format, file, filename) {
  const id = await ui.uploadViaDialog(page, format, [file]);
  await ui.expectDataPreparationOpen(page, filename);
  await cancel(page);
  await expect(page.locator("#pageRecordingDetails")).toBeVisible();
  return id;
}

// Count the GETs of the preparation-source LIST made from now on.
function countListGets(page) {
  const counter = { n: 0 };
  page.on("request", (request) => { if (request.method() === "GET" && LIST_URL.test(request.url())) counter.n += 1; });
  return counter;
}

const enterRecordingDetails = async (page) => {
  await page.locator("#mainNavWaveformBtn").click();
  await page.locator("#mainNavRecordingDetailsBtn").click();
  await expect(page.locator("#pageRecordingDetails")).toBeVisible();
};

test.describe("A. the pending list recovers from a failed request", () => {
  test("a failed list request after a reload is retried on the next visit to Recording Details, and the file can be resumed", async ({ page }) => {
    await ui.openRecordingDetails(page);
    const id = await uploadAndLeave(page, "csv", CSV, "known_interval.csv");
    await page.route(LIST_URL, failListGet);
    await page.reload();
    await expect(page.locator("#pageRecordingDetails")).toBeVisible();
    await expect(pendingRows(page)).toHaveCount(0);                                  // the list could not be read, so nothing is shown yet
    await page.unroute(LIST_URL);                                                    // the network recovers
    await enterRecordingDetails(page);                                               // the next visit to Recording Details retries once
    await expect(pendingRows(page)).toHaveCount(1);
    await expect(rowOf(page, id)).toBeVisible();
    await rowOf(page, id).click();
    await page.locator("#wwRdPrepareDataBtn").click();
    await ui.expectDataPreparationOpen(page, "known_interval.csv");                  // and it resumes
  });

  test("a temporary failure keeps the pending files already loaded", async ({ page }) => {
    await ui.openRecordingDetails(page);
    const first = await uploadAndLeave(page, "csv", CSV, "known_interval.csv");
    const second = await uploadAndLeave(page, "excel", XLSX, "known_interval.xlsx");
    await expect(pendingRows(page)).toHaveCount(2);
    await page.route(LIST_URL, failListGet);
    await ui.uploadViaDialog(page, "comtrade", COMTRADE);                            // a refresh of every list, while the list request fails
    await expect(page.locator("#pageDataPreparation")).toBeHidden();
    await expect(pendingRows(page)).toHaveCount(2);                                  // the last good list is kept, not emptied
    await expect(rowOf(page, first)).toBeVisible();
    await expect(rowOf(page, second)).toBeVisible();
    await enterRecordingDetails(page);                                               // and a retry that fails again keeps it too
    await expect(pendingRows(page)).toHaveCount(2);
    await page.unroute(LIST_URL);
    await enterRecordingDetails(page);
    await expect(pendingRows(page)).toHaveCount(2);
  });

  test("retries once per entry while the request keeps failing, never in a loop, and never refetches a list that loaded", async ({ page }) => {
    await ui.openRecordingDetails(page);
    await uploadAndLeave(page, "csv", CSV, "known_interval.csv");
    await page.route(LIST_URL, failListGet);
    const gets = countListGets(page);
    await page.reload();
    await expect(page.locator("#pageRecordingDetails")).toBeVisible();
    await ui.settle(page);
    const afterLoad = gets.n;                                                        // the page's own refresh on load (it failed)
    expect(afterLoad).toBeGreaterThanOrEqual(1);
    await page.waitForTimeout(3000);
    expect(gets.n, "no timer or loop keeps retrying while nothing is asked").toBe(afterLoad);

    await enterRecordingDetails(page);
    await ui.settle(page);
    expect(gets.n, "one retry for the first visit").toBe(afterLoad + 1);
    await enterRecordingDetails(page);
    await ui.settle(page);
    expect(gets.n, "one retry for the second visit").toBe(afterLoad + 2);

    await page.unroute(LIST_URL);
    await enterRecordingDetails(page);                                               // recovers
    await expect(pendingRows(page)).toHaveCount(1);
    const loaded = gets.n;
    for (let i = 0; i < 3; i += 1) await enterRecordingDetails(page);
    await ui.settle(page);
    expect(gets.n, "a list that loaded is not fetched again on later visits").toBe(loaded);
  });

  test("at most one retry runs at a time", async ({ page }) => {
    await ui.openRecordingDetails(page);
    await uploadAndLeave(page, "csv", CSV, "known_interval.csv");
    await page.route(LIST_URL, failListGet);
    await page.reload();
    await expect(page.locator("#pageRecordingDetails")).toBeVisible();
    await ui.settle(page);
    await page.unroute(LIST_URL);
    await page.route(LIST_URL, async (route) => {                                    // a slow, successful answer
      await new Promise((resolve) => setTimeout(resolve, 1500));
      await route.continue();
    });
    const gets = countListGets(page);
    await page.locator("#mainNavWaveformBtn").click();
    await page.locator("#mainNavRecordingDetailsBtn").click();
    await page.locator("#mainNavWaveformBtn").click();
    await page.locator("#mainNavRecordingDetailsBtn").click();                       // a second visit while the first retry is still in flight
    await expect(pendingRows(page)).toHaveCount(1);
    await ui.settle(page);
    expect(gets.n, "the second visit joins the retry already in flight").toBe(1);
  });
});

test.describe("B. targeted verification", () => {
  test("selecting a pending file asks for no Measurement Groups at all (a recording does: the control)", async ({ page }) => {
    await ui.openRecordingDetails(page);
    const converted = await ui.uploadViaDialog(page, "comtrade", COMTRADE);
    const pending = await uploadAndLeave(page, "csv", CSV, "known_interval.csv");
    await page.locator("#wwRdExpandAll").click();
    await ui.settle(page);
    const asked = [];
    page.on("request", (request) => { if (/measurement-group/i.test(request.url())) asked.push(`${request.method()} ${new URL(request.url()).pathname}`); });
    await rowOf(page, pending).click();
    await expect(page.locator("#wwRdGroupsBody")).toContainText("Complete data preparation to view groups.");
    await ui.settle(page);
    expect(asked, "selecting a pending file").toEqual([]);
    await page.locator("#wwRdPrepareDataBtn").click();                              // opening it asks for none either
    await ui.expectDataPreparationOpen(page, "known_interval.csv");
    await ui.settle(page);
    expect(asked, "opening a pending file").toEqual([]);
    await cancel(page);
    await ui.settle(page);
    expect(asked, "leaving it again").toEqual([]);
    // the control: the same observer does see the request a recording makes (otherwise "zero" would prove nothing)
    await page.locator("#wwRdExpandAll").click();
    await rowOf(page, converted).click();
    await expect(page.locator("#wwRdGroupsBody .ww-rd-group-item").first()).toBeVisible();
    expect(asked.length, "selecting a recording").toBeGreaterThan(0);
  });

  for (const width of [640, 360]) {
    test(`Needs preparation works at a ${width}px wide window: list, selection, Prepare Data, Cancel, back to the list, Remove`, async ({ page }) => {
      await page.setViewportSize({ width, height: 800 });
      const inside = async (locator, what) => {
        const box = await locator.boundingBox();
        expect(box, `${what} is on screen`).not.toBeNull();
        expect(box.x, `${what} starts inside the window`).toBeGreaterThanOrEqual(-0.5);
        expect(box.x + box.width, `${what} ends inside the window`).toBeLessThanOrEqual(width + 0.5);
      };
      const noSideScroll = async (what) => expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), `no sideways scroll: ${what}`).toBe(true);

      await ui.openRecordingDetails(page);
      const id = await ui.uploadViaDialog(page, "csv", [CSV]);
      await ui.expectDataPreparationOpen(page, "known_interval.csv");
      await noSideScroll("Data Preparation");
      await cancel(page);
      // Cancel returns to the file that was being prepared; in a narrow window that is the panel that holds Prepare Data
      await expect(page.locator("#wwRdDetailsPanel")).toBeVisible();
      await expect(page.locator("#wwRdBrowserPanel")).toBeHidden();
      await inside(page.locator("#wwRdPrepareDataBtn"), "Prepare Data");
      await noSideScroll("the file's panel");

      await page.locator("#rdBackToGroups").click();                                 // back, one panel at a time
      await expect(page.locator("#wwRdGroupsBody")).toContainText("Complete data preparation to view groups.");
      await page.locator("#rdBackToRecordings").click();
      await expect(page.locator("#wwRdBrowserPanel")).toBeVisible();
      await expect(page.locator(ui.PENDING_SECTION)).toBeVisible();
      await inside(page.locator(ui.PENDING_SECTION), "the Needs preparation section");
      await inside(rowOf(page, id), "the file's row");
      await noSideScroll("the list");

      await rowOf(page, id).click();                                                  // selecting goes straight to the panel with Prepare Data
      await expect(page.locator("#wwRdDetailsPanel")).toBeVisible();
      await inside(page.locator("#wwRdPrepareDataBtn"), "Prepare Data");
      await page.locator("#wwRdPrepareDataBtn").click();
      await ui.expectDataPreparationOpen(page, "known_interval.csv");
      await cancel(page);
      await page.locator("#rdBackToGroups").click();
      await page.locator("#rdBackToRecordings").click();

      await rowOf(page, id).locator(".ww-rd-recording-item-remove").click();         // Remove, with its confirmation, inside the window
      await expect(page.locator("#confirmOverlay")).toBeVisible();
      await inside(page.locator("#confirmRemoveBtn"), "the Remove confirmation");
      await page.locator("#confirmRemoveBtn").click();
      await expect(rowOf(page, id)).toHaveCount(0);
      await expect(page.locator(ui.PENDING_SECTION)).toHaveCount(0);
    });
  }

  test("a failed removal leaves the file listed and says so; a retry removes it; a file already gone is dropped", async ({ page }) => {
    await ui.openRecordingDetails(page);
    const csv = await uploadAndLeave(page, "csv", CSV, "known_interval.csv");
    const xlsx = await uploadAndLeave(page, "excel", XLSX, "known_interval.xlsx");

    const remove = async (id) => {
      await rowOf(page, id).locator(".ww-rd-recording-item-remove").click();
      await expect(page.locator("#confirmOverlay")).toBeVisible();
      await page.locator("#confirmRemoveBtn").click();
    };
    const asDelete = (handler) => (route) => (route.request().method() === "DELETE" ? handler(route) : route.continue());

    // the request fails
    await page.route(SOURCE_URL, asDelete((route) => route.abort()));
    await remove(csv);
    await expect(page.locator("#wwRdRemoveError")).toBeVisible();
    await expect(page.locator("#wwRdRemoveError")).toContainText("Could not");
    await expect(rowOf(page, csv)).toBeVisible();                                    // still listed
    await expect(pendingRows(page)).toHaveCount(2);
    await page.unroute(SOURCE_URL);

    // the server refuses it (an Excel file: the other removal path)
    await page.route(SOURCE_URL, asDelete((route) => route.fulfill({ status: 500, contentType: "application/json", body: JSON.stringify({ detail: { code: "internal_error", message: "x" } }) })));
    await remove(xlsx);
    await expect(page.locator("#wwRdRemoveError")).toBeVisible();
    await expect(rowOf(page, xlsx)).toBeVisible();
    await expect(pendingRows(page)).toHaveCount(2);
    await page.unroute(SOURCE_URL);

    // the retry works and clears the message
    await remove(xlsx);
    await expect(rowOf(page, xlsx)).toHaveCount(0);
    await expect(page.locator("#wwRdRemoveError")).toBeHidden();
    await expect(pendingRows(page)).toHaveCount(1);

    // already gone on the server (another tab removed it, or the workspace was reset): the page still lists it, Remove gets a 404, and the list is corrected with no error.
    // The file is really deleted on the server first (as the other tab would), so the 404 is genuine.
    const workspace = await page.evaluate(() => currentWorkspaceId());
    const gone = await page.request.delete(`http://127.0.0.1:${BACKEND_PORT}/api/v1/workspaces/${workspace}/preparation-sources/${csv}`);
    expect(gone.status()).toBe(204);
    await expect(rowOf(page, csv)).toBeVisible();                                    // the page has not noticed yet
    await remove(csv);
    await expect(rowOf(page, csv)).toHaveCount(0);
    await expect(page.locator("#wwRdRemoveError")).toBeHidden();
  });
});

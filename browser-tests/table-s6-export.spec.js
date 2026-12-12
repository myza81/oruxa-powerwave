// Table Page Redesign, Slice S6 -- the per-table export against the REAL backend: popover, request, generation status, the NATIVE download and the downloaded file's
// actual content, checked against the generator's own numbers (never against the frontend's or the backend's output).
//
// What is under test (DEC-221 Amendment 20):
//   * the Export button of every table opens a small popover (format, range, counts) and starts nothing by itself;
//   * an independent table and a synchronised table are exported with every logical column in order, Timestamp first, the exact canonical timestamps, the
//     generator's values, a blank cell where no native sample exists, the applied range or the entire table;
//   * a wide table's off-screen columns are included (the export never reads the DOM);
//   * duplicate submission is prevented, refusals and failures are shown in the existing status presentation, unrelated table controls stay usable;
//   * leaving the Table page for the Waveform, Unsynchronise and removing the table do not cancel an export (the file is still delivered); a removed recording or a
//     deleted workspace invalidates it and nothing is downloaded; the Download button can never navigate the application away.
// FIXTURES are synthetic (DEC-222). The workbook is read back with the backend's own openpyxl (an independent reader of the .xlsx container).
const fs = require("fs");
const { spawnSync } = require("child_process");
const { test, expect } = require("./support/test");
const S = require("./support/table_s5b_helpers");
const { H, A, B } = S;
const { syntheticComtrade } = require("./support/synthetic_comtrade");

const PYTHON = process.env.PW_PYTHON || "python3";
const exportButton = (page, index = 0) => H.section(page, index).locator('.ww-tp-table-toolbar [data-action="export"]');
const popover = (page, index = 0) => H.section(page, index).locator(".ww-tp-export");
const statusLine = (page, index = 0) => H.section(page, index).locator('[data-role="export-status"]');

async function openExport(page, index = 0) {
  await exportButton(page, index).click();
  await expect(popover(page, index)).toBeVisible();
  await expect(popover(page, index).locator('[data-role="export-summary"]')).toContainText("rows");
}

// Hold every export STATUS poll (not the download) until released, so the page cannot see the job finish while the test acts.
async function holdStatusPolls(page) {
  let release;
  const hold = new Promise((resolve) => { release = resolve; });
  let holding = true;
  await page.route("**/table-exports/*", async (route) => {
    if (route.request().method() === "GET" && holding) await hold;
    return route.continue();
  });
  return { release: () => { holding = false; release(); } };
}

// Choose the format and range, press Export and return the browser's native download.
async function exportNow(page, { format = "csv", scope = null, index = 0 } = {}) {
  await openExport(page, index);
  await popover(page, index).locator(`input[data-role="export-format"][value="${format}"]`).check();
  if (scope) await popover(page, index).locator(`input[data-role="export-scope"][value="${scope}"]`).check();
  await expect(popover(page, index).locator('[data-role="export-summary"]')).toContainText("rows");
  const downloading = page.waitForEvent("download");
  await popover(page, index).locator('[data-action="export-go"]').click();
  return downloading;
}

async function csvOf(download) {
  const bytes = fs.readFileSync(await download.path());
  expect(bytes.subarray(0, 3).equals(Buffer.from([0xef, 0xbb, 0xbf]))).toBe(true);        // UTF-8 byte-order mark
  const text = bytes.toString("utf8").slice(1);
  const rows = [];
  let row = [], cell = "", quoted = false;
  for (let i = 0; i < text.length; i += 1) {                                              // a small independent RFC 4180 reader
    const c = text[i];
    if (quoted) {
      if (c === '"' && text[i + 1] === '"') { cell += '"'; i += 1; } else if (c === '"') quoted = false; else cell += c;
    } else if (c === '"') quoted = true;
    else if (c === ",") { row.push(cell); cell = ""; }
    else if (c === "\r" && text[i + 1] === "\n") { row.push(cell); rows.push(row); row = []; cell = ""; i += 1; }
    else cell += c;
  }
  return rows;
}

async function xlsxOf(download) {
  const path = require("os").tmpdir() + "/s6-" + Date.now() + "-" + Math.random().toString(16).slice(2) + ".xlsx";
  await download.saveAs(path);                                                              // openpyxl reads by extension; Playwright's own copy has none
  const script = "import sys,json,openpyxl\nwb=openpyxl.load_workbook(sys.argv[1])\nt=wb['Table']\nout={'sheets':wb.sheetnames,'rows':t.max_row,'cols':t.max_column,"
    + "'head':[[c.value,c.data_type] for c in t[1]],'first':[[c.value,c.data_type] for c in t[2]]}\nprint(json.dumps(out))";
  const done = spawnSync(PYTHON, ["-c", script, path], { encoding: "utf8" });
  expect(done.status, done.stderr).toBe(0);
  return JSON.parse(done.stdout);
}

// The ISO text of an instant (ms after 2026-03-06T10:05:00.000 +08:00) with `digits` fractional digits, in plain arithmetic.
function iso(startFraction, ms, digits = 6) {
  const total = startFraction + Math.round(ms * 1000);                                      // microseconds after 10:05:00
  const seconds = Math.floor(total / 1e6);
  const micro = String(total - seconds * 1e6).padStart(6, "0").slice(0, digits);
  const clock = `10:05:${String(seconds).padStart(2, "0")}`;
  return `2026-03-06T${clock}${digits ? "." + micro : ""}+08:00`;
}

test.describe("Export popover and the independent table", () => {
  test.beforeEach(async ({ page }) => {
    await H.openTable(page, [H.SHORT]);
    await H.activate(page, ["V1", "I1"]);
    await H.waitLoaded(page);
  });

  test("the popover shows the format, the counts from the table's own metadata and starts nothing by itself", async ({ page }) => {
    const posts = [];
    page.on("request", (request) => { if (/\/table-exports$/.test(new URL(request.url()).pathname) && request.method() === "POST") posts.push(request.url()); });
    await expect(exportButton(page)).toBeEnabled();
    await expect(popover(page)).toBeHidden();
    await openExport(page);
    await expect(popover(page).locator('input[data-role="export-format"][value="csv"]')).toBeChecked();
    await expect(popover(page).locator('[data-role="export-range-group"]')).toBeHidden();                       // no range applied: one line, not two choices
    await expect(popover(page).locator('[data-role="export-entire-line"]')).toHaveText("Entire table");
    await expect(popover(page).locator('[data-role="export-summary"]')).toHaveText("10,001 rows · 2 channels");
    await expect(popover(page).locator('[data-role="export-hint"]')).toBeHidden();
    await popover(page).locator('input[data-role="export-format"][value="xlsx"]').check();
    await expect(popover(page).locator('[data-role="export-hint"]')).toHaveText("Use CSV for full numerical precision.");
    await page.keyboard.press("Escape");
    await expect(popover(page)).toBeHidden();
    await expect(exportButton(page)).toBeFocused();
    expect(posts).toHaveLength(0);
    // the toolbar order is unchanged: Export stays beside Go to Time at the right
    const boxes = await H.section(page).evaluate((el) => {
      const rect = (selector) => el.querySelector(selector).getBoundingClientRect();
      return { goto: rect('[data-action="goto"]'), export: rect('[data-action="export"]') };
    });
    expect(boxes.goto.x).toBeLessThan(boxes.export.x);
  });

  test("CSV of the entire table: BOM, header, every row, exact timestamps and the generator's values", async ({ page }) => {
    const download = await exportNow(page, { format: "csv" });
    expect(download.suggestedFilename()).toBe("STN_A_20260306-100500_table.csv");
    const rows = await csvOf(download);
    expect(rows[0]).toEqual(["Timestamp (Asia/Kuala_Lumpur)", "V1 (kV) — STN_A", "I1 (A) — STN_A"]);
    expect(rows).toHaveLength(10_002);                                                                        // header + 10,001 native rows
    expect(rows[1][0]).toBe(iso(123456, 0));                                                                   // 10:05:00.123456 (+08:00): the recording's own start
    expect(rows[2][0]).toBe(iso(123456, 0.2));                                                                 // 5 kHz: 200 us later
    expect(rows[10_001][0]).toBe(iso(123456, 2000));
    for (const r of [0, 1, 2, 7, 2500, 10_000]) {
      expect(Number(rows[r + 1][1])).toBeCloseTo(S.sine(r, 5000, 100, 50), 9);
      expect(Number(rows[r + 1][2])).toBeCloseTo(S.sine(r, 5000, 50, 50), 9);
    }
    await expect(statusLine(page)).toContainText("Export ready");
    await expect(statusLine(page).locator('[data-action="export-download"]')).toBeVisible();
    await expect(statusLine(page)).toHaveText(/^Export ready: \S+ · 10,001 rows · 2 channels\. If the download didn’t start, click Download\./);
  });

  test("the applied time range is exported, inclusive of both bounds, and the other scope is the entire table", async ({ page }) => {
    await page.locator('.ww-tp-table-toolbar [data-role="from"]').fill("2026-03-06 10:05:00.124456");
    await page.locator('.ww-tp-table-toolbar [data-role="to"]').fill("2026-03-06 10:05:00.130456");
    await page.locator('.ww-tp-table-toolbar [data-action="apply"]').click();
    await expect(H.section(page)).toHaveAttribute("data-time-filter", "applied");
    await openExport(page);
    await expect(popover(page).locator('[data-role="export-range-group"]')).toBeVisible();
    await expect(popover(page).locator('input[data-role="export-scope"][value="applied"]')).toBeChecked();      // the default is the applied range
    await expect(popover(page).locator('[data-role="export-applied-text"]')).toHaveText("Applied time range — 31 rows");
    await expect(popover(page).locator('[data-role="export-entire-text"]')).toHaveText("Entire table — 10,001 rows");
    await page.keyboard.press("Escape");
    const rows = await csvOf(await exportNow(page, { format: "csv", scope: "applied" }));
    expect(rows).toHaveLength(32);
    expect(rows[1][0]).toBe(iso(123456, 1)); expect(rows[31][0]).toBe(iso(123456, 7));                         // both bounds included, nothing added
    await statusLine(page).locator('[data-action="export-dismiss"]').click();
    const entire = await csvOf(await exportNow(page, { format: "csv", scope: "entire" }));
    expect(entire).toHaveLength(10_002);
  });

  test("Excel: text timestamps, numeric values, the export-information sheet; the XLSX precision note is shown", async ({ page }) => {
    const download = await exportNow(page, { format: "xlsx" });
    expect(download.suggestedFilename()).toBe("STN_A_20260306-100500_table.xlsx");
    const info = await xlsxOf(download);
    expect(info.sheets).toEqual(["Table", "Export information"]);
    expect(info.rows).toBe(10_002); expect(info.cols).toBe(3);
    expect(info.head[0]).toEqual(["Timestamp (Asia/Kuala_Lumpur)", "s"]);
    expect(info.first[0]).toEqual([iso(123456, 0), "s"]);                                                      // a text cell, never an Excel serial date
    expect(info.first[1][1]).toBe("n"); expect(info.first[2][1]).toBe("n");
  });

  test("a second click cannot submit twice; unrelated table controls stay usable while the export is generated", async ({ page }) => {
    const posts = [];
    page.on("request", (request) => { if (/\/table-exports$/.test(new URL(request.url()).pathname) && request.method() === "POST") posts.push(1); });
    let release;
    const hold = new Promise((resolve) => { release = resolve; });
    await page.route("**/table-exports", async (route) => {
      if (route.request().method() !== "POST") return route.continue();
      await hold;
      return route.continue();
    });
    await openExport(page);
    await popover(page).locator('[data-action="export-go"]').click();
    await expect(statusLine(page)).toContainText("Starting export");
    await expect(exportButton(page)).toBeDisabled();                                                          // no second submission is possible
    await expect(popover(page)).toBeHidden();
    // the rest of the table keeps working while the request is pending
    await page.locator('.ww-tp-table-toolbar [data-role="from"]').fill("2026-03-06 10:05:00.124456");
    await page.locator('.ww-tp-table-toolbar [data-role="to"]').fill("2026-03-06 10:05:00.130456");
    await page.locator('.ww-tp-table-toolbar [data-action="apply"]').click();
    await expect(H.section(page)).toHaveAttribute("data-time-filter", "applied");
    const downloading = page.waitForEvent("download");
    release();
    const download = await downloading;
    expect((await csvOf(download))).toHaveLength(10_002);                                                     // the snapshot was taken at the click: the later filter is not in the file
    expect(posts).toHaveLength(1);
    await expect(exportButton(page)).toBeEnabled();
  });

  test("a refusal from the server is shown in the status line and nothing is downloaded", async ({ page }) => {
    await page.route("**/table-exports", (route) => route.request().method() === "POST"
      ? route.fulfill({ status: 503, contentType: "application/json", headers: { "Retry-After": "10" },
        body: JSON.stringify({ detail: { code: "table_export_busy", message: "Another export is being generated. Try again when it has finished.", details: { retry_after_s: 10 } } }) })
      : route.continue());
    await openExport(page);
    await popover(page).locator('[data-action="export-go"]').click();
    await expect(statusLine(page)).toContainText("Another export is being generated");
    await expect(statusLine(page)).toContainText("10 s");
    await expect(statusLine(page)).toHaveAttribute("data-kind", "error");
    await expect(exportButton(page)).toBeEnabled();
    await statusLine(page).locator('[data-action="export-dismiss"]').click();
    await expect(statusLine(page)).toBeHidden();
  });

  test("a range with no samples cannot be exported and says why", async ({ page }) => {
    await page.locator('.ww-tp-table-toolbar [data-role="from"]').fill("2026-03-06 10:05:00.123500");
    await page.locator('.ww-tp-table-toolbar [data-role="to"]').fill("2026-03-06 10:05:00.123600");
    await page.locator('.ww-tp-table-toolbar [data-action="apply"]').click();
    await expect(H.section(page)).toHaveAttribute("data-time-filter", "applied");
    await openExport(page).catch(() => {});
    await expect(popover(page).locator('[data-role="export-error"]')).toContainText("nothing to export");
    await expect(popover(page).locator('[data-action="export-go"]')).toBeDisabled();
  });

  test("leaving the Table page for the Waveform and coming back does not cancel the export; the file still arrives", async ({ page }) => {
    const gate = await holdStatusPolls(page);
    await openExport(page);
    await popover(page).locator('[data-action="export-go"]').click();
    await expect(statusLine(page)).toContainText(/Generating|Starting/);
    await page.locator("#mainNavWaveformBtn").click();
    await expect(page.locator("#pageTable")).toBeHidden();                                                     // really away from the Table page
    await page.waitForTimeout(1500);                                                                           // the job completes on the server meanwhile
    await page.locator("#mainNavTablePageBtn").click();
    await expect(page.locator("#pageTable")).toBeVisible();
    const downloading = page.waitForEvent("download");
    gate.release();
    expect(await csvOf(await downloading)).toHaveLength(10_002);
    await expect(statusLine(page)).toContainText("Export ready");
  });

  test("the Download button repeats the download without leaving the application, and stops being offered when the link is used up", async ({ page }) => {
    await exportNow(page, { format: "csv" });                                                                  // the automatic download is the first redemption
    const url = page.url();
    for (let again = 0; again < 2; again += 1) {
      const next = page.waitForEvent("download");
      await statusLine(page).locator('[data-action="export-download"]').click();
      expect(await csvOf(await next)).toHaveLength(10_002);
      expect(page.url()).toBe(url);
      await expect(page.locator("#pageTable")).toBeVisible();
    }
    await expect(statusLine(page).locator('[data-action="export-download"]')).toBeHidden();                   // three redemptions: the server's limit
    await expect(statusLine(page)).toContainText("export again");
  });

  test("a Download link that is no longer valid cannot replace the application's page", async ({ page }) => {
    await exportNow(page, { format: "csv" });
    const url = page.url();
    await page.evaluate(async () => {                                                                          // the server forgets the export (as after an expiry)
      const job = wwTpExportSnapshot(document.querySelector("#wwTpWorkspace > section.ww-tp-table").getAttribute("data-table-id")).job;
      await fetch(apiBaseUrl() + "/api/v1/workspaces/" + encodeURIComponent(currentWorkspaceId()) + "/table-exports/" + job.id, { method: "DELETE" });
    });
    const downloading = page.waitForEvent("download", { timeout: 2500 }).then(() => "downloaded", () => "none");
    await statusLine(page).locator('[data-action="export-download"]').click();
    expect(await downloading).toBe("none");
    expect(page.url()).toBe(url);
    await expect(page.locator("#pageTable")).toBeVisible();                                                    // the 404 landed in the hidden frame, not in the page
    await expect(H.section(page).locator(".ww-tp-table-toolbar")).toBeVisible();
  });

  test("a removed recording invalidates the export and nothing is downloaded", async ({ page }) => {
    const gate = await holdStatusPolls(page);
    await openExport(page);
    await popover(page).locator('[data-action="export-go"]').click();
    await expect(statusLine(page)).toContainText(/Generating|Starting/);
    await page.waitForTimeout(1500);                                                                           // the job completes on the server while the poll is held
    const removal = await page.evaluate(async () => {
      const base = apiBaseUrl() + "/api/v1/workspaces/" + encodeURIComponent(currentWorkspaceId());
      const list = await (await fetch(base + "/sources")).json();
      return (await fetch(base + "/sources/" + list[0].source_id, { method: "DELETE" })).status;
    });
    expect(removal).toBe(204);
    const downloading = page.waitForEvent("download", { timeout: 2500 }).then(() => "downloaded", () => "none");
    gate.release();
    await expect(statusLine(page)).toContainText(/removed|no longer|changed/i);
    await expect(statusLine(page).locator('[data-action="export-download"]')).toBeHidden();
    expect(await downloading).toBe("none");
  });

  test("a workspace deleted while the export is pending is reported and nothing is downloaded", async ({ page }) => {
    const gate = await holdStatusPolls(page);
    await openExport(page);
    await popover(page).locator('[data-action="export-go"]').click();
    await expect(statusLine(page)).toContainText(/Generating|Starting/);
    await page.waitForTimeout(1500);
    const status = await page.evaluate(async () => (await fetch(apiBaseUrl() + "/api/v1/workspaces/" + encodeURIComponent(currentWorkspaceId()), { method: "DELETE" })).status);
    expect([200, 204]).toContain(status);
    const downloading = page.waitForEvent("download", { timeout: 2500 }).then(() => "downloaded", () => "none");
    gate.release();
    await expect(statusLine(page)).toContainText(/removed|no longer|changed/i);
    expect(await downloading).toBe("none");
  });
});

test.describe("Wide table and synchronised table", () => {
  test("every logical column is exported, including those outside the rendered window", async ({ page }) => {
    const names = Array.from({ length: 60 }, (_, i) => `C${String(i).padStart(2, "0")}`);
    const channels = names.map((name, i) => ({ name, unit: "A", phase: "A", amplitude: 10 + i, frequencyHz: 50 }));
    await page.setViewportSize(H.WIDE);
    await H.routeConfigWithTablePage(page);
    await page.goto("/index.html");
    const { cfg, dat } = syntheticComtrade({ station: "STN_W", date: "06/03/2026", startClock: "10:05:00.000000", triggerClock: "10:05:00.000000", rateHz: 1000, durationS: 1, channels, digital: [] });
    await page.locator("#wwRdUploadBtn").first().click();
    await page.locator("#uploadModalFile_0").setInputFiles({ name: "w.cfg", mimeType: "application/octet-stream", buffer: cfg });
    await page.locator("#uploadModalFile_1").setInputFiles({ name: "w.dat", mimeType: "application/octet-stream", buffer: dat });
    await page.locator("#uploadModalSubmitBtn").click();
    await page.locator("#uploadModalOverlay").waitFor({ state: "hidden" });
    await page.locator("#mainNavTablePageBtn").click();
    await page.locator("#wwTpSidebar [data-hcg-expand='all']").click();
    await H.activate(page, names);
    await H.waitLoaded(page);
    const state = await page.evaluate(() => wwTpGridState(document.querySelector("#wwTpWorkspace > section.ww-tp-table").getAttribute("data-table-id")));
    expect(state.columns).toBe(60);
    expect(state.renderedColumns).toBeLessThan(60);                                                           // the grid draws only a run of them (OP-F1A)
    const rows = await csvOf(await exportNow(page, { format: "csv" }));
    expect(rows[0]).toHaveLength(61);
    expect(rows[0].slice(1).map((h) => h.split(" (")[0])).toEqual(names);                                      // all of them, in the table's own order
    expect(rows).toHaveLength(1002);
  });

  test("a synchronised table is exported as its union: blank cells where a recording has no native sample", async ({ page }) => {
    await H.openTable(page, [A, B]);
    await S.activateChannels(page, ["V1"], 0);
    await S.activateChannels(page, ["V1"], 1);
    await H.waitLoaded(page, 0);
    await H.waitLoaded(page, 1);
    await S.syncBtn(page).click();
    await expect(S.syncTable(page)).toBeVisible();
    await expect(S.syncTable(page)).toHaveAttribute("data-state", "ready");
    const rows = await csvOf(await exportNow(page, { format: "csv" }));
    const union = S.unionAB();
    expect(rows[0][0]).toBe("Timestamp (Asia/Kuala_Lumpur)");
    expect(rows[0].slice(1)).toEqual(["V1 (kV) — STN_A", "V1 (kV) — STN_B"]);
    expect(rows).toHaveLength(union.length + 1);
    for (const r of [0, 1, 2, 3, 500, 501, 1000, 1500, union.length - 1]) {
      const u = union[r];
      const seconds = Math.floor(u.t / 1000);
      expect(rows[r + 1][0]).toBe(`2026-03-06T10:05:${String(seconds).padStart(2, "0")}.${String(u.t % 1000).padStart(3, "0")}+08:00`);      // three digits: the fewest that write every key
      if (u.a === null) expect(rows[r + 1][1]).toBe(""); else expect(Number(rows[r + 1][1])).toBeCloseTo(S.sine(u.a, 1000, 100, 50), 9);
      if (u.b === null) expect(rows[r + 1][2]).toBe(""); else expect(Number(rows[r + 1][2])).toBeCloseTo(S.sine(u.b, 500, 100, 50), 9);
    }
    expect(rows.slice(1).some((row) => row[1] === "")).toBe(true);                                             // B-only rows: A has no native sample there
    expect(rows.slice(1).some((row) => row[2] === "")).toBe(true);
  });

  test("Unsynchronise while the export is being generated does not cancel it: the union file is still delivered", async ({ page }) => {
    await H.openTable(page, [A, B]);
    await S.activateChannels(page, ["V1"], 0);
    await S.activateChannels(page, ["V1"], 1);
    await H.waitLoaded(page, 0);
    await H.waitLoaded(page, 1);
    await S.syncBtn(page).click();
    await expect(S.syncTable(page)).toHaveAttribute("data-state", "ready");
    const gate = await holdStatusPolls(page);
    await openExport(page);
    await popover(page).locator('[data-action="export-go"]').click();
    await expect(statusLine(page)).toContainText(/Generating|Starting/);
    await S.syncBtn(page).click();                                                                             // Unsynchronise: the synchronised table is removed from the page
    await expect(S.syncTable(page)).toHaveCount(0);
    await expect(S.visible(page)).toHaveCount(2);
    await page.waitForTimeout(1500);
    const downloading = page.waitForEvent("download");
    gate.release();
    const rows = await csvOf(await downloading);
    expect(rows).toHaveLength(S.unionAB().length + 1);                                                         // the snapshot taken when Export was confirmed: the union
    expect(rows[0].slice(1)).toEqual(["V1 (kV) — STN_A", "V1 (kV) — STN_B"]);
    await expect(page.locator(".ww-tp-export-status:not([hidden])")).toContainText("Export ready");           // reported in a table that is still on screen
  });
});

// ---- S6 closure: the status while a workbook is finalised, the app's own "Start new workspace", presentation-only removal -----------------------------------------

const LONG = { station: "STN_L", date: "06/03/2026", clock: "10:07:00.000000", file: "long", rateHz: 20000, durationS: 20 };       // 400,001 rows: a workbook that takes a while

// The app's own reset. The old "Start new workspace" button no longer exists (UX-3), but the function the dialog calls and the dialog itself do: this confirms,
// then waits for the DELETE of the old workspace and for the identity to be replaced.
async function startNewWorkspaceThroughDialog(page) {
  const oldId = await page.evaluate(() => currentWorkspaceId());
  await page.evaluate(() => startNewWorkspace());
  await expect(page.locator("#newWorkspaceConfirmOverlay")).toBeVisible();
  const deleted = page.waitForResponse((response) => response.request().method() === "DELETE" && new URL(response.url()).pathname === "/api/v1/workspaces/" + oldId);
  await page.locator("#newWorkspaceConfirmStartBtn").click();
  expect([200, 204]).toContain((await deleted).status());
  await expect.poll(() => page.evaluate(() => currentWorkspaceId())).not.toBe(oldId);
  return oldId;
}

async function reopenTableInNewWorkspace(page, item = H.SHORT) {
  await page.locator("#mainNavRecordingDetailsBtn").click();
  await expect(page.locator("#wwRdRecordingList .ww-rd-recording-item")).toHaveCount(0);                      // the old workspace's recordings are gone before the new one is counted
  await H.upload(page, item);
  await page.locator("#mainNavTablePageBtn").click();
  await expect(page.locator("#pageTable")).toBeVisible();
  await page.locator("#wwTpSidebar [data-hcg-expand='all']").click();
  await H.activate(page, ["V1", "I1"]);
  await H.waitLoaded(page);
}

function trackExportRequests(page) {
  const seen = { urls: [], session: null };
  page.on("request", (request) => {
    if (/\/table-exports/.test(request.url())) {
      seen.urls.push(request.method() + " " + request.url());
      seen.session = seen.session || request.headers()["x-powerwave-session"] || null;
    }
  });
  return seen;
}

// A server-side read as the page that started the export (its page-session header), outside the page's own fetch wrapper.
async function serverView(page, seen, url) {
  const response = await page.request.get(url, { headers: { "X-Powerwave-Session": seen.session }, failOnStatusCode: false });
  let body = null;
  try { body = await response.json(); } catch (error) { /* a download or an empty body */ }
  return { status: response.status(), body };
}

const tableIdOf = (page, index = 0) => page.locator("#wwTpWorkspace > section.ww-tp-table").nth(index).getAttribute("data-table-id");

test.describe("Status while finalising, workspace reset and presentation-only removal", () => {
  test.beforeEach(async ({ page }) => {
    await H.openTable(page, [H.SHORT]);
    await H.activate(page, ["V1", "I1"]);
    await H.waitLoaded(page);
  });

  for (const format of ["xlsx", "csv"]) {
    test(`${format}: when every row is written the status says Finalising, never 100 % or ready, and Download appears only with the finished file`, async ({ page }) => {
      let polls = 0;
      let proceed;
      const gate = new Promise((resolve) => { proceed = resolve; });
      await page.route("**/table-exports/*", async (route) => {
        if (route.request().method() !== "GET") return route.continue();
        polls += 1;
        if (polls > 2) { await gate; return route.continue(); }
        const real = await route.fetch();                                                                       // the real job, made to look like one that is not finished
        const job = await real.json();
        return route.fulfill({ response: real, json: { ...job, status: "generating", rows_written: polls === 1 ? job.rows_total - 1 : job.rows_total,
          download_path: null, downloads_left: null, ticket_expires_in_s: null, size: null } });
      });
      await openExport(page);
      await popover(page).locator(`input[data-role="export-format"][value="${format}"]`).check();
      await expect(popover(page).locator('[data-role="export-summary"]')).toContainText("rows");
      await popover(page).locator('[data-action="export-go"]').click();
      await expect(statusLine(page)).toContainText("Generating file… 99% (10,000 of 10,001 rows)");              // rows still being processed: a percentage, never 100
      await expect(statusLine(page)).toContainText(format === "xlsx" ? "Finalising Excel file…" : "Finalising CSV file…");
      await expect(statusLine(page)).not.toContainText(/100\s*%|ready/i);
      await expect(statusLine(page).locator('[data-action="export-download"]')).toBeHidden();                   // the file is not offered before the server says it is complete
      await expect(H.section(page)).toHaveAttribute("data-export-phase", "generating");
      const downloading = page.waitForEvent("download");
      proceed();
      await downloading;                                                                                       // "ready" -> the download is handed to the browser
      await expect(statusLine(page)).toContainText("Export ready");
      await expect(statusLine(page)).toContainText("The download was started");                                // handed over; the application never claims it was saved
      await expect(H.section(page)).toHaveAttribute("data-export-phase", "ready");
    });
  }

  test("an export that is ready but not yet downloaded is removed by the app's own Start new workspace; nothing stale appears in the new workspace", async ({ page }) => {
    const seen = trackExportRequests(page);
    const gate = await holdStatusPolls(page);
    await openExport(page);
    await popover(page).locator('[data-action="export-go"]').click();
    await expect(statusLine(page)).toContainText(/Generating|Starting/);
    await page.waitForTimeout(1500);                                                                            // the job completes on the server while the page's poll is held
    const job = await page.evaluate(() => {
      const snapshot = wwTpExportSnapshot(document.querySelector("#wwTpWorkspace > section.ww-tp-table").getAttribute("data-table-id"));
      return { id: snapshot.job.id, workspace: snapshot.workspaceId, api: apiBaseUrl() };
    });
    const status = job.api + "/api/v1/workspaces/" + encodeURIComponent(job.workspace) + "/table-exports/" + job.id;
    const ready = await serverView(page, seen, status);
    expect(ready.status).toBe(200);
    expect(ready.body.status).toBe("ready");
    const ticketUrl = job.api + ready.body.download_path;                                                       // never written to a file or a log: it is only used below
    const oldId = await startNewWorkspaceThroughDialog(page);
    expect(oldId).toBe(job.workspace);
    const newId = await page.evaluate(() => currentWorkspaceId());
    seen.urls.length = 0;
    expect((await serverView(page, seen, ticketUrl)).status).toBe(404);                                         // the ticket no longer exists
    const after = await serverView(page, seen, status);
    expect(after.status).toBe(200);
    expect(after.body.status).toBe("invalidated");                                                              // the file of the old workspace is gone
    expect(after.body.download_path).toBeNull();
    expect(await page.evaluate(() => wwTpExportStates.size)).toBe(0);                                           // no table, no export state in the page
    await reopenTableInNewWorkspace(page);
    await expect(statusLine(page)).toBeHidden();
    await expect(exportButton(page)).toBeEnabled();
    const downloading = page.waitForEvent("download", { timeout: 3000 }).then(() => "downloaded", () => "none");
    gate.release();
    await page.waitForTimeout(2500);                                                                            // every timer the old export could still have had has fired by now
    expect(await downloading).toBe("none");
    await expect(statusLine(page)).toBeHidden();
    expect(await page.evaluate((id) => wwTpExportSnapshot(id).phase, await tableIdOf(page))).toBe("idle");
    expect(seen.urls.filter((url) => url.includes("/workspaces/" + encodeURIComponent(newId) + "/table-exports") && !url.includes("/validate")),
      "no export request ever targets the new workspace").toEqual([]);
  });

  test("an export that was delivered keeps a link-expiry timer; after Start new workspace that timer must say nothing in the new workspace", async ({ page }) => {
    const seen = trackExportRequests(page);
    await page.route("**/table-exports/*", async (route) => {                                                   // the ticket is shown as living 9 s, so its expiry timer is still pending
      if (route.request().method() !== "GET") return route.continue();
      const real = await route.fetch();
      const json = await real.json();
      if (json.status === "ready") json.ticket_expires_in_s = 9;
      return route.fulfill({ response: real, json });
    });
    await exportNow(page, { format: "csv" });
    await expect(statusLine(page)).toContainText("Export ready");
    const readyAt = Date.now();
    await startNewWorkspaceThroughDialog(page);
    const newId = await page.evaluate(() => currentWorkspaceId());
    seen.urls.length = 0;
    await reopenTableInNewWorkspace(page);
    await page.waitForTimeout(Math.max(0, 11_500 - (Date.now() - readyAt)));                                    // well past the old export's expiry
    await expect(statusLine(page)).toBeHidden();                                                                // no "The download link expired" in a workspace that never had the export
    expect(await page.evaluate((id) => wwTpExportSnapshot(id).phase, await tableIdOf(page))).toBe("idle");
    expect(seen.urls.filter((url) => url.includes("/workspaces/" + encodeURIComponent(newId) + "/table-exports") && !url.includes("/validate"))).toEqual([]);
  });

  test("an export that is still being generated is aborted by the app's own Start new workspace: no file, no download, no state in the new workspace", async ({ page }) => {
    test.setTimeout(240_000);
    await page.locator("#mainNavRecordingDetailsBtn").click();
    await H.upload(page, LONG);
    await page.locator("#mainNavTablePageBtn").click();
    await expect(page.locator("#pageTable")).toBeVisible();
    await H.activate(page, ["V1", "V2", "I1"], 1);                                                              // the long recording is the second source
    await H.waitLoaded(page, 1);
    const seen = trackExportRequests(page);
    await openExport(page, 1);
    await popover(page, 1).locator('input[data-role="export-format"][value="xlsx"]').check();
    await expect(popover(page, 1).locator('[data-role="export-summary"]')).toContainText("rows");
    await popover(page, 1).locator('[data-action="export-go"]').click();
    await expect(statusLine(page, 1)).toContainText(/Generating file… [1-9]\d?%/, { timeout: 60_000 });          // genuinely mid-generation
    const job = await page.evaluate(() => {
      const section = [...document.querySelectorAll("#wwTpWorkspace > section.ww-tp-table")].find((el) => wwTpExportSnapshot(el.getAttribute("data-table-id")).job);
      const snapshot = wwTpExportSnapshot(section.getAttribute("data-table-id"));
      return { id: snapshot.job.id, workspace: snapshot.workspaceId, api: apiBaseUrl(), written: snapshot.job.rows_written, total: snapshot.job.rows_total };
    });
    expect(job.written).toBeLessThan(job.total);
    const status = job.api + "/api/v1/workspaces/" + encodeURIComponent(job.workspace) + "/table-exports/" + job.id;
    let downloaded = false;
    page.on("download", () => { downloaded = true; });
    await startNewWorkspaceThroughDialog(page);
    const newId = await page.evaluate(() => currentWorkspaceId());
    seen.urls.length = 0;
    await expect.poll(async () => (await serverView(page, seen, status)).body.status, { timeout: 60_000, intervals: [250] }).toBe("invalidated");   // aborted, not finished
    expect((await serverView(page, seen, status)).body.download_path).toBeNull();
    await reopenTableInNewWorkspace(page);
    await page.waitForTimeout(2500);
    await expect(statusLine(page)).toBeHidden();
    expect(downloaded).toBe(false);
    expect(await page.evaluate(() => wwTpExportStates.size)).toBe(1);                                           // the new table's own, idle, state
    expect(seen.urls.filter((url) => url.includes("/workspaces/" + encodeURIComponent(newId) + "/table-exports") && !url.includes("/validate"))).toEqual([]);
  });

  test("removing the table through presentation alone (deselecting its channels) does not invalidate the export: the file of the snapshot is still delivered", async ({ page }) => {
    const gate = await holdStatusPolls(page);
    await openExport(page);
    await popover(page).locator('[data-action="export-go"]').click();
    await expect(statusLine(page)).toContainText(/Generating|Starting/);
    await page.waitForTimeout(1500);
    await H.activate(page, ["V1", "I1"]);                                                                       // the rows are toggles: both channels off -> the table leaves the page
    await expect(page.locator("#wwTpWorkspace > section.ww-tp-table")).toHaveCount(0);
    const downloading = page.waitForEvent("download");
    gate.release();
    const rows = await csvOf(await downloading);
    expect(rows[0]).toEqual(["Timestamp (Asia/Kuala_Lumpur)", "V1 (kV) — STN_A", "I1 (A) — STN_A"]);          // the snapshot taken at the click, not what is on screen now
    expect(rows).toHaveLength(10_002);
  });
});

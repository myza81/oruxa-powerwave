// D3-UAT-001 asynchronous lifecycle (owner authorisation after the Codex re-review of 4b36d43e). Independent of request cancellation: no reset is used
// as the invalidator; the race is set up with page.route timing alone, or (for the convert case) with a reset AFTER the POST has been read, so the
// test never relies on the GET AbortController. Everything that drives the workflow is clicked (upload, selection, Prepare Data, Cancel, Convert).
// The only non-click action is one evaluate() of the still-wired startNewWorkspace() lifecycle function (UX-3 removed the clickable trigger). Fixtures
// are synthetic (DEC-222).
//
// One failing-first test per defect. Each test is designed to fail at the DEFECT assertion on the pre-fix code, not a setup error:
//   * refresh_failure_ordering       -- defect 1: older refresh succeeds, newer refresh fails on the preparation-list; pre-fix drops the older success.
//   * renderer_isolation             -- defect 2: older render parked at its first await; newer refresh completes with an added recording; pre-fix the
//                                       older render's stale sources parameter rewrites the sidebar and the newer recording vanishes.
//   * open_preparation_isolation     -- defect 3a: X's GET held, cancel, select and open Y; release X. Pre-fix X clobbers Y's filename and preview.
//   * convert_isolation_cross_ws     -- defect 3b: X-convert POST released after a reset to workspace B; pre-fix B navigates to Waveform.
const path = require("path");
const { test, expect } = require("./support/test");
const ui = require("./support/prep_entry_ui");

test.describe.configure({ timeout: 180000 });

const CSV = path.join(ui.PREP_FIXTURES, "known_interval.csv");
const XLSX = path.join(ui.PREP_FIXTURES, "known_interval.xlsx");
const COMTRADE = [path.join(ui.COMTRADE_FIXTURES, "compliance_smoke_three_phase.cfg"), path.join(ui.COMTRADE_FIXTURES, "compliance_smoke_three_phase.dat")];

const LIST_URL = /\/api\/v1\/workspaces\/[^/]+\/preparation-sources$/;
const SOURCES_URL = /\/api\/v1\/workspaces\/[^/]+\/sources$/;
const PREP_ONE_URL = /\/api\/v1\/workspaces\/[^/]+\/preparation-sources\/[^/]+$/;
const CONVERT_URL = /\/api\/v1\/workspaces\/[^/]+\/preparation-sources\/[^/]+\/convert$/;

const pendingRows = (page) => page.locator(ui.PENDING_ROW);
const cancel = (page) => page.locator("#wwDataPrepBackBtn").click();

function workspaceIdOfUrl(url) {
  const m = new URL(url).pathname.match(/\/workspaces\/([^/]+)\//);
  return m ? m[1] : null;
}

async function currentWorkspaceOnScreen(page) {
  return (await page.locator("#statusBarWorkspaceId").innerText()).trim();
}

// Lifecycle operation shortcut: UX-3 removed the clickable trigger for the whole-workspace reset. Precedent: prep-entry-hardening.spec.js B.3 reads
// currentWorkspaceId() through evaluate() for the analogous lifecycle-only setup step. The reset's confirmation modal, handler and whole lifecycle itself
// are untouched; only the entry point UX-3 retired is reinstated.
async function startNewWorkspaceViaUxThreeLeftover(page, previousWorkspaceId) {
  await page.evaluate(() => startNewWorkspace());
  const overlay = page.locator("#newWorkspaceConfirmOverlay");
  if (await overlay.isVisible().catch(() => false)) {
    await page.locator("#newWorkspaceConfirmStartBtn").click();
  }
  await expect.poll(async () => (await page.locator("#statusBarWorkspaceId").innerText()).trim(), { timeout: 15000 }).not.toBe(previousWorkspaceId);
  // Caller asserts which page is visible after reset; the lifecycle operation itself does not navigate.
}

async function uploadPendingAndReturn(page, format, file, filename) {
  const id = await ui.uploadViaDialog(page, format, [file]);
  await ui.expectDataPreparationOpen(page, filename);
  await cancel(page);
  await expect(page.locator("#pageRecordingDetails")).toBeVisible();
  return id;
}

test.describe("D3-UAT-001 asynchronous lifecycle", () => {
  test("defect 1 (refresh failure ordering): a newer refresh failing on the preparation-list does not drop an older refresh's success", async ({ page }) => {
    // Seed workspace A with one pending file so refresh #1's preparation-list has something to show.
    await ui.openRecordingDetails(page);
    const pending = await uploadPendingAndReturn(page, "csv", CSV, "known_interval.csv");
    const workspaceId = await currentWorkspaceOnScreen(page);

    // Hold ONLY refresh #1's preparation-list GET for A; fault refresh #2's preparation-list GET with 500. Both are same workspace.
    let heldFirst = null;
    let firstSeen = false;
    const firstHeld = new Promise((resolve) => {
      page.route(LIST_URL, async (route) => {
        if (route.request().method() !== "GET") return route.continue();
        if (workspaceIdOfUrl(route.request().url()) !== workspaceId) return route.continue();
        if (!firstSeen) {
          firstSeen = true;
          const response = await route.fetch();
          heldFirst = { route, response };
          resolve();
          return;
        }
        // refresh #2 and later -- fault with a 500 so preparationSources === null, without touching cancellation
        await route.fulfill({ status: 500, contentType: "application/json", body: JSON.stringify({ detail: { code: "internal", message: "x" } }) });
      });
    });

    // Reload triggers refresh #1 (wwRdOnPageEntered: wwRdState.sources starts null).
    await page.reload();
    await expect(page.locator("#pageRecordingDetails")).toBeVisible();
    await firstHeld;

    // wwRdState.sources is still null while #1 is parked at the second await, so a second entry to Recording Details fires refresh #2.
    await page.locator("#mainNavWaveformBtn").click();
    await page.locator("#mainNavRecordingDetailsBtn").click();
    await expect(page.locator("#pageRecordingDetails")).toBeVisible();
    // Wait until refresh #2's preparation-list GET actually landed (the 500).
    await page.waitForResponse((r) => r.request().method() === "GET" && LIST_URL.test(r.url()) && r.status() === 500, { timeout: 10000 });

    // Release refresh #1 now (older success, newer failure already applied).
    await heldFirst.route.fulfill({ response: heldFirst.response });
    await ui.settle(page);

    // The older refresh's SUCCESS must land: the pending file is visible.
    await expect(page.locator(`${ui.PENDING_ROW}[data-source-id="${pending}"]`), "the older success must land because the newer failure must not shadow it").toBeVisible();
    await expect(pendingRows(page)).toHaveCount(1);
  });

  test("defect 2 (renderer isolation): a newer render that includes a new recording must not be erased by an older render still in progress", async ({ page }) => {
    // Seed workspace with one COMTRADE recording so the first render has a non-empty sources set.
    await ui.openRecordingDetails(page);
    const first = await ui.uploadViaDialog(page, "comtrade", COMTRADE);
    const workspaceId = await currentWorkspaceOnScreen(page);
    await page.locator("#mainNavWaveformBtn").click();
    await expect(page.locator(`#channelGroups [data-source-id="${first}"]`), "the first recording is on the sidebar before the race").not.toHaveCount(0, { timeout: 10000 });

    // Hold ONLY the FIRST synchronization/sources GET after this point; let every later one through unchanged.
    const SYNC_SOURCES = /\/api\/v1\/workspaces\/[^/]+\/synchronization\/sources$/;
    let heldSync = null;
    let seen = false;
    const syncHeld = new Promise((resolve) => {
      page.route(SYNC_SOURCES, async (route) => {
        if (route.request().method() !== "GET") return route.continue();
        if (workspaceIdOfUrl(route.request().url()) !== workspaceId) return route.continue();
        if (!seen) {
          seen = true;
          const response = await route.fetch();
          heldSync = { route, response };
          resolve();
          return;
        }
        return route.continue();
      });
    });

    // Trigger the OLDER render through refreshSourceList(): it fetches sources=[first] and then awaits inside wwRenderWorkspaceRecordings on the
    // synchronization/sources GET we just set up to hold. Fire-and-forget (do NOT return the Promise from the evaluate callback) because the Promise
    // itself will not resolve until we release the hold.
    await page.evaluate(() => { refreshSourceList(); });
    await syncHeld;

    // Navigate back to Recording Details and upload a SECOND COMTRADE through the UI dialog. submitComtradeUpload completes its POST, then calls
    // refreshAllSourceViews(); refresh #2's own sync GET is the SECOND one and goes through unchanged. Render #2 completes and the sidebar now
    // shows BOTH recordings.
    await page.locator("#mainNavRecordingDetailsBtn").click();
    await expect(page.locator("#pageRecordingDetails")).toBeVisible();
    const second = await ui.uploadViaDialog(page, "comtrade", COMTRADE);
    await page.locator("#mainNavWaveformBtn").click();
    await expect(page.locator(`#channelGroups [data-source-id="${second}"]`), "the second recording is on the sidebar after render #2").not.toHaveCount(0, { timeout: 10000 });

    // Release the older render. Its `sources` parameter (snapshotted before the second upload existed) is stale, so its remaining DOM writes rewrite
    // the sidebar with only the first recording and erase the second.
    await heldSync.route.fulfill({ response: heldSync.response });
    await ui.settle(page);

    await expect(page.locator(`#channelGroups [data-source-id="${second}"]`), "the newer render's recording must survive the older render's completion").not.toHaveCount(0, { timeout: 10000 });
  });

  test("defect 3a (preparation open): opening X then Y (same workspace) must not have X's held response rewrite Y's page", async ({ page }) => {
    // Seed with two pending files and name them so we can tell them apart in the DOM.
    await ui.openRecordingDetails(page);
    const xId = await uploadPendingAndReturn(page, "csv", CSV, "known_interval.csv");
    const yId = await uploadPendingAndReturn(page, "excel", XLSX, "known_interval.xlsx");

    // Hold the GET for X's details; let Y's through.
    let heldX = null;
    const xHeld = new Promise((resolve) => {
      page.route(PREP_ONE_URL, async (route) => {
        if (route.request().method() !== "GET") return route.continue();
        if (!route.request().url().includes(xId)) return route.continue();
        if (heldX) return route.abort();
        const response = await route.fetch();
        heldX = { route, response };
        resolve();
      });
    });

    // Open X (Prepare Data). It parks on the held GET.
    await page.locator(`${ui.PENDING_ROW}[data-source-id="${xId}"]`).click();
    await page.locator("#wwRdPrepareDataBtn").click();
    await expect(page.locator("#pageDataPreparation")).toBeVisible();
    await xHeld;

    // Cancel (back to Recording Details), select Y, Prepare Data. Y's own GET completes.
    await cancel(page);
    await expect(page.locator("#pageRecordingDetails")).toBeVisible();
    await page.locator(`${ui.PENDING_ROW}[data-source-id="${yId}"]`).click();
    await page.locator("#wwRdPrepareDataBtn").click();
    await ui.expectDataPreparationOpen(page, "known_interval.xlsx");

    // Now release X's held response and then take the route down so the network can fully quiesce.
    await heldX.route.fulfill({ response: heldX.response });
    await page.unroute(PREP_ONE_URL).catch(() => {});
    await page.waitForTimeout(500);

    // Y's page must still be showing Y.
    await expect(page.locator("#wwDataPrepFilename"), "Y's filename must not be rewritten by X's held response").toHaveText("known_interval.xlsx");
  });

  test("defect 3b (convert cross-workspace): a convert completing in A after reset to B must not navigate B to Waveform", async ({ page }) => {
    // Upload a CSV in workspace A and configure Time Axis up to Convert, then hold the convert POST.
    await ui.openRecordingDetails(page);
    const srcId = await ui.uploadViaDialog(page, "csv", [CSV]);
    await ui.expectDataPreparationOpen(page, "known_interval.csv");
    const workspaceAId = await currentWorkspaceOnScreen(page);

    // Minimal config: the file has a header row and an elapsed column.
    await ui.configureThroughUi(page, {
      header: 1,
      dataStart: 2,
      columns: [
        { role: "time_axis" },
        { role: "waveform", quantity: "Current", unit: "A" },
      ],
      timeAxis: { format: "elapsed_numeric", elapsedUnit: "seconds" },
    });

    // Hold the convert POST for A: route.fetch the response (the backend actually converts A), then fulfill it later after reset.
    let heldConvert = null;
    const convertHeld = new Promise((resolve) => {
      page.route(CONVERT_URL, async (route) => {
        if (route.request().method() !== "POST") return route.continue();
        if (workspaceIdOfUrl(route.request().url()) !== workspaceAId) return route.continue();
        if (heldConvert) return route.abort();
        const response = await route.fetch();
        heldConvert = { route, response };
        resolve();
      });
    });

    await expect(page.locator("#wwDataPrepConvertBtn")).toBeEnabled();
    await page.locator("#wwDataPrepConvertBtn").click();
    await convertHeld;

    // Reset to workspace B. The POST already resolved at the backend (route.fetch above) BEFORE the reset, so A's response body is a valid 200.
    // Importantly, a POST is NOT attached to the per-workspace GET abort controller: cancellation does not protect the convert's remaining lifecycle.
    await startNewWorkspaceViaUxThreeLeftover(page, workspaceAId);
    const workspaceBId = await currentWorkspaceOnScreen(page);
    expect(workspaceBId).not.toBe(workspaceAId);

    // Release A's convert response now. Pre-fix, wwDataPrepConvert continues with refreshAllSourceViews and openRecordingForAnalysis -- B is navigated.
    await heldConvert.route.fulfill({ response: heldConvert.response });
    await ui.settle(page);

    // B must NOT have been navigated to Waveform by the stale convert. The user was on Data Preparation at reset time and that page is what remains
    // visible after a reset. Waveform must stay hidden; Recording Details may or may not be visible depending on which page the user left behind, so
    // the assertion is specifically that Waveform did NOT open.
    await expect(page.locator("#viewWaveform"), "Waveform must not open on B after A's stale convert").toBeHidden();
  });

  test("defect 1-extension (post-render stale apply): an older refreshAllSourceViews cannot overwrite a newer refresh's applied list after its renderer unparks", async ({ page }) => {
    // Seed with one recording so refresh #1's sources snapshot is non-empty.
    await ui.openRecordingDetails(page);
    const first = await ui.uploadViaDialog(page, "comtrade", COMTRADE);
    const workspaceId = await currentWorkspaceOnScreen(page);

    // Hold ONLY the FIRST synchronization/sources GET after this point: this is the renderer's first await, so refresh #1 parks INSIDE
    // wwRenderWorkspaceRecordings() with its sources=[first] snapshot already in hand. Every later sync GET goes through unchanged so refresh #2 can
    // complete freely.
    const SYNC_SOURCES = /\/api\/v1\/workspaces\/[^/]+\/synchronization\/sources$/;
    let heldSync = null;
    let seen = false;
    const syncHeld = new Promise((resolve) => {
      page.route(SYNC_SOURCES, async (route) => {
        if (route.request().method() !== "GET") return route.continue();
        if (workspaceIdOfUrl(route.request().url()) !== workspaceId) return route.continue();
        if (!seen) {
          seen = true;
          const response = await route.fetch();
          heldSync = { route, response };
          resolve();
          return;
        }
        return route.continue();
      });
    });

    // Trigger refresh #1 through refreshAllSourceViews() (the full-state apply path). Fire-and-forget: the returned promise will not resolve until we
    // release the hold. refresh #1 fetches sources=[first] and preparationSources=[], then parks inside the renderer at its first sync GET.
    await page.evaluate(() => { refreshAllSourceViews(); });
    await syncHeld;

    // While refresh #1 is parked INSIDE the renderer, upload a SECOND COMTRADE through the UI dialog. submitComtradeUpload runs refresh #2 through
    // refreshAllSourceViews(); refresh #2's own sync GET is the SECOND one and goes through unchanged. Refresh #2 commits sources=[first, second],
    // bumping the applied-sources generation.
    const second = await ui.uploadViaDialog(page, "comtrade", COMTRADE);

    // Upload a CSV too so the preparation-sources list also receives a newer applied generation. uploadPendingAndReturn cancels back to Recording
    // Details so the assertions below can read the RD list.
    const pending = await uploadPendingAndReturn(page, "csv", CSV, "known_interval.csv");

    // Release refresh #1 now: its renderer unparks, its outer code resumes and tries to commit its stale snapshot (sources=[first], prep=[]). The fix
    // re-checks the generations at the commit site and skips both writes.
    await heldSync.route.fulfill({ response: heldSync.response });
    await page.unroute(SYNC_SOURCES).catch(() => {});
    await page.waitForTimeout(500);

    // Recording Details reads directly from wwRdState.sources and wwRdState.pendingSources. Pre-fix, refresh #1's resume overwrote both with its stale
    // snapshots, so `second` and `pending` would both disappear from the RD lists.
    await expect(page.locator(`${ui.CONVERTED_ROW}[data-source-id="${first}"]`), "the original recording is still in Recording Details").not.toHaveCount(0);
    await expect(page.locator(`${ui.CONVERTED_ROW}[data-source-id="${second}"]`), "the newer recording must survive refresh #1's post-render resume").not.toHaveCount(0, { timeout: 10000 });
    await expect(page.locator(`${ui.PENDING_ROW}[data-source-id="${pending}"]`), "the newer pending file must survive refresh #1's post-render resume").not.toHaveCount(0, { timeout: 10000 });
  });
});

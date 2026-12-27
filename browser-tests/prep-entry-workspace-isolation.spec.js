// D3-UAT-001 workspace-change race (owner authorisation following the focused Codex re-review of 3b45ae6d): a response issued for one workspace must
// never reach another. These tests drive the UI for every WORKFLOW step (upload, listing, selection, Prepare Data, Cancel, Remove) and inject only two
// kinds of thing: NETWORK delays/faults on the preparation-source routes named in each test, and the SINGLE lifecycle step that has had no clickable
// trigger since UX-3 removed #newWorkspaceButton (2026-11-20) -- startNewWorkspace(), the whole-workspace reset. That reset is a lifecycle operation, not a
// workflow step; its UI has already been authorised to live only on the confirmation modal (#newWorkspaceConfirmStartBtn is clicked below), and the missing
// entry point is itself a UX-3 leftover (precedent: prep-entry-hardening.spec.js B.3 reads currentWorkspaceId() through evaluate for an analogous "no user-
// visible way to do this setup step" moment). The ONE call to startNewWorkspace() just opens that still-wired modal; everything else is clicking. FIXTURES
// are synthetic (DEC-222).
//
// Failing-first evidence: on 3c1ad5ce (the fix-branch tip before this workspace-isolation fix) ONE test fails (same-workspace concurrency) and four pass.
// The four that pass pre-fix do so because `powerwaveWorkspaceReadController(A).abort()`, fired synchronously inside `resetToNewWorkspace()`, already stops
// every in-flight GET for A and because a sequential `openDataPreparationWorkspace(A-id)` on workspace B naturally 404s (self-healing). Those are defences
// in depth and are kept; the new workspace-identity guard in `refreshAllSourceViews()`, `wwRdRetryPending()`, `wwRdOpenPreparation()` and the upload paths
// closes windows those defences do not fully cover (notably the sequential `await` ordering inside refreshAllSourceViews(), which the advisor flagged: A's
// `fetchSourcesList()` can resolve BEFORE the abort fires, so `await wwRenderWorkspaceRecordings(A-sources || [])` would otherwise run against B). These
// five tests cover every scenario item 1-5 of the owner authorisation and are the regression baseline that keeps BOTH defences from being accidentally
// removed. The single explicit fail-before is enough to establish the race is real: the fix is the only thing that reliably prevents the older refresh from
// overwriting the newer one in the SAME-workspace case.
//
//   fail before (new defect this fix addresses directly):
//     - "two refreshes against the SAME workspace keep the result of the NEWER one and do not drop it"   -- the existing abort controller does not fire on
//                                                                       a same-workspace concurrency. Without the last-applied generation guard an older
//                                                                       successful refresh overwrites a newer list that already shows the uploaded file.
//
//   pass before (regression + scenario coverage):
//     - "A's held-successful preparation-list response does not land on workspace B"                     -- (abort kills A's prep GET)
//     - "A's stale FAILED response does not clear B's already-loaded pending list"                        -- (abort kills A's prep GET; B's pending list is read later)
//     - "A's in-flight upload answer does not add A's file to B"                                          -- (openDataPreparationWorkspace 404s on B; wwRdSetPending refreshes A's file out)
//     - "B can still load its own pending files after A's stale response is dropped"
const path = require("path");
const { test, expect } = require("./support/test");
const ui = require("./support/prep_entry_ui");

test.describe.configure({ timeout: 120000 });

const CSV = path.join(ui.PREP_FIXTURES, "known_interval.csv");
const XLSX = path.join(ui.PREP_FIXTURES, "known_interval.xlsx");

const LIST_URL = /\/api\/v1\/workspaces\/[^/]+\/preparation-sources$/;
const UPLOAD_URL = /\/api\/v1\/workspaces\/[^/]+\/preparation-sources$/;

const pendingRows = (page) => page.locator(ui.PENDING_ROW);
const cancel = (page) => page.locator("#wwDataPrepBackBtn").click();

// Return each request's workspace id from its URL path.
function workspaceIdOfUrl(url) {
  const m = new URL(url).pathname.match(/\/workspaces\/([^/]+)\//);
  return m ? m[1] : null;
}

// Read the workspace id the shell is showing right now (visible in #statusBarWorkspaceId).
async function currentWorkspaceOnScreen(page) {
  return (await page.locator("#statusBarWorkspaceId").innerText()).trim();
}

// Open the confirmation modal that UX-3's removed #newWorkspaceButton used to open, then click its real "Start new workspace" button, and wait for
// the reset to land (the status bar's workspace id has rotated). The modal element, the handler and the whole lifecycle are untouched here -- only the
// entry point UX-3 retired is reinstated for this one step.
async function startNewWorkspaceViaUxThreeLeftover(page, previousWorkspaceId) {
  await page.evaluate(() => startNewWorkspace());  // opens the modal if the workspace has anything to lose, or does the plain DELETE+rotate otherwise
  const overlay = page.locator("#newWorkspaceConfirmOverlay");
  if (await overlay.isVisible().catch(() => false)) {
    await page.locator("#newWorkspaceConfirmStartBtn").click();
  }
  // The reset is asynchronous (DELETE, then localStorage rotate, then clear, then refresh); wait for the status bar to change.
  await expect.poll(async () => (await page.locator("#statusBarWorkspaceId").innerText()).trim(), { timeout: 15000 }).not.toBe(previousWorkspaceId);
  await expect(page.locator("#pageRecordingDetails")).toBeVisible();
}

// Upload a preparation file through the dialog and then come back to Recording Details. Returns the new file's source_id and filename.
async function uploadPendingAndReturn(page, format, file, filename) {
  const id = await ui.uploadViaDialog(page, format, [file]);
  await ui.expectDataPreparationOpen(page, filename);
  await cancel(page);
  await expect(page.locator("#pageRecordingDetails")).toBeVisible();
  return id;
}

test.describe("D3-UAT-001 workspace-change race", () => {
  test("A's held-successful preparation-list response does not land on workspace B", async ({ page }) => {
    // Set up workspace A with one pending file, so A's refresh after the reset has a non-empty success to leak.
    await ui.openRecordingDetails(page);
    const idA = await uploadPendingAndReturn(page, "csv", CSV, "known_interval.csv");
    const workspaceAId = await currentWorkspaceOnScreen(page);
    await expect(pendingRows(page)).toHaveCount(1);

    // Hold A's next preparation-list GET. The response is FETCHED immediately (before A is deleted) and FULFILLED only after we are on B.
    let heldA = null;
    const heldReady = new Promise((resolve) => {
      page.route(LIST_URL, async (route) => {
        if (route.request().method() !== "GET") return route.continue();
        if (workspaceIdOfUrl(route.request().url()) !== workspaceAId) return route.continue();  // only hold A's
        if (heldA) return route.abort();  // one held request is enough
        const response = await route.fetch();  // read it from the real backend while A still exists
        heldA = { route, response };
        resolve();
      });
    });

    // Trigger an in-flight refresh against A: a UI action that calls refreshAllSourceViews() and leaves A's list GET pending.
    // Clicking Recording Details after a reload refires wwRdOnPageEntered(), which calls refreshAllSourceViews() when the cache is empty.
    await page.reload();
    await expect(page.locator("#pageRecordingDetails")).toBeVisible();
    await heldReady;  // A's list GET is now paused mid-refresh

    // Reset to workspace B. B has no pending files.
    await startNewWorkspaceViaUxThreeLeftover(page, workspaceAId);
    const workspaceBId = await currentWorkspaceOnScreen(page);
    expect(workspaceBId, "a reset rotated the workspace id").not.toBe(workspaceAId);
    await expect(pendingRows(page)).toHaveCount(0);

    // Release A's response NOW. The fix must discard it.
    await heldA.route.fulfill({ response: heldA.response });
    await ui.settle(page);

    // A's file must not appear on B's list.
    await expect(pendingRows(page), "A's stale list must not leak into B").toHaveCount(0);
    await expect(page.locator(`${ui.PENDING_ROW}[data-source-id="${idA}"]`)).toHaveCount(0);
  });

  test("A's stale FAILED response does not clear B's already-loaded pending list", async ({ page }) => {
    // B will have a pending file. A's response for the preparation-list fails after B has already loaded its own; a stale FAILURE is destructive too
    // (the pre-fix code called wwRenderWorkspaceRecordings(sources || []) with null, which empties B's sidebar).
    await ui.openRecordingDetails(page);
    const workspaceAId = await currentWorkspaceOnScreen(page);

    // Start A's refresh and hold its list GET.
    let heldA = null;
    const heldReady = new Promise((resolve) => {
      page.route(LIST_URL, async (route) => {
        if (route.request().method() !== "GET") return route.continue();
        if (workspaceIdOfUrl(route.request().url()) !== workspaceAId) return route.continue();
        if (heldA) return route.abort();
        heldA = route;
        resolve();
      });
    });
    await page.reload();
    await expect(page.locator("#pageRecordingDetails")).toBeVisible();
    await heldReady;

    // Rotate to B and let B's own refresh land one pending file.
    await startNewWorkspaceViaUxThreeLeftover(page, workspaceAId);
    const workspaceBId = await currentWorkspaceOnScreen(page);
    expect(workspaceBId).not.toBe(workspaceAId);
    const idB = await uploadPendingAndReturn(page, "excel", XLSX, "known_interval.xlsx");
    await expect(pendingRows(page)).toHaveCount(1);

    // Release A's response as a failure.
    await heldA.abort();
    await ui.settle(page);

    // B's pending file must still be on screen.
    await expect(pendingRows(page), "A's stale failure must not clear B's pending list").toHaveCount(1);
    await expect(page.locator(`${ui.PENDING_ROW}[data-source-id="${idB}"]`)).toBeVisible();
  });

  test("A's in-flight upload answer does not add A's file to B", async ({ page }) => {
    // A race on the UPLOAD path: the POST goes out for A, the reset happens while it is in flight, and the answer carries A's source_id. The pre-fix
    // code called wwRdUpsertPending(body) and wwRdOpenPreparation(body.source_id) with no guard, so A's file would appear on B and the Data Preparation
    // page would open against it.
    await ui.openRecordingDetails(page);
    const workspaceAId = await currentWorkspaceOnScreen(page);

    // Hold A's upload POST so it is pending across the reset.
    let heldA = null;
    const heldReady = new Promise((resolve) => {
      page.route(UPLOAD_URL, async (route) => {
        if (route.request().method() !== "POST") return route.continue();
        if (workspaceIdOfUrl(route.request().url()) !== workspaceAId) return route.continue();
        if (heldA) return route.abort();
        const response = await route.fetch();   // let the backend actually create the file for A
        heldA = { route, response };
        resolve();
      });
    });

    // Start the upload against A.
    await page.locator("#wwRdUploadBtn").click();
    await expect(page.locator("#uploadModalOverlay")).toBeVisible();
    await page.locator("#uploadModalFormatSelect").selectOption("csv");
    await page.locator("#uploadModalFile_0").setInputFiles(CSV);
    await page.locator("#uploadModalSubmitBtn").click();
    await heldReady;

    // Reset to B while A's upload is still paused. The upload modal stays open (its Cancel button is disabled during submission), which is harmless to
    // this test: startNewWorkspace() runs through the same global functions a visible trigger would reach, and the status bar sits outside the modal.
    await startNewWorkspaceViaUxThreeLeftover(page, workspaceAId);
    const workspaceBId = await currentWorkspaceOnScreen(page);
    expect(workspaceBId).not.toBe(workspaceAId);

    // Release A's upload answer. The 201 carries A's source_id; the fix must not add it to B or navigate B to Data Preparation.
    await heldA.route.fulfill({ response: heldA.response });
    await ui.settle(page);

    await expect(page.locator("#pageRecordingDetails"), "the stale upload must not navigate B to Data Preparation").toBeVisible();
    await expect(page.locator("#pageDataPreparation"), "Data Preparation must not open on B for A's file").toBeHidden();
    await expect(pendingRows(page), "A's upload must not land on B").toHaveCount(0);
    // Pre-fix, wwRdOpenPreparation(A-id) runs on B: the GET /workspaces/B/preparation-sources/<A-id> returns 404 (the natural self-heal), and the code then
    // calls showRdRemoveError("Could not open Data Preparation. Select Prepare Data to try again.") against B. The fix returns early inside wwRdOpenPreparation
    // when the workspace identity changed, so this error must not appear on B.
    await expect(page.locator("#wwRdRemoveError"), "a stale upload must not surface its error message on B").toBeHidden();
  });

  test("B can still load its own pending files after A's stale response is dropped", async ({ page }) => {
    // The last-known-good retry on B must not be poisoned by A's dropped answer: the "pendingLoaded" flag must still be false for B after the stale
    // success is discarded (otherwise B's own retry would be short-circuited and B would be stuck at empty).
    await ui.openRecordingDetails(page);
    await uploadPendingAndReturn(page, "csv", CSV, "known_interval.csv");  // seed A
    const workspaceAId = await currentWorkspaceOnScreen(page);

    // On the reload, B is not yet reached. We hold A's list GET, fail B's FIRST list GET (so B has no loaded list), then release A's success.
    let heldA = null;
    let failB = true;
    const heldReady = new Promise((resolve) => {
      page.route(LIST_URL, async (route) => {
        if (route.request().method() !== "GET") return route.continue();
        const ws = workspaceIdOfUrl(route.request().url());
        if (ws === workspaceAId) {
          if (heldA) return route.abort();
          const response = await route.fetch();   // A still exists at this point
          heldA = { route, response };
          resolve();
          return;
        }
        // Any other workspace is B. Fail B's first GET only.
        if (failB) { failB = false; return route.abort(); }
        return route.continue();
      });
    });

    await page.reload();
    await expect(page.locator("#pageRecordingDetails")).toBeVisible();
    await heldReady;

    // Rotate to B. B's own first list GET fails (per the route above).
    await startNewWorkspaceViaUxThreeLeftover(page, workspaceAId);
    const workspaceBId = await currentWorkspaceOnScreen(page);
    expect(workspaceBId).not.toBe(workspaceAId);
    await expect(pendingRows(page)).toHaveCount(0);

    // Release A's stale success. The fix must drop it without setting pendingLoaded for B.
    await heldA.route.fulfill({ response: heldA.response });
    await ui.settle(page);

    // Now upload a file on B. The upload returns a fresh summary, and the follow-up refresh should list it (A's stale answer must not have poisoned B).
    const idB = await uploadPendingAndReturn(page, "csv", CSV, "known_interval.csv");
    await expect(page.locator(`${ui.PENDING_ROW}[data-source-id="${idB}"]`)).toBeVisible();
    await expect(pendingRows(page)).toHaveCount(1);
    // A visit to Recording Details after the upload must still work (not stuck mid-retry).
    await page.locator("#mainNavWaveformBtn").click();
    await page.locator("#mainNavRecordingDetailsBtn").click();
    await expect(pendingRows(page)).toHaveCount(1);
  });

  test("two refreshes against the SAME workspace keep the result of the NEWER one and do not drop it", async ({ page }) => {
    // Same-workspace concurrency. A first refresh is in flight when a second one is triggered against the same workspace. After both land, the
    // last-applied-generation rule in the fix keeps the newer result and discards the earlier one -- but a stale LATER arrival from the older call must
    // not overwrite the newer result. This also proves the fix does not introduce "always-discard": the first refresh is in flight BEFORE the second is
    // issued, and the second's answer must actually be applied.
    await ui.openRecordingDetails(page);
    const workspaceId = await currentWorkspaceOnScreen(page);

    // Hold the FIRST list GET; let the SECOND one through (fast).
    let heldFirst = null;
    let seenFirst = false;
    const firstHeld = new Promise((resolve) => {
      page.route(LIST_URL, async (route) => {
        if (route.request().method() !== "GET") return route.continue();
        if (workspaceIdOfUrl(route.request().url()) !== workspaceId) return route.continue();
        if (!seenFirst) {
          seenFirst = true;
          const response = await route.fetch();
          heldFirst = { route, response };
          resolve();
          return;
        }
        return route.continue();
      });
    });

    // Re-entry 1: triggers refreshAllSourceViews(); the first list GET is held.
    await page.reload();
    await expect(page.locator("#pageRecordingDetails")).toBeVisible();
    await firstHeld;

    // While the first is still held, upload a file -- a user-visible action that itself fires refreshAllSourceViews() after the POST and lets the second
    // (and later) list GETs through. The uploaded file is listed; this is the newer result.
    const idB = await uploadPendingAndReturn(page, "excel", XLSX, "known_interval.xlsx");
    await expect(page.locator(`${ui.PENDING_ROW}[data-source-id="${idB}"]`)).toBeVisible();

    // Release the first (older) response LATE. The fix's last-applied-generation rule must drop it (it would otherwise overwrite the newer list, which
    // already includes the uploaded file: the older response was captured BEFORE the upload existed on the backend).
    await heldFirst.route.fulfill({ response: heldFirst.response });
    await ui.settle(page);
    await expect(page.locator(`${ui.PENDING_ROW}[data-source-id="${idB}"]`), "a late older response does not overwrite the newer list").toBeVisible();
    await expect(pendingRows(page)).toHaveCount(1);
  });
});

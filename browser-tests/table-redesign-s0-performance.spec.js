// Table Page Redesign, Slice S0 -- browser performance BASELINE of the CURRENT Canonical Table View and sidebar.
//
// Measurement only: no assertion constrains the numbers. Skipped unless TABLE_S0_REFERENCE_DIR points at a
// folder of real .cfg/.dat recordings that also holds its private recording configuration (table_reference_recordings.json, see
// support/table_reference_recordings.js). Owner data is not in the repository, so CI never runs it.
//
//   TABLE_S0_REFERENCE_DIR="<folder>" PW_PYTHON=<backend venv python> node_modules/.bin/playwright test table-redesign-s0-performance.spec.js
//
// Each measurement prints one `PERF {...}` line. Times are in-page `performance.now()` deltas from the action to
// two animation frames after the DOM settled (so they include layout and paint); memory and node counts come from
// the Chrome DevTools `Performance.getMetrics` (JSHeapUsedSize, Nodes) -- coarse, single-sample figures.
const { test, expect } = require("./support/test");
const { routeConfig } = require("./support/relay_import_helpers");
const fs = require("fs");
const path = require("path");
const { loadReferenceRecordings } = require("./support/table_reference_recordings");

const DIR = process.env.TABLE_S0_REFERENCE_DIR;
// Recordings A-F in the original order (smallest first); the longest (G, 97 MB) is left out of the browser run -- it sits at the upload size limit.
const REF = loadReferenceRecordings(DIR, ["A", "B", "C", "D", "E", "F"]);
const FILES = ["A", "B", "C", "D", "E", "F"].map((key) => REF.stems[key]);

test.skip(!REF.ok, "owner-data run skipped: " + REF.reason);
test.setTimeout(600_000);

async function upload(page, stem) {
  const before = await page.locator("#wwRdRecordingList .ww-rd-recording-item").count();
  await page.locator("#wwRdUploadBtn").first().click();
  await page.locator("#uploadModalFile_0").setInputFiles(path.join(DIR, stem + ".cfg"));
  await page.locator("#uploadModalFile_1").setInputFiles(path.join(DIR, stem + ".dat"));
  const t0 = Date.now();
  await page.locator("#uploadModalSubmitBtn").click();
  await page.locator("#uploadModalOverlay").waitFor({ state: "hidden", timeout: 120_000 });
  await expect(page.locator("#wwRdRecordingList .ww-rd-recording-item")).toHaveCount(before + 1, { timeout: 120_000 });
  return Date.now() - t0;
}

// Heap is read after a forced GC so successive figures are comparable; the live DOM count is the real element
// count (the DevTools `Nodes` counter is cumulative across detached trees and is deliberately not used).
async function metrics(cdp, page) {
  await cdp.send("HeapProfiler.collectGarbage");
  const { metrics: list } = await cdp.send("Performance.getMetrics");
  const get = (name) => (list.find((m) => m.name === name) || {}).value;
  return { jsHeapAfterGcMB: +(get("JSHeapUsedSize") / 1e6).toFixed(1), liveDomElements: await page.evaluate(() => document.getElementsByTagName("*").length) };
}

// Run `action` in the page and resolve when `predicate` holds, then two animation frames later.
function timed(page, actionSource, predicateSource) {
  return page.evaluate(async ([action, predicate]) => {
    const act = new Function(action);
    const done = new Function("return (" + predicate + ")");
    const start = performance.now();
    await new Promise((resolve, reject) => {
      const deadline = start + 90_000;
      const observer = new MutationObserver(() => { if (done()) { observer.disconnect(); resolve(); } });
      observer.observe(document.body, { childList: true, subtree: true, attributes: true });
      act();
      if (done()) { observer.disconnect(); resolve(); }
      const poll = setInterval(() => { if (performance.now() > deadline) { clearInterval(poll); observer.disconnect(); reject(new Error("timeout")); } else if (done()) { clearInterval(poll); observer.disconnect(); resolve(); } }, 25);
    });
    await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
    return performance.now() - start;
  }, [actionSource, predicateSource]);
}

const counts = (page) => page.evaluate(() => ({
  rows: document.querySelectorAll("#wwTableEl tbody tr").length,
  cells: document.querySelectorAll("#wwTableEl tbody td").length,
  headers: document.querySelectorAll("#wwTableEl thead th").length,
  totalNodes: document.getElementsByTagName("*").length,
  tableHtmlKB: Math.round(document.getElementById("wwTableEl").innerHTML.length / 1024),
}));

test("baseline: upload, sidebar, Canonical Table View first page, paging and Split View on real recordings", async ({ page, context }) => {
  const cdp = await context.newCDPSession(page);
  await cdp.send("Performance.enable");
  await routeConfig(page);
  await page.goto("/index.html");
  const out = [];
  const emit = (row) => { out.push(row); console.log("PERF " + JSON.stringify(row)); };
  emit({ step: "empty app", ...(await metrics(cdp, page)) });

  const uploadMs = {};
  for (const stem of FILES) {
    uploadMs[stem] = await upload(page, stem);
    emit({ step: "upload", file: stem, datMB: +(fs.statSync(path.join(DIR, stem + ".dat")).size / 1e6).toFixed(1), uploadToListedMs: uploadMs[stem], ...(await metrics(cdp, page)) });
  }

  // Waveform sidebar with every recording loaded
  const sidebarMs = await timed(page, 'document.getElementById("mainNavWaveformBtn").click()', 'document.querySelectorAll("#channelGroups tr.channel-row--toggle").length > 0');
  const sidebar = await page.evaluate(() => ({
    recordings: document.querySelectorAll("#channelGroups details.source-recording").length,
    channelRows: document.querySelectorAll("#channelGroups tr.channel-row--toggle").length,
    sidebarNodes: document.getElementById("channelsPanel").getElementsByTagName("*").length,
  }));
  emit({ step: "waveform sidebar, all recordings", openMs: +sidebarMs.toFixed(0), ...sidebar, ...(await metrics(cdp, page)) });

  // Canonical Table View for each recording (first page = 200 rows x every column), then paging.
  // "Done" = this recording is selected, the status line has cleared ("Loading..." is set synchronously when a fetch
  // starts and cleared only after the table has been rendered) and the pager is on the expected page.
  await page.locator("#mainNavTableBtn").click();
  await expect(page.locator("#wwTableSourceSelect")).toBeVisible();
  const options = await page.locator("#wwTableSourceSelect option").evaluateAll((os) => os.map((o) => ({ value: o.value, text: o.textContent })));
  console.log("PERF " + JSON.stringify({ step: "table source options", options: options.map((o) => o.text.slice(0, 60)) }));
  const done = (id, page_) => `(function(){return wwTable.sourceId===${JSON.stringify(id)} && wwTable.currentPage===${page_} && document.getElementById("wwTableStatus").textContent==="" && document.querySelectorAll("#wwTableEl tbody tr").length>0})()`;
  const select = (id) => `const s=document.getElementById("wwTableSourceSelect"); s.value=${JSON.stringify(id)}; s.dispatchEvent(new Event("change",{bubbles:true}))`;
  const settle = async () => { await expect(page.locator("#wwTableStatus")).toHaveText("", { timeout: 60_000 }); };
  for (const option of options) {
    const other = options.find((o) => o.value !== option.value);
    await timed(page, select(other.value), done(other.value, 1));          // move away so the measured selection is a real load
    await settle();
    const ms = await timed(page, select(option.value), done(option.value, 1));
    emit({ step: "table first page", recording: option.text.slice(0, 40), renderMs: +ms.toFixed(0), ...(await counts(page)), ...(await metrics(cdp, page)) });
  }

  // paging on a long (Recording E) and the widest (Recording F) recording
  for (const key of ["E", "F"]) {
    const option = options.find((o) => o.text.toUpperCase().includes(REF.labels[key].toUpperCase()));
    if (!option) { emit({ step: "table paging", recording: key, skipped: "no matching option" }); continue; }
    await timed(page, select(option.value), done(option.value, 1));
    await settle();
    const next = await timed(page, 'document.getElementById("wwTableNextBtn").click()', done(option.value, 2));
    emit({ step: "table next page", recording: key, renderMs: +next.toFixed(0), ...(await counts(page)), ...(await metrics(cdp, page)) });
    const total = await page.evaluate(() => wwTable.totalPages);
    const last = await timed(page, 'document.getElementById("wwTableLastBtn").click()', done(option.value, total));
    emit({ step: "table last page", recording: key, renderMs: +last.toFixed(0), ...(await counts(page)), ...(await metrics(cdp, page)) });
  }

  fs.writeFileSync(path.join(__dirname, "..", "test-results", "table-s0-browser-performance.json"), JSON.stringify(out, null, 2));
});

test("baseline: Split View first render and cursor row on one long real recording (Recording E)", async ({ page, context }) => {
  const cdp = await context.newCDPSession(page);
  await cdp.send("Performance.enable");
  await routeConfig(page);
  await page.goto("/index.html");
  await upload(page, REF.stems.E);
  await page.locator("#mainNavWaveformBtn").click();
  const analog = page.locator('#channelGroups tr.channel-row--toggle[data-channel-kind="analog"]');
  await expect(analog.first()).toBeVisible();
  for (let i = 0; i < 5; i++) await analog.nth(i).click();
  await expect(page.locator(".ww-chart .plotly").first()).toBeVisible({ timeout: 60_000 });
  await page.locator("#wwCursorModeBtn").click();
  const split = await timed(page, 'document.getElementById("wwSplitViewBtn").click()', 'document.querySelectorAll("#wwSplitTablePane .ww-split-event-section tbody tr").length > 0');
  const row = { step: "split view first render (5 channels, cursor on)", renderMs: +split.toFixed(0),
    splitRows: await page.locator("#wwSplitTablePane tbody tr").count(), splitCells: await page.locator("#wwSplitTablePane tbody td").count(),
    note: await page.locator("#wwSplitTablePane .ww-split-event-note").first().textContent(), ...(await metrics(cdp, page)) };
  console.log("PERF " + JSON.stringify(row));
  fs.writeFileSync(path.join(__dirname, "..", "test-results", "table-s0-browser-performance-split.json"), JSON.stringify([row], null, 2));
});

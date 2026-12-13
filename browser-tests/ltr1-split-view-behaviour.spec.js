// LTR-1: the UI behaviour of Split View that the migrated retrieval must keep -- what is shown, which channels, stale-response protection, a rebuild,
// a failed retrieval leaving the last render, recovery from a stale timestamp basis, the Floating Cards containment and navigation/state restoration.
// (Row-for-row equality with the legacy endpoint is in ltr1-split-view-retrieval.spec.js; cursor correctness is in table-redesign-s0-baseline.spec.js.)
// FIXTURES are synthetic (DEC-222).
const { test, expect } = require("./support/test");
const T = require("./support/table_s4_helpers");

async function openSplitView(page, analog = ["V1"], digital = []) {
  await page.setViewportSize(T.WIDE);
  await T.routeConfigWithTablePage(page);
  await page.goto("/index.html");
  await T.upload(page, T.SHORT);
  await page.locator("#mainNavWaveformBtn").click();
  await page.evaluate(() => document.querySelectorAll("#channelGroups details").forEach((node) => { node.open = true; }));
  const record = page.locator("#channelGroups details.source-recording").first();
  for (const name of analog) await record.locator(`tr.channel-row--toggle[data-channel-kind="analog"][data-channel-name="${name}"]`).click();
  for (const name of digital) await record.locator(`tr.channel-row--toggle[data-channel-kind="digital"][data-channel-name="${name}"]`).click();
  await page.locator("#wwCursorModeBtn").click();
  await page.locator("#wwSplitViewBtn").click();
  const section = page.locator("#wwSplitTablePane .ww-split-event-section").first();
  await expect(section.locator("tbody tr.ww-split-row-clickable").first()).toBeVisible();
  return section;
}

// What the LEGACY endpoint returns for exactly the request the old Split View code made (the group's visible range, the cursor, the 500-row cap), reduced to
// the displayed channels and rendered with the legacy cell/header text helpers: the table a user used to see.
async function legacyExpectation(page) {
  return page.evaluate(async () => {
    const id = wwSplitDisplayedEventSourceIds()[0];
    const range = wwTimeGroupVisibleRange(wwTimeGroupIdForDisplaySourceId(id));
    const start = wwWorkspaceTimeToSourceTime(id, range.start), end = wwWorkspaceTimeToSourceTime(id, range.end), center = wwSplitNativeCursorTimeForSource(id);
    let url = apiBaseUrl() + "/api/v1/workspaces/" + encodeURIComponent(currentWorkspaceId()) + "/sources/" + encodeURIComponent(id) +
      "/table?offset=0&limit=" + WW_SPLIT_ROW_CAP + "&start_time=" + encodeURIComponent(start) + "&end_time=" + encodeURIComponent(end);
    if (center !== null) url += "&center_time=" + encodeURIComponent(center);
    const body = await (await fetch(url)).json();
    const analog = new Set(wwDisplayedAnalogChannelNamesForSource(id)), digital = new Set(wwDisplayedDigitalChannelNamesForSource(id));
    const shown = body.columns.map((c, i) => i).filter((i) => { const c = body.columns[i]; return c.kind === "time" || (c.kind === "analog" && analog.has(c.key)) || (c.kind === "digital" && digital.has(c.key)); });
    return {
      headers: shown.map((i) => wwTableColumnHeaderText(body.columns[i])),
      rows: body.rows.map((row) => shown.map((i) => wwTableCellText(row[i], body.columns[i].kind))),
      total: body.total_row_count, returned: body.returned_row_count, usedCursor: center !== null,
    };
  });
}

async function renderedTable(section) {
  return {
    headers: await section.locator("thead th").allTextContents(),
    rows: await section.locator("tbody tr").evaluateAll((trs) => trs.map((tr) => Array.from(tr.querySelectorAll("td")).map((td) => td.textContent))),
  };
}

const sourceIdOf = (page) => page.evaluate(() => wwSplitDisplayedEventSourceIds()[0]);

// Counts what reaches the renderer (the migrated retrieval's only output).
async function instrumentRenderer(page) {
  await page.evaluate(() => {
    window.__renders = 0;
    const original = window.wwSplitRenderEventTable;
    window.wwSplitRenderEventTable = function (...args) { window.__renders += 1; return original.apply(this, args); };
  });
}

test.describe("LTR-1 Split View behaviour on the authoritative Table retrieval", () => {
  test("shows the legacy header information, the recorder-clock time text, the bounded-page note, and only the displayed channels", async ({ page }) => {
    const errors = [];
    page.on("pageerror", (error) => errors.push(error.message));
    const section = await openSplitView(page, ["V1"], []);
    const headers = await section.locator("thead th").allTextContents();
    expect(headers).toHaveLength(2);                                   // Time + the one displayed channel: V2, I1 and DIG00 are not columns
    expect(headers[0]).toBe("Time");
    // the whole table equals what the legacy endpoint rendered for the same request: header, every time cell, every value
    const legacy = await legacyExpectation(page);
    const rendered = await renderedTable(section);
    expect(rendered.headers).toEqual(legacy.headers);
    expect(rendered.rows.length).toBe(legacy.rows.length);
    expect(rendered.rows).toEqual(legacy.rows);
    expect(headers[1]).toMatch(/^V1 \(kV/);
    expect(rendered.rows[0][0]).toMatch(/^2026-03-06T10:05:\d\d\.\d{3,6}$/);                  // the recorder's own clock digits, as before
    expect((await section.locator(".ww-split-event-note").textContent()).replace(/\s+/g, " ")).toMatch(/^Showing 500 of 10001 samples in range/);
    expect(await section.locator("tbody tr").count()).toBe(500);
    expect(errors).toEqual([]);
  });

  test("a displayed digital channel is a column of 0 and 1 values, in canonical order after the analogue channels", async ({ page }) => {
    const section = await openSplitView(page, ["V1"], ["DIG00"]);
    expect(await section.locator("thead th").allTextContents()).toEqual(expect.arrayContaining(["Time", "DIG00"]));
    const headers = await section.locator("thead th").allTextContents();
    expect(headers.indexOf("DIG00")).toBe(headers.length - 1);
    const legacy = await legacyExpectation(page);
    const rendered = await renderedTable(section);
    expect(rendered.headers).toEqual(legacy.headers);
    expect(rendered.rows).toEqual(legacy.rows);
    const cells = rendered.rows.map((row) => row[row.length - 1]);
    expect(cells.length).toBe(500);
    expect(cells.every((cell) => cell === "0" || cell === "1")).toBe(true);
  });

  test("a cursor moved outside the rendered page re-centres the page on it, exactly as the legacy request did; a click inside the page only moves the highlight", async ({ page }) => {
    const section = await openSplitView(page, ["V1"], ["DIG00"]);
    const id = await sourceIdOf(page);
    // (a) a click on a row inside the rendered page places the cursor and highlights that row; the page itself is kept, as before
    const row = section.locator("tbody tr").nth(300);
    const clicked = Number(await row.getAttribute("data-native-time"));
    await row.click();
    await expect(section.locator("tr.ww-split-cursor-row")).toHaveCount(1);
    expect(Math.abs(Number(await section.locator("tr.ww-split-cursor-row").getAttribute("data-native-time")) - clicked)).toBeLessThanOrEqual(1e-9);
    // (b) the cursor placed far outside the page (the same call a row click makes): a cursor-centred page is fetched, equal to the legacy page for it
    await page.evaluate((sourceId) => wwSplitHandleRowClick(sourceId, 1.5), id);
    await expect.poll(async () => (await legacyExpectation(page)).usedCursor).toBe(true);
    await expect.poll(async () => JSON.stringify((await renderedTable(section)).rows) === JSON.stringify((await legacyExpectation(page)).rows)).toBe(true);
    const legacy = await legacyExpectation(page);
    const rendered = await renderedTable(section);
    expect(rendered.headers).toEqual(legacy.headers);
    const times = await section.locator("tbody tr").evaluateAll((trs) => trs.map((tr) => Number(tr.dataset.nativeTime)));
    expect(times[0]).toBeLessThan(1.5);
    expect(times[times.length - 1]).toBeGreaterThan(1.5);                                        // the cursor's own sample is on the page
    expect(await section.locator("tr.ww-split-cursor-row").count()).toBe(1);
  });

  test("the request asks for exactly the displayed channels (nothing more is fetched than is shown)", async ({ page }) => {
    const bodies = [];
    page.on("request", (request) => { if (/\/table-window$/.test(request.url()) && request.method() === "POST") bodies.push(request.postDataJSON()); });
    await openSplitView(page, ["V1"], []);
    const withChannels = bodies.filter((b) => b.channels && b.channels.length);
    expect(withChannels.length).toBeGreaterThan(0);
    for (const body of withChannels) expect(body.channels).toEqual([{ kind: "analog", name: "V1" }]);
    expect(withChannels.every((b) => b.limit <= 500)).toBe(true);
  });

  test("a superseded retrieval never renders: a slow first answer is ignored when a newer request exists", async ({ page }) => {
    await openSplitView(page);
    await instrumentRenderer(page);
    let windows = 0;
    await page.route("**/table-window", async (route) => {
      windows += 1;
      if (windows === 1) await new Promise((resolve) => setTimeout(resolve, 1500));          // the first answer arrives late
      await route.continue();
    });
    const id = await sourceIdOf(page);
    await page.evaluate((sourceId) => { wwSplitFetchEvent(sourceId); wwSplitFetchEvent(sourceId); }, id);
    await page.waitForTimeout(3500);
    expect(await page.evaluate(() => window.__renders), "only the latest request renders").toBe(1);
  });

  test("a rebuild of the pane while a retrieval is in flight renders once, into the new section", async ({ page }) => {
    await openSplitView(page);
    await instrumentRenderer(page);
    let windows = 0;
    await page.route("**/table-window", async (route) => {
      windows += 1;
      if (windows === 1) await new Promise((resolve) => setTimeout(resolve, 1500));
      await route.continue();
    });
    const id = await sourceIdOf(page);
    await page.evaluate((sourceId) => { wwSplitFetchEvent(sourceId); wwSplitRenderTablePane(); }, id);
    await page.waitForTimeout(3500);
    expect(await page.evaluate(() => window.__renders)).toBe(1);
    await expect(page.locator("#wwSplitTablePane .ww-split-event-section")).toHaveCount(1);
    await expect(page.locator("#wwSplitTablePane .ww-split-event-section tbody tr.ww-split-row-clickable").first()).toBeVisible();
  });

  test("a failed retrieval leaves what was last rendered, without an error", async ({ page }) => {
    const errors = [];
    page.on("pageerror", (error) => errors.push(error.message));
    const section = await openSplitView(page);
    const before = await section.locator("tbody").innerHTML();
    await page.route("**/table-window", (route) => route.fulfill({ status: 500, contentType: "application/json", body: "{}" }));
    await page.evaluate((id) => wwSplitFetchEvent(id), await sourceIdOf(page));
    await page.waitForTimeout(1000);
    expect(await section.locator("tbody").innerHTML()).toBe(before);
    expect(errors).toEqual([]);
  });

  test("a stale cached timestamp basis recovers on its own (one retry on the fresh basis)", async ({ page }) => {
    const section = await openSplitView(page);
    await instrumentRenderer(page);
    let ranges = 0;
    page.on("request", (request) => { if (/\/table-range$/.test(request.url())) ranges += 1; });
    await page.evaluate(() => { for (const [key, basis] of wwSplit.basis) wwSplit.basis.set(key, { ...basis, time_reference_revision: basis.time_reference_revision + 7 }); });
    await page.evaluate((id) => wwSplitFetchEvent(id), await sourceIdOf(page));
    await expect.poll(() => page.evaluate(() => window.__renders)).toBe(1);
    expect(ranges, "the stale range request was refused (409) and repeated once").toBe(2);
    await expect(section.locator("tbody tr.ww-split-row-clickable").first()).toBeVisible();
  });

  test("Floating Cards: the table pane stays inside the Waveform plots card, and the lone pane's adaptive height returns after Split View", async ({ page }) => {
    const section = await openSplitView(page);
    await expect(section).toBeVisible();
    const geometry = await page.evaluate(() => {
      const card = document.querySelector("#mainWorkspaceBody"), pane = document.querySelector("#wwSplitTablePane");
      const c = card.getBoundingClientRect(), p = pane.getBoundingClientRect(), style = getComputedStyle(card);
      return { inside: p.left >= c.left - 1 && p.right <= c.right + 1 && p.top >= c.top - 1 && p.bottom <= c.bottom + 1, radius: style.borderTopLeftRadius, overflow: style.overflow, nested: card.contains(pane) };
    });
    expect(geometry).toEqual({ inside: true, radius: "12px", overflow: "hidden", nested: true });
    await page.locator("#wwSplitViewBtn").click();                                              // back to the Waveform
    await expect(page.locator("#wwSplitTablePane")).toBeHidden();
    await expect.poll(() => page.evaluate(() => Math.round(document.querySelector(".ww-tg-panels .js-plotly-plot").getBoundingClientRect().height))).toBeGreaterThan(260);
  });

  test("navigation and state restoration: leaving for the Table page and coming back refills Split View", async ({ page }) => {
    await openSplitView(page);
    await page.locator("#mainNavTablePageBtn").click();
    await expect(page.locator("#pageTable")).toBeVisible();
    await page.locator("#mainNavWaveformBtn").click();
    const view = await page.evaluate(() => shell.activeView);
    if (view !== "split") await page.locator("#wwSplitViewBtn").click();
    await expect(page.locator("#wwSplitTablePane .ww-split-event-section tbody tr.ww-split-row-clickable").first()).toBeVisible();
  });
});

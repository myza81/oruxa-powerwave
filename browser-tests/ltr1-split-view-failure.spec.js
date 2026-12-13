// LTR-1: what Split View shows when the authoritative Table retrieval refuses a recording or fails.
//  * an engineering / time-axis REFUSAL (HTTP 4xx from the shared service): the values are cleared and the service's own reason is shown; the recording's data is not
//    judged or altered;
//  * a TRANSIENT failure (network, 5xx, busy, timeout): the previous values stay only while the recording, the channel selection and the timing authority are still
//    those they were retrieved under, and are labelled as the previous ones; otherwise they are cleared; a successful current retrieval clears the message;
//  * stale-response protection is unchanged: a failure of a superseded request is never shown.
// FIXTURES are synthetic (DEC-222); the refusals are injected as the shared service's own wire responses.
const { test, expect } = require("./support/test");
const T = require("./support/table_s4_helpers");

async function openSplitView(page, analog = ["V1"]) {
  await page.setViewportSize(T.WIDE);
  await T.routeConfigWithTablePage(page);
  await page.goto("/index.html");
  await T.upload(page, T.SHORT);
  await page.locator("#mainNavWaveformBtn").click();
  await page.evaluate(() => document.querySelectorAll("#channelGroups details").forEach((node) => { node.open = true; }));
  const record = page.locator("#channelGroups details.source-recording").first();
  for (const name of analog) await record.locator(`tr.channel-row--toggle[data-channel-kind="analog"][data-channel-name="${name}"]`).click();
  await page.locator("#wwCursorModeBtn").click();
  await page.locator("#wwSplitViewBtn").click();
  const section = page.locator("#wwSplitTablePane .ww-split-event-section").first();
  await expect(section.locator("tbody tr.ww-split-row-clickable").first()).toBeVisible();
  return section;
}

const idOf = (page) => page.evaluate(() => wwSplitDisplayedEventSourceIds()[0]);
const fetchNow = async (page) => { const id = await idOf(page); await page.evaluate((sourceId) => wwSplitFetchEvent(sourceId), id); };
const status = (section) => section.locator(".ww-split-event-status");
const refusal = (code, message) => ({ status: 422, contentType: "application/json", body: JSON.stringify({ detail: { code, message } }) });

test.describe("LTR-1 Split View: refusal, transient failure, context changes and recovery", () => {
  for (const [endpoint, code, message] of [
    ["table-window", "table_time_axis_not_ordered", "This recording's native timestamps are not in increasing order, so a time range or Go to Time cannot be resolved reliably."],
    ["table-range", "unsupported_time_axis", "The recording's native time axis contains non-finite values; its timestamps cannot be shown exactly."],
  ]) {
    test(`a refusal by ${endpoint} (${code}) clears the values and shows the service's own reason`, async ({ page }) => {
      const section = await openSplitView(page);
      expect(await section.locator("tbody tr").count()).toBeGreaterThan(0);
      await page.route(`**/${endpoint}`, (route) => route.fulfill(refusal(code, message)));
      await fetchNow(page);
      await expect(status(section)).toBeVisible();
      await expect(status(section)).toHaveAttribute("data-kind", "refused");
      await expect(status(section)).toContainText(message);                                   // the actual refusal reason, not a paraphrase
      await expect(status(section)).toContainText("The recording's data is unchanged.");
      expect((await status(section).textContent()).toLowerCase()).not.toMatch(/inaccurate|incorrect|wrong|corrupt/);   // an unsupported axis is not a statement about the data
      await expect(section.locator("tbody tr")).toHaveCount(0);                               // no stale numbers remain
      await expect(section.locator("thead th")).toHaveCount(0);
      expect(await section.locator(".ww-split-event-note").textContent()).toBe("");
      expect(await page.evaluate((id) => wwSplit.lastPage.has(id), await idOf(page))).toBe(false);
    });
  }

  test("after a refusal, a later successful retrieval restores the table and clears the message", async ({ page }) => {
    const section = await openSplitView(page);
    await page.route("**/table-window", (route) => route.fulfill(refusal("table_time_axis_not_ordered", "Not in increasing order.")));
    await fetchNow(page);
    await expect(status(section)).toHaveAttribute("data-kind", "refused");
    await page.unroute("**/table-window");
    await fetchNow(page);
    await expect(section.locator("tbody tr.ww-split-row-clickable").first()).toBeVisible();
    await expect(status(section)).toBeHidden();
  });

  for (const [label, handler] of [
    ["a server error (503)", (route) => route.fulfill({ status: 503, contentType: "application/json", body: "{}" })],
    ["a network failure", (route) => route.abort()],
    ["a busy server (429)", (route) => route.fulfill({ status: 429, contentType: "application/json", body: "{}" })],
  ]) {
    test(`${label}: the previous values stay, labelled as previous, and a successful retrieval clears the warning`, async ({ page }) => {
      const section = await openSplitView(page);
      const before = await section.locator("tbody").innerHTML();
      await page.route("**/table-window", handler);
      await fetchNow(page);
      await expect(status(section)).toBeVisible();
      await expect(status(section)).toHaveAttribute("data-kind", "refresh-failed");
      await expect(status(section)).toContainText("previous request");
      await expect(status(section)).toContainText("may not match the current window or cursor");
      expect(await section.locator("tbody").innerHTML(), "the previous values are kept exactly").toBe(before);
      await page.unroute("**/table-window");
      await fetchNow(page);
      await expect(status(section)).toBeHidden();
      await expect(section.locator("tbody tr.ww-split-row-clickable").first()).toBeVisible();
    });
  }

  test("a changed timing authority: the previous values are NOT kept when the refresh fails", async ({ page }) => {
    const section = await openSplitView(page);
    // the cached basis no longer matches the revision the page was retrieved under (a time reference was assigned elsewhere)
    await page.evaluate(() => { for (const [key, basis] of wwSplit.basis) wwSplit.basis.set(key, { ...basis, time_reference_revision: basis.time_reference_revision + 7 }); });
    await page.route("**/table-range", (route) => route.fulfill({ status: 503, contentType: "application/json", body: "{}" }));
    await fetchNow(page);
    await expect(status(section)).toHaveAttribute("data-kind", "refresh-failed");
    await expect(status(section)).toContainText("could not be loaded");
    await expect(status(section)).not.toContainText("previous request");
    await expect(section.locator("tbody tr")).toHaveCount(0);
  });

  test("a changed channel selection: the pane is rebuilt and a failing refresh shows no values from before", async ({ page }) => {
    const section = await openSplitView(page, ["V1"]);
    await expect(section.locator("tbody tr").first()).toBeVisible();
    await page.route("**/table-window", (route) => route.fulfill({ status: 503, contentType: "application/json", body: "{}" }));
    await page.locator('#channelGroups details.source-recording').first().locator('tr.channel-row--toggle[data-channel-kind="analog"][data-channel-name="V2"]').click();
    const rebuilt = page.locator("#wwSplitTablePane .ww-split-event-section").first();
    await expect(status(rebuilt)).toHaveAttribute("data-kind", "refresh-failed");
    await expect(status(rebuilt)).toContainText("could not be loaded");
    await expect(rebuilt.locator("tbody tr")).toHaveCount(0);
  });

  test("a failure of a superseded request is never shown", async ({ page }) => {
    const section = await openSplitView(page);
    let calls = 0;
    // the FIRST table-range call is the first request's (the requests issue their calls in order); its late failure must not be shown once a newer request exists
    await page.route("**/table-range", async (route) => {
      calls += 1;
      if (calls === 1) { await new Promise((resolve) => setTimeout(resolve, 1500)); await route.fulfill({ status: 503, contentType: "application/json", body: "{}" }); return; }
      await route.continue();
    });
    const id = await idOf(page);
    await page.evaluate((sourceId) => wwSplitFetchEvent(sourceId), id);
    await expect.poll(() => calls, "the first request is in flight").toBe(1);       // (a newer request issued before this point would simply cancel it at its first await)
    await page.evaluate((sourceId) => wwSplitFetchEvent(sourceId), id);            // the newer request supersedes the one whose answer is delayed and will fail
    await page.waitForTimeout(3500);
    await expect(status(section)).toBeHidden();
    await expect(section.locator("tbody tr.ww-split-row-clickable").first()).toBeVisible();
  });
});

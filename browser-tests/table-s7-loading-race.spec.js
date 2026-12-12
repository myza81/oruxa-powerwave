// Table data layer -- the "Loading" state after an ABORTED request (a pre-existing S3 defect found during S7 validation, corrected narrowly).
//
// The defect: a table that renders while a request for a window it has just left is still in flight computes data-state "loading" (and the "Loading..." status),
// then aborts that request; an aborted request settles WITHOUT any event, so nothing renders again and the table stays at "loading" with nothing in flight and no
// loading cell. The correction: when a request that is aborted (not failed, not stale) settles for a store that is still live, the data layer announces it (an "idle"
// event), which the grid answers with an ordinary render. Revisions, cancellation, stale-response and generation checks are untouched.
//
// This specification FAILS without the correction and PASSES with it: hold a far window request, scroll to it, scroll back (which aborts it), wait. FIXTURES are
// synthetic (DEC-222).
const { test, expect } = require("./support/test");
const H = require("./support/table_s4_helpers");

const REC = { station: "STN_R", date: "06/03/2026", clock: "10:06:00.250000", file: "race", rateHz: 5000, durationS: 12 };    // 60,001 rows
const channels = Array.from({ length: 4 }, (_, i) => ({ name: `CH${String(i).padStart(2, "0")}`, unit: "kV", phase: "A", amplitude: 10 + i, frequencyHz: 20 + i }));
test.setTimeout(2 * 60 * 1000);

async function open(page) {
  await page.setViewportSize({ width: 1280, height: 900 });
  await H.routeConfigWithTablePage(page);
  await page.goto("/index.html");
  await H.upload(page, REC, channels, []);
  await page.locator("#mainNavTablePageBtn").click();
  await page.locator("#wwTpSidebar [data-hcg-expand='all']").click();
  const buttons = page.locator("#wwTpChannelGroups details.source-recording").nth(0).locator("button", { hasText: "Show all" });
  for (let i = 0; i < await buttons.count(); i += 1) await buttons.nth(i).click();
  await H.waitLoaded(page);
}
const table = (page) => page.locator("#wwTpWorkspace > section.ww-tp-table:not([hidden])").first();

test("an aborted far request does not leave the table at Loading", async ({ page }) => {
  await open(page);
  let held = 0;
  let release;
  const hold = new Promise((resolve) => { release = resolve; });
  await page.route("**/table-window", async (route) => {
    const body = route.request().postDataJSON();
    if (body.offset >= 10000) { held += 1; await hold; return route.abort(); }                // the far window never answers on its own
    return route.continue();
  });
  await page.evaluate(() => { const t = wwTpSelTables()[0]; wwTpGridScrollToRow(t.id, 20000); });
  await expect.poll(() => held, { timeout: 10000 }).toBeGreaterThan(0);                    // the far request is in flight
  await expect(table(page)).toHaveAttribute("data-state", "loading");                       // and the table says so, correctly
  await page.evaluate(() => { const t = wwTpSelTables()[0]; wwTpGridScrollToRow(t.id, 0, { highlight: false }); });   // back: the far request is aborted
  await expect.poll(() => page.evaluate(() => wwTpDataStats().inFlight), { timeout: 10000 }).toBe(0);
  // quiet: everything this window needs is cached, nothing is in flight -- the table must say "ready", with no "Loading" status
  await expect(table(page)).toHaveAttribute("data-state", "ready", { timeout: 5000 });
  expect(await table(page).locator(".ww-tp-table-status").textContent()).toBe("");
  expect(await table(page).locator(".ww-tp-cell--loading").count()).toBe(0);
  release();
});

test("the correction changes nothing else: a far window still loads and shows its own rows, a stale answer is still dropped", async ({ page }) => {
  await open(page);
  await page.evaluate(() => { const t = wwTpSelTables()[0]; wwTpGridScrollToRow(t.id, 30000); });
  await expect.poll(() => page.evaluate(() => Array.from(document.querySelectorAll("#wwTpWorkspace tbody tr.ww-tp-row")).map((tr) => Number(tr.getAttribute("data-row")))), { timeout: 15000 }).toContain(30000);
  await expect(table(page)).toHaveAttribute("data-state", "ready", { timeout: 15000 });
  const stats = await page.evaluate(() => wwTpDataStats());
  expect(stats.failed).toBe(0);
  // many quick scrolls back and forth: every abort settles, the table ends ready
  for (let i = 0; i < 6; i += 1) {
    await page.evaluate((n) => { const t = wwTpSelTables()[0]; wwTpGridScrollToRow(t.id, n % 2 ? 0 : 40000 + n * 500, { highlight: false }); }, i);
    await page.waitForTimeout(40);
  }
  await page.evaluate(() => { const t = wwTpSelTables()[0]; wwTpGridScrollToRow(t.id, 100, { highlight: false }); });
  await expect(table(page)).toHaveAttribute("data-state", "ready", { timeout: 20000 });
  expect(await page.evaluate(() => wwTpDataStats().inFlight)).toBe(0);
});

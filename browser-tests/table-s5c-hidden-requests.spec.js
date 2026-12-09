// S5c-3 -- a row-window request armed by the last scroll must not leave for the network once the Table page has been left (owner decision P5 / S5b B-C5: nothing is
// prepared or fetched for a hidden page). The grid's throttled "ensure" timer is armed by a scroll; if the page is left inside the throttle interval the timer fires
// against a grid that is no longer laid out. Deterministic: scroll, then leave the page at once, then count the Table requests that leave while the page is hidden.
// Runs against the bench server (a seeded synthetic fixture); a regression test for the narrow correction recorded in the S5c record.
const { test, expect } = require("./support/test");
const X = require("./support/table_s5c_helpers");
const { S } = X;

test.describe(`S5c hidden-page requests (${X.FIXTURE})`, () => {
  test.skip(!process.env.TABLE_S5C_FIXTURE || X.FIXTURE !== "F0", "needs the F0 bench fixture (playwright.s5c.config.js)");
  test.setTimeout(10 * 60 * 1000);

  test("no window request leaves after the Table page has been left, whatever the scroll timing", async ({ page }) => {
    const n = await X.openSeeded(page);
    await X.installRecorder(page);
    await X.showAll(page, n);
    await S.syncBtn(page).click();
    await X.observeUntil(page, "usable", X.READY, 60000);
    const leaked = [];
    for (let round = 0; round < 12; round += 1) {
      const traffic = X.trackTraffic(page);
      // arm the throttled ensure timer with a scroll to a not yet cached position, let the grid render, then leave the page before the timer fires
      await page.evaluate(async (fraction) => {
        const el = document.querySelector("#wwTpWorkspace > section.ww-tp-table[data-sync-group] .ww-tp-table-scroll");
        el.scrollTop = fraction * (el.scrollHeight - el.clientHeight);
        await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)));      // the grid has rendered and armed its throttled ensure timer
        document.getElementById("mainNavWaveformBtn").click();                                              // ... and the page is left inside the throttle interval
      }, (round + 1) / 13);
      const before = traffic.window.length + traffic.eligibility.length;
      await page.waitForTimeout(700);
      leaked.push(traffic.window.length + traffic.eligibility.length - before);
      await page.locator("#mainNavTablePageBtn").click();
      await X.observeUntil(page, "back", X.READY, 30000);
    }
    X.emit("lifecycle.jsonl", { benchmark: "hidden_page_requests", rounds: 12, requests_leaving_while_hidden_per_round: leaked, total: leaked.reduce((a, b) => a + b, 0) });
    expect(leaked.reduce((a, b) => a + b, 0), "no Table request leaves while the page is hidden").toBe(0);
  });
});

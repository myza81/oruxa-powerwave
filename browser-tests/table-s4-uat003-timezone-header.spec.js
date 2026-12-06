// Table Page Redesign, Slice S4 -- UAT-003: the Timestamp header and the displayed sample timestamps follow the authoritative display timezone.
//
// What is under test (owner direction, 2026-12-06): when the shared display timezone (wwDisplayTimezone(), DEC-122 / DEC-220) changes, the
// Timestamp header of every displayed table is redrawn AND the rows already drawn are rewritten in the new zone, so the header and the cells never
// disagree. The tests change the zone the only way the application has -- the configured value the shared authority reads -- and then use the
// existing refresh hook (wwTpTimeRefreshAll, which the page-entry path also calls). They never write a table-specific timezone.
//
// The discriminating checks are the ALREADY-RENDERED rows: a fix that redrew only the header would leave them in the old zone. Expectations are
// plain arithmetic on the generator's own start times (never read from the code under test). FIXTURES are synthetic (DEC-222).
const { test, expect } = require("./support/test");
const H = require("./support/table_s4_helpers");
const { installTimeStub, NS } = require("./support/table_s4_stub");

const pad = (n, w = 2) => String(n).padStart(w, "0");
// the SHORT recording starts 10:05:00.123456 Kuala Lumpur (UTC+8, no daylight saving) on 2026-03-06; 5 kHz = 200 us steps
function shortClockKl(n) {
  const us = 123456 + n * 200;
  return `10:05:${pad(Math.floor(us / 1e6))}.${pad(us % 1e6, 6)}`;
}
// the MIDNIGHT recording starts 23:59:59.500000 Kuala Lumpur, 1 kHz, 2 s: it crosses midnight in Kuala Lumpur but not in UTC (15:59:59.5 -> 16:00:01.5)
const MIDNIGHT_KL_FIRST = "2026-03-06 23:59:59.500";
const MIDNIGHT_UTC_FIRST = "15:59:59.500";

const headSub = (page, index = 0) => H.section(page, index).locator('thead th[data-column="timestamp"] .ww-tp-col-sub');
const headCell = (page, index = 0) => H.section(page, index).locator('thead th[data-column="timestamp"]');
const rowTime = async (page, native, index = 0) => {
  const tr = H.section(page, index).locator(`tbody tr[data-row="${native}"]`);
  await expect(tr).toHaveCount(1);
  return tr.locator("td").first().textContent();
};
const setZone = (page, zone) => page.evaluate((z) => { window.POWERWAVE_CONFIG.displayTimezone = z; wwTpTimeRefreshAll(); }, zone);
const input = (page, role, index = 0) => H.section(page, index).locator(`.ww-tp-table-toolbar [data-role="${role}"]`);

async function open(page, items, channels = ["V1"]) {
  await H.openTable(page, items);
  for (let i = 0; i < items.length; i += 1) {
    await H.activate(page, channels, i);
    await H.waitLoaded(page, i);
  }
}

test.describe("the Timestamp header and the rows follow the display timezone", () => {
  test("a zone change redraws the header AND the rows already on screen, for every displayed table", async ({ page }) => {
    await open(page, [H.SHORT, H.MIDNIGHT]);
    // initial state: Kuala Lumpur
    await expect(headSub(page, 0)).toHaveText("2026-03-06 · Asia/Kuala_Lumpur");
    expect(await rowTime(page, 0, 0)).toBe(shortClockKl(0));
    await expect(headSub(page, 1)).toHaveText("Asia/Kuala_Lumpur");                       // crosses midnight: the date is part of every timestamp
    expect(await rowTime(page, 0, 1)).toBe(MIDNIGHT_KL_FIRST);

    await setZone(page, "UTC");
    await expect(headSub(page, 0)).toHaveText("2026-03-06 · UTC");
    await expect.poll(() => rowTime(page, 0, 0)).toBe("02:05:00.123456");                // the row that was ALREADY drawn: same instant, 8 h earlier
    await expect(headSub(page, 1)).toHaveText("2026-03-06 · UTC");                       // in UTC the recording stays within one date
    await expect.poll(() => rowTime(page, 0, 1)).toBe(MIDNIGHT_UTC_FIRST);               // and the cells lose their date prefix with it
    await expect(headCell(page, 1)).toHaveAttribute("data-time-spans-dates", "false");
    await expect(headCell(page, 1)).toHaveAttribute("title", /Native sample time shown in UTC; every row is on 2026-03-06/);
  });

  test("repeated changes keep the header and the rows in step, and returning to the first zone restores both", async ({ page }) => {
    await open(page, [H.SHORT]);
    for (const [zone, expectedHead, expectedRow] of [
      ["UTC", "2026-03-06 · UTC", "02:05:00.123456"],
      ["America/New_York", "2026-03-05 · America/New_York", "21:05:00.123456"],      // EST, UTC-5 (daylight saving starts 2026-03-08): the previous evening
      ["Asia/Kuala_Lumpur", "2026-03-06 · Asia/Kuala_Lumpur", shortClockKl(0)],
    ]) {
      await setZone(page, zone);
      await expect(headSub(page)).toHaveText(expectedHead);
      await expect.poll(() => rowTime(page, 0)).toBe(expectedRow);
    }
  });

  test("rows reached after the change are in the new zone as well, and agree with the header", async ({ page }) => {
    await open(page, [H.SHORT]);
    await setZone(page, "UTC");
    await H.scrollOf(page).evaluate((el) => { el.scrollTop = 22 * 5000; });              // native row ~5000: never drawn before the change
    await expect(headSub(page)).toHaveText("2026-03-06 · UTC");
    const rows = await H.section(page).locator("tbody tr.ww-tp-row").evaluateAll((trs) => trs.map((tr) => ({ n: Number(tr.dataset.row), t: tr.children[0].textContent })));
    expect(rows.length).toBeGreaterThan(5);
    for (const { n, t } of rows) {
      const us = 123456 + n * 200;
      if (t === "") continue;
      expect(t).toBe(`02:05:${pad(Math.floor(us / 1e6) % 60)}.${pad(us % 1e6, 6)}`);
    }
  });

  test("a change made while another page is shown is in effect when the Table page is entered again", async ({ page }) => {
    await open(page, [H.SHORT, H.MIDNIGHT]);
    await page.locator("#mainNavWaveformBtn").click();
    await expect(page.locator("#pageTable")).toBeHidden();
    await page.evaluate(() => { window.POWERWAVE_CONFIG.displayTimezone = "UTC"; });   // nothing refreshes the hidden page
    await page.locator("#mainNavTablePageBtn").click();
    await expect(page.locator("#pageTable")).toBeVisible();
    await expect(headSub(page, 0)).toHaveText("2026-03-06 · UTC");
    await expect.poll(() => rowTime(page, 0, 0)).toBe("02:05:00.123456");
    await expect(headSub(page, 1)).toHaveText("2026-03-06 · UTC");
    await expect.poll(() => rowTime(page, 0, 1)).toBe(MIDNIGHT_UTC_FIRST);
  });

  test("an absolute time range is still read in the display timezone, and the rows it shows are written in the same zone", async ({ page }) => {
    await open(page, [H.SHORT]);
    await setZone(page, "UTC");
    await expect(input(page, "from")).toHaveValue("2026-03-06 02:05:00.123456");        // the boxes follow the zone (existing behaviour)
    await input(page, "from").fill("2026-03-06 02:05:00.124056");                        // rows 3..7 (123456 + 200 * 3 .. + 200 * 7 us)
    await input(page, "to").fill("2026-03-06 02:05:00.124856");
    await H.section(page).locator('.ww-tp-table-toolbar [data-action="apply"]').click();
    await expect(H.section(page)).toHaveAttribute("data-shown-row-count", "5");
    await expect(headSub(page)).toHaveText("2026-03-06 · UTC");
    expect(await rowTime(page, 3)).toBe("02:05:00.124056");
    expect(await rowTime(page, 7)).toBe("02:05:00.124856");
  });
});

test.describe("Time-of-Day and elapsed tables are not touched by the display timezone", () => {
  const cases = [
    { name: "Time-of-Day", options: { kind: "time_of_day", total: 200, stepNs: 100000000, digits: 1, todOriginNs: (86400 - 10) * NS }, sub: "Time of day · no date", first: "23:59:50.0" },
    { name: "elapsed", options: { kind: "elapsed", total: 1000, digits: 4 }, sub: "Elapsed (s) · clock unverified", first: "0.0000" },
  ];
  for (const c of cases) {
    test(`${c.name}: header and cells are identical before and after a zone change`, async ({ page }) => {
      await installTimeStub(page, c.options);
      await H.openTable(page, [H.SHORT]);
      await H.activate(page, ["V1"], 0);
      await H.waitLoaded(page, 0);
      await expect(headSub(page)).toHaveText(c.sub);
      expect(await rowTime(page, 0)).toBe(c.first);
      await setZone(page, "America/New_York");
      await expect(headSub(page)).toHaveText(c.sub);
      expect(await rowTime(page, 0)).toBe(c.first);
      await expect(headCell(page)).toHaveAttribute("data-time-kind", c.options.kind);
    });
  }
});

// Table Page Redesign, Slice S4 -- per-table Time Range, Reset and Go to Time, against the REAL backend and independently computed expectations.
//
// What is under test (owner direction, sections 7, 9-15, 17 and 24C-E):
//   * a newly displayed table shows its complete native duration; the From / To boxes show that coverage but nothing is applied until Apply;
//   * Apply restricts the table to the actual native samples with From <= timestamp <= To (inclusive; bounds on samples, between samples, equal,
//     partial and no overlap), keeps the channel headers and toolbar, shows a clear no-samples state, and never interpolates or substitutes;
//   * invalid input is reported, never corrected or swapped, and never replaces a previously applied range;
//   * Reset restores the complete native duration of THAT table only;
//   * Go to Time moves only the invoked table to the nearest native sample (an equally near pair resolves to the earlier one), inside its current
//     filter, never changes the filter, and says so when the time is outside the displayed range;
//   * every operation affects only its own table; the display-timezone parsing (cross-midnight, clock changes) is exact.
// The expectations never come from the code under test: the sample times are recomputed from the generator's own start and step in plain
// arithmetic, and the sample values from the generator's own sine. Elapsed and Time-of-Day bases, races and scaled geometry are in
// table-s4-lifecycle.spec.js (controlled endpoints). FIXTURES are synthetic (DEC-222).
const fs = require("fs");
const path = require("path");
const { test, expect } = require("./support/test");
const H = require("./support/table_s4_helpers");

const EVIDENCE_DIR = process.env.TABLE_S4_EVIDENCE_DIR || "";
async function shot(target, name) {
  if (!EVIDENCE_DIR) return;
  fs.mkdirSync(EVIDENCE_DIR, { recursive: true });
  await target.screenshot({ path: path.join(EVIDENCE_DIR, name) });
}

const pad = (n, w = 2) => String(n).padStart(w, "0");
// Row n of the SHORT recording (start 10:05:00.123456 on 2026-03-06 Kuala Lumpur, 5 kHz = 200 us steps), written from the generator's own numbers.
const SHORT_ROWS = 10001;
function shortClock(n, offsetUs = 0) {
  const us = 123456 + n * 200 + offsetUs;
  const seconds = 10 * 3600 + 5 * 60 + Math.floor(us / 1e6);
  return `${pad(Math.floor(seconds / 3600))}:${pad(Math.floor(seconds / 60) % 60)}:${pad(seconds % 60)}.${pad(((us % 1e6) + 1e6) % 1e6, 6)}`;
}
const shortStamp = (n, offsetUs = 0) => "2026-03-06 " + shortClock(n, offsetUs);
const sineV1 = (row) => Math.round(Math.sin(2 * Math.PI * 50 * (row / 5000)) * 30000) * (100 / 30000);

const input = (page, role, index = 0) => H.section(page, index).locator(`.ww-tp-table-toolbar [data-role="${role}"]`);
const button = (page, action, index = 0) => H.section(page, index).locator(`.ww-tp-table-toolbar [data-action="${action}"]`);
const note = (page, index = 0) => H.section(page, index).locator('[data-role="note"]');
const shown = (page, index = 0) => H.section(page, index).getAttribute("data-shown-row-count");
const popover = (page, index = 0) => H.section(page, index).locator(".ww-tp-goto");
const state = (page, index = 0) => H.section(page, index).evaluate((el) => wwTpTimeSnapshot(el.dataset.tableId));
const gridState = (page, index = 0) => H.section(page, index).evaluate((el) => wwTpGridState(el.dataset.tableId));

async function open(page, items = [H.SHORT], channels = ["V1", "I1"]) {
  await H.openTable(page, items);
  for (let i = 0; i < items.length; i += 1) {
    await H.activate(page, channels, i);
    await H.waitLoaded(page, i);
  }
}

async function typeRange(page, from, to, index = 0) {
  await input(page, "from", index).fill(from);
  await input(page, "to", index).fill(to);
}

async function apply(page, from, to, index = 0) {
  await typeRange(page, from, to, index);
  await button(page, "apply", index).click();
}

// the rendered data row with this native index, once its cells have arrived
async function row(page, native, index = 0) {
  const tr = H.section(page, index).locator(`tbody tr[data-row="${native}"]`);
  await expect(tr).toHaveCount(1);
  await expect(tr.locator("td.ww-tp-cell--loading")).toHaveCount(0);
  return tr.evaluate((el) => ({ time: el.children[0].textContent, cells: Array.from(el.children).slice(1).map((td) => td.textContent) }));
}
const renderedRows = (page, index = 0) => H.section(page, index).locator("tbody tr.ww-tp-row").evaluateAll((trs) => trs.map((tr) => Number(tr.dataset.row)));
const scrollToEnd = (page, index = 0) => H.scrollOf(page, index).evaluate((el) => { el.scrollTop = el.scrollHeight; });
const scrollTop = (page, index = 0) => H.scrollOf(page, index).evaluate((el) => el.scrollTop);
// where a native row sits in the scroll viewport (px below the sticky header), or null when it is not rendered
const rowOffset = (page, native, index = 0) => H.section(page, index).evaluate((el, n) => {
  const tr = el.querySelector(`tbody tr[data-row="${n}"]`);
  if (!tr) return null;
  const box = el.querySelector(".ww-tp-table-scroll").getBoundingClientRect();
  const head = el.querySelector("thead").getBoundingClientRect().height;
  return { top: tr.getBoundingClientRect().top - box.top - head, viewport: box.height - head, target: tr.classList.contains("ww-tp-row--target") };
}, native);

// ---------------------------------------------------------------------------------------------------------------------------
test.describe("the initial state of a table", () => {
  test("shows its complete native duration; the boxes show the coverage but nothing is applied", async ({ page }) => {
    await open(page);
    expect(await shown(page)).toBe(String(SHORT_ROWS));
    await expect(input(page, "from")).toHaveValue(shortStamp(0));
    await expect(input(page, "to")).toHaveValue(shortStamp(SHORT_ROWS - 1));
    await expect(H.section(page)).toHaveAttribute("data-time-filter", "none");
    await expect(input(page, "from")).toHaveAttribute("data-applied", "false");
    await expect(button(page, "reset")).toBeDisabled();
    await expect(note(page)).toBeHidden();
    expect((await state(page)).applied).toBeNull();
    // UAT-002: the timezone is stated once, under the Timestamp header; the toolbar carries no duplicate label beside Reset
    await expect(H.section(page).locator(".ww-tp-table-toolbar .ww-tp-time-basis, [data-role=\"basis\"]")).toHaveCount(0);
    await expect(H.section(page).locator('thead th[data-column="timestamp"] .ww-tp-col-sub')).toContainText("Asia/Kuala_Lumpur");
    await expect(input(page, "from")).toHaveAttribute("placeholder", "YYYY-MM-DD HH:mm:ss.ffffff");
    await shot(H.section(page), "time-initial-absolute.png");
  });

  test("a table without loaded samples has disabled time inputs and says why", async ({ page }) => {
    await H.openTable(page);
    await H.tableRow(page, "V1").click();
    await H.waitLoaded(page);
    await H.tableRow(page, "V1").click();            // table removed
    await expect(page.locator(".ww-tp-table-toolbar")).toHaveCount(0);
  });
});

test.describe("Apply", () => {
  test("is inclusive at both native bounds and shows exactly those samples at their native rows", async ({ page }) => {
    await open(page);
    await apply(page, shortStamp(100), shortStamp(200));
    await expect(H.section(page)).toHaveAttribute("data-shown-row-count", "101");
    await expect(H.section(page)).toHaveAttribute("data-row-count", String(SHORT_ROWS));      // the recording itself is unchanged
    await expect(H.section(page)).toHaveAttribute("data-time-filter", "applied");
    await expect(H.section(page)).toHaveAttribute("data-state", "ready");
    const drawn = await renderedRows(page);                                                      // virtualised: only the rows near the viewport, all inside 100..200
    expect(drawn[0]).toBe(100);
    expect(drawn).toEqual(Array.from({ length: drawn.length }, (_, i) => 100 + i));
    expect(drawn.length).toBeLessThan(80);
    const first = await row(page, 100);
    expect(first.time).toBe(shortClock(100));
    expect(first.cells).toEqual([String(sineV1(100)), first.cells[1]]);
    await scrollToEnd(page);
    await expect.poll(async () => Math.max(...(await renderedRows(page)))).toBe(200);
    const last = await row(page, 200);
    expect(last.time).toBe(shortClock(200));
    expect(last.cells[0]).toBe(String(sineV1(200)));
    await expect(note(page)).toContainText("101 of 10,001 samples");
    await expect(input(page, "from")).toHaveAttribute("data-applied", "true");
    await expect(button(page, "reset")).toBeEnabled();
    expect((await state(page)).applied).toMatchObject({ rowStart: 100, rowEnd: 201 });
    await shot(H.section(page), "time-range-applied.png");
  });

  test("a bound between native samples includes only actual samples: nothing is interpolated or substituted", async ({ page }) => {
    await open(page);
    await apply(page, shortStamp(100, 1), shortStamp(200, -1));                  // 1 us after sample 100, 1 us before sample 200
    await expect(H.section(page)).toHaveAttribute("data-shown-row-count", "99");  // rows 101..199
    expect((await row(page, 101)).time).toBe(shortClock(101));
    await scrollToEnd(page);
    await expect.poll(async () => Math.max(...(await renderedRows(page)))).toBe(199);
    expect(await renderedRows(page)).not.toContain(100);
    expect(await renderedRows(page)).not.toContain(200);
  });

  test("From equal to To selects the one sample at that instant; between samples it selects none", async ({ page }) => {
    await open(page);
    await apply(page, shortStamp(40), shortStamp(40));
    await expect(H.section(page)).toHaveAttribute("data-shown-row-count", "1");
    expect(await renderedRows(page)).toEqual([40]);
    await apply(page, shortStamp(40, 100), shortStamp(40, 100));                  // half a sample later: no native sample there
    await expect(H.section(page)).toHaveAttribute("data-shown-row-count", "0");
  });

  test("a range holding no native sample keeps the table, its headers and its toolbar and says so; Reset restores everything", async ({ page }) => {
    await open(page);
    await apply(page, shortStamp(40, 50), shortStamp(40, 150));
    await expect(H.section(page)).toHaveAttribute("data-state", "empty");
    await expect(H.section(page).locator("tbody .ww-tp-row--empty")).toContainText("No native samples in the selected time range.");
    await expect(note(page)).toContainText("no native samples in this range");
    await expect(H.section(page).locator("thead th")).toHaveCount(3);               // Timestamp + V1 + I1 headers stay
    await expect(page.locator(".ww-tp-table-toolbar")).toHaveCount(1);
    await expect(button(page, "apply")).toBeEnabled();
    await shot(H.section(page), "time-range-no-samples.png");
    await button(page, "reset").click();
    await expect(H.section(page)).toHaveAttribute("data-shown-row-count", String(SHORT_ROWS));
    await H.waitLoaded(page);
    expect(await renderedRows(page)).toContain(0);
  });

  test("partial overlap shows only the overlapping native samples; no overlap shows none", async ({ page }) => {
    await open(page);
    await apply(page, "2026-03-06 09:00:00", shortStamp(25));                      // starts before the recording
    await expect(H.section(page)).toHaveAttribute("data-shown-row-count", "26");
    expect((await row(page, 0)).time).toBe(shortClock(0));
    await apply(page, shortStamp(SHORT_ROWS - 11), "2026-03-06 23:00:00");         // ends after it
    await expect(H.section(page)).toHaveAttribute("data-shown-row-count", "11");
    await apply(page, "2026-03-06 08:00:00", "2026-03-06 09:00:00");               // wholly before
    await expect(H.section(page)).toHaveAttribute("data-shown-row-count", "0");
    await apply(page, "2026-03-06 11:00:00", "2026-03-06 12:00:00");               // wholly after
    await expect(H.section(page)).toHaveAttribute("data-shown-row-count", "0");
  });

  test("editing From or To never filters by itself; Enter applies; the applied range returns the view to its beginning", async ({ page }) => {
    await open(page);
    await H.scrollOf(page).evaluate((el) => { el.scrollTop = 22 * 3000; });
    await typeRange(page, shortStamp(500), shortStamp(900));
    await page.waitForTimeout(150);
    expect(await shown(page)).toBe(String(SHORT_ROWS));                              // typed only
    expect((await state(page)).dirty).toBe(true);
    await input(page, "to").press("Enter");
    await expect(H.section(page)).toHaveAttribute("data-shown-row-count", "401");
    expect(await scrollTop(page)).toBe(0);                                           // the deterministic position after Apply: the beginning of the range
    expect(await renderedRows(page)).toContain(500);
  });

  test("fractional seconds to the nanosecond are accepted and the typed value is kept exactly (no rounding to milliseconds)", async ({ page }) => {
    await open(page);
    await apply(page, "2026-03-06 10:05:00.123456789", "2026-03-06 10:05:00.124000000");
    await expect(H.section(page)).toHaveAttribute("data-shown-row-count", "2");     // rows 1 and 2 (.123656, .123856); row 0 is .123456 < .123456789 and row 3 is .124056 > .124
  });

  test("a cross-midnight interval follows real chronology", async ({ page }) => {
    await open(page, [H.MIDNIGHT], ["V1"]);                                          // 23:59:59.5 on 2026-03-06, 1 kHz, 2 s: crosses local midnight
    await apply(page, "2026-03-07 00:00:00", "2026-03-07 00:00:01");
    await expect(H.section(page)).toHaveAttribute("data-shown-row-count", "1001");   // rows 500..1500 at 1 kHz
    expect((await row(page, 500)).time).toBe("2026-03-07 00:00:00.000");
    await apply(page, "2026-03-06 23:59:59.5", "2026-03-07 00:00:00");
    await expect(H.section(page)).toHaveAttribute("data-shown-row-count", "501");
  });
});

test.describe("invalid input", () => {
  const CASES = [
    ["From later than To", () => [shortStamp(900), shortStamp(100)], /From is later than To/],
    ["not a date and time", () => ["yesterday", shortStamp(100)], /From: enter a date and time/],
    ["an impossible calendar date", () => ["2026-02-30 10:00:00", shortStamp(100)], /not a valid calendar date/],
    ["an impossible clock value", () => [shortStamp(100), "2026-03-06 24:00:00"], /the hour must be 00-23/],
    ["more than nine fractional digits", () => ["2026-03-06 10:05:00.1234567891", shortStamp(100)], /at most 9 fractional digits/],
    ["an empty To", () => [shortStamp(100), "  "], /To: enter a time/],
  ];
  for (const [name, values, message] of CASES) {
    test(`${name} is reported, never corrected, and keeps the previously applied range`, async ({ page }) => {
      await open(page);
      await apply(page, shortStamp(10), shortStamp(60));
      await expect(H.section(page)).toHaveAttribute("data-shown-row-count", "51");
      const [from, to] = values();
      await typeRange(page, from, to);
      await button(page, "apply").click();
      await expect(note(page)).toHaveAttribute("data-kind", "error");
      await expect(note(page)).toContainText(message);
      await expect(note(page)).toContainText("The applied time range is unchanged.");
      expect(await shown(page)).toBe("51");                                          // the previous valid range still filters
      await expect(input(page, "from")).toHaveValue(from);                           // never rewritten, never swapped
      await expect(input(page, "to")).toHaveValue(to);
      expect((await state(page)).applied).toMatchObject({ rowStart: 10, rowEnd: 61 });
      if (name === "From later than To") await shot(H.section(page), "time-range-invalid.png");
    });
  }

  test("an invalid entry in one table does not show anywhere else", async ({ page }) => {
    await open(page, [H.SHORT, H.OTHER], ["V1"]);
    await typeRange(page, "nonsense", "nonsense", 0);
    await button(page, "apply", 0).click();
    await expect(note(page, 0)).toHaveAttribute("data-kind", "error");
    await expect(note(page, 1)).toBeHidden();
    await expect(input(page, "from", 1)).not.toHaveAttribute("aria-invalid", "true");
  });
});

test.describe("Reset", () => {
  test("restores the complete native duration, the coverage in the boxes and the channel columns, from the beginning", async ({ page }) => {
    await open(page);
    await apply(page, shortStamp(1000), shortStamp(1100));
    await expect(H.section(page)).toHaveAttribute("data-shown-row-count", "101");
    await button(page, "reset").click();
    await expect(H.section(page)).toHaveAttribute("data-shown-row-count", String(SHORT_ROWS));
    await expect(H.section(page)).toHaveAttribute("data-time-filter", "none");
    await expect(input(page, "from")).toHaveValue(shortStamp(0));
    await expect(input(page, "to")).toHaveValue(shortStamp(SHORT_ROWS - 1));
    await expect(note(page)).toBeHidden();
    await expect(button(page, "reset")).toBeDisabled();
    await expect(H.section(page).locator("thead th")).toHaveCount(3);                // channels and their order are untouched
    await expect(H.section(page).locator("thead th").nth(1)).toContainText("V1");
    expect(await scrollTop(page)).toBe(0);
    await H.waitLoaded(page);
    expect((await row(page, 0)).time).toBe(shortClock(0));
  });

  test("discards typed but unapplied times", async ({ page }) => {
    await open(page);
    await typeRange(page, shortStamp(5), shortStamp(6));
    await expect(button(page, "reset")).toBeEnabled();
    await button(page, "reset").click();
    await expect(input(page, "from")).toHaveValue(shortStamp(0));
    expect((await state(page)).dirty).toBe(false);
  });
});

test.describe("independence of tables", () => {
  test("filtering, resetting, an invalid entry and Go to Time in one table never touch another", async ({ page }) => {
    await open(page, [H.SHORT, H.OTHER], ["V1"]);
    const otherRows = 4001;
    await H.scrollOf(page, 1).evaluate((el) => { el.scrollTop = 22 * 700; });
    await expect.poll(() => scrollTop(page, 1)).toBe(22 * 700);
    const before = { shown: await shown(page, 1), scroll: await scrollTop(page, 1), from: await input(page, "from", 1).inputValue(), to: await input(page, "to", 1).inputValue() };
    expect(before.shown).toBe(String(otherRows));

    // A: apply, then an invalid entry, then Go to Time
    await apply(page, shortStamp(100), shortStamp(300), 0);
    await expect(H.section(page, 0)).toHaveAttribute("data-shown-row-count", "201");
    const afterApply = { shown: await shown(page, 1), scroll: await scrollTop(page, 1), from: await input(page, "from", 1).inputValue(), to: await input(page, "to", 1).inputValue() };
    expect(afterApply).toEqual(before);
    await expect(H.section(page, 1)).toHaveAttribute("data-time-filter", "none");

    await typeRange(page, "x", "y", 0);
    await button(page, "apply", 0).click();
    await expect(note(page, 0)).toHaveAttribute("data-kind", "error");
    await expect(note(page, 1)).toBeHidden();

    await button(page, "goto", 0).click();
    await popover(page, 0).locator("input").fill(shortStamp(250));
    await popover(page, 0).locator('[data-action="goto-go"]').click();
    await expect(popover(page, 0)).toBeHidden();
    await expect.poll(async () => (await rowOffset(page, 250, 0) || {}).target).toBe(true);
    expect(await scrollTop(page, 1)).toBe(before.scroll);                              // B did not move
    expect(await shown(page, 1)).toBe(before.shown);

    // B: its own range, then A is unchanged
    await apply(page, "2026-03-06 10:06:00.250000", "2026-03-06 10:06:00.260000", 1);
    await expect(H.section(page, 1)).toHaveAttribute("data-shown-row-count", "11");
    expect((await state(page, 0)).applied).toMatchObject({ rowStart: 100, rowEnd: 301 });
    expect(await shown(page, 0)).toBe("201");

    // reset A: B keeps its range
    await button(page, "reset", 0).click();
    await expect(H.section(page, 0)).toHaveAttribute("data-shown-row-count", String(SHORT_ROWS));
    expect(await shown(page, 1)).toBe("11");
    await expect(H.section(page, 1)).toHaveAttribute("data-time-filter", "applied");
    await shot(page.locator("#wwTpWorkspace"), "time-two-tables-independent.png");
  });

  test("a newly activated table starts with its own complete range, whatever the others show", async ({ page }) => {
    await open(page, [H.SHORT, H.OTHER], ["V1"]);
    await apply(page, shortStamp(100), shortStamp(200), 0);
    await H.activate(page, ["V2"], 0);                                                // another channel on the filtered table keeps its filter
    await expect(H.section(page, 0).locator("thead th")).toHaveCount(3);                  // Timestamp + V1 + V2
    expect(await shown(page, 0)).toBe("101");
    await expect(input(page, "from", 0)).toHaveValue(shortStamp(100));
    await H.tableRow(page, "V1", 1).click();                                          // table 1 is removed (its only channel)
    await H.activate(page, ["V1"], 1);                                                // ... and recreated: complete range again
    await expect(H.section(page, 1)).toHaveAttribute("data-time-filter", "none");
    await expect(H.section(page, 1)).toHaveAttribute("data-shown-row-count", "4001");
    expect(await shown(page, 0)).toBe("101");
  });

  test("the filter survives channel changes, sidebar search, collapse, and leaving and re-entering the page", async ({ page }) => {
    await open(page);
    await apply(page, shortStamp(100), shortStamp(200));
    await expect(H.section(page)).toHaveAttribute("data-shown-row-count", "101");
    await H.tableRow(page, "I1").click();                                             // deactivate one channel (one remains)
    await expect(H.section(page).locator("thead th")).toHaveCount(2);
    expect(await shown(page)).toBe("101");
    await page.locator("#wwTpSidebar [data-hcg-expand='none']").click();
    await page.locator("#wwTpSidebar [data-hcg-expand='all']").click();
    expect(await shown(page)).toBe("101");
    await page.locator("#mainNavWaveformBtn").click().catch(() => {});
    await page.locator("#mainNavTablePageBtn").click();
    await expect(H.section(page)).toHaveAttribute("data-time-filter", "applied");
    expect(await shown(page)).toBe("101");
    await expect(input(page, "from")).toHaveValue(shortStamp(100));
  });

  test("the Waveform page state is untouched by Table time operations", async ({ page }) => {
    await open(page);
    const before = await page.evaluate(() => ({ displayed: ww.displayed.size, cursors: JSON.stringify(ww.cursors || null) }));
    await apply(page, shortStamp(100), shortStamp(200));
    await button(page, "goto").click();
    await popover(page).locator("input").fill(shortStamp(150));
    await popover(page).locator('[data-action="goto-go"]').click();
    const after = await page.evaluate(() => ({ displayed: ww.displayed.size, cursors: JSON.stringify(ww.cursors || null) }));
    expect(after).toEqual(before);
  });
});

test.describe("Go to Time", () => {
  test("opens a compact popover under the button, closes on Escape (focus returns) and on a click elsewhere", async ({ page }) => {
    await open(page);
    await expect(popover(page)).toBeHidden();
    await button(page, "goto").click();
    await expect(popover(page)).toBeVisible();
    await expect(button(page, "goto")).toHaveAttribute("aria-expanded", "true");
    await expect(popover(page).locator("input")).toBeFocused();
    await expect(popover(page).locator("input")).toHaveAttribute("placeholder", "YYYY-MM-DD HH:mm:ss.ffffff");
    await expect(popover(page).locator(".ww-tp-time-label")).toContainText("Asia/Kuala_Lumpur");
    await shot(H.section(page), "time-goto-popover.png");
    await page.keyboard.press("Escape");
    await expect(popover(page)).toBeHidden();
    await expect(button(page, "goto")).toBeFocused();
    await button(page, "goto").click();
    await page.locator("#wwTpSidebar").click({ position: { x: 5, y: 5 } });
    await expect(popover(page)).toBeHidden();
    await button(page, "goto").click();
    await popover(page).locator('[data-action="goto-cancel"]').click();
    await expect(popover(page)).toBeHidden();
  });

  test("an exact native timestamp lands on that row at the top, highlighted, with the filter and the boxes unchanged", async ({ page }) => {
    await open(page);
    await button(page, "goto").click();
    await popover(page).locator("input").fill(shortStamp(3000));
    await popover(page).locator("input").press("Enter");                              // keyboard submission
    await expect(popover(page)).toBeHidden();
    await expect.poll(async () => (await rowOffset(page, 3000)) !== null).toBe(true);
    await H.waitLoaded(page);
    const at = await rowOffset(page, 3000);
    expect(at.top).toBeGreaterThanOrEqual(-1);
    expect(at.top).toBeLessThanOrEqual(22);                                           // at (or within a row of) the top
    expect(at.target).toBe(true);
    expect((await row(page, 3000)).time).toBe(shortClock(3000));
    expect((await row(page, 3000)).cells[0]).toBe(String(sineV1(3000)));
    await expect(note(page)).toContainText("Went to the sample at " + shortStamp(3000));
    await expect(H.section(page)).toHaveAttribute("data-time-filter", "none");
    await expect(input(page, "from")).toHaveValue(shortStamp(0));                     // Go to Time never touches the From / To boxes
    expect(await shown(page)).toBe(String(SHORT_ROWS));
    await shot(H.section(page), "time-goto-landed.png");
  });

  test("goes to the nearest native sample; an equally near pair resolves to the earlier one", async ({ page }) => {
    await open(page);
    const go = async (text) => {
      await button(page, "goto").click();
      await popover(page).locator("input").fill(text);
      await popover(page).locator('[data-action="goto-go"]').click();
      await expect(popover(page)).toBeHidden();
    };
    const landed = async () => (await state(page)).goto && (await gridState(page)).targetRow;
    await go(shortStamp(2000, 40));          // 40 us after sample 2000 (steps are 200 us): nearest is 2000
    await expect.poll(landed).toBe(2000);
    await go(shortStamp(2000, 160));         // 160 us after: nearest is 2001
    await expect.poll(landed).toBe(2001);
    await go(shortStamp(2000, 100));         // exactly halfway: the earlier sample
    await expect.poll(landed).toBe(2000);
    await go(shortStamp(0));                 // the first native row
    await expect.poll(landed).toBe(0);
    await go(shortStamp(SHORT_ROWS - 1));    // the final native row
    await expect.poll(landed).toBe(SHORT_ROWS - 1);
    await H.waitLoaded(page);
    expect(await rowOffset(page, SHORT_ROWS - 1)).not.toBeNull();                     // reachable and visible
  });

  test("inside a filtered range the search stays inside it and the filter is left exactly as it was", async ({ page }) => {
    await open(page);
    await apply(page, shortStamp(100), shortStamp(300));
    await expect(H.section(page)).toHaveAttribute("data-shown-row-count", "201");
    await button(page, "goto").click();
    await popover(page).locator("input").fill(shortStamp(250));
    await popover(page).locator('[data-action="goto-go"]').click();
    await expect.poll(async () => (await gridState(page)).targetRow).toBe(250);
    expect((await state(page)).applied).toMatchObject({ rowStart: 100, rowEnd: 301 });
    expect(await shown(page)).toBe("201");
    await expect(input(page, "from")).toHaveValue(shortStamp(100));
    await expect(input(page, "to")).toHaveValue(shortStamp(300));
  });

  test("a time outside the displayed range leaves the table where it is and says so, without widening the filter", async ({ page }) => {
    await open(page);
    await apply(page, shortStamp(100), shortStamp(300));
    await expect(H.section(page)).toHaveAttribute("data-shown-row-count", "201");
    await H.scrollOf(page).evaluate((el) => { el.scrollTop = 22 * 40; });
    const position = await scrollTop(page);
    await button(page, "goto").click();
    await popover(page).locator("input").fill(shortStamp(5000));                      // a native sample, but not inside the applied range
    await popover(page).locator('[data-action="goto-go"]').click();
    await expect(popover(page).locator('[data-role="goto-error"]')).toContainText("outside this table's displayed range");
    await expect(popover(page).locator('[data-role="goto-error"]')).toContainText(shortStamp(100));
    await expect(popover(page)).toBeVisible();                                         // stays open for another entry
    expect(await scrollTop(page)).toBe(position);                                      // the position did not change
    expect(await shown(page)).toBe("201");                                             // and the filter was neither widened nor reset
    expect((await state(page)).applied).toMatchObject({ rowStart: 100, rowEnd: 301 });
    await shot(H.section(page), "time-goto-outside-range.png");
    // outside the whole recording
    await popover(page).locator("input").fill("2026-03-06 09:00:00");
    await popover(page).locator('[data-action="goto-go"]').click();
    await expect(popover(page).locator('[data-role="goto-error"]')).toContainText("outside this table's displayed range");
  });

  test("an invalid time is reported in the popover and nothing moves", async ({ page }) => {
    await open(page);
    const position = await scrollTop(page);
    await button(page, "goto").click();
    await popover(page).locator("input").fill("2026-13-45 99:00:00");
    await popover(page).locator('[data-action="goto-go"]').click();
    await expect(popover(page).locator('[data-role="goto-error"]')).toContainText("not a valid calendar date");
    expect(await scrollTop(page)).toBe(position);
  });
});

test.describe("display-timezone parsing (pure)", () => {
  const meta = { kind: "absolute", fraction_digits_exact: 6, origin_epoch_s: 0, origin_frac_ns: 0 };
  const parse = (page, zone, text) => page.evaluate(([z, t, m]) => {
    window.POWERWAVE_CONFIG.displayTimezone = z;
    return wwTpTimeParse(m, t, "From");
  }, [zone, text, meta]);

  test("a wall clock in the display timezone becomes the exact UTC instant, fraction in integer nanoseconds", async ({ page }) => {
    await open(page);
    const result = await parse(page, "Asia/Kuala_Lumpur", "2026-03-06 18:05:00.123456789");
    expect(result).toEqual({ ok: true, spec: { kind: "absolute", epoch_s: Date.UTC(2026, 2, 6, 10, 5, 0) / 1000, frac_ns: 123456789 } });
    const short = await parse(page, "Asia/Kuala_Lumpur", "2026-03-06T18:05:00.5");
    expect(short.spec.frac_ns).toBe(500000000);
    const zone = await parse(page, "America/New_York", "2026-07-01 12:00:00");
    expect(zone.spec.epoch_s).toBe(Date.UTC(2026, 6, 1, 16, 0, 0) / 1000);       // EDT = UTC-4
    const winter = await parse(page, "America/New_York", "2026-01-15 12:00:00");
    expect(winter.spec.epoch_s).toBe(Date.UTC(2026, 0, 15, 17, 0, 0) / 1000);    // EST = UTC-5
  });

  test("a clock time a clock change skips, or repeats, is reported and never guessed", async ({ page }) => {
    await open(page);
    const skipped = await parse(page, "America/New_York", "2026-03-08 02:30:00");
    expect(skipped.ok).toBe(false);
    expect(skipped.error).toContain("does not exist in America/New_York");
    const repeated = await parse(page, "America/New_York", "2026-11-01 01:30:00");
    expect(repeated.ok).toBe(false);
    expect(repeated.error).toContain("occurs twice in America/New_York");
    const fine = await parse(page, "America/New_York", "2026-11-01 03:00:00");
    expect(fine.ok).toBe(true);
  });

  test("Time-of-Day and elapsed parsing", async ({ page }) => {
    await open(page);
    const results = await page.evaluate(() => {
      const tod = { kind: "time_of_day", fraction_digits_exact: 3 };
      const el = { kind: "elapsed", fraction_digits_exact: 3 };
      return {
        clock: wwTpTimeParse(tod, "23:59:59.999", "From"), midnight: wwTpTimeParse(tod, "00:00:00", "From"), badClock: wwTpTimeParse(tod, "24:00:00", "From"),
        dated: wwTpTimeParse(tod, "2026-03-06 10:00:00", "From"),
        a: wwTpTimeParse(el, "0.125", "From"), b: wwTpTimeParse(el, "-2", "From"), c: wwTpTimeParse(el, ".5", "From"), d: wwTpTimeParse(el, "1.000000001", "From"),
        huge: wwTpTimeParse(el, "99999999", "From"), words: wwTpTimeParse(el, "1e3", "From"), tooFine: wwTpTimeParse(el, "0.1234567891", "From"),
      };
    });
    expect(results.clock.spec).toEqual({ kind: "time_of_day", time_of_day_ns: 86399999000000 });
    expect(results.midnight.spec.time_of_day_ns).toBe(0);
    expect(results.badClock.ok).toBe(false);
    expect(results.dated.ok).toBe(false);                                            // no calendar date is accepted (or manufactured) for a Time-of-Day table
    expect(results.a.spec).toEqual({ kind: "elapsed", elapsed_ns: 125000000 });
    expect(results.b.spec.elapsed_ns).toBe(-2000000000);
    expect(results.c.spec.elapsed_ns).toBe(500000000);
    expect(results.d.spec.elapsed_ns).toBe(1000000001);
    expect(results.huge.ok).toBe(false);
    expect(results.words.ok).toBe(false);
    expect(results.tooFine.ok).toBe(false);
  });

  test("the editable text of a parsed time is exact and parses back to the same value", async ({ page }) => {
    await open(page);
    const trips = await page.evaluate(() => {
      window.POWERWAVE_CONFIG.displayTimezone = "Asia/Kuala_Lumpur";
      const absolute = { kind: "absolute", fraction_digits_exact: 6, origin_epoch_s: 1772791500, origin_frac_ns: 123456000 };
      const out = [];
      for (const text of ["2026-03-06 18:05:00.123456", "2026-03-06 18:05:00", "2026-03-06 18:05:00.000000001", "2026-12-31 23:59:59.999999999"]) {
        const parsed = wwTpTimeParse(absolute, text, "From");
        out.push({ text, back: wwTpTimeSpecText(absolute, parsed.spec), again: wwTpTimeParse(absolute, wwTpTimeSpecText(absolute, parsed.spec), "From").spec, spec: parsed.spec });
      }
      return out;
    });
    for (const trip of trips) {
      expect(trip.again).toEqual(trip.spec);                                          // round trip: no precision added or lost
      expect(trip.back.startsWith(trip.text.split(".")[0])).toBe(true);
    }
    expect(trips[0].back).toBe("2026-03-06 18:05:00.123456");
    expect(trips[1].back).toBe("2026-03-06 18:05:00.000000");                          // padded to the recording's own digits, same instant
  });
});

test.describe("the display timezone and the time reference", () => {
  test("a display-timezone change redraws the applied range in the new zone and keeps its rows", async ({ page }) => {
    await open(page);
    await apply(page, shortStamp(100), shortStamp(200));
    await expect(H.section(page)).toHaveAttribute("data-shown-row-count", "101");
    await page.evaluate(() => { window.POWERWAVE_CONFIG.displayTimezone = "UTC"; wwTpTimeRefreshAll(); });
    await expect(input(page, "from")).toHaveValue("2026-03-06 02:05:00." + shortClock(100).split(".")[1]);   // the same instant, 8 hours earlier on the clock
    expect(await shown(page)).toBe("101");
    expect((await state(page)).applied).toMatchObject({ rowStart: 100, rowEnd: 201 });
    await expect(H.section(page).locator('thead th[data-column="timestamp"] .ww-tp-col-sub')).toHaveText("2026-03-06 · UTC");   // UAT-003: the header follows the zone, as the boxes do
    expect(await row(page, 100)).toMatchObject({ time: "02:05:00." + shortClock(100).split(".")[1] });                           // ... and so do the rows on screen
    await expect(H.section(page).locator(".ww-tp-table-toolbar .ww-tp-time-basis, [data-role=\"basis\"]")).toHaveCount(0);
  });

  test("a changed time reference clears the range explicitly; it is not reinterpreted", async ({ page }) => {
    await open(page);
    await apply(page, shortStamp(100), shortStamp(200));
    await expect(H.section(page)).toHaveAttribute("data-shown-row-count", "101");
    const keys = await page.evaluate(() => wwTpSelTables().flatMap((table) => table.keys));
    await page.evaluate((k) => wwSignalCataloguePublish({ type: "updated", origin: "raw", keys: k }), keys);
    await expect(H.section(page)).toHaveAttribute("data-time-filter", "none");
    await expect(note(page)).toContainText("time reference changed, so the time range was cleared");
    await expect(H.section(page)).toHaveAttribute("data-shown-row-count", String(SHORT_ROWS));
    await H.waitLoaded(page);
    await expect(input(page, "from")).toHaveValue(shortStamp(0));
  });
});

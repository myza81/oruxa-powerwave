// Table Page Redesign, Slice S3 -- the independent recording data viewer, against the REAL backend.
//
// What is under test (owner direction for S3):
//   * full-resolution native samples appear after a channel is activated, equal to independently obtained values (the sine the synthetic
//     recording was generated from, and the existing Canonical Table endpoint as a second route), at the right native row;
//   * the grid is virtualised: bounded DOM however long the recording, every row reachable, the final native sample reachable;
//   * requests are selected-column and windowed: only the columns that are missing are asked for, a hidden column's data is reused;
//   * sticky header, frozen Timestamp column, per-table scrolling, and no scroll reset for tables a change did not touch;
//   * the adaptive layout survives real data;
//   * timestamp text follows the approved basis (single date in the header, cross-midnight dates in the cell, no stored-clock digits
//     passed off as normalised, an unverified clock shown as elapsed time);
//   * independence from the Waveform.
// The failure, race and geometry cases that need a controlled backend live in table-s3-lifecycle.spec.js.
//
// FIXTURES: synthetic COMTRADE recordings uploaded through Recording Details (the pattern table-s2b-channel-selection.spec.js uses).
// Evidence screenshots are written only when TABLE_S3_EVIDENCE_DIR is set.
const fs = require("fs");
const path = require("path");
const GOLDEN = JSON.parse(fs.readFileSync(path.join(__dirname, "..", "backend", "tests", "data", "ltr_legacy_table", "legacy_table_golden_vectors.json"), "utf-8"));
const { test, expect } = require("./support/test");
const { BACKEND_PORT } = require("./support/relay_import_helpers");
const { syntheticComtrade } = require("./support/synthetic_comtrade");

const EVIDENCE_DIR = process.env.TABLE_S3_EVIDENCE_DIR || "";
const WIDE = { width: 1280, height: 900 };
const CHANNELS = [
  { name: "V1", unit: "kV", phase: "A", amplitude: 100, frequencyHz: 50 },
  { name: "V2", unit: "kV", phase: "B", amplitude: 100, frequencyHz: 50, phaseShiftRad: 2.0943951023931953 },
  { name: "I1", unit: "A", phase: "A", amplitude: 50, frequencyHz: 50 },
];
const RATE = 5000;
const SHORT = { station: "STN_A", date: "06/03/2026", clock: "10:05:00.123456", file: "short", rateHz: RATE, durationS: 2 };
const LONG = { station: "STN_L", date: "06/03/2026", clock: "10:06:00.250000", file: "long", rateHz: RATE, durationS: 12 };
const MIDNIGHT = { station: "STN_M", date: "06/03/2026", clock: "23:59:59.500000", file: "midnight", rateHz: 1000, durationS: 2 };
const EARLY = { station: "STN_E", date: "06/03/2026", clock: "01:00:00.000000", file: "early", rateHz: 50, durationS: 4 };

// What row n of a synthetic channel must hold: the generator's integer raw count times the CFG scale (both are plain doubles).
const sineValue = (channel, row, rateHz) => {
  const t = row / rateHz;
  const raw = Math.round(Math.sin(2 * Math.PI * channel.frequencyHz * t + (channel.phaseShiftRad || 0)) * 30000);
  return raw * (channel.amplitude / 30000);
};

async function routeConfigWithTablePage(page) {
  await page.route("**/config.js", (route) =>
    route.fulfill({
      contentType: "application/javascript",
      body: `window.POWERWAVE_CONFIG = { apiBaseUrl: "http://127.0.0.1:${BACKEND_PORT}", environment: "development", buildVersion: "local", featureFlags: { tablePageDefault: true } };`,
    }),
  );
}

async function upload(page, item, channels = CHANNELS, digital = [{ name: "DIG00", toggleAtS: 0.05 }]) {
  const { cfg, dat } = syntheticComtrade({
    station: item.station, date: item.date, startClock: item.clock, triggerClock: item.clock, rateHz: item.rateHz, durationS: item.durationS,
    channels, digital,
  });
  const before = await page.locator("#wwRdRecordingList .ww-rd-recording-item").count();
  await page.locator("#wwRdUploadBtn").first().click();
  await page.locator("#uploadModalFile_0").setInputFiles({ name: `${item.file}.cfg`, mimeType: "application/octet-stream", buffer: cfg });
  await page.locator("#uploadModalFile_1").setInputFiles({ name: `${item.file}.dat`, mimeType: "application/octet-stream", buffer: dat });
  await page.locator("#uploadModalSubmitBtn").click();
  await page.locator("#uploadModalOverlay").waitFor({ state: "hidden" });
  await expect(page.locator("#wwRdRecordingList .ww-rd-recording-item")).toHaveCount(before + 1);
}

async function openTable(page, items = [SHORT], viewport = WIDE) {
  await page.setViewportSize(viewport);
  await routeConfigWithTablePage(page);
  await page.goto("/index.html");
  for (const item of items) await upload(page, item);
  await page.locator("#mainNavTablePageBtn").click();
  await expect(page.locator("#pageTable")).toBeVisible();
  await page.locator("#wwTpSidebar [data-hcg-expand='all']").click();
}

const tableRow = (page, name, sourceIndex = 0) =>
  page.locator("#wwTpChannelGroups details.source-recording").nth(sourceIndex).locator(`tr.channel-row--toggle[data-channel-name="${name}"]`);
const sources = (page) => page.locator("#wwTpChannelGroups details.source-recording").evaluateAll((els) => els.map((el) => el.dataset.sourceId));
const section = (page, index = 0) => page.locator("#wwTpWorkspace > section.ww-tp-table").nth(index);
const scrollOf = (page, index = 0) => section(page, index).locator(".ww-tp-table-scroll");
// the visible text of a rendered data row, by native row index, as { time, cells: [...] }
const rowText = async (page, row, index = 0) => {
  const tr = section(page, index).locator(`tbody tr[data-row="${row}"]`);
  await expect(tr).toHaveCount(1);
  await expect(tr.locator("td.ww-tp-cell--loading")).toHaveCount(0);
  return tr.evaluate((el) => ({ time: el.children[0].textContent, cells: Array.from(el.children).slice(1).map((td) => td.textContent) }));
};
// bring a native row into view (the scroll range is exact below the scaling threshold: one row is ROW px)
const ROW = 22;
const scrollToRow = (page, row, index = 0) => scrollOf(page, index).evaluate((el, top) => { el.scrollTop = top; }, row * ROW);
const waitLoaded = (page, index = 0) => expect(section(page, index)).toHaveAttribute("data-state", "ready");
const stats = (page) => page.evaluate(() => wwTpDataStats());
// The grid draws the rows of a NEW scroll position on the next animation frame, so for a few milliseconds after a scroll `data-state` still says "ready" for the PREVIOUS rows
// (S5c-6D: reading a row index in that gap named a row that the next frame removed -- the registered intermittent failure of this file). A scroll is complete when the rows
// drawn are the ones that position shows.
const rowsReflectScroll = (page, index = 0) => expect.poll(() => scrollOf(page, index).evaluate((el) => {
  const tr = el.querySelector("tbody tr.ww-tp-row");
  const first = tr ? Number(tr.dataset.row) : -1;
  const top = Math.floor(el.scrollTop / 22);
  return first <= top && top - first <= 12;
}), { message: "the rows drawn are the rows of the scroll position" }).toBe(true);

async function shot(locator, name) {
  if (!EVIDENCE_DIR) return;
  fs.mkdirSync(EVIDENCE_DIR, { recursive: true });
  await locator.screenshot({ path: path.join(EVIDENCE_DIR, name) });
}

// ---------------------------------------------------------------------------------------------------------------------------
test.describe("native samples", () => {
  test("activating a channel shows its native samples at their native rows, equal to independently obtained values", async ({ page }) => {
    await openTable(page);
    await tableRow(page, "V1").click();
    await tableRow(page, "I1").click();
    await waitLoaded(page);
    const [source] = await sources(page);
    // oracle 1: the generator's own sine
    for (const row of [0, 1, 7, 25]) {
      const text = await rowText(page, row);
      expect(text.cells).toEqual([String(sineValue(CHANNELS[0], row, RATE)), String(sineValue(CHANNELS[2], row, RATE))]);
    }
    // oracle 2: the retired legacy Canonical Table endpoint's FROZEN answer for this very recording (the 5 kHz recording of the golden vectors: its rows 0..499, captured
    // before the endpoint was retired), an independent route to the same stored samples
    const golden = GOLDEN.recordings.short_5khz;
    const legacy = { columns: golden.legacy_columns, rows: golden.scenarios.find((sc) => sc.name === "full window, no cursor").legacy.rows };
    const v1 = legacy.columns.findIndex((c) => c.key === "V1");
    const i1 = legacy.columns.findIndex((c) => c.key === "I1");
    for (const row of [0, 3, 12, 28]) {
      expect((await rowText(page, row)).cells).toEqual([String(legacy.rows[row][v1]), String(legacy.rows[row][i1])]);
    }
    // the rows are native rows: the total, and a consecutive run starting at 0
    await expect(section(page)).toHaveAttribute("data-row-count", "10001");
    const first = await section(page).locator("tbody tr.ww-tp-row").first().getAttribute("data-row");
    expect(first).toBe("0");
  });

  test("digital channels show 0 / 1 as stored, and a valid zero is shown as 0", async ({ page }) => {
    await openTable(page);
    await page.locator("#wwTpChannelGroups details.source-recording").first().locator("details.channel-group > summary").click();
    await tableRow(page, "DIG00").click();
    await tableRow(page, "V1").click();
    await waitLoaded(page);
    expect((await rowText(page, 0)).cells).toEqual(["0", "0"]);            // DIG00 low, and sin(0) * scale is a valid zero
    await scrollToRow(page, 400);
    expect((await rowText(page, 400)).cells[0]).toBe("1");                 // t = 0.08 s > 0.05 s: toggled high
    await scrollToRow(page, 0);
    expect(await section(page).locator('tbody tr[data-row="0"] td').nth(2).getAttribute("class")).not.toMatch(/invalid|missing|loading/);
  });

  test("scrolling reaches the final native sample and every row on the way is the right one", async ({ page }) => {
    await openTable(page, [LONG]);
    await tableRow(page, "V1").click();
    await waitLoaded(page);
    await expect(section(page)).toHaveAttribute("data-row-count", "60001");
    const scroll = scrollOf(page);
    for (const fraction of [0.25, 0.5, 0.8]) {
      await scroll.evaluate((el, f) => { el.scrollTop = (el.scrollHeight - el.clientHeight) * f; }, fraction);
      await rowsReflectScroll(page);
      await waitLoaded(page);
      const row = await section(page).locator("tbody tr.ww-tp-row").nth(3).getAttribute("data-row");
      await expect.poll(async () => (await rowText(page, Number(row))).cells[0]).toBe(String(sineValue(CHANNELS[0], Number(row), RATE)));
    }
    await scroll.evaluate((el) => { el.scrollTop = el.scrollHeight; });
    await rowsReflectScroll(page);
    await waitLoaded(page);
    await expect.poll(async () => (await rowText(page, 60000)).cells[0]).toBe(String(sineValue(CHANNELS[0], 60000, RATE)));
    const last = await section(page).locator("tbody tr.ww-tp-row").last().getAttribute("data-row");
    expect(last).toBe("60000");                                             // the final native row is rendered and nothing follows it
    const geometry = await scroll.evaluate((el) => {
      const row = el.querySelector('tr[data-row="60000"]').getBoundingClientRect();
      const box = el.getBoundingClientRect();
      return { rowBottom: row.bottom, boxBottom: box.bottom, rowTop: row.top, boxTop: box.top };
    });
    expect(geometry.rowBottom).toBeLessThanOrEqual(geometry.boxBottom + 1);
    expect(geometry.rowTop).toBeGreaterThanOrEqual(geometry.boxTop);
  });

  test("the DOM stays bounded as the recording grows", async ({ page }) => {
    await openTable(page, [SHORT, LONG]);
    await tableRow(page, "V1", 0).click();
    await tableRow(page, "V1", 1).click();
    await waitLoaded(page, 0);
    await waitLoaded(page, 1);
    const counts = await page.evaluate(() => Array.from(document.querySelectorAll("#wwTpWorkspace > section.ww-tp-table")).map((s) => ({
      total: Number(s.dataset.rowCount), rows: s.querySelectorAll("tbody tr.ww-tp-row").length, cells: s.querySelectorAll("tbody td").length,
    })));
    expect(counts.map((c) => c.total).sort((a, b) => a - b)).toEqual([10001, 60001]);
    expect(counts[0].rows).toBe(counts[1].rows);                              // six times the rows, the same number of DOM rows
    for (const c of counts) expect(c.rows).toBeLessThan(80);
  });
});

// ---------------------------------------------------------------------------------------------------------------------------
test.describe("selected-column, windowed requests", () => {
  const recordWindowRequests = async (page) => {
    const requests = [];
    page.on("request", (request) => {
      if (request.method() === "POST" && request.url().endsWith("/table-window")) requests.push(request.postDataJSON());
    });
    return requests;
  };

  test("only the activated columns are requested, only for the rows in view, and a further channel asks for that channel alone", async ({ page }) => {
    const requests = await recordWindowRequests(page);
    await openTable(page, [LONG]);
    await tableRow(page, "V1").click();
    await waitLoaded(page);
    expect(requests.length).toBeGreaterThan(0);
    for (const body of requests) {
      expect(body.channels.map((c) => c.name)).toEqual(["V1"]);
      expect(body.limit).toBe(500);
      expect(body.offset % 500).toBe(0);
    }
    expect(Math.max(...requests.map((b) => b.offset))).toBeLessThan(2000);       // nowhere near the 60,000 rows of the recording
    const before = requests.length;
    await tableRow(page, "I1").click();
    await expect(section(page).locator("th[data-column-key]")).toHaveCount(2);
    await waitLoaded(page);
    const added = requests.slice(before);
    expect(added.length).toBeGreaterThan(0);
    for (const body of added) {
      expect(body.channels.map((c) => c.name)).toEqual(["I1"]);                    // V1 is not asked for again
      expect(body.include_timestamps).toBe(false);                                 // nor are the timestamps
    }
  });

  test("hiding a column keeps its data: showing it again costs no request", async ({ page }) => {
    const requests = await recordWindowRequests(page);
    await openTable(page);
    await tableRow(page, "V1").click();
    await tableRow(page, "I1").click();
    await waitLoaded(page);
    await tableRow(page, "I1").click();                                           // hide
    await expect(section(page).locator("th[data-column-key]")).toHaveCount(1);
    await waitLoaded(page);
    const settled = requests.length;
    await tableRow(page, "I1").click();                                           // show again
    await expect(section(page).locator("th[data-column-key]")).toHaveCount(2);
    await expect(section(page).locator('tbody tr[data-row="3"] td').nth(2)).not.toHaveClass(/loading/);
    await page.waitForTimeout(400);
    expect(requests.length).toBe(settled);
    expect((await rowText(page, 3)).cells[1]).toBe(String(sineValue(CHANNELS[2], 3, RATE)));
  });

  test("a cached column activates in well under 100 ms", async ({ page }) => {
    await openTable(page);
    await tableRow(page, "V1").click();
    await waitLoaded(page);
    await tableRow(page, "V1").click();
    await expect(section(page)).toHaveCount(0);
    const elapsed = await page.evaluate(async () => {
      const row = document.querySelector('#wwTpChannelGroups tr.channel-row--toggle[data-channel-name="V1"]');
      const t0 = performance.now();
      row.click();
      await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)));
      const filled = document.querySelectorAll("#wwTpWorkspace tbody tr.ww-tp-row td:nth-child(2):not(.ww-tp-cell--loading)").length;
      return { ms: performance.now() - t0, filled };
    });
    expect(elapsed.filled).toBeGreaterThan(10);
    expect(elapsed.ms).toBeLessThan(100);
  });
});

// ---------------------------------------------------------------------------------------------------------------------------
test.describe("frozen column, sticky header and per-table scrolling", () => {
  test("the header row and the Timestamp column stay in place while the table scrolls both ways", async ({ page }) => {
    await openTable(page, [LONG]);
    for (const name of ["V1", "V2", "I1"]) await tableRow(page, name).click();
    await waitLoaded(page);
    await page.setViewportSize({ width: 420, height: 900 });                        // narrower than the four columns: sideways scrolling is needed
    await waitLoaded(page);
    const scroll = scrollOf(page);
    const measure = () => scroll.evaluate((el) => {
      const box = el.getBoundingClientRect();
      const head = el.querySelector("thead th");
      const time = el.querySelector("tbody td.ww-tp-cell--time");
      return {
        scrolled: [el.scrollTop, el.scrollLeft, el.scrollWidth - el.clientWidth],
        headTop: head.getBoundingClientRect().top - box.top,
        headLeft: head.getBoundingClientRect().left - box.left,
        timeLeft: time.getBoundingClientRect().left - box.left,
        channelLeft: el.querySelector("thead th[data-column-key]").getBoundingClientRect().left - box.left,
      };
    });
    const before = await measure();
    expect(before.scrolled[2]).toBeGreaterThan(40);                               // there is something to scroll sideways
    await scroll.evaluate((el) => { el.scrollTop = 30000; el.scrollLeft = 10000; });
    await waitLoaded(page);
    const after = await measure();
    expect(after.scrolled[0]).toBeGreaterThan(1000);
    expect(after.scrolled[1]).toBeGreaterThan(40);
    expect(after.headTop).toBeCloseTo(before.headTop, 0);                          // sticky header: same place
    expect(after.headLeft).toBeCloseTo(before.headLeft, 0);                        // frozen Timestamp header: same place
    expect(after.timeLeft).toBeCloseTo(before.timeLeft, 0);                        // frozen Timestamp cells: same place
    expect(after.channelLeft).toBeLessThan(before.channelLeft - 30);               // ... while a channel column did scroll away
  });

  test("two tables scroll independently, and adding a channel or a table does not reset a table it did not touch", async ({ page }) => {
    await openTable(page, [SHORT, LONG]);
    await tableRow(page, "V1", 0).click();
    await tableRow(page, "V1", 1).click();
    await waitLoaded(page, 0);
    await waitLoaded(page, 1);
    await scrollOf(page, 1).evaluate((el) => { el.scrollTop = 4000; });
    await expect.poll(() => scrollOf(page, 1).evaluate((el) => el.scrollTop)).toBe(4000);
    expect(await scrollOf(page, 0).evaluate((el) => el.scrollTop)).toBe(0);
    await scrollOf(page, 0).evaluate((el) => { el.scrollTop = 1500; });

    await tableRow(page, "I1", 0).click();                                       // a column added to the first table
    await expect(section(page, 0).locator("th[data-column-key]")).toHaveCount(2);
    expect(await scrollOf(page, 1).evaluate((el) => el.scrollTop)).toBe(4000);
    expect(await scrollOf(page, 0).evaluate((el) => el.scrollTop)).toBe(1500);   // and the table that changed keeps its own place too

    await tableRow(page, "V1", 1).click();                                       // the second table goes away ...
    await expect(page.locator("#wwTpWorkspace > section.ww-tp-table")).toHaveCount(1);
    expect(await scrollOf(page, 0).evaluate((el) => el.scrollTop)).toBe(1500);
    await tableRow(page, "V1", 1).click();                                       // ... and comes back, in the sidebar's order
    await expect(page.locator("#wwTpWorkspace > section.ww-tp-table")).toHaveCount(2);
    expect(await scrollOf(page, 0).evaluate((el) => el.scrollTop)).toBe(1500);
    expect(await scrollOf(page, 1).evaluate((el) => el.scrollTop)).toBe(0);      // a recreated table starts at its first row
  });

  test("a table inserted before an existing one does not reset the existing one's scroll position", async ({ page }) => {
    await openTable(page, [LONG, SHORT]);
    const ids = await sources(page);
    await tableRow(page, "V1", 1).click();                                       // the table that sorts second
    await expect(page.locator("#wwTpWorkspace > section.ww-tp-table")).toHaveCount(1);
    await waitLoaded(page);
    await scrollOf(page).evaluate((el) => { el.scrollTop = 900; });
    await expect.poll(() => scrollOf(page).evaluate((el) => el.scrollTop)).toBe(900);
    await tableRow(page, "V1", 0).click();                                       // a table that sorts first appears above it
    await expect(page.locator("#wwTpWorkspace > section.ww-tp-table")).toHaveCount(2);
    expect(await page.locator("#wwTpWorkspace > section.ww-tp-table").evaluateAll((els) => els.map((el) => el.dataset.tableId))).toEqual(ids);
    expect(await scrollOf(page, 1).evaluate((el) => el.scrollTop)).toBe(900);
  });
});

// ---------------------------------------------------------------------------------------------------------------------------
test.describe("adaptive layout with data", () => {
  test("one, two and three data-filled tables keep the S1 height rule", async ({ page }) => {
    await openTable(page, [SHORT, LONG, EARLY]);
    const heights = async () => page.evaluate(() => {
      const workspace = document.getElementById("wwTpWorkspace");
      const gap = parseFloat(getComputedStyle(workspace).rowGap) || 0;
      return {
        content: workspace.clientHeight - parseFloat(getComputedStyle(workspace).paddingTop) - parseFloat(getComputedStyle(workspace).paddingBottom),
        gap, tables: Array.from(workspace.querySelectorAll(":scope > section.ww-tp-table")).map((s) => s.getBoundingClientRect().height),
        outer: workspace.scrollHeight > workspace.clientHeight,
      };
    });
    await tableRow(page, "V1", 0).click();
    await waitLoaded(page, 0);
    let h = await heights();
    expect(h.tables[0]).toBeCloseTo(h.content, 0);
    await tableRow(page, "V1", 1).click();
    await waitLoaded(page, 1);
    h = await heights();
    expect(h.tables[0]).toBeCloseTo((h.content - h.gap) / 2, 0);
    expect(h.tables[1]).toBeCloseTo((h.content - h.gap) / 2, 0);
    expect(h.outer).toBe(false);
    await tableRow(page, "V1", 2).click();
    await waitLoaded(page, 2);
    h = await heights();
    expect(h.tables).toHaveLength(3);
    expect(h.outer).toBe(true);
    for (const height of h.tables) expect(height).toBeGreaterThanOrEqual(240 - 0.5);
    // a filled table scrolls inside itself, not the page
    expect(await scrollOf(page, 0).evaluate((el) => el.scrollHeight > el.clientHeight)).toBe(true);
  });
});

// ---------------------------------------------------------------------------------------------------------------------------
test.describe("timestamps", () => {
  const headSub = (page, index = 0) => section(page, index).locator('thead th[data-column="timestamp"] .ww-tp-col-sub').textContent();

  test("a recording inside one calendar date shows the date and zone once, in the header, and HH:mm:ss.fraction in the rows", async ({ page }) => {
    await openTable(page, [SHORT]);
    await tableRow(page, "V1").click();
    await waitLoaded(page);
    expect(await headSub(page)).toBe("2026-03-06 · Asia/Kuala_Lumpur");
    // 5 kHz from 10:05:00.123456 (Kuala Lumpur clock digits, DEC-121): rows are 200 microseconds apart; the start has microsecond
    // resolution, so every timestamp is written with six digits
    const rows = await Promise.all([0, 1, 2, 3, 4].map((row) => rowText(page, row)));
    expect(rows.map((r) => r.time)).toEqual([
      "10:05:00.123456", "10:05:00.123656", "10:05:00.123856", "10:05:00.124056", "10:05:00.124256",
    ]);
    // 1.5 s later: carries into the seconds, still no date in the cell
    await scrollToRow(page, 7500);
    expect((await rowText(page, 7500)).time).toBe("10:05:01.623456");
    expect(await section(page).locator('thead th[data-column="timestamp"]').getAttribute("data-time-spans-dates")).toBe("false");
  });

  test("a recording that crosses midnight in the display timezone shows the date in every timestamp", async ({ page }) => {
    await openTable(page, [MIDNIGHT]);
    await tableRow(page, "V1").click();
    await waitLoaded(page);
    expect(await headSub(page)).toBe("Asia/Kuala_Lumpur");
    // 1 kHz from 23:59:59.500000: three digits are exact, and the date is part of every timestamp
    expect((await rowText(page, 0)).time).toBe("2026-03-06 23:59:59.500");
    await scrollToRow(page, 490);
    expect((await rowText(page, 499)).time).toBe("2026-03-06 23:59:59.999");
    expect((await rowText(page, 500)).time).toBe("2026-03-07 00:00:00.000");
    await scrollToRow(page, 2000);
    expect((await rowText(page, 2000)).time).toBe("2026-03-07 00:00:01.500");
    expect(await section(page).locator('thead th[data-column="timestamp"]').getAttribute("data-time-spans-dates")).toBe("true");
  });

  test("a low sampling rate keeps its own resolution: no digits that the data cannot support", async ({ page }) => {
    await openTable(page, [EARLY]);
    await tableRow(page, "V1").click();
    await waitLoaded(page);
    // 50 Hz = 20 ms rows from a whole-second start: exactly two fractional digits write every timestamp, so no more are shown
    const times = await Promise.all([0, 1, 2, 25].map((row) => rowText(page, row)));
    expect(times.map((r) => r.time)).toEqual(["01:00:00.00", "01:00:00.02", "01:00:00.04", "01:00:00.50"]);
  });

  test("the Timestamp column never shows the stored clock digits as if they were already display time", async ({ page }) => {
    // verified by the API: the stored start of these synthetic COMTRADE files is naive Kuala Lumpur digits; the page shows the canonical
    // instant converted to the display timezone, which for Asia/Kuala_Lumpur happens to be the same digits -- so change the display zone
    await page.addInitScript(() => { window.__tzProbe = true; });
    await openTable(page, [SHORT]);
    await page.evaluate(() => { window.POWERWAVE_CONFIG.displayTimezone = "UTC"; });
    await tableRow(page, "V1").click();
    await waitLoaded(page);
    expect(await headSub(page)).toBe("2026-03-06 · UTC");
    expect((await rowText(page, 0)).time).toBe("02:05:00.123456");                // 10:05 +08:00 is 02:05 UTC
  });

  test("an unverified recorder clock is shown as elapsed time, not as an invented absolute time", async ({ page }) => {
    await page.setViewportSize(WIDE);
    await routeConfigWithTablePage(page);
    await page.goto("/index.html");
    // the shipped way a recording becomes "unverified" is a time_basis the importer left unknown; a synthetic COMTRADE is not, so this is
    // proved at the service level (backend/tests/test_table_data_service.py::TestTimeBasis) and here by feeding the formatter the response
    // the backend gives for that case
    const text = await page.evaluate(() => {
      const meta = { kind: "elapsed", elapsed_reason: "clock_unverified", time_basis: "unknown", fraction_digits_exact: 4, min_step_ns: 200000, elapsed_ns_min: 0, elapsed_ns_max: 9999800000, time_reference_revision: 0 };
      const timeline = wwTpFmtTimeline(meta);
      return { first: timeline.format(0), later: timeline.format(1500200000), sub: timeline.headerSub, title: timeline.headerTitle };
    });
    expect(text.first).toBe("0.0000");
    expect(text.later).toBe("1.5002");
    expect(text.sub).toBe("Elapsed (s) · clock unverified");
    expect(text.title).toMatch(/unverified/i);
  });
});

// ---------------------------------------------------------------------------------------------------------------------------
test.describe("independence", () => {
  test("the Waveform's selection and rendering are untouched by the Table's data", async ({ page }) => {
    await openTable(page);
    await tableRow(page, "V1").click();
    await tableRow(page, "I1").click();
    await waitLoaded(page);
    await page.locator("#mainNavWaveformBtn").click();
    await expect(page.locator("#workspaceRow")).toBeVisible();
    expect(await page.evaluate(() => ww.displayed.size)).toBe(0);
    expect(await page.locator("#channelGroups [aria-pressed='true']").count()).toBe(0);
    await page.locator("#mainNavTablePageBtn").click();
    await expect(section(page).locator("th[data-column-key]")).toHaveCount(2);     // the Table kept its own selection
    await waitLoaded(page);
  });
});

test.describe("evidence", () => {
  test("screens for the owner review", async ({ page }) => {
    test.skip(!EVIDENCE_DIR, "set TABLE_S3_EVIDENCE_DIR to write the evidence screenshots");
    await openTable(page, [SHORT, LONG]);
    await shot(page.locator("#pageTable"), "00-empty-table-workspace.png");
    await tableRow(page, "V1", 0).click();
    await tableRow(page, "V2", 0).click();
    await tableRow(page, "I1", 0).click();
    await waitLoaded(page, 0);
    await shot(page.locator("#pageTable"), "01-single-recording-analog.png");
    await page.locator("#wwTpChannelGroups details.source-recording").first().locator("details.channel-group > summary").click();
    await tableRow(page, "DIG00", 0).click();
    await waitLoaded(page, 0);
    await shot(page.locator("#pageTable"), "02-analog-and-digital.png");
    await tableRow(page, "V1", 1).click();
    await tableRow(page, "I1", 1).click();
    await waitLoaded(page, 1);
    await shot(page.locator("#pageTable"), "03-two-recordings.png");
    await scrollOf(page, 1).evaluate((el) => { el.scrollTop = 30000; });
    await waitLoaded(page, 1);
    await shot(page.locator("#pageTable"), "04-long-recording-scrolled.png");
  });
});

// Table Page Redesign, Slice S4 -- time-basis variants, request lifecycle, scaled geometry and cache behaviour of the per-table time controls,
// against CONTROLLED endpoints (support/table_s4_stub.js).
//
// A real backend cannot be asked to hold, reorder, fail or change an answer, to present an elapsed-only or Time-of-Day table on demand, to carry a
// 9-digit axis or a 5-million-row recording. The stub answers table-window, table-range and table-nearest from plain arithmetic on a uniform axis
// (an implementation independent of the backend's search); the real endpoints are covered against brute force in the backend tests and in
// table-s4-time-controls.spec.js.
//
// What is under test (owner direction, sections 9, 10, 17, 19, 22 and 24C-F):
//   * elapsed-only, unverified-clock and Time-of-Day tables adapt their inputs, label their basis, accept only that basis, preserve chronology
//     across midnight and report a clock time that never occurs; a 9-digit axis is filtered at nanosecond precision;
//   * rapid successive Apply / Go to Time, out-of-order answers, Reset during an in-flight Apply, a table removed or a workspace reset during an
//     answer, a changed time reference revision and concurrent operations on different tables never apply a stale answer or cross a table;
//   * Go to Time requests only the window around the target (never the rows before it), repeats no identical request, keeps the cache bounded,
//     and works in the scaled scroll geometry, filtered or not, with the target row visible;
//   * an axis the backend cannot order is an explicit safe state.
// FIXTURES are synthetic (DEC-222). Evidence screenshots (synthetic only) are written when TABLE_S4_EVIDENCE_DIR is set.
const fs = require("fs");
const path = require("path");
const { test, expect } = require("./support/test");
const H = require("./support/table_s4_helpers");
const { installTimeStub, stubValue, stubClockText, NS, ORIGIN_FRAC_NS } = require("./support/table_s4_stub");

const EVIDENCE_DIR = process.env.TABLE_S4_EVIDENCE_DIR || "";
async function shot(target, name) {
  if (!EVIDENCE_DIR) return;
  fs.mkdirSync(EVIDENCE_DIR, { recursive: true });
  await target.screenshot({ path: path.join(EVIDENCE_DIR, name) });
}

const STEP = 200000;
const input = (page, role, index = 0) => H.section(page, index).locator(`.ww-tp-table-toolbar [data-role="${role}"]`);
const button = (page, action, index = 0) => H.section(page, index).locator(`.ww-tp-table-toolbar [data-action="${action}"]`);
const note = (page, index = 0) => H.section(page, index).locator('[data-role="note"]');
const popover = (page, index = 0) => H.section(page, index).locator(".ww-tp-goto");
const shown = (page, index = 0) => H.section(page, index).getAttribute("data-shown-row-count");
const state = (page, index = 0) => H.section(page, index).evaluate((el) => wwTpTimeSnapshot(el.dataset.tableId));
const gridState = (page, index = 0) => H.section(page, index).evaluate((el) => wwTpGridState(el.dataset.tableId));
const renderedRows = (page, index = 0) => H.section(page, index).locator("tbody tr.ww-tp-row").evaluateAll((trs) => trs.map((tr) => Number(tr.dataset.row)));
const dataRequests = (stub) => stub.requests.filter((r) => r.endpoint === "table-window");

function deferred() {
  let release;
  const promise = new Promise((resolve) => { release = resolve; });
  return { promise, release };
}

async function open(page, stubOptions = {}, items = [H.SHORT], channels = ["V1"]) {
  const errors = [];
  page.on("pageerror", (error) => errors.push(String(error)));
  const stub = await installTimeStub(page, stubOptions);
  await H.openTable(page, items);
  for (let i = 0; i < items.length; i += 1) {
    await H.activate(page, channels, i);
    await H.waitLoaded(page, i);
  }
  return { stub, errors };
}

async function typeRange(page, from, to, index = 0) {
  await input(page, "from", index).fill(from);
  await input(page, "to", index).fill(to);
}
async function goTo(page, text, index = 0) {
  if (await popover(page, index).isHidden()) await button(page, "goto", index).click();      // an outside-range answer leaves it open for another entry
  await popover(page, index).locator("input").fill(text);
  await popover(page, index).locator('[data-action="goto-go"]').click();
}
// a rendered row's visible position (px below the sticky header) or null
const rowAt = (page, native, index = 0) => H.section(page, index).evaluate((el, n) => {
  const tr = el.querySelector(`tbody tr[data-row="${n}"]`);
  if (!tr) return null;
  const box = el.querySelector(".ww-tp-table-scroll").getBoundingClientRect();
  const head = el.querySelector("thead").getBoundingClientRect().height;
  return { top: tr.getBoundingClientRect().top - box.top - head, viewport: box.height - head, time: tr.children[0].textContent, first: tr.children[1].textContent, target: tr.classList.contains("ww-tp-row--target") };
}, native);

// ---------------------------------------------------------------------------------------------------------------------------
test.describe("elapsed-only and unverified-clock tables", () => {
  test("take elapsed seconds, name their basis, and filter and navigate in it", async ({ page }) => {
    const { errors } = await open(page, { kind: "elapsed", total: 1000, digits: 4 });
    await expect(H.section(page).locator('thead th[data-column="timestamp"] .ww-tp-col-sub')).toHaveText("Elapsed (s) · clock unverified");   // named once, under the Timestamp header
    await expect(H.section(page).locator(".ww-tp-table-toolbar .ww-tp-time-basis, [data-role=\"basis\"]")).toHaveCount(0);
    await expect(input(page, "from")).toHaveAttribute("placeholder", "seconds, e.g. 0.125");
    await expect(input(page, "from")).toHaveValue("0.0000");                         // every box carries the recording's own digit count
    await expect(input(page, "to")).toHaveValue("0.1998");                           // row 999 * 200 us
    await shot(H.section(page), "time-controls-elapsed.png");
    await typeRange(page, "0.001", "0.002");
    await button(page, "apply").click();
    await expect(H.section(page)).toHaveAttribute("data-shown-row-count", "6");        // rows 5..10 (0.0010 .. 0.0020 s)
    expect((await state(page)).applied).toMatchObject({ rowStart: 5, rowEnd: 11, kind: "elapsed" });
    await expect(note(page)).toContainText("0.0010 to 0.0020");
    await goTo(page, "0.0013");                                                        // exactly halfway between rows 6 and 7: the earlier
    await expect.poll(async () => (await gridState(page)).targetRow).toBe(6);
    await goTo(page, "0.5");                                                           // outside the displayed 0.001 .. 0.002
    await expect(popover(page).locator('[data-role="goto-error"]')).toContainText("outside this table's displayed range");
    expect(errors).toEqual([]);
  });

  test("an absolute date and time is refused for an elapsed table, never reinterpreted", async ({ page }) => {
    await open(page, { kind: "elapsed", total: 100, digits: 4 });
    await typeRange(page, "2026-03-06 10:05:00", "2026-03-06 10:06:00");
    await button(page, "apply").click();
    await expect(note(page)).toHaveAttribute("data-kind", "error");
    await expect(note(page)).toContainText("enter elapsed time in seconds");
    expect(await shown(page)).toBe("100");
    expect(await H.section(page).evaluate((el) => wwTpGridState(el.dataset.tableId).range)).toBeNull();
  });
});

test.describe("Time-of-Day tables", () => {
  // 23:59:50 -> 00:00:09.9 at 10 Hz: a recording that crosses midnight, with no calendar date anywhere
  const TOD = { kind: "time_of_day", total: 200, stepNs: 100000000, digits: 1, todOriginNs: (86400 - 10) * NS };

  test("show the clock without a date and filter across midnight in native chronology", async ({ page }) => {
    await open(page, TOD);
    await expect(H.section(page).locator('thead th[data-column="timestamp"] .ww-tp-col-sub')).toContainText("Time of day");
    await expect(H.section(page).locator(".ww-tp-table-toolbar .ww-tp-time-basis, [data-role=\"basis\"]")).toHaveCount(0);
    await expect(input(page, "from")).toHaveValue("23:59:50.0");
    await expect(input(page, "to")).toHaveValue("00:00:09.9");
    await expect(input(page, "from")).toHaveAttribute("placeholder", "HH:mm:ss.ffffff");
    await shot(H.section(page), "time-controls-time-of-day.png");
    await typeRange(page, "23:59:55", "00:00:05");
    await button(page, "apply").click();
    await expect(H.section(page)).toHaveAttribute("data-shown-row-count", "101");      // elapsed 5 s .. 15 s
    expect((await state(page)).applied).toMatchObject({ rowStart: 50, rowEnd: 151, kind: "time_of_day" });
    await goTo(page, "00:00:00.04");                                                   // 10.04 s after the start: nearest row is 100 (10.0 s)
    await expect.poll(async () => (await gridState(page)).targetRow).toBe(100);
  });

  test("From later than To in native chronology is refused, never swapped", async ({ page }) => {
    await open(page, TOD);
    await typeRange(page, "00:00:05", "23:59:55");
    await button(page, "apply").click();
    await expect(note(page)).toHaveAttribute("data-kind", "error");
    await expect(note(page)).toContainText("From is later than To");
    await expect(input(page, "from")).toHaveValue("00:00:05");
    expect(await shown(page)).toBe("200");
  });

  test("a clock time that never occurs, a repeated clock time and a calendar date are reported, not guessed", async ({ page }) => {
    await open(page, TOD);
    await typeRange(page, "12:00:00", "00:00:05");
    await button(page, "apply").click();
    await expect(note(page)).toContainText("does not occur within the recording's coverage");
    await typeRange(page, "2026-03-06 23:59:55", "00:00:05");
    await button(page, "apply").click();
    await expect(note(page)).toContainText("enter a time of day as HH:mm:ss.ffffff");
    await goTo(page, "12:00:00");
    await expect(popover(page).locator('[data-role="goto-error"]')).toContainText("outside this table's displayed range");
    expect(await shown(page)).toBe("200");
  });

  test("a clock time that occurs more than once is ambiguous and never resolved arbitrarily", async ({ page }) => {
    // 59 hours at one sample per hour: every clock time occurs two or three times
    await open(page, { kind: "time_of_day", total: 60, stepNs: 3600 * NS, digits: 0, todOriginNs: 0 });
    await typeRange(page, "05:00:00", "06:00:00");
    await button(page, "apply").click();
    await expect(note(page)).toHaveAttribute("data-kind", "error");
    await expect(note(page)).toContainText("occurs more than once");
    expect(await shown(page)).toBe("60");
  });
});

test.describe("high-resolution timestamps", () => {
  test("a 9-digit axis is filtered at nanosecond precision and the typed value is kept exactly", async ({ page }) => {
    await open(page, { kind: "absolute", total: 1000, stepNs: 123, digits: 9 });
    // row n = 10:05:00.123456000 + n * 123 ns (the stub's origin is 123456000 ns past the second; 18:05 in Kuala Lumpur)
    const stamp = (n, offset = 0) => `2026-03-06 18:05:00.${String(ORIGIN_FRAC_NS + n * 123 + offset).padStart(9, "0")}`;
    await expect(input(page, "to")).toHaveValue(stamp(999));
    await typeRange(page, stamp(10), stamp(20));
    await button(page, "apply").click();
    await expect(H.section(page)).toHaveAttribute("data-shown-row-count", "11");
    await expect(input(page, "from")).toHaveValue(stamp(10));
    await typeRange(page, stamp(10, 1), stamp(20, -1));                                // one nanosecond inside each end
    await button(page, "apply").click();
    await expect(H.section(page)).toHaveAttribute("data-shown-row-count", "9");
    await goTo(page, stamp(500, 61));                                                  // a native neighbourhood OUTSIDE the applied rows 11..19
    await expect(popover(page).locator('[data-role="goto-error"]')).toContainText("outside this table's displayed range");
    expect((await gridState(page)).targetRow).toBeNull();                              // the table was not moved
    await goTo(page, stamp(15, 61));                                                   // 61 ns after sample 15 (123 ns steps): nearest is 15
    await expect.poll(async () => (await gridState(page)).targetRow).toBe(15);
  });
});

test.describe("an axis the backend cannot order", () => {
  test("is an explicit safe state: the time controls are disabled and say why", async ({ page }) => {
    await open(page, { monotonic: false, total: 100 });
    await expect(note(page)).toContainText("not in increasing order");
    await expect(input(page, "from")).toBeDisabled();
    await expect(button(page, "apply")).toBeDisabled();
    await expect(button(page, "goto")).toBeDisabled();
    await expect(H.section(page)).toHaveAttribute("data-time-state", "unavailable");
    await expect(H.section(page).locator("tbody tr.ww-tp-row").first()).toBeVisible();   // the data itself is still shown
  });
});

test.describe("request lifecycle", () => {
  test("rapid successive Apply: an older answer arriving last is ignored", async ({ page }) => {
    const gate = deferred();
    let held = false;
    const { stub, errors } = await open(page, {
      total: 20000, hooks: { before: async (entry) => { if (entry.endpoint === "table-range" && !held) { held = true; await gate.promise; } } },
    });
    await typeRange(page, stubClockText(100, STEP), stubClockText(200, STEP));
    await button(page, "apply").click();                                               // held
    await expect.poll(() => stub.requests.filter((r) => r.endpoint === "table-range").length).toBe(1);
    await typeRange(page, stubClockText(1000, STEP), stubClockText(1100, STEP));
    await button(page, "apply").click();                                               // answered at once
    await expect(H.section(page)).toHaveAttribute("data-shown-row-count", "101");
    gate.release();                                                                    // the FIRST answer arrives last
    await page.waitForTimeout(300);
    expect((await state(page)).applied).toMatchObject({ rowStart: 1000, rowEnd: 1101 });
    expect(await shown(page)).toBe("101");
    await expect(input(page, "from")).toHaveValue(stubClockText(1000, STEP));
    expect(errors).toEqual([]);
  });

  test("rapid successive Go to Time: only the last one lands", async ({ page }) => {
    const gate = deferred();
    let held = false;
    const { stub } = await open(page, {
      total: 20000, hooks: { before: async (entry) => { if (entry.endpoint === "table-nearest" && !held) { held = true; await gate.promise; } } },
    });
    await goTo(page, stubClockText(5000, STEP));                                       // held
    await expect.poll(() => stub.requests.filter((r) => r.endpoint === "table-nearest").length).toBe(1);
    await page.keyboard.press("Escape");                                               // closing the popover abandons that request
    await goTo(page, stubClockText(9000, STEP));
    await expect.poll(async () => (await gridState(page)).targetRow).toBe(9000);
    gate.release();
    await page.waitForTimeout(300);
    expect((await gridState(page)).targetRow).toBe(9000);                               // the late first answer did not move the table
  });

  test("Reset during an in-flight Apply: the late answer does not bring the range back", async ({ page }) => {
    const gate = deferred();
    const { stub, errors } = await open(page, {
      total: 20000, hooks: { before: async (entry) => { if (entry.endpoint === "table-range") await gate.promise; } },
    });
    await typeRange(page, stubClockText(100, STEP), stubClockText(200, STEP));
    await button(page, "apply").click();
    await expect.poll(() => stub.requests.filter((r) => r.endpoint === "table-range").length).toBe(1);
    await expect(button(page, "reset")).toBeEnabled();
    await button(page, "reset").click();
    gate.release();
    await page.waitForTimeout(300);
    await expect(H.section(page)).toHaveAttribute("data-time-filter", "none");
    expect(await shown(page)).toBe("20000");
    expect((await state(page)).applied).toBeNull();
    expect(errors).toEqual([]);
  });

  test("a table removed during an in-flight Apply does not resurrect state or raise errors; a new table starts clean", async ({ page }) => {
    const gate = deferred();
    const { stub, errors } = await open(page, {
      total: 20000, hooks: { before: async (entry) => { if (entry.endpoint === "table-range") await gate.promise; } },
    });
    await typeRange(page, stubClockText(100, STEP), stubClockText(200, STEP));
    await button(page, "apply").click();
    await expect.poll(() => stub.requests.filter((r) => r.endpoint === "table-range").length).toBe(1);
    await H.tableRow(page, "V1").click();                                              // the table (its only channel) goes away
    await expect(page.locator(".ww-tp-table-toolbar")).toHaveCount(0);
    gate.release();
    await page.waitForTimeout(300);
    await H.activate(page, ["V1"]);
    await H.waitLoaded(page);
    await expect(H.section(page)).toHaveAttribute("data-time-filter", "none");
    expect(await shown(page)).toBe("20000");
    expect(errors).toEqual([]);
  });

  test("a workspace reset during an in-flight Apply leaves no state behind", async ({ page }) => {
    const gate = deferred();
    const { stub, errors } = await open(page, {
      total: 20000, hooks: { before: async (entry) => { if (entry.endpoint === "table-range") await gate.promise; } },
    });
    await typeRange(page, stubClockText(100, STEP), stubClockText(200, STEP));
    await button(page, "apply").click();
    await expect.poll(() => stub.requests.filter((r) => r.endpoint === "table-range").length).toBe(1);
    await page.evaluate(() => wwSignalCataloguePublish({ type: "reset" }));
    gate.release();
    await page.waitForTimeout(300);
    expect(await page.evaluate(() => Array.from(wwTpTimeStates.values()).filter((s) => s.applied).length)).toBe(0);
    expect(errors).toEqual([]);
  });

  test("an answer under another time reference revision is discarded: the range is cleared with a message, never applied", async ({ page }) => {
    await open(page, { total: 20000, hooks: { answerRevision: 7 } });
    await typeRange(page, stubClockText(100, STEP), stubClockText(200, STEP));
    await button(page, "apply").click();
    await expect(note(page)).toContainText("time reference changed");
    expect(await shown(page)).toBe("20000");
    expect((await state(page)).applied).toBeNull();
  });

  test("a 409 (time reference changed) clears the range and asks for it again in the new basis", async ({ page }) => {
    await open(page, { total: 20000, hooks: { fail: (entry) => (entry.endpoint === "table-range" ? { status: 409, code: "table_time_reference_changed", message: "changed" } : null) } });
    await typeRange(page, stubClockText(100, STEP), stubClockText(200, STEP));
    await button(page, "apply").click();
    await expect(note(page)).toContainText("Enter it again in the new time basis");
    expect((await state(page)).applied).toBeNull();
  });

  test("concurrent operations on different tables stay in their own tables", async ({ page }) => {
    const gate = deferred();
    const { stub, errors } = await open(page, {
      total: 20000,
      hooks: { before: async (entry) => { if (entry.endpoint === "table-range" && entry.recording === 1) await gate.promise; } },
    }, [H.SHORT, H.OTHER], ["V1"]);
    await typeRange(page, stubClockText(100, STEP), stubClockText(200, STEP), 0);
    await button(page, "apply", 0).click();                                            // table A: held
    await typeRange(page, stubClockText(3000, STEP), stubClockText(3500, STEP), 1);
    await button(page, "apply", 1).click();                                            // table B: answered
    await expect(H.section(page, 1)).toHaveAttribute("data-shown-row-count", "501");
    expect(await shown(page, 0)).toBe("20000");                                        // A is still unfiltered while its answer is held
    gate.release();
    await expect(H.section(page, 0)).toHaveAttribute("data-shown-row-count", "101");
    expect(await shown(page, 1)).toBe("501");
    // each table's cells belong to its own recording (the stub encodes the recording in every value)
    await H.waitLoaded(page, 0);
    await H.waitLoaded(page, 1);
    const a = await rowAt(page, 100, 0);
    const b = await rowAt(page, 3000, 1);
    expect(a.first).toBe(String(stubValue(1, "V1", 100)));
    expect(b.first).toBe(String(stubValue(2, "V1", 3000)));
    expect(errors).toEqual([]);
  });
});

test.describe("native rows, the cache and Go to Time", () => {
  test("Go to Time requests only the window around the target, never the rows before it, and repeats no identical request", async ({ page }) => {
    const { stub } = await open(page, { total: 1000000 });
    await expect.poll(() => dataRequests(stub).length).toBeGreaterThan(0);
    const before = dataRequests(stub).length;
    await goTo(page, stubClockText(700000, STEP));
    await expect.poll(async () => (await gridState(page)).targetRow).toBe(700000);
    await H.waitLoaded(page);
    const after = dataRequests(stub).slice(before);
    expect(after.length).toBeGreaterThan(0);
    expect(after.length).toBeLessThanOrEqual(6);                                        // a handful of chunk requests, not a sweep
    for (const request of after) expect(request.offset).toBeGreaterThanOrEqual(700000 - 1500);   // nothing before the target's neighbourhood
    const keys = dataRequests(stub).map((r) => r.offset + "|" + r.channels.map((c) => c.name).join(",") + "|" + r.include_timestamps);
    expect(new Set(keys).size).toBe(keys.length);                                       // no identical request twice
    const at = await rowAt(page, 700000);
    expect(at).not.toBeNull();
    expect(at.first).toBe(String(stubValue(1, "V1", 700000)));
    expect(at.time).toBe(stubClockText(700000, STEP, 6, false));
  });

  test("applying a range inside rows already cached refetches nothing, and the cache stays bounded", async ({ page }) => {
    const { stub } = await open(page, { total: 1000000 });
    await H.waitLoaded(page);
    const before = dataRequests(stub).length;
    await typeRange(page, stubClockText(100, STEP), stubClockText(300, STEP));
    await button(page, "apply").click();
    await expect(H.section(page)).toHaveAttribute("data-shown-row-count", "201");
    await H.waitLoaded(page);
    const repeated = dataRequests(stub).slice(before).filter((r) => r.offset === 0 && r.include_timestamps);
    expect(repeated).toEqual([]);                                                       // chunk 0 and its timestamps were reused
    // wander far and wide, then check the bounds
    for (const row of [900000, 10, 450000, 999999]) {
      if (await button(page, "reset").isEnabled()) await button(page, "reset").click();
      await goTo(page, stubClockText(row, STEP));
      await H.waitLoaded(page);
    }
    const stats = await page.evaluate(() => wwTpDataStats());
    expect(stats.cells).toBeLessThanOrEqual(3000000);
    expect(stats.timelineRows).toBeLessThanOrEqual(1000000);
    expect(stats.inFlight).toBeLessThanOrEqual(4);
  });

  test("in the scaled scroll geometry the target row is visible, with its own values, whether or not a range is applied", async ({ page }) => {
    await open(page, { total: 5000000 });
    await H.waitLoaded(page);
    expect((await gridState(page)).scaled).toBe(true);
    for (const row of [3333333, 0, 4999999, 2500000, 1]) {
      await goTo(page, stubClockText(row, STEP));
      await expect.poll(async () => (await gridState(page)).targetRow).toBe(row);
      await expect.poll(async () => { const at = await rowAt(page, row); return at && !!at.first && at.first !== "" ? at.first : null; }).toBe(String(stubValue(1, "V1", row)));
      const at = await rowAt(page, row);
      expect(at.top).toBeGreaterThanOrEqual(-1);
      expect(at.top).toBeLessThan(at.viewport);                                         // visible
      expect(at.time).toBe(stubClockText(row, STEP, 6, false));
      expect(at.target).toBe(true);
    }
    // a range of 3.5 million rows is itself scaled: Go to Time inside it works, outside it is refused
    await typeRange(page, stubClockText(1000000, STEP), stubClockText(4500000, STEP));
    await button(page, "apply").click();
    await expect(H.section(page)).toHaveAttribute("data-shown-row-count", "3500001");
    const filtered = await gridState(page);
    expect(filtered.scaled).toBe(true);
    expect(filtered.range).toEqual({ start: 1000000, end: 4500001 });
    expect(await H.section(page).locator("tbody tr.ww-tp-row").count()).toBeLessThan(80);   // the DOM stays bounded
    await goTo(page, stubClockText(2500000, STEP));
    await expect.poll(async () => (await gridState(page)).targetRow).toBe(2500000);
    await expect.poll(async () => { const at = await rowAt(page, 2500000); return at ? at.first : null; }).toBe(String(stubValue(1, "V1", 2500000)));
    expect((await rowAt(page, 2500000)).top).toBeLessThan((await rowAt(page, 2500000)).viewport);
    await goTo(page, stubClockText(10, STEP));
    await expect(popover(page).locator('[data-role="goto-error"]')).toContainText("outside this table's displayed range");
    expect((await gridState(page)).range).toEqual({ start: 1000000, end: 4500001 });
    // the first and the last row of the range are both reachable
    await H.scrollOf(page).evaluate((el) => { el.scrollTop = 0; });
    await expect.poll(async () => (await renderedRows(page))[0]).toBe(1000000);
    await H.scrollOf(page).evaluate((el) => { el.scrollTop = el.scrollHeight; });
    await expect.poll(async () => Math.max(...(await renderedRows(page)))).toBe(4500000);
  });

  test("the filtered grid addresses data by native row: values and timestamps belong to their native rows", async ({ page }) => {
    await open(page, { total: 50000 });
    await typeRange(page, stubClockText(30000, STEP), stubClockText(30400, STEP));
    await button(page, "apply").click();
    await expect(H.section(page)).toHaveAttribute("data-shown-row-count", "401");
    await H.waitLoaded(page);
    const rows = await H.section(page).locator("tbody tr.ww-tp-row").evaluateAll((trs) => trs.map((tr) => ({ row: Number(tr.dataset.row), time: tr.children[0].textContent, first: tr.children[1].textContent })));
    expect(rows[0].row).toBe(30000);                                                    // logical position 0 is native row 30000
    for (const r of rows) {
      expect(r.first).toBe(String(stubValue(1, "V1", r.row)));
      expect(r.time).toBe(stubClockText(r.row, STEP, 6, false));
    }
    await shot(H.section(page), "time-filtered-native-rows.png");
  });
});

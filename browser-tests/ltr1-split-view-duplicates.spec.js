// LTR-1: a recording whose native timestamps are repeated (equal consecutive stamps) -- what the shared Table services do, compared with the legacy endpoint.
// The shared services accept such an axis (it is non-decreasing; the profile reports has_duplicate_timestamps) and their documented rule is: an inclusive range
// keeps every duplicate row, and a nearest lookup returns the FIRST row of the chosen timestamp. Nothing here changes that authority; the test pins what it
// means for Split View. FIXTURE is synthetic (DEC-222): every timestamp appears twice.
const { test, expect } = require("./support/test");
const T = require("./support/table_s4_helpers");
const { createCsvSource } = require("./support/table_s5b_csv");

test("duplicate timestamps: windows, counts and values equal the legacy page; a cursor nearer the lower stamp centres one row (first, not last, duplicate) away", async ({ page }) => {
  await page.setViewportSize(T.WIDE);
  await T.routeConfigWithTablePage(page);
  await page.goto("/index.html");
  const rows = Array.from({ length: 2400 }, (_, i) => `${(Math.floor(i / 2) * 0.001).toFixed(4)},${(i * 0.5).toFixed(3)}`).join("\n") + "\n";
  const { sourceId } = await createCsvSource(page, { filename: "dup.csv", csv: rows, interpreter: "elapsed_numeric", unit: "seconds" });
  const out = await page.evaluate(async (id) => {
    await wwEnsureSourceChannelsFetched(id);
    const base = apiBaseUrl() + "/api/v1/workspaces/" + encodeURIComponent(currentWorkspaceId()) + "/sources/" + encodeURIComponent(id);
    const basis = (await (await fetch(base + "/table-window", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ channels: [], offset: 0, limit: 1, include_timestamps: false }) })).json()).time;
    const meta = ww.sourceChannelsData.get(id);
    const selection = { analog: meta.analog_channels.map((c) => c.name), digital: [] };
    const results = {};
    for (const [name, start, end, center] of [
      ["on a duplicated stamp", -1, 3, 0.5], ["nearer the lower stamp", -1, 3, 0.5003], ["nearer the upper stamp", -1, 3, 0.5007], ["exactly halfway", -1, 3, 0.5005],
      ["window over four duplicate rows", 0.5, 0.501, null], ["narrow window, cursor on a duplicate", 0.3, 0.9, 0.7], ["full window, no cursor", -1, 3, null],
    ]) {
      let url = base + "/table?offset=0&limit=" + WW_SPLIT_ROW_CAP + "&start_time=" + start + "&end_time=" + end;
      if (center !== null) url += "&center_time=" + center;
      const legacy = await (await fetch(url)).json();
      const migrated = await wwSplitLoadPage(id, start, end, center, () => true, selection);
      results[name] = {
        offsets: [legacy.offset, migrated.offset], totals: [legacy.total_row_count, migrated.total_row_count], returned: [legacy.returned_row_count, migrated.returned_row_count],
        sameRows: JSON.stringify(legacy.rows) === JSON.stringify(migrated.rows),
        cursorOnPage: center === null ? null : (migrated.row_native_times[0] <= center + 1e-9 && migrated.row_native_times[migrated.row_native_times.length - 1] >= center - 1e-9),
      };
    }
    return { duplicate: basis.has_duplicate_timestamps, monotonic: basis.monotonic, results };
  }, sourceId);

  expect(out.duplicate, "the shared service reports and accepts the duplicated axis").toBe(true);
  expect(out.monotonic).toBe(true);
  const r = out.results;
  for (const name of ["on a duplicated stamp", "nearer the upper stamp", "window over four duplicate rows", "narrow window, cursor on a duplicate", "full window, no cursor"]) {
    expect(r[name].offsets[1], name + " (page offset)").toBe(r[name].offsets[0]);
    expect(r[name].sameRows, name + " (rows and values)").toBe(true);
  }
  for (const name of Object.keys(r)) {
    expect(r[name].totals[1], name + " (window row count)").toBe(r[name].totals[0]);
    expect(r[name].returned[1], name + " (rows returned)").toBe(r[name].returned[0]);
    if (r[name].cursorOnPage !== null) expect(r[name].cursorOnPage, name + " (the cursor's own sample is on the page)").toBe(true);
  }
  // The documented difference: among rows that share the chosen timestamp the legacy rule landed on the LAST one when the nearest stamp was the lower of
  // two, the shared service on the FIRST (its documented rule), so the page starts exactly one row earlier.
  for (const name of ["nearer the lower stamp", "exactly halfway"]) {
    expect(r[name].offsets[0] - r[name].offsets[1], name + " (the page starts exactly one row earlier)").toBe(1);
  }
});

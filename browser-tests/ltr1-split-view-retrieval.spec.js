// Split View retrieval against the FROZEN GOLDEN VECTORS of the retired legacy Table endpoint (Legacy Table Retirement, DEC-221 Amendment 45).
//
// LTR-1 migrated Split View from GET .../sources/{id}/table to table-range / table-nearest / table-window through the adapter wwSplitLoadPage() in index.html, and proved
// the equivalence by calling the legacy endpoint side by side. The legacy endpoint is retired in LTR-3, so the comparison is now made against what it answered:
// backend/tests/data/ltr_legacy_table/legacy_table_golden_vectors.json (captured once from the accepted LTR-1 baseline; see capture_legacy_table_vectors.py for the
// inputs, request parameters and rules). The recordings are the committed synthetic inputs (byte-identical, SHA-256 checked) imported through the supported paths:
// COMTRADE (recorder clock), a Time-of-Day CSV crossing midnight, elapsed CSVs (a 2 kHz axis whose half-millisecond samples are the three-decimal rounding cases, and an
// irregular axis), a CSV in which every timestamp appears twice, and synthetic BEN recordings (a verified UTC basis; an unverified basis before and after a time
// reference is assigned). Nothing here is computed by the migrated code: the expectation is the legacy page (or, for the two documented differences, the offset the
// accepted deterministic integer rule gives, computed by numpy from the legacy axis alone and recorded in the file).
// FIXTURES are synthetic (DEC-222).
const { test, expect } = require("./support/test");
const T = require("./support/table_s4_helpers");
const { createCsvSource } = require("./support/table_s5b_csv");
const crypto = require("crypto");
const fs = require("fs");
const path = require("path");

const DATA = path.join(__dirname, "..", "backend", "tests", "data", "ltr_legacy_table");
const GOLDEN = JSON.parse(fs.readFileSync(path.join(DATA, "legacy_table_golden_vectors.json"), "utf-8"));
const FIXTURE_DIRS = ["ben", "comtrade"].map((name) => path.join(__dirname, "..", "backend", "tests", "fixtures", name));

function inputBuffer(name) {
  const candidates = [path.join(DATA, "inputs", name), ...FIXTURE_DIRS.map((dir) => path.join(dir, name))];
  let buffer = fs.readFileSync(candidates.find((file) => fs.existsSync(file)));
  if (name.endsWith(".cfg") && !fs.existsSync(candidates[0])) buffer = Buffer.from(buffer.toString("latin1").replace(/\r\n/g, "\n"), "latin1");   // a text-attribute fixture: its repository form (LF), whatever the working copy holds
  expect(crypto.createHash("sha256").update(buffer).digest("hex"), `input ${name} is the captured one`).toBe(GOLDEN.input_hashes[name]);
  return buffer;
}

async function openPage(page) {
  await page.setViewportSize(T.WIDE);
  await T.routeConfigWithTablePage(page);
  await page.goto("/index.html");
  await page.waitForFunction(() => typeof wwSplitLoadPage === "function" && typeof currentWorkspaceId === "function");
}

// Imports a golden recording through the same supported path the capture used; returns the source id.
async function createRecording(page, rid) {
  const rec = GOLDEN.recordings[rid];
  const workspace = await page.evaluate(() => currentWorkspaceId());
  const url = `http://127.0.0.1:${T.BACKEND_PORT}/api/v1/workspaces/${workspace}/sources`;
  let sourceId;
  if (rec.import.kind === "comtrade" || rec.import.kind === "ben") {
    const multipart = rec.import.kind === "comtrade"
      ? { cfg_file: { name: rec.files[0], mimeType: "application/octet-stream", buffer: inputBuffer(rec.files[0]) }, dat_file: { name: rec.files[1], mimeType: "application/octet-stream", buffer: inputBuffer(rec.files[1]) } }
      : { ben_file: { name: rec.files[0], mimeType: "application/octet-stream", buffer: inputBuffer(rec.files[0]) } };
    const response = await page.request.post(url, { multipart });
    if (!response.ok()) throw new Error("upload refused: " + response.status() + " " + (await response.text()));
    sourceId = (await response.json()).source_id;
  } else {
    ({ sourceId } = await createCsvSource(page, {
      filename: rec.files[0], csv: inputBuffer(rec.files[0]).toString("utf-8"), interpreter: rec.import.interpreter, unit: rec.import.unit || undefined, valueColumns: rec.import.valueColumns || 1, columns: rec.import.columns,
    }));
  }
  await page.evaluate((id) => wwEnsureSourceChannelsFetched(id), sourceId);
  if (rec.import.time_reference_offset_minutes !== undefined) {
    await page.evaluate(([id, minutes]) => wwApplyTimeReference(id, minutes), [sourceId, rec.import.time_reference_offset_minutes]);
  }
  return sourceId;
}

// Runs every scenario through the adapter in the page (all channels selected) and returns what it produced, with the legacy header text of the golden columns.
async function runScenarios(page, sourceId, rec) {
  return page.evaluate(async ({ id, scenarios, goldenColumns }) => {
    await wwEnsureSourceChannelsFetched(id);
    const meta = ww.sourceChannelsData.get(id);
    const selection = { analog: (meta.analog_channels || []).map((c) => c.name), digital: (meta.digital_channels || []).map((c) => c.name) };
    const out = { goldenHeaders: goldenColumns.map((c) => wwSplitColumnHeaderText(c)), scenarios: [] };
    for (const sc of scenarios) {
      let page = null, error = null;
      try { page = await wwSplitLoadPage(id, sc.start, sc.end, sc.center, () => true, selection); } catch (e) { error = String(e); }
      out.scenarios.push({
        name: sc.name, error, isNull: page === null,
        page: page && {
          offset: page.offset, total: page.total_row_count, returned: page.returned_row_count, rows: page.rows, nativeTimes: page.row_native_times,
          columns: page.columns.map((c) => ({ key: c.key, kind: c.kind, label: c.label, unit: c.unit ?? null, quantity: c.engineering_quantity ?? null, header: wwSplitColumnHeaderText(c) })),
        },
      });
    }
    return out;
  }, { id: sourceId, scenarios: rec.scenarios.map((s) => ({ name: s.name, start: s.start, end: s.end, center: s.center })), goldenColumns: rec.full_table.columns });
}

function expectGolden(result, rec, label) {
  expect(result.scenarios.length).toBe(rec.scenarios.length);
  rec.scenarios.forEach((sc, index) => {
    const got = result.scenarios[index];
    const where = `${label}: ${sc.name}`;
    expect(got.error, where + " (adapter error)").toBeNull();
    if (sc.legacy.status !== 200) {                                                      // the legacy endpoint refused it: nothing is rendered
      expect(got.isNull, where + " (nothing is rendered)").toBe(true);
      return;
    }
    expect(got.isNull, where + " (a page is produced)").toBe(false);
    const accepted = sc.accepted, full = rec.full_table, first = sc.window_start_row + accepted.offset;
    const rows = full.rows.slice(first, first + accepted.returned_row_count), times = full.row_native_times.slice(first, first + accepted.returned_row_count);
    expect(got.page.offset, where + " (page offset)").toBe(accepted.offset);
    expect(got.page.total, where + " (window row count)").toBe(sc.legacy.total_row_count);
    expect(got.page.returned, where + " (rows returned)").toBe(accepted.returned_row_count);
    expect(got.page.rows.length, where + " (row count)").toBe(rows.length);
    // header information: key, kind, label, unit, quantity and the rendered header text of every column
    expect(got.page.columns.length, where + " (column count)").toBe(full.columns.length);
    full.columns.forEach((column, c) => {
      const served = got.page.columns[c];
      expect([served.key, served.kind, served.label, served.unit, served.quantity], where + ` (column ${c})`)
        .toEqual([column.key, column.kind, column.label, column.unit ?? null, column.engineering_quantity ?? null]);
      expect(served.header, where + ` (header text of column ${c})`).toBe(column.header_text);                 // the frozen legacy text, not the helper's own output
      expect(result.goldenHeaders[c], where + ` (the shared header helper on the legacy column ${c})`).toBe(column.header_text);
    });
    // every time cell text and every native value, strictly
    let timeMismatch = 0, valueMismatch = 0, maxNativeDiff = 0;
    const examples = [];
    for (let r = 0; r < rows.length; r += 1) {
      if (got.page.rows[r][0] !== rows[r][0]) { timeMismatch += 1; if (examples.length < 3) examples.push({ row: r, golden: rows[r][0], got: got.page.rows[r][0] }); }
      for (let c = 1; c < rows[r].length; c += 1) {
        if (got.page.rows[r][c] !== rows[r][c]) { valueMismatch += 1; if (examples.length < 3) examples.push({ row: r, col: c, golden: rows[r][c], got: got.page.rows[r][c] }); }
      }
      maxNativeDiff = Math.max(maxNativeDiff, Math.abs(got.page.nativeTimes[r] - times[r]));
    }
    expect(timeMismatch, where + " (time-cell text) " + JSON.stringify(examples)).toBe(0);
    expect(valueMismatch, where + " (native values) " + JSON.stringify(examples)).toBe(0);
    expect(maxNativeDiff, where + " (row times differ by at most one nanosecond)").toBeLessThanOrEqual(1e-9);
  });
}

test.describe("Split View retrieval equals the frozen legacy golden vectors", () => {
  for (const rid of Object.keys(GOLDEN.recordings).filter((id) => id !== "short_5khz")) {
    const rec = GOLDEN.recordings[rid];
    test(`${rid}: ${rec.description}`, async ({ page }) => {
      await openPage(page);
      const sourceId = await createRecording(page, rid);
      const result = await runScenarios(page, sourceId, rec);
      expectGolden(result, rec, rid);
      // the time-text kind is the one the vectors were captured under (a clock, the UTC instant, a wrapping clock, or seconds)
      const sample = result.scenarios[0].page.rows[0][0];
      const pattern = { "recorder clock, ISO with microseconds": /^2026-03-06T10:05:00\.123456$/,
        "recorder clock, ISO (milliseconds; microseconds only when a sample has sub-millisecond content)": /^2026-03-06T10:00:00\.\d{3,6}$/, "UTC instant, ISO +00:00": /^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(\.\d{3,6})?\+00:00$/,
        "HH:MM:SS.mmm, wraps at midnight": /^\d\d:\d\d:\d\d\.\d{3}$/, "seconds, three decimals": /^-?\d+\.\d{3}$/, "seconds since the start, three decimals": /^-?\d+\.\d{3}$/ }[rec.time_text];
      expect(sample, rid + " time text kind").toMatch(pattern);
    });
  }

  test("duplicate timestamps: the shared service accepts the axis; the cursor's own sample is on every cursor page; the two documented differences are one row", async ({ page }) => {
    await openPage(page);
    const rec = GOLDEN.recordings.csv_duplicate_timestamps;
    const sourceId = await createRecording(page, "csv_duplicate_timestamps");
    const basis = await page.evaluate(async (id) => (await wwSplitLoadBasis(id)), sourceId);
    expect(basis.has_duplicate_timestamps, "the shared service reports and accepts the duplicated axis").toBe(true);
    expect(basis.monotonic).toBe(true);
    const result = await runScenarios(page, sourceId, rec);
    expectGolden(result, rec, "duplicates");
    rec.scenarios.forEach((sc, index) => {
      const got = result.scenarios[index].page;
      if (sc.center !== null) {
        expect(got.nativeTimes[0] <= sc.center + 1e-9 && got.nativeTimes[got.nativeTimes.length - 1] >= sc.center - 1e-9, sc.name + " (the cursor's own sample is on the page)").toBe(true);
      }
      if (sc.difference) expect(sc.legacy.offset - got.offset, sc.name + " (the page starts exactly one row earlier than the legacy page)").toBe(1);
      else expect(got.offset, sc.name + " (identical to the legacy offset)").toBe(sc.legacy.offset);
    });
  });
});

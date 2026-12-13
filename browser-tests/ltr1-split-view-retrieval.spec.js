// LTR-1 (Legacy Table Retirement, slice 1): Split View retrieval migrated from GET .../sources/{id}/table to the authoritative Table services
// (table-range, table-nearest, table-window), through the adapter wwSplitLoadPage() in index.html.
//
// PARITY is tested directly: for the same recording, window and cursor, the legacy endpoint (still present during LTR-1) and the migrated retrieval are
// called side by side in one page and compared row by row -- the time-cell text, every native value, the header information, the page offset, the
// window's row count and the row times -- over a matrix of windows and cursor positions (centre, edges, between samples, an exact tie, outside the window,
// beyond the recording, an inverted range, a window holding no sample). Real recordings made through the supported import paths: a COMTRADE (absolute),
// a Time-of-Day CSV that crosses midnight, and elapsed-only CSVs (a regular 2 kHz axis whose half-millisecond samples are the rounding-tie cases for the
// three-decimal text, and an irregular axis). FIXTURES are synthetic (DEC-222).
const { test, expect } = require("./support/test");
const T = require("./support/table_s4_helpers");
const { createCsvSource } = require("./support/table_s5b_csv");
const { syntheticComtrade } = require("./support/synthetic_comtrade");
const fs = require("fs");

async function openPage(page) {
  await page.setViewportSize(T.WIDE);
  await T.routeConfigWithTablePage(page);
  await page.goto("/index.html");
  await expect(page.locator("#mainNavTableBtn")).toBeAttached();
}

async function createComtrade(page, options) {
  const workspace = await page.evaluate(() => currentWorkspaceId());
  const { cfg, dat } = syntheticComtrade(options);
  const response = await page.request.post(`http://127.0.0.1:${T.BACKEND_PORT}/api/v1/workspaces/${workspace}/sources`, {
    multipart: {
      cfg_file: { name: "p.cfg", mimeType: "application/octet-stream", buffer: cfg },
      dat_file: { name: "p.dat", mimeType: "application/octet-stream", buffer: dat },
    },
  });
  if (!response.ok()) throw new Error("COMTRADE upload refused: " + response.status() + " " + (await response.text()));
  return (await response.json()).source_id;
}

const pad = (n, w = 2) => String(n).padStart(w, "0");
const DAY = 86400000;
function clockText(totalMs) {
  const ms = ((totalMs % DAY) + DAY) % DAY;
  return `${pad(Math.floor(ms / 3600000))}:${pad(Math.floor(ms / 60000) % 60)}:${pad(Math.floor(ms / 1000) % 60)}.${pad(ms % 1000, 3)}`;
}

// Every native elapsed time of a source (legacy pages of 1000 rows: the legacy endpoint is the oracle for the axis too).
async function nativeTimes(page, sourceId) {
  return page.evaluate(async (id) => {
    const out = [];
    for (let offset = 0; ; offset += 1000) {
      const url = apiBaseUrl() + "/api/v1/workspaces/" + encodeURIComponent(currentWorkspaceId()) + "/sources/" + encodeURIComponent(id) + "/table?offset=" + offset + "&limit=1000";
      const body = await (await fetch(url)).json();
      out.push(...body.row_native_times);
      if (body.returned_row_count < 1000) break;
    }
    return out;
  }, sourceId);
}

function scenarios(t) {
  const n = t.length, at = (i) => t[i], dt = (t[n - 1] - t[0]) / (n - 1);
  const mid = (i) => (t[i] + t[i + 1]) / 2;
  // `legacyCenter`: the cursor the LEGACY call uses when it differs. Only for the exact-tie scenario: the rule is "an equally near pair resolves to the
  // earlier sample", which the redesigned service applies on exact integers; the legacy endpoint compared floating-point distances, so on an irregular axis
  // its answer for a mathematically equal pair is decided by rounding noise. The migrated page is therefore compared with the legacy page for the earlier sample.
  const s = (name, start, end, center, legacyCenter) => ({ name, start, end, center, legacyCenter: legacyCenter === undefined ? center : legacyCenter });
  return [
    s("full window, no cursor", at(0) - 1, at(n - 1) + 1, null),
    s("full window, cursor in the middle", at(0) - 1, at(n - 1) + 1, at(n >> 1)),
    s("full window, cursor on the first sample", at(0) - 1, at(n - 1) + 1, at(0)),
    s("full window, cursor three samples before the end (page clamped to the window end)", at(0) - 1, at(n - 1) + 1, at(n - 4)),
    s("narrow window above the cap (601 rows), no cursor", at(100), at(700), null),
    s("narrow window, cursor on its first sample", at(100), at(700), at(100)),
    s("narrow window, cursor in the middle", at(100), at(700), at(400)),
    s("narrow window, cursor on its last sample", at(100), at(700), at(700)),
    s("narrow window, cursor between two samples (nearer the first)", at(100), at(700), at(400) + 0.4 * (at(401) - at(400))),
    s("narrow window, cursor between two samples (nearer the second)", at(100), at(700), at(400) + 0.6 * (at(401) - at(400))),
    s("narrow window, cursor exactly halfway (an equally near pair: the earlier sample)", at(100), at(700), mid(400), at(400)),
    s("narrow window, cursor before the window", at(100), at(700), at(100) - 10 * dt),
    s("narrow window, cursor after the window", at(100), at(700), at(700) + 10 * dt),
    s("small window (61 rows) with cursor", at(200), at(260), at(230)),
    s("single-sample window", at(300), at(300), null),
    s("single-sample window with cursor", at(300), at(300), at(300)),
    s("window between two samples holds none", at(300) + 0.2 * (at(301) - at(300)), at(300) + 0.8 * (at(301) - at(300)), null),
    s("window before the recording", at(0) - 10, at(0) - 5, null),
    s("window after the recording", at(n - 1) + 5, at(n - 1) + 10, null),
    s("window straddling the recording start", at(0) - 1, at(50), at(0)),
    s("window straddling the recording end", at(n - 50), at(n - 1) + 1, at(n - 1)),
    s("inverted range (the legacy endpoint refuses it: nothing is rendered)", at(500), at(100), null),
  ];
}

// Runs every scenario in the page: the legacy endpoint and the migrated retrieval over the same recording, all channels selected.
async function compare(page, sourceId, list) {
  return page.evaluate(async ({ id, list }) => {
    await wwEnsureSourceChannelsFetched(id);
    const meta = ww.sourceChannelsData.get(id);
    const selection = { analog: (meta.analog_channels || []).map((c) => c.name), digital: (meta.digital_channels || []).map((c) => c.name) };
    const results = [];
    for (const sc of list) {
      let url = apiBaseUrl() + "/api/v1/workspaces/" + encodeURIComponent(currentWorkspaceId()) + "/sources/" + encodeURIComponent(id) +
        "/table?offset=0&limit=" + WW_SPLIT_ROW_CAP + "&start_time=" + encodeURIComponent(sc.start) + "&end_time=" + encodeURIComponent(sc.end);
      if (sc.legacyCenter !== null) url += "&center_time=" + encodeURIComponent(sc.legacyCenter);
      const response = await fetch(url);
      const legacy = response.ok ? await response.json() : null;
      let migrated = null, error = null;
      try { migrated = await wwSplitLoadPage(id, sc.start, sc.end, sc.center, () => true, selection); } catch (e) { error = String(e); }
      const out = { name: sc.name, legacyNull: legacy === null, migratedNull: migrated === null, error };
      if (legacy && migrated) {
        out.offset = [legacy.offset, migrated.offset];
        out.total = [legacy.total_row_count, migrated.total_row_count];
        out.returned = [legacy.returned_row_count, migrated.returned_row_count];
        out.columns = legacy.columns.map((lc, i) => {
          const mc = migrated.columns[i] || {};
          const same = lc.key === mc.key && lc.kind === mc.kind && lc.label === mc.label && (lc.unit ?? null) === (mc.unit ?? null) &&
            (lc.engineering_quantity ?? null) === (mc.engineering_quantity ?? null) && wwTableColumnHeaderText(lc) === wwTableColumnHeaderText(mc);
          return same ? null : { legacy: [lc.key, lc.kind, lc.label, lc.unit, lc.engineering_quantity], migrated: [mc.key, mc.kind, mc.label, mc.unit, mc.engineering_quantity] };
        }).filter(Boolean);
        out.columnCount = [legacy.columns.length, migrated.columns.length];
        let timeMismatch = 0, valueMismatch = 0, maxNativeDiff = 0;
        const examples = [];
        const rows = Math.min(legacy.rows.length, migrated.rows.length);
        for (let r = 0; r < rows; r += 1) {
          if (legacy.rows[r][0] !== migrated.rows[r][0]) { timeMismatch += 1; if (examples.length < 3) examples.push({ row: r, legacy: legacy.rows[r][0], migrated: migrated.rows[r][0] }); }
          for (let c = 1; c < legacy.rows[r].length; c += 1) {
            if (legacy.rows[r][c] !== migrated.rows[r][c]) { valueMismatch += 1; if (examples.length < 3) examples.push({ row: r, col: c, legacy: legacy.rows[r][c], migrated: migrated.rows[r][c] }); }
          }
          maxNativeDiff = Math.max(maxNativeDiff, Math.abs(legacy.row_native_times[r] - migrated.row_native_times[r]));
        }
        out.rows = [legacy.rows.length, migrated.rows.length];
        out.timeMismatch = timeMismatch; out.valueMismatch = valueMismatch; out.maxNativeDiff = maxNativeDiff; out.examples = examples;
        out.sampleText = [legacy.rows[0] && legacy.rows[0][0], migrated.rows[0] && migrated.rows[0][0]];
      }
      results.push(out);
    }
    return results;
  }, { id: sourceId, list });
}

function expectParity(results, label) {
  for (const r of results) {
    const where = `${label}: ${r.name}`;
    expect(r.error, where + " (adapter error)").toBeNull();
    expect(r.migratedNull, where + " (migrated is null exactly when legacy is)").toBe(r.legacyNull);
    if (r.legacyNull) continue;
    expect(r.offset[1], where + " (page offset)").toBe(r.offset[0]);
    expect(r.total[1], where + " (window row count)").toBe(r.total[0]);
    expect(r.returned[1], where + " (rows returned)").toBe(r.returned[0]);
    expect(r.rows[1], where + " (row count)").toBe(r.rows[0]);
    expect(r.columnCount[1], where + " (column count)").toBe(r.columnCount[0]);
    expect(r.columns, where + " (header information)").toEqual([]);
    expect(r.timeMismatch, where + " (time-cell text) " + JSON.stringify(r.examples)).toBe(0);
    expect(r.valueMismatch, where + " (native values) " + JSON.stringify(r.examples)).toBe(0);
    expect(r.maxNativeDiff, where + " (row times differ by at most one nanosecond)").toBeLessThanOrEqual(1e-9);
  }
}

test.describe("LTR-1 parity: migrated Split View retrieval equals the legacy endpoint", () => {
  test("COMTRADE (absolute time basis, analog + digital): every window and cursor scenario", async ({ page }) => {
    await openPage(page);
    const id = await createComtrade(page, {
      station: "STN_L1", date: "06/03/2026", startClock: "10:05:00.123456", triggerClock: "10:05:00.123456", rateHz: 1000, durationS: 2,
      channels: [
        { name: "V1", unit: "kV", phase: "A", amplitude: 100, frequencyHz: 50 },
        { name: "V2", unit: "kV", phase: "B", amplitude: 100, frequencyHz: 50, phaseShiftRad: 2.0943951023931953 },
        { name: "I1", unit: "A", phase: "A", amplitude: 50, frequencyHz: 50 },
      ],
      digital: [{ name: "DIG00", toggleAtS: 0.7 }],
    });
    const results = await compare(page, id, scenarios(await nativeTimes(page, id)));
    expect(results[0].sampleText[0]).toMatch(/^2026-03-06T10:05:00\.\d{6}$/);   // an uninterpreted COMTRADE shows the recorder's own clock digits (no offset), before and after
    expectParity(results, "absolute, recorder clock");
  });

  test("BEN recording (an unverified time basis; PRIVATE fixture): elapsed text, then UTC text after a time reference is assigned (the stale cached basis recovers)", async ({ page }) => {
    const filename = process.env.GPTH_BEN_PATH;
    test.skip(!filename || !fs.existsSync(filename), "Exact owner BEN5K recording unavailable; set GPTH_BEN_PATH");   // never replaced by synthetic data
    test.setTimeout(120000);
    await openPage(page);
    await page.locator("#wwRdUploadBtn").first().click();
    await page.locator("#uploadModalFormatSelect").selectOption("ben");
    await page.locator("#uploadModalFile_0").setInputFiles(filename);
    await page.locator("#uploadModalSubmitBtn").click();
    await expect(page.locator("#uploadModalOverlay")).toBeHidden({ timeout: 60000 });
    const sourceId = await page.evaluate(() => [...ww.sourceChannelsData.keys()][0] || null)
      || (await page.locator("#wwRdRecordingList .ww-rd-recording-item").first().getAttribute("data-source-id"));
    const before = await compare(page, sourceId, scenarios(await nativeTimes(page, sourceId)));
    expect(before[0].sampleText[0]).toMatch(/^-?\d+\.\d{3}$/);                       // no clock is shown for an unverified basis: seconds since the start
    expectParity(before, "BEN, unverified basis");
    await page.evaluate((id) => wwApplyTimeReference(id, 480), sourceId);          // the time-reference revision changes: the cached basis is stale
    const after = await compare(page, sourceId, scenarios(await nativeTimes(page, sourceId)));
    expect(after[0].sampleText[0]).toMatch(/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\.\d{3,6}\+00:00$/);   // the UTC instant
    expectParity(after, "BEN, time reference UTC+08:00 assigned");
  });

  test("Time-of-Day CSV crossing midnight: the clock text wraps exactly as before", async ({ page }) => {
    await openPage(page);
    const start = 23 * 3600000 + 59 * 60000 + 59 * 1000 + 250;
    const csv = Array.from({ length: 1500 }, (_, i) => `${clockText(start + i)},${(Math.sin(i / 40) * 100).toFixed(3)}`).join("\n") + "\n";
    const { sourceId } = await createCsvSource(page, { filename: "tod.csv", csv, interpreter: "time_of_day" });
    const results = await compare(page, sourceId, scenarios(await nativeTimes(page, sourceId)));
    expect(results[0].sampleText[0]).toMatch(/^\d\d:\d\d:\d\d\.\d{3}$/);
    expectParity(results, "time of day");
  });

  test("elapsed-only CSV at 2 kHz (every other sample is a half-millisecond rounding case for the three-decimal text)", async ({ page }) => {
    await openPage(page);
    const csv = Array.from({ length: 1500 }, (_, i) => `${(i * 0.0005).toFixed(4)},${(Math.cos(i / 25) * 10).toFixed(4)}`).join("\n") + "\n";
    const { sourceId } = await createCsvSource(page, { filename: "e2k.csv", csv, interpreter: "elapsed_numeric", unit: "seconds" });
    const results = await compare(page, sourceId, scenarios(await nativeTimes(page, sourceId)));
    expect(results[0].sampleText[0]).toMatch(/^-?\d+\.\d{3}$/);
    expectParity(results, "elapsed 2 kHz");
  });

  test("elapsed-only CSV with irregular sampling intervals", async ({ page }) => {
    await openPage(page);
    let t = 0;
    const rows = [];
    for (let i = 0; i < 1500; i += 1) { rows.push(`${t.toFixed(4)},${(Math.sin(i / 30) * 5).toFixed(4)}`); t += 0.0007 + ((i * 7919) % 25) * 0.0001; }
    const { sourceId } = await createCsvSource(page, { filename: "irr.csv", csv: rows.join("\n") + "\n", interpreter: "elapsed_numeric", unit: "seconds" });
    const results = await compare(page, sourceId, scenarios(await nativeTimes(page, sourceId)));
    expectParity(results, "elapsed irregular");
  });
});

// Table Page Redesign S7-5 -- the canonical timestamp text of a COPY, in every engine.
//
// DEC-221 Amendment 24 (O-7): a copied timestamp is the S6 export's canonical text (full date, exact fraction digits, display timezone and the UTC offset of THAT instant,
// day displacement, elapsed-only), with no new backend endpoint. The browser produces it with wwTpFmtCanonicalTimeline (frontend/table-format.js); this specification
// proves it equal to the BACKEND's own formatter by running the identical comparison (support/copy_timestamp_check.js) on the vectors the backend generated
// (backend/tests/data/table_copy_timestamp_vectors.json: midnight crossings, offset transitions, 30- and 45-minute zones, nanosecond fractions, time-of-day with day
// displacement, elapsed). Each engine uses its own Intl and its own time-zone database, which is exactly what a copy depends on.
// No page content is involved: the vectors are synthetic (DEC-222).
const fs = require("fs");
const path = require("path");
const { test, expect } = require("./support/test");
const { checkVectors, checkInstantParity } = require("./support/copy_timestamp_check");

const VECTORS = JSON.parse(fs.readFileSync(path.join(__dirname, "..", "backend", "tests", "data", "table_copy_timestamp_vectors.json"), "utf8"));

test("the frontend's canonical timestamp text equals the backend formatter's, over the golden vectors", async ({ page, browserName }) => {
  await page.goto("/index.html");
  const result = await page.evaluate(({ source, vectors }) => {
    const check = (0, eval)("(" + source + ")");                                    // the checker's own source, evaluated beside the page's globals
    window.POWERWAVE_CONFIG = window.POWERWAVE_CONFIG || {};
    return check(vectors, (zone) => { window.POWERWAVE_CONFIG.displayTimezone = zone; });
  }, { source: checkVectors.toString(), vectors: VECTORS });
  expect(result.compared, `${browserName}: the vectors were compared`).toBeGreaterThan(5000);
  expect(result.failures, `${browserName}: every canonical text equals the backend's (or differs only by a time-zone database's wall clock for the same instant)`).toEqual([]);
  console.log(`S7 PARITY ${browserName}: ${result.compared} compared, skewed zones: ${JSON.stringify(result.skewedZones)}`);
});

test("a key that needs more fraction digits than the recording declares is refused, never truncated", async ({ page }) => {
  await page.goto("/index.html");
  const out = await page.evaluate(() => {
    const meta = { kind: "absolute", origin_epoch_s: 1772759100, origin_frac_ns: 0, fraction_digits_exact: 3 };
    const line = wwTpFmtCanonicalTimeline(meta, false);
    const ok = line(1_000_000);                         // 1 ms: three digits write it exactly
    let refused = false;
    try { line(1_000); } catch (error) { refused = error instanceof WwTpFmtPrecisionError; }
    return { ok, refused };
  });
  expect(out.ok).toBe("2026-03-06T09:05:00.001+08:00");
  expect(out.refused).toBe(true);
});

test("every copied timestamp denotes exactly the instant it was made from, in every engine's own time-zone database (instant parity; Africa/Casablanca included)", async ({ page, browserName }) => {
  await page.goto("/index.html");
  const result = await page.evaluate(({ source }) => {
    const check = (0, eval)("(" + source + ")");
    window.POWERWAVE_CONFIG = window.POWERWAVE_CONFIG || {};
    return check((zone) => { window.POWERWAVE_CONFIG.displayTimezone = zone; });
  }, { source: checkInstantParity.toString() });
  expect(result.compared, `${browserName}: compared`).toBeGreaterThan(5000);
  expect(result.failures, `${browserName}: every text encodes its own instant`).toEqual([]);
});

test("a display time zone this browser does not know is refused, never replaced by another zone or by UTC", async ({ page }) => {
  await page.goto("/index.html");
  const out = await page.evaluate(() => {
    window.POWERWAVE_CONFIG = window.POWERWAVE_CONFIG || {};
    window.POWERWAVE_CONFIG.displayTimezone = "Mars/Olympus_Mons";
    const meta = { kind: "absolute", origin_epoch_s: 1772759100, origin_frac_ns: 0, fraction_digits_exact: 3 };
    try { wwTpFmtCanonicalTimeline(meta, false)(0); return { threw: false }; } catch (error) { return { threw: true, name: error.name, mapped: wwTpClipExplain(error) }; }
  });
  expect(out.threw).toBe(true);
  expect(out.name).toBe("RangeError");
  expect(out.mapped).toMatch(/time zone/i);
  expect(out.mapped).toMatch(/not supported by this browser/i);
});

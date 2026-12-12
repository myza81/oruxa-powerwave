// The one checker of the frontend's canonical timestamp text (frontend/table-format.js: wwTpFmtCanonicalTimeline / wwTpFmtCanonicalDayPrefix / wwTpFmtCanonicalHeader)
// against the golden vectors the BACKEND's S6 formatter generated (backend/tests/data/table_copy_timestamp_vectors.json). Used by the Node check (pytest) and by the
// browser specification in every engine, so both run the identical comparison.
//
// `checkVectors` is SELF-CONTAINED on purpose: its source is sent into a page (Chromium, Firefox, WebKit) or a Node vm and evaluated there, where the frontend
// functions are globals. `setZone(zone)` points the shared display-timezone authority (wwDisplayTimezone) at a zone.
function checkVectors(vectors, setZone) {
  const failures = [];
  const skewed = new Set();
  let compared = 0;
  // the instant a canonical absolute text denotes (epoch seconds and its fraction digits), independent of the wall clock and offset that wrote it
  const instantOf = (text) => {
    const m = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2}):(\d{2})\.(\d+)([+-])(\d{2}):(\d{2})(?::(\d{2}))?$/.exec(text || "");
    if (!m) return null;
    const yy = +m[2] <= 2 ? +m[1] - 1 : +m[1];
    const era = Math.floor(yy / 400);
    const yoe = yy - era * 400;
    const doy = Math.floor((153 * ((+m[2] + 9) % 12) + 2) / 5) + (+m[3]) - 1;
    const days = era * 146097 + yoe * 365 + Math.floor(yoe / 4) - Math.floor(yoe / 100) + doy - 719468;
    const offset = (m[8] === "-" ? -1 : 1) * ((+m[9]) * 3600 + (+m[10]) * 60 + (m[11] ? +m[11] : 0));
    return (days * 86400 + (+m[4]) * 3600 + (+m[5]) * 60 + (+m[6]) - offset) + "/" + m[7];
  };
  const fail = (what, expected, got) => { if (failures.length < 12) failures.push({ what, expected, got }); };
  const run = (label, build, keys, expected) => {
    let line;
    try { line = build(); } catch (error) { fail(label + " build", "no error", String(error)); return; }
    keys.forEach((key, i) => {
      let got;
      try { got = line(key); } catch (error) { got = error instanceof WwTpFmtPrecisionError ? null : "ERR " + error; }
      compared += 1;
      if (got === expected[i]) return;
      // a different time-zone DATABASE can write another wall clock and offset for the very same instant: reported as skew, never as parity; any other difference fails
      if (label.startsWith("absolute") && got !== null && expected[i] !== null && instantOf(got) !== null && instantOf(got) === instantOf(expected[i])) { skewed.add(label.split(" ")[1]); return; }
      fail(label + " key " + key, expected[i], got);
    });
  };
  for (const c of vectors.absolute) {
    setZone(c.zone);
    const meta = { kind: "absolute", origin_epoch_s: c.origin_epoch_s, origin_frac_ns: c.origin_frac_ns, fraction_digits_exact: c.digits };
    run(`absolute ${c.zone} @${c.origin_epoch_s}+${c.origin_frac_ns} d${c.digits}`, () => wwTpFmtCanonicalTimeline(meta, false), c.keys, c.texts);
  }
  for (const c of vectors.time_of_day) {
    const meta = { kind: "time_of_day", origin_time_of_day_ns: c.origin_tod_ns, fraction_digits_exact: c.digits };
    run(`time_of_day ${c.origin_tod_ns} d${c.digits} prefix=${c.day_prefix}`, () => wwTpFmtCanonicalTimeline(meta, c.day_prefix), c.keys, c.texts);
  }
  for (const c of vectors.elapsed) {
    const meta = { kind: "elapsed", fraction_digits_exact: c.digits };
    run(`elapsed d${c.digits}`, () => wwTpFmtCanonicalTimeline(meta, false), c.keys, c.texts);
  }
  for (const c of vectors.day_prefix) {
    const got = wwTpFmtCanonicalDayPrefix({ kind: "time_of_day", origin_time_of_day_ns: c.origin_tod_ns }, c.first, c.last);
    compared += 1;
    if (got !== c.expected) fail(`day prefix ${c.origin_tod_ns} ${c.first}..${c.last}`, c.expected, got);
  }
  for (const c of vectors.headers) {
    setZone(c.zone || "Asia/Kuala_Lumpur");
    const got = wwTpFmtCanonicalHeader({ kind: c.kind, elapsed_reason: c.elapsed_reason }, c.day_prefix);
    compared += 1;
    if (got !== c.text) fail(`header ${c.kind}`, c.text, got);
  }
  return { compared, failures, skewedZones: Array.from(skewed) };
}

// INSTANT parity -- independent of any time-zone database and of the backend: whatever wall clock and offset the browser's own database gives a zone, the copied text
// must denote EXACTLY the instant it was made from (origin epoch + fraction + key, integer nanoseconds). The text is parsed back with its own offset into a UTC epoch with
// plain integer arithmetic (an independent days-from-civil) and compared. This holds even for a zone whose rules the browser and the backend disagree about
// (Africa/Casablanca after October 2026): the two texts then differ in wall clock and offset but encode the same instant. Self-contained, like `checkVectors`.
function checkInstantParity(setZone) {
  const zones = ["Asia/Kuala_Lumpur", "UTC", "America/New_York", "Europe/London", "Australia/Lord_Howe", "Pacific/Chatham", "Asia/Kathmandu", "Asia/Kolkata", "America/St_Johns",
    "Pacific/Auckland", "Europe/Dublin", "Africa/Casablanca", "Africa/El_Aaiun", "Asia/Tehran", "America/Sao_Paulo", "Europe/Moscow", "Antarctica/Troll", "America/Caracas", "Asia/Pyongyang"];
  const epochs = [0, 86399, 315532799, 378000000, 394000000, 1772759100, 1772812799, 1772812800, 1772953199, 1772953200, 1793519999, 1793520000, 1774746000, 1792890000, 1775314800,
    1790955000, 1782864000, 1798761600, 1804204800, 4102444799, 4102444800];
  const fractions = [0, 123456789, 999999999];
  const keys = [0, 1, 999999999, 1000000000, 3600123456789, -1, -1000000001, 86400000000000];
  const daysFromCivil = (y, m, d) => {
    const yy = m <= 2 ? y - 1 : y;
    const era = Math.floor(yy / 400);
    const yoe = yy - era * 400;
    const doy = Math.floor((153 * ((m + 9) % 12) + 2) / 5) + d - 1;
    return era * 146097 + yoe * 365 + Math.floor(yoe / 4) - Math.floor(yoe / 100) + doy - 719468;
  };
  const failures = [];
  let compared = 0;
  for (const zone of zones) {
    setZone(zone);
    for (const epoch of epochs) for (const frac of fractions) {
      const line = wwTpFmtCanonicalTimeline({ kind: "absolute", origin_epoch_s: epoch, origin_frac_ns: frac, fraction_digits_exact: 9 }, false);
      for (const key of keys) {
        const total = frac + key;
        const carry = Math.floor(total / 1e9);
        const expectedEpoch = epoch + carry;
        const expectedFraction = String(total - carry * 1e9).padStart(9, "0");
        const text = line(key);
        const m = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2}):(\d{2})\.(\d{9})([+-])(\d{2}):(\d{2})(?::(\d{2}))?$/.exec(text);
        compared += 1;
        if (!m) { if (failures.length < 12) failures.push({ zone, epoch, key, text, why: "unparseable" }); continue; }
        const wall = daysFromCivil(+m[1], +m[2], +m[3]) * 86400 + (+m[4]) * 3600 + (+m[5]) * 60 + (+m[6]);
        const offset = (m[8] === "-" ? -1 : 1) * ((+m[9]) * 3600 + (+m[10]) * 60 + (m[11] ? +m[11] : 0));
        if (wall - offset !== expectedEpoch || m[7] !== expectedFraction) { if (failures.length < 12) failures.push({ zone, epoch, key, text, expectedEpoch, got: wall - offset }); }
      }
    }
  }
  return { compared, failures, zones: zones.length };
}

module.exports = { checkVectors, checkInstantParity };

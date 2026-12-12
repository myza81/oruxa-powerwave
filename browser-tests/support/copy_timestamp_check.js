// The one checker of the frontend's canonical timestamp text (frontend/table-format.js: wwTpFmtCanonicalTimeline / wwTpFmtCanonicalDayPrefix / wwTpFmtCanonicalHeader)
// against the golden vectors the BACKEND's S6 formatter generated (backend/tests/data/table_copy_timestamp_vectors.json). Used by the Node check (pytest) and by the
// browser specification in every engine, so both run the identical comparison.
//
// `checkVectors` is SELF-CONTAINED on purpose: its source is sent into a page (Chromium, Firefox, WebKit) or a Node vm and evaluated there, where the frontend
// functions are globals. `setZone(zone)` points the shared display-timezone authority (wwDisplayTimezone) at a zone.
function checkVectors(vectors, setZone) {
  const failures = [];
  let compared = 0;
  const fail = (what, expected, got) => { if (failures.length < 12) failures.push({ what, expected, got }); };
  const run = (label, build, keys, expected) => {
    let line;
    try { line = build(); } catch (error) { fail(label + " build", "no error", String(error)); return; }
    keys.forEach((key, i) => {
      let got;
      try { got = line(key); } catch (error) { got = error instanceof WwTpFmtPrecisionError ? null : "ERR " + error; }
      compared += 1;
      if (got !== expected[i]) fail(label + " key " + key, expected[i], got);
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
  return { compared, failures };
}

module.exports = { checkVectors };

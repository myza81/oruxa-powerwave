// A deterministic, controllable stand-in for the Table data and time endpoints (table-window, table-range, table-nearest), for the S4 specs that
// need what a real backend cannot be asked to do on demand: a 5-million-row recording, an elapsed-only or Time-of-Day table, a 9-digit axis, a held,
// reordered or failing answer, a changed time reference revision. The REAL backend is exercised against independent oracles in
// table-s4-time-controls.spec.js and the backend tests; the stub is a SECOND, independent implementation written in plain arithmetic (a uniform
// axis, so the expected row of any time is a division), never a copy of the backend's search.
//
// Axis: row r has the native timestamp  r * stepNs  after the origin. A value is a pure function of (recording, channel, row) so a test can
// recompute what any rendered cell must show.
//
// Everything is synthetic (DEC-222).
const NS = 1000000000;
const DAY_NS = 86400 * NS;
const CHANNEL_INDEX = { V1: 1, V2: 2, I1: 3, DIG00: 4 };
const stubValue = (recording, name, row) => recording * 1000000 + (CHANNEL_INDEX[name] || 9) * 100000000 + row * 0.5;

const ORIGIN_EPOCH_S = 1772791500;     // 2026-03-06T10:05:00Z  (= 18:05:00 in Asia/Kuala_Lumpur)
const ORIGIN_FRAC_NS = 123456000;

function timeBlock(state, total) {
  const last = Math.max(0, total - 1) * state.stepNs;
  const base = {
    kind: state.kind, time_basis: state.kind === "absolute" ? "verified_utc" : null, time_reference_revision: state.revision, elapsed_reason: state.kind === "elapsed" ? "clock_unverified" : null,
    origin_epoch_s: null, origin_frac_ns: null, origin_time_of_day_ns: null,
    total_row_count: total, elapsed_ns_min: total ? 0 : null, elapsed_ns_max: total ? last : null, monotonic: state.monotonic, has_duplicate_timestamps: false,
    min_step_ns: state.stepNs, fraction_digits_exact: state.digits,
  };
  if (state.kind === "absolute") { base.origin_epoch_s = ORIGIN_EPOCH_S; base.origin_frac_ns = ORIGIN_FRAC_NS; }
  if (state.kind === "time_of_day") base.origin_time_of_day_ns = state.todOriginNs;
  return base;
}

// A time spec -> elapsed ns in the stub's own basis, or { error }.
function specToElapsed(state, spec, total, { strictClock }) {
  if (spec.kind !== state.kind) return { error: { status: 422, code: "table_time_basis_mismatch", message: "The time is in another basis than this table's." } };
  if (state.kind === "absolute") return { ns: (spec.epoch_s - ORIGIN_EPOCH_S) * NS + spec.frac_ns - ORIGIN_FRAC_NS };
  if (state.kind === "elapsed") return { ns: spec.elapsed_ns };
  const lowest = 0;
  const highest = Math.max(0, total - 1) * state.stepNs;
  const first = lowest + ((((spec.time_of_day_ns - state.todOriginNs - lowest) % DAY_NS) + DAY_NS) % DAY_NS);
  const found = [];
  for (let at = first; at <= highest && found.length < 2; at += DAY_NS) found.push(at);
  if (found.length > 1) return { error: { status: 422, code: "table_time_ambiguous", message: "This clock time occurs more than once in the recording." } };
  if (!found.length) return strictClock ? { error: { status: 422, code: "table_time_outside_coverage", message: "This clock time does not occur within the recording's coverage." } } : { ns: null };
  return { ns: found[0] };
}

async function installTimeStub(page, options = {}) {
  const state = {
    kind: options.kind || "absolute", total: options.total || 100000, stepNs: options.stepNs || 200000, digits: options.digits === undefined ? 6 : options.digits,
    revision: options.revision || 0, monotonic: options.monotonic !== false, todOriginNs: options.todOriginNs || 0,
    requests: [], recordings: new Map(), hooks: options.hooks || {}, totals: new Map(),
  };
  const sourceOf = (request) => decodeURIComponent(new URL(request.url()).pathname.split("/")[6]);
  const recordingOf = (sourceId) => { if (!state.recordings.has(sourceId)) state.recordings.set(sourceId, state.recordings.size + 1); return state.recordings.get(sourceId); };
  const totalOf = (sourceId) => (state.totals.has(sourceId) ? state.totals.get(sourceId) : state.total);
  const json = (route, status, body) => route.fulfill({ status, contentType: "application/json", body: JSON.stringify(body) });

  await page.route("**/table-window", async (route) => {
    const request = route.request();
    const body = request.postDataJSON();
    const sourceId = sourceOf(request);
    const recording = recordingOf(sourceId);
    const entry = { endpoint: "table-window", sourceId, recording, ...body, at: Date.now() };
    state.requests.push(entry);
    if (state.hooks.before) await state.hooks.before(entry, state);
    const total = totalOf(sourceId);
    const count = Math.max(0, Math.min(body.limit, total - body.offset));
    const rows = Array.from({ length: count }, (_, i) => body.offset + i);
    await json(route, 200, {
      source_id: sourceId, offset: body.offset, limit: body.limit, returned_row_count: count, total_row_count: total, time: timeBlock(state, total),
      elapsed_ns: body.include_timestamps ? rows.map((r) => r * state.stepNs) : null,
      columns: body.channels.map((c) => ({
        kind: c.kind, name: c.name, unit: null, values: rows.map((r) => (c.kind === "digital" ? r % 2 : stubValue(recording, c.name, r))), exceptions: [],
      })),
    });
  });

  await page.route("**/table-range", async (route) => {
    const request = route.request();
    const body = request.postDataJSON();
    const sourceId = sourceOf(request);
    const entry = { endpoint: "table-range", sourceId, recording: recordingOf(sourceId), ...body, at: Date.now() };
    state.requests.push(entry);
    if (state.hooks.before) await state.hooks.before(entry, state);
    if (state.hooks.fail) { const failure = state.hooks.fail(entry, state); if (failure) { await json(route, failure.status, { detail: { code: failure.code, message: failure.message } }); return; } }
    const total = totalOf(sourceId);
    if (!body.start || !body.end) { await json(route, 422, { detail: { code: "invalid_table_time_range", message: "Both a From and a To time are required." } }); return; }
    const from = specToElapsed(state, body.start, total, { strictClock: true });
    const to = specToElapsed(state, body.end, total, { strictClock: true });
    const error = from.error || to.error;
    if (error) { await json(route, error.status, { detail: { code: error.code, message: error.message } }); return; }
    if (body.expected_time_reference_revision !== null && body.expected_time_reference_revision !== state.revision) {
      await json(route, 409, { detail: { code: "table_time_reference_changed", message: "The time reference changed." } }); return;
    }
    if (from.ns > to.ns) { await json(route, 422, { detail: { code: "invalid_table_time_range", message: "From is later than To." } }); return; }
    const rowStart = Math.min(total, Math.max(0, Math.ceil(from.ns / state.stepNs)));
    const rowEnd = Math.max(rowStart, Math.min(total, Math.floor(to.ns / state.stepNs) + 1));
    const answer = {
      source_id: sourceId, time_reference_revision: state.hooks.answerRevision !== undefined ? state.hooks.answerRevision : state.revision, kind: state.kind, total_row_count: total,
      row_start: rowStart, row_end: rowEnd, row_count: rowEnd - rowStart, from_elapsed_ns: from.ns, to_elapsed_ns: to.ns,
      first_elapsed_ns: rowEnd > rowStart ? rowStart * state.stepNs : null, last_elapsed_ns: rowEnd > rowStart ? (rowEnd - 1) * state.stepNs : null,
    };
    if (state.hooks.after) await state.hooks.after(answer, entry, state);
    await json(route, 200, answer);
  });

  await page.route("**/table-nearest", async (route) => {
    const request = route.request();
    const body = request.postDataJSON();
    const sourceId = sourceOf(request);
    const entry = { endpoint: "table-nearest", sourceId, recording: recordingOf(sourceId), ...body, at: Date.now() };
    state.requests.push(entry);
    if (state.hooks.before) await state.hooks.before(entry, state);
    const total = totalOf(sourceId);
    const rowStart = body.row_start || 0;
    const rowEnd = body.row_end === null || body.row_end === undefined ? total : body.row_end;
    const base = { source_id: sourceId, time_reference_revision: state.hooks.answerRevision !== undefined ? state.hooks.answerRevision : state.revision, kind: state.kind, total_row_count: total };
    if (rowEnd === rowStart) { await json(route, 200, { ...base, status: "no_rows", row: null, elapsed_ns: null, requested_elapsed_ns: null, coverage_first_elapsed_ns: null, coverage_last_elapsed_ns: null }); return; }
    const firstNs = rowStart * state.stepNs;
    const lastNs = (rowEnd - 1) * state.stepNs;
    const wanted = specToElapsed(state, body.target, total, { strictClock: false });
    if (wanted.error) { await json(route, wanted.error.status, { detail: { code: wanted.error.code, message: wanted.error.message } }); return; }
    if (wanted.ns === null || wanted.ns < firstNs || wanted.ns > lastNs) {
      await json(route, 200, { ...base, status: "outside_range", row: null, elapsed_ns: null, requested_elapsed_ns: wanted.ns, coverage_first_elapsed_ns: firstNs, coverage_last_elapsed_ns: lastNs }); return;
    }
    const exact = wanted.ns / state.stepNs;
    let row = Math.floor(exact);
    if (exact - row > 0.5) row += 1;                   // strictly nearer the later sample; an equal pair stays on the earlier one
    await json(route, 200, { ...base, status: "found", row, elapsed_ns: row * state.stepNs, requested_elapsed_ns: wanted.ns, coverage_first_elapsed_ns: firstNs, coverage_last_elapsed_ns: lastNs });
  });
  return state;
}

// The wall-clock text of row `row` of the stub's absolute axis in Asia/Kuala_Lumpur (UTC+8): an independent formula, no application helper.
function stubClockText(row, stepNs, digits = 6, date = true) {
  const total = ORIGIN_FRAC_NS + row * stepNs;
  const epoch = ORIGIN_EPOCH_S + Math.floor(total / NS);
  const frac = total % NS;
  const d = new Date((epoch + 8 * 3600) * 1000);
  const pad = (n, w = 2) => String(n).padStart(w, "0");
  const clock = `${pad(d.getUTCHours())}:${pad(d.getUTCMinutes())}:${pad(d.getUTCSeconds())}`;
  const fraction = digits > 0 ? "." + String(frac).padStart(9, "0").slice(0, digits) : "";
  return (date ? `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())} ` : "") + clock + fraction;
}

module.exports = { installTimeStub, stubValue, stubClockText, NS, DAY_NS, ORIGIN_EPOCH_S, ORIGIN_FRAC_NS };

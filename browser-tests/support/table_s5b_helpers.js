// Shared helpers for the Table Page Redesign S5b (synchronised tables) browser specs.
//
// Everything here is SYNTHETIC (DEC-222): recordings come from support/synthetic_comtrade.js with neutral station names. The expectations are written from
// the GENERATOR'S OWN numbers (start, rate, sine) in plain arithmetic -- never from the frontend's output and never from the backend's union.
const { expect } = require("./test");
const H = require("./table_s4_helpers");

const DATE = "06/03/2026";
// A: 1 kHz, 2 s (2,001 samples, t = 0 .. 2000 ms);  B: 500 Hz, 2 s, starting 500 ms later (1,001 samples, t = 500 .. 2500 ms, every 2 ms).
// They overlap and share a Time Group; their sample grids coincide at every even millisecond from 500 to 2000 and differ elsewhere.
const A = { station: "STN_A", date: DATE, clock: "10:05:00.000000", file: "rec_a", rateHz: 1000, durationS: 2 };
const B = { station: "STN_B", date: DATE, clock: "10:05:00.500000", file: "rec_b", rateHz: 500, durationS: 2 };
// C: a different Time Group (no overlap with A or B).
const C = { station: "STN_C", date: DATE, clock: "11:30:00.000000", file: "rec_c", rateHz: 1000, durationS: 1 };
// D: shares A's station label AND date but not its time group neighbours' interval -- used for label disambiguation (starts inside A and B's interval).
const D = { station: "STN_A", date: DATE, clock: "10:05:01.000000", file: "rec_d", rateHz: 250, durationS: 2 };

const CHANNELS = [
  { name: "V1", unit: "kV", phase: "A", amplitude: 100, frequencyHz: 50 },
  { name: "I1", unit: "A", phase: "A", amplitude: 50, frequencyHz: 50 },
];

const pad = (n, w = 2) => String(n).padStart(w, "0");

// The generator's own value of channel `amplitude`/`frequency` at sample `row` of a recording sampled at `rateHz`.
function sine(row, rateHz, amplitude = 100, frequencyHz = 50) {
  return Math.round(Math.sin(2 * Math.PI * frequencyHz * (row / rateHz)) * 30000) * (amplitude / 30000);
}

// The union of A and B in plain arithmetic: [{ t (ms after A's start), a (A's sample index | null), b (B's sample index | null) }].
function unionAB(a = { n: 2001, stepMs: 1, startMs: 0 }, b = { n: 1001, stepMs: 2, startMs: 500 }) {
  const rows = new Map();
  for (let i = 0; i < a.n; i += 1) rows.set(a.startMs + i * a.stepMs, { t: a.startMs + i * a.stepMs, a: i, b: null });
  for (let j = 0; j < b.n; j += 1) {
    const t = b.startMs + j * b.stepMs;
    if (rows.has(t)) rows.get(t).b = j;
    else rows.set(t, { t, a: null, b: j });
  }
  return Array.from(rows.values()).sort((x, y) => x.t - y.t);
}

// "HH:mm:ss.fff" of a millisecond offset after 10:05:00.000 (the generators' clock). Three fraction digits: the fewest that write every native timestamp of
// both recordings exactly (S3 rule O-5) -- the fixtures sample on whole milliseconds.
function clockOf(ms, baseSeconds = 10 * 3600 + 5 * 60) {
  const seconds = baseSeconds + Math.floor(ms / 1000);
  return `${pad(Math.floor(seconds / 3600))}:${pad(Math.floor(seconds / 60) % 60)}:${pad(seconds % 60)}.${pad(ms % 1000, 3)}`;
}

const workspace = (page) => page.locator("#wwTpWorkspace");
const visible = (page) => page.locator("#wwTpWorkspace > section.ww-tp-table:not([hidden])");
const hiddenTables = (page) => page.locator("#wwTpWorkspace > section.ww-tp-table[hidden]");
const syncTable = (page, index = 0) => page.locator("#wwTpWorkspace > section.ww-tp-table[data-sync-group]").nth(index);
const syncBtn = (page) => page.locator("#wwTpSynchroniseBtn");

// The rendered rows of a table: [{ row (the native / union row index), cells: [text, ...] }] in row order.
async function renderedRows(section) {
  const rows = await section.locator("tbody tr.ww-tp-row").evaluateAll((trs) => trs.map((tr) => ({
    row: Number(tr.dataset.row), cells: Array.from(tr.children, (td) => td.textContent), classes: Array.from(tr.children, (td) => td.className),
    titles: Array.from(tr.children, (td) => td.getAttribute("title")),
  })));
  return rows.sort((x, y) => x.row - y.row);
}

// Count the synchronised-group requests the page sends, by endpoint (a controllable, independent measure of what the frontend asked).
function trackGroupRequests(page) {
  const seen = { eligibility: [], window: [], range: [], nearest: [], all: [] };
  page.on("request", (request) => {
    const match = /\/table-groups\/([^/]+)\/(eligibility|window|range|nearest)$/.exec(new URL(request.url()).pathname);
    if (!match || request.method() !== "POST") return;
    const entry = { endpoint: match[2], group: decodeURIComponent(match[1]), body: request.postDataJSON(), at: Date.now() };
    seen[match[2]].push(entry);
    seen.all.push(entry);
  });
  return seen;
}

// Activate channels of recording `sourceIndex` (sidebar order) and wait for the workspace to settle (the selection is immediate).
async function activateChannels(page, names, sourceIndex) {
  await H.activate(page, names, sourceIndex);
}

async function waitSynchronised(page, count = 1) {
  await expect(page.locator("#wwTpWorkspace > section.ww-tp-table[data-sync-group]")).toHaveCount(count);
}

module.exports = {
  H, A, B, C, D, CHANNELS, DATE, pad, sine, unionAB, clockOf, workspace, visible, hiddenTables, syncTable, syncBtn, renderedRows, trackGroupRequests,
  activateChannels, waitSynchronised,
};

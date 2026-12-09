// S5c scale-test helpers (test support only). SYNTHETIC fixtures served by the bench server (backend/tests/table_s5c_bench/bench_server.py): the workspace id
// is fixed and the browser is pointed at it before the page loads. Timing is taken INSIDE the page with one monotonic clock (`performance.now()` and
// `event.timeStamp`), so no browser time is ever subtracted from a Node or backend time. Raw observations go to JSONL outside the repository.
const fs = require("fs");
const path = require("path");
const { expect } = require("./test");
const H = require("./table_s4_helpers");
const S = require("./table_s5b_helpers");

const OUT = process.env.TABLE_S5C_EVIDENCE_DIR || "";
const FIXTURE = process.env.TABLE_S5C_FIXTURE || "F0";
const COMMIT = process.env.TABLE_S5C_COMMIT || "";
const WORKSPACE = "ws-s5c";

function emit(file, record) {
  const line = JSON.stringify({ fixture: FIXTURE, commit: COMMIT, browser: process.env.TABLE_S5C_BROWSER || "chromium", environment: process.env.TABLE_S5C_ENVIRONMENT || "E2 local browser, real backend", ...record, wall_utc: new Date().toISOString() });
  console.log("S5C " + line.slice(0, 400));
  if (OUT) fs.appendFileSync(path.join(OUT, file), line + "\n");
}

const sortNum = (xs) => xs.slice().sort((a, b) => a - b);
function percentile(xs, q) {   // linear interpolation between closest ranks (Hyndman-Fan type 7), as backend/tests/table_s5c_bench/measure.py
  if (!xs.length) return null;
  const s = sortNum(xs); const k = (s.length - 1) * (q / 100); const lo = Math.floor(k); const hi = Math.ceil(k);
  return s[lo] + (s[hi] - s[lo]) * (k - lo);
}
function summarise(xs) {
  if (!xs.length) return { n: 0 };
  const out = { n: xs.length, min: Math.min(...xs), median: percentile(xs, 50), p95: percentile(xs, 95), max: Math.max(...xs), iqr: percentile(xs, 75) - percentile(xs, 25) };
  if (xs.length >= 100) out.p99 = percentile(xs, 99); else out.tail_label = "exploratory (fewer than 100 observations)";
  return out;
}

// Opens the Table page on the pre-seeded workspace; expands the sidebar. -> number of recordings in the sidebar.
async function openSeeded(page, viewport = { width: 1600, height: 900 }) {
  await page.setViewportSize(viewport);
  await H.routeConfigWithTablePage(page);
  await page.addInitScript((ws) => { try { localStorage.setItem("powerwave.workspaceId", ws); } catch (e) { /* ignore */ } }, WORKSPACE);
  await page.goto("/index.html");
  await page.locator("#mainNavTablePageBtn").click();
  await expect(page.locator("#pageTable")).toBeVisible();
  await page.locator("#wwTpSidebar [data-hcg-expand='all']").click();
  return page.locator("#wwTpChannelGroups details.source-recording").count();
}

// In-page recorder: the time from every click's own timestamp to the second animation frame after it (a painted acknowledgement), frame intervals, long tasks.
async function installRecorder(page) {
  await page.evaluate(() => {
    const t = window.__s5c = { ack: [], marks: {}, frames: [], long: [], recording: false };
    document.addEventListener("click", (e) => {
      const ts = e.timeStamp; const target = e.target && e.target.closest ? (e.target.closest("[id]") || e.target) : e.target;
      requestAnimationFrame(() => requestAnimationFrame(() => { t.ack.push({ id: target && (target.id || target.className || target.tagName), ms: performance.now() - ts }); }));
    }, true);
    let last = 0;
    const tick = (now) => { if (t.recording && last) t.frames.push(now - last); last = now; requestAnimationFrame(tick); };
    requestAnimationFrame(tick);
    try { new PerformanceObserver((list) => { for (const entry of list.getEntries()) t.long.push(entry.duration); }).observe({ entryTypes: ["longtask"] }); } catch (e) { /* not supported (Firefox / WebKit) */ }
  });
}
const takeAcks = (page) => page.evaluate(() => { const a = window.__s5c.ack.slice(); window.__s5c.ack.length = 0; return a; });

// Marks the first time (performance.now) a predicate holds after `startMark`; resolves with the elapsed ms from the mark, or null on timeout.
async function observeUntil(page, name, predicateSource, timeoutMs = 120000) {
  return page.evaluate(({ name, predicateSource, timeoutMs }) => new Promise((resolve) => {
    const predicate = new Function("return (" + predicateSource + ")");
    const t = window.__s5c; const started = performance.now();
    const check = () => {
      if (predicate()) { t.marks[name] = performance.now(); resolve(t.marks[name]); return true; }
      return performance.now() - started > timeoutMs ? (resolve(null), true) : false;
    };
    if (check()) return;
    const loop = () => { if (!check()) requestAnimationFrame(loop); };
    requestAnimationFrame(loop);
  }), { name, predicateSource, timeoutMs });
}

// Collects the synchronised-table traffic of a page: eligibility diagnostics and the request / response sizes.
function trackTraffic(page) {
  const log = { eligibility: [], window: [], other: 0, requests: [] };
  page.on("request", (request) => {
    const m = /\/table-groups\/[^/]+\/(eligibility|window|range|nearest)$/.exec(new URL(request.url()).pathname);
    if (m && request.method() === "POST") log.requests.push({ op: m[1], request, at: Date.now() });
  });
  page.on("response", async (response) => {
    const m = /\/table-groups\/[^/]+\/(eligibility|window)$/.exec(new URL(response.url()).pathname);
    if (m && response.request().method() === "POST") {
      try {
        const body = await response.json();
        if (m[1] === "eligibility") log.eligibility.push({ status: response.status(), cache: body.diagnostics && body.diagnostics.index_cache, buildMs: body.diagnostics && body.diagnostics.build_ms, indexBytes: body.diagnostics && body.diagnostics.index_bytes, rows: body.timeline && body.timeline.row_count, code: body.detail && body.detail.code });
        else log.window.push({ status: response.status(), rows: body.returned_row_count, columns: body.columns && body.columns.length });
      } catch (e) { /* a non-JSON answer */ }
    }
  });
  return log;
}
async function sizesOf(log, op) {
  const out = [];
  for (const entry of log.requests.filter((r) => r.op === op)) {
    try { const sizes = await entry.request.sizes(); out.push({ request: sizes.requestBodySize, response: sizes.responseBodySize }); } catch (e) { /* not available */ }
  }
  return out;
}

async function showAll(page, count) {
  const recs = page.locator("#wwTpChannelGroups details.source-recording");
  for (let i = 0; i < count; i += 1) await recs.nth(i).locator("button", { hasText: "Show all" }).first().click();
}

const syncSection = (page) => page.locator("#wwTpWorkspace > section.ww-tp-table[data-sync-group]").first();
const READY = `(() => { const s = document.querySelector('#wwTpWorkspace > section.ww-tp-table[data-sync-group]'); return !!s && s.getAttribute('data-state') === 'ready' && s.querySelectorAll('tbody tr.ww-tp-row').length > 0; })()`;
const UNSYNC_ACK = `(() => { const b = document.getElementById('wwTpSynchroniseBtn'); return !!b && b.textContent.trim() === 'Synchronise'; })()`;

module.exports = { S, H, emit, summarise, percentile, openSeeded, installRecorder, takeAcks, observeUntil, trackTraffic, sizesOf, showAll, syncSection, READY, UNSYNC_ACK, FIXTURE, OUT };

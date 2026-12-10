// Table Page Redesign S5c-6A -- OP-F1A before / after capture against a REAL backend serving a SYNTHETIC fixture (the S5c bench server).
// The SAME specification is run against the baseline frontend (`041aa83`: every logical column in the DOM) and the candidate frontend; it reads only what is
// in the DOM and in the page (never a candidate-only API), so both trees answer it identically. Capture-oriented: raw observations go to JSONL in
// TABLE_S5C_EVIDENCE_DIR (outside the repository). The assertions are the mandatory invariants only (reachability; no request from a horizontal scroll in
// the candidate is judged offline against the baseline's). Latency and smoothness are judged in the record, not asserted here.
const { test, expect } = require("./support/test");
const X = require("./support/table_s5c_helpers");
const { S } = X;

const REPS = Number(process.env.TABLE_S5C_REPS || 5);
const WHEELS = Number(process.env.TABLE_S5C_WHEELS || 120);
const FILE = process.env.TABLE_S5C_BENCH_FILE || "opf1a.jsonl";

const SYNC = "#wwTpWorkspace > section.ww-tp-table[data-sync-group]";

async function cdp(page) { try { return await page.context().newCDPSession(page); } catch (e) { return null; } }
async function heap(client) {
  if (!client) return null;
  await client.send("HeapProfiler.collectGarbage");
  return (await client.send("Runtime.getHeapUsage")).usedSize;
}
async function metrics(client) {
  if (!client) return null;
  const out = {};
  for (const m of (await client.send("Performance.getMetrics")).metrics) out[m.name] = m.value;
  return out;
}

// What is in the DOM: the same query on both trees.
const counts = (page) => page.evaluate((SYNC) => {
  const s = document.querySelector(SYNC);
  return {
    logicalColumns: Number(s.getAttribute("data-column-count")), renderedRows: s.querySelectorAll("tbody tr.ww-tp-row").length,
    renderedChannelHeaders: s.querySelectorAll("thead th.ww-tp-col--channel").length, renderedHeaderCells: s.querySelectorAll("thead th").length,
    renderedCells: s.querySelectorAll("tbody tr.ww-tp-row td").length, domNodes: document.getElementsByTagName("*").length,
    totalRows: Number(s.getAttribute("data-row-count")), scrollWidth: s.querySelector(".ww-tp-table-scroll").scrollWidth, clientWidth: s.querySelector(".ww-tp-table-scroll").clientWidth,
  };
}, SYNC);

// The table has settled at the current scroll position: ready, no placeholder inside the viewport, and every channel column the viewport shows is drawn.
const SETTLED = `(() => {
  const s = document.querySelector('${SYNC}'); if (!s || s.getAttribute('data-state') !== 'ready') return false;
  const scroll = s.querySelector('.ww-tp-table-scroll'); const sr = scroll.getBoundingClientRect();
  const time = s.querySelector('thead th[data-column="timestamp"]').getBoundingClientRect();
  for (const g of s.querySelectorAll('thead th.ww-tp-col--gap')) { const r = g.getBoundingClientRect(); if (r.right > time.right + 1 && r.left < sr.right - 1) return false; }
  for (const td of s.querySelectorAll('tbody td.ww-tp-cell--loading')) { const r = td.getBoundingClientRect(); if (r.right > sr.left && r.left < sr.right && r.bottom > sr.top && r.top < sr.bottom) return false; }
  return true; })()`;
async function settleAt(page, top, left) {
  await page.evaluate(({ SYNC, top, left }) => { const el = document.querySelector(SYNC + " .ww-tp-table-scroll"); el.scrollTop = top; el.scrollLeft = left; }, { SYNC, top, left });
  // the grid draws a new position on the next animation frame, and `data-state` is stale until then: settled means SETTLED held on three checks 120 ms apart
  const deadline = Date.now() + 60000;
  let stable = 0;
  while (stable < 3) {
    await page.waitForTimeout(120);
    stable = (await page.evaluate(SETTLED)) ? stable + 1 : 0;
    expect(Date.now() < deadline, "the table settled").toBe(true);
  }
}

// Every rendered cell, keyed by its column's key (from the header walk) -- the same walk on both trees (the candidate has gap cells with a colspan).
const cellsOf = (page) => page.evaluate((SYNC) => {
  const s = document.querySelector(SYNC);
  const sr = s.querySelector(".ww-tp-table-scroll").getBoundingClientRect();
  const time = s.querySelector('thead th[data-column="timestamp"]').getBoundingClientRect();
  const keyAt = [];
  let col = 0;
  for (const th of s.querySelectorAll("thead th")) {
    const span = Number(th.getAttribute("colspan") || 1);
    if (th.classList.contains("ww-tp-col--channel")) keyAt[col] = { key: th.getAttribute("data-column-key"), left: th.getBoundingClientRect().left, right: th.getBoundingClientRect().right };
    col += span;
  }
  const visibleKeys = keyAt.filter((k) => k && k.right > time.right + 1 && k.left < sr.right - 1).map((k) => k.key);
  const rows = {};
  for (const tr of s.querySelectorAll("tbody tr.ww-tp-row")) {
    let c = 0;
    const out = { time: null, cells: {} };
    for (const td of tr.children) {
      const span = Number(td.getAttribute("colspan") || 1);
      if (td.classList.contains("ww-tp-cell--time")) out.time = td.textContent;
      else if (!td.classList.contains("ww-tp-gap") && keyAt[c]) out.cells[keyAt[c].key] = td.textContent;
      c += span;
    }
    rows[tr.getAttribute("data-row")] = out;
  }
  const headers = s.querySelectorAll("thead th.ww-tp-col--channel");
  const lastHeader = headers.length ? headers[headers.length - 1] : null;
  return { visibleKeys, rows, renderedKeys: keyAt.filter(Boolean).map((k) => k.key), lastHeaderKey: lastHeader && lastHeader.getAttribute("data-column-key"), lastHeaderRight: lastHeader && lastHeader.getBoundingClientRect().right, scrollRight: sr.right };
}, SYNC);

async function paced(page, client, label, wheel, waitMs = 16) {
  const scroll = page.locator(SYNC + " .ww-tp-table-scroll");
  await scroll.hover();
  await page.evaluate(() => { const t = window.__s5c; t.frames.length = 0; t.long.length = 0; t.recording = true; });
  const m0 = await metrics(client);
  for (let i = 0; i < WHEELS; i += 1) { const [dx, dy] = wheel(i); await page.mouse.wheel(dx, dy); await page.waitForTimeout(waitMs); }
  await page.waitForTimeout(300);
  const m1 = await metrics(client);
  const pacing = await page.evaluate(() => { const t = window.__s5c; t.recording = false; return { frames: t.frames.slice(), long: t.long.slice() }; });
  const cpu = m0 && m1 ? { script_s: m1.ScriptDuration - m0.ScriptDuration, layout_s: m1.LayoutDuration - m0.LayoutDuration, style_s: m1.RecalcStyleDuration - m0.RecalcStyleDuration, task_s: m1.TaskDuration - m0.TaskDuration } : null;
  return { label, wheel_events: WHEELS, frames: pacing.frames.length, frame_interval_ms: X.summarise(pacing.frames), over_33ms: pacing.frames.filter((f) => f > 33.4).length, long_tasks: pacing.long.length, long_task_max_ms: Math.max(0, ...pacing.long), cpu };
}

test.describe(`S5c-6A OP-F1A before / after (${X.FIXTURE})`, () => {
  test.skip(!process.env.TABLE_S5C_FIXTURE, "needs the S5c bench server (playwright.s5c.config.js): a synthetic fixture pre-registered in the workspace ws-s5c");
  test.setTimeout(30 * 60 * 1000);

  test("structure, pacing (vertical / horizontal / diagonal), requests, reachability and cell equivalence", async ({ page }) => {
    const traffic = X.trackTraffic(page);
    const n = await X.openSeeded(page);
    const client = await cdp(page);
    if (client) await client.send("Performance.enable");
    await X.installRecorder(page);
    await X.showAll(page, n);
    await S.syncBtn(page).click();
    expect(await X.observeUntil(page, "usable", X.READY)).not.toBeNull();
    await settleAt(page, 0, 0);

    // ---- structure at the first usable table
    const structure = await counts(page);
    const heapStart = await heap(client);
    X.emit(FILE, { benchmark: "structure", ...structure, heap_bytes: heapStart });

    // ---- pacing: vertical, horizontal, diagonal. Horizontal and diagonal alternate direction so a long table is not simply run off its end.
    const runs = [];
    const requestsBefore = () => traffic.window.length;
    for (const [label, wheel, waitMs] of [
      ["vertical", (i) => [0, i % 2 === 0 ? 900 : 300], 16],
      ["horizontal", (i) => [(i % 40 < 20 ? 1 : -1) * 600, 0], 16],
      ["diagonal", (i) => [(i % 40 < 20 ? 1 : -1) * 450, i % 2 === 0 ? 600 : 200], 16],
      ["horizontal_notch", (i) => [(i % 40 < 20 ? 1 : -1) * 120, 0], 33],     // an ordinary mouse-wheel notch about every other frame
      ["vertical_notch", (i) => [0, (i % 40 < 20 ? 1 : -1) * 120], 33],
    ]) {
      await settleAt(page, 0, 0);
      const before = requestsBefore();
      const result = await paced(page, client, label, wheel, waitMs);
      await page.waitForTimeout(400);
      const after = counts(page);
      result.window_requests = requestsBefore() - before;
      result.counts_after = await after;
      runs.push(result);
      X.emit(FILE, { benchmark: "scroll_pacing", ...result });
    }
    const horizontal = runs.find((r) => r.label === "horizontal");
    X.emit(FILE, { benchmark: "horizontal_requests", window_requests_during_horizontal_run: horizontal.window_requests });

    // ---- reachability of the final row and the final column together
    await settleAt(page, 1e9, 1e9);
    const end = await cellsOf(page);
    const endCounts = await counts(page);
    const lastRowKey = Object.keys(end.rows).map(Number).sort((a, b) => a - b).pop();
    const lastRow = end.rows[lastRowKey];
    X.emit(FILE, { benchmark: "final_reachability", logical_columns: endCounts.logicalColumns, total_rows: endCounts.totalRows, last_rendered_row: lastRowKey, last_row_is_final: lastRowKey === endCounts.totalRows - 1,
      last_header_key: end.lastHeaderKey, last_header_inside_viewport: end.lastHeaderRight <= end.scrollRight + 1, last_row_time: lastRow && lastRow.time, last_row_last_cell: lastRow && end.lastHeaderKey ? lastRow.cells[end.lastHeaderKey] : null });
    expect(lastRowKey, "the final row is reachable").toBe(endCounts.totalRows - 1);
    expect(end.lastHeaderRight, "the final column is inside the viewport").toBeLessThanOrEqual(end.scrollRight + 1);

    // ---- cell equivalence: texts at fixed positions, compared offline between the trees
    const heightOf = await page.evaluate((SYNC) => { const el = document.querySelector(SYNC + " .ww-tp-table-scroll"); return { v: el.scrollHeight - el.clientHeight, h: el.scrollWidth - el.clientWidth }; }, SYNC);
    const positions = [];
    for (const fv of [0, 0.37, 0.81, 1]) for (const fh of [0, 0.31, 0.64, 1]) positions.push({ fv, fh });
    for (const { fv, fh } of positions) {
      await settleAt(page, Math.round(fv * heightOf.v), Math.round(fh * heightOf.h));
      const snapshot = await cellsOf(page);
      X.emit("opf1a-equivalence.jsonl", { benchmark: "cell_equivalence", fv, fh, scroll_top: Math.round(fv * heightOf.v), scroll_left: Math.round(fh * heightOf.h), visible_keys: snapshot.visibleKeys, rendered_keys: snapshot.renderedKeys, rows: snapshot.rows });
    }

    // ---- interaction latencies after the table is prepared: Go to Time, Apply, Reset (the timestamps are read from the table itself)
    await settleAt(page, Math.round(0.3 * heightOf.v), 0);
    const pick = async (fraction) => { await settleAt(page, Math.round(fraction * heightOf.v), 0); return page.evaluate((SYNC) => { const tr = document.querySelector(SYNC + " tbody tr.ww-tp-row"); const sub = document.querySelector(SYNC + ' thead th[data-column="timestamp"] .ww-tp-col-sub'); const date = sub && /\d{4}-\d{2}-\d{2}/.exec(sub.textContent); return { row: Number(tr.getAttribute("data-row")), time: (date ? date[0] + " " : "") + tr.firstElementChild.textContent }; }, SYNC); };
    const a = await pick(0.3);
    const b = await pick(0.6);
    const sync = S.syncTable(page);
    const gotoMs = [], applyMs = [], resetMs = [];
    for (let i = 0; i < REPS; i += 1) {
      await settleAt(page, 0, 0);
      await page.evaluate(() => { window.__s5c.marks = {}; document.addEventListener("click", (e) => { window.__s5c.marks.click = e.timeStamp; }, { capture: true, once: true }); });
      await sync.locator('.ww-tp-table-toolbar [data-action="goto"]').click();
      await sync.locator('[data-role="goto-input"]').fill(a.time);
      await page.evaluate(() => { window.__s5c.marks = {}; document.addEventListener("click", (e) => { window.__s5c.marks.click = e.timeStamp; }, { capture: true, once: true }); });
      await sync.locator('[data-action="goto-go"]').click();
      const hit = await X.observeUntil(page, "goto", `(() => { const tr = document.querySelector('${SYNC} tbody tr.ww-tp-row'); const s = document.querySelector('${SYNC}'); return !!tr && s.getAttribute('data-state') === 'ready' && Math.abs(Number(tr.getAttribute('data-row')) - ${a.row}) < 40; })()`, 30000);
      if (hit !== null) gotoMs.push(hit - (await page.evaluate(() => window.__s5c.marks.click)));
      await sync.locator('[data-role="from"]').fill(a.time);
      await sync.locator('[data-role="to"]').fill(b.time);
      await page.evaluate(() => { window.__s5c.marks = {}; document.addEventListener("click", (e) => { window.__s5c.marks.click = e.timeStamp; }, { capture: true, once: true }); });
      await sync.locator('[data-action="apply"]').click();
      const applied = await X.observeUntil(page, "apply", `(() => { const s = document.querySelector('${SYNC}'); const shown = Number(s.getAttribute('data-shown-row-count')); const total = Number(s.getAttribute('data-row-count')); return s.getAttribute('data-state') === 'ready' && shown > 0 && shown < total; })()`, 30000);
      if (applied !== null) applyMs.push(applied - (await page.evaluate(() => window.__s5c.marks.click)));
      await page.evaluate(() => { window.__s5c.marks = {}; document.addEventListener("click", (e) => { window.__s5c.marks.click = e.timeStamp; }, { capture: true, once: true }); });
      await sync.locator('[data-action="reset"]').click();
      const reset = await X.observeUntil(page, "reset", `(() => { const s = document.querySelector('${SYNC}'); return s.getAttribute('data-state') === 'ready' && s.getAttribute('data-shown-row-count') === s.getAttribute('data-row-count'); })()`, 30000);
      if (reset !== null) resetMs.push(reset - (await page.evaluate(() => window.__s5c.marks.click)));
    }
    X.emit(FILE, { benchmark: "goto_apply_reset", goto_ms: gotoMs, goto: X.summarise(gotoMs), apply_ms: applyMs, apply: X.summarise(applyMs), reset_ms: resetMs, reset: X.summarise(resetMs) });

    const heapEnd = await heap(client);
    X.emit(FILE, { benchmark: "heap", heap_start_bytes: heapStart, heap_end_bytes: heapEnd });
  });
});

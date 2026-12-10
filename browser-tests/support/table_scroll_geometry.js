// Table scroll-geometry measurements (S5c-6 closure, finding F-1). Everything is read from the DOM and the box model, never from the grid's own bookkeeping, so a
// wrong placement cannot hide behind a self-consistent internal state.
//
// The VISIBLE REGION of a table is the part of its scroll box that shows rows: from the bottom edge of the sticky header to the bottom edge of the scroll box's
// padding box (its client area: a horizontal scrollbar is not part of it). A row is FULLY VISIBLE when both its edges are inside that region (1 px of tolerance for
// sub-pixel layout), and INTERSECTING when any part of it is.
const SECTION = "#wwTpWorkspace > section.ww-tp-table:not([hidden])";
const SYNC_SECTION = "#wwTpWorkspace > section.ww-tp-table[data-sync-group]";
const TOL = 1;

// One reading of the table: the scroll geometry, the visible region and every rendered row's rectangle.
function read(page, selector = SECTION) {
  return page.evaluate((selector) => {
    const s = document.querySelector(selector);
    const scroll = s.querySelector(".ww-tp-table-scroll");
    const box = scroll.getBoundingClientRect();
    const head = s.querySelector("thead th").getBoundingClientRect();
    const visTop = head.bottom;
    const visBottom = box.top + scroll.clientTop + scroll.clientHeight;
    const rows = Array.from(s.querySelectorAll("tbody tr.ww-tp-row")).map((tr) => {
      const r = tr.getBoundingClientRect();
      return { i: Number(tr.getAttribute("data-row")), top: r.top, bottom: r.bottom, loading: tr.querySelectorAll("td.ww-tp-cell--loading").length };
    });
    return {
      state: s.getAttribute("data-state"), total: Number(s.getAttribute("data-shown-row-count")), recordingTotal: Number(s.getAttribute("data-row-count")), tableId: s.getAttribute("data-table-id"),
      scrollTop: scroll.scrollTop, scrollHeight: scroll.scrollHeight, clientHeight: scroll.clientHeight, scrollLeft: scroll.scrollLeft, scrollWidth: scroll.scrollWidth, clientWidth: scroll.clientWidth,
      headerHeight: head.height, visTop, visBottom, boxLeft: box.left, boxRight: box.left + scroll.clientLeft + scroll.clientWidth, rows,
      scaled: typeof wwTpGridState === "function" && s.getAttribute("data-table-id") && wwTpGridState(s.getAttribute("data-table-id")) ? wwTpGridState(s.getAttribute("data-table-id")).scaled : null,
    };
  }, selector);
}

const fully = (r, view) => r.top >= view.visTop - TOL && r.bottom <= view.visBottom + TOL;
const intersecting = (r, view) => r.bottom > view.visTop + TOL && r.top < view.visBottom - TOL;
const byIndex = (a, b) => a.i - b.i;

// The rows of the visible region, in order: { first, last, rows (the intersecting ones), covered, contiguous }.
function visibleRows(view) {
  const rows = view.rows.filter((r) => intersecting(r, view)).sort(byIndex);
  const contiguous = rows.every((r, k) => k === 0 || r.i === rows[k - 1].i + 1);
  // the region is covered when the rows reach both its edges (the first row may start above the header, the last end below the last visible pixel) -- or the table ends
  const covered = rows.length > 0 && rows[0].top <= view.visTop + TOL && (rows[rows.length - 1].bottom >= view.visBottom - TOL || rows[rows.length - 1].i === view.total - 1);
  return { rows, first: rows.length ? rows[0].i : null, last: rows.length ? rows[rows.length - 1].i : null, covered, contiguous, anyLoading: rows.some((r) => r.loading > 0) };
}

// Waits (bounded) until the grid has drawn the current scroll position: ready, the visible region covered by contiguous rows, no placeholder inside it. The grid draws on the
// next animation frame, so a reading taken straight after a scroll shows the previous rows. Returns the settled reading; never asserts (the caller's message carries it).
async function settle(page, { selector = SECTION, timeout = 30000 } = {}) {
  const deadline = Date.now() + timeout;
  let stable = 0;
  let view;
  for (;;) {
    await page.evaluate(() => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve))));
    view = await read(page, selector);
    const v = visibleRows(view);
    stable = view.state === "ready" && v.covered && v.contiguous && !v.anyLoading ? stable + 1 : 0;
    if (stable >= 2 || Date.now() > deadline) return { view, ...v, settled: stable >= 2 };
    await page.waitForTimeout(40);
  }
}

// Frames elapse and the geometry is read again: a scroll height or position that moves by itself is a finding.
async function afterFrames(page, frames = 30, selector = SECTION) {
  await page.evaluate((n) => new Promise((resolve) => { let k = 0; const step = () => (++k >= n ? resolve() : requestAnimationFrame(step)); requestAnimationFrame(step); }), frames);
  return read(page, selector);
}

const scrollTo = (page, top, left, selector = SECTION) => page.evaluate(({ selector, top, left }) => {
  const el = document.querySelector(selector + " .ww-tp-table-scroll");
  if (top !== null && top !== undefined) el.scrollTop = top;
  if (left !== null && left !== undefined) el.scrollLeft = left;
}, { selector, top, left });
const toEnd = (page, selector = SECTION) => page.evaluate((selector) => { const el = document.querySelector(selector + " .ww-tp-table-scroll"); el.scrollTop = el.scrollHeight; }, selector);

// The final row's visibility: full inclusion in the visible region, and a hit test at both of its edges that must land on the row itself.
async function finalRowReport(page, selector = SECTION, base = 0) {
  return page.evaluate(({ selector, base }) => {
    const s = document.querySelector(selector);
    const total = Number(s.getAttribute("data-shown-row-count"));
    const tr = s.querySelector(`tbody tr.ww-tp-row[data-row="${base + total - 1}"]`);     // data-row is the NATIVE row index: a time range starts at `base`
    const scroll = s.querySelector(".ww-tp-table-scroll");
    const box = scroll.getBoundingClientRect();
    const head = s.querySelector("thead th").getBoundingClientRect();
    const visTop = head.bottom;
    const visBottom = box.top + scroll.clientTop + scroll.clientHeight;
    if (!tr) return { drawn: false, total };
    const r = tr.getBoundingClientRect();
    const time = tr.firstElementChild.getBoundingClientRect();
    const x = Math.min(time.left + time.width / 2, box.left + scroll.clientWidth - 2);
    const hit = (y) => { const e = document.elementFromPoint(x, y); return !!e && e.closest("tr") === tr; };
    return { drawn: true, total, top: r.top, bottom: r.bottom, height: r.height, visTop, visBottom, overhangBottom: r.bottom - visBottom, hiddenTop: visTop - r.top, hitTop: hit(r.top + 1), hitBottom: hit(r.bottom - 1), time: tr.children[0].textContent, cells: Array.from(tr.children).map((td) => td.textContent) };
  }, { selector, base });
}

// The overshoot of a viewport: how far the last window of ceil(viewport / 22) rows overhangs a 22 px lattice that ends at the extent -- the quantity that sizes F-1.
const overshoot = (view) => Math.ceil((view.clientHeight - view.headerHeight) / 22) * 22 - (view.clientHeight - view.headerHeight);

module.exports = { SECTION, SYNC_SECTION, TOL, read, fully, intersecting, visibleRows, settle, afterFrames, scrollTo, toEnd, finalRowReport, overshoot };

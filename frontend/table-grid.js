// Table grid (Table Page Redesign, Slice S3): the virtualised sample rows of one recording table.
//
// A classic script loaded by index.html before table-workspace.js (which creates the table containers and calls wwTpGridAttach /
// wwTpGridSetColumns / wwTpGridDetach). It reads sample data only through table-data.js and text only through table-format.js; it keeps no
// copy of a value of its own and never writes to the DOM outside the container it was attached to.
//
// Virtualisation (no third-party grid, no column virtualisation: measured not to be needed -- see the S3 record)
//   * Rows have one fixed height (WW_TP_GRID_ROW_HEIGHT, mirrored by --ww-tp-row-height in table-page.css). The tbody holds two spacer
//     rows and, between them, only the rows of the visible window plus a small overscan: the DOM never grows with the recording.
//   * Rows are keyed by their NATIVE row index. A row element is created when its index enters the window and removed when it leaves;
//     a row that stays keeps its element, and is rewritten only when what it shows has changed (a column added or removed, data arrived).
//     So a scroll touches only the rows that entered or left, and adding a column rewrites the visible rows of THIS table only.
//   * Scroll geometry. A browser caps the height of a scrollable element (about 17.9 million px in Firefox, 33.5 million px in Chrome and
//     Safari). When rows * row height fits under WW_TP_GRID_MAX_SCROLL_PX the scroll range is exact and one pixel is one pixel. Above it
//     the scroll range is held at that cap and the scroll position maps LINEARLY onto the row range (the first row at the top, the final
//     native row at the bottom, every row reachable by scrolling or dragging the thumb); a pixel then moves a fraction of a row, never more.
//     Nothing is truncated and nothing is silently skipped.
//   * Rows without data yet show a loading placeholder; they never show a value that belongs to another row, column or recording.
//
// Requests: after a render the window (plus a prefetch margin) is handed to wwTpDataEnsure(), throttled while scrolling so a drag
// cannot queue requests; the data layer replaces pending work and aborts what the window no longer needs.
//
// Time range (Slice S4). A table may be restricted to a native row interval [start, end) (wwTpGridSetRange, called by table-time.js after the
// backend resolved a time range to rows). The grid then exposes LOGICAL positions 0 .. end - start - 1 to the scroll geometry, but every row it
// draws and every window it asks the data layer for is identified by its NATIVE row index (start + position): the data layer's cache, requests and
// chunks are untouched, so a filter change refetches nothing that is already cached and a row is never mistaken for another recording's or
// another position's. wwTpGridScrollToRow() puts a native row at the top of the viewport (Go to Time) in either scroll geometry.

const WW_TP_GRID_ROW_HEIGHT = 22;
const WW_TP_GRID_OVERSCAN_ROWS = 8;
const WW_TP_GRID_PREFETCH_ROWS = 150;
const WW_TP_GRID_MAX_SCROLL_PX = 8000000;
const WW_TP_GRID_ENSURE_DELAY_MS = 90;
const WW_TP_GRID_CHANNEL_COLUMN_PX = 152;

const wwTpGrids = new Map();   // table id (recording source id) -> grid

function wwTpGridAttach(section, tableId) {
    if (wwTpGrids.has(tableId)) wwTpGridDetach(tableId);
    const scroll = section.querySelector(".ww-tp-table-scroll");
    const table = scroll.querySelector("table");
    const grid = {
        tableId, dataId: tableId, section, scroll, table,   // dataId: the store the rows come from (the table id, or a synchronised revision's data id)
        headerRow: table.querySelector("thead tr"),
        colgroup: table.querySelector("colgroup"),
        tbody: table.querySelector("tbody"),
        status: section.querySelector(".ww-tp-table-status"),
        columns: [],            // [{ key, colId, kind, name, available }] in activation order
        columnsSig: "",
        rows: new Map(),        // native row index -> tr
        topSpacer: null, bottomSpacer: null,
        first: 0, last: -1,     // rendered rows (inclusive)
        visible: false,
        renderQueued: false, ensureTimer: null, ensureDue: false,
        metaSeen: null, timelineSeen: null, timeGen: 0, timeColumnCh: 0, version: -1,
        observer: null, unsubscribe: null,
        scaled: false, virtualHeight: 0, want: null,
        range: null,            // null = every native row; otherwise { start, end } (end exclusive) -- S4 time range
        targetRow: null, targetEl: null,   // the native row Go to Time landed on (a subtle highlight until the user scrolls)
    };
    grid.topSpacer = wwTpGridSpacer("top");
    grid.bottomSpacer = wwTpGridSpacer("bottom");
    grid.tbody.replaceChildren(grid.topSpacer, grid.bottomSpacer);
    scroll.addEventListener("scroll", () => wwTpGridQueue(grid, false), { passive: true });
    for (const type of ["wheel", "keydown", "touchstart"]) scroll.addEventListener(type, () => wwTpGridClearTarget(grid), { passive: true });
    section.addEventListener("click", (event) => {
        if (event.target.closest && event.target.closest(".ww-tp-retry")) {
            wwTpDataClearErrors(grid.dataId);
            wwTpGridQueue(grid, true);
        }
    });
    if (typeof ResizeObserver === "function") {
        grid.observer = new ResizeObserver(() => wwTpGridOnResize(grid));
        grid.observer.observe(scroll);
    }
    grid.unsubscribe = wwTpDataSubscribe((event) => wwTpGridOnData(grid, event));
    wwTpGrids.set(tableId, grid);
    return grid;
}

function wwTpGridDetach(tableId) {
    const grid = wwTpGrids.get(tableId);
    if (!grid) return;
    if (grid.observer) grid.observer.disconnect();
    if (grid.unsubscribe) grid.unsubscribe();
    if (grid.ensureTimer) clearTimeout(grid.ensureTimer);
    grid.detached = true;
    wwTpGrids.delete(tableId);
    wwTpDataRelease(grid.dataId);   // stop its requests and unpin its window; its cached data stays until the budget needs the room
}

// S5b: the store a table's rows come from. A synchronised table is bound to the data id of its CURRENT prepared revision; a new revision rebinds it
// (the rows drawn from the old one go; the data layer's cache of the old one is dropped by whoever owns it). Independent tables never call this.
function wwTpGridDataId(tableId) {
    const grid = wwTpGrids.get(tableId);
    return grid ? grid.dataId : tableId;
}

function wwTpGridSetDataId(tableId, dataId, columns) {
    const grid = wwTpGrids.get(tableId);
    if (!grid || grid.dataId === dataId) return false;
    wwTpDataRelease(grid.dataId);
    grid.dataId = dataId;
    for (const tr of grid.rows.values()) tr.remove();
    grid.rows.clear();
    grid.first = 0;
    grid.last = -1;
    grid.version = -1;
    grid.metaSeen = null;
    grid.timelineSeen = null;
    grid.lastAnchor = null;
    grid.columnsSig = "";                         // the columns are re-declared for the new store by the caller
    wwTpGridClearTarget(grid);
    if (columns) wwTpGridSetColumns(tableId, columns);
    wwTpGridQueue(grid, true);
    return true;
}

// A table that was hidden (an independent table a synchronised group replaced) lost its scroll position with its box: hand it back once the grid has laid
// its spacers out again. Pixel position of the same rows; the rows themselves are drawn from the unchanged cache.
function wwTpGridRestoreScroll(tableId, position) {
    const grid = wwTpGrids.get(tableId);
    if (!grid || !position) return;
    grid.pendingScroll = { top: position.top || 0, left: position.left || 0 };
    wwTpGridQueue(grid, true);
}

function wwTpGridSpacer(kind) {
    const tr = document.createElement("tr");
    tr.className = "ww-tp-spacer ww-tp-spacer--" + kind;
    tr.setAttribute("aria-hidden", "true");
    const td = document.createElement("td");
    td.setAttribute("colspan", "1");
    tr.appendChild(td);
    return tr;
}

// ---- Columns -------------------------------------------------------------------------------------------------------------------------
// columns: [{ key, kind, name, origin }] from the selection model, in activation order. Header cells are the workspace's; the grid keeps the
// <colgroup> (fixed column widths, so values arriving never move a column) and the row signature in step with them.
function wwTpGridSetColumns(tableId, columns) {
    const grid = wwTpGrids.get(tableId);
    if (!grid) return;
    grid.columns = columns.map((column) => ({
        key: column.key, kind: column.kind, name: column.name, sourceId: column.sourceId || null,
        colId: column.sourceId ? wwTpDataSyncColumnId(column.sourceId, column.kind, column.name) : wwTpDataColumnId(column.kind, column.name),
        available: column.origin === "raw",   // calculated-channel retrieval is a later slice: such a column says so instead of showing nothing
    }));
    const sig = grid.columns.map((column) => column.key).join("\u0001");
    const changed = sig !== grid.columnsSig;
    grid.columnsSig = sig;
    if (changed) {
        wwTpGridSyncColgroup(grid);
        grid.tbody.querySelectorAll("td[colspan]").forEach((td) => td.setAttribute("colspan", String(grid.columns.length + 1)));
        grid.section.setAttribute("data-state", "loading");   // until the next render has looked at what the new columns still need
        wwTpGridQueue(grid, true);
    }
}

function wwTpGridSyncColgroup(grid) {
    const cols = [];
    const time = document.createElement("col");
    time.className = "ww-tp-colgroup-time";
    cols.push(time);
    for (let i = 0; i < grid.columns.length; i += 1) {
        const col = document.createElement("col");
        col.style.width = WW_TP_GRID_CHANNEL_COLUMN_PX + "px";
        cols.push(col);
    }
    grid.colgroup.replaceChildren(...cols);
    wwTpGridApplyTimeWidth(grid, true);
    grid.table.style.minWidth = "0";     // exact column widths: a table narrower than its container leaves the rest empty, it never stretches the columns
}

function wwTpGridApplyTimeWidth(grid, force) {
    const time = grid.colgroup.firstElementChild;
    if (!time) return;
    const chars = grid.timeColumnCh || 12;
    if (force || time.getAttribute("data-ch") !== String(chars)) {
        time.setAttribute("data-ch", String(chars));
        time.style.width = "calc(" + chars + "ch + 24px)";
    }
    // fixed table layout needs the table's own width: the sum of the column widths (the min-width keeps it at least the container wide)
    grid.table.style.width = "calc(" + chars + "ch + 24px + " + grid.columns.length * WW_TP_GRID_CHANNEL_COLUMN_PX + "px)";
}

// ---- Scheduling ----------------------------------------------------------------------------------------------------------------------
function wwTpGridQueue(grid, immediate) {
    if (grid.detached) return;
    if (immediate) grid.ensureDue = true;
    if (grid.renderQueued) return;
    grid.renderQueued = true;
    requestAnimationFrame(() => {
        grid.renderQueued = false;
        if (!grid.detached) wwTpGridRender(grid);
    });
}

// The display timezone may have changed (the page was entered again, or the shared refresh hook ran): every grid redraws its time presentation.
// The shared timezone authority has no change notification, so this is the grid's only way to learn of one; it asks nothing of that authority.
function wwTpGridRefreshAll() {
    for (const grid of wwTpGrids.values()) wwTpGridQueue(grid, false);
}

function wwTpGridOnResize(grid) {
    const shown = grid.scroll.clientHeight > 0 && grid.scroll.clientWidth > 0;
    if (!shown && grid.visible) {            // the Table page was left (or the table is not laid out): stop asking for data
        grid.visible = false;
        wwTpDataRelease(grid.dataId);
        return;
    }
    wwTpGridQueue(grid, true);
}

function wwTpGridOnData(grid, event) {
    if (event.sourceId !== null && event.sourceId !== grid.dataId) return;
    if (event.type === "invalidated") {
        for (const tr of grid.rows.values()) tr.remove();
        grid.rows.clear();
        grid.first = 0;
        grid.last = -1;
        grid.version = -1;
        wwTpGridQueue(grid, true);
        return;
    }
    wwTpGridQueue(grid, false);
}

// ---- Rendering -----------------------------------------------------------------------------------------------------------------------
function wwTpGridMeasure(grid) {
    const headerHeight = grid.headerRow.offsetHeight;
    const viewport = Math.max(0, grid.scroll.clientHeight - headerHeight);
    const recordingTotal = wwTpDataTotal(grid.dataId);
    const total = grid.range ? grid.range.end - grid.range.start : recordingTotal;   // the rows THIS table shows (all of them, or its time range)
    const visibleRows = Math.max(1, Math.ceil(viewport / WW_TP_GRID_ROW_HEIGHT));
    const rowCount = total === null ? visibleRows : total;      // before the total is known the viewport is filled with placeholders
    const bodyHeight = rowCount * WW_TP_GRID_ROW_HEIGHT;
    const scaled = bodyHeight > WW_TP_GRID_MAX_SCROLL_PX;
    return { total, recordingTotal, base: grid.range ? grid.range.start : 0, rowCount, headerHeight, viewport, visibleRows, bodyHeight, scaled, virtualHeight: scaled ? WW_TP_GRID_MAX_SCROLL_PX : bodyHeight };
}

// The first row at the top of the viewport, from the scroll position.
function wwTpGridTopRow(grid, m) {
    const scrollTop = grid.scroll.scrollTop;
    if (!m.scaled) return Math.min(Math.max(0, m.rowCount - 1), Math.floor(scrollTop / WW_TP_GRID_ROW_HEIGHT));
    const maxScroll = Math.max(1, m.virtualHeight - m.viewport);
    const fraction = Math.min(1, Math.max(0, scrollTop / maxScroll));
    return Math.round(fraction * Math.max(0, m.rowCount - m.visibleRows));
}

function wwTpGridRender(grid) {
    if (grid.detached || !grid.section.isConnected) return;
    // The Timestamp header (its date / zone line) is brought up to date BEFORE the viewport is measured: its height is part of what the viewport
    // is computed from, so a render never works from the height the header had before the first answer arrived (S4: with the per-table toolbar
    // above the grid, that stale height surfaced as one extra rendered row in a table that received its first answer last).
    wwTpGridUpdateTimeHeader(grid, wwTpDataMeta(grid.dataId));
    const m = wwTpGridMeasure(grid);
    if (grid.scroll.clientHeight === 0) { grid.visible = false; return; }
    grid.visible = true;
    grid.scaled = m.scaled;
    grid.virtualHeight = m.virtualHeight;

    const top = wwTpGridTopRow(grid, m);
    if (m.total) {                                          // remember the topmost visible sample's own timestamp (see wwTpGridAnchor)
        const nativeTop = m.base + top;
        const topChunk = Math.floor(nativeTop / WW_TP_DATA_CHUNK_ROWS);
        const topStamps = wwTpDataTimeline(grid.dataId, topChunk);
        const topNs = topStamps ? topStamps[nativeTop - topChunk * WW_TP_DATA_CHUNK_ROWS] : undefined;
        if (topNs !== undefined) grid.lastAnchor = { row: nativeTop, elapsedNs: topNs, dataId: grid.dataId };
    }
    let start = Math.max(0, top - WW_TP_GRID_OVERSCAN_ROWS);
    const end = Math.min(m.rowCount - 1, top + m.visibleRows + WW_TP_GRID_OVERSCAN_ROWS);

    // Where the first rendered row sits inside the tbody. Exact when unscaled; when scaled the window rides along with the scroll position.
    let offset = m.scaled ? grid.scroll.scrollTop - (top - start) * WW_TP_GRID_ROW_HEIGHT : start * WW_TP_GRID_ROW_HEIGHT;
    if (offset < 0) {
        const drop = Math.ceil(-offset / WW_TP_GRID_ROW_HEIGHT);
        start += drop;
        offset += drop * WW_TP_GRID_ROW_HEIGHT;
    }
    const count = Math.max(0, end - start + 1);
    const bottom = Math.max(0, m.virtualHeight - offset - count * WW_TP_GRID_ROW_HEIGHT);
    wwTpGridSetSpacer(grid.topSpacer, offset);
    wwTpGridSetSpacer(grid.bottomSpacer, bottom);
    if (grid.pendingScroll && m.total !== null) {          // a restored position: set once the scroll height is laid out, then draw the rows for it
        const pending = grid.pendingScroll;
        grid.pendingScroll = null;
        grid.scroll.scrollTop = pending.top;
        grid.scroll.scrollLeft = pending.left;
        wwTpGridQueue(grid, true);
        return;
    }
    if (grid.pendingRow && m.total !== null) {             // a requested row waiting for the first layout: scroll to it now, then draw the rows for it
        const pending = grid.pendingRow;
        grid.pendingRow = null;
        wwTpGridScrollToRow(grid.tableId, pending.row, pending.options);
        wwTpGridQueue(grid, true);
        return;
    }

    wwTpGridSyncRows(grid, start, end, m);

    // "ready" means nothing is outstanding AND no rendered cell is still a placeholder (so it is never reported before the first request of a
    // new column has even been planned).
    const empty = m.total === 0;
    const waiting = m.total === null || wwTpDataIsLoading(grid.dataId) || grid.tbody.querySelector(".ww-tp-cell--loading") !== null;
    grid.section.setAttribute("data-row-count", m.recordingTotal === null ? "" : String(m.recordingTotal));   // the recording's native rows
    grid.section.setAttribute("data-shown-row-count", m.total === null ? "" : String(m.total));              // the rows this table shows (a time range narrows it)
    wwTpGridMarkTarget(grid, m);
    grid.section.setAttribute("data-state", empty ? "empty" : wwTpDataHasErrors(grid.dataId) ? "error" : waiting ? "loading" : "ready");
    wwTpGridUpdateStatus(grid, m);

    // Hand the window (plus a prefetch margin) to the data layer: at once for a first draw, a change of columns or a jump; throttled while scrolling.
    // the window is asked for in NATIVE rows (the cache and the requests never know about the range)
    grid.want = { start: m.base + Math.max(0, top - WW_TP_GRID_PREFETCH_ROWS), end: m.base + Math.min(m.rowCount, top + m.visibleRows + WW_TP_GRID_PREFETCH_ROWS) };
    if (grid.ensureDue) {
        grid.ensureDue = false;
        if (grid.ensureTimer) { clearTimeout(grid.ensureTimer); grid.ensureTimer = null; }
        wwTpGridRequest(grid);
    } else if (!grid.ensureTimer) {
        grid.ensureTimer = setTimeout(() => { grid.ensureTimer = null; wwTpGridRequest(grid); }, WW_TP_GRID_ENSURE_DELAY_MS);
    }
}

// Ask the data layer for the window the grid wants NOW (read when the throttle fires, not when it was armed).
function wwTpGridRequest(grid) {
    if (grid.detached || !grid.visible || !grid.want) return;
    const columns = grid.columns.filter((column) => column.available);
    wwTpDataEnsure(grid.dataId, columns.map((column) => ({ id: column.colId, kind: column.kind, name: column.name, sourceId: column.sourceId })), grid.want.start, grid.want.end);
}

function wwTpGridSetSpacer(tr, height) {
    const td = tr.firstElementChild;
    const value = Math.round(height) + "px";
    if (td.style.height !== value) td.style.height = value;
    tr.hidden = height <= 0;
}

function wwTpGridSyncRows(grid, start, end, m) {
    const count = grid.columns.length;
    // an empty recording (or a time range that holds no native sample): one explanatory row instead of rows
    if (m.total === 0) {
        for (const tr of grid.rows.values()) tr.remove();
        grid.rows.clear();
        wwTpGridEmptyRow(grid, true);
        return;
    }
    wwTpGridEmptyRow(grid, false);

    // Rows that left the window go; what remains is one contiguous run, so the rows still missing lie below it or above it (or the whole
    // window is new, after a jump).
    let low = Infinity;
    let high = -Infinity;
    for (const [index, tr] of grid.rows) {
        if (index < start || index > end) { tr.remove(); grid.rows.delete(index); continue; }
        if (index < low) low = index;
        if (index > high) high = index;
    }
    const createRow = (index) => {
        const tr = document.createElement("tr");
        tr.className = "ww-tp-row";
        tr.setAttribute("data-row", String(m.base + index));   // the NATIVE row index, whatever the table's time range
        grid.rows.set(index, tr);
        return tr;
    };
    const above = document.createDocumentFragment();
    const below = document.createDocumentFragment();
    if (grid.rows.size === 0) {
        for (let index = start; index <= end; index += 1) below.appendChild(createRow(index));
    } else {
        for (let index = start; index < low; index += 1) above.appendChild(createRow(index));
        for (let index = high + 1; index <= end; index += 1) below.appendChild(createRow(index));
    }
    grid.topSpacer.after(above);
    grid.bottomSpacer.before(below);
    grid.first = start;
    grid.last = end;

    const meta = wwTpDataMeta(grid.dataId);
    const formatter = meta ? wwTpFmtTimeline(meta) : null;
    const signature = grid.columnsSig + "|" + wwTpDataVersion(grid.dataId) + "|" + grid.timeGen;
    const lookups = new Map();   // "column|chunk" -> the cached chunk (or the failure), looked up once per render
    const chunkOf = (colId, chunk) => {
        const key = colId + "|" + chunk;
        let found = lookups.get(key);
        if (found === undefined) {
            found = wwTpDataChunk(grid.dataId, colId, chunk) || (wwTpDataError(grid.dataId, colId, chunk) ? "error" : null);
            lookups.set(key, found);
        }
        return found;
    };
    for (let index = start; index <= end; index += 1) {
        const tr = grid.rows.get(index);
        if (tr.__sig === signature) continue;
        const native = m.base + index;
        const chunk = Math.floor(native / WW_TP_DATA_CHUNK_ROWS);
        const within = native - chunk * WW_TP_DATA_CHUNK_ROWS;
        const stamps = formatter ? wwTpDataTimeline(grid.dataId, chunk) : undefined;
        let html = stamps && stamps[within] !== undefined
            ? '<td class="ww-tp-cell ww-tp-cell--time">' + formatter.format(stamps[within]) + "</td>"
            : '<td class="ww-tp-cell ww-tp-cell--time ww-tp-cell--loading"></td>';
        for (let c = 0; c < count; c += 1) html += wwTpGridCellHtml(grid.columns[c], chunkOf(grid.columns[c].colId, chunk), within);
        tr.innerHTML = html;
        tr.__sig = signature;
    }
}

function wwTpGridCellHtml(column, entry, within) {
    if (!column.available) return '<td class="ww-tp-cell ww-tp-cell--unavailable" title="Calculated-channel data is not available in the Table yet">Unavailable</td>';
    if (entry === "error") return '<td class="ww-tp-cell ww-tp-cell--error" title="This part of the data could not be loaded">Unavailable</td>';
    if (!entry) return '<td class="ww-tp-cell ww-tp-cell--loading"></td>';
    const state = entry.exc ? entry.exc.get(within) : undefined;
    const value = entry.values[within];
    if (value === undefined) return '<td class="ww-tp-cell"></td>';      // beyond the chunk's last native row: nothing to show, nothing to invent
    const shown = wwTpFmtValue(value, state);
    if (shown.state) {
        const title = wwTpFmtStateTitle(shown.state);
        return '<td class="ww-tp-cell ww-tp-cell--' + (shown.state === "missing" ? "missing" : "invalid") + '"' + (title ? ' title="' + title + '"' : "") + ">" + shown.text + "</td>";
    }
    return '<td class="ww-tp-cell ww-tp-cell--num">' + shown.text + "</td>";
}

function wwTpGridEmptyRow(grid, show) {
    let row = grid.tbody.querySelector(".ww-tp-row--empty");
    if (!show) { if (row) row.remove(); return; }
    if (!row) {
        row = document.createElement("tr");
        row.className = "ww-tp-row--empty";
        const td = document.createElement("td");
        row.appendChild(td);
        grid.bottomSpacer.before(row);
    }
    const text = grid.range ? "No native samples in the selected time range." : "This recording has no samples.";
    if (row.firstElementChild.textContent !== text) row.firstElementChild.textContent = text;
    row.firstElementChild.setAttribute("colspan", String(grid.columns.length + 1));
}

// The Timestamp header: the date and zone (or the time basis) under the word, and the column's width from the longest timestamp.
function wwTpGridUpdateTimeHeader(grid, meta) {
    const timeline = meta ? wwTpFmtTimeline(meta) : null;
    if (meta === grid.metaSeen && timeline === grid.timelineSeen) return;
    grid.metaSeen = meta;
    grid.timelineSeen = timeline;
    grid.timeGen += 1;   // rows drawn from the previous timeline are written in its zone: the row signature carries this, so they are redrawn
    const th = grid.headerRow.querySelector('[data-column="timestamp"]');
    if (!th) return;
    const sub = th.querySelector(".ww-tp-col-sub");
    if (!meta) {
        if (sub) sub.textContent = "";
        th.removeAttribute("title");
        return;
    }
    if (sub) sub.textContent = timeline.headerSub;
    th.title = timeline.headerTitle;
    th.setAttribute("data-time-kind", timeline.kind);
    th.setAttribute("data-time-spans-dates", timeline.spansDates ? "true" : "false");
    th.setAttribute("data-time-digits", String(timeline.digits));
    const lo = meta.elapsed_ns_min === null || meta.elapsed_ns_min === undefined ? 0 : meta.elapsed_ns_min;
    const hi = meta.elapsed_ns_max === null || meta.elapsed_ns_max === undefined ? 0 : meta.elapsed_ns_max;
    // wide enough for the longest timestamp and for the longest WORD of the sub-label (which wraps between words); the sub-label is set in a
    // smaller proportional face, so 0.8 ch per character is a safe width for it
    const longestWord = Math.max(...timeline.headerSub.split(/\s+/).map((word) => word.length));
    grid.timeColumnCh = Math.max(timeline.format(lo).length, timeline.format(hi).length, Math.ceil(longestWord * 0.8), 10) + 1;
    wwTpGridApplyTimeWidth(grid, false);
}

function wwTpGridUpdateStatus(grid, m) {
    if (!grid.status) return;
    const errors = wwTpDataHasErrors(grid.dataId);
    const loading = !errors && (m.total === null || wwTpDataIsLoading(grid.dataId)) && grid.columns.some((column) => column.available);
    const text = errors ? "Some data could not be loaded." : loading ? "Loading…" : "";
    if (grid.status.getAttribute("data-text") === text) return;
    grid.status.setAttribute("data-text", text);
    grid.status.replaceChildren();
    if (!text) return;
    grid.status.append(document.createTextNode(text));
    if (errors) {
        const retry = document.createElement("button");
        retry.type = "button";
        retry.className = "ww-tp-retry";
        retry.textContent = "Retry";
        grid.status.append(" ", retry);
    }
}

// ---- Read-only view of a grid, for tests and diagnostics ---------------------------------------------------------------------------------
function wwTpGridState(tableId) {
    const grid = wwTpGrids.get(tableId);
    if (!grid) return null;
    return {
        renderedRows: grid.rows.size, first: grid.first, last: grid.last, scaled: grid.scaled, virtualHeight: grid.virtualHeight,
        columns: grid.columns.length, rowHeight: WW_TP_GRID_ROW_HEIGHT, visible: grid.visible,
        total: wwTpDataTotal(grid.dataId), dataId: grid.dataId,
        range: grid.range ? { start: grid.range.start, end: grid.range.end } : null,
        shown: grid.range ? grid.range.end - grid.range.start : wwTpDataTotal(grid.dataId),
        targetRow: grid.targetRow,
    };
}

// ---- Time range and navigation (Slice S4) --------------------------------------------------------------------------------------------------
// Restrict the table to native rows [start, end), or lift the restriction (null). The rows drawn so far belong to the old interval's positions,
// so they go; the view returns to the beginning of the (new) interval -- a deterministic position after Apply and Reset. Only THIS table's grid
// changes: another table's range, rows, scroll position and requests are not touched.
function wwTpGridSetRange(tableId, range) {
    const grid = wwTpGrids.get(tableId);
    if (!grid) return false;
    const next = range ? { start: range.start, end: range.end } : null;
    const same = (!next && !grid.range) || (next && grid.range && next.start === grid.range.start && next.end === grid.range.end);
    grid.range = next;
    grid.pendingRow = null;
    grid.lastAnchor = null;
    wwTpGridClearTarget(grid);
    for (const tr of grid.rows.values()) tr.remove();
    grid.rows.clear();
    grid.first = 0;
    grid.last = -1;
    grid.version = -1;
    grid.scroll.scrollTop = 0;
    wwTpGridQueue(grid, true);
    return !same;
}

function wwTpGridRange(tableId) {
    const grid = wwTpGrids.get(tableId);
    return grid && grid.range ? { start: grid.range.start, end: grid.range.end } : null;
}

// Scroll so that native row `nativeRow` (inside the table's current rows) is at the top of the viewport where the geometry allows, and highlight it.
// Exact in the unscaled geometry (one pixel is one pixel); in the scaled geometry the inverse of the linear map is used and then corrected pixel by
// pixel, because a rounded scroll position could land one row off -- the target must end up visible. Returns true when the row is in the viewport.
function wwTpGridScrollToRow(tableId, nativeRow, options) {
    const grid = wwTpGrids.get(tableId);
    if (!grid) return false;
    // A table that has not been laid out yet (a synchronised table created in this very pass, a hidden one) cannot scroll: the row is kept and the scroll is made by
    // the render that lays it out (its spacers give the scroll area its height), so a restored anchor is never silently lost.
    if (!grid.visible) { grid.pendingRow = { row: nativeRow, options }; wwTpGridQueue(grid, true); return false; }
    const m = wwTpGridMeasure(grid);
    const position = nativeRow - m.base;
    if (m.total === null || position < 0 || position >= m.rowCount) return false;
    const maxScroll = Math.max(0, m.virtualHeight - m.viewport);
    let top;
    if (!m.scaled) {
        top = position * WW_TP_GRID_ROW_HEIGHT;
    } else {
        const span = Math.max(1, m.rowCount - m.visibleRows);
        top = Math.min(1, Math.max(0, position / span)) * maxScroll;
    }
    grid.scroll.scrollTop = Math.min(maxScroll, Math.max(0, Math.round(top)));
    for (let attempt = 0; attempt < 8; attempt += 1) {
        const first = wwTpGridTopRow(grid, m);
        if (first === position || (position > m.rowCount - m.visibleRows && first <= position)) break;   // at the top, or as near the top as the end allows
        const step = first > position ? -1 : 1;
        const before = grid.scroll.scrollTop;
        grid.scroll.scrollTop = Math.min(maxScroll, Math.max(0, before + step));
        if (grid.scroll.scrollTop === before) break;
    }
    if (!options || options.highlight !== false) grid.targetRow = nativeRow;   // Go to Time highlights its row; a restored anchor does not
    wwTpGridQueue(grid, true);
    const first = wwTpGridTopRow(grid, m);
    return position >= first && position < first + m.visibleRows;
}

// The topmost visible row of a table, for a scroll anchor that survives a change of the rows (S5b, D6): { row, elapsedNs } (row = the row's index in the
// table's store, elapsedNs = its own native timestamp offset) or null when that row's timestamp is not cached. A position only; nothing is fetched.
function wwTpGridAnchor(tableId) {
    const grid = wwTpGrids.get(tableId);
    if (!grid) return null;
    // A table that is not laid out (the Table page was left, e.g. to upload a recording) has lost its scroll position with its box, so the anchor is the one
    // last seen while the table WAS laid out (kept by every render), never "the first row".
    if (!grid.visible || grid.scroll.clientHeight === 0) return grid.lastAnchor && grid.lastAnchor.dataId === grid.dataId ? { row: grid.lastAnchor.row, elapsedNs: grid.lastAnchor.elapsedNs } : null;
    const m = wwTpGridMeasure(grid);
    if (m.total === null || m.total === 0) return null;
    const native = m.base + wwTpGridTopRow(grid, m);
    const chunk = Math.floor(native / WW_TP_DATA_CHUNK_ROWS);
    const stamps = wwTpDataTimeline(grid.dataId, chunk);
    const elapsedNs = stamps ? stamps[native - chunk * WW_TP_DATA_CHUNK_ROWS] : undefined;
    return elapsedNs === undefined ? null : { row: native, elapsedNs };
}

function wwTpGridClearTarget(grid) {
    if (grid.targetRow === null && !grid.targetEl) return;
    grid.targetRow = null;
    if (grid.targetEl) { grid.targetEl.classList.remove("ww-tp-row--target"); grid.targetEl = null; }
}

// Keep the highlight on the target row's element while that row is rendered (rows are created and removed as the window moves).
function wwTpGridMarkTarget(grid, m) {
    const el = grid.targetRow !== null ? grid.rows.get(grid.targetRow - m.base) || null : null;
    if (el === grid.targetEl) return;
    if (grid.targetEl) grid.targetEl.classList.remove("ww-tp-row--target");
    if (el) el.classList.add("ww-tp-row--target");
    grid.targetEl = el;
}

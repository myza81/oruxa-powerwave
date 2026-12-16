// Table grid (Table Page Redesign, Slice S3): the virtualised sample rows of one recording table.
//
// A classic script loaded by index.html before table-workspace.js (which creates the table containers and calls wwTpGridAttach /
// wwTpGridSetColumns / wwTpGridDetach). It reads sample data only through table-data.js and text only through table-format.js; it keeps no
// copy of a value of its own and never writes to the DOM outside the container it was attached to.
//
// Virtualisation (no third-party grid; rows AND channel columns, S5c-6 OP-F1A)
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
//   * Columns (S5c-6, OP-F1A): a table of many channels draws only the channel columns near the viewport. The LOGICAL table is unchanged: the
//     <colgroup> keeps one <col> per column and the table keeps its full width, so the scroll extent, the scrollbar and every column position are
//     exactly those of the full table; the columns left and right of the rendered run are stood for by ONE gap cell per row (and one in the header)
//     that spans them. A column scrolled out of view stays active, keeps its place and its data (the data layer still holds every selected column;
//     nothing is requested or released by a horizontal scroll). The rendered run only moves when the viewport comes within WW_TP_GRID_COL_MARGIN
//     columns of its edge (hysteresis: a slow scroll rewrites the rows once per several columns, not per column). A table whose columns all fit the run
//     draws exactly the cells it always did.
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
const WW_TP_GRID_END_RAMP_PX = 8 * WW_TP_GRID_ROW_HEIGHT;   // scaled geometry: the distance before the end of the scroll range over which the window is lifted (see wwTpGridEndLift)
const WW_TP_GRID_ENSURE_DELAY_MS = 90;
const WW_TP_GRID_CHANNEL_COLUMN_PX = 152;       // the default width of a channel column (S7: the column model, table-columns.js, may give a column another)
const WW_TP_GRID_COL_OVERSCAN_PX = 912;         // pixels of channel columns drawn beyond each edge of the viewport when the run is (re)placed (6 default columns)
const WW_TP_GRID_COL_OVERSCAN_MAX = 48;         // ... but never more than this many columns beyond the VISIBLE ones on a side (visible columns are never cut)
const WW_TP_GRID_COL_MARGIN = 1;                // the run is kept while the viewport stays at least this many columns inside it

const wwTpGrids = new Map();   // table id (recording source id) -> grid

// S7-4: a small change notification for the modules that hold state ABOUT a grid's rows and columns (the cell selection): { tableId, type } where type is
//   "columns"   the column list changed (a set change or a new order; a width change is not announced)     "range"     the table's time range changed
//   "dataId"    the table was bound to another prepared revision                                            "invalidated"  the data layer dropped the rows' store
//   "detached"  the table's grid was removed
const wwTpGridListeners = new Set();
function wwTpGridSubscribe(listener) {
    wwTpGridListeners.add(listener);
    return () => { wwTpGridListeners.delete(listener); };
}
function wwTpGridEmit(tableId, type) {
    for (const listener of Array.from(wwTpGridListeners)) {
        try {
            listener({ tableId, type });
        } catch (error) {
            console.error("Table grid listener failed", error);
        }
    }
}

function wwTpGridAttach(section, tableId) {
    if (wwTpGrids.has(tableId)) wwTpGridDetach(tableId);
    const scroll = section.querySelector(".ww-tp-table-scroll");
    const table = scroll.querySelector("table");
    const grid = {
        tableId, dataId: tableId, section, scroll, table,   // dataId: the store the rows come from (the table id, or a synchronised revision's data id)
        headerRow: table.querySelector("thead tr"),
        timeHeader: table.querySelector('thead th[data-column="timestamp"]'),
        gapHeaders: [null, null],   // the header cells that stand for the columns left / right of the rendered run
        colFirst: 0, colLast: -1,   // the rendered run of channel columns (indices into `columns`, inclusive)
        view: null,                 // the viewport the last render measured: { left, width, timeWidth }
        colgroup: table.querySelector("colgroup"),
        tbody: table.querySelector("tbody"),
        status: section.querySelector(".ww-tp-table-status"),
        columns: [],            // [{ key, colId, kind, name, available, width }] in the table's logical order (S7: the user's arrangement)
        columnsSig: "",         // the keys in order: the rows are redrawn when it changes
        setSig: "",             // the keys as a SET: only a change of the set (not of the order or a width) needs data and shows the loading state
        widthSig: "",
        offsets: new Float64Array(1),   // S7: cumulative channel-column offsets (px, from the channel columns' own origin), length columns + 1
        timePx: null,           // the Timestamp column's width when the user set one (null = the width computed from the longest timestamp)
        sel: null,              // S7-4: the cell selection to paint { r0, r1, c0, c1, activeRow, activeCol, version } (native rows; logical columns, -1 = Timestamp), or null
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
    wwTpGridEmit(tableId, "detached");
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
    grid.sel = null;
    wwTpGridEmit(tableId, "dataId");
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
        calculatedChannelId: column.calculatedChannelId || null,       // S8: a calculated column is identified by its id
        header: column.header || null,        // the column's header cell, made and kept by table-workspace.js; the grid decides which of them are in the DOM
        colId: column.sourceId ? wwTpDataSyncColumnId(column.sourceId, column.kind, column.name, column.calculatedChannelId)
            : wwTpDataColumnId(column.kind, column.name, column.calculatedChannelId),
        // every column is retrievable since S8 (a calculated result that is not usable says so in its cells, per column) -- except one that cannot even be asked for: a calculated
        // column without its calculated channel's id is never requested and says so
        available: !(column.origin === "calculated" && !column.calculatedChannelId),
        width: wwTpGridClampWidth(column.width),   // S7: the column's logical width in px (the column model's, table-columns.js)
    }));
    grid.columns.forEach((column, i) => { column.aria = ' aria-colindex="' + (i + 2) + '"'; });   // the timestamp column is column 1
    grid.table.setAttribute("aria-colcount", String(grid.columns.length + 1));
    const sig = grid.columns.map((column) => column.key).join("\u0001");
    const setSig = grid.columns.map((column) => column.key).sort().join("\u0001");
    const widthSig = grid.columns.map((column) => column.width).join(",");
    const changed = sig !== grid.columnsSig;
    const setChanged = setSig !== grid.setSig;
    const widthsChanged = widthSig !== grid.widthSig;
    grid.columnsSig = sig;
    grid.setSig = setSig;
    grid.widthSig = widthSig;
    wwTpGridBuildOffsets(grid);
    if (changed) grid.colLast = -1;                    // other columns (or the same in another order): the rendered run is placed again
    wwTpGridUpdateWindow(grid);                        // (the header cells are in the DOM before this call returns)
    if (changed || widthsChanged) {
        wwTpGridSyncColgroup(grid);
        if (changed) grid.tbody.querySelectorAll(".ww-tp-spacer td[colspan], .ww-tp-row--empty td[colspan]").forEach((td) => td.setAttribute("colspan", String(grid.columns.length + 1)));
        if (setChanged) grid.section.setAttribute("data-state", "loading");   // until the next render has looked at what the new columns still need
        // a reorder or a width change needs no data: the rows are redrawn from the cache and the data layer is asked only on the throttled path
        wwTpGridQueue(grid, setChanged);
    }
    if (changed) wwTpGridEmit(tableId, "columns");
}

// ---- Column geometry (S7-1) ----------------------------------------------------------------------------------------------------------
// Every channel column has its own width. offsets[i] is where column i starts, measured from the channel columns' own origin (the right edge of the frozen
// Timestamp column), and offsets[count] is their total width: the scroll extent, the visible-column lookup, the gap cells (a colspan over fixed <col>s adds up to
// the real sum) and the pointer hit-tests of the interaction modules all read this one array, never the DOM.
function wwTpGridClampWidth(px) {
    const value = Number(px);
    if (!Number.isFinite(value) || value <= 0) return WW_TP_GRID_CHANNEL_COLUMN_PX;
    return value;
}

function wwTpGridBuildOffsets(grid) {
    const count = grid.columns.length;
    const offsets = new Float64Array(count + 1);
    for (let i = 0; i < count; i += 1) offsets[i + 1] = offsets[i] + grid.columns[i].width;
    grid.offsets = offsets;
}

// The largest column index i in [0, count - 1] with offsets[i] <= x (0 when x is before the first column).
function wwTpGridColumnAtOrBefore(offsets, count, x) {
    let low = 0;
    let high = count - 1;
    while (low < high) {
        const middle = (low + high + 1) >> 1;
        if (offsets[middle] <= x) low = middle; else high = middle - 1;
    }
    return low;
}

// The largest column index i in [0, count - 1] with offsets[i] < x (0 when there is none).
function wwTpGridColumnBefore(offsets, count, x) {
    let low = 0;
    let high = count - 1;
    while (low < high) {
        const middle = (low + high + 1) >> 1;
        if (offsets[middle] < x) low = middle; else high = middle - 1;
    }
    return low;
}

function wwTpGridSyncColgroup(grid) {
    const cols = [];
    const time = document.createElement("col");
    time.className = "ww-tp-colgroup-time";
    cols.push(time);
    for (let i = 0; i < grid.columns.length; i += 1) {
        const col = document.createElement("col");
        col.style.width = grid.columns[i].width + "px";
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
    const timeKey = grid.timePx ? "px" + grid.timePx : "ch" + chars;
    if (force || time.getAttribute("data-time-key") !== timeKey) {
        time.setAttribute("data-time-key", timeKey);
        time.setAttribute("data-ch", String(chars));
        time.style.width = grid.timePx ? grid.timePx + "px" : "calc(" + chars + "ch + 24px)";
    }
    // fixed table layout needs the table's own width: the Timestamp column plus the sum of the channel column widths (the min-width keeps it at least the container wide)
    const total = grid.offsets[grid.columns.length];
    grid.table.style.width = grid.timePx ? grid.timePx + total + "px" : "calc(" + chars + "ch + 24px + " + total + "px)";
}

// S7-2: one column's width changed (a drag, a keyboard step, an auto-fit). Only that column's <col>, the table width and the offsets change; no cell is
// rewritten and nothing is requested -- the cell text does not depend on a width, and the rendered run is re-placed by the render this queues (rows are
// redrawn only if the run moved).
function wwTpGridSetColumnWidth(tableId, key, px) {
    const grid = wwTpGrids.get(tableId);
    if (!grid) return false;
    const index = grid.columns.findIndex((column) => column.key === key);
    if (index < 0) return false;
    const width = wwTpGridClampWidth(px);
    if (grid.columns[index].width === width) return false;
    grid.columns[index].width = width;
    grid.widthSig = grid.columns.map((column) => column.width).join(",");
    wwTpGridBuildOffsets(grid);
    const col = grid.colgroup.children[index + 1];
    if (col) col.style.width = width + "px";
    wwTpGridApplyTimeWidth(grid, false);
    wwTpGridQueue(grid, false);
    return true;
}

// S7-2: the Timestamp column's own width (px), or null for the width computed from the table's timestamps.
function wwTpGridSetTimeWidth(tableId, px) {
    const grid = wwTpGrids.get(tableId);
    if (!grid) return false;
    const next = px === null || px === undefined ? null : wwTpGridClampWidth(px);
    if (grid.timePx === next) return false;
    grid.timePx = next;
    wwTpGridApplyTimeWidth(grid, true);
    wwTpGridQueue(grid, false);
    return true;
}

// ---- Column window (S5c-6, OP-F1A) ---------------------------------------------------------------------------------------------------
// The run of channel columns to draw: the ones the viewport shows plus WW_TP_GRID_COL_OVERSCAN either side, kept as it is while the viewport stays
// inside it (with a margin). The Timestamp column is frozen at the left edge, so a channel column k occupies x = timeWidth + k * width in the table
// and is visible while that lies inside [scrollLeft + timeWidth, scrollLeft + clientWidth).
// `measure` is true only in the render pass, which reads the layout anyway; a change of columns (made inside a click handler, with the layout possibly dirty)
// places the run from the viewport the last render measured instead, so it never forces a layout of its own -- the render it queues corrects the run if the
// viewport has moved since.
function wwTpGridUpdateWindow(grid, measure) {
    const count = grid.columns.length;
    let first = 0;
    let last = count - 1;
    if (measure) grid.view = { left: Math.max(0, grid.scroll.scrollLeft), width: grid.scroll.clientWidth || 0, timeWidth: grid.timeHeader ? grid.timeHeader.offsetWidth : 0 };
    if (count > 0) {
        const offsets = grid.offsets;
        const view = grid.view || { left: 0, width: 0, timeWidth: 0 };
        const timeWidth = view.timeWidth;
        const left = view.left;
        const width = view.width || 1200;                   // not laid out yet: a typical viewport (the run is placed again at the first layout)
        const right = left + width - timeWidth;             // the channel columns' own coordinates: [left, right) is what the viewport shows of them
        const visibleFirst = wwTpGridColumnAtOrBefore(offsets, count, left);
        const visibleLast = Math.max(visibleFirst, wwTpGridColumnBefore(offsets, count, right));
        const keep = grid.colLast >= grid.colFirst && grid.colLast < count
            && grid.colFirst <= Math.max(0, visibleFirst - WW_TP_GRID_COL_MARGIN) && grid.colLast >= Math.min(count - 1, visibleLast + WW_TP_GRID_COL_MARGIN);
        if (keep) {
            first = grid.colFirst;
            last = grid.colLast;
        } else {
            // a pixel overscan (the columns within WW_TP_GRID_COL_OVERSCAN_PX of the viewport), bounded to WW_TP_GRID_COL_OVERSCAN_MAX columns beyond the visible ones
            // on each side so a table of narrow columns cannot draw hundreds of cells per row; the visible columns themselves are never cut
            first = Math.max(wwTpGridColumnAtOrBefore(offsets, count, left - WW_TP_GRID_COL_OVERSCAN_PX), visibleFirst - WW_TP_GRID_COL_OVERSCAN_MAX, 0);
            last = Math.min(wwTpGridColumnBefore(offsets, count, right + WW_TP_GRID_COL_OVERSCAN_PX), visibleLast + WW_TP_GRID_COL_OVERSCAN_MAX, count - 1);
            first = Math.min(first, visibleFirst);
            last = Math.max(last, visibleLast);
        }
    }
    const moved = first !== grid.colFirst || last !== grid.colLast;
    grid.colFirst = first;
    grid.colLast = last;
    wwTpGridSyncHeader(grid);
    return moved;
}

// The header row: the Timestamp header, one gap cell for the columns left of the run, the run's own headers, one gap cell for the columns right of it.
function wwTpGridGapHeader(grid, side, span) {
    let th = grid.gapHeaders[side];
    if (!th) {
        th = document.createElement("th");
        th.className = "ww-tp-col ww-tp-col--gap";
        th.setAttribute("aria-hidden", "true");
        grid.gapHeaders[side] = th;
    }
    if (th.getAttribute("colspan") !== String(span)) th.setAttribute("colspan", String(span));
    return th;
}

function wwTpGridSyncHeader(grid) {
    const count = grid.columns.length;
    const wanted = [];
    if (grid.timeHeader) wanted.push(grid.timeHeader);
    const partial = count > 0 && (grid.colFirst > 0 || grid.colLast < count - 1);
    if (grid.timeHeader) { if (partial) grid.timeHeader.setAttribute("aria-colindex", "1"); else grid.timeHeader.removeAttribute("aria-colindex"); }
    if (grid.colFirst > 0) wanted.push(wwTpGridGapHeader(grid, 0, grid.colFirst));
    for (let i = grid.colFirst; i <= grid.colLast; i += 1) {
        const th = grid.columns[i].header;
        if (!th) continue;
        if (partial) th.setAttribute("aria-colindex", String(i + 2)); else th.removeAttribute("aria-colindex");
        wanted.push(th);
    }
    if (count > 0 && grid.colLast < count - 1) wanted.push(wwTpGridGapHeader(grid, 1, count - 1 - grid.colLast));
    const current = grid.headerRow.children;
    let same = current.length === wanted.length;
    for (let i = 0; same && i < wanted.length; i += 1) if (current[i] !== wanted[i]) same = false;
    if (!same) grid.headerRow.replaceChildren(...wanted);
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
        grid.sel = null;
        wwTpGridEmit(grid.tableId, "invalidated");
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

// The first row at the top of the viewport for a scroll position (a pure function of the measures and the position: the render, the timestamp anchor and Go to
// Time all read it, so the forward map and its inverse cannot disagree).
function wwTpGridMappedRow(m, scrollTop) {
    if (!m.scaled) return Math.min(Math.max(0, m.rowCount - 1), Math.floor(scrollTop / WW_TP_GRID_ROW_HEIGHT));
    const maxScroll = Math.max(1, m.virtualHeight - m.viewport);
    const fraction = Math.min(1, Math.max(0, scrollTop / maxScroll));
    return Math.round(fraction * Math.max(0, m.rowCount - m.visibleRows));
}

function wwTpGridTopRow(grid, m) {
    return wwTpGridMappedRow(m, grid.scroll.scrollTop);
}

// Scaled geometry only. The window of ceil(viewport / row height) rows that ends at the final row is taller than the viewport by `overshoot` (0 .. 21 px), so with
// the first row of the window at the top edge the final row would end below the extent (S5c-6, finding F-1: the final row only partly visible, the extent growing at
// every gesture at the end). Over the last WW_TP_GRID_END_RAMP_PX of the scroll range the window is therefore lifted by up to `overshoot`, continuously: at the end of
// the range the final row ends exactly at the end of the extent, and nowhere does a drawn row lie beyond it. Elsewhere the window is aligned to the top edge as before.
function wwTpGridEndLift(m, scrollTop) {
    if (!m.scaled) return 0;
    const maxScroll = Math.max(1, m.virtualHeight - m.viewport);
    const overshoot = m.visibleRows * WW_TP_GRID_ROW_HEIGHT - m.viewport;
    return overshoot * Math.min(1, Math.max(0, 1 - (maxScroll - scrollTop) / WW_TP_GRID_END_RAMP_PX));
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
    wwTpGridUpdateWindow(grid, true);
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
    let end = Math.min(m.rowCount - 1, top + m.visibleRows + WW_TP_GRID_OVERSCAN_ROWS);

    // Where the first rendered row sits inside the tbody. Exact when unscaled; when scaled the window rides along with the scroll position (lifted over the last
    // stretch of the range, see wwTpGridEndLift).
    let offset = m.scaled ? grid.scroll.scrollTop - wwTpGridEndLift(m, grid.scroll.scrollTop) - (top - start) * WW_TP_GRID_ROW_HEIGHT : start * WW_TP_GRID_ROW_HEIGHT;
    if (offset < 0) {
        const drop = Math.ceil(-offset / WW_TP_GRID_ROW_HEIGHT);
        start += drop;
        offset += drop * WW_TP_GRID_ROW_HEIGHT;
    }
    if (m.scaled) {
        // The spacers and the rows add up to the extent exactly: whole pixels, and no row that would end beyond it (an overscan row below the last visible one has no
        // room at the end of the range, and a row beyond the extent made the scroll height grow at every gesture there).
        offset = Math.round(offset);
        end = Math.min(end, start + Math.floor((m.virtualHeight - offset) / WW_TP_GRID_ROW_HEIGHT) - 1);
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
    wwTpDataEnsure(grid.dataId, columns.map((column) => ({ id: column.colId, kind: column.kind, name: column.name, sourceId: column.sourceId, calculatedChannelId: column.calculatedChannelId })),
        grid.want.start, grid.want.end);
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
    const signature = grid.columnsSig + "|" + wwTpDataVersion(grid.dataId) + "|" + grid.timeGen + "|" + grid.colFirst + "," + grid.colLast;
    const partial = count > 0 && (grid.colFirst > 0 || grid.colLast < count - 1);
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
    const sel = grid.sel;
    for (let index = start; index <= end; index += 1) {
        const tr = grid.rows.get(index);
        const native = m.base + index;
        const selected = sel !== null && native >= sel.r0 && native <= sel.r1;      // S7-4: only the rows of the selection carry its version, so no other row is ever rewritten for it
        const rowSignature = selected ? signature + "|s" + sel.version : signature;
        if (tr.__sig === rowSignature) continue;
        const chunk = Math.floor(native / WW_TP_DATA_CHUNK_ROWS);
        const within = native - chunk * WW_TP_DATA_CHUNK_ROWS;
        const stamps = formatter ? wwTpDataTimeline(grid.dataId, chunk) : undefined;
        const timeAria = partial ? ' aria-colindex="1"' : "";
        const timeSel = selected && sel.c0 <= -1 ? wwTpGridSelClasses(sel, native, -1) : "";
        let html = stamps && stamps[within] !== undefined
            ? '<td class="ww-tp-cell ww-tp-cell--time' + timeSel + '"' + timeAria + ">" + formatter.format(stamps[within]) + "</td>"
            : '<td class="ww-tp-cell ww-tp-cell--time ww-tp-cell--loading' + timeSel + '"' + timeAria + "></td>";
        if (grid.colFirst > 0) html += '<td class="ww-tp-gap" colspan="' + grid.colFirst + '" aria-hidden="true"></td>';
        for (let c = grid.colFirst; c <= grid.colLast; c += 1) {
            const cell = wwTpGridCellHtml(grid.columns[c], chunkOf(grid.columns[c].colId, chunk), within, partial ? grid.columns[c].aria : "");
            html += selected && c >= sel.c0 && c <= sel.c1 ? cell.replace('class="', 'class="' + wwTpGridSelClasses(sel, native, c).trimStart() + " ") : cell;
        }
        if (count > 0 && grid.colLast < count - 1) html += '<td class="ww-tp-gap" colspan="' + (count - 1 - grid.colLast) + '" aria-hidden="true"></td>';
        tr.innerHTML = html;
        tr.__sig = rowSignature;
    }
}

// S7-4: the classes a cell of the selection carries -- the selection tint, an edge class on the rectangle's border (one outline round the whole rectangle) and the
// active cell. `c` is the logical column (-1 = the Timestamp column).
function wwTpGridSelClasses(sel, native, c) {
    let cls = " ww-tp-sel";
    if (native === sel.r0) cls += " ww-tp-sel-t";
    if (native === sel.r1) cls += " ww-tp-sel-b";
    if (c === sel.c0) cls += " ww-tp-sel-l";
    if (c === sel.c1) cls += " ww-tp-sel-r";
    if (native === sel.activeRow && c === sel.activeCol) cls += " ww-tp-sel-active";
    // S7 UAT-001: the rectangle of ONE cell is that cell; only then does the active cell's own outline show (a larger rectangle has one outer border).
    if (sel.r0 === sel.r1 && sel.c0 === sel.c1) cls += " ww-tp-sel-single";
    return cls;
}

// Paint (or, with null, stop painting) a cell selection. Only the rendered rows of the old and the new rectangle are redrawn; the selection itself lives in
// table-cell-selection.js (a logical rectangle: the DOM is never its authority) and is handed over in native rows and logical column indices.
function wwTpGridSetSelection(tableId, sel) {
    const grid = wwTpGrids.get(tableId);
    if (!grid) return false;
    const previous = grid.sel;
    grid.sel = sel ? { r0: sel.r0, r1: sel.r1, c0: sel.c0, c1: sel.c1, activeRow: sel.activeRow, activeCol: sel.activeCol, version: sel.version } : null;
    const touched = (native) => (previous && native >= previous.r0 && native <= previous.r1) || (grid.sel && native >= grid.sel.r0 && native <= grid.sel.r1);
    for (const tr of grid.rows.values()) if (touched(Number(tr.getAttribute("data-row")))) tr.__sig = null;
    wwTpGridQueue(grid, false);
    return true;
}

// Scroll the least that shows native row `nativeRow` completely; true when it is (now) in the viewport. A position only: nothing is requested here.
function wwTpGridRevealRow(tableId, nativeRow) {
    const grid = wwTpGrids.get(tableId);
    if (!grid || !grid.visible) return false;
    const m = wwTpGridMeasure(grid);
    const position = nativeRow - m.base;
    if (m.total === null || position < 0 || position >= m.rowCount) return false;
    const top = wwTpGridTopRow(grid, m);
    if (position < top) wwTpGridScrollToRow(tableId, nativeRow, { highlight: false });
    else if (position >= top + m.visibleRows - 1) wwTpGridScrollToRow(tableId, Math.max(m.base, nativeRow - (m.visibleRows - 2)), { highlight: false });
    return true;
}

// The native row of a rendered row element's index, and the rows now in the DOM -- for the pointer hit-test of the selection module.
function wwTpGridRenderedRows(tableId) {
    const grid = wwTpGrids.get(tableId);
    return grid ? Array.from(grid.rows.values(), (tr) => Number(tr.getAttribute("data-row"))).sort((a, b) => a - b) : [];
}

// The first and the last row the viewport shows (native indices), or null before the first layout.
function wwTpGridVisibleRows(tableId) {
    const grid = wwTpGrids.get(tableId);
    if (!grid || !grid.visible) return null;
    const m = wwTpGridMeasure(grid);
    if (m.total === null || m.total === 0) return null;
    const first = wwTpGridTopRow(grid, m);
    return { first: m.base + first, last: m.base + Math.min(m.rowCount - 1, first + m.visibleRows - 1), base: m.base, count: m.rowCount, pageRows: m.visibleRows };
}

// S8: the cell of a calculated column whose result may not be shown as values (the backend said so for this chunk): stale (S8-O5: never presented as current values),
// pending, or unavailable. Never a number, never zero.
const WW_TP_GRID_CALC_STATE_TEXT = Object.freeze({ stale: "Stale \u2014 recalculation required", pending: "Calculating\u2026", unavailable: "Unavailable" });
const WW_TP_GRID_CALC_REASON_TEXT = Object.freeze({
    calculated_channel_not_found: "The calculated channel no longer exists.",
    reference_recording_mismatch: "This result belongs to the table of its reference recording.",
    reference_recording_not_participating: "The reference recording of this result is not part of this table.",
    timing_incompatible: "The input recordings of this result no longer have compatible sample times.",
    reference_axis_mismatch: "This result no longer shares its reference recording's sample times.",
    physical_calibration_invalid: "The calibration of an input recording is invalid.",
    calibration_provenance_blocked: "The calibration provenance of this result cannot be established.",
    result_revision_changed: "This result changed.",
    stale_calculation: "The nominal frequency changed after this result was calculated.",
});
function wwTpGridCalcStateTitle(state, reason, message) {
    return (WW_TP_GRID_CALC_REASON_TEXT[reason] || message || "") + (state === "stale" ? " Create a new calculated channel to use the current frequency." : "");
}

function wwTpGridCellHtml(column, entry, within, aria) {
    if (entry && entry.unavailable) {
        const state = entry.unavailable;
        const text = WW_TP_GRID_CALC_STATE_TEXT[state] || WW_TP_GRID_CALC_STATE_TEXT.unavailable;
        const title = wwTpGridCalcStateTitle(state, entry.reason, entry.message);
        return '<td class="ww-tp-cell ww-tp-cell--' + (state === "stale" ? "stale" : state === "pending" ? "pending" : "unavailable") + '" data-calc-state="' + escapeHtml(state) + '"' + aria +
            (title ? ' title="' + escapeHtml(title) + '"' : "") + ">" + text + "</td>";
    }
    if (!column.available) return '<td class="ww-tp-cell ww-tp-cell--unavailable"' + aria + ' title="This calculated channel cannot be retrieved: it carries no identity">Unavailable</td>';
    if (entry === "error") return '<td class="ww-tp-cell ww-tp-cell--error"' + aria + ' title="This part of the data could not be loaded">Unavailable</td>';
    if (!entry) return '<td class="ww-tp-cell ww-tp-cell--loading"' + aria + "></td>";
    const state = entry.exc ? entry.exc.get(within) : undefined;
    const value = entry.values[within];
    if (value === undefined) return '<td class="ww-tp-cell"' + aria + "></td>";      // beyond the chunk's last native row: nothing to show, nothing to invent
    const shown = wwTpFmtValue(value, state);
    if (shown.state) {
        const title = wwTpFmtStateTitle(shown.state);
        return '<td class="ww-tp-cell ww-tp-cell--' + (shown.state === "missing" ? "missing" : "invalid") + '"' + aria + (title ? ' title="' + title + '"' : "") + ">" + shown.text + "</td>";
    }
    return '<td class="ww-tp-cell ww-tp-cell--num"' + aria + ">" + shown.text + "</td>";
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
    const notSupported = errors && typeof wwTpDataNotSupported === "function" ? wwTpDataNotSupported(grid.dataId) : null;      // D3-S3: no retry can help
    const text = notSupported || (errors ? "Some data could not be loaded." : loading ? "Loading…" : "");
    if (grid.status.getAttribute("data-text") === text) return;
    grid.status.setAttribute("data-text", text);
    grid.status.replaceChildren();
    if (!text) return;
    grid.status.append(document.createTextNode(text));
    if (errors && !notSupported) {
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
        columns: grid.columns.length, renderedColumns: Math.max(0, grid.colLast - grid.colFirst + 1), columnRun: { first: grid.colFirst, last: grid.colLast },
        renderedHeaders: grid.headerRow.querySelectorAll("th.ww-tp-col--channel").length,
        renderedCells: grid.tbody.querySelectorAll("td.ww-tp-cell").length, rowHeight: WW_TP_GRID_ROW_HEIGHT, visible: grid.visible,
        total: wwTpDataTotal(grid.dataId), dataId: grid.dataId,
        range: grid.range ? { start: grid.range.start, end: grid.range.end } : null,
        shown: grid.range ? grid.range.end - grid.range.start : wwTpDataTotal(grid.dataId),
        targetRow: grid.targetRow,
        widths: grid.columns.map((column) => column.width), totalColumnsPx: grid.offsets[grid.columns.length], timePx: grid.timePx,
        timeWidth: grid.timeHeader ? grid.timeHeader.offsetWidth : 0, selection: grid.sel ? { ...grid.sel } : null,
    };
}

// ---- Column geometry for the interaction modules (S7) ----------------------------------------------------------------------------------
// Arithmetic on the logical geometry, never on the DOM (a column outside the rendered run has no cell). `clientX` is a viewport x coordinate.
// -> { time: true } over the frozen Timestamp column, { index } over a channel column (index = null past the last), or null when the grid is unknown.
function wwTpGridColumnAtClientX(tableId, clientX) {
    const grid = wwTpGrids.get(tableId);
    if (!grid) return null;
    const rect = grid.scroll.getBoundingClientRect();
    const timeWidth = grid.timeHeader ? grid.timeHeader.offsetWidth : 0;
    const x = clientX - rect.left;
    if (x < timeWidth) return { time: true };
    const count = grid.columns.length;
    if (count === 0) return { index: null };
    const channelX = x - timeWidth + grid.scroll.scrollLeft;
    if (channelX >= grid.offsets[count]) return { index: null };
    return { index: wwTpGridColumnAtOrBefore(grid.offsets, count, Math.max(0, channelX)) };
}

// The viewport x range [left, right) of channel column `index` (null when it has no logical place); it may lie outside the viewport.
function wwTpGridColumnClientRange(tableId, index) {
    const grid = wwTpGrids.get(tableId);
    if (!grid || index < 0 || index >= grid.columns.length) return null;
    const rect = grid.scroll.getBoundingClientRect();
    const timeWidth = grid.timeHeader ? grid.timeHeader.offsetWidth : 0;
    const origin = rect.left + timeWidth - grid.scroll.scrollLeft;
    return { left: origin + grid.offsets[index], right: origin + grid.offsets[index + 1] };
}

// Scroll horizontally the least that shows channel column `index` completely (a column wider than the room is aligned to its left edge) and place the rendered
// run for it at once, so its header cell is in the DOM when this returns (keyboard focus needs it).
function wwTpGridRevealColumn(tableId, index) {
    const grid = wwTpGrids.get(tableId);
    if (!grid || index < 0 || index >= grid.columns.length) return false;
    const timeWidth = grid.timeHeader ? grid.timeHeader.offsetWidth : 0;
    const room = Math.max(1, grid.scroll.clientWidth - timeWidth);
    const start = grid.offsets[index];
    const end = grid.offsets[index + 1];
    const left = grid.scroll.scrollLeft;
    if (start < left) grid.scroll.scrollLeft = start;
    else if (end > left + room) grid.scroll.scrollLeft = Math.min(start, end - room);
    wwTpGridUpdateWindow(grid, true);
    wwTpGridQueue(grid, false);
    return true;
}

// What the interaction modules need to know about one column: its place, its data-layer ids and its current width. A copy; null for an unknown column.
function wwTpGridColumnDetails(tableId, key) {
    const grid = wwTpGrids.get(tableId);
    if (!grid) return null;
    const index = grid.columns.findIndex((column) => column.key === key);
    if (index < 0) return null;
    const column = grid.columns[index];
    return { index, key, colId: column.colId, dataId: grid.dataId, kind: column.kind, name: column.name, available: column.available, width: column.width, count: grid.columns.length,
        calculatedChannelId: column.calculatedChannelId };
}

// The header cell of a column when it is in the DOM (null when the column is outside the rendered run).
function wwTpGridHeaderOf(tableId, key) {
    const grid = wwTpGrids.get(tableId);
    const column = grid && grid.columns.find((candidate) => candidate.key === key);
    return column && column.header && column.header.isConnected ? column.header : null;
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
    grid.sel = null;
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
    wwTpGridEmit(tableId, "range");
    return !same;
}

// The table's complete LOGICAL column list in order -- not the run of columns currently in the DOM (OP-F1A draws only that run). Used by the per-table export,
// which must contain every active column whether or not it is near the viewport. A copy: a caller cannot change the grid through it.
function wwTpGridLogicalColumns(tableId) {
    const grid = wwTpGrids.get(tableId);
    return grid ? grid.columns.map((column) => ({ key: column.key, kind: column.kind, name: column.name, sourceId: column.sourceId, available: column.available,
        calculatedChannelId: column.calculatedChannelId })) : [];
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
    if (!m.scaled) {
        grid.scroll.scrollTop = Math.min(maxScroll, Math.max(0, Math.round(position * WW_TP_GRID_ROW_HEIGHT)));
        for (let attempt = 0; attempt < 8; attempt += 1) {
            const first = wwTpGridTopRow(grid, m);
            if (first === position || (position > m.rowCount - m.visibleRows && first <= position)) break;   // at the top, or as near the top as the end allows
            const step = first > position ? -1 : 1;
            const before = grid.scroll.scrollTop;
            grid.scroll.scrollTop = Math.min(maxScroll, Math.max(0, before + step));
            if (grid.scroll.scrollTop === before) break;
        }
    } else {
        // The inverse of the forward map wwTpGridMappedRow, exactly: the smallest whole scroll position whose first row is the target (the map is monotonic), or the
        // end of the range when no position reaches it (the last rows share the final window). Over the last stretch of the range the window is lifted, so a row
        // at the top edge would be partly under the header: Go to Time (which highlights its target) then places the target as the SECOND row, completely visible;
        // a restored anchor (no highlight) keeps its row at the top, so restoring it again is a fixed point.
        const smallest = (target) => {
            let low = 0;
            let high = Math.floor(maxScroll);
            if (wwTpGridMappedRow(m, high) < target) return high;
            while (low < high) {
                const middle = Math.floor((low + high) / 2);
                if (wwTpGridMappedRow(m, middle) >= target) high = middle; else low = middle + 1;
            }
            return low;
        };
        let at = smallest(position);
        if (position > 0 && (!options || options.highlight !== false) && wwTpGridEndLift(m, at) >= 1) at = smallest(position - 1);
        grid.scroll.scrollTop = at;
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

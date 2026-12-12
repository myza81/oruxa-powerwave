// Table cell selection (Table Page Redesign, Slice S7-4): a spreadsheet-like selection of cells in ONE table at a time -- a single cell or a rectangle -- by mouse, by
// Shift-click and by keyboard, across the vertically and horizontally virtualised grid.
//
// A classic script loaded by index.html after table-column-interact.js and before table-workspace.js. The selection is a LOGICAL rectangle and the DOM is never its
// authority:
//     { tableId, dataId, anchor: { row, key }, active: { row, key } }
// `row` is the NATIVE row index of the table's store (what tr[data-row] carries and the data layer caches by, inside the table's applied range) and `key` is the stable
// column identity (the catalogue's signal key, or "timestamp" for the frozen Timestamp column). The rectangle between the two endpoints is resolved against the table's
// CURRENT logical column order each time it is used. The grid paints it (wwTpGridSetSelection) by rewriting only the rendered rows of the rectangle, so a cell that
// scrolls out of the viewport loses its class with its row and a cell that scrolls in gets it from the same description -- in the exact and in the scaled vertical
// geometry alike. Nothing here requests data.
//
// Lifecycle (DEC-221 Amendment 24, O-6). The selection is CLEARED when its logical meaning can no longer be guaranteed: the column list changed (a channel added or
// removed, a reorder), the table's time range was applied or reset, the table was bound to another prepared revision, the data layer dropped the rows' store (a material
// data or timing revision), the table or its recording went, another table received a selection, or the workspace was reset. It is PRESERVED through scrolling, column
// width changes, Go to Time (which only scrolls) and Table / Waveform navigation (the page's tables are not destroyed).
//
// Keyboard (entered explicitly, so the arrow keys keep scrolling natively until then). Click a cell, or press Enter / Space on the focused grid region, to start. Then:
// arrows move the active cell, Shift+arrows extend the rectangle, Home / End the first / last column, Ctrl+Home / Ctrl+End the first / last cell of the table, PageUp /
// PageDown a screen, Escape clears (and returns the arrows to scrolling), the context-menu key / Shift+F10 opens the copy menu. Ctrl/Cmd+C is the browser's copy event
// (table-clipboard.js). Ctrl+A is NOT bound: a "whole table" selection of millions of cells is not offered. Shortcuts act only while the grid region itself has focus,
// never in an input, a dialog, a menu or any other control.

const WW_TP_CS_EDGE_PX = 28;           // the distance from the grid region's edge within which a drag scrolls it
const WW_TP_CS_MAX_STEP = 36;          // px per frame at the very edge
const WW_TP_CS_ACCELERATION = 20;      // the step grows by this much per second the pointer is held at an edge (capped at 40 times), so a drag can cross a table of
                                       // hundreds of thousands of rows -- in the scaled geometry one scroll pixel is a twentieth of a row
const WW_TP_CS_TIME = "timestamp";

const wwTpCs = {
    sel: null,           // { tableId, dataId, anchor: { row, key }, active: { row, key }, version }
    version: 0,
    drag: null,          // { tableId, pointerId, clientX, clientY, frame }
    listeners: new Set(),
};

function wwTpCsSubscribe(listener) {
    wwTpCs.listeners.add(listener);
    return () => { wwTpCs.listeners.delete(listener); };
}

function wwTpCsNotify(event) {
    for (const listener of Array.from(wwTpCs.listeners)) {
        try {
            listener(event);
        } catch (error) {
            console.error("Table selection listener failed", error);
        }
    }
}

// ---- Logical columns -----------------------------------------------------------------------------------------------------------------
// logical index: -1 = the Timestamp column, 0.. = the channel columns in the table's current order
function wwTpCsKeys(tableId) {
    return wwTpGridLogicalColumns(tableId).map((column) => column.key);
}

function wwTpCsIndexOf(tableId, key, keys) {
    if (key === WW_TP_CS_TIME) return -1;
    const at = (keys || wwTpCsKeys(tableId)).indexOf(key);
    return at < 0 ? null : at;
}

function wwTpCsKeyAt(keys, index) {
    return index < 0 ? WW_TP_CS_TIME : keys[index];
}

// ---- The rectangle -------------------------------------------------------------------------------------------------------------------
// -> { tableId, dataId, r0, r1, c0, c1, keys: [column keys left to right, "timestamp" first when included], rows, columns, cells } or null when it cannot be resolved
// (a column of the selection no longer exists).
function wwTpCsRect() {
    const sel = wwTpCs.sel;
    if (!sel) return null;
    const all = wwTpCsKeys(sel.tableId);
    const a = wwTpCsIndexOf(sel.tableId, sel.anchor.key, all);
    const b = wwTpCsIndexOf(sel.tableId, sel.active.key, all);
    if (a === null || b === null) return null;
    const c0 = Math.min(a, b);
    const c1 = Math.max(a, b);
    const keys = [];
    for (let c = c0; c <= c1; c += 1) keys.push(wwTpCsKeyAt(all, c));
    const r0 = Math.min(sel.anchor.row, sel.active.row);
    const r1 = Math.max(sel.anchor.row, sel.active.row);
    const rows = r1 - r0 + 1;
    return { tableId: sel.tableId, dataId: sel.dataId, r0, r1, c0, c1, keys, rows, columns: keys.length, cells: rows * keys.length, activeRow: sel.active.row, activeCol: wwTpCsIndexOf(sel.tableId, sel.active.key, all) };
}

// ---- Setting and clearing -------------------------------------------------------------------------------------------------------------
function wwTpCsSummaryEl(tableId) {
    const section = document.querySelector('#wwTpWorkspace > section.ww-tp-table[data-table-id="' + CSS.escape(tableId) + '"]');
    if (!section) return null;
    let el = section.querySelector(".ww-tp-sel-summary");
    if (!el) {
        const head = section.querySelector(".ww-tp-table-head");
        if (!head) return null;
        el = document.createElement("span");
        el.className = "ww-tp-sel-summary";
        el.hidden = true;
        const count = head.querySelector(".ww-tp-table-count");
        if (count) head.insertBefore(el, count); else head.appendChild(el);
    }
    return el;
}

function wwTpCsSummaryText(rect) {
    return rect.rows.toLocaleString("en-US") + (rect.rows === 1 ? " row" : " rows") + " × " + rect.columns.toLocaleString("en-US") + (rect.columns === 1 ? " column" : " columns");
}

function wwTpCsRender() {
    const sel = wwTpCs.sel;
    const rect = sel ? wwTpCsRect() : null;
    if (sel && !rect) { wwTpCsClear("columns"); return; }
    if (sel) {
        wwTpGridSetSelection(sel.tableId, { r0: rect.r0, r1: rect.r1, c0: rect.c0, c1: rect.c1, activeRow: rect.activeRow, activeCol: rect.activeCol, version: sel.version });
        const el = wwTpCsSummaryEl(sel.tableId);
        if (el) { el.textContent = wwTpCsSummaryText(rect); el.hidden = false; }
    }
}

function wwTpCsSet(tableId, anchor, active, options) {
    const dataId = wwTpGridDataId(tableId);
    const previous = wwTpCs.sel;
    if (previous && previous.tableId !== tableId) wwTpCsClear("other-table");
    wwTpCs.version += 1;
    wwTpCs.sel = { tableId, dataId, anchor: { row: anchor.row, key: anchor.key }, active: { row: active.row, key: active.key }, version: wwTpCs.version };
    wwTpCsRender();
    if (wwTpCs.sel) wwTpCsNotify({ type: "selection", tableId });
    if (!(options && options.silent)) wwTpCsAnnounceActive();
}

function wwTpCsClear(reason) {
    const sel = wwTpCs.sel;
    if (!sel) return false;
    wwTpCs.sel = null;
    wwTpCs.drag = null;
    wwTpGridSetSelection(sel.tableId, null);
    const el = wwTpCsSummaryEl(sel.tableId);
    if (el) { el.hidden = true; el.textContent = ""; }
    wwTpCsNotify({ type: "clear", tableId: sel.tableId, reason: reason || "cleared" });
    return true;
}

// The selection of a table that is no longer valid for the table's current rows (its revision, its range, its columns).
function wwTpCsIsCurrent() {
    const sel = wwTpCs.sel;
    return !!sel && wwTpGridDataId(sel.tableId) === sel.dataId && wwTpCsRect() !== null;
}

function wwTpCsAnnounceActive() {
    requestAnimationFrame(() => {
        const sel = wwTpCs.sel;
        if (!sel || typeof wwTpCiAnnounce !== "function") return;
        const section = document.querySelector('#wwTpWorkspace > section.ww-tp-table[data-table-id="' + CSS.escape(sel.tableId) + '"]');
        const cell = section && section.querySelector("td.ww-tp-sel-active");
        const rect = wwTpCsRect();
        const range = wwTpGridRange(sel.tableId);
        const position = sel.active.row - (range ? range.start : 0) + 1;
        const column = sel.active.key === WW_TP_CS_TIME ? "Timestamp" : (wwTpGridLogicalColumns(sel.tableId).find((c) => c.key === sel.active.key) || { name: "" }).name;
        const text = column + ", row " + position.toLocaleString("en-US") + (cell ? ": " + (cell.textContent || "empty") : "");
        wwTpCiAnnounce(text + (rect && rect.cells > 1 ? ". Selected " + wwTpCsSummaryText(rect) : ""));
    });
}

// ---- Grid and catalogue events that invalidate the selection ---------------------------------------------------------------------------
wwTpGridSubscribe((event) => {
    const sel = wwTpCs.sel;
    if (!sel || event.tableId !== sel.tableId) return;
    if (event.type === "columns") wwTpCsClear("columns");               // a channel was added or removed, or the columns were reordered
    else wwTpCsClear(event.type);                                        // range, dataId, invalidated, detached
});

(function wwTpCsInit() {
    if (typeof wwSignalCatalogueSubscribe === "function") wwSignalCatalogueSubscribe((event) => { if (event.type === "reset" || event.type === "removed") wwTpCsClear("reset"); });
    if (typeof wwTpColSubscribe === "function") wwTpColSubscribe((event) => { if (event.type === "order" || event.type === "reset") wwTpCsClear("order"); });
    const workspace = document.getElementById("wwTpWorkspace");
    if (!workspace) return;
    workspace.addEventListener("pointerdown", wwTpCsOnPointerDown);
    document.addEventListener("pointermove", wwTpCsOnPointerMove, { passive: true });
    document.addEventListener("pointerup", wwTpCsOnPointerEnd);
    document.addEventListener("pointercancel", wwTpCsOnPointerEnd);
    document.addEventListener("keydown", wwTpCsOnKeyDown);
    workspace.addEventListener("contextmenu", wwTpCsOnContextMenu);
})();

// ---- Hit testing ---------------------------------------------------------------------------------------------------------------------
function wwTpCsContext(node) {
    if (!(node instanceof Element)) return null;
    const section = node.closest("section.ww-tp-table");
    if (!section || !section.parentElement || section.parentElement.id !== "wwTpWorkspace") return null;
    return { section, tableId: section.getAttribute("data-table-id"), scroll: section.querySelector(".ww-tp-table-scroll") };
}

// -> { row, col } (native row, logical column) for a viewport point inside a table's grid body, clamped to the nearest rendered row and column, or null.
function wwTpCsHitAt(context, clientX, clientY) {
    const { section, tableId, scroll } = context;
    const rect = scroll.getBoundingClientRect();
    const column = wwTpGridColumnAtClientX(tableId, Math.min(rect.right - 1, Math.max(rect.left, clientX)));
    if (!column) return null;
    const keys = wwTpCsKeys(tableId);
    let col;
    if (column.time) col = -1;
    else if (column.index === null) col = keys.length - 1;
    else col = column.index;
    if (keys.length === 0 && col >= 0) return null;
    const rows = Array.from(section.querySelectorAll("tbody tr.ww-tp-row"));
    if (rows.length === 0) return null;
    let found = null;
    let nearest = null;
    let best = Infinity;
    for (const tr of rows) {
        const box = tr.getBoundingClientRect();
        if (clientY >= box.top && clientY < box.bottom) { found = tr; break; }
        const distance = clientY < box.top ? box.top - clientY : clientY - box.bottom;
        if (distance < best) { best = distance; nearest = tr; }
    }
    const tr = found || nearest;
    return { row: Number(tr.getAttribute("data-row")), col };
}

// ---- Pointer -------------------------------------------------------------------------------------------------------------------------
function wwTpCsOnPointerDown(event) {
    if (event.button !== 0 || !(event.target instanceof Element)) return;
    if (event.target.closest("th, .ww-tp-col-resize, button, input, select, textarea, a, .ww-tp-sync-note, .ww-tp-table-toolbar")) return;
    const cell = event.target.closest("td.ww-tp-cell, td.ww-tp-gap");
    if (!cell) return;
    const context = wwTpCsContext(cell);
    if (!context || !context.scroll) return;
    const hit = wwTpCsHitAt(context, event.clientX, event.clientY);
    if (!hit) return;
    const keys = wwTpCsKeys(context.tableId);
    const key = wwTpCsKeyAt(keys, hit.col);
    const existing = wwTpCs.sel && wwTpCs.sel.tableId === context.tableId ? wwTpCs.sel : null;
    if (event.shiftKey && existing) wwTpCsSet(context.tableId, existing.anchor, { row: hit.row, key });       // Shift-click extends from the anchor, also across a scroll
    else wwTpCsSet(context.tableId, { row: hit.row, key }, { row: hit.row, key });
    wwTpCs.drag = { tableId: context.tableId, pointerId: event.pointerId, clientX: event.clientX, clientY: event.clientY, frame: 0 };
    context.scroll.focus({ preventScroll: true });
    event.preventDefault();                                                                                   // no native text selection, no native drag
}

function wwTpCsDragFrame() {
    const drag = wwTpCs.drag;
    if (!drag) return;
    drag.frame = 0;
    const sel = wwTpCs.sel;
    const section = document.querySelector('#wwTpWorkspace > section.ww-tp-table[data-table-id="' + CSS.escape(drag.tableId) + '"]');
    if (!sel || !section) return;
    const scroll = section.querySelector(".ww-tp-table-scroll");
    const rect = scroll.getBoundingClientRect();
    const header = section.querySelector("thead");
    const top = rect.top + (header ? header.getBoundingClientRect().height : 0);
    const time = section.querySelector("thead th.ww-tp-col--time");
    const left = rect.left + (time ? time.offsetWidth : 0);
    const ramp = (distance) => Math.max(1, Math.ceil(WW_TP_CS_MAX_STEP * Math.min(1, distance / WW_TP_CS_EDGE_PX)));
    let dx = 0;
    let dy = 0;
    if (drag.clientY < top + WW_TP_CS_EDGE_PX) dy = -ramp(top + WW_TP_CS_EDGE_PX - drag.clientY);
    else if (drag.clientY > rect.bottom - WW_TP_CS_EDGE_PX) dy = ramp(drag.clientY - (rect.bottom - WW_TP_CS_EDGE_PX));
    if (drag.clientX < left + WW_TP_CS_EDGE_PX) dx = -ramp(left + WW_TP_CS_EDGE_PX - drag.clientX);
    else if (drag.clientX > rect.right - WW_TP_CS_EDGE_PX) dx = ramp(drag.clientX - (rect.right - WW_TP_CS_EDGE_PX));
    const beforeTop = scroll.scrollTop;
    const beforeLeft = scroll.scrollLeft;
    if (dx || dy) {
        if (!drag.edgeSince) drag.edgeSince = performance.now();
        const boost = 1 + Math.min(39, (performance.now() - drag.edgeSince) / 1000 * WW_TP_CS_ACCELERATION);
        dy = Math.round(dy * boost);
        dx = Math.round(dx * boost);
    } else {
        drag.edgeSince = 0;
    }
    if (dy) scroll.scrollTop = beforeTop + dy;
    if (dx) scroll.scrollLeft = beforeLeft + dx;
    wwTpCsDragHit(drag);
    if ((scroll.scrollTop !== beforeTop || scroll.scrollLeft !== beforeLeft) && wwTpCs.drag === drag) drag.frame = requestAnimationFrame(wwTpCsDragFrame);
}

// The active end of the rectangle follows the pointer's CURRENT position (also called once at the end of the drag, so the last position is never lost to a frame).
function wwTpCsDragHit(drag) {
    const sel = wwTpCs.sel;
    const section = document.querySelector('#wwTpWorkspace > section.ww-tp-table[data-table-id="' + CSS.escape(drag.tableId) + '"]');
    if (!sel || !section) return;
    const hit = wwTpCsHitAt({ section, tableId: drag.tableId, scroll: section.querySelector(".ww-tp-table-scroll") }, drag.clientX, drag.clientY);
    if (!hit) return;
    const key = wwTpCsKeyAt(wwTpCsKeys(drag.tableId), hit.col);
    if (hit.row !== sel.active.row || key !== sel.active.key) wwTpCsSet(drag.tableId, sel.anchor, { row: hit.row, key }, { silent: true });
}

function wwTpCsOnPointerMove(event) {
    const drag = wwTpCs.drag;
    if (!drag || event.pointerId !== drag.pointerId) return;
    drag.clientX = event.clientX;
    drag.clientY = event.clientY;
    if (!drag.frame) drag.frame = requestAnimationFrame(wwTpCsDragFrame);
}

function wwTpCsOnPointerEnd(event) {
    const drag = wwTpCs.drag;
    if (!drag || event.pointerId !== drag.pointerId) return;
    if (drag.frame) cancelAnimationFrame(drag.frame);
    if (event.type === "pointerup") { drag.clientX = event.clientX; drag.clientY = event.clientY; wwTpCsDragHit(drag); }
    wwTpCs.drag = null;
    if (wwTpCs.sel) wwTpCsAnnounceActive();
}

// ---- Keyboard ------------------------------------------------------------------------------------------------------------------------
function wwTpCsMove(sel, rowDelta, colDelta, extend, absolute) {
    const view = wwTpGridVisibleRows(sel.tableId);
    if (!view) return;
    const keys = wwTpCsKeys(sel.tableId);
    const lastCol = keys.length - 1;
    let row = sel.active.row;
    let col = wwTpCsIndexOf(sel.tableId, sel.active.key, keys);
    if (col === null) { wwTpCsClear("columns"); return; }
    if (absolute === "rowStart") col = -1;
    else if (absolute === "rowEnd") col = lastCol;
    else if (absolute === "tableStart") { row = view.base; col = -1; }
    else if (absolute === "tableEnd") { row = view.base + view.count - 1; col = lastCol; }
    else { row += rowDelta; col += colDelta; }
    row = Math.min(view.base + view.count - 1, Math.max(view.base, row));
    col = Math.min(lastCol, Math.max(-1, col));
    const active = { row, key: wwTpCsKeyAt(keys, col) };
    if (extend) wwTpCsSet(sel.tableId, sel.anchor, active); else wwTpCsSet(sel.tableId, active, active);
    wwTpGridRevealRow(sel.tableId, row);
    if (col >= 0) wwTpGridRevealColumn(sel.tableId, col);
    else {
        const section = document.querySelector('#wwTpWorkspace > section.ww-tp-table[data-table-id="' + CSS.escape(sel.tableId) + '"]');
        const scroll = section && section.querySelector(".ww-tp-table-scroll");
        if (scroll && scroll.scrollLeft > 0 && absolute) scroll.scrollLeft = 0;
    }
}

function wwTpCsOnKeyDown(event) {
    if (!(event.target instanceof Element) || !event.target.matches(".ww-tp-table-scroll") || event.altKey || event.metaKey) return;
    const context = wwTpCsContext(event.target);
    if (!context) return;
    const sel = wwTpCs.sel && wwTpCs.sel.tableId === context.tableId ? wwTpCs.sel : null;
    if (!sel) {
        if ((event.key === "Enter" || event.key === " ") && !event.ctrlKey && !event.shiftKey) {
            const view = wwTpGridVisibleRows(context.tableId);
            if (!view) return;
            const start = { row: view.first, key: WW_TP_CS_TIME };
            wwTpCsSet(context.tableId, start, start);
            event.preventDefault();
        }
        return;
    }
    const extend = event.shiftKey;
    const view = wwTpGridVisibleRows(context.tableId);
    const page = view ? Math.max(1, view.pageRows - 1) : 1;
    let handled = true;
    if (event.key === "Escape") {
        wwTpCsClear("escape");
        if (typeof wwTpCiAnnounce === "function") wwTpCiAnnounce("Selection cleared");
    }
    else if (event.key === "ArrowDown") wwTpCsMove(sel, 1, 0, extend);
    else if (event.key === "ArrowUp") wwTpCsMove(sel, -1, 0, extend);
    else if (event.key === "ArrowRight") wwTpCsMove(sel, 0, 1, extend);
    else if (event.key === "ArrowLeft") wwTpCsMove(sel, 0, -1, extend);
    else if (event.key === "PageDown") wwTpCsMove(sel, page, 0, extend);
    else if (event.key === "PageUp") wwTpCsMove(sel, -page, 0, extend);
    else if (event.key === "Home") wwTpCsMove(sel, 0, 0, extend, event.ctrlKey ? "tableStart" : "rowStart");
    else if (event.key === "End") wwTpCsMove(sel, 0, 0, extend, event.ctrlKey ? "tableEnd" : "rowEnd");
    else if (event.key === "ContextMenu" || (event.shiftKey && event.key === "F10")) {
        const cell = context.section.querySelector("td.ww-tp-sel-active");
        const box = (cell || context.scroll).getBoundingClientRect();
        wwTpCsOpenMenu(box.left + 8, box.bottom, context.scroll);
    }
    else handled = false;
    if (handled) event.preventDefault();
}

// ---- Menu ----------------------------------------------------------------------------------------------------------------------------
// Copy / Copy with headers (table-clipboard.js) and Clear selection, in the one small menu the column header uses.
function wwTpCsOpenMenu(x, y, origin) {
    if (!wwTpCs.sel || typeof wwTpMenuOpen !== "function") return;
    const items = typeof wwTpClipMenuItems === "function" ? wwTpClipMenuItems() : [];
    items.push({ label: "Clear selection", run: () => { wwTpCsClear("menu"); if (typeof wwTpCiAnnounce === "function") wwTpCiAnnounce("Selection cleared"); } });
    wwTpMenuOpen(items, x, y, origin, "Selection");
}

function wwTpCsOnContextMenu(event) {
    const sel = wwTpCs.sel;
    if (!sel || !(event.target instanceof Element)) return;
    const cell = event.target.closest("td.ww-tp-cell");
    const context = cell ? wwTpCsContext(cell) : null;
    if (!context || context.tableId !== sel.tableId) return;
    const hit = wwTpCsHitAt(context, event.clientX, event.clientY);
    const rect = wwTpCsRect();
    if (!hit || !rect || hit.row < rect.r0 || hit.row > rect.r1 || hit.col < rect.c0 || hit.col > rect.c1) return;      // a right-click outside the selection keeps the browser's own menu
    event.preventDefault();
    wwTpCsOpenMenu(event.clientX, event.clientY, context.scroll);
}

// ---- Read-only view, for tests and diagnostics -------------------------------------------------------------------------------------
function wwTpCsState() {
    const rect = wwTpCs.sel ? wwTpCsRect() : null;
    return wwTpCs.sel ? { tableId: wwTpCs.sel.tableId, dataId: wwTpCs.sel.dataId, anchor: { ...wwTpCs.sel.anchor }, active: { ...wwTpCs.sel.active }, rect } : null;
}

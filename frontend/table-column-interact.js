// Table column interactions (Table Page Redesign, Slice S7): resizing, auto-fit, reordering and the header menu / keyboard alternatives.
//
// A classic script loaded by index.html after table-sync.js and before table-workspace.js. It owns NO state: a width goes to table-columns.js (the authority) and is
// mirrored into the grid (table-grid.js, which only draws geometry); a column's identity is its catalogue key, read from the header cell the workspace made. It makes
// no request: a resize never asks the data layer for anything, and auto-fit reads only what the cache already holds (wwTpDataCachedSample), never the dataset.
//
// Pointer model. One delegated listener set on #wwTpWorkspace (the tables are redrawn, never re-bound).
//   * The 6 px handle on a header's right edge resizes that column (pointer capture, one requestAnimationFrame update per frame, Escape restores). A double-click on it
//     fits the column. The Timestamp column resizes the same way and stays frozen at the left edge.
//   * A header is also the drag source of S7-3's reordering; the handle is excluded from it, and neither starts a cell selection or a native text drag.
// Keyboard alternative (no permanent toolbar control). A header is focusable (the Timestamp header is the one tab stop of the header row; Left / Right move between
// headers, revealing a column that is scrolled out of the rendered run), and on a focused header:
//   Alt+Shift+= / Alt+Shift+-   widen / narrow by one step        Alt+Shift+0   fit to the loaded values
//   Enter / Space / the context-menu key / Shift+F10 / right-click   the column menu
// (Alt+Shift is used rather than Alt+arrow, which browsers bind to history; the physical key code is used so a keyboard layout cannot change it.)

const WW_TP_CI_STEP_PX = 16;
const WW_TP_CI_FIT_SAMPLE = 2000;       // the most cached values auto-fit measures
const WW_TP_CI_FIT_PADDING = 24;        // the header's / cell's horizontal padding (10 + 10), its right border (1) and a little room

const wwTpCi = {
    resize: null,        // { tableId, key, isTime, startX, startWidth, pointerId, handle, frame, pendingX }
    menu: null,          // the open menu element
    live: null,          // the visually hidden status region
};

// ---- The header a node belongs to ------------------------------------------------------------------------------------------------------
function wwTpCiHeaderContext(node) {
    if (!(node instanceof Element)) return null;
    const th = node.closest("th.ww-tp-col");
    if (!th || th.classList.contains("ww-tp-col--gap")) return null;
    const section = th.closest("section.ww-tp-table");
    if (!section) return null;
    const isTime = th.classList.contains("ww-tp-col--time");
    return { th, section, tableId: section.getAttribute("data-table-id"), isTime, key: isTime ? null : th.getAttribute("data-column-key") };
}

function wwTpCiAnnounce(text) {
    if (!wwTpCi.live) {
        wwTpCi.live = document.createElement("div");
        wwTpCi.live.className = "ww-tp-sr-only";
        wwTpCi.live.setAttribute("role", "status");
        wwTpCi.live.setAttribute("aria-live", "polite");
        document.body.appendChild(wwTpCi.live);
    }
    wwTpCi.live.textContent = text;
}

// ---- Applying a width ------------------------------------------------------------------------------------------------------------------
// -> the width that was applied (clamped to the approved bounds), or null when the column no longer exists.
function wwTpCiApplyWidth(context, px) {
    const { tableId, isTime, key, section } = context;
    if (isTime) {
        const width = wwTpColClamp(px, WW_TP_COL_TIME_MIN_PX, WW_TP_COL_TIME_MAX_PX);
        const scope = wwTpColScopeOf(tableId);
        if (scope) wwTpColSetTimeWidth(scope, width);
        wwTpGridSetTimeWidth(tableId, width);
        return width;
    }
    const details = wwTpGridColumnDetails(tableId, key);
    if (!details) return null;
    const width = wwTpColClamp(px, WW_TP_COL_MIN_PX, WW_TP_COL_MAX_PX);
    // A column wholly left of the viewport that changes width would shift everything the user is looking at: the scroll position takes the difference, so the columns
    // in view stay where they are.
    const scroll = section.querySelector(".ww-tp-table-scroll");
    const range = wwTpGridColumnClientRange(tableId, details.index);
    const rect = scroll.getBoundingClientRect();
    const timeHeader = section.querySelector("thead th.ww-tp-col--time");
    const edge = rect.left + (timeHeader ? timeHeader.offsetWidth : 0);
    const hiddenLeft = range && range.right <= edge;
    const before = details.width;
    wwTpColSetWidth(key, width);
    wwTpGridSetColumnWidth(tableId, key, width);
    if (hiddenLeft) scroll.scrollLeft += width - before;
    return width;
}

function wwTpCiResetWidth(context) {
    if (context.isTime) {
        const scope = wwTpColScopeOf(context.tableId);
        if (scope) wwTpColSetTimeWidth(scope, null);
        wwTpGridSetTimeWidth(context.tableId, null);
        return;
    }
    wwTpColResetWidth(context.key);
    wwTpGridSetColumnWidth(context.tableId, context.key, WW_TP_COL_DEFAULT_PX);
}

// ---- Auto-fit --------------------------------------------------------------------------------------------------------------------------
let wwTpCiCanvas = null;
function wwTpCiMeasure(font) {
    if (!wwTpCiCanvas) wwTpCiCanvas = document.createElement("canvas").getContext("2d");
    wwTpCiCanvas.font = font;
    return (text) => wwTpCiCanvas.measureText(text).width;
}

// The width that fits the header (its name, unit and secondary label) and the values the cache already holds for this column -- at most WW_TP_CI_FIT_SAMPLE of
// them, never a request and never the whole recording: a value that has not been loaded can still be wider than the result says.
function wwTpCiFitWidth(context) {
    const { th, tableId, key, section } = context;
    const name = th.querySelector(".ww-tp-col-name");
    const unit = th.querySelector(".ww-tp-col-unit");
    const sub = th.querySelector(".ww-tp-col-sub");
    let wanted = 0;
    if (name) {
        const nameStyle = getComputedStyle(name);
        let line = wwTpCiMeasure(nameStyle.font)(name.textContent);
        if (unit) line += wwTpCiMeasure(getComputedStyle(unit).font)(" " + unit.textContent);
        wanted = Math.max(wanted, line);
    }
    if (sub && sub.textContent.trim()) {
        const measure = wwTpCiMeasure(getComputedStyle(sub).font);
        const whole = measure(sub.textContent);
        const longestWord = Math.max(...sub.textContent.split(/\s+/).map((word) => measure(word)));
        wanted = Math.max(wanted, Math.min(whole, Math.max(longestWord, whole / 2)));   // the label wraps (at most two lines): it never asks for its single-line width
    }
    const details = wwTpGridColumnDetails(tableId, key);
    let cells = 0;
    if (details && details.available) {
        const sample = section.querySelector("td.ww-tp-cell--num, td.ww-tp-cell");
        const font = sample ? getComputedStyle(sample).font : '11px ui-monospace, "SF Mono", Consolas, monospace';
        const measure = wwTpCiMeasure(font);
        for (const { value, state } of wwTpDataCachedSample(details.dataId, details.colId, WW_TP_CI_FIT_SAMPLE)) {
            const shown = wwTpFmtValue(value, state);
            cells = Math.max(cells, measure(shown.text));
        }
    }
    return Math.ceil(Math.max(wanted, cells) + WW_TP_CI_FIT_PADDING);
}

function wwTpCiFit(context) {
    if (context.isTime) {
        // the Timestamp column's own fit is the width computed from the table's first and last timestamp and its sub-label (header metadata, no cell scan)
        wwTpCiResetWidth(context);
        const header = context.section.querySelector("thead th.ww-tp-col--time");
        if (header && header.offsetWidth < WW_TP_COL_TIME_MIN_PX) wwTpCiApplyWidth(context, WW_TP_COL_TIME_MIN_PX);
        return header ? header.offsetWidth : null;
    }
    return wwTpCiApplyWidth(context, wwTpCiFitWidth(context));
}

// ---- Pointer: resize -------------------------------------------------------------------------------------------------------------------
function wwTpCiBodyDragging(on) {
    const workspace = document.getElementById("wwTpWorkspace");
    if (workspace) workspace.classList.toggle("ww-tp-col-dragging", on);
}

function wwTpCiResizeStart(event, handle) {
    const context = wwTpCiHeaderContext(handle);
    if (!context) return;
    const startWidth = Math.round(context.th.getBoundingClientRect().width);
    wwTpCi.resize = { context, startX: event.clientX, startWidth, pointerId: event.pointerId, handle, frame: 0, pendingX: event.clientX };
    try { handle.setPointerCapture(event.pointerId); } catch (error) { /* a synthetic pointer: the document listeners below still follow it */ }
    handle.classList.add("is-resizing");
    wwTpCiBodyDragging(true);
    event.preventDefault();
    event.stopPropagation();
}

function wwTpCiResizeFrame() {
    const r = wwTpCi.resize;
    if (!r) return;
    r.frame = 0;
    wwTpCiApplyWidth(r.context, r.startWidth + (r.pendingX - r.startX));
}

function wwTpCiResizeMove(event) {
    const r = wwTpCi.resize;
    if (!r || event.pointerId !== r.pointerId) return;
    r.pendingX = event.clientX;
    if (!r.frame) r.frame = requestAnimationFrame(wwTpCiResizeFrame);
}

function wwTpCiResizeEnd(event, cancel) {
    const r = wwTpCi.resize;
    if (!r || (event && event.pointerId !== r.pointerId)) return;
    if (r.frame) { cancelAnimationFrame(r.frame); r.frame = 0; }
    if (cancel) wwTpCiApplyWidth(r.context, r.startWidth);
    else wwTpCiApplyWidth(r.context, r.startWidth + (r.pendingX - r.startX));
    r.handle.classList.remove("is-resizing");
    try { r.handle.releasePointerCapture(r.pointerId); } catch (error) { /* already released */ }
    wwTpCi.resize = null;
    wwTpCiBodyDragging(false);
}

// ---- Header focus ----------------------------------------------------------------------------------------------------------------------
// The headers of a table in logical order: [Timestamp, channel 0, channel 1, ...].
function wwTpCiHeaderSequence(tableId) {
    return wwTpGridLogicalColumns(tableId).map((column) => column.key);
}

function wwTpCiFocusHeader(tableId, key) {
    if (key === null) {
        const section = document.querySelector('section.ww-tp-table[data-table-id="' + CSS.escape(tableId) + '"]');
        const time = section && section.querySelector("thead th.ww-tp-col--time");
        if (time) { section.querySelector(".ww-tp-table-scroll").scrollLeft = 0; time.focus({ preventScroll: true }); }
        return time;
    }
    const details = wwTpGridColumnDetails(tableId, key);
    if (!details) return null;
    wwTpGridRevealColumn(tableId, details.index);        // places the rendered run, so the header cell is in the DOM when this returns
    const th = wwTpGridHeaderOf(tableId, key);
    if (th) th.focus({ preventScroll: true });
    return th;
}

function wwTpCiMoveFocus(context, delta) {
    const keys = wwTpCiHeaderSequence(context.tableId);
    const at = context.isTime ? -1 : keys.indexOf(context.key);
    const next = at + delta;
    if (next < -1 || next >= keys.length || (context.isTime && delta < 0)) return;
    wwTpCiFocusHeader(context.tableId, next === -1 ? null : keys[next]);
}

// ---- Keyboard --------------------------------------------------------------------------------------------------------------------------
function wwTpCiOnKeyDown(event) {
    if (wwTpCi.resize && event.key === "Escape") { wwTpCiResizeEnd(null, true); event.preventDefault(); return; }
    if (wwTpCiDrag.active && event.key === "Escape") { wwTpCiDragEnd(null, true); event.preventDefault(); return; }
    const context = wwTpCiHeaderContext(event.target);
    if (!context || event.target !== context.th) return;            // only a focused header: never the grid body, an input or a button inside a toolbar
    const alt = event.altKey && event.shiftKey && !event.ctrlKey && !event.metaKey;
    if (alt && (event.code === "Equal" || event.code === "NumpadAdd" || event.code === "Minus" || event.code === "NumpadSubtract")) {
        const widen = event.code === "Equal" || event.code === "NumpadAdd";
        wwTpCiStepWidth(context, widen ? WW_TP_CI_STEP_PX : -WW_TP_CI_STEP_PX);
        event.preventDefault();
        return;
    }
    if (alt && !context.isTime && (event.code === "ArrowLeft" || event.code === "ArrowRight")) {
        const keys = wwTpCiHeaderSequence(context.tableId);
        const to = wwTpCiMoveColumn(context, event.code === "ArrowRight" ? 1 : -1);
        if (to !== null) wwTpCiAnnounce(context.th.querySelector(".ww-tp-col-name").textContent + " moved to position " + (to + 1) + " of " + keys.length);
        event.preventDefault();
        return;
    }
    if (alt && (event.code === "Digit0" || event.code === "Numpad0")) {
        const width = wwTpCiFit(context);
        wwTpCiAnnounce("Column fitted to the loaded values" + (width ? ", " + width + " pixels" : ""));
        event.preventDefault();
        return;
    }
    if (event.altKey || event.ctrlKey || event.metaKey) return;
    if (!event.shiftKey && event.key === "ArrowRight") { wwTpCiMoveFocus(context, 1); event.preventDefault(); return; }
    if (!event.shiftKey && event.key === "ArrowLeft") { wwTpCiMoveFocus(context, -1); event.preventDefault(); return; }
    if (!event.shiftKey && (event.key === "Enter" || event.key === " ") || event.key === "ContextMenu" || (event.shiftKey && event.key === "F10")) {
        const rect = context.th.getBoundingClientRect();
        wwTpCiOpenMenu(context, rect.left, rect.bottom, true);
        event.preventDefault();
    }
}

function wwTpCiStepWidth(context, delta) {
    const current = context.isTime
        ? Math.round(context.th.getBoundingClientRect().width)
        : (wwTpGridColumnDetails(context.tableId, context.key) || { width: WW_TP_COL_DEFAULT_PX }).width;
    const width = wwTpCiApplyWidth(context, current + delta);
    if (width !== null) wwTpCiAnnounce("Column width " + width + " pixels");
}

// ---- Menu ------------------------------------------------------------------------------------------------------------------------------
// One small menu for the header (and, in S7-4/5, for a cell selection): body-level, position: fixed, closed by Escape, a click outside, a scroll or a resize.
function wwTpCiCloseMenu(restoreFocus) {
    const menu = wwTpCi.menu;
    if (!menu) return;
    wwTpCi.menu = null;
    const origin = menu.__origin;
    menu.remove();
    document.removeEventListener("pointerdown", wwTpCiMenuOutside, true);
    if (restoreFocus && origin && origin.isConnected) origin.focus({ preventScroll: true });
}

function wwTpCiMenuOutside(event) {
    if (wwTpCi.menu && !wwTpCi.menu.contains(event.target)) wwTpCiCloseMenu(false);
}

// items: [{ label, run, disabled }]; `origin` is the element focus returns to.
function wwTpMenuOpen(items, x, y, origin, label) {
    wwTpCiCloseMenu(false);
    const menu = document.createElement("div");
    menu.className = "ww-tp-menu";
    menu.setAttribute("role", "menu");
    if (label) menu.setAttribute("aria-label", label);
    menu.__origin = origin || null;
    const buttons = [];
    for (const item of items) {
        const button = document.createElement("button");
        button.type = "button";
        button.className = "ww-tp-menu-item";
        button.setAttribute("role", "menuitem");
        button.textContent = item.label;
        if (item.disabled) button.disabled = true;
        button.addEventListener("click", () => { wwTpCiCloseMenu(true); item.run(); });
        menu.appendChild(button);
        if (!item.disabled) buttons.push(button);
    }
    menu.addEventListener("keydown", (event) => {
        const at = buttons.indexOf(document.activeElement);
        if (event.key === "Escape") { wwTpCiCloseMenu(true); event.preventDefault(); event.stopPropagation(); }
        else if (event.key === "ArrowDown") { buttons[(at + 1) % buttons.length].focus(); event.preventDefault(); }
        else if (event.key === "ArrowUp") { buttons[(at - 1 + buttons.length) % buttons.length].focus(); event.preventDefault(); }
        else if (event.key === "Home") { buttons[0].focus(); event.preventDefault(); }
        else if (event.key === "End") { buttons[buttons.length - 1].focus(); event.preventDefault(); }
        else if (event.key === "Tab") { wwTpCiCloseMenu(true); event.preventDefault(); }
        event.stopPropagation();
    });
    document.body.appendChild(menu);
    const width = menu.offsetWidth;
    const height = menu.offsetHeight;
    menu.style.left = Math.max(4, Math.min(x, document.documentElement.clientWidth - width - 4)) + "px";
    menu.style.top = Math.max(4, Math.min(y, document.documentElement.clientHeight - height - 4)) + "px";
    wwTpCi.menu = menu;
    document.addEventListener("pointerdown", wwTpCiMenuOutside, true);
    if (buttons.length) buttons[0].focus({ preventScroll: true });
    return menu;
}

function wwTpCiOpenMenu(context, x, y) {
    const items = [];
    if (typeof wwTpCiReorderMenuItems === "function") items.push(...wwTpCiReorderMenuItems(context));
    items.push({ label: "Fit to loaded values", run: () => { const w = wwTpCiFit(context); wwTpCiAnnounce("Column fitted to the loaded values" + (w ? ", " + w + " pixels" : "")); } });
    items.push({ label: "Reset width", run: () => { wwTpCiResetWidth(context); wwTpCiAnnounce("Column width reset"); } });
    wwTpMenuOpen(items, x, y, context.th, "Column menu");
}

// ---- Reordering (S7-3) -----------------------------------------------------------------------------------------------------------------
// The user's arrangement is table-columns.js's (wwTpColMove); applying it is the workspace's (wwTpWsRender builds the arranged column list ONCE, and the grid, the
// headers, the data layer, the selection and the per-table export all read that list). Nothing here moves a DOM node: the drop position is computed from the grid's
// logical geometry (cumulative offsets), so a column outside the rendered run is a valid target and a valid source, and a reorder asks the data layer for nothing
// (the rows are redrawn from the cache) and never touches a synchronised table's prepared union.
const WW_TP_CI_DRAG_THRESHOLD_PX = 4;
const WW_TP_CI_EDGE_PX = 48;               // the distance from the scroll region's edge within which a drag scrolls it
const WW_TP_CI_EDGE_MAX_STEP = 28;         // px per frame at the very edge

// Move `key` by `delta` places (the keyboard and the menu). -> the new index, or null when nothing moved.
function wwTpCiMoveColumn(context, delta) {
    const keys = wwTpCiHeaderSequence(context.tableId);
    const from = keys.indexOf(context.key);
    const scope = wwTpColScopeOf(context.tableId);
    if (from < 0 || !scope) return null;
    const to = Math.min(keys.length - 1, Math.max(0, from + delta));
    if (to === from) return null;
    wwTpColMove(scope, keys, context.key, to);
    wwTpWsRender();
    wwTpCiFocusHeader(context.tableId, context.key);
    return to;
}

function wwTpCiReorderMenuItems(context) {
    if (context.isTime) return [];
    const keys = wwTpCiHeaderSequence(context.tableId);
    const at = keys.indexOf(context.key);
    const scope = wwTpColScopeOf(context.tableId);
    const movable = !!scope && at >= 0;
    const label = context.th.querySelector(".ww-tp-col-name").textContent;
    const say = (to) => wwTpCiAnnounce(label + " moved to position " + (to + 1) + " of " + keys.length);
    return [
        { label: "Move left", disabled: !movable || at === 0, run: () => { const to = wwTpCiMoveColumn(context, -1); if (to !== null) say(to); } },
        { label: "Move right", disabled: !movable || at === keys.length - 1, run: () => { const to = wwTpCiMoveColumn(context, 1); if (to !== null) say(to); } },
        { label: "Reset column order", disabled: !scope || !wwTpColHasOrder(scope), run: () => { wwTpColResetOrder(scope); wwTpWsRender(); wwTpCiAnnounce("Column order reset"); } },
    ];
}

const wwTpCiDrag = { pending: null, active: null };

function wwTpCiReorderStart(event) {
    if (!(event.target instanceof Element) || event.target.closest(".ww-tp-col-resize")) return;
    const context = wwTpCiHeaderContext(event.target);
    if (!context || context.isTime || !wwTpColScopeOf(context.tableId)) return;       // the Timestamp column is frozen and first: it is never a drag source
    wwTpCiDrag.pending = { context, startX: event.clientX, startY: event.clientY, pointerId: event.pointerId };
}

function wwTpCiDragActivate(event) {
    const { context } = wwTpCiDrag.pending;
    const marker = document.createElement("div");
    marker.className = "ww-tp-col-insert";
    marker.setAttribute("aria-hidden", "true");
    const ghost = document.createElement("div");
    ghost.className = "ww-tp-col-ghost";
    ghost.setAttribute("aria-hidden", "true");
    ghost.textContent = context.th.querySelector(".ww-tp-col-name").textContent;
    document.body.append(marker, ghost);
    document.getElementById("wwTpWorkspace").classList.add("ww-tp-col-moving");
    wwTpCiDrag.active = { context, pointerId: wwTpCiDrag.pending.pointerId, marker, ghost, drop: null, clientX: event.clientX, clientY: event.clientY, frame: 0 };
    wwTpCiDrag.pending = null;
    wwTpCiDragFrame();
}

// The drop position for the pointer: the index (0 .. count) at which the dragged column would be inserted, computed from the logical geometry.
function wwTpCiDropIndex(tableId, clientX) {
    const hit = wwTpGridColumnAtClientX(tableId, clientX);
    if (!hit) return null;
    if (hit.time) return 0;
    const count = wwTpGridLogicalColumns(tableId).length;
    if (hit.index === null) return count;
    const range = wwTpGridColumnClientRange(tableId, hit.index);
    return clientX < (range.left + range.right) / 2 ? hit.index : hit.index + 1;
}

function wwTpCiDragFrame() {
    const d = wwTpCiDrag.active;
    if (!d) return;
    d.frame = 0;
    const { tableId, section } = d.context;
    const scroll = section.querySelector(".ww-tp-table-scroll");
    const rect = scroll.getBoundingClientRect();
    const timeHeader = section.querySelector("thead th.ww-tp-col--time");
    const left = rect.left + (timeHeader ? timeHeader.offsetWidth : 0);
    // horizontal edge auto-scroll, faster the nearer the edge; the drop position is recomputed from the new scroll position every frame
    let step = 0;
    if (d.clientX > rect.right - WW_TP_CI_EDGE_PX) step = Math.ceil(WW_TP_CI_EDGE_MAX_STEP * Math.min(1, (d.clientX - (rect.right - WW_TP_CI_EDGE_PX)) / WW_TP_CI_EDGE_PX));
    else if (d.clientX < left + WW_TP_CI_EDGE_PX) step = -Math.ceil(WW_TP_CI_EDGE_MAX_STEP * Math.min(1, (left + WW_TP_CI_EDGE_PX - d.clientX) / WW_TP_CI_EDGE_PX));
    if (step !== 0) {
        const before = scroll.scrollLeft;
        scroll.scrollLeft = before + step;
        if (scroll.scrollLeft !== before) d.frame = requestAnimationFrame(wwTpCiDragFrame);
    }
    d.drop = wwTpCiDropIndex(tableId, d.clientX);
    // the insertion line: at the left edge of the column the drop index names (or the right edge of the last), inside the visible part of the header row
    const count = wwTpGridLogicalColumns(tableId).length;
    let x = null;
    if (d.drop !== null && count > 0) {
        const edge = wwTpGridColumnClientRange(tableId, d.drop >= count ? count - 1 : d.drop);
        if (edge) x = d.drop >= count ? edge.right : edge.left;
    }
    const headerRect = (timeHeader || d.context.th).getBoundingClientRect();
    if (x === null) {
        d.marker.style.display = "none";
    } else {
        d.marker.style.display = "block";
        d.marker.style.left = Math.min(rect.right - 2, Math.max(left, x)) - 1 + "px";
        d.marker.style.top = headerRect.top + "px";
        d.marker.style.height = headerRect.height + "px";
    }
    d.ghost.style.left = d.clientX + 12 + "px";
    d.ghost.style.top = d.clientY + 12 + "px";
}

function wwTpCiDragMove(event) {
    const pending = wwTpCiDrag.pending;
    if (pending && event.pointerId === pending.pointerId) {
        if (Math.hypot(event.clientX - pending.startX, event.clientY - pending.startY) < WW_TP_CI_DRAG_THRESHOLD_PX) return;   // a click stays a click
        wwTpCiDragActivate(event);
    }
    const d = wwTpCiDrag.active;
    if (!d || event.pointerId !== d.pointerId) return;
    d.clientX = event.clientX;
    d.clientY = event.clientY;
    if (d.frame) cancelAnimationFrame(d.frame);
    wwTpCiDragFrame();
}

function wwTpCiDragEnd(event, cancel) {
    if (wwTpCiDrag.pending && (!event || event.pointerId === wwTpCiDrag.pending.pointerId)) wwTpCiDrag.pending = null;
    const d = wwTpCiDrag.active;
    if (!d || (event && event.pointerId !== d.pointerId)) return;
    if (d.frame) cancelAnimationFrame(d.frame);
    d.marker.remove();
    d.ghost.remove();
    document.getElementById("wwTpWorkspace").classList.remove("ww-tp-col-moving");
    wwTpCiDrag.active = null;
    if (cancel || d.drop === null) return;
    const { tableId, key } = d.context;
    const keys = wwTpCiHeaderSequence(tableId);
    const from = keys.indexOf(key);
    const scope = wwTpColScopeOf(tableId);
    if (from < 0 || !scope) return;
    const to = d.drop > from ? d.drop - 1 : d.drop;      // the index the column ends at once it has left its old place
    if (to === from) return;
    wwTpColMove(scope, keys, key, to);
    wwTpWsRender();
    wwTpCiAnnounce(d.ghost.textContent + " moved to position " + (to + 1) + " of " + keys.length);
}

// ---- Wiring ----------------------------------------------------------------------------------------------------------------------------
(function wwTpCiInit() {
    const workspace = document.getElementById("wwTpWorkspace");
    if (!workspace) return;
    workspace.addEventListener("pointerdown", (event) => {
        if (event.button !== 0 || !(event.target instanceof Element)) return;
        const handle = event.target.closest(".ww-tp-col-resize");
        if (handle) { wwTpCiResizeStart(event, handle); return; }
        if (typeof wwTpCiReorderStart === "function") wwTpCiReorderStart(event);
    });
    document.addEventListener("pointermove", wwTpCiResizeMove, { passive: true });
    document.addEventListener("pointermove", wwTpCiDragMove, { passive: true });
    document.addEventListener("pointerup", (event) => { wwTpCiResizeEnd(event, false); wwTpCiDragEnd(event, false); });
    document.addEventListener("pointercancel", (event) => { wwTpCiResizeEnd(event, true); wwTpCiDragEnd(event, true); });
    workspace.addEventListener("dblclick", (event) => {
        const handle = event.target instanceof Element ? event.target.closest(".ww-tp-col-resize") : null;
        if (!handle) return;
        const context = wwTpCiHeaderContext(handle);
        if (!context) return;
        const width = wwTpCiFit(context);
        wwTpCiAnnounce("Column fitted to the loaded values" + (width ? ", " + width + " pixels" : ""));
        event.preventDefault();
    });
    workspace.addEventListener("contextmenu", (event) => {
        const context = wwTpCiHeaderContext(event.target);
        if (!context) return;
        event.preventDefault();
        wwTpCiOpenMenu(context, event.clientX, event.clientY);
    });
    document.addEventListener("keydown", wwTpCiOnKeyDown);
    // a header's text must never start a native drag or selection from the handle
    workspace.addEventListener("dragstart", (event) => { if (event.target instanceof Element && event.target.closest("th.ww-tp-col")) event.preventDefault(); });
    for (const type of ["scroll", "resize"]) window.addEventListener(type, () => wwTpCiCloseMenu(false), { passive: true, capture: true });
})();

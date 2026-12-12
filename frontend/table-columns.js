// Table column presentation state (Table Page Redesign, Slice S7): the widths and the order of the columns the user arranged. In-memory, page-local.
//
// A classic script loaded by index.html after table-selection.js and before table-workspace.js. It is the ONE authority for presentation preferences (the
// grid draws what it is given; the interaction modules change them here first). It keeps no data, requests nothing and touches no DOM.
//
// Lifecycle (DEC-221 Amendment 24, O-5 / O-10). Nothing is written to localStorage, sessionStorage or IndexedDB: the state lives for the page's life and is
// cleared by a workspace reset.
//   * WIDTH is keyed by the catalogue's stable signal key ("raw:<kind>:<sourceId>::<name>"), which embeds the recording's id. A channel that leaves the table
//     keeps its width while the workspace lives; when it returns it has the width it had. The key belongs to exactly one independent table and one
//     synchronised table at a time, so Synchronise / Unsynchronise need no bookkeeping: the same channel keeps the same width. Source ids are never reused
//     inside a workspace (every import mints a new one), and a removed recording's entries are dropped with it.
//   * The TIMESTAMP column is not a channel: its width is keyed by the table / group CONTEXT (`rec:<sourceId>` for an independent table, `sync:<lineage>`
//     for a synchronised one).
//   * ORDER is keyed by scope: `rec:<sourceId>` for an independent table, `sync:<lineage>` for a synchronised group, where the lineage is the S5 group lineage
//     (table-sync.js: it continues through a coherent evolution and is retired by a merge, a split or a redistribution, and is never reused). The stored order
//     is only the user's arrangement; wwTpColArrange() applies it to the columns the table currently has: survivors keep their relative order, a column that
//     is not in the arrangement is appended in activation order, a column that is gone leaves the arrangement. An arrangement is therefore never carried into
//     a different lineage and never resurrected.

const WW_TP_COL_DEFAULT_PX = 152;
const WW_TP_COL_MIN_PX = 60;
const WW_TP_COL_MAX_PX = 600;
const WW_TP_COL_TIME_MIN_PX = 120;
const WW_TP_COL_TIME_MAX_PX = 600;

const wwTpCol = {
    widths: new Map(),         // signal key -> px
    timeWidths: new Map(),     // table / group context -> px
    orders: new Map(),         // scope -> [signal key, ...] (the user's arrangement)
    listeners: new Set(),      // functions called with { type: "width" | "timeWidth" | "order" | "reset", ... }
};

function wwTpColSubscribe(listener) {
    wwTpCol.listeners.add(listener);
    return () => { wwTpCol.listeners.delete(listener); };
}

function wwTpColNotify(event) {
    for (const listener of Array.from(wwTpCol.listeners)) {
        try {
            listener(event);
        } catch (error) {
            console.error("Table column listener failed", error);
        }
    }
}

function wwTpColClamp(px, min, max) {
    const value = Number(px);
    if (!Number.isFinite(value)) return min;
    return Math.min(max, Math.max(min, Math.round(value)));
}

// ---- Scope ---------------------------------------------------------------------------------------------------------------------------
// The state context of a table: an independent table by its recording id, a synchronised table by its group's lineage (null while the controller has none).
function wwTpColScopeOf(tableId) {
    if (typeof tableId === "string" && tableId.startsWith("sync:")) {
        const lineage = typeof wwTpSyncLineageOf === "function" ? wwTpSyncLineageOf(tableId.slice(5)) : null;
        return lineage ? "sync:" + lineage : null;
    }
    return "rec:" + tableId;
}

// ---- Widths --------------------------------------------------------------------------------------------------------------------------
function wwTpColWidth(key) {
    const stored = wwTpCol.widths.get(key);
    return stored === undefined ? WW_TP_COL_DEFAULT_PX : stored;
}

function wwTpColHasWidth(key) {
    return wwTpCol.widths.has(key);
}

// Returns the clamped width that was stored.
function wwTpColSetWidth(key, px) {
    const width = wwTpColClamp(px, WW_TP_COL_MIN_PX, WW_TP_COL_MAX_PX);
    if (wwTpCol.widths.get(key) !== width) {
        wwTpCol.widths.set(key, width);
        wwTpColNotify({ type: "width", key, width });
    }
    return width;
}

function wwTpColResetWidth(key) {
    if (wwTpCol.widths.delete(key)) wwTpColNotify({ type: "width", key, width: WW_TP_COL_DEFAULT_PX });
}

// null = the table's computed default (from the longest timestamp), a number = the user's width.
function wwTpColTimeWidth(context) {
    const stored = context ? wwTpCol.timeWidths.get(context) : undefined;
    return stored === undefined ? null : stored;
}

function wwTpColSetTimeWidth(context, px) {
    if (!context) return null;
    if (px === null || px === undefined) {
        if (wwTpCol.timeWidths.delete(context)) wwTpColNotify({ type: "timeWidth", context, width: null });
        return null;
    }
    const width = wwTpColClamp(px, WW_TP_COL_TIME_MIN_PX, WW_TP_COL_TIME_MAX_PX);
    if (wwTpCol.timeWidths.get(context) !== width) {
        wwTpCol.timeWidths.set(context, width);
        wwTpColNotify({ type: "timeWidth", context, width });
    }
    return width;
}

// ---- Order ---------------------------------------------------------------------------------------------------------------------------
// `keys` are the table's columns in activation order. Returns them in the user's arrangement and stores the result as the arrangement (so a column that
// left is forgotten by the order and a returning one is appended). A scope of null (a synchronised table with no lineage yet) arranges nothing.
function wwTpColArrange(scope, keys) {
    if (!scope) return keys.slice();
    const stored = wwTpCol.orders.get(scope);
    if (!stored) return keys.slice();
    const present = new Set(keys);
    const arranged = stored.filter((key) => present.has(key));
    const placed = new Set(arranged);
    for (const key of keys) if (!placed.has(key)) arranged.push(key);
    if (arranged.length === keys.length && arranged.every((key, i) => key === keys[i])) { wwTpCol.orders.delete(scope); return arranged; }   // the default order needs no entry
    wwTpCol.orders.set(scope, arranged.slice());
    return arranged;
}

// Move `key` so that it sits at `index` of `current` (the columns as they are now, in order). -> the new order, or null when nothing changes or the move is invalid.
function wwTpColMove(scope, current, key, index) {
    const from = current.indexOf(key);
    if (!scope || from < 0 || !Number.isInteger(index)) return null;
    const target = Math.min(current.length - 1, Math.max(0, index));
    if (target === from) return null;
    const next = current.slice();
    next.splice(from, 1);
    next.splice(target, 0, key);
    wwTpCol.orders.set(scope, next.slice());
    wwTpColNotify({ type: "order", scope, key, keys: next.slice() });
    return next;
}

// The user's arrangement back to the default (activation) order.
function wwTpColResetOrder(scope) {
    if (scope && wwTpCol.orders.delete(scope)) wwTpColNotify({ type: "order", scope, key: null, keys: null });
}

function wwTpColHasOrder(scope) {
    return !!scope && wwTpCol.orders.has(scope);
}

// ---- Lifecycle -----------------------------------------------------------------------------------------------------------------------
function wwTpColReset() {
    if (wwTpCol.widths.size === 0 && wwTpCol.timeWidths.size === 0 && wwTpCol.orders.size === 0) return;
    wwTpCol.widths.clear();
    wwTpCol.timeWidths.clear();
    wwTpCol.orders.clear();
    wwTpColNotify({ type: "reset" });
}

// A recording left the workspace: its channels' widths, its Timestamp width and its order go with it. Anything keyed by a source id that no longer exists could
// otherwise be picked up by an unrelated table.
function wwTpColForgetSources(sourceIds, keys) {
    const gone = new Set(sourceIds);
    for (const key of keys || []) wwTpCol.widths.delete(key);
    for (const key of Array.from(wwTpCol.widths.keys())) {
        const match = /^raw:[a-z]+:(.+?)::/.exec(key);
        if (match && gone.has(match[1])) wwTpCol.widths.delete(key);
    }
    for (const id of gone) { wwTpCol.timeWidths.delete("rec:" + id); wwTpCol.orders.delete("rec:" + id); }
}

(function wwTpColInit() {
    if (typeof wwSignalCatalogueSubscribe !== "function") return;   // a stale cached index.html without the catalogue: do nothing
    wwSignalCatalogueSubscribe((event) => {
        if (event.type === "reset") { wwTpColReset(); return; }
        if (event.type !== "removed") return;
        // a removed recording: every id its removed keys name (a channel removed on its own keeps its remembered width: the key may return)
        const index = typeof wwTpSelCatalogueIndex === "function" ? wwTpSelCatalogueIndex() : null;
        const known = new Set();
        if (index) for (const signal of index.values()) { known.add(signal.sourceId); known.add(signal.referenceSourceId); }
        const gone = new Set();
        for (const key of event.keys || []) {
            const match = /^raw:[a-z]+:(.+?)::/.exec(key);
            if (match && !known.has(match[1])) gone.add(match[1]);
        }
        if (gone.size > 0) wwTpColForgetSources(Array.from(gone), []);
    });
})();

// ---- Read-only view, for tests and diagnostics -------------------------------------------------------------------------------------
function wwTpColState() {
    return {
        widths: Object.fromEntries(wwTpCol.widths), timeWidths: Object.fromEntries(wwTpCol.timeWidths),
        orders: Object.fromEntries(Array.from(wwTpCol.orders, ([scope, keys]) => [scope, keys.slice()])),
    };
}

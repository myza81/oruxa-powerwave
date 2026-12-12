// Table selection (Table Page Redesign, Slice S2b): which channels the Table page shows as columns, and which recording tables
// that implies. Page-local state only.
//
// A classic script loaded by index.html after table-sidebar.js, so the shared signal catalogue (wwSignalCatalogue*), the shared
// naming authority (wwChannelDisplayName) and the sidebar's adapter seam (wwTsbSetSelectionAdapter) are already declared.
//
// Principle: shared channel catalogue, shared hierarchy, shared visual conventions, INDEPENDENT page interaction state.
//   * The catalogue stays the only authority for what a channel IS. This file keeps only an identity (the catalogue's stable signal
//     key, "raw:<analog|digital>:<sourceId>::<name>" or "calculated:<id>") and the order columns were activated in; the name,
//     unit and type of a column are read from the catalogue each time they are drawn, so a rename or a metadata update is never
//     out of date and no second naming or unit authority exists.
//   * A channel is identified by its catalogue key, never by its displayed name: two recordings with the same station name, the
//     same trigger time and the same channel names stay distinct, because each key carries the recording's own source id.
//   * The Table's selection is NOT the Waveform's. Nothing here reads or writes ww.displayed, ww.digitalDisplayed, a legend, a plot
//     or any Waveform presentation state, and the Waveform never reads this state.
//   * Nothing is persisted and nothing is fetched. There is no workspace persistence in S2b: the selection lives for the page's
//     lifetime and is cleared by a workspace reset. Sample data arrives with S3.
//
// Model: one table per RECORDING that has at least one active channel. A table is created by the first activation of one of its
// channels, gains a column for each further activation (appended, so the order is the order of activation), loses a column on
// deactivation and disappears with its last column. The table's identity is the channel's `referenceSourceId` (the recording that
// owns its timing), which for a calculated channel is the recording it is grounded on -- so calculated channels fit this model
// structurally without any calculated-channel retrieval (S8).

// ---- State ------------------------------------------------------------------------------------------------------------------
const wwTpSel = {
    columns: new Map(),    // signal key -> frozen descriptor; insertion order = activation order across the page
    tables: new Map(),     // table id (recording source id) -> { id, keys: [signal key, ...] }; insertion order = creation order
    listeners: new Set(),  // functions called with { type, reason, keys }
    sequence: 0,           // activation counter (descriptor.sequence), never reused
    index: null,           // cached Map of signal key -> catalogue signal, valid until the next catalogue event
};

// The catalogue's key for a raw channel (documented in the signal catalogue's header). kind is "analog" | "digital". S8: kind "calculated" names a calculated
// channel by its ID (never its name): `sourceId` is then its reference recording (where it is listed) and `channelName` is the calculated channel's id.
function wwTpSelKey(kind, sourceId, channelName) {
    if (kind === "calculated") return "calculated:" + channelName;
    return "raw:" + kind + ":" + wwChannelKey(sourceId, channelName);
}

// Signal key -> catalogue signal, built once per catalogue change (the catalogue builds a fresh list on every call, and a batch
// of activations or a redraw would otherwise rebuild it for every channel). Every producer publishes its changes, and this
// file's catalogue listener drops the cache on each one.
function wwTpSelCatalogueIndex() {
    if (!wwTpSel.index) {
        wwTpSel.index = new Map();
        for (const signal of wwSignalCatalogueList()) wwTpSel.index.set(signal.key, signal);
    }
    return wwTpSel.index;
}

// ---- Change notification -----------------------------------------------------------------------------------------------------
//   type "selection"  the set of active columns changed (an activation, a deactivation, a removal or a reset)
//   type "metadata"   the columns are unchanged but what the catalogue says about some channel changed (a rename, a timing update)
function wwTpSelSubscribe(listener) {
    wwTpSel.listeners.add(listener);
    return () => { wwTpSel.listeners.delete(listener); };
}

function wwTpSelNotify(event) {
    for (const listener of Array.from(wwTpSel.listeners)) {
        try {
            listener(event);
        } catch (error) {
            console.error("Table selection listener failed", error);
        }
    }
}

// ---- Mutation (the only writers) -----------------------------------------------------------------------------------------------
function wwTpSelAdd(key, index) {
    if (wwTpSel.columns.has(key)) return false;       // never a duplicate column
    const signal = index.get(key);
    if (!signal) return false;                        // a channel the catalogue does not know cannot be selected
    const descriptor = Object.freeze({
        key,
        origin: signal.origin,
        signalType: signal.signalType,
        sourceId: signal.sourceId,
        channelName: signal.name,
        calculatedChannelId: signal.calculatedChannelId,
        tableId: signal.referenceSourceId,
        sequence: ++wwTpSel.sequence,
    });
    wwTpSel.columns.set(key, descriptor);
    let table = wwTpSel.tables.get(descriptor.tableId);
    if (!table) {
        table = { id: descriptor.tableId, keys: [] };
        wwTpSel.tables.set(table.id, table);
    }
    table.keys.push(key);
    return true;
}

function wwTpSelRemove(key) {
    const descriptor = wwTpSel.columns.get(key);
    if (!descriptor) return false;
    wwTpSel.columns.delete(key);
    const table = wwTpSel.tables.get(descriptor.tableId);
    if (table) {
        table.keys = table.keys.filter((candidate) => candidate !== key);
        if (table.keys.length === 0) wwTpSel.tables.delete(table.id);   // the last column takes the table with it
    }
    return true;
}

// Activate / deactivate by catalogue key. Returns the keys that actually changed; one notification per call, whatever its size.
function wwTpSelSetKeys(changes, reason) {
    const index = wwTpSelCatalogueIndex();
    const changed = [];
    for (const { key, active } of changes) {
        if (active ? wwTpSelAdd(key, index) : wwTpSelRemove(key)) changed.push(key);
    }
    if (changed.length > 0) wwTpSelNotify({ type: "selection", reason, keys: changed });
    return changed;
}

function wwTpSelClear(reason) {
    if (wwTpSel.columns.size === 0) return;
    const keys = Array.from(wwTpSel.columns.keys());
    wwTpSel.columns.clear();
    wwTpSel.tables.clear();
    wwTpSelNotify({ type: "selection", reason, keys });
}

// ---- Read side ----------------------------------------------------------------------------------------------------------------
function wwTpSelIsActiveKey(key) {
    return wwTpSel.columns.has(key);
}

// [{ id, keys }] in creation order. Copies: a caller cannot change the model through them.
function wwTpSelTables() {
    return Array.from(wwTpSel.tables.values(), (table) => ({ id: table.id, keys: table.keys.slice() }));
}

// What a column IS, read from the catalogue and the shared naming authority at the moment of asking; null when the catalogue no
// longer holds the channel. displayName is the same name the sidebar row shows (a custom name for an analog channel; a digital
// channel keeps its own).
function wwTpSelColumnInfo(key) {
    const descriptor = wwTpSel.columns.get(key);
    const signal = descriptor && wwTpSelCatalogueIndex().get(key);
    if (!signal) return null;
    return {
        key,
        origin: signal.origin,
        signalType: signal.signalType,
        engineeringType: signal.engineeringType,
        sourceId: signal.sourceId,
        sourceName: signal.sourceName,
        referenceSourceId: signal.referenceSourceId,
        channelName: signal.name,
        displayName: signal.origin === "calculated" ? wwCalculatedChannelDisplayText(signal.definition)
            : signal.signalType === "digital" ? signal.name : wwChannelDisplayName(signal.sourceId, signal.name),
        unit: signal.unit,
        tableId: descriptor.tableId,
        sequence: descriptor.sequence,
        // S8: a calculated column is identified by its id; the recording it is drawn under (and aligned by) is its reference recording
        calculatedChannelId: signal.origin === "calculated" ? signal.calculatedChannelId : null,
        definition: signal.origin === "calculated" ? signal.definition : null,
    };
}

// ---- The adapter the Table sidebar draws from and acts through (contract: table-sidebar.js) -------------------------------------
const WW_TPSEL_ADAPTER = Object.freeze({
    isActive(kind, sourceId, channelName) {
        return wwTpSelIsActiveKey(wwTpSelKey(kind, sourceId, channelName));
    },
    setActive(changes) {
        wwTpSelSetKeys(changes.map((change) => ({ key: wwTpSelKey(change.kind, change.sourceId, change.channelName), active: !!change.active })), "sidebar");
    },
    subscribe(listener) {
        return wwTpSelSubscribe((event) => { if (event.type === "selection") listener(); });
    },
});

// ---- Workspace lifecycle (the shared signal catalogue; no polling, no reload) -------------------------------------------------------
// removed  a source or a calculated channel went away: its columns go, and a table that loses its last column goes with them
// reset    the workspace was reset: nothing selected
// updated  / presentation   a channel's metadata or name changed: the columns stay, their headers and the sidebar row are redrawn
// added    nothing: a new channel is never selected on its own
// Whatever the event, a column whose channel the catalogue no longer holds is dropped, so a missed event cannot leave a dead column.
function wwTpSelOnCatalogueEvent(event) {
    wwTpSel.index = null;
    if (event.type === "reset") {
        wwTpSelClear("reset");
        return;
    }
    if (wwTpSel.columns.size > 0) {
        const doomed = [];
        if (event.type === "removed") for (const key of event.keys || []) if (wwTpSel.columns.has(key)) doomed.push(key);
        const index = wwTpSelCatalogueIndex();
        for (const key of wwTpSel.columns.keys()) if (!index.has(key) && !doomed.includes(key)) doomed.push(key);
        if (doomed.length > 0) wwTpSelSetKeys(doomed.map((key) => ({ key, active: false })), event.type === "removed" ? "removed" : "pruned");
    }
    if (event.type === "updated" || event.type === "presentation") {
        wwTpSelNotify({ type: "metadata", reason: event.type, keys: event.keys || [], channelKey: event.channelKey || null });
    }
}

(function wwTpSelInit() {
    if (typeof wwSignalCatalogueSubscribe !== "function") return;   // a stale cached index.html without the catalogue: do nothing
    wwSignalCatalogueSubscribe(wwTpSelOnCatalogueEvent);
})();

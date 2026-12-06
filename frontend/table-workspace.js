// Table workspace (Table Page Redesign, Slice S2b): one independent table container per recording that has an active channel, each with
// a structural timestamp column and one header per active channel. Drawn from the page-local selection model (table-selection.js).
//
// A classic script loaded by index.html after table-selection.js. It also connects the Table sidebar to that model: the sidebar draws
// "active" from, and sends clicks to, WW_TPSEL_ADAPTER (the contract in table-sidebar.js).
//
// S2b built the STRUCTURE (a container, a timestamp column and one header per channel); S3 gives it data: the sample rows are drawn by
// table-grid.js (virtualised) from the cache and request lifecycle of table-data.js, with text from table-format.js. This file still
// owns only the containers and their headers: it creates a grid for each container (wwTpGridAttach), tells it which columns are active
// (wwTpGridSetColumns) and detaches it when the container goes. It performs no request and formats no value itself. Column resizing,
// reordering, copying, time filtering, synchronisation and export are later slices.
//
// Per-table time controls (Slice S4): each container carries its OWN toolbar (From, To, Apply, Reset, Go to Time, Export) directly under its
// identification header, built by table-time.js (wwTpTimeToolbarHtml) and given its state, listeners and request lifecycle there
// (wwTpTimeAttach / wwTpTimeDetach). The toolbar is outside the virtualised sample region, so it stays put while the grid scrolls and moves with
// its table when the outer workspace scrolls. The workspace-level toolbar keeps only Synchronise.
//
// Layout: every container is a direct `section.ww-tp-table` child of #wwTpWorkspace, which is exactly what S1's adaptive layout counts
// (data-table-count, kept by table-page.js): zero tables show the empty state, one fills the workspace, two share it equally, three or
// more scroll in the workspace. Nothing here measures or sets a height. Only containers this file created (marked data-ww-tp-managed)
// are ever changed or removed; any other child of the workspace is left alone.
//
// Identity: a table is keyed by its recording's source id, never by its substation, display name or trigger time, so two recordings that
// share all three stay two tables. A channel header is keyed by the catalogue's signal key. The tables are listed in the same order the
// sidebar lists their recordings (the shared hierarchy builder), and a table's columns in the order they were activated.
//
// No ids are created for tables or columns (data-* attributes and classes only), and no event listener is attached to them, so a redraw
// can neither duplicate an id nor stack a handler.

const WW_TP_WS_RENDERED = new WeakMap();   // header element -> the HTML last drawn into it (an unchanged header is left alone)

// Recording source id -> { position, title, fullTitle } in the sidebar's own order (event date, substation, then trigger time, newest
// first), from the same hierarchy builder and the same trigger / file labels the tree uses.
function wwTpWsRecordingOrder() {
    const order = new Map();
    const sources = typeof wwTsbGetSources === "function" ? wwTsbGetSources() : [];
    for (const dateGroup of wwHcgBuildHierarchy(sources)) {
        for (const stationGroup of dateGroup.stations) {
            for (const entry of stationGroup.recordings) {
                const label = wwHcgRecordingLabel(entry);
                const when = (entry.trigger ? entry.trigger.date + " " : "") + label.clock;
                order.set(entry.sourceId, {
                    position: order.size,
                    title: stationGroup.label + " · " + when + (label.extra ? " · " + label.extra : ""),
                    fullTitle: stationGroup.label + "\n" + label.title,
                });
            }
        }
    }
    return order;
}

function wwTpWsCreateTable(tableId) {
    const section = document.createElement("section");
    section.className = "ww-tp-table";
    section.setAttribute("data-ww-tp-managed", "");
    section.setAttribute("data-table-id", tableId);
    section.innerHTML =
        '<header class="ww-tp-table-head"><span class="ww-tp-table-title"></span><span class="ww-tp-table-status" role="status" aria-live="polite"></span>' +
        '<span class="ww-tp-table-count"></span></header>' +
        wwTpTimeToolbarHtml() +
        '<div class="ww-tp-table-scroll" tabindex="0" role="region"><table class="ww-tp-grid">' +
        '<colgroup></colgroup>' +
        '<thead><tr><th scope="col" class="ww-tp-col ww-tp-col--time" data-column="timestamp"><span class="ww-tp-col-name">Timestamp</span>' +
        '<span class="ww-tp-col-sub"></span></th></tr></thead>' +
        '<tbody></tbody></table></div>';
    return section;
}

// The header of one channel column, from what the catalogue says about it right now.
function wwTpWsHeaderHtml(info) {
    const name = info.signalType === "digital" ? escapeHtml(info.displayName) : wwChannelDisplayNameHtml(info.sourceId, info.channelName);
    const unit = info.unit ? ' <span class="ww-tp-col-unit">(' + escapeHtml(info.unit) + ")</span>" : "";
    return '<span class="ww-tp-col-name">' + name + "</span>" + unit;
}

function wwTpWsHeaderTitle(info) {
    return [info.displayName + (info.unit ? " (" + info.unit + ")" : ""), info.engineeringType, info.sourceName].filter(Boolean).join("\n");
}

// Bring one container's header row and caption in line with the model (keyed: an unchanged header keeps its element).
function wwTpWsReconcileTable(section, table, recording) {
    const title = recording ? recording.title : "";
    const headerRow = section.querySelector("thead tr");
    const timeHeader = headerRow.querySelector('[data-column="timestamp"]');
    const existing = new Map();
    for (const th of headerRow.querySelectorAll("th[data-column-key]")) existing.set(th.getAttribute("data-column-key"), th);

    const headers = [];
    let fallbackTitle = "";
    for (const key of table.keys) {
        const info = wwTpSelColumnInfo(key);
        if (!info) continue;
        if (!fallbackTitle) fallbackTitle = info.sourceName || table.id;
        let th = existing.get(key);
        if (!th) {
            th = document.createElement("th");
            th.setAttribute("scope", "col");
            th.className = "ww-tp-col ww-tp-col--channel";
            th.setAttribute("data-column-key", key);
        }
        const html = wwTpWsHeaderHtml(info);
        if (WW_TP_WS_RENDERED.get(th) !== html) {
            th.innerHTML = html;
            WW_TP_WS_RENDERED.set(th, html);
        }
        th.setAttribute("data-channel-kind", info.signalType);
        th.setAttribute("data-source-id", info.sourceId);
        th.setAttribute("data-channel-name", info.channelName);
        th.title = wwTpWsHeaderTitle(info);
        headers.push(th);
    }
    const children = [timeHeader, ...headers];
    const current = Array.from(headerRow.children);
    if (children.length !== current.length || children.some((node, i) => node !== current[i])) headerRow.replaceChildren(...children);
    // the grid draws the rows under exactly these columns, in this order
    wwTpGridSetColumns(table.id, table.keys.map((key) => wwTpSelColumnInfo(key)).filter(Boolean).map((info) => ({
        key: info.key, kind: info.signalType, name: info.channelName, origin: info.origin,
    })));

    const heading = title || fallbackTitle;
    const titleEl = section.querySelector(".ww-tp-table-title");
    titleEl.textContent = heading;
    titleEl.title = recording ? recording.fullTitle : "";
    section.setAttribute("aria-label", heading + " table");
    const toolbar = section.querySelector(".ww-tp-table-toolbar");
    if (toolbar) toolbar.setAttribute("aria-label", heading + " time controls");
    section.querySelector(".ww-tp-table-scroll").setAttribute("aria-label", heading + " sample data");
    section.querySelector(".ww-tp-table-count").textContent = headers.length + (headers.length === 1 ? " channel" : " channels");
    section.setAttribute("data-column-count", String(headers.length));
}

// The nearest managed table before `node` in the workspace, or null.
function wwTpWsPreviousManaged(node) {
    for (let sibling = node.previousElementSibling; sibling; sibling = sibling.previousElementSibling) {
        if (sibling.matches("section.ww-tp-table[data-ww-tp-managed]")) return sibling;
    }
    return null;
}

// Put the tables in order moving ONLY those that are out of place. A node that is removed and inserted again loses its scroll position,
// so a new table is inserted where it belongs and every other table stays exactly where it is, with its scroll position; a table that
// really has to move gets its scroll position back.
function wwTpWsPlaceSections(workspace, sections) {
    let previous = null;
    for (const section of sections) {
        if (section.parentNode !== workspace || wwTpWsPreviousManaged(section) !== previous) {
            const scroll = section.querySelector(".ww-tp-table-scroll");
            const position = scroll ? { top: scroll.scrollTop, left: scroll.scrollLeft } : null;
            if (previous) {
                previous.after(section);
            } else {
                let anchor = workspace.querySelector(":scope > section.ww-tp-table[data-ww-tp-managed]");
                if (anchor === section) anchor = wwTpWsNextManaged(section);
                workspace.insertBefore(section, anchor);   // before the first table, or at the end when there is none
            }
            if (scroll && position && (position.top || position.left)) { scroll.scrollTop = position.top; scroll.scrollLeft = position.left; }
        }
        previous = section;
    }
}

function wwTpWsNextManaged(node) {
    for (let sibling = node.nextElementSibling; sibling; sibling = sibling.nextElementSibling) {
        if (sibling.matches("section.ww-tp-table[data-ww-tp-managed]")) return sibling;
    }
    return null;
}

// Redraw the tables from the model. Idempotent; called after every selection, metadata or source-list change.
function wwTpWsRender() {
    const workspace = document.getElementById("wwTpWorkspace");
    if (!workspace) return;

    const recordings = wwTpWsRecordingOrder();
    const tables = wwTpSelTables().map((table, created) => ({ table, created }));
    tables.sort((a, b) => {
        const pa = recordings.has(a.table.id) ? recordings.get(a.table.id).position : Infinity;
        const pb = recordings.has(b.table.id) ? recordings.get(b.table.id).position : Infinity;
        return pa === pb ? a.created - b.created : pa - pb;
    });

    const existing = new Map();
    for (const section of workspace.querySelectorAll(":scope > section.ww-tp-table[data-ww-tp-managed]")) existing.set(section.getAttribute("data-table-id"), section);
    const wanted = new Set(tables.map(({ table }) => table.id));
    for (const [id, section] of existing) {
        if (wanted.has(id)) continue;
        wwTpGridDetach(id);
        wwTpTimeDetach(id);
        section.remove();
    }

    const sections = [];
    for (const { table } of tables) {
        let section = existing.get(table.id);
        if (!section) {
            section = wwTpWsCreateTable(table.id);
            wwTpGridAttach(section, table.id);
            wwTpTimeAttach(section, table.id);
        }
        wwTpWsReconcileTable(section, table, recordings.get(table.id) || null);
        sections.push(section);
    }
    wwTpWsPlaceSections(workspace, sections);
    if (typeof wwTpSyncLayoutState === "function") wwTpSyncLayoutState();   // the count drives the layout; do not wait for the observer
}

function wwTpWsRenderSafely() {
    try {
        wwTpWsRender();
    } catch (error) {
        console.error("Table workspace render failed", error);
    }
}

(function wwTpWsInit() {
    if (!document.getElementById("wwTpWorkspace") || typeof wwTsbSetSelectionAdapter !== "function" || typeof wwTpSelSubscribe !== "function") return;

    wwTpSelSubscribe((event) => {
        wwTpWsRenderSafely();
        // A renamed analog channel also changes its name in the Table sidebar (the shared refresh only reaches the Waveform's row).
        if (event.type === "metadata" && event.reason === "presentation") {
            const index = wwTpSelCatalogueIndex();
            for (const key of event.keys) {
                const signal = index.get(key);
                if (signal && signal.origin === "raw" && signal.signalType === "analog") wwTsbRefreshChannelRow(signal.sourceId, signal.name, signal.definition);
            }
        }
    });
    if (typeof wwTsbSubscribeSources === "function") wwTsbSubscribeSources(wwTpWsRenderSafely);

    // The Table sidebar now draws from, and acts through, the page-local selection.
    wwTsbSetSelectionAdapter(WW_TPSEL_ADAPTER);
})();

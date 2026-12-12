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
// reordering, copying and export are later slices.
//
// Per-table time controls (Slice S4): each container carries its OWN toolbar (From, To, Apply, Reset, Go to Time, Export) directly under its
// identification header, built by table-time.js (wwTpTimeToolbarHtml) and given its state, listeners and request lifecycle there
// (wwTpTimeAttach / wwTpTimeDetach). The toolbar is outside the virtualised sample region, so it stays put while the grid scrolls and moves with
// its table when the outer workspace scrolls. The workspace-level toolbar keeps only Synchronise.
//
// Synchronised tables (Slice S5b, owner decisions D1-D8). When Synchronise is ON, table-sync.js prepares each authoritative group that has two or more
// participating recordings and tells this file (wwTpSyncPresentation) which groups are READY. A ready group is drawn by the SAME container, grid,
// toolbar and layout as an independent table (`section.ww-tp-table`, id `sync:<groupId>`): its header names the group, its columns are those of every
// participating recording in the order the channels were activated, and its rows are the backend's exact canonical union. It takes the position of the
// first of its recordings in the sidebar order. The independent tables of its recordings are HIDDEN, not destroyed (`hidden`, data-sync-replaced): their
// grid, time state, drafts and scroll position stay, so Unsynchronise returns them exactly as they were, and they are removed only by the selection
// model (a table that loses its last channel). A group that is not ready (preparing, refused, over a resource limit, failed) leaves its independent
// tables in place and shows one note, inside the first of them.
//
// Layout: every container is a direct `section.ww-tp-table` child of #wwTpWorkspace, which is exactly what S1's adaptive layout counts
// (data-table-count, kept by table-page.js, hidden containers excluded): zero tables show the empty state, one fills the workspace, two share it
// equally, three or more scroll in the workspace. Nothing here measures or sets a height. Only containers this file created (marked
// data-ww-tp-managed) are ever changed or removed; any other child of the workspace is left alone.
//
// Identity: a table is keyed by its recording's source id, never by its substation, display name or trigger time, so two recordings that
// share all three stay two tables; a synchronised table by `sync:<groupId>` (a presentation id; the displayed "Synchronised Group N" is a label
// only). A channel header is keyed by the catalogue's signal key. The tables are listed in the same order the sidebar lists their recordings
// (the shared hierarchy builder), and a table's columns in the order they were activated.
//
// No ids are created for tables or columns (data-* attributes and classes only). One delegated listener on the workspace handles the group notes'
// Retry button, so a redraw can neither duplicate an id nor stack a handler.

// S7-2: the 6 px resize handle on a header's right edge (table-column-interact.js owns its behaviour; the markup is part of the header's own HTML, so it survives redraws)
const WW_TP_WS_RESIZE_HANDLE = '<span class="ww-tp-col-resize" aria-hidden="true"></span>';

const WW_TP_WS_RENDERED = new WeakMap();   // header element -> the HTML last drawn into it (an unchanged header is left alone)

// The approved wording of the group's information icon (DEC-221 Amendment 12, D2). Nothing else is claimed about alignment.
const WW_TP_WS_SYNC_INFO = "Samples are aligned using exact stored timestamp keys, without interpolation or resampling. Timestamp precision depends on the " +
    "source recording and importer. Matching timestamps do not guarantee physical simultaneity.";
const WW_TP_WS_SYNC_INFO_TOD = "Clock-time alignment only. Calendar dates are unverified.";
const WW_TP_WS_SYNC_INFO_MISSING = "Blank cells indicate that no native sample exists at that timestamp.";

// Recording source id -> { position, title, fullTitle, station, when, extra } in the sidebar's own order (event date, substation, then trigger time,
// newest first), from the same hierarchy builder and the same trigger / file labels the tree uses.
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
                    station: stationGroup.label, when, extra: label.extra || "", clock: label.clock, date: entry.trigger ? entry.trigger.date : "",
                });
            }
        }
    }
    return order;
}

// The recording line of a synchronised column header (D3): the substation label; where several participating recordings share it, the existing recording
// discriminator (trigger date and clock, and the file / extra text); where labels STILL collide, a stable ordinal taken from the recordings' own ids --
// never from their sidebar position, which moves when another recording is uploaded. -> Map(source id -> short label)
function wwTpWsRecordingLabels(sourceIds, order) {
    const info = (id) => order.get(id) || { station: id, when: "", clock: "", date: "", extra: "" };
    const dates = new Set(sourceIds.map((id) => info(id).date));
    const stamp = (id) => (dates.size <= 1 ? info(id).clock : info(id).when);            // the date only when the recordings are on different dates
    const levels = [(id) => info(id).station, (id) => (info(id).station + " · " + stamp(id)).trim(), (id) => (info(id).station + " · " + stamp(id) + (info(id).extra ? " · " + info(id).extra : "")).trim()];
    const labels = new Map(sourceIds.map((id) => [id, levels[0](id)]));
    for (const level of levels.slice(1)) {
        const counts = new Map();
        for (const label of labels.values()) counts.set(label, (counts.get(label) || 0) + 1);
        for (const id of sourceIds) if (counts.get(labels.get(id)) > 1) labels.set(id, level(id));
    }
    const counts = new Map();
    for (const label of labels.values()) counts.set(label, (counts.get(label) || 0) + 1);
    const seen = new Map();
    for (const id of sourceIds.slice().sort()) {
        const label = labels.get(id);
        if (counts.get(label) <= 1) continue;
        const n = (seen.get(label) || 0) + 1;
        seen.set(label, n);
        labels.set(id, label + " #" + n);
    }
    return labels;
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
        '<thead><tr><th scope="col" class="ww-tp-col ww-tp-col--time" data-column="timestamp" tabindex="0"><span class="ww-tp-col-name">Timestamp</span>' +
        '<span class="ww-tp-col-sub"></span>' + WW_TP_WS_RESIZE_HANDLE + '</th></tr></thead>' +
        '<tbody></tbody></table></div>';
    return section;
}

// What the BACKEND last said about a calculated column of this table (availability, reason, qualifier, result revision), or null (a raw column, or nothing read yet).
function wwTpWsCalculatedState(info, tableId, synchronised) {
    if (info.origin !== "calculated") return null;
    const colId = synchronised ? wwTpDataSyncColumnId(info.referenceSourceId, "calculated", info.displayName, info.calculatedChannelId)
        : wwTpDataColumnId("calculated", info.displayName, info.calculatedChannelId);
    return wwTpDataColumnState(wwTpGridDataId(tableId), colId);
}

// The header of one channel column, from what the catalogue says about it right now. `recordingLabel` (synchronised tables only) is the second line. A calculated
// column (S8) carries the existing "f" mark, and -- from the backend's own answer about its result -- a flag for an exploratory (amber), stale or unavailable result.
function wwTpWsHeaderHtml(info, recordingLabel, state) {
    const calculated = info.origin === "calculated";
    const name = calculated ? wwCalculatedChannelNameHtml(info.definition)
        : info.signalType === "digital" ? escapeHtml(info.displayName) : wwChannelDisplayNameHtml(info.sourceId, info.channelName);
    const mark = calculated ? '<span class="ww-tp-col-calc" aria-hidden="true">\u0192</span> ' : "";
    const unit = info.unit ? ' <span class="ww-tp-col-unit">(' + escapeHtml(info.unit) + ")</span>" : "";
    let flag = "";
    if (state && state.availability === "stale") flag = '<span class="ww-tp-col-flag ww-tp-col-flag--stale" title="' + escapeHtml(wwTpGridCalcStateTitle("stale", state.reason, state.message)) + '">Stale</span>';
    else if (state && state.availability !== "available") flag = '<span class="ww-tp-col-flag ww-tp-col-flag--unavailable" title="' + escapeHtml(wwTpGridCalcStateTitle("unavailable", state.reason, state.message)) + '">Unavailable</span>';
    else if (state && state.qualifier === "exploratory") {
        flag = '<span class="ww-tp-col-flag ww-tp-col-flag--exploratory" role="img" aria-label="Exploratory result" title="' + escapeHtml(WW_TP_WS_EXPLORATORY_TEXT) + '">\u26A0</span>';
    }
    const sub = recordingLabel ? '<span class="ww-tp-col-sub ww-tp-col-recording">' + escapeHtml(recordingLabel) + "</span>" : "";
    return '<span class="ww-tp-col-name">' + mark + name + "</span>" + unit + (flag ? " " + flag : "") + sub + WW_TP_WS_RESIZE_HANDLE;
}

const WW_TP_WS_EXPLORATORY_TEXT = "Exploratory result: an input recording's calibration is unverified. Absolute accuracy is unconfirmed; PU, phasor and compliance assessments are restricted.";

// The informational header tooltip of a calculated column (S8-O7): the calculation, the reference recording and its parameters, then -- only when it applies -- the
// result-specific limitation. One native tooltip (UAT-004: the nearest title wins), no permanent text in the header.
function wwTpWsCalculatedTitle(info, state) {
    const calc = info.definition || {};
    const order = wwTpWsRecordingOrder();
    const reference = order.has(info.referenceSourceId) ? order.get(info.referenceSourceId).title : "";
    const parameters = Object.keys(calc.parameters || {}).sort().filter((key) => ["string", "number", "boolean"].includes(typeof calc.parameters[key]))
        .map((key) => key + " = " + calc.parameters[key]).join(", ");
    const lines = [info.displayName + (info.unit ? " (" + info.unit + ")" : ""), "Calculated channel \u00B7 " + (calc.operation || "calculation").replace(/_/g, " "),
        reference ? "Reference recording: " + reference : "", parameters ? "Parameters: " + parameters : ""];
    if (state && state.availability === "stale") lines.push("Stale \u2014 recalculation required. " + wwTpGridCalcStateTitle("stale", state.reason, state.message));
    else if (state && state.availability !== "available") lines.push("Unavailable: " + wwTpGridCalcStateTitle("unavailable", state.reason, state.message));
    else if (state && state.qualifier === "exploratory") lines.push(WW_TP_WS_EXPLORATORY_TEXT);
    return lines.filter(Boolean).join("\n");
}

function wwTpWsHeaderTitle(info, fullRecordingTitle, state) {
    if (info.origin === "calculated") return wwTpWsCalculatedTitle(info, state);
    return [info.displayName + (info.unit ? " (" + info.unit + ")" : ""), info.engineeringType, fullRecordingTitle || info.sourceName].filter(Boolean).join("\n");
}

// Bring one container's header row and caption in line with the model (keyed: an unchanged header keeps its element). `sync` (a synchronised table
// only): { labels: Map(source id -> recording line), order } -- the caption is then the group header's, drawn by wwTpWsUpdateSyncHead.
function wwTpWsReconcileTable(section, table, recording, sync) {
    const title = recording ? recording.title : "";
    // S5c-6 (OP-F1A): this function makes and keeps the header cell of EVERY channel column (they are not all in the DOM: the grid draws only the run of
    // columns near the viewport and puts the cells of that run into the header row), so the cells are kept here, keyed, whether attached or not.
    const existing = section.__tpHeaders || new Map();

    const headers = [];
    const infos = [];
    let fallbackTitle = "";
    // S7: the columns in the user's arrangement (table-columns.js is the only authority for it); the arranged list is what the grid, the headers, the data layer,
    // the selection and the per-table export all see, so a value can never be shown under another channel's header
    const scope = typeof wwTpColScopeOf === "function" ? wwTpColScopeOf(table.id) : null;
    const orderedKeys = typeof wwTpColArrange === "function" ? wwTpColArrange(scope, table.keys) : table.keys;
    for (const key of orderedKeys) {
        const info = wwTpSelColumnInfo(key);
        if (!info) continue;
        infos.push(info);
        if (!fallbackTitle) fallbackTitle = info.sourceName || table.id;
        let th = existing.get(key);
        if (!th) {
            th = document.createElement("th");
            th.setAttribute("scope", "col");
            th.className = "ww-tp-col ww-tp-col--channel";
            th.setAttribute("tabindex", "-1");                    // S7-2: focusable by the header arrow keys; the Timestamp header is the one tab stop
            th.setAttribute("data-column-key", key);
        }
        // a calculated column is listed, aligned and exported under its REFERENCE recording
        const recordingId = info.origin === "calculated" ? info.referenceSourceId : info.sourceId;
        const state = wwTpWsCalculatedState(info, table.id, !!sync);
        const html = wwTpWsHeaderHtml(info, sync ? sync.labels.get(recordingId) : null, state);
        if (WW_TP_WS_RENDERED.get(th) !== html) {
            th.innerHTML = html;
            WW_TP_WS_RENDERED.set(th, html);
        }
        th.setAttribute("data-channel-kind", info.origin === "calculated" ? "calculated" : info.signalType);
        th.setAttribute("data-source-id", recordingId);
        th.setAttribute("data-channel-name", info.origin === "calculated" ? info.calculatedChannelId : info.channelName);
        th.title = wwTpWsHeaderTitle(info, sync && sync.order.has(recordingId) ? sync.order.get(recordingId).fullTitle : null, state);
        headers.push(th);
    }
    section.__tpHeaders = new Map(headers.map((th) => [th.getAttribute("data-column-key"), th]));
    // the grid draws the rows under exactly these columns, in this order, and places their header cells (the run it draws) in the header row
    wwTpGridSetColumns(table.id, infos.map((info, i) => ({
        key: info.key, kind: info.origin === "calculated" ? "calculated" : info.signalType, name: info.origin === "calculated" ? info.displayName : info.channelName,
        origin: info.origin, calculatedChannelId: info.calculatedChannelId || undefined,
        sourceId: sync ? (info.origin === "calculated" ? info.referenceSourceId : info.sourceId) : undefined, header: headers[i],
        width: typeof wwTpColWidth === "function" ? wwTpColWidth(info.key) : undefined,
    })));
    if (typeof wwTpColTimeWidth === "function") wwTpGridSetTimeWidth(table.id, wwTpColTimeWidth(scope));

    const heading = sync ? sync.heading : title || fallbackTitle;
    if (!sync) {
        const titleEl = section.querySelector(".ww-tp-table-title");
        titleEl.textContent = heading;
        titleEl.title = recording ? recording.fullTitle : "";
    }
    section.setAttribute("aria-label", heading + " table");
    const toolbar = section.querySelector(".ww-tp-table-toolbar");
    if (toolbar) toolbar.setAttribute("aria-label", heading + " time controls");
    section.querySelector(".ww-tp-table-scroll").setAttribute("aria-label", heading + " sample data");
    section.querySelector(".ww-tp-table-count").textContent = headers.length + (headers.length === 1 ? " channel" : " channels");
    section.setAttribute("data-column-count", String(headers.length));
}

// ---- The synchronised group's header (D2) ---------------------------------------------------------------------------------------------------
const WW_TP_WS_LINK_ICON = '<svg viewBox="0 0 16 16" width="14" height="14" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" aria-hidden="true" focusable="false">' +
    '<path d="M6.5 9.5l3-3M7 4.5l1-1a2.5 2.5 0 013.5 3.5l-1 1M9 11.5l-1 1A2.5 2.5 0 014.5 9l1-1"/></svg>';
const WW_TP_WS_INFO_ICON = '<svg viewBox="0 0 16 16" width="14" height="14" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" aria-hidden="true" focusable="false">' +
    '<circle cx="8" cy="8" r="6.2"/><path d="M8 7.2v4M8 4.8v.1"/></svg>';

function wwTpWsSyncInfoText(kind) {
    return WW_TP_WS_SYNC_INFO + (kind === "time_of_day" ? " " + WW_TP_WS_SYNC_INFO_TOD : "") + " " + WW_TP_WS_SYNC_INFO_MISSING;
}

function wwTpWsCreateSyncTable(tableId, groupId) {
    const section = wwTpWsCreateTable(tableId);
    section.setAttribute("data-sync-group", groupId);
    const head = section.querySelector(".ww-tp-table-head");
    head.classList.add("ww-tp-sync-head");
    head.innerHTML =
        '<span class="ww-tp-sync-icon" aria-hidden="true">' + WW_TP_WS_LINK_ICON + '</span>' +
        '<span class="ww-tp-table-title ww-tp-sync-title"></span>' +
        '<span class="ww-tp-sync-info" role="img" tabindex="0">' + WW_TP_WS_INFO_ICON + '</span>' +
        '<span class="ww-tp-sync-origin"><span class="ww-tp-sync-origin-label">Group origin</span> <span class="ww-tp-sync-origin-value"></span></span>' +
        '<span class="ww-tp-sync-participants"></span>' +
        '<span class="ww-tp-table-status" role="status" aria-live="polite"></span>' +
        '<span class="ww-tp-table-count"></span>';
    return section;
}

// The group origin, from the backend's metadata of the prepared revision (the group's own origin: the earliest recording's start): never derived from
// the rows, the selection or the sidebar's date groups, and never named an event or fault time. A Time-of-Day group shows a clock time only.
function wwTpWsSyncOriginText(meta) {
    if (!meta) return "";
    return wwTpFmtInputText(meta, 0);
}

function wwTpWsUpdateSyncHead(section, number, ready, count, updating) {
    const meta = wwTpDataMeta(ready.dataId);
    const kind = meta ? meta.kind : ready.group.kind;
    const title = section.querySelector(".ww-tp-sync-title");
    const text = "Synchronised Group " + number;
    if (title.textContent !== text) title.textContent = text;
    const info = section.querySelector(".ww-tp-sync-info");
    const infoText = wwTpWsSyncInfoText(kind);
    if (info.getAttribute("aria-label") !== infoText) { info.setAttribute("aria-label", infoText); info.title = infoText; }
    const origin = wwTpWsSyncOriginText(meta);
    const originEl = section.querySelector(".ww-tp-sync-origin-value");
    if (originEl.textContent !== origin) originEl.textContent = origin;
    section.querySelector(".ww-tp-sync-origin").hidden = !origin;
    const participants = section.querySelector(".ww-tp-sync-participants");
    const label = count + (count === 1 ? " recording" : " recordings");
    if (participants.textContent !== label) participants.textContent = label;
    // D7: while a participant is being added the previous result stays, clearly labelled, and its time controls are disabled (table-time.js reads the attribute)
    let marker = section.querySelector(".ww-tp-sync-updating");
    if (updating) {
        if (!marker) {
            marker = document.createElement("span");
            marker.className = "ww-tp-sync-updating";
            marker.setAttribute("role", "status");
            section.querySelector(".ww-tp-sync-participants").after(marker);
        }
        const text = "Previous result · Updating to " + updating.count + (updating.count === 1 ? " recording" : " recordings");
        if (marker.textContent !== text) marker.textContent = text;
        section.setAttribute("data-sync-updating", "");
    } else {
        if (marker) marker.remove();
        section.removeAttribute("data-sync-updating");
    }
    wwTpTimeRefresh(section.getAttribute("data-table-id"));
    section.setAttribute("data-sync-number", String(number));
    section.setAttribute("data-sync-kind", kind || "");
}

// ---- Group notes (D7): feedback near the affected presentation, one per group, inside the first of its independent tables ------------------------------
function wwTpWsRefusalText(refusals, participants, order) {
    const named = Array.from(new Set(participants.concat(refusals.map((r) => r.source_id).filter(Boolean))));
    const labels = wwTpWsRecordingLabels(named, order);
    const label = (id) => (labels.has(id) ? labels.get(id) : id);
    const lines = refusals.map((r) => {
        const who = r.source_id ? label(r.source_id) + ": " : "";
        const bridge = r.source_id && participants.indexOf(r.source_id) < 0 ? " (a recording of this group that is not displayed, but links its timing)" : "";
        return who + r.message + bridge;
    });
    return "These recordings cannot be synchronised, so they are shown as independent tables. " + Array.from(new Set(lines)).join(" ");
}

function wwTpWsNoteContent(group, order, progress) {
    if (group.status === "scheduled" || group.status === "preparing") {
        // no percentage is ever shown; with several groups in flight the actual number of groups already ready may be (refused and failed groups are not counted)
        const count = progress && progress.total > 1 ? " (" + progress.ready + " of " + progress.total + " groups ready)" : "";
        return { kind: "preparing", text: "Preparing the synchronised table…" + count, retry: false };
    }
    if (group.status === "refused") return { kind: "refused", text: wwTpWsRefusalText(group.refusals, group.participants, order), retry: false };
    if (["resource", "busy", "network", "failed"].indexOf(group.status) >= 0) return { kind: group.status, text: group.message, retry: true };
    return null;
}

function wwTpWsReconcileNote(section, content, groupId, retryAt) {
    let note = section.querySelector(":scope > .ww-tp-sync-note");
    if (!content) { if (note) note.remove(); return; }
    if (!note) {
        note = document.createElement("div");
        note.className = "ww-tp-sync-note";
        note.setAttribute("role", "status");
        note.setAttribute("aria-live", "polite");
        section.querySelector(".ww-tp-table-scroll").before(note);
    }
    note.setAttribute("data-sync-group", groupId);
    note.setAttribute("data-kind", content.kind);
    const waiting = content.retry && retryAt && Date.now() < retryAt;
    const signature = content.text + "|" + content.retry + "|" + (waiting ? "wait" : "");
    if (note.__sig === signature) return;
    note.__sig = signature;
    note.replaceChildren();
    const text = document.createElement("span");
    text.className = "ww-tp-sync-note-text";
    text.textContent = content.text + (waiting ? " Retry becomes available when the server's requested wait is over." : "");
    note.append(text);
    if (content.retry) {
        const retry = document.createElement("button");
        retry.type = "button";
        retry.className = "ww-tp-sync-retry";
        retry.setAttribute("data-action", "sync-retry");
        retry.textContent = "Retry";
        if (waiting) { retry.disabled = true; retry.title = "The server asked to wait before trying again"; }
        note.append(" ", retry);
    }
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

// Hide an independent table a ready synchronised group replaces -- NOT destroy it (see the header comment). Its scroll position is remembered
// first (a hidden box loses it) and handed back to the grid when the table is shown again.
function wwTpWsSetReplaced(section, groupId) {
    const scroll = section.querySelector(".ww-tp-table-scroll");
    if (groupId) {
        if (!section.hidden && scroll) section.__scroll = { top: scroll.scrollTop, left: scroll.scrollLeft };
        section.setAttribute("data-sync-replaced", groupId);
        section.hidden = true;
    } else if (section.hidden) {
        section.hidden = false;
        section.removeAttribute("data-sync-replaced");
        if (section.__scroll) { wwTpGridRestoreScroll(section.getAttribute("data-table-id"), section.__scroll); section.__scroll = null; }
    }
}

// Redraw the tables from the model. Idempotent; called after every selection, metadata, source-list or synchronisation change.
function wwTpWsRender() {
    const workspace = document.getElementById("wwTpWorkspace");
    if (!workspace) return;

    const recordings = wwTpWsRecordingOrder();
    const presentation = typeof wwTpSyncPresentation === "function" ? wwTpSyncPresentation() : { mode: false, groups: [] };
    const tables = wwTpSelTables().map((table, created) => ({ table, created }));
    const positionOf = (id) => (recordings.has(id) ? recordings.get(id).position : Infinity);
    tables.sort((a, b) => {
        const pa = positionOf(a.table.id);
        const pb = positionOf(b.table.id);
        return pa === pb ? a.created - b.created : pa - pb;
    });
    const byId = new Map(tables.map(({ table }) => [table.id, table]));

    // The READY synchronised groups to draw. A group is drawn only while the selection still asks for exactly the participants it was prepared for:
    // a union of any other set is never shown as the current selection (the controller invalidates it on the same event).
    const syncItems = [];
    const replaced = new Map();                 // independent table id -> group id of the synchronised table that replaces it
    for (const group of presentation.groups) {
        if (!group.ready || (group.status !== "ready" && !group.updating)) continue;      // ready, or the previous result while a participant is being added
        const ids = group.ready.participantIds;
        if (ids.length < 2 || ids.some((id) => !byId.has(id))) continue;
        const wanted = group.participants.slice().sort().join("\u0001");
        if (!group.updating && wanted !== ids.slice().sort().join("\u0001")) continue;
        syncItems.push({ group, ids, id: "sync:" + group.groupId, position: Math.min(...ids.map(positionOf)) });
        for (const id of ids) replaced.set(id, group.groupId);
    }
    syncItems.sort((a, b) => a.position - b.position || (a.id < b.id ? -1 : 1));

    const items = tables.map(({ table, created }) => ({ kind: "table", id: table.id, table, position: positionOf(table.id), created }));
    syncItems.forEach((item, index) => items.push({ kind: "sync", id: item.id, item, number: index + 1, position: item.position, created: -1 }));
    items.sort((a, b) => (a.position === b.position ? a.created - b.created : a.position - b.position));

    const existing = new Map();
    for (const section of workspace.querySelectorAll(":scope > section.ww-tp-table[data-ww-tp-managed]")) existing.set(section.getAttribute("data-table-id"), section);
    const wanted = new Set(items.map((item) => item.id));
    for (const [id, section] of existing) {
        if (wanted.has(id)) continue;
        wwTpGridDetach(id);
        wwTpTimeDetach(id);
        section.remove();
    }

    // one note per group that is not ready, inside the first of its (displayed) independent tables
    const noteFor = new Map();                  // table id -> { content, groupId, retryAt }
    const inFlight = presentation.groups.filter((g) => g.status === "ready" || g.status === "scheduled" || g.status === "preparing");
    const progress = { total: inFlight.length, ready: inFlight.filter((g) => g.status === "ready" && !g.updating).length };
    for (const group of presentation.groups) {
        if (group.status === "ready") continue;
        const content = wwTpWsNoteContent(group, recordings, progress);
        if (!content) continue;
        // inside the first DISPLAYED independent table of the group (a table a ready synchronised table replaces is hidden; the previous result's own
        // header already says it is being updated)
        const first = group.participants.filter((id) => byId.has(id) && !replaced.has(id)).sort((a, b) => positionOf(a) - positionOf(b))[0];
        if (first) noteFor.set(first, { content, groupId: group.groupId, retryAt: group.retryAt });
    }

    const sections = [];
    for (const entry of items) {
        let section = existing.get(entry.id);
        if (entry.kind === "table") {
            if (!section) {
                section = wwTpWsCreateTable(entry.id);
                wwTpGridAttach(section, entry.id);
                wwTpTimeAttach(section, entry.id);
            }
            wwTpWsReconcileTable(section, entry.table, recordings.get(entry.id) || null, null);
            wwTpWsSetReplaced(section, replaced.get(entry.id) || null);
            const note = noteFor.get(entry.id);
            wwTpWsReconcileNote(section, note ? note.content : null, note ? note.groupId : "", note ? note.retryAt : 0);
        } else {
            const { item } = entry;
            const created = !section;
            if (!section) {
                section = wwTpWsCreateSyncTable(entry.id, item.group.groupId);
                wwTpGridAttach(section, entry.id);
                wwTpTimeAttach(section, entry.id);
            }
            const ready = item.group.ready;
            // the synchronised columns: every participating recording's active channels, in the order they were activated (the global sequence)
            const infos = [];
            for (const id of item.ids) for (const key of byId.get(id).keys) { const info = wwTpSelColumnInfo(key); if (info) infos.push(info); }
            infos.sort((a, b) => a.sequence - b.sequence);
            const tableModel = { id: entry.id, keys: infos.map((info) => info.key) };
            const rebound = wwTpGridDataId(entry.id) !== ready.dataId;
            if (rebound) wwTpGridSetDataId(entry.id, ready.dataId, null);
            wwTpWsReconcileTable(section, tableModel, null, {
                labels: wwTpWsRecordingLabels(item.ids, recordings), order: recordings, heading: "Synchronised Group " + entry.number,
            });
            wwTpWsUpdateSyncHead(section, entry.number, ready, item.ids.length, item.group.updating ? { count: item.group.participants.length, recordings } : null);
            if (rebound || created) wwTpTimeAdopt(entry.id, ready.restore || null);
            wwTpWsReconcileNote(section, null, item.group.groupId, 0);
        }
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
    // S8: what the backend says about a calculated result (exploratory, stale, unavailable, a new revision) reaches the column headers
    if (typeof wwTpDataSubscribe === "function") wwTpDataSubscribe((event) => { if (event.type === "calculated") wwTpWsRenderSafely(); });
    if (typeof wwTpSyncSubscribe === "function") wwTpSyncSubscribe(wwTpWsRenderSafely);

    // The Retry button of a group's note (one listener for the whole workspace; the notes are redrawn, never re-bound).
    document.getElementById("wwTpWorkspace").addEventListener("click", (event) => {
        const button = event.target.closest && event.target.closest('[data-action="sync-retry"]');
        if (!button || button.disabled) return;
        const note = button.closest(".ww-tp-sync-note");
        if (note && typeof wwTpSyncRetry === "function") wwTpSyncRetry(note.getAttribute("data-sync-group"));
    });

    // The Table sidebar now draws from, and acts through, the page-local selection.
    wwTsbSetSelectionAdapter(WW_TPSEL_ADAPTER);
})();

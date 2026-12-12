// Per-table export (Table Page Redesign, Slice S6): the Export popover, the request, the generation status and the native download of ONE table.
//
// A classic script loaded by index.html after table-time.js (which builds every table's toolbar, owns the table's time state and calls the functions below
// with its lifecycle) and before table-workspace.js. Owner decisions: DEC-221 Amendment 20 (E-1 to E-5).
//
// What this file is: a request builder and a status display. It generates NO file, formats NO value or timestamp and reads NO rendered cell or cached data
// window. The backend builds the CSV or XLSX from the same retrieval services the table itself calls (app.services.table_export_service); this file only says
// WHICH table was exported: its logical columns in order (wwTpGridLogicalColumns -- the complete list, including the columns outside the rendered window),
// the user's own applied From / To (or "entire table"), the revision the table was read under, the display timezone and the format. The rows the backend
// writes are the rows it resolves from those, never a row number computed here.
//
// Delivery: POST starts a background generation (a completed file, never held in browser memory); this file polls its status (GET, with the page session like
// every other Table call); when the file is ready it triggers a NATIVE browser download of the short-lived ticket URL and always leaves a Download button in
// the status line (a download started long after the click can be blocked by a browser, and the button is then a user gesture). The download is a navigation of
// a HIDDEN FRAME, never of the application's own page: a response that is not an attachment (a link that has expired, a removed recording) lands, harmlessly,
// inside the invisible frame and the application stays where it is. The application never claims the browser finished the download: "ready" means the file
// exists on the server and "download started" means the request was handed to the browser.
//
// State: one export per table, in this file's own map (nothing is persisted and nothing is shared with the Waveform). Presentation changes while an export is
// being generated -- scrolling, another channel, another range, another timezone, another page, Unsynchronise or removing the table's last channel -- do not
// touch the request already sent: the backend holds its own snapshot, and when the file is ready it is downloaded even though its table is no longer on screen
// (the user asked for it). Removing a participating recording or resetting the workspace aborts the backend job, which this file then reports.
//
// Workspace binding: every export remembers the workspace it was requested in and builds every later request (status, cancel, dismiss) from THAT id, never from
// whichever workspace is current. "Start new workspace" rotates the id; an export that still follows its old workspace afterwards (a poll timer, a request that was
// in flight, an expiry timer) stops silently -- it neither asks the new workspace about a job that is not there nor shows a message, a Download button or a download
// in it. The backend has already aborted or removed that export and invalidated its ticket (the workspace reset hook).

const WW_TP_EXPORT_POLL_MS = 500;
const WW_TP_EXPORT_POLL_MAX_MS = 1500;
const WW_TP_EXPORT_MAX_POLL_FAILURES = 4;

const wwTpExportStates = new Map();   // table id -> export state
let wwTpExportSequence = 0;

// ---- Markup (called by table-time.js's toolbar builder; no id is created) ---------------------------------------------------------------------------

function wwTpExportButtonHtml() {
    return '<div class="ww-tp-export-wrap">' +
        '<button type="button" data-action="export" aria-haspopup="dialog" aria-expanded="false" title="Export this table" disabled>Export</button>' +
        '<div class="ww-tp-export" role="dialog" aria-label="Export table" hidden>' +
        '<fieldset class="ww-tp-export-group"><legend>Format</legend>' +
        '<label><input type="radio" data-role="export-format" value="csv" checked> CSV</label>' +
        '<label><input type="radio" data-role="export-format" value="xlsx"> Excel (.xlsx)</label></fieldset>' +
        '<fieldset class="ww-tp-export-group" data-role="export-range-group"><legend>Time range</legend>' +
        '<label><input type="radio" data-role="export-scope" value="applied" checked> <span data-role="export-applied-text"></span></label>' +
        '<label><input type="radio" data-role="export-scope" value="entire"> <span data-role="export-entire-text"></span></label></fieldset>' +
        '<p class="ww-tp-export-line" data-role="export-entire-line"></p>' +
        '<p class="ww-tp-export-line" data-role="export-summary"></p>' +
        '<p class="ww-tp-export-line ww-tp-export-hint" data-role="export-hint"></p>' +
        '<p class="ww-tp-export-error" data-role="export-error" role="alert" hidden></p>' +
        '<div class="ww-tp-export-actions"><button type="button" data-action="export-go">Export</button>' +
        '<button type="button" data-action="export-cancel">Cancel</button></div>' +
        '</div></div>';
}

function wwTpExportStatusHtml() {
    return '<div class="ww-tp-export-status" data-role="export-status" role="status" aria-live="polite" hidden>' +
        '<span data-role="export-status-text"></span>' +
        '<button type="button" data-action="export-download" hidden>Download</button>' +
        '<button type="button" data-action="export-stop" hidden>Cancel export</button>' +
        '<button type="button" data-action="export-dismiss" hidden>Dismiss</button></div>';
}

// ---- State -----------------------------------------------------------------------------------------------------------------------------------

function wwTpExportAttach(state) {
    wwTpExportDetach(state.tableId);
    const section = state.section;
    const exp = {
        tableId: state.tableId, state, section, live: true, name: "ww-tp-export-" + (++wwTpExportSequence),
        format: "csv", scope: "applied", open: false, usable: false,
        validate: { token: 0, controller: null, result: null, error: null, pending: false },
        phase: "idle",                  // idle | starting | generating | ready | ended
        job: null, text: "", kind: "info", ticketUntil: 0, pollToken: 0, pollTimer: null, pollController: null, failures: 0, downloaded: false, triggers: 0,
        refs: {
            wrap: section.querySelector(".ww-tp-export-wrap"), button: section.querySelector('[data-action="export"]'), popover: section.querySelector(".ww-tp-export"),
            go: section.querySelector('[data-action="export-go"]'), error: section.querySelector('[data-role="export-error"]'),
            summary: section.querySelector('[data-role="export-summary"]'), hint: section.querySelector('[data-role="export-hint"]'),
            rangeGroup: section.querySelector('[data-role="export-range-group"]'), entireLine: section.querySelector('[data-role="export-entire-line"]'),
            appliedText: section.querySelector('[data-role="export-applied-text"]'), entireText: section.querySelector('[data-role="export-entire-text"]'),
            status: section.querySelector('[data-role="export-status"]'), statusText: section.querySelector('[data-role="export-status-text"]'),
            download: section.querySelector('[data-action="export-download"]'), stop: section.querySelector('[data-action="export-stop"]'),
            dismiss: section.querySelector('[data-action="export-dismiss"]'),
        },
    };
    for (const input of section.querySelectorAll('.ww-tp-export input[type="radio"]')) {
        input.name = exp.name + "-" + input.getAttribute("data-role");
    }
    section.addEventListener("change", (event) => wwTpExportOnChange(exp, event));
    wwTpExportStates.set(state.tableId, exp);
    return exp;
}

// The table goes away (Unsynchronise, its last channel deselected, a workspace reset). A starting or generating export is NOT cancelled and is still followed: when
// its file is ready it is downloaded (the user asked for it), and an end that is not a download is shown in another table's status line. A file that is already
// ready stays on the server until its ticket expires.
function wwTpExportDetach(tableId) {
    const exp = wwTpExportStates.get(tableId);
    if (!exp) return;
    exp.live = false;
    wwTpExportStates.delete(tableId);
    if (exp.validate.controller) { try { exp.validate.controller.abort(); } catch (error) { /* done */ } }
}

// The status of an export whose own table is gone, shown in the first table of the page that has no export of its own in progress (if there is none, nobody is
// looking at an export, and nothing is shown).
function wwTpExportRehome(kind, text) {
    for (const other of wwTpExportStates.values()) {
        if (other.phase === "starting" || other.phase === "generating" || other.phase === "ready") continue;
        other.phase = "ended"; other.kind = kind; other.text = text; other.job = null;
        wwTpExportRender(other);
        return true;
    }
    return false;
}

function wwTpExportSnapshot(tableId) {
    const exp = wwTpExportStates.get(tableId);
    if (!exp) return null;
    return { phase: exp.phase, workspaceId: exp.workspaceId || null, open: exp.open, format: exp.format, scope: exp.scope, text: exp.text, kind: exp.kind, job: exp.job ? { id: exp.job.id, status: exp.job.status, rows_written: exp.job.rows_written, rows_total: exp.job.rows_total } : null,
        validate: exp.validate.result, error: exp.validate.error, downloaded: exp.downloaded };
}

// ---- The logical table (never the DOM) ---------------------------------------------------------------------------------------------------------

// S8-O5: a table whose calculated results are not all usable is not exported (the whole export is refused: a column is never omitted and never written as numbers). The
// backend decides at admission; this is the reason the page already knows, so the button can say so instead of failing. -> a sentence, or null.
function wwTpExportCalculatedBlock(state, grid) {
    const blocked = [];
    for (const column of grid) {
        if (column.kind !== "calculated") continue;
        const details = typeof wwTpGridColumnDetails === "function" ? wwTpGridColumnDetails(state.tableId, column.key) : null;
        const known = details ? wwTpDataColumnState(details.dataId, details.colId) : null;
        if (known && known.availability !== "available") blocked.push({ name: column.name, known });
    }
    if (blocked.length === 0) return null;
    const first = blocked[0];
    const what = first.known.availability === "stale" ? "Stale \u2014 recalculation required" : first.known.availability === "pending" ? "Calculating\u2026" : "Unavailable";
    return "'" + first.name + "': " + what + (blocked.length > 1 ? " (and " + (blocked.length - 1) + " more)" : "") + ". Nothing can be exported until it is removed or recalculated.";
}

// What the table is, cheaply (drawn on every redraw of the controls): its group, its time metadata and its logical columns.
function wwTpExportBasics(state) {
    const group = wwTpTimeGroup(state);
    const meta = wwTpDataMeta(wwTpTimeData(state));
    const grid = typeof wwTpGridLogicalColumns === "function" ? wwTpGridLogicalColumns(state.tableId) : [];
    return { group, meta, grid, columnCount: grid.length, calculated: wwTpExportCalculatedBlock(state, grid) };
}

// The request's description of the table, with the display names and recording labels (built only when the popover opens or an export is requested).
function wwTpExportTableInfo(state) {
    const { group, meta, grid, calculated } = wwTpExportBasics(state);
    const order = typeof wwTpWsRecordingOrder === "function" ? wwTpWsRecordingOrder() : new Map();
    const ids = group ? group.participantIds : wwTpSelTables().map((table) => table.id);
    const labels = typeof wwTpWsRecordingLabels === "function" ? wwTpWsRecordingLabels(ids, order) : new Map();
    const columns = grid.map((column) => {
        const info = wwTpSelColumnInfo(column.key);
        const sourceId = column.sourceId || state.tableId;
        return Object.assign({
            source_id: sourceId, kind: column.kind, name: column.name,
            display_name: info ? info.displayName : column.name, recording_label: labels.get(sourceId) || "",
        }, column.kind === "calculated" ? { calculated_channel_id: column.calculatedChannelId } : {});
    });
    let label = "table";
    if (group) label = (state.section.getAttribute("aria-label") || "Synchronised group").replace(/\s+table$/, "");
    else label = order.has(state.tableId) ? order.get(state.tableId).station : (wwTpSelColumnInfo(grid.length ? grid[0].key : "") || {}).sourceName || "table";
    return { group, meta, columns, label, calculated, columnCount: columns.length };
}

// The rows of the two scopes, from state the table already holds: the applied native row interval and the table's total rows (never counted from cells).
function wwTpExportCounts(state, info) {
    const total = info.meta ? info.meta.total_row_count : 0;
    const applied = state.applied ? state.applied.rowEnd - state.applied.rowStart : null;
    return { total, applied };
}

function wwTpExportBody(state, info, format, scope) {
    const body = {
        columns: info.columns, scope, format, display_timezone: wwDisplayTimezone(), table_label: info.label,
    };
    if (scope === "applied" && state.applied) { body.start = state.applied.from; body.end = state.applied.to; }
    if (info.group) {
        Object.assign(body, { table: "synchronised", group_id: info.group.groupId, participant_ids: info.group.participantIds, expected_group_revision: info.group.revision });
    } else {
        Object.assign(body, { table: "independent", source_id: state.tableId, expected_time_reference_revision: info.meta ? info.meta.time_reference_revision : null });
    }
    return body;
}

// ---- Requests --------------------------------------------------------------------------------------------------------------------------------

function wwTpExportUrl(suffix, workspaceId) {
    return apiBaseUrl() + "/api/v1/workspaces/" + encodeURIComponent(workspaceId || currentWorkspaceId()) + "/table-exports" + (suffix || "");
}

// True once the workspace the export was requested in is no longer the current one ("Start new workspace" happened).
function wwTpExportStale(exp) {
    return !!exp.workspaceId && exp.workspaceId !== currentWorkspaceId();
}

async function wwTpExportRequest(method, suffix, body, signal, workspaceId) {
    try {
        const response = await fetch(wwTpExportUrl(suffix, workspaceId), {
            method, headers: body ? { "Content-Type": "application/json" } : undefined, body: body ? JSON.stringify(body) : undefined, signal,
        });
        const text = await response.text();
        if (signal && signal.aborted) return { aborted: true };
        let json = null;
        try { json = text ? JSON.parse(text) : null; } catch (error) { /* keep the status */ }
        if (!response.ok) {
            const detail = json && json.detail ? json.detail : null;
            return { ok: false, status: response.status, code: detail && detail.code ? detail.code : null,
                message: detail && detail.message ? detail.message : "The export request failed (" + response.status + ").",
                retryAfter: Number(detail && detail.details && detail.details.retry_after_s) || Number(response.headers.get("Retry-After")) || null };
        }
        return { ok: true, data: json };
    } catch (error) {
        if (signal && signal.aborted) return { aborted: true };
        if (error && error.name === "AbortError") return { aborted: true };
        return { ok: false, status: 0, code: null, message: "The server could not be reached.", network: true };
    }
}

// ---- The popover -----------------------------------------------------------------------------------------------------------------------------

function wwTpExportEligibility(state, info) {
    if (!info.meta) return { ok: false, reason: "Available once the table's samples have loaded." };
    if (state.section.hasAttribute("data-sync-updating")) return { ok: false, reason: "The synchronised table is being updated." };
    if (info.columnCount === 0) return { ok: false, reason: "Select at least one channel to export." };
    if (info.calculated) return { ok: false, reason: info.calculated };
    return { ok: true, reason: "" };
}

function wwTpExportOpen(exp) {
    const state = exp.state;
    if (!wwTpExportEligibility(state, wwTpExportBasics(state)).ok) return;
    exp.scope = state.applied ? "applied" : "entire";
    exp.open = true;
    exp.validate.result = null;
    exp.validate.error = null;
    wwTpExportRender(exp);
    wwTpExportValidate(exp);
    const first = exp.refs.popover.querySelector("input:checked") || exp.refs.go;
    if (first) first.focus();
}

function wwTpExportClose(exp, restoreFocus) {
    if (!exp.open) return;
    exp.open = false;
    exp.validate.token += 1;
    if (exp.validate.controller) { try { exp.validate.controller.abort(); } catch (error) { /* done */ } exp.validate.controller = null; }
    wwTpExportRender(exp);
    if (restoreFocus) exp.refs.button.focus();
}

function wwTpExportOnChange(exp, event) {
    const role = event.target && event.target.getAttribute && event.target.getAttribute("data-role");
    if (role === "export-format") exp.format = event.target.value;
    else if (role === "export-scope") exp.scope = event.target.value;
    else return;
    wwTpExportRender(exp);
    wwTpExportValidate(exp);
}

// A bounded check of what this export would contain (counts, file name, limits) -- nothing is generated and the popover opens without waiting for it.
async function wwTpExportValidate(exp) {
    const state = exp.state;
    const info = wwTpExportTableInfo(state);
    const counts = wwTpExportCounts(state, info);
    if (exp.scope === "applied" && state.applied && counts.applied === 0) { exp.validate.result = null; exp.validate.error = "The applied time range holds no samples, so there is nothing to export."; wwTpExportRender(exp); return; }
    if (exp.validate.controller) { try { exp.validate.controller.abort(); } catch (error) { /* done */ } }
    const controller = new AbortController();
    exp.validate.controller = controller;
    const token = ++exp.validate.token;
    exp.validate.pending = true;
    exp.validate.error = null;
    wwTpExportRender(exp);
    const result = await wwTpExportRequest("POST", "/validate", wwTpExportBody(state, info, exp.format, exp.scope), controller.signal);
    if (!exp.open || token !== exp.validate.token || result.aborted) return;
    exp.validate.pending = false;
    exp.validate.controller = null;
    if (result.ok) { exp.validate.result = result.data; exp.validate.error = null; }
    else { exp.validate.result = null; exp.validate.error = result.message; }
    wwTpExportRender(exp);
}

// ---- Starting, following and downloading ------------------------------------------------------------------------------------------------------

async function wwTpExportGo(exp) {
    const state = exp.state;
    if (exp.phase === "starting" || exp.phase === "generating") return;                 // never a duplicate submission
    const info = wwTpExportTableInfo(state);
    if (!wwTpExportEligibility(state, info).ok || !exp.validate.result) return;
    const body = wwTpExportBody(state, info, exp.format, exp.scope);
    exp.workspaceId = currentWorkspaceId();
    exp.phase = "starting";
    exp.kind = "info";
    exp.text = "Starting export…";
    exp.downloaded = false;
    wwTpExportClose(exp, false);
    wwTpExportRender(exp);
    const result = await wwTpExportRequest("POST", "", body, null, exp.workspaceId);
    if (wwTpExportStale(exp)) {                                                          // the workspace was replaced while the request was in flight
        if (result.ok && result.data && result.data.id) wwTpExportDiscard(result.data.id, exp.workspaceId);
        wwTpExportEnd(exp, "info", "");
        return;
    }
    if (!result.ok) {
        wwTpExportEnd(exp, "error", result.code === "table_export_busy" && result.retryAfter ? result.message + " (try again in about " + result.retryAfter + " s)" : result.message);
        return;
    }
    exp.job = result.data;
    exp.phase = "generating";
    exp.failures = 0;
    wwTpExportPoll(exp, ++exp.pollToken, WW_TP_EXPORT_POLL_MS);
}

function wwTpExportPoll(exp, token, delay) {
    exp.pollTimer = setTimeout(async () => {
        if (token !== exp.pollToken) return;
        if (wwTpExportStale(exp)) { wwTpExportEnd(exp, "info", ""); return; }
        const controller = new AbortController();
        exp.pollController = controller;
        const result = await wwTpExportRequest("GET", "/" + encodeURIComponent(exp.job.id), null, controller.signal, exp.workspaceId);
        if (token !== exp.pollToken) return;
        if (wwTpExportStale(exp)) { wwTpExportEnd(exp, "info", ""); return; }
        if (result.aborted) { wwTpExportEnd(exp, "info", "The export was stopped because the workspace was reset."); return; }
        if (!result.ok) {
            if (result.status === 404 || result.status === 410) { wwTpExportEnd(exp, "error", "The export is no longer available. Export again."); return; }
            exp.failures += 1;
            if (exp.failures >= WW_TP_EXPORT_MAX_POLL_FAILURES) { wwTpExportEnd(exp, "error", result.message); return; }
            wwTpExportPoll(exp, token, Math.min(WW_TP_EXPORT_POLL_MAX_MS, delay * 2));
            return;
        }
        exp.failures = 0;
        exp.job = result.data;
        const job = result.data;
        if (job.status === "generating") {
            wwTpExportRender(exp);
            wwTpExportPoll(exp, token, Math.min(WW_TP_EXPORT_POLL_MAX_MS, Math.round(delay * 1.2)));
        } else if (job.status === "ready") {
            wwTpExportReady(exp);
        } else {
            wwTpExportEnd(exp, job.status === "cancelled" ? "info" : "error", job.error_message || ("The export " + job.status + "."));
        }
    }, delay);
}

function wwTpExportReady(exp) {
    const job = exp.job;
    if (wwTpExportStale(exp)) { wwTpExportEnd(exp, "info", ""); return; }                // never a download in a replaced workspace
    if (!exp.live) {                                                       // its table is gone, the file is not: deliver what was asked for
        wwTpExportTrigger(exp);
        wwTpExportRehome("info", "Export ready: " + job.filename + ". The download was started.");
        return;
    }
    exp.phase = "ready";
    exp.kind = "info";
    exp.ticketUntil = Date.now() + (job.ticket_expires_in_s || 0) * 1000;
    exp.text = "Export ready: " + job.filename + " · " + job.rows_total.toLocaleString("en-US") + (job.rows_total === 1 ? " row" : " rows") + " · " + job.columns.toLocaleString("en-US") + (job.columns === 1 ? " channel" : " channels") + ". ";
    wwTpExportTrigger(exp);
    wwTpExportRender(exp);
    clearTimeout(exp.expiryTimer);
    exp.expiryTimer = setTimeout(() => {
        if (wwTpExportStale(exp)) { wwTpExportEnd(exp, "info", ""); return; }
        if (exp.phase === "ready" && exp.job === job) wwTpExportEnd(exp, "info", "The download link expired. Export again to download the file.");
    }, Math.max(1000, exp.ticketUntil - Date.now()));
}

// A native browser download of the ticket URL (never a fetch into memory), by navigating a hidden frame: the server's `Content-Disposition: attachment` makes the
// browser save the file, and a response that is NOT an attachment cannot replace the application's page. The frame is removed after a while.
function wwTpExportNavigate(url) {
    const frame = document.createElement("iframe");
    frame.setAttribute("aria-hidden", "true");
    frame.tabIndex = -1;
    frame.style.display = "none";
    frame.src = url;
    document.body.appendChild(frame);
    setTimeout(() => frame.remove(), 120000);
}

function wwTpExportTrigger(exp) {
    if (!exp.job || !exp.job.download_path) return;
    wwTpExportNavigate(apiBaseUrl() + exp.job.download_path);
    exp.downloaded = true;
    exp.triggers += 1;
}

// Whether the Download button can still do something: the ticket has not been redeemed as often as the server allows (a count the server reports).
function wwTpExportDownloadsLeft(exp) {
    return !!exp.job && !!exp.job.download_path && exp.triggers < (exp.job.downloads_left === null || exp.job.downloads_left === undefined ? 1 : exp.job.downloads_left);
}

function wwTpExportEnd(exp, kind, text) {
    if (wwTpExportStale(exp)) {                                                         // an export of a replaced workspace: stop quietly, show nothing anywhere
        exp.pollToken += 1;
        clearTimeout(exp.pollTimer);
        clearTimeout(exp.expiryTimer);
        if (exp.live) { exp.phase = "idle"; exp.text = ""; exp.job = null; wwTpExportRender(exp); }
        return;
    }
    if (!exp.live) { exp.pollToken += 1; clearTimeout(exp.pollTimer); clearTimeout(exp.expiryTimer); wwTpExportRehome(kind, text); return; }
    exp.pollToken += 1;
    clearTimeout(exp.pollTimer);
    clearTimeout(exp.expiryTimer);
    exp.phase = "ended";
    exp.kind = kind;
    exp.text = text;
    exp.job = exp.job && exp.job.status === "ready" ? Object.assign({}, exp.job, { download_path: null }) : exp.job;
    wwTpExportRender(exp);
}

async function wwTpExportDiscard(jobId, workspaceId) {
    try { await wwTpExportRequest("DELETE", "/" + encodeURIComponent(jobId), null, null, workspaceId); } catch (error) { /* the server removes an expired file by itself */ }
}

function wwTpExportStop(exp) {
    if (exp.phase !== "generating" || !exp.job) return;
    exp.text = "Cancelling the export…";
    wwTpExportRender(exp);
    wwTpExportRequest("DELETE", "/" + encodeURIComponent(exp.job.id), null, null, exp.workspaceId);   // the next poll reports `cancelled`
}

function wwTpExportDismiss(exp) {
    const job = exp.job;
    const wasReady = exp.phase === "ready";
    exp.pollToken += 1;
    clearTimeout(exp.pollTimer);
    clearTimeout(exp.expiryTimer);
    exp.phase = "idle";
    exp.text = "";
    exp.job = null;
    if (wasReady && job) wwTpExportDiscard(job.id, exp.workspaceId);                     // the file has been handed to the browser: free the server's copy
    wwTpExportRender(exp);
}

// ---- Events from table-time.js -----------------------------------------------------------------------------------------------------------------

function wwTpExportOnClick(state, action) {
    const exp = wwTpExportStates.get(state.tableId);
    if (!exp) return false;
    if (action === "export") { if (exp.open) wwTpExportClose(exp, true); else wwTpExportOpen(exp); }
    else if (action === "export-go") wwTpExportGo(exp);
    else if (action === "export-cancel") wwTpExportClose(exp, true);
    else if (action === "export-download") wwTpExportTrigger(exp);
    else if (action === "export-stop") wwTpExportStop(exp);
    else if (action === "export-dismiss") wwTpExportDismiss(exp);
    else return false;
    if (action === "export-download") wwTpExportRender(exp);
    return true;
}

// Escape closes an open export popover wherever the keyboard focus is: a radio button does not take focus when it is clicked in Safari / WebKit, so the key
// would otherwise never reach the table's own handler.
document.addEventListener("keydown", (event) => {
    if (event.key !== "Escape") return;
    for (const exp of wwTpExportStates.values()) {
        if (!exp.open) continue;
        event.preventDefault();
        wwTpExportClose(exp, true);
        return;
    }
});

// A click outside an open export popover closes it (one listener for the page).
document.addEventListener("pointerdown", (event) => {
    for (const exp of wwTpExportStates.values()) {
        if (exp.open && !exp.refs.wrap.contains(event.target)) wwTpExportClose(exp, false);
    }
});

// Bring the Export button, the popover and the status line in line with the table (called by table-time.js whenever it redraws its controls).
function wwTpExportSync(state, usable) {
    const exp = wwTpExportStates.get(state.tableId);
    if (!exp) return;
    exp.usable = usable;
    wwTpExportRender(exp);
}

function wwTpExportRender(exp) {
    if (!exp.live) return;
    const state = exp.state;
    const refs = exp.refs;
    const basics = wwTpExportBasics(state);
    const eligibility = wwTpExportEligibility(state, basics);
    const counts = wwTpExportCounts(state, basics);
    const busy = exp.phase === "starting" || exp.phase === "generating";
    // The table's controls are redrawn on every data event: draw nothing when nothing this file shows has changed.
    const result = exp.validate.result;
    const signature = [exp.usable, eligibility.ok, eligibility.reason, busy, exp.open, exp.phase, exp.kind, exp.text, exp.format, exp.scope, !!state.applied, counts.applied, counts.total,
        exp.job ? exp.job.status + exp.job.rows_written + "/" + exp.job.rows_total : "", exp.triggers, result ? result.rows + "x" + result.columns : "", exp.validate.pending, exp.validate.error, exp.downloaded].join("|");
    if (signature === exp.signature) return;
    exp.signature = signature;
    refs.button.disabled = !exp.usable || !eligibility.ok || busy;
    refs.button.title = busy ? "An export of this table is being generated" : !exp.usable || !eligibility.ok ? (eligibility.reason || "Available once the table's samples have loaded") : "Export this table to CSV or Excel";
    refs.button.setAttribute("aria-expanded", exp.open ? "true" : "false");
    if (exp.open && !eligibility.ok) { exp.open = false; }
    refs.popover.hidden = !exp.open;
    if (exp.open) {
        const hasApplied = !!state.applied;
        if (!hasApplied) exp.scope = "entire";
        refs.rangeGroup.hidden = !hasApplied;
        refs.entireLine.hidden = hasApplied;
        refs.appliedText.textContent = hasApplied ? "Applied time range — " + counts.applied.toLocaleString("en-US") + (counts.applied === 1 ? " row" : " rows") : "";
        refs.entireText.textContent = "Entire table — " + counts.total.toLocaleString("en-US") + (counts.total === 1 ? " row" : " rows");
        // With no applied range the one line names the scope only: the summary below carries the row count, so it is not stated twice.
        refs.entireLine.textContent = "Entire table";
        for (const input of refs.popover.querySelectorAll('input[data-role="export-format"]')) input.checked = input.value === exp.format;
        for (const input of refs.popover.querySelectorAll('input[data-role="export-scope"]')) input.checked = input.value === exp.scope;
        refs.summary.textContent = result
            ? result.rows.toLocaleString("en-US") + (result.rows === 1 ? " row" : " rows") + " · " + result.columns.toLocaleString("en-US") + (result.columns === 1 ? " channel" : " channels")
            : exp.validate.pending ? "Checking…" : "";
        // The detail (Excel's 15 digits, timestamps as text) is in the workbook's Export information sheet; the popover keeps one short pointer.
        refs.hint.textContent = exp.format === "xlsx" ? "Use CSV for full numerical precision." : "";
        refs.hint.hidden = exp.format !== "xlsx";
        const error = exp.validate.error;
        refs.error.hidden = !error;
        refs.error.textContent = error || "";
        refs.go.disabled = !result || !!error || exp.validate.pending || busy;
        refs.go.setAttribute("aria-busy", busy ? "true" : "false");
    }
    const showStatus = exp.phase !== "idle";
    refs.status.hidden = !showStatus;
    refs.status.setAttribute("data-kind", exp.kind);
    let text = exp.text;
    if (exp.phase === "generating" && exp.job) {
        const total = exp.job.rows_total || 0;
        const done = exp.job.rows_written || 0;
        // Every row has been written but the file is not complete: an Excel workbook is compressed and saved only now. An indeterminate message, never "100 %",
        // and never "ready" -- that is only said once the server reports the finished file.
        if (total > 0 && done >= total) text = "Finalising " + (exp.job.format === "xlsx" ? "Excel" : "CSV") + " file…";
        else text = "Generating file… " + (total > 0 ? Math.floor((done * 100) / total) + "% (" + done.toLocaleString("en-US") + " of " + total.toLocaleString("en-US") + " rows)" : "");
    }
    if (exp.phase === "ready") {
        text += !wwTpExportDownloadsLeft(exp) ? "The download was started; the link has been used as often as allowed, so export again to get another copy."
            : exp.downloaded ? "If the download didn’t start, click Download." : "Use Download to save it.";
    }
    refs.statusText.textContent = text;
    refs.download.hidden = exp.phase !== "ready" || !wwTpExportDownloadsLeft(exp);
    refs.stop.hidden = exp.phase !== "generating";
    refs.dismiss.hidden = exp.phase === "starting" || exp.phase === "generating" || exp.phase === "idle";
    state.section.setAttribute("data-export-phase", exp.phase);
}

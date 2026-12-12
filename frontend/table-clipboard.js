// Table clipboard copy (Table Page Redesign, Slice S7-5): the selected cells as tab-separated text for a spreadsheet.
//
// A classic script loaded by index.html after table-cell-selection.js and before table-workspace.js. It reads the logical selection (table-cell-selection.js), the data
// layer's cache (table-data.js) and the canonical timestamp text (table-format.js), and writes the clipboard. It owns no table state and decides nothing about timing,
// units or values: what is copied is what the Table holds, in the text the S6 export writes.
//
// What is copied (DEC-221 Amendment 24, O-7 / O-8 / O-9)
//   * Ctrl/Cmd+C (the browser's copy event) and the menu's Copy copy the VALUES of the selected cells only, in the table's current logical column order, rectangular, with
//     no header row. The menu's Copy with headers adds one header row (a recording-aware, unique label per column, the S6 rule; the Timestamp header names its basis).
//   * A finite number is its shortest round-trip text (never the rounded display text); a missing sample is empty; zero is `0`; NaN / Inf / -Inf / N/A are the Table's
//     tokens; a column that is not retrievable (a calculated channel before S8) is `Unavailable`, as the grid shows it.
//   * A Timestamp cell is the CANONICAL S6 text (the exact key: full date, display timezone and the UTC offset of that instant, day displacement, elapsed-only), never
//     the abbreviated cell text. Spreadsheets such as Excel may reinterpret pasted numbers and timestamps (a date-time becomes the application's own value of at most 15
//     significant digits); the clipboard text itself is exact.
//   * Tab-separated, rows ended by CRLF, none after the last row. A cell that contains a tab, a line break or a quotation mark is quoted with the quotation marks doubled;
//     a header that a spreadsheet could read as a formula (leading = + - @) gets a leading apostrophe (the S6 CSV rule). Values are never altered, negative numbers and
//     `-Inf` included.
// Limits. At most WW_TP_CLIP_MAX_CELLS (250,000) selected cells -- the Timestamp cells included -- AND at most WW_TP_CLIP_MAX_BYTES (16 MiB of UTF-8 text); each is
// enforced on its own, the cell count before any request. A selection over either is refused with "Selection too large. Use Export instead." and never truncated.
// Retrieval. Cached cells are read from the cache. What is not cached is fetched by a dedicated, read-only plan from the SAME two window endpoints (independent: the
// recording's table-window; synchronised: the group's window under the revision the table was prepared under): at most 2 requests at a time, <= 2,000 rows and <= 64
// columns each (so <= 128,000 cells, inside the endpoint's own 250,000-cell ceiling). It never touches the store's pending plan, visible set or cache, so ordinary grid
// retrieval is undisturbed. Every block is checked against the selection's table, row range and revision before it is used.
// All or nothing. The clipboard receives the complete rectangle or nothing: a failed or refused request, a selection that changed, a revision that moved or a workspace
// reset discards what was gathered and writes nothing. Success is reported only after the clipboard write resolved. Where the browser accepts an asynchronous write
// inside the user's gesture (ClipboardItem with a promise) the text is delivered when ready; otherwise a "Copy" completion button (a new user gesture) appears.

const WW_TP_CLIP_MAX_CELLS = 250000;
const WW_TP_CLIP_MAX_BYTES = 16 * 1024 * 1024;
const WW_TP_CLIP_ROWS_PER_REQUEST = 2000;
const WW_TP_CLIP_COLUMNS_PER_REQUEST = 64;
const WW_TP_CLIP_CONCURRENCY = 2;
const WW_TP_CLIP_TOO_LARGE = "Selection too large. Use Export instead.";
const WW_TP_CLIP_FORMULA_LEAD = ["=", "+", "-", "@", "\t", "\r", "\n", "＝", "＋", "－", "＠"];

class WwTpClipFailure extends Error {
    constructor(message, kind) { super(message); this.kind = kind || "failed"; }
}

const wwTpClip = {
    job: null,            // the copy in progress: { id, tableId, controller, withHeaders, phase, done, total }
    seq: 0,
    keepLast: false,      // diagnostics: keep the last delivered text (never on by default)
    maxBytes: WW_TP_CLIP_MAX_BYTES,   // the payload limit; a diagnostics knob so a specification can prove its enforcement (production never changes it)
    last: null,
    lastInfo: null,
    statusTimer: 0,
};

// ---- Text -----------------------------------------------------------------------------------------------------------------------------
function wwTpClipCell(text) {
    return /[\t\r\n"]/.test(text) ? '"' + text.replace(/"/g, '""') + '"' : text;
}

function wwTpClipNeutralise(label) {
    return WW_TP_CLIP_FORMULA_LEAD.some((lead) => label.startsWith(lead)) ? "'" + label : label;
}

// S6 `clean_label`: untrusted text -> one bounded line (control characters and line breaks become a space, runs of spaces collapse).
function wwTpClipCleanLabel(text, limit) {
    const collapsed = String(text === null || text === undefined ? "" : text).replace(/[\u0000-\u001f\u007f-\u009f\u2028\u2029]+/g, " ").split(/\s+/).filter(Boolean).join(" ");
    return collapsed.slice(0, limit || 160).trimEnd();
}

// S6 `column_header` and `unique_headers` (the neutralisation is applied before uniqueness, as there).
function wwTpClipHeaders(rawHeaders) {
    const seen = new Set();
    return rawHeaders.map((raw) => {
        const base = wwTpClipNeutralise(raw);
        let candidate = base;
        let n = 1;
        while (seen.has(candidate)) { n += 1; candidate = base + " #" + n; }
        seen.add(candidate);
        return candidate;
    });
}

function wwTpClipColumnHeader(displayName, unit, recordingLabel, qualifier) {
    const name = wwTpClipCleanLabel(displayName) || "Channel";
    const unitText = unit ? wwTpClipCleanLabel(unit, 40) : "";
    const label = wwTpClipCleanLabel(recordingLabel);
    // S8-O6: a current EXPLORATORY calculated result carries the S6 export's own qualifier, after the unit and the recording label
    return name + (unitText ? " (" + unitText + ")" : "") + (label ? " — " + label : "") + (qualifier === "exploratory" ? " [Exploratory]" : "");
}

// S8-O5: a calculated result that is stale, unavailable or pending is never copied (the whole copy is refused, with the reason); a copy of columns that are all usable is
// not affected by an unusable calculated column elsewhere in the table.
function wwTpClipRefusal(name, state) {
    if (!state || state.availability === "available") return null;
    const what = state.availability === "stale" ? "Stale \u2014 recalculation required"
        : state.availability === "pending" ? "Calculating\u2026"
        : "Unavailable" + (wwTpGridCalcStateTitle("unavailable", state.reason, state.message) ? " \u2014 " + wwTpGridCalcStateTitle("unavailable", state.reason, state.message) : "");
    return new WwTpClipFailure("'" + wwTpClipCleanLabel(name, 80) + "': " + what + ". Nothing was copied.", "refused");
}

// ---- The plan ---------------------------------------------------------------------------------------------------------------------------
// Everything the copy needs that can be known without a request, or the reason it cannot proceed.
function wwTpClipPlan() {
    const rect = wwTpCsRect();
    if (!rect || !wwTpCsIsCurrent()) return { error: new WwTpClipFailure("The selection is no longer valid.", "invalid") };
    if (rect.cells > WW_TP_CLIP_MAX_CELLS) return { error: new WwTpClipFailure(WW_TP_CLIP_TOO_LARGE, "too-large") };
    const meta = wwTpDataMeta(rect.dataId);
    const range = wwTpGridRange(rect.tableId);
    const total = wwTpDataTotal(rect.dataId);
    if (!meta || total === null) return { error: new WwTpClipFailure("The table's data is not loaded yet.", "invalid") };
    const start = range ? range.start : 0;
    const end = range ? range.end : total;
    if (rect.r0 < start || rect.r1 >= end) return { error: new WwTpClipFailure("The selection is outside the table's rows.", "invalid") };
    const logical = wwTpGridLogicalColumns(rect.tableId);
    const columns = rect.keys.map((key) => {
        if (key === "timestamp") return { key, time: true };
        const column = logical.find((candidate) => candidate.key === key);
        const details = wwTpGridColumnDetails(rect.tableId, key);
        if (!column || !details) return null;
        const calculated = column.kind === "calculated";
        const state = calculated ? wwTpDataColumnState(rect.dataId, details.colId) : null;
        return { key, time: false, kind: column.kind, name: column.name, sourceId: column.sourceId, available: column.available, colId: details.colId,
            calculatedChannelId: column.calculatedChannelId || null, resultState: state, qualifier: state && state.qualifier ? state.qualifier : null };
    });
    if (columns.some((column) => column === null)) return { error: new WwTpClipFailure("The selection is no longer valid.", "invalid") };
    for (const column of columns) {
        const refusal = !column.time && column.kind === "calculated" ? wwTpClipRefusal(column.name, column.resultState) : null;
        if (refusal) return { error: refusal };
    }
    const first = Math.floor(rect.r0 / WW_TP_DATA_CHUNK_ROWS);
    const last = Math.floor(rect.r1 / WW_TP_DATA_CHUNK_ROWS);
    const cached = (colId) => { for (let chunk = first; chunk <= last; chunk += 1) if (!wwTpDataChunk(rect.dataId, colId, chunk)) return false; return true; };
    const timeCached = () => { for (let chunk = first; chunk <= last; chunk += 1) if (!wwTpDataTimeline(rect.dataId, chunk)) return false; return true; };
    for (const column of columns) column.cached = column.time ? timeCached() : !column.available || cached(column.colId);
    return { rect, meta, columns, rows: rect.rows, start, end, fully: columns.every((column) => column.cached) };
}

// ---- Retrieval --------------------------------------------------------------------------------------------------------------------------
function wwTpClipBody(context, columns, offset, limit, withTime) {
    // a calculated column is read under the result revision the table shows: another revision answers it as unavailable and the copy is refused, never merged
    const ref = (column) => (column.kind === "calculated"
        ? { kind: "calculated", name: column.name, calculated_channel_id: column.calculatedChannelId,
            expected_result_revision: column.resultState && column.resultState.revision ? column.resultState.revision : undefined }
        : { kind: column.kind, name: column.name });
    if (!context.sync) {
        return { channels: columns.map(ref), offset, limit, include_timestamps: withTime };
    }
    return {
        participant_ids: context.sync.participantIds, columns: columns.map((column) => Object.assign({ source_id: column.sourceId }, ref(column))),
        offset, limit, include_timestamps: withTime, include_native_indices: false, expected_group_revision: context.sync.revision,
    };
}

// One read-only window request. Returns the parsed answer or throws WwTpClipFailure; nothing in the data layer is touched.
async function wwTpClipFetch(plan, columns, offset, limit, withTime, signal) {
    const context = wwTpDataBlockContext(plan.rect.dataId);
    if (!context || context.workspaceId !== currentWorkspaceId()) throw new WwTpClipFailure("The table changed while the data was being collected.", "invalid");
    let response;
    try {
        response = await fetch(context.url, {
            method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(wwTpClipBody(context, columns, offset, limit, withTime)), signal,
        });
    } catch (error) {
        if (signal.aborted) throw new WwTpClipFailure("Copy cancelled.", "cancelled");
        throw new WwTpClipFailure("The data could not be loaded for the copy: " + (error && error.message ? error.message : "network error"), "failed");
    }
    let text;
    try { text = await response.text(); } catch (error) { throw new WwTpClipFailure(signal.aborted ? "Copy cancelled." : "The data could not be loaded for the copy.", signal.aborted ? "cancelled" : "failed"); }
    if (!response.ok) {
        let message = "The data could not be loaded for the copy (" + response.status + ").";
        try { const detail = JSON.parse(text).detail; if (detail && detail.message) message = detail.message; } catch (error) { /* keep the status text */ }
        throw new WwTpClipFailure(message, response.status === 409 ? "invalid" : "failed");
    }
    const data = JSON.parse(text);
    // the answer must be of the table, the rows and the revision the selection was made on
    const current = wwTpDataBlockContext(plan.rect.dataId);
    if (!current || signal.aborted) throw new WwTpClipFailure("Copy cancelled.", "cancelled");
    if (context.sync) {
        if (!data.tokens || data.tokens.revision !== context.sync.revision || data.total_row_count !== context.total) throw new WwTpClipFailure("The synchronised table changed while the data was being collected.", "invalid");
    } else if (data.total_row_count !== context.total || !data.time || !context.meta || data.time.time_reference_revision !== context.meta.time_reference_revision
        || data.time.kind !== context.meta.kind || data.time.origin_epoch_s !== context.meta.origin_epoch_s || data.time.origin_frac_ns !== context.meta.origin_frac_ns) {
        throw new WwTpClipFailure("The table's data changed while it was being collected.", "invalid");
    }
    if (!Array.isArray(data.columns) || data.columns.length !== columns.length) throw new WwTpClipFailure("The data returned for the copy did not match the selection.", "invalid");
    return data;
}

// ---- Building the text -------------------------------------------------------------------------------------------------------------------
function wwTpClipTooLarge() { return new WwTpClipFailure(WW_TP_CLIP_TOO_LARGE, "too-large"); }

// The cells the cache already holds, read SYNCHRONOUSLY (the copy event needs its text inside the event). -> the gathering state.
function wwTpClipGatherCached(plan) {
    const { rect, columns, rows } = plan;
    const state = { texts: columns.map(() => new Array(rows)), keys: new Array(rows), bytes: 0, haveKeys: false };
    const addBytes = (n) => { state.bytes += n; if (state.bytes > wwTpClip.maxBytes) throw wwTpClipTooLarge(); };
    state.addBytes = addBytes;
    const chunkRows = WW_TP_DATA_CHUNK_ROWS;
    const timeColumn = columns.find((column) => column.time);
    if (timeColumn && timeColumn.cached) {
        for (let n = rect.r0; n <= rect.r1; n += 1) {
            const chunk = Math.floor(n / chunkRows);
            state.keys[n - rect.r0] = wwTpDataTimeline(rect.dataId, chunk)[n - chunk * chunkRows];
        }
        state.haveKeys = true;
    }
    columns.forEach((column, c) => {
        if (column.time || !column.cached) return;
        if (!column.available) { for (let r = 0; r < rows; r += 1) state.texts[c][r] = "Unavailable"; addBytes(rows * ("Unavailable".length + 1)); return; }
        for (let n = rect.r0; n <= rect.r1; n += 1) {
            const chunk = Math.floor(n / chunkRows);
            const entry = wwTpDataChunk(rect.dataId, column.colId, chunk);
            if (entry && entry.unavailable) throw wwTpClipRefusal(column.name, { availability: entry.unavailable, reason: entry.reason, message: entry.message });
            const within = n - chunk * chunkRows;
            const value = entry.values[within];
            if (value === undefined) throw new WwTpClipFailure("The data returned for the copy did not match the selection.", "invalid");
            const text = wwTpFmtValue(value, entry.exc ? entry.exc.get(within) : undefined).text;
            state.texts[c][n - rect.r0] = text;
            addBytes(text.length + 1);
        }
    });
    return state;
}

// Collect what the cache does not hold through a dedicated plan of read-only blocks, two requests at a time; every block is checked before it is used.
async function wwTpClipGatherMissing(plan, job, state, progress) {
    const { rect, columns } = plan;
    const signal = job.controller.signal;
    const needFetchTime = columns.some((column) => column.time && !column.cached);
    const missing = columns.map((column, c) => ({ column, c })).filter((entry) => !entry.column.time && !entry.column.cached);
    const requests = [];
    const groups = [];
    for (let i = 0; i < missing.length; i += WW_TP_CLIP_COLUMNS_PER_REQUEST) groups.push(missing.slice(i, i + WW_TP_CLIP_COLUMNS_PER_REQUEST));
    if (groups.length === 0 && needFetchTime) groups.push([]);
    groups.forEach((group, g) => {
        for (let offset = rect.r0; offset <= rect.r1; offset += WW_TP_CLIP_ROWS_PER_REQUEST) {
            requests.push({ group, offset, limit: Math.min(WW_TP_CLIP_ROWS_PER_REQUEST, rect.r1 - offset + 1), withTime: needFetchTime && g === 0 });
        }
    });
    let next = 0;
    let finished = 0;
    progress({ done: 0, total: requests.length });
    const worker = async () => {
        while (next < requests.length) {
            if (signal.aborted) return;
            const request = requests[next];
            next += 1;
            const data = await wwTpClipFetch(plan, request.group.map((entry) => entry.column), request.offset, request.limit, request.withTime, signal);
            if (signal.aborted) return;
            if (request.withTime) {
                if (!Array.isArray(data.elapsed_ns) || data.elapsed_ns.length !== request.limit) throw new WwTpClipFailure("The data returned for the copy did not match the selection.", "invalid");
                for (let i = 0; i < request.limit; i += 1) state.keys[request.offset - rect.r0 + i] = data.elapsed_ns[i];
            }
            request.group.forEach((entry, k) => {
                const answered = data.columns[k];
                if (answered && answered.kind === "calculated" && answered.availability !== "available") {
                    throw wwTpClipRefusal(entry.column.name, { availability: answered.availability, reason: answered.reason, message: answered.message });
                }
                if (!answered || answered.name !== entry.column.name || !Array.isArray(answered.values) || answered.values.length !== request.limit) {
                    throw new WwTpClipFailure("The data returned for the copy did not match the selection.", "invalid");
                }
                const exceptions = answered.exceptions && answered.exceptions.length ? new Map(answered.exceptions) : null;
                for (let i = 0; i < request.limit; i += 1) {
                    const text = wwTpFmtValue(answered.values[i], exceptions ? exceptions.get(i) : undefined).text;
                    state.texts[entry.c][request.offset - rect.r0 + i] = text;
                    state.addBytes(text.length + 1);
                }
            });
            finished += 1;
            progress({ done: finished, total: requests.length });
        }
    };
    const workers = [];
    for (let i = 0; i < Math.min(WW_TP_CLIP_CONCURRENCY, requests.length); i += 1) workers.push(worker());
    try {
        await Promise.all(workers);
    } catch (error) {
        job.controller.abort();                   // one failed block stops the others: nothing partial is ever used
        throw error;
    }
    if (signal.aborted) throw new WwTpClipFailure("Copy cancelled.", "cancelled");
}

// A timestamp that cannot be written exactly is REFUSED with a plain reason; it is never written with another zone, with UTC or truncated.
//   * the recording needs more fraction digits than it declares (never truncated);
//   * the display time zone is not one this browser's Intl knows (a RangeError from the shared wall-clock formatter): the copy stops, nothing is written.
function wwTpClipExplain(error) {
    if (error instanceof WwTpFmtPrecisionError) return "A timestamp in the selection cannot be copied exactly.";
    if (error instanceof RangeError) return "The display time zone is not supported by this browser, so timestamps cannot be copied exactly. Nothing was copied.";
    return null;
}

function wwTpClipTimestampTexts(plan, keys) {
    const { meta, rows } = plan;
    const first = keys[0];
    const last = keys[rows - 1];
    const dayPrefix = wwTpFmtCanonicalDayPrefix(meta, Math.min(first, last), Math.max(first, last));
    const line = wwTpFmtCanonicalTimeline(meta, dayPrefix);
    const out = new Array(rows);
    try {
        for (let r = 0; r < rows; r += 1) out[r] = line(keys[r]);
    } catch (error) {
        const explained = wwTpClipExplain(error);
        if (explained) throw new WwTpClipFailure(explained, "failed");
        throw error;
    }
    return { out, dayPrefix };
}

function wwTpClipHeaderRow(plan, dayPrefix) {
    const info = wwTpClipRecordingLabels(plan.rect.tableId);
    const raw = plan.columns.map((column) => {
        if (column.time) return wwTpFmtCanonicalHeader(plan.meta, dayPrefix);
        const catalogue = wwTpSelColumnInfo(column.key);
        return wwTpClipColumnHeader(catalogue ? catalogue.displayName : column.name, catalogue ? catalogue.unit : "", info.labels.get(column.sourceId || plan.rect.tableId) || "", column.qualifier);
    });
    return wwTpClipHeaders(raw);
}

// The recording line of a header: the S6 export's own (the recordings the table involves, labelled so two recordings that share a station stay distinguishable).
function wwTpClipRecordingLabels(tableId) {
    const order = typeof wwTpWsRecordingOrder === "function" ? wwTpWsRecordingOrder() : new Map();
    let ids = wwTpSelTables().map((table) => table.id);
    if (typeof tableId === "string" && tableId.startsWith("sync:") && typeof wwTpSyncPresentation === "function") {
        const group = wwTpSyncPresentation().groups.find((candidate) => "sync:" + candidate.groupId === tableId);
        if (group && group.ready) ids = group.ready.participantIds;
    }
    return { labels: typeof wwTpWsRecordingLabels === "function" ? wwTpWsRecordingLabels(ids, order) : new Map() };
}

// The text of the gathered cells. -> { text, rows, columns, cells, bytes }. Synchronous.
function wwTpClipFinish(plan, state, withHeaders) {
    const { texts, keys } = state;
    let dayPrefix = false;
    plan.columns.forEach((column, c) => {
        if (!column.time) return;
        const stamped = wwTpClipTimestampTexts(plan, keys);
        dayPrefix = stamped.dayPrefix;
        texts[c] = stamped.out;
    });
    let bytes = 0;
    for (let c = 0; c < plan.columns.length; c += 1) bytes += texts[c].reduce((n, text) => n + text.length + 1, 0);
    const lines = [];
    if (withHeaders) {
        const header = wwTpClipHeaderRow(plan, dayPrefix).map(wwTpClipCell).join("\t");
        bytes += new TextEncoder().encode(header).length + 2;
        lines.push(header);
    }
    if (bytes > wwTpClip.maxBytes) throw wwTpClipTooLarge();
    for (let r = 0; r < plan.rows; r += 1) {
        const parts = new Array(plan.columns.length);
        for (let c = 0; c < plan.columns.length; c += 1) parts[c] = wwTpClipCell(texts[c][r]);
        lines.push(parts.join("\t"));
    }
    return { text: lines.join("\r\n"), rows: plan.rows, columns: plan.columns.length, cells: plan.rows * plan.columns.length, bytes,
        exploratory: plan.columns.some((column) => column.qualifier === "exploratory") };
}

async function wwTpClipBuild(plan, job, withHeaders, progress) {
    const state = wwTpClipGatherCached(plan);
    await wwTpClipGatherMissing(plan, job, state, progress);
    return wwTpClipFinish(plan, state, withHeaders);
}

// ---- Status -----------------------------------------------------------------------------------------------------------------------------
function wwTpClipStatusEl(tableId) {
    const section = document.querySelector('#wwTpWorkspace > section.ww-tp-table[data-table-id="' + CSS.escape(tableId) + '"]');
    if (!section) return null;
    let el = section.querySelector(".ww-tp-clip-status");
    if (!el) {
        const head = section.querySelector(".ww-tp-table-head");
        if (!head) return null;
        el = document.createElement("span");
        el.className = "ww-tp-clip-status";
        el.setAttribute("role", "status");
        el.setAttribute("aria-live", "polite");
        el.hidden = true;
        const summary = head.querySelector(".ww-tp-sel-summary");
        if (summary) summary.after(el); else head.appendChild(el);
    }
    return el;
}

// kind: "info" | "ok" | "error". actions: [{ label, run }]
function wwTpClipStatus(tableId, text, kind, actions, keep) {
    const el = wwTpClipStatusEl(tableId);
    if (!el) return;
    if (wwTpClip.statusTimer) { clearTimeout(wwTpClip.statusTimer); wwTpClip.statusTimer = 0; }
    el.replaceChildren(document.createTextNode(text));
    el.setAttribute("data-kind", kind);
    for (const action of actions || []) {
        const button = document.createElement("button");
        button.type = "button";
        button.className = "ww-tp-clip-action";
        button.textContent = action.label;
        button.addEventListener("click", action.run);
        el.append(" ", button);
    }
    el.hidden = false;
    if (kind === "ok" && !keep) wwTpClip.statusTimer = setTimeout(() => { el.hidden = true; el.textContent = ""; wwTpClip.statusTimer = 0; }, 4000);
}

function wwTpClipStatusClear(tableId) {
    const el = wwTpClipStatusEl(tableId);
    if (el) { el.hidden = true; el.textContent = ""; }
}

// ---- Delivery ---------------------------------------------------------------------------------------------------------------------------
function wwTpClipEditable(node) {
    return node instanceof Element && !!node.closest("input, textarea, select, [contenteditable=''], [contenteditable='true'], dialog, .ww-tp-menu");
}

async function wwTpClipWriteText(text) {
    if (navigator.clipboard && navigator.clipboard.writeText) {
        try { await navigator.clipboard.writeText(text); return; } catch (error) { /* fall back below */ }
    }
    const area = document.createElement("textarea");
    area.value = text;
    area.setAttribute("readonly", "");
    area.style.cssText = "position: fixed; top: 0; left: 0; opacity: 0; pointer-events: none;";
    document.body.appendChild(area);
    area.select();
    let ok = false;
    try { ok = document.execCommand("copy"); } catch (error) { ok = false; }
    area.remove();
    if (!ok) throw new WwTpClipFailure("The browser did not allow the copy.", "failed");
}

function wwTpClipRemember(result) {
    wwTpClip.lastInfo = { rows: result.rows, columns: result.columns, cells: result.cells, bytes: result.bytes };
    wwTpClip.last = wwTpClip.keepLast ? result.text : null;
}

function wwTpClipDone(job, result) {
    wwTpClipRemember(result);
    // S8-O6: values-only data is exact and carries no qualifier; the selection's exploratory results are said once, in the status (only after the write succeeded)
    const qualification = result.exploratory && !job.withHeaders ? ". Includes exploratory calculated results." : "";
    wwTpClipStatus(job.tableId, "Copied " + result.rows.toLocaleString("en-US") + (result.rows === 1 ? " row" : " rows") + " × " + result.columns.toLocaleString("en-US") + (result.columns === 1 ? " column" : " columns") + qualification, "ok");
    if (typeof wwTpCiAnnounce === "function") wwTpCiAnnounce("Copied " + result.rows + " rows by " + result.columns + " columns");
    if (wwTpClip.job === job) wwTpClip.job = null;
}

function wwTpClipFail(job, error) {
    if (wwTpClip.job === job) wwTpClip.job = null;
    if (error && error.kind === "cancelled") { wwTpClipStatusClear(job.tableId); return; }
    const message = error instanceof WwTpClipFailure ? error.message : "The copy failed: " + (error && error.message ? error.message : "unexpected error");
    wwTpClipStatus(job.tableId, message, "error");
    if (typeof wwTpCiAnnounce === "function") wwTpCiAnnounce(message);
}

function wwTpClipAbort() {
    const job = wwTpClip.job;
    if (!job) return;
    wwTpClip.job = null;
    job.controller.abort();
    wwTpClipStatusClear(job.tableId);
}

// Run one copy from a user gesture. `sync` (the copy event): the data is cached and the text is written into the event itself.
async function wwTpClipRun(withHeaders, copyEvent) {
    wwTpClipAbort();
    const plan = wwTpClipPlan();
    const tableId = plan.rect ? plan.rect.tableId : (wwTpCs.sel ? wwTpCs.sel.tableId : null);
    if (plan.error) {
        if (tableId) wwTpClipStatus(tableId, plan.error.message, "error");
        if (copyEvent) copyEvent.preventDefault();
        return;
    }
    const job = { id: ++wwTpClip.seq, tableId, controller: new AbortController(), withHeaders, done: 0, total: 0 };
    wwTpClip.job = job;
    const progress = (p) => {
        if (wwTpClip.job !== job || !p.total) return;
        wwTpClipStatus(tableId, "Collecting data for the copy… " + p.done + " of " + p.total, "info", [{ label: "Cancel", run: () => wwTpClipAbort() }]);
    };
    // 1. everything cached: build synchronously, and write inside the gesture
    if (plan.fully) {
        let result;
        try {
            result = wwTpClipFinish(plan, wwTpClipGatherCached(plan), withHeaders);           // synchronous: the copy event's data can only be written during the event
        } catch (error) {
            if (copyEvent) copyEvent.preventDefault();
            wwTpClipFail(job, error);
            return;
        }
        if (copyEvent) {
            copyEvent.clipboardData.setData("text/plain", result.text);
            copyEvent.preventDefault();
            wwTpClipDone(job, result);
            return;
        }
        try {
            await wwTpClipWriteText(result.text);
        } catch (error) {
            wwTpClipFail(job, error);
            return;
        }
        wwTpClipDone(job, result);
        return;
    }
    // 2. data to collect: retrieval is asynchronous, so the write is handed a promise INSIDE the gesture where the browser allows it
    if (copyEvent) copyEvent.preventDefault();
    wwTpClipStatus(tableId, "Collecting data for the copy…", "info", [{ label: "Cancel", run: () => wwTpClipAbort() }]);
    const building = wwTpClipBuild(plan, job, withHeaders, progress);
    building.catch(() => { /* handled below */ });
    let retrievalError = null;
    const textPromise = building.then((result) => result, (error) => { retrievalError = error; throw error; });
    if (window.ClipboardItem && navigator.clipboard && navigator.clipboard.write) {
        try {
            const item = new ClipboardItem({ "text/plain": textPromise.then((result) => new Blob([result.text], { type: "text/plain" })) });
            await navigator.clipboard.write([item]);
            if (wwTpClip.job !== job) return;                       // cancelled or superseded while it was being written: nothing is reported
            const result = await textPromise;
            wwTpClipDone(job, result);
            return;
        } catch (error) {
            if (retrievalError) { wwTpClipFail(job, retrievalError); return; }
            // the browser refused an asynchronous write (no gesture left, no permission): fall through to the completion action
        }
    }
    let result;
    try {
        result = await textPromise;
    } catch (error) {
        wwTpClipFail(job, error);
        return;
    }
    if (wwTpClip.job !== job) return;
    wwTpClipStatus(tableId, "Copy ready — ", "info", [
        { label: "Copy", run: async () => {
            if (wwTpClip.job !== job) return;
            try { await wwTpClipWriteText(result.text); } catch (error) { wwTpClipFail(job, error); return; }
            wwTpClipDone(job, result);
        } },
        { label: "Discard", run: () => wwTpClipAbort() },
    ]);
}

// ---- Wiring -----------------------------------------------------------------------------------------------------------------------------
function wwTpClipMenuItems() {
    return [
        { label: "Copy", run: () => { wwTpClipRun(false, null); } },
        { label: "Copy with headers", run: () => { wwTpClipRun(true, null); } },
    ];
}

(function wwTpClipInit() {
    document.addEventListener("copy", (event) => {
        if (!wwTpCs.sel) return;
        const active = document.activeElement;
        if (wwTpClipEditable(active) || wwTpClipEditable(event.target)) return;
        if (active && active !== document.body && !(active.closest && active.closest("#wwTpWorkspace"))) return;
        const text = String(window.getSelection ? window.getSelection() : "");
        if (text !== "") return;                                    // the user selected ordinary text somewhere: the browser's own copy
        const page = document.getElementById("pageTable");
        if (page && page.hidden) return;
        wwTpClipRun(false, event);
    });
    if (typeof wwTpCsSubscribe === "function") {
        wwTpCsSubscribe((event) => {
            const job = wwTpClip.job;
            if (job && (event.type === "clear" || event.type === "selection")) wwTpClipAbort();
            if (event.type === "clear") wwTpClipStatusClear(event.tableId);
        });
    }
})();

// ---- Read-only view, for tests and diagnostics -------------------------------------------------------------------------------------
function wwTpClipState() {
    return { busy: !!wwTpClip.job, last: wwTpClip.last, lastInfo: wwTpClip.lastInfo, limits: { cells: WW_TP_CLIP_MAX_CELLS, bytes: wwTpClip.maxBytes } };
}

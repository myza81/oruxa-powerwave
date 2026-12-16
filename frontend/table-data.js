// Table data layer (Table Page Redesign, Slice S3): the bounded cache and the request lifecycle for the Table page's sample data.
//
// A classic script loaded by index.html before table-workspace.js. It talks to ONE additive backend endpoint,
//     POST /api/v1/workspaces/{workspace}/sources/{source}/table-window
// (backend/app/services/table_data_service.py) and nothing else (the legacy `GET .../table` endpoint was retired by LTR-3; Split View reads the same
// table-range / table-nearest / table-window services through its own adapter). The backend stays the authority for every sample value, native row order, total row count and native
// timestamp; this file keeps only COPIES of what it was sent, for as long as they are useful, and never edits, rounds, interpolates,
// averages or fills a value.
//
// Shape of the cache
//   * One store per RECORDING (source id). A store holds the recording's timestamp metadata (`meta`, the response's `time` block), its total
//     native row count, and chunks of rows: a chunk is CHUNK_ROWS consecutive native rows. For each chunk the store holds the timestamps
//     (`timeline`, shared by every column) and, per column, the values. A column is identified inside its recording by "kind:name" (the
//     backend's own identity), so two recordings that share channel names never share data -- their stores are different.
//   * Requests are per chunk and carry ONLY the columns that chunk is missing, so activating one more channel fetches that one column for
//     the chunks being looked at, and hiding a column removes nothing: its data stays cached (and is evicted only by the budget), so
//     showing it again is instant.
//
// Lifecycle (every one of these is covered by a browser test)
//   * Dedupe: a (column, chunk) already in flight is never requested twice. Pending work per recording is REPLACED by every ensure(),
//     so the queue cannot grow while the user scrolls; at most MAX_CONCURRENT requests are in flight across all tables.
//   * Obsolete work is dropped: an ensure() that no longer needs a chunk (or a column) aborts that request. A response is applied only if
//     its store is still the live one (same generation) in the same workspace; otherwise it is discarded, so a late response can never
//     restore a removed column, a removed recording, or data of another workspace.
//   * Invalidation: removal of a recording, a workspace reset, a catalogue `updated` event (a time-reference change) and a response whose
//     `time_reference_revision`, time kind or total row count disagrees with the cached metadata each drop the affected store.
//   * Bounded memory: CELL_BUDGET cached value cells and TIMELINE_ROW_BUDGET cached timestamps across all tables; the oldest chunks that
//     are not in a table's current window are evicted first, and a window being shown is never evicted from under it.
//
// The parameter values below are PROVISIONAL implementation choices selected from measurement (see TABLE_PAGE_REDESIGN_S3_*.md); none is
// an owner requirement and none is a user-facing setting.

const WW_TP_DATA_CHUNK_ROWS = 500;
const WW_TP_DATA_CELL_BUDGET = 3000000;
const WW_TP_DATA_TIMELINE_ROW_BUDGET = 1000000;
const WW_TP_DATA_COLUMNS_PER_REQUEST = 64;
const WW_TP_DATA_MAX_CONCURRENT = 4;
const WW_TP_DATA_KEY_SEP = "\u0001";

const wwTpData = {
    stores: new Map(),        // source id -> store
    listeners: new Set(),     // functions called with { type: "data" | "invalidated" | "error" | "idle", sourceId }
    jobs: new Set(),          // requests in flight (any recording)
    entries: new Map(),       // "source|column|chunk" -> { store, colId, chunk, cells }, oldest first (the eviction order)
    timelines: new Map(),     // "source|chunk" -> { store, chunk, rows }, oldest first
    cells: 0,
    timelineRows: 0,
    stats: { requests: 0, completed: 0, aborted: 0, failed: 0, stale: 0, evicted: 0, cacheHits: 0, bytes: 0 },
};

// A column's identity inside its recording's store. A calculated column is identified by the calculated channel's ID (S8): a name never identifies a result.
function wwTpDataColumnId(kind, name, calculatedChannelId) {
    return kind === "calculated" ? "calculated:" + calculatedChannelId : kind + ":" + name;
}

function wwTpDataSubscribe(listener) {
    wwTpData.listeners.add(listener);
    return () => { wwTpData.listeners.delete(listener); };
}

function wwTpDataNotify(event) {
    for (const listener of Array.from(wwTpData.listeners)) {
        try {
            listener(event);
        } catch (error) {
            console.error("Table data listener failed", error);
        }
    }
}

// Synchronised stores (Table Page Redesign, Slice S5b). A store may carry `sync`: the synchronised transport of ONE prepared revision of one
// authoritative Time Group ({ groupId, participantIds, revision, frozen }). Its rows are UNION rows (the backend's exact canonical union), its
// columns are typed by their recording, and every request carries the group revision it was prepared under. A store without `sync` is exactly
// the independent S3 store: same URL, same body, same `kind:name` column identity. The store's id is a data id chosen by table-sync.js
// ("sync:<group>#<n>", one per prepared revision) -- never reused, so a late response of an older revision can only find its own store.
function wwTpDataSyncColumnId(sourceId, kind, name, calculatedChannelId) {
    return sourceId + "\u0002" + (kind === "calculated" ? "calculated:" + calculatedChannelId : kind + ":" + name);
}

function wwTpDataGetStore(sourceId, create, sync) {
    let store = wwTpData.stores.get(sourceId);
    if (store && store.workspaceId !== currentWorkspaceId()) {   // another workspace: nothing cached here belongs to it
        wwTpDataDropStore(store);
        store = null;
    }
    if (!store && create) {
        store = {
            sourceId, workspaceId: currentWorkspaceId(),
            sync: sync ? { groupId: sync.groupId, participantIds: sync.participantIds.slice(), revision: sync.revision, frozen: false } : null,
            meta: null, total: null, version: 0, gen: 0,
            timeline: new Map(),            // chunk -> Array of elapsed_ns
            columns: new Map(),             // column id -> Map(chunk -> { values, exc })
            errors: new Map(),              // "column|chunk" -> message
            calc: new Map(),                // S8, calculated columns: column id -> { availability, reason, message, qualifier, revision } as the backend last said
            plan: [],                       // pending jobs, most useful first
            running: new Set(),             // jobs of this store in flight
            flight: new Set(),              // "column|chunk" and "t|chunk" keys of work in flight
            visible: { chunks: new Set(), columns: new Set() },
        };
        wwTpData.stores.set(sourceId, store);
    }
    return store || null;
}

// ---- Cache accounting ----------------------------------------------------------------------------------------------------------
function wwTpDataEntryKey(sourceId, colId, chunk) { return sourceId + WW_TP_DATA_KEY_SEP + colId + WW_TP_DATA_KEY_SEP + chunk; }
function wwTpDataTimelineKey(sourceId, chunk) { return sourceId + WW_TP_DATA_KEY_SEP + chunk; }

function wwTpDataIsPinned(store, colId, chunk) {
    return store.visible.chunks.has(chunk) && (colId === null || store.visible.columns.has(colId));
}

function wwTpDataEvict() {
    if (wwTpData.cells > WW_TP_DATA_CELL_BUDGET) {
        for (const [key, entry] of wwTpData.entries) {
            if (wwTpData.cells <= WW_TP_DATA_CELL_BUDGET) break;
            if (wwTpDataIsPinned(entry.store, entry.colId, entry.chunk)) continue;
            wwTpDataRemoveEntry(key, entry);
            wwTpData.stats.evicted += 1;
        }
    }
    if (wwTpData.timelineRows > WW_TP_DATA_TIMELINE_ROW_BUDGET) {
        for (const [key, entry] of wwTpData.timelines) {
            if (wwTpData.timelineRows <= WW_TP_DATA_TIMELINE_ROW_BUDGET) break;
            if (wwTpDataIsPinned(entry.store, null, entry.chunk)) continue;
            wwTpData.timelines.delete(key);
            wwTpData.timelineRows -= entry.rows;
            entry.store.timeline.delete(entry.chunk);
            wwTpData.stats.evicted += 1;
        }
    }
}

function wwTpDataRemoveEntry(key, entry) {
    wwTpData.entries.delete(key);
    wwTpData.cells -= entry.cells;
    const byChunk = entry.store.columns.get(entry.colId);
    if (byChunk) byChunk.delete(entry.chunk);
}

function wwTpDataTouch(store, colId, chunk) {
    const key = wwTpDataEntryKey(store.sourceId, colId, chunk);
    const entry = wwTpData.entries.get(key);
    if (entry) { wwTpData.entries.delete(key); wwTpData.entries.set(key, entry); }   // most recently used goes last
}

// ---- Dropping state --------------------------------------------------------------------------------------------------------------
function wwTpDataAbortStore(store) {
    store.plan = [];
    for (const job of Array.from(store.running)) wwTpDataAbortJob(job);
}

function wwTpDataAbortJob(job) {
    if (job.aborted) return;
    job.aborted = true;
    wwTpData.stats.aborted += 1;
    try { job.controller.abort(); } catch (error) { /* already finished */ }
}

// Forget a recording's store entirely: its requests, its entries and its accounting.
function wwTpDataDropStore(store) {
    wwTpDataAbortStore(store);
    for (const [key, entry] of Array.from(wwTpData.entries)) if (entry.store === store) { wwTpData.entries.delete(key); wwTpData.cells -= entry.cells; }
    for (const [key, entry] of Array.from(wwTpData.timelines)) if (entry.store === store) { wwTpData.timelines.delete(key); wwTpData.timelineRows -= entry.rows; }
    if (wwTpData.stores.get(store.sourceId) === store) wwTpData.stores.delete(store.sourceId);
    store.gone = true;
}

// Throw away everything cached for a recording but keep the store object (and what is visible), so the next ensure() refills it.
// S8: drop the cached chunks of ONE column (all of them, or all but `exceptChunk`): a calculated result changed, so nothing of the earlier result may remain on screen.
function wwTpDataPurgeColumn(store, colId, exceptChunk) {
    const byChunk = store.columns.get(colId);
    if (!byChunk) return;
    for (const chunk of Array.from(byChunk.keys())) {
        if (chunk === exceptChunk) continue;
        const key = wwTpDataEntryKey(store.sourceId, colId, chunk);
        const entry = wwTpData.entries.get(key);
        if (entry) { wwTpData.entries.delete(key); wwTpData.cells -= entry.cells; }
        byChunk.delete(chunk);
    }
    for (const key of Array.from(store.errors.keys())) if (key.startsWith(colId + WW_TP_DATA_KEY_SEP)) store.errors.delete(key);
    store.version += 1;
}

// S8: what the backend last said about a calculated column of a store -- { availability, reason, message, qualifier, revision } -- or null (a raw column, or nothing loaded yet).
function wwTpDataColumnState(dataId, colId) {
    const store = wwTpData.stores.get(dataId);
    return store && store.calc.has(colId) ? store.calc.get(colId) : null;
}

// S8: a calculated channel's result was replaced or removed, or an input recording's timing changed: forget what is known of it in every store, so it is read again
// under whatever revision now stands (the grid asks again on its next render).
function wwTpDataDropCalculated(calculatedChannelId) {
    const suffix = "calculated:" + calculatedChannelId;
    for (const store of wwTpData.stores.values()) {
        for (const colId of Array.from(store.columns.keys())) {
            if (colId === suffix || colId.endsWith("\u0002" + suffix)) {
                wwTpDataPurgeColumn(store, colId, -1);
                store.columns.delete(colId);
                store.calc.delete(colId);
            }
        }
        for (const colId of Array.from(store.calc.keys())) if (colId === suffix || colId.endsWith("\u0002" + suffix)) store.calc.delete(colId);
    }
    wwTpDataNotify({ type: "calculated", sourceId: null });
}

function wwTpDataPurgeStore(store, reason) {
    wwTpDataAbortStore(store);
    for (const [key, entry] of Array.from(wwTpData.entries)) if (entry.store === store) { wwTpData.entries.delete(key); wwTpData.cells -= entry.cells; }
    for (const [key, entry] of Array.from(wwTpData.timelines)) if (entry.store === store) { wwTpData.timelines.delete(key); wwTpData.timelineRows -= entry.rows; }
    store.timeline.clear();
    store.columns.clear();
    store.errors.clear();
    store.flight.clear();
    store.meta = null;
    store.total = null;
    store.gen += 1;      // a request still unwinding from before this point must not touch the new generation's in-flight marks
    store.version += 1;
    wwTpDataNotify({ type: "invalidated", sourceId: store.sourceId, reason });
}

function wwTpDataInvalidateSource(sourceId, reason) {
    const store = wwTpData.stores.get(sourceId);
    if (store) wwTpDataPurgeStore(store, reason);
}

function wwTpDataRemoveSource(sourceId) {
    const store = wwTpData.stores.get(sourceId);
    if (!store) return;
    wwTpDataDropStore(store);
    wwTpDataNotify({ type: "invalidated", sourceId, reason: "removed" });
}

function wwTpDataReset() {
    for (const store of Array.from(wwTpData.stores.values())) wwTpDataDropStore(store);
    wwTpDataNotify({ type: "invalidated", sourceId: null, reason: "reset" });
}

// Synchronised stores (S5b): forget one prepared revision (its requests, entries and accounting), and read / clear its failure freeze.
function wwTpDataDropById(dataId, reason) {
    const store = wwTpData.stores.get(dataId);
    if (!store) return;
    wwTpDataDropStore(store);
    wwTpDataNotify({ type: "invalidated", sourceId: dataId, reason: reason || "dropped" });
}

function wwTpDataSyncInfo(dataId) {
    const store = wwTpData.stores.get(dataId);
    return store && store.sync ? { groupId: store.sync.groupId, participantIds: store.sync.participantIds.slice(), revision: store.sync.revision, frozen: store.sync.frozen } : null;
}

// A prepared revision that is being replaced stops asking for rows (its time controls and its backend index are about to be superseded); what it already holds
// stays drawn until the new revision replaces it.
function wwTpDataSyncFreeze(dataId) {
    const store = wwTpData.stores.get(dataId);
    if (store && store.sync) { store.sync.frozen = true; wwTpDataAbortStore(store); }
}

function wwTpDataSyncUnfreeze(dataId) {
    const store = wwTpData.stores.get(dataId);
    if (store && store.sync) { store.sync.frozen = false; store.version += 1; wwTpDataNotify({ type: "data", sourceId: dataId }); }
}

// Stop every request without touching the cache (the Table page was left, or its tables are not on screen).
function wwTpDataSuspend() {
    for (const store of wwTpData.stores.values()) wwTpDataAbortStore(store);
}

// One table stopped showing a recording (its table closed, or the page was left): its requests stop and its window is no longer pinned
// against eviction. What is cached stays, so showing the table again needs no request while the budget has kept it.
function wwTpDataRelease(sourceId) {
    const store = wwTpData.stores.get(sourceId);
    if (!store) return;
    wwTpDataAbortStore(store);
    store.visible = { chunks: new Set(), columns: new Set() };
}

// ---- Read side ---------------------------------------------------------------------------------------------------------------------
function wwTpDataMeta(sourceId) { const store = wwTpData.stores.get(sourceId); return store ? store.meta : null; }
function wwTpDataTotal(sourceId) { const store = wwTpData.stores.get(sourceId); return store ? store.total : null; }
function wwTpDataVersion(sourceId) { const store = wwTpData.stores.get(sourceId); return store ? store.version : 0; }
function wwTpDataTimeline(sourceId, chunk) { const store = wwTpData.stores.get(sourceId); return store ? store.timeline.get(chunk) : undefined; }

// -> { values, exc } or undefined (not cached). exc is null, or a Map(index in the chunk -> state).
function wwTpDataChunk(sourceId, colId, chunk) {
    const store = wwTpData.stores.get(sourceId);
    const byChunk = store && store.columns.get(colId);
    return byChunk ? byChunk.get(chunk) : undefined;
}

// S7-5 (copy): what a read-only block request needs to know about a store -- where to ask, under which revision, and what the store believes the table to be -- without
// the store itself. The caller makes its own request; nothing here (or there) touches the store's plan, visible set or cache.
function wwTpDataBlockContext(sourceId) {
    const store = wwTpData.stores.get(sourceId);
    if (!store || store.gone) return null;
    return {
        url: wwTpDataUrl(store), workspaceId: store.workspaceId, total: store.total, meta: store.meta,
        sync: store.sync ? { participantIds: store.sync.participantIds.slice(), revision: store.sync.revision, frozen: !!store.sync.frozen } : null,
    };
}

// S7-2 (auto-fit): up to `limit` cached values of one column -- [{ value, state }] spread evenly over the chunks the cache holds. Read-only: nothing is requested, touched
// for eviction or counted as a hit, and a value that has not been loaded is simply not there.
function wwTpDataCachedSample(sourceId, colId, limit) {
    const store = wwTpData.stores.get(sourceId);
    const byChunk = store && store.columns.get(colId);
    if (!byChunk || byChunk.size === 0 || !(limit > 0)) return [];
    const chunks = Array.from(byChunk.values());
    const perChunk = Math.max(1, Math.floor(limit / chunks.length));
    const out = [];
    for (const entry of chunks) {
        const size = entry.values.length;
        const step = Math.max(1, Math.floor(size / perChunk));
        for (let i = 0; i < size && out.length < limit; i += step) out.push({ value: entry.values[i], state: entry.exc ? entry.exc.get(i) : undefined });
        if (out.length >= limit) break;
    }
    return out;
}

function wwTpDataError(sourceId, colId, chunk) {
    const store = wwTpData.stores.get(sourceId);
    return store ? store.errors.get(colId + WW_TP_DATA_KEY_SEP + chunk) || null : null;
}

function wwTpDataHasErrors(sourceId) {
    const store = wwTpData.stores.get(sourceId);
    return !!store && store.errors.size > 0;
}

// D3-S3: a recording with no time scale cannot be shown as a table yet. The server says so with its own code and a plain sentence; asking again cannot
// help, so the grid shows that sentence instead of a retry.
function wwTpDataNotSupported(sourceId) {
    const store = wwTpData.stores.get(sourceId);
    return store && store.notSupported ? store.notSupported : null;
}

function wwTpDataIsLoading(sourceId) {
    const store = wwTpData.stores.get(sourceId);
    return !!store && (store.running.size > 0 || store.plan.length > 0);
}

// Forget the recorded failures of a recording; the next ensure() asks again.
function wwTpDataClearErrors(sourceId) {
    const store = wwTpData.stores.get(sourceId);
    if (store) { store.errors.clear(); store.notSupported = null; store.version += 1; }
}

function wwTpDataStats() {
    return Object.assign({ cells: wwTpData.cells, timelineRows: wwTpData.timelineRows, stores: wwTpData.stores.size, inFlight: wwTpData.jobs.size }, wwTpData.stats);
}

// ---- Planning ----------------------------------------------------------------------------------------------------------------------
// Make sure rows [rowStart, rowEnd) of the recording's `columns` ([{ id, kind, name }]) are cached or on their way. The window being shown
// is pinned against eviction. Pending work from an earlier call is replaced, and in-flight work this window no longer needs is aborted.
function wwTpDataEnsure(sourceId, columns, rowStart, rowEnd, sync) {
    // A synchronised data id never creates a store implicitly: its store is created by the group's own preparation (with the revision it was prepared
    // under). A grid that still asks for a dropped revision gets nothing -- never an independent request for a name that is not a recording.
    if (!sync && sourceId.startsWith("sync:") && !wwTpData.stores.has(sourceId)) return;
    const store = wwTpDataGetStore(sourceId, true, sync);
    if (store.sync && store.sync.frozen) return;     // a synchronised revision whose group failed: nothing is asked again until the group's Retry / recovery
    const lastRow = store.total === null ? rowEnd - 1 : Math.min(rowEnd, store.total) - 1;
    const first = Math.max(0, Math.floor(rowStart / WW_TP_DATA_CHUNK_ROWS));
    const last = Math.max(first, Math.floor(Math.max(rowStart, lastRow) / WW_TP_DATA_CHUNK_ROWS));
    const chunks = [];
    for (let chunk = first; chunk <= last; chunk += 1) chunks.push(chunk);
    const centre = (rowStart + rowEnd) / 2 / WW_TP_DATA_CHUNK_ROWS;
    chunks.sort((a, b) => Math.abs(a + 0.5 - centre) - Math.abs(b + 0.5 - centre));

    store.visible = { chunks: new Set(chunks), columns: new Set(columns.map((column) => column.id)) };
    for (const job of Array.from(store.running)) {
        if (!store.visible.chunks.has(job.chunk) || (job.columns.length > 0 && !job.columns.some((column) => store.visible.columns.has(column.id)))) wwTpDataAbortJob(job);
    }

    const plan = [];
    for (const chunk of chunks) {
        const missing = [];
        for (const column of columns) {
            const key = column.id + WW_TP_DATA_KEY_SEP + chunk;
            if (wwTpDataChunk(sourceId, column.id, chunk)) { wwTpDataTouch(store, column.id, chunk); wwTpData.stats.cacheHits += 1; continue; }
            if (store.flight.has(key) || store.errors.has(key)) continue;
            missing.push(column);
        }
        const needTime = !store.timeline.has(chunk) && !store.flight.has("t" + WW_TP_DATA_KEY_SEP + chunk) && !store.errors.has("t" + WW_TP_DATA_KEY_SEP + chunk);
        if (!missing.length && !needTime) continue;
        if (!missing.length) { plan.push({ store, chunk, columns: [], withTime: true }); continue; }
        for (let i = 0; i < missing.length; i += WW_TP_DATA_COLUMNS_PER_REQUEST) {
            plan.push({ store, chunk, columns: missing.slice(i, i + WW_TP_DATA_COLUMNS_PER_REQUEST), withTime: needTime && i === 0 });
        }
    }
    store.plan = plan;
    wwTpDataPump();
}

function wwTpDataPump() {
    while (wwTpData.jobs.size < WW_TP_DATA_MAX_CONCURRENT) {
        let job = null;
        for (const store of wwTpData.stores.values()) {
            if (store.plan.length) { job = store.plan.shift(); break; }
        }
        if (!job) return;
        wwTpDataSend(job);
    }
}

// ---- Transport -----------------------------------------------------------------------------------------------------------------------
function wwTpDataUrl(store) {
    if (store.sync) return apiBaseUrl() + "/api/v1/workspaces/" + encodeURIComponent(store.workspaceId) + "/table-groups/" + encodeURIComponent(store.sync.groupId) + "/window";
    return apiBaseUrl() + "/api/v1/workspaces/" + encodeURIComponent(store.workspaceId) + "/sources/" + encodeURIComponent(store.sourceId) + "/table-window";
}

// One requested column, as the backend names it: a raw column by kind and name; a calculated one (S8) by its calculated channel id (the name only labels it).
function wwTpDataSignalRef(column) {
    return column.kind === "calculated"
        ? { kind: "calculated", name: column.name, calculated_channel_id: column.calculatedChannelId }
        : { kind: column.kind, name: column.name };
}

// The request body of a job. Independent: S3's body, unchanged. Synchronised: the declared participants, typed columns and the revision
// the store was prepared under (the backend refuses a window of any other revision with 409 table_group_revision_changed).
function wwTpDataBody(store, job) {
    if (!store.sync) {
        return {
            channels: job.columns.map((column) => wwTpDataSignalRef(column)),
            offset: job.chunk * WW_TP_DATA_CHUNK_ROWS,
            limit: WW_TP_DATA_CHUNK_ROWS,
            include_timestamps: job.withTime,
        };
    }
    return {
        participant_ids: store.sync.participantIds,
        columns: job.columns.map((column) => Object.assign({ source_id: column.sourceId }, wwTpDataSignalRef(column))),
        offset: job.chunk * WW_TP_DATA_CHUNK_ROWS,
        limit: WW_TP_DATA_CHUNK_ROWS,
        include_timestamps: job.withTime,
        include_native_indices: false,
        expected_group_revision: store.sync.revision,
    };
}

// The `time` metadata of a synchronised answer, as the S3 formatter reads it. Every field is the backend's (the union's row count and first / last
// key, the largest participant resolution); the one mapping made here is `min_step_ns`: the backend does not scan the union for its smallest step,
// and without it the formatter would cap the fraction at six digits, so two union keys closer than a microsecond could look the same. A group whose
// finest participant resolution is above six digits therefore declares a one-nanosecond step -- the formatter then keeps every exact digit. A
// presentation mapping of a backend fact, not an engineering rule.
function wwTpDataSyncMeta(data) {
    const time = data.time;
    return Object.assign({}, time, {
        min_step_ns: time.min_step_ns || (time.fraction_digits_exact > 6 ? 1 : null),
        group_revision: data.tokens.revision,
    });
}

function wwTpDataJobKeys(job) {
    const keys = job.columns.map((column) => column.id + WW_TP_DATA_KEY_SEP + job.chunk);
    if (job.withTime) keys.push("t" + WW_TP_DATA_KEY_SEP + job.chunk);
    return keys;
}

async function wwTpDataSend(job) {
    const store = job.store;
    job.controller = new AbortController();
    job.aborted = false;
    job.gen = store.gen;
    wwTpData.jobs.add(job);
    store.running.add(job);
    const keys = wwTpDataJobKeys(job);
    for (const key of keys) store.flight.add(key);
    wwTpData.stats.requests += 1;
    let data = null;
    let failure = null;
    let failureInfo = null;     // synchronised stores: what the group controller needs to classify the failure (never a per-chunk error)
    try {
        const response = await fetch(wwTpDataUrl(store), {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify(wwTpDataBody(store, job)),
            signal: job.controller.signal,
        });
        const text = await response.text();
        wwTpData.stats.bytes += text.length;
        if (!response.ok) {
            let message = "The data could not be loaded (" + response.status + ").";
            let detail = null;
            try { detail = JSON.parse(text).detail; if (detail && detail.message) message = detail.message; } catch (error) { /* keep the status text */ }
            failure = message;
            failureInfo = { status: response.status, code: detail && detail.code ? detail.code : null, message, detail, retryAfter: Number(response.headers.get("Retry-After")) || null, network: false };
        } else {
            data = JSON.parse(text);
        }
    } catch (error) {
        if (!job.aborted) {
            failure = "The data could not be loaded: " + (error && error.message ? error.message : "network error");
            failureInfo = { status: 0, code: null, message: failure, detail: null, retryAfter: null, network: true };
        }
    }

    wwTpData.jobs.delete(job);
    store.running.delete(job);
    const live = !store.gone && wwTpData.stores.get(store.sourceId) === store && store.workspaceId === currentWorkspaceId() && job.gen === store.gen;
    if (live) for (const key of keys) store.flight.delete(key);
    if (job.aborted || !live) {
        if (!job.aborted) wwTpData.stats.stale += 1;     // a response for a store that was dropped or replaced while it was in flight
        wwTpDataPump();
        // An aborted request that settles for a store that is still live is the end of "loading" work the grid may have counted when it last rendered (it renders before it
        // aborts a window it has left). Nothing else announces it, so without this the table stays at "loading" with nothing in flight. A plain announcement: no data,
        // revision or cache changed, the stale / replaced / gone cases above still announce nothing.
        if (job.aborted && live) wwTpDataNotify({ type: "idle", sourceId: store.sourceId });
        return;
    }
    if (failure !== null && store.sync) {
        // A synchronised failure belongs to the GROUP, not to a chunk: the controller (table-sync.js) classifies it by code -- a revision change is
        // recovered once, a refusal falls back to the independent tables, a resource limit / busy / network failure becomes the group's status. The
        // store stops asking until the controller says otherwise, so a failing group cannot loop.
        wwTpData.stats.failed += 1;
        store.sync.frozen = true;
        store.plan = [];
        if (typeof wwTpSyncOnDataFailure === "function") wwTpSyncOnDataFailure(store, failureInfo);
        wwTpDataPump();
        return;
    }
    if (failure !== null) {
        wwTpData.stats.failed += 1;
        if (failureInfo && failureInfo.code === "index_axis_not_supported_yet") store.notSupported = failureInfo.message;
        for (const key of keys) store.errors.set(key, failure);
        store.version += 1;
        wwTpDataNotify({ type: "error", sourceId: store.sourceId, message: failure });
        wwTpDataPump();
        return;
    }
    wwTpData.stats.completed += 1;
    wwTpDataApply(store, job, data);
    wwTpDataPump();
}

function wwTpDataApply(store, job, data) {
    if (store.sync) {
        // The answer must be of the revision this store was prepared under (the backend already refuses a mismatch with 409; this is the
        // second check, at the point of mutation). Anything else is dropped, never merged into the store.
        if (!data.tokens || data.tokens.revision !== store.sync.revision || data.total_row_count === undefined) { wwTpData.stats.stale += 1; return; }
    }
    const time = store.sync ? wwTpDataSyncMeta(data) : data.time;
    if (!store.sync && store.meta && (time.time_reference_revision !== store.meta.time_reference_revision || time.kind !== store.meta.kind
        || time.origin_epoch_s !== store.meta.origin_epoch_s || time.origin_frac_ns !== store.meta.origin_frac_ns)) {
        wwTpDataPurgeStore(store, "timing");              // the timestamp authority changed under the cache; refetch from the start
        return;
    }
    if (store.total !== null && data.total_row_count !== store.total) {
        wwTpDataPurgeStore(store, "rows");
        return;
    }
    if (!store.meta) store.meta = time;
    store.total = data.total_row_count;
    if (Array.isArray(data.elapsed_ns)) {
        store.timeline.set(job.chunk, data.elapsed_ns);
        const key = wwTpDataTimelineKey(store.sourceId, job.chunk);
        const previous = wwTpData.timelines.get(key);
        if (previous) { wwTpData.timelineRows -= previous.rows; wwTpData.timelines.delete(key); }
        wwTpData.timelines.set(key, { store, chunk: job.chunk, rows: data.elapsed_ns.length });
        wwTpData.timelineRows += data.elapsed_ns.length;
    }
    let calculatedChanged = false;
    for (const column of data.columns) {
        const colId = store.sync ? wwTpDataSyncColumnId(column.source_id, column.kind, column.name, column.calculated_channel_id)
            : wwTpDataColumnId(column.kind, column.name, column.calculated_channel_id);
        let byChunk = store.columns.get(colId);
        if (!byChunk) { byChunk = new Map(); store.columns.set(colId, byChunk); }
        if (column.kind === "calculated") {
            // S8: the column's state and RESULT REVISION are the backend's. A chunk of another revision, or of a result that is no longer usable, is never kept beside
            // this one: the column's other chunks are dropped, so values of two results (or of a stale one) are never shown together.
            const known = store.calc.get(colId);
            const state = { availability: column.availability, reason: column.reason, message: column.message, qualifier: column.qualifier || null, revision: column.result_revision || null };
            if (!known || known.availability !== state.availability || known.revision !== state.revision || known.reason !== state.reason || known.qualifier !== state.qualifier) {
                if (known && (known.revision !== state.revision || state.availability !== "available" || known.availability !== state.availability)) wwTpDataPurgeColumn(store, colId, job.chunk);
                store.calc.set(colId, state);
                calculatedChanged = true;
            }
        }
        const key = wwTpDataEntryKey(store.sourceId, colId, job.chunk);
        const previous = wwTpData.entries.get(key);
        if (previous) { wwTpData.entries.delete(key); wwTpData.cells -= previous.cells; }
        if (column.kind === "calculated" && column.availability !== "available") {
            // no values exist for this chunk: remember WHY, so the cells say it (never a number, never zero)
            byChunk.set(job.chunk, { values: [], exc: null, unavailable: column.availability, reason: column.reason, message: column.message });
            wwTpData.entries.set(key, { store, colId, chunk: job.chunk, cells: 0 });
            continue;
        }
        byChunk.set(job.chunk, { values: column.values, exc: column.exceptions.length ? new Map(column.exceptions) : null });
        wwTpData.entries.set(key, { store, colId, chunk: job.chunk, cells: column.values.length });
        wwTpData.cells += column.values.length;
    }
    wwTpDataEvict();
    if (calculatedChanged) wwTpDataNotify({ type: "calculated", sourceId: store.sourceId });
    store.version += 1;
    wwTpDataNotify({ type: "data", sourceId: store.sourceId });
}

// ---- Workspace lifecycle (the shared signal catalogue; no polling) --------------------------------------------------------------------
// removed  a recording went away: its cache goes   reset  the workspace was reset: everything goes
// updated  a recording's timing changed (a time-reference assignment): its cache is refetched, since every timestamp may have moved
// presentation (a rename) changes no stored value, so the cache is kept.
function wwTpDataSourceIdOfKey(key) {
    const match = /^raw:(?:analog|digital):(.*?)::/.exec(key);
    return match ? match[1] : null;
}

(function wwTpDataInit() {
    if (typeof wwSignalCatalogueSubscribe !== "function") return;
    wwSignalCatalogueSubscribe((event) => {
        if (event.type === "reset") { wwTpDataReset(); return; }
        if (event.type !== "removed" && event.type !== "updated") return;
        const sources = new Set();
        for (const key of event.keys || []) {
            const sourceId = wwTpDataSourceIdOfKey(key);
            if (sourceId) sources.add(sourceId);
            if (key.startsWith("calculated:")) wwTpDataDropCalculated(key.slice("calculated:".length));      // S8: a replaced or removed result is never shown again
        }
        // S8: a calculated channel whose INPUT recording's timing changed (or whose input recording was removed) is read again: its result may no longer be usable. The
        // catalogue's own definition of a calculated channel names every recording its timing depends on (the backend's `timing_source_ids`).
        if (sources.size > 0) {
            for (const signal of wwSignalCatalogueList((candidate) => candidate.origin === "calculated")) {
                const definition = signal.definition || {};
                if ((definition.timing_source_ids || [definition.reference_source_id]).some((id) => sources.has(id))) wwTpDataDropCalculated(signal.calculatedChannelId);
            }
        }
        for (const sourceId of sources) {
            if (event.type === "removed") wwTpDataRemoveSource(sourceId);
            else wwTpDataInvalidateSource(sourceId, "updated");
        }
    });
})();

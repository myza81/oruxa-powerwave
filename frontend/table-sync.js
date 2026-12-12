// Synchronised tables (Table Page Redesign, Slice S5b): the global Synchronise mode, the authoritative groups a Table can synchronise, and the
// preparation / coordination of each group against the S5a-1 backend (POST .../table-groups/{group}/eligibility | window | range | nearest).
//
// A classic script loaded by index.html after table-time.js and before table-workspace.js, which draws what this file decides and tells it the
// presentation (wwTpSyncPresentation). It owns NO engineering rule: the backend alone decides Time Group membership, eligibility, the exact canonical
// union, the native correspondence and every value state. This file never matches timestamps, interpolates, fills or derives a group; it declares
// which recordings participate (the recordings that have an active raw channel in the Table), asks, and shows the answer.
//
// What is kept here (page-local; nothing persisted; nothing shared with the Waveform's selection)
//   * the global mode (Synchronise OFF / ON) and its generation;
//   * one CONTROLLER per candidate group (an authoritative group with two or more participating recordings): the participant set it was asked to
//     show, its status (scheduled, preparing, ready, refused, resource, busy, network, failed), the prepared revision it displays and the operation
//     generation that guards every answer.
//
// Request coordination (owner decision D8)
//   * Synchronise OFF sends NOTHING to the synchronised endpoints; the independent S3 / S4 tables are untouched.
//   * Synchronise ON prepares each candidate group: `eligibility` (full preparation, which builds or reuses the union index and returns the refusals),
//     then the first window of the prepared revision. Rapid participant changes are COALESCED (WW_TP_SYNC_COALESCE_MS, provisional, internal);
//     the explicit Synchronise starts at once. One preparation runs at a time (the backend has one build slot by default), the others queue and only the
//     LATEST desired configuration of a group is ever prepared. A channel-only change keeps the prepared revision: the tokens do not depend on channels.
//   * Every answer is checked at the point of mutation against (workspace, mode generation, group generation, operation, revision); a successful and a
//     failed answer alike. An obsolete answer is discarded and can neither resurrect a removed table nor overwrite a newer one.
//   * A `409 table_group_revision_changed` is recovered ONCE per desired configuration (prepare again, retry), never in a loop. A deterministic engineering
//     refusal is never retried; a resource limit, a busy backend and a network failure are shown with a manual Retry (Retry-After honoured).
//
// The provisional constants below are internal tuning values selected for S5b, not owner requirements and not user settings.

const WW_TP_SYNC_COALESCE_MS = 120;
const WW_TP_SYNC_MAX_PREPARATIONS = 1;
const WW_TP_SYNC_FIRST_ROWS = 500;           // the initial window of a prepared revision (one data chunk)

const wwTpSync = {
    mode: false,
    modeGen: 0,                    // incremented by every Synchronise / Unsynchronise / reset: an answer of an older mode generation is discarded
    workspaceId: null,
    controllers: new Map(),        // group id -> controller
    queue: [],                     // controllers waiting for a preparation slot (each at most once)
    running: 0,
    dataSeq: 0,                    // data ids of prepared revisions ("sync:<group>#<n>"), never reused
    lineageSeq: 0,
    observed: new Map(),           // recording id -> the authoritative group it belonged to at the LAST OBSERVED transition (every group refresh, whatever the mode or page)
    timing: new Map(),             // recording id -> its authoritative timing identity at the last observation (a material timing correction is a CHANGE of it)
    retained: new Map(),           // lineage -> { lineage, groupId, members, snapshot }: a synchronised table's interaction state while no revision shows it (D6)
    listeners: new Set(),
    stats: { eligibility: 0, assessments: 0, preparations: 0, discarded: 0, recoveries: 0, refusals: 0 },
};

function wwTpSyncSubscribe(listener) {
    wwTpSync.listeners.add(listener);
    return () => { wwTpSync.listeners.delete(listener); };
}

function wwTpSyncNotify() {
    for (const listener of Array.from(wwTpSync.listeners)) {
        try {
            listener();
        } catch (error) {
            console.error("Table synchronisation listener failed", error);
        }
    }
}

// ---- The authoritative groups (the backend's; the Waveform's cache of them) ----------------------------------------------------------------
// ww.timeGroupBySourceId / ww.timeGroups are refreshed by wwFetchSynchronizationStateForWorkspace() (after an upload and a removal), which tells this
// file through wwTpSyncOnGroupsRefreshed(). The list only DETECTS candidates (enablement); the eligibility answer is the authority.
function wwTpSyncGroupOf(sourceId) {
    return typeof ww === "undefined" ? null : ww.timeGroupBySourceId.get(sourceId) || null;
}

function wwTpSyncMembersOf(groupId) {
    const group = typeof ww === "undefined" ? null : ww.timeGroups.get(groupId);
    return group && Array.isArray(group.sourceIds) ? group.sourceIds.slice() : [];
}

// The S5 lineage of a group's controller (S7: the key of a synchronised table's column order and Timestamp width), or null when it has none.
function wwTpSyncLineageOf(groupId) {
    const ctl = wwTpSync.controllers.get(groupId);
    return ctl && ctl.lineage ? ctl.lineage : null;
}

// { groupId -> [participant] }: a participant is a recording with at least one active retrievable channel in the Table -- raw or, since S8, calculated (a
// calculated column belongs to its reference recording; S8-O4) -- in sidebar order. channels: [{ kind, name, key, calculatedChannelId }] in activation order.
// A calculated channel's inputs never make their recordings participants, and S5's refusals apply to the participant whatever its columns are.
function wwTpSyncParticipantsByGroup() {
    const order = typeof wwTpWsRecordingOrder === "function" ? wwTpWsRecordingOrder() : new Map();
    const byGroup = new Map();
    for (const table of wwTpSelTables()) {
        const channels = [];
        for (const key of table.keys) {
            const info = wwTpSelColumnInfo(key);
            if (info && info.origin === "raw") channels.push({ kind: info.signalType, name: info.channelName, key, sequence: info.sequence });
            else if (info && info.origin === "calculated") channels.push({ kind: "calculated", name: info.displayName, key, sequence: info.sequence, calculatedChannelId: info.calculatedChannelId });
        }
        if (channels.length === 0) continue;
        const groupId = wwTpSyncGroupOf(table.id);
        if (!groupId) continue;
        if (!byGroup.has(groupId)) byGroup.set(groupId, []);
        byGroup.get(groupId).push({ sourceId: table.id, channels, position: order.has(table.id) ? order.get(table.id).position : Infinity });
    }
    for (const list of byGroup.values()) list.sort((a, b) => (a.position === b.position ? (a.sourceId < b.sourceId ? -1 : 1) : a.position - b.position));
    return byGroup;
}

// Candidate groups: two or more participating recordings. A candidate is NOT a guarantee of engineering eligibility (that is the backend's answer).
function wwTpSyncCandidates() {
    const out = [];
    for (const [groupId, participants] of wwTpSyncParticipantsByGroup()) if (participants.length >= 2) out.push({ groupId, participants });
    return out;
}

// ---- The button -----------------------------------------------------------------------------------------------------------------------------
function wwTpSyncUpdateButton() {
    const button = document.getElementById("wwTpSynchroniseBtn");
    if (!button) return;
    const on = wwTpSync.mode;
    const candidates = on ? [] : wwTpSyncCandidates();
    const label = on ? "Unsynchronise" : "Synchronise";
    if (button.textContent !== label) button.textContent = label;
    button.disabled = !on && candidates.length === 0;
    button.setAttribute("aria-pressed", on ? "true" : "false");
    button.setAttribute("data-sync-mode", on ? "on" : "off");
    button.title = on
        ? "Show every recording as its own table again"
        : candidates.length > 0
            ? "Align the recordings of a Time Group in one table by their exact recorded timestamps"
            : "Needs two or more recordings of one Time Group with active channels";
}

function wwTpSyncOnButtonClick() {
    const button = document.getElementById("wwTpSynchroniseBtn");
    if (!button || button.disabled) return;
    wwTpSyncSetMode(!wwTpSync.mode);
}

// ---- Mode ----------------------------------------------------------------------------------------------------------------------------------
function wwTpSyncSetMode(on) {
    on = !!on;
    if (on === wwTpSync.mode) return;
    wwTpSync.mode = on;
    wwTpSync.modeGen += 1;                         // every outstanding synchronised request of the old mode is now obsolete
    if (on) {
        wwTpSync.workspaceId = currentWorkspaceId();
        wwTpSyncReconcile({ immediate: true });    // an explicit Synchronise starts preparing at once (no coalescing delay)
    } else {
        for (const ctl of wwTpSync.controllers.values()) wwTpSyncCaptureState(ctl);   // Synchronise again restores what the tables had (D6)
        wwTpSyncTearDownAll("unsynchronise");
    }
    wwTpSyncUpdateButton();
    wwTpSyncNotify();
}

// A new workspace, a workspace reset: the mode starts OFF, everything synchronised is forgotten.
function wwTpSyncReset(reason) {
    const had = wwTpSync.mode || wwTpSync.controllers.size > 0;
    wwTpSync.mode = false;
    wwTpSync.modeGen += 1;
    wwTpSync.workspaceId = null;
    wwTpSyncTearDownAll(reason || "reset");
    wwTpSync.retained.clear();                                        // a reset clears the synchronised state with everything else
    wwTpSync.observed = new Map();
    wwTpSync.timing = new Map();
    wwTpSyncUpdateButton();
    if (had) wwTpSyncNotify();
}

// ---- Controllers ---------------------------------------------------------------------------------------------------------------------------
function wwTpSyncNewController(groupId, lineage) {
    return {
        groupId, lineage,
        members: [],               // the authoritative membership (inactive members included) this controller last saw
        gen: 0,                    // incremented by every change of the desired configuration (participants / membership)
        sig: "",                   // the desired configuration's signature
        participants: [],          // [{ sourceId, channels }] desired
        status: "idle",            // idle | scheduled | preparing | ready | refused | resource | busy | network | failed | independent
        ready: null,               // { dataId, tokens, group, participantIds, sig, revision } -- the prepared revision on display
        message: "", refusals: [], retryAt: 0, recoveredGen: -1,
        updating: false,           // a previous ready revision stays displayed (labelled) while the next one is prepared -- only for a participant ADDITION (D7)
        readyMembers: [],          // the authoritative membership the displayed revision was prepared under
        lineageGroup: groupId,     // the authoritative group this controller's LINEAGE currently follows (it moves with a coherent evolution while groupId, the key, does not)
        noRetain: false,           // the lineage broke (a merge, a split, a redistribution): its interaction state is not carried to the next revision
        timer: null, op: null, queued: false,
    };
}

// ---- Retained interaction state and group lineage (D6, B-C1 / B-C2) -----------------------------------------------------------------------------
// A synchronised table's filter, drafts and scroll anchor outlive the prepared revision that showed them, keyed by LINEAGE -- a workspace-local identity that is
// neither the backend group id (the origin recording's id, which moves when an earlier recording joins or the origin is removed) nor the presentation id
// `sync:<groupId>`. Whether a lineage CONTINUES is decided from the authoritative Time Group relationships before and after every OBSERVED transition (every
// refresh of the group list, whatever the mode and whichever page is showing), over ALL groups -- active and inactive members, singletons, groups with no table --
// never from when a recording was uploaded:
//   one predecessor with one successor    the lineage continues (and follows the successor's group id)
//   many predecessors into one successor  a MERGE: the lineage is retired
//   one predecessor into several          a SPLIT: retired (each resulting group starts a new lineage)
//   no surviving member                   retired
// A lineage is never resurrected because a later group has the same id or the same recordings: only an unbroken chain of observed transitions continues it. When a
// transition cannot be classified (a recording the previous observation did not know), the state is dropped conservatively. This decides state continuity ONLY; it
// never decides engineering group membership (the backend does).
function wwTpSyncObserveGroups() {
    if (typeof ww === "undefined") return;
    const current = new Map(ww.timeGroupBySourceId);
    const previous = wwTpSync.observed;
    let changed = current.size !== previous.size;
    if (!changed) for (const [id, group] of current) if (previous.get(id) !== group) { changed = true; break; }
    if (!changed) return;
    if (previous.size > 0) {
        const classify = (group) => {                       // -> the successor group when the lineage that followed `group` continues, else null
            const before = [];
            for (const [id, g] of previous) if (g === group) before.push(id);
            const survivors = before.filter((id) => current.has(id));
            if (survivors.length === 0) return null;
            const successors = new Set(survivors.map((id) => current.get(id)));
            if (successors.size !== 1) return null;                                  // one-to-many (a split) -- or none
            const successor = survivors.length ? current.get(survivors[0]) : null;
            for (const [id, g] of current) if (g === successor && previous.has(id) && previous.get(id) !== group) return null;   // many-to-one (a merge)
            return successor;
        };
        for (const ctl of wwTpSync.controllers.values()) {
            const successor = classify(ctl.lineageGroup);
            if (successor !== null) { ctl.lineageGroup = successor; continue; }
            wwTpSync.retained.delete(ctl.lineage);
            ctl.lineage = "L" + (++wwTpSync.lineageSeq);                             // a new lineage: the state of the old one is not carried to it
            ctl.noRetain = true;
            const anyParticipant = ctl.participants.length ? ctl.participants[0].sourceId : null;
            ctl.lineageGroup = (anyParticipant && current.get(anyParticipant)) || ctl.groupId;
        }
        for (const [lineage, entry] of Array.from(wwTpSync.retained)) {
            const successor = classify(entry.groupId);
            if (successor !== null) entry.groupId = successor;
            else wwTpSync.retained.delete(lineage);
        }
    } else {
        for (const [lineage] of Array.from(wwTpSync.retained)) wwTpSync.retained.delete(lineage);    // never observed: nothing can be classified
    }
    wwTpSync.observed = current;
}

// B-C3: a MATERIAL timing-authority correction is detected from the authoritative source summaries (the backend's own `time_reference_revision`, effective start instant,
// time basis and timing reference), never assumed from an `updated` catalogue event (the application publishes one for every remaining recording after a removal). A
// recording whose timing identity CHANGED breaks the lineage of every group it belongs to: the affected prepared revision is dropped at once and, after the group is
// prepared again, its interaction state starts from complete native coverage. A display-timezone change, a participant change or a changed revision token alone
// changes none of these fields, so none of them resets anything. Other groups are untouched.
function wwTpSyncTimingIdentity(source) {
    return [source.time_reference_revision, source.start_time_utc, source.effective_timing_reference || source.timing_reference, source.time_basis, source.time_of_day_reference_seconds]
        .map((value) => String(value)).join("|");
}

function wwTpSyncObserveTiming() {
    const sources = typeof wwTsbGetSources === "function" ? wwTsbGetSources() : [];
    const next = new Map();
    const changed = new Set();
    for (const source of sources) {
        if (!source || !source.source_id) continue;
        const identity = wwTpSyncTimingIdentity(source);
        next.set(source.source_id, identity);
        const before = wwTpSync.timing.get(source.source_id);
        if (before !== undefined && before !== identity) changed.add(source.source_id);
    }
    wwTpSync.timing = next;
    if (changed.size === 0) return;
    for (const ctl of wwTpSync.controllers.values()) {
        const ids = ctl.members.concat(ctl.participants.map((p) => p.sourceId));
        if (!ids.some((id) => changed.has(id))) continue;
        wwTpSyncCancelOperation(ctl);
        wwTpSync.retained.delete(ctl.lineage);
        ctl.lineage = "L" + (++wwTpSync.lineageSeq);                                 // the state written in the old interpretation is not carried over
        ctl.noRetain = true;
        wwTpSyncInvalidateReady(ctl);                                                 // the obsolete prepared data goes at once (no capture: noRetain)
        ctl.sig = "";
        ctl.status = "idle";
    }
    for (const [lineage, entry] of Array.from(wwTpSync.retained)) if (entry.members.some((id) => changed.has(id))) wwTpSync.retained.delete(lineage);
}

// A new controller continues a retained lineage only when that lineage currently follows exactly this group (the observation moved it there).
function wwTpSyncAdoptLineage(groupId) {
    const live = new Set(Array.from(wwTpSync.controllers.values(), (ctl) => ctl.lineage));
    for (const entry of wwTpSync.retained.values()) if (!live.has(entry.lineage) && entry.groupId === groupId) return entry.lineage;
    return "L" + (++wwTpSync.lineageSeq);
}

// Keep the live synchronised table's state before its prepared revision goes away (a participant change, Unsynchronise, a group evolution).
function wwTpSyncCaptureState(ctl) {
    if (!ctl.ready || !ctl.lineage || ctl.noRetain) return;
    const snapshot = wwTpTimeCaptureForRetention("sync:" + ctl.groupId);
    if (snapshot) wwTpSync.retained.set(ctl.lineage, { lineage: ctl.lineage, groupId: ctl.lineageGroup, members: ctl.members.slice(), snapshot });
}

// A retained state whose recordings are all gone can never be continued: forget it.
function wwTpSyncPruneRetained() {
    if (typeof ww === "undefined" || wwTpSync.retained.size === 0) return;
    for (const [lineage, entry] of Array.from(wwTpSync.retained)) {
        if (!entry.members.some((id) => ww.timeGroupBySourceId.has(id))) wwTpSync.retained.delete(lineage);
    }
}

function wwTpSyncSignature(groupId, participants) {
    return participants.map((p) => p.sourceId).join("\u0001") + "\u0002" + wwTpSyncMembersOf(groupId).slice().sort().join("\u0001");
}

// Compare what the Table selection asks for with what each controller shows or is preparing. Cheap and idempotent: called after every selection,
// source-list, group-list and catalogue event, and when the mode turns ON.
function wwTpSyncReconcile(options) {
    wwTpSyncObserveTiming();
    wwTpSyncObserveGroups();                                          // every transition is classified when it is seen -- also while OFF and while Table is hidden
    if (!wwTpSync.mode) { wwTpSyncUpdateButton(); return; }
    if (wwTpSync.workspaceId !== currentWorkspaceId()) { wwTpSyncReset("workspace"); return; }
    const immediate = !!(options && options.immediate);
    const wanted = new Map();
    for (const candidate of wwTpSyncCandidates()) wanted.set(candidate.groupId, candidate.participants);

    wwTpSyncPruneRetained();
    for (const [groupId, ctl] of Array.from(wwTpSync.controllers)) {
        if (wanted.has(groupId)) continue;
        wwTpSyncCaptureState(ctl);
        wwTpSyncDropController(ctl, "no longer a candidate");        // fewer than two participants, or the group is gone: its constituents are independent again
        wwTpSync.controllers.delete(groupId);
    }
    for (const [groupId, participants] of wanted) {
        let ctl = wwTpSync.controllers.get(groupId);
        if (!ctl) {
            ctl = wwTpSyncNewController(groupId, wwTpSyncAdoptLineage(groupId));
            wwTpSync.controllers.set(groupId, ctl);
        }
        ctl.members = wwTpSyncMembersOf(groupId);
        const sig = wwTpSyncSignature(groupId, participants);
        ctl.participants = participants.map((p) => ({ sourceId: p.sourceId, channels: p.channels.map((c) => ({ kind: c.kind, name: c.name, calculatedChannelId: c.calculatedChannelId || null })) }));
        if (sig === ctl.sig && ctl.status !== "idle") continue;      // channel-only change, or nothing: the prepared revision stands (tokens do not depend on channels)
        ctl.sig = sig;
        ctl.gen += 1;                                                // the older configuration's answers are obsolete from here on
        if (ctl.ready && ctl.ready.sig === sig) {                    // the user went back to exactly what is displayed: nothing to prepare, nothing to discard
            wwTpSyncCancelOperation(ctl);
            if (ctl.updating) { ctl.updating = false; wwTpDataSyncUnfreeze(ctl.ready.dataId); }
            wwTpSync.retained.delete(ctl.lineage);
            ctl.status = "ready";
            ctl.message = "";
            ctl.refusals = [];
            continue;
        }
        const keep = wwTpSyncCanKeepPrevious(ctl, participants, wwTpSyncMembersOf(groupId));
        wwTpSyncCancelOperation(ctl);
        wwTpSyncCaptureState(ctl);                                   // the table's filter, drafts and anchor are kept (canonical times) for the next revision
        if (keep) {
            ctl.updating = true;                                     // a participant was ADDED: the previous union is still engineering-valid, shown labelled as the previous result
            wwTpDataSyncFreeze(ctl.ready.dataId);                    // it asks for nothing more (its backend index is about to be superseded) and its time controls are disabled
        } else {
            wwTpSyncInvalidateReady(ctl);                            // anything else: the previous union no longer represents the selection -- independent tables again
        }
        ctl.status = "scheduled";
        ctl.message = "";
        ctl.refusals = [];
        wwTpSyncSchedule(ctl, immediate ? 0 : WW_TP_SYNC_COALESCE_MS);
    }
    wwTpSyncUpdateButton();
    wwTpSyncNotify();
}

// D7: the previous result may stay only when it is still engineering-valid and clearly not the current selection: the new participant set is a strict superset
// of the displayed one and no member of the group went away. A removal, a source deletion, a merge or split, a timing change, a reset: immediate invalidation.
function wwTpSyncCanKeepPrevious(ctl, participants, members) {
    if (!ctl.ready) return false;
    const now = new Set(participants.map((p) => p.sourceId));
    const before = ctl.ready.participantIds;
    if (before.some((id) => !now.has(id)) || now.size <= before.length) return false;
    const current = new Set(members);
    return ctl.readyMembers.every((id) => current.has(id));
}

function wwTpSyncCancelOperation(ctl) {
    if (ctl.timer) { clearTimeout(ctl.timer); ctl.timer = null; }
    const op = ctl.op;
    ctl.op = null;
    if (op && op.controller) { try { op.controller.abort(); } catch (error) { /* already finished */ } }
    if (op && op.dataId) wwTpDataDropById(op.dataId, "obsolete");
    if (op && op.cancel) op.cancel();
    const at = wwTpSync.queue.findIndex((entry) => entry === ctl);
    if (at >= 0) wwTpSync.queue.splice(at, 1);
    ctl.queued = false;
}

function wwTpSyncInvalidateReady(ctl) {
    ctl.updating = false;
    if (!ctl.ready) return;
    wwTpSyncCaptureState(ctl);          // whatever takes the table away (a conflict, a refusal, a failure) keeps its filter and anchor for the next revision; a timing change deletes it afterwards
    const dataId = ctl.ready.dataId;
    ctl.ready = null;
    wwTpDataDropById(dataId, "dropped");
}

function wwTpSyncDropController(ctl, reason) {
    wwTpSyncCancelOperation(ctl);
    ctl.gen += 1;
    wwTpSyncInvalidateReady(ctl);
    ctl.status = "idle";
}

function wwTpSyncTearDownAll(reason) {
    for (const ctl of wwTpSync.controllers.values()) wwTpSyncDropController(ctl, reason);
    wwTpSync.controllers.clear();
    wwTpSync.queue.length = 0;
}

// ---- Scheduling (bounded) ----------------------------------------------------------------------------------------------------------------
function wwTpSyncSchedule(ctl, delay) {
    if (ctl.timer) clearTimeout(ctl.timer);
    const gen = ctl.gen;
    const modeGen = wwTpSync.modeGen;
    const enqueue = () => {
        ctl.timer = null;
        if (ctl.gen !== gen || modeGen !== wwTpSync.modeGen || !wwTpSync.mode) return;
        if (!ctl.queued) { ctl.queued = true; wwTpSync.queue.push(ctl); }
        wwTpSyncPump();
    };
    if (delay > 0) ctl.timer = setTimeout(enqueue, delay);
    else enqueue();
}

// B-C5: while Table is hidden nothing is prepared -- no eligibility, no window -- though the desired configuration is kept and every authoritative change is still
// observed. Entering the page reconciles the workspace and prepares what is pending.
function wwTpSyncPageVisible() {
    const page = document.getElementById("pageTable");
    return !!page && !page.hidden;
}

function wwTpSyncOnPageEntered() {
    wwTpSyncReconcile();
    wwTpSyncPump();
}

function wwTpSyncPump() {
    if (!wwTpSyncPageVisible()) return;
    while (wwTpSync.running < WW_TP_SYNC_MAX_PREPARATIONS && wwTpSync.queue.length > 0) {
        const ctl = wwTpSync.queue.shift();
        ctl.queued = false;
        if (!wwTpSync.mode || wwTpSync.controllers.get(ctl.groupId) !== ctl || ctl.status !== "scheduled") continue;
        wwTpSync.running += 1;
        wwTpSyncPrepare(ctl).catch((error) => {
            console.error("Table synchronisation failed", error);
        }).finally(() => {
            wwTpSync.running -= 1;
            wwTpSyncPump();
        });
    }
}

// ---- Transport ------------------------------------------------------------------------------------------------------------------------------
function wwTpSyncUrl(workspaceId, groupId, endpoint) {
    return apiBaseUrl() + "/api/v1/workspaces/" + encodeURIComponent(workspaceId) + "/table-groups/" + encodeURIComponent(groupId) + "/" + endpoint;
}

// -> { ok: true, data } | { ok: false, status, code, message, detail, retryAfter, network } | { aborted: true }
async function wwTpSyncPost(op, groupId, endpoint, body) {
    const controller = new AbortController();
    op.controller = controller;
    try {
        const response = await fetch(wwTpSyncUrl(op.workspaceId, groupId, endpoint), {
            method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body), signal: controller.signal,
        });
        const text = await response.text();
        if (controller.signal.aborted) return { aborted: true };
        if (!response.ok) {
            let detail = null;
            try { detail = JSON.parse(text).detail; } catch (error) { /* keep the status */ }
            return {
                ok: false, status: response.status, code: detail && detail.code ? detail.code : null, detail,
                message: detail && detail.message ? detail.message : "The request failed (" + response.status + ").",
                retryAfter: Number(response.headers.get("Retry-After")) || null, network: false,
            };
        }
        return { ok: true, data: JSON.parse(text) };
    } catch (error) {
        if (controller.signal.aborted) return { aborted: true };
        return { ok: false, status: 0, code: null, detail: null, message: "The server could not be reached.", retryAfter: null, network: true };
    } finally {
        if (op.controller === controller) op.controller = null;
    }
}

// ---- Preparation ---------------------------------------------------------------------------------------------------------------------------
function wwTpSyncColumnsOf(participants) {
    const columns = [];
    for (const participant of participants) {
        for (const channel of participant.channels) {
            columns.push({ id: wwTpDataSyncColumnId(participant.sourceId, channel.kind, channel.name, channel.calculatedChannelId), kind: channel.kind, name: channel.name, sourceId: participant.sourceId,
                calculatedChannelId: channel.calculatedChannelId || null });
        }
    }
    return columns;
}

// The operation guard: true only while this very operation is the group's current one, in the mode generation and workspace it began in.
function wwTpSyncCurrent(ctl, op) {
    return ctl.op === op && wwTpSync.mode && op.modeGen === wwTpSync.modeGen && op.workspaceId === currentWorkspaceId() && op.gen === ctl.gen
        && wwTpSync.controllers.get(ctl.groupId) === ctl;
}

async function wwTpSyncPrepare(ctl) {
    const op = { gen: ctl.gen, modeGen: wwTpSync.modeGen, workspaceId: currentWorkspaceId(), controller: null, dataId: null, cancel: null, sig: ctl.sig };
    ctl.op = op;
    ctl.status = "preparing";
    wwTpSync.stats.preparations += 1;
    wwTpSyncNotify();
    const participants = ctl.participants.map((p) => ({ sourceId: p.sourceId, channels: p.channels.slice() }));

    wwTpSync.stats.eligibility += 1;
    const result = await wwTpSyncPost(op, ctl.groupId, "eligibility", {
        participants: participants.map((p) => ({ source_id: p.sourceId, channels: p.channels.map((c) => (c.kind === "calculated"
            ? { kind: "calculated", name: c.name, calculated_channel_id: c.calculatedChannelId } : { kind: c.kind, name: c.name })) })),
    });
    if (result.aborted || !wwTpSyncCurrent(ctl, op)) { wwTpSync.stats.discarded += 1; return; }
    if (!result.ok) { wwTpSyncFail(ctl, op, result); return; }

    const out = result.data;
    if (out.status === "refused") {
        wwTpSync.stats.refusals += 1;
        ctl.status = "refused";
        ctl.refusals = out.refusals || [];
        ctl.message = "";
        ctl.op = null;
        wwTpSyncInvalidateReady(ctl);                 // a previous result, if one was shown, is gone: the refused group is independent tables
        wwTpSyncNotify();
        return;
    }
    if (out.status !== "eligible") {                 // a single participant, an elapsed-only group: nothing to synchronise, no warning (D4)
        ctl.status = "independent";
        ctl.op = null;
        wwTpSyncInvalidateReady(ctl);
        wwTpSyncNotify();
        return;
    }

    // Eligible. A retained filter (canonical times) is resolved again against THIS revision, then the retained anchor inside it, then the rows around the
    // anchor are fetched -- all before the table is replaced, so the user never sees the complete union flash where a filter was in force (D6, D7).
    const syncInfo = { groupId: ctl.groupId, participantIds: participants.map((p) => p.sourceId), revision: out.tokens.revision };
    const resolved = await wwTpSyncResolveRestore(ctl, op, out, syncInfo);
    if (resolved.aborted || !wwTpSyncCurrent(ctl, op)) { wwTpSync.stats.discarded += 1; return; }
    if (!resolved.ok) { wwTpSyncFail(ctl, op, resolved.failure); return; }
    const restore = resolved.restore;

    // Prepare the first window of THIS revision under its own data id; the table is replaced only when it is ready and still current.
    const dataId = "sync:" + ctl.groupId + "#" + (++wwTpSync.dataSeq);
    op.dataId = dataId;
    wwTpDataGetStore(dataId, true, syncInfo);
    const columns = wwTpSyncColumnsOf(participants);
    const rows = restore && restore.window ? restore.window : { start: 0, end: WW_TP_SYNC_FIRST_ROWS };
    const ready = await wwTpSyncAwaitFirstWindow(ctl, op, dataId, columns, syncInfo, rows);
    if (!ready) {
        // Either the failure was routed to wwTpSyncOnDataFailure (which set the group's status and ended this operation) or the operation is obsolete. If it is
        // still the current one, the store vanished for a reason nobody reported: the group must not stay "preparing" forever.
        if (wwTpSyncCurrent(ctl, op)) { ctl.status = "failed"; ctl.message = WW_TP_SYNC_MESSAGES.failed; ctl.op = null; wwTpSyncNotify(); }
        return;
    }
    if (!wwTpSyncCurrent(ctl, op)) { wwTpSync.stats.discarded += 1; wwTpDataDropById(dataId, "obsolete"); return; }

    const previous = ctl.ready;
    ctl.ready = { dataId, tokens: out.tokens, group: out.group, participantIds: syncInfo.participantIds.slice(), sig: ctl.sig, revision: out.tokens.revision, restore };
    wwTpSync.retained.delete(ctl.lineage);                        // the live table carries it from here
    ctl.status = "ready";
    ctl.message = "";
    ctl.updating = false;
    ctl.noRetain = false;
    ctl.readyMembers = ctl.members.slice();
    ctl.op = null;
    op.dataId = null;                                 // owned by ctl.ready now
    if (previous) wwTpDataDropById(previous.dataId, "dropped");
    wwTpSyncNotify();
}

// Resolve a retained interaction state against the prepared revision: -> { ok: true, restore } | { ok: false, failure } | { aborted: true }.
// restore is null when nothing is retained (a first synchronisation: the complete union), otherwise
//   { applied: { from, to, rowStart, rowEnd, revision, kind } | null, draft, dirty, anchorRow | null, window: { start, end } | null, message | null }.
// Nothing here matches timestamps: the backend resolves the interval (`range`) and the nearest row (`nearest`, the earlier one on a tie) and this only
// carries its answers. A retained filter that now holds no sample is an empty table and is never widened; a retained anchor outside the filter resolves to
// the interval's first or last row (the nearest remaining row).
async function wwTpSyncResolveRestore(ctl, op, out, syncInfo) {
    const entry = wwTpSync.retained.get(ctl.lineage);
    const snapshot = entry ? entry.snapshot : null;
    if (!snapshot) return { ok: true, restore: null };
    const kind = out.time ? out.time.kind : null;
    if (!kind || snapshot.kind !== kind) {                      // the group's time basis is no longer the one the state was written in: reset, never converted
        wwTpSync.retained.delete(ctl.lineage);
        return { ok: true, restore: { applied: null, draft: null, dirty: false, anchorRow: null, window: null,
            message: snapshot.applied || snapshot.dirty ? "The time range was cleared because the group's time basis changed." : null } };
    }
    const restore = { applied: null, draft: snapshot.dirty ? snapshot.draft : null, dirty: !!snapshot.dirty, anchorRow: null, window: null, message: null };
    const total = out.timeline ? out.timeline.row_count : 0;
    let interval = { start: 0, end: total };
    const sameRevision = (data) => !!data && !!data.tokens && data.tokens.revision === syncInfo.revision;

    if (snapshot.applied) {
        const result = await wwTpSyncPost(op, ctl.groupId, "range", { participant_ids: syncInfo.participantIds, start: snapshot.applied.from, end: snapshot.applied.to, expected_group_revision: syncInfo.revision });
        if (result.aborted) return { aborted: true };
        if (!result.ok && result.code && result.code.indexOf("table_time_") === 0) {
            restore.message = "The previous time range could not be applied to the updated table, so the complete table is shown.";   // e.g. an ambiguous clock time
        } else if (!result.ok) {
            return { ok: false, failure: result };
        } else if (!sameRevision(result.data)) {
            return { ok: false, failure: { ok: false, status: 409, code: "table_group_revision_changed", message: "", detail: null, retryAfter: null, network: false } };
        } else {
            restore.applied = { from: snapshot.applied.from, to: snapshot.applied.to, rowStart: result.data.row_start, rowEnd: result.data.row_end, revision: syncInfo.revision, kind };
            interval = { start: result.data.row_start, end: result.data.row_end };
            restore.window = { start: interval.start, end: Math.min(interval.end, interval.start + WW_TP_SYNC_FIRST_ROWS) };
            if (interval.end <= interval.start) restore.window = { start: 0, end: 1 };       // an empty filtered result: only the metadata is needed
        }
    }
    if (snapshot.anchor && interval.end > interval.start) {
        const result = await wwTpSyncPost(op, ctl.groupId, "nearest", { participant_ids: syncInfo.participantIds, target: snapshot.anchor, row_start: interval.start, row_end: interval.end, expected_group_revision: syncInfo.revision });
        if (result.aborted) return { aborted: true };
        if (!result.ok && !(result.code && result.code.indexOf("table_time_") === 0)) return { ok: false, failure: result };
        if (result.ok) {
            if (!sameRevision(result.data)) return { ok: false, failure: { ok: false, status: 409, code: "table_group_revision_changed", message: "", detail: null, retryAfter: null, network: false } };
            const data = result.data;
            if (data.status === "found") restore.anchorRow = data.row;
            else if (data.status === "outside_range" && data.requested_elapsed_ns !== null && data.requested_elapsed_ns !== undefined) {
                restore.anchorRow = data.requested_elapsed_ns < data.coverage_first_elapsed_ns ? interval.start : interval.end - 1;   // the nearest remaining row of the interval
            }
        }
        if (restore.anchorRow !== null) restore.window = { start: Math.max(0, restore.anchorRow - 100), end: Math.min(total, restore.anchorRow + 400) };
    }
    return { ok: true, restore };
}

// Resolves true when the prepared revision's metadata and the rows [rows.start, rows.end) are in the store, false when the group failed or the operation
// went obsolete.
function wwTpSyncAwaitFirstWindow(ctl, op, dataId, columns, syncInfo, rows) {
    return new Promise((resolve) => {
        let done = false;
        let off = null;
        const finish = (value) => { if (done) return; done = true; if (off) off(); op.cancel = null; resolve(value); };
        op.cancel = () => finish(false);
        const check = () => {
            if (done) return;
            if (!wwTpSyncCurrent(ctl, op)) { finish(false); return; }
            const info = wwTpDataSyncInfo(dataId);
            if (!info || info.frozen) { finish(false); return; }
            const meta = wwTpDataMeta(dataId);
            const total = wwTpDataTotal(dataId);
            if (!meta || total === null) return;
            if (total === 0) { finish(true); return; }
            const first = Math.floor(rows.start / WW_TP_DATA_CHUNK_ROWS);
            const last = Math.floor(Math.max(rows.start, Math.min(rows.end, total) - 1) / WW_TP_DATA_CHUNK_ROWS);
            for (let chunk = first; chunk <= last; chunk += 1) {
                if (wwTpDataTimeline(dataId, chunk) === undefined) return;
                for (const column of columns) if (!wwTpDataChunk(dataId, column.id, chunk)) return;
            }
            finish(true);
        };
        off = wwTpDataSubscribe((event) => { if (event.sourceId === dataId || event.sourceId === null) check(); });
        wwTpDataEnsure(dataId, columns, rows.start, rows.end, syncInfo);
        check();
    });
}

// ---- Failures ------------------------------------------------------------------------------------------------------------------------------
const WW_TP_SYNC_MESSAGES = Object.freeze({
    resource: "This group exceeds the configured synchronisation resources, so its recordings are shown as independent tables. Showing fewer recordings may help.",
    busy: "The server is busy preparing synchronised tables. The recordings are shown as independent tables.",
    network: "The server could not be reached, so the recordings are shown as independent tables.",
    failed: "The synchronised table could not be prepared, so the recordings are shown as independent tables.",
});

// Classify an operational failure of the group's current operation (the preparation request, or a window of its prepared revision).
function wwTpSyncFail(ctl, op, info) {
    ctl.retryAt = 0;                                                         // only a busy answer sets a wait; an older one must not disable a later Retry
    if (info.code === "table_group_revision_changed") { wwTpSyncRecover(ctl, op); return; }
    if (info.code === "table_group_not_synchronisable") {                    // a refusal that arrived as a 409 body (a window asked of a refused group)
        wwTpSync.stats.refusals += 1;
        ctl.status = "refused";
        ctl.refusals = info.detail && Array.isArray(info.detail.refusals) ? info.detail.refusals : [];
    } else if (info.code === "table_group_not_found" || info.code === "table_group_participant_invalid") {
        // The group list changed under the request: it is read again through the usual refresh (which re-evaluates the candidates); until then the
        // group's recordings are independent tables with a Retry.
        ctl.status = "failed";
        ctl.message = WW_TP_SYNC_MESSAGES.failed;
        if (typeof wwFetchSynchronizationStateForWorkspace === "function") wwFetchSynchronizationStateForWorkspace();
    } else if (info.code === "table_sync_resource_limit") {
        ctl.status = "resource";
        ctl.message = WW_TP_SYNC_MESSAGES.resource;
    } else if (info.code === "table_sync_busy") {
        ctl.status = "busy";
        ctl.message = WW_TP_SYNC_MESSAGES.busy;
        ctl.retryAt = info.retryAfter ? Date.now() + info.retryAfter * 1000 : 0;
        if (ctl.retryAt) setTimeout(wwTpSyncNotify, info.retryAfter * 1000 + 50);          // the note's Retry is enabled again once the server's wait is over
    } else if (info.network) {
        ctl.status = "network";
        ctl.message = WW_TP_SYNC_MESSAGES.network;
    } else {
        ctl.status = "failed";
        ctl.message = WW_TP_SYNC_MESSAGES.failed;
    }
    if (ctl.op) { if (op && op.dataId) wwTpDataDropById(op.dataId, "obsolete"); ctl.op = null; }
    wwTpSyncInvalidateReady(ctl);
    wwTpSyncNotify();
}

// One bounded recovery of a revision change per desired configuration: prepare again against the current state and retry; the second one is shown.
function wwTpSyncRecover(ctl, op) {
    if (op && op.dataId) wwTpDataDropById(op.dataId, "obsolete");
    wwTpSyncInvalidateReady(ctl);
    ctl.op = null;
    if (ctl.recoveredGen === ctl.gen) {
        ctl.status = "failed";
        ctl.message = "The group changed again while it was being prepared, so its recordings are shown as independent tables.";
        wwTpSyncNotify();
        return;
    }
    ctl.recoveredGen = ctl.gen;
    wwTpSync.stats.recoveries += 1;
    ctl.status = "scheduled";
    wwTpSyncSchedule(ctl, 0);
    wwTpSyncNotify();
}

// The data layer reports a failed window of a synchronised revision (table-data.js freezes the store first).
function wwTpSyncOnDataFailure(store, info) {
    const ctl = wwTpSync.controllers.get(store.sync.groupId);
    if (!ctl) { wwTpDataDropById(store.sourceId, "obsolete"); return; }
    const isReady = ctl.ready && ctl.ready.dataId === store.sourceId;
    const isPending = ctl.op && ctl.op.dataId === store.sourceId;
    if ((!isReady && !isPending) || store.workspaceId !== currentWorkspaceId() || !wwTpSync.mode) {   // an obsolete revision's failure: discarded, never shown
        wwTpSync.stats.discarded += 1;
        wwTpDataDropById(store.sourceId, "obsolete");
        return;
    }
    wwTpSyncFail(ctl, isPending ? ctl.op : null, info);
}

// A time-control request of a table answered with a group conflict (table-time.js): the group's controller recovers it, once.
function wwTpSyncOnGroupConflict(groupId, dataId, result) {
    const ctl = wwTpSync.controllers.get(groupId);
    if (!ctl || !ctl.ready || ctl.ready.dataId !== dataId) return;
    wwTpSyncRecover(ctl, null);
}

// Manual Retry of a failed group (resource limit, busy, network, failure). Never automatic.
function wwTpSyncRetry(groupId) {
    const ctl = wwTpSync.controllers.get(groupId);
    if (!ctl || !wwTpSync.mode || ["resource", "busy", "network", "failed"].indexOf(ctl.status) < 0) return;
    if (ctl.retryAt && Date.now() < ctl.retryAt) return;       // Retry-After: not before the server asked
    ctl.gen += 1;
    wwTpSyncCancelOperation(ctl);
    ctl.status = "scheduled";
    ctl.message = "";
    ctl.retryAt = 0;
    wwTpSyncSchedule(ctl, 0);
    wwTpSyncNotify();
}

// ---- What the workspace draws -----------------------------------------------------------------------------------------------------------
// -> { mode, groups: [{ groupId, status, ready: { dataId, tokens, group, participantIds, revision } | null, participants: [sourceId], message, refusals, retryAt }] }
// A group appears here while it is a candidate and the mode is ON. The workspace replaces the constituents of a `ready` group only; every other
// status leaves the independent tables in place and may show the group's note.
function wwTpSyncPresentation() {
    const groups = [];
    if (wwTpSync.mode) {
        for (const ctl of wwTpSync.controllers.values()) {
            groups.push({
                groupId: ctl.groupId, status: ctl.status, updating: ctl.updating, ready: ctl.ready ? Object.assign({}, ctl.ready) : null,
                participants: ctl.participants.map((p) => p.sourceId), message: ctl.message, refusals: ctl.refusals.slice(), retryAt: ctl.retryAt,
            });
        }
    }
    return { mode: wwTpSync.mode, groups };
}

// A read-only snapshot, for tests and diagnostics.
function wwTpSyncSnapshot() {
    return {
        mode: wwTpSync.mode, modeGen: wwTpSync.modeGen, running: wwTpSync.running, queued: wwTpSync.queue.length, stats: Object.assign({}, wwTpSync.stats),
        retained: Array.from(wwTpSync.retained.values(), (entry) => ({ lineage: entry.lineage, groupId: entry.groupId, members: entry.members.slice(), applied: !!entry.snapshot.applied, anchor: !!entry.snapshot.anchor })),
        controllers: Array.from(wwTpSync.controllers.values(), (ctl) => ({
            groupId: ctl.groupId, lineage: ctl.lineage, lineageGroup: ctl.lineageGroup, status: ctl.status, gen: ctl.gen, participants: ctl.participants.map((p) => p.sourceId),
            ready: ctl.ready ? { dataId: ctl.ready.dataId, revision: ctl.ready.revision } : null,
        })),
    };
}

// ---- Lifecycle hooks ------------------------------------------------------------------------------------------------------------------------
// The group list was refreshed (after an upload, a removal, a time-reference assignment): candidates and membership may have changed.
function wwTpSyncOnGroupsRefreshed() {
    wwTpSyncObserveTiming();
    wwTpSyncObserveGroups();
    wwTpSyncReconcile();
    wwTpSyncUpdateButton();
}

(function wwTpSyncInit() {
    if (typeof wwTpSelSubscribe !== "function" || typeof wwSignalCatalogueSubscribe !== "function") return;   // a stale cached index.html: do nothing

    // A selection change is reflected at once by the sidebar and the independent tables; the synchronised preparation follows, coalesced.
    wwTpSelSubscribe((event) => {
        if (event.type === "selection") wwTpSyncReconcile();
        else wwTpSyncUpdateButton();
    });
    if (typeof wwTsbSubscribeSources === "function") wwTsbSubscribeSources(() => { wwTpSyncReconcile(); wwTpSyncUpdateButton(); });

    wwSignalCatalogueSubscribe((event) => {
        if (event.type === "reset") { wwTpSyncReset("reset"); return; }
        if (event.type === "removed") {
            // a recording went away: every group it belonged to is re-evaluated (its participants changed, or the group is gone)
            wwTpSyncReconcile();
            return;
        }
        if (event.type === "updated") {
            // A recording's timing MAY have changed (a time-reference assignment) -- or the application is only invalidating its analysis caches (it publishes this
            // after a removal too). The semantic effect is unknown here, so it is revalidated from the authoritative source summaries: wwTpSyncObserveTiming() resets
            // exactly the groups whose recordings' timing identity really changed (and drops their obsolete prepared data at once), nothing else.
            wwTpSyncReconcile({ immediate: true });
        }
    });

    const button = document.getElementById("wwTpSynchroniseBtn");
    if (button) button.addEventListener("click", wwTpSyncOnButtonClick);
    wwTpSyncUpdateButton();
})();

// Per-table time controls (Table Page Redesign, Slice S4): From / To / Apply / Reset, Go to Time and Export of ONE table (the export itself is table-export.js, S6).
//
// A classic script loaded by index.html after table-grid.js and before table-workspace.js, which puts one toolbar into every table container
// (wwTpTimeToolbarHtml) and calls wwTpTimeAttach / wwTpTimeDetach with the container's lifecycle. Owner decision (DEC-221 Amendment 5): every
// displayed table owns its own controls and its own time state; nothing here is global, nothing propagates from one table to another, and the
// workspace-level toolbar keeps only Synchronise.
//
// What a table owns here (one state object per table id = per recording; nothing is persisted, nothing is shared with the Waveform):
//   * the From / To drafts (what is typed) -- kept apart from the APPLIED range (what filters the rows);
//   * the applied range: the user's own From / To (exact, in the table's basis), the native row interval [rowStart, rowEnd) the backend resolved
//     them to, and the time reference revision it was resolved under;
//   * its Go to Time popover, its feedback message, and its two request lifecycles (apply, go to time), each with an abort controller and a
//     token so a late or superseded answer can never be applied, and never to another table.
// The rows themselves are restricted by table-grid.js (wwTpGridSetRange), which keeps addressing data by native row.
//
// Time basis (owner decision O-7 as revised): a table filters and navigates in its OWN authoritative basis, which the backend states in the
// `time` block of every table-window answer (table-data.js keeps it):
//   absolute     "YYYY-MM-DD HH:mm:ss[.fraction]" in the shared display timezone (DEC-122; wwDisplayTimezone, no Table timezone rule). The wall
//                clock is converted to an exact instant here (whole epoch seconds + nanoseconds -- never a floating-point epoch); a clock time that
//                does not exist, or occurs twice, in the display timezone is reported, never guessed.
//   time_of_day  "HH:mm:ss[.fraction]": no calendar date is entered or manufactured; the backend maps the clock to the recording's own occurrence
//                (so a recording that crosses midnight keeps its chronology) and reports a clock time that repeats or never occurs.
//   elapsed      seconds since the recording's own start (also used where the recorder's clock is unverified).
// A time is never converted from one basis to another here, and the backend refuses one that does not match the table's basis.
//
// What this file never does: change a value or a timestamp, interpolate or substitute a sample, apply a Waveform offset / t0 / cursor, retrieve the
// timestamp array to compute a position (the backend resolves rows by binary search), or reach another table's state.

const WW_TP_TIME_NS_PER_SECOND = 1000000000;
const WW_TP_TIME_MAX_ELAPSED_SECONDS = 9007199;   // 2**53 ns is about 9,007,199 s (104 days): the exactly representable extent the API carries

const wwTpTimeStates = new Map();   // table id (recording source id) -> state

// ---- Parsing (pure) --------------------------------------------------------------------------------------------------------------------------

const WW_TP_TIME_ABSOLUTE_RE = /^(\d{4})-(\d{2})-(\d{2})[ T](\d{1,2}):(\d{2}):(\d{2})(?:\.(\d+))?$/;
const WW_TP_TIME_CLOCK_RE = /^(\d{1,2}):(\d{2}):(\d{2})(?:\.(\d+))?$/;
const WW_TP_TIME_ELAPSED_RE = /^([+-]?)(\d+)(?:\.(\d+))?$|^([+-]?)\.(\d+)$/;

// The zone's offset (seconds east of UTC) at an instant, from the shared display-timezone formatter.
function wwTpTimeOffsetAt(epochSeconds) {
    const parts = {};
    for (const part of wwDisplayWallClockFormatter().formatToParts(new Date(epochSeconds * 1000))) parts[part.type] = part.value;
    return Date.UTC(Number(parts.year), Number(parts.month) - 1, Number(parts.day), Number(parts.hour), Number(parts.minute), Number(parts.second)) / 1000 - epochSeconds;
}

// Every epoch second at which the display timezone's wall clock reads exactly these fields: none (the hour a clock change skipped), one, or two
// (the hour a clock change repeated).
function wwTpTimeWallToEpochs(year, month, day, hour, minute, second) {
    const wall = Date.UTC(year, month - 1, day, hour, minute, second) / 1000;
    const hits = new Set();
    for (const offset of new Set([wwTpTimeOffsetAt(wall - 86400), wwTpTimeOffsetAt(wall), wwTpTimeOffsetAt(wall + 86400)])) {
        const epoch = wall - offset;
        if (wwTpTimeOffsetAt(epoch) === offset) hits.add(epoch);
    }
    return Array.from(hits).sort((a, b) => a - b);
}

// "123456" -> 123456000 ns; null when more than nine digits (a finer fraction than a nanosecond is not supported, never silently cut).
function wwTpTimeFractionNs(digits) {
    if (!digits) return 0;
    if (digits.length > 9) return null;
    return Number(digits.padEnd(9, "0"));
}

function wwTpTimeFail(label, message) {
    return { ok: false, error: (label ? label + ": " : "") + message };
}

// text -> { ok: true, spec } (the wire shape of one time in the table's basis) or { ok: false, error }.
function wwTpTimeParse(meta, rawText, label) {
    const text = String(rawText === null || rawText === undefined ? "" : rawText).trim();
    const basis = wwTpFmtBasis(meta);
    if (!text) return wwTpTimeFail(label, "enter a time (" + basis.placeholder + ").");
    if (meta.kind === "absolute") {
        const m = WW_TP_TIME_ABSOLUTE_RE.exec(text);
        if (!m) return wwTpTimeFail(label, "enter a date and time as " + basis.placeholder + " in " + basis.zone + ".");
        const [year, month, day, hour, minute, second] = m.slice(1, 7).map(Number);
        const probe = new Date(Date.UTC(year, month - 1, day));
        if (year < 1000 || month < 1 || month > 12 || probe.getUTCFullYear() !== year || probe.getUTCMonth() !== month - 1 || probe.getUTCDate() !== day) {
            return wwTpTimeFail(label, m[1] + "-" + m[2] + "-" + m[3] + " is not a valid calendar date.");
        }
        if (hour > 23 || minute > 59 || second > 59) return wwTpTimeFail(label, "the hour must be 00-23 and the minutes and seconds 00-59.");
        const fraction = wwTpTimeFractionNs(m[7]);
        if (fraction === null) return wwTpTimeFail(label, "at most 9 fractional digits (nanoseconds) are supported.");
        const epochs = wwTpTimeWallToEpochs(year, month, day, hour, minute, second);
        if (epochs.length === 0) return wwTpTimeFail(label, "this clock time does not exist in " + basis.zone + " (a clock change skips it).");
        if (epochs.length > 1) return wwTpTimeFail(label, "this clock time occurs twice in " + basis.zone + " (a clock change repeats it), so it is ambiguous.");
        return { ok: true, spec: { kind: "absolute", epoch_s: epochs[0], frac_ns: fraction } };
    }
    if (meta.kind === "time_of_day") {
        const m = WW_TP_TIME_CLOCK_RE.exec(text);
        if (!m) return wwTpTimeFail(label, "enter a time of day as " + basis.placeholder + ".");
        const [hour, minute, second] = m.slice(1, 4).map(Number);
        if (hour > 23 || minute > 59 || second > 59) return wwTpTimeFail(label, "the hour must be 00-23 and the minutes and seconds 00-59.");
        const fraction = wwTpTimeFractionNs(m[4]);
        if (fraction === null) return wwTpTimeFail(label, "at most 9 fractional digits (nanoseconds) are supported.");
        return { ok: true, spec: { kind: "time_of_day", time_of_day_ns: (hour * 3600 + minute * 60 + second) * WW_TP_TIME_NS_PER_SECOND + fraction } };
    }
    const m = WW_TP_TIME_ELAPSED_RE.exec(text);
    if (!m) return wwTpTimeFail(label, "enter elapsed time in seconds, for example 0.125.");
    const sign = (m[1] || m[4]) === "-" ? -1 : 1;
    const whole = m[2] !== undefined ? m[2] : "0";
    const fraction = wwTpTimeFractionNs(m[3] !== undefined ? m[3] : m[5]);
    if (fraction === null) return wwTpTimeFail(label, "at most 9 fractional digits (nanoseconds) are supported.");
    if (whole.length > 7 || Number(whole) > WW_TP_TIME_MAX_ELAPSED_SECONDS) return wwTpTimeFail(label, "the value is beyond the supported range (about 104 days).");
    return { ok: true, spec: { kind: "elapsed", elapsed_ns: sign * (Number(whole) * WW_TP_TIME_NS_PER_SECOND + fraction) } };
}

// -1 / 0 / 1 when two parsed times of the same basis can be ordered here, null when only the backend can (a Time-of-Day pair may cross midnight).
function wwTpTimeCompare(a, b) {
    if (a.kind !== b.kind) return null;
    if (a.kind === "absolute") return a.epoch_s !== b.epoch_s ? Math.sign(a.epoch_s - b.epoch_s) : Math.sign(a.frac_ns - b.frac_ns);
    if (a.kind === "elapsed") return Math.sign(a.elapsed_ns - b.elapsed_ns);
    return null;
}

// The editable text of a parsed time (the inverse of wwTpTimeParse, exact -- no precision is added or lost). Used to show what was applied.
function wwTpTimeSpecText(meta, spec) {
    if (spec.kind === "absolute") {
        const wall = wwTpFmtWallClock(spec.epoch_s);
        return wall.date + " " + wall.clock + wwTpFmtFraction(spec.frac_ns, wwTpFmtExactDigits(spec.frac_ns, wwTpFmtNativeDigits(meta)));
    }
    if (spec.kind === "time_of_day") {
        const seconds = Math.floor(spec.time_of_day_ns / WW_TP_TIME_NS_PER_SECOND);
        const fraction = spec.time_of_day_ns - seconds * WW_TP_TIME_NS_PER_SECOND;
        const clock = String(Math.floor(seconds / 3600)).padStart(2, "0") + ":" + String(Math.floor(seconds / 60) % 60).padStart(2, "0") + ":" + String(seconds % 60).padStart(2, "0");
        return clock + wwTpFmtFraction(fraction, wwTpFmtExactDigits(fraction, wwTpFmtNativeDigits(meta)));
    }
    const magnitude = Math.abs(spec.elapsed_ns);
    const seconds = Math.floor(magnitude / WW_TP_TIME_NS_PER_SECOND);
    const fraction = magnitude - seconds * WW_TP_TIME_NS_PER_SECOND;
    return (spec.elapsed_ns < 0 ? "-" : "") + seconds + wwTpFmtFraction(fraction, wwTpFmtExactDigits(fraction, wwTpFmtNativeDigits(meta)));
}

// ---- Markup --------------------------------------------------------------------------------------------------------------------------------

// The toolbar and note of one table, placed by table-workspace.js directly under the table's identification header. No id is created (data-*
// attributes only), so any number of tables can coexist without a duplicate id.
function wwTpTimeToolbarHtml() {
    return '<div class="ww-tp-table-toolbar" role="toolbar" aria-label="Table time controls">' +
        '<div class="ww-tp-range" role="group" aria-label="Time range">' +
        '<label class="ww-tp-time-field"><span class="ww-tp-time-label">From</span>' +
        '<input type="text" class="ww-tp-time-input" data-role="from" autocomplete="off" spellcheck="false" disabled></label>' +
        '<label class="ww-tp-time-field"><span class="ww-tp-time-label">To</span>' +
        '<input type="text" class="ww-tp-time-input" data-role="to" autocomplete="off" spellcheck="false" disabled></label>' +
        '<button type="button" data-action="apply" disabled>Apply</button>' +
        '<button type="button" data-action="reset" disabled>Reset</button>' +
        '</div>' +
        '<span class="ww-tp-toolbar-spacer"></span>' +
        '<div class="ww-tp-goto-wrap">' +
        '<button type="button" data-action="goto" aria-haspopup="dialog" aria-expanded="false" disabled>Go to Time</button>' +
        '<div class="ww-tp-goto" role="dialog" aria-label="Go to time" hidden>' +
        '<label class="ww-tp-time-field"><span class="ww-tp-time-label" data-role="goto-label">Time</span>' +
        '<input type="text" class="ww-tp-time-input" data-role="goto-input" autocomplete="off" spellcheck="false"></label>' +
        '<button type="button" data-action="goto-go">Go</button>' +
        '<button type="button" data-action="goto-cancel">Cancel</button>' +
        '<p class="ww-tp-goto-error" data-role="goto-error" role="alert" hidden></p>' +
        '</div></div>' +
        wwTpExportButtonHtml() +
        wwTpExportStatusHtml() +
        '</div>' +
        '<div class="ww-tp-table-note" data-role="note" role="status" aria-live="polite" hidden></div>';
}

// ---- State -----------------------------------------------------------------------------------------------------------------------------------

function wwTpTimeNewState(tableId, section) {
    const ref = (role) => section.querySelector('[data-role="' + role + '"]');
    return {
        tableId, section, live: true,
        refs: {
            from: ref("from"), to: ref("to"), note: ref("note"), gotoInput: ref("goto-input"), gotoLabel: ref("goto-label"),
            gotoError: ref("goto-error"), popover: section.querySelector(".ww-tp-goto"),
            apply: section.querySelector('[data-action="apply"]'), reset: section.querySelector('[data-action="reset"]'),
            goto: section.querySelector('[data-action="goto"]'),
        },
        meta: null,                        // the table-window `time` block this state last saw (identity = one revision of one recording)
        zone: null,                        // the display timezone the texts were last drawn in
        draft: { from: "", to: "" },       // what is typed (never filters by itself)
        dirty: false,                      // the user has edited a draft since it was last set from the coverage or the applied range
        invalid: { from: false, to: false },
        applied: null,                     // { from, to (exact specs), rowStart, rowEnd, revision, kind } -- the filter in force
        message: null,                     // { kind: "error" | "info", text }
        gotoText: "", gotoError: "",
        applyToken: 0, gotoToken: 0, busy: false, controllers: { apply: null, goto: null },
    };
}

// S5b: the data id of this table's store (a synchronised table is bound to its CURRENT prepared revision; an independent one to its recording) and, when
// it is synchronised, the group transport that revision was prepared under.
function wwTpTimeData(state) {
    return wwTpGridDataId(state.tableId);
}

function wwTpTimeGroup(state) {
    return wwTpDataSyncInfo(wwTpTimeData(state));
}

function wwTpTimeStateOf(tableId) {
    return wwTpTimeStates.get(tableId) || null;
}

// A read-only snapshot, for tests and diagnostics.
function wwTpTimeSnapshot(tableId) {
    const state = wwTpTimeStates.get(tableId);
    if (!state) return null;
    return {
        draft: { from: state.draft.from, to: state.draft.to }, dirty: state.dirty, invalid: { ...state.invalid },
        applied: state.applied ? { rowStart: state.applied.rowStart, rowEnd: state.applied.rowEnd, revision: state.applied.revision, kind: state.applied.kind } : null,
        message: state.message ? { ...state.message } : null, busy: state.busy, goto: { text: state.gotoText, error: state.gotoError, open: !state.refs.popover.hidden },
    };
}

function wwTpTimeAttach(section, tableId) {
    wwTpTimeDetach(tableId);
    const state = wwTpTimeNewState(tableId, section);
    wwTpTimeStates.set(tableId, state);
    // One delegated listener per table, created with the table: a redraw can neither stack a handler nor duplicate one.
    section.addEventListener("click", (event) => wwTpTimeOnClick(state, event));
    section.addEventListener("input", (event) => wwTpTimeOnInput(state, event));
    section.addEventListener("keydown", (event) => wwTpTimeOnKey(state, event));
    state.unsubscribe = wwTpDataSubscribe((event) => wwTpTimeOnData(state, event));
    wwTpExportAttach(state);          // S6: the table's export (popover, status line); it reads this state and never changes it
    wwTpTimeSync(state);
    return state;
}

function wwTpTimeDetach(tableId) {
    const state = wwTpTimeStates.get(tableId);
    if (!state) return;
    state.live = false;
    for (const key of Object.keys(state.controllers)) if (state.controllers[key]) { try { state.controllers[key].abort(); } catch (error) { /* done */ } }
    if (state.unsubscribe) state.unsubscribe();
    wwTpExportDetach(tableId);
    wwTpTimeStates.delete(tableId);
}

// ---- Events ----------------------------------------------------------------------------------------------------------------------------------

function wwTpTimeOnInput(state, event) {
    const role = event.target && event.target.getAttribute && event.target.getAttribute("data-role");
    if (role === "from" || role === "to") {
        state.draft[role] = event.target.value;
        state.dirty = true;
        state.invalid[role] = false;
        wwTpTimeSync(state, { keepInputs: true });
    } else if (role === "goto-input") {
        state.gotoText = event.target.value;
        if (state.gotoError) { state.gotoError = ""; wwTpTimeSync(state, { keepInputs: true }); }
    }
}

function wwTpTimeOnKey(state, event) {
    const role = event.target && event.target.getAttribute && event.target.getAttribute("data-role");
    if (event.key === "Enter" && (role === "from" || role === "to")) { event.preventDefault(); wwTpTimeApply(state); }
    else if (event.key === "Enter" && role === "goto-input") { event.preventDefault(); wwTpTimeGoTo(state); }
    else if (event.key === "Escape" && !state.refs.popover.hidden) { event.preventDefault(); wwTpTimeCloseGoto(state, true); }
}

function wwTpTimeOnClick(state, event) {
    const button = event.target.closest && event.target.closest("[data-action]");
    if (!button || button.disabled || !state.section.contains(button)) return;
    const action = button.getAttribute("data-action");
    if (action.startsWith("export")) { wwTpExportOnClick(state, action); return; }
    if (action === "apply") wwTpTimeApply(state);
    else if (action === "reset") wwTpTimeReset(state);
    else if (action === "goto") { if (state.refs.popover.hidden) wwTpTimeOpenGoto(state); else wwTpTimeCloseGoto(state, true); }
    else if (action === "goto-go") wwTpTimeGoTo(state);
    else if (action === "goto-cancel") wwTpTimeCloseGoto(state, true);
}

// A click anywhere outside a table's Go to Time popover closes that popover (one listener for the page, installed once).
document.addEventListener("pointerdown", (event) => {
    for (const state of wwTpTimeStates.values()) {
        if (state.refs.popover.hidden) continue;
        const wrap = state.refs.popover.parentElement;
        if (!wrap.contains(event.target)) wwTpTimeCloseGoto(state, false);
    }
});

// The data layer's events: the first answer gives a table its time basis; a changed time reference or row count clears the filter (never reinterpreted).
function wwTpTimeOnData(state, event) {
    if (!state.live || (event.sourceId !== null && event.sourceId !== wwTpTimeData(state))) return;
    if (event.type === "invalidated") {
        if (event.reason === "updated" || event.reason === "timing" || event.reason === "rows") wwTpTimeInvalidate(state, event.reason);
        return;
    }
    wwTpTimeSync(state);
}

// The recording's time reference (or its rows) changed under this table: whatever was resolved against the old interpretation is no longer valid,
// so the range is cleared and the table returns to its full native duration. Never translated into the new interpretation, never kept silently.
function wwTpTimeInvalidate(state, reason) {
    const had = !!state.applied || state.dirty;
    for (const key of Object.keys(state.controllers)) if (state.controllers[key]) { try { state.controllers[key].abort(); } catch (error) { /* done */ } state.controllers[key] = null; }
    state.applyToken += 1;
    state.gotoToken += 1;
    state.busy = false;
    state.applied = null;
    state.meta = null;            // the drafts are redrawn from the new coverage when the recording answers again
    state.dirty = false;
    state.invalid = { from: false, to: false };
    wwTpGridSetRange(state.tableId, null);
    state.message = had
        ? { kind: "info", text: reason === "rows" ? "The recording changed, so the time range was cleared."
            : reason === "revision" ? "The synchronised table was updated, so the time range was cleared."
            : "The recording's time reference changed, so the time range was cleared. Enter it again in the new time basis." }
        : null;
    wwTpTimeCloseGoto(state, false);
    wwTpTimeSync(state);
}

// ---- Requests ----------------------------------------------------------------------------------------------------------------------------------

function wwTpTimeUrl(state, endpoint) {
    const group = wwTpTimeGroup(state);
    if (group) return apiBaseUrl() + "/api/v1/workspaces/" + encodeURIComponent(currentWorkspaceId()) + "/table-groups/" + encodeURIComponent(group.groupId) + "/" + endpoint.replace(/^table-/, "");
    return apiBaseUrl() + "/api/v1/workspaces/" + encodeURIComponent(currentWorkspaceId()) + "/sources/" + encodeURIComponent(state.tableId) + "/" + endpoint;
}

// The request bodies. Independent: S4's, unchanged. Synchronised: the declared participants and the group revision the table was prepared under.
function wwTpTimeRangeBody(state, meta, start, end) {
    const group = wwTpTimeGroup(state);
    if (group) return { participant_ids: group.participantIds, start, end, expected_group_revision: group.revision };
    return { start, end, expected_time_reference_revision: meta.time_reference_revision };
}

function wwTpTimeNearestBody(state, meta, target, range) {
    const group = wwTpTimeGroup(state);
    if (group) return { participant_ids: group.participantIds, target, row_start: range.start, row_end: range.end, expected_group_revision: group.revision };
    return { target, row_start: range.start, row_end: range.end, expected_time_reference_revision: meta.time_reference_revision };
}

// An answer is applied only when it was computed under the interpretation the table has NOW: an independent table's time reference revision and basis,
// a synchronised table's group revision (the answers carry the group's tokens, not a time reference revision).
function wwTpTimeAnswerCurrent(state, current, data) {
    if (!current) return false;
    if (wwTpTimeGroup(state)) return !!data.tokens && data.tokens.revision === current.group_revision;
    return current.time_reference_revision === data.time_reference_revision && current.kind === data.kind;
}

function wwTpTimeAnswerRevision(current, data) {
    return data.tokens ? data.tokens.revision : data.time_reference_revision;
}

// The refusals that mean "the interpretation or the revision this was asked under is gone".
function wwTpTimeIsRevisionError(code) {
    return code === "table_time_reference_changed" || code === "table_group_revision_changed";
}

// -> { ok: true, data } | { ok: false, code, message } | { aborted: true }. A newer request of the same kind aborts the older one.
async function wwTpTimeRequest(state, kind, endpoint, body) {
    if (state.controllers[kind]) { try { state.controllers[kind].abort(); } catch (error) { /* done */ } }
    const controller = new AbortController();
    state.controllers[kind] = controller;
    const workspace = currentWorkspaceId();
    try {
        const response = await fetch(wwTpTimeUrl(state, endpoint), {
            method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body), signal: controller.signal,
        });
        const text = await response.text();
        if (controller.signal.aborted || workspace !== currentWorkspaceId()) return { aborted: true };
        if (!response.ok) {
            let detail = null;
            try { detail = JSON.parse(text).detail; } catch (error) { /* keep the status text */ }
            return { ok: false, status: response.status, code: detail && detail.code ? detail.code : null,
                message: detail && detail.message ? detail.message : "The time could not be resolved (" + response.status + ")." };
        }
        return { ok: true, data: JSON.parse(text) };
    } catch (error) {
        if (controller.signal.aborted) return { aborted: true };
        return { ok: false, code: null, message: "The time could not be resolved: " + (error && error.message ? error.message : "network error") + "." };
    } finally {
        if (state.controllers[kind] === controller) state.controllers[kind] = null;
    }
}

// ---- Apply / Reset -----------------------------------------------------------------------------------------------------------------------------

// S5b (D6): what a synchronised table keeps when its prepared revision goes away (a participant changed, Unsynchronise, a group evolution): the applied
// filter as its CANONICAL interval (the two times the user applied, never a row index), the typed drafts, and the topmost visible sample's own canonical
// timestamp as the vertical anchor. All of it is written in the time basis, so it needs no conversion if the group's origin moves.
function wwTpTimeCaptureForRetention(tableId) {
    const state = wwTpTimeStates.get(tableId);
    if (!state) return null;
    const meta = wwTpDataMeta(wwTpTimeData(state));
    if (!meta) return null;
    const anchor = wwTpGridAnchor(tableId);
    return {
        kind: meta.kind,
        applied: state.applied ? { from: state.applied.from, to: state.applied.to } : null,
        draft: { from: state.draft.from, to: state.draft.to }, dirty: !!state.dirty,
        anchor: anchor ? wwTpFmtSpecOfElapsed(meta, anchor.elapsedNs) : null,
    };
}

// A synchronised table was bound to a prepared revision (its first, or a new one). `restore` (from table-sync.js, resolved against that very revision
// BEFORE it replaced anything) is null for a first synchronisation -- the table then shows the complete union -- or { applied, draft, dirty, anchorRow,
// message }: the retained canonical interval resolved again to rows, the typed drafts, and the row the retained anchor timestamp resolved to. Whatever
// the old revision had in flight is obsolete.
function wwTpTimeAdopt(tableId, restore) {
    const state = wwTpTimeStates.get(tableId);
    if (!state) return;
    for (const key of Object.keys(state.controllers)) if (state.controllers[key]) { try { state.controllers[key].abort(); } catch (error) { /* done */ } state.controllers[key] = null; }
    state.applyToken += 1;
    state.gotoToken += 1;
    state.busy = false;
    state.invalid = { from: false, to: false };
    state.meta = null;                                      // redrawn from the new revision's coverage below
    state.message = restore && restore.message ? { kind: "info", text: restore.message } : null;
    wwTpTimeCloseGoto(state, false);
    state.applied = null;
    state.dirty = false;
    if (restore && restore.applied) {
        state.applied = { from: restore.applied.from, to: restore.applied.to, rowStart: restore.applied.rowStart, rowEnd: restore.applied.rowEnd, revision: restore.applied.revision, kind: restore.applied.kind };
        wwTpGridSetRange(tableId, { start: restore.applied.rowStart, end: restore.applied.rowEnd });
        const meta = wwTpDataMeta(wwTpTimeData(state));
        if (meta) { state.draft.from = wwTpTimeSpecText(meta, restore.applied.from); state.draft.to = wwTpTimeSpecText(meta, restore.applied.to); }
    } else {
        wwTpGridSetRange(tableId, null);                    // full coverage: the complete current union, from its beginning
    }
    if (restore && restore.dirty && restore.draft) { state.draft.from = restore.draft.from; state.draft.to = restore.draft.to; state.dirty = true; }
    if (restore && restore.anchorRow !== null && restore.anchorRow !== undefined) wwTpGridScrollToRow(tableId, restore.anchorRow, { highlight: false });
    wwTpTimeSync(state);
}

function wwTpTimeNotifyGroup(state, result) {
    const group = wwTpTimeGroup(state);
    if (group && typeof wwTpSyncOnGroupConflict === "function") wwTpSyncOnGroupConflict(group.groupId, wwTpTimeData(state), result);
}

function wwTpTimeSetError(state, text, invalid) {
    state.message = { kind: "error", text };
    state.invalid = { from: !!(invalid && invalid.from), to: !!(invalid && invalid.to) };
    wwTpTimeSync(state);
}

async function wwTpTimeApply(state) {
    const meta = wwTpDataMeta(wwTpTimeData(state));
    if (!meta || meta.monotonic === false) return;
    const from = wwTpTimeParse(meta, state.draft.from, "From");
    const to = wwTpTimeParse(meta, state.draft.to, "To");
    if (!from.ok || !to.ok) {
        wwTpTimeSetError(state, [from.ok ? "" : from.error, to.ok ? "" : to.error].filter(Boolean).join(" "), { from: !from.ok, to: !to.ok });
        return;
    }
    if (wwTpTimeCompare(from.spec, to.spec) > 0) {
        wwTpTimeSetError(state, "From is later than To. Enter the earlier time in From and the later time in To.", { from: true, to: true });
        return;
    }
    state.invalid = { from: false, to: false };
    state.message = null;
    state.busy = true;
    const token = ++state.applyToken;
    wwTpTimeSync(state, { keepInputs: true });
    const result = await wwTpTimeRequest(state, "apply", "table-range", wwTpTimeRangeBody(state, meta, from.spec, to.spec));
    if (!state.live || token !== state.applyToken || result.aborted) return;      // a newer Apply, a Reset, or the table is gone
    state.busy = false;
    if (!result.ok) {
        if (wwTpTimeIsRevisionError(result.code)) { wwTpTimeInvalidate(state, "updated"); wwTpTimeNotifyGroup(state, result); return; }
        wwTpTimeSetError(state, result.message, { from: false, to: false });          // the previous valid range, if any, stays in force
        return;
    }
    const data = result.data;
    const current = wwTpDataMeta(wwTpTimeData(state));
    if (!wwTpTimeAnswerCurrent(state, current, data)) {
        wwTpTimeInvalidate(state, "timing");                                       // answered under an interpretation the table no longer has
        return;
    }
    state.applied = { from: from.spec, to: to.spec, rowStart: data.row_start, rowEnd: data.row_end, revision: wwTpTimeAnswerRevision(current, data), kind: current.kind };
    wwTpGridSetRange(state.tableId, { start: data.row_start, end: data.row_end });
    state.draft.from = wwTpTimeSpecText(current, from.spec);                       // show exactly what is in force
    state.draft.to = wwTpTimeSpecText(current, to.spec);
    state.dirty = false;
    state.message = null;
    wwTpTimeSync(state);
}

function wwTpTimeReset(state) {
    const meta = wwTpDataMeta(wwTpTimeData(state));
    for (const key of ["apply", "goto"]) if (state.controllers[key]) { try { state.controllers[key].abort(); } catch (error) { /* done */ } state.controllers[key] = null; }
    state.applyToken += 1;                                                         // an Apply still in flight must not restore a range after a Reset
    state.gotoToken += 1;
    state.busy = false;
    state.applied = null;
    state.invalid = { from: false, to: false };
    state.message = null;
    state.dirty = false;
    wwTpTimeCloseGoto(state, false);
    wwTpGridSetRange(state.tableId, null);                                         // the complete native duration, from its beginning
    if (meta) wwTpTimeInitialDrafts(state, meta);
    wwTpTimeSync(state);
}

// The inputs of a table with no filter in force show the recording's complete native coverage (first and last native timestamp, written exactly).
// They are only values in the boxes: nothing is applied until the user presses Apply.
function wwTpTimeInitialDrafts(state, meta) {
    const hasRows = meta.elapsed_ns_min !== null && meta.elapsed_ns_min !== undefined;
    state.draft.from = hasRows ? wwTpFmtInputText(meta, meta.elapsed_ns_min) : "";
    state.draft.to = hasRows ? wwTpFmtInputText(meta, meta.elapsed_ns_max) : "";
}

// ---- Go to Time --------------------------------------------------------------------------------------------------------------------------------

function wwTpTimeOpenGoto(state) {
    const meta = wwTpDataMeta(wwTpTimeData(state));
    if (!meta || meta.monotonic === false) return;
    state.gotoError = "";
    state.refs.popover.hidden = false;
    state.refs.goto.setAttribute("aria-expanded", "true");
    wwTpTimeSync(state);
    state.refs.gotoInput.focus();
    state.refs.gotoInput.select();
}

function wwTpTimeCloseGoto(state, restoreFocus) {
    if (state.refs.popover.hidden) return;
    state.refs.popover.hidden = true;
    state.refs.goto.setAttribute("aria-expanded", "false");
    state.gotoError = "";
    state.gotoToken += 1;
    if (state.controllers.goto) { try { state.controllers.goto.abort(); } catch (error) { /* done */ } state.controllers.goto = null; }
    wwTpTimeSync(state, { keepInputs: true });
    if (restoreFocus) state.refs.goto.focus();
}

async function wwTpTimeGoTo(state) {
    const meta = wwTpDataMeta(wwTpTimeData(state));
    if (!meta || meta.monotonic === false) return;
    const parsed = wwTpTimeParse(meta, state.gotoText, "");
    if (!parsed.ok) { state.gotoError = parsed.error.charAt(0).toUpperCase() + parsed.error.slice(1); wwTpTimeSync(state, { keepInputs: true }); return; }
    state.gotoError = "";
    const token = ++state.gotoToken;
    const range = state.applied ? { start: state.applied.rowStart, end: state.applied.rowEnd } : { start: 0, end: null };
    const result = await wwTpTimeRequest(state, "goto", "table-nearest", wwTpTimeNearestBody(state, meta, parsed.spec, range));
    if (!state.live || token !== state.gotoToken || result.aborted) return;
    if (!result.ok) {
        if (wwTpTimeIsRevisionError(result.code)) { wwTpTimeInvalidate(state, "updated"); wwTpTimeNotifyGroup(state, result); return; }
        state.gotoError = result.message;
        wwTpTimeSync(state, { keepInputs: true });
        return;
    }
    const data = result.data;
    const current = wwTpDataMeta(wwTpTimeData(state));
    if (!wwTpTimeAnswerCurrent(state, current, data)) { wwTpTimeInvalidate(state, "timing"); return; }
    if (data.status === "no_rows") {
        state.gotoError = "There are no samples in the table's current time range to go to.";
    } else if (data.status === "outside_range") {
        const first = data.coverage_first_elapsed_ns, last = data.coverage_last_elapsed_ns;
        state.gotoError = "That time is outside this table's displayed range (" + wwTpFmtInputText(current, first) + " to " + wwTpFmtInputText(current, last) + "). The table was not moved.";
    }
    if (state.gotoError) { wwTpTimeSync(state, { keepInputs: true }); return; }
    wwTpTimeCloseGoto(state, true);
    wwTpGridScrollToRow(state.tableId, data.row);                                  // a position only: the filter, the values and every other table stay as they are
    state.message = { kind: "info", text: "Went to the sample at " + wwTpFmtInputText(current, data.elapsed_ns) + " (row " + (data.row + 1).toLocaleString("en-US") + ")." };
    wwTpTimeSync(state, { keepInputs: true });
}

// ---- Drawing the controls ------------------------------------------------------------------------------------------------------------------

function wwTpTimeNote(state, meta) {
    if (state.section.hasAttribute("data-sync-updating")) {
        return { kind: "info", text: "The time controls are unavailable while the synchronised table is being updated." };
    }
    if (state.message) {
        const kept = state.message.kind === "error" && state.applied ? " The applied time range is unchanged." : "";
        return { kind: state.message.kind, text: state.message.text + kept };
    }
    if (meta && meta.monotonic === false) {
        return { kind: "error", text: "Time range and Go to Time are unavailable: this recording's native timestamps are not in increasing order." };
    }
    if (state.applied && meta) {
        const shown = state.applied.rowEnd - state.applied.rowStart;
        const total = meta.total_row_count;
        return {
            kind: "filter",
            text: "Time range applied: " + wwTpTimeSpecText(meta, state.applied.from) + " to " + wwTpTimeSpecText(meta, state.applied.to) + " · " +
                (shown === 0 ? "no native samples in this range" : shown.toLocaleString("en-US") + " of " + total.toLocaleString("en-US") + " samples"),
        };
    }
    return null;
}

// Bring the controls in line with the state. `keepInputs` leaves the input boxes alone (the user is typing in them).
function wwTpTimeSync(state, options) {
    if (!state.live) return;
    const meta = wwTpDataMeta(wwTpTimeData(state));
    const refs = state.refs;
    // D7: a synchronised table showing a PREVIOUS result while the next one is prepared has no current revision to ask against: its controls are disabled
    // (and an open Go to Time closes) until the new revision replaces it. Never a request against obsolete metadata.
    const updating = state.section.hasAttribute("data-sync-updating");
    const usable = !!meta && meta.monotonic !== false && !updating;
    if (updating && !refs.popover.hidden) {
        refs.popover.hidden = true;
        refs.goto.setAttribute("aria-expanded", "false");
        state.gotoToken += 1;
        if (state.controllers.goto) { try { state.controllers.goto.abort(); } catch (error) { /* done */ } state.controllers.goto = null; }
    }

    if (meta !== state.meta) {                      // a different (or first) answer: the basis and the coverage may have changed
        state.meta = meta;
        state.zone = wwDisplayTimezone();
        if (meta && !state.applied && !state.dirty) wwTpTimeInitialDrafts(state, meta);
    } else if (meta && meta.kind === "absolute" && state.zone !== wwDisplayTimezone()) {
        // The display timezone changed and nothing else: the same instants, written in the new zone. An applied range keeps its row interval.
        state.zone = wwDisplayTimezone();
        if (state.applied) { state.draft.from = wwTpTimeSpecText(meta, state.applied.from); state.draft.to = wwTpTimeSpecText(meta, state.applied.to); state.dirty = false; }
        else if (!state.dirty) wwTpTimeInitialDrafts(state, meta);
    }

    const basis = meta ? wwTpFmtBasis(meta) : null;
    state.section.setAttribute("data-time-kind", meta ? meta.kind : "");
    state.section.setAttribute("data-time-filter", state.applied ? "applied" : "none");
    state.section.setAttribute("data-time-state", !meta ? "waiting" : usable ? "ready" : "unavailable");
    refs.gotoLabel.textContent = basis ? "Time (" + basis.label + ")" : "Time";

    for (const role of ["from", "to"]) {
        const input = refs[role];
        input.disabled = !usable;
        input.placeholder = basis ? basis.placeholder : "";
        input.setAttribute("aria-label", (role === "from" ? "From" : "To") + (basis ? " (" + basis.label + ")" : ""));
        input.setAttribute("aria-invalid", state.invalid[role] ? "true" : "false");
        input.setAttribute("data-applied", state.applied && !state.dirty ? "true" : "false");
        input.title = !meta ? "Available once the table's samples have loaded" : state.applied && !state.dirty ? "Applied time range" : "Time range: type a time, then press Apply";
        if (!options || !options.keepInputs) { if (input.value !== state.draft[role]) input.value = state.draft[role]; }
    }
    refs.gotoInput.placeholder = basis ? basis.placeholder : "";
    refs.gotoInput.setAttribute("aria-label", "Go to time" + (basis ? " (" + basis.label + ")" : ""));
    refs.gotoInput.setAttribute("aria-invalid", state.gotoError ? "true" : "false");
    if (!options || !options.keepInputs) { if (refs.gotoInput.value !== state.gotoText) refs.gotoInput.value = state.gotoText; }
    refs.gotoError.textContent = state.gotoError;
    refs.gotoError.hidden = !state.gotoError;

    refs.apply.disabled = !usable;
    refs.apply.setAttribute("aria-busy", state.busy ? "true" : "false");
    refs.apply.title = usable ? "Show only the native samples from From to To (inclusive)" : "Available once the table's samples have loaded";
    refs.reset.disabled = !usable || !(state.applied || state.dirty);
    refs.reset.title = state.applied ? "Show the complete recording again" : state.dirty ? "Discard the typed times" : "No time range is applied";
    refs.goto.disabled = !usable;
    refs.goto.title = usable ? "Scroll this table to the sample nearest a time" : "Available once the table's samples have loaded";
    wwTpExportSync(state, usable);                                                  // S6: Export is available once the table's samples have loaded

    const note = wwTpTimeNote(state, meta);
    refs.note.hidden = !note;
    refs.note.textContent = note ? note.text : "";
    refs.note.setAttribute("data-kind", note ? note.kind : "");
}

// Bring one table's controls in line with its section (a synchronised table's section attribute `data-sync-updating` disables them).
function wwTpTimeRefresh(tableId) {
    const state = wwTpTimeStates.get(tableId);
    if (state) wwTpTimeSync(state);
}

// Re-draw every table's controls (the page was entered; the display timezone may have changed meanwhile).
function wwTpTimeRefreshAll() {
    for (const state of wwTpTimeStates.values()) wwTpTimeSync(state);
    if (typeof wwTpGridRefreshAll === "function") wwTpGridRefreshAll();   // and the grids' Timestamp header and rows, which are written in the same zone
    if (typeof wwTpWsRenderSafely === "function") wwTpWsRenderSafely();   // and a synchronised group's origin text (S5b), written in the same zone
}

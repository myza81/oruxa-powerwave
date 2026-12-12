// Table sidebar (Table Page Redesign, Slice S2a): the shared channel hierarchy in the Table context, and the Table page's
// use of the application's responsive sidebar drawer.
//
// A classic script loaded by index.html AFTER table-page.js, so the shared renderer (wwHcgRenderSidebarHtml and the
// wwSidebarRenderWithContext() rendering-context mechanism in the main inline script) and the page's own split handle
// (wwTp.sidebarSplit) are already declared.
//
// Principle: shared channel catalogue, shared hierarchy, shared visual conventions, INDEPENDENT page interaction state.
//   * Nothing is re-implemented here. The tree is built by the Waveform's own renderer from the same source list and the same
//     cached channel data; this file only chooses the Table rendering context (no Phase / Cur A / Cur B columns, no
//     Reference / placement-offset badge, no PU reference status, no cursor badges) and binds the Table sidebar's own DOM.
//   * It holds NO channel-selection state. Whether a channel is "active" is answered by a selection adapter (below). Since S2b the
//     adapter is the page-local selection in table-selection.js, installed by table-workspace.js; this file starts with, and falls
//     back to, a null object (every row inactive, a click changes nothing). Waveform state (ww.displayed, ww.digitalDisplayed, the
//     legend, the plots) is never read or written from here.
//   * Every id and listener is the Table sidebar's own (wwTp*), re-created with its DOM on each render, so the Waveform and Table
//     sidebars can never target each other and a repeated render cannot stack handlers.
//
// Scope: rendering, scoped interaction plumbing (search, Expand all / Collapse all, row and group activation through the adapter)
// and the responsive drawer. There is no Table column state, no data retrieval and no table creation here (S2b keeps those in
// table-selection.js and table-workspace.js).

// ---- Selection adapter ---------------------------------------------------------------------------------------------
// The contract between this sidebar and whatever owns Table channel activation (S2b: table-selection.js):
//   isActive(kind, sourceId, channelName) -> boolean            kind is "analog" | "digital"
//   setActive(changes)                                          changes: [{ kind, sourceId, channelName, active }]; a row click is one
//                                                               change, a group's Show all / Hide all is a batch
//   subscribe(listener) -> unsubscribe                          optional; call listener() when active state changed elsewhere
// The adapter owns the state; this file only draws it.
const WW_TSB_NULL_ADAPTER = Object.freeze({
    isActive() { return false; },
    setActive() {},
    subscribe() { return () => {}; },
});

const wwTsb = {
    adapter: WW_TSB_NULL_ADAPTER,
    unsubscribe: null,
    sources: [],          // the source list the shared renderer last received (summaries; channel data stays in the shared cache)
    stale: true,          // true when the list changed since the tree was last drawn
    paths: new Map(),     // source id -> [date key, substation key] of the last render (to reveal a recording that moved)
};

// The Table rendering context: what the shared renderer leaves out for this page (owner decision O-11). Presentation hooks only.
const WW_TSB_CONTEXT = Object.freeze({
    id: "table",
    recordingBadgeHtml: () => "",                 // no "Reference" badge, no placement-offset badge
    calculatedGroup: true,                        // S8: the recording's own calculated channels (S8-O2), drawn by the shared renderer
    analogExtraColumns: () => [],                 // no Phase, Cur A or Cur B
    puReference: false,                           // no PU reference status on a channel
    cursorBadges: false,                          // no A/B cursor state on a digital channel
    searchPhase: false,                           // Phase is not shown, so it does not take part in search
    isActive: (kind, sourceId, channelName) => !!wwTsb.adapter.isActive(kind, sourceId, channelName),
    rowLabel: (isActive, displayName) => (isActive ? "Hide " : "Show ") + displayName + " column",
});

// ---- Calculated channels (S8) ---------------------------------------------------------------------------------------------------------
// The calculated channels grounded on a recording are drawn by the SHARED renderer, in the recording's own node, when the rendering context asks for them
// (`calculatedGroup`, below). This file draws nothing of them and holds no calculated-channel state: it is told when the tree must be drawn again.
function wwTsbOnCalculatedChanged() {
    wwTsbOnRecordingsRendered(wwTsb.sources);       // the same path a changed recording list takes: mark the tree stale, draw it if the page is showing, tell the listeners
}

// Install the object that owns Table channel activation (S2b), or reset to the null adapter. Returns nothing; the tree is redrawn
// so every row reflects the new adapter. A bad adapter is rejected, never half-installed.
function wwTsbSetSelectionAdapter(adapter) {
    const next = adapter || WW_TSB_NULL_ADAPTER;
    if (typeof next.isActive !== "function" || typeof next.setActive !== "function") {
        throw new Error("A Table sidebar selection adapter needs isActive() and setActive()");
    }
    if (wwTsb.unsubscribe) { wwTsb.unsubscribe(); wwTsb.unsubscribe = null; }
    wwTsb.adapter = next;
    if (typeof next.subscribe === "function") {
        const off = next.subscribe(() => wwTsbSyncActiveState());
        wwTsb.unsubscribe = typeof off === "function" ? off : null;
    }
    wwTsbSyncActiveState();
}

function wwTsbPageVisible() {
    const page = document.getElementById("pageTable");
    return !!page && !page.hidden;
}

// Called by the shared renderer every time it has (re)rendered the Recordings hierarchy (and with [] when the workspace is empty
// or reset). The tree is drawn only while the Table page is showing; otherwise the change is remembered and drawn on entry, so
// a hidden page costs nothing.
function wwTsbOnRecordingsRendered(sources) {
    wwTsb.sources = Array.isArray(sources) ? sources.slice() : [];
    wwTsb.stale = true;
    if (wwTsbPageVisible()) wwTsbRenderSafely();
    wwTsbNotifySources();
}

// The recording list the shared renderer last received, for the page's other regions (S2b: the tables workspace orders and titles
// its recording tables from it, through the same hierarchy builder the tree uses). A copy: nothing here can be changed through it.
const WW_TSB_SOURCE_LISTENERS = new Set();
function wwTsbGetSources() {
    return wwTsb.sources.slice();
}
function wwTsbSubscribeSources(listener) {
    WW_TSB_SOURCE_LISTENERS.add(listener);
    return () => { WW_TSB_SOURCE_LISTENERS.delete(listener); };
}
// Runs inside the Waveform's own refresh, like the render above, so a failing listener is contained and reported.
function wwTsbNotifySources() {
    for (const listener of Array.from(WW_TSB_SOURCE_LISTENERS)) {
        try {
            listener();
        } catch (error) {
            console.error("Table sidebar source listener failed", error);
        }
    }
}

// This runs inside the Waveform's own refresh (wwRenderWorkspaceRecordings), so a failure here must never reach it: the Table
// sidebar degrades, the Waveform's refresh carries on.
function wwTsbRenderSafely() {
    try {
        wwTsbRender();
    } catch (error) {
        console.error("Table sidebar render failed", error);
    }
}

// ---- Expansion state (this tree's own; the Waveform tree's is never touched) ------------------------------------------
function wwTsbCaptureExpandState(root, includeDefaults) {
    const state = new Map();
    for (const el of root.querySelectorAll("#wwTpChannelGroups details[data-expand-key]")) {
        if (!includeDefaults && el.dataset.defaultOpen !== undefined && el.open === (el.dataset.defaultOpen === "true")) continue;
        state.set(el.dataset.expandKey, el.open);
    }
    return state;
}

function wwTsbRestoreExpandState(root, state) {
    for (const el of root.querySelectorAll("#wwTpChannelGroups details[data-expand-key]")) {
        if (state.has(el.dataset.expandKey)) el.open = state.get(el.dataset.expandKey);
    }
}

// ---- Rendering -------------------------------------------------------------------------------------------------------
function wwTsbRender() {
    const host = document.getElementById("wwTpSidebarHost");
    const sidebar = document.getElementById("wwTpSidebar");
    if (!host || typeof wwHcgRenderSidebarHtml !== "function" || typeof wwSidebarRenderWithContext !== "function") return;
    wwTsb.stale = false;

    const scrollTop = sidebar ? sidebar.scrollTop : 0;
    const expandState = wwTsbCaptureExpandState(host, false);
    const sources = wwTsb.sources;

    let body;
    let paths = new Map();
    if (sources.length === 0) {
        body = '<p class="empty-state">No recordings loaded yet. Upload one from Recordings.</p>';
    } else {
        const rendered = wwSidebarRenderWithContext(WW_TSB_CONTEXT, () => wwHcgRenderSidebarHtml(sources));
        paths = rendered.paths;
        body =
            '<div class="ww-hcg-sticky-top">' +
            '<div class="search-row">' +
                '<input type="search" id="wwTpChannelSearch" placeholder="Search channels&hellip;" aria-label="Search channels">' +
                '<span id="wwTpChannelSearchCount"></span></div>' +
            '<div class="ww-hcg-actions">' +
                '<button type="button" class="ww-rd-filter-btn" data-hcg-expand="all">Expand all</button>' +
                '<button type="button" class="ww-rd-filter-btn" data-hcg-expand="none">Collapse all</button></div></div>' +
            '<div id="wwTpChannelGroups">' + rendered.html + '</div>' +
            '<p class="empty-state" id="wwTpChannelSearchEmpty" hidden>No channels match your search.</p>';
    }
    host.innerHTML =
        '<section class="panel" aria-labelledby="wwTpChannelsHeading">' +
        '<h2 id="wwTpChannelsHeading">Recordings <span id="wwTpRecordingsCountBadge" class="count-badge">(' + sources.length + ')</span></h2>' +
        '<div id="wwTpChannelsPanel">' + body + '</div></section>';

    if (sources.length > 0) {
        wwTsbRestoreExpandState(host, expandState);
        // A recording that moved to another date / substation (a timestamp interpretation) stays reachable: its new groups
        // are opened once. Unrelated groups keep the engineer's state.
        for (const [sourceId, path] of paths) {
            const previous = wwTsb.paths.get(sourceId);
            if (previous && (previous[0] !== path[0] || previous[1] !== path[1])) {
                for (const key of path) {
                    const el = host.querySelector('#wwTpChannelGroups details[data-expand-key="' + CSS.escape(key) + '"]');
                    if (el) el.open = true;
                }
            }
        }
        wwTsbBindTree();
        wwTsbSyncActiveState();
    }
    wwTsb.paths = paths;
    if (sidebar) sidebar.scrollTop = scrollTop;
}

// ---- Active state (drawn from the adapter; never stored here) ------------------------------------------------------------
function wwTsbSyncActiveState() {
    const groups = document.getElementById("wwTpChannelGroups");
    if (!groups) return;
    for (const row of groups.querySelectorAll("tr.channel-row--toggle")) {
        const kind = row.dataset.channelKind;
        const active = !!wwTsb.adapter.isActive(kind, row.dataset.sourceId, row.dataset.channelName);
        const displayName = kind === "digital" ? row.dataset.channelName
            : kind === "calculated" ? row.dataset.displayName || row.dataset.channelName      // the shared renderer wrote the calculated channel's own display text
            : wwChannelDisplayName(row.dataset.sourceId, row.dataset.channelName);
        const label = WW_TSB_CONTEXT.rowLabel(active, displayName);
        row.classList.toggle("channel-row--hidden", !active);
        row.setAttribute("aria-pressed", String(active));
        row.setAttribute("aria-label", label);
        row.title = label;
    }
    // Show all / Hide all is derived from the rows, exactly like the Waveform's: "Hide all" only when every row of the group is active.
    for (const button of groups.querySelectorAll(".group-toggle-btn")) {
        const rows = wwTsbGroupRows(button);
        const allActive = rows.length > 0 && rows.every((row) => row.getAttribute("aria-pressed") === "true");
        const label = (allActive ? "Hide all " : "Show all ") + button.dataset.groupLabel + " channels";
        button.textContent = allActive ? "Hide all" : "Show all";
        button.setAttribute("aria-pressed", String(allActive));
        button.setAttribute("aria-label", label);
        button.title = label;
    }
}

// A channel's display name or colour changed. The shared refresh path (wwRefreshChannelSidebarRow) looks the row up in the whole
// document and so only ever finds the Waveform's; this redraws the same row's name cell in the Table tree, in the Table context.
// `channel` is the channel's full definition (the catalogue's), so the redrawn cell shows exactly what a full render shows, including
// the engineering quantity; without it the row's own unit is used.
function wwTsbRefreshChannelRow(sourceId, channelName, channel) {
    const row = document.querySelector('#wwTpChannelGroups tr.channel-row--toggle[data-channel-kind="analog"][data-source-id="' +
        CSS.escape(sourceId) + '"][data-channel-name="' + CSS.escape(channelName) + '"]');
    const cell = row && row.querySelector(".channel-name-cell");
    if (!cell) return;
    cell.outerHTML = wwSidebarRenderWithContext(WW_TSB_CONTEXT, () =>
        analogChannelNameCellHtml({ source_id: sourceId }, { ...(channel || { name: channelName, unit: row.dataset.unit }), ...wwSourceCalibrationFields(sourceId, channelName) }));
    wwTsbSyncActiveState();
}

function wwTsbGroupRows(button) {
    const subgroup = button.closest("details.channel-subgroup");
    return subgroup ? Array.from(subgroup.querySelectorAll("tr.channel-row--toggle")) : [];
}

function wwTsbChange(row, active) {
    return { kind: row.dataset.channelKind, sourceId: row.dataset.sourceId, channelName: row.dataset.channelName, active };
}

// Hand a batch of changes to the adapter, then redraw from it. An adapter that is asynchronous or throws can never leave the tree
// showing a state the adapter does not hold: the redraw always reads the adapter back.
function wwTsbApply(changes) {
    if (changes.length === 0) return;
    let result;
    try {
        result = wwTsb.adapter.setActive(changes);
    } catch (error) {
        console.error("Table sidebar selection adapter failed", error);
    }
    wwTsbSyncActiveState();
    if (result && typeof result.then === "function") result.then(wwTsbSyncActiveState, wwTsbSyncActiveState);
}

// ---- Interaction binding (the tree is re-created on every render, so these never stack) ----------------------------------
function wwTsbBindTree() {
    const groups = document.getElementById("wwTpChannelGroups");
    if (!groups) return;

    groups.addEventListener("click", (event) => {
        const groupButton = event.target.closest(".group-toggle-btn");
        if (groupButton) {
            // The button sits inside a <summary>: without this the native <details> would also toggle from the same click.
            event.preventDefault();
            event.stopPropagation();
            const rows = wwTsbGroupRows(groupButton);
            const allActive = rows.length > 0 && rows.every((row) => row.getAttribute("aria-pressed") === "true");
            wwTsbApply(allActive ? rows.map((row) => wwTsbChange(row, false))
                : rows.filter((row) => row.getAttribute("aria-pressed") !== "true").map((row) => wwTsbChange(row, true)));
            return;
        }
        const row = event.target.closest("tr.channel-row--toggle");
        if (row) wwTsbApply([wwTsbChange(row, row.getAttribute("aria-pressed") !== "true")]);
    });
    groups.addEventListener("keydown", (event) => {
        if (event.key !== "Enter" && event.key !== " ") return;
        const row = event.target.closest("tr.channel-row--toggle");
        if (!row || event.target !== row) return;
        event.preventDefault();
        wwTsbApply([wwTsbChange(row, row.getAttribute("aria-pressed") !== "true")]);
    });

    wwTsbBindSearch();
}

// Channel search over the rows already rendered (client-side, no requests). Same behaviour as the Waveform sidebar's: a level with a
// match is forced open, a level without one is hidden, and clearing the search restores the open / closed state it began from.
function wwTsbBindSearch() {
    const input = document.getElementById("wwTpChannelSearch");
    const countEl = document.getElementById("wwTpChannelSearchCount");
    const emptyEl = document.getElementById("wwTpChannelSearchEmpty");
    const groupsEl = document.getElementById("wwTpChannelGroups");
    const scroller = document.getElementById("wwTpSidebar");
    if (!input || !countEl || !emptyEl || !groupsEl) return;

    const rows = Array.from(groupsEl.querySelectorAll("tr[data-search]"));
    const levels = ["details.channel-subgroup", "details.channel-group", "details.source-recording", "details.ww-hcg-group"]
        .map((selector) => Array.from(groupsEl.querySelectorAll(selector)));
    const totalCount = rows.length;
    let preSearchState = null;
    let preSearchScroll = 0;

    function applyFilter(query) {
        const q = query.trim().toLowerCase();
        if (!q) {
            for (const row of rows) row.hidden = false;
            for (const level of levels) for (const el of level) el.hidden = false;
            if (preSearchState) {
                wwTsbRestoreExpandState(document.getElementById("wwTpSidebarHost"), preSearchState);
                if (scroller) scroller.scrollTop = preSearchScroll;
                preSearchState = null;
            }
            countEl.textContent = "";
            emptyEl.hidden = true;
            return;
        }
        if (!preSearchState) {
            preSearchState = wwTsbCaptureExpandState(document.getElementById("wwTpSidebarHost"), true);
            preSearchScroll = scroller ? scroller.scrollTop : 0;
        }
        let visibleCount = 0;
        for (const row of rows) {
            const match = row.dataset.search.includes(q);
            row.hidden = !match;
            if (match) visibleCount++;
        }
        for (const level of levels) {
            for (const el of level) {
                const hasMatch = el.querySelectorAll("tr[data-search]:not([hidden])").length > 0;
                el.hidden = !hasMatch;
                if (hasMatch) el.open = true;
            }
        }
        if (scroller) scroller.scrollTop = 0;
        countEl.textContent = visibleCount + " of " + totalCount + " channels";
        emptyEl.hidden = visibleCount !== 0;
    }
    input.addEventListener("input", () => applyFilter(input.value));
}

// ---- Responsive drawer (DEC-031): the application's one mechanism, extended to this page ------------------------------------
// Below 900 px the shared shell turns the page's left panel into a reopenable overlay drawer opened by the global header's
// "Sources" button. The CSS for that lives in table-page.css (same rules as #workspaceRow / #pageEventReconstruction); the shared
// helpers shellSetSidebarDrawerOpen() / shellSidebarDrawerRowEl() already resolve this page's row. This block supplies only the
// pieces that are page-local: the toggle button's visibility, closing on leave, the backdrop, and the persisted desktop width.
(function wwTsbInit() {
    const page = document.getElementById("pageTable");
    const host = document.getElementById("wwTpSidebarHost");
    const sidebar = document.getElementById("wwTpSidebar");
    if (!page || !host || !sidebar) return;   // a stale cached index.html without the page markup: do nothing, never throw

    // Expand all / Collapse all: one delegated handler on the stable host (the buttons are re-created with each render).
    host.addEventListener("click", (event) => {
        const button = event.target.closest("[data-hcg-expand]");
        if (!button) return;
        const open = button.dataset.hcgExpand === "all";
        for (const group of host.querySelectorAll("#wwTpChannelGroups details.ww-hcg-group, #wwTpChannelGroups details.source-recording")) {
            if (!group.hidden) group.open = open;
        }
    });

    const backdrop = document.getElementById("wwTpSidebarBackdrop");
    if (backdrop) backdrop.addEventListener("click", () => shellSetSidebarDrawerOpen(false));

    // shellSetCurrentPage() shows / hides #pageTable and then hides the "Sources" button for any page that is not Waveform or Event
    // Reconstruction. Observing the page's own `hidden` attribute (a microtask, so it runs after that call) lets this page offer the
    // button while it is showing, and close its drawer when it is left, without editing the shared page switch.
    new MutationObserver(() => {
        const toggle = document.getElementById("shellSidebarToggleBtn");
        if (page.hidden) {
            page.classList.remove("shell-sidebar-open");
            return;
        }
        if (toggle) toggle.style.display = "";
        if (wwTsb.stale) wwTsbRenderSafely();
    }).observe(page, { attributes: true, attributeFilter: ["hidden"] });

    // The persisted desktop width must not govern the drawer (it would be a viewport-overflowing overlay on a narrow screen), and
    // an open drawer must not survive a resize back to the wide layout. Same reasoning as shellSyncSidebarWidthForBreakpoint().
    const breakpoint = window.matchMedia("(max-width: 900px)");
    function syncForBreakpoint(isDrawerMode, changed) {
        if (isDrawerMode) {
            sidebar.style.width = "";
        } else {
            page.classList.remove("shell-sidebar-open");
            if (changed && typeof wwTp !== "undefined" && wwTp.sidebarSplit) wwTp.sidebarSplit.setWidth(wwTp.sidebarSplit.getWidth());
        }
    }
    syncForBreakpoint(breakpoint.matches, false);
    breakpoint.addEventListener("change", (event) => syncForBreakpoint(event.matches, true));
})();

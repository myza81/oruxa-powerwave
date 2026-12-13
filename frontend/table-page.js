// Standalone Table page (Table Page Redesign, Slice S1): page shell, navigation entry and page-local state boundary.
//
// A classic script (no module system, no build step) loaded by index.html IMMEDIATELY AFTER its main inline script, so the
// shared shell helpers it uses -- shellSetCurrentPage(), shellCreateHorizontalSplit() and the SHELL_WORKSPACE_SIDEBAR_*
// limits -- are already declared. index.html keeps only the page markup, the two asset tags and the lifecycle hooks in
// shellSetCurrentPage(); everything Table-page-specific lives here and in table-page.css.
//
// S1 scope, deliberately small: the shell and its layout. There is NO channel activation, no data retrieval, no sample
// rendering, no time filtering, no synchronisation and no export here -- those are later slices, and the toolbar controls
// that belong to them are rendered disabled in the markup. This file never reads or writes the Waveform's `ww` state, the
// signal catalogue or any recording data: the page is a standalone, hide/show page like Event Reconstruction.
//
// Exposure (Legacy Table Retirement, DEC-221 Amendment 45): this is the ONLY standalone Table page. The legacy Table sub-view of the Waveform page
// (#viewTable, wwTable*) and its Main Sidebar Menu entry were retired by LTR-2, so a closed release gate shows NO Table entry at all -- it never
// restores the legacy page. The page and its navigation entry exist only while the one release gate below is open.

// Release gate -- the ONE effective exposure gate for the Table page, retained until the D-6 production requirements are met. `featureFlags.tablePageDefault === true`
// is emitted into config.js by the container entrypoint from TABLE_PAGE_DEFAULT_ENABLED, only for ENVIRONMENT=development (the DEV overlay, compose.dev.yaml, is the only
// place that sets it; any other environment that carries the variable refuses to start). The flag keeps its name for configuration continuity. It is closed in every
// other environment and is deliberately NOT readable from the page URL or from any other flag. This is a frontend EXPOSURE control only, not an API security boundary:
// the Table endpoints are not gated by it. Fails closed: a missing config, a missing flag or anything but `true` is closed.
function wwTpPageExposed() {
    const flags = window.POWERWAVE_CONFIG && window.POWERWAVE_CONFIG.featureFlags;
    return !!flags && flags.tablePageDefault === true;
}

// Page-local state boundary. S1 holds only what the shell itself needs; the later-slice state (active channels, column
// order and widths, applied time range, synchronisation mode, scroll positions, retrieval and render caches) is added by
// the slice that implements it. Nothing here is shared with Waveform state, and nothing is persisted by this script.
const wwTp = {
    exposed: false,          // the release gate was open when the page loaded
    entered: false,          // true once the page has been shown at least once (the DOM is created once and only hidden after)
    sidebarSplit: null,      // the shared split helper's handle for the sidebar region width
    layoutObserver: null,
};

const WW_TP_SIDEBAR_WIDTH_STORAGE_KEY = "powerwave.shell.tableSidebarWidth";

// Number of displayed tables = the .ww-tp-table children of the workspace. Mirrored as data-table-count so the CSS can pick
// the one-table / empty-state rules without :has() or JavaScript height arithmetic. Re-run by a childList observer, so a
// later slice only appends / removes tables.
function wwTpSyncLayoutState() {
    const workspace = document.getElementById("wwTpWorkspace");
    if (!workspace) return;
    const count = workspace.querySelectorAll(":scope > .ww-tp-table:not([hidden])").length;   // an independent table a synchronised group replaces is hidden, not displayed
    if (workspace.getAttribute("data-table-count") !== String(count)) workspace.setAttribute("data-table-count", String(count));
}

// Called by shellSetCurrentPage() each time the page is entered. Cheap and idempotent: the page is hidden, never
// destroyed, so re-entering rebuilds nothing and refetches nothing.
function wwTpOnPageEntered() {
    wwTp.entered = true;
    wwTpSyncLayoutState();
    if (typeof wwTpTimeRefreshAll === "function") wwTpTimeRefreshAll();   // the display timezone may have changed while the page was away
    if (typeof wwTpSyncOnPageEntered === "function") wwTpSyncOnPageEntered();   // reconcile the workspace and prepare whatever became pending while Table was hidden (S5b closure, B-C5)
}

// The "Table" entry of the Main Sidebar Menu. It is CREATED here, only while the release gate is open, so with the gate closed -- every environment but DEV -- the
// application's DOM has no Table entry at all (the nav-order contracts of the other pages see nothing). It reuses the shared nav-item markup and the shared icon
// registry, and sits immediately after Event Reconstruction -- where the Table entry has always been. Returns null (creating nothing) if its anchor is missing, e.g. a
// stale cached index.html.
function wwTpCreateNavEntry() {
    const anchor = document.getElementById("mainNavEventReconstructionBtn");
    if (!anchor || document.getElementById("mainNavTablePageBtn")) return null;
    const button = document.createElement("button");
    button.type = "button";
    button.className = "shell-nav-item";
    button.id = "mainNavTablePageBtn";
    button.title = "Table";
    const icon = document.createElement("span");
    icon.className = "shell-nav-icon";
    icon.setAttribute("data-ww-icon", "PAGE_TABLE");
    const label = document.createElement("span");
    label.className = "shell-nav-label";
    label.textContent = "Table";
    button.append(icon, label);
    anchor.after(button);
    wwSetToolIcon(icon, "PAGE_TABLE");
    return button;
}

(function wwTpInit() {
    const workspace = document.getElementById("wwTpWorkspace");
    if (!workspace) return;   // a stale cached index.html without the page markup: do nothing, never throw

    wwTp.exposed = wwTpPageExposed();
    if (wwTp.exposed) {
        const navButton = wwTpCreateNavEntry();
        if (navButton) navButton.addEventListener("click", () => shellSetCurrentPage("table-page"));
    }

    wwTpSyncLayoutState();
    wwTp.layoutObserver = new MutationObserver(wwTpSyncLayoutState);
    wwTp.layoutObserver.observe(workspace, { childList: true });

    // Sidebar width: the same reusable helper and limits as the Waveform and Event Reconstruction sidebars, with its own
    // remembered width. The tables workspace is a flex:1 sibling, so it keeps the remaining width with no onResize work.
    wwTp.sidebarSplit = shellCreateHorizontalSplit({
        handleEl: document.getElementById("wwTpSplitHandle"),
        panelEl: document.getElementById("wwTpSidebar"),
        min: SHELL_WORKSPACE_SIDEBAR_MIN_WIDTH,
        max: SHELL_WORKSPACE_SIDEBAR_MAX_WIDTH,
        defaultWidth: SHELL_WORKSPACE_SIDEBAR_DEFAULT_WIDTH,
        storageKey: WW_TP_SIDEBAR_WIDTH_STORAGE_KEY,
    });
})();

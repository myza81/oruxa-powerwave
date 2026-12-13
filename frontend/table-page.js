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
// Transitional exposure (owner decision O-6): the page is reachable only through a development-stage "Table (preview)"
// navigation entry, which stays hidden unless the release gate below is on. The existing Table sub-view of the Waveform
// page (#viewTable, wwTable*) and its Main Sidebar Menu entry (#mainNavTableBtn) are untouched.

// Release gate. Closed by default in every environment: no deployment emits the flag, so normal users see no change.
// Open for a development / UAT session either by `featureFlags.tablePage === true` in config.js or by `?tablePage=1`
// on the page URL (read once at load; nothing is persisted). Retired together with the preview entry when the standalone
// page replaces the legacy Table sub-view.
function wwTpPreviewEnabled() {
    const flags = window.POWERWAVE_CONFIG && window.POWERWAVE_CONFIG.featureFlags;
    if (flags && flags.tablePage === true) return true;
    if (wwTpDefaultEnabled()) return true;
    try {
        return new URLSearchParams(window.location.search).get("tablePage") === "1";
    } catch (error) {
        return false;
    }
}

// Page-local state boundary. S1 holds only what the shell itself needs; the later-slice state (active channels, column
// order and widths, applied time range, synchronisation mode, scroll positions, retrieval and render caches) is added by
// the slice that implements it. Nothing here is shared with Waveform state, and nothing is persisted by this script.
const wwTp = {
    previewEnabled: false,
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

// DEV default (Table Page Redesign S9-2, owner decision D-2). `featureFlags.tablePageDefault === true` is emitted into config.js by the container
// entrypoint only for ENVIRONMENT=development (the DEV overlay sets TABLE_PAGE_DEFAULT_ENABLED; any other environment that carries the variable refuses to
// start), so it is closed everywhere else and is deliberately NOT readable from the page URL. When open, the main "Table" entry opens this page and the legacy
// Table remains one click away as "Table (legacy)"; the explicit `tablePage` flag / `?tablePage=1` keep their own behaviour ("Table (preview)" beside the
// legacy "Table") when this flag is closed.
function wwTpDefaultEnabled() {
    const flags = window.POWERWAVE_CONFIG && window.POWERWAVE_CONFIG.featureFlags;
    return !!flags && flags.tablePageDefault === true;
}

// The "Table (preview)" entry of the Main Sidebar Menu (Table Page Redesign S1, owner decision O-6), or -- in the DEV default mode -- the main "Table" entry.
// It is CREATED here, only while the release gate is on, so with the gate closed -- every environment but DEV -- the application's DOM is exactly what it was
// before (the nav-order contracts of the other pages see nothing). It reuses the shared nav-item markup and the shared icon registry. Preview mode: it sits
// immediately after the legacy Table entry, which it never replaces. Default mode: it sits immediately BEFORE it, takes the label "Table", and the existing
// legacy entry (same id, same behaviour, same highlight logic) is relabelled "Table (legacy)" -- the fallback for comparison and rollback.
function wwTpCreateNavEntry(asDefault) {
    const legacy = document.getElementById("mainNavTableBtn");
    if (!legacy || document.getElementById("mainNavTablePageBtn")) return null;
    const name = asDefault ? "Table" : "Table (preview)";
    const button = document.createElement("button");
    button.type = "button";
    button.className = "shell-nav-item";
    button.id = "mainNavTablePageBtn";
    button.title = name;
    const icon = document.createElement("span");
    icon.className = "shell-nav-icon";
    icon.setAttribute("data-ww-icon", "PAGE_TABLE");
    const label = document.createElement("span");
    label.className = "shell-nav-label";
    label.textContent = name;
    button.append(icon, label);
    if (asDefault) {
        legacy.before(button);
        legacy.title = "Table (legacy)";
        const legacyLabel = legacy.querySelector(".shell-nav-label");
        if (legacyLabel) legacyLabel.textContent = "Table (legacy)";
    } else {
        legacy.after(button);
    }
    wwSetToolIcon(icon, "PAGE_TABLE");
    return button;
}

(function wwTpInit() {
    const workspace = document.getElementById("wwTpWorkspace");
    if (!workspace) return;   // a stale cached index.html without the page markup: do nothing, never throw

    wwTp.previewEnabled = wwTpPreviewEnabled();
    if (wwTp.previewEnabled) {
        const navButton = wwTpCreateNavEntry(wwTpDefaultEnabled());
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

// Layer 1 view selector: New Calculation / Saved Channels. Presentation state only; it owns no calculation, selection or waveform state.
// The default view is chosen from the number of saved channels until the engineer chooses a view (or otherwise interacts with Layer 1);
// the choice is then kept until the workspace is reset.
(() => {
    'use strict';
    if (window.wwCcViews) return;
    const page = document.getElementById('pageCalculatedChannels');
    const foundation = document.getElementById('wwCcFoundation');
    const tabs = document.getElementById('wwCcViewTabs');
    const newView = document.getElementById('wwCcNewView');
    const savedView = document.getElementById('wwCcSavedView');
    const savedCount = document.getElementById('wwCcViewSavedCount');
    const panels = { new: newView, saved: savedView };
    // A hidden (display:none) list forgets its scroll position: remember each view's lists when it is hidden and restore them when it returns.
    const scrollers = { new: ['wwCcCategoryList', 'wwCcOperationsList'], saved: ['wwCcNavigatorList'] };
    const scrolled = new Map();
    const tabOf = view => tabs.querySelector('[data-cc-view="' + view + '"]');
    let view = 'new', explicit = false;
    const visible = () => !page.hidden && !foundation.hidden;

    function show(next, { explicitly = true } = {}) {
        if (!panels[next]) return false;
        if (explicitly) explicit = true;
        if (next !== view) {
            for (const id of scrollers[view]) scrolled.set(id, document.getElementById(id).scrollTop);
            view = next;
            for (const [name, panel] of Object.entries(panels)) {
                panel.hidden = name !== next;
                const tab = tabOf(name);
                tab.setAttribute('aria-selected', String(name === next));
                tab.tabIndex = name === next ? 0 : -1;
            }
            if (visible()) for (const id of scrollers[next]) document.getElementById(id).scrollTop = scrolled.get(id) || 0;
            foundation.dataset.view = next;
            foundation.dispatchEvent(new CustomEvent('ww-cc-view-change', { bubbles: true, detail: { view: next } }));
        }
        return true;
    }
    // Entry default: Saved Channels when there are saved channels, New Calculation otherwise. Never overrides a choice the engineer made.
    function applyDefault() {
        if (explicit) return;
        show(wwCcNavigator.count > 0 ? 'saved' : 'new', { explicitly: false });
    }
    function syncCount() {
        savedCount.textContent = String(wwCcNavigator.count);
        if (visible()) applyDefault();
    }
    tabs.addEventListener('click', event => {
        const tab = event.target.closest('[data-cc-view]');
        if (tab) show(tab.dataset.ccView);
    });
    tabs.addEventListener('keydown', event => {
        const names = Object.keys(panels);
        const at = names.indexOf(view);
        const next = { ArrowLeft: names[(at + names.length - 1) % names.length], ArrowRight: names[(at + 1) % names.length], Home: names[0], End: names[names.length - 1] }[event.key];
        if (!next) return;
        event.preventDefault();
        show(next);
        tabOf(next).focus();
    });
    // Any input inside Layer 1 is the engineer taking over: the automatic default no longer moves the view.
    foundation.addEventListener('pointerdown', () => { explicit = true; }, true);
    foundation.addEventListener('keydown', () => { explicit = true; }, true);
    // Empty state action and similar in-page requests.
    foundation.addEventListener('click', event => {
        if (event.target.closest('[data-cc-new-calculation]')) { show('new'); tabOf('new').focus(); }
    });
    document.getElementById('wwCcNavigatorList').addEventListener('ww-cc-navigator-count', syncCount);
    wwSignalCatalogueSubscribe(event => {
        if (event.type !== 'reset') return;
        explicit = false;
        syncCount();
    });
    new MutationObserver(() => { if (visible()) applyDefault(); })
        .observe(page, { attributes: true, attributeFilter: ['hidden'] });
    window.wwCcViews = Object.freeze({
        get view() { return view; },
        show(next) { return show(next); },
        focusTab() { tabOf(view).focus({ preventScroll: true }); },
    });
    syncCount();
    applyDefault();
})();

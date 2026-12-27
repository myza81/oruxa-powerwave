// Layer 1, New Calculation view: a category navigator (left card) and the operation grid (right card). WW_CC_OPERATIONS remains the sole
// operation authority; this module adds only the category grouping and the one-line descriptions, and no arity, eligibility or calculation
// rule. Choosing an operation launches its configuration directly (no select-then-Configure step).
(() => {
    'use strict';
    if (window.wwCcOperations) return;
    // Presentation grouping only. No engineering identity is combined: the six power operations and the dedicated L-L stay distinct.
    const categories = [
        { id: 'basic', label: 'Basic Operations', operations: ['reverse_polarity', 'absolute_value', 'multiply_constant', 'addition', 'subtraction'] },
        { id: 'signal', label: 'Signal Processing', operations: ['rms', 'rocof'] },
        { id: 'voltage', label: 'Voltage', operations: ['line_to_line_voltage'] },
        { id: 'single_phase_power', label: 'Single-phase Power', operations: ['active_power', 'reactive_power', 'apparent_power'] },
        { id: 'three_phase_power', label: 'Three-phase Power', operations: ['three_phase_active_power', 'three_phase_reactive_power', 'three_phase_apparent_power'] },
    ];
    const ALL = { id: 'all', label: 'All Operations' };
    // One icon per category, from the shared registry (WW_TOOL_ICONS). The operation symbols stay beside the operation names.
    const categoryIcons = Object.freeze({ all: 'CC_CATEGORY_ALL', basic: 'CC_CATEGORY_BASIC', signal: 'CC_CATEGORY_SIGNAL', voltage: 'CC_CATEGORY_VOLTAGE',
        single_phase_power: 'CC_CATEGORY_SINGLE_PHASE_POWER', three_phase_power: 'CC_CATEGORY_THREE_PHASE_POWER' });
    const DEFAULT_CATEGORY = 'basic';
    // The fundamental-power definitions. The saved-channel information card shows the same words, so they live here once.
    const powerDefinitions = new Map([
        ['active_power', 'Real part of fundamental complex power.'],
        ['reactive_power', 'Imaginary part of fundamental complex power.'],
        ['apparent_power', 'Magnitude of fundamental complex power.'],
        ['three_phase_active_power', 'Real part of the summed fundamental complex powers.'],
        ['three_phase_reactive_power', 'Imaginary part of the summed fundamental complex powers.'],
        ['three_phase_apparent_power', 'Magnitude of the summed fundamental complex powers.'],
    ]);
    const descriptions = Object.freeze({
        reverse_polarity: 'Flip the sign of every sample.',
        absolute_value: 'Absolute value of every sample.',
        multiply_constant: 'Scale a channel by a constant.',
        addition: 'Sum of two or more channels.',
        subtraction: 'First channel minus the others, in order.',
        rms: 'True RMS over one cycle.',
        rocof: 'Rate of change of frequency, in Hz/s.',
        line_to_line_voltage: 'Phase-to-phase voltage of a bay.',
        ...Object.fromEntries(powerDefinitions),
    });
    const list = document.getElementById('wwCcOperationsList');
    const search = document.getElementById('wwCcOperationsSearch');
    const heading = document.getElementById('wwCcOperationsHeading');
    const categoryList = document.getElementById('wwCcCategoryList');
    const items = new Map();
    const categoryRows = new Map();
    let categoryId = DEFAULT_CATEGORY;
    let resetScrollPending = false;
    const available = id => Object.prototype.hasOwnProperty.call(WW_CC_OPERATIONS, id);
    const idsOf = category => category.id === 'all' ? categories.flatMap(c => c.operations).filter(available) : category.operations.filter(available);
    const categoryById = id => id === 'all' ? ALL : categories.find(c => c.id === id);
    const words = () => search.value.toLocaleLowerCase().trim().split(/\s+/).filter(Boolean);
    const categoryOf = id => categories.find(c => c.operations.includes(id));
    // The generic L-L symbol is fixed A/B/C wording (no bay is chosen yet), through the shared formatter; every other symbol is the
    // operation's own glyph. Native text (aria/title) never carries the rich markup.
    const symbolHtml = id => id === 'line_to_line_voltage' ? wwLineToLineFormulaHtml('AB') : escapeHtml(WW_CC_OPERATIONS[id].glyph || '');

    function itemNode(id) {
        let node = items.get(id);
        if (!node) {
            node = document.createElement('button');
            node.type = 'button';
            node.className = 'ww-cc-op';
            node.dataset.ccOperation = id;
            node.innerHTML = '<span class="ww-cc-op-head"><span class="ww-cc-op-name"></span><span class="ww-cc-op-symbol" aria-hidden="true"></span></span>' +
                '<span class="ww-cc-op-desc"></span><span class="ww-cc-op-chevron" aria-hidden="true">›</span>';
            node.querySelector('.ww-cc-op-name').textContent = WW_CC_OPERATIONS[id].label;
            node.querySelector('.ww-cc-op-symbol').innerHTML = symbolHtml(id);
            node.querySelector('.ww-cc-op-desc').textContent = descriptions[id] || '';
            items.set(id, node);
        }
        return node;
    }
    function categoryNode(category) {
        let node = categoryRows.get(category.id);
        if (!node) {
            node = document.createElement('div');
            node.className = 'ww-rd-recording-item ww-cc-category-row';
            node.dataset.ccCategory = category.id;
            node.tabIndex = 0;
            node.setAttribute('role', 'option');
            node.innerHTML = '<div class="ww-rd-recording-item-header"><span class="ww-icon ww-cc-category-icon" aria-hidden="true"></span><span class="ww-rd-recording-item-name ww-cc-category-name"></span><span class="ww-rd-recording-item-meta ww-cc-category-count"></span></div>';
            node.querySelector('.ww-rd-recording-item-name').textContent = category.label;
            wwSetToolIcon(node.querySelector('.ww-cc-category-icon'), categoryIcons[category.id]);
            categoryRows.set(category.id, node);
        }
        const count = idsOf(category).length;
        node.querySelector('.ww-cc-category-count').textContent = String(count);
        node.setAttribute('aria-label', category.label + ', ' + count + (count === 1 ? ' operation' : ' operations'));
        node.setAttribute('aria-selected', String(category.id === categoryId));
        return node;
    }
    function renderCategories() {
        const focus = document.activeElement;
        categoryList.replaceChildren(...[ALL, ...categories].map(categoryNode));
        if (focus && categoryList.contains(focus)) focus.focus({ preventScroll: true });
    }
    function renderOperations() {
        const terms = words();
        const category = categoryById(categoryId) || categoryById(DEFAULT_CATEGORY);
        const ids = terms.length
            ? idsOf(ALL).filter(id => terms.every(term => (WW_CC_OPERATIONS[id].label + ' ' + categoryOf(id).label + ' ' + (descriptions[id] || '')).toLocaleLowerCase().includes(term)))
            : idsOf(category);
        heading.textContent = terms.length ? 'Search results' : category.label;
        list.dataset.mode = terms.length ? 'search' : 'category';
        const focus = document.activeElement;
        if (!ids.length) {
            const empty = document.createElement('p');
            empty.className = 'ww-cc-foundation-note ww-cc-navigator-empty';
            empty.setAttribute('role', 'status');
            empty.textContent = 'No matching operations.';
            list.replaceChildren(empty);
        } else list.replaceChildren(...ids.map(itemNode));
        list.scrollTop = 0;
        if (focus && list.contains(focus)) focus.focus({ preventScroll: true });
    }
    function render() {
        renderCategories();
        renderOperations();
        if (resetScrollPending && list.getClientRects().length) resetScrollPending = false;
    }
    function chooseCategory(id) {
        if (!categoryById(id) || id === categoryId) return;
        categoryId = id;
        for (const [key, node] of categoryRows) node.setAttribute('aria-selected', String(key === id));
        renderOperations();
    }
    // The configuration launch contract: an identity-only event the Layer 2 editor consumes. No configuration or engineering state is copied here.
    function launch(id, node) {
        if (!available(id)) return false;
        node.dispatchEvent(new CustomEvent('ww-cc-configure-operation', { bubbles: true, cancelable: true, detail: { operationId: id } }));
        return true;
    }
    function step(nodes, current, key) {
        if (!nodes.length) return null;
        const at = nodes.indexOf(current);
        if (key === 'Home') return nodes[0];
        if (key === 'End') return nodes[nodes.length - 1];
        return nodes[Math.max(0, Math.min(nodes.length - 1, at + (key === 'ArrowDown' || key === 'ArrowRight' ? 1 : -1)))];
    }
    window.wwCcOperations = Object.freeze({
        get categoryId() { return categoryId; },
        get searchText() { return search.value; },
        powerDefinitions,
        // Return keyboard focus to the item that launched an editor, when it is still on screen.
        focusOperation(id) {
            const node = items.get(id);
            if (!node || !node.isConnected || !node.getClientRects().length) return false;
            node.focus({ preventScroll: true });
            return document.activeElement === node;
        },
    });
    search.addEventListener('input', renderOperations);
    categoryList.addEventListener('click', event => {
        const row = event.target.closest('[data-cc-category]');
        if (row) chooseCategory(row.dataset.ccCategory);
    });
    categoryList.addEventListener('keydown', event => {
        const row = event.target.closest('[data-cc-category]');
        if (!row) return;
        if (event.key === 'Enter' || event.key === ' ') { event.preventDefault(); chooseCategory(row.dataset.ccCategory); return; }
        if (['ArrowDown', 'ArrowUp', 'Home', 'End'].includes(event.key)) {
            const next = step([...categoryList.querySelectorAll('[data-cc-category]')], row, event.key);
            if (next) { event.preventDefault(); next.focus(); }
        }
    });
    list.addEventListener('click', event => {
        const node = event.target.closest('[data-cc-operation]');
        if (node) launch(node.dataset.ccOperation, node);
    });
    list.addEventListener('keydown', event => {
        const node = event.target.closest('[data-cc-operation]');
        if (!node || !['ArrowDown', 'ArrowUp', 'ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(event.key)) return;
        const next = step([...list.querySelectorAll('[data-cc-operation]')], node, event.key);
        if (next) { event.preventDefault(); next.focus(); }
    });
    wwSignalCatalogueSubscribe(event => {
        if (event.type !== 'reset') return;
        categoryId = DEFAULT_CATEGORY;
        search.value = '';
        resetScrollPending = true;
        render();
    });
    // A hidden scroll container can restore its old browser scroll position when revealed: consume a workspace reset only once visible.
    const page = document.getElementById('pageCalculatedChannels');
    const foundation = document.getElementById('wwCcFoundation');
    const visibility = new MutationObserver(() => { if (resetScrollPending && !page.hidden && !foundation.hidden && list.getClientRects().length) { list.scrollTop = 0; resetScrollPending = false; } });
    visibility.observe(page, { attributes: true, attributeFilter: ['hidden'] });
    visibility.observe(foundation, { attributes: true, attributeFilter: ['hidden'] });
    visibility.observe(document.getElementById('wwCcNewView'), { attributes: true, attributeFilter: ['hidden'] });
    render();
})();

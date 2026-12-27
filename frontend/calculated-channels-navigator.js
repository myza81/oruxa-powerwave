// Slice 1B: a derived navigation view of the shared catalogue, never a signal registry.
(() => {
    'use strict';
    const list = document.getElementById('wwCcNavigatorList');
    const search = document.getElementById('wwCcNavigatorSearch');
    const sort = document.getElementById('wwCcNavigatorSort');
    const filters = document.getElementById('wwCcNavigatorFilters');
    const count = document.getElementById('wwCcNavigatorCount');
    const expanded = new Map();
    const searchExpanded = new Map();
    const rowNodes = new Map();
    const groupNodes = new Map();
    const collator = new Intl.Collator(undefined, { sensitivity: 'base', numeric: true });
    let projection = new Map();
    let selectedId = null;
    let filter = 'All';
    let structuralDirty = true;
    let scheduled = false;
    let visibleGroups = [];
    let announcedCount = -1;

    // Completeness here is only a browsing property. Backend dependency validation
    // and channel validity remain authoritative and are never written by this view.
    function projectSources(signals) {
        const definitions = new Map();
        const raw = new Set();
        for (const signal of signals) {
            if (signal.origin === 'calculated') definitions.set(signal.calculatedChannelId, signal.definition);
            else if (signal.signalType === 'analog') raw.add(signal.channelKey);
        }
        const resolved = new Map();
        const visiting = new Set();
        const frame = id => {
            const definition = definitions.get(id);
            const inputs = Array.isArray(definition.inputs) ? definition.inputs : [];
            return { id, definition, inputs, next: 0, sources: new Set(), complete: inputs.length > 0 };
        };
        const merge = (parent, child) => {
            parent.complete = parent.complete && child.complete;
            for (const id of child.sources) parent.sources.add(id);
        };
        // Iterative postorder with memoization: shared chains are visited once,
        // cycles stay unresolved, and deep malformed chains cannot exhaust the stack.
        for (const id of definitions.keys()) {
            if (resolved.has(id)) continue;
            const stack = [frame(id)];
            visiting.add(id);
            while (stack.length) {
                const current = stack[stack.length - 1];
                if (current.next < current.inputs.length) {
                    const ref = current.inputs[current.next++];
                    if (ref && ref.kind === 'source' && typeof ref.source_id === 'string' && typeof ref.channel_name === 'string') {
                        if (ww.sourceChannelsData.has(ref.source_id) && raw.has(wwChannelKey(ref.source_id, ref.channel_name))) current.sources.add(ref.source_id);
                        else current.complete = false;
                    } else if (ref && ref.kind === 'calculated' && typeof ref.calculated_channel_id === 'string') {
                        const childId = ref.calculated_channel_id;
                        if (!definitions.has(childId) || visiting.has(childId)) current.complete = false;
                        else if (resolved.has(childId)) merge(current, resolved.get(childId));
                        else { visiting.add(childId); stack.push(frame(childId)); }
                    } else current.complete = false;
                } else {
                    current.complete = current.complete && current.sources.size > 0;
                    resolved.set(current.id, current);
                    visiting.delete(current.id);
                    stack.pop();
                    if (stack.length) merge(stack[stack.length - 1], current);
                }
            }
        }
        return resolved;
    }

    function select(id) {
        if (selectedId === id) return;
        const previous = rowNodes.get(selectedId);
        if (previous) previous.setAttribute('aria-selected', 'false');
        selectedId = id;
        const next = rowNodes.get(id);
        if (next) next.setAttribute('aria-selected', 'true');
        // Future inspection consumers can read the ID or subscribe to this event.
        // It intentionally carries no copied domain metadata and performs no fetch.
        list.dispatchEvent(new CustomEvent('ww-cc-selection-change', { bubbles: true, detail: { calculatedChannelId: id } }));
    }
    window.wwCcNavigator = Object.freeze({
        get selectedId() { return selectedId; },
        // Number of saved calculated channels (the projection this navigator draws): the Saved Channels view label reads this, never a second count.
        get count() { return projection.size; },
        // Slice 2F: select a saved channel (the one just created) by id; only an id the shared mirror holds, and the same selection event a click raises.
        select(id) { if (typeof id === 'string' && ww.calculatedChannels.has(id)) select(id); },
        // Read-only view of this same cached projection, not another graph.
        provenance(id) {
            const row = projection.get(id);
            return row ? Object.freeze({ sourceIds: Object.freeze([...row.sources]), complete: row.complete }) : null;
        },
    });

    function recordingName(id) {
        const data = ww.sourceChannelsData.get(id);
        return data ? recordingDisplayName(data.source) : 'Unknown recording';
    }
    function groupKey(row) {
        if (!row.complete) return 'unresolved';
        return row.sources.size > 1 ? 'multiple' : 'recording:' + row.sources.values().next().value;
    }
    function groupName(key, row) {
        return key === 'unresolved' ? 'Unresolved Sources' : key === 'multiple' ? 'Multiple Sources' : recordingName(row.sources.values().next().value);
    }
    function bucket(calc) {
        // Broad classifications and axis quantities come from the backend. No
        // unit/name inference, operation-based classification or eligibility rules.
        if (['Voltage', 'Current', 'Power'].includes(calc.engineering_type)) return calc.engineering_type;
        if (['Active Power', 'Reactive Power', 'Apparent Power'].includes(calc.display_axis_quantity)) return 'Power';
        return 'Other';
    }
    function rowNode(row, label, quantity) {
        const calc = row.definition;
        let node = rowNodes.get(row.id);
        if (!node) {
            node = document.createElement('div');
            node.className = 'ww-rd-recording-item ww-cc-navigator-row';
            node.dataset.calculatedId = row.id;
            node.tabIndex = 0;
            node.setAttribute('role', 'option');
            node.innerHTML = '<div class="ww-rd-recording-item-header"><span class="ww-rd-recording-item-name"></span><span class="ww-rd-recording-item-meta ww-cc-navigator-unit"></span></div><span class="ww-rd-recording-item-meta ww-cc-navigator-quantity"></span>';
            rowNodes.set(row.id, node);
        }
        const name = node.querySelector('.ww-rd-recording-item-name');
        const html = wwCalculatedChannelNameHtml(calc);
        if (name.innerHTML !== html) name.innerHTML = html;
        // Native title/aria-label cannot render rich electrical notation; the
        // shared plain display resolver supplies concatenated notation there.
        name.title = label;
        node.setAttribute('aria-label', [label, quantity, calc.unit || 'Unit unavailable'].join(', '));
        node.setAttribute('aria-selected', String(selectedId === row.id));
        const unit = node.querySelector('.ww-cc-navigator-unit');
        unit.textContent = calc.unit || '—';
        unit.title = calc.unit || 'Unit unavailable';
        node.querySelector('.ww-cc-navigator-quantity').textContent = quantity;
        return node;
    }
    function groupNode(key, name) {
        let group = groupNodes.get(key);
        if (!group) {
            group = document.createElement('section');
            group.className = 'ww-cc-navigator-group';
            group.dataset.recordingKey = key;
            group.innerHTML = '<button type="button" class="ww-rd-group-item ww-cc-navigator-group-header"><span class="ww-cc-navigator-arrow" aria-hidden="true"></span><span class="ww-rd-group-name"></span><span class="ww-rd-sort-label ww-cc-navigator-group-count"></span></button><div role="listbox" aria-multiselectable="false"></div>';
            groupNodes.set(key, group);
        }
        group.querySelector('.ww-rd-group-name').textContent = name;
        group.querySelector('.ww-rd-group-name').title = name;
        group.querySelector('[role="listbox"]').setAttribute('aria-label', name);
        if (key === 'unresolved') group.querySelector('button').title = 'Original source recordings could not be fully resolved: a source, channel or dependency is missing, malformed or cyclic. Existing calculations are unchanged.';
        return group;
    }
    function render() {
        scheduled = false;
        if (structuralDirty) {
            projection = projectSources(wwSignalCatalogueList());
            structuralDirty = false;
            if (selectedId && !projection.has(selectedId)) select(null);
            for (const id of rowNodes.keys()) if (!projection.has(id)) rowNodes.delete(id);
        }
        const words = search.value.toLocaleLowerCase().trim().split(/\s+/).filter(Boolean);
        const groups = new Map();
        let matches = 0;
        for (const row of projection.values()) {
            const calc = row.definition;
            const key = groupKey(row);
            const name = groupName(key, row);
            if (!expanded.has(key)) expanded.set(key, true);
            if (!groups.has(key)) groups.set(key, { key, name, total: 0, rows: [] });
            const group = groups.get(key);
            group.total++;
            const label = wwCalculatedChannelDisplayText(calc);
            const quantity = calc.display_axis_quantity || calc.engineering_type || 'Quantity unavailable';
            const operation = WW_CC_OPERATIONS[calc.operation];
            const haystack = [label, calc.name, name, ...Array.from(row.sources, recordingName), quantity, calc.unit, operation ? operation.label : calc.operation].join(' ').toLocaleLowerCase();
            if ((filter === 'All' || bucket(calc) === filter) && words.every(word => haystack.includes(word))) {
                group.rows.push({ row, label, quantity }); matches++;
            }
        }
        for (const key of groupNodes.keys()) if (!groups.has(key)) { groupNodes.delete(key); expanded.delete(key); }
        const ordered = [...groups.values()].filter(group => group.rows.length).sort((a, b) => {
            const rank = key => key.startsWith('recording:') ? 0 : key === 'multiple' ? 1 : 2;
            return rank(a.key) - rank(b.key) || collator.compare(a.name, b.name) || (a.key < b.key ? -1 : 1);
        });
        visibleGroups = ordered.map(group => group.key);
        const focus = document.activeElement;
        const scrollTop = list.scrollTop;
        const fragment = document.createDocumentFragment();
        for (const group of ordered) {
            group.rows.sort((a, b) => (sort.value === 'name-desc' ? -1 : 1) * collator.compare(a.label, b.label) || (a.row.id < b.row.id ? -1 : 1));
            const node = groupNode(group.key, group.name);
            const open = words.length ? searchExpanded.get(group.key) !== false : expanded.get(group.key);
            node.querySelector('button').setAttribute('aria-expanded', String(open));
            node.querySelector('.ww-cc-navigator-arrow').textContent = open ? '▾' : '▸';
            node.querySelector('.ww-cc-navigator-group-count').textContent = group.rows.length === group.total ? String(group.total) : group.rows.length + ' / ' + group.total;
            const children = node.querySelector('[role="listbox"]');
            children.hidden = !open;
            children.replaceChildren(...group.rows.map(({row, label, quantity}) => rowNode(row, label, quantity)));
            fragment.append(node);
        }
        if (!ordered.length) {
            const empty = document.createElement('p');
            empty.className = 'ww-cc-foundation-note ww-cc-navigator-empty';
            if (projection.size) empty.textContent = 'No matching calculated channels.';
            else {
                // Nothing saved yet: the one useful next step is a New Calculation (handled by the view selector).
                empty.append('No calculated channels yet. ');
                const action = document.createElement('button');
                action.type = 'button';
                action.className = 'ww-rd-apply-btn';
                action.dataset.ccNewCalculation = '';
                action.textContent = 'New Calculation';
                empty.append(action);
            }
            fragment.append(empty);
        }
        list.replaceChildren(fragment);
        list.scrollTop = scrollTop;
        if (focus && list.contains(focus)) focus.focus({ preventScroll: true });
        count.textContent = matches + ' / ' + projection.size;
        count.setAttribute('aria-label', matches + ' of ' + projection.size + ' calculated channels');
        count.title = matches + ' matching / ' + projection.size + ' calculated channels';
        if (announcedCount !== projection.size) {
            announcedCount = projection.size;
            list.dispatchEvent(new CustomEvent('ww-cc-navigator-count', { bubbles: true, detail: { total: announcedCount } }));
        }
    }
    function schedule(structural) {
        structuralDirty = structuralDirty || structural;
        if (scheduled) return;
        scheduled = true;
        queueMicrotask(render);
    }
    search.addEventListener('input', () => { searchExpanded.clear(); render(); });
    sort.addEventListener('change', () => render());
    filters.addEventListener('click', event => {
        const button = event.target.closest('[data-filter]');
        if (!button) return;
        filter = button.dataset.filter;
        for (const item of filters.querySelectorAll('button')) item.setAttribute('aria-pressed', String(item === button));
        render();
    });
    for (const [id, value] of [['wwCcNavigatorExpand', true], ['wwCcNavigatorCollapse', false]]) document.getElementById(id).addEventListener('click', () => {
        // Search expansion is temporary. Leave the saved pre-search state intact.
        const target = search.value.trim() ? searchExpanded : expanded;
        for (const key of visibleGroups) target.set(key, value);
        render();
    });
    list.addEventListener('click', event => {
        const header = event.target.closest('.ww-cc-navigator-group-header');
        if (header) {
            const key = header.parentElement.dataset.recordingKey;
            const target = search.value.trim() ? searchExpanded : expanded;
            target.set(key, header.getAttribute('aria-expanded') !== 'true'); render();
            return;
        }
        const row = event.target.closest('[data-calculated-id]');
        if (row) select(row.dataset.calculatedId);
    });
    list.addEventListener('keydown', event => {
        const row = event.target.closest('[data-calculated-id]');
        if (!row) return;
        if (event.key === 'Enter' || event.key === ' ') { event.preventDefault(); select(row.dataset.calculatedId); }
        if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
            const rows = [...list.querySelectorAll('[data-calculated-id]')].filter(node => !node.parentElement.hidden);
            const next = rows[rows.indexOf(row) + (event.key === 'ArrowDown' ? 1 : -1)];
            if (next) { event.preventDefault(); next.focus(); }
        }
    });
    wwSignalCatalogueSubscribe(event => {
        if (event.type === 'reset') {
            select(null); expanded.clear(); searchExpanded.clear(); rowNodes.clear(); groupNodes.clear();
            search.value = ''; sort.value = 'name-asc'; filter = 'All'; list.scrollTop = 0;
            for (const button of filters.querySelectorAll('button')) button.setAttribute('aria-pressed', String(button.dataset.filter === filter));
        }
        schedule(event.type !== 'presentation');
    });
    // The existing router hides, rather than destroys, this page. Re-read
    // presentation on entry, as the legacy manager does: Clear Waveforms can
    // clear display aliases without a structural catalogue event. Observe only
    // this page's visibility, never another page's DOM or a domain-state copy.
    const page = document.getElementById('pageCalculatedChannels');
    new MutationObserver(() => { if (!page.hidden) schedule(false); })
        .observe(page, { attributes: true, attributeFilter: ['hidden'] });
    render();
})();

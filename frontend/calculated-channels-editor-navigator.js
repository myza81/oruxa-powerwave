// Slice 2B-B: availability/presentation only. No draft, calculation or loader.
(() => {
    'use strict';
    if (window.wwCcAvailableNavigator) return;
    if (!window.wwCcDraftWorkspace?.enabled) {
        window.wwCcAvailableNavigator = Object.freeze({ enabled: false, get selectedKey() { return null; } });
        return;
    }
    const view = document.getElementById('wwCcEditor');
    const page = document.getElementById('pageCalculatedChannels');
    const list = document.getElementById('wwCcAvailableList');
    const search = document.getElementById('wwCcAvailableSearch');
    const origin = document.getElementById('wwCcAvailableOrigin');
    const quantity = document.getElementById('wwCcAvailableQuantity');
    const sort = document.getElementById('wwCcAvailableSort');
    const count = document.getElementById('wwCcAvailableCount');
    const status = document.getElementById('wwCcAvailableStatus');
    const rows = new Map(), groups = new Map(), expanded = new Map(), searchExpanded = new Map();
    const recordingNumbers = new Map();
    const collator = new Intl.Collator(undefined, { sensitivity: 'base', numeric: true });
    let projection = [], selectedKey = null, dirty = true, presentationDirty = true, frame = null, recordingSerial = 0, tabStop = null;
    const visible = () => !view.hidden && !page.hidden;
    const key = (...parts) => JSON.stringify(parts); // Presentation group identity, not a channel identity.
    const measure = (name, start) => {
        const label = 'ww-cc-editor-catalogue:' + name;
        performance.clearMeasures(label); performance.measure(label, { start, end: performance.now() });
    };
    function syncChildren(parent, desired) {
        let cursor = parent.firstElementChild;
        for (const child of desired) {
            if (child === cursor) cursor = cursor.nextElementSibling;
            else parent.insertBefore(child, cursor);
        }
        while (cursor) { const next = cursor.nextElementSibling; cursor.remove(); cursor = next; }
    }
    function select(value) {
        if (selectedKey === value) return;
        // Read live producer metadata at interaction time, never trust stale
        // aria-disabled presentation. Null/removal and retained selection keep
        // their existing lifecycle; only a new incompatible selection is denied.
        if (value && window.wwCcDraftWorkspace.channelSelectionReason(projection.find(row => row.signal.key === value)?.signal, true)) return;
        rows.get(selectedKey)?.setAttribute('aria-selected', 'false');
        selectedKey = value;
        rows.get(selectedKey)?.setAttribute('aria-selected', 'true');
        list.dispatchEvent(new CustomEvent('ww-cc-available-selection-change', { bubbles: true, detail: { key: value } }));
    }
    function recording(sourceId) {
        const source = ww.sourceChannelsData.get(sourceId)?.source;
        if (!source) return null;
        if (!recordingNumbers.has(sourceId)) recordingNumbers.set(sourceId, ++recordingSerial);
        // DEC-220 Amendment 2 / IC03 D-01: use the same displayed Trigger
        // authority as RD/Waveform, including qualified uninterpreted clocks.
        // No Start fallback, timezone inference or independent timestamp parser.
        const trigger = wwHcgTrigger(source);
        return { id: sourceId, date: trigger?.date || null,
            station: source.station_name?.trim() || null,
            label: recordingCfgFilename(source) || recordingDisplayName(source), trigger: trigger?.full || null,
            unverified: source.time_basis === 'unknown' && !source.time_reference_interpretation,
            interpreted: !!source.time_reference_interpretation,
            number: recordingNumbers.get(sourceId) };
    }
    function refreshLabels(row) {
        const signal = row.signal, definition = signal.definition;
        row.name = signal.origin === 'raw' ? wwChannelDisplayName(signal.sourceId, signal.name) : wwCalculatedChannelDisplayText(definition);
        row.html = signal.origin === 'raw' ? wwChannelDisplayNameHtml(signal.sourceId, signal.name) : wwCalculatedChannelNameHtml(definition);
        row.quantity = definition.display_axis_quantity || signal.engineeringType || 'Undefined';
        row.unit = signal.unit || '';
        row.origin = signal.origin === 'raw' ? 'Original' : 'Calculated';
        row.operation = signal.origin === 'calculated' ? definition.operation || '' : '';
        row.operationLabel = WW_CC_OPERATIONS[row.operation]?.label || row.operation;
        const state = [];
        if (definition.frequency_staleness?.state === 'stale') state.push('Frequency-stale historical result');
        if (definition.timing_status === 'incompatible') state.push('Timing-incompatible retained result');
        if (definition.calibration_status === 'invalid' || definition.calibration_provenance_status === 'invalid') state.push('Calibration invalid');
        row.states = state;
        row.index = [row.name, signal.name, row.quantity, row.unit, row.origin, row.operation, row.operationLabel,
            row.record?.date || 'Unknown Event Date', row.record?.station || 'Unknown Substation', row.discriminator,
            row.provenanceLabel, ...state].join(' ').toLocaleLowerCase();
    }
    function project() {
        const started = performance.now();
        const signals = wwSignalCatalogueList(signal => signal.signalType === 'analog');
        const records = new Map();
        for (const id of ww.sourceChannelsData.keys()) records.set(id, recording(id));
        const duplicateLabels = new Map();
        for (const r of records.values()) {
            const label = key(r.date, r.station, r.label, r.trigger);
            duplicateLabels.set(label, (duplicateLabels.get(label) || 0) + 1);
        }
        projection = signals.map(signal => {
            const provenance = signal.origin === 'raw' ? { complete: true, sourceIds: [signal.sourceId] }
                : wwCcNavigator.provenance(signal.calculatedChannelId);
            const complete = provenance?.complete && provenance.sourceIds.length > 0
                && provenance.sourceIds.every(id => records.has(id));
            const record = complete && provenance.sourceIds.length === 1 ? records.get(provenance.sourceIds[0]) : null;
            const special = !complete ? 'Unresolved Sources' : !record ? 'Multiple Sources' : null;
            let discriminator = '';
            if (record) {
                discriminator = record.label + (record.trigger ? ' · ' + record.trigger.slice(11) : '');
                if (duplicateLabels.get(key(record.date, record.station, record.label, record.trigger)) > 1) discriminator += ' · Recording ' + record.number;
            }
            const row = { signal, record, special, discriminator,
                provenanceLabel: special ? special + (provenance?.sourceIds?.length ? ' · ' + provenance.sourceIds
                    .map(id => records.get(id)).filter(Boolean).map(r => [r.label, r.station, r.date].filter(Boolean).join(' ')).join(', ') : '')
                    : (record.date || 'Unknown Event Date') + ' ' + (record.station || 'Unknown Substation') };
            refreshLabels(row); return row;
        });
        const live = new Set(signals.map(signal => signal.key));
        // Inventory can disappear briefly during the existing clock-interpretation
        // reload. Only actual producer removal/reset events invalidate selection.
        for (const [identity, node] of rows) if (!live.has(identity)) { node.remove(); rows.delete(identity); }
        dirty = false;
        presentationDirty = false;
        measure('project', started);
    }
    function roleRestriction(node, signal) {
        const reason = window.wwCcDraftWorkspace.channelSelectionReason(signal);
        if (reason) {
            node.setAttribute('aria-disabled', 'true');
            node.setAttribute('aria-description', reason);
        } else {
            node.removeAttribute('aria-disabled'); node.removeAttribute('aria-description');
        }
        node.title = [node.dataset.channelTitle, reason].filter(Boolean).join('\n');
    }
    function refreshRoleRestrictions() {
        // Reuse the existing projection, O(N); no per-row catalogue scans,
        // selection changes, hierarchy rebuilds or preference changes.
        for (const row of projection) {
            const node = rows.get(row.signal.key);
            if (node) roleRestriction(node, row.signal);
        }
    }
    function rowNode(row, level) {
        const signal = row.signal;
        let node = rows.get(signal.key);
        if (!node) {
            node = document.createElement('div');
            node.className = 'ww-rd-recording-item ww-cc-editor-catalogue-row';
            node.dataset.channelKey = signal.key; node.tabIndex = -1; node.setAttribute('role', 'treeitem');
            node.innerHTML = '<div class="ww-rd-recording-item-header"><span class="ww-rd-recording-item-name"></span><span class="ww-rd-recording-item-meta ww-cc-available-unit"></span></div><span class="ww-rd-recording-item-meta"></span>';
            rows.set(signal.key, node);
        }
        const name = node.querySelector('.ww-rd-recording-item-name');
        if (name.innerHTML !== row.html) name.innerHTML = row.html;
        node.querySelector('.ww-cc-available-unit').textContent = row.unit || '—';
        // Keep the qualification visible before potentially ellipsized filenames
        // and timestamps; a shared calendar date never verifies a recorder clock.
        const detail = [row.record?.unverified ? 'Timezone unverified' : '', row.origin, row.quantity, row.discriminator, ...row.states].filter(Boolean).join(' · ');
        node.lastElementChild.textContent = detail;
        // Native attributes cannot render rich symbols; use shared plain display names.
        node.setAttribute('aria-label', [row.name, row.unit, detail, row.special].filter(Boolean).join(', '));
        node.dataset.channelTitle = [row.name, detail, row.provenanceLabel,
            row.record?.interpreted ? 'Event date uses the session-assigned timestamp interpretation; original recorder time remains unverified.' : '',
            'Contextual calculation eligibility has not been validated.'].filter(Boolean).join('\n');
        roleRestriction(node, signal);
        node.setAttribute('aria-level', String(level)); node.setAttribute('aria-selected', String(selectedKey === signal.key));
        return node;
    }
    function groupNode(identity, label, level, amount, searching, valid) {
        valid.add(identity);
        let node = groups.get(identity);
        if (!node) {
            node = document.createElement('div'); node.className = 'ww-cc-editor-catalogue-group';
            node.dataset.groupKey = identity; node.dataset.level = String(level); node.tabIndex = -1;
            node.setAttribute('role', 'treeitem'); node.setAttribute('aria-level', String(level));
            node.innerHTML = '<div class="ww-rd-group-item" data-group-toggle><span aria-hidden="true"></span><span class="ww-rd-group-name"></span><span class="ww-rd-sort-label"></span></div><div role="group"></div>';
            groups.set(identity, node);
        }
        const state = searching ? searchExpanded : expanded;
        const open = state.has(identity) ? state.get(identity) : true;
        node.setAttribute('aria-expanded', String(open));
        node.setAttribute('aria-label', label + ', ' + amount + ' channels');
        const header = node.firstElementChild;
        header.children[0].textContent = open ? '▾' : '▸'; header.children[1].textContent = label; header.children[2].textContent = String(amount);
        node.lastElementChild.hidden = !open;
        return node;
    }
    function focusItem(node) {
        if (!node) return;
        if (tabStop) tabStop.tabIndex = -1;
        tabStop = node; node.tabIndex = 0; node.focus({ preventScroll: true }); node.scrollIntoView({ block: 'nearest' });
    }
    const visibleItems = () => [...list.querySelectorAll('[role="treeitem"]')].filter(node => !node.closest('[hidden]'));
    function render() {
        frame = null;
        if (!visible()) return;
        const started = performance.now(), scroll = list.scrollTop;
        if (dirty) project();
        else if (presentationDirty) {
            for (const row of projection) refreshLabels(row); // Alias clearing on ordinary page entry needs no catalogue scan.
            presentationDirty = false;
        }
        const quantities = [...new Set(projection.map(row => row.quantity))].sort(collator.compare);
        if (quantity.value && !quantities.includes(quantity.value)) quantities.push(quantity.value);
        const selectedQuantity = quantity.value;
        const optionValues = ['', ...quantities];
        if (JSON.stringify([...quantity.options].map(option => option.value)) !== JSON.stringify(optionValues)) {
            quantity.replaceChildren(...optionValues.map(value => { const option = document.createElement('option'); option.value = value; option.textContent = value || 'All quantities'; return option; }));
            quantity.value = selectedQuantity;
        }
        const terms = search.value.toLocaleLowerCase().trim().split(/\s+/).filter(Boolean), searching = terms.length > 0;
        const matches = projection.filter(row => (origin.value === 'all' || origin.value === row.signal.origin)
            && (!quantity.value || quantity.value === row.quantity) && terms.every(term => row.index.includes(term)));
        matches.sort((a, b) => (sort.value === 'desc' ? -1 : 1) * collator.compare(a.name, b.name) || a.signal.key.localeCompare(b.signal.key));
        const dates = new Map(), specials = new Map();
        for (const row of matches) {
            if (row.special) { if (!specials.has(row.special)) specials.set(row.special, []); specials.get(row.special).push(row); continue; }
            const date = row.record.date || '', station = row.record.station || '';
            if (!dates.has(date)) dates.set(date, new Map());
            const stations = dates.get(date);
            if (!stations.has(station)) stations.set(station, []);
            stations.get(station).push(row);
        }
        const desired = [], used = new Set();
        for (const [date, stations] of [...dates].sort(([a], [b]) => b.localeCompare(a))) {
            const total = [...stations.values()].reduce((n, entries) => n + entries.length, 0);
            const parent = groupNode(key('date', date), date || 'Unknown Event Date', 1, total, searching, used), children = [];
            for (const [station, entries] of [...stations].sort(([a], [b]) => collator.compare(a || 'Unknown Substation', b || 'Unknown Substation'))) {
                const child = groupNode(key('station', date, station), station || 'Unknown Substation', 2, entries.length, searching, used);
                syncChildren(child.lastElementChild, entries.map(row => rowNode(row, 3))); children.push(child);
            }
            syncChildren(parent.lastElementChild, children); desired.push(parent);
        }
        for (const label of ['Multiple Sources', 'Unresolved Sources']) if (specials.has(label)) {
            const entries = specials.get(label), node = groupNode(key('special', label), label, 1, entries.length, searching, used);
            syncChildren(node.lastElementChild, entries.map(row => rowNode(row, 2))); desired.push(node);
        }
        syncChildren(list, desired);
        // Bound stale group DOM, while preserving expansion for groups merely filtered out.
        const valid = new Set();
        for (const row of projection) {
            if (row.special) valid.add(key('special', row.special));
            else { valid.add(key('date', row.record.date || '')); valid.add(key('station', row.record.date || '', row.record.station || '')); }
        }
        for (const identity of groups.keys()) if (!valid.has(identity)) { groups.delete(identity); expanded.delete(identity); searchExpanded.delete(identity); }
        const missing = (ww.workspaceRecordings || []).filter(source => !ww.sourceChannelsData.has(source.source_id)).length;
        status.textContent = missing ? 'Channel inventory unavailable for ' + missing + ' recording(s). Use the existing recording loading workflow.'
            : !projection.length ? 'No analog channels available. Upload a recording from Recording Details.' : !matches.length ? 'No channels match these filters.' : '';
        status.hidden = !status.textContent;
        count.textContent = matches.length + ' / ' + projection.length;
        count.setAttribute('aria-label', matches.length + ' matching of ' + projection.length + ' available analog channels');
        count.title = 'Catalogue availability, not a calculation eligibility verdict.';
        list.setAttribute('aria-busy', 'false');
        const items = visibleItems();
        if (!tabStop?.isConnected || tabStop.closest('[hidden]')) {
            if (tabStop) tabStop.tabIndex = -1;
            tabStop = items[0] || null; if (tabStop) tabStop.tabIndex = 0;
        }
        list.scrollTop = scroll;
        measure('render', started);
    }
    function schedule(structural = false) {
        dirty = dirty || structural;
        if (!visible() || frame !== null) return;
        list.setAttribute('aria-busy', 'true');
        if (!projection.length) { status.textContent = 'Loading channel catalogue…'; status.hidden = false; }
        frame = requestAnimationFrame(render);
    }
    function toggle(node, value) {
        const state = search.value.trim() ? searchExpanded : expanded;
        state.set(node.dataset.groupKey, value ?? node.getAttribute('aria-expanded') !== 'true');
        schedule();
    }
    search.addEventListener('input', () => { searchExpanded.clear(); list.scrollTop = 0; schedule(); });
    for (const control of [origin, quantity, sort]) control.addEventListener('change', () => schedule());
    for (const [id, open] of [['wwCcAvailableExpand', true], ['wwCcAvailableCollapse', false]]) document.getElementById(id).addEventListener('click', () => {
        const state = search.value.trim() ? searchExpanded : expanded;
        for (const node of list.querySelectorAll('.ww-cc-editor-catalogue-group')) state.set(node.dataset.groupKey, open);
        schedule();
    });
    list.addEventListener('click', event => {
        const heading = event.target.closest('[data-group-toggle]');
        if (heading) { const node = heading.parentElement; toggle(node); focusItem(node); return; }
        const node = event.target.closest('[data-channel-key]');
        if (node) { select(node.dataset.channelKey); focusItem(node); }
    });
    list.addEventListener('keydown', event => {
        const node = event.target.closest('[role="treeitem"]'); if (!node) return;
        const items = visibleItems(), position = items.indexOf(node), group = node.classList.contains('ww-cc-editor-catalogue-group');
        if (['ArrowDown', 'ArrowUp', 'Home', 'End'].includes(event.key)) {
            event.preventDefault(); focusItem(event.key === 'Home' ? items[0] : event.key === 'End' ? items.at(-1) : items[position + (event.key === 'ArrowDown' ? 1 : -1)]);
        } else if (event.key === 'Enter' || event.key === ' ') {
            event.preventDefault(); if (group) toggle(node); else select(node.dataset.channelKey);
        } else if (event.key === 'ArrowRight' && group) {
            event.preventDefault(); if (node.getAttribute('aria-expanded') !== 'true') toggle(node, true); else focusItem(items[position + 1]);
        } else if (event.key === 'ArrowLeft') {
            event.preventDefault(); if (group && node.getAttribute('aria-expanded') === 'true') toggle(node, false); else focusItem(node.parentElement.closest('.ww-cc-editor-catalogue-group'));
        }
    });
    wwSignalCatalogueSubscribe(event => {
        if (event.type === 'reset') {
            if (frame !== null) cancelAnimationFrame(frame); frame = null;
            select(null); projection = []; rows.clear(); groups.clear(); expanded.clear(); searchExpanded.clear(); recordingNumbers.clear(); recordingSerial = 0; tabStop = null;
            search.value = ''; origin.value = 'all'; quantity.value = ''; sort.value = 'asc'; list.replaceChildren(); list.scrollTop = 0; count.textContent = '0 / 0';
        } else if (event.type === 'removed') {
            if (event.keys?.includes(selectedKey)) select(null);
            for (const id of recordingNumbers.keys()) if (!ww.sourceChannelsData.has(id)) recordingNumbers.delete(id);
        }
        presentationDirty = true;
        schedule(event.type !== 'presentation');
    });
    new MutationObserver(() => { if (visible()) { presentationDirty = true; schedule(); } })
        .observe(view, { attributes: true, attributeFilter: ['hidden'] });
    window.wwCcAvailableNavigator = Object.freeze({ enabled: true, get selectedKey() { return selectedKey; }, refreshRoleRestrictions });
    if (visible()) schedule(true);
})();

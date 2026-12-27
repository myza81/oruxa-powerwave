// Slice 1D: read-only saved-definition inspection. No samples or calculations. Layer 1 refinement: the card is collapsed inside the Waveform
// Preview card and reads and renders only while it is open; a compact indicator on its action keeps a condition that needs attention visible.
(() => {
    'use strict';
    if (window.wwCcInformation) return;
    const body = document.getElementById('wwCcInformationBody');
    const page = document.getElementById('pageCalculatedChannels');
    const foundation = document.getElementById('wwCcFoundation');
    const savedView = document.getElementById('wwCcSavedView');
    const card = document.getElementById('wwCcInformationCard');
    const toggle = document.getElementById('wwCcInformationToggle');
    const lookups = new Map(); // Raw metadata HTTP responses only, never definitions.
    let scheduled = false;
    let previousId = null;
    let removed = false;
    let generation = 0;
    const shown = () => !page.hidden && !foundation.hidden && !savedView.hidden;
    const visible = () => shown() && !card.hidden;
    let expanded = false; // remembered for the page lifetime, reset with the workspace
    const text = value => escapeHtml(value == null || value === '' ? 'Unavailable' : String(value));
    const value = (key, label, html, title = '') => '<span class="ww-rd-config-label">' + escapeHtml(label) +
        '</span><span class="ww-rd-config-value" data-info-field="' + key + '"' +
        (title ? ' title="' + escapeHtml(title) + '"' : '') + '>' + html + '</span>';
    const number = n => typeof n === 'number' && Number.isFinite(n);
    const formLabel = form => ({ instantaneous: 'Instantaneous', rms: 'RMS', magnitude: 'Magnitude', unknown: 'Unknown' }[form] || 'Unavailable');
    const power = new Map(wwCcOperations.powerDefinitions); // one shared set of definitions (the operation library shows the same words)
    // Conditions the engineer must not miss while the card is collapsed. Mirror data only: no request is made for this.
    function attention(calc) {
        const reasons = [];
        if (wwCcIsFrequencyStale(calc)) reasons.push('Stale saved result');
        if (calc.timing_status === 'incompatible') reasons.push('Timing incompatible');
        else if (calc.timing_status === 'unavailable') reasons.push('Timing unavailable');
        const calibration = { not_fully_verified: 'Input calibration not fully verified', exploratory_unverified: 'Input calibration unverified',
            blocked_structural: 'Unavailable input structure', blocked_invalid: 'Invalid input calibration' }[calc.calibration_provenance_status];
        if (calibration) reasons.push(calibration);
        return reasons;
    }
    function indicator() {
        const calc = wwCcNavigator.selectedId ? ww.calculatedChannels.get(wwCcNavigator.selectedId) : null;
        const reasons = calc ? attention(calc) : [];
        toggle.dataset.attention = String(reasons.length > 0);
        // Native attributes cannot carry markup: plain text.
        toggle.title = reasons.length ? 'Needs attention: ' + reasons.join('; ') : '';
        if (reasons.length) toggle.setAttribute('aria-label', 'Channel Information, needs attention: ' + reasons.join('; '));
        else toggle.removeAttribute('aria-label');
    }
    function syncToggle() {
        card.hidden = !expanded;
        toggle.setAttribute('aria-expanded', String(expanded));
    }
    function invalidate() {
        generation++;
        for (const entry of lookups.values()) if (entry.controller) entry.controller.abort();
        lookups.clear();
    }
    function metadata(resource) {
        const workspaceId = currentWorkspaceId();
        const key = workspaceId + resource;
        if (lookups.has(key)) return lookups.get(key);
        if (lookups.size >= 48) {
            const oldest = lookups.keys().next().value;
            lookups.get(oldest).controller?.abort(); lookups.delete(oldest);
        }
        const entry = { status: 'loading', data: null, controller: new AbortController() };
        lookups.set(key, entry);
        const version = generation;
        fetch(apiBaseUrl() + '/api/v1/workspaces/' + encodeURIComponent(workspaceId) + resource, { signal: entry.controller.signal })
            .then(async response => {
                if (!response.ok) throw new Error('Metadata unavailable');
                return response.json();
            }).then(data => {
                if (version !== generation || workspaceId !== currentWorkspaceId() || lookups.get(key) !== entry) return;
                entry.status = 'ready'; entry.data = data; entry.controller = null; schedule();
            }).catch(error => {
                if (error.name === 'AbortError' || version !== generation || lookups.get(key) !== entry) return;
                entry.status = 'unavailable'; entry.controller = null; schedule();
            });
        return entry;
    }
    function frequencySources(calc) {
        if (calc.operation === 'rms') return calc.reference_source_id ? [calc.reference_source_id] : [];
        if (!power.has(calc.operation)) return [];
        return [...new Set((Array.isArray(calc.inputs) ? calc.inputs : []).filter(ref => ref && ['source', 'calculated'].includes(ref.kind)).map(ref => wwCcGroundingSourceId(ref.kind === 'source'
            ? { kind: 'source', sourceId: ref.source_id }
            : { kind: 'calculated', calculatedChannelId: ref.calculated_channel_id })).filter(Boolean))];
    }
    function currentFrequency(sourceId) {
        const warmed = wwCcEffectiveFrequency.get(wwCcFreqKey(currentWorkspaceId(), sourceId));
        if (warmed) return warmed.usable && number(warmed.hz)
            ? warmed.hz + ' Hz (' + wwNominalFrequencyOriginLabel(warmed.origin) + ')' : 'Unavailable (unusable recording frequency)';
        const entry = metadata('/sources/' + encodeURIComponent(sourceId) + '/nominal-frequency');
        if (entry.status !== 'ready') return entry.status === 'loading' ? 'Loading…' : 'Unavailable';
        const r = entry.data;
        return r.usable === true && number(r.effective_hz)
            ? r.effective_hz + ' Hz (' + wwNominalFrequencyOriginLabel(r.origin) + ')' : 'Unavailable (unusable recording frequency)';
    }
    function currentReference(calc) {
        if (!['Voltage', 'Current'].includes(calc.engineering_type)) return '';
        const entry = metadata('/calculated-channels/' + encodeURIComponent(calc.id) + '/per-unit-resolution');
        if (entry.status !== 'ready') return value('pu-status', 'PU (current)', entry.status === 'loading' ? 'Loading…' : 'Unavailable');
        const r = entry.data;
        if (r.status === 'not_applicable') return '';
        const mode = { automatic: 'Automatic', manual: 'Manual', unassigned: 'Unassigned' }[r.configuration_mode];
        let html = value('pu-status', 'PU (current)', text((mode ? mode + ' — ' : '') + (r.status === 'configured' ? 'Configured' : 'Needs configuration')), r.reason || '');
        if (number(r.effective_base_amount) && r.effective_base_unit) html += value('pu-base', 'PU base (current)', text(wwPuBaseText(r.effective_base_amount) + ' ' + r.effective_base_unit));
        else if (number(r.configured_current_base_amps)) html += value('pu-saved-base', 'Saved manual base', text(wwPuBaseText(r.configured_current_base_amps) + ' A'));
        html += value('measurement-side', 'Measurement side', text(wwReferenceSideText(r.measurement_side)));
        html += value('base-side', 'Base reference side', text(wwReferenceSideText(r.base_reference_side)));
        const verification = wwPuVerificationText(r);
        const compatibility = { compatible: 'Compatible', incompatible: 'Incompatible', unverified: 'Unverified reference' }[r.reference_compatibility];
        if (verification) html += value('reference-check', 'PU reference check', text(verification[0]), verification[1]);
        else if (compatibility) html += value('reference-check', 'PU reference check', text(compatibility));
        return html;
    }
    function inputList(calc) {
        const inputs = Array.isArray(calc.inputs) ? calc.inputs : [];
        if (!inputs.length) return 'Unavailable';
        return '<ol>' + inputs.map((ref, index) => {
            const kind = ref && ref.kind;
            const exists = kind === 'source'
                ? !!(ww.sourceChannelsData.get(ref.source_id)?.analog_channels || []).find(c => c.name === ref.channel_name)
                : kind === 'calculated' && ww.calculatedChannels.has(ref.calculated_channel_id);
            let role = kind === 'source' ? 'Original' : kind === 'calculated' ? 'Calculated' : 'Unknown input';
            if (power.has(calc.operation)) role += ' · ' + (index % 2 === 0 ? 'Voltage' : 'Current') +
                (calc.operation.startsWith('three_phase_') ? ', phase position ' + (Math.floor(index / 2) + 1) : '');
            const name = kind === 'source' || kind === 'calculated' ? wwCcInputDisplayNameHtml(ref) : 'Unavailable';
            return '<li data-input-index="' + index + '" data-input-kind="' + text(kind) + '">' +
                wwRichLabelHtml(escapeHtml(role + ': ') + name + (exists ? '' : escapeHtml(' (unavailable)'))) + '</li>';
        }).join('') + '</ol>';
    }
    function recordings(provenance) {
        if (!provenance) return 'Unavailable';
        const names = provenance.sourceIds.map(id => {
            const source = ww.sourceChannelsData.get(id)?.source;
            return '<li data-info-source-id="' + escapeHtml(id) + '" title="' + escapeHtml((source?.original_filenames || []).join(', ')) + '">' +
                text(source ? recordingDisplayName(source) : 'Unavailable recording') + '</li>';
        });
        const state = !provenance.complete ? 'Unresolved Sources' : provenance.sourceIds.length > 1 ? 'Multiple Sources' : '';
        return (state ? escapeHtml(state) + (names.length ? '<br>' : '') : '') + (names.length ? '<ul>' + names.join('') + '</ul>' : 'Unavailable');
    }
    function definition(calc) {
        if (power.has(calc.operation)) return escapeHtml(power.get(calc.operation));
        // The shared expression renderer preserves aliases, L-L subscripts,
        // operand order and repetition. Malformed synthetic/historical data
        // gets an honest unavailable expression instead of a made-up formula.
        if (!Array.isArray(calc.inputs) || !calc.inputs.length || calc.inputs.some(ref => !ref || !['source', 'calculated'].includes(ref.kind))) return 'Unavailable';
        return wwCcExpressionHtmlFor(calc);
    }
    function parameters(calc) {
        const p = calc.parameters || {};
        let html = '';
        const add = (key, label, raw) => { if (raw !== undefined && raw !== null && raw !== '') html += value(key, label, text(raw)); };
        if (calc.operation === 'multiply_constant') add('constant', 'Factor', p.constant);
        if (calc.operation === 'rms' || power.has(calc.operation)) {
            html += value('saved-frequency', 'Saved frequency', number(p.nominal_frequency_hz) ? text(p.nominal_frequency_hz + ' Hz') : 'Unavailable');
            html += value('frequency-intent', 'Frequency intent', text({ recording: 'Recording-following', explicit: 'Explicit' }[p.nominal_frequency_basis] || 'Not recorded (historical)'));
            if (p.nominal_frequency_origin) add('saved-frequency-origin', 'Saved origin', wwNominalFrequencyOriginLabel(p.nominal_frequency_origin));
            const sources = frequencySources(calc);
            html += value('current-frequency', sources.length > 1 ? 'Current input frequencies' : 'Current frequency', sources.length
                ? '<ul>' + sources.map(id => '<li>' + wwRichLabelHtml((sources.length > 1 ? text(recordingDisplayName(ww.sourceChannelsData.get(id)?.source || {}) + ': ') : '') + text(currentFrequency(id))) + '</li>').join('') + '</ul>' : 'Unavailable');
        }
        if (p.rms_kind) add('rms-kind', 'RMS method', p.rms_kind === 'true_rms' ? 'True RMS' : p.rms_kind);
        if (calc.operation === 'rms') {
            const ref = calc.inputs?.[0];
            const input = ref?.kind === 'calculated' ? ww.calculatedChannels.get(ref.calculated_channel_id)
                : (ww.sourceChannelsData.get(ref?.source_id)?.analog_channels || []).find(c => c.name === ref?.channel_name);
            add('input-form', 'Input form', formLabel(input?.waveform_form));
        }
        if (p.window_mode) add('window-mode', 'Window', p.window_mode === 'trailing' ? 'Trailing' : p.window_mode);
        if (calc.operation === 'rocof') {
            add('rocof-method', 'Method', { rolling_frequency_difference: 'Rolling frequency difference', rolling_linear_regression: 'Rolling linear regression' }[p.method] || p.method);
            add('window-ms', 'Window', number(p.window_ms) ? p.window_ms + ' ms' : null);
            add('alignment', 'Alignment', p.alignment === 'centered' ? 'Centered' : p.alignment);
            add('edge-policy', 'Incomplete window', p.edge_policy === 'unavailable_when_window_incomplete' ? 'Unavailable' : p.edge_policy);
        }
        if (calc.voltage_representation) add('representation', 'Voltage form', { line_to_line: 'Line-to-line', line_to_ground: 'Line-to-ground' }[calc.voltage_representation] || calc.voltage_representation);
        if (calc.operation === 'line_to_line_voltage') {
            add('context', 'Engineering context', p.engineering_context_name);
            add('source-path', 'Input path', p.source_path === 'instantaneous' ? 'Instantaneous phase voltages' : p.source_path);
        }
        if (p.sign_convention) add('sign-convention', 'Sign convention', p.sign_convention === 'passive' ? 'Passive' : p.sign_convention);
        if (p.voltage_reference) add('voltage-reference', 'Input voltage reference', { line_to_ground: 'Line-to-ground', line_to_line: 'Line-to-line' }[p.voltage_reference] || p.voltage_reference);
        for (const [field, label] of [['voltage_reference_confirmed', 'Voltage reference confirmed'], ['phase_pairing_confirmed', 'Phase pairing confirmed']]) {
            if (typeof p[field] === 'boolean') add(field, label, p[field] ? 'Yes' : 'No');
        }
        // 2G: an engineering confirmation the engineer actually gave when creating this channel (RMS input form, ROCOF input quantity). Shown only
        // when the saved definition records one; a historical channel shows nothing, and nothing is inferred.
        const confirmations = Array.isArray(p.acknowledgements) ? p.acknowledgements.filter(a => a && a.confirmed === true) : [];
        if (confirmations.length) add('confirmation', 'Engineering confirmation', confirmations.map(a => ({
            rms_override: 'Confirmed: calculate RMS although the input is identified as ' + (formLabel(a.input_waveform_form) || 'not instantaneous'),
            rocof_override: 'Confirmed: the input is frequency in Hz although its quantity is identified as ' + (a.input_engineering_type || 'not identified'),
        })[a.id]).filter(Boolean).join('; '));
        html += value('missing-data', 'Missing data', text(WW_CC_NULL_POLICIES[calc.null_policy]?.label || 'Unavailable'));
        if (calc.null_policy === 'estimate_missing_data') {
            add('estimation', 'Estimation', WW_CC_ESTIMATION_METHODS[calc.estimation_method]?.label || 'Unavailable');
            add('maximum-gap', 'Maximum gap', number(calc.max_gap_value) && calc.max_gap_unit ? calc.max_gap_value + ' ' + calc.max_gap_unit : 'Unavailable');
            add('mean-radius', 'Local mean radius', calc.local_mean_radius);
        }
        return html;
    }
    function render() {
        scheduled = false;
        if (!shown()) return;
        indicator();
        if (card.hidden) return;
        const id = wwCcNavigator.selectedId;
        const calc = id ? ww.calculatedChannels.get(id) : null;
        if (previousId && !ww.calculatedChannels.has(previousId)) removed = true;
        if (!calc) {
            const message = removed ? 'The selected calculated channel is no longer available.' : 'Select a calculated channel to inspect its information.';
            body.innerHTML = '<p class="ww-cc-foundation-note" role="status">' + message + '</p>';
            body.dataset.state = removed ? 'removed' : 'empty'; delete body.dataset.calculatedId; previousId = null;
            return;
        }
        previousId = id; removed = false;
        const storedParts = wwLineToLineSystemName(calc);
        const storedName = storedParts ? wwRichLabelHtml(escapeHtml(storedParts.prefix) + wwLineToLinePairHtml(storedParts.pair, storedParts.phaseDisplay)) : text(calc.name);
        let identity = value('name', 'Name', wwCalculatedChannelNameHtml(calc));
        if (wwCalculatedChannelDisplayText(calc) !== calc.name) identity += value('creation-name', 'Creation name', storedName);
        identity += value('quantity', 'Quantity / unit', text((calc.display_axis_quantity || calc.engineering_type || 'Unavailable') + (calc.unit ? ' · ' + calc.unit : '')));
        identity += value('waveform-form', 'Waveform form', text(formLabel(calc.waveform_form)));
        const calibration = { all_verified: 'Verified input calibration', exploratory_unverified: 'Exploratory / unverified', not_fully_verified: 'Not fully verified', blocked_structural: 'Unavailable input structure', blocked_invalid: 'Invalid input calibration', not_assessed: 'Not assessed' }[calc.calibration_provenance_status];
        identity += value('calibration', 'Input calibration', text(calibration), calc.calibration_provenance_reason || '');
        identity += currentReference(calc);
        let calculation = value('operation', 'Operation', text(WW_CC_OPERATIONS[calc.operation]?.label || 'Unavailable'));
        calculation += value('definition', 'Definition', definition(calc)) + parameters(calc);
        const stale = calc.frequency_staleness;
        if (stale) calculation += value('frequency-status', 'Frequency check', text(stale.state === 'stale' ? 'Stale saved result' : stale.state === 'current' ? 'No stale frequency dependency reported' : 'Unavailable'), wwCcFrequencyAdvisoryText(calc));
        if (wwCcIsFrequencyStale(calc)) calculation += value('frequency-advisory', 'Historical result', text(wwCcFrequencyAdvisoryText(calc)));
        let inputs = value('inputs', 'Direct inputs', inputList(calc));
        inputs += value('recordings', 'Recordings', recordings(wwCcNavigator.provenance(id)));
        inputs += value('samples', 'Saved samples', number(calc.sample_count) ? text(calc.sample_count) : 'Unavailable');
        inputs += value('timing', 'Timing (current)', text({ valid: 'Compatible', incompatible: 'Incompatible', unavailable: 'Unavailable' }[calc.timing_status] || 'Unavailable'), calc.timing_error || '');
        if (calc.created_at && Number.isFinite(Date.parse(calc.created_at))) inputs += value('created', 'Created', text(wwFormatEngineeringTimestamp(calc.created_at)), calc.created_at);
        body.innerHTML = '<div class="ww-cc-information-grid">' + [identity, calculation, inputs].map(html => '<div class="ww-rd-config-table">' + html + '</div>').join('') + '</div>';
        body.dataset.state = 'selected'; body.dataset.calculatedId = id;
    }
    function schedule() { if (!scheduled) { scheduled = true; queueMicrotask(render); } }
    document.getElementById('wwCcNavigatorList').addEventListener('ww-cc-selection-change', () => {
        // A later explicit selection can recover a failed metadata lookup;
        // ordinary renders never retry it in a loop.
        for (const [key, entry] of lookups) if (entry.status === 'unavailable') lookups.delete(key);
        schedule();
    });
    wwSignalCatalogueSubscribe(event => {
        if (event.type === 'reset') { invalidate(); previousId = null; removed = false; expanded = false; syncToggle(); schedule(); return; }
        if (event.type === 'presentation') { schedule(); return; }
        const id = wwCcNavigator.selectedId || previousId;
        if (!id) return;
        const provenance = wwCcNavigator.provenance(id);
        const touches = !provenance?.complete || (event.keys || []).some(key => key === 'calculated:' + id ||
            provenance.sourceIds.some(sourceId => key.startsWith('raw:analog:' + wwChannelKey(sourceId, ''))));
        if (touches) { invalidate(); schedule(); }
    });
    document.addEventListener('nominal-frequency-changed', () => { invalidate(); schedule(); });
    // Opening re-reads; closing or hiding releases any lookup still in flight.
    const visibility = new MutationObserver(() => { invalidate(); if (shown()) schedule(); });
    for (const node of [page, foundation, savedView, card]) visibility.observe(node, { attributes: true, attributeFilter: ['hidden'] });
    toggle.addEventListener('click', () => { expanded = !expanded; syncToggle(); });
    window.wwCcInformation = Object.freeze({});
    render();
})();

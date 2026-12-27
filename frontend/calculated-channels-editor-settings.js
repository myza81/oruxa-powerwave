// C3 + 2C Stage 2: operation Settings. The parameter MODEL mirrors the legacy builder's category-A controls and the backend request
// contract exactly (wire values are the existing ones, nothing is invented or defaulted beyond what the legacy builder already
// defaults). The presenter owns no draft: every edit is committed through the immutable draft owner (calculated-channels-editor.js).
// No engineering validation lives here; the backend preflight decides eligibility.
(() => {
    'use strict';
    if (window.wwCcSettingsModel) return;
    const POSITIVE_INTEGER = /^[1-9]\d*$/;
    const NULL_POLICIES = ['propagate_null', 'treat_null_as_zero', 'estimate_missing_data', 'require_manual_value'];
    const isFiniteText = text => text !== '' && Number.isFinite(Number(text));
    const cycleMs = hz => Number((1000 / hz).toFixed(2));
    const initial = () => Object.freeze({
        constant: '', frequency: Object.freeze({ chosen: false, mode: 'recording', value: '' }),
        rocofMethod: 'rolling_frequency_difference', rocofWindowMs: '500',
        nullPolicy: 'propagate_null', estimationMethod: '', maxGapValue: '', localMeanRadius: '',
    });
    // The applicable nominal frequency of the RMS input: "Recording (X Hz)" is preselected when the recording has a usable one, an
    // explicit 50/60 Hz is a deliberate choice, and a recording with no usable frequency has nothing preselected (NF-3E / O-8).
    function frequency(settings, authority) {
        const recording = authority && authority.source === 'metadata' ? authority : null;
        const f = settings.frequency;
        if (f.chosen) {
            if (f.mode === 'recording') return recording ? { hz: recording.value, mode: 'recording', recording, origin: recording.origin || null }
                : { hz: null, mode: null, recording: null, needsChoice: true };
            const hz = Number(f.value);
            return Number.isFinite(hz) && hz > 0 ? { hz, mode: 'explicit', recording } : { hz: null, mode: null, recording, needsChoice: true };
        }
        if (recording) return { hz: recording.value, mode: 'recording', recording, origin: recording.origin || null };
        if (authority && authority.unusable) return { hz: null, mode: null, recording: null, needsChoice: true };
        return { hz: 50, mode: 'explicit', recording: null };
    }
    function parameters(operationId, settings, authority) {
        if (operationId === 'multiply_constant') return isFiniteText(settings.constant) ? { constant: Number(settings.constant) } : {};
        if (operationId === 'rms') {
            const f = frequency(settings, authority);
            return f.hz ? { nominal_frequency_hz: f.hz, nominal_frequency_basis: f.mode === 'recording' ? 'recording' : 'explicit' } : {};
        }
        if (operationId === 'rocof') return { method: settings.rocofMethod, window_ms: Number(settings.rocofWindowMs), alignment: 'centered' };
        return {};
    }
    // Same fields, omissions and validity as the legacy request: estimation fields exist only under Estimate Missing Data.
    function nullHandling(operationId, settings) {
        let policy = NULL_POLICIES.includes(settings.nullPolicy) ? settings.nullPolicy : 'propagate_null';
        if (operationId === 'rocof' && policy === 'treat_null_as_zero') policy = 'propagate_null'; // a missing frequency sample is not 0 Hz
        const body = { null_policy: policy }, missing = [];
        if (policy === 'estimate_missing_data') {
            if (!WW_CC_ESTIMATION_METHODS[settings.estimationMethod]) missing.push('Choose an estimation method.');
            if (!POSITIVE_INTEGER.test(settings.maxGapValue)) missing.push('Enter the maximum gap as a whole number of samples.');
            if (settings.estimationMethod === 'local_mean' && !POSITIVE_INTEGER.test(settings.localMeanRadius)) missing.push('Enter the local mean radius as a whole number of samples.');
            if (!missing.length) {
                body.estimation_method = settings.estimationMethod; body.max_gap_value = Number(settings.maxGapValue); body.max_gap_unit = 'samples';
                if (settings.estimationMethod === 'local_mean') body.local_mean_radius = Number(settings.localMeanRadius);
            }
        }
        return { body, missing, policy };
    }
    // Required parameters not entered yet (the backend reports the same condition as pending; this only drives presentation).
    function awaiting(operationId, settings, authority) {
        if (operationId === 'multiply_constant' && !isFiniteText(settings.constant)) return ['Enter the constant.'];
        if (operationId === 'rms' && !frequency(settings, authority).hz) return ['Choose the nominal frequency.'];
        return [];
    }
    window.wwCcSettingsModel = Object.freeze({ initial, frequency, parameters, nullHandling, awaiting, cycleMs, NULL_POLICIES });

    const ORIGIN_TEXT = { manual: 'set in Recording Details', assumed_default: 'assumed, not declared by the recording' };
    window.wwCcCreateSettingsEditor = ({ getSession, commit, authority, facts }) => {
        const root = document.getElementById('wwCcSettings');
        const body = document.getElementById('wwCcSettingsBody');
        let built = '', autoOpened = '';
        const q = id => document.getElementById(id);
        const methodOptions = Object.keys(WW_CC_ROCOF_METHODS).map(k => '<option value="' + k + '">' + escapeHtml(WW_CC_ROCOF_METHODS[k].label) + '</option>').join('');
        const windowOptions = WW_CC_ROCOF_WINDOWS_MS.map(ms => '<option value="' + ms + '">' + ms + ' ms</option>').join('');
        const policyOptions = NULL_POLICIES.map(k => '<option value="' + k + '">' + escapeHtml(WW_CC_NULL_POLICIES[k].label) + '</option>').join('');
        const estimationOptions = '<option value="">Choose a method…</option>' + WW_CC_ESTIMATION_METHOD_ORDER.map(k => '<option value="' + k + '">' + escapeHtml(WW_CC_ESTIMATION_METHODS[k].label) + '</option>').join('');
        const row = (label, id, control) => '<label class="ww-rd-config-label" for="' + id + '">' + label + '</label><div class="ww-cc-setting-control">' + control + '</div>';
        const fixed = (label, id, text) => '<span class="ww-rd-config-label">' + label + '</span><span class="ww-rd-config-value ww-cc-setting-fixed" id="' + id + '">' + text + '</span>';
        function operationRows(id) {
            if (id === 'multiply_constant') return row('Constant', 'wwCcSettingConstant', '<input type="number" step="any" class="ww-rd-sort" id="wwCcSettingConstant" inputmode="decimal" autocomplete="off">');
            if (id === 'rms') return row('Nominal frequency', 'wwCcSettingFrequency', '<select class="ww-rd-sort" id="wwCcSettingFrequency"></select>');
            if (id === 'rocof') return row('Method', 'wwCcSettingRocofMethod', '<select class="ww-rd-sort" id="wwCcSettingRocofMethod">' + methodOptions + '</select>')
                + row('Window', 'wwCcSettingRocofWindow', '<select class="ww-rd-sort" id="wwCcSettingRocofWindow">' + windowOptions + '</select>');
            return '';
        }
        // Read-only engineering information: shown on demand, never an editable control and never a blocker or an acknowledgement.
        function secondaryRows(id) {
            if (id === 'rms') return fixed('Window', 'wwCcSettingWindow', '');
            if (WW_CC_OPERATIONS[id]?.arity === 'power' || WW_CC_OPERATIONS[id]?.arity === 'three_phase_power') {
                return fixed('Nominal frequency', 'wwCcSettingPowerFrequency', '') + fixed('Window', 'wwCcSettingWindow', '') + fixed('Sign convention', 'wwCcSettingSign', 'Passive (load absorbs positive P and Q)');
            }
            return '';
        }
        function build(session) {
            const key = session.sessionId + '|' + session.operationId;
            if (built === key) return;
            built = key; autoOpened = '';
            const editable = operationRows(session.operationId), secondary = secondaryRows(session.operationId);
            root.dataset.bare = String(!editable && !secondary);
            body.innerHTML = '<div class="ww-rd-config-table ww-cc-settings-table" id="wwCcSettingsRows"' + (editable ? '' : ' hidden') + '>' + editable + '</div>'
                + (secondary ? '<details class="ww-cc-secondary" id="wwCcSettingsMore"><summary><span class="ww-cc-disclosure-title">Engineering settings</span><span class="ww-cc-disclosure-value" id="wwCcSettingsSummary"></span></summary><div class="ww-rd-config-table ww-cc-settings-table">' + secondary + '</div></details>' : '')
                + '<details class="ww-cc-null" id="wwCcNullDetails"><summary><span class="ww-rd-config-label ww-cc-disclosure-title" id="wwCcNullLabel">Missing samples</span><span class="ww-cc-disclosure-value" id="wwCcNullCurrent"></span></summary>'
                // One label (the disclosure title), one dropdown and its explanation: the current value is the collapsed summary only.
                + '<div class="ww-cc-setting-field"><select class="ww-rd-sort" id="wwCcSettingNullPolicy" aria-labelledby="wwCcNullLabel">' + policyOptions + '</select>'
                + '<p class="ww-rd-readonly-note ww-cc-setting-hint" id="wwCcNullHint"></p></div>'
                + '<div class="ww-rd-config-table ww-cc-settings-table" id="wwCcEstimation" hidden>'
                + row('Method', 'wwCcSettingEstimationMethod', '<select class="ww-rd-sort" id="wwCcSettingEstimationMethod">' + estimationOptions + '</select>')
                + row('Maximum gap', 'wwCcSettingMaxGap', '<div class="ww-pu-value-suffix-group"><input type="number" min="1" step="1" inputmode="numeric" class="ww-rd-sort" id="wwCcSettingMaxGap" placeholder="e.g. 3"><span class="ww-pu-suffix">samples</span></div>')
                + '<div class="ww-cc-setting-radius" id="wwCcRadiusRow" hidden>' + row('Radius', 'wwCcSettingRadius', '<div class="ww-pu-value-suffix-group"><input type="number" min="1" step="1" inputmode="numeric" class="ww-rd-sort" id="wwCcSettingRadius" placeholder="e.g. 2"><span class="ww-pu-suffix">samples each side</span></div>') + '</div>'
                + '</div></details>';
        }
        function setValue(node, value) { if (node && node.value !== value) node.value = value; }
        function sync(session) {
            const s = session.settings, id = session.operationId;
            const authorityNow = authority(session);
            if (id === 'multiply_constant') setValue(q('wwCcSettingConstant'), s.constant);
            if (id === 'rocof') { setValue(q('wwCcSettingRocofMethod'), s.rocofMethod); setValue(q('wwCcSettingRocofWindow'), s.rocofWindowMs); }
            if (id === 'rms') {
                const f = frequency(s, authorityNow), select = q('wwCcSettingFrequency');
                const desired = [f.recording ? ['recording', 'Recording (' + f.recording.value + ' Hz)'] : null,
                    f.needsChoice && !f.recording ? ['', 'Select frequency'] : null, ['50', '50 Hz'], ['60', '60 Hz']].filter(Boolean);
                const fingerprint = JSON.stringify(desired);
                if (select.dataset.options !== fingerprint) {
                    select.replaceChildren(...desired.map(([value, text]) => { const o = document.createElement('option'); o.value = value; o.textContent = text; if (value === '') o.disabled = true; return o; }));
                    select.dataset.options = fingerprint;
                }
                select.value = f.mode === 'recording' ? 'recording' : f.mode === 'explicit' ? String(f.hz) : '';
                q('wwCcSettingWindow').textContent = f.hz ? '1 cycle (' + cycleMs(f.hz) + ' ms), true RMS' : 'Set the nominal frequency first';
                q('wwCcSettingsSummary').textContent = q('wwCcSettingWindow').textContent;
                if (!f.hz && autoOpened !== built) { q('wwCcSettingsMore').open = true; autoOpened = built; }
            }
            if (WW_CC_OPERATIONS[id]?.arity === 'power' || WW_CC_OPERATIONS[id]?.arity === 'three_phase_power') {
                const authorityFacts = facts()?.frequency_authority, hz = authorityFacts?.common_hz;
                const origin = authorityFacts?.members?.length === 1 ? ORIGIN_TEXT[authorityFacts.members[0][2]] || 'from the recording' : 'from the recordings';
                q('wwCcSettingPowerFrequency').textContent = Number.isFinite(hz) ? hz + ' Hz (' + origin + ')' : 'Taken from the recording';
                q('wwCcSettingWindow').textContent = Number.isFinite(hz) ? '1 cycle (' + cycleMs(hz) + ' ms), fundamental phasors' : '1 cycle at the nominal frequency';
                q('wwCcSettingsSummary').textContent = [q('wwCcSettingPowerFrequency').textContent, Number.isFinite(hz) ? '1 cycle (' + cycleMs(hz) + ' ms)' : '1 cycle', 'Passive sign convention'].join(' · ');
                // An assumed or unknown frequency is an advisory: it is never left behind a collapsed disclosure.
                if (authorityFacts && (!Number.isFinite(hz) || authorityFacts.members?.[0]?.[2] === 'assumed_default') && autoOpened !== built) { q('wwCcSettingsMore').open = true; autoOpened = built; }
            }
            const policy = nullHandling(id, s).policy, zero = q('wwCcSettingNullPolicy').querySelector('option[value="treat_null_as_zero"]');
            zero.disabled = id === 'rocof'; zero.title = id === 'rocof' ? 'A missing frequency sample is not 0 Hz.' : '';
            setValue(q('wwCcSettingNullPolicy'), policy);
            q('wwCcNullCurrent').textContent = WW_CC_NULL_POLICIES[policy].label;
            q('wwCcNullHint').textContent = WW_CC_NULL_POLICIES[policy].hint;
            const estimate = policy === 'estimate_missing_data';
            q('wwCcEstimation').hidden = !estimate; q('wwCcRadiusRow').hidden = !(estimate && s.estimationMethod === 'local_mean');
            setValue(q('wwCcSettingEstimationMethod'), s.estimationMethod); setValue(q('wwCcSettingMaxGap'), s.maxGapValue); setValue(q('wwCcSettingRadius'), s.localMeanRadius);
            // A non-default policy or an unfinished estimation setting is never hidden behind a collapsed disclosure.
            if (policy !== 'propagate_null' && autoOpened !== built) { q('wwCcNullDetails').open = true; autoOpened = built; }
        }
        function render() {
            const session = getSession();
            const active = !!session && session.operationId !== 'line_to_line_voltage' && !!session.settings;
            root.hidden = !active;
            if (!active) { built = ''; body.replaceChildren(); return; }
            build(session);
            sync(session);
        }
        // Presentation events only edit the draft through the owner; selects commit immediately, numbers on every input (debounced
        // validation) and again, immediately, on change (Enter or blur).
        body.addEventListener('input', event => {
            const session = getSession(); if (!session || !event.target.matches('input[type="number"]')) return;
            const patch = patchFor(event.target); if (patch) commit(session.sessionId, patch, { typing: true });
        });
        body.addEventListener('change', event => {
            const session = getSession(); if (!session) return;
            const patch = patchFor(event.target, session); if (patch) commit(session.sessionId, patch, { typing: false });
        });
        function patchFor(target) {
            switch (target.id) {
                case 'wwCcSettingConstant': return { constant: target.value };
                case 'wwCcSettingFrequency': return { frequency: target.value === 'recording' ? { chosen: true, mode: 'recording', value: '' } : { chosen: true, mode: 'explicit', value: target.value } };
                case 'wwCcSettingRocofMethod': return { rocofMethod: target.value };
                case 'wwCcSettingRocofWindow': return { rocofWindowMs: target.value };
                case 'wwCcSettingNullPolicy': return { nullPolicy: target.value };
                case 'wwCcSettingEstimationMethod': return { estimationMethod: target.value };
                case 'wwCcSettingMaxGap': return { maxGapValue: target.value };
                case 'wwCcSettingRadius': return { localMeanRadius: target.value };
                default: return null;
            }
        }
        return Object.freeze({ render, close() { built = ''; root.hidden = true; body.replaceChildren(); } });
    };
})();

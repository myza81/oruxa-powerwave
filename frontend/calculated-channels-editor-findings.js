// C3 + 2C Stage 2: Layout B. One compact overall status and ONE centralized findings area (no per-row validation boxes). Presentation only:
// the findings, their severity, the acknowledgement digests and the pending checks all come from the backend preflight. This module maps
// them to plain language (DEC-226: no reason codes, no API flag names) and never decides eligibility.
(() => {
    'use strict';
    if (window.wwCcValidationPresentation) return;
    // Plain wording keyed by the acknowledgement id (presentation of the backend's own acknowledgement kinds, not a policy).
    const ACKNOWLEDGEMENTS = {
        phase_pairing: { title: 'Phase pairing could not be confirmed from the channel names.', label: 'Each voltage and current pair is the same phase' },
        voltage_reference: { title: 'The voltage reference is not named in the channels.', label: 'These voltages are phase-to-ground' },
        rms_override: { title: null, label: 'Calculate RMS anyway' },
        rocof_override: { title: 'This channel’s quantity is not identified.', label: 'This channel is frequency in Hz' },
    };
    const PARAMETER_LOCATIONS = { constant: 'Constant', rms_nominal_frequency: 'Nominal frequency', rocof_parameters: 'ROCOF settings',
        null_policy: 'Missing samples', require_manual_value: 'Missing samples' };
    const PENDING_TEXT = { samples_check_deferred: 'Not checked against the recorded samples yet.' };
    const STATES = { incomplete: 'Incomplete configuration', validating: 'Validating…', blocked: 'Blocked', confirm: 'Confirmation required',
        further: 'Further checks required', valid: 'Configuration valid', unavailable: 'Validation unavailable' };
    const ownsLocation = message => /^(Input \d|The (voltage|current) input )/.test(message);
    function location(session, finding) {
        if (finding.input_index !== null && finding.input_index !== undefined) {
            const roles = wwCcPowerRoles(session.operationId);
            if (roles.length) return roles[finding.input_index]?.label || '';
            return WW_CC_OPERATIONS[session.operationId]?.arity === 'multi' ? 'Input ' + (finding.input_index + 1) : '';
        }
        return PARAMETER_LOCATIONS[finding.check_id] || '';
    }
    // The pure presentation model: { state, text, items[], attention, details }. `snapshot` is the validation controller's snapshot.
    window.wwCcValidationPresentation = (snapshot, session) => {
        const base = { state: '', text: '', items: [], attention: 0, details: 0 };
        if (!session || snapshot.state === 'idle') return base;
        const items = [];
        const add = (kind, text, extra = {}) => items.push({ kind, text, location: '', ack: null, ...extra });
        if (snapshot.state === 'incomplete') {
            for (const text of snapshot.missing) add('pending', text);
            return { ...base, state: 'incomplete', text: STATES.incomplete, items, details: items.length };
        }
        if (snapshot.state === 'unavailable') { add('pending', snapshot.message); return { ...base, state: 'unavailable', text: STATES.unavailable, items, details: 1 }; }
        const response = snapshot.response;
        if (!response) { for (const text of snapshot.missing) add('pending', text); return { ...base, state: 'validating', text: STATES.validating, items, details: items.length }; }
        let blocked = false, confirm = false, incomplete = false, further = false;
        for (const f of response.findings) {
            const where = location(session, f), ack = f.acknowledgement;
            const text = ownsLocation(f.message) ? f.message : where ? where + ': ' + f.message : f.message;
            if (f.severity === 'blocker') { blocked = true; add('blocker', text); continue; }
            if (f.severity === 'acknowledgement_required' && ack) {
                const copy = ACKNOWLEDGEMENTS[ack.id] || { title: null, label: 'I confirm this' };
                // The redesigned editor offers no escape hatch for a known incompatible quantity (DEC-190 follow-up): the backend's own
                // classification (`not_frequency`) removes the acknowledgement and the finding reads as a blocker.
                if (ack.id === 'rocof_override' && f.detail?.status === 'not_frequency') {
                    blocked = true; add('blocker', 'This channel is classified as ' + f.detail.engineering_type + '. ROCOF needs a frequency channel.'); continue;
                }
                confirm = true;
                const reason = ack.id === 'rms_override' ? f.message : (copy.title || f.message);
                add('acknowledgement', (where && ack.id !== 'rms_override' && f.input_index !== null && f.input_index !== undefined ? where + ': ' : '') + reason,
                    { ack: { id: ack.id, digest: ack.digest, checked: false, label: copy.label, stale: snapshot.stale.includes(ack.id) } });
                continue;
            }
            if (f.severity === 'advisory' && ack && ack.state === 'acknowledged') {
                const copy = ACKNOWLEDGEMENTS[ack.id] || { title: null, label: 'I confirm this' };
                add('acknowledged', copy.title || f.message, { ack: { id: ack.id, digest: ack.digest, checked: true, label: copy.label, stale: false } });
                continue;
            }
            if (f.severity === 'advisory') { add('advisory', text); continue; }
            if (f.severity === 'pending') {
                if (f.code === 'inputs_incomplete' || f.code === 'parameter_required') incomplete = true; else further = true;
                add('pending', PENDING_TEXT[f.code] || text, { code: f.code });
            }
        }
        // While something blocks the configuration the sample checks are not attempted; saying so is noise until it is fixed.
        if (blocked) for (let i = items.length - 1; i >= 0; i--) if (items[i].code === 'samples_check_deferred') items.splice(i, 1);
        const refining = snapshot.state === 'validating';
        const attention = items.filter(i => i.kind === 'blocker' || i.kind === 'acknowledgement').length;
        const state = blocked ? 'blocked' : confirm ? 'confirm' : incomplete ? 'incomplete' : refining ? 'validating' : further ? 'further' : 'valid';
        return { state, text: STATES[state], items, attention, details: items.length };
    };

    // The status box's one-line context (presentation only; it states the model's own state and never decides it). The sentences that ask for
    // the next action live here and nowhere else: the workflow line stays silent while this box carries the same condition.
    // Semantic icons from the application icon registry (WW_TOOL_ICONS): one per validation state, never an inference of readiness.
    const STATUS_ICONS = { incomplete: 'CC_STATUS_WARNING', validating: 'CC_STATUS_VALIDATING', blocked: 'CC_STATUS_BLOCKED', confirm: 'CC_STATUS_CONFIRM',
        further: 'CC_STATUS_FURTHER', valid: 'CC_STATUS_VALID', unavailable: 'CC_STATUS_WARNING' };
    function inputsNeeded(session) {
        const operation = WW_CC_OPERATIONS[session.operationId], roles = wwCcPowerRoles(session.operationId);
        if (operation?.arity === 'three_phase_power') return 'Assign the Voltage and Current inputs of each pair';
        if (roles.length) return 'Assign the ' + roles.map(role => role.label).join(' and ') + ' inputs';
        return operation?.arity === 'multi' ? 'Assign at least two inputs' : 'Assign the input channel';
    }
    window.wwCcValidationSentence = (model, snapshot, session, structure) => {
        if (model.state === 'blocked') return 'Resolve the items to review.';
        if (model.state === 'confirm') return 'Confirm the items to review.';
        if (model.state === 'unavailable') return 'Change the configuration to try again.';
        if (model.state === 'further') return model.items.find(item => item.kind === 'pending')?.text || '';
        if (model.state !== 'incomplete') return '';
        if (structure === 'unresolved') return 'Review the assigned inputs to continue.';
        if (structure !== 'complete') return inputsNeeded(session) + ' to continue.';
        return snapshot.missing.length === 1 ? snapshot.missing[0].replace(/\.$/, '') + ' to continue.' : 'Enter the required settings to continue.';
    };

    window.wwCcCreateFindingsPanel = ({ getSession, acknowledge }) => {
        const root = document.getElementById('wwCcFindings');
        const panel = document.getElementById('wwCcFindingsPanel');
        const box = document.getElementById('wwCcValidationStatus');
        const icon = document.getElementById('wwCcValidationIcon');
        const detailNode = document.getElementById('wwCcValidationDetail');
        const operandRoot = document.getElementById('wwCcOperandEditor');
        const chip = document.getElementById('wwCcValidationChip');
        const toggle = document.getElementById('wwCcFindingsToggle');
        const list = document.getElementById('wwCcFindingsList');
        let expanded = false, seen = new Set(), sessionId = '', lastItems = '', latest = null;
        function render(snapshot) {
            latest = snapshot;
            const session = getSession();
            const model = window.wwCcValidationPresentation(snapshot, session);
            const active = !!session && session.operationId !== 'line_to_line_voltage' && session.settings && model.state !== '';
            root.hidden = !active;
            if (!active) { panel.hidden = true; paintStatus('', '', ''); list.replaceChildren(); sessionId = ''; seen = new Set(); expanded = false; lastItems = ''; return; }
            if (session.sessionId !== sessionId) { sessionId = session.sessionId; seen = new Set(); expanded = false; }
            paintStatus(model.state, model.text, window.wwCcValidationSentence(model, snapshot, session, operandRoot.dataset.structure || 'empty'));
            // New blockers or mandatory acknowledgements open the details by themselves; the engineer's own collapse then persists
            // until another one appears.
            let revealed = false;
            for (const item of model.items) {
                if (item.kind !== 'blocker' && item.kind !== 'acknowledgement') continue;
                const key = item.kind + '|' + item.text + '|' + (item.ack?.digest || '');
                if (!seen.has(key)) { seen.add(key); expanded = true; revealed = true; }
            }
            toggle.hidden = !model.details;
            const label = model.attention ? model.attention + (model.attention === 1 ? ' item' : ' items') + ' to review' : model.details ? 'Details' : '';
            toggle.textContent = (expanded ? '▾ ' : '▸ ') + label;
            toggle.setAttribute('aria-expanded', String(expanded));
            panel.hidden = !expanded || !model.details;
            const markup = model.items.map(itemHtml).join('');
            if (markup !== lastItems) {
                const focused = document.activeElement?.dataset?.ackId;
                list.innerHTML = markup; lastItems = markup;
                if (focused) list.querySelector('[data-ack-id="' + focused + '"]')?.focus({ preventScroll: true });
            }
            // A new blocker or required acknowledgement is brought into view inside the scrolling card (never moves the page).
            if (revealed) requestAnimationFrame(() => panel.scrollIntoView({ block: 'nearest', inline: 'nearest' }));
        }
        // Writes only what changed, so the live region announces a real change once.
        function paintStatus(state, title, detail) {
            if (chip.textContent !== title) chip.textContent = title;
            if (detailNode.textContent !== detail) detailNode.textContent = detail;
            detailNode.hidden = !detail;
            const key = STATUS_ICONS[state] || '';
            if ((icon.dataset.wwIcon || '') !== key) {
                if (key) wwSetToolIcon(icon, key); else { icon.replaceChildren(); delete icon.dataset.wwIcon; }
            }
            chip.dataset.state = state; box.dataset.state = state;
        }
        const itemIcon = { blocker: '×', acknowledgement: '!', acknowledged: '✓', advisory: 'i', pending: '…' };
        function itemHtml(item) {
            const ack = item.ack ? '<label class="ww-cc-finding-ack"><input type="checkbox" data-ack-id="' + escapeHtml(item.ack.id) + '"' + (item.ack.checked ? ' checked' : '') + '> <span>'
                + escapeHtml(item.ack.label) + '</span></label>' + (item.ack.stale ? '<span class="ww-rd-readonly-note ww-cc-finding-stale">The inputs changed. Confirm again.</span>' : '') : '';
            return '<li class="ww-cc-finding" data-kind="' + item.kind + '"><span class="ww-cc-finding-icon" aria-hidden="true">' + itemIcon[item.kind] + '</span>'
                + '<div class="ww-cc-finding-body"><span class="ww-cc-finding-text">' + escapeHtml(item.text) + '</span>' + ack + '</div></li>';
        }
        toggle.addEventListener('click', () => {
            expanded = !expanded; toggle.setAttribute('aria-expanded', String(expanded));
            if (latest) render(latest);
        });
        list.addEventListener('change', event => {
            const box = event.target.closest('[data-ack-id]');
            if (box) acknowledge(box.dataset.ackId, box.checked);
        });
        return Object.freeze({ render, close() { root.hidden = true; panel.hidden = true; list.replaceChildren(); paintStatus('', '', ''); sessionId = ''; seen = new Set(); expanded = false; lastItems = ''; } });
    };
})();

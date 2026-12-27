// C1 presentation and authoritative metadata reads only; editing is owned by the
// existing draft lifecycle. No request, calculation, unit/phase/form detector.
(() => {
    'use strict';
    if (window.wwCcCreateOperandEditor) return;
    // DEC-190 redesigned-editor follow-up: producer classification only.
    // Canonical Undefined is provisional; absent/future values are not Undefined.
    // The backend and legacy acknowledgement contract remains unchanged.
    window.wwCcInputQuantityRestriction = (signal, operationId) => {
        if (operationId !== 'rocof') return '';
        const quantity = signal?.engineeringType;
        if (quantity === 'Frequency' || quantity === 'Undefined') return '';
        return 'ROCOF requires a Frequency or Undefined channel. '
            + (ANALOG_GROUP_ORDER.includes(quantity) ? 'This channel is classified as ' + quantity + '.'
                : 'Engineering classification is missing or unrecognized.');
    };
    window.wwCcCreateOperandEditor = ({ getSession, getManualRole, assign, remove, move, onRender }) => {
        const root = document.getElementById('wwCcOperandEditor');
        const fallback = document.getElementById('wwCcOperandFoundation');
        const list = document.getElementById('wwCcOperandList');
        const action = document.getElementById('wwCcOperandAssign');
        const selection = document.getElementById('wwCcOperandSelection');
        const selectionName = document.getElementById('wwCcOperandSelectionName');
        const selectionRecording = document.getElementById('wwCcOperandSelectionRecording');
        // The former native button supplied the selected text's font family.
        // Preserve that actual shared-control family on read-only presentation,
        // without hardcoding a platform font or duplicating its type scale.
        selection.style.fontFamily = getComputedStyle(action).fontFamily;
        const reason = document.getElementById('wwCcOperandActionReason');
        const status = document.getElementById('wwCcOperandStatus');
        const stepState = document.getElementById('wwCcStepInputsState');
        const nodes = new Map(), lastLabels = new Map(), removed = new Set(), recordingNumbers = new Map();
        let frame = null, serial = 0, restoreFocus = null, power = null, restrictionRole = null;
        const supported = session => ['unary', 'multi', 'power', 'three_phase_power'].includes(WW_CC_OPERATIONS[session?.operationId]?.arity);
        const refFor = signal => signal.origin === 'raw'
            ? { kind: 'source', source_id: signal.sourceId, channel_name: signal.name }
            : { kind: 'calculated', calculated_channel_id: signal.calculatedChannelId };
        function blocker(signal) {
            if (!signal) return '';
            const d = signal.definition;
            if (signal.origin === 'calculated') {
                if (d.frequency_staleness?.state === 'stale') return 'Frequency-stale result cannot be assigned to a new calculation.';
                if (d.timing_status === 'incompatible') return 'Retained result has incompatible input timing.';
                // DTO enums, not a generic "Verified only" rule. See DEC-213
                // _compute_provenance and generic _check_creation_authority.
                if (d.calibration_provenance_status === 'blocked_invalid') return 'Physical calibration is invalid.';
                if (d.calibration_provenance_status === 'blocked_structural') return 'Input dependency provenance is blocked.';
            } else if (d.calibration_status === 'invalid') return 'Physical calibration is invalid.';
            return '';
        }
        function duplicateReason(ref, role, occurrences = getSession()?.occurrences || []) {
            const roles = wwCcPowerRoles(getSession()?.operationId);
            if (roles.length !== 6 || !ref || !role) return '';
            const other = occurrences.find(o => o.role !== role && wwCcPowerRefKey(o.channelRef) === wwCcPowerRefKey(ref));
            return other ? 'Already assigned to ' + roles.find(r => r.id === other.role).label + '.' : '';
        }
        function roleRestriction(signal, role, replacingAll = false) {
            const descriptor = wwCcPowerRoles(getSession()?.operationId).find(r => r.id === role);
            return wwCcInputQuantityRestriction(signal, getSession()?.operationId)
                || wwCcPowerRoleRestriction(signal, descriptor?.kind)
                || (!replacingAll && signal ? duplicateReason(refFor(signal), role) : '');
        }
        const assignmentReason = (signal, role, replacingAll = false) => roleRestriction(signal, role, replacingAll) || blocker(signal);
        function refreshRestrictions() {
            const session = getSession();
            // C2-B duplicates depend on the six assignments as well as target.
            // Paint existing keyed rows only, never rebuild their hierarchy.
            const next = JSON.stringify([session?.operationId, getManualRole(), WW_CC_OPERATIONS[session?.operationId]?.arity === 'three_phase_power' ? session.editVersion : null]);
            if (next === restrictionRole) return;
            restrictionRole = next;
            window.wwCcAvailableNavigator?.refreshRoleRestrictions();
        }
        function sourceLabel(id, compact = false) {
            const s = ww.sourceChannelsData.get(id)?.source;
            if (!s) return '';
            for (const sourceId of ww.sourceChannelsData.keys()) if (!recordingNumbers.has(sourceId)) recordingNumbers.set(sourceId, ++serial);
            const file = recordingCfgFilename(s) || recordingDisplayName(s);
            // Shared displayed Trigger policy; a raw recorder clock stays
            // explicitly unverified. This never establishes timing eligibility.
            const clock = wwHcgTrigger(s)?.full || '';
            const sameFile = [...ww.sourceChannelsData.values()].filter(data => {
                const other = data.source;
                return (recordingCfgFilename(other) || recordingDisplayName(other)) === file;
            });
            const collision = sameFile.filter(data => data.source.trigger_time_utc === s.trigger_time_utc).length > 1;
            const unverified = s.time_basis === 'unknown' && !s.time_reference_interpretation;
            return [file, !compact || sameFile.length > 1 ? clock : unverified ? '(timezone unverified)' : '', collision ? 'Recording ' + recordingNumbers.get(id) : ''].filter(Boolean).join(' · ');
        }
        function describe(signal) {
            const p = signal.origin === 'raw' ? { complete: true, sourceIds: [signal.sourceId] } : wwCcNavigator.provenance(signal.calculatedChannelId);
            const provenance = p?.complete && p.sourceIds.length === 1 ? sourceLabel(p.sourceIds[0])
                : p?.complete ? 'Multiple Sources' : 'Unresolved Sources';
            return { key: signal.key,
                text: signal.origin === 'raw' ? wwChannelDisplayName(signal.sourceId, signal.name) : wwCalculatedChannelDisplayText(signal.definition),
                html: signal.origin === 'raw' ? wwChannelDisplayNameHtml(signal.sourceId, signal.name) : wwCalculatedChannelNameHtml(signal.definition),
                unit: signal.unit || '', provenance,
                rowProvenance: p?.complete && p.sourceIds.length === 1 ? sourceLabel(p.sourceIds[0], true) : provenance,
                blocker: blocker(signal) };
        }
        function resolve(ref) {
            // Same producer authorities as Signal Catalogue, bounded to an
            // assigned reference. Do not scan the full catalogue for every row.
            if (ref.kind === 'calculated') {
                const d = ww.calculatedChannels.get(ref.calculated_channel_id);
                return d ? wwSignalFromCalculatedChannel(d) : null;
            }
            const data = ww.sourceChannelsData.get(ref.source_id);
            const d = data?.analog_channels.find(channel => channel.name === ref.channel_name);
            return d ? { key: 'raw:analog:' + wwChannelKey(ref.source_id, ref.channel_name), origin: 'raw',
                sourceId: ref.source_id, name: d.name, unit: d.unit, engineeringType: d.engineering_type, definition: d } : null;
        }
        function candidate(role) {
            const key = window.wwCcAvailableNavigator?.selectedKey;
            let signal = key ? wwSignalCatalogueGet(key) : null;
            if (!signal || signal.signalType !== 'analog') return { reason: key ? 'Selected channel is unavailable. Choose an available channel.' : 'Choose a channel in Available Channels.' };
            // Re-read the bounded producer even before a catalogue publication.
            if (getSession()?.operationId === 'rocof') signal = resolve(refFor(signal));
            if (!signal) return { reason: 'Selected channel is unavailable. Choose an available channel.' };
            return { signal, ref: refFor(signal), reason: assignmentReason(signal, role) };
        }
        function assigned(occurrence) {
            const signal = resolve(occurrence.channelRef);
            let label = lastLabels.get(occurrence.instanceId);
            if (signal) { label = describe(signal); lastLabels.set(occurrence.instanceId, label); removed.delete(label.key); }
            label = label || { text: 'Unavailable input', html: 'Unavailable input', provenance: '', unit: '' };
            const unavailable = !signal ? removed.has(label.key) ? 'Channel removed. Remove or replace this input.' : 'Channel inventory unavailable; assignment retained.' : assignmentReason(signal, occurrence.role);
            return { ...label, unavailable, state: !signal ? removed.has(label.key) ? 'unresolved' : 'unavailable' : unavailable ? 'blocked' : 'provisional' };
        }
        function row(occurrence, index, length, arity) {
            let node = nodes.get(occurrence.instanceId);
            if (!node) {
                node = document.createElement('li'); node.className = 'ww-cc-operand-row'; node.dataset.occurrenceId = occurrence.instanceId;
                node.innerHTML = '<span class="ww-cc-operand-operator" aria-hidden="true"></span><div class="ww-cc-operand-content"><span class="ww-rd-recording-item-name"></span><span class="ww-rd-recording-item-meta"></span><span class="ww-rd-readonly-note" hidden></span></div><div class="ww-cc-operand-controls"><button type="button" class="ww-rd-edit-btn" data-operand-action="up">↑</button><button type="button" class="ww-rd-edit-btn" data-operand-action="down">↓</button><button type="button" class="ww-rd-edit-btn" data-operand-action="remove">×</button></div>';
                nodes.set(occurrence.instanceId, node);
            }
            const label = assigned(occurrence), unavailable = label.unavailable;
            node.dataset.state = label.state;
            node.querySelector('.ww-cc-operand-operator').textContent = arity === 'multi' && index ? getSession().operationId === 'addition' ? '+' : '−' : '';
            const content = node.querySelector('.ww-cc-operand-content');
            if (content.children[0].innerHTML !== label.html) content.children[0].innerHTML = label.html;
            content.children[1].textContent = [label.unit, label.rowProvenance].filter(Boolean).join(' · ');
            content.children[2].textContent = unavailable || ''; content.children[2].hidden = !unavailable;
            node.title = [label.text, label.unit, label.provenance, unavailable].filter(Boolean).join('\n');
            node.setAttribute('aria-label', 'Input ' + (index + 1) + ': ' + node.title.replaceAll('\n', ', '));
            for (const [i, command] of ['up', 'down', 'remove'].entries()) {
                const button = node.lastElementChild.children[i];
                button.hidden = command !== 'remove' && arity !== 'multi';
                button.disabled = command === 'up' && index === 0 || command === 'down' && index === length - 1;
                button.setAttribute('aria-label', (command === 'remove' ? 'Remove' : 'Move ' + command) + ' input ' + (index + 1) + ': ' + label.text);
            }
            return node;
        }
        function render() {
            frame = null;
            const session = getSession();
            const active = supported(session);
            // Presentation ownership must retire before the unsupported-arity
            // return (e.g. power -> context), not only during an active render.
            const arity = WW_CC_OPERATIONS[session?.operationId]?.arity;
            const isPower = active && (arity === 'power' || arity === 'three_phase_power');
            root.classList.toggle('ww-cc-power-editor', isPower);
            root.hidden = !active; fallback.hidden = active || session?.operationId === 'line_to_line_voltage';
            if (!active) return;
            document.getElementById('wwCcPowerPairing').hidden = !isPower;
            root.dataset.editVersion = String(session.editVersion);
            document.getElementById('wwCcOperandOperation').textContent = WW_CC_OPERATIONS[session.operationId].label;
            document.getElementById('wwCcOperandLabel').textContent = isPower ? 'Electrical roles' : arity === 'multi' ? 'Input channels' : 'Input channel';
            const live = new Set(session.occurrences.map(o => o.instanceId));
            for (const id of lastLabels.keys()) if (!live.has(id)) lastLabels.delete(id);
            for (const [id, node] of nodes) if (!live.has(id)) { node.remove(); nodes.delete(id); lastLabels.delete(id); }
            if (isPower) power.render();
            else {
                let cursor = list.firstElementChild;
                session.occurrences.forEach((o, i) => { const node = row(o, i, session.occurrences.length, arity); if (node === cursor) cursor = cursor.nextElementSibling; else list.insertBefore(node, cursor); });
            }
            const target = isPower ? power.targetRole : null;
            refreshRestrictions();
            const selected = candidate(target);
            let message = selected.reason;
            // Presentation only: retain the catalogue identity and role target
            // while the transient pair workflow or an applied pair is shown.
            selection.hidden = isPower && (!!session.pairing || power.pickerOpen);
            const occupied = target && session.occurrences.some(o => o.role === target);
            const roles = wwCcPowerRoles(session.operationId);
            const roleLabel = roles.find(role => role.id === target)?.label;
            const verb = isPower ? (occupied ? 'Replace ' + roleLabel + ' input with ' : 'Set ' + roleLabel + ' input to ')
                : arity === 'multi' ? 'Add ' : session.occurrences.length ? 'Replace with ' : 'Set input to ';
            const targetInstruction = arity === 'three_phase_power' ? 'Select an electrical role.' : 'Select a Voltage or Current role.';
            if (isPower && !target) message = session.pairing ? 'Choose Manual to edit roles.' : targetInstruction;
            if (selected.signal) {
                const label = describe(selected.signal);
                selectionName.innerHTML = label.html;
                selectionRecording.textContent = label.provenance;
                selectionRecording.hidden = !label.provenance;
                // Native attributes use the shared plain channel display name.
                action.setAttribute('aria-label', verb + label.text + ', ' + label.provenance);
                if (!message && arity === 'unary' && session.occurrences[0] && JSON.stringify(session.occurrences[0].channelRef) === JSON.stringify(selected.ref)) message = 'This input is already assigned.';
                if (!message && target && session.occurrences.some(o => o.role === target && wwCcPowerRefKey(o.channelRef) === wwCcPowerRefKey(selected.ref))) message = 'This input is already assigned.';
                if (isPower && !target) action.setAttribute('aria-label', message + ' Selected: ' + label.text + ', ' + label.provenance);
            } else {
                selectionName.textContent = window.wwCcAvailableNavigator?.selectedKey ? selected.reason : 'No channel selected';
                selectionRecording.textContent = ''; selectionRecording.hidden = true;
                action.setAttribute('aria-label', message);
            }
            action.disabled = !!message;
            action.title = action.getAttribute('aria-label') + (selected.signal && message ? '\n' + message : '');
            const count = session.occurrences.length;
            const unavailable = isPower ? session.occurrences.some(o => ['unresolved', 'unavailable'].includes(assigned(o).state))
                : [...nodes.values()].some(n => ['unresolved', 'unavailable'].includes(n.dataset.state));
            root.dataset.structure = !count ? 'empty' : unavailable ? 'unresolved' : count >= (isPower ? roles.length : arity === 'multi' ? 2 : 1) ? 'complete' : 'incomplete';
            // Structure only. Validation has one overall status (the chip in the findings area), so no validation wording lives here.
            status.textContent = arity === 'three_phase_power' ? (count === 6 ? 'All six roles assigned.' : 'Assign six electrical roles.')
                : isPower ? (count === 2 ? 'Both roles assigned.' : 'Assign Voltage and Current.')
                : !count ? (arity === 'multi' ? 'Add at least two inputs.' : 'Set an input.')
                : root.dataset.structure === 'incomplete' ? 'Add another input.' : '';
            status.hidden = true; // the inputs step marker below carries the same structure
            const need = isPower ? roles.length : arity === 'multi' ? 2 : 1, structure = root.dataset.structure;
            const marker = structure === 'complete' ? 'Inputs assigned' : structure === 'unresolved' ? 'Needs attention'
                : structure === 'incomplete' ? (arity === 'multi' ? count + ' input · add another' : count + ' of ' + need + ' assigned') : '';
            if (stepState.textContent !== marker) stepState.textContent = marker;
            // ONE instruction: the next action. A guardrail or blocker reason always wins; the rest follows the workflow.
            let instruction = '', guardrail = false;
            const unassignedKind = roles.find(role => role.id === target)?.kind === 'current' ? 'current' : 'voltage';
            if (isPower && (session.pairing || power.pickerOpen)) instruction = ''; // the chosen pair or the chooser is the task; nothing to instruct
            else if (isPower && !target) instruction = targetInstruction;
            else if (selected.signal && message) { instruction = message; guardrail = message !== 'This input is already assigned.'; }
            else if (!selected.signal) {
                if (structure !== 'complete' || (isPower && target)) {
                    instruction = isPower ? 'Select a ' + unassignedKind + ' channel in Available Channels.' : selected.reason;
                    guardrail = !!window.wwCcAvailableNavigator?.selectedKey;
                }
            } else instruction = 'Click + to ' + (arity === 'multi' ? 'add the selected channel.' : (isPower ? occupied : session.occurrences.length) ? 'replace the assigned input.' : 'assign the selected channel.');
            if (reason.textContent !== instruction) reason.textContent = instruction;
            reason.hidden = !instruction; reason.dataset.kind = guardrail ? 'guardrail' : 'next';
            const retainedKeys = new Set([...lastLabels.values()].map(label => label.key));
            for (const key of removed) if (!retainedKeys.has(key)) removed.delete(key);
            onRender?.();
            if (restoreFocus) {
                const row = nodes.get(restoreFocus.id);
                const requested = row?.querySelector('[data-operand-action="' + restoreFocus.command + '"]');
                const target = requested && !requested.disabled ? requested : row?.querySelector('[data-operand-action="remove"]')
                    || (!action.disabled ? action : document.getElementById('wwCcOperandOperation'));
                target.focus({ preventScroll: true }); restoreFocus = null;
            }
        }
        function schedule() { if (frame === null && getSession()) frame = requestAnimationFrame(render); }
        action.addEventListener('click', () => { const s = getSession(); if (s) assign(s.sessionId); });
        list.addEventListener('click', event => {
            const button = event.target.closest('[data-operand-action]'); if (!button) return;
            const s = getSession(), id = button.closest('[data-occurrence-id]').dataset.occurrenceId;
            if (!s) return;
            const command = button.dataset.operandAction;
            if (command === 'remove') {
                const index = s.occurrences.findIndex(o => o.instanceId === id);
                restoreFocus = { id: s.occurrences[index + 1]?.instanceId || s.occurrences[index - 1]?.instanceId, command: 'remove' };
                remove(s.sessionId, id);
            } else {
                restoreFocus = { id, command };
                move(s.sessionId, id, command === 'up' ? -1 : 1);
            }
            schedule();
        });
        document.getElementById('wwCcAvailableList').addEventListener('ww-cc-available-selection-change', schedule);
        return Object.freeze({ candidate, schedule, resolve, refFor, sourceLabel, blocker, roleRestriction, duplicateReason, assignmentReason, describe, assigned,
            connectPower(presenter) { power = presenter; },
            start() { nodes.clear(); lastLabels.clear(); list.replaceChildren(); render(); },
            remember(id, signal) { lastLabels.set(id, describe(signal)); },
            catalogue(event) {
                if (event.type === 'reset') { removed.clear(); recordingNumbers.clear(); serial = 0; }
                if (event.type === 'removed') {
                    const assigned = new Set([...lastLabels.values()].map(label => label.key));
                    for (const key of event.keys || []) if (assigned.has(key)) removed.add(key);
                    for (const id of recordingNumbers.keys()) if (!ww.sourceChannelsData.has(id)) recordingNumbers.delete(id);
                }
                schedule();
            },
            close() { if (frame !== null) cancelAnimationFrame(frame); frame = null; refreshRestrictions(); restoreFocus = null; nodes.clear(); lastLabels.clear(); removed.clear(); list.replaceChildren(); root.hidden = true; root.classList.remove('ww-cc-power-editor'); fallback.hidden = false; }
        });
    };
})();

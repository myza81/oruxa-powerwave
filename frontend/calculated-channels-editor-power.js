// Power input assignment presentation and metadata discovery. Applied refs live
// only in the existing immutable draft owner. No power validation or calculation.
(() => {
    'use strict';
    if (window.wwCcCreatePowerEditor) return;
    // Fixed request positions, not physical phases or another operation registry.
    const singleRoles = Object.freeze(['voltage', 'current'].map(kind => Object.freeze({ id: kind, kind,
        label: kind === 'voltage' ? 'Voltage' : 'Current' })));
    const threeRoles = Object.freeze([1, 2, 3].flatMap(pair => singleRoles.map(role => Object.freeze({
        id: 'pair' + pair + '_' + role.kind, kind: role.kind, pair, label: 'Pair ' + pair + ' ' + role.label }))));
    const noRoles = Object.freeze([]);
    window.wwCcPowerRoles = operationId => WW_CC_OPERATIONS[operationId]?.arity === 'three_phase_power' ? threeRoles
        : WW_CC_OPERATIONS[operationId]?.arity === 'power' ? singleRoles : noRoles;
    // One canonical identity projection for manual, navigator and atomic checks.
    window.wwCcPowerRefKey = ref => JSON.stringify(ref?.kind === 'source'
        ? ['source', ref.source_id, ref.channel_name] : ['calculated', ref?.calculated_channel_id]);
    // Projection of calculated_channel_service's Voltage-or-Undefined /
    // Current-or-Undefined input contract. Catalogue engineeringType comes
    // directly from producer engineering_type. Reuse the existing canonical
    // category mirror; missing/future metadata is not confirmed incompatible
    // and is NOT reclassified as the canonical Undefined quantity.
    window.wwCcPowerRoleRestriction = (signal, role) => {
        const expected = role === 'voltage' ? 'Voltage' : role === 'current' ? 'Current' : null;
        const quantity = signal?.engineeringType;
        return expected && ANALOG_GROUP_ORDER.includes(quantity) && quantity !== 'Undefined' && quantity !== expected
            ? quantity + ' channel cannot be assigned to the ' + expected + ' role.' : '';
    };
    window.wwCcCreatePowerEditor = ({ getSession, canEdit, inputs, applyPair, setAssociation, remove }) => {
        const root = document.getElementById('wwCcPowerPairing');
        const list = document.getElementById('wwCcOperandList');
        root.innerHTML = '<div class="ww-cc-power-mode" role="group" aria-label="Input assignment mode"><button type="button" class="ww-rd-edit-btn ww-cc-power-mode-btn" id="wwCcPowerChoose" aria-pressed="false">Automatic</button><button type="button" class="ww-rd-edit-btn ww-cc-power-mode-btn" id="wwCcPowerChange" aria-pressed="true" hidden>Automatic</button><button type="button" class="ww-rd-edit-btn ww-cc-power-mode-btn" id="wwCcPowerManual" aria-pressed="true">Manual</button></div>' +
            '<p class="ww-rd-readonly-note ww-cc-operand-note" id="wwCcPowerDiscovery" role="status"></p>' +
            '<div class="ww-cc-power-picker" id="wwCcPowerPicker" hidden><label class="ww-rd-config-label" for="wwCcPowerPair">V-I pair</label><select id="wwCcPowerPair" class="ww-rd-sort"></select>' +
            '<p class="ww-rd-readonly-note ww-cc-operand-note" id="wwCcPowerCandidateReason" hidden></p>' +
            '<div id="wwCcPowerAlternatives" class="ww-cc-power-picker" hidden><label class="ww-rd-config-label" for="wwCcPowerVoltageChoice">Voltage</label><select id="wwCcPowerVoltageChoice" class="ww-rd-sort"></select><label class="ww-rd-config-label" for="wwCcPowerCurrentChoice">Current</label><select id="wwCcPowerCurrentChoice" class="ww-rd-sort"></select></div>' +
            '<div class="ww-cc-power-actions"><button type="button" class="ww-rd-edit-btn" id="wwCcPowerConfirm" hidden disabled>Confirm pair</button><button type="button" class="ww-rd-edit-btn" id="wwCcPowerCancel">Cancel</button></div></div>' +
            '<p class="ww-rd-readonly-note ww-cc-operand-note" id="wwCcPowerAssociation" role="status" hidden></p>' +
            '<p class="ww-rd-readonly-note ww-cc-operand-note" id="wwCcPowerReference" hidden></p>' +
            '<details class="ww-cc-power-incomplete" id="wwCcPowerIncomplete" hidden><summary class="ww-rd-readonly-note"></summary><div></div></details>';
        const el = id => document.getElementById(id);
        const picker = el('wwCcPowerPicker'), select = el('wwCcPowerPair');
        const voltageChoice = el('wwCcPowerVoltageChoice'), currentChoice = el('wwCcPowerCurrentChoice');
        const roleNodes = new Map(), pairGroups = new Map();
        let targetRole = null, open = false, selectedId = '', voltage = '', current = '', message = '';
        let data = null, status = 'idle', signature = '', sourceIds = '', generation = 0, controller = null;
        const active = () => {
            const session = getSession();
            return wwCcPowerRoles(session?.operationId).length ? session : null;
        };
        const three = () => WW_CC_OPERATIONS[active()?.operationId]?.arity === 'three_phase_power';
        const roles = () => wwCcPowerRoles(active()?.operationId);
        const sourceSignature = () => JSON.stringify([...ww.sourceChannelsData.keys()].sort());
        const editable = () => { const s = active(); return s && canEdit(s.sessionId) ? s : null; };
        const entries = () => three() ? data?.three_phase_complete_sets || [] : [...(data?.automatic_pairs || []), ...(data?.candidates_needing_confirmation || [])];
        const entryId = pair => three() ? pair.set_id : pair.pair_id;
        const entry = id => entries().find(pair => entryId(pair) === id);
        const refFor = channel => channel?.source_id && channel?.channel_name
            ? { kind: 'source', source_id: channel.source_id, channel_name: channel.channel_name } : null;
        // Exact DTO snapshot, not a browser inference of electrical equivalence.
        // Any changed/insufficient supplied evidence requires renewed review.
        const evidence = pair => JSON.stringify(pair);
        function inventorySignature() {
            // Only original metadata consumed by the existing discovery resolver.
            // Aliases, catalogue selection/filtering and plotting are presentation.
            return JSON.stringify([...ww.sourceChannelsData].map(([id, source]) => [id,
                source.analog_channels.map(c => [c.name, c.engineering_type, c.unit, c.phase])]));
        }
        function clearChoice() { selectedId = ''; voltage = ''; current = ''; }
        function optionLabel(channel) {
            const signal = inputs.resolve(refFor(channel));
            const label = signal && inputs.describe(signal);
            return label ? label.text + ' — ' + label.provenance : channel.channel_name + ' — Recording unavailable';
        }
        function options(control, values, value, placeholder) {
            const desired = [['', placeholder], ...values];
            const fingerprint = JSON.stringify(desired);
            if (control.dataset.options !== fingerprint) {
                control.replaceChildren(...desired.map(([id, label]) => {
                    const option = document.createElement('option'); option.value = id; option.textContent = label; return option;
                }));
                control.dataset.options = fingerprint;
            }
            control.value = value;
        }
        function selectedRefs(pair) {
            if (!pair || status !== 'ready') return null;
            // Only the actual complete DTO, in its supplied backend order.
            if (three()) return pair.status === 'complete' && pair.pairs?.length === 3
                ? pair.pairs.flatMap(p => [refFor(p.voltage_channel), refFor(p.current_channel)]) : null;
            if (pair.status === 'automatic') return [refFor(pair.voltage_channel), refFor(pair.current_channel)];
            const v = voltage !== '' && pair.voltage_refs[Number(voltage)];
            const i = current !== '' && pair.current_refs[Number(current)];
            return v && i ? [refFor(v), refFor(i)] : null;
        }
        function refusal(refs) {
            if (!refs) return 'Choose the exact Voltage and Current references.';
            if (refs.length !== roles().length || refs.some(ref => !ref)) return 'Complete set references are unavailable.';
            const proposed = refs.map((channelRef, index) => ({ role: roles()[index].id, channelRef }));
            for (const [index, ref] of refs.entries()) {
                const signal = inputs.resolve(ref);
                if (!signal) return 'Channel inventory unavailable; choose the pair again when available.';
                const blocked = inputs.assignmentReason(signal, roles()[index].id, true)
                    || inputs.duplicateReason(ref, roles()[index].id, proposed); if (blocked) return blocked;
            }
            return '';
        }
        function applicationCurrent(sessionId, refs, association) {
            const s = editable(), pair = entry(selectedId), expected = selectedRefs(pair);
            return !!(s?.sessionId === sessionId && three() && open && status === 'ready'
                && pair?.status === 'complete' && pair.voltage_reference !== 'line_to_line'
                && signature === inventorySignature() && sourceIds === sourceSignature()
                && association.mode === 'automatic_set' && association.pairId === pair.set_id
                && association.evidence === evidence(pair) && expected?.length === 6
                && expected.every((ref, index) => ref && wwCcPowerRefKey(ref) === wwCcPowerRefKey(refs[index])));
        }
        function apply(pair) {
            const s = editable();
            if (!s || !open || pair !== entry(selectedId) || status !== 'ready') return;
            const refs = selectedRefs(pair), blocked = refusal(refs);
            if (blocked) { message = blocked; inputs.schedule(); return; }
            if (three() && pair.voltage_reference === 'line_to_line') {
                message = 'Line-to-line voltages cannot be used for three-phase power.'; inputs.schedule(); return;
            }
            if (signature !== inventorySignature()) return;
            const association = { mode: three() ? 'automatic_set' : pair.status === 'automatic' ? 'automatic' : 'confirmed_candidate',
                pairId: entryId(pair), evidence: evidence(pair), status: 'current', reason: '' };
            if (applyPair(s.sessionId, refs, association)) {
                open = false; clearChoice(); targetRole = null; message = '';
                inputs.schedule(); requestAnimationFrame(() => { if (active()?.sessionId === s.sessionId) el('wwCcPowerChange').focus({ preventScroll: true }); });
            }
        }
        function reconcile() {
            const s = active(), association = s?.pairing;
            if (!association) return;
            // DEC-208-O retirement is final until an explicit new selection or
            // Manual transition. A same-ID response cannot revive it.
            if (three() && association.status === 'retired') return;
            let next = association;
            const blocked = s.occurrences.map(o => inputs.assignmentReason(inputs.resolve(o.channelRef), o.role)).find(Boolean);
            if (three() && sourceIds !== sourceSignature()) next = { ...association, status: 'checking', reason: 'Recording inventory unavailable; assigned inputs retained.' };
            else if (blocked) next = { ...association, status: 'review', reason: blocked + ' Pair review required.' };
            else if (status === 'loading' && association.status === 'current') next = { ...association, status: 'checking', reason: 'Checking pairing evidence; assigned inputs retained.' };
            else if (status === 'error') next = { ...association, status: 'review', reason: 'Pairing evidence unavailable; review required. Assigned inputs retained.' };
            else if (status === 'ready') {
                const pair = entry(association.pairId);
                if (!pair) next = { ...association, status: 'unavailable', reason: 'Pair no longer available; assigned inputs retained. Review or choose Manual.' };
                else if (evidence(pair) !== association.evidence) next = { ...association, status: 'review', reason: 'Pairing evidence changed; choose and confirm the pair again.' };
                else if (association.status === 'checking') next = { ...association, status: 'current', reason: '' };
            }
            if (JSON.stringify(next) !== JSON.stringify(association)) setAssociation(s.sessionId, next);
        }
        async function discover() {
            const s = active(); if (!s) return;
            controller?.abort(); controller = new AbortController();
            const request = ++generation, started = performance.now();
            status = 'loading'; data = null; reconcile(); inputs.schedule();
            try {
                const response = await fetch(apiBaseUrl() + '/api/v1/workspaces/' + encodeURIComponent(s.workspaceId) + '/vi-pairs', { signal: controller.signal });
                if (!response.ok) throw new Error('Discovery unavailable');
                const result = await response.json();
                const now = active();
                if (request !== generation || now?.sessionId !== s.sessionId || now.workspaceId !== s.workspaceId || now.workspaceEpoch !== s.workspaceEpoch || signature !== inventorySignature()) return;
                data = result; status = 'ready';
            } catch (_) {
                if (request !== generation || active()?.sessionId !== s.sessionId) return;
                status = 'error'; data = null;
            }
            performance.clearMeasures('ww-cc-power:discovery');
            performance.measure('ww-cc-power:discovery', { start: started, end: performance.now() });
            reconcile(); inputs.schedule();
        }
        function renderRoles(s) {
            const isThree = three();
            list.classList.toggle('ww-cc-power-groups', isThree);
            const supplied = isThree && s.pairing?.status === 'current' ? entry(s.pairing.pairId) : null;
            for (const descriptor of roles()) {
                const role = descriptor.id;
                let node = roleNodes.get(role);
                const name = descriptor.kind === 'voltage' ? 'Voltage' : 'Current';
                let parent = list;
                if (isThree) {
                    let group = pairGroups.get(descriptor.pair);
                    if (!group) {
                        group = document.createElement('li'); group.className = 'ww-cc-power-group'; group.dataset.pair = descriptor.pair;
                        group.innerHTML = '<div class="ww-rd-config-label ww-cc-power-group-heading"></div><ul class="ww-cc-power-group-roles"></ul>';
                        pairGroups.set(descriptor.pair, group); list.append(group);
                    }
                    // Backend phase classification, never a symbol inferred
                    // from position/name or a synthesized phase_display map.
                    group.firstElementChild.textContent = 'Pair ' + descriptor.pair
                        + (supplied ? ' - Phase ' + supplied.pairs[descriptor.pair - 1].phase + ' (' + supplied.phase_convention + ')' : '');
                    parent = group.lastElementChild;
                }
                if (!node) {
                    node = document.createElement('li'); node.className = 'ww-cc-power-role'; node.dataset.role = role;
                    node.innerHTML = '<button type="button" class="ww-rd-edit-btn ww-cc-power-target" data-power-role="' + role + '">' + name + '</button><div class="ww-cc-operand-content"><span class="ww-rd-recording-item-name"></span><span class="ww-rd-recording-item-meta"></span><span class="ww-rd-readonly-note" hidden></span></div><button type="button" class="ww-rd-edit-btn" data-power-clear="' + role + '">×</button>';
                    roleNodes.set(role, node); parent.append(node);
                }
                const occurrence = s.occurrences.find(o => o.role === role);
                const label = occurrence ? inputs.assigned(occurrence) : { html: 'Not assigned', text: 'Not assigned', state: 'empty' };
                node.dataset.state = label.state;
                if (occurrence) node.dataset.occurrenceId = occurrence.instanceId; else delete node.dataset.occurrenceId;
                node.dataset.targeted = String(role === targetRole);
                const button = node.firstElementChild, content = node.children[1], clear = node.lastElementChild;
                button.setAttribute('aria-pressed', String(role === targetRole)); button.disabled = !!s.pairing;
                button.setAttribute('aria-label', 'Target ' + descriptor.label + ' input');
                if (content.children[0].innerHTML !== label.html) content.children[0].innerHTML = label.html;
                content.children[1].textContent = occurrence ? [label.unit, isThree ? label.provenance : label.rowProvenance].filter(Boolean).join(' · ') : '';
                content.children[2].textContent = label.unavailable || ''; content.children[2].hidden = !label.unavailable;
                node.title = [label.text, isThree ? label.unit : '', label.provenance, label.unavailable].filter(Boolean).join('\n');
                if (isThree) {
                    // Manual target focus expands these existing labels in place.
                    // Locked labels are read-only focus targets for the same
                    // ordinary keyboard/pointer inspection; no extra detail panel.
                    content.tabIndex = s.pairing ? 0 : -1;
                    content.setAttribute('aria-label', descriptor.label + ': ' + node.title.replaceAll('\n', ', '));
                    button.setAttribute('aria-description', content.getAttribute('aria-label'));
                }
                clear.hidden = !!s.pairing || !occurrence; clear.setAttribute('aria-label', 'Clear ' + descriptor.label + ' input');
            }
        }
        function renderSetInformation(s) {
            const isThree = three(), incomplete = el('wwCcPowerIncomplete');
            const values = isThree && status === 'ready' ? data?.three_phase_incomplete_sets || [] : [];
            incomplete.hidden = !values.length || !!s.pairing && !open;
            incomplete.firstElementChild.textContent = values.length + ' incomplete V-I group' + (values.length === 1 ? '' : 's');
            const descriptions = values.map(group => [inputs.sourceLabel(group.source_id) || 'Recording unavailable', group.context_hint,
                group.phase_convention, { missing_phases: 'Missing phases', phases_need_confirmation: 'Phases need confirmation', ambiguous_convention: 'Ambiguous convention' }[group.incomplete_reason] || group.incomplete_reason,
                ...(group.missing_phases || []).map(m => m.phase + ': ' + (m.reason === 'not_found' ? 'not found' : m.reason === 'needs_confirmation' ? 'needs confirmation' : m.reason))].filter(Boolean).join(' · '));
            const fingerprint = JSON.stringify(descriptions);
            if (incomplete.dataset.evidence !== fingerprint) {
                incomplete.lastElementChild.replaceChildren(...descriptions.map(text => {
                    const note = document.createElement('p'); note.className = 'ww-rd-readonly-note ww-cc-operand-note'; note.textContent = text; return note;
                })); incomplete.dataset.evidence = fingerprint;
            }
            const pair = isThree ? open ? entry(selectedId) : s.pairing?.status === 'current' ? entry(s.pairing.pairId) : null : null;
            const note = el('wwCcPowerReference');
            note.textContent = pair?.voltage_reference === 'line_to_line' ? 'Line-to-line voltages cannot be used for three-phase power.'
                : pair?.voltage_reference_confirmation_required ? 'Voltage reference confirmation is required at validation/parameters.' : '';
            if (note.textContent && pair) note.textContent += ' ' + [pair.voltage_reference_reason, ...(pair.voltage_reference_evidence_names || [])].filter(Boolean).join(' · ');
            note.hidden = !note.textContent;
        }
        function render() {
            let s = active(); if (!s) return;
            reconcile(); s = active(); renderRoles(s);
            renderSetInformation(s);
            const noun = three() ? 'V-I set' : 'V-I pair';
            el('wwCcPowerChoose').setAttribute('aria-label', 'Automatic: choose ' + noun); el('wwCcPowerChange').setAttribute('aria-label', 'Automatic: change the ' + noun);
            root.querySelector('label[for="wwCcPowerPair"]').textContent = three() ? 'V-I set' : 'V-I pair';
            // Automatic is shown pressed while a pair is applied or being chosen; Manual otherwise. Neither toggle applies anything by itself.
            el('wwCcPowerChoose').hidden = !!s.pairing;
            el('wwCcPowerChange').hidden = !s.pairing;
            el('wwCcPowerChoose').setAttribute('aria-pressed', String(open)); el('wwCcPowerManual').setAttribute('aria-pressed', String(!s.pairing && !open));
            picker.hidden = !open;
            const discovery = el('wwCcPowerDiscovery');
            discovery.textContent = status === 'loading' ? 'Finding V-I pairs… Manual assignment is available.'
                : status === 'error' ? 'V-I discovery unavailable. Manual assignment is available.'
                : !entries().length ? 'No V-I suggestions. Use manual assignment.' : '';
            discovery.hidden = !discovery.textContent;
            el('wwCcPowerAssociation').textContent = s.pairing ? ((three() ? s.pairing.status === 'retired' ? 'Historical V-I set. ' : 'Automatic V-I set. ' : s.pairing.mode === 'automatic' ? 'Automatic pair. ' : 'Confirmed candidate choice. ') + (s.pairing.reason || '')).trim() : message; // validation has one overall status (the findings chip)
            el('wwCcPowerAssociation').hidden = !el('wwCcPowerAssociation').textContent;
            if (!open) return;
            options(select, entries().map(pair => [entryId(pair), pair.display_label + (pair.status === 'needs_confirmation' ? ' — confirmation required' : '')]), selectedId, three() ? 'Select a V-I set…' : 'Select a V-I pair…');
            select.disabled = status !== 'ready';
            const pair = entry(selectedId), candidate = pair?.status === 'needs_confirmation';
            el('wwCcPowerAlternatives').hidden = !candidate;
            const reason = el('wwCcPowerCandidateReason');
            reason.hidden = !candidate;
            // Server reason is presented verbatim, never translated into a new
            // quantity/phase/timing rule. Native options use shared plain labels.
            reason.textContent = candidate ? 'Reason: ' + pair.reason : '';
            if (candidate) {
                options(voltageChoice, pair.voltage_refs.map((c, i) => [String(i), optionLabel(c)]), voltage, 'Select Voltage…');
                options(currentChoice, pair.current_refs.map((c, i) => [String(i), optionLabel(c)]), current, 'Select Current…');
            }
            const confirm = el('wwCcPowerConfirm');
            confirm.hidden = !candidate;
            const blocked = refusal(selectedRefs(pair));
            confirm.disabled = !candidate || !!blocked || status !== 'ready';
            confirm.title = blocked || 'Confirm the chosen Voltage and Current references; engineering validation remains pending.';
            confirm.setAttribute('aria-describedby', reason.id);
            if (candidate && selectedRefs(pair) && blocked) reason.textContent += ' · ' + blocked;
        }
        root.addEventListener('click', event => {
            const s = editable(); if (!s) return;
            const id = event.target.closest('button')?.id;
            if (id === 'wwCcPowerChoose' || id === 'wwCcPowerChange') { open = true; clearChoice(); message = ''; inputs.schedule(); requestAnimationFrame(() => { if (active()?.sessionId === s.sessionId && open) select.focus(); }); }
            if (id === 'wwCcPowerCancel') { open = false; clearChoice(); message = ''; inputs.schedule(); (s.pairing ? el('wwCcPowerChange') : el('wwCcPowerChoose')).focus(); }
            if (id === 'wwCcPowerManual' && !s.pairing && open) { open = false; clearChoice(); message = ''; inputs.schedule(); }
            if (id === 'wwCcPowerManual' && s.pairing) {
                setAssociation(s.sessionId, null); targetRole = null; open = false; clearChoice(); message = ''; inputs.schedule();
                requestAnimationFrame(() => { if (active()?.sessionId === s.sessionId) roleNodes.get(roles()[0].id)?.firstElementChild.focus({ preventScroll: true }); });
            }
            if (id === 'wwCcPowerConfirm') { const pair = entry(selectedId); if (pair?.status === 'needs_confirmation') apply(pair); }
        });
        root.addEventListener('change', event => {
            if (!editable() || !open || status !== 'ready') return;
            if (event.target === select) {
                selectedId = select.value; voltage = ''; current = ''; message = '';
                const pair = entry(selectedId);
                if (pair?.status === 'automatic' || three() && pair?.status === 'complete') apply(pair);
                else if (pair) {
                    // A sole side is unambiguous, but the candidate still needs
                    // explicit confirmation, including singleton cross-source.
                    voltage = pair.voltage_refs.length === 1 ? '0' : '';
                    current = pair.current_refs.length === 1 ? '0' : '';
                }
            } else if (event.target === voltageChoice) voltage = voltageChoice.value;
            else if (event.target === currentChoice) current = currentChoice.value;
            inputs.schedule();
        });
        // Keep the native role-button gesture attached while focus inspection
        // reflows preceding rows. Capture never targets or assigns an input.
        let rolePointer = null;
        const inside = (event, rect) => event.clientX >= rect.left && event.clientX <= rect.right
            && event.clientY >= rect.top && event.clientY <= rect.bottom;
        function pointerCurrent(gesture) {
            const s = editable();
            return s && !s.pairing && s.sessionId === gesture.sessionId && s.operationId === gesture.operationId
                && s.workspaceId === gesture.workspaceId && s.workspaceEpoch === gesture.workspaceEpoch
                && s.editVersion === gesture.editVersion && gesture.button.isConnected && !gesture.button.disabled
                && list.contains(gesture.button) && roles().some(role => role.id === gesture.role);
        }
        function cancelRolePointer() {
            const gesture = rolePointer; if (!gesture) return;
            gesture.cancelled = true;
            if (gesture.button.hasPointerCapture(gesture.id)) gesture.button.releasePointerCapture(gesture.id);
        }
        function resetRolePointer() { cancelRolePointer(); rolePointer = null; }
        list.addEventListener('pointerdown', event => {
            resetRolePointer();
            const button = event.target.closest('[data-power-role]'), s = editable();
            if (!event.isPrimary || event.button !== 0 || !button || button.disabled || !s || s.pairing) return;
            rolePointer = { id: event.pointerId, button, role: button.dataset.powerRole, bounds: button.getBoundingClientRect(),
                sessionId: s.sessionId, operationId: s.operationId, workspaceId: s.workspaceId,
                workspaceEpoch: s.workspaceEpoch, editVersion: s.editVersion, released: false, cancelled: false };
            button.setPointerCapture(event.pointerId);
        });
        list.addEventListener('pointermove', event => {
            const gesture = rolePointer; if (!gesture || gesture.id !== event.pointerId || gesture.released) return;
            // Leaving both the original and reflowed button abandons this
            // gesture. Returning later must not resurrect a cancelled press.
            if (!pointerCurrent(gesture) || !inside(event, gesture.bounds) && !inside(event, gesture.button.getBoundingClientRect())) cancelRolePointer();
        });
        list.addEventListener('pointerup', event => {
            const gesture = rolePointer; if (!gesture || gesture.id !== event.pointerId) return;
            const hit = document.elementFromPoint(event.clientX, event.clientY);
            if (!pointerCurrent(gesture) || !gesture.button.hasPointerCapture(gesture.id)
                || !inside(event, gesture.bounds) && !inside(event, gesture.button.getBoundingClientRect())
                || hit?.closest('.ww-cc-power-role') !== gesture.button.closest('.ww-cc-power-role')) cancelRolePointer();
            gesture.released = true;
        });
        list.addEventListener('pointercancel', event => { if (rolePointer?.id === event.pointerId) cancelRolePointer(); });
        list.addEventListener('lostpointercapture', event => {
            // Native release after pointer-up precedes click; it is expected.
            // Capture lost during a press cancels that gesture instead.
            if (rolePointer?.id === event.pointerId && !rolePointer.released) cancelRolePointer();
        });
        list.addEventListener('click', event => {
            const gesture = rolePointer;
            if (gesture && event.detail !== 0) {
                const accepted = !gesture.cancelled && gesture.released && pointerCurrent(gesture)
                    && event.target.closest('[data-power-role]') === gesture.button;
                resetRolePointer(); if (!accepted) return;
            } else if (gesture) resetRolePointer();
            const s = editable(); if (!s || s.pairing) return;
            const role = event.target.closest('[data-power-role]')?.dataset.powerRole;
            if (role && roles().some(r => r.id === role)) { targetRole = role; inputs.schedule(); }
            const clear = event.target.closest('[data-power-clear]')?.dataset.powerClear;
            if (clear) {
                const occurrence = s.occurrences.find(o => o.role === clear); if (occurrence) remove(s.sessionId, occurrence.instanceId); inputs.schedule();
                // Clearing does not retarget a role. Restore keyboard focus to
                // that row's existing button after its Clear control disappears.
                requestAnimationFrame(() => { if (active()?.sessionId === s.sessionId) roleNodes.get(clear)?.firstElementChild.focus({ preventScroll: true }); });
            }
        });
        return Object.freeze({ get targetRole() { return targetRole; }, get pickerOpen() { return open; }, render, applicationCurrent,
            assigned() { open = false; clearChoice(); message = ''; },
            start() {
                resetRolePointer();
                targetRole = null; open = false; clearChoice(); message = ''; roleNodes.clear(); pairGroups.clear();
                if (!active()) return;
                sourceIds = sourceSignature(); signature = inventorySignature(); discover();
            },
            catalogue(event) {
                if (!active() || event.type === 'presentation') return;
                if (event.origin === 'raw' || event.origin === 'all') {
                    const sources = sourceSignature();
                    if (three() && sources !== sourceIds && ['added', 'removed'].includes(event.type)) {
                        sourceIds = sources; clearChoice(); targetRole = null;
                        const s = active();
                        if (s.pairing) setAssociation(s.sessionId, { ...s.pairing, historicalSetId: s.pairing.pairId || s.pairing.historicalSetId,
                            pairId: null, status: 'retired', reason: 'Recording source list changed; assigned inputs retained. Choose a set again or use Manual.' });
                    }
                    const next = inventorySignature();
                    if (next !== signature) {
                        signature = next; clearChoice(); message = open ? 'Inventory changed; choose the pair again.' : '';
                        discover(); return;
                    }
                }
                reconcile(); inputs.schedule();
            },
            close() {
                resetRolePointer();
                ++generation; controller?.abort(); controller = null; data = null; status = 'idle'; signature = ''; sourceIds = '';
                targetRole = null; open = false; clearChoice(); message = ''; roleNodes.clear(); pairGroups.clear(); list.classList.remove('ww-cc-power-groups'); root.hidden = true;
            }
        });
    };
})();

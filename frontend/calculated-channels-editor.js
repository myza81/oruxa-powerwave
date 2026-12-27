// Isolated operand editing and lifecycle. No calculation or engineering validation.
(() => {
    'use strict';
    if (window.wwCcDraftWorkspace) return;
    // The redesigned editor is the one creation workflow on the ordinary application URL. The former `?ccEditor=foundation` query parameter is
    // accepted and ignored (a documented compatibility no-op: old bookmarks and test URLs keep working); nothing reads it.
    const page = document.getElementById('pageCalculatedChannels');
    const foundation = document.getElementById('wwCcFoundation');
    const view = document.getElementById('wwCcEditor');
    const title = document.getElementById('wwCcEditorHeading');
    const launcher = document.getElementById('wwCcOperationsList'); // an operation item raises the launch event; it bubbles to here
    const layout = wwCcCreateEditorLayout({ view, page });
    const overlay = document.getElementById('wwCcDraftDiscardOverlay');
    const keep = document.getElementById('wwCcDraftKeep');
    const discard = document.getElementById('wwCcDraftDiscard');
    let draft = null, generation = 0, occurrenceSerial = 0, pending = null, returnFocus = null, unloadActive = false;
    const operation = id => typeof id === 'string' && Object.prototype.hasOwnProperty.call(WW_CC_OPERATIONS, id)
        && typeof WW_CC_OPERATIONS[id]?.label === 'string' ? WW_CC_OPERATIONS[id] : null;
    const supported = session => ['unary', 'multi', 'power', 'three_phase_power', 'context'].includes(operation(session?.operationId)?.arity);
    const isPower = session => wwCcPowerRoles(session?.operationId).length > 0;
    const isContext = session => session?.operationId === 'line_to_line_voltage';
    const populated = () => !!(draft?.occurrences.length || draft?.context?.engineeringContextId);
    function beforeUnload(event) { if (current() && populated()) { event.preventDefault(); event.returnValue = ''; } }
    function syncUnload() {
        const needed = populated(); if (needed === unloadActive) return;
        unloadActive = needed;
        if (needed) window.addEventListener('beforeunload', beforeUnload);
        else window.removeEventListener('beforeunload', beforeUnload);
    }
    function closeConfirmation({ focus = false } = {}) {
        pending = null; overlay.hidden = true;
        if (focus && !page.hidden) (returnFocus?.isConnected ? returnFocus : title).focus({ preventScroll: true });
        returnFocus = null;
    }
    function dispose({ reveal = true, focus = false } = {}) {
        layout.cancel();
        closeConfirmation();
        if (!draft) return;
        const origin = draft.operationId;
        draft = null;
        syncUnload(); power.close(); context.close(); operands.close();
        validation.close(); settingsPresenter.close(); resultPresenter.close(); findingsPanel.close(); inputWaveforms.close(); preview.close(); creator.close(); guide.close();
        view.hidden = true;
        title.textContent = 'Operation Configuration'; title.removeAttribute('aria-label');
        if (reveal) foundation.hidden = false;
        // Back to the operation item that launched this editor; the view selector when that item is no longer on screen.
        if (focus && !page.hidden && !wwCcOperations.focusOperation(origin)) wwCcViews.focusTab();
    }
    function current() {
        if (draft && (draft.workspaceId !== currentWorkspaceId() || draft.workspaceEpoch !== ww.epoch || !operation(draft.operationId))) dispose();
        return draft;
    }
    function requestExit(exit) {
        const active = current();
        if (creator.busy) return;
        // Leaving while a creation outcome is unknown is allowed (the engineer is never trapped), but the uncertainty is not lost: it is
        // stated in Saved Channels, where the result would appear.
        const unresolved = creator.unresolvedNames;
        const action = unresolved ? () => {
            exit(); window.wwCcViews.show('saved');
            setNotice('A request to create ' + (unresolved.length === 1 ? '“' + unresolved[0] + '”' : unresolved.length + ' channels') + ' was not confirmed. Check the saved list before creating it again.');
        } : exit;
        if (!active || !populated()) { action(); return; }
        // Latest explicit intent wins. There is only one modal/continuation,
        // and retirement clears it before any destination can run.
        if (!pending) returnFocus = document.activeElement;
        pending = { sessionId: active.sessionId, action };
        overlay.hidden = false; keep.focus({ preventScroll: true });
    }
    const editable = sessionId => {
        const active = current();
        return active && supported(active) && active.sessionId === sessionId && !pending && !creator.locked && !page.hidden && !view.hidden ? active : null;
    };
    function commit(occurrences, pairing = draft.pairing) {
        draft = Object.freeze({ ...draft, occurrences: Object.freeze(occurrences),
            ...(isPower(draft) ? { pairing: pairing ? Object.freeze({ ...pairing }) : null } : {}), editVersion: draft.editVersion + 1 });
        syncUnload(); operands.schedule(); inputWaveforms.schedule(); afterEdit();
    }
    function assignSelected(sessionId) {
        const active = editable(sessionId); if (!active || isContext(active)) return false;
        const role = isPower(active) ? power.targetRole : null;
        if (isPower(active) && (!wwCcPowerRoles(active.operationId).some(r => r.id === role) || active.pairing || power.pickerOpen)) return false;
        // Re-resolve the actual selection at action time, never a rendered label.
        const selected = operands.candidate(role);
        if (!selected.signal || selected.reason) { operands.schedule(); return false; }
        // The immutable owner independently checks current producer metadata;
        // neither a stale enabled control nor a cached candidate can authorize it.
        if (active.operationId === 'rocof' && operands.assignmentReason(operands.resolve(selected.ref), role)) {
            operands.schedule(); return false;
        }
        const unary = operation(active.operationId).arity === 'unary';
        if (role && active.occurrences.some(o => o.role === role && wwCcPowerRefKey(o.channelRef) === wwCcPowerRefKey(selected.ref))) return false;
        if (unary && active.occurrences[0] && JSON.stringify(active.occurrences[0].channelRef) === JSON.stringify(selected.ref)) return false;
        const occurrence = Object.freeze({ instanceId: 'input-' + ++occurrenceSerial,
            ...(role ? { role } : {}), channelRef: Object.freeze(selected.ref) });
        operands.remember(occurrence.instanceId, selected.signal);
        commit(role ? [...active.occurrences.filter(o => o.role !== role), occurrence]
            : unary ? [occurrence] : [...active.occurrences, occurrence]);
        if (role) power.assigned();
        return true;
    }
    function removeOccurrence(sessionId, instanceId) {
        const active = editable(sessionId); if (!active || !active.occurrences.some(o => o.instanceId === instanceId)) return false;
        if (isPower(active) && active.pairing) return false;
        commit(active.occurrences.filter(o => o.instanceId !== instanceId)); return true;
    }
    function moveOccurrence(sessionId, instanceId, direction) {
        const active = editable(sessionId);
        if (!active || operation(active.operationId).arity !== 'multi' || ![-1, 1].includes(direction)) return false;
        const index = active.occurrences.findIndex(o => o.instanceId === instanceId), target = index + direction;
        if (index < 0 || target < 0 || target >= active.occurrences.length) return false;
        const occurrences = [...active.occurrences];
        [occurrences[index], occurrences[target]] = [occurrences[target], occurrences[index]];
        commit(occurrences); return true;
    }
    function manualRole() {
        const active = current();
        return active && isPower(active) && !active.pairing && !power.pickerOpen && !page.hidden && !view.hidden ? power.targetRole : null;
    }
    const operands = wwCcCreateOperandEditor({ getSession: () => draft, getManualRole: manualRole,
        assign: assignSelected, remove: removeOccurrence, move: moveOccurrence, onRender: () => guide.schedule() });
    function applyPowerPair(sessionId, refs, association) {
        const active = editable(sessionId); if (!active || !isPower(active)) return false;
        const roles = wwCcPowerRoles(active.operationId);
        if (!Array.isArray(refs) || refs.length !== roles.length || refs.some(ref => !ref)) return false;
        // The owner independently rechecks the presenter's private current request,
        // exact set evidence/refs and inventory before any occurrence is created.
        if (roles.length === 6 && !power.applicationCurrent(sessionId, refs, association)) return false;
        const signals = refs.map(ref => operands.resolve(ref));
        if (signals.some((signal, index) => !signal || operands.assignmentReason(signal, roles[index].id, true))) return false;
        const proposed = refs.map((channelRef, index) => ({ role: roles[index].id, channelRef }));
        if (roles.length === 6 && proposed.some(o => operands.duplicateReason(o.channelRef, o.role, proposed))) return false;
        const occurrences = refs.map((ref, index) => {
            const role = roles[index].id;
            const previous = active.occurrences.find(o => o.role === role);
            if (previous && wwCcPowerRefKey(previous.channelRef) === wwCcPowerRefKey(ref)) return previous;
            const occurrence = Object.freeze({ instanceId: 'input-' + ++occurrenceSerial, role, channelRef: Object.freeze({ ...ref }) });
            operands.remember(occurrence.instanceId, signals[index]);
            return occurrence;
        });
        if (occurrences.every(o => active.occurrences.includes(o)) && JSON.stringify(active.pairing) === JSON.stringify(association)) return true;
        commit(occurrences, association); return true;
    }
    function setPowerAssociation(sessionId, association) {
        const active = editable(sessionId); if (!active || !isPower(active)) return false;
        if (JSON.stringify(active.pairing) === JSON.stringify(association)) return true;
        commit(active.occurrences, association); return true;
    }
    const power = wwCcCreatePowerEditor({ getSession: current, canEdit: id => !!editable(id),
        inputs: operands, applyPair: applyPowerPair, setAssociation: setPowerAssociation, remove: removeOccurrence });
    operands.connectPower(power);
    // Context intent is deliberately separate from editable input occurrences.
    // Availability updates do not advance editVersion or replace applied refs.
    function commitContext(next, edited = false) {
        draft = Object.freeze({ ...draft, context: wwCcContextModel.freeze(next),
            editVersion: draft.editVersion + (edited ? 1 : 0) });
        syncUnload(); context.render(); inputWaveforms.schedule(); preview.refresh(); creator.refresh(); guide.schedule();
    }
    function selectContext(sessionId, id) {
        const active = editable(sessionId); if (!active || !isContext(active)) return false;
        const offered = context.offer(id); if (!offered) return false;
        // Same-context changed evidence is adopted only by Use updated inputs.
        if (active.context.engineeringContextId === id) return false;
        commitContext({ ...active.context, engineeringContextId: id, applied: offered.snapshot,
            status: 'current', requiresReview: false, retired: false, evidenceUncertain: false, reason: '' }, true);
        return true;
    }
    function selectContextOutput(sessionId, output) {
        const active = editable(sessionId); if (!active || !isContext(active)) return false;
        const intent = active.context, offered = context.offer(intent.engineeringContextId);
        if (!WW_CC_LL_OUTPUTS.some(o => o.value === output) || intent.output === output
            || !offered || offered.snapshot.outputs[output]?.available !== true) return false;
        // Preserve historical applied references even when selecting a newly
        // available output while the underlying evidence still requires review.
        commitContext({ ...intent, output }, true); return true;
    }
    function adoptContextEvidence(sessionId, evidenceGeneration) {
        const active = editable(sessionId);
        if (!active || !isContext(active) || !active.context.requiresReview || !Number.isInteger(evidenceGeneration)) return false;
        const offered = context.offer(active.context.engineeringContextId, evidenceGeneration);
        if (!offered) return false;
        commitContext({ ...active.context, applied: offered.snapshot, status: 'current',
            requiresReview: false, retired: false, evidenceUncertain: false, reason: '' }, true); return true;
    }
    function reconcileContext(sessionId, event) {
        const active = current(); if (!active || active.sessionId !== sessionId || !isContext(active) || !active.context.applied) return;
        const intent = active.context;
        if (event.status === 'checking') {
            commitContext({ ...intent, status: 'checking', requiresReview: intent.requiresReview || event.uncertain,
                evidenceUncertain: intent.evidenceUncertain || event.uncertain,
                reason: 'Checking current evidence. Applied inputs retained for inspection.' });
        } else if (event.status === 'error') {
            commitContext({ ...intent, status: 'error', reason: event.reason + ' Applied inputs retained; current readiness is unverified.' });
        } else if (!event.snapshot) {
            // Successful all-context readiness inventory, not a failed metadata
            // publication, confirms absence. Reappearance never auto-restores it.
            commitContext({ ...intent, status: 'unavailable', retired: true, requiresReview: true,
                reason: 'Engineering Context no longer present in the authoritative inventory. Historical inputs retained.' });
        } else {
            const changed = wwCcContextModel.evidence(intent.applied) !== wwCcContextModel.evidence(event.snapshot);
            const review = intent.requiresReview || intent.retired || changed || event.uncertain;
            commitContext({ ...intent, status: review ? 'review' : 'current', requiresReview: review,
                reason: !review ? '' : intent.retired ? 'Previously unavailable Engineering Context has reappeared. Review before using updated inputs.'
                    : intent.evidenceUncertain ? 'Engineering metadata changed. Applied inputs retained for inspection; review current readiness before using updated inputs.'
                    : 'Applied inputs are historical. Review updated identities and readiness before using updated inputs.' });
        }
    }
    const context = wwCcCreateContextEditor({ getSession: current, canEdit: id => !!editable(id), inputs: operands,
        selectContext, selectOutput: selectContextOutput, adopt: adoptContextEvidence, reconcile: reconcileContext });
    // Slice 2D: read-only waveform inspection of the assigned inputs (L-L: the applied context inputs). Owns only disposable plot/request state.
    const inputWaveforms = wwCcCreateInputWaveforms({ getSession: current, operands, isActive: () => !page.hidden && !view.hidden,
        contextInputs: sessionId => { const active = current(); return active?.sessionId === sessionId && isContext(active) ? wwCcContextModel.projection(active.context) : null; } });
    // ---- C3 + 2C Stage 2: Settings, Result, centralized findings and the preflight client --------------------------------------------
    // Parameters live in the immutable draft like inputs (every edit advances editVersion); the presenters own nothing and the backend
    // preflight is the only engineering authority. Presentation-only interactions never reach any of this.
    let configFrame = null, lastAuthority = '';
    const requestedFrequency = new Set();
    const candidateOf = ref => ref.kind === 'source' ? { kind: 'source', sourceId: ref.source_id } : { kind: 'calculated', calculatedChannelId: ref.calculated_channel_id };
    function authorityFor(session) {
        const first = session?.occurrences[0]; if (!first || session.operationId !== 'rms') return null;
        const candidate = candidateOf(first.channelRef), sourceId = wwCcGroundingSourceId(candidate);
        const key = currentWorkspaceId() + '::' + sourceId;
        if (sourceId && !wwCcEffectiveFrequency.has(wwCcFreqKey(currentWorkspaceId(), sourceId)) && !requestedFrequency.has(key)) {
            requestedFrequency.add(key);
            Promise.resolve(wwCcLoadEffectiveFrequency(sourceId)).then(() => { requestedFrequency.delete(key); frequencyChanged(); });
        }
        return wwCcResolveNominalFrequencyAuthority(candidate);
    }
    function buildRequest(session) {
        const id = session.operationId, arity = operation(id).arity, roles = wwCcPowerRoles(id);
        let inputs;
        if (roles.length) inputs = roles.map(role => { const o = session.occurrences.find(x => x.role === role.id); return o ? { ...o.channelRef } : null; });
        else inputs = session.occurrences.map(o => ({ ...o.channelRef }));
        const complete = roles.length ? inputs.every(Boolean) : arity === 'unary' ? inputs.length === 1 : inputs.length >= 2;
        const authority = authorityFor(session), nulls = wwCcSettingsModel.nullHandling(id, session.settings);
        lastAuthority = JSON.stringify(authority);
        const missing = [...wwCcSettingsModel.awaiting(id, session.settings, authority), ...nulls.missing];
        // Incomplete inputs are already described by the input presenter; an unfinished estimation setting cannot be expressed.
        if (!complete || nulls.missing.length) return { ready: false, missing };
        return { ready: true, missing, body: { operation: id, inputs, parameters: wwCcSettingsModel.parameters(id, session.settings, authority), ...nulls.body } };
    }
    // Evidence the preflight depends on that can change without the engineer editing the draft. Aliases, search, filters, selection,
    // sizing and theme are deliberately absent.
    function evidenceOf(session) {
        if (!session) return null;
        return session.occurrences.map(o => {
            const signal = operands.resolve(o.channelRef), d = signal?.definition;
            return signal ? [signal.unit || '', signal.engineeringType || '', d.calibration_status ?? null, d.calibration_provenance_status ?? null,
                d.frequency_staleness?.state ?? null, d.timing_status ?? null] : null;
        });
    }
    const validation = wwCcCreateValidationController({ getSession: current, build: buildRequest, onChange: () => scheduleConfiguration(), evidence: evidenceOf });
    const inputLabel = session => index => {
        const roles = wwCcPowerRoles(session.operationId);
        const occurrence = roles.length ? session.occurrences.find(o => o.role === roles[index]?.id) : session.occurrences[index];
        if (!occurrence) return null;
        const label = operands.assigned(occurrence);
        return { html: label.html, text: label.text };
    };
    const settingsPresenter = wwCcCreateSettingsEditor({ getSession: current, commit: commitSettings, authority: authorityFor,
        facts: () => validation.snapshot.response?.facts || null });
    const resultPresenter = wwCcCreateResultPresenter({ getSession: current,
        input: (index, session = current()) => session ? inputLabel(session)(index) : null,
        frequencyHz: session => session.operationId === 'rms' ? wwCcSettingsModel.frequency(session.settings, authorityFor(session)).hz
            : validation.snapshot.response?.facts?.frequency_authority?.common_hz ?? null,
        unit: () => validation.snapshot.response?.facts?.output_unit || '' });
    const findingsPanel = wwCcCreateFindingsPanel({ getSession: current, acknowledge: (id, checked) => validation.acknowledge(id, checked) });
    // Numbered steps and the one workflow line: reads the states published above, owns nothing.
    const guide = wwCcCreateGuide({ getSession: current, validation });
    // ---- Slice 2E: Calculated Waveform Preview -----------------------------------------------------------------------------------------
    // The owner states WHETHER the current configuration may be previewed and the key that identifies it; the backend decides everything
    // else (it re-runs the authoritative validation and the same evaluation Create uses). Eligibility is read from the same status the
    // engineer sees (Layout B), so a blocked, unconfirmed, incomplete or still-validating configuration is never previewable. The key
    // contains the ordered inputs, parameters, acknowledgement digests, the backend's evidence digests, the editor's evidence and the
    // inputs' timing; theme, size, search, focus and scrolling are deliberately absent.
    const refSourceId = ref => ref.kind === 'source' ? ref.source_id : ref.calculated_channel_id;
    const timingOf = refs => refs.filter(Boolean).map(ref => wwDisplayTimingFingerprint(refSourceId(ref)));
    function describePreview(session) {
        if (!session) return { eligible: false, reason: '', key: '' };
        const base = [currentWorkspaceId(), ww.epoch, session.sessionId, session.editVersion];
        if (isContext(session)) {
            const intent = session.context, projection = wwCcContextModel.projection(intent), refs = projection.roles.map(r => r.channelRef);
            const reason = !intent.engineeringContextId ? 'Select an Engineering Context to preview.'
                : !projection.readinessAvailable ? (projection.historical ? 'Use the updated inputs to preview.' : 'This output is not available for the selected context.')
                : refs.some(r => !r) ? 'The inputs of this output are not resolved.' : '';
            const roles = Object.fromEntries(projection.roles.map(r => [r.role, r.channelRef]));
            return { eligible: !reason, reason, path: '/line-to-line-voltage/preview', labels: {},
                key: JSON.stringify([...base, intent.engineeringContextId, intent.output, roles, wwCcContextModel.evidence(intent.applied), timingOf(refs)]),
                body: { engineering_context_id: intent.engineeringContextId, output: intent.output, applied_inputs: roles } };
        }
        if (!session.settings) return { eligible: false, reason: '', key: '' };
        const request = buildRequest(session), snapshot = validation.snapshot, response = snapshot.response;
        const model = window.wwCcValidationPresentation(snapshot, session);
        const checking = 'Checking the configuration…';
        const reason = !request.ready || snapshot.state === 'incomplete' ? 'Complete the configuration to preview.'
            : snapshot.state === 'unavailable' ? 'Validation is unavailable.'
            : snapshot.state !== 'ready' || !response || response.draft?.edit_version !== session.editVersion ? checking
            : model.state === 'blocked' ? 'Resolve the items to review to preview.'
            : model.state === 'confirm' ? 'Confirm the items to review to preview.'
            // Only a condition that the calculation itself decides (ROCOF window fit) may remain pending: the evaluation completes it.
            : response.deferred_checks.length || model.items.some(i => i.kind === 'pending' && i.code !== 'calculation_required') ? checking : '';
        const label = operation(session.operationId).label;
        if (reason) return { eligible: false, reason, key: '', labels: {} };
        const acknowledgements = response.findings.filter(f => f.acknowledgement?.state === 'acknowledged')
            .map(f => ({ id: f.acknowledgement.id, digest: f.acknowledgement.digest }));
        return { eligible: true, reason: '', path: '/preview', labels: { result: { html: escapeHtml(label), text: label } },
            key: JSON.stringify([...base, request.body, acknowledgements, response.configuration_digest, response.evidence_digest,
                evidenceOf(session), timingOf(session.occurrences.map(o => o.channelRef))]),
            body: { ...request.body, acknowledgements, expected_configuration_digest: response.configuration_digest, expected_evidence_digest: response.evidence_digest } };
    }
    let creator = null;     // constructed below; Preview reports each state change to it
    const preview = wwCcCreatePreview({ getSession: current, isActive: () => !page.hidden && !view.hidden, describe: describePreview,
        onChange: () => { creator?.refresh(); guide.schedule(); },
        // A result drawn while the inputs of its own time group are zoomed opens on that range (linked navigation).
        inheritView: groupKey => groupKey !== null ? inputWaveforms.viewOf(groupKey) : null,
        // The backend refused a configuration its own validation no longer accepts: re-ask it so the findings the engineer sees are current.
        onRefused: () => validation.evidenceChanged(true) });
    // ---- Slice 2F: Create and Save --------------------------------------------------------------------------------------------------
    // The owner states whether the configuration may be created (the Preview eligibility: nothing is created from anything the engineer has not
    // previewed), the name field(s) with their suggested names, and the request the backend gates. The name and the display preference are never
    // part of the key, so they cannot invalidate a preview. The backend re-validates everything; nothing is trusted from a preview result.
    function suggestedName(session) {
        const roles = wwCcPowerRoles(session.operationId);
        const ordered = roles.length ? roles.map(role => session.occurrences.find(o => o.role === role.id)).filter(Boolean) : session.occurrences;
        const inputs = ordered.map(o => { const signal = operands.resolve(o.channelRef), name = signal?.definition?.name || signal?.name; return name ? { canonicalLabel: name } : null; });
        // The name is built from the inputs' canonical names (DEC-070), never from an alias; an unresolved input gives no suggestion.
        if (!inputs.length || inputs.some(input => !input)) return '';
        const s = session.settings;
        return wwCcSuggestedNameFor(session.operationId, inputs, { constant: s.constant, rocofMethod: s.rocofMethod, rocofWindowMs: s.rocofWindowMs });
    }
    function describeCreate(session) {
        if (!session) return { eligible: false, reason: '', key: '', fields: [] };
        const spec = describePreview(session);
        if (isContext(session)) {
            const intent = session.context, display = wwNormalizePhaseDisplay(intent.applied || null), bay = intent.applied?.display_name || '';
            const pairs = intent.output === 'all_three' ? WW_CC_LL_PAIR_ORDER : [intent.output];
            return { ...spec, mode: 'pairs', operation: 'line_to_line_voltage', createPath: '/line-to-line-voltage/create-reviewed',
                fields: pairs.filter(pair => WW_CC_LL_PAIR_ORDER.includes(pair)).map(pair => ({ key: pair,
                    label: { html: wwLineToLinePairHtml(pair, display), text: wwLineToLinePairText(pair, display) },
                    suggestion: bay ? wwLineToLineDefaultName(bay, pair, display) : '' })) };
        }
        return { ...spec, mode: 'single', operation: session.operationId, createPath: '/create-reviewed',
            fields: [{ key: 'result', label: null, suggestion: suggestedName(session) }] };
    }
    const notice = document.getElementById('wwCcFoundationNotice');
    function setNotice(text) { notice.textContent = text; notice.hidden = !text; }
    function clearNotice() { setNotice(''); }
    // The channel(s) are saved and in the shared mirror. Return to the Calculated Channels workspace with the new channel selected (the
    // navigator and the inspection cards refresh through the established catalogue lifecycle); optionally add it to the main Waveform through
    // the existing addition path. A display failure is reported separately: the channel IS saved and creation is never retried for it.
    async function finishCreated({ channels, show, sessionId }) {
        const active = current(), owner = !!active && active.sessionId === sessionId;
        if (owner) dispose({ reveal: true });
        // The new channel is inspected in Saved Channels, where the "Created" notice lives.
        window.wwCcViews.show('saved');
        if (owner) window.wwCcViews.focusTab();
        const first = channels[0];
        window.wwCcNavigator.select(first.id);
        const label = channels.length === 1 ? '“' + first.name + '”' : channels.length + ' line-to-line voltage channels';
        setNotice('Created ' + label + '.');
        if (!show || !owner) return;
        let displayed = false;
        const entryOf = c => ww.displayed.get(wwChannelKey(c.id, c.name));
        try {
            await wwCcPlotCalculatedChannels(channels);
            // The addition path leaves a channel whose waveform could not be read in the Waveform with an error: only a channel that really
            // loaded counts as displayed, and one that did not is taken off again (it is saved; nothing else is affected).
            await Promise.allSettled(channels.map(c => entryOf(c)?.channel.loadPromise));
            const loaded = c => { const entry = entryOf(c); return !!entry && Array.isArray(entry.channel.values) && entry.channel.values.length > 0; };
            displayed = channels.every(loaded);
            if (!displayed) for (const c of channels) if (entryOf(c) && !loaded(c)) wwRemoveChannelByKey(wwChannelKey(c.id, c.name));
        } catch (error) { displayed = false; }
        setNotice(displayed ? 'Created ' + label + ' and added to the Waveform.'
            : 'Created ' + label + ', but it could not be added to the Waveform. It is saved; use its eye icon to display it.');
    }
    creator = wwCcCreateCreator({ getSession: current, isActive: () => !page.hidden && !view.hidden, describe: describeCreate, preview,
        onCreated: result => { finishCreated(result); }, onChange: () => guide.schedule(),
        // The backend refused a configuration it no longer accepts: re-ask it so the findings the engineer sees are current.
        onRefused: () => validation.evidenceChanged(true) });
    // Linked time-axis navigation (Slice 2F): the Input Waveforms panes and the Preview move together ONLY where the same time group (or the
    // same timing source) is established for both; a pane on any other time base stays independent. Y-axes are never linked. Each presenter
    // reports only USER navigation and applies linked navigation without reporting it, so nothing bounces back.
    inputWaveforms.onViewChange((groupKey, range) => { if (preview.groupKey !== null && preview.groupKey === groupKey) preview.setView(range); });
    preview.onViewChange((groupKey, range) => { if (groupKey !== null) inputWaveforms.setView(groupKey, range); });
    function renderConfiguration() {
        configFrame = null;
        const session = current(); if (!session) return;
        settingsPresenter.render(); resultPresenter.render(); findingsPanel.render(validation.snapshot); preview.refresh(); creator.refresh(); guide.schedule();
    }
    function scheduleConfiguration() { if (configFrame === null && draft) configFrame = requestAnimationFrame(renderConfiguration); }
    function afterEdit({ typing = false } = {}) {
        scheduleConfiguration();
        validation.trigger({ delay: typing ? validation.TYPING_DELAY_MS : 0 });
    }
    function frequencyChanged() {
        const active = current(); if (!active) return;
        scheduleConfiguration();
        if (active.operationId === 'rms' && JSON.stringify(authorityFor(active)) !== lastAuthority) validation.evidenceChanged(true);
    }
    function commitSettings(sessionId, patch, { typing = false } = {}) {
        const active = editable(sessionId); if (!active || isContext(active) || !patch || typeof patch !== 'object') return false;
        const next = { ...active.settings, ...patch };
        if (JSON.stringify(next) === JSON.stringify(active.settings)) return true;
        draft = Object.freeze({ ...draft, settings: Object.freeze({ ...next, frequency: Object.freeze({ ...next.frequency }) }), editVersion: draft.editVersion + 1 });
        syncUnload(); afterEdit({ typing }); return true;
    }
    launcher.addEventListener('ww-cc-configure-operation', event => {
        if (event.defaultPrevented) return; // Respect an earlier launch consumer.
        const id = event.detail?.operationId, meta = operation(id);
        if (!meta || page.hidden || foundation.hidden && !current()) return;
        event.preventDefault();
        if (current()) return; // Fixed operation until this empty session exits.
        const started = performance.now();
        draft = Object.freeze({ sessionId: 'draft-' + ++generation, workspaceId: currentWorkspaceId(),
            workspaceEpoch: ww.epoch, operationId: id, status: 'active', occurrences: Object.freeze([]),
            ...(wwCcPowerRoles(id).length ? { pairing: null } : {}), settings: wwCcSettingsModel.initial(), editVersion: 0 });
        if (id === 'line_to_line_voltage') draft = Object.freeze({ ...draft, context: wwCcContextModel.initial() });
        performance.clearMeasures('ww-cc-draft:initialize');
        performance.measure('ww-cc-draft:initialize', { start: started, end: performance.now() });
        // The visible heading is the operation name; its accessible name keeps the task ("Configure ...").
        title.textContent = meta.label; title.setAttribute('aria-label', 'Configure ' + meta.label);
        foundation.hidden = true; view.hidden = false;
        power.start(); operands.start(); context.start(); inputWaveforms.start(); preview.start(); creator.start(); guide.start(); clearNotice();
        validation.markEvidence(); afterEdit();
        layout.measure();
        title.focus({ preventScroll: true });
    });
    for (const id of ['wwCcEditorBack', 'wwCcEditorCancel']) document.getElementById(id).addEventListener('click', () => requestExit(() => dispose({ focus: true })));
    keep.addEventListener('click', () => closeConfirmation({ focus: true }));
    discard.addEventListener('click', () => {
        const intent = pending, active = current();
        if (!intent || !active || intent.sessionId !== active.sessionId) { closeConfirmation(); return; }
        // Destination callbacks own their exact dispose/reveal behavior.
        closeConfirmation(); intent.action();
    });
    overlay.addEventListener('click', event => { if (event.target === overlay) closeConfirmation({ focus: true }); });
    overlay.addEventListener('keydown', event => {
        if (event.key === 'Escape') { event.preventDefault(); event.stopPropagation(); closeConfirmation({ focus: true }); }
        if (event.key === 'Tab') { event.preventDefault(); (document.activeElement === keep ? discard : keep).focus(); }
    });
    // One lifecycle subscription, no catalogue scan; normal reset includes epoch
    // invalidation even when the workspace UUID has not rotated yet.
    wwSignalCatalogueSubscribe(event => {
        if (event.type === 'reset') { dispose(); layout.reset(); clearNotice(); }
        else current();
        operands.catalogue(event);
        power.catalogue(event);
        context.catalogue(event);
        if (current()) inputWaveforms.catalogue(event);
        // Only a change to evidence the preflight depends on re-asks it; alias, search and selection updates only repaint the formula.
        if (event.type !== 'reset' && current()) { scheduleConfiguration(); validation.evidenceChanged(); creator.refresh(); }
    });
    // NF-3E: the recording's nominal frequency changed (Recording Details). Evidence, not presentation.
    document.addEventListener('nominal-frequency-changed', event => {
        const sourceId = event.detail?.sourceId, active = current(); if (!sourceId || !active) return;
        wwCcEffectiveFrequency.delete(wwCcFreqKey(event.detail.workspaceId || currentWorkspaceId(), sourceId));
        Promise.resolve(wwCcLoadEffectiveFrequency(sourceId)).then(() => { scheduleConfiguration(); validation.evidenceChanged(true); });
    });
    new MutationObserver(() => { if (page.hidden) dispose(); else current(); })
        .observe(page, { attributes: true, attributeFilter: ['hidden'] });
    window.addEventListener('storage', event => {
        if (event.key === WORKSPACE_STORAGE_KEY || event.key === null) current();
    });
    window.wwCcDraftWorkspace = Object.freeze({ enabled: true, get session() { return current(); },
        get populated() { current(); return populated(); },
        get contextEvidence() { return context.inspection; },
        // Read-only interaction projection, not a second selection/registry.
        channelSelectionReason(signal, live = false) {
            const role = manualRole();
            // Row paint reuses the existing catalogue projection. Interaction
            // re-resolves its canonical ref through the same bounded producers
            // used for assigned roles, without rebuilding the whole catalogue.
            if (live && signal && (role || current()?.operationId === 'rocof')) signal = operands.resolve(operands.refFor(signal));
            return operands.roleRestriction(signal, role);
        },
        commands: Object.freeze({ assignSelected, removeOccurrence, moveOccurrence, selectContext,
            selectContextOutput, adoptContextEvidence, commitSettings }),
        // Read-only projection of the preflight client for presentation and tests; the backend is the only authority.
        validation: Object.freeze({ get snapshot() { return validation.snapshot; }, stats: validation.stats,
            acknowledge: (id, checked) => validation.acknowledge(id, checked) }),
        // Read-only projection of the Input Waveforms presenter for tests (panes, request/paint counters); it can change nothing.
        inputWaveforms: Object.freeze({ get panes() { return inputWaveforms.panes; }, stats: inputWaveforms.stats }),
        // Read-only projection of the Preview presenter for tests (state, the current result's summary, request counters); it can change nothing.
        preview: Object.freeze({ get state() { return preview.state; }, get current() { return preview.current; }, stats: preview.stats,
            describe: () => describePreview(current()) }),
        // Read-only projection of the creation area for tests (state, request counters); it can change nothing.
        create: Object.freeze({ get state() { return creator.state; }, get busy() { return creator.busy; }, stats: creator.stats,
            describe: () => describeCreate(current()) }),
        serializeContextIntent(sessionId) {
            const active = current();
            return active?.sessionId === sessionId && isContext(active) && active.context.engineeringContextId
                ? Object.freeze({ engineering_context_id: active.context.engineeringContextId, output: active.context.output }) : null;
        },
        inspectContextInputs(sessionId) {
            const active = current();
            return active?.sessionId === sessionId && isContext(active) ? wwCcContextModel.projection(active.context) : null;
        },
        serializeInputs(sessionId) {
            const active = current();
            if (isContext(active)) return null; // Dedicated context/output request; never generic inputs.
            if (active?.sessionId === sessionId && isPower(active)) {
                const ordered = wwCcPowerRoles(active.operationId).map(role => active.occurrences.find(o => o.role === role.id));
                // null explicitly means incomplete (or inactive), never a compacted
                // Current-only positional array. Complete refs remain provisional.
                return ordered.every(Boolean) ? Object.freeze(ordered.map(o => Object.freeze({ ...o.channelRef }))) : null;
            }
            return active?.sessionId === sessionId ? Object.freeze(active.occurrences.map(o => Object.freeze({ ...o.channelRef }))) : null;
        },
        requestNavigation(destination, resume) {
            if (destination === 'calculated-channels' || page.hidden || view.hidden || !current() || !populated()) return true;
            requestExit(() => { dispose(); resume(); }); return false;
        }
    });
})();

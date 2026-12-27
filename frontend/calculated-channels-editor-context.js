// Context-driven L-L inspection. The existing immutable draft owner alone
// applies intent/evidence; this presenter owns only disposable request data.
(() => {
    'use strict';
    if (window.wwCcCreateContextEditor) return;
    const freeze = value => {
        if (value && typeof value === 'object' && !Object.isFrozen(value)) {
            Object.values(value).forEach(freeze); Object.freeze(value);
        }
        return value;
    };
    // Normalize the accepted nullable ChannelRefOut through the same canonical
    // identity contract as the operand/power owner; unused DTO nulls are omitted.
    const ref = value => value == null ? null : value.kind === 'source'
        ? { kind: 'source', source_id: value.source_id, channel_name: value.channel_name }
        : value.kind === 'calculated' ? { kind: 'calculated', calculated_channel_id: value.calculated_channel_id } : null;
    const roleKeys = () => [...new Set(WW_CC_LL_PAIR_ORDER.flatMap(pair => WW_CC_LL_PAIR_ROLES[pair]))];
    const evidence = snapshot => snapshot && JSON.stringify([
        snapshot.engineering_context_id, snapshot.status, snapshot.source_path,
        roleKeys().map(key => { const role = snapshot.roles[key]; return [key, role.status, role.unit,
            role.channel_ref && wwCcPowerRefKey(role.channel_ref), role.message]; }),
        WW_CC_LL_OUTPUTS.map(({ value }) => [value, snapshot.outputs[value]?.available, snapshot.outputs[value]?.reason])
    ]);
    window.wwCcContextModel = Object.freeze({ freeze, evidence,
        initial: () => freeze({ engineeringContextId: null, output: 'all_three', applied: null,
            status: 'empty', requiresReview: false, retired: false, evidenceUncertain: false, reason: '' }),
        projection(intent) {
            const keys = intent.output === 'all_three' ? roleKeys() : WW_CC_LL_PAIR_ROLES[intent.output];
            const roles = keys.map(key => ({ role: key, channelRef: intent.applied?.roles[key]?.channel_ref || null }));
            return freeze({ roles, historical: intent.status !== 'current' || intent.requiresReview,
                readinessAvailable: intent.status === 'current' && !intent.requiresReview
                    && intent.applied?.outputs[intent.output]?.available === true,
                // Readiness is not C3 validation or a creation authorization.
                validation: 'pending' });
        }
    });
    window.wwCcCreateContextEditor = ({ getSession, canEdit, inputs, selectContext, selectOutput, adopt, reconcile }) => {
        const root = document.getElementById('wwCcContextEditor');
        const contextSelect = document.getElementById('wwCcContextSelect');
        const outputSelect = document.getElementById('wwCcContextOutput');
        const rows = document.getElementById('wwCcContextRoles');
        const summary = document.getElementById('wwCcContextSummary');
        const review = document.getElementById('wwCcContextReview');
        const update = document.getElementById('wwCcContextAdopt');
        let data = freeze([]), status = 'idle', error = '', generation = 0, controller = null, ticket = null;
        let queued = false, hardChange = false, contextSignature = null;
        const active = () => { const s = getSession(); return s?.operationId === 'line_to_line_voltage' ? s : null; };
        const selected = () => data.find(c => c.engineering_context_id === active()?.context.engineeringContextId);
        const valid = proof => {
            const s = active();
            return !!s && !!proof && proof === ticket && proof.generation === generation
                && proof.sessionId === s.sessionId && proof.workspaceId === currentWorkspaceId()
                && proof.epoch === ww.epoch && proof.timing === wwTimingCatalogueGeneration;
        };
        function offer(id, expectedGeneration = generation) {
            const snapshot = data.find(c => c.engineering_context_id === id);
            return status === 'ready' && valid(ticket) && generation === expectedGeneration && snapshot
                ? freeze({ generation, snapshot }) : null;
        }
        function describeRole(role) {
            const signal = role.channel_ref && inputs.resolve(role.channel_ref);
            if (!signal) return role.inspection || { text: role.channel_label || 'Unresolved input', html: escapeHtml(role.channel_label || 'Unresolved input'), provenance: '', unit: role.unit || '' };
            const label = inputs.describe(signal);
            const p = signal.origin === 'raw' ? { complete: true, sourceIds: [signal.sourceId] } : wwCcNavigator.provenance(signal.calculatedChannelId);
            // Single-source labels already use the shared displayed Trigger.
            // Keep each recording attached to its own timestamp for a multi-
            // recording input; never invent one owning recording/event date.
            const provenance = p?.complete && p.sourceIds.length > 1
                ? ['Multiple Sources', ...p.sourceIds.map(id => inputs.sourceLabel(id)).filter(Boolean)].join(' · ')
                : label.provenance;
            return { ...label, provenance, canonicalName: signal.name };
        }
        function snapshot(value) {
            const roles = Object.fromEntries(roleKeys().map(key => {
                const role = { ...value.roles[key], channel_ref: ref(value.roles[key].channel_ref) };
                return [key, { ...role, inspection: describeRole(role) }];
            }));
            return freeze({ ...value, roles });
        }
        function paintOptions(control, entries, value) {
            const signature = JSON.stringify(entries);
            if (control.dataset.options !== signature) {
                control.replaceChildren(...entries.map(([id, label, disabled]) => {
                    const option = document.createElement('option'); option.value = id; option.textContent = label;
                    option.disabled = !!disabled; return option;
                }));
                control.dataset.options = signature;
            }
            control.value = value;
        }
        function render() {
            const s = active(); root.hidden = !s; if (!s) return;
            document.getElementById('wwCcOperandFoundation').hidden = true;
            root.querySelector('h3').textContent = WW_CC_OPERATIONS[s.operationId].label;
            const intent = s.context, applied = intent.applied, latest = selected();
            root.dataset.state = intent.status; root.dataset.editVersion = String(s.editVersion);
            const names = new Map();
            for (const c of data) names.set(c.display_name, (names.get(c.display_name) || 0) + 1);
            const contexts = [['', 'Select Engineering Context', true], ...data.map(c => {
                // Duplicate context names are not identities. Discriminate them
                // using each supplied role's shared provenance, including
                // multi-recording/calculated provenance without inventing an owner.
                const provenance = names.get(c.display_name) > 1
                    ? [...new Set(roleKeys().map(key => c.roles[key].inspection.provenance).filter(Boolean))].join(' / ') : '';
                return [c.engineering_context_id, c.display_name + (provenance ? ' — ' + provenance : '')];
            })];
            if (intent.engineeringContextId && !latest) contexts.push([intent.engineeringContextId,
                (applied?.display_name || intent.engineeringContextId) + ' — unavailable', true]);
            paintOptions(contextSelect, contexts, intent.engineeringContextId || '');
            contextSelect.disabled = status !== 'ready';
            const display = latest && intent.status === 'current' ? latest : applied;
            // Native options/attributes cannot render rich subscripts; use the
            // shared plain context-specific electrical notation, canonical values unchanged.
            paintOptions(outputSelect, WW_CC_LL_OUTPUTS.map(({ value, label }) => {
                const ready = latest?.outputs[value]?.available === true;
                return [value, (value === 'all_three' ? label : wwLineToLinePairText(value, display?.phase_display))
                    + (intent.engineeringContextId && !ready ? ' — unavailable' : ''),
                    !intent.engineeringContextId || status !== 'ready' || !ready];
            }), intent.output);
            outputSelect.disabled = !intent.engineeringContextId || status !== 'ready';
            for (const key of roleKeys()) {
                const node = rows.querySelector('[data-context-role="' + key + '"]');
                const role = applied?.roles[key];
                node.querySelector('.ww-cc-context-role-label').innerHTML = wwRoleLabelHtml(key, display?.phase_display);
                const content = node.querySelector('.ww-cc-operand-content');
                const label = role ? describeRole(role) : { text: 'Select Engineering Context', html: 'Not selected', provenance: '' };
                content.children[0].innerHTML = label.html;
                content.children[1].textContent = role ? [role.unit,
                    label.canonicalName && label.canonicalName !== label.text ? label.canonicalName : '', label.provenance].filter(Boolean).join(' · ') : '';
                content.children[2].textContent = role ? [role.status === 'ready' ? '' : role.status.replaceAll('_', ' '), role.message].filter(Boolean).join(': ') : '';
                content.children[2].hidden = !content.children[2].textContent;
                const detail = [label.text, label.canonicalName && label.canonicalName !== label.text ? label.canonicalName : '',
                    role?.unit, label.provenance, role?.status, role?.message].filter(Boolean).join('\n');
                node.title = detail;
                content.setAttribute('aria-label', wwRoleLabelText(key, display?.phase_display) + ': ' + detail.replaceAll('\n', ', '));
                node.dataset.roleStatus = role?.status || 'empty';
                const changed = latest && role && (wwCcPowerRefKey(latest.roles[key].channel_ref) !== wwCcPowerRefKey(role.channel_ref)
                    || latest.roles[key].status !== role.status || latest.roles[key].unit !== role.unit || latest.roles[key].message !== role.message);
                const change = content.children[3];
                change.hidden = !changed;
                if (changed) {
                    const next = latest.roles[key], nextLabel = describeRole(next);
                    change.textContent = 'Updated: ' + nextLabel.text + (nextLabel.provenance ? ' · ' + nextLabel.provenance : '')
                        + ' · ' + next.status.replaceAll('_', ' ') + (next.message ? ' · ' + next.message : '');
                }
            }
            const availability = latest?.outputs[intent.output];
            summary.textContent = status === 'loading' ? 'Checking Engineering Contexts…'
                : status === 'error' ? error
                : !applied ? (data.length ? 'Select an Engineering Context. Inputs follow its resolved phase voltages.' : 'No Engineering Contexts are available.')
                : [display?.summary, availability ? availability.available ? 'Selected output available. Engineering validation pending.' : availability.reason || 'Selected output unavailable.' : 'Selected context is unavailable.'].filter(Boolean).join(' ');
            review.textContent = intent.requiresReview || ['checking', 'unavailable', 'error'].includes(intent.status)
                ? intent.reason || 'Applied inputs retained for historical inspection. Review required.' : '';
            review.hidden = !review.textContent;
            update.hidden = !(intent.requiresReview && status === 'ready' && offer(intent.engineeringContextId));
            update.dataset.generation = String(generation);
            root.setAttribute('aria-busy', String(status === 'loading'));
        }
        function invalidate({ uncertain = false } = {}) {
            const s = active(); if (!s) return;
            ++generation; controller?.abort(); controller = null; ticket = null;
            status = 'loading'; error = ''; hardChange ||= uncertain;
            reconcile(s.sessionId, { status: 'checking', uncertain }); render();
            // Coalesce synchronous context/raw/calculated publications; no queue
            // of superseded requests and no polling or per-render fetch.
            if (queued) return;
            queued = true;
            queueMicrotask(() => { queued = false; if (active()) load(); });
        }
        async function load() {
            const s = active(); if (!s) return;
            const proof = freeze({ generation, sessionId: s.sessionId, workspaceId: s.workspaceId,
                epoch: s.workspaceEpoch, timing: wwTimingCatalogueGeneration });
            ticket = proof; controller = new AbortController();
            const started = performance.now();
            try {
                const response = await fetch(apiBaseUrl() + '/api/v1/workspaces/' + encodeURIComponent(s.workspaceId)
                    + '/calculated-channels/line-to-line-voltage/readiness', { signal: controller.signal });
                if (!valid(proof)) return;
                if (!response.ok) throw new Error('Readiness request failed (HTTP ' + response.status + '). Reopen configuration to retry.');
                const values = await response.json(); if (!valid(proof)) return;
                if (!Array.isArray(values)) throw new Error('Readiness inventory unavailable. Reopen configuration to retry.');
                data = freeze(values.map(snapshot)); status = 'ready';
                const next = selected();
                reconcile(s.sessionId, { status: 'ready', snapshot: next || null, uncertain: hardChange });
                hardChange = false; render();
            } catch (cause) {
                if (!valid(proof) || cause.name === 'AbortError') return;
                status = 'error'; error = cause.message;
                reconcile(s.sessionId, { status: 'error', reason: error }); render();
            } finally {
                if (valid(proof)) {
                    performance.clearMeasures('ww-cc-context:readiness');
                    performance.measure('ww-cc-context:readiness', { start: started, end: performance.now() });
                }
            }
        }
        function relevant(event) {
            const applied = active()?.context.applied; if (!applied) return false;
            const refs = roleKeys().map(key => applied.roles[key].channel_ref).filter(Boolean);
            const sourceIds = new Set(refs.flatMap(r => wwTimingSourcesForRef(r)));
            const keys = event.keys || [];
            return !refs.length || !keys.length || keys.some(key => refs.some(r => key === (r.kind === 'source'
                ? 'raw:analog:' + wwChannelKey(r.source_id, r.channel_name) : 'calculated:' + r.calculated_channel_id))
                || [...sourceIds].some(id => key.startsWith('raw:analog:' + id + '::')));
        }
        contextSelect.addEventListener('change', () => { const s = active(); if (s) selectContext(s.sessionId, contextSelect.value); render(); });
        outputSelect.addEventListener('change', () => { const s = active(); if (s) selectOutput(s.sessionId, outputSelect.value); render(); });
        update.addEventListener('click', () => { const s = active(); if (s) adopt(s.sessionId, Number(update.dataset.generation)); render(); });
        // One document-lifetime consumer; never bootstrap Analysis (which can
        // create suggestions), never register another consumer on reopening.
        wwAnalysisRegisterContextConsumer({ onContexts(contexts) {
            if (!active()) return;
            const members = c => c.members.map(m => [wwCcPowerRefKey(m.channel_ref), m.phase, m.phase_source, m.original_phase_label]);
            const next = JSON.stringify(contexts.map(c => [c.id, members(c), c.status, c.phase_display]));
            if (next === contextSignature) return;
            const selectedId = active().context.engineeringContextId;
            const context = contexts.find(c => c.id === selectedId);
            const previous = contextSignature && JSON.parse(contextSignature).find(c => c[0] === selectedId);
            const changedSelected = !!previous && !!context && JSON.stringify(previous[1]) !== JSON.stringify(members(context));
            contextSignature = next; invalidate({ uncertain: changedSelected });
        } });
        return Object.freeze({ render, offer,
            get inspection() { return freeze({ status, generation, contexts: data, error }); },
            start() { data = freeze([]); hardChange = false; contextSignature = null; if (active()) invalidate(); else root.hidden = true; },
            catalogue(event) {
                if (!active()) return;
                if (event.type === 'presentation') { render(); return; }
                invalidate({ uncertain: event.type === 'updated' && relevant(event) });
            },
            close() { ++generation; controller?.abort(); controller = null; ticket = null; data = freeze([]);
                status = 'idle'; error = ''; hardChange = false; contextSignature = null; root.hidden = true; }
        });
    };
})();

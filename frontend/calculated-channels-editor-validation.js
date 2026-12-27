// C3 + 2C Stage 2: the preflight client. It sends the immutable draft's configuration to POST .../calculated-channels/preflight and keeps
// the latest reply that is still current. It owns no draft, makes no engineering decision and duplicates no policy: eligibility,
// blockers, acknowledgements and pending checks are the backend's. It only decides WHEN to ask (staged, debounced, de-duplicated) and
// which replies may still be shown (session, workspace epoch, edit version, request generation).
(() => {
    'use strict';
    if (window.wwCcCreateValidationController) return;
    const TYPING_DELAY_MS = 450;
    window.wwCcCreateValidationController = ({ getSession, build, onChange, evidence }) => {
        const stats = { requests: 0, metadata: 0, samples: 0, discarded: 0, aborted: 0, skipped: 0, failures: 0 };
        let timer = null, controller = null, generation = 0, evidenceGeneration = 0, fingerprint = '', lastSent = '';
        // `snapshot` is what the presenters read. `config` identifies the configuration the reply belongs to.
        let snapshot = idle();
        const acknowledged = new Map(); // acknowledgement id -> the digest the engineer ticked (verified server side on every reply)
        const staleNotes = new Set();   // acknowledgements whose evidence changed: "confirm again" until the engineer confirms or the session ends
        function idle() { return Object.freeze({ state: 'idle', config: '', response: null, missing: [], message: '', stale: [], stage: '' }); }
        const publish = next => { snapshot = Object.freeze(next); onChange(snapshot); };
        function abort() {
            if (timer !== null) { clearTimeout(timer); timer = null; }
            if (controller) { controller.abort(); controller = null; stats.aborted++; }
        }
        function reset() { abort(); acknowledged.clear(); staleNotes.clear(); lastSent = ''; fingerprint = ''; generation++; publish(idle()); }
        const keyOf = (request, depth) => JSON.stringify([request.body, depth, evidenceGeneration, [...acknowledged]]);
        // The configuration changed (or an acknowledgement did): decide whether to ask the backend again.
        function trigger({ delay = 0, depth = 'metadata', keep = false } = {}) {
            const session = getSession();
            if (!session || session.operationId === 'line_to_line_voltage' || !session.settings) { reset(); return; }
            const request = build(session);
            abort();
            // Every request is based on the evidence as it is now, so only a LATER change to that evidence re-asks.
            fingerprint = JSON.stringify(evidence(session));
            if (!request.ready) { lastSent = ''; publish({ ...idle(), state: 'incomplete', missing: request.missing }); return; }
            const key = keyOf(request, depth);
            if (key === lastSent && snapshot.response && snapshot.config === key) { stats.skipped++; return; }
            // The follow-up samples request keeps the metadata reply on screen (no flicker of the status or the findings).
            publish(keep && snapshot.response ? { ...snapshot, state: 'validating', config: key, stage: depth }
                : { ...idle(), state: 'validating', config: key, missing: request.missing, stage: depth });
            timer = setTimeout(() => { timer = null; send(session.sessionId, request, depth); }, delay);
        }
        async function send(sessionId, request, depth) {
            const session = getSession();
            if (!session || session.sessionId !== sessionId) return;
            const mine = ++generation, key = keyOf(request, depth);
            const draft = { session_id: session.sessionId, workspace_epoch: String(session.workspaceEpoch), edit_version: session.editVersion, request_generation: mine };
            const body = { ...request.body, depth, acknowledgements: [...acknowledged].map(([id, digest]) => ({ id, digest })), draft };
            controller = new AbortController();
            const signal = controller.signal;
            lastSent = key; stats.requests++; stats[depth]++;
            let response, payload = null;
            try {
                response = await fetch(apiBaseUrl() + '/api/v1/workspaces/' + encodeURIComponent(session.workspaceId) + '/calculated-channels/preflight',
                    { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body), signal });
                if (response.ok) payload = await response.json();
            } catch (error) {
                if (error?.name === 'AbortError') return;
                response = null;
            }
            const live = getSession();
            // A reply is shown only when nothing has moved on since it was requested: whatever a superseded request says, it does not
            // apply to the current configuration.
            const current = mine === generation && !signal.aborted && !!live && live.sessionId === sessionId
                && live.editVersion === session.editVersion && live.workspaceEpoch === session.workspaceEpoch;
            if (!current) { stats.discarded++; return; }
            controller = null;
            const echoed = payload?.draft;
            if (!payload || echoed?.request_generation !== mine || echoed?.edit_version !== session.editVersion
                || echoed?.session_id !== sessionId || String(echoed?.workspace_epoch) !== String(session.workspaceEpoch)) {
                // No automatic retry: the next edit or acknowledgement asks again.
                stats.failures++; lastSent = '';
                publish({ ...idle(), state: 'unavailable', config: key, message: 'Validation is unavailable. Change the configuration to try again.' });
                return;
            }
            for (const finding of payload.findings) {
                const ack = finding.acknowledgement;
                if (ack && ack.state === 'stale') { acknowledged.delete(ack.id); staleNotes.add(ack.id); }
            }
            publish({ state: 'ready', config: key, response: payload, missing: request.missing, message: '', stale: [...staleNotes], stage: depth });
            // D-5: the samples-depth check runs once, automatically, for a complete configuration that has nothing left to fix and still
            // has sample-reading checks pending. Never repeated for the same key and never for a calculation-time-only condition.
            const pending = payload.findings.filter(f => f.severity === 'pending');
            const blockers = payload.findings.some(f => f.severity === 'blocker');
            const incomplete = pending.some(f => f.code === 'inputs_incomplete' || f.code === 'parameter_required');
            if (depth === 'metadata' && !blockers && !incomplete && payload.deferred_checks.length) trigger({ depth: 'samples', keep: true });
        }
        function acknowledge(id, checked) {
            const finding = snapshot.response?.findings.find(f => f.acknowledgement?.id === id);
            if (!finding) return false;
            if (checked) { acknowledged.set(id, finding.acknowledgement.digest); staleNotes.delete(id); } else acknowledged.delete(id);
            // Re-ask at the depth the engineer is looking at; the digests, not the checkbox, decide what is acknowledged.
            lastSent = '';
            trigger({ depth: snapshot.stage === 'samples' ? 'samples' : 'metadata', keep: true });
            return true;
        }
        // Evidence (not presentation) changed: a recording frequency, a source or a calibration. Search, filters, resizing, themes
        // and focus never reach this method.
        function evidenceChanged(force = false) {
            const next = JSON.stringify(evidence(getSession()));
            if (!force && next === fingerprint) return false;
            fingerprint = next; evidenceGeneration++; trigger({ delay: 0 }); return true;
        }
        return Object.freeze({
            trigger, acknowledge, evidenceChanged, reset,
            // The engineer's own edits start from the current evidence; remember it so only real changes re-ask.
            markEvidence() { fingerprint = JSON.stringify(evidence(getSession())); },
            get snapshot() { return snapshot; }, stats, TYPING_DELAY_MS,
            close() { abort(); acknowledged.clear(); staleNotes.clear(); lastSent = ''; fingerprint = ''; generation++; snapshot = idle(); },
        });
    };
})();

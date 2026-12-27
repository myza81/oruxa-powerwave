// Slice 2F: Create and Save. An explicit Create action asks the backend to create the configuration the engineer previewed, through the
// reviewed-create routes (POST .../calculated-channels/create-reviewed, or the Line-to-Line context route), which re-validate the
// configuration now, require the reviewed digests to still be current and run the very Create every other path runs. Nothing here
// calculates, validates or classifies; this module owns only the name fields, the display preference and the request lifecycle.
//
// Eligibility. The owner (`describe`) states whether the configuration may be created and the binding key; Create is offered only while the
// Preview presenter shows a result for exactly that key (so a material change withdraws it at once) and every name is acceptable. The name and
// the "Add to Waveform" preference are presentation: they are never part of the key, so editing them never invalidates a preview.
//
// Duplicate prevention. One request at a time. Every Create carries a creation-attempt identity (`creation_attempt_id`) that the backend stores on
// the channel(s) and replays idempotently. When the outcome of a request cannot be observed (no response, an unreadable reply or a server
// error) the authoritative list is re-read and the request's OWN result is recognised by that attempt identity, never by a name another request
// could also have created. Until the outcome is known the draft is locked against material edits (nothing can be lost to a later success),
// "Check again" only re-reads (a status check never repeats the creation), and only a successful read that finds none re-enables Create.
// A creation is shown only after the backend registered it; a failure to DISPLAY it afterwards is reported separately by the editor.
(() => {
    'use strict';
    if (window.wwCcCreateCreator) return;
    const MAX_NAME_LENGTH = 120;
    const DEFAULT_ERROR = 'The calculated channel could not be created.';
    let showPreference = false;     // the engineer's last choice, for this page's lifetime only (never stored)
    const newAttemptId = () => 'att-' + (window.crypto?.randomUUID ? window.crypto.randomUUID() : Date.now().toString(36) + Math.random().toString(36).slice(2, 14));
    window.wwCcCreateCreator = ({ getSession, isActive, describe, preview, onCreated, onRefused, onChange }) => {
        const root = document.getElementById('wwCcEditorCreate');
        const host = document.getElementById('wwCcEditorCreateNames');
        const show = document.getElementById('wwCcEditorCreateShow');
        const status = document.getElementById('wwCcEditorFooterNote');
        const run = document.getElementById('wwCcEditorCreateRun');
        const stats = { requests: 0, reconciles: 0, created: 0, refused: 0 };
        let state = 'idle', message = '', sessionId = null, signature = '', inflight = false, failedKey = '', failedResult = null, unresolved = null;
        let lastAttempt = null;    // { id, key, names }: a retry of the SAME configuration and names reuses the identity, so a late success is replayed, never duplicated
        const values = new Map(), touched = new Set(), inputs = new Map();
        show.checked = showPreference;

        // ---- names -------------------------------------------------------------------------------------------------------------------
        function nameErrors(fields) {
            const existing = new Set(Array.from(ww.calculatedChannels.values()).map(channel => channel.name));
            const errors = {};
            for (const { key } of fields) {
                const name = (values.get(key) || '').trim();
                if (!name) errors[key] = 'Enter a name.';
                else if (name.length > MAX_NAME_LENGTH) errors[key] = 'Use ' + MAX_NAME_LENGTH + ' characters or fewer.';
                else if (existing.has(name)) errors[key] = 'A calculated channel named "' + name + '" already exists.';
                else if (fields.some(other => other.key !== key && (values.get(other.key) || '').trim() === name)) errors[key] = 'Each output needs a different name.';
            }
            return errors;
        }
        function syncFields(spec) {
            const session = getSession();
            if (session.sessionId !== sessionId) { sessionId = session.sessionId; values.clear(); touched.clear(); signature = ''; state = 'idle'; message = ''; }
            const fields = spec.fields || [];
            const next = JSON.stringify(fields.map(f => f.key));
            if (next !== signature) {
                signature = next; inputs.clear();
                host.replaceChildren(...fields.map(field => {
                    const label = document.createElement('label'); label.className = 'ww-cc-create-name';
                    const caption = document.createElement('span'); caption.className = 'ww-cc-create-name-label';
                    caption.innerHTML = field.label ? wwRichLabelHtml(field.label.html) : 'Name';
                    const input = document.createElement('input'); input.type = 'text'; input.className = 'ww-rd-edit-input'; input.maxLength = MAX_NAME_LENGTH; input.autocomplete = 'off';
                    input.dataset.nameKey = field.key; input.setAttribute('aria-label', field.label ? field.label.text + ' name' : 'Channel name');
                    label.append(caption, input); inputs.set(field.key, input);
                    return label;
                }));
            }
            for (const field of fields) {
                // An untouched field follows the suggestion; a name the engineer typed is never replaced.
                if (!touched.has(field.key)) values.set(field.key, field.suggestion || '');
                const input = inputs.get(field.key), value = values.get(field.key) || '';
                if (input && input.value !== value) input.value = value;
            }
            return fields;
        }
        // ---- presentation ------------------------------------------------------------------------------------------------------------
        function paint() {
            const session = getSession();
            const spec = session && isActive() ? describe(session) : null;
            if (!spec) { paintClosed(); return; }
            const fields = syncFields(spec), errors = nameErrors(fields);
            const ready = spec.eligible && preview.state === 'ready' && preview.current?.key === spec.key;
            // A refusal stays on screen until the configuration moves to a different (valid) one, or a NEW preview replaces the one that was refused;
            // a transient re-validation in between (empty key) does not clear it.
            if ((state === 'failed' || state === 'refused') && ((spec.key && spec.key !== failedKey) || (preview.current && preview.current.id !== failedResult))) { state = 'idle'; message = ''; }
            const busy = inflight && state === 'creating', firstError = fields.map(f => errors[f.key]).find(Boolean) || '';
            for (const field of fields) {
                const input = inputs.get(field.key);
                if (input) { input.disabled = busy || state === 'unknown'; input.setAttribute('aria-invalid', String(!!errors[field.key] && touched.has(field.key))); }
            }
            show.disabled = busy || state === 'unknown';
            run.disabled = state === 'unknown' ? false : busy || !ready || !!firstError;
            run.textContent = busy ? 'Creating…' : state === 'unknown' ? 'Check again' : 'Create';
            let text;
            if (busy) text = 'Creating…';
            else if (state === 'unknown' || state === 'failed' || state === 'refused') text = message;
            else if (!spec.eligible) text = (spec.reason || 'Complete the configuration to create.').replace(/ to preview\.$/, ' to create.');
            else if (!ready) text = 'Preview the result to create it.';
            else text = firstError;
            status.textContent = text;
            root.dataset.state = busy ? 'creating' : state === 'idle' ? (run.disabled ? 'unavailable' : 'ready') : state;
            onChange?.();
        }
        function paintClosed() {
            host.replaceChildren(); inputs.clear(); signature = '';
            run.disabled = true; run.textContent = 'Create'; show.disabled = false;
            status.textContent = 'Preview the result to create it.'; root.dataset.state = 'unavailable';
        }
        // ---- the request -------------------------------------------------------------------------------------------------------------
        const names = fields => Object.fromEntries(fields.map(f => [f.key, (values.get(f.key) || '').trim()]));
        async function listChannels(workspaceId) {
            stats.reconciles++;
            try {
                const response = await fetch(apiBaseUrl() + '/api/v1/workspaces/' + encodeURIComponent(workspaceId) + '/calculated-channels');
                if (!response.ok) return null;
                const body = await response.json();
                return Array.isArray(body) ? body : null;
            } catch (error) { return null; }
        }
        // The outcome of a request is unknown: the channel(s) carrying this request's creation-attempt identity are its result. A name alone is not
        // evidence (another request could have created the same name); a channel without this identity is never claimed.
        async function reconcile(attempt) {
            const list = await listChannels(attempt.workspaceId);
            if (!list) return { known: false };
            const fresh = list.filter(c => c.creation_attempt_id === attempt.id);
            return fresh.length === attempt.names.length ? { known: true, channels: fresh } : { known: true, channels: [] };
        }
        function stillCurrent(attempt) { return currentWorkspaceId() === attempt.workspaceId && ww.epoch === attempt.epoch; }
        function succeeded(attempt, channels) {
            inflight = false; state = 'idle'; message = ''; unresolved = null; stats.created++;
            wwCalculatedChannelsUpsert(channels);              // the saved channel(s) are now in the shared mirror: the navigator and every consumer refresh through it
            onCreated({ channels, show: show.checked, sessionId: attempt.sessionId });
        }
        async function settle(attempt) {
            const result = await reconcile(attempt);
            if (!stillCurrent(attempt)) { inflight = false; state = 'idle'; unresolved = null; paint(); return; }
            if (result.known && result.channels.length) { succeeded(attempt, result.channels); return; }
            inflight = false; failedKey = attempt.key; failedResult = preview.current?.id ?? null;
            if (result.known) { unresolved = null; state = 'failed'; message = 'The calculated channel was not created. Check the connection, then try again.'; }
            else { state = 'unknown'; unresolved = attempt; message = 'Could not confirm whether the channel was created. The configuration is locked until it is known; check again.'; }
            paint();
        }
        async function start() {
            if (inflight) return;
            if (state === 'unknown' && unresolved) { inflight = true; state = 'creating'; paint(); await settle(unresolved); return; }
            const session = getSession(); if (!session || !isActive()) return;
            const spec = describe(session), fields = spec.fields || [], errors = nameErrors(fields);
            if (!spec.eligible || preview.state !== 'ready' || preview.current?.key !== spec.key || Object.keys(errors).length) { paint(); return; }
            showPreference = show.checked;
            const submitted = names(fields);
            const attemptNames = fields.map(f => submitted[f.key]);
            const reuse = lastAttempt && lastAttempt.key === spec.key && JSON.stringify(lastAttempt.names) === JSON.stringify(attemptNames);
            const id = reuse ? lastAttempt.id : newAttemptId();
            lastAttempt = { id, key: spec.key, names: attemptNames };
            const body = spec.mode === 'pairs' ? { ...spec.body, names: submitted, creation_attempt_id: id } : { ...spec.body, name: submitted.result, creation_attempt_id: id };
            const attempt = { id, workspaceId: session.workspaceId, epoch: session.workspaceEpoch, sessionId: session.sessionId, key: spec.key,
                operation: spec.operation, names: attemptNames };
            inflight = true; state = 'creating'; message = ''; stats.requests++; unresolved = attempt; paint();
            let response = null, payload = null;
            try {
                response = await fetch(apiBaseUrl() + '/api/v1/workspaces/' + encodeURIComponent(attempt.workspaceId) + '/calculated-channels' + spec.createPath,
                    { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
                payload = await response.json().catch(() => null);
            } catch (error) { response = null; }
            if (!stillCurrent(attempt)) { inflight = false; state = 'idle'; unresolved = null; paint(); return; }
            const created = response && response.status === 201 && Array.isArray(payload?.channels) && payload.channels.length === attempt.names.length
                && payload.channels.every(c => c && typeof c.id === 'string') ? payload.channels : null;
            if (created) { unresolved = null; succeeded(attempt, created); return; }
            if (response && response.status >= 400 && response.status < 500) {
                const detail = payload?.detail || {};
                inflight = false; unresolved = null; stats.refused++; failedKey = attempt.key; failedResult = preview.current?.id ?? null;
                const configuration = detail.code === 'creation_configuration_changed' || detail.code === 'creation_not_ready';
                state = configuration ? 'refused' : 'failed';
                message = wwFriendlyError(detail.code, detail.message || DEFAULT_ERROR);
                paint();
                if (configuration) onRefused?.(detail.code);
                return;
            }
            await settle(attempt);                                    // no response, an unreadable reply or a server error: the outcome is unknown
        }
        // Delegated: the fields come and go with each session, the listeners never do (a fixed, session-independent resource count).
        host.addEventListener('input', event => {
            const input = event.target.closest?.('input[data-name-key]'); if (!input) return;
            values.set(input.dataset.nameKey, input.value); touched.add(input.dataset.nameKey);
            if (state === 'failed' || state === 'refused') { state = 'idle'; message = ''; }
            paint();
        });
        host.addEventListener('keydown', event => {
            if (event.key === 'Enter' && event.target.closest?.('input[data-name-key]') && !run.disabled && state !== 'unknown') { event.preventDefault(); start(); }
        });
        run.addEventListener('click', () => { start(); });
        show.addEventListener('change', () => { showPreference = show.checked; });
        function close() {
            sessionId = null; signature = ''; values.clear(); touched.clear(); inputs.clear();
            if (!inflight) { state = 'idle'; message = ''; unresolved = null; lastAttempt = null; }
            paintClosed();
        }
        return Object.freeze({ refresh: paint, close, stats, start() { paint(); },
            get busy() { return inflight; }, get state() { return state; },
            // The draft may not change while the outcome of a request is unknown (or the request is in flight).
            get locked() { return inflight || state === 'unknown'; },
            get unresolvedNames() { return state === 'unknown' && unresolved ? unresolved.names.slice() : null; } });
    };
})();

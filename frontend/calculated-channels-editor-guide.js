// Guided Operation Configuration (presentation only). Numbers the visible workflow steps, marks the one the engineer is on, and writes ONE
// workflow line that says what happens next. It reads the states the existing presenters already publish (the preflight snapshot, the
// operand structure, the Preview and Create states) and owns no draft, no request and no engineering decision: whether a configuration is
// valid, previewable or creatable is still decided by the backend preflight and the existing presenters. An input-completeness marker says
// "assigned", never "valid".
(() => {
    'use strict';
    if (window.wwCcCreateGuide) return;
    window.wwCcCreateGuide = ({ getSession, validation }) => {
        const el = id => document.getElementById(id);
        const operandRoot = el('wwCcOperandEditor'), settingsRoot = el('wwCcSettings'), contextRoot = el('wwCcContextEditor');
        const previewRoot = el('wwCcEditorPreview'), createRoot = el('wwCcEditorCreate');
        const previewRun = el('wwCcEditorPreviewRun'), createRun = el('wwCcEditorCreateRun'), previewStatus = el('wwCcEditorPreviewStatus');
        const heads = { inputs: el('wwCcStepInputs'), settings: el('wwCcSettingsHeading'), preview: el('wwCcStepPreview'),
            context: el('wwCcContextStepSelect'), contextPreview: el('wwCcContextStepPreview') };
        const flows = { operand: el('wwCcFlowStatus'), context: el('wwCcContextFlowStatus') };
        let frame = null;
        const setText = (node, text) => { if (node.textContent !== text) node.textContent = text; };
        const setData = (node, key, value) => { if (node.dataset[key] !== value) node.dataset[key] = value; };
        function step(head, number, { current = false, done = false, state = null }) {
            setText(head.querySelector('.ww-cc-step-number'), String(number));
            setData(head, 'current', String(current)); setData(head, 'done', String(done));
            if (state !== null) setText(head.querySelector('.ww-cc-step-state'), state);
        }
        // What happens next, from the states the presenters already publish. Priority: a creation in flight or refused, the Preview result,
        // then why Preview is not yet available.
        function flowModel(session, isContext) {
            const create = createRoot.dataset.state, preview = previewRoot.dataset.state;
            if (create === 'creating') return { kind: 'busy', text: 'Creating the channel…' };
            if (create === 'failed' || create === 'refused' || create === 'unknown') return { kind: 'attention', text: 'The channel was not created. See the message below.' };
            if (preview === 'ready') return create === 'ready' ? { kind: 'create', text: 'Preview calculated. Ready to create.' }
                : { kind: 'create', text: 'Preview calculated. Check the name to create.' };
            if (preview === 'loading') return { kind: 'busy', text: 'Calculating the preview…' };
            if (preview === 'error' || preview === 'refused') return { kind: 'attention', text: 'The preview could not be calculated. See the preview card.' };
            if ((preview === 'available' || preview === 'stale') && !previewRun.disabled)
                return { kind: 'preview', text: preview === 'stale' ? 'The configuration changed. Preview again.' : 'Ready for Preview.' };
            if (isContext) return { kind: 'incomplete', text: previewStatus.textContent || 'Select an Engineering Context.' };
            const model = window.wwCcValidationPresentation(validation.snapshot, session), structure = operandRoot.dataset.structure || 'empty';
            // While the validation status box is shown it carries the sentence for these four conditions (wwCcValidationSentence); the workflow
            // line stays empty rather than repeat it.
            if (model.state === 'blocked') return { kind: 'blocked', text: '' };
            if (model.state === 'confirm') return { kind: 'confirm', text: '' };
            if (model.state === 'unavailable') return { kind: 'attention', text: '' };
            if (model.state === 'incomplete') return { kind: 'incomplete', text: '' };
            if (structure !== 'complete')
                return { kind: 'incomplete', text: structure !== 'complete' ? 'Assign the inputs to continue.' : 'Enter the required settings to continue.' };
            return { kind: 'busy', text: 'Checking the configuration…' };
        }
        function paint() {
            frame = null;
            const session = getSession(); if (!session) return;
            const isContext = session.operationId === 'line_to_line_voltage';
            const flow = flowModel(session, isContext);
            setText(isContext ? flows.context : flows.operand, flow.text); setData(isContext ? flows.context : flows.operand, 'kind', flow.kind);
            setData(previewRun, 'next', String(flow.kind === 'preview'));
            setData(createRun, 'next', String(flow.kind === 'create' && createRoot.dataset.state === 'ready'));
            if (isContext) {
                const chosen = !!session.context?.engineeringContextId;
                step(heads.context, 1, { current: !chosen, done: chosen, state: chosen ? 'Context selected' : '' });
                step(heads.contextPreview, 2, { current: chosen });
                return;
            }
            const structure = operandRoot.dataset.structure || 'empty', snapshot = validation.snapshot;
            const applies = !settingsRoot.hidden && settingsRoot.dataset.bare !== 'true';
            const inputsDone = structure === 'complete';
            const awaiting = applies && inputsDone && snapshot.state === 'incomplete' && snapshot.missing.length > 0;
            step(heads.inputs, 1, { current: !inputsDone, done: inputsDone });
            step(heads.settings, 2, { current: awaiting, done: applies && inputsDone && !awaiting, state: awaiting ? 'Required' : '' });
            step(heads.preview, applies ? 3 : 2, { current: inputsDone && !awaiting });
        }
        function schedule() { if (frame === null && getSession()) frame = requestAnimationFrame(paint); }
        // No observer: the editor already holds a fixed, pinned set. The presenters' own change points (operand render, settings/findings
        // render, Preview and Create paints, context commits) call schedule().
        return Object.freeze({ schedule,
            start() { schedule(); },
            close() {
                if (frame !== null) cancelAnimationFrame(frame); frame = null;
                for (const node of Object.values(flows)) { setText(node, ''); setData(node, 'kind', ''); }
                setData(previewRun, 'next', 'false'); setData(createRun, 'next', 'false');
            } });
    };
})();

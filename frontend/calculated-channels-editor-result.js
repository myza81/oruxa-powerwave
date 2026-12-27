// C3 + 2C Stage 2: the Result section (output unit and the resolved formula). Presentation only. The formula is built from the draft's
// actual ordered occurrences, explicit roles and parameters, and follows the calculation's own semantics (the multiplication
// constant, left-to-right Addition/Subtraction with repeated inputs, one trailing cycle for RMS and power, Re{S}/Im{S}/|S| with S the
// sum of V·I* over the paired phasors). The unit comes only from the backend preflight; nothing about a result is invented.
(() => {
    'use strict';
    if (window.wwCcResolveFormula) return;
    const slot = '<span class="ww-cc-formula-slot">input</span>';
    const MINUS = '−';
    const joinWith = (parts, separator) => ({ html: parts.map(p => p.html).join(separator), text: parts.map(p => p.text).join(separator) });
    const constantText = text => {
        const n = Number(text);
        if (text === '' || !Number.isFinite(n)) return null;
        return n < 0 ? '(' + MINUS + String(Math.abs(n)) + ')' : String(n);
    };
    // input(i): { html, text } for the i-th assigned occurrence (or null while unassigned). `settings` is the draft's settings and
    // `frequencyHz` the resolved nominal frequency (null while unresolved).
    window.wwCcResolveFormula = (session, input, frequencyHz) => {
        const op = session.operationId, s = session.settings;
        const part = index => input(index) || { html: slot, text: 'input' };
        const cycle = Number.isFinite(frequencyHz) ? '1 cycle at ' + frequencyHz + ' Hz (' + wwCcSettingsModel.cycleMs(frequencyHz) + ' ms)' : '1 cycle at the nominal frequency';
        let html, text;
        if (op === 'reverse_polarity') { const a = part(0); html = MINUS + '(' + a.html + ')'; text = MINUS + '(' + a.text + ')'; }
        else if (op === 'absolute_value') { const a = part(0); html = '|' + a.html + '|'; text = '|' + a.text + '|'; }
        else if (op === 'multiply_constant') {
            const a = part(0), k = constantText(s.constant);
            html = (k === null ? '<span class="ww-cc-formula-slot">k</span>' : escapeHtml(k)) + ' × ' + a.html; text = (k === null ? 'k' : k) + ' × ' + a.text;
        } else if (op === 'addition' || op === 'subtraction') {
            const count = Math.max(2, session.occurrences.length);
            const joined = joinWith(Array.from({ length: count }, (_, i) => part(i)), op === 'addition' ? ' + ' : ' ' + MINUS + ' ');
            html = joined.html; text = joined.text;
        } else if (op === 'rms') {
            const a = part(0); html = 'RMS (' + a.html + '), ' + cycle; text = 'RMS (' + a.text + '), ' + cycle;
        } else if (op === 'rocof') {
            const a = part(0), method = WW_CC_ROCOF_METHODS[s.rocofMethod]?.short || s.rocofMethod;
            html = 'df/dt (' + a.html + '), ' + escapeHtml(method) + ', ' + escapeHtml(s.rocofWindowMs) + ' ms window'; text = 'df/dt (' + a.text + '), ' + method + ', ' + s.rocofWindowMs + ' ms window';
        } else if (WW_CC_OPERATIONS[op]?.arity === 'power' || WW_CC_OPERATIONS[op]?.arity === 'three_phase_power') {
            const pairs = WW_CC_OPERATIONS[op].arity === 'power' ? 1 : 3;
            const products = Array.from({ length: pairs }, (_, k) => { const v = part(2 * k), i = part(2 * k + 1); return { html: v.html + ' · ' + i.html + '*', text: v.text + ' · ' + i.text + '*' }; });
            const sum = joinWith(products, ' + ');
            const kind = /reactive/.test(op) ? 'Q' : /apparent/.test(op) ? 'S' : 'P';
            const wrap = kind === 'P' ? ['Re{ ', ' }'] : kind === 'Q' ? ['Im{ ', ' }'] : ['| ', ' |'];
            const head = kind === 'S' ? '|S|' : kind;
            html = head + ' = ' + wrap[0] + sum.html + wrap[1]; text = head + ' = ' + wrap[0] + sum.text + wrap[1];
            const note = 'fundamental phasors, ' + cycle;
            html += '<span class="ww-cc-formula-note">' + escapeHtml(note) + '</span>'; text += ', ' + note;
        } else { return null; }
        return { html: wwRichLabelHtml(html), text };
    };
    window.wwCcCreateResultPresenter = ({ getSession, input, frequencyHz, unit }) => {
        const root = document.getElementById('wwCcResult');
        const formula = document.getElementById('wwCcFormula');
        const unitRow = document.getElementById('wwCcResultUnitRow');
        const unitValue = document.getElementById('wwCcResultUnit');
        function render() {
            const session = getSession();
            const active = !!session && session.operationId !== 'line_to_line_voltage' && !!session.settings;
            root.hidden = !active;
            if (!active) { formula.replaceChildren(); return; }
            const built = window.wwCcResolveFormula(session, input, frequencyHz(session));
            if (!built) { root.hidden = true; return; }
            if (formula.dataset.html !== built.html) { formula.innerHTML = built.html; formula.dataset.html = built.html; }
            formula.setAttribute('aria-label', 'Formula: ' + built.text);
            const known = unit();
            unitRow.hidden = !known; unitValue.textContent = known || '';
        }
        return Object.freeze({ render, close() { root.hidden = true; formula.replaceChildren(); delete formula.dataset.html; } });
    };
})();

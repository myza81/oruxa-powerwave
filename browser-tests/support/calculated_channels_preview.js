// Shared helpers for the Slice 2E (Calculated Waveform Preview) specs: the real editor opened through the real Configure Operation button
// behind ?ccEditor=foundation, the explicit Preview action, and read-only probes of the Preview card (DOM + Plotly), its requests and counters.
const { expect } = require('@playwright/test');
const { evidencePath } = require('./evidence_paths');
const inputs = require('./calculated_channels_inputs');

const run = '#wwCcEditorPreviewRun', statusNode = '#wwCcEditorPreviewStatus', rootNode = '#wwCcEditorPreview';
const frame = inputs.frame;
// Every preview request the page makes (generic and Line-to-Line), with the body the backend actually received.
function trackPreviews(page) {
    const calls = [];
    page.on('request', r => {
        const path = new URL(r.url()).pathname;
        if (r.method() === 'POST' && /\/calculated-channels\/(line-to-line-voltage\/)?preview$/.test(path)) calls.push({ path, body: JSON.parse(r.postData() || '{}') });
    });
    return calls;
}
// Anything that would create, save or change a calculated channel, or a saved-channel waveform read.
function trackWrites(page) {
    const writes = [];
    page.on('request', r => {
        const path = new URL(r.url()).pathname;
        if (!/\/calculated-channels/.test(path) || /\/preview$|\/preflight$/.test(path)) return;
        if (r.method() !== 'GET') writes.push(r.method() + ' ' + path);
    });
    return writes;
}
const snapshot = page => page.evaluate(() => {
    const button = document.getElementById('wwCcEditorPreviewRun'), status = document.getElementById('wwCcEditorPreviewStatus');
    return { state: wwCcDraftWorkspace.preview.state, dataState: document.getElementById('wwCcEditorPreview').dataset.state, run: { disabled: button.disabled, text: button.textContent, title: button.title },
        status: status.hidden ? '' : status.textContent, current: wwCcDraftWorkspace.preview.current, stats: { ...wwCcDraftWorkspace.preview.stats }, panes: document.querySelectorAll('#wwCcEditorPreviewPanes .ww-cc-iw-pane').length };
});
// The drawn plot as the user sees it: caption, legend chips and Plotly traces.
const plot = page => page.evaluate(() => {
    const node = document.querySelector('#wwCcEditorPreviewPanes .ww-cc-iw-pane'); if (!node) return null;
    const chart = node.querySelector('.ww-cc-iw-chart'), unit = node.querySelector('.ww-cc-iw-unit');
    return { caption: unit.hidden ? '' : unit.textContent, chips: [...node.querySelectorAll('.ww-cc-iw-chip')].map(c => ({ text: c.querySelector('.ww-cc-iw-name').textContent, html: c.querySelector('.ww-cc-iw-name').innerHTML, title: c.title })),
        traces: (chart.data || []).map(t => ({ meta: t.meta, points: t.x.length, color: t.line.color, y: t.y, first: t.y[0], last: t.y[t.y.length - 1] })),
        width: chart.getBoundingClientRect().width, height: chart.getBoundingClientRect().height,
        fitted: !chart._fullLayout || (Math.abs(chart._fullLayout.height - chart.getBoundingClientRect().height) <= 1 && Math.abs(chart._fullLayout.width - chart.getBoundingClientRect().width) <= 1) };
});
// Settled = a result is ready and its plot has drawn and the paint counter has stopped moving.
async function drawn(page) {
    await expect.poll(async () => { const s = await snapshot(page), p = await plot(page); return s.state === 'ready' && !!p && p.traces.length > 0; }).toBe(true);
    let previous = -1;
    await expect.poll(async () => { const now = (await snapshot(page)).stats.paints; const same = now === previous; previous = now; return same; }, { intervals: [120, 120, 200, 300] }).toBe(true);
}
// The engineer's explicit action. Everything else (inputs, settings, acknowledgements) is done through the real controls.
async function preview(page) {
    await expect(page.locator(run)).toBeEnabled();
    await page.locator(run).click(); await frame(page);
    await drawn(page);
}
async function previewEnabled(page) { await frame(page); return !(await page.locator(run).isDisabled()); }
// Waits for the validation the engineer sees to settle (the samples-depth follow-up runs by itself), then reports whether Preview is offered.
async function whenValidated(page) {
    await expect.poll(async () => (await page.evaluate(() => wwCcDraftWorkspace.validation.snapshot.state)) !== 'validating').toBe(true);
    await frame(page);
}
async function capture(page, name, testInfo) {
    await frame(page); await page.mouse.move(1, 1); await page.locator('#wwCcEditorGrid').screenshot({ path: evidencePath(name + '.png', testInfo) });
}
// The saved-channel waveform at the same range and budget for the same configuration, created through the existing Create endpoint in the
// same workspace (the differential oracle), then removed again. Only used after the preview has been inspected.
async function createdValues(page, body, budget) {
    return page.evaluate(async ({ body, budget }) => {
        const base = apiBaseUrl() + '/api/v1/workspaces/' + currentWorkspaceId() + '/calculated-channels';
        const made = await fetch(base, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ name: 'oracle-' + Math.random().toString(36).slice(2, 8), ...body }) });
        if (!made.ok) throw new Error('create: ' + await made.text());
        const channel = await made.json();
        const wave = await (await fetch(base + '/' + channel.id + '/waveform?point_budget=' + budget)).json();
        await fetch(base + '/' + channel.id, { method: 'DELETE' });
        return { values: wave.values, unit: wave.unit, representation: wave.representation, count: wave.original_sample_count };
    }, { body, budget });
}
module.exports = { ...inputs, run, statusNode, rootNode, trackPreviews, trackWrites, snapshot, plot, drawn, preview, previewEnabled, whenValidated, capture, createdValues };

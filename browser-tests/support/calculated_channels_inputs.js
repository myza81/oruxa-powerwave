// Shared helpers for the Slice 2D (Input Waveforms) specs: the real recordings and editor opened through the real Configure Operation
// button behind ?ccEditor=foundation, and read-only probes of the Input Waveforms card (DOM + Plotly), its requests and its counters.
const { expect } = require('@playwright/test');
const { evidencePath } = require('./evidence_paths');
const common = require('./calculated_channels_power_assignment');
const three = require('./calculated_channels_three_phase_assignment');
const validation = require('./calculated_channels_validation');

const card = '#wwCcInputWaveforms';
const frame = common.frame;
// Every waveform request the page makes, with the parameters the shared retrieval contract carries.
function trackWaveforms(page) {
    const urls = [];
    page.on('request', r => {
        if (!r.url().includes('/waveform')) return;
        const u = new URL(r.url());
        urls.push({ method: r.method(), path: u.pathname, channel: u.searchParams.get('channel_name'), unitMode: u.searchParams.get('unit_mode'),
            representation: u.searchParams.get('value_representation'), start: u.searchParams.get('start_time'), end: u.searchParams.get('end_time'),
            budget: Number(u.searchParams.get('point_budget')) });
    });
    return urls;
}
// Panes as the user sees them: quantity/unit caption, legend chips (tags + names) and the Plotly traces actually drawn.
const panes = page => page.evaluate(() => [...document.querySelectorAll('#wwCcInputWaveformPanes .ww-cc-iw-pane')].map(node => {
    const chart = node.querySelector('.ww-cc-iw-chart');
    return { state: node.dataset.state, quantity: node.dataset.quantity, unit: node.dataset.unit, caption: node.querySelector('.ww-cc-iw-unit').hidden ? '' : node.querySelector('.ww-cc-iw-unit').textContent,
        status: node.querySelector('.ww-cc-iw-pane-status').hidden ? '' : node.querySelector('.ww-cc-iw-pane-status').textContent,
        chips: [...node.querySelectorAll('.ww-cc-iw-chip')].map(c => ({ key: c.dataset.key, state: c.dataset.state, tag: c.querySelector('.ww-cc-iw-tag')?.textContent || '',
            name: c.querySelector('.ww-cc-iw-name').textContent.replace(c.querySelector('.ww-cc-iw-tag')?.textContent || '\u0000', '').trim(), note: c.querySelector('.ww-cc-iw-note').textContent })),
        traces: (chart.data || []).map(t => ({ meta: t.meta, points: t.x.length, color: t.line.color, first: t.y[0], last: t.y[t.y.length - 1], max: Math.max(...t.y.filter(Number.isFinite)) })),
        width: chart.getBoundingClientRect().width, height: chart.getBoundingClientRect().height };
}));
// Every drawn plot must be exactly the size of its box (a pane added later changes its siblings' heights; a clipped axis is a defect).
const fitted = page => page.evaluate(() => [...document.querySelectorAll('.ww-cc-iw-pane')].every(n => { const c = n.querySelector('.ww-cc-iw-chart'), r = c.getBoundingClientRect();
    return !c._fullLayout || (Math.abs(c._fullLayout.height - r.height) <= 1 && Math.abs(c._fullLayout.width - r.width) <= 1); }));
const counters = page => page.evaluate(() => ({ ...wwCcDraftWorkspace.inputWaveforms.stats }));
// Settled = every pane has either drawn its data or reported why not, and the paint counter has stopped moving.
async function settled(page, expectedPanes) {
    await expect.poll(async () => { const p = await panes(page); return p.length === expectedPanes && p.every(x => ['available', 'unavailable'].includes(x.state)); }).toBe(true);
    let previous = -1;
    await expect.poll(async () => { const now = (await counters(page)).paints; const same = now === previous; previous = now; return same; }, { intervals: [120, 120, 200, 300] }).toBe(true);
}
const status = page => page.locator('#wwCcInputWaveformStatus');
async function pick(page, key) {
    await common.choose(page, key); await page.locator('#wwCcOperandAssign').click(); await frame(page);
}
async function capture(page, name, testInfo) {
    await frame(page); await page.mouse.move(1, 1); await page.locator('#wwCcEditorGrid').screenshot({ path: evidencePath(name + '.png', testInfo) });
}
module.exports = { ...common, three, validation, card, frame, trackWaveforms, panes, fitted, counters, settled, status, pick, capture };

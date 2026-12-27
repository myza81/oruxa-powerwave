// Slice 2D: large-recording behaviour and request economy of the Input Waveforms card (synthetic 5 kHz x 60 s = 300,001 samples/channel).
const fs = require('node:fs');
const { test, expect } = require('./support/test');
const { evidencePath } = require('./support/evidence_paths');
const { routeConfig } = require('./support/relay_import_helpers');
const { syntheticComtrade } = require('./support/synthetic_comtrade');
const h = require('./support/calculated_channels_inputs');
test.setTimeout(240000);

async function uploadLarge(page) {
    await routeConfig(page); await page.goto('/index.html?ccEditor=foundation');
    const { cfg, dat } = syntheticComtrade({ station: 'LARGE', startClock: '10:00:00.000000', rateHz: 5000, durationS: 60, channels: [
        { name: 'VA', unit: 'kV', phase: 'A', amplitude: 110, frequencyHz: 50 }, { name: 'VB', unit: 'kV', phase: 'B', amplitude: 110, frequencyHz: 50, phaseShiftRad: -2.094 },
        { name: 'IA', unit: 'kA', phase: 'A', amplitude: 2, frequencyHz: 50 }] });
    await page.locator('#wwRdUploadBtn').click();
    await page.locator('#uploadModalFile_0').setInputFiles({ name: 'large.cfg', mimeType: 'application/octet-stream', buffer: cfg });
    await page.locator('#uploadModalFile_1').setInputFiles({ name: 'large.dat', mimeType: 'application/octet-stream', buffer: dat });
    await page.locator('#uploadModalSubmitBtn').click(); await expect(page.locator('#uploadModalOverlay')).toBeHidden({ timeout: 120000 });
    const id = await page.evaluate(() => [...ww.sourceChannelsData.keys()][0]);
    await page.locator('#mainNavCalculatedChannelsBtn').click();
    return id;
}

test('large recording: reduced retrieval within the point budget, viewport zoom re-requests only the visible range, reset reuses arrays', async ({ page }, testInfo) => {
    const id = await uploadLarge(page), exchanges = [], marks = {};
    page.on('response', async r => {
        if (!r.url().includes('/waveform')) return;
        const u = new URL(r.url()), body = await r.json().catch(() => null);
        exchanges.push({ channel: u.searchParams.get('channel_name'), start: u.searchParams.get('start_time'), end: u.searchParams.get('end_time'), budget: Number(u.searchParams.get('point_budget')),
            returned: body?.returned_point_count, original: body?.original_sample_count, representation: body?.representation, bytes: (await r.body()).length });
    });
    const waveforms = h.trackWaveforms(page);
    await h.open(page, 'addition');
    for (const name of ['VA', 'VB', 'VA']) await h.pick(page, h.raw(id, name));
    const started = Date.now(); await h.settled(page, 1); marks.firstPaintMs = Date.now() - started;
    let [pane] = await h.panes(page);
    expect(pane.traces).toHaveLength(2);
    expect(exchanges).toHaveLength(2); expect(waveforms).toHaveLength(2); // repeated operand: one request per distinct signal
    for (const e of exchanges) { expect(e.original).toBe(300001); expect(e.returned).toBeLessThanOrEqual(e.budget + 4); // the envelope adds its end points to the budget
        expect(e.representation).toBe('min_max_envelope'); }
    expect(pane.traces.every(t => t.points <= 20000)).toBe(true);
    // The reduction is disclosed (display only, peak-preserving) in the legend entry, not hidden.
    expect(await page.locator('.ww-cc-iw-chip').first().getAttribute('title')).toMatch(/Display reduced to \d+ of 300001 samples \(peak-preserving\)/);
    // Peaks survive the reduction (the source amplitude is 110 kV).
    expect(Math.max(...(await h.panes(page))[0].traces.map(t => t.max))).toBeGreaterThan(105);
    marks.fullExtent = exchanges.map(e => ({ ...e }));
    // Zoom: the shared relayout path (what a drag-zoom reports) -> viewport retrieval for that range only, both operands, one request each.
    const before = (await h.counters(page)).requests, zoomStart = Date.now();
    await page.evaluate(() => Plotly.relayout(document.querySelector('#wwCcInputWaveformPanes .ww-cc-iw-chart'), { 'xaxis.range[0]': 10, 'xaxis.range[1]': 10.2 }));
    await expect.poll(async () => (await h.counters(page)).requests).toBe(before + 2);
    await h.settled(page, 1); marks.zoomMs = Date.now() - zoomStart;
    const zoomed = exchanges.slice(2);
    expect(zoomed).toHaveLength(2);
    for (const e of zoomed) { expect(Number(e.start)).toBeCloseTo(10, 6); expect(Number(e.end)).toBeCloseTo(10.2, 6); expect(e.representation).toBe('full_resolution'); expect(e.returned).toBe(1001); }
    [pane] = await h.panes(page); expect(pane.traces.every(t => t.points === 1001)).toBe(true);
    marks.zoomed = zoomed.map(e => ({ ...e }));
    // Reset (double-click): the remembered full-extent arrays are redrawn; nothing is requested.
    await page.locator('#wwCcInputWaveformPanes .ww-cc-iw-plot').first().dblclick();
    await expect.poll(async () => (await h.panes(page))[0].traces[0].points).toBeGreaterThan(1001); await h.settled(page, 1);
    [pane] = await h.panes(page); expect(pane.traces.every(t => t.points > 1001)).toBe(true);
    expect((await h.counters(page)).requests).toBe(before + 2);
    // Layout-only interactions on the large recording: no data requests.
    await page.setViewportSize({ width: 1500, height: 820 }); await h.frame(page); await page.evaluate(t => PowerwaveTheme.setTheme(t), 'dark'); await h.frame(page); await page.waitForTimeout(400);
    expect((await h.counters(page)).requests).toBe(before + 2);
    marks.measures = await page.evaluate(() => performance.getEntriesByType('measure').filter(m => m.name.startsWith('ww-cc-inputs:')).map(m => [m.name, Math.round(m.duration * 10) / 10]));
    marks.counters = await h.counters(page);
    fs.writeFileSync(evidencePath('inputs-large-recording-measurements.json', testInfo), JSON.stringify(marks, null, 2));
});

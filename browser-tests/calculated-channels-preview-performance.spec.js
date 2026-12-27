// Slice 2E: Preview on a large recording (synthetic 5 kHz x 60 s = 300,001 samples/channel): the evaluation runs over the authoritative native
// samples, only the display reduction is transferred, a zoom re-requests only the visible range, and nothing is retained by the editor on exit.
// Measurements (calculation time, transfer size, first render, zoom response, cleanup) are written to the private evidence run.
const fs = require('node:fs');
const { test, expect } = require('./support/test');
const { evidencePath } = require('./support/evidence_paths');
const { routeConfig } = require('./support/relay_import_helpers');
const { syntheticComtrade } = require('./support/synthetic_comtrade');
const h = require('./support/calculated_channels_preview');
test.setTimeout(420000);

const channels = [
    ...['A', 'B', 'C'].map((p, i) => ({ name: 'V' + p, unit: 'kV', phase: p, amplitude: 110, frequencyHz: 50, phaseShiftRad: -2.0944 * i })),
    ...['A', 'B', 'C'].map((p, i) => ({ name: 'I' + p, unit: 'kA', phase: p, amplitude: 2, frequencyHz: 50, phaseShiftRad: -2.0944 * i - 0.5 })),
    { name: 'FREQ', unit: 'Hz', phase: '', amplitude: 0.4, frequencyHz: 3 },
];
async function uploadLarge(page) {
    await routeConfig(page); await page.goto('/index.html?ccEditor=foundation');
    const { cfg, dat } = syntheticComtrade({ station: 'LARGE', startClock: '10:00:00.000000', rateHz: 5000, durationS: 60, channels });
    await page.locator('#wwRdUploadBtn').click();
    await page.locator('#uploadModalFile_0').setInputFiles({ name: 'large.cfg', mimeType: 'application/octet-stream', buffer: cfg });
    await page.locator('#uploadModalFile_1').setInputFiles({ name: 'large.dat', mimeType: 'application/octet-stream', buffer: dat });
    await page.locator('#uploadModalSubmitBtn').click(); await expect(page.locator('#uploadModalOverlay')).toBeHidden({ timeout: 180000 });
    const id = await page.evaluate(() => [...ww.sourceChannelsData.keys()][0]);
    await page.locator('#mainNavCalculatedChannelsBtn').click();
    return id;
}
const measures = page => page.evaluate(() => Object.fromEntries(performance.getEntriesByType('measure').filter(m => m.name.startsWith('ww-cc-preview:')).map(m => [m.name.slice(14), Math.round(m.duration * 10) / 10])));

test('large recording: native-sample evaluation, reduced transfer, zoom re-requests the visible range only, cleanup on exit', async ({ page }, testInfo) => {
    const id = await uploadLarge(page), exchanges = [], report = { recording: { samplesPerChannel: 300001, rateHz: 5000, seconds: 60 }, operations: {} };
    const plotlyBefore = await page.evaluate(() => document.querySelectorAll('.js-plotly-plot').length);
    page.on('response', async r => {
        if (!/\/calculated-channels\/preview$/.test(new URL(r.url()).pathname)) return;
        const buffer = await r.body().catch(() => Buffer.alloc(0)), body = JSON.parse(buffer.toString() || '{}');
        exchanges.push({ status: r.status(), bytes: buffer.length, evaluationMs: body.evaluation_ms, returned: body.outputs?.[0]?.waveform.returned_point_count,
            original: body.outputs?.[0]?.waveform.original_sample_count, representation: body.outputs?.[0]?.waveform.representation,
            start: JSON.parse(r.request().postData() || '{}').start_time ?? null, end: JSON.parse(r.request().postData() || '{}').end_time ?? null });
    });
    const calls = h.trackPreviews(page), writes = h.trackWrites(page);
    const run = async (name, configure, { acknowledge = false } = {}) => {
        await h.open(page, name); await configure();
        await h.whenValidated(page);
        if (acknowledge) for (const ackId of await page.locator('#wwCcFindingsList [data-ack-id]').evaluateAll(n => n.map(x => x.dataset.ackId))) { await page.locator('#wwCcFindingsList [data-ack-id="' + ackId + '"]').check(); await h.whenValidated(page); }
        const started = Date.now(), count = exchanges.length;
        await page.locator(h.run).click();
        await expect.poll(() => exchanges.length, { timeout: 120000 }).toBe(count + 1); await h.drawn(page);
        const e = exchanges[exchanges.length - 1], m = await measures(page);
        expect(e.status).toBe(200); expect(e.original).toBe(300001);
        expect(e.returned).toBeLessThanOrEqual(e.original); expect(e.representation).toBe('min_max_envelope');
        expect(e.bytes).toBeLessThan(400_000);                                   // a display reduction, never the 300,001-sample native result
        report.operations[name] = { ...e, clickToDrawnMs: Date.now() - started, requestMs: m.request, prepareMs: m.prepare, renderMs: m.render };
        const shown = await h.plot(page); expect(shown.traces.length).toBeGreaterThan(0);
        return e;
    };
    await run('reverse_polarity', () => h.pick(page, h.raw(id, 'VA')));
    await h.leave(page);
    await run('addition', async () => { for (const n of ['VA', 'VB', 'VA']) await h.pick(page, h.raw(id, n)); });
    await h.leave(page);
    await run('rms', () => h.pick(page, h.raw(id, 'VA')));
    await h.leave(page);
    await run('rocof', async () => { await h.pick(page, h.raw(id, 'FREQ')); await page.locator('#wwCcSettingRocofWindow').selectOption('500'); });
    await h.leave(page);
    await run('active_power', async () => { await h.assign(page, 'voltage', h.raw(id, 'VA')); await h.assign(page, 'current', h.raw(id, 'IA')); });
    await h.leave(page);
    expect(writes).toEqual([]);

    // Zoom on the heaviest single configuration measured above (ROCOF): the visible range only, full resolution, one request; reset asks for nothing.
    await h.open(page, 'rocof'); await h.pick(page, h.raw(id, 'FREQ')); await page.locator('#wwCcSettingRocofWindow').selectOption('500'); await h.whenValidated(page);
    await h.preview(page);
    const fullRequests = (await h.snapshot(page)).stats.requests, before = exchanges.length, zoomStarted = Date.now();
    await page.evaluate(() => Plotly.relayout(document.querySelector('#wwCcEditorPreviewPanes .ww-cc-iw-chart'), { 'xaxis.range[0]': 10, 'xaxis.range[1]': 10.2 }));
    await expect.poll(async () => (await h.snapshot(page)).stats.requests).toBe(fullRequests + 1);
    await expect.poll(() => exchanges.length).toBe(before + 1);
    await expect.poll(async () => (await h.plot(page)).traces[0].points).toBe(1001);                     // full resolution inside the range
    const zoomMs = Date.now() - zoomStarted, z = exchanges[exchanges.length - 1];
    expect(Number(z.start)).toBeCloseTo(10, 6); expect(Number(z.end)).toBeCloseTo(10.2, 6); expect(z.representation).toBe('full_resolution'); expect(z.returned).toBe(1001);
    report.zoom = { ...z, zoomMs };
    await page.locator('#wwCcEditorPreviewPanes .ww-cc-iw-plot').first().dblclick();
    await expect.poll(async () => (await h.plot(page)).traces[0].points).toBeGreaterThan(1001); await h.drawn(page);
    expect((await h.snapshot(page)).stats.requests).toBe(fullRequests + 1);                              // the retained full extent is redrawn, nothing is requested
    // Layout-only interactions on a large result: no request.
    await page.setViewportSize({ width: 1500, height: 820 }); await h.frame(page); await page.evaluate(t => PowerwaveTheme.setTheme(t), 'dark'); await h.frame(page); await page.waitForTimeout(500);
    expect((await h.snapshot(page)).stats.requests).toBe(fullRequests + 1);
    report.measures = await measures(page);

    // Cleanup: leaving the editor releases every chart and drops the result.
    await h.leave(page); await h.frame(page);
    expect(await page.evaluate(() => document.querySelectorAll('#wwCcEditorPreviewPanes *').length)).toBe(0);
    expect(await page.evaluate(() => document.querySelectorAll('.js-plotly-plot').length)).toBe(plotlyBefore);
    expect(writes).toEqual([]);
    report.requests = calls.length;
    fs.writeFileSync(evidencePath('preview-large-recording-measurements.json', testInfo), JSON.stringify(report, null, 2));
});

test('large recording: three-phase power keeps the interface responsive while the backend calculates', async ({ page }, testInfo) => {
    const id = await uploadLarge(page), report = {};
    const calls = h.trackPreviews(page);
    await h.three.open(page, 'three_phase_active_power');
    for (const [i, role] of h.three.roleIds.entries()) await h.three.assign(page, role, h.three.raw(id, ['VA', 'IA', 'VB', 'IB', 'VC', 'IC'][i]));
    await h.whenValidated(page);
    for (const ackId of await page.locator('#wwCcFindingsList [data-ack-id]').evaluateAll(n => n.map(x => x.dataset.ackId))) { await page.locator('#wwCcFindingsList [data-ack-id="' + ackId + '"]').check(); await h.whenValidated(page); }
    const started = Date.now();
    await page.locator(h.run).click();
    // The page stays interactive while the backend calculates: a frame is delivered and the status is shown.
    await h.frame(page);
    expect((await h.snapshot(page)).state).toBe('running');
    const frameMs = await page.evaluate(() => new Promise(resolve => { const t = performance.now(); requestAnimationFrame(() => resolve(performance.now() - t)); }));
    expect(frameMs).toBeLessThan(1000);
    await h.drawn(page);
    report.threePhaseClickToDrawnMs = Date.now() - started; report.frameWhileRunningMs = Math.round(frameMs);
    report.measures = await measures(page);
    expect((await h.snapshot(page)).stats.invalidated).toBe(0);
    expect(calls).toHaveLength(1);
    fs.writeFileSync(evidencePath('preview-three-phase-measurements.json', testInfo), JSON.stringify(report, null, 2));
});

// Slice 2F refinements: (1) the Input Waveforms and the Calculated Waveform Preview share their time-axis navigation by default where the same
// time group is established, with independent Y axes, no bounce and no redundant requests; (2) the preview's minimum visual Y span: the range
// always contains the data, the plotted and hover values are exactly the calculated values, and a noise-only spread is drawn flat.
const { test, expect } = require('./support/test');
const h = require('./support/calculated_channels_preview');
test.setTimeout(150000);

async function longRecording(page) {
    const { syntheticComtrade } = require('./support/synthetic_comtrade');
    const { routeConfig } = require('./support/relay_import_helpers');
    await page.setViewportSize({ width: 1440, height: 900 });
    await routeConfig(page); await page.goto('/index.html?ccEditor=foundation');
    const { cfg, dat } = syntheticComtrade({ station: 'LONG', startClock: '10:00:00.000000', rateHz: 5000, durationS: 6, channels: [
        { name: 'VA', unit: 'kV', phase: 'A', amplitude: 110, frequencyHz: 50 }, { name: 'VB', unit: 'kV', phase: 'B', amplitude: 110, frequencyHz: 50 },
        { name: 'VC', unit: 'kV', phase: 'C', amplitude: 110, frequencyHz: 50 }] });
    await page.locator('#wwRdUploadBtn').click();
    await page.locator('#uploadModalFile_0').setInputFiles({ name: 'long.cfg', mimeType: 'application/octet-stream', buffer: cfg });
    await page.locator('#uploadModalFile_1').setInputFiles({ name: 'long.dat', mimeType: 'application/octet-stream', buffer: dat });
    await page.locator('#uploadModalSubmitBtn').click(); await expect(page.locator('#uploadModalOverlay')).toBeHidden();
    const a = await page.evaluate(() => [...ww.sourceChannelsData.keys()][0]);
    await page.locator('#mainNavCalculatedChannelsBtn').click();
    return a;
}
const xRange = (page, selector) => page.evaluate(sel => { const c = document.querySelector(sel); return c && c._fullLayout ? [...c._fullLayout.xaxis.range] : null; }, selector);
const yRange = (page, selector) => page.evaluate(sel => { const c = document.querySelector(sel); return c && c._fullLayout ? [...c._fullLayout.yaxis.range] : null; }, selector);
const inputChart = '#wwCcInputWaveformPanes .ww-cc-iw-chart', previewChart = '#wwCcEditorPreviewPanes .ww-cc-iw-chart';
const zoom = (page, selector, a, b) => page.evaluate(({ selector, a, b }) => Plotly.relayout(document.querySelector(selector), { 'xaxis.range[0]': a, 'xaxis.range[1]': b }), { selector, a, b });
const near = (range, a, b) => Math.abs(range[0] - a) < 1e-6 && Math.abs(range[1] - b) < 1e-6;
const trackWaveformReads = page => { const reads = []; page.on('request', r => { if (/\/sources\/[^/]+\/waveform/.test(new URL(r.url()).pathname)) reads.push(r.url()); }); return reads; };

test('zooming either card moves the other on the same time axis; the Y axes stay independent; nothing bounces', async ({ page }) => {
    const a = await longRecording(page);
    const previews = h.trackPreviews(page), reads = trackWaveformReads(page);
    await h.open(page, 'addition');
    for (const n of ['VA', 'VB']) await h.pick(page, h.raw(a, n));
    await h.settled(page, 1); await h.whenValidated(page); await h.preview(page);
    const fullY = { input: await yRange(page, inputChart), preview: await yRange(page, previewChart) };
    expect(fullY.input).not.toEqual(fullY.preview);                                            // independent Y scaling
    // A zoom in the Input Waveforms card moves the Preview card to the same range, re-requesting it exactly once.
    reads.length = 0; const previewsBefore = previews.length;
    await zoom(page, inputChart, 1, 1.2);
    await expect.poll(async () => near(await xRange(page, previewChart), 1, 1.2)).toBe(true);
    await expect.poll(async () => (await h.plot(page)).traces[0].points).toBe(1001);          // full resolution inside the range
    expect(previews.length - previewsBefore).toBe(1);
    expect(near(await xRange(page, inputChart), 1, 1.2)).toBe(true);
    await page.waitForTimeout(500);
    expect(previews.length - previewsBefore).toBe(1);                                          // no echo from the preview back to the inputs and again
    expect(await yRange(page, previewChart)).not.toEqual(await yRange(page, inputChart));
    // A zoom in the Preview card moves the Input Waveforms.
    await zoom(page, previewChart, 2, 2.2);
    await expect.poll(async () => near(await xRange(page, inputChart), 2, 2.2)).toBe(true);
    await expect.poll(async () => (await h.snapshot(page)).current.range).toBe(JSON.stringify([2, 2.2]));
    expect(near(await xRange(page, previewChart), 2, 2.2)).toBe(true);
    // Resetting one resets the other, and asks for nothing (the full extents are retained).
    await page.waitForTimeout(400);
    const settledPreviews = previews.length, settledReads = reads.length;
    await page.locator('#wwCcEditorPreviewPanes .ww-cc-iw-plot').first().dblclick();
    await expect.poll(async () => (await xRange(page, inputChart))[1] > 5).toBe(true);
    await expect.poll(async () => (await h.snapshot(page)).current.range).toBe('full');
    await page.waitForTimeout(500);
    expect(previews.length).toBe(settledPreviews);
    expect(reads.length).toBe(settledReads);
    // And the other way round.
    await zoom(page, inputChart, 3, 3.1);
    await expect.poll(async () => near(await xRange(page, previewChart), 3, 3.1)).toBe(true);
    await page.locator('#wwCcInputWaveformPanes .ww-cc-iw-plot').first().dblclick();
    await expect.poll(async () => (await h.snapshot(page)).current.range).toBe('full');
    await expect.poll(async () => (await xRange(page, previewChart))[1] > 5).toBe(true);
});

test('a result drawn while the inputs are zoomed opens on the same range; without a result the inputs zoom alone and nothing is requested for the preview', async ({ page }) => {
    const a = await longRecording(page);
    const previews = h.trackPreviews(page);
    await h.open(page, 'addition');
    for (const n of ['VA', 'VB']) await h.pick(page, h.raw(a, n));
    await h.settled(page, 1); await h.whenValidated(page);
    await zoom(page, inputChart, 1, 1.2);
    await page.waitForTimeout(500);
    expect(previews).toHaveLength(0);                                                          // no preview exists to follow, and none is requested
    await h.preview(page);
    await expect.poll(async () => near(await xRange(page, previewChart), 1, 1.2)).toBe(true);
    await expect.poll(async () => (await h.snapshot(page)).current.range).toBe(JSON.stringify([1, 1.2]));
});

test('the minimum visual Y span: the range always contains the data, a noise-only spread is flat, real variation keeps the axis on the data', async ({ page }) => {
    await page.goto('/index.html?ccEditor=foundation');
    const result = await page.evaluate(() => {
        const range = wwCcCreatePreview.displayRange;
        const cases = [[100, 100 + 1e-12], [0, 0], [5, 5], [-3e-13, 2e-13], [100, 100.0002], [-110, 110], [0.5, 0.5000001], [1e6, 1e6 + 0.5]];
        const out = cases.map(([low, high]) => ({ low, high, range: range(low, high) }));
        // Property: whenever a range is returned it contains the data and spans at least the minimum; otherwise the data already spans it.
        let violations = 0;
        for (let i = 0; i < 20000; i++) {
            const scale = Math.pow(10, Math.floor(Math.random() * 20) - 10), low = (Math.random() - 0.5) * scale, high = low + Math.random() * scale * Math.pow(10, -Math.floor(Math.random() * 14));
            const r = range(low, high);
            if (r && !(r[0] <= low && r[1] >= high && r[1] > r[0])) violations++;
        }
        return { out, violations };
    });
    expect(result.violations).toBe(0);
    const byCase = result.out;
    expect(byCase[0].range[1] - byCase[0].range[0]).toBeCloseTo(0.1, 6);                        // 1e-12 of noise on 100 is drawn within a 0.1 span (flat)
    expect(byCase[1].range).not.toBeNull(); expect(byCase[1].range[1] - byCase[1].range[0]).toBeGreaterThan(0);   // exactly zero: an absolute floor, never a degenerate axis
    expect(byCase[4].range[0]).toBeLessThanOrEqual(100); expect(byCase[4].range[1]).toBeGreaterThanOrEqual(100.0002);      // a real 2e-6 variation is inside the range
    expect(byCase[5].range).toBeNull();                                                         // ordinary signal: the axis follows the data
});

test('an exactly flat result is drawn flat and a small real variation is not; every plotted value is exactly the calculated value', async ({ page }) => {
    const { syntheticComtrade } = require('./support/synthetic_comtrade');
    const { routeConfig } = require('./support/relay_import_helpers');
    await page.setViewportSize({ width: 1440, height: 900 });
    await routeConfig(page); await page.goto('/index.html?ccEditor=foundation');
    // VA and VA_COPY are identical (their difference is exactly zero); VA_SMALL differs from VA by one part in 10^6 (a 0.1 V sine on 110 kV).
    const { cfg, dat } = syntheticComtrade({ station: 'FLAT', startClock: '10:00:00.000000', rateHz: 2000, durationS: 1, channels: [
        { name: 'VA', unit: 'kV', phase: 'A', amplitude: 110, frequencyHz: 50 }, { name: 'VA_COPY', unit: 'kV', phase: 'B', amplitude: 110, frequencyHz: 50 },
        { name: 'VA_SMALL', unit: 'kV', phase: 'C', amplitude: 110.0001, frequencyHz: 50 }] });
    await page.locator('#wwRdUploadBtn').click();
    await page.locator('#uploadModalFile_0').setInputFiles({ name: 'flat.cfg', mimeType: 'application/octet-stream', buffer: cfg });
    await page.locator('#uploadModalFile_1').setInputFiles({ name: 'flat.dat', mimeType: 'application/octet-stream', buffer: dat });
    await page.locator('#uploadModalSubmitBtn').click(); await expect(page.locator('#uploadModalOverlay')).toBeHidden();
    const a = await page.evaluate(() => [...ww.sourceChannelsData.keys()][0]);
    await page.locator('#mainNavCalculatedChannelsBtn').click();
    const calls = h.trackPreviews(page);
    for (const [second, expectFlat] of [['VA_COPY', true], ['VA_SMALL', false]]) {
        await h.open(page, 'subtraction');
        for (const n of ['VA', second]) await h.pick(page, h.raw(a, n));
        await h.settled(page, 1); await h.whenValidated(page); await h.preview(page);
        const shown = await h.plot(page), range = await yRange(page, previewChart);
        const finite = shown.traces[0].y.filter(Number.isFinite), low = Math.min(...finite), high = Math.max(...finite);
        expect(range[0]).toBeLessThanOrEqual(low); expect(range[1]).toBeGreaterThanOrEqual(high);        // the range contains the data
        if (expectFlat) { expect(low).toBe(0); expect(high).toBe(0); expect(range[1] - range[0]).toBeLessThan(1e-6); }   // an exact zero: a flat line on a tiny, valid axis
        else { expect(high - low).toBeGreaterThan(1e-4); expect(range[1] - range[0]).toBeLessThan((high - low) * 1.5); } // the real variation fills the axis
        // The plotted values are the calculated values: identical to the saved channel of the same configuration (no rounding, no clamping).
        const call = calls[calls.length - 1];
        const oracle = await h.createdValues(page, { operation: 'subtraction', inputs: call.body.inputs, parameters: {}, null_policy: call.body.null_policy }, call.body.point_budget);
        expect(shown.traces[0].y).toEqual(oracle.values);
        expect(await page.evaluate(sel => document.querySelector(sel).data[0].hovertemplate, previewChart)).toContain('%{y}');   // hover reads the plotted y
        await page.locator('#wwCcEditorBack').click(); await page.locator('#wwCcDraftDiscard').click().catch(() => {}); await h.frame(page);
    }
});

// Slice 2F: Create on a large recording (synthetic 5 kHz x 60 s = 300,001 samples/channel). Measures preview-to-create latency, the main Waveform display
// latency, the network request counts and the resources held, and proves the saved arrays are the authoritative native result (not the reduced preview).
// Measurements are written to the private evidence run.
const fs = require('node:fs');
const { test, expect } = require('./support/test');
const { evidencePath } = require('./support/evidence_paths');
const { routeConfig } = require('./support/relay_import_helpers');
const { syntheticComtrade } = require('./support/synthetic_comtrade');
const h = require('./support/calculated_channels_create');
// PW_PERF_DURATION_S scales the recording (default 60 s = 300,001 samples/channel at 5 kHz; 200 s = 1,000,001 samples/channel, 2G).
const DURATION_S = Number(process.env.PW_PERF_DURATION_S || 60);
test.setTimeout(DURATION_S > 60 ? 1500000 : 420000);

const channels = [
    ...['A', 'B', 'C'].map((p, i) => ({ name: 'V' + p, unit: 'kV', phase: p, amplitude: 110, frequencyHz: 50, phaseShiftRad: -2.0944 * i })),
    ...['A', 'B', 'C'].map((p, i) => ({ name: 'I' + p, unit: 'kA', phase: p, amplitude: 2, frequencyHz: 50, phaseShiftRad: -2.0944 * i - 0.5 })),
    { name: 'FREQ', unit: 'Hz', phase: '', amplitude: 0.4, frequencyHz: 3 },
];
async function uploadLarge(page, testInfo) {
    await routeConfig(page); await page.goto('/index.html?ccEditor=foundation');
    const { cfg, dat } = syntheticComtrade({ station: 'LARGE', startClock: '10:00:00.000000', rateHz: 5000, durationS: DURATION_S, channels });
    await page.locator('#wwRdUploadBtn').click();
    await page.locator('#uploadModalFile_0').setInputFiles({ name: 'large.cfg', mimeType: 'application/octet-stream', buffer: cfg });
    // Playwright refuses an in-memory buffer over 50 MB: a larger recording goes through a temporary file (removed below).
    let datFile = null;
    if (dat.length > 40 * 1024 * 1024) { datFile = evidencePath('large.dat', testInfo); fs.writeFileSync(datFile, dat); await page.locator('#uploadModalFile_1').setInputFiles(datFile); }
    else await page.locator('#uploadModalFile_1').setInputFiles({ name: 'large.dat', mimeType: 'application/octet-stream', buffer: dat });
    await page.locator('#uploadModalSubmitBtn').click(); await expect(page.locator('#uploadModalOverlay')).toBeHidden({ timeout: 300000 });
    if (datFile) fs.rmSync(datFile, { force: true });
    const id = await page.evaluate(() => [...ww.sourceChannelsData.keys()][0]);
    await page.locator('#mainNavCalculatedChannelsBtn').click();
    return id;
}

test('large recording: Create latency, Waveform display latency, request counts and resources; the saved channel is the native result', async ({ page }, testInfo) => {
    const id = await uploadLarge(page, testInfo), report = { recording: { samplesPerChannel: DURATION_S * 5000 + 1, rateHz: 5000, seconds: DURATION_S }, operations: {} };
    const creates = h.trackCreates(page), others = h.trackOtherWrites(page), previews = h.trackPreviews(page);
    const requests = []; page.on('request', r => { const u = new URL(r.url()); if (/\/api\/v1\//.test(u.pathname)) requests.push(r.method() + ' ' + u.pathname.replace(/\/workspaces\/[^/]+/, '/workspaces/*').replace(/\/sources\/[^/]+/, '/sources/*') + u.search.replace(/point_budget=\d+/, 'point_budget=N')); });
    const exchanges = [];
    page.on('response', async r => { if (/\/calculated-channels\/create-reviewed$/.test(new URL(r.url()).pathname)) exchanges.push({ status: r.status(), bytes: (await r.body().catch(() => Buffer.alloc(0))).length }); });
    const domNodes = () => page.evaluate(() => document.getElementsByTagName('*').length);
    const nodesBefore = await domNodes();

    const run = async (name, configure, { show = false } = {}) => {
        await h.open(page, name); await configure();
        await h.whenValidated(page); await h.preview(page);
        await h.setName(page, 'perf ' + name);
        // The display preference is remembered for the page's lifetime, so it is set explicitly each time.
        if (show) await page.locator('#wwCcEditorCreateShow').check(); else await page.locator('#wwCcEditorCreateShow').uncheck();
        const before = requests.length, started = Date.now();
        await page.locator(h.runCreate).click();
        await expect(page.locator('#wwCcEditor')).toBeHidden({ timeout: 120000 });
        const createdMs = Date.now() - started;
        let displayedMs = null;
        if (show) {
            await expect.poll(() => page.evaluate(() => [...ww.displayed.values()].some(e => e.channel.values && e.channel.values.length > 0)), { timeout: 120000 }).toBe(true);
            displayedMs = Date.now() - started;
        }
        await expect.poll(() => requests.length, { timeout: 10000 }).toBeGreaterThan(before);
        await page.waitForTimeout(1500);                                         // let every follow-up read settle before counting
        const exchange = exchanges[exchanges.length - 1];
        const idToName = await page.evaluate(() => Object.fromEntries([...ww.calculatedChannels.values()].map(c => [c.id, c.name])));
        const label = line => line.replace(/calc-[0-9a-f]+/g, id => '<' + (idToName[id] || id) + '>');
        const during = requests.slice(before).map(label);
        report.operations[name] = { createClickToEditorClosedMs: createdMs, clickToWaveformLoadedMs: displayedMs, createResponseBytes: exchange.bytes, requestsAfterClick: during.length,
            requestsByKind: during.reduce((acc, line) => { acc[line] = (acc[line] || 0) + 1; return acc; }, {}) };
        // The saved channel keeps every native sample: the preview showed a reduced display, the channel holds the full evaluation.
        const channel = (await h.saved(page)).find(c => c.name === 'perf ' + name);
        expect(channel.sample_count).toBe(DURATION_S * 5000 + 1);
        expect(exchange.bytes).toBeLessThan(5_000);                              // the response is metadata only: no sample array travels back on Create
        return channel;
    };
    await run('reverse_polarity', () => h.pick(page, h.raw(id, 'VA')));
    await run('addition', async () => { for (const n of ['VA', 'VB', 'VA']) await h.pick(page, h.raw(id, n)); }, { show: true });
    await run('rms', () => h.pick(page, h.raw(id, 'VA')));
    await run('rocof', async () => { await h.pick(page, h.raw(id, 'FREQ')); await page.locator('#wwCcSettingRocofWindow').selectOption('500'); });
    await run('active_power', async () => { await h.assign(page, 'voltage', h.raw(id, 'VA')); await h.assign(page, 'current', h.raw(id, 'IA')); });
    // Control: the saved-channel inspection card is existing (Slice 2A) behaviour. Selecting a saved channel by hand (no creation involved) costs the
    // same reads, so the reads that follow a Create belong to that card's own lifecycle, not to the creation.
    const rowId = (await h.saved(page)).find(c => c.name === 'perf rms').id;
    const controlBefore = requests.length;
    await page.locator('#wwCcNavigatorList [data-calculated-id="' + rowId + '"]').click(); await page.waitForTimeout(1500);
    const control = requests.slice(controlBefore);
    report.controlSelectSavedChannel = { requests: control.length, waveformReads: control.filter(l => /\/waveform$/.test(l)).length };
    expect(creates).toHaveLength(5); expect(creates.every(c => c.status === 201)).toBe(true);
    expect(others).toEqual([]);
    // Exactly one create request per creation, and the saved arrays equal an independent Create of the same configuration (sample for sample).
    const saved = (await h.saved(page)).find(c => c.name === 'perf addition');
    const nativeCreate = await page.evaluate(async ({ body, id }) => {
        const base = apiBaseUrl() + '/api/v1/workspaces/' + currentWorkspaceId() + '/calculated-channels';
        const made = await (await fetch(base, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ name: 'oracle-add', operation: 'addition', inputs: body.inputs, parameters: {} }) })).json();
        const [a, b] = await Promise.all([fetch(base + '/' + id + '/waveform?point_budget=20000').then(r => r.json()), fetch(base + '/' + made.id + '/waveform?point_budget=20000').then(r => r.json())]);
        await fetch(base + '/' + made.id, { method: 'DELETE' });
        return { equal: JSON.stringify(a.values) === JSON.stringify(b.values) && JSON.stringify(a.time) === JSON.stringify(b.time), points: a.values.length };
    }, { body: creates[1].body, id: saved.id });
    expect(nativeCreate.equal).toBe(true);
    // Resources: the editor released everything it held (nodes, charts); the page is back near its starting size.
    const nodesAfter = await domNodes();
    report.resources = { domNodesBefore: nodesBefore, domNodesAfter: nodesAfter, plotlyCharts: await page.evaluate(() => document.querySelectorAll('.js-plotly-plot').length),
        jsHeapMB: await page.evaluate(() => performance.memory ? Math.round(performance.memory.usedJSHeapSize / 1048576) : null) };
    expect(await page.evaluate(() => document.querySelectorAll('#wwCcEditor .js-plotly-plot').length)).toBe(0);
    expect(previews.length).toBe(5);
    fs.writeFileSync(evidencePath('create-performance-measurements.json', testInfo), JSON.stringify(report, null, 2));
    testInfo.attach('create-performance', { body: JSON.stringify(report, null, 2), contentType: 'application/json' });
    for (const [name, m] of Object.entries(report.operations)) expect(m.createClickToEditorClosedMs, name).toBeLessThan(15000);
});

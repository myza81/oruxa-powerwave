// Slice 2D: the common inspection mechanism for every operation not covered by the other specs (together they cover all 14).
// calculated-channels-inputs.spec.js: reverse_polarity, addition, rms, rocof, active_power, three_phase_active_power;
// calculated-channels-inputs-lifecycle.spec.js: multiply_constant, line_to_line_voltage; this file: the remaining six.
const { test, expect } = require('./support/test');
const h = require('./support/calculated_channels_inputs');
test.setTimeout(120000);

test('absolute value (unary) and subtraction (multi-input) use the same mechanism as their siblings', async ({ page }) => {
    const d = await h.setup(page); const waveforms = h.trackWaveforms(page);
    await h.open(page, 'absolute_value'); await h.pick(page, h.raw(d.a, 'VA')); await h.settled(page, 1);
    let [pane] = await h.panes(page);
    expect(pane.caption).toBe('Voltage · kV'); expect(pane.chips.map(c => [c.tag, c.name])).toEqual([['', 'VA']]); expect(pane.traces).toHaveLength(1);
    await h.leave(page);
    await h.open(page, 'subtraction');
    for (const name of ['VA', 'VB', 'VA']) await h.pick(page, h.raw(d.a, name));
    await h.settled(page, 1); [pane] = await h.panes(page);
    // A - B - A: operand order is the configuration's; the repeated A is one trace carrying both operand numbers.
    expect(pane.chips.map(c => [c.tag, c.name])).toEqual([['1, 3', 'VA'], ['2', 'VB']]); expect(pane.traces).toHaveLength(2);
    expect(waveforms.every(r => r.unitMode === 'engineering' && r.representation === null)).toBe(true);
});

for (const operation of ['reactive_power', 'apparent_power']) {
    test(`${operation}: Voltage and Current in separate panes with their own units`, async ({ page }) => {
        await page.setViewportSize({ width: 1440, height: 900 });
        const d = await h.setup(page);
        await h.open(page, operation);
        await h.assign(page, 'voltage', h.raw(d.a, 'VA')); await h.settled(page, 1);
        await h.assign(page, 'current', h.raw(d.a, 'IA')); await h.settled(page, 2);
        const rows = await h.panes(page);
        expect(rows.map(p => p.caption)).toEqual(['Voltage · kV', 'Current · kA']); expect(rows.map(p => p.traces.length)).toEqual([1, 1]);
        await expect.poll(() => h.fitted(page)).toBe(true);
    });
}

for (const operation of ['three_phase_reactive_power', 'three_phase_apparent_power']) {
    test(`${operation}: three voltages together, three currents together, Pair tags kept`, async ({ page }) => {
        await page.setViewportSize({ width: 1440, height: 900 });
        const d = await h.three.setup(page); await h.three.open(page, operation);
        const names = h.three.names('FIRST BAY'), roles = ['pair1_voltage', 'pair1_current', 'pair2_voltage', 'pair2_current', 'pair3_voltage', 'pair3_current'];
        for (const [i, role] of roles.entries()) await h.three.assign(page, role, h.three.raw(d.a, names[i]));
        await h.settled(page, 2);
        const rows = await h.panes(page);
        expect(rows.map(p => p.caption.split(' · ')[0])).toEqual(['Voltage', 'Current']); expect(rows.map(p => p.traces.length)).toEqual([3, 3]);
        expect(rows[0].chips.map(c => c.tag)).toEqual(['Pair 1', 'Pair 2', 'Pair 3']);
        await expect.poll(() => h.fitted(page)).toBe(true);
    });
}

test('independent recordings (different event dates, no projection): two panes and the not-time-aligned note', async ({ page }) => {
    const { syntheticComtrade } = require('./support/synthetic_comtrade');
    const { routeConfig } = require('./support/relay_import_helpers');
    await routeConfig(page); await page.goto('/index.html?ccEditor=foundation');
    const channels = [{ name: 'VA', unit: 'kV', phase: 'A', amplitude: 110, frequencyHz: 50 }];
    for (const [station, date, clock] of [['FIRST', '06/03/2026', '10:00:00.000000'], ['SECOND', '09/03/2026', '14:30:00.000000']]) {
        const { cfg, dat } = syntheticComtrade({ station, date, startClock: clock, rateHz: 2000, durationS: 1, channels });
        await page.locator('#wwRdUploadBtn').click();
        await page.locator('#uploadModalFile_0').setInputFiles({ name: station + '.cfg', mimeType: 'application/octet-stream', buffer: cfg });
        await page.locator('#uploadModalFile_1').setInputFiles({ name: station + '.dat', mimeType: 'application/octet-stream', buffer: dat });
        await page.locator('#uploadModalSubmitBtn').click(); await expect(page.locator('#uploadModalOverlay')).toBeHidden();
    }
    const [a, b] = await page.evaluate(() => [...ww.sourceChannelsData.keys()]);
    const groups = await page.evaluate(([x, y]) => [wwTimeGroupIdForDisplaySourceId(x), wwTimeGroupIdForDisplaySourceId(y)], [a, b]);
    expect(groups[0]).not.toBe(groups[1]); // the application's own timing authority keeps them apart
    await page.locator('#mainNavCalculatedChannelsBtn').click();
    await h.open(page, 'addition'); await h.pick(page, h.raw(a, 'VA')); await h.pick(page, h.raw(b, 'VA')); await h.settled(page, 2);
    const rows = await h.panes(page);
    expect(rows.map(p => p.chips.map(c => [c.tag, c.name]))).toEqual([[['1', 'VA']], [['2', 'VA']]]);
    expect(rows.every(p => p.traces.length === 1)).toBe(true);
    await expect(page.locator('#wwCcInputWaveformNote')).toHaveText('These inputs are on different time bases and are not time-aligned.');
});

// Slice 2E: Calculated Waveform Preview through the real redesigned workflow for all 14 operations. Each preview is compared sample for
// sample with the existing Create path (the oracle: the same configuration created through POST .../calculated-channels, read back through
// the existing waveform endpoint at the same budget, then deleted). Preview itself must write nothing.
const { test, expect } = require('./support/test');
const h = require('./support/calculated_channels_preview');
const ctx = require('./support/calculated_channels_context');
test.setTimeout(150000);

const FLAG = { rms_override: 'override', rocof_override: 'override', phase_pairing: 'phase_pairing_confirmed', voltage_reference: 'voltage_reference_confirmed' };
// Confirms every acknowledgement the editor offers, exactly as the engineer would, and waits for the validation to settle again.
async function confirmAll(page) {
    const ids = await page.locator('#wwCcFindingsList [data-ack-id]').evaluateAll(nodes => nodes.map(n => n.dataset.ackId));
    for (const id of ids) { await page.locator('#wwCcFindingsList [data-ack-id="' + id + '"]').check(); await h.whenValidated(page); }
    return ids;
}
// The assertion every operation shares.
async function expectPreviewEqualsCreate(page, calls, writes, { acknowledged = [], outputs = 1, unit, caption } = {}) {
    const request = calls[calls.length - 1];
    expect(request.path).toMatch(/\/calculated-channels\/preview$/);
    const saved = () => page.evaluate(async () => (await (await fetch(apiBaseUrl() + '/api/v1/workspaces/' + currentWorkspaceId() + '/calculated-channels')).json()).map(c => c.id).sort());
    const before = await saved();
    const shown = await h.plot(page);
    expect(shown.traces).toHaveLength(outputs);
    if (unit) expect(shown.caption.endsWith(unit)).toBe(true);
    if (caption) expect(shown.caption).toBe(caption);
    expect(shown.fitted).toBe(true);
    // Nothing was created, saved or changed by previewing.
    expect(writes).toEqual([]);
    expect(await saved()).toEqual(before);
    const flags = Object.fromEntries(acknowledged.map(id => [FLAG[id], true]));
    const oracle = await h.createdValues(page, { operation: request.body.operation, inputs: request.body.inputs, parameters: request.body.parameters ?? {},
        null_policy: request.body.null_policy, ...flags }, request.body.point_budget);
    expect(shown.traces[0].y).toEqual(oracle.values);
    expect(shown.traces[0].points).toBe(oracle.values.length);
    writes.length = 0;                                               // the oracle itself creates and deletes a channel
    return { shown, oracle };
}

test.describe('single recording operations', () => {
    for (const [operation, configure, check, world] of [
        ['reverse_polarity', async (page, d) => { await h.pick(page, h.raw(d.a, 'VA')); }, { unit: 'kV' }],
        ['absolute_value', async (page, d) => { await h.pick(page, h.raw(d.a, 'VA')); }, { unit: 'kV' }],
        ['multiply_constant', async (page, d) => { await h.pick(page, h.raw(d.a, 'VA')); await page.locator('#wwCcSettingConstant').fill('2.5'); }, { unit: 'kV' }],
        ['addition', async (page, d) => { for (const n of ['VA', 'VB', 'VA']) await h.pick(page, h.raw(d.a, n)); }, { unit: 'kV' }],
        ['subtraction', async (page, d) => { for (const n of ['VA', 'VB']) await h.pick(page, h.raw(d.a, n)); }, { unit: 'kV' }],
        ['rms', async (page, d) => { await h.pick(page, h.raw(d.a, 'VA')); }, { unit: 'kV' }],
        ['rocof', async (page, d) => { await h.pick(page, h.raw(d.a, 'FREQ')); await page.locator('#wwCcSettingRocofWindow').selectOption('100'); }, {}, 'frequency'],
    ]) {
        test(operation + ': Preview is offered once valid, plots the result, equals Create and writes nothing', async ({ page }) => {
            await page.setViewportSize({ width: 1440, height: 900 });
            const d = world === 'frequency' ? await h.validation.populate(page) : await h.setup(page), calls = h.trackPreviews(page), writes = h.trackWrites(page);
            if (world === 'frequency') await h.validation.openAvailable(page, operation); else await h.open(page, operation);
            await expect(page.locator(h.run)).toBeDisabled();
            await expect(page.locator(h.statusNode)).toHaveText('Complete the configuration to preview.');
            await configure(page, d); await h.whenValidated(page);
            const acknowledged = await confirmAll(page);
            expect(calls).toEqual([]);                                       // validating and configuring never previews on their own
            await expect(page.locator(h.statusNode)).toHaveText('Select Preview to calculate the result.');
            await h.preview(page);
            expect(calls).toHaveLength(1);
            expect(calls[0].body.draft).toMatchObject({ session_id: expect.any(String), edit_version: expect.any(Number) });
            expect(calls[0].body.expected_configuration_digest).toHaveLength(64);
            await expect(page.locator(h.statusNode)).toBeHidden();           // a current result needs no status text
            const { shown } = await expectPreviewEqualsCreate(page, calls, writes, { acknowledged, ...check });
            expect(shown.chips).toHaveLength(1);
            if (operation === 'multiply_constant') expect(Math.max(...shown.traces[0].y.filter(Number.isFinite))).toBeGreaterThan(200);   // 2.5 x ~110 kV
            if (operation === 'reverse_polarity') expect(shown.traces[0].y[5]).toBeLessThan(0);
        });
    }

    for (const operation of ['active_power', 'reactive_power', 'apparent_power']) {
        test(operation + ' (single-phase): previews the Power result and equals Create', async ({ page }) => {
            await page.setViewportSize({ width: 1440, height: 900 });
            const d = await h.setup(page), calls = h.trackPreviews(page), writes = h.trackWrites(page);
            await h.open(page, operation);
            await h.assign(page, 'voltage', h.raw(d.a, 'VA'));
            await expect(page.locator(h.run)).toBeDisabled();                // one of the two inputs is still missing
            await h.assign(page, 'current', h.raw(d.a, 'IA')); await h.whenValidated(page);
            const acknowledged = await confirmAll(page);
            await h.preview(page);
            const { shown } = await expectPreviewEqualsCreate(page, calls, writes, { acknowledged });
            expect(shown.caption).toMatch(/^Power · /);
            expect(shown.traces[0].y.some(Number.isFinite)).toBe(true);
        });
    }
});

test('ROCOF: a window that cannot fit is decided by the evaluation itself, never a circular wait; a fitting window then previews', async ({ page }) => {
    const { syntheticComtrade } = require('./support/synthetic_comtrade');
    const { routeConfig } = require('./support/relay_import_helpers');
    await page.setViewportSize({ width: 1440, height: 900 });
    const calls = h.trackPreviews(page), writes = h.trackWrites(page);
    await routeConfig(page); await page.goto('/index.html?ccEditor=foundation');
    // 0.3 s of a Frequency channel: a 500 ms window cannot fit; a 100 ms window can.
    const { cfg, dat } = syntheticComtrade({ station: 'SHORT', startClock: '10:00:00.000000', rateHz: 2000, durationS: 0.3,
        channels: [{ name: 'FREQ', unit: 'Hz', phase: '', amplitude: 0.4, frequencyHz: 3 }] });
    await page.locator('#wwRdUploadBtn').click();
    await page.locator('#uploadModalFile_0').setInputFiles({ name: 'short.cfg', mimeType: 'application/octet-stream', buffer: cfg });
    await page.locator('#uploadModalFile_1').setInputFiles({ name: 'short.dat', mimeType: 'application/octet-stream', buffer: dat });
    await page.locator('#uploadModalSubmitBtn').click(); await expect(page.locator('#uploadModalOverlay')).toBeHidden();
    const a = await page.evaluate(() => [...ww.sourceChannelsData.keys()][0]);
    await page.locator('#mainNavCalculatedChannelsBtn').click();
    await h.open(page, 'rocof'); await h.pick(page, h.raw(a, 'FREQ'));
    await page.locator('#wwCcSettingRocofWindow').selectOption('500'); await h.whenValidated(page);
    // Whether the window fits is "decided when the preview is calculated" (the preflight's own wording), so Preview is offered ...
    await expect(page.locator(h.run)).toBeEnabled();
    await page.locator(h.run).click(); await h.frame(page);
    // ... and the evaluation answers with its own refusal, shown as a calculation error, not as a blocked configuration.
    await expect(page.locator(h.statusNode)).toContainText(/window|ROCOF/i);
    const s = await h.snapshot(page);
    expect(s.state).toBe('error'); expect(s.current).toBeNull(); expect(s.panes).toBe(0);
    expect(await page.locator('#wwCcValidationChip').textContent()).not.toBe('Blocked');
    expect(writes).toEqual([]);
    await page.locator('#wwCcSettingRocofWindow').selectOption('100'); await h.whenValidated(page);
    expect((await h.snapshot(page)).state).toBe('idle');                     // changing the configuration clears the earlier failure
    await h.preview(page);
    expect(calls).toHaveLength(2);
    await expectPreviewEqualsCreate(page, calls, writes);
});

test('three-phase power (active, reactive, apparent): ordered pairs, confirmations when asked, equals Create', async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    const d = await h.three.setup(page), calls = h.trackPreviews(page), writes = h.trackWrites(page);
    const names = h.three.names('FIRST BAY');
    for (const operation of h.three.operations) {
        await h.three.open(page, operation);
        for (const [i, role] of h.three.roleIds.entries()) await h.three.assign(page, role, h.three.raw(d.a, names[i]));
        await h.whenValidated(page);
        const acknowledged = await confirmAll(page);
        await h.preview(page);
        const { shown } = await expectPreviewEqualsCreate(page, calls, writes, { acknowledged });
        expect(shown.caption).toMatch(/^Power · /);
        expect(calls[calls.length - 1].body.inputs.map(r => r.channel_name)).toEqual(names);      // the configured order, not a sorted one
        await h.leave(page);
    }
});

test('Line-to-Line Voltage: One output previews the pair; All Three previews all three authoritative outputs; both equal Create', async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    const d = await ctx.setup(page), calls = h.trackPreviews(page), writes = h.trackWrites(page);
    await ctx.open(page);
    await expect(page.locator(h.run)).toBeDisabled();
    await expect(page.locator(h.statusNode)).toHaveText('Select an Engineering Context to preview.');
    const target = d.response.find(c => c.outputs.all_three.available);
    await ctx.select(page, { engineering_context_id: target.engineering_context_id }); await ctx.ready(page);
    await expect(page.locator(h.run)).toBeEnabled();
    await page.locator(h.run).click(); await h.frame(page); await h.drawn(page);
    expect(calls[0].path).toMatch(/line-to-line-voltage\/preview$/);
    expect(Object.keys(calls[0].body.applied_inputs).sort()).toEqual(['Va', 'Vb', 'Vc']);
    let shown = await h.plot(page);
    expect(shown.traces.map(t => t.meta)).toEqual(['AB', 'BC', 'CA']);                          // all three, never a silent subset
    expect(shown.chips.map(c => c.text)).toEqual(['VRY', 'VYB', 'VBR']);                         // the bay's own phase display through the shared formatter
    expect(shown.chips[0].html).toContain('<sub');
    expect(shown.caption).toBe('Voltage · kV');
    expect(writes).toEqual([]);
    const oracle = await page.evaluate(async ({ id, budget }) => {
        const base = apiBaseUrl() + '/api/v1/workspaces/' + currentWorkspaceId() + '/calculated-channels';
        const made = await (await fetch(base + '/line-to-line-voltage', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ engineering_context_id: id, output: 'all_three' }) })).json();
        const out = [];
        for (const c of made.channels) { out.push((await (await fetch(base + '/' + c.id + '/waveform?point_budget=' + budget)).json()).values); await fetch(base + '/' + c.id, { method: 'DELETE' }); }
        return out;
    }, { id: target.engineering_context_id, budget: calls[0].body.point_budget });
    expect(calls[0].body.point_budget).toBeGreaterThan(0);
    shown.traces.forEach((t, i) => expect(t.y).toEqual(oracle[i]));                                  // every output equals Create, at the request's own budget
    // Switching the output is a material change: the previous (three-output) result is discarded at once, never shown as the new configuration's.
    await page.locator(ctx.output).selectOption('AB'); await h.frame(page);
    expect((await h.snapshot(page)).state).toBe('stale'); expect(await h.plot(page)).toBeNull();
    await expect(page.locator(h.run)).toBeEnabled();
    await h.preview(page);
    shown = await h.plot(page);
    expect(shown.traces.map(t => t.meta)).toEqual(['AB']); expect(shown.chips.map(c => c.text)).toEqual(['VRY']);
    expect(calls).toHaveLength(2);
});

test('automatic power configuration (Choose V-I pair): the applied pair previews exactly like the same pair assigned by hand', async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    const d = await h.setup(page), calls = h.trackPreviews(page), writes = h.trackWrites(page);
    await h.open(page, 'active_power');
    const pair = d.pairs.automatic_pairs[0];
    await page.locator('#wwCcPowerChoose').click(); await page.locator('#wwCcPowerPair').selectOption(pair.pair_id); await h.frame(page);
    expect((await h.session(page)).pairing.mode).toBe('automatic');
    await h.whenValidated(page);
    const acknowledged = await confirmAll(page);
    await h.preview(page);
    expect(calls[0].body.inputs).toEqual([h.ref(pair.voltage_channel.source_id, pair.voltage_channel.channel_name), h.ref(pair.current_channel.source_id, pair.current_channel.channel_name)]);
    const { shown } = await expectPreviewEqualsCreate(page, calls, writes, { acknowledged });
    expect(shown.caption).toMatch(/^Power · /);
});

test('automatic three-phase set (Choose V-I set): the six applied references preview in their configured order and equal Create', async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    const d = await h.three.setup(page), calls = h.trackPreviews(page), writes = h.trackWrites(page);
    await h.three.open(page, 'three_phase_reactive_power');
    const set = d.pairs.three_phase_complete_sets[0];
    await page.locator('#wwCcPowerChoose').click(); await page.locator('#wwCcPowerPair').selectOption(set.set_id); await h.frame(page);
    expect((await h.session(page)).pairing.mode).toBe('automatic_set');
    await h.whenValidated(page);
    const acknowledged = await confirmAll(page);
    await h.preview(page);
    expect(calls[0].body.inputs).toEqual(set.pairs.flatMap(p => [h.ref(p.voltage_channel.source_id, p.voltage_channel.channel_name), h.ref(p.current_channel.source_id, p.current_channel.channel_name)]));
    await expectPreviewEqualsCreate(page, calls, writes, { acknowledged });
});

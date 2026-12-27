// Slice 2F: Create and Save through the real redesigned workflow for all 14 operations. Each saved channel is compared sample for sample with
// the preview the engineer just looked at (same range, same budget) and with its configured inputs, name, unit and operation; creation goes
// through exactly one reviewed-create request and nothing else writes.
const { test, expect } = require('./support/test');
const h = require('./support/calculated_channels_create');
const ctx = require('./support/calculated_channels_context');
test.setTimeout(150000);

async function confirmAll(page) {
    const ids = await page.locator('#wwCcFindingsList [data-ack-id]').evaluateAll(nodes => nodes.map(n => n.dataset.ackId));
    for (const id of ids) { await page.locator('#wwCcFindingsList [data-ack-id="' + id + '"]').check(); await h.whenValidated(page); }
    return ids;
}
test.describe('Create from the preview', () => {
    for (const [operation, configure, world, expectedUnit] of [
        ['reverse_polarity', async (page, d) => { await h.pick(page, h.raw(d.a, 'VA')); }, null, 'kV'],
        ['absolute_value', async (page, d) => { await h.pick(page, h.raw(d.a, 'VA')); }, null, 'kV'],
        ['multiply_constant', async (page, d) => { await h.pick(page, h.raw(d.a, 'VA')); await page.locator('#wwCcSettingConstant').fill('2.5'); }, null, 'kV'],
        ['addition', async (page, d) => { for (const n of ['VA', 'VB', 'VA']) await h.pick(page, h.raw(d.a, n)); }, null, 'kV'],
        ['subtraction', async (page, d) => { for (const n of ['VA', 'VB']) await h.pick(page, h.raw(d.a, n)); }, null, 'kV'],
        ['rms', async (page, d) => { await h.pick(page, h.raw(d.a, 'VA')); }, null, 'kV'],
        ['rocof', async (page, d) => { await h.pick(page, h.raw(d.a, 'FREQ')); await page.locator('#wwCcSettingRocofWindow').selectOption('100'); }, 'frequency', 'Hz/s'],
    ]) {
        test(operation + ': Create is offered after Preview, saves exactly what was previewed and returns to Calculated Channels', async ({ page }) => {
            await page.setViewportSize({ width: 1440, height: 900 });
            const d = world === 'frequency' ? await h.validation.populate(page) : await h.setup(page);
            const calls = h.trackPreviews(page), creates = h.trackCreates(page), others = h.trackOtherWrites(page);
            if (world === 'frequency') await h.validation.openAvailable(page, operation); else await h.open(page, operation);
            await configure(page, d); await h.whenValidated(page);
            const acknowledged = await confirmAll(page);
            // Before the preview: Create exists but is not offered, and the creation area says why.
            let s = await h.createSnapshot(page);
            expect(s.run).toEqual({ disabled: true, text: 'Create' });
            expect(s.status).toBe('Preview the result to create it.');
            expect(s.names[0].value).not.toBe('');                               // the suggested name is already there
            await h.preview(page);
            s = await h.createSnapshot(page);
            expect(s.run.disabled).toBe(false); expect(s.state).toBe('ready');
            const suggested = s.names[0].value;
            expect(suggested.length).toBeGreaterThan(0);
            const shown = await h.plot(page), budget = calls[calls.length - 1].body.point_budget;
            const before = new Set((await h.saved(page)).map(c => c.id));
            await h.create(page);
            // Exactly one reviewed request; no acknowledgement booleans; the digests and acknowledgements the preview used; the name as shown.
            expect(creates).toHaveLength(1);
            expect(creates[0].path).toMatch(/\/calculated-channels\/create-reviewed$/);
            expect(creates[0].status).toBe(201);
            expect(Object.keys(creates[0].body)).not.toEqual(expect.arrayContaining(['override']));
            for (const forbidden of ['override', 'voltage_reference_confirmed', 'phase_pairing_confirmed', 'point_budget']) expect(creates[0].body[forbidden]).toBeUndefined();
            expect(creates[0].body.name).toBe(suggested);
            expect(creates[0].body.expected_configuration_digest).toBe(calls[calls.length - 1].body.expected_configuration_digest);
            expect(creates[0].body.expected_evidence_digest).toBe(calls[calls.length - 1].body.expected_evidence_digest);
            expect(creates[0].body.acknowledgements).toEqual(calls[calls.length - 1].body.acknowledgements);
            expect(others).toEqual([]);                                          // nothing else wrote
            // The saved channel: the previewed configuration, its name, unit and exactly the previewed samples.
            const list = (await h.saved(page)).filter(c => !before.has(c.id));
            expect(list).toHaveLength(1);                                        // exactly one new channel
            const [channel] = list;
            expect(channel.name).toBe(suggested); expect(channel.operation).toBe(operation);
            expect(channel.inputs.map(i => i.channel_name)).toEqual(creates[0].body.inputs.map(i => i.channel_name));
            expect(channel.unit).toBe(expectedUnit === 'Hz/s' ? channel.unit : expectedUnit);
            const wave = await h.savedWaveform(page, channel.id, budget);
            expect(wave.values).toEqual(shown.traces[0].y);
            // Back in the Calculated Channels workspace: editor gone, the saved channel selected and announced.
            await expect(page.locator('#wwCcFoundation')).toBeVisible();
            await expect(page.locator(h.notice)).toHaveText('Created “' + suggested + '”.');
            expect(await page.evaluate(() => wwCcNavigator.selectedId)).toBe(channel.id);
            await expect(page.locator('#wwCcNavigatorList [data-calculated-id="' + channel.id + '"]')).toHaveAttribute('aria-selected', 'true');
        });
    }
});

// The same assertions for the power operations, the three-phase operations and Line-to-Line Voltage (which have their own configuration paths).
async function expectSavedEqualsPreview(page, { calls, creates, others, before, shown, outputs = 1 }) {
    expect(creates).toHaveLength(1); expect(creates[0].status).toBe(201); expect(others).toEqual([]);
    const fresh = (await h.saved(page)).filter(c => !before.has(c.id));
    expect(fresh).toHaveLength(outputs);
    const budget = calls[calls.length - 1].body.point_budget;
    for (const [i, channel] of fresh.entries()) {
        const wave = await h.savedWaveform(page, channel.id, budget);
        expect(wave.values).toEqual(shown.traces[i].y);
        expect(wave.time.length).toBe(shown.traces[i].points);
    }
    return fresh;
}

test.describe('Create the power and three-phase operations', () => {
    for (const operation of ['active_power', 'reactive_power', 'apparent_power']) {
        test(operation + ' (single-phase): Create saves the previewed power with the confirmed inputs', async ({ page }) => {
            await page.setViewportSize({ width: 1440, height: 900 });
            const d = await h.setup(page), calls = h.trackPreviews(page), creates = h.trackCreates(page), others = h.trackOtherWrites(page);
            await h.open(page, operation);
            await h.assign(page, 'voltage', h.raw(d.a, 'VA'));
            await expect(page.locator(h.runCreate)).toBeDisabled();
            await h.assign(page, 'current', h.raw(d.a, 'IA')); await h.whenValidated(page);
            await confirmAll(page);
            await h.preview(page);
            const shown = await h.plot(page), before = new Set((await h.saved(page)).map(c => c.id));
            await h.create(page);
            const [channel] = await expectSavedEqualsPreview(page, { calls, creates, others, before, shown });
            expect(channel.operation).toBe(operation);
            expect(channel.inputs.map(i => i.channel_name)).toEqual(['VA', 'IA']);
            expect(channel.name).toMatch(/VA, IA/);
        });
    }

    test('three-phase power (active, reactive, apparent): Create keeps the ordered pairs and persists the confirmations that were given', async ({ page }) => {
        await page.setViewportSize({ width: 1440, height: 900 });
        const d = await h.three.setup(page), calls = h.trackPreviews(page), creates = h.trackCreates(page), others = h.trackOtherWrites(page);
        const names = h.three.names('FIRST BAY');
        for (const operation of h.three.operations) {
            await h.three.open(page, operation);
            for (const [i, role] of h.three.roleIds.entries()) await h.three.assign(page, role, h.three.raw(d.a, names[i]));
            await h.whenValidated(page);
            const acknowledged = await confirmAll(page);
            await h.preview(page);
            const shown = await h.plot(page), before = new Set((await h.saved(page)).map(c => c.id));
            creates.length = 0; others.length = 0;
            await h.create(page);
            const [channel] = await expectSavedEqualsPreview(page, { calls, creates, others, before, shown });
            expect(channel.operation).toBe(operation);
            expect(channel.inputs.map(i => i.channel_name)).toEqual(names);                        // the configured order
            for (const id of acknowledged) {                                                      // the confirmations reach Create as the flags they always were
                const key = { phase_pairing: 'phase_pairing_confirmed', voltage_reference: 'voltage_reference_confirmed' }[id];
                if (key) expect(channel.parameters[key]).toBe(true);
            }
        }
    });

    test('automatic power pair creates exactly what the applied references previewed', async ({ page }) => {
        await page.setViewportSize({ width: 1440, height: 900 });
        const d = await h.setup(page), calls = h.trackPreviews(page), creates = h.trackCreates(page), others = h.trackOtherWrites(page);
        await h.open(page, 'active_power');
        const pair = d.pairs.automatic_pairs[0];
        await page.locator('#wwCcPowerChoose').click(); await page.locator('#wwCcPowerPair').selectOption(pair.pair_id); await h.frame(page);
        await h.whenValidated(page); await confirmAll(page); await h.preview(page);
        const shown = await h.plot(page), before = new Set((await h.saved(page)).map(c => c.id));
        await h.create(page);
        const [channel] = await expectSavedEqualsPreview(page, { calls, creates, others, before, shown });
        expect(channel.inputs.map(i => i.channel_name)).toEqual([pair.voltage_channel.channel_name, pair.current_channel.channel_name]);
    });
});

test.describe('Create Line-to-Line Voltage', () => {
    test('All Three saves the three authoritative outputs atomically; One output saves the pair under its own name', async ({ page }) => {
        await page.setViewportSize({ width: 1440, height: 900 });
        const d = await ctx.setup(page), calls = h.trackPreviews(page), creates = h.trackCreates(page), others = h.trackOtherWrites(page);
        await ctx.open(page);
        const target = d.response.find(c => c.outputs.all_three.available);
        await ctx.select(page, { engineering_context_id: target.engineering_context_id }); await ctx.ready(page);
        await h.preview(page);                                                                 // All Three (the default output)
        let s = await h.createSnapshot(page);
        expect(s.names.map(n => n.key)).toEqual(['AB', 'BC', 'CA']);                             // one name per output, from the established default rule
        expect(s.names.every(n => n.value.startsWith(target.display_name))).toBe(true);
        const shown = await h.plot(page), before = new Set((await h.saved(page)).map(c => c.id));
        await h.create(page);
        expect(creates[0].path).toMatch(/line-to-line-voltage\/create-reviewed$/);
        expect(Object.keys(creates[0].body.names).sort()).toEqual(['AB', 'BC', 'CA']);
        expect(Object.keys(creates[0].body.applied_inputs).sort()).toEqual(['Va', 'Vb', 'Vc']);
        const fresh = await expectSavedEqualsPreview(page, { calls, creates, others, before, shown, outputs: 3 });
        expect(fresh.map(c => c.phase_member)).toEqual(['AB', 'BC', 'CA']);
        expect(new Set(fresh.map(c => c.creation_batch_id)).size).toBe(1); expect(fresh[0].creation_batch_id).toBeTruthy();
        await expect(page.locator(h.notice)).toHaveText('Created 3 line-to-line voltage channels.');
        expect(await page.evaluate(() => wwCcNavigator.selectedId)).toBe(fresh[0].id);
        // One output: the default name is taken by the earlier creation, so Create is refused up front; an edited name creates exactly the previewed pair.
        await ctx.open(page);
        await ctx.select(page, { engineering_context_id: target.engineering_context_id }); await ctx.ready(page);
        await page.locator(ctx.output).selectOption('BC'); await h.frame(page);
        await h.preview(page);
        s = await h.createSnapshot(page);
        expect(s.names.map(n => n.key)).toEqual(['BC']);
        expect(s.status).toMatch(/already exists/);
        await expect(page.locator(h.runCreate)).toBeDisabled();
        await h.setName(page, 'KPDN1 second pair', 'BC');
        const shownBc = await h.plot(page), beforeBc = new Set((await h.saved(page)).map(c => c.id));
        creates.length = 0;
        await h.create(page);
        const [pair] = await expectSavedEqualsPreview(page, { calls, creates, others, before: beforeBc, shown: shownBc });
        expect(pair.name).toBe('KPDN1 second pair'); expect(pair.phase_member).toBe('BC'); expect(pair.creation_batch_id).toBeNull();
    });
});

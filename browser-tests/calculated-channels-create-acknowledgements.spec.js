// Slice 2F: Create with REQUIRED acknowledgements and with the automatic three-phase set. A named fixture asks for nothing, so the confirmations
// here are exercised on inputs that genuinely require them (generic channel names; a known-RMS series): Create is withheld until they are given, the
// request carries the evidence-bound acknowledgements (never booleans), the three-phase confirmations are persisted exactly as the legacy path
// persists them, and the RMS "Calculate anyway" override is accepted by Create but (as before) not persisted anywhere.
const { test, expect } = require('./support/test');
const h = require('./support/calculated_channels_create');
const v = require('./support/calculated_channels_validation');
const { syntheticComtrade } = require('./support/synthetic_comtrade');
const { routeConfig } = require('./support/relay_import_helpers');
test.setTimeout(240000);

test('three-phase power on generic channel names: Create is withheld until both confirmations are given, then saves them with the channel', async ({ page }) => {
    const creates = h.trackCreates(page), others = h.trackOtherWrites(page), previews = h.trackPreviews(page);
    await page.setViewportSize({ width: 1440, height: 900 });
    const source = await v.setupGeneric(page);
    await v.open(page, 'three_phase_active_power');
    const names = ['CH1', 'CH2', 'CH3', 'CH4', 'CH5', 'CH6'];
    for (const [i, role] of ['pair1_voltage', 'pair1_current', 'pair2_voltage', 'pair2_current', 'pair3_voltage', 'pair3_current'].entries()) await v.assign(page, role, v.raw(source, names[i]));
    await v.settled(page, 'Confirmation required');
    // Before the confirmations: neither Preview nor Create is offered, and nothing is pre-ticked.
    await expect(page.locator(h.run)).toBeDisabled(); await expect(page.locator(h.runCreate)).toBeDisabled();
    const ids = await page.locator('#wwCcFindingsList [data-ack-id]').evaluateAll(nodes => nodes.map(n => n.dataset.ackId));
    expect(ids.sort()).toEqual(['phase_pairing', 'voltage_reference']);                          // the confirmations really are required here
    for (const id of ids) { await page.locator('#wwCcFindingsList [data-ack-id="' + id + '"]').check(); await h.whenValidated(page); }
    await expect(page.locator(h.runCreate)).toBeDisabled();                                       // confirmed, but still not previewed
    await h.preview(page);
    await expect(page.locator(h.runCreate)).toBeEnabled();
    const shown = await h.plot(page), before = new Set((await h.saved(page)).map(c => c.id));
    await h.create(page);
    // The request carries both evidence-bound acknowledgements (id + digest), the digests the preview used, and no boolean flag.
    expect(creates).toHaveLength(1); expect(creates[0].status).toBe(201); expect(others).toEqual([]);
    expect(creates[0].body.acknowledgements.map(a => a.id).sort()).toEqual(['phase_pairing', 'voltage_reference']);
    expect(creates[0].body.acknowledgements.every(a => a.digest.length === 64)).toBe(true);
    expect(creates[0].body.acknowledgements).toEqual(previews[previews.length - 1].body.acknowledgements);
    for (const forbidden of ['override', 'voltage_reference_confirmed', 'phase_pairing_confirmed']) expect(creates[0].body[forbidden]).toBeUndefined();
    const [channel] = (await h.saved(page)).filter(c => !before.has(c.id));
    expect(channel.inputs.map(i => i.channel_name)).toEqual(names);
    expect(channel.parameters.phase_pairing_confirmed).toBe(true);                                // persisted exactly as the legacy path persists them
    expect(channel.parameters.voltage_reference_confirmed).toBe(true);
    expect((await h.savedWaveform(page, channel.id, previews[previews.length - 1].body.point_budget)).values).toEqual(shown.traces[0].y);
});

test('RMS of an RMS channel: Create is withheld until "Calculate anyway" is confirmed; Create accepts it and, as before, stores no override', async ({ page }) => {
    const creates = h.trackCreates(page), previews = h.trackPreviews(page);
    await page.setViewportSize({ width: 1440, height: 900 });
    await routeConfig(page); await page.goto('/index.html?ccEditor=foundation');
    const { cfg, dat } = syntheticComtrade({ station: 'RMSBASE', startClock: '10:00:00.000000', rateHz: 2000, durationS: 1,
        channels: [{ name: 'VA', unit: 'kV', phase: 'A', amplitude: 110, frequencyHz: 50 }] });
    await page.locator('#wwRdUploadBtn').click();
    await page.locator('#uploadModalFile_0').setInputFiles({ name: 'rms.cfg', mimeType: 'application/octet-stream', buffer: cfg });
    await page.locator('#uploadModalFile_1').setInputFiles({ name: 'rms.dat', mimeType: 'application/octet-stream', buffer: dat });
    await page.locator('#uploadModalSubmitBtn').click(); await expect(page.locator('#uploadModalOverlay')).toBeHidden();
    const a = await page.evaluate(() => [...ww.sourceChannelsData.keys()][0]);
    // An existing RMS channel (its waveform form is RMS by construction), then RMS of it: not "suitable" without an acknowledgement.
    const base = await page.evaluate(async source => {
        const r = await fetch(apiBaseUrl() + '/api/v1/workspaces/' + currentWorkspaceId() + '/calculated-channels', { method: 'POST', headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ name: 'RMS base', operation: 'rms', inputs: [{ kind: 'source', source_id: source, channel_name: 'VA' }], parameters: { nominal_frequency_hz: 50, nominal_frequency_basis: 'explicit' } }) });
        const channel = await r.json(); await wwFetchCalculatedChannels(); return channel;
    }, a);
    await page.locator('#mainNavCalculatedChannelsBtn').click();
    await h.open(page, 'rms');
    await h.pick(page, await page.evaluate(id => wwSignalCatalogueList().find(s => s.calculatedChannelId === id).key, base.id));
    await h.whenValidated(page);
    const ids = await page.locator('#wwCcFindingsList [data-ack-id]').evaluateAll(nodes => nodes.map(n => n.dataset.ackId));
    expect(ids).toEqual(['rms_override']);                                                        // the confirmation really is required here
    await expect(page.locator(h.run)).toBeDisabled(); await expect(page.locator(h.runCreate)).toBeDisabled();
    await page.locator('#wwCcFindingsList [data-ack-id="rms_override"]').check(); await h.whenValidated(page);
    await h.preview(page);
    const before = new Set((await h.saved(page)).map(c => c.id));
    await h.create(page);
    expect(creates).toHaveLength(1); expect(creates[0].status).toBe(201);
    expect(creates[0].body.acknowledgements.map(x => x.id)).toEqual(['rms_override']);
    expect(creates[0].body.acknowledgements[0].digest).toHaveLength(64);
    expect(creates[0].body.override).toBeUndefined();                                            // never a client boolean
    expect(creates[0].body.acknowledgements).toEqual(previews[previews.length - 1].body.acknowledgements);
    const [channel] = (await h.saved(page)).filter(c => !before.has(c.id));
    expect(channel.operation).toBe('rms');
    expect(channel.inputs[0].calculated_channel_id).toBe(base.id);
    expect(Object.keys(channel.parameters)).not.toContain('override');                           // not persisted by any Create path (proposal in the record)
});

test('automatic three-phase set (Choose V-I set): Create saves the six applied references in their configured order', async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    const d = await h.three.setup(page), calls = h.trackPreviews(page), creates = h.trackCreates(page), others = h.trackOtherWrites(page);
    await h.three.open(page, 'three_phase_reactive_power');
    const set = d.pairs.three_phase_complete_sets[0];
    await page.locator('#wwCcPowerChoose').click(); await page.locator('#wwCcPowerPair').selectOption(set.set_id); await h.frame(page);
    expect((await h.session(page)).pairing.mode).toBe('automatic_set');
    await h.whenValidated(page);
    const ids = await page.locator('#wwCcFindingsList [data-ack-id]').evaluateAll(nodes => nodes.map(n => n.dataset.ackId));
    for (const id of ids) { await page.locator('#wwCcFindingsList [data-ack-id="' + id + '"]').check(); await h.whenValidated(page); }
    await h.preview(page);
    const shown = await h.plot(page), before = new Set((await h.saved(page)).map(c => c.id));
    await h.create(page);
    const expected = set.pairs.flatMap(p => [p.voltage_channel.channel_name, p.current_channel.channel_name]);
    expect(creates[0].body.inputs.map(r => r.channel_name)).toEqual(expected);
    expect(creates).toHaveLength(1); expect(creates[0].status).toBe(201); expect(others).toEqual([]);
    const [channel] = (await h.saved(page)).filter(c => !before.has(c.id));
    expect(channel.operation).toBe('three_phase_reactive_power');
    expect(channel.inputs.map(r => r.channel_name)).toEqual(expected);                            // the six refs keep their order
    expect((await h.savedWaveform(page, channel.id, calls[calls.length - 1].body.point_budget)).values).toEqual(shown.traces[0].y);
});

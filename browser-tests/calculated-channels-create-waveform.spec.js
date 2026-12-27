// Slice 2F: after a successful Create the saved channel is selected and inspectable in the Calculated Channels workspace and, when asked, added to
// the main Waveform through the existing addition path (ENG/PU lifecycle included). A display failure is reported separately: the channel is
// saved, creation is never repeated for it, and unrelated workspace state is preserved.
const { test, expect } = require('./support/test');
const h = require('./support/calculated_channels_create');
const ctx = require('./support/calculated_channels_context');
test.setTimeout(150000);

async function ready(page, { name } = {}) {
    await page.setViewportSize({ width: 1440, height: 900 });
    const d = await h.setup(page);
    await h.open(page, 'addition');
    for (const n of ['VA', 'VB']) await h.pick(page, h.raw(d.a, n));
    await h.whenValidated(page); await h.preview(page);
    if (name) await h.setName(page, name);
    return d;
}
const workspace = page => page.evaluate(() => ({ displayed: ww.displayed.size, panels: ww.panels.length, bounds: ww.workspaceBounds, viewport: ww.viewport, unitMode: ww.unitMode,
    keys: [...ww.displayed.keys()], calculated: [...ww.calculatedChannels.values()].map(c => c.name) }));
const runtimeErrors = page => { const errors = []; page.on('pageerror', e => errors.push(String(e))); page.on('console', m => { if (m.type() === 'error' && /Plotly|TypeError|ReferenceError|Cannot read/.test(m.text())) errors.push(m.text()); }); return errors; };

test('without the display option the channel is saved, selected and inspectable, and the main Waveform is untouched', async ({ page }) => {
    const errors = runtimeErrors(page), creates = h.trackCreates(page);
    await ready(page, { name: 'Saved only' });
    const before = await workspace(page);
    await h.create(page);
    const channel = (await h.saved(page)).find(c => c.name === 'Saved only');
    expect(channel).toBeTruthy();
    // Discoverable and inspectable: selected in the navigator, its information and waveform shown through the existing inspection cards.
    await expect(page.locator('#wwCcNavigatorList [data-calculated-id="' + channel.id + '"]')).toHaveAttribute('aria-selected', 'true');
    await expect.poll(() => page.evaluate(() => { const c = document.getElementById('wwCcWaveformChart'); return !!c && !c.hidden && !!c.data && c.data.length > 0; })).toBe(true);
    const after = await workspace(page);
    expect(after.displayed).toBe(before.displayed); expect(after.panels).toBe(before.panels); expect(after.bounds).toEqual(before.bounds);   // main Waveform untouched
    expect(after.calculated).toContain('Saved only');
    await expect(page.locator(h.notice)).toHaveText('Created “Saved only”.');
    expect(creates).toHaveLength(1); expect(errors).toEqual([]);
    // The notice is cleared by the next editor session; nothing lingers.
    await h.open(page, 'addition'); await expect(page.locator(h.notice)).toBeHidden();
});

test('with the display option the channel is added to the Waveform through the existing path, bounds and viewport established, nothing duplicated', async ({ page }) => {
    const errors = runtimeErrors(page);
    await ready(page, { name: 'Shown now' });
    await page.locator('#wwCcEditorCreateShow').check();
    expect(await workspace(page)).toMatchObject({ displayed: 0, bounds: null });
    await h.create(page);
    const channel = (await h.saved(page)).find(c => c.name === 'Shown now');
    await expect(page.locator(h.notice)).toHaveText('Created “Shown now” and added to the Waveform.');
    const after = await workspace(page);
    expect(after.displayed).toBe(1); expect(after.panels).toBe(1);
    expect(after.keys[0]).toContain(channel.id);
    expect(after.bounds).not.toBeNull(); expect(after.viewport.end).toBeGreaterThan(after.viewport.start);
    expect(await page.evaluate(id => wwIsAnalogChannelVisible(id, ww.calculatedChannels.get(id).name), channel.id)).toBe(true);
    expect(errors).toEqual([]);
    // The display preference is remembered for the next creation in this page session (never stored).
    await h.open(page, 'reverse_polarity');
    expect((await h.createSnapshot(page)).show.checked).toBe(true);
});

test('switching ENG/PU while the added channel is still loading leaves one trace, established bounds and no error (the H10 lifecycle)', async ({ page }) => {
    const errors = runtimeErrors(page);
    await ready(page, { name: 'Mode switch' });
    await page.locator('#wwCcEditorCreateShow').check();
    // Every calculated waveform read is delayed, so the add is still pending when the mode changes.
    await page.route(/\/calculated-channels\/calc-[^/]+\/waveform/, async route => { await new Promise(r => setTimeout(r, 900)); try { await route.continue(); } catch (e) { /* abandoned */ } });
    const generation = await page.evaluate(() => wwUnitModeGeneration);
    await h.create(page);
    await page.locator('#mainNavWaveformBtn').click().catch(() => {});
    const from = await page.evaluate(() => ww.unitMode), to = from === 'engineering' ? 'per_unit' : 'engineering';
    await page.evaluate(mode => wwApplyUnitMode(mode), to);
    expect(await page.evaluate(() => wwUnitModeGeneration)).toBeGreaterThan(generation);
    await expect.poll(async () => (await workspace(page)).displayed, { timeout: 20000 }).toBe(1);
    await expect.poll(async () => (await workspace(page)).bounds, { timeout: 20000 }).not.toBeNull();
    await page.waitForTimeout(1500);
    const final = await workspace(page);
    expect(final).toMatchObject({ displayed: 1, panels: 1, unitMode: to });
    expect(final.viewport.end).toBeGreaterThan(final.viewport.start);
    expect(errors).toEqual([]);
    // And back: the first mode again shows the same single channel.
    await page.evaluate(mode => wwApplyUnitMode(mode), from);
    await expect.poll(async () => (await workspace(page)).unitMode).toBe(from);
    expect((await workspace(page)).displayed).toBe(1);
});

test('a display failure after a successful creation is reported separately; the channel stays saved and creation is not repeated', async ({ page }) => {
    const creates = h.trackCreates(page), errors = runtimeErrors(page);
    await ready(page, { name: 'Saved but not shown' });
    await page.locator('#wwCcEditorCreateShow').check();
    await page.route(/\/calculated-channels\/calc-[^/]+\/waveform/, route => route.abort('failed'));          // the waveform read of the saved channel fails
    await h.create(page);
    await expect(page.locator(h.notice)).toContainText('Created “Saved but not shown”, but it could not be added to the Waveform. It is saved');
    expect(creates).toHaveLength(1); expect(creates[0].status).toBe(201);
    expect((await h.saved(page)).filter(c => c.name === 'Saved but not shown')).toHaveLength(1);
    expect((await workspace(page)).keys.length).toBe(0);
    await page.unroute(/\/calculated-channels\/calc-[^/]+\/waveform/);
    // Displaying it later is the existing eye-icon path; it creates nothing.
    const channel = (await h.saved(page)).find(c => c.name === 'Saved but not shown');
    await page.evaluate(async id => { await wwCcPlotCalculatedChannels([ww.calculatedChannels.get(id)]); }, channel.id);
    await expect.poll(async () => (await workspace(page)).displayed).toBe(1);
    expect(creates).toHaveLength(1);
});

test('Line-to-Line All Three with the display option adds exactly the three created outputs', async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    const d = await ctx.setup(page), creates = h.trackCreates(page), errors = runtimeErrors(page);
    await ctx.open(page);
    const target = d.response.find(c => c.outputs.all_three.available);
    await ctx.select(page, { engineering_context_id: target.engineering_context_id }); await ctx.ready(page);
    await h.preview(page);
    await page.locator('#wwCcEditorCreateShow').check();
    await h.create(page);
    await expect(page.locator(h.notice)).toHaveText('Created 3 line-to-line voltage channels and added to the Waveform.');
    const batch = (await h.saved(page)).filter(c => c.operation === 'line_to_line_voltage');
    expect(batch).toHaveLength(3);
    await expect.poll(async () => (await workspace(page)).displayed).toBe(3);
    expect(creates).toHaveLength(1); expect(errors).toEqual([]);
});

test('creating from one recording leaves another recording, its displayed channels and unrelated selections alone', async ({ page }) => {
    const d = await ready(page, { name: 'Neighbour safe' });
    // Another recording's raw channel is already displayed in the main Waveform.
    await page.evaluate(async id => { const data = ww.sourceChannelsData.get(id); const meta = data.analog_channels[0];
        await wwAddSelectedChannels([{ sourceId: id, sourceName: data.source.station || id, channelName: meta.name, unit: meta.unit, engineeringType: meta.engineering_type }]); }, d.a);
    await expect.poll(async () => (await workspace(page)).displayed).toBe(1);
    const before = await workspace(page);
    await page.locator('#wwCcEditorCreateShow').check();
    await h.create(page);
    await expect.poll(async () => (await workspace(page)).displayed).toBe(2);
    const after = await workspace(page);
    expect(after.keys).toEqual(expect.arrayContaining(before.keys));                           // the existing channel is still displayed, untouched
    expect(after.unitMode).toBe(before.unitMode);
});

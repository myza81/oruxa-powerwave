// Slice 2D: Input Waveforms. Real recordings, the real backend and the real editor behind ?ccEditor=foundation.
const { test, expect } = require('./support/test');
const h = require('./support/calculated_channels_inputs');

const names = rows => rows.flatMap(p => p.chips.map(c => c.name));

test('unary: nothing until an input is assigned, then the assigned signal; removing it clears the card', async ({ page }) => {
    const d = await h.setup(page); const waveforms = h.trackWaveforms(page);
    await h.open(page, 'reverse_polarity');
    await expect(h.status(page)).toHaveText('Assign an input to inspect its waveform.');
    expect(await h.panes(page)).toEqual([]); expect(waveforms).toEqual([]);
    await h.pick(page, h.raw(d.a, 'VA')); await h.settled(page, 1);
    const [pane] = await h.panes(page);
    expect(pane.caption).toBe('Voltage · kV'); expect(pane.chips.map(c => c.name)).toEqual(['VA']); expect(pane.traces).toHaveLength(1);
    expect(pane.traces[0].points).toBeGreaterThan(10); expect(pane.traces[0].max).toBeGreaterThan(0.05);
    await expect(h.status(page)).toBeHidden();
    // Engineering units, the saved channel's own arrays: no display transform and no calculated request.
    expect(waveforms).toHaveLength(1);
    expect(waveforms[0]).toMatchObject({ method: 'GET', channel: 'VA', unitMode: 'engineering', representation: null });
    expect(waveforms[0].path).toContain('/sources/' + d.a + '/waveform');
    await page.locator('[data-operand-action="remove"]').click(); await h.frame(page);
    expect(await h.panes(page)).toEqual([]); await expect(h.status(page)).toHaveText('Assign an input to inspect its waveform.');
    expect(waveforms).toHaveLength(1); // removal asks for nothing
});

test('addition: repeated operands share one trace and keep every operand number; reordering asks for nothing', async ({ page }) => {
    const d = await h.setup(page); const waveforms = h.trackWaveforms(page);
    await h.open(page, 'addition');
    for (const name of ['VA', 'VB', 'VA']) await h.pick(page, h.raw(d.a, name));
    await h.settled(page, 1);
    let [pane] = await h.panes(page);
    expect(pane.traces).toHaveLength(2);
    expect(pane.chips.map(c => [c.tag, c.name])).toEqual([['1, 3', 'VA'], ['2', 'VB']]);
    expect(waveforms.map(r => r.channel).sort()).toEqual(['VA', 'VB']); // three operands, two distinct signals, two requests
    const before = (await h.counters(page)).paints;
    await page.locator('[data-operand-action="up"]').nth(1).click(); await h.frame(page); await h.settled(page, 1);
    [pane] = await h.panes(page);
    expect(pane.chips.map(c => [c.tag, c.name])).toEqual([['1', 'VB'], ['2, 3', 'VA']]); // operand order follows the configuration
    expect(waveforms).toHaveLength(2);
    expect((await h.counters(page)).paints).toBeGreaterThanOrEqual(before);
});

test('RMS and ROCOF show the assigned input itself', async ({ page }) => {
    const d = await h.setup(page); const waveforms = h.trackWaveforms(page);
    await h.open(page, 'rms'); await h.pick(page, h.raw(d.a, 'VA')); await h.settled(page, 1);
    const [rms] = await h.panes(page);
    expect(rms.chips.map(c => c.name)).toEqual(['VA']); expect(rms.caption).toBe('Voltage · kV');
    // The source's own sinusoid (peak ~110 kV), not a computed RMS result (~78 kV) and not a display RMS transform.
    expect(rms.traces[0].max).toBeGreaterThan(100);
    expect(waveforms.every(r => r.unitMode === 'engineering' && r.representation === null)).toBe(true);
});

test('ROCOF shows the assigned Frequency input itself', async ({ page }) => {
    const d = await h.validation.populate(page); const waveforms = h.trackWaveforms(page);
    await h.validation.openAvailable(page, 'rocof'); await h.pick(page, h.raw(d.a, 'FREQ')); await h.settled(page, 1);
    const [rocof] = await h.panes(page);
    expect(rocof.chips.map(c => c.name)).toEqual(['FREQ']); expect(rocof.caption).toBe('Frequency · Hz');
    expect(rocof.traces[0].first).toBeCloseTo(50, 1); // the recorded frequency, not a rate of change
    expect(waveforms.filter(r => r.channel === 'FREQ')).toHaveLength(1);
});

test('single-phase power: voltage and current are separate panes with their own units', async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    const d = await h.setup(page); const waveforms = h.trackWaveforms(page);
    await h.open(page, 'active_power');
    await h.assign(page, 'voltage', h.raw(d.a, 'VA')); await h.settled(page, 1); // the voltage plot is drawn alone first ...
    await h.assign(page, 'current', h.raw(d.a, 'IA')); await h.settled(page, 2); // ... then shares the card with the current plot
    const rows = await h.panes(page);
    expect(rows.map(p => p.caption)).toEqual(['Voltage · kV', 'Current · kA']);
    expect(rows.map(p => p.traces.length)).toEqual([1, 1]); expect(waveforms).toHaveLength(2);
    // Different quantities never share a Y-axis: one trace per plot, each autoscaled to its own signal.
    expect(rows[0].traces[0].max).toBeGreaterThan(50); expect(rows[1].traces[0].max).toBeLessThan(5);
    // The first plot was drawn alone, then shared the card with the second: it must have been resized to its new box.
    await expect.poll(() => h.fitted(page)).toBe(true);
});

test('three-phase power: three voltages together, three currents together, role tags kept', async ({ page }) => {
    const d = await h.three.setup(page); const waveforms = h.trackWaveforms(page);
    await h.three.open(page);
    const names = h.three.names('FIRST BAY');
    const order = [['pair1_voltage', names[0]], ['pair1_current', names[1]], ['pair2_voltage', names[2]], ['pair2_current', names[3]], ['pair3_voltage', names[4]], ['pair3_current', names[5]]];
    for (const [role, name] of order) await h.three.assign(page, role, h.three.raw(d.a, name));
    await h.settled(page, 2);
    const rows = await h.panes(page);
    expect(rows.map(p => p.caption.split(' · ')[0])).toEqual(['Voltage', 'Current']);
    expect(rows.map(p => p.traces.length)).toEqual([3, 3]);
    expect(rows[0].chips.map(c => c.tag)).toEqual(['Pair 1', 'Pair 2', 'Pair 3']);
    expect(rows[1].chips.map(c => c.tag)).toEqual(['Pair 1', 'Pair 2', 'Pair 3']);
    expect(waveforms).toHaveLength(6);
    expect(new Set(rows.flatMap(p => p.traces.map(t => t.color))).size).toBe(6); // six distinct signals, six distinct colours
});

test('automatic V-I pair and automatic three-phase set plot exactly the references the assignment applied', async ({ page }) => {
    const single = await h.setup(page);
    await h.open(page, 'active_power');
    await page.locator('#wwCcPowerChoose').click(); await page.locator('#wwCcPowerPair').selectOption(single.pairs.automatic_pairs[0].pair_id); await h.frame(page);
    await h.settled(page, 2);
    let session = await h.session(page);
    expect(session.pairing.pairId).toBe(single.pairs.automatic_pairs[0].pair_id);
    let rows = await h.panes(page);
    const applied = session.occurrences.map(o => JSON.stringify(['source', o.channelRef.source_id, o.channelRef.channel_name])).sort();
    expect(rows.flatMap(p => p.traces.map(t => t.meta)).sort()).toEqual(applied);
    expect(rows.map(p => p.caption.split(' · ')[0])).toEqual(['Voltage', 'Current']);
});

test('automatic three-phase set plots exactly the references the assignment applied', async ({ page }) => {
    const three = await h.three.setup(page); await h.three.open(page);
    let session, rows;
    const set = three.pairs.three_phase_complete_sets[0];
    await page.locator('#wwCcPowerChoose').click(); await page.locator('#wwCcPowerPair').selectOption(set.set_id); await h.frame(page);
    await h.settled(page, 2);
    session = await h.session(page); rows = await h.panes(page);
    expect(session.occurrences).toHaveLength(6); expect(rows.map(p => p.traces.length)).toEqual([3, 3]);
    expect(rows.flatMap(p => p.traces.map(t => t.meta)).sort()).toEqual(session.occurrences.map(o => JSON.stringify(['source', o.channelRef.source_id, o.channelRef.channel_name])).sort());
});

test('retrieval never changes the configuration; a saved calculated channel is an input like any other', async ({ page }) => {
    const d = await h.setup(page); const waveforms = h.trackWaveforms(page);
    await h.open(page, 'addition');
    await h.pick(page, h.raw(d.a, 'VA')); await h.settled(page, 1);
    const draft = JSON.stringify(await h.session(page));
    await h.pick(page, 'calculated:' + d.calc.id); await h.settled(page, 2);
    expect(JSON.parse(draft).occurrences).toHaveLength(1);
    const after = await h.session(page);
    expect(after.occurrences.map(o => o.channelRef.kind)).toEqual(['source', 'calculated']);
    const editVersion = after.editVersion; await page.waitForTimeout(500);
    expect((await h.session(page)).editVersion).toBe(editVersion); // no arrival of data advanced the draft
    const calc = waveforms.find(r => r.path.includes('/calculated-channels/'));
    expect(calc.path).toContain('/calculated-channels/' + d.calc.id + '/waveform'); expect(calc.unitMode).toBe('engineering');
    const rows = await h.panes(page);
    expect(rows.map(p => p.caption.split(' · ')[0])).toEqual(['Voltage', 'Current']);
    expect(rows[1].chips.map(c => [c.tag, c.name])).toEqual([['2', 'Reversed Current']]);
});

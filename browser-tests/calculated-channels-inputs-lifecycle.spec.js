// Slice 2D: lifecycle, stale-response, timing and Line-to-Line behaviour of the Input Waveforms card.
const { test, expect } = require('./support/test');
const h = require('./support/calculated_channels_inputs');
const ctx = require('./support/calculated_channels_context');
const { expectTrueSubscripts } = require('./support/electrical_notation_helpers');
test.setTimeout(120000);

const gated = (page, channel) => {
    let release; const gate = new Promise(resolve => { release = resolve; });
    const seen = [];
    page.route(new RegExp('/sources/[^/]+/waveform\\?.*channel_name=' + channel + '(&|$)'), async route => {
        seen.push(route.request().url()); await gate;
        try { await route.continue(); } catch (error) { /* the page already abandoned this request */ }
    });
    return { release, seen };
};
// A trace is identified by its canonical reference (Plotly meta), never by a display name.
const ref = (id, name) => JSON.stringify(['source', id, name]);
const mainWorkspace = page => page.evaluate(() => JSON.stringify({ panels: ww.panels.length, displayed: [...ww.displayed.keys()], viewport: ww.viewport,
    calculated: [...ww.calculatedChannels.keys()] }));

test('replacing an input draws only the new one; a late reply for the old one is never drawn; re-adding reuses retrieved arrays', async ({ page }) => {
    const d = await h.setup(page), errors = []; page.on('pageerror', e => errors.push(e.message));
    const waveforms = h.trackWaveforms(page), late = gated(page, 'VA');
    await h.open(page, 'reverse_polarity');
    await h.pick(page, h.raw(d.a, 'VA')); await expect.poll(() => late.seen.length).toBe(1);
    expect((await h.panes(page))[0].state).toBe('loading');
    await h.pick(page, h.raw(d.a, 'VB')); await h.settled(page, 1);
    expect((await h.panes(page))[0].chips.map(c => c.name)).toEqual(['VB']);
    late.release(); await page.waitForTimeout(400); await h.frame(page);
    const [pane] = await h.panes(page);
    expect(pane.chips.map(c => c.name)).toEqual(['VB']); expect(pane.traces.map(t => t.meta)).toEqual([ref(d.a, 'VB')]);
    expect(await page.evaluate(() => wwCcDraftWorkspace.session.occurrences.map(o => o.channelRef.channel_name))).toEqual(['VB']);
    // The configuration is untouched by retrieval; re-adding VA after its (abandoned) request asks again, VB is retained.
    await h.pick(page, h.raw(d.a, 'VA')); await h.settled(page, 1);
    const requested = waveforms.map(r => r.channel);
    await h.pick(page, h.raw(d.a, 'VB')); await h.settled(page, 1);
    expect(waveforms.map(r => r.channel)).toEqual(requested); // VB's arrays were retained: no new request
    expect(errors).toEqual([]);
});

test('closing the editor, removing a recording or starting a new workspace releases the card without touching the main Waveform', async ({ page }) => {
    const d = await h.setup(page), errors = []; page.on('pageerror', e => errors.push(e.message));
    const before = await mainWorkspace(page), late = gated(page, 'VA');
    await h.open(page, 'reverse_polarity'); await h.pick(page, h.raw(d.a, 'VA')); await expect.poll(() => late.seen.length).toBe(1);
    await h.leave(page); late.release(); await page.waitForTimeout(300);
    expect(await page.locator('#wwCcInputWaveformPanes > *').count()).toBe(0);
    await expect(h.status(page)).toHaveText('Assign an input to inspect its waveform.');
    expect(await page.evaluate(() => wwCcDraftWorkspace.session)).toBeNull();
    expect(await mainWorkspace(page)).toBe(before);
    // Reopening starts empty (no inherited plots, no inherited requests).
    const waveforms = h.trackWaveforms(page);
    await h.open(page, 'reverse_polarity'); await h.frame(page);
    expect(await h.panes(page)).toEqual([]); expect(waveforms).toEqual([]);
    // A recording removed while its input is assigned: the card says so and asks for nothing more.
    await h.pick(page, h.raw(d.a, 'VA')); await h.settled(page, 1);
    const requests = waveforms.length;
    await page.evaluate(id => performRemoveSource(id), d.a);
    await expect.poll(async () => (await h.panes(page))[0]?.chips[0]?.state).toBe('unavailable');
    const [pane] = await h.panes(page);
    expect(pane.chips[0].note).toBe('Channel unavailable'); expect(pane.traces).toEqual([]); expect(pane.status).toBe('No waveform available for the assigned input.');
    expect(waveforms).toHaveLength(requests);
    // New workspace while a request is in flight: the draft is discarded and nothing late is drawn.
    await h.leave(page); await page.evaluate(() => startNewWorkspace()); await page.locator('#newWorkspaceConfirmStartBtn').click();
    await expect(page.locator('#newWorkspaceConfirmOverlay')).toBeHidden();
    expect(await page.locator('#wwCcInputWaveformPanes > *').count()).toBe(0); expect(errors).toEqual([]);
});

test('presentation-only changes never request data: theme, resize, search, filter, validation and settings', async ({ page }) => {
    const d = await h.setup(page); const waveforms = h.trackWaveforms(page);
    await h.open(page, 'multiply_constant'); await h.pick(page, h.raw(d.a, 'VA')); await h.settled(page, 1);
    expect(waveforms).toHaveLength(1);
    const colours = (await h.panes(page))[0].traces[0].color, backgrounds = [];
    for (const theme of ['dark', 'light', 'dark']) {
        const paints = (await h.counters(page)).paints;
        await page.evaluate(t => PowerwaveTheme.setTheme(t), theme); await h.frame(page);
        await expect.poll(async () => (await h.counters(page)).paints).toBeGreaterThan(paints);
        backgrounds.push(await page.evaluate(() => document.querySelector('#wwCcInputWaveformPanes .ww-cc-iw-chart')._fullLayout.paper_bgcolor));
    }
    expect(backgrounds[0]).not.toBe(backgrounds[1]); expect(backgrounds[0]).toBe(backgrounds[2]);
    expect((await h.panes(page))[0].traces[0].color).toBe(colours);
    const widthBefore = (await h.panes(page))[0].width;
    await page.setViewportSize({ width: 1700, height: 900 }); await h.frame(page);
    await expect.poll(async () => (await h.panes(page))[0].width).not.toBe(widthBefore);
    await page.locator('#wwCcAvailableSearch').fill('V'); await page.locator('#wwCcAvailableOrigin').selectOption('raw'); await h.frame(page);
    await page.locator('#wwCcSettings input').first().fill('2.5'); await expect(h.validation.chip(page)).toHaveText(/Configuration valid|Further checks required|Validating/);
    await h.frame(page); await page.waitForTimeout(700);
    expect(waveforms).toHaveLength(1);
});

test('a timing-context change (projected, presentation-only) moves an input to its own pane and re-requests it; real independent recordings are in the operations spec', async ({ page }) => {
    const d = await h.setup(page); const waveforms = h.trackWaveforms(page);
    await h.open(page, 'addition'); await h.pick(page, h.raw(d.a, 'VA')); await h.pick(page, h.raw(d.b, 'VA'));
    // Explicitly projected timing context (presentation-only, not engineering evidence): the second recording is placed in another time group.
    await page.evaluate(b => { ww.timeGroupBySourceId.set(b, 'projected-other-group'); document.dispatchEvent(new CustomEvent('ww-waveform-context-change', { detail: { reason: 'groups' } })); }, d.b);
    await h.settled(page, 2);
    await expect(page.locator('#wwCcInputWaveformNote')).toHaveText('These inputs are on different time bases and are not time-aligned.');
    const rows = await h.panes(page); expect(rows.every(p => p.traces.length === 1 && p.state === 'available')).toBe(true);
    // Timing evidence changed, so both arrays were asked for again (their time base is part of what was drawn): never fewer than the distinct signals.
    expect(waveforms.length).toBeGreaterThanOrEqual(2);
});

test('a retained result with incompatible timing is reported for that input only and nothing is substituted', async ({ page }) => {
    const d = await h.setup(page);
    await h.open(page, 'addition'); await h.pick(page, h.raw(d.a, 'VA'));
    await page.route(new RegExp('/calculated-channels/' + d.calc.id + '/waveform'), route => route.fulfill({ status: 400, contentType: 'application/json',
        body: JSON.stringify({ detail: { code: 'incompatible_time_base', message: 'This retained result has an incompatible input time base.' } }) })); // injected transport answer
    await page.evaluate(id => { const calc = ww.calculatedChannels.get(id); wwSignalCataloguePublish({ type: 'updated', origin: 'calculated', keys: ['calculated:' + id] }); return calc.id; }, d.calc.id);
    await h.pick(page, 'calculated:' + d.calc.id); await h.settled(page, 2);
    const rows = await h.panes(page), failed = rows.flatMap(p => p.chips).find(c => c.state === 'error');
    expect(failed.note).toBe('This retained result has an incompatible input time base.');
    expect(rows.flatMap(p => p.traces).map(t => t.meta)).toEqual([ref(d.a, 'VA')]); // the other input is still drawn, untouched
});

test('Line-to-Line: plots the applied context inputs by role, follows the output, and keeps historical inputs until they are updated', async ({ page }) => {
    const d = await ctx.setup(page, { abc: true }), waveforms = h.trackWaveforms(page), own = async () => (await h.counters(page)).requests;
    await ctx.open(page); await ctx.ready(page);
    await expect(h.status(page)).toHaveText('Select an Engineering Context to inspect its inputs.'); expect(waveforms).toEqual([]);
    const target = ctx.byName(d, 'KPDN1'); await ctx.select(page, target); await h.settled(page, 1);
    let [pane] = await h.panes(page);
    expect(pane.traces).toHaveLength(3); expect(pane.chips.map(c => c.tag)).toEqual(['VR', 'VY', 'VB']); // the context's own R/Y/B convention
    expect(pane.chips.map(c => c.name)).toEqual(['KPDN1_VR', 'KPDN1_VY', 'KPDN1_VB']);
    await expectTrueSubscripts(page.locator('#wwCcInputWaveformPanes .ww-cc-iw-tag .ww-electrical-symbol'), 3);
    expect(await own()).toBe(3); expect(waveforms.filter(r => r.start === null).every(r => r.unitMode === 'engineering' && r.representation === null)).toBe(true);
    await page.locator(ctx.output).selectOption('AB'); await h.frame(page); await h.settled(page, 1);
    [pane] = await h.panes(page); expect(pane.chips.map(c => c.tag)).toEqual(['VR', 'VY']);
    await page.locator(ctx.output).selectOption('all_three'); await h.frame(page); await h.settled(page, 1);
    expect((await h.panes(page))[0].traces).toHaveLength(3); expect(await own()).toBe(3); // no request: unchanged references were retained
    // Evidence changes (a member's phase is corrected): the applied inputs stay plotted until "Use updated inputs".
    const context = d.contexts.find(c => c.id === target.engineering_context_id);
    const member = context.members.find(m => m.channel_ref.channel_name === 'KPDN1_VY');
    expect((await page.request.patch(d.prefix + '/engineering-contexts/' + context.id + '/member-phase', { data: { channel_ref: member.channel_ref, phase: 'A' } })).status()).toBe(200);
    await page.evaluate(async prefix => wwAnalysisPublishContexts(await (await fetch(prefix + '/engineering-contexts')).json()), d.prefix); await ctx.ready(page);
    expect((await ctx.session(page)).context.status).toBe('review');
    expect((await h.panes(page))[0].chips.map(c => c.name)).toEqual(['KPDN1_VR', 'KPDN1_VY', 'KPDN1_VB']); expect(await page.locator('#wwCcInputWaveforms').getAttribute('data-historical')).toBe('true');
    await page.locator('#wwCcContextAdopt').click(); await h.frame(page); await h.settled(page, 1);
    // Whatever the corrected evidence resolved, the plotted inputs are exactly the context's now-applied references (no name inference).
    const applied = await page.evaluate(() => wwCcDraftWorkspace.inspectContextInputs(wwCcDraftWorkspace.session.sessionId).roles.filter(r => r.channelRef).map(r => r.channelRef.channel_name));
    expect(applied.length).toBeLessThan(3);
    expect((await h.panes(page)).flatMap(p => p.chips.map(c => c.name))).toEqual(applied);
    expect(await own()).toBe(3);
    expect(await page.locator('#wwCcInputWaveforms').getAttribute('data-historical')).toBe('false');
});

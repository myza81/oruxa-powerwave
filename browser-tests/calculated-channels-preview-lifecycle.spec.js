// Slice 2E: the Preview lifecycle. Explicit action only; binding to the current configuration; invalidation on every material change;
// stale and overlapping replies; presentation-only changes; recording removal, workspace change and editor exit; and cleanup.
const { test, expect } = require('./support/test');
const h = require('./support/calculated_channels_preview');
const ctx = require('./support/calculated_channels_context');
test.setTimeout(150000);

// Holds every preview request until released (or fails it on demand), so an in-flight request can be overtaken.
const gated = page => {
    let release; const gate = new Promise(resolve => { release = resolve; });
    const seen = [];
    page.route(/\/calculated-channels\/preview$/, async route => {
        seen.push(route.request().postDataJSON()); await gate;
        try { await route.continue(); } catch (error) { /* the page already abandoned this request */ }
    });
    return { release, seen };
};
const mainWorkspace = page => page.evaluate(() => JSON.stringify({ panels: ww.panels.length, displayed: [...ww.displayed.keys()], viewport: ww.viewport, calculated: [...ww.calculatedChannels.keys()] }));
async function unary(page, operation = 'multiply_constant') {
    const d = await h.setup(page);
    await h.open(page, operation); await h.pick(page, h.raw(d.a, 'VA'));
    if (operation === 'multiply_constant') await page.locator('#wwCcSettingConstant').fill('2');
    await h.whenValidated(page);
    return d;
}

test('Preview is an explicit action: configuring, validating and acknowledging never calculate anything', async ({ page }) => {
    const calls = h.trackPreviews(page); await unary(page); await page.waitForTimeout(600);
    expect(calls).toEqual([]);
    expect((await h.snapshot(page)).stats.requests).toBe(0);
    await expect(page.locator(h.run)).toBeEnabled();
});

test('a material change discards the result at once and never presents it as the current configuration; the new one needs an explicit Preview', async ({ page }) => {
    const calls = h.trackPreviews(page); await unary(page);
    await h.preview(page);
    expect(calls).toHaveLength(1);
    const first = (await h.plot(page)).traces[0].y[10];
    await page.locator('#wwCcSettingConstant').fill('3'); await h.frame(page);
    // At once (before the validation answers): no plot, a clear instruction, and nothing was requested on its own.
    expect(await h.plot(page)).toBeNull();
    const s = await h.snapshot(page); expect(s.state).toBe('stale'); expect(s.current).toBeNull();
    await expect(page.locator(h.statusNode)).toHaveText('The configuration changed. Preview again to update.');
    await h.whenValidated(page); await page.waitForTimeout(500);
    expect(calls).toHaveLength(1);
    await h.preview(page);
    expect(calls).toHaveLength(2);
    expect(calls[1].body.parameters.constant).toBe(3);
    expect((await h.plot(page)).traces[0].y[10]).toBeCloseTo(first * 1.5, 6);       // 3 x vs 2 x: a different result, not the earlier one
    // Every kind of material change invalidates: a setting (above), the missing-sample handling, and the input itself.
    await page.locator('#wwCcNullDetails summary').click();
    await page.locator('#wwCcSettingNullPolicy').selectOption({ index: 1 }); await h.frame(page);
    expect((await h.snapshot(page)).state).toBe('stale'); expect((await h.snapshot(page)).current).toBeNull();
    await h.whenValidated(page); await h.preview(page);
    expect(calls[calls.length - 1].body.null_policy).not.toBe('propagate_null');
    await page.locator('[data-operand-action="remove"]').click(); await h.frame(page);
    expect((await h.snapshot(page)).current).toBeNull();
});

test('only a material change invalidates: theme, resize, search, filter, scrolling and focus keep the result and ask for nothing', async ({ page }) => {
    const calls = h.trackPreviews(page); await unary(page);
    await h.preview(page);
    const paints = (await h.snapshot(page)).stats.paints, key = (await h.snapshot(page)).current.key;
    const colours = (await h.plot(page)).traces[0].color;
    for (const theme of ['dark', 'light', 'dark']) { await page.evaluate(t => PowerwaveTheme.setTheme(t), theme); await h.frame(page); }
    await expect.poll(async () => (await h.snapshot(page)).stats.paints).toBeGreaterThan(paints);          // redrawn in the new theme ...
    expect((await h.plot(page)).traces[0].color).toBe(colours);
    const widthBefore = (await h.plot(page)).width;
    await page.setViewportSize({ width: 1700, height: 900 }); await h.frame(page);
    await expect.poll(async () => (await h.plot(page)).width).not.toBe(widthBefore);
    await page.locator('#wwCcAvailableSearch').fill('V'); await page.locator('#wwCcAvailableOrigin').selectOption('raw'); await h.frame(page);
    await page.locator('#wwCcEditorInspection').evaluate(n => { n.scrollTop = 10; }); await page.locator('#wwCcEditorGrid').focus().catch(() => {});
    await page.waitForTimeout(700);
    const s = await h.snapshot(page);
    expect(s.state).toBe('ready'); expect(s.current.key).toBe(key); expect(s.stats.requests).toBe(1); expect(s.stats.invalidated).toBe(0);   // ... but never recalculated
    expect(calls).toHaveLength(1);
});

test('a reply that arrives after the configuration moved on is discarded; the request it belonged to is superseded', async ({ page }) => {
    const hold = gated(page), errors = []; page.on('pageerror', e => errors.push(e.message));
    await unary(page);
    await page.locator(h.run).click(); await expect.poll(() => hold.seen.length).toBe(1);
    const running = await h.snapshot(page);
    expect(running.state).toBe('running'); expect(running.run).toMatchObject({ disabled: true, text: 'Calculating…' });
    await expect(page.locator(h.statusNode)).toHaveText('Calculating…');
    await page.locator('#wwCcSettingConstant').fill('7'); await h.frame(page);
    expect((await h.snapshot(page)).state).toBe('stale');
    hold.release(); await page.waitForTimeout(500); await h.frame(page);
    expect(await h.plot(page)).toBeNull(); expect((await h.snapshot(page)).current).toBeNull();      // the late reply for constant 2 is never drawn
    expect((await h.snapshot(page)).stats.discarded + (await h.snapshot(page)).stats.aborted).toBeGreaterThan(0);
    await h.whenValidated(page); await h.preview(page);
    expect((await h.plot(page)).traces).toHaveLength(1); expect(errors).toEqual([]);
});

test('repeating Preview for an unchanged configuration is not offered: no duplicate equivalent request', async ({ page }) => {
    const calls = h.trackPreviews(page); await unary(page); await h.preview(page);
    await expect(page.locator(h.run)).toBeDisabled();
    expect((await h.snapshot(page)).run.title).toBe('The preview is current');
    await page.locator(h.run).click({ force: true }).catch(() => {}); await h.frame(page); await page.waitForTimeout(300);
    expect(calls).toHaveLength(1);
});

test('blocked, incomplete and unconfirmed configurations cannot be previewed, in the engineer\'s own words', async ({ page }) => {
    const d = await h.setup(page), calls = h.trackPreviews(page);
    await h.open(page, 'addition');
    await h.pick(page, h.raw(d.a, 'VA')); await h.frame(page);
    await expect(page.locator(h.run)).toBeDisabled(); await expect(page.locator(h.statusNode)).toHaveText('Complete the configuration to preview.');
    await h.pick(page, h.raw(d.a, 'IA')); await h.whenValidated(page);                                  // Voltage + Current: incompatible units
    await expect(page.locator('#wwCcValidationChip')).toHaveText('Blocked');
    await expect(page.locator(h.run)).toBeDisabled(); await expect(page.locator(h.statusNode)).toHaveText('Resolve the items to review to preview.');
    await page.locator(h.run).click({ force: true }).catch(() => {}); await h.frame(page);
    expect(calls).toEqual([]);
});

test('a required acknowledgement gates Preview until it is given for the current evidence, and withdrawing it discards the result', async ({ page }) => {
    const calls = h.trackPreviews(page);
    const source = await h.validation.setupGeneric(page);                                                // names carry no phase or voltage-reference evidence
    await h.three.open(page, 'three_phase_active_power');
    const names = ['CH1', 'CH2', 'CH3', 'CH4', 'CH5', 'CH6'];
    for (const [i, role] of h.three.roleIds.entries()) await h.three.assign(page, role, h.three.raw(source, names[i]));
    await h.whenValidated(page);
    await expect(page.locator('#wwCcValidationChip')).toHaveText('Confirmation required');
    await expect(page.locator(h.run)).toBeDisabled(); await expect(page.locator(h.statusNode)).toHaveText('Confirm the items to review to preview.');
    const ids = await page.locator('#wwCcFindingsList [data-ack-id]').evaluateAll(nodes => nodes.map(n => n.dataset.ackId));
    expect(ids.length).toBeGreaterThan(0);
    for (const id of ids) { await page.locator('#wwCcFindingsList [data-ack-id="' + id + '"]').check(); await h.whenValidated(page); }
    await expect(page.locator(h.run)).toBeEnabled();
    await h.preview(page);
    expect(calls[0].body.acknowledgements.map(a => a.id).sort()).toEqual([...ids].sort());           // the backend's own digests, never a client flag
    expect(calls[0].body.acknowledgements.every(a => a.digest.length === 64)).toBe(true);
    await page.locator('#wwCcFindingsList [data-ack-id="' + ids[0] + '"]').uncheck(); await h.frame(page);
    expect(await h.plot(page)).toBeNull(); expect((await h.snapshot(page)).state).toBe('stale');
    await h.whenValidated(page); await expect(page.locator(h.run)).toBeDisabled();
});

test('a failed or unreachable preview is reported as such, keeps the configuration valid and recovers on the next explicit Preview', async ({ page }) => {
    await unary(page);
    let fail = true;
    await page.route(/\/calculated-channels\/preview$/, async route => { if (fail) await route.abort('failed'); else await route.continue(); });
    await page.locator(h.run).click(); await h.frame(page);
    await expect(page.locator(h.statusNode)).toHaveText('The preview could not be reached. Try again.');
    expect((await h.snapshot(page)).state).toBe('error'); await expect(page.locator('#wwCcValidationChip')).toHaveText('Configuration valid');
    await expect(page.locator(h.run)).toBeEnabled();
    fail = false; await h.preview(page);
    expect((await h.snapshot(page)).state).toBe('ready'); expect((await h.plot(page)).traces).toHaveLength(1);
});

test('the backend refusing a configuration it no longer accepts is shown and re-asks the validation', async ({ page }) => {
    await unary(page);
    await page.route(/\/calculated-channels\/preview$/, route => route.fulfill({ status: 409, contentType: 'application/json',
        body: JSON.stringify({ detail: { code: 'preview_configuration_changed', message: 'The configuration or its evidence changed since it was validated. Review it, then preview again.' } }) }));
    const asked = h.trackPreviews(page); const preflights = []; page.on('request', r => { if (r.url().endsWith('/preflight')) preflights.push(1); });
    await page.locator(h.run).click(); await h.frame(page);
    await expect(page.locator(h.statusNode)).toContainText('changed since it was validated');
    expect((await h.snapshot(page)).state).toBe('refused'); expect(asked).toHaveLength(1);
    await expect.poll(() => preflights.length).toBeGreaterThan(0);
});

test('closing the editor, removing a recording or starting a new workspace releases the preview without touching the main Waveform', async ({ page }) => {
    const errors = []; page.on('pageerror', e => errors.push(e.message));
    const d = await unary(page, 'reverse_polarity'), before = await mainWorkspace(page);
    await h.preview(page);
    await h.leave(page);
    expect(await page.locator('#wwCcEditorPreviewPanes > *').count()).toBe(0);                       // no plot, no chart left behind
    expect(await page.evaluate(() => document.querySelectorAll('#wwCcEditorPreviewPanes .js-plotly-plot').length)).toBe(0);
    expect(await mainWorkspace(page)).toBe(before);
    expect(await page.evaluate(() => wwCcDraftWorkspace.session)).toBeNull();
    // Reopening starts empty: nothing inherited, nothing requested.
    const calls = h.trackPreviews(page), requested = (await h.snapshot(page)).stats.requests;
    await h.open(page, 'reverse_polarity'); await h.frame(page);
    expect(await h.plot(page)).toBeNull(); expect((await h.snapshot(page)).stats.requests).toBe(requested); expect(calls).toEqual([]);
    await expect(page.locator(h.run)).toBeDisabled();
    // A recording removed after the preview was calculated: the result is discarded immediately.
    await h.pick(page, h.raw(d.a, 'VA')); await h.whenValidated(page); await h.preview(page);
    await page.evaluate(id => performRemoveSource(id), d.a);
    await expect.poll(async () => (await h.snapshot(page)).current).toBeNull();
    expect(await h.plot(page)).toBeNull(); await expect(page.locator(h.run)).toBeDisabled();
    // A new workspace releases it as well.
    await h.leave(page); await page.evaluate(() => startNewWorkspace()); await page.locator('#newWorkspaceConfirmStartBtn').click();
    await expect(page.locator('#newWorkspaceConfirmOverlay')).toBeHidden();
    expect(await page.locator('#wwCcEditorPreviewPanes > *').count()).toBe(0); expect(errors).toEqual([]);
});

test('a preview in flight when the editor closes is released: nothing is drawn afterwards', async ({ page }) => {
    const hold = gated(page), errors = []; page.on('pageerror', e => errors.push(e.message));
    await unary(page, 'reverse_polarity');
    await page.locator(h.run).click(); await expect.poll(() => hold.seen.length).toBe(1);
    await h.leave(page); hold.release(); await page.waitForTimeout(400);
    expect(await page.locator('#wwCcEditorPreviewPanes > *').count()).toBe(0); expect(errors).toEqual([]);
});

test('Line-to-Line: historical inputs cannot be previewed until they are updated, and the preview follows the applied output', async ({ page }) => {
    const calls = h.trackPreviews(page);
    const d = await ctx.setup(page, { abc: true });
    await ctx.open(page); await ctx.ready(page);
    const target = ctx.byName(d, 'KPDN1'); await ctx.select(page, target);
    await expect(page.locator(h.run)).toBeEnabled();
    await h.preview(page);
    expect(calls).toHaveLength(1);
    const context = d.contexts.find(c => c.id === target.engineering_context_id);
    const member = context.members.find(m => m.channel_ref.channel_name === 'KPDN1_VY');
    expect((await page.request.patch(d.prefix + '/engineering-contexts/' + context.id + '/member-phase', { data: { channel_ref: member.channel_ref, phase: 'A' } })).status()).toBe(200);
    await page.evaluate(async prefix => wwAnalysisPublishContexts(await (await fetch(prefix + '/engineering-contexts')).json()), d.prefix); await ctx.ready(page);
    expect((await ctx.session(page)).context.status).toBe('review');
    // The evidence changed: the result no longer belongs to the configuration and the historical inputs cannot be previewed.
    expect(await h.plot(page)).toBeNull(); await expect(page.locator(h.run)).toBeDisabled();
    await expect(page.locator(h.statusNode)).toHaveText('Use the updated inputs to preview.');
    await page.locator('#wwCcContextAdopt').click(); await h.frame(page);
    expect(calls).toHaveLength(1);
});

test('a zoom still in flight when the view is reset never installs the old range: the full extent stays', async ({ page }) => {
    const { syntheticComtrade } = require('./support/synthetic_comtrade');
    const { routeConfig } = require('./support/relay_import_helpers');
    await page.setViewportSize({ width: 1440, height: 900 });
    await routeConfig(page); await page.goto('/index.html?ccEditor=foundation');
    const { cfg, dat } = syntheticComtrade({ station: 'LONG', startClock: '10:00:00.000000', rateHz: 5000, durationS: 6, channels: [{ name: 'VA', unit: 'kV', phase: 'A', amplitude: 110, frequencyHz: 50 }] });
    await page.locator('#wwRdUploadBtn').click();
    await page.locator('#uploadModalFile_0').setInputFiles({ name: 'long.cfg', mimeType: 'application/octet-stream', buffer: cfg });
    await page.locator('#uploadModalFile_1').setInputFiles({ name: 'long.dat', mimeType: 'application/octet-stream', buffer: dat });
    await page.locator('#uploadModalSubmitBtn').click(); await expect(page.locator('#uploadModalOverlay')).toBeHidden();
    const a = await page.evaluate(() => [...ww.sourceChannelsData.keys()][0]);
    await page.locator('#mainNavCalculatedChannelsBtn').click();
    await h.open(page, 'reverse_polarity'); await h.pick(page, h.raw(a, 'VA')); await h.whenValidated(page); await h.preview(page);
    const fullPoints = (await h.plot(page)).traces[0].points;
    expect(fullPoints).toBeGreaterThan(1001);
    // Hold only the ZOOM request (the one with a range), zoom, reset while it is in flight, then let it answer.
    let release; const gate = new Promise(resolve => { release = resolve; }); let held = 0;
    await page.route(/\/calculated-channels\/preview$/, async route => {
        if (route.request().postDataJSON().start_time === undefined) { await route.continue(); return; }
        held++; await gate; try { await route.continue(); } catch (error) { /* abandoned by the page */ }
    });
    await page.evaluate(() => Plotly.relayout(document.querySelector('#wwCcEditorPreviewPanes .ww-cc-iw-chart'), { 'xaxis.range[0]': 1, 'xaxis.range[1]': 1.2 }));
    await expect.poll(() => held).toBe(1);
    await page.locator('#wwCcEditorPreviewPanes .ww-cc-iw-plot').first().dblclick();                    // reset while the zoom is still in flight
    release(); await page.waitForTimeout(600); await h.frame(page);
    const s = await h.snapshot(page);
    expect(s.state).toBe('ready'); expect(s.current.range).toBe('full');                                   // never the zoomed range of a reset view
    await expect.poll(async () => (await h.plot(page)).traces[0].points).toBe(fullPoints);
    // Further resets and a later zoom still work.
    await page.evaluate(() => Plotly.relayout(document.querySelector('#wwCcEditorPreviewPanes .ww-cc-iw-chart'), { 'xaxis.range[0]': 2, 'xaxis.range[1]': 2.2 }));
    await expect.poll(async () => (await h.plot(page)).traces[0].points).toBe(1001);
});

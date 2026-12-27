// Slice 2E: the Calculated Waveform Preview card in Light and Dark, desktop and stacked layouts, and the accepted card geometry it must not change.
const { test, expect } = require('./support/test');
const h = require('./support/calculated_channels_preview');
const ctx = require('./support/calculated_channels_context');
const { expectTrueSubscripts } = require('./support/electrical_notation_helpers');
test.setTimeout(240000);

const cards = ['wwCcEditorChannelsCard', 'wwCcEditorConfigurationCard', 'wwCcEditorInputCard', 'wwCcEditorPreviewCard'];
const geometry = page => page.evaluate(ids => ({
    cards: ids.map(id => { const r = document.getElementById(id).getBoundingClientRect(); return [Math.round(r.left), Math.round(r.top), Math.round(r.width), Math.round(r.height)]; }),
    stacked: document.getElementById('wwCcEditorGrid').dataset.stacked,
    body: (() => { const b = document.getElementById('wwCcEditorPreview'), r = b.getBoundingClientRect(), card = document.getElementById('wwCcEditorPreviewCard').getBoundingClientRect();
        return { insideCard: r.left >= card.left - 0.5 && r.right <= card.right + 0.5 && r.bottom <= card.bottom + 0.5 && r.top >= card.top - 0.5, overflowX: b.scrollWidth > b.clientWidth + 1 }; })(),
}), cards);

for (const theme of ['light', 'dark']) {
    test(`${theme}: states and representative operations keep the accepted card geometry`, async ({ page }, testInfo) => {
        await page.addInitScript(t => localStorage.setItem('powerwave.theme', t), theme);
        await page.setViewportSize({ width: 1440, height: 900 });
        const d = await h.setup(page);
        await h.open(page, 'multiply_constant'); await h.frame(page);
        const empty = await geometry(page);
        await expect(page.locator(h.run)).toBeDisabled();
        await h.capture(page, 'unavailable-' + theme, testInfo);
        await h.pick(page, h.raw(d.a, 'VA')); await page.locator('#wwCcSettingConstant').fill('2'); await h.whenValidated(page);
        await expect(page.locator(h.statusNode)).toHaveText('Select Preview to calculate the result.');
        await h.capture(page, 'ready-to-preview-' + theme, testInfo);
        await h.preview(page);
        const unary = await geometry(page);
        expect(unary.cards).toEqual(empty.cards); expect(unary.body.insideCard).toBe(true); expect(unary.body.overflowX).toBe(false);
        const shown = await h.plot(page); expect(shown.caption).toBe('Voltage · kV'); expect(shown.fitted).toBe(true);
        await h.capture(page, 'unary-result-' + theme, testInfo);
        await page.locator('#wwCcSettingConstant').fill('3'); await h.frame(page);
        await expect(page.locator(h.statusNode)).toHaveText('The configuration changed. Preview again to update.');
        await h.capture(page, 'stale-' + theme, testInfo);
        await h.leave(page);
        await h.open(page, 'addition');
        for (const name of ['VA', 'VB', 'VA']) await h.pick(page, h.raw(d.a, name));
        await h.whenValidated(page); await h.preview(page); await h.capture(page, 'addition-' + theme, testInfo); await h.leave(page);
        await h.open(page, 'rms'); await h.pick(page, h.raw(d.a, 'VA')); await h.whenValidated(page); await h.preview(page); await h.capture(page, 'rms-' + theme, testInfo); await h.leave(page);
        await h.open(page, 'active_power'); await h.assign(page, 'voltage', h.raw(d.a, 'VA')); await h.assign(page, 'current', h.raw(d.a, 'IA')); await h.whenValidated(page);
        await h.preview(page);
        const power = await geometry(page);
        expect(power.cards).toEqual(empty.cards); expect(power.body.insideCard).toBe(true); expect(power.body.overflowX).toBe(false);
        expect((await h.plot(page)).caption).toMatch(/^Power · /);
        // A power that is constant to a part in 10^10 is drawn as the flat line it is (display scaling only), with readable axis labels.
        const axis = await page.evaluate(() => { const l = document.querySelector('#wwCcEditorPreviewPanes .ww-cc-iw-chart')._fullLayout.yaxis; return { range: l.range, ticks: l._vals.map(v => v.text) }; });
        expect(axis.range[1] - axis.range[0]).toBeGreaterThan(1e-4 * Math.abs(axis.range[0])); expect(axis.ticks.every(text => text.length <= 8)).toBe(true);
        await h.capture(page, 'single-phase-power-' + theme, testInfo);
    });

    test(`${theme}: Line-to-Line All Three and the stacked and narrow layouts`, async ({ page }, testInfo) => {
        await page.addInitScript(t => localStorage.setItem('powerwave.theme', t), theme);
        await page.setViewportSize({ width: 1440, height: 900 });
        const d = await ctx.setup(page); await ctx.open(page);
        await ctx.select(page, { engineering_context_id: d.response.find(c => c.outputs.all_three.available).engineering_context_id }); await ctx.ready(page);
        await h.preview(page);
        const wide = await geometry(page);
        expect(wide.stacked).toBe('false'); expect(wide.body.insideCard).toBe(true); expect(wide.body.overflowX).toBe(false);
        const shown = await h.plot(page); expect(shown.traces).toHaveLength(3); expect(shown.fitted).toBe(true);
        await expectTrueSubscripts(page.locator('#wwCcEditorPreviewPanes .ww-cc-iw-name .ww-electrical-symbol'), 3);       // V<sub>RY</sub> ... through the shared formatter
        await h.capture(page, 'line-to-line-all-three-' + theme, testInfo);
        // Stacked layout: the card keeps its fixed basis; its content scrolls inside it and never leaves it.
        await page.setViewportSize({ width: 640, height: 800 }); await h.frame(page); await h.frame(page);
        await expect.poll(async () => (await geometry(page)).stacked).toBe('true');
        const stacked = await geometry(page);
        expect(stacked.body.insideCard).toBe(true); expect(stacked.body.overflowX).toBe(false);
        await expect.poll(() => h.plot(page).then(p => p.fitted)).toBe(true);
        await h.capture(page, 'line-to-line-stacked-' + theme, testInfo);
        await page.setViewportSize({ width: 1100, height: 800 }); await h.frame(page); await h.frame(page);
        expect((await geometry(page)).body.insideCard).toBe(true);
        await expect.poll(() => h.plot(page).then(p => p.fitted)).toBe(true);
        await h.capture(page, 'line-to-line-1100-' + theme, testInfo);
        await h.leave(page);
    });

    test(`${theme}: three-phase power result`, async ({ page }, testInfo) => {
        await page.addInitScript(t => localStorage.setItem('powerwave.theme', t), theme);
        await page.setViewportSize({ width: 1440, height: 900 });
        const d = await h.three.setup(page); await h.three.open(page, 'three_phase_active_power');
        const names = h.three.names('FIRST BAY');
        for (const [i, role] of h.three.roleIds.entries()) await h.three.assign(page, role, h.three.raw(d.a, names[i]));
        await h.whenValidated(page);
        for (const id of await page.locator('#wwCcFindingsList [data-ack-id]').evaluateAll(n => n.map(x => x.dataset.ackId))) { await page.locator('#wwCcFindingsList [data-ack-id="' + id + '"]').check(); await h.whenValidated(page); }
        await h.preview(page);
        const geo = await geometry(page);
        expect(geo.body.insideCard).toBe(true); expect(geo.body.overflowX).toBe(false);
        expect((await h.plot(page)).caption).toMatch(/^Power · /); expect((await h.plot(page)).fitted).toBe(true);
        await h.capture(page, 'three-phase-power-' + theme, testInfo);
    });

    test(`${theme}: a calculation that cannot complete is shown as a calculation error, distinct from the configuration status`, async ({ page }, testInfo) => {
        await page.addInitScript(t => localStorage.setItem('powerwave.theme', t), theme);
        await page.setViewportSize({ width: 1440, height: 900 });
        const d = await h.validation.populate(page);
        await h.validation.openAvailable(page, 'rocof'); await h.pick(page, h.raw(d.a, 'FREQ'));
        await page.route(/\/calculated-channels\/preview$/, route => route.fulfill({ status: 400, contentType: 'application/json',
            body: JSON.stringify({ detail: { code: 'rocof_insufficient_data', message: 'No ROCOF could be calculated: no complete centered 500 ms window fits inside a continuous run of valid samples. Use a shorter window, or check the input for gaps.' } }) }));
        await h.whenValidated(page);
        await page.locator(h.run).click(); await h.frame(page);
        await expect(page.locator(h.statusNode)).toContainText('No ROCOF could be calculated');
        expect(await page.locator('#wwCcValidationChip').textContent()).not.toBe('Blocked');                         // configuration validation and calculation are different things
        await h.capture(page, 'calculation-error-' + theme, testInfo);
    });
}

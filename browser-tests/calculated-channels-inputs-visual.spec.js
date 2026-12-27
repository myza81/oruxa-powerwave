// Slice 2D: the Input Waveforms card in Light and Dark, desktop and stacked layouts, and the accepted card geometry it must not change.
const { test, expect } = require('./support/test');
const h = require('./support/calculated_channels_inputs');
const ctx = require('./support/calculated_channels_context');
test.setTimeout(180000);

const cards = ['wwCcEditorChannelsCard', 'wwCcEditorConfigurationCard', 'wwCcEditorInputCard', 'wwCcEditorPreviewCard'];
const geometry = page => page.evaluate(ids => ({
    cards: ids.map(id => { const r = document.getElementById(id).getBoundingClientRect(); return [Math.round(r.left), Math.round(r.top), Math.round(r.width), Math.round(r.height)]; }),
    stacked: document.getElementById('wwCcEditorGrid').dataset.stacked,
    body: (() => { const b = document.getElementById('wwCcInputWaveforms'), r = b.getBoundingClientRect(), card = document.getElementById('wwCcEditorInputCard').getBoundingClientRect();
        return { insideCard: r.left >= card.left - 0.5 && r.right <= card.right + 0.5 && r.bottom <= card.bottom + 0.5 && r.top >= card.top - 0.5, overflowX: b.scrollWidth > b.clientWidth + 1 }; })(),
    panes: [...document.querySelectorAll('.ww-cc-iw-pane')].map(p => Math.round(p.getBoundingClientRect().height))
}), cards);

async function threePhase(page) {
    const d = await h.three.setup(page); await h.three.open(page);
    const names = h.three.names('FIRST BAY');
    const roles = ['pair1_voltage', 'pair1_current', 'pair2_voltage', 'pair2_current', 'pair3_voltage', 'pair3_current'];
    for (const [i, role] of roles.entries()) await h.three.assign(page, role, h.three.raw(d.a, names[i]));
    await h.settled(page, 2);
}

for (const theme of ['light', 'dark']) {
    test(`${theme}: representative operations keep the accepted card geometry and show the actual inputs`, async ({ page }, testInfo) => {
        await page.addInitScript(t => localStorage.setItem('powerwave.theme', t), theme);
        await page.setViewportSize({ width: 1440, height: 900 });
        const d = await h.setup(page);
        await h.open(page, 'reverse_polarity'); await h.frame(page);
        const empty = await geometry(page);
        await h.capture(page, 'unary-empty-' + theme, testInfo);
        await h.pick(page, h.raw(d.a, 'VA')); await h.settled(page, 1);
        const unary = await geometry(page);
        expect(unary.cards).toEqual(empty.cards); // no card moved or resized
        expect(unary.body.insideCard).toBe(true); expect(unary.body.overflowX).toBe(false);
        await h.capture(page, 'unary-' + theme, testInfo); await h.leave(page);
        await h.open(page, 'addition');
        for (const name of ['VA', 'VB', 'VA']) await h.pick(page, h.raw(d.a, name));
        await h.settled(page, 1); await h.capture(page, 'addition-' + theme, testInfo); await h.leave(page);
        await h.open(page, 'rms'); await h.pick(page, h.raw(d.a, 'VA')); await h.settled(page, 1); await h.capture(page, 'rms-' + theme, testInfo); await h.leave(page);
        await h.open(page, 'active_power'); await h.assign(page, 'voltage', h.raw(d.a, 'VA')); await h.assign(page, 'current', h.raw(d.a, 'IA')); await h.settled(page, 2);
        const power = await geometry(page);
        expect(power.cards).toEqual(empty.cards); expect(power.body.insideCard).toBe(true); expect(power.body.overflowX).toBe(false);
        expect(power.panes.every(height => height >= 138)).toBe(true); await expect.poll(() => h.fitted(page)).toBe(true);
        await h.capture(page, 'single-phase-power-' + theme, testInfo);
    });

    test(`${theme}: three-phase, ROCOF and Line-to-Line, and the stacked layout`, async ({ page }, testInfo) => {
        await page.addInitScript(t => localStorage.setItem('powerwave.theme', t), theme);
        await page.setViewportSize({ width: 1440, height: 900 });
        await threePhase(page);
        const wide = await geometry(page);
        expect(wide.stacked).toBe('false'); expect(wide.body.insideCard).toBe(true); expect(wide.body.overflowX).toBe(false); expect(wide.panes.length).toBe(2);
        await h.capture(page, 'three-phase-' + theme, testInfo);
        // Stacked layout: the card keeps its fixed basis; its content scrolls inside it and never leaves it.
        await page.setViewportSize({ width: 640, height: 800 }); await h.frame(page); await h.frame(page);
        await expect.poll(async () => (await geometry(page)).stacked).toBe('true');
        const stacked = await geometry(page);
        expect(stacked.body.insideCard).toBe(true); expect(stacked.body.overflowX).toBe(false);
        expect(stacked.cards[2][3]).toBeLessThanOrEqual(400); // the accepted fixed minimum, not grown by two panes (the owner's 2026-12-19 stacked-layout minimum (CALCULATED_CHANNELS_UI_FINAL_COSMETIC_2026-12-19.md, item 2) replaced the earlier 200 / 260 values)
        await h.capture(page, 'three-phase-stacked-' + theme, testInfo);
        await page.setViewportSize({ width: 1100, height: 900 }); await h.frame(page);
        const narrow = await geometry(page); expect(narrow.body.insideCard).toBe(true); expect(narrow.body.overflowX).toBe(false);
        await h.capture(page, 'three-phase-1100-' + theme, testInfo);
    });

    test(`${theme}: Line-to-Line with true subscripts in the legend`, async ({ page }, testInfo) => {
        await page.addInitScript(t => localStorage.setItem('powerwave.theme', t), theme);
        await page.setViewportSize({ width: 1440, height: 900 });
        const d = await ctx.setup(page, { abc: true });
        await ctx.open(page); await ctx.ready(page); await h.frame(page);
        await h.capture(page, 'line-to-line-empty-' + theme, testInfo);
        await ctx.select(page, ctx.byName(d, 'KPDN1')); await h.settled(page, 1);
        const body = (await geometry(page)).body; expect(body.insideCard).toBe(true); expect(body.overflowX).toBe(false);
        await h.capture(page, 'line-to-line-' + theme, testInfo);
    });
}

test('ROCOF input in the stacked-free desktop layout', async ({ page }, testInfo) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    const d = await h.validation.populate(page);
    await h.validation.openAvailable(page, 'rocof'); await h.pick(page, h.raw(d.a, 'FREQ')); await h.settled(page, 1);
    expect((await geometry(page)).body.insideCard).toBe(true);
    await h.capture(page, 'rocof', testInfo);
});

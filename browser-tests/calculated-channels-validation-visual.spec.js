// C3 + 2C Stage 2 (Layout B): the actual accepted card in Light and Dark at the accepted widths, with long formulas and several findings.
// Geometry must not change; nothing may overflow horizontally; the single status stays visible; notation uses the shared formatter.
const { test, expect } = require('./support/test');
const v = require('./support/calculated_channels_validation');
const { evidencePath } = require('./support/evidence_paths');
const { expectTrueSubscripts } = require('./support/electrical_notation_helpers');

const geometry = page => page.evaluate(() => {
    const rect = id => { const r = document.getElementById(id).getBoundingClientRect(); return { x: Math.round(r.x), y: Math.round(r.y), w: Math.round(r.width), h: Math.round(r.height) }; };
    const scroll = document.getElementById('wwCcOperandEditor');
    const formula = document.getElementById('wwCcFormula');
    return { card: rect('wwCcEditorConfigurationCard'), left: rect('wwCcEditorChannelsCard'), right: rect('wwCcEditorInspection'),
        scrollOverflowX: scroll.scrollWidth - scroll.clientWidth, scrollable: scroll.scrollHeight > scroll.clientHeight,
        formulaOverflowX: formula.hidden || !formula.clientWidth ? 0 : formula.scrollWidth - formula.clientWidth, formulaHeight: formula.clientHeight,
        chipVisible: (() => { const c = document.getElementById('wwCcValidationChip').getBoundingClientRect(), k = document.getElementById('wwCcEditorConfigurationCard').getBoundingClientRect();
            return c.top >= k.top && c.bottom <= k.bottom && c.left >= k.left && c.right <= k.right; })() };
});
const shot = async (page, name) => { await v.frame(page); await page.mouse.move(1, 1); await page.screenshot({ path: evidencePath(name + '.png') }); };

for (const theme of ['light', 'dark']) for (const size of [{ width: 1440, height: 1000 }, { width: 1100, height: 760 }]) {
    test(`Layout B card: three-phase confirmation, blocker and long formula (${theme} ${size.width})`, async ({ page }) => {
        test.setTimeout(300000);
        await page.setViewportSize(size);
        await page.addInitScript(t => localStorage.setItem('powerwave.theme', t), theme);
        const source = await v.setupGeneric(page);
        await v.open(page, 'three_phase_active_power');
        await v.frame(page);
        const empty = await geometry(page);

        const roles = ['pair1_voltage', 'pair1_current', 'pair2_voltage', 'pair2_current', 'pair3_voltage', 'pair3_current'];
        for (const [i, role] of roles.entries()) await v.assign(page, role, v.raw(source, ['CH1', 'CH2', 'CH3', 'CH4', 'CH5', 'CH6'][i]));
        await v.settled(page, 'Confirmation required');
        const crowded = await geometry(page);
        // Accepted geometry is preserved: the card and its neighbours keep their size and position; its content scrolls inside it.
        expect(crowded.card).toEqual(empty.card);
        expect(crowded.left).toEqual(empty.left);
        expect(crowded.right).toEqual(empty.right);
        expect(crowded.scrollOverflowX).toBeLessThanOrEqual(0);
        expect(crowded.formulaOverflowX).toBeLessThanOrEqual(0);
        await page.locator('#wwCcValidationChip').scrollIntoViewIfNeeded();   // the single status is reachable in the card's own scroll
        expect((await geometry(page)).chipVisible).toBe(true);
        await shot(page, `three-phase-confirmation-${theme}-${size.width}`);
        await page.locator('#wwCcFindingsList [data-ack-id="voltage_reference"]').check();
        await page.locator('#wwCcFindingsList [data-ack-id="phase_pairing"]').check();
        await v.settled(page, 'Configuration valid');
        await shot(page, `three-phase-valid-${theme}-${size.width}`);
        expect((await geometry(page)).scrollOverflowX).toBeLessThanOrEqual(0);
    });

    test(`Layout B card: blocked input and a long wrapping formula (${theme} ${size.width})`, async ({ page }) => {
        test.setTimeout(300000);
        await page.setViewportSize(size);
        await page.addInitScript(t => localStorage.setItem('powerwave.theme', t), theme);
        const d = await v.populate(page);
        await v.openAvailable(page, 'active_power');
        await v.assign(page, 'voltage', 'calculated:' + d.rms.id);
        await v.assign(page, 'current', v.raw(d.a, 'IA'));
        await v.settled(page, 'Blocked');
        const blocked = await geometry(page);
        expect(blocked.scrollOverflowX).toBeLessThanOrEqual(0);
        await page.locator('#wwCcValidationChip').scrollIntoViewIfNeeded();
        expect((await geometry(page)).chipVisible).toBe(true);
        await shot(page, `blocked-${theme}-${size.width}`);
        await v.leave(page);

        // A long formula with a long alias and repeated occurrences wraps inside the card; it never creates a horizontal scroll.
        await page.evaluate(id => wwSetChannelDisplayName(id, 'VA', 'Feeder 7 busbar voltage, secondary winding, long display name'), d.a);
        await v.openAvailable(page, 'subtraction');
        for (const name of ['VA', 'VB', 'VA', 'VB', 'VA', 'VB']) await v.pick(page, v.raw(d.a, name));
        await v.settled(page, 'Configuration valid');
        const long = await geometry(page);
        expect(long.formulaOverflowX).toBeLessThanOrEqual(0);
        expect(long.scrollOverflowX).toBeLessThanOrEqual(0);
        expect(long.formulaHeight).toBeGreaterThan(40);               // wrapped onto several lines
        await expect(page.locator('#wwCcFormula')).toContainText('Feeder 7 busbar voltage');
        await shot(page, `long-formula-${theme}-${size.width}`);
    });
}

test('notation: a formula that contains a system-named line-to-line channel uses true subscripts through the shared formatter', async ({ page }) => {
    test.setTimeout(240000);
    const d = await v.populate(page);
    await v.openAvailable(page, 'addition');
    await v.pick(page, v.raw(d.a, 'VA'));
    await v.pick(page, 'calculated:' + d.ll.id);
    await expect(page.locator('#wwCcFormula .ww-electrical-symbol').first()).toBeVisible();
    await expectTrueSubscripts(page.locator('#wwCcFormula .ww-electrical-symbol'));
    // Word spacing survives the composed unit (no bare siblings in a flex/grid parent).
    expect(await page.locator('#wwCcFormula').evaluate(node => node.firstElementChild.classList.contains('ww-rich-label'))).toBe(true);
    expect(await page.locator('#wwCcFormula').innerText()).toMatch(/ \+ /);
});

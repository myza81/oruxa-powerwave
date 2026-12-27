const { evidencePath } = require('./support/evidence_paths');
const { installRecordingDetailsStyleProbe } = require('./support/recording_details_style_probe');
const { test, expect } = require('./support/test');
const { setup, open, leave, session, candidates, frame, protection } = require('./support/calculated_channels_power_assignment');
const fs = require('node:fs'), path = require('node:path');


const stage = process.env.PW_CC_DROPDOWN_STAGE || 'after';
const read = control => control.evaluate(e => {
    const s = getComputedStyle(e), r = e.getBoundingClientRect(), label = e.labels?.[0];
    const keys = ['fontSize', 'fontFamily', 'fontWeight', 'lineHeight', 'padding', 'borderWidth', 'borderRadius', 'borderColor', 'outlineWidth', 'outlineStyle', 'outlineColor', 'outlineOffset', 'appearance', 'backgroundImage', 'boxShadow', 'backgroundColor', 'color'];
    return { height: r.height, width: r.width, x: r.x, right: r.right,
        styles: Object.fromEntries(keys.map(k => [k, s[k]])), focusVisible: e.matches(':focus-visible'),
        labelGap: label ? r.top - label.getBoundingClientRect().bottom : null,
        overflow: document.documentElement.scrollWidth - document.documentElement.clientWidth,
        zoom: visualViewport.scale };
});
const cards = page => page.evaluate(() => ['wwCcEditorChannelsCard', 'wwCcEditorConfigurationCard', 'wwCcEditorInputCard', 'wwCcEditorPreviewCard'].map(id => {
    const r = document.getElementById(id).getBoundingClientRect(); return { x: r.x, y: r.y, width: r.width, height: r.height };
}));
const capture = async (page, name) => { await frame(page); await page.mouse.move(1, 1); await page.screenshot({ path: evidencePath(name + '.png') }); };

for (const theme of ['light', 'dark']) test(`compact power dropdowns ${theme}: actual cascade, RD comparison, focus and long labels`, async ({ page }) => {
    test.setTimeout(180000); await page.addInitScript(theme => localStorage.setItem('powerwave.theme', theme), theme);
    await page.setViewportSize({ width: 1440, height: 1000 });
    const d = await setup(page), dto = candidates(d, 'conflict', true), views = [];
    dto.candidates_needing_confirmation[0].display_label = 'Long candidate selection with recording discrimination '.repeat(8);
    await page.evaluate(id => wwSetChannelDisplayName(id, 'VA', 'Long Voltage channel display label '.repeat(10)), d.a);
    await page.evaluate(id => wwSetChannelDisplayName(id, 'IA', 'Long Current channel display label '.repeat(10)), d.a);
    await page.route('**/vi-pairs', route => route.fulfill({ json: dto }));
    const protectedBefore = await protection(page);
    for (const size of [{ width: 1440, height: 1000 }, { width: 1280, height: 800 }, { width: 640, height: 800 }, { width: 943, height: 800 }]) {
        await page.setViewportSize(size); await page.locator('#mainNavRecordingDetailsBtn').click();
        await installRecordingDetailsStyleProbe(page);
        const reference = page.locator('#ic03RdSortProbe');
        await page.locator('#wwRdSearch').click(); const rd = await read(reference);
        await capture(page, `${stage}-rd-${theme}-${size.width}-normal`, require("@playwright/test").test.info());
        await reference.focus(); const rdFocused = await read(reference);
        await capture(page, `${stage}-rd-${theme}-${size.width}-focus`, require("@playwright/test").test.info());
        await page.locator('#mainNavCalculatedChannelsBtn').click(); await open(page);
        const empty = await session(page), dimensions = await cards(page);
        await page.locator('#wwCcPowerChoose').click();
        const pair = page.locator('#wwCcPowerPair');
        await expect(pair).toBeEnabled(); await pair.selectOption('presentation-candidate');
        await page.locator('#wwCcPowerVoltageChoice').selectOption('0');
        await page.locator('#wwCcPowerCurrentChoice').selectOption('0'); await frame(page);
        const controls = [];
        for (const id of ['wwCcPowerPair', 'wwCcPowerVoltageChoice', 'wwCcPowerCurrentChoice']) {
            const control = page.locator('#' + id);
            await page.locator('#wwCcOperandOperation').click(); await control.scrollIntoViewIfNeeded();
            const normal = await read(control);
            await capture(page, `${stage}-${id}-${theme}-${size.width}-normal`, require("@playwright/test").test.info());
            // Focus after an actual pointer interaction, keeping the native popup
            // closed; then use keyboard modality to verify the visible indicator.
            await control.focus(); const pointer = await read(control);
            await page.keyboard.press('Tab'); await control.focus(); const keyboard = await read(control);
            await capture(page, `${stage}-${id}-${theme}-${size.width}-keyboard`, require("@playwright/test").test.info());
            expect(normal.zoom).toBe(1); expect(normal.overflow).toBe(0);
            expect(normal.styles.fontFamily).toBe(rd.styles.fontFamily);
            expect(normal.styles.lineHeight).toBe(rd.styles.lineHeight);
            expect(normal.styles.padding).toBe(rd.styles.padding);
            expect(normal.styles.borderWidth).toBe(rd.styles.borderWidth);
            expect(normal.styles.appearance).toBe(rd.styles.appearance);
            expect(normal.styles.backgroundImage).toBe(rd.styles.backgroundImage);
            expect(keyboard.focusVisible).toBe(true);
            const expected = stage === 'before' ? { fontSize: '12.8px', height: 27, outline: '2px', gap: 10 }
                : { fontSize: rd.styles.fontSize, height: rd.height, outline: '1px', gap: 4 };
            expect(normal.styles.fontSize).toBe(expected.fontSize); expect(normal.height).toBe(expected.height);
            expect(normal.labelGap).toBe(expected.gap); expect(keyboard.styles.outlineWidth).toBe(expected.outline);
            expect(keyboard.styles.outlineStyle).toBe('solid');
            if (stage === 'after') {
                expect(normal.styles.borderRadius).toBe(rd.styles.borderRadius);
                expect(normal.styles.backgroundColor).toBe(rd.styles.backgroundColor);
                expect(normal.styles.color).toBe(rd.styles.color);
                expect(keyboard.styles.borderColor).toBe(rdFocused.styles.borderColor);
                expect(normal.styles.outlineStyle).toBe('none');
                expect(parseFloat(pointer.styles.outlineWidth) * (pointer.styles.outlineStyle === 'none' ? 0 : 1)).toBeLessThanOrEqual(1);
                // Closed native select fills its actual picker, even for long options.
                expect(await control.evaluate(e => Math.abs(e.getBoundingClientRect().width - e.parentElement.clientWidth))).toBeLessThan(1);
            }
            controls.push({ id, normal, pointer, keyboard });
        }
        // Arrow-key changes are transient candidate choices, never assignments.
        await page.locator('#wwCcPowerVoltageChoice').focus(); await page.keyboard.press('ArrowDown'); await frame(page);
        expect(await session(page)).toEqual(empty); await expect(page.locator('#wwCcPowerConfirm')).toBeEnabled();
        const afterCards = await cards(page);
        if (size.width >= 944) expect(afterCards).toEqual(dimensions);
        else expect(afterCards.map(({ width, height }) => ({ width, height }))).toEqual(dimensions.map(({ width, height }) => ({ width, height })));
        if (size.width < 944) expect(dimensions[1].height).toBe(400);   // the owner's 2026-12-19 stacked-layout minimum (CALCULATED_CHANNELS_UI_FINAL_COSMETIC_2026-12-19.md, item 2) replaced the earlier 200 / 260 values
        views.push({ size, rd, rdFocused, controls, cards: dimensions });
        await page.locator('#wwCcPowerCancel').click(); expect(await session(page)).toEqual(empty); await leave(page);
    }
    // Layer 1 resize bounds respond to viewport height. Compare protection at
    // the original dimensions rather than comparing different viewport clamps.
    await page.setViewportSize({ width: 1440, height: 1000 }); await frame(page);
    expect(await protection(page)).toEqual(protectedBefore);
    fs.writeFileSync(evidencePath(`${stage}-${theme}.json`), JSON.stringify({ stage, theme, views,
        note: 'Actual app and Recording Details controls; real imported metadata with explicitly presentation-only candidate/long-label fixtures. No power calculation or backend policy changes.' }, null, 2));
});

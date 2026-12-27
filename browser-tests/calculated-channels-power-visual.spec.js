const { evidencePath } = require('./support/evidence_paths');
const { test, expect } = require('./support/test');
const { setup, open, choose, assign, leave, protection, candidates, capture, raw, ref, session, frame } = require('./support/calculated_channels_power_assignment');
const { populateAvailable, openAvailable } = require('./support/calculated_channels_available');
const { expectTrueSubscripts } = require('./support/electrical_notation_helpers');
const fs = require('node:fs'), path = require('node:path');
test.setTimeout(180000);
const geometry = page => page.evaluate(() => {
    const rect = e => { const r = e.getBoundingClientRect(); return { x: r.x, y: r.y, width: r.width, height: r.height, right: r.right, bottom: r.bottom }; };
    const css = e => { const s = getComputedStyle(e); return Object.fromEntries(['fontFamily', 'fontSize', 'fontWeight', 'lineHeight', 'padding', 'borderRadius', 'borderTopWidth', 'color'].map(k => [k, s[k]])); };
    const root = document.getElementById('wwCcOperandEditor'), grid = document.getElementById('wwCcEditorGrid');
    return { width: innerWidth, height: innerHeight, zoom: visualViewport.scale,
        cards: ['wwCcEditorChannelsCard', 'wwCcEditorConfigurationCard', 'wwCcEditorInputCard', 'wwCcEditorPreviewCard'].map(id => rect(document.getElementById(id))),
        body: { ...rect(root), client: root.clientHeight, scroll: root.scrollHeight, overflow: getComputedStyle(root).overflowY },
        workspace: { client: grid.clientHeight, scroll: grid.scrollHeight, overflow: getComputedStyle(grid).overflowY },
        box: rect(document.getElementById('wwCcOperandSelection')), info: rect(document.querySelector('.ww-cc-operand-selection-info')), plus: rect(document.getElementById('wwCcOperandAssign')),
        plusCss: css(document.getElementById('wwCcOperandAssign')), sharedButtonCss: css(document.querySelector('[data-power-role]')),
        nameCss: css(document.getElementById('wwCcOperandSelectionName')), metaCss: css(document.getElementById('wwCcOperandSelectionRecording')),
        rowNameCss: css(document.querySelector('[data-role] .ww-rd-recording-item-name')), sharedNameCss: css(document.querySelector('#wwRdRecordingList .ww-rd-recording-item-name')),
        stacked: grid.dataset.stacked, overflow: document.documentElement.scrollWidth - document.documentElement.clientWidth };
});

for (const theme of ['light', 'dark']) test(`power visual geometry, shared controls and usable retained sizing ${theme}`, async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 1000 }); await page.addInitScript(theme => localStorage.setItem('powerwave.theme', theme), theme);
    const d = await setup(page), records = []; let dto = d.pairs;
    await page.route('**/vi-pairs', route => route.fulfill({ json: dto })); await open(page);
    await capture(page, `empty-${theme}-1440`, require("@playwright/test").test.info());
    await page.locator('[data-power-role=voltage]').click(); await capture(page, `target-voltage-${theme}`, require("@playwright/test").test.info());
    await page.locator('[data-power-role=current]').focus(); await page.keyboard.press('Enter'); await capture(page, `target-current-${theme}`, require("@playwright/test").test.info());
    await choose(page, raw(d.b, 'IA')); await page.locator('#wwCcOperandAssign').click(); await frame(page); await capture(page, `current-first-${theme}`, require("@playwright/test").test.info());
    await assign(page, 'voltage', raw(d.a)); await choose(page, raw(d.b)); await page.locator('#wwCcAvailableSearch').fill('selected channel is hidden');
    await capture(page, `both-hidden-duplicate-${theme}`, require("@playwright/test").test.info());
    await page.evaluate(id => wwSetChannelDisplayName(id, 'VA', 'Long selected engineering channel name '.repeat(8)), d.b); await frame(page);
    for (const size of [{ width: 1440, height: 1000 }, { width: 1280, height: 800 }, ...[640, 720, 800, 943, 944].map(width => ({ width, height: 800 }))]) {
        await page.setViewportSize(size); await frame(page); await page.locator('#wwCcOperandAssign').scrollIntoViewIfNeeded();
        const g = await geometry(page); records.push(g);
        expect(g.zoom).toBe(1); expect(g.overflow).toBe(0); expect(g.plusCss).toEqual(g.sharedButtonCss);
        expect(g.rowNameCss).toEqual(g.sharedNameCss); expect(g.nameCss.fontSize).toBe('10.4px'); expect(g.nameCss.fontFamily).toBe(g.plusCss.fontFamily);
        expect(g.plus.x).toBeGreaterThanOrEqual(g.info.right); expect(g.plus.width).toBeLessThan(32); expect(g.plus.right).toBeLessThanOrEqual(g.box.right);
        expect(Math.abs(g.plus.y + g.plus.height / 2 - g.box.y - g.box.height / 2)).toBeLessThan(1);
        if (size.width < 944) {
            expect(g.stacked).toBe('true'); expect(g.cards[0].height).toBe(400); expect(g.cards[1].height).toBe(400);
            expect(g.cards[2].height).toBe(400); expect(g.cards[3].height).toBe(400);
            expect(g.body.scroll).toBeGreaterThan(g.body.client); expect(g.body.overflow).toBe('auto'); expect(g.workspace.scroll).toBeGreaterThan(g.workspace.client);
            // Actual hit-testing after scrolling proves controls remain usable.
            for (const selector of ['[data-power-role=voltage]', '#wwCcPowerChoose', '#wwCcOperandAssign']) {
                const control = page.locator(selector); await control.scrollIntoViewIfNeeded();
                expect(await control.evaluate(e => { const r = e.getBoundingClientRect(); return e.contains(document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2)); })).toBe(true);
            }
        } else expect(g.stacked).toBe('false');
        await capture(page, `manual-long-${theme}-${size.width}`, require("@playwright/test").test.info());
    }
    await page.setViewportSize({ width: 1440, height: 1000 }); await page.locator('#wwCcAvailableSearch').fill('');
    await page.locator('#wwCcPowerChoose').click(); await page.locator('#wwCcPowerPair').selectOption(d.pairs.automatic_pairs[0].pair_id); await frame(page); await capture(page, `locked-${theme}-1440`, require("@playwright/test").test.info());
    const before = await session(page), requests = []; page.on('request', r => { if (r.url().includes('/api/')) requests.push(r.url()); });
    const inputBefore = await page.locator('#wwCcEditorInputCard').boundingBox();
    await page.locator('#wwCcEditorWaveformResize').press('Home'); const inputLow = await page.locator('#wwCcEditorInputCard').boundingBox(); expect(inputLow.height).toBe(260);
    await page.locator('#wwCcEditorWaveformResize').press('End'); expect((await page.locator('#wwCcEditorInputCard').boundingBox()).height).toBeGreaterThan(inputLow.height);
    await page.locator('#wwCcEditorChannelsResize').press('End'); await page.locator('#wwCcEditorChannelsResize').press('Home'); expect(await session(page)).toEqual(before); expect(requests).toEqual([]);
    await page.locator('#wwCcPowerChange').click(); await capture(page, `change-${theme}`, require("@playwright/test").test.info()); await page.locator('#wwCcPowerCancel').click(); expect(await session(page)).toEqual(before); await capture(page, `cancel-${theme}`, require("@playwright/test").test.info());
    // Actual geometry is equal to C1 under the same layout preferences.
    const powerCards = (await geometry(page)).cards; await leave(page); await openAvailable(page, 'rms'); await frame(page);
    const c1Cards = await page.evaluate(() => ['wwCcEditorChannelsCard', 'wwCcEditorConfigurationCard', 'wwCcEditorInputCard', 'wwCcEditorPreviewCard'].map(id => { const r = document.getElementById(id).getBoundingClientRect(); return { x: r.x, y: r.y, width: r.width, height: r.height, right: r.right, bottom: r.bottom }; })); expect(c1Cards).toEqual(powerCards);
    await leave(page); dto = candidates(d, 'conflict', true); await open(page); await page.locator('#wwCcPowerChoose').click(); await page.locator('#wwCcPowerPair').selectOption('presentation-candidate');
    for (const width of [1280, 640, 720, 800, 943]) {
        await page.setViewportSize({ width, height: 800 }); await page.locator('#wwCcPowerCurrentChoice').scrollIntoViewIfNeeded(); await capture(page, `candidate-presentation-${theme}-${width}`, require("@playwright/test").test.info());
        await page.locator('#wwCcPowerVoltageChoice').selectOption('1'); await page.locator('#wwCcPowerCurrentChoice').selectOption('1'); await expect(page.locator('#wwCcPowerConfirm')).toBeEnabled();
        expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBe(0);
    }
    await page.locator('#wwCcPowerConfirm').click(); await page.locator('#wwCcEditorCancel').click(); await capture(page, `discard-${theme}`, require("@playwright/test").test.info()); await page.locator('#wwCcDraftKeep').click();
    fs.writeFileSync(evidencePath(`geometry-${theme}.json`), JSON.stringify({ records, powerCards, c1Cards, inputBefore, fixture: 'Real imported/saved channel metadata; candidate alternatives explicitly use presentation-only DTO fixtures.' }, null, 2));
});

test('shared system notation stays true-subscript in a selected calculated power input', async ({ page }) => {
    const d = await populateAvailable(page); await openAvailable(page, 'active_power'); await page.locator('[data-power-role=voltage]').click(); await choose(page, 'calculated:' + d.ll.id);
    await expectTrueSubscripts(page.locator('#wwCcOperandSelectionName .ww-electrical-symbol'));
    await page.locator('#wwCcOperandAssign').click(); await frame(page); await expectTrueSubscripts(page.locator('[data-role=voltage] .ww-electrical-symbol'));
    await capture(page, 'shared-notation-power', require("@playwright/test").test.info());
});

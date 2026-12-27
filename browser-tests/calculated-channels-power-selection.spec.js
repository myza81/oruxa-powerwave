const { evidencePath } = require('./support/evidence_paths');
const { test, expect } = require('./support/test');
const { setup, open, choose, assign, leave, session, candidates, frame, protection, raw } = require('./support/calculated_channels_power_assignment');
const fs = require('node:fs'), path = require('node:path');


const selected = page => page.evaluate(() => wwCcAvailableNavigator.selectedKey);
const cardSizes = page => page.evaluate(() => ['wwCcEditorChannelsCard', 'wwCcEditorConfigurationCard', 'wwCcEditorInputCard', 'wwCcEditorPreviewCard'].map(id => {
    const r = document.getElementById(id).getBoundingClientRect(); return { width: r.width, height: r.height };
}));
async function capture(page, name) { await frame(page); await page.mouse.move(1, 1); await page.screenshot({ path: evidencePath(name + '.png') }); }
async function hidden(page) {
    await frame(page);
    await expect(page.locator('#wwCcOperandSelection')).toBeHidden();
    await expect(page.locator('#wwCcOperandAssign')).toBeHidden();
    const geometry = await page.evaluate(() => {
        const box = document.getElementById('wwCcOperandSelection'), reason = document.getElementById('wwCcOperandActionReason');
        // the first thing on screen below the list: the instruction, else the (now Settings/Preview step) heading that follows it
        const next = [reason, document.getElementById('wwCcOperandStatus'), document.getElementById('wwCcSettingsHeading'), document.getElementById('wwCcStepPreview')].find(node => node.getClientRects().length);
        return { display: getComputedStyle(box).display, rectangles: box.getClientRects().length,
            height: box.getBoundingClientRect().height,
            nextGap: next.getBoundingClientRect().top - document.getElementById('wwCcOperandList').getBoundingClientRect().bottom,
            noteMargin: parseFloat(getComputedStyle(next).marginTop) };
    });
    expect(geometry.display).toBe('none'); expect(geometry.rectangles).toBe(0); expect(geometry.height).toBe(0);
    expect(Math.abs(geometry.nextGap - geometry.noteMargin)).toBeLessThan(1);
    await expect(page.locator('#wwCcOperandActionReason')).toBeHidden();
    return geometry;
}
async function untargeted(page) {
    await frame(page);
    await expect(page.locator('#wwCcOperandSelection')).toBeVisible();
    await expect(page.locator('#wwCcOperandAssign')).toBeDisabled();
    await expect(page.locator('#wwCcOperandActionReason')).toHaveText('Select a Voltage or Current role.');
    return page.locator('#wwCcOperandSelection').evaluate(e => ({ display: getComputedStyle(e).display, height: e.getBoundingClientRect().height }));
}
async function visible(page, key, file) {
    await frame(page);
    await expect(page.locator('#wwCcOperandSelection')).toBeVisible();
    await expect(page.locator('#wwCcOperandAssign')).toBeVisible();
    expect(await selected(page)).toBe(key);
    await expect(page.locator('#wwCcOperandSelectionRecording')).toContainText(file);
    return page.locator('#wwCcOperandSelection').evaluate(e => ({ display: getComputedStyle(e).display, height: e.getBoundingClientRect().height }));
}

for (const theme of ['light', 'dark']) test(`power selected-channel context ${theme}: all identities, exact state, current catalogue selection and C1 isolation`, async ({ page }) => {
    test.setTimeout(180000); await page.setViewportSize({ width: 1280, height: 800 });
    await page.addInitScript(theme => localStorage.setItem('powerwave.theme', theme), theme);
    const d = await setup(page);
    // This power fixture repurposes its original FREQ column as a bay Voltage.
    // Import a genuine frequency-only recording before protection/request probes.
    await page.locator('#mainNavRecordingDetailsBtn').click(); await page.locator('#wwRdUploadBtn').click();
    const cfg = ['POWER_FREQUENCY,UAT,1999','1,1A,0D','1,FREQ,,,Hz,1,0,0,-999999,999999,1,1,P',
        '50','1','100,151','06/03/2026,10:00:00.000000','06/03/2026,10:00:00.000000','ASCII','1'].join('\r\n')+'\r\n';
    const dat = Array.from({length:151},(_,i)=>[i+1,i*10000,50-i/100].join(',')).join('\r\n')+'\r\n';
    for (const [i, ext, text] of [[0,'cfg',cfg],[1,'dat',dat]]) await page.locator('#uploadModalFile_'+i).setInputFiles({name:'power-frequency.'+ext,mimeType:'application/octet-stream',buffer:Buffer.from(text)});
    await page.locator('#uploadModalSubmitBtn').click(); await expect(page.locator('#uploadModalOverlay')).toBeHidden();
    const frequency = await page.evaluate(async () => {
        const sourceId = [...ww.sourceChannelsData.keys()].at(-1);
        const response = await fetch(apiBaseUrl()+'/api/v1/workspaces/'+currentWorkspaceId()+'/vi-pairs');
        if (!response.ok) throw new Error(await response.text());
        return {sourceId,quantity:ww.sourceChannelsData.get(sourceId).analog_channels[0].engineering_type,pairs:await response.json()};
    });
    expect(frequency.quantity).toBe('Frequency'); d.pairs = frequency.pairs;
    await page.locator('#mainNavCalculatedChannelsBtn').click();
    const dto = { ...d.pairs, candidates_needing_confirmation: candidates(d, 'conflict', true).candidates_needing_confirmation };
    await page.route('**/vi-pairs', route => route.fulfill({ json: dto }));
    await page.waitForLoadState('networkidle');
    const protectedBefore = await protection(page), requests = [], evidence = [];
    page.on('request', request => { if (request.url().includes('/api/') && !/\/calculated-channels\/preflight|\/nominal-frequency$|\/waveform(\?|$)/.test(request.url())) requests.push({ method: request.method(), url: request.url() }); });
    for (const operation of ['active_power', 'reactive_power', 'apparent_power']) {
        await open(page, operation); await expect(page.locator('#wwCcPowerDiscovery')).toBeHidden();
        const requestCount = requests.length, empty = await session(page), dimensions = await cardSizes(page);
        const prefix = theme + '-' + operation;
        const states = [];
        const unchanged = async expected => { await frame(page); expect(await session(page)).toEqual(expected); expect(requests.length).toBe(requestCount); };
        await choose(page, raw(d.a)); states.push({ state: 'untargeted', geometry: await untargeted(page) });
        expect(await selected(page)).toBe(raw(d.a)); await unchanged(empty); await capture(page, prefix + '-untargeted', require("@playwright/test").test.info());
        await choose(page, raw(d.b)); await untargeted(page); await unchanged(empty);
        await page.locator('[data-power-role=voltage]').focus(); await page.keyboard.press('Enter');
        states.push({ state: 'voltage', geometry: await visible(page, raw(d.b), 'power-two.cfg') });
        await expect(page.locator('#wwCcOperandAssign')).toHaveAccessibleName(/Set Voltage input to/); await unchanged(empty); await capture(page, prefix + '-voltage', require("@playwright/test").test.info());
        await page.locator('[data-power-role=current]').click();
        await visible(page, raw(d.b), 'power-two.cfg'); await expect(page.locator('#wwCcOperandAssign')).toHaveAccessibleName(/Set Current input to/);
        await unchanged(empty); await capture(page, prefix + '-current', require("@playwright/test").test.info());
        // The selected role survives a transient picker and candidate Cancel.
        await page.locator('#wwCcPowerChoose').click(); states.push({ state: 'picker', geometry: await hidden(page) });
        await choose(page, raw(d.a)); await hidden(page); await unchanged(empty); await capture(page, prefix + '-picker', require("@playwright/test").test.info());
        await page.locator('#wwCcPowerPair').selectOption('presentation-candidate');
        states.push({ state: 'candidate', geometry: await hidden(page) });
        await page.locator('#wwCcPowerVoltageChoice').selectOption('1'); await page.locator('#wwCcPowerCurrentChoice').selectOption('0');
        await choose(page, raw(d.b));
        const alias = 'Selected while hidden: ' + operation;
        await page.evaluate(({ id, alias }) => wwSetChannelDisplayName(id, 'VA', alias), { id: d.b, alias });
        await hidden(page); await unchanged(empty); await capture(page, prefix + '-candidate', require("@playwright/test").test.info());
        await page.locator('#wwCcPowerCancel').click();
        await expect(page.locator('[data-power-role=current]')).toHaveAttribute('aria-pressed', 'true');
        await visible(page, raw(d.b), 'power-two.cfg'); await expect(page.locator('#wwCcOperandSelectionName')).toHaveText(alias);
        await unchanged(empty); await capture(page, prefix + '-cancel-restored', require("@playwright/test").test.info());
        // A retained Voltage selection cannot be assigned to Current. Choose
        // a compatible current explicitly; keyboard activation remains native.
        await expect(page.locator('#wwCcOperandAssign')).toBeDisabled();
        await expect(page.locator('#wwCcOperandActionReason')).toHaveText('Voltage channel cannot be assigned to the Current role.');
        await choose(page, raw(d.b, 'IA'));
        await page.locator('[data-power-role=current]').focus(); await page.keyboard.press('Tab');
        await expect(page.locator('#wwCcOperandAssign')).toBeFocused();
        await page.keyboard.press('Enter'); await frame(page); const populated = await session(page);
        expect(populated.occurrences[0].role).toBe('current');
        await page.locator('#wwCcPowerChoose').click(); await hidden(page); await unchanged(populated);
        await choose(page, raw(d.a)); await hidden(page); await unchanged(populated);
        await page.locator('#wwCcPowerCancel').click(); await visible(page, raw(d.a), 'power-one.cfg'); await unchanged(populated);
        await page.locator('#wwCcPowerChoose').click(); await page.locator('#wwCcPowerPair').selectOption(dto.automatic_pairs[0].pair_id); await frame(page);
        const locked = await session(page); expect(locked.pairing.mode).toBe('automatic');
        states.push({ state: 'locked', geometry: await hidden(page) }); await capture(page, prefix + '-locked', require("@playwright/test").test.info());
        await choose(page, raw(d.b)); await hidden(page); await unchanged(locked);
        await page.locator('#wwCcPowerChange').click(); await hidden(page); await unchanged(locked);
        await page.locator('#wwCcPowerPair').selectOption('presentation-candidate'); await choose(page, raw(d.a));
        await hidden(page); await unchanged(locked); await capture(page, prefix + '-locked-change', require("@playwright/test").test.info());
        await page.locator('#wwCcPowerCancel').click(); await hidden(page); await unchanged(locked);
        // Explicit Manual remains a real mode edit; visibility itself does not add
        // another revision, clear refs or choose an electrical target.
        await page.locator('#wwCcPowerManual').click(); await frame(page); const manual = await session(page);
        expect(manual.occurrences).toEqual(locked.occurrences); expect(manual.editVersion).toBe(locked.editVersion + 1); expect(manual.pairing).toBe(null);
        await untargeted(page); expect(await selected(page)).toBe(raw(d.a)); await unchanged(manual); await capture(page, prefix + '-manual-untargeted', require("@playwright/test").test.info());
        await choose(page, raw(d.b)); await untargeted(page); await unchanged(manual);
        await page.locator('[data-power-role=voltage]').click(); await visible(page, raw(d.b), 'power-two.cfg'); await unchanged(manual);
        await page.locator('#wwCcAvailableSearch').fill('hide the chosen channel'); await frame(page);
        expect(await selected(page)).toBe(raw(d.b)); await visible(page, raw(d.b), 'power-two.cfg'); await unchanged(manual);
        await capture(page, prefix + '-filtered-selection', require("@playwright/test").test.info()); await page.locator('#wwCcAvailableSearch').fill('');
        // Existing blockers are still shown when the manual surface is relevant.
        const calibration = await page.evaluate(id => { const c = ww.sourceChannelsData.get(id).analog_channels.find(c => c.name === 'VA'); const old = c.calibration_status; c.calibration_status = 'invalid'; wwSignalCataloguePublish({ type: 'updated', origin: 'raw', keys: wwSignalCatalogueRawKeysForSource(id) }); return old; }, d.b);
        await expect(page.locator('#wwCcOperandActionReason')).toContainText('Physical calibration is invalid'); await expect(page.locator('#wwCcOperandAssign')).toBeDisabled(); await unchanged(manual);
        await page.evaluate(({ id, calibration }) => { ww.sourceChannelsData.get(id).analog_channels.find(c => c.name === 'VA').calibration_status = calibration; wwSignalCataloguePublish({ type: 'updated', origin: 'raw', keys: wwSignalCatalogueRawKeysForSource(id) }); }, { id: d.b, calibration });
        await expect(page.locator('#wwCcOperandAssign')).toBeEnabled(); await unchanged(manual);
        expect(await cardSizes(page)).toEqual(dimensions);
        await page.setViewportSize({ width: 640, height: 800 }); await frame(page);
        const narrow = await cardSizes(page); expect(narrow[1].height).toBe(400);   // the owner's 2026-12-19 stacked-layout minimum (CALCULATED_CHANNELS_UI_FINAL_COSMETIC_2026-12-19.md, item 2) replaced the earlier 200 / 260 values
        await visible(page, raw(d.b), 'power-two.cfg'); await page.locator('#wwCcOperandSelection').scrollIntoViewIfNeeded(); await capture(page, prefix + '-stacked-targeted', require("@playwright/test").test.info());
        await page.locator('#wwCcPowerChoose').click(); await hidden(page); expect(await cardSizes(page)).toEqual(narrow); await unchanged(manual); await capture(page, prefix + '-stacked-picker', require("@playwright/test").test.info());
        if (operation !== 'apparent_power') {
            await page.locator('#wwCcPowerCancel').click(); await visible(page, raw(d.b), 'power-two.cfg'); await unchanged(manual);
        }
        await page.setViewportSize({ width: 1280, height: 800 }); await leave(page);
        evidence.push({ operation, states, discoveryRequests: requestCount, current: await selected(page), sizes: dimensions, narrow });
    }
    // The shared presentation renderer must restore the accepted always-present
    // C1 control even after power left it hidden on exit.
    for (const operation of ['reverse_polarity', 'absolute_value', 'multiply_constant', 'rms', 'rocof', 'addition', 'subtraction']) {
        await open(page, operation); await expect(page.locator('#wwCcOperandSelection')).toBeVisible();
        const empty = await session(page), count = requests.length;
        // Keep the C1 restoration check, using real Frequency for ROCOF only.
        const key = operation === 'rocof' ? raw(frequency.sourceId, 'FREQ') : raw(d.a);
        await choose(page, key); await visible(page, key, operation === 'rocof' ? 'power-frequency.cfg' : 'power-one.cfg'); expect(await session(page)).toEqual(empty);
        await page.locator('#wwCcOperandAssign').click(); await frame(page); expect((await session(page)).occurrences).toHaveLength(1);
        expect(requests.length).toBe(count); await leave(page);
    }
    expect(requests).toHaveLength(3); expect(requests.every(r => r.method === 'GET' && r.url.endsWith('/vi-pairs'))).toBe(true);
    await frame(page); expect(await protection(page)).toEqual(protectedBefore);
    fs.writeFileSync(evidencePath(theme + '.json'), JSON.stringify({ theme, evidence, requests,
        note: 'Actual app with imported synthetic recordings; ambiguous candidate and calibration/alias states are explicit presentation fixtures. Visibility-only interactions preserve exact frozen draft values and make no requests.' }, null, 2));
});

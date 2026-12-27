const { evidencePath } = require('./support/evidence_paths');
const { test, expect } = require('./support/test');
const { setup, open, choose, leave, session, candidates, frame, raw, ref } = require('./support/calculated_channels_power_assignment');
const fs = require('node:fs'), path = require('node:path');


const selected = page => page.evaluate(() => wwCcAvailableNavigator.selectedKey);
async function shot(page, name) { await frame(page); await page.mouse.move(1, 1); await page.screenshot({ path: evidencePath(name + '.png') }); }
async function restriction(page, key) {
    return page.locator('[data-channel-key]').evaluateAll((nodes, key) => {
        const n = nodes.find(n => n.dataset.channelKey === key);
        return { disabled: n.getAttribute('aria-disabled'), reason: n.getAttribute('aria-description'), opacity: getComputedStyle(n).opacity };
    }, key);
}
for (const theme of ['light', 'dark']) test(`power role guards ${theme}: all operations, mouse/keyboard, retained and stale selections, assigned metadata`, async ({ page }) => {
    test.setTimeout(180000); await page.setViewportSize({ width: 1280, height: 800 });
    await page.addInitScript(theme => localStorage.setItem('powerwave.theme', theme), theme);
    const d = await setup(page), requests = [], evidence = [];
    await page.route('**/vi-pairs', route => route.fulfill({ json: d.pairs }));
    await page.waitForLoadState('networkidle');
    page.on('request', r => { if (r.url().includes('/api/') && !/\/waveform(\?|$)/.test(r.url())) requests.push(r.url()); });
    for (const op of ['active_power', 'reactive_power', 'apparent_power']) {
        await open(page, op); await expect(page.locator('#wwCcPowerDiscovery')).toBeHidden();
        const empty = await session(page), count = requests.length;
        await choose(page, raw(d.a, 'IA'));
        await expect(page.locator('#wwCcOperandSelection')).toBeVisible();
        await expect(page.locator('#wwCcOperandAssign')).toBeDisabled();
        await shot(page, `${theme}-${op}-manual-untargeted`);
        await page.locator('[data-power-role=voltage]').click(); await frame(page);
        expect(await selected(page)).toBe(raw(d.a, 'IA'));
        await expect(page.locator('#wwCcOperandActionReason')).toHaveText('Current channel cannot be assigned to the Voltage role.');
        expect(await restriction(page, raw(d.b, 'IA'))).toEqual({ disabled: 'true', reason: 'Current channel cannot be assigned to the Voltage role.', opacity: '0.55' });
        await shot(page, `${theme}-${op}-voltage-retained-incompatible`);
        // DOM click and native keyboard both hit the central live selection guard.
        await choose(page, raw(d.b, 'IA')); expect(await selected(page)).toBe(raw(d.a, 'IA'));
        const key = raw(d.b, 'IA');
        const hit = await page.locator('[data-channel-key]').evaluateAll((nodes, key) => {
            const n = nodes.find(n => n.dataset.channelKey === key); n.scrollIntoView({ block: 'nearest' });
            const r = n.getBoundingClientRect(), x = r.x + r.width / 2, y = r.y + r.height / 2;
            return { x, y, key: document.elementFromPoint(x, y)?.closest('[data-channel-key]')?.dataset.channelKey };
        }, key);
        expect(hit.key).toBe(key); await page.mouse.click(hit.x, hit.y);
        expect(await selected(page)).toBe(raw(d.a, 'IA'));
        await page.locator('[data-channel-key]').evaluateAll((nodes, key) => nodes.find(n => n.dataset.channelKey === key).focus(), key);
        await page.keyboard.press('Enter'); await page.keyboard.press('Space');
        expect(await selected(page)).toBe(raw(d.a, 'IA'));
        expect(await page.evaluate(() => wwCcDraftWorkspace.commands.assignSelected(wwCcDraftWorkspace.session.sessionId))).toBe(false);
        expect(await session(page)).toEqual(empty);
        await choose(page, raw(d.a)); await expect(page.locator('#wwCcOperandAssign')).toBeEnabled();
        await shot(page, `${theme}-${op}-voltage-targeted`);
        // Metadata can change without a publish/render between selection and +.
        const stale = await page.evaluate(id => {
            const c = ww.sourceChannelsData.get(id).analog_channels.find(c => c.name === 'VA'), old = c.engineering_type;
            c.engineering_type = 'Current';
            const result = wwCcDraftWorkspace.commands.assignSelected(wwCcDraftWorkspace.session.sessionId);
            c.engineering_type = old; return result;
        }, d.a);
        expect(stale).toBe(false); expect(await session(page)).toEqual(empty);
        await page.locator('[data-power-role=current]').click(); await frame(page);
        await expect(page.locator('#wwCcOperandAssign')).toBeDisabled();
        await expect(page.locator('#wwCcOperandActionReason')).toHaveText('Voltage channel cannot be assigned to the Current role.');
        await choose(page, 'calculated:' + d.calc.id); await expect(page.locator('#wwCcOperandAssign')).toBeEnabled();
        await shot(page, `${theme}-${op}-current-targeted`);
        await page.locator('#wwCcOperandAssign').focus(); await page.keyboard.press('Enter'); await frame(page);
        const assigned = await session(page);
        // A calculated producer metadata update keeps the reference and id,
        // but both its row and the existing selected status report the mismatch.
        await page.evaluate(id => { ww.calculatedChannels.get(id).engineering_type = 'Voltage'; wwSignalCataloguePublish({ type: 'updated', origin: 'calculated', keys: ['calculated:' + id] }); }, d.calc.id);
        await expect(page.locator('[data-role=current]')).toHaveAttribute('data-state', 'blocked');
        await expect(page.locator('[data-role=current]')).toContainText('Voltage channel cannot be assigned to the Current role.');
        expect(await session(page)).toEqual(assigned); await expect(page.locator('[data-power-clear=current]')).toBeEnabled();
        await shot(page, `${theme}-${op}-assigned-metadata-mismatch`);
        await page.evaluate(id => { ww.calculatedChannels.get(id).engineering_type = 'Current'; wwSignalCataloguePublish({ type: 'updated', origin: 'calculated', keys: ['calculated:' + id] }); }, d.calc.id);
        await expect(page.locator('[data-role=current]')).toHaveAttribute('data-state', 'provisional');
        expect(await session(page)).toEqual(assigned);
        await page.locator('#wwCcPowerChoose').click(); await frame(page);
        expect((await restriction(page, raw(d.a))).disabled).toBe(null);
        await choose(page, raw(d.a)); await page.locator('#wwCcPowerCancel').click(); await frame(page);
        expect(await selected(page)).toBe(raw(d.a)); await expect(page.locator('#wwCcOperandAssign')).toBeDisabled();
        expect(requests.length).toBe(count); expect(await session(page)).toEqual(assigned);
        await page.setViewportSize({ width: 640, height: 800 }); await frame(page);
        await page.locator('#wwCcOperandSelection').scrollIntoViewIfNeeded(); await shot(page, `${theme}-${op}-stacked-incompatible`);
        evidence.push({ op, empty, assigned, requests: requests.length, voltageRow: await restriction(page, raw(d.a)) });
        await leave(page); expect((await restriction(page, raw(d.a))).disabled).toBe(null);
        await page.setViewportSize({ width: 1280, height: 800 });
    }
    expect(requests).toHaveLength(3);
    fs.writeFileSync(evidencePath(theme + '-guards.json'), JSON.stringify({ evidence, requests }, null, 2));
});

test('live raw/calculated quantity matrix at bounded assignment and stale navigator boundaries', async ({ page }) => {
    test.setTimeout(120000); const d = await setup(page); await open(page);
    await expect(page.locator('#wwCcPowerDiscovery')).toBeHidden();
    const results = [];
    for (const role of ['voltage', 'current']) for (const origin of ['raw', 'calculated']) {
        // Picker selection is unrestricted; Cancel restores the target. The
        // retained selected identity then exercises the real command repeatedly.
        await page.locator('#wwCcPowerChoose').click(); await choose(page, origin === 'raw' ? raw(d.a) : 'calculated:' + d.calc.id);
        await page.locator('#wwCcPowerCancel').click(); await page.locator(`[data-power-role=${role}]`).click();
        results.push(...await page.evaluate(({ d, role, origin }) => {
            const def = origin === 'raw' ? ww.sourceChannelsData.get(d.a).analog_channels.find(c => c.name === 'VA') : ww.calculatedChannels.get(d.calc.id);
            const old = def.engineering_type, values = ['Voltage', 'Current', 'Power', 'Frequency', 'ROCOF', 'Undefined', null, 'FutureQuantity'];
            const output = values.map(quantity => {
                if (quantity === null) delete def.engineering_type; else def.engineering_type = quantity;
                const before = wwCcDraftWorkspace.session;
                const result = wwCcDraftWorkspace.commands.assignSelected(before.sessionId), after = wwCcDraftWorkspace.session;
                const expected = !['Voltage', 'Current', 'Power', 'Frequency', 'ROCOF'].includes(quantity) || quantity === (role === 'voltage' ? 'Voltage' : 'Current');
                if (result) for (const o of after.occurrences) wwCcDraftWorkspace.commands.removeOccurrence(after.sessionId, o.instanceId);
                return { role, origin, quantity, result, expected, unchanged: before === after };
            });
            def.engineering_type = old; return output;
        }, { d, role, origin }));
    }
    for (const r of results) { expect(r.result, JSON.stringify(r)).toBe(r.expected); if (!r.expected) expect(r.unchanged).toBe(true); }
    // A stale enabled row must also read the current producer before selection.
    await choose(page, raw(d.b, 'IA'));
    const selectionGuard = await page.evaluate(id => {
        const c = ww.sourceChannelsData.get(id).analog_channels.find(c => c.name === 'IA'), old = c.engineering_type;
        const node = [...document.querySelectorAll('[data-channel-key]')].find(n => n.dataset.channelKey === 'raw:analog:' + id + '::IA');
        c.engineering_type = 'Voltage'; node.removeAttribute('aria-disabled'); node.click();
        const selected = wwCcAvailableNavigator.selectedKey; c.engineering_type = old; return selected;
    }, d.a);
    expect(selectionGuard).toBe(raw(d.b, 'IA'));
    fs.writeFileSync(evidencePath('quantity-matrix.json'), JSON.stringify(results, null, 2));
});

for (const kind of ['automatic', 'candidate']) test(`atomic ${kind} application rechecks current role quantities and preserves all refs`, async ({ page }) => {
    test.setTimeout(120000); const d = await setup(page), dto = kind === 'automatic' ? d.pairs : candidates(d, 'cross_source');
    await page.route('**/vi-pairs', route => route.fulfill({ json: dto }));
    await open(page); await expect(page.locator('#wwCcPowerDiscovery')).toBeHidden();
    await page.locator('#wwCcPowerChoose').click();
    const pair = kind === 'automatic' ? dto.automatic_pairs[0] : dto.candidates_needing_confirmation[0];
    const proposed = kind === 'automatic' ? pair.voltage_channel : pair.voltage_refs[0];
    const before = await session(page);
    if (kind === 'candidate') { await page.locator('#wwCcPowerPair').selectOption(pair.pair_id); await expect(page.locator('#wwCcPowerConfirm')).toBeEnabled(); }
    if (kind === 'automatic') await waitAutomaticPicker(page, before, pair);
    // Preserve same-turn producer mutation/change after current picker readiness.
    await page.evaluate(({ proposed, kind, pairId, expected }) => {
        if (kind === 'automatic' && !Object.entries(expected).every(([key, value]) => wwCcDraftWorkspace.session?.[key] === value)) throw new Error('Automatic picker owner changed');
        const c = ww.sourceChannelsData.get(proposed.source_id).analog_channels.find(c => c.name === proposed.channel_name);
        c.engineering_type = 'Current';
        if (kind === 'automatic') { const control = document.getElementById('wwCcPowerPair'); control.value = pairId; control.dispatchEvent(new Event('change', { bubbles: true })); }
        else document.getElementById('wwCcPowerConfirm').click();
    }, { proposed, kind, pairId: pair.pair_id, expected: pickerOwner(before) });
    await frame(page); expect(await session(page)).toEqual(before);
    await expect(page.locator('#wwCcPowerAssociation')).toContainText('Current channel cannot be assigned to the Voltage role.');
    await expect(page.locator('#wwCcOperandSelection')).toBeHidden();
    await shot(page, kind + '-incompatible-pair');
});

test('assigned raw mismatch and hidden selection retain refs; epoch retirement removes restrictions before C1', async ({ page }) => {
    test.setTimeout(120000); const d = await setup(page);
    await page.route('**/vi-pairs', route => route.fulfill({ json: d.pairs }));
    await open(page); await page.locator('[data-power-role=current]').click(); await choose(page, raw(d.a, 'IA'));
    await page.locator('#wwCcOperandAssign').click(); await frame(page);
    const assigned = await session(page);
    await page.locator('#wwCcAvailableSearch').fill('hide selected original'); await frame(page);
    await page.evaluate(id => {
        ww.sourceChannelsData.get(id).analog_channels.find(c => c.name === 'IA').engineering_type = 'Voltage';
        wwSignalCataloguePublish({ type: 'updated', origin: 'raw', keys: wwSignalCatalogueRawKeysForSource(id) });
    }, d.a);
    await expect(page.locator('[data-role=current]')).toHaveAttribute('data-state', 'blocked');
    await expect(page.locator('[data-role=current]')).toContainText('Voltage channel cannot be assigned to the Current role.');
    expect(await selected(page)).toBe(raw(d.a, 'IA')); expect(await session(page)).toEqual(assigned);
    expect(await page.evaluate(id => wwCcDraftWorkspace.commands.assignSelected(id), assigned.sessionId)).toBe(false);
    expect(await session(page)).toEqual(assigned);
    await page.locator('#wwCcAvailableSearch').fill(''); await frame(page);
    expect(await page.locator('#wwCcAvailableList [aria-disabled=true]').count()).toBeGreaterThan(0);
    const retired = await page.evaluate(id => { ww.epoch++; return wwCcDraftWorkspace.commands.assignSelected(id); }, assigned.sessionId);
    expect(retired).toBe(false); expect(await session(page)).toBe(null);
    await expect(page.locator('#wwCcEditor')).toBeHidden();
    await expect(page.locator('#wwCcAvailableList [aria-disabled=true]')).toHaveCount(0);
    await open(page, 'rms'); await expect(page.locator('#wwCcAvailableList [aria-disabled=true]')).toHaveCount(0);
    await choose(page, raw(d.a, 'IA')); await page.locator('#wwCcOperandAssign').click(); await frame(page);
    expect((await session(page)).occurrences[0].channelRef).toEqual(ref(d.a, 'IA'));
});

const pickerOwner = s => Object.fromEntries(['sessionId', 'operationId', 'workspaceId', 'workspaceEpoch', 'editVersion'].map(key => [key, s[key]]));
async function automaticPickerState(page, expected, pair) {
    return page.evaluate(({ expected, pair }) => {
        const s = wwCcDraftWorkspace.session, picker = document.getElementById('wwCcPowerPicker');
        const select = document.getElementById('wwCcPowerPair'), discovery = document.getElementById('wwCcPowerDiscovery');
        const visible = e => !!e && e.getClientRects().length > 0 && getComputedStyle(e).visibility !== 'hidden';
        const sameOwner = !!s && Object.entries(expected).every(([key, value]) => s[key] === value)
            && currentWorkspaceId() === expected.workspaceId && ww.epoch === expected.workspaceEpoch;
        const matching = [...select.options].filter(option => option.value === pair.pair_id && option.textContent === pair.display_label);
        let supplied = []; try { supplied = JSON.parse(select.dataset.options || '[]'); } catch {}
        const dtoOption = supplied.some(([id, label]) => id === pair.pair_id && label === pair.display_label);
        const operation = document.getElementById('wwCcOperandOperation').textContent;
        const discoveryReady = discovery.hidden && discovery.textContent === '' && !select.disabled;
        return { ready: sameOwner && visible(picker) && visible(select) && discoveryReady && matching.length === 1 && dtoOption
                && operation === WW_CC_OPERATIONS[expected.operationId].label,
            expected, current: s ? Object.fromEntries(Object.keys(expected).map(key => [key, s[key]])) : null,
            sameOwner, pickerVisible: visible(picker), selectEnabled: !select.disabled,
            optionCount: select.options.length, exactOptions: matching.length, dtoOption,
            pairId: pair.pair_id, selectedValue: select.value, discoveryReady, operation };
    }, { expected: pickerOwner(expected), pair });
}
async function waitAutomaticPicker(page, expected, pair) {
    await expect.poll(async () => (await automaticPickerState(page, expected, pair)).ready).toBe(true);
    const select = page.locator('#wwCcPowerPair');
    await expect(page.locator('#wwCcPowerPicker')).toBeVisible();
    await expect(select).toBeVisible(); await expect(select).toBeEnabled();
    await expect(select.locator(`option[value="${pair.pair_id}"]`)).toHaveCount(1);
    await expect(select.locator(`option[value="${pair.pair_id}"]`)).toHaveText(pair.display_label);
    return automaticPickerState(page, expected, pair);
}

for (const populated of [false, true]) test(`automatic refusal waits for actual renderer and retains ${populated ? 'populated' : 'empty'} owner; retired session options cannot pass`, async ({ page }, info) => {
    test.setTimeout(120000);
    const d = await setup(page); await page.route('**/vi-pairs', route => route.fulfill({ json: d.pairs }));
    await open(page); await expect(page.locator('#wwCcPowerDiscovery')).toBeHidden();
    if (populated) {
        await page.locator('[data-power-role="voltage"]').click(); await choose(page, raw(d.a, 'VA'));
        await page.locator('#wwCcOperandAssign').click(); await frame(page);
        await page.locator('[data-power-role="current"]').click(); await choose(page, raw(d.a, 'IA'));
        await page.locator('#wwCcOperandAssign').click(); await frame(page);
    }
    const before = await session(page), pair = d.pairs.automatic_pairs[0];
    expect(before.occurrences).toHaveLength(populated ? 2 : 0);
    await page.evaluate(() => {
        const native = window.requestAnimationFrame;
        window.atomicNativeFrame = native; window.atomicHeldRenderer = null;
        window.requestAnimationFrame = function(callback) {
            if (callback.name === 'render' && callback.toString().includes('wwCcPowerPairing')) {
                return native.call(this, timestamp => { window.atomicHeldRenderer = { callback, timestamp }; });
            }
            return native.call(this, callback);
        };
    });
    let pending;
    try {
        await page.locator('#wwCcPowerChoose').click();
        await expect.poll(() => page.evaluate(() => !!atomicHeldRenderer)).toBe(true);
        pending = await automaticPickerState(page, before, pair);
        expect(pending.sameOwner).toBe(true); expect(pending.ready).toBe(false);
        expect(pending.pickerVisible).toBe(false); expect(pending.optionCount).toBe(0);
        expect(await session(page)).toEqual(before);
    } finally {
        await page.evaluate(() => {
            window.requestAnimationFrame = atomicNativeFrame;
            const held = atomicHeldRenderer; atomicHeldRenderer = null; if (held) held.callback(held.timestamp);
        });
    }
    const ready = await waitAutomaticPicker(page, before, pair);
    // Keep mutation + dispatch in one JS turn: no intervening catalogue render
    // may repair the deliberately stale DTO before the atomic guard rechecks it.
    await page.evaluate(({ pair, expected }) => {
        const s = wwCcDraftWorkspace.session;
        if (!Object.entries(expected).every(([key, value]) => s?.[key] === value)) throw new Error('Automatic picker owner changed');
        window.atomicOwnerBefore = s;
        ww.sourceChannelsData.get(pair.voltage_channel.source_id).analog_channels.find(c => c.name === pair.voltage_channel.channel_name).engineering_type = 'Current';
        const select = document.getElementById('wwCcPowerPair'); select.value = pair.pair_id;
        select.dispatchEvent(new Event('change', { bubbles: true }));
    }, { pair, expected: pickerOwner(before) });
    await expect(page.locator('#wwCcPowerAssociation')).toContainText('Current channel cannot be assigned to the Voltage role.');
    await expect(page.locator('#wwCcOperandSelection')).toBeHidden();
    expect(await page.evaluate(() => wwCcDraftWorkspace.session === atomicOwnerBefore)).toBe(true);
    const after = await session(page); expect(after).toEqual(before);
    expect(after.editVersion).toBe(before.editVersion);
    expect(after.occurrences.map(o => o.instanceId)).toEqual(before.occurrences.map(o => o.instanceId));
    expect(after.occurrences.map(o => o.channelRef)).toEqual(before.occurrences.map(o => o.channelRef));
    const message = await page.locator('#wwCcPowerAssociation').textContent();
    // Use a real exit/reopen. The same option ID in a new operation/session is
    // valid for that session, but cannot satisfy a retired owner's readiness.
    await leave(page); await open(page, 'reactive_power'); await page.locator('#wwCcPowerChoose').click();
    const replacement = await session(page); expect(replacement.sessionId).not.toBe(before.sessionId);
    const replacementReady = await waitAutomaticPicker(page, replacement, pair);
    const stale = await automaticPickerState(page, before, pair);
    expect(replacementReady.ready).toBe(true); expect(stale.exactOptions).toBe(1); expect(stale.ready).toBe(false); expect(stale.sameOwner).toBe(false);
    await info.attach('automatic-picker-ownership', { body: JSON.stringify({ populated, pair, before, pending, ready, after, message, replacementReady, stale }, null, 2), contentType: 'application/json' });
});

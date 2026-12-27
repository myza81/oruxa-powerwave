const { evidencePath } = require('./support/evidence_paths');
const { test, expect } = require('./support/test');
const { routeConfig } = require('./support/relay_import_helpers');
const { openAvailable } = require('./support/calculated_channels_available');
const fs = require('node:fs'), path = require('node:path');


const frame = p => p.evaluate(() => new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r))));
const session = p => p.evaluate(() => wwCcDraftWorkspace.session);
const selected = p => p.evaluate(() => wwCcAvailableNavigator.selectedKey);
const input = p => p.locator('#wwCcOperandList > [data-occurrence-id]');
async function channel(p, key) {
    const rows = p.locator('#wwCcAvailableList [data-channel-key]');
    const index = await rows.evaluateAll((nodes, key) => nodes.findIndex(n => n.dataset.channelKey === key), key);
    expect(index, key).toBeGreaterThanOrEqual(0); return rows.nth(index);
}
async function choose(p, key) { await (await channel(p, key)).click(); await frame(p); }
async function assign(p, key) { await choose(p, key); await p.locator('#wwCcOperandAssign').click(); await frame(p); }
async function remove(p, expectedRef) {
    const before = await session(p);
    expect(before.occurrences).toHaveLength(1);
    const occurrence = before.occurrences[0];
    expect(occurrence.channelRef).toEqual(expectedRef);
    expect(occurrence.instanceId).toBeTruthy();
    // Programmatic assignment commits the owner before its scheduled render.
    // Wait for this exact occurrence, rather than conditionally skipping Remove.
    const row = p.locator(`#wwCcOperandList > [data-occurrence-id="${occurrence.instanceId}"]`);
    await expect(row).toBeVisible();
    const button = row.locator('[data-operand-action=remove]');
    await expect(button).toBeVisible(); await expect(button).toBeEnabled();
    await button.click();
    await expect.poll(async () => (await session(p)).occurrences).toEqual([]);
    await expect(input(p)).toHaveCount(0);
    const after = await session(p);
    expect(after.sessionId).toBe(before.sessionId);
    expect(after.editVersion).toBe(before.editVersion + 1);
}
async function publish(p, key) {
    await p.evaluate(key => wwSignalCataloguePublish({ type: 'updated', origin: key.startsWith('raw:') ? 'raw' : 'calculated', keys: [key] }), key);
    if (await p.locator('#wwCcEditor').isVisible()) await expect(p.locator('#wwCcAvailableList')).toHaveAttribute('aria-busy', 'false');
    await frame(p);
}
async function classification(p, ref, quantity) {
    await p.evaluate(({ ref, quantity }) => {
        const d = ref.kind === 'source' ? ww.sourceChannelsData.get(ref.source_id).analog_channels.find(c => c.name === ref.channel_name)
            : ww.calculatedChannels.get(ref.calculated_channel_id);
        if (quantity === '__missing__') delete d.engineering_type; else d.engineering_type = quantity;
    }, { ref, quantity });
}
async function shot(p, name) { await frame(p); await p.mouse.move(1, 1); await p.screenshot({ path: evidencePath(name + '.png') }); }
async function setup(p, theme) {
    await p.setViewportSize({ width: 1440, height: 1000 });
    await p.addInitScript(t => localStorage.setItem('powerwave.theme', t), theme);
    await routeConfig(p); await p.goto('/index.html?ccEditor=foundation');
    const names = ['FREQ', 'UNCLASSIFIED', 'CURRENT', 'VOLTAGE', 'POWER', 'RATE'];
    const units = ['Hz', 'pu', 'A', 'V', 'W', 'Hz/s'];
    const cfg = ['ROCOF UAT,QUANTITY_SYNTH,1999', '6,6A,0D',
        ...names.map((n, i) => `${i + 1},${n},,,${units[i]},1,0,0,-999999,999999,1,1,P`),
        '50', '1', '1000,4001', '06/03/2026,10:00:00.000000', '06/03/2026,10:00:00.000000', 'ASCII', '1'].join('\r\n') + '\r\n';
    const dat = Array.from({ length: 4001 }, (_, i) => [i + 1, i * 1000, 50 + i / 10000, Math.sin(i / 10), Math.sin(i / 10), 110 * Math.sin(i / 10), 2, .1].join(',')).join('\r\n') + '\r\n';
    await p.locator('#wwRdUploadBtn').click();
    for (const [i, ext, text] of [[0, 'cfg', cfg], [1, 'dat', dat]])
        await p.locator('#uploadModalFile_' + i).setInputFiles({ name: 'rocof-quantity.' + ext, mimeType: 'application/octet-stream', buffer: Buffer.from(text) });
    await p.locator('#uploadModalSubmitBtn').click(); await expect(p.locator('#uploadModalOverlay')).toBeHidden();
    const d = await p.evaluate(async () => {
        const sourceId = [...ww.sourceChannelsData.keys()][0], prefix = apiBaseUrl() + '/api/v1/workspaces/' + currentWorkspaceId();
        const original = Object.fromEntries(ww.sourceChannelsData.get(sourceId).analog_channels.map(c => [c.name, c.engineering_type]));
        const names = { Frequency: 'FREQ', Undefined: 'UNCLASSIFIED', Current: 'CURRENT', Voltage: 'VOLTAGE', Power: 'POWER', ROCOF: 'RATE' };
        const refs = {}, created = {};
        for (const [quantity, name] of Object.entries(names)) {
            const ref = { kind: 'source', source_id: sourceId, channel_name: name };
            const response = await fetch(prefix + '/calculated-channels', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({
                name: 'Calculated ' + quantity, operation: quantity === 'ROCOF' ? 'rocof' : 'multiply_constant',
                inputs: [{ ...ref, channel_name: quantity === 'ROCOF' ? 'FREQ' : name }], parameters: quantity === 'ROCOF' ? {} : { constant: 1 }
            }) });
            if (!response.ok) throw new Error(await response.text());
            const calc = await response.json(); created[quantity] = calc.engineering_type;
            refs[quantity] = { raw: { key: 'raw:analog:' + sourceId + '::' + name, ref },
                calculated: { key: 'calculated:' + calc.id, ref: { kind: 'calculated', calculated_channel_id: calc.id } } };
        }
        await wwFetchCalculatedChannels(); return { sourceId, original, created, refs };
    });
    expect(d.original).toEqual({ FREQ: 'Frequency', UNCLASSIFIED: 'Undefined', CURRENT: 'Current', VOLTAGE: 'Voltage', POWER: 'Power', RATE: 'Undefined' });
    expect(d.created).toEqual({ Frequency: 'Frequency', Undefined: 'Undefined', Current: 'Current', Voltage: 'Voltage', Power: 'Power', ROCOF: 'ROCOF' });
    // COMTRADE's existing unit classifier does not classify Hz/s as ROCOF.
    // Only this original-channel ROCOF case is a synthetic producer projection;
    // the calculated ROCOF above is a real backend-evaluated saved result.
    await classification(p, d.refs.ROCOF.raw.ref, 'ROCOF'); await publish(p, d.refs.ROCOF.raw.key);
    await p.locator('#mainNavCalculatedChannelsBtn').click(); await openAvailable(p, 'rocof'); await frame(p);
    return d;
}

for (const theme of ['light', 'dark']) test(`ROCOF ${theme}: exact classification matrix, stale DOM/command guards and retained assigned identity`, async ({ page }) => {
    test.setTimeout(150000); const d = await setup(page, theme), requests = [], evidence = [];
    page.on('request', r => { if (r.url().includes('/api/') && !/\/calculated-channels\/preflight|\/nominal-frequency$|\/waveform(\?|$)/.test(r.url())) requests.push(r.method() + ' ' + r.url()); });
    for (const origin of ['raw', 'calculated']) {
        const target = d.refs.Frequency[origin];
        for (const quantity of ['Frequency', 'Undefined', 'Current', 'Voltage', 'Power', 'ROCOF', '__missing__', null, '', 'FutureQuantity', 'frequency', 'Undefined ']) {
            await classification(page, target.ref, 'Frequency'); await publish(page, target.key); await choose(page, target.key);
            // Change the producer without publishing: DOM still says enabled.
            await expect(page.locator('#wwCcOperandAssign')).toBeEnabled();
            const before = await session(page); await classification(page, target.ref, quantity);
            const allowed = quantity === 'Frequency' || quantity === 'Undefined';
            const result = await page.evaluate(() => wwCcDraftWorkspace.commands.assignSelected(wwCcDraftWorkspace.session.sessionId));
            expect(result, origin + ':' + quantity).toBe(allowed);
            if (allowed) { expect((await session(page)).occurrences[0].channelRef).toEqual(target.ref); await remove(page, target.ref); }
            else expect(await session(page)).toEqual(before);
            await publish(page, target.key);
            const node = await channel(page, target.key);
            if (allowed) { await expect(node).not.toHaveAttribute('aria-disabled', 'true'); await expect(page.locator('#wwCcOperandAssign')).toBeEnabled(); }
            else {
                await expect(node).toHaveAttribute('aria-disabled', 'true'); await expect(page.locator('#wwCcOperandAssign')).toBeDisabled();
                await expect(page.locator('#wwCcOperandActionReason')).toContainText('ROCOF requires a Frequency or Undefined channel.');
                if (['__missing__', null, '', 'FutureQuantity', 'frequency', 'Undefined '].includes(quantity)) await expect(node).toHaveAttribute('aria-description', /missing or unrecognized/);
                // Stale enabled + and direct replacement reject identically.
                await page.locator('#wwCcOperandAssign').evaluate(n => { n.disabled = false; n.click(); }); await frame(page);
                expect(await session(page)).toEqual(before);
            }
            evidence.push({ origin, quantity, result, allowed });
        }
        await classification(page, target.ref, 'Frequency'); await publish(page, target.key);
        const safe = d.refs.Undefined[origin]; await choose(page, safe.key);
        // Stale enabled navigator row must re-read producer metadata on mouse/keys.
        await classification(page, target.ref, 'Current');
        const node = await channel(page, target.key); await node.evaluate(n => { n.removeAttribute('aria-disabled'); n.click(); });
        await node.focus(); await page.keyboard.press('Enter'); await page.keyboard.press('Space'); expect(await selected(page)).toBe(safe.key);
        await classification(page, target.ref, 'Frequency'); await publish(page, target.key); await assign(page, target.key);
        const assigned = await session(page); await classification(page, target.ref, 'Current'); await publish(page, target.key);
        await expect(input(page)).toHaveAttribute('data-state', 'blocked'); await expect(input(page)).toContainText('classified as Current');
        expect(await session(page)).toEqual(assigned); await expect(input(page).locator('[data-operand-action=remove]')).toBeEnabled();
        await shot(page, `${theme}-${origin}-assigned-became-incompatible`);
        await page.setViewportSize({ width: 640, height: 800 }); await frame(page);
        const removeButton = input(page).locator('[data-operand-action=remove]'); await removeButton.scrollIntoViewIfNeeded();
        expect(await removeButton.evaluate(n => { const r = n.getBoundingClientRect(); return document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2) === n; })).toBe(true);
        await removeButton.focus(); await expect(removeButton).toBeFocused();
        await shot(page, `${theme}-640-${origin}-assigned-became-incompatible`);
        await page.setViewportSize({ width: 1440, height: 1000 }); await frame(page);
        expect(await page.evaluate(() => wwCcDraftWorkspace.commands.assignSelected(wwCcDraftWorkspace.session.sessionId))).toBe(false);
        // Selected replacement was allowed, but its metadata changes before +.
        await choose(page, safe.key); await classification(page, safe.ref, 'Voltage');
        await page.locator('#wwCcOperandAssign').evaluate(n => { n.disabled = false; n.click(); }); await frame(page);
        expect(await session(page)).toEqual(assigned); await classification(page, safe.ref, 'Undefined'); await publish(page, safe.key);
        // Temporary inventory absence differs from an authoritative removed event.
        await page.evaluate(({ ref, key }) => {
            window.rocofSavedProjection = ref.kind === 'source'
                ? ww.sourceChannelsData.get(ref.source_id).analog_channels.find(c => c.name === ref.channel_name)
                : ww.calculatedChannels.get(ref.calculated_channel_id);
            if (ref.kind === 'source') ww.sourceChannelsData.get(ref.source_id).analog_channels = ww.sourceChannelsData.get(ref.source_id).analog_channels.filter(c => c.name !== ref.channel_name);
            else ww.calculatedChannels.delete(ref.calculated_channel_id);
            wwSignalCataloguePublish({ type: 'updated', origin: ref.kind === 'source' ? 'raw' : 'calculated', keys: [key] });
        }, target); await frame(page);
        await expect(input(page)).toHaveAttribute('data-state', 'unavailable'); expect(await session(page)).toEqual(assigned);
        await page.evaluate(key => wwSignalCataloguePublish({ type: 'removed', origin: key.startsWith('raw:') ? 'raw' : 'calculated', keys: [key] }), target.key); await frame(page);
        await expect(input(page)).toHaveAttribute('data-state', 'unresolved'); expect(await session(page)).toEqual(assigned);
        await page.evaluate(({ ref, key }) => {
            rocofSavedProjection.engineering_type = 'Frequency';
            if (ref.kind === 'source') ww.sourceChannelsData.get(ref.source_id).analog_channels.push(rocofSavedProjection);
            else ww.calculatedChannels.set(ref.calculated_channel_id, rocofSavedProjection);
            wwSignalCataloguePublish({ type: 'added', origin: ref.kind === 'source' ? 'raw' : 'calculated', keys: [key] });
        }, target); await frame(page);
        await expect(input(page)).toHaveAttribute('data-state', 'provisional'); expect(await session(page)).toEqual(assigned);
        await choose(page, safe.key); await page.locator('#wwCcOperandAssign').click(); await frame(page);
        expect((await session(page)).occurrences[0].channelRef).toEqual(safe.ref);
        expect((await session(page)).occurrences[0].instanceId).not.toBe(assigned.occurrences[0].instanceId); await remove(page, safe.ref);
        await classification(page, target.ref, 'Frequency'); await publish(page, target.key); await choose(page, target.key);
        const blockers = origin === 'raw' ? [['calibration_status', 'invalid']]
            : [['frequency_staleness', { state: 'stale' }], ['timing_status', 'incompatible'], ['calibration_provenance_status', 'blocked_invalid'], ['calibration_provenance_status', 'blocked_structural']];
        for (const [field, value] of blockers) {
            const check = await page.evaluate(({ ref, field, value }) => {
                const d = ref.kind === 'source' ? ww.sourceChannelsData.get(ref.source_id).analog_channels.find(c => c.name === ref.channel_name) : ww.calculatedChannels.get(ref.calculated_channel_id);
                const old = d[field], before = wwCcDraftWorkspace.session; d[field] = value;
                const result = wwCcDraftWorkspace.commands.assignSelected(before.sessionId), unchanged = before === wwCcDraftWorkspace.session;
                if (old === undefined) delete d[field]; else d[field] = old; return { field, result, unchanged };
            }, { ref: target.ref, field, value }); expect(check.result).toBe(false); expect(check.unchanged).toBe(true); evidence.push({ origin, ...check });
        }
    }
    expect(requests).toEqual([]);
    fs.writeFileSync(evidencePath(`projected-${theme}.json`), JSON.stringify({ fixture: 'explicit synthetic producer metadata and inventory projections', requests, evidence }, null, 2));
});

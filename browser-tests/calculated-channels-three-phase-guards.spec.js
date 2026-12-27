const { evidencePath } = require('./support/evidence_paths');
const { test, expect } = require('./support/test');
const { setup, open, choose, assign, leave, raw, ref, session, frame, operations, roleIds, names, serialized } = require('./support/calculated_channels_three_phase_assignment');
const fs = require('node:fs'), path = require('node:path');
test.setTimeout(180000);

async function retained(page, key) {
    await page.locator('#wwCcPowerChoose').click(); await choose(page, key); await page.locator('#wwCcPowerCancel').click(); await frame(page);
}
const selected = page => page.evaluate(() => wwCcAvailableNavigator.selectedKey);

test('stale target DOM cannot invent a seventh role or bypass the bounded owner command', async ({ page }) => {
    const d = await setup(page); await open(page); await choose(page, raw(d.a, 'FIRST BAY VA'));
    const empty = await session(page);
    await page.locator('[data-power-role=pair1_voltage]').evaluate(node => { node.dataset.powerRole = 'invented_role'; node.click(); node.dataset.powerRole = 'pair1_voltage'; });
    await frame(page); await expect(page.locator('[data-power-role][aria-pressed=true]')).toHaveCount(0);
    expect(await page.evaluate(id => wwCcDraftWorkspace.commands.assignSelected(id), empty.sessionId)).toBe(false);
    expect(await session(page)).toEqual(empty);
});

for (const operation of operations) test(`${operation}: every role, live quantity/duplicate commands, stale DOM, mouse and keyboard restrictions`, async ({ page }) => {
    const d = await setup(page); await open(page, operation); await expect(page.locator('#wwCcPowerDiscovery')).toBeHidden();
    const results = [], key = raw(d.a, 'FIRST BAY VA');
    for (const role of roleIds) {
        await retained(page, key); await page.locator(`[data-power-role=${role}]`).click();
        results.push(...await page.evaluate(({ id, role }) => {
            const c = ww.sourceChannelsData.get(id).analog_channels.find(c => c.name === 'FIRST BAY VA'), old = c.engineering_type;
            const quantities = ['Voltage', 'Current', 'Power', 'Frequency', 'ROCOF', 'Undefined', null, 'Unrecognized'];
            const kind = wwCcPowerRoles(wwCcDraftWorkspace.session.operationId).find(r => r.id === role).kind;
            const result = quantities.map(quantity => {
                if (quantity === null) delete c.engineering_type; else c.engineering_type = quantity;
                const before = wwCcDraftWorkspace.session, permitted = !['Voltage', 'Current', 'Power', 'Frequency', 'ROCOF'].includes(quantity)
                    || quantity === (kind === 'voltage' ? 'Voltage' : 'Current');
                const applied = wwCcDraftWorkspace.commands.assignSelected(before.sessionId), after = wwCcDraftWorkspace.session;
                if (applied) for (const occurrence of after.occurrences) wwCcDraftWorkspace.commands.removeOccurrence(after.sessionId, occurrence.instanceId);
                return { role, quantity, applied, permitted, unchanged: before === after };
            }); c.engineering_type = old; return result;
        }, { id: d.a, role }));
    }
    for (const r of results) { expect(r.applied, JSON.stringify(r)).toBe(r.permitted); if (!r.permitted) expect(r.unchanged).toBe(true); }
    await frame(page);
    // Assign a reference, then retain that exact identity under a different target.
    await assign(page, 'pair1_voltage', key); const assigned = await session(page);
    await retained(page, key); await page.locator('[data-power-role=pair2_voltage]').click(); await frame(page);
    await expect(page.locator('#wwCcOperandActionReason')).toHaveText('Already assigned to Pair 1 Voltage.');
    expect(await selected(page)).toBe(key); expect(await session(page)).toEqual(assigned);
    await page.locator('#wwCcAvailableSearch').fill('hide the retained selection'); await frame(page);
    expect(await page.evaluate(id => wwCcDraftWorkspace.commands.assignSelected(id), assigned.sessionId)).toBe(false);
    expect(await session(page)).toEqual(assigned); await page.locator('#wwCcAvailableSearch').fill(''); await frame(page);
    const alternate = raw(d.b, 'SECOND BAY VA'); await choose(page, alternate);
    // Hit-testing plus actual pointer activation of the disabled retained ref.
    const hit = await page.locator('[data-channel-key]').evaluateAll((nodes, key) => {
        const n = nodes.find(n => n.dataset.channelKey === key); n.scrollIntoView({ block: 'nearest' });
        const r = n.getBoundingClientRect(), x = r.x + r.width / 2, y = r.y + r.height / 2;
        return { x, y, key: document.elementFromPoint(x, y)?.closest('[data-channel-key]')?.dataset.channelKey, disabled: n.getAttribute('aria-disabled') };
    }, key);
    expect(hit.key).toBe(key); expect(hit.disabled).toBe('true'); await page.mouse.click(hit.x, hit.y); expect(await selected(page)).toBe(alternate);
    await page.keyboard.press('Enter'); await page.keyboard.press('Space'); expect(await selected(page)).toBe(alternate);
    await page.locator('[data-channel-key]').evaluateAll((nodes, key) => { const n = nodes.find(n => n.dataset.channelKey === key); n.removeAttribute('aria-disabled'); n.click(); }, key);
    expect(await selected(page)).toBe(alternate);
    // Calculated producer fields use the same live guard, not raw-only metadata.
    await retained(page, 'calculated:' + d.calc.id); await page.locator('[data-power-role=pair3_current]').click();
    const calcGuard = await page.evaluate(id => {
        const c = ww.calculatedChannels.get(id), old = c.engineering_type; c.engineering_type = 'Voltage';
        const applied = wwCcDraftWorkspace.commands.assignSelected(wwCcDraftWorkspace.session.sessionId); c.engineering_type = old; return applied;
    }, d.calc.id);
    expect(calcGuard).toBe(false); expect(await session(page)).toEqual(assigned);
    await page.locator('#wwCcOperandAssign').click(); await frame(page); const withCalc = await session(page);
    await page.evaluate(id => { ww.calculatedChannels.get(id).engineering_type = 'Voltage'; wwSignalCataloguePublish({ type: 'updated', origin: 'calculated', keys: ['calculated:' + id] }); }, d.calc.id);
    await expect(page.locator('[data-role=pair3_current]')).toHaveAttribute('data-state', 'blocked'); expect(await session(page)).toEqual(withCalc);
    await expect(page.locator('[data-power-clear=pair3_current]')).toBeEnabled();
    fs.writeFileSync(evidencePath(operation + '-guard-matrix.json'), JSON.stringify(results, null, 2));
});

for (const defect of ['duplicate', 'quantity', 'calibration', 'stale-signature']) test(`automatic set refuses ${defect} atomically with existing refs intact`, async ({ page }) => {
    const d = await setup(page), dto = structuredClone(d.pairs), set = dto.three_phase_complete_sets[0];
    if (defect === 'duplicate') set.pairs[1].voltage_channel = structuredClone(set.pairs[0].voltage_channel);
    let discoverySession = null;
    await page.route('**/vi-pairs', async route => {
        discoverySession = await session(page);
        await route.fulfill({ json: dto });
    });
    await open(page); await expect(page.locator('#wwCcPowerDiscovery')).toBeHidden();
    await assign(page, 'pair3_current', 'calculated:' + d.calc.id); const before = await session(page);
    expect(discoverySession.sessionId).toBe(before.sessionId);
    expect(discoverySession.operationId).toBe(operations[0]);
    expect(discoverySession.workspaceId).toBe(before.workspaceId);
    expect(discoverySession.workspaceEpoch).toBe(before.workspaceEpoch);
    await page.locator('#wwCcPowerChoose').click();
    const picker = page.locator('#wwCcPowerPair');
    await expect(page.locator('#wwCcPowerPicker')).toBeVisible();
    await expect(picker).toBeVisible(); await expect(picker).toBeEnabled();
    // The accepted DTO and its rendered option must belong to this still-active
    // session before a deliberately stale producer is injected. Never dispatch
    // a change against an absent option (the historical empty-message race).
    await expect.poll(() => picker.evaluate((select, expected) => {
        const s = wwCcDraftWorkspace.session;
        const option = [...select.options].find(o => o.value === expected.setId);
        return s?.sessionId === expected.sessionId && s.operationId === expected.operationId
            && s.workspaceId === expected.workspaceId && s.workspaceEpoch === expected.workspaceEpoch
            && option?.textContent === expected.label && !option.disabled;
    }, { sessionId: before.sessionId, operationId: before.operationId, workspaceId: before.workspaceId,
        workspaceEpoch: before.workspaceEpoch, setId: set.set_id, label: set.display_label })).toBe(true);
    await expect(page.locator('#wwCcPowerConfirm')).toBeHidden(); // Complete sets apply on native selection.
    await page.evaluate(({ voltage, defect }) => {
        const c = ww.sourceChannelsData.get(voltage.source_id).analog_channels.find(c => c.name === voltage.channel_name);
        if (defect === 'quantity') c.engineering_type = 'Current';
        if (defect === 'calibration') c.calibration_status = 'invalid';
        if (defect === 'stale-signature') c.unit = 'kV';
    }, { voltage: set.pairs[0].voltage_channel, defect });
    await picker.focus(); await expect(picker).toBeFocused();
    await picker.selectOption(set.set_id);
    await frame(page); expect(await session(page)).toEqual(before); expect(await serialized(page)).toBe(null);
    if (defect !== 'stale-signature') await expect(page.locator('#wwCcPowerAssociation')).toContainText(defect === 'duplicate' ? 'Already assigned' : defect === 'quantity' ? 'Current channel cannot' : 'Physical calibration is invalid');
    await expect(page.locator('#wwCcOperandSelection')).toBeHidden();
    // A stale hidden manual + command cannot apply while its transient picker is open.
    expect(await page.evaluate(id => wwCcDraftWorkspace.commands.assignSelected(id), before.sessionId)).toBe(false);
});

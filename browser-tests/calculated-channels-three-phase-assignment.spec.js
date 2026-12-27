const { evidencePath } = require('./support/evidence_paths');
const { test, expect } = require('./support/test');
const { setup, open, choose, assign, leave, protection, raw, ref, session, frame, operations, roleIds, names, serialized, capture } = require('./support/calculated_channels_three_phase_assignment');
test.setTimeout(180000);

test('all three-phase identities: six explicit roles, immutable canonical order, targeted guards and exact independent edits', async ({ page }) => {
    const d = await setup(page), protectedBefore = await protection(page), requests = [];
    await page.waitForLoadState('networkidle'); page.on('request', r => { if (r.url().includes('/api/') && !/\/calculated-channels\/preflight|\/nominal-frequency$|\/waveform(\?|$)/.test(r.url())) requests.push(r.url()); });
    for (const operation of operations) {
        await open(page, operation); await expect(page.locator('#wwCcPowerDiscovery')).toBeHidden();
        const empty = await session(page); expect(empty.occurrences).toEqual([]); expect(await serialized(page)).toBe(null);
        await expect(page.locator('.ww-cc-power-group')).toHaveCount(3); await expect(page.locator('[data-power-role]')).toHaveCount(6);
        await expect(page.locator('[data-power-role][aria-pressed=true]')).toHaveCount(0);
        await expect(page.locator('#wwCcOperandSelection')).toBeVisible(); await expect(page.locator('#wwCcOperandAssign')).toBeDisabled();
        await choose(page, raw(d.a, names('FIRST BAY')[0])); expect(await session(page)).toEqual(empty);
        await page.locator('[data-power-role=pair1_voltage]').focus(); await page.keyboard.press('Enter'); await frame(page);
        expect(await session(page)).toEqual(empty); await expect(page.locator('#wwCcOperandAssign')).toBeEnabled();
        await page.locator('#wwCcOperandAssign').focus(); await page.keyboard.press('Space'); await frame(page);
        const first = await session(page); expect(first.occurrences[0].channelRef).toEqual(ref(d.a, names('FIRST BAY')[0]));
        expect(await serialized(page)).toBe(null); await expect(page.locator('#wwCcOperandAssign')).toBeDisabled();
        expect(await page.evaluate(id => wwCcDraftWorkspace.commands.assignSelected(id), first.sessionId)).toBe(false);
        expect(await session(page)).toEqual(first);
        // Populate in arbitrary order, using a calculated Current in Pair 3.
        for (const index of [5, 2, 1, 4, 3]) {
            await assign(page, roleIds[index], index === 5 ? 'calculated:' + d.calc.id : raw(d.a, names('FIRST BAY')[index]));
        }
        const full = await session(page); expect(full.occurrences).toHaveLength(6);
        const expected = names('FIRST BAY').map((name, i) => i === 5 ? { kind: 'calculated', calculated_channel_id: d.calc.id } : ref(d.a, name));
        expect(await serialized(page)).toEqual(expected);
        expect(await page.evaluate(() => { const s = wwCcDraftWorkspace.session; return [s, s.occurrences, ...s.occurrences, ...s.occurrences.map(o => o.channelRef), ...wwCcPowerRoles(s.operationId), wwCcDraftWorkspace.serializeInputs(s.sessionId)].every(Object.isFrozen); })).toBe(true);
        await expect(page.locator('[data-operand-action]')).toHaveCount(0);
        // Existing ref in a different role is blocked at all explicit boundaries.
        await page.locator('[data-power-role=pair2_voltage]').click(); await choose(page, raw(d.a, names('FIRST BAY')[0]));
        // The disabled navigator preserves the previous selection; use the picker
        // to retain a hidden selection, then Cancel restores the target.
        await page.locator('#wwCcPowerChoose').click(); await choose(page, raw(d.a, names('FIRST BAY')[0]));
        await page.locator('#wwCcPowerCancel').click(); await frame(page);
        await expect(page.locator('#wwCcOperandActionReason')).toHaveText('Already assigned to Pair 1 Voltage.');
        await expect(page.locator('#wwCcOperandAssign')).toBeDisabled();
        expect(await page.evaluate(id => wwCcDraftWorkspace.commands.assignSelected(id), full.sessionId)).toBe(false); expect(await session(page)).toEqual(full);
        // Replacing and clearing one role never shifts another role or its id.
        await assign(page, 'pair2_voltage', raw(d.b, names('SECOND BAY')[2])); const replaced = await session(page);
        for (const old of full.occurrences.filter(o => o.role !== 'pair2_voltage')) expect(replaced.occurrences.find(o => o.role === old.role)).toEqual(old);
        await page.locator('[data-power-clear=pair2_voltage]').click(); await frame(page); expect(await serialized(page)).toBe(null);
        expect((await session(page)).occurrences).toHaveLength(5);
        await expect(page.locator('[data-power-role=pair2_voltage]')).toBeFocused();
        await leave(page); await expect(page.locator('#wwCcAvailableList [aria-disabled=true]')).toHaveCount(0);
    }
    expect(requests).toHaveLength(3); expect(requests.every(url => url.endsWith('/vi-pairs'))).toBe(true);
    expect(await protection(page)).toEqual(protectedBefore);
});

test('real complete set: six-ref atomic application, supplied phases, Change/Cancel, Manual and correct discovery baseline', async ({ page }) => {
    const d = await setup(page); await open(page); await expect(page.locator('#wwCcPowerDiscovery')).toBeHidden();
    const empty = await session(page), set = d.pairs.three_phase_complete_sets[0];
    await expect(page.locator('#wwCcPowerChoose')).toHaveAccessibleName('Automatic: choose V-I set'); await expect(page.locator('#wwCcPowerChoose')).toHaveText('Automatic');
    await page.locator('#wwCcPowerChoose').click(); await expect(page.locator('#wwCcOperandSelection')).toBeHidden();
    await page.locator('#wwCcPowerPair').selectOption(set.set_id); await frame(page);
    const applied = await session(page); expect(applied.occurrences).toHaveLength(6); expect(applied.editVersion).toBe(empty.editVersion + 1);
    expect(await serialized(page)).toEqual(set.pairs.flatMap(p => [ref(p.voltage_channel.source_id, p.voltage_channel.channel_name), ref(p.current_channel.source_id, p.current_channel.channel_name)]));
    expect(applied.pairing.mode).toBe('automatic_set'); await expect(page.locator('#wwCcOperandSelection')).toBeHidden();
    for (let i = 0; i < 3; i++) await expect(page.locator(`[data-pair="${i + 1}"] > .ww-cc-power-group-heading`)).toContainText('Phase ' + set.pairs[i].phase);
    await capture(page, 'real-automatic-locked', require("@playwright/test").test.info());
    await page.locator('#wwCcPowerChange').click(); await expect(page.locator('#wwCcOperandSelection')).toBeHidden(); expect(await session(page)).toEqual(applied);
    await page.locator('#wwCcPowerCancel').click(); expect(await session(page)).toEqual(applied);
    await page.locator('#wwCcPowerManual').click(); await frame(page); const manual = await session(page);
    expect(manual.occurrences).toEqual(applied.occurrences); expect(manual.pairing).toBe(null);
    await expect(page.locator('#wwCcOperandSelection')).toBeVisible(); await expect(page.locator('[data-power-role][aria-pressed=true]')).toHaveCount(0);
    for (let i = 0; i < 3; i++) await expect(page.locator(`[data-pair="${i + 1}"] > .ww-cc-power-group-heading`)).toHaveText('Pair ' + (i + 1));
});

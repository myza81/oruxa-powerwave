const { evidencePath } = require('./support/evidence_paths');
const { test, expect } = require('./support/test');
const { setup, open, choose, assign, leave, raw, session, frame, operations, capture } = require('./support/calculated_channels_three_phase_assignment');
test.setTimeout(180000);

test('three-phase request generations, Manual edits, disposed/new sessions and epoch retirement', async ({ page }) => {
    const d = await setup(page), release = []; let count = 0;
    await page.route('**/vi-pairs', async route => {
        const n = count++; await new Promise(resolve => { release[n] = resolve; });
        await route.fulfill({ json: d.pairs }).catch(() => {}); // an intentionally superseded request can be aborted
    });
    await open(page); await expect.poll(() => count).toBe(1);
    await assign(page, 'pair2_current', 'calculated:' + d.calc.id); const manual = await session(page);
    await page.evaluate(id => { ww.sourceChannelsData.get(id).analog_channels[0].phase = 'R'; wwSignalCataloguePublish({ type: 'updated', origin: 'raw', keys: wwSignalCatalogueRawKeysForSource(id) }); }, d.a);
    await expect.poll(() => count).toBe(2); release[1](); await expect(page.locator('#wwCcPowerDiscovery')).toBeHidden();
    release[0](); await frame(page); expect(await session(page)).toEqual(manual);
    await leave(page); await open(page, operations[1]); await expect.poll(() => count).toBe(3);
    await page.locator('#wwCcEditorBack').click(); await expect(page.locator('#wwCcDraftDiscardOverlay')).toBeHidden();
    await open(page, operations[2]); await expect.poll(() => count).toBe(4); const empty = await session(page);
    release[2](); await frame(page); expect(await session(page)).toEqual(empty);
    release[3](); await expect(page.locator('#wwCcPowerDiscovery')).toBeHidden(); expect(await session(page)).toEqual(empty);
    await page.locator('[data-power-role=pair1_voltage]').click(); await frame(page);
    expect(await page.locator('#wwCcAvailableList [aria-disabled=true]').count()).toBeGreaterThan(0);
    expect(await page.evaluate(id => { ww.epoch++; return wwCcDraftWorkspace.commands.assignSelected(id); }, empty.sessionId)).toBe(false);
    expect(await session(page)).toBe(null); await expect(page.locator('#wwCcAvailableList [aria-disabled=true]')).toHaveCount(0);
});

test('genuine source deletion retires the selected set and retains unresolved six-role identities', async ({ page }) => {
    const d = await setup(page); await open(page); await expect(page.locator('#wwCcPowerDiscovery')).toBeHidden();
    const set = d.pairs.three_phase_complete_sets[0]; await page.locator('#wwCcPowerChoose').click(); await page.locator('#wwCcPowerPair').selectOption(set.set_id); await frame(page);
    const applied = await session(page);
    // Explicit fixture lifecycle action on this test-owned workspace, not an
    // editor Delete feature. Exercise the actual producer removal publication.
    await page.evaluate(async id => {
        const response = await fetch(apiBaseUrl() + '/api/v1/workspaces/' + currentWorkspaceId() + '/sources/' + id, { method: 'DELETE' });
        if (!response.ok) throw new Error(await response.text()); await refreshAllSourceViews();
    }, set.source_id);
    await expect.poll(async () => (await session(page)).pairing.status).toBe('retired');
    expect((await session(page)).occurrences).toEqual(applied.occurrences);
    await expect(page.locator('.ww-cc-power-role[data-state=unresolved]')).toHaveCount(6);
    await capture(page, 'actual-source-removal-unresolved', require("@playwright/test").test.info());
    await page.locator('#wwCcPowerManual').click(); await frame(page);
    expect((await session(page)).occurrences).toEqual(applied.occurrences);
    await page.locator('[data-power-clear=pair1_voltage]').click(); await frame(page); expect((await session(page)).occurrences).toHaveLength(5);
});

test('temporary metadata loss, changed raw quantity and existing calculated blockers keep exact assigned refs', async ({ page }) => {
    const d = await setup(page); await open(page); await expect(page.locator('#wwCcPowerDiscovery')).toBeHidden();
    await assign(page, 'pair1_voltage', raw(d.a, 'FIRST BAY VA')); await assign(page, 'pair3_current', 'calculated:' + d.calc.id);
    const before = await session(page);
    await page.evaluate(id => { window.threeRetainedAnalog = ww.sourceChannelsData.get(id).analog_channels; ww.sourceChannelsData.get(id).analog_channels = []; wwSignalCataloguePublish({ type: 'updated', origin: 'raw', keys: [] }); }, d.a);
    await expect(page.locator('[data-role=pair1_voltage]')).toHaveAttribute('data-state', 'unavailable'); expect(await session(page)).toEqual(before);
    await page.evaluate(id => { ww.sourceChannelsData.get(id).analog_channels = threeRetainedAnalog; delete window.threeRetainedAnalog; ww.sourceChannelsData.get(id).analog_channels[0].engineering_type = 'Current'; wwSignalCataloguePublish({ type: 'updated', origin: 'raw', keys: wwSignalCatalogueRawKeysForSource(id) }); }, d.a);
    await expect(page.locator('[data-role=pair1_voltage]')).toHaveAttribute('data-state', 'blocked');
    await expect(page.locator('[data-role=pair1_voltage]')).toContainText('Current channel cannot be assigned to the Voltage role'); expect(await session(page)).toEqual(before);
    for (const [property, value, reason] of [['frequency_staleness', { state: 'stale' }, 'Frequency-stale'], ['timing_status', 'incompatible', 'incompatible input timing'], ['calibration_provenance_status', 'blocked_structural', 'dependency provenance']]) {
        const blocked = await page.evaluate(({ id, property, value }) => {
            const c = ww.calculatedChannels.get(id); window.threeOldField = { had: Object.hasOwn(c, property), value: c[property] }; c[property] = value;
            wwSignalCataloguePublish({ type: 'updated', origin: 'calculated', keys: ['calculated:' + id] });
            return wwCcDraftWorkspace.commands.assignSelected(wwCcDraftWorkspace.session.sessionId);
        }, { id: d.calc.id, property, value });
        expect(blocked).toBe(false); await expect(page.locator('[data-role=pair3_current]')).toContainText(reason); expect(await session(page)).toEqual(before);
        await page.evaluate(({ id, property }) => { const c = ww.calculatedChannels.get(id); if (threeOldField.had) c[property] = threeOldField.value; else delete c[property]; delete window.threeOldField; wwSignalCataloguePublish({ type: 'updated', origin: 'calculated', keys: ['calculated:' + id] }); }, { id: d.calc.id, property });
    }
    await capture(page, 'presentation-assigned-raw-mismatch', require("@playwright/test").test.info());
});


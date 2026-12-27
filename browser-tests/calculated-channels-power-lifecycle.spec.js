const { evidencePath } = require('./support/evidence_paths');
const { test, expect } = require('./support/test');
const { setup, open, choose, assign, leave, protection, candidates, capture, raw, ref, session, frame } = require('./support/calculated_channels_power_assignment');
const fs = require('node:fs'), path = require('node:path');
test.setTimeout(120000);
const update = (page, id, phase) => page.evaluate(({ id, phase }) => {
    ww.sourceChannelsData.get(id).analog_channels[0].phase = phase;
    wwSignalCataloguePublish({ type: 'updated', origin: 'raw', keys: wwSignalCatalogueRawKeysForSource(id) });
}, { id, phase });

test('pair association tracks exact discovery evidence; unrelated additions and aliases preserve refs, changed evidence requires review', async ({ page }) => {
    const d = await setup(page); let dto = JSON.parse(JSON.stringify(d.pairs)), requests = 0;
    await page.route('**/vi-pairs', route => { requests++; return route.fulfill({ json: dto }); });
    await open(page); await page.locator('#wwCcPowerChoose').click(); await page.locator('#wwCcPowerPair').selectOption(dto.automatic_pairs[0].pair_id); await frame(page);
    const first = await session(page);
    await page.evaluate(id => wwSetChannelDisplayName(id, 'VA', 'Presentation alias'), d.a); await frame(page);
    expect(await session(page)).toEqual(first); expect(requests).toBe(1);
    // Explicit producer projection: unrelated frontend metadata addition. The
    // existing authority returns the same real imported pair DTO.
    await page.evaluate(id => { const original = ww.sourceChannelsData.get(id); const clone = { ...original, source: { ...original.source, source_id: 'presentation-extra' }, analog_channels: [] }; ww.sourceChannelsData.set('presentation-extra', clone); wwSignalCataloguePublish({ type: 'added', origin: 'raw', keys: [] }); }, d.a);
    await expect.poll(() => requests).toBe(2); await expect.poll(async () => (await session(page)).pairing.status).toBe('current');
    expect((await session(page)).occurrences).toEqual(first.occurrences); expect((await session(page)).pairing).toEqual(first.pairing);
    dto.automatic_pairs[0].matching_evidence.context_hint = 'Changed backend evidence (presentation fixture)';
    await update(page, d.a, 'R'); await expect.poll(async () => (await session(page)).pairing.status).toBe('review');
    expect((await session(page)).occurrences).toEqual(first.occurrences); await expect(page.locator('#wwCcPowerAssociation')).toContainText('evidence changed'); await capture(page, 'evidence-review-retained', require("@playwright/test").test.info());
    await page.locator('#wwCcPowerChange').click(); await page.locator('#wwCcPowerPair').selectOption(first.pairing.pairId); await frame(page);
    expect((await session(page)).pairing.status).toBe('current'); expect((await session(page)).occurrences).toEqual(first.occurrences);
    dto.automatic_pairs = dto.automatic_pairs.filter(p => p.pair_id !== first.pairing.pairId);
    await update(page, d.a, 'B'); await expect.poll(async () => (await session(page)).pairing.status).toBe('unavailable');
    expect((await session(page)).occurrences).toEqual(first.occurrences);
    await page.locator('#wwCcPowerManual').click(); expect((await session(page)).pairing).toBe(null); expect((await session(page)).occurrences).toEqual(first.occurrences);
    fs.writeFileSync(evidencePath('association-updates.json'), JSON.stringify({ requests, first, final: await session(page), fixture: 'Real initial pair DTO; subsequent source/evidence projections are presentation-only.' }, null, 2));
});

test('candidate confirmation is invalidated by changed inventory and rejects atomic application of known-blocked members', async ({ page }) => {
    const d = await setup(page), dto = candidates(d, 'cross_source');
    await page.route('**/vi-pairs', route => route.fulfill({ json: dto }));
    await open(page); await assign(page, 'voltage', raw(d.a, 'VB')); const before = await session(page);
    await page.locator('#wwCcPowerChoose').click(); await page.locator('#wwCcPowerPair').selectOption('presentation-candidate'); await expect(page.locator('#wwCcPowerConfirm')).toBeEnabled();
    await update(page, d.a, 'R'); await expect(page.locator('#wwCcPowerConfirm')).toBeHidden();
    expect(await session(page)).toEqual(before); await expect(page.locator('#wwCcPowerPair')).toHaveValue('');
    await page.locator('#wwCcPowerPair').selectOption('presentation-candidate');
    await page.evaluate(id => { ww.sourceChannelsData.get(id).analog_channels.find(c => c.name === 'IA').calibration_status = 'invalid'; wwSignalCataloguePublish({ type: 'updated', origin: 'raw', keys: wwSignalCatalogueRawKeysForSource(id) }); }, d.b);
    await expect(page.locator('#wwCcPowerConfirm')).toBeDisabled(); expect(await session(page)).toEqual(before);
    await expect(page.locator('#wwCcPowerCandidateReason')).toContainText('Physical calibration is invalid');
    await page.locator('#wwCcPowerConfirm').evaluate(button => button.dispatchEvent(new MouseEvent('click', { bubbles: true }))); await frame(page);
    expect(await session(page)).toEqual(before); await expect(page.locator('#wwCcPowerAssociation')).toContainText('Physical calibration is invalid');
    await page.evaluate(id => { ww.sourceChannelsData.get(id).analog_channels.find(c => c.name === 'IA').calibration_status = 'unverified'; wwSignalCataloguePublish({ type: 'updated', origin: 'raw', keys: wwSignalCatalogueRawKeysForSource(id) }); }, d.b);
    await expect(page.locator('#wwCcPowerConfirm')).toBeEnabled(); await page.locator('#wwCcPowerConfirm').click(); await frame(page);
    const applied = await session(page); expect(applied.occurrences).toHaveLength(2);
    await page.evaluate(id => { ww.sourceChannelsData.get(id).analog_channels.find(c => c.name === 'IA').calibration_status = 'invalid'; wwSignalCataloguePublish({ type: 'updated', origin: 'raw', keys: wwSignalCatalogueRawKeysForSource(id) }); }, d.b);
    await expect.poll(async () => (await session(page)).pairing.status).toBe('review'); expect((await session(page)).occurrences).toEqual(applied.occurrences);
    await expect(page.locator('[data-role=current]')).toHaveAttribute('data-state', 'blocked'); await capture(page, 'candidate-blocked-review', require("@playwright/test").test.info());
});

test('temporary reload and genuine saved-input removal remain distinct; blocked calculated metadata is retained without new requests', async ({ page }) => {
    const d = await setup(page); await open(page); await assign(page, 'voltage', raw(d.a)); await assign(page, 'current', 'calculated:' + d.calc.id);
    const before = await session(page);
    await page.evaluate(id => { window.powerReload = ww.sourceChannelsData.get(id); ww.sourceChannelsData.delete(id); wwSignalCataloguePublish({ type: 'updated', origin: 'raw', keys: [] }); }, d.a);
    await expect(page.locator('[data-role=voltage]')).toHaveAttribute('data-state', 'unavailable'); await expect(page.locator('[data-role=voltage]')).not.toContainText('Channel removed'); expect(await session(page)).toEqual(before);
    await page.evaluate(id => { ww.sourceChannelsData.set(id, powerReload); wwSignalCataloguePublish({ type: 'added', origin: 'raw', keys: wwSignalCatalogueRawKeysForSource(id) }); }, d.a);
    await expect(page.locator('[data-role=voltage]')).toHaveAttribute('data-state', 'provisional'); expect(await session(page)).toEqual(before);
    for (const changes of [{ calibration_provenance_status: 'blocked_structural' }, { calibration_provenance_status: null, frequency_staleness: { state: 'stale', causes: [] } }, { frequency_staleness: null, timing_status: 'incompatible' }]) {
        await page.evaluate(({ id, changes }) => wwCalculatedChannelsUpsert([{ ...ww.calculatedChannels.get(id), ...changes }]), { id: d.calc.id, changes });
        await expect(page.locator('[data-role=current]')).toHaveAttribute('data-state', 'blocked'); expect(await session(page)).toEqual(before);
    }
    const base = await page.evaluate(() => apiBaseUrl() + '/api/v1/workspaces/' + currentWorkspaceId());
    expect((await page.request.delete(base + '/calculated-channels/' + d.calc.id)).ok()).toBe(true); await page.evaluate(() => wwFetchCalculatedChannels());
    await expect(page.locator('[data-role=current]')).toHaveAttribute('data-state', 'unresolved'); await expect(page.locator('[data-role=current]')).toContainText('Reversed Current'); expect(await session(page)).toEqual(before); await capture(page, 'genuine-unresolved-role', require("@playwright/test").test.info());
});

test('superseded discovery and transient candidates cannot overwrite manual refs or a new session', async ({ page }) => {
    const d = await setup(page), waits = []; let count = 0;
    await page.route('**/vi-pairs', async route => { const n = count++; await new Promise(resolve => { waits[n] = resolve; }); await route.fulfill({ json: n ? d.pairs : candidates(d, 'cross_source') }); });
    await open(page); await expect.poll(() => count).toBe(1); await assign(page, 'current', raw(d.b, 'IA')); const first = await session(page);
    await update(page, d.a, 'R'); await expect.poll(() => count).toBe(2); waits[1]();
    await expect(page.locator('#wwCcPowerDiscovery')).toBeHidden(); waits[0](); await frame(page); expect(await session(page)).toEqual(first);
    await page.locator('#wwCcPowerChoose').click(); await expect(page.locator('#wwCcPowerPair')).not.toContainText('Presentation-only ambiguous'); await page.locator('#wwCcPowerCancel').click();
    await leave(page); await open(page, 'reactive_power'); await expect.poll(() => count).toBe(3);
    await page.locator('#wwCcEditorBack').click(); await expect(page.locator('#wwCcEditor')).toBeHidden();
    await open(page, 'apparent_power'); await expect.poll(() => count).toBe(4); const fresh = await session(page); waits[2](); await frame(page); expect(await session(page)).toEqual(fresh);
    waits[3](); await expect(page.locator('#wwCcPowerDiscovery')).toBeHidden(); expect(await session(page)).toEqual(fresh);
    await page.evaluate(() => { ww.epoch++; return wwCcDraftWorkspace.session; }); await expect(page.locator('#wwCcEditor')).toBeHidden(); expect(await session(page)).toBe(null);
});


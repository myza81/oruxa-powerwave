const { evidencePath } = require('./support/evidence_paths');
const { test, expect } = require('./support/test');
const { setup, open, choose, assign, leave, raw, ref, session, frame, operations, roleIds, names, serialized, capture, protection } = require('./support/calculated_channels_three_phase_assignment');
const fs = require('node:fs'), path = require('node:path');
test.setTimeout(180000);

for (const [index, convention] of ['ABC', 'RYB', 'L123'].entries()) test(`actual imported ${convention}: ordered complete sets, phase labels and read-only reference evidence`, async ({ page }) => {
    const d = await setup(page, { convention }); await open(page, operations[index]); await expect(page.locator('#wwCcPowerDiscovery')).toBeHidden();
    const set = d.pairs.three_phase_complete_sets[0]; expect(set.phase_convention).toBe(convention);
    expect(d.pairs.three_phase_incomplete_sets).toEqual([]);
    const empty = await session(page); await frame(page); expect(await session(page)).toEqual(empty);
    await page.locator('#wwCcPowerChoose').click(); await expect(page.locator('#wwCcPowerPair')).toHaveValue('');
    await capture(page, 'actual-' + convention + '-picker', require("@playwright/test").test.info());
    await page.locator('#wwCcPowerPair').selectOption(set.set_id); await frame(page);
    const s = await session(page); expect(s.occurrences).toHaveLength(6);
    expect(await serialized(page)).toEqual(set.pairs.flatMap(p => [ref(p.voltage_channel.source_id, p.voltage_channel.channel_name), ref(p.current_channel.source_id, p.current_channel.channel_name)]));
    for (const [i, pair] of set.pairs.entries()) await expect(page.locator(`[data-pair="${i + 1}"] > .ww-cc-power-group-heading`)).toHaveText(`Pair ${i + 1} - Phase ${pair.phase} (${convention})`);
    // Assignment itself still offers no acknowledgement (DEC-208-L); Stage 2's acknowledgements live only in the centralized findings.
    await expect(page.locator('#wwCcOperandEditor input[type=checkbox]:not(#wwCcFindings input)')).toHaveCount(0);
    if (set.voltage_reference_confirmation_required) {
        await expect(page.locator('#wwCcPowerReference')).toContainText('confirmation is required at validation/parameters');
        await expect(page.locator('#wwCcPowerReference')).toContainText(set.voltage_reference_reason);
        for (const evidence of set.voltage_reference_evidence_names) await expect(page.locator('#wwCcPowerReference')).toContainText(evidence);
    } else await expect(page.locator('#wwCcPowerReference')).toBeHidden();
    expect(JSON.stringify(s)).not.toContain('voltage_reference_confirmed'); expect(JSON.stringify(s)).not.toContain('phase_pairing_confirmed');
    await capture(page, 'actual-' + convention + '-locked', require("@playwright/test").test.info());
    fs.writeFileSync(evidencePath('actual-' + convention + '-discovery.json'), JSON.stringify({ supplied: d.pairs, applied: s }, null, 2));
});

test('read-only incomplete DTO information, candidate distinctions and no partial assignment', async ({ page }) => {
    const d = await setup(page), set = d.pairs.three_phase_complete_sets[0];
    const dto = { ...d.pairs, three_phase_complete_sets: [], three_phase_incomplete_sets: [{ status: 'incomplete', source_id: set.source_id,
        context_hint: set.context_hint, phase_convention: 'ABC', incomplete_reason: 'phases_need_confirmation', present_pairs: set.pairs.slice(0, 2),
        missing_phases: [{ phase: 'C', reason: 'needs_confirmation' }, { phase: 'L3', reason: 'not_found' }] }] };
    await page.route('**/vi-pairs', route => route.fulfill({ json: dto })); await open(page); await expect(page.locator('#wwCcPowerDiscovery')).toContainText('No V-I suggestions');
    const empty = await session(page); await expect(page.locator('#wwCcPowerIncomplete')).toBeVisible();
    await page.locator('#wwCcPowerIncomplete summary').click();
    await expect(page.locator('#wwCcPowerIncomplete')).toContainText('C: needs confirmation'); await expect(page.locator('#wwCcPowerIncomplete')).toContainText('L3: not found');
    await expect(page.locator('#wwCcPowerIncomplete')).toContainText('power-three.cfg'); await expect(page.locator('#wwCcPowerIncomplete')).toContainText(set.context_hint);
    expect(await session(page)).toEqual(empty); await capture(page, 'presentation-incomplete-reasons', require("@playwright/test").test.info());
    await page.locator('#wwCcPowerChoose').click(); await expect(page.locator('#wwCcOperandSelection')).toBeHidden();
    await expect(page.locator('#wwCcPowerPair option')).toHaveCount(1); // placeholder only, no synthetic incomplete id
    await page.locator('#wwCcPowerCancel').click(); await expect(page.locator('#wwCcOperandSelection')).toBeVisible();
    await assign(page, 'pair2_current', 'calculated:' + d.calc.id); expect((await session(page)).occurrences).toHaveLength(1);
});

for (const outcome of ['loading', 'empty', 'failure']) test(`three-phase discovery ${outcome}: Manual stays usable; response never assigns`, async ({ page }) => {
    const d = await setup(page); let release;
    await page.route('**/vi-pairs', async route => {
        if (outcome === 'loading') await new Promise(resolve => { release = resolve; });
        return outcome === 'failure' ? route.fulfill({ status: 503, body: 'Explicit test failure' })
            : route.fulfill({ json: outcome === 'empty' ? { ...d.pairs, three_phase_complete_sets: [], three_phase_incomplete_sets: [] } : d.pairs });
    });
    await open(page); await assign(page, 'pair1_current', 'calculated:' + d.calc.id); const manual = await session(page);
    if (release) release(); await frame(page); expect(await session(page)).toEqual(manual);
    await expect(page.locator('#wwCcOperandSelection')).toBeVisible();
});

test('DEC-208-O structural source change retires association, same-ID refresh never revives it; Manual retains refs', async ({ page }) => {
    const d = await setup(page); let requests = 0;
    await page.route('**/vi-pairs', route => { requests++; return route.fulfill({ json: d.pairs }); });
    await open(page); await expect(page.locator('#wwCcPowerDiscovery')).toBeHidden();
    await page.locator('#wwCcPowerChoose').click(); await page.locator('#wwCcPowerPair').selectOption(d.pairs.three_phase_complete_sets[0].set_id); await frame(page);
    const applied = await session(page); const firstSetId = applied.pairing.pairId;
    await page.evaluate(id => wwSetChannelDisplayName(id, 'FIRST BAY VA', 'Presentation alias only'), d.a); await frame(page);
    expect(await session(page)).toEqual(applied); expect(requests).toBe(1);
    await page.evaluate(id => {
        const original = ww.sourceChannelsData.get(id); ww.sourceChannelsData.set('presentation-extra-source', { ...original, source: { ...original.source, source_id: 'presentation-extra-source' }, analog_channels: [] });
        wwSignalCataloguePublish({ type: 'added', origin: 'raw', keys: [] });
    }, d.a);
    await expect.poll(async () => (await session(page)).pairing.status).toBe('retired');
    await expect.poll(() => requests).toBe(2); await expect(page.locator('#wwCcPowerDiscovery')).toBeHidden();
    const retired = await session(page); expect(retired.occurrences).toEqual(applied.occurrences); expect(retired.pairing.pairId).toBe(null); expect(retired.pairing.historicalSetId).toBe(firstSetId);
    await expect(page.locator('#wwCcPowerAssociation')).toContainText('Historical V-I set');
    await expect(page.locator('#wwCcOperandSelection')).toBeHidden();
    for (let i = 1; i <= 3; i++) await expect(page.locator(`[data-pair="${i}"] > .ww-cc-power-group-heading`)).toHaveText('Pair ' + i);
    await capture(page, 'presentation-source-change-retired', require("@playwright/test").test.info());
    await page.locator('#wwCcPowerChange').click(); await page.locator('#wwCcPowerCancel').click(); expect(await session(page)).toEqual(retired);
    await page.locator('#wwCcPowerManual').click(); await frame(page); expect((await session(page)).occurrences).toEqual(applied.occurrences);
    await expect(page.locator('#wwCcOperandSelection')).toBeVisible(); await expect(page.locator('[data-power-role][aria-pressed=true]')).toHaveCount(0);
});

test('same-ID set evidence changes require review; response cannot substitute members; explicit reapply is atomic', async ({ page }) => {
    const d = await setup(page); let dto = structuredClone(d.pairs);
    await page.route('**/vi-pairs', route => route.fulfill({ json: dto })); await open(page); await expect(page.locator('#wwCcPowerDiscovery')).toBeHidden();
    const set = dto.three_phase_complete_sets[0]; await page.locator('#wwCcPowerChoose').click(); await page.locator('#wwCcPowerPair').selectOption(set.set_id); await frame(page);
    const applied = await session(page);
    dto.three_phase_complete_sets[0].pairs[0].current_channel = structuredClone(dto.three_phase_complete_sets[1].pairs[0].current_channel);
    await page.evaluate(id => { ww.sourceChannelsData.get(id).analog_channels[0].phase = 'R'; wwSignalCataloguePublish({ type: 'updated', origin: 'raw', keys: wwSignalCatalogueRawKeysForSource(id) }); }, d.a);
    await expect.poll(async () => (await session(page)).pairing.status).toBe('review'); expect((await session(page)).occurrences).toEqual(applied.occurrences);
    await expect(page.locator('#wwCcPowerAssociation')).toContainText('evidence changed');
    await page.locator('#wwCcPowerChange').click(); await page.locator('#wwCcPowerPair').selectOption(set.set_id); await frame(page);
    const updated = await session(page); expect(updated.pairing.status).toBe('current');
    expect(updated.occurrences.filter(o => !applied.occurrences.some(old => old.instanceId === o.instanceId))).toHaveLength(1);
});
